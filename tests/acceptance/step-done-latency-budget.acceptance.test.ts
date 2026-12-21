/**
 * GH-543 acceptance — AC-13 (PROOF-13, TC-12): command-level security and data
 * acceptance for the step done latency budget, authored before any coder phase
 * (PH-01).
 *
 * Security and admission half:
 * - recorded green, red and absent `change.preflight.v1` gate outcomes drive
 *   the shipped `step done` command through the production composition over a
 *   scratch checkout whose contract cites a fast marker command; the cited
 *   command must never execute, red refuses naming the recorded gate id, its
 *   reason, an RFIND- and `jaiship preflight <ref>`, absent refuses
 *   `change.ref.unresolved` naming `jaiship preflight <ref>`, and neither
 *   refusal appends an event, lands a commit or writes state.
 * - a held state fence refuses `state.lock.busy` naming bound 2500 within the
 *   stateWriteMs 6000 ms bound with no partial state record and no commit.
 * - the host-local `delivery.command.telemetry.v1` JSONL record carries the
 *   eight integer part durations, declared bounds and consistent breaches, and
 *   leaks no injected secret, credential or absolute host path.
 *
 * Data half (PH-01-S02): 12 concurrent child writers append step-done-style
 * fenced `appendBatch` closures to one scratch shard; every writer succeeds
 * with unique records, contiguous sequences 1..12 and no `state.lock.busy` or
 * `state.permission.denied`.
 *
 * Every case is expected red on the base tree, which runs preflight inline,
 * rejects no recorded-outcome refusal, records no command telemetry and waits
 * the default 8000 ms fence bound.
 */
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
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

const REF = "GH-900";
const STEP = "PH-01-S01";
const SEED_TIME = "2026-12-16T10:00:00.000Z";
const CHANGE_FOLDER = `doc/changes/2026-12/2026-12-16--${REF}--acceptance-probe`;
const TELEMETRY_SCHEMA_ID = "delivery.command.telemetry.v1";
const SECRET_CANARY = "GH543_INJECTED_SECRET_CANARY_4f9c2e";
// Assembled at run time so the source file carries no token-shaped literal.
const CREDENTIAL_CANARY = ["ghp", "GH543credentialcanary1234567890"].join("_");
const GITHUB_TOKEN_ENV = ["GITHUB", "TOKEN"].join("_");
const ACCEPTANCE_CREDENTIAL_ENV = ["ACCEPTANCE", "CREDENTIAL"].join("_");

const PART_KEYS = [
  "admissionMs",
  "stepRecordMs",
  "stateWriteMs",
  "commitHooksMs",
  "commitLintMs",
  "signingMs",
  "remainderMs",
  "telemetryRecordMs",
] as const;

const EXPECTED_BOUNDS = {
  admissionMs: 2000,
  stepRecordMs: 2000,
  stateWriteMs: 6000,
  commitHooksMs: 0,
  commitLintMs: 15000,
  signingMs: 0,
  remainderMs: 3000,
  telemetryRecordMs: 1000,
  totalMs: 29000,
} as const;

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
    'title: "the step done acceptance probe"',
    "milestone: none",
    'kind: "fix"',
    "goal:",
    '  statement: "the probe exercises step done admission, fence wait and telemetry"',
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
    '    - {id: "TC-01", path: "tests/acceptance/step-done-latency-budget.acceptance.test.ts", case: "the probe runs"}',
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
    'title: "the step done acceptance probe"',
    "notes:",
    '  - text: "acceptance probe fixture"',
    "    type: info",
    '    date: "2026-12-16"',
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

const redGatePayload = (
  gateId = "commands",
  reason = "cited-command-exited-non-zero",
): Record<string, unknown> => ({
  gateSet: "change.preflight.v1",
  headSha: "0".repeat(40),
  gates: PREFLIGHT_CHECK_IDS.map((entry) =>
    entry === gateId
      ? { gateId: entry, verdict: "miss", reason }
      : { gateId: entry, verdict: "pass", reason: "clean" },
  ),
});

const seededEvents = (recorded: "green" | "red" | "absent"): string => {
  const lines = [
    eventLine(1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: REF,
    }),
  ];
  if (recorded === "green") {
    lines.push(eventLine(2, "gate.outcome", "verify", greenGatePayload()));
  }
  if (recorded === "red") {
    lines.push(eventLine(2, "gate.outcome", "verify", redGatePayload()));
  }
  return lines.join("");
};

type Scratch = {
  readonly root: string;
  readonly home: string;
  readonly stateRoot: string;
  readonly environment: Readonly<Record<string, string>>;
  readonly branch: string;
  readonly markerPath: string;
  readonly eventsPath: string;
};

const createScratch = (
  recorded: "green" | "red" | "absent",
  extraEnvironment: Readonly<Record<string, string>> = {},
): Scratch => {
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh543-acceptance-"));
  scratchRoots.push(base);
  const repo = createRepository(base, "checkout");
  git(repo, ["branch", "-m", "main-tools"]);

  mkdirSync(join(repo, CLI_BRAND.configDirectoryName), { recursive: true });
  writeFileSync(join(repo, CLI_BRAND.configDirectoryName, "config.yaml"), CONFIG, "utf8");
  mkdirSync(join(repo, ".github/workflows"), { recursive: true });
  writeFileSync(join(repo, ".github/workflows/ci.yml"), CI, "utf8");
  writeFileSync(
    join(repo, "package.json"),
    JSON.stringify({ name: "gh543-acceptance-fixture", private: true }),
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
  writeFileSync(join(repo, CHANGE_FOLDER, "events.jsonl"), seededEvents(recorded), "utf8");
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the step done acceptance probe"]);
  const branch = `feat/${REF}/step-done-acceptance-probe`;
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
    GIT_AUTHOR_NAME: "GH-543 fixture",
    GIT_AUTHOR_EMAIL: "fixture@example.invalid",
    GIT_COMMITTER_NAME: "GH-543 fixture",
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

const runStepDone = async (scratch: Scratch, step = STEP): Promise<CliRun> => {
  const child = Bun.spawn(
    [process.execPath, CLI_BIN, "--json", "step", "done", REF, step, "--role", "coder"],
    {
      cwd: scratch.root,
      env: scratch.environment,
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const [exitCode, stdoutText, stderrText] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  const text = stdoutText.trim();
  let envelope: Record<string, unknown> | undefined;
  if (text.length > 0) {
    try {
      envelope = asRecord(JSON.parse(text));
    } catch {
      envelope = undefined;
    }
  }
  return {
    exitCode,
    stdout: stdoutText,
    stderr: stderrText,
    ...(envelope === undefined ? {} : { envelope }),
  };
};

const dataOf = (run: CliRun): Record<string, unknown> => asRecord(run.envelope?.data) ?? {};

const errorOf = (run: CliRun): Record<string, unknown> | undefined => asRecord(run.envelope?.error);

const errorText = (run: CliRun): string =>
  JSON.stringify(run.envelope?.error ?? {}) + `\n${run.stdout}\n${run.stderr}`;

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

const breachKeysOf = (record: Record<string, unknown>): readonly string[] => {
  const parts = asRecord(record.parts);
  const bounds = asRecord(record.bounds);
  if (parts === undefined || bounds === undefined) return [];
  const expected: string[] = [];
  for (const key of PART_KEYS) {
    const value = parts[key];
    const bound = bounds[key];
    if (typeof value === "number" && typeof bound === "number" && value > bound) {
      expected.push(key);
    }
  }
  const totalMs = record.totalMs;
  const totalBound = bounds.totalMs;
  if (typeof totalMs === "number" && typeof totalBound === "number" && totalMs > totalBound) {
    expected.push("totalMs");
  }
  return expected;
};

const assertTelemetryRecordShape = (telemetry: Record<string, unknown>): void => {
  expect(telemetry.schemaId).toBe(TELEMETRY_SCHEMA_ID);
  expect(typeof telemetry.command).toBe("string");
  expect(String(telemetry.command).length).toBeGreaterThan(0);
  expect(telemetry.changeRef).toBe(REF);
  expect(telemetry.step).toBe(STEP);
  expect(telemetry.phase).toBe("PH-01");
  expect(typeof telemetry.recordedAt).toBe("string");
  expect(String(telemetry.recordedAt).length).toBeGreaterThan(0);

  const parts = asRecord(telemetry.parts);
  expect(parts).toBeDefined();
  if (parts === undefined) return;
  expect(Object.keys(parts).sort()).toEqual([...PART_KEYS].sort());
  let sum = 0;
  for (const key of PART_KEYS) {
    const value = parts[key];
    expect(Number.isInteger(value)).toBe(true);
    expect(typeof value === "number" ? value : -1).toBeGreaterThanOrEqual(0);
    if (typeof value === "number") sum += value;
  }
  expect(telemetry.totalMs).toBe(sum);
  expect(Number.isInteger(telemetry.totalMs)).toBe(true);

  const bounds = asRecord(telemetry.bounds);
  expect(bounds).toBeDefined();
  if (bounds === undefined) return;
  expect(bounds).toEqual(EXPECTED_BOUNDS);

  const breaches = telemetry.breaches;
  expect(Array.isArray(breaches)).toBe(true);
  if (!Array.isArray(breaches)) return;
  expect([...breaches].sort()).toEqual([...breachKeysOf(telemetry)].sort());
};

describe("AC-13 security — recorded-outcome admission and actionable refusal", () => {
  test("a recorded green change.preflight.v1 outcome admits without executing the cited command and returns eight-part telemetry", async () => {
    const scratch = createScratch("green");
    const eventsBefore = eventsOf(scratch).length;
    const headBefore = headOf(scratch);
    const commitsBefore = commitCountOf(scratch);

    const run = await runStepDone(scratch);

    expect({ exitCode: run.exitCode, stdout: run.stdout, stderr: run.stderr }).toMatchObject({
      exitCode: 0,
    });
    expect(existsSync(scratch.markerPath)).toBe(false);
    const eventsAfter = eventsOf(scratch);
    expect(eventsAfter).toHaveLength(eventsBefore + 1);
    const appended = eventsAfter.at(-1);
    expect(appended?.kind).toBe("step.done");
    expect(appended?.writer).toBe("step");
    expect(asRecord(appended?.payload)?.step).toBe(STEP);
    expect(headOf(scratch)).not.toBe(headBefore);
    expect(commitCountOf(scratch)).toBe(commitsBefore + 1);

    const telemetry = asRecord(dataOf(run).telemetry);
    expect(telemetry).toBeDefined();
    if (telemetry !== undefined) assertTelemetryRecordShape(telemetry);
  }, 30_000);

  test("a recorded red outcome refuses naming the gate id, reason, RFIND- and next command with no event, commit or cited command", async () => {
    const scratch = createScratch("red");
    const eventsBefore = readFileSync(scratch.eventsPath, "utf8");
    const headBefore = headOf(scratch);

    const run = await runStepDone(scratch);

    expect({ exitCode: run.exitCode, stdout: run.stdout, stderr: run.stderr }).toMatchObject({
      exitCode: 1,
    });
    const error = errorOf(run);
    expect(error).toBeDefined();
    expect(String(error?.code)).toStartWith("change.");
    const text = errorText(run);
    expect(text).toContain("commands");
    expect(text).toContain("cited-command-exited-non-zero");
    expect(text).toMatch(/RFIND-[0-9A-Za-z-]+/u);
    expect(text).toContain(`jaiship preflight ${REF}`);
    expect(existsSync(scratch.markerPath)).toBe(false);
    expect(readFileSync(scratch.eventsPath, "utf8")).toBe(eventsBefore);
    expect(headOf(scratch)).toBe(headBefore);
  }, 30_000);

  test("an absent recorded outcome refuses change.ref.unresolved naming jaiship preflight with no event, commit or cited command", async () => {
    const scratch = createScratch("absent");
    const eventsBefore = readFileSync(scratch.eventsPath, "utf8");
    const headBefore = headOf(scratch);

    const run = await runStepDone(scratch);

    expect({ exitCode: run.exitCode, stdout: run.stdout, stderr: run.stderr }).toMatchObject({
      exitCode: 1,
    });
    const error = errorOf(run);
    expect(error).toBeDefined();
    expect(String(error?.code)).toBe("change.ref.unresolved");
    expect(errorText(run)).toContain(`jaiship preflight ${REF}`);
    expect(existsSync(scratch.markerPath)).toBe(false);
    expect(readFileSync(scratch.eventsPath, "utf8")).toBe(eventsBefore);
    expect(headOf(scratch)).toBe(headBefore);
  }, 30_000);
});

describe("AC-13 security — bounded fence wait refusal writes nothing", () => {
  test("a held state shard fence refuses state.lock.busy naming bound 2500 within 6000 ms with no partial state or commit", async () => {
    const scratch = createScratch("green");
    const shardDirectory = join(scratch.stateRoot, "changes", REF);
    mkdirSync(scratch.stateRoot, { recursive: true, mode: 0o700 });
    mkdirSync(shardDirectory, { recursive: true, mode: 0o700 });
    const fenceContent = `${JSON.stringify({
      namespace: "cli",
      token: "holder",
      acquiredAtMs: Date.now(),
    })}\n`;
    const rootFencePath = join(scratch.stateRoot, "fence.default.lock");
    const shardFencePath = join(shardDirectory, "fence.default.lock");
    writeFileSync(rootFencePath, fenceContent, { mode: 0o600 });
    writeFileSync(shardFencePath, fenceContent, { mode: 0o600 });

    const ledgersBefore = ledgerFilesUnder(scratch.stateRoot);
    const eventsBefore = readFileSync(scratch.eventsPath, "utf8");
    const headBefore = headOf(scratch);

    const startedAt = Date.now();
    const run = await runStepDone(scratch);
    const elapsed = Date.now() - startedAt;

    expect({ exitCode: run.exitCode, stdout: run.stdout, stderr: run.stderr }).toMatchObject({
      exitCode: 2,
    });
    const error = errorOf(run);
    expect(error).toBeDefined();
    expect(String(error?.code)).toBe("state.lock.busy");
    const text = errorText(run);
    expect(text).toContain("2500");
    expect(text).toMatch(/bound|wait/iu);
    expect(elapsed).toBeLessThan(6000);

    expect(readFileSync(rootFencePath, "utf8")).toBe(fenceContent);
    expect(readFileSync(shardFencePath, "utf8")).toBe(fenceContent);
    expect(ledgerFilesUnder(scratch.stateRoot)).toEqual(ledgersBefore);
    expect(readFileSync(scratch.eventsPath, "utf8")).toBe(eventsBefore);
    expect(headOf(scratch)).toBe(headBefore);
  }, 30_000);
});

describe("AC-13 data and security — host-local command telemetry record", () => {
  test("a step done call appends one delivery.command.telemetry.v1 record with bounds, breaches and no secret, credential or absolute host path", async () => {
    const scratch = createScratch("green", {
      [`${CLI_BRAND.environmentPrefix}TOKEN`]: SECRET_CANARY,
      [GITHUB_TOKEN_ENV]: CREDENTIAL_CANARY,
      [ACCEPTANCE_CREDENTIAL_ENV]: CREDENTIAL_CANARY,
    });

    const run = await runStepDone(scratch);
    expect({ exitCode: run.exitCode, stdout: run.stdout, stderr: run.stderr }).toMatchObject({
      exitCode: 0,
    });

    const telemetryFile = join(
      scratch.stateRoot,
      "command-telemetry",
      REF,
      "command-telemetry.jsonl",
    );
    expect(existsSync(telemetryFile)).toBe(true);
    if (!existsSync(telemetryFile)) return;
    if (process.platform !== "win32") {
      expect(statSync(telemetryFile).mode & 0o777).toBe(0o600);
    }
    const lines = readFileSync(telemetryFile, "utf8")
      .split("\n")
      .filter((line) => line.length > 0);
    expect(lines).toHaveLength(1);
    const record = asRecord(JSON.parse(lines[0] as string));
    expect(record).toBeDefined();
    if (record === undefined) return;
    assertTelemetryRecordShape(record);

    // The returned additive data.telemetry matches the persisted record's split.
    const responseTelemetry = asRecord(dataOf(run).telemetry);
    expect(responseTelemetry).toBeDefined();
    if (responseTelemetry !== undefined) {
      expect(responseTelemetry.recorded).toBe(true);
      expect(responseTelemetry.parts).toEqual(record.parts);
      expect(responseTelemetry.totalMs).toBe(record.totalMs);
      expect(responseTelemetry.bounds).toEqual(record.bounds);
    }

    const combined = `${lines[0] ?? ""}\n${JSON.stringify(run.envelope ?? {})}`;
    expect(combined).not.toContain(SECRET_CANARY);
    expect(combined).not.toContain(CREDENTIAL_CANARY);
    expect(combined).not.toContain(scratch.root);
    expect(combined).not.toContain(scratch.stateRoot);
    expect(combined).not.toContain(scratch.home);
    expect(combined).not.toMatch(/\bghp_[A-Za-z0-9]{8,}\b/u);
    expect(combined).not.toMatch(/\bglpat-[A-Za-z0-9_-]{8,}\b/u);
    expect(combined).not.toMatch(/\bBearer\s+[A-Za-z0-9._-]{8,}/u);

    const assertNoAbsolutePathOrSecretKey = (value: unknown, field: string): void => {
      if (typeof value === "string") {
        expect({ field, absolute: value.startsWith("/") }).toEqual({ field, absolute: false });
        return;
      }
      if (Array.isArray(value)) {
        for (const [index, item] of value.entries()) {
          assertNoAbsolutePathOrSecretKey(item, `${field}[${String(index)}]`);
        }
        return;
      }
      const nested = asRecord(value);
      if (nested === undefined) return;
      for (const [key, item] of Object.entries(nested)) {
        expect({
          field: `${field}.${key}`,
          secretKey: /secret|password|token|credential/iu.test(key),
        }).toEqual({
          field: `${field}.${key}`,
          secretKey: false,
        });
        assertNoAbsolutePathOrSecretKey(item, `${field}.${key}`);
      }
    };
    assertNoAbsolutePathOrSecretKey(record, "record");
  }, 30_000);
});

describe("AC-13 data — 12 concurrent child writers on one scratch shard", () => {
  test("12 concurrent child writers append step-done-style fenced appendBatch closures once each with contiguous sequences 1..12 and no lock or permission refusal", async () => {
    const stateModulePath = join(process.cwd(), "packages/core/src/state/index.ts");
    const fenceWaitMs = declaredContractNumber("STEP_DONE_FENCE_WAIT_MS");
    expect(fenceWaitMs).toBe(2500);
    if (fenceWaitMs === undefined) return;

    const WORKERS = 12;
    const WORKSPACE = "acceptance";
    const scratch = createScratch("green");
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

    const workerPath = join(scratch.root, ".gh543-step-done-writer.ts");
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
    const ledgerPath = join(shardDirectory, `ledger.${encodeURIComponent(WORKSPACE)}.jsonl`);
    expect(existsSync(ledgerPath)).toBe(true);
    if (!existsSync(ledgerPath)) return;
    const lines = readFileSync(ledgerPath, "utf8")
      .split("\n")
      .filter((line) => line.length > 0);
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
  }, 30_000);
});
