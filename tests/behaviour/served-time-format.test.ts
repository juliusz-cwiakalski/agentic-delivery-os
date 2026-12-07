/**
 * TC-25 (GH-436, AC-25) — every served time is a tool time in RFC 3339
 * milliseconds.
 *
 * A bundle, a brief and a handover entry are projections of tool data. Any
 * date-shaped string they serve must be the tool's own event time in UTC
 * RFC 3339 with milliseconds; no field carries an agent-typed date or time. The
 * one time source is the injected clock, and the handover entry's declared keys
 * leave no room for a typed time.
 */
import { describe, expect, test } from "bun:test";
import { parseDocument } from "yaml";
import type {
  CapsuleEvent,
  ContractDocument,
  ContractYamlPort,
  HandoverEntry,
} from "../../packages/core/src/contracts/index";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { buildContextBundle } from "../../packages/core/src/domain/context-bundle";
import { changeBriefProjection } from "../../packages/core/src/domain/change-brief";
import {
  draftHandover,
  isToolEventTime,
  parseHandoverEntryValue,
} from "../../packages/core/src/domain/handover-draft";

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
      title: "Serve the time"
      goal: "One phase."
      criteria: ["AC-01"]
      paths: ["tests/fixtures/contract/valid/minimal.yaml"]
      steps:
        - { id: "PH-01-S01", action: "Serve it.", verify: [{ gate: "pnpm check" }] }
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

const EVENT: CapsuleEvent = {
  schemaId: "delivery.capsule.event.v3",
  sequence: 1,
  eventKey: "k1",
  workItemRef: "GH-999",
  runId: "step-write",
  kind: "step.done",
  writer: "step",
  occurredAt: "2026-12-07T10:00:00.000Z",
  payload: { step: "PH-01-S01", phase: "PH-01", role: "coder" },
};

const ENTRY: HandoverEntry = {
  phase: "PH-01",
  done: ["PH-01-S01: Serve it."],
  deviations: [],
  openRisks: [],
  nextInputs: [],
  evidence: [
    { kind: "run", digest: "d".repeat(64), bytes: 32, runId: "step-write", summary: "1 event" },
  ],
};

/** Every date-shaped string in a served value, collected for the one check. */
const dateStrings = (value: unknown): readonly string[] => {
  const found: string[] = [];
  const walk = (candidate: unknown): void => {
    if (typeof candidate === "string") {
      if (/[0-9]{4}-[0-9]{2}-[0-9]{2}/u.test(candidate)) found.push(candidate);
      return;
    }
    if (Array.isArray(candidate)) {
      for (const item of candidate) walk(item);
      return;
    }
    if (typeof candidate === "object" && candidate !== null) {
      for (const item of Object.values(candidate)) walk(item);
    }
  };
  walk(value);
  return found;
};

describe("TC-25 every served time is a tool time in RFC 3339 milliseconds", () => {
  test("the tool event time grammar accepts milliseconds and refuses anything else", () => {
    expect(isToolEventTime("2026-12-07T10:00:00.000Z")).toBe(true);
    expect(isToolEventTime("2026-12-07T10:00:00Z")).toBe(false);
    expect(isToolEventTime("2026-12-07")).toBe(false);
    expect(isToolEventTime("2026-12-07T10:00:00.000+01:00")).toBe(false);
    expect(isToolEventTime("7 Dec 2026 10:00")).toBe(false);
  });

  test("the drafted handover serves no date, and the event time is the tool's", () => {
    const draft = draftHandover({
      document: documentOf(),
      phase: "PH-01",
      events: [EVENT],
    });
    expect(draft).toBeDefined();
    expect(isToolEventTime(EVENT.occurredAt)).toBe(true);
    expect(dateStrings(draft)).toEqual([]);
  });

  test("a served bundle and brief carry only tool times", () => {
    const document = documentOf();
    const bundle = buildContextBundle({
      document,
      role: "coder",
      state: "delivery",
      phase: "PH-01",
      flags: [],
      handover: ENTRY,
    });
    const brief = changeBriefProjection({
      document,
      state: "delivery",
      handover: { phase: ENTRY.phase, done: ENTRY.done, deviations: ENTRY.deviations },
    });
    for (const served of [bundle, brief, ENTRY]) {
      for (const value of dateStrings(served)) expect(isToolEventTime(value)).toBe(true);
    }
  });

  test("a handover entry carrying an agent-typed time is refused", () => {
    const parsed = parseHandoverEntryValue({ ...ENTRY, servedAt: "2026-12-07" });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.map((issue) => issue.field)).toContain("servedAt");
  });
});
