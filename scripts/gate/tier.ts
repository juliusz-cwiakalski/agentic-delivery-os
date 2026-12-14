#!/usr/bin/env bun
/**
 * The declared fast tier's one runner (GH-520 PH-03; DEC-04, DEC-05).
 *
 * Reads the repository's `verify.tiers` declaration, projects it through the
 * same closed step table and pure projection the `verify gate-run` verb uses,
 * and runs each declared argv in order. No caller token reaches argv: the tier
 * name is the only input and it is validated against the closed vocabulary.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gateTierPlan, resolveVerifyTiers, type GateTierId } from "@delivery-os/core";
import { parse as parseYaml } from "yaml";

const CONFIG_PATH = ".jaiship/config.yaml";

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const fail = (detail: string): number => {
  process.stderr.write(`tier.ts: ${detail}\n`);
  return 1;
};

const main = (): number => {
  const requested = process.argv[2];
  if (requested !== "fast" && requested !== "full") {
    return fail("usage: bun run scripts/gate/tier.ts <fast|full>");
  }
  const tier: GateTierId = requested;
  let document: unknown;
  try {
    document = parseYaml(readFileSync(join(process.cwd(), CONFIG_PATH), "utf8"));
  } catch (error) {
    return fail(error instanceof Error ? error.message : "the configuration is unreadable");
  }
  const verify = isRecord(document) ? document.verify : undefined;
  const rawTiers = isRecord(verify) ? verify.tiers : undefined;
  const tiers = resolveVerifyTiers(rawTiers);
  if (!tiers.ok) return fail(tiers.detail);
  if (!tiers.declared) return fail("verify.tiers is not declared");
  const plan = gateTierPlan(tiers.value, tier);
  if (!plan.ok) return fail(plan.detail);
  let totalMs = 0;
  for (const step of plan.plan) {
    const started = performance.now();
    const [file, ...args] = step.argv;
    if (file === undefined) return fail(`step ${step.identifier} declares no argv`);
    const result = spawnSync(file, args, { cwd: process.cwd(), stdio: "inherit" });
    const durationMs = Math.round(performance.now() - started);
    totalMs += durationMs;
    const exitCode = result.status ?? 1;
    process.stdout.write(`step ${step.identifier} exit=${String(exitCode)} ${String(durationMs)}ms\n`);
    if (exitCode !== 0) return exitCode;
  }
  process.stdout.write(`tier ${tier} total ${String(totalMs)}ms\n`);
  return 0;
};

process.exitCode = main();
