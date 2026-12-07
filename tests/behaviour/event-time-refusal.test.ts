/**
 * TC-26 (GH-436, AC-26) — a caller-supplied time is refused and nothing lands.
 *
 * Every append the tool owns is stamped from its injected clock. A time supplied
 * from outside the tool is refused with `change.event.time.forbidden` before the
 * append, so no request is built and the event log cannot gain one.
 */
import { describe, expect, test } from "bun:test";
import { parseDocument } from "yaml";
import type { StepCommandRuntime } from "../../packages/cli/src/commands/step";
import { createStepCommandDefinition } from "../../packages/cli/src/commands/step";
import type {
  CapsuleEvent,
  ContractDocument,
  ContractYamlPort,
} from "../../packages/core/src/contracts/index";
import { callerTimeRefusal } from "../../packages/core/src/domain/capsule";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import {
  buildStepDoneEvent,
  buildStepReopenEvent,
} from "../../packages/core/src/domain/step-state";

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

describe("TC-26 a caller-supplied time is refused and nothing lands", () => {
  test("the guard refuses any non-undefined time", () => {
    expect(callerTimeRefusal(undefined)).toBeUndefined();
    const refused = callerTimeRefusal("2026-12-01T00:00:00.000Z");
    expect(refused?.code).toBe("change.event.time.forbidden");
  });

  test("a step done carrying a time builds no request", () => {
    const built = buildStepDoneEvent({
      changeRef: "GH-999",
      step: "PH-01-S01",
      role: "coder",
      events: [],
      occurredAt: "2026-12-01T00:00:00.000Z",
    });
    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.code).toBe("change.event.time.forbidden");
    }
  });

  test("a step reopen carrying a time builds no request", () => {
    const built = buildStepReopenEvent({
      changeRef: "GH-999",
      step: "PH-01-S01",
      events: [],
      occurredAt: "2026-12-01T00:00:00.000Z",
    });
    expect(built.ok).toBe(false);
    if (!built.ok) expect(built.code).toBe("change.event.time.forbidden");
  });

  test("the command never forwards a time and the tool's clock stamps the event", async () => {
    const events: CapsuleEvent[] = [];
    const requests: Readonly<Record<string, unknown>>[] = [];
    const runtime: StepCommandRuntime = {
      read: () => ({ ok: true, ref: "GH-999", document: documentOf() }),
      events: () => ({
        ok: true,
        events: [...events],
        folder: "/changes/2026-12/fixture",
        file: "/changes/2026-12/fixture/events.jsonl",
      }),
      append: (request) => {
        requests.push(request as unknown as Record<string, unknown>);
        const landed: CapsuleEvent = {
          schemaId: "delivery.capsule.event.v3",
          sequence: 1,
          eventKey: request.eventKey,
          workItemRef: request.changeRef,
          runId: "step-write",
          kind: request.kind,
          writer: request.writer,
          occurredAt: "2026-12-07T10:00:00.000Z",
          payload: request.payload,
        };
        events.push(landed);
        return { ok: true, appended: true, sequence: 1, eventKey: request.eventKey };
      },
      commit: async () => ({ ok: true, sha: "abc123" }),
      nowIso: () => "2026-12-07T10:00:00.000Z",
      runId: "step-write",
    };
    const definition = createStepCommandDefinition(runtime);
    const result = (await definition.handler({
      command: "step",
      flags: {},
      argv: [],
      positionals: ["done", "GH-999", "PH-01-S01"],
      brand: { binaryName: "jaiship" } as never,
    })) as Record<string, unknown>;
    expect(result.error).toBeUndefined();
    expect(requests).toHaveLength(1);
    expect(Object.hasOwn(requests[0] as object, "occurredAt")).toBe(false);
    expect(events).toHaveLength(1);
    expect(events[0]?.occurredAt).toBe("2026-12-07T10:00:00.000Z");
    expect(JSON.stringify(events[0]?.payload)).not.toMatch(/\d{4}-\d{2}-\d{2}T/u);
  });
});
