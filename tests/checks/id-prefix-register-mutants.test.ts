/**
 * GH-441 — the R5, R11, grammar, scan-scope, data-flip and binding suites
 * (TC-IDREG-005..015, 030, 033).
 *
 * Every mutation builds a temporary workspace, uses the real pinned parser and
 * the real check, and removes the workspace in a `finally`. The live repository
 * is never mutated.
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parse, stringify } from "yaml";
import {
  deriveRegister,
  loadRegister,
  REGISTER_PATH,
  type Register,
} from "../../scripts/checks/id-prefix/register-loader";
import { analyzeToken, type Finding, runCheck } from "../../scripts/checks/id-prefix-register";

const ROOT = process.cwd();
const FIXTURES = "tests/fixtures/id-prefix-register";
const CHECK_SOURCE = "scripts/checks/id-prefix-register.ts";

type Loose = Record<string, unknown>;

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");
const live = (): Register => loadRegister({ root: ROOT });

const loose = (value: unknown): Loose => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("expected a mapping");
  }
  return value as Loose;
};

const liveDoc = (): Loose => loose(parse(read(REGISTER_PATH)));
const rulesOf = (doc: Loose): Loose => loose(doc.rules);
const r5Of = (doc: Loose): Loose => loose(rulesOf(doc).r5);
const scanOf = (doc: Loose): Loose => loose(rulesOf(doc).scan);
const rowsOf = (doc: Loose): Loose[] => {
  const rows = doc.rows;
  if (!Array.isArray(rows)) throw new Error("expected rows");
  return rows as Loose[];
};

const documents = (doc: Loose, paths: readonly string[]): Loose => {
  scanOf(doc).documents = [...paths];
  return doc;
};

const makeRow = (prefix: string): Loose => ({
  prefix,
  identifies: "fixture row",
  homes: [{ scope: "change-local", allocator: "the fixture change folder" }],
  bodyStyle: "numeric",
  widths: { allocation: 2, accepted: [1, 2] },
  scoped: false,
  status: "active",
});

const addRow = (doc: Loose, prefix: string): Loose => {
  rowsOf(doc).push(makeRow(prefix));
  return doc;
};

const baselineOf = (doc: Loose): string[] => {
  const baseline = r5Of(doc).baseline;
  if (!Array.isArray(baseline)) throw new Error("expected baseline");
  return baseline as string[];
};

const addToBaseline = (doc: Loose, prefix: string): Loose => {
  r5Of(doc).baseline = [...baselineOf(doc), prefix];
  return doc;
};

const removeFromBaseline = (doc: Loose, prefix: string): Loose => {
  r5Of(doc).baseline = baselineOf(doc).filter((entry) => entry !== prefix);
  return doc;
};

const makeTree = (files: Record<string, string>): string => {
  const directory = mkdtempSync(join(tmpdir(), "idreg-mut-"));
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

// A synthetic workspace holds the register and at most the scanned document, so
// the declared contract corpus is emptied with it; the live corpus is asserted
// against the real tree.
const runTemp = (doc: Loose, scanned: string | undefined): readonly Finding[] => {
  scanOf(doc).contracts = [];
  return withTree(
    {
      [REGISTER_PATH]: stringify(doc),
      ...(scanned === undefined ? {} : { "doc/scanned.md": scanned }),
    },
    (directory) => runCheck({ root: directory }).findings,
  );
};

const ofRule = (findings: readonly Finding[], ruleId: string): readonly Finding[] =>
  findings.filter((finding) => finding.ruleId === ruleId);

const scannedDoc = (): Loose => documents(liveDoc(), ["doc/scanned.md"]);

describe("TC-IDREG-005 an unknown major and a foreign *.v1 family are refused loudly", () => {
  const withVersion = (version: string): string =>
    read(REGISTER_PATH).replace(
      "schema_version: id-prefix-register.v1",
      `schema_version: ${version}`,
    );

  test("only the exact id-prefix-register.v1 identity loads", () => {
    expect(loadRegister({ root: ROOT }).schemaVersion).toBe("id-prefix-register.v1");

    withTree({ [REGISTER_PATH]: withVersion("id-prefix-register.v2") }, (directory) => {
      expect(() => loadRegister({ root: directory })).toThrow(
        /unsupported register schema major "v2"/,
      );
      expect(() => loadRegister({ root: directory })).toThrow(/id-prefix-register\.v1/);
      expect(() => runCheck({ root: directory })).toThrow(/expected "v1"/);
      const spawned = spawnSync("bun", ["run", join(ROOT, CHECK_SOURCE)], {
        cwd: directory,
        encoding: "utf8",
      });
      expect(spawned.status).not.toBe(0);
      expect(spawned.stderr).toContain("id-prefix-register");
    });

    for (const foreign of ["foo.v1", "metrics-register.v1"]) {
      withTree({ [REGISTER_PATH]: withVersion(foreign) }, (directory) => {
        expect(() => loadRegister({ root: directory }), foreign).toThrow(
          /is not the identifier register/,
        );
        expect(() => loadRegister({ root: directory }), foreign).toThrow(/id-prefix-register\.v1/);
      });
    }

    for (const malformed of ["id-prefix-register", "id-prefix-register.v1.1"]) {
      withTree({ [REGISTER_PATH]: withVersion(malformed) }, (directory) => {
        expect(() => loadRegister({ root: directory }), malformed).toThrow(/schema version/);
      });
    }
  }, 30_000);
});

describe("TC-IDREG-006 an added row is visible with no code change", () => {
  test("a future row added to the register data alone is returned and used for validation", () => {
    const excerpt = read(`${FIXTURES}/register-excerpt.yaml`);
    withTree({ "fixture-register.yaml": excerpt, "scanned.md": "PRC-01\nAC-01\n" }, (directory) => {
      const liveResult = runCheck({ root: directory, registerPath: "fixture-register.yaml" });
      expect(liveResult.findings).toEqual([]);
      expect(liveResult.register.rowByPrefix.has("PRC")).toBe(true);

      const doc = loose(parse(excerpt));
      addRow(doc, "ZZ");
      writeFileSync(join(directory, "fixture-register.yaml"), stringify(doc));
      writeFileSync(join(directory, "scanned.md"), "ZZ-01\n");
      const added = runCheck({ root: directory, registerPath: "fixture-register.yaml" });
      expect(added.register.rowByPrefix.get("ZZ")?.identifies).toBe("fixture row");
      expect(added.findings).toEqual([]);

      writeFileSync(join(directory, "scanned.md"), "ZZ-001\n");
      expect(
        runCheck({ root: directory, registerPath: "fixture-register.yaml" }).findings.some(
          (finding) => finding.token === "ZZ-001",
        ),
      ).toBe(true);
      expect(readdirSync(directory).some((entry) => entry.endsWith(".ts"))).toBe(false);
    });
  }, 30_000);
});

describe("TC-IDREG-007 R5 catches a strict-prefix collision outside the complete baseline", () => {
  test("a non-baseline PR against a temporary baseline PRC fails, while baseline pairs pass", () => {
    const doc = addToBaseline(addRow(addRow(scannedDoc(), "PR"), "PRC"), "PRC");
    const findings = ofRule(runTemp(doc, "PR-01\n"), "R5");
    expect(
      findings.some((finding) => finding.token === "PR" && finding.message.includes("PRC")),
    ).toBe(true);
    expect(findings.some((finding) => finding.message.includes("strict prefix"))).toBe(true);
    expect(findings.some((finding) => finding.token === "PRC")).toBe(false);
    expect(
      findings.some(
        (finding) => finding.message.includes('"C"') && finding.message.includes('"CEO"'),
      ),
    ).toBe(false);
    expect(
      findings.some(
        (finding) => finding.message.includes('"ADR"') && finding.message.includes('"PDR"'),
      ),
    ).toBe(false);

    const reopened = removeFromBaseline(doc, "PRC");
    expect(
      ofRule(runTemp(reopened, "PR-01\n"), "R5").some(
        (finding) => finding.token === "PR" && finding.message.includes("PRC"),
      ),
    ).toBe(true);
  }, 30_000);
});

describe("TC-IDREG-008 R5 catches a Hamming-distance-1 collision and RTC/TC is not one", () => {
  test("equal-length one-character pairs fail, two-character pairs pass and the baseline admits its pairs", () => {
    const doc = addToBaseline(addRow(addRow(addRow(scannedDoc(), "PRJ"), "PRC"), "XYZ"), "PRC");
    const findings = ofRule(runTemp(doc, "PRJ-01\nXYZ-01\n"), "R5");
    expect(findings.some((finding) => finding.token === "PRJ")).toBe(true);
    expect(findings.some((finding) => finding.token === "XYZ")).toBe(false);
    expect(findings.some((finding) => finding.message.includes("Hamming distance 1"))).toBe(true);

    expect(ofRule(runCheck({ root: ROOT }).findings, "R5")).toEqual([]);

    const withoutDc = documents(liveDoc(), []);
    removeFromBaseline(withoutDc, "DC");
    const dc = ofRule(runTemp(withoutDc, undefined), "R5");
    expect(dc).toHaveLength(3);
    expect(dc.map((finding) => finding.token)).toEqual(["DC", "DC", "DC"]);
    for (const collided of ["AC", "TC", "DM"]) {
      expect(
        dc.some((finding) => finding.message.includes(`"${collided}"`)),
        collided,
      ).toBe(true);
    }

    const withoutCeo = documents(liveDoc(), []);
    removeFromBaseline(withoutCeo, "CEO");
    const ceo = ofRule(runTemp(withoutCeo, undefined), "R5");
    expect(ceo).toHaveLength(1);
    expect(ceo[0]?.message).toContain('"C"');
    expect(ceo[0]?.message).toContain('"CEO"');
  }, 30_000);
});

describe("TC-IDREG-009 R11 honours the admitted set and flags an unadmitted collision", () => {
  test("API/RTC are admitted, an unadmitted MS fails, and free-text meanings are never compared", () => {
    expect(ofRule(runCheck({ root: ROOT }).findings, "R11")).toEqual([]);
    const withMs = addRow(documents(liveDoc(), []), "MS");
    expect(
      ofRule(runTemp(withMs, undefined), "R11").some(
        (finding) => finding.token === "MS" && finding.message.includes("milliseconds"),
      ),
    ).toBe(true);

    const withoutRtc = documents(liveDoc(), []);
    const abbreviations = loose(rulesOf(withoutRtc).r11).abbreviations;
    if (!Array.isArray(abbreviations)) throw new Error("expected abbreviations");
    const rtc = abbreviations.find((entry) => loose(entry).value === "RTC");
    if (rtc === undefined) throw new Error("expected the RTC abbreviation");
    loose(rtc).admitted = [];
    expect(
      ofRule(runTemp(withoutRtc, undefined), "R11").some((finding) => finding.token === "RTC"),
    ).toBe(true);

    const reworded = documents(liveDoc(), []);
    const rewordedEntries = loose(rulesOf(reworded).r11).abbreviations;
    if (!Array.isArray(rewordedEntries)) throw new Error("expected abbreviations");
    const api = rewordedEntries.find((entry) => loose(entry).value === "API");
    if (api === undefined) throw new Error("expected the API abbreviation");
    loose(api).meaning = "totally different words";
    expect(ofRule(runTemp(reworded, undefined), "R11")).toEqual([]);
  }, 30_000);
});

describe("TC-IDREG-010 the grammar rejects each defect and the accepted widths pass", () => {
  test("each planted fixture line yields exactly one grammar finding with its clue", () => {
    const fixture = read(`${FIXTURES}/scanned-defects.md`);
    const cases = fixture
      .split("\n")
      .filter((line) => line.trim().length > 0 && !line.startsWith("#"))
      .map((line) => {
        const [token, clue] = line.split("|").map((part) => part.trim());
        if (token === undefined || clue === undefined) {
          throw new Error(`malformed defect fixture line: ${line}`);
        }
        return [token, clue] as [string, string];
      });
    expect(cases.length).toBeGreaterThan(0);
    const findings = ofRule(runTemp(scannedDoc(), fixture), "grammar");
    for (const [token, clue] of cases) {
      const matches = findings.filter((entry) => entry.token === token);
      expect(matches, token).toHaveLength(1);
      expect(matches[0]?.message, token).toContain(clue);
    }
  }, 30_000);

  test("the one-digit and scoped controls pass inside their accepted sets", () => {
    expect(runCheck({ root: ROOT }).findings).toEqual([]);
    const register = live();
    for (const token of [
      "RSK-1",
      "F-1",
      "DEC-1",
      "OQ-1",
      "ALT-1",
      "NG-1",
      "DM-1",
      "NFR-1",
      "NFR-10",
      "NFR-TOOL-001",
      "C-1",
      "DC-1",
      "DC-5",
      "TC-01",
      "TC-SCAN-006",
    ]) {
      expect(analyzeToken(register, token).status, token).toBe("valid");
    }
    const fixtureFindings = withTree(
      (() => {
        const doc = documents(liveDoc(), ["doc/scanned.md"]);
        // A synthetic workspace carries no contract corpus.
        scanOf(doc).contracts = [];
        return {
          [REGISTER_PATH]: stringify(doc),
          "doc/scanned.md": read(`${FIXTURES}/scanned-valid.md`),
        };
      })(),
      (directory) => runCheck({ root: directory }).findings,
    );
    expect(fixtureFindings).toEqual([]);
  }, 30_000);
});

describe("TC-IDREG-011 a register-only R5 baseline or minimum-length change flips the verdict", () => {
  test("removing DC reproduces exactly the three DC collisions and removing CEO the C/CEO one", () => {
    const green = documents(liveDoc(), []);
    expect(ofRule(runTemp(green, undefined), "R5")).toEqual([]);

    const withoutDc = documents(liveDoc(), []);
    removeFromBaseline(withoutDc, "DC");
    const dc = ofRule(runTemp(withoutDc, undefined), "R5");
    expect(dc).toHaveLength(3);
    expect(dc.some((finding) => finding.message.includes('"AC"'))).toBe(true);
    expect(dc.some((finding) => finding.message.includes('"TC"'))).toBe(true);
    expect(dc.some((finding) => finding.message.includes('"DM"'))).toBe(true);
    expect(dc.some((finding) => finding.message.includes('"CEO"'))).toBe(false);

    const restored = documents(liveDoc(), []);
    expect(ofRule(runTemp(restored, undefined), "R5")).toEqual([]);

    const withoutCeo = documents(liveDoc(), []);
    removeFromBaseline(withoutCeo, "CEO");
    const ceo = ofRule(runTemp(withoutCeo, undefined), "R5");
    expect(ceo).toHaveLength(1);
    expect(ceo[0]?.message).toContain('"C"');

    const raised = documents(liveDoc(), []);
    r5Of(raised).minLength = 3;
    const minimum = ofRule(runTemp(raised, undefined), "R5");
    expect(minimum.map((finding) => finding.token).sort()).toEqual([
      "AC",
      "DM",
      "NG",
      "OQ",
      "PH",
      "TC",
    ]);
    expect(minimum.some((finding) => finding.token === "DC")).toBe(false);
    expect(minimum.some((finding) => finding.token === "F")).toBe(false);
  }, 30_000);
});

describe("TC-IDREG-012 a register-only R11 list change flips the verdict", () => {
  test("adding an unadmitted entry and removing an admitted one both flip from data alone", () => {
    const green = documents(liveDoc(), []);
    expect(ofRule(runTemp(green, undefined), "R11")).toEqual([]);

    const added = documents(liveDoc(), []);
    const entries = loose(rulesOf(added).r11).abbreviations;
    if (!Array.isArray(entries)) throw new Error("expected abbreviations");
    loose(rulesOf(added).r11).abbreviations = [
      ...entries,
      { value: "NFR", meaning: "fixture", admitted: [], reason: "fixture" },
    ];
    expect(
      ofRule(runTemp(added, undefined), "R11").some((finding) => finding.token === "NFR"),
    ).toBe(true);

    const removed = documents(liveDoc(), []);
    const removedEntries = loose(rulesOf(removed).r11).abbreviations;
    if (!Array.isArray(removedEntries)) throw new Error("expected abbreviations");
    const rtc = removedEntries.find((entry) => loose(entry).value === "RTC");
    if (rtc === undefined) throw new Error("expected the RTC abbreviation");
    loose(rtc).admitted = [];
    expect(
      ofRule(runTemp(removed, undefined), "R11").some((finding) => finding.token === "RTC"),
    ).toBe(true);
  }, 30_000);
});

describe("TC-IDREG-013 a register-only grammar change flips the verdict", () => {
  const grammarOf = (doc: Loose): Loose => loose(rulesOf(doc).grammar);
  const grammarFindingsFor = (doc: Loose, scanned: string, token: string): readonly Finding[] =>
    ofRule(runTemp(doc, scanned), "grammar").filter((finding) => finding.token === token);

  test("segmentPattern, casePolicy and prefixMinLength each flip the verdict from data alone", () => {
    const sourceBefore = read(CHECK_SOURCE);

    const control = documents(scannedDoc(), ["doc/scanned.md"]);
    expect(runTemp(control, "PH-01-S02\nTC-SCAN-006\n")).toEqual([]);
    const lower = grammarFindingsFor(control, "PH-01-s02\n", "PH-01-s02");
    expect(lower).toHaveLength(1);
    expect(lower[0]?.message).toContain("lowercase");

    const widened = documents(scannedDoc(), ["doc/scanned.md"]);
    grammarOf(widened).segmentPattern = "^[A-Za-z][A-Za-z0-9_]*$";
    expect(grammarFindingsFor(widened, "PH-01-s02\n", "PH-01-s02")).toEqual([]);

    const mixed = documents(scannedDoc(), ["doc/scanned.md"]);
    grammarOf(mixed).casePolicy = "mixed";
    expect(grammarFindingsFor(mixed, "PH-01-s02\n", "PH-01-s02")).toEqual([]);

    expect(grammarFindingsFor(control, "PH-01-s02\n", "PH-01-s02")).toHaveLength(1);

    const narrowed = documents(scannedDoc(), ["doc/scanned.md"]);
    grammarOf(narrowed).prefixMaxLength = 1;
    const longer = grammarFindingsFor(narrowed, "AC-01\n", "AC-01");
    expect(longer.length).toBeGreaterThan(0);
    expect(longer.some((finding) => finding.message.includes("longer than"))).toBe(true);

    const raised = documents(scannedDoc(), ["doc/scanned.md"]);
    grammarOf(raised).prefixMinLength = 4;
    const shorter = grammarFindingsFor(raised, "PH-01\n", "PH-01");
    expect(shorter.length).toBeGreaterThan(0);
    expect(shorter.some((finding) => finding.message.includes("4-character minimum"))).toBe(true);
    expect(grammarFindingsFor(control, "PH-01\n", "PH-01")).toEqual([]);

    const r5Raised = documents(scannedDoc(), ["doc/scanned.md"]);
    r5Of(r5Raised).minLength = 3;
    const r5Findings = runTemp(r5Raised, "PH-01\n");
    expect(ofRule(r5Findings, "grammar")).toEqual([]);
    expect(
      ofRule(r5Findings, "R5").some((finding) => finding.token === "PH"),
      "the R5 minimum is R5's own finding",
    ).toBe(true);

    expect(ofRule(runTemp(raised, "PH-01\n"), "R5")).toEqual([]);
    expect(read(CHECK_SOURCE)).toBe(sourceBefore);
  }, 30_000);
});

describe("TC-IDREG-014 an unregistered prefix in a declared document fails", () => {
  test("the declared list is scanned and a file outside it does not change the verdict", () => {
    const declared = documents(liveDoc(), ["doc/scanned.md"]);
    const found = runTemp(declared, "ZZ-01\n");
    const finding = ofRule(found, "scan").find((entry) => entry.token === "ZZ-01");
    expect(finding).toBeDefined();
    expect(finding?.location).toBe("doc/scanned.md:1");

    const undeclared = documents(liveDoc(), []);
    expect(runTemp(undeclared, "ZZ-01\n")).toEqual([]);
  }, 30_000);
});

describe("TC-IDREG-015 excluded files and declared tokens produce no finding", () => {
  test("an excluded path with a reason is honoured and an undeclared look-alike is still checked", () => {
    const doc = documents(liveDoc(), ["doc/changes/x.md"]);
    // A synthetic workspace carries no contract corpus.
    scanOf(doc).contracts = [];
    scanOf(doc).exclude = [{ path: "doc/changes/**", reason: "fixture exclusion" }];
    const excluded = withTree(
      {
        [REGISTER_PATH]: stringify(doc),
        "doc/changes/x.md": "HIGH-LEVEL prose, UTF-8 and ZZ-01\n",
      },
      (directory) => runCheck({ root: directory }).findings,
    );
    expect(excluded).toEqual([]);

    scanOf(doc).exclude = [];
    const included = withTree(
      {
        [REGISTER_PATH]: stringify(doc),
        "doc/changes/x.md": "HIGH-LEVEL prose, UTF-8 and ZZ-01\n",
      },
      (directory) => runCheck({ root: directory }).findings,
    );
    expect(included.some((finding) => finding.token === "ZZ-01")).toBe(true);
    expect(live().rules.scan.exclude.every((entry) => entry.reason.length > 0)).toBe(true);

    const declaredToken = documents(liveDoc(), ["doc/scanned.md"]);
    expect(runTemp(declaredToken, "UTF-8\n")).toEqual([]);
    expect(runTemp(declaredToken, "ZZ-01\n").some((finding) => finding.token === "ZZ-01")).toBe(
      true,
    );
  }, 30_000);
});

describe("TC-IDREG-030 the negative-fixture suite plants R5, R11 and grammar failures", () => {
  test("each planted case names its rule while the delivered tree stays green", () => {
    const r5Doc = addToBaseline(addRow(addRow(scannedDoc(), "PR"), "PRC"), "PRC");
    const r5 = runTemp(r5Doc, "PR-01\n");
    expect(r5.some((finding) => finding.ruleId === "R5" && finding.token === "PR")).toBe(true);
    const r5Control = addToBaseline(addRow(scannedDoc(), "PRC"), "PRC");
    expect(ofRule(runTemp(r5Control, "PR-01\n"), "R5")).toEqual([]);

    const r11Doc = addRow(documents(liveDoc(), ["doc/scanned.md"]), "MS");
    const r11 = runTemp(r11Doc, "MS-01\n");
    expect(r11.some((finding) => finding.ruleId === "R11" && finding.token === "MS")).toBe(true);
    expect(ofRule(runTemp(documents(liveDoc(), ["doc/scanned.md"]), "MS-01\n"), "R11")).toEqual([]);

    const grammar = runTemp(documents(liveDoc(), ["doc/scanned.md"]), "PH-001\n");
    expect(
      grammar.some((finding) => finding.ruleId === "grammar" && finding.token === "PH-001"),
    ).toBe(true);
    expect(runTemp(documents(liveDoc(), ["doc/scanned.md"]), "PH-01\n")).toEqual([]);

    expect(runCheck({ root: ROOT }).findings).toEqual([]);
  }, 30_000);
});

describe("TC-IDREG-033 every failure names rule, token and location", () => {
  test("planted findings are diagnostic-complete and malformed registers fail typed", () => {
    const samples = [
      ofRule(
        runTemp(addToBaseline(addRow(addRow(scannedDoc(), "PR"), "PRC"), "PRC"), undefined),
        "R5",
      )[0],
      ofRule(runTemp(addRow(documents(liveDoc(), []), "MS"), undefined), "R11")[0],
      ofRule(runTemp(documents(liveDoc(), ["doc/scanned.md"]), "PH-001\n"), "grammar")[0],
    ];
    for (const finding of samples) {
      expect(finding).toBeDefined();
      expect(finding?.ruleId).toMatch(/R5|R11|grammar/);
      expect(finding?.token.length).toBeGreaterThan(0);
      expect(finding?.location).toMatch(/:\d+$/);
      expect(finding?.message.length).toBeGreaterThan(0);
    }
    const duplicated = read(REGISTER_PATH).replace(
      "  - prefix: DC\n",
      "  - prefix: DC\n    prefix: DC\n",
    );
    withTree({ [REGISTER_PATH]: duplicated }, (directory) => {
      expect(() => loadRegister({ root: directory })).toThrow(/unique|duplicate/i);
    });
    const missing = liveDoc();
    delete rowsOf(missing)[0]?.homes;
    expect(() => deriveRegister(missing, "register.yaml")).toThrow(/homes/);
    withTree({}, (directory) => {
      expect(() => loadRegister({ root: directory })).toThrow(/cannot read/);
    });
  }, 30_000);
});
