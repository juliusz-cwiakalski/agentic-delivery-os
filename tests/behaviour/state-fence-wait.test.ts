/**
 * AC-06 (GH-486) — the default fence wait absorbs contention to a bound, and
 * `--wait-ms <n>` / `--no-wait` change that bound at the entrypoint.
 *
 * The acceptance contract: with an injected sleeper, the default wait retries
 * with jitter up to the bound and returns `state.lock.busy` only after it, with
 * the attempts and the bound in the envelope; `--wait-ms <n>` sets the bound and
 * `--no-wait` makes exactly one attempt. The injected sleeper records rather
 * than sleeps, so the store-level bound is proven without wall-clock cost; the
 * entrypoint overrides are proven through the production composition.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runEntrypoint } from "../../packages/cli/src/entrypoint";
import { createProductionComposer } from "../../packages/cli/src/production";
import type { StateRuntimeEdge } from "../../packages/core/src/state/index";
import { createNodeStateEdge, createSingleStateStore } from "../../packages/core/src/state/index";
import { makeIdentity, makeTempRoot, openStore, removeRoot } from "../fixtures/state/harness";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

setDefaultTimeout(120_000);

/** The first finite number stored under a key matching `pattern`, at any depth. */
const numericField = (value: unknown, pattern: RegExp, depth = 0): number | undefined => {
  if (depth > 4 || value === null || typeof value !== "object") return undefined;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = numericField(item, pattern, depth + 1);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (pattern.test(key) && typeof item === "number" && Number.isFinite(item)) return item;
    const nested = numericField(item, pattern, depth + 1);
    if (nested !== undefined) return nested;
  }
  return undefined;
};

/** The production edge with a recording (never blocking) sleeper. */
const recordingEdge = (sleeps: number[]): StateRuntimeEdge =>
  Object.assign({}, createNodeStateEdge(), {
    sleep: (milliseconds: number) => {
      sleeps.push(milliseconds);
    },
  }) as StateRuntimeEdge;

describe("AC-06 the default wait retries with jitter to the bound and refuses only then", () => {
  test("a held fence is retried through the injected sleeper and the refusal reports attempts and bound", () => {
    const root = makeTempRoot("fence-wait-default");
    try {
      const identity = makeIdentity(root);
      const holder = openStore(identity).store;
      const held = holder.acquireFence("holder");
      expect(held.ok).toBe(true);
      if (!held.ok) return;

      const sleeps: number[] = [];
      // Three independent waits: the union proves the delay is jittered, not a
      // constant, without depending on a single short attempt sequence.
      for (let round = 0; round < 3; round += 1) {
        const store = createSingleStateStore(identity, {
          driver: "jsonl",
          edge: recordingEdge(sleeps),
        });
        const refused = store.acquireFence(`late-writer-${round}`);
        expect(refused.ok).toBe(false);
        if (refused.ok) return;
        expect(refused.error.kind).toBe("state");
        expect(refused.error.code).toBe("state.lock.busy");
        expect(refused.error.consequence).toBe("not_landed");
        // The attempted count and the bound are in the refusal envelope.
        const attempts = numericField(refused.error, /attempt/i);
        const bound = numericField(refused.error, /bound|wait|deadline/i);
        expect({ attempts: typeof attempts, bound: typeof bound }).toEqual({
          attempts: "number",
          bound: "number",
        });
        expect(attempts ?? 0).toBeGreaterThan(1);
        expect(bound ?? 0).toBeGreaterThan(0);
      }

      // Retried more than once, with a small positive jittered delay each time.
      expect(sleeps.length).toBeGreaterThanOrEqual(2);
      expect(sleeps.every((milliseconds) => milliseconds >= 0 && milliseconds <= 5000)).toBe(true);
      expect(sleeps.some((milliseconds) => milliseconds > 0)).toBe(true);
      expect(new Set(sleeps.map((milliseconds) => Math.round(milliseconds))).size).toBeGreaterThan(
        1,
      );

      holder.releaseFence(held.value.handle);
      const sleepsBefore = sleeps.length;
      const afterRelease = createSingleStateStore(identity, {
        driver: "jsonl",
        edge: recordingEdge(sleeps),
      });
      const acquired = afterRelease.acquireFence("after-release");
      expect(acquired.ok).toBe(true);
      if (acquired.ok) afterRelease.releaseFence(acquired.value.handle);
      expect(sleeps.length).toBe(sleepsBefore);
    } finally {
      removeRoot(root);
    }
  });
});

// ---------------------------------------------------------------------------
// The two entrypoint overrides through the production composition.
// ---------------------------------------------------------------------------

const actionArgv = (window: string): string[] => [
  "retro",
  "action",
  "file",
  "--owner",
  "agent-role:reviewer",
  "--owner-kind",
  "agent-role",
  "--verb",
  "add",
  "--outcome",
  "fence-wait-fixture",
  "--tracker",
  "GH-486",
  "--due",
  "2026-11-30T00:00:00Z",
  "--artifact",
  "artifact:tests/behaviour/state-fence-wait.test.ts",
  "--outcome-evidence",
  "metric:fence-wait-fixture",
  "--outcome-window",
  "2026-12-01T00:00:00Z..2026-12-15T00:00:00Z",
  "--rollback",
  "revert the acceptance fixture store",
  "--window",
  window,
  "--json",
];

type CliRun = { readonly exitCode: number; readonly stdout: string; readonly stderr: string };

const invoke = async (root: string, argv: readonly string[]): Promise<CliRun> => {
  const composer = createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment: { HOME: root, PATH: "/usr/bin" },
    cwd: root,
    homeDirectory: root,
    workingName: SYNTHETIC_BRAND.binaryName,
  });
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runEntrypoint(argv, {
    streams: { stdout, stderr },
    environment: { HOME: root },
    configuredWorkingName: SYNTHETIC_BRAND.binaryName,
    composeProgram: composer,
    clock: { now: () => 1 },
    newRunId: () => "run-fence-wait-fixture",
  });
  return { exitCode, stdout: stdout.value, stderr: stderr.value };
};

/** Discover the ledger the composition wrote and hold its fence. */
const holdTheStoreFence = async (root: string): Promise<string> => {
  const seeded = await invoke(root, actionArgv("window-seed"));
  expect({ exitCode: seeded.exitCode, stdout: seeded.stdout }).toMatchObject({ exitCode: 0 });

  const found: string[] = [];
  const walk = (directory: string): void => {
    for (const name of readdirSync(directory)) {
      const path = join(directory, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.startsWith("ledger.") && name.endsWith(".jsonl")) found.push(path);
    }
  };
  walk(root);
  if (found.length !== 1) throw new Error(`expected one ledger, got ${found.length}`);
  const ledger = found[0] as string;
  const name = ledger.slice(ledger.lastIndexOf("/") + 1);
  const workspace = decodeURIComponent(name.slice("ledger.".length, name.length - ".jsonl".length));
  const directory = ledger.slice(0, ledger.lastIndexOf("/"));
  writeFileSync(
    `${directory}/fence.${encodeURIComponent(workspace)}.lock`,
    `${JSON.stringify({ namespace: workspace, token: "holder", acquiredAtMs: Date.now() })}\n`,
    { mode: 0o600 },
  );
  return ledger;
};

const errorEnvelope = (run: CliRun): Record<string, unknown> | undefined => {
  try {
    return (JSON.parse(run.stdout) as { readonly error?: Record<string, unknown> }).error;
  } catch {
    return undefined;
  }
};

describe("AC-06 --wait-ms and --no-wait change the fence bound at the entrypoint", () => {
  test("--no-wait makes exactly one attempt and refuses state.lock.busy immediately", async () => {
    const root = makeTempRoot("fence-wait-no-wait");
    try {
      const ledger = await holdTheStoreFence(root);
      const before = readFileSync(ledger);
      const startedAt = Date.now();

      const run = await invoke(root, [...actionArgv("window-no-wait"), "--no-wait"]);
      const elapsed = Date.now() - startedAt;

      const error = errorEnvelope(run);
      expect({ exitCode: run.exitCode, code: error?.code }).toMatchObject({
        exitCode: 2,
        code: "state.lock.busy",
      });
      // One attempt: no retry, and attempts carries 1.
      expect(numericField(error, /attempt/i) ?? 0).toBe(1);
      expect(elapsed).toBeLessThan(5000);
      expect(readFileSync(ledger).equals(before)).toBe(true);
    } finally {
      removeRoot(root);
    }
  });

  test("--wait-ms 400 sets the bound to 400 ms and refuses only after waiting it", async () => {
    const root = makeTempRoot("fence-wait-ms");
    try {
      const ledger = await holdTheStoreFence(root);
      const before = readFileSync(ledger);
      const startedAt = Date.now();

      const run = await invoke(root, [...actionArgv("window-wait-ms"), "--wait-ms", "400"]);
      const elapsed = Date.now() - startedAt;

      const error = errorEnvelope(run);
      expect({ exitCode: run.exitCode, code: error?.code }).toMatchObject({
        exitCode: 2,
        code: "state.lock.busy",
      });
      expect(numericField(error, /bound|wait|deadline/i) ?? 0).toBe(400);
      // Every wait override reports both facts in the CLI envelope: `--wait-ms`
      // carries the store's achieved attempt count as well as the bound.
      expect(numericField(error, /attempt/i) ?? 0).toBeGreaterThan(0);
      // The real wait is bounded by the injected 400 ms, so it cannot answer
      // before it and cannot hang.
      expect(elapsed).toBeGreaterThanOrEqual(350);
      expect(elapsed).toBeLessThan(10_000);
      expect(readFileSync(ledger).equals(before)).toBe(true);
    } finally {
      removeRoot(root);
    }
  });
});
