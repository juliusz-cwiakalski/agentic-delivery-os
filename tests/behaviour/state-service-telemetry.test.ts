/**
 * TC-11 / AC-11 / PROOF-11 (GH-489 PH-02) — `state service stats` reports queue
 * depth, fsync latency, append rate, client wait time and snapshot cadence, and
 * the same five facts land in the append-only host-local telemetry artifact.
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { parseDocument } from "yaml";
import { createOpencodeSession } from "../../packages/adapters/src/harness/index";
import {
  createNodeResourceAccountingStore,
  createResourceSampler,
  guardResourceWorkerSpans,
  type ResourceSpanSink,
} from "../../packages/adapters/src/host/index";
import { createNodeMutationTree } from "../../packages/adapters/src/host/mutation-runner";
import { createObligationPolicyRunner } from "../../packages/adapters/src/host/obligation-runner";
import { startOutboxDrain } from "../../packages/core/src/app/outbox-drainer";
import type {
  AsyncEffectIntent,
  ContractDocument,
  ContractYamlPort,
  MutationTreePort,
  ObligationEvidencePutRequest,
} from "../../packages/core/src/contracts/index";
import { decideCommandPolicy } from "../../packages/core/src/domain/command-policy";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { runObligationMutation } from "../../packages/core/src/domain/obligation-mutate";
import { runObligationLeg } from "../../packages/core/src/domain/obligation-run";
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

describe("GH-593 PH-07-S04 removal exclusion and obligation failure diagnostics", () => {
  const port: ContractYamlPort = {
    parse: (text) => {
      const document = parseDocument(text, {
        schema: "core",
        uniqueKeys: true,
        prettyErrors: false,
      });
      if (document.errors.length > 0) return { ok: false, reason: "parse" };
      return { ok: true, value: document.toJS() };
    },
  };

  const S04_CONTRACT = `schemaVersion: "change.contract.v1"
changeRef: "GH-999"
revision: 1
generatedBy: "contract set@0.1.0"
title: "Fixture removal and diagnostics contract"
kind: "feature"
goal:
  statement: "The fixture is a valid stored contract."
  docs: none
  scope: { in: ["One fixture."], interfaces: [] }
  nonGoals: []
criteria:
  - { id: AC-01, type: example, statement: "The fixture criterion parses." }
facts: []
decisions: { taken: [], openQuestions: [] }
proofs:
  obligations:
    - id: PROOF-01
      criterion: AC-01
      establishes: "The cited test run is attributable and the removal keeps its own tests."
      observable: "The evidence diagnostics and the removal revert input."
      predicate: "A failing test is named with redacted output and the proof test is not reverted."
      method: command
      notProven: "That mutations cover every branch."
      test: TC-01
      command: {cite: gate}
      expectedOnBase: red
      requiredForMerge: true
  tests:
    - {id: TC-01, path: "tests/behaviour/example.test.ts", case: "the example test runs"}
work:
  commands:
    - name: gate
      spec: { argv: ["bun", "test", "tests/behaviour/example.test.ts"], cwd: ".", origin: tool }
  phases:
    - id: PH-01
      title: "Prove the fixture"
      goal: "One phase."
      criteria: ["AC-01"]
      paths: ["src/impl.ts", "tests/behaviour/example.test.ts", "doc/spec/feature.md"]
      steps:
        - { id: PH-01-S01, action: "First step.", verify: [{cite: gate}] }
      verify: [{cite: gate}]
      dependsOn: []
      handover: { required: false, nextInputs: [] }
flags: { active: [], removed: [], risks: [] }
`;

  const documentOf = (): ContractDocument => {
    const parsed = parseContractDocument(S04_CONTRACT, port, { milestone: { required: false } });
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
    return parsed.document;
  };

  test("obligation run evidence names the failing test with bounded redacted output", async () => {
    mkdirSync(join(process.cwd(), "tmp/tmpdir"), { recursive: true });
    const root = mkdtempSync(join(process.cwd(), "tmp/tmpdir/gh593-s04-evidence-"));
    const worktreeRoot = join(root, "worktree");
    mkdirSync(worktreeRoot, { recursive: true });
    try {
      const evidenceBodies: Uint8Array[] = [];
      const policy = createObligationPolicyRunner({
        decide: decideCommandPolicy,
        spawn: async () => ({
          stdout: [
            "tests/behaviour/example.test.ts:",
            "(fail) rejects a tampered value [12.00ms]",
            "error: expect(received).toBe(expected)",
            "Expected: 2",
            "Received: 1",
            "PROBE_SECRET_TOKEN=super-secret-value",
            `at /home/${"alice"}/secret/project/src/impl.ts:12:3`,
            " 1 pass",
            " 1 fail",
            "Ran 2 tests across 1 file.",
            `${"x".repeat(1400)}`,
          ].join("\n"),
          stderr: "",
          status: 1,
          timedOut: false,
        }),
        environment: { PATH: "/usr/bin:/bin", HOME: root },
      });
      const outcome = await runObligationLeg({
        contract: documentOf(),
        leg: "candidate",
        obligationId: "PROOF-01",
        baseRef: "main-tools",
        allowlist: [["bun", "test"]],
        git: {
          headSha: () => "c".repeat(40),
          mergeBase: () => "b".repeat(40),
        },
        tree: {
          candidate: () => ({ ok: true, root: worktreeRoot, tree: "a".repeat(64) }),
          materializeBase: () => ({ ok: true, root: worktreeRoot, tree: "a".repeat(64) }),
          cleanup: () => undefined,
        },
        policy,
        evidence: {
          put: (request: ObligationEvidencePutRequest) => {
            evidenceBodies.push(request.body);
            return { ok: true, ref: "e".repeat(64) };
          },
        },
        capsule: {
          append: (request) => ({
            ok: true,
            appended: true,
            sequence: 1,
            eventKey: request.eventKey,
          }),
        },
        environmentFingerprint: "f".repeat(64),
        toolVersion: "0.0.0",
        runId: "s04-run",
        nowMs: () => 1_000,
        nowIso: () => "2026-12-25T10:00:00.000Z",
      });
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      expect(outcome.records[0]?.status).toBe("FAIL");
      expect(evidenceBodies).toHaveLength(1);
      const decoded = new TextDecoder().decode(evidenceBodies[0]);
      expect(decoded).not.toContain("super-secret-value");
      expect(decoded).not.toContain("/home/alice");
      const body = JSON.parse(decoded) as Record<string, unknown>;
      const diagnostics = body.failureDiagnostics as Record<string, unknown> | undefined;
      expect(diagnostics).toBeDefined();
      expect(String(diagnostics?.failingTest ?? "")).toContain("rejects a tampered value");
      const excerpt = String(diagnostics?.outputExcerpt ?? "");
      expect(excerpt).toContain("Expected: 2");
      expect(excerpt).toContain("Received: 1");
      expect(excerpt).not.toContain("super-secret-value");
      expect(excerpt).not.toContain("/home/alice");
      expect(excerpt.length).toBeLessThanOrEqual(1200);
      const attempts = body.attempts as readonly Record<string, unknown>[];
      expect(attempts[0]?.failingTest).toContain("rejects a tampered value");
      expect(String(body.result ?? "")).not.toContain("super-secret-value");
      expect(String(body.result ?? "")).not.toContain("/home/alice");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("removal excludes the proof own test paths from the revert set and the adapter keeps them", async () => {
    mkdirSync(join(process.cwd(), "tmp/tmpdir"), { recursive: true });
    const root = mkdtempSync(join(process.cwd(), "tmp/tmpdir/gh593-s04-removal-"));
    try {
      let captured:
        | { readonly paths: readonly string[]; readonly excludePaths?: readonly string[] }
        | undefined;
      const tree: MutationTreePort = {
        copy: () => undefined,
        apply: () => undefined,
        remove: () => undefined,
        revertToBase: (_destinationRoot, _sourceRoot, input) => {
          captured = input;
        },
      };
      const outcome = await runObligationMutation({
        contract: documentOf(),
        obligationId: "PROOF-01",
        role: "reviewer",
        faultSet: undefined,
        removal: true,
        baseRef: "main-tools",
        mergeBase: "b".repeat(40),
        git: {
          headSha: () => "c".repeat(40),
          mergeBase: () => "b".repeat(40),
        },
        allowlist: [["bun", "test"]],
        worktreeRoot: join(root, "source"),
        tempRoot: join(root, "temporary"),
        runId: "s04-removal",
        clock: () => "2026-12-25T10:00:00.000Z",
        nowMs: () => 1_000,
        tree,
        policy: {
          run: async () => ({
            record: {
              outcome: "failed",
              exitCode: 1,
              result: "exit 1: (fail) rejects a tampered value",
              decisionId: "decision-s04",
            },
            stdout: "(fail) rejects a tampered value\n 1 fail\n",
            stderr: "",
          }),
        },
      });
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      expect(outcome.record.status).toBe("killed");
      expect(captured).toBeDefined();
      expect(captured?.paths).toContain("src/impl.ts");
      expect(captured?.paths).toContain("doc/spec/feature.md");
      expect(captured?.excludePaths).toContain("tests/behaviour/example.test.ts");

      const source = join(root, "repo");
      const destination = join(root, "copy");
      mkdirSync(join(source, "src"), { recursive: true });
      mkdirSync(join(source, "tests/behaviour"), { recursive: true });
      mkdirSync(join(source, "doc/spec"), { recursive: true });
      const git = (cwd: string, args: readonly string[]): string => {
        const result = spawnSync("git", [...args], {
          cwd,
          encoding: "utf8",
          env: {
            PATH: process.env.PATH ?? "/usr/bin:/bin",
            GIT_AUTHOR_NAME: "GH-593 fixture",
            GIT_AUTHOR_EMAIL: "fixture@example.invalid",
            GIT_COMMITTER_NAME: "GH-593 fixture",
            GIT_COMMITTER_EMAIL: "fixture@example.invalid",
            GIT_CONFIG_GLOBAL: "/dev/null",
            GIT_CONFIG_SYSTEM: "/dev/null",
            GIT_TERMINAL_PROMPT: "0",
          },
        });
        if (result.status !== 0) {
          throw new Error(
            `git ${args.join(" ")} failed: ${result.stderr || result.error?.message}`,
          );
        }
        return result.stdout;
      };
      git(source, ["init", "-q"]);
      writeFileSync(join(source, "src/impl.ts"), "export const value = () => 1;\n", "utf8");
      writeFileSync(
        join(source, "tests/behaviour/example.test.ts"),
        "expect(1).toBe(1);\n",
        "utf8",
      );
      writeFileSync(join(source, "doc/spec/feature.md"), "# base\n", "utf8");
      git(source, ["add", "."]);
      git(source, ["commit", "-q", "-m", "base"]);
      const baseSha = git(source, ["rev-parse", "HEAD"]).trim();
      writeFileSync(join(source, "src/impl.ts"), "export const value = () => 2;\n", "utf8");
      writeFileSync(
        join(source, "tests/behaviour/example.test.ts"),
        "expect(2).toBe(2);\n",
        "utf8",
      );
      writeFileSync(join(source, "doc/spec/feature.md"), "# candidate\n", "utf8");
      git(source, ["add", "."]);
      git(source, ["commit", "-q", "-m", "candidate"]);
      const adapter = createNodeMutationTree();
      adapter.copy(source, destination);
      adapter.revertToBase?.(destination, source, {
        mergeBase: baseSha,
        paths: ["src/impl.ts", "tests/behaviour/example.test.ts", "doc/spec/feature.md"],
        excludePaths: ["tests/behaviour/example.test.ts"],
      });
      expect(readFileSync(join(destination, "src/impl.ts"), "utf8")).toBe(
        "export const value = () => 1;\n",
      );
      expect(readFileSync(join(destination, "doc/spec/feature.md"), "utf8")).toBe("# base\n");
      expect(readFileSync(join(destination, "tests/behaviour/example.test.ts"), "utf8")).toBe(
        "expect(2).toBe(2);\n",
      );
      expect(dirname(join(destination, "src/impl.ts"))).toContain("copy");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("a proof with no own test path reverts changed source and docs normally, and the adapter treats an absent exclusion list as no exclusion", async () => {
    mkdirSync(join(process.cwd(), "tmp/tmpdir"), { recursive: true });
    const root = mkdtempSync(join(process.cwd(), "tmp/tmpdir/gh593-s04-no-own-test-"));
    try {
      const noOwnTestContract = S04_CONTRACT.replace("      test: TC-01\n", "").replace(
        'argv: ["bun", "test", "tests/behaviour/example.test.ts"]',
        'argv: ["bun", "run", "check"]',
      );
      const noOwnTestDocument = (): ContractDocument => {
        const parsed = parseContractDocument(noOwnTestContract, port, {
          milestone: { required: false },
        });
        if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
        return parsed.document;
      };
      let captured:
        | { readonly paths: readonly string[]; readonly excludePaths?: readonly string[] }
        | undefined;
      const tree: MutationTreePort = {
        copy: () => undefined,
        apply: () => undefined,
        remove: () => undefined,
        revertToBase: (_destinationRoot, _sourceRoot, input) => {
          captured = input;
        },
      };
      const outcome = await runObligationMutation({
        contract: noOwnTestDocument(),
        obligationId: "PROOF-01",
        role: "reviewer",
        faultSet: undefined,
        removal: true,
        baseRef: "main-tools",
        mergeBase: "b".repeat(40),
        git: {
          headSha: () => "c".repeat(40),
          mergeBase: () => "b".repeat(40),
        },
        allowlist: [["bun", "run"]],
        worktreeRoot: join(root, "source"),
        tempRoot: join(root, "temporary"),
        runId: "s04-no-own-test",
        clock: () => "2026-12-25T10:00:00.000Z",
        nowMs: () => 1_000,
        tree,
        policy: {
          run: async () => ({
            record: {
              outcome: "failed",
              exitCode: 1,
              result: "exit 1: (fail) reverts the source",
              decisionId: "decision-s04-no-own-test",
            },
            stdout: "(fail) reverts the source\n 1 fail\n",
            stderr: "",
          }),
        },
      });
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      expect(outcome.record.status).toBe("killed");
      expect(captured).toBeDefined();
      expect(captured?.paths).toContain("src/impl.ts");
      expect(captured?.paths).toContain("doc/spec/feature.md");
      expect(captured?.excludePaths).toBeUndefined();

      const source = join(root, "repo");
      const destination = join(root, "copy");
      mkdirSync(join(source, "src"), { recursive: true });
      mkdirSync(join(source, "tests/behaviour"), { recursive: true });
      mkdirSync(join(source, "doc/spec"), { recursive: true });
      const git = (cwd: string, args: readonly string[]): string => {
        const result = spawnSync("git", [...args], {
          cwd,
          encoding: "utf8",
          env: {
            PATH: process.env.PATH ?? "/usr/bin:/bin",
            GIT_AUTHOR_NAME: "GH-593 fixture",
            GIT_AUTHOR_EMAIL: "fixture@example.invalid",
            GIT_COMMITTER_NAME: "GH-593 fixture",
            GIT_COMMITTER_EMAIL: "fixture@example.invalid",
            GIT_CONFIG_GLOBAL: "/dev/null",
            GIT_CONFIG_SYSTEM: "/dev/null",
            GIT_TERMINAL_PROMPT: "0",
          },
        });
        if (result.status !== 0) {
          throw new Error(
            `git ${args.join(" ")} failed: ${result.stderr || result.error?.message}`,
          );
        }
        return result.stdout;
      };
      git(source, ["init", "-q"]);
      writeFileSync(join(source, "src/impl.ts"), "export const value = () => 1;\n", "utf8");
      writeFileSync(
        join(source, "tests/behaviour/example.test.ts"),
        "expect(1).toBe(1);\n",
        "utf8",
      );
      writeFileSync(join(source, "doc/spec/feature.md"), "# base\n", "utf8");
      git(source, ["add", "."]);
      git(source, ["commit", "-q", "-m", "base"]);
      const baseSha = git(source, ["rev-parse", "HEAD"]).trim();
      writeFileSync(join(source, "src/impl.ts"), "export const value = () => 2;\n", "utf8");
      writeFileSync(
        join(source, "tests/behaviour/example.test.ts"),
        "expect(2).toBe(2);\n",
        "utf8",
      );
      writeFileSync(join(source, "doc/spec/feature.md"), "# candidate\n", "utf8");
      git(source, ["add", "."]);
      git(source, ["commit", "-q", "-m", "candidate"]);
      const adapter = createNodeMutationTree();
      adapter.copy(source, destination);
      adapter.revertToBase?.(destination, source, {
        mergeBase: baseSha,
        paths: ["src/impl.ts", "tests/behaviour/example.test.ts", "doc/spec/feature.md"],
      });
      expect(readFileSync(join(destination, "src/impl.ts"), "utf8")).toBe(
        "export const value = () => 1;\n",
      );
      expect(readFileSync(join(destination, "doc/spec/feature.md"), "utf8")).toBe("# base\n");
      expect(readFileSync(join(destination, "tests/behaviour/example.test.ts"), "utf8")).toBe(
        "expect(1).toBe(1);\n",
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});
