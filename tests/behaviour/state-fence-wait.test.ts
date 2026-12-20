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
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { resolveFenceWait, runEntrypoint } from "../../packages/cli/src/entrypoint";
import { createProductionComposer } from "../../packages/cli/src/production";
import { STEP_DONE_FENCE_WAIT_MS } from "../../packages/core/src/contracts/step";
import {
  createNodeStateEdge,
  createSingleStateStore,
  STATE_DEFAULT_FENCE_WAIT_MS,
  STATE_FENCE_WAIT_CAP_MS,
  type StateRuntimeEdge,
} from "../../packages/core/src/state/index";
import { productionStateRoot } from "../fixtures/daemon/mount-harness";
import { createRepository, git } from "../fixtures/projects/temp-repos";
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
  }, 30_000);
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
  }, 30_000);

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
  }, 30_000);
});

// ---------------------------------------------------------------------------
// GH-518 AC-03 (security/data) — the offline fence wait is a bounded, jittered,
// configurable wait: the bound resolves from the flag, then
// JAISHIP_STATE_FENCE_WAIT_MS, then the 8,000 ms default, clamped to 30,000 ms;
// pacing doubles from 25 ms to a 500 ms per-delay cap and every delay is
// clipped to the remaining bound; the refusal reports the elapsed wait and the
// effective bound.
// ---------------------------------------------------------------------------

const CAP_MS = 30_000;
const DEFAULT_MS = 8_000;
const PER_DELAY_CAP_MS = 500;
const JITTER_MS = 10;

/** The declared operator knob, derived through the branding seam. */
const FENCE_WAIT_ENV = `${SYNTHETIC_BRAND.environmentPrefix}STATE_FENCE_WAIT_MS`;

const withEnvironment = (root: string, extra: Readonly<Record<string, string>>) => ({
  ...extra,
  HOME: root,
  PATH: "/usr/bin",
});

/** Invoke the shipped entrypoint with one extra environment value. */
const invokeWith = async (
  root: string,
  argv: readonly string[],
  environment: Readonly<Record<string, string>>,
): Promise<CliRun> => {
  const composer = createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment: withEnvironment(root, environment),
    cwd: root,
    homeDirectory: root,
    workingName: SYNTHETIC_BRAND.binaryName,
  });
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runEntrypoint(argv, {
    streams: { stdout, stderr },
    environment,
    configuredWorkingName: SYNTHETIC_BRAND.binaryName,
    composeProgram: composer,
    clock: { now: () => 1 },
    newRunId: () => "run-fence-wait-gh518",
  });
  return { exitCode, stdout: stdout.value, stderr: stderr.value };
};

describe("GH-518 AC-03 the bound resolves by precedence and is clamped to the cap", () => {
  test("the flag wins, the environment value is second, the 8,000 ms default last", () => {
    const noEnv: Record<string, string | undefined> = {};
    expect(resolveFenceWait(undefined, noEnv, SYNTHETIC_BRAND)).toBe(DEFAULT_MS);
    expect(resolveFenceWait(undefined, { [FENCE_WAIT_ENV]: "12000" }, SYNTHETIC_BRAND)).toBe(
      12_000,
    );
    expect(resolveFenceWait(400, { [FENCE_WAIT_ENV]: "12000" }, SYNTHETIC_BRAND)).toBe(400);
    // The `--no-wait` zero is one attempt, never the default or the environment.
    expect(resolveFenceWait(0, { [FENCE_WAIT_ENV]: "12000" }, SYNTHETIC_BRAND)).toBe(0);
    // A malformed or negative environment value falls through to the default.
    expect(resolveFenceWait(undefined, { [FENCE_WAIT_ENV]: "soon" }, SYNTHETIC_BRAND)).toBe(
      DEFAULT_MS,
    );
    expect(resolveFenceWait(undefined, { [FENCE_WAIT_ENV]: "-5" }, SYNTHETIC_BRAND)).toBe(
      DEFAULT_MS,
    );
  }, 30_000);

  test("a bound above the cap is clamped and the effective bound is what the refusal reports", async () => {
    // The resolution clamps before the store sees the bound.
    expect(resolveFenceWait(60_000, {}, SYNTHETIC_BRAND)).toBe(CAP_MS);
    expect(resolveFenceWait(undefined, { [FENCE_WAIT_ENV]: "600000" }, SYNTHETIC_BRAND)).toBe(
      CAP_MS,
    );

    // End to end: the environment value is what the composition applies.
    const root = makeTempRoot("gh518-fence-env-bound");
    try {
      await holdTheStoreFence(root);
      const startedAt = Date.now();
      const run = await invokeWith(root, actionArgv("window-gh518-env"), {
        [FENCE_WAIT_ENV]: "400",
      });
      const elapsed = Date.now() - startedAt;

      const error = errorEnvelope(run);
      expect({ exitCode: run.exitCode, code: error?.code }).toMatchObject({
        exitCode: 2,
        code: "state.lock.busy",
      });
      // The environment value bounded the wait: 400 ms, not the 8,000 ms default.
      expect(numericField(error, /bound|wait|deadline/i) ?? 0).toBe(400);
      // The elapsed wait is reported and never overshoots the bound by more than
      // one final attempt.
      const elapsedReported = numericField(error, /elapsed/i) ?? -1;
      expect(elapsedReported).toBeGreaterThanOrEqual(0);
      expect(elapsedReported).toBeLessThanOrEqual(400 + 60);
      expect(elapsed).toBeLessThan(5_000);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);

  test("with no flag and no environment value the 8,000 ms default applies", async () => {
    const root = makeTempRoot("gh518-fence-default-bound");
    try {
      await holdTheStoreFence(root);
      const startedAt = Date.now();
      const run = await invokeWith(root, actionArgv("window-gh518-default"), {});
      const elapsed = Date.now() - startedAt;

      const error = errorEnvelope(run);
      expect({ exitCode: run.exitCode, code: error?.code }).toMatchObject({
        exitCode: 2,
        code: "state.lock.busy",
      });
      expect(numericField(error, /bound|wait|deadline/i) ?? 0).toBe(DEFAULT_MS);
      const elapsedReported = numericField(error, /elapsed/i) ?? -1;
      expect(elapsedReported).toBeGreaterThan(DEFAULT_MS - 1_000);
      expect(elapsedReported).toBeLessThanOrEqual(DEFAULT_MS + 60);
      expect(elapsed).toBeGreaterThanOrEqual(DEFAULT_MS - 1_000);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("GH-518 AC-03 the pacing is bounded, jittered and clipped to the bound", () => {
  /** A static clock whose sleeper advances it, so the bound is reached deterministically. */
  const simulatedEdge = (
    clock: { value: number },
    sleeps: number[],
    onSleep?: (ordinal: number) => void,
  ): StateRuntimeEdge => {
    const base = createNodeStateEdge();
    return Object.assign({}, base, {
      now: () => clock.value,
      sleep: (milliseconds: number) => {
        sleeps.push(milliseconds);
        clock.value += milliseconds;
        onSleep?.(sleeps.length);
      },
    }) as StateRuntimeEdge;
  };

  test("a transient holder inside the bound is absorbed and the pacing doubles to the cap", () => {
    const root = makeTempRoot("gh518-fence-pacing");
    try {
      const identity = makeIdentity(root);
      const holder = openStore(identity).store;
      const held = holder.acquireFence("holder");
      expect(held.ok).toBe(true);
      if (!held.ok) return;
      const clock = { value: 1_000 };
      const sleeps: number[] = [];
      // The holder releases after the second delay: the third acquire attempt lands.
      const edge = simulatedEdge(clock, sleeps, (ordinal) => {
        if (ordinal === 2) holder.releaseFence(held.value.handle);
      });
      const store = createSingleStateStore(identity, { driver: "jsonl", edge, fenceWaitMs: 8_000 });

      const acquired = store.acquireFence("late-writer");
      expect(acquired.ok).toBe(true);
      if (acquired.ok) store.releaseFence(acquired.value.handle);

      // The first delays double from 25 ms; each stays under the 500 ms cap plus
      // the declared 0-10 ms jitter, and none is zero once the fence is held.
      expect(sleeps.length).toBe(2);
      const first = sleeps[0] ?? 0;
      const second = sleeps[1] ?? 0;
      expect(first).toBeGreaterThanOrEqual(25);
      expect(first).toBeLessThanOrEqual(25 + JITTER_MS);
      expect(second).toBeGreaterThanOrEqual(50);
      expect(second).toBeLessThanOrEqual(50 + JITTER_MS);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("every delay is clipped to the remaining bound and the refusal reports the elapsed wait", () => {
    const root = makeTempRoot("gh518-fence-clipping");
    try {
      const identity = makeIdentity(root);
      const holder = openStore(identity).store;
      const held = holder.acquireFence("holder");
      expect(held.ok).toBe(true);
      if (!held.ok) return;
      const clock = { value: 1_000 };
      const sleeps: number[] = [];
      const store = createSingleStateStore(identity, {
        driver: "jsonl",
        edge: simulatedEdge(clock, sleeps),
        fenceWaitMs: 1_200,
      });

      const refused = store.acquireFence("late-writer");
      expect(refused.ok).toBe(false);
      if (refused.ok) return;
      expect(refused.error.code).toBe("state.lock.busy");
      // The pacing reaches the 500 ms per-delay cap and never exceeds it.
      expect(Math.max(...sleeps)).toBeLessThanOrEqual(PER_DELAY_CAP_MS + JITTER_MS);
      expect(sleeps.some((delay) => delay > 200)).toBe(true);
      // The slept total never overshoots the resolved bound.
      const sleptTotal = sleeps.reduce((total, delay) => total + delay, 0);
      expect(sleptTotal).toBeLessThanOrEqual(1_200);
      expect(refused.error.location.bound).toBe(1_200);
      const elapsedReported = refused.error.location.elapsedMs ?? -1;
      expect(elapsedReported).toBeGreaterThanOrEqual(0);
      expect(elapsedReported).toBeLessThanOrEqual(1_200);
      holder.releaseFence(held.value.handle);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("two concurrent CLI writers on one store root land without state.lock.busy", async () => {
    const root = makeTempRoot("gh518-fence-two-lanes");
    try {
      await holdTheStoreFence(root);
      // The first seeding left a live fence; release it by running one command
      // that recovers nothing and takes no fence (state verify).
      const verify = await invokeWith(root, ["state", "verify", "--json"], {});
      expect(verify.exitCode).toBe(0);
      // Seed the fence holder as stale so the two contenders recover it once.
      const fence = findFenceFile(root);
      expect(fence).toBeDefined();
      if (fence === undefined) return;
      writeFileSync(
        fence,
        `${JSON.stringify({ namespace: "default", token: "stale", acquiredAtMs: 1 })}\n`,
        { mode: 0o600 },
      );

      const [first, second] = await Promise.all([
        invokeWith(root, actionArgv("window-gh518-concurrent-a"), {}),
        invokeWith(root, actionArgv("window-gh518-concurrent-b"), {}),
      ]);
      for (const run of [first, second]) {
        expect({ exitCode: run.exitCode }).toEqual({ exitCode: 0 });
        expect(run.stdout + run.stderr).not.toContain("state.lock.busy");
      }
      const settled = await invokeWith(root, ["state", "verify", "--json"], {});
      expect(settled.exitCode).toBe(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30_000);
});

/** The one fence file the composing store created under a temp root. */
const findFenceFile = (root: string): string | undefined => {
  const found: string[] = [];
  const walk = (directory: string): void => {
    for (const name of readdirSync(directory)) {
      const path = join(directory, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.startsWith("fence.") && name.endsWith(".lock")) found.push(path);
    }
  };
  walk(root);
  return found[0];
};

// ---------------------------------------------------------------------------
// GH-616 AC-03 / AC-04 — step done default 2,500 ms, explicit or environment
// lift up to 30,000 ms, and refusal locations/envelopes/printed detail naming
// the effective bound and maxWaitMs 30,000.
// ---------------------------------------------------------------------------

describe("GH-616 TC-03 resolveFenceWait invocation default table", () => {
  test("step done default 2500, other command default 8000, flag over environment, cap 30000, zero and invalid fallback", () => {
    expect(STEP_DONE_FENCE_WAIT_MS).toBe(2500);
    expect(STATE_DEFAULT_FENCE_WAIT_MS).toBe(8000);
    expect(STATE_FENCE_WAIT_CAP_MS).toBe(30000);
    const stepDone = (
      explicit: number | undefined,
      environment: Readonly<Record<string, string | undefined>> = {},
    ): number => resolveFenceWait(explicit, environment, SYNTHETIC_BRAND, STEP_DONE_FENCE_WAIT_MS);

    expect(stepDone(undefined)).toBe(2500);
    expect(resolveFenceWait(undefined, {}, SYNTHETIC_BRAND)).toBe(8000);
    expect(stepDone(undefined, { [FENCE_WAIT_ENV]: "5000" })).toBe(5000);
    expect(stepDone(5000, { [FENCE_WAIT_ENV]: "9000" })).toBe(5000);
    expect(stepDone(60_000)).toBe(30_000);
    expect(stepDone(undefined, { [FENCE_WAIT_ENV]: "600000" })).toBe(30_000);
    expect(stepDone(0, { [FENCE_WAIT_ENV]: "5000" })).toBe(0);
    expect(stepDone(undefined, { [FENCE_WAIT_ENV]: "soon" })).toBe(2500);
    expect(stepDone(undefined, { [FENCE_WAIT_ENV]: "-5" })).toBe(2500);
  }, 30_000);
});

const GH616_REF = "GH-916";
const GH616_STEP = "PH-01-S01";
const GH616_FOLDER = `doc/changes/2026-12/2026-12-19--${GH616_REF}--fence-wait-probe`;
const GH616_PREFLIGHT_CHECK_IDS = [
  "citations",
  "versions",
  "commands",
  "literals",
  "gates",
  "obligations",
  "typed-block",
] as const;

const GH616_CONFIG = [
  "commandPolicy:",
  "  allow:",
  "    - [bun, run, scripts/checks/marker.ts]",
  "verify:",
  "  suite-map:",
  '    schemaVersion: "delivery.verify.suite-map.v1"',
  "    jobs:",
  '      - job: "bun check"',
  "        suites:",
  "          - tests",
  "          - lint",
  "    local:",
  "      - tests",
  "      - lint",
  "provider:",
  "  profiles:",
  "    profiles:",
  "      delivery:",
  "        tier: standard",
  "        providers: []",
  "        seats:",
  "          coder: {model: deepseek/deepseek-flash, pacingClass: judgment, capability: text-only}",
  "",
].join("\n");

const GH616_CI = [
  "jobs:",
  "  check:",
  "    name: pnpm check",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - run: git diff --check",
  "      - run: pnpm check",
  "",
].join("\n");

const GH616_CONTRACT = [
  'schemaVersion: "change.contract.v1"',
  `changeRef: "${GH616_REF}"`,
  "revision: 1",
  'generatedBy: "contract set@0.1.0"',
  'title: "the step done fence wait probe"',
  "milestone: none",
  'kind: "fix"',
  "goal:",
  '  statement: "the probe exercises step done fence wait refusal and maxWaitMs"',
  "  docs: none",
  "  scope:",
  '    in: ["the probe"]',
  "    interfaces: []",
  "  nonGoals: []",
  "criteria:",
  '  - {id: "AC-01", type: "example", statement: "the probe runs"}',
  "facts: []",
  "decisions: { taken: [], openQuestions: [] }",
  "proofs:",
  "  obligations:",
  '    - {id: "PROOF-01", criterion: "AC-01", establishes: "the probe runs",',
  '       observable: "the step done result", predicate: "it exits zero", method: "test",',
  '       notProven: "an unrun probe", test: "TC-01", expectedOnBase: "red",',
  "       requiredForMerge: true}",
  "  tests:",
  '    - {id: "TC-01", path: "tests/behaviour/state-fence-wait.test.ts", case: "the probe runs"}',
  "work:",
  "  phases:",
  '    - id: "PH-01"',
  '      title: "Probe"',
  '      goal: "One phase."',
  '      criteria: ["AC-01"]',
  '      paths: ["scripts/checks/marker.ts"]',
  "      steps:",
  '        - {id: "PH-01-S01", action: "Run the probe.", verify: [{gate: "pnpm check"}]}',
  '      verify: [{argv: ["bun", "run", "scripts/checks/marker.ts"], cwd: ".", origin: "author"}]',
  "      dependsOn: []",
  "      handover: {required: false, nextInputs: []}",
  "flags: {active: [], removed: [], risks: []}",
  "",
].join("\n");

const GH616_PM_NOTES = [
  `change_id: ${GH616_REF}`,
  'title: "the step done fence wait probe"',
  "notes:",
  '  - text: "step done fence wait probe fixture"',
  "    type: info",
  '    date: "2026-12-19"',
  "",
].join("\n");

const gh616EventLine = (
  sequence: number,
  kind: string,
  writer: string,
  payload: Readonly<Record<string, unknown>>,
): string =>
  `${JSON.stringify({
    schemaId: "delivery.capsule.event.v3",
    sequence,
    eventKey: `seed-${String(sequence)}`,
    workItemRef: GH616_REF,
    runId: "seed",
    kind,
    writer,
    occurredAt: "2026-12-19T10:00:00.000Z",
    payload,
  })}\n`;

const gh616SeededEvents = (): string =>
  [
    gh616EventLine(1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: GH616_REF,
    }),
    gh616EventLine(2, "gate.outcome", "verify", {
      gateSet: "change.preflight.v1",
      headSha: "0".repeat(40),
      gates: GH616_PREFLIGHT_CHECK_IDS.map((gateId) => ({
        gateId,
        verdict: "pass",
        reason: "clean",
      })),
    }),
  ].join("");

type GH616Scratch = {
  readonly base: string;
  readonly root: string;
  readonly home: string;
  readonly stateRoot: string;
  readonly environment: Readonly<Record<string, string>>;
  readonly eventsPath: string;
};

const createGH616Scratch = (): GH616Scratch => {
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh616-fence-wait-"));
  const repo = createRepository(base, "checkout");
  git(repo, ["branch", "-m", "main-tools"]);
  mkdirSync(join(repo, ".jaiship"), { recursive: true });
  writeFileSync(join(repo, ".jaiship/config.yaml"), GH616_CONFIG, "utf8");
  mkdirSync(join(repo, ".github/workflows"), { recursive: true });
  writeFileSync(join(repo, ".github/workflows/ci.yml"), GH616_CI, "utf8");
  writeFileSync(
    join(repo, "package.json"),
    JSON.stringify({ name: "gh616-fence-wait-fixture", private: true }),
    "utf8",
  );
  mkdirSync(join(repo, "doc/planning/concepts"), { recursive: true });
  copyFileSync(
    join(process.cwd(), "doc/planning/concepts/id-prefix-register.yaml"),
    join(repo, "doc/planning/concepts/id-prefix-register.yaml"),
  );
  mkdirSync(join(repo, "scripts/checks"), { recursive: true });
  writeFileSync(
    join(repo, "scripts/checks/marker.ts"),
    [
      'import { writeFileSync } from "node:fs";',
      'writeFileSync("cited-command.marker", "the cited command executed\\n");',
      "",
    ].join("\n"),
    "utf8",
  );
  mkdirSync(join(repo, GH616_FOLDER), { recursive: true });
  writeFileSync(join(repo, GH616_FOLDER, `chg-${GH616_REF}-contract.yaml`), GH616_CONTRACT, "utf8");
  writeFileSync(join(repo, GH616_FOLDER, `chg-${GH616_REF}-pm-notes.yaml`), GH616_PM_NOTES, "utf8");
  writeFileSync(join(repo, GH616_FOLDER, "events.jsonl"), gh616SeededEvents(), "utf8");
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the step done fence wait probe"]);
  git(repo, ["checkout", "-B", `feat/${GH616_REF}/fence-wait-probe`]);

  const home = join(base, "home");
  mkdirSync(home, { recursive: true });
  const environment: Record<string, string> = {
    HOME: home,
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_SYSTEM: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    GIT_AUTHOR_NAME: "GH-616 fixture",
    GIT_AUTHOR_EMAIL: "fixture@example.invalid",
    GIT_COMMITTER_NAME: "GH-616 fixture",
    GIT_COMMITTER_EMAIL: "fixture@example.invalid",
  };
  const stateRoot = productionStateRoot({
    environment,
    cwd: repo,
    homeDirectory: home,
    brand: SYNTHETIC_BRAND,
  });
  return {
    base,
    root: repo,
    home,
    stateRoot,
    environment,
    eventsPath: join(repo, GH616_FOLDER, "events.jsonl"),
  };
};

const holdGH616Fences = (scratch: GH616Scratch): readonly string[] => {
  const shardDirectory = join(scratch.stateRoot, "changes", GH616_REF);
  mkdirSync(scratch.stateRoot, { recursive: true, mode: 0o700 });
  mkdirSync(shardDirectory, { recursive: true, mode: 0o700 });
  const content = `${JSON.stringify({
    namespace: "cli",
    token: "holder",
    acquiredAtMs: Date.now(),
  })}\n`;
  const paths = [
    join(scratch.stateRoot, "fence.default.lock"),
    join(shardDirectory, "fence.default.lock"),
  ];
  for (const path of paths) writeFileSync(path, content, { mode: 0o600 });
  return paths;
};

type GH616CliRun = { readonly exitCode: number; readonly stdout: string; readonly stderr: string };

const gh616StepDoneArgv = (json: boolean, flags: readonly string[]): readonly string[] => [
  ...(json ? ["--json"] : []),
  "step",
  "done",
  GH616_REF,
  GH616_STEP,
  "--role",
  "coder",
  ...flags,
];

const invokeGH616StepDone = async (
  scratch: GH616Scratch,
  json: boolean,
  flags: readonly string[] = [],
): Promise<GH616CliRun> => {
  const composer = createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment: scratch.environment,
    cwd: scratch.root,
    homeDirectory: scratch.home,
    workingName: SYNTHETIC_BRAND.binaryName,
    processId: 4242,
    signalHost: { once: () => undefined, removeListener: () => undefined },
  });
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runEntrypoint(gh616StepDoneArgv(json, flags), {
    streams: { stdout, stderr },
    environment: scratch.environment,
    declaredWorkingName: SYNTHETIC_BRAND.binaryName,
    configuredWorkingName: SYNTHETIC_BRAND.binaryName,
    composeProgram: composer,
    clock: { now: () => 1 },
    newRunId: () => "run-gh616-fence-wait",
  });
  return { exitCode, stdout: stdout.value, stderr: stderr.value };
};

const gh616ErrorOf = (run: GH616CliRun): Record<string, unknown> | undefined => {
  try {
    const parsed = JSON.parse(run.stdout) as { readonly error?: Record<string, unknown> };
    return parsed.error;
  } catch {
    return undefined;
  }
};

describe("GH-616 TC-04 state.lock.busy names effective bound and maxWaitMs 30000", () => {
  test("central acquireFence refusal location carries bound 2500 and maxWaitMs 30000 read directly", () => {
    const root = makeTempRoot("gh616-store-refusal");
    try {
      const identity = makeIdentity(root);
      const holder = openStore(identity).store;
      const held = holder.acquireFence("holder");
      expect(held.ok).toBe(true);
      if (!held.ok) return;

      const clock = { value: 1_000 };
      const edge = Object.assign({}, createNodeStateEdge(), {
        now: () => clock.value,
        sleep: (milliseconds: number) => {
          clock.value += milliseconds;
        },
      }) as StateRuntimeEdge;
      const store = createSingleStateStore(identity, {
        driver: "jsonl",
        edge,
        fenceWaitMs: 2500,
      });
      const refused = store.acquireFence("late-writer");
      expect(refused.ok).toBe(false);
      if (refused.ok) return;
      expect(refused.error.code).toBe("state.lock.busy");
      // Direct fields, never a regex helper: bound is the effective wait and
      // maxWaitMs is the declared largest askable wait, distinct when bound is lower.
      expect(refused.error.location.bound).toBe(2500);
      expect(refused.error.location.maxWaitMs).toBe(30000);
      expect(refused.error.location.bound).not.toBe(refused.error.location.maxWaitMs);
      expect(typeof refused.error.location.attempts).toBe("number");
      expect(refused.error.location.attempts ?? 0).toBeGreaterThanOrEqual(1);
      expect(typeof refused.error.location.elapsedMs).toBe("number");
      expect(refused.error.location.elapsedMs ?? -1).toBeGreaterThanOrEqual(0);
      holder.releaseFence(held.value.handle);
    } finally {
      removeRoot(root);
    }
  }, 30_000);

  test("step done envelope and printed refusal name effective bound, waited, attempts and maxWaitMs 30000; --no-wait reads bound 0 and maxWaitMs 30000 distinctly", async () => {
    const scratch = createGH616Scratch();
    try {
      holdGH616Fences(scratch);
      const eventsBefore = readFileSync(scratch.eventsPath, "utf8");
      const headBefore = git(scratch.root, ["rev-parse", "HEAD"]).trim();
      const commitsBefore = Number(git(scratch.root, ["rev-list", "--count", "HEAD"]).trim());

      const jsonRun = await invokeGH616StepDone(scratch, true);
      expect({ exitCode: jsonRun.exitCode }).toEqual({ exitCode: 2 });
      const error = gh616ErrorOf(jsonRun);
      expect(error).toBeDefined();
      if (error === undefined) return;
      expect(error.code).toBe("state.lock.busy");
      expect(error.bound).toBe(2500);
      expect(error.maxWaitMs).toBe(30000);
      expect(error.bound).not.toBe(error.maxWaitMs);
      expect(typeof error.attempts).toBe("number");
      expect(Number(error.attempts)).toBeGreaterThanOrEqual(1);
      expect(typeof error.elapsedMs).toBe("number");
      expect(Number(error.elapsedMs)).toBeGreaterThanOrEqual(0);
      const summary = String(error.summary ?? "");
      expect(summary).toContain("state.lock.busy");
      expect(summary).toContain("bound 2500");
      expect(summary).toContain("maxWaitMs 30000");
      expect(summary).toMatch(/waited\s+\d+\s+ms/u);
      expect(summary).toMatch(/attempts\s+\d+/u);

      const humanRun = await invokeGH616StepDone(scratch, false);
      expect(humanRun.exitCode).toBe(2);
      const printed = `${humanRun.stdout}\n${humanRun.stderr}`;
      expect(printed).toContain("state.lock.busy");
      expect(printed).toContain("bound 2500");
      expect(printed).toContain("maxWaitMs 30000");
      expect(printed).toMatch(/waited\s+\d+\s+ms/u);
      expect(printed).toMatch(/attempts\s+\d+/u);
      expect(printed).not.toContain(scratch.stateRoot);
      expect(printed).not.toContain(scratch.home);

      const noWaitRun = await invokeGH616StepDone(scratch, true, ["--no-wait"]);
      expect({ exitCode: noWaitRun.exitCode }).toEqual({ exitCode: 2 });
      const noWaitError = gh616ErrorOf(noWaitRun);
      expect(noWaitError).toBeDefined();
      if (noWaitError === undefined) return;
      expect(noWaitError.code).toBe("state.lock.busy");
      expect(noWaitError.bound).toBe(0);
      expect(noWaitError.maxWaitMs).toBe(30000);
      expect(noWaitError.bound).not.toBe(noWaitError.maxWaitMs);
      expect(noWaitError.attempts).toBe(1);
      expect(typeof noWaitError.elapsedMs).toBe("number");
      const noWaitSummary = String(noWaitError.summary ?? "");
      expect(noWaitSummary).toContain("bound 0");
      expect(noWaitSummary).toContain("maxWaitMs 30000");

      expect(readFileSync(scratch.eventsPath, "utf8")).toBe(eventsBefore);
      expect(git(scratch.root, ["rev-parse", "HEAD"]).trim()).toBe(headBefore);
      expect(Number(git(scratch.root, ["rev-list", "--count", "HEAD"]).trim())).toBe(commitsBefore);
    } finally {
      rmSync(scratch.base, { recursive: true, force: true });
    }
  }, 90_000);
});
