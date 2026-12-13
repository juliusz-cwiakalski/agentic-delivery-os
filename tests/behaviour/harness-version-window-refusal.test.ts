/**
 * TC-07 — the outside refusal content and the row hint (GH-480; AC-06).
 *
 * The `harness.version.unsupported` summary stays one line, bounds every
 * caller-supplied value through `boundedSummaryValue` at the existing
 * `PROFILE_SUMMARY_MAX_CHARS = 64`, and names the observed version, every
 * effective minor, the key and an exact edit example. The error-table row's
 * remediation hint states the admission path, and the envelope detail keeps its
 * four closed members.
 */
import { describe, expect, test } from "bun:test";
import {
  DEFAULT_HARNESS_MODE,
  ERROR_TABLE,
  HARNESS_SUPPORTED_VERSION_WINDOW,
} from "../../packages/core/src/contracts/index";
import {
  boundedSummaryValue,
  harnessFactsRefusal,
  PROFILE_SUMMARY_MAX_CHARS,
  type ProductionHarnessFacts,
} from "../../packages/cli/src/production";

const SHIPPED = HARNESS_SUPPORTED_VERSION_WINDOW.minors;
const CONFIGURED = ["2.5", "2.4", "2.3", "2.2"] as const;
const EDIT_EXAMPLE = 'versionWindow: ["2.5", "2.4", "2.3", "2.2"]';

const outsideFacts = (input: {
  readonly observedVersion: string;
  readonly window: readonly string[];
  readonly origin: "shipped" | "configured";
}): ProductionHarnessFacts => ({
  kind: "opencode",
  observedVersion: input.observedVersion,
  versionVerdict: "outside",
  mode: DEFAULT_HARNESS_MODE,
  versionWindow: input.window,
  versionWindowOrigin: input.origin,
});

const HINT = ERROR_TABLE.find(
  (entry) => entry.code === "harness.version.unsupported",
)?.remediationHint;

describe("TC-07 the outside summary is one bounded actionable line", () => {
  test("it names the observed version, every effective minor, the key and an exact edit", () => {
    for (const [window, origin] of [
      [SHIPPED, "shipped"],
      [CONFIGURED, "configured"],
    ] as const) {
      const refusal = harnessFactsRefusal(
        outsideFacts({ observedVersion: "2.4.0", window, origin }),
      );
      expect(refusal?.code).toBe("harness.version.unsupported");
      const summary = refusal?.summary ?? "";
      expect(summary).not.toContain("\n");
      expect(summary).not.toContain("\r");
      expect(summary).toContain("2.4.0");
      for (const minor of window) expect(summary, minor).toContain(minor);
      expect(summary).toContain("harness.versionWindow");
      expect(summary).toContain(EDIT_EXAMPLE);
    }
  });

  test("each caller-supplied value is bounded by boundedSummaryValue at 64 characters", () => {
    const raw = `2.4.0${"\n".repeat(1)}${"x".repeat(200)}`;
    const bounded = boundedSummaryValue(raw);
    expect(bounded.length).toBeLessThanOrEqual(PROFILE_SUMMARY_MAX_CHARS);
    expect(bounded).not.toContain("\n");
    const refusal = harnessFactsRefusal(
      outsideFacts({ observedVersion: raw, window: SHIPPED, origin: "shipped" }),
    );
    const summary = refusal?.summary ?? "";
    expect(summary).not.toContain("\n");
    expect(summary).toContain(bounded);
    expect(summary).not.toContain(raw);
    expect(boundedSummaryValue(EDIT_EXAMPLE)).toBe(EDIT_EXAMPLE);
  });

  test("the error-table row hint states the admission path", () => {
    expect(HINT).toBeDefined();
    expect(HINT ?? "").toContain("harness.versionWindow");
    expect(HINT ?? "").toContain("repository-local");
  });

  test("the refusal details stay inside the four-member slot", () => {
    const refusal = harnessFactsRefusal(
      outsideFacts({ observedVersion: "3.0.0", window: CONFIGURED, origin: "configured" }),
    );
    const detail = refusal?.harness;
    expect(detail).toEqual({
      kind: "opencode",
      observedVersion: "3.0.0",
      versionVerdict: "outside",
    });
    for (const key of Object.keys(detail ?? {})) {
      expect(["kind", "observedVersion", "versionVerdict", "mode"]).toContain(key);
    }
    expect(detail === undefined ? true : Object.hasOwn(detail, "versionWindow")).toBe(false);
  });
});

describe("TC-07 an indeterminate answer never produces the outside summary", () => {
  test("it refuses harness.version.unknown with no fabricated version and no key text", () => {
    for (const [window, origin] of [
      [SHIPPED, "shipped"],
      [CONFIGURED, "configured"],
    ] as const) {
      const refusal = harnessFactsRefusal({
        kind: "opencode",
        observedVersion: null,
        versionVerdict: "indeterminate",
        mode: DEFAULT_HARNESS_MODE,
        versionWindow: window,
        versionWindowOrigin: origin,
      });
      expect(refusal?.code).toBe("harness.version.unknown");
      expect(refusal?.harness?.observedVersion).toBeNull();
      expect(refusal?.summary ?? "").not.toContain("harness.versionWindow");
      expect(refusal?.summary ?? "").not.toContain("outside");
    }
  });
});
