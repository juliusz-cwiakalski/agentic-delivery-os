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
const CONTRACT =
  "doc/changes/2026-12/2026-12-15--GH-542--resident-state-service-lifecycle/chg-GH-542-contract.yaml";
const DELIVERY_MODES = "doc/guides/delivery-modes.md";

const collapseWhitespace = (text: string): string => text.replace(/\s+/gu, " ");

const expectWrappedTokens = (page: string, text: string, tokens: readonly string[]): void => {
  const normalized = collapseWhitespace(text);
  for (const token of tokens) {
    expect(normalized, `${page}: ${token}`).toContain(collapseWhitespace(token));
  }
};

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
      "restart to the first served read below 1 s when the last snapshot is fresh — measured from lock acquisition to the first served read and including the start's verdict read, which at that depth is the migration marker and the store's file sizes and never the leading extent or the backup (TDR-0095 D-2.2, D-2.5); a start that reads the whole composed source — a first migration, or a full verified load because the snapshot is absent or stale — is outside this bound and is measured and disclosed on the reference host as its own figure",
      "`state-service-restart.test.ts` (its runtime-level start pin: zero whole-ledger reads and zero backup reads on a fresh-snapshot start over a migrated store)",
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
      "The routed kind count stays 64 for the base routing vocabulary",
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
      "The routed kind count stays 64 for the base routing vocabulary",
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
      "The process stays in the foreground (`state service start --foreground`) under its own unit and stops with `state service stop`",
      "under TDR-0095 D-1 the dispatch daemon start triggers it and owns its lifecycle",
      "The daemon ensures the service on its own build at start and stops it cleanly on drain and on immediate stop",
      "a live same-build service is left alone",
      "a live different-build service receives one pid-targeted `SIGTERM`",
      "The daemon stop in either mode stops the service after its own terminal work",
      "one pid-targeted `SIGTERM` to the service lock holder only when that holder is the host service of the daemon's host root (the lock scope is the host root digest) and is alive by pid and process start time",
      "The lifecycle never signals a process group, never addresses a lane's pid, cannot signal a lane, and names no escalation past `SIGTERM`",
      "a lane stop or a lane kill signals no service process",
      "The install-to-restart chain is stated honestly",
      "After a successful artifact-replacing `install` swap that stopped a live daemon, `install` asks the recorded supervisor to start the unit and confirms the start through the installed service manager, waits for a fresh daemon instance and reports `drained and started again`",
      "When no supervisor manages the stopped daemon, `install` starts nothing, claims no live daemon, and reports `stopped, not managed by a supervisor`",
      "the fresh daemon start ensures the state service on the new build with no manual start",
    ]);
    expect(daemon).not.toContain("explicit foreground act");

    const state = read(STATE_LAYER);
    expectTokens(STATE_LAYER, state, [
      "The process stays in the foreground (`state service start --foreground`) under its own unit and stops with `state service stop`",
      "under TDR-0095 D-1 the dispatch daemon owns its lifecycle",
      "ensuring a service on its own build at daemon start",
      "a live same-build host service is left alone, a live different-build host service receives one pid-targeted `SIGTERM` and a bounded wait before the daemon build starts",
      "The daemon stops it cleanly with one pid-targeted `SIGTERM` and a bounded wait after the daemon's terminal work on drain and immediate stop, signalling no lane",
      "An ensure that cannot make the service ready fails the daemon start, releases its lock and names the remedy",
    ]);
    expect(state).not.toContain("explicit foreground act");
  });

  test("the pages state TDR-0095 D-1.2 readiness, wait classes, stop outcome, the fail-closed rule and the operator remedies", () => {
    const daemon = read(RESIDENT_DAEMON);
    expectTokens(RESIDENT_DAEMON, daemon, [
      "At daemon start, the adapter reads the real `state-service.lock` record and the socket status probe only — no pre-spawn or post-listen full status verdict read and no backup hash",
      "One lock-liveness rule applies to every reader: a record is live only when its pid is alive and the recorded process start time is the live process's own, so any other record — dead, or a reused pid under a different start time — is stale, is not a holder, is replaced at the next acquire, is read as no live service on the file path and is never signalled.",
      "a foreign or unknown holder is never signalled, adopted or replaced and no service is spawned beside it — ensure fails with `state.lock.busy` naming the holder's pid and build, stating that the host lock is held by a state service that is not a host service of this host root or by one this daemon cannot identify, with the remedy stop that holder's project daemon or run `state service stop` then retry, and the daemon lock is released",
      "Readiness means a live host-scoped lock (scope equal to the host root digest, alive pid with matching `processStartMs`, and build id equal to the daemon's) AND the service answering a status probe over its socket on that build for the daemon's canonical root (the host service is serving that root)",
      "a lock alone is not readiness, and readiness reads no migration verdict or backup",
      "Wait classes: a spawned service that is alive and holds the lock is waited without `SERVICE_START_TIMEOUT_MS` until readiness, process exit or lock release",
      "the 5,000 ms `SERVICE_START_TIMEOUT_MS` bound applies only to a pre-existing same-build host-service holder that never answers",
      "a same-build service whose live lock never answers within the bound fails the ensure with the remedy `state service stop` then retry, without signalling or replacing that service",
      "A reused pid (alive pid with a different start time) is stale, not a holder: it is replaced at the next acquire, read as no live service on the file path and never signalled, so a daemon start under it succeeds and writes through the ensured service.",
      "The detached daemon start child readiness window is derived from the child lifecycle, settled on expiry and repeats cleanly across repeated starts.",
      "a holder that is not the host service of this host root or is unknown is left running and reported, and a SIGTERM whose lock does not release within the bound is reported as a bounded stop failure without escalation",
      "An ensure that cannot make the service ready fails daemon start: the runtime releases its instance and daemon lock and returns failure carrying the service's own refusal and the operator remedy",
      "`state service migrate` once the cause is removed",
      "moving a corrupt or foreign backup aside first then `state service migrate`",
      "`state verify` and `state salvage` for an unverifiable store",
      "so no daemon runs without its owned service",
    ]);

    const ref = read(STATE_REF);
    expectWrappedTokens(STATE_REF, ref, [
      "A lock alone is not readiness: readiness reads only the lock record and the socket status probe and means an own-root live lock (scope equal, alive pid with matching `processStartMs`, build id equal) AND a status answer over the socket on that build whose root equals the daemon project root; no migration verdict or backup is read.",
      "Each readiness poll reads only the lock record and the socket status probe, not a full composed verdict or backup hash.",
      "a foreign or unknown holder is never signalled, adopted or replaced and fails the daemon start with `state.lock.busy` naming the holder's pid and build and the remedy stop that project's daemon or run `state service stop` then retry, with the daemon lock released",
      "the 5,000 ms bound applies only to a pre-existing same-build own-root holder that never answers, failing ensure and daemon start with the remedy `state service stop` then retry, without signalling or replacing that service; a reused pid is stale, not a holder — replaced at the next acquire, read as no live service on the file path and never signalled, so a daemon start under it succeeds and writes through the ensured service.",
      "An ensure that cannot make the service ready fails daemon start, which releases its instance lock and returns the service's refusal with the remedy (`state service migrate`, moving a corrupt or foreign backup aside first then `state service migrate`, or `state verify` and `state salvage` for an unverifiable store).",
      "then sends one pid-targeted `SIGTERM` only to an own-root service lock holder (alive by pid and `processStartMs`, scope equal) and waits up to 5,000 ms polling every 50 ms for lock release; a foreign or unknown holder is left running and reported, a bounded stop failure is reported without escalation, and it never signals a lane, a process group or an escalation.",
    ]);
  });

  test("the pages state TDR-0095 D-2 two-depth marker-consistency, extent-named backup and snapshot rebuild separation", () => {
    const daemon = read(RESIDENT_DAEMON);
    expectTokens(RESIDENT_DAEMON, daemon, [
      "the migration verdict (TDR-0095 D-2, D-2.2 and D-2.5) is one rule read at two depths",
      "the bounded marker gate — the `migration.<workspace>.json` sidecar marker present, parsable, declaring schema `delivery.state.migration.v1`, carrying its required members and `byteCount` not greater than the composed source's byte size read from the sealed segments' and active ledger's file sizes alone (no store bytes, snapshot or backup) — read by the first-start trigger in `start --foreground` after the lock and before loading or listening",
      "the full consistency verdict — the leading `byteCount` bytes of the composed source yield its record count and source digest, a byte digest and record count rather than two verified chain loads, and when backup facts are present the relative backup file exists and hashes to the recorded digest — read by `state service status`, `state service ensure`, `install status` and the doctor; neither depth consults snapshot presence or freshness",
      "On a gate-migrated start `loadStateServiceShard` loads and evaluates the extent depth only when it reports `usedSnapshot === false` before listening, migrating once when that answers not-migrated; the backup check never runs inside `runForeground`.",
      "The marker's `perRootCounts` is keyed by a workspace identifier and never an absolute host path, and marker text contains neither hostRoot nor stateRoot.",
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
      "per-root counts keyed by a workspace identifier and never an absolute host path (marker text contains neither hostRoot nor stateRoot)",
      "The migrated verdict is one rule read at two depths: the bounded marker gate",
      "read by the first-start trigger in `start --foreground` after the lock and before loading or listening",
      "a byte digest and record count rather than two verified chain loads",
      "read by status, ensure, `install status` and the doctor; neither depth consults snapshot presence or freshness",
      "On a gate-migrated start, `loadStateServiceShard` loads and evaluates the extent depth only when it reports `usedSnapshot === false` before listening, migrating once when that answers not-migrated; the backup check never runs inside `runForeground`.",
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
    expectWrappedTokens(STATE_REF, ref, [
      "The migration verdict is one rule read at two depths, never by snapshot presence or freshness",
      "per-root counts keyed by a workspace identifier and never an absolute host path",
      "marker text contains neither hostRoot nor stateRoot",
      "The bounded marker gate requires the marker to parse with its required members and its `byteCount` not greater than the composed source's byte size read from the sealed segments' and active ledger's file sizes alone (no store bytes, snapshot or backup)",
      "the full consistency verdict additionally requires the leading byte count of the composed source (sealed segments in order then active ledger) to yield its record count and source digest — a byte digest and record count rather than two verified chain loads",
      "`status`, `ensure`, `install status` and the doctor read the full depth and the first-start trigger reads the marker gate",
      "A start the gate or a whole-source load reads `not-migrated` migrates once",
      "A pre-GH-542 marker without backup facts is consistent on presence and extent alone, reads `migrated` and writes no backup",
      "Snapshot freshness governs snapshot rebuild only",
      "pre-GH-542 marker without backup facts is consistent on presence and extent alone, reads `migrated` and writes no backup",
      "extent-named relative",
      "migration-backup.<encoded workspace>.<sourceDigest>.jsonl",
      "readback-verified",
      "`backupPath` and `backupDigest`",
    ]);
  });

  test("install status reports per-root service and shard groups from one bounded full-depth read-only verdict", () => {
    const install = read(INSTALL_LIFECYCLE);
    expectTokens(INSTALL_LIFECYCLE, install, [
      "additive service and shard groups derived from one bounded read-only state service verdict",
      "it also reports the additive `service` and `shard` groups",
      "one human service line (`service: <state>[ — next <next>][ (pid <pid>)]`) and shard line (`shard: <state>[ — next <next>]`)",
      "the groups are absent when the reader is not supplied, so the absent-fact payload and exit code are unchanged",
      "The facts come from one shared read-only full-depth verdict read — one leading-extent byte digest and record count plus at most one backup byte count and digest, not two verified chain loads — that writes no state, never starts a service, never migrates, and leaves the exit code unchanged",
      'The running fact is for the host-scoped service of the host root: a live identified host service (lock scope host root digest) reports `{ state: "running" }` with its `pid` for every canonical root under that host, while a holder that is not this host root\'s host service reports `{ state: "not-running" }` without `pid` and the next hint unchanged.',
      "records the host-scoped vectors",
    ]);
  });

  test("the production-mounted doctor reports state facts and fix hints within one bounded read-only read", () => {
    const doctor = read(DOCTOR);
    expectTokens(DOCTOR, doctor, [
      "It is the forty-third prompt-required family, composed unconditionally by the production composer with the complete `DoctorComposition`",
      "the shared state-service verdict reader",
      "when service and shard facts are present the host-scoped service is `running` for this host root and the shard is `migrated`",
      "a live holder that is not this host root's host service (a one-root or other host-root holder) reports the service fact for this root not running",
      "with facts present, a store verdict that is otherwise ok but service not running for this host root (`state.service-not-running`); shard not migrated (`state.shard-not-migrated`)",
      "start the state service with state service start (or start the daemon), then re-run doctor",
      "migrate the state shard with state service migrate, then re-run doctor",
      "the state check appends `service running` and/or `shard migrated` once each when those facts are present",
      "The service fact is for the host-scoped service of the host root: a live identified host-scoped holder reports running for every canonical root under that host, while a live holder that is not this host root's host service (a one-root or other host-root holder) fails the check `state.service-not-running` with its existing fix hint and no shape or next-hint change.",
      "absent facts keep the delivered detail and verdict byte-identical",
      "one shared read-only full-depth verdict read for the additive service and shard facts: one leading-extent byte digest and record count plus at most one backup byte count and digest read of the named backup file, not two verified chain loads, with the running fact for the host service of the host root, no state write, and never a service start or migration, within the doctor read budget and the 200-character detail and hint caps",
      "the state check reads the verdict within its one bounded read-only read",
      "the production composer supplies the complete `DoctorComposition`",
      "production binary registers `doctor` and annotates the provider check",
    ]);
    expectWrappedTokens(DOCTOR_PAGE, read(DOCTOR_PAGE), [
      "The state check reports the per-root resident state service and the group shard condition from one bounded read-only full-depth verdict read — one leading-extent byte digest and record count plus at most one backup byte count and digest, not two verified chain loads, writing nothing and never starting or migrating a service",
      "The service fact is per project root: under a live holder serving another project root the state check reports `state.service-not-running` with its existing fix hint and no shape or next-hint change.",
    ]);

    expectTokens(STATE_LAYER, read(STATE_LAYER), [
      "the state check also receives the per-root service and shard facts from one shared read-only full-depth verdict read (one leading-extent byte digest and record count plus at most one backup byte count and digest, not two verified chain loads, no state write)",
    ]);

    const nonfunctional = read(NONFUNCTIONAL);
    expectWrappedTokens(NONFUNCTIONAL, nonfunctional, [
      "one shared read-only full-depth verdict read for the additive service and shard facts — one leading-extent byte digest and record count plus at most one backup byte count and digest, not two chain verifications, with the running fact for the host service of the host root",
      "doctor derive their service and shard facts from one shared read-only",
      "file untouched under the delivered non-retryable platform identity `state.schema.mismatch`, with detail naming the file, expected byte count and digest and the remedy move it aside then `state service migrate`",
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

  test("the pages pin lock-and-socket-only own-root readiness polling, stop outcome and the same-build stop then retry remedy", () => {
    expectTokens(RESIDENT_DAEMON, read(RESIDENT_DAEMON), [
      "Each readiness poll reads only the lock record and the socket status probe, not a full composed verdict or backup hash.",
      "a same-build service whose live lock never answers within the bound fails the ensure with the remedy `state service stop` then retry, without signalling or replacing that service",
      "a holder that is not the host service of this host root or is unknown is left running and reported, and a SIGTERM whose lock does not release within the bound is reported as a bounded stop failure without escalation",
    ]);
    expectWrappedTokens(NONFUNCTIONAL, read(NONFUNCTIONAL), [
      "daemon build with readiness that reads only the lock record and the socket status probe — a live host-scoped lock (optional lock-record `scope` equal to the host root's digest, pid alive with matching `processStartMs`, build id equal) plus a socket status answer on that build for the daemon's canonical root",
      "a holder that is not this host root's host service or is unknown is refused `state.lock.busy` and never signalled or replaced",
      "reports a bounded stop failure without escalation",
      "without signalling any lane",
    ]);
    expectWrappedTokens(STATE_REF, read(STATE_REF), [
      "readiness reads only the lock record and the socket status probe and means an own-root live lock (scope equal, alive pid with matching `processStartMs`, build id equal) AND a status answer over the socket on that build whose root equals the daemon project root; no migration verdict or backup is read.",
      "Each readiness poll reads only the lock record and the socket status probe, not a full composed verdict or backup hash.",
      "failing ensure and daemon start with the remedy `state service stop` then retry, without signalling or replacing that service",
      "a foreign or unknown holder is left running and reported, a bounded stop failure is reported without escalation",
    ]);
  });

  test("the 44-family doctor help surface is mounted and documented", () => {
    expect(PROMPT_REQUIRED_COMMANDS).toHaveLength(44);
    expect(PROMPT_REQUIRED_COMMANDS.at(-1)).toBe("archive");
    expect(PROMPT_REQUIRED_COMMANDS.at(-2)).toBe("doctor");
    expect(PROMPT_REQUIRED_COMMANDS.at(-3)).toBe("evidence");
    const doctorEntry = allHelpEntries().find((entry) => entry.path.join(" ") === "doctor");
    expect(doctorEntry).toBeDefined();
    expect(doctorEntry?.seeAlso).toEqual([DOCTOR_PAGE]);
    expect(read(DOCTOR_PAGE)).toContain("--help");
    expect(read(DOCTOR_PAGE)).toContain("--version");
    expectTokens(INSTALL_LIFECYCLE, read(INSTALL_LIFECYCLE), [
      "Prompt-required families: 44, identical in content and order in both bins — the first forty families through `obligation`, plus `message` forty-first, `evidence` forty-second, `doctor` forty-third and `archive` forty-fourth and last.",
    ]);
    expectTokens(DOCTOR, read(DOCTOR), [
      "It is the forty-third prompt-required family",
      "mounted as the forty-third prompt-required family",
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

describe("PH-11 the pins match the review-round-one revised truth", () => {
  test("the lock's optional scope, ownership classification and stop outcome are pinned on the pages", () => {
    expectTokens(STATE_LAYER, read(STATE_LAYER), [
      "The lock record carries the host root's optional `scope` digest; every daemon under that host root owns (adopts, replaces or stops) the holder that is that host service and is alive by pid and process start time, while a holder that is not this host root's host service, or is unknown, is neither adopted nor signalled.",
      "One lock-liveness rule applies to every reader — acquire, composition, status, stop and lifecycle: a record is live only when its pid is alive and the recorded process start time is the live process's own, the lock refuses a second start while its holder is live, and any other record — dead or a reused pid under a different start time — is stale, is replaced at the next acquire, is read as no live service on the file path and is never signalled; where no process start time can be observed the record reads live and unidentified with the manual remedy.",
      "`state service stop` answers `noop` for an absent, dead or stale lock and signals only the process named by the pid and start time; the socket is bound `0600` inside the verified root and refuses a path outside it.",
      "every daemon under that host owns that host service, while a holder that is not this host root's host service is foreign or unknown and is never signalled, adopted or replaced",
      "a holder that is not this host root's host service or is unknown is left running and reported, and a bounded stop failure is reported without escalation",
    ]);
    expectWrappedTokens(STATE_REF, read(STATE_REF), [
      "The lock record carries an optional `scope` digest of the served project root; classification against the daemon project root's digest is own (scope equal), foreign (different scope) or unknown (no scope, or an unobservable start time with no root answer); where no process start time can be observed, the record reads live and unidentified: `state service stop` signals nothing and answers `noop` naming the pid and the manual remedy — confirm the holder with the host's process tools, stop it by its pid, or remove `<host root>/state-service.lock` once it is gone — and the composition and lifecycle refuse naming the same manual remedy, never naming `state service stop` where it cannot verify.",
      "The process stays foreground: the unit runs it with `ExecStart=<binary> state service start --foreground`, `KillMode=process` and no `PartOf`/`BindsTo`/`Requires`, and the daemon start triggers it.",
      "At daemon start it leaves a live own same-build service alone; an absent or dead lock spawns `start --foreground` with the daemon's `<PREFIX>_STATE_DIR` binding and working directory; a live own different-build service receives one pid-targeted `SIGTERM` and must release its lock within 5,000 ms polling every 50 ms before the daemon build starts; a foreign or unknown holder is never signalled, adopted or replaced and fails the daemon start with `state.lock.busy` naming the holder's pid and build and the remedy stop that project's daemon or run `state service stop` then retry, with the daemon lock released.",
    ]);
  });

  test("the foreign-root file-path arbitration and per-root not-running status, install status and doctor are pinned", () => {
    expectWrappedTokens(STATE_LAYER, read(STATE_LAYER), [
      "the running fact is for the host service of the host root: a live identified host-scoped holder (lock scope host root digest) reports `running=true` for every canonical root under that host, while a holder that is not this host root's host service reports `running=false` for this root",
      "While a host-scoped service is live (identified lock scope host root digest), every canonical root under that host is served: the invoking composition uses that one host service with its root selector and takes neither a foreign-root refusal nor the O(1) file path, and no second per-root service, lock or socket is started. A live holder that is not this host root's host service (a one-root or other host-root holder) is never adopted, replaced or signalled by the host lifecycle; a root it cannot answer for is refused `state.service.unavailable` and neither a foreign-root file fallback nor a second writer is taken. A live lock whose holder's scope cannot be established is read as unreachable.",
      "With a live host service whose socket is unreachable or does not answer for this root, a gating write and an unreadable read are refused `state.service.unavailable` and never fall back, because no root may be served by two writers while the host service is live.",
    ]);
    expectWrappedTokens(NONFUNCTIONAL, read(NONFUNCTIONAL), [
      "while a live host-scoped service (lock scope host root digest) holds the lock, every canonical root under that host is served by that one service with its root selector and takes neither a foreign-root fallback nor the O(1) file path, and a gating write when its socket is unreachable or does not answer for this root, or when the holder's scope cannot be established, is refused `state.service.unavailable` rather than falling back, so no root is served by two writers while the host service is live",
    ]);
    expectWrappedTokens(STATE_REF, read(STATE_REF), [
      "the running fact is per project root, so under a live holder serving another project root it reports `running=false` for this root",
      "**A live lock whose service answers for another project root** leaves this root on the O(1) file path behind the same warning line, because such a service writes nothing to this root (TDR-0095 D-1.8; TDR-0090 D6 amended for that case); a live lock whose holder's root cannot be established is read as unreachable.",
      "**A live lock of this root with an unreachable socket, or a live lock whose holder's root cannot be established** refuses a gating write and an unreadable read with `state.service.unavailable` and never falls back, because two writers must never share one shard.",
    ]);
    expectWrappedTokens(INSTALL_LIFECYCLE, read(INSTALL_LIFECYCLE), [
      'The running fact is for the host-scoped service of the host root: a live identified host service (lock scope host root digest) reports `{ state: "running" }` with its `pid` for every canonical root under that host, while a holder that is not this host root\'s host service reports `{ state: "not-running" }` without `pid` and the next hint unchanged.',
      "with optional `pid` when running and no `pid` when not running for this root",
    ]);
    expectWrappedTokens(DOCTOR, read(DOCTOR), [
      "The service fact is for the host-scoped service of the host root: a live identified host-scoped holder reports running for every canonical root under that host, while a live holder that is not this host root's host service (a one-root or other host-root holder) fails the check `state.service-not-running` with its existing fix hint and no shape or next-hint change.",
    ]);
    expectWrappedTokens(DOCTOR_PAGE, read(DOCTOR_PAGE), [
      "The service fact is per project root: under a live holder serving another project root the state check reports `state.service-not-running` with its existing fix hint and no shape or next-hint change.",
    ]);
  });

  test("the marker perRootCounts workspace identifier and absence of host paths are pinned", () => {
    expectTokens(RESIDENT_DAEMON, read(RESIDENT_DAEMON), [
      "The marker's `perRootCounts` is keyed by a workspace identifier and never an absolute host path, and marker text contains neither hostRoot nor stateRoot.",
    ]);
    expectTokens(STATE_LAYER, read(STATE_LAYER), [
      "per-root counts keyed by a workspace identifier and never an absolute host path (marker text contains neither hostRoot nor stateRoot)",
      "| `migration.<workspace>.json` | the service's sidecar migration marker (`delivery.state.migration.v1`): source digest, byte count, record count, per-root counts keyed by a workspace identifier and never an absolute host path, optional relative `backupPath` and `backupDigest`, and completion instant, `0600`",
    ]);
    expectWrappedTokens(STATE_REF, read(STATE_REF), [
      "per-root counts keyed by a workspace identifier and never an absolute host path, completion instant, optional relative `backupPath` and `backupDigest`; marker text contains neither hostRoot nor stateRoot",
    ]);
    expectWrappedTokens(NONFUNCTIONAL, read(NONFUNCTIONAL), [
      "The marker's `perRootCounts` is keyed by a workspace identifier and never an absolute host path.",
    ]);
  });

  test("the revised TDR-0095 index prose and register sentences are pinned", () => {
    expectWrappedTokens(DECISION_INDEX, read(DECISION_INDEX), [
      "Revised at review round 1: RFIND-25 gives the verdict one rule and two depths — a start reads the bounded marker gate (the marker and the store's file sizes), the extent depth only when its load already reads the whole source, and never the backup, so a fresh-snapshot start stays snapshot-bounded while `status`, `ensure`, `install status`, the doctor and `migrate` read the full depth — and adds the constraint that such a start reads neither the extent nor the backup; RFIND-29 records that the service lock and socket are the host root's, that a daemon owns the holder only when it serves the daemon's own project root and is alive by pid and process start time, that a foreign or unknown holder is neither adopted nor signalled and fails the daemon start with the named conflict, and that a live holder serving another project root is not that root's writer — the invoking composition takes the O(1) file path behind the absent-service warning line, TDR-0090 D6's refusal and C-2's refusal clause being amended for that one case while the refusal stands for a live holder of this root that cannot be reached",
    ]);
    expectWrappedTokens(REGISTER, read(REGISTER), [
      "review round 1 adds `C-9`, `D-1.8`, the two verdict depths of `D-2.2` and `D-2.5`, and the amendment of TDR-0090 D6's refusal for a live holder that serves another project root",
      "Revised at review round 1 it also decides the verdict's two depths (`C-9`, `D-2.2`, `D-2.5`) and the host-root lock's ownership (`D-1.8`), and supersedes TDR-0090 D6's refusal and C-2's refusal clause for a live holder that serves another project root only (D-1.8, D-3); every other case of D6 stands.",
      "Revised at review round 1: the verdict is one rule read at two depths — a start reads the bounded marker gate, the extent depth only when its load already reads the whole source, and never the backup, so a fresh-snapshot start stays snapshot-bounded while the reported surfaces read the full depth — and the host-root service lock is owned by served root: the lock record names the root its holder serves, a daemon adopts, replaces or stops only the holder of its own project root that is alive by pid and process start time, and a foreign or unknown holder is never signalled and fails the daemon start with the named conflict; a live holder that serves another project root is not that root's writer, so the invoking composition takes the O(1) file path behind the absent-service warning line — TDR-0090 D6's refusal and C-2's refusal clause amended for that one case, and the refusal kept for a live holder of this root that cannot be reached.",
    ]);
  });

  test("the contract pins PATH-free readiness and the DEC-07 vulnerability-gate fail-closed decision", () => {
    const contract = read(CONTRACT);
    expectTokens(CONTRACT, contract, [
      "through a readiness probe that requires no bun or node on PATH and encodes its request as a StateServiceFrame without a cast",
      'id: "DEC-07"',
      "Restore the fail-closed predicate in scripts/checks/vulnerability-gate.ts",
      "fail closed whenever pnpm audit exits non-zero and the parsed report's own vulnerability counts are absent or sum to zero",
      "fail closed on unparseable output",
      "keep accepting a parsed report whose non-zero exit names only below-high (moderate/low) or accepted advisories",
    ]);
  });

  test("the CLI entrypoint, autonomous-delivery page and delivery-modes guide state the per-root doctor and cross-project vectors", () => {
    expectWrappedTokens(
      "doc/spec/features/feature-cli-entrypoint.md",
      read("doc/spec/features/feature-cli-entrypoint.md"),
      [
        "mounted as the forty-third family",
        "its state check reports the per-root resident state service running fact and shard migrated fact and names the start or migrate fix from one shared read-only full-depth verdict read",
      ],
    );
    expectWrappedTokens(
      "doc/spec/features/feature-autonomous-delivery.md",
      read("doc/spec/features/feature-autonomous-delivery.md"),
      [
        "its state check reports the per-root resident state service running fact and shard facts from one shared read-only full-depth verdict read and names the start or migrate fix",
        "confirms the units render `KillMode=process` with no unit dependency and `state service status` reports `running=true` and `shards=migrated` without manual start for every canonical repository and product root under the host root (one host-scoped service, lock and socket over isolated per-root ledgers, no foreign-root file fallback while live, root-addressed clients and lazy admission)",
      ],
    );
    expectWrappedTokens(DELIVERY_MODES, read(DELIVERY_MODES), [
      "the host-scoped resident state service running fact and shard facts from one bounded read-only full-depth verdict read",
      "a holder that is not this host root's host service, or an unknown holder, is left running and reported",
      "confirms `state service status` reports `running=true` and `shards=migrated` without manual start for every canonical repository and product root under the host root (one host-scoped service, lock and socket over isolated per-root ledgers, with lazy root admission, root-addressed clients and no foreign-root file fallback while live)",
    ]);
  });
});

describe("PH-16 the pins match the review-round-two revised truth", () => {
  test("the resident-daemon and state-layer pages pin C-10/D-1.9, one lock-liveness rule, stop reference, manual remedy and the 8 MiB FNV-1a cost", () => {
    expectTokens(RESIDENT_DAEMON, read(RESIDENT_DAEMON), [
      "A daemon start takes the daemon lock, ensures the service, binds its store to it and only then writes its first record, so the daemon's records cross the service's socket and no process writes a root offline beside a live service of that root (TDR-0095 C-10, D-1.9); the daemon's store is a late-bound port holding one identity, rebound inside a successful ensure only, so no holder keeps a pre-ensure store, and an ensure failure releases the daemon lock and writes nothing — no instance record, no reconciliation, no control server and no acquired-then-released pair.",
      "The start order is lock decision, lock acquisition, ensure, bind, instance record, reconciliation, control server, first heartbeat and loop, and a runtime composed without the lifecycle port keeps the delivered single composition.",
      "One lock-liveness rule applies to every reader: a record is live only when its pid is alive and the recorded process start time is the live process's own, so any other record — dead, or a reused pid under a different start time — is stale, is not a holder, is replaced at the next acquire, is read as no live service on the file path and is never signalled.",
      "The lock record carries an optional `scope` digest of the host root it serves; for a daemon under that host root classification is own (scope equal to the host root's digest, so the one host service is every daemon's own under the host), foreign (a one-root or other host root's holder, scope different) or unknown (no scope, or unobservable start time with no root answer), and where no process start time can be observed the record reads live and unidentified: `state service stop` signals nothing and answers `noop` naming the pid and the manual remedy — confirm the holder with the host's process tools, stop it by its pid, or remove `<host root>/state-service.lock` once it is gone — and the composition and lifecycle refuse with the same manual remedy, never naming `state service stop` where it cannot verify.",
      "A reused pid (alive pid with a different start time) is stale, not a holder: it is replaced at the next acquire, read as no live service on the file path and never signalled, so a daemon start under it succeeds and writes through the ensured service.",
      "A stale record is read as no live service and never signalled, and a capability-gap record is read as live and unidentified with no signal and a `noop` naming the pid and the manual remedy.",
      "The reported depth is two constant-time byte digests over bytes as read — the leading extent and the backup, never a `readText` of the extent — through one core FNV-1a digest, and a reported read over an 8 MiB migrated store completes within 1,000 ms (TDR-0095 D-2.2).",
    ]);
    expectTokens(STATE_LAYER, read(STATE_LAYER), [
      "The daemon's store follows its ensured service: a daemon start takes the daemon lock, ensures the service, binds its late-bound store to it and only then writes its first record, so the daemon's records cross the service's socket and no process writes a root offline beside a live service of that root; the service's writer refuses a ledger tail that runs ahead of its applied offset rather than overwriting it, and an ensure failure releases the daemon lock and writes nothing — no instance record, no reconciliation, no control server and no acquired-then-released pair (TDR-0095 C-10, D-1.9).",
      "A state-service.lock record is live only when its pid is alive and the recorded process start time is the live process's own; any other record is stale and is replaced at the next acquire, is read as no live service on the file path and is signalled never.",
      "`state service stop` answers `noop` for an absent, dead or stale lock and signals only the process named by the pid and start time, scope-independently so an operator may stop any identified live service; where no process start time can be observed the record is read as live and unidentified, `state service stop` signals nothing and answers `noop` naming the pid and the manual remedy — confirm the holder with the host's process tools, stop it by its pid, or remove `<host root>/state-service.lock` once it is gone — and the composition and lifecycle refuse naming the same manual remedy, never naming `state service stop` where it cannot verify.",
      "the reported depth is two constant-time byte digests over bytes as read — the leading extent and the backup, never a `readText` of the extent — through one core FNV-1a digest, and a reported read over an 8 MiB migrated store completes within 1,000 ms (TDR-0095 D-2.2) — read by status, ensure, `install status` and the doctor; neither depth consults snapshot presence or freshness.",
      "`install status` and the production-mounted doctor read one shared read-only full-depth verdict read — one leading-extent byte digest and record count plus at most one backup byte count and digest, not two verified chain loads, no state write; the reported depth is two constant-time byte digests over bytes as read through one core FNV-1a digest, and a reported read over an 8 MiB migrated store completes within 1,000 ms — and derive their per-root service and shard facts from it.",
    ]);
  });

  test("the state reference pins the round-two start order, lock identity, stop rule and reported-depth cost", () => {
    expectWrappedTokens(STATE_REF, read(STATE_REF), [
      "The dispatch daemon owns this lifecycle at its own start and stop through one optional opaque port, not on every tick. A daemon start takes the daemon lock, ensures the service, binds its late-bound store to it and only then writes its first record, so the daemon's records cross the service's socket and no process writes a root offline beside a live service of that root (TDR-0095 C-10, D-1.9); the start order is lock decision, lock acquisition, ensure, bind, instance record, reconciliation, control server, first heartbeat and loop, no holder keeps a pre-ensure store, and an ensure failure releases the daemon lock and writes nothing — no instance record, no reconciliation, no control server and no acquired-then-released pair.",
      "One lock-liveness rule applies to every reader of `state-service.lock`: a record is live only when its pid is alive and the recorded process start time is the live process's own, so any other record — dead, or a reused pid under a different start time — is stale, is replaced at the next acquire, is read as no live service on the file path and is signalled never.",
      "The lock record carries an optional `scope` digest of the served project root; classification against the daemon project root's digest is own (scope equal), foreign (different scope) or unknown (no scope, or an unobservable start time with no root answer); where no process start time can be observed, the record reads live and unidentified: `state service stop` signals nothing and answers `noop` naming the pid and the manual remedy — confirm the holder with the host's process tools, stop it by its pid, or remove `<host root>/state-service.lock` once it is gone — and the composition and lifecycle refuse naming the same manual remedy, never naming `state service stop` where it cannot verify.",
      "a reused pid is stale, not a holder — replaced at the next acquire, read as no live service on the file path and never signalled, so a daemon start under it succeeds and writes through the ensured service.",
      "`stop` applies the one lock-liveness rule scope-independently, so an operator may stop any identified live service: it signals the recorded holder with `SIGTERM` and reports `result=stopped` with its pid only when the pid is alive and the recorded process start time is the live process's own, and signals only the process named by the pid and start time; an absent, dead or stale lock and the service's own process report `result=noop`, and a capability-gap record where no start time can be observed signals nothing and reports `result=noop` naming the pid and the manual remedy — confirm the holder with the host's process tools, stop it by its pid, or remove `<host root>/state-service.lock` once it is gone.",
      "The reported depth is two constant-time byte digests over bytes as read — the leading extent and the backup through one core FNV-1a digest, never a `readText` of the extent — and a reported read over an 8 MiB migrated store completes within 1,000 ms (TDR-0095 D-2.2).",
    ]);
  });

  test("the non-functional entries pin the State layer liveness, restart-to-first-served-read wording and 8 MiB bound", () => {
    expectWrappedTokens(NONFUNCTIONAL, read(NONFUNCTIONAL), [
      "the two byte digests are constant-time over bytes as read and a reported read over 8 MiB completes within 1,000 ms",
      "restart to the first served read below 1 s when the last snapshot is fresh — measured from lock acquisition to the first served read and including the start's verdict read, which at that depth is the migration marker and the store's file sizes and never the leading extent or the backup (TDR-0095 D-2.2, D-2.5); a start that reads the whole composed source — a first migration, or a full verified load because the snapshot is absent or stale — is outside this bound and is measured and disclosed on the reference host as its own figure; the reported depth is two constant-time byte digests over bytes as read — one leading-extent byte digest and record count plus at most one backup byte count and digest through one core FNV-1a digest, never a readText of the extent — and a reported read over 8 MiB completes within 1,000 ms (TDR-0095 D-2.2)",
      "The daemon's store follows its ensured service: a daemon start takes the daemon lock, ensures the service, binds its store to it and only then writes its first record, so no process appends on the file path while a service for its root is live (TDR-0095 C-10, D-1.9). A state-service.lock record is live only when its pid is alive and the recorded process start time is the live process's own; any other record is stale and is replaced at the next acquire (TDR-0095 D-1.8; TDR-0090 D6 liveness read as coordinator's lease). The reported depth is two constant-time byte digests over bytes as read and a reported read over 8 MiB completes within 1,000 ms (TDR-0095 D-2.2).",
      "`state-service.lock` decides liveness-first: a lock record is live only when its pid is alive and the recorded process start time is the live process's own, so a second start is refused while its holder is live and any other record — dead, or a reused pid under a different start time — is stale and is replaced at the next acquire, read as no live service on the file path and signalled never by `state service stop` (TDR-0095 D-1.8; TDR-0090 D6 liveness read as coordinator's lease).",
      "the full consistency verdict (the leading `byteCount` bytes of the composed extent yield its record count and source digest through two constant-time byte digests over bytes as read — the leading extent and the backup, never a readText of the extent — and a reported read over 8 MiB completes within 1,000 ms (TDR-0095 D-2.2), and when backup facts are present the relative backup file exists and hashes to the recorded digest)",
      "where no process start time can be observed the record reads live and unidentified: `state service stop` signals nothing and answers `noop` naming the pid and the manual remedy — confirm the holder with the host's process tools, stop it by its pid, or remove `<host root>/state-service.lock` once it is gone — and the composition and lifecycle refuse naming the same remedy, never naming `state service stop` where it cannot verify; every composition and lifecycle refusal names the holder's pid and build, whether it is this host root's host service, and the remedy, so no daemon verb meets the lock as a bare `daemon.state-recovery-failed`.",
    ]);
  });

  test("the revised TDR-0095 review-round-two index prose and register sentences are pinned", () => {
    expectWrappedTokens(DECISION_INDEX, read(DECISION_INDEX), [
      "Revised at review round 2: RFIND-39 binds the daemon's store to its ensured service — a start takes the daemon lock, ensures, binds, and only then writes its first record, so the daemon's own records cross the service's socket and no process writes a root offline beside a live service of that root (a new constraint, C-10, and D-1.9); RFIND-42 makes the lock's liveness one identity rule for every reader — a live pid and the recorded process start time — so a reused pid is a stale lock the next start replaces and `state service stop` never signals, TDR-0090 D6's reading of liveness being amended to the coordinator's (D-1.8); and RFIND-41 bounds a reported verdict read to two constant-time byte digests that still yield the FNV-1a `sourceDigest` (D-2.2).",
    ]);
    expectWrappedTokens(REGISTER, read(REGISTER), [
      "review round 2 adds `C-10`, `D-1.9` and D-1.8's identity rule for the lock",
      "Revised at review round 2: a daemon start takes the daemon lock, ensures the service, binds its store to it and only then writes its first record, so the daemon's own records cross the service's socket and no process writes a root offline beside a live service of that root (C-10, D-1.9); the lock's liveness is one identity rule for every reader — a live pid and the recorded process start time — so a reused pid is a stale lock the next start replaces and `state service stop` never signals, TDR-0090 D6's reading of liveness being amended to the coordinator's (D-1.8); and a reported verdict read is two constant-time byte digests, bounded in time, that still yield the FNV-1a `sourceDigest` (D-2.2).",
      "Revised at review round 2 it adds `C-10` and `D-1.9` (the daemon's store bound to its ensured service before its first record), amends one more reading of D6 — its liveness, now the coordinator's identity rule (`D-1.8`) — and bounds `D-2.2`'s reported read.",
    ]);
  });
});
