/**
 * The worker-span decorator (GH-593 API-04, DEC-03, DEC-06).
 *
 * Wraps an injected `HarnessSessionPort` and an injected millisecond clock. A
 * successful `spawn`, `resume` or `deliver` opens one bounded worker span
 * carrying the existing identity refs (change ref, available attempt/run/session
 * ids, role/seat, harness kind) and no pid, argv, environment, prompt,
 * transcript or credential. The span closes with an observed `collect` (or
 * successful `terminate`); an unobserved end stays `unclosed` without an
 * `endedAtMs` value. Every observation, sampler and append failure is swallowed
 * so the wrapped port's outcome, output and exit stay exactly the same.
 */
import {
  type ConfigFailure,
  type ConfigNodeOrigins,
  type HarnessEvidence,
  type HarnessResult,
  type HarnessResumeInput,
  type HarnessSessionHandle,
  type HarnessSessionPort,
  type HarnessSpawnInput,
  RESOURCE_SPAN_SCHEMA_ID,
  type ResourceSpanRecord,
} from "@delivery-os/core/contracts";
import { type ResourceSampler, resolveResourceConfig } from "./resource-sampler.js";

/** The span append seam the decorator writes through. */
export type ResourceSpanSink = {
  readonly append: (record: ResourceSpanRecord) => unknown;
};

/** The minimal sampler surface the decorator drives while a span is active. */
export type ResourceSpanSampler = Pick<ResourceSampler, "beginSpan" | "endSpan">;

/** The injected dependencies of the worker-span decorator. */
export type ResourceWorkerSpanOptions = {
  readonly sink: ResourceSpanSink;
  readonly nowMs: () => number;
  readonly changeRef?: string;
  readonly attemptId?: string;
  readonly runId?: string;
  readonly role?: string;
  readonly seat?: string;
  readonly harnessKind?: string;
  readonly newSpanId?: (input: { readonly kind: "worker"; readonly changeRef: string }) => string;
  readonly sampler?: ResourceSpanSampler;
};

/** The decorator handle: the wrapped port plus explicit unobserved-end flush. */
export type ResourceWorkerSpanDecorator = {
  readonly port: HarnessSessionPort;
  readonly openSpanCount: () => number;
  readonly flushUnclosed: () => readonly ResourceSpanRecord[];
};

/** The guard outcome that keeps the disabled path inert and invalid config refused. */
export type ResourceWorkerSpanGuard =
  | { readonly ok: false; readonly error: ConfigFailure }
  | { readonly ok: true; readonly active: false; readonly port: HarnessSessionPort }
  | {
      readonly ok: true;
      readonly active: true;
      readonly port: HarnessSessionPort;
      readonly decorator: ResourceWorkerSpanDecorator;
    };

type OpenSpan = {
  readonly spanId: string;
  readonly changeRef: string;
  readonly startedAtMs: number;
  readonly attemptId?: string;
  readonly runId?: string;
  readonly sessionId: string;
  readonly role?: string;
  readonly seat?: string;
  readonly harnessKind?: string;
};

const makeRecord = (open: OpenSpan, endedAtMs: number | undefined): ResourceSpanRecord => ({
  schemaVersion: RESOURCE_SPAN_SCHEMA_ID,
  spanId: open.spanId,
  kind: "worker",
  changeRef: open.changeRef,
  ...(open.attemptId === undefined ? {} : { attemptId: open.attemptId }),
  ...(open.runId === undefined ? {} : { runId: open.runId }),
  sessionId: open.sessionId,
  ...(open.role === undefined ? {} : { role: open.role }),
  ...(open.seat === undefined ? {} : { seat: open.seat }),
  ...(open.harnessKind === undefined ? {} : { harnessKind: open.harnessKind }),
  startedAtMs: open.startedAtMs,
  ...(endedAtMs === undefined ? {} : { endedAtMs }),
  status: endedAtMs === undefined ? "unclosed" : "closed",
});

/** Wrap the injected port with non-gating bounded worker-span observation. */
export const decorateResourceWorkerSpans = (
  port: HarnessSessionPort,
  options: ResourceWorkerSpanOptions,
): ResourceWorkerSpanDecorator => {
  const openSpans = new Map<string, OpenSpan>();
  const sessionSpans = new Map<string, string[]>();
  let spanCounter = 0;

  const readNow = (): number | undefined => {
    try {
      const now = options.nowMs();
      return Number.isFinite(now) ? now : undefined;
    } catch {
      return undefined;
    }
  };

  const nextSpanId = (changeRef: string): string => {
    try {
      if (options.newSpanId !== undefined) {
        return options.newSpanId({ kind: "worker", changeRef });
      }
    } catch {
      return "";
    }
    spanCounter += 1;
    return `${changeRef}:worker:${spanCounter}`;
  };

  const beginSampler = (atMs?: number): void => {
    try {
      options.sampler?.beginSpan(atMs);
    } catch {
      // Sampling is optional observation and never changes an outcome.
    }
  };

  const endSampler = (atMs?: number): void => {
    try {
      options.sampler?.endSpan(atMs);
    } catch {
      // Sampling is optional observation and never changes an outcome.
    }
  };

  const appendRecord = (record: ResourceSpanRecord): void => {
    try {
      options.sink.append(record);
    } catch {
      // A sink fault never changes the wrapped port's outcome.
    }
  };

  const registerOpen = (open: OpenSpan): void => {
    openSpans.set(open.spanId, open);
    const current = sessionSpans.get(open.sessionId) ?? [];
    current.push(open.spanId);
    sessionSpans.set(open.sessionId, current);
  };

  const closeSpan = (open: OpenSpan, endedAtMs: number): void => {
    openSpans.delete(open.spanId);
    appendRecord(makeRecord(open, endedAtMs));
    endSampler(endedAtMs);
  };

  const closeSession = (sessionId: string, endedAtMs: number): void => {
    const ids = sessionSpans.get(sessionId) ?? [];
    sessionSpans.delete(sessionId);
    for (const id of ids) {
      const open = openSpans.get(id);
      if (open !== undefined) closeSpan(open, endedAtMs);
    }
  };

  const spawn = async (input: HarnessSpawnInput): Promise<HarnessResult<HarnessSessionHandle>> => {
    const startAttempt = readNow();
    if (startAttempt === undefined) return port.spawn(input);
    beginSampler(startAttempt);
    let result: HarnessResult<HarnessSessionHandle>;
    try {
      result = await port.spawn(input);
    } catch (error) {
      endSampler(readNow());
      throw error;
    }
    if (!result.ok) {
      endSampler(readNow());
      return result;
    }
    openAfterResultWithStart(
      input,
      input.workItemRef,
      result.value,
      result.value.sessionId,
      startAttempt,
    );
    return result;
  };

  const openAfterResultWithStart = (
    input: {
      readonly binding?: { readonly agent: string; readonly seat: string };
      readonly agent?: string;
    },
    changeRefFallback: string,
    handle: HarnessSessionHandle,
    sessionId: string,
    startedAtMs: number,
  ): void => {
    try {
      const changeRef = options.changeRef ?? handle.workItemRef ?? changeRefFallback;
      const spanId = nextSpanId(changeRef);
      if (spanId.length === 0) {
        endSampler(readNow());
        return;
      }
      const role = input.binding?.agent ?? input.agent ?? options.role;
      const seat = input.binding?.seat ?? options.seat;
      const harnessKind = handle.harnessKind ?? options.harnessKind;
      registerOpen({
        spanId,
        changeRef,
        startedAtMs,
        ...(options.attemptId === undefined ? {} : { attemptId: options.attemptId }),
        ...(options.runId === undefined ? {} : { runId: options.runId }),
        sessionId,
        ...(role === undefined ? {} : { role }),
        ...(seat === undefined ? {} : { seat }),
        ...(harnessKind === undefined ? {} : { harnessKind }),
      });
    } catch {
      endSampler(readNow());
    }
  };

  const resumeWithKind = async (
    kind: "resume" | "deliver",
    input: HarnessResumeInput,
  ): Promise<HarnessResult<HarnessSessionHandle>> => {
    const startAttempt = readNow();
    if (startAttempt === undefined) {
      return kind === "resume" ? port.resume(input) : port.deliver(input);
    }
    beginSampler(startAttempt);
    let result: HarnessResult<HarnessSessionHandle>;
    try {
      result = kind === "resume" ? await port.resume(input) : await port.deliver(input);
    } catch (error) {
      endSampler(readNow());
      throw error;
    }
    if (!result.ok) {
      endSampler(readNow());
      return result;
    }
    openAfterResultWithStart(
      input,
      input.handle.workItemRef,
      result.value,
      result.value.sessionId,
      startAttempt,
    );
    return result;
  };

  const collect = async (input: {
    readonly handle: HarnessSessionHandle;
  }): Promise<HarnessResult<HarnessEvidence>> => {
    const result = await port.collect(input);
    if (result.ok) {
      try {
        const endedAtMs = readNow();
        if (endedAtMs !== undefined) closeSession(input.handle.sessionId, endedAtMs);
      } catch {
        // Observation never changes the collection outcome.
      }
    }
    return result;
  };

  const underlyingTerminate = port.terminate;
  const terminate =
    underlyingTerminate === undefined
      ? undefined
      : async (
          input: Parameters<NonNullable<HarnessSessionPort["terminate"]>>[0],
        ): Promise<Awaited<ReturnType<NonNullable<HarnessSessionPort["terminate"]>>>> => {
          const result = await underlyingTerminate(input);
          if (result.ok && result.value.terminated) {
            try {
              const endedAtMs = readNow();
              if (endedAtMs !== undefined) closeSession(input.handle.sessionId, endedAtMs);
            } catch {
              // Observation never changes the termination outcome.
            }
          }
          return result;
        };

  const wrapped: HarnessSessionPort = {
    spawn,
    deliver: (input) => resumeWithKind("deliver", input),
    resume: (input) => resumeWithKind("resume", input),
    collect,
    classify: (evidence) => port.classify(evidence),
    liveness: (input) => port.liveness(input),
    listSessions: (input) => port.listSessions(input),
    ...(port.capabilities === undefined ? {} : { capabilities: port.capabilities }),
    ...(terminate === undefined ? {} : { terminate }),
  };

  const flushUnclosed = (): readonly ResourceSpanRecord[] => {
    const records: ResourceSpanRecord[] = [];
    for (const open of [...openSpans.values()]) {
      try {
        const record = makeRecord(open, undefined);
        appendRecord(record);
        records.push(record);
      } catch {
        // Observation never throws.
      } finally {
        openSpans.delete(open.spanId);
        endSampler(readNow());
      }
    }
    sessionSpans.clear();
    return records;
  };

  return {
    port: wrapped,
    openSpanCount: () => openSpans.size,
    flushUnclosed,
  };
};

/**
 * Guard the worker decorator through `resolveResourceConfig`: disabled is
 * returned as the untouched port, invalid refuses before any decorator or
 * sampler is created, and active returns the decorated port.
 */
export const guardResourceWorkerSpans = (
  port: HarnessSessionPort,
  configValues: Readonly<Record<string, unknown>>,
  options: ResourceWorkerSpanOptions,
  origins: ConfigNodeOrigins = {},
): ResourceWorkerSpanGuard => {
  const resolved = resolveResourceConfig(configValues, origins);
  if (!resolved.ok) return resolved;
  if (!resolved.active) return { ok: true, active: false, port };
  const decorator = decorateResourceWorkerSpans(port, options);
  return { ok: true, active: true, port: decorator.port, decorator };
};

/** The minimal process-signal host the production flush registration reads. */
export type ResourceWorkerSpanFlushHost = {
  readonly once?: (event: "exit" | "SIGINT" | "SIGTERM", listener: () => void) => unknown;
  readonly removeListener?: (event: "exit" | "SIGINT" | "SIGTERM", listener: () => void) => unknown;
  readonly kill?: (pid: number, signal: "SIGINT" | "SIGTERM") => unknown;
  readonly pid?: number;
};

/** The real process host used for production exit/signal flushing. */
const defaultFlushHost = (): ResourceWorkerSpanFlushHost => ({
  once: (event, listener) => {
    if (event === "exit") process.once("exit", listener);
    else process.once(event, listener);
    return undefined;
  },
  removeListener: (event, listener) => {
    if (event === "exit") process.removeListener("exit", listener);
    else process.removeListener(event, listener);
    return undefined;
  },
  kill: (pid, signal) => {
    process.kill(pid, signal);
    return undefined;
  },
  pid: process.pid,
});

/**
 * Register the production exit and signal flush for open worker spans
 * (GH-593 DEC-16). An unobserved end is recorded as `unclosed` without a
 * fabricated `endedAtMs` through the decorator's real store sink; every
 * registration or flush failure is swallowed and the returned disposer
 * removes the listeners. A signal handler re-raises the signal after flushing
 * so the process's exit behavior stays unchanged.
 */
export const registerResourceWorkerSpanFlush = (
  decorator: ResourceWorkerSpanDecorator,
  host?: ResourceWorkerSpanFlushHost,
): (() => void) => {
  const target = host ?? defaultFlushHost();
  const flush = (): void => {
    try {
      decorator.flushUnclosed();
    } catch {
      // Observation never changes an exit or signal outcome.
    }
  };
  const registered: {
    readonly event: "exit" | "SIGINT" | "SIGTERM";
    readonly listener: () => void;
  }[] = [];
  const add = (event: "exit" | "SIGINT" | "SIGTERM", listener: () => void): void => {
    try {
      target.once?.(event, listener);
      registered.push({ event, listener });
    } catch {
      // A host without signal hooks stays inert.
    }
  };
  add("exit", () => {
    flush();
  });
  const addSignal = (signal: "SIGINT" | "SIGTERM"): void => {
    const listener = (): void => {
      flush();
      try {
        target.removeListener?.(signal, listener);
        if (target.pid !== undefined && target.kill !== undefined) {
          target.kill(target.pid, signal);
        }
      } catch {
        // Re-raising failure leaves the host's prior behavior in place.
      }
    };
    add(signal, listener);
  };
  addSignal("SIGINT");
  addSignal("SIGTERM");
  return () => {
    for (const entry of registered) {
      try {
        target.removeListener?.(entry.event, entry.listener);
      } catch {
        // The listener is already gone.
      }
    }
  };
};
