/**
 * GH-487 PH-05 / AC-16 — the out-of-scope behaviours and the repository
 * boundary are untouched.
 *
 * The delivery routes the delivered 62 kinds and nothing else: #472's admission
 * by declared paths and #480/#482/#497 are named as out of scope in the
 * contract, the async outbox is deferred to #490 which delivers it under the
 * delivered `outbox.effect` kind and a distinct key prefix, the record-kind set
 * and schema version are unchanged, and the reconciled pages and the release
 * changeset carry no private-part content.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  OUTBOX_ASYNC_CLASSES,
  STATE_CHANGE_SHARD_KINDS,
  STATE_GROUP_DOCUMENTS,
  STATE_GROUP_SHARD_KINDS,
  STATE_ROUTED_KIND_COUNT,
  STATE_ROUTED_KINDS,
  STATE_SCHEMA_VERSION,
  STATE_SHARD_LIVE_BOUND_BYTES,
  STATE_SHARD_LOCAL_KINDS,
} from "../../packages/core/src/contracts/index";
import { routeRecord } from "../../packages/core/src/state/shard/routing";

const ROOT = process.cwd();
const CONTRACT =
  "doc/changes/2026-12/2026-12-12--GH-487--state-scope-sharding-and-retention/chg-GH-487-contract.yaml";
const CHANGESET = ".changeset/gh-487-state-sharding-minor.md";
const RECONCILED_PAGES = [
  "doc/spec/features/feature-state-layer.md",
  "doc/spec/features/feature-resident-daemon.md",
  "doc/spec/features/feature-event-taxonomy.md",
  "doc/spec/nonfunctional.md",
  "doc/planning/oss-tooling/milestones/m6/commands/state.md",
] as const;

const read = (relative: string): string => {
  if (!existsSync(join(ROOT, relative))) throw new Error(`expected file is missing: ${relative}`);
  return readFileSync(join(ROOT, relative), "utf8");
};

describe("PH-05 the out-of-scope behaviours are untouched", () => {
  test("the contract defers #490's async outbox and names #472, #480, #482 and #497 out of scope", () => {
    const contract = read(CONTRACT);
    expect(contract).toContain("Out of scope and not absorbed");
    for (const issue of ["#490", "#472", "#480", "#482", "#497"]) {
      expect(contract, issue).toContain(issue);
    }
    expect(contract).toContain(
      "no new record kind, no schema-version bump, no new dependency and no new package",
    );
  });

  test("the delivered record-kind set is still exactly 62 and the schema version is unchanged", () => {
    expect(STATE_ROUTED_KIND_COUNT).toBe(62);
    expect(STATE_ROUTED_KINDS).toHaveLength(62);
    expect(STATE_CHANGE_SHARD_KINDS).toHaveLength(14);
    expect(STATE_GROUP_SHARD_KINDS).toHaveLength(46);
    expect(STATE_SHARD_LOCAL_KINDS).toEqual(["state.salvage"]);
    expect(STATE_GROUP_DOCUMENTS).toEqual([
      "queue-graph.json",
      "provider-parks.json",
      "dispatch-authority.json",
    ]);
    expect(STATE_SCHEMA_VERSION).toBe("delivery.state.v1");
    expect(STATE_SHARD_LIVE_BOUND_BYTES).toBe(16_777_216);
  });

  test("the delivered families keep their group-store home and no async kind appears", () => {
    for (const kind of ["outbox.effect", "command.receipt", "dispatch.attempt", "queue.lease"]) {
      const routed = routeRecord({ kind: kind, recordKey: `outbox.effects:${kind}` });
      expect({ kind, routed }).toEqual({
        kind,
        routed: { ok: true, target: { class: "group", key: "group" } },
      });
    }
    for (const forbidden of [
      "outbox.effect.async",
      "admission.declared-path",
      "admission.path",
    ]) {
      expect(STATE_ROUTED_KINDS as readonly string[]).not.toContain(forbidden);
    }
    // The async intent is the delivered kind under its own key prefix, so the
    // routed kind count is unchanged while the intent follows its change ref.
    expect(STATE_ROUTED_KIND_COUNT).toBe(62);
    expect(STATE_ROUTED_KINDS).toContain("outbox.effect");
    const asyncIntent = routeRecord({
      kind: "outbox.effect",
      recordKey: "outbox.async:GH-490:effect-1",
      workItemRef: "GH-490",
    });
    expect(asyncIntent).toEqual({
      ok: true,
      target: { class: "change", key: "GH-490" },
    });
  });

  test("the #488 classification keeps every gating kind sync and names only the five async classes", () => {
    const asyncClasses = OUTBOX_ASYNC_CLASSES;
    expect(asyncClasses).toEqual([
      "telemetry",
      "spend-row",
      "read-telemetry",
      "doc-evidence",
      "notification",
    ]);
    const gatingKinds = [
      "phase.transition",
      "queue.entry",
      "queue.dependency",
      "queue.lease",
      "queue.park",
      "merge.gate-verification",
      "merge.waiver",
      "merge.transaction",
      "closeout.operation",
      "audit.reservation",
      "audit.invocation",
    ] as const;
    for (const kind of gatingKinds) {
      expect(asyncClasses as readonly string[]).not.toContain(kind);
      expect(STATE_ROUTED_KINDS).toContain(kind);
    }
  });

  test("a change-scoped write still refuses without a canonical ref and an unrouted kind refuses", () => {
    const missing = routeRecord({ kind: "phase.transition" });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.refusal.code).toBe("state.keys.missing");

    const unrouted = routeRecord({ kind: "not.a.delivered.kind", workItemRef: "GH-487" });
    expect(unrouted.ok).toBe(false);
    if (!unrouted.ok) expect(unrouted.refusal.code).toBe("state.store.unknown");
  });
});

describe("PH-05 the repository boundary is untouched", () => {
  test("the reconciled pages and the changeset carry no private-part content", () => {
    const privateTerms = [
      /\bSaaS\b/i,
      /\bcloud\b/i,
      /\bcommercial\b/i,
      /\bpricing\b/i,
      /private part/i,
    ];
    for (const page of [...RECONCILED_PAGES, CHANGESET]) {
      const text = read(page);
      for (const term of privateTerms) {
        expect(text, `${page}: ${term}`).not.toMatch(term);
      }
    }
  });

  test("the release changeset touches only the five fixed-group packages", () => {
    const changeset = read(CHANGESET);
    const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(changeset)?.[1] ?? "";
    const packages = [...front.matchAll(/^"([^"]+)": minor$/gm)].map((match) => match[1]);
    expect(packages.sort()).toEqual(
      [
        "@delivery-os/adapters",
        "@delivery-os/cli",
        "@delivery-os/core",
        "@delivery-os/mcp",
        "@delivery-os/opencode",
      ].sort(),
    );
    expect(changeset).not.toContain("@delivery-os/testkit");
  });
});
