/**
 * GH-487 PH-05 / AC-15 — TDR-0092 is registered as a scoped successor with its
 * anchors, and TDR-0090 is left unedited, Proposed and superseded by nothing.
 *
 * This is the decision-of-record guard for the delivery: the register's State
 * schema row and the index row name TDR-0092, the record links supersede
 * TDR-0090 in the scoped form, and no owner acceptance is recorded.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const RECORD = "doc/decisions/TDR-0092-state-sharding-and-retention.md";
const PRIOR = "doc/decisions/TDR-0090-resident-state-service-architecture.md";
const REGISTER = "doc/decisions/00-register.md";
const INDEX = "doc/decisions/00-index.md";
const CONTRACT =
  "doc/changes/2026-12/2026-12-12--GH-487--state-scope-sharding-and-retention/chg-GH-487-contract.yaml";

const read = (relative: string): string => {
  if (!existsSync(join(ROOT, relative))) throw new Error(`expected record is missing: ${relative}`);
  return readFileSync(join(ROOT, relative), "utf8");
};

describe("PH-05 TDR-0092 is a scoped successor with its anchors", () => {
  test("the record exists, stays Proposed, and has no decision date", () => {
    const record = read(RECORD);
    expect(record).toContain("id: TDR-0092");
    expect(record).toContain("decision_type: tdr");
    expect(record).toContain("status: Proposed");
    expect(record).toContain("decision_date: null");
    expect(record).toContain('supersedes: ["TDR-0090"]');
    expect(record).toContain("superseded_by: []");
    expect(record).toContain('related_changes: ["GH-487"');
  });

  test("the record carries D-1 to D-8 and states the scoped supersession", () => {
    const record = read(RECORD);
    for (let index = 1; index <= 8; index += 1) {
      expect(record, `D-${index}`).toContain(`### D-${index}:`);
    }
    expect(record).toContain("scoped supersession");
    expect(record).toContain("no two writers on one **shard**");
    expect(record).toContain("TDR-0090 is not edited");
  });

  test("the register's State schema row names TDR-0092 as a scoped successor with D-1…D-8", () => {
    const register = read(REGISTER);
    expect(register).toContain(
      "[TDR-0092](TDR-0092-state-sharding-and-retention.md) (scoped successor)",
    );
    expect(register).toContain("TDR-0092 `D-1`…`D-8`");
    expect(register).toContain("TDR-0092 is the scoped successor for state sharding and retention");
  });

  test("the index carries the TDR-0092 row and its prose paragraph", () => {
    const index = read(INDEX);
    expect(index).toContain("| [TDR-0092](TDR-0092-state-sharding-and-retention.md) | TDR |");
    expect(index).toContain("Decision TDR-0092 is the binding design of change GH-487");
    expect(index).toContain("Proposed | 2026-12-12 |");
  });

  test("TDR-0090 is unedited: Proposed, superseded by nothing, and it does not name TDR-0092", () => {
    const prior = read(PRIOR);
    expect(prior).toContain("id: TDR-0090");
    expect(prior).toContain("status: Proposed");
    expect(prior).toContain("decision_date: null");
    expect(prior).toContain("superseded_by: []");
    expect(prior).not.toContain("TDR-0092");
  });

  test("the change contract cites TDR-0092 as the decision of record", () => {
    expect(read(CONTRACT)).toContain("TDR-0092");
  });
});
