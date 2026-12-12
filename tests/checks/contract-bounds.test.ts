/**
 * TC-NFR-005 — `contract show` and the machine outputs stay inside their
 * declared bounds (NFR-6, RSK-5).
 *
 * The reference tree is a contract of 30 phases: 30 criteria, 30 facts, 30
 * obligations, 30 cited tests, two paths and one step per phase, and the maximum
 * three notes. The human render is bounded at 200 lines and 32 768 UTF-8 bytes;
 * the machine envelope at 65 536 bytes; the preflight's human report at its own
 * declared bounds. A truncated report names its total and never changes a
 * verdict.
 */
import { describe, expect, test } from "bun:test";
import { parseContractYaml } from "@delivery-os/adapters/file";
import { type PreflightReport, parseContractDocument } from "@delivery-os/core";
import { CONTRACT_MAX_BYTES, type ContractYamlPort } from "@delivery-os/core/contracts";
import { createContractCommandDefinition } from "../../packages/cli/src/commands/contract";
import {
  CONTRACT_SHOW_MACHINE_MAX_BYTES,
  CONTRACT_SHOW_MAX_LINES,
  renderContractShowText,
} from "../../packages/cli/src/output/contract-text";
import {
  PREFLIGHT_MAX_HUMAN_BYTES,
  PREFLIGHT_MAX_HUMAN_LINES,
  renderPreflightText,
} from "../../packages/cli/src/output/preflight-text";

const CONTRACT_SHOW_MAX_BYTES = 32_768;
const MACHINE_MAX_BYTES = 65_536;
const PHASES = 30;

const pad = (value: number): string => String(value).padStart(2, "0");

/** The delivered parser, wired with the contract seam the write path composes. */
const yaml: ContractYamlPort = {
  parse: (text) => {
    const parsed = parseContractYaml(text, "repository-committed", "contract");
    return parsed.ok ? { ok: true, value: parsed.facts.values } : { ok: false, reason: "parse" };
  },
};

/** The reference tree: 30 phases, 30 criteria, 30 proofs and the maximum notes. */
const referenceContract = (): string => {
  const indices = Array.from({ length: PHASES }, (_, index) => index + 1);
  const noteText = "the note text that is repeated to make the note long enough".repeat(2);
  return [
    'schemaVersion: "change.contract.v1"',
    'changeRef: "GH-905"',
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "the stress change"',
    'kind: "feature"',
    "goal:",
    '  statement: "the stress change"',
    "  docs:",
    '    - "doc/spec/features/feature-stress.md"',
    "  scope:",
    '    in: ["the stress"]',
    "  nonGoals: []",
    "criteria:",
    ...indices.map(
      (index) =>
        `  - {id: "AC-${pad(index)}", type: "example", statement: "criterion ${String(index)} holds on the reference tree"}`,
    ),
    "facts:",
    ...indices.map(
      (index) =>
        `  - {id: "VFACT-${pad(index)}", statement: "the reference file ${String(index)} exists", check: {kind: "read", target: "doc/spec/features/probe-${pad(index)}.md#a", observed: "the anchor resolves"}}`,
    ),
    "decisions: {taken: [], openQuestions: []}",
    "proofs:",
    "  obligations:",
    ...indices.map(
      (index) =>
        `    - {id: "PROOF-${pad(index)}", criterion: "AC-${pad(index)}", establishes: "criterion ${String(index)} holds", observable: "the test result", predicate: "it exits zero", method: "test", notProven: "an unrun probe", test: "TC-${pad(index)}", expectedOnBase: "red", requiredForMerge: true}`,
    ),
    "  tests:",
    ...indices.map(
      (index) =>
        `    - {id: "TC-${pad(index)}", path: "tests/behaviour/probe-${pad(index)}.test.ts", case: "the probe passes"}`,
    ),
    "work:",
    "  phases:",
    ...indices.flatMap((index) => {
      const id = `PH-${pad(index)}`;
      return [
        `    - {id: "${id}", title: "deliver the probe number ${String(index)}", goal: "the probe lands",`,
        `       criteria: ["AC-${pad(index)}"],`,
        `       paths: ["packages/core/src/domain/probe-${pad(index)}.ts", {path: "doc/spec/features/probe-${pad(index)}.md", access: "read"}],`,
        '       dependsOn: [], verify: [{gate: "pnpm check"}],',
        `       steps: [{id: "${id}-S01", action: "write the probe", verify: [{argv: ["bun", "test", "tests/behaviour/probe-${pad(index)}.test.ts"], cwd: ".", origin: "author"}]}],`,
        "       handover: {required: false, nextInputs: []}}",
      ];
    }),
    "flags:",
    '  active: ["contract"]',
    "  removed: []",
    "  risks: []",
    "notes:",
    ...[1, 2, 3].map(
      (index) =>
        `  - {name: "note-${String(index)}", text: ${JSON.stringify(noteText)}, readBy: ["reviewer"]}`,
    ),
    "",
  ].join("\n");
};

/** One contract well above the configuration parser's 2,048-node budget. */
const largeContract = (criteria: number): string => {
  const indices = Array.from({ length: criteria }, (_, index) => index + 1);
  return [
    'schemaVersion: "change.contract.v1"',
    'changeRef: "GH-907"',
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "the large change"',
    'kind: "feature"',
    "goal:",
    '  statement: "the large change"',
    "  docs: none",
    "  scope:",
    '    in: ["the large change"]',
    "  nonGoals: []",
    "criteria:",
    ...indices.map(
      (index) =>
        `  - {id: "AC-${String(index).padStart(3, "0")}", type: "example", statement: "criterion ${String(index)} holds"}`,
    ),
    "facts: []",
    "decisions: {taken: [], openQuestions: []}",
    "proofs: {obligations: [], tests: []}",
    "work:",
    "  phases:",
    '    - {id: "PH-01", title: "Deliver the large change", goal: "the change lands",',
    '       criteria: ["AC-001"], paths: ["packages/core/src/index.ts"], dependsOn: [],',
    "       verify: [], steps: [], handover: {required: false, nextInputs: []}}",
    "flags: {active: [], removed: [], risks: []}",
    "",
  ].join("\n");
};

/** The `show` data object the command builds from the parsed reference tree. */
const showData = (): Record<string, unknown> => {
  const text = referenceContract();
  const parsed = parseContractDocument(text, yaml);
  if (!parsed.ok) throw new Error(`the fixture does not parse: ${JSON.stringify(parsed.failures)}`);
  const document = parsed.document;
  return {
    arm: "contract",
    ref: document.changeRef,
    file: `doc/changes/2026-12/2026-12-04--GH-905--stress/chg-GH-905-contract.yaml`,
    revision: document.revision,
    title: document.title,
    kind: document.kind,
    sections: {
      goal: document.goal,
      criteria: document.criteria,
      facts: document.facts,
      decisions: document.decisions,
      proofs: document.proofs,
      work: document.work,
      flags: document.flags,
    },
    notes: document.notes,
    nextCommand: "contract ids GH-905",
  };
};

/** A preflight report longer than its declared bound, with a `pass` verdict. */
const longPreflightReport = (): PreflightReport => {
  const misses = Array.from({ length: 260 }, (_, index) => ({
    finding: `RFIND-${pad(index + 1)}`,
    category: "fact" as const,
    code: "change.fact.path.missing",
    field: `facts[${String(index)}].check.target`,
    detail: "the cited path exists nowhere",
    section: "facts",
    subject: `doc/spec/features/probe-${pad(index + 1)}.md`,
    check: "citations" as const,
  }));
  return {
    changeRef: "GH-905",
    file: "doc/changes/2026-12/x/chg-GH-905-contract.yaml",
    verdict: "pass",
    checks: [
      {
        id: "citations",
        status: "pass",
        checked: 120,
        subject: "120 cited facts",
        misses: [],
      },
      { id: "versions", status: "pass", checked: 30, subject: "30 cited versions", misses: [] },
      { id: "commands", status: "pass", checked: 30, subject: "30 cited commands", misses: [] },
    ],
    misses,
    commands: [],
    commandCounts: { ran: 0, failed: 0, refused: 0 },
    literals: [],
    docProposals: ["doc/spec/features/feature-stress.md"],
    tree: { worktree: "/the/worktree" },
    counts: { checked: 180, misses: misses.length, byCategory: {} },
  };
};

/** Run the delivered `show` handler over one contract and return its data. */
const runShow = async (text: string, ref: string): Promise<Record<string, unknown>> => {
  const parsed = parseContractDocument(text, yaml);
  if (!parsed.ok) throw new Error(`the fixture does not parse: ${JSON.stringify(parsed.failures)}`);
  const runtime = {
    readFile: () => undefined,
    yaml,
    read: () => ({
      ok: true as const,
      ref,
      folder: `doc/changes/2026-12/2026-12-04--${ref}--stress`,
      file: `doc/changes/2026-12/2026-12-04--${ref}--stress/chg-${ref}-contract.yaml`,
      text,
      document: parsed.document,
    }),
    history: () => [],
    apply: async () => {
      throw new Error("show never writes");
    },
    generatedBy: "contract set@0.1.0",
    formPath: () => `${process.cwd()}/.ai/local/contracts/${ref}-form.yaml`,
    writeForm: () => true,
  };
  const definition = createContractCommandDefinition(runtime);
  const outcome = (await definition.handler({
    command: "contract",
    positionals: ["show", ref],
    flags: {},
    argv: ["contract", "show", ref],
    brand: { binaryName: "jaiship" },
  } as never)) as { data: Record<string, unknown> };
  return outcome.data;
};

const emittedEnvelope = (data: Record<string, unknown>): string =>
  JSON.stringify(
    {
      schemaVersion: "1.0.0",
      runId: "run-contract-bounds",
      exitCode: 0,
      timing: { totalMs: 1 },
      data,
    },
    null,
    2,
  );

describe("TC-NFR-005 contract show and the machine outputs stay inside their declared bounds", () => {
  test("contract show and the machine outputs stay inside their declared bounds", async () => {
    const human = renderContractShowText(showData()) ?? "";

    // 1. The human render stays inside its declared line and byte bounds.
    expect(CONTRACT_SHOW_MAX_LINES).toBe(200);
    expect(human.split("\n").length).toBeLessThanOrEqual(CONTRACT_SHOW_MAX_LINES);
    expect(new TextEncoder().encode(human).length).toBeLessThanOrEqual(CONTRACT_SHOW_MAX_BYTES);

    // 2. The machine envelope stays inside the declared byte bound, measured on
    //    the pretty-printed bytes the command actually emits.
    const boundedData = await runShow(referenceContract(), "GH-905");
    const machine = emittedEnvelope(boundedData);
    expect(new TextEncoder().encode(machine).length).toBeLessThanOrEqual(MACHINE_MAX_BYTES);

    // 3. The preflight's human report respects its own declared bounds.
    const report = longPreflightReport();
    const preflightText = renderPreflightText(report) ?? "";
    expect(PREFLIGHT_MAX_HUMAN_LINES).toBe(200);
    expect(PREFLIGHT_MAX_HUMAN_BYTES).toBe(32_768);
    expect(preflightText.split("\n").length).toBeLessThanOrEqual(PREFLIGHT_MAX_HUMAN_LINES + 1);
    expect(preflightText.trimEnd().split("\n").length).toBeLessThanOrEqual(
      PREFLIGHT_MAX_HUMAN_LINES,
    );
    expect(new TextEncoder().encode(preflightText).length).toBeLessThanOrEqual(
      PREFLIGHT_MAX_HUMAN_BYTES,
    );

    // 4. Truncation never changes a verdict or the header a reader needs.
    expect(preflightText).toContain("verdict=pass");
    expect(human.split("\n")[0]).toBe("contract GH-905 revision 1");

    // 5. An over-bound report is truncated at the boundary with a counted
    //    remainder, never silently dropped.
    expect(human).toContain(`truncated=true totalLines=`);
    const total = Number(/truncated=true totalLines=(\d+)/u.exec(human)?.[1] ?? "0");
    expect(total).toBeGreaterThan(CONTRACT_SHOW_MAX_LINES);
    expect(preflightText).toContain("truncated=true totalLines=");
  });
});

describe("TC-NFR-005b the machine render is bounded and names its truncation (F-24)", () => {
  test("an over-bound contract yields a bounded machine render with a truncation disclosure", async () => {
    // A contract whose full machine render exceeds 65,536 bytes.
    const criteriaIndices = Array.from({ length: 200 }, (_, index) => index + 1);
    const phaseIndices = Array.from({ length: 64 }, (_, index) => index + 1);
    const big = [
      'schemaVersion: "change.contract.v1"',
      'changeRef: "GH-906"',
      "revision: 1",
      'generatedBy: "contract set@0.1.0"',
      'title: "the large change"',
      'kind: "feature"',
      'changeType: "feat"',
      "deliveryRequest:",
      '  title: "feat(GH-906): the large change"',
      '  description: "The large change lands with one declared delivery request."',
      "squash:",
      '  commitTitle: "feat(GH-906): the large change"',
      '  commitMessage: "The large change lands with its declared squash message."',
      "goal:",
      '  statement: "the large change"',
      "  docs: none",
      "  scope:",
      '    in: ["the large change"]',
      "  nonGoals: []",
      "criteria:",
      ...criteriaIndices.map(
        (index) =>
          `  - {id: "AC-${pad(index)}", type: "example", statement: "criterion ${String(index)} holds on the reference tree and carries enough repeated words to make the machine render exceed its declared bound ${"the reference tree holds ".repeat(12)}"}`,
      ),
      "facts: []",
      "decisions: {taken: [], openQuestions: []}",
      "proofs: {obligations: [], tests: []}",
      "work:",
      "  phases:",
      ...phaseIndices.map(
        (index) =>
          `    - {id: "PH-${pad(index)}", title: "Deliver the probe number ${String(index)}", goal: "the probe lands", criteria: ["AC-01"], paths: ["packages/core/src/domain/probe-${pad(index)}.ts"], dependsOn: [], verify: [], steps: [], handover: {required: false, nextInputs: []}}`,
      ),
      "flags: {active: [], removed: [], risks: []}",
      "",
    ].join("\n");
    const parsed = parseContractDocument(big, yaml);
    if (!parsed.ok)
      throw new Error(`the large fixture does not parse: ${JSON.stringify(parsed.failures)}`);
    const runtime = {
      readFile: () => undefined,
      yaml,
      read: () => ({
        ok: true as const,
        ref: "GH-906",
        folder: "doc/changes/2026-12/2026-12-04--GH-906--large",
        file: "doc/changes/2026-12/2026-12-04--GH-906--large/chg-GH-906-contract.yaml",
        text: big,
        document: parsed.document,
      }),
      history: () => [],
      apply: async () => {
        throw new Error("show never writes");
      },
      generatedBy: "contract set@0.1.0",
      formPath: () => `${process.cwd()}/.ai/local/contracts/GH-906-form.yaml`,
      writeForm: () => true,
    };
    const definition = createContractCommandDefinition(runtime);
    const outcome = (await definition.handler({
      command: "contract",
      positionals: ["show", "GH-906"],
      flags: {},
      argv: ["contract", "show", "GH-906"],
      brand: { binaryName: "jaiship" },
    } as never)) as { data: Record<string, unknown> };
    const data = outcome.data;
    // The printed envelope is what the case measures (F-24).
    const printed = JSON.stringify(
      {
        schemaVersion: "1.0.0",
        runId: "run-contract-bounds",
        exitCode: 0,
        timing: { totalMs: 1 },
        data,
      },
      null,
      2,
    );
    expect(new TextEncoder().encode(printed).length).toBeLessThanOrEqual(
      CONTRACT_SHOW_MACHINE_MAX_BYTES,
    );
    expect(data.truncated).toMatchObject({ reason: "machine-output-bound", maxBytes: 65_536 });
    // The truncated arm is itself measured (RFIND-25): its own envelope is the
    // reported size and stays inside the bound, and the three delivery values
    // survive it.
    const totalBytes = Number((data.truncated as { totalBytes: number }).totalBytes);
    const innerEnvelope = new TextEncoder().encode(JSON.stringify({ data }, null, 2)).length;
    expect(totalBytes).toBeLessThanOrEqual(65_536);
    expect(totalBytes).toBeGreaterThanOrEqual(innerEnvelope);
    expect(data.changeType).toBe("feat");
    expect(data.deliveryRequest).toEqual({
      title: "feat(GH-906): the large change",
      description: "The large change lands with one declared delivery request.",
    });
    expect(data.squash).toEqual({
      commitTitle: "feat(GH-906): the large change",
      commitMessage: "The large change lands with its declared squash message.",
    });
  });
});

describe("TC-NFR-005c the contract parser is sized to its declared byte cap (U-1)", () => {
  test("a large contract above the configuration node budget parses through the production parser", () => {
    // 600 criteria carry about 2,400 parser visits; with the header, goal,
    // proofs and phase the document is above the configuration parser's
    // 2,048-node budget and well below the declared 256 KiB contract cap.
    const text = largeContract(600);
    expect(new TextEncoder().encode(text).length).toBeLessThan(CONTRACT_MAX_BYTES);
    const parsed = parseContractDocument(text, yaml);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.criteria).toHaveLength(600);
    expect(parsed.document.criteria[599]?.id).toBe("AC-600");
  });
});
