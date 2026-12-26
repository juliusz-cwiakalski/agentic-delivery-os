/**
 * GH-667 data acceptance carrier — AC-01..AC-05 (PROOF-03, PROOF-09, PROOF-15;
 * TC-01), authored first by the acceptance author in PH-01 before any coder
 * phase.
 *
 * The carrier drives the shipped production composer (`createProductionComposer`)
 * with injected synthetic check-run evidence, fixed clocks, an injected spawn
 * seam for the aggregate battery and the real project-state directory:
 *
 * - AC-01: one bounded mode-0600 repository-scoped record keyed on repository,
 *   exact integration SHA and sorted unique check names; positive exact-base
 *   evidence only; newest-100 retention and concurrent writer safety.
 * - AC-02: a confirmed fresh match refuses `verify.gates.failed` pre-slot with
 *   zero slots, zero aggregate spawns and bounded scrubbed facts naming check,
 *   SHA, evidence and fix reference; non-match adds one local read and no
 *   process.
 * - AC-03: fix-lane, cleared candidate, changed base, expired, new cause,
 *   ambiguous/unavailable candidate evidence, storage absence/corruption/
 *   oversize/wrong-mode/unreadable and write refusal all run normal full
 *   verification and never approve or refuse from unavailable evidence.
 * - AC-04 (added in PH-01-S02): a confirmed systemic refusal appends no pass
 *   `gate.outcome`, `merge.gate-verification`, held-landing or waiver record,
 *   and the existing classifier precedence, own/unavailable-own non-waivable
 *   and GH-568 held-landing behavior stay intact.
 * - AC-05: bounded metadata only with mode 0600, a write-side serialized byte
 *   budget that trims oldest escaping-heavy entries while external content over
 *   the cap is unavailable, and canary privacy for the record and refusal.
 *
 * New contracts, model helpers and production store exports are loaded
 * dynamically so the base tree lacks them without the file failing to load:
 * the behavioural assertions fail red instead. No credential or external
 * service is used (the provider transport and credential port are synthetic
 * fixtures; the failure evidence is injected).
 */
import { describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  OWNER_GATE_SLA_POLICY,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import {
  classifyCiFailure,
  heldLandingAgeMs,
  heldLandingBudgetMs,
  heldLandingWakeQuestionId,
  isCiFailureEvidenceIncomplete,
  isHeldBudgetDue,
  isHeldEvidenceFresh,
  mergeEvidenceRequestPlan,
  resolveHeldLandingBudgetSeconds,
} from "../../packages/core/src/domain/merge-held-landing";
import { authorizeMergeWaiver } from "../../packages/core/src/domain/merge-waiver";
import {
  readMergeGateVerifications,
  readMergeHeldLandings,
  readMergeWaivers,
} from "../../packages/core/src/state/index";
import type { HarnessSpawnRunner } from "../../packages/core/src/contracts/index";
import { git } from "../fixtures/projects/temp-repos";
import {
  createVerifyGatesProductionHarness,
  VG_PROD_DEFAULT_CONTRACT_YAML,
  VG_PROD_REF,
  type VerifyGatesProductionHarness,
} from "../fixtures/verify-gates/production-composition";

const ROOT = process.cwd();
const REF = VG_PROD_REF;
const CHANGES_REL = `doc/changes/2026-11/2026-11-23--${REF}--verify-gates-persistence`;
const NOW_ISO = "2026-12-26T10:00:00.000Z";
const NOW_MS = Date.parse(NOW_ISO);
const BASE_OBSERVED_ISO = "2026-12-26T08:00:00.000Z";
const CANDIDATE_OBSERVED_ISO = "2026-12-26T09:59:00.000Z";
const TTL_MS = 86_400_000;
const RECORD_FILE = "systemic-base-failures.json";
const LOCK_FILE = "systemic-base-failures.lock";
const RECORD_SCHEMA = "delivery.systemic-base-failure.v1";
const FILE_MAX_BYTES = 524_288;
const FIELD_MAX_CHARS = 120;
const MAX_CHECKS = 20;
const FIX_REF = "GH-651";
const FAIL_OUTPUT = "(fail) tests [1.0ms]\n\n1 fail\n0 pass\nRan 1 test across 1 file.\n";
const PASS_OUTPUT = "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n";

const QUALITY_CONFIG_YAML = [
  "commandPolicy:",
  "  allow:",
  "    - [bun, test]",
  "surfaceMap:",
  "  schemaVersion: delivery.surface-map.v1",
  "  flags:",
  "    contract:",
  "      - packages/core/src/contracts/**",
  "  protected:",
  "    - packages/core/src/contracts/**",
  "verify:",
  "  suite-map:",
  "    schemaVersion: delivery.verify.suite-map.v1",
  "    jobs:",
  "      - job: local",
  "        suites:",
  "          - tests",
  "    local:",
  "      - tests",
  "",
].join("\n");

type JsonRecord = Record<string, unknown>;
const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const asRecord = (value: unknown): JsonRecord => (isRecord(value) ? value : {});

const moduleUrl = (relative: string): string => new URL(relative, import.meta.url).href;

const loadModule = async (relative: string): Promise<JsonRecord> => {
  try {
    const loaded: unknown = await import(moduleUrl(relative));
    return isRecord(loaded) ? loaded : {};
  } catch {
    return {};
  }
};

const requireExport = (mod: JsonRecord, name: string, label: string): unknown => {
  const value = mod[name];
  if (value === undefined) throw new Error(`${label} ${name} is not exported`);
  return value;
};

const functionExport = (
  mod: JsonRecord,
  name: string,
  label: string,
): ((...args: readonly unknown[]) => unknown) => {
  const value = requireExport(mod, name, label);
  if (typeof value !== "function") throw new Error(`${label} ${name} is not a function`);
  return value as (...args: readonly unknown[]) => unknown;
};

const stringsOf = (value: unknown, out: string[] = []): string[] => {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const entry of value) stringsOf(entry, out);
  else if (isRecord(value)) for (const entry of Object.values(value)) stringsOf(entry, out);
  return out;
};

const ABSOLUTE_HOST_PATH = /(?:^|[\s'"(`])\/[A-Za-z0-9._-]+\/[^\s'"]*/u;
const hasAbsoluteHostPath = (text: string): boolean => ABSOLUTE_HOST_PATH.test(text);

const errorOf = (run: { readonly envelope?: JsonRecord }): JsonRecord =>
  asRecord(run.envelope?.error);
const reportOf = (run: { readonly envelope?: JsonRecord }): JsonRecord | undefined =>
  asRecord(asRecord(run.envelope?.detail)?.report);
const systemicDetailOf = (run: { readonly envelope?: JsonRecord }): JsonRecord | undefined => {
  const detail = asRecord(reportOf(run)?.systemicBaseFailure);
  return Object.keys(detail).length > 0 ? detail : undefined;
};

const outputOf = (run: {
  readonly stdout: string;
  readonly stderr: string;
  readonly envelope?: JsonRecord;
}): string => `${run.stdout}\n${run.stderr}\n${JSON.stringify(run.envelope ?? {})}`;

const hexSha = (index: number): string => {
  const prefix = index.toString(16).padStart(8, "0");
  return `${prefix}${"a".repeat(40 - prefix.length)}`;
};

// ---------------------------------------------------------------------------
// Fixture helpers.
// ---------------------------------------------------------------------------

const baseShaOf = (harness: VerifyGatesProductionHarness): string =>
  git(harness.checkout, ["merge-base", "HEAD", "main-tools"]).trim();
const cloneKeyOf = (harness: VerifyGatesProductionHarness): string =>
  basename(harness.stateLocation);
const recordPathOf = (harness: VerifyGatesProductionHarness): string =>
  join(harness.stateLocation, RECORD_FILE);
const lockPathOf = (harness: VerifyGatesProductionHarness): string =>
  join(harness.stateLocation, LOCK_FILE);
const slotDirectoryOf = (harness: VerifyGatesProductionHarness): string =>
  join(harness.host.hostRoot, "gate-battery-slots");
const markerDirectoryOf = (harness: VerifyGatesProductionHarness): string =>
  join(harness.stateLocation, "gate-batteries");
const diagnosticsPathOf = (harness: VerifyGatesProductionHarness): string =>
  join(harness.stateLocation, "quality-gates-diagnostics.json");
const runsPathOf = (harness: VerifyGatesProductionHarness): string =>
  join(harness.stateLocation, "quality-gates-runs.jsonl");
const eventsPathOf = (harness: VerifyGatesProductionHarness): string =>
  join(harness.checkout, CHANGES_REL, "events.jsonl");

const eventsOf = (harness: VerifyGatesProductionHarness): readonly JsonRecord[] => {
  const file = eventsPathOf(harness);
  if (!existsSync(file)) return [];
  try {
    return readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => line.length > 0)
      .flatMap((line) => {
        try {
          const parsed: unknown = JSON.parse(line);
          return isRecord(parsed) ? [parsed] : [];
        } catch {
          return [];
        }
      });
  } catch {
    return [];
  }
};

const gateOutcomePayloadsOf = (
  harness: VerifyGatesProductionHarness,
): readonly JsonRecord[] =>
  eventsOf(harness)
    .filter((event) => event.kind === "gate.outcome")
    .map((event) => asRecord(event.payload));

const entryOf = (input: {
  readonly repository: string;
  readonly integrationSha: string;
  readonly checks: readonly string[];
  readonly classifiedAt: string;
  readonly fixRef?: string;
  readonly observedAt?: string;
  readonly expiresAt?: string;
}): JsonRecord => ({
  repository: input.repository,
  integrationSha: input.integrationSha,
  checks: [...input.checks],
  evidence: {
    kind: "integration-base-observation",
    baseSha: input.integrationSha,
    observedAt: input.observedAt ?? input.classifiedAt,
  },
  ...(input.fixRef === undefined ? {} : { fixRef: input.fixRef }),
  classifiedAt: input.classifiedAt,
  expiresAt:
    input.expiresAt ?? new Date(Date.parse(input.classifiedAt) + TTL_MS).toISOString(),
});

const seedRecordText = (
  harness: VerifyGatesProductionHarness,
  entries: readonly JsonRecord[],
): string => {
  mkdirSync(harness.stateLocation, { recursive: true, mode: 0o700 });
  const text = JSON.stringify({ schemaId: RECORD_SCHEMA, entries });
  const path = recordPathOf(harness);
  writeFileSync(path, text, { encoding: "utf8", mode: 0o600 });
  chmodSync(path, 0o600);
  return text;
};

const seedMatchingRecord = (
  harness: VerifyGatesProductionHarness,
  overrides: {
    readonly checks?: readonly string[];
    readonly fixRef?: string;
    readonly integrationSha?: string;
    readonly repository?: string;
    readonly classifiedAt?: string;
    readonly expiresAt?: string;
  } = {},
): { readonly text: string; readonly baseSha: string; readonly checks: readonly string[] } => {
  const baseSha = overrides.integrationSha ?? baseShaOf(harness);
  const checks = overrides.checks ?? ["tests"];
  const entry = entryOf({
    repository: overrides.repository ?? cloneKeyOf(harness),
    integrationSha: baseSha,
    checks,
    classifiedAt: overrides.classifiedAt ?? "2026-12-26T08:00:00.000Z",
    ...(overrides.fixRef === undefined ? {} : { fixRef: overrides.fixRef }),
    ...(overrides.expiresAt === undefined ? {} : { expiresAt: overrides.expiresAt }),
  });
  const text = seedRecordText(harness, [entry]);
  return { text, baseSha, checks };
};

type CheckRunSeed = {
  readonly name: string;
  readonly conclusion?: "success" | "failure";
  readonly status?: "completed" | "in_progress";
};

type CheckReply =
  | readonly CheckRunSeed[]
  | { readonly kind: "error"; readonly status?: number }
  | { readonly kind: "malformed" };

type ProviderReply = { readonly status: number; readonly body: unknown };

const checkRunsBody = (runs: readonly CheckRunSeed[], observedAt: string): JsonRecord => ({
  check_runs: runs.map((run, index) => ({
    id: 7000 + index,
    name: run.name,
    status: run.status ?? "completed",
    ...(run.conclusion === undefined ? {} : { conclusion: run.conclusion }),
    started_at: observedAt,
    completed_at: observedAt,
  })),
});

const respondCheckRuns = (reply: CheckReply | undefined, observedAt: string): ProviderReply => {
  if (reply === undefined) return { status: 404, body: {} };
  if (Array.isArray(reply)) {
    return { status: 200, body: checkRunsBody(reply, observedAt) };
  }
  const objectReply = reply as { readonly kind?: string; readonly status?: number };
  if (objectReply.kind === "malformed") return { status: 200, body: {} };
  return {
    status: typeof objectReply.status === "number" ? objectReply.status : 503,
    body: { message: "synthetic provider unavailable" },
  };
};

const setCheckRunReply = (
  harness: VerifyGatesProductionHarness,
  options: {
    readonly base?: CheckReply;
    readonly head?: CheckReply;
    readonly otherShaFailure?: boolean;
  },
): { readonly baseSha: string; readonly headSha: string } => {
  const baseSha = baseShaOf(harness);
  const headSha = harness.headSha;
  harness.setReply((url: string) => {
    if (url.includes(`/commits/${baseSha}/check-runs`)) {
      return respondCheckRuns(options.base, BASE_OBSERVED_ISO);
    }
    if (url.includes(`/commits/${headSha}/check-runs`)) {
      return respondCheckRuns(options.head, CANDIDATE_OBSERVED_ISO);
    }
    if (options.otherShaFailure === true && /\/commits\/[0-9a-f]{40}\/check-runs/u.test(url)) {
      return {
        status: 200,
        body: checkRunsBody([{ name: "tests", conclusion: "failure" }], BASE_OBSERVED_ISO),
      };
    }
    return harness.defaultReply(url) as ProviderReply;
  });
  return { baseSha, headSha };
};

type SpawnCall = {
  readonly file: string;
  readonly args: readonly string[];
  readonly timeout: number;
};

const makeHarness = (input: {
  readonly label: string;
  readonly fail?: boolean;
  readonly stdout?: string;
  readonly stderr?: string;
  readonly status?: number;
  readonly registeredSecrets?: readonly string[];
  readonly spawnRunner?: HarnessSpawnRunner;
  readonly calls?: SpawnCall[];
}): {
  readonly harness: VerifyGatesProductionHarness;
  readonly calls: readonly SpawnCall[];
} => {
  const calls: SpawnCall[] = input.calls ?? [];
  const spawnRunner: HarnessSpawnRunner =
    input.spawnRunner ??
    (async (file, args, options) => {
      calls.push({ file, args: [...args], timeout: options.timeout });
      const fail = input.fail === true;
      return {
        stdout: input.stdout ?? (fail ? FAIL_OUTPUT : PASS_OUTPUT),
        stderr: input.stderr ?? "",
        status: input.status ?? (fail ? 1 : 0),
        timedOut: false,
      };
    });
  const harness = createVerifyGatesProductionHarness({
    label: input.label,
    packageJson: { scripts: { check: "bun test" } },
    configYaml: QUALITY_CONFIG_YAML,
    contractYaml: VG_PROD_DEFAULT_CONTRACT_YAML,
    spawnRunner,
    clockIso: () => NOW_ISO,
    ...(input.registeredSecrets === undefined
      ? {}
      : { registeredSecrets: input.registeredSecrets }),
  });
  return { harness, calls };
};

const expectFullVerification = (
  run: {
    readonly exitCode: number;
    readonly stderr: string;
    readonly envelope?: JsonRecord;
  },
  input: {
    readonly calls: readonly SpawnCall[];
    readonly expectedExit?: number;
    readonly label: string;
  },
): void => {
  expect(run.exitCode, `${input.label}: ${run.stderr}`).toBe(input.expectedExit ?? 0);
  expect(input.calls, input.label).toHaveLength(1);
  expect(input.calls[0]?.file, input.label).toBe("bun");
  expect(input.calls[0]?.args, input.label).toEqual(["run", "check"]);
  expect(systemicDetailOf(run), input.label).toBeUndefined();
};

const expectSystemicRefusal = (
  run: {
    readonly exitCode: number;
    readonly stderr: string;
    readonly envelope?: JsonRecord;
  },
  expected: {
    readonly integrationSha: string;
    readonly checks?: readonly string[];
    readonly fixRef?: string;
    readonly label: string;
  },
): JsonRecord => {
  expect(run.exitCode, `${expected.label}: ${run.stderr}`).toBe(1);
  const error = errorOf(run);
  expect(error.code, expected.label).toBe("verify.gates.failed");
  expect(run.envelope?.data, expected.label).toBeUndefined();
  const detail = systemicDetailOf(run);
  expect(detail, expected.label).toBeDefined();
  const systemic = asRecord(detail);
  expect(systemic.integrationSha, expected.label).toBe(expected.integrationSha);
  expect(Array.isArray(systemic.checks), expected.label).toBe(true);
  expect((systemic.checks as readonly unknown[]).length, expected.label).toBeLessThanOrEqual(
    MAX_CHECKS,
  );
  if (expected.checks !== undefined) {
    expect(systemic.checks, expected.label).toEqual([...expected.checks]);
  }
  const evidence = asRecord(systemic.evidence);
  expect(evidence.kind, expected.label).toBe("integration-base-observation");
  expect(evidence.baseSha, expected.label).toBe(expected.integrationSha);
  expect(systemic.confirmationSource, expected.label).toBe("same-candidate-evidence");
  expect(typeof systemic.reason, expected.label).toBe("string");
  expect(String(systemic.reason).length, expected.label).toBeGreaterThan(0);
  if (expected.fixRef !== undefined) {
    expect(systemic.fixRef, expected.label).toBe(expected.fixRef);
  }
  for (const text of stringsOf(systemic)) {
    expect([...text].length, `${expected.label}: detail field bound`).toBeLessThanOrEqual(
      FIELD_MAX_CHARS,
    );
  }
  const summary = String(error.summary ?? "");
  expect(summary, expected.label).toContain(expected.integrationSha);
  if (expected.checks !== undefined) {
    for (const check of expected.checks) expect(summary, expected.label).toContain(check);
  }
  if (expected.fixRef !== undefined) expect(summary, expected.label).toContain(expected.fixRef);
  expect(summary, expected.label).toMatch(/integration-base-observation|evidence/iu);
  expect(summary, expected.label).toContain(`verify gates ${REF}`);
  return systemic;
};

const expectZeroRefusalSideEffects = (
  harness: VerifyGatesProductionHarness,
  calls: readonly SpawnCall[],
): void => {
  expect(calls).toEqual([]);
  expect(existsSync(slotDirectoryOf(harness))).toBe(false);
  expect(existsSync(markerDirectoryOf(harness))).toBe(false);
  expect(existsSync(diagnosticsPathOf(harness))).toBe(false);
  expect(existsSync(runsPathOf(harness))).toBe(false);
  expect(gateOutcomePayloadsOf(harness)).toEqual([]);
};

const expectNoMergeRecords = (harness: VerifyGatesProductionHarness): void => {
  const verifications = readMergeGateVerifications(harness.store as StateStorePort, REF);
  expect(verifications.ok).toBe(true);
  if (verifications.ok) expect(verifications.records).toEqual([]);
  const held = readMergeHeldLandings(harness.store as StateStorePort, REF);
  expect(held.ok).toBe(true);
  if (held.ok) expect(held.records).toEqual([]);
  const waivers = readMergeWaivers(harness.store as StateStorePort, REF);
  expect(waivers.ok).toBe(true);
  if (waivers.ok) expect(waivers.records).toEqual([]);
};

const productionModule = (): Promise<JsonRecord> =>
  loadModule("../../packages/cli/src/production.ts");

describe("GH-667 data acceptance carrier (AC-01..AC-05)", () => {
  test("AC-01/AC-05 the core contracts, pure helpers and production store exports are present with the declared bounds", async () => {
    const contracts = await loadModule("../../packages/core/src/contracts/index.ts");
    const root = await loadModule("../../packages/core/src/index.ts");
    const exposed: JsonRecord = { ...contracts, ...root };
    const expectations: readonly (readonly [string, unknown])[] = [
      ["SYSTEMIC_BASE_FAILURE_FILE_NAME", RECORD_FILE],
      ["SYSTEMIC_BASE_FAILURE_LOCK_FILE_NAME", LOCK_FILE],
      ["SYSTEMIC_BASE_FAILURE_SCHEMA_ID", RECORD_SCHEMA],
      ["SYSTEMIC_BASE_FAILURE_RETENTION_LIMIT", 100],
      ["SYSTEMIC_BASE_FAILURE_EVIDENCE_TTL_MS", TTL_MS],
      ["SYSTEMIC_BASE_FAILURE_CONFIRM_TIMEOUT_MS", 30_000],
      ["SYSTEMIC_BASE_FAILURE_MAX_CHECKS", MAX_CHECKS],
      ["SYSTEMIC_BASE_FAILURE_FIELD_MAX_CHARS", FIELD_MAX_CHARS],
      ["SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES", FILE_MAX_BYTES],
      ["SYSTEMIC_BASE_FAILURE_LOCK_MAX_ATTEMPTS", 40],
      ["SYSTEMIC_BASE_FAILURE_LOCK_RETRY_MS", 50],
      ["SYSTEMIC_BASE_FAILURE_LOCK_STALE_MS", 10_000],
    ];
    for (const [name, expected] of expectations) {
      expect(exposed[name], `${name} export`).toBe(expected);
    }
    const held = await loadModule("../../packages/core/src/domain/merge-held-landing.ts");
    for (const name of [
      "normalizeSystemicFailureChecks",
      "systemicBaseFailureKey",
      "deriveSystemicBaseFailureEntry",
      "mergeSystemicBaseFailureEntries",
      "matchingSystemicBaseFailures",
      "evaluateSystemicBaseFailureAdmission",
    ]) {
      expect(typeof held[name], `${name} helper`).toBe("function");
    }
    const vgDomain = await loadModule("../../packages/core/src/domain/verify-gates.ts");
    for (const name of [
      "parseSystemicBaseFailureRecord",
      "serializeSystemicBaseFailureRecord",
      "systemicBaseFailureRefusalDetail",
    ]) {
      expect(typeof vgDomain[name], `${name} helper`).toBe("function");
    }
    const production = await productionModule();
    expect(typeof production.readSystemicBaseFailureFile, "read store export").toBe("function");
    expect(typeof production.recordSystemicBaseFailureEntry, "record store export").toBe("function");
  }, 60_000);

  test("AC-01 a positive base observation records one mode-0600 bounded entry and its lookup governs the next run", async () => {
    const { harness, calls } = makeHarness({ label: "gh667-ac01-positive", fail: true });
    try {
      const { baseSha } = setCheckRunReply(harness, {
        base: [{ name: "tests", conclusion: "failure" }],
        head: [{ name: "tests", conclusion: "failure" }],
      });
      const first = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
      expect(first.exitCode, first.stderr).toBe(1);
      expect(errorOf(first).code).toBe("verify.gates.failed");
      expect(systemicDetailOf(first)).toBeUndefined();
      expect(calls).toHaveLength(1);

      const recordPath = recordPathOf(harness);
      expect(existsSync(recordPath)).toBe(true);
      expect(statSync(recordPath).mode & 0o777).toBe(0o600);
      expect(statSync(recordPath).size).toBeLessThanOrEqual(FILE_MAX_BYTES);
      const record = asRecord(JSON.parse(readFileSync(recordPath, "utf8")));
      expect(record.schemaId).toBe(RECORD_SCHEMA);
      const entries = Array.isArray(record.entries)
        ? record.entries.filter(isRecord)
        : [];
      expect(entries).toHaveLength(1);
      const entry = entries[0] ?? {};
      expect(entry.repository).toBe(cloneKeyOf(harness));
      expect(entry.integrationSha).toBe(baseSha);
      expect(entry.checks).toEqual(["tests"]);
      expect(entry.evidence).toMatchObject({
        kind: "integration-base-observation",
        baseSha,
      });
      const classifiedMs = Date.parse(String(entry.classifiedAt));
      const expiresMs = Date.parse(String(entry.expiresAt));
      expect(Number.isFinite(classifiedMs)).toBe(true);
      expect(expiresMs - classifiedMs).toBe(TTL_MS);

      const spawnsAfterFirst = calls.length;
      const outcomesAfterFirst = gateOutcomePayloadsOf(harness).length;
      const second = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
      expectSystemicRefusal(second, {
        label: "ac01-lookup",
        integrationSha: baseSha,
        checks: ["tests"],
      });
      expect(calls.length).toBe(spawnsAfterFirst);
      expect(gateOutcomePayloadsOf(harness).length).toBe(outcomesAfterFirst);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("AC-01 positive exact-base evidence is required: same job name green at the base or another SHA's red writes no entry", async () => {
    const { harness, calls } = makeHarness({ label: "gh667-ac01-positive-evidence", fail: true });
    try {
      const { baseSha } = setCheckRunReply(harness, {
        base: [{ name: "tests", conclusion: "success" }],
        head: [{ name: "tests", conclusion: "failure" }],
        otherShaFailure: true,
      });
      const run = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
      expect(run.exitCode, run.stderr).toBe(1);
      expect(errorOf(run).code).toBe("verify.gates.failed");
      expect(systemicDetailOf(run)).toBeUndefined();
      expect(calls).toHaveLength(1);
      expect(calls[0]?.args).toEqual(["run", "check"]);
      expect(existsSync(recordPathOf(harness))).toBe(false);

      // A failed base check-run observed at a different SHA is not evidence
      // for the current exact integration SHA: an empty base page records
      // nothing either.
      const second = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
      expect(second.exitCode, second.stderr).toBe(1);
      expect(errorOf(second).code).toBe("verify.gates.failed");
      expect(systemicDetailOf(second)).toBeUndefined();
      expect(baseSha.length).toBe(40);
      expect(existsSync(recordPathOf(harness))).toBe(false);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("AC-01 newest-100 retention and concurrent writer invocations leave one valid bounded document", async () => {
    const { harness, calls } = makeHarness({ label: "gh667-ac01-retention", fail: true });
    try {
      setCheckRunReply(harness, {
        base: [{ name: "tests", conclusion: "failure" }],
        head: [{ name: "tests", conclusion: "success" }],
      });
      const baseSha = baseShaOf(harness);
      const seeds: JsonRecord[] = [];
      for (let index = 0; index < 100; index += 1) {
        const sha = hexSha(index + 1000);
        const classifiedAt = new Date(NOW_MS - (100 - index) * 60_000).toISOString();
        seeds.push(
          entryOf({
            repository: cloneKeyOf(harness),
            integrationSha: sha,
            checks: ["tests"],
            classifiedAt,
          }),
        );
      }
      seedRecordText(harness, seeds);
      const run = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
      expect(run.exitCode, run.stderr).toBe(1);
      expect(errorOf(run).code).toBe("verify.gates.failed");
      expect(systemicDetailOf(run)).toBeUndefined();
      expect(calls).toHaveLength(1);

      const recordPath = recordPathOf(harness);
      expect(statSync(recordPath).mode & 0o777).toBe(0o600);
      expect(statSync(recordPath).size).toBeLessThanOrEqual(FILE_MAX_BYTES);
      const record = asRecord(JSON.parse(readFileSync(recordPath, "utf8")));
      const entries = (Array.isArray(record.entries) ? record.entries : []).filter(isRecord);
      expect(entries.length).toBeLessThanOrEqual(100);
      expect(entries.length).toBe(100);
      expect(entries.some((entry) => entry.integrationSha === baseSha)).toBe(true);
      expect(entries.some((entry) => entry.integrationSha === hexSha(1000))).toBe(false);
      expect(entries.some((entry) => entry.integrationSha === hexSha(1099))).toBe(true);
      expect(baseSha.length).toBe(40);
    } finally {
      harness.dispose();
    }

    // Concurrent writer child processes over one fresh state root.
    const concurrent = makeHarness({ label: "gh667-ac01-concurrent" });
    try {
      const productionPath = join(ROOT, "packages/cli/src/production.ts");
      const productionUrl = pathToFileURL(productionPath).href;
      const script = [
        "const mod = await import(process.env.GH667_PRODUCTION_URL);",
        "const payload = JSON.parse(process.env.GH667_ENTRY_PAYLOAD ?? '{}');",
        "mod.recordSystemicBaseFailureEntry(payload.stateDirectory, payload.entry);",
        "process.stdout.write('done');",
      ].join("\n");
      const children = Array.from({ length: 6 }, (_, index) => {
        const sha = hexSha(2000 + index);
        const entry = entryOf({
          repository: cloneKeyOf(concurrent.harness),
          integrationSha: sha,
          checks: ["tests"],
          classifiedAt: new Date(NOW_MS - index * 1000).toISOString(),
        });
        return Bun.spawn([process.execPath, "-e", script], {
          env: {
            ...process.env,
            GH667_PRODUCTION_URL: productionUrl,
            GH667_ENTRY_PAYLOAD: JSON.stringify({
              stateDirectory: concurrent.harness.stateLocation,
              entry,
            }),
          },
          stdout: "pipe",
          stderr: "pipe",
        });
      });
      const exits = await Promise.all(
        children.map(async (child) => {
          const code = await child.exited;
          const stderr = await new Response(child.stderr).text();
          return { code, stderr };
        }),
      );
      for (const result of exits) expect(result.code, result.stderr).toBe(0);
      const recordPath = recordPathOf(concurrent.harness);
      expect(existsSync(recordPath)).toBe(true);
      expect(statSync(recordPath).mode & 0o777).toBe(0o600);
      expect(statSync(recordPath).size).toBeLessThanOrEqual(FILE_MAX_BYTES);
      const record = asRecord(JSON.parse(readFileSync(recordPath, "utf8")));
      expect(record.schemaId).toBe(RECORD_SCHEMA);
      const entries = (Array.isArray(record.entries) ? record.entries : []).filter(isRecord);
      expect(entries.length).toBe(6);
      for (let index = 0; index < 6; index += 1) {
        expect(entries.some((entry) => entry.integrationSha === hexSha(2000 + index))).toBe(true);
      }
    } finally {
      concurrent.harness.dispose();
    }
  }, 60_000);

  test("AC-01/AC-03 unrelated same-name, other-repository and changed-base fixtures match nothing and run normal full verification", async () => {
    const cases: readonly {
      readonly label: string;
      readonly seed: (harness: VerifyGatesProductionHarness) => void;
    }[] = [
      {
        label: "unrelated-same-name-changed-base",
        seed: (harness) => {
          seedRecordText(harness, [
            entryOf({
              repository: cloneKeyOf(harness),
              integrationSha: hexSha(9001),
              checks: ["tests"],
              classifiedAt: "2026-12-26T08:00:00.000Z",
              fixRef: FIX_REF,
            }),
          ]);
        },
      },
      {
        label: "other-repository",
        seed: (harness) => {
          seedRecordText(harness, [
            entryOf({
              repository: "another-repository-clone-key",
              integrationSha: baseShaOf(harness),
              checks: ["tests"],
              classifiedAt: "2026-12-26T08:00:00.000Z",
              fixRef: FIX_REF,
            }),
          ]);
        },
      },
    ];
    for (const entry of cases) {
      const { harness, calls } = makeHarness({ label: `gh667-ac01-${entry.label}` });
      try {
        entry.seed(harness);
        setCheckRunReply(harness, {
          base: [{ name: "tests", conclusion: "failure" }],
          head: [{ name: "tests", conclusion: "failure" }],
        });
        const run = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
        expectFullVerification(run, { calls, label: entry.label, expectedExit: 0 });
        expect(harness.transportCalls, entry.label).toEqual([]);
        expect(harness.credentialReads(), entry.label).toBe(0);
        expect(gateOutcomePayloadsOf(harness), entry.label).toHaveLength(1);
      } finally {
        harness.dispose();
      }
    }
  }, 60_000);

  test("AC-02 a confirmed fresh match refuses verify.gates.failed pre-slot with zero slots, bounded facts and scrubbed output", async () => {
    const { harness, calls } = makeHarness({
      label: "gh667-ac02-refusal",
      fail: false,
    });
    try {
      const { baseSha } = setCheckRunReply(harness, {
        base: [{ name: "tests", conclusion: "success" }],
        head: [{ name: "tests", conclusion: "failure" }],
      });
      seedMatchingRecord(harness, { checks: ["tests"], fixRef: FIX_REF });
      const json = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
      expectSystemicRefusal(json, {
        label: "ac02-refusal",
        integrationSha: baseSha,
        checks: ["tests"],
        fixRef: FIX_REF,
      });
      expectZeroRefusalSideEffects(harness, calls);
      expectNoMergeRecords(harness);
      const machineText = outputOf(json);
      expect(machineText).not.toContain(harness.checkout);
      expect(machineText).not.toContain(harness.host.hostRoot);
      expect(machineText).not.toContain(harness.host.home);
      expect(hasAbsoluteHostPath(String(errorOf(json).summary))).toBe(false);
      expect(hasAbsoluteHostPath(JSON.stringify(systemicDetailOf(json) ?? {}))).toBe(false);

      const human = await harness.run(["verify", "gates", REF, "--quality-gates"]);
      expect(human.exitCode, human.stderr).toBe(1);
      expect(calls).toEqual([]);
      const humanText = `${human.stdout}\n${human.stderr}`;
      expect(humanText).toContain(baseSha);
      expect(humanText).toContain("tests");
      expect(humanText).toContain(FIX_REF);
      expect(humanText).toContain(`verify gates ${REF}`);
      expect(humanText).not.toContain(harness.host.hostRoot);
      expect(humanText).not.toContain(harness.host.home);
      expect(hasAbsoluteHostPath(humanText)).toBe(false);
      expect(gateOutcomePayloadsOf(harness)).toEqual([]);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("AC-02 a non-match adds one bounded local read and no confirmation process", async () => {
    const { harness, calls } = makeHarness({ label: "gh667-ac02-nonmatch" });
    try {
      setCheckRunReply(harness, {
        base: [{ name: "tests", conclusion: "failure" }],
        head: [{ name: "tests", conclusion: "failure" }],
      });
      const run = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
      expectFullVerification(run, { calls, label: "nonmatch-absent", expectedExit: 0 });
      expect(harness.transportCalls).toEqual([]);
      expect(harness.credentialReads()).toBe(0);
      expect(gateOutcomePayloadsOf(harness)).toHaveLength(1);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("AC-05 canary privacy: the persisted record and the refusal output carry no secret, log, file content or absolute host path", async () => {
    const privacyCanary = "GH667-ACCEPTANCE-SECRET-CANARY-6c1f2b";
    const rawLogCanary = "GH667-RAW-LOG-CANARY-9d4e7a";
    const fileContentCanary = "GH667-FILE-CONTENT-CANARY-3b8a5c";
    const persisted = makeHarness({
      label: "gh667-ac05-persisted",
      fail: true,
      registeredSecrets: [privacyCanary],
      stdout: `${FAIL_OUTPUT}\necho ${rawLogCanary}\n${fileContentCanary}\n${privacyCanary}\n/home/synthetic-gh667-host/checkout/file.txt\n`,
      stderr: `raw stderr ${rawLogCanary} ${privacyCanary}\n`,
    });
    try {
      const { baseSha } = setCheckRunReply(persisted.harness, {
        base: [{ name: "tests", conclusion: "failure" }],
        head: [{ name: "tests", conclusion: "success" }],
      });
      const run = await persisted.harness.run([
        "--json",
        "verify",
        "gates",
        REF,
        "--quality-gates",
      ]);
      expect(run.exitCode, run.stderr).toBe(1);
      expect(errorOf(run).code).toBe("verify.gates.failed");
      expect(systemicDetailOf(run)).toBeUndefined();
      const recordPath = recordPathOf(persisted.harness);
      expect(existsSync(recordPath)).toBe(true);
      expect(statSync(recordPath).mode & 0o777).toBe(0o600);
      const recordText = readFileSync(recordPath, "utf8");
      expect(recordText).not.toContain(privacyCanary);
      expect(recordText).not.toContain(rawLogCanary);
      expect(recordText).not.toContain(fileContentCanary);
      expect(recordText).not.toContain(persisted.harness.host.hostRoot);
      expect(recordText).not.toContain(persisted.harness.checkout);
      expect(recordText).not.toContain(persisted.harness.host.home);
      expect(recordText).not.toContain("/home/synthetic-gh667-host");
      const record = asRecord(JSON.parse(recordText));
      const entries = (Array.isArray(record.entries) ? record.entries : []).filter(isRecord);
      expect(entries).toHaveLength(1);
      const entry = entries[0] ?? {};
      expect(entry.integrationSha).toBe(baseSha);
      expect(entry.checks).toEqual(["tests"]);
      const allowedEntryKeys = new Set([
        "repository",
        "integrationSha",
        "checks",
        "evidence",
        "fixRef",
        "classifiedAt",
        "expiresAt",
      ]);
      for (const key of Object.keys(entry)) expect(allowedEntryKeys.has(key)).toBe(true);
      const evidence = asRecord(entry.evidence);
      expect(Object.keys(evidence).sort()).toEqual(["baseSha", "kind", "observedAt"]);
    } finally {
      persisted.harness.dispose();
    }

    // Refusal output privacy: a seeded check name containing the host root and
    // a registered secret is scrubbed from JSON and human refusal output.
    const refusal = makeHarness({
      label: "gh667-ac05-refusal-privacy",
      registeredSecrets: [privacyCanary],
    });
    try {
      const baseSha = baseShaOf(refusal.harness);
      const leakyCheck = `tests ${refusal.harness.host.hostRoot} ${privacyCanary}`.slice(
        0,
        FIELD_MAX_CHARS,
      );
      expect(leakyCheck).toContain(privacyCanary);
      expect(leakyCheck).toContain(refusal.harness.host.hostRoot);
      seedRecordText(refusal.harness, [
        entryOf({
          repository: cloneKeyOf(refusal.harness),
          integrationSha: baseSha,
          checks: [leakyCheck],
          classifiedAt: "2026-12-26T08:00:00.000Z",
          fixRef: FIX_REF,
        }),
      ]);
      setCheckRunReply(refusal.harness, {
        head: [{ name: leakyCheck, conclusion: "failure" }],
      });
      const json = await refusal.harness.run([
        "--json",
        "verify",
        "gates",
        REF,
        "--quality-gates",
      ]);
      expect(json.exitCode, json.stderr).toBe(1);
      expect(errorOf(json).code).toBe("verify.gates.failed");
      expect(refusal.calls).toEqual([]);
      const machineText = outputOf(json);
      expect(machineText).not.toContain(privacyCanary);
      expect(machineText).not.toContain(refusal.harness.host.hostRoot);
      expect(machineText).not.toContain(refusal.harness.checkout);
      expect(machineText).not.toContain(refusal.harness.host.home);
      expect(hasAbsoluteHostPath(String(errorOf(json).summary))).toBe(false);
      const detail = asRecord(systemicDetailOf(json));
      for (const text of stringsOf(detail)) {
        expect([...text].length).toBeLessThanOrEqual(FIELD_MAX_CHARS);
        expect(text).not.toContain(privacyCanary);
        expect(text).not.toContain(refusal.harness.host.hostRoot);
      }
      const human = await refusal.harness.run(["verify", "gates", REF, "--quality-gates"]);
      expect(human.exitCode, human.stderr).toBe(1);
      const humanText = `${human.stdout}\n${human.stderr}`;
      expect(humanText).not.toContain(privacyCanary);
      expect(humanText).not.toContain(refusal.harness.host.hostRoot);
      expect(humanText).not.toContain(refusal.harness.checkout);
      expect(humanText).not.toContain(refusal.harness.host.home);
      expect(hasAbsoluteHostPath(humanText)).toBe(false);
    } finally {
      refusal.harness.dispose();
    }
  }, 60_000);

  test("AC-03 a fix-lane candidate that fixes the cause at the same base runs normal full verification", async () => {
    const { harness, calls } = makeHarness({ label: "gh667-ac03-fix-lane" });
    try {
      const { baseSha } = setCheckRunReply(harness, {
        base: [{ name: "tests", conclusion: "failure" }],
        head: [{ name: "tests", conclusion: "success" }],
      });
      seedMatchingRecord(harness, { checks: ["tests"], fixRef: REF });
      const run = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
      expectFullVerification(run, { calls, label: "fix-lane", expectedExit: 0 });
      expect(gateOutcomePayloadsOf(harness)).toHaveLength(1);
      const payload = gateOutcomePayloadsOf(harness)[0] ?? {};
      const gates = (Array.isArray(payload.gates) ? payload.gates : []).filter(isRecord);
      expect(gates.length).toBeGreaterThan(0);
      for (const gate of gates) expect(gate.verdict).toBe("pass");
      expect(baseSha.length).toBe(40);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("AC-03 stale-record negative controls: expired, changed base, new cause, ambiguous and unavailable evidence run full verification", async () => {
    const scenarios: readonly {
      readonly label: string;
      readonly seed: (harness: VerifyGatesProductionHarness) => void;
      readonly head: CheckReply;
      readonly expectConfirmedLookup: boolean;
    }[] = [
      {
        label: "expired",
        seed: (harness) => {
          seedMatchingRecord(harness, {
            checks: ["tests"],
            fixRef: FIX_REF,
            classifiedAt: "2026-12-25T08:00:00.000Z",
            expiresAt: "2026-12-26T09:00:00.000Z",
          });
        },
        head: [{ name: "tests", conclusion: "failure" }],
        expectConfirmedLookup: false,
      },
      {
        label: "changed-base",
        seed: (harness) => {
          seedRecordText(harness, [
            entryOf({
              repository: cloneKeyOf(harness),
              integrationSha: hexSha(9100),
              checks: ["tests"],
              classifiedAt: "2026-12-26T08:00:00.000Z",
              fixRef: FIX_REF,
            }),
          ]);
        },
        head: [{ name: "tests", conclusion: "failure" }],
        expectConfirmedLookup: false,
      },
      {
        label: "new-cause",
        seed: (harness) => {
          seedMatchingRecord(harness, { checks: ["lint"], fixRef: FIX_REF });
        },
        head: [{ name: "tests", conclusion: "failure" }],
        expectConfirmedLookup: true,
      },
      {
        label: "ambiguous-pending",
        seed: (harness) => {
          seedMatchingRecord(harness, { checks: ["tests"], fixRef: FIX_REF });
        },
        head: [{ name: "tests", status: "in_progress" }],
        expectConfirmedLookup: true,
      },
      {
        label: "unavailable-transport",
        seed: (harness) => {
          seedMatchingRecord(harness, { checks: ["tests"], fixRef: FIX_REF });
        },
        head: { kind: "error", status: 503 },
        expectConfirmedLookup: true,
      },
      {
        label: "unavailable-malformed",
        seed: (harness) => {
          seedMatchingRecord(harness, { checks: ["tests"], fixRef: FIX_REF });
        },
        head: { kind: "malformed" },
        expectConfirmedLookup: true,
      },
      {
        label: "unavailable-empty",
        seed: (harness) => {
          seedMatchingRecord(harness, { checks: ["tests"], fixRef: FIX_REF });
        },
        head: [],
        expectConfirmedLookup: true,
      },
    ];
    for (const scenario of scenarios) {
      const { harness, calls } = makeHarness({ label: `gh667-ac03-${scenario.label}` });
      try {
        scenario.seed(harness);
        setCheckRunReply(harness, {
          base: [{ name: "tests", conclusion: "failure" }],
          head: scenario.head,
        });
        const run = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
        expectFullVerification(run, {
          calls,
          label: scenario.label,
          expectedExit: 0,
        });
        expect(gateOutcomePayloadsOf(harness), scenario.label).toHaveLength(1);
        if (!scenario.expectConfirmedLookup) {
          expect(harness.transportCalls, scenario.label).toEqual([]);
          expect(harness.credentialReads(), scenario.label).toBe(0);
        }
      } finally {
        harness.dispose();
      }
    }
  }, 60_000);

  test("AC-03 missing, corrupt, wrong-schema, oversized, unreadable or wrong-mode storage falls back to normal full verification", async () => {
    const modes = [
      "absent",
      "corrupt",
      "wrong-schema",
      "oversized",
      "unreadable",
      "wrong-mode",
    ] as const;
    for (const mode of modes) {
      const { harness, calls } = makeHarness({ label: `gh667-ac03-storage-${mode}` });
      try {
        setCheckRunReply(harness, {
          base: [{ name: "tests", conclusion: "failure" }],
          head: [{ name: "tests", conclusion: "failure" }],
        });
        mkdirSync(harness.stateLocation, { recursive: true, mode: 0o700 });
        const recordPath = recordPathOf(harness);
        if (mode === "corrupt") {
          writeFileSync(recordPath, "{not valid json", { encoding: "utf8", mode: 0o600 });
          chmodSync(recordPath, 0o600);
        } else if (mode === "wrong-schema") {
          writeFileSync(
            recordPath,
            JSON.stringify({ schemaId: "delivery.other.v1", entries: [] }),
            { encoding: "utf8", mode: 0o600 },
          );
          chmodSync(recordPath, 0o600);
        } else if (mode === "oversized") {
          writeFileSync(recordPath, "x".repeat(FILE_MAX_BYTES + 1), {
            encoding: "utf8",
            mode: 0o600,
          });
          chmodSync(recordPath, 0o600);
        } else if (mode === "unreadable") {
          mkdirSync(recordPath, { recursive: true, mode: 0o700 });
        } else if (mode === "wrong-mode") {
          seedMatchingRecord(harness, { checks: ["tests"], fixRef: FIX_REF });
          chmodSync(recordPath, 0o644);
        }
        const run = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
        expectFullVerification(run, { calls, label: mode, expectedExit: 0 });
        expect(harness.transportCalls, mode).toEqual([]);
        expect(harness.credentialReads(), mode).toBe(0);
        expect(gateOutcomePayloadsOf(harness), mode).toHaveLength(1);
      } finally {
        harness.dispose();
      }
    }
  }, 60_000);

  test("AC-03 writer refusal falls back to normal full verification leaving the stored record intact", async () => {
    const { harness, calls } = makeHarness({ label: "gh667-ac03-writer-refusal", fail: true });
    try {
      const { text: originalText } = seedMatchingRecord(harness, {
        checks: ["tests"],
        fixRef: FIX_REF,
      });
      setCheckRunReply(harness, {
        base: [{ name: "tests", conclusion: "failure" }],
        head: [{ name: "tests", conclusion: "success" }],
      });
      mkdirSync(lockPathOf(harness), { recursive: true, mode: 0o700 });
      const run = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
      expect(run.exitCode, run.stderr).toBe(1);
      expect(errorOf(run).code).toBe("verify.gates.failed");
      expect(run.envelope?.data).toBeUndefined();
      expect(systemicDetailOf(run)).toBeUndefined();
      expect(String(errorOf(run).summary)).toContain("aggregate-check-failed");
      expectFullVerification(run, { calls, label: "writer-refusal", expectedExit: 1 });
      const recordPath = recordPathOf(harness);
      expect(readFileSync(recordPath, "utf8")).toBe(originalText);
      expect(statSync(recordPath).mode & 0o777).toBe(0o600);
      expect(gateOutcomePayloadsOf(harness)).toHaveLength(1);

      // The exported store writer also refuses non-gatingly and keeps the
      // previous document intact while the lock path is unusable.
      const production = await productionModule();
      const recordFn = functionExport(
        production,
        "recordSystemicBaseFailureEntry",
        "production store",
      );
      const baseSha = baseShaOf(harness);
      const newEntry = entryOf({
        repository: cloneKeyOf(harness),
        integrationSha: baseSha,
        checks: ["lint"],
        classifiedAt: "2026-12-26T09:00:00.000Z",
      });
      const result = recordFn(harness.stateLocation, newEntry);
      expect(asRecord(result).ok).not.toBe(true);
      expect(readFileSync(recordPath, "utf8")).toBe(originalText);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("AC-05 the production store writes mode 0600, trims escaping-heavy entries under the cap and marks externally oversized content unavailable", async () => {
    const { harness } = makeHarness({ label: "gh667-ac05-store-budget" });
    try {
      mkdirSync(harness.stateLocation, { recursive: true, mode: 0o700 });
      const production = await productionModule();
      const recordFn = functionExport(
        production,
        "recordSystemicBaseFailureEntry",
        "production store",
      );
      const readFn = functionExport(
        production,
        "readSystemicBaseFailureFile",
        "production store",
      );
      const absent = asRecord(readFn(harness.stateLocation));
      expect(absent.status).toBe("absent");

      const control = String.fromCharCode(1);
      const repository = "r".repeat(FIELD_MAX_CHARS);
      for (let index = 0; index < 100; index += 1) {
        const sha = hexSha(3000 + index);
        const checks = Array.from({ length: MAX_CHECKS }, (_, checkIndex) => {
          const prefix = `${String(checkIndex).padStart(2, "0")}${String(index % 100).padStart(2, "0")}`;
          return `${prefix}${control.repeat(FIELD_MAX_CHARS - prefix.length)}`;
        }).sort();
        const classifiedAt = new Date(NOW_MS - (100 - index) * 60_000).toISOString();
        recordFn(
          harness.stateLocation,
          entryOf({
            repository,
            integrationSha: sha,
            checks,
            classifiedAt,
            fixRef: FIX_REF,
          }),
        );
      }
      const recordPath = recordPathOf(harness);
      expect(statSync(recordPath).mode & 0o777).toBe(0o600);
      expect(statSync(recordPath).size).toBeLessThanOrEqual(FILE_MAX_BYTES);
      const read = asRecord(readFn(harness.stateLocation));
      expect(read.status).toBe("read");
      const record = asRecord(read.record);
      expect(record.schemaId).toBe(RECORD_SCHEMA);
      const entries = (Array.isArray(record.entries) ? record.entries : []).filter(isRecord);
      expect(entries.length).toBeGreaterThan(0);
      expect(entries.length).toBeLessThan(100);
      expect(entries.some((entry) => entry.integrationSha === hexSha(3099))).toBe(true);
      expect(entries.some((entry) => entry.integrationSha === hexSha(3000))).toBe(false);

      writeFileSync(recordPath, "x".repeat(FILE_MAX_BYTES + 1), {
        encoding: "utf8",
        mode: 0o600,
      });
      chmodSync(recordPath, 0o600);
      const oversized = asRecord(readFn(harness.stateLocation));
      expect(oversized.status).toBe("unavailable");
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("AC-04 a confirmed systemic pre-slot refusal appends no pass gate.outcome, merge.gate-verification, held-landing or waiver record", async () => {
    const { harness, calls } = makeHarness({ label: "gh667-ac04-no-pass", fail: false });
    try {
      const { baseSha } = setCheckRunReply(harness, {
        base: [{ name: "tests", conclusion: "success" }],
        head: [{ name: "tests", conclusion: "failure" }],
      });
      seedMatchingRecord(harness, { checks: ["tests"], fixRef: FIX_REF });
      const run = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
      expectSystemicRefusal(run, {
        label: "ac04-no-pass",
        integrationSha: baseSha,
        checks: ["tests"],
        fixRef: FIX_REF,
      });
      expectZeroRefusalSideEffects(harness, calls);
      expectNoMergeRecords(harness);

      const eventKinds = eventsOf(harness).map((event) => String(event.kind ?? ""));
      expect(eventKinds).not.toContain("gate.outcome");
      expect(eventKinds).not.toContain("merge.gate-verification");
      expect(eventKinds).not.toContain("merge.held-landing");
      expect(eventKinds).not.toContain("merge.waiver");
      expect(gateOutcomePayloadsOf(harness)).toEqual([]);

      const allRecords = harness.store.readRecords();
      expect(allRecords.ok).toBe(true);
      if (allRecords.ok) {
        const forbidden = new Set([
          "merge.gate-verification",
          "merge.held-landing",
          "merge.waiver",
        ]);
        const offending = allRecords.value.records.filter((record) =>
          forbidden.has(String(record.kind)),
        );
        expect(offending).toEqual([]);
      }
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("AC-04 classifyCiFailure precedence, own/unavailable-own non-waivable and GH-568 held-landing behavior stay intact", () => {
    const baseBundle = {
      failingChecks: ["CI / test"],
      sameFailuresOnIntegrationBranch: [],
      sameFailuresOnOtherOpenPrs: [],
      rerunPassedChecks: [],
      workflowStartFailed: false,
    };
    // Precedence: infrastructure > systemic > flaky > own.
    expect(classifyCiFailure(baseBundle)).toEqual({
      failureClass: "own",
      basis: "observed",
    });
    expect(
      classifyCiFailure({ ...baseBundle, rerunPassedChecks: ["CI / test"] }),
    ).toEqual({ failureClass: "flaky", basis: "observed" });
    expect(
      classifyCiFailure({
        ...baseBundle,
        sameFailuresOnIntegrationBranch: ["CI / test"],
        rerunPassedChecks: ["CI / test"],
      }),
    ).toEqual({ failureClass: "systemic", basis: "observed" });
    expect(
      classifyCiFailure({
        ...baseBundle,
        workflowStartFailed: true,
        sameFailuresOnIntegrationBranch: ["CI / test"],
      }),
    ).toEqual({ failureClass: "infrastructure", basis: "observed" });
    expect(
      classifyCiFailure({
        ...baseBundle,
        failingChecks: ["workflow-start:CI"],
        sameFailuresOnIntegrationBranch: ["workflow-start:CI"],
      }),
    ).toEqual({ failureClass: "infrastructure", basis: "observed" });
    expect(
      classifyCiFailure({
        ...baseBundle,
        sameFailuresOnOtherOpenPrs: ["CI / test"],
      }),
    ).toEqual({ failureClass: "systemic", basis: "observed" });

    // Incomplete evidence never upgrades the class: own/unavailable-own.
    const incompleteVariants = [
      { unavailable: true },
      { timedOut: true },
      { truncated: true },
      { overBudget: true },
      { evidenceStatus: "unavailable" as const },
      { requestsUsed: 17 },
    ];
    for (const variant of incompleteVariants) {
      const bundle = { ...baseBundle, ...variant };
      expect(isCiFailureEvidenceIncomplete(bundle)).toBe(true);
      expect(classifyCiFailure(bundle)).toEqual({
        failureClass: "own",
        basis: "unavailable-own",
      });
    }

    // Waiver authorization: own and unavailable-own refuse every principal
    // with own-failure-class and record nothing; non-own classes require a
    // principal, reason and fix ticket under the delivered path.
    const ciEntry = { id: "ci-green", recipe: "ci-green", surface: "battery" } as const;
    const declaration = {
      gateId: "ci-green",
      authorizer: "owner-principal",
      reason: "tracked fix",
      fixTicket: "GH-900",
    };
    const ownClasses = [
      classifyCiFailure(baseBundle),
      classifyCiFailure({ ...baseBundle, unavailable: true }),
    ];
    for (const principal of ["owner-principal", "reviewer-principal", "someone-else"]) {
      for (const classification of ownClasses) {
        const verdict = authorizeMergeWaiver({
          declaration: { ...declaration, authorizer: principal },
          changeRef: "GH-568",
          entry: ciEntry,
          policy: OWNER_GATE_SLA_POLICY,
          ownerPrincipal: "owner-principal",
          authorizedAt: NOW_ISO,
          ciClassification: {
            failureClass: classification.failureClass,
            checks: ["tests"],
          },
        });
        expect(verdict).toMatchObject({
          ok: false,
          code: "merge.waiver-unauthorized",
          reason: "own-failure-class",
        });
      }
    }
    for (const failureClass of ["systemic", "flaky", "infrastructure"] as const) {
      const verdict = authorizeMergeWaiver({
        declaration,
        changeRef: "GH-568",
        entry: ciEntry,
        policy: OWNER_GATE_SLA_POLICY,
        ownerPrincipal: "owner-principal",
        authorizedAt: NOW_ISO,
        ciClassification: { failureClass, checks: ["tests"] },
      });
      expect(verdict).toMatchObject({ ok: true, gateClass: "ci-failure" });
      if (verdict.ok) {
        expect(verdict.record.failureClass).toBe(failureClass);
        expect(verdict.record.fixTicket).toBe("GH-900");
        expect(verdict.record.checks).toEqual(["tests"]);
      }
      const missingReason = authorizeMergeWaiver({
        declaration: { ...declaration, reason: "  " },
        changeRef: "GH-568",
        entry: ciEntry,
        policy: OWNER_GATE_SLA_POLICY,
        ownerPrincipal: "owner-principal",
        authorizedAt: NOW_ISO,
        ciClassification: { failureClass, checks: ["tests"] },
      });
      expect(missingReason).toMatchObject({
        ok: false,
        code: "merge.waiver-unauthorized",
        reason: "reason-required",
      });
      const missingFix = authorizeMergeWaiver({
        declaration: { gateId: "ci-green", authorizer: "owner-principal", reason: "tracked" },
        changeRef: "GH-568",
        entry: ciEntry,
        policy: OWNER_GATE_SLA_POLICY,
        ownerPrincipal: "owner-principal",
        authorizedAt: NOW_ISO,
        ciClassification: { failureClass, checks: ["tests"] },
      });
      expect(missingFix).toMatchObject({
        ok: false,
        code: "merge.waiver-unauthorized",
        reason: "fix-ticket-required",
      });
    }

    // GH-568 held-landing budget, freshness, evidence plan and wake identity
    // stay unchanged.
    expect(resolveHeldLandingBudgetSeconds(undefined)).toBe(1800);
    expect(resolveHeldLandingBudgetSeconds(900)).toBe(900);
    expect(heldLandingBudgetMs(1800)).toBe(1_800_000);
    expect(isHeldBudgetDue(1_799_999, 1800)).toBe(false);
    expect(isHeldBudgetDue(1_800_000, 1800)).toBe(true);
    expect(heldLandingAgeMs("2026-12-26T09:00:00.000Z", NOW_MS)).toBe(3_600_000);
    expect(isHeldEvidenceFresh("2026-12-26T09:59:00.000Z", NOW_MS, 300_000)).toBe(true);
    expect(isHeldEvidenceFresh("2026-12-26T09:55:00.000Z", NOW_MS, 300_000)).toBe(false);
    expect(mergeEvidenceRequestPlan()).toEqual({
      maxRequests: 16,
      base: 4,
      peer: 3,
      workflow: 9,
      workflowRuns: 10,
      attempts: 5,
      order: [
        "failing-check-run",
        "integration-branch-check-runs",
        "peer-pr-check-runs",
        "workflow-runs",
        "rerun-attempts",
        "attempt-jobs",
      ],
    });
    expect(heldLandingWakeQuestionId("GH-568", "a".repeat(40))).toBe(
      "q-held-GH-568-aaaaaaaaaaaa",
    );
  }, 60_000);
});
