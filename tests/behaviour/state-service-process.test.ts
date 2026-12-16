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
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createNodeServiceEdge } from "../../packages/adapters/src/service/index";
import { createStateCommandDefinition } from "../../packages/cli/src/commands/state";
import {
  renderStateServiceUnit,
  stateServiceUnitName,
} from "../../packages/core/src/app/state-service-supervisor";
import type { StateServiceOperationRequest } from "../../packages/core/src/contracts/index";
import { buildRecord } from "../../packages/core/src/state/ledger";
import {
  acquireStateServiceLock,
  readStateServiceLock,
  releaseStateServiceLock,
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
        processStartMs: 1,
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
  });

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
        processStartMs: 1,
        buildId: "build-live",
        acquiredAtMs: edge.now(),
      });
      expect(acquired.state).toBe("acquired");
      expect(readStateServiceLock(edge, lockPath)?.token).toBe("lock-live");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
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
  });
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
  });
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
  });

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
  });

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
  });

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
  });
});
