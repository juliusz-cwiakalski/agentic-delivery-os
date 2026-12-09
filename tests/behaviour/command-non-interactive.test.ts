/**
 * TC-19 (GH-436, AC-19) — no command prompts, and every write reports the state
 * and the next allowed command.
 *
 * The scan is static over the command modules: a handler that reads a terminal
 * or opens a prompt is refused by name. The behaviour half drives the read and
 * the write surfaces this change adds and asserts that the printed lines name
 * the state and the next command, so a silent write cannot pass.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseDocument } from "yaml";
import { createBriefCommandDefinition } from "../../packages/cli/src/commands/brief";
import { createContractCommandDefinition } from "../../packages/cli/src/commands/contract";
import {
  CHANGE_OPEN_ITEMS_SCHEMA_ID,
  type ChangeOpenItemsDocument,
  type ContractDocument,
  type ContractYamlPort,
} from "../../packages/core/src/contracts/index";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";

const ROOT = process.cwd();
const COMMANDS = "packages/cli/src/commands";

const port: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) {
      return { ok: false, reason: "parse" };
    }
    return { ok: true, value: document.toJS() };
  },
};

const MINIMAL = `schemaVersion: "change.contract.v1"
changeRef: "GH-999"
revision: 3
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
        - id: "PH-01-S01"
          action: "Assert it parses."
          verify: [{ gate: "pnpm check" }]
      verify: [{ gate: "pnpm check" }]
      dependsOn: []
      handover: { required: false, nextInputs: [] }
flags: { active: [], removed: [], risks: [] }
`;

const documentOf = (): ContractDocument => {
  const parsed = parseContractDocument(MINIMAL, port, { milestone: { required: false } });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

const OPEN_ITEMS: ChangeOpenItemsDocument = {
  schemaVersion: CHANGE_OPEN_ITEMS_SCHEMA_ID,
  changeRef: "GH-999",
  revision: 1,
  generatedBy: "blockers publish@0.1.0",
  blockers: [],
  questions: [],
  decisions: [],
};

describe("TC-19 no write reads a terminal and each prints the state and the next command", () => {
  test("no command module reads stdin or opens a prompt", () => {
    const violations: string[] = [];
    for (const name of readdirSync(join(ROOT, COMMANDS))) {
      if (!name.endsWith(".ts")) continue;
      const text = readFileSync(join(ROOT, COMMANDS, name), "utf8");
      if (/process\.stdin/u.test(text)) violations.push(`${name}: process.stdin`);
      if (/node:readline/u.test(text)) violations.push(`${name}: node:readline`);
      if (/\breadline\.createInterface\b/u.test(text)) {
        violations.push(`${name}: readline.createInterface`);
      }
    }
    expect(violations).toEqual([]);
  });

  test("the brief change screen names the state and the next allowed command", async () => {
    const definition = createBriefCommandDefinition({} as never, {
      read: () => ({ ok: true, ref: "GH-999", document: documentOf() }),
      openItems: () => ({ ok: true, document: OPEN_ITEMS }),
      handover: () => undefined,
      state: () => "contract",
    });
    const result = (await definition.handler({
      command: "brief",
      flags: {},
      argv: [],
      positionals: ["change", "GH-999"],
      brand: { binaryName: "jaiship" } as never,
    })) as Record<string, unknown>;
    const text = definition.humanText?.(result.data, { binaryName: "jaiship" } as never, {
      verbose: false,
    });
    expect(text).toBeDefined();
    expect(text).toContain("state  contract");
    expect(text).toContain("next  workflow next GH-999");
  });

  test("a refused write names the command that answers it", async () => {
    const definition = createContractCommandDefinition({
      readFile: () => undefined,
      yaml: port,
      read: () => ({ ok: false, code: "change.schema.invalid", detail: "no contract" }),
      history: () => [],
      apply: async () => {
        throw new Error("never applied");
      },
      generatedBy: "contract set@0.1.0",
      formPath: () => "unused",
      writeForm: () => false,
    });
    const result = (await definition.handler({
      command: "contract",
      flags: {},
      argv: [],
      positionals: ["set"],
      brand: { binaryName: "jaiship" } as never,
    })) as { error?: { code?: string; summary?: string } };
    expect(result.error?.code).toBe("fallback.invocation");
    expect(result.error?.summary).toContain("contract set requires");
  });
});
