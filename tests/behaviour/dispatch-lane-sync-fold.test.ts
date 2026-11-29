/** GH-412 TC-SYNCFACT-004 — the fold draws only from a record. */
import { describe, expect, test } from "bun:test";
import { laneSyncEvidenceRefsForAttempt } from "../../packages/core/src/app/dispatch";
import { appendDispatchLaneSync } from "../../packages/core/src/app/dispatch-ledger";
import { makeAuditStore } from "../fixtures/state/harness";
import { syncFamilyRecord } from "../fixtures/dispatch/sync-harness";

describe("TC-SYNCFACT-004 only a record folds", () => {
  test("a failed record folds its outcome and cause, at most two references", () => {
    const fixture = makeAuditStore("gh412-sync-fold-failed");
    const record = syncFamilyRecord("failed", {
      attemptId: "attempt-9",
      sessionId: "ses-9",
      baseHead: undefined,
      cause: "remote-unavailable",
    });
    const appended = appendDispatchLaneSync(fixture.store, "fold-failed", record);
    expect(appended.ok).toBe(true);
    expect(laneSyncEvidenceRefsForAttempt(fixture.store, record.repository, "attempt-9")).toEqual([
      "sync:failed",
      "sync-cause:remote-unavailable",
    ]);
  });

  test("no record folds nothing", () => {
    const fixture = makeAuditStore("gh412-sync-fold-empty");
    expect(laneSyncEvidenceRefsForAttempt(fixture.store, "github.com/acme/widgets", "x")).toEqual(
      [],
    );
  });
});
