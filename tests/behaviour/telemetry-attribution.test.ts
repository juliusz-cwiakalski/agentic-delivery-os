/**
 * TC-TELEMETRY-006..008 — the five attribution dimensions on every stored step,
 * the no-misattribution rule for unattributable steps, the substrate join over
 * the delivered economics and command-audit identity, and the production
 * composition that carries a claimed identity and the audit-correlated run id
 * into the stored record (AC-F2-1).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { createProductionTelemetrySink } from "../../packages/cli/src/production";
import {
  createNodeResourceHostFactsReader,
  createResourceSampler,
} from "../../packages/adapters/src/host/index";
import {
  RESULT_SCHEMA_VERSION,
  TELEMETRY_UNATTRIBUTED_DIMENSION_RULE,
} from "../../packages/core/src/contracts/index";
import {
  buildResourceSampleRecord,
  buildResourceSpanRecord,
  joinResourceSamples,
} from "../../packages/core/src/domain/resources";
import { joinAttributionSubstrates } from "../../packages/core/src/domain/telemetry-attribution";
import { decodeTelemetryStepFrame } from "../../packages/core/src/domain/telemetry-ingest";
import {
  appendAuditInvocation,
  readAuditLedger,
  readTelemetryCaptureOutcomes,
  readTelemetrySteps,
} from "../../packages/core/src/state/index";
import { completeTokenFrame } from "../fixtures/harness/scenarios/stream";
import {
  AGENT_ROLE,
  claimedIdentity,
  frameContext,
  LANE,
  MODEL_A,
  MODEL_B,
  makeRestartRecord,
  makeStepRecord,
  makeTelemetryStore,
  REPOSITORY,
  RUN_A,
  reasonCount,
  recordingSubstrates,
  removeRoot,
  SESSION_A,
  SESSION_B,
  seedRestarts,
  T1,
  TELEMETRY_NOW_ISO,
  TELEMETRY_NOW_MS,
  TELEMETRY_REF,
  type TelemetryStoreFixture,
  tallyLines,
} from "../fixtures/telemetry";

const roots: string[] = [];

const store = (label: string): TelemetryStoreFixture => {
  const fixture = makeTelemetryStore(`attribution-${label}`);
  roots.push(fixture.root);
  return fixture;
};

afterEach(() => {
  for (const root of roots.splice(0)) removeRoot(root);
});

const decode = (line: string, override: Parameters<typeof frameContext>[0] = {}) =>
  decodeTelemetryStepFrame(JSON.parse(line), frameContext(override));

describe("TC-TELEMETRY-006 the five attribution fields plus step timing", () => {
  test("each stored record carries ticket, repository, lane, agentRole, model, and timing", async () => {
    const fixture = store("fields");
    const first = decode(completeTokenFrame("ses_a"), {
      sessionId: SESSION_A,
      runId: RUN_A,
      model: MODEL_A,
      claimed: claimedIdentity({ lane: LANE, agentRole: AGENT_ROLE }),
    });
    expect(first.kind).toBe("captured");
    if (first.kind !== "captured") return;
    expect(first.record.ticket).toBe(TELEMETRY_REF);
    expect(first.record.repository).toBe(REPOSITORY);
    expect(first.record.lane).toBe(LANE);
    expect(first.record.agentRole).toBe(AGENT_ROLE);
    expect(first.record.model).toBe(MODEL_A);
    expect(first.record.finishedAt).not.toBeNull();
    expect(first.record.warnings).toEqual([]);
    // A second lane/role/model in the same delivery keeps its own identity.
    const second = decode(completeTokenFrame("ses_b"), {
      sessionId: SESSION_B,
      runId: RUN_A,
      model: MODEL_B,
      claimed: claimedIdentity({ lane: "lane-beta", agentRole: "planner" }),
    });
    expect(second.kind).toBe("captured");
    if (second.kind !== "captured") return;
    expect(second.record.lane).toBe("lane-beta");
    expect(second.record.agentRole).toBe("planner");
    expect(second.record.model).toBe(MODEL_B);
    expect(fixture.store).toBeDefined();
  }, 30_000);

  test("a record with a missing dimension is not silently complete", () => {
    const decoded = decode(completeTokenFrame("ses_missing"), {
      claimed: claimedIdentity({ lane: null }),
    });
    expect(decoded.kind).toBe("captured");
    if (decoded.kind !== "captured") return;
    expect(decoded.record.lane).toBeNull();
    expect(decoded.record.warnings.some((warning) => warning.field === "lane")).toBe(true);
  }, 30_000);
});

describe("TC-TELEMETRY-007 unattributable steps are classified degradation", () => {
  test("an absent lane and role are null with unattributable-step warnings", () => {
    const decoded = decode(completeTokenFrame("ses_unattributed"), {
      claimed: claimedIdentity({ lane: null, agentRole: null }),
      model: null,
    });
    expect(decoded.kind).toBe("captured");
    if (decoded.kind !== "captured") return;
    expect(decoded.record.lane).toBeNull();
    expect(decoded.record.agentRole).toBeNull();
    expect(decoded.record.model).toBeNull();
    const fields = decoded.record.warnings
      .filter((warning) => warning.reason === "unattributable-step")
      .map((warning) => warning.field)
      .sort();
    expect(fields).toEqual(["agentRole", "lane", "model"]);
    // Never a guessed default: no dimension carries a fabricated value.
    expect(decoded.record.lane).not.toBe("unknown");
    expect(decoded.record.agentRole).not.toBe("unknown");
  }, 30_000);

  test("the declared rule is exclude-and-disclose, applied the same way on every dimension", () => {
    expect(TELEMETRY_UNATTRIBUTED_DIMENSION_RULE).toBe("exclude-and-disclose");
    const tally = tallyLines(
      [completeTokenFrame("ses_unattributed")],
      frameContext({
        claimed: claimedIdentity({ lane: null, agentRole: null }),
      }),
    );
    expect(reasonCount(tally, "unattributable-step")).toBeGreaterThanOrEqual(2);
    expect(tally.counts.degraded).toBe(1);
  }, 30_000);

  test("a paired fully-attributed control carries no unattributable warning", () => {
    const decoded = decode(completeTokenFrame("ses_control"));
    expect(decoded.kind).toBe("captured");
    if (decoded.kind !== "captured") return;
    expect(
      decoded.record.warnings.some((warning) => warning.reason === "unattributable-step"),
    ).toBe(false);
  }, 30_000);
});

describe("TC-TELEMETRY-008 attribution joins the delivered substrates", () => {
  test("the join reads exactly the economics session and the audit identity", () => {
    const recording = recordingSubstrates();
    const attribution = joinAttributionSubstrates(
      {
        workItemRef: TELEMETRY_REF,
        runId: RUN_A,
        sessionId: SESSION_A,
        repository: REPOSITORY,
        model: MODEL_A,
      },
      recording.substrates,
    );
    expect(recording.calls).toEqual([`session:${SESSION_A}`, `claimed:${RUN_A}`]);
    expect(attribution.lane).toBe(LANE);
    expect(attribution.agentRole).toBe(AGENT_ROLE);
    expect(attribution.ticket).toBe(TELEMETRY_REF);
    expect(attribution.repository).toBe(REPOSITORY);
    expect(attribution.model).toBe(MODEL_A);
    expect(attribution.warnings).toEqual([]);
  }, 30_000);

  test("a session identity from economics is preferred over the caller's run id", () => {
    const recording = recordingSubstrates({
      session: { sessionId: SESSION_A, runId: "run-from-economics" },
    });
    const attribution = joinAttributionSubstrates(
      {
        workItemRef: TELEMETRY_REF,
        runId: RUN_A,
        sessionId: SESSION_A,
        repository: REPOSITORY,
        model: MODEL_A,
      },
      recording.substrates,
    );
    expect(recording.calls[0]).toBe(`session:${SESSION_A}`);
    expect(recording.calls[1]).toBe("claimed:run-from-economics");
    expect(attribution.lane).toBe(LANE);
  }, 30_000);

  test("two sessions in one delivery attribute to their own identities", () => {
    const recording = recordingSubstrates({ claimed: claimedIdentity({ lane: "lane-beta" }) });
    const attribution = joinAttributionSubstrates(
      {
        workItemRef: TELEMETRY_REF,
        runId: RUN_A,
        sessionId: SESSION_B,
        repository: REPOSITORY,
        model: MODEL_B,
      },
      recording.substrates,
    );
    expect(attribution.lane).toBe("lane-beta");
    expect(attribution.model).toBe(MODEL_B);
  }, 30_000);

  test("the stored record keeps the step timing from the frame", () => {
    const decoded = decode(completeTokenFrame("ses_timing"));
    expect(decoded.kind).toBe("captured");
    if (decoded.kind !== "captured") return;
    expect(decoded.record.finishedAt).toBe(new Date(3).toISOString());
    expect(decoded.record.startedAt).toBeNull();
    expect(makeStepRecord({ finishedAt: T1 }).finishedAt).toBe(T1);
  }, 30_000);
});

describe("TC-TELEMETRY-008 the production composition joins the delivered substrates", () => {
  test("the audit-ledger claim and the audit-correlated run id reach the stored step record", () => {
    const fixture = store("production-compose");
    const audited = appendAuditInvocation(fixture.store, {
      runId: RUN_A,
      command: "spend",
      arguments: ["spend", "--ref", TELEMETRY_REF],
      exitCode: 0,
      timing: { totalMs: 1 },
      resultSchemaVersion: RESULT_SCHEMA_VERSION,
      outcomeClass: "success",
      scope: "workspace-a",
      startedAt: TELEMETRY_NOW_MS,
      agentIdentity: { kind: "claimed", value: "coder-ledger" },
    });
    if (!audited.ok) throw new Error(audited.error.code);
    seedRestarts(fixture.store, [
      makeRestartRecord({ ordinal: 1, sessionId: SESSION_A, runId: RUN_A }),
    ]);

    const sink = createProductionTelemetrySink({
      store: fixture.store,
      workItemRef: TELEMETRY_REF,
      runId: RUN_A,
      environment: {},
      environmentPrefix: "TEST_",
      treeRoot: REPOSITORY,
      repository: REPOSITORY,
      harnessVersion: "2.2.5",
      nowIso: () => TELEMETRY_NOW_ISO,
      newFenceToken: () => "production-compose-fence",
    });
    const frame: unknown = JSON.parse(completeTokenFrame(SESSION_A));
    sink.onFrame(frame, { sessionId: SESSION_A });

    const steps = readTelemetrySteps(fixture.store, TELEMETRY_REF);
    if (!steps.ok) throw new Error(steps.error.code);
    expect(steps.value.records).toHaveLength(1);
    const record = steps.value.records[0];
    // The claimed role is the audit ledger's recorded claim for this run —
    // not an invented default and not another run's value.
    expect(record?.agentRole).toBe("coder-ledger");
    // The stored run id is the invocation's audit run id, and it joins the
    // command-audit ledger by exactly that value.
    expect(record?.runId).toBe(RUN_A);
    const ledger = readAuditLedger(fixture.store, { limit: 8 });
    if (!ledger.ok) throw new Error(ledger.error.code);
    expect(ledger.value.records.some((entry) => entry.runId === record?.runId)).toBe(true);
    // The lane dimension stays unattributed and disclosed, never guessed.
    expect(record?.lane).toBeNull();
    expect(
      record?.warnings.some(
        (warning) => warning.reason === "unattributable-step" && warning.field === "lane",
      ),
    ).toBe(true);
    expect(sink.accounting().counts.captured).toBe(1);

    // Session close lands the durable ingest-accounting record (§10).
    sink.onSessionClose(SESSION_A);
    const captures = readTelemetryCaptureOutcomes(fixture.store, TELEMETRY_REF);
    if (!captures.ok) throw new Error(captures.error.code);
    expect(captures.value.records).toHaveLength(1);
    const capture = captures.value.records[0];
    expect(capture?.runId).toBe(RUN_A);
    expect(capture?.sessionId).toBe(SESSION_A);
    expect(capture?.counts.captured).toBe(1);
    expect(capture?.counts.failed).toBe(0);
    expect(capture?.byReason["unattributable-step"]).toBe(2);
  }, 30_000);

  test("without a ledger record, the invoking process's own claimed identity answers", () => {
    const fixture = store("production-compose-env");
    seedRestarts(fixture.store, [
      makeRestartRecord({ ordinal: 1, sessionId: SESSION_A, runId: RUN_A }),
    ]);
    const sink = createProductionTelemetrySink({
      store: fixture.store,
      workItemRef: TELEMETRY_REF,
      runId: RUN_A,
      environment: { TEST_AGENT_IDENTITY: "coder-invocation" },
      environmentPrefix: "TEST_",
      treeRoot: REPOSITORY,
      repository: REPOSITORY,
      nowIso: () => TELEMETRY_NOW_ISO,
      newFenceToken: () => "production-compose-fence",
    });
    sink.onFrame(JSON.parse(completeTokenFrame(SESSION_A)), { sessionId: SESSION_A });
    const steps = readTelemetrySteps(fixture.store, TELEMETRY_REF);
    if (!steps.ok) throw new Error(steps.error.code);
    expect(steps.value.records[0]?.agentRole).toBe("coder-invocation");
    expect(steps.value.records[0]?.runId).toBe(RUN_A);
  }, 30_000);
});

describe("GH-593 TC-06 resource sample attribution at the configured interval", () => {
  test("unique overlap sums CPU-time delta and memory bytes into one span", () => {
    const spans = [
      buildResourceSpanRecord({
        spanId: "span-worker",
        kind: "worker",
        changeRef: "GH-593",
        startedAtMs: 0,
        endedAtMs: 2000,
      }),
      buildResourceSpanRecord({
        spanId: "span-gate",
        kind: "gate",
        changeRef: "GH-593",
        gateId: "fast",
        startedAtMs: 20000,
        endedAtMs: 21000,
      }),
    ];
    const samples = [
      buildResourceSampleRecord({
        intervalStartMs: 0,
        intervalEndMs: 1000,
        cpuTimeDeltaMs: 5,
        memoryUsedBytes: 100,
      }),
      buildResourceSampleRecord({
        intervalStartMs: 1000,
        intervalEndMs: 2000,
        cpuTimeDeltaMs: 7,
        memoryUsedBytes: 200,
      }),
      buildResourceSampleRecord({
        intervalStartMs: 20000,
        intervalEndMs: 21000,
        cpuTimeDeltaMs: 3,
        memoryUsedBytes: 50,
      }),
      buildResourceSampleRecord({
        intervalStartMs: 5000,
        intervalEndMs: 6000,
        cpuTimeDeltaMs: 99,
        memoryUsedBytes: 999,
      }),
    ];
    const joined = joinResourceSamples(spans, samples);
    expect(joined).toHaveLength(2);
    expect(joined[0]).toMatchObject({
      span: { spanId: "span-worker" },
      facts: { cpuTimeDeltaMs: 12, memoryUsedBytes: 300 },
      coverage: "complete",
      status: "measured",
    });
    expect(joined[1]).toMatchObject({
      span: { spanId: "span-gate" },
      facts: { cpuTimeDeltaMs: 3, memoryUsedBytes: 50 },
      coverage: "complete",
      status: "measured",
    });
  }, 30_000);

  test("an interval overlapping two active spans marks both shared with no per-span value", () => {
    const spans = [
      buildResourceSpanRecord({
        spanId: "span-one",
        kind: "worker",
        changeRef: "GH-593",
        startedAtMs: 0,
        endedAtMs: 5000,
      }),
      buildResourceSpanRecord({
        spanId: "span-two",
        kind: "gate",
        changeRef: "GH-593",
        startedAtMs: 0,
        endedAtMs: 5000,
      }),
    ];
    const samples = [
      buildResourceSampleRecord({
        intervalStartMs: 1000,
        intervalEndMs: 2000,
        cpuTimeDeltaMs: 10,
        memoryUsedBytes: 1000,
      }),
    ];
    const joined = joinResourceSamples(spans, samples);
    for (const entry of joined) {
      expect(entry.coverage).toBe("shared");
      expect(entry.status).toBe("shared");
      expect(entry.facts).toBeUndefined();
    }
  }, 30_000);

  test("host-wide facts reader moves under real spawned child CPU work", () => {
    const reader = createNodeResourceHostFactsReader();
    const before = reader();
    expect(before).toBeDefined();
    if (before === undefined) return;
    const child = spawnSync(
      process.execPath,
      [
        "-e",
        "const end = Date.now() + 600; let spins = 0; while (Date.now() < end) { spins += 1; } if (spins <= 0) process.exit(1);",
      ],
      { encoding: "utf8", timeout: 15_000 },
    );
    expect(child.status).toBe(0);
    const after = reader();
    expect(after).toBeDefined();
    if (after === undefined) return;
    expect(after.cpuTimeTotalMs - before.cpuTimeTotalMs).toBeGreaterThan(50);
    expect(after.memoryUsedBytes).toBeGreaterThanOrEqual(0);
  }, 30_000);

  test("unaligned ticks with sequential sibling boundary clipping yield per-step and gate aggregate facts, not shared", () => {
    const samples: ResourceSampleRecord[] = [];
    let now = 1000;
    let cpu = 0;
    const ticks: (() => void)[] = [];
    const sampler = createResourceSampler({
      intervalMs: 1000,
      nowMs: () => now,
      readHostFacts: () => ({ cpuTimeTotalMs: cpu, memoryUsedBytes: 100 }),
      append: (record) => {
        samples.push(record);
        return { ok: true };
      },
      timer: {
        setInterval: (callback) => {
          ticks.push(callback);
          return 1;
        },
        clearInterval: () => undefined,
      },
    });
    const gateStart = now;
    sampler.beginSpan(gateStart);
    now = 1050;
    cpu = 5;
    const firstStart = now;
    sampler.beginSpan(firstStart);
    now = 1337;
    cpu = 20;
    for (const tick of ticks) tick();
    now = 2100;
    cpu = 50;
    sampler.endSpan(now);
    const secondStart = now;
    sampler.beginSpan(secondStart);
    now = 2500;
    cpu = 70;
    for (const tick of ticks) tick();
    now = 3000;
    cpu = 90;
    sampler.endSpan(now);
    sampler.endSpan(now);
    const gate = buildResourceSpanRecord({
      spanId: "gate",
      kind: "gate",
      changeRef: "GH-593",
      gateId: "fast",
      startedAtMs: gateStart,
      endedAtMs: 3000,
    });
    const first = buildResourceSpanRecord({
      spanId: "step-1",
      kind: "gate-step",
      changeRef: "GH-593",
      gateId: "fast",
      parentSpanId: "gate",
      stepId: "lint",
      startedAtMs: firstStart,
      endedAtMs: 2100,
    });
    const second = buildResourceSpanRecord({
      spanId: "step-2",
      kind: "gate-step",
      changeRef: "GH-593",
      gateId: "fast",
      parentSpanId: "gate",
      stepId: "typecheck",
      startedAtMs: secondStart,
      endedAtMs: 3000,
    });
    const joined = joinResourceSamples([gate, first, second], samples);
    const gateJoined = joined.find((entry) => entry.span.spanId === "gate");
    const firstJoined = joined.find((entry) => entry.span.spanId === "step-1");
    const secondJoined = joined.find((entry) => entry.span.spanId === "step-2");
    expect(gateJoined).toMatchObject({ coverage: "complete", status: "measured" });
    expect(firstJoined).toMatchObject({
      coverage: "complete",
      status: "measured",
      facts: { cpuTimeDeltaMs: 45, memoryUsedBytes: 200 },
    });
    expect(secondJoined).toMatchObject({
      coverage: "complete",
      status: "measured",
      facts: { cpuTimeDeltaMs: 40, memoryUsedBytes: 200 },
    });
    expect(gateJoined?.facts?.cpuTimeDeltaMs).toBe(90);
    expect(
      (firstJoined?.facts?.cpuTimeDeltaMs ?? 0) + (secondJoined?.facts?.cpuTimeDeltaMs ?? 0),
    ).toBeLessThanOrEqual(gateJoined?.facts?.cpuTimeDeltaMs ?? 0);
    expect(joined.some((entry) => entry.coverage === "shared")).toBe(false);
    for (const sample of samples) {
      const overlappingSteps = [first, second].filter(
        (span) =>
          (span.endedAtMs ?? span.startedAtMs) > sample.intervalStartMs &&
          span.startedAtMs < sample.intervalEndMs,
      );
      expect(overlappingSteps.length).toBeLessThanOrEqual(1);
    }
  }, 30_000);

  test("the worker-thread host facts reader moves under real spawned child CPU work", () => {
    const samples: ResourceSampleRecord[] = [];
    const sampler = createResourceSampler({
      intervalMs: 60_000,
      nowMs: () => Date.now(),
      readHostFacts: createNodeResourceHostFactsReader(),
      append: (record) => {
        samples.push(record);
        return { ok: true };
      },
      enabled: true,
      workerThread: true,
    });
    try {
      sampler.beginSpan(Date.now());
      const child = spawnSync(
        process.execPath,
        [
          "-e",
          "const end = Date.now() + 600; let spins = 0; while (Date.now() < end) { spins += 1; } if (spins <= 0) process.exit(1);",
        ],
        { encoding: "utf8", timeout: 15_000 },
      );
      expect(child.status).toBe(0);
      const sample = sampler.sampleNow();
      expect(sample).toBeDefined();
      expect(sample?.cpuTimeDeltaMs ?? 0).toBeGreaterThan(50);
      expect(samples.length).toBeGreaterThan(0);
      expect(sampler.stats().failures).toBe(0);
    } finally {
      sampler.endSpan(Date.now());
      sampler.stop();
    }
  }, 30_000);

  test("nested gate and step intervals attribute to the deepest leaf and gate facts aggregate without double counting", () => {
    const gate = buildResourceSpanRecord({
      spanId: "gate",
      kind: "gate",
      changeRef: "GH-593",
      gateId: "fast",
      startedAtMs: 0,
      endedAtMs: 3000,
    });
    const step = buildResourceSpanRecord({
      spanId: "step",
      kind: "gate-step",
      changeRef: "GH-593",
      gateId: "fast",
      stepId: "lint",
      parentSpanId: "gate",
      startedAtMs: 1000,
      endedAtMs: 2000,
    });
    const samples = [
      buildResourceSampleRecord({
        intervalStartMs: 0,
        intervalEndMs: 1000,
        cpuTimeDeltaMs: 2,
        memoryUsedBytes: 10,
      }),
      buildResourceSampleRecord({
        intervalStartMs: 1000,
        intervalEndMs: 2000,
        cpuTimeDeltaMs: 5,
        memoryUsedBytes: 20,
      }),
      buildResourceSampleRecord({
        intervalStartMs: 2000,
        intervalEndMs: 3000,
        cpuTimeDeltaMs: 3,
        memoryUsedBytes: 30,
      }),
    ];
    const joined = joinResourceSamples([gate, step], samples);
    const joinedGate = joined.find((entry) => entry.span.spanId === "gate");
    const joinedStep = joined.find((entry) => entry.span.spanId === "step");
    expect(joinedGate).toMatchObject({
      coverage: "complete",
      status: "measured",
      facts: { cpuTimeDeltaMs: 10, memoryUsedBytes: 60 },
    });
    expect(joinedStep).toMatchObject({
      coverage: "complete",
      status: "measured",
      facts: { cpuTimeDeltaMs: 5, memoryUsedBytes: 20 },
    });
  }, 30_000);

  test("sibling step spans under one gate mark the overlapping spans shared with no per-span value", () => {
    const gate = buildResourceSpanRecord({
      spanId: "gate",
      kind: "gate",
      changeRef: "GH-593",
      gateId: "fast",
      startedAtMs: 0,
      endedAtMs: 4000,
    });
    const first = buildResourceSpanRecord({
      spanId: "step-1",
      kind: "gate-step",
      changeRef: "GH-593",
      gateId: "fast",
      stepId: "one",
      parentSpanId: "gate",
      startedAtMs: 0,
      endedAtMs: 2000,
    });
    const second = buildResourceSpanRecord({
      spanId: "step-2",
      kind: "gate-step",
      changeRef: "GH-593",
      gateId: "fast",
      stepId: "two",
      parentSpanId: "gate",
      startedAtMs: 1000,
      endedAtMs: 3000,
    });
    const sample = buildResourceSampleRecord({
      intervalStartMs: 1200,
      intervalEndMs: 1800,
      cpuTimeDeltaMs: 9,
      memoryUsedBytes: 90,
    });
    const joined = joinResourceSamples([gate, first, second], [sample]);
    for (const entry of joined) {
      expect(entry.coverage).toBe("shared");
      expect(entry.status).toBe("shared");
      expect(entry.facts).toBeUndefined();
    }
  }, 30_000);

  test("an unclosed span is bounded to its observed boundary and never poisons a later span", () => {
    const unclosed = buildResourceSpanRecord({
      spanId: "unclosed",
      kind: "worker",
      changeRef: "GH-593",
      startedAtMs: 0,
      status: "unclosed",
    });
    const later = buildResourceSpanRecord({
      spanId: "later",
      kind: "gate",
      changeRef: "GH-593",
      gateId: "fast",
      startedAtMs: 5000,
      endedAtMs: 6000,
    });
    const samples = [
      buildResourceSampleRecord({
        intervalStartMs: 0,
        intervalEndMs: 1000,
        cpuTimeDeltaMs: 4,
        memoryUsedBytes: 40,
      }),
      buildResourceSampleRecord({
        intervalStartMs: 5000,
        intervalEndMs: 6000,
        cpuTimeDeltaMs: 6,
        memoryUsedBytes: 60,
      }),
    ];
    const joined = joinResourceSamples([unclosed, later], samples);
    const joinedUnclosed = joined.find((entry) => entry.span.spanId === "unclosed");
    const joinedLater = joined.find((entry) => entry.span.spanId === "later");
    expect(joinedUnclosed).toMatchObject({
      coverage: "partial",
      status: "partial",
      facts: { cpuTimeDeltaMs: 4, memoryUsedBytes: 40 },
    });
    expect(joinedLater).toMatchObject({
      coverage: "complete",
      status: "measured",
      facts: { cpuTimeDeltaMs: 6, memoryUsedBytes: 60 },
    });
  }, 30_000);
});
