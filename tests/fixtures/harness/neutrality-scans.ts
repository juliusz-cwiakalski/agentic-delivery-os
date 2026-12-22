/**
 * Shared structural scan checkers (GH-233 F-4, NFR-8).
 *
 * The structure suites and the non-vacuity mutant meta-check import the same
 * callable checkers: a mutant written into a scanned directory must be returned
 * by the checker by name, so a "passing" mutant cannot be a self-text check.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
const SCRATCH_ROOT = join(ROOT, "tmp", "tmpdir");

export type MaterializedMutant = {
  readonly directory: string;
  readonly relativePath: string;
  readonly absolutePath: string;
  readonly url: string;
};

const packageRootOf = (sourceRelative: string): string | undefined => {
  const match = /^(packages\/[^/]+)\//u.exec(sourceRelative);
  return match?.[1];
};

const conditionTarget = (value: unknown): string | undefined => {
  if (typeof value === "string") return value;
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Readonly<Record<string, unknown>>;
  for (const key of ["bun", "import", "default", "node"]) {
    const nested = record[key];
    if (nested !== undefined) {
      const target = conditionTarget(nested);
      if (target !== undefined) return target;
    }
  }
  return undefined;
};

const resolveImportAlias = (sourceRelative: string, specifier: string): string => {
  const packageRoot = packageRootOf(sourceRelative);
  if (packageRoot === undefined) return specifier;
  const packageDirectory = join(ROOT, packageRoot);
  const manifest = JSON.parse(readFileSync(join(packageDirectory, "package.json"), "utf8")) as {
    readonly imports?: Readonly<Record<string, unknown>>;
  };
  const imports = manifest.imports ?? {};
  for (const [key, rawTarget] of Object.entries(imports)) {
    if (key.endsWith("/*")) {
      const prefix = key.slice(0, -1);
      if (!specifier.startsWith(prefix)) continue;
      const target = conditionTarget(rawTarget);
      if (target === undefined) continue;
      const rest = specifier.slice(prefix.length);
      return resolve(packageDirectory, target.replace("*", rest));
    }
    if (key === specifier) {
      const target = conditionTarget(rawTarget);
      if (target !== undefined) return resolve(packageDirectory, target);
    }
  }
  return specifier;
};

/** Resolve relative `.js` imports and package `#` aliases to absolute repository paths. */
export const absolutizeMutantImports = (source: string, sourceRelative: string): string => {
  const relativeResolved = source.replace(
    /(\bfrom\s+|\bimport\s*)["'](\.\.?\/[^"']+)\.js["']/gu,
    (_all, lead: string, specifier: string) => {
      const absolute = resolve(dirname(join(ROOT, sourceRelative)), specifier);
      return `${lead}${JSON.stringify(`${absolute}.ts`)}`;
    },
  );
  return relativeResolved.replace(
    /(\bfrom\s+)["'](#[^"']+)["']/gu,
    (_all, lead: string, specifier: string) =>
      `${lead}${JSON.stringify(resolveImportAlias(sourceRelative, specifier))}`,
  );
};

/**
 * Hermitic mutant materialization: a mutated module copy is written under the
 * ignored `tmp/tmpdir` scratch root with its relative and package-alias imports
 * resolved onto the repository's real source, so a mutant never enters the live
 * source tree that other suites scan.
 */
export const materializeMutantModule = (
  sourceRelative: string,
  name: string,
  mutatedSource: string,
): MaterializedMutant => {
  mkdirSync(SCRATCH_ROOT, { recursive: true });
  const directory = mkdtempSync(join(SCRATCH_ROOT, "mutant-"));
  const relativePath = sourceRelative.replace(/\.ts$/u, `.__mutant_${name}.ts`);
  const absolutePath = join(directory, relativePath);
  mkdirSync(dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, absolutizeMutantImports(mutatedSource, sourceRelative));
  return { directory, relativePath, absolutePath, url: pathToFileURL(absolutePath).href };
};

export const removeMutantModule = (mutant: Pick<MaterializedMutant, "directory">): void => {
  rmSync(mutant.directory, { recursive: true, force: true });
};

export type ScanViolation = {
  readonly file: string;
  readonly message: string;
};

/** List TypeScript source files under a repository-relative directory. */
export const listTypeScriptFiles = (relative: string, root: string = ROOT): string[] => {
  const results: string[] = [];
  const walk = (next: string): void => {
    for (const entry of readdirSync(join(root, next), { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (entry.name === "dist" || entry.name === "node_modules") continue;
        walk(`${next}/${entry.name}`);
      } else if (entry.name.endsWith(".ts")) {
        results.push(`${next}/${entry.name}`);
      }
    }
  };
  walk(relative);
  return results.sort();
};

export const AMBIENT_READ_PATTERNS = [
  "process.env",
  "Bun.env",
  "Deno.env",
  "globalThis.process",
] as const;

/** Return every ambient-environment read, naming file and line. */
export const ambientReadViolations = (
  files: readonly string[],
  root: string = ROOT,
): ScanViolation[] => {
  const violations: ScanViolation[] = [];
  for (const file of files) {
    const lines = readFileSync(join(root, file), "utf8").split("\n");
    lines.forEach((line, index) => {
      for (const pattern of AMBIENT_READ_PATTERNS) {
        if (line.includes(pattern)) {
          violations.push({ file, message: `${file}:${index + 1}: ${pattern}` });
        }
      }
    });
  }
  return violations;
};

export const RESULT_TOKEN_LITERALS = [
  "finished",
  "partial",
  "max-restarts",
  "noop-lane-permission",
  "noop-lane-nothing-to-do",
] as const;

/** Return every adapter-local classification or result-token literal. */
export const adapterNormalizationViolations = (
  files: readonly string[],
  root: string = ROOT,
): ScanViolation[] => {
  const violations: ScanViolation[] = [];
  for (const file of files) {
    const text = readFileSync(join(root, file), "utf8");
    if (text.includes("classifyHarnessEvidence")) {
      violations.push({ file, message: `${file}: classification reference` });
    }
    for (const token of RESULT_TOKEN_LITERALS) {
      if (text.includes(`"${token}"`)) {
        violations.push({ file, message: `${file}: result token "${token}"` });
      }
    }
    for (const comparison of ['=== "opencode"', '=== "claude-code"']) {
      if (text.includes(comparison)) {
        violations.push({ file, message: `${file}: harness-kind comparison ${comparison}` });
      }
    }
  }
  return violations;
};

/** Core files allowed to carry harness-name literals (closed vocabulary/config). */
export const HARNESS_LITERAL_ALLOWED = new Set([
  "packages/core/src/contracts/harness.ts",
  "packages/core/src/config/defaults.ts",
  "packages/core/src/config/catalog.ts",
  "packages/core/src/config/harness.ts",
]);

/** Return every harness-name literal outside the declared allowance. */
export const harnessLiteralViolations = (
  files: readonly string[],
  root: string = ROOT,
): ScanViolation[] => {
  const violations: ScanViolation[] = [];
  for (const file of files) {
    if (HARNESS_LITERAL_ALLOWED.has(file)) continue;
    const text = readFileSync(join(root, file), "utf8");
    for (const literal of ['"opencode"', '"claude-code"']) {
      if (text.includes(literal)) {
        violations.push({ file, message: `${file}: harness literal ${literal}` });
      }
    }
  }
  return violations;
};
