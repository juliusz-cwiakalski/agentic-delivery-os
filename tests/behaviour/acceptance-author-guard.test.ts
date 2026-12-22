/**
 * TC-08 — a security/data change whose acceptance-author phase does not
 * precede every coder phase is refused by contract write, lint change,
 * preflight and plan validation, naming the offending phase.
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  ACCEPTANCE_AUTHOR_IDENTITY,
  acceptancePathViolation,
  acceptancePhaseOrderInputOf,
  acceptancePhaseOrderViolation,
  declaredAcceptanceTestPaths,
  validatePlanValue,
} from "@delivery-os/core";
import { createCommitCommandDefinition } from "../../packages/cli/src/commands/commit";
import { COMMIT_REF, type CommitHarness, withCommitHarness } from "../fixtures/commit/harness";
import {
  baseValue,
  canonical,
  createHarness as createLintHarness,
  CHANGE_REF as LINT_REF,
  type LintHarness,
} from "../fixtures/contract/lint/harness";
import {
  createPreflightHarness,
  CHANGE_REF as PREFLIGHT_REF,
  type PreflightHarness,
} from "../fixtures/contract/preflight/harness";
import {
  createHarness as createWriteHarness,
  criterionItem,
  invoke as invokeWrite,
  CHANGE_REF as WRITE_REF,
  type Harness as WriteHarness,
  writeForm,
} from "../fixtures/contract/write/harness";

type PhaseSeed = {
  readonly id: string;
  readonly title: string;
  readonly dependsOn: readonly string[];
  readonly executor?: string;
};

const contractValue = (phases: readonly PhaseSeed[], activeFlags: readonly string[]): unknown => {
  const value = baseValue() as {
    readonly work: { readonly phases: readonly unknown[] };
  };
  return {
    ...value,
    flags: { active: [...activeFlags], removed: [], risks: [] },
    work: {
      ...value.work,
      phases: phases.map((phase) => ({
        id: phase.id,
        title: phase.title,
        goal: "the probe lands",
        criteria: ["AC-01"],
        paths: ["tests/fixtures/contract/lint/valid.yaml"],
        steps: [
          {
            id: `${phase.id}-S01`,
            action: "Write the probe",
            verify: [{ gate: "pnpm check" }],
          },
        ],
        verify: [{ gate: "pnpm check" }],
        dependsOn: [...phase.dependsOn],
        handover: { required: false, nextInputs: [] },
        ...(phase.executor === undefined ? {} : { executor: phase.executor }),
      })),
    },
  };
};

const BAD_PHASES: readonly PhaseSeed[] = [
  {
    id: "PH-01",
    title: "Deliver the coder phase first",
    dependsOn: [],
  },
  {
    id: "PH-02",
    title: "Write the late acceptance tests",
    dependsOn: ["PH-01"],
    executor: "acceptance-author",
  },
];

const GOOD_PHASES: readonly PhaseSeed[] = [
  {
    id: "PH-01",
    title: "Write the acceptance tests first",
    dependsOn: [],
    executor: "acceptance-author",
  },
  {
    id: "PH-02",
    title: "Deliver the coder phase second",
    dependsOn: ["PH-01"],
  },
];

let lintHarness: LintHarness | undefined;
let preflightHarness: PreflightHarness | undefined;
let writeHarness: WriteHarness | undefined;

afterEach(() => {
  lintHarness?.dispose();
  lintHarness = undefined;
  preflightHarness?.dispose();
  preflightHarness = undefined;
  writeHarness?.dispose();
  writeHarness = undefined;
});

describe("TC-08 security/data acceptance phase order guard", () => {
  test("the pure guard refuses a late acceptance-author phase and accepts the first-phase control", () => {
    const bad = acceptancePhaseOrderViolation(
      acceptancePhaseOrderInputOf(
        contractValue(BAD_PHASES, ["data", "security"]) as Parameters<
          typeof acceptancePhaseOrderInputOf
        >[0],
      ),
    );
    expect(bad).toBeDefined();
    expect(bad?.detail).toMatch(/PH-0[12]/u);
    expect(bad?.detail.toLowerCase()).toContain("acceptance");
    expect(
      acceptancePhaseOrderViolation(
        acceptancePhaseOrderInputOf(
          contractValue(GOOD_PHASES, ["data", "security"]) as Parameters<
            typeof acceptancePhaseOrderInputOf
          >[0],
        ),
      ),
    ).toBeUndefined();
    expect(
      acceptancePhaseOrderViolation(
        acceptancePhaseOrderInputOf(
          contractValue(BAD_PHASES, []) as Parameters<typeof acceptancePhaseOrderInputOf>[0],
        ),
      ),
    ).toBeUndefined();
  }, 30_000);

  test("lint change refuses the bad order naming phase and acceptance", async () => {
    lintHarness = createLintHarness({
      contract: canonical(contractValue(BAD_PHASES, ["data", "security"])),
      diff: ["tests/fixtures/contract/lint/valid.yaml"],
    });
    const outcome = await lintHarness.run(["change", LINT_REF]);
    expect(outcome.exitCode).not.toBe(0);
    const text = JSON.stringify(outcome.envelope ?? {});
    expect(text).toMatch(/PH-0[12]/u);
    expect(text.toLowerCase()).toContain("acceptance");
  }, 30_000);

  test("preflight refuses the bad order naming phase and acceptance", async () => {
    preflightHarness = createPreflightHarness({
      contract: canonical(contractValue(BAD_PHASES, ["data"])),
    });
    const outcome = await preflightHarness.run([PREFLIGHT_REF]);
    expect(outcome.exitCode).not.toBe(0);
    const text = JSON.stringify(outcome.envelope ?? {});
    expect(text).toMatch(/PH-0[12]/u);
    expect(text.toLowerCase()).toContain("acceptance");
  }, 30_000);

  test("contract write refuses the bad order with zero bytes and no commit", async () => {
    writeHarness = createWriteHarness({
      contract: canonical(contractValue(BAD_PHASES, ["security"])),
    });
    const before = writeHarness.readContractFile();
    const form = writeForm(writeHarness, "late-criterion.yaml", criterionItem("a late criterion"));
    const outcome = await invokeWrite(
      writeHarness,
      ["add", WRITE_REF, "--section", "criteria", "--from-file", form],
      { "--section": "criteria", "--from-file": form, "--role": "contract-author" },
    );
    expect(outcome.error).toBeDefined();
    const text = JSON.stringify(outcome);
    expect(text).toMatch(/PH-0[12]/u);
    expect(text.toLowerCase()).toContain("acceptance");
    expect(writeHarness.readContractFile()).toBe(before);
    expect(writeHarness.commits).toHaveLength(0);
  }, 30_000);

  test("plan validation refuses the bad order and accepts the good order without the word precede", () => {
    const plan = {
      schemaVersion: "delivery.plan.v1",
      tier: { name: "full" },
      phases: [
        {
          id: 1,
          title: "one",
          kind: "delivery",
          scope: { files: ["a.ts"] },
        },
      ],
    };
    const bad = validatePlanValue(plan, WRITE_REF, {
      activeFlags: ["data", "security"],
      phases: BAD_PHASES,
    });
    expect(bad.errors.length).toBeGreaterThan(0);
    const text = JSON.stringify(bad.errors);
    expect(text).toMatch(/PH-0[12]/u);
    expect(text.toLowerCase()).toContain("acceptance");

    const good = validatePlanValue(plan, WRITE_REF, {
      activeFlags: ["data", "security"],
      phases: GOOD_PHASES,
    });
    expect(good.errors).toEqual([]);
    expect(JSON.stringify(good).toLowerCase()).not.toContain("precede");
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-438 PH-05 (AC-08): the acceptance-test path guard                     */
/* ------------------------------------------------------------------------- */

const ACCEPTANCE_PATH = "tests/acceptance/verification-evidence.acceptance.test.ts";

const guardContractValue = (): unknown => {
  const value = contractValue(
    [
      {
        id: "PH-01",
        title: "Write the acceptance tests first",
        dependsOn: [],
        executor: "acceptance-author",
      },
      {
        id: "PH-02",
        title: "Deliver the probe",
        dependsOn: ["PH-01"],
      },
    ],
    ["data"],
  ) as {
    readonly work: {
      readonly phases: readonly Record<string, unknown>[];
    };
  };
  return {
    ...value,
    proofs: {
      obligations: [],
      tests: [{ id: "TC-01", path: ACCEPTANCE_PATH, case: "the probe runs" }],
    },
    work: {
      ...value.work,
      phases: value.work.phases.map((phase, index) => ({
        ...phase,
        paths: index === 0 ? [ACCEPTANCE_PATH, "package.json"] : ["src/value.ts"],
      })),
    },
  };
};

const GUARD_PLAN_YAML = `schemaVersion: delivery.plan.v1
workItemRef: GH-310
tier:
  name: full
  phases: [6]
phases:
  - id: 6
    title: "Delivery phase"
    kind: delivery
    scope:
      files:
        - ${ACCEPTANCE_PATH}
    summary: "deliver the acceptance test change"
`;

const guardedCommitDefinition = (harness: CommitHarness, identity: string) =>
  createCommitCommandDefinition({
    ...harness.commitRuntime,
    readAcceptancePathGuard: () => ({
      identity,
      acceptancePaths: [ACCEPTANCE_PATH],
      changedPaths: [ACCEPTANCE_PATH],
    }),
  });

describe("TC-08 acceptance-test path immutability guard", () => {
  test("declared acceptance paths intersect proof tests with acceptance-author phases; coder is refused, acceptance-author admitted", () => {
    const document = guardContractValue() as Parameters<typeof declaredAcceptanceTestPaths>[0];
    expect(declaredAcceptanceTestPaths(document)).toEqual([ACCEPTANCE_PATH]);

    const refused = acceptancePathViolation({
      identity: "coder",
      acceptancePaths: [ACCEPTANCE_PATH],
      changedPaths: [ACCEPTANCE_PATH],
    });
    expect(refused).toBeDefined();
    expect(refused?.path).toBe(ACCEPTANCE_PATH);
    expect(refused?.identity).toBe("coder");
    expect(refused?.detail).toContain(ACCEPTANCE_PATH);
    expect(refused?.detail.toLowerCase()).toContain("coder");

    expect(
      acceptancePathViolation({
        identity: ACCEPTANCE_AUTHOR_IDENTITY,
        acceptancePaths: [ACCEPTANCE_PATH],
        changedPaths: [ACCEPTANCE_PATH],
      }),
    ).toBeUndefined();

    const defaulted = acceptancePathViolation({
      acceptancePaths: [ACCEPTANCE_PATH],
      changedPaths: [ACCEPTANCE_PATH],
    });
    expect(defaulted?.identity).toBe("coder");
    expect(defaulted?.detail).toContain(ACCEPTANCE_PATH);

    expect(
      acceptancePathViolation({
        identity: "coder",
        acceptancePaths: [ACCEPTANCE_PATH],
        changedPaths: ["src/value.ts"],
      }),
    ).toBeUndefined();
  }, 30_000);

  test("commit refuses the coder on a declared acceptance path before any act and leaves HEAD unchanged, while admitting the acceptance author", async () => {
    const seedFiles = { "README.md": "# fixture\n", [ACCEPTANCE_PATH]: "// authored\n" };
    await withCommitHarness(
      async (harness) => {
        harness.repo.write(ACCEPTANCE_PATH, "// the coder tries to change the acceptance test\n");
        const beforeHead = harness.repo.head();
        const beforeCommits = harness.repo.commitCount();
        const definition = guardedCommitDefinition(harness, "coder");
        for (const args of [[COMMIT_REF], [COMMIT_REF, "--from-phase", "6"]]) {
          const run = await harness.runDefinition(definition, "commit", args, { json: true });
          expect(run.exitCode).not.toBe(0);
          const text = JSON.stringify(run.envelope ?? {});
          expect(text).toContain(ACCEPTANCE_PATH);
          expect(text.toLowerCase()).toContain("coder");
          expect(harness.repo.head()).toBe(beforeHead);
          expect(harness.repo.commitCount()).toBe(beforeCommits);
        }
      },
      { seedFiles, planYaml: GUARD_PLAN_YAML },
    );

    await withCommitHarness(
      async (harness) => {
        harness.repo.write(ACCEPTANCE_PATH, "// the acceptance author revises the test\n");
        const beforeHead = harness.repo.head();
        const beforeCommits = harness.repo.commitCount();
        const run = await harness.runDefinition(
          guardedCommitDefinition(harness, ACCEPTANCE_AUTHOR_IDENTITY),
          "commit",
          [COMMIT_REF],
          { json: true },
        );
        expect(run.exitCode).toBe(0);
        expect(harness.repo.head()).not.toBe(beforeHead);
        expect(harness.repo.commitCount()).toBe(beforeCommits + 1);
      },
      { seedFiles, planYaml: GUARD_PLAN_YAML },
    );
  }, 30_000);
});
