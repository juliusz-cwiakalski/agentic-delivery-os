/**
 * TC-SHOW-003 — the render makes the compact form's defaults explicit and
 * changes no stored byte (AC-F8-3, DEC-11, F-1, DM-1).
 *
 * The stored contract is written in the compact form decision 43 defines: a bare
 * path means write with `edit: modify`, a step takes its phase's paths, and a
 * command is defined once and cited by name. The render states each default; the
 * stored bytes stay untouched and two runs are identical.
 */
import { describe, expect, test } from "bun:test";
import { parseConfigYaml } from "@delivery-os/adapters/file";
import { parseContractDocument } from "@delivery-os/core";
import type { ContractYamlPort } from "@delivery-os/core/contracts";
import type { ContractCommandRuntime } from "../../packages/cli/src/commands/contract";
import { createContractCommandDefinition } from "../../packages/cli/src/commands/contract";

const CHANGE_REF = "GH-904";
const FOLDER = "doc/changes/2026-12/2026-12-04--GH-904--probe";
const FILE = `${FOLDER}/chg-GH-904-contract.yaml`;
const BARE_PATH = "packages/core/src/domain/probe.ts";

/** The delivered parser, wired as the production composition wires it. */
const yaml: ContractYamlPort = {
  parse: (text) => {
    const parsed = parseConfigYaml(text, "repository-committed", "contract");
    return parsed.ok ? { ok: true, value: parsed.facts.values } : { ok: false, reason: "parse" };
  },
};

/**
 * The compact stored form: the bare path carries no access and no edit, the
 * one-step phase declares its paths once, and `bun test` is defined once in
 * `work.commands` and cited by the step.
 */
const COMPACT = [
  'schemaVersion: "change.contract.v1"',
  `changeRef: "${CHANGE_REF}"`,
  "revision: 1",
  'generatedBy: "contract set@0.1.0"',
  'title: "the compact change"',
  'kind: "feature"',
  "goal:",
  '  statement: "the compact change"',
  "  docs: none",
  "  scope:",
  '    in: ["the compact form"]',
  "  nonGoals: []",
  "criteria:",
  '  - {id: "AC-01", type: "example", statement: "the probe passes"}',
  "facts: []",
  "decisions: {taken: [], openQuestions: []}",
  "proofs:",
  "  obligations:",
  '    - {id: "PROOF-01", criterion: "AC-01", establishes: "the probe passes", observable: "the test result",',
  '       predicate: "it exits zero", method: "test", test: "tests/behaviour/probe.test.ts",',
  '       notProven: "an unrun probe", command: {cite: "bun test"},',
  '       expectedOnBase: "red", requiredForMerge: true}',
  "  tests: []",
  "work:",
  "  commands:",
  '    - {name: "bun test", spec: {argv: ["bun", "test", "tests/behaviour/probe.test.ts"], cwd: ".", origin: "author"}}',
  "  phases:",
  '    - {id: "PH-01", title: "deliver the compact form", goal: "the form lands",',
  '       criteria: ["AC-01"], paths: ["' + BARE_PATH + '"],',
  '       dependsOn: [], verify: [{cite: "bun test"}],',
  '       steps: [{id: "PH-01-S01", action: "write the probe", verify: [{cite: "bun test"}]}],',
  "       handover: {required: false, nextInputs: []}}",
  "flags: {active: [], removed: [], risks: []}",
  "",
].join("\n");

/** The command runtime over the one stored document; a write would be a failure. */
const createRuntime = (writes: { count: number }): ContractCommandRuntime => {
  const parsed = parseContractDocument(COMPACT, yaml);
  if (!parsed.ok) throw new Error(`the fixture does not parse: ${JSON.stringify(parsed.failures)}`);
  return {
    readFile: () => undefined,
    yaml,
    read: (ref) => ({
      ok: true,
      ref,
      folder: FOLDER,
      file: FILE,
      text: COMPACT,
      document: parsed.document,
    }),
    history: () => [],
    apply: async () => {
      writes.count += 1;
      throw new Error("contract show must never write");
    },
    generatedBy: "contract set@0.1.0",
    formPath: () => `${process.cwd()}/.ai/local/contracts/${CHANGE_REF}-form.yaml`,
    writeForm: () => {
      writes.count += 1;
      return true;
    },
  };
};

const render = async (): Promise<string> => {
  const writes = { count: 0 };
  const definition = createContractCommandDefinition(createRuntime(writes));
  const outcome = (await definition.handler({
    command: "contract",
    positionals: ["show", CHANGE_REF],
    flags: {},
    argv: ["contract", "show", CHANGE_REF],
    brand: { binaryName: "jaiship" },
  } as never)) as Record<string, unknown>;
  const shown = "data" in outcome ? (outcome.data as Record<string, unknown>) : outcome;
  const human = definition.humanText?.(shown) ?? "";
  expect(writes.count).toBe(0);
  return human;
};

describe("TC-SHOW-003 the render makes defaults explicit and changes no stored byte", () => {
  test("the render makes defaults explicit and changes no stored byte", async () => {
    const human = await render();

    // 1. A bare path shows its effective access and edit.
    expect(COMPACT).toContain(`paths: ["${BARE_PATH}"]`);
    expect(human).toContain(`path ${BARE_PATH} access: write edit: modify`);

    // 2. A one-step phase shows the step's inherited paths.
    expect(human).toContain(
      `paths: inherited from PH-01 — ${BARE_PATH} access: write edit: modify`,
    );

    // 3. A cited command's definition is shown once and the citation names it.
    const definitions = human.match(/command bun test:/gu) ?? [];
    expect(definitions).toHaveLength(1);
    expect(human).toContain("command bun test: argv=[bun, test, tests/behaviour/probe.test.ts]");
    expect(human).toContain("verify: cite bun test");
    expect(human).toContain("cite bun test");

    // 4. The stored bytes are unchanged by the render.
    expect(COMPACT).toContain(`paths: ["${BARE_PATH}"]`);
    expect(COMPACT).not.toContain("access: write");
    expect(COMPACT).not.toContain("access:");

    // 5. The render is stable across two runs.
    expect(await render()).toBe(human);
  });
});
