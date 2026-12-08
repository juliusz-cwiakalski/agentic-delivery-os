/**
 * TC-28 (GH-436, AC-28) - the superseding record exists, is registered and is
 * cited by the retirement.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const RECORD = "doc/decisions/ODR-0008-supersede-the-phase-family-with-workflow.md";
const REGISTER = "doc/decisions/00-register.md";
const INDEX = "doc/decisions/00-index.md";
const ODR_0003 = "doc/decisions/ODR-0003-cli-command-naming-v1-lock.md";
const CONTRACT =
  "doc/changes/2026-12/2026-12-06--GH-436--read-by-bundle-state-from-events-handovers/chg-GH-436-contract.yaml";

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

describe("TC-28 the superseding workflow record", () => {
  test("ODR-0008 exists, is Proposed, and supersedes ODR-0003 for the phase name only", () => {
    const record = read(RECORD);
    expect(record).toContain("id: ODR-0008");
    expect(record).toContain("status: Proposed");
    expect(record).toContain('supersedes: ["ODR-0003"]');
    expect(record).toContain("superseded_by: []");
    expect(record).toContain("workflow status");
    expect(record).toContain("workflow reopen");
    expect(record).toContain("RFIND-");
    expect(record).toContain("VFACT-");
    expect(record).toContain("no `workflow complete`");
    expect(record).toContain("thirty-nine");
  });

  test("ODR-0003 is not edited and its status does not flip", () => {
    const prior = read(ODR_0003);
    expect(prior).toContain("id: ODR-0003");
    expect(prior).toContain("superseded_by: []");
  });

  test("the register and the index name ODR-0008", () => {
    expect(read(REGISTER)).toContain("ODR-0008");
    const index = read(INDEX);
    expect(index).toContain("ODR-0008");
    expect(index).toContain("ODR-0008-supersede-the-phase-family-with-workflow.md");
  });

  test("the change contract cites ODR-0008 as the retirement authority", () => {
    const contract = read(CONTRACT);
    expect(contract).toContain('record: "ODR-0008"');
    expect(contract).toContain("ODR-0008-supersede-the-phase-family-with-workflow.md");
  });
});
