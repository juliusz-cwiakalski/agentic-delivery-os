/**
 * TC-17 (GH-436, AC-17) — an open finding fails the definition of done.
 *
 * The definition of done view reads the folded findings: a finding is settled
 * only when it is `closed`, `withdrawn` or `accepted`. Any other status is open
 * and the definition of done is not met.
 */
import { describe, expect, test } from "bun:test";
import { parseDocument } from "yaml";
import {
  createReviewCommandDefinition,
  type ReviewAppendRequest,
  type ReviewCommandRuntime,
} from "../../packages/cli/src/commands/review";
import type {
  CapsuleEvent,
  ContractDocument,
  ContractYamlPort,
} from "../../packages/core/src/contracts/index";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { definitionOfDoneOf } from "../../packages/core/src/domain/change-brief";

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

type Harness = { readonly runtime: ReviewCommandRuntime; readonly events: CapsuleEvent[] };

const harness = (): Harness => {
  const events: CapsuleEvent[] = [];
  let counter = 0;
  const runtime: ReviewCommandRuntime = {
    read: () => ({ ok: true, ref: "GH-999", document: documentOf() }),
    events: () => ({
      ok: true,
      events: [...events],
      folder: "/changes/2026-12/fixture",
      file: "/changes/2026-12/fixture/events.jsonl",
    }),
    append: (request: ReviewAppendRequest) => {
      counter += 1;
      events.push({
        schemaId: "delivery.capsule.event.v3",
        sequence: counter,
        eventKey: request.eventKey,
        workItemRef: request.changeRef,
        runId: "review-write",
        kind: request.kind,
        writer: request.writer,
        occurredAt: "2026-12-07T10:00:00.000Z",
        payload: request.payload,
      });
      return { ok: true, appended: true, sequence: counter, eventKey: request.eventKey };
    },
    snapshot: (folder) => ({ folder, bytes: undefined }),
    restore: () => undefined,
    commit: async () => ({ ok: true, sha: "abc123" }),
    nowIso: () => "2026-12-07T10:00:00.000Z",
    runId: "review-write",
  };
  return { runtime, events };
};

const run = async (
  h: Harness,
  argv: readonly string[],
  flags: Record<string, string> = {},
): Promise<Record<string, unknown>> => {
  const definition = createReviewCommandDefinition(h.runtime);
  return (await definition.handler({
    command: "review",
    flags,
    argv: [],
    positionals: [...argv],
    brand: { binaryName: "jaiship", workingName: "jaiship" } as never,
  })) as Record<string, unknown>;
};

const add = (h: Harness) =>
  run(h, ["finding", "add", "GH-999"], {
    "--category": "code",
    "--materiality": "material",
    "--raised-by": "reviewer",
    "--summary": "the fold drops a reopen",
    "--round": "1",
  });

describe("TC-17 an open finding fails the definition of done", () => {
  test("the pure view is met only when every finding is settled", () => {
    const raised = definitionOfDoneOf([
      { id: "RFIND-01", status: "raised" },
      { id: "RFIND-02", status: "accepted" },
    ]);
    expect(raised.met).toBe(false);
    expect(raised.openFindings).toEqual(["RFIND-01"]);
    const settled = definitionOfDoneOf([
      { id: "RFIND-01", status: "closed" },
      { id: "RFIND-02", status: "accepted" },
      { id: "RFIND-03", status: "withdrawn" },
    ]);
    expect(settled.met).toBe(true);
    expect(settled.openFindings).toEqual([]);
  });

  test("findings and obligation proofs are judged together (GH-438 AC-07)", () => {
    const proved = definitionOfDoneOf(
      [{ id: "RFIND-01", status: "closed" }],
      {
        obligations: [
          {
            id: "PROOF-01",
            criterion: "AC-01",
            requiredForMerge: true,
            status: "PASS",
            fresh: true,
            evidence: "ev-0123456789abcdef",
            evidenceAvailable: true,
            baseLeg: { attempted: true, status: "FAIL" },
          },
        ],
      },
    );
    expect(proved.met).toBe(true);
    expect(proved.criteriaProved).toBe(true);
    expect(proved.obligations?.[0]?.proven).toBe(true);

    const openFinding = definitionOfDoneOf(
      [{ id: "RFIND-01", status: "raised" }],
      {
        obligations: [
          {
            id: "PROOF-01",
            criterion: "AC-01",
            requiredForMerge: true,
            status: "PASS",
            fresh: true,
            evidence: "ev-0123456789abcdef",
            evidenceAvailable: true,
            baseLeg: { attempted: true, status: "FAIL" },
          },
        ],
      },
    );
    expect(openFinding.met).toBe(false);
    expect(openFinding.criteriaProved).toBe(true);
    expect(openFinding.openFindings).toEqual(["RFIND-01"]);
  });

  test("the review list reports an open finding and the definition of done is not met", async () => {
    const h = harness();
    await add(h);
    const listed = await run(h, ["finding", "list", "GH-999"]);
    expect(listed.error).toBeUndefined();
    const data = (listed.data ?? {}) as Record<string, unknown>;
    const done = data.definitionOfDone as Record<string, unknown>;
    expect(done.met).toBe(false);
    expect(done.openFindings).toEqual(["RFIND-01"]);
    const findings = data.findings as readonly Record<string, unknown>[];
    expect(findings[0]?.route).toBe("coder");
  });

  test("a verdict that closes the only finding meets the definition of done", async () => {
    const h = harness();
    await add(h);
    await run(h, ["finding", "resolve", "GH-999", "RFIND-01"], {
      "--by": "coder",
      "--step": "PH-01-S01",
    });
    await run(h, ["verdict", "GH-999"], {
      "--reader": "reviewer",
      "--round": "1",
      "--verdict": "pass",
    });
    const listed = await run(h, ["finding", "list", "GH-999"]);
    const done = ((listed.data ?? {}) as Record<string, unknown>).definitionOfDone as Record<
      string,
      unknown
    >;
    expect(done.met).toBe(true);
    expect(done.openFindings).toEqual([]);
  });

  test("an accepted finding is settled and meets the definition of done", async () => {
    const h = harness();
    await add(h);
    await run(h, ["finding", "accept", "GH-999", "RFIND-01"], {
      "--by": "ceo",
      "--reason": "bounded",
      "--expires": "2026-12-31",
    });
    const listed = await run(h, ["finding", "list", "GH-999"]);
    const done = ((listed.data ?? {}) as Record<string, unknown>).definitionOfDone as Record<
      string,
      unknown
    >;
    expect(done.met).toBe(true);
  });
});
