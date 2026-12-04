/**
 * TC-PREFLIGHT-009 — every check of a ticket's typed block has an obligation; an
 * absent or malformed block is skipped visibly and fails nothing (GH-435 F-11,
 * AC-F11-2, F-5, DM-2).
 */
import { describe, expect, test } from "bun:test";
import { runPreflight } from "@delivery-os/core";
import { CHANGE_REF, createPreflightHarness } from "../fixtures/contract/preflight/harness";

describe("TC-PREFLIGHT-009 every check in a ticket's typed block requires an obligation", () => {
  test("every check in a ticket's typed block requires an obligation", async () => {
    // 1. One uncovered check is a miss naming the check.
    const harness = createPreflightHarness({
      typedBlock: {
        state: "read",
        checks: [
          { id: "AC-01", statement: "the probe passes" },
          { id: "AC-02", statement: "the probe stays green" },
          { id: "CHK-03", statement: "an obligation nobody wrote" },
        ],
      },
    });
    try {
      const outcome = await runPreflight(harness.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(false);
      if (outcome.ok) throw new Error("the uncovered check passed");
      const check = outcome.report.checks[6];
      expect([check?.id, check?.status, check?.checked]).toEqual(["typed-block", "miss", 3]);
      const miss = check?.misses[0];
      expect(miss?.category).toBe("typed-block");
      expect(miss?.subject).toBe("CHK-03");
      expect(miss?.field).toBe("typedBlock.checks[2]");
      expect(miss?.code).toBe("change.coverage.missing");

      // 2. The miss exits 1 with a deterministic mechanical RFIND-.
      expect(outcome.finding).toMatch(/^RFIND-[0-9]{2}$/u);
      const viaCommand = await harness.run([CHANGE_REF]);
      expect(viaCommand.exitCode).toBe(1);
    } finally {
      harness.dispose();
    }

    // 3. The two covered checks pass.
    const covered = createPreflightHarness({
      typedBlock: {
        state: "read",
        checks: [
          { id: "AC-01", statement: "the probe passes" },
          { id: "AC-02", statement: "the probe stays green" },
        ],
      },
    });
    try {
      const outcome = await runPreflight(covered.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      expect(outcome.report.checks[6]?.status).toBe("pass");
      expect(outcome.report.checks[6]?.checked).toBe(2);
    } finally {
      covered.dispose();
    }

    // 4. No typed block is skipped visibly, never treated as a pass.
    const absent = createPreflightHarness({ typedBlock: { state: "absent", checks: [] } });
    try {
      const outcome = await runPreflight(absent.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      expect(outcome.report.checks[6]?.status).toBe("skipped");
      expect(outcome.report.checks[6]?.detail).toContain("no typed block");
      expect(outcome.report.checks[6]?.checked).toBe(0);
    } finally {
      absent.dispose();
    }

    // 4b. An undeclared block (the runtime names none at all) is the same absence.
    const undeclared = createPreflightHarness();
    try {
      const outcome = await runPreflight(undeclared.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      expect(outcome.report.checks[6]?.status).toBe("skipped");
    } finally {
      undeclared.dispose();
    }

    // 5. A malformed block degrades visibly and fails nothing.
    const malformed = createPreflightHarness({
      typedBlock: { state: "malformed", checks: [], detail: "the block does not parse" },
    });
    try {
      const outcome = await runPreflight(malformed.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      expect(outcome.report.checks[6]?.status).toBe("skipped");
      expect(outcome.report.checks[6]?.detail).toContain("does not parse");
    } finally {
      malformed.dispose();
    }
  });
});
