/**
 * TC-LINT-004 — a persisted secret refuses with the field named and the value
 * never echoed, over keys as well as values, with a clean control
 * (AC-F4-4, NFR-11, RSK-11).
 */
import { describe, expect, test } from "bun:test";
import { lintChange } from "@delivery-os/core";
import type { LintChangeOutcome } from "@delivery-os/core";
import {
  baseValue,
  canonical,
  CHANGE_REF,
  createHarness,
  type LintHarness,
} from "../fixtures/contract/lint/harness";

/** A synthetic credential-shaped value; it is assembled, never a stored literal. */
const SECRET = `ghp_${"z".repeat(36)}`;

const reportOf = (outcome: LintChangeOutcome) => {
  if (outcome.ok) throw new Error("the lint passed where it was expected to refuse");
  if (outcome.report === undefined) throw new Error("the refusal carries no report");
  return outcome.report;
};

const withFactObserved = (observed: string): string => {
  const value = baseValue();
  value.facts = [
    {
      id: "VFACT-01",
      statement: "the probe is checked",
      check: { kind: "command", target: "bun test", observed },
    },
  ];
  return canonical(value);
};

const withNote = (name: string, text: string): string => {
  const value = baseValue();
  value.notes = [{ name, text, readBy: ["reviewer"] }];
  return canonical(value);
};

const lintOf = (harness: LintHarness): LintChangeOutcome => {
  const outcome = lintChange(harness.runtime, CHANGE_REF);
  harness.dispose();
  return outcome;
};

describe("TC-LINT-004 a persisted secret refuses with the field named and the value never echoed", () => {
  test("a persisted secret refuses with the field named and the value never echoed", async () => {
    // 1. A secret in a fact's observed value names that field.
    const observed = reportOf(lintOf(createHarness({ contract: withFactObserved(SECRET) })));
    expect(observed.findings[0]?.code).toBe("change.secret.detected");
    expect(observed.findings[0]?.field).toBe("facts[0].check.observed");

    // 2. The rendered diagnostic and the JSON envelope never echo the value.
    expect(JSON.stringify(observed)).not.toContain(SECRET);
    const harness = createHarness({ contract: withFactObserved(SECRET) });
    const run = await harness.run(["change", CHANGE_REF]);
    expect(run.exitCode).toBe(1);
    expect(JSON.stringify(run.envelope)).not.toContain(SECRET);
    expect((run.envelope?.error as { readonly code?: unknown } | undefined)?.code).toBe(
      "change.secret.detected",
    );
    harness.dispose();

    // 3. A secret in a note body names the note field.
    const note = reportOf(lintOf(createHarness({ contract: withNote("probe note", SECRET) })));
    expect(note.findings[0]?.code).toBe("change.secret.detected");
    expect(note.findings[0]?.field).toBe("notes[0].text");

    // 4. The clean control passes.
    const clean = lintChange(createHarness().runtime, CHANGE_REF);
    expect(clean.ok).toBe(true);

    // 5. The scan covers keys as well as values: a secret-shaped note name.
    const named = reportOf(lintOf(createHarness({ contract: withNote(SECRET, "the note body") })));
    expect(named.findings[0]?.code).toBe("change.secret.detected");
    expect(named.findings[0]?.field).toBe("notes[0].name");
  });
});
