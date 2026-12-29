/**
 * TC-09 / AC-09 / PROOF-09 (GH-489 PH-02) — a second start on one host root is
 * refused by the single-instance lock, and the rendered unit carries
 * KillMode=process with no PartOf so a lane or daemon stop signals no service
 * process.
 */
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createNodeProcessPort } from "../../packages/adapters/src/daemon/index";
import {
  createNodeServiceClientTransport,
  createNodeServiceEdge,
  createNodeServiceTransport,
} from "../../packages/adapters/src/service/index";
import { createStateCommandDefinition } from "../../packages/cli/src/commands/state";
import { composeProductionStateStore } from "../../packages/cli/src/production";
import {
  createStateServiceRuntime,
  type StateServiceComposition,
} from "../../packages/cli/src/service-main";
import {
  renderStateServiceUnit,
  stateServiceUnitName,
} from "../../packages/core/src/app/state-service-supervisor";
import type {
  StateServiceEdgePort,
  StateServiceFrame,
  StateServiceOperationRequest,
  StateStoreIdentity,
  StateStorePort,
} from "../../packages/core/src/contracts/index";
import { daemonScopeDigest } from "../../packages/core/src/domain/daemon-lock";
import { buildRecord } from "../../packages/core/src/state/ledger";
import {
  acquireStateServiceLock,
  createStateServiceClient,
  decodeStateServiceFrame,
  encodeStateServiceFrame,
  parseStateServiceLock,
  readStateServiceLock,
  releaseStateServiceLock,
  stateServiceAvailability,
  stateServiceLockLive,
} from "../../packages/core/src/state/service/index";
import { makeIdentity, makeTempRoot, openStore, removeRoot } from "../fixtures/state/harness";
import {
  buildServiceBackend,
  createMemoryEdge,
  openServiceClient,
  responseBody,
} from "../fixtures/state/service-harness";
import { runComposed, stateRootOf } from "../fixtures/state/shard-harness";
import { SYNTHETIC_BRAND } from "../golden/helpers";

const observedOwnStartMs = (): number => createNodeProcessPort().startTimeMs?.(process.pid) ?? 1;

describe("TC-09 single instance and unit", () => {
  test("a second start is refused and the unit carries KillMode=process with no PartOf", () => {
    const root = mkdtempSync(join(tmpdir(), "gh489-process-"));
    try {
      chmodSync(root, 0o700);
      const edge = createNodeServiceEdge();
      const lockPath = join(root, "state-service.lock");
      const first = {
        token: "lock-first",
        pid: process.pid,
        processStartMs: observedOwnStartMs(),
        buildId: "build-a",
        acquiredAtMs: edge.now(),
      };
      const acquired = acquireStateServiceLock(edge, lockPath, first);
      expect(acquired.state).toBe("acquired");
      expect(readStateServiceLock(edge, lockPath)?.token).toBe("lock-first");

      const second = acquireStateServiceLock(edge, lockPath, {
        ...first,
        token: "lock-second",
      });
      expect(second.state).toBe("held");
      if (second.state === "held") expect(second.holder.token).toBe("lock-first");

      expect(releaseStateServiceLock(edge, lockPath, "wrong-token")).toBe(false);
      expect(readStateServiceLock(edge, lockPath)?.token).toBe("lock-first");
      expect(releaseStateServiceLock(edge, lockPath, "lock-first")).toBe(true);
      expect(readStateServiceLock(edge, lockPath)).toBeUndefined();

      const unit = renderStateServiceUnit({
        binary: "/usr/local/bin/jaiship",
        stateDirectory: root,
        environmentName: "JAISHIP_STATE_DIR",
        unit: stateServiceUnitName("jaiship"),
      });
      expect(unit).toContain("Type=simple");
      expect(unit).toContain("ExecStart=/usr/local/bin/jaiship state service start --foreground");
      expect(unit).toContain("Restart=on-failure");
      expect(unit).toContain("KillMode=process");
      expect(unit).toContain("Environment=JAISHIP_STATE_DIR=");
      expect(unit).not.toContain("PartOf");
      expect(stateServiceUnitName("jaiship")).toBe("jaiship-state.service");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("a stale lock whose process is gone is taken over", () => {
    const root = mkdtempSync(join(tmpdir(), "gh489-process-stale-"));
    try {
      chmodSync(root, 0o700);
      const edge = createNodeServiceEdge();
      const lockPath = join(root, "state-service.lock");
      edge.tryCreate(
        lockPath,
        `${JSON.stringify({
          token: "lock-dead",
          pid: 2_147_483_000,
          processStartMs: 1,
          buildId: "build-dead",
          acquiredAtMs: edge.now(),
        })}\n`,
      );
      const acquired = acquireStateServiceLock(edge, lockPath, {
        token: "lock-live",
        pid: process.pid,
        processStartMs: observedOwnStartMs(),
        buildId: "build-live",
        acquiredAtMs: edge.now(),
      });
      expect(acquired.state).toBe("acquired");
      expect(readStateServiceLock(edge, lockPath)?.token).toBe("lock-live");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("GH-542 lock scope member", () => {
  test("the lock record carries an optional scope and rejects a malformed scope", () => {
    const root = mkdtempSync(join(tmpdir(), "gh542-lock-scope-"));
    try {
      chmodSync(root, 0o700);
      const edge = createNodeServiceEdge();
      const lockPath = join(root, "state-service.lock");
      const scoped = {
        token: "lock-scoped",
        pid: process.pid,
        processStartMs: observedOwnStartMs(),
        buildId: "build-scoped",
        acquiredAtMs: edge.now(),
        scope: "da0123456789abcd",
      };
      expect(acquireStateServiceLock(edge, lockPath, scoped).state).toBe("acquired");
      expect(readStateServiceLock(edge, lockPath)).toEqual(scoped);

      const legacy = JSON.stringify({
        token: "lock-legacy",
        pid: 1,
        processStartMs: 1,
        buildId: "build-legacy",
        acquiredAtMs: 1,
      });
      expect(parseStateServiceLock(legacy)?.scope).toBeUndefined();
      expect(
        parseStateServiceLock(
          JSON.stringify({
            token: "lock-bad-scope",
            pid: 1,
            processStartMs: 1,
            buildId: "build-bad",
            acquiredAtMs: 1,
            scope: 42,
          }),
        ),
      ).toBeUndefined();
      expect(
        parseStateServiceLock(
          JSON.stringify({
            token: "empty-scope",
            pid: 1,
            processStartMs: 1,
            buildId: "build-empty",
            acquiredAtMs: 1,
            scope: "",
          }),
        ),
      ).toBeUndefined();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("GH-542 lock liveness identity predicate", () => {
  test("a live pid with a different recorded start time is stale and acquire replaces it", () => {
    const root = mkdtempSync(join(tmpdir(), "gh542-lock-reused-"));
    try {
      chmodSync(root, 0o700);
      const real = createNodeServiceEdge();
      const edge: StateServiceEdgePort = {
        ...real,
        isProcessAlive: () => true,
        processStartTimeMs: () => 1_000,
      };
      const lockPath = join(root, "state-service.lock");
      edge.tryCreate(
        lockPath,
        `${JSON.stringify({
          token: "stale-token",
          pid: 4_242,
          processStartMs: 999,
          buildId: "old-build",
          acquiredAtMs: 1,
        })}\n`,
      );
      expect(stateServiceLockLive(edge, lockPath)).toBeUndefined();
      expect(stateServiceAvailability(edge, lockPath)).toEqual({ live: false });
      const acquired = acquireStateServiceLock(edge, lockPath, {
        token: "fresh-token",
        pid: process.pid,
        processStartMs: 1_000,
        buildId: "new-build",
        acquiredAtMs: 2,
      });
      expect(acquired.state).toBe("acquired");
      expect(readStateServiceLock(edge, lockPath)?.token).toBe("fresh-token");
      expect(stateServiceAvailability(edge, lockPath).identified).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("an edge without a start-time capability reads a live pid as live but unidentified", () => {
    const root = mkdtempSync(join(tmpdir(), "gh542-lock-capability-"));
    try {
      chmodSync(root, 0o700);
      const real = createNodeServiceEdge();
      const edge: StateServiceEdgePort = {
        ...real,
        isProcessAlive: () => true,
      };
      const lockPath = join(root, "state-service.lock");
      const record = {
        token: "live-ident",
        pid: 4_243,
        processStartMs: 1,
        buildId: "build-a",
        acquiredAtMs: 1,
      };
      edge.tryCreate(lockPath, `${JSON.stringify(record)}\n`);
      expect(stateServiceAvailability(edge, lockPath)).toEqual({
        live: true,
        record,
        identified: false,
      });
      expect(stateServiceLockLive(edge, lockPath)?.token).toBe("live-ident");
      const second = acquireStateServiceLock(edge, lockPath, {
        token: "second",
        pid: process.pid,
        processStartMs: observedOwnStartMs(),
        buildId: "build-a",
        acquiredAtMs: 2,
      });
      expect(second.state).toBe("held");
      if (second.state === "held") expect(second.holder.token).toBe("live-ident");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("status reads a capability-gap holder as not running and stop answers noop with the manual remedy", async () => {
    const base = tempHostRoot("capability-stop");
    try {
      const root = join(base, "root");
      const hostRoot = join(base, "host");
      for (const directory of [root, hostRoot]) {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        chmodSync(directory, 0o700);
      }
      const baseComposition = compositionForRoot(root, hostRoot);
      const copy = { ...(baseComposition.edge as unknown as Record<string, unknown>) };
      delete copy.processStartTimeMs;
      const signals: string[] = [];
      const edge: StateServiceEdgePort = {
        ...(copy as unknown as StateServiceEdgePort),
        isProcessAlive: (pid) => pid === 4_244,
        signalProcess: (_pid, signal) => {
          signals.push(signal);
          return true;
        },
      };
      edge.tryCreate(
        baseComposition.lockPath,
        `${JSON.stringify({
          token: "cap-token",
          pid: 4_244,
          processStartMs: 1,
          buildId: baseComposition.buildId,
          acquiredAtMs: 1,
          scope: daemonScopeDigest(root),
        })}\n`,
      );
      const runtime = createStateServiceRuntime({ ...baseComposition, edge });
      const status = await runtime.status();
      expect("data" in status, JSON.stringify(status)).toBe(true);
      if ("data" in status) {
        expect(status.data.running).toBe(false);
        expect(status.data.pid).toBeUndefined();
      }
      const stopped = await runtime.stop();
      expect(stopped).toMatchObject({ data: { result: "noop", pid: 4_244 } });
      const text = JSON.stringify(stopped).toLowerCase();
      expect(text).toContain("4244");
      expect(text).toMatch(/confirm|host process tools|stop it by/);
      expect(text).toContain("state-service.lock");
      expect(text).not.toContain("state service stop");
      expect(signals).toEqual([]);
      expect(readStateServiceLock(edge, baseComposition.lockPath)?.token).toBe("cap-token");
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 30_000);

  test("the node service edge exposes processStartTimeMs from the shared process start read", () => {
    const edge = createNodeServiceEdge();
    expect(typeof edge.processStartTimeMs).toBe("function");
    if (process.platform === "linux") {
      expect(edge.processStartTimeMs?.(process.pid)).toBe(observedOwnStartMs());
    }
  }, 30_000);
});

/* ------------------------- AC-13 replay identity audit -------------------- */

const REPLAY_ROOT = "/memory/gh490-outbox-replay";
const REPLAY_REF = "GH-490";
const REPLAY_EFFECT_ID = "effect-1";
const REPLAY_CANARY = "CANARY-AC13-LAST-FAILURE";
const REPLAY_KEY = `outbox.async:${REPLAY_REF}:${REPLAY_EFFECT_ID}`;

const asyncIntentPayload = (state: string, attempts: number): Record<string, unknown> => ({
  schema: "delivery.outbox.effect.async.v1",
  effectId: REPLAY_EFFECT_ID,
  class: "telemetry",
  ref: REPLAY_REF,
  target: "commit.telemetry:GH-490",
  state,
  attempts,
  ...(state === "dead-lettered" ? { lastFailure: REPLAY_CANARY } : { replayEpoch: 1 }),
});

const deadLetteredIntent = () =>
  buildRecord("outbox.effect", REPLAY_KEY, 1, asyncIntentPayload("dead-lettered", 5));

type ShardTargetedRequest = StateServiceOperationRequest & {
  readonly shard: { readonly root: string; readonly shard: string };
};

const replayBatch = (): ShardTargetedRequest => ({
  operation: "appendBatch",
  shard: { root: REPLAY_ROOT, shard: REPLAY_REF },
  appendBatch: {
    requests: [
      {
        kind: "outbox.effect",
        recordKey: REPLAY_KEY,
        workItemRef: REPLAY_REF,
        payload: asyncIntentPayload("queued", 0) as never,
      },
    ],
  },
});

describe("AC-13 a served replay leaves one identity audit record and no content", () => {
  test("the replay is a gated write, an anonymous replay is refused, and no ledger moves", () => {
    const edge = createMemoryEdge();
    const backend = buildServiceBackend({
      edge,
      root: REPLAY_ROOT,
      shardRecords: { [REPLAY_REF]: [deadLetteredIntent()] },
    });
    const shardLedgerPath = backend.shardLedgerPath(REPLAY_REF);

    const operator = openServiceClient(backend.server, {
      pid: 40_001,
      processStartMs: 1,
      buildId: "replay-operator",
      changeRef: REPLAY_REF,
    });
    operator.hello(1);
    operator.request(2, replayBatch());

    const reply = operator.reply(2);
    // RED on the base tree: the delivered router treats every outbox.effect as
    // group-scoped, so a change-shard replay is refused and no audit is written.
    expect(reply?.frame).toBe("response");
    const body = responseBody(reply) as
      | { outcomes?: readonly { sequence: number; shard?: string; replayed: boolean }[] }
      | undefined;
    expect(body?.outcomes?.[0]?.sequence).toBe(2);
    expect(body?.outcomes?.[0]?.shard).toBe(REPLAY_REF);
    expect(body?.outcomes?.[0]?.replayed).toBe(false);

    // Exactly one identity audit record, naming the instance and no content.
    const auditLines = (edge.text(backend.auditPath) ?? "").trim().split("\n").filter(Boolean);
    expect(auditLines).toHaveLength(1);
    const audit = JSON.parse(auditLines[0] as string) as Record<string, unknown>;
    expect(audit.operation).toBe("appendBatch");
    expect(audit.root).toBe(REPLAY_ROOT);
    expect(audit.requestId).toBe(2);
    expect(audit.client).toMatchObject({
      pid: 40_001,
      processStartMs: 1,
      buildId: "replay-operator",
      changeRef: REPLAY_REF,
    });
    expect(auditLines[0]).not.toContain(REPLAY_CANARY);

    // One queued transition with a fresh attempt epoch, in the change shard.
    const shardLines = (edge.text(shardLedgerPath) ?? "").trim().split("\n").filter(Boolean);
    expect(shardLines).toHaveLength(1);
    const replayed = JSON.parse(shardLines[0] as string) as {
      readonly key: string;
      readonly sequence: number;
      readonly payload: Record<string, unknown>;
    };
    expect(replayed.key).toBe(REPLAY_KEY);
    expect(replayed.sequence).toBe(2);
    expect(replayed.payload.state).toBe("queued");
    expect(replayed.payload.attempts).toBe(0);
    // No cross-shard write was composed.
    expect(edge.exists(backend.ledgerPath)).toBe(false);

    // A replay on a connection with no established identity is refused and
    // writes no byte: the audit stays one line and the shard ledger unchanged.
    const shardBefore = edge.text(shardLedgerPath);
    const anonymous = openServiceClient(backend.server, {
      pid: 40_002,
      processStartMs: 1,
      buildId: "anonymous-operator",
    });
    anonymous.request(9, replayBatch());
    const refused = anonymous.reply(9);
    expect(refused?.frame).toBe("refusal");
    if (refused?.frame === "refusal") expect(refused.refusal.reason).toBe("frame-malformed");
    expect(edge.text(shardLedgerPath)).toBe(shardBefore);
    expect((edge.text(backend.auditPath) ?? "").trim().split("\n").filter(Boolean)).toHaveLength(1);
  }, 30_000);
});

/* ---------------- GH-490 AC-06 / TC-06: the outbox verbs ------------------ */

const outboxIntent = (
  effectId: string,
  state: string,
  extras: Record<string, unknown> = {},
): Record<string, unknown> => ({
  schema: "delivery.outbox.effect.async.v1",
  effectId,
  class: "telemetry",
  ref: OUTBOX_REF,
  target: `commit.telemetry:${OUTBOX_REF}`,
  state,
  attempts: state === "dead-lettered" ? 5 : 0,
  idempotencyKey: `outbox-async:telemetry:${effectId}`,
  recordedAt: "2026-12-13T10:00:00.000Z",
  ...extras,
});

const OUTBOX_REF = "GH-490";

const storeDigest = (directory: string): readonly string[] => {
  const digests: string[] = [];
  const walk = (current: string): void => {
    for (const name of readdirSync(current).sort()) {
      const path = join(current, name);
      if (statSync(path).isDirectory()) {
        walk(path);
        continue;
      }
      digests.push(`${path}:${createHash("sha256").update(readFileSync(path)).digest("hex")}`);
    }
  };
  walk(directory);
  return digests;
};

describe("TC-06 state outbox inspects and replays without writing on the read verbs", () => {
  test("status, list and show fold the states; replay re-queues dead, no-ops applied and dropped", async () => {
    const root = makeTempRoot("gh490-outbox-verbs");
    try {
      const identity = makeIdentity(root, { workspaceId: "outbox" });
      const { store } = openStore(identity);
      const acquired = store.acquireFence("seed-outbox", OUTBOX_REF);
      if (!acquired.ok) throw new Error("seed fence refused");
      const handle = acquired.value.handle;
      for (const [effectId, intent] of [
        ["dead-1", outboxIntent("dead-1", "dead-lettered", { lastFailure: "boom" })],
        ["drop-1", outboxIntent("drop-1", "dropped", { reason: "outbox-full" })],
        ["app-1", outboxIntent("app-1", "applied")],
      ] as const) {
        const appended = store.append(handle, {
          kind: "outbox.effect",
          recordKey: `outbox.async:${OUTBOX_REF}:${effectId}`,
          payload: intent as never,
          workItemRef: OUTBOX_REF,
        });
        expect(appended.ok).toBe(true);
      }
      store.releaseFence(handle);

      const definition = createStateCommandDefinition({
        store,
        newFenceToken: () => "outbox-replay-token",
      } as never);
      const invoke = async (positionals: readonly string[]) =>
        (await definition.handler?.({ flags: {}, positionals } as never)) as {
          data?: Record<string, unknown>;
          error?: { code?: string };
        };

      const before = storeDigest(root);
      const status = await invoke(["outbox", "status"]);
      expect(status.data?.counts).toEqual({
        queued: 0,
        inFlight: 0,
        applied: 1,
        deadLettered: 1,
        dropped: 1,
      });
      const list = await invoke(["outbox", "list"]);
      expect(list.data?.effects).toHaveLength(3);
      const shown = await invoke(["outbox", "show", "dead-1"]);
      expect(shown.data?.effect).toMatchObject({
        effectId: "dead-1",
        class: "telemetry",
        target: `commit.telemetry:${OUTBOX_REF}`,
        state: "dead-lettered",
        attempts: 5,
        lastFailure: "boom",
      });
      const dropped = await invoke(["outbox", "show", "drop-1"]);
      expect(dropped.data?.effect).toMatchObject({ state: "dropped", reason: "outbox-full" });
      // The read verbs wrote nothing.
      expect(storeDigest(root)).toEqual(before);

      const unknown = await invoke(["outbox", "show", "missing-1"]);
      expect(unknown.error?.code).toBe("state.keys.missing");
      for (const effectId of ["app-1", "drop-1"]) {
        const noop = await invoke(["outbox", "replay", effectId]);
        expect(noop.data).toMatchObject({ outcome: "no-op", effectId });
      }
      const replayed = await invoke(["outbox", "replay", "dead-1"]);
      expect(replayed.data).toMatchObject({
        outcome: "replayed",
        effectId: "dead-1",
        replayEpoch: 1,
      });
      const after = store.readRecords(`outbox.async:${OUTBOX_REF}:`);
      expect(after.ok).toBe(true);
      const latest = after.ok
        ? after.value.records
            .map((record) => record.payload as Record<string, unknown>)
            .filter((payload) => payload.effectId === "dead-1")
            .at(-1)
        : undefined;
      expect(latest).toMatchObject({ state: "queued", attempts: 0, replayEpoch: 1 });
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------
// GH-518 AC-04 (security/data) — `state service status` names every not-running
// and not-migrated condition beside the command that fixes it, `state service
// ensure` activates the shard idempotently without starting the service, and a
// stopped service never changes the offline read or write answer.
// ---------------------------------------------------------------------------

const BINARY = SYNTHETIC_BRAND.binaryName;

/** The `retro action file` append the composed store writes through. */
const storeWriteArgv = (window: string): string[] => [
  "retro",
  "action",
  "file",
  "--owner",
  "agent-role:reviewer",
  "--owner-kind",
  "agent-role",
  "--verb",
  "add",
  "--outcome",
  "gh518-service-fixture",
  "--tracker",
  "GH-518",
  "--due",
  "2026-11-30T00:00:00Z",
  "--artifact",
  "artifact:tests/behaviour/state-service-process.test.ts",
  "--outcome-evidence",
  "metric:gh518-service-fixture",
  "--outcome-window",
  "2026-12-01T00:00:00Z..2026-12-15T00:00:00Z",
  "--rollback",
  "revert the acceptance fixture store",
  "--window",
  window,
  "--json",
];

const dataOfRun = (run: { readonly envelope?: Record<string, unknown> }): Record<string, unknown> =>
  (run.envelope?.["data"] ?? {}) as Record<string, unknown>;

/** Every file name under a root, for "wrote nothing" and "started nothing" checks. */
const fileNamesUnder = (root: string): readonly string[] => {
  const names: string[] = [];
  const walk = (directory: string): void => {
    for (const name of readdirSync(directory)) {
      const path = join(directory, name);
      if (statSync(path).isDirectory()) walk(path);
      else names.push(name);
    }
  };
  walk(root);
  return names;
};

describe("GH-518 AC-04 status guidance, idempotent ensure and the stopped-service fallback", () => {
  test("status names not-running and not-migrated with the exact fixing command", async () => {
    const root = makeTempRoot("gh518-service-status");
    try {
      const status = await runComposed(root, ["state", "service", "status", "--json"]);
      expect(status.exitCode).toBe(0);
      const data = dataOfRun(status);
      expect(data["running"]).toBe(false);
      expect(data["service"]).toEqual({
        state: "not-running",
        next: `${BINARY} state service start`,
      });
      expect(data["shard"]).toEqual({
        state: "not-migrated",
        next: `${BINARY} state service migrate`,
      });

      const human = await runComposed(root, ["state", "service", "status"]);
      expect(human.exitCode).toBe(0);
      expect(human.stdout).toContain(`running=false next=${BINARY} state service start`);
      expect(human.stdout).toContain(`shards=not-migrated next=${BINARY} state service migrate`);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("ensure migrates once, reports already-current, and never starts the service", async () => {
    const root = makeTempRoot("gh518-service-ensure");
    try {
      // One composed write seeds the group store through the delivered path.
      const seeded = await runComposed(root, storeWriteArgv("window-gh518-ensure"));
      expect(seeded.exitCode).toBe(0);
      const stateRoot = await stateRootOf(root);
      const snapshotPath = join(stateRoot, "snapshot.default.json");
      const markerPath = join(stateRoot, "migration.default.json");
      expect(existsSync(snapshotPath)).toBe(false);

      const first = await runComposed(root, ["state", "service", "ensure", "--json"]);
      expect(first.exitCode).toBe(0);
      const firstData = dataOfRun(first);
      expect(firstData["result"]).toBe("migrated");
      expect(firstData["snapshotsWritten"]).toBe(1);
      expect(firstData["started"]).toBe(false);
      expect(firstData["service"]).toEqual({
        state: "not-running",
        next: `${BINARY} state service start`,
      });
      expect(firstData["shard"]).toEqual({ state: "migrated" });
      expect(existsSync(snapshotPath)).toBe(true);
      expect(existsSync(markerPath)).toBe(true);
      const snapshotBytes = readFileSync(snapshotPath);
      const markerBytes = readFileSync(markerPath);
      const markerBefore = JSON.parse(markerBytes.toString("utf8")) as {
        readonly backupPath: string;
      };
      const backupPath = join(stateRoot, markerBefore.backupPath);
      const backupBytes = readFileSync(backupPath);
      // ensure never starts the resident service: no lock, no process.
      expect(fileNamesUnder(root).filter((name) => name === "state-service.lock")).toEqual([]);

      const second = await runComposed(root, ["state", "service", "ensure", "--json"]);
      expect(second.exitCode).toBe(0);
      const secondData = dataOfRun(second);
      expect(secondData["result"]).toBe("already-current");
      expect(secondData["snapshotsWritten"]).toBe(0);
      expect(secondData["alreadyFresh"]).toBe(true);
      expect(readFileSync(snapshotPath).equals(snapshotBytes)).toBe(true);
      expect(readFileSync(markerPath).equals(markerBytes)).toBe(true);
      expect(readFileSync(backupPath).equals(backupBytes)).toBe(true);

      // The status line follows the marker: the shard now reads migrated.
      const status = await runComposed(root, ["state", "service", "status", "--json"]);
      expect(dataOfRun(status)["shard"]).toEqual({ state: "migrated" });

      // TDR-0095 D-2 re-pin: a post-migration append extends the composed
      // source beyond the marker's recorded extent. The store stays migrated;
      // ensure re-migrates nothing and rewrites neither marker nor backup, and
      // only the stale snapshot projection rebuilds (already-current).
      const appended = await runComposed(root, storeWriteArgv("window-gh518-ensure-2"));
      expect(appended.exitCode).toBe(0);
      const staleStatus = await runComposed(root, ["state", "service", "status", "--json"]);
      expect(dataOfRun(staleStatus)["shard"]).toEqual({ state: "migrated" });
      const reEnsured = await runComposed(root, ["state", "service", "ensure", "--json"]);
      expect(reEnsured.exitCode).toBe(0);
      expect(dataOfRun(reEnsured)["result"]).toBe("already-current");
      expect(dataOfRun(reEnsured)["snapshotsWritten"]).toBe(1);
      expect(dataOfRun(reEnsured)["shard"]).toEqual({ state: "migrated" });
      expect(readFileSync(markerPath).equals(markerBytes)).toBe(true);
      expect(readFileSync(backupPath).equals(backupBytes)).toBe(true);
      const freshStatus = await runComposed(root, ["state", "service", "status", "--json"]);
      expect(dataOfRun(freshStatus)["shard"]).toEqual({ state: "migrated" });
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("ensure --dry-run writes no snapshot and no marker", async () => {
    const root = makeTempRoot("gh518-service-ensure-dry");
    try {
      const seeded = await runComposed(root, storeWriteArgv("window-gh518-ensure-dry"));
      expect(seeded.exitCode).toBe(0);
      const stateRoot = await stateRootOf(root);
      const before = fileNamesUnder(root);
      const dry = await runComposed(root, ["state", "service", "ensure", "--dry-run", "--json"]);
      expect(dry.exitCode).toBe(0);
      const data = dataOfRun(dry);
      expect(data["result"]).toBe("dry-run");
      expect(data["snapshotsWritten"]).toBe(0);
      expect(existsSync(join(stateRoot, "snapshot.default.json"))).toBe(false);
      expect(existsSync(join(stateRoot, "migration.default.json"))).toBe(false);
      expect(fileNamesUnder(root)).toEqual(before);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("with the service stopped every composed read answers and a write lands with one warning", async () => {
    const root = makeTempRoot("gh518-service-stopped");
    try {
      const write = await runComposed(root, storeWriteArgv("window-gh518-stopped-write"));
      expect(write.exitCode).toBe(0);
      // Exactly the one delivered offline-fallback warning line, on stderr.
      const warningLines = write.stderr
        .split("\n")
        .filter((line) => line.includes("no resident state service is live"));
      expect(warningLines).toHaveLength(1);

      const read = await runComposed(root, ["state", "verify", "--json"]);
      expect(read.exitCode).toBe(0);
      expect(dataOfRun(read)["records"]).toBeGreaterThan(0);
      // The service stayed stopped through both.
      expect(fileNamesUnder(root).filter((name) => name === "state-service.lock")).toEqual([]);
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});

/* ---------------- GH-542 S04 foreign-root arbitration and per-root running - */

const tempHostRoot = (label: string): string => {
  const root = mkdtempSync(join(tmpdir(), `gh542-${label}-`));
  chmodSync(root, 0o700);
  return root;
};

const compositionForRoot = (root: string, hostRoot: string): StateServiceComposition => {
  const edge = createNodeServiceEdge();
  return {
    buildId: "gh542-process-test-build",
    primaryRoot: root,
    workspaceId: "default",
    hostRoot,
    socketPath: join(hostRoot, "state-service.sock"),
    lockPath: join(hostRoot, "state-service.lock"),
    snapshotPath: join(root, "snapshot.default.json"),
    ledgerPath: join(root, "ledger.default.jsonl"),
    migrationPath: join(root, "migration.default.json"),
    telemetryPath: join(root, "service-telemetry.default.jsonl"),
    auditPath: join(root, "service-audit.default.jsonl"),
    edge,
    transport: {
      listen: async () => undefined,
      connect: async () => {
        throw new Error("no socket in the unit fixture");
      },
      close: async () => undefined,
    },
    store: {} as never,
    unit: "jaiship-state.service",
    newToken: () => "gh542-process-test-token",
    binaryName: "jaiship",
  };
};

const failingOfflineStore = (_identity: StateStoreIdentity): never => {
  throw new Error("offline store must not be built");
};

describe("GH-542 composition arbitration under a live host lock", () => {
  const ABSENT_WARNING = "no resident state service is live: using the offline O(1) file path";
  const DISABLED_WARNING = "state service disabled (--no-service): using the offline file path";

  const withTwoRoots = async (
    label: string,
    body: (input: {
      readonly hostRoot: string;
      readonly rootA: string;
      readonly rootB: string;
      readonly identityB: StateStoreIdentity;
    }) => Promise<void> | void,
  ): Promise<void> => {
    const base = tempHostRoot(label);
    try {
      const hostRoot = join(base, "host");
      // Both roots are canonical project roots under the host root (GH-417).
      const rootA = join(hostRoot, "projects", "root-a-00000001");
      const rootB = join(hostRoot, "projects", "root-b-00000002");
      for (const directory of [hostRoot, rootA, rootB]) {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        chmodSync(directory, 0o700);
      }
      const identityB = makeIdentity(rootB);
      await body({ hostRoot, rootA, rootB, identityB });
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  };

  test("a live host-scoped holder never falls back to the file path for another root; an unreachable socket refuses", async () => {
    await withTwoRoots("arb-host-scope", async ({ hostRoot, rootA, rootB, identityB }) => {
      const compositionA = compositionForRoot(rootA, hostRoot);
      const acquired = acquireStateServiceLock(createNodeServiceEdge(), compositionA.lockPath, {
        token: "host-scope-lock",
        pid: process.pid,
        processStartMs: observedOwnStartMs(),
        buildId: compositionA.buildId,
        acquiredAtMs: 1,
        scope: daemonScopeDigest(hostRoot),
      });
      expect(acquired.state).toBe("acquired");
      let exchanges = 0;
      let offlineCalls = 0;
      const composed = composeProductionStateStore({
        identity: identityB,
        hostRoot,
        noService: false,
        processId: 4_242,
        processStartMs: 1,
        buildId: compositionA.buildId,
        environment: {},
        serviceClientTransport: () => ({
          exchange: () => {
            exchanges += 1;
            return [];
          },
        }),
        offline: () => {
          offlineCalls += 1;
          return {} as never;
        },
      });
      // The host service is live: root B composes onto it (probe attempted) and
      // never takes the file path; an unreachable socket is a refusal.
      expect(composed.decision).toEqual({
        kind: "unavailable",
        code: "state.service.unavailable",
      });
      expect(exchanges).toBe(1);
      expect(offlineCalls).toBe(0);
      expect(rootB).not.toBe(rootA);
    });
  }, 30_000);

  test("an own host-scoped silent holder and a scope-less silent holder stay refused unavailable", async () => {
    await withTwoRoots("arb-silent", async ({ hostRoot, rootA, identityB }) => {
      const compositionA = compositionForRoot(rootA, hostRoot);
      let exchanges = 0;
      const exchange = () => ({
        exchange: () => {
          exchanges += 1;
          return [];
        },
      });
      for (const mode of ["own", "unknown"] as const) {
        rmSync(compositionA.lockPath, { force: true });
        const acquired = acquireStateServiceLock(createNodeServiceEdge(), compositionA.lockPath, {
          token: `${mode}-lock`,
          pid: process.pid,
          processStartMs: observedOwnStartMs(),
          buildId: compositionA.buildId,
          acquiredAtMs: 1,
          ...(mode === "own" ? { scope: daemonScopeDigest(hostRoot) } : {}),
        });
        expect(acquired.state).toBe("acquired");
        let offlineCalls = 0;
        const composed = composeProductionStateStore({
          identity: identityB,
          hostRoot,
          noService: false,
          processId: 4_242,
          processStartMs: 1,
          buildId: compositionA.buildId,
          environment: {},
          serviceClientTransport: () => exchange(),
          offline: () => {
            offlineCalls += 1;
            return {} as never;
          },
        });
        // A live host lock, whether it names the host root or cannot be
        // identified, refuses rather than falling back to a second writer.
        expect(composed.decision).toEqual({
          kind: "unavailable",
          code: "state.service.unavailable",
        });
        expect(offlineCalls).toBe(0);
      }
      // The invoking root's own silent holder is refused, never file-fallback.
      rmSync(compositionA.lockPath, { force: true });
      const identityA = makeIdentity(rootA);
      acquireStateServiceLock(createNodeServiceEdge(), compositionA.lockPath, {
        token: "own-a",
        pid: process.pid,
        processStartMs: observedOwnStartMs(),
        buildId: compositionA.buildId,
        acquiredAtMs: 1,
        scope: daemonScopeDigest(hostRoot),
      });
      const ownA = composeProductionStateStore({
        identity: identityA,
        hostRoot,
        noService: false,
        processId: 4_242,
        processStartMs: 1,
        buildId: compositionA.buildId,
        environment: {},
        serviceClientTransport: () => exchange(),
        offline: () => failingOfflineStore(identityA),
      });
      expect(ownA.decision).toEqual({
        kind: "unavailable",
        code: "state.service.unavailable",
      });
      let disabledOffline = 0;
      const disabled = composeProductionStateStore({
        identity: identityA,
        hostRoot,
        noService: true,
        processId: 4_242,
        processStartMs: 1,
        buildId: compositionA.buildId,
        environment: {},
        serviceClientTransport: () => exchange(),
        offline: () => {
          disabledOffline += 1;
          return {} as never;
        },
      });
      expect(disabled.decision).toEqual({ kind: "file", warning: DISABLED_WARNING });
      expect(disabledOffline).toBe(1);
      expect(exchanges).toBeGreaterThan(0);
    });
  }, 30_000);

  test("host-scoped status reports running for every canonical root under the host root", async () => {
    await withTwoRoots("per-root-status", async ({ hostRoot, rootA, rootB }) => {
      const compositionA = compositionForRoot(rootA, hostRoot);
      const compositionB = compositionForRoot(rootB, hostRoot);
      const observedStart = createNodeProcessPort().startTimeMs?.(process.pid) ?? 1;
      const acquired = acquireStateServiceLock(createNodeServiceEdge(), compositionA.lockPath, {
        token: "host-root-live",
        pid: process.pid,
        processStartMs: observedStart,
        buildId: compositionA.buildId,
        acquiredAtMs: 1,
        scope: daemonScopeDigest(hostRoot),
      });
      expect(acquired.state).toBe("acquired");
      const runtimeA = createStateServiceRuntime(compositionA);
      const runtimeB = createStateServiceRuntime(compositionB);

      for (const status of [await runtimeA.status(), await runtimeB.status()]) {
        expect("data" in status).toBe(true);
        if ("data" in status) {
          expect(status.data.running).toBe(true);
          expect(status.data.pid).toBe(process.pid);
          expect(status.data.service).toEqual({ state: "running" });
        }
      }
    });
  }, 30_000);
});

/* ------------------- GH-417 host-scoped multi-root service -------------- */

const hostServiceComposition = (
  hostRoot: string,
  primaryRoot: string,
  edge: StateServiceEdgePort,
): StateServiceComposition => {
  const socketPath = join(hostRoot, "state-service.sock");
  return {
    buildId: "gh417-host-service-build",
    primaryRoot,
    workspaceId: "default",
    hostRoot,
    socketPath,
    lockPath: join(hostRoot, "state-service.lock"),
    snapshotPath: join(primaryRoot, "snapshot.default.json"),
    ledgerPath: join(primaryRoot, "ledger.default.jsonl"),
    migrationPath: join(primaryRoot, "migration.default.json"),
    telemetryPath: join(primaryRoot, "service-telemetry.default.jsonl"),
    auditPath: join(primaryRoot, "service-audit.default.jsonl"),
    edge,
    transport: createNodeServiceTransport({
      root: hostRoot,
      socketPath,
      lockOwned: () => true,
    }),
    store: { fenceStatus: () => ({ held: false, stale: false }) } as unknown as StateStorePort,
    unit: "jaiship-state.service",
    binaryName: "jaiship",
    newToken: () => globalThis.crypto.randomUUID(),
  };
};

const hostServiceChildSource = (): string => {
  const file = (relativePath: string): string =>
    pathToFileURL(join(process.cwd(), relativePath)).href;
  return `const { readFileSync } = await import("node:fs");
const config = JSON.parse(readFileSync(process.argv[2], "utf8"));
const { createNodeServiceEdge, createNodeServiceTransport } = await import(${JSON.stringify(file("packages/adapters/src/service/index.ts"))});
const { createStateServiceRuntime } = await import(${JSON.stringify(file("packages/cli/src/service-main.ts"))});
const edge = createNodeServiceEdge();
const composition = {
  buildId: "gh417-host-service-build",
  primaryRoot: config.primaryRoot,
  workspaceId: "default",
  hostRoot: config.hostRoot,
  socketPath: config.socketPath,
  lockPath: config.lockPath,
  snapshotPath: config.primaryRoot + "/snapshot.default.json",
  ledgerPath: config.primaryRoot + "/ledger.default.jsonl",
  migrationPath: config.primaryRoot + "/migration.default.json",
  telemetryPath: config.primaryRoot + "/service-telemetry.default.jsonl",
  auditPath: config.primaryRoot + "/service-audit.default.jsonl",
  edge,
  transport: createNodeServiceTransport({ root: config.hostRoot, socketPath: config.socketPath, lockOwned: () => true }),
  store: { fenceStatus: () => ({ held: false, stale: false }) },
  unit: "jaiship-state.service",
  binaryName: "jaiship",
  newToken: () => globalThis.crypto.randomUUID(),
};
const runtime = createStateServiceRuntime(composition);
const outcome = await runtime.start({ foreground: true });
if (outcome.error !== undefined) {
  console.error(JSON.stringify(outcome.error));
  process.exit(1);
}
`;
};

const startControlledHostService = async (
  hostRoot: string,
  primaryRoot: string,
): Promise<{
  readonly composition: StateServiceComposition;
  readonly stop: () => Promise<void>;
}> => {
  const base = dirname(hostRoot);
  const label = globalThis.crypto.randomUUID();
  const scriptPath = join(base, `host-service-child-${label}.ts`);
  const configPath = join(base, `host-service-child-${label}.json`);
  writeFileSync(scriptPath, hostServiceChildSource());
  const socketPath = join(hostRoot, "state-service.sock");
  const lockPath = join(hostRoot, "state-service.lock");
  writeFileSync(configPath, JSON.stringify({ hostRoot, primaryRoot, socketPath, lockPath }));
  const child = Bun.spawn([process.execPath, scriptPath, configPath], {
    cwd: process.cwd(),
    stdout: "ignore",
    stderr: "pipe",
  });
  const composition = hostServiceComposition(hostRoot, primaryRoot, createNodeServiceEdge());
  return {
    composition,
    stop: async () => {
      child.kill("SIGTERM");
      const exited = await Promise.race([
        child.exited.then(() => true),
        Bun.sleep(10_000).then(() => false),
      ]);
      if (!exited) {
        child.kill("SIGKILL");
        await child.exited;
      }
    },
  };
};

const encodeHostFrame = (frame: unknown): Uint8Array => {
  const encoded = encodeStateServiceFrame(frame as never);
  if (!encoded.ok) throw new Error(encoded.error.detail);
  return encoded.value;
};

const exchangeHostFrames = (
  hostRoot: string,
  request: Record<string, unknown>,
  timeoutMs = 5_000,
): readonly StateServiceFrame[] => {
  const socketPath = join(hostRoot, "state-service.sock");
  const transport = createNodeServiceClientTransport({
    root: hostRoot,
    socketPath,
    environment: { PATH: process.env.PATH ?? "/usr/bin:/bin" },
    timeoutMs,
  });
  const frames = transport.exchange({
    hello: encodeHostFrame({
      frame: "hello",
      requestId: 1,
      minVersion: "state.protocol.v1",
      maxVersion: "state.protocol.v1",
      client: { pid: 4_242, processStartMs: 1, buildId: "gh417-process-client" },
    }),
    request: encodeHostFrame({ frame: "request", requestId: 2, ...request }),
  });
  const decodedFrames: StateServiceFrame[] = [];
  for (const frame of frames) {
    const decoded = decodeStateServiceFrame(frame);
    if (decoded.ok) decodedFrames.push(decoded.value);
  }
  return decodedFrames;
};

const hostHelloRoots = (frames: readonly StateServiceFrame[]): readonly string[] => {
  for (const frame of frames) {
    if (frame.frame !== "hello-reply") continue;
    return frame.reply.shards.map((shard) => shard.root);
  }
  return [];
};

const hostResponseBody = (
  frames: readonly StateServiceFrame[],
): Record<string, unknown> | undefined => {
  for (const frame of frames) {
    if (frame.frame !== "response" || frame.requestId !== 2) continue;
    const body = frame.body;
    return typeof body === "object" && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : undefined;
  }
  return undefined;
};

const hostResponseFrame = (frames: readonly StateServiceFrame[]): StateServiceFrame | undefined =>
  frames.find((frame) => frame.frame === "response");

const waitForHostServiceReady = async (hostRoot: string, root: string): Promise<void> => {
  const deadline = Date.now() + 10_000;
  for (;;) {
    try {
      const frames = exchangeHostFrames(
        hostRoot,
        { operation: "status", shard: { root, shard: "group" } },
        750,
      );
      const response = hostResponseFrame(frames);
      if (
        response !== undefined &&
        response.frame === "response" &&
        response.operation === "status"
      ) {
        return;
      }
    } catch {
      // service still starting
    }
    if (Date.now() >= deadline) throw new Error("timed out waiting for the host state service");
    await Bun.sleep(25);
  }
};

const canonicalHostRoot = (hostRoot: string, label: string, suffix: string): string =>
  join(hostRoot, "projects", `${label}-${suffix}`);

describe("GH-417 host-scoped state service across canonical roots", () => {
  test("one process serves two roots and lazily admits a third under one lock and socket, refuses a second start, and restarts with per-root reconciliation", async () => {
    const base = tempHostRoot("gh417-host-roots");
    let running: Awaited<ReturnType<typeof startControlledHostService>> | undefined;
    try {
      const hostRoot = join(base, "host");
      mkdirSync(hostRoot, { recursive: true, mode: 0o700 });
      chmodSync(hostRoot, 0o700);
      const rootA = canonicalHostRoot(hostRoot, "root-a", "00000001");
      const rootB = canonicalHostRoot(hostRoot, "root-b", "00000002");
      const rootC = canonicalHostRoot(hostRoot, "root-c", "00000003");
      for (const root of [rootA, rootB]) {
        mkdirSync(root, { recursive: true, mode: 0o700 });
        chmodSync(root, 0o700);
      }
      running = await startControlledHostService(hostRoot, rootA);
      await waitForHostServiceReady(hostRoot, rootA);

      const initial = exchangeHostFrames(hostRoot, {
        operation: "status",
        shard: { root: rootB, shard: "group" },
      });
      const initialRoots = hostHelloRoots(initial);
      expect(initialRoots).toContain(rootA);
      expect(initialRoots).toContain(rootB);
      expect(initialRoots).not.toContain(rootC);
      expect(hostResponseBody(initial)?.root).toBe(rootB);

      const lockPath = join(hostRoot, "state-service.lock");
      const socketPath = join(hostRoot, "state-service.sock");
      expect(JSON.parse(readFileSync(lockPath, "utf8")).scope).toBe(daemonScopeDigest(hostRoot));
      expect(existsSync(socketPath)).toBe(true);
      for (const root of [rootA, rootB, rootC]) {
        expect(existsSync(join(root, "state-service.lock"))).toBe(false);
        expect(existsSync(join(root, "state-service.sock"))).toBe(false);
      }

      // A second start is refused by the one host lock and starts no process.
      const duplicateBase = createNodeServiceEdge();
      let duplicateRelease: (() => void) | undefined;
      const duplicateStopped = new Promise<void>((resolve) => {
        duplicateRelease = resolve;
      });
      const duplicateEdge: StateServiceEdgePort = {
        ...duplicateBase,
        waitForStopSignal: () => duplicateStopped,
      };
      const duplicate = createStateServiceRuntime(
        hostServiceComposition(hostRoot, rootB, duplicateEdge),
      );
      const duplicateOutcome = await duplicate.start({ foreground: true });
      expect("error" in duplicateOutcome).toBe(true);
      if ("error" in duplicateOutcome) expect(duplicateOutcome.error.code).toBe("state.lock.busy");
      duplicateRelease?.();

      // The third root appears after listen and is lazily admitted from a
      // root-addressed request; its same exchange advertises it in hello.
      mkdirSync(rootC, { recursive: true, mode: 0o700 });
      chmodSync(rootC, 0o700);
      const lazy = exchangeHostFrames(hostRoot, {
        operation: "status",
        shard: { root: rootC, shard: "group" },
      });
      expect(hostHelloRoots(lazy)).toContain(rootC);
      expect(hostResponseBody(lazy)?.root).toBe(rootC);

      const markers: readonly (readonly [string, string])[] = [
        [rootA, "root-a-only"],
        [rootB, "root-b-only"],
        [rootC, "root-c-only"],
      ];
      for (const [root, marker] of markers) {
        for (const suffix of ["", ":2"]) {
          const frames = exchangeHostFrames(hostRoot, {
            operation: "append",
            shard: { root, shard: "group" },
            append: {
              kind: "park",
              recordKey: `gh417:${marker}${suffix}`,
              payload: { marker },
            },
          });
          expect(hostResponseFrame(frames)?.frame).toBe("response");
        }
      }

      const ledgerOf = (root: string): string => join(root, "ledger.default.jsonl");
      for (const [root, marker] of markers) {
        const text = readFileSync(ledgerOf(root), "utf8");
        expect(text).toContain(marker);
        for (const [, otherMarker] of markers) {
          if (otherMarker === marker) continue;
          expect(text).not.toContain(otherMarker);
        }
      }

      const lockBefore = JSON.parse(readFileSync(lockPath, "utf8")) as {
        readonly token: string;
      };
      await running.stop();
      running = undefined;
      expect(existsSync(lockPath)).toBe(false);
      expect(existsSync(socketPath)).toBe(false);
      for (const root of [rootA, rootB, rootC]) {
        expect(existsSync(join(root, "snapshot.default.json"))).toBe(true);
      }

      // Restart reconciliation: every root reloads its own records under the
      // one host lock with no duplicate or cross-root record.
      running = await startControlledHostService(hostRoot, rootA);
      await waitForHostServiceReady(hostRoot, rootA);
      const restartedLock = JSON.parse(readFileSync(lockPath, "utf8")) as {
        readonly token: string;
        readonly scope: string;
      };
      expect(restartedLock.token).not.toBe(lockBefore.token);
      expect(restartedLock.scope).toBe(daemonScopeDigest(hostRoot));

      for (const [root, marker] of markers) {
        const statusFrames = exchangeHostFrames(hostRoot, {
          operation: "status",
          shard: { root, shard: "group" },
        });
        const seq = Number(hostResponseBody(statusFrames)?.seq ?? 0);
        expect(seq).toBe(2);
        const read = exchangeHostFrames(hostRoot, {
          operation: "readRecords",
          shard: { root, shard: "group" },
          readRecords: { atSeq: seq, keyPrefix: "gh417:" },
        });
        const body = hostResponseBody(read);
        const records = Array.isArray(body?.records) ? body.records : [];
        expect(records).toHaveLength(2);
        const text = JSON.stringify(records);
        expect(text).toContain(marker);
        for (const [, otherMarker] of markers) {
          if (otherMarker === marker) continue;
          expect(text).not.toContain(otherMarker);
        }
      }

      await running.stop();
      running = undefined;
    } finally {
      if (running !== undefined) await running.stop();
      rmSync(base, { recursive: true, force: true });
    }
  }, 60_000);

  test("concurrent root-addressed clients on three roots share one host service and land no cross-root writes", async () => {
    const base = tempHostRoot("gh417-host-concurrent");
    let running: Awaited<ReturnType<typeof startControlledHostService>> | undefined;
    try {
      const hostRoot = join(base, "host");
      mkdirSync(hostRoot, { recursive: true, mode: 0o700 });
      chmodSync(hostRoot, 0o700);
      const roots = [
        canonicalHostRoot(hostRoot, "root-a", "00000001"),
        canonicalHostRoot(hostRoot, "root-b", "00000002"),
        canonicalHostRoot(hostRoot, "root-c", "00000003"),
      ];
      for (const root of roots) {
        mkdirSync(root, { recursive: true, mode: 0o700 });
        chmodSync(root, 0o700);
      }
      running = await startControlledHostService(hostRoot, roots[0] as string);
      await waitForHostServiceReady(hostRoot, roots[0] as string);
      const lockPath = join(hostRoot, "state-service.lock");
      const socketPath = join(hostRoot, "state-service.sock");
      const lockBefore = JSON.parse(readFileSync(lockPath, "utf8")) as {
        readonly pid: number;
        readonly token: string;
      };

      const serviceUrl = pathToFileURL(
        join(process.cwd(), "packages/adapters/src/service/index.ts"),
      ).href;
      const stateServiceUrl = pathToFileURL(
        join(process.cwd(), "packages/core/src/state/service/index.ts"),
      ).href;
      const workerPath = join(base, "gh417-worker.ts");
      writeFileSync(
        workerPath,
        `import { readFileSync, writeFileSync } from "node:fs";
const config = JSON.parse(readFileSync(process.argv[2], "utf8"));
const { createNodeServiceClientTransport } = await import(${JSON.stringify(serviceUrl)});
const { createStateServiceClient } = await import(${JSON.stringify(stateServiceUrl)});
const transport = createNodeServiceClientTransport({ root: config.hostRoot, socketPath: config.socketPath, environment: { PATH: process.env.PATH ?? "/usr/bin:/bin" }, timeoutMs: 20000 });
const client = createStateServiceClient({ identity: { level: "local", workspaceId: "default", fenceNamespace: "cli", schemaVersion: config.schemaVersion, stateDirectory: config.root }, transport, client: { pid: process.pid, processStartMs: 1, buildId: "gh417-worker" } });
const fail = (stage) => { writeFileSync(config.resultPath, JSON.stringify({ ok: false, stage })); process.exit(2); };
const acquired = client.acquireFence("worker-" + config.label);
if (!acquired.ok) fail("fence");
for (let index = 0; index < config.count; index += 1) {
  const appended = client.append(acquired.value.handle, { kind: "park", recordKey: "worker:" + config.label + ":" + index, payload: { marker: config.marker, index } });
  if (!appended.ok) fail("append");
  await Promise.resolve();
}
client.releaseFence(acquired.value.handle);
const read = client.readRecords();
if (!read.ok) fail("read");
writeFileSync(config.resultPath, JSON.stringify({ ok: true, count: read.value.records.length }));
`,
      );
      const count = 5;
      const markers = ["root-a-only", "root-b-only", "root-c-only"];
      const configs = roots.map((root, index) => {
        const configPath = join(base, `client-${String(index)}-config.json`);
        const resultPath = join(base, `client-${String(index)}.json`);
        writeFileSync(
          configPath,
          JSON.stringify({
            hostRoot,
            socketPath,
            root,
            label: `root-${String(index)}`,
            marker: markers[index],
            count,
            schemaVersion: "delivery.state.v1",
            resultPath,
          }),
        );
        return { configPath, resultPath };
      });
      const workers = configs.map((config) =>
        Bun.spawn([process.execPath, workerPath, config.configPath], {
          cwd: process.cwd(),
          stdout: "ignore",
          stderr: "ignore",
        }),
      );
      const exits = await Promise.all(workers.map((worker) => worker.exited));
      for (let index = 0; index < configs.length; index += 1) {
        expect(exits[index], `worker-${String(index)} exit`).toBe(0);
        const result = JSON.parse(
          readFileSync((configs[index] as { resultPath: string }).resultPath, "utf8"),
        ) as {
          readonly ok?: boolean;
          readonly count?: number;
        };
        expect(result.ok).toBe(true);
        expect(result.count).toBe(count);
      }

      for (const [index, root] of roots.entries()) {
        const marker = markers[index] as string;
        const statusFrames = exchangeHostFrames(hostRoot, {
          operation: "status",
          shard: { root, shard: "group" },
        });
        const seq = Number(hostResponseBody(statusFrames)?.seq ?? 0);
        expect(seq).toBe(count);
        const read = exchangeHostFrames(hostRoot, {
          operation: "readRecords",
          shard: { root, shard: "group" },
          readRecords: { atSeq: seq, keyPrefix: "worker:" },
        });
        const body = hostResponseBody(read);
        const records = Array.isArray(body?.records) ? body.records : [];
        expect(records).toHaveLength(count);
        const text = JSON.stringify(records);
        expect(text).toContain(marker);
        for (const otherMarker of markers) {
          if (otherMarker === marker) continue;
          expect(text).not.toContain(otherMarker);
        }
      }

      const lockAfter = JSON.parse(readFileSync(lockPath, "utf8")) as {
        readonly pid: number;
        readonly token: string;
      };
      expect(lockAfter.pid).toBe(lockBefore.pid);
      expect(lockAfter.token).toBe(lockBefore.token);
      expect(existsSync(lockPath)).toBe(true);
      expect(existsSync(socketPath)).toBe(true);

      await running.stop();
      running = undefined;
    } finally {
      if (running !== undefined) await running.stop();
      rmSync(base, { recursive: true, force: true });
    }
  }, 60_000);
});
