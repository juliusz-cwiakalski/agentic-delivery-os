/**
 * TC-23 (GH-436, AC-23) - `workflow reopen` accepts an RFIND- or a VFACT-
 * reason and the retired phase family is absent from the prompt-required set.
 */
import { describe, expect, test } from "bun:test";
import { parseDocument } from "yaml";
import {
  createWorkflowCommandDefinition,
  type WorkflowCommandRuntime,
} from "../../packages/cli/src/commands/workflow";
import { PROMPT_REQUIRED_COMMANDS } from "../../packages/cli/src/help/prompt-required-commands";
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

const runtime = (appended: string[]): WorkflowCommandRuntime => {
  let sequence = 0;
  const events: CapsuleEvent[] = [];
  return {
    read: () => ({ ok: true, ref: "GH-999", document: documentOf() }),
    events: () => ({
      ok: true,
      events: [...events],
      folder: "tmp/fixture",
      file: "tmp/fixture/events.jsonl",
    }),
    branch: () => "feat/GH-999/reopen",
    append: (request): CapsuleAppendResult => {
      appended.push(String(request.payload.phaseId));
      sequence += 1;
      events.push({
        schemaId: "delivery.capsule.event.v3",
        sequence,
        eventKey: request.eventKey,
        workItemRef: request.changeRef,
        runId: "workflow-write",
        kind: request.kind,
        writer: request.writer,
        occurredAt: "2026-12-07T00:00:00.000Z",
        payload: request.payload,
      });
      return { ok: true, appended: true, eventKey: request.eventKey, sequence };
    },
    commit: async () => ({ ok: true as const, sha: `commit-${String(sequence)}` }),
    nowIso: () => "2026-12-07T00:00:00.000Z",
    runId: "workflow-write",
  };
};

type Outcome = {
  readonly error?: { readonly code?: unknown; readonly summary?: unknown };
  readonly data?: Record<string, unknown>;
};

const run = async (
  definition: ReturnType<typeof createWorkflowCommandDefinition>,
  reason: string,
): Promise<Outcome> =>
  (await definition.handler({
    positionals: ["reopen", "GH-999", "review"],
    flags: { "--reason": reason },
    brand: SYNTHETIC_BRAND,
  })) as unknown as Outcome;

describe("TC-23 workflow reopen and the retired family", () => {
  test("an RFIND- reason reopens the state and records the reason", async () => {
    const appended: string[] = [];
    const outcome = await run(createWorkflowCommandDefinition(runtime(appended)), "RFIND-01");
    expect(outcome.error).toBeUndefined();
    expect(outcome.data?.state).toBe("review");
    expect(outcome.data?.reason).toBe("RFIND-01");
    expect(appended).toEqual(["review"]);
  });

  test("a VFACT- reason reopens the state", async () => {
    const appended: string[] = [];
    const outcome = await run(createWorkflowCommandDefinition(runtime(appended)), "VFACT-03");
    expect(outcome.error).toBeUndefined();
    expect(outcome.data?.reason).toBe("VFACT-03");
    expect(appended).toEqual(["review"]);
  });

  test("any other reason is refused before the append", async () => {
    const appended: string[] = [];
    const outcome = await run(createWorkflowCommandDefinition(runtime(appended)), "because");
    expect(outcome.error?.code).toBe("fallback.invocation");
    expect(appended).toEqual([]);
  });

  test("the phase family is absent from the prompt-required set", () => {
    expect([...PROMPT_REQUIRED_COMMANDS]).not.toContain("phase");
    expect([...PROMPT_REQUIRED_COMMANDS]).toHaveLength(39);
  });
});
