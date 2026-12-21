/**
 * TC-03 / TC-04 / TC-05 / TC-06 / TC-11 — the effective-window admission
 * matrix (GH-480; TDR-0091).
 *
 * The production admission seam (`createHarnessAdmission`) resolves the probe
 * once and refuses before any session. The miniature composition below mirrors
 * the dispatch order: a refusal starts no session, an admission starts exactly
 * one, so "zero sessions" and "proceeds to one session" are both observable.
 */
import { describe, expect, test } from "bun:test";
import {
  createHarnessAdmission,
  productionHarnessRegistrations,
} from "../../packages/cli/src/production";
import {
  DEFAULT_HARNESS_MODE,
  HARNESS_SUPPORTED_VERSION_WINDOW,
} from "../../packages/core/src/contracts/index";
import { createPropagationHarness } from "../fixtures/harness/propagation-harness";

const SHIPPED = HARNESS_SUPPORTED_VERSION_WINDOW.minors;
const CONFIGURED = ["2.5", "2.4", "2.3", "2.2"] as const;

type ProbeAnswer =
  | { readonly status: "answered"; readonly stdout: string }
  | { readonly status: "timed-out" }
  | { readonly reject: true };

const probeOf = (answer: ProbeAnswer) => async () => {
  if ("reject" in answer) throw new Error("non-zero exit");
  return answer;
};

const admit = async (input: {
  readonly answer: ProbeAnswer;
  readonly window?: readonly string[];
  readonly origin?: "shipped" | "configured";
}) => {
  const admission = createHarnessAdmission({
    kind: "opencode",
    mode: DEFAULT_HARNESS_MODE,
    versionWindow: input.window ?? SHIPPED,
    versionWindowOrigin: input.origin ?? "shipped",
    registrations: productionHarnessRegistrations,
    versionProbe: probeOf(input.answer),
    now: () => 0,
  });
  const result = await admission();
  const harness = createPropagationHarness({ versionVerdict: "inside", observedVersion: "2.3.2" });
  if (result.ok) {
    const spawned = await harness.port.spawn({
      workItemRef: "GH-480",
      prompt: "synthetic",
      descriptor: { kind: "host", workDirectory: "/synthetic", environment: [] },
    });
    expect(spawned.ok).toBe(true);
  }
  return { result, harness };
};

describe("TC-03 the default refuses 2.4.0 and the declared window admits it", () => {
  test("2.4.0 refuses harness.version.unsupported by default with zero sessions", async () => {
    const { result, harness } = await admit({
      answer: { status: "answered", stdout: "opencode v2.4.0" },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("harness.version.unsupported");
    expect(harness.invocations).toHaveLength(0);
  }, 30_000);

  test("the declared window admits 2.4.0 with origin configured and one session", async () => {
    const { result, harness } = await admit({
      answer: { status: "answered", stdout: "opencode v2.4.0" },
      window: CONFIGURED,
      origin: "configured",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.facts.versionWindow).toEqual([...CONFIGURED]);
    expect(result.facts.versionWindowOrigin).toBe("configured");
    expect(harness.invocations).toHaveLength(1);
  }, 30_000);
});

describe("TC-11 the incident line 2.5.1 is admitted through the declared window", () => {
  test("2.5.1 refuses by default and is admitted with origin configured", async () => {
    const refused = await admit({ answer: { status: "answered", stdout: "opencode v2.5.1" } });
    expect(refused.result.ok).toBe(false);
    if (!refused.result.ok) {
      expect(refused.result.error.code).toBe("harness.version.unsupported");
    }
    expect(refused.harness.invocations).toHaveLength(0);

    const admitted = await admit({
      answer: { status: "answered", stdout: "opencode v2.5.1" },
      window: CONFIGURED,
      origin: "configured",
    });
    expect(admitted.result.ok).toBe(true);
    if (!admitted.result.ok) return;
    expect(admitted.result.facts.versionWindow).toContain("2.5");
    expect(admitted.result.facts.versionWindowOrigin).toBe("configured");
    expect(admitted.harness.invocations).toHaveLength(1);
  }, 30_000);
});

describe("TC-04 a far-ahead major still refuses", () => {
  test("3.0.0 refuses under the shipped default and under the declared window", async () => {
    for (const [label, window, origin] of [
      ["shipped", SHIPPED, "shipped"],
      ["configured", CONFIGURED, "configured"],
    ] as const) {
      const { result, harness } = await admit({
        answer: { status: "answered", stdout: "opencode v3.0.0" },
        window,
        origin,
      });
      expect(result.ok, label).toBe(false);
      if (result.ok) continue;
      expect(result.error.code, label).toBe("harness.version.unsupported");
      expect(harness.invocations, label).toHaveLength(0);
    }
  }, 30_000);
});

describe("TC-05 a below-minimum line still refuses", () => {
  test("2.1.7 refuses under the shipped default and under the declared window", async () => {
    for (const [label, window, origin] of [
      ["shipped", SHIPPED, "shipped"],
      ["configured", CONFIGURED, "configured"],
    ] as const) {
      const { result, harness } = await admit({
        answer: { status: "answered", stdout: "opencode v2.1.7" },
        window,
        origin,
      });
      expect(result.ok, label).toBe(false);
      if (result.ok) continue;
      expect(result.error.code, label).toBe("harness.version.unsupported");
      expect(harness.invocations, label).toHaveLength(0);
    }
  }, 30_000);
});

describe("TC-06 an indeterminate answer stays harness.version.unknown", () => {
  test("off-grammar, timed-out and rejected answers refuse by identity under either origin", async () => {
    const answers: readonly (readonly [string, ProbeAnswer])[] = [
      ["off-grammar", { status: "answered", stdout: "opencode latest" }],
      ["timed-out", { status: "timed-out" }],
      ["rejected", { reject: true }],
    ];
    for (const [answerName, answer] of answers) {
      for (const [origin, window] of [
        ["shipped", SHIPPED],
        ["configured", CONFIGURED],
      ] as const) {
        const { result, harness } = await admit({ answer, window, origin });
        expect(result.ok, `${answerName}/${origin}`).toBe(false);
        if (result.ok) continue;
        expect(result.error.code, `${answerName}/${origin}`).toBe("harness.version.unknown");
        expect(result.error.harness?.observedVersion, `${answerName}/${origin}`).toBeNull();
        expect(result.error.summary ?? "", `${answerName}/${origin}`).not.toContain(
          "harness.versionWindow",
        );
        expect(harness.invocations, `${answerName}/${origin}`).toHaveLength(0);
      }
    }
  }, 30_000);
});
