/**
 * GH-412 TC-SYNCTAIL-001/002/003/005/006/007/008/010/012 (use-case arms) —
 * the `sync` command's answers over injected ports: one fetch, behind test,
 * merge only when behind and unspent, one record per act, `consumed` and
 * `behind` on every form, the answer-only budget refusal, and the check form.
 */
import { describe, expect, test } from "bun:test";
import { renderSyncText } from "../../packages/cli/src/output/sync-text";
import {
  type LaneSyncPorts,
  OPEN_SYNC_MAX_CANDIDATES,
  type OpenSyncPorts,
  runLaneSync,
  runOpenSync,
} from "../../packages/core/src/app/dispatch-lane-sync";
import { isDispatchLaneSyncRecord } from "../../packages/core/src/app/dispatch-ledger";
import {
  DISPATCH_LANE_SYNC_MAX_PAYLOAD_BYTES,
  type DispatchLaneSyncRecord,
  type SyncCommandData,
} from "../../packages/core/src/contracts/index";

const REF = "GH-412";
const BASE = "main-tools";
const BASE_HEAD = "1111111111111111111111111111111111111111";
const HEAD_BEFORE = "2222222222222222222222222222222222222222";
const HEAD_AFTER = "3333333333333333333333333333333333333333";
const NOW = "2026-11-28T10:00:00.000Z";

const familyRecord = (
  outcome: "up-to-date" | "synced" | "conflicted" | "failed",
  extra: Partial<DispatchLaneSyncRecord> = {},
): DispatchLaneSyncRecord => ({
  schema: "delivery.dispatch.lane-sync.v1",
  ref: REF,
  repository: "github.com/acme/widgets",
  branch: "feat/GH-412/x",
  baseRef: BASE,
  baseHead: BASE_HEAD,
  headBefore: HEAD_BEFORE,
  outcome,
  recordedAt: NOW,
  ...extra,
});

type Calls = {
  fetch: number;
  merge: number;
  records: DispatchLaneSyncRecord[];
  check: boolean;
};

const ports = (options: {
  readonly family?: readonly DispatchLaneSyncRecord[];
  readonly baseRef?: string | undefined;
  readonly contained?: boolean;
  readonly containedResult?: boolean | "failed";
  readonly fetch?: "fetched" | "refused";
  readonly merge?: "merged" | "up-to-date" | "conflicted" | "precondition";
  readonly conflictPaths?: readonly string[];
  readonly resolved?: readonly {
    readonly path: string;
    readonly lines: readonly ("last_updated" | "related_changes")[];
  }[];
  readonly appendFails?: boolean;
  readonly headUnreadable?: boolean;
}): { ports: LaneSyncPorts; calls: Calls } => {
  const calls: Calls = { fetch: 0, merge: 0, records: [], check: false };
  return {
    calls,
    ports: {
      repository: "github.com/acme/widgets",
      nowIso: () => NOW,
      compositionBaseRef: options.baseRef === undefined ? BASE : options.baseRef,
      readLane: () => ({ branch: "feat/GH-412/x", attemptId: "attempt-1", sessionId: "ses-1" }),
      readFamily: () => ({ ok: true, records: options.family ?? [] }),
      fetchBase: async () => {
        calls.fetch += 1;
        return options.fetch === "refused"
          ? { outcome: "refused", cause: "remote-unavailable" }
          : { outcome: "fetched", head: BASE_HEAD };
      },
      mergeBase: async () => {
        calls.merge += 1;
        switch (options.merge) {
          case "conflicted":
            return {
              outcome: "conflicted",
              paths: options.conflictPaths ?? ["src/b.ts", "src/a.ts"],
            };
          case "precondition":
            return { outcome: "precondition-unmet", precondition: "dirty-tree" };
          case "up-to-date":
            return { outcome: "up-to-date", headBefore: HEAD_BEFORE };
          default:
            return {
              outcome: "merged",
              headBefore: HEAD_BEFORE,
              headAfter: HEAD_AFTER,
              ...(options.resolved === undefined ? {} : { resolved: options.resolved }),
            };
        }
      },
      isContained: async () => options.containedResult ?? options.contained ?? false,
      readHead: async () => (options.headUnreadable === true ? undefined : HEAD_BEFORE),
      appendRecord: (record) => {
        calls.records.push(record);
        return { recorded: options.appendFails !== true, recordedAt: record.recordedAt };
      },
    },
  };
};

describe("TC-SYNCTAIL-002 a behind lane syncs once and records the fact", () => {
  test("one fetch, one merge, one synced record, iteration 1, consumed true", async () => {
    const { ports: p, calls } = ports({ contained: false });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "synced",
      behind: false,
      baseRef: BASE,
      baseHead: BASE_HEAD,
      headAfter: HEAD_AFTER,
      iteration: 1,
      consumed: true,
      recorded: true,
    });
    expect(calls.fetch).toBe(1);
    expect(calls.merge).toBe(1);
    expect(calls.records).toHaveLength(1);
    expect(calls.records[0]).toMatchObject({ outcome: "synced", iteration: 1 });
  });
});

describe("TC-SYNCTAIL-001 a never-synced contained lane keeps consumed false", () => {
  test("one fetch, no merge, one up-to-date record, consumed false", async () => {
    const { ports: p, calls } = ports({ contained: true });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "up-to-date",
      behind: false,
      consumed: false,
      recorded: true,
    });
    expect(result.data.laneSync.iteration).toBeUndefined();
    expect(calls.merge).toBe(0);
    expect(calls.records).toHaveLength(1);
  });
});

describe("TC-SYNCTAIL-012 re-entry on a spent lane", () => {
  test("contained: up-to-date with consumed true and no iteration", async () => {
    const { ports: p, calls } = ports({
      family: [familyRecord("synced", { iteration: 1 })],
      contained: true,
    });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "up-to-date",
      consumed: true,
      recorded: true,
    });
    expect(result.data.laneSync.iteration).toBeUndefined();
    expect(calls.merge).toBe(0);
  });

  test("behind: the answer-only refusal, no merge, no record", async () => {
    const { ports: p, calls } = ports({
      family: [familyRecord("synced", { iteration: 1 })],
      contained: false,
    });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "sync-budget-exhausted",
      behind: true,
      consumed: true,
      recorded: false,
    });
    expect(calls.fetch).toBe(1);
    expect(calls.merge).toBe(0);
    expect(calls.records).toHaveLength(0);
  });
});

describe("TC-SYNCTAIL-003/005/006 refusals", () => {
  test("an unmet merge precondition is merge.transaction-aborted with no record", async () => {
    const { ports: p, calls } = ports({ merge: "precondition" });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("merge.transaction-aborted");
      expect(result.summary).toContain("dirty-tree");
    }
    expect(calls.records).toHaveLength(0);
  });

  test("a conflict is conflicted with sorted bounded paths", async () => {
    const { ports: p, calls } = ports({ merge: "conflicted" });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync.outcome).toBe("conflicted");
    expect(result.data.laneSync.paths).toEqual(["src/a.ts", "src/b.ts"]);
    expect(result.data.laneSync.consumed).toBe(false);
    expect(calls.records[0]?.paths).toEqual(["src/a.ts", "src/b.ts"]);
  });

  test("a refused fetch is failed with baseRef and no baseHead", async () => {
    const { ports: p, calls } = ports({ fetch: "refused" });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "failed",
      cause: "remote-unavailable",
      baseRef: BASE,
      consumed: false,
      recorded: true,
    });
    expect(result.data.laneSync.baseHead).toBeUndefined();
    expect(calls.merge).toBe(0);
    expect(calls.records[0]?.baseRef).toBe(BASE);
    expect(calls.records[0]?.baseHead).toBeUndefined();
  });

  test("an unresolved base writes one failed record with neither member", async () => {
    const { ports: p } = ports({ baseRef: undefined });
    (p as { compositionBaseRef: string | undefined }).compositionBaseRef = undefined;
    const result = await runLaneSync(
      { ...p, readLane: () => ({ branch: "feat/GH-412/x" }), compositionBaseRef: undefined },
      { ref: REF, check: false },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync.outcome).toBe("failed");
    expect(result.data.laneSync.baseRef).toBeUndefined();
    expect(result.data.laneSync.baseHead).toBeUndefined();
  });
});

describe("TC-SYNCTAIL-007 the check form", () => {
  test("no recorded base answers failed/unclassified, records nothing", async () => {
    const { ports: p, calls } = ports({ family: [] });
    const result = await runLaneSync(p, { ref: REF, check: true });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "failed",
      cause: "unclassified",
      consumed: false,
      recorded: false,
    });
    expect(result.data.laneSync.behind).toBeUndefined();
    expect(calls.fetch).toBe(0);
    expect(calls.merge).toBe(0);
  });

  test("behind true reports the newest outcome and invents none", async () => {
    const { ports: p, calls } = ports({
      family: [familyRecord("synced", { iteration: 1 })],
      contained: false,
    });
    const result = await runLaneSync(p, { ref: REF, check: true });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "synced",
      behind: true,
      consumed: true,
      recorded: false,
    });
    // R50: the check form never echoes an `iteration` member.
    expect(result.data.laneSync.iteration).toBeUndefined();
    expect(calls.fetch).toBe(0);
    expect(calls.merge).toBe(0);
    expect(calls.records).toHaveLength(0);
  });
});

describe("GH-412 the reconciliation arms", () => {
  test("--check with no recorded base still reflects the family's consumed", async () => {
    const { ports: p } = ports({
      family: [
        familyRecord("synced", { iteration: 1 }),
        familyRecord("failed", { baseHead: undefined, cause: "unclassified" }),
      ],
    });
    const result = await runLaneSync(p, { ref: REF, check: true });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "failed",
      consumed: true,
      recorded: false,
    });
    expect(result.data.laneSync.baseHead).toBeUndefined();
  });

  test("a completed merge whose record cannot land fails closed with state.write.failed", async () => {
    const { ports: base } = ports({ contained: false });
    const result = await runLaneSync(
      { ...base, appendRecord: () => ({ recorded: false }) },
      { ref: REF, check: false },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("state.write.failed");
    expect(result.kind).toBe("state");
  });
});

describe("GH-412 R55 the three M1 edge arms", () => {
  test("an ancestry failure answers failed/unclassified, never behind, with no merge", async () => {
    const { ports: p, calls } = ports({ containedResult: "failed" });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "failed",
      cause: "unclassified",
      consumed: false,
    });
    expect(result.data.laneSync.behind).toBeUndefined();
    expect(calls.merge).toBe(0);
  });

  test("a merge answering up-to-date is recorded up-to-date and consumes nothing", async () => {
    const { ports: p, calls } = ports({ contained: false, merge: "up-to-date" });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({ outcome: "up-to-date", consumed: false });
    expect(result.data.laneSync.iteration).toBeUndefined();
    expect(calls.records[0]?.outcome).toBe("up-to-date");
  });
});

describe("GH-412 F-5 the two up-to-date paths fail closed on a failed append", () => {
  test("a contained up-to-date record that cannot land is state.write.failed", async () => {
    const { ports: p } = ports({ contained: true, appendFails: true });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.kind).toBe("state");
    expect(result.code).toBe("state.write.failed");
  });

  test("a merge-port up-to-date record that cannot land is state.write.failed", async () => {
    const { ports: p, calls } = ports({
      contained: false,
      merge: "up-to-date",
      appendFails: true,
    });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.kind).toBe("state");
    expect(result.code).toBe("state.write.failed");
    expect(calls.records[0]?.outcome).toBe("up-to-date");
  });
});

describe("GH-412 R64 the append-failure split", () => {
  test("a conflicted record that cannot land keeps its outcome with recorded false", async () => {
    const { ports: p } = ports({ contained: false, merge: "conflicted", appendFails: true });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "conflicted",
      recorded: false,
      behind: true,
    });
    expect(result.data.laneSync.paths?.length).toBeGreaterThan(0);
  });

  test("a failed record that cannot land keeps its cause with recorded false", async () => {
    const { ports: p } = ports({ fetch: "refused", appendFails: true });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "failed",
      cause: "remote-unavailable",
      recorded: false,
    });
  });
});

describe("GH-412 F-8 the conflicted path list is bounded and sorted", () => {
  test("a wide conflict records and answers at most MERGE_MAX_CONFLICT_PATHS", async () => {
    const wide = Array.from(
      { length: 24 },
      (_, index) => `src/z-${String(24 - index).padStart(2, "0")}.ts`,
    );
    const { ports: p, calls } = ports({
      contained: false,
      merge: "conflicted",
      conflictPaths: wide,
    });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const paths = result.data.laneSync.paths ?? [];
    expect(paths).toHaveLength(8);
    expect([...paths]).toEqual([...paths].sort());
    expect(paths).toEqual([...wide].sort().slice(0, 8));
    expect(calls.records[0]?.paths).toEqual(paths);
    expect(calls.records[0]?.pathsTotal).toBe(24);
    expect(result.data.laneSync.pathsTotal).toBe(24);
  });

  test("eight long paths fit the 1024-byte record as the largest complete prefix", async () => {
    const longPaths = Array.from(
      { length: 8 },
      (_, index) => `src/${"x".repeat(110)}-${String(index)}.ts`,
    );
    const { ports: p, calls } = ports({
      contained: false,
      merge: "conflicted",
      conflictPaths: longPaths,
    });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const record = calls.records[0];
    expect(record).toBeDefined();
    if (record === undefined) return;
    expect(isDispatchLaneSyncRecord(record)).toBe(true);
    expect(new TextEncoder().encode(JSON.stringify(record)).length).toBeLessThanOrEqual(
      DISPATCH_LANE_SYNC_MAX_PAYLOAD_BYTES,
    );
    const paths = result.data.laneSync.paths ?? [];
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.length).toBeLessThan(longPaths.length);
    expect(record.paths).toEqual(paths);
    expect(record.pathsTotal).toBe(longPaths.length);
    for (const path of paths) expect(longPaths).toContain(path);
    expect(result.data.laneSync.pathsTotal).toBe(longPaths.length);
    expect(result.data.laneSync.recorded).toBe(true);
  });
});

describe("GH-412 F-12 an unreadable HEAD yields the declared absent headBefore", () => {
  test("a refused fetch with an unreadable head lands a valid record without headBefore", async () => {
    const { ports: p, calls } = ports({ fetch: "refused", headUnreadable: true });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "failed",
      cause: "remote-unavailable",
      recorded: true,
    });
    expect(result.data.laneSync.headBefore).toBeUndefined();
    expect(calls.records).toHaveLength(1);
    expect(Object.hasOwn(calls.records[0] ?? {}, "headBefore")).toBe(false);
    expect(calls.merge).toBe(0);
  });

  test("a lane with no base and an unreadable head lands one record with neither base nor head", async () => {
    const { ports: p, calls } = ports({ headUnreadable: true });
    const result = await runLaneSync(
      { ...p, readLane: () => ({ branch: "feat/GH-412/x" }), compositionBaseRef: undefined },
      { ref: REF, check: false },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({ outcome: "failed", recorded: true });
    expect(calls.records).toHaveLength(1);
    expect(Object.hasOwn(calls.records[0] ?? {}, "headBefore")).toBe(false);
    expect(calls.fetch).toBe(0);
  });
});

describe("GH-412 R66 the conflicted record carries pathsTotal", () => {
  test("--check echoes the total from the record", async () => {
    const { ports: p } = ports({
      family: [
        familyRecord("conflicted", {
          paths: ["src/a.ts", "src/b.ts"],
          pathsTotal: 8,
        }),
      ],
    });
    const result = await runLaneSync(p, { ref: REF, check: true });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "conflicted",
      paths: ["src/a.ts", "src/b.ts"],
      pathsTotal: 8,
      recorded: false,
    });
  });
});

const HEAD_AFTER_2 = "4444444444444444444444444444444444444444";
const HEAD_AFTER_3 = "5555555555555555555555555555555555555555";

const syncAnswer = (
  ref: string,
  outcome: SyncCommandData["laneSync"]["outcome"],
  extra: Partial<SyncCommandData["laneSync"]> = {},
): { readonly ok: true; readonly data: SyncCommandData } => ({
  ok: true,
  data: {
    ref,
    repository: "github.com/acme/widgets",
    laneSync: {
      outcome,
      branch: "feat/GH-412/x",
      consumed: false,
      recorded: false,
      ...extra,
    },
  },
});

describe("GH-541 engine re-sync budget separation", () => {
  test("engine mode performs one bounded merge on a spent behind lane and records trigger open-sync without iteration", async () => {
    const { ports: p, calls } = ports({
      family: [familyRecord("synced", { iteration: 1 })],
      contained: false,
    });
    const result = await runLaneSync(p, { ref: REF, check: false, mode: "engine-resync" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync.outcome).toBe("synced");
    expect(result.data.laneSync.iteration).toBeUndefined();
    expect(calls.fetch).toBe(1);
    expect(calls.merge).toBe(1);
    expect(calls.records).toHaveLength(1);
    expect(calls.records[0]).toMatchObject({ outcome: "synced", trigger: "open-sync" });
    expect(calls.records[0]?.iteration).toBeUndefined();
    expect(isDispatchLaneSyncRecord(calls.records[0])).toBe(true);
  });

  test("repeated landings re-sync under the engine budget while lane-owned consumption reads only iteration records", async () => {
    const records: DispatchLaneSyncRecord[] = [];
    let head = HEAD_BEFORE;
    let mergeCount = 0;
    let contained = false;
    const afterHeads = [HEAD_AFTER, HEAD_AFTER_2, HEAD_AFTER_3];
    let fetchCount = 0;
    const p: LaneSyncPorts = {
      repository: "github.com/acme/widgets",
      nowIso: () => NOW,
      compositionBaseRef: BASE,
      readLane: () => ({ branch: "feat/GH-412/x", attemptId: "attempt-1", sessionId: "ses-1" }),
      readFamily: () => ({ ok: true, records: [...records] }),
      fetchBase: async () => {
        fetchCount += 1;
        return { outcome: "fetched", head: BASE_HEAD };
      },
      mergeBase: async () => {
        const headBefore = head;
        const headAfter = afterHeads[mergeCount];
        mergeCount += 1;
        if (headAfter === undefined) throw new Error("unexpected merge");
        head = headAfter;
        return { outcome: "merged", headBefore, headAfter };
      },
      isContained: async () => contained,
      readHead: async () => head,
      appendRecord: (record) => {
        records.push(record);
        return { recorded: true, recordedAt: record.recordedAt };
      },
    };

    const first = await runLaneSync(p, { ref: REF, check: false, mode: "engine-resync" });
    expect(first.ok && first.data.laneSync.outcome).toBe("synced");
    const second = await runLaneSync(p, { ref: REF, check: false, mode: "engine-resync" });
    expect(second.ok && second.data.laneSync.outcome).toBe("synced");
    expect(mergeCount).toBe(2);
    expect(records).toHaveLength(2);
    for (const record of records) {
      expect(record.trigger).toBe("open-sync");
      expect(record.iteration).toBeUndefined();
      expect(isDispatchLaneSyncRecord(record)).toBe(true);
    }

    contained = true;
    const upToDate = await runLaneSync(p, { ref: REF, check: false });
    expect(upToDate.ok).toBe(true);
    if (!upToDate.ok) return;
    expect(upToDate.data.laneSync).toMatchObject({ outcome: "up-to-date", consumed: false });
    expect(upToDate.data.laneSync.iteration).toBeUndefined();

    contained = false;
    const laneOwned = await runLaneSync(p, { ref: REF, check: false });
    expect(laneOwned.ok).toBe(true);
    if (!laneOwned.ok) return;
    expect(laneOwned.data.laneSync).toMatchObject({
      outcome: "synced",
      consumed: true,
      iteration: 1,
    });
    const laneOwnedRecord = records.at(-1);
    expect(laneOwnedRecord?.iteration).toBe(1);
    expect(laneOwnedRecord?.trigger).toBeUndefined();

    const mergesBeforeSpent = mergeCount;
    const recordsBeforeSpent = records.length;
    const spent = await runLaneSync(p, { ref: REF, check: false });
    expect(spent.ok).toBe(true);
    if (!spent.ok) return;
    expect(spent.data.laneSync).toMatchObject({
      outcome: "sync-budget-exhausted",
      consumed: true,
      recorded: false,
    });
    expect(mergeCount).toBe(mergesBeforeSpent);
    expect(records).toHaveLength(recordsBeforeSpent);
    expect(fetchCount).toBe(5);
  });
});

describe("GH-541 TC-01 open-sync orchestration", () => {
  test("candidates dedupe/sort, cap at 100, and report truncation and saturation", async () => {
    expect(OPEN_SYNC_MAX_CANDIDATES).toBe(100);
    const makeRefs = (count: number): string[] =>
      Array.from({ length: count }, (_, index) => `GH-${String(index).padStart(3, "0")}`);
    const runWith = async (refs: readonly string[], saturated: boolean) => {
      const ports: OpenSyncPorts = {
        listCandidates: () => ({
          ok: true,
          saturated,
          candidates: [...refs].reverse().map((ref) => ({ ref })),
        }),
        sync: () => {
          throw new Error("a skipped candidate must not sync");
        },
        verify: () => {
          throw new Error("a skipped candidate must not verify");
        },
        publish: () => {
          throw new Error("a skipped candidate must not publish");
        },
      };
      return runOpenSync(ports);
    };
    const atCap = await runWith(makeRefs(100), false);
    expect(atCap.ok).toBe(true);
    if (!atCap.ok) return;
    expect(atCap.data.entries).toHaveLength(100);
    expect(atCap.data.truncated).toBe(false);
    expect(atCap.data.saturated).toBe(false);
    expect(atCap.data.entries[0]?.ref).toBe("GH-000");
    expect(atCap.data.entries[99]?.ref).toBe("GH-099");

    const aboveCap = await runWith([...makeRefs(100), "GH-100"], true);
    expect(aboveCap.ok).toBe(true);
    if (!aboveCap.ok) return;
    expect(aboveCap.data.entries).toHaveLength(100);
    expect(aboveCap.data.entries.at(-1)?.ref).toBe("GH-099");
    expect(aboveCap.data.truncated).toBe(true);
    expect(aboveCap.data.saturated).toBe(true);
    expect(aboveCap.data.summary).toMatchObject({ total: 100, skipped: 100 });
  });

  test("skips no-worktree candidates, syncs engine mode, verifies only synced entries, publishes once and isolates failures", async () => {
    const syncCalls: { ref: string; worktreePath: string; mode: string }[] = [];
    const verifyCalls: { ref: string; worktreePath: string; head: string; tier: string }[] = [];
    const publishCalls: { ref: string; worktreePath: string; head: string }[] = [];
    const ports: OpenSyncPorts = {
      listCandidates: () => ({
        ok: true,
        saturated: false,
        candidates: [
          { ref: "GH-9", laneWorktreePath: "/wt/9" },
          { ref: "GH-4", laneWorktreePath: "/wt/4" },
          { ref: "GH-1" },
          { ref: "GH-8", laneWorktreePath: "/wt/8" },
          { ref: "GH-2", laneWorktreePath: "/wt/2" },
          { ref: "GH-6", laneWorktreePath: "/wt/6" },
          { ref: "GH-1", laneWorktreePath: "/wt/1" },
          { ref: "GH-5", laneWorktreePath: "/wt/5" },
          { ref: "GH-7" },
          { ref: "GH-3", laneWorktreePath: "/wt/3" },
        ],
      }),
      sync: ({ ref, worktreePath, mode }) => {
        syncCalls.push({ ref, worktreePath, mode });
        if (ref === "GH-2") {
          return syncAnswer(ref, "up-to-date", {
            recorded: true,
            baseRef: BASE,
            baseHead: BASE_HEAD,
          });
        }
        if (ref === "GH-3") {
          return syncAnswer(ref, "conflicted", {
            paths: ["src/a.ts"],
            pathsTotal: 1,
            recorded: true,
          });
        }
        if (ref === "GH-8") {
          return {
            ok: false,
            kind: "merge",
            code: "merge.transaction-aborted",
            summary: "sync merge precondition unmet: dirty-tree",
          };
        }
        if (ref === "GH-9") {
          return syncAnswer(ref, "sync-budget-exhausted", {
            behind: true,
            consumed: true,
            recorded: false,
          });
        }
        return syncAnswer(ref, "synced", {
          headAfter: HEAD_AFTER,
          recorded: true,
          baseRef: BASE,
          baseHead: BASE_HEAD,
        });
      },
      verify: ({ ref, worktreePath, head, tier }) => {
        verifyCalls.push({ ref, worktreePath, head, tier });
        if (ref === "GH-5") return { ok: true, mode: "run", passed: false };
        if (ref === "GH-4") return { ok: true, mode: "run", passed: true };
        return { ok: true, mode: "reuse", passed: true };
      },
      publish: ({ ref, worktreePath, head }) => {
        publishCalls.push({ ref, worktreePath, head });
        if (ref === "GH-4") return { ok: false, cause: "protected-ref", reason: "protected-ref" };
        return { ok: true, head };
      },
    };
    const result = await runOpenSync(ports);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.entries.map((entry) => entry.ref)).toEqual([
      "GH-1",
      "GH-2",
      "GH-3",
      "GH-4",
      "GH-5",
      "GH-6",
      "GH-7",
      "GH-8",
      "GH-9",
    ]);
    expect(syncCalls.map((call) => call.ref)).toEqual([
      "GH-1",
      "GH-2",
      "GH-3",
      "GH-4",
      "GH-5",
      "GH-6",
      "GH-8",
      "GH-9",
    ]);
    expect(syncCalls.every((call) => call.mode === "engine-resync")).toBe(true);
    expect(syncCalls[0]).toEqual({ ref: "GH-1", worktreePath: "/wt/1", mode: "engine-resync" });
    expect(verifyCalls.map((call) => call.ref)).toEqual(["GH-1", "GH-4", "GH-5", "GH-6"]);
    expect(verifyCalls.every((call) => call.tier === "full")).toBe(true);
    expect(verifyCalls.every((call) => call.head === HEAD_AFTER)).toBe(true);
    expect(publishCalls.map((call) => call.ref)).toEqual(["GH-1", "GH-4", "GH-6"]);
    expect(publishCalls.every((call) => call.head === HEAD_AFTER)).toBe(true);

    const byRef = new Map(result.data.entries.map((entry) => [entry.ref, entry]));
    expect(byRef.get("GH-7")?.sync).toEqual({
      outcome: "skipped",
      reason: "no-lane-worktree",
    });
    expect(byRef.get("GH-2")?.sync.outcome).toBe("up-to-date");
    expect(byRef.get("GH-3")?.sync.outcome).toBe("conflicted");
    expect(byRef.get("GH-8")?.sync).toMatchObject({
      outcome: "failed",
      code: "merge.transaction-aborted",
    });
    expect(byRef.get("GH-9")?.sync.outcome).toBe("sync-budget-exhausted");
    expect(byRef.get("GH-1")?.verification).toMatchObject({ mode: "reuse", passed: true });
    expect(byRef.get("GH-1")?.publication).toMatchObject({ outcome: "pushed", head: HEAD_AFTER });
    expect(byRef.get("GH-4")?.publication).toMatchObject({
      outcome: "failed",
      cause: "protected-ref",
      head: HEAD_AFTER,
    });
    expect(byRef.get("GH-5")?.verification).toMatchObject({ mode: "run", passed: false });
    expect(byRef.get("GH-5")?.publication.outcome).toBe("none");
    expect(byRef.get("GH-6")?.publication).toMatchObject({ outcome: "pushed", head: HEAD_AFTER });
    expect(result.data.summary).toEqual({
      total: 9,
      synced: 4,
      upToDate: 1,
      skipped: 1,
      conflicted: 1,
      failed: 1,
      budgetExhausted: 1,
      verified: 3,
      published: 2,
      publicationFailed: 1,
    });
  });
});

describe("GH-576 TC-03 resolved merges record, echo and render resolved fields", () => {
  const RESOLVED_PATH = "doc/spec/features/example.md";
  const resolvedEntries = [
    { path: RESOLVED_PATH, lines: ["last_updated", "related_changes"] as const },
  ];

  test("a resolved merge records and answers synced with resolved and resolvedTotal", async () => {
    const { ports: p, calls } = ports({ contained: false, resolved: resolvedEntries });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "synced",
      iteration: 1,
      consumed: true,
      baseRef: BASE,
      baseHead: BASE_HEAD,
      headBefore: HEAD_BEFORE,
      headAfter: HEAD_AFTER,
      resolved: [{ path: RESOLVED_PATH, lines: ["last_updated", "related_changes"] }],
      resolvedTotal: 1,
      recorded: true,
    });
    const record = calls.records[0];
    expect(record).toBeDefined();
    if (record === undefined) return;
    expect(isDispatchLaneSyncRecord(record)).toBe(true);
    expect(record).toMatchObject({
      outcome: "synced",
      resolved: [{ path: RESOLVED_PATH, lines: ["last_updated", "related_changes"] }],
      resolvedTotal: 1,
    });
    expect(new TextEncoder().encode(JSON.stringify(record)).length).toBeLessThanOrEqual(
      DISPATCH_LANE_SYNC_MAX_PAYLOAD_BYTES,
    );
    const text = renderSyncText(result.data);
    expect(text).toBeDefined();
    if (text === undefined) return;
    expect(text).toContain(`resolved=${RESOLVED_PATH}:last_updated+related_changes`);
    expect(text).toContain("resolvedTotal=1");
  });

  test("--check echoes resolved and resolvedTotal without fetching or merging", async () => {
    const { ports: p, calls } = ports({
      contained: false,
      family: [
        familyRecord("synced", {
          iteration: 1,
          resolved: resolvedEntries,
          resolvedTotal: 1,
        }),
      ],
    });
    const result = await runLaneSync(p, { ref: REF, check: true });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync).toMatchObject({
      outcome: "synced",
      resolved: [{ path: RESOLVED_PATH, lines: ["last_updated", "related_changes"] }],
      resolvedTotal: 1,
      recorded: false,
    });
    expect(result.data.laneSync.iteration).toBeUndefined();
    expect(calls.fetch).toBe(0);
    expect(calls.merge).toBe(0);
    expect(calls.records).toHaveLength(0);
  });

  test("a clean synced merge keeps resolved and resolvedTotal absent", async () => {
    const { ports: p, calls } = ports({ contained: false });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync.resolved).toBeUndefined();
    expect(result.data.laneSync.resolvedTotal).toBeUndefined();
    const record = calls.records[0];
    expect(record).toBeDefined();
    if (record === undefined) return;
    expect(Object.hasOwn(record, "resolved")).toBe(false);
    expect(Object.hasOwn(record, "resolvedTotal")).toBe(false);
    expect(isDispatchLaneSyncRecord(record)).toBe(true);
  });

  test("the zero-fit form carries resolved [] and resolvedTotal, omitting resolved= in the answer", async () => {
    const longPath = `doc/${"x".repeat(1200)}.md`;
    const { ports: p, calls } = ports({
      contained: false,
      resolved: [{ path: longPath, lines: ["last_updated"] }],
    });
    const result = await runLaneSync(p, { ref: REF, check: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.laneSync.resolved).toEqual([]);
    expect(result.data.laneSync.resolvedTotal).toBe(1);
    const record = calls.records[0];
    expect(record).toBeDefined();
    if (record === undefined) return;
    expect(isDispatchLaneSyncRecord(record)).toBe(true);
    expect(record.resolved).toEqual([]);
    expect(record.resolvedTotal).toBe(1);
    const text = renderSyncText(result.data);
    expect(text).toBeDefined();
    if (text === undefined) return;
    expect(text).not.toContain("resolved=");
    expect(text).toContain("resolvedTotal=1");
  });
});
