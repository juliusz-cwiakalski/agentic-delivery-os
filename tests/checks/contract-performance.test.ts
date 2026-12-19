/**
 * TC-NFR-006 — the observed p50/p95 are recorded with the reference-runner
 * fingerprint, and the deterministic structural halves are exact assertions that
 * never depend on host timing (GH-435 NFR-7, RSK-5).
 */
import { describe, expect, test } from "bun:test";
import { deriveChangedLiterals, runPreflight } from "@delivery-os/core";
import {
  baseValue,
  CHANGE_REF,
  canonical,
  createPreflightHarness,
  DECLARED_PATH,
  KNOWN_GATE,
} from "../fixtures/contract/preflight/harness";

const SAMPLES = 200;
const PREFLIGHT_BUDGET_MS = 60_000;

/** The reference runner's fingerprint: named, never assumed. */
const fingerprint = (): string =>
  [
    `bun ${Bun.version}`,
    `node ${process.versions.node}`,
    `cpus ${String(navigator.hardwareConcurrency)}`,
    `platform ${process.platform}`,
  ].join("; ");

const percentile = (samples: readonly number[], fraction: number): number => {
  const sorted = [...samples].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[index] ?? 0;
};

describe("TC-NFR-006 the observed p95 is recorded with its environment and the structural halves are exact", () => {
  test("the observed p95 is recorded with its environment and the structural halves are exact", async () => {
    const literals = deriveChangedLiterals({
      declaredPaths: ["packages/core/src/domain/preflight.ts"],
      diff: ["tests/behaviour/preflight-pass.test.ts", "doc/spec/features/feature-capsule.md"],
    });
    // R-3: the literal search reads one file per literal, and the walk count is
    // exact: one search per literal, never a no-op placeholder.
    let walks = 0;
    const harness = createPreflightHarness({
      literals,
      searchLiteral: () => {
        walks += 1;
        return {
          occurrences: [],
          filesRead: 1,
          truncated: false,
          skippedOversized: 0,
          unreadable: [],
        };
      },
    });
    try {
      // A warm-up run precedes the measurement.
      await runPreflight(harness.runtime, CHANGE_REF);

      // 1. The observed p50/p95 over the reference tree.
      const samples: number[] = [];
      for (let run = 0; run < SAMPLES; run += 1) {
        const started = performance.now();
        const outcome = await runPreflight(harness.runtime, CHANGE_REF);
        samples.push(performance.now() - started);
        expect(outcome.ok).toBe(true);
      }
      const p50 = percentile(samples, 0.5);
      const p95 = percentile(samples, 0.95);
      // eslint-disable-next-line no-console -- the observation is the artifact
      console.log(
        `preflight: samples=${String(SAMPLES)} p50=${p50.toFixed(2)}ms p95=${p95.toFixed(2)}ms budget=${String(PREFLIGHT_BUDGET_MS)}ms runner=${fingerprint()}`,
      );
      expect(samples).toHaveLength(SAMPLES);

      // 2. The structural halves are exact, and they pass whatever the host time.
      walks = 0;
      const outcome = await runPreflight(harness.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      const checks = outcome.report.checks;
      expect(checks.map((check) => check.id)).toEqual([
        "citations",
        "versions",
        "commands",
        "literals",
        "gates",
        "obligations",
        "impact",
        "typed-block",
      ]);
      // One path and one anchor, one version, three cited commands, two literals,
      // one gate, two criteria and no typed block (declared absent).
      expect(checks[0]?.checked).toBe(1);
      expect(checks[1]?.checked).toBe(1);
      expect(checks[2]?.checked).toBe(3);
      // The literal count is the derived set's size, whatever it derives, and
      // one literal is exactly one injected file read (R-3).
      expect(checks[3]?.checked).toBe(literals.length);
      expect(walks).toBe(literals.length);
      expect(checks[4]?.checked).toBe(1);
      expect(checks[5]?.checked).toBe(2);
      expect(checks[6]?.id).toBe("impact");
      expect(checks[6]?.status).toBe("skipped");
      expect(checks[7]?.id).toBe("typed-block");
      expect(checks[7]?.status).toBe("skipped");
      expect(outcome.report.counts.checked).toBe(
        checks.reduce((sum, check) => sum + check.checked, 0),
      );
      expect(outcome.report.counts.misses).toBe(0);

      // 3. A wall-clock breach is a recorded observation, never a failure and
      //    never a skip: the budget comparison is reported, not asserted.
      if (p95 > PREFLIGHT_BUDGET_MS) {
        // eslint-disable-next-line no-console -- a breach names the runner
        console.log(
          `preflight p95 breach: observed=${p95.toFixed(2)}ms budget=${String(PREFLIGHT_BUDGET_MS)}ms runner=${fingerprint()}`,
        );
      }
      expect(typeof p95).toBe("number");
    } finally {
      harness.dispose();
    }
  });
});

/**
 * GH-595 TC-04 — the structural 30-phase case. It runs at least 20 samples
 * through the in-memory harness, asserts non-negative integer durationMs on
 * every check and cited command, computes and logs the command, runner
 * fingerprint, per-check and per-command p50/p95 split, remainder and each
 * sample's preflight duration excluding summed cited command durations and the
 * per-check duration sum. It asserts no host wall-clock bound in CI and is
 * explicitly distinct from the PROOF-05 manual idle reference-tree measurement.
 */
const THIRTY_PHASE_SAMPLES = 20;
const THIRTY_PHASE_SAMPLE_COMMAND = "bun test tests/checks/contract-performance.test.ts";

const thirtyPhaseValue = (): Record<string, unknown> => {
  const value = baseValue();
  const work = value.work;
  if (typeof work !== "object" || work === null) throw new Error("the fixture work is absent");
  const commandNames = ["suite", "probe-a", "probe-b"] as const;
  const commands = commandNames.map((name) => ({
    name,
    spec: {
      argv: ["bun", "test", `tests/behaviour/${name}.test.ts`],
      cwd: ".",
      origin: "author",
      expect: { exit: 0 },
    },
  }));
  const phases = Array.from({ length: 30 }, (_, index) => {
    const number = index + 1;
    const id = `PH-${String(number).padStart(2, "0")}`;
    const previous = `PH-${String(number - 1).padStart(2, "0")}`;
    return {
      id,
      title: `Deliver structural preflight fixture phase ${String(number)}`,
      goal: `the structural fixture phase ${String(number)} lands`,
      criteria: ["AC-01", "AC-02"],
      paths: [DECLARED_PATH],
      steps: [],
      verify: [{ cite: commandNames[index % commandNames.length] }, { gate: KNOWN_GATE }],
      dependsOn: number === 1 ? [] : [previous],
      handover: { required: false, nextInputs: [] },
    };
  });
  return {
    ...value,
    work: {
      ...work,
      commands,
      phases,
    },
  };
};

describe("GH-595 TC-04 the 30-phase structural preflight fixture logs its split without a wall-clock assertion", () => {
  test("at least 20 samples report per-check and per-command durationMs, split, remainder and exclusion arithmetic", async () => {
    const value = thirtyPhaseValue();
    const phases = (value.work as { readonly phases?: readonly unknown[] } | undefined)?.phases;
    expect(phases).toHaveLength(30);
    const contract = canonical(value);
    expect(contract).toContain("PH-30");
    const harness = createPreflightHarness({ contract, nowMs: () => performance.now() });
    try {
      const sampleDurations: number[] = [];
      const excludedDurations: number[] = [];
      const remainders: number[] = [];
      const checkDurations = new Map<string, number[]>();
      const commandDurations = new Map<string, number[]>();
      let citedCommandCount = 0;
      let timedOutCommandCount = 0;

      for (let sample = 0; sample < THIRTY_PHASE_SAMPLES; sample += 1) {
        const started = performance.now();
        const outcome = await runPreflight(harness.runtime, CHANGE_REF);
        const elapsed = performance.now() - started;
        expect(outcome.ok).toBe(true);
        const report = outcome.report;
        expect(report.checks).toHaveLength(8);
        let checkSum = 0;
        for (const check of report.checks) {
          expect(check.disposition).toBe("re-run");
          expect(Number.isInteger(check.durationMs)).toBe(true);
          expect(check.durationMs ?? -1).toBeGreaterThanOrEqual(0);
          const duration = check.durationMs ?? 0;
          checkSum += duration;
          const samples = checkDurations.get(check.id) ?? [];
          samples.push(duration);
          checkDurations.set(check.id, samples);
        }
        let commandSum = 0;
        for (const command of report.commands) {
          expect(Number.isInteger(command.durationMs)).toBe(true);
          expect(command.durationMs ?? -1).toBeGreaterThanOrEqual(0);
          const duration = command.durationMs ?? 0;
          commandSum += duration;
          const key = command.argv.join(" ");
          const samples = commandDurations.get(key) ?? [];
          samples.push(duration);
          commandDurations.set(key, samples);
          if (command.outcome === "failed" && /timeout/i.test(command.result)) {
            timedOutCommandCount += 1;
          }
        }
        citedCommandCount = report.commands.length;
        expect(citedCommandCount).toBeGreaterThanOrEqual(30);
        const excluded = Math.max(0, elapsed - commandSum);
        const remainder = Math.max(0, elapsed - commandSum - checkSum);
        expect(Number.isFinite(excluded)).toBe(true);
        expect(excluded).toBeGreaterThanOrEqual(0);
        expect(Number.isFinite(remainder)).toBe(true);
        expect(remainder).toBeGreaterThanOrEqual(0);
        sampleDurations.push(elapsed);
        excludedDurations.push(excluded);
        remainders.push(remainder);
      }

      const checkSplit = [...checkDurations.entries()]
        .sort(([left], [right]) => left.localeCompare(right, "en"))
        .map(
          ([id, samples]) =>
            `${id}:p50=${percentile(samples, 0.5).toFixed(3)}ms,p95=${percentile(samples, 0.95).toFixed(3)}ms`,
        )
        .join(",");
      const commandSplit = [...commandDurations.entries()]
        .sort(([left], [right]) => left.localeCompare(right, "en"))
        .map(
          ([key, samples]) =>
            `${key}:p50=${percentile(samples, 0.5).toFixed(3)}ms,p95=${percentile(samples, 0.95).toFixed(3)}ms`,
        )
        .join(",");
      // eslint-disable-next-line no-console -- the structural observation is the artifact
      console.log(
        `gh595-preflight-structural: samples=${String(THIRTY_PHASE_SAMPLES)} command="${THIRTY_PHASE_SAMPLE_COMMAND}" runner=${fingerprint()} phases=30 citedCommands=${String(citedCommandCount)} perCheck=[${checkSplit}] perCommand=[${commandSplit}] sampleP50=${percentile(sampleDurations, 0.5).toFixed(3)}ms sampleP95=${percentile(sampleDurations, 0.95).toFixed(3)}ms excludedCommandsP50=${percentile(excludedDurations, 0.5).toFixed(3)}ms excludedCommandsP95=${percentile(excludedDurations, 0.95).toFixed(3)}ms remainderP50=${percentile(remainders, 0.5).toFixed(3)}ms remainderP95=${percentile(remainders, 0.95).toFixed(3)}ms timedOut=${String(timedOutCommandCount)} scope=in-memory-structural-distinct-from-PROOF-05-manual-idle-reference-tree-measurement`,
      );

      // No host wall-clock bound is asserted in CI: the values are logged
      // observations only, distinct from the manual reference-tree measurement.
      expect(sampleDurations).toHaveLength(THIRTY_PHASE_SAMPLES);
      expect(typeof percentile(sampleDurations, 0.95)).toBe("number");
      expect(typeof percentile(excludedDurations, 0.95)).toBe("number");
      expect(typeof percentile(remainders, 0.95)).toBe("number");
    } finally {
      harness.dispose();
    }
  });
});
