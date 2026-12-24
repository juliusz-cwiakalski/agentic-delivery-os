/**
 * GH-604 AC-08 / PROOF-08 / TC-08 — the CI wiring enforcing that the existing
 * ts-test job names every registered STORE_IMPLEMENTATIONS entry in a store
 * conformance step before `pnpm test` and runs the conformance suite there
 * (DEC-05). The job set, triggers and permissions keep their posture, and a
 * mutated step name omitting a registered implementation fails by name.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { STORE_IMPLEMENTATIONS } from "../fixtures/state/store-implementations";

const ROOT = process.cwd();
const CI_PATH = ".github/workflows/ci.yml";
const SUITE_PATH = "tests/behaviour/store-conformance.test.ts";
const STEP_NAME_PREFIX = "Store conformance suite";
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

type Step = {
  readonly name?: string;
  readonly run?: string;
  readonly uses?: string;
  readonly "continue-on-error"?: unknown;
};

type Job = {
  readonly steps?: readonly Step[];
  readonly permissions?: Readonly<Record<string, unknown>>;
  readonly "continue-on-error"?: unknown;
};

type Workflow = {
  readonly on?: Readonly<Record<string, unknown>>;
  readonly jobs?: Readonly<Record<string, Job>>;
};

const parseWorkflow = (text: string): Workflow => parse(text) as Workflow;

export const storeConformanceStepIndexOf = (steps: readonly Step[]): number =>
  steps.findIndex(
    (step) => typeof step.name === "string" && step.name.startsWith(STEP_NAME_PREFIX),
  );

export const pnpmTestStepIndexOf = (steps: readonly Step[]): number =>
  steps.findIndex((step) => (step.run ?? "").trim() === "pnpm test");

export const pnpmBuildStepIndexOf = (steps: readonly Step[]): number =>
  steps.findIndex((step) => (step.run ?? "").trim() === "pnpm build");

/** Registered implementation names the store conformance step name omits. */
export const stepNameViolations = (
  stepName: string,
  implementations: readonly string[],
): string[] =>
  implementations
    .filter((name) => !stepName.includes(name))
    .map((name) => `store conformance step name omits implementation ${name}`);

const stepRunViolations = (run: string): string[] => {
  const violations: string[] = [];
  if (!/\bbun test\b/u.test(run)) violations.push("store conformance step must invoke bun test");
  if (!/--timeout\s+\d+/u.test(run)) {
    violations.push("store conformance step must pass --timeout before the suite path");
  }
  if (!run.includes(SUITE_PATH)) {
    violations.push(`store conformance step must invoke ${SUITE_PATH}`);
  }
  if (run.includes("|| true") || run.includes("--no-verify")) {
    violations.push("store conformance step must not carry a bypass");
  }
  return violations;
};

/** Every wiring violation of the live workflow against the registry names. */
export const workflowViolations = (
  workflow: Workflow,
  implementations: readonly string[],
): string[] => {
  const job = workflow.jobs?.["ts-test"];
  if (job === undefined) return ["ci.yml: ts-test job is missing"];
  if (job["continue-on-error"] === true) return ["ts-test: job must not be advisory"];
  const steps = job.steps ?? [];
  const conformanceIndex = storeConformanceStepIndexOf(steps);
  if (conformanceIndex < 0) return ["ts-test: named store conformance step is missing"];
  const violations: string[] = [];
  const pnpmIndex = pnpmTestStepIndexOf(steps);
  if (pnpmIndex < 0) violations.push("ts-test: pnpm test step is missing");
  if (pnpmIndex >= 0 && conformanceIndex > pnpmIndex) {
    violations.push("ts-test: store conformance step must precede the pnpm test step");
  }
  const step = steps[conformanceIndex];
  if (step === undefined) return [...violations, "ts-test: store conformance step is absent"];
  violations.push(...stepNameViolations(step.name ?? "", implementations));
  violations.push(...stepRunViolations((step.run ?? "").trim()));
  if (step["continue-on-error"] === true) {
    violations.push("ts-test: store conformance step must not be advisory");
  }
  const preceding = conformanceIndex > 0 ? steps[conformanceIndex - 1] : undefined;
  const precedingRun = (preceding?.run ?? "").trim();
  if (
    preceding === undefined ||
    precedingRun !== "pnpm build" ||
    preceding["continue-on-error"] === true ||
    precedingRun.includes("|| true") ||
    precedingRun.includes("--no-verify")
  ) {
    violations.push(
      "ts-test: store conformance step must be immediately preceded by a non-advisory pnpm build step",
    );
  }
  return violations;
};

describe("GH-604 AC-08 store conformance CI wiring", () => {
  const workflow = parseWorkflow(readFileSync(join(ROOT, CI_PATH), "utf8"));
  const names = STORE_IMPLEMENTATIONS.map((implementation) => implementation.name);

  test("the ts-test job names every registered implementation before pnpm test and runs the suite", () => {
    expect(names.length).toBeGreaterThan(0);
    expect(names).toContain("file-store");
    const job = workflow.jobs?.["ts-test"];
    expect(job).toBeDefined();
    const steps = job?.steps ?? [];
    const conformanceIndex = storeConformanceStepIndexOf(steps);
    const pnpmIndex = pnpmTestStepIndexOf(steps);
    expect(conformanceIndex).toBeGreaterThanOrEqual(0);
    expect(pnpmIndex).toBeGreaterThan(conformanceIndex);
    const step = steps[conformanceIndex];
    expect(step).toBeDefined();
    expect(step?.name).toBe(`Store conformance suite (implementations: ${names.join(", ")})`);
    for (const name of names) {
      expect(step?.name).toContain(name);
    }
    expect((step?.run ?? "").trim()).toBe(`bun test --timeout 30000 ${SUITE_PATH}`);
    expect(step?.["continue-on-error"]).toBeUndefined();
    expect(pnpmBuildStepIndexOf(steps)).toBe(conformanceIndex - 1);
    const buildStep = steps[conformanceIndex - 1];
    expect(buildStep).toBeDefined();
    expect((buildStep?.run ?? "").trim()).toBe("pnpm build");
    expect(buildStep?.["continue-on-error"]).toBeUndefined();
    expect(workflowViolations(workflow, names)).toEqual([]);
  });

  test("the pnpm test step stays final, unchanged and free of narrowed-path or bypass runs", () => {
    const steps = workflow.jobs?.["ts-test"]?.steps ?? [];
    const pnpmIndex = pnpmTestStepIndexOf(steps);
    expect(pnpmIndex).toBeGreaterThanOrEqual(0);
    expect(steps[pnpmIndex]?.run?.trim()).toBe("pnpm test");
    expect(pnpmIndex).toBe(steps.length - 1);
    const runs = steps.flatMap((step) => (typeof step.run === "string" ? [step.run] : []));
    expect(runs.some((run) => /pnpm test\s+\S/u.test(run))).toBe(false);
    expect(runs.some((run) => /bun test\s+tests\//u.test(run))).toBe(false);
    expect(runs.some((run) => run.includes("|| true") || run.includes("--no-verify"))).toBe(false);
  });

  test("job set, triggers and ts-test permissions keep their posture", () => {
    expect(Object.keys(workflow.jobs ?? {})).toHaveLength(
      gh665BranchDecision() === "a" ? 27 : 26,
    );
    expect(Object.keys(workflow.on ?? {}).sort()).toEqual(["pull_request", "push"]);
    const job = workflow.jobs?.["ts-test"];
    expect(job?.permissions).toEqual({ contents: "read" });
    expect(job?.["continue-on-error"]).toBeUndefined();
  });

  test("negative control: a mutated step name omitting a registered implementation fails", () => {
    const job = workflow.jobs?.["ts-test"];
    const steps = job?.steps ?? [];
    const conformanceIndex = storeConformanceStepIndexOf(steps);
    const original = steps[conformanceIndex];
    expect(original).toBeDefined();
    const missingName = names[0] as string;
    const mutatedName = (original?.name ?? "").replace(missingName, "missing-store");
    expect(stepNameViolations(mutatedName, names)).toContain(
      `store conformance step name omits implementation ${missingName}`,
    );
    const mutatedWorkflow: Workflow = {
      ...workflow,
      jobs: {
        ...(workflow.jobs ?? {}),
        "ts-test": {
          ...(job ?? {}),
          steps: steps.map((step, index) =>
            index === conformanceIndex ? { ...step, name: mutatedName } : step,
          ),
        },
      },
    };
    expect(workflowViolations(mutatedWorkflow, names)).toContain(
      `store conformance step name omits implementation ${missingName}`,
    );
    expect(workflowViolations(workflow, [...names, "future-store"])).toContain(
      "store conformance step name omits implementation future-store",
    );
  });

  test("negative control: a missing or moved preceding pnpm build step fails by name", () => {
    const job = workflow.jobs?.["ts-test"];
    const steps = job?.steps ?? [];
    const conformanceIndex = storeConformanceStepIndexOf(steps);
    const buildIndex = pnpmBuildStepIndexOf(steps);
    expect(conformanceIndex).toBeGreaterThan(0);
    expect(buildIndex).toBe(conformanceIndex - 1);
    const missing = [...steps.slice(0, buildIndex), ...steps.slice(buildIndex + 1)];
    const missingWorkflow: Workflow = {
      ...workflow,
      jobs: {
        ...(workflow.jobs ?? {}),
        "ts-test": { ...(job ?? {}), steps: missing },
      },
    };
    expect(workflowViolations(missingWorkflow, names)).toContain(
      "ts-test: store conformance step must be immediately preceded by a non-advisory pnpm build step",
    );
    const buildStep = steps[buildIndex] as Step;
    const moved = [...missing.slice(0, -1), buildStep, ...missing.slice(-1)];
    const movedWorkflow: Workflow = {
      ...workflow,
      jobs: {
        ...(workflow.jobs ?? {}),
        "ts-test": { ...(job ?? {}), steps: moved },
      },
    };
    const movedIndex = storeConformanceStepIndexOf(moved);
    expect(pnpmBuildStepIndexOf(moved)).toBeGreaterThan(movedIndex);
    expect(workflowViolations(movedWorkflow, names)).toContain(
      "ts-test: store conformance step must be immediately preceded by a non-advisory pnpm build step",
    );
  });
});
