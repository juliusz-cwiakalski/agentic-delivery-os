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
    expect(text).toContain("signals no service process");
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
      "The routed kind count stays 63",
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
      "routed kind count stays 63",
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
