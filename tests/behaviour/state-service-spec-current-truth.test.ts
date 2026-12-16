/**
 * PH-05 / AC-06, AC-08, AC-11 (GH-489) and PH-06 / AC-12 (GH-490) — the
 * current-truth pages state the resident state service honestly.
 *
 * The assertions read the committed pages: the resident service, the
 * `state.protocol.v1` wire, the delivered six-field WAL, the rebuildable
 * snapshot, group commit, the offline fallback with its one warning line, the
 * two refusal identities and the named telemetry are all present, and no page
 * claims that every read verifies the whole ledger. PH-06 adds the async outbox:
 * the reconciled pages state its classification, its bounds, its lag, its replay
 * and the ref-aware routing rule, TDR-0093 is indexed with TDR-0092 D-1
 * scoped-superseded for `outbox.effect`, and the release changeset names a minor.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { allHelpEntries } from "../../packages/cli/src/help";
import { PROMPT_REQUIRED_COMMANDS } from "../../packages/cli/src/help/prompt-required-commands";

const ROOT = process.cwd();
const STATE_LAYER = "doc/spec/features/feature-state-layer.md";
const RESIDENT_DAEMON = "doc/spec/features/feature-resident-daemon.md";
const NONFUNCTIONAL = "doc/spec/nonfunctional.md";
const STATE_REF = "doc/planning/oss-tooling/milestones/m6/commands/state.md";
const CHANGE_LIFECYCLE = "doc/guides/change-lifecycle.md";
const TDR = "doc/decisions/TDR-0090-resident-state-service-architecture.md";
const REGISTER = "doc/decisions/00-register.md";
const COST_JOIN = "doc/spec/features/feature-cost-join.md";
const EVENT_TAXONOMY = "doc/spec/features/feature-event-taxonomy.md";
const MEASUREMENT = "doc/spec/features/feature-measurement-baseline.md";
const TDR_0092 = "doc/decisions/TDR-0092-state-sharding-and-retention.md";
const TDR_0093 = "doc/decisions/TDR-0093-async-outbox-routing-scope.md";
const DECISION_INDEX = "doc/decisions/00-index.md";
const CHANGESET = ".changeset/gh-490-async-outbox-minor.md";
const SCHEDULING_ENGINE = "doc/spec/features/feature-scheduling-engine.md";
const CHANGESET_GH_531 = ".changeset/gh-531-state-service-readrecords-frame-minor.md";
const CHANGESET_GH_540 = ".changeset/gh-540-state-service-client-reply-flush-minor.md";
const TDR_0095 = "doc/decisions/TDR-0095-daemon-owned-state-service-lifecycle-migrated-verdict.md";
const INSTALL_LIFECYCLE = "doc/spec/features/feature-install-lifecycle.md";
const DOCTOR = "doc/spec/features/feature-doctor.md";
const CHANGESET_GH_542 = ".changeset/gh-542-resident-state-service-lifecycle-minor.md";
const DOCTOR_PAGE = "doc/planning/oss-tooling/milestones/m1/commands/doctor.md";

const read = (relative: string): string => {
  const path = join(ROOT, relative);
  if (!existsSync(path)) throw new Error(`expected page is missing: ${relative}`);
  return readFileSync(path, "utf8");
};

const expectTokens = (page: string, text: string, tokens: readonly string[]): void => {
  for (const token of tokens) expect(text, `${page}: ${token}`).toContain(token);
};

/** Over-claims this change rules out: whole-ledger verification is never per read. */
const OVER_CLAIMS: readonly RegExp[] = [
  /every read verifies the whole ledger/i,
  /verifies the whole ledger on every read/i,
  /each read verifies the whole ledger/i,
  /whole-ledger verification on every read/i,
];

describe("PH-05 the current truth states the resident state service", () => {
  test("the state-layer page names the service, the protocol, the WAL, the snapshot, group commit and the fallback", () => {
    expectTokens(STATE_LAYER, read(STATE_LAYER), [
      "state service start --foreground",
      "state.protocol.v1",
      "state-service.sock",
      "state-service.lock",
      "six-field",
      "contiguous",
      "state verify",
      "snapshot.<workspace>.json",
      "byte offset",
      "group commit",
      "one positioned write",
      "one fsync",
      "pinned",
      "state.service.unavailable",
      "state.service.at-seq",
      "warning line",
      "O(1) file path",
      "queue depth",
      "fsync latency",
      "append rate",
      "client wait",
      "snapshot cadence",
      "service-telemetry.<workspace>.jsonl",
      "migration.<workspace>.json",
    ]);
  });

  test("the resident-daemon page states a distinct process with KillMode=process and no PartOf", () => {
    const text = read(RESIDENT_DAEMON);
    expectTokens(RESIDENT_DAEMON, text, [
      "state service start --foreground",
      "state service stop",
      "distinct resident process",
      "KillMode=process",
      "no `PartOf`",
      "#417",
    ]);
    expect(text).toContain("a lane stop or a lane kill signals no service process");
    expect(text).not.toContain(
      "a daemon stop, a lane stop or a lane kill signals no service process",
    );
    expect(text).not.toContain("a daemon stop or a lane stop signals no service process");
  });

  test("the non-functional index names the local-only socket, the no-secret rule and the measured targets", () => {
    const text = read(NONFUNCTIONAL);
    expectTokens(NONFUNCTIONAL, text, [
      "local-only",
      "0600",
      "0700",
      "No token, credential, prompt text",
      "state.service.unavailable",
      "idempotent by snapshot freshness",
      "Read p99 below 10 ms",
      "sync write acknowledgement p99 below 100 ms",
      "twenty concurrent clients",
      "restart replay below 1 s",
    ]);
  });

  test("the state command reference carries the service grammar, --no-service and the refusal policy", () => {
    const text = read(STATE_REF);
    for (const verb of ["start", "stop", "status", "stats", "migrate"]) {
      expect(text, `state service ${verb}`).toContain(`state service ${verb}`);
    }
    expectTokens(STATE_REF, text, [
      "--no-service",
      "--foreground",
      "state.service.unavailable",
      "state.service.at-seq",
      "one warning line",
      "never falls back",
      "--help",
      "--version",
    ]);
  });

  test("the lifecycle guide states the service and the offline file path both run the delivery states", () => {
    const text = read(CHANGE_LIFECYCLE);
    expectTokens(CHANGE_LIFECYCLE, text, [
      "state service start --foreground",
      "--no-service",
      "offline O(1) file path",
      "state.service.unavailable",
      "Every delivery state runs either way",
    ]);
  });

  test("the TDR and the register name the GH-489 erratum and the scoped anchor", () => {
    const tdr = read(TDR);
    expectTokens(TDR, tdr, [
      "## Erratum (GH-489)",
      "DEC-08",
      "DEC-09",
      "six fields",
      "sidecar marker",
      "not a record kind",
    ]);
    // The erratum amends detail, never the record's status or acceptance.
    expect(tdr).toContain("status: Proposed");
    expect(tdr).toContain("decision_date: null");

    const register = read(REGISTER);
    expectTokens(REGISTER, register, ["TDR-0090", "D3", "D4", "D13", "Erratum (GH-489)"]);
  });

  test("no reconciled page claims a whole-ledger verification on every read", () => {
    for (const page of [STATE_LAYER, RESIDENT_DAEMON, NONFUNCTIONAL, STATE_REF, CHANGE_LIFECYCLE]) {
      const text = read(page);
      for (const pattern of OVER_CLAIMS) {
        expect(text, `${page}: ${pattern}`).not.toMatch(pattern);
      }
    }
  });
});

/** Over-claims the async outbox must not make: delivery is at-least-once. */
const OUTBOX_OVER_CLAIMS: readonly RegExp[] = [
  /exactly-once delivery/i,
  /exactly once delivery/i,
  /never applied twice/i,
  /guarantees exactly once/i,
];

describe("PH-06 the current truth states the async outbox", () => {
  test("the state-layer page states the vocabulary, the co-built append, the bound, the drain, the lag and the replay", () => {
    const text = read(STATE_LAYER);
    expectTokens(STATE_LAYER, text, [
      "The async outbox",
      "delivery.outbox.effect.async.v1",
      "outbox.async:<canonicalRef>:<effectId>",
      "queued",
      "in-flight",
      "applied",
      "dead-lettered",
      "dropped",
      "one positioned write and one fsync",
      "the offline outbox TDR-0090 D6 declares",
      "10,000 intents per shard",
      "outbox-full",
      "at most four non-terminal intents",
      "1,000 ms doubling to a 30,000 ms",
      "fifth durable attempt",
      "state outbox status",
      "state outbox replay",
      "oldest age",
      "unknown",
      "byte-identical",
      "state.outbox.full",
    ]);
  });

  test("the state-layer page restates the ref-aware routing rule without moving the count", () => {
    const text = read(STATE_LAYER);
    expectTokens(STATE_LAYER, text, [
      "declared key prefix for the one `outbox.effect` kind",
      "outbox.async:<canonicalRef>:<effectId>",
      "delivery.outbox.effect.async.v1",
      "every delivered external effect under `outbox.effects:` keeps the repository group store",
      "outbox.async:<REF>:",
      "The routed kind count stays 62",
      "TDR-0093",
    ]);
  });

  test("the resident-daemon page restates the routing rule and states the drain, its bounds and its lag", () => {
    const text = read(RESIDENT_DAEMON);
    expectTokens(RESIDENT_DAEMON, text, [
      "outbox.async:<canonicalRef>:<effectId>",
      "keeps the group store (TDR-0093)",
      "## The async outbox drain",
      "at most four non-terminal intents",
      "incremented durable attempt count",
      "1,000 ms doubling to a 30,000 ms",
      "fifth durable attempt",
      "dead-lettered",
      "resumes the epoch",
      "at-least-once",
      "state service stats",
      "state outbox replay",
      "unknown",
      "never counted as zero",
    ]);
  });

  test("the cost-join page states the additive outbox gap and the PARTIAL cost row", () => {
    const text = read(COST_JOIN);
    expectTokens(COST_JOIN, text, [
      "outbox",
      "pending",
      "dead-lettered",
      "dropped",
      "effect identities",
      "byte-identical",
      "missingSource",
      "PARTIAL",
      "async outbox gap",
    ]);
  });

  test("the event-taxonomy page states the routing row and that an async effect is not a topic", () => {
    const text = read(EVENT_TAXONOMY);
    expectTokens(EVENT_TAXONOMY, text, [
      "outbox.async:<canonicalRef>:<effectId>",
      "outbox.effects:",
      "TDR-0093",
      "routed kind count stays 62",
      "never a taxonomy topic",
      "state outbox",
    ]);
  });

  test("the measurement page states the PARTIAL row and its named missing source", () => {
    const text = read(MEASUREMENT);
    expectTokens(MEASUREMENT, text, [
      "pending, dead-lettered or dropped",
      "missingSource",
      "PARTIAL",
      "effect identities",
      "never re-derived",
    ]);
  });

  test("the state command reference carries the outbox surface, the lag facts, the bounds and the classification", () => {
    const text = read(STATE_REF);
    for (const verb of ["status", "list", "show", "replay"]) {
      expect(text, `state outbox ${verb}`).toContain(`state outbox ${verb}`);
    }
    expectTokens(STATE_REF, text, [
      "outbox.async:<REF>:<effectId>",
      "state.keys.missing",
      "telemetry",
      "spend-row",
      "read-telemetry",
      "doc-evidence",
      "notification",
      "10,000 intents per shard",
      "four effects in flight",
      "1,000 ms doubling to a 30,000 ms",
      "dead-lettered",
      "dropped",
      "unknown",
      "state service stats",
    ]);
  });

  test("TDR-0093 records the scoped supersession and TDR-0090 D3/D6 stay unamended", () => {
    const tdr = read(TDR_0093);
    expectTokens(TDR_0093, tdr, [
      "id: TDR-0093",
      "status: Proposed",
      "decision_date: null",
      'supersedes: ["TDR-0092"]',
      "superseded_by: []",
      "scoped-supersedes D-1 for the `outbox.effect` kind only",
      "outbox.async:<canonicalRef>:<effectId>",
      "routeReadPrefix",
      "routed kind count stays 62",
      "TDR-0090 D3 and D6 stand unamended",
    ]);
    for (let index = 1; index <= 4; index += 1) {
      expect(tdr, `D-${index}`).toContain(`### D-${index}:`);
    }
    // TDR-0090 and TDR-0092 are byte-unchanged: neither names the new record.
    for (const prior of [TDR, TDR_0092]) {
      const text = read(prior);
      expect(text).toContain("status: Proposed");
      expect(text).toContain("superseded_by: []");
      expect(text).not.toContain("TDR-0093");
    }
  });

  test("the decision index and the register carry the TDR-0093 rows", () => {
    const index = read(DECISION_INDEX);
    expect(index).toContain("| [TDR-0093](TDR-0093-async-outbox-routing-scope.md) | TDR |");
    expect(index).toContain("Decision TDR-0093 is the record GH-490's DEC-10");
    expect(index).toContain("Proposed | 2026-12-13 |");

    const register = read(REGISTER);
    expect(register).toContain(
      "[TDR-0093](TDR-0093-async-outbox-routing-scope.md) (scoped successor)",
    );
    expect(register).toContain("TDR-0093 `D-1`…`D-4`");
    expect(register).toContain("D-1 scoped-superseded for `outbox.effect` only");
  });

  test("the release changeset names a minor release", () => {
    const changeset = read(CHANGESET);
    expect(changeset).toContain('"@delivery-os/core": minor');
    expect(changeset).toContain("async outbox");
  });

  test("no reconciled page claims exactly-once delivery", () => {
    for (const page of [
      STATE_LAYER,
      RESIDENT_DAEMON,
      COST_JOIN,
      EVENT_TAXONOMY,
      MEASUREMENT,
      STATE_REF,
    ]) {
      const text = read(page);
      for (const pattern of OUTBOX_OVER_CLAIMS) {
        expect(text, `${page}: ${pattern}`).not.toMatch(pattern);
      }
    }
  });
});

describe("PH-03 the current truth states paged resident state service reads and prompt refusals", () => {
  test("the state-layer page states paged readRecords fields, bounds, reassembly and prompt refusal", () => {
    const text = read(STATE_LAYER);
    expectTokens(STATE_LAYER, text, [
      "Paged record reads.",
      "optional `cursor`",
      "optional `nextCursor`",
      "canonical positive decimal integer string",
      "1,000 records and 8,388,608 bytes",
      "omitted `limit` defaults to 1,000",
      "non-canonical or non-numeric `cursor`",
      "non-positive or non-integer `limit`",
      "refused `frame-malformed`",
      "ascending sequence order",
      "first matching record that alone exceeds the 8,388,608-byte page bound is refused `frame-oversize`",
      "transparently reassembles the pages across fresh hello-and-request exchanges",
      "preserving `keyPrefix`, ascending order and no loss or duplicate",
      "returns no partial records or evidence",
      "status snapshot",
      "assembled returned count",
      "encoded non-empty refusal frame",
      "decoded request's echoed request id",
      "lastRequestId + 1",
      "rather than a zero-length or truncated frame",
      "instead of leaving the socket open until the client's 10,000 ms timeout",
    ]);
  });

  test("the scheduling-engine page states the narrow live-service read scope", () => {
    const text = read(SCHEDULING_ENGINE);
    expectTokens(SCHEDULING_ENGINE, text, [
      "Over the live resident state service, `queue list`, `queue add` and `lanes list` read only the `queue.`, `dispatch.*` and `daemon.*` family prefixes",
      "every `readRecords` request carries a `queue.` prefix, a dispatch family prefix or a daemon ledger prefix",
      "no unrelated record crosses the wire",
      "payloads, envelopes, scheduling semantics, the offline O(1) file path and exit behavior are unchanged",
    ]);
  });

  test("the GH-531 changeset names all five fixed-group packages at minor", () => {
    const changeset = read(CHANGESET_GH_531);
    for (const packageName of [
      "@delivery-os/core",
      "@delivery-os/adapters",
      "@delivery-os/cli",
      "@delivery-os/mcp",
      "@delivery-os/opencode",
    ]) {
      expect(changeset).toContain(`"${packageName}": minor`);
    }
    expectTokens(CHANGESET_GH_531, changeset, [
      "resident state service",
      "8,388,608-byte and 1,000-record page bounds",
      "nextCursor",
      "fresh exchanges",
      "frame-oversize",
      "`queue.`, `dispatch.*` and `daemon.*` family prefixes",
      "unchanged payloads and exit behavior",
    ]);
  });
});

describe("PH-04 the current truth pins the client transport reply-delivery fix and its changeset", () => {
  test("the state-layer page states the full two-frame reply is flushed before exit and the GH-540 changeset names the five fixed-group packages at minor", () => {
    expectTokens(STATE_LAYER, read(STATE_LAYER), [
      "The synchronous client transport completes reply delivery by flushing the full two-frame reply before the child exits, so replies larger than the OS pipe buffer arrive intact",
      "instead of being truncated to `state.service.unavailable`",
    ]);
    const changeset = read(CHANGESET_GH_540);
    for (const packageName of [
      "@delivery-os/core",
      "@delivery-os/adapters",
      "@delivery-os/cli",
      "@delivery-os/mcp",
      "@delivery-os/opencode",
    ]) {
      expect(changeset).toContain(`"${packageName}": minor`);
    }
    expect(changeset).not.toContain("@delivery-os/testkit");
    const match = /^---\n([\s\S]*?)\n---\n([\s\S]+)$/u.exec(changeset);
    expect(match).not.toBeNull();
    if (match === null) return;
    for (const line of (match[1] ?? "").split("\n")) {
      if (line.trim().length === 0) continue;
      expect(line).toMatch(/^"[^"]+": minor$/u);
    }
    const body = (match[2] ?? "").trim();
    expect(body.length).toBeGreaterThan(0);
    expect(body).toContain("client transport reply delivery");
    expect(body).toContain("two-frame reply");
    expect(body).toContain("OS pipe buffer");
  });
});

describe("PH-06 the current truth pins the GH-542 daemon-owned lifecycle, verdict, visibility and changeset", () => {
  test("the resident-daemon and state-layer pages state TDR-0095 D-1 daemon-owned lifecycle and immediate stop", () => {
    const daemon = read(RESIDENT_DAEMON);
    expectTokens(RESIDENT_DAEMON, daemon, [
      "under TDR-0095 D-1 the dispatch daemon also owns its lifecycle",
      "The daemon ensures the service on its own build at start and stops it cleanly on drain and on immediate stop",
      "a live same-build service is left alone",
      "a live different-build service receives one pid-targeted `SIGTERM`",
      "The daemon stop in either mode stops the service after its own terminal work",
      "one pid-targeted `SIGTERM` to the service lock holder",
      "The lifecycle never signals a process group, never addresses a lane's pid, cannot signal a lane, and names no escalation past `SIGTERM`",
      "a lane stop or a lane kill signals no service process",
      "The install-to-restart chain is stated honestly",
      "stop it through the delivered stop path — which also stops the resident state service cleanly — and restart nothing",
      "The daemon unit is then brought up by something outside the product",
      "the daemon start ensures the service on the new build with no manual start",
    ]);

    const state = read(STATE_LAYER);
    expectTokens(STATE_LAYER, state, [
      "under TDR-0095 D-1 the dispatch daemon owns its lifecycle",
      "ensuring a service on its own build at daemon start",
      "a live same-build service is left alone, a live different-build service receives one pid-targeted `SIGTERM` and a bounded wait before the daemon build starts",
      "stopping it cleanly with one pid-targeted `SIGTERM` and a bounded wait after the daemon's terminal work on drain and immediate stop, signalling no lane",
      "an ensure that cannot make the service ready fails the daemon start, releases its lock and names the remedy",
    ]);
  });

  test("the pages state TDR-0095 D-1.2 readiness, the fail-closed rule and the operator remedies", () => {
    const daemon = read(RESIDENT_DAEMON);
    expectTokens(RESIDENT_DAEMON, daemon, [
      "Readiness means a live lock whose holder pid is alive and whose build id matches the daemon's AND the service answering a status probe over its socket on that build",
      "when the store was read not-migrated before spawn, readiness additionally requires the status verdict `migrated`",
      "A lock alone is not readiness.",
      "An ensure that cannot make the service ready fails daemon start: the runtime releases its instance and daemon lock and returns failure carrying the service's own refusal and the operator remedy",
      "`state service migrate` once the cause is removed",
      "moving a corrupt or foreign backup aside first then `state service migrate`",
      "`state verify` and `state salvage` for an unverifiable store",
      "so no daemon runs without its owned service",
    ]);

    const ref = read(STATE_REF);
    expectTokens(STATE_REF, ref, [
      "lock alone is not readiness: readiness requires a live lock whose holder pid is",
      "alive and build id matches the daemon's AND a socket status answer on that build",
      "ready fails daemon start, which releases its instance lock and returns the",
      "service's refusal with the remedy",
    ]);
  });

  test("the pages state TDR-0095 D-2 marker-consistency, extent-named backup and snapshot rebuild separation", () => {
    const daemon = read(RESIDENT_DAEMON);
    expectTokens(RESIDENT_DAEMON, daemon, [
      "the migration verdict (TDR-0095 D-2) is one function read by `state service status`, `state service ensure`, the first-start trigger in `start --foreground`, `install status` and the doctor",
      "is present, parsable, declares schema `delivery.state.migration.v1`, carries its required members and is consistent with the composed source",
      "never by snapshot presence or freshness",
      "An append after migration leaves the store `migrated`, re-runs no migration and rewrites neither backup nor marker",
      "snapshot freshness governs snapshot rebuild only",
      "a stale snapshot rebuild reports `snapshotsWritten` only with `result=already-current`, never `result=migrated`",
      "A pre-GH-542 marker without backup facts is consistent on presence and extent alone, reads `migrated` and writes no backup",
      "extent-named `<stateDirectory>/migration-backup.<encoded workspace>.<sourceDigest>.jsonl`",
      "read back to verify byte count and digest before the snapshot, marker and the first sharded read",
      "an identical existing byte file is verified and reused with no write",
      "post-split re-migration, an interrupted backup-then-offline-append and a store restored beneath its marker each take their own extent-named backup",
      "`--dry-run` writes no backup",
    ]);

    const state = read(STATE_LAYER);
    expectTokens(STATE_LAYER, state, [
      "Its identity is a sidecar marker (`migration.<workspace>.json`, schema `delivery.state.migration.v1`)",
      "consistent with the composed source",
      "never by snapshot presence or freshness",
      "An append extends the composed source beyond the recorded extent without changing what the marker describes, so the store stays `migrated` and re-runs no migration",
      "snapshot freshness governs snapshot rebuild only",
      "a stale snapshot rebuild reports `snapshotsWritten` only with `result=already-current`, never `result=migrated`",
      "the backup of the extent is written atomically (same-directory temp, flush, `0600`, rename) to the relative extent-named `<stateDirectory>/migration-backup.<encoded workspace>.<sourceDigest>.jsonl`",
      "with the marker recording that relative `backupPath` and `backupDigest` equal to the source digest",
      "read back to verify byte count and digest before the snapshot, marker and first sharded read",
      "an identical existing byte file is verified and reused with no write",
      "a pre-GH-542 marker without backup facts is consistent on presence and extent alone, reads `migrated` and gets no backup",
      "`--dry-run` writes no backup",
    ]);

    const ref = read(STATE_REF);
    expectTokens(STATE_REF, ref, [
      "The migration verdict is one function based on the marker's presence and",
      "consistency with the composed source, never snapshot presence or freshness",
      "extent-named relative",
      "migration-backup.<encoded workspace>.<sourceDigest>.jsonl",
      "readback-verified",
      "pre-GH-542 marker without backup facts is consistent on",
      "presence and extent alone, reads `migrated` and writes no backup",
      "Snapshot freshness governs snapshot rebuild only",
      "`backupPath` and",
      "`backupDigest`",
    ]);
  });

  test("install status reports service and shard groups from one bounded read-only verdict", () => {
    const install = read(INSTALL_LIFECYCLE);
    expectTokens(INSTALL_LIFECYCLE, install, [
      "additive service and shard groups derived from one bounded read-only state service verdict",
      "it also reports the additive `service` and `shard` groups",
      "one human service line (`service: <state>[ — next <next>][ (pid <pid>)]`) and shard line (`shard: <state>[ — next <next>]`)",
      "the groups are absent when the reader is not supplied, so the absent-fact payload and exit code are unchanged",
      "The facts come from one shared read-only verdict read — one composed-source verification to the recorded extent plus at most one backup hash — that writes no state, never starts a service, never migrates, and leaves the exit code unchanged",
    ]);
  });

  test("the production-mounted doctor reports state facts and fix hints within one bounded read-only read", () => {
    const doctor = read(DOCTOR);
    expectTokens(DOCTOR, doctor, [
      "It is the forty-second and last prompt-required family, composed unconditionally by the production composer with the complete `DoctorComposition`",
      "the shared state-service verdict reader",
      "when service and shard facts are present the service is `running` and the shard is `migrated`",
      "a store verdict that is otherwise ok but service not running (`state.service-not-running`)",
      "shard not migrated (`state.shard-not-migrated`)",
      "start the state service with state service start (or start the daemon), then re-run doctor",
      "migrate the state shard with state service migrate, then re-run doctor",
      "the state check appends `service running` and/or `shard migrated` once each when those facts are present",
      "absent facts keep the delivered detail and verdict byte-identical",
      "one shared read-only verdict read for the additive service and shard facts: one composed-source verification to the recorded extent plus at most one backup hash read of the named backup file, no state write, and never a service start or migration",
      "the state check reads the verdict within its one bounded read-only read",
      "the production composer supplies the complete `DoctorComposition`",
      "production binary registers `doctor` and annotates the provider check",
    ]);

    expectTokens(STATE_LAYER, read(STATE_LAYER), [
      "the state check also receives the service and shard facts from one shared read-only verdict read (one composed-source verification to the recorded extent plus at most one backup hash, no state write)",
    ]);

    const nonfunctional = read(NONFUNCTIONAL);
    expectTokens(NONFUNCTIONAL, nonfunctional, [
      "one shared read-only verdict read for the additive service and shard facts — one composed-source verification to the recorded extent plus at most one backup hash",
      "doctor derive their service and shard facts from one shared read-only verdict",
      "file untouched under the delivered non-retryable platform identity",
      "`state.schema.mismatch`, with detail naming the file, expected byte count and",
      "digest and the remedy move it aside then `state service migrate`",
    ]);
  });

  test("the index and register carry the revised TDR-0095 wording", () => {
    const index = read(DECISION_INDEX);
    expectTokens(DECISION_INDEX, index, [
      "| [TDR-0095](TDR-0095-daemon-owned-state-service-lifecycle-migrated-verdict.md) | TDR |",
      "The Dispatch Daemon Owns the Resident State Service Lifecycle (Ensure on Its Own Build at Start, a Clean Stop on Drain and Immediate Stop)",
      "and a Store Is Migrated by Its Migration Marker's Presence and Consistency, Never by Snapshot Freshness",
      "(TDR-0090 D1 and C-10 Scoped-Superseded; GH-518 DEC-04 Amended) | Proposed | 2026-12-15 |",
      "Decision TDR-0095 is the record GH-542's Definition-of-Ready round 1 requires (RFIND-01 and RFIND-07)",
      "Revised at readiness round 2: RFIND-13 settles the backup-collision rule and puts the daemon's fail-closed rule with its remedy in D-1.2",
      "RFIND-16 corrects the record to the contract's revision 6, which mounts the production doctor and numbers its open questions OQ-02 to OQ-08",
      "TDR-0090 is not edited: it stays `Proposed` with an empty `superseded_by`, in the register's scoped-supersession form",
    ]);

    const register = read(REGISTER);
    expectTokens(REGISTER, register, [
      "[TDR-0095](TDR-0095-daemon-owned-state-service-lifecycle-migrated-verdict.md) (scoped successor)",
      "TDR-0095 `D-1`…`D-4`",
      "TDR-0090 D1's lifecycle-independence reading and upgrade sentence and C-10's daemon-stop clause scoped-superseded",
      "TDR-0095 is the scoped successor for the resident state service's lifecycle and its `migrated` verdict",
      "amends GH-518 DEC-04 in its body only",
      "TDR-0090 is not edited and every other clause of it stands",
    ]);
  });

  test("the pages pin the state.schema.mismatch corrupt or foreign backup refusal identity", () => {
    expectTokens(RESIDENT_DAEMON, read(RESIDENT_DAEMON), [
      "a differing corrupt or foreign file is refused untouched under the delivered non-retryable platform identity `state.schema.mismatch`",
      "with detail naming the file, expected byte count and digest and the remedy move it aside then `state service migrate`",
      "The product never overwrites or deletes a backup and leaves orphan backups in place",
    ]);
    expectTokens(STATE_LAYER, read(STATE_LAYER), [
      "a corrupt or foreign differing file is refused untouched under the delivered non-retryable platform identity `state.schema.mismatch`",
      "with detail naming the file, expected byte count and digest and the remedy move it aside then `state service migrate`",
      "The product never overwrites or deletes a backup and leaves orphan backups in place",
    ]);
    expectTokens(STATE_REF, read(STATE_REF), [
      "`state.schema.mismatch`",
      "move it aside then `state service migrate`",
    ]);
  });

  test("the pages pin lock-and-socket-only readiness polling and the same-build stop then retry remedy", () => {
    expectTokens(RESIDENT_DAEMON, read(RESIDENT_DAEMON), [
      "For an empty or migrated store each readiness poll reads only the lock record and the socket status probe, not a full composed verdict or backup hash",
      "a same-build service whose live lock never answers within the bound fails the ensure with the remedy `state service stop` then retry, without signalling or replacing that service",
    ]);
    expectTokens(NONFUNCTIONAL, read(NONFUNCTIONAL), [
      "migrated readiness poll reads only the lock record and the socket status probe",
      "without signalling any lane",
    ]);
    expectTokens(STATE_REF, read(STATE_REF), [
      "readiness requires a live lock whose holder pid is",
      "alive and build id matches the daemon's AND a socket status answer on that build",
      "each readiness poll reads only",
      "the lock record and the socket status probe, not a full composed verdict or",
      "with the remedy `state service stop`",
      "then retry, without signalling or replacing that service",
    ]);
  });

  test("the 42-family doctor help surface is mounted and documented", () => {
    expect(PROMPT_REQUIRED_COMMANDS).toHaveLength(42);
    expect(PROMPT_REQUIRED_COMMANDS.at(-1)).toBe("doctor");
    const doctorEntry = allHelpEntries().find((entry) => entry.path.join(" ") === "doctor");
    expect(doctorEntry).toBeDefined();
    expect(doctorEntry?.seeAlso).toEqual([DOCTOR_PAGE]);
    expect(read(DOCTOR_PAGE)).toContain("--help");
    expect(read(DOCTOR_PAGE)).toContain("--version");
    expectTokens(INSTALL_LIFECYCLE, read(INSTALL_LIFECYCLE), [
      "Prompt-required families: 42, identical in content and order in both bins — the first forty families through `obligation`, plus `message` forty-first and `doctor` forty-second and last.",
    ]);
    expectTokens(DOCTOR, read(DOCTOR), [
      "It is the forty-second and last prompt-required family",
      "mounted as the forty-second and last family",
    ]);
  });

  test("the GH-542 changeset names the five fixed-group packages at minor", () => {
    const changeset = read(CHANGESET_GH_542);
    for (const packageName of [
      "@delivery-os/core",
      "@delivery-os/adapters",
      "@delivery-os/cli",
      "@delivery-os/mcp",
      "@delivery-os/opencode",
    ]) {
      expect(changeset).toContain(`"${packageName}": minor`);
    }
    expect(changeset).not.toContain("@delivery-os/testkit");
    const match = /^---\n([\s\S]*?)\n---\n([\s\S]+)$/u.exec(changeset);
    expect(match).not.toBeNull();
    if (match === null) return;
    for (const line of (match[1] ?? "").split("\n")) {
      if (line.trim().length === 0) continue;
      expect(line).toMatch(/^"[^"]+": minor$/u);
    }
    const body = (match[2] ?? "").trim();
    expect(body.length).toBeGreaterThan(100);
    expectTokens(CHANGESET_GH_542, body, [
      "daemon",
      "lifecycle",
      "drain or immediate",
      "marker's presence and consistency",
      "never snapshot freshness",
      "extent-named, readback-verified backup",
      "install status",
      "doctor",
      "TDR-0095",
    ]);
  });
});
