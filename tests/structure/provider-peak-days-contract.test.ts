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
import { PRODUCTION_CATALOG } from "../../packages/core/src/config/catalog";
import {
  ANNOUNCEMENT_EVIDENCE_FIELDS,
  PARK_EVIDENCE_FIELDS,
  PROVIDER_EVIDENCE_MAX_BYTES,
  PROVIDER_EVIDENCE_MAX_FIELDS,
} from "../../packages/core/src/contracts/provider";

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

/* --------------------------- arms 4 and 5b --------------------------- */

type CatalogNode = {
  readonly fields?: Record<string, CatalogNode>;
  readonly value?: CatalogNode;
  readonly items?: CatalogNode;
  readonly type?: string;
  readonly default?: unknown;
  readonly required?: boolean;
};

const at = (root: CatalogNode, path: readonly string[]): CatalogNode => {
  let node: CatalogNode | undefined = root;
  for (const step of path) {
    if (node === undefined) break;
    node =
      node.fields?.[step] ??
      (step === "[]" ? node.items : undefined) ??
      (step === "value" ? node.value : undefined);
  }
  if (node === undefined) throw new Error(`catalog path ${path.join(".")} is missing`);
  return node;
};

const catalogRoot = (): CatalogNode =>
  (PRODUCTION_CATALOG as unknown as { readonly provider: CatalogNode }).provider;

const generatedSchema = (): Record<string, unknown> =>
  JSON.parse(
    readFileSync(join(ROOT, "packages/core/dist/config/config.schema.json"), "utf8"),
  ) as Record<string, unknown>;

const collectDaysSchemas = (
  value: unknown,
  out: Record<string, unknown>[] = [],
): Record<string, unknown>[] => {
  if (Array.isArray(value)) {
    for (const child of value) collectDaysSchemas(child, out);
  } else if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const properties = record.properties;
    if (properties !== null && typeof properties === "object") {
      const days = (properties as Record<string, unknown>).days;
      if (days !== null && typeof days === "object") out.push(days as Record<string, unknown>);
    }
    for (const child of Object.values(record)) collectDaysSchemas(child, out);
  }
  return out;
};

describe("TC-WDAY-033 arm 4 the catalog and generated schema declare days with no default", () => {
  test("all three shapes declare an optional array of string with no default and no required entry", () => {
    const provider = at(catalogRoot(), ["entries", "value", "peak", "days"]);
    const profile = at(catalogRoot(), [
      "profiles",
      "profiles",
      "value",
      "peakWindows",
      "windows",
      "[]",
      "days",
    ]);
    const peakDefaults = at(catalogRoot(), ["peakDefaults", "value", "windows", "[]", "days"]);
    for (const [label, field] of [
      ["provider", provider],
      ["profile", profile],
      ["peakDefaults", peakDefaults],
    ] as const) {
      expect([label, field.type]).toEqual([label, "array"]);
      expect([label, field.items?.type]).toEqual([label, "string"]);
      expect([label, Object.hasOwn(field, "default")]).toEqual([label, false]);
      expect([label, field.required === true]).toEqual([label, false]);
    }
  });

  test("the freshly built schema carries the same shape on every window grammar site", () => {
    // Four sites: provider entry peak, profile peakWindows, peakPolicy.override
    // windows (same profile grammar) and the central peakDefaults windows.
    const days = collectDaysSchemas(generatedSchema());
    expect(days).toHaveLength(4);
    for (const schema of days) {
      expect(schema.type).toBe("array");
      expect(schema.items).toEqual({ type: "string" });
      expect(Object.hasOwn(schema, "default")).toBe(false);
    }
  });
});

describe("TC-WDAY-033 arm 5b the vocabulary is imported where the rule lives", () => {
  test("the one constant is declared in contracts and imported by the peak module", () => {
    const peak = readFileSync(join(ROOT, "packages/core/src/provider/peak.ts"), "utf8");
    expect(peak).toContain("PROVIDER_PEAK_DAYS");
    expect(peak).toContain("parsePeakDays");
  });

  test("both parsers share the one day-list validator and no second copy of the rule", () => {
    for (const file of [
      "packages/core/src/provider/validate.ts",
      "packages/core/src/provider/peak-rules.ts",
    ]) {
      const text = readFileSync(join(ROOT, file), "utf8");
      expect([file, text.includes("parsePeakDays")]).toEqual([file, true]);
      expect([file, text.includes('from "./peak.js"')]).toEqual([file, true]);
    }
    const rules = readFileSync(join(ROOT, "packages/core/src/provider/peak-rules.ts"), "utf8");
    expect(rules).toContain("PROVIDER_PEAK_DAYS");
  });
});

/* ----------------------------- arms 2 and 3 ----------------------------- */

describe("TC-WDAY-033 arm 2 the allowlist grows by exactly one within the bound", () => {
  test("park evidence is seventeen fields with days at index 14, announcement twenty, bounds unchanged", () => {
    expect([...PARK_EVIDENCE_FIELDS]).toHaveLength(17);
    expect(PARK_EVIDENCE_FIELDS.indexOf("days")).toBe(14);
    expect(PARK_EVIDENCE_FIELDS.at(-1)).toBe("limitPercentage");
    expect(PARK_EVIDENCE_FIELDS.at(-2)).toBe("limitType");
    expect([...ANNOUNCEMENT_EVIDENCE_FIELDS]).toHaveLength(20);
    expect(ANNOUNCEMENT_EVIDENCE_FIELDS).toContain("days");
    expect(PROVIDER_EVIDENCE_MAX_FIELDS).toBe(20);
    expect(PROVIDER_EVIDENCE_MAX_BYTES).toBe(1024);
  });
});

describe("TC-WDAY-033 arm 3 the evidence member is optional over the closed token union", () => {
  test("ProviderParkEvidence.days is optional and typed as the closed token list", () => {
    const alias = typeAlias(PROVIDER_CONTRACT, "ProviderParkEvidence");
    const days = member(alias, "days");
    expect(days.questionToken).toBeDefined();
    expect(days.type?.getText()).toContain("PROVIDER_PEAK_DAYS");
  });
});
