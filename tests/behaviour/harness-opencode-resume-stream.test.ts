/**
 * GH-275 resume/deliver on the streaming seam: identity-preserving, non-blocking
 * acquisition; no-identifier and mismatch refusals; post-handle exit evidence.
 *
 * TC-OCS-030..034. Hermetic: every stream fact is injected.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  createOpencodeSession,
  OPENCODE_CAPABILITIES,
} from "../../packages/adapters/src/harness/index";
import {
  createNodeResourceAccountingStore,
  decorateResourceWorkerSpans,
  resolveResourceConfig,
} from "../../packages/adapters/src/host/index";
import { composeProductionResourceWorkerSpans } from "../../packages/cli/src/production";
import {
  type HarnessSessionPort,
  RESOURCE_SPAN_SCHEMA_ID,
  type ResourceSpanRecord,
} from "../../packages/core/src/contracts/index";
import {
  assembleLiveness,
  classifier,
  createFakeCredentialPort,
  createFakeStreamStarter,
  declaredBuildEnvironment,
  type FakeStreamStarter,
  FIXED_NOW,
  flushUntil,
  HARNESS_COMMAND,
  LIST_ARGS,
  RESUME_ARGS,
  SPAWN_ARGS,
  SPAWN_ENV_DESCRIPTOR,
  type StreamScript,
} from "../fixtures/harness/harness-io";

const WORK_ITEM_REF = "GH-275";
const ROOT_SESSION = "ses_root_1";
const PROMPT = "steer the resumed lane";

const HANDLE = {
  harnessKind: "opencode" as const,
  sessionId: ROOT_SESSION,
  treeRoot: ROOT_SESSION,
  workItemRef: WORK_ITEM_REF,
};

const stepStart = (sessionID: string): string =>
  JSON.stringify({ type: "step_start", timestamp: 1, sessionID, part: { type: "step-start" } });
const stepFinish = (sessionID: string, reason: string): string =>
  JSON.stringify({
    type: "step_finish",
    timestamp: 3,
    sessionID,
    part: { type: "step-finish", reason },
  });

const makePort = (
  fake: FakeStreamStarter,
  overrides: Partial<Parameters<typeof createOpencodeSession>[0]> = {},
): HarnessSessionPort =>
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
    ...overrides,
  });

const spawnInput = () => ({
  workItemRef: WORK_ITEM_REF,
  prompt: "initial prompt",
  descriptor: SPAWN_ENV_DESCRIPTOR,
});

const resumeInput = (handle = HANDLE, prompt = PROMPT) => ({
  handle,
  prompt,
  descriptor: SPAWN_ENV_DESCRIPTOR,
});

const fakeFor = (script: StreamScript | readonly StreamScript[]): FakeStreamStarter =>
  createFakeStreamStarter(script);

describe("TC-OCS-030 resume with a matching identifier returns the existing identity before completion", () => {
  test("resume acquires non-blockingly, records the args, and keeps the caller's identity", async () => {
    const fake = fakeFor({ lines: [stepStart(ROOT_SESSION)] });
    const port = makePort(fake);
    const spawned = await port.spawn(spawnInput());
    expect(spawned.ok).toBe(true);
    if (!spawned.ok) return;

    let resumeSettled = false;
    const resumePromise = port.resume(resumeInput()).then((result) => {
      resumeSettled = true;
      return result;
    });
    await flushUntil(() => resumeSettled || fake.acquiredCalls > 1, 64);
    await flushUntil(() => resumeSettled, 64);
    expect(resumeSettled).toBe(true);
    expect(fake.acquiredCalls).toBe(2);
    expect(fake.completionSettled).toBe(false);

    const resumed = await resumePromise;
    expect(resumed.ok).toBe(true);
    if (!resumed.ok) return;
    expect(resumed.value.sessionId).toBe(spawned.value.sessionId);
    expect(resumed.value.treeRoot).toBe(spawned.value.treeRoot);
    expect(fake.invocations).toHaveLength(2);
    const invocation = fake.invocations[1];
    expect(invocation?.args).toEqual([...RESUME_ARGS, ROOT_SESSION]);
    expect(invocation?.options.stdin).toBe(PROMPT);
    expect(invocation?.args).not.toContain(PROMPT);

    fake.finish({ status: 0 });
    const collected = await port.collect({ handle: resumed.value });
    expect(collected.ok).toBe(true);
  }, 30_000);

  test("deliver uses the same acquisition and never spawns a fresh session", async () => {
    const fake = fakeFor({ lines: [stepStart(ROOT_SESSION), stepFinish(ROOT_SESSION, "stop")] });
    const port = makePort(fake);
    const spawned = await port.spawn(spawnInput());
    expect(spawned.ok).toBe(true);
    if (!spawned.ok) return;
    const delivered = await port.deliver(resumeInput(spawned.value));
    expect(delivered.ok).toBe(true);
    if (!delivered.ok) return;
    expect(delivered.value.sessionId).toBe(ROOT_SESSION);
    expect(fake.invocations).toHaveLength(2);
    expect(fake.invocations[1]?.args).toEqual([...RESUME_ARGS, ROOT_SESSION]);
    expect(fake.invocations[1]?.options.stdin).toBe(PROMPT);
  }, 30_000);
});

describe("TC-OCS-031 resume with no identifier is session.unknown", () => {
  test("the observed status is carried and no session is recorded", async () => {
    const fake = fakeFor({
      lines: [JSON.stringify({ type: "text", timestamp: 1, part: { type: "text", text: "ok" } })],
      autoEnd: true,
      result: { status: 4 },
    });
    const port = makePort(fake);
    const resumed = await port.resume(resumeInput());
    expect(resumed.ok).toBe(false);
    if (resumed.ok) return;
    expect(resumed.error.code).toBe("harness.session.unknown");
    expect(resumed.error.status).toBe(4);
    expect(JSON.stringify(resumed.error)).not.toContain("ses_");
    expect(fake.acquiredCalls).toBe(0);
    expect(fake.invocations).toHaveLength(1);
    const later = await port.collect({ handle: HANDLE });
    expect(later.ok).toBe(false);
  }, 30_000);

  test("bound expiry carries the acquisition-timeout summary", async () => {
    const fake = fakeFor({ lines: [] });
    const port = makePort(fake);
    const resumedPromise = port.resume(resumeInput());
    fake.expireHandleBound();
    const resumed = await resumedPromise;
    expect(resumed.ok).toBe(false);
    if (resumed.ok) return;
    expect(resumed.error.code).toBe("harness.session.unknown");
    expect(resumed.error.summary ?? "").toContain("acquisition timeout");
    expect(fake.acquiredCalls).toBe(0);
    expect(fake.kills).toBe(1);
  }, 30_000);
});

describe("TC-OCS-032 a resumed stream can never switch lanes", () => {
  test("a mismatching identifier is refused and the original session is untouched", async () => {
    const fake = fakeFor([
      { lines: [stepStart("ses_lane_a")] },
      { lines: [stepStart("ses_lane_b")] },
    ]);
    const port = makePort(fake);
    const laneA = {
      harnessKind: "opencode" as const,
      sessionId: "ses_lane_a",
      treeRoot: "ses_lane_a",
      workItemRef: WORK_ITEM_REF,
    };
    const spawned = await port.spawn(spawnInput());
    expect(spawned.ok).toBe(true);
    if (!spawned.ok) return;
    expect(spawned.value.sessionId).toBe("ses_lane_a");

    const resumed = await port.resume(resumeInput(laneA));
    expect(resumed.ok).toBe(false);
    if (resumed.ok) return;
    expect(resumed.error.code).toBe("harness.session.unknown");
    expect(JSON.stringify(resumed.error)).not.toContain("ses_lane_b");
    expect(fake.kills).toBe(1);

    // The lane-A record still resolves its own evidence.
    fake.streams[0]?.finish({ status: 0 });
    const collected = await port.collect({ handle: laneA });
    expect(collected.ok).toBe(true);
  }, 30_000);
});

describe("TC-OCS-033 a post-handle resume exit is evidence, not an acquisition refusal", () => {
  test("collect carries the exit and the classifier fails", async () => {
    const fake = fakeFor({
      lines: [stepStart(ROOT_SESSION)],
    });
    const port = makePort(fake);
    const spawned = await port.spawn(spawnInput());
    expect(spawned.ok).toBe(true);
    if (!spawned.ok) return;
    const resumed = await port.resume(resumeInput(spawned.value));
    expect(resumed.ok).toBe(true);
    if (!resumed.ok) return;
    expect(fake.completionSettled).toBe(false);

    fake.finish({ status: 5 });
    const collected = await port.collect({ handle: resumed.value });
    expect(collected.ok).toBe(true);
    if (!collected.ok) return;
    expect(collected.value.exitStatus).toBe(5);
    expect(collected.value.completionMarker).toBe(false);
    expect(collected.value.failureReported).toBe(false);
    expect(classifier(collected.value).outcome).toBe("failed");
    expect(resumed.value.sessionId).toBe(spawned.value.sessionId);
  }, 30_000);
});

describe("TC-OCS-034 deliver shares the resume identity rules", () => {
  test("deliver refuses a no-identifier stream with session.unknown", async () => {
    const fake = fakeFor({ lines: [], autoEnd: true, result: { status: 0 } });
    const port = makePort(fake);
    const delivered = await port.deliver(resumeInput());
    expect(delivered.ok).toBe(false);
    if (!delivered.ok) expect(delivered.error.code).toBe("harness.session.unknown");
    expect(fake.acquiredCalls).toBe(0);
  }, 30_000);

  test("deliver refuses a mismatch with session.unknown", async () => {
    const fake = fakeFor([
      { lines: [stepStart("ses_lane_a")] },
      { lines: [stepStart("ses_lane_b")] },
    ]);
    const port = makePort(fake);
    const laneA = {
      harnessKind: "opencode" as const,
      sessionId: "ses_lane_a",
      treeRoot: "ses_lane_a",
      workItemRef: WORK_ITEM_REF,
    };
    const spawned = await port.spawn(spawnInput());
    expect(spawned.ok).toBe(true);
    const delivered = await port.deliver(resumeInput(laneA));
    expect(delivered.ok).toBe(false);
    if (!delivered.ok) expect(delivered.error.code).toBe("harness.session.unknown");
    expect(fake.invocations).toHaveLength(2);
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-347 AC-F5-5 / TDR-0051 — the production terminate over a faithful tree.  */
/* ------------------------------------------------------------------------- */

/**
 * The faithful process-tree double (GH-347 test plan §6.1): the reap seam the
 * production adapter reads. It models live processes, TERM-vs-KILL survival, and
 * the exact-identity rule; a "stubborn" runtime ignores TERM, which is what
 * makes the escalation observable.
 */
const createTreeDouble = (options: { readonly stubborn?: readonly number[] } = {}) => {
  const processes = [
    // This lane's own runtime (its argv carries the session id).
    { pid: 700, argv: ["opencode", "run", "--session", ROOT_SESSION], live: true },
    // This lane's escaped runtime (its argv carries the deterministic title).
    { pid: 701, argv: ["opencode", "run", "--title", "ticket-GH-275"], live: true },
    // Another delivery's runtime: a NEAR MISS the exact matcher must not touch.
    {
      pid: 702,
      argv: ["opencode", "run", "--session", "ses_other", "--title", "ticket-GH-999"],
      live: true,
    },
    { pid: 703, argv: ["opencode", "run", "--title", "GH-275-similar"], live: true },
  ];
  const signals: { readonly pid: number; readonly signal: string }[] = [];
  const signalOne = (pid: number, signal: "SIGTERM" | "SIGKILL"): boolean => {
    signals.push({ pid, signal });
    const target = processes.find((process) => process.pid === pid);
    if (target === undefined || !target.live) return false;
    if (!(options.stubborn ?? []).includes(pid)) target.live = false;
    return true;
  };
  return {
    processes,
    signals,
    list: () => processes.filter((process) => process.live),
    // The lane's own tree: the matched pid's group. The double models the group
    // as the pid itself plus the two descendants the adapter cannot see.
    signalTree: (pid: number, signal: "SIGTERM" | "SIGKILL"): boolean => {
      let delivered = signalOne(pid, signal);
      for (const descendant of [pid + 100, pid + 200]) {
        if (processes.some((process) => process.pid === descendant)) {
          delivered = signalOne(descendant, signal) || delivered;
        }
      }
      return delivered;
    },
    /** A resumed stream is a NEW live process tree of the same identity. */
    revive: (): void => {
      for (const process of processes) process.live = true;
    },
  };
};

const TERM_TITLE = "ticket-GH-275";

/** Counts the tree signals `record.kill` issues per acquisition. */
const countingStarter = (fake: FakeStreamStarter) => {
  const calls: number[] = [];
  const starter: typeof fake.starter = (file, args, options) => {
    const stream = fake.starter(file, args, options);
    const index = calls.length;
    calls.push(0);
    return {
      ...stream,
      kill: () => {
        calls[index] = (calls[index] ?? 0) + 1;
        stream.kill();
      },
    };
  };
  return { starter, calls };
};

describe("GH-347 the production adapter terminate implements the declared contract", () => {
  test("TERM reaches the tree and the exact identity; a prompt exit escalates nothing", async () => {
    const fake = fakeFor({ lines: [stepStart(ROOT_SESSION)] });
    const counted = countingStarter(fake);
    const tree = createTreeDouble();
    const waits: number[] = [];
    const port = makePort(fake, {
      starter: counted.starter,
      terminateTree: tree,
      terminateWait: async (ms) => {
        waits.push(ms);
        // The runtime exits inside the declared grace.
        fake.finish({ status: 0 });
        await flushUntil(() => false, 64);
      },
    });
    const spawned = await port.spawn({ ...spawnInput(), title: TERM_TITLE });
    expect(spawned.ok).toBe(true);
    if (!spawned.ok) return;

    const terminated = await port.terminate?.({ handle: spawned.value, graceMs: 20_000 });
    expect(terminated?.ok).toBe(true);
    if (terminated?.ok !== true) return;
    // The DECLARED grace is what was waited, never the 100 ms probe budget.
    expect(waits).toEqual([20_000]);
    // The terminate path never reuses the starter's 100 ms probe escalation.
    expect(counted.calls).toEqual([0]);
    // One tree signal (TERM) and no KILL: the runtime exited within the grace.
    expect(tree.signals).toEqual([
      { pid: 700, signal: "SIGTERM" },
      { pid: 701, signal: "SIGTERM" },
    ]);
    expect(terminated.value).toEqual({ terminated: true, escalated: false, reaped: true });
  }, 30_000);

  test("a runtime that survives the grace is KILLed after it, and nothing else is signalled", async () => {
    const fake = fakeFor({ lines: [stepStart(ROOT_SESSION)] });
    const counted = countingStarter(fake);
    // The escaped runtime ignores TERM; the completion never settles.
    const tree = createTreeDouble({ stubborn: [701] });
    const port = makePort(fake, {
      starter: counted.starter,
      terminateTree: tree,
      terminateWait: async () => {},
    });
    const spawned = await port.spawn({ ...spawnInput(), title: TERM_TITLE });
    expect(spawned.ok).toBe(true);
    if (!spawned.ok) return;

    const terminated = await port.terminate?.({ handle: spawned.value, graceMs: 20_000 });
    expect(terminated?.ok).toBe(true);
    if (terminated?.ok !== true) return;
    // TERM first, then KILL — and only for the survivor that ignored TERM.
    expect(tree.signals).toEqual([
      { pid: 700, signal: "SIGTERM" },
      { pid: 701, signal: "SIGTERM" },
      { pid: 701, signal: "SIGKILL" },
    ]);
    expect(counted.calls).toEqual([0]);
    expect(terminated.value).toEqual({ terminated: true, escalated: true, reaped: true });
    // The near misses are never touched, and a broad matcher COULD reach them
    // (so the negative assertion is not vacuous).
    const touched = new Set(tree.signals.map((signal) => signal.pid));
    expect(touched.has(702)).toBe(false);
    expect(touched.has(703)).toBe(false);
    const broad = tree.processes
      .filter((process) =>
        process.argv.some((argument) => argument.includes("GH-275") || argument.includes("ses_")),
      )
      .map((process) => process.pid);
    expect(broad).toContain(702);
    expect(broad).toContain(703);
  }, 30_000);

  test("a second terminate is idempotent and a resume clears the fact", async () => {
    const fake = fakeFor([
      { lines: [stepStart(ROOT_SESSION)] },
      { lines: [stepStart(ROOT_SESSION)] },
    ]);
    const counted = countingStarter(fake);
    const tree = createTreeDouble();
    const port = makePort(fake, {
      starter: counted.starter,
      terminateTree: tree,
      terminateWait: async () => {},
    });
    const spawned = await port.spawn({ ...spawnInput(), title: TERM_TITLE });
    expect(spawned.ok).toBe(true);
    if (!spawned.ok) return;

    const first = await port.terminate?.({ handle: spawned.value, graceMs: 1_000 });
    const signalsAfterFirst = tree.signals.length;
    const second = await port.terminate?.({ handle: spawned.value, graceMs: 1_000 });
    expect(second?.ok).toBe(true);
    if (first?.ok === true && second?.ok === true) {
      // Idempotent: the same observed facts, and no further signalling.
      expect(second.value).toEqual(first.value);
    }
    expect(tree.signals.length).toBe(signalsAfterFirst);
    // The starter's own kill is never used by termination at all.
    expect(counted.calls).toEqual([0]);

    // GH-347 review M2: a resumed stream is a NEW live process tree, so the
    // termination fact is cleared and iteration 2 IS signalled.
    const resumed = await port.resume(resumeInput(spawned.value));
    expect(resumed.ok).toBe(true);
    if (!resumed.ok) return;
    tree.revive();
    const third = await port.terminate?.({ handle: resumed.value, graceMs: 1_000 });
    expect(third?.ok).toBe(true);
    if (third?.ok === true) expect(third.value.terminated).toBe(true);
    expect(tree.signals.length).toBeGreaterThan(signalsAfterFirst);
  }, 30_000);

  test("a session matching no live exact identity is success with no signal", async () => {
    const fake = fakeFor({ lines: [stepStart(ROOT_SESSION)] });
    const tree = createTreeDouble();
    const port = makePort(fake, { terminateTree: tree, terminateWait: async () => {} });
    const unknown = await port.terminate?.({
      handle: { ...HANDLE, sessionId: "ses_absent", workItemRef: "GH-ABSENT" },
      graceMs: 1_000,
    });
    expect(unknown?.ok).toBe(true);
    if (unknown?.ok === true) {
      expect(unknown.value).toEqual({ terminated: false, escalated: false, reaped: false });
    }
    expect(tree.signals).toEqual([]);
  }, 30_000);

  test("a separately invoked stop resolves the exact identity over the host process table", async () => {
    const fake = fakeFor({ lines: [stepStart(ROOT_SESSION)] });
    const tree = createTreeDouble();
    // No spawn: the stop command's adapter has no in-memory session record.
    const port = makePort(fake, { terminateTree: tree, terminateWait: async () => {} });
    const terminated = await port.terminate?.({
      handle: {
        harnessKind: "opencode",
        sessionId: ROOT_SESSION,
        treeRoot: "/work/repo",
        workItemRef: "GH-275",
      },
      graceMs: 20_000,
    });
    expect(terminated?.ok).toBe(true);
    if (terminated?.ok === true) {
      expect(terminated.value).toEqual({ terminated: true, escalated: false, reaped: true });
    }
    expect(tree.signals).toEqual([
      { pid: 700, signal: "SIGTERM" },
      { pid: 701, signal: "SIGTERM" },
    ]);
  }, 30_000);
});

describe("GH-347 the opencode port carries its resolved capability declaration", () => {
  test("the port reports OPENCODE_CAPABILITIES, terminate included", () => {
    // R13 (review N1): the engine's terminate gate reads the session port's
    // declaration, so the adapter's own declaration must ride the port. On the
    // reviewed HEAD the port exposed none and the gate fell through to
    // "capable".
    const port = makePort(fakeFor({ lines: [] }));
    expect(port.capabilities).toBe(OPENCODE_CAPABILITIES);
    expect(port.capabilities?.supportedOperations).toContain("terminate");
  }, 30_000);

  test("a composed override is the declaration the port reports (one source with the gates)", () => {
    // The adapter resolves an injected declaration once and its own terminate/
    // resume/session-list gates read that binding; the port must report the same
    // resolved value, never the default.
    const override = {
      ...OPENCODE_CAPABILITIES,
      supportedOperations: ["spawn", "deliver", "resume", "collect", "session-list"] as const,
    };
    const port = makePort(fakeFor({ lines: [] }), { capabilities: override });
    expect(port.capabilities).toBe(override);
    expect(port.capabilities?.supportedOperations).not.toContain("terminate");
  }, 30_000);
});

describe("GH-593 TC-03 bounded worker spans with injected port, clock and sink", () => {
  const makeClock = (start: number) => {
    let now = start;
    return {
      now: () => now,
      advance: (milliseconds: number) => {
        now += milliseconds;
      },
    };
  };

  const forbiddenKeyPattern =
    /^(?:pid|argv|args|env|environment|prompt|transcript|diff|credential|credentials)$/u;

  const recordSpan = (
    clock: ReturnType<typeof makeClock>,
    append: (record: ResourceSpanRecord) => void,
  ) => {
    const sampler = { begin: 0, end: 0 };
    return {
      sampler,
      options: {
        sink: {
          append: (record: ResourceSpanRecord) => {
            append(record);
            return { ok: true };
          },
        },
        nowMs: clock.now,
        attemptId: "attempt-queue-1",
        runId: "run-queue-1",
        role: "coder",
        seat: "seat-coder",
        sampler: {
          beginSpan: () => {
            sampler.begin += 1;
          },
          endSpan: () => {
            sampler.end += 1;
          },
        },
      },
    };
  };

  test("spawn records one closed bounded worker span with existing identity refs and no raw payload", async () => {
    const clock = makeClock(1000);
    const spans: ResourceSpanRecord[] = [];
    const recorded = recordSpan(clock, (record) => spans.push(record));
    const fake = fakeFor({
      lines: [stepStart(ROOT_SESSION), stepFinish(ROOT_SESSION, "stop")],
      autoEnd: true,
    });
    const port = makePort(fake);
    const decorated = decorateResourceWorkerSpans(port, recorded.options);
    const spawned = await decorated.port.spawn({
      ...spawnInput(),
      prompt: `secret prompt for ${ROOT_SESSION}`,
    });
    expect(spawned.ok).toBe(true);
    if (!spawned.ok) return;
    expect(decorated.openSpanCount()).toBe(1);
    expect(spans).toHaveLength(0);
    clock.advance(500);
    const collected = await decorated.port.collect({ handle: spawned.value });
    expect(collected.ok).toBe(true);
    expect(spans).toHaveLength(1);
    const span = spans[0];
    expect(span).toMatchObject({
      schemaVersion: RESOURCE_SPAN_SCHEMA_ID,
      spanId: `${WORK_ITEM_REF}:worker:1`,
      kind: "worker",
      changeRef: WORK_ITEM_REF,
      attemptId: "attempt-queue-1",
      runId: "run-queue-1",
      sessionId: ROOT_SESSION,
      role: "coder",
      seat: "seat-coder",
      harnessKind: "opencode",
      startedAtMs: 1000,
      endedAtMs: 1500,
      status: "closed",
    });
    expect(Object.keys(span ?? {}).some((key) => forbiddenKeyPattern.test(key))).toBe(false);
    const serialized = JSON.stringify(span);
    expect(Buffer.byteLength(serialized, "utf8")).toBeLessThanOrEqual(4096);
    expect(serialized).not.toContain("secret prompt");
    expect(recorded.sampler).toEqual({ begin: 1, end: 1 });
    expect(decorated.openSpanCount()).toBe(0);
  }, 30_000);

  test("resume records one closed bounded worker span for the resumed session", async () => {
    const clock = makeClock(2000);
    const spans: ResourceSpanRecord[] = [];
    const recorded = recordSpan(clock, (record) => spans.push(record));
    const fake = fakeFor({
      lines: [stepStart(ROOT_SESSION), stepFinish(ROOT_SESSION, "stop")],
      autoEnd: true,
    });
    const port = makePort(fake);
    const decorated = decorateResourceWorkerSpans(port, recorded.options);
    const resumed = await decorated.port.resume(resumeInput());
    expect(resumed.ok).toBe(true);
    if (!resumed.ok) return;
    clock.advance(300);
    const collected = await decorated.port.collect({ handle: resumed.value });
    expect(collected.ok).toBe(true);
    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({
      kind: "worker",
      changeRef: WORK_ITEM_REF,
      sessionId: ROOT_SESSION,
      role: "coder",
      seat: "seat-coder",
      harnessKind: "opencode",
      startedAtMs: 2000,
      endedAtMs: 2300,
      status: "closed",
    });
    expect(Object.keys(spans[0] ?? {}).some((key) => forbiddenKeyPattern.test(key))).toBe(false);
    expect(JSON.stringify(spans[0])).not.toContain('"pid"');
    expect(recorded.sampler).toEqual({ begin: 1, end: 1 });
  }, 30_000);

  test("an unobserved end flushes as unclosed with no fabricated endedAtMs", async () => {
    const clock = makeClock(3000);
    const spans: ResourceSpanRecord[] = [];
    const recorded = recordSpan(clock, (record) => spans.push(record));
    const fake = fakeFor({ lines: [stepStart(ROOT_SESSION)] });
    const port = makePort(fake);
    const decorated = decorateResourceWorkerSpans(port, recorded.options);
    const spawned = await decorated.port.spawn(spawnInput());
    expect(spawned.ok).toBe(true);
    expect(decorated.openSpanCount()).toBe(1);
    expect(spans).toHaveLength(0);
    const flushed = decorated.flushUnclosed();
    expect(flushed).toHaveLength(1);
    expect(spans).toHaveLength(1);
    const span = spans[0];
    expect(span).toMatchObject({
      kind: "worker",
      changeRef: WORK_ITEM_REF,
      sessionId: ROOT_SESSION,
      startedAtMs: 3000,
      status: "unclosed",
    });
    expect(span?.endedAtMs).toBeUndefined();
    expect(Object.hasOwn(span ?? {}, "endedAtMs")).toBe(false);
    expect(JSON.stringify(span)).not.toContain('"pid"');
    expect(Buffer.byteLength(JSON.stringify(span), "utf8")).toBeLessThanOrEqual(4096);
    expect(recorded.sampler).toEqual({ begin: 1, end: 1 });
    expect(decorated.openSpanCount()).toBe(0);
  }, 30_000);
});

describe("GH-593 RFIND-29 production worker exit and signal unclosed flush", () => {
  test("the composed production worker observer flushes an open span as unclosed on exit and SIGTERM through the real store", async () => {
    mkdirSync(join(process.cwd(), "tmp/tmpdir"), { recursive: true });
    const root = mkdtempSync(join(process.cwd(), "tmp/tmpdir/gh593-worker-flush-"));
    try {
      const resolved = resolveResourceConfig({
        resources: { enabled: true, sampleIntervalMs: 10_000 },
      });
      if (!resolved.ok || !resolved.active) throw new Error("fixture resources did not activate");
      for (const event of ["exit", "SIGTERM"] as const) {
        const stateDirectory = join(root, event);
        mkdirSync(stateDirectory, { recursive: true });
        const listeners = new Map<string, () => void>();
        const killed: { readonly pid: number; readonly signal: string }[] = [];
        const flushHost = {
          once: (name: "exit" | "SIGINT" | "SIGTERM", listener: () => void): unknown => {
            listeners.set(name, listener);
          },
          removeListener: (name: "exit" | "SIGINT" | "SIGTERM", listener: () => void): unknown => {
            if (listeners.get(name) === listener) listeners.delete(name);
          },
          kill: (pid: number, signal: "SIGINT" | "SIGTERM"): unknown => {
            killed.push({ pid, signal });
          },
          pid: 4242,
        };
        const startedAtMs = event === "exit" ? 3000 : 4000;
        const fake = fakeFor({ lines: [stepStart(ROOT_SESSION)] });
        const composed = composeProductionResourceWorkerSpans({
          port: makePort(fake),
          kind: "opencode",
          stateDirectory,
          settings: resolved.settings,
          configValues: { resources: { enabled: true, sampleIntervalMs: 10_000 } },
          nowMs: () => startedAtMs,
          flushHost,
        });
        expect(composed.decorator?.openSpanCount()).toBe(0);
        const spawned = await composed.port.spawn(spawnInput());
        expect(spawned.ok).toBe(true);
        expect(composed.decorator?.openSpanCount()).toBe(1);
        const store = createNodeResourceAccountingStore(stateDirectory, WORK_ITEM_REF);
        expect(store.read().ok).toBe(false);
        const listener = listeners.get(event);
        expect(listener).toBeDefined();
        listener?.();
        if (event === "SIGTERM") {
          expect(killed).toEqual([{ pid: 4242, signal: "SIGTERM" }]);
        } else {
          expect(killed).toEqual([]);
        }
        const read = store.read();
        expect(read.ok).toBe(true);
        if (!read.ok) continue;
        const spans = read.records.filter(
          (record) => record.schemaVersion === RESOURCE_SPAN_SCHEMA_ID,
        ) as ResourceSpanRecord[];
        expect(spans).toHaveLength(1);
        expect(spans[0]).toMatchObject({
          kind: "worker",
          changeRef: WORK_ITEM_REF,
          sessionId: ROOT_SESSION,
          startedAtMs,
          status: "unclosed",
        });
        expect(spans[0]?.endedAtMs).toBeUndefined();
        expect(Object.hasOwn(spans[0] ?? {}, "endedAtMs")).toBe(false);
        expect(JSON.stringify(spans[0])).not.toContain("4242");
        expect(composed.decorator?.openSpanCount()).toBe(0);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});
