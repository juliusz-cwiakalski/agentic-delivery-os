#!/usr/bin/env bun
/**
 * The declared fast tier's one runner (GH-520 PH-03; DEC-04, DEC-05).
 *
 * Reads the repository's `verify.tiers` declaration, projects it through the
 * same closed step table and pure projection the `verify gate-run` verb uses,
 * and runs each declared argv in order. No caller token reaches argv: the tier
 * name is the only input and it is validated against the closed vocabulary.
 * The exported `runTier` seam accepts injected config facts, a step runner, a
 * clock and a resource recorder/sink for tests; production uses the real spawn
 * path and reads the configured `resources` branch before any step.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import {
  gateTierPlan,
  resolveVerifyTiers,
} from "../../packages/core/src/domain/index";
import type { GateTierId } from "../../packages/core/src/contracts/index";
import {
  configureGateSpanRecorder,
  epochNowMs,
  type GateResourceSink,
  type GateResourceSampler,
  type GateSpanIdFactory,
  type GateSpanRecorder,
} from "./resource-spans";

const CONFIG_PATH = ".jaiship/config.yaml";

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** One step's spawn outcome; argv is always the declared vector. */
export type TierStepRunResult = {
  readonly exitCode: number;
};

/** The injectable step runner; production wires the real spawnSync path. */
export type TierStepRunner = (input: {
  readonly argv: readonly string[];
  readonly stepId: string;
  readonly cwd: string;
  readonly tier: GateTierId;
}) => TierStepRunResult | Promise<TierStepRunResult>;

/** The exported tier seam options; every effect is injected. */
export type RunTierOptions = {
  readonly cwd?: string;
  /** A config file path override (relative to cwd or absolute). */
  readonly configPath?: string;
  /** A parsed config document override; skips the file read. */
  readonly configDocument?: unknown;
  readonly spawnStep?: TierStepRunner;
  readonly clock?: () => number;
  readonly sink?: GateResourceSink;
  readonly sampler?: GateResourceSampler;
  /** An already-built recorder; used only when resolved config is enabled. */
  readonly recorder?: GateSpanRecorder;
  readonly newSpanId?: GateSpanIdFactory;
  readonly changeRef?: string;
  readonly headSha?: string;
  /** Production inherits child output; tests may keep the real spawn quiet. */
  readonly stepOutput?: "inherit" | "ignore";
  readonly write?: (line: string) => void;
  readonly writeError?: (line: string) => void;
};

/** One declared step's outcome and measured duration. */
export type TierStepOutcome = {
  readonly identifier: string;
  readonly exitCode: number;
  readonly durationMs: number;
};

/** The tier run outcome consumed by the CLI and the overhead proof. */
export type TierRunOutcome = {
  readonly exitCode: number;
  readonly totalMs: number;
  readonly steps: readonly TierStepOutcome[];
};

const defaultWrite = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

const defaultWriteError = (line: string): void => {
  process.stderr.write(`${line}\n`);
};

/**
 * Run one declared tier. Off or unset resources create no recorder and start
 * no sampler; an invalid resources branch refuses before any step spawns.
 */
export const runTier = async (
  tier: GateTierId,
  options: RunTierOptions = {},
): Promise<TierRunOutcome> => {
  const cwd = options.cwd ?? process.cwd();
  const write = options.write ?? defaultWrite;
  const writeError = options.writeError ?? defaultWriteError;
  const fail = (detail: string): TierRunOutcome => {
    writeError(`tier.ts: ${detail}`);
    return { exitCode: 1, totalMs: 0, steps: [] };
  };

  let document: unknown;
  if (options.configDocument !== undefined) {
    document = options.configDocument;
  } else {
    const configAbsolute =
      options.configPath === undefined
        ? join(cwd, CONFIG_PATH)
        : resolve(cwd, options.configPath);
    try {
      document = parseYaml(readFileSync(configAbsolute, "utf8"));
    } catch (error) {
      return fail(
        error instanceof Error ? error.message : "the configuration is unreadable",
      );
    }
  }
  const verify = isRecord(document) ? document.verify : undefined;
  const rawTiers = isRecord(verify) ? verify.tiers : undefined;
  const tiers = resolveVerifyTiers(rawTiers);
  if (!tiers.ok) return fail(tiers.detail);
  if (!tiers.declared) return fail("verify.tiers is not declared");
  const plan = gateTierPlan(tiers.value, tier);
  if (!plan.ok) return fail(plan.detail);

  const clock = options.clock ?? epochNowMs;
  const readNow = (): number | undefined => {
    try {
      const now = clock();
      return Number.isFinite(now) ? now : undefined;
    } catch {
      return undefined;
    }
  };
  const setup = configureGateSpanRecorder({
    values: document,
    clock,
    cwd,
    ...(options.changeRef === undefined ? {} : { changeRef: options.changeRef }),
    productionWiring: options.recorder === undefined,
    ...(options.sink === undefined ? {} : { sink: options.sink }),
    ...(options.sampler === undefined ? {} : { sampler: options.sampler }),
    ...(options.newSpanId === undefined ? {} : { newSpanId: options.newSpanId }),
  });
  if (!setup.ok) {
    return fail(`${setup.error.code} at ${setup.error.key}`);
  }
  const recorder = setup.active
    ? (options.recorder ?? setup.recorder)
    : undefined;
  const changeRef = setup.changeRef ?? options.changeRef ?? "unknown-change";
  const headSha = options.headSha ?? setup.headSha;
  const gateId = "tier";
  const runStartedAtMs = readNow();
  const gateHandle = recorder?.begin({
    kind: "gate",
    changeRef,
    gateId,
    ...(headSha === undefined ? {} : { headSha }),
    tier,
    ...(runStartedAtMs === undefined ? {} : { startedAtMs: runStartedAtMs }),
  });
  const finishGate = (): void => {
    if (gateHandle === undefined) return;
    const endedAtMs = readNow();
    gateHandle.finish(endedAtMs === undefined ? null : endedAtMs);
  };

  const spawnStep: TierStepRunner =
    options.spawnStep ??
    ((input) => {
      const [file, ...args] = input.argv;
      if (file === undefined) return { exitCode: 1 };
      const result = spawnSync(file, args, {
        cwd: input.cwd,
        stdio: options.stepOutput ?? "inherit",
      });
      return { exitCode: result.status ?? 1 };
    });

  let totalMs = 0;
  const steps: TierStepOutcome[] = [];
  for (const step of plan.plan) {
    const startedAtMs = readNow();
    const stepHandle = recorder?.begin({
      kind: "gate-step",
      changeRef,
      gateId,
      ...(headSha === undefined ? {} : { headSha }),
      tier,
      ...(gateHandle === undefined ? {} : { parentSpanId: gateHandle.spanId }),
      stepId: step.identifier,
      ...(startedAtMs === undefined ? {} : { startedAtMs }),
    });
    const result = await spawnStep({
      argv: step.argv,
      stepId: step.identifier,
      cwd,
      tier,
    });
    const endedAtMs = readNow();
    stepHandle?.finish(endedAtMs === undefined ? null : endedAtMs);
    const durationMs =
      startedAtMs !== undefined && endedAtMs !== undefined
        ? Math.round(Math.max(0, endedAtMs - startedAtMs))
        : 0;
    totalMs += durationMs;
    steps.push({ identifier: step.identifier, exitCode: result.exitCode, durationMs });
    write(`step ${step.identifier} exit=${String(result.exitCode)} ${String(durationMs)}ms`);
    if (result.exitCode !== 0) {
      finishGate();
      return { exitCode: result.exitCode, totalMs, steps };
    }
  }
  finishGate();
  write(`tier ${tier} total ${String(totalMs)}ms`);
  return { exitCode: 0, totalMs, steps };
};

const main = async (): Promise<number> => {
  const requested = process.argv[2];
  if (requested !== "fast" && requested !== "full") {
    process.stderr.write("tier.ts: usage: bun run scripts/gate/tier.ts <fast|full>\n");
    return 1;
  }
  const tier: GateTierId = requested;
  const outcome = await runTier(tier);
  return outcome.exitCode;
};

if (import.meta.main) {
  process.exitCode = await main();
}
