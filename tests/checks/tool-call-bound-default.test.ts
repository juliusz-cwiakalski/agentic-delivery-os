/**
 * AC-05 / PROOF-05 / TC-04 — the declared default `lane.tool-call-bound`
 * exceeds the measured full-battery duration by at least a 2x margin, and a
 * value of 0 disables the bound.
 *
 * Deterministic and offline: it reads the declared catalog default, the shipped
 * defaults layer, the measured duration recorded in the affected-file map, and
 * the pure over-bound rule. It never reads a live store or runs a harness.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  LANE_BRANCH,
  LANE_DEFAULTS,
  PRODUCTION_CATALOG,
  resolveLaneSettings,
} from "../../packages/core/src/config/catalog";
import { defaultsFor } from "../../packages/core/src/config/defaults";
import { evaluateDispatchToolCallBound } from "../../packages/core/src/domain/dispatch-tool-call";

const ROOT = process.cwd();
const DECLARED_DEFAULT_MS = 2_700_000;

/** The measured first full battery run recorded in the affected-file map. */
const measuredFullBatteryMs = (): number => {
  const text = readFileSync(join(ROOT, "scripts", "gate", "affected-tests.yaml"), "utf8");
  const match = /1\s*187\s*336/.exec(text);
  if (match === null) throw new Error("the measured full-battery duration is not recorded");
  return 1_187_336;
};

const minimalLane = (extra: Record<string, unknown> = {}) => ({
  lane: { "liveness-interval": 30_000, "restart-budget": 3, ...extra },
});

describe("TC-04 the declared default exceeds the measured full battery", () => {
  test("the catalog declares a numeric tool-call-bound field", () => {
    expect(LANE_BRANCH.fields["tool-call-bound"]).toEqual({ type: "number" });
  });

  test("the declared default is 2,700,000 ms and is at least 2x the measured battery", () => {
    const measured = measuredFullBatteryMs();
    expect(LANE_DEFAULTS.toolCallBoundMs).toBe(DECLARED_DEFAULT_MS);
    expect(LANE_DEFAULTS.toolCallBoundMs).toBeGreaterThan(2 * measured);
  });

  test("the shipped defaults layer carries the same value as the declaration", () => {
    const defaults = defaultsFor(PRODUCTION_CATALOG);
    const lane = defaults.lane as Record<string, unknown>;
    expect(lane["tool-call-bound"]).toBe(LANE_DEFAULTS.toolCallBoundMs);
    expect(lane["tool-call-bound"]).toBe(DECLARED_DEFAULT_MS);
  });
});

describe("TC-04 the resolved bound defaults and disables", () => {
  test("an absent key resolves to the declared default", () => {
    const resolved = resolveLaneSettings(minimalLane());
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.value.toolCallBoundMs).toBe(DECLARED_DEFAULT_MS);
  });

  test("a declared 0 resolves to a disabled bound that never fires", () => {
    const resolved = resolveLaneSettings(minimalLane({ "tool-call-bound": 0 }));
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.value.toolCallBoundMs).toBe(0);
    const decision = evaluateDispatchToolCallBound({
      runningCall: {
        tool: "bash",
        startedAt: "2026-12-06T00:00:00.000Z",
        commandLine: "npm test -- --watch",
      },
      boundMs: resolved.value.toolCallBoundMs,
      nowIso: "2026-12-07T00:00:00.000Z",
    });
    expect(decision.decision).toBe("disabled");
  });

  test("a negative or fractional bound is refused at the config boundary", () => {
    for (const value of [-1, 1.5]) {
      const resolved = resolveLaneSettings(minimalLane({ "tool-call-bound": value }));
      expect(resolved.ok).toBe(false);
      if (resolved.ok) continue;
      expect(resolved.error.code).toBe("config.value.invalid");
    }
  });
});
