/**
 * GH-604 AC-09 / PROOF-09 / TC-09 — content-based classification of state-store
 * test files (DEC-06). The scanner parses each tests/**\/*.test.ts with the
 * TypeScript AST and never inspects the filename prefix: a test is store-using
 * when it imports the state tier or state fixtures, uses one of the declared
 * raw layout helper identifiers, or calls node:fs / edge file APIs with a store
 * layout literal. The checked-in list has exactly one sorted entry per
 * store-using file, classified file-only on raw store operations or raw layout
 * helper use (precedence over contract), otherwise contract.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";

const ROOT = process.cwd();
const LIST_PATH = "tests/fixtures/state/store-test-classification.json";
const SELF_PATH = "tests/structure/store-test-classification.test.ts";
const SCHEMA_VERSION = "delivery.state.test-classification.v1";
const NEW_CONTRACT_TESTS = [
  "tests/behaviour/store-conformance.test.ts",
  "tests/structure/store-conformance-ci.test.ts",
] as const;

/** The 14 raw layout helper identifiers declared by DEC-06. */
const RAW_HELPERS: readonly string[] = [
  "ledgerPath",
  "ledgerText",
  "ledgerBytes",
  "ledgerDigest",
  "digestPaths",
  "shardDirectory",
  "archiveDirectory",
  "archiveSegments",
  "quarantineDirectory",
  "quarantineFiles",
  "quarantinePath",
  "ledgerIn",
  "groupLedgerPath",
  "tamperChecksumAt",
];

/** StateRuntimeEdge file APIs, plus node:fs readFile/writeFileSync shapes. */
const EDGE_METHODS: readonly string[] = [
  "exists",
  "readText",
  "readTail",
  "byteSize",
  "writeFile",
  "appendFile",
  "createExclusiveFile",
  "removeFile",
  "truncateFile",
  "ensureDirectory",
  "removeDirectory",
  "listDirectory",
  "writeTemporaryFile",
  "renameFile",
  "indexRead",
  "indexWrite",
  "indexAppend",
  "indexRemove",
  "readFile",
  "writeFileSync",
];

const LAYOUT_PATTERNS: readonly RegExp[] = [
  /ledger(?:\.[^/"'\s`]*)?\.jsonl/,
  /header(?:\.[^/"'\s`]*)?\.json/,
  /index(?:\.[^/"'\s`]*)?\.sqlite/,
  /split\.default\.json/,
  /fence(?:[.\-/]|$)/,
  /(?:^|\/)archive\//,
  /(?:^|\/)changes\//,
];

const RAW_OP =
  /(?:quarantine|salvage|tamperWithRecomputedChecksum|keyArtifact|ledgerLines|listStoreFiles|withinFence|tailBytesAfter|salvageTail|activeLedgerPath|activeLedgerBytes|documentsDirectory|changesDirectory|groupStoreDirectory)/i;

export type Classification = "contract" | "file-only";

export type ClassificationEntry = {
  readonly path: string;
  readonly class: Classification;
  readonly reason?: string;
};

export type ClassificationList = {
  readonly schemaVersion: string;
  readonly entries: readonly ClassificationEntry[];
};

export type SourceScan = {
  readonly storeUsing: boolean;
  readonly fileOnly: boolean;
  readonly reason?: string;
};

const helperSet = new Set(RAW_HELPERS);
const edgeMethodSet = new Set(EDGE_METHODS);

export const isLayoutLiteral = (literal: string): boolean =>
  !/doc\/(?:changes|archive)\//.test(literal) &&
  LAYOUT_PATTERNS.some((pattern) => pattern.test(literal));

/** Resolve a module specifier the way the state-using rule reads it. */
export const resolvesToStateTarget = (specifier: string, filePath: string): boolean => {
  if (specifier === "@delivery-os/core/state" || specifier.startsWith("@delivery-os/core/state/")) {
    return true;
  }
  if (specifier === "tests/fixtures/state" || specifier.startsWith("tests/fixtures/state/")) {
    return true;
  }
  if (!specifier.startsWith(".")) return false;
  const resolved = relative(ROOT, resolve(ROOT, dirname(filePath), specifier)).replace(/\\/gu, "/");
  return (
    resolved === "packages/core/src/state" ||
    resolved.startsWith("packages/core/src/state/") ||
    resolved === "tests/fixtures/state" ||
    resolved.startsWith("tests/fixtures/state/")
  );
};

const literalValues = (node: ts.Node): string[] => {
  const values: string[] = [];
  const visit = (current: ts.Node): void => {
    if (ts.isStringLiteral(current) || ts.isNoSubstitutionTemplateLiteral(current)) {
      values.push(current.text);
    } else if (ts.isTemplateExpression(current)) {
      let text = current.head.text;
      for (const span of current.templateSpans) text += "$" + "{}" + span.literal.text;
      values.push(text);
    }
    ts.forEachChild(current, visit);
  };
  visit(node);
  return values;
};

/** Content-based store-using scan of one test source (never looks at its name). */
export const scanSource = (source: string, filePath: string): SourceScan => {
  const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let storeUsing = false;
  const fileOnlyReasons = new Set<string>();
  const fsNames = new Set<string>();

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const specifier = node.moduleSpecifier.text;
      if (resolvesToStateTarget(specifier, filePath)) storeUsing = true;
      if (["node:fs", "fs", "node:fs/promises", "fs/promises"].includes(specifier)) {
        const clause = node.importClause;
        if (clause?.name !== undefined) fsNames.add(clause.name.text);
        if (clause?.namedBindings !== undefined && ts.isNamedImports(clause.namedBindings)) {
          for (const element of clause.namedBindings.elements) fsNames.add(element.name.text);
        }
        if (clause?.namedBindings !== undefined && ts.isNamespaceImport(clause.namedBindings)) {
          fsNames.add(clause.namedBindings.name.text);
        }
      }
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      if (resolvesToStateTarget(node.moduleSpecifier.text, filePath)) storeUsing = true;
    } else if (ts.isCallExpression(node)) {
      const dynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
      const requireCall = ts.isIdentifier(node.expression) && node.expression.text === "require";
      const argument = node.arguments[0];
      if (
        (dynamicImport || requireCall) &&
        argument !== undefined &&
        ts.isStringLiteral(argument) &&
        resolvesToStateTarget(argument.text, filePath)
      ) {
        storeUsing = true;
      }
    } else if (ts.isIdentifier(node) && helperSet.has(node.text)) {
      storeUsing = true;
      fileOnlyReasons.add(`uses raw layout helper ${node.text}`);
    } else if (ts.isIdentifier(node) && RAW_OP.test(node.text)) {
      fileOnlyReasons.add(`raw store operation ${node.text}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  const visitCalls = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const expression = node.expression;
      let fsOrEdge = false;
      let callee = "";
      if (ts.isIdentifier(expression) && fsNames.has(expression.text)) {
        fsOrEdge = true;
        callee = expression.text;
      } else if (
        ts.isPropertyAccessExpression(expression) &&
        ts.isIdentifier(expression.expression) &&
        fsNames.has(expression.expression.text)
      ) {
        fsOrEdge = true;
        callee = expression.name.text;
      } else if (
        ts.isPropertyAccessExpression(expression) &&
        edgeMethodSet.has(expression.name.text)
      ) {
        fsOrEdge = true;
        callee = expression.name.text;
      }
      if (
        fsOrEdge &&
        node.arguments.flatMap(literalValues).some((literal) => isLayoutLiteral(literal))
      ) {
        storeUsing = true;
        fileOnlyReasons.add(`raw store layout access via ${callee}`);
      }
    }
    ts.forEachChild(node, visitCalls);
  };
  visitCalls(sf);

  if (!storeUsing) return { storeUsing: false, fileOnly: false };
  const reasons = [...fileOnlyReasons].sort();
  if (reasons.length === 0) return { storeUsing: true, fileOnly: false };
  return { storeUsing: true, fileOnly: true, reason: reasons.join("; ") };
};

const listTestFiles = (dir = "tests", out: string[] = []): string[] => {
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const next = `${dir}/${entry.name}`;
    if (entry.isDirectory()) listTestFiles(next, out);
    else if (entry.name.endsWith(".test.ts")) out.push(next);
  }
  return out;
};

type ScannedFile = {
  readonly path: string;
  readonly scan: SourceScan;
};

const scanTree = (): ScannedFile[] =>
  listTestFiles()
    .filter((path) => path !== SELF_PATH)
    .sort()
    .map((path) => ({
      path,
      scan: scanSource(readFileSync(join(ROOT, path), "utf8"), path),
    }));

const countByDirectory = (paths: readonly string[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const path of paths) {
    const directory = path.split("/")[1] ?? "";
    counts[directory] = (counts[directory] ?? 0) + 1;
  }
  return counts;
};

const isStatePrefixed = (path: string): boolean => /\/state-[^/]*\.test\.ts$/u.test(path);

export const classificationViolations = (
  scanned: readonly ScannedFile[],
  listed: readonly ClassificationEntry[],
): string[] => {
  const violations: string[] = [];
  const storeUsingPaths = new Set(
    scanned.filter((entry) => entry.scan.storeUsing).map((entry) => entry.path),
  );
  const listedPaths = new Set<string>();
  let previous = "";
  for (const entry of listed) {
    if (listedPaths.has(entry.path)) {
      violations.push(`duplicate classification entry ${entry.path}`);
    }
    listedPaths.add(entry.path);
    if (entry.path <= previous) {
      violations.push(`classification entries not sorted at ${entry.path}`);
    }
    previous = entry.path;
    if (entry.class !== "contract" && entry.class !== "file-only") {
      violations.push(`invalid class for ${entry.path}`);
    }
    if (entry.class === "file-only" && (entry.reason === undefined || entry.reason.length === 0)) {
      violations.push(`file-only entry missing reason: ${entry.path}`);
    }
  }
  for (const path of storeUsingPaths) {
    if (!listedPaths.has(path)) violations.push(`unlisted store-using test file: ${path}`);
  }
  for (const entry of listed) {
    if (!storeUsingPaths.has(entry.path)) {
      violations.push(`stale or non-store listed entry: ${entry.path}`);
    }
  }
  return violations;
};

describe("GH-604 AC-09 content-based state test classification", () => {
  const scanned = scanTree();
  const storeUsing = scanned.filter((entry) => entry.scan.storeUsing);
  const storeUsingPaths = storeUsing.map((entry) => entry.path);
  const statePrefixedAll = scanned.filter((entry) => isStatePrefixed(entry.path));
  const statePrefixedUsing = storeUsingPaths.filter(isStatePrefixed);
  const nonPrefixed = storeUsingPaths.filter((path) => !isStatePrefixed(path));
  const list = JSON.parse(readFileSync(join(ROOT, LIST_PATH), "utf8")) as ClassificationList;

  test("completed-tree scan matches the measured store-using counts by directory", () => {
    expect(scanned.length).toBe(1992);
    expect(storeUsingPaths.length).toBe(405);
    expect(countByDirectory(storeUsingPaths)).toEqual({
      acceptance: 11,
      behaviour: 341,
      checks: 15,
      conformance: 9,
      golden: 6,
      structure: 23,
    });
    expect(statePrefixedAll.length).toBe(81);
    expect(statePrefixedUsing.length).toBe(71);
    expect(statePrefixedAll.length - statePrefixedUsing.length).toBe(10);
    expect(nonPrefixed.length).toBe(334);
  });

  test("base scan without the two new contract test files matches the measured base counts", () => {
    const baseScanned = scanned.filter(
      (entry) => !(NEW_CONTRACT_TESTS as readonly string[]).includes(entry.path),
    );
    const baseUsing = baseScanned
      .filter((entry) => entry.scan.storeUsing)
      .map((entry) => entry.path);
    expect(baseScanned.length).toBe(1990);
    expect(baseUsing.length).toBe(403);
    expect(countByDirectory(baseUsing)).toEqual({
      acceptance: 11,
      behaviour: 340,
      checks: 15,
      conformance: 9,
      golden: 6,
      structure: 22,
    });
    expect(baseUsing.filter(isStatePrefixed).length).toBe(71);
    expect(baseUsing.filter((path) => !isStatePrefixed(path)).length).toBe(332);
    expect(baseUsing.length + NEW_CONTRACT_TESTS.length).toBe(storeUsingPaths.length);
  });

  test("the checked-in list covers every store-using file in sorted order with valid classes and reasons", () => {
    expect(list.schemaVersion).toBe(SCHEMA_VERSION);
    expect(Array.isArray(list.entries)).toBe(true);
    expect(list.entries.length).toBe(405);
    expect(classificationViolations(scanned, list.entries)).toEqual([]);
    expect(new Set(list.entries.map((entry) => entry.path)).size).toBe(list.entries.length);
  });

  test("each entry's class matches the content classification and key files are pinned", () => {
    const byPath = new Map(list.entries.map((entry) => [entry.path, entry]));
    for (const entry of list.entries) {
      const source = readFileSync(join(ROOT, entry.path), "utf8");
      const scan = scanSource(source, entry.path);
      expect(scan.storeUsing, entry.path).toBe(true);
      expect(scan.fileOnly ? "file-only" : "contract", entry.path).toBe(entry.class);
      if (entry.class === "file-only") {
        expect(scan.reason, entry.path).toBe(entry.reason);
      }
    }
    for (const path of NEW_CONTRACT_TESTS) {
      expect(byPath.get(path)?.class, path).toBe("contract");
    }
    expect(byPath.get("tests/behaviour/state-conformance.test.ts")?.class).toBe("file-only");
    expect(byPath.get(SELF_PATH)).toBeUndefined();
    expect(scanSource(readFileSync(join(ROOT, SELF_PATH), "utf8"), SELF_PATH).storeUsing).toBe(
      false,
    );
  });

  test("negative controls prove the content rule, not the filename prefix", () => {
    const nonPrefixedStoreUsing = [
      'import { test } from "bun:test";',
      'import { openStore } from "../fixtures/state/harness";',
      'test("probe", () => { expect(openStore).toBeDefined(); });',
    ].join("\n");
    const flagged = scanSource(nonPrefixedStoreUsing, "tests/checks/content-probe.test.ts");
    expect(flagged.storeUsing).toBe(true);

    const statePrefixedPlain = [
      'import { expect, test } from "bun:test";',
      "const value = 1;",
      'test("plain state-prefixed probe", () => { expect(value).toBe(1); });',
    ].join("\n");
    const ignored = scanSource(statePrefixedPlain, "tests/behaviour/state-content-probe.test.ts");
    expect(ignored.storeUsing).toBe(false);
    expect(ignored.fileOnly).toBe(false);
  });

  test("unlisted store-using files and stale/non-store entries are refused", () => {
    const first = list.entries[0];
    expect(first).toBeDefined();
    if (first === undefined) return;
    const missingEntry = classificationViolations(
      scanned,
      list.entries.filter((entry) => entry.path !== first.path),
    );
    expect(missingEntry).toContain(`unlisted store-using test file: ${first.path}`);
    const staleEntry = classificationViolations(scanned, [
      ...list.entries,
      { path: "tests/checks/not-a-store-test.test.ts", class: "contract" },
    ]);
    expect(staleEntry).toContain(
      "stale or non-store listed entry: tests/checks/not-a-store-test.test.ts",
    );
    const nonStoreListed = classificationViolations(scanned, [
      ...list.entries,
      { path: SELF_PATH, class: "contract" },
    ]);
    expect(nonStoreListed).toContain(`stale or non-store listed entry: ${SELF_PATH}`);
    const negativeControlList = classificationViolations(scanned, [
      { path: "tests/checks/content-probe.test.ts", class: "contract" },
    ]);
    expect(negativeControlList).toContain(
      "stale or non-store listed entry: tests/checks/content-probe.test.ts",
    );
    expect(negativeControlList.length).toBeGreaterThan(1);
  });
});
