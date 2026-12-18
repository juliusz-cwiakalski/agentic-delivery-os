/**
 * TC-22 (GH-436, AC-22) - admission runs the preflight again and blocks the
 * delivery transition on a miss.
 *
 * `workflow next` evaluates the guard before it reports the delivery state, and
 * the first `step done` of the phase refuses while the guard is red. A pass
 * writes nothing, so the test asserts the refusal alone.
 */
import { describe, expect, test } from "bun:test";
import { parseDocument } from "yaml";
import {
  createStepCommandDefinition,
  type StepCommandRuntime,
} from "../../packages/cli/src/commands/step";
import {
  createWorkflowCommandDefinition,
  type WorkflowCommandRuntime,
} from "../../packages/cli/src/commands/workflow";
import type {
  CapsuleAppendResult,
  CapsuleEvent,
  ContractDocument,
  ContractYamlPort,
} from "../../packages/core/src/contracts/index";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { recordedAdmissionDecision } from "../../packages/core/src/domain/preflight";
import {
  createPreflightHarness,
  CHANGE_REF as HARNESS_REF,
} from "../fixtures/contract/preflight/harness";
import { SYNTHETIC_BRAND } from "../golden/helpers";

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

const MISS = {
  ok: false as const,
  code: "change.command.not-allowed",
  detail: "the cited command exited 1; the contract expects 0",
  finding: "RFIND-42",
};

const event = (phaseId: string): CapsuleEvent => ({
  schemaId: "delivery.capsule.event.v3",
  sequence: 1,
  eventKey: `${phaseId}:complete`,
  workItemRef: "GH-999",
  runId: "admission",
  kind: "phase.transition",
  writer: "phase",
  occurredAt: "2026-12-07T00:00:00.000Z",
  payload: { phaseId, operation: "complete" },
});

const stepRuntime = (
  admission: () =>
    | Promise<{ readonly ok: true }>
    | {
        readonly ok: false;
        readonly code: string;
        readonly detail: string;
        readonly finding?: string;
      },
  appends: string[],
  events: readonly CapsuleEvent[] = [],
): StepCommandRuntime => {
  let counter = 0;
  return {
    admission,
    read: () => ({ ok: true, ref: "GH-999", document: documentOf() }),
    events: () => ({
      ok: true,
      events: [...events],
      folder: "tmp/fixture",
      file: "tmp/fixture/events.jsonl",
    }),
    append: (request): CapsuleAppendResult => {
      appends.push(request.eventKey);
      counter += 1;
      return { ok: true, appended: true, eventKey: request.eventKey, sequence: counter };
    },
    commit: async () => ({ ok: true as const, sha: "fixture-sha" }),
    nowIso: () => "2026-12-07T00:00:00.000Z",
    runId: "admission-step",
  };
};

const workflowRuntime = (
  admission: () =>
    | Promise<{ readonly ok: true }>
    | {
        readonly ok: false;
        readonly code: string;
        readonly detail: string;
        readonly finding?: string;
      },
  events: readonly CapsuleEvent[],
): WorkflowCommandRuntime => ({
  admission,
  read: () => ({ ok: true, ref: "GH-999", document: documentOf() }),
  events: () => ({
    ok: true,
    events: [...events],
    folder: "tmp/fixture",
    file: "tmp/fixture/events.jsonl",
  }),
  branch: () => "feat/GH-999/admission",
  append: (request) =>
    ({ ok: true, appended: true, eventKey: request.eventKey, sequence: 1 }) as CapsuleAppendResult,
  commit: async () => ({ ok: true as const, sha: "fixture-sha" }),
  nowIso: () => "2026-12-07T00:00:00.000Z",
  runId: "admission-workflow",
});

type Outcome = {
  readonly error?: { readonly code?: unknown; readonly summary?: unknown };
  readonly data?: Record<string, unknown>;
};

describe("TC-22 admission preflight", () => {
  test("the first step write refuses while the admission guard is red", async () => {
    const appends: string[] = [];
    const definition = createStepCommandDefinition(stepRuntime(async () => MISS, appends));
    const outcome = (await definition.handler({
      positionals: ["done", "GH-999", "PH-01-S01"],
      flags: { "--role": "coder" },
      brand: SYNTHETIC_BRAND,
    })) as unknown as Outcome;

    expect(outcome.error?.code).toBe("change.command.not-allowed");
    expect(String(outcome.error?.summary)).toContain("RFIND-42");
    expect(appends).toEqual([]);
  });

  test("the first step write lands when the admission guard passes", async () => {
    const appends: string[] = [];
    const definition = createStepCommandDefinition(
      stepRuntime(async () => ({ ok: true }), appends),
    );
    const outcome = (await definition.handler({
      positionals: ["done", "GH-999", "PH-01-S01"],
      flags: { "--role": "coder" },
      brand: SYNTHETIC_BRAND,
    })) as unknown as Outcome;

    expect(outcome.error).toBeUndefined();
    expect(appends).toHaveLength(1);
  });

  test("workflow next never re-runs admission at the preflight state", async () => {
    let admissionCalls = 0;
    const definition = createWorkflowCommandDefinition(
      workflowRuntime(async () => {
        admissionCalls += 1;
        return MISS;
      }, [event("intake"), event("contract")]),
    );
    const outcome = (await definition.handler({
      positionals: ["next", "GH-999"],
      flags: {},
      brand: SYNTHETIC_BRAND,
    })) as unknown as Outcome;

    // GH-517 API-1: a completed preflight is durable; workflow next reads the
    // recorded outcome and never re-runs admission. With no preflight gate
    // outcome it records nothing and reports the preflight state.
    expect(admissionCalls).toBe(0);
    expect(outcome.error).toBeUndefined();
    expect(outcome.data?.state).toBe("preflight");
  });

  test("workflow next reports the preflight state when the admission guard passes", async () => {
    const definition = createWorkflowCommandDefinition(
      workflowRuntime(async () => ({ ok: true }), [event("intake"), event("contract")]),
    );
    const outcome = (await definition.handler({
      positionals: ["next", "GH-999"],
      flags: {},
      brand: SYNTHETIC_BRAND,
    })) as unknown as Outcome;

    expect(outcome.error).toBeUndefined();
    expect(outcome.data?.state).toBe("preflight");
  });
});

const gateOutcomeEvent = (
  sequence: number,
  gates: readonly Readonly<Record<string, unknown>>[],
): CapsuleEvent => ({
  schemaId: "delivery.capsule.event.v3",
  sequence,
  eventKey: `gate-outcome-${String(sequence)}`,
  workItemRef: "GH-999",
  runId: "preflight",
  kind: "gate.outcome",
  writer: "verify",
  occurredAt: "2026-12-07T00:00:00.000Z",
  payload: {
    gateSet: "change.preflight.v1",
    headSha: "abc123",
    gates: [...gates],
  },
});

describe("GH-543 recorded-outcome step done admission", () => {
  test("green and skipped recorded gates admit without any cited command", () => {
    const decision = recordedAdmissionDecision({
      changeRef: "GH-999",
      events: [
        gateOutcomeEvent(1, [
          { gateId: "citations", verdict: "pass", reason: "noted" },
          { gateId: "commands", verdict: "pass", reason: "clean" },
          { gateId: "typed-block", verdict: "skipped", reason: "noted" },
        ]),
      ],
    });
    expect(decision).toEqual({ ok: true });
  });

  test("a red recorded gate refuses naming gate id, reason, deterministic RFIND- and preflight next command", () => {
    const events = [
      gateOutcomeEvent(1, [
        { gateId: "citations", verdict: "pass", reason: "noted" },
        { gateId: "commands", verdict: "miss", reason: "cited command exited 1" },
      ]),
    ];
    const first = recordedAdmissionDecision({ changeRef: "GH-999", events });
    const second = recordedAdmissionDecision({ changeRef: "GH-999", events });
    expect(first.ok).toBe(false);
    if (first.ok) return;
    expect(first.code).toBe("change.ref.unresolved");
    expect(first.detail).toContain("commands");
    expect(first.detail).toContain("cited command exited 1");
    expect(first.detail).toContain("jaiship preflight GH-999");
    expect(first.finding).toMatch(/^RFIND-[0-9]{2}$/u);
    expect(second).toEqual(first);
  });

  test("the latest recorded preflight outcome decides over an earlier one", () => {
    const greenThenRed = recordedAdmissionDecision({
      changeRef: "GH-999",
      events: [
        gateOutcomeEvent(1, [{ gateId: "citations", verdict: "pass", reason: "noted" }]),
        gateOutcomeEvent(2, [{ gateId: "gates", verdict: "miss", reason: "gate missing" }]),
      ],
    });
    expect(greenThenRed.ok).toBe(false);

    const redThenGreen = recordedAdmissionDecision({
      changeRef: "GH-999",
      events: [
        gateOutcomeEvent(1, [{ gateId: "gates", verdict: "miss", reason: "gate missing" }]),
        gateOutcomeEvent(2, [{ gateId: "gates", verdict: "pass", reason: "clean" }]),
      ],
    });
    expect(redThenGreen).toEqual({ ok: true });
  });

  test("an absent recorded outcome refuses change.ref.unresolved naming preflight", () => {
    const decision = recordedAdmissionDecision({
      changeRef: "GH-999",
      events: [event("intake"), event("contract")],
    });
    expect(decision.ok).toBe(false);
    if (decision.ok) return;
    expect(decision.code).toBe("change.ref.unresolved");
    expect(decision.detail).toContain("jaiship preflight GH-999");
  });

  test("a same-HEAD preflight verdict change is recorded as a new event and the latest outcome drives admission (RFIND-31)", async () => {
    const facts = { pathExists: true };
    const harness = createPreflightHarness({
      pathExists: () => facts.pathExists,
      headSha: "same-head-rfind31",
    });
    try {
      const gateEvents = () => harness.events().filter((entry) => entry.kind === "gate.outcome");

      const green = await harness.run([HARNESS_REF]);
      expect(green.exitCode).toBe(0);
      expect(
        (green.envelope?.data as { readonly gateOutcome?: { readonly appended?: boolean } })
          ?.gateOutcome?.appended,
      ).toBe(true);
      expect(gateEvents()).toHaveLength(1);
      expect(
        recordedAdmissionDecision({ changeRef: HARNESS_REF, events: harness.events() }),
      ).toEqual({ ok: true });

      facts.pathExists = false;
      const red = await harness.run([HARNESS_REF]);
      expect(red.exitCode).toBe(1);
      expect(
        (red.envelope?.detail as { readonly gateOutcome?: { readonly appended?: boolean } })
          ?.gateOutcome?.appended,
      ).toBe(true);
      const afterRed = gateEvents();
      expect(afterRed).toHaveLength(2);
      expect(afterRed[1]?.eventKey).not.toBe(afterRed[0]?.eventKey);
      expect(((afterRed[1]?.payload ?? {}) as { readonly headSha?: unknown }).headSha).toBe(
        "same-head-rfind31",
      );
      const refused = recordedAdmissionDecision({
        changeRef: HARNESS_REF,
        events: harness.events(),
      });
      expect(refused.ok).toBe(false);
      if (!refused.ok) expect(refused.detail).toContain(`jaiship preflight ${HARNESS_REF}`);

      // Red -> green at the same HEAD without a commit must land a new event
      // even though an earlier green event exists, so the latest is green.
      facts.pathExists = true;
      const greenAgain = await harness.run([HARNESS_REF]);
      expect(greenAgain.exitCode).toBe(0);
      expect(
        (greenAgain.envelope?.data as { readonly gateOutcome?: { readonly appended?: boolean } })
          ?.gateOutcome?.appended,
      ).toBe(true);
      const afterGreenAgain = gateEvents();
      expect(afterGreenAgain).toHaveLength(3);
      expect(new Set(afterGreenAgain.map((entry) => entry.eventKey)).size).toBe(3);
      expect(((afterGreenAgain[2]?.payload ?? {}) as { readonly headSha?: unknown }).headSha).toBe(
        "same-head-rfind31",
      );
      expect(
        recordedAdmissionDecision({ changeRef: HARNESS_REF, events: harness.events() }),
      ).toEqual({ ok: true });

      // An identical re-run at the same HEAD still dedupes.
      const duplicate = await harness.run([HARNESS_REF]);
      expect(duplicate.exitCode).toBe(0);
      expect(
        (duplicate.envelope?.data as { readonly gateOutcome?: { readonly appended?: boolean } })
          ?.gateOutcome?.appended,
      ).toBe(false);
      expect(gateEvents()).toHaveLength(3);
    } finally {
      harness.dispose();
    }
  });

  test("a gates array mixing a record with a non-record entry refuses as malformed (RFIND-34)", () => {
    const base = gateOutcomeEvent(1, [{ gateId: "citations", verdict: "pass", reason: "noted" }]);
    const mixed = {
      ...base,
      payload: {
        ...base.payload,
        gates: ["junk", { gateId: "citations", verdict: "pass", reason: "noted" }],
      },
    } as unknown as CapsuleEvent;
    const decision = recordedAdmissionDecision({ changeRef: "GH-999", events: [mixed] });
    expect(decision.ok).toBe(false);
    if (decision.ok) return;
    expect(decision.code).toBe("change.ref.unresolved");
    expect(decision.detail).toContain("malformed");
    expect(decision.detail).toContain("jaiship preflight GH-999");
    expect(decision.finding).toMatch(/^RFIND-[0-9]{2}$/u);
  });

  test("an already-done step returns alreadyDone before admission is invoked", async () => {
    const appends: string[] = [];
    let admissionCalls = 0;
    const doneEvent: CapsuleEvent = {
      schemaId: "delivery.capsule.event.v3",
      sequence: 1,
      eventKey: "PH-01-S01:done",
      workItemRef: "GH-999",
      runId: "step-write",
      kind: "step.done",
      writer: "step",
      occurredAt: "2026-12-07T00:00:00.000Z",
      payload: { step: "PH-01-S01", phase: "PH-01", role: "coder" },
    };
    const definition = createStepCommandDefinition(
      stepRuntime(
        async () => {
          admissionCalls += 1;
          return MISS;
        },
        appends,
        [doneEvent],
      ),
    );
    const outcome = (await definition.handler({
      positionals: ["done", "GH-999", "PH-01-S01"],
      flags: { "--role": "coder" },
      brand: SYNTHETIC_BRAND,
    })) as unknown as Outcome;

    expect(outcome.error).toBeUndefined();
    expect(outcome.data?.alreadyDone).toBe(true);
    expect(outcome.data?.appended).toBe(false);
    expect(admissionCalls).toBe(0);
    expect(appends).toEqual([]);
  });
});
