/**
 * TC-WDAY-033 — the additive peak-window day contract (GH-382, DM-1..DM-5).
 *
 * Arms 1 and 5a land with the contract declaration: both window shapes carry
 * an optional `days` member over the closed `mon`..`sun` vocabulary, and that
 * vocabulary is declared once as one exported tuple with no second literal
 * list under `packages/core/src`. The catalog, allowlist and export arms land
 * with the phases that complete them; every assertion here reads the live
 * source through the TypeScript AST, as the delivered
 * `provider-peak-rules-schema` suite does.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const ROOT = process.cwd();
const PROVIDER_CONTRACT = "packages/core/src/contracts/provider.ts";
const PROFILE_CONTRACT = "packages/core/src/contracts/provider-profile.ts";

const source = (relative: string): ts.SourceFile =>
  ts.createSourceFile(
    relative,
    readFileSync(join(ROOT, relative), "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );

const typeAlias = (file: string, name: string): ts.TypeAliasDeclaration => {
  let found: ts.TypeAliasDeclaration | undefined;
  source(file).forEachChild((node) => {
    if (ts.isTypeAliasDeclaration(node) && node.name.text === name) found = node;
  });
  if (found === undefined) throw new Error(`${file} has no type alias ${name}`);
  return found;
};

const memberNames = (alias: ts.TypeAliasDeclaration): string[] => {
  if (!ts.isTypeLiteralNode(alias.type))
    throw new Error(`${alias.name.text} is not a type literal`);
  return alias.type.members.map((member) => {
    if (!ts.isPropertySignature(member) || member.name === undefined) {
      throw new Error(`${alias.name.text} has a non-property member`);
    }
    return member.name.getText();
  });
};

const member = (alias: ts.TypeAliasDeclaration, name: string): ts.PropertySignature => {
  if (!ts.isTypeLiteralNode(alias.type)) throw new Error("not a type literal");
  for (const entry of alias.type.members) {
    if (ts.isPropertySignature(entry) && entry.name?.getText() === name) return entry;
  }
  throw new Error(`${alias.name.text} has no member ${name}`);
};

const stringTuple = (file: string, name: string): string[] => {
  let values: string[] | undefined;
  source(file).forEachChild((node) => {
    if (!ts.isVariableStatement(node)) return;
    for (const declaration of node.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || declaration.name.text !== name) continue;
      if (declaration.initializer === undefined) return;
      const initializer = declaration.initializer;
      const array =
        ts.isAsExpression(initializer) || ts.isSatisfiesExpression(initializer)
          ? initializer.expression
          : initializer;
      if (!ts.isArrayLiteralExpression(array)) return;
      values = array.elements.map((element) =>
        ts.isStringLiteralLike(element) ? element.text : element.getText(),
      );
    }
  });
  if (values === undefined) throw new Error(`${file} has no exported tuple ${name}`);
  return values;
};

const walk = (relative: string): string[] => {
  const out: string[] = [];
  for (const entry of readdirSync(join(ROOT, relative), { withFileTypes: true })) {
    const child = `${relative}/${entry.name}`;
    if (entry.isDirectory()) out.push(...walk(child));
    else if (entry.name.endsWith(".ts")) out.push(child);
  }
  return out;
};

describe("TC-WDAY-033 arm 1 both window shapes carry an optional days member", () => {
  test("ProviderPeakWindow has exactly the delivered four fields plus optional days", () => {
    const alias = typeAlias(PROVIDER_CONTRACT, "ProviderPeakWindow");
    expect(memberNames(alias)).toEqual([
      "timezone",
      "startSecondsOfDay",
      "endSecondsOfDay",
      "bufferSeconds",
      "days",
    ]);
    const days = member(alias, "days");
    expect(days.questionToken).toBeDefined();
  });

  test("ProviderProfilePeakWindow gains only optional days on its six delivered fields", () => {
    const alias = typeAlias(PROFILE_CONTRACT, "ProviderProfilePeakWindow");
    expect(memberNames(alias)).toEqual([
      "timezone",
      "startSecondsOfDay",
      "endSecondsOfDay",
      "multiplier",
      "bufferBeforeSeconds",
      "bufferAfterSeconds",
      "days",
    ]);
    expect(member(alias, "days").questionToken).toBeDefined();
  });

  test("the days member is typed over the closed token union", () => {
    const days = member(typeAlias(PROVIDER_CONTRACT, "ProviderPeakWindow"), "days");
    expect(days.type?.getText()).toContain("PROVIDER_PEAK_DAYS");
    const profileDays = member(typeAlias(PROFILE_CONTRACT, "ProviderProfilePeakWindow"), "days");
    expect(profileDays.type?.getText()).toContain("PROVIDER_PEAK_DAYS");
  });
});

describe("TC-WDAY-033 arm 5a the vocabulary is one exported mon..sun tuple", () => {
  test("PROVIDER_PEAK_DAYS is exactly the seven canonical tokens", () => {
    expect(stringTuple(PROVIDER_CONTRACT, "PROVIDER_PEAK_DAYS")).toEqual([
      "mon",
      "tue",
      "wed",
      "thu",
      "fri",
      "sat",
      "sun",
    ]);
  });

  test("no second literal list of the seven tokens exists under packages/core/src", () => {
    const pattern =
      /\[\s*["']mon["']\s*,\s*["']tue["']\s*,\s*["']wed["']\s*,\s*["']thu["']\s*,\s*["']fri["']\s*,\s*["']sat["']\s*,\s*["']sun["']\s*,?\s*\]/u;
    const offenders = walk("packages/core/src")
      .filter((file) => file !== PROVIDER_CONTRACT)
      .filter((file) => pattern.test(readFileSync(join(ROOT, file), "utf8")));
    expect(offenders).toEqual([]);
  });
});
