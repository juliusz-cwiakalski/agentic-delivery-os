/**
 * GH-657 acceptance carrier — AC-09..AC-13 (PROOF-17..PROOF-21, TC-16)
 * authored first by the acceptance author in PH-01 before any coder phase.
 *
 * The carrier drives the production quality-gates harness and the verify-gates
 * command over real local fixtures:
 * - AC-09: admission composes locally with zero transport calls, zero transport
 *   requests and zero credential reads on refusal and admissible runs.
 * - AC-10: refusal summary and detail.report.admission scrub absolute host
 *   roots, registered secrets and raw error paths from throwing or unreadable
 *   reads, omitting raw thrown text when no redactor is supplied.
 * - AC-11: a thrown evidence-vault read keeps unavailable classification for
 *   admission, post-run readExecutionEvidence and dod/brief, never missing
 *   evidence or verify.gates.failed.
 * - AC-12: a throwing readAdmission failure classifies the finding kind by the
 *   failing fact (head, paths or evidence; contract maps to paths; untagged
 *   falls back to evidence) with zero slot, wait, aggregate or green counters.
 * - AC-13: PH-01 is the acceptance-author phase first in order, owns the
 *   declared acceptance path and every coder phase depends on it without
 *   editing that path.
 *
 * Expected red on the base tree before PH-04 remediation: base admission makes
 * provider requests and credential reads, leaks raw host paths, swallows a
 * thrown vault read into missing evidence for post-run/brief and hardcodes
 * evidence for thrown readAdmission failures.
 */
import { describe, expect, mock, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { parse } from "yaml";
import { createNodeEvidenceVaultStore } from "../../packages/adapters/src/host/evidence-vault";
import type { VerifyCommandRuntime } from "../../packages/cli/src/commands/verify";
import type {
  CapsuleProducerRequest,
  VerifyGatesAdmissionFacts,
} from "../../packages/core/src/contracts/index";
import {
  evidenceVaultRules,
  obligationEnvironmentFingerprint,
} from "../../packages/core/src/domain/index";
import { git } from "../fixtures/projects/temp-repos";
import type { Run } from "../fixtures/verify-gates/cases/harness";
import { combinedRuntime, runVerify } from "../fixtures/verify-gates/cases/harness";
import { createVerifyGatesProductionHarness } from "../fixtures/verify-gates/production-composition";

const ROOT = process.cwd();
const REF = "GH-388";
const ACCEPTANCE_PATH = "tests/acceptance/gh-657-quality-gates-admission.acceptance.test.ts";
const CHANGES_REL = `doc/changes/2026-11/2026-11-23--${REF}--verify-gates-persistence`;
const DIAGNOSTICS_FILE = "quality-gates-diagnostics.json";
const RUNS_FILE = "quality-gates-runs.jsonl";
const NOW_ISO = "2026-11-23T10:00:00.000Z";
const FIELD_MAX = 120;
const ENTRY_LIMIT = 20;

const VG_PROD_DEFAULT_CONTRACT_YAML = [
  'schemaVersion: "change.contract.v1"',
  `changeRef: "${REF}"`,
  "revision: 1",
  'generatedBy: "contract set@0.1.0"',
  'title: "Fixture default contract"',
  'kind: "feature"',
  "milestone: none",
  "goal:",
  '  statement: "The fixture default contract is admissible."',
  "  docs: none",
  "  scope:",
  "    in:",
  '      - "One fixture path."',
  "    interfaces: []",
  "  nonGoals: []",
  "criteria:",
  '  - {id: "AC-01", type: "example", statement: "The fixture proof is satisfied."}',
  "facts: []",
  "decisions:",
  "  taken: []",
  "  openQuestions: []",
  "proofs:",
  "  obligations:",
  '    - {id: "PROOF-01", criterion: "AC-01", establishes: "The fixture default contract is admissible.", observable: "The fixture test result.", predicate: "The fixture test passes.", method: "test", notProven: "An unrun fixture test.", test: "TC-01", expectedOnBase: "green", requiredForMerge: false}',
  "  tests:",
  '    - {id: "TC-01", path: "tests/behaviour/verify-gates-persistence.test.ts", case: "the fixture proof case"}',
  "work:",
  "  phases:",
  '    - id: "PH-01"',
  '      title: "Deliver fixture phase 1"',
  '      goal: "Phase 1 delivers the fixture."',
  '      criteria: ["AC-01"]',
  "      paths:",
  '        - ".github/workflows/ci.yml"',
  "      steps:",
  '        - id: "PH-01-S01"',
  '          action: "Assert fixture phase 1."',
  '          verify: [{gate: "bun test"}]',
  '      verify: [{gate: "bun test"}]',
  "      dependsOn: []",
  "      handover:",
  "        required: false",
  "        nextInputs: []",
  '    - id: "PH-02"',
  '      title: "Deliver fixture phase 2"',
  '      goal: "Phase 2 delivers the fixture."',
  '      criteria: ["AC-01"]',
  "      paths:",
  '        - ".github/workflows/ci.yml"',
  "      steps:",
  '        - id: "PH-02-S01"',
  '          action: "Assert fixture phase 2."',
  '          verify: [{gate: "bun test"}]',
  '      verify: [{gate: "bun test"}]',
  '      dependsOn: ["PH-01"]',
  "      handover:",
  "        required: false",
  "        nextInputs: []",
  '    - id: "PH-03"',
  '      title: "Deliver fixture phase 3"',
  '      goal: "Phase 3 delivers the fixture."',
  '      criteria: ["AC-01"]',
  "      paths:",
  '        - ".github/workflows/ci.yml"',
  "      steps:",
  '        - id: "PH-03-S01"',
  '          action: "Assert fixture phase 3."',
  '          verify: [{gate: "bun test"}]',
  '      verify: [{gate: "bun test"}]',
  '      dependsOn: ["PH-02"]',
  "      handover:",
  "        required: false",
  "        nextInputs: []",
  "flags:",
  "  active: []",
  "  removed: []",
  "  risks: []",
  "",
].join("\n");

const QUALITY_CONFIG_YAML = [
  "verify:",
  "  suite-map:",
  "    schemaVersion: delivery.verify.suite-map.v1",
  "    jobs:",
  "      - job: local",
  "        suites:",
  "          - tests",
  "          - lint",
  "    local:",
  "      - tests",
  "      - lint",
  "",
].join("\n");

const REQUIRED_CONTRACT_YAML = VG_PROD_DEFAULT_CONTRACT_YAML.replace(
  "requiredForMerge: false",
  "requiredForMerge: true",
);

const PASSING_AGGREGATE = {
  stdout: "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n",
  stderr: "",
  status: 0,
  timedOut: false,
} as const;

type JsonRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asRecord = (value: unknown): JsonRecord | undefined => (isRecord(value) ? value : undefined);

const stringsOf = (value: unknown, out: string[] = []): string[] => {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const entry of value) stringsOf(entry, out);
  else if (isRecord(value)) for (const entry of Object.values(value)) stringsOf(entry, out);
  return out;
};

const errorOf = (run: { readonly envelope?: JsonRecord }): JsonRecord =>
  asRecord(run.envelope?.error) ?? {};

const reportOf = (run: { readonly envelope?: JsonRecord }): JsonRecord | undefined =>
  asRecord(asRecord(run.envelope?.detail)?.report);

const admissionOf = (run: { readonly envelope?: JsonRecord }): JsonRecord =>
  asRecord(reportOf(run)?.admission) ?? {};

const findingsOf = (admission: JsonRecord): readonly JsonRecord[] =>
  Array.isArray(admission.findings) ? admission.findings.filter(isRecord) : [];

type ProdHarness = {
  readonly checkout: string;
  readonly stateLocation: string;
  readonly host: { readonly hostRoot: string; readonly home: string };
  readonly transportCalls: readonly string[];
  readonly transportRequests: readonly unknown[];
  readonly credentialReads: () => number;
  readonly run: (argv: readonly string[]) => Promise<{
    readonly exitCode: number;
    readonly stdout: string;
    readonly stderr: string;
    readonly envelope?: Record<string, unknown>;
  }>;
  readonly dispose: () => void;
};

const eventsFileOf = (harness: ProdHarness): string =>
  join(harness.checkout, CHANGES_REL, "events.jsonl");

const slotDirectoryOf = (harness: ProdHarness): string =>
  join(harness.host.hostRoot, "gate-battery-slots");

const slotFilesOf = (harness: ProdHarness): readonly string[] => {
  const directory = slotDirectoryOf(harness);
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => name.startsWith("slot-"))
    .sort();
};

const diagnosticsPathOf = (harness: ProdHarness): string =>
  join(harness.stateLocation, DIAGNOSTICS_FILE);

const runFilePathOf = (harness: ProdHarness): string => join(harness.stateLocation, RUNS_FILE);

const gateOutcomePayloadsOf = (harness: ProdHarness): readonly JsonRecord[] => {
  const file = eventsFileOf(harness);
  if (!existsSync(file)) return [];
  let lines: readonly string[];
  try {
    lines = readFileSync(file, "utf8").split("\n");
  } catch {
    return [];
  }
  return lines.flatMap((line) => {
    if (line.length === 0) return [];
    try {
      const event = JSON.parse(line) as { readonly kind?: string; readonly payload?: unknown };
      return event.kind === "gate.outcome" ? [asRecord(event.payload) ?? {}] : [];
    } catch {
      return [];
    }
  });
};

const makeHarness = (input: {
  readonly label: string;
  readonly contractYaml?: string;
  readonly registeredSecrets?: readonly string[];
}): { readonly harness: ProdHarness; readonly spawns: () => number } => {
  let spawns = 0;
  const harness = createVerifyGatesProductionHarness({
    label: input.label,
    packageJson: { scripts: { check: "bun test" } },
    configYaml: QUALITY_CONFIG_YAML,
    spawnRunner: async () => {
      spawns += 1;
      return { ...PASSING_AGGREGATE, stdout: PASSING_AGGREGATE.stdout };
    },
    contractYaml: input.contractYaml ?? VG_PROD_DEFAULT_CONTRACT_YAML,
    ...(input.registeredSecrets === undefined
      ? {}
      : { registeredSecrets: input.registeredSecrets }),
  });
  return { harness, spawns: () => spawns };
};

const commitPath = (harness: ProdHarness, relativePath: string, content: string): void => {
  const full = join(harness.checkout, relativePath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, "utf8");
  git(harness.checkout, ["add", "--", relativePath]);
  git(harness.checkout, ["commit", "-m", `feat: add ${relativePath}`]);
};

const expectSilentComposition = (harness: ProdHarness): void => {
  expect(harness.transportCalls).toEqual([]);
  expect(harness.transportRequests).toEqual([]);
  expect(harness.credentialReads()).toBe(0);
};

const expectZeroRefusalSideEffects = (harness: ProdHarness, spawns: number): void => {
  expect(spawns).toBe(0);
  expect(slotFilesOf(harness)).toEqual([]);
  expect(existsSync(diagnosticsPathOf(harness))).toBe(false);
  expect(existsSync(runFilePathOf(harness))).toBe(false);
  expect(gateOutcomePayloadsOf(harness)).toEqual([]);
};

type EvidenceSeedKind = "fresh" | "absent-record" | "torn-record";

const seedCandidateGateRun = (
  harness: ProdHarness,
  evidenceKind: EvidenceSeedKind = "fresh",
): { readonly ref: string } => {
  const cloneKey = basename(harness.stateLocation);
  const headSha = git(harness.checkout, ["rev-parse", "HEAD"]).trim();
  const treeSha = git(harness.checkout, ["rev-parse", "HEAD^{tree}"]).trim();
  const envFingerprint = obligationEnvironmentFingerprint({
    platform: process.platform,
    arch: process.arch,
    bunVersion: (process.versions as { readonly bun?: string }).bun ?? "unknown",
    pnpmVersion: "unknown",
    nodeVersion: process.versions.node ?? "unknown",
  });
  let ref: string;
  if (evidenceKind === "fresh") {
    const vault = createNodeEvidenceVaultStore({
      stateRoot: harness.stateLocation,
      rules: evidenceVaultRules,
    });
    const context = {
      repositoryId: cloneKey,
      changeRef: REF,
      changeId: `${cloneKey}:${REF}`,
      commit: headSha,
      tree: treeSha,
      environmentFingerprint: envFingerprint,
      attemptId: "seed-candidate-proof",
      nowMs: Date.parse(NOW_ISO),
      nowIso: NOW_ISO,
    };
    const put = vault.put({
      context,
      kind: "test-execution",
      summary: "seeded candidate proof evidence",
      trustLevel: "tool-observed",
      producer: {
        role: "tool",
        command: "bun test tests/behaviour/verify-gates-persistence.test.ts",
        toolVersion: "0.0.0",
      },
      body: new TextEncoder().encode(
        JSON.stringify({ leg: "candidate", status: "PASS", obligationIds: ["PROOF-01"] }),
      ),
    });
    if (!put.ok) throw new Error(`the seeded evidence put failed: ${put.code}`);
    ref = put.ref;
  } else if (evidenceKind === "absent-record") {
    ref = "c".repeat(64);
  } else {
    ref = "d".repeat(64);
    const recordsDirectory = join(harness.stateLocation, "evidence", cloneKey, REF, "records");
    mkdirSync(recordsDirectory, { recursive: true });
    writeFileSync(join(recordsDirectory, `${ref}.json`), "{not valid json", "utf8");
  }
  const eventsFile = eventsFileOf(harness);
  mkdirSync(dirname(eventsFile), { recursive: true });
  const opened = {
    schemaId: "delivery.capsule.event.v5",
    sequence: 1,
    eventKey: "seed-opened",
    workItemRef: REF,
    runId: "seed",
    kind: "capsule.opened",
    writer: "contract",
    occurredAt: NOW_ISO,
    payload: { contractVersion: "delivery.capsule.v1", workItemRef: REF },
  };
  const gateRun = {
    schemaId: "delivery.capsule.event.v5",
    sequence: 2,
    eventKey: "seed-gate-run-proof-01",
    workItemRef: REF,
    runId: "seed",
    kind: "gate.run",
    writer: "verify",
    occurredAt: NOW_ISO,
    payload: {
      subject: "PROOF-01",
      leg: "candidate",
      candidate: headSha,
      tree: treeSha,
      command: ["bun", "test", "tests/behaviour/verify-gates-persistence.test.ts"],
      status: "PASS",
      counts: { selected: 1, executed: 1, passed: 1, failed: 0, skipped: 0 },
      durationMs: 1,
      environment: envFingerprint,
      evidence: ref,
    },
  };
  writeFileSync(eventsFile, `${JSON.stringify(opened)}\n${JSON.stringify(gateRun)}\n`, "utf8");
  return { ref };
};

type AdmissionRuntimeInput = {
  readonly readAdmission: (
    changeRef: string,
  ) => Promise<VerifyGatesAdmissionFacts> | VerifyGatesAdmissionFacts;
  readonly redactDiagnostics?: (text: string) => string;
};

type AdmissionRuntimeCounters = {
  readAdmission: number;
  slotAcquire: number;
  slotRelease: number;
  sleep: number;
  waitLines: number;
  runAggregate: number;
  capsule: number;
  recordRun: number;
  recordDiagnostics: number;
};

const makeAdmissionRuntime = (
  input: AdmissionRuntimeInput,
): {
  readonly runtime: VerifyCommandRuntime;
  readonly counters: AdmissionRuntimeCounters;
  readonly requests: readonly CapsuleProducerRequest[];
} => {
  const counters: AdmissionRuntimeCounters = {
    readAdmission: 0,
    slotAcquire: 0,
    slotRelease: 0,
    sleep: 0,
    waitLines: 0,
    runAggregate: 0,
    capsule: 0,
    recordRun: 0,
    recordDiagnostics: 0,
  };
  const requests: CapsuleProducerRequest[] = [];
  const base = combinedRuntime();
  const gates = base.gates;
  if (gates === undefined) throw new Error("the verify fixture is missing the gates runtime");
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
        runAggregate: async () => {
          counters.runAggregate += 1;
          return { ...PASSING_AGGREGATE, stdout: PASSING_AGGREGATE.stdout };
        },
        readLocalSuites: () => ["tests"],
        readHeadSha: async () => "a".repeat(40),
        readAdmission: async (changeRef: string) => {
          counters.readAdmission += 1;
          return await input.readAdmission(changeRef);
        },
        ...(input.redactDiagnostics === undefined
          ? {}
          : { redactDiagnostics: input.redactDiagnostics }),
        capsule: {
          append: (request: CapsuleProducerRequest) => {
            counters.capsule += 1;
            requests.push(request);
            return {
              ok: true as const,
              appended: true,
              sequence: counters.capsule,
              eventKey: request.eventKey,
            };
          },
        },
        recordRun: () => {
          counters.recordRun += 1;
        },
        recordDiagnostics: () => {
          counters.recordDiagnostics += 1;
        },
        maxConcurrentGateBatteries: 2,
        gateBatterySlots: {
          acquire: () => {
            counters.slotAcquire += 1;
            return {
              ok: true as const,
              slot: "slot-01",
              path: "slot-01",
              changeRef: "GH-657",
            };
          },
          release: () => {
            counters.slotRelease += 1;
          },
        },
        writeWaitLine: () => {
          counters.waitLines += 1;
        },
        sleep: async () => {
          counters.sleep += 1;
        },
        nowMs: () => Date.parse("2026-12-24T10:00:00.000Z"),
      },
    },
  };
  return { runtime, counters, requests };
};

const expectZeroAdmissionCounters = (env: {
  readonly counters: AdmissionRuntimeCounters;
  readonly requests: readonly CapsuleProducerRequest[];
}): void => {
  expect(env.counters.slotAcquire).toBe(0);
  expect(env.counters.slotRelease).toBe(0);
  expect(env.counters.sleep).toBe(0);
  expect(env.counters.waitLines).toBe(0);
  expect(env.counters.runAggregate).toBe(0);
  expect(env.counters.capsule).toBe(0);
  expect(env.counters.recordRun).toBe(0);
  expect(env.counters.recordDiagnostics).toBe(0);
  expect(env.requests).toEqual([]);
};

const expectBoundedAdmission = (admission: JsonRecord): void => {
  for (const text of stringsOf(admission)) {
    expect([...text].length).toBeLessThanOrEqual(FIELD_MAX);
  }
};

const ABSOLUTE_HOST_PATH = /(?:^|[\s'"(`])\/[A-Za-z0-9._-]+\/[^\s'"]*/u;

const hasAbsoluteHostPath = (text: string): boolean => ABSOLUTE_HOST_PATH.test(text);

const outputOf = (run: {
  readonly stdout: string;
  readonly stderr: string;
  readonly envelope?: JsonRecord;
}): string => `${run.stdout}\n${run.stderr}\n${JSON.stringify(run.envelope ?? {})}`;

type TaggedError = Error & Record<string, unknown>;

const taggedAdmissionFailure = (tag: string): TaggedError => {
  const error = new Error(`${tag} fact read failed`) as TaggedError;
  Object.assign(error, {
    factKind: tag,
    kind: tag,
    admissionFact: tag,
    admissionKind: tag,
    failingFact: tag,
    fact: tag,
    code: tag,
  });
  return error;
};

const findContractFile = (): string | undefined => {
  const changesRoot = join(ROOT, "doc/changes");
  if (!existsSync(changesRoot)) return undefined;
  for (const month of readdirSync(changesRoot)) {
    const monthDirectory = join(changesRoot, month);
    if (!statSync(monthDirectory).isDirectory()) continue;
    for (const entry of readdirSync(monthDirectory)) {
      if (!entry.includes("--GH-657--")) continue;
      const candidate = join(monthDirectory, entry, "chg-GH-657-contract.yaml");
      if (existsSync(candidate)) return candidate;
    }
  }
  return undefined;
};

const pathEntriesOf = (owner: JsonRecord): readonly unknown[] =>
  Array.isArray(owner.paths) ? owner.paths : [];

const phaseWritesAcceptancePath = (owner: JsonRecord): boolean =>
  pathEntriesOf(owner).some((entry) => {
    if (typeof entry === "string") return entry === ACCEPTANCE_PATH;
    const record = asRecord(entry);
    if (record?.path !== ACCEPTANCE_PATH) return false;
    return typeof record.edit === "string" && record.edit !== "read";
  });

const phaseDeclaresAcceptancePath = (owner: JsonRecord): boolean =>
  pathEntriesOf(owner).some((entry) => {
    if (typeof entry === "string") return entry === ACCEPTANCE_PATH;
    return asRecord(entry)?.path === ACCEPTANCE_PATH;
  });

const stepsOf = (phase: JsonRecord): readonly JsonRecord[] =>
  Array.isArray(phase.steps) ? phase.steps.filter(isRecord) : [];

const executorOf = (phase: JsonRecord): string =>
  typeof phase.executor === "string" ? phase.executor : "coder";

describe("GH-657 security acceptance carrier (AC-09..AC-13)", () => {
  test("AC-09 production refusal fixtures compose admission locally with zero transport calls and zero credential reads", async () => {
    // Required UNATTEMPTED proof refusal.
    {
      const { harness, spawns } = makeHarness({
        label: "gh657-ac-ac09-required",
        contractYaml: REQUIRED_CONTRACT_YAML,
      });
      try {
        const json = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
        expect(json.exitCode, json.stderr).toBe(1);
        expect(errorOf(json).code).toBe("verify.gates.failed");
        const admission = admissionOf(json);
        expect(admission.code).toBe("verify.gates.failed");
        const finding = findingsOf(admission)[0] ?? {};
        expect(finding).toMatchObject({
          kind: "evidence",
          code: "verify.gates.failed",
          identifier: "PROOF-01",
          status: "UNATTEMPTED",
        });
        expect(String(finding.remediation)).toBe(
          `jaiship obligation run ${REF} --leg candidate --id PROOF-01`,
        );
        expectSilentComposition(harness);
        expectZeroRefusalSideEffects(harness, spawns());
      } finally {
        harness.dispose();
      }
    }

    // Blocking out-of-scope path refusal.
    {
      const { harness, spawns } = makeHarness({ label: "gh657-ac-ac09-out-of-scope" });
      try {
        const relativePath = "packages/core/src/domain/elsewhere.ts";
        commitPath(harness, relativePath, "export const elsewhere = 1;\n");
        const json = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
        expect(json.exitCode, json.stderr).toBe(1);
        expect(errorOf(json).code).toBe("verify.gates.failed");
        const admission = admissionOf(json);
        expect(admission.code).toBe("verify.gates.failed");
        expect(findingsOf(admission)).toContainEqual(
          expect.objectContaining({
            kind: "paths",
            code: "change.paths.out-of-scope",
            status: "blocking",
          }),
        );
        expectSilentComposition(harness);
        expectZeroRefusalSideEffects(harness, spawns());
      } finally {
        harness.dispose();
      }
    }

    // Protected surface-map path refusal.
    {
      const protectedPath = "packages/core/src/contracts/probe.ts";
      const protectedContract = VG_PROD_DEFAULT_CONTRACT_YAML.replaceAll(
        '        - ".github/workflows/ci.yml"',
        `        - "${protectedPath}"`,
      );
      expect(protectedContract).not.toBe(VG_PROD_DEFAULT_CONTRACT_YAML);
      const { harness, spawns } = makeHarness({
        label: "gh657-ac-ac09-protected",
        contractYaml: protectedContract,
      });
      try {
        commitPath(harness, protectedPath, "export const probe = 1;\n");
        const json = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
        expect(json.exitCode, json.stderr).toBe(1);
        expect(errorOf(json).code).toBe("verify.gates.failed");
        const admission = admissionOf(json);
        expect(admission.code).toBe("verify.gates.failed");
        expect(findingsOf(admission)).toContainEqual(
          expect.objectContaining({
            kind: "paths",
            code: "change.map.protected",
            status: "blocking",
          }),
        );
        expectSilentComposition(harness);
        expectZeroRefusalSideEffects(harness, spawns());
      } finally {
        harness.dispose();
      }
    }

    // Unresolved head refusal.
    {
      const { harness, spawns } = makeHarness({ label: "gh657-ac-ac09-unresolved" });
      try {
        writeFileSync(
          join(harness.checkout, ".git", "HEAD"),
          "ref: refs/heads/nonexistent-branch\n",
          "utf8",
        );
        const json = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
        expect(json.exitCode, json.stderr).toBe(2);
        expect(errorOf(json).code).toBe("verify.gates.unavailable");
        const admission = admissionOf(json);
        expect(admission.code).toBe("verify.gates.unavailable");
        expect(JSON.stringify(admission).toLowerCase()).not.toContain("missing");
        expect(findingsOf(admission)).toContainEqual(
          expect.objectContaining({
            kind: "head",
            code: "verify.gates.unavailable",
            status: "unavailable",
          }),
        );
        expectSilentComposition(harness);
        expectZeroRefusalSideEffects(harness, spawns());
      } finally {
        harness.dispose();
      }
    }
  }, 60_000);

  test("AC-09 production admissible fixtures run the aggregate once with zero transport calls and zero credential reads", async () => {
    // change.paths.undeclared warning-only admission runs the aggregate once.
    {
      const warningContract = VG_PROD_DEFAULT_CONTRACT_YAML.replaceAll(
        '        - ".github/workflows/ci.yml"',
        '        - "packages/core/src/domain/"',
      );
      expect(warningContract).not.toBe(VG_PROD_DEFAULT_CONTRACT_YAML);
      const { harness, spawns } = makeHarness({
        label: "gh657-ac-ac09-warning",
        contractYaml: warningContract,
      });
      try {
        commitPath(harness, "packages/core/src/domain/probe.ts", "export const probe = 2;\n");
        const json = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
        expect(json.exitCode, json.stderr).toBe(0);
        expect(spawns()).toBe(1);
        expect(slotFilesOf(harness)).toEqual([]);
        expect(existsSync(diagnosticsPathOf(harness))).toBe(true);
        const parsed = JSON.parse(readFileSync(diagnosticsPathOf(harness), "utf8")) as {
          readonly state?: unknown;
        };
        expect(parsed.state).toBe("passed");
        expect(gateOutcomePayloadsOf(harness)).toHaveLength(1);
        expectSilentComposition(harness);
      } finally {
        harness.dispose();
      }
    }

    // Canonical default contract is admissible and runs the aggregate once.
    {
      const { harness, spawns } = makeHarness({ label: "gh657-ac-ac09-default" });
      try {
        const json = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
        expect(json.exitCode, json.stderr).toBe(0);
        expect(spawns()).toBe(1);
        expect(slotFilesOf(harness)).toEqual([]);
        expect(existsSync(diagnosticsPathOf(harness))).toBe(true);
        expect(gateOutcomePayloadsOf(harness)).toHaveLength(1);
        expectSilentComposition(harness);
      } finally {
        harness.dispose();
      }
    }
  }, 60_000);

  test("AC-08 production admission keeps unavailable-not-missing reads and absent-body proof findings silent", async () => {
    // Torn vault record is a read failure: unavailable, never missing.
    {
      const { harness, spawns } = makeHarness({
        label: "gh657-ac-ac08-torn",
        contractYaml: REQUIRED_CONTRACT_YAML,
      });
      try {
        seedCandidateGateRun(harness, "torn-record");
        const json = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
        expect(json.exitCode, json.stderr).toBe(2);
        expect(errorOf(json).code).toBe("verify.gates.unavailable");
        const admission = admissionOf(json);
        expect(admission.code).toBe("verify.gates.unavailable");
        expect(JSON.stringify(admission).toLowerCase()).not.toContain("missing");
        expect(findingsOf(admission)).toContainEqual(
          expect.objectContaining({
            kind: "evidence",
            code: "verify.gates.unavailable",
            status: "unavailable",
          }),
        );
        expectSilentComposition(harness);
        expectZeroRefusalSideEffects(harness, spawns());
      } finally {
        harness.dispose();
      }
    }

    // Absent evidence body is a proof finding under verify.gates.failed.
    {
      const { harness, spawns } = makeHarness({
        label: "gh657-ac-ac08-absent",
        contractYaml: REQUIRED_CONTRACT_YAML,
      });
      try {
        seedCandidateGateRun(harness, "absent-record");
        const json = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
        expect(json.exitCode, json.stderr).toBe(1);
        expect(errorOf(json).code).toBe("verify.gates.failed");
        const admission = admissionOf(json);
        expect(admission.code).toBe("verify.gates.failed");
        const proofFinding = findingsOf(admission).find(
          (finding) => finding.kind === "evidence" && finding.identifier === "PROOF-01",
        );
        expect(proofFinding).toBeDefined();
        expect(proofFinding).toMatchObject({
          kind: "evidence",
          code: "verify.gates.failed",
          identifier: "PROOF-01",
          status: "PASS",
        });
        expect(String(proofFinding?.remediation)).toBe(
          `jaiship obligation run ${REF} --leg candidate --id PROOF-01`,
        );
        expectSilentComposition(harness);
        expectZeroRefusalSideEffects(harness, spawns());
      } finally {
        harness.dispose();
      }
    }
  }, 60_000);

  test("AC-10 production unreadable events refusal scrubs absolute host paths from JSON and human output", async () => {
    const productionSecret = "GH657-PROD-PRIVACY-CANARY-8e4b2a";
    const { harness, spawns } = makeHarness({
      label: "gh657-ac-privacy",
      registeredSecrets: [productionSecret],
    });
    const eventsFile = eventsFileOf(harness);
    try {
      mkdirSync(dirname(eventsFile), { recursive: true });
      writeFileSync(eventsFile, "{}\n", "utf8");
      chmodSync(eventsFile, 0o000);
      const json = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(2);
      expect(errorOf(json).code).toBe("verify.gates.unavailable");
      expectSilentComposition(harness);
      expect(spawns()).toBe(0);
      const admission = admissionOf(json);
      expect(admission.code).toBe("verify.gates.unavailable");
      expect(admission.omittedFindings).toBe(0);
      expectBoundedAdmission(admission);
      const machineText = outputOf(json);
      expect(machineText).not.toContain(harness.checkout);
      expect(machineText).not.toContain(harness.host.hostRoot);
      expect(machineText).not.toContain(harness.host.home);
      expect(machineText).not.toContain(productionSecret);
      expect(hasAbsoluteHostPath(String(errorOf(json).summary))).toBe(false);
      expect(hasAbsoluteHostPath(JSON.stringify(admission))).toBe(false);
      expect(String(errorOf(json).summary)).toContain(`verify gates ${REF} --quality-gates`);

      const human = await harness.run(["verify", "gates", REF, "--quality-gates"]);
      expect(human.exitCode, human.stderr).toBe(2);
      const humanText = `${human.stdout}\n${human.stderr}`;
      expect(humanText).toContain("unavailable");
      expect(humanText).toContain(`verify gates ${REF} --quality-gates`);
      expect(humanText).not.toContain(harness.checkout);
      expect(humanText).not.toContain(harness.host.hostRoot);
      expect(humanText).not.toContain(harness.host.home);
      expect(humanText).not.toContain(productionSecret);
      expect(hasAbsoluteHostPath(humanText)).toBe(false);
    } finally {
      if (existsSync(eventsFile)) chmodSync(eventsFile, 0o600);
      harness.dispose();
    }
  }, 60_000);

  test("AC-10 throwing raw-error readAdmission with a redactor scrubs host roots and registered secrets in JSON and human output", async () => {
    const hostRoot = "/home/synthetic-gh657-acceptance-host";
    const checkoutRoot = `${hostRoot}/checkout`;
    const homeDirectory = "/home/synthetic-gh657-acceptance-home";
    const canaryValue = "GH657-ACCEPTANCE-SECRET-CANARY-7d9c1f";
    const rawMessage = `vault read failed at ${checkoutRoot}/doc/changes/events.jsonl under ${homeDirectory} with ${canaryValue}`;
    const redact = (text: string): string => {
      let out = text.split(canaryValue).join("[redacted]");
      out = out.split(checkoutRoot).join("<repo>");
      out = out.split(hostRoot).join("<state>");
      out = out.split(homeDirectory).join("~");
      return out;
    };
    const leaks = (text: string): boolean =>
      text.includes(hostRoot) ||
      text.includes(checkoutRoot) ||
      text.includes(homeDirectory) ||
      text.includes(canaryValue);
    const env = makeAdmissionRuntime({
      readAdmission: async () => {
        throw new Error(rawMessage);
      },
      redactDiagnostics: redact,
    });
    const machine = await runVerify(env.runtime, ["gates", "GH-657", "--quality-gates"]);
    expect(machine.exitCode).toBe(2);
    expect(errorOf(machine).code).toBe("verify.gates.unavailable");
    const summary = String(errorOf(machine).summary);
    expect(leaks(summary)).toBe(false);
    expect(summary).toContain("verify gates GH-657 --quality-gates");
    const admission = admissionOf(machine);
    expect(admission.code).toBe("verify.gates.unavailable");
    expect(leaks(JSON.stringify(admission))).toBe(false);
    expect(admission.omittedFindings).toBe(0);
    expect(findingsOf(admission).length).toBeLessThanOrEqual(ENTRY_LIMIT);
    expectBoundedAdmission(admission);
    expectZeroAdmissionCounters(env);

    const human = await runVerify(env.runtime, ["gates", "GH-657", "--quality-gates"], {
      json: false,
    });
    expect(human.exitCode).toBe(2);
    const humanText = `${human.stdout}\n${human.stderr}`;
    expect(leaks(humanText)).toBe(false);
    expect(humanText).toContain("unavailable");
    expect(humanText).toContain("verify gates GH-657 --quality-gates");
    expectZeroAdmissionCounters(env);
  }, 60_000);

  test("AC-10 throwing raw-error readAdmission without a redactor omits raw thrown text in favour of a bounded fact-kind phrase", async () => {
    const hostRoot = "/home/synthetic-gh657-acceptance-host";
    const checkoutRoot = `${hostRoot}/checkout`;
    const homeDirectory = "/home/synthetic-gh657-acceptance-home";
    const canaryValue = "GH657-ACCEPTANCE-SECRET-CANARY-7d9c1f";
    const rawMessage = `vault read failed at ${checkoutRoot}/doc/changes/events.jsonl under ${homeDirectory} with ${canaryValue}`;
    const leaks = (text: string): boolean =>
      text.includes(hostRoot) ||
      text.includes(checkoutRoot) ||
      text.includes(homeDirectory) ||
      text.includes(canaryValue) ||
      text.includes("vault read failed");
    const env = makeAdmissionRuntime({
      readAdmission: async () => {
        throw new Error(rawMessage);
      },
    });
    const machine = await runVerify(env.runtime, ["gates", "GH-657", "--quality-gates"]);
    expect(machine.exitCode).toBe(2);
    expect(errorOf(machine).code).toBe("verify.gates.unavailable");
    expect(leaks(machine.stdout)).toBe(false);
    expect(leaks(machine.stderr)).toBe(false);
    expect(leaks(JSON.stringify(machine.envelope ?? {}))).toBe(false);
    expect(String(errorOf(machine).summary)).toContain("unavailable");
    const admission = admissionOf(machine);
    expect(admission.code).toBe("verify.gates.unavailable");
    expect(findingsOf(admission)[0]).toMatchObject({
      kind: "evidence",
      code: "verify.gates.unavailable",
      status: "unavailable",
    });
    expectBoundedAdmission(admission);
    expectZeroAdmissionCounters(env);

    const human = await runVerify(env.runtime, ["gates", "GH-657", "--quality-gates"], {
      json: false,
    });
    expect(human.exitCode).toBe(2);
    expect(leaks(`${human.stdout}\n${human.stderr}`)).toBe(false);
    expectZeroAdmissionCounters(env);
  }, 60_000);

  test("AC-12 thrown readAdmission failures classify the finding kind by failing fact", async () => {
    const cases: readonly {
      readonly label: string;
      readonly makeError: () => Error;
      readonly expectedKind: string;
    }[] = [
      {
        label: "head",
        makeError: () => taggedAdmissionFailure("head"),
        expectedKind: "head",
      },
      {
        label: "paths",
        makeError: () => taggedAdmissionFailure("paths"),
        expectedKind: "paths",
      },
      {
        label: "evidence",
        makeError: () => taggedAdmissionFailure("evidence"),
        expectedKind: "evidence",
      },
      {
        label: "contract",
        makeError: () => taggedAdmissionFailure("contract"),
        expectedKind: "paths",
      },
      {
        label: "untagged",
        makeError: () => new Error("admission facts could not be read"),
        expectedKind: "evidence",
      },
    ];
    for (const entry of cases) {
      const env = makeAdmissionRuntime({
        readAdmission: async () => {
          throw entry.makeError();
        },
      });
      const result: Run = await runVerify(env.runtime, ["gates", "GH-657", "--quality-gates"]);
      expect(result.exitCode, entry.label).toBe(2);
      expect(errorOf(result).code).toBe("verify.gates.unavailable");
      const admission = admissionOf(result);
      expect(admission.code).toBe("verify.gates.unavailable");
      expect(admission.omittedFindings).toBe(0);
      const finding = findingsOf(admission)[0] ?? {};
      expect(finding.kind, entry.label).toBe(entry.expectedKind);
      expect(finding.status, entry.label).toBe("unavailable");
      expect(finding.code).toBe("verify.gates.unavailable");
      expectBoundedAdmission(admission);
      expectZeroAdmissionCounters(env);
    }
  }, 60_000);

  test("AC-11 a thrown evidence-vault read keeps unavailable classification for admission, post-run and dod/brief", async () => {
    const productionPath = join(ROOT, "packages/cli/src/production.ts");
    const harnessPath = join(ROOT, "tests/fixtures/verify-gates/production-composition.ts");
    type HostModule = typeof import("@delivery-os/adapters/host");
    type EvidenceVaultStore = ReturnType<typeof createNodeEvidenceVaultStore>;
    type EvidenceVaultShowRequest = Parameters<EvidenceVaultStore["show"]>[0];
    const loadedHost: HostModule = await import("@delivery-os/adapters/host");
    const realCreateNodeEvidenceVaultStore = loadedHost.createNodeEvidenceVaultStore;
    const actualHost: HostModule = { ...loadedHost };
    const originalProduction = await import(productionPath);
    let throwOnCall: number | undefined;
    let throwAfterSpawn = false;
    const DEFAULT_VAULT_THROW = "synthetic evidence vault read failure";
    let throwMessage = DEFAULT_VAULT_THROW;
    const wrappedHost: HostModule = {
      ...actualHost,
      createNodeEvidenceVaultStore: (
        options: Parameters<typeof createNodeEvidenceVaultStore>[0],
      ): EvidenceVaultStore => {
        const real = realCreateNodeEvidenceVaultStore(options);
        let calls = 0;
        return {
          ...real,
          show: (request: EvidenceVaultShowRequest) => {
            calls += 1;
            if (throwAfterSpawn || (throwOnCall !== undefined && calls === throwOnCall)) {
              throw new Error(throwMessage);
            }
            return real.show(request);
          },
        };
      },
    };
    const fixtureQuery = "gh657-vault-fixture";
    mock.module("@delivery-os/adapters/host", () => wrappedHost);
    const freshProduction = await import(`${productionPath}?${fixtureQuery}`);
    mock.module(productionPath, () => freshProduction);
    const freshHarness: typeof import("../fixtures/verify-gates/production-composition") =
      await import(`${harnessPath}?${fixtureQuery}`);
    try {
      const newHarness = (
        label: string,
        onSpawn?: () => void,
        registeredSecrets?: readonly string[],
      ): { readonly harness: ProdHarness; readonly spawns: () => number } => {
        let spawns = 0;
        const harness = freshHarness.createVerifyGatesProductionHarness({
          label,
          packageJson: { scripts: { check: "bun test" } },
          configYaml: QUALITY_CONFIG_YAML,
          contractYaml: REQUIRED_CONTRACT_YAML,
          ...(registeredSecrets === undefined ? {} : { registeredSecrets }),
          spawnRunner: async () => {
            spawns += 1;
            onSpawn?.();
            return { ...PASSING_AGGREGATE, stdout: PASSING_AGGREGATE.stdout };
          },
        });
        return { harness, spawns: () => spawns };
      };

      // Admission seam: the thrown vault read is evidence unavailable, never
      // missing, with zero slot, wait, spawn and green side effects.
      {
        throwOnCall = 1;
        const { harness, spawns } = newHarness("gh657-ac-ac11-admission");
        try {
          seedCandidateGateRun(harness, "fresh");
          const json = await harness.run(["--json", "verify", "gates", REF, "--quality-gates"]);
          expect(json.exitCode, json.stderr).toBe(2);
          expect(errorOf(json).code).toBe("verify.gates.unavailable");
          const admission = admissionOf(json);
          expect(admission.code).toBe("verify.gates.unavailable");
          expect(JSON.stringify(admission).toLowerCase()).not.toContain("missing");
          expect(findingsOf(admission)).toContainEqual(
            expect.objectContaining({
              kind: "evidence",
              code: "verify.gates.unavailable",
              status: "unavailable",
            }),
          );
          expectZeroRefusalSideEffects(harness, spawns());
        } finally {
          harness.dispose();
        }
      }

      // Post-run readExecutionEvidence: the thrown vault read keeps the
      // unavailable classification instead of a missing/failed proof finding,
      // and a seeded absolute host path plus registered secret in the thrown
      // text never leaks through error.summary or detail in JSON or human output.
      {
        const postRunValue = "GH657-POSTRUN-PRIVACY-CANARY-4a7d9e2b";
        const assertClean = (text: string, seededPath: string): void => {
          expect(text).not.toContain(seededPath);
          expect(text).not.toContain(postRunValue);
          expect(hasAbsoluteHostPath(text)).toBe(false);
        };
        const runPostRun = async (label: string, argv: readonly string[]): Promise<void> => {
          throwOnCall = undefined;
          throwAfterSpawn = false;
          throwMessage = DEFAULT_VAULT_THROW;
          const { harness, spawns } = newHarness(label, () => {
            throwAfterSpawn = true;
          }, [postRunValue]);
          try {
            seedCandidateGateRun(harness, "fresh");
            const seededPath = `${harness.checkout}/doc/changes/events.jsonl`;
            throwMessage = `vault read failed at ${seededPath} with ${postRunValue}`;
            const result = await harness.run(argv);
            expect(result.exitCode, result.stderr).toBe(2);
            const text = outputOf(result);
            expect(spawns()).toBe(1);
            expect(slotFilesOf(harness)).toEqual([]);
            expect(gateOutcomePayloadsOf(harness)).toEqual([]);
            if (argv.includes("--json")) {
              expect(errorOf(result).code).toBe("verify.gates.unavailable");
              const summary = String(errorOf(result).summary);
              expect(summary.toLowerCase()).not.toContain("missing");
              assertClean(summary, seededPath);
              const detail = JSON.stringify(errorOf(result).detail ?? {});
              assertClean(detail, seededPath);
              expect(text).not.toContain('"verify.gates.failed"');
              assertClean(text, seededPath);
            } else {
              expect(text).toContain("unavailable");
              expect(text).toContain(`verify gates ${REF} --quality-gates`);
              assertClean(text, seededPath);
            }
          } finally {
            throwMessage = DEFAULT_VAULT_THROW;
            throwAfterSpawn = false;
            harness.dispose();
          }
        };
        await runPostRun("gh657-ac-ac11-post-run-json", [
          "--json",
          "verify",
          "gates",
          REF,
          "--quality-gates",
        ]);
        await runPostRun("gh657-ac-ac11-post-run-human", [
          "verify",
          "gates",
          REF,
          "--quality-gates",
        ]);
      }

      // Brief definition-of-done preserves the unavailable classification
      // instead of reporting missing evidence.
      {
        throwOnCall = 1;
        throwAfterSpawn = false;
        const { harness } = newHarness("gh657-ac-ac11-brief");
        try {
          seedCandidateGateRun(harness, "fresh");
          const brief = await harness.run(["--json", "brief", "change", REF]);
          expect(brief.exitCode, brief.stderr).toBe(2);
          expect(errorOf(brief).code).toBe("verify.gates.unavailable");
          const briefText = outputOf(brief);
          expect(briefText.toLowerCase()).not.toContain("missing evidence body");
          expect(briefText).not.toContain('"verify.gates.failed"');
        } finally {
          harness.dispose();
        }
      }

      // Workflow definition-of-done guard preserves the unavailable
      // classification instead of reporting missing evidence.
      {
        throwOnCall = 1;
        throwAfterSpawn = false;
        const { harness } = newHarness("gh657-ac-ac11-workflow");
        try {
          seedCandidateGateRun(harness, "fresh");
          const workflow = await harness.run(["--json", "workflow", "status", REF]);
          expect(workflow.exitCode, workflow.stderr).toBe(2);
          expect(errorOf(workflow).code).toBe("verify.gates.unavailable");
          const workflowText = outputOf(workflow);
          expect(workflowText.toLowerCase()).not.toContain("missing evidence body");
          expect(workflowText).not.toContain('"verify.gates.failed"');
        } finally {
          harness.dispose();
        }
      }
    } finally {
      throwOnCall = undefined;
      mock.module(productionPath, () => originalProduction);
      mock.module("@delivery-os/adapters/host", () => actualHost);
    }
  }, 120_000);

  test("AC-13 PH-01 is the acceptance-author phase first in order and authors the declared carrier", () => {
    const contractFile = findContractFile();
    expect(contractFile, "the GH-657 contract file is present").toBeDefined();
    if (contractFile === undefined) return;
    const parsed = asRecord(parse(readFileSync(contractFile, "utf8")));
    expect(parsed).toBeDefined();
    if (parsed === undefined) return;
    const flags = asRecord(parsed.flags);
    const active = Array.isArray(flags?.active) ? flags.active : [];
    expect(active).toContain("security");

    const work = asRecord(parsed.work);
    const phases = Array.isArray(work?.phases) ? work.phases.filter(isRecord) : [];
    expect(phases.length).toBeGreaterThan(0);
    const ids = phases.map((phase) => String(phase.id));
    expect(ids[0]).toBe("PH-01");
    expect([...ids].sort()).toEqual(ids);
    const phase01 = phases[0];
    expect(phase01).toBeDefined();
    if (phase01 === undefined) return;
    expect(phase01.executor).toBe("acceptance-author");
    expect(Array.isArray(phase01.dependsOn) ? phase01.dependsOn : []).toEqual([]);
    expect(phaseDeclaresAcceptancePath(phase01)).toBe(true);
    expect(
      pathEntriesOf(phase01).some((entry) => {
        const record = asRecord(entry);
        return record?.path === ACCEPTANCE_PATH && record.edit === "add";
      }),
    ).toBe(true);
    const acceptanceStep = stepsOf(phase01).find((step) => step.id === "PH-01-S04");
    expect(acceptanceStep).toBeDefined();
    if (acceptanceStep === undefined) return;
    expect(
      pathEntriesOf(acceptanceStep).some((entry) => {
        const record = asRecord(entry);
        return record?.path === ACCEPTANCE_PATH && record.edit === "add";
      }),
    ).toBe(true);

    const dependsOnOf = (phase: JsonRecord): readonly string[] =>
      Array.isArray(phase.dependsOn) ? phase.dependsOn.map(String) : [];
    const reachesPhase01 = (id: string, seen = new Set<string>()): boolean => {
      if (id === "PH-01") return true;
      if (seen.has(id)) return false;
      seen.add(id);
      const phase = phases.find((entry) => String(entry.id) === id);
      if (phase === undefined) return false;
      return dependsOnOf(phase).some((dependency) => reachesPhase01(dependency, seen));
    };
    for (const id of ["PH-02", "PH-04"]) {
      expect(ids, `phase ${id} is declared`).toContain(id);
    }
    const coderPhases = phases.filter((phase) => executorOf(phase) === "coder");
    expect(coderPhases.length).toBeGreaterThan(0);
    expect(coderPhases.map((phase) => String(phase.id))).toEqual(
      expect.arrayContaining(["PH-02", "PH-04"]),
    );
    for (const phase of coderPhases) {
      const id = String(phase.id);
      expect(reachesPhase01(id), `coder phase ${id} depends on PH-01`).toBe(true);
    }
    for (const phase of phases.slice(1)) {
      const id = String(phase.id);
      expect(reachesPhase01(id), `phase ${id} depends on PH-01 transitively`).toBe(true);
      expect(
        phaseWritesAcceptancePath(phase),
        `phase ${id} must not edit the declared acceptance path`,
      ).toBe(false);
      for (const step of stepsOf(phase)) {
        expect(
          phaseWritesAcceptancePath(step),
          `step ${String(step.id)} must not edit the declared acceptance path`,
        ).toBe(false);
      }
    }

    const proofs = asRecord(parsed.proofs);
    const tests = Array.isArray(proofs?.tests) ? proofs.tests.filter(isRecord) : [];
    const carrierTest = tests.find((entry) => entry.path === ACCEPTANCE_PATH);
    expect(carrierTest).toBeDefined();
    if (carrierTest !== undefined) expect(carrierTest.id).toBe("TC-16");

    const commands = Array.isArray(work?.commands) ? work.commands.filter(isRecord) : [];
    for (const command of commands) {
      const spec = asRecord(command.spec);
      const argv = Array.isArray(spec?.argv) ? spec.argv.map(String) : [];
      expect(
        argv.some((token) => token.includes(ACCEPTANCE_PATH)),
        `command vector ${String(command.name)} must not cite the absent carrier`,
      ).toBe(false);
    }
  }, 30_000);
});
