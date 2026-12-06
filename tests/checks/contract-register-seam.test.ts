/**
 * TC-ID-005 and TC-DOCS-003 — the register loader is the only parse and
 * `scan.contracts` names every contract file (GH-435 F-3, F-12, AC-F3-5,
 * AC-F12-3, NFR-9).
 *
 * Two permanent tree invariants: the product seam derives every prefix fact from
 * the committed register and parses it nowhere else, and the declared contract
 * corpus is complete — a declared contract that is missing is a `scan` finding,
 * and a contract the tree holds outside the excluded historical corpus is never
 * absent from the list. Every mutation control builds its own `mkdtempSync`
 * workspace and removes it in a `finally`, so no case passes on an empty subject.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parse, stringify } from "yaml";
import {
  loadRegister,
  REGISTER_PATH,
  type Register,
} from "../../scripts/checks/id-prefix/register-loader";
import { runCheck } from "../../scripts/checks/id-prefix-register";

const ROOT = process.cwd();
const CHECK_SOURCE = "scripts/checks/id-prefix-register.ts";
const LOADER_SOURCE = "scripts/checks/id-prefix/register-loader.ts";
const EDGE_SOURCE = "packages/cli/src/production.ts";
const CHECK_DIR = "scripts/checks";
const PACKAGE_SOURCES = [
  "packages/core/src",
  "packages/adapters/src",
  "packages/cli/src",
  "packages/mcp/src",
  "packages/opencode/src",
  "packages/testkit/src",
] as const;
/** The register file name a second parse would have to name. */
const REGISTER_NAME = "id-prefix-register.yaml";
/** The historical change folders are evidence, never scanned (DEC-5). */
const EXCLUDED_CONTRACT_ROOT = "doc/changes/";

type SourceFile = { readonly path: string; readonly text: string };

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const loose = (value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("expected a mapping");
  }
  return value as Record<string, unknown>;
};

/**
 * The live register with only the contract corpus declared, so a synthetic
 * workspace need not carry the document corpus to check the contract list.
 */
const contractOnlyRegister = (contracts: readonly string[]): string => {
  const document = loose(parse(read(REGISTER_PATH)));
  const rules = loose(document.rules);
  const scan = { ...loose(rules.scan), registers: [], documents: [], contracts: [...contracts] };
  return stringify({ ...document, rules: { ...rules, scan } });
};

/** Every file under `relativeRoot`, repository-relative and `/`-separated. */
const walk = (relativeRoot: string): readonly string[] =>
  readdirSync(join(ROOT, relativeRoot), { recursive: true, encoding: "utf8" })
    .map((entry) => `${relativeRoot}/${entry.split("\\").join("/")}`)
    .sort();

const typescriptOf = (relativeRoot: string): readonly string[] =>
  walk(relativeRoot).filter((relative) => relative.endsWith(".ts"));

const sourcesOf = (paths: readonly string[]): readonly SourceFile[] =>
  paths.map((path) => ({ path, text: read(path) }));

/**
 * A file that names the register path is a second parse site unless it is the
 * one loader or the one composition edge: the check reads through the loader and
 * the CLI edge maps its rows into the injected grammar value.
 */
const secondParseSites = (files: readonly SourceFile[]): readonly string[] =>
  files
    .filter((file) => file.text.includes(REGISTER_NAME))
    .map((file) => file.path)
    .filter((path) => path !== LOADER_SOURCE && path !== EDGE_SOURCE)
    .sort();

/** Every contract file under `relativeRoot`, minus the excluded historical corpus. */
const contractsUnder = (root: string, relativeRoot: string): readonly string[] =>
  readdirSync(join(root, relativeRoot), { recursive: true, encoding: "utf8" })
    .map((entry) => `${relativeRoot}/${entry.split("\\").join("/")}`)
    .filter((relative) => relative.endsWith("-contract.yaml"))
    .filter((relative) => !relative.startsWith(EXCLUDED_CONTRACT_ROOT))
    .sort();

const withTree = <T>(files: Record<string, string>, body: (directory: string) => T): T => {
  const directory = mkdtempSync(join(tmpdir(), "contract-seam-"));
  try {
    for (const [relative, text] of Object.entries(files)) {
      const target = join(directory, relative);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, text);
    }
    return body(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
};

describe("TC-ID-005 the register loader is the only parse and scan.contracts names every contract file", () => {
  test("the register loader is the only parse and scan.contracts names every contract file", () => {
    // 1. The check reads the register through the loader and parses no YAML itself.
    const checkSource = read(CHECK_SOURCE);
    const loaderSource = read(LOADER_SOURCE);
    expect(checkSource).toContain("./id-prefix/register-loader");
    expect(checkSource).not.toContain('from "yaml"');
    expect(loaderSource).toContain('from "yaml"');
    expect(loaderSource).toContain(REGISTER_NAME);

    // 2. No second parse site exists in the product: exactly one file names the
    //    register, it is the composition edge, and the control proves the
    //    predicate is not vacuous.
    const packageFiles = PACKAGE_SOURCES.flatMap((root) => sourcesOf(typescriptOf(root)));
    expect(packageFiles.length).toBeGreaterThan(0);
    expect(
      packageFiles.filter((file) => file.text.includes(REGISTER_NAME)).map((file) => file.path),
    ).toEqual([EDGE_SOURCE]);
    expect(secondParseSites(packageFiles)).toEqual([]);
    const planted: SourceFile = {
      path: "packages/core/src/domain/register-twin.ts",
      text: `const path = "${REGISTER_NAME}";`,
    };
    expect(secondParseSites([...packageFiles, planted])).toEqual([planted.path]);

    // 3. The check tree has one parse too: only the loader names the register.
    const checkFiles = sourcesOf(
      readdirSync(join(ROOT, CHECK_DIR))
        .filter((entry) => entry.endsWith(".ts"))
        .map((entry) => `${CHECK_DIR}/${entry}`),
    );
    expect(secondParseSites(checkFiles)).toEqual([]);

    // 4. No product module imports the check tree, and the edge holds no row table.
    for (const file of packageFiles) {
      expect(file.text.includes('from "scripts/'), file.path).toBe(false);
      expect(/from "\.\.\/\.\.\/scripts\//u.test(file.text), file.path).toBe(false);
    }
    const edge = read(EDGE_SOURCE);
    expect(edge).toContain("parseConfigYaml(");
    expect(/prefix:\s*"[A-Z]{2,5}"/u.test(edge)).toBe(false);

    // 5. `scan.contracts` names every contract file outside the historical corpus.
    const register = loadRegister({ root: ROOT });
    const declared = [...register.rules.scan.contracts].sort();
    const discovered = contractsUnder(ROOT, "doc");
    expect(discovered.length).toBeGreaterThan(0);
    expect(declared).toEqual(discovered);
    for (const path of declared) expect(path.startsWith(EXCLUDED_CONTRACT_ROOT), path).toBe(false);
    expect(register.rules.scan.exclude.some((entry) => entry.path === "doc/changes/**")).toBe(true);

    // 6. The delivered tree is clean.
    expect(runCheck({ root: ROOT }).findings).toEqual([]);
  });
});

describe("TC-DOCS-003 scan.contracts names every contract file and the identifier lint is clean", () => {
  test("scan.contracts names every contract file and the identifier lint reports zero findings", () => {
    const register: Register = loadRegister({ root: ROOT });
    const declared = [...register.rules.scan.contracts].sort();

    // 1. The list carries the two stored contract examples and nothing the
    //    excluded corpus would hide.
    expect(declared).toHaveLength(2);
    expect(declared).toEqual(contractsUnder(ROOT, "doc"));
    expect(contractsUnder(ROOT, "doc/changes")).toEqual([]);

    // 2. The lint reaches the list through the loader: its source holds neither a
    //    declared contract path nor a second corpus constant.
    const checkSource = read(CHECK_SOURCE);
    for (const path of declared) expect(checkSource, path).not.toContain(path);
    expect(checkSource).toContain("scan.contracts");

    // 3. A missing declared contract is a scan finding naming the file, and the
    //    declared ones are findings too in a workspace that holds none of them.
    const absent = [...declared, "doc/planning/concepts/absent-contract.yaml"];
    withTree({ [REGISTER_PATH]: contractOnlyRegister(absent) }, (directory) => {
      const findings = runCheck({ root: directory }).findings;
      for (const path of absent) {
        const finding = findings.find((entry) => entry.ruleId === "scan" && entry.token === path);
        expect(finding, path).toBeDefined();
        expect(finding?.message, path).toContain("missing or unreadable");
      }
    });

    // 4. The clean control: the same workspace with the declared contracts present
    //    and the absent entry removed reports no scan finding.
    withTree(
      Object.fromEntries([
        [REGISTER_PATH, contractOnlyRegister(declared)],
        ...declared.map((path) => [path, read(path)]),
      ]),
      (directory) => {
        const findings = runCheck({ root: directory }).findings.filter(
          (entry) => entry.ruleId === "scan",
        );
        expect(findings).toEqual([]);
      },
    );

    // 5. A contract absent from the list is a finding, not a silent skip: the
    //    completeness predicate fails on the list with one entry dropped.
    expect(declared.slice(1)).not.toEqual(contractsUnder(ROOT, "doc"));

    // 6. The live run reports zero findings.
    expect(runCheck({ root: ROOT }).findings).toEqual([]);
  });
});
