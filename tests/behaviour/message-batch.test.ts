/**
 * GH-521 TC-10 / AC-16 — the batch arms. `review finding add-batch` and
 * `contract add-batch` build one operations list, run the delivered
 * `state apply` transaction once, and land one message carrying every
 * identifier; a failing operation applies none.
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { parse } from "yaml";
import { join } from "node:path";
import { createContractCommandDefinition } from "../../packages/cli/src/commands/contract";
import { createReviewCommandDefinition } from "../../packages/cli/src/commands/review";
import {
  runStateApply,
  type StateApplyOperation,
  type StateApplyOutcome,
  type StateApplyRequest,
  type StateApplyRuntime,
} from "../../packages/core/src/domain/state-apply";
import type { ContractDocument } from "../../packages/core/src/contracts/index";

const textOf = (path: string): string => readFileSync(path, "utf8");

const REF = "GH-521";
const FOLDER = "/changes/2026-12/fixture";

const documentOf = (): ContractDocument =>
  ({
    schemaVersion: "delivery.contract.v1",
    changeRef: REF,
    revision: 1,
    generatedBy: "fixture",
    title: "Fixture",
    kind: "feature",
    goal: { statement: "fixture" },
    criteria: [],
    facts: [],
    decisions: { taken: [], openQuestions: [] },
    proofs: { obligations: [], tests: [] },
    work: { phases: [] },
    flags: { active: [], removed: [], risks: [] },
  }) as unknown as ContractDocument;

const runtimeOf = (collected: {
  appended: number;
  commits: { readonly subject: string; readonly body?: string }[];
}): StateApplyRuntime => ({
  parseYaml: () => ({ ok: true, value: { operations: [] } }),
  readEvents: () => ({ ok: true, events: [], folder: FOLDER, file: `${FOLDER}/events.jsonl` }),
  readContract: () => ({ ok: true, document: documentOf() }),
  contractBytes: () => "changeRef: GH-521\n",
  restoreContract: () => undefined,
  applyContract: async () => ({
    ok: true,
    file: `${FOLDER}/chg-GH-521-contract.yaml`,
    document: documentOf(),
    allocations: [{ prefix: "AC", id: "AC-02" }],
  }),
  append: () => {
    collected.appended += 1;
    return { ok: true, appended: true };
  },
  snapshot: () => ({ folder: FOLDER, bytes: undefined }),
  restore: () => undefined,
  commit: async (request) => {
    collected.commits.push({ subject: request.subject, body: request.body });
    return { ok: true, sha: `sha-${String(collected.commits.length)}` };
  },
  generatedBy: "state apply@0.1.0",
});

const findingOperation = (summary: string): StateApplyOperation => ({
  command: "review finding add",
  role: "reviewer",
  fields: { category: "code", materiality: "useful", summary, raisedBy: "reviewer", round: 2 },
});

describe("TC-10 the batch arms land one commit", () => {
  test("a finding round lands one review.findings.raised message carrying every id", async () => {
    const collected = { appended: 0, commits: [] as { subject: string; body?: string }[] };
    const outcome = await runStateApply(runtimeOf(collected), {
      changeRef: REF,
      text: "",
      operations: ["one", "two", "three"].map(findingOperation),
      messageKind: "review.findings.raised",
    });
    expect(outcome.ok, JSON.stringify(outcome)).toBe(true);
    expect(collected.appended).toBe(3);
    expect(collected.commits).toHaveLength(1);
    const commit = collected.commits[0];
    expect(commit?.subject).toBe("feat(review): raise review findings");
    for (const id of ["RFIND-01", "RFIND-02", "RFIND-03"]) {
      expect(commit?.body).toContain(`- ${id}`);
    }
    expect(commit?.body).toContain(`Refs: ${REF}`);
    expect(commit?.body).toContain("Review-Round: 2");
  });

  test("a contract authoring pass lands one contract.written message carrying every id", async () => {
    const collected = { appended: 0, commits: [] as { subject: string; body?: string }[] };
    const outcome = await runStateApply(runtimeOf(collected), {
      changeRef: REF,
      text: "",
      operations: [
        {
          command: "contract add",
          role: "contract-author",
          fields: { section: "criteria", item: { type: "example", statement: "the second" } },
        },
      ],
      messageKind: "contract.written",
    });
    expect(outcome.ok, JSON.stringify(outcome)).toBe(true);
    expect(collected.commits).toHaveLength(1);
    const commit = collected.commits[0];
    expect(commit?.subject).toBe("feat(contract): contract add");
    expect(commit?.body).toContain("- AC-02");
    expect(commit?.body).toContain(`Refs: ${REF}`);
  });

  test("a failing operation lands no commit", async () => {
    const collected = { appended: 0, commits: [] as { subject: string; body?: string }[] };
    const outcome = await runStateApply(runtimeOf(collected), {
      changeRef: REF,
      text: "",
      operations: [
        {
          command: "review finding add",
          role: "reviewer",
          fields: { category: "code", summary: "ok", raisedBy: "reviewer" },
        },
        { command: "review finding add", role: "reviewer", fields: { summary: "no category" } },
      ],
      messageKind: "review.findings.raised",
    });
    expect(outcome.ok).toBe(false);
    expect(collected.commits).toHaveLength(0);
    expect(collected.appended).toBe(0);
  });
});

describe("AC-16 the declared flags reach one transaction", () => {
  test("review finding add-batch builds every finding operation and one message kind", async () => {
    const root = mkdtempSync(join(process.cwd(), "tmp/tmpdir", "batch-review-"));
    try {
      const file = join(root, "findings.yaml");
      writeFileSync(
        file,
        'findings:\n  - {category: code, summary: "one"}\n  - {category: code, summary: "two"}\n',
        "utf8",
      );
      let requested: StateApplyRequest | undefined;
      const definition = createReviewCommandDefinition({
        read: () => ({ ok: false, code: "change.ref.unresolved", detail: "unused" }),
        events: () => ({ ok: false, code: "change.ref.unresolved", detail: "unused" }),
        append: () => ({ ok: false, code: "unused", detail: "unused" }),
        commit: async () => ({ ok: true, sha: "unused" }),
        nowIso: () => "2026-12-14T00:00:00Z",
        runId: "test",
        readTextFile: (path) => (path === file ? textOf(path) : undefined),
        parseYaml: (text) => ({ ok: true, value: parse(text) }),
        applyBatch: async (request) => {
          requested = request;
          return {
            ok: true,
            report: {
              changeRef: REF,
              operations: 2,
              events: 2,
              commitSha: "sha-1",
              allocations: [],
            },
          } satisfies StateApplyOutcome;
        },
      });
      const result = (await definition.handler?.({
        command: "review",
        positionals: ["finding", "add-batch", REF],
        flags: { "--round": "2", "--reader": "reviewer", "--from-file": file },
        argv: [],
        brand: { binaryName: "jaiship" },
      } as never)) as { data?: Record<string, unknown>; error?: unknown };
      expect(result.error).toBeUndefined();
      expect(requested?.operations).toHaveLength(2);
      expect(requested?.messageKind).toBe("review.findings.raised");
      expect(
        requested?.operations?.every((operation) => operation.command === "review finding add"),
      ).toBe(true);
      expect(result.data?.commitSha).toBe("sha-1");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("contract add-batch builds every write operation and one message kind", async () => {
    const root = mkdtempSync(join(process.cwd(), "tmp/tmpdir", "batch-contract-"));
    try {
      const file = join(root, "writes.yaml");
      writeFileSync(file, "writes: [{section: criteria, item: {statement: one}}]\n", "utf8");
      let requested: StateApplyRequest | undefined;
      const definition = createContractCommandDefinition({
        readFile: () => undefined,
        yaml: { parse: () => ({ ok: false }) },
        read: () => ({ ok: false, code: "change.ref.unresolved", detail: "unused" }),
        history: () => [],
        apply: async () => ({ ok: false, code: "unused", detail: "unused", nextCommand: "" }),
        generatedBy: "contract set@0.1.0",
        formPath: (ref) => `${ref}-form.yaml`,
        writeForm: () => false,
        readTextFile: (path) => (path === file ? textOf(path) : undefined),
        parseYaml: (text) => ({ ok: true, value: parse(text) }),
        applyBatch: async (request) => {
          requested = request;
          return {
            ok: true,
            report: {
              changeRef: REF,
              operations: 1,
              events: 1,
              commitSha: "sha-2",
              allocations: [],
            },
          } satisfies StateApplyOutcome;
        },
      });
      const result = (await definition.handler?.({
        command: "contract",
        positionals: ["add-batch", REF],
        flags: { "--role": "contract-author", "--from-file": file },
        argv: [],
        brand: { binaryName: "jaiship" },
      } as never)) as { data?: Record<string, unknown>; error?: unknown };
      expect(result.error).toBeUndefined();
      expect(requested?.operations).toHaveLength(1);
      expect(requested?.messageKind).toBe("contract.written");
      expect(requested?.operations?.[0]?.command).toBe("contract add");
      const data =
        "data" in result
          ? (result.data as Record<string, unknown>)
          : (result as Record<string, unknown>);
      expect(data.commitSha).toBe("sha-2");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
