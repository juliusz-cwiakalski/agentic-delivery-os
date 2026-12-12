/**
 * PH-05 / AC-06, AC-08, AC-11 (GH-489) — the current-truth pages state the
 * resident state service honestly.
 *
 * The assertions read the committed pages: the resident service, the
 * `state.protocol.v1` wire, the delivered six-field WAL, the rebuildable
 * snapshot, group commit, the offline fallback with its one warning line, the
 * two refusal identities and the named telemetry are all present, and no page
 * claims that every read verifies the whole ledger.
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
