/**
 * TC-11 / AC-11 / PROOF-11 (GH-489 PH-02) — `state service stats` reports queue
 * depth, fsync latency, append rate, client wait time and snapshot cadence, and
 * the same five facts land in the append-only host-local telemetry artifact.
 */
import { describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { createOpencodeSession } from "../../packages/adapters/src/harness/index";
import {
  createNodeResourceAccountingStore,
  createResourceSampler,
  guardResourceWorkerSpans,
  type ResourceSpanSink,
} from "../../packages/adapters/src/host/index";
import { startOutboxDrain } from "../../packages/core/src/app/outbox-drainer";
import type { AsyncEffectIntent } from "../../packages/core/src/contracts/index";
import { buildResourceSpanRecord } from "../../packages/core/src/domain/resources";
import { buildRecord } from "../../packages/core/src/state/ledger";
import {
  assembleLiveness,
  classifier,
  createFakeCredentialPort,
  createFakeStreamStarter,
  declaredBuildEnvironment,
  type FakeStreamStarter,
  FIXED_NOW,
  HARNESS_COMMAND,
  LIST_ARGS,
  RESUME_ARGS,
  SPAWN_ARGS,
  SPAWN_ENV_DESCRIPTOR,
} from "../fixtures/harness/harness-io";
import {
  buildServiceBackend,
  createMemoryEdge,
  openServiceClient,
  responseBody,
} from "../fixtures/state/service-harness";

const FIVE = [
  "queueDepth",
  "fsyncLatencyMs",
  "appendRatePerSec",
  "clientWaitMs",
  "snapshotCadenceFrames",
] as const;

describe("TC-11 telemetry", () => {
  test("stats carries the five metrics and the artifact records them", () => {
    const edge = createMemoryEdge();
    const backend = buildServiceBackend({ edge, root: "/memory/gh489-telemetry" });
    const client = openServiceClient(backend.server, {
      pid: 30_001,
      processStartMs: 1,
      buildId: "telemetry",
    });
    client.hello(1);

    client.request(2, {
      operation: "append",
      append: { kind: "telemetry", recordKey: "telemetry:1", payload: { ordinal: 1 } },
    });
    client.request(3, {
      operation: "appendBatch",
      appendBatch: {
        requests: [
          { kind: "telemetry", recordKey: "telemetry:2", payload: { ordinal: 2 } },
          { kind: "telemetry", recordKey: "telemetry:3", payload: { ordinal: 3 } },
        ],
      },
    });
    client.request(4, { operation: "stats" });

    const stats = responseBody(client.reply(4));
    expect(stats).toBeDefined();
    for (const key of FIVE) {
      expect(stats?.[key]).toBeTypeOf("number");
    }
    expect(stats?.snapshotCadenceFrames).toBe(10_000);

    const artifact = edge.text(backend.telemetryPath) ?? "";
    const lastLine = artifact
      .split("\n")
      .filter((line) => line.length > 0)
      .at(-1);
    expect(lastLine).toBeDefined();
    const recorded = JSON.parse(lastLine ?? "{}") as Record<string, unknown>;
    for (const key of FIVE) {
      expect(recorded[key]).toBeTypeOf("number");
    }
  }, 30_000);
});

/* ---------------- GH-490 AC-05: per-shard outbox lag --------------------- */

describe("AC-05 stats reports each served shard's outbox lag and names an unloaded one unknown", () => {
  const REF = "GH-490";
  const OTHER = "GH-491";
  const lagRoot = "/memory/gh490-outbox-lag";
  const intent = (
    effectId: string,
    state: string,
    extras: Record<string, unknown> = {},
    ref = REF,
  ) => ({
    schema: "delivery.outbox.effect.async.v1",
    effectId,
    class: "telemetry",
    ref,
    target: `commit.telemetry:${ref}`,
    state,
    attempts: state === "dead-lettered" ? 5 : 0,
    idempotencyKey: `outbox-async:telemetry:${effectId}`,
    recordedAt: "2026-12-13T10:00:00.000Z",
    ...extras,
  });

  test("the counts equal the fold and an unloaded shard is unknown, never zero", () => {
    const edge = createMemoryEdge();
    const backend = buildServiceBackend({
      edge,
      root: lagRoot,
      shardRecords: {
        [REF]: [
          buildRecord("outbox.effect", `outbox.async:${REF}:a`, 1, intent("a", "queued")),
          buildRecord("outbox.effect", `outbox.async:${REF}:b`, 2, intent("b", "in-flight")),
          buildRecord("outbox.effect", `outbox.async:${REF}:c`, 3, intent("c", "applied")),
          buildRecord(
            "outbox.effect",
            `outbox.async:${REF}:d`,
            4,
            intent("d", "dead-lettered", { lastFailure: "boom" }),
          ),
          buildRecord(
            "outbox.effect",
            `outbox.async:${REF}:e`,
            5,
            intent("e", "dropped", { reason: "outbox-full" }),
          ),
        ],
        [OTHER]: [],
      },
    });
    const client = openServiceClient(backend.server, {
      pid: 31_001,
      processStartMs: 1,
      buildId: "lag",
      changeRef: REF,
    });
    client.hello(1);

    // Load the change shard by touching it; the other shard stays unloaded.
    client.request(2, {
      operation: "readRecords",
      shard: { root: lagRoot, shard: REF },
      readRecords: { atSeq: 5, keyPrefix: `outbox.async:${REF}:` },
    } as never);

    client.request(3, { operation: "stats" });
    const body = responseBody(client.reply(3)) as
      | { outbox?: readonly Record<string, unknown>[] }
      | undefined;
    const facts = body?.outbox ?? [];
    const byShard = new Map(facts.map((fact) => [String(fact.shard), fact]));
    expect(byShard.get("group")).toMatchObject({
      state: "known",
      pending: 0,
      applied: 0,
      deadLettered: 0,
      dropped: 0,
    });
    expect(byShard.get(REF)).toMatchObject({
      state: "known",
      pending: 2,
      inFlight: 1,
      applied: 1,
      deadLettered: 1,
      dropped: 1,
    });
    expect(byShard.get(OTHER)).toMatchObject({ state: "unknown" });
    expect(byShard.get(OTHER)?.pending).toBeUndefined();
    // The delivered five facts stay beside the lag facts.
    for (const key of FIVE) expect(body?.[key]).toBeTypeOf("number");

    client.request(4, { operation: "stats", shard: { root: lagRoot, shard: REF } } as never);
    const one = responseBody(client.reply(4)) as { outbox?: readonly unknown[] } | undefined;
    expect(one?.outbox).toHaveLength(1);

    // The artifact carries the same snapshot, lag included.
    const artifact = (edge.text(backend.telemetryPath) ?? "").trim().split("\n").filter(Boolean);
    expect(artifact.length).toBeGreaterThan(0);
    expect(artifact.at(-1)).toContain('"outbox"');
  }, 30_000);
});

/* ---------- GH-490 PH-05: an intent enqueued later drains in place -------- */

describe("PH-05 an intent enqueued after the service starts drains without a restart", () => {
  const waitUntil = async (predicate: () => boolean, timeoutMs = 2_000): Promise<void> => {
    const started = Date.now();
    while (!predicate()) {
      if (Date.now() - started > timeoutMs) throw new Error("timed out waiting for the drain");
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  };

  test("the running drain's later pass applies a late intent once", async () => {
    const late: AsyncEffectIntent = {
      schema: "delivery.outbox.effect.async.v1",
      effectId: "late-1",
      class: "telemetry",
      ref: "GH-490",
      target: "commit.telemetry:GH-490",
      state: "queued",
      attempts: 0,
      idempotencyKey: "outbox-async:telemetry:late-1",
      recordedAt: "2026-12-13T10:00:00.000Z",
    };
    const records: AsyncEffectIntent[] = [];
    const applied: string[] = [];
    const loop = startOutboxDrain({
      shard: {
        records: () => records.map((intent) => ({ kind: "outbox.effect", payload: intent })),
        append: (intent) => {
          records.push(intent);
          return true;
        },
      },
      shardKey: "GH-490",
      consumer: {
        apply: async (intent) => {
          applied.push(intent.effectId);
          return { status: "applied" };
        },
      },
      nowMs: () => Date.now(),
      newFenceToken: () => crypto.randomUUID(),
      idleMs: 5,
      wait: (milliseconds) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)),
    });
    try {
      // The service is already draining an empty outbox when the intent lands
      // (no restart happens between the enqueue and the apply).
      await new Promise((resolve) => setTimeout(resolve, 25));
      expect(applied).toEqual([]);
      records.push(late);
      await waitUntil(() => applied.length === 1);
      expect(applied).toEqual(["late-1"]);
      await new Promise((resolve) => setTimeout(resolve, 25));
      expect(applied).toEqual(["late-1"]);
    } finally {
      loop.stop();
      await loop.whenIdle();
    }
  }, 30_000);
});

/* ---------------- GH-593 TC-11 resource failures stay non-gating ---------- */

describe("GH-593 TC-11 resource sink and sampler failures never change outcomes", () => {
  const WORK_ITEM_REF = "GH-593";
  const SESSION_ID = "ses_resource_failure";
  const stepStart = (sessionID: string): string =>
    JSON.stringify({ type: "step_start", timestamp: 1, sessionID, part: { type: "step-start" } });
  const stepFinish = (sessionID: string): string =>
    JSON.stringify({
      type: "step_finish",
      timestamp: 3,
      sessionID,
      part: { type: "step-finish", reason: "stop" },
    });
  const makePort = (fake: FakeStreamStarter) =>
    createOpencodeSession({
      command: HARNESS_COMMAND,
      runner: async () => ({ stdout: "", stderr: "", status: 0, timedOut: false }),
      starter: fake.starter,
      buildEnvironment: declaredBuildEnvironment(createFakeCredentialPort()),
      classify: classifier,
      assembleLiveness,
      now: () => FIXED_NOW,
      spawnArgs: SPAWN_ARGS,
      resumeArgs: RESUME_ARGS,
      listArgs: LIST_ARGS,
    });
  const spawnInput = () => ({
    workItemRef: WORK_ITEM_REF,
    prompt: "worker prompt",
    descriptor: SPAWN_ENV_DESCRIPTOR,
  });

  test("failing append and sampler seams keep worker output identical and ledger/capsule bytes unchanged", async () => {
    mkdirSync(join(process.cwd(), "tmp/tmpdir"), { recursive: true });
    const root = mkdtempSync(join(process.cwd(), "tmp/tmpdir/gh593-failure-"));
    try {
      const ledgerFile = join(root, "ledger.jsonl");
      const capsuleFile = join(root, "events.jsonl");
      writeFileSync(ledgerFile, '{"ledger":"seeded"}\n', "utf8");
      writeFileSync(capsuleFile, '{"capsule":"seeded"}\n', "utf8");
      const ledgerBefore = readFileSync(ledgerFile, "utf8");
      const capsuleBefore = readFileSync(capsuleFile, "utf8");

      const baselineFake = createFakeStreamStarter({
        lines: [stepStart(SESSION_ID), stepFinish(SESSION_ID)],
        autoEnd: true,
      });
      const baselinePort = makePort(baselineFake);
      const baselineSpawn = await baselinePort.spawn(spawnInput());
      expect(baselineSpawn.ok).toBe(true);
      if (!baselineSpawn.ok) return;
      const baselineCollect = await baselinePort.collect({ handle: baselineSpawn.value });
      const baselineOutput = JSON.stringify({
        spawn: baselineSpawn.value,
        collect: baselineCollect,
        invocations: baselineFake.invocations.map((entry) => ({
          file: entry.file,
          args: entry.args,
        })),
      });

      const failingFake = createFakeStreamStarter({
        lines: [stepStart(SESSION_ID), stepFinish(SESSION_ID)],
        autoEnd: true,
      });
      const failingPort = makePort(failingFake);
      const failingSink: ResourceSpanSink = {
        append: () => {
          throw new Error("resource sink append failed");
        },
      };
      let tick = 1000;
      const guard = guardResourceWorkerSpans(
        failingPort,
        { resources: { enabled: true } },
        {
          sink: failingSink,
          nowMs: () => {
            tick += 250;
            return tick;
          },
          sampler: {
            beginSpan: () => {
              throw new Error("sampler begin failed");
            },
            endSpan: () => {
              throw new Error("sampler end failed");
            },
          },
        },
      );
      expect(guard.ok).toBe(true);
      if (!guard.ok || !guard.active) return;
      const spawn = await guard.port.spawn(spawnInput());
      expect(spawn.ok).toBe(true);
      if (!spawn.ok) return;
      const collect = await guard.port.collect({ handle: spawn.value });
      const guardedOutput = JSON.stringify({
        spawn: spawn.value,
        collect,
        invocations: failingFake.invocations.map((entry) => ({
          file: entry.file,
          args: entry.args,
        })),
      });
      expect(guardedOutput).toBe(baselineOutput);
      expect(readFileSync(ledgerFile, "utf8")).toBe(ledgerBefore);
      expect(readFileSync(capsuleFile, "utf8")).toBe(capsuleBefore);
      expect(existsSync(join(root, "resource-accounting"))).toBe(false);
      expect(readdirSync(root).sort()).toEqual(["events.jsonl", "ledger.jsonl"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("sampler host-fact, append and store failures are swallowed and counted", () => {
    let now = 0;
    const failingReader = createResourceSampler({
      intervalMs: 1000,
      nowMs: () => now,
      readHostFacts: () => {
        throw new Error("host facts unavailable");
      },
      append: () => {
        throw new Error("sample append failed");
      },
    });
    expect(() => {
      failingReader.start();
      failingReader.beginSpan();
      failingReader.sampleNow();
      failingReader.endSpan();
    }).not.toThrow();
    expect(failingReader.stats().samples).toBe(0);
    expect(failingReader.stats().failures).toBeGreaterThan(0);

    let cpuTimeTotalMs = 100;
    let samplesAttempted = 0;
    const failingAppend = createResourceSampler({
      intervalMs: 1000,
      nowMs: () => now,
      readHostFacts: () => ({ cpuTimeTotalMs, memoryUsedBytes: 10 }),
      append: () => {
        samplesAttempted += 1;
        throw new Error("sample append failed");
      },
    });
    failingAppend.start();
    failingAppend.beginSpan();
    now = 1000;
    cpuTimeTotalMs = 120;
    const sample = failingAppend.sampleNow();
    expect(sample?.cpuTimeDeltaMs).toBe(20);
    expect(samplesAttempted).toBe(1);
    expect(failingAppend.stats().samples).toBe(0);
    expect(failingAppend.stats().failures).toBe(1);
    expect(() => failingAppend.endSpan()).not.toThrow();

    mkdirSync(join(process.cwd(), "tmp/tmpdir"), { recursive: true });
    const root = mkdtempSync(join(process.cwd(), "tmp/tmpdir/gh593-store-fail-"));
    try {
      const store = createNodeResourceAccountingStore(join(root, "missing"), WORK_ITEM_REF);
      const appended = store.append(
        buildResourceSpanRecord({
          spanId: "span-fail",
          kind: "worker",
          changeRef: WORK_ITEM_REF,
          startedAtMs: 0,
          endedAtMs: 10,
        }),
      );
      expect(appended.ok).toBe(false);
      if (!appended.ok) expect(appended.code).toBe("state.root.missing");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});
