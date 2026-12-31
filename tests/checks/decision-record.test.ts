/**
 * TC-ERRROW-004 — TDR-0013 records the session-guard reversal, the GH-227 DEC-6
 * supersession, the retained one-shot, and the error-row retirement, and the
 * GH-242 spec references the record.
 *
 * TC-HARNESS-010 (record-content half) — the GH-335 decision set: the integration-mode
 * record, the adapters-contract record, TDR-0041 and TDR-0040 are present with the
 * decision-record convention's frontmatter, each carries an R2 body (problem framing,
 * alternatives, consequences, verification criteria), each has its index row, the
 * adapters-contract record cites TDR-0040 and DEC-13 for the seat rule, and the
 * independent decision review artifact names every record with a tri-state verdict.
 *
 * The constant-equality half of TC-HARNESS-010 (the record's chosen mode equals the
 * contract's `DEFAULT_HARNESS_MODE`) is asserted in the GH-335 contract phase, where
 * that constant is declared.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_HARNESS_MODE, HARNESS_MODES } from "../../packages/core/src/contracts/index";

const ROOT = process.cwd();
const TDR = "doc/decisions/TDR-0013-agent-session-commit-guard-reversal.md";
const INDEX = "doc/decisions/00-index.md";
const SPEC = "doc/changes/2026-11/2026-11-07--GH-242--agent-integration/chg-GH-242-spec.md";

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const GH335_PREFIX = "doc/changes/2026-11/2026-11-17--GH-335--opencode-harness-telemetry";
const MODE_RECORD = "doc/decisions/TDR-0042-opencode-integration-mode.md";
const ADAPTERS_RECORD = "doc/decisions/TDR-0043-opencode-harness-adapter-contract.md";
const ENVELOPE_RECORD = "doc/decisions/TDR-0041-harness-dispatch-outcome-envelope-detail.md";
const SEAT_RECORD = "doc/decisions/TDR-0040-harness-seat-spawn-cardinality-and-seat-resolution.md";
const REVIEW = `${GH335_PREFIX}/chg-GH-335-decision-review.md`;

const GH335_RECORDS = [MODE_RECORD, ADAPTERS_RECORD, ENVELOPE_RECORD, SEAT_RECORD] as const;

/** The R2 body every GH-335 record must carry (the decision template's required sections). */
const R2_SECTIONS = [
  "## Problem Framing (Clarified)",
  "## Alternatives Considered",
  "## Trade-offs & Consequences",
  "## Verification Criteria",
] as const;

/** Reads one `## ` section's body, dropping the heading itself. */
const sectionBody = (document: string, heading: string): string => {
  const start = document.indexOf(heading);
  if (start < 0) return "";
  const rest = document.slice(start + heading.length);
  const next = rest.search(/\n## /);
  return (next < 0 ? rest : rest.slice(0, next)).trim();
};

describe("TC-ERRROW-004 TDR-0013", () => {
  test("the record exists with its id, reversal, and supersession", () => {
    const tdr = read(TDR);
    expect(tdr).toContain("id: TDR-0013");
    expect(tdr).toContain("status: Proposed");
    expect(tdr).toContain("supersede GH-227 DEC-6");
    expect(tdr.toLowerCase()).toContain("reversal");
  });

  test("the record states the retained one-shot and the error-row retirement", () => {
    const tdr = read(TDR);
    expect(tdr).toContain("harness one-shot");
    expect(tdr).toContain("error domain from six rows to five");
    expect(tdr).toContain("commit.session.context-refused");
  });

  test("the index carries the record row", () => {
    const index = read(INDEX);
    expect(index).toContain("[TDR-0013](TDR-0013-agent-session-commit-guard-reversal.md)");
    expect(index).toContain("Proposed");
  });

  test("the GH-242 spec references the record in its decision log", () => {
    expect(read(SPEC)).toContain("TDR-0013");
  });
});

describe("TC-HARNESS-010 GH-335 decision records", () => {
  test("all four records are present with the convention's frontmatter", () => {
    for (const relative of GH335_RECORDS) {
      expect(existsSync(join(ROOT, relative)), `${relative} must exist`).toBe(true);
      const body = read(relative);
      const id = /^id: (TDR-\d{4})$/m.exec(body)?.[1];
      expect(id, `${relative} must declare its record id`).toBeDefined();
      expect(relative).toContain(id as string);
      expect(body).toContain("decision_type: tdr");
      expect(body).toContain("status: Proposed");
      expect(body).toContain("rigor: R2");
    }
  });

  test("every record carries a non-empty R2 body", () => {
    for (const relative of GH335_RECORDS) {
      const body = read(relative);
      for (const heading of R2_SECTIONS) {
        const section = sectionBody(body, heading);
        expect(section.length, `${relative} ${heading} must be non-empty`).toBeGreaterThan(120);
      }
    }
  });

  test("every record has its index row", () => {
    const index = read(INDEX);
    for (const relative of GH335_RECORDS) {
      const file = relative.slice("doc/decisions/".length);
      expect(index, `${file} needs an index row`).toContain(`](${file})`);
    }
  });

  test("the integration-mode record names the three declared mode surfaces and a chosen mode", () => {
    const mode = read(MODE_RECORD);
    expect(mode).toContain("--standalone");
    expect(mode).toContain("service start");
    expect(mode).toContain("--server");
    expect(mode).toContain("**Chosen mode value:** `per-invocation-private-server`");
    // The record states the read-only direct-store rationale for the telemetry path.
    expect(mode.toLowerCase()).toContain("read-only direct-store rationale");
    expect(mode).toContain("PRAGMA query_only");
  });

  test("the adapters-contract record cites TDR-0040 and DEC-13 for the seat rule, reference-only", () => {
    const adapters = read(ADAPTERS_RECORD);
    expect(adapters).toContain("TDR-0040");
    expect(adapters).toContain("DEC-13");
    // The record states the rule and its delivery value, never a frozen pair as the rule.
    expect(adapters).toContain("current minor line at delivery time plus one previous minor");
    expect(adapters).toContain("2.3.x");
    expect(adapters).toContain("2.2.x");
    // The seat/carrier rules stay TDR-0040's home; this record cites rather than restates.
    expect(adapters).toContain("By reference only");
    // The expressibility refusal is a predicate: no catalogue and no second child process.
    expect(adapters).toContain("NO recognised-agent or recognised-model catalogue");
    // The observed-axis absence marker and its supersession of the delivered classification.
    expect(adapters).toContain("absentObservedAxes");
    expect(adapters).toContain("invalid-session-identity");
  });
});

describe("TC-HARNESS-010 the record and the code cannot drift", () => {
  test("the TDR-0100 chosen mode equals the delivered constant and TDR-0042 stays pinned", () => {
    const current = read(TDR_0100);
    expect(HARNESS_MODES as readonly string[]).toContain(DEFAULT_HARNESS_MODE);
    expect(DEFAULT_HARNESS_MODE).toBe("managed-background-service");
    expect(current).toContain(`**Chosen mode value:** \`${DEFAULT_HARNESS_MODE}\``);
    for (const member of HARNESS_MODES) {
      expect(current, member).toContain(member);
    }
    const prior = read(MODE_RECORD);
    expect(prior).toContain("**Chosen mode value:** `per-invocation-private-server`");
    expect(prior).toContain("rigor: R2");
  });
});

describe("TC-HARNESS-010 independent decision review", () => {
  test("the review artifact names every committed record with a tri-state verdict", () => {
    expect(existsSync(join(ROOT, REVIEW)), `${REVIEW} must exist`).toBe(true);
    const review = read(REVIEW);
    expect(review).toContain("@decision-critic");
    for (const id of ["TDR-0040", "TDR-0041", "TDR-0042", "TDR-0043"]) {
      expect(review, `the review must name ${id}`).toContain(id);
    }
    const verdicts = review.match(/\b(PASS_WITH_RISKS|PASS|REWORK)\b/g) ?? [];
    expect(verdicts.length).toBeGreaterThanOrEqual(4);
    for (const verdict of verdicts) {
      expect(["PASS", "PASS_WITH_RISKS", "REWORK"]).toContain(verdict);
    }
    expect(review).not.toContain("REWORK");
  });
});

describe("TC-PEAK-027 TDR-0077 states the dispatch-owned watch and the one new row", () => {
  test("the record names dispatch.resume-parked, the terminal-lane refusal, and the watch ownership", () => {
    const record = readFileSync(
      join(ROOT, "doc/decisions/TDR-0077-dispatch-owned-window-watch.md"),
      "utf8",
    );
    expect(record).toContain("dispatch.resume-parked");
    expect(record).toContain("platform-provider");
    expect(record.toLowerCase()).toContain("pre-session refusal");
    expect(record).toContain("exit 2");
    expect(record.toLowerCase()).toContain("dispatch-owned");
  });
});

const ODR_0007 = "doc/decisions/ODR-0007-mechanical-rename-product-vocabulary.md";
const REGISTER = "doc/decisions/00-register.md";

/** The four earlier records this change must leave unedited. */
const EARLIER_RECORDS = [
  "doc/decisions/ODR-0003-cli-command-naming-v1-lock.md",
  "doc/decisions/ODR-0004-flat-record-set-rename-projects-to-repos.md",
  "doc/decisions/ODR-0006-delivery-vocabulary.md",
  "doc/decisions/TDR-0074-project-groups-document-operator-local-overlay.md",
] as const;

describe("TC-ODR-001 the GH-408 record ships with its rows and the earlier records stay unedited", () => {
  test("ODR-0007 is a tracked Proposed record with a null decision date", () => {
    expect(existsSync(join(ROOT, ODR_0007)), `${ODR_0007} must exist`).toBe(true);
    const body = read(ODR_0007);
    expect(body).toContain("id: ODR-0007");
    expect(body).toContain("decision_type: odr");
    expect(body).toContain("status: Proposed");
    expect(body).toContain("decision_date: null");
    expect(body).toContain("superseded_by: []");
  });

  test("the record names every clause it supersedes, and ODR-0006 is not one of them", () => {
    const body = read(ODR_0007);
    const supersedes = /^ {2}supersedes: \[(.*)\]$/m.exec(body)?.[1] ?? "";
    for (const id of ["ODR-0003", "ODR-0004", "TDR-0074"]) {
      expect(supersedes, `links.supersedes must name ${id}`).toContain(id);
    }
    expect(supersedes).not.toContain("ODR-0006");
  });

  test("the index carries the record row with its Proposed status", () => {
    const index = read(INDEX);
    expect(index).toContain("(ODR-0007-mechanical-rename-product-vocabulary.md)");
    const row = index
      .split("\n")
      .find((line) => line.includes("(ODR-0007-mechanical-rename-product-vocabulary.md)"));
    expect(row ?? "").toContain("Proposed");
  });

  test("the register carries the record row and its scoped supersession", () => {
    const register = read(REGISTER);
    expect(register).toContain("ODR-0007");
    expect(register).toContain("(ODR-0007-mechanical-rename-product-vocabulary.md)");
    expect(register).toContain("scoped supersession");
  });

  test("the four earlier records are unedited, Proposed, and never superseded", () => {
    for (const relative of EARLIER_RECORDS) {
      expect(existsSync(join(ROOT, relative)), `${relative} must exist`).toBe(true);
      const body = read(relative);
      expect(body, `${relative} status`).toContain("status: Proposed");
      const supersededBy = /^ {2}superseded_by: \[(.*)\]$/m.exec(body)?.[1] ?? "";
      expect(supersededBy.trim(), `${relative} superseded_by must stay empty`).toBe("");
    }
  });
});

const TDR_0091 = "doc/decisions/TDR-0091-harness-version-window-operator-admission.md";

describe("TC-GH480-001 TDR-0091 records the operator-admitted harness window", () => {
  test("the record exists as a tracked Proposed TDR with the plural owners key", () => {
    expect(existsSync(join(ROOT, TDR_0091)), `${TDR_0091} must exist`).toBe(true);
    const body = read(TDR_0091);
    expect(body).toContain("id: TDR-0091");
    expect(body).toContain("decision_type: tdr");
    expect(body).toContain("status: Proposed");
    expect(body).toContain("decision_date: null");
    expect(body).toMatch(/^owners: \["Juliusz Ćwiąkalski"\]$/m);
  });

  test("it amends TDR-0043 C-1 and its no-configuration-key clause and C-3, without editing the record", () => {
    const body = read(TDR_0091);
    expect(body).toContain("amends TDR-0043 C-1");
    expect(body).toContain("No configuration key widens or narrows it");
    expect(body).toContain("TDR-0043 C-3");
    expect(body).toContain("TDR-0043 is not edited");
  });

  test("it states that TDR-0041 stays unchanged and detail.harness stays exactly four members", () => {
    const body = read(TDR_0091);
    expect(body).toContain("TDR-0041");
    expect(body).toContain("stays exactly four members");
    for (const member of ["kind", "observedVersion", "versionVerdict", "mode"]) {
      expect(body, member).toContain(member);
    }
  });

  test("the decision index carries the record row with its Proposed status", () => {
    const index = read(INDEX);
    const file = TDR_0091.slice("doc/decisions/".length);
    const row = index.split("\n").find((line) => line.includes(`](${file})`));
    expect(row, `${file} needs an index row`).toBeDefined();
    expect(row ?? "").toContain("TDR-0091");
    expect(row ?? "").toContain("Proposed");
  });
});

const TDR_0100 = "doc/decisions/TDR-0100-opencode-shared-background-service-mode.md";

describe("TC-GH555-001 TDR-0100 records the shared background service selection", () => {
  test("the record exists as a Proposed R2 TDR with the plural owners key", () => {
    expect(existsSync(join(ROOT, TDR_0100)), `${TDR_0100} must exist`).toBe(true);
    const body = read(TDR_0100);
    expect(body).toContain("id: TDR-0100");
    expect(body).toContain("decision_type: tdr");
    expect(body).toContain("status: Proposed");
    expect(body).toContain("decision_date: null");
    expect(body).toContain("rigor: R2");
    expect(body).toMatch(/^owners: \["Juliusz Ćwiąkalski"\]$/m);
  });

  test("the record carries a non-empty R2 body", () => {
    const body = read(TDR_0100);
    for (const heading of R2_SECTIONS) {
      const section = sectionBody(body, heading);
      expect(section.length, `${TDR_0100} ${heading} must be non-empty`).toBeGreaterThan(120);
    }
  });

  test("the record names managed-background-service, the three mode surfaces and the read-only rationale", () => {
    const body = read(TDR_0100);
    for (const member of HARNESS_MODES) {
      expect(body, member).toContain(member);
    }
    expect(body).toContain("--standalone");
    expect(body).toContain("service start");
    expect(body).toContain("--server");
    expect(body).toContain("**Chosen mode value:** `managed-background-service`");
    expect(body.toLowerCase()).toContain("read-only direct-store rationale");
    expect(body).toContain("PRAGMA query_only");
  });

  test("the record references TDR-0042 with a scoped amendment", () => {
    const body = read(TDR_0100);
    expect(body).toContain("TDR-0042");
    expect(body.toLowerCase()).toContain("scoped amendment");
    expect(body).toContain("TDR-0042 is not edited");
  });

  test("the decision index carries the TDR-0100 link row", () => {
    const index = read(INDEX);
    const file = TDR_0100.slice("doc/decisions/".length);
    const row = index.split("\n").find((line) => line.includes(`](${file})`));
    expect(row, `${file} needs an index row`).toBeDefined();
    expect(row ?? "").toContain("TDR-0100");
    expect(row ?? "").toContain("Proposed");
    expect(row ?? "").toContain("2026-12-26");
    expect(row ?? "").toContain("Juliusz Ćwiąkalski");
  });

  test("the decision register carries a harness adapter entry naming TDR-0100", () => {
    const register = read(REGISTER);
    const row = register.split("\n").find((line) => line.includes("| Harness adapter contract |"));
    expect(row, "the harness adapter register row must exist").toBeDefined();
    expect(row ?? "").toContain("(TDR-0100-opencode-shared-background-service-mode.md)");
    expect(row ?? "").toContain("TDR-0100");
    expect(row ?? "").toContain("managed-background-service");
    expect(row ?? "").toContain("(TDR-0042-opencode-integration-mode.md)");
  });
});

/**
 * GH-396 TC-16 — ADR-0016 records the host-only credential-layer model as
 * Proposed with index and register rows, noting the ticket's draft ADR-0015
 * citation mismatch while ADR-0015 stays the unedited batch-landing-policy.
 */
const ADR_0016 = "doc/decisions/ADR-0016-credential-layers.md";
const ADR_0015 = "doc/decisions/ADR-0015-batch-landing-policy.md";

describe("GH-396 TC-16 ADR-0016 credential layers", () => {
  test("the record is Proposed with required frontmatter and ADR-0015 stays unedited", () => {
    expect(existsSync(join(ROOT, ADR_0016)), `${ADR_0016} must exist`).toBe(true);
    const record = read(ADR_0016);
    expect(record).toContain("id: ADR-0016");
    expect(record).toContain("decision_type: adr");
    expect(record).toContain("status: Proposed");
    expect(record).toContain("decision_date: null");
    expect(record).toContain("created: 2026-12-29");
    expect(record).toContain("last_updated: 2026-12-29");
    const adr15 = read(ADR_0015);
    expect(adr15).toMatch(/batch/iu);
    expect(adr15).not.toContain("ADR-0016");
  });

  test("the record states the host-only placement, additive branches, selection, origin and host slot", () => {
    const lower = read(ADR_0016).toLowerCase();
    for (const phrase of [
      "host-only",
      "every-layer placement",
      "no project-local credential layer",
      "credentials.",
      "bindings.",
      "integrations.",
      "165",
      "binding=host",
      "binding-supplied",
      "host slot",
      "declared product key",
      "profile-missing",
      "origin",
    ]) {
      expect({ phrase, present: lower.includes(phrase) }).toEqual({ phrase, present: true });
    }
  });

  test("the record notes the ticket's draft ADR-0015 citation mismatch", () => {
    const record = read(ADR_0016);
    expect(record).toContain("ADR-0015");
    expect(record).toContain("batch-landing-policy");
    expect(record.toLowerCase()).toMatch(/mismatch|does not exist|citation/);
  });

  test("the index and register carry Proposed ADR-0016 rows dated 2026-12-29 preserving ADR-0015", () => {
    const index = read(INDEX);
    const indexRow = index.split("\n").find((line) => line.includes("ADR-0016"));
    expect(indexRow, "ADR-0016 needs an index row").toBeDefined();
    expect(indexRow ?? "").toContain("(ADR-0016-credential-layers.md)");
    expect(indexRow ?? "").toContain("Proposed");
    expect(indexRow ?? "").toContain("2026-12-29");
    expect(index).toContain("ADR-0015-batch-landing-policy.md");

    const register = read(REGISTER);
    const row = register
      .split("\n")
      .find((line) => line.includes("(ADR-0016-credential-layers.md)"));
    expect(row, "ADR-0016 needs a register row").toBeDefined();
    expect(row ?? "").toContain("Proposed");
    expect(row ?? "").toContain("ADR-0016");
    expect(register).toMatch(/^last_updated:\s*2026-12-30\s*$/mu);
    expect(register).toContain("ADR-0014-credential-strategies-store-ownership.md");
  });
});

/**
 * GH-340 TC-13 — TDR-0104 lands Proposed with per-product composition, pinned
 * authorized membership revision, logical issue identity, routing/refusals and
 * the M7 physical-storage boundary, while TDR-0102 and prior records stay
 * unedited and Proposed and GH-421's TDR-0103 lane-survival record stays intact.
 */
const TDR_0104 = "doc/decisions/TDR-0104-multi-tracker-composition-and-identity.md";
const TDR_0103_LANE = "doc/decisions/TDR-0103-lane-survives-provider-exhaustion-park-or-move.md";
const TDR_0102 = "doc/decisions/TDR-0102-provider-observation-record-routing-and-durability.md";
const GH340_PREDECESSORS = [
  "doc/decisions/TDR-0095-daemon-owned-state-service-lifecycle-migrated-verdict.md",
  "doc/decisions/TDR-0099-jira-mcp-transport-and-workflow-mapping.md",
  "doc/decisions/ADR-0016-credential-layers.md",
  "doc/decisions/TDR-0037-tracker-error-taxonomy-delivered-identities.md",
  TDR_0102,
] as const;

describe("GH-340 TC-13 multi-tracker composition and identity decision record", () => {
  test("TDR-0104 is Proposed with the required frontmatter and R2 body", () => {
    expect(existsSync(join(ROOT, TDR_0104)), `${TDR_0104} must exist`).toBe(true);
    const record = read(TDR_0104);
    expect(record).toContain("id: TDR-0104");
    expect(record).toContain("decision_type: tdr");
    expect(record).toContain("status: Proposed");
    expect(record).toContain("decision_date: null");
    expect(record).toContain("created: 2026-12-30");
    expect(record).toContain("last_updated: 2026-12-30");
    expect(record).toContain("rigor: R2");
    expect(record).toMatch(/^owners: \["Juliusz Ćwiąkalski"\]$/m);
    expect(record).toContain('related_changes: ["GH-340"]');
    expect(record).toContain("superseded_by: []");
    for (const heading of R2_SECTIONS) {
      const section = sectionBody(record, heading);
      expect(section.length, `${TDR_0104} ${heading} must be non-empty`).toBeGreaterThan(120);
    }
  });

  test("TDR-0104 records composition, carriers, routing refusals, pinned revision, logical identity, additive history, offline Jira and the M7 boundary", () => {
    const lower = read(TDR_0104).toLowerCase();
    const required = [
      "per-product",
      "integrations",
      "data only",
      "169-key",
      "qualified",
      "legacy",
      "prefix-n",
      "tracker.ambiguous",
      "tracker.binding-missing",
      "tracker.membership-unauthorized",
      "tracker.identity-invalid",
      "tracker.transfer-ambiguous",
      "zero provider calls",
      "host-pinned",
      "delivery.products.memberships.v1",
      "authorized",
      "digest",
      "issueidentity",
      "clone",
      "trackeridentity",
      "delivery.capsule.event.v5",
      "no migration",
      "injected transports",
      "offline",
      "live m3 ec-5",
      "2026-12-29 acceptance addendum",
      "tdr-0095 c-11",
      "one host service",
      "logical database surface",
      "physical sqlite",
      "m7",
      "packages/core/src/state/**",
    ];
    for (const phrase of required) {
      expect({ phrase, present: lower.includes(phrase) }).toEqual({ phrase, present: true });
    }
  });

  test("the index and register carry Proposed TDR-0104 rows dated 2026-12-30 preserving prior records", () => {
    const index = read(INDEX);
    const indexRow = index
      .split("\n")
      .find((line) => line.includes("(TDR-0104-multi-tracker-composition-and-identity.md)"));
    expect(indexRow, "TDR-0104 needs an index row").toBeDefined();
    expect(indexRow ?? "").toContain("TDR-0104");
    expect(indexRow ?? "").toContain("Proposed");
    expect(indexRow ?? "").toContain("2026-12-30");
    expect(indexRow ?? "").toContain("Juliusz Ćwiąkalski");
    const priorIndexRow = index
      .split("\n")
      .find((line) =>
        line.includes("(TDR-0102-provider-observation-record-routing-and-durability.md)"),
      );
    expect(priorIndexRow, "TDR-0102 index row must stay").toBeDefined();
    expect(priorIndexRow ?? "").toContain("Proposed");
    expect(priorIndexRow ?? "").toContain("2026-12-29");
    const laneIndexRow = index
      .split("\n")
      .find((line) =>
        line.includes("(TDR-0103-lane-survives-provider-exhaustion-park-or-move.md)"),
      );
    expect(laneIndexRow, "GH-421's TDR-0103 index row must stay").toBeDefined();

    const register = read(REGISTER);
    const registerRow = register
      .split("\n")
      .find((line) => line.includes("(TDR-0104-multi-tracker-composition-and-identity.md)"));
    expect(registerRow, "TDR-0104 needs a register row").toBeDefined();
    expect(registerRow ?? "").toContain("TDR-0104");
    expect(registerRow ?? "").toContain("Proposed");
    expect(register).toMatch(/^last_updated:\s*2026-12-30\s*$/mu);
    expect(register).toMatch(/related_changes:[^\n]*"GH-340"/u);
    expect(register).toMatch(/decisions:[^\n]*"TDR-0102"[^\n]*"TDR-0103"[^\n]*"TDR-0104"/u);
    expect(existsSync(join(ROOT, TDR_0103_LANE)), `${TDR_0103_LANE} must stay`).toBe(true);
    const laneRegisterRow = register
      .split("\n")
      .find((line) =>
        line.includes("(TDR-0103-lane-survives-provider-exhaustion-park-or-move.md)"),
      );
    expect(laneRegisterRow, "GH-421's TDR-0103 register row must stay").toBeDefined();

    for (const relative of GH340_PREDECESSORS) {
      expect(existsSync(join(ROOT, relative)), `${relative} must stay`).toBe(true);
      const body = read(relative);
      expect(body, `${relative} status`).toContain("status: Proposed");
      expect(body, `${relative} decision_date`).toContain("decision_date: null");
      const supersededBy = /^ {2}superseded_by: \[(.*)\]$/m.exec(body)?.[1] ?? "";
      expect(supersededBy.trim(), `${relative} superseded_by must stay empty`).toBe("");
    }
    expect(read(TDR_0102)).toContain("provider.observation");
    expect(register).toContain("(TDR-0102-provider-observation-record-routing-and-durability.md)");
  });
});
