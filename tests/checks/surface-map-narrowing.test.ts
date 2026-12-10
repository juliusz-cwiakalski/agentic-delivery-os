/**
 * TC-05 — the narrowing rule (GH-437 AC-05; PROOF-05, DEC-06).
 *
 * A pattern removed at HEAD is a narrowing unless another HEAD pattern for the
 * same list covers every path it covered. The rule proves coverage; it never
 * accepts a pattern it cannot prove covered.
 */
import { describe, expect, test } from "bun:test";
import type { SurfaceMap } from "../../packages/core/src/contracts/surface-map";
import {
  checkSurfaceMap,
  narrowedPatterns,
  patternCovers,
} from "../../packages/core/src/domain/surface-map";

const map = (overrides: Partial<SurfaceMap> = {}): SurfaceMap => ({
  schemaVersion: "delivery.surface-map.v1",
  flags: { contract: ["packages/core/src/contracts/**"] },
  protected: ["packages/core/src/state/**"],
  thinCoverageBelow: 0.6,
  ...overrides,
});

describe("TC-05 pattern coverage is proven, never guessed", () => {
  test("an equal pattern and a `**`-widened pattern cover a narrower one", () => {
    expect(patternCovers("packages/core/src/**", "packages/core/src/**")).toBe(true);
    expect(patternCovers("packages/core/src/**", "packages/core/src/domain/*.ts")).toBe(true);
    expect(patternCovers("packages/core/**", "packages/core/src/domain/flag-proposal.ts")).toBe(
      true,
    );
    expect(patternCovers("src/**/x.ts", "src/x.ts")).toBe(true);
    expect(patternCovers("**", "packages/core/src/domain/x.ts")).toBe(true);
    expect(patternCovers("*.ts", "*.test.ts")).toBe(true);
  });

  test("an unrelated or narrower pattern covers nothing", () => {
    expect(patternCovers("packages/adapters/**", "packages/core/src/**")).toBe(false);
    expect(patternCovers("packages/core/src/*.ts", "packages/core/src/**")).toBe(false);
    expect(patternCovers("src/*/x.ts", "src/**/x.ts")).toBe(false);
    expect(patternCovers("*.test.ts", "*.ts")).toBe(false);
    expect(patternCovers("packages/core/src/domain/*.ts", "packages/core/src/contracts/*.ts")).toBe(
      false,
    );
  });
});

describe("TC-05 a removal no remaining pattern covers is a narrowing", () => {
  test("a removal covered by a remaining broader pattern is not a narrowing", () => {
    const before = map({
      flags: { contract: ["packages/core/src/**", "packages/core/src/domain/*.ts"] },
    });
    const after = map({ flags: { contract: ["packages/core/src/**"] } });
    expect(narrowedPatterns(before, after)).toEqual([]);
  });

  test("an uncovered removal is a narrowing for its own list, and the protected list is a list too", () => {
    const before = map({
      flags: { contract: ["packages/core/src/contracts/**", "packages/core/src/domain/**"] },
      protected: ["packages/core/src/state/**", "packages/core/src/app/**"],
    });
    const after = map({
      flags: { contract: ["packages/core/src/contracts/**"] },
      protected: ["packages/core/src/state/**"],
    });
    expect(narrowedPatterns(before, after)).toEqual([
      {
        flag: "protected-path",
        field: "protected",
        pattern: "packages/core/src/app/**",
      },
      {
        flag: "contract",
        field: "flags.contract",
        pattern: "packages/core/src/domain/**",
      },
    ]);
  });

  test("a change that adds the map or widens it narrows nothing", () => {
    const after = map({
      flags: { contract: ["packages/core/src/contracts/**", "packages/core/src/domain/**"] },
    });
    expect(narrowedPatterns(undefined, after)).toEqual([]);
    expect(narrowedPatterns(map(), after)).toEqual([]);
  });

  test("removing the whole map narrows every pattern it held", () => {
    const narrowings = narrowedPatterns(map(), undefined);
    expect(narrowings.map((narrowing) => narrowing.pattern)).toEqual([
      "packages/core/src/state/**",
      "packages/core/src/contracts/**",
    ]);
  });

  test("the lint rule raises change.map.narrowed with the list as the field and the pattern as the identifier", () => {
    const verdict = checkSurfaceMap({
      read: {
        status: "read",
        base: { ref: "base-sha", map: map({ flags: { contract: ["packages/core/src/**"] } }) },
        head: {
          ref: "head-sha",
          map: map({ flags: { contract: ["packages/core/src/contracts/**"] } }),
        },
      },
      changedPaths: [],
      activeFlags: [],
      signedFlags: [],
    });
    expect(verdict.findings).toHaveLength(1);
    const finding = verdict.findings[0];
    expect(finding?.code).toBe("change.map.narrowed");
    expect(finding?.field).toBe("flags.contract");
    expect(finding?.identifier).toBe("packages/core/src/**");
    expect(finding?.detail).toContain("no remaining pattern");
  });

  test("a covered removal raises nothing even when the map declaration is in the diff", () => {
    const verdict = checkSurfaceMap({
      read: {
        status: "read",
        base: { ref: "base-sha", map: map({ flags: { contract: ["packages/core/src/**"] } }) },
        head: { ref: "head-sha", map: map({ flags: { contract: ["packages/core/**"] } }) },
      },
      changedPaths: [".jaiship/config.yaml"],
      activeFlags: ["protected-path"],
      signedFlags: ["protected-path"],
    });
    expect(verdict.findings).toEqual([]);
  });
});
