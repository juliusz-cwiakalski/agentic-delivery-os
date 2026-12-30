/**
 * GH-487 PH-05 / AC-08, AC-15, AC-16 — the current-truth pages state the
 * delivered shard container, archive, selectable verify, restore and split
 * without over-claiming, and the retired one-shard boundary is gone.
 *
 * The assertions read the committed pages: the state-layer, resident-daemon,
 * event-taxonomy and non-functional pages and the `state` command reference
 * name the shard layout, the total 63-kind routing, the document-family rule,
 * the 16,777,216-byte seal and its manifest, the derived base, the selectable
 * `state verify`, the restore, the closeout/reopen behaviour and the one-time
 * split with its dual-run gate. No reconciled page keeps a sentence this
 * delivery falsifies.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const STATE_LAYER = "doc/spec/features/feature-state-layer.md";
const RESIDENT_DAEMON = "doc/spec/features/feature-resident-daemon.md";
const EVENT_TAXONOMY = "doc/spec/features/feature-event-taxonomy.md";
const NONFUNCTIONAL = "doc/spec/nonfunctional.md";
const STATE_REF = "doc/planning/oss-tooling/milestones/m6/commands/state.md";

const read = (relative: string): string => {
  const path = join(ROOT, relative);
  if (!existsSync(path)) throw new Error(`expected page is missing: ${relative}`);
  return readFileSync(path, "utf8");
};

const expectTokens = (page: string, text: string, tokens: readonly string[]): void => {
  for (const token of tokens) expect(text, `${page}: ${token}`).toContain(token);
};

/** Sentences this delivery falsifies and must leave no page. */
const FALSIFIED: readonly { readonly page: string; readonly pattern: RegExp }[] = [
  { page: STATE_LAYER, pattern: /serves one shard/i },
  { page: STATE_LAYER, pattern: /two writers must never exist on one root/i },
  { page: RESIDENT_DAEMON, pattern: /whole-store `readRecords\(\)`/i },
  { page: NONFUNCTIONAL, pattern: /two writers never coexist on one root/i },
  { page: NONFUNCTIONAL, pattern: /keeps the ledger byte-untouched/i },
  { page: NONFUNCTIONAL, pattern: /forever retention has no compaction/i },
  { page: STATE_REF, pattern: /two writers must never exist on one root/i },
];

describe("PH-05 the current truth states the delivered shard container and retention", () => {
  test("the state-layer page names the shard layout, the 63-kind routing and the document families", () => {
    expectTokens(STATE_LAYER, read(STATE_LAYER), [
      "<root>/changes/<canonicalRef>/",
      "repository group store",
      "65 delivered",
      "64 delivered kinds of the base routing vocabulary",
      "16 change-shard kinds",
      "47 group-store kinds",
      "provider.observation",
      "validity-aware",
      "300s",
      "900s",
      "reset_missing",
      "history-derived",
      "no production injection",
      "state.salvage",
      "document:phase-state.<REF>.json",
      "queue-graph.json",
      "provider-parks.json",
      "dispatch-authority.json",
      "canonical change ref",
      "gh-487",
      "GH-0487",
      "contiguous store-scoped sequence",
      "group commit",
    ]);
  });

  test("the state-layer page states the seal bound, the archive, the derived base, the selectable verify and the restore", () => {
    const text = read(STATE_LAYER);
    expectTokens(STATE_LAYER, text, [
      "16,777,216",
      "archive/<fromSeq>-<toSeq>.jsonl",
      "delivery.state.archive.v1",
      "derived base",
      "state verify",
      "--shard all",
      "--shard group",
      "--shard <canonicalRef>",
      "state restore --shard",
      "already-split",
      "split.default.json",
      "delivery.state.split.v1",
      "dual-run gate",
      "post-split",
    ]);
  });

  test("the state-layer page states the closeout seal, the reopen and the second closeout", () => {
    const text = read(STATE_LAYER);
    expectTokens(STATE_LAYER, text, [
      "terminal closeout",
      "all seven operation ids",
      "reopen",
      "second closeout",
      "closure state",
    ]);
  });

  test("the resident-daemon page states the per-shard service and the composed read", () => {
    expectTokens(RESIDENT_DAEMON, read(RESIDENT_DAEMON), [
      "repository group store",
      "change shard",
      "per shard",
      "isolated per-root engines",
      "with its own sequence, chain and fence",
      "composed `readRecords()`",
      "validity-aware",
      "300s",
      "900s",
      "reset_missing",
      "history-derived",
      "no production injection",
    ]);
  });

  test("the event-taxonomy page names the shard homes of the state kinds it observes", () => {
    expectTokens(EVENT_TAXONOMY, read(EVENT_TAXONOMY), [
      "65 delivered kinds",
      "64 delivered kinds of the base routing vocabulary",
      "repository group store",
      "phase.transition",
      "change shard",
      "phase-state.<REF>.json",
      "dispatch-authority.json",
      "validity-aware",
      "300s",
      "900s",
      "reset_missing",
      "history-derived",
      "no production injection",
    ]);
  });

  test("the non-functional page replaces the falsified writer, migration and retention sentences", () => {
    const text = read(NONFUNCTIONAL);
    expectTokens(NONFUNCTIONAL, text, [
      "no root is served by two writers while the host service is live",
      "each with its own fence",
      "one-time `state split`",
      "pre-split",
      "group-scoped records",
      "atomic replace",
      "16,777,216",
      "archive grows by design",
      "no deletion policy",
    ]);
  });

  test("the state command reference carries split, restore and the shard selector", () => {
    const text = read(STATE_REF);
    expectTokens(STATE_REF, text, [
      "state verify [--shard all|group|<canonicalRef>]",
      "state split [--rollback]",
      "state restore --shard <canonicalRef>",
      "split.default.json",
      "two writers must never share one shard",
    ]);
  });

  test("no reconciled page keeps a falsified sentence", () => {
    for (const { page, pattern } of FALSIFIED) {
      expect(read(page), `${page}: ${pattern}`).not.toMatch(pattern);
    }
  });
});
