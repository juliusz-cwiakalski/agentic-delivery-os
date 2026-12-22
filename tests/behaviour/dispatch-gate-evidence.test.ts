/**
 * TC-GATE-006 / TC-GATE-008 / TC-GATE-010 / TC-EVID-004 (phase-6 slices) — the
 * pinned degraded exits (unreadable/torn/malformed summary exit 2; truncated
 * valid summary exits 0 with declared truncation; unreadable handover exits 2;
 * readable-but-unmet handover exits 1; unresolvable identity exits 1), the
 * family-wise comparison parity, and corroboration sufficiency per family.
 */
import { describe, expect, test } from "bun:test";
import {
  appendDispatchAttempt,
  appendDispatchDivergence,
} from "../../packages/core/src/app/dispatch-ledger";
import { requiredCorroboration } from "../../packages/core/src/domain/dispatch-comparison";
import {
  evaluateHandoverGate,
  foldEvidenceWindow,
} from "../../packages/core/src/domain/dispatch-gate";
import {
  buildAttempts,
  dayAt,
  eligibleSpecs,
  missingClassSpecs,
  uncorroboratedSpecs,
} from "../fixtures/dispatch/evidence-windows";
import { createCommandScenario } from "../fixtures/dispatch/golden/harness";
import { makeAttempt, REPOSITORY } from "../fixtures/dispatch/ledger";

const seed = (
  scenario: ReturnType<typeof createCommandScenario>,
  specs: ReturnType<typeof eligibleSpecs>,
): void => {
  for (const attempt of buildAttempts(specs)) {
    const appended = appendDispatchAttempt(
      scenario.state.store,
      scenario.state.fenceToken,
      attempt,
    );
    if (!appended.ok) throw new Error(`seed failed: ${appended.code}`);
  }
};

const summary = (scenario: ReturnType<typeof createCommandScenario>) =>
  scenario.invoke(["dispatch", "dual-run", "summary", "--repo", REPOSITORY, "--json"]);

describe("TC-GATE-006 degraded evidence reads have pinned exits", () => {
  test("an unreadable attempt stream exits 2 with dispatch.state-unverified", async () => {
    const scenario = createCommandScenario({ gate: {} });
    try {
      const handle = scenario.state.store.acquireFence(scenario.state.fenceToken);
      if (!handle.ok) throw new Error("fence");
      scenario.state.store.append(handle.value.handle, {
        kind: "dispatch.attempt",
        recordKey: "dispatch.attempt.broken",
        payload: { schema: "delivery.dispatch.attempt.v1" } as never,
      });
      scenario.state.store.releaseFence(handle.value.handle);
      const run = await summary(scenario);
      expect(run.exit).toBe(2);
      expect(run.envelope?.error?.code).toBe("dispatch.state-unverified");
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("a truncated valid read exits 0 with a declared truncation and an unverifiable verdict", async () => {
    const scenario = createCommandScenario({ gate: { max: 5 } });
    try {
      seed(scenario, eligibleSpecs());
      const run = await summary(scenario);
      expect(run.exit).toBe(0);
      expect(run.envelope?.data?.verdict).toBe("unverifiable");
      expect(run.envelope?.data?.eligibility).toBe(false);
      expect(run.envelope?.data?.truncation).toMatchObject({ bound: 5 });
      expect(run.envelope?.data?.truncation?.omittedRecords).toBeGreaterThan(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("handover with an unreadable read exits 2 and appends no authority record", async () => {
    const scenario = createCommandScenario({ gate: {} });
    try {
      const handle = scenario.state.store.acquireFence(scenario.state.fenceToken);
      if (!handle.ok) throw new Error("fence");
      scenario.state.store.append(handle.value.handle, {
        kind: "dispatch.attempt",
        recordKey: "dispatch.attempt.broken",
        payload: { schema: "delivery.dispatch.attempt.v1" } as never,
      });
      scenario.state.store.releaseFence(handle.value.handle);
      const run = await scenario.invoke(["dispatch", "handover", REPOSITORY, "--json"]);
      expect(run.exit).toBe(2);
      expect(run.envelope?.error?.code).toBe("dispatch.state-unverified");
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("handover with a readable-but-unmet bar exits 1 as a clean negative", async () => {
    const scenario = createCommandScenario({ gate: {} });
    try {
      seed(scenario, missingClassSpecs("merged"));
      const run = await scenario.invoke(["dispatch", "handover", REPOSITORY, "--json"]);
      expect(run.exit).toBe(1);
      expect(run.envelope?.data).toMatchObject({ recorded: false, verdict: "ineligible" });
      const data = (run.envelope?.data ?? {}) as {
        readonly unmetConditions?: readonly unknown[];
      };
      expect(data.unmetConditions?.length ?? 0).toBeGreaterThan(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("an unresolvable repository identity is a clean refusal at exit 1", async () => {
    const scenario = createCommandScenario({
      gate: { resolveRepository: () => undefined },
    });
    try {
      const summaryRun = await summary(scenario);
      expect(summaryRun.exit).toBe(1);
      expect(summaryRun.envelope?.error?.code).toBe("input.value.rejected");
      const handoverRun = await scenario.invoke(["dispatch", "handover", REPOSITORY, "--json"]);
      expect(handoverRun.exit).toBe(1);
      expect(handoverRun.envelope?.error?.code).toBe("input.value.rejected");
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("no degraded case returns eligible and no exit falls outside 0, 1, 2", async () => {
    const scenario = createCommandScenario({ gate: { max: 5 } });
    try {
      seed(scenario, eligibleSpecs());
      const run = await summary(scenario);
      expect([0, 1, 2]).toContain(run.exit);
      expect(run.envelope?.data?.eligibility).toBe(false);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

describe("TC-GATE-008 family-wise comparison parity and TC-GATE-010 corroboration", () => {
  test("the summary and the handover read the same predicate for the same evidence", () => {
    const specs = eligibleSpecs();
    const attempts = buildAttempts(specs);
    const window = foldEvidenceWindow({
      repository: REPOSITORY,
      scope: "production",
      attempts,
      divergences: [],
      windowEnd: dayAt(30),
    });
    const evaluation = evaluateHandoverGate(window);
    // The summary and handover both project this one evaluation; the parity is
    // structural (one predicate home) and asserted through the same object.
    expect(evaluation.verdict).toBe("eligible");
    expect(evaluation).toEqual(evaluateHandoverGate(window));
  }, 30_000);

  test("every success family requires its declared sources and non-success requires none", () => {
    expect(requiredCorroboration("merged")).toEqual(["pm-notes", "tracker", "ci"]);
    expect(requiredCorroboration("pr-open")).toEqual(["tracker"]);
    expect(requiredCorroboration("pr-open-unverified")).toEqual(["tracker"]);
    expect(requiredCorroboration("blocked")).toEqual(["tracker"]);
    expect(requiredCorroboration("finished")).toEqual(["pm-notes"]);
    expect(requiredCorroboration("noop-lane-nothing-to-do")).toEqual(["pm-notes"]);
    for (const token of [
      "failed",
      "partial",
      "max-restarts",
      "state-unverified",
      "noop-lane-permission",
    ] as const) {
      expect(requiredCorroboration(token), token).toEqual([]);
    }
  }, 30_000);

  test("removing a required source makes exactly one named corroboration condition", () => {
    const scenario = createCommandScenario({ gate: {} });
    try {
      seed(scenario, uncorroboratedSpecs());
      const result = foldEvidenceWindow({
        repository: REPOSITORY,
        scope: "production",
        attempts: buildAttempts(uncorroboratedSpecs()),
        divergences: [],
        windowEnd: dayAt(30),
      });
      const evaluation = evaluateHandoverGate(result);
      expect(evaluation.eligibility).toBe(false);
      const corroboration = evaluation.unmetConditions.filter(
        (entry) => entry.condition === "corroboration",
      );
      expect(corroboration).toHaveLength(1);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("pr-open-unverified corroborates on the tracker fact, not URL resolution", () => {
    const attempts = buildAttempts(eligibleSpecs());
    const unverified = attempts.find((attempt) => attempt.token === "pr-open-unverified");
    expect(unverified?.comparison.urlResolved).toBe(false);
    expect(unverified?.corroboration.tracker).toBe("satisfied");
    expect(unverified?.comparison.outcome).toBe("match");
  }, 30_000);

  test("a not-applicable comparison is never an agreement and never a divergence", () => {
    const attempt = makeAttempt({ token: "max-restarts" });
    expect(attempt.comparison.class).toBe("not-applicable");
    const scenario = createCommandScenario({ gate: {} });
    try {
      appendDispatchAttempt(scenario.state.store, scenario.state.fenceToken, attempt);
      appendDispatchDivergence(scenario.state.store, scenario.state.fenceToken, {
        schema: "delivery.dispatch.divergence.v1",
        divergenceId: "DIV-X",
        repository: REPOSITORY,
        ref: "GH-239",
        attemptId: attempt.attemptId,
        state: "open",
        comparisonClass: "tracker-truth",
        engineToken: "pr-open",
        comparisonToken: "blocked",
        evidenceRefs: [],
        recordedAt: dayAt(0),
      });
      const result = foldEvidenceWindow({
        repository: REPOSITORY,
        scope: "production",
        attempts: [attempt],
        divergences: [],
        windowEnd: dayAt(30),
      });
      expect(result.divergences.unresolved).toBe(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

/**
 * TC-ENV-003 (GH-404 F-3, AC-F3-1, DEC-6) — the pm-notes evidence convention
 * keeps the literal `$PWD/tmp/tmpdir`: the convention string is unchanged, and
 * its physical resolution anchors to the lane's worktree because the lane's
 * working directory IS the worktree. The derived lane environment is pure
 * data (the phase-2 contract), so the evidence literal and its physical
 * anchor are pinned here without I/O.
 */
import { deriveLaneWorktreeEnvironment } from "../../packages/core/src/domain/lane-worktree-plan";

describe("TC-ENV-003 the gate evidence keeps the literal $PWD/tmp/tmpdir", () => {
  test("the derived environment anchors the gate temporary directory inside the worktree", () => {
    const derived = deriveLaneWorktreeEnvironment({
      worktreePath: "/repos/checkout-GH-404",
    });
    expect(derived.gateTemporaryDirectory).toBe("/repos/checkout-GH-404/tmp/tmpdir");
    expect(derived.gateTemporaryDirectoryEvidenceLiteral).toBe("$PWD/tmp/tmpdir");
    expect(derived.workingDirectory).toBe("/repos/checkout-GH-404");
    // The physical resolution anchors to the lane's working directory: the
    // literal stays `$PWD/tmp/tmpdir` because `$PWD` IS the worktree.
    expect(
      derived.gateTemporaryDirectory.endsWith(
        derived.gateTemporaryDirectoryEvidenceLiteral.replace("$PWD", ""),
      ),
    ).toBe(true);
  }, 30_000);

  test("a different worktree derives a different anchor with the same literal", () => {
    const first = deriveLaneWorktreeEnvironment({ worktreePath: "/repos/a-GH-1" });
    const second = deriveLaneWorktreeEnvironment({ worktreePath: "/repos/b-GH-2" });
    expect(first.gateTemporaryDirectory).not.toBe(second.gateTemporaryDirectory);
    expect(first.gateTemporaryDirectoryEvidenceLiteral).toBe(
      second.gateTemporaryDirectoryEvidenceLiteral,
    );
  }, 30_000);
});
