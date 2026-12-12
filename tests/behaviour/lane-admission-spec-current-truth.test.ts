/**
 * TC-07 / PROOF-07 — the current truth states the delivered lane admission,
 * recoverable fence, per-ref sync budget and failed-dispatch cleanup, and
 * withdraws the old claims (GH-472 AC-07).
 *
 * The assertions read the committed pages: the four specification pages and
 * the state, queue and dispatch command reference pages. Token checks prove
 * presence and absence only; sentence truth is a review attestation.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const STATE_LAYER = "doc/spec/features/feature-state-layer.md";
const DISPATCH_ENGINE = "doc/spec/features/feature-dispatch-engine.md";
const QUEUE_READY = "doc/spec/features/feature-queue-ready.md";
const CONFIG_LAYER = "doc/spec/features/feature-config-layer.md";
const STATE_REF = "doc/planning/oss-tooling/milestones/m6/commands/state.md";
const QUEUE_REF = "doc/planning/oss-tooling/milestones/m1/commands/queue.md";
const DISPATCH_REF = "doc/planning/oss-tooling/milestones/m1/commands/dispatch.md";

const PAGES: readonly string[] = [
  STATE_LAYER,
  DISPATCH_ENGINE,
  QUEUE_READY,
  CONFIG_LAYER,
  STATE_REF,
  QUEUE_REF,
  DISPATCH_REF,
];

const read = (relative: string): string => {
  const path = join(ROOT, relative);
  if (!existsSync(path)) throw new Error(`expected page is missing: ${relative}`);
  return readFileSync(path, "utf8");
};

/** Collapse whitespace so a prose token never fails on a line wrap. */
const flat = (text: string): string => text.replace(/\s+/g, " ");

/** Resolve one `- **Label:**` bullet span, failing loudly when missing. */
const bullet = (text: string, label: string): string => {
  const start = text.indexOf(label);
  if (start < 0) throw new Error(`expected marker is missing: ${label}`);
  const rest = text.slice(start);
  const end = rest.indexOf("\n- **");
  return end < 0 ? rest : rest.slice(0, end);
};

/** Normalized containment: the token must appear with any line wrapping. */
const expectTokens = (span: string, tokens: readonly string[]): void => {
  const normalized = flat(span);
  for (const token of tokens) {
    expect(normalized, token).toContain(flat(token));
  }
};

/** Over-claims this change rules out: a consumed sync is never another ref's. */
const SYNC_OVERCLAIMS: readonly RegExp[] = [
  /consumed sync (?:iteration )?refuses another/i,
  /any live (?:lane|ref)(?:'s)? consumed sync/i,
  /another (?:live )?ref's consumed sync/i,
  /a live lane's consumed sync refuses/i,
];

/** Over-claims this change rules out: the numeric cap alone never serializes. */
const CAP_OVERCLAIMS: readonly RegExp[] = [
  /(?:numeric |lane )?cap alone serializes/i,
  /(?:numeric |lane )?cap (?:is the only|only) serializ/i,
  /only the (?:numeric |lane )?cap (?:serializes|admits)/i,
  /\bcap\b[^.]{0,20}(?<!never )serializes (?:the )?disjoint lanes/i,
];

describe("TC-07 the current truth states the delivered lane behavior", () => {
  test("the state-layer page states the acquire-time guarded stale recovery and the fence verbs", () => {
    const text = read(STATE_LAYER);
    const recovery = bullet(text, "**Staleness and recovery:**");
    expectTokens(recovery, [
      "acquire-time recovery",
      "re-reads the lock state immediately before removal",
      "still held and still stale",
      "exactly once",
      "staleness must be recorded",
      "empty or half-written fence is not removed",
      "staleFenceMs",
      "30 s by default",
      "younger than that window is never removed",
      "one recovery and one acquire attempt",
      "--no-wait",
      "fence-recovery.<workspace>.lock",
    ]);
    const operator = bullet(text, "**Operator fence surface:**");
    expectTokens(operator, [
      "state fence status",
      "state fence recover",
      "state.lock.busy",
      "byte-identical",
      "fenceStatus",
      "recoverFence",
    ]);
  });

  test("the dispatch-engine page states declared-path overlap admission and the fail-closed rule", () => {
    const text = read(DISPATCH_ENGINE);
    expectTokens(text, [
      "declared-path overlap",
      "before the fence",
      "live lane's declared scope",
      "disjoint",
      "independent of the numeric",
      "lane.max-concurrent-lanes",
      "queue.lease-conflict",
      "shared paths",
      "cannot be read",
      "fails closed",
      "prep lane",
      "repo-exclusive",
      "refuses every lane",
      "requesting ref's own",
      "queue.sync-budget-exhausted",
    ]);
  });

  test("the dispatch-engine page states the failed-dispatch worktree cleanup", () => {
    const text = read(DISPATCH_ENGINE);
    const cleanup = bullet(text, "**A failed run reclaims only what it created.**");
    expectTokens(cleanup, [
      "created",
      "error.provisioning { path, created }",
      "dirty-worktree-refusing",
      "reused",
      "retained and disclosed",
      "left untouched",
    ]);
  });

  test("the queue-ready page states the overlap admission, per-ref sync budget and fail-closed scope", () => {
    const text = read(QUEUE_READY);
    expectTokens(text, [
      "declared-path overlap",
      "pre-fence live-scope read",
      "fail-closed",
      "unreadable-scope",
      "numeric cap",
      "per-requesting-ref sync budget",
      "requesting ref's own consumed sync iteration",
      "never another live ref's",
      "queue.lease-conflict",
      "shared paths",
    ]);
  });

  test("the config-layer page treats lane.max-concurrent-lanes as a resource bound", () => {
    const text = read(CONFIG_LAYER);
    expectTokens(text, [
      "lane.max-concurrent-lanes",
      "resource bound for overlapping admission",
      "disjoint lane independent of this cap",
      "never serializes disjoint lanes",
      "repo-exclusive",
    ]);
  });

  test("the state reference page lists the two fence verbs", () => {
    const text = read(STATE_REF);
    expectTokens(text, [
      "state fence status",
      "state fence recover",
      "held",
      "stale",
      "state.lock.busy",
      "byte-identical",
      "empty or half-written",
      "30 s staleness window",
      "one recovery and one acquire",
    ]);
  });

  test("the queue reference page lists queue reconcile --leases", () => {
    const text = read(QUEUE_REF);
    expectTokens(text, [
      "queue reconcile --leases",
      "Orphan leases",
      "no queue entry",
      "queue.lease-conflict",
      "shared paths",
      "the requesting ref consumed its own sync iteration",
      "declared paths overlap",
    ]);
  });

  test("the dispatch reference page states the failed-dispatch worktree cleanup", () => {
    const text = read(DISPATCH_REF);
    expectTokens(text, [
      "error.provisioning { path, created }",
      "dirty-worktree-refusing git seam",
      "reused worktree is never removed",
      "retained and disclosed",
      "created",
    ]);
  });
});

describe("TC-07 the withdrawn claims are absent", () => {
  test("no page states that a live lane's consumed sync refuses another ref", () => {
    for (const page of PAGES) {
      const text = read(page);
      for (const pattern of SYNC_OVERCLAIMS) {
        expect(text, page).not.toMatch(pattern);
      }
    }
  });

  test("no page states that the numeric lane cap alone serializes disjoint lanes", () => {
    for (const page of PAGES) {
      const text = read(page);
      for (const pattern of CAP_OVERCLAIMS) {
        expect(text, page).not.toMatch(pattern);
      }
    }
  });
});
