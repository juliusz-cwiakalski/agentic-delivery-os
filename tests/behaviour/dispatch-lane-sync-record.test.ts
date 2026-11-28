/**
 * GH-412 TC-SYNCFACT-001/004 — the `dispatch.lane-sync` record is bounded,
 * identifier-only, append-only and validated in both presence directions, and
 * the four record outcomes / five answers / two evidence references are the
 * declared vocabularies (the answer-only refusal folds nothing).
 */
import { describe, expect, test } from "bun:test";
import {
  appendDispatchLaneSync,
  isDispatchLaneSyncRecord,
  readDispatchLaneSyncs,
} from "../../packages/core/src/app/dispatch-ledger";
import { laneSyncEvidenceRefsForAttempt } from "../../packages/core/src/app/dispatch";
import {
  DISPATCH_LANE_SYNC_ANSWER_OUTCOMES,
  DISPATCH_LANE_SYNC_RECORD_OUTCOMES,
  dispatchLaneSyncCauseEvidenceRef,
  dispatchLaneSyncEvidenceRef,
} from "../../packages/core/src/contracts/index";
import { makeAuditStore } from "../fixtures/state/harness";
import {
  conflictedRecord,
  refusedFetchRecord,
  syncedRecord,
  unresolvedBaseRecord,
  upToDateRecord,
} from "../fixtures/dispatch/lane-sync-record";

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

  test("a fifth record outcome is refused", () => {
    const record = { ...upToDateRecord(), outcome: "sync-budget-exhausted" };
    expect(isDispatchLaneSyncRecord(record)).toBe(false);
  });

  test("a payload over 512 bytes is refused", () => {
    const record = conflictedRecord({
      paths: Array.from({ length: 40 }, (_, index) => `a/very/long/conflicted/path-${String(index)}.ts`),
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
    expect(
      laneSyncEvidenceRefsForAttempt(fixture.store, record.repository, "attempt-1"),
    ).toEqual(["sync:synced"]);
    expect(laneSyncEvidenceRefsForAttempt(fixture.store, record.repository, "attempt-2")).toEqual([]);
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
    expect(
      new TextEncoder().encode(JSON.stringify(record)).length,
    ).toBeLessThanOrEqual(1024);
  });
});
