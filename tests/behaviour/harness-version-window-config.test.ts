/**
 * TC-02 — the AC-07 table: every declared `harness.versionWindow` input row
 * resolves or refuses exactly as declared, including the 16-entry bound, the
 * closed minor grammar, the duplicate rule and the `CI=true` skip of the
 * repository-local layer (GH-480; TDR-0091).
 *
 * The resolver rows are pure over resolved values and origins. The CI row
 * resolves the facts a skipped layer leaves behind; the acquisition rule itself
 * is proven by the configuration-layer suites (TC-CONFIG-003, TC-ROOT-004).
 */
import { describe, expect, test } from "bun:test";
import {
  PRODUCTION_CATALOG,
  resolveConfig,
  resolveHarnessSettings,
} from "../../packages/core/src/config/index";
import { defaultsFor } from "../../packages/core/src/config/defaults";
import type { ConfigValue } from "../../packages/core/src/contracts/index";
import { CONFIGURED_WINDOW } from "../fixtures/harness/version";

const baseValues = (): Record<string, ConfigValue> =>
  defaultsFor(PRODUCTION_CATALOG) as unknown as Record<string, ConfigValue>;

/** One repository-local origin for the declared key. */
const ORIGINS = {
  "harness.versionWindow": {
    layer: "repository-local",
    file: ".jaiship/config.local.yaml",
    line: 1,
  },
} as const;

/** The defaults with one declared `harness.versionWindow` value. */
const withWindow = (value: unknown): Record<string, ConfigValue> => {
  const values = baseValues();
  const harness = values.harness as Record<string, unknown>;
  values.harness = { ...harness, versionWindow: value as ConfigValue };
  return values;
};

describe("TC-02 the AC-07 window resolution table", () => {
  test("no key resolves the shipped minors in order with origin shipped", () => {
    const shipped = resolveHarnessSettings(baseValues());
    expect(shipped.ok).toBe(true);
    if (!shipped.ok) return;
    expect(shipped.value.versionWindow).toEqual({
      minors: ["2.3", "2.2"],
      origin: "shipped",
    });
  });

  test("a declared list resolves in order with origin configured", () => {
    const configured = resolveHarnessSettings(withWindow([...CONFIGURED_WINDOW]), ORIGINS);
    expect(configured.ok).toBe(true);
    if (!configured.ok) return;
    expect(configured.value.versionWindow).toEqual({
      minors: [...CONFIGURED_WINDOW],
      origin: "configured",
    });
  });

  test("the 16-entry bound is inclusive", () => {
    const sixteen = Array.from({ length: 16 }, (_, index) => `2.${index}`);
    const resolved = resolveHarnessSettings(withWindow(sixteen), ORIGINS);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.value.versionWindow.minors).toEqual(sixteen);
    expect(resolved.value.versionWindow.origin).toBe("configured");
  });

  const REFUSED: readonly (readonly [string, unknown, string])[] = [
    ["W-03", [], "an empty list"],
    ["W-04", Array.from({ length: 17 }, (_, index) => `2.${index}`), "17 entries"],
    ["W-05", "2.5", "a non-array value"],
    ["W-06", ["2"], "a two-part entry"],
    ["W-07", ["2.5.1"], "a three-part entry"],
    ["W-08", ["v2.5"], "a prefixed entry"],
    ["W-09", ["2.5", "2.5"], "a duplicate entry"],
    ["W-10", [2.5], "a non-string entry"],
  ];

  test("every invalid row refuses config.value.invalid naming harness.versionWindow", () => {
    for (const [id, value, note] of REFUSED) {
      const refused = resolveHarnessSettings(withWindow(value), ORIGINS);
      expect(refused.ok, `${id}: ${note}`).toBe(false);
      if (refused.ok) continue;
      expect(refused.error.code, `${id}: ${note}`).toBe("config.value.invalid");
      expect(refused.error.key, `${id}: ${note}`).toBe("harness.versionWindow");
    }
  });
});

describe("TC-02 the CI=true skip of the repository-local layer", () => {
  test("a skipped repository-local layer contributes no key and the shipped default resolves", () => {
    // The acquisition layer's CI rule (the repository-local overlay is skipped
    // as `ci-disabled` and opened zero times under `CI=true`) is proven by the
    // configuration-layer suites (TC-CONFIG-003, TC-ROOT-004); this row proves
    // the resolver over the resulting facts: the skipped layer supplies no
    // values, so the absent-key default resolves with origin shipped.
    const resolved = resolveConfig({
      sources: [],
      skipped: [{ layer: "repository-local", reason: "ci-disabled" }],
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.value.skippedLayers).toContainEqual({
      layer: "repository-local",
      reason: "ci-disabled",
    });
    const harness = resolved.value.values.harness as Record<string, unknown>;
    expect(harness.versionWindow).toBeUndefined();

    const settings = resolveHarnessSettings(resolved.value.values, resolved.value.origins);
    expect(settings.ok).toBe(true);
    if (!settings.ok) return;
    expect(settings.value.versionWindow).toEqual({
      minors: ["2.3", "2.2"],
      origin: "shipped",
    });
  });
});
