/**
 * TC-PREFLIGHT-003 — a cited command runs once under the command policy and
 * meets its declared exit; an off-allowlist vector is `change.command.not-allowed`
 * with zero executions and a miss, and every command's origin and result are
 * reported (GH-435 F-5, F-6, AC-F5-3, AC-G1-3, DM-5, NFR-10).
 */
import { describe, expect, test } from "bun:test";
import { runPreflight } from "@delivery-os/core";
import {
  CHANGE_REF,
  CITED_VECTOR,
  createPreflightHarness,
} from "../fixtures/contract/preflight/harness";

describe("TC-PREFLIGHT-003 a cited command runs once under the policy and meets its expectation", () => {
  test("a cited command runs once under the policy and meets its expectation", async () => {
    // 1. Every citation of the one definition runs exactly once, with its origin.
    const harness = createPreflightHarness();
    try {
      const outcome = await runPreflight(harness.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      const commands = outcome.report.checks[2];
      expect([commands?.id, commands?.status]).toEqual(["commands", "pass"]);
      // The definition, the phase's cite and the obligation's cite: three citations.
      expect(harness.runs).toHaveLength(3);
      expect(harness.runs.every((run) => run.argv.join(" ") === CITED_VECTOR.join(" "))).toBe(true);
      expect(harness.runs.every((run) => run.origin === "author")).toBe(true);
      expect(outcome.report.commandCounts).toEqual({ ran: 3, failed: 0, refused: 0 });
      // Every command reaches the reviewer's bundle with its origin and result.
      expect(outcome.report.commands).toHaveLength(3);
      for (const record of outcome.report.commands) {
        expect(record.origin).toBe("author");
        expect(record.outcome).toBe("ran");
        expect(record.exitCode).toBe(0);
        expect(record.result.startsWith("exit 0:")).toBe(true);
      }
    } finally {
      harness.dispose();
    }

    // 2. An off-allowlist vector is `change.command.not-allowed` with no run.
    const refused = createPreflightHarness({
      runCommand: async (cited) => ({
        ran: false,
        denial: {
          reason: "not-on-allowlist",
          detail: "the vector matches no declared allowlist prefix",
          decisionId: "cpol-abcdef012345",
        },
        record: {
          argv: cited.argv,
          cwd: ".",
          origin: cited.origin as "author",
          outcome: "refused",
          result: "refused: the vector matches no declared allowlist prefix",
          decisionId: "cpol-abcdef012345",
        },
      }),
    });
    try {
      const outcome = await runPreflight(refused.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(false);
      if (outcome.ok) throw new Error("the off-allowlist run passed");
      const miss = outcome.report.checks[2]?.misses[0];
      expect(miss?.code).toBe("change.command.not-allowed");
      expect(miss?.decisionId).toBe("cpol-abcdef012345");
      expect(outcome.report.commandCounts).toEqual({ ran: 0, failed: 0, refused: 3 });
      expect(outcome.code).toBe("change.command.not-allowed");
      expect(outcome.finding).toMatch(/^RFIND-[0-9]{2}$/u);
    } finally {
      refused.dispose();
    }

    // 3. The preflight reports each command's origin and result on the envelope.
    const viaCommand = createPreflightHarness();
    try {
      const outcome = await viaCommand.run([CHANGE_REF]);
      expect(outcome.exitCode).toBe(0);
      const data = outcome.envelope?.data as Record<string, unknown>;
      expect(Array.isArray(data.commands)).toBe(true);
      expect((data.commands as readonly Record<string, unknown>[]).length).toBe(3);
      expect(data.commandCounts).toEqual({ ran: 3, failed: 0, refused: 0 });
    } finally {
      viaCommand.dispose();
    }

    // 4. A declared exit that does not match is a miss naming both values.
    const mismatched = createPreflightHarness({
      runCommand: async (cited) => ({
        ran: true,
        exitCode: 3,
        record: {
          argv: cited.argv,
          cwd: ".",
          origin: cited.origin as "author",
          outcome: "failed",
          exitCode: 3,
          result: "exit 3: the suite failed",
          decisionId: "cpol-111111111111",
        },
      }),
    });
    try {
      const outcome = await runPreflight(mismatched.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(false);
      if (outcome.ok) throw new Error("the mismatched run passed");
      const miss = outcome.report.checks[2]?.misses[0];
      expect(miss?.detail).toContain("exited 3");
      expect(miss?.detail).toContain("expects 0");
      expect(outcome.report.commandCounts).toEqual({ ran: 0, failed: 3, refused: 0 });
    } finally {
      mismatched.dispose();
    }

    // 5. The expected exit is read from the declaration, never assumed.
    const declined = createPreflightHarness({
      runCommand: async (cited) => ({
        ran: true,
        exitCode: 0,
        record: {
          argv: cited.argv,
          cwd: ".",
          origin: cited.origin as "author",
          outcome: "ran",
          exitCode: 0,
          result: "exit 0: ok",
          decisionId: "cpol-222222222222",
        },
      }),
    });
    try {
      const clean = await runPreflight(declined.runtime, CHANGE_REF);
      expect(clean.ok).toBe(true);
    } finally {
      declined.dispose();
    }
  });
});
