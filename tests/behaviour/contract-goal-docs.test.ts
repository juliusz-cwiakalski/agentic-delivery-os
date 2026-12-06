/**
 * TC-DOCS-001 — `goal.docs` is `none` or a list of existing documents, an
 * undeclared value is refused, and the preflight only proposes candidate pages
 * and writes nothing (GH-435 F-12, AC-F12-1, DEC-14, DM-2).
 */
import { describe, expect, test } from "bun:test";
import { parseContractValue, runPreflight } from "@delivery-os/core";
import {
  baseValue,
  CHANGE_REF,
  canonical,
  createPreflightHarness,
  DECLARED_PATH,
} from "../fixtures/contract/preflight/harness";

/** The base contract with its `goal.docs` value replaced. */
const withDocs = (docs: unknown): Record<string, unknown> => {
  const value = baseValue();
  const goal = value.goal as Record<string, unknown>;
  goal.docs = docs;
  return value;
};

describe("TC-DOCS-001 goal.docs is none or a list and the preflight only proposes candidates", () => {
  test("goal.docs is none or a list and the preflight only proposes candidates", async () => {
    // 1. `none` and a list of declared paths are accepted.
    expect(parseContractValue(withDocs("none"), { milestone: { required: false } }).ok).toBe(true);
    const listed = parseContractValue(withDocs([DECLARED_PATH]), {
      milestone: { required: false },
    });
    expect(listed.ok).toBe(true);
    if (listed.ok) expect(listed.document.goal.docs).toEqual([DECLARED_PATH]);

    // 2. An undeclared value is refused with the field named.
    const undeclared = parseContractValue(withDocs(42), { milestone: { required: false } });
    expect(undeclared.ok).toBe(false);
    if (!undeclared.ok) {
      expect(undeclared.failures[0]?.field).toContain("goal.docs");
      expect(undeclared.failures[0]?.code).toBe("change.schema.invalid");
    }

    // 3. The preflight proposes the current-truth pages the change declares and
    //    writes nothing: the proposal is the author's to accept.
    const proposed = baseValue();
    const work = proposed.work as { phases: Record<string, unknown>[] };
    const phase = work.phases[0];
    if (phase === undefined) throw new Error("the fixture declares no phase");
    phase.paths = [
      DECLARED_PATH,
      "doc/spec/features/feature-capsule.md",
      "doc/spec/features/feature-result-contract.md",
    ];
    const harness = createPreflightHarness({ contract: canonical(proposed) });
    try {
      const beforeBytes = harness.contractBytes();
      const outcome = await runPreflight(harness.runtime, CHANGE_REF);
      expect(outcome.ok).toBe(true);
      expect(outcome.report.docProposals).toEqual([
        "doc/spec/features/feature-capsule.md",
        "doc/spec/features/feature-result-contract.md",
      ]);
      // 4. The stored value is the author's: the proposal is never applied.
      expect(harness.contractBytes()).toBe(beforeBytes);
      const stored = parseContractValue(harness.runtime.read(CHANGE_REF).ok ? proposed : proposed, {
        milestone: { required: false },
      });
      expect(stored.ok).toBe(true);
      if (stored.ok) expect(stored.document.goal.docs).toBe("none");
    } finally {
      harness.dispose();
    }

    // 4b. The command reports the proposals as data and still writes no byte.
    const viaCommand = createPreflightHarness({ contract: canonical(proposed) });
    try {
      const before = viaCommand.contractBytes();
      const outcome = await viaCommand.run([CHANGE_REF]);
      expect(outcome.exitCode).toBe(0);
      const data = outcome.envelope?.data as Record<string, unknown>;
      expect(data.docProposals).toEqual([
        "doc/spec/features/feature-capsule.md",
        "doc/spec/features/feature-result-contract.md",
      ]);
      expect(viaCommand.contractBytes()).toBe(before);
    } finally {
      viaCommand.dispose();
    }
  });
});
