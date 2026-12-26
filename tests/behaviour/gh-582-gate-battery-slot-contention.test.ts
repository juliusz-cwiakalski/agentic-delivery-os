/**
 * GH-582 RFIND-14 / RFIND-15 — cross-process slot contention, stale and live
 * holder handling, and atomic holder publication over the real file adapter.
 */
import { describe, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { createGateBatterySlotStore } from "../../packages/adapters/src/file/gate-battery-slots";

const ROOT = process.cwd();
const MODULE_PATH = join(ROOT, "packages/adapters/src/file/gate-battery-slots.ts");
const CONFIG_SOURCE_PATH = join(ROOT, "packages/adapters/src/file/config-source.ts");
const CONFIG_INDEX_PATH = join(ROOT, "packages/core/src/config/index.ts");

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

const overlayContentionWorkerSource = (): string =>
  [
    `import { acquireFileConfig, nodeFileSystemFacts, runtimePlatform } from ${JSON.stringify(CONFIG_SOURCE_PATH)};`,
    `import { resolveConfig } from ${JSON.stringify(CONFIG_INDEX_PATH)};`,
    `import { createGateBatterySlotStore } from ${JSON.stringify(MODULE_PATH)};`,
    'import { closeSync, openSync, readFileSync, readdirSync, rmSync } from "node:fs";',
    'import { join } from "node:path";',
    "const [worktreePath, configurationDirectoryName, hostRoot, ref, activeDir, startAtText, holdMsText] =",
    "  process.argv.slice(2);",
    "const startAt = Number(startAtText);",
    "const holdMs = Number(holdMsText);",
    "const acquiredConfig = acquireFileConfig({",
    "  platform: runtimePlatform(),",
    '  homeDirectory: "/nonexistent-gh660-home",',
    "  environment: {},",
    "  gitRoot: worktreePath,",
    "  enableSystemConfig: false,",
    "  enableUserConfig: false,",
    "  enableProjectLocalConfig: true,",
    "  configurationDirectoryName,",
    "  fs: nodeFileSystemFacts(),",
    "});",
    'if (!acquiredConfig.ok) throw new Error("config acquisition failed");',
    "const resolved = resolveConfig({ sources: acquiredConfig.sources });",
    'if (!resolved.ok) throw new Error("config resolution failed");',
    "const verify = resolved.value.values.verify;",
    "const resolvedCap = verify && typeof verify === 'object' && !Array.isArray(verify)",
    "  ? verify['max-concurrent-gate-batteries']",
    "  : undefined;",
    "const limit = typeof resolvedCap === 'number' ? resolvedCap : -1;",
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
    "const delay = startAt - Date.now();",
    "if (delay > 0) Bun.sleepSync(delay);",
    "let lease;",
    "for (let attempt = 0; attempt < 15000 && lease === undefined; attempt += 1) {",
    "  const result = store.acquire({ changeRef: ref, limit });",
    "  if (result.ok) lease = result;",
    '  else if (result.reason === "full") Bun.sleepSync(2);',
    "  else throw new Error(result.detail);",
    "}",
    'if (lease === undefined) throw new Error("timed out acquiring a slot");',
    "const acquiredAt = Date.now();",
    "const marker = join(activeDir, lease.slot);",
    "let markerFd;",
    "const conflicts = [];",
    "try {",
    "  markerFd = openSync(marker, 'wx', 0o600);",
    "} catch (error) {",
    "  if (error && typeof error === 'object' && error.code === 'EEXIST') {",
    '    conflicts.push("duplicate:" + lease.slot);',
    "  } else {",
    "    throw error;",
    "  }",
    "}",
    "try {",
    "  const holder = JSON.parse(readFileSync(lease.path, 'utf8'));",
    "  if (holder.changeRef !== ref || holder.pid !== process.pid) {",
    '    conflicts.push("holder:" + lease.slot);',
    "  }",
    "  const visible = readdirSync(join(hostRoot, 'gate-battery-slots')).filter((name) =>",
    "    /^slot-\\d+$/.test(name),",
    "  );",
    '  if (visible.length > limit) conflicts.push("limit:" + String(visible.length));',
    "  Bun.sleepSync(holdMs);",
    "} finally {",
    "  if (markerFd !== undefined) {",
    "    closeSync(markerFd);",
    "    rmSync(marker, { force: true });",
    "  }",
    "}",
    "const releasedAt = Date.now();",
    "store.release(lease);",
    "console.log(",
    "  JSON.stringify({",
    "    pid: process.pid,",
    "    resolvedCap,",
    "    conflicts,",
    "    intervals: [{ acquiredAt, releasedAt, path: lease.path }],",
    "    slotDirectory: join(hostRoot, 'gate-battery-slots'),",
    "  }),",
    ");",
  ].join("\n");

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

describe("GH-660 TC-13 two worktree overlays resolve cap one and contend on the shared host slot root", () => {
  test("two real worker processes read cap one from their worktree overlays and never overlap at cap one", async () => {
    const root = tempHostRoot();
    try {
      const hostRoot = join(root, "host");
      const configurationDirectoryName = ".delivery-os";
      const worktreeA = join(root, "worktrees", "a");
      const worktreeB = join(root, "worktrees", "b");
      const activeDir = join(root, "active");
      mkdirSync(join(hostRoot, "gate-battery-slots"), { recursive: true });
      mkdirSync(activeDir, { recursive: true });
      for (const worktree of [worktreeA, worktreeB]) {
        const configDir = join(worktree, configurationDirectoryName);
        mkdirSync(configDir, { recursive: true });
        writeFileSync(
          join(configDir, "config.local.yaml"),
          "verify:\n  max-concurrent-gate-batteries: 1\n",
        );
      }
      const workerPath = join(root, "overlay-contention-worker.ts");
      writeFileSync(workerPath, overlayContentionWorkerSource(), "utf8");
      const startAt = Date.now() + 500;
      const spawnWorker = (worktree: string, ref: string) =>
        Bun.spawn(
          [
            process.execPath,
            workerPath,
            worktree,
            configurationDirectoryName,
            hostRoot,
            ref,
            activeDir,
            String(startAt),
            "250",
          ],
          { cwd: ROOT, stdout: "pipe", stderr: "pipe" },
        );
      const children = [spawnWorker(worktreeA, "GH-660-A"), spawnWorker(worktreeB, "GH-660-B")];
      const outcomes = await Promise.all(
        children.map(async (child) => ({
          exitCode: await child.exited,
          stdout: await new Response(child.stdout).text(),
          stderr: await new Response(child.stderr).text(),
        })),
      );
      const reports = outcomes.map((outcome) => {
        if (outcome.exitCode !== 0) {
          throw new Error(
            `overlay contention worker exited ${String(outcome.exitCode)}: ${outcome.stderr}`,
          );
        }
        return lastJsonLine(outcome.stdout, outcome.stderr);
      });
      const slotDirectory = join(hostRoot, "gate-battery-slots");
      for (const report of reports) {
        expect(report.resolvedCap).toBe(1);
        expect(report.conflicts).toEqual([]);
        expect(report.slotDirectory).toBe(slotDirectory);
        const intervals = Array.isArray(report.intervals) ? report.intervals : [];
        expect(intervals).toHaveLength(1);
      }
      const firstReport = reports[0];
      const secondReport = reports[1];
      const firstIntervals =
        firstReport !== undefined && Array.isArray(firstReport.intervals)
          ? firstReport.intervals
          : [];
      const secondIntervals =
        secondReport !== undefined && Array.isArray(secondReport.intervals)
          ? secondReport.intervals
          : [];
      const firstInterval = firstIntervals[0];
      const secondInterval = secondIntervals[0];
      if (
        typeof firstInterval !== "object" ||
        firstInterval === null ||
        typeof secondInterval !== "object" ||
        secondInterval === null
      ) {
        throw new Error("worker report intervals are malformed");
      }
      const firstStart = Number((firstInterval as Record<string, unknown>).acquiredAt);
      const firstEnd = Number((firstInterval as Record<string, unknown>).releasedAt);
      const secondStart = Number((secondInterval as Record<string, unknown>).acquiredAt);
      const secondEnd = Number((secondInterval as Record<string, unknown>).releasedAt);
      expect(Number.isFinite(firstStart)).toBe(true);
      expect(Number.isFinite(secondStart)).toBe(true);
      expect(firstEnd <= secondStart || secondEnd <= firstStart).toBe(true);
      expect(readdirSync(activeDir)).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);
});
