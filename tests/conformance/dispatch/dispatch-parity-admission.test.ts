/**
 * TC-ADMIT-001..005 — atomic dispatch admission over the real composed
 * production program and the real state store (GH-347 F-2; DEC-1; TDR-0050).
 *
 * Every case drives the shipped composition (driver D1) with only the declared
 * seams injected. The two concurrent-dispatch scenarios come from the single
 * registry `tests/fixtures/dispatch/parity/cases.ts`; the fence-contention and
 * refusal-table cases use the same latch and harness.
 */
import { describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { projectExitCode } from "../../../packages/cli/src/projection";
import { ERROR_TABLE } from "../../../packages/core/src/contracts/index";
import { parityCasesOf } from "../../fixtures/dispatch/parity/cases";
import { createParityHarness } from "../../fixtures/dispatch/parity/harness";
import { admissionSameRefRace, createFenceLatch } from "../../fixtures/dispatch/parity/interleave";

const sideOf = (observation: Awaited<ReturnType<typeof admissionSameRefRace>>) =>
  observation.results.map((result) => ({
    exit: result.exit,
    code: result.envelope?.error?.code,
    holder: result.envelope?.detail?.holder,
    text: JSON.stringify(result.envelope ?? {}),
  }));

const errorRowExit = (code: string): number => {
  const row = ERROR_TABLE.find((entry) => entry.code === code);
  if (row === undefined) throw new Error(`error row ${code} is not in the table`);
  return projectExitCode(row.projectionClass);
};

describe("TC-ADMIT-001 two concurrent same-ref dispatches receive their declared verdict", () => {
  for (const parked of ["first", "second"] as const) {
    test(`parked=${parked}: exactly one admitted and one queue.single-flight naming the holder`, async () => {
      const observation = await admissionSameRefRace({ parked, label: `admit-race-${parked}` });
      const sides = sideOf(observation);
      expect(sides).toHaveLength(2);
      const admitted = sides.filter((side) => side.exit === 0);
      const refused = sides.filter((side) => side.exit !== 0);
      expect(admitted).toHaveLength(1);
      expect(refused).toHaveLength(1);
      const loser = refused[0];
      expect(loser?.code).toBe("queue.single-flight");
      expect(loser?.exit).toBe(errorRowExit("queue.single-flight"));
      expect(loser?.holder).toBe("dispatch");
      expect(loser?.text).not.toContain("fallback.internal");
      // Cardinality: one acquisition, its release, and the GH-413
      // post-collection withhold's own-heartbeat `renewed` record (F-9), then
      // exactly one attempt record; the refusal appended neither.
      expect(observation.leaseAcquisitions).toBe(1);
      expect(observation.leaseRecords).toBe(3);
      expect(observation.attempts).toHaveLength(1);
      expect(observation.spawns).toBe(1);
      expect(observation.violations).toEqual([]);
    }, 30_000);
  }

  test("the registry carries exactly the declared admission rows", () => {
    const rows = parityCasesOf("admission");
    expect(rows.map((row) => row.id)).toEqual([
      "admission-same-ref-race",
      "admission-other-ref-lease",
      "admission-cap-one-second-ref",
      "admission-cap-two-third-ref",
      "admission-sync-iteration-consumed",
    ]);
    for (const row of rows) expect(row.declaredSeam).toBe("claim");
  }, 30_000);

  test("the registered same-ref scenario is the one asserted above", async () => {
    const entry = parityCasesOf("admission").find((row) => row.id === "admission-same-ref-race");
    if (entry === undefined) throw new Error("the admission registry row is missing");
    const observation = await entry.scenario();
    const sides = sideOf(observation);
    expect(sides.filter((side) => side.exit === 0)).toHaveLength(entry.expected.admitted ?? 1);
    expect(sides.filter((side) => side.exit !== 0)).toHaveLength(entry.expected.refused ?? 1);
  }, 30_000);
});

describe("TC-ADMIT-002 a live other-ref lease refuses queue.lease-conflict pre-session", () => {
  test("the refusal names the holder and appends no attempt, lane, or lease", async () => {
    const entry = parityCasesOf("admission").find((row) => row.id === "admission-other-ref-lease");
    if (entry === undefined) throw new Error("the other-ref registry row is missing");
    const observation = await entry.scenario();
    const result = observation.results[0];
    expect(result?.exit).toBe(errorRowExit("queue.lease-conflict"));
    expect(result?.envelope?.error?.code).toBe("queue.lease-conflict");
    expect(result?.envelope?.error?.summary).toContain("lane-1");
    expect(JSON.stringify(result?.envelope ?? {})).not.toContain("fallback.internal");
    expect(observation.attempts).toHaveLength(0);
    expect(observation.lanes).toHaveLength(0);
    // The seeded lease is the only lease record and is unmodified; the refused
    // dispatch appended no acquisition.
    expect(observation.leaseRecords).toBe(1);
    expect(observation.leaseAcquisitions).toBe(1);
  }, 30_000);
});

describe("TC-ADMIT-003 fence contention is waited out and re-decided, never surfaced", () => {
  test("the dispatch proceeds after the fence frees, with recorded bounded waits", async () => {
    const latch = createFenceLatch();
    const h = createParityHarness({
      label: "admit-fence-wait",
      delay: latch.delay,
      // GH-518: a short bound parks the latch fast while the fence stays live.
      fenceWaitMs: 250,
    });
    try {
      const held = h.holdFence();
      const run = h.run();
      await latch.parked();
      h.releaseFence(held);
      latch.release();
      const result = await run;
      const observation = h.observe();
      expect(result.envelope?.error?.code).toBeUndefined();
      expect(result.exit).toBe(0);
      expect(observation.leaseAcquisitions).toBe(1);
      expect(observation.attempts).toHaveLength(1);
      const waits = observation.waits.filter((wait) => wait.reason === "claim-fence");
      expect(waits.length).toBeGreaterThanOrEqual(1);
      for (const wait of waits) expect(wait.ms).toBeLessThanOrEqual(90_000);
      // A wait is never a verdict: no queue-kind error and no internal identity.
      expect(JSON.stringify(result.envelope ?? {})).not.toContain("fallback.internal");
    } finally {
      h.dispose();
    }
  }, 30_000);
});

describe("TC-ADMIT-004 a persistent state failure keeps its state.* kind at exit 2", () => {
  // GH-518 resolves the default fence wait to 8,000 ms (clamped to 30,000 ms);
  // the case injects a short bound per claim attempt so the claim's 90-second
  // retry budget stays inside the test timeout while the held fence never
  // frees before the refusal lands.
  //
  // GH-472: a writer's acquire recovers a holderless fence older than
  // `staleFenceMs` (30 s) inside its own bounded wait, and this claim's fence
  // budget is one lease TTL. The seeded holder is therefore LIVE only while its
  // recorded acquisition stays inside the window: the case stamps the fence
  // ahead once (the claim's fence wait blocks synchronously, so no timer can
  // renew it) so the scenario still exercises a fence that never frees rather
  // than one the recovery frees.
  test("the durable fence holder is never released: state kind, bounded wait, zero records", {
    timeout: 180_000,
  }, async () => {
    const h = createParityHarness({
      label: "admit-persistent-contention",
      // GH-518: keep each claim attempt short so the durable holder stays live
      // across the claim's 90-second retry budget inside the test timeout.
      fenceWaitMs: 250,
    });
    const held = h.holdFence();
    const fencePath = `${h.stateDirectory}/fence.${encodeURIComponent(held.workspaceId)}.lock`;
    writeFileSync(
      fencePath,
      `${JSON.stringify({
        namespace: held.fenceNamespace,
        token: held.token,
        acquiredAtMs: Date.now() + 600_000,
      })}\n`,
      { mode: 0o600 },
    );
    try {
      const result = await h.run();
      const observation = h.observe();
      const code = result.envelope?.error?.code ?? "";
      expect(result.exit).toBe(2);
      expect(code.startsWith("state.")).toBe(true);
      const row = ERROR_TABLE.find((entry) => entry.code === code);
      expect(row).toBeDefined();
      expect(row?.domainKind).toBe("state");
      expect(row?.projectionClass).toBe("platform-provider");
      expect(JSON.stringify(result.envelope ?? {})).not.toContain("fallback.internal");
      expect(observation.attempts).toHaveLength(0);
      expect(observation.lanes).toHaveLength(0);
      expect(observation.leaseRecords).toBe(0);
      expect(observation.leaseAcquisitions).toBe(0);
      const waits = observation.waits.filter((wait) => wait.reason === "claim-fence");
      const cumulative = waits.reduce((total, wait) => total + wait.ms, 0);
      expect(waits.length).toBeGreaterThan(0);
      expect(cumulative).toBeLessThanOrEqual(90_000);
      expect(waits.length).toBeLessThan(90_000);
    } finally {
      h.dispose();
    }
  });
});

describe("TC-ADMIT-005 every refusal exits its mapped code with zero records", () => {
  test("the refusal table maps to its ERROR_TABLE projection and appends nothing", async () => {
    const refusalRows: readonly {
      readonly label: string;
      readonly code: string;
      readonly seed: () => ReturnType<typeof createParityHarness>;
    }[] = [
      {
        label: "same-ref live lease",
        code: "queue.single-flight",
        seed: () => {
          const h = createParityHarness({ label: "admit-table-same-ref" });
          h.seedLease({ ref: "GH-347", holder: "lane-1" });
          return h;
        },
      },
      {
        label: "other-ref live lease",
        code: "queue.lease-conflict",
        seed: () => {
          const h = createParityHarness({ label: "admit-table-other-ref", extraRefs: ["GH-400"] });
          h.seedLease({ ref: "GH-400", holder: "lane-1" });
          return h;
        },
      },
    ];
    for (const row of refusalRows) {
      const h = row.seed();
      try {
        const result = await h.run();
        expect(result.exit, row.label).toBe(errorRowExit(row.code));
        expect(result.envelope?.error?.code, row.label).toBe(row.code);
        const attempts = await h.run(["dispatch", "attempts", "--ref", "GH-347", "--json"]);
        expect(attempts.exit, row.label).toBe(0);
        const data = attempts.envelope?.data as
          | { readonly matched?: number; readonly attempts?: readonly unknown[] }
          | undefined;
        expect(data?.matched, row.label).toBe(0);
        expect(data?.attempts, row.label).toEqual([]);
        expect(h.observe().attempts, row.label).toHaveLength(0);
        expect(h.observe().lanes, row.label).toHaveLength(0);
      } finally {
        h.dispose();
      }
    }
  }, 30_000);

  test("a refused ref still admits after the live lease is gone", async () => {
    const h = createParityHarness({ label: "admit-recovery", extraRefs: ["GH-400"] });
    try {
      h.seedLease({ ref: "GH-347", holder: "lane-1" });
      const refused = await h.run();
      expect(refused.exit).toBe(errorRowExit("queue.single-flight"));
      // Release the seeded lease through the real primitive, then dispatch again.
      const { releaseQueueLease } = await import("../../../packages/core/src/app/queue");
      const released = releaseQueueLease(h.store, {
        ref: "GH-347",
        holder: "lane-1",
        nowIso: h.clock.nowIso(),
        nowMs: h.clock.nowMs(),
        fenceToken: "release-seeded",
      });
      expect(released.ok).toBe(true);
      const admitted = await h.run();
      expect(admitted.exit).toBe(0);
      expect(h.observe().attempts).toHaveLength(1);
    } finally {
      h.dispose();
    }
  }, 30_000);
});
