/**
 * TC-HARNESS-005 (structural half) / TC-HARNESS-004 (constant half) / TC-10 —
 * the shipped window is pinned data and the effective window is the optional
 * typed `harness.versionWindow` key (GH-480; TDR-0091).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PRODUCTION_CATALOG } from "../../packages/core/src/config/catalog";
import {
  HARNESS_SUPPORTED_VERSION_WINDOW,
  HARNESS_VERSION_WINDOW_MAX_MINORS,
  HARNESS_VERSION_WINDOW_MINOR_PATTERN,
  HARNESS_VERSION_WINDOW_ORIGINS,
  HARNESS_VERSION_WINDOW_RULE,
  isHarnessVersionWindow,
} from "../../packages/core/src/contracts/index";
import {
  evaluateHarnessVersion,
  normalizeHarnessVersion,
} from "../../packages/core/src/domain/index";

const ROOT = process.cwd();
const WINDOW_SOURCE = "packages/core/src/domain/harness-version-window.ts";
const CONTRACTS_SOURCE = "packages/core/src/contracts/harness.ts";

describe("TC-HARNESS-005 the pinned window", () => {
  test("the constant is exactly the rule's value at delivery", () => {
    expect([...HARNESS_SUPPORTED_VERSION_WINDOW.minors]).toEqual(["2.3", "2.2"]);
    expect(HARNESS_SUPPORTED_VERSION_WINDOW.rule).toBe(
      "current-minor-at-delivery-plus-one-previous-minor",
    );
    expect(HARNESS_VERSION_WINDOW_RULE).toBe(
      "the current minor line at delivery time plus one previous minor",
    );
  });

  test("the constant carries its revisit note beside the literal", () => {
    const source = readFileSync(join(ROOT, CONTRACTS_SOURCE), "utf8");
    const start = source.indexOf("HARNESS_SUPPORTED_VERSION_WINDOW = {");
    expect(start).toBeGreaterThan(-1);
    const comment = source
      .slice(Math.max(0, start - 900), start)
      .replace(/\*/gu, " ")
      .replace(/\s+/gu, " ");
    expect(comment).toContain("Re-evaluate when the harness minor advances");
    expect(comment).toContain("2.2");
    expect(comment).toContain("2.1");
  });

  test("the typed harness branch declares the optional versionWindow key and the closed grammar", () => {
    const harness = PRODUCTION_CATALOG.harness as unknown as {
      readonly fields: Readonly<Record<string, unknown>>;
    };
    const keys = Object.keys(harness.fields).sort();
    expect(keys).toEqual(["environment", "execution", "kind", "mode", "stores", "versionWindow"]);
    const window = harness.fields.versionWindow as {
      readonly type: string;
      readonly items: { readonly type: string };
    };
    expect(window.type).toBe("array");
    expect(window.items.type).toBe("string");
    expect(HARNESS_VERSION_WINDOW_ORIGINS).toEqual(["shipped", "configured"]);
    expect(HARNESS_VERSION_WINDOW_MAX_MINORS).toBe(16);
    for (const accepted of ["2.5", "12.3", "999.999"]) {
      expect(HARNESS_VERSION_WINDOW_MINOR_PATTERN.test(accepted), accepted).toBe(true);
    }
    for (const refused of ["2", "2.5.1", "v2.5", "2.x", ""]) {
      expect(HARNESS_VERSION_WINDOW_MINOR_PATTERN.test(refused), refused).toBe(false);
    }
  });

  test("one contracts-tier predicate owns the whole window rule", () => {
    expect(isHarnessVersionWindow([...HARNESS_SUPPORTED_VERSION_WINDOW.minors])).toBe(true);
    expect(isHarnessVersionWindow(Array.from({ length: 16 }, (_, index) => `2.${index}`))).toBe(
      true,
    );
    const refused: readonly unknown[] = [
      [],
      "2.5",
      Array.from({ length: 17 }, (_, index) => `2.${index}`),
      ["2"],
      ["2.5.1"],
      ["v2.5"],
      ["2.5", "2.5"],
      [2.5],
    ];
    for (const value of refused) {
      expect(isHarnessVersionWindow(value), JSON.stringify(value)).toBe(false);
    }
  });

  test("the window module reads no configuration and no ambient value", () => {
    const source = readFileSync(join(ROOT, WINDOW_SOURCE), "utf8");
    expect(source).not.toContain("process.env");
    expect(source).not.toContain("#config/");
    expect(source).not.toContain("ConfigValue");
    expect(source).not.toContain("readFileSync");
  });

  test("widening the window data flips an out-of-window line (V-18) and unbounded data accepts (V-19)", () => {
    expect(normalizeHarnessVersion("opencode v2.4.0")).toBe("2.4.0");
    expect(evaluateHarnessVersion("opencode v2.4.0").verdict).toBe("outside");
    expect(evaluateHarnessVersion("opencode v2.4.0", ["2.4", "2.3", "2.2"]).verdict).toBe("inside");
    expect(evaluateHarnessVersion("opencode v9.9.9").verdict).toBe("outside");
    expect(evaluateHarnessVersion("opencode v9.9.9", ["9.9"]).verdict).toBe("inside");
  });
});
