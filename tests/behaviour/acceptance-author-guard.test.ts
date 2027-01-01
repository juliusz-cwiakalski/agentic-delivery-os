/**
 * TC-08 — a security/data change whose acceptance-author phase does not
 * precede every coder phase is refused by contract write, lint change,
 * preflight and plan validation, naming the offending phase.
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  ACCEPTANCE_AUTHOR_IDENTITY,
  acceptanceCommitOrderViolation,
  acceptancePathViolation,
  acceptancePhaseOrderInputOf,
  acceptancePhaseOrderViolation,
  acceptanceStepOrderViolation,
  acceptanceTestPathViolation,
  declaredAcceptanceTestPaths,
  validatePlanValue,
} from "@delivery-os/core";
import { parseDocument } from "yaml";
import { createCommitCommandDefinition } from "../../packages/cli/src/commands/commit";
import {
  createStepCommandDefinition,
  type StepCommandRuntime,
} from "../../packages/cli/src/commands/step";
import type { CapsuleEvent, ContractYamlPort } from "../../packages/core/src/contracts/index";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import {
  COMMIT_CHANGE_DIRECTORY,
  COMMIT_REF,
  type CommitHarness,
  withCommitHarness,
} from "../fixtures/commit/harness";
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

const ACCEPTANCE_PATH = "tests/acceptance/verification-evidence.acceptance.test.ts";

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
      phases: GOOD_PHASES.map((phase, index) => ({
        ...phase,
        paths: index === 0 ? [ACCEPTANCE_PATH] : ["src/value.ts"],
      })),
      proofTestPaths: [ACCEPTANCE_PATH],
    });
    expect(good.errors).toEqual([]);
    expect(JSON.stringify(good).toLowerCase()).not.toContain("precede");
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* GH-438 PH-05 (AC-08): the acceptance-test path guard                     */
/* ------------------------------------------------------------------------- */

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

/* ------------------------------------------------------------------------- */
/* GH-469 PH-01: acceptance-test path declaration guard, step and commit    */
/* order arms.                                                               */
/* ------------------------------------------------------------------------- */

const NO_PIN_PROOF_PATH = "tests/behaviour/probe.test.ts";

const governedContract = (options: {
  readonly acceptancePaths?: readonly string[];
  readonly proofPaths?: readonly string[];
  readonly flags?: readonly string[];
}): Record<string, unknown> => {
  const value = contractValue(GOOD_PHASES, options.flags ?? ["data"]) as {
    readonly work: { readonly phases: readonly Record<string, unknown>[] } & Record<
      string,
      unknown
    >;
    readonly proofs?: Record<string, unknown>;
  };
  const acceptancePaths = options.acceptancePaths ?? [ACCEPTANCE_PATH, "package.json"];
  const proofPaths = options.proofPaths ?? [ACCEPTANCE_PATH];
  return {
    ...value,
    proofs: {
      ...(value.proofs ?? {}),
      obligations: [],
      tests: proofPaths.map((path, index) => ({
        id: `TC-0${String(index + 1)}`,
        path,
        case: "the acceptance probe runs",
      })),
    },
    work: {
      ...value.work,
      phases: value.work.phases.map((phase, index) => ({
        ...phase,
        paths: index === 0 ? [...acceptancePaths] : ["src/value.ts"],
      })),
    },
  };
};

const asGuardDocument = (
  value: Record<string, unknown>,
): Parameters<typeof acceptancePhaseOrderInputOf>[0] =>
  value as Parameters<typeof acceptancePhaseOrderInputOf>[0];

const planForGuard = {
  schemaVersion: "delivery.plan.v1",
  tier: { name: "full" },
  phases: [
    {
      id: 1,
      title: "one",
      kind: "delivery",
      scope: { files: [ACCEPTANCE_PATH] },
    },
  ],
};

describe("TC-04 the acceptance-test-path declaration guard", () => {
  test("the pure guard refuses an uncovered acceptance test path naming the phase and the path, and passes once declared", () => {
    const uncovered = governedContract({ acceptancePaths: ["package.json"] });
    const refused = acceptanceTestPathViolation(
      acceptancePhaseOrderInputOf(asGuardDocument(uncovered)),
    );
    expect(refused).toBeDefined();
    expect(refused?.phaseId).toBe("PH-01");
    expect(refused?.detail).toContain("PH-01");
    expect(refused?.detail).toContain(ACCEPTANCE_PATH);
    expect(refused?.detail.toLowerCase()).toContain("acceptance");

    const covered = governedContract({ acceptancePaths: [ACCEPTANCE_PATH, "package.json"] });
    expect(
      acceptanceTestPathViolation(acceptancePhaseOrderInputOf(asGuardDocument(covered))),
    ).toBeUndefined();
  }, 30_000);

  test("lint change refuses the uncovered acceptance path with change.schema.invalid", async () => {
    lintHarness = createLintHarness({
      contract: canonical(governedContract({ acceptancePaths: ["package.json"] })),
      diff: ["package.json"],
      pathExists: (path) => path === ACCEPTANCE_PATH || path === "package.json",
    });
    const outcome = await lintHarness.run(["change", LINT_REF]);
    expect(outcome.exitCode).not.toBe(0);
    const text = JSON.stringify(outcome.envelope ?? {});
    expect(text).toContain("change.schema.invalid");
    expect(text).toContain("PH-01");
    expect(text).toContain(ACCEPTANCE_PATH);
  }, 30_000);

  test("preflight refuses the uncovered acceptance path with change.schema.invalid", async () => {
    preflightHarness = createPreflightHarness({
      contract: canonical(governedContract({ acceptancePaths: ["package.json"] })),
    });
    const outcome = await preflightHarness.run([PREFLIGHT_REF]);
    expect(outcome.exitCode).not.toBe(0);
    const text = JSON.stringify(outcome.envelope ?? {});
    expect(text).toContain("change.schema.invalid");
    expect(text).toContain("PH-01");
    expect(text).toContain(ACCEPTANCE_PATH);
  }, 30_000);

  test("contract write refuses the uncovered acceptance path with change.schema.invalid and zero bytes", async () => {
    writeHarness = createWriteHarness({
      contract: canonical(governedContract({ acceptancePaths: ["package.json"] })),
    });
    const before = writeHarness.readContractFile();
    const form = writeForm(
      writeHarness,
      "next-criterion.yaml",
      criterionItem("a further criterion"),
    );
    const outcome = await invokeWrite(
      writeHarness,
      ["add", WRITE_REF, "--section", "criteria", "--from-file", form],
      { "--section": "criteria", "--from-file": form, "--role": "contract-author" },
    );
    expect(outcome.error).toBeDefined();
    const text = JSON.stringify(outcome);
    expect(text).toContain("change.schema.invalid");
    expect(text).toContain("PH-01");
    expect(text).toContain(ACCEPTANCE_PATH);
    expect(writeHarness.readContractFile()).toBe(before);
    expect(writeHarness.commits).toHaveLength(0);
  }, 30_000);

  test("plan validate refuses the uncovered acceptance path with plan.schema.invalid and accepts a covered one", () => {
    const bad = validatePlanValue(
      planForGuard,
      WRITE_REF,
      acceptancePhaseOrderInputOf(
        asGuardDocument(governedContract({ acceptancePaths: ["package.json"] })),
      ),
    );
    expect(bad.errors.length).toBeGreaterThan(0);
    expect(bad.errors.every((error) => error.code.startsWith("plan."))).toBe(true);
    expect(bad.errors.some((error) => error.code === "plan.schema.invalid")).toBe(true);
    const badText = JSON.stringify(bad.errors);
    expect(badText).toContain("PH-01");
    expect(badText).toContain(ACCEPTANCE_PATH);

    const good = validatePlanValue(
      planForGuard,
      WRITE_REF,
      acceptancePhaseOrderInputOf(
        asGuardDocument(governedContract({ acceptancePaths: [ACCEPTANCE_PATH, "package.json"] })),
      ),
    );
    expect(good.errors).toEqual([]);
  }, 30_000);
});

describe("TC-05 the no-pinned-acceptance-path arm", () => {
  test("a security/data contract whose acceptance-author phase pins no proof test path is refused naming the phase", () => {
    const noPin = governedContract({
      acceptancePaths: [ACCEPTANCE_PATH],
      proofPaths: [NO_PIN_PROOF_PATH],
    });
    const refused = acceptanceTestPathViolation(
      acceptancePhaseOrderInputOf(asGuardDocument(noPin)),
    );
    expect(refused).toBeDefined();
    expect(refused?.phaseId).toBe("PH-01");
    expect(refused?.detail).toContain("PH-01");
    expect(refused?.detail).toContain("proofs.tests");
  }, 30_000);

  test("lint change refuses the no-pin contract with change.schema.invalid", async () => {
    lintHarness = createLintHarness({
      contract: canonical(
        governedContract({ acceptancePaths: [ACCEPTANCE_PATH], proofPaths: [NO_PIN_PROOF_PATH] }),
      ),
      diff: [NO_PIN_PROOF_PATH],
      pathExists: (path) => path === ACCEPTANCE_PATH || path === NO_PIN_PROOF_PATH,
    });
    const outcome = await lintHarness.run(["change", LINT_REF]);
    expect(outcome.exitCode).not.toBe(0);
    const text = JSON.stringify(outcome.envelope ?? {});
    expect(text).toContain("change.schema.invalid");
    expect(text).toContain("PH-01");
  }, 30_000);

  test("preflight refuses the no-pin contract with change.schema.invalid", async () => {
    preflightHarness = createPreflightHarness({
      contract: canonical(
        governedContract({ acceptancePaths: [ACCEPTANCE_PATH], proofPaths: [NO_PIN_PROOF_PATH] }),
      ),
    });
    const outcome = await preflightHarness.run([PREFLIGHT_REF]);
    expect(outcome.exitCode).not.toBe(0);
    const text = JSON.stringify(outcome.envelope ?? {});
    expect(text).toContain("change.schema.invalid");
    expect(text).toContain("PH-01");
  }, 30_000);

  test("contract write refuses the no-pin contract with change.schema.invalid and zero bytes", async () => {
    writeHarness = createWriteHarness({
      contract: canonical(
        governedContract({ acceptancePaths: [ACCEPTANCE_PATH], proofPaths: [NO_PIN_PROOF_PATH] }),
      ),
    });
    const before = writeHarness.readContractFile();
    const form = writeForm(
      writeHarness,
      "next-criterion.yaml",
      criterionItem("a further criterion"),
    );
    const outcome = await invokeWrite(
      writeHarness,
      ["add", WRITE_REF, "--section", "criteria", "--from-file", form],
      { "--section": "criteria", "--from-file": form, "--role": "contract-author" },
    );
    expect(outcome.error).toBeDefined();
    const text = JSON.stringify(outcome);
    expect(text).toContain("change.schema.invalid");
    expect(text).toContain("PH-01");
    expect(writeHarness.readContractFile()).toBe(before);
    expect(writeHarness.commits).toHaveLength(0);
  }, 30_000);

  test("plan validate refuses the no-pin contract with plan.schema.invalid", () => {
    const bad = validatePlanValue(
      planForGuard,
      WRITE_REF,
      acceptancePhaseOrderInputOf(
        asGuardDocument(
          governedContract({ acceptancePaths: [ACCEPTANCE_PATH], proofPaths: [NO_PIN_PROOF_PATH] }),
        ),
      ),
    );
    expect(bad.errors.length).toBeGreaterThan(0);
    expect(bad.errors.some((error) => error.code === "plan.schema.invalid")).toBe(true);
    expect(JSON.stringify(bad.errors)).toContain("PH-01");
  }, 30_000);

  test("a change carrying neither security nor data is never refused by this guard", () => {
    const plain = governedContract({
      acceptancePaths: [ACCEPTANCE_PATH],
      proofPaths: [NO_PIN_PROOF_PATH],
      flags: [],
    });
    const input = acceptancePhaseOrderInputOf(asGuardDocument(plain));
    expect(acceptanceTestPathViolation(input)).toBeUndefined();
    expect(
      acceptanceStepOrderViolation(input, { phaseId: "PH-02", stepId: "PH-02-S01", doneSteps: [] }),
    ).toBeUndefined();
    const validated = validatePlanValue(planForGuard, WRITE_REF, input);
    expect(validated.errors).toEqual([]);
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* TC-06 step-order guard over the shipped step command composition         */
/* ------------------------------------------------------------------------- */

const stepYamlPort: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) return { ok: false, reason: "parse" };
    return { ok: true, value: document.toJS() };
  },
};

const STEP_CONTRACT = `schemaVersion: "change.contract.v1"
changeRef: "GH-999"
revision: 4
generatedBy: "contract set@0.1.0"
title: "Fixture contract"
kind: "feature"
goal:
  statement: "The fixture is a valid stored contract."
  docs: none
  scope: { in: ["One fixture."], interfaces: [] }
  nonGoals: []
criteria:
  - { id: "AC-01", type: "property", statement: "The fixture parses." }
facts: []
decisions: { taken: [], openQuestions: [] }
proofs:
  obligations: []
  tests:
    - { id: "TC-01", path: "tests/acceptance/fixture.acceptance.test.ts", case: "the fixture runs" }
work:
  phases:
    - id: "PH-01"
      title: "Write acceptance tests"
      goal: "author the suite"
      criteria: ["AC-01"]
      paths: ["tests/acceptance/fixture.acceptance.test.ts"]
      steps:
        - { id: "PH-01-S01", action: "Author the suite", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: []
      executor: "acceptance-author"
      handover: { required: false, nextInputs: [] }
    - id: "PH-02"
      title: "Deliver the change"
      goal: "land the change"
      criteria: ["AC-01"]
      paths: ["src/value.ts"]
      steps:
        - { id: "PH-02-S01", action: "Land the change", verify: [{ gate: "pnpm check" }] }
      verify: [{ gate: "pnpm check" }]
      dependsOn: ["PH-01"]
      handover: { required: false, nextInputs: [] }
flags: { active: ["security"], removed: [], risks: [] }
`;

describe("TC-06 step done refuses a coder step while an acceptance-author step is open", () => {
  test("the shipped step command composition refuses and then admits once the acceptance step lands", async () => {
    const parsed = parseContractDocument(STEP_CONTRACT, stepYamlPort, {
      milestone: { required: false },
    });
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
    const document = parsed.document;
    const events: CapsuleEvent[] = [];
    let counter = 0;
    const runtime: StepCommandRuntime = {
      read: () => ({ ok: true, ref: "GH-999", document }),
      events: () => ({
        ok: true,
        events: [...events],
        folder: "/changes/fixture",
        file: "/changes/fixture/events.jsonl",
      }),
      append: (request) => {
        counter += 1;
        const event: CapsuleEvent = {
          schemaId: "delivery.capsule.event.v3",
          sequence: counter,
          eventKey: request.eventKey,
          workItemRef: request.changeRef,
          runId: "step-write",
          kind: request.kind,
          writer: request.writer,
          occurredAt: "2026-12-07T10:00:00.000Z",
          payload: request.payload,
        };
        events.push(event);
        return { ok: true, appended: true, sequence: event.sequence, eventKey: request.eventKey };
      },
      snapshot: (folder) => ({ folder, bytes: undefined }),
      restore: () => undefined,
      commit: async () => ({ ok: true, sha: "abc123" }),
      nowIso: () => "2026-12-07T10:00:00.000Z",
      runId: "step-write",
    };
    const definition = createStepCommandDefinition(runtime);
    const run = async (step: string): Promise<Record<string, unknown>> =>
      (await definition.handler({
        command: "step",
        flags: {},
        argv: [],
        positionals: ["done", "GH-999", step],
      } as never)) as Record<string, unknown>;

    const refused = await run("PH-02-S01");
    expect(refused.error).toBeDefined();
    const refusedText = JSON.stringify(refused);
    expect(refusedText).toContain("PH-01");
    expect(refusedText).toContain("PH-01-S01");
    expect(events).toHaveLength(0);

    const acceptance = await run("PH-01-S01");
    expect(acceptance.error).toBeUndefined();
    expect(events).toHaveLength(1);

    const admitted = await run("PH-02-S01");
    expect(admitted.error).toBeUndefined();
    expect((admitted.data as Record<string, unknown>).status).toBe("done");
    expect(events).toHaveLength(2);
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* TC-07 commit-order guard over the shipped commit composition             */
/* ------------------------------------------------------------------------- */

const ORDER_PLAN_YAML = `schemaVersion: delivery.plan.v1
workItemRef: GH-310
tier:
  name: full
  phases: [1]
phases:
  - id: 1
    title: "Write the acceptance tests first"
    kind: delivery
    scope:
      files:
        - ${ACCEPTANCE_PATH}
    summary: "author the acceptance suite"
`;

const orderedCommitDefinition = (
  harness: CommitHarness,
  options: {
    readonly identity?: string;
    readonly doneSteps?: readonly string[];
    readonly changedPaths?: readonly string[];
    readonly acceptancePaths?: readonly string[];
  },
) => {
  const doneSteps = options.doneSteps ?? [];
  return createCommitCommandDefinition({
    ...harness.commitRuntime,
    readAcceptancePathGuard: () => ({
      ...(options.identity === undefined ? {} : { identity: options.identity }),
      acceptancePaths: options.acceptancePaths ?? [ACCEPTANCE_PATH],
      changedPaths: options.changedPaths ?? [],
    }),
    readContext: () => ({
      currentPhaseId: "delivery",
      planPresent: true,
      origin: "contract-projection" as const,
      phases: [
        {
          phaseId: "1",
          title: "Write the acceptance tests first",
          declaredScopePaths: [ACCEPTANCE_PATH],
          kind: "delivery" as const,
        },
        {
          phaseId: "2",
          title: "Deliver the change",
          declaredScopePaths: ["src/app.ts"],
          kind: "delivery" as const,
        },
      ],
    }),
    readPhaseMessageFacts: (_changeRef, phaseId) => {
      const acceptance = phaseId === "1" || phaseId === "PH-01";
      return {
        changeRef: COMMIT_REF,
        phaseId: acceptance ? "PH-01" : phaseId === "2" || phaseId === "PH-02" ? "PH-02" : phaseId,
        title: acceptance ? "Write the acceptance tests" : "Deliver the coder change",
        criteria: ["AC-01"],
        ...(acceptance
          ? { ...(doneSteps.length === 0 ? {} : { steps: doneSteps }) }
          : { steps: ["PH-02-S01"] }),
        handover: { done: [], deviations: [] },
      };
    },
  });
};

describe("TC-07 the commit-order gate over the shipped commit composition", () => {
  test("a coder-attributed commit standalone or --from-phase is refused with commit.atomic-abort while the acceptance phase records no done step", async () => {
    await withCommitHarness(
      async (harness) => {
        harness.repo.write("src/app.ts", "// the coder change\n");
        const beforeHead = harness.repo.head();
        const beforeCommits = harness.repo.commitCount();
        const definition = orderedCommitDefinition(harness, {});
        for (const args of [[COMMIT_REF], [COMMIT_REF, "--from-phase", "2"]]) {
          const run = await harness.runDefinition(definition, "commit", args, { json: true });
          expect(run.exitCode).not.toBe(0);
          const envelope = run.envelope ?? {};
          const error = envelope.error as Record<string, unknown> | undefined;
          expect(error?.code).toBe("commit.atomic-abort");
          expect(String(error?.summary ?? "")).toContain("PH-01");
          const text = JSON.stringify(envelope);
          expect(text).toContain("PH-01");
          expect(text.toLowerCase()).toContain("open");
          expect(harness.repo.head()).toBe(beforeHead);
          expect(harness.repo.commitCount()).toBe(beforeCommits);
        }
      },
      {
        seedFiles: {
          "README.md": "# fixture\n",
          "src/app.ts": "// seed\n",
          [ACCEPTANCE_PATH]: "// authored\n",
        },
        planYaml: ORDER_PLAN_YAML,
      },
    );
  }, 30_000);

  test("the acceptance author own commit is admitted and the coder commit is admitted once the acceptance phase records a done step", async () => {
    await withCommitHarness(
      async (harness) => {
        harness.repo.write("src/app.ts", "// the coder change\n");
        const coderRun = await harness.runDefinition(
          orderedCommitDefinition(harness, { identity: "coder", doneSteps: ["PH-01-S01"] }),
          "commit",
          [COMMIT_REF],
          { json: true },
        );
        expect(coderRun.exitCode).toBe(0);
      },
      {
        seedFiles: {
          "README.md": "# fixture\n",
          "src/app.ts": "// seed\n",
          [ACCEPTANCE_PATH]: "// authored\n",
        },
        planYaml: ORDER_PLAN_YAML,
      },
    );

    await withCommitHarness(
      async (harness) => {
        harness.repo.write("src/app.ts", "// the author's own change\n");
        const authorRun = await harness.runDefinition(
          orderedCommitDefinition(harness, { identity: ACCEPTANCE_AUTHOR_IDENTITY }),
          "commit",
          [COMMIT_REF],
          { json: true },
        );
        expect(authorRun.exitCode).toBe(0);
        expect(harness.repo.commitCount()).toBeGreaterThan(1);
      },
      {
        seedFiles: {
          "README.md": "# fixture\n",
          "src/app.ts": "// seed\n",
          [ACCEPTANCE_PATH]: "// authored\n",
        },
        planYaml: ORDER_PLAN_YAML,
      },
    );
  }, 30_000);

  test("the acceptance author suite commit stages the declared acceptance test path in phase scope with no packages/ or scripts/ paths and capsule files riding along", async () => {
    await withCommitHarness(
      async (harness) => {
        harness.repo.write(ACCEPTANCE_PATH, "// the acceptance author writes the suite\n");
        harness.repo.write(
          `${COMMIT_CHANGE_DIRECTORY}/events.jsonl`,
          '{"kind":"capsule.opened"}\n',
        );
        const run = await harness.runDefinition(
          orderedCommitDefinition(harness, {
            identity: ACCEPTANCE_AUTHOR_IDENTITY,
            changedPaths: [ACCEPTANCE_PATH],
          }),
          "commit",
          [COMMIT_REF, "--from-phase", "PH-01"],
          { json: true },
        );
        expect(run.exitCode).toBe(0);
        const data = (run.envelope ?? {}).data as { stagedFiles?: readonly string[] } | undefined;
        const staged = data?.stagedFiles ?? [];
        expect(staged).toContain(ACCEPTANCE_PATH);
        expect(staged.some((path) => path.endsWith("events.jsonl"))).toBe(true);
        expect(
          staged.some((path) => path.startsWith("packages/") || path.startsWith("scripts/")),
        ).toBe(false);
      },
      {
        seedFiles: { "README.md": "# fixture\n", [ACCEPTANCE_PATH]: "// authored\n" },
        planYaml: ORDER_PLAN_YAML,
      },
    );
  }, 30_000);

  test("the pure commit-order guard admits only the acceptance-author identity while steps are open", () => {
    const refused = acceptanceCommitOrderViolation({
      acceptancePaths: [ACCEPTANCE_PATH],
      acceptancePhaseId: "PH-01",
      doneSteps: [],
    });
    expect(refused).toBeDefined();
    expect(refused?.detail).toContain("PH-01");
    expect(refused?.identity).toBe("coder");
    expect(
      acceptanceCommitOrderViolation({
        identity: ACCEPTANCE_AUTHOR_IDENTITY,
        acceptancePaths: [ACCEPTANCE_PATH],
        acceptancePhaseId: "PH-01",
        doneSteps: [],
      }),
    ).toBeUndefined();
    expect(
      acceptanceCommitOrderViolation({
        acceptancePaths: [ACCEPTANCE_PATH],
        acceptancePhaseId: "PH-01",
        doneSteps: ["PH-01-S01"],
      }),
    ).toBeUndefined();
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* RFIND-13: folder declarations are admitted and globs are refused naming  */
/* the unsupported form.                                                     */
/* ------------------------------------------------------------------------- */

describe("TC-05 acceptance-test path declaration: folder admitted, glob refused", () => {
  test("an acceptance-author phase declaring the acceptance suite folder satisfies the pinned arm", () => {
    const folderDeclared = governedContract({
      acceptancePaths: ["tests/acceptance/"],
      proofPaths: [ACCEPTANCE_PATH],
    });
    const input = acceptancePhaseOrderInputOf(asGuardDocument(folderDeclared));
    expect(acceptanceTestPathViolation(input)).toBeUndefined();
    expect(validatePlanValue(planForGuard, WRITE_REF, input).errors).toEqual([]);
  }, 30_000);

  test("an acceptance-author phase declaring a glob is refused naming the unsupported glob form", () => {
    const globDeclared = governedContract({
      acceptancePaths: ["tests/acceptance/**"],
      proofPaths: [ACCEPTANCE_PATH],
    });
    const input = acceptancePhaseOrderInputOf(asGuardDocument(globDeclared));
    const refused = acceptanceTestPathViolation(input);
    expect(refused).toBeDefined();
    expect(refused?.phaseId).toBe("PH-01");
    expect(refused?.detail).toContain("tests/acceptance/**");
    expect(refused?.detail).toContain(ACCEPTANCE_PATH);
    expect(refused?.detail.toLowerCase()).toContain("glob");
    expect(refused?.detail.toLowerCase()).toContain("unsupported");
    const validated = validatePlanValue(planForGuard, WRITE_REF, input);
    expect(validated.errors.some((error) => error.code === "plan.schema.invalid")).toBe(true);
    expect(JSON.stringify(validated.errors)).toContain("glob");
  }, 30_000);
});

/* ------------------------------------------------------------------------- */
/* RFIND-19: a folder-declared acceptance path arms both runtime guards.    */
/* ------------------------------------------------------------------------- */

describe("RFIND-19 folder-declared acceptance path protects the suite file", () => {
  const folderDocument = () =>
    governedContract({
      acceptancePaths: ["tests/acceptance/"],
      proofPaths: [ACCEPTANCE_PATH],
    }) as Parameters<typeof declaredAcceptanceTestPaths>[0];

  test("declaredAcceptanceTestPaths selects the folder declaration and both pure runtime guards arm", () => {
    const declared = declaredAcceptanceTestPaths(folderDocument());
    expect(declared).toEqual(["tests/acceptance"]);
    expect(declared.length).toBeGreaterThan(0);

    const refused = acceptancePathViolation({
      identity: "coder",
      acceptancePaths: declared,
      changedPaths: [ACCEPTANCE_PATH],
    });
    expect(refused).toBeDefined();
    expect(refused?.path).toBe(ACCEPTANCE_PATH);
    expect(refused?.identity).toBe("coder");
    expect(refused?.detail).toContain(ACCEPTANCE_PATH);

    expect(
      acceptancePathViolation({
        identity: ACCEPTANCE_AUTHOR_IDENTITY,
        acceptancePaths: declared,
        changedPaths: [ACCEPTANCE_PATH],
      }),
    ).toBeUndefined();

    const orderRefused = acceptanceCommitOrderViolation({
      acceptancePaths: declared,
      acceptancePhaseId: "PH-01",
      doneSteps: [],
    });
    expect(orderRefused).toBeDefined();
    expect(orderRefused?.detail).toContain("PH-01");
  }, 30_000);

  test("the shipped commit composition refuses a coder commit editing the suite file under a folder declaration", async () => {
    const declared = declaredAcceptanceTestPaths(folderDocument());
    await withCommitHarness(
      async (harness) => {
        harness.repo.write(
          ACCEPTANCE_PATH,
          "// the coder edits the suite under a folder declaration\n",
        );
        const beforeHead = harness.repo.head();
        const beforeCommits = harness.repo.commitCount();
        const definition = orderedCommitDefinition(harness, {
          identity: "coder",
          changedPaths: [ACCEPTANCE_PATH],
          acceptancePaths: declared,
        });
        const run = await harness.runDefinition(definition, "commit", [COMMIT_REF], { json: true });
        expect(run.exitCode).not.toBe(0);
        const envelope = run.envelope ?? {};
        const error = envelope.error as Record<string, unknown> | undefined;
        expect(error?.code).toBe("commit.atomic-abort");
        expect(JSON.stringify(envelope)).toContain(ACCEPTANCE_PATH);
        expect(harness.repo.head()).toBe(beforeHead);
        expect(harness.repo.commitCount()).toBe(beforeCommits);
      },
      {
        seedFiles: { "README.md": "# fixture\n", [ACCEPTANCE_PATH]: "// authored\n" },
        planYaml: ORDER_PLAN_YAML,
      },
    );
  }, 30_000);
});
