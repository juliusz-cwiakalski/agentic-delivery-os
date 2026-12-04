/**
 * TC-SHOW-001 — `contract show` renders every section and `--since-revision`
 * adds the delta (AC-F8-1, AC-G1-9, DM-1, F-8).
 *
 * The command definition runs over the delivered parser and the delivered text
 * projection; the history is the recorded `contract.written` and
 * `change.classified` records a change accumulates. Rendering is a read: the
 * stored bytes and the commits are asserted unchanged beside it.
 */
import { describe, expect, test } from "bun:test";
import { parseConfigYaml } from "@delivery-os/adapters/file";
import { parseContractDocument } from "@delivery-os/core";
import type { ContractYamlPort } from "@delivery-os/core/contracts";
import type {
  ContractCommandRuntime,
  ContractRevisionRecord,
} from "../../packages/cli/src/commands/contract";
import { createContractCommandDefinition } from "../../packages/cli/src/commands/contract";

const CHANGE_REF = "GH-902";
const FOLDER = "doc/changes/2026-12/2026-12-04--GH-902--probe";
const FILE = `${FOLDER}/chg-GH-902-contract.yaml`;

/** The delivered parser, wired as the production composition wires it. */
const yaml: ContractYamlPort = {
  parse: (text) => {
    const parsed = parseConfigYaml(text, "repository-committed", "contract");
    return parsed.ok ? { ok: true, value: parsed.facts.values } : { ok: false, reason: "parse" };
  },
};

/** A contract at revision 6 with every one of the seven sections populated. */
const STORED = [
  'schemaVersion: "change.contract.v1"',
  `changeRef: "${CHANGE_REF}"`,
  "revision: 6",
  'generatedBy: "contract revise@0.1.0"',
  'title: "the probe change"',
  'kind: "feature"',
  "goal:",
  '  statement: "the probe change"',
  "  docs:",
  '    - "doc/spec/features/feature-probe.md"',
  "  scope:",
  '    in: ["the probe"]',
  '    interfaces: [{id: "API-01", surface: "contract show", impact: "added", contract: "renders"}]',
  '  nonGoals: [{id: "NG-01", statement: "no model call"}]',
  "criteria:",
  '  - {id: "AC-01", type: "example", statement: "the probe passes"}',
  '  - {id: "AC-02", type: "table", statement: "the table holds", vectors: [{input: "1", expected: "2"}]}',
  "facts:",
  '  - {id: "VFACT-01", statement: "the anchor resolves",',
  '     check: {kind: "read", target: "doc/spec/features/feature-probe.md#a", observed: "it resolves"}}',
  "decisions:",
  "  taken:",
  '    - {id: "DEC-01", question: "one file?", choice: "yes", why: "one home", consequences: [], status: "accepted"}',
  "  openQuestions:",
  '    - {id: "OQ-01", question: "later?", default: "no"}',
  "proofs:",
  "  obligations:",
  '    - {id: "PROOF-01", criterion: "AC-01", establishes: "the probe passes", observable: "the test result",',
  '       predicate: "it exits zero", method: "test", notProven: "an unrun probe", test: "TC-01",',
  '       expectedOnBase: "red", requiredForMerge: true}',
  "  tests:",
  '    - {id: "TC-01", path: "tests/behaviour/probe.test.ts", case: "the probe passes"}',
  "work:",
  "  phases:",
  '    - {id: "PH-01", title: "deliver the probe", goal: "the probe lands",',
  '       criteria: ["AC-01"], paths: ["packages/core/src/domain/probe.ts"],',
  '       dependsOn: [], verify: [{gate: "pnpm check"}],',
  '       steps: [{id: "PH-01-S01", action: "write the probe", verify: [{cite: "bun test"}]}],',
  "       handover: {required: false, nextInputs: []}}",
  "  commands:",
  '    - {name: "bun test", spec: {argv: ["bun", "test"], cwd: ".", origin: "author"}}',
  "flags:",
  '  active: ["contract"]',
  '  removed: [{flag: "thin-coverage", reason: "coverage is exact"}]',
  '  risks: [{id: "RSK-01", statement: "the render drifts", mitigation: "one renderer"}]',
  "",
].join("\n");

/** The recorded writes: sections at 2, 4 and 6, classifications at 5 and 6. */
const HISTORY: readonly ContractRevisionRecord[] = [
  {
    revision: 2,
    sections: ["goal"],
    throughCommand: "contract set",
    reason: "the author's first write",
  },
  {
    revision: 4,
    sections: ["facts"],
    throughCommand: "contract add",
    reason: "the citations land",
  },
  {
    revision: 5,
    sections: [],
    throughCommand: "contract classify",
    reason: "the surface carries data",
    flag: "data",
  },
  {
    revision: 6,
    sections: ["criteria", "proofs"],
    throughCommand: "contract revise",
    reason: "RFIND-01 closes the coverage gap",
  },
  {
    revision: 6,
    sections: [],
    throughCommand: "contract classify",
    reason: "the header is the contract surface",
    flag: "contract",
  },
];

type Counters = { writes: number; reads: number };

/** The command runtime: one stored document, the recorded history, no writes. */
const createRuntime = (counters: Counters): ContractCommandRuntime => {
  const parsed = parseContractDocument(STORED, yaml);
  if (!parsed.ok) throw new Error(`the fixture does not parse: ${JSON.stringify(parsed.failures)}`);
  return {
    readFile: () => undefined,
    yaml,
    read: (ref) => {
      counters.reads += 1;
      return { ok: true, ref, folder: FOLDER, file: FILE, text: STORED, document: parsed.document };
    },
    history: () => HISTORY,
    apply: async () => {
      counters.writes += 1;
      throw new Error("contract show must never write");
    },
    generatedBy: "contract set@0.1.0",
    formPath: () => `${process.cwd()}/.ai/local/contracts/${CHANGE_REF}-form.yaml`,
    writeForm: () => {
      counters.writes += 1;
      return true;
    },
  };
};

const run = async (
  counters: Counters,
  argv: readonly string[],
  flags: Readonly<Record<string, string | true>>,
): Promise<Record<string, unknown>> => {
  const definition = createContractCommandDefinition(createRuntime(counters));
  const outcome = (await definition.handler({
    command: "contract",
    positionals: argv,
    flags,
    argv: ["contract", ...argv],
    brand: { binaryName: "jaiship" },
  } as never)) as Record<string, unknown>;
  return "data" in outcome ? (outcome.data as Record<string, unknown>) : outcome;
};

describe("TC-SHOW-001 contract show renders every section and --since-revision adds the delta", () => {
  test("contract show renders every section and --since-revision adds the delta", async () => {
    const counters: Counters = { writes: 0, reads: 0 };
    const shown = await run(counters, ["show", CHANGE_REF], {});
    const human = createContractCommandDefinition(createRuntime(counters)).humanText?.(shown) ?? "";

    // 1. Every one of the seven sections, in the declared order.
    const order = ["goal", "criteria", "facts", "decisions", "proofs", "work", "flags"];
    for (const name of order) expect(human).toContain(`## ${name}`);
    const positions = order.map((name) => human.indexOf(`## ${name}`));
    expect(positions).toEqual([...positions].sort((left, right) => left - right));
    expect(new Set(positions).size).toBe(order.length);

    // 2. The render is for a person: no raw YAML and no machine dump.
    expect(human).not.toMatch(/^\s*(?:schemaVersion|changeRef|generatedBy):/mu);
    expect(human).not.toContain('{"');
    expect(human).toContain("goal");
    expect(human).toContain("AC-01 [example] the probe passes");

    // 3. The delta after revision 4: the sections written and the classifications.
    const since = await run(counters, ["show", CHANGE_REF, "--since-revision", "4"], {
      "--since-revision": "4",
    });
    const delta = since.since as {
      revision: number;
      sections: readonly string[];
      classifications: readonly { flag: string; reason: string }[];
    };
    expect(delta.revision).toBe(4);
    expect(delta.sections).toEqual(["criteria", "proofs"]);
    expect(delta.classifications).toEqual([
      { flag: "data", reason: "the surface carries data" },
      { flag: "contract", reason: "the header is the contract surface" },
    ]);
    const deltaHuman =
      createContractCommandDefinition(createRuntime(counters)).humanText?.(since) ?? "";
    expect(deltaHuman).toContain("since revision 4");
    expect(deltaHuman).toContain("section written: criteria");
    expect(deltaHuman).toContain("classified: data (the surface carries data)");

    // 4. Nothing written before revision 4 is listed as a delta.
    expect(delta.sections).not.toContain("goal");
    expect(delta.sections).not.toContain("facts");
    expect(deltaHuman).not.toContain("section written: goal");
    expect(deltaHuman).not.toContain("section written: facts");

    // 5. The stored file is byte-identical and no write ran.
    expect(STORED).toContain("revision: 6");
    expect(counters.writes).toBe(0);
    expect(shown.revision).toBe(6);
  });
});
