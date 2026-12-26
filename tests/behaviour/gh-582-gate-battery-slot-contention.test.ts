/**
 * GH-582 RFIND-14 / RFIND-15 — cross-process slot contention, stale and live
 * holder handling, and atomic holder publication over the real file adapter.
 */
import { describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { createGateBatterySlotStore } from "../../packages/adapters/src/file/gate-battery-slots";
import {
  GATE_BATTERY_RUNS_FILE_NAME,
  GATE_BATTERY_RUN_ROW_MAX_BYTES,
  GATE_BATTERY_RUN_SCHEMA_ID,
  type GateBatteryRunRecord,
} from "../../packages/core/src/contracts/index";

const ROOT = process.cwd();
const MODULE_PATH = join(ROOT, "packages/adapters/src/file/gate-battery-slots.ts");

const gh658CallerProcess = { pid: 7001, startIdentity: "start-caller-7001" } as const;
const gh658ChildProcess = { pid: 7101, startIdentity: "start-child-7101" } as const;
const gh658DescendantProcess = { pid: 7102, startIdentity: "start-desc-7102" } as const;

const tempHostRoot = (): string => {
  mkdirSync(join(ROOT, "tmp", "tmpdir"), { recursive: true });
  return mkdtempSync(join(ROOT, "tmp", "tmpdir", "gh-582-slot-contention-"));
};

const slotDirectoryOf = (hostRoot: string): string => join(hostRoot, "gate-battery-slots");

const slotFileOf = (hostRoot: string, ordinal: number): string =>
  join(slotDirectoryOf(hostRoot), `slot-${String(ordinal).padStart(2, "0")}`);

const holderText = (changeRef: string, pid: number): string =>
  JSON.stringify({ changeRef, pid, acquiredAt: "2026-12-20T00:00:00.000Z" });

const lastJsonLine = (stdout: string, stderr: string): Record<string, unknown> => {
  const lines = stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const last = lines[lines.length - 1];
  if (last === undefined) throw new Error(`worker printed no outcome: ${stderr}`);
  const parsed: unknown = JSON.parse(last);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`worker outcome is not an object: ${last}`);
  }
  return parsed as Record<string, unknown>;
};

const contentionWorkerSource = (): string =>
  [
    `import { createGateBatterySlotStore } from ${JSON.stringify(MODULE_PATH)};`,
    'import { closeSync, openSync, readFileSync, readdirSync, rmSync, writeSync } from "node:fs";',
    'import { join } from "node:path";',
    "const [hostRoot, ref, limitText, roundsText, holdMsText, activeDir, startAtText, deadPidText] =",
    "  process.argv.slice(2);",
    "const limit = Number(limitText);",
    "const deadPid = Number(deadPidText);",
    "const rounds = Number(roundsText);",
    "const holdMs = Number(holdMsText);",
    "const startAt = Number(startAtText);",
    "const isAlive = (pid) => {",
    "  if (pid === process.pid) return true;",
    "  try {",
    "    process.kill(pid, 0);",
    "    return true;",
    "  } catch (error) {",
    '    return Boolean(error && typeof error === "object" && error.code === "EPERM");',
    "  }",
    "};",
    "const store = createGateBatterySlotStore({ hostRoot, pid: process.pid, isAlive });",
    "const waitUntil = (at) => {",
    "  const delay = at - Date.now();",
    "  if (delay > 0) Bun.sleepSync(delay);",
    "};",
    "waitUntil(startAt);",
    "const slots = [];",
    "const conflicts = [];",
    "for (let round = 0; round < rounds; round += 1) {",
    "  let lease;",
    "  for (let attempt = 0; attempt < 10_000 && lease === undefined; attempt += 1) {",
    "    const result = store.acquire({ changeRef: ref, limit });",
    "    if (result.ok) lease = result;",
    '    else if (result.reason === "full") Bun.sleepSync(1);',
    "    else throw new Error(result.detail);",
    "  }",
    '  if (lease === undefined) throw new Error("timed out acquiring a slot");',
    "  slots.push(lease.slot);",
    "  const marker = join(activeDir, lease.slot);",
    "  let markerFd;",
    "  try {",
    "    markerFd = openSync(marker, 'wx', 0o600);",
    "  } catch (error) {",
    "    if (error && typeof error === 'object' && error.code === 'EEXIST') {",
    '      conflicts.push("duplicate:" + lease.slot);',
    "    } else {",
    "      throw error;",
    "    }",
    "  }",
    "  try {",
    "    const holder = JSON.parse(readFileSync(lease.path, 'utf8'));",
    "    if (holder.changeRef !== ref || holder.pid !== process.pid) {",
    '      conflicts.push("holder:" + lease.slot);',
    "    }",
    '    const visible = readdirSync(join(hostRoot, "gate-battery-slots")).filter((name) =>',
    "      /^slot-\\d+$/.test(name),",
    "    );",
    "    if (visible.length > limit) conflicts.push('limit:' + String(visible.length));",
    "    Bun.sleepSync(holdMs);",
    "  } finally {",
    "    if (markerFd !== undefined) {",
    "      closeSync(markerFd);",
    "      rmSync(marker, { force: true });",
    "    }",
    "  }",
    "  store.release(lease);",
    "  if (round + 1 >= rounds) continue;",
    "  for (let ordinal = 1; ordinal <= limit; ordinal += 1) {",
    "    const stalePath = join(",
    "      hostRoot,",
    '      "gate-battery-slots",',
    '      "slot-" + String(ordinal).padStart(2, "0"),',
    "    );",
    "    try {",
    "      const staleFd = openSync(stalePath, 'wx', 0o600);",
    "      try {",
    "        writeSync(",
    "          staleFd,",
    "          JSON.stringify({",
    '            changeRef: "GH-STALE-" + ref,',
    "            pid: deadPid,",
    '            acquiredAt: "2026-12-20T00:00:00.000Z",',
    "          }),",
    "        );",
    "      } finally {",
    "        closeSync(staleFd);",
    "      }",
    "      break;",
    "    } catch (error) {",
    "      if (!(error && typeof error === 'object' && error.code === 'EEXIST')) throw error;",
    "    }",
    "  }",
    "}",
    "console.log(JSON.stringify({ pid: process.pid, slots, conflicts }));",
  ].join("\n");

const probeWorkerSource = (): string =>
  [
    `import { createGateBatterySlotStore } from ${JSON.stringify(MODULE_PATH)};`,
    "const [hostRoot, ref, limitText] = process.argv.slice(2);",
    "const isAlive = (pid) => {",
    "  if (pid === process.pid) return true;",
    "  try {",
    "    process.kill(pid, 0);",
    "    return true;",
    "  } catch (error) {",
    '    return Boolean(error && typeof error === "object" && error.code === "EPERM");',
    "  }",
    "};",
    "const store = createGateBatterySlotStore({ hostRoot, pid: process.pid, isAlive });",
    "const result = store.acquire({ changeRef: ref, limit: Number(limitText) });",
    "console.log(JSON.stringify(result.ok ? { ok: true, slot: result.slot } : result));",
    "if (result.ok) store.release(result);",
  ].join("\n");

describe("GH-582 RFIND-14 cross-process slot contention", () => {
  test("three real concurrent recorders contending over stale dead-pid holders never share a slot or exceed limit 2", async () => {
    const hostRoot = tempHostRoot();
    try {
      const workerPath = join(hostRoot, "contention-worker.ts");
      const activeDir = join(hostRoot, "active");
      mkdirSync(activeDir, { recursive: true });
      writeFileSync(workerPath, contentionWorkerSource(), "utf8");
      const dead = Bun.spawn([process.execPath, "-e", ""], {
        cwd: ROOT,
        stdout: "ignore",
        stderr: "ignore",
      });
      const deadPid = dead.pid;
      await dead.exited;
      const startAt = Date.now() + 1500;
      const refs = ["GH-RACE-A", "GH-RACE-B", "GH-RACE-C"];
      const children = refs.map((ref) =>
        Bun.spawn(
          [
            process.execPath,
            workerPath,
            hostRoot,
            ref,
            "2",
            "15",
            "6",
            activeDir,
            String(startAt),
            String(deadPid),
          ],
          { cwd: ROOT, stdout: "pipe", stderr: "pipe" },
        ),
      );
      const outcomes = await Promise.all(
        children.map(async (child) => ({
          exitCode: await child.exited,
          stdout: await new Response(child.stdout).text(),
          stderr: await new Response(child.stderr).text(),
        })),
      );
      for (const outcome of outcomes) {
        if (outcome.exitCode !== 0) {
          throw new Error(
            `contention worker exited ${String(outcome.exitCode)}: ${outcome.stderr}`,
          );
        }
        const report = lastJsonLine(outcome.stdout, outcome.stderr);
        expect(report.conflicts).toEqual([]);
        const slots = report.slots;
        expect(Array.isArray(slots)).toBe(true);
        if (!Array.isArray(slots)) continue;
        expect(slots).toHaveLength(15);
        for (const slot of slots) expect(["slot-01", "slot-02"]).toContain(slot);
      }
      const slotsLeft = readdirSync(slotDirectoryOf(hostRoot)).filter((name) =>
        name.startsWith("slot-"),
      );
      expect(slotsLeft).toEqual([]);
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }
  }, 30_000);

  test("a dead-pid holder is reaped across processes while a live holder is never removed", async () => {
    const hostRoot = tempHostRoot();
    try {
      const slotDirectory = slotDirectoryOf(hostRoot);
      mkdirSync(slotDirectory, { recursive: true });
      const dead = Bun.spawn([process.execPath, "-e", ""], {
        cwd: ROOT,
        stdout: "ignore",
        stderr: "ignore",
      });
      const deadPid = dead.pid;
      await dead.exited;
      writeFileSync(slotFileOf(hostRoot, 1), holderText("GH-DEAD-HOLDER", deadPid), {
        mode: 0o600,
      });
      const liveHolder = holderText("GH-LIVE-HOLDER", process.pid);
      writeFileSync(slotFileOf(hostRoot, 2), liveHolder, { mode: 0o600 });

      const workerPath = join(hostRoot, "probe-worker.ts");
      writeFileSync(workerPath, probeWorkerSource(), "utf8");
      const worker = Bun.spawn([process.execPath, workerPath, hostRoot, "GH-RECOVER", "2"], {
        cwd: ROOT,
        stdout: "pipe",
        stderr: "pipe",
      });
      const exitCode = await worker.exited;
      const stdout = await new Response(worker.stdout).text();
      const stderr = await new Response(worker.stderr).text();
      if (exitCode !== 0) {
        throw new Error(`probe worker exited ${String(exitCode)}: ${stderr}`);
      }
      expect(lastJsonLine(stdout, stderr)).toMatchObject({ ok: true, slot: "slot-01" });
      expect(readFileSync(slotFileOf(hostRoot, 2), "utf8")).toBe(liveHolder);
      expect(readdirSync(slotDirectory)).toEqual(["slot-02"]);
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("GH-582 RFIND-15 holder publication and unparseable grace", () => {
  test("a fresh unparseable holder is preserved, an aged one is reaped, and a written holder stays visible", () => {
    const hostRoot = tempHostRoot();
    try {
      const slotDirectory = slotDirectoryOf(hostRoot);
      mkdirSync(slotDirectory, { recursive: true });
      const corrupt = slotFileOf(hostRoot, 1);
      writeFileSync(corrupt, "");
      const writer = createGateBatterySlotStore({
        hostRoot,
        pid: 8801,
        isAlive: () => true,
      });
      const fresh = writer.acquire({ changeRef: "GH-FRESH-HOLDER", limit: 2 });
      expect(fresh.ok).toBe(true);
      if (!fresh.ok) return;
      expect(fresh.slot).toBe("slot-02");
      expect(readFileSync(corrupt, "utf8")).toBe("");
      expect(JSON.parse(readFileSync(slotFileOf(hostRoot, 2), "utf8"))).toMatchObject({
        changeRef: "GH-FRESH-HOLDER",
        pid: 8801,
      });

      const contender = createGateBatterySlotStore({
        hostRoot,
        pid: 8802,
        isAlive: (pid) => pid === 8801 || pid === 8802,
      });
      const blocked = contender.acquire({ changeRef: "GH-WAITING", limit: 2 });
      expect(blocked.ok).toBe(false);
      if (!blocked.ok && blocked.reason === "full") {
        expect(blocked.heldBy).toEqual(["GH-FRESH-HOLDER"]);
      }

      writer.release(fresh);
      const aged = new Date(Date.now() - 120_000);
      utimesSync(corrupt, aged, aged);
      const recovered = writer.acquire({ changeRef: "GH-RECOVERED", limit: 1 });
      expect(recovered.ok).toBe(true);
      if (!recovered.ok) return;
      expect(recovered.slot).toBe("slot-01");
      expect(JSON.parse(readFileSync(corrupt, "utf8"))).toMatchObject({
        changeRef: "GH-RECOVERED",
        pid: 8801,
      });
      writer.release(recovered);
      expect(readdirSync(slotDirectory).filter((name) => name.startsWith("slot-"))).toEqual([]);
      expect(readdirSync(slotDirectory).filter((name) => !name.startsWith("slot-"))).toEqual([]);
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("GH-658 TC-03 process-tree, reused-PID, unknown-liveness ownership", () => {
  const gh658TempHostRoot = (): string =>
    mkdtempSync(join(ROOT, "tmp", "tmpdir", "gh-658-slot-ownership-"));

  const callerProcess = gh658CallerProcess;
  const childProcess = gh658ChildProcess;
  const descendantProcess = gh658DescendantProcess;
  const ownedTree = { child: childProcess, descendants: [descendantProcess] } as const;

  const runningRecord = (
    overrides: Partial<GateBatteryRunRecord> = {},
  ): GateBatteryRunRecord => ({
    schemaId: GATE_BATTERY_RUN_SCHEMA_ID,
    runId: "run-gh658-1",
    changeRef: "GH-658",
    state: "running",
    allocatedAtMs: 1_000,
    waitStartedAtMs: 1_000,
    acquiredAtMs: 1_500,
    startedAtMs: 1_600,
    slot: "slot-01",
    process: callerProcess,
    tree: ownedTree,
    ...overrides,
  });

  const seedOwnedHolder = (hostRoot: string, runId: string): string => {
    const directory = slotDirectoryOf(hostRoot);
    mkdirSync(directory, { recursive: true });
    const path = slotFileOf(hostRoot, 1);
    writeFileSync(
      path,
      JSON.stringify({
        changeRef: "GH-658",
        pid: callerProcess.pid,
        acquiredAt: "2026-12-20T00:00:00.000Z",
        runId,
        process: callerProcess,
        tree: ownedTree,
      }),
      { mode: 0o600 },
    );
    return path;
  };

  test("terminating a running caller terminates only the recorded tree and resolves once", () => {
    const hostRoot = gh658TempHostRoot();
    try {
      const terminatedTrees: unknown[] = [];
      const store = createGateBatterySlotStore({
        hostRoot,
        pid: 7999,
        isAlive: () => true,
        nowMs: () => 9_000,
        processPort: {
          observeProcess: () => ({ kind: "gone" }),
          terminateTree: (tree) => {
            terminatedTrees.push(tree);
            return { kind: "terminated" };
          },
        },
      });
      seedOwnedHolder(hostRoot, "run-gh658-1");
      store.runLedger.write(runningRecord());

      const result = store.reconcile({ nowMs: 9_000 });
      expect(result.releasedSlots).toEqual(["slot-01"]);
      expect(result.resolvedRuns).toHaveLength(1);
      expect(result.resolvedRuns[0]).toMatchObject({
        runId: "run-gh658-1",
        state: "terminal",
        terminalOutcome: "abandoned",
      });
      expect(terminatedTrees).toEqual([ownedTree]);
      expect(existsSync(slotFileOf(hostRoot, 1))).toBe(false);

      const second = store.reconcile();
      expect(second.releasedSlots).toEqual([]);
      expect(second.resolvedRuns).toEqual([]);
      expect(store.runLedger.list()).toHaveLength(1);
      expect(store.runLedger.read("run-gh658-1")).toMatchObject({
        state: "terminal",
        terminalOutcome: "abandoned",
      });
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }
  });

  test("a surviving descendant keeps the run's slot capacity reserved", () => {
    const hostRoot = gh658TempHostRoot();
    try {
      const survivor = { pid: 7103, startIdentity: "start-desc-7103" } as const;
      const store = createGateBatterySlotStore({
        hostRoot,
        pid: 7999,
        isAlive: () => true,
        processPort: {
          observeProcess: () => ({ kind: "gone" }),
          terminateTree: () => ({
            kind: "surviving",
            tree: { child: childProcess, descendants: [descendantProcess, survivor] },
          }),
        },
      });
      seedOwnedHolder(hostRoot, "run-gh658-1");
      store.runLedger.write(runningRecord());

      const result = store.reconcile();
      expect(result.releasedSlots).toEqual([]);
      expect(result.resolvedRuns).toEqual([]);
      expect(result.heldRuns).toHaveLength(1);
      expect(existsSync(slotFileOf(hostRoot, 1))).toBe(true);
      expect(store.runLedger.read("run-gh658-1")).toMatchObject({ state: "running" });
      expect(store.runLedger.read("run-gh658-1")?.tree?.descendants).toContainEqual(survivor);

      const contender = createGateBatterySlotStore({
        hostRoot,
        pid: 8888,
        isAlive: () => true,
      });
      const blocked = contender.acquire({ changeRef: "GH-OTHER", limit: 1 });
      expect(blocked.ok).toBe(false);
      if (!blocked.ok && blocked.reason === "full") {
        expect(blocked.heldBy).toEqual(["GH-658"]);
      }
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }
  });

  test("a reused PID with a different start identity is not ownership", () => {
    const hostRoot = gh658TempHostRoot();
    try {
      const store = createGateBatterySlotStore({
        hostRoot,
        pid: 7999,
        isAlive: () => true,
        processPort: {
          observeProcess: (pid) =>
            pid === callerProcess.pid
              ? {
                  kind: "alive",
                  identity: { pid, startIdentity: "start-reused-other-run" },
                }
              : { kind: "gone" },
          terminateTree: () => ({ kind: "terminated" }),
        },
      });
      seedOwnedHolder(hostRoot, "run-gh658-1");
      store.runLedger.write(runningRecord());

      const result = store.reconcile();
      expect(result.releasedSlots).toEqual(["slot-01"]);
      expect(result.resolvedRuns).toHaveLength(1);
      expect(existsSync(slotFileOf(hostRoot, 1))).toBe(false);
      expect(store.runLedger.read("run-gh658-1")).toMatchObject({
        state: "terminal",
        terminalOutcome: "abandoned",
      });
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }
  });

  test("unknown liveness or elapsed TTL alone never releases the slot", () => {
    const hostRoot = gh658TempHostRoot();
    try {
      const unknownOwner = createGateBatterySlotStore({
        hostRoot,
        pid: 7999,
        isAlive: () => true,
        nowMs: () => 9_999_999_999,
        processPort: {
          observeProcess: () => ({ kind: "unknown" }),
          terminateTree: () => ({ kind: "terminated" }),
        },
      });
      seedOwnedHolder(hostRoot, "run-gh658-1");
      unknownOwner.runLedger.write(
        runningRecord({ allocatedAtMs: 1, acquiredAtMs: 2, startedAtMs: 3 }),
      );
      const unknownResult = unknownOwner.reconcile({ nowMs: 9_999_999_999 });
      expect(unknownResult.releasedSlots).toEqual([]);
      expect(unknownResult.resolvedRuns).toEqual([]);
      expect(existsSync(slotFileOf(hostRoot, 1))).toBe(true);
      expect(unknownOwner.runLedger.read("run-gh658-1")).toMatchObject({ state: "running" });

      const unknownTree = createGateBatterySlotStore({
        hostRoot: slotDirectoryOf(hostRoot) + "-second",
        pid: 7999,
        isAlive: () => true,
        processPort: {
          observeProcess: () => ({ kind: "gone" }),
          observeTree: () => ({ kind: "unknown" }),
        },
      });
      rmSync(join(hostRoot, "gate-battery-runs.jsonl"), { force: true });
      unknownTree.runLedger.write(runningRecord({ runId: "run-gh658-2" }));
      const treeResult = unknownTree.reconcile();
      expect(treeResult.releasedSlots).toEqual([]);
      expect(treeResult.resolvedRuns).toEqual([]);
      expect(unknownTree.runLedger.read("run-gh658-2")).toMatchObject({ state: "running" });
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("GH-658 TC-05 legacy holders and bounded canary metadata", () => {
  const gh658TempHostRoot = (): string =>
    mkdtempSync(join(ROOT, "tmp", "tmpdir", "gh-658-canary-"));

  test("legacy holders read and reap exactly as today with no migration", () => {
    const hostRoot = gh658TempHostRoot();
    try {
      const directory = slotDirectoryOf(hostRoot);
      mkdirSync(directory, { recursive: true });
      const dead = slotFileOf(hostRoot, 1);
      const live = slotFileOf(hostRoot, 2);
      writeFileSync(dead, holderText("GH-DEAD-LEGACY", 4242), { mode: 0o600 });
      const liveText = holderText("GH-LIVE-LEGACY", 9902);
      writeFileSync(live, liveText, { mode: 0o600 });
      const store = createGateBatterySlotStore({
        hostRoot,
        pid: 7999,
        isAlive: (pid) => pid === 9902,
      });

      const result = store.reconcile();
      expect(result.releasedSlots).toEqual([]);
      expect(existsSync(dead)).toBe(false);
      expect(readFileSync(live, "utf8")).toBe(liveText);
      const full = store.acquire({ changeRef: "GH-OTHER", limit: 2 });
      expect(full.ok).toBe(true);
      if (full.ok) {
        expect(full.slot).toBe("slot-01");
        expect(JSON.parse(readFileSync(slotFileOf(hostRoot, 1), "utf8"))).toMatchObject({
          changeRef: "GH-OTHER",
          pid: 7999,
        });
        store.release(full);
      }
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }
  });

  test("ledger and holder metadata are bounded, mode 0600 and free of output, secrets or host paths", () => {
    const hostRoot = gh658TempHostRoot();
    try {
      const store = createGateBatterySlotStore({
        hostRoot,
        pid: 7001,
        isAlive: () => true,
        processPort: {
          observeProcess: (pid) => ({
            kind: "alive",
            identity: { pid, startIdentity: "start-caller-7001" },
          }),
        },
      });
      store.runLedger.write({
        schemaId: GATE_BATTERY_RUN_SCHEMA_ID,
        runId: "run-gh658-canary",
        changeRef: "GH-658",
        state: "waiting",
        allocatedAtMs: 1_000,
        waitStartedAtMs: 1_000,
      });
      const lease = store.acquire({ changeRef: "GH-658", limit: 2, runId: "run-gh658-canary" });
      expect(lease.ok).toBe(true);
      if (!lease.ok) return;
      store.updateOwnership({
        runId: "run-gh658-canary",
        tree: { child: gh658ChildProcess, descendants: [gh658DescendantProcess] },
      });

      const ledgerPath = join(hostRoot, GATE_BATTERY_RUNS_FILE_NAME);
      const ledgerText = readFileSync(ledgerPath, "utf8");
      const ledgerLines = ledgerText.trimEnd().split("\n");
      expect(ledgerLines).toHaveLength(1);
      expect(Buffer.byteLength(ledgerLines[0] ?? "", "utf8")).toBeLessThanOrEqual(
        GATE_BATTERY_RUN_ROW_MAX_BYTES,
      );
      expect(statSync(ledgerPath).mode & 0o777).toBe(0o600);
      for (const forbidden of [hostRoot, "stdout", "stderr", "secret", "TOKEN"]) {
        expect(ledgerText).not.toContain(forbidden);
      }

      const holderPath = slotFileOf(hostRoot, 1);
      const holderTextValue = readFileSync(holderPath, "utf8");
      expect(Buffer.byteLength(holderTextValue, "utf8")).toBeLessThanOrEqual(
        GATE_BATTERY_RUN_ROW_MAX_BYTES,
      );
      expect(statSync(holderPath).mode & 0o777).toBe(0o600);
      for (const forbidden of [hostRoot, "stdout", "stderr", "secret", "TOKEN"]) {
        expect(holderTextValue).not.toContain(forbidden);
      }
      expect(JSON.parse(holderTextValue)).toMatchObject({
        changeRef: "GH-658",
        runId: "run-gh658-canary",
        process: gh658CallerProcess,
        tree: { child: gh658ChildProcess, descendants: [gh658DescendantProcess] },
      });

      const contender = createGateBatterySlotStore({
        hostRoot,
        pid: 7002,
        isAlive: () => true,
      });
      const blocked = contender.acquire({ changeRef: "GH-OTHER", limit: 1 });
      expect(blocked.ok).toBe(false);
      if (!blocked.ok && blocked.reason === "full") {
        expect(blocked.heldBy).toEqual(["GH-658"]);
      }
      store.release(lease);
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }
  }, 30_000);
});
