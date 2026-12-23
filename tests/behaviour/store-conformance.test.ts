/**
 * GH-604 implementation-parametrised store conformance suite (AC-01..AC-07,
 * DEC-02..DEC-05). Every named port and composed case runs once per registered
 * STORE_IMPLEMENTATIONS entry under the label '<implementation>: <case>'; the
 * fixture guard parses the live conformance sources and a planted ledger-write
 * negative control with the TypeScript AST.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { STORE_CONFORMANCE_CASES } from "../fixtures/state/store-conformance-cases";
import { PLANTED_LEDGER_WRITE_SOURCE } from "../fixtures/state/store-conformance-guard-fixture";
import {
  conformanceTestLabel,
  observableViolations,
  runStoreConformanceCase,
} from "../fixtures/state/store-conformance-harness";
import { STORE_IMPLEMENTATIONS } from "../fixtures/state/store-implementations";

const ROOT = process.cwd();

const LIVE_CONFORMANCE_SOURCES = [
  "tests/behaviour/store-conformance.test.ts",
  "tests/fixtures/state/store-implementations.ts",
  "tests/fixtures/state/store-conformance-harness.ts",
  "tests/fixtures/state/store-conformance-cases.ts",
  "tests/fixtures/state/store-conformance-guard-fixture.ts",
] as const;

const ALLOWED_FS_MUTATIONS = new Set(["mkdtempSync", "rmSync"]);
const DIRECT_WRITE_CALLS = new Set([
  "writeFileSync",
  "appendFileSync",
  "writeFile",
  "appendFile",
  "truncateSync",
  "truncateFile",
  "renameSync",
  "renameFile",
  "copyFileSync",
  "copyFile",
  "unlinkSync",
  "unlink",
  "createExclusiveFile",
  "removeFile",
  "writeTemporaryFile",
  "applyPermissions",
  "indexWrite",
  "indexAppend",
  "indexRemove",
]);

const opensForWrite = (args: readonly ts.Expression[]): boolean =>
  args.some((argument) => ts.isStringLiteral(argument) && /[wa+]/u.test(argument.text));

/**
 * Scan source with the TypeScript AST for direct fs or edge write calls.
 * Only `mkdtempSync` and `rmSync` are allowed mutations (fixture roots).
 */
export const directWriteViolations = (source: string, relative: string): string[] => {
  const sourceFile = ts.createSourceFile(
    relative,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const violations: string[] = [];
  const report = (node: ts.CallExpression, name: string): void => {
    const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
    violations.push(`${relative}:${String(line)}: ${name} direct write call`);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      if (ts.isIdentifier(node.expression)) {
        const name = node.expression.text;
        if (!ALLOWED_FS_MUTATIONS.has(name)) {
          if (DIRECT_WRITE_CALLS.has(name)) report(node, name);
          else if (name === "openSync" && opensForWrite(node.arguments)) report(node, name);
        }
      } else if (ts.isPropertyAccessExpression(node.expression)) {
        const name = node.expression.name.text;
        if (!ALLOWED_FS_MUTATIONS.has(name)) {
          if (DIRECT_WRITE_CALLS.has(name)) report(node, name);
          else if (name === "openSync" && opensForWrite(node.arguments)) report(node, name);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return violations;
};

describe("GH-604 store conformance fixture guard", () => {
  test("scans live conformance sources with the TypeScript AST and finds no direct write", () => {
    const violations = LIVE_CONFORMANCE_SOURCES.flatMap((relative) =>
      directWriteViolations(readFileSync(join(ROOT, relative), "utf8"), relative),
    );
    expect(violations).toEqual([]);
    const harness = readFileSync(
      join(ROOT, "tests/fixtures/state/store-conformance-harness.ts"),
      "utf8",
    );
    expect(harness).toContain("mkdtempSync");
    expect(harness).toContain("rmSync");
    expect(harness).toContain("acquireFence");
    expect(harness).toContain("releaseFence");
    expect(harness).toContain("appendBatch");
  });

  test("reports the planted ledger write negative control as a violation", () => {
    const violations = directWriteViolations(
      PLANTED_LEDGER_WRITE_SOURCE,
      "planted-ledger-write.ts",
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("planted-ledger-write.ts");
    expect(violations[0]).toContain("writeFileSync");
    expect(PLANTED_LEDGER_WRITE_SOURCE).toContain("ledger.default.jsonl");
  });

  test("allows mkdtempSync and rmSync only and flags an edge write method", () => {
    const allowed = [
      'import { mkdtempSync, rmSync } from "node:fs";',
      'const root = mkdtempSync("temp-root");',
      "rmSync(root, { recursive: true, force: true });",
    ].join("\n");
    expect(directWriteViolations(allowed, "allowed.ts")).toEqual([]);
    const edgeWrite = [
      "const edge = { writeFile: (path: string, text: string) => ({ path, text }) };",
      'edge.writeFile("ledger.default.jsonl", "record");',
    ].join("\n");
    expect(directWriteViolations(edgeWrite, "edge-write.ts")).toEqual([
      "edge-write.ts:2: writeFile direct write call",
    ]);
  });
});

describe("GH-604 store conformance registry", () => {
  test("STORE_IMPLEMENTATIONS has unique non-empty names and includes file-store", () => {
    expect(STORE_IMPLEMENTATIONS.length).toBeGreaterThan(0);
    const names = STORE_IMPLEMENTATIONS.map((implementation) => implementation.name);
    for (const name of names) expect(name.trim().length).toBeGreaterThan(0);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain("file-store");
    for (const implementation of STORE_IMPLEMENTATIONS) {
      expect(typeof implementation.create).toBe("function");
    }
  });

  test("named cases are non-empty with unique names and cover the required semantics", () => {
    expect(STORE_CONFORMANCE_CASES.length).toBeGreaterThan(0);
    const names = STORE_CONFORMANCE_CASES.map((definition) => definition.name);
    for (const name of names) expect(name.trim().length).toBeGreaterThan(0);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain("composed prefix order");
    expect(names).toContain("composed keyed last-store-wins");
    expect(names).toContain("composed empty-store probe");
    expect(names).toContain("composed populated shard probe");
    expect(names).toContain("composed malformed GH-20 header tolerant read");
    expect(names).toContain("composed evidence atSeq single versus composed");
    expect(names).toContain("composed unknown-kind group placement");
    expect(names).toContain("composed unknown-kind change-ref refusal");
  });

  test("label helper names both implementation and case", () => {
    for (const implementation of STORE_IMPLEMENTATIONS) {
      for (const definition of STORE_CONFORMANCE_CASES) {
        const label = conformanceTestLabel(implementation, definition.name);
        expect(label).toBe(`${implementation.name}: ${definition.name}`);
        expect(label).toContain(implementation.name);
        expect(label).toContain(definition.name);
      }
    }
  });
});

describe("GH-604 store conformance cases", () => {
  const expectedLabels = STORE_IMPLEMENTATIONS.flatMap((implementation) =>
    STORE_CONFORMANCE_CASES.map((definition) =>
      conformanceTestLabel(implementation, definition.name),
    ),
  );
  const executed = new Set<string>();

  afterAll(() => {
    expect([...executed].sort()).toEqual([...expectedLabels].sort());
  });

  for (const implementation of STORE_IMPLEMENTATIONS) {
    for (const definition of STORE_CONFORMANCE_CASES) {
      const label = conformanceTestLabel(implementation, definition.name);
      test(label, () => {
        executed.add(label);
        expect(label).toContain(implementation.name);
        expect(label).toContain(definition.name);
        const { observables, roots } = runStoreConformanceCase(implementation, definition);
        expect(observables.length).toBeGreaterThan(0);
        for (const observable of observables) {
          expect(
            observableViolations(observable, roots),
            `${label}: ${JSON.stringify(observable)}`,
          ).toEqual([]);
        }
      });
    }
  }
});
