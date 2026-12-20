/**
 * GH-616 acceptance — AC-08 (PROOF-08, TC-07) and AC-09 (PROOF-09, TC-08):
 * command-level data acceptance for the step done fence-wait lift, the
 * state.lock.busy refusal envelope and printed refusal detail, and the bounded
 * 8-writer concurrency rehearsal.
 *
 * Authored first in PH-01 before any coder phase. The suite is expected-red on
 * the base tree: base step done clamps every explicit or environment ask to
 * 2500 ms and neither the CLI envelope nor the stateBatchDetail printed refusal
 * names maxWaitMs 30000.
 */
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import { type BrandIdentity, STATE_SCHEMA_VERSION } from "../../packages/core/src/contracts/index";
import * as stepContracts from "../../packages/core/src/contracts/step";
import { productionStateRoot } from "../fixtures/daemon/mount-harness";
import { createRepository, git } from "../fixtures/projects/temp-repos";
import { independentChecksum } from "../fixtures/state/harness";

setDefaultTimeout(120_000);

const REF = "GH-916";
const STEP = "PH-01-S01";
const SEED_TIME = "2026-12-19T10:00:00.000Z";
const CHANGE_FOLDER = `doc/changes/2026-12/2026-12-19--${REF}--acceptance-probe`;
const SECRET_CANARY = "GH616_INJECTED_SECRET_CANARY_7b3d1a";
// Assembled at run time so the source file carries no token-shaped literal.
const CREDENTIAL_CANARY = ["ghp", "GH616credentialcanary1234567890"].join("_");
const GITHUB_TOKEN_ENV = ["GITHUB", "TOKEN"].join("_");
const ACCEPTANCE_CREDENTIAL_ENV = ["ACCEPTANCE", "CREDENTIAL"].join("_");
const FENCE_WORKSPACE = "default";
const FENCE_RELEASE_DELAY_MS = 3200;
// The fence staleness window is 30 s; refresh the held fence well inside it so
// the 60 s ask's 30 s refusal observes a live holder, not a stale-recoverable one.
const FENCE_KEEPALIVE_MS = 1000;

const PREFLIGHT_CHECK_IDS = [
  "citations",
  "versions",
  "commands",
  "literals",
  "gates",
  "obligations",
  "typed-block",
] as const;

const scratchRoots: string[] = [];
const CLI_BIN = join(process.cwd(), "packages/cli/bin/jaiship.ts");
const CLI_BRAND: BrandIdentity = (() => {
  const resolved = resolveBrandIdentity({ workingName: "jaiship" });
  if (!resolved.ok) throw new Error("the jaiship brand identity did not resolve");
  return resolved.value;
})();

afterEach(() => {
  while (scratchRoots.length > 0) {
    const root = scratchRoots.pop();
    if (root !== undefined) rmSync(root, { recursive: true, force: true });
  }
});

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

const declaredContractNumber = (name: string): number | undefined => {
  const value = (stepContracts as unknown as Record<string, unknown>)[name];
  return typeof value === "number" ? value : undefined;
};

const CONFIG = [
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

const CI = [
  "jobs:",
  "  check:",
  "    name: pnpm check",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - run: git diff --check",
  "      - run: pnpm check",
  "",
].join("\n");

const CONTRACT = (): string =>
  [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${REF}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "the step done fence acceptance probe"',
    "milestone: none",
    'kind: "fix"',
    "goal:",
    '  statement: "the probe exercises step done fence wait refusal, lift and concurrency"',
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
    '    - {id: "TC-01", path: "tests/acceptance/gh-616-step-done-fence-wait-lift.acceptance.test.ts", case: "the probe runs"}',
    "work:",
    "  phases:",
    '    - id: "PH-01"',
    '      title: "Probe"',
    '      goal: "One phase."',
    '      criteria: ["AC-01"]',
    '      paths: ["scripts/checks/marker.ts"]',
    "      steps:",
    '        - {id: "PH-01-S01", action: "Run the probe.", verify: [{gate: "pnpm check"}]}',
    '        - {id: "PH-01-S02", action: "Second probe step.", verify: [{gate: "pnpm check"}]}',
    '      verify: [{argv: ["bun", "run", "scripts/checks/marker.ts"], cwd: ".", origin: "author"}]',
    "      dependsOn: []",
    "      handover: {required: false, nextInputs: []}",
    "flags: {active: [], removed: [], risks: []}",
    "",
  ].join("\n");

const PM_NOTES = (): string =>
  [
    `change_id: ${REF}`,
    'title: "the step done fence acceptance probe"',
    "notes:",
    '  - text: "acceptance probe fixture"',
    "    type: info",
    '    date: "2026-12-19"',
    "",
  ].join("\n");

const eventLine = (
  sequence: number,
  kind: string,
  writer: string,
  payload: Readonly<Record<string, unknown>>,
): string =>
  `${JSON.stringify({
    schemaId: "delivery.capsule.event.v3",
    sequence,
    eventKey: `seed-${String(sequence)}`,
    workItemRef: REF,
    runId: "seed",
    kind,
    writer,
    occurredAt: SEED_TIME,
    payload,
  })}\n`;

const greenGatePayload = (): Record<string, unknown> => ({
  gateSet: "change.preflight.v1",
  headSha: "0".repeat(40),
  gates: PREFLIGHT_CHECK_IDS.map((gateId) => ({ gateId, verdict: "pass", reason: "clean" })),
});

const seededEvents = (): string =>
  [
    eventLine(1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: REF,
    }),
    eventLine(2, "gate.outcome", "verify", greenGatePayload()),
  ].join("");

type Scratch = {
  readonly root: string;
  readonly home: string;
  readonly stateRoot: string;
  readonly environment: Readonly<Record<string, string>>;
  readonly branch: string;
  readonly markerPath: string;
  readonly eventsPath: string;
};

const createScratch = (extraEnvironment: Readonly<Record<string, string>> = {}): Scratch => {
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh616-acceptance-"));
  scratchRoots.push(base);
  const repo = createRepository(base, "checkout");
  git(repo, ["branch", "-m", "main-tools"]);

  mkdirSync(join(repo, CLI_BRAND.configDirectoryName), { recursive: true });
  writeFileSync(join(repo, CLI_BRAND.configDirectoryName, "config.yaml"), CONFIG, "utf8");
  mkdirSync(join(repo, ".github/workflows"), { recursive: true });
  writeFileSync(join(repo, ".github/workflows/ci.yml"), CI, "utf8");
  writeFileSync(
    join(repo, "package.json"),
    JSON.stringify({ name: "gh616-acceptance-fixture", private: true }),
    "utf8",
  );
  mkdirSync(join(repo, "doc/planning/concepts"), { recursive: true });
  writeFileSync(
    join(repo, "doc/planning/concepts/id-prefix-register.yaml"),
    readFileSync(join(process.cwd(), "doc/planning/concepts/id-prefix-register.yaml"), "utf8"),
    "utf8",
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
  mkdirSync(join(repo, CHANGE_FOLDER), { recursive: true });
  writeFileSync(join(repo, CHANGE_FOLDER, `chg-${REF}-contract.yaml`), CONTRACT(), "utf8");
  writeFileSync(join(repo, CHANGE_FOLDER, `chg-${REF}-pm-notes.yaml`), PM_NOTES(), "utf8");
  writeFileSync(join(repo, CHANGE_FOLDER, "events.jsonl"), seededEvents(), "utf8");
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the step done fence acceptance probe"]);
  const branch = `feat/${REF}/step-done-fence-acceptance-probe`;
  git(repo, ["checkout", "-B", branch]);

  const home = join(base, "home");
  mkdirSync(home, { recursive: true });
  const environment: Record<string, string> = {
    HOME: home,
    PATH: `${dirname(process.execPath)}:/usr/bin:/bin`,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_SYSTEM: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    GIT_AUTHOR_NAME: "GH-616 fixture",
    GIT_AUTHOR_EMAIL: "fixture@example.invalid",
    GIT_COMMITTER_NAME: "GH-616 fixture",
    GIT_COMMITTER_EMAIL: "fixture@example.invalid",
    ...extraEnvironment,
  };
  const stateRoot = productionStateRoot({
    environment,
    cwd: repo,
    homeDirectory: home,
    brand: CLI_BRAND,
  });
  return {
    root: repo,
    home,
    stateRoot,
    environment,
    branch,
    markerPath: join(repo, "cited-command.marker"),
    eventsPath: join(repo, CHANGE_FOLDER, "events.jsonl"),
  };
};

type CliRun = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly envelope?: Record<string, unknown>;
};

type StepDoneOptions = {
  readonly json?: boolean;
  readonly flags?: readonly string[];
  readonly environment?: Readonly<Record<string, string>>;
};

const stepDoneArgv = (options: StepDoneOptions): string[] => [
  process.execPath,
  CLI_BIN,
  ...(options.json === false ? [] : ["--json"]),
  "step",
  "done",
  REF,
  STEP,
  "--role",
  "coder",
  ...(options.flags ?? []),
];

const parseEnvelope = (stdout: string): Record<string, unknown> | undefined => {
  const text = stdout.trim();
  if (text.length === 0) return undefined;
  try {
    return asRecord(JSON.parse(text));
  } catch {
    return undefined;
  }
};

const runStepDone = async (scratch: Scratch, options: StepDoneOptions = {}): Promise<CliRun> => {
  const child = Bun.spawn(stepDoneArgv(options), {
    cwd: scratch.root,
    env: { ...scratch.environment, ...(options.environment ?? {}) },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [exitCode, stdoutText, stderrText] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  const envelope = parseEnvelope(stdoutText);
  return {
    exitCode,
    stdout: stdoutText,
    stderr: stderrText,
    ...(envelope === undefined ? {} : { envelope }),
  };
};

type HeldFences = {
  readonly paths: readonly string[];
  readonly content: string;
};

const holdFences = (scratch: Scratch): HeldFences => {
  const shardDirectory = join(scratch.stateRoot, "changes", REF);
  mkdirSync(scratch.stateRoot, { recursive: true, mode: 0o700 });
  mkdirSync(shardDirectory, { recursive: true, mode: 0o700 });
  const content = `${JSON.stringify({
    namespace: "cli",
    token: "holder",
    acquiredAtMs: Date.now(),
  })}\n`;
  const paths = [
    join(scratch.stateRoot, `fence.${FENCE_WORKSPACE}.lock`),
    join(shardDirectory, `fence.${FENCE_WORKSPACE}.lock`),
  ];
  for (const path of paths) writeFileSync(path, content, { mode: 0o600 });
  return { paths, content };
};

const releaseFences = (paths: readonly string[]): void => {
  for (const path of paths) rmSync(path, { force: true });
};

const fenceContentNow = (): string =>
  `${JSON.stringify({
    namespace: "cli",
    token: "holder",
    acquiredAtMs: Date.now(),
  })}\n`;

// Replace the held fence atomically so a concurrent reader never sees a
// half-written fence (which the store treats as stale and recoverable).
const refreshFences = (paths: readonly string[]): string => {
  const content = fenceContentNow();
  for (const path of paths) {
    const temporary = `${path}.refresh.${process.pid}`;
    writeFileSync(temporary, content, { mode: 0o600 });
    renameSync(temporary, path);
  }
  return content;
};

const dataOf = (run: CliRun): Record<string, unknown> => asRecord(run.envelope?.data) ?? {};

const errorOf = (run: CliRun): Record<string, unknown> | undefined => asRecord(run.envelope?.error);

const eventsOf = (scratch: Scratch): readonly Record<string, unknown>[] => {
  if (!existsSync(scratch.eventsPath)) return [];
  return readFileSync(scratch.eventsPath, "utf8")
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
};

const headOf = (scratch: Scratch): string => git(scratch.root, ["rev-parse", "HEAD"]).trim();

const commitCountOf = (scratch: Scratch): number =>
  Number(git(scratch.root, ["rev-list", "--count", "HEAD"]).trim());

const ledgerFilesUnder = (root: string): Map<string, string> => {
  const found = new Map<string, string>();
  if (!existsSync(root)) return found;
  const walk = (directory: string): void => {
    for (const name of readdirSync(directory).sort()) {
      const path = join(directory, name);
      const stat = statSync(path);
      if (stat.isDirectory()) {
        walk(path);
        continue;
      }
      if (/^ledger\..*\.jsonl$/u.test(name)) {
        found.set(path, readFileSync(path, "utf8"));
      }
    }
  };
  walk(root);
  return found;
};

const assertLedgersIntact = (root: string): void => {
  for (const [path, text] of ledgerFilesUnder(root)) {
    expect({ path, terminated: text.endsWith("\n") }).toEqual({ path, terminated: true });
    const lines = text.split("\n").filter((line) => line.length > 0);
    const records = lines.map((line) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch {
        throw new Error(`torn or partial ledger record in ${path}`);
      }
      const record = asRecord(parsed);
      if (record === undefined) throw new Error(`non-object ledger record in ${path}`);
      return record;
    });
    expect(records.map((record) => record.sequence)).toEqual(
      Array.from({ length: records.length }, (_, index) => index + 1),
    );
    for (const record of records) {
      expect(record.checksum).toBe(independentChecksum(record.payload));
    }
  }
};

const assertNumericRefusalFields = (error: Record<string, unknown>): void => {
  expect(typeof error.bound).toBe("number");
  expect(typeof error.maxWaitMs).toBe("number");
  const attempts = error.attempts;
  expect(typeof attempts).toBe("number");
  if (typeof attempts === "number") {
    expect(Number.isInteger(attempts)).toBe(true);
    expect(attempts).toBeGreaterThanOrEqual(1);
  }
  const elapsedMs = error.elapsedMs;
  expect(typeof elapsedMs).toBe("number");
  if (typeof elapsedMs === "number") {
    expect(Number.isFinite(elapsedMs)).toBe(true);
    expect(elapsedMs).toBeGreaterThanOrEqual(0);
  }
};

const assertNoSecretOrAbsolutePath = (run: CliRun, scratch: Scratch): void => {
  const combined = `${run.stdout}\n${run.stderr}\n${JSON.stringify(run.envelope ?? {})}`;
  expect(combined).not.toContain(SECRET_CANARY);
  expect(combined).not.toContain(CREDENTIAL_CANARY);
  expect(combined).not.toContain(scratch.root);
  expect(combined).not.toContain(scratch.stateRoot);
  expect(combined).not.toContain(scratch.home);
  expect(combined).not.toMatch(/\bghp_[A-Za-z0-9]{8,}\b/u);
  expect(combined).not.toMatch(/\bglpat-[A-Za-z0-9_-]{8,}\b/u);
  expect(combined).not.toMatch(/\bBearer\s+[A-Za-z0-9._-]{8,}/u);
  const walk = (value: unknown, field: string): void => {
    if (typeof value === "string") {
      expect({ field, absolute: value.startsWith("/") }).toEqual({ field, absolute: false });
      return;
    }
    if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) {
        walk(item, `${field}[${String(index)}]`);
      }
      return;
    }
    const nested = asRecord(value);
    if (nested === undefined) return;
    for (const [key, item] of Object.entries(nested)) {
      expect({
        field: `${field}.${key}`,
        secretKey: /secret|password|token|credential/iu.test(key),
      }).toEqual({ field: `${field}.${key}`, secretKey: false });
      walk(item, `${field}.${key}`);
    }
  };
  walk(run.envelope ?? {}, "envelope");
};

const seededSecretEnvironment = (): Readonly<Record<string, string>> => ({
  [`${CLI_BRAND.environmentPrefix}TOKEN`]: SECRET_CANARY,
  [GITHUB_TOKEN_ENV]: CREDENTIAL_CANARY,
  [ACCEPTANCE_CREDENTIAL_ENV]: CREDENTIAL_CANARY,
});

const fenceWaitEnvironmentName = (): string => `${CLI_BRAND.environmentPrefix}STATE_FENCE_WAIT_MS`;

type TimedRun = {
  readonly run: CliRun;
  readonly waitedAfterAppendMs: number;
};

const runStepDoneWithDelayedFenceRelease = async (
  scratch: Scratch,
  options: StepDoneOptions = {},
): Promise<TimedRun> => {
  const fences = holdFences(scratch);
  const before = existsSync(scratch.eventsPath) ? readFileSync(scratch.eventsPath, "utf8") : "";
  const child = Bun.spawn(stepDoneArgv(options), {
    cwd: scratch.root,
    env: { ...scratch.environment, ...(options.environment ?? {}) },
    stdout: "pipe",
    stderr: "pipe",
  });
  let finished = false;
  const exitCodePromise = child.exited.then((code) => {
    finished = true;
    return code;
  });
  const stdoutPromise = new Response(child.stdout).text();
  const stderrPromise = new Response(child.stderr).text();
  try {
    let appended = false;
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      if (existsSync(scratch.eventsPath)) {
        let current = before;
        try {
          current = readFileSync(scratch.eventsPath, "utf8");
        } catch {
          current = before;
        }
        if (current !== before) {
          appended = true;
          break;
        }
      }
      if (finished) break;
      await Bun.sleep(25);
    }
    const observedAt = Date.now();
    if (appended) await Bun.sleep(FENCE_RELEASE_DELAY_MS);
    releaseFences(fences.paths);
    const [exitCode, stdoutText, stderrText] = await Promise.all([
      exitCodePromise,
      stdoutPromise,
      stderrPromise,
    ]);
    const exitAt = Date.now();
    const envelope = parseEnvelope(stdoutText);
    const run: CliRun = {
      exitCode,
      stdout: stdoutText,
      stderr: stderrText,
      ...(envelope === undefined ? {} : { envelope }),
    };
    return { run, waitedAfterAppendMs: appended ? exitAt - observedAt : 0 };
  } finally {
    releaseFences(fences.paths);
    await exitCodePromise.catch(() => 0);
  }
};

const expectStepDoneLanded = (
  scratch: Scratch,
  before: { readonly eventCount: number; readonly head: string; readonly commits: number },
  run: CliRun,
): void => {
  expect({ exitCode: run.exitCode, stdout: run.stdout, stderr: run.stderr }).toMatchObject({
    exitCode: 0,
  });
  const events = eventsOf(scratch);
  expect(events).toHaveLength(before.eventCount + 1);
  const appended = events.at(-1);
  expect(appended?.kind).toBe("step.done");
  expect(appended?.writer).toBe("step");
  expect(asRecord(appended?.payload)?.step).toBe(STEP);
  expect(headOf(scratch)).not.toBe(before.head);
  expect(commitCountOf(scratch)).toBe(before.commits + 1);
  expect(dataOf(run).commitSha).toBe(headOf(scratch));
  assertLedgersIntact(scratch.stateRoot);
};

const snapshotBefore = (scratch: Scratch) => ({
  eventCount: eventsOf(scratch).length,
  head: headOf(scratch),
  commits: commitCountOf(scratch),
});

describe("AC-08 command-level step done fence wait refusal and lift", () => {
  test("default step done refuses state.lock.busy with bound 2500 and maxWaitMs 30000, names both in error.summary and writes nothing", async () => {
    const scratch = createScratch(seededSecretEnvironment());
    const fences = holdFences(scratch);
    const ledgersBefore = ledgerFilesUnder(scratch.stateRoot);
    const eventsBefore = readFileSync(scratch.eventsPath, "utf8");
    const headBefore = headOf(scratch);
    const commitsBefore = commitCountOf(scratch);

    const run = await runStepDone(scratch, { json: true });

    expect({ exitCode: run.exitCode, code: errorOf(run)?.code }).toEqual({
      exitCode: 2,
      code: "state.lock.busy",
    });
    const error = errorOf(run);
    expect(error).toBeDefined();
    if (error === undefined) return;
    expect(error.bound).toBe(2500);
    expect(error.maxWaitMs).toBe(30000);
    expect(error.bound).not.toBe(error.maxWaitMs);
    assertNumericRefusalFields(error);
    const summary = String(error.summary ?? "");
    expect(summary).toContain("state.lock.busy");
    expect(summary).toContain("bound 2500");
    expect(summary).toContain("maxWaitMs 30000");
    expect(summary).toMatch(/waited\s+\d+\s+ms/u);
    expect(summary).toMatch(/attempts\s+\d+/u);
    assertNoSecretOrAbsolutePath(run, scratch);

    for (const path of fences.paths) {
      expect(existsSync(path)).toBe(true);
      expect(readFileSync(path, "utf8")).toBe(fences.content);
    }
    expect(ledgerFilesUnder(scratch.stateRoot)).toEqual(ledgersBefore);
    expect(readFileSync(scratch.eventsPath, "utf8")).toBe(eventsBefore);
    expect(headOf(scratch)).toBe(headBefore);
    expect(commitCountOf(scratch)).toBe(commitsBefore);
  }, 60_000);

  test("default step done printed refusal detail names bound 2500 and maxWaitMs 30000", async () => {
    const scratch = createScratch(seededSecretEnvironment());
    holdFences(scratch);
    const ledgersBefore = ledgerFilesUnder(scratch.stateRoot);
    const eventsBefore = readFileSync(scratch.eventsPath, "utf8");
    const headBefore = headOf(scratch);
    const commitsBefore = commitCountOf(scratch);

    const run = await runStepDone(scratch, { json: false });

    expect({ exitCode: run.exitCode }).toEqual({ exitCode: 2 });
    const text = `${run.stdout}\n${run.stderr}`;
    expect(text).toContain("state.lock.busy");
    expect(text).toContain("bound 2500");
    expect(text).toContain("maxWaitMs 30000");
    expect(text).toMatch(/waited\s+\d+\s+ms/u);
    expect(text).toMatch(/attempts\s+\d+/u);
    assertNoSecretOrAbsolutePath(run, scratch);
    expect(ledgerFilesUnder(scratch.stateRoot)).toEqual(ledgersBefore);
    expect(readFileSync(scratch.eventsPath, "utf8")).toBe(eventsBefore);
    expect(headOf(scratch)).toBe(headBefore);
    expect(commitCountOf(scratch)).toBe(commitsBefore);
  }, 60_000);

  test("--no-wait refuses state.lock.busy with bound 0 and maxWaitMs 30000 in envelope and printed detail with no partial state or commit", async () => {
    const scratch = createScratch(seededSecretEnvironment());
    const fences = holdFences(scratch);
    const ledgersBefore = ledgerFilesUnder(scratch.stateRoot);
    const eventsBefore = readFileSync(scratch.eventsPath, "utf8");
    const headBefore = headOf(scratch);
    const commitsBefore = commitCountOf(scratch);

    const run = await runStepDone(scratch, { json: true, flags: ["--no-wait"] });

    expect({ exitCode: run.exitCode, code: errorOf(run)?.code }).toEqual({
      exitCode: 2,
      code: "state.lock.busy",
    });
    const error = errorOf(run);
    expect(error).toBeDefined();
    if (error === undefined) return;
    expect(error.bound).toBe(0);
    expect(error.maxWaitMs).toBe(30000);
    expect(error.bound).not.toBe(error.maxWaitMs);
    expect(error.attempts).toBe(1);
    assertNumericRefusalFields(error);
    const summary = String(error.summary ?? "");
    expect(summary).toContain("state.lock.busy");
    expect(summary).toContain("bound 0");
    expect(summary).toContain("maxWaitMs 30000");
    assertNoSecretOrAbsolutePath(run, scratch);

    const printed = await runStepDone(scratch, { json: false, flags: ["--no-wait"] });
    expect(printed.exitCode).toBe(2);
    const printedText = `${printed.stdout}\n${printed.stderr}`;
    expect(printedText).toContain("state.lock.busy");
    expect(printedText).toContain("bound 0");
    expect(printedText).toContain("maxWaitMs 30000");
    assertNoSecretOrAbsolutePath(printed, scratch);

    for (const path of fences.paths) {
      expect(existsSync(path)).toBe(true);
      expect(readFileSync(path, "utf8")).toBe(fences.content);
    }
    expect(ledgerFilesUnder(scratch.stateRoot)).toEqual(ledgersBefore);
    expect(readFileSync(scratch.eventsPath, "utf8")).toBe(eventsBefore);
    expect(headOf(scratch)).toBe(headBefore);
    expect(commitCountOf(scratch)).toBe(commitsBefore);
  }, 60_000);

  test("explicit --wait-ms 5000 waits past 2500 ms and lands one step.done event and one commit", async () => {
    const scratch = createScratch();
    const before = snapshotBefore(scratch);

    const { run, waitedAfterAppendMs } = await runStepDoneWithDelayedFenceRelease(scratch, {
      json: true,
      flags: ["--wait-ms", "5000"],
    });

    expect(waitedAfterAppendMs).toBeGreaterThanOrEqual(2500);
    expectStepDoneLanded(scratch, before, run);
  }, 60_000);

  test("JAISHIP_STATE_FENCE_WAIT_MS=5000 waits past 2500 ms and lands one step.done event and one commit", async () => {
    const scratch = createScratch();
    const before = snapshotBefore(scratch);

    const { run, waitedAfterAppendMs } = await runStepDoneWithDelayedFenceRelease(scratch, {
      json: true,
      environment: { [fenceWaitEnvironmentName()]: "5000" },
    });

    expect(waitedAfterAppendMs).toBeGreaterThanOrEqual(2500);
    expectStepDoneLanded(scratch, before, run);
  }, 60_000);

  test("one production --wait-ms 60000 refusal is the single 30 s cap case reporting bound 30000 and maxWaitMs 30000", async () => {
    const scratch = createScratch(seededSecretEnvironment());
    const fences = holdFences(scratch);
    let liveContent = fences.content;
    const ledgersBefore = ledgerFilesUnder(scratch.stateRoot);
    const eventsBefore = readFileSync(scratch.eventsPath, "utf8");
    const headBefore = headOf(scratch);
    const commitsBefore = commitCountOf(scratch);

    // Hold the fence live across the whole 30 s wait: the 30,000 ms staleness
    // window equals the wait cap, so a frozen holder would be stale-recovered
    // and the command would land instead of refusing.
    const keepAlive = setInterval(() => {
      liveContent = refreshFences(fences.paths);
    }, FENCE_KEEPALIVE_MS);
    const startedAt = Date.now();
    let run: CliRun;
    try {
      run = await runStepDone(scratch, {
        json: true,
        flags: ["--wait-ms", "60000"],
      });
    } finally {
      clearInterval(keepAlive);
    }
    const wallElapsedMs = Date.now() - startedAt;

    expect({ exitCode: run.exitCode, code: errorOf(run)?.code }).toEqual({
      exitCode: 2,
      code: "state.lock.busy",
    });
    const error = errorOf(run);
    expect(error).toBeDefined();
    if (error === undefined) return;
    expect(error.bound).toBe(30000);
    expect(error.maxWaitMs).toBe(30000);
    assertNumericRefusalFields(error);
    expect(Number(error.elapsedMs)).toBeGreaterThanOrEqual(25000);
    expect(wallElapsedMs).toBeGreaterThanOrEqual(25000);
    const summary = String(error.summary ?? "");
    expect(summary).toContain("state.lock.busy");
    expect(summary).toContain("bound 30000");
    expect(summary).toMatch(/waited\s+\d+\s+ms/u);
    expect(summary).toMatch(/attempts\s+\d+/u);
    expect(summary).toContain("maxWaitMs 30000");
    const printed = `${run.stdout}\n${run.stderr}`;
    expect(printed).toContain("state.lock.busy");
    expect(printed).toContain("bound 30000");
    expect(printed).toContain("maxWaitMs 30000");
    assertNoSecretOrAbsolutePath(run, scratch);

    for (const path of fences.paths) {
      expect(existsSync(path)).toBe(true);
      expect(readFileSync(path, "utf8")).toBe(liveContent);
    }
    expect(ledgerFilesUnder(scratch.stateRoot)).toEqual(ledgersBefore);
    expect(readFileSync(scratch.eventsPath, "utf8")).toBe(eventsBefore);
    expect(headOf(scratch)).toBe(headBefore);
    expect(commitCountOf(scratch)).toBe(commitsBefore);
  }, 120_000);
});

const stateModulePath = join(process.cwd(), "packages/core/src/state/index.ts");

describe("AC-09 bounded data concurrency rehearsal and explicit 5000 ms lift", () => {
  test("8 concurrent fenced writers on one scratch shard land unique contiguous records without refusal and an explicit --wait-ms 5000 lift lands without a torn record", async () => {
    const fenceWaitMs = declaredContractNumber("STEP_DONE_FENCE_WAIT_MS");
    expect(fenceWaitMs).toBe(2500);
    if (fenceWaitMs === undefined) return;

    const WORKERS = 8;
    const WORKSPACE = FENCE_WORKSPACE;
    const scratch = createScratch();
    mkdirSync(scratch.stateRoot, { recursive: true, mode: 0o700 });

    const workerSource = [
      `import { createStateStore, createNodeStateEdge } from ${JSON.stringify(stateModulePath)};`,
      "const [stateRoot, ref, id, startAt, waitMs] = process.argv.slice(2);",
      "const delay = Number(startAt) - Date.now();",
      "if (delay > 0) Bun.sleepSync(delay);",
      "const writer = 'writer-' + id;",
      "const store = createStateStore(",
      "  {",
      '    level: "local",',
      `    workspaceId: ${JSON.stringify(WORKSPACE)},`,
      '    fenceNamespace: "cli",',
      `    schemaVersion: ${JSON.stringify(STATE_SCHEMA_VERSION)},`,
      "    stateDirectory: stateRoot,",
      "  },",
      '  { driver: "jsonl", edge: createNodeStateEdge(), fenceWaitMs: Number(waitMs) },',
      ");",
      "const acquired = store.acquireFence('step-done-batch-' + id, ref);",
      "if (!acquired.ok) {",
      "  console.log(JSON.stringify({ ok: false, stage: 'fence', code: acquired.error.code }));",
      "  process.exit(0);",
      "}",
      "const requests = [{",
      '  kind: "commit.telemetry",',
      "  recordKey: 'commit.telemetry:' + ref + ':' + writer,",
      "  payload: {",
      '    schemaId: "delivery.commit.telemetry.v1",',
      "    changeRef: ref,",
      "    writer: Number(id),",
      '    state: "applied",',
      "  },",
      "  workItemRef: ref,",
      "}];",
      "const batch = store.appendBatch;",
      "if (batch === undefined) {",
      "  store.releaseFence(acquired.value.handle);",
      "  console.log(JSON.stringify({ ok: false, stage: 'batch', code: 'state.write.failed' }));",
      "  process.exit(0);",
      "}",
      "const appended = batch(acquired.value.handle, requests);",
      "const released = store.releaseFence(acquired.value.handle);",
      "if (!appended.ok) {",
      "  console.log(JSON.stringify({ ok: false, stage: 'batch', code: appended.error.code }));",
      "  process.exit(0);",
      "}",
      "console.log(JSON.stringify({",
      "  ok: true,",
      "  writer: Number(id),",
      "  code: null,",
      "  released: released.ok,",
      "  sequence: appended.value[0] === undefined ? null : appended.value[0].sequence,",
      "}));",
    ].join("\n");

    const workerPath = join(scratch.root, ".gh616-step-done-writer.ts");
    writeFileSync(workerPath, workerSource, "utf8");

    const startAt = Date.now() + 3000;
    const children = Array.from({ length: WORKERS }, (_, index) =>
      Bun.spawn(
        [
          process.execPath,
          workerPath,
          scratch.stateRoot,
          REF,
          String(index),
          String(startAt),
          String(fenceWaitMs),
        ],
        { cwd: scratch.root, stdout: "pipe", stderr: "pipe" },
      ),
    );
    const outputs = await Promise.all(
      children.map(async (child) => ({
        exitCode: await child.exited,
        stdout: await new Response(child.stdout).text(),
        stderr: await new Response(child.stderr).text(),
      })),
    );

    const outcomes = outputs.map((output, index) => {
      const lines = output.stdout
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "");
      const last = lines[lines.length - 1] ?? "";
      let parsed: Record<string, unknown> = {};
      try {
        parsed = asRecord(JSON.parse(last)) ?? {};
      } catch {
        parsed = {};
      }
      return { index, output, parsed };
    });

    for (const outcome of outcomes) {
      const combined = `${outcome.output.stdout}\n${outcome.output.stderr}`;
      expect({
        writer: outcome.index,
        exitCode: outcome.output.exitCode,
        ok: outcome.parsed.ok,
        code: outcome.parsed.code,
      }).toEqual({
        writer: outcome.index,
        exitCode: 0,
        ok: true,
        code: null,
      });
      expect(outcome.parsed.released).toBe(true);
      expect(typeof outcome.parsed.sequence).toBe("number");
      expect(combined).not.toContain("state.lock.busy");
      expect(combined).not.toContain("state.permission.denied");
    }

    const shardDirectory = join(scratch.stateRoot, "changes", REF);
    const rehearsalLedgerPath = join(
      shardDirectory,
      `ledger.${encodeURIComponent(WORKSPACE)}.jsonl`,
    );
    expect(existsSync(rehearsalLedgerPath)).toBe(true);
    if (!existsSync(rehearsalLedgerPath)) return;
    const rehearsalLedgerText = readFileSync(rehearsalLedgerPath, "utf8");
    const lines = rehearsalLedgerText.split("\n").filter((line) => line.length > 0);
    expect(lines).toHaveLength(WORKERS);
    const records = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(records.map((record) => record.sequence)).toEqual(
      Array.from({ length: WORKERS }, (_, index) => index + 1),
    );
    const keys = records.map((record) => String(record.key));
    expect(new Set(keys).size).toBe(WORKERS);
    expect([...keys].sort()).toEqual(
      Array.from(
        { length: WORKERS },
        (_, index) => `commit.telemetry:${REF}:writer-${String(index)}`,
      ).sort(),
    );
    expect(
      outcomes
        .map((outcome) => outcome.parsed.sequence)
        .sort((left, right) => Number(left) - Number(right)),
    ).toEqual(Array.from({ length: WORKERS }, (_, index) => index + 1));
    for (const record of records) {
      expect(record.kind).toBe("commit.telemetry");
      expect(record.checksum).toBe(independentChecksum(record.payload));
    }
    assertLedgersIntact(scratch.stateRoot);

    const before = snapshotBefore(scratch);
    const { run, waitedAfterAppendMs } = await runStepDoneWithDelayedFenceRelease(scratch, {
      json: true,
      flags: ["--wait-ms", "5000"],
    });

    expect(waitedAfterAppendMs).toBeGreaterThanOrEqual(2500);
    expectStepDoneLanded(scratch, before, run);
    const afterLiftText = readFileSync(rehearsalLedgerPath, "utf8");
    expect(afterLiftText.startsWith(rehearsalLedgerText)).toBe(true);
    assertLedgersIntact(scratch.stateRoot);
  }, 120_000);
});
