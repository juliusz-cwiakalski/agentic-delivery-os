/**
 * GH-472 AC-01 (PROOF-01, TC-01) — acquire-time stale-fence recovery: a fence
 * whose recorded acquisition is older than `staleFenceMs` and whose holder is
 * gone is removed exactly once inside the bounded acquire, the caller then
 * acquires with its own token and appends, a fence younger than `staleFenceMs`
 * is never removed, and the removal re-reads `lockState` immediately before the
 * removal so a fence that becomes fresh between observation and removal is not
 * removed.
 *
 * Authored RED before the coder: the base acquire loop never examines
 * staleness, so every recovery case refuses `state.lock.busy`.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createStateStore, type StateRuntimeEdge } from "../../packages/core/src/state/index";
import {
  createTestEdge,
  ledgerLines,
  ledgerText,
  makeIdentity,
  makeTempRoot,
  openStore,
  removeRoot,
  type TestClock,
  type TestEdge,
} from "../fixtures/state/harness";

setDefaultTimeout(120_000);

const LOCK_BUSY = "state.lock.busy";
const STALE_MS = 500;

/** The first finite number stored under a key matching `pattern`, at any depth. */
const numericField = (value: unknown, pattern: RegExp, depth = 0): number | undefined => {
  if (depth > 4 || value === null || typeof value !== "object") return undefined;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = numericField(item, pattern, depth + 1);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (pattern.test(key) && typeof item === "number" && Number.isFinite(item)) return item;
    const nested = numericField(item, pattern, depth + 1);
    if (nested !== undefined) return nested;
  }
  return undefined;
};

const fencePathOf = (identity: ReturnType<typeof makeIdentity>): string =>
  `${identity.stateDirectory}/fence.${encodeURIComponent(identity.workspaceId)}.lock`;

const fenceDocument = (namespace: string, token: string, acquiredAtMs: number): string =>
  `${JSON.stringify({ namespace, token, acquiredAtMs })}\n`;

const seedFence = (
  identity: ReturnType<typeof makeIdentity>,
  token: string,
  acquiredAtMs: number,
): void => {
  writeFileSync(
    fencePathOf(identity),
    fenceDocument(identity.fenceNamespace, token, acquiredAtMs),
    {
      mode: 0o600,
    },
  );
};

type Counts = { removals: number; creates: number };

/** A real test edge that counts fence removals and successful creations. */
const countingEdge = (base: TestEdge, counts: Counts, sleeps?: number[]): StateRuntimeEdge => ({
  ...base,
  ...(sleeps === undefined
    ? {}
    : {
        sleep: (milliseconds: number) => {
          sleeps.push(milliseconds);
        },
      }),
  removeFile: (path) => {
    if (path.includes("/fence.")) counts.removals += 1;
    base.removeFile(path);
  },
  createExclusiveFile: (path, content) => {
    const created = base.createExclusiveFile(path, content);
    if (created && path.includes("/fence.")) counts.creates += 1;
    return created;
  },
});

describe("AC-01 acquire-time recovery lands a writer behind a holderless stale fence", () => {
  test("a stale fence is removed exactly once and the caller acquires and appends", () => {
    const root = makeTempRoot("gh472-fence-recover");
    try {
      const clock: TestClock = { value: 1_000 };
      const identity = makeIdentity(root);
      seedFence(identity, "stale-holder", 0);
      const counts: Counts = { removals: 0, creates: 0 };
      const store = createStateStore(identity, {
        driver: "jsonl",
        edge: countingEdge(createTestEdge({ clock }), counts),
        staleFenceMs: STALE_MS,
      });

      const acquired = store.acquireFence("writer-b");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) return;
      // The stale fence was observed, re-read, and removed exactly once.
      expect(counts.removals).toBe(1);
      expect(counts.creates).toBe(1);

      const appended = store.append(acquired.value.handle, {
        kind: "park",
        recordKey: "recovered",
        payload: "writer-b",
      });
      expect(appended.ok).toBe(true);
      if (appended.ok) expect(appended.value.sequence).toBe(1);
      store.releaseFence(acquired.value.handle);
      expect(ledgerLines(ledgerText(identity))).toHaveLength(1);
    } finally {
      removeRoot(root);
    }
  });

  test("a fence younger than staleFenceMs is never removed and the call waits to its bound", () => {
    const root = makeTempRoot("gh472-fence-young");
    try {
      const clock: TestClock = { value: 1_000 };
      const identity = makeIdentity(root);
      // Age 100 ms, inside the 500 ms stale window: live, never stolen.
      seedFence(identity, "young-holder", 900);
      const before = readFileSync(fencePathOf(identity));
      const counts: Counts = { removals: 0, creates: 0 };
      const sleeps: number[] = [];
      const store = createStateStore(identity, {
        driver: "jsonl",
        edge: countingEdge(createTestEdge({ clock }), counts, sleeps),
        staleFenceMs: STALE_MS,
      });

      const refused = store.acquireFence("writer-b");
      expect(refused.ok).toBe(false);
      if (refused.ok) return;
      expect(refused.error.code).toBe(LOCK_BUSY);
      expect(counts.removals).toBe(0);
      // The declared default bound (GH-518 DEC-03) rides the refusal envelope.
      expect(typeof numericField(refused.error, /attempt/i)).toBe("number");
      expect(numericField(refused.error, /bound|wait|deadline/i)).toBe(8_000);
      expect(numericField(refused.error, /attempt/i) as number).toBeGreaterThan(1);
      expect(sleeps.length).toBeGreaterThan(0);
      expect(readFileSync(fencePathOf(identity)).equals(before)).toBe(true);
      expect(store.fenceStatus()).toMatchObject({
        held: true,
        stale: false,
        token: "young-holder",
      });
    } finally {
      removeRoot(root);
    }
  });

  test("--no-wait performs one recovery and one acquire in the same call", () => {
    const root = makeTempRoot("gh472-fence-no-wait");
    try {
      const clock: TestClock = { value: 1_000 };
      const identity = makeIdentity(root);
      seedFence(identity, "stale-holder", 0);
      const counts: Counts = { removals: 0, creates: 0 };
      const store = createStateStore(identity, {
        driver: "jsonl",
        edge: countingEdge(createTestEdge({ clock }), counts),
        staleFenceMs: STALE_MS,
        fenceWaitMs: 0,
      });

      const acquired = store.acquireFence("writer-b");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) return;
      // One recovery and one create attempt inside the single-attempt call.
      expect(counts.removals).toBe(1);
      expect(counts.creates).toBe(1);
      const appended = store.append(acquired.value.handle, {
        kind: "park",
        recordKey: "no-wait",
        payload: 1,
      });
      expect(appended.ok).toBe(true);
      store.releaseFence(acquired.value.handle);
    } finally {
      removeRoot(root);
    }
  });

  test("a second acquirer re-reads the fresh fence another writer acquired and never removes it", () => {
    const root = makeTempRoot("gh472-fence-second");
    try {
      const clock: TestClock = { value: 1_000 };
      const identity = makeIdentity(root);
      seedFence(identity, "stale-holder", 0);
      const first = openStore(identity, {
        edge: createTestEdge({ clock }),
        staleFenceMs: STALE_MS,
      });
      const acquired = first.store.acquireFence("writer-a");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) return;

      const counts: Counts = { removals: 0, creates: 0 };
      const second = createStateStore(identity, {
        driver: "jsonl",
        edge: countingEdge(createTestEdge({ clock }), counts),
        staleFenceMs: STALE_MS,
        fenceWaitMs: 0,
      });
      const refused = second.acquireFence("writer-c");
      expect(refused.ok).toBe(false);
      if (!refused.ok) expect(refused.error.code).toBe(LOCK_BUSY);
      // The fresh fence is the first writer's; it is never removed.
      expect(counts.removals).toBe(0);
      expect(second.fenceStatus()).toMatchObject({ held: true, stale: false, token: "writer-a" });

      const appended = first.store.append(acquired.value.handle, {
        kind: "park",
        recordKey: "first-writer",
        payload: 1,
      });
      expect(appended.ok).toBe(true);
      if (appended.ok) expect(appended.value.sequence).toBe(1);
      first.store.releaseFence(acquired.value.handle);
    } finally {
      removeRoot(root);
    }
  });

  test("a fence that becomes fresh between observation and removal is not removed", () => {
    const root = makeTempRoot("gh472-fence-reread");
    try {
      const clock: TestClock = { value: 1_000 };
      const identity = makeIdentity(root);
      const path = fencePathOf(identity);
      seedFence(identity, "stale-holder", 0);
      // The first observation reads the stale fence. The removal-time re-read
      // finds a fence another writer has just acquired: the file is rewritten
      // fresh at that moment and must survive.
      let fenceReads = 0;
      const base = createTestEdge({ clock });
      const counts: Counts = { removals: 0, creates: 0 };
      const edge: StateRuntimeEdge = {
        ...countingEdge(base, counts),
        readText: (readPath) => {
          if (readPath !== path) return base.readText(readPath);
          fenceReads += 1;
          if (fenceReads === 1) return fenceDocument(identity.fenceNamespace, "stale-holder", 0);
          const fresh = fenceDocument(identity.fenceNamespace, "late-writer", 1_000);
          writeFileSync(path, fresh, { mode: 0o600 });
          return fresh;
        },
      };
      const store = createStateStore(identity, {
        driver: "jsonl",
        edge,
        staleFenceMs: STALE_MS,
        fenceWaitMs: 0,
      });

      const refused = store.acquireFence("writer-b");
      expect(refused.ok).toBe(false);
      if (!refused.ok) {
        expect(refused.error.code).toBe(LOCK_BUSY);
        expect(numericField(refused.error, /attempt/i)).toBe(1);
      }
      // The re-check happened (a second fence read) and the fresh fence stands.
      expect(fenceReads).toBeGreaterThanOrEqual(2);
      expect(counts.removals).toBe(0);
      expect(existsSync(path)).toBe(true);
      const parsed = JSON.parse(readFileSync(path, "utf8")) as { token: string };
      expect(parsed.token).toBe("late-writer");
      expect(store.fenceStatus()).toMatchObject({ held: true, stale: false, token: "late-writer" });
    } finally {
      removeRoot(root);
    }
  });
});
