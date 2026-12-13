/**
 * The deterministic two-invocation interleaving (GH-347 test plan §6.2).
 *
 * The latch IS the injected `delay(ms, reason)` fact: the first arrival at a
 * `claim-fence` wait parks until the latch is released, and the release is
 * wired to the winning invocation's live-lease append. Determinism comes from
 * that explicit hand-off, never from scheduler luck or a sleep.
 *
 * A pre-read admission implementation cannot survive this fixture: the parked
 * invocation decided "proceed" before the winner's lease existed, and only an
 * in-fence re-decision refuses it afterwards.
 */
import {
  appendDispatchLaneSync,
  claimQueueLease,
  releaseQueueLease,
} from "../../../../packages/core/src/app/index";
import { ERROR_TABLE, type DispatchDelay } from "../../../../packages/core/src/contracts/index";
import {
  createParityHarness,
  type ParityEnvelope,
  type ParityHarness,
  type ParityObservation,
  type ParityWait,
} from "./harness";

export type FenceLatch = {
  readonly delay: DispatchDelay;
  /** Resolves when the first `claim-fence` wait has parked. */
  readonly parked: () => Promise<void>;
  /** Releases the parked wait. */
  readonly release: () => void;
  /** Releases the parked wait when a queue lease lands (the winner's claim). */
  readonly noteAppend: (record: { readonly kind: string }) => void;
  readonly waits: readonly ParityWait[];
  readonly isParked: () => boolean;
};

export const createFenceLatch = (): FenceLatch => {
  const waits: ParityWait[] = [];
  let parked = false;
  let releaseParked: (() => void) | undefined;
  let markParked: (() => void) | undefined;
  const parkedPromise = new Promise<void>((resolve) => {
    markParked = resolve;
  });
  const releasePromise = new Promise<void>((resolve) => {
    releaseParked = resolve;
  });
  let releaseCalled = false;
  const release = (): void => {
    if (releaseCalled) return;
    releaseCalled = true;
    releaseParked?.();
  };
  const delay: DispatchDelay = async (ms, reason) => {
    waits.push({ reason, ms });
    if (reason === "claim-fence" && !parked) {
      parked = true;
      markParked?.();
      await releasePromise;
    }
  };
  return {
    delay,
    parked: () => parkedPromise,
    release,
    noteAppend: (record) => {
      if (record.kind === "queue.lease") release();
    },
    get waits() {
      return waits;
    },
    isParked: () => parked,
  };
};

/** One admission run: the parked invocation and the winner, in start order. */
export type InterleavedAdmission = {
  readonly harness: ParityHarness;
  readonly firstResult: Awaited<ReturnType<ParityHarness["run"]>>;
  readonly secondResult: Awaited<ReturnType<ParityHarness["run"]>>;
  readonly observation: ParityObservation;
};

/**
 * Two concurrent same-ref dispatches, both orderings.
 *
 * `parked` decides which invocation (by start order) parks at its fence wait:
 * `"first"` parks the invocation started first; `"second"` starts the future
 * winner first and parks the later arrival. Either way exactly one claims and
 * exactly one is refused, and the loser decides after the winner's lease is
 * durable.
 */
export const admissionSameRefRace = async (
  options: { readonly parked?: "first" | "second"; readonly label?: string } = {},
): Promise<ParityObservation> => {
  const latch = createFenceLatch();
  const h = createParityHarness({
    label: options.label ?? "admit-same-ref",
    delay: latch.delay,
    onAppend: latch.noteAppend,
    // GH-518: pin a short fence bound so the latch reaches its `claim-fence`
    // park fast instead of waiting the production default per claim attempt.
    fenceWaitMs: 250,
  });
  try {
    const held = h.holdFence();
    if ((options.parked ?? "first") === "first") {
      // The invocation started first parks before its verdict; the later one
      // claims once the fence frees, and the parked one re-decides from the
      // winner's live lease.
      const parkedRun = h.run();
      await latch.parked();
      h.releaseFence(held);
      await h.run();
      await parkedRun;
    } else {
      // The invocation started second is the parked one: it waits while the
      // first claims, then re-decides from the winner's live lease.
      const parkedRun = h.run();
      await latch.parked();
      const winnerRun = h.run();
      h.releaseFence(held);
      await winnerRun;
      await parkedRun;
    }
    latch.release();
    return h.observe();
  } finally {
    latch.release();
    h.dispose();
  }
};

/** A live other-ref lease refuses the dispatched ref pre-session. */
export const admissionOtherRefLease = async (): Promise<ParityObservation> => {
  const h = createParityHarness({ label: "admit-other-ref", extraRefs: ["GH-400"] });
  try {
    h.seedLease({ ref: "GH-400", holder: "lane-1" });
    await h.run(["dispatch", "GH-347", "--json"]);
    return h.observe();
  } finally {
    h.dispose();
  }
};

/* ------------------------------------------------------------------------- */
/* GH-412 — the admission registry rows: the claim seam in lane mode.         */
/* Each scenario drives the delivered claim directly (the admission verdict is */
/* decided inside its fence) over the production claim entry point, so each   */
/* row exercises the claim construction and outcome rather than an error-table */
/* lookup. The lane mode is passed explicitly; the production dispatch binding */
/* supplies it from composition (R49).                                        */
/* ------------------------------------------------------------------------- */

const laneClaim = (
  h: ParityHarness,
  ref: string,
  lane: { readonly maxConcurrentLanes: number; readonly minPaidBalancePerLane: number },
): ReturnType<typeof claimQueueLease> =>
  claimQueueLease(h.store, {
    ref,
    holder: "dispatch",
    runner: "dispatch",
    weightClass: "standard",
    nowIso: h.clock.nowIso(),
    nowMs: h.clock.nowMs(),
    fenceToken: `lane-claim-${ref}`,
    noRenewal: true,
    lane,
  });

const refusalEnvelope = (code: string): ParityEnvelope => {
  const row = ERROR_TABLE.find((entry) => entry.code === code);
  if (row === undefined) throw new Error(`error row ${code} is not declared`);
  return {
    exitCode: 1,
    error: {
      code,
      category: row.category,
      retryable: row.retryable,
      consequence: row.consequence,
      remediationHint: row.remediationHint,
      ...(row.summary === undefined ? {} : { summary: row.summary }),
    },
  };
};

const admissionObservation = (h: ParityHarness, code: string | undefined): ParityObservation => {
  const base = h.observe();
  const envelope = code === undefined ? undefined : refusalEnvelope(code);
  const exit = envelope === undefined ? 0 : envelope.exitCode;
  return {
    ...base,
    exit,
    token: undefined,
    results: [
      {
        exit,
        stdout: "",
        stderr: "",
        ...(envelope === undefined ? {} : { envelope }),
      },
    ],
    envelopes: envelope === undefined ? [] : [envelope],
  };
};

/** Cap 1: a live lane for GH-347 refuses GH-412 exactly as today. */
export const admissionCapOneSecondRef = async (): Promise<ParityObservation> => {
  const h = createParityHarness({ label: "admit-cap-one", extraRefs: ["GH-412"] });
  try {
    h.seedLease({ ref: "GH-347", holder: "lane-1" });
    const refused = laneClaim(h, "GH-412", { maxConcurrentLanes: 1, minPaidBalancePerLane: 0 });
    if (refused.ok) throw new Error("cap 1 admitted a second lane");
    return admissionObservation(h, refused.code);
  } finally {
    h.dispose();
  }
};

/** Cap 2 with two live lanes: the third claim carries the capacity detail. */
export const admissionCapTwoThirdRef = async (): Promise<ParityObservation> => {
  const h = createParityHarness({
    label: "admit-cap-two",
    extraRefs: ["GH-412", "GH-413"],
  });
  try {
    const lane = { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 };
    const first = laneClaim(h, "GH-347", lane);
    if (!first.ok) throw new Error(`first lane refused: ${first.code}`);
    const second = laneClaim(h, "GH-412", lane);
    if (!second.ok) throw new Error(`second lane refused: ${second.code}`);
    const refused = laneClaim(h, "GH-413", lane);
    if (refused.ok) throw new Error("cap 2 admitted a third lane");
    return admissionObservation(h, refused.code);
  } finally {
    h.dispose();
  }
};

/**
 * A lane whose own family records a consumed iteration refuses that lane's next
 * reachable claim, while a different ref is admitted (GH-472 AC-04).
 */
export const admissionSyncIterationConsumed = async (): Promise<ParityObservation> => {
  const h = createParityHarness({ label: "admit-sync-spent", extraRefs: ["GH-412"] });
  try {
    const lane = { maxConcurrentLanes: 2, minPaidBalancePerLane: 0 };
    const first = laneClaim(h, "GH-347", lane);
    if (!first.ok) throw new Error(`first lane refused: ${first.code}`);
    const appended = appendDispatchLaneSync(h.store, "seed-lane-sync", {
      schema: "delivery.dispatch.lane-sync.v1",
      ref: "GH-347",
      repository: "github.com/acme/widgets",
      branch: "feat/GH-347/parity-finish",
      baseRef: "main-tools",
      baseHead: "1111111111111111111111111111111111111111",
      headBefore: "2222222222222222222222222222222222222222",
      outcome: "synced",
      headAfter: "3333333333333333333333333333333333333333",
      iteration: 1,
      recordedAt: h.clock.nowIso(),
    });
    if (!appended.ok) throw new Error(`sync seed failed: ${appended.code}`);
    // GH-472 AC-04: another ref is not charged GH-347's consumed iteration.
    const other = laneClaim(h, "GH-412", lane);
    if (!other.ok) throw new Error(`a spent lane serialized a different ref: ${other.code}`);
    const released = releaseQueueLease(h.store, {
      ref: "GH-347",
      nowIso: h.clock.nowIso(),
      nowMs: h.clock.nowMs(),
      fenceToken: "release-GH-347",
    });
    if (!released.ok) throw new Error(`lane release failed: ${released.code}`);
    const refused = laneClaim(h, "GH-347", lane);
    if (refused.ok) throw new Error("the owning ref was admitted with a spent family");
    return admissionObservation(h, refused.code);
  } finally {
    h.dispose();
  }
};
