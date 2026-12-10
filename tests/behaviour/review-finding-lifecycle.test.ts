/**
 * TC-16 (GH-436, AC-16) — an illegal status transition appends nothing.
 *
 * The finding life cycle is closed: raised, resolved, closed, withdrawn and
 * accepted, with only the declared transitions. A transition outside it is
 * refused with `change.schema.invalid`, a wrong authority with
 * `change.role.forbidden`, and the event log does not move. The materiality
 * rules for a reader and a mechanical finding are enforced at the raise.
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
import { REVIEW_FINDING_STATUSES } from "../../packages/core/src/contracts/review";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { buildReviewVerdict } from "../../packages/core/src/domain/finding-lifecycle";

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

const add = (h: Harness, raisedBy = "reviewer", extra: Record<string, string> = {}) =>
  run(h, ["finding", "add", "GH-999"], {
    "--category": "code",
    "--materiality": "material",
    "--raised-by": raisedBy,
    "--summary": "the fold drops a reopen",
    "--round": "1",
    ...extra,
  });

describe("TC-16 an illegal status transition appends nothing", () => {
  test("the five statuses are the declared set", () => {
    expect([...REVIEW_FINDING_STATUSES]).toEqual([
      "raised",
      "resolved",
      "closed",
      "withdrawn",
      "accepted",
    ]);
  });

  test("the list's next command names the reviewer round after the latest reviewer verdict", async () => {
    const h = harness();
    // Only the pre-code reader has a verdict: the reviewer is still on round 1.
    await run(h, ["verdict", "GH-999"], {
      "--reader": "pre-code-reader",
      "--round": "1",
      "--verdict": "fail",
    });
    const first = await run(h, ["finding", "list", "GH-999"]);
    expect((first.data as Record<string, unknown>).nextCommand).toBe(
      "review verdict GH-999 --reader reviewer --round 1 --verdict pass",
    );
    // The reviewer's round 1 lands: the next command names round 2.
    await run(h, ["verdict", "GH-999"], {
      "--reader": "reviewer",
      "--round": "1",
      "--verdict": "fail",
    });
    const second = await run(h, ["finding", "list", "GH-999"]);
    expect((second.data as Record<string, unknown>).nextCommand).toBe(
      "review verdict GH-999 --reader reviewer --round 2 --verdict pass",
    );
  });

  test("a verdict's identity carries the reader, so two readers at one round never collide", () => {
    // DEC-18: the reviewer's round-1 fail must not replay the pre-code reader's
    // round-1 fail; the identity includes the reader beside the round and the
    // verdict.
    const preCodeReader = buildReviewVerdict({
      changeRef: "GH-999",
      reader: "pre-code-reader",
      round: 1,
      verdict: "fail",
    });
    const reviewer = buildReviewVerdict({
      changeRef: "GH-999",
      reader: "reviewer",
      round: 1,
      verdict: "fail",
    });
    expect(preCodeReader.ok).toBe(true);
    expect(reviewer.ok).toBe(true);
    if (!preCodeReader.ok || !reviewer.ok) return;
    expect(reviewer.request.eventKey).not.toBe(preCodeReader.request.eventKey);
    // A re-run with the same reader, round and verdict is an idempotent replay.
    const replay = buildReviewVerdict({
      changeRef: "GH-999",
      reader: "reviewer",
      round: 1,
      verdict: "fail",
    });
    expect(replay.ok && replay.request.eventKey).toBe(reviewer.request.eventKey);
  });

  test("a resolution then a withdrawal is refused", async () => {
    const h = harness();
    await add(h);
    await run(h, ["finding", "resolve", "GH-999", "RFIND-01"], {
      "--by": "coder",
      "--step": "PH-01-S01",
    });
    const before = h.events.length;
    const result = await run(h, ["finding", "withdraw", "GH-999", "RFIND-01"], {
      "--by": "reviewer",
    });
    expect((result.error as { code?: string } | undefined)?.code).toBe("change.schema.invalid");
    expect(h.events).toHaveLength(before);
  });

  test("a withdrawn finding cannot be resolved or accepted", async () => {
    const h = harness();
    await add(h);
    await run(h, ["finding", "withdraw", "GH-999", "RFIND-01"], { "--by": "reviewer" });
    const before = h.events.length;
    const resolved = await run(h, ["finding", "resolve", "GH-999", "RFIND-01"], {
      "--by": "coder",
      "--note": "fixed",
    });
    expect((resolved.error as { code?: string } | undefined)?.code).toBe("change.schema.invalid");
    const accepted = await run(h, ["finding", "accept", "GH-999", "RFIND-01"], {
      "--by": "pm",
      "--reason": "fine",
      "--expires": "2026-12-31",
    });
    expect((accepted.error as { code?: string } | undefined)?.code).toBe("change.schema.invalid");
    expect(h.events).toHaveLength(before);
  });

  test("only the raiser withdraws its finding", async () => {
    const h = harness();
    await add(h);
    const result = await run(h, ["finding", "withdraw", "GH-999", "RFIND-01"], {
      "--by": "coder",
    });
    expect((result.error as { code?: string } | undefined)?.code).toBe("change.role.forbidden");
    expect(h.events).toHaveLength(1);
  });

  test("a mechanical finding carries no materiality and an unknown finding is refused", async () => {
    const h = harness();
    const mechanical = await run(h, ["finding", "add", "GH-999"], {
      "--category": "format",
      "--raised-by": "lint",
      "--summary": "a blank line",
    });
    expect(mechanical.error).toBeUndefined();
    expect((mechanical.data as { finding?: { checkableBy?: string } }).finding?.checkableBy).toBe(
      "lint",
    );
    const withMateriality = await run(h, ["finding", "add", "GH-999"], {
      "--category": "format",
      "--raised-by": "lint",
      "--summary": "a blank line",
      "--materiality": "material",
    });
    expect((withMateriality.error as { code?: string } | undefined)?.code).toBe(
      "change.schema.invalid",
    );
    const missing = await run(h, ["finding", "resolve", "GH-999", "RFIND-99"], {
      "--by": "coder",
      "--note": "nothing",
    });
    expect((missing.error as { code?: string } | undefined)?.code).toBe("change.ref.unresolved");
  });

  test("a non-material security finding carries its reason", async () => {
    const h = harness();
    const refused = await run(h, ["finding", "add", "GH-999"], {
      "--category": "security",
      "--materiality": "useful",
      "--raised-by": "reviewer",
      "--summary": "a weak default",
      "--round": "1",
    });
    expect((refused.error as { code?: string } | undefined)?.code).toBe("change.schema.invalid");
    const accepted = await run(h, ["finding", "add", "GH-999"], {
      "--category": "security",
      "--materiality": "useful",
      "--raised-by": "reviewer",
      "--summary": "a weak default",
      "--round": "1",
      "--non-material-reason": "no path reaches it",
    });
    expect(accepted.error).toBeUndefined();
  });
});
