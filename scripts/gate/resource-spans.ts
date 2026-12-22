/**
 * Shared gate and declared-step resource span recording for the tier runner
 * and the battery runner (GH-593 API-05, DEC-03, DEC-06).
 *
 * Every dependency is injected: configuration values, a clock, a span sink and
 * an optional sampler whose active span count gates sampling. The recorder only
 * carries identity refs and times (no raw argv, pid, environment, prompt or
 * transcript), starts a sampler only for an active span, and swallows every
 * clock, sampler and sink failure so accounting never changes an outcome.
 */
import {
  buildResourceSampleRecord,
  buildResourceSpanRecord,
  resolveResourcesSettings,
  type ResourcesSettings,
} from "../../packages/core/src/domain/index";
import type {
  ConfigFailure,
  ResourceSampleRecord,
  ResourceSpanRecord,
} from "../../packages/core/src/contracts/index";

/** The injected record sink; it accepts bounded spans or bounded samples. */
export type GateResourceSink = (record: ResourceSpanRecord | ResourceSampleRecord) => unknown;

/** The active-span sampler surface the recorder drives while a span is open. */
export type GateResourceSampler = {
  readonly beginSpan: () => void;
  readonly endSpan: () => void;
};

/** The identity input for one generated span id. */
export type GateSpanIdInput = {
  readonly kind: "gate" | "gate-step";
  readonly changeRef: string;
  readonly gateId: string;
  readonly stepId?: string;
};

/** The optional injected span-id generator. */
export type GateSpanIdFactory = (input: GateSpanIdInput) => string;

/** The options of one configured span recorder. */
export type GateSpanRecorderOptions = {
  readonly sink?: GateResourceSink;
  readonly sampler?: GateResourceSampler;
  readonly clock: () => number;
  readonly newSpanId?: GateSpanIdFactory;
};

/** The identity fields one span begins with; never argv or raw payloads. */
export type GateSpanBeginInput = {
  readonly kind: "gate" | "gate-step";
  readonly changeRef: string;
  readonly gateId: string;
  readonly headSha?: string;
  readonly tier?: string;
  readonly parentSpanId?: string;
  readonly stepId?: string;
  readonly startedAtMs?: number;
};

/** One open span handle; finish records the observed end or an unclosed span. */
export type GateSpanHandle = {
  readonly spanId: string;
  readonly startedAtMs: number;
  /** A finite end records closed; `null` records unclosed without a fabricated end. */
  readonly finish: (endedAtMs?: number | null) => ResourceSpanRecord | undefined;
};

/** The gate/step span recorder seam consumed by the tier and battery runners. */
export type GateSpanRecorder = {
  readonly active: boolean;
  readonly begin: (input: GateSpanBeginInput) => GateSpanHandle | undefined;
};

/** The resolved setup outcome of one config-driven recorder. */
export type GateResourceSetup =
  | {
      readonly ok: true;
      readonly active: boolean;
      readonly settings: ResourcesSettings;
      readonly recorder: GateSpanRecorder | undefined;
    }
  | { readonly ok: false; readonly error: ConfigFailure };

const isPlainRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const safeNow = (clock: () => number): number | undefined => {
  try {
    const now = clock();
    return Number.isFinite(now) ? now : undefined;
  } catch {
    return undefined;
  }
};

const createDefaultGateSampler = (input: {
  readonly intervalMs: number;
  readonly clock: () => number;
  readonly sink: GateResourceSink;
}): GateResourceSampler => {
  let activeSpans = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let previousCpuMs: number | undefined;
  let previousClockMs: number | undefined;

  const readCpuMs = (): number | undefined => {
    try {
      const usage = process.cpuUsage();
      const total = (usage.user + usage.system) / 1000;
      return Number.isFinite(total) ? total : undefined;
    } catch {
      return undefined;
    }
  };

  const readMemoryBytes = (): number | undefined => {
    try {
      const used = process.memoryUsage().rss;
      return Number.isFinite(used) ? used : undefined;
    } catch {
      return undefined;
    }
  };

  const sample = (): void => {
    try {
      const now = safeNow(input.clock);
      const cpu = readCpuMs();
      const memory = readMemoryBytes();
      if (now === undefined || cpu === undefined || memory === undefined) return;
      if (previousCpuMs === undefined || previousClockMs === undefined) {
        previousCpuMs = cpu;
        previousClockMs = now;
        return;
      }
      const delta = cpu - previousCpuMs;
      if (!Number.isFinite(delta) || delta < 0 || now <= previousClockMs) {
        previousCpuMs = cpu;
        previousClockMs = now;
        return;
      }
      input.sink(
        buildResourceSampleRecord({
          intervalStartMs: previousClockMs,
          intervalEndMs: now,
          cpuTimeDeltaMs: delta,
          memoryUsedBytes: memory,
        }),
      );
      previousCpuMs = cpu;
      previousClockMs = now;
    } catch {
      // Sampling is optional observation and never changes an outcome.
    }
  };

  const clear = (): void => {
    if (timer !== undefined) {
      try {
        clearInterval(timer);
      } catch {
        // Clearing an already-cleared timer is non-gating.
      }
      timer = undefined;
    }
    previousCpuMs = undefined;
    previousClockMs = undefined;
  };

  const start = (): void => {
    if (timer !== undefined) return;
    try {
      previousCpuMs = readCpuMs();
      previousClockMs = safeNow(input.clock);
      timer = setInterval(sample, input.intervalMs);
      const maybeUnref = timer as { readonly unref?: () => void };
      maybeUnref.unref?.();
    } catch {
      timer = undefined;
    }
  };

  return {
    beginSpan: () => {
      activeSpans += 1;
      if (activeSpans === 1) start();
    },
    endSpan: () => {
      if (activeSpans <= 0) return;
      activeSpans -= 1;
      if (activeSpans === 0) clear();
    },
  };
};

/**
 * Validate the `resources` branch before gate work through the shared pure
 * resolver; an absent branch resolves the shipped disabled defaults.
 */
export const resolveGateResourceConfig = (
  values: unknown,
): { readonly ok: true; readonly settings: ResourcesSettings } | { readonly ok: false; readonly error: ConfigFailure } => {
  const branchSource = isPlainRecord(values) ? values : {};
  const resolved = resolveResourcesSettings(branchSource);
  return resolved.ok ? { ok: true, settings: resolved.value } : { ok: false, error: resolved.error };
};

/** Build an injected gate/step span recorder over a sink, clock and sampler. */
export const createGateSpanRecorder = (options: GateSpanRecorderOptions): GateSpanRecorder => {
  const active = options.sink !== undefined;
  let ordinal = 0;

  const makeSpanId = (input: GateSpanIdInput): string => {
    ordinal += 1;
    const fallback = `${input.changeRef}:${input.kind}:${input.gateId}${input.stepId === undefined ? "" : `:${input.stepId}`}:${ordinal}`;
    try {
      const generated = options.newSpanId?.(input);
      return typeof generated === "string" && generated.length > 0 ? generated : fallback;
    } catch {
      return fallback;
    }
  };

  const recordSafely = (record: ResourceSpanRecord): void => {
    try {
      options.sink?.(record);
    } catch {
      // A sink failure never changes a gate or battery outcome.
    }
  };

  const begin = (input: GateSpanBeginInput): GateSpanHandle | undefined => {
    if (!active) return undefined;
    const startedAtMs =
      typeof input.startedAtMs === "number" && Number.isFinite(input.startedAtMs)
        ? input.startedAtMs
        : safeNow(options.clock);
    if (startedAtMs === undefined) return undefined;
    const spanId = makeSpanId({
      kind: input.kind,
      changeRef: input.changeRef,
      gateId: input.gateId,
      ...(input.stepId === undefined ? {} : { stepId: input.stepId }),
    });
    try {
      options.sampler?.beginSpan();
    } catch {
      // Sampling is optional observation and never changes an outcome.
    }
    let finished = false;
    const finish = (endedAtMs?: number | null): ResourceSpanRecord | undefined => {
      if (finished) return undefined;
      finished = true;
      try {
        let observedEnd: number | undefined;
        if (endedAtMs === null) observedEnd = undefined;
        else if (typeof endedAtMs === "number" && Number.isFinite(endedAtMs)) {
          observedEnd = Math.max(startedAtMs, endedAtMs);
        } else {
          const clockEnd = safeNow(options.clock);
          observedEnd =
            clockEnd === undefined ? undefined : Math.max(startedAtMs, clockEnd);
        }
        const record = buildResourceSpanRecord({
          spanId,
          kind: input.kind,
          changeRef: input.changeRef,
          gateId: input.gateId,
          ...(input.headSha === undefined || input.headSha.length === 0
            ? {}
            : { headSha: input.headSha }),
          ...(input.tier === undefined ? {} : { tier: input.tier }),
          ...(input.parentSpanId === undefined ? {} : { parentSpanId: input.parentSpanId }),
          ...(input.stepId === undefined ? {} : { stepId: input.stepId }),
          startedAtMs,
          ...(observedEnd === undefined ? {} : { endedAtMs: observedEnd }),
          status: observedEnd === undefined ? "unclosed" : "closed",
        });
        recordSafely(record);
        return record;
      } finally {
        try {
          options.sampler?.endSpan();
        } catch {
          // Sampler stop is non-gating.
        }
      }
    };
    return { spanId, startedAtMs, finish };
  };

  return { active, begin };
};

/**
 * Resolve config and build the opt-in recorder only when enabled and a sink is
 * supplied; disabled/invalid states create no sampler and perform no work.
 */
export const configureGateSpanRecorder = (input: {
  readonly values: unknown;
  readonly sink?: GateResourceSink;
  readonly sampler?: GateResourceSampler;
  readonly clock: () => number;
  readonly newSpanId?: GateSpanIdFactory;
}): GateResourceSetup => {
  const resolved = resolveGateResourceConfig(input.values);
  if (!resolved.ok) return resolved;
  if (!resolved.settings.enabled) {
    return {
      ok: true,
      active: false,
      settings: resolved.settings,
      recorder: undefined,
    };
  }
  const sampler =
    input.sampler ??
    (input.sink === undefined
      ? undefined
      : createDefaultGateSampler({
          intervalMs: resolved.settings.sampleIntervalMs,
          clock: input.clock,
          sink: input.sink,
        }));
  const recorder =
    input.sink === undefined
      ? undefined
      : createGateSpanRecorder({
          sink: input.sink,
          clock: input.clock,
          ...(sampler === undefined ? {} : { sampler }),
          ...(input.newSpanId === undefined ? {} : { newSpanId: input.newSpanId }),
        });
  return {
    ok: true,
    active: true,
    settings: resolved.settings,
    recorder,
  };
};
