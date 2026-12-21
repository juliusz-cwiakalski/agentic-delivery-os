/**
 * TC-ECON-070 — the lane configuration keys own their defaults and semantics.
 * TC-ECON-071 — invalid lane configuration reuses the existing identities.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ERROR_TABLE } from "../../packages/core/src/contracts/index";
import {
  PRODUCTION_CATALOG,
  resolveConfig,
  resolveLaneSettings,
} from "../../packages/core/src/index";
import {
  BUDGET_SOURCE,
  CI_WAIT_LONG_SOURCE,
  CI_WAIT_SHORT_SOURCE,
  CI_WAIT_ZERO_SOURCE,
  DISABLE_PEAK_PAUSING_SOURCE,
  DISABLE_WORKTREES_SOURCE,
  ENABLE_PEAK_PAUSING_SOURCE,
  INVALID_LANE_CASES,
  laneSource,
  MAX_LANES_SOURCE,
  VALID_LANE_SOURCE,
  ZERO_BUDGET_SOURCE,
} from "../fixtures/config/lane";

const ROOT = process.cwd();

const resolveLane = (sources?: Parameters<typeof resolveConfig>[0]) => {
  const resolved = resolveConfig(sources);
  if (!resolved.ok) return { ok: false as const, error: resolved.error };
  const lane = resolveLaneSettings(resolved.value.values, resolved.value.origins);
  return lane.ok
    ? {
        ok: true as const,
        lane: lane.value,
        origins: resolved.value.origins,
        values: resolved.value.values,
      }
    : { ok: false as const, error: lane.error };
};

describe("TC-ECON-070 the lane keys own their defaults and semantics", () => {
  test("an absent branch resolves 30000 ms and 3 restarts with defaults origins", () => {
    const resolved = resolveLane();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.lane).toEqual({
      livenessIntervalMs: 30000,
      restartBudget: 3,
      maxConcurrentLanes: 1,
      minPaidBalancePerLane: 0,
      ciWaitMs: 1800000,
      resumeStartBoundMs: 120000,
      provisioningBoundMs: 120000,
      environmentalLoadThreshold: 4,
      environmentalCoolDownMs: 300000,
    });
    expect(resolved.origins["lane.liveness-interval"]).toMatchObject({ layer: "defaults" });
    expect(resolved.origins["lane.restart-budget"]).toMatchObject({ layer: "defaults" });
  });

  test("explicit values resolve with their source origins", () => {
    const resolved = resolveLane({ sources: [VALID_LANE_SOURCE] });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.lane).toEqual({
      livenessIntervalMs: 15000,
      restartBudget: 5,
      maxConcurrentLanes: 1,
      minPaidBalancePerLane: 0,
      ciWaitMs: 1800000,
      resumeStartBoundMs: 120000,
      provisioningBoundMs: 120000,
      environmentalLoadThreshold: 4,
      environmentalCoolDownMs: 300000,
    });
    expect(resolved.origins["lane.liveness-interval"]).toMatchObject({
      layer: "repository-committed",
      file: "fixtures/repository-committed.yaml",
    });
    expect(resolved.origins["lane.restart-budget"]).toMatchObject({
      layer: "repository-committed",
    });
  });

  test("the key paths are the declared spellings with units", () => {
    const resolved = resolveLane();
    if (!resolved.ok) return;
    expect(Object.hasOwn(resolved.values, "lane")).toBe(true);
    const branch = resolved.values.lane as Record<string, unknown>;
    expect(Object.keys(branch).sort()).toEqual([
      "ci-wait",
      "environmental-cool-down",
      "environmental-load-threshold",
      "liveness-interval",
      "max-concurrent-lanes",
      "min-paid-balance-per-lane",
      "provisioning-bound",
      "restart-budget",
      "resume-start-bound",
    ]);
    expect(PRODUCTION_CATALOG.lane.type).toBe("object");
  });

  test("the interval is policy data: no scheduler is started and the module stays pure", () => {
    const resolved = resolveLane();
    if (!resolved.ok) return;
    const policy = { cadenceMs: resolved.lane.livenessIntervalMs };
    expect(policy.cadenceMs).toBe(30000);
    const catalog = readFileSync(join(ROOT, "packages/core/src/config/catalog.ts"), "utf8");
    for (const token of ["setInterval", "setTimeout", "node:timers"]) {
      expect(catalog).not.toContain(token);
    }
  });

  test("each default is declared once in the defaults layer and nowhere else", () => {
    const defaults = readFileSync(join(ROOT, "packages/core/src/config/defaults.ts"), "utf8");
    expect(defaults.match(/"liveness-interval": 30000/g)).toHaveLength(1);
    expect(defaults.match(/"restart-budget": 3/g)).toHaveLength(1);
    const catalog = readFileSync(join(ROOT, "packages/core/src/config/catalog.ts"), "utf8");
    expect(catalog).not.toContain('"liveness-interval": 30000');
    expect(catalog).not.toContain('"restart-budget": 3');
  });

  test("the existing configuration suites' keys keep their values and origins", () => {
    const resolved = resolveLane();
    if (!resolved.ok) return;
    expect(resolved.origins.harness?.layer).toBe("defaults");
    expect(resolved.origins.commit?.layer).toBe("defaults");
    expect(resolved.origins.merge?.layer).toBe("defaults");
  });

  test("the peak-pausing exception is unset by default and resolves only when true", () => {
    const absent = resolveLane();
    if (!absent.ok) return;
    expect(absent.lane.disablePeakPausing).toBeUndefined();
    expect(absent.origins["lane.disable-peak-pausing"]).toBeUndefined();

    const enabled = resolveLane({ sources: [ENABLE_PEAK_PAUSING_SOURCE] });
    expect(enabled.ok).toBe(true);
    if (!enabled.ok) return;
    expect(enabled.lane.disablePeakPausing).toBeUndefined();

    const disabled = resolveLane({ sources: [DISABLE_PEAK_PAUSING_SOURCE] });
    expect(disabled.ok).toBe(true);
    if (!disabled.ok) return;
    expect(disabled.lane.disablePeakPausing).toBe(true);
    expect(disabled.origins["lane.disable-peak-pausing"]).toMatchObject({
      layer: "repository-committed",
    });
  });
});

describe("TC-ECON-071 invalid lane configuration reuses existing identities", () => {
  for (const invalid of INVALID_LANE_CASES) {
    test(`${invalid.id} classifies ${invalid.code}`, () => {
      const resolved = resolveLane({ sources: [laneSource(invalid.lane)] });
      if (resolved.ok) {
        // The semantic layer catches integer-domain violations the schema admits.
        expect(invalid.key).not.toBe("lane");
        return;
      }
      expect(resolved.error.kind).toBe("config");
      expect(resolved.error.code).toBe(invalid.code);
    });
  }

  test("integer-domain invalid values classify at the declared key", () => {
    for (const invalid of INVALID_LANE_CASES.filter((entry) => entry.key.includes("."))) {
      const resolved = resolveLane({ sources: [laneSource(invalid.lane)] });
      expect(resolved.ok, invalid.id).toBe(false);
      if (resolved.ok) continue;
      expect(resolved.error.code, invalid.id).toBe("config.value.invalid");
      expect(resolved.error.key, invalid.id).toBe(invalid.key);
    }
  });

  test("no new configuration identity is added to the error table", () => {
    expect(ERROR_TABLE.filter((entry) => entry.domainKind === "config")).toHaveLength(10);
  });

  test("invalid input never silently falls back to the default", () => {
    const resolved = resolveLane({ sources: [laneSource(INVALID_LANE_CASES[9]!.lane)] });
    expect(resolved.ok).toBe(false);
  });

  test("budget 0 is valid (not in the invalid matrix) and a valid control resolves", () => {
    const zero = resolveLane({ sources: [ZERO_BUDGET_SOURCE] });
    expect(zero.ok).toBe(true);
    if (!zero.ok) return;
    expect(zero.lane.restartBudget).toBe(0);
    const control = resolveLane({ sources: [VALID_LANE_SOURCE] });
    expect(control.ok).toBe(true);
    if (!control.ok) return;
    expect(control.lane.restartBudget).toBe(5);
    expect(control.lane.livenessIntervalMs).toBe(15000);
  });
});

/* ------------------------------------------------------------------------- */
/* GH-412 — the four additive `lane.*` keys and the worktree guard           */
/* (TC-LANEBUDGET-004 validation arms, TC-LANECAP-007 validation arms 1, 3,   */
/* 5 and 6). The composed arms are phase 3's.                                 */
/* ------------------------------------------------------------------------- */

const GH412_INVALID_IDS = [
  "max-concurrent-zero",
  "max-concurrent-negative",
  "max-concurrent-non-integer",
  "min-paid-balance-negative",
  "min-paid-balance-non-integer",
  "paid-balance-negative",
  "paid-balance-non-integer",
  "ci-wait-negative",
  "ci-wait-non-integer",
  "worktree-guard",
] as const;

describe("TC-LANEBUDGET-004 the four lane keys validate and default as declared", () => {
  test("each invalid value is config.value.invalid naming its own key", () => {
    for (const id of GH412_INVALID_IDS) {
      const entry = INVALID_LANE_CASES.find((candidate) => candidate.id === id);
      expect(entry, id).toBeDefined();
      if (entry === undefined) continue;
      const resolved = resolveLane({ sources: [laneSource(entry.lane)] });
      expect(resolved.ok, id).toBe(false);
      if (resolved.ok) continue;
      expect(resolved.error.code, id).toBe("config.value.invalid");
      expect(resolved.error.key, id).toBe(entry.key);
    }
  });

  test("the shipped defaults are cap 1, floor 0, balance absent and CI wait 1800000", () => {
    const resolved = resolveLane();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.lane.maxConcurrentLanes).toBe(1);
    expect(resolved.lane.minPaidBalancePerLane).toBe(0);
    expect(Object.hasOwn(resolved.lane, "paidBalance")).toBe(false);
    expect(resolved.lane.ciWaitMs).toBe(1800000);
    expect(resolved.origins["lane.max-concurrent-lanes"]).toMatchObject({ layer: "defaults" });
    expect(resolved.origins["lane.min-paid-balance-per-lane"]).toMatchObject({ layer: "defaults" });
    expect(resolved.origins["lane.ci-wait"]).toMatchObject({ layer: "defaults" });
    expect(resolved.origins["lane.paid-balance"]).toBeUndefined();
  });

  test("each additive default is declared once and derived from LANE_DEFAULTS", () => {
    const defaults = readFileSync(join(ROOT, "packages/core/src/config/defaults.ts"), "utf8");
    const catalog = readFileSync(join(ROOT, "packages/core/src/config/catalog.ts"), "utf8");
    // The literals live once, in the catalogue's LANE_DEFAULTS; the defaults
    // layer derives from them and declares no second copy.
    expect(catalog.match(/maxConcurrentLanes: 1/g)).toHaveLength(1);
    expect(catalog.match(/minPaidBalancePerLane: 0/g)).toHaveLength(1);
    expect(catalog.match(/ciWaitMs: 1_800_000/g)).toHaveLength(1);
    expect(defaults).toContain("LANE_DEFAULTS.maxConcurrentLanes");
    expect(defaults).toContain("LANE_DEFAULTS.minPaidBalancePerLane");
    expect(defaults).toContain("LANE_DEFAULTS.ciWaitMs");
    expect(defaults).not.toContain('"paid-balance"');
  });

  test("the cap, floor and CI wait accept their valid controls", () => {
    const cap = resolveLane({ sources: [MAX_LANES_SOURCE] });
    expect(cap.ok).toBe(true);
    if (cap.ok) expect(cap.lane.maxConcurrentLanes).toBe(3);

    const budget = resolveLane({ sources: [BUDGET_SOURCE] });
    expect(budget.ok).toBe(true);
    if (budget.ok) {
      expect(budget.lane.minPaidBalancePerLane).toBe(7);
      expect(budget.lane.paidBalance).toBe(0);
    }

    for (const [name, source] of [
      ["zero", CI_WAIT_ZERO_SOURCE],
      ["one", CI_WAIT_SHORT_SOURCE],
      ["long", CI_WAIT_LONG_SOURCE],
    ] as const) {
      const resolved = resolveLane({ sources: [source] });
      expect(resolved.ok, name).toBe(true);
    }
  });

  test("the four key spellings are the declared ones and carry no reserved word", () => {
    const resolved = resolveLane();
    if (!resolved.ok) return;
    expect(Object.keys(resolved.values.lane as Record<string, unknown>).sort()).toEqual([
      "ci-wait",
      "environmental-cool-down",
      "environmental-load-threshold",
      "liveness-interval",
      "max-concurrent-lanes",
      "min-paid-balance-per-lane",
      "provisioning-bound",
      "restart-budget",
      "resume-start-bound",
    ]);
    for (const key of GH412_INVALID_IDS) {
      expect(key).not.toContain("project");
    }
  });
});

describe("TC-LANECAP-007 the worktree guard fails closed at configuration validation", () => {
  test("arm A is refused at lane.max-concurrent-lanes in the delivered ConfigFailure shape", () => {
    const entry = INVALID_LANE_CASES.find((candidate) => candidate.id === "worktree-guard");
    expect(entry).toBeDefined();
    if (entry === undefined) return;
    const resolved = resolveLane({ sources: [laneSource(entry.lane)] });
    expect(resolved.ok).toBe(false);
    if (resolved.ok) return;
    expect(resolved.error).toMatchObject({
      kind: "config",
      code: "config.value.invalid",
      key: "lane.max-concurrent-lanes",
    });
    expect(Object.hasOwn(resolved.error, "detail")).toBe(false);
  });

  test("arm B: cap 1 with worktrees disabled still resolves as today", () => {
    const resolved = resolveLane({ sources: [DISABLE_WORKTREES_SOURCE] });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.lane.maxConcurrentLanes).toBe(1);
    expect(resolved.lane.disableWorktrees).toBe(true);
  });

  test("arm C: cap 2 with worktrees enabled resolves", () => {
    const resolved = resolveLane({ sources: [MAX_LANES_SOURCE] });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.lane.maxConcurrentLanes).toBe(3);
    expect(resolved.lane.disableWorktrees).toBeUndefined();
  });

  test("the guard is validation, never a warning or a silent coercion to 1", () => {
    const entry = INVALID_LANE_CASES.find((candidate) => candidate.id === "worktree-guard");
    if (entry === undefined) return;
    const resolved = resolveLane({ sources: [laneSource(entry.lane)] });
    expect(resolved.ok).toBe(false);
    const catalog = readFileSync(join(ROOT, "packages/core/src/config/catalog.ts"), "utf8");
    expect(catalog).not.toContain("console.warn");
    expect(catalog).not.toContain("process.emitWarning");
  });
});

/* ------------------------------------------------------------------------- */
/* GH-596 — lane.environmental-load-threshold and lane.environmental-cool-down */
/* (AC-05, DEC-04). Defaults 4 and 300000, explicit overrides, validation, and */
/* .jaiship/config.yaml untouched.                                            */
/* ------------------------------------------------------------------------- */

describe("GH-596 TC-10 environmental load threshold and cool-down lane keys", () => {
  test("absent declarations resolve defaults 4 and 300000 with defaults origins", () => {
    const resolved = resolveLane();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.lane.environmentalLoadThreshold).toBe(4);
    expect(resolved.lane.environmentalCoolDownMs).toBe(300000);
    expect(resolved.origins["lane.environmental-load-threshold"]).toMatchObject({
      layer: "defaults",
    });
    expect(resolved.origins["lane.environmental-cool-down"]).toMatchObject({ layer: "defaults" });
  });

  test("explicit declarations override the defaults with their source origins", () => {
    const resolved = resolveLane({
      sources: [
        laneSource({
          "liveness-interval": 30000,
          "restart-budget": 3,
          "environmental-load-threshold": 2.5,
          "environmental-cool-down": 60000,
        }),
      ],
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.lane.environmentalLoadThreshold).toBe(2.5);
    expect(resolved.lane.environmentalCoolDownMs).toBe(60000);
    expect(resolved.origins["lane.environmental-load-threshold"]).toMatchObject({
      layer: "repository-committed",
    });
    expect(resolved.origins["lane.environmental-cool-down"]).toMatchObject({
      layer: "repository-committed",
    });
  });

  test("the shipped defaults live once in LANE_DEFAULTS and the defaults layer derives them", () => {
    const catalog = readFileSync(join(ROOT, "packages/core/src/config/catalog.ts"), "utf8");
    const defaults = readFileSync(join(ROOT, "packages/core/src/config/defaults.ts"), "utf8");
    expect(catalog.match(/environmentalLoadThreshold: 4/g)).toHaveLength(1);
    expect(catalog.match(/environmentalCoolDownMs: 300_000/g)).toHaveLength(1);
    expect(defaults).toContain("LANE_DEFAULTS.environmentalLoadThreshold");
    expect(defaults).toContain("LANE_DEFAULTS.environmentalCoolDownMs");
    expect(defaults).not.toContain('"environmental-load-threshold": 4');
    expect(defaults).not.toContain('"environmental-cool-down": 300000');
  });

  test("invalid threshold or cool-down values are config.value.invalid naming the key", () => {
    const invalid = [
      { key: "lane.environmental-load-threshold", lane: { "environmental-load-threshold": 0 } },
      { key: "lane.environmental-load-threshold", lane: { "environmental-load-threshold": -1 } },
      { key: "lane.environmental-cool-down", lane: { "environmental-cool-down": 0 } },
      { key: "lane.environmental-cool-down", lane: { "environmental-cool-down": -1 } },
      { key: "lane.environmental-cool-down", lane: { "environmental-cool-down": 1.5 } },
    ] as const;
    for (const entry of invalid) {
      const resolved = resolveLane({ sources: [laneSource(entry.lane)] });
      expect(resolved.ok, entry.key).toBe(false);
      if (resolved.ok) continue;
      expect(resolved.error.code, entry.key).toBe("config.value.invalid");
      expect(resolved.error.key, entry.key).toBe(entry.key);
    }
  });

  test("the repository's .jaiship/config.yaml stays untouched and names neither key", () => {
    const configPath = join(ROOT, ".jaiship/config.yaml");
    const before = readFileSync(configPath, "utf8");
    const resolved = resolveLane();
    expect(resolved.ok).toBe(true);
    const after = readFileSync(configPath, "utf8");
    expect(after).toBe(before);
    expect(after).not.toContain("environmental-load-threshold");
    expect(after).not.toContain("environmental-cool-down");
  });
});
