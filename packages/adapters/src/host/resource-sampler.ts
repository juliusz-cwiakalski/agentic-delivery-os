/**
 * The bounded host resource sampler (GH-593 API-04, DEC-01, DEC-04, DEC-06,
 * DEC-12, DEC-14).
 *
 * Reads host-wide CPU-time total and memory-used bytes at the configured
 * interval while at least one resource span is active, computes the CPU-time
 * delta between consecutive reads and carries the memory-used snapshot, and
 * appends one bounded sample record through the injected append point. The
 * default facts reader reads host-wide cumulative CPU times (`os.cpus()`) and
 * host memory-in-use (`os.totalmem() - os.freemem()`), so spawned child CPU
 * work moves the facts. A worker-thread transport lets the sampler tick while
 * the main thread is blocked in synchronous child spawns. It reads no ambient
 * environment, starts no timer while no span is active, and swallows every
 * sampler, host fact or append failure so accounting never changes an outcome.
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
   * reads host-wide facts and epoch millisecond instants itself.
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
  readonly beginSpan: () => void;
  readonly endSpan: () => void;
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

/** Read host-wide cumulative CPU time (ms) and memory used (bytes). */
const readHostWideFacts = (): ResourceHostFacts | undefined => {
  const processors = cpus();
  if (processors.length === 0) return undefined;
  let cpuTimeTotalMs = 0;
  for (const processor of processors) {
    const { user, nice, sys, irq } = processor.times;
    const total = user + nice + sys + irq;
    if (!Number.isFinite(total) || total < 0) return undefined;
    cpuTimeTotalMs += total;
  }
  const memoryUsedBytes = totalmem() - freemem();
  if (!Number.isFinite(cpuTimeTotalMs) || !Number.isFinite(memoryUsedBytes)) return undefined;
  if (cpuTimeTotalMs < 0 || memoryUsedBytes < 0) return undefined;
  return { cpuTimeTotalMs, memoryUsedBytes };
};

/**
 * The default host-facts reader: host-wide cumulative CPU time and host
 * memory-in-use, covering spawned children (GH-593 DEC-12).
 */
export const createNodeResourceHostFactsReader = (): ResourceHostFactsReader => () => {
  try {
    return readHostWideFacts();
  } catch {
    return undefined;
  }
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isFiniteNonNegative = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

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

const isAppendRefusal = (outcome: unknown): boolean => isRecord(outcome) && outcome.ok === false;

const WORKER_SAMPLER_SOURCE = `
const { parentPort, workerData } = require("node:worker_threads");
const os = require("node:os");
const dataPort = workerData.dataPort;
const intervalMs = workerData.intervalMs;
let timer = null;
let lastCpu;
let lastNow;
const readFacts = () => {
  try {
    const processors = os.cpus();
    if (!processors || processors.length === 0) return null;
    let total = 0;
    for (const processor of processors) {
      const times = processor.times;
      total += times.user + times.nice + times.sys + times.irq;
    }
    const memory = os.totalmem() - os.freemem();
    if (!Number.isFinite(total) || total < 0 || !Number.isFinite(memory) || memory < 0) return null;
    return { cpuTimeTotalMs: total, memoryUsedBytes: memory };
  } catch {
    return null;
  }
};
const sampleNow = () => {
  const now = Date.now();
  const facts = readFacts();
  if (facts === null || !Number.isFinite(now)) return;
  if (lastCpu === undefined || lastNow === undefined) {
    lastCpu = facts.cpuTimeTotalMs;
    lastNow = now;
    return;
  }
  const delta = facts.cpuTimeTotalMs - lastCpu;
  if (!Number.isFinite(delta) || delta < 0 || now <= lastNow) {
    lastCpu = facts.cpuTimeTotalMs;
    lastNow = now;
    return;
  }
  dataPort.postMessage({
    schemaVersion: "delivery.resource.sample.v1",
    intervalStartMs: lastNow,
    intervalEndMs: now,
    cpuTimeDeltaMs: delta,
    memoryUsedBytes: facts.memoryUsedBytes,
  });
  lastCpu = facts.cpuTimeTotalMs;
  lastNow = now;
};
const clear = () => {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
  lastCpu = undefined;
  lastNow = undefined;
};
const start = () => {
  if (timer !== null) return;
  lastCpu = undefined;
  lastNow = undefined;
  const now = Date.now();
  const facts = readFacts();
  if (facts !== null && Number.isFinite(now)) {
    lastCpu = facts.cpuTimeTotalMs;
    lastNow = now;
  }
  timer = setInterval(sampleNow, intervalMs);
  if (timer && typeof timer.unref === "function") timer.unref();
};
parentPort.on("message", (message) => {
  if (!message || typeof message !== "object") return;
  if (message.type === "begin") start();
  else if (message.type === "end" || message.type === "stop") clear();
  else if (message.type === "sample") sampleNow();
});
`;

/** Build the bounded host sampler over the injected facts, clock and append seam. */
export const createResourceSampler = (options: ResourceSamplerOptions): ResourceSampler => {
  const intervalMs =
    Number.isFinite(options.intervalMs) && options.intervalMs > 0
      ? options.intervalMs
      : RESOURCE_DEFAULTS.sampleIntervalMs;
  let enabled = options.enabled ?? true;
  let activeSpans = 0;
  let samples = 0;
  let failures = 0;

  const appendSample = (record: ResourceSampleRecord): boolean => {
    try {
      const outcome = options.append(record);
      if (isAppendRefusal(outcome)) {
        failures += 1;
        return false;
      }
      samples += 1;
      return true;
    } catch {
      failures += 1;
      return false;
    }
  };

  if (options.workerThread === true) {
    let worker: Worker | undefined;
    let dataPort: MessagePort | undefined;
    let lastSample: ResourceSampleRecord | undefined;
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
        appendSample(record);
      }
    };
    const ensureWorker = (): boolean => {
      if (worker !== undefined && dataPort !== undefined) return true;
      try {
        const channel = new MessageChannel();
        const created = new Worker(WORKER_SAMPLER_SOURCE, {
          eval: true,
          workerData: { dataPort: channel.port1, intervalMs },
          transferList: [channel.port1],
        });
        setUnref(created);
        worker = created;
        dataPort = channel.port2;
        return true;
      } catch {
        failures += 1;
        worker = undefined;
        dataPort = undefined;
        return false;
      }
    };
    const post = (type: "begin" | "end" | "stop" | "sample"): void => {
      if (worker === undefined) return;
      try {
        worker.postMessage({ type });
      } catch {
        failures += 1;
      }
    };
    const stopWorker = (): void => {
      drain();
      post("stop");
      drain();
    };
    const terminateWorker = (): void => {
      stopWorker();
      const currentWorker = worker;
      const currentPort = dataPort;
      worker = undefined;
      dataPort = undefined;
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
    return {
      start: () => {
        enabled = true;
        if (activeSpans > 0 && ensureWorker()) post("begin");
      },
      stop: () => {
        enabled = false;
        stopWorker();
      },
      beginSpan: () => {
        activeSpans += 1;
        if (activeSpans !== 1 || !enabled) return;
        drain();
        if (ensureWorker()) post("begin");
      },
      endSpan: () => {
        if (activeSpans <= 0) return;
        activeSpans -= 1;
        drain();
        if (activeSpans > 0) return;
        terminateWorker();
      },
      isRunning: () => enabled && activeSpans > 0 && worker !== undefined,
      activeSpanCount: () => activeSpans,
      sampleNow: () => {
        if (!enabled || activeSpans <= 0) return undefined;
        drain();
        post("sample");
        drain();
        return lastSample;
      },
      stats: () => ({ samples, failures }),
    };
  }

  const timer = options.timer ?? createNodeResourceSamplerTimer();
  let timerHandle: unknown;
  let hasTimer = false;
  let previousCpuTotalMs: number | undefined;
  let lastBoundaryMs: number | undefined;

  const safeNow = (): number | undefined => {
    try {
      const now = options.nowMs();
      return Number.isFinite(now) ? now : undefined;
    } catch {
      failures += 1;
      return undefined;
    }
  };

  const readFacts = (): ResourceHostFacts | undefined => {
    try {
      const facts = options.readHostFacts();
      if (facts === undefined) return undefined;
      if (!isFiniteNonNegative(facts.cpuTimeTotalMs)) return undefined;
      if (!isFiniteNonNegative(facts.memoryUsedBytes)) return undefined;
      return facts;
    } catch {
      failures += 1;
      return undefined;
    }
  };

  const clearTimer = (): void => {
    if (!hasTimer) return;
    hasTimer = false;
    const handle = timerHandle;
    timerHandle = undefined;
    try {
      timer.clearInterval(handle);
    } catch {
      failures += 1;
    }
  };

  const resetBaseline = (): void => {
    previousCpuTotalMs = undefined;
    lastBoundaryMs = undefined;
  };

  const primeBaseline = (): void => {
    resetBaseline();
    const now = safeNow();
    const facts = readFacts();
    if (now === undefined || facts === undefined) return;
    previousCpuTotalMs = facts.cpuTimeTotalMs;
    lastBoundaryMs = now;
  };

  const schedule = (): void => {
    if (!enabled || activeSpans <= 0 || hasTimer) return;
    if (previousCpuTotalMs === undefined || lastBoundaryMs === undefined) primeBaseline();
    try {
      timerHandle = timer.setInterval(() => {
        try {
          sampleNow();
        } catch {
          failures += 1;
        }
      }, intervalMs);
      hasTimer = true;
    } catch {
      failures += 1;
      hasTimer = false;
      timerHandle = undefined;
    }
  };

  const sampleNow = (): ResourceSampleRecord | undefined => {
    if (!enabled || activeSpans <= 0) return undefined;
    const now = safeNow();
    if (now === undefined) return undefined;
    const facts = readFacts();
    if (facts === undefined) return undefined;
    if (previousCpuTotalMs === undefined || lastBoundaryMs === undefined) {
      previousCpuTotalMs = facts.cpuTimeTotalMs;
      lastBoundaryMs = now;
      return undefined;
    }
    const delta = facts.cpuTimeTotalMs - previousCpuTotalMs;
    if (!Number.isFinite(delta) || delta < 0 || now <= lastBoundaryMs) {
      // Never fabricate a negative or zero-length interval: reset the baseline.
      previousCpuTotalMs = facts.cpuTimeTotalMs;
      lastBoundaryMs = now;
      return undefined;
    }
    const record: ResourceSampleRecord = {
      schemaVersion: RESOURCE_SAMPLE_SCHEMA_ID,
      intervalStartMs: lastBoundaryMs,
      intervalEndMs: now,
      cpuTimeDeltaMs: delta,
      memoryUsedBytes: facts.memoryUsedBytes,
    };
    previousCpuTotalMs = facts.cpuTimeTotalMs;
    lastBoundaryMs = now;
    appendSample(record);
    return record;
  };

  const beginSpan = (): void => {
    activeSpans += 1;
    if (activeSpans !== 1) return;
    if (!enabled) return;
    try {
      schedule();
    } catch {
      failures += 1;
    }
  };

  const endSpan = (): void => {
    if (activeSpans <= 0) return;
    activeSpans -= 1;
    if (activeSpans > 0) return;
    clearTimer();
    resetBaseline();
  };

  const start = (): void => {
    enabled = true;
    if (activeSpans > 0) {
      try {
        schedule();
      } catch {
        failures += 1;
      }
    }
  };

  const stop = (): void => {
    enabled = false;
    clearTimer();
    resetBaseline();
  };

  return {
    start,
    stop,
    beginSpan,
    endSpan,
    isRunning: () => enabled && activeSpans > 0 && hasTimer,
    activeSpanCount: () => activeSpans,
    sampleNow,
    stats: () => ({ samples, failures }),
  };
};
