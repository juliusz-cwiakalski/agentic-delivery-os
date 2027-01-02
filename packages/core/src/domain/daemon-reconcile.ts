/**
 * The pure startup-reconciliation classification engine (GH-238 F-8; DM-3,
 * DM-4; AC-F8-1..AC-F8-3; Appendix H steps 3-8).
 *
 * For every in-flight lane, classify exactly once from injected artifact
 * evidence: alive (observable), interrupted (gone with no failure record), or
 * crashed (failure recorded). Insufficient evidence is held and re-evaluated,
 * never guessed. The engine uses the delivered restart-budget gate and invents
 * no second counter.
 */
import type { DaemonLaneClassification, DaemonLaneRecord, QueueParkRecord } from "#contracts";
import type { DaemonLaneExecutionIdentity, DaemonProcessGroupCensus } from "../contracts/daemon.js";
import { type PeakConditionLookup, runPeakResume } from "./daemon-peak-pause.js";

export type DaemonPresentedLaunch = {
  readonly launchToken: string;
  readonly processGroupId?: number;
  readonly processStartMs?: number;
  readonly vouchedByLauncher: boolean;
};

export type DaemonLaneReleaseEvidence = {
  readonly kind: "kernel-identity-absent" | "service-manager-report";
  readonly detail?: string;
};

export type DaemonLaneEvidence = {
  readonly ref: string;
  readonly lane: DaemonLaneRecord;
  /** Whether the recorded operating-system process is observable. */
  readonly processObservable?: boolean;
  /** Whether the harness session is observable. */
  readonly sessionObservable?: boolean;
  /** A durable failure record's reason, when one exists. */
  readonly failureReason?: string;
  /** The last completed phase from the delivered ledger. */
  readonly lastCompletedPhase?: string;
  /** False when an evidence source is unreadable or absent. */
  readonly evidenceComplete?: boolean;
  /** GH-417: the launcher's census of the process group it started. */
  readonly census?: DaemonProcessGroupCensus;
  /** GH-417: a re-presented launch the launcher vouches (or refuses to vouch) for. */
  readonly presentedLaunch?: DaemonPresentedLaunch;
  /** GH-417: the service manager's report that the unit process is gone. */
  readonly serviceManagerReport?: {
    readonly confirmedGone: boolean;
    readonly detail?: string;
  };
};

export type DaemonLaneDecision = {
  readonly ref: string;
  readonly classification?: DaemonLaneClassification;
  readonly action: "reattach" | "resume" | "hold" | "terminal-failed" | "park";
  readonly restarts: number;
  readonly nextRestartOrdinal?: number;
  readonly resumeFromPhase?: string;
  readonly reason?: "evidence-insufficient" | "restart-budget-exhausted" | string;
  readonly failureReason?: string;
  /** GH-417: the evidence kind that accounts for a gone process and releases capacity. */
  readonly releaseEvidence?: DaemonLaneReleaseEvidence;
};

const executionStartMs = (identity: DaemonLaneExecutionIdentity): number | undefined =>
  identity.leaderProcessStartMs ?? identity.leaderStartMs ?? identity.processStartMs;

/**
 * GH-417 AC-09: a survivor is census-recognised only when the launcher's census
 * of the process group it started contains a member whose kernel process start
 * identity matches the recorded leader identity.
 */
const isCensusRecognizedSurvivor = (
  identity: DaemonLaneExecutionIdentity,
  census: DaemonProcessGroupCensus | undefined,
): boolean => {
  if (census === undefined || !census.observable) return false;
  if (identity.processGroupId === undefined) return false;
  if (census.processGroupId !== identity.processGroupId) return false;
  const expectedStartMs = executionStartMs(identity);
  if (expectedStartMs === undefined) return false;
  return census.members.some((member) => {
    if (member.processGroupId !== undefined && member.processGroupId !== identity.processGroupId) {
      return false;
    }
    return member.processStartMs !== undefined && member.processStartMs === expectedStartMs;
  });
};

/**
 * GH-417 AC-10: the launcher's census proves the recorded process identity gone
 * only when the census is observable for that exact group, the recorded leader
 * pid is absent from the group's members and no member still carries the
 * recorded leader kernel start identity. The recorded identity derives from
 * `/proc/stat` `btime` plus raw start ticks, and `btime` is recomputed from
 * uptime on every read, so an NTP step or slew can shift the derived wall
 * value while the leader is still live: a present leader pid with a mismatched
 * start identity is uncertainty and parks the lane, never proof of death.
 * Absence of capability is not evidence of death either.
 */
const censusProvesProcessAbsent = (
  identity: DaemonLaneExecutionIdentity,
  leaderPid: number | undefined,
  census: DaemonProcessGroupCensus | undefined,
): boolean => {
  if (census === undefined || !census.observable) return false;
  if (identity.processGroupId === undefined) return false;
  if (census.processGroupId !== identity.processGroupId) return false;
  if (leaderPid === undefined || !Number.isInteger(leaderPid) || leaderPid <= 0) return false;
  if (census.members.some((member) => member.pid === leaderPid)) return false;
  const expectedStartMs = executionStartMs(identity);
  if (expectedStartMs === undefined) return false;
  return !census.members.some((member) => {
    if (member.processGroupId !== undefined && member.processGroupId !== identity.processGroupId) {
      return false;
    }
    return member.processStartMs !== undefined && member.processStartMs === expectedStartMs;
  });
};

const isVouchedPresentedLaunch = (
  identity: DaemonLaneExecutionIdentity,
  presented: DaemonPresentedLaunch | undefined,
): boolean => {
  if (
    presented === undefined ||
    !presented.vouchedByLauncher ||
    presented.launchToken !== identity.launchToken
  ) {
    return false;
  }
  if (identity.processGroupId !== undefined || presented.processGroupId !== undefined) {
    if (identity.processGroupId === undefined || presented.processGroupId === undefined) {
      return false;
    }
    if (presented.processGroupId !== identity.processGroupId) return false;
  }
  const expectedStartMs = executionStartMs(identity);
  if (expectedStartMs === undefined || presented.processStartMs === undefined) return false;
  return presented.processStartMs === expectedStartMs;
};

const nextPhase = (phase: string | undefined): string | undefined => {
  if (phase === undefined || !/^\d+$/u.test(phase)) return undefined;
  return String(Number.parseInt(phase, 10) + 1);
};

/**
 * Classify one lane and decide its action. `restarts` is the durable count from
 * the delivered economics records; `bound` is the resolved restart budget.
 */
export const decideDaemonLane = (input: {
  readonly evidence: DaemonLaneEvidence;
  readonly restarts: number;
  readonly bound: number;
}): DaemonLaneDecision => {
  const { evidence } = input;
  const identity = evidence.lane.executionIdentity;
  if (identity !== undefined) {
    const recognised =
      isCensusRecognizedSurvivor(identity, evidence.census) ||
      isVouchedPresentedLaunch(identity, evidence.presentedLaunch);
    if (recognised) {
      return {
        ref: evidence.ref,
        classification: "alive",
        action: "reattach",
        restarts: input.restarts,
      };
    }
    const classification: DaemonLaneClassification =
      evidence.failureReason !== undefined ? "crashed" : "interrupted";
    if (censusProvesProcessAbsent(identity, evidence.lane.processId, evidence.census)) {
      return {
        ref: evidence.ref,
        classification,
        action: "terminal-failed",
        restarts: input.restarts,
        reason: "process-group-absent",
        releaseEvidence: {
          kind: "kernel-identity-absent",
          detail: `census: process group ${String(identity.processGroupId)} leader absent`,
        },
        ...(evidence.failureReason === undefined ? {} : { failureReason: evidence.failureReason }),
      };
    }
    if (evidence.serviceManagerReport?.confirmedGone === true) {
      return {
        ref: evidence.ref,
        classification,
        action: "terminal-failed",
        restarts: input.restarts,
        reason: "service-manager-process-gone",
        releaseEvidence: {
          kind: "service-manager-report",
          detail:
            evidence.serviceManagerReport.detail ??
            `service manager reports process ${String(identity.processGroupId ?? identity.launchToken)} gone`,
        },
        ...(evidence.failureReason === undefined ? {} : { failureReason: evidence.failureReason }),
      };
    }
    return {
      ref: evidence.ref,
      action: "park",
      restarts: input.restarts,
    };
  }
  const known =
    evidence.evidenceComplete !== false &&
    (evidence.processObservable !== undefined ||
      evidence.sessionObservable !== undefined ||
      evidence.failureReason !== undefined);
  if (!known) {
    return {
      ref: evidence.ref,
      action: "hold",
      restarts: input.restarts,
      reason: "evidence-insufficient",
    };
  }
  const observable = evidence.processObservable === true || evidence.sessionObservable === true;
  const classification: DaemonLaneClassification = observable
    ? "alive"
    : evidence.failureReason !== undefined
      ? "crashed"
      : "interrupted";
  if (classification === "alive") {
    return {
      ref: evidence.ref,
      classification,
      action: "reattach",
      restarts: input.restarts,
    };
  }
  if (input.restarts >= input.bound) {
    return {
      ref: evidence.ref,
      classification,
      action: "terminal-failed",
      restarts: input.restarts,
      reason: "restart-budget-exhausted",
      ...(evidence.failureReason === undefined ? {} : { failureReason: evidence.failureReason }),
    };
  }
  const resumeFromPhase = nextPhase(evidence.lastCompletedPhase);
  return {
    ref: evidence.ref,
    classification,
    action: "resume",
    restarts: input.restarts,
    nextRestartOrdinal: input.restarts + 1,
    ...(resumeFromPhase === undefined ? {} : { resumeFromPhase }),
    ...(evidence.failureReason === undefined ? {} : { failureReason: evidence.failureReason }),
  };
};

/**
 * The daemon-start park recovery (GH-557 AC-04/AC-05).
 *
 * A daemon that starts after a maintenance window's declared end resumes the
 * lanes it finds parked for that window through the delivered recovery pass
 * (`runPeakResume`'s routing: a `preserved` episode on the session resume path,
 * a `session-state-not-preserved` episode through the interrupted-lane
 * recovery), and closes each recovered episode with exactly one
 * `delivery.resumed` frame carrying `resumedBy: daemon-recovery`. Every
 * automatic path — this one included — skips an `owner-hold` park byte-unchanged
 * and appends nothing: only the operator's explicit resume closes one.
 */
export type DaemonStartParkRecoveryPorts = {
  readonly parks: readonly QueueParkRecord[];
  readonly nowMs: number;
  readonly nowIso: () => string;
  readonly holdActive: boolean;
  readonly conditionsFor?: PeakConditionLookup;
  readonly sessionRefOf: (ref: string) => string | undefined;
  readonly branchOf: () => string;
  readonly restartCountOf: (ref: string) => number;
  readonly restartBound: () => number;
  readonly economicsOf: (ref: string) => {
    readonly prefillCost: number | null;
    readonly uniqueProgress: number | null;
  };
  readonly recoveryAdmission?: "budget-only" | "budget-and-economics";
  readonly appendRecovery: (record: QueueParkRecord) => boolean;
  /**
   * GH-557 RFIND-37: whether a live lease is held for the ref by an owning
   * invocation that is still waiting on its park. A held ref is skipped before
   * the resume selection: the owner owns the resume and closes the episode,
   * so the daemon-start pass writes nothing for that ref.
   */
  readonly leaseHeldFor?: (ref: string) => boolean;
  /** The composition's close-frame producer; absent keeps the recovery append. */
  readonly appendResumeFrame?: (input: {
    readonly record: QueueParkRecord;
    readonly resumedBy: "daemon-recovery";
  }) => void;
  readonly resumeSession: (input: {
    readonly ref: string;
    readonly sessionRef: string;
    readonly branch: string;
  }) => Promise<boolean>;
  readonly reenterLane: (input: {
    readonly ref: string;
    readonly ordinal: number;
  }) => Promise<boolean>;
  readonly escalateExhaustion: (input: { readonly ref: string; readonly code: string }) => void;
};

export const runDaemonStartParkRecovery = async (
  input: DaemonStartParkRecoveryPorts,
): Promise<{
  readonly resumed: readonly string[];
  readonly recovered: readonly string[];
  /** The refs whose standing park is an `owner-hold` and stayed byte-unchanged. */
  readonly skippedOwnerHold: readonly string[];
  /** The refs skipped because an owning invocation still holds a live lease. */
  readonly skippedLeaseHeld: readonly string[];
}> => {
  // The owner-hold refs are named for the reconciliation report and never
  // enter the resume selection: `decidePeakResumes` considers only the
  // window-ended lane-episode causes (peak-window, quota-exhausted,
  // maintenance).
  const skippedOwnerHold: string[] = [];
  const latestByRef = new Map<string, QueueParkRecord>();
  for (const record of input.parks) {
    if (record.recoveryState !== "parked" && record.recoveryState !== "clear-observed") continue;
    const latest = latestByRef.get(record.ref);
    if (latest === undefined || Date.parse(latest.recordedAt) <= Date.parse(record.recordedAt)) {
      latestByRef.set(record.ref, record);
    }
  }
  for (const record of latestByRef.values()) {
    if (record.cause === "owner-hold") skippedOwnerHold.push(record.ref);
  }
  // RFIND-37: a ref whose owning invocation holds a live lease is left to that
  // owner; the daemon-start pass never selects it and writes nothing for it.
  const skippedLeaseHeld: string[] = [];
  if (input.leaseHeldFor !== undefined) {
    const seen = new Set<string>();
    for (const record of input.parks) {
      if (seen.has(record.ref)) continue;
      seen.add(record.ref);
      if (input.leaseHeldFor(record.ref)) skippedLeaseHeld.push(record.ref);
    }
  }
  const heldRefs = new Set(skippedLeaseHeld);
  const eligibleParks =
    heldRefs.size === 0 ? input.parks : input.parks.filter((record) => !heldRefs.has(record.ref));
  const pass = await runPeakResume({
    parks: eligibleParks,
    nowMs: input.nowMs,
    nowIso: input.nowIso,
    holdActive: input.holdActive,
    ...(input.conditionsFor === undefined ? {} : { conditionsFor: input.conditionsFor }),
    sessionRefOf: input.sessionRefOf,
    branchOf: input.branchOf,
    restartCountOf: input.restartCountOf,
    restartBound: input.restartBound,
    economicsOf: input.economicsOf,
    ...(input.recoveryAdmission === undefined
      ? {}
      : { recoveryAdmission: input.recoveryAdmission }),
    appendRecovery: input.appendRecovery,
    resumeSession: input.resumeSession,
    reenterLane: input.reenterLane,
    escalateExhaustion: input.escalateExhaustion,
  });
  for (const record of pass.recoveredRecords) {
    input.appendResumeFrame?.({ record, resumedBy: "daemon-recovery" });
  }
  return {
    resumed: pass.resumed,
    recovered: pass.recovered,
    skippedOwnerHold,
    skippedLeaseHeld,
  };
};
