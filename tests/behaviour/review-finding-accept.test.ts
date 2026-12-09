/**
 * TC-15 (GH-436, AC-15) — a material finding is accepted only by the CEO.
 *
 * An acceptance carries its authority, a reason and an expiry. The PM accepts a
 * useful or a cosmetic finding; a material one is accepted only by the CEO, and
 * a missing reason or expiry is refused with nothing appended.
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

const add = (h: Harness, materiality: string) =>
  run(h, ["finding", "add", "GH-999"], {
    "--category": "code",
    "--materiality": materiality,
    "--raised-by": "reviewer",
    "--summary": "the fold drops a reopen",
    "--round": "1",
  });

const dataOf = (result: Record<string, unknown>): Record<string, unknown> =>
  (result.data ?? {}) as Record<string, unknown>;

describe("TC-15 a material finding is accepted only by the CEO", () => {
  test("a material finding accepted by the PM is refused and nothing appended", async () => {
    const h = harness();
    await add(h, "material");
    const result = await run(h, ["finding", "accept", "GH-999", "RFIND-01"], {
      "--by": "pm",
      "--reason": "ship it",
      "--expires": "2026-12-31",
    });
    const error = result.error as { code?: string } | undefined;
    expect(error?.code).toBe("change.role.forbidden");
    expect(h.events).toHaveLength(1);
  });

  test("a material finding accepted by the CEO carries authority, reason and expiry", async () => {
    const h = harness();
    await add(h, "material");
    const result = await run(h, ["finding", "accept", "GH-999", "RFIND-01"], {
      "--by": "ceo",
      "--reason": "the risk is bounded",
      "--expires": "2026-12-31",
    });
    expect(result.error).toBeUndefined();
    const finding = dataOf(result).finding as Record<string, unknown>;
    expect(finding.status).toBe("accepted");
    expect(finding.acceptance).toEqual({
      by: "ceo",
      reason: "the risk is bounded",
      expires: "2026-12-31",
    });
  });

  test("a useful finding is accepted by the PM", async () => {
    const h = harness();
    await add(h, "useful");
    const result = await run(h, ["finding", "accept", "GH-999", "RFIND-01"], {
      "--by": "pm",
      "--reason": "quality only",
      "--expires": "2026-12-31",
    });
    expect(result.error).toBeUndefined();
    expect((dataOf(result).finding as Record<string, unknown>).status).toBe("accepted");
  });

  test("a missing reason or expiry is refused", async () => {
    const h = harness();
    await add(h, "useful");
    const noReason = await run(h, ["finding", "accept", "GH-999", "RFIND-01"], {
      "--by": "pm",
      "--expires": "2026-12-31",
    });
    expect((noReason.error as { code?: string } | undefined)?.code).toBe("change.schema.invalid");
    const noExpiry = await run(h, ["finding", "accept", "GH-999", "RFIND-01"], {
      "--by": "pm",
      "--reason": "quality only",
    });
    expect((noExpiry.error as { code?: string } | undefined)?.code).toBe("change.schema.invalid");
    expect(h.events).toHaveLength(1);
  });
});
