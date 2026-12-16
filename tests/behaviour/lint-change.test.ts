/**
 * TC-LINT-001, TC-LINT-005 and TC-LINT-006 — the nine ordered steps with a
 * first-failure short-circuit, the five defect codes with a clean control, and
 * the run's exit, its zero artifact bytes and its one non-gating `gate.outcome`
 * (AC-F4-1, AC-F4-5, AC-F4-6, AC-G1-7, DM-2, DM-3, EVT-GATE-OUTCOME, NFR-1).
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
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
} from "@delivery-os/core";
import { CONTRACT_LINT_STEP_IDS } from "@delivery-os/core/contracts";
import type { SurfaceMap } from "../../packages/core/src/contracts/surface-map";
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
  });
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
  });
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
  });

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
  });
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
  });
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
  });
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
  });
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
  });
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
  });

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
  });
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
  });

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
  });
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
  });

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
  });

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
  });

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
  });
});
