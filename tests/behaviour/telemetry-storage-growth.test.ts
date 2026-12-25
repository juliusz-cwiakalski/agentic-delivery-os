/**
 * TC-TELEMETRY-013 — telemetry storage grows linearly with captured steps,
 * retention follows the delivered state-layer convention, and no unbounded
 * derived projection is materialized. Measured, never assumed.
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import {
  createNodeResourceAccountingStore,
  resourceAccountingDirectory,
  resourceAccountingFilePath,
} from "../../packages/adapters/src/host/index";
import {
  RESOURCE_DEFAULTS,
  RESOURCE_RECORD_MAX_BYTES,
} from "../../packages/core/src/contracts/index";
import {
  buildResourceSampleRecord,
  buildResourceSpanRecord,
} from "../../packages/core/src/domain/resources";
import { readTelemetrySteps } from "../../packages/core/src/state/index";
import {
  ledgerPath,
  makeIdentity,
  makeTempRoot,
  openStore,
  removeRoot,
} from "../fixtures/state/harness";
import { makeStepRecord, SESSION_A, seedSteps, TELEMETRY_REF, tokens } from "../fixtures/telemetry";

const roots: string[] = [];
const RESOURCE_DEFAULT_MAX_BYTES = RESOURCE_DEFAULTS.maxBytes;

afterEach(() => {
  for (const root of roots.splice(0)) removeRoot(root);
});

const storeWith = (label: string, count: number) => {
  const root = makeTempRoot(`gh291-growth-${label}`);
  roots.push(root);
  const identity = makeIdentity(root);
  const { store } = openStore(identity);
  seedSteps(
    store,
    Array.from({ length: count }, (_, index) =>
      makeStepRecord({
        sessionId: SESSION_A,
        tokens: tokens({ input: index + 1, output: 2 }),
        calls: 1,
        cost: 0.001,
        finishedAt: new Date(Date.UTC(2026, 10, 12, 8, 0, index % 60)).toISOString(),
      }),
    ),
  );
  return { root, identity, store };
};

const ledgerBytes = (identity: ReturnType<typeof makeIdentity>): number =>
  statSync(ledgerPath(identity)).size;

describe("TC-TELEMETRY-013 linear growth and no unbounded projections", () => {
  test("stored bytes grow linearly between the measured sizes", () => {
    const small = storeWith("small", 200);
    const large = storeWith("large", 500);
    const smallBytes = ledgerBytes(small.identity);
    const largeBytes = ledgerBytes(large.identity);
    expect(smallBytes).toBeGreaterThan(0);
    expect(largeBytes).toBeGreaterThan(smallBytes);
    const smallPerRecord = smallBytes / 200;
    const largePerRecord = largeBytes / 500;
    // Per-record bytes stay within a declared slack band: no superlinear growth.
    expect(largePerRecord).toBeLessThanOrEqual(smallPerRecord * 1.25);
    expect(largePerRecord).toBeGreaterThanOrEqual(smallPerRecord * 0.75);
  }, 30_000);

  test("no derived projection artifact is materialized beside the state files", () => {
    const { root } = storeWith("artifacts", 50);
    const names = readdirSync(root).sort();
    const unexpected = names.filter(
      (name) => !name.startsWith("ledger.") && !name.startsWith("header."),
    );
    expect(unexpected).toEqual([]);
  }, 30_000);

  test("retention follows the delivered convention: every captured step stays readable", () => {
    const { store } = storeWith("retention", 120);
    const read = readTelemetrySteps(store, TELEMETRY_REF);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.value.records).toHaveLength(120);
    expect(read.value.records.every((record) => record.workItemRef === TELEMETRY_REF)).toBe(true);
  }, 30_000);

  test("the under-size control is not truncated (non-vacuity)", () => {
    const { store } = storeWith("control", 1);
    const read = readTelemetrySteps(store, TELEMETRY_REF);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.value.records).toHaveLength(1);
    expect(read.value.records[0]?.tokens.input).toBe(1);
  }, 30_000);
});

describe("GH-593 TC-09 host-local resource accounting sink", () => {
  const tempRoot = (label: string): string => {
    mkdirSync(join(process.cwd(), "tmp/tmpdir"), { recursive: true });
    const root = mkdtempSync(join(process.cwd(), `tmp/tmpdir/gh593-sink-${label}-`));
    roots.push(root);
    return root;
  };

  const span = (spanId: string, startedAtMs: number, overrides: Record<string, unknown> = {}) =>
    buildResourceSpanRecord({
      spanId,
      kind: "worker",
      changeRef: "GH-593",
      startedAtMs,
      ...overrides,
    });

  test("the sink is host-local with 0700/0600 modes, a 4096 record cap and typed readback", () => {
    const root = tempRoot("modes");
    const store = createNodeResourceAccountingStore(root, "GH-593", { nowMs: () => 1_000_000 });
    expect(store.path).toBe(resourceAccountingFilePath(root, "GH-593"));
    expect(store.path).toBe(
      join(root, "resource-accounting", "GH-593", "resource-accounting.jsonl"),
    );
    expect(resourceAccountingDirectory(root, "GH-593")).toBe(
      join(root, "resource-accounting", "GH-593"),
    );
    expect(store.path).not.toContain("doc/changes");
    expect(store.path).not.toContain(".ai/state");

    const first = store.append(span("span-001", 1000, { endedAtMs: 1100, status: "closed" }));
    expect(first.ok).toBe(true);
    expect(statSync(resourceAccountingDirectory(root, "GH-593")).mode & 0o777).toBe(0o700);
    expect(statSync(store.path).mode & 0o777).toBe(0o600);

    const sample = buildResourceSampleRecord({
      intervalStartMs: 1000,
      intervalEndMs: 2000,
      cpuTimeDeltaMs: 3,
      memoryUsedBytes: 64,
    });
    expect(store.append(sample).ok).toBe(true);

    const oversized = store.append(
      span("span-002", 1000, {
        endedAtMs: 1100,
        status: "closed",
        role: "x".repeat(RESOURCE_RECORD_MAX_BYTES),
      }),
    );
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) expect(oversized.code).toBe("resource.record.invalid");

    const read = store.read();
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.records).toHaveLength(2);
    expect(read.records[0]?.schemaVersion).toBe("delivery.resource.span.v1");
    expect(read.records[1]?.schemaVersion).toBe("delivery.resource.sample.v1");
    expect(read.damagedLines).toBe(0);
  }, 30_000);

  test("missing, damaged and partially malformed sinks are classified and tolerated", () => {
    const missingRoot = tempRoot("missing");
    const missingStore = createNodeResourceAccountingStore(missingRoot, "GH-593");
    const missing = missingStore.read();
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.reason).toBe("resource.sink-missing");

    const damagedRoot = tempRoot("damaged");
    const damagedStore = createNodeResourceAccountingStore(damagedRoot, "GH-593");
    mkdirSync(resourceAccountingDirectory(damagedRoot, "GH-593"), {
      recursive: true,
      mode: 0o700,
    });
    writeFileSync(damagedStore.path, "not-json\nstill not json\n", { encoding: "utf8" });
    const damaged = damagedStore.read();
    expect(damaged.ok).toBe(false);
    if (!damaged.ok) {
      expect(damaged.reason).toBe("resource.sink-damaged");
      expect(damaged.damagedLines).toBe(2);
    }

    const partialRoot = tempRoot("partial");
    const partialStore = createNodeResourceAccountingStore(partialRoot, "GH-593");
    mkdirSync(resourceAccountingDirectory(partialRoot, "GH-593"), {
      recursive: true,
      mode: 0o700,
    });
    const validA = JSON.stringify(span("span-001", 1000, { endedAtMs: 1100, status: "closed" }));
    const validB = JSON.stringify(span("span-002", 2000, { endedAtMs: 2100, status: "closed" }));
    writeFileSync(partialStore.path, `${validA}\nbroken-line\n${validB}\n`, { encoding: "utf8" });
    const partial = partialStore.read();
    expect(partial.ok).toBe(true);
    if (!partial.ok) return;
    expect(partial.records).toHaveLength(2);
    expect(partial.damagedLines).toBe(1);
  }, 30_000);

  test("retentionDays expires old records and maxBytes retires the oldest with counted truncation", () => {
    const retentionRoot = tempRoot("retention");
    let now = 1_000_000_000;
    const retentionStore = createNodeResourceAccountingStore(retentionRoot, "GH-593", {
      retentionDays: 1,
      nowMs: () => now,
    });
    expect(
      retentionStore.append(
        span("span-old", now - 1000, { endedAtMs: now - 900, status: "closed" }),
      ).ok,
    ).toBe(true);
    now += 2 * 86_400_000;
    const afterRetention = retentionStore.append(
      span("span-new", now - 1000, { endedAtMs: now - 900, status: "closed" }),
    );
    expect(afterRetention.ok).toBe(true);
    if (afterRetention.ok) {
      expect(afterRetention.retired).toBe(1);
      expect(afterRetention.truncated).toBe(true);
    }
    const afterRead = retentionStore.read();
    if (!afterRead.ok) throw new Error("retention read failed");
    expect(afterRead.records.map((record) => ("spanId" in record ? record.spanId : ""))).toEqual([
      "span-new",
    ]);
    expect(readFileSync(retentionStore.path, "utf8")).not.toContain("span-old");

    const probeRoot = tempRoot("budget-probe");
    const probeStore = createNodeResourceAccountingStore(probeRoot, "GH-593", {
      nowMs: () => 5_000_000,
    });
    expect(
      probeStore.append(span("span-001", 4_999_000, { endedAtMs: 4_999_100, status: "closed" })).ok,
    ).toBe(true);
    const singleSize = statSync(probeStore.path).size;
    const budgetRoot = tempRoot("budget");
    const budgetStore = createNodeResourceAccountingStore(budgetRoot, "GH-593", {
      maxBytes: singleSize * 2,
      nowMs: () => 5_000_000,
    });
    expect(
      budgetStore.append(span("span-001", 4_999_000, { endedAtMs: 4_999_100, status: "closed" }))
        .ok,
    ).toBe(true);
    expect(
      budgetStore.append(span("span-002", 4_999_000, { endedAtMs: 4_999_100, status: "closed" }))
        .ok,
    ).toBe(true);
    const third = budgetStore.append(
      span("span-003", 4_999_000, { endedAtMs: 4_999_100, status: "closed" }),
    );
    expect(third.ok).toBe(true);
    if (third.ok) {
      expect(third.retired).toBe(1);
      expect(third.truncated).toBe(true);
    }
    const budgetRead = budgetStore.read();
    if (!budgetRead.ok) throw new Error("budget read failed");
    expect(budgetRead.records.map((record) => ("spanId" in record ? record.spanId : ""))).toEqual([
      "span-002",
      "span-003",
    ]);
  }, 30_000);

  test("rejected writes are counted, casts stay out of parsing, and concurrent appends serialize without loss", async () => {
    const root = tempRoot("contention");
    const store = createNodeResourceAccountingStore(root, "GH-593", { nowMs: () => 1_000_000 });
    const invalid = store.append({ schemaVersion: "delivery.resource.span.v1", spanId: 7 });
    expect(invalid.ok).toBe(false);
    expect(store.stats().rejectedWrites).toBe(1);
    expect(store.stats().lostWrites).toBe(0);
    const missingStore = createNodeResourceAccountingStore(join(root, "missing"), "GH-593");
    expect(missingStore.append(span("span-missing", 1000, { endedAtMs: 1001 })).ok).toBe(false);
    expect(missingStore.stats().rejectedWrites).toBe(1);
    expect(missingStore.stats().lostWrites).toBe(0);

    const modulePath = join(
      process.cwd(),
      "packages/adapters/src/host/resource-accounting-store.ts",
    );
    const script = `
      import { parentPort, workerData } from "node:worker_threads";
      try {
        const { createNodeResourceAccountingStore } = await import(workerData.modulePath);
        const store = createNodeResourceAccountingStore(workerData.root, "GH-593");
        const worker = workerData.worker;
        const base = Date.now() - 1000;
        for (let index = 0; index < 15; index += 1) {
          const result = store.append({
            schemaVersion: "delivery.resource.span.v1",
            spanId: "span-" + worker + "-" + index,
            kind: "worker",
            changeRef: "GH-593",
            startedAtMs: base + index,
            endedAtMs: base + 1 + index,
            status: "closed",
          });
          if (!result.ok) {
            throw new Error(result.code + ": " + result.detail);
          }
        }
        parentPort.postMessage({ ok: true, detail: "" });
      } catch (error) {
        parentPort.postMessage({
          ok: false,
          detail: error instanceof Error ? error.message : String(error),
        });
      }
    `;
    const runWorker = (worker: string) =>
      new Promise<{ readonly code: number | null; readonly detail: string }>((resolve) => {
        let settled = false;
        let outcome: { readonly ok: boolean; readonly detail: string } | undefined;
        const finish = (code: number | null, detail: string): void => {
          if (settled) return;
          settled = true;
          resolve({ code, detail });
        };
        const child = new Worker(script, {
          eval: true,
          workerData: { modulePath, root, worker },
        });
        child.on("message", (message: unknown) => {
          if (typeof message === "object" && message !== null && "ok" in message) {
            const detail =
              "detail" in message && typeof message.detail === "string" ? message.detail : "";
            outcome = { ok: message.ok === true, detail };
          }
        });
        child.on("error", (error) =>
          finish(null, error instanceof Error ? error.message : String(error)),
        );
        child.on("exit", (code) => {
          if (outcome === undefined) {
            finish(code, "worker produced no result");
            return;
          }
          finish(outcome.ok ? 0 : 2, outcome.detail);
        });
      });
    const results = await Promise.all([runWorker("a"), runWorker("b")]);
    for (const result of results) {
      expect(result.code, result.detail).toBe(0);
    }
    const read = store.read();
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const ids = read.records
      .map((record) => ("spanId" in record ? record.spanId : ""))
      .filter((id) => id.startsWith("span-"));
    expect(ids).toHaveLength(30);
    expect(new Set(ids).size).toBe(30);
    expect(read.damagedLines).toBe(0);
    expect(store.stats().rejectedWrites).toBe(1);
    expect(store.stats().lostWrites).toBe(0);
    const storeSource = readFileSync(
      join(process.cwd(), "packages/adapters/src/host/resource-accounting-store.ts"),
      "utf8",
    );
    expect(storeSource).not.toMatch(/\bas\s+string\b/u);
    expect(storeSource).not.toContain("as ResourceSpanKind");
    expect(storeSource).not.toContain("as ResourceSpanStatus");
  }, 30_000);

  test("at the real default maxBytes bound, batched retirement keeps appends amortized and persists retirement counters", () => {
    const root = tempRoot("at-bound-default");
    const store = createNodeResourceAccountingStore(root, "GH-593", { nowMs: () => 5_000_000 });
    const maxBytes = RESOURCE_DEFAULT_MAX_BYTES;
    const fillNow = 4_998_000;
    const fillRecord = buildResourceSampleRecord({
      intervalStartMs: fillNow - 1000,
      intervalEndMs: fillNow - 500,
      cpuTimeDeltaMs: 0,
      memoryUsedBytes: 1,
    });
    const fillLine = `${JSON.stringify(fillRecord)}\n`;
    const fillBytes = Buffer.byteLength(fillLine, "utf8");
    const fillCount = Math.floor(maxBytes / fillBytes);
    mkdirSync(resourceAccountingDirectory(root, "GH-593"), { recursive: true, mode: 0o700 });
    writeFileSync(store.path, fillLine.repeat(fillCount), { encoding: "utf8", mode: 0o600 });
    const filledSize = statSync(store.path).size;
    expect(filledSize).toBeLessThanOrEqual(maxBytes);
    expect(maxBytes - filledSize).toBeLessThan(fillBytes);

    const firstStart = performance.now();
    const first = store.append(
      buildResourceSampleRecord({
        intervalStartMs: 4_999_000,
        intervalEndMs: 4_999_100,
        cpuTimeDeltaMs: 1,
        memoryUsedBytes: 2,
      }),
    );
    const firstMs = performance.now() - firstStart;
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.retired).toBeGreaterThan(0);
      expect(first.truncated).toBe(true);
    }
    expect(firstMs).toBeLessThan(5_000);
    const sizeAfterCompaction = statSync(store.path).size;
    expect(sizeAfterCompaction).toBeLessThanOrEqual(maxBytes);
    const inodeAfterCompaction = statSync(store.path).ino;

    const appendTimes: number[] = [];
    for (let index = 0; index < 8; index += 1) {
      const started = performance.now();
      const outcome = store.append(
        buildResourceSampleRecord({
          intervalStartMs: 4_999_200 + index * 10,
          intervalEndMs: 4_999_250 + index * 10,
          cpuTimeDeltaMs: 1,
          memoryUsedBytes: 2,
        }),
      );
      appendTimes.push(performance.now() - started);
      expect(outcome.ok).toBe(true);
      if (outcome.ok) {
        expect(outcome.retired).toBe(0);
        expect(outcome.truncated).toBe(false);
      }
    }
    // Append-only path after the batched compaction: same inode, file grows in place.
    expect(statSync(store.path).ino).toBe(inodeAfterCompaction);
    expect(statSync(store.path).size).toBeGreaterThan(sizeAfterCompaction);
    const ordered = [...appendTimes].sort((left, right) => left - right);
    const median = ordered[Math.floor(ordered.length / 2)] ?? 0;
    expect(median).toBeLessThan(25);

    const read = store.read();
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.accounting.retired).toBeGreaterThan(0);
    expect(read.accounting.truncatedWrites).toBeGreaterThan(0);
    const fresh = createNodeResourceAccountingStore(root, "GH-593", { nowMs: () => 5_000_000 });
    expect(fresh.stats().retired).toBe(read.accounting.retired);
    expect(fresh.stats().truncatedWrites).toBe(read.accounting.truncatedWrites);
  }, 60_000);

  test("a fresh foreign lock refuses early non-gating and a stale lock is reclaimed, with rejected counts persisted", () => {
    const root = tempRoot("lock-bounds");
    const store = createNodeResourceAccountingStore(root, "GH-593", { nowMs: () => 5_000_000 });
    mkdirSync(resourceAccountingDirectory(root, "GH-593"), { recursive: true, mode: 0o700 });
    const lockPath = `${store.path}.lock`;
    writeFileSync(lockPath, "999999\n", { encoding: "utf8", mode: 0o600 });
    const started = performance.now();
    const refused = store.append(
      span("span-locked", 4_999_000, { endedAtMs: 4_999_100, status: "closed" }),
    );
    const elapsed = performance.now() - started;
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.code).toBe("state.write.failed");
    expect(elapsed).toBeLessThan(1_500);
    expect(store.stats().rejectedWrites).toBe(1);
    const readAfterRefusal = store.read();
    expect(readAfterRefusal.accounting.rejectedWrites).toBe(1);
    const fresh = createNodeResourceAccountingStore(root, "GH-593", { nowMs: () => 5_000_000 });
    expect(fresh.stats().rejectedWrites).toBe(1);
    expect(fresh.stats().lostWrites).toBe(0);

    const stale = new Date(Date.now() - 5_000);
    utimesSync(lockPath, stale, stale);
    const accepted = store.append(
      span("span-reclaimed", 4_999_000, { endedAtMs: 4_999_100, status: "closed" }),
    );
    expect(accepted.ok).toBe(true);
    expect(store.stats().rejectedWrites).toBe(1);
    expect(store.stats().lostWrites).toBe(0);
  }, 30_000);

  test("rejected, lost and retired counters persist in sink accounting across instances", () => {
    const root = tempRoot("accounting-persist");
    const probe = createNodeResourceAccountingStore(root, "GH-593", { nowMs: () => 5_000_000 });
    expect(
      probe.append(span("span-probe", 4_999_000, { endedAtMs: 4_999_100, status: "closed" })).ok,
    ).toBe(true);
    const singleSize = statSync(probe.path).size;
    const root2 = tempRoot("accounting-persist-budget");
    const store = createNodeResourceAccountingStore(root2, "GH-593", {
      maxBytes: singleSize * 2,
      nowMs: () => 5_000_000,
    });
    const invalid = store.append({ schemaVersion: "delivery.resource.span.v1", spanId: 7 });
    expect(invalid.ok).toBe(false);
    expect(store.append(span("span-1", 4_999_000, { endedAtMs: 4_999_100 })).ok).toBe(true);
    expect(store.append(span("span-2", 4_999_000, { endedAtMs: 4_999_100 })).ok).toBe(true);
    const third = store.append(span("span-3", 4_999_000, { endedAtMs: 4_999_100 }));
    expect(third.ok).toBe(true);
    if (third.ok) expect(third.retired).toBe(1);
    const read = store.read();
    expect(read.accounting).toMatchObject({
      rejectedWrites: 1,
      lostWrites: 0,
      retired: 1,
      truncatedWrites: 1,
    });
    const fresh = createNodeResourceAccountingStore(root2, "GH-593", {
      maxBytes: singleSize * 2,
      nowMs: () => 5_000_000,
    });
    expect(fresh.stats()).toMatchObject({
      rejectedWrites: 1,
      lostWrites: 0,
      retired: 1,
      truncatedWrites: 1,
    });
  }, 30_000);
});
