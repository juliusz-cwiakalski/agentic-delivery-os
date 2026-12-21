/**
 * GH-441 — the register, rule-family, exemption, inventory and determinism
 * suites (TC-IDREG-001..004, 016..027, 032, 034, 035).
 *
 * Permanent tree-invariant suites: they assert the current tree, never a diff
 * against a moving base branch. Mutation cases create a `mkdtempSync` workspace,
 * copy only what they need, and remove it in a `finally`.
 */
import { describe, expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parse, stringify } from "yaml";
import {
  deriveRegister,
  isPrefixAccounted,
  loadRegister,
  REGISTER_PATH,
  type Register,
  RegisterError,
  type Row,
  requireAllocatablePrefix,
} from "../../scripts/checks/id-prefix/register-loader";
import {
  analyzeToken,
  type Finding,
  isFullIdentifier,
  runCheck,
} from "../../scripts/checks/id-prefix-register";

const ROOT = process.cwd();
const CATALOG = "doc/planning/concepts/id-prefix-catalog.md";
const FIXTURES = "tests/fixtures/id-prefix-register";
const CHECK_SOURCE = "scripts/checks/id-prefix-register.ts";
const LOADER_SOURCE = "scripts/checks/id-prefix/register-loader.ts";

type Loose = Record<string, unknown>;

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");
const live = (): Register => loadRegister({ root: ROOT });
const row = (register: Register, prefix: string): Row => {
  const found = register.rowByPrefix.get(prefix);
  if (found === undefined) throw new Error(`missing row ${prefix}`);
  return found;
};

const loose = (value: unknown): Loose => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("expected a mapping");
  }
  return value as Loose;
};

const liveDoc = (): Loose => loose(parse(read(REGISTER_PATH)));
const rulesOf = (doc: Loose): Loose => loose(doc.rules);
const scanOf = (doc: Loose): Loose => loose(rulesOf(doc).scan);
const rowsOf = (doc: Loose): Loose[] => {
  const rows = doc.rows;
  if (!Array.isArray(rows)) throw new Error("expected rows");
  return rows as Loose[];
};

const makeTree = (files: Record<string, string>): string => {
  const directory = mkdtempSync(join(tmpdir(), "idreg-"));
  for (const [relative, text] of Object.entries(files)) {
    const target = join(directory, relative);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
  return directory;
};

const cleanup = (directory: string): void => rmSync(directory, { recursive: true, force: true });

const withTree = <T>(files: Record<string, string>, body: (directory: string) => T): T => {
  const directory = makeTree(files);
  try {
    return body(directory);
  } finally {
    cleanup(directory);
  }
};

// A synthetic tree holds no declared corpus: the scanned document is the only
// file it carries, so the contract list is emptied beside it. The live corpus is
// asserted against the real tree.
const registerTree = (doc: Loose, scanned: string | undefined): Record<string, string> => {
  scanOf(doc).contracts = [];
  return {
    [REGISTER_PATH]: stringify(doc),
    ...(scanned === undefined ? {} : { "doc/scanned.md": scanned }),
  };
};

const runTemp = (doc: Loose, scanned: string | undefined): readonly Finding[] =>
  withTree(registerTree(doc, scanned), (directory) => runCheck({ root: directory }).findings);

const runFixture = (fixture: string): readonly Finding[] => {
  const doc = liveDoc();
  scanOf(doc).documents = ["doc/scanned.md"];
  return runTemp(doc, read(join(FIXTURES, fixture)));
};

describe("TC-IDREG-001 register parses with a schema version and covers the base registry", () => {
  test("every base-registry prefix is a row or a declared entry, and MET/CEO/DC are rows", () => {
    const register = live();
    expect(register.schemaVersion).toBe("id-prefix-register.v1");
    expect(register.artifact.length).toBeGreaterThan(0);
    for (const prefix of ["ADR", "PDR", "TDR", "BDR", "ODR", "TC", "OQ", "DEC", "ALT", "F"]) {
      expect(register.rowByPrefix.has(prefix), prefix).toBe(true);
    }
    for (const prefix of ["NG", "API", "EVT", "DM", "AC", "PROOF", "VFACT", "PH", "RSK", "RFIND"]) {
      expect(register.rowByPrefix.has(prefix), prefix).toBe(true);
    }
    for (const prefix of ["C", "NFR", "RTC", "MET", "CEO", "DC"]) {
      expect(register.rowByPrefix.has(prefix), prefix).toBe(true);
    }
    expect(register.rowByPrefix.has("GH")).toBe(false);
    expect(register.exemptions.some((entry) => entry.kind === "tracker-key")).toBe(true);
    expect(register.exemptions.some((entry) => entry.kind === "story-code")).toBe(true);
    const prefixes = register.rows.map((entry) => entry.prefix);
    expect(new Set(prefixes).size).toBe(prefixes.length);
    // GH-434 adopts the INS- instrumentation-slice row (26 -> 27).
    expect(register.rows).toHaveLength(27);
  }, 30_000);

  test("a duplicated prefix key is refused by the pinned parser", () => {
    const duplicated = read(REGISTER_PATH).replace(
      "  - prefix: DC\n",
      "  - prefix: DC\n    prefix: DC\n",
    );
    withTree({ [REGISTER_PATH]: duplicated }, (directory) => {
      expect(() => loadRegister({ root: directory })).toThrow(/unique|duplicate/i);
    });
  }, 30_000);
});

describe("TC-IDREG-002 row shape, numeric widths, width: not-applicable and a single R12", () => {
  test("every row carries the DM-2 shape and the accepted widths follow the union-plus-floor rule", () => {
    const register = live();
    for (const entry of register.rows) {
      expect(entry.prefix.length, entry.prefix).toBeGreaterThan(0);
      expect(entry.identifies.length, entry.prefix).toBeGreaterThan(0);
      expect(entry.homes.length, entry.prefix).toBeGreaterThan(0);
      for (const home of entry.homes) {
        expect(home.scope.length).toBeGreaterThan(0);
        expect(home.allocator.length).toBeGreaterThan(0);
      }
      expect(entry.bodyStyle === "slug" || entry.bodyStyle === "numeric").toBe(true);
      expect(typeof entry.scoped).toBe("boolean");
      if (entry.bodyStyle === "numeric") {
        expect(entry.widths, entry.prefix).toBeDefined();
        expect(entry.widths?.accepted, entry.prefix).toContain(entry.widths?.allocation);
        expect(entry.width).toBeUndefined();
      } else {
        expect(entry.width, entry.prefix).toBe("not-applicable");
        expect(entry.widths, entry.prefix).toBeUndefined();
      }
      expect("r12" in entry).toBe(false);
    }
    expect(row(register, "NFR").homes).toHaveLength(2);
    expect(row(register, "C").homes).toHaveLength(2);
    expect(row(register, "DC").homes[0]?.scope).toBe("repo-local");
    expect(row(register, "NFR").widths).toEqual({ allocation: 2, accepted: [1, 2, 3] });
    expect(row(register, "C").widths).toEqual({ allocation: 2, accepted: [1, 2] });
    expect(row(register, "TC").widths).toEqual({ allocation: 2, accepted: [2, 3] });
    expect(row(register, "DC").widths).toEqual({ allocation: 1, accepted: [1] });
    expect(row(register, "DEC").widths?.accepted).toEqual([1, 2]);
    expect(row(register, "API").width).toBe("not-applicable");
    expect(row(register, "EVT").width).toBe("not-applicable");
    expect(row(register, "MET").width).toBe("not-applicable");
    expect(register.rules.r12.scoped).toBe(true);
    expect(row(register, "TC").forms).toHaveLength(2);
    expect(
      row(register, "TC")
        .forms.map((form) => form.width)
        .sort(),
    ).toEqual([2, 3]);
    expect(analyzeToken(register, "TC-01").status).toBe("valid");
    expect(analyzeToken(register, "TC-SCAN-006").status).toBe("valid");
    const formDefect = analyzeToken(register, "TC-SCAN-01");
    if (formDefect.status !== "finding") throw new Error("expected the three-digit form to fail");
    expect(formDefect.message).toContain("width 3");
    for (const entry of register.rows) {
      if (entry.bodyStyle !== "numeric") continue;
      if (entry.prefix === "CEO" || entry.prefix === "DC") continue;
      if (entry.forms.length > 0) {
        expect(entry.widths?.accepted, entry.prefix).toEqual([2, 3]);
        continue;
      }
      expect(entry.widths?.accepted, entry.prefix).toContain(1);
      expect(entry.widths?.accepted, entry.prefix).toContain(2);
    }
  }, 30_000);

  test("a row that drops a required field or mixes width markers is refused by name", () => {
    const missingIdentifies = liveDoc();
    delete rowsOf(missingIdentifies)[0]?.identifies;
    expect(() => deriveRegister(missingIdentifies, "register.yaml")).toThrow(/identifies/);

    const missingHomes = liveDoc();
    delete rowsOf(missingHomes)[0]?.homes;
    expect(() => deriveRegister(missingHomes, "register.yaml")).toThrow(/homes/);

    const badScoped = liveDoc();
    (rowsOf(badScoped)[0] as Loose).scoped = "yes";
    expect(() => deriveRegister(badScoped, "register.yaml")).toThrow(/scoped/);

    const mixed = liveDoc();
    const first = rowsOf(mixed)[0] as Loose;
    first.width = "not-applicable";
    expect(() => deriveRegister(mixed, "register.yaml")).toThrow(/width/);
  }, 30_000);
});

describe("TC-IDREG-003 grouped rows are expanded and the catalog is covered", () => {
  test("every baseline prefix has its own row and a catalog mention, and no row is a grouped cell", () => {
    const register = live();
    const catalog = read(CATALOG);
    expect([...register.baseline]).toHaveLength(26);
    for (const prefix of register.baseline) {
      expect(register.rowByPrefix.has(prefix), prefix).toBe(true);
      if (prefix === "DC") continue;
      expect(catalog.includes(`\`${prefix}-\``), prefix).toBe(true);
    }
    expect(register.rowByPrefix.has("DC")).toBe(true);
    for (const entry of register.rows) {
      expect(entry.prefix).toMatch(/^[A-Z]+$/);
      expect(entry.prefix.includes(",")).toBe(false);
      expect(entry.prefix.includes("/")).toBe(false);
    }
    const dropped = liveDoc();
    dropped.rows = rowsOf(dropped).filter((entry) => entry.prefix !== "AC");
    const mutated = deriveRegister(dropped, "register.yaml");
    expect([...mutated.baseline].filter((prefix) => !mutated.rowByPrefix.has(prefix))).toEqual([
      "AC",
    ]);
  }, 30_000);
});

describe("TC-IDREG-004 the C, NFR and DC rows cite evidence and invent no meaning", () => {
  test("the legacy rows cite committed artifacts and identifier examples", () => {
    const register = live();
    const constraint = row(register, "C");
    const nonfunctional = row(register, "NFR");
    const clause = row(register, "DC");
    for (const token of ["chg-GH-47-plan.md", "C-1", "C-6"]) {
      expect(constraint.evidence.join(" ")).toContain(token);
    }
    for (const token of ["chg-GH-26-spec.md", "NFR-1", "NFR-10", "NFR-TOOL-001"]) {
      expect(nonfunctional.evidence.join(" ")).toContain(token);
    }
    for (const token of ["ODR-0002", "DC-1", "DC-5", "ODR-0003", "DC-4"]) {
      expect(clause.evidence.join(" ")).toContain(token);
    }
    expect(constraint.identifies).toContain("constraint");
    expect(nonfunctional.identifies).toContain("non-functional requirement");
    expect(clause.identifies).toContain("decision clause");
    const tracked = new Set(
      execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" }).split("\n"),
    );
    expect(tracked.has("doc/spec/nonfunctional.md")).toBe(true);
    expect(
      [...tracked].some((path) => path.includes("ODR-0002-id-prefix-scheme-and-project-catalog")),
    ).toBe(true);
    expect([...tracked].some((path) => path.includes("ODR-0003-"))).toBe(true);
    expect([...tracked].some((path) => path.endsWith("chg-GH-47-plan.md"))).toBe(true);
    expect([...tracked].some((path) => path.endsWith("chg-GH-26-spec.md"))).toBe(true);
    expect(existsSync(join(ROOT, "doc/spec/nonfunctional.md"))).toBe(true);
  }, 30_000);
});

describe("TC-IDREG-016 the scan corpus, the pinned scope and the contracts seam", () => {
  test("the declared corpus names the catalog, the design set, its schemas and examples", () => {
    const register = live();
    const documents = register.rules.scan.documents;
    expect(register.rules.scan.registers).toContain(REGISTER_PATH);
    expect(documents).toContain(CATALOG);
    for (const chapter of [
      "02-artifact-model",
      "14-review-decisions",
      "15-classification-and-rounds",
    ]) {
      expect(
        documents.some((path) => path.includes(`structured-change-artifacts/${chapter}.md`)),
        chapter,
      ).toBe(true);
    }
    expect(documents.some((path) => path.includes("structured-change-artifacts/schemas/"))).toBe(
      true,
    );
    expect(documents.some((path) => path.includes("structured-change-artifacts/examples/"))).toBe(
      true,
    );
    // The contracts seam is populated, not empty: every declared contract is a
    // stored example, none is a historical change folder, and each is present.
    const contracts = register.rules.scan.contracts;
    expect(contracts.length).toBeGreaterThan(0);
    for (const path of contracts) {
      expect(path.endsWith("-contract.yaml"), path).toBe(true);
      expect(
        path.startsWith("doc/planning/concepts/structured-change-artifacts/examples/"),
        path,
      ).toBe(true);
      expect(path.startsWith("doc/changes/"), path).toBe(false);
      expect(existsSync(join(ROOT, path)), path).toBe(true);
    }
    expect(register.rules.scan.exclude.every((entry) => entry.reason.length > 0)).toBe(true);
    expect(runCheck({ root: ROOT }).findings).toEqual([]);
  }, 30_000);

  test("a declared scan path that escapes the root is refused and never read", () => {
    const escaping = liveDoc();
    const escapingScan = scanOf(escaping);
    const escapingPaths = ["../outside.md", "../register.yaml", "doc/../../etc/passwd"];
    escapingScan.documents = [escapingPaths[0] as string, "doc/scanned.md"];
    escapingScan.registers = [REGISTER_PATH, escapingPaths[1] as string];
    escapingScan.contracts = [escapingPaths[2] as string];
    const findings = withTree(
      { [REGISTER_PATH]: stringify(escaping), "doc/scanned.md": "ZZ-01\n" },
      (directory) => runCheck({ root: directory }).findings,
    );
    for (const path of escapingPaths) {
      const finding = findings.find((entry) => entry.ruleId === "scan" && entry.token === path);
      expect(finding, path).toBeDefined();
      expect(finding?.message, path).toContain("escapes the repository root");
    }
    expect(findings.some((entry) => entry.token === "ZZ-01")).toBe(true);
  }, 30_000);
});

describe("TC-IDREG-017 tracker keys and story codes are exempt", () => {
  test("tracker keys and digit-bearing backlog codes produce no finding, a look-alike does", () => {
    const register = live();
    expect(analyzeToken(register, "GH-441")).toMatchObject({
      status: "exempt",
      kind: "tracker-key",
    });
    expect(analyzeToken(register, "PDEV-123")).toMatchObject({
      status: "exempt",
      kind: "tracker-key",
    });
    expect(analyzeToken(register, "M6-S3")).toMatchObject({ status: "exempt", kind: "story-code" });
    expect(analyzeToken(register, "MS-3").status).toBe("finding");
    expect(
      register.exemptions.find((entry) => entry.kind === "tracker-key")?.reason.length,
    ).toBeGreaterThan(0);
    expect(runFixture("scanned-exempt.md").filter((finding) => finding.token === "GH-441")).toEqual(
      [],
    );
  }, 30_000);
});

describe("TC-IDREG-018 one-letter live-only prefixes are exempt but remain rows", () => {
  test("F and C stay live-only rows and a new one-letter row not so marked fails the minimum", () => {
    const register = live();
    expect(row(register, "F").status).toBe("live-only");
    expect(row(register, "C").status).toBe("live-only");
    expect(analyzeToken(register, "F-1").status).toBe("valid");
    expect(analyzeToken(register, "C-1").status).toBe("valid");
    const doc = liveDoc();
    rowsOf(doc).push({
      prefix: "Y",
      identifies: "fixture one-letter row",
      homes: [{ scope: "change-local", allocator: "the fixture" }],
      bodyStyle: "numeric",
      widths: { allocation: 2, accepted: [1, 2] },
      scoped: false,
      status: "active",
    });
    scanOf(doc).documents = ["doc/scanned.md"];
    const findings = runTemp(doc, "Y-01\n");
    expect(
      findings.some(
        (finding) => finding.ruleId === "grammar" && finding.message.includes("shorter than"),
      ),
    ).toBe(true);
  }, 30_000);
});

describe("TC-IDREG-019 scoped identifiers are checked under R12", () => {
  test("full scoped identifiers pass, the CEO allowance is row data and a bodyless token is a citation", () => {
    const register = live();
    expect(analyzeToken(register, "PH-01-S02").status).toBe("valid");
    expect(analyzeToken(register, "TC-SCAN-006").status).toBe("valid");
    expect(analyzeToken(register, "NFR-TOOL-001").status).toBe("valid");
    expect(analyzeToken(register, "CEO-D-073").status).toBe("valid");
    expect(analyzeToken(register, "CEO-D").status).toBe("citation");
    expect(analyzeToken(register, "NFR-TOOL").status).toBe("citation");
    expect(analyzeToken(register, "TC-SCAN").status).toBe("citation");
    expect(row(register, "CEO").allowance?.scopeSegmentMinLength).toBe(1);
    expect(row(register, "PH").allowance).toBeUndefined();
    expect(analyzeToken(register, "PH-01-S-02").status).toBe("finding");
    expect(register.rules.r12.citation).toBe("full");
    expect(isFullIdentifier(register, "CEO-D-01")).toBe(true);
    expect(isFullIdentifier(register, "CEO-D")).toBe(false);
  }, 30_000);
});

describe("TC-IDREG-020 code-native API and EVT names are exempt as names", () => {
  test("code-native rows carry width: not-applicable and accept names, not numbers", () => {
    const register = live();
    expect(analyzeToken(register, "API-PUSH_SEAM").status).toBe("valid");
    expect(analyzeToken(register, "API-001").status).toBe("valid");
    expect(analyzeToken(register, "EVT-001").status).toBe("valid");
    expect(row(register, "API").codeNative).toBe(true);
    expect(row(register, "API").width).toBe("not-applicable");
    expect(row(register, "API").widths).toBeUndefined();
    expect(row(register, "EVT").codeNative).toBe(true);
  }, 30_000);
});

describe("TC-IDREG-021 declared non-identifier tokens are exempt and a new exemption is data", () => {
  test("well-known terms are exempt, a new exemption works by data and an undeclared look-alike fails", () => {
    const register = live();
    for (const token of ["UTF-8", "ISO-8601", "SHA-256"]) {
      expect(analyzeToken(register, token)).toMatchObject({
        status: "exempt",
        kind: "non-identifier",
      });
    }
    expect(register.exemptions.some((entry) => entry.kind === "metavariable")).toBe(true);
    const doc = liveDoc();
    rulesOf(doc).exemptions = [
      ...(rulesOf(doc).exemptions as Loose[]),
      { kind: "non-identifier", value: "ZZZ-001", reason: "fixture token" },
    ];
    scanOf(doc).documents = ["doc/scanned.md"];
    const added = runTemp(doc, "ZZZ-001\n");
    expect(added).toEqual([]);
    expect(runTemp(doc, "ZZZ-002\n").some((finding) => finding.token === "ZZZ-002")).toBe(true);
    expect(analyzeToken(register, "ZZZ-001").status).toBe("finding");
  }, 30_000);
});

describe("TC-IDREG-022 external identifiers are reasoned exemptions", () => {
  test("CG is exempt, not a row and not a grandfather entry", () => {
    const register = live();
    expect(analyzeToken(register, "CG-01")).toMatchObject({ status: "exempt", kind: "external" });
    expect(register.rowByPrefix.has("CG")).toBe(false);
    expect(register.grandfatherByPrefix.has("CG")).toBe(false);
    const external = register.exemptions.find((entry) => entry.kind === "external");
    expect(external?.reason).toContain("outside this repository");
  }, 30_000);
});

describe("TC-IDREG-023 grandfather entries are accounted for and never allocatable", () => {
  test("every entry carries the observed shape and none-recorded semantics", () => {
    const register = live();
    expect(register.grandfathered.length).toBeGreaterThan(0);
    for (const entry of register.grandfathered) {
      expect(entry.prefix.length).toBeGreaterThan(0);
      expect(entry.observedHomes.length).toBeGreaterThan(0);
      expect(entry.observedBodyStyle === "slug" || entry.observedBodyStyle === "numeric").toBe(
        true,
      );
      expect(entry.observedWidths.accepted.length).toBeGreaterThan(0);
      expect(entry.semantics).toBe("none-recorded");
      expect(entry.evidence.length).toBeGreaterThan(0);
      expect(entry.liveExamples.length).toBeGreaterThan(0);
      expect(entry.allocatable).toBe(false);
      expect(register.rowByPrefix.has(entry.prefix)).toBe(false);
    }
    expect(() => requireAllocatablePrefix(register, "SC")).toThrow(/grandfathered/);
  }, 30_000);

  test("a grandfathered prefix in a scanned document is accounted for while an unregistered one fails", () => {
    const findings = runFixture("scanned-unregistered.md");
    expect(findings.some((finding) => finding.token === "ZZ-01")).toBe(true);
    expect(findings.some((finding) => finding.token.startsWith("SC-"))).toBe(false);
  }, 30_000);

  test("a retired row still resolves but is never an allocation source", () => {
    const doc = liveDoc();
    const retired = rowsOf(doc).find((entry) => entry.prefix === "PH") as Loose;
    retired.status = "retired";
    const mutated = deriveRegister(doc, "register.yaml");
    expect(mutated.rowByPrefix.get("PH")?.status).toBe("retired");
    expect(mutated.rowByPrefix.get("PH")?.allocatable).toBe(false);
    let refusal: unknown;
    try {
      requireAllocatablePrefix(mutated, "PH");
    } catch (error) {
      refusal = error;
    }
    expect(refusal).toBeInstanceOf(RegisterError);
    expect((refusal as RegisterError).code).toBe("register.not-allocatable");
    expect(requireAllocatablePrefix(mutated, "AC").prefix).toBe("AC");
    expect(mutated.rowByPrefix.get("PH")?.prefix).toBe("PH");
  }, 30_000);
});

describe("TC-IDREG-024 legacy meanings cite establishing evidence only", () => {
  test("every row with evidence names an existing artifact and claims no broader meaning", () => {
    const register = live();
    const tracked = new Set(
      execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" }).split("\n"),
    );
    for (const entry of register.rows) {
      if (entry.evidence.length === 0) continue;
      const cited = entry.evidence.join(" ");
      const paths = cited.match(/[A-Za-z0-9_./-]+\.(?:md|yaml|yml)/g) ?? [];
      for (const path of paths) {
        expect(
          existsSync(join(ROOT, path)) ||
            [...tracked].some((trackedPath) => trackedPath.endsWith(path)),
          `${entry.prefix}: ${path}`,
        ).toBe(true);
      }
    }
    expect(row(register, "C").identifies).not.toMatch(/business|metric/i);
    expect(row(register, "DC").identifies).toContain("decision clause");
  }, 30_000);
});

describe("TC-IDREG-025 the register accounts for the declared census", () => {
  test("the declared census minus the accounted set is empty and a new prefix fails until registered", () => {
    const register = live();
    const census = register.inventory?.census ?? [];
    expect(census.length).toBeGreaterThan(0);
    expect(register.inventory?.unaccounted).toBe(0);
    const unaccounted = census.filter((prefix) => !isPrefixAccounted(register, prefix));
    expect(unaccounted).toEqual([]);
    for (const entry of register.grandfathered) {
      expect(isPrefixAccounted(register, entry.prefix), entry.prefix).toBe(true);
    }
    const doc = liveDoc();
    const inventory = loose(doc.inventory);
    inventory.census = [...census, "NEW"];
    const mutated = deriveRegister(doc, "register.yaml");
    expect(
      (mutated.inventory?.census ?? []).filter((prefix) => !isPrefixAccounted(mutated, prefix)),
    ).toEqual(["NEW"]);
  }, 30_000);
});

describe("TC-IDREG-026 the delivered tree yields zero findings", () => {
  test("the live register and corpus are green with the complete baseline and the live DC row", () => {
    const result = runCheck({ root: ROOT });
    expect(result.findings).toEqual([]);
    expect(result.register.baseline.size).toBe(26);
    for (const prefix of [
      "ADR",
      "PDR",
      "TDR",
      "BDR",
      "ODR",
      "TC",
      "OQ",
      "DEC",
      "ALT",
      "F",
      "NG",
      "API",
      "EVT",
      "DM",
      "AC",
      "PROOF",
      "VFACT",
      "PH",
      "RSK",
      "RFIND",
      "C",
      "NFR",
      "RTC",
      "MET",
      "CEO",
      "DC",
    ]) {
      expect(result.register.baseline.has(prefix), prefix).toBe(true);
    }
    expect(row(result.register, "DC").widths).toEqual({ allocation: 1, accepted: [1] });
    expect(analyzeToken(result.register, "DEC-0054")).toMatchObject({
      status: "exempt",
      kind: "example",
    });
    expect(row(result.register, "DEC").widths?.accepted).toEqual([1, 2]);
    expect(runCheck({ root: ROOT }).findings).toEqual([]);
  }, 30_000);
});

describe("TC-IDREG-027 deterministic, offline and within five seconds", () => {
  test("two ordered runs agree, the tree is not written and the wall clock stays bounded", () => {
    const statusBefore = spawnSync("git", ["status", "--porcelain"], {
      cwd: ROOT,
      encoding: "utf8",
    }).stdout;
    const first = runCheck({ root: ROOT });
    const started = performance.now();
    const second = runCheck({ root: ROOT });
    const elapsed = performance.now() - started;
    expect(second.findings).toEqual(first.findings);
    expect(elapsed).toBeLessThan(5000);
    const statusAfter = spawnSync("git", ["status", "--porcelain"], {
      cwd: ROOT,
      encoding: "utf8",
    }).stdout;
    expect(statusAfter).toBe(statusBefore);
    for (const source of [CHECK_SOURCE, LOADER_SOURCE]) {
      const text = read(source);
      for (const forbidden of [
        "node:http",
        "node:https",
        "node:net",
        "fetch(",
        "writeFile",
        "appendFile",
        "unlink",
        "rmSync",
      ]) {
        expect(text, `${source}: ${forbidden}`).not.toContain(forbidden);
      }
    }
  }, 30_000);
});

describe("TC-IDREG-032 one loader seam and no catalog rule as a code constant", () => {
  test("the check imports the loader, parses no YAML and holds no registered value", () => {
    const register = live();
    const source = read(CHECK_SOURCE);
    const loader = read(LOADER_SOURCE);
    expect(source).toContain("./id-prefix/register-loader");
    expect(source).not.toContain('from "yaml"');
    expect(source).not.toContain('require("yaml")');
    expect(loader).toContain('from "yaml"');
    for (const entry of readdirSync(join(ROOT, "scripts/checks")).filter((name) =>
      name.endsWith(".ts"),
    )) {
      if (entry === "id-prefix-register.ts") continue;
      expect(read(`scripts/checks/${entry}`), entry).not.toContain(REGISTER_PATH);
    }
    const forbidden = new Set<string>();
    for (const entry of register.rows) forbidden.add(entry.prefix);
    for (const exemption of register.exemptions) {
      for (const value of [exemption.value, exemption.pattern, exemption.prefix]) {
        if (value !== undefined) forbidden.add(value);
      }
    }
    for (const abbreviation of register.rules.r11.abbreviations) {
      forbidden.add(abbreviation.value);
    }
    for (const entry of register.rows) {
      for (const home of entry.homes) forbidden.add(home.scope);
    }
    for (const value of forbidden) {
      if (value.length < 2 || value.includes("[")) continue;
      expect(source, value).not.toContain(`"${value}"`);
      expect(source, value).not.toContain(`'${value}'`);
    }
    for (const widthLiteral of ["[1, 2]", "[1, 2, 3]", "[2, 3]", "[1]"]) {
      expect(source, widthLiteral).not.toContain(widthLiteral);
    }
    expect(source).toContain("row.widths?.accepted");
    for (const range of ["A-Z", "a-z", "0-9"]) {
      expect(source, `a grammar character range ${range} belongs to the register`).not.toContain(
        range,
      );
    }
    for (const declared of [
      "grammar.segmentPattern",
      "grammar.numericPattern",
      "grammar.casePolicy",
    ]) {
      expect(source, declared).toContain(declared);
    }
    const grammarDecision = source.slice(0, source.indexOf("const checkR5"));
    expect(grammarDecision).toContain("grammar.prefixMinLength");
    expect(grammarDecision).not.toContain("r5.minLength");
    const r5Decision = source.slice(
      source.indexOf("const checkR5"),
      source.indexOf("const checkR11"),
    );
    expect(r5Decision).toContain("rules.r5.minLength");
    const suiteSource = read("tests/checks/id-prefix-register.test.ts");
    expect(suiteSource).not.toContain(["IdentifierSuites", "Probe"].join(""));
  }, 30_000);

  test("a register-only width change changes the derived value and an added row is visible", () => {
    const doc = liveDoc();
    const nonfunctional = rowsOf(doc).find((entry) => entry.prefix === "NFR") as Loose;
    nonfunctional.widths = { allocation: 2, accepted: [1, 2, 3, 9] };
    rowsOf(doc).push({
      prefix: "ZZ",
      identifies: "fixture future row",
      homes: [{ scope: "change-local", allocator: "the fixture" }],
      bodyStyle: "numeric",
      widths: { allocation: 2, accepted: [1, 2] },
      scoped: false,
      status: "active",
    });
    const mutated = deriveRegister(doc, "register.yaml");
    expect(mutated.rowByPrefix.get("NFR")?.widths?.accepted).toContain(9);
    expect(mutated.rowByPrefix.get("ZZ")?.identifies).toBe("fixture future row");
  }, 30_000);
});

describe("TC-IDREG-034 not-adopted spaces, the MET row and the CEO allowance", () => {
  test("not-adopted patterns are exempt, MET is a row and the allowance is row data, not a blanket rule", () => {
    const register = live();
    const notAdopted = register.exemptions.filter((entry) => entry.kind === "not-adopted");
    expect(notAdopted.map((entry) => entry.prefix).sort()).toEqual(
      ["HYP", "INVAR", "JR", "MILE", "PRC", "QUE", "SPEC", "UNK"].sort(),
    );
    for (const entry of notAdopted) {
      expect(entry.reason.length).toBeGreaterThan(0);
      expect(register.rowByPrefix.has(entry.prefix as string)).toBe(false);
      expect(analyzeToken(register, `${entry.prefix}-001`).status).toBe("exempt");
    }
    const metric = row(register, "MET");
    expect(metric.bodyStyle).toBe("slug");
    expect(metric.width).toBe("not-applicable");
    expect(metric.homes[0]?.allocator).toContain("measurement-baseline.yaml");
    expect(register.exemptions.some((entry) => entry.prefix === "MET")).toBe(false);
    expect(register.grandfatherByPrefix.has("MET")).toBe(false);
    expect(analyzeToken(register, "MET-CHURN").status).toBe("valid");
    // GH-434 adopts INS as a slug row with a home and evidence, and removes its
    // not-adopted exemption: an exemption would shadow the row.
    const instrumentation = row(register, "INS");
    expect(instrumentation.bodyStyle).toBe("slug");
    expect(instrumentation.width).toBe("not-applicable");
    expect(instrumentation.status).toBe("active");
    expect(instrumentation.homes[0]?.allocator).toContain("measurement-baseline.yaml");
    expect(instrumentation.evidence.join(" ")).toContain("INS-CAPSULE-PHASE");
    expect(register.exemptions.some((entry) => entry.prefix === "INS")).toBe(false);
    expect(analyzeToken(register, "INS-CAPSULE-GATE").status).toBe("valid");
    expect(analyzeToken(register, "INS-CAPSULE-GATE").kind).not.toBe("exempt");
    expect(row(register, "CEO").allowance?.scopeSegmentMinLength).toBe(1);
    expect(row(register, "PH").allowance).toBeUndefined();
    expect(analyzeToken(register, "PH-01-S-02").status).toBe("finding");
    const doc = liveDoc();
    rulesOf(doc).exemptions = [
      ...(rulesOf(doc).exemptions as Loose[]),
      { kind: "not-adopted", prefix: "DESN", reason: "fixture design space" },
    ];
    const mutated = deriveRegister(doc, "register.yaml");
    expect(analyzeToken(mutated, "DESN-001").status).toBe("exempt");
    expect(analyzeToken(register, "DESN-001").status).toBe("finding");
  }, 30_000);
});

describe("TC-IDREG-035 metavariable/example tokens and bodyless scope citations", () => {
  test("the class is exact-value or wildcard, never a regex, and DEC-0054 does not widen DEC", () => {
    const register = live();
    const metavariables = register.exemptions.filter(
      (entry) => entry.kind === "metavariable" || entry.kind === "example",
    );
    expect(metavariables.length).toBeGreaterThan(0);
    for (const entry of metavariables) {
      expect(entry.reason.length).toBeGreaterThan(0);
      const pattern = entry.value ?? entry.pattern ?? "";
      expect(pattern.length).toBeGreaterThan(0);
      expect(pattern).not.toMatch(/[\^$[\]{}()|+\\]/);
    }
    for (const token of ["ACME-123", "REPO-SLUG", "UPPER-DASH", "YYYY-MM"]) {
      expect(analyzeToken(register, token).status, token).toBe("exempt");
    }
    expect(analyzeToken(register, "DEC-0054")).toMatchObject({ status: "exempt", kind: "example" });
    expect(row(register, "DEC").widths?.accepted).toEqual([1, 2]);
    expect(analyzeToken(register, "DEC-1").status).toBe("valid");
    expect(analyzeToken(register, "DEC-2").status).toBe("valid");
    expect(analyzeToken(register, "dec-2").status).toBe("finding");
    expect(analyzeToken(register, "DEC-0055").status).toBe("finding");
    expect(analyzeToken(register, "YYYY-QQ").status).toBe("exempt");
    expect(analyzeToken(register, "YYY-1").status).toBe("finding");
    expect(analyzeToken(register, "CEO-D").status).toBe("citation");
    expect(analyzeToken(register, "NFR-TOOL").status).toBe("citation");
    expect(isFullIdentifier(register, "CEO-D-01")).toBe(true);
    expect(isFullIdentifier(register, "NFR-TOOL-001")).toBe(true);
    const doc = liveDoc();
    rulesOf(doc).exemptions = [
      ...(rulesOf(doc).exemptions as Loose[]),
      { kind: "metavariable", pattern: "FOO-*", reason: "fixture metavariable" },
    ];
    const mutated = deriveRegister(doc, "register.yaml");
    expect(analyzeToken(mutated, "FOO-BAR").status).toBe("exempt");
    expect(analyzeToken(register, "FOO-BAR").status).toBe("finding");
  }, 30_000);
});

describe("GH-434 the four cost MET rows and their INS- slices", () => {
  test("the log allocates the four MET ids and the four INS slices resolve to rows", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { parse } = await import("yaml");
    const { COST_METRIC_IDS, COST_METRIC_SLICES } = await import(
      "../../packages/core/src/contracts/index"
    );
    const doc = parse(
      readFileSync(
        join(process.cwd(), "doc/planning/oss-tooling/measurement-baseline.yaml"),
        "utf8",
      ),
    ) as { metrics: { id: string }[] };
    const ids = new Set(doc.metrics.map((metric) => metric.id));
    const register = live();
    for (const id of COST_METRIC_IDS) {
      expect(ids.has(id), id).toBe(true);
      const slices = COST_METRIC_SLICES[id];
      expect(slices.length, id).toBeGreaterThan(0);
      for (const slice of slices) {
        expect(register.rowByPrefix.has("INS"), slice).toBe(true);
        expect(analyzeToken(register, `${slice}-01`).status, slice).not.toBe("finding");
      }
    }
  }, 30_000);
});
