/**
 * TC-38 (AC-38, PROOF-39, DEC-25): a machine-bounded read renders each omitted
 * section as its total count and never `none`; a contract under the bound
 * renders exactly as its base render does.
 */
import { describe, expect, test } from "bun:test";
import {
  CONTRACT_SHOW_MACHINE_MAX_BYTES,
  renderContractShowText,
} from "../../packages/cli/src/output/contract-text";

const bounded = {
  arm: "contract",
  ref: "GH-436",
  revision: 56,
  file: "doc/changes/x/chg-GH-436-contract.yaml",
  title: "A large change",
  kind: "feature",
  sections: {
    goal: "the goal is served as one statement",
    counts: {
      criteria: 42,
      facts: 7,
      decisions: 5,
      openQuestions: 2,
      obligations: 40,
      tests: 39,
      phases: 13,
      risks: 8,
    },
    omitted: ["criteria:42", "facts:7"],
  },
  truncated: { reason: "machine-output-bound", totalBytes: 70_000, maxBytes: 65_536 },
  nextCommand: "contract ids GH-436",
};

const underBound = {
  arm: "contract",
  ref: "GH-436",
  revision: 56,
  file: "doc/changes/x/chg-GH-436-contract.yaml",
  title: "A small change",
  kind: "feature",
  sections: {
    goal: {
      statement: "the goal",
      docs: "none",
      scope: { in: ["one thing"], interfaces: [] },
      nonGoals: [],
    },
    criteria: [{ id: "AC-01", type: "example", statement: "the bundle is served" }],
    facts: [],
    decisions: { taken: [], openQuestions: [] },
    proofs: { obligations: [], tests: [] },
    work: { phases: [], commands: [] },
    flags: { active: [], removed: [], risks: [] },
  },
  nextCommand: "contract ids GH-436",
};

describe("TC-38 a machine-bounded read never renders an empty section", () => {
  test("every omitted section prints its total and one omission line names the bound", () => {
    const text = renderContractShowText(bounded) ?? "";
    expect(text).not.toContain("  none");
    expect(text).toContain("## criteria (total 42)");
    expect(text).toContain("## facts (total 7)");
    expect(text).toContain("## decisions (total 7)");
    expect(text).toContain("## proofs (total 79)");
    expect(text).toContain("## work (total 13)");
    expect(text).toContain("## flags (total 8)");
    expect(text).toContain("## goal");
    expect(text).toContain("statement: the goal is served as one statement");
    expect(text).toContain(`${String(CONTRACT_SHOW_MACHINE_MAX_BYTES)}-byte machine bound`);
  });

  test("a contract under the bound renders with its bodies and no omission line", () => {
    const text = renderContractShowText(underBound) ?? "";
    expect(text).not.toContain("omitted:");
    expect(text).not.toContain("(total ");
    expect(text).toContain("## criteria (1)");
    expect(text).toContain("AC-01 [example] the bundle is served");
    expect(text).toContain("## facts");
  });
});
