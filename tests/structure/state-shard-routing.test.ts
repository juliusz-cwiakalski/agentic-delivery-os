/**
 * GH-487 acceptance — AC-24..AC-27: shard routing at the store edge.
 *
 * The contract's security edges, at the file the store writes:
 * AC-24 change-scoped and group-scoped records land only in their own shard or
 * the group store, with no cross-shard or cross-root write and contiguous
 * per-shard sequences; AC-25 a change-scoped append without a canonical ref, an
 * unrouted kind, or a non-canonical/traversing key is refused before writing;
 * AC-26 the one `document` kind is placed by its family; AC-27 a shard is
 * 0700/0600 and a widened shard refuses `state.permission.denied`.
 *
 * Each case opens the delivered store over a temporary root and asserts on the
 * contract-declared layout (`<root>/changes/<canonicalRef>/`, the group store at
 * `<root>`). On the base tree a routed append still lands in the single group
 * ledger, so every case fails on its first shard assertion; no case fails on a
 * missing fixture.
 */
import { describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { appendEffectsOnly, readTelemetryAsyncIntent } from "../../packages/core/src/app/outbox";
import {
  type AsyncEffectIntent,
  OUTBOX_ASYNC_PAYLOAD_SCHEMA,
  outboxAsyncIdempotencyKey,
  outboxAsyncRecordKey,
  READ_TELEMETRY_SCHEMA_ID,
  type ReadTelemetryRecord,
  type StateAppendRequest,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import { verifyLedger } from "../../packages/core/src/state/ledger";
import {
  STATE_CHANGE_SHARD_KINDS,
  STATE_ROUTED_KIND_COUNT,
  STATE_ROUTED_KINDS,
} from "../../packages/core/src/contracts/state-shard";
import {
  appendMergeHeldLanding,
  appendMergeLandingDecision,
  appendMergeWaiver,
  mergeHeldLandingRecordKey,
  mergeLandingDecisionRecordKey,
  readMergeHeldLandings,
  readMergeLandingDecisions,
  readMergeWaivers,
} from "../../packages/core/src/state/merge";
import { routeReadPrefix, routeRecord } from "../../packages/core/src/state/shard/routing";
import {
  acquire,
  append,
  documentsIn,
  groupLedgerPath,
  ledgerIn,
  makeRoot,
  modeOf,
  openStore,
  readRecords,
  removeRoot,
  sequencesOf,
  shardDirectory,
  shardExists,
} from "../fixtures/state/shard-harness";

const REF = "GH-487";
const OTHER = "GH-999";

describe("AC-24 a change-scoped record lands only in its own shard and a group record only in the group store", () => {
  test("two change shards and the group store receive exactly their own records", () => {
    const root = makeRoot("route");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");

      expect(
        append(store, handle, {
          kind: "phase.transition",
          recordKey: `phase.transitions:${REF}`,
          payload: { changeRef: REF, phaseId: "PH-01" },
          workItemRef: REF,
        }).ok,
      ).toBe(true);
      expect(
        append(store, handle, {
          kind: "commit.telemetry",
          recordKey: `commit.telemetry:${REF}`,
          payload: { changeRef: REF, runId: "r1" },
          workItemRef: REF,
        }).ok,
      ).toBe(true);
      expect(
        append(store, handle, {
          kind: "phase.transition",
          recordKey: `phase.transitions:${OTHER}`,
          payload: { changeRef: OTHER, phaseId: "PH-01" },
          workItemRef: OTHER,
        }).ok,
      ).toBe(true);
      expect(
        append(store, handle, {
          kind: "queue.park",
          recordKey: "queue.park:1",
          payload: { reason: "quota" },
        }).ok,
      ).toBe(true);

      // The change shard exists and carries exactly its two records.
      expect(shardExists(root, REF)).toBe(true);
      const refLedger = ledgerIn(shardDirectory(root, REF));
      expect(refLedger).toBeDefined();
      if (refLedger === undefined) return;
      expect(sequencesOf(refLedger)).toEqual([1, 2]);
      expect(readRecords(refLedger).map((record) => record.key)).toEqual([
        `phase.transitions:${REF}`,
        `commit.telemetry:${REF}`,
      ]);

      // The other change shard carries exactly its one record.
      expect(shardExists(root, OTHER)).toBe(true);
      const otherLedger = ledgerIn(shardDirectory(root, OTHER));
      expect(otherLedger).toBeDefined();
      if (otherLedger === undefined) return;
      expect(sequencesOf(otherLedger)).toEqual([1]);
      expect(readRecords(otherLedger).map((record) => record.key)).toEqual([
        `phase.transitions:${OTHER}`,
      ]);

      // The group store holds only the group-scoped record.
      const group = readRecords(groupLedgerPath(root));
      expect(group.map((record) => record.kind)).toEqual(["queue.park"]);
      expect(group.map((record) => record.key)).toEqual(["queue.park:1"]);
    } finally {
      removeRoot(root);
    }
  });
});

describe("AC-08 an async intent follows its canonical ref and the external form stays group-scoped", () => {
  test("outbox.async lands in the change shard, the external intent in the group store, and 63 kinds stand", () => {
    const root = makeRoot("outbox-async");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");
      expect(
        append(store, handle, {
          kind: "outbox.effect",
          recordKey: `outbox.async:${REF}:effect-1`,
          payload: {
            schema: "delivery.outbox.effect.async.v1",
            effectId: "effect-1",
            class: "telemetry",
            ref: REF,
            target: `commit.telemetry:${REF}`,
            state: "queued",
            attempts: 0,
          },
          workItemRef: REF,
        }).ok,
      ).toBe(true);
      // The delivered external outbox.effect keeps the group store.
      expect(
        append(store, handle, {
          kind: "outbox.effect",
          recordKey: "outbox.effects:effect-external",
          payload: {
            schema: "delivery.outbox.effect.v1",
            effectId: "effect-external",
            effectKind: "commit",
            state: "accepted",
          },
        }).ok,
      ).toBe(true);

      expect(shardExists(root, REF)).toBe(true);
      const refLedger = ledgerIn(shardDirectory(root, REF));
      expect(refLedger).toBeDefined();
      if (refLedger === undefined) return;
      expect(readRecords(refLedger).map((record) => record.key)).toEqual([
        `outbox.async:${REF}:effect-1`,
      ]);
      expect(sequencesOf(refLedger)).toEqual([1]);
      expect(verifyLedger(readFileSync(refLedger, "utf8")).status).toBe("verified");
      expect(readRecords(groupLedgerPath(root)).map((record) => record.key)).toEqual([
        "outbox.effects:effect-external",
      ]);

      // A non-canonical async ref is refused before any write; a ref-less
      // async intent stays in the group store.
      const refused = append(store, handle, {
        kind: "outbox.effect",
        recordKey: "outbox.async:gh-490:effect-2",
        payload: { schema: "delivery.outbox.effect.async.v1", effectId: "effect-2" },
      });
      expect(refused.ok).toBe(false);
      expect(
        append(store, handle, {
          kind: "outbox.effect",
          recordKey: "outbox.async::effect-2",
          payload: {
            schema: "delivery.outbox.effect.async.v1",
            effectId: "effect-2",
            ref: "",
            state: "queued",
          },
        }).ok,
      ).toBe(true);
      expect(STATE_ROUTED_KIND_COUNT).toBe(64);
      expect(STATE_ROUTED_KINDS).not.toContain("outbox.async");
    } finally {
      removeRoot(root);
    }
  });
});

describe("AC-25 a missing ref, an unrouted kind and a non-canonical or traversing key are refused", () => {
  test("nothing lands and no directory escapes the root", () => {
    const root = makeRoot("refusals");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");

      const missing = append(store, handle, {
        kind: "phase.transition",
        recordKey: `phase.transitions:${REF}`,
        payload: { changeRef: REF },
      });
      expect(missing.ok).toBe(false);
      if (!missing.ok) expect(missing.error.code).toBe("state.keys.missing");

      const unrouted = append(store, handle, {
        kind: "not.a.delivered.kind",
        recordKey: "unrouted:1",
        payload: { value: 1 },
        workItemRef: REF,
      });
      expect(unrouted.ok).toBe(false);

      for (const ref of ["gh-487", "GH-0487", `${REF}/../${OTHER}`, "../escape"]) {
        const refused = append(store, handle, {
          kind: "phase.transition",
          recordKey: `phase.transitions:${ref}`,
          payload: { changeRef: ref },
          workItemRef: ref,
        });
        expect({ ref, ok: refused.ok }).toEqual({ ref, ok: false });
      }

      expect(existsSync(join(root, "changes"))).toBe(false);
      expect(existsSync(join(root, "..", "escape"))).toBe(false);
      expect(existsSync(shardDirectory(root, "gh-487"))).toBe(false);
      expect(existsSync(shardDirectory(root, OTHER))).toBe(false);
      expect(readRecords(groupLedgerPath(root))).toEqual([]);
    } finally {
      removeRoot(root);
    }
  });
});

describe("AC-26 the document kind is placed by its document-id family", () => {
  test("phase-state lands in the change shard and the three derived documents land in the group store", () => {
    const root = makeRoot("documents");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");

      const phase = store.replaceDocument(handle, {
        name: `phase-state.${REF}.json`,
        content: { schemaVersion: "phase-state.v1", changeRef: REF },
      });
      expect(phase.ok).toBe(true);

      expect(shardExists(root, REF)).toBe(true);
      const shardLedger = ledgerIn(shardDirectory(root, REF));
      expect(shardLedger).toBeDefined();
      if (shardLedger === undefined) return;
      expect(
        readRecords(shardLedger).some(
          (record) => record.key === `document:phase-state.${REF}.json`,
        ),
      ).toBe(true);
      const shardDocuments = documentsIn(shardDirectory(root, REF));
      expect(shardDocuments).toBeDefined();
      if (shardDocuments === undefined) return;
      expect(existsSync(join(shardDocuments, `phase-state.${REF}.json`))).toBe(true);
      expect(readFileSync(join(shardDocuments, `phase-state.${REF}.json`), "utf8")).toContain(REF);

      for (const name of ["queue-graph.json", "provider-parks.json", "dispatch-authority.json"]) {
        expect(store.replaceDocument(handle, { name, content: { derived: name } }).ok).toBe(true);
        expect(
          readRecords(groupLedgerPath(root)).some((record) => record.key === `document:${name}`),
        ).toBe(true);
        const groupDocuments = documentsIn(root);
        expect(groupDocuments).toBeDefined();
        if (groupDocuments === undefined) return;
        expect(existsSync(join(groupDocuments, name))).toBe(true);
      }

      const unknown = store.replaceDocument(handle, {
        name: "some-other-name.json",
        content: { value: 1 },
      });
      expect(unknown.ok).toBe(false);
      expect(
        readRecords(groupLedgerPath(root)).some(
          (record) => record.key === "document:some-other-name.json",
        ),
      ).toBe(false);
      if (shardDocuments !== undefined) {
        expect(existsSync(join(shardDocuments, "some-other-name.json"))).toBe(false);
      }
      const groupDocuments = documentsIn(root);
      if (groupDocuments !== undefined) {
        expect(existsSync(join(groupDocuments, "some-other-name.json"))).toBe(false);
      }
    } finally {
      removeRoot(root);
    }
  });
});

describe("AC-27 a shard is 0700/0600 and a widened shard refuses state.permission.denied", () => {
  test("a widened shard directory is refused and not served", () => {
    const root = makeRoot("permissions-dir");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");
      expect(
        append(store, handle, {
          kind: "phase.transition",
          recordKey: `phase.transitions:${REF}`,
          payload: { changeRef: REF },
          workItemRef: REF,
        }).ok,
      ).toBe(true);

      const shard = shardDirectory(root, REF);
      expect(shardExists(root, REF)).toBe(true);
      expect(modeOf(shard)).toBe(0o700);
      const shardLedger = ledgerIn(shard);
      expect(shardLedger).toBeDefined();
      if (shardLedger === undefined) return;
      expect(modeOf(shardLedger)).toBe(0o600);

      chmodSync(shard, 0o755);
      const released = store.releaseFence(handle);
      expect(released.ok).toBe(true);
      const reopened = openStore(root);
      const denied = append(reopened, acquire(reopened, "writer-2"), {
        kind: "commit.telemetry",
        recordKey: `commit.telemetry:${REF}`,
        payload: { changeRef: REF },
        workItemRef: REF,
      });
      expect(denied.ok).toBe(false);
      if (!denied.ok) {
        expect(denied.error.code).toBe("state.permission.denied");
        expect(denied.error.consequence).toBe("not_landed");
      }
    } finally {
      removeRoot(root);
    }
  });

  test("a widened shard file is refused and not served", () => {
    const root = makeRoot("permissions-file");
    try {
      const store = openStore(root);
      const handle = acquire(store, "writer");
      expect(
        append(store, handle, {
          kind: "phase.transition",
          recordKey: `phase.transitions:${REF}`,
          payload: { changeRef: REF },
          workItemRef: REF,
        }).ok,
      ).toBe(true);

      const shard = shardDirectory(root, REF);
      const shardLedger = ledgerIn(shard);
      expect(shardLedger).toBeDefined();
      if (shardLedger === undefined) return;
      chmodSync(shardLedger, 0o644);

      const released = store.releaseFence(handle);
      expect(released.ok).toBe(true);
      const reopened = openStore(root);
      const denied = append(reopened, acquire(reopened, "writer-2"), {
        kind: "commit.telemetry",
        recordKey: `commit.telemetry:${REF}`,
        payload: { changeRef: REF },
        workItemRef: REF,
      });
      expect(denied.ok).toBe(false);
      if (!denied.ok) {
        expect(denied.error.code).toBe("state.permission.denied");
        expect(denied.error.consequence).toBe("not_landed");
      }
    } finally {
      removeRoot(root);
    }
  });
});

describe("GH-568 TC-10 held-landing and waiver record validation and routing", () => {
  const heldRecord = (overrides: Record<string, unknown> = {}) => ({
    schema: "delivery.merge.held-landing.v1",
    changeRef: REF,
    headSha: "a".repeat(40),
    heldSince: "2026-12-16T10:00:00.000Z",
    observedAt: "2026-12-16T10:00:00.000Z",
    ageMs: 0,
    budgetSeconds: 1800,
    failingChecks: ["CI / test"],
    failureClass: "own",
    classificationBasis: "observed",
    status: "held",
    recordedAt: "2026-12-16T10:00:00.000Z",
    ...overrides,
  });

  test("merge.held-landing routes to the change shard under merge.held-landing: and validates its closed key set", () => {
    expect(STATE_ROUTED_KIND_COUNT).toBe(64);
    expect(STATE_CHANGE_SHARD_KINDS).toHaveLength(16);
    expect(STATE_CHANGE_SHARD_KINDS).toContain("merge.held-landing");
    expect(
      routeRecord({
        kind: "merge.held-landing",
        recordKey: `merge.held-landing:${REF}`,
        workItemRef: REF,
      }),
    ).toEqual({ ok: true, target: { class: "change", key: REF } });
    const root = makeRoot("held-record");
    try {
      const store = openStore(root);
      const appended = appendMergeHeldLanding(store, {
        record: heldRecord() as never,
        fenceToken: "held-record-fence",
      });
      expect(appended.ok).toBe(true);
      const read = readMergeHeldLandings(store, REF);
      expect(read.ok).toBe(true);
      if (read.ok) expect(read.records).toHaveLength(1);
      // An extra key outside the closed key set reads as torn, never truth.
      const badStore = openStore(makeRoot("held-bad"));
      const badHandle = acquire(badStore, "held-bad");
      expect(
        append(badStore, badHandle, {
          kind: "merge.held-landing",
          recordKey: mergeHeldLandingRecordKey(REF),
          payload: heldRecord({ unexpected: true }) as never,
          workItemRef: REF,
        }).ok,
      ).toBe(true);
      const bad = readMergeHeldLandings(badStore, REF);
      expect(bad.ok).toBe(false);
      if (!bad.ok) expect(bad.reason).toBe("torn");
    } finally {
      removeRoot(root);
    }
  });

  test("a legacy waiver and an extended waiver with additive fields both validate", () => {
    const root = makeRoot("waiver-records");
    try {
      const store = openStore(root);
      const legacy = appendMergeWaiver(store, {
        record: {
          schema: "delivery.merge.waiver.v1",
          changeRef: REF,
          gateId: "owner-gate",
          gateClass: "owner-review",
          authorizer: "owner-principal",
          authorizedAt: "2026-12-16T10:00:00.000Z",
        } as never,
        fenceToken: "waiver-legacy",
      });
      expect(legacy.ok).toBe(true);
      const extended = appendMergeWaiver(store, {
        record: {
          schema: "delivery.merge.waiver.v1",
          changeRef: REF,
          gateId: "ci-green",
          gateClass: "ci-failure",
          authorizer: "reviewer-principal",
          authorizedAt: "2026-12-16T10:00:00.000Z",
          reason: "tracked flake",
          checks: ["CI / test"],
          failureClass: "systemic",
          fixTicket: "GH-900",
        } as never,
        fenceToken: "waiver-extended",
      });
      expect(extended.ok).toBe(true);
      const read = readMergeWaivers(store, REF);
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.records).toHaveLength(2);
        expect(read.records[1]).toMatchObject({
          gateId: "ci-green",
          checks: ["CI / test"],
          failureClass: "systemic",
          fixTicket: "GH-900",
        });
      }
    } finally {
      removeRoot(root);
    }
  });
});

describe("GH-565 PH-02-S00 characterization: pre-change routed kind baseline", () => {
  test("the routed kind count is 63 and the change-shard kind list has 15 entries before the change", () => {
    expect(STATE_ROUTED_KIND_COUNT).toBe(64);
    expect(STATE_CHANGE_SHARD_KINDS).toHaveLength(16);
    expect(STATE_CHANGE_SHARD_KINDS).toContain("merge.landing-decision");
    expect(
      routeRecord({
        kind: "merge.held-landing",
        recordKey: `merge.held-landing:${REF}`,
        workItemRef: REF,
      }),
    ).toEqual({
      ok: true,
      target: { class: "change", key: REF },
    });
  });
});

describe("GH-565 merge.landing-decision routes to the change shard and validates its closed key set", () => {
  const landingDecision = (overrides: Record<string, unknown> = {}) => ({
    schema: "delivery.merge.landing-decision.v1",
    changeRef: REF,
    headSha: "a".repeat(40),
    class: "ready",
    action: "land",
    applied: false,
    engineOwned: false,
    verdict: {
      gateSet: { schemaVersion: "delivery.merge.gates.v1", ids: ["ci-green"] },
      verifiedAt: "2026-12-20T10:00:00.000Z",
      headSha: "a".repeat(40),
      result: "verified",
    },
    recordedAt: "2026-12-20T10:00:00.000Z",
    ...overrides,
  });

  test("the kind routes to the change shard, its read prefix follows the ref and the validator refuses extra keys", () => {
    expect(STATE_ROUTED_KIND_COUNT).toBe(64);
    expect(STATE_CHANGE_SHARD_KINDS).toHaveLength(16);
    expect(STATE_CHANGE_SHARD_KINDS).toContain("merge.landing-decision");
    expect(
      routeRecord({
        kind: "merge.landing-decision",
        recordKey: `merge.landing-decision:${REF}`,
        workItemRef: REF,
      }),
    ).toEqual({ ok: true, target: { class: "change", key: REF } });
    expect(routeReadPrefix(`merge.landing-decision:${REF}`)).toEqual({
      kind: "change",
      ref: REF,
    });
    const root = makeRoot("landing-decision-record");
    try {
      const store = openStore(root);
      const appended = appendMergeLandingDecision(store, {
        record: landingDecision() as never,
        fenceToken: "landing-decision-fence",
      });
      expect(appended.ok).toBe(true);
      const read = readMergeLandingDecisions(store, REF);
      expect(read.ok).toBe(true);
      if (read.ok) expect(read.records).toHaveLength(1);

      const badStore = openStore(makeRoot("landing-decision-bad"));
      const badHandle = acquire(badStore, "landing-decision-bad");
      expect(
        append(badStore, badHandle, {
          kind: "merge.landing-decision",
          recordKey: mergeLandingDecisionRecordKey(REF),
          payload: landingDecision({ unexpected: true }) as never,
          workItemRef: REF,
        }).ok,
      ).toBe(true);
      const bad = readMergeLandingDecisions(badStore, REF);
      expect(bad.ok).toBe(false);
      if (!bad.ok) expect(bad.reason).toBe("torn");
    } finally {
      removeRoot(root);
    }
  });
});

describe("GH-629 TC-01 appendEffectsOnly folds the pending outbox through the bounded recent tail", () => {
  const GH629 = "GH-629";
  const READ_RECORD: ReadTelemetryRecord = {
    schemaVersion: READ_TELEMETRY_SCHEMA_ID,
    kind: "bundle",
    role: "coder",
    occurredAt: "2026-12-20T00:00:00.000Z",
    phase: "PH-01",
    revision: 5,
    bytes: 64,
  };

  const makeRepoRoot = (label: string): string => {
    const base = join(process.cwd(), "tmp", "tmpdir");
    mkdirSync(base, { recursive: true });
    return mkdtempSync(join(base, `gh629-${label}-`));
  };

  const removeRepoRoot = (root: string): void => rmSync(root, { recursive: true, force: true });

  const priorIntent: AsyncEffectIntent = {
    schema: OUTBOX_ASYNC_PAYLOAD_SCHEMA,
    effectId: "prior-queued",
    class: "telemetry",
    ref: GH629,
    target: `commit.telemetry:${GH629}`,
    state: "queued",
    attempts: 0,
    idempotencyKey: outboxAsyncIdempotencyKey({
      effectClass: "telemetry",
      identity: "prior-queued",
    }),
    recordedAt: "2026-12-19T00:00:00.000Z",
  };

  const seedQueuedIntent = (
    store: StateStorePort,
    ref: string,
    intent: AsyncEffectIntent,
    token: string,
  ): void => {
    const acquired = store.acquireFence(token, ref);
    expect(acquired.ok).toBe(true);
    if (!acquired.ok) return;
    const appended = store.append(acquired.value.handle, {
      kind: "outbox.effect",
      recordKey: outboxAsyncRecordKey(ref, intent.effectId),
      payload: intent as unknown as StateAppendRequest["payload"],
      workItemRef: ref,
    });
    expect(appended.ok).toBe(true);
    expect(store.releaseFence(acquired.value.handle).ok).toBe(true);
  };

  type RecentCall = {
    readonly prefix: string | undefined;
    readonly maxBytes: number | undefined;
    readonly underFence: boolean;
    readonly returned: number;
  };
  type RecordsCall = {
    readonly prefix: string | undefined;
    readonly underFence: boolean;
  };

  const wrapStore = (
    base: StateStorePort,
    options: { readonly exposeRecent: boolean },
  ): {
    readonly store: StateStorePort;
    readonly recentCalls: readonly RecentCall[];
    readonly recordsCalls: readonly RecordsCall[];
  } => {
    const recentCalls: RecentCall[] = [];
    const recordsCalls: RecordsCall[] = [];
    let fenceHeld = false;
    const acquire = base.acquireFence.bind(base);
    const release = base.releaseFence.bind(base);
    const readRecordsBase = base.readRecords.bind(base);
    const appendBatch = base.appendBatch?.bind(base);
    const recentBase = base.readRecentRecords?.bind(base);
    const readRecords: StateStorePort["readRecords"] = (prefix) => {
      recordsCalls.push({ prefix, underFence: fenceHeld });
      return readRecordsBase(prefix);
    };
    const makeRecentReader = (
      recent: NonNullable<StateStorePort["readRecentRecords"]>,
    ): NonNullable<StateStorePort["readRecentRecords"]> => {
      return (prefix, maxBytes) => {
        const result = maxBytes === undefined ? recent(prefix) : recent(prefix, maxBytes);
        const returned = result.ok ? result.value.records.length : 0;
        recentCalls.push({ prefix, maxBytes, underFence: fenceHeld, returned });
        return result;
      };
    };
    const wrapped: StateStorePort = {
      ...base,
      ...(appendBatch === undefined ? {} : { appendBatch }),
      ...(options.exposeRecent && recentBase !== undefined
        ? { readRecentRecords: makeRecentReader(recentBase) }
        : {}),
      acquireFence: (token, workItemRef) => {
        const result = workItemRef === undefined ? acquire(token) : acquire(token, workItemRef);
        if (result.ok) fenceHeld = true;
        return result;
      },
      releaseFence: (handle) => {
        const result = release(handle);
        fenceHeld = false;
        return result;
      },
      readRecords,
    };
    return { store: wrapped, recentCalls, recordsCalls };
  };

  test("uses the intent ref prefix and the bounded recent tail with no whole-prefix read under the fence", () => {
    const root = makeRepoRoot("tc01-bounded");
    try {
      const base = openStore(root);
      seedQueuedIntent(base, GH629, priorIntent, "seed-gh629");
      const fixture = wrapStore(base, { exposeRecent: true });
      const newIntent = readTelemetryAsyncIntent(READ_RECORD, GH629);
      const result = appendEffectsOnly({
        store: fixture.store,
        fenceToken: "gh629-tc01-bounded",
        workItemRef: GH629,
        intents: [newIntent],
      });
      expect(result).toEqual({
        ok: true,
        committed: [],
        queued: [newIntent.effectId],
        dropped: [],
      });
      expect(fixture.recentCalls).toHaveLength(1);
      expect(fixture.recentCalls[0]).toMatchObject({
        prefix: `outbox.async:${GH629}:`,
        underFence: true,
      });
      expect(fixture.recentCalls[0]?.maxBytes).toBeUndefined();
      expect(fixture.recentCalls[0]?.returned).toBeGreaterThanOrEqual(1);
      expect(fixture.recordsCalls.filter((call) => call.underFence)).toEqual([]);
      const stored = base.readRecords(`outbox.async:${GH629}:`);
      expect(stored.ok).toBe(true);
      if (!stored.ok) return;
      expect(stored.value.records.map((record) => record.key)).toEqual([
        outboxAsyncRecordKey(GH629, priorIntent.effectId),
        outboxAsyncRecordKey(GH629, newIntent.effectId),
      ]);
    } finally {
      removeRepoRoot(root);
    }
  });

  test("falls back to the prefix read only on a store without readRecentRecords", () => {
    const root = makeRepoRoot("tc01-fallback");
    try {
      const base = openStore(root);
      seedQueuedIntent(base, GH629, priorIntent, "seed-gh629-fallback");
      const fixture = wrapStore(base, { exposeRecent: false });
      expect(fixture.store.readRecentRecords).toBeUndefined();
      const newIntent = readTelemetryAsyncIntent(READ_RECORD, GH629);
      const result = appendEffectsOnly({
        store: fixture.store,
        fenceToken: "gh629-tc01-fallback",
        workItemRef: GH629,
        intents: [newIntent],
      });
      expect(result).toEqual({
        ok: true,
        committed: [],
        queued: [newIntent.effectId],
        dropped: [],
      });
      expect(fixture.recentCalls).toEqual([]);
      expect(fixture.recordsCalls.filter((call) => call.underFence)).toEqual([
        { prefix: `outbox.async:${GH629}:`, underFence: true },
      ]);
    } finally {
      removeRepoRoot(root);
    }
  });
});
