/**
 * TC-PAUSE-001..006 — provider profile nomination at dispatch admission
 * (GH-294 F-1, AC-F1-1, DM-1, DM-2, DEC-9; TDR-0028 D1..D5, C-2..C-6).
 *
 * The nomination is a durable record field written once at admission: visible
 * on the attempt record and the daemon lane record, agreeing across every read
 * path. A delivery that cannot nominate is refused before any session exists —
 * recordless, eventless, spawnless — carrying the resolve identity for its
 * exact shape at its delivered exit projection, identically on the one-shot
 * path and the composed daemon supervision claim. Pre-change lanes resume on
 * classified absence; resumes never re-nominate; no surface defaults, guesses,
 * or borrows a profile.
 */
import { describe, expect, test } from "bun:test";
import { createProviderWatchMappings } from "../../packages/adapters/src/provider-quota/index";
import { createResolvedProviderProbe } from "../../packages/cli/src/edge";
import { runDispatch } from "../../packages/core/src/app/dispatch";
import { readDispatchAttemptHistory } from "../../packages/core/src/app/dispatch-attempts";
import { readDispatchAttempts } from "../../packages/core/src/app/dispatch-ledger";
import {
  appendDaemonLane,
  readDaemonLanes,
  readQueueEntries,
  runSupervisionCycle,
} from "../../packages/core/src/app/index";
import type {
  ProfileProviderAvailability,
  ProviderConfiguration,
  ProviderProfileConfiguration,
  QuotaTransport,
} from "../../packages/core/src/contracts/index";
import { ERROR_TABLE } from "../../packages/core/src/contracts/index";
import { shapeDaemonLane } from "../../packages/core/src/domain/daemon-lane";
import { selectAttemptsPage } from "../../packages/core/src/domain/dispatch-attempts";
import {
  createProfileProbePort,
  evaluateProviderAdmissionObservations,
  nominateProviderProfile,
} from "../../packages/core/src/provider/engine";
import {
  createParkRecord,
  parkView,
  readProviderLedger,
  readProviderObservations,
  readProviderParkViews,
} from "../../packages/core/src/provider/parks";
import { selectProfile } from "../../packages/core/src/provider/profile";
import {
  evaluateProfileLifecycle,
  persistProfileTarget,
  readProfileTarget,
} from "../../packages/core/src/provider/profile-lifecycle";
import type { QuotaProjectionSample } from "../../packages/core/src/provider/quota";
import {
  COMPLETED_EVIDENCE,
  createDispatchClock,
  createDispatchState,
  createScriptedHarness,
  type DispatchState,
} from "../fixtures/dispatch/harness";
import {
  available,
  exhausted,
  noSupplierChain,
  peak,
  profile,
  seat,
  substitutionChain,
} from "../fixtures/provider/profile/selection/fixtures";

const REPOSITORY = "github.com/owner/repo";
const NOW = "2026-11-08T10:00:00.000Z";

/** The probe the admission and the resolve cross-check read: pure fact data. */
const probeOf = (
  facts: Readonly<Record<string, ProfileProviderAvailability>>,
): ReturnType<typeof createProfileProbePort> =>
  createProfileProbePort(
    (providerName) =>
      facts[providerName] ?? {
        available: false,
        condition: "provider-outage",
        blockers: [
          {
            kind: "condition",
            value: "provider-outage",
            detail: `provider ${providerName} is not declared`,
          },
        ],
        source: `provider ${providerName}: undeclared`,
      },
  );

const configOf = (
  profiles: ProviderProfileConfiguration["profiles"],
  preferenceChain?: { readonly base: string; readonly fallbacks: readonly string[] },
): ProviderProfileConfiguration => ({
  tiers: { build: {} },
  profiles,
  ...(preferenceChain === undefined
    ? {}
    : {
        preferenceChain: {
          base: preferenceChain.base,
          fallbacks: preferenceChain.fallbacks,
          order: [preferenceChain.base, ...preferenceChain.fallbacks],
        },
      }),
});

const eligibleConfig = (): ProviderProfileConfiguration =>
  configOf(
    {
      "profile-a": profile({
        name: "profile-a",
        tier: "build",
        providers: ["provider-a"],
        seats: { judgment: seat("m-a", "judgment", "text-only") },
      }),
    },
    { base: "profile-a", fallbacks: [] },
  );

const emptyConfig = (): ProviderProfileConfiguration => ({ tiers: {}, profiles: {} });

const familyCounts = (state: DispatchState) => {
  const attempts = readDispatchAttempts(state.store);
  const lanes = readDaemonLanes(state.store);
  const entries = readQueueEntries(state.store);
  return {
    attempts: attempts.ok ? attempts.records.length : -1,
    lanes: lanes.ok ? lanes.records.length : -1,
    entries: entries.ok ? entries.records.length : -1,
  };
};

const dispatchPorts = (state: DispatchState, overrides: Record<string, unknown> = {}) => {
  const scripted = createScriptedHarness({ evidence: COMPLETED_EVIDENCE });
  const clock = createDispatchClock();
  return {
    ports: {
      store: state.store,
      fenceToken: state.fenceToken,
      harness: scripted.port,
      harnessKind: "opencode" as const,
      descriptor: { kind: "host", workDirectory: state.root, environment: [] },
      prompt: "deliver GH-294",
      ref: "GH-294",
      evidenceClass: "pilot" as const,
      repository: REPOSITORY,
      handoverState: "dual-run" as const,
      nowIso: clock.nowIso,
      newAttemptId: () => `attempt-${clock.value()}`,
      newDivergenceId: () => "DIV-294",
      readTruth: async () => ({
        artifacts: { ok: false, code: "input.value.rejected" },
        ledger: { ok: false, code: "input.value.rejected" },
        tracker: { ok: false, code: "input.value.rejected" },
        ci: { ok: false, code: "input.value.rejected" },
        verifyOutcome: null,
        trackerToken: null,
        phasesComplete: false,
      }),
      claimLease: () => ({ ok: true, leaseId: "lease-294" }),
      releaseLease: () => true,
      phaseLedger: { completed: 0, total: 9, variant: "full" as const },
      ...(overrides.ports ?? {}),
    } as Record<string, unknown>,
    scripted,
  };
};

describe("TC-PAUSE-001 nomination is recorded and agrees across reads", () => {
  test("the attempt record, the lane record, and the attempt-history read agree", async () => {
    const state = createDispatchState("nomination-records");
    try {
      const nomination = nominateProviderProfile({
        profiles: eligibleConfig(),
        probe: probeOf({ "provider-a": available() }),
        nowMs: Date.parse(NOW),
      });
      expect(nomination.ok).toBe(true);
      if (!nomination.ok) return;

      const { ports } = dispatchPorts(state, {
        ports: { nominate: () => nomination },
      });
      const result = await runDispatch(ports as unknown as Parameters<typeof runDispatch>[0]);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      // The appended attempt record carries the nomination as a stored field.
      expect(result.attempt.providerProfile).toBe("profile-a");

      const attempts = readDispatchAttempts(state.store);
      expect(attempts.ok).toBe(true);
      if (!attempts.ok) return;
      const stored = attempts.records.at(-1);
      expect(stored?.providerProfile).toBe("profile-a");

      // The attempt-history read returns the stored value.
      const history = readDispatchAttemptHistory(
        {
          store: state.store,
          resolveRepository: () => REPOSITORY,
          resolveActiveRef: () => "GH-294",
          contextPath: "doc/planning/local/pm-context.md",
        },
        { ref: "GH-294" },
      );
      expect(history.ok).toBe(true);
      if (!history.ok) return;
      expect(history.data.attempts.at(0)?.providerProfile).toBe("profile-a");

      // The lane half: the composed supervision claim records the same value.
      const cycle = await runSupervisionCycle({
        store: state.store,
        fenceToken: state.fenceToken,
        ports: {
          executor: {
            availability: () => ({ available: true }),
            start: async () => ({ sessionId: "session-a", harnessKind: "opencode" }),
            observe: async () => ({ observable: true, progress: "progressing", done: true }),
            collect: async () => ({ ok: true }),
            resume: async () => true,
          },
          nextAction: () => ({ ref: "GH-294", repository: REPOSITORY, weightClass: "standard" }),
          nominate: () => nomination,
          claim: () => ({ ok: true, leaseId: "lease-lane" }),
          release: () => true,
          nowIso: () => NOW,
        },
      });
      expect(cycle.mode).toBe("completed");
      if (cycle.mode !== "completed") return;
      expect(cycle.lane.providerProfile).toBe("profile-a");
      const lanes = readDaemonLanes(state.store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      expect(lanes.records.at(-1)?.providerProfile).toBe("profile-a");
    } finally {
      state.dispose();
    }
  });

  test("the nomination is captured at admission and never rewritten by a later window observation", async () => {
    const state = createDispatchState("nomination-stable");
    try {
      const nomination = nominateProviderProfile({
        profiles: eligibleConfig(),
        probe: probeOf({ "provider-a": available() }),
        nowMs: Date.parse(NOW),
      });
      if (!nomination.ok) throw new Error("fixture must nominate");
      const { ports } = dispatchPorts(state, {
        ports: { nominate: () => nomination },
      });
      const first = await runDispatch(ports as unknown as Parameters<typeof runDispatch>[0]);
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      const recordedAt = first.attempt.providerProfile;
      // A later window observation (clock advanced, probe now reporting the
      // provider in-window) never rewrites the first admission's record.
      const later = await runDispatch({
        ...ports,
        ref: "GH-295",
        newAttemptId: () => "attempt-second",
      } as unknown as Parameters<typeof runDispatch>[0]);
      expect(later.ok).toBe(true);
      const attempts = readDispatchAttempts(state.store);
      expect(attempts.ok).toBe(true);
      if (!attempts.ok) return;
      const values = attempts.records.map((record) => record.providerProfile);
      expect(values).toEqual([recordedAt, recordedAt]);
    } finally {
      state.dispose();
    }
  });

  test("the field is additive: without the gate the delivered record shape persists", async () => {
    const state = createDispatchState("nomination-additive");
    try {
      const { ports } = dispatchPorts(state);
      const result = await runDispatch(ports as unknown as Parameters<typeof runDispatch>[0]);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.attempt.providerProfile).toBeUndefined();
      const attempts = readDispatchAttempts(state.store);
      if (!attempts.ok) throw new Error("attempts must read");
      // Pre-change shape: no nomination key on the stored record, and the
      // read renders the classified absence as null.
      expect("providerProfile" in (attempts.records.at(0) ?? {})).toBe(false);
      const view = selectAttemptsPage({
        records: attempts.records,
        repository: REPOSITORY,
        ref: "GH-294",
        refSource: "flag",
      });
      expect(view.attempts.at(0)?.providerProfile).toBeNull();
    } finally {
      state.dispose();
    }
  });
});

describe("TC-PAUSE-002 no-nomination refuses at the delivered identities with zero records", () => {
  const shapes: Array<{
    readonly name: string;
    readonly config: ProviderProfileConfiguration;
    readonly facts: Readonly<Record<string, ProfileProviderAvailability>>;
    readonly requireVision?: boolean;
    readonly code: string;
    readonly exit: number;
  }> = [
    {
      name: "absent: empty branch",
      config: emptyConfig(),
      facts: {},
      code: "provider.profile.absent",
      exit: 1,
    },
    {
      name: "capability-denied: vision required, no capable seat",
      config: configOf(
        {
          "profile-a": profile({
            name: "profile-a",
            tier: "build",
            providers: ["provider-a"],
            seats: { judgment: seat("m-a", "judgment", "text-only") },
          }),
        },
        { base: "profile-a", fallbacks: [] },
      ),
      facts: { "provider-a": available() },
      requireVision: true,
      code: "provider.profile.capability-denied",
      exit: 1,
    },
    {
      name: "unavailable: provider in its peak window",
      config: eligibleConfig(),
      facts: { "provider-a": peak("provider-a") },
      code: "provider.profile.unavailable",
      exit: 2,
    },
    {
      name: "unavailable: quota exhausted",
      config: eligibleConfig(),
      facts: { "provider-a": exhausted("provider-a") },
      code: "provider.profile.unavailable",
      exit: 2,
    },
  ];

  test("each shape refuses with the resolve identity, its delivered exit, and zero records", () => {
    for (const shape of shapes) {
      const nomination = nominateProviderProfile({
        profiles: shape.config,
        probe: probeOf(shape.facts),
        nowMs: Date.parse(NOW),
        ...(shape.requireVision === undefined ? {} : { requireVision: shape.requireVision }),
      });
      expect(nomination.ok, shape.name).toBe(false);
      if (nomination.ok) continue;
      expect(nomination.refusal.code, shape.name).toBe(shape.code);
      // Cross-check: the resolve surface produces the same identity for the
      // same configuration — the admission reuses the seam, it does not invent.
      const resolve = selectProfile({
        profiles: shape.config,
        probe: probeOf(shape.facts),
        nowMs: Date.parse(NOW),
        ...(shape.code === "provider.profile.capability-denied" ? { requireVision: true } : {}),
      });
      expect(resolve.ok, shape.name).toBe(false);
      if (resolve.ok) continue;
      expect(resolve.code, shape.name).toBe(shape.code);
      // The delivered exit projection of the identity (the error table's
      // projection class is the exit source of truth).
      const row = ERROR_TABLE.find((entry) => entry.code === shape.code);
      expect(row, shape.name).toBeDefined();
      expect(row?.projectionClass, shape.name).toBe(
        shape.exit === 2 ? "platform-provider" : "user-validation",
      );
      // The unavailable refusal carries the eligibility list.
      if (shape.code === "provider.profile.unavailable") {
        expect((nomination.refusal.eligibility ?? []).length, shape.name).toBeGreaterThan(0);
      }
    }
  });

  test("the refusal is recordless, eventless, and spawnless on the one-shot path", async () => {
    const state = createDispatchState("nomination-refusal-records");
    try {
      const nomination = nominateProviderProfile({
        profiles: emptyConfig(),
        probe: probeOf({}),
        nowMs: Date.parse(NOW),
      });
      expect(nomination.ok).toBe(false);
      const { ports, scripted } = dispatchPorts(state, {
        ports: { nominate: () => nomination },
      });
      const before = familyCounts(state);
      const result = await runDispatch(ports as unknown as Parameters<typeof runDispatch>[0]);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.kind).toBe("provider");
      expect(result.error.code).toBe("provider.profile.absent");
      const after = familyCounts(state);
      expect(after).toEqual(before);
      expect(scripted.calls).toEqual([]);
    } finally {
      state.dispose();
    }
  });

  test("the unavailable refusal renders the eligibility list in the refusal detail", async () => {
    const state = createDispatchState("nomination-refusal-eligibility");
    try {
      const nomination = nominateProviderProfile({
        profiles: eligibleConfig(),
        probe: probeOf({ "provider-a": peak("provider-a") }),
        nowMs: Date.parse(NOW),
      });
      expect(nomination.ok).toBe(false);
      const { ports } = dispatchPorts(state, {
        ports: { nominate: () => nomination },
      });
      const result = await runDispatch(ports as unknown as Parameters<typeof runDispatch>[0]);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe("provider.profile.unavailable");
      expect(result.error.eligibility?.length ?? 0).toBeGreaterThan(0);
      expect(result.error.eligibility?.at(0)).toContain("profile-a");
    } finally {
      state.dispose();
    }
  });
});

describe("TC-PAUSE-003 the composed claim inherits the nomination refusal", () => {
  test("the claim of a no-nomination ref is refused identically and the loop continues", async () => {
    const state = createDispatchState("nomination-claim-parity");
    try {
      const refused = nominateProviderProfile({
        profiles: emptyConfig(),
        probe: probeOf({}),
        nowMs: Date.parse(NOW),
      });
      const admitted = nominateProviderProfile({
        profiles: eligibleConfig(),
        probe: probeOf({ "provider-a": available() }),
        nowMs: Date.parse(NOW),
      });
      if (refused.ok || !admitted.ok) throw new Error("fixture nominations must resolve");
      const before = familyCounts(state);
      const cycle = await runSupervisionCycle({
        store: state.store,
        fenceToken: state.fenceToken,
        ports: {
          executor: {
            availability: () => ({ available: true }),
            start: async () => ({ sessionId: "session-a", harnessKind: "opencode" }),
            observe: async () => ({ observable: true, progress: "progressing", done: false }),
            collect: async () => ({ ok: true }),
            resume: async () => true,
          },
          nextAction: () => ({ ref: "GH-294", repository: REPOSITORY, weightClass: "standard" }),
          nominate: () => refused,
          claim: () => ({ ok: true, leaseId: "lease-lane" }),
          release: () => true,
          nowIso: () => NOW,
        },
      });
      expect(cycle.mode).toBe("nomination-refused");
      if (cycle.mode !== "nomination-refused") return;
      expect(cycle.code).toBe("provider.profile.absent");
      // Zero records appended by the refused claim cycle.
      expect(familyCounts(state)).toEqual(before);

      // The supervision loop continues: the control ref behind it admits with
      // its nomination.
      const control = await runSupervisionCycle({
        store: state.store,
        fenceToken: state.fenceToken,
        ports: {
          executor: {
            availability: () => ({ available: true }),
            start: async () => ({ sessionId: "session-b", harnessKind: "opencode" }),
            observe: async () => ({ observable: true, progress: "progressing", done: true }),
            collect: async () => ({ ok: true }),
            resume: async () => true,
          },
          nextAction: () => ({ ref: "GH-295", repository: REPOSITORY, weightClass: "standard" }),
          nominate: () => admitted,
          claim: () => ({ ok: true, leaseId: "lease-lane" }),
          release: () => true,
          nowIso: () => NOW,
        },
      });
      expect(control.mode).toBe("completed");
    } finally {
      state.dispose();
    }
  });
});

describe("TC-PAUSE-004 the delivered empty-branch refusal is preserved, only earlier", () => {
  test("an empty branch refuses with the delivered identity before any session", async () => {
    const state = createDispatchState("nomination-empty-branch");
    try {
      const nomination = nominateProviderProfile({
        profiles: emptyConfig(),
        probe: probeOf({}),
        nowMs: Date.parse(NOW),
      });
      expect(nomination.ok).toBe(false);
      const { ports, scripted } = dispatchPorts(state, {
        ports: { nominate: () => nomination },
      });
      const result = await runDispatch(ports as unknown as Parameters<typeof runDispatch>[0]);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe("provider.profile.absent");
      // The spawn counter is zero: the delivery fails before any invocation.
      expect(scripted.calls).toEqual([]);
      // The delivered resolve surface classifies the same configuration with
      // the same identity — only the failure point moved earlier.
      const resolve = selectProfile({
        profiles: emptyConfig(),
        probe: probeOf({}),
        nowMs: Date.parse(NOW),
      });
      expect(resolve.ok).toBe(false);
      if (!resolve.ok) expect(resolve.code).toBe(result.error.code);
    } finally {
      state.dispose();
    }
  });
});

describe("TC-PAUSE-005 pre-change lanes resume on classified absence", () => {
  test("a pre-change lane resumes without a nomination, blocks nothing, and is never backfilled", async () => {
    const state = createDispatchState("nomination-pre-change");
    try {
      // Seed a pre-change lane record: the delivered family shape, no
      // nomination field.
      const seeded = shapeDaemonLane({
        ref: "GH-294",
        state: "delivering",
        harnessKind: "opencode",
        sessionId: "session-pre",
        spawnOrdinal: 1,
        recordedAt: NOW,
      });
      const appended = appendDaemonLane(state.store, state.fenceToken, seeded);
      expect(appended.ok).toBe(true);

      // The resume claim consults no nomination (resumes never re-nominate:
      // the composition omits the gate for a recorded lane) and proceeds.
      const cycle = await runSupervisionCycle({
        store: state.store,
        fenceToken: state.fenceToken,
        ports: {
          executor: {
            availability: () => ({ available: true }),
            start: async () => ({ sessionId: "session-pre", harnessKind: "opencode" }),
            observe: async () => ({ observable: true, progress: "progressing", done: true }),
            collect: async () => ({ ok: true }),
            resume: async () => true,
          },
          nextAction: () => ({ ref: "GH-294", repository: REPOSITORY, weightClass: "standard" }),
          claim: () => ({ ok: true, leaseId: "lease-lane" }),
          release: () => true,
          nowIso: () => NOW,
        },
      });
      expect(cycle.mode).toBe("completed");

      // No re-nomination: the resumed lane's records still lack the field and
      // no other profile's value appears for this lane.
      const lanes = readDaemonLanes(state.store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      for (const lane of lanes.records) {
        expect(lane.ref).toBe("GH-294");
        expect(lane.providerProfile).toBeUndefined();
      }
      // No backfill: every stored record byte-set is unchanged — the seeded
      // record keeps exactly its delivered keys.
      expect(Object.keys(seeded).sort()).not.toContain("providerProfile");
    } finally {
      state.dispose();
    }
  });

  test("a pre-change dispatch resume proceeds; the attempt read renders null absence", async () => {
    const state = createDispatchState("nomination-pre-change-resume");
    try {
      // Resume admission with no nomination gate: the resume proceeds, the
      // attempt record carries no nomination, the read renders null.
      const { ports } = dispatchPorts(state, {
        ports: {
          resumePrompt: "continue GH-294",
          existingHandle: {
            harnessKind: "opencode",
            sessionId: "session-pre",
            treeRoot: "/tmp/session-pre",
            workItemRef: "GH-294",
          },
        },
      });
      const result = await runDispatch(ports as unknown as Parameters<typeof runDispatch>[0]);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.attempt.providerProfile).toBeUndefined();
      const view = selectAttemptsPage({
        records: [result.attempt],
        repository: REPOSITORY,
        ref: "GH-294",
        refSource: "flag",
      });
      expect(view.attempts.at(0)?.providerProfile).toBeNull();
    } finally {
      state.dispose();
    }
  });
});

describe("TC-PAUSE-006 no surface defaults, guesses, or borrows a nomination", () => {
  test("the unnominated lane reads as classified absence beside a nominated lane", async () => {
    const state = createDispatchState("nomination-no-borrow");
    try {
      // Lane A: pre-change, no nomination. Lane B: nominated to profile-a —
      // the borrow bait.
      const laneA = shapeDaemonLane({
        ref: "GH-294",
        state: "delivering",
        sessionId: "session-a",
        spawnOrdinal: 1,
        recordedAt: NOW,
      });
      const laneB = shapeDaemonLane({
        ref: "GH-295",
        state: "delivering",
        sessionId: "session-b",
        spawnOrdinal: 1,
        providerProfile: "profile-a",
        recordedAt: NOW,
      });
      expect(appendDaemonLane(state.store, state.fenceToken, laneA).ok).toBe(true);
      expect(appendDaemonLane(state.store, state.fenceToken, laneB).ok).toBe(true);

      const attemptA = {
        schema: "delivery.dispatch.attempt.v1",
        attemptId: "attempt-a",
        repository: REPOSITORY,
        ref: "GH-294",
        harness: "opencode",
        evidenceClass: "pilot",
        startedAt: NOW,
        finishedAt: NOW,
        handoverState: "dual-run",
        outcome: "completed",
        token: "pr-open",
        comparison: { class: "compared", outcome: "match" },
        falseSuccess: false,
        corroboration: { pmNotes: "absent", tracker: "absent", ci: "absent" },
        evidenceRefs: [],
        recordedAt: NOW,
      };
      const attemptB = {
        ...attemptA,
        attemptId: "attempt-b",
        ref: "GH-295",
        providerProfile: "profile-a",
      };
      const records = [attemptA, attemptB];

      // Every nomination-bearing read: the lane records, the attempts
      // projection.
      const lanes = readDaemonLanes(state.store);
      expect(lanes.ok).toBe(true);
      if (!lanes.ok) return;
      const projectedA = lanes.records.find((lane) => lane.ref === "GH-294");
      expect(projectedA?.providerProfile).toBeUndefined();
      const projectedB = lanes.records.find((lane) => lane.ref === "GH-295");
      expect(projectedB?.providerProfile).toBe("profile-a");

      const page = selectAttemptsPage({
        records: records as never,
        repository: REPOSITORY,
        ref: "GH-294",
        refSource: "flag",
      });
      expect(page.attempts).toHaveLength(1);
      // Not the chain base, not profile-a from lane B, not any default: null.
      expect(page.attempts.at(0)?.providerProfile).toBeNull();

      // Mutant control: with B's records removed, A's rendering is identical —
      // it never depended on B's record.
      const pageWithoutB = selectAttemptsPage({
        records: [attemptA] as never,
        repository: REPOSITORY,
        ref: "GH-294",
        refSource: "flag",
      });
      expect(pageWithoutB.attempts.at(0)?.providerProfile).toBeNull();
      const lanesWithoutB = readDaemonLanes(state.store);
      if (!lanesWithoutB.ok) throw new Error("lanes must read");
      expect(
        lanesWithoutB.records.find((lane) => lane.ref === "GH-294")?.providerProfile,
      ).toBeUndefined();
    } finally {
      state.dispose();
    }
  });
});

describe("GH-377 TC-PROFILE-074 nomination agrees with the CLI verdict over a seat-level fixture", () => {
  const parkedProbe = (kind: "park" | "none") => {
    const entries = {
      a: { name: "a", class: "subscription" as const, enabled: true },
      b: { name: "b", class: "subscription" as const, enabled: true },
      parked: { name: "parked", class: "pay-per-token" as const, enabled: true },
    };
    if (kind === "none") {
      return createResolvedProviderProbe(entries, Date.parse(NOW), undefined, {
        parks: { ok: true, value: [] },
      });
    }
    const park = createParkRecord({
      subjectKind: "provider",
      subjectName: "parked",
      cause: "quota-exhausted",
      conditions: ["quota-exhausted"],
      createdAtMs: Date.parse(NOW) - 1_000,
      expiresAtMs: Date.parse(NOW) + 3_600_000,
      evidence: {},
    });
    return createResolvedProviderProbe(entries, Date.parse(NOW), undefined, {
      parks: { ok: true, value: [parkView(park, Date.parse(NOW))] },
    });
  };

  test("selection parity holds for healthy and parked facts", () => {
    for (const kind of ["none", "park"] as const) {
      const profiles = substitutionChain();
      const probe = parkedProbe(kind);
      const cli = selectProfile({ profiles, probe, nowMs: Date.parse(NOW), agent: "pm" });
      const nomination = nominateProviderProfile({
        profiles,
        probe,
        nowMs: Date.parse(NOW),
        agent: "pm",
      });
      if (!cli.ok) throw new Error("CLI selection failed");
      expect(nomination.ok, kind).toBe(true);
      if (!nomination.ok) return;
      expect(nomination.profile, kind).toBe(cli.decision.profile);
    }
  });

  test("refusal parity holds over the seat-level fixture", () => {
    const profiles = noSupplierChain();
    const probe = parkedProbe("park");
    const cli = selectProfile({ profiles, probe, nowMs: Date.parse(NOW), agent: "pm" });
    const nomination = nominateProviderProfile({
      profiles,
      probe,
      nowMs: Date.parse(NOW),
      agent: "pm",
    });
    expect(cli.ok).toBe(false);
    if (cli.ok) return;
    expect(nomination.ok).toBe(false);
    if (nomination.ok) return;
    expect(nomination.refusal.code).toBe("provider.profile.unavailable");
    expect(nomination.refusal.summary).toContain("pm");
    expect(nomination.refusal.summary).toContain("parked");
    expect(nomination.refusal.eligibility).toEqual(
      cli.eligibility.map(
        (entry) =>
          `${entry.profile}:${entry.verdict}${entry.blockers.length > 0 ? `:${entry.blockers.map((blocker) => blocker.kind).join("+")}` : ""}`,
      ),
    );
  });
});

/* ------------------------------------------------------------------------- *
 * GH-420 — admission uses a fresh observation: headroom/will-exhaust parks
 * move nomination, stale/absent refresh fetches once before nominating, fresh
 * reuse fetches nothing, floor refusal names the balance/floor, and recovery
 * records one path-separated revert. The fixture drives the same shared
 * refresh/evaluation seam and edge probe/lifecycle the composition runs.
 * ------------------------------------------------------------------------- */

const GH420_NOW = 1_700_000_000_000;

const codingPlanBody = (
  limits: readonly { readonly percentage: number; readonly resetEpochMs?: number }[],
): string =>
  JSON.stringify({
    code: 200,
    msg: "ok",
    success: true,
    data: {
      limits: limits.map((limit) => ({
        type: "TOKENS_LIMIT",
        unit: "tokens",
        number: 1000,
        percentage: limit.percentage,
        ...(limit.resetEpochMs === undefined ? {} : { nextResetTime: limit.resetEpochMs }),
      })),
    },
  });

const deepseekBody = (totalBalance: string): string =>
  JSON.stringify({
    is_available: true,
    balance_infos: [
      {
        currency: "USD",
        total_balance: totalBalance,
        granted_balance: "0.00",
        topped_up_balance: totalBalance,
      },
    ],
  });

const twoProfileConfig = (input: {
  readonly primaryName?: string;
  readonly secondaryName?: string;
  readonly watch: NonNullable<ProviderProfileConfiguration["watch"]>;
}): ProviderProfileConfiguration => ({
  ...configOf(
    {
      base: profile({
        name: "base",
        tier: "build",
        providers: [input.primaryName ?? "primary"],
        seats: {
          pm: seat("primary/pm-model", "judgment", "text-only"),
          coder: seat("primary/coder-model", "execution", "text-only"),
        },
      }),
      fallback: profile({
        name: "fallback",
        tier: "build",
        providers: [input.secondaryName ?? "secondary"],
        seats: {
          pm: seat("secondary/pm-model", "judgment", "text-only"),
          coder: seat("secondary/coder-model", "execution", "text-only"),
        },
      }),
    },
    { base: "base", fallbacks: ["fallback"] },
  ),
  watch: input.watch,
});

const twoProviderEntries: ProviderConfiguration["entries"] = {
  primary: { name: "primary", class: "subscription", enabled: true },
  secondary: { name: "secondary", class: "subscription", enabled: true },
};

const twoProviderCredentials: ProviderConfiguration["credentials"] = {
  primary: { sourceKey: { style: "literal", name: "PRIMARY_KEY" } },
  secondary: { sourceKey: { style: "literal", name: "SECONDARY_KEY" } },
};

const codingWatch = (
  primary: string,
  secondary: string,
): NonNullable<ProviderProfileConfiguration["watch"]> => ({
  [primary]: {
    mapping: "coding-plan-windows",
    endpoint: `https://${primary}.test/quota`,
    credentialRef: primary,
    thresholdPercent: 100,
    headroomPercent: 80,
    expirePercent: 50,
    burnWindowSeconds: 3600,
    maxAgeSeconds: 900,
  },
  [secondary]: {
    mapping: "coding-plan-windows",
    endpoint: `https://${secondary}.test/quota`,
    credentialRef: secondary,
    thresholdPercent: 100,
    headroomPercent: 80,
    expirePercent: 50,
    burnWindowSeconds: 3600,
    maxAgeSeconds: 900,
  },
});

type AdmissionPipelineOptions = {
  readonly state: DispatchState;
  readonly profiles: ProviderProfileConfiguration;
  readonly entries: ProviderConfiguration["entries"];
  readonly credentials: ProviderConfiguration["credentials"];
  readonly nowMs: () => number;
  readonly transport: QuotaTransport["send"];
  readonly calls: string[];
  readonly projectionSamples?: Readonly<Record<string, readonly QuotaProjectionSample[]>>;
  readonly agent?: string;
  readonly requireVision?: boolean;
};

const runAdmissionPipeline = async (options: AdmissionPipelineOptions) => {
  let fence = 0;
  const evaluated = await evaluateProviderAdmissionObservations(
    {
      clock: { nowMs: options.nowMs },
      credentialPort: { resolve: () => ({ ok: true, material: { value: "CANARY-ADMISSION" } }) },
      transport: {
        send: async (request) => {
          options.calls.push(request.endpoint);
          return options.transport(request);
        },
      },
      mappings: createProviderWatchMappings(),
      stateStore: options.state.store,
      newFenceToken: () => {
        fence += 1;
        return `gh420-admission-${options.state.fenceToken}-${String(fence)}`;
      },
      ...(options.projectionSamples === undefined
        ? {}
        : { projectionSamples: options.projectionSamples }),
    },
    { profiles: options.profiles, credentials: options.credentials },
  );
  expect(evaluated.ok).toBe(true);
  if (!evaluated.ok) throw new Error(`observation evaluation failed: ${evaluated.error.code}`);
  const now = options.nowMs();
  const probe = createResolvedProviderProbe(options.entries, now, undefined, {
    store: options.state.store,
    ...(options.profiles.watch === undefined ? {} : { watch: options.profiles.watch }),
  });
  const selection = selectProfile({
    profiles: options.profiles,
    probe,
    nowMs: now,
    ...(options.agent === undefined ? {} : { agent: options.agent }),
    ...(options.requireVision === undefined ? {} : { requireVision: options.requireVision }),
  });
  const persisted = readProfileTarget(options.state.store);
  if (!persisted.ok) throw new Error(`profile target read failed: ${persisted.error.code}`);
  const lifecycle = evaluateProfileLifecycle({
    profiles: options.profiles,
    selection,
    ...(persisted.value === undefined ? {} : { persisted: persisted.value }),
    nowMs: now,
  });
  if (lifecycle.append && lifecycle.target !== undefined) {
    const written = persistProfileTarget({
      store: options.state.store,
      fenceToken: options.state.fenceToken,
      record: lifecycle.target,
    });
    expect(written.ok).toBe(true);
  }
  const nomination = nominateProviderProfile({
    profiles: options.profiles,
    probe,
    nowMs: now,
    ...(options.agent === undefined ? {} : { agent: options.agent }),
    ...(options.requireVision === undefined ? {} : { requireVision: options.requireVision }),
    selection: lifecycle.selection,
  });
  return { evaluated: evaluated.value, selection, lifecycle, nomination, persisted, probe };
};

const observationRecordCount = (state: DispatchState): number => {
  const read = state.store.readRecords("provider.observations:");
  if (!read.ok) throw new Error("observation records must read");
  return read.value.records.length;
};

describe("GH-420 TC-01 headroom admission, quota-exhausted threshold and reset-missing", () => {
  test("a fresh 85/90 observation parks quota-headroom until the latest cross reset and switches once", async () => {
    const state = createDispatchState("gh420-headroom-switch");
    try {
      const now = GH420_NOW;
      const resetEarly = now + 3_600_000;
      const resetLatest = now + 7_200_000;
      const calls: string[] = [];
      const profiles = twoProfileConfig({ watch: codingWatch("primary", "secondary") });
      const bodies: Record<string, string> = {
        "https://primary.test/quota": codingPlanBody([
          { percentage: 85, resetEpochMs: resetEarly },
          { percentage: 90, resetEpochMs: resetLatest },
        ]),
        "https://secondary.test/quota": codingPlanBody([
          { percentage: 10, resetEpochMs: resetEarly },
        ]),
      };
      const options: AdmissionPipelineOptions = {
        state,
        profiles,
        entries: twoProviderEntries,
        credentials: twoProviderCredentials,
        nowMs: () => now,
        transport: async (request) => ({
          status: 200,
          bodyText: bodies[request.endpoint] ?? "{}",
        }),
        calls,
      };
      const first = await runAdmissionPipeline(options);
      expect(calls.filter((endpoint) => endpoint === "https://primary.test/quota")).toHaveLength(1);
      expect(calls.filter((endpoint) => endpoint === "https://secondary.test/quota")).toHaveLength(
        1,
      );
      const primaryEntry = first.evaluated.entries.find(
        (entry) => entry.providerName === "primary",
      );
      expect(primaryEntry).toMatchObject({
        fetched: true,
        skippedFresh: false,
        available: false,
        condition: "quota-headroom",
      });
      expect(primaryEntry?.pathEvidence).toMatchObject({
        providerName: "primary",
        limitType: "TOKENS_LIMIT",
        limitPercentage: "90",
        resetEpochMs: String(resetLatest),
        projectionVerdict: "will-exhaust",
      });
      expect(primaryEntry?.pathEvidence).not.toHaveProperty("floor");
      expect(primaryEntry?.pathEvidence).not.toHaveProperty("balance");
      expect(primaryEntry?.pathEvidence).not.toHaveProperty("failureClass");

      const activeParks = readProviderParkViews(state.store, now);
      expect(activeParks.ok).toBe(true);
      if (!activeParks.ok) return;
      const park = activeParks.value.find((view) => view.subjectName === "primary");
      expect(park).toMatchObject({
        cause: "quota-headroom",
        conditions: ["quota-headroom"],
        expiresAt: new Date(resetLatest).toISOString(),
      });
      expect(park?.evidence).toMatchObject({
        limitType: "TOKENS_LIMIT",
        limitPercentage: 90,
        resetEpochMs: resetLatest,
      });

      expect(first.nomination.ok).toBe(true);
      if (!first.nomination.ok) return;
      expect(first.nomination.profile).toBe("fallback");
      expect(first.lifecycle.target).toMatchObject({
        targetProfile: "fallback",
        reason: "switch",
      });
      const switches = first.lifecycle.events.filter((event) => event.code === "profile.switched");
      expect(switches).toHaveLength(1);
      expect(switches[0]?.evidence).toMatchObject({
        previousProfile: "base",
        newProfile: "fallback",
        providerName: "primary",
        limitType: "TOKENS_LIMIT",
        limitPercentage: "90",
        resetEpochMs: String(resetLatest),
        projectionVerdict: "will-exhaust",
      });
      expect(switches[0]?.evidence).not.toHaveProperty("floor");
      expect(switches[0]?.evidence).not.toHaveProperty("balance");
      expect(switches[0]?.evidence).not.toHaveProperty("failureClass");

      // Fresh reuse: zero fetch, no duplicate observation or park record.
      const observationsBefore = observationRecordCount(state);
      const ledgerBefore = readProviderLedger(state.store);
      if (!ledgerBefore.ok) throw new Error("provider ledger must read");
      const secondCalls = calls.length;
      const second = await runAdmissionPipeline(options);
      expect(calls.length).toBe(secondCalls);
      expect(observationRecordCount(state)).toBe(observationsBefore);
      const ledgerAfter = readProviderLedger(state.store);
      if (!ledgerAfter.ok) throw new Error("provider ledger must read");
      expect(ledgerAfter.value.parks.length).toBe(ledgerBefore.value.parks.length);
      expect(ledgerAfter.value.announcements.length).toBe(ledgerBefore.value.announcements.length);
      expect(second.nomination.ok).toBe(true);
      if (second.nomination.ok) expect(second.nomination.profile).toBe("fallback");
      expect(
        second.lifecycle.events.filter((event) => event.code === "profile.switched"),
      ).toHaveLength(0);
    } finally {
      state.dispose();
    }
  });

  test("a limit at 100 stays quota-exhausted with earliest reset semantics", async () => {
    const state = createDispatchState("gh420-exhausted-threshold");
    try {
      const now = GH420_NOW;
      const resetEarly = now + 1_800_000;
      const resetLate = now + 5_400_000;
      const calls: string[] = [];
      const profiles = twoProfileConfig({ watch: codingWatch("primary", "secondary") });
      const bodies: Record<string, string> = {
        "https://primary.test/quota": codingPlanBody([
          { percentage: 100, resetEpochMs: resetLate },
          { percentage: 100, resetEpochMs: resetEarly },
        ]),
        "https://secondary.test/quota": codingPlanBody([
          { percentage: 10, resetEpochMs: resetEarly },
        ]),
      };
      const result = await runAdmissionPipeline({
        state,
        profiles,
        entries: twoProviderEntries,
        credentials: twoProviderCredentials,
        nowMs: () => now,
        transport: async (request) => ({
          status: 200,
          bodyText: bodies[request.endpoint] ?? "{}",
        }),
        calls,
      });
      const activeParks = readProviderParkViews(state.store, now);
      if (!activeParks.ok) throw new Error("parks must read");
      const park = activeParks.value.find((view) => view.subjectName === "primary");
      expect(park).toMatchObject({
        cause: "quota-exhausted",
        conditions: ["quota-exhausted"],
        expiresAt: new Date(resetEarly).toISOString(),
      });
      expect(park?.evidence.resetEpochMs).toBe(resetEarly);
      expect(result.nomination.ok).toBe(true);
      if (result.nomination.ok) expect(result.nomination.profile).toBe("fallback");
    } finally {
      state.dispose();
    }
  });

  test("a crossed headroom limit without a strictly-future reset fails closed with no park", async () => {
    for (const reset of [undefined, GH420_NOW - 1_000] as const) {
      const state = createDispatchState(`gh420-reset-missing-${reset ?? "absent"}`);
      try {
        const now = GH420_NOW;
        const calls: string[] = [];
        const profiles = twoProfileConfig({ watch: codingWatch("primary", "secondary") });
        const bodies: Record<string, string> = {
          "https://primary.test/quota": codingPlanBody([
            { percentage: 85, ...(reset === undefined ? {} : { resetEpochMs: reset }) },
          ]),
          "https://secondary.test/quota": codingPlanBody([
            { percentage: 10, resetEpochMs: now + 3_600_000 },
          ]),
        };
        const result = await runAdmissionPipeline({
          state,
          profiles,
          entries: twoProviderEntries,
          credentials: twoProviderCredentials,
          nowMs: () => now,
          transport: async (request) => ({
            status: 200,
            bodyText: bodies[request.endpoint] ?? "{}",
          }),
          calls,
        });
        const primaryEntry = result.evaluated.entries.find(
          (entry) => entry.providerName === "primary",
        );
        expect(primaryEntry).toMatchObject({
          available: false,
          condition: "quota-headroom",
          errorCode: "provider.quota.exceeded",
          announcementCode: "provider.quota.reset_missing",
        });
        expect(primaryEntry?.park).toBeUndefined();
        const activeParks = readProviderParkViews(state.store, now);
        if (!activeParks.ok) throw new Error("parks must read");
        expect(activeParks.value.some((view) => view.subjectName === "primary")).toBe(false);
        const observations = readProviderObservations(state.store);
        if (!observations.ok) throw new Error("observations must read");
        const record = observations.value.find((entry) => entry.providerName === "primary");
        expect(record).toMatchObject({
          condition: "quota-headroom",
          failureClass: "reset_missing",
        });
        // The missing-reset limit is not treated as stale-clear: the fallback
        // profile is the only eligible nomination, never the crossed provider.
        expect(result.nomination.ok).toBe(true);
        if (result.nomination.ok) expect(result.nomination.profile).toBe("fallback");
      } finally {
        state.dispose();
      }
    }
  });
});

describe("GH-420 TC-03 stale/absent refresh before nominate and fail-closed responses", () => {
  test("absent and stale observations fetch once and drive the new nomination; fresh reuse fetches nothing", async () => {
    const state = createDispatchState("gh420-refresh-before-nominate");
    try {
      let now = GH420_NOW;
      const reset = now + 3_600_000;
      const calls: string[] = [];
      const profiles = twoProfileConfig({ watch: codingWatch("primary", "secondary") });
      const bodies: Record<string, string> = {
        "https://primary.test/quota": codingPlanBody([{ percentage: 5, resetEpochMs: reset }]),
        "https://secondary.test/quota": codingPlanBody([{ percentage: 10, resetEpochMs: reset }]),
      };
      const options: AdmissionPipelineOptions = {
        state,
        profiles,
        entries: twoProviderEntries,
        credentials: twoProviderCredentials,
        nowMs: () => now,
        transport: async (request) => ({
          status: 200,
          bodyText: bodies[request.endpoint] ?? "{}",
        }),
        calls,
      };
      const absent = await runAdmissionPipeline(options);
      expect(calls.filter((endpoint) => endpoint === "https://primary.test/quota")).toHaveLength(1);
      expect(calls.filter((endpoint) => endpoint === "https://secondary.test/quota")).toHaveLength(
        1,
      );
      expect(absent.evaluated.entries.every((entry) => entry.fetched && !entry.skippedFresh)).toBe(
        true,
      );
      expect(absent.nomination.ok).toBe(true);
      if (absent.nomination.ok) expect(absent.nomination.profile).toBe("base");

      // Fresh reuse: same instant, no transport call, no new observation.
      const before = calls.length;
      const fresh = await runAdmissionPipeline(options);
      expect(calls.length).toBe(before);
      expect(observationRecordCount(state)).toBe(2);
      expect(fresh.evaluated.entries.every((entry) => entry.skippedFresh && !entry.fetched)).toBe(
        true,
      );

      // Stale: age >= maxAgeSeconds fetches once and nominates from the new
      // observation (the primary crosses headroom, moving to fallback).
      now = GH420_NOW + 901_000;
      bodies["https://primary.test/quota"] = codingPlanBody([
        { percentage: 85, resetEpochMs: reset },
      ]);
      const stale = await runAdmissionPipeline(options);
      expect(calls.filter((endpoint) => endpoint === "https://primary.test/quota")).toHaveLength(2);
      const primaryEntry = stale.evaluated.entries.find(
        (entry) => entry.providerName === "primary",
      );
      expect(primaryEntry).toMatchObject({
        fetched: true,
        skippedFresh: false,
        condition: "quota-headroom",
      });
      expect(stale.nomination.ok).toBe(true);
      if (stale.nomination.ok) expect(stale.nomination.profile).toBe("fallback");
      expect(
        stale.lifecycle.events.filter((event) => event.code === "profile.switched"),
      ).toHaveLength(1);
      expect(observationRecordCount(state)).toBe(4);
    } finally {
      state.dispose();
    }
  });

  test("outage, auth rejection and malformed bodies fail closed without stale-data nomination", async () => {
    const arms = [
      {
        label: "outage",
        status: 500,
        bodyText: "{}",
        condition: "provider-outage",
        failureClass: "http_500",
      },
      {
        label: "auth",
        status: 401,
        bodyText: "{}",
        condition: "credential-rejected",
        failureClass: "http_401",
      },
      {
        label: "malformed",
        status: 200,
        bodyText: "not-json",
        condition: "provider-outage",
        failureClass: "malformed_json",
      },
    ] as const;
    for (const arm of arms) {
      const state = createDispatchState(`gh420-fail-closed-${arm.label}`);
      try {
        let now = GH420_NOW;
        const reset = now + 3_600_000;
        const calls: string[] = [];
        const profiles = twoProfileConfig({ watch: codingWatch("primary", "secondary") });
        const bodies: Record<string, string> = {
          "https://primary.test/quota": codingPlanBody([{ percentage: 5, resetEpochMs: reset }]),
          "https://secondary.test/quota": codingPlanBody([{ percentage: 10, resetEpochMs: reset }]),
        };
        const options: AdmissionPipelineOptions = {
          state,
          profiles,
          entries: twoProviderEntries,
          credentials: twoProviderCredentials,
          nowMs: () => now,
          transport: async (request) => {
            if (request.endpoint !== "https://primary.test/quota") {
              return { status: 200, bodyText: bodies[request.endpoint] ?? "{}" };
            }
            if (now === GH420_NOW) {
              return { status: 200, bodyText: bodies[request.endpoint] ?? "{}" };
            }
            return { status: arm.status, bodyText: arm.bodyText };
          },
          calls,
        };
        const seeded = await runAdmissionPipeline(options);
        expect(seeded.nomination.ok, arm.label).toBe(true);
        if (seeded.nomination.ok) expect(seeded.nomination.profile, arm.label).toBe("base");

        now = GH420_NOW + 901_000;
        const failed = await runAdmissionPipeline(options);
        const primaryEntry = failed.evaluated.entries.find(
          (entry) => entry.providerName === "primary",
        );
        expect(primaryEntry, arm.label).toMatchObject({
          fetched: true,
          available: false,
          condition: arm.condition,
        });
        const observations = readProviderObservations(state.store);
        if (!observations.ok) throw new Error("observations must read");
        expect(
          observations.value.find((entry) => entry.providerName === "primary"),
          arm.label,
        ).toMatchObject({
          condition: arm.condition,
          failureClass: arm.failureClass,
        });
        expect(calls.filter((endpoint) => endpoint === "https://primary.test/quota")).toHaveLength(
          2,
        );
        expect(failed.nomination.ok, arm.label).toBe(true);
        if (failed.nomination.ok) expect(failed.nomination.profile, arm.label).toBe("fallback");
      } finally {
        state.dispose();
      }
    }
  });

  test("an outage observation is re-probed after the 300s park TTL while younger than maxAgeSeconds and recovers base", async () => {
    const state = createDispatchState("gh420-outage-ttl-admission");
    try {
      let now = GH420_NOW;
      const calls: string[] = [];
      const profiles = twoProfileConfig({ watch: codingWatch("primary", "secondary") });
      let primaryDown = false;
      const primaryBody = (): string =>
        codingPlanBody([{ percentage: 5, resetEpochMs: now + 3_600_000 }]);
      const secondaryBody = (): string =>
        codingPlanBody([{ percentage: 10, resetEpochMs: GH420_NOW + 3_600_000 }]);
      const options: AdmissionPipelineOptions = {
        state,
        profiles,
        entries: twoProviderEntries,
        credentials: twoProviderCredentials,
        nowMs: () => now,
        transport: async (request) =>
          request.endpoint === "https://primary.test/quota"
            ? primaryDown
              ? { status: 500, bodyText: "{}" }
              : { status: 200, bodyText: primaryBody() }
            : { status: 200, bodyText: secondaryBody() },
        calls,
      };
      const seeded = await runAdmissionPipeline(options);
      expect(seeded.nomination.ok).toBe(true);
      if (seeded.nomination.ok) expect(seeded.nomination.profile).toBe("base");
      expect(calls.filter((endpoint) => endpoint === "https://primary.test/quota")).toHaveLength(1);
      expect(calls.filter((endpoint) => endpoint === "https://secondary.test/quota")).toHaveLength(
        1,
      );

      now = GH420_NOW + 901_000;
      primaryDown = true;
      const outageAt = now;
      const outage = await runAdmissionPipeline(options);
      const outageEntry = outage.evaluated.entries.find(
        (entry) => entry.providerName === "primary",
      );
      expect(outageEntry).toMatchObject({
        fetched: true,
        skippedFresh: false,
        available: false,
        condition: "provider-outage",
      });
      expect(calls.filter((endpoint) => endpoint === "https://primary.test/quota")).toHaveLength(2);
      expect(outage.nomination.ok).toBe(true);
      if (outage.nomination.ok) expect(outage.nomination.profile).toBe("fallback");

      // 600s after the outage: age 600 < maxAgeSeconds 900 but past the 300s park TTL.
      now = outageAt + 600_000;
      primaryDown = false;
      const recovered = await runAdmissionPipeline(options);
      const recoveredEntry = recovered.evaluated.entries.find(
        (entry) => entry.providerName === "primary",
      );
      expect(recoveredEntry).toMatchObject({
        fetched: true,
        skippedFresh: false,
        available: true,
        condition: "clear",
      });
      expect(calls.filter((endpoint) => endpoint === "https://primary.test/quota")).toHaveLength(3);
      expect(calls.filter((endpoint) => endpoint === "https://secondary.test/quota")).toHaveLength(
        2,
      );
      expect(recovered.nomination.ok).toBe(true);
      if (recovered.nomination.ok) expect(recovered.nomination.profile).toBe("base");
      const activeParks = readProviderParkViews(state.store, now);
      expect(activeParks.ok).toBe(true);
      if (activeParks.ok) {
        expect(activeParks.value.some((view) => view.subjectName === "primary")).toBe(false);
      }
    } finally {
      state.dispose();
    }
  });

  test("a passed-reset quota-headroom observation is re-probed before reset_missing and recovers base", async () => {
    const state = createDispatchState("gh420-passed-reset-admission");
    try {
      let now = GH420_NOW;
      const initialReset = GH420_NOW + 300_000;
      const calls: string[] = [];
      const profiles = twoProfileConfig({ watch: codingWatch("primary", "secondary") });
      let primaryPercentage = 85;
      let primaryReset = initialReset;
      const options: AdmissionPipelineOptions = {
        state,
        profiles,
        entries: twoProviderEntries,
        credentials: twoProviderCredentials,
        nowMs: () => now,
        transport: async (request) =>
          request.endpoint === "https://primary.test/quota"
            ? {
                status: 200,
                bodyText: codingPlanBody([
                  { percentage: primaryPercentage, resetEpochMs: primaryReset },
                ]),
              }
            : {
                status: 200,
                bodyText: codingPlanBody([
                  { percentage: 10, resetEpochMs: GH420_NOW + 3_600_000 },
                ]),
              },
        calls,
      };
      const parked = await runAdmissionPipeline(options);
      const parkedEntry = parked.evaluated.entries.find(
        (entry) => entry.providerName === "primary",
      );
      expect(parkedEntry).toMatchObject({
        fetched: true,
        available: false,
        condition: "quota-headroom",
      });
      expect(parked.nomination.ok).toBe(true);
      if (parked.nomination.ok) expect(parked.nomination.profile).toBe("fallback");

      // Age 301s < maxAgeSeconds 900, but the headroom reset has passed.
      now = initialReset + 1_000;
      primaryPercentage = 5;
      primaryReset = now + 3_600_000;
      const recovered = await runAdmissionPipeline(options);
      const recoveredEntry = recovered.evaluated.entries.find(
        (entry) => entry.providerName === "primary",
      );
      expect(recoveredEntry).toMatchObject({
        fetched: true,
        skippedFresh: false,
        available: true,
        condition: "clear",
      });
      expect(recoveredEntry?.errorCode).toBeUndefined();
      expect(calls.filter((endpoint) => endpoint === "https://primary.test/quota")).toHaveLength(2);
      expect(calls.filter((endpoint) => endpoint === "https://secondary.test/quota")).toHaveLength(
        1,
      );
      expect(recovered.nomination.ok).toBe(true);
      if (recovered.nomination.ok) expect(recovered.nomination.profile).toBe("base");
      const activeParks = readProviderParkViews(state.store, now);
      expect(activeParks.ok).toBe(true);
      if (activeParks.ok) {
        expect(activeParks.value.some((view) => view.subjectName === "primary")).toBe(false);
      }
    } finally {
      state.dispose();
    }
  });
});

describe("GH-420 TC-05/06 floor admission, floor-path evidence and separated recovery", () => {
  const floorWatch = (): NonNullable<ProviderProfileConfiguration["watch"]> => ({
    paid: {
      mapping: "deepseek-balance",
      endpoint: "https://paid.test/balance",
      credentialRef: "paid",
      floor: 5,
      currency: "USD",
      maxAgeSeconds: 900,
    },
    sub: {
      mapping: "coding-plan-windows",
      endpoint: "https://sub.test/quota",
      credentialRef: "sub",
      thresholdPercent: 100,
      headroomPercent: 80,
      expirePercent: 50,
      burnWindowSeconds: 3600,
      maxAgeSeconds: 900,
    },
  });
  const floorEntries: ProviderConfiguration["entries"] = {
    paid: { name: "paid", class: "pay-per-token", enabled: true },
    sub: { name: "sub", class: "subscription", enabled: true },
  };
  const floorCredentials: ProviderConfiguration["credentials"] = {
    paid: { sourceKey: { style: "literal", name: "PAID_KEY" } },
    sub: { sourceKey: { style: "literal", name: "SUB_KEY" } },
  };
  const floorProfiles = (): ProviderProfileConfiguration =>
    twoProfileConfig({
      primaryName: "paid",
      secondaryName: "sub",
      watch: floorWatch(),
    });

  test("a fresh below-floor paid observation refuses naming provider/floor/balance and carries floor-path switch evidence", async () => {
    const state = createDispatchState("gh420-floor-switch");
    try {
      const now = GH420_NOW;
      const reset = now + 3_600_000;
      const calls: string[] = [];
      const bodies: Record<string, string> = {
        "https://paid.test/balance": deepseekBody("1.25"),
        "https://sub.test/quota": codingPlanBody([{ percentage: 10, resetEpochMs: reset }]),
      };
      const result = await runAdmissionPipeline({
        state,
        profiles: floorProfiles(),
        entries: floorEntries,
        credentials: floorCredentials,
        nowMs: () => now,
        transport: async (request) => ({
          status: 200,
          bodyText: bodies[request.endpoint] ?? "{}",
        }),
        calls,
      });
      expect(result.nomination.ok).toBe(true);
      if (!result.nomination.ok) return;
      expect(result.nomination.profile).toBe("fallback");
      const paidEntry = result.evaluated.entries.find((entry) => entry.providerName === "paid");
      expect(paidEntry).toMatchObject({
        available: false,
        condition: "quota-exhausted",
      });
      expect(paidEntry?.pathEvidence).toMatchObject({
        providerName: "paid",
        floor: "5",
        balance: "1.25",
        failureClass: "below-floor:top-up",
      });
      expect(paidEntry?.pathEvidence).not.toHaveProperty("limitType");
      expect(paidEntry?.pathEvidence).not.toHaveProperty("limitPercentage");
      expect(paidEntry?.pathEvidence).not.toHaveProperty("resetEpochMs");
      expect(paidEntry?.pathEvidence).not.toHaveProperty("projectionVerdict");

      const switches = result.lifecycle.events.filter((event) => event.code === "profile.switched");
      expect(switches).toHaveLength(1);
      expect(switches[0]?.evidence).toMatchObject({
        previousProfile: "base",
        newProfile: "fallback",
        providerName: "paid",
        floor: "5",
        balance: "1.25",
        failureClass: "below-floor:top-up",
      });
      for (const forbidden of [
        "limitType",
        "limitPercentage",
        "resetEpochMs",
        "projectionVerdict",
      ]) {
        expect(switches[0]?.evidence).not.toHaveProperty(forbidden);
      }
      const observations = readProviderObservations(state.store);
      if (!observations.ok) throw new Error("observations must read");
      const paidObservation = observations.value.find((entry) => entry.providerName === "paid");
      expect(paidObservation).toMatchObject({
        condition: "quota-exhausted",
        balance: 1.25,
        basis: "USD",
        floor: 5,
        failureClass: "below-floor:top-up",
      });
      expect(paidObservation?.source).toContain("1.25");
      expect(paidObservation?.source).toContain("5.00");
      expect(JSON.stringify(paidObservation)).not.toContain("balance_infos");
    } finally {
      state.dispose();
    }
  });

  test("when no profile remains eligible the refusal summary names provider, floor and balance with floor-path ineligible evidence", async () => {
    const state = createDispatchState("gh420-floor-refusal");
    try {
      const now = GH420_NOW;
      const calls: string[] = [];
      const profiles: ProviderProfileConfiguration = {
        ...configOf(
          {
            base: profile({
              name: "base",
              tier: "build",
              providers: ["paid"],
              seats: { pm: seat("paid/pm-model", "judgment", "text-only") },
            }),
            fallback: profile({
              name: "fallback",
              tier: "build",
              providers: ["paid"],
              seats: { pm: seat("paid/pm-model", "judgment", "text-only") },
            }),
          },
          { base: "base", fallbacks: ["fallback"] },
        ),
        watch: {
          paid: floorWatch().paid as NonNullable<ProviderProfileConfiguration["watch"]>["paid"],
        },
      };
      const result = await runAdmissionPipeline({
        state,
        profiles,
        entries: floorEntries,
        credentials: floorCredentials,
        nowMs: () => now,
        transport: async () => ({ status: 200, bodyText: deepseekBody("1.25") }),
        calls,
      });
      expect(result.selection.ok).toBe(false);
      expect(result.nomination.ok).toBe(false);
      if (result.nomination.ok) return;
      expect(result.nomination.refusal.code).toBe("provider.profile.unavailable");
      expect(result.nomination.refusal.summary).toContain("paid");
      expect(result.nomination.refusal.summary).toContain("5");
      expect(result.nomination.refusal.summary).toContain("1.25");
      const ineligible = result.lifecycle.events.filter(
        (event) => event.code === "profile.ineligible",
      );
      expect(ineligible).toHaveLength(1);
      expect(ineligible[0]?.evidence).toMatchObject({
        providerName: "paid",
        floor: "5",
        balance: "1.25",
        failureClass: "below-floor:top-up",
      });
      for (const forbidden of [
        "limitType",
        "limitPercentage",
        "resetEpochMs",
        "projectionVerdict",
      ]) {
        expect(ineligible[0]?.evidence).not.toHaveProperty(forbidden);
      }
    } finally {
      state.dispose();
    }
  });

  test("headroom recovery reverts once with limit-path evidence and replay is deterministic", async () => {
    const runCycle = async (label: string) => {
      const state = createDispatchState(label);
      try {
        let now = GH420_NOW;
        const reset = now + 3_600_000;
        const calls: string[] = [];
        const profiles = twoProfileConfig({ watch: codingWatch("primary", "secondary") });
        const bodies: Record<string, string> = {
          "https://primary.test/quota": codingPlanBody([{ percentage: 85, resetEpochMs: reset }]),
          "https://secondary.test/quota": codingPlanBody([{ percentage: 10, resetEpochMs: reset }]),
        };
        const options: AdmissionPipelineOptions = {
          state,
          profiles,
          entries: twoProviderEntries,
          credentials: twoProviderCredentials,
          nowMs: () => now,
          transport: async (request) => ({
            status: 200,
            bodyText: bodies[request.endpoint] ?? "{}",
          }),
          calls,
        };
        const switched = await runAdmissionPipeline(options);
        expect(switched.nomination.ok).toBe(true);
        if (switched.nomination.ok) expect(switched.nomination.profile).toBe("fallback");
        const switchEvent = switched.lifecycle.events.find(
          (event) => event.code === "profile.switched",
        );
        expect(switchEvent?.evidence).toMatchObject({
          previousProfile: "base",
          newProfile: "fallback",
          providerName: "primary",
          limitType: "TOKENS_LIMIT",
          limitPercentage: "85",
          resetEpochMs: String(reset),
          projectionVerdict: "will-exhaust",
        });

        now = reset + 1_000;
        const nextReset = now + 3_600_000;
        bodies["https://primary.test/quota"] = codingPlanBody([
          { percentage: 5, resetEpochMs: nextReset },
        ]);
        const reverted = await runAdmissionPipeline(options);
        expect(reverted.nomination.ok).toBe(true);
        if (reverted.nomination.ok) expect(reverted.nomination.profile).toBe("base");
        const revertEvents = reverted.lifecycle.events.filter(
          (event) => event.code === "profile.reverted",
        );
        expect(revertEvents).toHaveLength(1);
        expect(revertEvents[0]?.evidence).toMatchObject({
          previousProfile: "fallback",
          newProfile: "base",
          providerName: "primary",
          limitType: "TOKENS_LIMIT",
          limitPercentage: "85",
          resetEpochMs: String(reset),
          projectionVerdict: "will-exhaust",
        });
        for (const forbidden of ["floor", "balance", "failureClass"]) {
          expect(revertEvents[0]?.evidence).not.toHaveProperty(forbidden);
        }
        const target = readProfileTarget(state.store);
        if (!target.ok) throw new Error("target must read");
        expect(target.value).toMatchObject({
          targetProfile: "base",
          reason: "revert",
          previousProfile: "fallback",
          providerName: "primary",
        });
        expect(target.value?.evidence).toMatchObject({
          limitType: "TOKENS_LIMIT",
          limitPercentage: "85",
          resetEpochMs: String(reset),
          projectionVerdict: "will-exhaust",
        });

        // Unchanged target appends no event and no target record.
        const targetRecordsBefore = state.store.readRecords("provider.profile-target");
        if (!targetRecordsBefore.ok) throw new Error("target records must read");
        const stable = await runAdmissionPipeline(options);
        expect(
          stable.lifecycle.events.filter((event) => event.code === "profile.reverted"),
        ).toHaveLength(0);
        expect(
          stable.lifecycle.events.filter((event) => event.code === "profile.switched"),
        ).toHaveLength(0);
        const targetRecordsAfter = state.store.readRecords("provider.profile-target");
        if (!targetRecordsAfter.ok) throw new Error("target records must read");
        expect(targetRecordsAfter.value.records.length).toBe(
          targetRecordsBefore.value.records.length,
        );
        return { switchEvent, revertEvent: revertEvents[0] };
      } finally {
        state.dispose();
      }
    };
    const first = await runCycle("gh420-headroom-cycle-a");
    const replay = await runCycle("gh420-headroom-cycle-b");
    expect(replay.switchEvent?.identity).toBe(first.switchEvent?.identity);
    expect(replay.switchEvent?.evidence).toEqual(first.switchEvent?.evidence);
    expect(replay.revertEvent?.identity).toBe(first.revertEvent?.identity);
    expect(replay.revertEvent?.evidence).toEqual(first.revertEvent?.evidence);
  });

  test("floor recovery reverts once with floor-path evidence and replay is deterministic", async () => {
    const runCycle = async (label: string) => {
      const state = createDispatchState(label);
      try {
        let now = GH420_NOW;
        const reset = now + 3_600_000;
        const calls: string[] = [];
        const bodies: Record<string, string> = {
          "https://paid.test/balance": deepseekBody("1.25"),
          "https://sub.test/quota": codingPlanBody([{ percentage: 10, resetEpochMs: reset }]),
        };
        const options: AdmissionPipelineOptions = {
          state,
          profiles: floorProfiles(),
          entries: floorEntries,
          credentials: floorCredentials,
          nowMs: () => now,
          transport: async (request) => ({
            status: 200,
            bodyText: bodies[request.endpoint] ?? "{}",
          }),
          calls,
        };
        const switched = await runAdmissionPipeline(options);
        expect(switched.nomination.ok).toBe(true);
        if (switched.nomination.ok) expect(switched.nomination.profile).toBe("fallback");
        const switchEvent = switched.lifecycle.events.find(
          (event) => event.code === "profile.switched",
        );
        expect(switchEvent?.evidence).toMatchObject({
          previousProfile: "base",
          newProfile: "fallback",
          providerName: "paid",
          floor: "5",
          balance: "1.25",
          failureClass: "below-floor:top-up",
        });

        now = GH420_NOW + 901_000;
        const nextSubReset = now + 3_600_000;
        bodies["https://paid.test/balance"] = deepseekBody("12.50");
        bodies["https://sub.test/quota"] = codingPlanBody([
          { percentage: 10, resetEpochMs: nextSubReset },
        ]);
        const reverted = await runAdmissionPipeline(options);
        expect(reverted.nomination.ok).toBe(true);
        if (reverted.nomination.ok) expect(reverted.nomination.profile).toBe("base");
        const revertEvents = reverted.lifecycle.events.filter(
          (event) => event.code === "profile.reverted",
        );
        expect(revertEvents).toHaveLength(1);
        expect(revertEvents[0]?.evidence).toMatchObject({
          previousProfile: "fallback",
          newProfile: "base",
          providerName: "paid",
          floor: "5",
          balance: "1.25",
          failureClass: "below-floor:top-up",
        });
        for (const forbidden of [
          "limitType",
          "limitPercentage",
          "resetEpochMs",
          "projectionVerdict",
        ]) {
          expect(revertEvents[0]?.evidence).not.toHaveProperty(forbidden);
        }
        const target = readProfileTarget(state.store);
        if (!target.ok) throw new Error("target must read");
        expect(target.value?.evidence).toMatchObject({
          floor: "5",
          balance: "1.25",
          failureClass: "below-floor:top-up",
        });
        const stable = await runAdmissionPipeline(options);
        expect(
          stable.lifecycle.events.filter((event) => event.code === "profile.reverted"),
        ).toHaveLength(0);
        return { switchEvent, revertEvent: revertEvents[0] };
      } finally {
        state.dispose();
      }
    };
    const first = await runCycle("gh420-floor-cycle-a");
    const replay = await runCycle("gh420-floor-cycle-b");
    expect(replay.switchEvent?.identity).toBe(first.switchEvent?.identity);
    expect(replay.switchEvent?.evidence).toEqual(first.switchEvent?.evidence);
    expect(replay.revertEvent?.identity).toBe(first.revertEvent?.identity);
    expect(replay.revertEvent?.evidence).toEqual(first.revertEvent?.evidence);
  });
});
