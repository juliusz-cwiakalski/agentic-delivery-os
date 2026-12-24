/**
 * TC-LINT-001, TC-LINT-005 and TC-LINT-006 — the nine ordered steps with a
 * first-failure short-circuit, the five defect codes with a clean control, and
 * the run's exit, its zero artifact bytes and its one non-gating `gate.outcome`
 * (AC-F4-1, AC-F4-5, AC-F4-6, AC-G1-7, DM-2, DM-3, EVT-GATE-OUTCOME, NFR-1).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { createGitBranchSeam } from "@delivery-os/adapters/git";
import {
  collectContractIdentifiers,
  compactContract,
  emitContractDocument,
  type ImpactFacts,
  LINT_CHANGE_FAILURE_CODES,
  LINT_CHANGE_GATE_SET,
  LINT_CHANGE_WARNING_KINDS,
  type LintChangeOutcome,
  lintChange,
  parseContractValue,
  proposeFlags,
  recordedAdmissionDecision,
} from "@delivery-os/core";
import { type CapsuleEvent, CONTRACT_LINT_STEP_IDS } from "@delivery-os/core/contracts";
import {
  createStepCommandDefinition,
  type StepCommandRuntime,
} from "../../packages/cli/src/commands/step";
import type { SurfaceMap } from "../../packages/core/src/contracts/surface-map";
import type { SurfaceMapRead } from "../../packages/core/src/domain/surface-map";
import { createTempGitRepository } from "../../packages/testkit/src/commit/git-repo";
import {
  baseValue,
  CHANGE_REF,
  canonical,
  createHarness,
  DECLARED_PATH,
  type LintHarness,
  probeSlot,
  SHIPPED_GENERATED_BY,
} from "../fixtures/contract/lint/harness";
import {
  createHarness as createWriteHarness,
  invoke as invokeWrite,
  storedContract,
  write,
  writeForm as writeContractForm,
} from "../fixtures/contract/write/harness";
import { SYNTHETIC_BRAND } from "../golden/helpers";

let harness: LintHarness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

/** The base contract with a second criterion repeating the first identifier. */
const duplicateIdentifier = (): string => {
  const value = baseValue();
  value.criteria = [
    { id: "AC-01", type: "example", statement: "the probe passes" },
    { id: "AC-01", type: "example", statement: "the repeated criterion" },
  ];
  return canonical(value);
};

const withObligation = (patch: Record<string, unknown>): string => {
  const value = baseValue();
  const proofs = value.proofs as { obligations: Record<string, unknown>[]; tests: unknown[] };
  proofs.obligations = [{ ...proofs.obligations[0], ...patch }];
  return canonical(value);
};

const withGeneratedBy = (generatedBy: string): string => {
  const value = baseValue();
  value.generatedBy = generatedBy;
  return canonical(value);
};

/** The base contract with two identical steps, so repeated lines carry a measure. */
const warningContract = (): string => {
  const value = baseValue();
  const work = value.work as { phases: Record<string, unknown>[] };
  const phase = work.phases[0];
  if (phase === undefined) throw new Error("the fixture declares no phase");
  phase.steps = [
    { id: "PH-01-S01", action: "Write the contract", verify: [probeSlot()] },
    { id: "PH-01-S02", action: "Write the contract", verify: [probeSlot()] },
  ];
  return canonical(value);
};

const refused = (outcome: LintChangeOutcome): NonNullable<LintChangeOutcome["report"]> => {
  if (outcome.ok) throw new Error("the lint passed where it was expected to refuse");
  if (outcome.report === undefined) throw new Error("the refusal carries no report");
  return outcome.report;
};

describe("TC-LINT-001 lint change runs the nine steps in order and stops at the first failure", () => {
  test("lint change runs the nine steps in order and stops at the first failure", async () => {
    // 1. A valid contract reports steps one through nine in order.
    harness = createHarness();
    const passing = await harness.run(["change", CHANGE_REF]);
    expect(passing.exitCode).toBe(0);
    const passingData = passing.envelope?.data as {
      readonly verdict?: unknown;
      readonly steps?: readonly { readonly id?: unknown; readonly status?: unknown }[];
      readonly reachedStep?: unknown;
    };
    expect(passingData.verdict).toBe("pass");
    expect(passingData.steps?.map((step) => step.id)).toEqual([...CONTRACT_LINT_STEP_IDS]);
    expect(passingData.steps?.every((step) => step.status === "pass")).toBe(true);
    expect(passingData.reachedStep).toBe("measures");

    // 2. A step-two failure stops the run; steps three through nine never ran.
    harness.dispose();
    harness = createHarness({ contract: duplicateIdentifier() });
    const failing = refused(lintChange(harness.runtime, CHANGE_REF));
    expect(failing.steps.map((step) => step.id)).toEqual([...CONTRACT_LINT_STEP_IDS]);
    expect(failing.steps[0]?.status).toBe("pass");
    expect(failing.steps[1]?.status).toBe("fail");
    expect(failing.steps.slice(2).every((step) => step.status === "skipped")).toBe(true);

    // 3. The report names the reached step, the field and the count by code.
    expect(failing.reachedStep).toBe("identifiers");
    expect(failing.findings[0]).toEqual({
      code: "change.id.duplicate",
      field: "criteria[1].id",
      identifier: "AC-01",
      detail: "AC-01 is stored more than once (first at criteria[0].id)",
    });
    expect(failing.counts).toEqual({ "change.id.duplicate": 1 });
    expect(failing.finding).toMatch(/^RFIND-[0-9]{2}$/);

    // 4. Every code is a row of the closed table.
    for (const finding of failing.findings) {
      expect(LINT_CHANGE_FAILURE_CODES).toContain(finding.code);
    }

    // 5. The failure exits 1 and writes no artifact byte.
    const before = harness.contractBytes();
    const run = await harness.run(["change", CHANGE_REF]);
    expect(run.exitCode).toBe(1);
    const error = run.envelope?.error as
      | {
          readonly code?: unknown;
          readonly summary?: unknown;
        }
      | undefined;
    const detail = run.envelope?.detail as Record<string, unknown> | undefined;
    expect(error?.code).toBe("change.id.duplicate");
    expect(String(error?.summary)).toMatch(/RFIND-[0-9]{2}/);
    // F-25: the field, the finding, the report and the gate append survive the
    // envelope, so a capsule refusal is disclosed beside the verdict.
    expect(detail?.field).toBe("criteria[1].id");
    expect(String(detail?.finding)).toMatch(/^RFIND-[0-9]{2}$/u);
    expect(detail?.report).toBeDefined();
    expect((detail?.gateOutcome as { readonly appended?: boolean })?.appended).toBe(true);
    // F-32: an unreadable HEAD discloses the skipped append instead of hiding it.
    harness.setHead("");
    const skipped = await harness.run(["change", CHANGE_REF]);
    expect(skipped.exitCode).toBe(1);
    const skippedDetail = skipped.envelope?.detail as Record<string, unknown> | undefined;
    expect(skippedDetail?.gateOutcome).toMatchObject({
      appended: false,
      code: "capsule.append-skipped",
    });
    harness.setHead("sha-fail");
    expect(harness.contractBytes()).toBe(before);
    expect(harness.folderFiles()).toEqual([`chg-${CHANGE_REF}-contract.yaml`, "events.jsonl"]);
  }, 30_000);
});

describe("TC-LINT-005 canonical, budget, duplicate, reference and provenance codes each raise", () => {
  test("canonical divergence, byte cap, duplicate identifier, unresolved reference and missing provenance each raise their code", () => {
    const cases = [
      {
        contract: `${canonical(baseValue())}# hand edit\n`,
        code: "change.canonical.diverges",
        field: "<document>",
      },
      {
        contract: "x".repeat(300 * 1024),
        code: "change.budget.exceeded",
        field: "<document>",
      },
      {
        contract: duplicateIdentifier(),
        code: "change.id.duplicate",
        field: "criteria[1].id",
      },
      {
        contract: withObligation({ criterion: "AC-99" }),
        code: "change.ref.unresolved",
        field: "proofs.obligations[0].criterion",
      },
      {
        contract: withGeneratedBy("mystery@0.1.0"),
        code: "change.provenance.missing",
        field: "generatedBy",
      },
    ] as const;
    for (const entry of cases) {
      const target = createHarness({ contract: entry.contract });
      const outcome = lintChange(target.runtime, CHANGE_REF);
      target.dispose();
      if (outcome.ok) throw new Error(`the ${entry.code} fixture passed`);
      expect(outcome.code).toBe(entry.code);
      expect(outcome.field).toBe(entry.field);
    }

    // The writing commit's missing trailer is the same code, named on the commit.
    const untrailed = createHarness({
      contract: canonical(baseValue()),
      writingCommit: { trailer: false },
    });
    const untrailedOutcome = lintChange(untrailed.runtime, CHANGE_REF);
    untrailed.dispose();
    expect(untrailedOutcome.ok).toBe(false);
    if (untrailedOutcome.ok) return;
    expect(untrailedOutcome.code).toBe("change.provenance.missing");
    expect(untrailedOutcome.field).toBe("<commit>");

    // The paired clean control passes, trailer included.
    const clean = createHarness({
      contract: canonical(baseValue()),
      writingCommit: { trailer: true },
    });
    const cleanOutcome = lintChange(clean.runtime, CHANGE_REF);
    clean.dispose();
    expect(cleanOutcome.ok).toBe(true);
  }, 30_000);
});

const IMPACT_SOURCE = "packages/core/src/domain/impact-scan.ts";
const IMPACT_PIN = "tests/behaviour/contract-write-refusals.test.ts";
const IMPACT_IDENTIFIER = "impactLintSymbol";

const lintImpactFacts = (): ImpactFacts => ({
  sourceText: (path) =>
    path === IMPACT_SOURCE ? `export const ${IMPACT_IDENTIFIER} = 1;\n` : undefined,
  referencesOf: (identifiers) =>
    identifiers.includes(IMPACT_IDENTIFIER)
      ? [{ path: IMPACT_PIN, identifier: IMPACT_IDENTIFIER }]
      : [],
});

const impactContract = (
  mutate: (value: Record<string, unknown>) => void = () => undefined,
): string => {
  const value = baseValue();
  const work = value.work as { phases: Record<string, unknown>[] };
  const phase = work.phases[0];
  if (phase === undefined) throw new Error("the lint fixture declares no phase");
  phase.paths = [IMPACT_SOURCE];
  mutate(value);
  return canonical(value);
};

describe("TC-03 GH-544 lint change step 4 reports undeclared pins and clears declared or answered ones", () => {
  test("an undeclared pin fails step 4 with the pinning file and linking identifier", async () => {
    const target = createHarness({
      contract: impactContract(),
      diff: [IMPACT_SOURCE],
      impact: lintImpactFacts(),
    });
    harness = target;
    const bytesBefore = target.contractBytes();
    const outcome = lintChange(target.runtime, CHANGE_REF);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) throw new Error("the undeclared impact pin passed");
    expect(outcome.code).toBe("change.impact.undeclared");
    expect(outcome.field).toBe(IMPACT_PIN);
    expect(outcome.detail).toContain(IMPACT_SOURCE);
    expect(outcome.detail).toContain(IMPACT_IDENTIFIER);
    const report = outcome.report;
    if (report === undefined) throw new Error("the refusal carries no report");
    expect(report.reachedStep).toBe("paths");
    expect(report.steps.map((step) => step.id)).toEqual([...CONTRACT_LINT_STEP_IDS]);
    expect(report.findings).toEqual([
      {
        code: "change.impact.undeclared",
        field: IMPACT_PIN,
        identifier: IMPACT_IDENTIFIER,
        detail: `the declared source path ${IMPACT_SOURCE} is referenced by ${IMPACT_PIN} through identifier ${IMPACT_IDENTIFIER}`,
      },
    ]);
    expect(report.counts).toEqual({ "change.impact.undeclared": 1 });
    expect(LINT_CHANGE_FAILURE_CODES).toContain("change.impact.undeclared");

    const run = await target.run(["change", CHANGE_REF]);
    expect(run.exitCode).toBe(1);
    expect((run.envelope?.error as { readonly code?: unknown } | undefined)?.code).toBe(
      "change.impact.undeclared",
    );
    expect(target.contractBytes()).toBe(bytesBefore);
  }, 30_000);

  test("declaring the pin in work, proofs.tests or goal.docs or answering it clears the finding", () => {
    const variants: readonly [
      string,
      (value: Record<string, unknown>) => void,
      readonly string[],
    ][] = [
      [
        "work path",
        (value) => {
          const work = value.work as { phases: Record<string, unknown>[] };
          work.phases[0] = { ...work.phases[0], paths: [IMPACT_SOURCE, IMPACT_PIN] };
        },
        [IMPACT_SOURCE, IMPACT_PIN],
      ],
      [
        "proofs.tests",
        (value) => {
          const proofs = value.proofs as { tests: Record<string, unknown>[] };
          proofs.tests[0] = { ...proofs.tests[0], path: IMPACT_PIN };
        },
        [IMPACT_SOURCE],
      ],
      [
        "goal.docs",
        (value) => {
          (value.goal as Record<string, unknown>).docs = [IMPACT_PIN];
        },
        [IMPACT_SOURCE],
      ],
      [
        "impactAnswers",
        (value) => {
          (value.work as Record<string, unknown>).impactAnswers = [
            { path: IMPACT_PIN, reason: "the pinning test only asserts the existing symbol" },
          ];
        },
        [IMPACT_SOURCE],
      ],
    ];
    for (const [name, mutate, diff] of variants) {
      const target = createHarness({
        contract: impactContract(mutate),
        diff,
        impact: lintImpactFacts(),
      });
      try {
        const outcome = lintChange(target.runtime, CHANGE_REF);
        expect(outcome.ok, name).toBe(true);
        if (outcome.ok) {
          expect(outcome.report.steps[3]?.status, name).toBe("pass");
        }
      } finally {
        target.dispose();
      }
    }
  }, 30_000);
});

describe("TC-LINT-006 a failure exits 1 with no artifact byte, a pass exits 0, both append one non-gating gate.outcome, and a warning keeps the exit", () => {
  test("a failure exits 1 with no artifact byte, a pass exits 0, both append one non-gating gate.outcome, and a warning keeps the exit", async () => {
    harness = createHarness({
      contract: duplicateIdentifier(),
      measures: { duplicateLineShareMax: 0 },
    });
    harness.setHead("sha-fail");

    // 1. The failing run exits 1 with no artifact byte and one envelope finding.
    const failing = await harness.run(["change", CHANGE_REF]);
    expect(failing.exitCode).toBe(1);
    expect(harness.contractBytes()).toBe(duplicateIdentifier());
    expect(String((failing.envelope?.error as { summary?: unknown })?.summary)).toMatch(
      /RFIND-[0-9]{2}/,
    );
    expect(harness.folderFiles().filter((name) => name.includes("finding"))).toEqual([]);

    // 2. Exactly one non-gating gate.outcome is appended for the failing run.
    const gateEvents = (): ReturnType<LintHarness["events"]> =>
      harness === undefined
        ? []
        : harness.events().filter((event) => event.kind === "gate.outcome");
    const afterFailure = gateEvents();
    expect(afterFailure).toHaveLength(1);
    expect(afterFailure[0]?.writer).toBe("verify");
    expect(Object.keys(afterFailure[0]?.payload ?? {}).sort()).toEqual([
      "gateSet",
      "gates",
      "headSha",
    ]);
    expect(afterFailure[0]?.payload.gateSet).toBe(LINT_CHANGE_GATE_SET);
    expect(afterFailure[0]?.payload.headSha).toBe("sha-fail");
    expect(((afterFailure[0]?.payload.gates ?? []) as readonly unknown[]).length).toBe(9);
    // The capsule opened once, under the delivered version, and only once.
    expect(harness.events().filter((event) => event.kind === "capsule.opened")).toHaveLength(1);

    // 3. The passing run exits 0 and appends the same event once.
    harness.writeContract(canonical(baseValue()));
    harness.setHead("sha-pass");
    const passing = await harness.run(["change", CHANGE_REF]);
    expect(passing.exitCode).toBe(0);
    const afterPass = gateEvents();
    expect(afterPass).toHaveLength(2);
    expect(afterPass[1]?.writer).toBe("verify");
    expect(afterPass[1]?.payload.headSha).toBe("sha-pass");

    // 4. A warning keeps the exit and never changes the verdict.
    harness.writeContract(warningContract());
    harness.setHead("sha-warn");
    const warning = await harness.run(["change", CHANGE_REF]);
    expect(warning.exitCode).toBe(0);
    const warningData = warning.envelope?.data as {
      readonly verdict?: unknown;
      readonly warnings?: readonly { readonly kind?: unknown }[];
    };
    expect(warningData.verdict).toBe("pass");
    expect(warningData.warnings?.some((entry) => entry.kind === "measure")).toBe(true);

    // 5. The event adds no kind, bumps no envelope version and adds no alias.
    const afterWarning = gateEvents();
    expect(afterWarning).toHaveLength(3);
    expect(afterWarning.map((event) => event.kind)).toEqual([
      "gate.outcome",
      "gate.outcome",
      "gate.outcome",
    ]);
    for (const event of afterWarning) {
      expect(event.writer).toBe("verify");
    }
  }, 30_000);
});

describe("TC-LINT-005 the clean control never carries a defect code", () => {
  test("the clean control passes with the five defect fixtures refused", () => {
    const clean = createHarness();
    const outcome = lintChange(clean.runtime, CHANGE_REF);
    clean.dispose();
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.report.verdict).toBe("pass");
    expect(outcome.report.findings).toEqual([]);
    for (const finding of outcome.report.findings) {
      expect(LINT_CHANGE_FAILURE_CODES).toContain(finding.code);
    }
  }, 30_000);
});

describe("TC-LINT-001 the unmodified write-path rule applies only once delivery has started (N-1)", () => {
  test("a fresh contract passes before delivery and the rule still refuses an untouched path once started", () => {
    // Pre-delivery: the diff carries only the change folder, so no declared
    // write path is modified. The contract must pass and disclose the state.
    const fresh = createHarness({ diff: [] });
    const freshOutcome = lintChange(fresh.runtime, CHANGE_REF);
    fresh.dispose();
    expect(freshOutcome.ok).toBe(true);
    if (!freshOutcome.ok) return;
    expect(freshOutcome.report.warnings.some((w) => w.kind === "change.paths.not-started")).toBe(
      true,
    );
    expect(freshOutcome.report.findings).toEqual([]);

    // Delivery started: one declared write path is in the diff, so the other
    // declared write path must be modified too.
    const value = baseValue();
    const phase = (value.work as { phases: Record<string, unknown>[] }).phases[0];
    if (phase === undefined) throw new Error("the fixture declares no phase");
    phase.paths = ["packages/core/src/domain/probe.ts", "packages/core/src/domain/untouched.ts"];
    const started = createHarness({
      contract: canonical(value),
      diff: ["packages/core/src/domain/probe.ts"],
      pathExists: () => true,
    });
    const startedOutcome = lintChange(started.runtime, CHANGE_REF);
    started.dispose();
    expect(startedOutcome.ok).toBe(false);
    if (startedOutcome.ok) return;
    expect(startedOutcome.code).toBe("change.paths.unmodified");
    expect(startedOutcome.field).toContain("paths[1]");
  }, 30_000);
});

describe("TC-LINT-001 compact rules 2 and 3 and the path step are stored-form rules (F-18, F-20)", () => {
  test("a step outside its phase, a repeated step path, a glob and a folder prefix are judged correctly", () => {
    // F-18 rule 2: a step's own path outside its phase is refused.
    const outside = baseValue();
    const outsidePhase = (outside.work as { phases: Record<string, unknown>[] }).phases[0];
    if (outsidePhase === undefined) throw new Error("the fixture declares no phase");
    outsidePhase.steps = [
      {
        id: "PH-01-S01",
        action: "Write the contract",
        verify: [{ gate: "pnpm check" }],
        paths: ["docs/outside.md"],
      },
    ];
    const outsideHarness = createHarness({ contract: canonical(outside) });
    const outsideOutcome = lintChange(outsideHarness.runtime, CHANGE_REF);
    outsideHarness.dispose();
    expect(outsideOutcome.ok).toBe(false);
    if (!outsideOutcome.ok) {
      expect(outsideOutcome.code).toBe("change.paths.out-of-scope");
      expect(outsideOutcome.field).toContain("steps[0].paths[0]");
    }

    // F-18 rule 2: a step repeating its phase's paths is not the stored form.
    const repeated = canonical(baseValue());
    const repeatedStored = repeated.replace(
      '          action: "Write the contract"\n          verify:',
      '          action: "Write the contract"\n          paths: ["packages/core/src/domain/probe.ts"]\n          verify:',
    );
    const repeatedHarness = createHarness({ contract: repeatedStored });
    const repeatedOutcome = lintChange(repeatedHarness.runtime, CHANGE_REF);
    repeatedHarness.dispose();
    expect(repeatedOutcome.ok).toBe(false);
    if (!repeatedOutcome.ok) expect(repeatedOutcome.code).toBe("change.canonical.diverges");

    // F-20: a glob exists when it matches, and a folder prefix is a modified
    // write path when a file inside it changed.
    const value = baseValue();
    const phase = (value.work as { phases: Record<string, unknown>[] }).phases[0];
    if (phase === undefined) throw new Error("the fixture declares no phase");
    phase.paths = ["packages/**/*.ts", "packages/core/src/"];
    const target = createHarness({
      contract: canonical(value),
      pathExists: (path) =>
        path.includes("*") || path.endsWith("/")
          ? true
          : path === "packages/core/src/domain/probe.ts",
      diff: ["packages/core/src/domain/probe.ts"],
    });
    const outcome = lintChange(target.runtime, CHANGE_REF);
    target.dispose();
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.report.diff.paths).toEqual(["packages/core/src/domain/probe.ts"]);
    }
  }, 30_000);
});

describe("TC-08 a path added through path-sync is classified by surface-map and lint rules", () => {
  test("a path-sync addition keeps the surface-map classification and the protected owner gate", async () => {
    const PROTECTED_PATH = ".opencode/agents/probe.md";
    const FLAGGED_PATH = "packages/core/src/contracts/probe.ts";
    const map: SurfaceMap = {
      schemaVersion: "delivery.surface-map.v1",
      flags: {
        contract: ["packages/core/src/contracts/**"],
        "thin-coverage": ["packages/core/src/**"],
      },
      protected: [".opencode/agents/**"],
      thinCoverageBelow: 0.6,
    };
    const mapRead = {
      status: "read" as const,
      base: { ref: "base-sha", map },
      head: { ref: "head-sha", map },
    };
    const pathExists = (path: string): boolean => path === PROTECTED_PATH || path === FLAGGED_PATH;

    const writeTarget = createWriteHarness({ contract: canonical(baseValue()) });
    let syncedLint: LintHarness | undefined;
    let directLint: LintHarness | undefined;
    let classifiedLint: LintHarness | undefined;
    try {
      const form = writeContractForm(
        writeTarget,
        "path-sync-classify.yaml",
        [
          'phase: "PH-01"',
          "add:",
          `  - ${PROTECTED_PATH}`,
          `  - ${FLAGGED_PATH}`,
          "remove:",
          `  - ${DECLARED_PATH}`,
          "",
        ].join("\n"),
      );
      const synced = await invokeWrite(
        writeTarget,
        ["path-sync", CHANGE_REF, "--from-file", form],
        { "--from-file": form, "--role": "coder" },
      );
      expect(synced.arm).toBe("contract");
      const stored = storedContract(writeTarget);
      expect(stored.flags.active).toEqual([]);
      const declaredPaths = stored.work.phases.flatMap((phase) =>
        phase.paths.map((entry) => entry.path),
      );
      expect(declaredPaths).toEqual([PROTECTED_PATH, FLAGGED_PATH]);

      const proposals = proposeFlags({
        map,
        declaredPaths,
        delivered: [],
        activeFlags: stored.flags.active,
      });
      expect(
        proposals.proposals.find(
          (proposal) => proposal.flag === "protected-path" && proposal.path === PROTECTED_PATH,
        ),
      ).toBeDefined();
      expect(
        proposals.proposals.find(
          (proposal) => proposal.flag === "contract" && proposal.path === FLAGGED_PATH,
        ),
      ).toBeDefined();
      expect(
        proposals.proposals.find(
          (proposal) => proposal.flag === "thin-coverage" && proposal.path === FLAGGED_PATH,
        ),
      ).toBeDefined();
      expect(
        proposals.escalationInputs.some((proposal) => proposal.flag === "protected-path"),
      ).toBe(true);

      expect(SHIPPED_GENERATED_BY).toContain("contract path-sync");
      const diff = [PROTECTED_PATH, FLAGGED_PATH];
      syncedLint = createHarness({
        contract: writeTarget.readContractFile() ?? "",
        diff,
        pathExists,
      });

      // TC-11: the fixture list itself recognizes the path-sync provenance with
      // no call-time shippedGeneratedBy override.
      const provenanceOutcome = lintChange(
        {
          ...syncedLint.runtime,
          surfaceMap: { status: "unreadable", detail: "the map read is unavailable here" },
        },
        CHANGE_REF,
      );
      expect(provenanceOutcome.ok).toBe(true);
      if (provenanceOutcome.ok) {
        expect(
          provenanceOutcome.report.findings.some(
            (finding) => finding.code === "change.provenance.missing",
          ),
        ).toBe(false);
        expect(
          provenanceOutcome.report.steps.find((step) => step.id === "provenance")?.status,
        ).toBe("pass");
      }

      const syncedOutcome = lintChange(
        {
          ...syncedLint.runtime,
          surfaceMap: mapRead,
          signedFlags: [],
        },
        CHANGE_REF,
      );
      expect(syncedOutcome.ok).toBe(false);
      if (syncedOutcome.ok) return;
      expect(syncedOutcome.code).toBe("change.map.protected");
      expect(syncedOutcome.report?.scope[0]?.paths).toEqual([PROTECTED_PATH, FLAGGED_PATH]);
      expect(syncedOutcome.report?.findings.map((finding) => finding.code)).toEqual([
        "change.map.protected",
      ]);
      expect(
        syncedOutcome.report?.findings.some(
          (finding) => finding.code === "change.provenance.missing",
        ),
      ).toBe(false);
      const syncedFinding = syncedOutcome.report?.findings[0];

      // A directly declared contract with the same paths is classified identically.
      const directValue = baseValue();
      const directPhase = (directValue.work as { phases: Record<string, unknown>[] }).phases[0];
      if (directPhase === undefined) throw new Error("the fixture declares no phase");
      directPhase.paths = [PROTECTED_PATH, FLAGGED_PATH];
      directLint = createHarness({
        contract: canonical(directValue),
        diff,
        pathExists,
      });
      const directOutcome = lintChange(
        {
          ...directLint.runtime,
          surfaceMap: mapRead,
          signedFlags: [],
        },
        CHANGE_REF,
      );
      expect(directOutcome.ok).toBe(false);
      if (directOutcome.ok) return;
      expect(directOutcome.code).toBe(syncedOutcome.code);
      expect(directOutcome.report?.findings[0]).toEqual(syncedFinding);

      // The normal classify and owner sign-off still gate the protected touch.
      const classified = await write(writeTarget, {
        verb: "classify",
        role: "owner",
        generatedBy: "contract classify@0.1.0",
        idempotencyKey: "idem-10101010101010101010101010101010",
        confirm: ["protected-path"],
      });
      expect(classified.ok).toBe(true);
      classifiedLint = createHarness({
        contract: writeTarget.readContractFile() ?? "",
        diff,
        pathExists,
      });
      const stillUnsigned = lintChange(
        {
          ...classifiedLint.runtime,
          surfaceMap: mapRead,
          signedFlags: [],
        },
        CHANGE_REF,
      );
      expect(stillUnsigned.ok).toBe(false);
      if (!stillUnsigned.ok) expect(stillUnsigned.code).toBe("change.map.protected");
      const signed = lintChange(
        {
          ...classifiedLint.runtime,
          surfaceMap: mapRead,
          signedFlags: ["protected-path"],
        },
        CHANGE_REF,
      );
      expect(signed.ok).toBe(true);
    } finally {
      syncedLint?.dispose();
      directLint?.dispose();
      classifiedLint?.dispose();
      writeTarget.dispose();
    }
  }, 30_000);

  test("TC-11 SHIPPED_GENERATED_BY includes contract path-sync and lintChange over a path-synced contract uses the fixture list without a shippedGeneratedBy override and reports no change.provenance.missing", async () => {
    const SYNCED_PATH = "packages/core/src/synced-probe.ts";
    expect(SHIPPED_GENERATED_BY).toContain("contract path-sync");
    const writeTarget = createWriteHarness({ contract: canonical(baseValue()) });
    let lintHarness: LintHarness | undefined;
    try {
      const form = writeContractForm(
        writeTarget,
        "path-sync-tc11.yaml",
        [
          'phase: "PH-01"',
          "add:",
          `  - ${SYNCED_PATH}`,
          "remove:",
          `  - ${DECLARED_PATH}`,
          "",
        ].join("\n"),
      );
      const synced = await invokeWrite(
        writeTarget,
        ["path-sync", CHANGE_REF, "--from-file", form],
        { "--from-file": form, "--role": "coder" },
      );
      expect(synced.arm).toBe("contract");
      lintHarness = createHarness({
        contract: writeTarget.readContractFile() ?? "",
        diff: [SYNCED_PATH],
        pathExists: (path) => path === SYNCED_PATH,
      });
      const outcome = lintChange(
        {
          ...lintHarness.runtime,
          surfaceMap: { status: "unreadable", detail: "the map read is unavailable here" },
        },
        CHANGE_REF,
      );
      expect(outcome.ok).toBe(true);
      if (outcome.ok) {
        expect(
          outcome.report.findings.some((finding) => finding.code === "change.provenance.missing"),
        ).toBe(false);
        expect(outcome.report.steps.find((step) => step.id === "provenance")?.status).toBe("pass");
      }
    } finally {
      lintHarness?.dispose();
      writeTarget.dispose();
    }
  }, 30_000);
});

describe("TC-LINT-001 an unreadable milestone source is disclosed and applies no rule (N-14)", () => {
  /** The base contract carrying a real tracker milestone. */
  const milestoneContract = (): string => {
    const value = baseValue();
    value.milestone = "M4: test milestone";
    const parsed = parseContractValue(value);
    if (!parsed.ok) throw new Error("the milestone fixture does not parse");
    const compacted = compactContract(parsed.document, {
      gateNames: ["pnpm check", "git diff --check"],
    });
    if (!compacted.ok) throw new Error("the milestone fixture does not compact");
    return emitContractDocument(compacted.document);
  };

  test("the lint passes a milestone-carrying contract offline and discloses that the rule was not applied", () => {
    harness = createHarness({ contract: milestoneContract() });
    const runtime = { ...harness.runtime, milestoneUnreadable: true };
    const outcome = lintChange(runtime, CHANGE_REF);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    // No synthetic `{ required: false }` refused the valid milestone; the run
    // discloses that the source was unreadable and the rule was not applied.
    expect(outcome.report.disclosures).toEqual([
      "the milestone source is unreadable; the milestone rule was not applied",
    ]);
    expect(outcome.report.findings).toEqual([]);
  }, 30_000);

  test("a none header passes when the source was read as no milestone and when it is unreadable (S-2)", () => {
    // The base contract carries `milestone: none`. A source that was read and
    // carries no milestone accepts the exemption; an unreadable source applies
    // no rule and discloses that it did not.
    harness = createHarness();
    const readNone = lintChange({ ...harness.runtime, milestone: { required: false } }, CHANGE_REF);
    expect(readNone.ok).toBe(true);
    if (readNone.ok) expect(readNone.report.findings).toEqual([]);

    harness.dispose();
    harness = createHarness();
    const unread = lintChange({ ...harness.runtime, milestoneUnreadable: true }, CHANGE_REF);
    expect(unread.ok).toBe(true);
    if (!unread.ok) return;
    expect(unread.report.findings).toEqual([]);
    expect(unread.report.disclosures).toEqual([
      "the milestone source is unreadable; the milestone rule was not applied",
    ]);
  }, 30_000);
});

describe("TC-14 GH-544 lint change reports corpus bounds as a non-gating change.impact.bounded warning", () => {
  const noPinsFacts = (diagnostics?: {
    readonly scannedFiles: number;
    readonly truncated: boolean;
    readonly skippedOversize: readonly string[];
  }): ImpactFacts => ({
    sourceText: (path) =>
      path === IMPACT_SOURCE ? `export const ${IMPACT_IDENTIFIER} = 1;\n` : undefined,
    referencesOf: () => [],
    ...(diagnostics === undefined ? {} : { diagnostics: () => diagnostics }),
  });

  test("truncation and oversized corpus skips emit one non-gating warning keeping findings and steps", async () => {
    expect(LINT_CHANGE_WARNING_KINDS).toContain("change.impact.bounded");
    const variants: readonly [
      string,
      {
        readonly scannedFiles: number;
        readonly truncated: boolean;
        readonly skippedOversize: readonly string[];
      },
      readonly string[],
    ][] = [
      [
        "truncated",
        { scannedFiles: 5000, truncated: true, skippedOversize: [] },
        ["truncated", "5000"],
      ],
      [
        "oversized",
        { scannedFiles: 2, truncated: false, skippedOversize: ["tests/big.json", "doc/big.md"] },
        ["tests/big.json", "doc/big.md"],
      ],
      [
        "both",
        { scannedFiles: 5000, truncated: true, skippedOversize: ["tests/big.json"] },
        ["truncated", "tests/big.json"],
      ],
    ];
    for (const [name, diagnostics, phrases] of variants) {
      const target = createHarness({
        contract: impactContract(),
        diff: [IMPACT_SOURCE],
        impact: noPinsFacts(),
        diagnostics,
      });
      try {
        const outcome = lintChange(target.runtime, CHANGE_REF);
        expect(outcome.ok, name).toBe(true);
        if (!outcome.ok) continue;
        expect(outcome.report.reachedStep, name).toBe("measures");
        expect(
          outcome.report.steps.map((step) => step.id),
          name,
        ).toEqual([...CONTRACT_LINT_STEP_IDS]);
        expect(outcome.report.findings, name).toEqual([]);
        const warning = outcome.report.warnings.find(
          (entry) => entry.kind === "change.impact.bounded",
        );
        expect(warning, name).toMatchObject({ kind: "change.impact.bounded", field: "work" });
        for (const phrase of phrases) expect(String(warning?.detail), name).toContain(phrase);

        const run = await target.run(["change", CHANGE_REF]);
        expect(run.exitCode, name).toBe(0);
        const data = run.envelope?.data as {
          readonly verdict?: unknown;
          readonly warnings?: readonly { readonly kind?: unknown }[];
        };
        expect(data.verdict, name).toBe("pass");
        expect(
          data.warnings?.some((entry) => entry.kind === "change.impact.bounded"),
          name,
        ).toBe(true);
      } finally {
        target.dispose();
      }
    }
  }, 30_000);

  test("diagnostics are lazy and skipped when no source path is scanned", () => {
    let calls = 0;
    const facts: ImpactFacts = {
      sourceText: () => undefined,
      referencesOf: () => [],
      diagnostics: () => {
        calls += 1;
        return { scannedFiles: 2, truncated: true, skippedOversize: ["tests/big.json"] };
      },
    };
    const target = createHarness({
      contract: canonical(baseValue()),
      impact: facts,
    });
    try {
      const outcome = lintChange(target.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      expect(calls).toBe(0);
      expect(outcome.report.warnings.some((entry) => entry.kind === "change.impact.bounded")).toBe(
        false,
      );
    } finally {
      target.dispose();
    }
  }, 30_000);

  test("the bounds warning uses the shared helper and injected corpus file cap", () => {
    const facts: ImpactFacts = {
      sourceText: (path) =>
        path === IMPACT_SOURCE ? `export const ${IMPACT_IDENTIFIER} = 1;\n` : undefined,
      referencesOf: () => [],
      corpusFileCap: 1234,
      diagnostics: () => ({
        scannedFiles: 1234,
        truncated: true,
        skippedOversize: ["tests/big.json"],
      }),
    };
    const target = createHarness({
      contract: impactContract(),
      diff: [IMPACT_SOURCE],
      impact: facts,
    });
    try {
      const outcome = lintChange(target.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      const warning = outcome.report.warnings.find(
        (entry) => entry.kind === "change.impact.bounded",
      );
      expect(String(warning?.detail)).toContain("1234-file cap");
      expect(String(warning?.detail)).toContain("tests/big.json");
      expect(String(warning?.detail)).not.toContain("5000");
    } finally {
      target.dispose();
    }
  }, 30_000);

  test("clean or absent diagnostics emit no change.impact.bounded warning", () => {
    for (const [name, diagnostics] of [
      ["clean", { scannedFiles: 2, truncated: false, skippedOversize: [] }],
      ["absent", undefined],
    ] as const) {
      const target = createHarness({
        contract: impactContract(),
        diff: [IMPACT_SOURCE],
        impact: noPinsFacts(),
        ...(diagnostics === undefined ? {} : { diagnostics }),
      });
      try {
        const outcome = lintChange(target.runtime, CHANGE_REF);
        expect(outcome.ok, name).toBe(true);
        if (!outcome.ok) continue;
        expect(
          outcome.report.warnings.some((entry) => entry.kind === "change.impact.bounded"),
          name,
        ).toBe(false);
      } finally {
        target.dispose();
      }
    }
  }, 30_000);
});

const SK_HEAD = "sha-path-sync-1";
const SK_STALE_A = "packages/core/src/stale-a.ts";
const SK_STALE_B = "packages/core/src/stale-b.ts";
const SK_KEEP_A = "packages/core/src/keep-a.ts";
const SK_KEEP_B = "packages/core/src/keep-b.ts";
const SK_READ_ONLY = "packages/core/src/read-only.ts";
const SK_ADDED = "packages/core/src/added.ts";

const skStep = (
  id: string,
  action: string,
  paths?: readonly unknown[],
): Record<string, unknown> => ({
  id,
  action,
  ...(paths === undefined ? {} : { paths: [...paths] }),
  verify: [{ gate: "pnpm check" }],
});

const skPhase = (
  id: string,
  title: string,
  paths: readonly unknown[],
  steps: readonly unknown[] = [],
): Record<string, unknown> => ({
  id,
  title,
  goal: "the probe phase lands",
  criteria: ["AC-01"],
  paths: [...paths],
  steps: [...steps],
  verify: [{ gate: "pnpm check" }],
  dependsOn: [],
  handover: { required: false, nextInputs: [] },
});

const skContract = (phases: readonly unknown[]): string => {
  const value = baseValue();
  (value.work as { phases: unknown[] }).phases = [...phases];
  return canonical(value);
};

const skStaleContract = (): string =>
  skContract([
    skPhase(
      "PH-01",
      "Write the probe contract",
      [SK_KEEP_A, SK_STALE_A, { path: SK_READ_ONLY, access: "read" }],
      [skStep("PH-01-S01", "Write the first probe", [SK_STALE_A, SK_KEEP_A])],
    ),
    skPhase(
      "PH-02",
      "Build the probe helper",
      [SK_KEEP_B, SK_STALE_B],
      [skStep("PH-02-S01", "Build the second probe")],
    ),
  ]);

const skDiff = [SK_KEEP_A, SK_KEEP_B, SK_ADDED] as const;

const skPathMessages = (): ((path: string) => readonly string[] | undefined) => {
  const messages: Record<string, readonly string[]> = {
    [SK_ADDED]: ["feat(GH-901): step commit\n\nStep: PH-01-S01\nPhase: PH-01\nRole: coder"],
  };
  return (path) => messages[path];
};

const copyLatestLintOutcome = (
  source: LintHarness,
  target: ReturnType<typeof createWriteHarness>,
): void => {
  const event = [...source.events()]
    .reverse()
    .find(
      (entry) =>
        entry.kind === "gate.outcome" &&
        (entry.payload as { readonly gateSet?: unknown }).gateSet === LINT_CHANGE_GATE_SET,
    );
  if (event === undefined) throw new Error("the lint harness recorded no gate outcome");
  const payload = event.payload as {
    readonly gateSet: string;
    readonly headSha: string;
    readonly gates: readonly unknown[];
  };
  target.appendGateOutcome({
    gateSet: payload.gateSet,
    headSha: payload.headSha,
    gates: payload.gates,
  });
};

const pathSyncArgv = ["path-sync", CHANGE_REF, "--from-diff"] as const;
const pathSyncFlags = { "--from-diff": true, "--role": "coder" } as const;
const pathSyncErrorOf = (
  outcome: Record<string, unknown>,
): { readonly code?: unknown; readonly summary?: unknown } =>
  (outcome.error as { readonly code?: unknown; readonly summary?: unknown } | undefined) ?? {};

describe("TC-01 GH-584 contract path-sync --from-diff reconciles declared paths from the diff", () => {
  test("reconciles stale paths, replays at the same head, refuses a moved head and rejects combined flags", async () => {
    const contract = skStaleContract();
    const diff = [...skDiff];
    const lintBefore = createHarness({ contract, diff, pathExists: () => true });
    let target: ReturnType<typeof createWriteHarness> | undefined;
    let lintAfter: LintHarness | undefined;
    try {
      lintBefore.setHead(SK_HEAD);
      const beforeRun = await lintBefore.run(["change", CHANGE_REF]);
      expect(beforeRun.exitCode).toBe(1);
      expect((beforeRun.envelope?.error as { readonly code?: unknown } | undefined)?.code).toBe(
        "change.paths.unmodified",
      );

      target = createWriteHarness({
        contract,
        diff,
        headSha: SK_HEAD,
        pathCommitMessages: skPathMessages(),
      });
      copyLatestLintOutcome(lintBefore, target);

      const outcome = await invokeWrite(target, pathSyncArgv, pathSyncFlags);
      expect(outcome.arm).toBe("contract");
      expect(outcome.ref).toBe(CHANGE_REF);
      expect(outcome.revision).toBe(2);
      expect(outcome.commitSha).toBe("commit-1");
      expect(outcome.replayed).toBe(false);
      expect(outcome.sections).toEqual(["work"]);
      expect(target.commits).toHaveLength(1);
      expect(target.commits[0]?.files).toEqual([
        `${target.root}/${target.folder}/chg-GH-901-contract.yaml`,
        `${target.root}/${target.folder}/events.jsonl`,
      ]);

      const stored = storedContract(target);
      expect(stored.revision).toBe(2);
      expect(stored.generatedBy).toBe("contract path-sync@0.1.0");
      const pathsOf = (phaseId: string): readonly string[] =>
        (stored.work.phases.find((phase) => phase.id === phaseId)?.paths ?? []).map(
          (entry) => entry.path,
        );
      expect([...pathsOf("PH-01")].sort()).toEqual([SK_ADDED, SK_KEEP_A, SK_READ_ONLY].sort());
      expect(pathsOf("PH-01")).not.toContain(SK_STALE_A);
      expect(pathsOf("PH-02")).toEqual([SK_KEEP_B]);
      expect(pathsOf("PH-02")).not.toContain(SK_STALE_B);
      const readOnly = stored.work.phases
        .find((phase) => phase.id === "PH-01")
        ?.paths.find((entry) => entry.path === SK_READ_ONLY);
      expect(readOnly?.access).toBe("read");
      expect(
        stored.work.phases
          .find((phase) => phase.id === "PH-01")
          ?.steps.find((step) => step.id === "PH-01-S01")
          ?.paths?.map((entry) => entry.path),
      ).toEqual([SK_KEEP_A]);
      expect(
        stored.work.phases
          .find((phase) => phase.id === "PH-02")
          ?.steps.find((step) => step.id === "PH-02-S01")?.paths,
      ).toBeUndefined();

      const written = target.events().filter((event) => event.kind === "contract.written");
      expect(written).toHaveLength(1);
      expect(Object.keys(written[0]?.payload ?? {}).sort()).toEqual([
        "reason",
        "revision",
        "sections",
        "throughCommand",
      ]);
      expect(written[0]?.payload.throughCommand).toBe("path-sync");
      expect(written[0]?.payload.sections).toEqual(["work"]);
      expect(written[0]?.payload.revision).toBe(2);
      const reason = String(written[0]?.payload.reason ?? "");
      for (const phrase of [SK_STALE_A, SK_STALE_B, SK_ADDED, "PH-01", "PH-02"]) {
        expect(reason).toContain(phrase);
      }

      lintAfter = createHarness({
        contract: target.readContractFile() ?? "",
        diff,
        pathExists: () => true,
      });
      const afterRun = await lintAfter.run(["change", CHANGE_REF]);
      expect(afterRun.exitCode).toBe(0);

      const bytesAfter = target.readContractFile();
      const eventsAfter = target.events().length;
      const replay = await invokeWrite(target, pathSyncArgv, pathSyncFlags);
      expect(replay.replayed).toBe(true);
      expect(replay.revision).toBe(2);
      expect(target.commits).toHaveLength(1);
      expect(target.events()).toHaveLength(eventsAfter);
      expect(target.readContractFile()).toBe(bytesAfter);

      target.setHeadSha("sha-path-sync-2");
      const stale = await invokeWrite(target, pathSyncArgv, pathSyncFlags);
      const staleError = pathSyncErrorOf(stale);
      expect(staleError.code).toBe("change.ref.unresolved");
      expect(String(staleError.summary)).toContain("stale");
      expect(String(staleError.summary)).toContain(`jaiship lint change ${CHANGE_REF}`);
      expect(target.commits).toHaveLength(1);
      expect(target.events()).toHaveLength(eventsAfter);
      expect(target.readContractFile()).toBe(bytesAfter);

      const form = writeContractForm(target, "combined.yaml", 'phase: "PH-01"\nadd: []\n');
      const combined = await invokeWrite(target, ["path-sync", CHANGE_REF], {
        "--from-file": form,
        "--from-diff": true,
        "--role": "coder",
      });
      expect(pathSyncErrorOf(combined).code).toBeTruthy();
      expect(target.commits).toHaveLength(1);
      expect(target.events()).toHaveLength(eventsAfter);
      expect(target.readContractFile()).toBe(bytesAfter);
    } finally {
      lintBefore.dispose();
      target?.dispose();
      lintAfter?.dispose();
    }
  }, 30_000);
});

describe("TC-02 GH-584 path-sync --from-diff attributes added paths by the bounded commit walk", () => {
  test("skips contract-write and trailerless commits, caps the walk at 20 and falls back to the last phase", async () => {
    const pathA = "packages/core/src/attributed-a.ts";
    const pathB = "packages/core/src/attributed-b.ts";
    const pathC = "packages/core/src/attributed-c.ts";
    const stale = "packages/core/src/attributed-stale.ts";
    const keep1 = "packages/core/src/attributed-keep1.ts";
    const keep2 = "packages/core/src/attributed-keep2.ts";
    const keep3 = "packages/core/src/attributed-keep3.ts";
    const contract = skContract([
      skPhase(
        "PH-01",
        "Write the probe contract",
        [keep1, stale],
        [skStep("PH-01-S01", "Write the probe")],
      ),
      skPhase("PH-02", "Build the probe helper", [keep2], [skStep("PH-02-S01", "Build the probe")]),
      skPhase(
        "PH-03",
        "Verify the probe result",
        [keep3],
        [skStep("PH-03-S01", "Verify the probe")],
      ),
    ]);
    const diff = [keep1, keep2, keep3, pathA, pathB, pathC];
    const messages: Record<string, readonly string[]> = {
      [pathA]: [
        "docs(contract): path sync\n\nContract-Revision: 2\nPhase: PH-03\nRole: coder",
        "feat(GH-901): step commit\n\nStep: PH-01-S01\nPhase: PH-01\nRole: coder",
      ],
      [pathB]: ["chore: trailerless update", "feat(GH-901): phase commit\n\nPhase: PH-02"],
      [pathC]: [
        "chore: absent phase\n\nPhase: PH-99",
        ...Array.from({ length: 19 }, (_, index) => `chore: trailerless ${String(index)}`),
        "feat(GH-901): older commit outside the walk\n\nPhase: PH-01",
      ],
    };
    const target = createWriteHarness({
      contract,
      diff,
      headSha: SK_HEAD,
      pathCommitMessages: (path) => messages[path],
    });
    try {
      target.appendGateOutcome({
        headSha: SK_HEAD,
        gates: [
          { gateId: "paths", verdict: "fail", reason: "change.paths.unmodified" },
          { gateId: "commands", verdict: "skipped", reason: "change.paths.unmodified" },
        ],
      });
      const outcome = await invokeWrite(target, pathSyncArgv, pathSyncFlags);
      expect(outcome.arm).toBe("contract");
      expect(outcome.revision).toBe(2);
      const stored = storedContract(target);
      const pathsOf = (phaseId: string): readonly string[] =>
        (stored.work.phases.find((phase) => phase.id === phaseId)?.paths ?? []).map(
          (entry) => entry.path,
        );
      expect(pathsOf("PH-01")).toContain(pathA);
      expect(pathsOf("PH-01")).not.toContain(pathB);
      expect(pathsOf("PH-02")).toContain(pathB);
      expect(pathsOf("PH-03")).toContain(pathC);
      expect(stored.work.phases.some((phase) => phase.id === "PH-99")).toBe(false);
      expect(pathsOf("PH-01")).not.toContain(pathC);
      const written = target.events().find((event) => event.kind === "contract.written");
      const reason = String(written?.payload.reason ?? "");
      for (const phrase of [pathA, "PH-01", pathB, "PH-02", pathC, "PH-03"]) {
        expect(reason).toContain(phrase);
      }
    } finally {
      target.dispose();
    }
  }, 30_000);

  test("reads a glob-metacharacter path through a literal pathspec and attributes only that exact path", async () => {
    const literalPath = "packages/core/src/glob/a*b.ts";
    const siblingPath = "packages/core/src/glob/axxb.ts";
    const stale = "packages/core/src/glob/stale.ts";
    const keep = "packages/core/src/glob/keep.ts";
    const repo = createTempGitRepository({ label: "gh584-literal-pathspec", seedFiles: {} });
    try {
      repo.write(literalPath, "export const literal = 1;\n");
      repo.run(["add", "--", literalPath]);
      repo.run([
        "commit",
        "-m",
        "feat(GH-901): literal glob path\n\nStep: PH-01-S01\nPhase: PH-01",
      ]);
      repo.write(siblingPath, "export const sibling = 1;\n");
      repo.run(["add", "--", siblingPath]);
      repo.run(["commit", "-m", "feat(GH-901): sibling path\n\nStep: PH-03-S01\nPhase: PH-03"]);
      const seam = createGitBranchSeam({ cwd: repo.root, timeoutMs: 10_000 });
      const messages = await seam.readPathCommitMessages({ ref: "HEAD", path: literalPath });
      expect(messages).toHaveLength(1);
      expect(messages?.[0]).toContain("literal glob path");
      expect(messages?.[0]).not.toContain("sibling path");

      const contract = skContract([
        skPhase(
          "PH-01",
          "Write the probe contract",
          [keep, stale],
          [skStep("PH-01-S01", "Write the probe")],
        ),
        skPhase(
          "PH-02",
          "Build the probe helper",
          [SK_KEEP_B],
          [skStep("PH-02-S01", "Build the probe")],
        ),
        skPhase(
          "PH-03",
          "Verify the probe result",
          [SK_KEEP_A],
          [skStep("PH-03-S01", "Verify the probe")],
        ),
      ]);
      const target = createWriteHarness({
        contract,
        diff: [keep, SK_KEEP_B, SK_KEEP_A, literalPath],
        headSha: SK_HEAD,
        pathCommitMessages: (path) => (path === literalPath ? (messages ?? []) : undefined),
      });
      try {
        target.appendGateOutcome({
          headSha: SK_HEAD,
          gates: [
            { gateId: "paths", verdict: "fail", reason: "change.paths.unmodified" },
            { gateId: "commands", verdict: "skipped", reason: "change.paths.unmodified" },
          ],
        });
        const outcome = await invokeWrite(target, pathSyncArgv, pathSyncFlags);
        expect(outcome.arm).toBe("contract");
        const stored = storedContract(target);
        const pathsOf = (phaseId: string): readonly string[] =>
          (stored.work.phases.find((phase) => phase.id === phaseId)?.paths ?? []).map(
            (entry) => entry.path,
          );
        expect(pathsOf("PH-01")).toContain(literalPath);
        expect(pathsOf("PH-01")).not.toContain(siblingPath);
        expect(pathsOf("PH-03")).not.toContain(literalPath);
      } finally {
        target.dispose();
      }
    } finally {
      repo.cleanup();
    }
  }, 30_000);
});

describe("TC-03 GH-584 path-sync --from-diff refuses a protected path touch whole", () => {
  test("keeps lint change at change.map.protected and refuses with zero bytes, no event and no commit", async () => {
    const PROTECTED = ".opencode/agents/probe.md";
    const map: SurfaceMap = {
      schemaVersion: "delivery.surface-map.v1",
      flags: {
        contract: ["packages/core/src/contracts/**"],
        "thin-coverage": ["packages/core/src/**"],
      },
      protected: [".opencode/agents/**"],
      thinCoverageBelow: 0.6,
    };
    const mapRead: SurfaceMapRead = {
      status: "read",
      base: { ref: "base-sha", map },
      head: { ref: "head-sha", map },
    };
    const contract = skContract([
      skPhase(
        "PH-01",
        "Write the probe contract",
        [SK_KEEP_A, ".opencode/agents/"],
        [skStep("PH-01-S01", "Write the first probe")],
      ),
    ]);
    const diff = [SK_KEEP_A, PROTECTED];
    let lintBefore = createHarness({
      contract,
      diff,
      pathExists: () => true,
    });
    let target: ReturnType<typeof createWriteHarness> | undefined;
    let lintAfter: LintHarness | undefined;
    try {
      lintBefore.setHead(SK_HEAD);
      const lintRun = lintChange(
        { ...lintBefore.runtime, surfaceMap: mapRead, signedFlags: [] },
        CHANGE_REF,
      );
      expect(lintRun.ok).toBe(false);
      if (lintRun.ok) return;
      expect(lintRun.code).toBe("change.map.protected");
      const report = lintRun.report;
      if (report === undefined) throw new Error("the protected lint refusal carries no report");

      target = createWriteHarness({
        contract,
        diff,
        headSha: SK_HEAD,
        surfaceMap: mapRead,
        signedFlags: [],
      });
      target.appendGateOutcome({
        headSha: SK_HEAD,
        gates: report.steps.map((step) => ({
          gateId: step.id,
          verdict: step.status,
          reason: step.findings[0]?.code ?? (step.warnings.length > 0 ? "warn" : "clean"),
        })),
      });
      const fileBefore = target.readContractFile();
      const treeBefore = target.treeHash();
      const eventsBefore = target.events().length;

      const direct = await write(target, {
        verb: "path-sync",
        role: "coder",
        fromDiff: true,
        generatedBy: "contract path-sync@0.1.0",
        idempotencyKey: "idem-path-sync-protected-0000000000000000000000000000",
      });
      expect(direct.ok).toBe(false);
      if (!direct.ok) {
        expect(direct.code).toBe("change.schema.invalid");
        expect(direct.field).toBe("paths");
        expect(direct.detail).toContain("change.map.protected");
      }
      const invoked = await invokeWrite(target, pathSyncArgv, pathSyncFlags);
      const invokedError = pathSyncErrorOf(invoked);
      expect(invokedError.code).toBe("change.schema.invalid");
      expect(String(invokedError.summary)).toContain("change.map.protected");

      expect(target.readContractFile()).toBe(fileBefore);
      expect(target.treeHash()).toBe(treeBefore);
      expect(target.events()).toHaveLength(eventsBefore);
      expect(target.commits).toHaveLength(0);
      const stored = storedContract(target);
      expect(
        stored.work.phases.flatMap((phase) => phase.paths.map((entry) => entry.path)),
      ).not.toContain(PROTECTED);

      lintAfter = createHarness({
        contract: target.readContractFile() ?? "",
        diff,
        pathExists: () => true,
      });
      const afterOutcome = lintChange(
        { ...lintAfter.runtime, surfaceMap: mapRead, signedFlags: [] },
        CHANGE_REF,
      );
      expect(afterOutcome.ok).toBe(false);
      if (!afterOutcome.ok) expect(afterOutcome.code).toBe("change.map.protected");

      // RFIND-16: an undeclared protected path records a path finding first,
      // so the recorded lint reason is a path code and production reaches the
      // live surface-map refusal rather than the non-path-reason branch.
      const liveMapContract = skContract([
        skPhase(
          "PH-01",
          "Write the probe contract",
          [SK_KEEP_A, SK_STALE_A],
          [skStep("PH-01-S01", "Write the first probe")],
        ),
      ]);
      lintBefore.dispose();
      lintBefore = createHarness({
        contract: liveMapContract,
        diff: [SK_KEEP_A, PROTECTED],
        pathExists: () => true,
      });
      lintBefore.setHead(SK_HEAD);
      const liveLint = lintChange(
        { ...lintBefore.runtime, surfaceMap: mapRead, signedFlags: [] },
        CHANGE_REF,
      );
      expect(liveLint.ok).toBe(false);
      if (liveLint.ok) return;
      const liveReport = liveLint.report;
      if (liveReport === undefined) throw new Error("the live map lint carries no report");
      const livePathsStep = liveReport.steps.find((step) => step.id === "paths");
      expect(["change.paths.unmodified", "change.paths.out-of-scope"]).toContain(
        livePathsStep?.findings[0]?.code,
      );
      expect(liveReport.findings.some((finding) => finding.code === "change.map.protected")).toBe(
        true,
      );

      target.dispose();
      target = createWriteHarness({
        contract: liveMapContract,
        diff: [SK_KEEP_A, PROTECTED],
        headSha: SK_HEAD,
        surfaceMap: mapRead,
        signedFlags: [],
        pathCommitMessages: skPathMessages(),
      });
      target.appendGateOutcome({
        headSha: SK_HEAD,
        gates: liveReport.steps.map((step) => ({
          gateId: step.id,
          verdict: step.status,
          reason: step.findings[0]?.code ?? (step.warnings.length > 0 ? "warn" : "clean"),
        })),
      });
      const saveBytes = target.readContractFile();
      const saveEvents = target.events().length;
      const liveRefused = await write(target, {
        verb: "path-sync",
        role: "coder",
        fromDiff: true,
        generatedBy: "contract path-sync@0.1.0",
        idempotencyKey: "idem-path-sync-live-map-0000000000000000000000000000",
      });
      expect(liveRefused.ok).toBe(false);
      if (!liveRefused.ok) {
        expect(liveRefused.code).toBe("change.schema.invalid");
        expect(liveRefused.detail).toContain("change.map.protected");
        expect(liveRefused.detail).toContain("blockers answer");
        expect(liveRefused.detail).toContain("protected-path");
        expect(liveRefused.detail).not.toContain("next: jaiship lint change");
      }
      expect(target.readContractFile()).toBe(saveBytes);
      expect(target.events()).toHaveLength(saveEvents);
      expect(target.commits).toHaveLength(0);
      expect(
        storedContract(target).work.phases.flatMap((phase) =>
          phase.paths.map((entry) => entry.path),
        ),
      ).not.toContain(PROTECTED);
    } finally {
      lintBefore.dispose();
      target?.dispose();
      lintAfter?.dispose();
    }
  }, 30_000);
});

describe("RFIND-13 GH-584 path-sync --from-diff evaluates impact pins on the reconciled draft", () => {
  test("adding the pinning path clears the pin, while an unchanged pin still refuses", async () => {
    const pathOnlyGates = [
      { gateId: "paths", verdict: "fail", reason: "change.paths.out-of-scope" },
      { gateId: "commands", verdict: "skipped", reason: "change.paths.out-of-scope" },
    ];
    const target = createWriteHarness({
      contract: impactContract(),
      diff: [IMPACT_SOURCE, IMPACT_PIN],
      headSha: SK_HEAD,
      impact: lintImpactFacts(),
      pathCommitMessages: (path) =>
        path === IMPACT_PIN
          ? ["feat(GH-901): add the pinning test\n\nStep: PH-01-S01\nPhase: PH-01"]
          : undefined,
    });
    let lintAfter: LintHarness | undefined;
    try {
      target.appendGateOutcome({ headSha: SK_HEAD, gates: pathOnlyGates });
      const outcome = await invokeWrite(target, pathSyncArgv, pathSyncFlags);
      expect(outcome.arm).toBe("contract");
      const stored = storedContract(target);
      const paths = stored.work.phases.flatMap((phase) => phase.paths.map((entry) => entry.path));
      expect(paths).toContain(IMPACT_SOURCE);
      expect(paths).toContain(IMPACT_PIN);
      const reason = String(
        target.events().find((event) => event.kind === "contract.written")?.payload.reason ?? "",
      );
      expect(reason).toContain(IMPACT_PIN);
      expect(reason).toContain("PH-01");

      lintAfter = createHarness({
        contract: target.readContractFile() ?? "",
        diff: [IMPACT_SOURCE, IMPACT_PIN],
        impact: lintImpactFacts(),
        pathExists: () => true,
      });
      expect(lintChange(lintAfter.runtime, CHANGE_REF).ok).toBe(true);
    } finally {
      target.dispose();
      lintAfter?.dispose();
    }
  }, 30_000);
});

describe("RFIND-14 GH-584 path-sync --from-diff stores a deleted path as edit delete", () => {
  test("a deleted undeclared diff path converges and lint change passes", async () => {
    const deletedPath = "doc/decisions/README.md";
    const contract = skStaleContract();
    const diff = [SK_KEEP_A, SK_KEEP_B, deletedPath];
    const target = createWriteHarness({
      contract,
      diff,
      deletedPaths: [deletedPath],
      headSha: SK_HEAD,
      pathCommitMessages: (path) =>
        path === deletedPath
          ? ["docs: remove the old register\n\nStep: PH-01-S01\nPhase: PH-01\nRole: coder"]
          : skPathMessages()(path),
    });
    let lintAfter: LintHarness | undefined;
    try {
      target.appendGateOutcome({
        headSha: SK_HEAD,
        gates: [
          { gateId: "paths", verdict: "fail", reason: "change.paths.out-of-scope" },
          { gateId: "commands", verdict: "skipped", reason: "change.paths.out-of-scope" },
        ],
      });
      const outcome = await invokeWrite(target, pathSyncArgv, pathSyncFlags);
      expect(outcome.arm).toBe("contract");
      const stored = storedContract(target);
      const phase01 = stored.work.phases.find((phase) => phase.id === "PH-01");
      const deletedEntry = phase01?.paths.find((entry) => entry.path === deletedPath);
      expect(deletedEntry?.edit).toBe("delete");
      const reason = String(
        target.events().find((event) => event.kind === "contract.written")?.payload.reason ?? "",
      );
      expect(reason).toContain(deletedPath);
      expect(reason).toContain("delete");

      lintAfter = createHarness({
        contract: target.readContractFile() ?? "",
        diff,
        pathExists: (path) => path !== deletedPath,
      });
      const lintOutcome = lintChange(lintAfter.runtime, CHANGE_REF);
      expect(lintOutcome.ok).toBe(true);
    } finally {
      target.dispose();
      lintAfter?.dispose();
    }
  }, 30_000);
});

describe("RFIND-19 GH-584 path-sync --from-diff reads only candidate additions and discloses a failed read", () => {
  test("a refusing run reads no commit history, a passing run reads only candidates, and a failed read is disclosed", async () => {
    const pathOnlyGates = [
      { gateId: "paths", verdict: "fail", reason: "change.paths.unmodified" },
      { gateId: "commands", verdict: "skipped", reason: "change.paths.unmodified" },
    ];
    const calls: string[] = [];
    const refusedTarget = createWriteHarness({
      contract: skStaleContract(),
      diff: [...skDiff],
      headSha: SK_HEAD,
      readPathCommitMessages: async (path) => {
        calls.push(path);
        return { messages: [] };
      },
    });
    const lazyTarget = createWriteHarness({
      contract: skStaleContract(),
      diff: [...skDiff],
      headSha: SK_HEAD,
      readPathCommitMessages: async (path) => {
        calls.push(path);
        return { messages: ["feat(GH-901): step\n\nStep: PH-01-S01\nPhase: PH-01"] };
      },
    });
    const failedTarget = createWriteHarness({
      contract: skStaleContract(),
      diff: [...skDiff],
      headSha: SK_HEAD,
      readPathCommitMessages: async (path) => {
        calls.push(path);
        return { failure: "the per-path commit read failed" };
      },
    });
    try {
      refusedTarget.appendGateOutcome({
        headSha: SK_HEAD,
        gates: [{ gateId: "paths", verdict: "fail", reason: "change.map.protected" }],
      });
      const refused = await invokeWrite(refusedTarget, pathSyncArgv, pathSyncFlags);
      expect(pathSyncErrorOf(refused).code).toBe("change.schema.invalid");
      expect(calls).toEqual([]);

      lazyTarget.appendGateOutcome({ headSha: SK_HEAD, gates: pathOnlyGates });
      const lazy = await invokeWrite(lazyTarget, pathSyncArgv, pathSyncFlags);
      expect(lazy.arm).toBe("contract");
      expect(calls).toEqual([SK_ADDED]);
      expect(
        storedContract(lazyTarget)
          .work.phases.find((phase) => phase.id === "PH-01")
          ?.paths.map((entry) => entry.path),
      ).toContain(SK_ADDED);

      calls.length = 0;
      failedTarget.appendGateOutcome({ headSha: SK_HEAD, gates: pathOnlyGates });
      const failed = await invokeWrite(failedTarget, pathSyncArgv, pathSyncFlags);
      expect(failed.arm).toBe("contract");
      expect(calls).toEqual([SK_ADDED]);
      const stored = storedContract(failedTarget);
      const addedPhase = stored.work.phases.find((phase) =>
        phase.paths.some((entry) => entry.path === SK_ADDED),
      );
      expect(addedPhase?.id).toBe("PH-02");
      const reason = String(
        failedTarget.events().find((event) => event.kind === "contract.written")?.payload.reason ??
          "",
      );
      expect(reason).toContain("commit attribution unreadable");
      expect(reason).toContain("the per-path commit read failed");
      expect(reason).toContain("PH-02");
    } finally {
      refusedTarget.dispose();
      lazyTarget.dispose();
      failedTarget.dispose();
    }
  }, 30_000);
});

describe("TC-04 GH-584 path-sync --from-diff refuses non-trigger conditions whole", () => {
  test("refuses absent, malformed, stale, green, non-path and live map or impact findings while the path-only control lands", async () => {
    const targets: ReturnType<typeof createWriteHarness>[] = [];
    const make = (options: Parameters<typeof createWriteHarness>[0]) => {
      const target = createWriteHarness(options);
      targets.push(target);
      return target;
    };
    const expectRefused = async (
      target: ReturnType<typeof createWriteHarness>,
      expectedCode: string,
      expectedField: string,
      phrases: readonly string[],
    ): Promise<void> => {
      const fileBefore = target.readContractFile();
      const treeBefore = target.treeHash();
      const eventsBefore = target.events().length;
      const outcome = await write(target, {
        verb: "path-sync",
        role: "coder",
        fromDiff: true,
        generatedBy: "contract path-sync@0.1.0",
        idempotencyKey: "idem-path-sync-refusal-000000000000000000000000000000",
      });
      expect(outcome.ok).toBe(false);
      if (outcome.ok) return;
      expect(outcome.code).toBe(expectedCode);
      expect(outcome.field).toBe(expectedField);
      for (const phrase of phrases) expect(outcome.detail).toContain(phrase);
      expect(target.readContractFile()).toBe(fileBefore);
      expect(target.treeHash()).toBe(treeBefore);
      expect(target.events()).toHaveLength(eventsBefore);
      expect(target.commits).toHaveLength(0);
    };
    const pathOnlyGates = [
      { gateId: "paths", verdict: "fail", reason: "change.paths.unmodified" },
      { gateId: "commands", verdict: "skipped", reason: "change.paths.unmodified" },
    ];
    try {
      const absent = make({
        contract: skStaleContract(),
        diff: [...skDiff],
        headSha: SK_HEAD,
        pathCommitMessages: skPathMessages(),
      });
      await expectRefused(absent, "change.ref.unresolved", "lint", [
        `jaiship lint change ${CHANGE_REF}`,
      ]);

      const malformed = make({
        contract: skStaleContract(),
        diff: [...skDiff],
        headSha: SK_HEAD,
        pathCommitMessages: skPathMessages(),
      });
      malformed.appendGateOutcome({ headSha: SK_HEAD, gates: ["junk"] });
      await expectRefused(malformed, "change.ref.unresolved", "lint", [
        "malformed",
        `jaiship lint change ${CHANGE_REF}`,
      ]);

      const stale = make({
        contract: skStaleContract(),
        diff: [...skDiff],
        headSha: SK_HEAD,
        pathCommitMessages: skPathMessages(),
      });
      stale.appendGateOutcome({ headSha: "sha-old", gates: pathOnlyGates });
      await expectRefused(stale, "change.ref.unresolved", "lint", [
        "stale",
        `jaiship lint change ${CHANGE_REF}`,
      ]);

      const green = make({
        contract: skStaleContract(),
        diff: [...skDiff],
        headSha: SK_HEAD,
        pathCommitMessages: skPathMessages(),
      });
      green.appendGateOutcome({
        headSha: SK_HEAD,
        gates: [
          { gateId: "paths", verdict: "pass", reason: "clean" },
          { gateId: "commands", verdict: "skipped", reason: "clean" },
        ],
      });
      await expectRefused(green, "change.schema.invalid", "paths", [
        `jaiship lint change ${CHANGE_REF}`,
      ]);

      const nonPathReason = make({
        contract: skStaleContract(),
        diff: [...skDiff],
        headSha: SK_HEAD,
        pathCommitMessages: skPathMessages(),
      });
      nonPathReason.appendGateOutcome({
        headSha: SK_HEAD,
        gates: [{ gateId: "paths", verdict: "fail", reason: "change.map.protected" }],
      });
      await expectRefused(nonPathReason, "change.schema.invalid", "paths", [
        "change.map.protected",
      ]);

      const nonPathGate = make({
        contract: skStaleContract(),
        diff: [...skDiff],
        headSha: SK_HEAD,
        pathCommitMessages: skPathMessages(),
      });
      nonPathGate.appendGateOutcome({
        headSha: SK_HEAD,
        gates: [
          ...pathOnlyGates,
          { gateId: "commands", verdict: "fail", reason: "change.command.not-allowed" },
        ],
      });
      await expectRefused(nonPathGate, "change.schema.invalid", "paths", [
        "change.command.not-allowed",
      ]);

      const deletedDeclared = make({
        contract: skStaleContract(),
        diff: [...skDiff],
        deletedPaths: [SK_STALE_A],
        headSha: SK_HEAD,
        pathCommitMessages: skPathMessages(),
      });
      deletedDeclared.appendGateOutcome({
        headSha: SK_HEAD,
        gates: [{ gateId: "paths", verdict: "fail", reason: "change.ref.unresolved" }],
      });
      await expectRefused(deletedDeclared, "change.schema.invalid", "paths", [
        "change.ref.unresolved",
        SK_STALE_A,
        `jaiship contract path-sync ${CHANGE_REF} --from-file --role coder`,
        "include the replacement add path in the same",
      ]);

      const emptyingContract = skContract([
        skPhase(
          "PH-01",
          "Write the probe contract",
          [SK_STALE_A],
          [skStep("PH-01-S01", "Write the probe", [SK_STALE_A])],
        ),
        skPhase(
          "PH-02",
          "Build the probe helper",
          [SK_KEEP_B],
          [skStep("PH-02-S01", "Build the probe helper")],
        ),
      ]);
      const emptying = make({
        contract: emptyingContract,
        diff: [SK_KEEP_B],
        headSha: SK_HEAD,
        pathCommitMessages: () => undefined,
      });
      emptying.appendGateOutcome({ headSha: SK_HEAD, gates: pathOnlyGates });
      await expectRefused(emptying, "change.schema.invalid", "paths", [
        "PH-01",
        `jaiship contract path-sync ${CHANGE_REF} --from-file --role coder`,
        "include the replacement add path in the same",
      ]);

      const narrowMap: SurfaceMap = {
        schemaVersion: "delivery.surface-map.v1",
        flags: {
          contract: ["packages/core/src/contracts/**"],
          "thin-coverage": ["packages/core/src/**"],
        },
        protected: [],
        thinCoverageBelow: 0.6,
      };
      const narrowedRead: SurfaceMapRead = {
        status: "read",
        base: { ref: "base-sha", map: narrowMap },
        head: {
          ref: "head-sha",
          map: {
            ...narrowMap,
            flags: {
              contract: [],
              "thin-coverage": narrowMap.flags["thin-coverage"] ?? [],
            },
          },
        },
      };
      const narrowed = make({
        contract: skStaleContract(),
        diff: [...skDiff],
        headSha: SK_HEAD,
        pathCommitMessages: skPathMessages(),
        surfaceMap: narrowedRead,
        signedFlags: [],
      });
      narrowed.appendGateOutcome({ headSha: SK_HEAD, gates: pathOnlyGates });
      await expectRefused(narrowed, "change.schema.invalid", "paths", ["change.map.narrowed"]);

      const impacted = make({
        contract: impactContract(),
        diff: [IMPACT_SOURCE],
        headSha: SK_HEAD,
        impact: lintImpactFacts(),
      });
      impacted.appendGateOutcome({ headSha: SK_HEAD, gates: pathOnlyGates });
      await expectRefused(impacted, "change.schema.invalid", "paths", ["change.impact.undeclared"]);

      const control = make({
        contract: skStaleContract(),
        diff: [...skDiff],
        headSha: SK_HEAD,
        pathCommitMessages: skPathMessages(),
      });
      control.appendGateOutcome({ headSha: SK_HEAD, gates: pathOnlyGates });
      const controlOutcome = await write(control, {
        verb: "path-sync",
        role: "coder",
        fromDiff: true,
        generatedBy: "contract path-sync@0.1.0",
        idempotencyKey: "idem-path-sync-control-000000000000000000000000000000",
      });
      expect(controlOutcome.ok).toBe(true);
      if (controlOutcome.ok) {
        expect(controlOutcome.report.revisionAfter).toBe(2);
        expect(control.commits).toHaveLength(1);
      }
    } finally {
      for (const target of targets) target.dispose();
    }
  }, 30_000);
});

describe("TC-04 GH-584 path-sync --from-diff lands a replacement in the diff and refuses an over-cap payload", () => {
  test("a stale path replaced in the same diff attributed to its phase lands, and an over-cap generated payload refuses change.budget.exceeded naming the --from-file route", async () => {
    const replacementPath = "packages/core/src/tc04-replacement.ts";
    const pathOnlyGates = [
      { gateId: "paths", verdict: "fail", reason: "change.paths.unmodified" },
      { gateId: "commands", verdict: "skipped", reason: "change.paths.unmodified" },
    ];
    const replacementTarget = createWriteHarness({
      contract: skContract([
        skPhase(
          "PH-01",
          "Write the probe contract",
          [SK_STALE_A],
          [skStep("PH-01-S01", "Write the probe", [SK_STALE_A])],
        ),
      ]),
      diff: [replacementPath],
      headSha: SK_HEAD,
      pathCommitMessages: (path) =>
        path === replacementPath
          ? ["feat(GH-901): replace the stale path\n\nStep: PH-01-S01\nPhase: PH-01"]
          : undefined,
    });
    const overCapTargets: ReturnType<typeof createWriteHarness>[] = [];
    try {
      replacementTarget.appendGateOutcome({ headSha: SK_HEAD, gates: pathOnlyGates });
      const landed = await write(replacementTarget, {
        verb: "path-sync",
        role: "coder",
        fromDiff: true,
        generatedBy: "contract path-sync@0.1.0",
        idempotencyKey: "idem-path-sync-tc04-replaced-000000000000000000000000",
      });
      expect(landed.ok).toBe(true);
      if (landed.ok) expect(landed.report.revisionAfter).toBe(2);
      const storedReplacement = storedContract(replacementTarget);
      const phase = storedReplacement.work.phases.find((entry) => entry.id === "PH-01");
      expect(phase?.paths.map((entry) => entry.path)).toEqual([replacementPath]);
      expect(replacementTarget.commits).toHaveLength(1);
      const landedReason = String(
        replacementTarget.events().find((event) => event.kind === "contract.written")?.payload
          .reason ?? "",
      );
      expect(landedReason).toContain(SK_STALE_A);
      expect(landedReason).toContain(replacementPath);
      expect(landedReason).toContain("PH-01");

      const overCapContract = skContract([
        skPhase(
          "PH-01",
          "Write the probe contract",
          [SK_KEEP_A, SK_STALE_A],
          [skStep("PH-01-S01", "Write the probe", [SK_STALE_A])],
        ),
      ]);
      const overCapAdded = Array.from(
        { length: 60 },
        (_, index) =>
          `packages/core/src/over-cap-${String(index).padStart(2, "0")}-${"x".repeat(80)}.ts`,
      );
      const overCap = createWriteHarness({
        contract: overCapContract,
        diff: [SK_KEEP_A, ...overCapAdded],
        headSha: SK_HEAD,
      });
      overCapTargets.push(overCap);
      overCap.appendGateOutcome({ headSha: SK_HEAD, gates: pathOnlyGates });
      const fileBefore = overCap.readContractFile();
      const treeBefore = overCap.treeHash();
      const eventsBefore = overCap.events().length;
      const refused = await write(overCap, {
        verb: "path-sync",
        role: "coder",
        fromDiff: true,
        generatedBy: "contract path-sync@0.1.0",
        idempotencyKey: "idem-path-sync-tc04-overcap-000000000000000000000000",
      });
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.code).toBe("change.budget.exceeded");
        expect(refused.field).toBe("paths");
        expect(refused.detail).toContain(
          `jaiship contract path-sync ${CHANGE_REF} --from-file --role coder`,
        );
        expect(refused.detail).toContain("32");
        expect(refused.detail).toContain("split the moved paths");
      }
      expect(overCap.readContractFile()).toBe(fileBefore);
      expect(overCap.treeHash()).toBe(treeBefore);
      expect(overCap.events()).toHaveLength(eventsBefore);
      expect(overCap.commits).toHaveLength(0);
    } finally {
      replacementTarget.dispose();
      for (const target of overCapTargets) target.dispose();
    }
  }, 30_000);
});

describe("TC-06 GH-584 path-sync --from-diff changes only declared paths and preserves every identifier", () => {
  test("keeps criteria, facts, decisions, proofs, phase fields, commands, flags and notes deeply equal", async () => {
    const target = createWriteHarness({
      contract: skStaleContract(),
      diff: [...skDiff],
      headSha: SK_HEAD,
      pathCommitMessages: skPathMessages(),
    });
    try {
      target.appendGateOutcome({
        headSha: SK_HEAD,
        gates: [
          { gateId: "paths", verdict: "fail", reason: "change.paths.unmodified" },
          { gateId: "commands", verdict: "skipped", reason: "change.paths.unmodified" },
        ],
      });
      const before = storedContract(target);
      const beforeIds = collectContractIdentifiers(before);
      const outcome = await invokeWrite(target, pathSyncArgv, pathSyncFlags);
      expect(outcome.arm).toBe("contract");
      const after = storedContract(target);
      expect(collectContractIdentifiers(after)).toEqual(beforeIds);

      const normalize = (document: unknown): unknown => {
        const copy = JSON.parse(JSON.stringify(document)) as Record<string, unknown>;
        copy.revision = 0;
        copy.generatedBy = "";
        const work = copy.work as { readonly phases: Record<string, unknown>[] } | undefined;
        for (const phase of work?.phases ?? []) {
          phase.paths = [];
          for (const step of (phase.steps as Record<string, unknown>[] | undefined) ?? []) {
            step.paths = [];
          }
        }
        return copy;
      };
      expect(normalize(after)).toEqual(normalize(before));
      expect(after.criteria).toEqual(before.criteria);
      expect(after.facts).toEqual(before.facts);
      expect(after.decisions).toEqual(before.decisions);
      expect(after.proofs).toEqual(before.proofs);
      expect(after.flags).toEqual(before.flags);
      expect(after.work.commands).toEqual(before.work.commands);
      expect(after.notes).toEqual(before.notes);
      expect(
        after.work.phases.map((phase) => ({
          id: phase.id,
          title: phase.title,
          goal: phase.goal,
          criteria: phase.criteria,
          verify: phase.verify,
          dependsOn: phase.dependsOn,
          handover: phase.handover,
          executor: phase.executor,
        })),
      ).toEqual(
        before.work.phases.map((phase) => ({
          id: phase.id,
          title: phase.title,
          goal: phase.goal,
          criteria: phase.criteria,
          verify: phase.verify,
          dependsOn: phase.dependsOn,
          handover: phase.handover,
          executor: phase.executor,
        })),
      );
      const beforePaths = before.work.phases.flatMap((phase) =>
        phase.paths.map((entry) => entry.path),
      );
      const afterPaths = after.work.phases.flatMap((phase) =>
        phase.paths.map((entry) => entry.path),
      );
      expect(afterPaths).not.toEqual(beforePaths);

      const written = target.events().find((event) => event.kind === "contract.written");
      expect(Object.keys(written?.payload ?? {}).sort()).toEqual([
        "reason",
        "revision",
        "sections",
        "throughCommand",
      ]);
      const reason = String(written?.payload.reason ?? "");
      for (const phrase of [SK_STALE_A, SK_STALE_B, SK_ADDED, "PH-01", "PH-02"]) {
        expect(reason).toContain(phrase);
      }
    } finally {
      target.dispose();
    }
  }, 30_000);
});

const ADMISSION_HEAD = "sha-admission-head";

const admissionGateEvent = (input: {
  readonly sequence: number;
  readonly gateSet: string;
  readonly headSha: string;
  readonly gates: readonly Readonly<Record<string, unknown>>[];
}): CapsuleEvent => ({
  schemaId: "delivery.capsule.event.v3",
  sequence: input.sequence,
  eventKey: `admission-gate-${String(input.sequence)}`,
  workItemRef: "GH-999",
  runId: "admission",
  kind: "gate.outcome",
  writer: "verify",
  occurredAt: "2026-12-19T00:00:00.000Z",
  payload: {
    gateSet: input.gateSet,
    headSha: input.headSha,
    gates: [...input.gates],
  },
});

const preflightGreen = (sequence = 1, headSha = ADMISSION_HEAD): CapsuleEvent =>
  admissionGateEvent({
    sequence,
    gateSet: "change.preflight.v1",
    headSha,
    gates: [
      { gateId: "citations", verdict: "pass", reason: "clean" },
      { gateId: "commands", verdict: "skipped", reason: "clean" },
    ],
  });

const admissionLintPathOnly = (
  sequence: number,
  headSha = ADMISSION_HEAD,
  reason = "change.paths.unmodified",
  extra: readonly Readonly<Record<string, unknown>>[] = [],
): CapsuleEvent =>
  admissionGateEvent({
    sequence,
    gateSet: LINT_CHANGE_GATE_SET,
    headSha,
    gates: [
      { gateId: "paths", verdict: "fail", reason },
      ...extra,
      { gateId: "commands", verdict: "skipped", reason },
    ],
  });

const admissionContractWritten = (sequence: number): CapsuleEvent => ({
  schemaId: "delivery.capsule.event.v3",
  sequence,
  eventKey: `admission-contract-${String(sequence)}`,
  workItemRef: "GH-999",
  runId: "admission",
  kind: "contract.written",
  writer: "contract",
  occurredAt: "2026-12-19T00:00:01.000Z",
  payload: {
    revision: 2,
    sections: ["work"],
    reason: "path sync",
    throughCommand: "path-sync",
  },
});

describe("TC-05 GH-584 step done admission refuses a path-only lint failure", () => {
  test("recordedAdmissionDecision refuses at the current head naming path-sync, and stale or post-contract.written naming lint change", () => {
    const events = [preflightGreen(), admissionLintPathOnly(2)];
    const first = recordedAdmissionDecision({
      changeRef: "GH-999",
      events,
      currentHeadSha: ADMISSION_HEAD,
    });
    expect(first.ok).toBe(false);
    if (first.ok) return;
    expect(first.code).toBe("change.ref.unresolved");
    expect(first.detail).toContain("change.paths.unmodified");
    expect(first.detail).toContain("jaiship contract path-sync GH-999 --from-diff --role coder");
    expect(first.finding).toMatch(/^RFIND-[0-9]{2}$/u);
    const second = recordedAdmissionDecision({
      changeRef: "GH-999",
      events,
      currentHeadSha: ADMISSION_HEAD,
    });
    expect(second).toEqual(first);

    const outOfScope = recordedAdmissionDecision({
      changeRef: "GH-999",
      events: [
        preflightGreen(),
        admissionLintPathOnly(2, ADMISSION_HEAD, "change.paths.out-of-scope"),
      ],
      currentHeadSha: ADMISSION_HEAD,
    });
    expect(outOfScope.ok).toBe(false);
    if (!outOfScope.ok) {
      expect(outOfScope.detail).toContain("change.paths.out-of-scope");
      expect(outOfScope.detail).toContain(
        "jaiship contract path-sync GH-999 --from-diff --role coder",
      );
    }

    const absentHeadFact = recordedAdmissionDecision({ changeRef: "GH-999", events });
    expect(absentHeadFact.ok).toBe(false);
    if (!absentHeadFact.ok) {
      expect(absentHeadFact.detail).toContain(
        "jaiship contract path-sync GH-999 --from-diff --role coder",
      );
    }

    const clearableTrue = recordedAdmissionDecision({
      changeRef: "GH-999",
      events,
      currentHeadSha: ADMISSION_HEAD,
      pathOnlyMissClearable: true,
    });
    expect(clearableTrue.ok).toBe(false);
    if (!clearableTrue.ok) {
      expect(clearableTrue.detail).toContain(
        "jaiship contract path-sync GH-999 --from-diff --role coder",
      );
    }

    const notClearable = recordedAdmissionDecision({
      changeRef: "GH-999",
      events,
      currentHeadSha: ADMISSION_HEAD,
      pathOnlyMissClearable: false,
    });
    expect(notClearable).toEqual({ ok: true });

    const stale = recordedAdmissionDecision({
      changeRef: "GH-999",
      events: [preflightGreen(), admissionLintPathOnly(2, "sha-old")],
      currentHeadSha: ADMISSION_HEAD,
    });
    expect(stale.ok).toBe(false);
    if (!stale.ok) {
      expect(stale.code).toBe("change.ref.unresolved");
      expect(stale.detail).toContain("jaiship lint change GH-999");
      expect(stale.finding).toMatch(/^RFIND-[0-9]{2}$/u);
    }

    const staleNotClearable = recordedAdmissionDecision({
      changeRef: "GH-999",
      events: [preflightGreen(), admissionLintPathOnly(2, "sha-old")],
      currentHeadSha: ADMISSION_HEAD,
      pathOnlyMissClearable: false,
    });
    expect(staleNotClearable.ok).toBe(false);
    if (!staleNotClearable.ok) {
      expect(staleNotClearable.detail).toContain("jaiship lint change GH-999");
    }

    const postWrite = recordedAdmissionDecision({
      changeRef: "GH-999",
      events: [preflightGreen(), admissionLintPathOnly(2), admissionContractWritten(3)],
      currentHeadSha: ADMISSION_HEAD,
    });
    expect(postWrite.ok).toBe(false);
    if (!postWrite.ok) {
      expect(postWrite.code).toBe("change.ref.unresolved");
      expect(postWrite.detail).toContain("jaiship lint change GH-999");
    }
  }, 30_000);

  test("preflight decisions stay unchanged, lint controls admit, and alreadyDone returns before admission", async () => {
    expect(
      recordedAdmissionDecision({
        changeRef: "GH-999",
        events: [preflightGreen()],
        currentHeadSha: ADMISSION_HEAD,
      }),
    ).toEqual({ ok: true });

    for (const lint of [
      admissionGateEvent({
        sequence: 2,
        gateSet: LINT_CHANGE_GATE_SET,
        headSha: ADMISSION_HEAD,
        gates: [
          { gateId: "paths", verdict: "pass", reason: "clean" },
          { gateId: "commands", verdict: "skipped", reason: "clean" },
        ],
      }),
      admissionLintPathOnly(2, ADMISSION_HEAD, "change.paths.unmodified", [
        { gateId: "commands", verdict: "fail", reason: "change.command.not-allowed" },
      ]),
      admissionLintPathOnly(2, ADMISSION_HEAD, "change.map.protected"),
    ]) {
      expect(
        recordedAdmissionDecision({
          changeRef: "GH-999",
          events: [preflightGreen(), lint],
          currentHeadSha: ADMISSION_HEAD,
        }),
      ).toEqual({ ok: true });
    }

    const preflightRed = recordedAdmissionDecision({
      changeRef: "GH-999",
      events: [
        admissionGateEvent({
          sequence: 1,
          gateSet: "change.preflight.v1",
          headSha: ADMISSION_HEAD,
          gates: [{ gateId: "citations", verdict: "miss", reason: "cited path missing" }],
        }),
        admissionLintPathOnly(2),
      ],
      currentHeadSha: ADMISSION_HEAD,
    });
    expect(preflightRed.ok).toBe(false);
    if (!preflightRed.ok) {
      expect(preflightRed.detail).toContain("jaiship preflight GH-999");
      expect(preflightRed.detail).not.toContain("contract path-sync");
    }
    const preflightAbsent = recordedAdmissionDecision({
      changeRef: "GH-999",
      events: [admissionLintPathOnly(1)],
      currentHeadSha: ADMISSION_HEAD,
    });
    expect(preflightAbsent.ok).toBe(false);
    if (!preflightAbsent.ok) expect(preflightAbsent.detail).toContain("jaiship preflight GH-999");
    const preflightMalformed = recordedAdmissionDecision({
      changeRef: "GH-999",
      events: [
        admissionGateEvent({
          sequence: 1,
          gateSet: "change.preflight.v1",
          headSha: ADMISSION_HEAD,
          gates: ["junk"],
        }),
      ],
      currentHeadSha: ADMISSION_HEAD,
    });
    expect(preflightMalformed.ok).toBe(false);
    if (!preflightMalformed.ok) {
      expect(preflightMalformed.detail).toContain("malformed");
      expect(preflightMalformed.detail).toContain("jaiship preflight GH-999");
    }

    const parsed = parseContractValue(baseValue(), { milestone: { required: false } });
    if (!parsed.ok) throw new Error("the admission fixture contract does not parse");
    const stepDocument = parsed.document;
    const runStepDone = async (
      stepEvents: readonly CapsuleEvent[],
      currentHeadSha = ADMISSION_HEAD,
      pathOnlyMissClearable?: boolean,
    ): Promise<{
      readonly outcome: {
        readonly error?: { readonly code?: unknown; readonly summary?: unknown };
        readonly data?: Record<string, unknown>;
      };
      readonly appends: readonly string[];
      readonly commits: number;
      readonly admissionCalls: number;
    }> => {
      const appends: string[] = [];
      let commits = 0;
      let admissionCalls = 0;
      const runtime: StepCommandRuntime = {
        read: () => ({ ok: true, ref: CHANGE_REF, document: stepDocument }),
        events: () => ({
          ok: true,
          events: stepEvents,
          folder: "tmp/fixture",
          file: "tmp/fixture/events.jsonl",
        }),
        append: (request) => {
          appends.push(request.eventKey);
          return { ok: true, appended: true, eventKey: request.eventKey, sequence: 1 };
        },
        commit: async () => {
          commits += 1;
          return { ok: true, sha: "fixture-sha" };
        },
        nowIso: () => "2026-12-19T00:00:00.000Z",
        runId: "admission-step",
        admission: () => {
          admissionCalls += 1;
          return recordedAdmissionDecision({
            changeRef: CHANGE_REF,
            events: stepEvents,
            currentHeadSha,
            ...(pathOnlyMissClearable === undefined ? {} : { pathOnlyMissClearable }),
          });
        },
      };
      const definition = createStepCommandDefinition(runtime);
      const outcome = (await definition.handler({
        positionals: ["done", CHANGE_REF, "PH-01-S01"],
        flags: { "--role": "coder" },
        brand: SYNTHETIC_BRAND,
      })) as {
        readonly error?: { readonly code?: unknown; readonly summary?: unknown };
        readonly data?: Record<string, unknown>;
      };
      return { outcome, appends, commits, admissionCalls };
    };

    const current = await runStepDone([preflightGreen(), admissionLintPathOnly(2)]);
    expect(current.outcome.error?.code).toBe("change.ref.unresolved");
    expect(String(current.outcome.error?.summary)).toContain(
      `jaiship contract path-sync ${CHANGE_REF} --from-diff --role coder`,
    );
    expect(String(current.outcome.error?.summary)).toMatch(/RFIND-[0-9]{2}/u);
    expect(current.appends).toEqual([]);
    expect(current.commits).toBe(0);

    const clearableTrueStep = await runStepDone(
      [preflightGreen(), admissionLintPathOnly(2)],
      ADMISSION_HEAD,
      true,
    );
    expect(clearableTrueStep.outcome.error?.code).toBe("change.ref.unresolved");
    expect(String(clearableTrueStep.outcome.error?.summary)).toContain(
      `jaiship contract path-sync ${CHANGE_REF} --from-diff --role coder`,
    );
    expect(clearableTrueStep.appends).toEqual([]);
    expect(clearableTrueStep.commits).toBe(0);

    const notClearableStep = await runStepDone(
      [preflightGreen(), admissionLintPathOnly(2)],
      ADMISSION_HEAD,
      false,
    );
    expect(notClearableStep.outcome.error).toBeUndefined();
    expect(notClearableStep.appends).toHaveLength(1);
    expect(notClearableStep.commits).toBe(1);

    const staleStep = await runStepDone([preflightGreen(), admissionLintPathOnly(2, "sha-old")]);
    expect(staleStep.outcome.error?.code).toBe("change.ref.unresolved");
    expect(String(staleStep.outcome.error?.summary)).toContain(`jaiship lint change ${CHANGE_REF}`);
    expect(staleStep.appends).toEqual([]);
    expect(staleStep.commits).toBe(0);

    const postWriteStep = await runStepDone([
      preflightGreen(),
      admissionLintPathOnly(2),
      admissionContractWritten(3),
    ]);
    expect(postWriteStep.outcome.error?.code).toBe("change.ref.unresolved");
    expect(String(postWriteStep.outcome.error?.summary)).toContain(
      `jaiship lint change ${CHANGE_REF}`,
    );
    expect(postWriteStep.appends).toEqual([]);
    expect(postWriteStep.commits).toBe(0);

    const doneEvent: CapsuleEvent = {
      schemaId: "delivery.capsule.event.v3",
      sequence: 4,
      eventKey: "PH-01-S01:done",
      workItemRef: CHANGE_REF,
      runId: "step-write",
      kind: "step.done",
      writer: "step",
      occurredAt: "2026-12-19T00:00:02.000Z",
      payload: { step: "PH-01-S01", phase: "PH-01", role: "coder" },
    };
    const alreadyDone = await runStepDone([preflightGreen(), admissionLintPathOnly(2), doneEvent]);
    expect(alreadyDone.outcome.error).toBeUndefined();
    expect(alreadyDone.outcome.data?.alreadyDone).toBe(true);
    expect(alreadyDone.admissionCalls).toBe(0);
    expect(alreadyDone.appends).toEqual([]);
  }, 30_000);
});

describe("TC-08 GH-584 mid-delivery --from-diff judges emptying on the net reconciled result", () => {
  const phaseOnePath = "packages/core/src/tc08-phase-one.ts";
  const phaseTwoStale = "packages/core/src/tc08-phase-two.ts";
  const phaseTwoReplacement = "packages/core/src/tc08-phase-two-replacement.ts";
  const pathOnlyGates = [
    { gateId: "paths", verdict: "fail", reason: "change.paths.unmodified" },
    { gateId: "commands", verdict: "skipped", reason: "change.paths.unmodified" },
  ];
  const contract = skContract([
    skPhase(
      "PH-01",
      "Write the probe contract",
      [phaseOnePath],
      [skStep("PH-01-S01", "Write the first probe")],
    ),
    skPhase(
      "PH-02",
      "Build the probe helper",
      [phaseTwoStale],
      [skStep("PH-02-S01", "Build the second probe")],
    ),
  ]);
  const diff = [phaseOnePath, phaseTwoReplacement];
  const pathExists = (): boolean => true;

  test("a stale PH-02 path replaced in the same diff attributed to PH-02 lands and lint change is green", async () => {
    let target: ReturnType<typeof createWriteHarness> | undefined;
    let lintAfter: LintHarness | undefined;
    try {
      target = createWriteHarness({
        contract,
        diff,
        headSha: SK_HEAD,
        pathCommitMessages: (path) =>
          path === phaseTwoReplacement
            ? ["feat(GH-901): add the replacement\n\nStep: PH-02-S01\nPhase: PH-02"]
            : undefined,
      });
      target.appendGateOutcome({ headSha: SK_HEAD, gates: pathOnlyGates });
      const landed = await write(target, {
        verb: "path-sync",
        role: "coder",
        fromDiff: true,
        generatedBy: "contract path-sync@0.1.0",
        idempotencyKey: "idem-path-sync-tc08-replaced-00000000000000000000000000",
      });
      expect(landed.ok).toBe(true);
      if (landed.ok) expect(landed.report.revisionAfter).toBe(2);
      const stored = storedContract(target);
      const phaseTwoPaths = (
        stored.work.phases.find((phase) => phase.id === "PH-02")?.paths ?? []
      ).map((entry) => entry.path);
      expect(phaseTwoPaths).toEqual([phaseTwoReplacement]);
      expect(target.commits).toHaveLength(1);
      const reason = String(
        target.events().find((event) => event.kind === "contract.written")?.payload.reason ?? "",
      );
      expect(reason).toContain(phaseTwoStale);
      expect(reason).toContain(phaseTwoReplacement);
      expect(reason).toContain("PH-02");

      lintAfter = createHarness({
        contract: target.readContractFile() ?? "",
        diff,
        pathExists,
      });
      lintAfter.setHead("sha-path-sync-tc08-replaced-2");
      const afterRun = await lintAfter.run(["change", CHANGE_REF]);
      expect(afterRun.exitCode).toBe(0);
    } finally {
      target?.dispose();
      lintAfter?.dispose();
    }
  }, 30_000);

  test("an unreplaced last path refuses naming PH-02 with replacement-add guidance, step done admits only when not clearable, and a --from-file replacement lands green", async () => {
    const lintBefore = createHarness({ contract, diff, pathExists });
    let target: ReturnType<typeof createWriteHarness> | undefined;
    let lintAfter: LintHarness | undefined;
    try {
      lintBefore.setHead(SK_HEAD);
      const beforeRun = await lintBefore.run(["change", CHANGE_REF]);
      expect(beforeRun.exitCode).toBe(1);
      expect((beforeRun.envelope?.error as { readonly code?: unknown } | undefined)?.code).toBe(
        "change.paths.unmodified",
      );

      target = createWriteHarness({
        contract,
        diff,
        headSha: SK_HEAD,
        // The replacement path exists in the diff but is attributed to PH-01, so PH-02 empties.
        pathCommitMessages: (path) =>
          path === phaseTwoReplacement
            ? ["feat(GH-901): unrelated work\n\nPhase: PH-01"]
            : undefined,
      });
      copyLatestLintOutcome(lintBefore, target);
      const fileBefore = target.readContractFile();
      const treeBefore = target.treeHash();
      const eventsBefore = target.events().length;
      const refused = await write(target, {
        verb: "path-sync",
        role: "coder",
        fromDiff: true,
        generatedBy: "contract path-sync@0.1.0",
        idempotencyKey: "idem-path-sync-tc08-00000000000000000000000000000000",
      });
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.code).toBe("change.schema.invalid");
        expect(refused.field).toBe("paths");
        expect(refused.detail).toContain("PH-02");
        expect(refused.detail).toContain(
          `jaiship contract path-sync ${CHANGE_REF} --from-file --role coder`,
        );
        expect(refused.detail).toContain("include the replacement add path in the same");
      }
      expect(target.readContractFile()).toBe(fileBefore);
      expect(target.treeHash()).toBe(treeBefore);
      expect(target.events()).toHaveLength(eventsBefore);
      expect(target.commits).toHaveLength(0);

      const admissionEvents = [preflightGreen(), admissionLintPathOnly(2)];
      const notClearable = recordedAdmissionDecision({
        changeRef: CHANGE_REF,
        events: admissionEvents,
        currentHeadSha: ADMISSION_HEAD,
        pathOnlyMissClearable: false,
      });
      expect(notClearable).toEqual({ ok: true });
      for (const clearability of [true, undefined] as const) {
        const clearable = recordedAdmissionDecision({
          changeRef: CHANGE_REF,
          events: admissionEvents,
          currentHeadSha: ADMISSION_HEAD,
          ...(clearability === undefined ? {} : { pathOnlyMissClearable: clearability }),
        });
        expect(clearable.ok).toBe(false);
        if (!clearable.ok) {
          expect(clearable.detail).toContain(
            `jaiship contract path-sync ${CHANGE_REF} --from-diff --role coder`,
          );
        }
      }

      const form = writeContractForm(
        target,
        "tc08-phase-two.yaml",
        [
          'phase: "PH-02"',
          "add:",
          `  - ${phaseTwoReplacement}`,
          "remove:",
          `  - ${phaseTwoStale}`,
          "",
        ].join("\n"),
      );
      const synced = await invokeWrite(target, ["path-sync", CHANGE_REF, "--from-file", form], {
        "--from-file": form,
        "--role": "coder",
      });
      expect(synced.arm).toBe("contract");
      expect(synced.revision).toBe(2);
      const stored = storedContract(target);
      const phaseTwoPaths = (
        stored.work.phases.find((phase) => phase.id === "PH-02")?.paths ?? []
      ).map((entry) => entry.path);
      expect(phaseTwoPaths).toEqual([phaseTwoReplacement]);

      lintAfter = createHarness({
        contract: target.readContractFile() ?? "",
        diff,
        pathExists,
      });
      lintAfter.setHead("sha-path-sync-tc08-2");
      const afterRun = await lintAfter.run(["change", CHANGE_REF]);
      expect(afterRun.exitCode).toBe(0);
    } finally {
      lintBefore.dispose();
      target?.dispose();
      lintAfter?.dispose();
    }
  }, 30_000);
});

describe("RFIND-15 GH-584 git adapter readPathCommitMessages and deletedPathsSince", () => {
  test("reads newest-first bounded commit messages, applies the 20-commit and 64 KiB caps, and validates refs and paths", async () => {
    const repo = createTempGitRepository({
      label: "gh584-path-commits",
      seedFiles: { "a.txt": "0\n", "b.txt": "0\n", "many.txt": "0\n", "big.txt": "0\n" },
    });
    try {
      repo.write("a.txt", "1\n");
      repo.run(["add", "a.txt"]);
      repo.run(["commit", "-m", "first subject\n\nbody one"]);
      repo.write("a.txt", "2\n");
      repo.run(["add", "a.txt"]);
      repo.run(["commit", "-m", "second subject\n\nPhase: PH-01"]);
      repo.write("b.txt", "1\n");
      repo.run(["add", "b.txt"]);
      repo.run(["commit", "-m", "other path"]);
      for (let index = 0; index < 21; index += 1) {
        repo.write("many.txt", `${String(index)}\n`);
        repo.run(["add", "many.txt"]);
        repo.run(["commit", "-m", `many ${String(index)}`]);
      }
      repo.write("big.txt", "large\n");
      repo.run(["add", "big.txt"]);
      repo.run(["commit", "-m", `large\n\n${"x".repeat(70 * 1024)}`]);
      const seam = createGitBranchSeam({ cwd: repo.root, timeoutMs: 10_000 });

      const recent = await seam.readPathCommitMessages({ ref: "HEAD", path: "a.txt" });
      expect(recent?.length).toBe(3);
      expect(recent?.[0]).toContain("second subject");
      expect(recent?.[0]).toContain("Phase: PH-01");
      expect(recent?.[1]).toContain("first subject");
      expect(recent?.[1]).toContain("body one");
      expect(recent?.[2]).toContain("chore: seed");
      expect(recent?.some((message) => message.includes("\x1e"))).toBe(false);

      const capped = await seam.readPathCommitMessages({
        ref: "HEAD",
        path: "a.txt",
        maxCommits: 2,
      });
      expect(capped?.length).toBe(2);
      const many = await seam.readPathCommitMessages({
        ref: "HEAD",
        path: "many.txt",
        maxCommits: 100,
      });
      expect(many?.length).toBe(20);

      const big = await seam.readPathCommitMessages({ ref: "HEAD", path: "big.txt" });
      expect(big?.length).toBe(1);
      expect(Buffer.byteLength(big?.[0] ?? "", "utf8")).toBeLessThanOrEqual(64 * 1024);

      for (const invalid of [
        { ref: "HEAD", path: "" },
        { ref: "HEAD", path: "-x" },
        { ref: "HEAD", path: "a:b" },
        { ref: "HEAD", path: "a..b" },
        { ref: "HEAD", path: "a\\b" },
        { ref: "..", path: "a.txt" },
      ]) {
        expect(await seam.readPathCommitMessages(invalid), JSON.stringify(invalid)).toBeUndefined();
      }

      repo.write("README-extra.txt", "extra\n");
      repo.run(["add", "README-extra.txt"]);
      repo.run(["commit", "-m", "add extra"]);
      const beforeDelete = repo.run(["rev-parse", "HEAD"]).stdout.trim();
      repo.run(["rm", "b.txt"]);
      repo.run(["commit", "-m", "delete b"]);
      expect(await seam.deletedPathsSince({ ref: beforeDelete })).toEqual(["b.txt"]);
    } finally {
      repo.cleanup();
    }
  }, 30_000);
});

describe("GH-657 admission path classification over the existing lint and surface-map rules", () => {
  test("a diff path outside every declared path yields the blocking change.paths.out-of-scope finding", () => {
    const outsidePath = "packages/core/src/domain/elsewhere.ts";
    const lint = createHarness({
      diff: [outsidePath],
      pathExists: (path) => path === DECLARED_PATH,
    });
    const outcome = lintChange(lint.runtime, CHANGE_REF);
    lint.dispose();
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.code).toBe("change.paths.out-of-scope");
    expect(LINT_CHANGE_FAILURE_CODES).toContain("change.paths.out-of-scope");
    const report = refused(outcome);
    expect(report.findings).toEqual([
      expect.objectContaining({
        code: "change.paths.out-of-scope",
        field: outsidePath,
      }),
    ]);
    expect(report.warnings.some((warning) => warning.kind === "change.paths.undeclared")).toBe(
      false,
    );
  }, 30_000);

  test("a protected surface touch without signed protected-path yields the blocking change.map.protected finding", () => {
    const protectedPath = "packages/core/src/contracts/probe.ts";
    const map: SurfaceMap = {
      schemaVersion: "delivery.surface-map.v1",
      flags: {},
      protected: ["packages/core/src/contracts/**"],
      thinCoverageBelow: 0.6,
    };
    const mapRead = {
      status: "read" as const,
      base: { ref: "base-sha", map },
      head: { ref: "head-sha", map },
    };
    const value = baseValue();
    const phase = (value.work as { phases: Record<string, unknown>[] }).phases[0];
    if (phase === undefined) throw new Error("the fixture declares no phase");
    phase.paths = [protectedPath];
    value.flags = { active: ["protected-path"], removed: [], risks: [] };
    const lint = createHarness({
      contract: canonical(value),
      diff: [protectedPath],
      pathExists: (path) => path === protectedPath,
    });
    const unsigned = lintChange(
      { ...lint.runtime, surfaceMap: mapRead, signedFlags: [] },
      CHANGE_REF,
    );
    const signed = lintChange(
      { ...lint.runtime, surfaceMap: mapRead, signedFlags: ["protected-path"] },
      CHANGE_REF,
    );
    lint.dispose();
    expect(unsigned.ok).toBe(false);
    if (!unsigned.ok) {
      expect(unsigned.code).toBe("change.map.protected");
      expect(refused(unsigned).findings[0]).toMatchObject({
        code: "change.map.protected",
        field: protectedPath,
      });
    }
    expect(signed.ok).toBe(true);
  }, 30_000);

  test("a path inside a declared covered directory is a change.paths.undeclared warning only and keeps the lint passing", () => {
    const coveredDirectory = "packages/core/src/domain/";
    const changedPath = "packages/core/src/domain/probe.ts";
    const value = baseValue();
    const phase = (value.work as { phases: Record<string, unknown>[] }).phases[0];
    if (phase === undefined) throw new Error("the fixture declares no phase");
    phase.paths = [coveredDirectory];
    const lint = createHarness({
      contract: canonical(value),
      diff: [changedPath],
      pathExists: () => true,
    });
    const outcome = lintChange(lint.runtime, CHANGE_REF);
    lint.dispose();
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.report.findings).toEqual([]);
    expect(LINT_CHANGE_WARNING_KINDS).toContain("change.paths.undeclared");
    expect(outcome.report.warnings).toContainEqual(
      expect.objectContaining({
        kind: "change.paths.undeclared",
        field: changedPath,
      }),
    );
    expect(outcome.report.verdict).toBe("pass");
  }, 30_000);
});
