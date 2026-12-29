/**
 * The bounded host resource sampler (GH-593 API-04, DEC-01, DEC-04, DEC-06,
 * DEC-12, DEC-14, DEC-16).
 *
 * Reads host-wide CPU-time total and memory-used bytes at the configured
 * interval while at least one resource span is active, boundary-clips and
 * flushes every pending interval at an active span transition (including the
 * closing flush at span end), and appends one bounded sample record through the
 * injected append point. The host-facts reader and sampling loop live in one
 * shared module evaluated in the main thread and run in a worker thread so the
 * same implementation ticks while the main thread is blocked in synchronous
 * child spawns. It reads no ambient environment in the main path, starts no
 * timer while no span is active, and swallows every sampler, host fact or
 * append failure so accounting never changes an outcome.
 */
import { cpus, freemem, totalmem } from "node:os";
import {
  MessageChannel,
  type MessagePort,
  Worker,
  receiveMessageOnPort,
} from "node:worker_threads";
import {
  type ConfigFailure,
  type ConfigNodeOrigins,
  RESOURCE_DEFAULTS,
  RESOURCE_SAMPLE_SCHEMA_ID,
  type ResourceSampleRecord,
  type ResourcesSettings,
  resolveResourcesSettings,
} from "@delivery-os/core/contracts";
import { readResourceSamplingCoreSource } from "./resource-sampling-source.js";

/** The four resolved resource settings the guard reads (DEC-01). */
export type ResourceConfigSettings = ResourcesSettings;

/** The guard outcome: active/inactive settings, or a classified config refusal. */
export type ResourceConfigResolution =
  | {
      readonly ok: true;
      readonly active: boolean;
      readonly settings: ResourceConfigSettings;
    }
  | { readonly ok: false; readonly error: ConfigFailure };

/**
 * Resolve and guard the `resources` branch before work (GH-593 DEC-01, DEC-06,
 * DEC-14).
 *
 * The validation and defaults are the one core declaration; this adapter only
 * derives the active flag. A disabled branch is inactive; an invalid type,
 * non-positive safe integer or unknown key refuses
 * `config.value.invalid`/`config.key.unknown` naming `resources.<field>` before
 * a sampler, sink or span is created.
 */
export const resolveResourceConfig = (
  values: Readonly<Record<string, unknown>>,
  origins: ConfigNodeOrigins = {},
): ResourceConfigResolution => {
  const resolved = resolveResourcesSettings(values, origins);
  if (!resolved.ok) return resolved;
  return { ok: true, active: resolved.value.enabled, settings: resolved.value };
};

/** The injected host facts snapshot: cumulative CPU time and memory used. */
export type ResourceHostFacts = {
  readonly cpuTimeTotalMs: number;
  readonly memoryUsedBytes: number;
};

/** The injected host-facts reader; absent facts yield no sample. */
export type ResourceHostFactsReader = () => ResourceHostFacts | undefined;

/** The injected interval timer seam so sampling is deterministic in tests. */
export type ResourceSamplerTimer = {
  readonly setInterval: (callback: () => void, milliseconds: number) => unknown;
  readonly clearInterval: (handle: unknown) => void;
};

/** The options the sampler reads; every dependency is injected. */
export type ResourceSamplerOptions = {
  readonly intervalMs: number;
  readonly nowMs: () => number;
  readonly readHostFacts: ResourceHostFactsReader;
  readonly append: (record: ResourceSampleRecord) => unknown;
  readonly timer?: ResourceSamplerTimer;
  /** Whether sampling is enabled; defaults true (the guard owns opt-in). */
  readonly enabled?: boolean;
  /**
   * Run the interval loop in a worker thread so it keeps sampling while the
   * main thread is blocked in a synchronous child spawn (DEC-12). The worker
   * runs the one shared host-facts reader and sampling loop.
   */
  readonly workerThread?: boolean;
};

/** The sampler's aggregate observation counters; never used for gating. */
export type ResourceSamplerStats = {
  readonly samples: number;
  readonly failures: number;
};

/** The opt-in host sampler seam. */
export type ResourceSampler = {
  readonly start: () => void;
  readonly stop: () => void;
  readonly beginSpan: (atMs?: number) => void;
  readonly endSpan: (atMs?: number) => void;
  readonly isRunning: () => boolean;
  readonly activeSpanCount: () => number;
  readonly sampleNow: () => ResourceSampleRecord | undefined;
  readonly stats: () => ResourceSamplerStats;
};

/** The default Node timer seam with opaque tokens and unref'd handles. */
export const createNodeResourceSamplerTimer = (): ResourceSamplerTimer => {
  const handles = new Map<unknown, ReturnType<typeof setInterval>>();
  return {
    setInterval: (callback, milliseconds) => {
      const handle = setInterval(callback, milliseconds);
      if (
        typeof handle === "object" &&
        handle !== null &&
        "unref" in handle &&
        typeof handle.unref === "function"
      ) {
        handle.unref();
      }
      const token = { handle };
      handles.set(token, handle);
      return token;
    },
    clearInterval: (token) => {
      const handle = handles.get(token);
      if (handle === undefined) return;
      handles.delete(token);
      clearInterval(handle);
    },
  };
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isFiniteNonNegative = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

type SharedHostOs = {
  readonly cpus: () => readonly {
    readonly times: {
      readonly user: number;
      readonly nice: number;
      readonly sys: number;
      readonly irq: number;
    };
  }[];
  readonly freemem: () => number;
  readonly totalmem: () => number;
};

type SharedHostFacts = {
  readonly cpuTimeTotalMs: number;
  readonly memoryUsedBytes: number;
};

type SharedSamplingRecord = {
  readonly schemaVersion: "delivery.resource.sample.v1";
  readonly intervalStartMs: number;
  readonly intervalEndMs: number;
  readonly cpuTimeDeltaMs: number;
  readonly memoryUsedBytes: number;
};

type SharedCoreOptions = {
  readonly nowMs: () => number;
  readonly readFacts: () => SharedHostFacts | undefined;
  readonly publish: (record: SharedSamplingRecord) => boolean;
  readonly deferEmit?: boolean;
};

type SharedCore = {
  readonly beginSpan: (atMs?: number) => void;
  readonly endSpan: (atMs?: number) => void;
  readonly tick: () => void;
  readonly sampleNow: () => SharedSamplingRecord | undefined;
  readonly stop: () => void;
  readonly activeCount: () => number;
  readonly stats: () => ResourceSamplerStats;
};

type SharedSamplingModule = {
  readonly readHostWideFacts: (hostOs: SharedHostOs) => SharedHostFacts | undefined;
  readonly createSamplingCore: (options: SharedCoreOptions) => SharedCore | undefined;
};

const parseHostFacts = (value: unknown): SharedHostFacts | undefined => {
  if (!isRecord(value)) return undefined;
  const cpuTimeTotalMs = value.cpuTimeTotalMs;
  const memoryUsedBytes = value.memoryUsedBytes;
  if (!isFiniteNonNegative(cpuTimeTotalMs) || !isFiniteNonNegative(memoryUsedBytes)) {
    return undefined;
  }
  return { cpuTimeTotalMs, memoryUsedBytes };
};

const parseSampleStats = (value: unknown): ResourceSamplerStats | undefined => {
  if (!isRecord(value)) return undefined;
  const samples = value.samples;
  const failures = value.failures;
  if (
    typeof samples !== "number" ||
    !Number.isSafeInteger(samples) ||
    samples < 0 ||
    typeof failures !== "number" ||
    !Number.isSafeInteger(failures) ||
    failures < 0
  ) {
    return undefined;
  }
  return { samples, failures };
};

const parseSampleMessage = (value: unknown): ResourceSampleRecord | undefined => {
  if (!isRecord(value)) return undefined;
  if (value.schemaVersion !== RESOURCE_SAMPLE_SCHEMA_ID) return undefined;
  const intervalStartMs = value.intervalStartMs;
  const intervalEndMs = value.intervalEndMs;
  const cpuTimeDeltaMs = value.cpuTimeDeltaMs;
  const memoryUsedBytes = value.memoryUsedBytes;
  if (
    !isFiniteNonNegative(intervalStartMs) ||
    !isFiniteNonNegative(intervalEndMs) ||
    !isFiniteNonNegative(cpuTimeDeltaMs) ||
    !isFiniteNonNegative(memoryUsedBytes) ||
    intervalEndMs <= intervalStartMs
  ) {
    return undefined;
  }
  return {
    schemaVersion: RESOURCE_SAMPLE_SCHEMA_ID,
    intervalStartMs,
    intervalEndMs,
    cpuTimeDeltaMs,
    memoryUsedBytes,
  };
};

const wrapSharedCore = (value: unknown): SharedCore | undefined => {
  if (!isRecord(value)) return undefined;
  const raw = value;
  const call = (name: string, args: readonly unknown[]): unknown => {
    const method = raw[name];
    if (typeof method !== "function") return undefined;
    try {
      return Reflect.apply(method, raw, args);
    } catch {
      return undefined;
    }
  };
  return {
    beginSpan: (atMs) => {
      call("beginSpan", atMs === undefined ? [] : [atMs]);
    },
    endSpan: (atMs) => {
      call("endSpan", atMs === undefined ? [] : [atMs]);
    },
    tick: () => {
      call("tick", []);
    },
    sampleNow: () => parseSampleMessage(call("sampleNow", [])),
    stop: () => {
      call("stop", []);
    },
    activeCount: () => {
      const count = call("activeCount", []);
      return typeof count === "number" && Number.isFinite(count) ? count : 0;
    },
    stats: () => parseSampleStats(call("stats", [])) ?? { samples: 0, failures: 0 },
  };
};

let sharedModuleLoaded = false;
let sharedModule: SharedSamplingModule | undefined;
let sharedCoreTranspiled: string | undefined;

const transpileSharedCore = (): string | undefined => {
  if (sharedCoreTranspiled !== undefined) return sharedCoreTranspiled;
  try {
    const source = readResourceSamplingCoreSource();
    if (source.length === 0) return undefined;
    const transpiled = new Bun.Transpiler({ loader: "ts" }).transformSync(source);
    sharedCoreTranspiled = transpiled;
    return transpiled;
  } catch {
    return undefined;
  }
};

const loadSharedSamplingModule = (): SharedSamplingModule | undefined => {
  if (sharedModuleLoaded) return sharedModule;
  sharedModuleLoaded = true;
  try {
    const transpiled = transpileSharedCore();
    if (transpiled === undefined) return undefined;
    const stripped = transpiled.replace(/\bexport\s+(?=(?:const|function|let|var|class)\b)/gu, "");
    const factory = new Function(`${stripped}\nreturn { readHostWideFacts, createSamplingCore };`);
    const raw: unknown = Reflect.apply(factory, undefined, []);
    if (!isRecord(raw)) return undefined;
    const readHostWideFactsFn = raw.readHostWideFacts;
    const createSamplingCoreFn = raw.createSamplingCore;
    if (typeof readHostWideFactsFn !== "function" || typeof createSamplingCoreFn !== "function") {
      return undefined;
    }
    const hostFactsRecord = raw;
    const loaded: SharedSamplingModule = {
      readHostWideFacts: (hostOs) => {
        const fn = hostFactsRecord.readHostWideFacts;
        if (typeof fn !== "function") return undefined;
        const result: unknown = Reflect.apply(fn, undefined, [hostOs]);
        return parseHostFacts(result);
      },
      createSamplingCore: (options) => {
        const fn = hostFactsRecord.createSamplingCore;
        if (typeof fn !== "function") return undefined;
        const result: unknown = Reflect.apply(fn, undefined, [options]);
        return wrapSharedCore(result);
      },
    };
    sharedModule = loaded;
    return loaded;
  } catch {
    return undefined;
  }
};

/**
 * The default host-facts reader: host-wide cumulative CPU time and host
 * memory-in-use, covering spawned children (GH-593 DEC-12), read through the
 * one shared host-facts implementation.
 */
export const createNodeResourceHostFactsReader = (): ResourceHostFactsReader => () => {
  try {
    const shared = loadSharedSamplingModule();
    if (shared === undefined) return undefined;
    return shared.readHostWideFacts({ cpus, freemem, totalmem });
  } catch {
    return undefined;
  }
};

const isAppendRefusal = (outcome: unknown): boolean => isRecord(outcome) && outcome.ok === false;

const WORKER_PREFIX = `import { cpus, freemem, totalmem } from "node:os";
import { parentPort, workerData } from "node:worker_threads";
`;

const WORKER_SUFFIX = `
const hostOs = { cpus, freemem, totalmem };
const control = new Int32Array(workerData.control);
const dataPort = workerData.dataPort;
const intervalMs = workerData.intervalMs;
const clockOffsetMs = typeof workerData.clockOffsetMs === "number" ? workerData.clockOffsetMs : 0;
let timer = null;
const clearTimer = () => {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
};
const core = createSamplingCore({
  // Carry the caller's injected clock timebase into the worker so sample
  // intervals align with the span timestamps the caller records.
  nowMs: () => Date.now() + clockOffsetMs,
  readFacts: () => readHostWideFacts(hostOs),
  publish: (record) => {
    try {
      dataPort.postMessage(record);
      return true;
    } catch {
      return false;
    }
  },
  deferEmit: true,
});
const schedule = () => {
  if (timer !== null) return;
  timer = setInterval(() => {
    try {
      core.tick();
    } catch {}
  }, intervalMs);
  if (timer && typeof timer.unref === "function") timer.unref();
};
const acknowledge = (id) => {
  if (typeof id !== "number") return;
  Atomics.store(control, 0, id);
  Atomics.notify(control, 0);
};
parentPort.on("message", (message) => {
  if (!message || typeof message !== "object") return;
  try {
    if (message.type === "span-begin") {
      core.beginSpan(message.atMs);
      if (core.activeCount() > 0) schedule();
    } else if (message.type === "span-end") {
      core.endSpan(message.atMs);
      if (core.activeCount() <= 0) clearTimer();
    } else if (message.type === "sample") {
      core.sampleNow();
    } else if (message.type === "stop") {
      clearTimer();
      core.stop();
    }
  } catch {}
  acknowledge(message.id);
});
`;

const buildWorkerModuleSource = (): string | undefined => {
  const transpiled = transpileSharedCore();
  if (transpiled === undefined) return undefined;
  return `${WORKER_PREFIX}${transpiled}\n${WORKER_SUFFIX}`;
};

const WORKER_ACK_WAIT_MS = 1000;

/** Build the bounded host sampler over the injected facts, clock and append seam. */
export const createResourceSampler = (options: ResourceSamplerOptions): ResourceSampler => {
  const intervalMs =
    Number.isFinite(options.intervalMs) && options.intervalMs > 0
      ? options.intervalMs
      : RESOURCE_DEFAULTS.sampleIntervalMs;
  let enabled = options.enabled ?? true;
  let activeSpans = 0;

  const appendSample = (record: ResourceSampleRecord): boolean => {
    try {
      const outcome = options.append(record);
      return !isAppendRefusal(outcome);
    } catch {
      return false;
    }
  };

  const resolveAtMs = (atMs?: number): number | undefined => {
    if (atMs !== undefined && Number.isFinite(atMs)) return atMs;
    try {
      const now = options.nowMs();
      return Number.isFinite(now) ? now : undefined;
    } catch {
      return undefined;
    }
  };

  if (options.workerThread === true) {
    let worker: Worker | undefined;
    let dataPort: MessagePort | undefined;
    let controlView: Int32Array | undefined;
    let messageId = 0;
    let lastSample: ResourceSampleRecord | undefined;
    let samples = 0;
    let failures = 0;
    const setUnref = (handle: Worker): void => {
      if (typeof handle.unref === "function") handle.unref();
    };
    const drain = (): void => {
      const port = dataPort;
      if (port === undefined) return;
      for (;;) {
        let received: ReturnType<typeof receiveMessageOnPort>;
        try {
          received = receiveMessageOnPort(port);
        } catch {
          failures += 1;
          return;
        }
        if (received === undefined) return;
        const record = parseSampleMessage(received.message);
        if (record === undefined) {
          failures += 1;
          continue;
        }
        lastSample = record;
        if (appendSample(record)) samples += 1;
        else failures += 1;
      }
    };
    const ensureWorker = (): boolean => {
      if (worker !== undefined && dataPort !== undefined && controlView !== undefined) return true;
      try {
        const source = buildWorkerModuleSource();
        if (source === undefined) {
          failures += 1;
          return false;
        }
        const channel = new MessageChannel();
        const controlBuffer = new SharedArrayBuffer(4);
        let clockOffsetMs = 0;
        try {
          const injected = options.nowMs();
          if (Number.isFinite(injected)) clockOffsetMs = injected - Date.now();
        } catch {
          clockOffsetMs = 0;
        }
        const url = new URL(
          `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`,
        );
        const created = new Worker(url, {
          workerData: {
            dataPort: channel.port1,
            intervalMs,
            control: controlBuffer,
            clockOffsetMs,
          },
          transferList: [channel.port1],
        });
        created.on("error", () => {
          failures += 1;
        });
        setUnref(created);
        worker = created;
        dataPort = channel.port2;
        controlView = new Int32Array(controlBuffer);
        return true;
      } catch {
        failures += 1;
        worker = undefined;
        dataPort = undefined;
        controlView = undefined;
        return false;
      }
    };
    const postAndWait = (type: string, atMs?: number): void => {
      const currentWorker = worker;
      const view = controlView;
      if (currentWorker === undefined || view === undefined) return;
      messageId += 1;
      const id = messageId;
      try {
        currentWorker.postMessage({
          type,
          id,
          ...(atMs === undefined ? {} : { atMs }),
        });
      } catch {
        failures += 1;
        return;
      }
      const deadline = Date.now() + WORKER_ACK_WAIT_MS;
      for (;;) {
        drain();
        if (Atomics.load(view, 0) >= id) break;
        const remaining = deadline - Date.now();
        if (remaining <= 0) {
          failures += 1;
          break;
        }
        try {
          Atomics.wait(view, 0, Atomics.load(view, 0), Math.min(remaining, 25));
        } catch {
          failures += 1;
          break;
        }
        drain();
      }
      drain();
    };
    const terminateWorker = (sendStop: boolean): void => {
      if (worker === undefined) return;
      if (sendStop) postAndWait("stop");
      drain();
      const currentWorker = worker;
      const currentPort = dataPort;
      worker = undefined;
      dataPort = undefined;
      controlView = undefined;
      if (currentPort !== undefined) {
        try {
          currentPort.close();
        } catch {
          failures += 1;
        }
      }
      if (currentWorker !== undefined) {
        try {
          void currentWorker.terminate();
        } catch {
          failures += 1;
        }
      }
    };
    const beginWorkerSpan = (atMs?: number): void => {
      const started = ensureWorker();
      if (!started) return;
      postAndWait("span-begin", resolveAtMs(atMs));
    };
    return {
      start: () => {
        enabled = true;
        if (activeSpans > 0 && worker === undefined) beginWorkerSpan();
      },
      stop: () => {
        enabled = false;
        terminateWorker(true);
      },
      beginSpan: (atMs) => {
        activeSpans += 1;
        if (!enabled) return;
        if (activeSpans === 1) beginWorkerSpan(atMs);
        else postAndWait("span-begin", resolveAtMs(atMs));
      },
      endSpan: (atMs) => {
        if (activeSpans <= 0) return;
        if (worker !== undefined) postAndWait("span-end", resolveAtMs(atMs));
        activeSpans -= 1;
        drain();
        if (activeSpans === 0) terminateWorker(false);
      },
      isRunning: () => enabled && activeSpans > 0 && worker !== undefined,
      activeSpanCount: () => activeSpans,
      sampleNow: () => {
        if (!enabled || activeSpans <= 0) return undefined;
        if (worker === undefined && !ensureWorker()) return undefined;
        postAndWait("sample");
        drain();
        return lastSample;
      },
      stats: () => ({ samples, failures }),
    };
  }

  const core = loadSharedSamplingModule()?.createSamplingCore({
    nowMs: options.nowMs,
    readFacts: options.readHostFacts,
    publish: (record) => appendSample(record),
    deferEmit: false,
  });
  const timer = options.timer ?? createNodeResourceSamplerTimer();
  let timerHandle: unknown;
  let hasTimer = false;
  let fallbackFailures = 0;

  const clearTimer = (): void => {
    if (!hasTimer) return;
    hasTimer = false;
    const handle = timerHandle;
    timerHandle = undefined;
    try {
      timer.clearInterval(handle);
    } catch {
      fallbackFailures += 1;
    }
  };

  const schedule = (): void => {
    if (!enabled || activeSpans <= 0 || hasTimer) return;
    if (core === undefined) {
      fallbackFailures += 1;
      return;
    }
    try {
      timerHandle = timer.setInterval(() => {
        try {
          core.tick();
        } catch {
          fallbackFailures += 1;
        }
      }, intervalMs);
      hasTimer = true;
    } catch {
      fallbackFailures += 1;
      hasTimer = false;
      timerHandle = undefined;
    }
  };

  return {
    start: () => {
      enabled = true;
      if (activeSpans > 0) schedule();
    },
    stop: () => {
      enabled = false;
      clearTimer();
      core?.stop();
    },
    beginSpan: (atMs) => {
      activeSpans += 1;
      core?.beginSpan(atMs);
      if (activeSpans === 1) schedule();
    },
    endSpan: (atMs) => {
      if (activeSpans <= 0) return;
      core?.endSpan(atMs);
      activeSpans -= 1;
      if (activeSpans > 0) return;
      clearTimer();
    },
    isRunning: () => enabled && activeSpans > 0 && hasTimer,
    activeSpanCount: () => activeSpans,
    sampleNow: () => {
      if (!enabled || activeSpans <= 0) return undefined;
      return core?.sampleNow();
    },
    stats: () => {
      const base = core?.stats() ?? { samples: 0, failures: 0 };
      return {
        samples: base.samples,
        failures: base.failures + fallbackFailures,
      };
    },
  };
};
