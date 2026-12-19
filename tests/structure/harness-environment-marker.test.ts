/**
 * TC-HDA-001 runtime half — the additive variable-only optional marker on the
 * harness environment contract, and the unchanged vocabulary.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { PRODUCTION_DEFAULTS } from "../../packages/core/src/config/defaults";
import { resolveHarnessSettings } from "../../packages/core/src/config/harness";
import {
  HARNESS_FAILURE_CODES,
  HARNESS_OUTCOMES,
  type HarnessEnvironmentCredential,
  type HarnessEnvironmentVariable,
} from "../../packages/core/src/contracts/index";
import { buildHarnessSpawnEnvironment } from "../../packages/core/src/domain/harness-spawn-env";

const ROOT = process.cwd();
const HARNESS_CONTRACT = "packages/core/src/contracts/harness.ts";

const source = (): string => readFileSync(join(ROOT, HARNESS_CONTRACT), "utf8");

const variableEntry = (optional?: boolean): HarnessEnvironmentVariable => ({
  kind: "variable",
  name: "SYNTHETIC_ENTRY",
  ...(optional === undefined ? {} : { optional }),
});

const credentialEntry: HarnessEnvironmentCredential = {
  kind: "credential",
  name: "SYNTHETIC_CREDENTIAL",
  reference: {
    referenceName: "synthetic-reference",
    sourceKey: { style: "literal", name: "SYNTHETIC_SOURCE_KEY" },
  },
};

const STATEMENT_ALLOWLIST = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.ImportDeclaration,
  ts.SyntaxKind.TypeAliasDeclaration,
  ts.SyntaxKind.InterfaceDeclaration,
  ts.SyntaxKind.ExportDeclaration,
  ts.SyntaxKind.VariableStatement,
]);

describe("TC-HDA-001 additive, variable-only optional marker", () => {
  test("a variable entry's runtime key set gains only `optional` when present", () => {
    expect(Object.keys(variableEntry(true)).sort()).toEqual(["kind", "name", "optional"]);
    expect(Object.keys(variableEntry(false)).sort()).toEqual(["kind", "name", "optional"]);
    expect(Object.keys(variableEntry()).sort()).toEqual(["kind", "name"]);
    expect(Object.keys(credentialEntry).sort()).toEqual(["kind", "name", "reference"]);
  });

  test("the contract tier stays data-only and runtime-neutral", () => {
    const text = source();
    expect(text.length).toBeGreaterThan(0);
    expect(text).not.toContain('from "node:');
    expect(text).not.toContain('from "bun:');
    const parsed = ts.createSourceFile(
      HARNESS_CONTRACT,
      text,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    );
    for (const statement of parsed.statements) {
      expect(STATEMENT_ALLOWLIST.has(statement.kind)).toBe(true);
    }
  });

  test("the marker adds no failure code or outcome vocabulary", () => {
    expect([...HARNESS_FAILURE_CODES]).toHaveLength(13);
    expect([...HARNESS_OUTCOMES]).toEqual([
      "completed",
      "premature-end",
      "failed",
      "refused",
      "timed-out",
    ]);
  });
});

describe("GH-422 record-only marker: additive-optional, variable-only, mutually exclusive", () => {
  const defaults = () =>
    JSON.parse(JSON.stringify(PRODUCTION_DEFAULTS.harness)) as Record<string, unknown>;

  const resolve = (environment: unknown) =>
    resolveHarnessSettings({ harness: { ...defaults(), environment } });

  test("an entry carrying both markers is config.value.invalid naming the field", () => {
    const result = resolve([
      { name: "PATH" },
      { name: "HOME" },
      { name: "DELIVERY_WORK_PATH" },
      { name: "OC_RECORD_ONLY", valueFrom: "record", optional: true },
    ]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("config.value.invalid");
    expect(String(result.error.key)).toContain("harness.environment");
  });

  test("each marker alone validates", () => {
    expect(
      resolve([
        { name: "PATH" },
        { name: "HOME" },
        { name: "DELIVERY_WORK_PATH" },
        { name: "OC_RECORD_ONLY", valueFrom: "record" },
      ]).ok,
    ).toBe(true);
    expect(
      resolve([
        { name: "PATH" },
        { name: "HOME" },
        { name: "DELIVERY_WORK_PATH" },
        { name: "OPTIONAL_ONLY", optional: true },
      ]).ok,
    ).toBe(true);
  });

  test("the marker is refused on a credential entry", () => {
    const result = resolve([
      { name: "PATH" },
      { name: "HOME" },
      { name: "DELIVERY_WORK_PATH" },
      { name: "TOKEN", credentialRef: "provider", valueFrom: "record" },
    ]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("config.value.invalid");
  });

  test("record-only is absent from the credential contract and stays on the variable", () => {
    const text = source();
    const variableBlock = text.slice(
      text.indexOf("export type HarnessEnvironmentVariable"),
      text.indexOf("export type HarnessEnvironmentCredential"),
    );
    const credentialBlock = text.slice(
      text.indexOf("export type HarnessEnvironmentCredential"),
      text.indexOf("export type HarnessEnvironmentEntry"),
    );
    expect(variableBlock).toContain('valueFrom?: "record"');
    expect(credentialBlock).not.toContain("valueFrom");
  });

  test("the shipped five-entry declaration keeps its name, order, optionality and credential entry", () => {
    expect(PRODUCTION_DEFAULTS.harness.environment).toEqual([
      { name: "PATH" },
      { name: "HOME" },
      { name: "TMPDIR", optional: true },
      { name: "DELIVERY_WORK_PATH" },
      { name: "GITHUB_TOKEN", credentialRef: "github-read" },
    ]);
  });

  test("a record-only entry absent from the record fails closed with the delivered code", () => {
    const built = buildHarnessSpawnEnvironment({
      descriptor: {
        kind: "opencode",
        workDirectory: "/lane",
        environment: [
          { kind: "variable", name: "PATH" },
          { kind: "variable", name: "HOME" },
          { kind: "variable", name: "DELIVERY_WORK_PATH" },
          { kind: "variable", name: "OC_MISSING_RECORD_ONLY", valueFrom: "record" },
        ],
      },
      parentEnvironment: {
        PATH: "/bin",
        HOME: "/home/probe",
        DELIVERY_WORK_PATH: "/lane",
        OC_MISSING_RECORD_ONLY: "hostile/model",
      },
      credentials: { resolve: () => ({ ok: false as const, source: "fixture" }) } as never,
      record: { DELIVERY_WORK_PATH: "/lane" },
    });
    expect(built.ok).toBe(false);
    if (built.ok) return;
    expect(built.error.code).toBe("harness.spawn.variable-missing");
    expect(built.error.field).toBe("OC_MISSING_RECORD_ONLY");
  });
});
