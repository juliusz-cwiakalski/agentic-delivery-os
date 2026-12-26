/**
 * GH-582 acceptance carrier — lifecycle gate battery limit (AC-01..AC-04, AC-08).
 *
 * Authored first by the acceptance author in PH-01 before any coder phase. The
 * cases drive the real `verify gates <ref> --quality-gates` command over the
 * real file slot adapter in a temporary host root, with deferred aggregate
 * promises, injected clock, sleep and process liveness, and a recording
 * wait-line sink.
 *
 * The carrier pins the seams the coder implements in PH-02:
 * - `createGateBatterySlotStore({ hostRoot, pid, isAlive })` from
 *   `packages/adapters/src/file/gate-battery-slots.ts`, exposing
 *   `acquire({ changeRef, limit })` and `release(lease)` with the slot files
 *   `slot-01..slot-<limit>` under `<hostRoot>/gate-battery-slots/` carrying a
 *   JSON holder `{ changeRef, pid, acquiredAt }`.
 * - `VerifyGatesQualityRuntime` fields `maxConcurrentGateBatteries`,
 *   `gateBatterySlots`, `writeWaitLine`, `nowMs` and `sleep`.
 *
 * On the base tree the new modules and seams are absent, so the run classifies
 * ERROR with redKind `unresolved-import` or `missing-symbol`, never FAIL with
 * `assertion-failure`.
 */
import { describe, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  createGateBatterySlotStore,
  type GateBatteryProcessPort,
} from "../../packages/adapters/src/file/gate-battery-slots";
import type { VerifyCommandRuntime } from "../../packages/cli/src/commands/verify";
import type { VerifyGatesAggregateRun } from "../../packages/cli/src/commands/verify-gates";
import {
  CAPSULE_PAYLOAD_FIELDS,
  type CapsuleProducerPort,
  type CapsuleProducerRequest,
} from "../../packages/core/src/contracts/index";
import { payloadFieldViolations } from "../../packages/core/src/domain/index";
import {
  PRODUCTION_CATALOG,
  PRODUCTION_DEFAULTS,
  resolveConfig,
} from "../../packages/core/src/index";
import { fileFacts } from "../fixtures/config/facts";
import type { Run } from "../fixtures/verify-gates/cases/harness";
import { combinedRuntime, runVerify } from "../fixtures/verify-gates/cases/harness";

const ROOT = process.cwd();
const BASE_TIME_MS = 5_000_000;
const WAIT_LINE_BOUND_MS = 1000;
const POLL_FLOOR_MS = 5000;

type SlotLease = {
  readonly slot: string;
  readonly path: string;
  readonly changeRef: string;
};

type SlotAcquisition =
  | ({ readonly ok: true } & SlotLease)
  | { readonly ok: false; readonly reason: "full"; readonly heldBy: readonly string[] }
  | { readonly ok: false; readonly reason: "unavailable"; readonly detail: string };

type SlotPort = {
  readonly acquire: (input: {
    readonly changeRef: string;
    readonly limit: number;
  }) => SlotAcquisition;
  readonly release: (lease: SlotLease) => void;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const tempHostRoot = (): string => {
  mkdirSync(join(ROOT, "tmp", "tmpdir"), { recursive: true });
  return mkdtempSync(join(ROOT, "tmp", "tmpdir", "gh-582-acceptance-"));
};

const slotDirectory = (hostRoot: string): string => join(hostRoot, "gate-battery-slots");

const slotPath = (hostRoot: string, ordinal: number): string =>
  join(hostRoot, "gate-battery-slots", `slot-${String(ordinal).padStart(2, "0")}`);

const holderFiles = (hostRoot: string): readonly string[] => {
  const directory = slotDirectory(hostRoot);
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => name.startsWith("slot-"))
    .sort();
};

const readHolder = (path: string): Record<string, unknown> => {
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!isRecord(value)) throw new Error(`holder file ${path} is not an object`);
  return value;
};

const seedHolder = (
  hostRoot: string,
  ordinal: number,
  holder: { readonly changeRef: string; readonly pid: number; readonly acquiredAt: string },
): string => {
  mkdirSync(slotDirectory(hostRoot), { recursive: true });
  const file = slotPath(hostRoot, ordinal);
  writeFileSync(file, JSON.stringify(holder), { mode: 0o600 });
  return file;
};

const flushMicrotasks = async (turns = 60): Promise<void> => {
  for (let turn = 0; turn < turns; turn += 1) {
    await Promise.resolve();
  }
};

type FakeClock = {
  readonly nowMs: () => number;
  readonly sleep: (ms: number) => Promise<void>;
  readonly advance: (ms: number) => void;
  readonly wake: (extraAdvanceMs?: number) => number;
  readonly pendingSleeps: () => number;
  readonly sleeps: readonly number[];
};

const createFakeClock = (startMs = BASE_TIME_MS): FakeClock => {
  let now = startMs;
  const sleeps: number[] = [];
  const pending: Array<() => void> = [];
  return {
    nowMs: () => now,
    sleep: (ms: number) => {
      sleeps.push(ms);
      now += ms;
      return new Promise<void>((resolve) => {
        pending.push(resolve);
      });
    },
    advance: (ms: number) => {
      now += ms;
    },
    wake: (extraAdvanceMs = 0) => {
      now += extraAdvanceMs;
      const ready = pending.splice(0, pending.length);
      for (const resolve of ready) resolve();
      return ready.length;
    },
    pendingSleeps: () => pending.length,
    sleeps,
  };
};

type Deferred<T> = {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (reason?: unknown) => void;
};

const createDeferred = <T>(): Deferred<T> => {
  let resolveFn: ((value: T) => void) | undefined;
  let rejectFn: ((reason?: unknown) => void) | undefined;
  const promise = new Promise<T>((resolve, reject) => {
    resolveFn = resolve;
    rejectFn = reject;
  });
  return {
    promise,
    resolve: (value: T) => {
      if (resolveFn !== undefined) resolveFn(value);
    },
    reject: (reason?: unknown) => {
      if (rejectFn !== undefined) rejectFn(reason);
    },
  };
};

const passingRun = (): VerifyGatesAggregateRun => ({
  stdout: "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n",
  stderr: "",
  status: 0,
  timedOut: false,
});

type WaitLineRecord = {
  readonly line: string;
  readonly atMs: number;
  readonly ref: string;
};

type RecorderHandle = {
  readonly ref: string;
  readonly result: Promise<Run>;
  readonly requests: readonly CapsuleProducerRequest[];
  readonly acquireCalls: () => number;
  readonly releaseCalls: () => number;
  readonly aggregateCalls: () => number;
  readonly resolveAggregate: (run?: VerifyGatesAggregateRun) => void;
  readonly rejectAggregate: (error?: unknown) => void;
};

const startQualityRecorder = (input: {
  readonly ref: string;
  readonly hostRoot: string;
  readonly pid: number;
  readonly limit: number;
  readonly clock: FakeClock;
  readonly waitLines: WaitLineRecord[];
  readonly isAlive?: (pid: number) => boolean;
  readonly aggregate?: () => Promise<VerifyGatesAggregateRun>;
  readonly onAggregateStart?: () => void;
  readonly onAggregateSettled?: () => void;
  readonly suites?: readonly string[];
  readonly stateRoot?: string;
  readonly processPort?: GateBatteryProcessPort;
  readonly withRunLedger?: boolean;
  readonly newRunId?: () => string;
  readonly exposeOwnership?: boolean;
}): RecorderHandle => {
  const requests: CapsuleProducerRequest[] = [];
  const capsule: CapsuleProducerPort = {
    append: (request) => {
      requests.push(request);
      return {
        ok: true,
        appended: true,
        sequence: requests.length,
        eventKey: request.eventKey,
      };
    },
  };
  const store = createGateBatterySlotStore({
    hostRoot: input.hostRoot,
    ...(input.stateRoot === undefined ? {} : { stateRoot: input.stateRoot }),
    pid: input.pid,
    isAlive: input.isAlive ?? (() => true),
    ...(input.processPort === undefined ? {} : { processPort: input.processPort }),
  });
  let acquireCalls = 0;
  let releaseCalls = 0;
  const gateBatterySlots: SlotPort & Partial<Pick<typeof store, "reconcile" | "updateOwnership">> =
    {
      acquire: (request) => {
        acquireCalls += 1;
        return store.acquire(request);
      },
      release: (lease) => {
        releaseCalls += 1;
        store.release(lease);
      },
      ...(input.exposeOwnership
        ? {
            reconcile: (request?: { readonly nowMs?: number }) => store.reconcile(request),
            updateOwnership: (request: Parameters<typeof store.updateOwnership>[0]) =>
              store.updateOwnership(request),
          }
        : {}),
    };
  const pending = createDeferred<VerifyGatesAggregateRun>();
  let aggregateCalls = 0;
  const runAggregate = () => {
    aggregateCalls += 1;
    input.onAggregateStart?.();
    const promise = input.aggregate === undefined ? pending.promise : input.aggregate();
    return promise.then(
      (value) => {
        input.onAggregateSettled?.();
        return value;
      },
      (error: unknown) => {
        input.onAggregateSettled?.();
        throw error;
      },
    );
  };
  const base = combinedRuntime();
  const gates = base.gates;
  if (gates === undefined) throw new Error("combined runtime has no gates member");
  const runtime: VerifyCommandRuntime = {
    ...base,
    gates: {
      ...gates,
      qualityGates: {
        readAggregateCommand: () => ({
          ok: true as const,
          file: "bun",
          args: ["run", "check"],
          cwd: ".",
        }),
        runAggregate,
        readLocalSuites: () => input.suites ?? ["tests"],
        readHeadSha: async () => "a".repeat(40),
        capsule,
        maxConcurrentGateBatteries: input.limit,
        gateBatterySlots,
        ...(input.withRunLedger ? { gateBatteryRunLedger: store.runLedger } : {}),
        ...(input.newRunId === undefined ? {} : { newRunId: input.newRunId }),
        writeWaitLine: (line: string) => {
          input.waitLines.push({ line, atMs: input.clock.nowMs(), ref: input.ref });
        },
        nowMs: input.clock.nowMs,
        sleep: input.clock.sleep,
      },
    },
  };
  const result = runVerify(runtime, ["gates", input.ref, "--quality-gates"]);
  return {
    ref: input.ref,
    result,
    requests,
    acquireCalls: () => acquireCalls,
    releaseCalls: () => releaseCalls,
    aggregateCalls: () => aggregateCalls,
    resolveAggregate: (run = passingRun()) => pending.resolve(run),
    rejectAggregate: (error: unknown = new Error("the aggregate rejected")) =>
      pending.reject(error),
  };
};

const errorOf = (result: Run): Record<string, unknown> => {
  const error = result.envelope?.error;
  if (isRecord(error)) return error;
  throw new Error("the verify envelope carries no error object");
};

const payloadOf = (request: CapsuleProducerRequest | undefined): Record<string, unknown> => {
  if (request === undefined) throw new Error("no capsule request was appended");
  if (!isRecord(request.payload)) throw new Error("the capsule payload is not an object");
  return request.payload;
};

const withHostRoot = async (body: (hostRoot: string) => Promise<void>): Promise<void> => {
  const hostRoot = tempHostRoot();
  try {
    await body(hostRoot);
  } finally {
    rmSync(hostRoot, { recursive: true, force: true });
  }
};

describe("GH-582 AC-01 lifecycle gate battery admission waits within 1 s", () => {
  test("two held batteries make two waiters announce limit and holders, then admit exactly one atomically", async () => {
    await withHostRoot(async (hostRoot) => {
      const waits: WaitLineRecord[] = [];
      const active = { current: 0, max: 0 };
      const onStart = () => {
        active.current += 1;
        active.max = Math.max(active.max, active.current);
      };
      const onSettled = () => {
        active.current -= 1;
      };
      const clockA = createFakeClock();
      const clockB = createFakeClock();
      const clockC = createFakeClock();
      const clockG = createFakeClock();

      const holderA = startQualityRecorder({
        ref: "GH-101",
        hostRoot,
        pid: 1101,
        limit: 2,
        clock: clockA,
        waitLines: waits,
        onAggregateStart: onStart,
        onAggregateSettled: onSettled,
      });
      await flushMicrotasks();
      expect(holderA.aggregateCalls()).toBe(1);
      expect(readHolder(slotPath(hostRoot, 1))).toMatchObject({
        changeRef: "GH-101",
        pid: 1101,
      });

      const holderB = startQualityRecorder({
        ref: "GH-102",
        hostRoot,
        pid: 1102,
        limit: 2,
        clock: clockB,
        waitLines: waits,
        onAggregateStart: onStart,
        onAggregateSettled: onSettled,
      });
      await flushMicrotasks();
      expect(holderB.aggregateCalls()).toBe(1);
      expect(readHolder(slotPath(hostRoot, 2))).toMatchObject({
        changeRef: "GH-102",
        pid: 1102,
      });
      expect(active.current).toBe(2);

      const waiterC = startQualityRecorder({
        ref: "GH-103",
        hostRoot,
        pid: 2103,
        limit: 2,
        clock: clockC,
        waitLines: waits,
      });
      const waiterG = startQualityRecorder({
        ref: "GH-104",
        hostRoot,
        pid: 2104,
        limit: 2,
        clock: clockG,
        waitLines: waits,
      });
      await flushMicrotasks();

      expect(waiterC.aggregateCalls()).toBe(0);
      expect(waiterG.aggregateCalls()).toBe(0);
      expect(active.max).toBeLessThanOrEqual(2);
      expect(waits).toHaveLength(2);
      const expectedLine = "waiting for a gate battery slot (limit 2; held by GH-101, GH-102)";
      for (const record of waits) {
        expect(record.line).toBe(expectedLine);
        expect(record.atMs - BASE_TIME_MS).toBeGreaterThanOrEqual(0);
        expect(record.atMs - BASE_TIME_MS).toBeLessThanOrEqual(WAIT_LINE_BOUND_MS);
      }
      for (const clock of [clockC, clockG]) {
        expect(clock.sleeps.length).toBeGreaterThanOrEqual(1);
        for (const ms of clock.sleeps) expect(ms).toBeGreaterThanOrEqual(POLL_FLOOR_MS);
      }
      expect(holderFiles(hostRoot)).toEqual(["slot-01", "slot-02"]);

      holderA.resolveAggregate(passingRun());
      const holderAResult = await holderA.result;
      expect(holderAResult.exitCode).toBe(0);
      expect(holderFiles(hostRoot)).toEqual(["slot-02"]);
      expect(active.current).toBe(1);

      clockC.wake();
      clockG.wake();
      await flushMicrotasks();

      expect(active.max).toBeLessThanOrEqual(2);
      const started = [waiterC, waiterG].filter((handle) => handle.aggregateCalls() === 1);
      expect(started).toHaveLength(1);
      const winner = started[0];
      if (winner === undefined) throw new Error("no waiter claimed the freed slot");
      const other = winner.ref === waiterC.ref ? waiterG : waiterC;
      const otherClock = other === waiterC ? clockC : clockG;
      expect(other.aggregateCalls()).toBe(0);
      expect(readHolder(slotPath(hostRoot, 1))).toMatchObject({ changeRef: winner.ref });
      expect(readHolder(slotPath(hostRoot, 2))).toMatchObject({ changeRef: "GH-102" });
      expect(waits).toHaveLength(2);
      expect(otherClock.sleeps.length).toBeGreaterThanOrEqual(2);
      expect(otherClock.pendingSleeps()).toBeGreaterThanOrEqual(1);

      winner.resolveAggregate(passingRun());
      const winnerResult = await winner.result;
      expect(winnerResult.exitCode).toBe(0);
      expect(holderFiles(hostRoot)).toEqual(["slot-02"]);
      expect(active.current).toBe(1);

      otherClock.wake();
      await flushMicrotasks();
      expect(other.aggregateCalls()).toBe(1);
      expect(readHolder(slotPath(hostRoot, 1))).toMatchObject({ changeRef: other.ref });
      other.resolveAggregate(passingRun());
      expect((await other.result).exitCode).toBe(0);
      expect(holderFiles(hostRoot)).toEqual(["slot-02"]);
      expect(active.current).toBe(1);

      holderB.resolveAggregate(passingRun());
      expect((await holderB.result).exitCode).toBe(0);
      expect(active.current).toBe(0);
      expect(holderFiles(hostRoot)).toEqual([]);
      expect(waits).toHaveLength(2);
      expect(active.max).toBeLessThanOrEqual(2);

      const clockH = createFakeClock();
      const later = startQualityRecorder({
        ref: "GH-105",
        hostRoot,
        pid: 2105,
        limit: 2,
        clock: clockH,
        waitLines: waits,
      });
      await flushMicrotasks();
      expect(later.aggregateCalls()).toBe(1);
      expect(clockH.sleeps).toHaveLength(0);
      expect(waits).toHaveLength(2);
      later.resolveAggregate(passingRun());
      expect((await later.result).exitCode).toBe(0);
    });
  }, 30_000);
});

describe("GH-582 AC-02 immediate starts on free slots", () => {
  test("two starters run at once with no waiting line and a post-release call starts immediately with waitSeconds 0", async () => {
    await withHostRoot(async (hostRoot) => {
      const waits: WaitLineRecord[] = [];
      const active = { current: 0, max: 0 };
      const onStart = () => {
        active.current += 1;
        active.max = Math.max(active.max, active.current);
      };
      const onSettled = () => {
        active.current -= 1;
      };
      const clockD = createFakeClock();
      const clockE = createFakeClock();
      const first = startQualityRecorder({
        ref: "GH-201",
        hostRoot,
        pid: 2201,
        limit: 2,
        clock: clockD,
        waitLines: waits,
        onAggregateStart: onStart,
        onAggregateSettled: onSettled,
      });
      const second = startQualityRecorder({
        ref: "GH-202",
        hostRoot,
        pid: 2202,
        limit: 2,
        clock: clockE,
        waitLines: waits,
        onAggregateStart: onStart,
        onAggregateSettled: onSettled,
      });
      await flushMicrotasks();
      expect(first.aggregateCalls()).toBe(1);
      expect(second.aggregateCalls()).toBe(1);
      expect(active.max).toBe(2);
      expect(waits).toEqual([]);
      expect(clockD.sleeps).toHaveLength(0);
      expect(clockE.sleeps).toHaveLength(0);

      first.resolveAggregate(passingRun());
      second.resolveAggregate(passingRun());
      expect((await first.result).exitCode).toBe(0);
      expect((await second.result).exitCode).toBe(0);
      expect(holderFiles(hostRoot)).toEqual([]);

      const clockF = createFakeClock();
      const third = startQualityRecorder({
        ref: "GH-203",
        hostRoot,
        pid: 2203,
        limit: 2,
        clock: clockF,
        waitLines: waits,
      });
      await flushMicrotasks();
      expect(third.aggregateCalls()).toBe(1);
      expect(clockF.sleeps).toHaveLength(0);
      expect(waits).toEqual([]);
      third.resolveAggregate(passingRun());
      const thirdResult = await third.result;
      expect(thirdResult.exitCode).toBe(0);
      expect(third.requests).toHaveLength(1);
      expect(payloadOf(third.requests[0]).waitSeconds).toBe(0);
      expect(payloadFieldViolations("gate.outcome", payloadOf(third.requests[0]))).toEqual([]);
      expect(third.releaseCalls()).toBeGreaterThanOrEqual(1);
    });
  }, 30_000);
});

describe("GH-582 AC-03 resolved configuration limit", () => {
  test("absent resolves to 2 with defaults origin, explicit 3 with repository-committed origin, non-number fails the schema layer, and .jaiship/config.yaml is unchanged", () => {
    const defaults = resolveConfig();
    expect(defaults.ok).toBe(true);
    if (!defaults.ok) return;
    const verifyNode = defaults.value.values.verify;
    expect(isRecord(verifyNode)).toBe(true);
    if (!isRecord(verifyNode)) return;
    expect(verifyNode["max-concurrent-gate-batteries"]).toBe(2);
    expect(defaults.value.origins["verify.max-concurrent-gate-batteries"]).toMatchObject({
      layer: "defaults",
    });

    const explicit = resolveConfig({
      sources: [
        fileFacts("repository-committed", { verify: { "max-concurrent-gate-batteries": 3 } }, 10),
      ],
    });
    expect(explicit.ok).toBe(true);
    if (!explicit.ok) return;
    const explicitVerify = explicit.value.values.verify;
    expect(isRecord(explicitVerify)).toBe(true);
    if (!isRecord(explicitVerify)) return;
    expect(explicitVerify["max-concurrent-gate-batteries"]).toBe(3);
    expect(explicit.value.origins["verify.max-concurrent-gate-batteries"]).toMatchObject({
      layer: "repository-committed",
    });

    const nonNumber = resolveConfig({
      sources: [
        fileFacts(
          "repository-committed",
          { verify: { "max-concurrent-gate-batteries": "two" } },
          11,
        ),
      ],
    });
    expect(nonNumber.ok).toBe(false);
    if (!nonNumber.ok) {
      expect(nonNumber.error.code).toBe("config.value.invalid");
      expect(nonNumber.error.layer).toBe("repository-committed");
      expect(nonNumber.error).not.toHaveProperty("key");
    }

    const productionVerify = PRODUCTION_DEFAULTS.verify;
    expect(isRecord(productionVerify)).toBe(true);
    if (isRecord(productionVerify)) {
      expect(productionVerify["max-concurrent-gate-batteries"]).toBe(2);
    }
    const verifyBranch = PRODUCTION_CATALOG.verify;
    expect(verifyBranch.type).toBe("object");
    if (verifyBranch.type === "object") {
      const field = verifyBranch.fields["max-concurrent-gate-batteries"];
      expect(field?.type).toBe("number");
    }
    const committed = readFileSync(join(ROOT, ".jaiship/config.yaml"), "utf8");
    expect(committed).not.toContain("max-concurrent-gate-batteries");
  }, 30_000);

  test("numeric 0, -1, 1.5 refuse config.value.invalid at the key before slot acquisition or aggregate start with no gate.outcome", async () => {
    for (const invalid of [0, -1, 1.5]) {
      await withHostRoot(async (hostRoot) => {
        const resolved = resolveConfig({
          sources: [
            fileFacts(
              "repository-committed",
              { verify: { "max-concurrent-gate-batteries": invalid } },
              12,
            ),
          ],
        });
        expect(resolved.ok, String(invalid)).toBe(true);
        if (!resolved.ok) return;
        const verifyNode = resolved.value.values.verify;
        if (!isRecord(verifyNode)) throw new Error("the verify node is not an object");
        const configuredLimit = verifyNode["max-concurrent-gate-batteries"];
        expect(configuredLimit, String(invalid)).toBe(invalid);
        if (typeof configuredLimit !== "number") throw new Error("resolved limit is not a number");
        const clock = createFakeClock();
        const waits: WaitLineRecord[] = [];
        const handle = startQualityRecorder({
          ref: "GH-301",
          hostRoot,
          pid: 2301,
          limit: configuredLimit,
          clock,
          waitLines: waits,
        });
        await flushMicrotasks();
        const result = await handle.result;
        expect(result.exitCode, String(invalid)).toBe(1);
        const error = errorOf(result);
        expect(error.code, String(invalid)).toBe("config.value.invalid");
        const detail = isRecord(result.envelope?.detail) ? result.envelope.detail : {};
        expect(detail.field, String(invalid)).toBe("verify.max-concurrent-gate-batteries");
        expect(handle.acquireCalls(), String(invalid)).toBe(0);
        expect(handle.aggregateCalls(), String(invalid)).toBe(0);
        expect(handle.requests, String(invalid)).toHaveLength(0);
        expect(waits, String(invalid)).toEqual([]);
      });
    }
  }, 30_000);

  test("a resolved limit of 1 is named with the holder ref in the waiting line", async () => {
    await withHostRoot(async (hostRoot) => {
      const resolved = resolveConfig({
        sources: [
          fileFacts("repository-committed", { verify: { "max-concurrent-gate-batteries": 1 } }, 13),
        ],
      });
      expect(resolved.ok).toBe(true);
      if (!resolved.ok) return;
      const verifyNode = resolved.value.values.verify;
      if (!isRecord(verifyNode)) throw new Error("the verify node is not an object");
      const limit = verifyNode["max-concurrent-gate-batteries"];
      expect(limit).toBe(1);
      if (typeof limit !== "number") throw new Error("resolved limit is not a number");

      const waits: WaitLineRecord[] = [];
      const clockHolder = createFakeClock();
      const clockWaiter = createFakeClock();
      const holder = startQualityRecorder({
        ref: "GH-311",
        hostRoot,
        pid: 2311,
        limit,
        clock: clockHolder,
        waitLines: waits,
      });
      await flushMicrotasks();
      expect(holder.aggregateCalls()).toBe(1);

      const waiter = startQualityRecorder({
        ref: "GH-312",
        hostRoot,
        pid: 2312,
        limit,
        clock: clockWaiter,
        waitLines: waits,
      });
      await flushMicrotasks();
      expect(waiter.aggregateCalls()).toBe(0);
      expect(waits).toHaveLength(1);
      expect(waits[0]?.line).toBe("waiting for a gate battery slot (limit 1; held by GH-311)");
      expect(waits[0]?.line).toContain("limit 1");
      expect(waits[0]?.line).toContain("GH-311");

      holder.resolveAggregate(passingRun());
      expect((await holder.result).exitCode).toBe(0);
      clockWaiter.wake();
      await flushMicrotasks();
      expect(waiter.aggregateCalls()).toBe(1);
      waiter.resolveAggregate(passingRun());
      expect((await waiter.result).exitCode).toBe(0);
    });
  }, 30_000);
});

describe("GH-582 AC-04 poll floor and waitSeconds", () => {
  const waitForOneSlot = async (
    extraAdvanceMs: number,
  ): Promise<{ readonly handle: RecorderHandle; readonly sleeps: readonly number[] }> => {
    let captured:
      | { readonly handle: RecorderHandle; readonly sleeps: readonly number[] }
      | undefined;
    await withHostRoot(async (hostRoot) => {
      const waits: WaitLineRecord[] = [];
      const holderClock = createFakeClock();
      const waiterClock = createFakeClock();
      const holder = startQualityRecorder({
        ref: "GH-401",
        hostRoot,
        pid: 2401,
        limit: 1,
        clock: holderClock,
        waitLines: waits,
      });
      await flushMicrotasks();
      const waiter = startQualityRecorder({
        ref: "GH-402",
        hostRoot,
        pid: 2402,
        limit: 1,
        clock: waiterClock,
        waitLines: waits,
      });
      await flushMicrotasks();
      expect(waiter.aggregateCalls()).toBe(0);
      for (const ms of waiterClock.sleeps) expect(ms).toBeGreaterThanOrEqual(POLL_FLOOR_MS);
      holder.resolveAggregate(passingRun());
      expect((await holder.result).exitCode).toBe(0);
      waiterClock.wake(extraAdvanceMs);
      await flushMicrotasks();
      expect(waiter.aggregateCalls()).toBe(1);
      waiter.resolveAggregate(passingRun());
      expect((await waiter.result).exitCode).toBe(0);
      captured = { handle: waiter, sleeps: [...waiterClock.sleeps] };
    });
    if (captured === undefined) throw new Error("the waiting recorder did not complete");
    return captured;
  };

  test("a 5000 ms wait records integer waitSeconds 5 and an immediate call records 0", async () => {
    const waited = await waitForOneSlot(0);
    const waitedHandle = waited.handle;
    expect(waitedHandle.requests).toHaveLength(1);
    const waitedPayload = payloadOf(waitedHandle.requests[0]);
    expect(waitedPayload.waitSeconds).toBe(5);
    expect(Number.isInteger(waitedPayload.waitSeconds)).toBe(true);
    expect(waited.sleeps.every((ms) => ms >= POLL_FLOOR_MS)).toBe(true);
    expect(payloadFieldViolations("gate.outcome", waitedPayload)).toEqual([]);
    for (const request of waitedHandle.requests) {
      expect(payloadFieldViolations("gate.outcome", request.payload)).toEqual([]);
    }

    await withHostRoot(async (hostRoot) => {
      const waits: WaitLineRecord[] = [];
      const clock = createFakeClock();
      const immediate = startQualityRecorder({
        ref: "GH-403",
        hostRoot,
        pid: 2403,
        limit: 2,
        clock,
        waitLines: waits,
      });
      await flushMicrotasks();
      immediate.resolveAggregate(passingRun());
      expect((await immediate.result).exitCode).toBe(0);
      expect(clock.sleeps).toHaveLength(0);
      expect(waits).toEqual([]);
      expect(immediate.requests).toHaveLength(1);
      const immediatePayload = payloadOf(immediate.requests[0]);
      expect(immediatePayload.waitSeconds).toBe(0);
      expect(payloadFieldViolations("gate.outcome", immediatePayload)).toEqual([]);
    });
  }, 30_000);

  test("a 5500 ms wait rounds waitSeconds to 6 and every sleep is at least 5000 ms", async () => {
    const waited = await waitForOneSlot(500);
    const waitedHandle = waited.handle;
    expect(waitedHandle.requests).toHaveLength(1);
    const payload = payloadOf(waitedHandle.requests[0]);
    expect(payload.waitSeconds).toBe(6);
    expect(Number.isInteger(payload.waitSeconds)).toBe(true);
    expect(waited.sleeps.every((ms) => ms >= POLL_FLOOR_MS)).toBe(true);
    expect(payloadFieldViolations("gate.outcome", payload)).toEqual([]);
    expect(waitedHandle.requests[0]?.kind).toBe("gate.outcome");
  }, 30_000);

  test("waitSeconds follows the five provenance keys and the lifecycle elapsed/step keys, and existing payloads validate", () => {
    const optional = [...CAPSULE_PAYLOAD_FIELDS["gate.outcome"].optional];
    expect(optional).toEqual([
      "tier",
      "productTreeHash",
      "baseTreeHash",
      "toolchainHash",
      "reusedFromSha",
      "elapsedMs",
      "steps",
      "waitSeconds",
    ]);
    expect(optional.indexOf("waitSeconds")).toBe(7);
    expect(
      payloadFieldViolations("gate.outcome", {
        gateSet: "delivery.quality-gates.v1:tests",
        headSha: "a".repeat(40),
        gates: [],
      }),
    ).toEqual([]);
    expect(
      payloadFieldViolations("gate.outcome", {
        gateSet: "delivery.quality-gates.v1:tests",
        headSha: "a".repeat(40),
        gates: [],
        tier: "full",
        productTreeHash: "b".repeat(64),
        baseTreeHash: "c".repeat(64),
        toolchainHash: "d".repeat(64),
        reusedFromSha: "e".repeat(40),
      }),
    ).toEqual([]);
  }, 30_000);
});

describe("GH-582 AC-08 reaping, live-holder safety, fail-closed refusal and finally release", () => {
  test("a stale dead-pid holder is reaped before the next holder is admitted", async () => {
    await withHostRoot(async (hostRoot) => {
      seedHolder(hostRoot, 1, {
        changeRef: "GH-STALE",
        pid: 4242,
        acquiredAt: "2026-12-20T00:00:00.000Z",
      });
      const waits: WaitLineRecord[] = [];
      const clock = createFakeClock();
      const handle = startQualityRecorder({
        ref: "GH-501",
        hostRoot,
        pid: 5001,
        limit: 2,
        clock,
        waitLines: waits,
        isAlive: (pid) => pid !== 4242,
      });
      await flushMicrotasks();
      expect(handle.aggregateCalls()).toBe(1);
      const holder = readHolder(slotPath(hostRoot, 1));
      expect(holder).toMatchObject({
        changeRef: "GH-501",
        pid: 5001,
      });
      expect(typeof holder.acquiredAt).toBe("string");
      expect(Number.isFinite(Date.parse(String(holder.acquiredAt)))).toBe(true);
      expect(existsSync(slotPath(hostRoot, 2))).toBe(false);
      handle.resolveAggregate(passingRun());
      expect((await handle.result).exitCode).toBe(0);
      expect(holderFiles(hostRoot)).toEqual([]);
    });
  }, 30_000);

  test("a live holder pid is never reaped and the waiting call waits behind it", async () => {
    await withHostRoot(async (hostRoot) => {
      seedHolder(hostRoot, 1, {
        changeRef: "GH-LIVE",
        pid: 7777,
        acquiredAt: "2026-12-20T00:00:00.000Z",
      });
      const waits: WaitLineRecord[] = [];
      const clock = createFakeClock();
      const handle = startQualityRecorder({
        ref: "GH-502",
        hostRoot,
        pid: 5002,
        limit: 1,
        clock,
        waitLines: waits,
        isAlive: (pid) => pid === 7777 || pid === 5002,
      });
      await flushMicrotasks();
      expect(handle.aggregateCalls()).toBe(0);
      expect(waits).toHaveLength(1);
      expect(waits[0]?.line).toBe("waiting for a gate battery slot (limit 1; held by GH-LIVE)");
      expect(readHolder(slotPath(hostRoot, 1))).toMatchObject({
        changeRef: "GH-LIVE",
        pid: 7777,
      });
      expect(existsSync(slotPath(hostRoot, 2))).toBe(false);

      rmSync(slotPath(hostRoot, 1), { force: true });
      clock.wake();
      await flushMicrotasks();
      expect(handle.aggregateCalls()).toBe(1);
      expect(readHolder(slotPath(hostRoot, 1))).toMatchObject({
        changeRef: "GH-502",
        pid: 5002,
      });
      handle.resolveAggregate(passingRun());
      expect((await handle.result).exitCode).toBe(0);
      expect(holderFiles(hostRoot)).toEqual([]);
    });
  }, 30_000);

  test("a slot-store read or write failure refuses verify.gates.unavailable before runAggregate with no gate.outcome", async () => {
    await withHostRoot(async (hostRoot) => {
      // A regular file where the slot directory belongs makes the real store fail closed.
      writeFileSync(slotDirectory(hostRoot), "not a directory\n");
      const waits: WaitLineRecord[] = [];
      const clock = createFakeClock();
      const handle = startQualityRecorder({
        ref: "GH-503",
        hostRoot,
        pid: 5003,
        limit: 2,
        clock,
        waitLines: waits,
      });
      await flushMicrotasks();
      const result = await handle.result;
      expect(result.exitCode).toBe(2);
      expect(errorOf(result).code).toBe("verify.gates.unavailable");
      expect(handle.acquireCalls()).toBe(1);
      expect(handle.aggregateCalls()).toBe(0);
      expect(handle.requests).toHaveLength(0);
      expect(waits).toEqual([]);
    });
  }, 30_000);

  test("release removes the claimed slot file in finally on fail, timeout, reject and throw", async () => {
    for (const scenario of ["fail", "timeout", "reject"] as const) {
      await withHostRoot(async (hostRoot) => {
        const waits: WaitLineRecord[] = [];
        const clock = createFakeClock();
        const handle = startQualityRecorder({
          ref: `GH-504-${scenario}`,
          hostRoot,
          pid: 5004,
          limit: 2,
          clock,
          waitLines: waits,
        });
        await flushMicrotasks();
        expect(handle.aggregateCalls(), scenario).toBe(1);
        expect(readHolder(slotPath(hostRoot, 1))).toMatchObject({
          changeRef: `GH-504-${scenario}`,
        });
        if (scenario === "fail") {
          handle.resolveAggregate({
            stdout: "",
            stderr: "aggregate failed",
            status: 1,
            timedOut: false,
          });
        } else if (scenario === "timeout") {
          handle.resolveAggregate({
            stdout: "",
            stderr: "",
            status: 0,
            timedOut: true,
          });
        } else {
          handle.rejectAggregate(new Error("aggregate rejected"));
        }
        const result = await handle.result;
        expect(result.exitCode, scenario).toBe(scenario === "reject" ? 2 : 1);
        expect(errorOf(result).code, scenario).toBe(
          scenario === "reject" ? "verify.gates.unavailable" : "verify.gates.failed",
        );
        expect(holderFiles(hostRoot), scenario).toEqual([]);
        expect(handle.releaseCalls(), scenario).toBeGreaterThanOrEqual(1);
      });
    }

    await withHostRoot(async (hostRoot) => {
      let slotExistedDuringAggregate = false;
      const handle = startQualityRecorder({
        ref: "GH-504-throw",
        hostRoot,
        pid: 5004,
        limit: 2,
        clock: createFakeClock(),
        waitLines: [],
        aggregate: () => {
          slotExistedDuringAggregate = existsSync(slotPath(hostRoot, 1));
          throw new Error("aggregate threw synchronously");
        },
      });
      await flushMicrotasks();
      const result = await handle.result;
      expect(slotExistedDuringAggregate).toBe(true);
      expect(result.exitCode).toBe(2);
      expect(errorOf(result).code).toBe("verify.gates.unavailable");
      expect(handle.releaseCalls()).toBeGreaterThanOrEqual(1);
      expect(holderFiles(hostRoot)).toEqual([]);
    });
  }, 30_000);
});

describe("GH-658 TC-02 real foreground waiting-caller loss and reconciliation", () => {
  const waitingChildScript = [
    'import { writeFileSync } from "node:fs";',
    'import { join } from "node:path";',
    'import { pathToFileURL } from "node:url";',
    'const root = process.env.GH658_ROOT ?? "";',
    'const hostRoot = process.env.GH658_HOST_ROOT ?? "";',
    'const stateDir = process.env.GH658_STATE_DIR ?? "";',
    'const ref = process.env.GH658_REF ?? "";',
    'const runId = process.env.GH658_RUN_ID ?? "";',
    'const readyFile = process.env.GH658_READY_FILE ?? "";',
    'const spawnFile = process.env.GH658_SPAWN_FILE ?? "";',
    "const moduleUrl = (relative) => pathToFileURL(join(root, relative)).href;",
    'const { createGateBatterySlotStore } = await import(moduleUrl("packages/adapters/src/file/gate-battery-slots.ts"));',
    'const { combinedRuntime, runVerify } = await import(moduleUrl("tests/fixtures/verify-gates/cases/harness.ts"));',
    "const pid = process.pid;",
    'const identity = { pid, startIdentity: "acceptance-" + String(pid) };',
    "const store = createGateBatterySlotStore({",
    "  hostRoot,",
    "  stateRoot: stateDir,",
    "  pid,",
    "  isAlive: () => true,",
    "  processPort: {",
    '    observeProcess: (observed) => observed === pid ? { kind: "alive", identity } : { kind: "gone" },',
    "  },",
    "});",
    "const base = combinedRuntime();",
    "const gates = base.gates;",
    "const runtime = {",
    "  ...base,",
    "  gates: {",
    "    ...gates,",
    "    qualityGates: {",
    '      readAggregateCommand: () => ({ ok: true, file: "bun", args: ["run", "check"], cwd: "." }),',
    "      runAggregate: async () => {",
    '        writeFileSync(spawnFile, "spawned\\n", "utf8");',
    '        return { stdout: "", stderr: "", status: 0, timedOut: false };',
    "      },",
    '      readLocalSuites: () => ["tests"],',
    '      readHeadSha: async () => "a".repeat(40),',
    "      maxConcurrentGateBatteries: 2,",
    "      gateBatterySlots: store,",
    "      gateBatteryRunLedger: store.runLedger,",
    "      newRunId: () => runId,",
    "      writeWaitLine: () => {",
    '        writeFileSync(readyFile, "waiting\\n", "utf8");',
    "      },",
    "      nowMs: () => Date.now(),",
    "      sleep: () => new Promise(() => {}),",
    "    },",
    "  },",
    "};",
    'await runVerify(runtime, ["gates", ref, "--quality-gates"]);',
  ].join("\n");

  test("terminating a waiting caller reconciles one non-green abandoned run with zero spawns, no slot and intact independent holders, then one subsequent invocation spawns once", async () => {
    await withHostRoot(async (hostRoot) => {
      const holderA = createGateBatterySlotStore({
        hostRoot,
        stateRoot: hostRoot,
        pid: 5001,
        isAlive: () => true,
      });
      const holderB = createGateBatterySlotStore({
        hostRoot,
        stateRoot: hostRoot,
        pid: 5002,
        isAlive: () => true,
      });
      const leaseA = holderA.acquire({ changeRef: "GH-HOLD-A", limit: 2 });
      if (!leaseA.ok) throw new Error("independent holder A failed to acquire");
      const leaseB = holderB.acquire({ changeRef: "GH-HOLD-B", limit: 2 });
      if (!leaseB.ok) throw new Error("independent holder B failed to acquire");
      const beforeA = readFileSync(slotPath(hostRoot, 1), "utf8");
      const beforeB = readFileSync(slotPath(hostRoot, 2), "utf8");

      const waitingRunId = "run-gh658-waiting-caller";
      const readyFile = join(hostRoot, "waiting-ready");
      const spawnFile = join(hostRoot, "waiting-spawned");
      const child = spawn(process.execPath, ["-e", waitingChildScript], {
        cwd: ROOT,
        env: {
          ...process.env,
          GH658_ROOT: ROOT,
          GH658_HOST_ROOT: hostRoot,
          GH658_STATE_DIR: hostRoot,
          GH658_REF: "GH-658-WAIT",
          GH658_RUN_ID: waitingRunId,
          GH658_READY_FILE: readyFile,
          GH658_SPAWN_FILE: spawnFile,
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      const childPid = child.pid;
      if (childPid === undefined) throw new Error("the foreground waiting caller did not spawn");
      let stderrText = "";
      child.stderr?.on("data", (chunk: Buffer | string) => {
        stderrText += chunk.toString();
      });
      const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
      try {
        const deadline = Date.now() + 15_000;
        while (!existsSync(readyFile)) {
          if (child.exitCode !== null) {
            throw new Error(`the waiting caller exited before waiting: ${stderrText}`);
          }
          if (Date.now() > deadline) {
            throw new Error(`timed out waiting for the foreground waiting caller: ${stderrText}`);
          }
          await Bun.sleep(5);
        }
        child.kill("SIGKILL");
        await exited;

        const reconciler = createGateBatterySlotStore({
          hostRoot,
          stateRoot: hostRoot,
          pid: 9000,
          isAlive: () => true,
          processPort: {
            observeProcess: (observed) => {
              if (observed !== childPid) return { kind: "gone" };
              try {
                process.kill(observed, 0);
                return {
                  kind: "alive",
                  identity: { pid: observed, startIdentity: `acceptance-${String(observed)}` },
                };
              } catch {
                return { kind: "gone" };
              }
            },
            terminateTree: () => ({ kind: "terminated" }),
          },
        });
        const reconciled = reconciler.reconcile();
        expect(reconciled.releasedSlots).toEqual([]);
        expect(reconciled.resolvedRuns.map((row) => row.runId)).toEqual([waitingRunId]);
        expect(reconciled.resolvedRuns[0]).toMatchObject({
          state: "terminal",
          terminalOutcome: "abandoned",
        });
        const ledgerRows = reconciler.runLedger.list();
        expect(ledgerRows).toHaveLength(1);
        expect(ledgerRows[0]).toMatchObject({
          runId: waitingRunId,
          changeRef: "GH-658-WAIT",
          state: "terminal",
          terminalOutcome: "abandoned",
        });
        expect(ledgerRows.some((row) => row.terminalOutcome === "pass")).toBe(false);
        expect(existsSync(spawnFile)).toBe(false);
        expect(holderFiles(hostRoot)).toEqual(["slot-01", "slot-02"]);
        expect(readFileSync(slotPath(hostRoot, 1), "utf8")).toBe(beforeA);
        expect(readFileSync(slotPath(hostRoot, 2), "utf8")).toBe(beforeB);
      } finally {
        if (child.exitCode === null) child.kill("SIGKILL");
        await exited;
      }

      holderA.release(leaseA);
      holderB.release(leaseB);
      expect(holderFiles(hostRoot)).toEqual([]);

      let subsequentSpawns = 0;
      const later = startQualityRecorder({
        ref: "GH-658-AFTER",
        hostRoot,
        pid: 2106,
        limit: 2,
        clock: createFakeClock(),
        waitLines: [],
        stateRoot: hostRoot,
        withRunLedger: true,
        newRunId: () => "run-gh658-after-reconcile",
        aggregate: async () => {
          subsequentSpawns += 1;
          return passingRun();
        },
      });
      const laterResult = await later.result;
      expect(laterResult.exitCode).toBe(0);
      expect(later.aggregateCalls()).toBe(1);
      expect(subsequentSpawns).toBe(1);
      expect(holderFiles(hostRoot)).toEqual([]);
      const finalLedger = createGateBatterySlotStore({
        hostRoot,
        stateRoot: hostRoot,
        pid: 9001,
        isAlive: () => true,
      });
      expect(finalLedger.runLedger.list()).toHaveLength(2);
      expect(finalLedger.runLedger.read(waitingRunId)).toMatchObject({
        state: "terminal",
        terminalOutcome: "abandoned",
      });
      expect(finalLedger.runLedger.read("run-gh658-after-reconcile")).toMatchObject({
        state: "terminal",
        terminalOutcome: "pass",
      });
    });
  }, 30_000);
});
