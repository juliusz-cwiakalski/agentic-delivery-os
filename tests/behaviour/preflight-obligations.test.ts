/**
 * TC-PREFLIGHT-006 — every criterion has a `proofs` entry; an unpinned criterion
 * exits 1 with one deterministic mechanical `RFIND-` of category `coverage` in
 * the command envelope, and no finding store is written (GH-435 F-5, AC-F5-6,
 * AC-G1-3, DM-4, DM-5).
 */
import { describe, expect, test } from "bun:test";
import { runPreflight } from "@delivery-os/core";
import {
  baseValue,
  CHANGE_REF,
  canonical,
  createPreflightHarness,
} from "../fixtures/contract/preflight/harness";

/** The base contract with one criterion left unpinned. */
const unpinned = (): string => {
  const value = baseValue();
  const proofs = value.proofs as { obligations: Record<string, unknown>[] };
  proofs.obligations = proofs.obligations.filter((obligation) => obligation.criterion !== "AC-02");
  return canonical(value);
};

describe("TC-PREFLIGHT-006 a criterion without a proof returns a mechanical RFIND of category coverage in the envelope", () => {
  test("a criterion without a proof returns a mechanical RFIND of category coverage in the envelope", async () => {
    // 1. The unpinned criterion is a miss naming it.
    const harness = createPreflightHarness({ contract: unpinned() });
    try {
      const outcome = await runPreflight(harness.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(false);
      if (outcome.ok) throw new Error("the unpinned criterion passed");
      const miss = outcome.report.checks[5]?.misses[0];
      expect(miss?.category).toBe("coverage");
      expect(miss?.code).toBe("change.coverage.missing");
      expect(miss?.subject).toBe("AC-02");
      expect(miss?.field).toBe("criteria[1]");
      // 2. No materiality, no round, and a deterministic identifier.
      expect(miss?.finding).toMatch(/^RFIND-[0-9]{2}$/u);
      expect((miss as unknown as Record<string, unknown>)?.materiality).toBeUndefined();
      expect((miss as unknown as Record<string, unknown>)?.round).toBeUndefined();
    } finally {
      harness.dispose();
    }

    // 3. The command exits 1 and writes no finding store.
    const viaCommand = createPreflightHarness({ contract: unpinned() });
    try {
      const outcome = await viaCommand.run([CHANGE_REF]);
      expect(outcome.exitCode).toBe(1);
      const error = outcome.envelope?.error as Record<string, unknown>;
      expect(error.code).toBe("change.coverage.missing");
      expect(String(error.summary)).toMatch(/finding RFIND-[0-9]{2}$/u);
      const files = viaCommand.folderFiles();
      expect(files.filter((name) => /finding/iu.test(name))).toEqual([]);
    } finally {
      viaCommand.dispose();
    }

    // 4. The clean control passes.
    const clean = createPreflightHarness();
    try {
      const outcome = await runPreflight(clean.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      expect(outcome.report.checks[5]?.status).toBe("pass");
      expect(outcome.report.checks[5]?.checked).toBe(2);
    } finally {
      clean.dispose();
    }

    // 5. The same miss yields the same identifier twice, and the lint agrees
    //    that the fixed contract is pinned.
    const repeat = createPreflightHarness({ contract: unpinned() });
    try {
      const first = await runPreflight(repeat.runtime, CHANGE_REF);
      const second = await runPreflight(repeat.runtime, CHANGE_REF);
      expect(first.ok || second.ok).toBe(false);
      if (first.ok || second.ok) throw new Error("the unpinned run passed");
      expect(first.finding).toBe(second.finding);
      repeat.writeContract(canonical(baseValue()));
      const fixed = await runPreflight(repeat.runtime, CHANGE_REF);
      expect(fixed.ok).toBe(true);
    } finally {
      repeat.dispose();
    }
  });
});
