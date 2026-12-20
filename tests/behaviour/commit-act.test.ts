/**
 * TC-EFFECT-005 / TC-RECON-007 / TC-ATOMIC (redrive) — the commit primitive's
 * crash window: the pre-commit intent, one bounded log read, no second commit,
 * and owner-side binding restoration through commit-without-record.
 */
import { describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { nodePmNotesFileSystemFacts } from "../../packages/adapters/src/file";
import { createGitCommitSeam } from "../../packages/adapters/src/git";
import { createCommitCommandRuntime } from "../../packages/cli/src/edge";
import {
  beginCommitEffect,
  detectDaemonEffects,
  readOutboxEffects,
  recordRedriveRequest,
} from "../../packages/core/src/app/index";
import {
  type CommitGitPort,
  type CommitTelemetryRecord,
  STATE_SCHEMA_VERSION,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import { runCommitAct } from "../../packages/core/src/domain/commit-act";
import {
  createNodeStateEdge,
  createSingleStateStore,
  type StateRuntimeEdge,
} from "../../packages/core/src/state/index";
import {
  createSafetyScanner,
  createScriptedCommitlint,
  transportAvailability,
} from "../../packages/testkit/src/commit/index";
import { COMMIT_CHANGE_DIRECTORY, withCommitHarness } from "../fixtures/commit/harness";
import {
  independentChecksum,
  ledgerPath,
  makeIdentity,
  makeTempRoot,
  openStore,
  removeRoot,
} from "../fixtures/state/harness";
import { COMMIT_REF, commitCount, dataOf, transitionPayloads } from "./commit-support";

const SEED = { "README.md": "# fixture\n", "src/existing.ts": "export const v = 1;\n" } as const;

describe("GH-238 commit crash safety", () => {
  test("the intent is durable before the commit primitive is invoked", async () => {
    const root = makeTempRoot("gh238-commit-act");
    try {
      const { store } = openStore(makeIdentity(root));
      let intentBeforeCommit = false;
      const commit = async (): Promise<{ sha: string }> => {
        const read = readOutboxEffects(store);
        intentBeforeCommit = read.ok && read.latest.has("effect-1");
        return { sha: "b".repeat(40) };
      };
      const intent = beginCommitEffect({
        store,
        fenceToken: "f1",
        effectId: "effect-1",
        intentId: "intent-1",
        ref: "GH-238",
        changeRef: "GH-238",
        phase: "delivery",
        baselineHead: "a".repeat(40),
        stagedPaths: ["src/a.ts"],
        payloadDigest: "digest",
        nowIso: "2026-11-08T10:00:00Z",
      });
      expect(intent.ok).toBe(true);
      await commit();
      expect(intentBeforeCommit).toBe(true);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("the owner restores the phase binding from the redrive SHA without a second commit", async () => {
    let orphan = "";
    await withCommitHarness(
      async (harness) => {
        harness.repo.write("src/existing.ts", "orphan work\n");
        harness.repo.run(["add", "-A", "--", "src"]);
        harness.repo.run(["commit", "--no-verify", "--no-gpg-sign", "-m", "feat: orphan"]);
        orphan = harness.repo.head();
        const commits = commitCount(harness);
        const run = await harness.runPhase(["complete", COMMIT_REF, "delivery"]);
        expect(run.exitCode).toBe(0);
        const data = dataOf(run);
        expect(data.commitSha).toBe(orphan);
        expect(data.reconciliation).toMatchObject({ completed: "transition" });
        expect(commitCount(harness)).toBe(commits);
        const records = transitionPayloads(harness);
        expect(records[0]).toMatchObject({
          phaseId: "delivery",
          operation: "complete",
          commitIntent: "atomic",
          commitSha: orphan,
        });
      },
      {
        seedFiles: SEED,
        readRedriveEvidence: async () =>
          orphan.length === 0 ? undefined : { commitSha: orphan, source: "redrive" },
      },
    );
  }, 30_000);

  test("without the redrive evidence the crash leaves the phase bound to a fresh transition commit, not the orphan", async () => {
    await withCommitHarness(
      async (harness) => {
        harness.repo.write("src/existing.ts", "orphan work\n");
        harness.repo.run(["add", "-A", "--", "src"]);
        harness.repo.run(["commit", "--no-verify", "--no-gpg-sign", "-m", "feat: orphan"]);
        const orphan = harness.repo.head();
        const commits = commitCount(harness);
        const run = await harness.runPhase(["complete", COMMIT_REF, "delivery"]);
        expect(run.exitCode).toBe(0);
        const data = dataOf(run);
        // The completion writes the pm-notes transition before the commit act
        // (GH-242 staging scope), so without redrive evidence it lands a fresh
        // transition commit instead of a record-only no-op. The orphan work
        // commit is never adopted as the phase binding.
        expect(data.commitSha).toBeDefined();
        expect(data.commitSha).not.toBe(orphan);
        expect(commitCount(harness)).toBe(commits + 1);
        const records = transitionPayloads(harness);
        expect(records[0]).toMatchObject({ commitIntent: "atomic", commitSha: data.commitSha });
        expect(records[0]).not.toMatchObject({ commitSha: orphan });
      },
      { seedFiles: SEED },
    );
  }, 30_000);

  test("the production wrapper writes the intent before the commit and crash recovery converges", async () => {
    let orphan = "";
    let baseline = "";
    let intentBeforeCommit = false;
    let storeRef: Parameters<typeof readOutboxEffects>[0] | undefined;
    await withCommitHarness(
      async (harness) => {
        storeRef = harness.store;
        baseline = harness.repo.head();
        harness.repo.write("src/existing.ts", "orphan work\n");
        const crashed = await harness.runPhase(["complete", COMMIT_REF, "delivery"]);
        expect(crashed.exitCode).not.toBe(0);
        expect(orphan.length).toBe(40);
        expect(intentBeforeCommit).toBe(true);

        const effects = readOutboxEffects(harness.store);
        expect(effects.ok).toBe(true);
        if (!effects.ok) return;
        const effect = [...effects.records]
          .reverse()
          .find(
            (candidate) => candidate.changeRef === COMMIT_REF && candidate.phase === "delivery",
          );
        expect(effect).toBeDefined();
        expect(effect?.baselineHead).toBe(baseline);
        expect(effect?.stagedPaths).toEqual([
          `${COMMIT_CHANGE_DIRECTORY}/chg-${COMMIT_REF}-pm-notes.yaml`,
          "src/existing.ts",
        ]);
        expect(effect?.state).toBe("in-flight");

        const log = createGitCommitSeam({ cwd: harness.repo.root });
        const detected = await detectDaemonEffects({
          list: () => {
            const read = readOutboxEffects(harness.store);
            return read.ok ? read.records : [];
          },
          logSince: (head) => log.logSince(head, 32),
          record: (request) => {
            const appended = recordRedriveRequest(harness.store, "redrive-fence", {
              ...request,
              nowIso: "2026-11-09T01:00:00Z",
            });
            return appended.ok ? { ok: true } : { ok: false, code: appended.code };
          },
          nowIso: "2026-11-09T01:00:00Z",
        });
        expect(detected).toEqual({ ok: true, requests: 1 });

        const commitsAfterCrash = commitCount(harness);
        const run = await harness.runPhase(["complete", COMMIT_REF, "delivery"]);
        expect(run.exitCode).toBe(0);
        const data = dataOf(run);
        expect(data.commitSha).toBe(orphan);
        expect(data.reconciliation).toMatchObject({ completed: "transition" });
        expect(commitCount(harness)).toBe(commitsAfterCrash);
        expect(transitionPayloads(harness)[0]).toMatchObject({
          phaseId: "delivery",
          operation: "complete",
          commitIntent: "atomic",
          commitSha: orphan,
        });
      },
      {
        seedFiles: SEED,
        readRedriveEvidenceFromStore: true,
        afterCommitLand: (sha) => {
          orphan = sha;
          if (storeRef !== undefined) {
            const read = readOutboxEffects(storeRef);
            intentBeforeCommit =
              read.ok &&
              [...read.records].some(
                (record) =>
                  record.changeRef === COMMIT_REF &&
                  record.phase === "delivery" &&
                  record.state === "in-flight",
              );
          }
          throw new Error(`killed after commit ${sha}`);
        },
      },
    );
  }, 30_000);
});

describe("GH-543 commit act timing and deferred telemetry", () => {
  const tree = {
    branch: "main",
    files: [
      {
        path: "src/a.ts",
        status: "modified" as const,
        tracked: true,
        binary: false,
        sizeBytes: 12,
        diffText: "+export const a = 1;\n",
        overCap: false,
      },
    ],
    lastCommitSubjects: [],
    head: "a".repeat(40),
    commitCount: 1,
  };
  const fakeGit = (onReadTree?: () => void): CommitGitPort => ({
    readTree: async () => {
      onReadTree?.();
      return tree;
    },
    stage: async () => true,
    commit: async () => ({ ok: true, sha: "b".repeat(40) }),
    head: async () => tree.head,
    resetTo: async () => true,
    commitExists: async () => true,
    logSince: async () => ({ ok: true, commits: [], capped: false }),
  });
  const actRequest = (extra: Record<string, unknown> = {}) => ({
    mode: "standalone" as const,
    skeleton: {
      ref: "GH-310",
      refSource: "argument" as const,
      type: "feat" as const,
      scope: "GH-310",
      breaking: false,
    },
    scope: { paths: ["src/a.ts"], source: "plan-union" as const },
    requiresBody: false,
    dryRun: false,
    baselineHead: tree.head,
    draft: { subject: "feat(GH-310): direct act", breaking: false },
    ...extra,
  });

  test("deferTelemetry skips appendTelemetry, queues the row and reports commitLintMs", async () => {
    const observed: unknown[] = [];
    const syncRows: CommitTelemetryRecord[] = [];
    const queuedRows: CommitTelemetryRecord[] = [];
    let clockCalls = 0;
    const outcome = await runCommitAct(
      actRequest({
        deferTelemetry: true,
        observeTiming: (timing: unknown) => observed.push(timing),
      }) as never,
      {
        git: fakeGit(),
        safety: createSafetyScanner(),
        commitlint: createScriptedCommitlint([{ status: "valid", errors: [] }]),
        transports: {},
        availability: transportAvailability(),
        appendTelemetry: async (record) => {
          syncRows.push(record);
          return { ok: true };
        },
        nowMs: () => {
          clockCalls += 1;
          return clockCalls === 1 ? 100 : 250;
        },
        queueTelemetry: (record) => {
          queuedRows.push(record);
          return { ok: true };
        },
        nowIso: () => "2026-12-16T00:00:00Z",
      },
    );
    expect(outcome.kind).toBe("landed");
    if (outcome.kind !== "landed") return;
    expect(outcome.telemetry).toEqual({ emitted: true });
    expect(syncRows).toHaveLength(0);
    expect(queuedRows).toHaveLength(1);
    expect(queuedRows[0]).toMatchObject({
      schemaId: "delivery.commit.telemetry.v1",
      changeRef: "GH-310",
      commitSha: "b".repeat(40),
    });
    expect(observed).toEqual([{ commitLintMs: 150 }]);
  }, 30_000);

  test("non-deferred commits keep synchronous telemetry and absent commitlint contributes zero", async () => {
    const syncRows: CommitTelemetryRecord[] = [];
    const observed: unknown[] = [];
    const outcome = await runCommitAct(
      actRequest({ observeTiming: (timing: unknown) => observed.push(timing) }) as never,
      {
        git: fakeGit(),
        safety: createSafetyScanner(),
        commitlint: createScriptedCommitlint([{ status: "absent", errors: [] }]),
        transports: {},
        availability: transportAvailability(),
        appendTelemetry: async (record) => {
          syncRows.push(record);
          return { ok: true };
        },
        nowMs: () => 500,
        nowIso: () => "2026-12-16T00:00:00Z",
      },
    );
    expect(outcome.kind).toBe("landed");
    expect(syncRows).toHaveLength(1);
    expect(observed).toEqual([{ commitLintMs: 0 }]);
  }, 30_000);

  test("the edge runner batches pre-commit and post-commit under two fences with one tree read and clamped timings", async () => {
    const root = makeTempRoot("gh543-edge-batch");
    try {
      const { store: base } = openStore(makeIdentity(root));
      const acquisitions: (string | undefined)[] = [];
      const batches: {
        readonly kind: string;
        readonly state: unknown;
        readonly class: unknown;
        readonly recordKey: string;
      }[][] = [];
      const store: StateStorePort = {
        ...base,
        acquireFence: (token: string, workItemRef?: string) => {
          acquisitions.push(workItemRef);
          return base.acquireFence(token, workItemRef);
        },
        appendBatch: (handle, requests) => {
          batches.push(
            requests.map((request) => {
              const payload = request.payload as Record<string, unknown>;
              return {
                kind: request.kind,
                state: payload.state,
                class: payload.class,
                recordKey: request.recordKey,
              };
            }),
          );
          const batch = base.appendBatch;
          if (batch === undefined) throw new Error("the fixture store has no appendBatch");
          return batch.call(base, handle, requests);
        },
      };
      let treeReads = 0;
      const clock = [1000, 1060, 1100, 1250, 1250, 1330];
      let clockIndex = 0;
      let fenceCounter = 0;
      let observedLintMs = -1;
      let observedStateWriteMs = -1;
      const runtime = createCommitCommandRuntime({
        store,
        changesDirectory: root,
        fs: nodePmNotesFileSystemFacts(),
        git: fakeGit(() => {
          treeReads += 1;
        }),
        safety: createSafetyScanner(),
        commitlint: createScriptedCommitlint([{ status: "valid", errors: [] }]),
        transports: {},
        availability: transportAvailability(),
        sessionFacts: { insideDeliverySession: false },
        phaseCommit: true,
        nowIso: () => "2026-12-16T00:00:00Z",
        nowMs: () => {
          const value = clock[Math.min(clockIndex, clock.length - 1)] ?? 0;
          clockIndex += 1;
          return value;
        },
        newFenceToken: () => {
          fenceCounter += 1;
          return `gh543-fence-${String(fenceCounter)}`;
        },
      });
      const outcome = await runtime.runAct(
        actRequest({
          deferTelemetry: true,
          observeTiming: (timing: { commitLintMs?: number; stateWriteMs?: number }) => {
            if (timing.commitLintMs !== undefined) observedLintMs = timing.commitLintMs;
            if (timing.stateWriteMs !== undefined) observedStateWriteMs = timing.stateWriteMs;
          },
        }) as never,
      );
      expect(outcome.kind).toBe("landed");
      expect(treeReads).toBe(1);
      expect(acquisitions).toHaveLength(2);
      expect(acquisitions[1]).toBe("GH-310");
      expect(batches).toHaveLength(2);
      expect(batches[0]?.map((entry) => entry.kind)).toEqual(["outbox.effect", "outbox.effect"]);
      expect(batches[0]?.map((entry) => entry.state)).toEqual(["accepted", "in-flight"]);
      expect(batches[1]?.map((entry) => entry.kind)).toEqual([
        "command.receipt",
        "outbox.effect",
        "outbox.effect",
      ]);
      expect(batches[1]?.map((entry) => entry.state)).toEqual([undefined, "applied", "queued"]);
      expect(batches[1]?.[2]?.class).toBe("telemetry");
      expect(batches[1]?.[2]?.recordKey.startsWith("outbox.async:GH-310:")).toBe(true);
      expect(observedLintMs).toBe(150);
      expect(observedStateWriteMs).toBe(140);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("a deferred commit over a mature ledger reads only bounded tails and keeps state writes under the declared bound", async () => {
    const root = makeTempRoot("gh543-edge-mature");
    try {
      const identity = makeIdentity(root);
      const seededRecords = 90_000;
      const payload = { probe: "mature-ledger" };
      const checksum = independentChecksum(payload);
      const lines: string[] = [];
      for (let sequence = 1; sequence <= seededRecords; sequence += 1) {
        lines.push(
          JSON.stringify({
            schemaVersion: STATE_SCHEMA_VERSION,
            kind: "park",
            key: `probe:${String(sequence)}`,
            sequence,
            checksum,
            payload,
          }),
        );
      }
      const seededText = `${lines.join("\n")}\n`;
      writeFileSync(ledgerPath(identity), seededText, { mode: 0o600 });
      const ledgerBytes = Buffer.byteLength(seededText, "utf8");

      const baseEdge = createNodeStateEdge();
      let readBytes = 0;
      const countingEdge: StateRuntimeEdge = {
        ...baseEdge,
        readText: (path) => {
          const text = baseEdge.readText(path);
          readBytes += Buffer.byteLength(text, "utf8");
          return text;
        },
        readTail: (path, maxBytes) => {
          const text = baseEdge.readTail(path, maxBytes);
          readBytes += Buffer.byteLength(text, "utf8");
          return text;
        },
      };
      const store = createSingleStateStore(identity, {
        driver: "jsonl",
        edge: countingEdge,
      });
      let fenceCounter = 0;
      let observedStateWriteMs = -1;
      const runtime = createCommitCommandRuntime({
        store,
        changesDirectory: root,
        fs: nodePmNotesFileSystemFacts(),
        git: fakeGit(),
        safety: createSafetyScanner(),
        commitlint: createScriptedCommitlint([{ status: "valid", errors: [] }]),
        transports: {},
        availability: transportAvailability(),
        sessionFacts: { insideDeliverySession: false },
        phaseCommit: true,
        nowIso: () => "2026-12-16T00:00:00Z",
        nowMs: () => performance.now(),
        newFenceToken: () => {
          fenceCounter += 1;
          return `gh543-mature-fence-${String(fenceCounter)}`;
        },
      });
      const startedAt = performance.now();
      const outcome = await runtime.runAct(
        actRequest({
          deferTelemetry: true,
          observeTiming: (timing: { stateWriteMs?: number }) => {
            if (timing.stateWriteMs !== undefined) observedStateWriteMs = timing.stateWriteMs;
          },
        }) as never,
      );
      const elapsedMs = performance.now() - startedAt;
      expect(outcome.kind).toBe("landed");
      expect(fenceCounter).toBe(2);
      expect(observedStateWriteMs).toBeGreaterThanOrEqual(0);
      expect(observedStateWriteMs).toBeLessThan(6000);
      expect(elapsedMs).toBeLessThan(6000);
      // The bounded tail path reads a constant window per closure, never the
      // mature ledger body: four tail windows at most, far below the ledger.
      expect(readBytes).toBeGreaterThan(0);
      expect(readBytes).toBeLessThanOrEqual(4 * 256 * 1024 + 64 * 1024);
      expect(readBytes).toBeLessThan(ledgerBytes / 2);
    } finally {
      removeRoot(root);
    }
  }, 30_000);
});
