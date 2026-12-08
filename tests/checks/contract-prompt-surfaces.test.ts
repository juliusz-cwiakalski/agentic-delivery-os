/**
 * TC-INV-005 (prompt half) — the five phase-11 prompt surfaces read the plan
 * source through the contract projection and none locates
 * `chg-<workItemRef>-plan.yaml` by name, so each works for a plan-only and for
 * a contract-only change (GH-435 F-7, AC-F7-5, DM-10, DEC-22).
 *
 * One case per surface, and no case passes on a surface that still names the
 * plan file: every case applies the same predicate to the surface and proves
 * the predicate fails on that surface with the plan file planted back.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const SURFACES = {
  pm: ".opencode/agents/pm.md",
  coder: ".opencode/agents/coder.md",
  runPlan: ".opencode/commands/run-plan.md",
  reviewer: ".opencode/agents/reviewer.md",
  docSyncer: ".opencode/agents/doc-syncer.md",
} as const;

/** The plan file a surface must never locate by name. */
const PLAN_FILE = /-plan\.yaml/;
/** The projection's canonical phrase, identical on every surface. */
const PROJECTION = "contract projection";
/** The read that resolves the plan source on either shape. */
const PLAN_VALIDATE = "`jaiship plan validate <workItemRef>`";
/** A line that names the plan file: the control planted into a passing surface. */
const PLANTED_PLAN_FILE =
  "- Verify plan completion: for `chg-<workItemRef>-plan.yaml`, every declared plan phase.";

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

/** The block from `start` to the first `end` after it; empty when absent. */
const block = (text: string, start: string, end: string): string => {
  const from = text.indexOf(start);
  if (from < 0) return "";
  const to = text.indexOf(end, from + start.length);
  return to < 0 ? "" : text.slice(from, to + end.length);
};

/** What keeps a surface from reading the plan source through the projection. */
const surfaceViolations = (text: string): readonly string[] => {
  const found: string[] = [];
  if (PLAN_FILE.test(text)) found.push("names the plan file by name");
  if (!text.includes(PROJECTION)) found.push("does not name the contract projection");
  if (!text.includes(PLAN_VALIDATE))
    found.push("does not resolve the plan source with plan validate");
  if (
    !text.includes("chg-<workItemRef>-contract.yaml") &&
    !text.includes("contract show <workItemRef>")
  ) {
    found.push("does not read the contract");
  }
  return found;
};

/** The shared assertion: the surface is clean, and the plan file planted back fails it. */
const assertReadsTheContractProjection = (surface: string, text: string): void => {
  expect(text.length, surface).toBeGreaterThan(0);
  expect(surfaceViolations(text), surface).toEqual([]);
  const planted = surfaceViolations(`${text}\n${PLANTED_PLAN_FILE}\n`);
  expect(planted, `${surface} with the plan file planted back`).toEqual([
    "names the plan file by name",
  ]);
};

describe("TC-INV-005 the five prompt surfaces read the plan source through the contract projection", () => {
  test("pm.md DoD step 9 reads the contract projection", () => {
    const pm = read(SURFACES.pm);
    const step = block(pm, '<step id="9">', "</step>");
    assertReadsTheContractProjection("pm.md step 9", step);
    // The step is the DoD check itself, and the whole prompt stays clean too.
    expect(step).toContain("DoD check (state: dod)");
    expect(step).toContain(
      "pm-notes `notes:` entry naming the plan phase id, commit hash, and test result",
    );
    assertReadsTheContractProjection("pm.md", pm);
  });

  test("coder.md reads the contract projection", () => {
    assertReadsTheContractProjection("coder.md", read(SURFACES.coder));
  });

  test("run-plan.md reads the contract projection", () => {
    assertReadsTheContractProjection("run-plan.md", read(SURFACES.runPlan));
  });

  test("reviewer.md reads the contract projection", () => {
    assertReadsTheContractProjection("reviewer.md", read(SURFACES.reviewer));
  });

  test("doc-syncer.md reads the contract projection", () => {
    assertReadsTheContractProjection("doc-syncer.md", read(SURFACES.docSyncer));
  });
});
