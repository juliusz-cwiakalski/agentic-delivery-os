/**
 * The one shared host-facts reader and interval sampling loop (GH-593 API-04,
 * DEC-11, DEC-12, DEC-14, DEC-16).
 *
 * This module has no runtime imports so the exact same source serves the
 * main-thread evaluator and the worker-thread sampler (loaded from one text
 * asset, transpiled by the caller and started with injected `node:os`,
 * `node:worker_threads`, clock and emit seams). It reads host-wide cumulative
 * CPU time and memory used, clips and flushes pending intervals at every active
 * span transition (including the closing flush at span end), never fabricates a
 * negative or zero-length interval, and treats every injected seam failure as a
 * counted non-gating event.
 */

/** The host facts snapshot: host-wide cumulative CPU time and memory used. */
export type SamplingHostFacts = {
  readonly cpuTimeTotalMs: number;
  readonly memoryUsedBytes: number;
};

/** The minimal `node:os` surface the host-facts reader consumes. */
export type SamplingHostOs = {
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

/** One bounded sample interval record emitted by the sampling loop. */
export type SamplingRecord = {
  readonly schemaVersion: "delivery.resource.sample.v1";
  readonly intervalStartMs: number;
  readonly intervalEndMs: number;
  readonly cpuTimeDeltaMs: number;
  readonly memoryUsedBytes: number;
};

/** The non-gating observation counters the sampling loop keeps. */
export type SamplingStats = {
  readonly samples: number;
  readonly failures: number;
};

/** The options the shared sampling core consumes; every dependency is injected. */
export type SamplingCoreOptions = {
  readonly nowMs: () => number;
  readonly readFacts: () => SamplingHostFacts | undefined;
  readonly publish: (record: SamplingRecord) => boolean;
  /**
   * Defer one interval until the next tick or transition so a late transition
   * message can clip it at the exact boundary. The worker defaults true.
   */
  readonly deferEmit?: boolean;
};

/** The shared sampling loop surface. */
export type SamplingCore = {
  readonly beginSpan: (atMs?: number) => void;
  readonly endSpan: (atMs?: number) => void;
  readonly tick: () => void;
  readonly sampleNow: () => SamplingRecord | undefined;
  readonly stop: () => void;
  readonly activeCount: () => number;
  readonly stats: () => SamplingStats;
};

const SCHEMA_VERSION = "delivery.resource.sample.v1" as const;

const isFiniteNonNegative = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

/** Read host-wide cumulative CPU time (ms) and memory used (bytes). */
export const readHostWideFacts = (hostOs: SamplingHostOs): SamplingHostFacts | undefined => {
  try {
    const processors = hostOs.cpus();
    if (processors.length === 0) return undefined;
    let cpuTimeTotalMs = 0;
    for (const processor of processors) {
      const times = processor.times;
      const total = times.user + times.nice + times.sys + times.irq;
      if (!isFiniteNonNegative(total)) return undefined;
      cpuTimeTotalMs += total;
    }
    const memoryUsedBytes = hostOs.totalmem() - hostOs.freemem();
    if (!isFiniteNonNegative(cpuTimeTotalMs) || !isFiniteNonNegative(memoryUsedBytes)) {
      return undefined;
    }
    return { cpuTimeTotalMs, memoryUsedBytes };
  } catch {
    return undefined;
  }
};

type PendingInterval = {
  readonly startMs: number;
  readonly endMs: number;
  readonly startCpu: number;
  readonly endCpu: number;
  readonly cpuDelta: number;
  readonly memoryUsedBytes: number;
};

/** Create the bounded sampling loop over the injected seams. */
export const createSamplingCore = (options: SamplingCoreOptions): SamplingCore => {
  const deferEmit = options.deferEmit === true;
  let activeSpans = 0;
  let samples = 0;
  let failures = 0;
  let baselineMs: number | undefined;
  let baselineCpu: number | undefined;
  let pending: PendingInterval | undefined;
  let lastSample: SamplingRecord | undefined;

  const safeNow = (): number | undefined => {
    try {
      const now = options.nowMs();
      return Number.isFinite(now) ? now : undefined;
    } catch {
      failures += 1;
      return undefined;
    }
  };

  const readFacts = (): SamplingHostFacts | undefined => {
    try {
      const facts = options.readFacts();
      if (facts === undefined) return undefined;
      if (!isFiniteNonNegative(facts.cpuTimeTotalMs)) return undefined;
      if (!isFiniteNonNegative(facts.memoryUsedBytes)) return undefined;
      return facts;
    } catch {
      failures += 1;
      return undefined;
    }
  };

  const emitRecord = (record: SamplingRecord): void => {
    lastSample = record;
    try {
      if (options.publish(record) === false) {
        failures += 1;
        return;
      }
      samples += 1;
    } catch {
      failures += 1;
    }
  };

  const resetBaseline = (): void => {
    baselineMs = undefined;
    baselineCpu = undefined;
    pending = undefined;
  };

  const makeRecord = (
    startMs: number,
    endMs: number,
    cpuTimeDeltaMs: number,
    memoryUsedBytes: number,
  ): SamplingRecord => ({
    schemaVersion: SCHEMA_VERSION,
    intervalStartMs: startMs,
    intervalEndMs: endMs,
    cpuTimeDeltaMs,
    memoryUsedBytes,
  });

  const emitPendingWhole = (): void => {
    if (pending === undefined) return;
    const current = pending;
    pending = undefined;
    if (current.endMs > current.startMs) {
      emitRecord(
        makeRecord(current.startMs, current.endMs, current.cpuDelta, current.memoryUsedBytes),
      );
    }
  };

  /**
   * Flush the pending interval at a span transition timestamp and restart the
   * baseline exactly there, so no emitted interval straddles the boundary.
   */
  const transitionAt = (rawAtMs: number | undefined): void => {
    const nowCandidate = rawAtMs !== undefined && Number.isFinite(rawAtMs) ? rawAtMs : safeNow();
    if (nowCandidate === undefined) {
      resetBaseline();
      return;
    }
    const facts = readFacts();
    if (facts === undefined) {
      resetBaseline();
      return;
    }
    if (!deferEmit) {
      if (baselineMs !== undefined && baselineCpu !== undefined && nowCandidate > baselineMs) {
        const delta = facts.cpuTimeTotalMs - baselineCpu;
        if (Number.isFinite(delta) && delta >= 0) {
          emitRecord(makeRecord(baselineMs, nowCandidate, delta, facts.memoryUsedBytes));
        }
      }
      baselineMs = nowCandidate;
      baselineCpu = facts.cpuTimeTotalMs;
      return;
    }
    const currentPending = pending;
    if (currentPending === undefined) {
      if (baselineMs !== undefined && baselineCpu !== undefined && nowCandidate > baselineMs) {
        const delta = facts.cpuTimeTotalMs - baselineCpu;
        if (Number.isFinite(delta) && delta >= 0) {
          emitRecord(makeRecord(baselineMs, nowCandidate, delta, facts.memoryUsedBytes));
        }
      }
      baselineMs = nowCandidate;
      baselineCpu = facts.cpuTimeTotalMs;
      return;
    }
    if (nowCandidate < currentPending.startMs) {
      // Out-of-order transition: drop the pending interval and restart here.
      pending = undefined;
      baselineMs = nowCandidate;
      baselineCpu = facts.cpuTimeTotalMs;
      return;
    }
    if (nowCandidate < currentPending.endMs) {
      // Clip the deferred interval exactly at the transition timestamp.
      pending = undefined;
      if (nowCandidate > currentPending.startMs) {
        const delta = facts.cpuTimeTotalMs - currentPending.startCpu;
        if (Number.isFinite(delta) && delta >= 0) {
          emitRecord(
            makeRecord(currentPending.startMs, nowCandidate, delta, facts.memoryUsedBytes),
          );
        }
      }
      baselineMs = nowCandidate;
      baselineCpu = facts.cpuTimeTotalMs;
      return;
    }
    // The pending interval ends before this transition: emit it, then flush
    // the tail from its end to the transition.
    emitPendingWhole();
    baselineMs = currentPending.endMs;
    baselineCpu = currentPending.endCpu;
    if (nowCandidate > baselineMs) {
      const delta = facts.cpuTimeTotalMs - baselineCpu;
      if (Number.isFinite(delta) && delta >= 0) {
        emitRecord(makeRecord(baselineMs, nowCandidate, delta, facts.memoryUsedBytes));
      }
    }
    baselineMs = nowCandidate;
    baselineCpu = facts.cpuTimeTotalMs;
  };

  const primeAt = (rawAtMs: number | undefined): void => {
    const now = rawAtMs !== undefined && Number.isFinite(rawAtMs) ? rawAtMs : safeNow();
    const facts = readFacts();
    if (now === undefined || facts === undefined) {
      resetBaseline();
      return;
    }
    resetBaseline();
    baselineMs = now;
    baselineCpu = facts.cpuTimeTotalMs;
  };

  const tick = (): SamplingRecord | undefined => {
    if (activeSpans <= 0) return undefined;
    const now = safeNow();
    if (now === undefined) return undefined;
    const facts = readFacts();
    if (facts === undefined) return undefined;
    if (baselineMs === undefined || baselineCpu === undefined) {
      baselineMs = now;
      baselineCpu = facts.cpuTimeTotalMs;
      return undefined;
    }
    if (now <= baselineMs) {
      baselineMs = now;
      baselineCpu = facts.cpuTimeTotalMs;
      return undefined;
    }
    const delta = facts.cpuTimeTotalMs - baselineCpu;
    if (!Number.isFinite(delta) || delta < 0) {
      baselineMs = now;
      baselineCpu = facts.cpuTimeTotalMs;
      return undefined;
    }
    const record = makeRecord(baselineMs, now, delta, facts.memoryUsedBytes);
    if (deferEmit) {
      emitPendingWhole();
      pending = {
        startMs: record.intervalStartMs,
        endMs: record.intervalEndMs,
        startCpu: baselineCpu,
        endCpu: facts.cpuTimeTotalMs,
        cpuDelta: record.cpuTimeDeltaMs,
        memoryUsedBytes: record.memoryUsedBytes,
      };
      baselineMs = now;
      baselineCpu = facts.cpuTimeTotalMs;
      return undefined;
    }
    emitRecord(record);
    baselineMs = now;
    baselineCpu = facts.cpuTimeTotalMs;
    return record;
  };

  const beginSpan = (atMs?: number): void => {
    if (activeSpans > 0) {
      transitionAt(atMs);
      activeSpans += 1;
      return;
    }
    activeSpans = 1;
    primeAt(atMs);
  };

  const endSpan = (atMs?: number): void => {
    if (activeSpans <= 0) return;
    const last = activeSpans === 1;
    transitionAt(atMs);
    activeSpans -= 1;
    if (last) {
      activeSpans = 0;
      resetBaseline();
    }
  };

  const sampleNow = (): SamplingRecord | undefined => {
    if (activeSpans <= 0) return undefined;
    if (!deferEmit) return tick();
    tick();
    emitPendingWhole();
    return lastSample;
  };

  const stop = (): void => {
    resetBaseline();
  };

  return {
    beginSpan,
    endSpan,
    tick: () => {
      tick();
    },
    sampleNow,
    stop,
    activeCount: () => activeSpans,
    stats: () => ({ samples, failures }),
  };
};
