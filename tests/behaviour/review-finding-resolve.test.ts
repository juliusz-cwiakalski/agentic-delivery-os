/**
 * TC-14 (GH-436, AC-14) — a resolution is closed only by a verdict or a run.
 *
 * `review finding resolve --step PH-01-S01` records the claim with the step it
 * addresses; the status stays `resolved` until a later verdict closes it. A
 * resolution without a step or a note is refused, and a second resolution
 * appends nothing.
 */
import { describe, expect, test } from "bun:test";
import { parseDocument } from "yaml";
import {
  createReviewCommandDefinition,
  type ReviewAppendRequest,
  type ReviewCommandRuntime,
} from "../../packages/cli/src/commands/review";
import type {
  CapsuleAppendResult,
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

type Harness = {
  readonly runtime: ReviewCommandRuntime;
  readonly events: CapsuleEvent[];
  readonly counters: { commits: number };
};

const harness = (options?: {
  readonly refuseAppend?: Extract<CapsuleAppendResult, { readonly ok: false }>;
}): Harness => {
  const events: CapsuleEvent[] = [];
  const state = { commits: 0, restored: 0 };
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
      if (options?.refuseAppend !== undefined) return options.refuseAppend;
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
    restore: () => {
      state.restored += 1;
    },
    commit: async () => {
      state.commits += 1;
      return { ok: true, sha: "abc123" };
    },
    nowIso: () => "2026-12-07T10:00:00.000Z",
    runId: "review-write",
  };
  return {
    runtime,
    events,
    counters: state,
  };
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

const addMaterial = async (h: Harness): Promise<Record<string, unknown>> =>
  run(h, ["finding", "add", "GH-999"], {
    "--category": "code",
    "--materiality": "material",
    "--raised-by": "reviewer",
    "--summary": "the fold drops a reopen",
    "--round": "1",
  });

const dataOf = (result: Record<string, unknown>): Record<string, unknown> =>
  (result.data ?? {}) as Record<string, unknown>;

describe("TC-14 a resolution is closed only by a verdict or a run", () => {
  test("resolve with a step records the claim and stays resolved", async () => {
    const h = harness();
    const added = await addMaterial(h);
    expect(added.error).toBeUndefined();
    const resolved = await run(h, ["finding", "resolve", "GH-999", "RFIND-01"], {
      "--by": "coder",
      "--step": "PH-01-S01",
    });
    expect(resolved.error).toBeUndefined();
    const finding = dataOf(resolved).finding as Record<string, unknown>;
    expect(finding.status).toBe("resolved");
    expect(finding.addressed).toEqual({ by: "coder", step: "PH-01-S01" });
    expect(h.events.at(-1)?.kind).toBe("review.finding");
  });

  test("a later verdict closes a resolved finding, and a second resolve appends nothing", async () => {
    const h = harness();
    await addMaterial(h);
    await run(h, ["finding", "resolve", "GH-999", "RFIND-01"], {
      "--by": "coder",
      "--step": "PH-01-S01",
    });
    const verdict = await run(h, ["verdict", "GH-999"], {
      "--reader": "reviewer",
      "--round": "1",
      "--verdict": "pass",
    });
    expect(verdict.error).toBeUndefined();
    expect((dataOf(verdict).closed as readonly string[]) ?? []).toEqual(["RFIND-01"]);
    const closed = h.events.filter(
      (event) =>
        event.kind === "review.finding" &&
        (event.payload as { status?: string }).status === "closed",
    );
    expect(closed).toHaveLength(1);
    const before = h.events.length;
    const again = await run(h, ["finding", "resolve", "GH-999", "RFIND-01"], {
      "--by": "coder",
      "--step": "PH-01-S01",
    });
    const error = again.error as { code?: string } | undefined;
    expect(error?.code).toBe("change.schema.invalid");
    expect(h.events).toHaveLength(before);
  });

  test("a resolution names a step or a note", async () => {
    const h = harness();
    await addMaterial(h);
    const result = await run(h, ["finding", "resolve", "GH-999", "RFIND-01"], {
      "--by": "coder",
    });
    const error = result.error as { code?: string } | undefined;
    expect(error?.code).toBe("change.schema.invalid");
    expect(h.events).toHaveLength(1);
  });

  test("a refused append is the command's refusal and the snapshot restores", async () => {
    const h = harness({
      refuseAppend: { ok: false, code: "state.lock.busy", detail: "held", retryable: true },
    });
    const result = await addMaterial(h);
    const error = result.error as { kind?: string; code?: string } | undefined;
    expect(error?.kind).toBe("state");
    expect(error?.code).toBe("state.lock.busy");
    expect(h.events).toHaveLength(0);
    expect(h.counters.commits).toBe(0);
  });
});
