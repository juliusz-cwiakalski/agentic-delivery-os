/** TC-SPEND-010 — twenty identical join runs differ in no byte (NFR-6). */
import { describe, expect, test } from "bun:test";
import { joinSpendByRunId } from "../../packages/core/src/domain/spend-join";
import { gateEvent, phaseEvent, record } from "../fixtures/spend/join-fixtures";

describe("TC-SPEND-010 determinism", () => {
  test("twenty runs serialise identically", () => {
    const runs = new Set<string>();
    for (let index = 0; index < 20; index += 1) {
      runs.add(
        JSON.stringify(
          joinSpendByRunId({
            ref: "GH-434",
            records: [record("p1"), record("g1")],
            events: [phaseEvent("p1", "delivery"), gateEvent("g1", "ts")],
          }),
        ),
      );
    }
    expect(runs.size).toBe(1);
  });
});

describe("GH-591 indexed join semantic equivalence (TC-02)", () => {
  const buildInput = () => ({
    ref: "GH-591",
    records: [
      record("shared", { input: 10, output: 20 }, 1, 2),
      record("shared", { input: 5, output: 1 }, 2, 3),
      record("dedupe", { output: 10 }, 1, 1),
      record("dedupe-phase", { input: 3 }, 1, 1),
      record("ambig", { input: 7 }, 1, 1),
      record("__proto__", { output: 40 }, 1, 2),
      record("constructor", { cacheRead: 3 }, 1, 1),
      record("", { reasoning: 9 }, 1, 1),
      record("gate-z", { output: 12 }, 1, 1),
      record("orphan-1", { input: 1 }, 1, 1),
      record("orphan-2", { input: 2 }, 1, 1),
    ],
    events: [
      phaseEvent("shared", "delivery"),
      gateEvent("dedupe", "alpha-gate", 1, { bug: 2 }, "delivery"),
      phaseEvent("dedupe-phase", "delivery"),
      gateEvent("ambig", "z-gate", 1, {}, "verify"),
      phaseEvent("__proto__", "gamma"),
      gateEvent("dedupe", "alpha-gate", 1, { bug: 2 }, "delivery"),
      phaseEvent("missing-b", "omega"),
      phaseEvent("dedupe-phase", "delivery"),
      phaseEvent("ambig", "zeta"),
      gateEvent("constructor", "beta-gate", 2, { security: 1 }, "zeta"),
      gateEvent("missing-a", "old-gate", 3, { perf: 1 }, "alpha"),
      phaseEvent("", "alpha"),
      phaseEvent("ambig", "alpha"),
      gateEvent("gate-z", "zeta-gate", 4, { lint: 3 }, "verify"),
      phaseEvent("missing-c", "omega"),
      gateEvent("missing-d", "late-gate", 1, {}, "zeta"),
    ],
    reportPhases: [
      { phase: "delivery", tokens: 140 },
      { phase: "gamma", tokens: 40 },
      { phase: "report-only", tokens: 12 },
    ],
  });

  test("preserves exact attribution, shared-runId records, dedupe, interleaved non-sorted ambiguous candidates, Map-hostile runIds, divergence, missing/unattributed ordering, sorted entries and byte identity", () => {
    const join = joinSpendByRunId(buildInput());

    expect(join.basis).toEqual({
      telemetryRecords: 11,
      capsuleEvents: 16,
      attributed: 8,
      unattributed: 2,
      missing: 4,
      ambiguous: 1,
    });

    expect(join.ambiguous).toEqual([
      { runId: "ambig", candidates: ["gate:z-gate", "phase:zeta", "phase:alpha"] },
    ]);

    expect(join.unattributed).toEqual([
      {
        runId: "orphan-1",
        tokensByClass: { input: 1, output: 100, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
        reason: "no phase or gate event carries this runId",
      },
      {
        runId: "orphan-2",
        tokensByClass: { input: 2, output: 100, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
        reason: "no phase or gate event carries this runId",
      },
    ]);

    expect(join.missing).toEqual([
      {
        dimension: "phase",
        key: "omega",
        runId: "missing-b",
        reason: "no telemetry record carries this runId",
      },
      {
        dimension: "gate",
        key: "old-gate",
        runId: "missing-a",
        reason: "no telemetry record carries this runId",
      },
      {
        dimension: "phase",
        key: "omega",
        runId: "missing-c",
        reason: "no telemetry record carries this runId",
      },
      {
        dimension: "gate",
        key: "late-gate",
        runId: "missing-d",
        reason: "no telemetry record carries this runId",
      },
    ]);

    expect(join.phases).toEqual([
      {
        phase: "alpha",
        tokensByClass: { input: 0, output: 100, reasoning: 9, cacheRead: 0, cacheWrite: 0 },
        absentClasses: [],
        sessions: 1,
        minutes: 1,
        runIds: [""],
      },
      {
        phase: "delivery",
        tokensByClass: { input: 18, output: 121, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
        absentClasses: [],
        sessions: 4,
        minutes: 6,
        runIds: ["shared", "shared", "dedupe-phase"],
      },
      {
        phase: "gamma",
        tokensByClass: { input: 0, output: 40, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
        absentClasses: [],
        sessions: 1,
        minutes: 2,
        runIds: ["__proto__"],
      },
    ]);

    expect(join.gates).toEqual([
      {
        gateSet: "alpha-gate",
        phase: "delivery",
        tokensByClass: { input: 0, output: 10, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
        rounds: 1,
        findingsByCategory: { bug: 2 },
        materiality: { major: 2 },
        runIds: ["dedupe"],
      },
      {
        gateSet: "beta-gate",
        phase: "zeta",
        tokensByClass: { input: 0, output: 100, reasoning: 0, cacheRead: 3, cacheWrite: 0 },
        rounds: 2,
        findingsByCategory: { security: 1 },
        materiality: { major: 1 },
        runIds: ["constructor"],
      },
      {
        gateSet: "zeta-gate",
        phase: "verify",
        tokensByClass: { input: 0, output: 12, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
        rounds: 4,
        findingsByCategory: { lint: 3 },
        materiality: { major: 3 },
        runIds: ["gate-z"],
      },
    ]);

    expect(join.attributionDivergence).toEqual([
      {
        phase: "alpha",
        runIdTokens: 109,
        reportTokens: 0,
        delta: 109,
        counts: { runIdRecords: 1, reportRecords: 0 },
      },
      {
        phase: "delivery",
        runIdTokens: 139,
        reportTokens: 140,
        delta: -1,
        counts: { runIdRecords: 3, reportRecords: 1 },
      },
      {
        phase: "report-only",
        runIdTokens: 0,
        reportTokens: 12,
        delta: -12,
        counts: { runIdRecords: 0, reportRecords: 1 },
      },
    ]);

    const runs = new Set<string>();
    for (let index = 0; index < 20; index += 1) {
      runs.add(JSON.stringify(joinSpendByRunId(buildInput())));
    }
    expect(runs.size).toBe(1);
  });
});
