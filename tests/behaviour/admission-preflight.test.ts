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
): StepCommandRuntime => {
  let counter = 0;
  return {
    admission,
    read: () => ({ ok: true, ref: "GH-999", document: documentOf() }),
    events: () => ({
      ok: true,
      events: [],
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
