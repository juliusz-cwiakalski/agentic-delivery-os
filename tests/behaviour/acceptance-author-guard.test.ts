/**
 * TC-08 — a security/data change whose acceptance-author phase does not
 * precede every coder phase is refused by contract write, lint change,
 * preflight and plan validation, naming the offending phase.
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  acceptancePhaseOrderInputOf,
  acceptancePhaseOrderViolation,
  validatePlanValue,
} from "@delivery-os/core";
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
  });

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
  });

  test("preflight refuses the bad order naming phase and acceptance", async () => {
    preflightHarness = createPreflightHarness({
      contract: canonical(contractValue(BAD_PHASES, ["data"])),
    });
    const outcome = await preflightHarness.run([PREFLIGHT_REF]);
    expect(outcome.exitCode).not.toBe(0);
    const text = JSON.stringify(outcome.envelope ?? {});
    expect(text).toMatch(/PH-0[12]/u);
    expect(text.toLowerCase()).toContain("acceptance");
  });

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
  });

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
  });
});
