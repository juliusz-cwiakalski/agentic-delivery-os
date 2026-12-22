/**
 * The bounded host resource sampler (GH-593 API-04, DEC-01, DEC-04, DEC-06).
 *
 * Reads injected host facts at the configured interval while at least one
 * resource span is active, computes the CPU-time delta between consecutive
 * reads and carries the memory-used snapshot, and appends one bounded sample
 * record through the injected append point. It reads no ambient environment,
 * starts no timer while no span is active, and swallows every sampler, host
 * fact or append failure so accounting never changes an outcome.
 */
import {
  type ConfigFailure,
  type ConfigNodeOrigins,
  RESOURCE_SAMPLE_SCHEMA_ID,
  type ResourceSampleRecord,
} from "@delivery-os/core/contracts";

/** The four resolved resource settings the guard reads (DEC-01). */
export type ResourceConfigSettings = {
  readonly enabled: boolean;
  readonly sampleIntervalMs: number;
  readonly retentionDays: number;
  readonly maxBytes: number;
};

/** The guard outcome: active/inactive settings, or a classified config refusal. */
export type ResourceConfigResolution =
  | {
      readonly ok: true;
      readonly active: boolean;
      readonly settings: ResourceConfigSettings;
    }
  | { readonly ok: false; readonly error: ConfigFailure };

const RESOURCE_CONFIG_DEFAULTS: ResourceConfigSettings = {
  enabled: false,
  sampleIntervalMs: 1000,
  retentionDays: 7,
  maxBytes: 16777216,
};

const RESOURCE_KEYS = ["enabled", "sampleIntervalMs", "retentionDays", "maxBytes"] as const;

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isPositiveSafeInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

const resourceConfigFailure = (
  code: ConfigFailure["code"],
  origins: ConfigNodeOrigins,
  key: string,
): ResourceConfigResolution => {
  const origin = origins[key];
  return {
    ok: false,
    error: {
      kind: "config",
      code,
      key,
      ...(origin === undefined
        ? {}
        : origin.layer === "environment" || origin.layer === "cli"
          ? { layer: origin.layer }
          : { layer: origin.layer, file: origin.file, line: origin.line }),
    },
  };
};

/**
 * Resolve and guard the `resources` branch before work (GH-593 DEC-01, DEC-06).
 *
 * A disabled branch is inactive; an invalid type, non-positive safe integer or
 * unknown key refuses `config.value.invalid`/`config.key.unknown` naming
 * `resources.<field>` before a sampler, sink or span is created.
 */
export const resolveResourceConfig = (
  values: Readonly<Record<string, unknown>>,
  origins: ConfigNodeOrigins = {},
): ResourceConfigResolution => {
  const branch = values.resources;
  if (branch === undefined) {
    return { ok: true, active: false, settings: { ...RESOURCE_CONFIG_DEFAULTS } };
  }
  if (!isPlainRecord(branch)) {
    return resourceConfigFailure("config.value.invalid", origins, "resources");
  }
  for (const key of Object.keys(branch)) {
    if (!(RESOURCE_KEYS as readonly string[]).includes(key)) {
      return resourceConfigFailure("config.key.unknown", origins, `resources.${key}`);
    }
  }
  let enabled: boolean = RESOURCE_CONFIG_DEFAULTS.enabled;
  if (branch.enabled !== undefined) {
    if (typeof branch.enabled !== "boolean") {
      return resourceConfigFailure("config.value.invalid", origins, "resources.enabled");
    }
    enabled = branch.enabled;
  }
  let sampleIntervalMs: number = RESOURCE_CONFIG_DEFAULTS.sampleIntervalMs;
  if (branch.sampleIntervalMs !== undefined) {
    if (!isPositiveSafeInteger(branch.sampleIntervalMs)) {
      return resourceConfigFailure("config.value.invalid", origins, "resources.sampleIntervalMs");
    }
    sampleIntervalMs = branch.sampleIntervalMs;
  }
  let retentionDays: number = RESOURCE_CONFIG_DEFAULTS.retentionDays;
  if (branch.retentionDays !== undefined) {
    if (!isPositiveSafeInteger(branch.retentionDays)) {
      return resourceConfigFailure("config.value.invalid", origins, "resources.retentionDays");
    }
    retentionDays = branch.retentionDays;
  }
  let maxBytes: number = RESOURCE_CONFIG_DEFAULTS.maxBytes;
  if (branch.maxBytes !== undefined) {
    if (!isPositiveSafeInteger(branch.maxBytes)) {
      return resourceConfigFailure("config.value.invalid", origins, "resources.maxBytes");
    }
    maxBytes = branch.maxBytes;
  }
  const settings: ResourceConfigSettings = {
    enabled,
    sampleIntervalMs,
    retentionDays,
    maxBytes,
  };
  return { ok: true, active: enabled, settings };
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
      const maybeUnref = handle as { readonly unref?: () => void };
      maybeUnref.unref?.();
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

/** The default Node host-facts reader: cumulative CPU time and RSS memory. */
export const createNodeResourceHostFactsReader = (): ResourceHostFactsReader => () => {
  try {
    const usage = process.cpuUsage();
    const cpuTimeTotalMs = (usage.user + usage.system) / 1000;
    const memoryUsedBytes = process.memoryUsage().rss;
    return Number.isFinite(cpuTimeTotalMs) && Number.isFinite(memoryUsedBytes)
      ? { cpuTimeTotalMs, memoryUsedBytes }
      : undefined;
  } catch {
    return undefined;
  }
};

const isFiniteNonNegative = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

/** Build the bounded host sampler over the injected facts, clock and append seam. */
export const createResourceSampler = (options: ResourceSamplerOptions): ResourceSampler => {
  const timer = options.timer ?? createNodeResourceSamplerTimer();
  const intervalMs =
    Number.isFinite(options.intervalMs) && options.intervalMs > 0 ? options.intervalMs : 1000;
  let enabled = options.enabled ?? true;
  let activeSpans = 0;
  let timerHandle: unknown;
  let hasTimer = false;
  let previousCpuTotalMs: number | undefined;
  let lastBoundaryMs: number | undefined;
  let samples = 0;
  let failures = 0;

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

  const appendSample = (record: ResourceSampleRecord): void => {
    try {
      const outcome = options.append(record);
      if (
        typeof outcome === "object" &&
        outcome !== null &&
        "ok" in outcome &&
        (outcome as { readonly ok?: unknown }).ok === false
      ) {
        failures += 1;
        return;
      }
      samples += 1;
    } catch {
      failures += 1;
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
