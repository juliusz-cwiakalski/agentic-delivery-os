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

  test("the review-round-one revision pins its added constraints, depths and ownership rules", () => {
    const record = read(RECORD);
    expect(record).toContain("### C-9: A start on a fresh snapshot stays snapshot-bounded");
    expect(record).toContain("One rule, two depths (review round 1, RFIND-25)");
    expect(record).toContain("The lock's scope and the daemon's ownership");
    expect(record).toContain("Addressable means alive twice.");
    expect(record).toContain(
      "The arbitration under a foreign holder (TDR-0090 D6, amended for this case; D-3)",
    );
    expect(record).toContain("**Superseded as to a live holder that serves another project root**");
    expect(record).toContain("takes the O(1) file path behind the absent-service warning line");
    expect(record).toContain("D6's refusal and C-2's refusal clause");
    expect(record).toContain(
      "D1's two sentences and C-10's daemon-stop clause are scoped-superseded here, D6's refusal and C-2's refusal clause are superseded for a live holder that serves another project root (D-1.8), and the record is not edited.",
    );
    expect(record).toContain("**GH-518 DEC-04 — amended, in the body only.**");
    expect(record).toContain(
      "**The GH-542 contract's revision 27 start and lock — amended by D-2.5 and D-1.8.**",
    );
    expect(record).toContain("**TDR-0090 is not fully superseded.**");
    expect(record).toContain(
      "Revised at review round 1 (RFIND-25, RFIND-29): the verdict has one rule and two depths — a start reads the bounded marker gate (the marker and the store's file sizes), the extent depth only when its load already reads the whole source, and never the backup, so a fresh-snapshot start stays snapshot-bounded and the whole-source verification belongs to status, ensure, install status, the doctor and migrate",
    );
    expect(record).toContain(
      "A live holder that serves another project root is not that root's writer: the invoking composition takes the O(1) file path behind the absent-service warning line, and the delivered refusal stays for a live holder of this root that cannot be reached",
    );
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
    expect(register).toContain(
      "review round 1 adds `C-9`, `D-1.8`, the two verdict depths of `D-2.2` and `D-2.5`, and the amendment of TDR-0090 D6's refusal for a live holder that serves another project root",
    );
    expect(register).toContain(
      "Revised at review round 1 it also decides the verdict's two depths (`C-9`, `D-2.2`, `D-2.5`) and the host-root lock's ownership (`D-1.8`), and supersedes TDR-0090 D6's refusal and C-2's refusal clause for a live holder that serves another project root only (D-1.8, D-3); every other case of D6 stands.",
    );
    expect(register).toContain(
      "TDR-0090 D6's refusal and C-2's refusal clause amended for that one case, and the refusal kept for a live holder of this root that cannot be reached.",
    );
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
    expect(index).toContain(
      "Revised at review round 1: RFIND-25 gives the verdict one rule and two depths",
    );
    expect(index).toContain(
      "RFIND-29 records that the service lock and socket are the host root's",
    );
    expect(index).toContain(
      "the invoking composition takes the O(1) file path behind the absent-service warning line, TDR-0090 D6's refusal and C-2's refusal clause being amended for that one case while the refusal stands for a live holder of this root that cannot be reached",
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

  test("the review-round-two revision pins C-10, D-1.9, D-1.8 identity, D-2.2 cost and round-two index/register sentences", () => {
    const record = read(RECORD);
    expect(record).toContain("### C-10:");
    expect(record).toContain("9. **The daemon's store follows its ensured service");
    expect(record).toContain("**The full depth's cost is bounded (review round 2, RFIND-41).**");
    expect(record).toContain("A start that fails under a lock names it.");
    expect(record).toContain(
      "It is two linear passes over bytes — the leading extent and the backup — each read once and digested in constant time per byte with machine-precision arithmetic",
    );
    expect(record).toContain(
      "Where no start time can be observed, a record is read as live and unidentified: `stop` signals nothing and answers `noop` naming the pid and the manual remedy, and the composition and the lifecycle refuse, naming the pid and the same manual remedy",
    );
    expect(record).toContain(
      "Since review round 2 this is one rule for every reader of the lock, and it lives with the lock (RFIND-42): a record is live only when its pid is alive and its recorded start time is the live process's own; a record that fails either test is stale, exactly like a dead holder's, and is not a holder.",
    );

    const index = read(INDEX);
    expect(index).toContain(
      "Revised at review round 2: RFIND-39 binds the daemon's store to its ensured service — a start takes the daemon lock, ensures, binds, and only then writes its first record, so the daemon's own records cross the service's socket and no process writes a root offline beside a live service of that root (a new constraint, C-10, and D-1.9); RFIND-42 makes the lock's liveness one identity rule for every reader — a live pid and the recorded process start time — so a reused pid is a stale lock the next start replaces and `state service stop` never signals, TDR-0090 D6's reading of liveness being amended to the coordinator's (D-1.8); and RFIND-41 bounds a reported verdict read to two constant-time byte digests that still yield the FNV-1a `sourceDigest` (D-2.2).",
    );

    const register = read(REGISTER);
    expect(register).toContain(
      "review round 2 adds `C-10`, `D-1.9` and D-1.8's identity rule for the lock",
    );
    expect(register).toContain(
      "Revised at review round 2 it adds `C-10` and `D-1.9` (the daemon's store bound to its ensured service before its first record), amends one more reading of D6 — its liveness, now the coordinator's identity rule (`D-1.8`) — and bounds `D-2.2`'s reported read.",
    );
  });
});

describe("PH-09 the GH-417 amendment pins D-5, C-11 to C-14, the resolved OQ-02/OQ-06 and the index/register rows", () => {
  test("the TDR-0095 title, D-5 rules and C-11 to C-14 are pinned", () => {
    const record = read(RECORD);
    expect(record).toContain(
      "; since GH-417, One Host State Service Serves Every Host Root, a Unit Stop Reaches Only Its Own Process, a Restart Preserves or Parks Each Lane, and Capacity Releases on Evidence Only",
    );
    expect(record).toContain(
      "### D-5: The GH-417 amendment — one host service for every root, a unit stop that reaches only its own process, a restart that preserves or parks each lane, and capacity released on evidence only",
    );
    for (const id of ["D-5.1", "D-5.2", "D-5.3", "D-5.4", "D-5.5", "D-5.6", "D-5.7", "D-5.8"]) {
      expect(record, id).toContain(id);
    }
    expect(record).toContain(
      "**D-5.1 One database behind one service per host — the host service (GH-542 OQ-06 resolved).**",
    );
    expect(record).toContain(
      "**D-5.2 A unit stop reaches only the unit's own process (GH-542 OQ-02 resolved).**",
    );
    expect(record).toContain(
      "**D-5.3 A service restart preserves each surviving execution identity or explicitly parks it.**",
    );
    expect(record).toContain(
      "**D-5.4 Capacity is released on evidence only — never on a timeout alone.**",
    );
    expect(record).toContain(
      "**D-5.5 An upgrade starts the daemon again, and a stop names what it leaves running.**",
    );
    expect(record).toContain("**D-5.6 A lane's output is not a pipe the service holds.**");
    expect(record).toContain(
      "### C-11: One database behind one service per host — one host service and one logical database surface serve every root (GH-542 OQ-06 resolved)",
    );
    expect(record).toContain(
      "### C-12: A restart preserves each surviving execution identity or explicitly parks it — a survivor only by census or by vouch",
    );
    expect(record).toContain(
      "### C-13: Capacity is released on evidence only — never on a timeout alone",
    );
    expect(record).toContain(
      "### C-14: An upgrade starts a supervised daemon again, a stop names what it left running, and a dry run reads nothing",
    );
  });

  test("the in-place revisions and the resolved OQ-02 and OQ-06 are pinned", () => {
    const record = read(RECORD);
    expect(record).toContain(
      "Superseded in part by the GH-417 amendment (D-5.5): since GH-417 an `install --stop-daemon` that stopped a live daemon starts it again through its recorded supervisor after a successful swap, confirms the start with the service manager and reports `drained-and-started-again` with the fresh instance",
    );
    expect(record).toContain(
      "Since the GH-417 amendment the service serves the host state root — every canonical root under it — the lock record's `scope` is the digest of that host root, and OQ-06 is resolved (D-5.1)",
    );
    expect(record).toContain(
      'D-1.5\'s sentence that the daemon unit "keeps its own shape" is superseded as to `KillMode` alone.',
    );
    expect(record).toContain(
      "- [x] Does the daemon unit need `KillMode=process`, or the service its own control group, so that a daemon unit teardown can never reach a daemon-spawned service? Answered by the GH-417 amendment (D-5.2): the daemon unit sets `KillMode=process`, so a unit stop reaches the daemon's own process and neither a lane's tree nor a daemon-spawned service in that control group; the service keeps its own unit and its own `KillMode=process`, and GH-542 OQ-02 is resolved.",
    );
    expect(record).toContain(
      'Answered by the GH-417 amendment (D-5.1): one host service serves every root under the host root, so every project\'s daemon is served and the "daemon on the file path while a neighbour is served" half is dissolved for a host service; it stays open only for a holder that is not a host service of its host root, which is a transitional state. GH-542 OQ-06 is resolved.',
    );
    expect(record).toContain(
      "GH-417's own OQ-02 asks whether that conflict is recorded by amending this record or by a new one; its default, DEC-08 and the records guide's `Proposed` state answer it — amended here, with the index and the register rows reconciled and TDR-0090 unedited.",
    );
  });

  test("the index row title and GH-417 prose are pinned", () => {
    const index = read(INDEX);
    expect(index).toContain(
      "; GH-417 Amendment: One Host State Service Serves Every Host Root, a Unit Stop Reaches Only Its Own Process, a Restart Preserves or Parks Each Lane, and Capacity Releases on Evidence Only (TDR-0090 D1 and C-10 Scoped-Superseded; GH-518 DEC-04 Amended) | Proposed | 2026-12-15 |",
    );
    expect(index).toContain(
      "Revised for GH-417 on 2026-12-29 (a PM-dispatched `@decision-advisor` decision act at that change's PH-02 boundary, before any source edit of it; `D-5` and `C-11` to `C-14`): the ticket's acceptance addendum of that day adds to GH-417's body and replaces nothing in it, and it resolves the two open questions this record left — GH-542 OQ-02, a daemon unit `KillMode` change, and OQ-06, a multi-root service — while superseding, each where it stands, the sentences of this paragraph that read as settled: the daemon unit's unchanged shape, the restart-nothing upgrade chain, the one-root service with its foreign-root file path, and the one-served-project limit.",
    );
    expect(index).toContain(
      "Since GH-417 one resident state service per host root serves every canonical repository and product root under that host over isolated per-root ledgers — one host lock, one host socket, one logical database surface, lazy root admission and root-addressed clients, no second per-root service and no foreign-root refusal or file-path fallback while the host service is live, one physical SQLite database staying M7 work (D-5.1)",
    );
    expect(index).toContain(
      "both daemon unit renderers set `KillMode=process` with no `PartOf`, `BindsTo` or `Requires`, so a unit stop reaches only the unit's own process and restart cycles confirmed with the installed service manager neither kill a healthy child nor start a second owner (D-5.2)",
    );
    expect(index).toContain("and TDR-0090 is still not edited.");
  });

  test("the register row anchors, GH-417 prose and unedited TDR-0090 are pinned", () => {
    const register = read(REGISTER);
    expect(register).toContain(
      "the GH-417 amendment adds `D-5` with `C-11`…`C-14`, resolving this record's own GH-542 OQ-02 and OQ-06",
    );
    expect(register).toContain("Revised for GH-417 on 2026-12-29");
    expect(register).toContain("resolving GH-542 OQ-06 (D-5.1, C-11)");
    expect(register).toContain("resolving GH-542 OQ-02 (D-5.2)");
    expect(register).toContain(
      "TDR-0090 is still not edited: D1's several-roots scope is honoured as written, and the superseded sentences are this record's own.",
    );
    expect(register).toContain(
      "Revised for GH-417 on 2026-12-29 (a PM-dispatched `@decision-advisor` decision act at that change's PH-02 boundary, before any source edit of it) it adds `D-5` and `C-11`…`C-14` and resolves this record's own GH-542 OQ-02 and OQ-06 in place",
    );

    const prior = read(PRIOR);
    expect(prior).not.toContain("GH-417");
    expect(prior).not.toContain("D-5");
    expect(prior).toContain("superseded_by: []");
  });
});
