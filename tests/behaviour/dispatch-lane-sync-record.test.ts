/**
 * GH-412 TC-SYNCFACT-001/004 — the `dispatch.lane-sync` record is bounded,
 * identifier-only, append-only and validated in both presence directions, and
 * the four record outcomes / five answers / two evidence references are the
 * declared vocabularies (the answer-only refusal folds nothing).
 */
import { describe, expect, test } from "bun:test";
import { laneSyncEvidenceRefsForAttempt } from "../../packages/core/src/app/dispatch";
import {
  appendDispatchLaneSync,
  isDispatchLaneRecord,
  isDispatchLaneSyncRecord,
  readDispatchLaneSyncs,
} from "../../packages/core/src/app/dispatch-ledger";
import {
  DISPATCH_LANE_SYNC_ANSWER_OUTCOMES,
  DISPATCH_LANE_SYNC_RECORD_OUTCOMES,
  dispatchLaneSyncCauseEvidenceRef,
  dispatchLaneSyncEvidenceRef,
} from "../../packages/core/src/contracts/index";
import {
  conflictedRecord,
  refusedFetchRecord,
  syncedRecord,
  unresolvedBaseRecord,
  upToDateRecord,
} from "../fixtures/dispatch/lane-sync-record";
import { makeAuditStore } from "../fixtures/state/harness";

describe("TC-SYNCFACT-001 the lane-sync record is validated in both directions", () => {
  test("the well-formed outcomes land and read back", () => {
    const fixture = makeAuditStore("gh412-sync-record");
    for (const [index, record] of [
      upToDateRecord(),
      syncedRecord(),
      conflictedRecord(),
      refusedFetchRecord(),
      unresolvedBaseRecord(),
    ].entries()) {
      const appended = appendDispatchLaneSync(fixture.store, `append-${String(index)}`, record);
      expect(appended.ok, record.outcome).toBe(true);
    }
    const read = readDispatchLaneSyncs(fixture.store);
    expect(read.ok).toBe(true);
    if (read.ok) expect(read.records).toHaveLength(5);
  });

  test("a failed record carrying baseHead is refused", () => {
    const record = {
      ...refusedFetchRecord("remote-unavailable"),
      baseHead: "1111111111111111111111111111111111111111",
    };
    expect(isDispatchLaneSyncRecord(record)).toBe(false);
  });

  test("the conflicted total is present exactly when conflicted (R66)", () => {
    expect(isDispatchLaneSyncRecord(conflictedRecord())).toBe(true);
    const { pathsTotal: _omitted, ...withoutTotal } = conflictedRecord();
    expect(isDispatchLaneSyncRecord(withoutTotal)).toBe(false);
    expect(isDispatchLaneSyncRecord({ ...conflictedRecord(), pathsTotal: 1 })).toBe(false);
    expect(isDispatchLaneSyncRecord({ ...upToDateRecord(), pathsTotal: 2 })).toBe(false);
  });

  test("a fifth record outcome is refused", () => {
    const record = { ...upToDateRecord(), outcome: "sync-budget-exhausted" };
    expect(isDispatchLaneSyncRecord(record)).toBe(false);
  });

  test("an absent headBefore is valid; an empty one is refused", () => {
    const { headBefore: _omitted, ...withoutHead } = upToDateRecord();
    expect(isDispatchLaneSyncRecord(withoutHead)).toBe(true);
    expect(isDispatchLaneSyncRecord({ ...upToDateRecord(), headBefore: "" })).toBe(false);
  });

  test("a payload over 1024 bytes is refused", () => {
    const record = conflictedRecord({
      paths: Array.from(
        { length: 40 },
        (_, index) => `a/very/long/conflicted/path-${String(index)}.ts`,
      ),
    });
    expect(isDispatchLaneSyncRecord(record)).toBe(false);
  });
});

describe("TC-SYNCFACT-004 the two vocabularies and the fold", () => {
  test("four record outcomes and five answers, in declared order", () => {
    expect([...DISPATCH_LANE_SYNC_RECORD_OUTCOMES]).toEqual([
      "up-to-date",
      "synced",
      "conflicted",
      "failed",
    ]);
    expect([...DISPATCH_LANE_SYNC_ANSWER_OUTCOMES]).toEqual([
      "up-to-date",
      "synced",
      "conflicted",
      "failed",
      "sync-budget-exhausted",
    ]);
  });

  test("the evidence builders are identifiers only", () => {
    expect(dispatchLaneSyncEvidenceRef("synced")).toBe("sync:synced");
    expect(dispatchLaneSyncCauseEvidenceRef("auth-rejected")).toBe("sync-cause:auth-rejected");
  });

  test("only a record folds: matching attempt yields at most two references", () => {
    const fixture = makeAuditStore("gh412-sync-fold");
    const record = syncedRecord({
      attemptId: "attempt-1",
      sessionId: "ses-1",
    });
    const appended = appendDispatchLaneSync(fixture.store, "fold-1", record);
    expect(appended.ok).toBe(true);
    expect(laneSyncEvidenceRefsForAttempt(fixture.store, record.repository, "attempt-1")).toEqual([
      "sync:synced",
    ]);
    expect(laneSyncEvidenceRefsForAttempt(fixture.store, record.repository, "attempt-2")).toEqual(
      [],
    );
  });
});

describe("GH-412 R44 the payload bound fits production-length identifiers", () => {
  test("a synced record with the repository's real identifiers is under 1024 bytes", () => {
    const record = syncedRecord({
      repository: "github.com/juliusz-cwiakalski/agentic-delivery-os",
      branch: "feat/GH-412/parallel-lanes-lease-cap-sync",
      attemptId: "attempt-GH-412-1795814341822-acbcc794-8699-4272-b841-e43571756a16",
      sessionId: "ses_de11fb9b2ffeZgQp8qspeCqtkt",
    });
    expect(isDispatchLaneSyncRecord(record)).toBe(true);
    expect(new TextEncoder().encode(JSON.stringify(record)).length).toBeLessThanOrEqual(1024);
  });
});

describe("GH-412 R58 baseRef validation on the lane record", () => {
  test("a valid baseRef is accepted and an empty or multi-line one is refused", () => {
    const base = {
      schema: "delivery.dispatch.lane.v1",
      ref: "GH-412",
      repository: "github.com/acme/widgets",
      attemptId: "attempt-1",
      sessionId: "ses-1",
      harnessKind: "opencode",
      owner: { processId: 1, startedAt: "2026-11-28T09:00:00.000Z" },
      iterationOrdinal: 1,
      restartsConsumed: 0,
      state: "active",
      recordedAt: "2026-11-28T09:00:01.000Z",
    } as const;
    expect(isDispatchLaneRecord({ ...base, baseRef: "main-tools" })).toBe(true);
    expect(isDispatchLaneRecord({ ...base, baseRef: "" })).toBe(false);
    expect(isDispatchLaneRecord({ ...base, baseRef: "main\ntools" })).toBe(false);
  });
});

describe("GH-576 TC-07 resolved and resolvedTotal validation", () => {
  const validResolved = [
    { path: "a.md", lines: ["last_updated", "related_changes"] },
    { path: "b.md", lines: ["related_changes"] },
  ] as const;

  test("accepts sorted unique entries, truncated totals and the zero-entry form", () => {
    expect(isDispatchLaneSyncRecord(syncedRecord({ resolved: validResolved, resolvedTotal: 2 }))).toBe(
      true,
    );
    expect(
      isDispatchLaneSyncRecord(
        syncedRecord({ resolved: [{ path: "a.md", lines: ["last_updated"] }], resolvedTotal: 3 }),
      ),
    ).toBe(true);
    expect(isDispatchLaneSyncRecord(syncedRecord({ resolved: [], resolvedTotal: 1 }))).toBe(true);
    expect(isDispatchLaneSyncRecord(syncedRecord())).toBe(true);
  });

  test("rejects the pair on other outcomes and unpaired presence", () => {
    expect(
      isDispatchLaneSyncRecord({
        ...upToDateRecord(),
        resolved: validResolved,
        resolvedTotal: 2,
      }),
    ).toBe(false);
    expect(
      isDispatchLaneSyncRecord({
        ...conflictedRecord(),
        resolved: validResolved,
        resolvedTotal: 2,
      }),
    ).toBe(false);
    expect(
      isDispatchLaneSyncRecord({
        ...refusedFetchRecord("remote-unavailable"),
        resolved: validResolved,
        resolvedTotal: 2,
      }),
    ).toBe(false);
    const withPair = syncedRecord({ resolved: validResolved, resolvedTotal: 2 });
    const { resolvedTotal: _omittedTotal, ...withoutTotal } = withPair;
    expect(isDispatchLaneSyncRecord(withoutTotal)).toBe(false);
    const { resolved: _omittedResolved, ...withoutResolved } = withPair;
    expect(isDispatchLaneSyncRecord(withoutResolved)).toBe(false);
  });

  test("rejects unsorted or duplicate paths, invalid lines, bad totals and shape", () => {
    const invalid: readonly unknown[] = [
      syncedRecord({
        resolved: [
          { path: "b.md", lines: ["last_updated"] },
          { path: "a.md", lines: ["last_updated"] },
        ],
        resolvedTotal: 2,
      }),
      syncedRecord({
        resolved: [
          { path: "a.md", lines: ["last_updated"] },
          { path: "a.md", lines: ["related_changes"] },
        ],
        resolvedTotal: 2,
      }),
      syncedRecord({
        resolved: [{ path: "a.md", lines: [] }],
        resolvedTotal: 1,
      }),
      syncedRecord({
        resolved: [{ path: "a.md", lines: ["updated"] }],
        resolvedTotal: 1,
      }),
      syncedRecord({
        resolved: [{ path: "a.md", lines: ["related_changes", "last_updated"] }],
        resolvedTotal: 1,
      }),
      syncedRecord({
        resolved: [{ path: "a.md", lines: ["last_updated", "last_updated"] }],
        resolvedTotal: 1,
      }),
      syncedRecord({
        resolved: validResolved,
        resolvedTotal: 1,
      }),
      syncedRecord({
        resolved: [],
        resolvedTotal: 0,
      }),
      syncedRecord({
        resolved: [],
        resolvedTotal: -1,
      }),
      syncedRecord({
        resolved: [{ path: "a.md", lines: ["last_updated"], extra: true }],
        resolvedTotal: 1,
      }),
      syncedRecord({
        resolved: [{ path: "", lines: ["last_updated"] }],
        resolvedTotal: 1,
      }),
      syncedRecord({
        resolved: validResolved,
        resolvedTotal: 1.5,
      }),
      { ...syncedRecord(), resolvedTotal: 1 },
      { ...syncedRecord(), resolved: "not-a-list" },
    ];
    for (const record of invalid) expect(isDispatchLaneSyncRecord(record)).toBe(false);
  });
});
