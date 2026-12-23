/**
 * GH-661 deterministic foreground cancellation and durable release helper.
 *
 * Extracts the deterministic semantics that live beside TC-DAEMON-121:
 * a manual clock drives the resident loop, a recording signal host delivers
 * SIGTERM, and the durable instance records prove the release. No wall-clock
 * value is measured or asserted here, so this coverage survives a later
 * transfer of the latency predicate to a dedicated CI job.
 */
import { createDaemonCommandDefinition } from "../../../packages/cli/src/commands/daemon";
import { createDaemonCommandRuntime } from "../../../packages/cli/src/daemon-compose";
import { readDaemonInstance, readDaemonLanes } from "../../../packages/core/src/app/index";
import {
  createMountClock,
  createMountHarness,
  type MountClock,
  mountComposition,
} from "./mount-harness";
import { appendLane } from "./mount-states";

export const DETERMINISTIC_STOP_CASE_ID =
  "TC-DAEMON-121 deterministic daemon cancellation/release semantics";

export type DeterministicStopSummary = {
  readonly samples: number;
  readonly failed: boolean;
  readonly failureCode: string | undefined;
  readonly cancelledObserved: boolean;
  readonly terminalOperations: readonly string[];
  readonly releaseReasons: readonly string[];
  readonly detachedLanes: number;
  readonly signalsRegisteredAfter: number;
};

type StopSignalHost = {
  readonly host: {
    readonly once: (event: "SIGINT" | "SIGTERM", listener: () => void) => void;
    readonly removeListener: (event: "SIGINT" | "SIGTERM", listener: () => void) => void;
  };
  readonly deliver: (event: "SIGINT" | "SIGTERM") => void;
  readonly registered: () => number;
};

const createStopSignalHost = (): StopSignalHost => {
  const listeners = new Map<string, Set<() => void>>();
  return {
    host: {
      once: (event, listener) => {
        const set = listeners.get(event) ?? new Set();
        set.add(listener);
        listeners.set(event, set);
      },
      removeListener: (event, listener) => {
        listeners.get(event)?.delete(listener);
      },
    },
    deliver: (event) => {
      for (const listener of [...(listeners.get(event) ?? [])]) listener();
    },
    registered: () => [...listeners.values()].reduce((total, set) => total + set.size, 0),
  };
};

const settle = async (): Promise<void> => {
  for (let index = 0; index < 3; index += 1) await Promise.resolve();
};

const invoke = async (
  runtime: ReturnType<typeof createDaemonCommandRuntime>,
  argv: readonly string[],
) => {
  const definition = createDaemonCommandDefinition(runtime);
  const [subcommand, ...rest] = argv;
  const flags: Record<string, string | boolean> = {};
  const positionals: string[] = subcommand === undefined ? [] : [subcommand];
  for (const token of rest) flags[token] = true;
  return definition.handler({ positionals, flags, global: {} } as never);
};

const failureCodeOf = (result: unknown): string | undefined => {
  if (typeof result !== "object" || result === null) return undefined;
  if (!("error" in result)) return undefined;
  const error = (result as { readonly error?: { readonly code?: unknown } }).error;
  return typeof error?.code === "string" ? error.code : "unknown";
};

const isFailure = (result: unknown): boolean =>
  typeof result === "object" && result !== null && "error" in result;

type StopSample = {
  readonly failed: boolean;
  readonly failureCode: string | undefined;
  readonly cancelledObserved: boolean;
  readonly latestOperation: string | undefined;
  readonly releaseReason: string | undefined;
  readonly detachedLanes: number;
  readonly signalsRegisteredAfter: number;
};

const runStopSample = async (label: string): Promise<StopSample> => {
  const harness = createMountHarness({ label });
  try {
    const baseClock = createMountClock({ manual: true, sleepAdvances: true });
    let cancelledObserved = false;
    const clock: MountClock = {
      ...baseClock,
      sleep: (ms, signal) =>
        baseClock.sleep(ms, signal).then(() => {
          if (signal?.cancelled() === true) cancelledObserved = true;
        }),
    };
    const signals = createStopSignalHost();
    appendLane(harness.store, { ref: "GH-286", state: "delivering", spawnOrdinal: 1 });
    const runtime = createDaemonCommandRuntime(
      mountComposition(harness, { clock, signalHost: signals.host }),
    );
    const command = invoke(runtime, ["start", "--foreground"]);
    await settle();
    signals.deliver("SIGTERM");
    await settle();
    baseClock.releaseAll();
    const result = await command;

    const instances = readDaemonInstance(harness.store);
    const latest = instances.ok ? instances.latest : undefined;
    const lanes = readDaemonLanes(harness.store);
    const detached = lanes.ok
      ? lanes.records.filter((lane) => lane.state === "detached").length
      : 0;
    return {
      failed: isFailure(result),
      failureCode: failureCodeOf(result),
      cancelledObserved,
      latestOperation: latest?.operation,
      releaseReason: latest?.releaseReason,
      detachedLanes: detached,
      signalsRegisteredAfter: signals.registered(),
    };
  } finally {
    harness.dispose();
  }
};

/** Run the deterministic foreground-stop sample set over the delivered loop. */
export const runDeterministicForegroundStops = async (
  samples = 5,
): Promise<DeterministicStopSummary> => {
  const observed: StopSample[] = [];
  for (let iteration = 0; iteration < samples; iteration += 1) {
    observed.push(await runStopSample(`gh661-stop-det-${String(iteration)}`));
  }
  return {
    samples: observed.length,
    failed: observed.some((sample) => sample.failed),
    failureCode: observed.find((sample) => sample.failed)?.failureCode,
    cancelledObserved: observed.every((sample) => sample.cancelledObserved),
    terminalOperations: observed.map((sample) => sample.latestOperation ?? "missing"),
    releaseReasons: observed.map((sample) => sample.releaseReason ?? "missing"),
    detachedLanes: observed.reduce((total, sample) => total + sample.detachedLanes, 0),
    signalsRegisteredAfter: observed.reduce(
      (max, sample) => Math.max(max, sample.signalsRegisteredAfter),
      0,
    ),
  };
};

/** Violations of the deterministic stop semantics, each naming the case ID. */
export const deterministicStopViolations = (
  observed: DeterministicStopSummary,
): readonly string[] => {
  const violations: string[] = [];
  if (observed.samples !== 5) {
    violations.push(
      `${DETERMINISTIC_STOP_CASE_ID}: expected 5 samples, observed ${observed.samples}`,
    );
  }
  if (observed.failed) {
    violations.push(
      `${DETERMINISTIC_STOP_CASE_ID}: foreground stop failed with ${observed.failureCode ?? "unknown"}`,
    );
  }
  if (!observed.cancelledObserved) {
    violations.push(
      `${DETERMINISTIC_STOP_CASE_ID}: cancellation was not observed by the loop sleep`,
    );
  }
  if (!observed.terminalOperations.every((operation) => operation === "released")) {
    violations.push(
      `${DETERMINISTIC_STOP_CASE_ID}: durable release records were ${observed.terminalOperations.join(",")}`,
    );
  }
  if (!observed.releaseReasons.every((reason) => reason === "drain")) {
    violations.push(
      `${DETERMINISTIC_STOP_CASE_ID}: release reasons were ${observed.releaseReasons.join(",")}`,
    );
  }
  if (observed.detachedLanes !== observed.samples) {
    violations.push(
      `${DETERMINISTIC_STOP_CASE_ID}: detached lanes ${observed.detachedLanes} unequal to samples ${observed.samples}`,
    );
  }
  if (observed.signalsRegisteredAfter !== 0) {
    violations.push(
      `${DETERMINISTIC_STOP_CASE_ID}: signal listeners remained ${observed.signalsRegisteredAfter}`,
    );
  }
  return violations;
};
