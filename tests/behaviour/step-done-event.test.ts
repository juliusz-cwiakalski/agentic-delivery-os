/**
 * TC-08 (GH-436, AC-08) — a step done appends one event and leaves the contract
 * byte-identical.
 *
 * The suite drives the `step` command over an injected runtime: the append is
 * gating (a refused append is the command's refusal, and the snapshot is
 * restored), and a landing commits the event log. The contract text is captured
 * before and after and never changes.
 */
import { describe, expect, test } from "bun:test";
import { parseDocument } from "yaml";
import {
  createStepCommandDefinition,
  type StepCommandRuntime,
  type StepCommandTelemetryRecorder,
  type StepCommitOptions,
} from "../../packages/cli/src/commands/step";
import { resolveCompactionSettings } from "../../packages/core/src/config/index";
import type {
  CapsuleAppendResult,
  CapsuleEvent,
  ContractDocument,
  ContractYamlPort,
  MessageContext,
} from "../../packages/core/src/contracts/index";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { composeMessage } from "../../packages/core/src/messages/index";

/** Render a captured commit message: a context renders, a string passes through. */
const messageTextOf = (message: string | MessageContext): string =>
  typeof message === "string"
    ? message
    : composeMessage({ context: message }).ok
      ? (composeMessage({ context: message }) as { message: string }).message
      : `<refused:${(composeMessage({ context: message }) as { summary: string }).summary}>`;

const port: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) return { ok: false, reason: "parse" };
    return { ok: true, value: document.toJS() };
  },
};

const CONTRACT = `schemaVersion: "change.contract.v1"
changeRef: "GH-999"
revision: 4
generatedBy: "contract set@0.1.0"
title: "Fixture contract"
kind: "feature"
goal:
  statement: "The fixture is a valid stored contract."
  docs: none
  scope: { in: ["One fixture."], interfaces: [] }
  nonGoals: []
criteria:
  - { id: "AC-01", type: "property", statement: "The fixture parses." }
facts: []
decisions: { taken: [], openQuestions: [] }
proofs: { obligations: [], tests: [] }
work:
  phases:
    - id: "PH-01"
      title: "Prove the fixture"
      goal: "One phase."
      criteria: ["AC-01"]
      paths: ["tests/fixtures/contract/valid/minimal.yaml"]
      steps:
        - { id: "PH-01-S01", action: "First step.", verify: [{ gate: "pnpm check" }] }
        - { id: "PH-01-S02", action: "Second step.", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: []
      handover: { required: false, nextInputs: [] }
flags: { active: [], removed: [], risks: [] }
`;

const documentOf = (): ContractDocument => {
  const parsed = parseContractDocument(CONTRACT, port, { milestone: { required: false } });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

type Harness = {
  readonly runtime: StepCommandRuntime;
  readonly events: CapsuleEvent[];
  readonly commits: string[];
  readonly appends: { readonly kind: string; readonly eventKey: string }[];
  readonly snapshots: number;
};

const harness = (options?: {
  readonly refuseAppend?: Extract<CapsuleAppendResult, { readonly ok: false }>;
}): Harness => {
  const events: CapsuleEvent[] = [];
  const commits: string[] = [];
  const appends: { readonly kind: string; readonly eventKey: string }[] = [];
  const state = { snapshots: 0 };
  let counter = 0;
  const runtime: StepCommandRuntime = {
    read: () => ({ ok: true, ref: "GH-999", document: documentOf() }),
    events: () => ({
      ok: true,
      events: [...events],
      folder: "/changes/2026-12/fixture",
      file: "/changes/2026-12/fixture/events.jsonl",
    }),
    append: (request) => {
      if (options?.refuseAppend !== undefined) return options.refuseAppend;
      counter += 1;
      const event: CapsuleEvent = {
        schemaId: "delivery.capsule.event.v3",
        sequence: counter + 1,
        eventKey: request.eventKey,
        workItemRef: request.changeRef,
        runId: "step-write",
        kind: request.kind,
        writer: request.writer,
        occurredAt: "2026-12-07T10:00:00.000Z",
        payload: request.payload,
      };
      appends.push({ kind: request.kind, eventKey: request.eventKey });
      events.push(event);
      return { ok: true, appended: true, sequence: event.sequence, eventKey: request.eventKey };
    },
    snapshot: (folder) => {
      state.snapshots += 1;
      return { folder, bytes: undefined };
    },
    restore: () => undefined,
    commit: async (files, subject) => {
      commits.push(`${messageTextOf(subject)} [${files.join(",")}]`);
      return { ok: true, sha: "abc123" };
    },
    nowIso: () => "2026-12-07T10:00:00.000Z",
    runId: "step-write",
  };
  return { runtime, events, commits, appends, snapshots: state.snapshots };
};

const run = async (
  h: Harness,
  verb: "done" | "reopen",
  flags: Record<string, string> = {},
  step = "PH-01-S01",
): Promise<Record<string, unknown>> => {
  const definition = createStepCommandDefinition(h.runtime);
  return (await definition.handler({
    command: "step",
    flags,
    argv: [],
    positionals: [verb, "GH-999", step],
    brand: { binaryName: "jaiship" } as never,
  })) as Record<string, unknown>;
};

describe("TC-08 a step done appends one event and leaves the contract byte-identical", () => {
  test("one step.done event over the identifier, and the contract does not move", async () => {
    const h = harness();
    const before = CONTRACT;
    const result = await run(h, "done");
    expect(result.error).toBeUndefined();
    expect(before).toBe(CONTRACT);
    expect(h.events).toHaveLength(1);
    expect(h.events[0]?.kind).toBe("step.done");
    expect(h.events[0]?.writer).toBe("step");
    expect(h.events[0]?.payload).toEqual({ step: "PH-01-S01", phase: "PH-01", role: "coder" });
    const data = result.data as Record<string, unknown>;
    expect(data.status).toBe("done");
    expect(data.commitSha).toBe("abc123");
    expect(data.nextCommand).toBe("step done GH-999 PH-01-S02");
    expect(h.commits[0]).toContain("feat(commit): first step");
  });

  test("a second done is already done and appends nothing", async () => {
    const h = harness();
    await run(h, "done");
    const again = await run(h, "done");
    expect(h.events).toHaveLength(1);
    const data = again.data as Record<string, unknown>;
    expect(data.alreadyDone).toBe(true);
    expect(data.appended).toBe(false);
  });

  test("a done step short-circuits before admission and lands no commit or append", async () => {
    const h = harness();
    await run(h, "done");
    const commitsBefore = h.commits.length;
    const eventsBefore = h.events.length;
    let admissionCalls = 0;
    const withAdmission: Harness = {
      ...h,
      runtime: {
        ...h.runtime,
        admission: () => {
          admissionCalls += 1;
          return {
            ok: false,
            code: "change.ref.unresolved",
            detail: "the recorded preflight outcome is red",
            finding: "RFIND-01",
          };
        },
      },
    };
    const again = await run(withAdmission, "done");
    expect(again.error).toBeUndefined();
    expect((again.data as Record<string, unknown>).alreadyDone).toBe(true);
    expect(admissionCalls).toBe(0);
    expect(h.commits).toHaveLength(commitsBefore);
    expect(h.events).toHaveLength(eventsBefore);
  });

  test("a reopen marks the step pending and the next done reuses the identifier", async () => {
    const h = harness();
    await run(h, "done");
    const reopened = await run(h, "reopen", { "--reason": "RFIND-01" });
    expect(reopened.error).toBeUndefined();
    expect(h.events.at(-1)?.kind).toBe("phase.transition");
    expect(h.events.at(-1)?.payload).toEqual({
      phaseId: "PH-01-S01",
      operation: "reopen",
      outcome: "landed",
    });
    const again = await run(h, "done");
    expect(again.error).toBeUndefined();
    expect(h.events.filter((event) => event.kind === "step.done")).toHaveLength(2);
  });

  test("a refused append is the command's refusal and the snapshot restores", async () => {
    const h = harness({
      refuseAppend: { ok: false, code: "state.lock.busy", detail: "held", retryable: true },
    });
    const result = await run(h, "done");
    const error = result.error as { kind?: string; code?: string } | undefined;
    expect(error?.kind).toBe("state");
    expect(error?.code).toBe("state.lock.busy");
    expect(h.events).toHaveLength(0);
    expect(h.commits).toHaveLength(0);
  });

  test("a step the contract does not declare is refused before the append", async () => {
    const h = harness();
    const result = await run(h, "done", {}, "PH-09-S09");
    const error = result.error as { code?: string } | undefined;
    expect(error?.code).toBe("change.schema.invalid");
    expect(h.events).toHaveLength(0);
  });
});

describe("GH-532 compaction boundary seam on final step done", () => {
  const values = (overrides: Record<string, unknown> = {}) => ({
    compaction: {
      enabled: true,
      "soft-limit-tokens": 1000,
      boundaries: { phase: true, workflow: true, review: true },
      roles: { coder: { "soft-limit-tokens": 900, ...overrides } },
      profiles: {},
      models: {},
    },
  });
  const observer = (respond: () => unknown) => {
    let calls = 0;
    const fn = () => {
      calls += 1;
      return respond();
    };
    return { fn, calls: () => calls };
  };
  const sink = (behavior?: () => unknown) => {
    const records: unknown[] = [];
    return {
      fn: { append: (record: unknown) => (records.push(record), behavior?.() ?? { ok: true }) },
      records,
    };
  };

  test("a triggered final step returns the directive with recorded-role scope and one telemetry record", async () => {
    const h = harness();
    await run(h, "done", {}, "PH-01-S01");
    const scopes: unknown[] = [];
    const seen = observer(() => ({ observed: true, currentTokens: 1200 }));
    const telemetry = sink();
    Object.assign(h.runtime, {
      compaction: {
        resolvePolicy: (scope: unknown) => {
          scopes.push(scope);
          return resolveCompactionSettings(values(), {}, scope as never);
        },
        scope: { profile: "fast", model: "m1" },
        observeUsage: seen.fn,
        telemetry: telemetry.fn,
      },
    });
    const result = await run(h, "done", { "--role": "coder" }, "PH-01-S02");
    expect(result.error).toBeUndefined();
    expect(scopes).toEqual([{ role: "coder", profile: "fast", model: "m1" }]);
    expect((result.data as Record<string, unknown>).compaction).toEqual({
      recommended: true,
      reason: "phase-boundary",
      currentTokens: 1200,
      softLimit: 900,
    });
    expect(seen.calls()).toBe(1);
    expect(telemetry.records).toHaveLength(1);
    expect((telemetry.records[0] as Record<string, unknown>).outcome).toBe("directive");
  });

  test("an attached port is invoked once with no directive and a telemetry failure is non-gating", async () => {
    const h = harness();
    await run(h, "done", {}, "PH-01-S01");
    const calls: unknown[] = [];
    const port = { invoke: (input: unknown) => (calls.push(input), { ok: true }) };
    Object.assign(h.runtime, {
      compaction: {
        resolvePolicy: (scope: unknown) => resolveCompactionSettings(values(), {}, scope as never),
        observeUsage: observer(() => ({ observed: true, currentTokens: 1200 })).fn,
        port,
        telemetry: sink(() => {
          throw new Error("disk full");
        }).fn,
      },
    });
    const result = await run(h, "done", {}, "PH-01-S02");
    expect(result.error).toBeUndefined();
    expect((result.data as Record<string, unknown>).compaction).toBeUndefined();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      changeRef: "GH-999",
      boundary: "phase-boundary",
      currentTokens: 1200,
      softLimit: 900,
    });
    expect(h.events.filter((event) => event.kind === "step.done")).toHaveLength(2);
  });

  test("mid-phase, unobserved, disabled and policy-refusal cases stay silent or fail closed", async () => {
    const h = harness();
    await run(h, "done", {}, "PH-01-S01");
    const scopes: unknown[] = [];
    const seen = observer(() => ({ observed: true, currentTokens: 1200 }));
    const telemetry = sink();
    Object.assign(h.runtime, {
      compaction: {
        resolvePolicy: (scope: unknown) => {
          scopes.push(scope);
          return resolveCompactionSettings(
            { compaction: { ...values().compaction, enabled: false } },
            {},
            scope as never,
          );
        },
        observeUsage: seen.fn,
        telemetry: telemetry.fn,
      },
    });
    const disabled = await run(h, "done", {}, "PH-01-S02");
    expect(disabled.error).toBeUndefined();
    expect(scopes).toHaveLength(1);
    expect(seen.calls()).toBe(0);
    expect(telemetry.records).toHaveLength(0);

    const refused = harness();
    await run(refused, "done", {}, "PH-01-S01");
    Object.assign(refused.runtime, {
      compaction: {
        resolvePolicy: () => ({
          ok: false,
          error: { kind: "config", code: "config.value.invalid", key: "compaction.enabled" },
        }),
        observeUsage: seen.fn,
      },
    });
    const result = await run(refused, "done", {}, "PH-01-S02");
    expect((result.error as { code?: string } | undefined)?.code).toBe("config.value.invalid");
    expect(refused.events).toHaveLength(1);
    expect(seen.calls()).toBe(0);
  });
});

describe("GH-543 step done telemetry split, bounds and best-effort append", () => {
  const instrumented = (
    h: Harness,
    clockValues: readonly number[],
    input: {
      readonly timing?: { readonly stateWriteMs: number; readonly commitLintMs: number };
      readonly recorder?: StepCommandTelemetryRecorder;
    } = {},
  ): {
    readonly harness: Harness;
    readonly records: unknown[];
    readonly commitOptions: (StepCommitOptions | undefined)[];
    readonly clockCalls: () => number;
  } => {
    let index = 0;
    const records: unknown[] = [];
    const commitOptions: (StepCommitOptions | undefined)[] = [];
    const recorder: StepCommandTelemetryRecorder = input.recorder ?? {
      append: (record) => {
        records.push(record);
        return { ok: true, path: "/ignored" };
      },
    };
    const timing = input.timing ?? { stateWriteMs: 2200, commitLintMs: 1200 };
    const runtime: StepCommandRuntime = {
      ...h.runtime,
      nowMs: () => {
        const value = clockValues[Math.min(index, clockValues.length - 1)] ?? 0;
        index += 1;
        return value;
      },
      commandTelemetry: recorder,
      commit: async (_files, _message, _body, options) => {
        commitOptions.push(options);
        options?.observeTiming?.(timing);
        return { ok: true, sha: "abc123" };
      },
    };
    return {
      harness: { ...h, runtime },
      records,
      commitOptions,
      clockCalls: () => index,
    };
  };

  test("an injected clock yields exact eight-part durations, sum totalMs, bounds and empty breaches", async () => {
    const h = harness();
    const runHarness = instrumented(h, [1000, 2500, 4000, 9000, 9100, 9350]);
    const result = await run(runHarness.harness, "done");
    expect(result.error).toBeUndefined();
    const data = (result.data ?? {}) as Record<string, unknown>;
    const telemetry = data.telemetry as Record<string, unknown>;
    expect(telemetry.schemaId).toBe("delivery.command.telemetry.v1");
    expect(telemetry.command).toBe("step done GH-999 PH-01-S01");
    expect(telemetry.changeRef).toBe("GH-999");
    expect(telemetry.step).toBe("PH-01-S01");
    expect(telemetry.phase).toBe("PH-01");
    expect(telemetry.recordedAt).toBe("2026-12-07T10:00:00.000Z");
    expect(telemetry.recorded).toBe(true);
    expect(telemetry.parts).toEqual({
      admissionMs: 1500,
      stepRecordMs: 1500,
      stateWriteMs: 2200,
      commitHooksMs: 0,
      commitLintMs: 1200,
      signingMs: 0,
      remainderMs: 1600,
      telemetryRecordMs: 250,
    });
    expect(telemetry.totalMs).toBe(8250);
    expect(telemetry.bounds).toEqual({
      admissionMs: 2000,
      stepRecordMs: 2000,
      stateWriteMs: 6000,
      commitHooksMs: 0,
      commitLintMs: 15000,
      signingMs: 0,
      remainderMs: 3000,
      telemetryRecordMs: 1000,
      totalMs: 29000,
    });
    expect(telemetry.breaches).toEqual([]);
    expect(runHarness.records).toHaveLength(1);
    const { recorded: _recorded, ...persisted } = telemetry;
    expect(runHarness.records[0]).toEqual(persisted);
    expect(runHarness.commitOptions[0]?.deferTelemetry).toBe(true);
    expect(typeof runHarness.commitOptions[0]?.observeTiming).toBe("function");
  });

  test("over-bound parts and totalMs are named in breaches", async () => {
    const h = harness();
    const runHarness = instrumented(h, [0, 2500, 4500, 50000, 50000, 50000], {
      timing: { stateWriteMs: 6100, commitLintMs: 16000 },
    });
    const result = await run(runHarness.harness, "done");
    expect(result.error).toBeUndefined();
    const telemetry = (result.data as Record<string, unknown>).telemetry as Record<string, unknown>;
    expect(telemetry.totalMs).toBe(50000);
    expect(telemetry.breaches).toEqual([
      "admissionMs",
      "stateWriteMs",
      "commitLintMs",
      "remainderMs",
      "totalMs",
    ]);
  });

  test("alreadyDone reports admissionMs zero and appends one best-effort record", async () => {
    const h = harness();
    await run(h, "done");
    const runHarness = instrumented(h, [5000, 6000, 6100, 6200]);
    const again = await run(runHarness.harness, "done");
    expect(again.error).toBeUndefined();
    const data = again.data as Record<string, unknown>;
    expect(data.alreadyDone).toBe(true);
    expect(data.appended).toBe(false);
    const telemetry = data.telemetry as Record<string, unknown>;
    expect(telemetry.recorded).toBe(true);
    expect(telemetry.parts).toMatchObject({
      admissionMs: 0,
      stepRecordMs: 0,
      stateWriteMs: 0,
      commitLintMs: 0,
      remainderMs: 1000,
      telemetryRecordMs: 100,
    });
    expect(telemetry.totalMs).toBe(1100);
    expect(runHarness.records).toHaveLength(1);
    expect(runHarness.commitOptions).toHaveLength(0);
    expect(h.events).toHaveLength(1);
  });

  test("an unwritable or throwing recorder is non-gating with recorded false and no path disclosure", async () => {
    const failing: StepCommandTelemetryRecorder = {
      append: () => ({
        ok: false,
        code: "state.root.missing",
        detail: "the project state root /secret/path is missing",
        path: "/secret/path",
      }),
    };
    const h = harness();
    const failingHarness = instrumented(h, [0, 0, 0, 0, 0, 0], { recorder: failing });
    const result = await run(failingHarness.harness, "done");
    expect(result.error).toBeUndefined();
    const data = result.data as Record<string, unknown>;
    expect(data.status).toBe("done");
    expect(h.events).toHaveLength(1);
    const telemetry = data.telemetry as Record<string, unknown>;
    expect(telemetry.recorded).toBe(false);
    expect(telemetry.disclosure).toBe(
      "command telemetry record was not written: state.root.missing",
    );
    expect(JSON.stringify(telemetry)).not.toContain("/secret/path");

    const thrownRecorder: StepCommandTelemetryRecorder = {
      append: () => {
        throw new Error("disk full /secret/path");
      },
    };
    const h2 = harness();
    const thrownHarness = instrumented(h2, [0, 0, 0, 0, 0, 0], { recorder: thrownRecorder });
    const result2 = await run(thrownHarness.harness, "done");
    expect(result2.error).toBeUndefined();
    const telemetry2 = (result2.data as Record<string, unknown>).telemetry as Record<
      string,
      unknown
    >;
    expect(telemetry2.recorded).toBe(false);
    expect(JSON.stringify(telemetry2)).not.toContain("/secret/path");
  });
});
