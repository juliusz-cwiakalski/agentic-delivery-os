/**
 * TC-RECON-001..006/009 — startup reconciliation: alive/interrupted/crashed,
 * evidence-insufficient hold, replay idempotence, budget exhaustion, and
 * fail-closed unreadable state.
 */
import { describe, expect, test } from "bun:test";
import {
  appendDaemonLane,
  claimQueueLease,
  declareQueueEntry,
  readDaemonLanes,
  readDaemonReconciliations,
  readQueueLeases,
  reconcileDaemon,
  releaseQueueLease,
} from "../../packages/core/src/app/index";
import {
  DAEMON_LANE_PAYLOAD_SCHEMA,
  type DaemonLaneRecord,
  type DaemonRecoveryPort,
  type EconomicsExhaustionRecord,
  type EconomicsRestartRecord,
  QUEUE_PARK_KEY_PREFIX,
  QUEUE_PARK_RECORD_KIND,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import { createParkRecord } from "../../packages/core/src/index";
import { makeIdentity, makeTempRoot, openStore, removeRoot } from "../fixtures/state/harness";

const NOW = "2026-11-08T10:00:00Z";

const lane = (ref: string, overrides: Partial<DaemonLaneRecord> = {}): DaemonLaneRecord => ({
  schema: DAEMON_LANE_PAYLOAD_SCHEMA,
  ref,
  state: "delivering",
  sessionId: `session-${ref}`,
  processId: 100,
  ledgerPosition: { lastCompletedPhase: "6" },
  spawnOrdinal: 1,
  recordedAt: NOW,
  ...overrides,
});

const recovery = () => {
  const restarts = new Map<string, EconomicsRestartRecord[]>();
  const exhausted: EconomicsExhaustionRecord[] = [];
  const questions: string[] = [];
  const port: DaemonRecoveryPort = {
    readRestarts: (ref) => ({ ok: true, records: restarts.get(ref) ?? [] }),
    appendRestart: (record) => {
      const list = restarts.get(record.workItemRef) ?? [];
      list.push(record);
      restarts.set(record.workItemRef, list);
      return { ok: true, appended: true, record };
    },
    ensureExhaustion: (record) => {
      exhausted.push(record);
      return { ok: true, appended: true, record };
    },
    raiseQuestion: ({ ref }) => {
      const id = `q-${ref}`;
      questions.push(id);
      return { ok: true, questionId: id };
    },
  };
  return { port, restarts, exhausted, questions };
};

const fixture = () => {
  const root = makeTempRoot("gh238-recon");
  const { store } = openStore(makeIdentity(root));
  return { root, store };
};

const seed = (store: StateStorePort, ref: string, overrides: Partial<DaemonLaneRecord> = {}) => {
  const appended = appendDaemonLane(store, `seed-${ref}`, lane(ref, overrides));
  expect(appended.ok).toBe(true);
};

describe("GH-238 startup reconciliation", () => {
  test("L1 alive/reattach, L2 interrupted/resume at phase 8, L3 crashed with its reason", () => {
    const { root, store } = fixture();
    try {
      seed(store, "L1");
      seed(store, "L2");
      seed(store, "L3");
      const rec = recovery();
      const result = reconcileDaemon({
        store,
        fenceToken: "recon-1",
        instanceId: "instance-1",
        nowIso: NOW,
        restartBound: 3,
        reconcileMaxLanes: 200,
        recover: rec.port,
        evidence: (record) => {
          if (record.ref === "L1") return { processObservable: true, sessionObservable: true };
          if (record.ref === "L2") {
            return { processObservable: false, sessionObservable: false, lastCompletedPhase: "7" };
          }
          return {
            processObservable: false,
            sessionObservable: false,
            failureReason: "crash",
          };
        },
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const byRef = new Map(result.decisions.map((decision) => [decision.ref, decision]));
      expect(byRef.get("L1")).toMatchObject({
        classification: "alive",
        action: "reattach",
        restarts: 0,
      });
      expect(byRef.get("L2")).toMatchObject({
        classification: "interrupted",
        action: "resume",
        resumeFromPhase: "8",
        nextRestartOrdinal: 1,
      });
      expect(byRef.get("L3")).toMatchObject({ classification: "crashed", action: "resume" });
      expect(result.record.duplicates).toBe(0);
      expect(rec.restarts.get("L2")?.[0]?.ordinal).toBe(1);
      expect(readDaemonLanes(store).ok).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("insufficient evidence holds the lane instead of guessing", () => {
    const { root, store } = fixture();
    try {
      seed(store, "HOLD");
      const rec = recovery();
      const result = reconcileDaemon({
        store,
        fenceToken: "recon-2",
        instanceId: "instance-2",
        nowIso: NOW,
        restartBound: 3,
        reconcileMaxLanes: 200,
        recover: rec.port,
        evidence: () => ({ evidenceComplete: false }),
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.decisions[0]).toMatchObject({
        action: "hold",
        reason: "evidence-insufficient",
      });
    } finally {
      removeRoot(root);
    }
  });

  test("a replayed reconciliation appends no second report and increments nothing", () => {
    const { root, store } = fixture();
    try {
      seed(store, "L2");
      const rec = recovery();
      const input = {
        store,
        fenceToken: "recon-3",
        instanceId: "instance-3",
        nowIso: NOW,
        restartBound: 3,
        reconcileMaxLanes: 200,
        recover: rec.port,
        evidence: () => ({ processObservable: false, sessionObservable: false }),
      } as const;
      const first = reconcileDaemon(input);
      const second = reconcileDaemon(input);
      expect(first.ok && second.ok).toBe(true);
      expect(rec.restarts.get("L2")).toHaveLength(1);
      const reports = readDaemonReconciliations(store);
      expect(reports.ok).toBe(true);
      if (reports.ok)
        expect(reports.records.filter((report) => report.instanceId === "instance-3")).toHaveLength(
          1,
        );
    } finally {
      removeRoot(root);
    }
  });

  test("budget exhaustion is terminal, records economics, and raises a typed question", () => {
    const { root, store } = fixture();
    try {
      seed(store, "GH-315");
      const rec = recovery();
      rec.restarts.set("GH-315", [
        {
          schemaId: "delivery.economics.restart.v1",
          workItemRef: "GH-315",
          runId: "r",
          sessionId: "s",
          ordinal: 1,
          reason: "session-interrupted",
          recordedAt: NOW,
        },
        {
          schemaId: "delivery.economics.restart.v1",
          workItemRef: "GH-315",
          runId: "r",
          sessionId: "s",
          ordinal: 2,
          reason: "session-interrupted",
          recordedAt: NOW,
        },
        {
          schemaId: "delivery.economics.restart.v1",
          workItemRef: "GH-315",
          runId: "r",
          sessionId: "s",
          ordinal: 3,
          reason: "session-interrupted",
          recordedAt: NOW,
        },
      ]);
      const result = reconcileDaemon({
        store,
        fenceToken: "recon-4",
        instanceId: "instance-4",
        nowIso: NOW,
        restartBound: 3,
        reconcileMaxLanes: 200,
        recover: rec.port,
        evidence: () => ({
          processObservable: false,
          sessionObservable: false,
          failureReason: "spawn-failed",
        }),
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.decisions[0]).toMatchObject({
        action: "terminal-failed",
        reason: "restart-budget-exhausted",
      });
      expect(rec.exhausted).toHaveLength(1);
      expect(rec.questions).toEqual(["q-GH-315"]);
      const laneRead = readDaemonLanes(store);
      expect(laneRead.ok).toBe(true);
      if (laneRead.ok) expect(laneRead.latest?.state).toBe("failed");
    } finally {
      removeRoot(root);
    }
  });

  test("the reconciliation report carries the folded active park count", () => {
    const { root, store } = fixture();
    try {
      const acquired = store.acquireFence("park-seed");
      expect(acquired.ok).toBe(true);
      if (acquired.ok) {
        const park = createParkRecord({
          ref: "GH-1",
          cause: "provider-quota",
          condition: { type: "provider-quota" },
          recheckMs: 60_000,
          evaluatedAt: NOW,
          recordedAt: NOW,
        });
        expect(
          store.append(acquired.value.handle, {
            kind: QUEUE_PARK_RECORD_KIND,
            recordKey: `${QUEUE_PARK_KEY_PREFIX}${park.ref}`,
            payload: park as never,
          }).ok,
        ).toBe(true);
        store.releaseFence(acquired.value.handle);
      }
      const result = reconcileDaemon({
        store,
        fenceToken: "recon-parks",
        instanceId: "instance-parks",
        nowIso: NOW,
        restartBound: 3,
        reconcileMaxLanes: 200,
        recover: recovery().port,
      });
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.record.queue.parks).toBe(1);
    } finally {
      removeRoot(root);
    }
  });

  test("the duplicate count is computed from the verified ledger", () => {
    const { root, store } = fixture();
    try {
      const duplicate = lane("DUP");
      const acquired = store.acquireFence("dup-fence");
      expect(acquired.ok).toBe(true);
      if (!acquired.ok) return;
      for (let index = 0; index < 2; index += 1) {
        const appended = store.append(acquired.value.handle, {
          kind: "daemon.lane",
          recordKey: "daemon.lanes:DUP",
          payload: duplicate as never,
        });
        expect(appended.ok).toBe(true);
      }
      store.releaseFence(acquired.value.handle);
      const result = reconcileDaemon({
        store,
        fenceToken: "recon-dup",
        instanceId: "instance-dup",
        nowIso: NOW,
        restartBound: 3,
        reconcileMaxLanes: 200,
        recover: recovery().port,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.record.duplicates).toBe(1);
    } finally {
      removeRoot(root);
    }
  });

  test("unreadable state refuses the start with daemon.state-recovery-failed", () => {
    const { root, store } = fixture();
    try {
      const broken: StateStorePort = {
        ...store,
        readRecords: () => ({
          ok: false,
          error: {
            kind: "state",
            code: "state.store.torn",
            consequence: "not_landed",
            location: { path: "/broken" },
          },
        }),
      };
      const result = reconcileDaemon({
        store: broken,
        fenceToken: "recon-5",
        instanceId: "instance-5",
        nowIso: NOW,
        restartBound: 3,
        reconcileMaxLanes: 200,
        recover: recovery().port,
      });
      expect(result).toMatchObject({ ok: false, code: "daemon.state-recovery-failed" });
    } finally {
      removeRoot(root);
    }
  });
});

describe("GH-417 AC-09 survivor identity, census, vouch, park and quarantine", () => {
  const identityOf = (ref: string, processGroupId: number, startMs: number, root: string) => ({
    launchToken: `launch-${ref}`,
    processGroupId,
    leaderProcessStartMs: startMs,
    root,
  });

  const latestLane = (store: StateStorePort, ref: string): DaemonLaneRecord | undefined => {
    const read = readDaemonLanes(store);
    if (!read.ok) throw new Error("lane read failed");
    return read.records.filter((record) => record.ref === ref).at(-1);
  };

  test("a census-recognised survivor reattaches with its identity while an unobservable census parks", () => {
    const { root, store } = fixture();
    try {
      seed(store, "CENSUS", {
        processId: 4000,
        executionIdentity: identityOf("CENSUS", 4242, 1_000, "/survivor-root"),
      });
      seed(store, "UNOBSERVED", {
        processId: 4001,
        executionIdentity: identityOf("UNOBSERVED", 4243, 2_000, "/parked-root"),
      });
      const rec = recovery();
      const result = reconcileDaemon({
        store,
        fenceToken: "recon-ac09-census",
        instanceId: "instance-ac09-census",
        nowIso: NOW,
        restartBound: 3,
        reconcileMaxLanes: 200,
        recover: rec.port,
        evidence: (record) =>
          record.ref === "CENSUS"
            ? {
                census: {
                  observable: true,
                  processGroupId: 4242,
                  members: [{ pid: 5000, processGroupId: 4242, processStartMs: 1_000 }],
                },
              }
            : {
                processObservable: true,
                sessionObservable: true,
                census: { observable: false, processGroupId: 4243, members: [] },
              },
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const byRef = new Map(result.decisions.map((decision) => [decision.ref, decision]));
      expect(byRef.get("CENSUS")).toMatchObject({
        classification: "alive",
        action: "reattach",
        restarts: 0,
      });
      expect(byRef.get("UNOBSERVED")).toMatchObject({ action: "park", restarts: 0 });
      const censusLane = latestLane(store, "CENSUS");
      expect(censusLane).toMatchObject({
        state: "delivering",
        executionIdentity: identityOf("CENSUS", 4242, 1_000, "/survivor-root"),
      });
      const parkedLane = latestLane(store, "UNOBSERVED");
      expect(parkedLane).toMatchObject({
        state: "parked",
        executionIdentity: identityOf("UNOBSERVED", 4243, 2_000, "/parked-root"),
      });
      expect(JSON.stringify(parkedLane)).toContain("launch-UNOBSERVED");
      expect(JSON.stringify(parkedLane)).not.toContain('"state":"failed"');
      expect(rec.restarts.size).toBe(0);
      expect(rec.questions).toEqual([]);
    } finally {
      removeRoot(root);
    }
  });

  test("a vouched re-presented launch reattaches while an unvouched one parks without relaunch", () => {
    const { root, store } = fixture();
    try {
      seed(store, "VOUCH", {
        processId: 4100,
        executionIdentity: identityOf("VOUCH", 5000, 3_000, "/vouch-root"),
      });
      seed(store, "NOVOUCH", {
        processId: 4101,
        executionIdentity: identityOf("NOVOUCH", 5001, 4_000, "/novouch-root"),
      });
      const rec = recovery();
      const result = reconcileDaemon({
        store,
        fenceToken: "recon-ac09-vouch",
        instanceId: "instance-ac09-vouch",
        nowIso: NOW,
        restartBound: 3,
        reconcileMaxLanes: 200,
        recover: rec.port,
        evidence: (record) =>
          record.ref === "VOUCH"
            ? {
                presentedLaunch: {
                  launchToken: "launch-VOUCH",
                  processGroupId: 5000,
                  processStartMs: 3_000,
                  vouchedByLauncher: true,
                },
              }
            : {
                presentedLaunch: {
                  launchToken: "launch-NOVOUCH",
                  processGroupId: 5001,
                  processStartMs: 4_000,
                  vouchedByLauncher: false,
                },
              },
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const byRef = new Map(result.decisions.map((decision) => [decision.ref, decision]));
      expect(byRef.get("VOUCH")).toMatchObject({ action: "reattach", classification: "alive" });
      expect(byRef.get("NOVOUCH")).toMatchObject({ action: "park" });
      expect(latestLane(store, "VOUCH")).toMatchObject({
        state: "delivering",
        executionIdentity: identityOf("VOUCH", 5000, 3_000, "/vouch-root"),
      });
      expect(latestLane(store, "NOVOUCH")).toMatchObject({
        state: "parked",
        executionIdentity: identityOf("NOVOUCH", 5001, 4_000, "/novouch-root"),
      });
      expect(rec.restarts.size).toBe(0);
      expect(rec.questions).toEqual([]);
    } finally {
      removeRoot(root);
    }
  });

  test("an unvouchable lane parks without assumed death and its capacity stays quarantined until census evidence", () => {
    const { root, store } = fixture();
    const repo = "github.com/acme/reconcile";
    const nowMs = Date.parse(NOW);
    try {
      for (const ref of ["GH-417", "GH-418"]) {
        const declared = declareQueueEntry(store, {
          ref,
          repository: repo,
          repositoryRoot: "/work/widgets",
          priority: 1,
          recordedAt: NOW,
          fenceToken: `seed-entry-${ref}`,
        });
        expect(declared.ok).toBe(true);
      }
      seed(store, "GH-417", {
        processId: 4200,
        executionIdentity: identityOf("GH-417", 6000, 5_000, root),
      });
      const claimed = claimQueueLease(store, {
        ref: "GH-417",
        holder: "dispatch",
        runner: "dispatch",
        weightClass: "standard",
        nowIso: NOW,
        nowMs,
        fenceToken: "claim-gh417",
        noRenewal: true,
        lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
      });
      expect(claimed.ok).toBe(true);
      const rec = recovery();
      const reconciled = reconcileDaemon({
        store,
        fenceToken: "recon-ac09-park",
        instanceId: "instance-ac09-park",
        nowIso: NOW,
        restartBound: 3,
        reconcileMaxLanes: 200,
        recover: rec.port,
      });
      expect(reconciled.ok).toBe(true);
      if (!reconciled.ok) return;
      const decision = reconciled.decisions.find((entry) => entry.ref === "GH-417");
      expect(decision).toMatchObject({ action: "park", restarts: 0 });
      const parked = latestLane(store, "GH-417");
      expect(parked).toMatchObject({
        state: "parked",
        executionIdentity: identityOf("GH-417", 6000, 5_000, root),
      });
      expect(JSON.stringify(parked)).not.toContain('"state":"failed"');
      expect(rec.restarts.size).toBe(0);
      expect(rec.questions).toEqual([]);

      const staleMs = nowMs + 90_000 + 1_000;
      const staleIso = new Date(staleMs).toISOString();
      const blocked = claimQueueLease(store, {
        ref: "GH-418",
        holder: "dispatch",
        runner: "dispatch",
        weightClass: "standard",
        nowIso: staleIso,
        nowMs: staleMs,
        fenceToken: "claim-gh418-blocked",
        noRenewal: true,
        lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
      });
      expect(blocked.ok).toBe(false);
      if (!blocked.ok) {
        expect(blocked.code).toBe("queue.lease-conflict");
        expect(blocked.detail).toContain("lane-cap");
      }

      const released = releaseQueueLease(store, {
        ref: "GH-417",
        nowIso: staleIso,
        nowMs: staleMs,
        fenceToken: "release-gh417-census",
        releaseEvidence: {
          kind: "kernel-identity-absent",
          detail: "census: process group 6000 absent",
        },
      });
      expect(released.ok).toBe(true);
      const admitted = claimQueueLease(store, {
        ref: "GH-418",
        holder: "dispatch",
        runner: "dispatch",
        weightClass: "standard",
        nowIso: staleIso,
        nowMs: staleMs,
        fenceToken: "claim-gh418-admitted",
        noRenewal: true,
        lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
      });
      expect(admitted.ok).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("reconcileDaemon re-evaluates parked lanes: a census-recognised survivor reattaches", () => {
    const { root, store } = fixture();
    try {
      seed(store, "PARKED-ALIVE", {
        state: "parked",
        processId: 4300,
        executionIdentity: identityOf("PARKED-ALIVE", 7100, 7_000, root),
      });
      const rec = recovery();
      const reconciled = reconcileDaemon({
        store,
        fenceToken: "recon-ac09-parked-reattach",
        instanceId: "instance-ac09-parked-reattach",
        nowIso: NOW,
        restartBound: 3,
        reconcileMaxLanes: 200,
        recover: rec.port,
        evidence: () => ({
          census: {
            observable: true,
            processGroupId: 7100,
            members: [{ pid: 7300, processGroupId: 7100, processStartMs: 7_000 }],
          },
        }),
      });
      expect(reconciled.ok).toBe(true);
      if (!reconciled.ok) return;
      expect(reconciled.decisions.find((entry) => entry.ref === "PARKED-ALIVE")).toMatchObject({
        action: "reattach",
        classification: "alive",
      });
      expect(latestLane(store, "PARKED-ALIVE")).toMatchObject({ state: "delivering" });
    } finally {
      removeRoot(root);
    }
  });

  test("a parked lane whose process group is verifiably gone terminates and releases capacity with kernel-identity-absent evidence", () => {
    const { root, store } = fixture();
    const repo = "github.com/acme/reconcile";
    const nowMs = Date.parse(NOW);
    try {
      for (const ref of ["GH-417", "GH-418"]) {
        expect(
          declareQueueEntry(store, {
            ref,
            repository: repo,
            repositoryRoot: "/work/widgets",
            priority: 1,
            recordedAt: NOW,
            fenceToken: `seed-entry-${ref}`,
          }).ok,
        ).toBe(true);
      }
      seed(store, "GH-417", {
        state: "parked",
        processId: 4300,
        executionIdentity: identityOf("GH-417", 7000, 6_000, root),
      });
      expect(
        claimQueueLease(store, {
          ref: "GH-417",
          holder: "dispatch",
          runner: "dispatch",
          weightClass: "standard",
          nowIso: NOW,
          nowMs,
          fenceToken: "claim-parked-gh417",
          noRenewal: true,
          lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
        }).ok,
      ).toBe(true);
      const rec = recovery();
      const reconciled = reconcileDaemon({
        store,
        fenceToken: "recon-ac09-parked-absent",
        instanceId: "instance-ac09-parked-absent",
        nowIso: NOW,
        restartBound: 3,
        reconcileMaxLanes: 200,
        recover: rec.port,
        evidence: () => ({
          census: { observable: true, processGroupId: 7000, members: [] },
        }),
      });
      expect(reconciled.ok).toBe(true);
      if (!reconciled.ok) return;
      expect(reconciled.decisions.find((entry) => entry.ref === "GH-417")).toMatchObject({
        action: "terminal-failed",
        reason: "process-group-absent",
        classification: "interrupted",
        releaseEvidence: { kind: "kernel-identity-absent" },
      });
      expect(latestLane(store, "GH-417")).toMatchObject({
        state: "failed",
        executionIdentity: identityOf("GH-417", 7000, 6_000, root),
      });
      const leases = readQueueLeases(store);
      expect(leases.ok).toBe(true);
      if (leases.ok) {
        const latest = leases.records.filter((record) => record.ref === "GH-417").at(-1);
        expect(latest?.operation).toBe("released");
        expect(latest?.releaseEvidence?.[0]?.kind).toBe("kernel-identity-absent");
      }
      expect(rec.questions).toEqual([]);
      expect(rec.exhausted).toEqual([]);
      const admitted = claimQueueLease(store, {
        ref: "GH-418",
        holder: "dispatch",
        runner: "dispatch",
        weightClass: "standard",
        nowIso: NOW,
        nowMs,
        fenceToken: "claim-gh418-after-parked-release",
        noRenewal: true,
        lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
      });
      expect(admitted.ok).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("a live leader pid with a mismatched btime-derived identity parks the lane and keeps capacity quarantined", () => {
    const { root, store } = fixture();
    const repo = "github.com/acme/reconcile";
    const nowMs = Date.parse(NOW);
    try {
      for (const ref of ["GH-417", "GH-418"]) {
        expect(
          declareQueueEntry(store, {
            ref,
            repository: repo,
            repositoryRoot: "/work/widgets",
            priority: 1,
            recordedAt: NOW,
            fenceToken: `seed-entry-${ref}`,
          }).ok,
        ).toBe(true);
      }
      seed(store, "GH-417", {
        state: "delivering",
        processId: 4300,
        executionIdentity: identityOf("GH-417", 7000, 6_000, root),
      });
      expect(
        claimQueueLease(store, {
          ref: "GH-417",
          holder: "dispatch",
          runner: "dispatch",
          weightClass: "standard",
          nowIso: NOW,
          nowMs,
          fenceToken: "claim-mismatch-gh417",
          noRenewal: true,
          lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
        }).ok,
      ).toBe(true);
      const rec = recovery();
      const reconciled = reconcileDaemon({
        store,
        fenceToken: "recon-ac10-leader-mismatch",
        instanceId: "instance-ac10-leader-mismatch",
        nowIso: NOW,
        restartBound: 3,
        reconcileMaxLanes: 200,
        recover: rec.port,
        evidence: () => ({
          // The leader pid is still a live member of the group, but the
          // btime-derived start identity shifted as if an NTP step occurred.
          census: {
            observable: true,
            processGroupId: 7000,
            members: [{ pid: 4300, processGroupId: 7000, processStartMs: 6_500 }],
          },
        }),
      });
      expect(reconciled.ok).toBe(true);
      if (!reconciled.ok) return;
      const decision = reconciled.decisions.find((entry) => entry.ref === "GH-417");
      expect(decision).toMatchObject({ action: "park", restarts: 0 });
      expect(decision?.action).not.toBe("terminal-failed");
      expect(decision?.releaseEvidence).toBeUndefined();
      expect(latestLane(store, "GH-417")).toMatchObject({
        state: "parked",
        processId: 4300,
        executionIdentity: identityOf("GH-417", 7000, 6_000, root),
      });
      const leases = readQueueLeases(store);
      expect(leases.ok).toBe(true);
      if (leases.ok) {
        const latest = leases.records.filter((record) => record.ref === "GH-417").at(-1);
        expect(latest?.operation).not.toBe("released");
      }
      const blocked = claimQueueLease(store, {
        ref: "GH-418",
        holder: "dispatch",
        runner: "dispatch",
        weightClass: "standard",
        nowIso: NOW,
        nowMs,
        fenceToken: "claim-gh418-after-mismatch",
        noRenewal: true,
        lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
      });
      expect(blocked.ok).toBe(false);
      if (!blocked.ok) expect(blocked.detail).toContain("lane-cap");
      expect(rec.restarts.size).toBe(0);
      expect(rec.questions).toEqual([]);
    } finally {
      removeRoot(root);
    }
  });

  test("a service-manager report that the unit process is gone terminates the lane and releases capacity with service-manager-report evidence", () => {
    const { root, store } = fixture();
    const repo = "github.com/acme/reconcile";
    const nowMs = Date.parse(NOW);
    try {
      for (const ref of ["GH-417", "GH-418"]) {
        expect(
          declareQueueEntry(store, {
            ref,
            repository: repo,
            repositoryRoot: "/work/widgets",
            priority: 1,
            recordedAt: NOW,
            fenceToken: `seed-entry-${ref}`,
          }).ok,
        ).toBe(true);
      }
      seed(store, "GH-417", {
        state: "parked",
        processId: 4400,
        executionIdentity: identityOf("GH-417", 7200, 8_000, root),
      });
      expect(
        claimQueueLease(store, {
          ref: "GH-417",
          holder: "dispatch",
          runner: "dispatch",
          weightClass: "standard",
          nowIso: NOW,
          nowMs,
          fenceToken: "claim-sm-gh417",
          noRenewal: true,
          lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
        }).ok,
      ).toBe(true);
      const rec = recovery();
      const reconciled = reconcileDaemon({
        store,
        fenceToken: "recon-ac10-service-manager",
        instanceId: "instance-ac10-service-manager",
        nowIso: NOW,
        restartBound: 3,
        reconcileMaxLanes: 200,
        recover: rec.port,
        evidence: () => ({
          serviceManagerReport: {
            confirmedGone: true,
            detail: "unit-inactive:main-pid-0",
          },
        }),
      });
      expect(reconciled.ok).toBe(true);
      if (!reconciled.ok) return;
      expect(reconciled.decisions.find((entry) => entry.ref === "GH-417")).toMatchObject({
        action: "terminal-failed",
        reason: "service-manager-process-gone",
        releaseEvidence: { kind: "service-manager-report" },
      });
      expect(latestLane(store, "GH-417")).toMatchObject({ state: "failed" });
      const leases = readQueueLeases(store);
      expect(leases.ok).toBe(true);
      if (leases.ok) {
        const latest = leases.records.filter((record) => record.ref === "GH-417").at(-1);
        expect(latest?.operation).toBe("released");
        expect(latest?.releaseEvidence?.[0]?.kind).toBe("service-manager-report");
      }
      const admitted = claimQueueLease(store, {
        ref: "GH-418",
        holder: "dispatch",
        runner: "dispatch",
        weightClass: "standard",
        nowIso: NOW,
        nowMs,
        fenceToken: "claim-gh418-after-sm-release",
        noRenewal: true,
        lane: { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 },
      });
      expect(admitted.ok).toBe(true);
    } finally {
      removeRoot(root);
    }
  });
});
