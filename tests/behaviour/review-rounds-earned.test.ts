/**
 * TC-12 (GH-437, AC-12) — a round is earned by a material finding, and the
 * reviewer requests the answer before a further round.
 *
 * The delivered rule is kept: a round after a non-material round is refused, a
 * material round is allowed up to the ceiling, and a recorded `--allow --reason`
 * raises the ceiling for one change. This phase makes the review answer name the
 * refusal and the reviewer's request — `review rounds allowed` — before a
 * further round.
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
import { reviewRoundsAllowed } from "../../packages/core/src/domain/review-rounds";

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

const dataOf = (result: Record<string, unknown>): Record<string, unknown> =>
  (result.data ?? {}) as Record<string, unknown>;

const add = (h: Harness, materiality: string) =>
  run(h, ["finding", "add", "GH-999"], {
    "--category": "code",
    "--materiality": materiality,
    "--raised-by": "reviewer",
    "--round": "1",
    "--summary": `a ${materiality} finding in round 1`,
  });

describe("TC-12 the earned round and the reviewer's request", () => {
  test("a round after a non-material round is refused, and the answer names why", async () => {
    const h = harness();
    await add(h, "useful");
    const result = await run(h, ["rounds", "allowed", "GH-999"], {
      "--reader": "pre-code-reader",
      "--round": "2",
    });
    expect(result.error).toBeUndefined();
    const data = dataOf(result);
    expect(data.allowed).toBe(false);
    expect(String(data.reason)).toContain("not earned");
    expect(data.materialFindings).toBe(0);
    expect(data.recorded).toBe(false);
  });

  test("a material round is allowed up to the ceiling, and past it is refused", async () => {
    const h = harness();
    await add(h, "material");
    const earned = await run(h, ["rounds", "allowed", "GH-999"], {
      "--reader": "pre-code-reader",
      "--round": "2",
    });
    const earnedData = dataOf(earned);
    expect(earnedData.allowed).toBe(true);
    expect(earnedData.materialFindings).toBe(1);
    expect(earnedData.ceiling).toBe(2);
    const past = await run(h, ["rounds", "allowed", "GH-999"], {
      "--reader": "pre-code-reader",
      "--round": "3",
    });
    const pastData = dataOf(past);
    expect(pastData.allowed).toBe(false);
    expect(String(pastData.reason)).toContain("past the ceiling");
  });

  test("the reviewer's request names the ask that answers a further round", async () => {
    const h = harness();
    const asked = await run(h, ["rounds", "allowed", "GH-999"], {
      "--reader": "reviewer",
      "--round": "2",
    });
    const data = dataOf(asked);
    expect(data.allowed).toBe(false);
    expect(data.request).toBe("review rounds allowed GH-999 --reader reviewer --round 2");
  });

  test("a recorded ceiling raise lands one round decision carrying the reason", async () => {
    const h = harness();
    const result = await run(h, ["rounds", "allowed", "GH-999"], {
      "--reader": "reviewer",
      "--round": "2",
      "--allow": "true",
      "--reason": "the PM raises the ceiling for this change",
    });
    expect(result.error).toBeUndefined();
    const data = dataOf(result);
    expect(data.allowed).toBe(true);
    expect(data.recorded).toBe(true);
    expect(data.commitSha).toBe("abc123");
    expect(data.request).toBe("review rounds allowed GH-999 --reader reviewer --round 2");
    expect(h.events).toHaveLength(1);
    const event = h.events[0] as CapsuleEvent;
    expect(event.kind).toBe("review.verdict");
    expect(JSON.stringify(event.payload)).toContain("the PM raises the ceiling for this change");
  });

  test("a raise without a reason is refused and lands nothing", async () => {
    const h = harness();
    const result = await run(h, ["rounds", "allowed", "GH-999"], {
      "--reader": "reviewer",
      "--round": "2",
      "--allow": "true",
    });
    expect((result.error as { code?: string } | undefined)?.code).toBeDefined();
    expect(h.events).toHaveLength(0);
  });

  test("the verdict answer names the earned decision and the request for the next round", async () => {
    const h = harness();
    await add(h, "material");
    const result = await run(h, ["verdict", "GH-999"], {
      "--reader": "reviewer",
      "--round": "1",
      "--verdict": "pass",
    });
    expect(result.error).toBeUndefined();
    const data = dataOf(result);
    expect(data.roundEarned).toBe(true);
    expect(String(data.roundReason)).toContain("round 1");
    expect(data.request).toBe("review rounds allowed GH-999 --reader reviewer --round 2");
  });
});

describe("TC-12 the large change's third round", () => {
  const findings = [{ materiality: "material", category: "code", round: 2 }];

  test("the third round needs the goal or a decision to have changed", () => {
    const refused = reviewRoundsAllowed({
      reader: "pre-code-reader",
      round: 3,
      findings,
      largeChange: true,
    });
    expect(refused.allowed).toBe(false);
    expect(refused.reason).toContain("third round");
    const allowed = reviewRoundsAllowed({
      reader: "pre-code-reader",
      round: 3,
      findings,
      largeChange: true,
      goalChanged: true,
    });
    expect(allowed.allowed).toBe(true);
    expect(allowed.ceiling).toBe(3);
  });

  test("a round is earned only by a material finding, whatever its category", () => {
    const notMaterial = reviewRoundsAllowed({
      reader: "pre-code-reader",
      round: 2,
      findings: [{ materiality: "useful", category: "security", round: 1 }],
      largeChange: false,
    });
    expect(notMaterial.allowed).toBe(false);
    const materialDesign = reviewRoundsAllowed({
      reader: "pre-code-reader",
      round: 2,
      findings: [{ materiality: "material", category: "design", round: 1 }],
      largeChange: false,
    });
    expect(materialDesign.allowed).toBe(true);
  });

  test("the answer carries the request for this round and the next, or none", () => {
    const named = reviewRoundsAllowed({
      reader: "reviewer",
      round: 2,
      findings: [],
      largeChange: false,
      changeRef: "GH-999",
    });
    expect(named.request).toBe("review rounds allowed GH-999 --reader reviewer --round 2");
    expect(named.nextRequest).toBe("review rounds allowed GH-999 --reader reviewer --round 3");
    const anonymous = reviewRoundsAllowed({
      reader: "reviewer",
      round: 2,
      findings: [],
      largeChange: false,
    });
    expect(anonymous.request).toBeUndefined();
    expect(anonymous.nextRequest).toBeUndefined();
  });
});
