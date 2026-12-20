/**
 * TC-LICREG-020, 021, 028, 029 — CI bindingness, topology, and dependency
 * surface guards for the license gate. The workflow itself stays untouched.
 */
import { describe, expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import {
  scanText as scanBindingness,
  validate as validateBindingness,
} from "../../scripts/checks/ci-bindingness";
import { validate as validateSupplyChain } from "../../scripts/checks/ci-supply-chain";
import { BASH_JOBS, TS_JOBS, validate as validateTopology } from "../../scripts/checks/ci-topology";
import { validate as validateScriptSurface } from "../../scripts/checks/script-surface";

const ROOT = process.cwd();
const CI_PATH = ".github/workflows/ci.yml";
const LICENSE_JOB = "ts-license-audit";
const PINNED_CHECK =
  // Re-pinned (GH-408 plan phase 4): the prose vocabulary scan joined the
  // aggregate chain beside the code fence, between check:forbidden-literals
  // and check:namespace-tree.
  "pnpm lint && pnpm format:check && pnpm typecheck && bun run scripts/checks/changeset-precheck.ts && pnpm test && pnpm check:boundaries && bun run scripts/checks/allowlist-tripwire.ts && pnpm check:memory && pnpm check:forbidden-literals && bun run scripts/checks/new-code-naming.ts && pnpm check:vocabulary-prose && pnpm check:namespace-tree && bun run scripts/checks/id-prefix-register.ts && bun run scripts/checks/harness-seat-binding.ts && bun run scripts/checks/prompt-conformance.ts && bun run scripts/checks/v1-frontmatter.ts && bun run scripts/checks/help-guide-coverage.ts && bun run scripts/checks/contract-schema-examples.ts && bun run scripts/checks/surface-map.ts && bun run scripts/checks/retired-phase-callers.ts && bun run scripts/checks/exports-parity.ts";

type WorkflowJob = {
  permissions?: Record<string, unknown>;
  steps?: Array<{ run?: string }>;
  "timeout-minutes"?: unknown;
};
type Workflow = { jobs?: Record<string, WorkflowJob> };

const jobBlock = (text: string, jobId: string): string => {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line === `  ${jobId}:`);
  if (start < 0) return "";
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^ {2}[a-z0-9-]+:\s*$/.test(lines[index] as string)) {
      end = index;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
};

const gitShow = (path: string): string => {
  try {
    return execFileSync("git", ["show", `origin/main-tools:${path}`], {
      cwd: ROOT,
      encoding: "utf8",
    });
  } catch {
    throw new Error(
      `origin/main-tools is unavailable; fetch the base branch before reading ${path}`,
    );
  }
};

const gitDiffNames = (...paths: string[]): string[] => {
  let output: string;
  try {
    output = execFileSync(
      "git",
      ["diff", "--name-only", "origin/main-tools...HEAD", "--", ...paths],
      {
        cwd: ROOT,
        encoding: "utf8",
      },
    );
  } catch {
    throw new Error(
      `origin/main-tools is unavailable; fetch the base branch before diffing ${paths.join(" ")}`,
    );
  }
  return output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
};

describe("license CI binding", () => {
  test("TC-LICREG-020 ts-license-audit is present, unmodified, and binding", () => {
    const text = readFileSync(join(ROOT, CI_PATH), "utf8");
    const workflow = parseYaml(text) as Workflow;
    const jobs = workflow.jobs ?? {};
    const job = jobs[LICENSE_JOB];
    if (!job) throw new Error(`${LICENSE_JOB} job is missing from ${CI_PATH}`);

    const runs = (job.steps ?? [])
      .map((step) => step.run)
      .filter((run): run is string => typeof run === "string");
    expect(runs).toContain("bun run scripts/checks/license-audit.ts");
    expect(job.permissions?.contents).toBe("read");
    expect(job["timeout-minutes"]).toBeUndefined();

    const block = jobBlock(text, LICENSE_JOB);
    for (const bypass of ["continue-on-error", "|| true", "set +e", "if: always()", "exit 0"]) {
      expect(block, `${LICENSE_JOB} contains ${bypass}`).not.toContain(bypass);
    }

    const baseBlock = jobBlock(gitShow(CI_PATH), LICENSE_JOB);
    expect(baseBlock.length).toBeGreaterThan(0);
    expect(block).toBe(baseBlock);

    expect(TS_JOBS.filter((jobId) => jobId === LICENSE_JOB).length).toBe(1);
    expect(TS_JOBS).toContain(LICENSE_JOB);
    expect(Object.keys(jobs).sort()).toEqual([...TS_JOBS, ...BASH_JOBS].sort());

    expect(scanBindingness(text)).toEqual([]);

    const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(manifest.scripts.check).toBe(PINNED_CHECK);
  }, 30_000);

  test("TC-LICREG-021 CI topology, bindingness, supply-chain, and surface invariants are green", () => {
    expect(validateTopology(ROOT)).toEqual([]);
    expect(validateBindingness(ROOT)).toEqual([]);
    expect(validateSupplyChain(ROOT)).toEqual([]);
    expect(validateScriptSurface(ROOT)).toEqual([]);

    for (const script of ["ci-topology", "ci-bindingness", "ci-supply-chain", "script-surface"]) {
      const result = spawnSync("bun", ["run", join(ROOT, `scripts/checks/${script}.ts`)], {
        cwd: ROOT,
        encoding: "utf8",
      });
      expect(result.status, `${script}: ${result.stderr ?? ""}`).toBe(0);
    }
  }, 30_000);

  test("TC-LICREG-028 dependency surface matches the supply-chain invariant", () => {
    // Tree invariant instead of a base-diff: the supply-chain check owns the
    // pin/dependency surface, and a diff against a moving base branch is only
    // meaningful at the PR that introduced it.
    expect(validateSupplyChain(ROOT)).toEqual([]);
  }, 30_000);

  test("TC-LICREG-029 license-audit coverage never shrinks", () => {
    // Tree invariant: the audit suite must keep at least the coverage floor
    // reached when the registry hardening landed (23 tests) and must never
    // disable tests. A base-diff title comparison cannot hold once the base
    // branch advances past the delivery that introduced it.
    const delivered = readFileSync(join(ROOT, "tests/checks/license-audit.test.ts"), "utf8");
    const titles = [...delivered.matchAll(/\btest\("([^"]+)"/g)].map((match) => match[1]);
    expect(titles.length).toBeGreaterThanOrEqual(23);
    expect(delivered).not.toContain("test.skip");
    expect(delivered).not.toContain("test.only");
  }, 30_000);
});
