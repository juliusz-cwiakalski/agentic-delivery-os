/**
 * GH-557 acceptance — pausing a delivery by command on a declared cause
 * (AC-12, PROOF-12, TC-12; mapped vectors: AC-02, AC-03, AC-04, AC-05, AC-06,
 * AC-01).
 *
 * Authored by the acceptance author in PH-01 before any coder phase (data
 * flag). Every case is expected red on the base tree: the closed three-cause
 * stop grammar, the `--all` report, the pause capsule vocabulary and the
 * operator resume do not exist yet, and the first failing assertion in each
 * case is that missing behavior — never a missing symbol or a harness error.
 * After the coder phases the same cases are green.
 *
 * Vector → criterion map (PH-01-S02):
 *   V1  stop cause grammar admission and typed refusals ....... AC-01
 *   V2  owner-hold stop, lane/status record, capsule frame,
 *       brief open pause ....................................... AC-02
 *   V3  `--all` maintenance report truthfulness ................ AC-03
 *   V4  end-of-window maintenance resume with preservation
 *       routing and the resumed frame .......................... AC-04
 *   V5  owner-hold precedence across automatic passes and a
 *       fresh daemon start until the operator resume ........... AC-05
 *   V6  the pause and its end in a closed-out change's capsule
 *       record, v6 envelope legality, no migration ............. AC-06
 *   V7  concurrency rehearsal: a stop close and a resume close
 *       appending to the same capsule under the delivered
 *       append lock ............................................ AC-06
 *
 * No coder phase edits this file. All cases ride the delivered fixture
 * harnesses (the dispatch golden scenario, the operator production harness,
 * the capsule append fixtures) and the shipped pure reader — no host systemd,
 * no provider internals, no real child process.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createCapsuleFileRuntime } from "../../packages/adapters/src/file/capsule";
import { queueParkRecordKey, readQueueParks } from "../../packages/core/src/app/queue";
import {
  QUEUE_PARK_RECORD_KIND,
  type QueueParkRecord,
} from "../../packages/core/src/contracts/index";
import { parseCapsuleEvents, serializeCapsuleEvent } from "../../packages/core/src/domain/capsule";
import {
  CAPSULE_NOW,
  capsuleRules,
  eventsText,
  makeEvent,
  makeMemoryFs,
  payloadFor,
} from "../fixtures/capsule/harness";
import { createCommandScenario, readsFrom } from "../fixtures/dispatch/golden/harness";
import { COMPLETED_EVIDENCE } from "../fixtures/dispatch/harness";
import { createOperatorHarness, type OperatorHarness } from "../fixtures/dispatch/operator/harness";
import { createGuardedRunner } from "../fixtures/dispatch/parity/process-runner";

/* ------------------------------------------------------------------ */
/* Shared loose-record helpers (validate unknown once, then read).     */
/* ------------------------------------------------------------------ */

const dataRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const textOf = (value: unknown): string =>
  typeof value === "string" ? value : (JSON.stringify(value) ?? "");

/** The newest park for one ref, or `undefined`. */
const newestParkFor = (
  parks: readonly QueueParkRecord[],
  ref: string,
): QueueParkRecord | undefined => {
  for (let index = parks.length - 1; index >= 0; index -= 1) {
    const park = parks[index];
    if (park !== undefined && park.ref === ref) return park;
  }
  return undefined;
};

const readParks = (harness: OperatorHarness): readonly QueueParkRecord[] => {
  const read = readQueueParks(harness.store);
  if (!read.ok) throw new Error(`park read failed: ${read.code}`);
  return read.records;
};

/** Every `events.jsonl` under a directory root, sorted (the no-elsewhere scan). */
const eventsFilesUnder = (root: string): readonly string[] => {
  const found: string[] = [];
  const walk = (directory: string): void => {
    let entries: ReturnType<typeof readdirSync>;
    try {
      entries = readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name === "events.jsonl") found.push(path);
    }
  };
  walk(root);
  return found.sort();
};

/** The capsule frame envelope the v6 reader must accept, as loose JSON text. */
type LooseFrame = {
  readonly sequence: number;
  readonly eventKey: string;
  readonly kind: string;
  readonly writer: string;
  readonly occurredAt: string;
  readonly payload: Record<string, unknown>;
};

const V6_SCHEMA = "delivery.capsule.event.v6";
const PAUSED_KIND = "delivery.paused";
const RESUMED_KIND = "delivery.resumed";
const DISPATCH_WRITER = "dispatch";
const RESUMED_BY_VALUES = ["operator", "window-end", "daemon-recovery"] as const;

const frameLine = (frame: LooseFrame, ref: string): string =>
  `${JSON.stringify({
    schemaId: V6_SCHEMA,
    sequence: frame.sequence,
    eventKey: frame.eventKey,
    workItemRef: ref,
    runId: "run-acceptance-pause",
    kind: frame.kind,
    writer: frame.writer,
    occurredAt: frame.occurredAt,
    payload: frame.payload,
  })}\n`;

const openedLine = (ref: string, eventKey: string): string =>
  eventsText([
    makeEvent(1, "capsule.opened", "contract", payloadFor("capsule.opened"), {
      eventKey,
      workItemRef: ref,
    }),
  ]);

/* ------------------------------------------------------------------ */
/* V1 — AC-01: the stop cause grammar at the command boundary.         */
/* ------------------------------------------------------------------ */

const scenarioWithStop = (calls: string[]) =>
  createCommandScenario({
    label: "gh557-stop-grammar",
    evidence: COMPLETED_EVIDENCE,
    reads: readsFrom(),
    nowIso: () => "2026-11-12T06:30:00.000Z",
    stop: {
      stop: async ({ ref, cause, until }) => {
        calls.push(`${ref}:${cause}:${until === undefined ? "none" : until}`);
        return {
          ok: true,
          data: {
            query: "stop",
            ref,
            cause,
            ...(until === undefined ? {} : { until }),
            episodeId: "episode-1",
            preservation: "preserved",
          },
        };
      },
    },
  });

const stopErrorCodeOf = (run: {
  readonly exit: number;
  readonly envelope?: { readonly error?: { readonly code?: string }; readonly data?: unknown };
}): string | undefined => {
  const error = run.envelope?.error?.code;
  if (error !== undefined) return error;
  const nested = dataRecord(run.envelope?.data);
  const nestedError = dataRecord(nested.error);
  const code = nestedError.code;
  return typeof code === "string" ? code : undefined;
};

describe("V1 AC-01 the stop cause grammar admits the closed set and refuses the rest", () => {
  test("peak-window keeps its delivered accepted form with the required canonical end", async () => {
    const calls: string[] = [];
    const scenario = scenarioWithStop(calls);
    try {
      const run = await scenario.invoke([
        "dispatch",
        "stop",
        "GH-413",
        "--cause",
        "peak-window",
        "--until",
        "2026-11-12T10:00:00.000Z",
        "--json",
      ]);
      expect(run.exit).toBe(0);
      expect(calls).toEqual(["GH-413:peak-window:2026-11-12T10:00:00.000Z"]);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("owner-hold is admitted with no end and the stop runtime receives it once", async () => {
    const calls: string[] = [];
    const scenario = scenarioWithStop(calls);
    try {
      const run = await scenario.invoke([
        "dispatch",
        "stop",
        "GH-413",
        "--cause",
        "owner-hold",
        "--json",
      ]);
      expect(run.exit).toBe(0);
      expect(calls).toEqual(["GH-413:owner-hold:none"]);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("maintenance is admitted with its required declared end", async () => {
    const calls: string[] = [];
    const scenario = scenarioWithStop(calls);
    try {
      const run = await scenario.invoke([
        "dispatch",
        "stop",
        "GH-413",
        "--cause",
        "maintenance",
        "--until",
        "2026-11-12T10:00:00.000Z",
        "--json",
      ]);
      expect(run.exit).toBe(0);
      expect(calls).toEqual(["GH-413:maintenance:2026-11-12T10:00:00.000Z"]);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("owner-hold refuses a declared end and maintenance refuses a missing one, both typed", async () => {
    const calls: string[] = [];
    const scenario = scenarioWithStop(calls);
    try {
      const ownerHoldWithEnd = await scenario.invoke([
        "dispatch",
        "stop",
        "GH-413",
        "--cause",
        "owner-hold",
        "--until",
        "2026-11-12T10:00:00.000Z",
        "--json",
      ]);
      expect(ownerHoldWithEnd.exit).toBe(1);
      expect(stopErrorCodeOf(ownerHoldWithEnd)).toBe("input.value.rejected");

      const maintenanceWithoutEnd = await scenario.invoke([
        "dispatch",
        "stop",
        "GH-413",
        "--cause",
        "maintenance",
        "--json",
      ]);
      expect(maintenanceWithoutEnd.exit).toBe(1);
      expect(stopErrorCodeOf(maintenanceWithoutEnd)).toBe("input.value.rejected");

      expect(calls).toEqual([]);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("an unknown cause is refused with the typed grammar error before any lane is read", async () => {
    const calls: string[] = [];
    const scenario = scenarioWithStop(calls);
    try {
      const run = await scenario.invoke([
        "dispatch",
        "stop",
        "GH-413",
        "--cause",
        "floor-polish",
        "--json",
      ]);
      expect(run.exit).toBe(1);
      expect(stopErrorCodeOf(run)).toBe("input.value.rejected");
      expect(calls).toHaveLength(0);
      expect(scenario.calls.claims).toHaveLength(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);

  test("--all combined with a ref positional is refused at the same boundary", async () => {
    const calls: string[] = [];
    const scenario = scenarioWithStop(calls);
    try {
      const run = await scenario.invoke([
        "dispatch",
        "stop",
        "--all",
        "GH-413",
        "--cause",
        "maintenance",
        "--until",
        "2026-11-12T10:00:00.000Z",
        "--json",
      ]);
      expect(run.exit).toBe(1);
      expect(stopErrorCodeOf(run)).toBe("input.value.rejected");
      expect(calls).toHaveLength(0);
    } finally {
      scenario.dispose();
    }
  }, 30_000);
});

/* ------------------------------------------------------------------ */
/* Operator-harness helpers: one production composition per case.      */
/* ------------------------------------------------------------------ */

const changeFolderFor = (harness: OperatorHarness, ref: string): string => {
  const nowIso = harness.clock.nowIso();
  const month = nowIso.slice(0, 7);
  const day = nowIso.slice(0, 10);
  const folder = join(
    harness.checkout,
    "doc",
    "changes",
    month,
    `${day}--${ref}--pause-acceptance`,
  );
  mkdirSync(folder, { recursive: true });
  return folder;
};

const seedContract = (folder: string, ref: string): void => {
  const contract = readFileSync("tests/fixtures/contract/valid/minimal.yaml", "utf8").replaceAll(
    "GH-999",
    ref,
  );
  writeFileSync(join(folder, `chg-${ref}-contract.yaml`), contract, "utf8");
};

const isoAheadOf = (harness: OperatorHarness, offsetMs: number): string =>
  new Date(Date.parse(harness.clock.nowIso()) + offsetMs).toISOString();

const defaultSessionAnswer = (invocation: {
  readonly args: readonly string[];
}): {
  readonly sessionId: string;
  readonly stdout: string;
  readonly stderr: string;
  readonly status: number;
  readonly timedOut: boolean;
} => {
  const marker = invocation.args.indexOf("--session");
  const resumedId = marker >= 0 ? invocation.args[marker + 1] : undefined;
  const sessionId = resumedId ?? "ses-acceptance-default";
  return {
    sessionId,
    stdout: JSON.stringify({ session: { id: sessionId }, result: { completion: "complete" } }),
    stderr: "",
    status: 0,
    timedOut: false,
  };
};

/* ------------------------------------------------------------------ */
/* V2 — AC-02: the owner-hold stop and its records.                    */
/* ------------------------------------------------------------------ */

describe("V2 AC-02 the owner-hold stop parks, records, frames and renders", () => {
  test("dispatch stop --cause owner-hold parks the lane and the pause reaches lane, status, capsule and brief", async () => {
    const ref = "GH-5571";
    const harness = createOperatorHarness({ label: "gh557-owner-hold", ref });
    try {
      harness.seedLane({ ref, sessionId: "ses-oh-1" });
      const folder = changeFolderFor(harness, ref);
      seedContract(folder, ref);
      const eventsPath = join(folder, "events.jsonl");

      const stop = await harness.run(["--json", "dispatch", "stop", ref, "--cause", "owner-hold"]);
      expect(stop.exit).toBe(0);

      const stopData = dataRecord(stop.envelope?.data);
      expect(stopData.query).toBe("stop");
      expect(stopData.cause).toBe("owner-hold");
      expect(Object.hasOwn(stopData, "until")).toBe(false);
      expect(typeof stopData.preservation).toBe("string");

      const parks = readParks(harness);
      const park = newestParkFor(parks, ref);
      expect(park?.recoveryState).toBe("parked");
      expect(park?.cause).toBe("owner-hold");
      expect(park?.until).toBeUndefined();
      expect(typeof park?.preservation).toBe("string");
      const episodeId = park?.episodeId ?? "";

      const lane = harness
        .lanes()
        .slice()
        .reverse()
        .find((record) => record.ref === ref);
      expect(lane?.sessionId).toBe("ses-oh-1");

      const status = await harness.run(["--json", "dispatch", "status", ref]);
      expect(statusTextMentions(status, "owner-hold")).toBe(true);

      const capsuleText = existsSync(eventsPath) ? readFileSync(eventsPath, "utf8") : "";
      const parsed = parseCapsuleEvents(capsuleText);
      expect(parsed.ok).toBe(true);
      const frames = parsed.ok ? parsed.events : [];
      const paused = frames.filter((event) => event.kind === PAUSED_KIND);
      expect(paused).toHaveLength(1);
      const pausedPayload = dataRecord(paused[0]?.payload);
      expect(pausedPayload.cause).toBe("owner-hold");
      expect(Object.hasOwn(pausedPayload, "until")).toBe(false);
      expect(pausedPayload.episodeId).toBe(episodeId);
      expect(paused[0]?.writer).toBe(DISPATCH_WRITER);
      expect(paused[0]?.workItemRef).toBe(ref);
      expect(frames[0]?.kind).toBe("capsule.opened");

      expect(eventsFilesUnder(join(harness.checkout, "doc", "changes"))).toEqual([eventsPath]);

      const brief = await harness.run(["brief", "change", ref]);
      expect(brief.stdout).toContain("owner-hold");
    } finally {
      harness.dispose();
    }
  }, 60_000);
});

const statusTextMentions = (
  run: { readonly data?: unknown; readonly stdout: string },
  needle: string,
): boolean => textOf(run.data).includes(needle) || run.stdout.includes(needle);

/* ------------------------------------------------------------------ */
/* V3 — AC-03: the --all maintenance report truthfulness.              */
/* ------------------------------------------------------------------ */

describe("V3 AC-03 dispatch stop --all reports one line per live lane and signals nothing it says is running", () => {
  test("each live lane answers exactly once; left-running lanes carry a closed reason and are untouched", async () => {
    const refs = ["GH-5581", "GH-5582", "GH-5583", "GH-5584"] as const;
    let scriptedSessionCounter = 0;
    const ghostSession = "ses-ghost";
    const guarded = createGuardedRunner({
      session: (invocation) => {
        if (invocation.args.some((argument) => argument.includes(ghostSession))) {
          return {
            sessionId: ghostSession,
            stdout: "",
            stderr: "session identity unresolvable",
            status: 4,
            timedOut: false,
          };
        }
        scriptedSessionCounter += 1;
        const answer = defaultSessionAnswer(invocation);
        return {
          sessionId:
            answer.sessionId === "ses-acceptance-default"
              ? `ses-parity-${scriptedSessionCounter}`
              : answer.sessionId,
          stdout: answer.stdout,
          stderr: answer.stderr,
          status: answer.status,
          timedOut: answer.timedOut,
        };
      },
    });
    const harness = createOperatorHarness({
      label: "gh557-stop-all",
      ref: refs[0],
      extraRefs: refs.slice(1),
      guarded,
    });
    try {
      const sessionByRef = new Map<string, string>([
        [refs[0], "ses-a-1"],
        [refs[1], "ses-b-1"],
        [refs[2], "ses-c-1"],
        [refs[3], ghostSession],
      ]);
      const laneBytesBefore = new Map<string, string>();
      for (const ref of refs) {
        const sessionId = sessionByRef.get(ref) ?? "ses-acceptance-default";
        harness.seedLane({ ref, sessionId });
        const lane = harness
          .lanes()
          .slice()
          .reverse()
          .find((record) => record.ref === ref);
        laneBytesBefore.set(ref, JSON.stringify(lane ?? null));
      }
      const until = isoAheadOf(harness, 60_000);

      const stop = await harness.run([
        "dispatch",
        "stop",
        "--all",
        "--cause",
        "maintenance",
        "--until",
        until,
      ]);
      expect(stop.exit).toBe(0);

      const parks = readParks(harness);
      const lines = stop.stdout.split("\n");
      for (const ref of refs) {
        const reportLines = lines.filter((line) => line.includes(ref));
        expect(reportLines).toHaveLength(1);

        const park = newestParkFor(parks, ref);
        const laneAfter = harness
          .lanes()
          .slice()
          .reverse()
          .find((record) => record.ref === ref);
        if (park === undefined || park.recoveryState !== "parked") {
          // The engine left this lane running: the report says so with a
          // closed-set reason, and nothing was done to the lane.
          expect(reportLines[0]).toMatch(/commit-in-flight|harness-cannot-preserve/u);
          expect(JSON.stringify(laneAfter ?? null)).toBe(laneBytesBefore.get(ref) ?? "");
        } else {
          expect(park.cause).toBe("maintenance");
          expect(park.until).toBe(until);
          expect(reportLines[0]).toContain("parked");
          if (reportLines[0].includes("left running") || reportLines[0].includes("running")) {
            throw new Error(`the report calls ref ${ref} running while the store holds a park`);
          }
        }
      }
    } finally {
      harness.dispose();
    }
  }, 60_000);
});

/* ------------------------------------------------------------------ */
/* V4 — AC-04: the end-of-window maintenance resume.                   */
/* ------------------------------------------------------------------ */

describe("V4 AC-04 a maintenance park resumes at its declared end with preservation routing", () => {
  test("a preserved session resumes through the delivered route and the capsule gains one resumed frame", async () => {
    const ref = "GH-5591";
    const harness = createOperatorHarness({ label: "gh557-maint-resume", ref });
    try {
      harness.seedLane({ ref, sessionId: "ses-maint-1" });
      const folder = changeFolderFor(harness, ref);
      const eventsPath = join(folder, "events.jsonl");
      const until = isoAheadOf(harness, 2_000);

      const stop = await harness.run([
        "--json",
        "dispatch",
        "stop",
        ref,
        "--cause",
        "maintenance",
        "--until",
        until,
      ]);
      expect(stop.exit).toBe(0);

      const run = await harness.run(["--json", "dispatch", ref]);
      expect(run.exit).toBe(0);

      const parks = readParks(harness);
      const recovered = newestParkFor(parks, ref);
      expect(recovered?.recoveryState).toBe("recovered");
      expect(recovered?.cause).toBe("maintenance");
      expect(recovered?.preservation).toBe("preserved");
      expect(Date.parse(recovered?.recoveredAt ?? "")).toBeGreaterThanOrEqual(Date.parse(until));

      const parsed = parseCapsuleEvents(
        existsSync(eventsPath) ? readFileSync(eventsPath, "utf8") : "",
      );
      expect(parsed.ok).toBe(true);
      const frames = parsed.ok ? parsed.events : [];
      const paused = frames.filter((event) => event.kind === PAUSED_KIND);
      const resumed = frames.filter((event) => event.kind === RESUMED_KIND);
      expect(paused).toHaveLength(1);
      expect(resumed).toHaveLength(1);
      const pausedPayload = dataRecord(paused[0]?.payload);
      const resumedPayload = dataRecord(resumed[0]?.payload);
      expect(pausedPayload.until).toBe(until);
      expect(resumedPayload.episodeId).toBe(pausedPayload.episodeId);
      expect(RESUMED_BY_VALUES).toContain(String(resumedPayload.resumedBy));
      expect(resumedPayload.preservation).toBe("preserved");
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("a session that cannot be preserved routes to the interrupted-lane recovery with the verdict recorded", async () => {
    const ref = "GH-5592";
    let scriptedSessionCounter = 0;
    let sessionResumeAttempts = 0;
    const failingSession = "ses-maint-2";
    const guarded = createGuardedRunner({
      session: (invocation) => {
        const marker = invocation.args.indexOf("--session");
        const id = marker >= 0 ? invocation.args[marker + 1] : undefined;
        if (id === failingSession) {
          sessionResumeAttempts += 1;
          return {
            sessionId: failingSession,
            stdout: "",
            stderr: "session state not preserved",
            status: 3,
            timedOut: false,
          };
        }
        scriptedSessionCounter += 1;
        const answer = defaultSessionAnswer(invocation);
        return {
          sessionId:
            answer.sessionId === "ses-acceptance-default"
              ? `ses-parity-${scriptedSessionCounter}`
              : answer.sessionId,
          stdout: answer.stdout,
          stderr: answer.stderr,
          status: answer.status,
          timedOut: answer.timedOut,
        };
      },
    });
    const harness = createOperatorHarness({
      label: "gh557-maint-recovery",
      ref,
      guarded,
    });
    try {
      harness.seedLane({ ref, sessionId: failingSession });
      const folder = changeFolderFor(harness, ref);
      const eventsPath = join(folder, "events.jsonl");
      const now = harness.clock.nowIso();
      const until = isoAheadOf(harness, 2_000);
      const episodeId = `pause-maintenance-${ref}-acceptance`;
      const park: QueueParkRecord = {
        schema: "delivery.queue.park.v1",
        ref,
        repository: harness.repository,
        cause: "maintenance",
        conditionType: "provider-window",
        condition: { type: "provider-window", expiresAt: until },
        recheckMs: 60_000,
        evaluatedAt: now,
        recoveryState: "parked",
        until,
        graceDeadline: new Date(Date.parse(now) + 20_000).toISOString(),
        windowEnd: until,
        stoppedAt: now,
        preservation: "session-state-not-preserved",
        episodeId,
        recordedAt: now,
      };
      const fence = harness.store.acquireFence(`seed-park-${ref}`);
      expect(fence.ok).toBe(true);
      if (fence.ok) {
        try {
          const appended = harness.store.append(fence.value.handle, {
            kind: QUEUE_PARK_RECORD_KIND,
            recordKey: queueParkRecordKey(ref),
            payload: park as never,
          });
          expect(appended.ok).toBe(true);
        } finally {
          harness.store.releaseFence(fence.value.handle);
        }
      }
      writeFileSync(
        eventsPath,
        `${openedLine(ref, "acceptance-maint-opened")}${frameLine(
          {
            sequence: 2,
            eventKey: "acceptance-maint-paused",
            kind: PAUSED_KIND,
            writer: DISPATCH_WRITER,
            occurredAt: CAPSULE_NOW,
            payload: { cause: "maintenance", startedAt: now, episodeId, until },
          },
          ref,
        )}`,
        "utf8",
      );

      await harness.run(["--json", "dispatch", ref]);

      const parks = readParks(harness);
      const recovered = newestParkFor(parks, ref);
      expect(recovered?.recoveryState).toBe("recovered");
      expect(recovered?.cause).toBe("maintenance");
      expect(recovered?.preservation).toBe("session-state-not-preserved");
      expect(recovered?.episodeId).toBe(episodeId);
      expect(sessionResumeAttempts).toBe(0);
      const preservedRecords = parks.filter(
        (park) => park.ref === ref && park.preservation === "session-state-not-preserved",
      );
      expect(preservedRecords.length).toBeGreaterThanOrEqual(1);

      const parsed = parseCapsuleEvents(
        existsSync(eventsPath) ? readFileSync(eventsPath, "utf8") : "",
      );
      expect(parsed.ok).toBe(true);
      const frames = parsed.ok ? parsed.events : [];
      const resumed = frames.filter((event) => event.kind === RESUMED_KIND);
      expect(resumed).toHaveLength(1);
      const resumedPayload = dataRecord(resumed[0]?.payload);
      expect(resumedPayload.preservation).toBe("session-state-not-preserved");
    } finally {
      harness.dispose();
    }
  }, 60_000);
});

/* ------------------------------------------------------------------ */
/* V5 — AC-05: owner-hold precedence until the operator resume.        */
/* ------------------------------------------------------------------ */

describe("V5 AC-05 an owner-hold park survives every automatic pass until the operator releases it", () => {
  test("peak passes and a fresh daemon start leave the park byte-unchanged; the operator resume closes it as operator", async () => {
    const ref = "GH-5601";
    const harness = createOperatorHarness({ label: "gh557-owner-hold-precedence", ref });
    try {
      harness.seedLane({ ref, sessionId: "ses-oh-2" });
      const folder = changeFolderFor(harness, ref);
      const eventsPath = join(folder, "events.jsonl");

      const stop = await harness.run(["--json", "dispatch", "stop", ref, "--cause", "owner-hold"]);
      expect(stop.exit).toBe(0);

      const parkBefore = newestParkFor(readParks(harness), ref);
      expect(parkBefore?.recoveryState).toBe("parked");
      const parkBytesBefore = JSON.stringify(parkBefore ?? null);

      await harness.run(["--json", "dispatch", ref]);
      await harness.run(["--json", "dispatch", ref]);

      const parkAfter = newestParkFor(readParks(harness), ref);
      expect(JSON.stringify(parkAfter ?? null)).toBe(parkBytesBefore);
      expect(parkAfter?.recoveryState).toBe("parked");

      const framesWhileHeld = parseCapsuleEvents(
        existsSync(eventsPath) ? readFileSync(eventsPath, "utf8") : "",
      );
      expect(framesWhileHeld.ok).toBe(true);
      const resumedWhileHeld = framesWhileHeld.ok
        ? framesWhileHeld.events.filter((event) => event.kind === RESUMED_KIND)
        : [];
      expect(resumedWhileHeld).toHaveLength(0);

      const release = await harness.run([
        "--json",
        "queue",
        "release",
        ref,
        "--holder",
        "operator-acceptance",
      ]);
      expect(release.exit).toBe(0);

      const parkReleased = newestParkFor(readParks(harness), ref);
      expect(parkReleased?.recoveryState).not.toBe("parked");

      const framesAfterRelease = parseCapsuleEvents(
        existsSync(eventsPath) ? readFileSync(eventsPath, "utf8") : "",
      );
      expect(framesAfterRelease.ok).toBe(true);
      const frames = framesAfterRelease.ok ? framesAfterRelease.events : [];
      const paused = frames.filter((event) => event.kind === PAUSED_KIND);
      const resumed = frames.filter((event) => event.kind === RESUMED_KIND);
      expect(paused).toHaveLength(1);
      expect(resumed).toHaveLength(1);
      const resumedPayload = dataRecord(resumed[0]?.payload);
      expect(resumedPayload.resumedBy).toBe("operator");
      expect(typeof resumedPayload.endedAt).toBe("string");
      expect(resumedPayload.episodeId).toBe(dataRecord(paused[0]?.payload).episodeId);
    } finally {
      harness.dispose();
    }
  }, 60_000);
});

/* ------------------------------------------------------------------ */
/* V6 — AC-06: the pause and its end in a closed-out change's record.  */
/* ------------------------------------------------------------------ */

const EPISODE_CAUSES: readonly {
  readonly cause: string;
  readonly until?: string;
  readonly resumedBy: string;
}[] = [
  { cause: "peak-window", until: "2027-01-01T12:00:00.000Z", resumedBy: "window-end" },
  { cause: "quota-exhausted", until: "2027-01-01T13:00:00.000Z", resumedBy: "window-end" },
  { cause: "balance-below-floor", resumedBy: "operator" },
  { cause: "owner-hold", resumedBy: "operator" },
  { cause: "maintenance", until: "2027-01-01T14:00:00.000Z", resumedBy: "daemon-recovery" },
];

const closedOutCapsuleText = (ref: string): string => {
  const lines: string[] = [openedLine(ref, "acceptance-pause-opened")];
  let sequence = 2;
  for (const [index, entry] of EPISODE_CAUSES.entries()) {
    const episodeId = `episode-acceptance-${entry.cause}`;
    lines.push(
      frameLine(
        {
          sequence,
          eventKey: `acceptance-paused-${entry.cause}`,
          kind: PAUSED_KIND,
          writer: DISPATCH_WRITER,
          occurredAt: CAPSULE_NOW,
          payload: {
            cause: entry.cause,
            startedAt: CAPSULE_NOW,
            episodeId,
            ...(entry.until === undefined ? {} : { until: entry.until }),
          },
        },
        ref,
      ),
    );
    sequence += 1;
    lines.push(
      frameLine(
        {
          sequence,
          eventKey: `acceptance-resumed-${entry.cause}`,
          kind: RESUMED_KIND,
          writer: DISPATCH_WRITER,
          occurredAt: CAPSULE_NOW,
          payload: {
            episodeId,
            endedAt: CAPSULE_NOW,
            resumedBy: entry.resumedBy,
            preservation: "preserved",
          },
        },
        ref,
      ),
    );
    sequence += 1;
    if (index === EPISODE_CAUSES.length - 1) {
      lines.push(
        frameLine(
          {
            sequence,
            eventKey: "acceptance-pause-closed",
            kind: "capsule.closed",
            writer: "closeout",
            occurredAt: CAPSULE_NOW,
            payload: {
              decisionCounts: { promoted: 0, rejected: 0 },
              eventCount: sequence,
              digest: "acceptance-pause-closed-out",
            },
          },
          ref,
        ),
      );
    }
  }
  return lines.join("");
};

describe("V6 AC-06 every lane-episode cause leaves one paused/resumed pair in the change's own record", () => {
  test("the v6 reader accepts the five cause pairs under one episode id each, inside a closed-out capsule", () => {
    const ref = "GH-240";
    const parsed = parseCapsuleEvents(closedOutCapsuleText(ref));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error("expected the closed-out pause capsule to parse");

    for (const entry of EPISODE_CAUSES) {
      const paused = parsed.events.filter(
        (event) => event.kind === PAUSED_KIND && dataRecord(event.payload).cause === entry.cause,
      );
      const resumed = parsed.events.filter(
        (event) =>
          event.kind === RESUMED_KIND &&
          dataRecord(event.payload).episodeId === dataRecord(paused[0]?.payload).episodeId,
      );
      expect(paused).toHaveLength(1);
      expect(resumed).toHaveLength(1);
      const pausedPayload = dataRecord(paused[0]?.payload);
      expect(pausedPayload.startedAt).toBe(CAPSULE_NOW);
      if (entry.until === undefined) {
        expect(Object.hasOwn(pausedPayload, "until")).toBe(false);
      } else {
        expect(pausedPayload.until).toBe(entry.until);
      }
      expect(dataRecord(resumed[0]?.payload).resumedBy).toBe(entry.resumedBy);
      expect(paused[0]?.writer).toBe(DISPATCH_WRITER);
      expect(resumed[0]?.writer).toBe(DISPATCH_WRITER);
    }

    const closed = parsed.events[parsed.events.length - 1];
    expect(closed?.kind).toBe("capsule.closed");
    const lastPaused = parsed.events.filter((event) => event.kind === PAUSED_KIND).at(-1);
    expect(parsed.events.indexOf(lastPaused ?? closed)).toBeLessThan(parsed.events.indexOf(closed));
  }, 30_000);

  test("older capsules parse byte-identically with no migration beside the new vocabulary", () => {
    const older = eventsText([
      makeEvent(1, "capsule.opened", "contract", payloadFor("capsule.opened"), {
        eventKey: "acceptance-older-opened",
        schemaId: "delivery.capsule.event.v5",
      }),
      makeEvent(2, "phase.transition", "phase", payloadFor("phase.transition"), {
        eventKey: "acceptance-older-phase",
        schemaId: "delivery.capsule.event.v5",
      }),
      makeEvent(3, "gate.outcome", "verify", payloadFor("gate.outcome"), {
        eventKey: "acceptance-older-gate",
        schemaId: "delivery.capsule.event.v5",
      }),
    ]);
    const parsed = parseCapsuleEvents(older);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error("expected the older capsule to parse");
    expect(parsed.events).toHaveLength(3);
    const roundTripped = parsed.events.map((event) => serializeCapsuleEvent(event)).join("");
    expect(roundTripped).toBe(older);
  }, 30_000);
});

/* ------------------------------------------------------------------ */
/* V7 — AC-06: the stop/resume capsule concurrency rehearsal.          */
/* ------------------------------------------------------------------ */

describe("V7 AC-06 a stop close and a resume close serialize on the same capsule under the append lock", () => {
  test("the resume producer loses the held lock retryable, writes zero bytes, and lands once after release", () => {
    const ref = "GH-240";
    const seedText = `${openedLine(ref, "acceptance-rehearsal-opened")}${frameLine(
      {
        sequence: 2,
        eventKey: "acceptance-rehearsal-paused",
        kind: PAUSED_KIND,
        writer: DISPATCH_WRITER,
        occurredAt: CAPSULE_NOW,
        payload: { cause: "owner-hold", startedAt: CAPSULE_NOW, episodeId: "episode-rehearsal" },
      },
      ref,
    )}`;
    const folder = "/changes/2026-11/2026-11-07--GH-240--pause-rehearsal";
    const eventsFile = `${folder}/events.jsonl`;
    const lockFile = `${eventsFile}.lock`;
    const memory = makeMemoryFs({
      directories: ["/changes", "/changes/2026-11", folder],
      files: { [eventsFile]: seedText },
    });
    const base = memory.fs;

    let lockHeldAtAttempt = false;
    let bytesAtAttempt: string | undefined;
    let racedResult: unknown;
    let onAppend: (() => void) | undefined;

    const reentrant = {
      ...base,
      appendFile: (path: string, text: string) => {
        base.appendFile(path, text);
        const hook = onAppend;
        onAppend = undefined;
        hook?.();
      },
    };

    const patientLock = { sleep: () => undefined, maxAttempts: 8, retryMs: 1 };
    const oneShotLock = { sleep: () => undefined, maxAttempts: 1, retryMs: 1 };

    const stopProducer = createCapsuleFileRuntime({
      changesDirectory: "/changes",
      fs: reentrant,
      nowIso: () => CAPSULE_NOW,
      lock: patientLock,
      rules: capsuleRules,
    });
    const resumeProducer = createCapsuleFileRuntime({
      changesDirectory: "/changes",
      fs: base,
      nowIso: () => CAPSULE_NOW,
      lock: oneShotLock,
      rules: capsuleRules,
    });
    const _reader = createCapsuleFileRuntime({
      changesDirectory: "/changes",
      fs: base,
      nowIso: () => CAPSULE_NOW,
      lock: patientLock,
      rules: capsuleRules,
    });

    onAppend = () => {
      lockHeldAtAttempt = memory.files.has(lockFile);
      bytesAtAttempt = memory.files.get(eventsFile);
      racedResult = resumeProducer.append({
        changeRef: ref,
        workspaceChangesDirectory: "/changes",
        writer: "phase",
        kind: "phase.transition",
        eventKey: "acceptance-rehearsal-resumed",
        payload: { phaseId: "resume", operation: "close", outcome: "episode-rehearsal" },
        runId: "run-rehearsal-resume",
      });
    };

    const first = stopProducer.append({
      changeRef: ref,
      workspaceChangesDirectory: "/changes",
      writer: "phase",
      kind: "phase.transition",
      eventKey: "acceptance-rehearsal-stop",
      payload: { phaseId: "stop", operation: "close", outcome: "episode-rehearsal" },
      runId: "run-rehearsal-stop",
    });

    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error(first.detail);
    expect(first.appended).toBe(true);
    expect(first.sequence).toBe(3);

    expect(lockHeldAtAttempt).toBe(true);
    if (typeof racedResult !== "object" || racedResult === null) {
      throw new Error("the racing resume producer did not run");
    }
    const raced = racedResult as {
      readonly ok: boolean;
      readonly code?: string;
      readonly retryable?: boolean;
    };
    expect(raced.ok).toBe(false);
    expect(raced.code).toBe("state.lock.busy");
    expect(raced.retryable).toBe(true);
    expect(memory.files.get(eventsFile)).toBe(bytesAtAttempt);
    expect(memory.files.get(lockFile)).toBeUndefined();

    const retry = resumeProducer.append({
      changeRef: ref,
      workspaceChangesDirectory: "/changes",
      writer: "phase",
      kind: "phase.transition",
      eventKey: "acceptance-rehearsal-resumed",
      payload: { phaseId: "resume", operation: "close", outcome: "episode-rehearsal" },
      runId: "run-rehearsal-resume",
    });
    expect(retry.ok).toBe(true);
    if (!retry.ok) throw new Error(retry.detail);
    expect(retry.appended).toBe(true);
    expect(retry.sequence).toBe(4);

    const finalText = memory.files.get(eventsFile) ?? "";
    expect(finalText.endsWith("\n")).toBe(true);
    const parsed = parseCapsuleEvents(finalText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error("expected the rehearsed capsule to parse");
    expect(parsed.events.map((event) => event.sequence)).toEqual([1, 2, 3, 4]);
    const pausedFrames = parsed.events.filter((event) => event.kind === PAUSED_KIND);
    expect(pausedFrames).toHaveLength(1);
    expect(dataRecord(pausedFrames[0]?.payload).episodeId).toBe("episode-rehearsal");
    const eventKeys = parsed.events.map((event) => event.eventKey);
    expect(new Set(eventKeys).size).toBe(eventKeys.length);
  }, 30_000);
});
