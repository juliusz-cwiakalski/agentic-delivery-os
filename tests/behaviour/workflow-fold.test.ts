/**
 * TC-09 (GH-436, AC-09) — the state is the fold over the events alone.
 *
 * The printed state and next block equal a pure fold over the same events, and
 * removing a `step.done` or a `phase.transition` event changes the answer. The
 * delivered phase registry is projected through the same nine-state vocabulary
 * for a change delivered under the retired family, so a change in flight reads
 * its true state without a ledger of its own.
 */
import { describe, expect, test } from "bun:test";
import { parseDocument } from "yaml";
import type { WorkflowCommandRuntime } from "../../packages/cli/src/commands/workflow";
import { createWorkflowCommandDefinition } from "../../packages/cli/src/commands/workflow";
import type {
  CapsuleEvent,
  ContractDocument,
  ContractYamlPort,
  PhaseTransitionRecord,
} from "../../packages/core/src/contracts/index";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import {
  foldWorkflowState,
  workflowStateOf,
  workflowTransitionsOf,
} from "../../packages/core/src/domain/workflow-state";
import { workflowTransitionsFromRegistry } from "../../packages/core/src/state/index";

const port: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) return { ok: false, reason: "parse" };
    return { ok: true, value: document.toJS() };
  },
};

const CONTRACT = `schemaVersion: "change.contract.v1"
changeRef: "GH-999"
revision: 2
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
      title: "One"
      goal: "One."
      criteria: ["AC-01"]
      paths: ["a.ts"]
      steps:
        - { id: "PH-01-S01", action: "First.", verify: [{ gate: "pnpm check" }] }
        - { id: "PH-01-S02", action: "Second.", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: []
      handover: { required: false, nextInputs: [] }
    - id: "PH-02"
      title: "Two"
      goal: "Two."
      criteria: ["AC-01"]
      paths: ["b.ts"]
      steps:
        - { id: "PH-02-S01", action: "Third.", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: ["PH-01"]
      handover: { required: false, nextInputs: [] }
    - id: "PH-03"
      title: "Three"
      goal: "Three."
      criteria: ["AC-01"]
      paths: ["c.ts"]
      steps:
        - { id: "PH-03-S01", action: "Fourth.", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: ["PH-02"]
      handover: { required: false, nextInputs: [] }
flags: { active: ["contract"], removed: [], risks: [] }
`;

const documentOf = (): ContractDocument => {
  const parsed = parseContractDocument(CONTRACT, port, { milestone: { required: false } });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

const event = (
  kind: CapsuleEvent["kind"],
  payload: Readonly<Record<string, unknown>>,
  sequence: number,
): CapsuleEvent => ({
  schemaId: "delivery.capsule.event.v3",
  sequence,
  eventKey: `key-${String(sequence)}`,
  workItemRef: "GH-999",
  runId: "run",
  kind,
  writer: kind === "step.done" ? "step" : "phase",
  occurredAt: "2026-12-07T10:00:00.000Z",
  payload,
});

const EVENTS: readonly CapsuleEvent[] = [
  event("phase.transition", { phaseId: "intake", operation: "complete", outcome: "landed" }, 1),
  event("phase.transition", { phaseId: "contract", operation: "complete", outcome: "landed" }, 2),
  event("phase.transition", { phaseId: "preflight", operation: "complete", outcome: "landed" }, 3),
  event(
    "phase.transition",
    { phaseId: "pre_code_read", operation: "complete", outcome: "landed" },
    4,
  ),
  event("step.done", { step: "PH-01-S01", phase: "PH-01", role: "coder" }, 5),
];

const runtimeOf = (events: readonly CapsuleEvent[]): WorkflowCommandRuntime => ({
  read: () => ({ ok: true, ref: "GH-999", document: documentOf() }),
  events: () => ({
    ok: true,
    events,
    folder: "/changes/2026-12/fixture",
    file: "/changes/2026-12/fixture/events.jsonl",
  }),
  branch: () => "feat/GH-999/fixture",
  append: () => {
    throw new Error("the read verb appends nothing");
  },
  commit: async () => {
    throw new Error("the read verb commits nothing");
  },
  nowIso: () => "2026-12-07T10:00:00.000Z",
  runId: "workflow-write",
});

const run = async (
  events: readonly CapsuleEvent[],
  verb: "status" | "next",
): Promise<Record<string, unknown>> => {
  const definition = createWorkflowCommandDefinition(runtimeOf(events));
  return (await definition.handler({
    command: "workflow",
    flags: {},
    argv: [],
    positionals: [verb, "GH-999"],
    brand: { binaryName: "jaiship" } as never,
  })) as Record<string, unknown>;
};

describe("TC-09 the state equals the fold over the events alone", () => {
  test("the printed status equals the pure fold and names the next step", async () => {
    const result = await run(EVENTS, "status");
    const data = result.data as Record<string, unknown>;
    const shape = "phased" as const;
    const fold = foldWorkflowState(shape, workflowTransitionsOf(EVENTS));
    expect(data.state).toBe(fold.state);
    expect(data.state).toBe("delivery");
    const next = data.next as Record<string, unknown>;
    expect(next.step).toBe("PH-01-S02");
    expect(next.phase).toBe("PH-01");
    expect(next.bundle).toBe("jaiship context bundle --for coder --phase PH-01");
  });

  test("GH-517 a completed state is invalidated only by an explicit reopen", () => {
    const later = [
      ...EVENTS,
      event("gate.outcome", { gateSet: "delivery.quality-gates.v1:tests", gates: [] }, 6),
    ];
    const durable = foldWorkflowState("phased", workflowTransitionsOf(later));
    expect(durable.completed).toContain("preflight");
    expect(durable.state).toBe("delivery");
    const reopened = foldWorkflowState(
      "phased",
      workflowTransitionsOf([
        ...later,
        event(
          "phase.transition",
          { phaseId: "preflight", operation: "reopen", outcome: "landed" },
          7,
        ),
      ]),
    );
    expect(reopened.completed).not.toContain("preflight");
    expect(reopened.state).toBe("preflight");
  });

  test("removing a step.done event changes the step", async () => {
    const withStep = (await run(EVENTS, "next")).data as Record<string, unknown>;
    const withoutStep = (await run(EVENTS.slice(0, 4), "next")).data as Record<string, unknown>;
    expect(withStep.step).toBe("PH-01-S02");
    expect(withoutStep.step).toBe("PH-01-S01");
    expect(withStep.state).toBe(withoutStep.state);
  });

  test("removing a phase.transition event changes the state", async () => {
    const full = (await run(EVENTS, "status")).data as Record<string, unknown>;
    const withoutContract = (
      await run(
        EVENTS.filter(
          (entry) =>
            !(
              entry.kind === "phase.transition" &&
              (entry.payload as Record<string, unknown>).phaseId === "contract"
            ),
        ),
        "status",
      )
    ).data as Record<string, unknown>;
    expect(full.state).toBe("delivery");
    expect(withoutContract.state).toBe("contract");
  });

  test("the delivered phase registry projects onto the same nine states", () => {
    const record = (
      phaseId: string,
      operation: "complete" | "reopen",
      index: number,
    ): PhaseTransitionRecord => ({
      changeRef: "GH-999",
      phaseId,
      operation,
      timestamp: `2026-12-07T10:0${String(index)}:00.000Z`,
      outcome: "landed",
    });
    const transitions = workflowTransitionsFromRegistry(
      [
        record("clarify_scope", "complete", 1),
        record("specification", "complete", 2),
        record("test_planning", "complete", 3),
        record("delivery_planning", "complete", 4),
        record("dor_check", "complete", 5),
      ],
      workflowStateOf,
    );
    expect(foldWorkflowState("phased", transitions).state).toBe("delivery");
    // A completed review reopened becomes current again: the reopen clears the
    // completed mark, so the fold lands on it.
    const reopened = workflowTransitionsFromRegistry(
      [
        record("clarify_scope", "complete", 1),
        record("specification", "complete", 2),
        record("test_planning", "complete", 3),
        record("delivery_planning", "complete", 4),
        record("dor_check", "complete", 5),
        record("delivery", "complete", 6),
        record("system_spec_update", "complete", 7),
        record("review_fix", "complete", 8),
        record("review_fix", "reopen", 9),
      ],
      workflowStateOf,
    );
    expect(foldWorkflowState("phased", reopened).state).toBe("review");
  });
});
