/**
 * Shared watchdog-contract scanners for the watchdog and supervision contract
 * suites. Kept out of the `*.test` module so importing a scanner does not
 * register the watchdog suite's tests in another worker.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { WATCHDOG_VERDICTS } from "../../packages/core/src/contracts/index";

const CONTRACT = "packages/core/src/contracts/watchdog.ts";
const RUNTIME_SPECIFIERS = ["node:", "bun:"];

export const parse = (label: string, text: string): ts.SourceFile =>
  ts.createSourceFile(label, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

const DATA_ONLY = new Set<number>([
  ts.SyntaxKind.TypeAliasDeclaration,
  ts.SyntaxKind.InterfaceDeclaration,
  ts.SyntaxKind.ImportDeclaration,
  ts.SyntaxKind.ExportDeclaration,
  ts.SyntaxKind.VariableStatement,
  ts.SyntaxKind.EndOfFileToken,
]);

const specifiersOf = (source: ts.SourceFile): string[] => {
  const specifiers: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require"))
    ) {
      const argument = node.arguments[0];
      if (argument !== undefined && ts.isStringLiteral(argument)) specifiers.push(argument.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return specifiers;
};

export const dataOnlyViolations = (text: string, label = CONTRACT): string[] => {
  const source = parse(label, text);
  const violations: string[] = [];
  for (const statement of source.statements) {
    if (!DATA_ONLY.has(statement.kind)) {
      violations.push(`${label}: executable statement ${ts.SyntaxKind[statement.kind]}`);
    }
  }
  for (const specifier of specifiersOf(source)) {
    if (RUNTIME_SPECIFIERS.some((prefix) => specifier.startsWith(prefix))) {
      violations.push(`${label}: runtime import ${specifier}`);
    }
  }
  return violations;
};

/** Exact set and order, no duplicate, no extra member. */
export const vocabularyViolations = (values: readonly string[]): string[] => {
  const expected = ["ok", "refused", "stalled", "progressing"];
  const violations: string[] = [];
  const unique = new Set(values);
  if (unique.size !== values.length) violations.push("vocabulary contains a duplicate member");
  if (values.length !== expected.length) {
    violations.push(`vocabulary length ${values.length} != ${expected.length}`);
  }
  for (const [index, value] of expected.entries()) {
    if (values[index] !== value) {
      violations.push(`vocabulary[${index}] ${String(values[index])} != ${value}`);
    }
  }
  for (const value of values) {
    if (!expected.includes(value)) violations.push(`vocabulary has extra member ${value}`);
  }
  return violations;
};

/** Exact declared signal keys, and no CPU field. */
export const signalShapeViolations = (keys: readonly string[]): string[] => {
  const expected = ["heartbeatAgeMs", "tokenDelta", "traffic"];
  const violations: string[] = [];
  if (keys.length !== expected.length) {
    violations.push(`signal keys length ${keys.length} != ${expected.length}`);
  }
  for (const [index, value] of expected.entries()) {
    if (keys[index] !== value)
      violations.push(`signal key[${index}] ${String(keys[index])} != ${value}`);
  }
  if (keys.some((key) => /cpu/i.test(key))) violations.push("signal keys declare a CPU field");
  return violations;
};

const listTypeScript = (directory: string): string[] => {
  const results: string[] = [];
  const walk = (path: string): void => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (entry.name === "dist" || entry.name === "node_modules") continue;
        walk(join(path, entry.name));
      } else if (entry.name.endsWith(".ts")) {
        results.push(path.endsWith("/") ? `${path}${entry.name}` : join(path, entry.name));
      }
    }
  };
  walk(directory);
  return results.sort();
};

/** No other package file redeclares the vocabulary or all four verdict values. */
export const singleVocabularyHomeFailures = (root: string): string[] => {
  const failures: string[] = [];
  const contract = join(root, CONTRACT);
  for (const file of listTypeScript(join(root, "packages"))) {
    const relative = file.slice(root.length + 1);
    if (file === contract) continue;
    const text = readFileSync(file, "utf8");
    if (/(?:const|let|var|type)\s+WATCHDOG_VERDICTS\b/.test(text)) {
      failures.push(`${relative}: redeclares WATCHDOG_VERDICTS`);
    }
    if (WATCHDOG_VERDICTS.every((verdict) => new RegExp(`"${verdict}"`).test(text))) {
      failures.push(`${relative}: redeclares the closed verdict list`);
    }
  }
  return failures;
};
