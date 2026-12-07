/**
 * TC-32 (AC-32, PROOF-32): the bundle fetch rate is reported against its 10
 * percent target and the served-read amplification stays at or below 5 times the
 * artifact set's bytes. Both are reported targets, never a merge gate.
 */
import { describe, expect, test } from "bun:test";
import type { ContractDocument } from "../../packages/core/src/contracts/index";
import {
  BUNDLE_FETCH_RATE_TARGET,
  computeBundleFetchRate,
  computeBundleMeasures,
  computeDuplicateLineShare,
  computeWordsPerCriterion,
  SERVED_READ_AMPLIFICATION_TARGET,
  servedReadAmplification,
  warningForBundle,
} from "../../packages/core/src/domain/bundle-measures";
import { buildContextBundle } from "../../packages/core/src/domain/context-bundle";

const document: ContractDocument = {
  schemaVersion: "change.contract.v1",
  changeRef: "GH-436",
  revision: 7,
  generatedBy: "test",
  title: "A test change",
  kind: "feature",
  goal: {
    statement: "Serve a bundle to each role",
    docs: "none",
    scope: { in: ["a bundle"], interfaces: [] },
    nonGoals: [],
  },
  criteria: [{ id: "AC-01", type: "example", statement: "the bundle is served" }],
  facts: [],
  decisions: { taken: [], openQuestions: [] },
  proofs: { obligations: [], tests: [] },
  work: {
    phases: [
      {
        id: "PH-02",
        title: "Build the bundle",
        goal: "serve the bundle",
        criteria: ["AC-01"],
        paths: [],
        steps: [],
        verify: [],
        dependsOn: [],
        handsOver: { required: false, nextInputs: [] },
      },
    ],
    commands: [],
  },
  flags: { active: [], removed: [], risks: [] },
};

describe("TC-32 the fetch rate and the amplification are measured", () => {
  test("the fetch rate is folded from the host-local records against 10 percent", () => {
    expect(BUNDLE_FETCH_RATE_TARGET).toBe(10);
    const none = computeBundleFetchRate(["bundle", "bundle", "bundle"]);
    expect(none).toEqual({
      bundles: 3,
      fetches: 0,
      ratePercent: 0,
      targetPercent: 10,
      withinTarget: true,
    });
    const some = computeBundleFetchRate(["bundle", "bundle", "fetch"]);
    expect(some.ratePercent).toBe(50);
    expect(some.withinTarget).toBe(false);
  });

  test("the served-read amplification is at or below 5 for the fixture", () => {
    const bundle = buildContextBundle({
      document,
      role: "coder",
      state: "delivery",
      phase: "PH-02",
      flags: [],
    });
    expect(servedReadAmplification(bundle.measures.bytes, 100_000)).toBeLessThanOrEqual(
      SERVED_READ_AMPLIFICATION_TARGET,
    );
    expect(servedReadAmplification(1_000, 100)).toBe(10);
  });

  test("the measures warn on a duplicated line and on a long criterion", () => {
    const duplicated = { criteria: ["same line", "unique"], facts: ["same line"] };
    expect(computeDuplicateLineShare(duplicated)).toBeGreaterThan(10);
    const statement = Array.from({ length: 45 }, (_, index) => `word${String(index)}`).join(" ");
    expect(computeWordsPerCriterion([{ statement }])).toBe(45);
    const measures = computeBundleMeasures(duplicated, [{ statement }]);
    const warning = warningForBundle(measures, "light", duplicated);
    expect(warning?.measure).toBe("duplicate-line-share");
    const longWords = computeBundleMeasures({ criteria: ["short"] }, [{ statement }]);
    expect(warningForBundle(longWords, "phased", { criteria: ["short"] })?.measure).toBe(
      "words-per-criterion",
    );
  });
});
