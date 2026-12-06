/**
 * GH-426 (TC-RCLOSE-001/002 unit arms; the pure rules of Appendix B) — the
 * resume observation's start, end, ladder, budget, status and last-message
 * decisions, asserted over injected data alone.
 *
 * No harness, no store, no process and no timer: every instant and every read
 * result is a literal in this file, so two identical sequences must yield
 * identical decisions (NFR-1) and nothing here can consult the wall clock.
 */
import { describe, expect, test } from "bun:test";
import type { DispatchTranscriptRun } from "../../packages/core/src/contracts/index";
import {
  messageIsFinal,
  sessionActivityOf,
} from "../../packages/core/src/domain/dispatch-operator-view";
import {
  decideLadder,
  decideRunEnd,
  decideRunStart,
  isRunInFlight,
  type ObservedRunFacts,
  observeRunStart,
  type RunObservationRead,
  resumeStartBudget,
  runObservationOf,
  type LadderInput,
} from "../../packages/core/src/domain/dispatch-resume-observation";

const T0 = "2026-12-06T10:00:00.000Z";
const at = (seconds: number): string =>
  new Date(Date.parse(T0) + seconds * 1000).toISOString().replace(".000Z", ".000Z");

/** One readable observation over a row's run columns. */
const readable = (run: DispatchTranscriptRun | null): RunObservationRead => ({
  readable: true,
  run,
});

const START_LATER = "2026-12-06T10:00:02.000Z";
const END_AFTER = "2026-12-06T10:00:09.000Z";

describe("TC-RBIND-001/004 the start step (Appendix B A)", () => {
  test("a run start strictly later than T0 is this iteration's run", () => {
    expect(
      decideRunStart({
        referenceInstant: T0,
        now: at(2),
        boundMs: 120_000,
        declaredCapability: true,
        sessionId: "ses_1",
        read: readable({ startedAt: START_LATER, endedAt: null, outcome: null }),
      }),
    ).toEqual({ decision: "started", startedAt: START_LATER });
  });

  test("a start exactly at T0 is not this iteration's run", () => {
    expect(
      decideRunStart({
        referenceInstant: T0,
        now: at(1),
        boundMs: 120_000,
        declaredCapability: true,
        sessionId: "ses_1",
        read: readable({ startedAt: T0, endedAt: null, outcome: null }),
      }).decision,
    ).toBe("observing");
  });

  test("the previous run's start (older than T0) is not this run", () => {
    expect(
      decideRunStart({
        referenceInstant: T0,
        now: at(30),
        boundMs: 120_000,
        declaredCapability: true,
        sessionId: "ses_1",
        read: readable({
          startedAt: "2026-12-06T09:00:00.000Z",
          endedAt: "2026-12-06T09:30:00.000Z",
          outcome: "succeeded",
        }),
      }).decision,
    ).toBe("observing");
  });

  test("the bound expires with no start later than T0 (A2)", () => {
    expect(
      decideRunStart({
        referenceInstant: T0,
        now: at(120),
        boundMs: 120_000,
        declaredCapability: true,
        sessionId: "ses_1",
        read: readable({
          startedAt: "2026-12-06T09:00:00.000Z",
          endedAt: "2026-12-06T09:30:00.000Z",
          outcome: "succeeded",
        }),
      }).decision,
    ).toBe("not-started");
  });

  test("the four unobservable sources are decided with no run fact (A1)", () => {
    const base = {
      referenceInstant: T0,
      now: at(1),
      boundMs: 120_000,
      sessionId: "ses_1",
    } as const;
    // no declared capability
    expect(
      decideRunStart({ ...base, declaredCapability: false, read: readable(null) }).decision,
    ).toBe("unobservable");
    // no session identity
    expect(
      decideRunStart({ ...base, sessionId: null, declaredCapability: true, read: readable(null) })
        .decision,
    ).toBe("unobservable");
    // an unreadable or unknown-session read
    expect(
      decideRunStart({ ...base, declaredCapability: true, read: { readable: false } }).decision,
    ).toBe("unobservable");
    // a row without the run-lifecycle columns
    expect(
      decideRunStart({ ...base, declaredCapability: true, read: readable(null) }).decision,
    ).toBe("unobservable");
  });

  test("exactly one terminal start decision per iteration and the bound is never exceeded", () => {
    // The row always carries the PREVIOUS run's columns (never cleared), so
    // each read answers a readable row whose start is older than T0.
    const previousRun: DispatchTranscriptRun = {
      startedAt: "2026-12-06T09:00:00.000Z",
      endedAt: "2026-12-06T09:30:00.000Z",
      outcome: "succeeded",
    };
    const observations = [
      { now: at(0), read: readable(previousRun) },
      { now: at(30), read: readable(previousRun) },
      { now: at(60), read: readable(previousRun) },
      { now: at(90), read: readable(previousRun) },
      { now: at(120), read: readable(previousRun) },
    ];
    const first = observeRunStart({
      referenceInstant: T0,
      boundMs: 120_000,
      declaredCapability: true,
      sessionId: "ses_1",
      observations,
    });
    const second = observeRunStart({
      referenceInstant: T0,
      boundMs: 120_000,
      declaredCapability: true,
      sessionId: "ses_1",
      observations,
    });
    expect(first).toEqual({ decision: "not-started" });
    expect(second).toEqual(first);
    // The bound boundary is exact: one cadence before it the rule keeps observing.
    expect(
      observeRunStart({
        referenceInstant: T0,
        boundMs: 120_000,
        declaredCapability: true,
        sessionId: "ses_1",
        observations: observations.slice(0, 4),
      }),
    ).toEqual({ decision: "not-started" });
    expect(
      decideRunStart({
        referenceInstant: T0,
        now: "2026-12-06T10:01:59.999Z",
        boundMs: 120_000,
        declaredCapability: true,
        sessionId: "ses_1",
        read: readable(previousRun),
      }).decision,
    ).toBe("observing");
  });

  test("the read and wait budget is ceil(bound/cadence) + 1 reads at the defaults", () => {
    expect(resumeStartBudget({ boundMs: 120_000, cadenceMs: 30_000 })).toEqual({
      waits: 4,
      reads: 5,
    });
    expect(resumeStartBudget({ boundMs: 240_000, cadenceMs: 30_000 })).toEqual({
      waits: 8,
      reads: 9,
    });
  });

  test("runObservationOf reads the run facts on the ok and no-message arms only", () => {
    // An ABSENT run member is the never-started arm (review F-6).
    expect(runObservationOf({ ok: true, message: "m", recordedAt: null })).toEqual({
      readable: true,
      run: null,
      neverStarted: true,
    });
    // An explicit null is the column-less arm.
    expect(runObservationOf({ ok: true, message: "m", recordedAt: null, run: null })).toEqual({
      readable: true,
      run: null,
    });
    expect(
      runObservationOf({
        ok: false,
        reason: "no-message",
        run: { startedAt: START_LATER, endedAt: null, outcome: null },
      }),
    ).toEqual({ readable: true, run: { startedAt: START_LATER, endedAt: null, outcome: null } });
    expect(runObservationOf({ ok: false, reason: "session-unknown" })).toEqual({ readable: false });
    expect(runObservationOf({ ok: false, reason: "unreadable" })).toEqual({ readable: false });
  });
});

describe("TC-RBIND-004 the end step (Appendix B B)", () => {
  test("an end at or after the observed start is the observed end", () => {
    expect(
      decideRunEnd({
        sessionId: "ses_1",
        startedAt: START_LATER,
        read: readable({ startedAt: START_LATER, endedAt: END_AFTER, outcome: "succeeded" }),
      }),
    ).toEqual({
      decision: "ended",
      run: { sessionId: "ses_1", startedAt: START_LATER, endedAt: END_AFTER, outcome: "succeeded" },
    });
  });

  test("an end exactly at the start is settled (in-flight boundary is exact)", () => {
    expect(
      decideRunEnd({
        sessionId: "ses_1",
        startedAt: START_LATER,
        read: readable({ startedAt: START_LATER, endedAt: START_LATER, outcome: "failed" }),
      }).decision,
    ).toBe("ended");
  });

  test("the previous run's stale end is ignored while this run is in flight (B3)", () => {
    expect(
      decideRunEnd({
        sessionId: "ses_1",
        startedAt: START_LATER,
        read: readable({
          startedAt: START_LATER,
          endedAt: "2026-12-06T10:00:01.000Z",
          outcome: "succeeded",
        }),
      }).decision,
    ).toBe("in-flight");
  });

  test("an in-flight row is working and a settled row is not", () => {
    expect(isRunInFlight({ startedAt: START_LATER, endedAt: null, outcome: null })).toBe(true);
    expect(
      isRunInFlight({
        startedAt: START_LATER,
        endedAt: "2026-12-06T10:00:01.000Z",
        outcome: "failed",
      }),
    ).toBe(true);
    expect(isRunInFlight({ startedAt: START_LATER, endedAt: START_LATER, outcome: "failed" })).toBe(
      false,
    );
    expect(
      isRunInFlight({ startedAt: START_LATER, endedAt: END_AFTER, outcome: "succeeded" }),
    ).toBe(false);
    expect(isRunInFlight(null)).toBe(false);
  });
});

const endedRun = (outcome: "succeeded" | "failed" | "interrupted"): ObservedRunFacts => ({
  sessionId: "ses_1",
  startedAt: START_LATER,
  endedAt: END_AFTER,
  outcome,
});

const baseLadder: LadderInput = {
  stallCurrent: true,
  endObserved: null,
  leaseOwned: true,
  holdPending: true,
  actAvailable: true,
  startObserved: true,
};

describe("TC-RBIND-010 the ladder's evaluation instant (Appendix B C)", () => {
  test("a not-observed start never enters the ladder", () => {
    expect(decideLadder({ ...baseLadder, startObserved: false })).toEqual({ decision: "no-act" });
  });

  test("a run already ended at the entry takes the completed-session path (C0')", () => {
    expect(decideLadder({ ...baseLadder, endObserved: endedRun("succeeded") })).toEqual({
      decision: "completed-session",
      endedAt: END_AFTER,
      outcome: "succeeded",
    });
    expect(decideLadder({ ...baseLadder, endObserved: endedRun("failed") })).toEqual({
      decision: "completed-session",
      endedAt: END_AFTER,
      outcome: "failed",
    });
  });

  test("a stall current with no end observed is HELD for one cadence (C0)", () => {
    expect(decideLadder(baseLadder)).toEqual({ decision: "hold" });
  });

  test("a lease lost by the evaluation instant takes the lost-lease answer (C0b)", () => {
    expect(decideLadder({ ...baseLadder, holdPending: false, leaseOwned: false })).toEqual({
      decision: "lose-lease",
    });
  });

  test("the hold spent with the lease held runs the act (C0c)", () => {
    expect(decideLadder({ ...baseLadder, holdPending: false })).toEqual({ decision: "act" });
  });

  test("a capable composition with no act answers the no-act arm and never restarts (C0g)", () => {
    expect(decideLadder({ ...baseLadder, holdPending: false, actAvailable: false })).toEqual({
      decision: "no-act",
    });
  });

  test("C0b precedes C0g: a lost lease wins even when no act is composed (DEC-18)", () => {
    // The both-hold combination the review's F-5 names: the lease is lost AND
    // the composition composes no act. DEC-18 makes the lease answer win.
    expect(
      decideLadder({
        ...baseLadder,
        holdPending: false,
        actAvailable: false,
        leaseOwned: false,
      }),
    ).toEqual({ decision: "lose-lease" });
  });

  test("after ANY act one re-read routes by the end's own outcome (C0d/C0e/C0f)", () => {
    // an animated end the act caused → the ladder evaluates there
    expect(
      decideLadder({
        ...baseLadder,
        holdPending: false,
        afterAct: { confirmed: true, end: endedRun("interrupted") },
      }),
    ).toEqual({ decision: "ladder", endedAt: END_AFTER, outcome: "interrupted" });
    // a run that finished on its own inside the act's window → completed-session
    for (const outcome of ["succeeded", "failed"] as const) {
      expect(
        decideLadder({
          ...baseLadder,
          holdPending: false,
          afterAct: { confirmed: true, end: endedRun(outcome) },
        }),
      ).toEqual({ decision: "completed-session", endedAt: END_AFTER, outcome });
    }
    // no published end → the act's own answer, confirmed or not
    expect(
      decideLadder({ ...baseLadder, holdPending: false, afterAct: { confirmed: true, end: null } }),
    ).toEqual({ decision: "act-confirmed-no-end" });
    expect(
      decideLadder({
        ...baseLadder,
        holdPending: false,
        afterAct: { confirmed: false, end: null },
      }),
    ).toEqual({ decision: "act-unconfirmed-no-end" });
  });
});

describe("TC-SACT-001/002/003 the sessionActivity predicate", () => {
  test("a run in flight is working, with the in-flight start as lastActivityAt", () => {
    expect(
      sessionActivityOf({
        sessionId: "ses_1",
        readable: true,
        run: { startedAt: START_LATER, endedAt: null, outcome: null },
      }),
    ).toEqual({ state: "working", lastActivityAt: START_LATER });
  });

  test("a settled readable row is idle, with the published end", () => {
    expect(
      sessionActivityOf({
        sessionId: "ses_1",
        readable: true,
        run: { startedAt: START_LATER, endedAt: END_AFTER, outcome: "succeeded" },
      }),
    ).toEqual({ state: "idle", lastActivityAt: END_AFTER });
    // an end equal to a start is idle (the exact boundary)
    expect(
      sessionActivityOf({
        sessionId: "ses_1",
        readable: true,
        run: { startedAt: START_LATER, endedAt: START_LATER, outcome: "failed" },
      }),
    ).toEqual({ state: "idle", lastActivityAt: START_LATER });
  });

  test("unknown answers a null instant on each of its sources", () => {
    for (const input of [
      { sessionId: null, readable: true, run: null },
      { sessionId: "ses_1", readable: false, run: null },
      { sessionId: "ses_1", readable: true, run: null },
    ] as const) {
      expect(sessionActivityOf(input)).toEqual({ state: "unknown", lastActivityAt: null });
    }
  });
});

describe("TC-RBIND-009 the last-message final comparison", () => {
  test("final requires a terminal lane AND a message later than the acquisition", () => {
    expect(
      messageIsFinal({
        laneTerminal: true,
        messageRecordedAt: "2026-12-06T10:00:10.000Z",
        acquisitionRecordedAt: "2026-12-06T10:00:02.500Z",
      }),
    ).toBe(true);
    expect(
      messageIsFinal({
        laneTerminal: true,
        messageRecordedAt: "2026-12-06T09:59:00.000Z",
        acquisitionRecordedAt: "2026-12-06T10:00:02.500Z",
      }),
    ).toBe(false);
    expect(
      messageIsFinal({
        laneTerminal: false,
        messageRecordedAt: "2026-12-06T10:00:10.000Z",
        acquisitionRecordedAt: "2026-12-06T10:00:02.500Z",
      }),
    ).toBe(false);
  });

  test("a terminal record with no acquisition record keeps the delivered rule", () => {
    expect(
      messageIsFinal({
        laneTerminal: true,
        messageRecordedAt: "2026-12-06T09:59:00.000Z",
        acquisitionRecordedAt: null,
      }),
    ).toBe(true);
  });

  test("a text-less observed end answers not final", () => {
    expect(
      messageIsFinal({
        laneTerminal: true,
        messageRecordedAt: null,
        acquisitionRecordedAt: "2026-12-06T10:00:02.500Z",
      }),
    ).toBe(false);
  });
});
