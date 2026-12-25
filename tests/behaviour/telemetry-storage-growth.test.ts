/**
 * TC-TELEMETRY-013 — telemetry storage grows linearly with captured steps,
 * retention follows the delivered state-layer convention, and no unbounded
 * derived projection is materialized. Measured, never assumed.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  createNodeResourceAccountingStore,
  resourceAccountingDirectory,
  resourceAccountingFilePath,
} from "../../packages/adapters/src/host/index";
import { RESOURCE_RECORD_MAX_BYTES } from "../../packages/core/src/contracts/index";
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
      import { createNodeResourceAccountingStore } from ${JSON.stringify(modulePath)};
      const store = createNodeResourceAccountingStore(${JSON.stringify(root)}, "GH-593");
      const worker = process.env.GH593_CONTENTION_WORKER ?? "0";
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
          console.error(result.code + ": " + result.detail);
          process.exit(2);
        }
      }
    `;
    const runChild = (worker: string) =>
      new Promise<{ readonly code: number | null; readonly stderr: string }>((resolve) => {
        const child = spawn(process.execPath, ["-e", script], {
          cwd: process.cwd(),
          env: { ...process.env, GH593_CONTENTION_WORKER: worker },
          stdio: ["ignore", "ignore", "pipe"],
        });
        let stderr = "";
        child.stderr.setEncoding("utf8");
        child.stderr.on("data", (chunk: string) => {
          stderr += chunk;
        });
        child.on("error", () => resolve({ code: null, stderr: "spawn failed" }));
        child.on("exit", (code) => resolve({ code, stderr }));
      });
    const results = await Promise.all([runChild("a"), runChild("b")]);
    for (const result of results) {
      expect(result.code, result.stderr).toBe(0);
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
});
