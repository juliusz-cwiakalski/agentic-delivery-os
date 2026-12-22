/**
 * GH-487 TC-14 (AC-12, AC-14): the delivered service guarantees hold per shard.
 * Two change shards are served beside the group store; each keeps its own
 * sequence and ledger; a shard is loaded on first touch only; the acknowledgement
 * names its shard key; and no flush carries another shard's records.
 */
import { describe, expect, test } from "bun:test";
import type { StateRecord } from "../../packages/core/src/contracts/index";
import {
  STATE_SCHEMA_VERSION,
  type StateStoreIdentity,
} from "../../packages/core/src/contracts/index";
import { readProfileTarget, readProviderLedger } from "../../packages/core/src/provider/index";
import {
  appendBlockerQuestion,
  appendCloseoutOutcome,
  appendEconomicsRestartEvent,
  appendMergeGateVerification,
  appendPhaseTransition,
  appendTelemetryStep,
  readBlockerLedger,
  readChangeTransitions,
  readChangeTransitionsTolerant,
  readCloseoutHistory,
  readEconomicsRecords,
  readMergeGateVerifications,
  readTelemetrySteps,
} from "../../packages/core/src/state/index";
import { buildRecord } from "../../packages/core/src/state/ledger";
import { createStateServiceClient } from "../../packages/core/src/state/service/index";
import { makeQuestion } from "../fixtures/blockers/records";
import { restartRecord } from "../fixtures/economics/cases";
import { verificationRecord } from "../fixtures/merge/harness";
import {
  buildServiceBackend,
  createMemoryEdge,
  createSyncClientTransport,
  openServiceClient,
  TEST_CLIENT_IDENTITY,
} from "../fixtures/state/service-harness";
import {
  append,
  groupLedgerPath,
  ledgerIn,
  makeRoot,
  openStore,
  readRecords,
  removeRoot,
  shardDirectory,
} from "../fixtures/state/shard-harness";
import { closeoutOutcome } from "../fixtures/state/split-harness";
import { makeStepRecord } from "../fixtures/telemetry";

const ROOT = "/virtual/gh487/shard-guarantees";
const A = "GH-487";
const B = "GH-999";

const IDENTITY: StateStoreIdentity = {
  level: "local",
  workspaceId: "default",
  fenceNamespace: "cli",
  schemaVersion: STATE_SCHEMA_VERSION,
  stateDirectory: ROOT,
};

describe("AC-14 service guarantees per shard", () => {
  test("two shards keep independent sequences, ack their key and load lazily", () => {
    const backend = buildServiceBackend({
      edge: createMemoryEdge(),
      root: ROOT,
      shardRecords: { [A]: [], [B]: [] },
    });
    const session = openServiceClient(backend.server);
    session.hello(1);
    const hello = session.reply(1);
    expect(hello?.frame).toBe("hello-reply");
    if (hello?.frame !== "hello-reply") return;
    expect(hello.reply.shards.map((descriptor) => descriptor.shard).sort()).toEqual(
      [A, B, "group"].sort(),
    );
    expect(backend.shardLoads).toEqual([]);

    for (const [ref, token] of [
      [A, "writer-a"],
      [B, "writer-b"],
    ] as const) {
      const client = createStateServiceClient({
        identity: IDENTITY,
        transport: createSyncClientTransport(backend.server),
        client: { ...TEST_CLIENT_IDENTITY, changeRef: ref },
      });
      const acquired = client.acquireFence(token);
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) return;
      for (let index = 0; index < 2; index += 1) {
        const appended = client.append(acquired.value.handle, {
          kind: "commit.telemetry",
          recordKey: `commit.telemetry:${ref}`,
          payload: { changeRef: ref, runId: `${ref}-${index}` },
          workItemRef: ref,
        });
        expect(appended.ok).toBe(true);
        if (appended.ok) expect(appended.value.sequence).toBe(index + 1);
      }
      client.releaseFence(acquired.value.handle);
    }

    expect(backend.shardLoads).toEqual([A, B]);
    expect(backend.shardEngines.get(A)?.currentSeq()).toBe(2);
    expect(backend.shardEngines.get(B)?.currentSeq()).toBe(2);
    expect(backend.engine.recordCount()).toBe(0);
    expect(backend.edge.byteSize(backend.shardLedgerPath(A))).toBeGreaterThan(0);
    expect(backend.edge.byteSize(backend.shardLedgerPath(B))).toBeGreaterThan(0);

    // A raw acknowledgement names the shard the record landed in.
    session.request(2, {
      operation: "append",
      append: {
        kind: "commit.telemetry",
        recordKey: `commit.telemetry:${A}`,
        payload: { changeRef: A, runId: "raw" },
        workItemRef: A,
      },
      shard: { root: ROOT, shard: A },
    } as never);
    const raw = session.reply(2);
    expect(raw?.frame).toBe("response");
    if (raw?.frame === "response" && raw.operation === "append") {
      expect((raw.body as { readonly shard?: string }).shard).toBe(A);
      expect((raw.body as { readonly sequence?: number }).sequence).toBe(3);
    }
    expect(backend.shardEngines.get(A)?.currentSeq()).toBe(3);

    // The group store still owns only its own records.
    const group = createStateServiceClient({
      identity: IDENTITY,
      transport: createSyncClientTransport(backend.server),
      client: TEST_CLIENT_IDENTITY,
    });
    const groupFence = group.acquireFence("group-writer");
    if (groupFence.ok) {
      const parked = group.append(groupFence.value.handle, {
        kind: "queue.park",
        recordKey: "queue.park:1",
        payload: { reason: "quota" },
      });
      expect(parked.ok).toBe(true);
      if (parked.ok) expect(parked.value.sequence).toBe(1);
      group.releaseFence(groupFence.value.handle);
    }
    expect(backend.engine.recordCount()).toBe(1);
    expect(backend.shardEngines.get(A)?.currentSeq()).toBe(3);
  }, 30_000);
});

describe("RFIND-12 change-scoped folds read live-service change shards", () => {
  test("workflow, closeout, merge, telemetry, economics, blockers and a reporting pin map", () => {
    const source = makeRoot("service-reads-source");
    try {
      const store = openStore(source);
      expect(
        appendPhaseTransition(store, {
          changeRef: A,
          phaseId: "PH-01",
          operation: "complete",
          timestamp: "2026-12-12T00:00:00Z",
          fenceToken: "seed-phase",
        }).ok,
      ).toBe(true);
      const closeoutFence = store.acquireFence("seed-closeout", A);
      if (closeoutFence.ok) {
        expect(
          appendCloseoutOutcome(
            store,
            closeoutFence.value.handle,
            closeoutOutcome(A, "transition-work-item", 1),
          ).ok,
        ).toBe(true);
        store.releaseFence(closeoutFence.value.handle);
      }
      expect(
        appendMergeGateVerification(store, {
          record: verificationRecord({ changeRef: A }),
          fenceToken: "seed-merge",
        }).ok,
      ).toBe(true);
      expect(appendTelemetryStep(store, "seed-step", makeStepRecord({ ref: A })).ok).toBe(true);
      const economics = appendEconomicsRestartEvent(
        store,
        "seed-econ",
        restartRecord({ ordinal: 1, workItemRef: A }),
      );
      expect(economics.ok).toBe(true);
      expect(
        appendBlockerQuestion(store, {
          record: makeQuestion({ id: "Q1", ref: A }),
          fenceToken: "seed-blocker",
        }).ok,
      ).toBe(true);

      // Group-scoped provider records for the unbound provider/profile folds.
      const groupFence = store.acquireFence("seed-group");
      if (groupFence.ok) {
        for (const [kind, key, payload] of [
          ["provider.park", "provider.parks", { parks: [] }],
          ["provider.announcement", "provider.announcements", { announcements: [] }],
          [
            "provider.profile-target",
            "provider.profile-target",
            {
              schemaVersion: "delivery.provider.profile-target.v1",
              targetProfile: "balanced",
              reason: "selection",
              createdAt: "2026-12-12T00:00:00Z",
              createdAtMs: 0,
              evidence: {},
            },
          ],
        ] as const) {
          expect(
            append(store, groupFence.value.handle, {
              kind,
              recordKey: key,
              payload,
            }).ok,
          ).toBe(true);
        }
        store.releaseFence(groupFence.value.handle);
      }
      const groupRecords = readRecords(groupLedgerPath(source)) as unknown as StateRecord[];

      const shardLedger = ledgerIn(shardDirectory(source, A));
      if (shardLedger === undefined) throw new Error("no shard ledger");
      const shardRecords = readRecords(shardLedger) as unknown as StateRecord[];
      const otherRecord = buildRecord("phase.transition", `phase.transitions:${B}`, 1, {
        changeRef: B,
      });
      const backend = buildServiceBackend({
        edge: createMemoryEdge(),
        root: ROOT,
        records: groupRecords,
        shardRecords: { [A]: shardRecords, [B]: [otherRecord] },
      });
      const bound = createStateServiceClient({
        identity: IDENTITY,
        transport: createSyncClientTransport(backend.server),
        client: { ...TEST_CLIENT_IDENTITY, changeRef: A },
      });
      const transitions = readChangeTransitionsTolerant(bound, A);
      expect(transitions.ok && transitions.value.present).toBe(true);
      if (transitions.ok) expect(transitions.value.transitions).toHaveLength(1);
      const closeout = readCloseoutHistory(bound, A);
      expect(closeout.ok && closeout.value).toHaveLength(1);
      const merge = readMergeGateVerifications(bound, A);
      expect(merge.ok && merge.records).toHaveLength(1);
      const steps = readTelemetrySteps(bound, A);
      expect(steps.ok && steps.value.records).toHaveLength(1);
      const econ = readEconomicsRecords(bound, A);
      expect(econ.ok && econ.restarts).toHaveLength(1);

      // A bound client never reads another change's shard.
      const leaked = bound.readRecords(`phase.transitions:${B}`);
      expect(leaked.ok).toBe(false);

      const reporting = createStateServiceClient({
        identity: IDENTITY,
        transport: createSyncClientTransport(backend.server),
        client: TEST_CLIENT_IDENTITY,
      });
      // The unbound/production path reaches change-shard and group records.
      const unboundTransitions = readChangeTransitions(reporting, A);
      expect(unboundTransitions.ok && unboundTransitions.value.transitions).toHaveLength(1);
      const unboundTolerant = readChangeTransitionsTolerant(reporting, A);
      expect(unboundTolerant.ok && unboundTolerant.value.present).toBe(true);
      const provider = readProviderLedger(reporting);
      expect(provider.ok && provider.value.evidence.verifiedEmpty).toBe(false);
      const profile = readProfileTarget(reporting);
      expect(profile.ok && profile.value?.targetProfile).toBe("balanced");
      const probe = reporting.read({ requiredKeys: [] });
      expect(probe.ok && probe.value.evidence.verifiedEmpty).toBe(false);
      const blockers = readBlockerLedger(reporting);
      expect(blockers.ok && blockers.value.questions).toHaveLength(1);
      const all = reporting.readRecords();
      expect(all.ok).toBe(true);
      if (all.ok) {
        expect(all.value.evidence.atSeq?.["group"]).toBe(groupRecords.length);
        expect(all.value.evidence.atSeq?.[A]).toBe(shardRecords.length);
        expect(all.value.evidence.atSeq?.[B]).toBe(1);
        expect(all.value.evidence.unreadable ?? []).toEqual([]);
        expect(all.value.records.length).toBe(shardRecords.length + groupRecords.length + 1);
      }
      const oneShard = reporting.readRecords(`phase.transitions:${B}`);
      expect(oneShard.ok && oneShard.value.records).toHaveLength(1);
    } finally {
      removeRoot(source);
    }
  }, 30_000);
});
