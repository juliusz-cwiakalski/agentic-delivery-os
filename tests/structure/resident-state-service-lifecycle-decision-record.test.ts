/**
 * GH-542 PH-06-S03 / AC-06 — TDR-0095 is registered as a scoped successor with
 * its anchors, and TDR-0090 is left unedited, Proposed and superseded by nothing.
 *
 * This is the decision-of-record guard for the delivery: the register's State
 * schema row and the index row name TDR-0095, the record links supersede
 * TDR-0090 in the scoped form with its updated D-1 to D-4 sections, and no
 * owner acceptance is recorded.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const RECORD = "doc/decisions/TDR-0095-daemon-owned-state-service-lifecycle-migrated-verdict.md";
const PRIOR = "doc/decisions/TDR-0090-resident-state-service-architecture.md";
const REGISTER = "doc/decisions/00-register.md";
const INDEX = "doc/decisions/00-index.md";

const read = (relative: string): string => {
  if (!existsSync(join(ROOT, relative))) throw new Error(`expected record is missing: ${relative}`);
  return readFileSync(join(ROOT, relative), "utf8");
};

describe("PH-06 TDR-0095 is a scoped successor with its anchors", () => {
  test("the record exists, stays Proposed, has no decision date and scoped-supersedes TDR-0090", () => {
    const record = read(RECORD);
    expect(record).toContain("id: TDR-0095");
    expect(record).toContain("decision_type: tdr");
    expect(record).toContain("status: Proposed");
    expect(record).toContain("decision_date: null");
    expect(record).toContain('supersedes: ["TDR-0090"]');
    expect(record).toContain("superseded_by: []");
    expect(record).toContain('related_changes: ["GH-542"');
  });

  test("the record carries D-1 to D-4 with the updated D-1.2 fail-closed rule and D-2.4/D-2.5 backup rule", () => {
    const record = read(RECORD);
    for (const section of ["### D-1:", "### D-2:", "### D-3:", "### D-4:"]) {
      expect(record, section).toContain(section);
    }
    expect(record).toContain("D-1.2");
    expect(record).toContain("D-2.4");
    expect(record).toContain("D-2.5");
    expect(record).toContain("An ensure that cannot make the service ready fails the daemon start");
    expect(record).toContain("Write, verify, then commit");
    expect(record).toContain("An identical backup is reused");
    expect(record).toContain(
      "A differing file is corruption or a foreign file, and is refused with its remedy",
    );
    expect(record).toContain("TDR-0090 is not fully superseded");
    expect(record).toContain("TDR-0090 is not edited");
  });

  test("the record states the production doctor mounting and the OQ-02 to OQ-08 wording", () => {
    const record = read(RECORD);
    expect(record).toContain("GH-542 mounts the production composer's doctor");
    expect(record).toContain("**The production doctor.**");
    expect(record).toContain(
      "it reports the service and shard facts from the status read and names the start or migrate fix",
    );
    expect(record).toContain("numbered OQ-02 to OQ-08 at revision 6");
    expect(record).toContain(
      "which mounts the production doctor and numbers its open questions OQ-02 to OQ-08",
    );
    for (const id of ["OQ-02", "OQ-03", "OQ-05", "OQ-06", "OQ-07", "OQ-08"]) {
      expect(record, id).toContain(id);
    }
  });

  test("the register's State schema row names TDR-0095 as a scoped successor with D-1…D-4", () => {
    const register = read(REGISTER);
    expect(register).toContain(
      "[TDR-0095](TDR-0095-daemon-owned-state-service-lifecycle-migrated-verdict.md) (scoped successor)",
    );
    expect(register).toContain("TDR-0095 `D-1`…`D-4`");
    expect(register).toContain(
      "TDR-0090 D1's lifecycle-independence reading and upgrade sentence and C-10's daemon-stop clause scoped-superseded",
    );
    expect(register).toContain(
      "TDR-0095 is the scoped successor for the resident state service's lifecycle and its `migrated` verdict",
    );
    expect(register).toContain("amends GH-518 DEC-04 in its body only");
    expect(register).toContain("TDR-0090 is not edited and every other clause of it stands");
  });

  test("the index carries the TDR-0095 row and its prose paragraph", () => {
    const index = read(INDEX);
    expect(index).toContain(
      "| [TDR-0095](TDR-0095-daemon-owned-state-service-lifecycle-migrated-verdict.md) | TDR |",
    );
    expect(index).toContain("The Dispatch Daemon Owns the Resident State Service Lifecycle");
    expect(index).toContain(
      "(TDR-0090 D1 and C-10 Scoped-Superseded; GH-518 DEC-04 Amended) | Proposed | 2026-12-15 |",
    );
    expect(index).toContain(
      "Decision TDR-0095 is the record GH-542's Definition-of-Ready round 1 requires (RFIND-01 and RFIND-07)",
    );
    expect(index).toContain(
      "Revised at readiness round 2: RFIND-13 settles the backup-collision rule and puts the daemon's fail-closed rule with its remedy in D-1.2",
    );
    expect(index).toContain(
      "RFIND-16 corrects the record to the contract's revision 6, which mounts the production doctor and numbers its open questions OQ-02 to OQ-08",
    );
  });

  test("TDR-0090 is unedited: Proposed, superseded_by [], and it does not name TDR-0095", () => {
    const prior = read(PRIOR);
    expect(prior).toContain("id: TDR-0090");
    expect(prior).toContain("status: Proposed");
    expect(prior).toContain("decision_date: null");
    expect(prior).toContain("last_updated: 2026-12-12");
    expect(prior).toContain("superseded_by: []");
    expect(prior).not.toContain("TDR-0095");
  });
});
