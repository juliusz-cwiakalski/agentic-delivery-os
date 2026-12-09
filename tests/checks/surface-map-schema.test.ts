/**
 * GH-437 PH-01 — the surface-map schema is closed and typed: the eight flag
 * names reuse the contract flags, every pattern list is non-empty, the pattern
 * grammar is repository-relative, the protected list is required, and the
 * thin-coverage threshold defaults to 0.6 inside the unit interval.
 */
import { describe, expect, test } from "bun:test";
import { CONTRACT_FLAGS } from "../../packages/core/src/contracts/contract";
import {
  parseSurfaceMap,
  SURFACE_MAP_DEFAULT_THIN_COVERAGE_BELOW,
  SURFACE_MAP_FLAG_KEYS,
  SURFACE_MAP_KEYS,
  SURFACE_MAP_PATTERN_FLAGS,
  SURFACE_MAP_SCHEMA_VERSION,
  type SurfaceMapParseResult,
} from "../../packages/core/src/contracts/surface-map";

const VALID_MAP = {
  schemaVersion: SURFACE_MAP_SCHEMA_VERSION,
  flags: {
    contract: ["packages/core/src/contracts/**"],
    "environment-bound": [".github/workflows/**"],
    security: ["packages/adapters/src/credentials/**"],
  },
  protected: [".jaiship/config.yaml", ".opencode/agents/**"],
  thinCoverageBelow: 0.6,
} as const;

const failuresOf = (result: SurfaceMapParseResult): readonly string[] => {
  if (result.ok) return [];
  return result.failures.map((failure) => failure.field);
};

describe("GH-437 PH-01 the surface map schema", () => {
  test("the eight flag names reuse the contract flags and exclude protected-path from the pattern lists", () => {
    expect(SURFACE_MAP_FLAG_KEYS).toEqual(CONTRACT_FLAGS);
    expect(SURFACE_MAP_PATTERN_FLAGS).toEqual(
      CONTRACT_FLAGS.filter((flag) => flag !== "protected-path"),
    );
    expect(SURFACE_MAP_KEYS).toEqual(["schemaVersion", "flags", "protected", "thinCoverageBelow"]);
  });

  test("a valid map parses", () => {
    const result = parseSurfaceMap(VALID_MAP);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.map.schemaVersion).toBe(SURFACE_MAP_SCHEMA_VERSION);
    expect(result.map.flags.contract).toEqual(["packages/core/src/contracts/**"]);
    expect(result.map.protected).toEqual([".jaiship/config.yaml", ".opencode/agents/**"]);
    expect(result.map.thinCoverageBelow).toBe(0.6);
  });

  test("the thin-coverage threshold defaults to 0.6 when absent", () => {
    const { thinCoverageBelow: omitted, ...withoutThreshold } = VALID_MAP;
    expect(omitted).toBe(0.6);
    const result = parseSurfaceMap(withoutThreshold);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.map.thinCoverageBelow).toBe(SURFACE_MAP_DEFAULT_THIN_COVERAGE_BELOW);
    expect(SURFACE_MAP_DEFAULT_THIN_COVERAGE_BELOW).toBe(0.6);
  });

  test("an unknown flag key is refused by name", () => {
    const result = parseSurfaceMap({
      ...VALID_MAP,
      flags: { ...VALID_MAP.flags, "made-up": ["src/**"] },
    });
    expect(result.ok).toBe(false);
    expect(failuresOf(result)).toContain("flags.made-up");
  });

  test("protected-path is refused under flags because the protected list is its source", () => {
    const result = parseSurfaceMap({
      ...VALID_MAP,
      flags: { ...VALID_MAP.flags, "protected-path": [".jaiship/config.yaml"] },
    });
    expect(result.ok).toBe(false);
    expect(failuresOf(result)).toContain("flags.protected-path");
  });

  test("an empty pattern list is refused", () => {
    const result = parseSurfaceMap({
      ...VALID_MAP,
      flags: { contract: [] },
    });
    expect(result.ok).toBe(false);
    expect(failuresOf(result)).toContain("flags.contract");
  });

  test("a pattern that escapes the repository is refused", () => {
    for (const pattern of ["/etc/passwd", "src/../secrets/**", "src//app.ts", "src\\app.ts"]) {
      const result = parseSurfaceMap({
        ...VALID_MAP,
        flags: { contract: [pattern] },
      });
      expect(result.ok).toBe(false);
      expect(failuresOf(result)).toContain("flags.contract[0]");
    }
  });

  test("the threshold is bounded to the unit interval", () => {
    for (const thinCoverageBelow of [1.2, -0.1, Number.POSITIVE_INFINITY, Number.NaN]) {
      const result = parseSurfaceMap({ ...VALID_MAP, thinCoverageBelow });
      expect(result.ok).toBe(false);
      expect(failuresOf(result)).toContain("thinCoverageBelow");
    }
    for (const thinCoverageBelow of [0, 1]) {
      expect(parseSurfaceMap({ ...VALID_MAP, thinCoverageBelow }).ok).toBe(true);
    }
  });

  test("protected is present and non-empty, and the top-level key set is closed", () => {
    const { protected: omitted, ...withoutProtected } = VALID_MAP;
    expect(omitted).toEqual([".jaiship/config.yaml", ".opencode/agents/**"]);
    expect(failuresOf(parseSurfaceMap(withoutProtected))).toContain("protected");
    expect(failuresOf(parseSurfaceMap({ ...VALID_MAP, protected: [] }))).toContain("protected");
    expect(failuresOf(parseSurfaceMap({ ...VALID_MAP, unknown: true }))).toContain("unknown");
  });

  test("a schema identity other than delivery.surface-map.v1 is refused", () => {
    const result = parseSurfaceMap({ ...VALID_MAP, schemaVersion: "delivery.surface-map.v2" });
    expect(result.ok).toBe(false);
    expect(failuresOf(result)).toContain("schemaVersion");
  });
});
