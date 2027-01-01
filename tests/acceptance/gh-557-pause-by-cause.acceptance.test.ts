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
 *   V8  an automatic peak-window park's `delivery.paused` frame
 *       through the production run-path park wiring ........... AC-06
 *
 * No coder phase edits this file. All cases ride the delivered fixture
 * harnesses (the dispatch golden scenario, the operator production harness,
 * the production composition harnesses, the capsule append fixtures) and the
 * shipped pure readers — no host systemd, no provider internals, no real
 * child process.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createCapsuleFileRuntime } from "../../packages/adapters/src/file/capsule";
import { type CliStreams, runCli } from "../../packages/cli/src/index";
import { createProductionComposer } from "../../packages/cli/src/production";
import { type DispatchPorts, runDispatch } from "../../packages/core/src/app/dispatch";
import { evaluateDispatchPeakResume } from "../../packages/core/src/app/dispatch-peak-pause";
import { readQueueParks } from "../../packages/core/src/app/queue";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import type {
  HarnessSessionPort,
  QueueParkRecord,
  StateStorePort,
} from "../../packages/core/src/contracts/index";
import { parseCapsuleEvents, serializeCapsuleEvent } from "../../packages/core/src/domain/capsule";
import { evaluateParkRecord } from "../../packages/core/src/domain/queue-park";
import {
  createNodeStateEdge,
  createSingleStateStore,
  STATE_SCHEMA_VERSION,
} from "../../packages/core/src/state/index";
import {
  CAPSULE_NOW,
  capsuleRules,
  eventsText,
  makeEvent,
  makeMemoryFs,
  payloadFor,
} from "../fixtures/capsule/harness";
import { createCommandScenario, readsFrom } from "../fixtures/dispatch/golden/harness";
import {
  COMPLETED_EVIDENCE,
  createDispatchState,
  createScriptedHarness,
} from "../fixtures/dispatch/harness";
import { createOperatorHarness, type OperatorHarness } from "../fixtures/dispatch/operator/harness";
import { seedDispatchLane } from "../fixtures/dispatch/parity/lane";
import { createGuardedRunner } from "../fixtures/dispatch/parity/process-runner";
import { streamStarterFromRunner } from "../fixtures/harness/stream";
import { cloneScopeFor } from "../fixtures/projects/state-scope";
import {
  createProductionQueueHarness,
  DEFAULT_MODE_PROVIDER_PROFILES_CONFIG,
  makeCheckout,
  makeHarnessHome,
  PROVIDER_PROFILES_CONFIG_FILE,
  removeHome,
} from "../fixtures/queue/production/harness";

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

const readParks = (harness: { readonly store: StateStorePort }): readonly QueueParkRecord[] => {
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

/**
 * One composed production program whose process tree keeps the lane's session
 * alive across the first TERM, so the real `dispatch stop --cause maintenance`
 * path classifies the escalated stop as `session-state-not-preserved`.
 */
const createEscalatingStopWorld = (options: {
  readonly label: string;
  readonly ref: string;
  readonly failingSession: string;
}) => {
  const origin = "https://github.com/owner/repo.git";
  const repository = "github.com/owner/repo";
  const root = makeHarnessHome(options.label);
  const checkout = makeCheckout(root, "checkout", origin);
  const brandResult = resolveBrandIdentity({ workingName: "delivery-os" });
  if (!brandResult.ok) throw new Error("brand resolution failed");
  const brand = brandResult.value;
  const home = join(root, "home");
  mkdirSync(home, { recursive: true });
  const stateDirectory = cloneScopeFor({
    cwd: checkout.directory,
    hostRoot: join(home, brand.stateDirectoryName),
    home,
    brand,
  }).scope.stateLocation;
  const store = createSingleStateStore(
    {
      level: "local",
      workspaceId: "default",
      fenceNamespace: "cli",
      schemaVersion: STATE_SCHEMA_VERSION,
      stateDirectory,
    },
    { driver: "jsonl", edge: createNodeStateEdge() },
  );
  let nowMs = Date.parse("2026-11-12T06:30:00.000Z");
  const nowIso = (): string => new Date(nowMs).toISOString();
  let survivesTerm = true;
  const pid = 480557;
  const signal = (_pid: number, sig: "SIGTERM" | "SIGKILL"): boolean => {
    if (sig === "SIGKILL") survivesTerm = false;
    return true;
  };
  const terminateTree = {
    list: () =>
      survivesTerm ? [{ pid, argv: ["opencode", "run", "--session", options.failingSession] }] : [],
    signalTree: signal,
    signalPid: signal,
    signalGroup: signal,
  };
  let spawnOrdinal = 0;
  let failingSessionResumes = 0;
  const guarded = createGuardedRunner({
    session: (invocation) => {
      const marker = invocation.args.indexOf("--session");
      const resumed = marker >= 0 ? invocation.args[marker + 1] : undefined;
      if (resumed === options.failingSession) failingSessionResumes += 1;
      const sessionId = resumed ?? `ses-acceptance-${String(++spawnOrdinal)}`;
      return {
        sessionId,
        stdout: JSON.stringify({
          session: { id: sessionId },
          result: { completion: "complete" },
        }),
        stderr: "",
        status: 0,
        timedOut: false,
      };
    },
  });
  const program = createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment: {
      HOME: home,
      PATH: "/synthetic/bin:/synthetic/usr/bin",
      HARNESS_MODEL: "synthetic/model-large",
      HARNESS_SMALL_MODEL: "synthetic/model-small",
    },
    cwd: checkout.directory,
    homeDirectory: home,
    workingName: "delivery-os",
    repositoryFacts: { originUrl: origin },
    harnessTerminateTree: terminateTree,
    harnessSpawnRunner: guarded.runner,
    harnessSpawnStarter: streamStarterFromRunner(guarded.runner),
    gitChildRunner: guarded.gitRunner,
    gitPushRunner: guarded.pushRunner,
    credentials: {
      resolve: () => ({ ok: true, material: { value: "synthetic-acceptance" } }),
    },
    githubTransport: {
      send: async (request) =>
        request.url.includes("/issues/")
          ? {
              status: 200,
              body: { number: 1, title: "Acceptance issue", state: "open", labels: [], body: "" },
            }
          : { status: 200, body: { items: [] } },
    },
    dispatchDelay: async (ms: number) => {
      nowMs += ms;
    },
    clock: { nowMs: () => nowMs, nowIso },
    processId: process.pid,
  })(brand);
  let runOrdinal = 0;
  const run = async (argv: readonly string[]) => {
    const out: string[] = [];
    const err: string[] = [];
    const streams: CliStreams = {
      stdout: { write: (chunk: string) => out.push(chunk) },
      stderr: { write: (chunk: string) => err.push(chunk) },
    };
    runOrdinal += 1;
    const exit = await runCli(argv, streams, {
      brand,
      clock: { now: () => nowMs },
      newRunId: () => `run-acceptance-${String(runOrdinal)}`,
      secrets: [],
      program,
    });
    const stdout = out.join("");
    const trimmed = stdout.trim();
    const envelope =
      trimmed.startsWith("{") && trimmed.endsWith("}")
        ? (JSON.parse(trimmed) as { readonly data?: unknown })
        : undefined;
    return { exit, stdout, stderr: err.join(""), envelope };
  };
  return {
    checkout: checkout.directory,
    repository,
    store,
    clock: { nowIso },
    run,
    failingSessionResumes: () => failingSessionResumes,
    seed: () => {
      seedDispatchLane(store, {
        ref: options.ref,
        repository,
        sessionId: options.failingSession,
        recordedAt: nowIso(),
      });
    },
    dispose: () => removeHome(root),
  };
};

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

  test("a stop-driven session that cannot be preserved routes to the interrupted-lane recovery with the verdict recorded", async () => {
    const ref = "GH-5592";
    const failingSession = "ses-maint-2";
    const world = createEscalatingStopWorld({
      label: "gh557-maint-recovery",
      ref,
      failingSession,
    });
    try {
      world.seed();
      const folder = join(
        world.checkout,
        "doc",
        "changes",
        "2026-11",
        `2026-11-12--${ref}--pause-acceptance`,
      );
      mkdirSync(folder, { recursive: true });
      const eventsPath = join(folder, "events.jsonl");
      expect((await world.run(["--json", "queue", "add", ref])).exit).toBe(0);
      const until = new Date(Date.parse(world.clock.nowIso()) + 2_000).toISOString();

      const stop = await world.run([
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
      const stopData = dataRecord(stop.envelope?.data);
      expect(stopData.cause).toBe("maintenance");
      expect(stopData.until).toBe(until);
      expect(stopData.preservation).toBe("session-state-not-preserved");
      const episodeId = typeof stopData.episodeId === "string" ? stopData.episodeId : "";
      expect(episodeId.length).toBeGreaterThan(0);

      const parkedAfterStop = newestParkFor(readParks(world), ref);
      expect(parkedAfterStop?.recoveryState).toBe("parked");
      expect(parkedAfterStop?.cause).toBe("maintenance");
      expect(parkedAfterStop?.preservation).toBe("session-state-not-preserved");
      expect(parkedAfterStop?.until).toBe(until);
      expect(parkedAfterStop?.episodeId).toBe(episodeId);

      await world.run(["--json", "dispatch", ref]);

      const parks = readParks(world);
      const recovered = newestParkFor(parks, ref);
      expect(recovered?.recoveryState).toBe("recovered");
      expect(recovered?.cause).toBe("maintenance");
      expect(recovered?.preservation).toBe("session-state-not-preserved");
      expect(recovered?.episodeId).toBe(episodeId);
      expect(Date.parse(recovered?.recoveredAt ?? "")).toBeGreaterThanOrEqual(Date.parse(until));
      expect(world.failingSessionResumes()).toBe(0);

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
      expect(pausedPayload.cause).toBe("maintenance");
      expect(pausedPayload.until).toBe(until);
      expect(pausedPayload.episodeId).toBe(episodeId);
      expect(resumedPayload.episodeId).toBe(episodeId);
      expect(resumedPayload.preservation).toBe("session-state-not-preserved");
      expect(RESUMED_BY_VALUES).toContain(String(resumedPayload.resumedBy));
    } finally {
      world.dispose();
    }
  }, 60_000);

  test("the owning invocation sources the maintenance wait and holds the session until the declared end", async () => {
    const state = createDispatchState("gh557-maint-wait");
    const scripted = createScriptedHarness({ sessionId: "ses-wait-1" });
    try {
      const ref = "GH-5691";
      seedDispatchLane(state.store, {
        ref,
        repository: "github.com/owner/repo",
        sessionId: "ses-wait-1",
      });
      let nowMs = Date.parse("2026-11-12T06:30:00.000Z");
      const until = "2026-11-12T06:31:00.000Z";
      const park: QueueParkRecord = {
        schema: "delivery.queue.park.v1",
        ref,
        repository: "github.com/owner/repo",
        cause: "maintenance",
        conditionType: "provider-window",
        condition: { type: "provider-window", expiresAt: until },
        recheckMs: 60_000,
        evaluatedAt: new Date(nowMs).toISOString(),
        recoveryState: "parked",
        until,
        graceDeadline: "2026-11-12T06:30:20.000Z",
        windowEnd: until,
        stoppedAt: new Date(nowMs).toISOString(),
        preservation: "preserved",
        episodeId: "pause-maintenance-GH-5691-acceptance",
        recordedAt: new Date(nowMs).toISOString(),
      };
      const parks = [park];
      const recoveries: QueueParkRecord[] = [];
      const resumeFrames: string[] = [];
      let spawnAt: string | undefined;
      const harness: HarnessSessionPort = {
        ...scripted.port,
        spawn: async (input) => {
          spawnAt = new Date(nowMs).toISOString();
          return scripted.port.spawn(input);
        },
      };
      const ports: DispatchPorts = {
        store: state.store,
        fenceToken: state.fenceToken,
        harness,
        harnessKind: "opencode",
        descriptor: { kind: "host", workDirectory: state.root, environment: [] },
        prompt: "deliver GH-5691",
        ref,
        evidenceClass: "pilot",
        repository: "github.com/owner/repo",
        handoverState: "dual-run",
        nowIso: () => new Date(nowMs).toISOString(),
        newAttemptId: () => "attempt-gh557-wait",
        newDivergenceId: () => "DIV-gh557-wait",
        readTruth: async () => readsFrom(),
        claimLease: () => ({
          ok: true as const,
          leaseId: "lease-gh557-wait",
          heartbeatAt: new Date(nowMs).toISOString(),
        }),
        releaseLease: () => true,
        phaseLedger: { completed: 3, total: 9, variant: "full" as const },
        waitForCadence: (cadenceMs: number) => {
          nowMs += cadenceMs;
          return { promise: Promise.resolve(), cancel: () => {} };
        },
        peak: {
          watchEnabled: false,
          rulesFor: () => undefined,
          parks: () => parks,
          recoverParks: () => ({ ok: true as const }),
          unexpiredStandingPark: () => undefined,
          stop: async () => "preserved" as const,
          appendPark: (record) => {
            parks.push(record);
            return true;
          },
          appendRecovery: (record) => {
            recoveries.push(record);
            parks.push(record);
            return true;
          },
          appendResumeFrame: ({ resumedBy }) => {
            resumeFrames.push(resumedBy ?? "");
          },
          holdActive: () => false,
          newEpisodeId: () => "episode-maint",
          branch: () => "main-tools",
          resumeSession: async () => true,
          reenter: async () => true,
          restartCount: () => 0,
          restartBound: () => 3,
          economics: () => ({ prefillCost: null, uniqueProgress: null }),
          recoveryAdmission: "budget-only",
          escalate: () => {},
        },
      };
      const result = await runDispatch(ports);
      expect(result.ok).toBe(true);
      expect(spawnAt).toBeDefined();
      expect(Date.parse(spawnAt ?? "")).toBeGreaterThanOrEqual(Date.parse(until));
      expect(recoveries.some((record) => record.recoveryState === "recovered")).toBe(true);
      expect(resumeFrames).toEqual(["window-end"]);
    } finally {
      state.dispose();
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
      if (parkBefore === undefined) throw new Error("expected an owner-hold park");
      const parkBytesBefore = JSON.stringify(parkBefore);

      await harness.run(["--json", "dispatch", ref]);
      await harness.run(["--json", "dispatch", ref]);

      const parkAfter = newestParkFor(readParks(harness), ref);
      expect(JSON.stringify(parkAfter ?? null)).toBe(parkBytesBefore);
      expect(parkAfter?.recoveryState).toBe("parked");

      // The recheck interval has elapsed across the automatic passes; a queue
      // mutation's recovery pass (no lease held on the repository) must still
      // leave the owner-hold record byte-unchanged.
      expect((await harness.run(["--json", "queue", "add", "GH-5699"])).exit).toBe(0);
      expect(JSON.stringify(newestParkFor(readParks(harness), ref) ?? null)).toBe(parkBytesBefore);

      // Advance past the park's own recheck interval so the evaluation is due:
      // the owner-hold precedence must hold on the due path too, never only
      // because the not-yet-due branch short-circuits.
      const parkEvaluatedAtMs = Date.parse(parkBefore.evaluatedAt);
      const afterRecheckMs = Math.max(
        Date.parse(harness.clock.nowIso()),
        Number.isFinite(parkEvaluatedAtMs) ? parkEvaluatedAtMs + parkBefore.recheckMs : 0,
      );
      expect(afterRecheckMs - parkEvaluatedAtMs).toBeGreaterThanOrEqual(parkBefore.recheckMs);
      const evaluation = evaluateParkRecord(parkBefore, afterRecheckMs, {
        providerAvailable: true,
        leaseHeldRepositories: [],
      });
      expect(evaluation.state).toBe("active");
      expect(evaluation.cause).toBe("owner-hold");

      const resumeCalls: string[] = [];
      const reenterCalls: number[] = [];
      const windowOutcome = await evaluateDispatchPeakResume({
        ref,
        parks: () => readParks(harness),
        rulesFor: () => undefined,
        nowMs: afterRecheckMs + 3_600_000,
        nowIso: () => new Date(afterRecheckMs + 3_600_000).toISOString(),
        holdActive: () => false,
        sessionRef: "ses-oh-2",
        branch: "main-tools",
        restartCount: 0,
        restartBound: 3,
        economics: { prefillCost: null, uniqueProgress: null },
        resumeSession: async (input) => {
          resumeCalls.push(input.sessionRef);
          return true;
        },
        reenter: async ({ ordinal }) => {
          reenterCalls.push(ordinal);
          return true;
        },
        escalate: () => undefined,
      });
      expect(windowOutcome.outcome).toBe("none");
      expect(resumeCalls).toEqual([]);
      expect(reenterCalls).toEqual([]);

      const daemonRecovery = await import("../../packages/core/src/domain/daemon-reconcile");
      const daemonAppends: QueueParkRecord[] = [];
      const daemonFrames: unknown[] = [];
      const daemonPass = await daemonRecovery.runDaemonStartParkRecovery({
        parks: readParks(harness),
        nowMs: afterRecheckMs + 3_600_000,
        nowIso: () => new Date(afterRecheckMs + 3_600_000).toISOString(),
        holdActive: false,
        sessionRefOf: () => "ses-oh-2",
        branchOf: () => "main-tools",
        restartCountOf: () => 0,
        restartBound: () => 3,
        economicsOf: () => ({ prefillCost: null, uniqueProgress: null }),
        appendRecovery: (record) => {
          daemonAppends.push(record);
          return true;
        },
        appendResumeFrame: (input) => {
          daemonFrames.push(input);
        },
        resumeSession: async () => true,
        reenterLane: async () => true,
        escalateExhaustion: () => undefined,
      });
      expect(daemonPass.resumed).toEqual([]);
      expect(daemonPass.recovered).toEqual([]);
      expect(daemonPass.skippedOwnerHold).toContain(ref);
      expect(daemonAppends).toEqual([]);
      expect(daemonFrames).toEqual([]);
      expect(JSON.stringify(newestParkFor(readParks(harness), ref) ?? null)).toBe(parkBytesBefore);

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

/* ------------------------------------------------------------------ */
/* V8 — AC-06: an automatic peak-window park's paused frame.           */
/* ------------------------------------------------------------------ */

const PEAK_ACCEPTANCE_CONFIG = `${DEFAULT_MODE_PROVIDER_PROFILES_CONFIG}`
  .replace(
    `      base:
        tier: build`,
    `      base:
        tier: build
        peakWindows:
          graceSeconds: 5
          windows:
            - { timezone: UTC, startSecondsOfDay: 21600, endSecondsOfDay: 36001, multiplier: 2, bufferBeforeSeconds: 5, bufferAfterSeconds: 5 }`,
  )
  .concat("lane:\n  liveness-interval: 1000\n  restart-budget: 3\n  disable-worktrees: true\n");

const admissionBeforeWindowClock = (admissionIso: string, watchStartIso: string) => {
  const admissionMs = Date.parse(admissionIso);
  let watchMs = Date.parse(watchStartIso);
  return {
    clock: {
      nowMs: () => admissionMs,
      nowIso: () => new Date(watchMs).toISOString(),
    },
    runCadenceWait: (cadenceMs: number) => {
      watchMs += cadenceMs;
      return { promise: Promise.resolve(), cancel: () => {} };
    },
  };
};

describe("V8 AC-06 an automatic peak-window park writes its delivery.paused frame to the ref's capsule", () => {
  test("a window-open run-path park appends one delivery.paused frame with cause, until and episodeId", async () => {
    const ref = "GH-5591";
    const origin = "https://github.com/owner/repo.git";
    const brandResult = resolveBrandIdentity({ workingName: "delivery-os" });
    if (!brandResult.ok) throw new Error("brand resolution failed");
    const brand = brandResult.value;
    const root = makeHarnessHome("gh557-auto-park-frame");
    let harness: ReturnType<typeof createProductionQueueHarness> | undefined;
    try {
      const checkout = makeCheckout(root, "checkout", origin);
      const folder = join(
        checkout.directory,
        "doc",
        "changes",
        "2026-11",
        `2026-11-08--${ref}--pause-acceptance`,
      );
      mkdirSync(folder, { recursive: true });
      const eventsPath = join(folder, "events.jsonl");
      writeFileSync(
        join(checkout.directory, brand.configDirectoryName, PROVIDER_PROFILES_CONFIG_FILE),
        PEAK_ACCEPTANCE_CONFIG,
      );
      harness = createProductionQueueHarness({
        label: "gh557-auto-park-frame",
        workingDirectory: checkout.directory,
        originUrl: origin,
        ...admissionBeforeWindowClock("2026-11-08T05:59:50.000Z", "2026-11-08T10:00:00.000Z"),
      });
      expect((await harness.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);
      await harness.run(["dispatch", ref, "--json"]);

      const parks = readQueueParks(harness.store);
      expect(parks.ok).toBe(true);
      if (!parks.ok) return;
      const parked = parks.records.find(
        (record) =>
          record.ref === ref && record.cause === "peak-window" && record.recoveryState === "parked",
      );
      expect(parked).toBeDefined();

      const parsed = parseCapsuleEvents(
        existsSync(eventsPath) ? readFileSync(eventsPath, "utf8") : "",
      );
      expect(parsed.ok).toBe(true);
      const frames = parsed.ok ? parsed.events : [];
      const paused = frames.filter((event) => event.kind === PAUSED_KIND);
      expect(paused).toHaveLength(1);
      const payload = dataRecord(paused[0]?.payload);
      expect(payload.cause).toBe("peak-window");
      expect(payload.until).toBe(parked?.until);
      expect(payload.episodeId).toBe(parked?.episodeId);
      expect(paused[0]?.writer).toBe(DISPATCH_WRITER);
      expect(paused[0]?.workItemRef).toBe(ref);
    } finally {
      harness?.dispose();
      removeHome(root);
    }
  }, 60_000);
});
