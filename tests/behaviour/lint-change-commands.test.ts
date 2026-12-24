/**
 * TC-LINT-003 — an off-allowlist vector, an outside cwd and a missing origin are
 * refused with `change.command.not-allowed`, a verify command with no mirrored
 * CI job is reported, and the lint itself executes nothing (AC-F4-3, F-6,
 * AC-G1-7, DM-2, NFR-10).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LintChangeOutcome } from "@delivery-os/core";
import { decideCommandPolicy, lintChange } from "@delivery-os/core";
import { stringify } from "yaml";
import {
  baseValue,
  CHANGE_REF,
  canonical,
  createHarness,
  type LintHarness,
  PROBE_VECTOR,
} from "../fixtures/contract/lint/harness";

const ROOT = process.cwd();

/** The base contract with one verify vector and one cwd on its only step. */
const withStepVerify = (argv: readonly string[], cwd = "."): string => {
  const value = baseValue();
  const work = value.work as { phases: Record<string, unknown>[] };
  const phase = work.phases[0];
  if (phase === undefined) throw new Error("the fixture declares no phase");
  phase.steps = [
    {
      id: "PH-01-S01",
      action: "Write the contract",
      verify: [{ argv: [...argv], cwd, origin: "author" }],
    },
  ];
  return canonical(value);
};

const reportOf = (outcome: LintChangeOutcome) => {
  if (outcome.ok) throw new Error("the lint passed where it was expected to refuse");
  if (outcome.report === undefined) throw new Error("the refusal carries no report");
  return outcome.report;
};

describe("TC-LINT-003 an off-policy command, an outside cwd and a missing origin are refused with the mirrors check", () => {
  test("an off-policy command, an outside cwd and a missing origin are refused with the mirrors check", () => {
    // 1. An off-allowlist vector is refused, naming the slot and the step.
    const offPolicy: LintHarness = createHarness({
      contract: withStepVerify(["rm", "-rf", "build"]),
    });
    const offPolicyOutcome = lintChange(offPolicy.runtime, CHANGE_REF);
    offPolicy.dispose();
    const offPolicyReport = reportOf(offPolicyOutcome);
    expect(
      offPolicyReport.findings.some(
        (finding) =>
          finding.code === "change.command.not-allowed" &&
          finding.field === "work.phases[0].steps[0].verify[0]" &&
          finding.identifier === "PH-01-S01",
      ),
    ).toBe(true);

    // 2. A cwd outside the worktree is refused on the same seam.
    const outsideCwd: LintHarness = createHarness({
      contract: withStepVerify(PROBE_VECTOR, "../outside"),
    });
    const outsideOutcome = lintChange(outsideCwd.runtime, CHANGE_REF);
    outsideCwd.dispose();
    expect(
      reportOf(outsideOutcome).findings.some(
        (finding) => finding.code === "change.command.not-allowed",
      ),
    ).toBe(true);

    // 3. A command with no origin is refused by the pure decision.
    const noOrigin = decideCommandPolicy({
      argv: [...PROBE_VECTOR],
      cwd: ".",
      origin: undefined,
      allowlist: [["bun", "test"]],
      worktreeRoot: ROOT,
    });
    expect(noOrigin.allowed).toBe(false);
    if (!noOrigin.allowed) {
      expect(noOrigin.code).toBe("change.command.not-allowed");
      expect(noOrigin.reason).toBe("origin-absent");
    }

    // 4. A verify command with no mirrored CI job is reported, not refused.
    const noMirror: LintHarness = createHarness({ mirrors: [] });
    const noMirrorOutcome = lintChange(noMirror.runtime, CHANGE_REF);
    noMirror.dispose();
    expect(noMirrorOutcome.ok).toBe(true);
    if (!noMirrorOutcome.ok) return;
    expect(noMirrorOutcome.report.mirrors.missing).toEqual([PROBE_VECTOR.join(" ")]);
    expect(noMirrorOutcome.report.warnings).toContainEqual({
      kind: "ci-mirror-missing",
      field: "work.phases[0].steps[0].verify[0]",
      detail: `the verify command ${PROBE_VECTOR.join(" ")} names no mirrored CI job`,
    });

    // 5. A valid mirror passes.
    const mirrored: LintHarness = createHarness();
    const mirroredOutcome = lintChange(mirrored.runtime, CHANGE_REF);
    mirrored.dispose();
    expect(mirroredOutcome.ok).toBe(true);
    if (!mirroredOutcome.ok) return;
    expect(mirroredOutcome.report.mirrors.missing).toEqual([]);
    expect(mirroredOutcome.report.mirrors.mirrored).toEqual([PROBE_VECTOR.join(" ")]);

    // 6. The lint executes nothing: the domain imports no process surface and
    //    declares no runner seam.
    const source = readFileSync(join(ROOT, "packages/core/src/domain/lint-change.ts"), "utf8");
    expect(source).not.toContain("child_process");
    expect(source).not.toContain("spawn");
    expect(source).not.toContain("execFile");
    expect(Object.keys(createHarness().runtime)).not.toContain("run");

    // 7. A refusal writes nothing: the change folder keeps its one stored file.
    const quiet: LintHarness = createHarness({ contract: withStepVerify(["rm", "-rf", "build"]) });
    lintChange(quiet.runtime, CHANGE_REF);
    expect(quiet.folderFiles()).toEqual([`chg-${CHANGE_REF}-contract.yaml`]);
    quiet.dispose();
  });
});

describe("GH-669 invalid timeoutMs is refused change.schema.invalid before any command runs", () => {
  const withTimeoutVerify = (timeoutMs: unknown): string => {
    const value = baseValue();
    const work = value.work as { phases: { steps: Record<string, unknown>[] }[] };
    const phase = work.phases[0];
    if (phase === undefined) throw new Error("the fixture declares no phase");
    phase.steps = [
      {
        id: "PH-01-S01",
        action: "Write the contract",
        verify: [
          {
            argv: [...PROBE_VECTOR],
            cwd: ".",
            origin: "author",
            timeoutMs,
          },
        ],
      },
    ];
    return stringify(value);
  };

  test("zero, negative, fractional, string and above-600000 timeoutMs are refused by field", () => {
    for (const invalid of [0, -1, 1.5, "100", 600_001]) {
      const harness: LintHarness = createHarness({ contract: withTimeoutVerify(invalid) });
      const outcome = lintChange(harness.runtime, CHANGE_REF);
      const events = harness.events();
      const files = harness.folderFiles();
      const contractBytes = harness.contractBytes();
      harness.dispose();
      const report = reportOf(outcome);
      const failure = report.findings.find(
        (finding) =>
          finding.code === "change.schema.invalid" &&
          finding.field === "work.phases[0].steps[0].verify[0].timeoutMs",
      );
      expect(failure, JSON.stringify(invalid)).toBeDefined();
      expect(failure?.detail).toContain("positive integer");
      expect(failure?.detail).toContain("1..600000");
      expect(events).toEqual([]);
      expect(files).toEqual([`chg-${CHANGE_REF}-contract.yaml`]);
      expect(contractBytes).toBe(withTimeoutVerify(invalid));
    }
    // Existing command-policy refusal reasons remain unchanged.
    const offPolicy = decideCommandPolicy({
      argv: ["rm", "-rf", "build"],
      cwd: ".",
      origin: "author",
      allowlist: [["bun", "test"]],
      worktreeRoot: ROOT,
    });
    expect(offPolicy.allowed).toBe(false);
    if (!offPolicy.allowed) {
      expect(offPolicy.code).toBe("change.command.not-allowed");
      expect(offPolicy.reason).toBe("not-on-allowlist");
    }
  });
});
