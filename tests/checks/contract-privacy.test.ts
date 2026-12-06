/**
 * TC-NFR-007 — no contract, finding or event this change produces carries an
 * absolute host path or a secret value, and a secret hit names the field and
 * never echoes the value (GH-435 NFR-11, RSK-11).
 */
import { describe, expect, test } from "bun:test";
import { runPreflight } from "@delivery-os/core";
import { CHANGE_REF, createPreflightHarness } from "../fixtures/contract/preflight/harness";

const HOST_PATH = /(?:^|["'\s])(?:\/(?:home|Users|tmp|var|private)\/)/u;
const CREDENTIAL_SHAPED = /(?:gh[pousr]_[A-Za-z0-9]{16,}|sk-[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16})/u;

describe("TC-NFR-007 no contract, finding or event carries a host path or a secret value", () => {
  test("no contract, finding or event carries a host path or a secret value", async () => {
    const harness = createPreflightHarness();
    try {
      // 1. A clean run, then the persisted surfaces it produced.
      const outcome = await runPreflight(harness.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      const stored = harness.contractBytes() ?? "";
      const events = harness.events().map((event) => JSON.stringify(event));

      // 2. No absolute host path in the stored contract or the capsule event.
      expect(stored).not.toMatch(HOST_PATH);
      for (const event of events) expect(event).not.toMatch(HOST_PATH);

      // 3. No credential-shaped value in either.
      expect(stored).not.toMatch(CREDENTIAL_SHAPED);
      for (const event of events) expect(event).not.toMatch(CREDENTIAL_SHAPED);

      // 4. The report carries refs, repository-relative paths, identifiers,
      //    counts and one-line summaries only.
      const report = JSON.stringify(outcome.report);
      expect(report).not.toMatch(CREDENTIAL_SHAPED);
      for (const miss of outcome.report.misses) {
        expect(miss.detail).not.toMatch(CREDENTIAL_SHAPED);
        expect(miss.finding).toMatch(/^RFIND-[0-9]{2}$/u);
      }
      for (const command of outcome.report.commands) {
        expect(command.result.includes("\n")).toBe(false);
        expect(command.result).not.toMatch(CREDENTIAL_SHAPED);
      }
      // 5. No prompt, transcript, diff or evidence body appears.
      expect(report).not.toContain("diff --git");
      expect(report).not.toContain("BEGIN PROMPT");
      expect(report.length).toBeLessThan(65_536);

      // 6. A secret-shaped value in a cited fact is never echoed by the report.
      //    The value is assembled at run time, so no credential-shaped literal is
      //    committed by this suite.
      const planted = ["ghp", "a".repeat(24)].join("_");
      expect(CREDENTIAL_SHAPED.test(planted)).toBe(true);
      const hostile = createPreflightHarness();
      try {
        const contract = (harness.contractBytes() ?? "").replace(
          'observed: "declared"',
          `observed: "${planted}"`,
        );
        hostile.writeContract(contract);
        const outcomeWithSecret = await runPreflight(hostile.runtime, CHANGE_REF);
        // The preflight is not the secret scanner; what it must never do is echo
        // the value in its own report.
        expect(JSON.stringify(outcomeWithSecret.report)).not.toContain(planted);
      } finally {
        hostile.dispose();
      }
    } finally {
      harness.dispose();
    }
  });
});
