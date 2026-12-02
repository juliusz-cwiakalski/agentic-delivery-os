/**
 * TC-GMAP-001/002 and TC-DECL-008 step 7 — the delivered map against the rule.
 *
 * Both sides are derived from their files: the map from
 * `scripts/gate/affected-tests.yaml`, the rule from `.ai/rules/testing-strategy.md`.
 * The cases also prove the resolver non-vacuously over the delivered map.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import {
  type AffectedMap,
  DATA_FILE_RELATIVE,
  loadMap,
  type MapEntry,
  resolveAffected,
} from "../../scripts/gate/battery-durations";
import { MALFORMED_MAP_VARIANTS } from "../fixtures/gate/maps/malformed-variants";

const ROOT = process.cwd();
const RULE = ".ai/rules/testing-strategy.md";

/** The complete Appendix A area set, used only as the expected set. */
const EXPECTED_AREAS: readonly string[] = [
  "doc/",
  "tools/",
  "scripts/",
  "scripts/checks/",
  "scripts/gate/",
  "packages/",
  "packages/testkit/src/conformance/",
  "tests/conformance/",
  ".github/workflows/",
  ".dependency-cruiser.cjs",
  "package.json",
  "tsconfig.json",
  "tsconfig.base.json",
  "biome.json",
  "bunfig.toml",
];

/** The rule token each map area must be documented under. */
const RULE_TOKENS: Readonly<Record<string, string>> = {
  "doc/": "`doc/**`",
  "tools/": "`tools/<tool>`",
  "scripts/": "`scripts/<script>.sh`",
  "scripts/checks/": "`scripts/checks/<check>.ts`",
  "scripts/gate/": "`scripts/gate/**`",
  "packages/": "`packages/**`",
  "packages/testkit/src/conformance/": "`packages/testkit/src/conformance/**`",
  "tests/conformance/": "`tests/conformance/**`",
  ".github/workflows/": "`.github/workflows/**`",
  ".dependency-cruiser.cjs": "`.dependency-cruiser.cjs`",
  "package.json": "`package.json`",
  "tsconfig.json": "`tsconfig.json`",
  "tsconfig.base.json": "`tsconfig.base.json`",
  "biome.json": "`biome.json`",
  "bunfig.toml": "`bunfig.toml`",
};

const ruleText = (): string => readFileSync(join(ROOT, RULE), "utf8");

const deliveredText = (): string => readFileSync(join(ROOT, DATA_FILE_RELATIVE), "utf8");

const deliveredMap = (): AffectedMap => {
  const loaded = loadMap({ path: DATA_FILE_RELATIVE, text: deliveredText() });
  if ("kind" in loaded) throw new Error(`the delivered map is refused: ${loaded.detail}`);
  return loaded;
};

const ruleLineFor = (token: string): string | undefined => {
  const lines = ruleText()
    .split("\n")
    .filter((line) => line.includes(token));
  return lines.find((line) => line.includes("→")) ?? lines[0];
};

const mapLineFor = (entry: MapEntry): string | undefined =>
  ruleLineFor(RULE_TOKENS[entry.prefix] ?? "");

const sorted = (values: readonly string[]): string[] =>
  [...values].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

const auditMap = (map: AffectedMap): string[] => {
  const issues: string[] = [];
  for (const area of EXPECTED_AREAS) {
    if (!map.entries.some((entry) => entry.prefix === area)) issues.push(`missing area ${area}`);
  }
  for (const entry of map.entries) {
    if (!EXPECTED_AREAS.includes(entry.prefix)) issues.push(`unexpected prefix ${entry.prefix}`);
  }
  return issues;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

describe("TC-GMAP-001 the map places every documented rule area", () => {
  test("step 1: the prefix set equals the expected area set, both directions", () => {
    const map = deliveredMap();
    expect(sorted(map.entries.map((entry) => entry.prefix))).toEqual(sorted(EXPECTED_AREAS));
    expect(auditMap(map)).toEqual([]);
  });

  test("step 2: the rule documents every area and carries the map's suite translation", () => {
    const map = deliveredMap();
    for (const entry of map.entries) {
      const line = mapLineFor(entry);
      expect(line, `rule row for ${entry.prefix}`).toBeDefined();
      for (const suite of entry.suites) {
        expect(line ?? "", `${entry.prefix} names ${suite}`).toContain(suite);
      }
    }
    const docLine = ruleLineFor("`doc/**`") ?? "";
    const toolsLine = ruleLineFor("`tools/<tool>`") ?? "";
    const scriptsLine = ruleLineFor("`scripts/<script>.sh`") ?? "";
    expect(docLine).toContain("static/diff");
    expect(toolsLine).toContain("tools/.tests");
    expect(scriptsLine).toContain("scripts/.tests");
  });

  test("step 3: tests/conformance/ is the only test-area prefix and no tests/ or fixture entry exists", () => {
    const prefixes = deliveredMap().entries.map((entry) => entry.prefix);
    expect(prefixes.filter((prefix) => prefix.startsWith("tests"))).toEqual(["tests/conformance/"]);
    expect(prefixes).not.toContain("tests/");
    expect(
      prefixes.some((prefix) => prefix === "tests/fixtures" || prefix === "tests/fixtures/"),
    ).toBe(false);
    for (const area of ["doc/", "tools/", "scripts/"]) {
      expect(
        deliveredMap().entries.find((entry) => entry.prefix === area)?.suites,
        `${area} is a placement with no bun suite`,
      ).toEqual([]);
    }
  });

  test("step 4: the resolver is non-vacuous over the delivered map", () => {
    const entries = deliveredMap().entries;
    const resolved = resolveAffected({
      changedPaths: [
        "tests/behaviour/example-a.test.ts",
        "tests/fixtures/gate/data/example.json",
        "packages/core/src/example.ts",
        "tests/conformance/example-data.json",
      ],
      entries,
    });
    const placementOf = (path: string) => resolved.placed.find((entry) => entry.path === path);
    expect(placementOf("tests/behaviour/example-a.test.ts")?.reason).toBe("self-selected");
    expect(resolved.unplaced).toEqual(["tests/fixtures/gate/data/example.json"]);
    expect(placementOf("packages/core/src/example.ts")?.prefix).toBe("packages/");
    expect(placementOf("packages/core/src/example.ts")?.suites).toEqual([
      "tests/structure",
      "tests/behaviour",
      "tests/boundaries",
    ]);
    expect(placementOf("tests/conformance/example-data.json")?.prefix).toBe("tests/conformance/");
  });

  test("step 5: the five root configs are exact file names, not a wildcard", () => {
    const entries = deliveredMap().entries;
    for (const name of [
      "package.json",
      "tsconfig.json",
      "tsconfig.base.json",
      "biome.json",
      "bunfig.toml",
    ]) {
      const resolved = resolveAffected({ changedPaths: [name], entries });
      expect(resolved.placed[0]?.prefix, name).toBe(name);
      expect(resolved.placed[0]?.suites, name).toEqual([
        "tests/structure",
        "tests/behaviour",
        "tests/boundaries",
      ]);
    }
    expect(resolveAffected({ changedPaths: ["package.json.bak"], entries }).unplaced).toEqual([
      "package.json.bak",
    ]);
    expect(resolveAffected({ changedPaths: ["tsconfig.build.json"], entries }).unplaced).toEqual([
      "tsconfig.build.json",
    ]);
  });

  test("step 6: every named suite path exists and every prefix is repository-relative", () => {
    for (const entry of deliveredMap().entries) {
      expect(entry.prefix.startsWith("/"), entry.prefix).toBe(false);
      expect(entry.prefix.includes(".."), entry.prefix).toBe(false);
      for (const suite of entry.suites) {
        expect(existsSync(join(ROOT, suite)), suite).toBe(true);
        expect(suite.startsWith("/"), suite).toBe(false);
      }
    }
  });

  test("step 7: the rule names the data file and the scratch file, and has the gate row", () => {
    const text = ruleText();
    expect(text).toContain("`scripts/gate/affected-tests.yaml`");
    expect(text).toContain("`tmp/tmpdir/gate-battery-timings.json`");
    expect(text).toContain("canonical mapping data");
    expect(text).toContain("`scripts/gate/**`");
  });

  test("step 8: a mismatch names the area, the prefix, or the path", () => {
    const map = deliveredMap();
    const withoutGate = {
      ...map,
      entries: map.entries.filter((entry) => entry.prefix !== "scripts/gate/"),
    };
    expect(auditMap(withoutGate)).toEqual(["missing area scripts/gate/"]);
    const withExtra = {
      ...map,
      entries: [...map.entries, { prefix: "extra/", suites: [] }],
    };
    expect(auditMap(withExtra)).toEqual(["unexpected prefix extra/"]);
  });
});

describe("TC-GMAP-002 the delivered data file's shape and loader refusals", () => {
  const parsedMap = (): Record<string, unknown> => {
    const parsed: unknown = parseYaml(deliveredText());
    if (!isRecord(parsed)) throw new Error("the delivered map is not a mapping");
    return parsed;
  };

  test("steps 1 and 2: exactly version, budgetMs, entries; a positive integer budget", () => {
    const parsed = parsedMap();
    expect(Object.keys(parsed).sort()).toEqual(["budgetMs", "entries", "version"]);
    expect(parsed.version).toBe(1);
    expect(typeof parsed.budgetMs).toBe("number");
    expect(Number.isInteger(parsed.budgetMs)).toBe(true);
    expect(Number(parsed.budgetMs)).toBeGreaterThan(0);
    expect(Array.isArray(parsed.entries)).toBe(true);
    expect((parsed.entries as unknown[]).length).toBeGreaterThan(0);
  });

  test("step 3: every entry is a valid repository-relative prefix with printable suites", () => {
    for (const entry of deliveredMap().entries) {
      expect(Object.keys(entry).sort()).toEqual(["prefix", "suites"]);
      expect(entry.prefix.length).toBeGreaterThan(0);
      expect(entry.prefix.startsWith("/")).toBe(false);
      expect(entry.prefix.includes("..")).toBe(false);
      expect(/[*?[\]{}]/.test(entry.prefix), entry.prefix).toBe(false);
      expect(Array.isArray(entry.suites)).toBe(true);
      expect(entry.prefix).not.toBe("tests/");
      expect(entry.prefix).not.toBe("tests/fixtures");
    }
  });

  test("step 4: the five root-config entries are exact names with no glob", () => {
    const rootNames = [
      "package.json",
      "tsconfig.json",
      "tsconfig.base.json",
      "biome.json",
      "bunfig.toml",
    ];
    for (const name of rootNames) {
      const entry = deliveredMap().entries.find((candidate) => candidate.prefix === name);
      expect(entry, name).toBeDefined();
      expect(/[*?[\]{}]/.test(entry?.prefix ?? ""), name).toBe(false);
    }
  });

  test("step 5: no two entries share a prefix", () => {
    const prefixes = deliveredMap().entries.map((entry) => entry.prefix);
    expect(new Set(prefixes).size).toBe(prefixes.length);
  });

  test("step 6: an empty suite list is a placement, not a gap", () => {
    const entries = deliveredMap().entries;
    const resolved = resolveAffected({ changedPaths: ["doc/example.md"], entries });
    expect(resolved.unplaced).toEqual([]);
    expect(resolved.placed[0]?.suites).toEqual([]);
    expect(resolved.suites).toEqual([]);
  });

  test("step 7: every malformed variant is refused by name", () => {
    const expectations: ReadonlyArray<[keyof typeof MALFORMED_MAP_VARIANTS, string]> = [
      ["stringBudget", "budgetMs"],
      ["duplicatePrefix", "more than once"],
      ["absolutePrefix", "unusable prefix"],
      ["nonArraySuites", "suites"],
      ["wildcardPrefix", "unusable prefix"],
      ["globRootConfig", "unusable prefix"],
      ["flagSuite", "flag-like suite"],
    ];
    for (const [name, marker] of expectations) {
      const refused = loadMap({ path: DATA_FILE_RELATIVE, text: MALFORMED_MAP_VARIANTS[name] });
      expect("kind" in refused, name).toBe(true);
      if ("kind" in refused) {
        expect(refused.code, name).toBe("map.shape");
        expect(refused.detail, name).toContain(marker);
      }
    }
  });
});

describe("TC-DECL-008 step 7 the delivered map's test-area shape is exact", () => {
  test("the delivered map carries no bare tests/ entry and no fixture entry", () => {
    const prefixes = deliveredMap().entries.map((entry) => entry.prefix);
    expect(prefixes.filter((prefix) => prefix.startsWith("tests/"))).toEqual([
      "tests/conformance/",
    ]);
  });
});
