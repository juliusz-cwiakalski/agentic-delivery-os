/**
 * TC-PSCAN-005 / help coverage — both deterministic scans are wired into CI and
 * the aggregate gate so later prompt or guide edits cannot drift.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const ROOT = process.cwd();
const ci = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
  readonly scripts: Readonly<Record<string, string>>;
};
const GH665_EVIDENCE_PATH =
  "doc/changes/2026-12/2026-12-24--GH-665--required-ci-fan-in/ci-fan-in-evidence.md";
const gh665BranchDecision = (): "a" | "b" => {
  const match = /branch decision:\s*\(([ab])\)/i.exec(
    readFileSync(join(ROOT, GH665_EVIDENCE_PATH), "utf8"),
  );
  const token = match?.[1]?.toLowerCase();
  if (token !== "a" && token !== "b") throw new Error("GH-665 branch decision is missing");
  return token;
};

describe("ci checks wiring", () => {
  test("CI runs the aggregate gate that includes both scans", () => {
    expect(ci).toContain("pnpm check");
    expect(ci).toContain("scripts/checks/prompt-conformance.ts");
    expect(ci).toContain("scripts/checks/help-guide-coverage.ts");
    expect(manifest.scripts.check).toContain("scripts/checks/prompt-conformance.ts");
    expect(manifest.scripts.check).toContain("scripts/checks/help-guide-coverage.ts");
  });

  test("both scans have a dedicated script and a test suite", () => {
    expect(manifest.scripts["check:prompt"]).toContain("prompt-conformance");
    expect(manifest.scripts["check:help"]).toContain("help-guide-coverage");
    for (const file of [
      "tests/checks/prompt-conformance.test.ts",
      "tests/checks/prompt-conformance-mutants.test.ts",
      "tests/checks/help-guide-coverage.test.ts",
      "tests/checks/help-guide-coverage-mutants.test.ts",
    ]) {
      expect(readFileSync(join(ROOT, file), "utf8").length).toBeGreaterThan(0);
    }
  });

  test("the prose vocabulary scan rides the aggregate gate and has its suite", () => {
    expect(manifest.scripts.check).toContain("pnpm check:vocabulary-prose");
    expect(manifest.scripts["check:vocabulary-prose"]).toBe(
      "bun run scripts/checks/vocabulary-prose.ts",
    );
    expect(
      readFileSync(join(ROOT, "tests/checks/vocabulary-prose.test.ts"), "utf8").length,
    ).toBeGreaterThan(0);
  });

  test("the identifier lint rides the aggregate gate and the ts-invariants job", () => {
    const command = "bun run scripts/checks/id-prefix-register.ts";
    expect(manifest.scripts.check).toContain(command);
    expect(ci).toContain(command);
    for (const file of [
      "scripts/checks/id-prefix-register.ts",
      "scripts/checks/id-prefix/register-loader.ts",
      "tests/checks/id-prefix-register-mutants.test.ts",
      "tests/checks/id-prefix-register-binding.test.ts",
    ]) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
    expect(ci).toContain("ts-invariants:");
    expect(ci).toContain("ts-test:");
    expect(manifest.scripts.check).toContain("pnpm test");
  });
});

describe("GH-422 seat-binding invariant wiring", () => {
  const COMMAND = "bun run scripts/checks/harness-seat-binding.ts";

  test("the check rides the aggregate gate and the ts-invariants job as its own step", () => {
    expect(manifest.scripts.check).toContain(COMMAND);
    expect(ci).toContain(COMMAND);
    expect(ci).toContain("name: Verify the committed seat-binding block");
    expect(existsSync(join(ROOT, "scripts/checks/harness-seat-binding.ts"))).toBe(true);
    for (const file of [
      "tests/checks/harness-seat-binding-invariant.test.ts",
      "tests/structure/harness-seat-binding-config.test.ts",
      "tests/structure/harness-seat-binding-roster.test.ts",
    ]) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
  });
});

describe("GH-418 V1-frontmatter invariant wiring", () => {
  const COMMAND = "bun run scripts/checks/v1-frontmatter.ts";

  test("the check rides the aggregate gate and the ts-invariants job as its own step", () => {
    expect(manifest.scripts.check).toContain(COMMAND);
    expect(ci).toContain(COMMAND);
    expect(ci).toContain("name: Verify definition files are wholly V2");
    expect(existsSync(join(ROOT, "scripts/checks/v1-frontmatter.ts"))).toBe(true);
    for (const file of [
      "tests/checks/v1-frontmatter.test.ts",
      "tests/checks/agent-declaration-surface.test.ts",
      "tests/checks/agent-resolution-fixture.test.ts",
    ]) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
  });
});

type WorkflowJob = {
  readonly name?: string;
  readonly if?: unknown;
};

type CiWorkflow = {
  readonly on?: {
    readonly push?: { readonly branches?: readonly string[] };
    readonly pull_request?: { readonly branches?: readonly string[] };
  };
  readonly concurrency?: { readonly group?: unknown; readonly ["cancel-in-progress"]?: unknown };
  readonly jobs?: Readonly<Record<string, WorkflowJob>>;
};

const CI_GROUP = "${{ github.workflow }}-${{ github.head_ref || github.ref_name }}";
const CI_CANCEL =
  "${{ !(github.ref == 'refs/heads/main' || github.ref == 'refs/heads/main-tools') }}";

/** The declared cancellation rule, evaluated for one ref (the expression's meaning). */
const cancels = (ref: string): boolean =>
  !(ref === "refs/heads/main" || ref === "refs/heads/main-tools");

describe("GH-520 CI run dedupe", () => {
  const workflow = parse(ci) as CiWorkflow;

  test("one head-keyed group dedupes a push and a pull_request of one branch", () => {
    expect(workflow.concurrency?.group).toBe(CI_GROUP);
    expect(workflow.concurrency?.["cancel-in-progress"]).toBe(CI_CANCEL);
    expect(cancels("refs/heads/main")).toBe(false);
    expect(cancels("refs/heads/main-tools")).toBe(false);
    expect(cancels("refs/heads/feat/GH-520/gate-outcome")).toBe(true);
    expect(cancels("refs/pull/520/merge")).toBe(true);
  });

  test("the triggers and the branch-aware job set keep their posture", () => {
    expect(workflow.on?.push?.branches).toEqual(["main", "main-tools", "feat/**", "fix/**"]);
    expect(workflow.on?.pull_request?.branches).toEqual(["main", "main-tools"]);
    const branch = gh665BranchDecision();
    const jobs = Object.entries(workflow.jobs ?? {});
    expect(jobs).toHaveLength(branch === "a" ? 27 : 26);
    if (branch === "b") expect(workflow.jobs?.["ts-fan-in"]).toBeUndefined();
    for (const [jobId, job] of jobs) {
      expect(typeof job.name, jobId).toBe("string");
      expect(job.name?.length ?? 0, jobId).toBeGreaterThan(0);
      if (branch === "a" && jobId === "ts-fan-in") {
        // GH-665 branch (a): the only declared completion condition that runs
        // when a dependency fails.
        expect(job.if, jobId).toBe("always()");
      } else {
        // No job-level event condition: every other job runs on both triggers.
        expect(job.if, jobId).toBeUndefined();
      }
    }
  });
});
