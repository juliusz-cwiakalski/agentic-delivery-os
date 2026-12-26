/**
 * TC-VGATES-071 / TC-VGATES-072 — the shipped production verify-gates
 * composition persists the record the handler computes: exactly one fenced,
 * post-append-verified `merge.gate-verification` record per full battery
 * evaluation, with the report byte-identical to the pre-change captured
 * goldens (the append is silent), the append-fault negative control classified
 * and never consumable on a FRESH STORE ROOT (DoR minor finding: on the first
 * arm's already-persisted store the existing record would satisfy the
 * envelope), and the counting posture: one per evaluation on repeat and
 * member arms, nothing on the narrowed-scope or configuration refusals.
 *
 * This suite exercises the code the delivered injected-seam proofs route
 * around: the runtime under test is the one the shipped `createProductionComposer`
 * composes, seams and defaults included. TC-MERGE-005/006 remain the
 * handler-level authority and are not re-run here.
 */
import { describe, expect, mock, test } from "bun:test";
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { createVerifyCommandDefinition } from "../../packages/cli/src/commands/verify";
import type { CommandProgram } from "../../packages/cli/src/index";
import { runCli } from "../../packages/cli/src/index";
import { projectExitCode } from "../../packages/cli/src/projection";
import {
  CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
  type CapsuleProducerPort,
  type CapsuleProducerRequest,
  ERROR_TABLE,
  type HarnessSpawnRunner,
  MERGE_GATE_VERIFICATION_SCHEMA,
  QUALITY_GATES_BOUND_CONFIG_KEY,
  QUALITY_GATES_DIAGNOSTICS_FILE_NAME,
  QUALITY_GATES_DIAGNOSTICS_SCHEMA_ID,
  QUALITY_GATES_RUNS_FILE_NAME,
  QUALITY_GATES_RUNS_SCHEMA_ID,
  SYSTEMIC_BASE_FAILURE_CONFIRM_TIMEOUT_MS,
  SYSTEMIC_BASE_FAILURE_EVIDENCE_TTL_MS,
  SYSTEMIC_BASE_FAILURE_FILE_NAME,
  SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES,
  SYSTEMIC_BASE_FAILURE_SCHEMA_ID,
  type StateStorePort,
  type SystemicBaseFailureEntry,
  VERIFY_GATES_MAX_CITATION_NAMES,
  GATE_BATTERY_RUNS_FILE_NAME,
  GATE_BATTERY_RUN_SCHEMA_ID,
  type GateBatteryProcessTreeIdentity,
  type GateBatteryRunLedgerPort,
  type GateBatteryRunRecord,
  type GateBatterySlotPort,
} from "../../packages/core/src/contracts/index";
import { createGateBatterySlotStore } from "../../packages/adapters/src/file/gate-battery-slots";
import { createNodeEvidenceVaultStore } from "../../packages/adapters/src/host/evidence-vault";
import {
  evidenceVaultRules,
  obligationEnvironmentFingerprint,
} from "../../packages/core/src/domain/index";
import { payloadFieldViolations } from "../../packages/core/src/domain/capsule";
import { resolveMergeGateSet } from "../../packages/core/src/domain/merge-gate-set";
import {
  parseQualityGatesDiagnostics,
  parseQualityGatesRunDurations,
  serializeQualityGatesRunRecord,
} from "../../packages/core/src/domain/verify-gates";
import {
  appendMergeGateVerification,
  readMergeGateVerifications,
  readMergeTransactions,
  readMergeWaivers,
} from "../../packages/core/src/state/index";
import { API_MEMBER, WEB_MEMBER } from "../fixtures/cross-repository/constants";
import {
  declaredMember,
  greenMemberReads,
  landingObservation,
  memberGatesRuntime,
  reviewObservation,
} from "../fixtures/cross-repository/facts";
import { makeAuditStore, removeRoot } from "../fixtures/state/harness";
import { combinedRuntime, runVerify } from "../fixtures/verify-gates/cases/harness";
import { createNoNetworkGuard } from "../fixtures/verify-gates/cases/network-guard";
import {
  createVerifyGatesProductionHarness,
  normalizeProductionBytes,
  systemicBaseFailureStoreForRehearsal,
  type VerifyGatesProductionHarness,
  VG_PROD_DEFAULT_CONTRACT_YAML,
  VG_PROD_REF,
} from "../fixtures/verify-gates/production-composition";
import { git } from "../fixtures/projects/temp-repos";
import {
  declaredRead,
  invalidRead,
  narrowedJob01Map,
} from "../fixtures/verify-gates/suite-map/cases";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";
import { guardStore, type VerifyCallRecorder } from "./verify-support";

const ROOT = process.cwd();
const PRODUCTION_GOLDEN = join(ROOT, "tests/fixtures/verify-gates/golden/production-success.json");

type CapturedRun = { readonly exitCode: number; readonly stdout: string; readonly stderr: string };
type ProductionGolden = {
  readonly machine: CapturedRun;
  readonly human: CapturedRun;
};

const rowExit = (code: string): number => {
  const row = ERROR_TABLE.find((entry) => entry.code === code);
  if (row === undefined) throw new Error(`no declared row for ${code}`);
  return projectExitCode(row.projectionClass);
};

const errorOf = (run: { envelope?: Record<string, unknown> }): Record<string, unknown> =>
  (run.envelope?.error as Record<string, unknown> | undefined) ?? {};

const failureReportOf = (run: {
  readonly envelope?: Record<string, unknown>;
}): Record<string, unknown> | undefined => {
  const detail = run.envelope?.detail as { readonly report?: Record<string, unknown> } | undefined;
  return detail?.report;
};

/** The real fenced append over one fixture store, counting every seam call. */
const countedRealAppend =
  (store: ReturnType<typeof makeAuditStore>["store"], counter: { value: number }) =>
  (
    record: Parameters<typeof appendMergeGateVerification>[1]["record"],
  ):
    | {
        readonly ok: true;
      }
    | {
        readonly ok: false;
        readonly code: string;
      } => {
    counter.value += 1;
    const appended = appendMergeGateVerification(store, {
      record,
      fenceToken: `vg-persistence-${String(counter.value)}`,
    });
    return appended.ok ? { ok: true } : { ok: false, code: appended.error.code };
  };

/** A recording capsule producer port (counts without changing behaviour). */
const recordingCapsule = (): {
  readonly port: CapsuleProducerPort;
  readonly requests: CapsuleProducerRequest[];
} => {
  const requests: CapsuleProducerRequest[] = [];
  let sequence = 0;
  return {
    requests,
    port: {
      append: (request) => {
        requests.push(request);
        sequence += 1;
        return { ok: true, appended: true, sequence, eventKey: request.eventKey };
      },
    },
  };
};

describe("TC-VGATES-071 the shipped composition persists one fenced record with a byte-identical report", () => {
  test("verify gates exits 0 with the captured bytes and the ledger gains exactly one record", async () => {
    const guard = createNoNetworkGuard();
    const recorder: VerifyCallRecorder = { calls: [] };
    const harness = createVerifyGatesProductionHarness({
      label: "gh388-persistence-primary",
      stateStoreWrap: (inner) => guardStore(inner, recorder, { throwOnMutation: false }).store,
    });
    try {
      const json = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(json.exitCode, json.stderr).toBe(0);
      // The append is silent (DEC-3, NFR-2): the machine bytes equal the
      // pre-change captured golden — a 0-byte delta, never a regeneration.
      const golden = JSON.parse(readFileSync(PRODUCTION_GOLDEN, "utf8")) as ProductionGolden;
      const identity = {
        headSha: harness.headSha,
        checkout: harness.checkout,
        hostRoot: harness.host.hostRoot,
      };
      expect(normalizeProductionBytes(json.stdout, identity)).toBe(golden.machine.stdout);
      expect(json.envelope?.data).toBeDefined();

      // Exactly one record for this evaluation: schema, key, identity, payload
      // members asserted exactly against the delivered record contract (DM-1,
      // EVT-1). The fence snapshot is taken at this run's boundary.
      const callsAfterFirstRun = [...recorder.calls];
      const read = readMergeGateVerifications(harness.store, VG_PROD_REF);
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.records).toHaveLength(1);
      const record = read.records[0];
      expect(record?.schema).toBe(MERGE_GATE_VERIFICATION_SCHEMA);
      expect(record?.changeRef).toBe(VG_PROD_REF);
      expect(record?.headSha).toBe(harness.headSha);
      // The production composition reads the system clock by delivered design
      // (the clock fact is production-omitted), so the persisted instant is
      // the handler's observation time; the fixed-instant determinism rides
      // the fixture-runtime arms (TC-MERGE-005's fixed seam clock). The
      // instant itself is never an output byte (the append is silent).
      expect(Number.isNaN(Date.parse(record?.verifiedAt ?? "invalid"))).toBe(false);
      const resolved = resolveMergeGateSet(undefined);
      if (!resolved.ok) throw new Error("the shipped default gate set must resolve");
      // Total identity equality: schema version plus the full shipped-default
      // id sequence, order included (F-3, DM-2).
      expect(record?.gateSet).toEqual({
        schemaVersion: resolved.value.schemaVersion,
        ids: [...resolved.value.ids],
      });
      expect(record?.gateSet.ids).toHaveLength(6);
      // Five per-gate verdicts in battery order, with bounded citations.
      expect(record?.gates.map((gate) => gate.id)).toEqual(
        resolved.value.batteryEntries.map((entry) => entry.id),
      );
      for (const gate of record?.gates ?? []) {
        expect(gate.verdict).toBe("pass");
        expect(gate.citation.identity.changeRef).toBe(VG_PROD_REF);
        for (const list of gate.citation.names) {
          expect(list.values.length + list.omitted).toBeLessThanOrEqual(
            VERIFY_GATES_MAX_CITATION_NAMES,
          );
        }
      }
      // The observed tracker posture: no owner-attention labels on the fixture
      // work item, and no label list carried (the delivered posture shape).
      expect(record?.trackerPosture).toEqual({ labels: [], ownerLabels: [] });

      // Fence discipline ran over the real store: read-before, fence acquired,
      // append, post-append verified read, fence released — in that order.
      const firstAcquire = callsAfterFirstRun.indexOf("acquireFence");
      const firstAppend = callsAfterFirstRun.indexOf("append");
      const releaseAfter = callsAfterFirstRun.indexOf("releaseFence", firstAppend);
      const postAppendRead = callsAfterFirstRun.findIndex(
        (call, index) => call === "readRecords" && index > firstAppend,
      );
      expect(firstAcquire).toBeGreaterThan(-1);
      expect(firstAppend).toBeGreaterThan(firstAcquire);
      expect(postAppendRead).toBeGreaterThan(firstAppend);
      expect(releaseAfter).toBeGreaterThan(postAppendRead);
      const storeCalls = callsAfterFirstRun.filter((call) => call !== "read");
      expect(storeCalls).not.toContain("replaceDocument");
      expect(storeCalls).not.toContain("repairTornTail");
      expect(storeCalls).not.toContain("salvage");

      // Capsule posture as delivered (NG-5): the shipped production
      // composition wires no capsule producer port, so the envelope carries
      // no capsule disclosure and no capsule append occurs on this path.
      const data = json.envelope?.data as Record<string, unknown> | undefined;
      expect(Object.hasOwn(data ?? {}, "capsule")).toBe(false);

      // The human run reports the same bytes and appends exactly one more
      // record of the same shape (per-evaluation counting; the repeat posture
      // is TC-VGATES-072's first arm at the production layer too).
      const human = await harness.run(["verify", "gates", VG_PROD_REF]);
      expect(human.exitCode, human.stderr).toBe(0);
      expect(normalizeProductionBytes(human.stdout, identity)).toBe(golden.human.stdout);
      const afterSecond = readMergeGateVerifications(harness.store, VG_PROD_REF);
      expect(afterSecond.ok && afterSecond.records).toHaveLength(2);
      const secondRecord = afterSecond.ok ? afterSecond.records[1] : undefined;
      expect(secondRecord?.headSha).toBe(harness.headSha);
      expect(secondRecord?.gateSet).toEqual(record?.gateSet);

      // No landing-side mutation rode the verification runs.
      const transactions = readMergeTransactions(harness.store, VG_PROD_REF);
      expect(transactions.ok && transactions.records).toEqual([]);
      const waivers = readMergeWaivers(harness.store, VG_PROD_REF);
      expect(waivers.ok && waivers.records).toEqual([]);
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
      harness.dispose();
    }
  }, 30_000);

  test("the append-fault negative control on a FRESH STORE ROOT is classified and never consumable", async () => {
    const guard = createNoNetworkGuard();
    // DoR minor finding (TC-VGATES-071 steps 6-7): the negative control
    // rebuilds the harness on a FRESH STORE ROOT — a new harness instance owns
    // a new temp state location, so the already-persisted record of the first
    // arm can never satisfy the merge envelope here. The freshness of the
    // root is asserted before the faulted run.
    const failingAppend = (base: StateStorePort): StateStorePort => ({
      ...base,
      append: () => ({
        ok: false as const,
        error: {
          kind: "state" as const,
          code: "state.write.failed" as const,
          consequence: "not_landed" as const,
          location: { path: "synthetic-store" },
        },
      }),
    });
    const harness = createVerifyGatesProductionHarness({
      label: "gh388-persistence-append-fault",
      stateStoreWrap: failingAppend,
    });
    try {
      const before = readMergeGateVerifications(harness.store, VG_PROD_REF);
      expect(before.ok && before.records).toEqual([]);
      const run = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      // Classified state failure at its declared exit — never silence, never
      // a green exit (DM-3, RSK-5).
      expect(run.exitCode).toBe(rowExit("state.write.failed"));
      expect(run.exitCode).toBe(2);
      const error = errorOf(run);
      expect(error.code).toBe("state.write.failed");
      expect(error.category).toBe("transient");
      expect(String(error.summary ?? "")).not.toContain("fallback.internal");
      // The faulted append left no consumable record, and the follow-on merge
      // refuses state-unverified (the failed append is never evidence).
      const after = readMergeGateVerifications(harness.store, VG_PROD_REF);
      expect(after.ok && after.records).toEqual([]);
      const merge = await harness.run(["--json", "merge", VG_PROD_REF]);
      expect(merge.exitCode).toBe(rowExit("merge.state-unverified"));
      expect(errorOf(merge).code).toBe("merge.state-unverified");
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
      harness.dispose();
    }
  }, 30_000);
});

describe("TC-VGATES-072 counting: one record per non-refused evaluation, none on refusals", () => {
  test("repeat production runs append exactly one more record each", async () => {
    const guard = createNoNetworkGuard();
    const harness = createVerifyGatesProductionHarness({
      label: "gh388-persistence-repeat",
    });
    try {
      const first = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(first.exitCode).toBe(0);
      const afterFirst = readMergeGateVerifications(harness.store, VG_PROD_REF);
      expect(afterFirst.ok && afterFirst.records).toHaveLength(1);
      const second = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      expect(second.exitCode).toBe(0);
      const afterSecond = readMergeGateVerifications(harness.store, VG_PROD_REF);
      expect(afterSecond.ok && afterSecond.records).toHaveLength(2);
      // The ledger only ever grew by appends: the newest record wins, the
      // delivered read tolerance is untouched.
      expect(guard.calls).toEqual([]);
    } finally {
      guard.restore();
      harness.dispose();
    }
  }, 30_000);

  test("the member evaluation appends exactly one member-projected record and one capsule event", async () => {
    const fixture = makeAuditStore("vg-persistence-member");
    try {
      const counter = { value: 0 };
      const append = countedRealAppend(fixture.store, counter);
      const capsule = recordingCapsule();
      const runtime = memberGatesRuntime({
        members: [
          declaredMember(API_MEMBER, { gates: ["ci-green", "push-parity", "owner-gate"] }),
          declaredMember(WEB_MEMBER, { gates: ["ci-green", "push-parity"] }),
        ],
        reads: {
          [API_MEMBER.cloneKey]: greenMemberReads(API_MEMBER),
          [WEB_MEMBER.cloneKey]: greenMemberReads(WEB_MEMBER),
        },
        landings: [landingObservation(API_MEMBER, false), landingObservation(WEB_MEMBER, false)],
        reviews: [reviewObservation(API_MEMBER, ["pass"]), reviewObservation(WEB_MEMBER, ["pass"])],
      });
      const gates = runtime.gates;
      if (gates === undefined) throw new Error("member runtime is missing the gates member");
      const result = await runVerify(
        { ...runtime, gates: { ...gates, appendVerification: append, capsule: capsule.port } },
        ["gates", "GH-310"],
      );
      expect(result.exitCode).toBe(0);
      expect(counter.value).toBe(1);
      expect(capsule.requests).toHaveLength(1);
      const read = readMergeGateVerifications(fixture.store, "GH-310");
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.records).toHaveLength(1);
      const record = read.records[0];
      // The member-projected delivered shape: the member discriminator is
      // dropped, order and count preserved; each verdict carries exactly the
      // four ledger members.
      expect(record?.gates.length).toBeGreaterThan(0);
      for (const gate of record?.gates ?? []) {
        expect(Object.keys(gate).sort()).toEqual(["citation", "id", "reason", "verdict"]);
      }
      // The record append precedes the capsule event on the delivered path.
      const resolved = resolveMergeGateSet(undefined);
      if (!resolved.ok) throw new Error("the shipped default gate set must resolve");
      expect(record?.gateSet.ids).toEqual([...resolved.value.ids]);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("a narrowed-scope refusal appends neither record nor capsule event", async () => {
    const fixture = makeAuditStore("vg-persistence-narrowed");
    try {
      const counter = { value: 0 };
      const append = countedRealAppend(fixture.store, counter);
      const capsule = recordingCapsule();
      const result = await runVerify(
        combinedRuntime({
          suiteMap: declaredRead(narrowedJob01Map()),
          appendVerification: append,
          capsule: capsule.port,
        }),
        ["gates", "GH-178"],
      );
      expect(result.exitCode).toBe(1);
      expect(errorOf(result).code).toBe("verify.narrowed-scope");
      expect(counter.value).toBe(0);
      expect(capsule.requests).toHaveLength(0);
      const read = readMergeGateVerifications(fixture.store, "GH-178");
      expect(read.ok && read.records).toEqual([]);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);

  test("a configuration refusal that precedes evaluation appends nothing", async () => {
    const fixture = makeAuditStore("vg-persistence-config");
    try {
      const counter = { value: 0 };
      const append = countedRealAppend(fixture.store, counter);
      const capsule = recordingCapsule();
      const result = await runVerify(
        combinedRuntime({
          suiteMap: () => invalidRead("persistence config arm"),
          appendVerification: append,
          capsule: capsule.port,
        }),
        ["gates", "GH-178"],
      );
      expect(result.exitCode).toBe(1);
      expect(errorOf(result).code).toBe("config.value.invalid");
      expect(counter.value).toBe(0);
      expect(capsule.requests).toHaveLength(0);
      const read = readMergeGateVerifications(fixture.store, "GH-178");
      expect(read.ok && read.records).toEqual([]);
    } finally {
      removeRoot(fixture.root);
    }
  }, 30_000);
});

describe("TC-08 the shipped composition persists the request asserted source head", () => {
  test("a resolved full-hex asserted source head is the appended record head", async () => {
    const guard = createNoNetworkGuard();
    const harness = createVerifyGatesProductionHarness({ label: "gh493-vg-head-binding" });
    try {
      const asserted = "b".repeat(40);
      harness.setReply((url) => {
        if (/\/pulls\/388$/u.test(url)) {
          return {
            status: 200,
            body: {
              number: 388,
              state: "open",
              head: { ref: harness.branch, sha: asserted },
              base: { ref: "main-tools" },
              commits: 1,
              changed_files: 1,
              mergeable: true,
              mergeable_state: "clean",
            },
          };
        }
        return harness.defaultReply(url);
      });
      const json = await harness.run(["--json", "verify", "gates", VG_PROD_REF]);
      // The asserted head is distinct from the local checkout head, so the
      // parity gate reports a negative verdict; the append still happens before
      // the verdict and carries the asserted head.
      expect(json.exitCode, json.stderr).toBe(1);
      const read = readMergeGateVerifications(harness.store, VG_PROD_REF);
      expect(read.ok).toBe(true);
      if (!read.ok) return;
      expect(read.records.at(-1)?.headSha).toBe(asserted);
    } finally {
      harness.dispose();
      guard.restore();
    }
  }, 30_000);
});

describe("GH-517 TC-02 the lifecycle quality-gates recorder", () => {
  const run = async (
    argv: readonly string[],
    runtime: Parameters<typeof createVerifyCommandDefinition>[0],
  ): Promise<{
    readonly exitCode: number;
    readonly envelope?: Record<string, unknown>;
  }> => {
    const stdout = bufferSink();
    const stderr = bufferSink();
    const definition = createVerifyCommandDefinition(runtime);
    const program: CommandProgram = { commands: { verify: definition } };
    const exitCode = await runCli(
      ["--json", ...argv],
      { stdout, stderr },
      {
        brand: SYNTHETIC_BRAND,
        clock: { now: () => 1 },
        newRunId: () => "run-quality-gates",
        secrets: [],
        program,
      },
    );
    const text = stdout.value.trim();
    return {
      exitCode,
      ...(text.length === 0 ? {} : { envelope: JSON.parse(text) as Record<string, unknown> }),
    };
  };

  const recorder = () => {
    const requests: CapsuleProducerRequest[] = [];
    const capsule: CapsuleProducerPort = {
      append: (request) => {
        requests.push(request);
        return { ok: true, appended: true, sequence: requests.length, eventKey: request.eventKey };
      },
    };
    return { capsule, requests };
  };

  const runHuman = async (
    argv: readonly string[],
    runtime: Parameters<typeof createVerifyCommandDefinition>[0],
    options: {
      readonly overrideHumanText?: () => string | undefined;
    } = {},
  ): Promise<{ readonly exitCode: number; readonly stdout: string; readonly stderr: string }> => {
    const stdout = bufferSink();
    const stderr = bufferSink();
    const definition = createVerifyCommandDefinition(runtime);
    const program: CommandProgram = {
      commands: {
        verify:
          options.overrideHumanText === undefined
            ? definition
            : { ...definition, humanText: options.overrideHumanText },
      },
    };
    const exitCode = await runCli(
      argv,
      { stdout, stderr },
      {
        brand: SYNTHETIC_BRAND,
        clock: { now: () => 1 },
        newRunId: () => "run-quality-gates",
        secrets: [],
        program,
      },
    );
    return { exitCode, stdout: stdout.value, stderr: stderr.value };
  };

  const qualityRuntime = (
    capsule: CapsuleProducerPort,
    reads: { lifecycle: number; provider: number; verification: number },
    overrides: {
      readonly readAggregateCommand?: () =>
        | {
            readonly ok: true;
            readonly file: string;
            readonly args: readonly string[];
            readonly cwd: string;
            readonly steps?: readonly string[];
          }
        | { readonly ok: false; readonly code: string; readonly detail?: string };
      readonly runAggregate?: (
        command: {
          readonly file: string;
          readonly args: readonly string[];
          readonly cwd: string;
          readonly steps?: readonly string[];
        },
        options: {
          readonly timeoutMs: number;
          readonly changeRef?: string;
          readonly runId?: string;
          readonly onOwnedTree?: (tree: GateBatteryProcessTreeIdentity) => void;
        },
      ) => Promise<{
        readonly stdout: string;
        readonly stderr: string;
        readonly status: number;
        readonly timedOut: boolean;
        readonly finishedSteps?: readonly {
          readonly step: string;
          readonly verdict: "pass" | "fail";
        }[];
      }>;
      readonly readBound?: () =>
        | {
            readonly ok: true;
            readonly boundMs: number;
            readonly origin: "configured" | "adaptive" | "default";
          }
        | {
            readonly ok: false;
            readonly code: string;
            readonly detail?: string;
            readonly field?: string;
          };
      readonly recordRun?: (record: {
        readonly changeRef: string;
        readonly elapsedMs: number;
        readonly timedOut: boolean;
        readonly verdict: "pass" | "fail";
      }) => void;
      readonly nowMs?: () => number;
      readonly readLocalSuites?: () => readonly string[];
      readonly readHeadSha?: () => Promise<string | undefined>;
      readonly gateBatterySlots?: GateBatterySlotPort;
      readonly gateBatteryRunLedger?: GateBatteryRunLedgerPort;
      readonly newRunId?: () => string;
      readonly recordDiagnostics?: (diagnostics: unknown) => void;
    } = {},
  ) =>
    ({
      gates: {
        readLifecycle: () => {
          reads.lifecycle += 1;
          throw new Error("the lifecycle ledger must not be read");
        },
        readRepository: () => {
          throw new Error("no repository read is needed");
        },
        readWorkflow: () => {
          throw new Error("no workflow read is needed");
        },
        readOpenPullRequests: async () => {
          reads.provider += 1;
          throw new Error("no pull request may be read");
        },
        readDeliveryRequestDetail: async () => {
          reads.provider += 1;
          throw new Error("no pull request may be read");
        },
        readCheckRuns: async () => {
          reads.provider += 1;
          throw new Error("no CI may be read");
        },
        readWorkItem: async () => {
          reads.provider += 1;
          throw new Error("no tracker may be read");
        },
        readGateSet: () => {
          throw new Error("no merge gate set is read");
        },
        appendVerification: () => {
          reads.verification += 1;
          throw new Error("no merge record may be written");
        },
        nowMs: overrides.nowMs ?? (() => 1),
        qualityGates: {
          readAggregateCommand:
            overrides.readAggregateCommand ??
            (() => ({
              ok: true as const,
              file: "bun",
              args: ["run", "check"],
              cwd: ".",
            })),
          runAggregate:
            overrides.runAggregate ??
            (async () => ({ stdout: "", stderr: "", status: 0, timedOut: false })),
          ...(overrides.readBound === undefined ? {} : { readBound: overrides.readBound }),
          ...(overrides.recordRun === undefined ? {} : { recordRun: overrides.recordRun }),
          readLocalSuites: overrides.readLocalSuites ?? (() => ["tests", "lint"]),
          readHeadSha: overrides.readHeadSha ?? (async () => "0".repeat(40)),
          ...(overrides.gateBatterySlots === undefined
            ? {}
            : { gateBatterySlots: overrides.gateBatterySlots }),
          ...(overrides.gateBatteryRunLedger === undefined
            ? {}
            : { gateBatteryRunLedger: overrides.gateBatteryRunLedger }),
          ...(overrides.newRunId === undefined ? {} : { newRunId: overrides.newRunId }),
          ...(overrides.recordDiagnostics === undefined
            ? {}
            : {
                recordDiagnostics: (diagnostics: unknown) =>
                  overrides.recordDiagnostics?.(diagnostics),
              }),
          capsule,
        },
      },
    }) satisfies Parameters<typeof createVerifyCommandDefinition>[0];

  test("the declared boolean flag records one lifecycle outcome and no merge record", async () => {
    const { capsule, requests } = recorder();
    const reads = { lifecycle: 0, provider: 0, verification: 0 };
    const outcome = await run(
      ["verify", "gates", "GH-517", "--quality-gates"],
      qualityRuntime(capsule, reads),
    );
    expect(outcome.exitCode).toBe(0);
    expect(outcome.envelope?.data).toMatchObject({
      target: "gates",
      mode: "quality-gates",
      gateSet: "delivery.quality-gates.v1:tests,lint",
      gates: [
        { id: "tests", verdict: "pass", reason: "aggregate-check-passed" },
        { id: "lint", verdict: "pass", reason: "aggregate-check-passed" },
      ],
    });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.kind).toBe("gate.outcome");
    expect(requests[0]?.payload).toMatchObject({
      gateSet: "delivery.quality-gates.v1:tests,lint",
      gates: [
        { gateId: "tests", verdict: "pass" },
        { gateId: "lint", verdict: "pass" },
      ],
    });
    expect(reads).toEqual({ lifecycle: 0, provider: 0, verification: 0 });
  }, 30_000);

  test("an undeclared flag is refused before the handler and the flag is scoped to gates", async () => {
    const { capsule } = recorder();
    const reads = { lifecycle: 0, provider: 0, verification: 0 };
    const unknown = await run(
      ["verify", "gates", "GH-517", "--quality-gates", "--not-a-flag"],
      qualityRuntime(capsule, reads),
    );
    expect(unknown.exitCode).toBe(1);
    expect((unknown.envelope?.error as { readonly code?: string } | undefined)?.code).toBe(
      "fallback.invocation",
    );
    const wrongTarget = await run(
      ["verify", "change", "GH-517", "--quality-gates"],
      qualityRuntime(capsule, reads),
    );
    expect(wrongTarget.exitCode).toBe(1);
    expect((wrongTarget.envelope?.error as { readonly code?: string } | undefined)?.code).toBe(
      "input.value.rejected",
    );
    expect(reads).toEqual({ lifecycle: 0, provider: 0, verification: 0 });
  }, 30_000);

  test("a timed-out aggregate yields verify.gates.failed with the timed-out reason", async () => {
    const { capsule, requests } = recorder();
    const reads = { lifecycle: 0, provider: 0, verification: 0 };
    const outcome = await run(
      ["verify", "gates", "GH-517", "--quality-gates"],
      qualityRuntime(capsule, reads, {
        runAggregate: async () => ({ stdout: "", stderr: "", status: 1, timedOut: true }),
      }),
    );
    expect(outcome.exitCode).toBe(1);
    const error = outcome.envelope?.error as { readonly code?: string; readonly summary?: string };
    expect(error.code).toBe("verify.gates.failed");
    expect(String(error.summary)).toContain("timed out");
    expect(requests).toHaveLength(1);
    expect(requests[0]?.payload).toMatchObject({
      gates: [
        { gateId: "tests", verdict: "fail", reason: "aggregate-check-timed-out" },
        { gateId: "lint", verdict: "fail", reason: "aggregate-check-timed-out" },
      ],
    });
  }, 30_000);

  test("a throwing head read yields verify.gates.unavailable, never fallback.internal", async () => {
    const { capsule, requests } = recorder();
    const reads = { lifecycle: 0, provider: 0, verification: 0 };
    const outcome = await run(
      ["verify", "gates", "GH-517", "--quality-gates"],
      qualityRuntime(capsule, reads, {
        readHeadSha: async () => {
          throw new Error("the head is unreadable");
        },
      }),
    );
    expect(outcome.exitCode).toBe(2);
    const error = outcome.envelope?.error as { readonly code?: string; readonly summary?: string };
    expect(error.code).toBe("verify.gates.unavailable");
    expect(error.code).not.toBe("fallback.internal");
    expect(String(error.summary)).toContain("head read failed");
    expect(requests).toHaveLength(0);
  }, 30_000);

  test("a fail then a pass at the same head supersedes, and a repeated pass is idempotent", async () => {
    const seen = new Set<string>();
    const requests: CapsuleProducerRequest[] = [];
    const capsule: CapsuleProducerPort = {
      append: (request) => {
        if (seen.has(request.eventKey)) {
          return { ok: true, appended: false, eventKey: request.eventKey };
        }
        seen.add(request.eventKey);
        requests.push(request);
        return {
          ok: true,
          appended: true,
          sequence: requests.length,
          eventKey: request.eventKey,
        };
      },
    };
    const reads = { lifecycle: 0, provider: 0, verification: 0 };
    let next = { stdout: "", stderr: "", status: 1, timedOut: false };
    const runtime = qualityRuntime(capsule, reads, { runAggregate: async () => next });

    const failed = await run(["verify", "gates", "GH-517", "--quality-gates"], runtime);
    expect(failed.exitCode).toBe(1);
    next = { stdout: "", stderr: "", status: 0, timedOut: false };
    const passed = await run(["verify", "gates", "GH-517", "--quality-gates"], runtime);
    expect(passed.exitCode).toBe(0);
    expect(requests).toHaveLength(2);
    expect(requests[0]?.eventKey).not.toBe(requests[1]?.eventKey);
    expect(requests[1]?.payload).toMatchObject({
      gates: [
        { gateId: "tests", verdict: "pass", reason: "aggregate-check-passed" },
        { gateId: "lint", verdict: "pass", reason: "aggregate-check-passed" },
      ],
    });

    const replay = await run(["verify", "gates", "GH-517", "--quality-gates"], runtime);
    expect(replay.exitCode).toBe(0);
    expect(requests).toHaveLength(2);
  }, 30_000);

  test("a throwing capsule is a disclosure and the gate verdict is unchanged", async () => {
    const throwingCapsule: CapsuleProducerPort = {
      append: () => {
        throw new Error("the capsule is offline");
      },
    };
    const reads = { lifecycle: 0, provider: 0, verification: 0 };
    const outcome = await run(
      ["verify", "gates", "GH-517", "--quality-gates"],
      qualityRuntime(throwingCapsule, reads),
    );
    expect(outcome.exitCode).toBe(0);
    const data = outcome.envelope?.data as {
      readonly gates?: readonly { readonly verdict?: string }[];
      readonly capsule?: { readonly appended?: boolean; readonly code?: string };
    };
    expect(data.gates?.every((gate) => gate.verdict === "pass")).toBe(true);
    expect(data.capsule?.appended).toBe(false);
    expect(data.capsule?.code).toBe("capsule.append-failed");
  }, 30_000);

  test("GH-617 a green post-record human render failure exits 0 with the post-success warning", async () => {
    const { capsule, requests } = recorder();
    const reads = { lifecycle: 0, provider: 0, verification: 0 };
    const thrownMessage = "planted post-record render failure";
    const outcome = await runHuman(
      ["verify", "gates", "GH-617", "--quality-gates"],
      qualityRuntime(capsule, reads),
      {
        overrideHumanText: () => {
          throw new TypeError(thrownMessage);
        },
      },
    );
    expect(outcome.exitCode).toBe(0);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.kind).toBe("gate.outcome");
    expect(requests[0]?.payload).toMatchObject({
      gateSet: "delivery.quality-gates.v1:tests,lint",
      gates: [
        { gateId: "tests", verdict: "pass" },
        { gateId: "lint", verdict: "pass" },
      ],
    });
    expect(outcome.stderr).toContain(
      `${SYNTHETIC_BRAND.binaryName}: warning: post-success-render-failed`,
    );
    expect(outcome.stderr).not.toContain("fallback.internal");
    expect(outcome.stderr).not.toContain(thrownMessage);
    expect(outcome.stdout).not.toContain("fallback.internal");
    expect(outcome.stdout).not.toContain(thrownMessage);
    expect(JSON.parse(outcome.stdout)).toMatchObject({
      target: "gates",
      mode: "quality-gates",
      gateSet: "delivery.quality-gates.v1:tests,lint",
      summary: { gates: 2, passed: 2, failed: 0, unknown: 0 },
      gates: [
        { id: "tests", verdict: "pass", reason: "aggregate-check-passed" },
        { id: "lint", verdict: "pass", reason: "aggregate-check-passed" },
      ],
    });
  }, 30_000);

  test("GH-617 the delivered quality-gates human render prints the bounded summary", async () => {
    const { capsule, requests } = recorder();
    const reads = { lifecycle: 0, provider: 0, verification: 0 };
    const outcome = await runHuman(
      ["verify", "gates", "GH-617", "--quality-gates"],
      qualityRuntime(capsule, reads),
    );
    expect(outcome.exitCode).toBe(0);
    expect(requests).toHaveLength(1);
    expect(outcome.stderr).toBe("");
    expect(outcome.stdout).toBe(
      [
        `${SYNTHETIC_BRAND.binaryName} verify gates GH-617  quality-gates  pass  2/2`,
        "boundMs=3600000 origin=default",
        "elapsedMs=0",
        "tests  pass  reason=aggregate-check-passed",
        "lint  pass  reason=aggregate-check-passed",
      ].join("\n") + "\n",
    );
  }, 30_000);

  test("GH-617 a post-success render failure on user-validation data preserves the projection and data", async () => {
    const stdout = bufferSink();
    const stderr = bufferSink();
    const thrownMessage = "planted non-success render failure";
    const payload = { verdict: "fail", marker: "preserved-user-validation-data" };
    const program: CommandProgram = {
      commands: {
        probe: {
          humanSuccess: true,
          handler: () => ({ data: payload }),
          exitProjection: () => "user-validation",
          humanText: () => {
            throw new TypeError(thrownMessage);
          },
        },
      },
    };
    const exitCode = await runCli(
      ["probe"],
      { stdout, stderr },
      {
        brand: SYNTHETIC_BRAND,
        clock: { now: () => 1 },
        newRunId: () => "run-gh617-projection",
        secrets: [],
        program,
      },
    );
    expect(exitCode).toBe(1);
    expect(JSON.parse(stdout.value)).toEqual(payload);
    expect(stderr.value).toContain(
      `${SYNTHETIC_BRAND.binaryName}: warning: post-success-render-failed`,
    );
    expect(stdout.value + stderr.value).not.toContain("fallback.internal");
    expect(stdout.value + stderr.value).not.toContain(thrownMessage);
  }, 30_000);

  test("GH-617 the delivered quality-gates human run discloses a failed capsule append", async () => {
    const throwingCapsule: CapsuleProducerPort = {
      append: () => {
        throw new Error("the capsule is offline");
      },
    };
    const reads = { lifecycle: 0, provider: 0, verification: 0 };
    const outcome = await runHuman(
      ["verify", "gates", "GH-617", "--quality-gates"],
      qualityRuntime(throwingCapsule, reads),
    );
    expect(outcome.exitCode).toBe(0);
    expect(outcome.stderr).toBe("");
    expect(outcome.stdout).toBe(
      [
        `${SYNTHETIC_BRAND.binaryName} verify gates GH-617  quality-gates  pass  2/2`,
        "boundMs=3600000 origin=default",
        "elapsedMs=0",
        "tests  pass  reason=aggregate-check-passed",
        "lint  pass  reason=aggregate-check-passed",
        "capsule: not appended (capsule.append-failed)",
      ].join("\n") + "\n",
    );
    expect(outcome.stdout.split("capsule: not appended (capsule.append-failed)")).toHaveLength(2);
  }, 30_000);

  const finishedQualitySteps = [
    { step: "pnpm lint", verdict: "pass" },
    { step: "pnpm format:check", verdict: "pass" },
  ] as const;

  const strictGateCapsule = (requests: CapsuleProducerRequest[]): CapsuleProducerPort => {
    const seen = new Set<string>();
    return {
      append: (request) => {
        expect(payloadFieldViolations("gate.outcome", request.payload)).toEqual([]);
        expect(
          new TextEncoder().encode(JSON.stringify(request.payload)).length,
        ).toBeLessThanOrEqual(CAPSULE_MAX_EVENT_PAYLOAD_BYTES);
        if (seen.has(request.eventKey)) {
          return {
            ok: true,
            appended: false,
            sequence: requests.length,
            eventKey: request.eventKey,
            reason: "duplicate",
          };
        }
        seen.add(request.eventKey);
        requests.push(request);
        return {
          ok: true,
          appended: true,
          sequence: requests.length,
          eventKey: request.eventKey,
        };
      },
    };
  };

  test("a timeout after finished steps records elapsedMs and steps, and a repeat appends no second gate.outcome", async () => {
    const requests: CapsuleProducerRequest[] = [];
    const capsule = strictGateCapsule(requests);
    const runs: {
      readonly changeRef: string;
      readonly elapsedMs: number;
      readonly timedOut: boolean;
      readonly verdict: "pass" | "fail";
    }[] = [];
    const aggregateCommands: { readonly steps?: readonly string[] }[] = [];
    const aggregateOptions: { readonly timeoutMs: number }[] = [];
    let clock = 1_000;
    const runtime = qualityRuntime(
      capsule,
      { lifecycle: 0, provider: 0, verification: 0 },
      {
        nowMs: () => clock,
        readAggregateCommand: () => ({
          ok: true as const,
          file: "bun",
          args: ["run", "check"],
          cwd: ".",
          steps: ["pnpm lint", "pnpm format:check"],
        }),
        readBound: () => ({ ok: true, boundMs: 4_200_000, origin: "configured" }),
        recordRun: (record) => {
          runs.push(record);
        },
        runAggregate: async (command, options) => {
          aggregateCommands.push(command);
          aggregateOptions.push(options);
          clock += 3_000_000;
          return {
            stdout: "",
            stderr: "",
            status: 143,
            timedOut: true,
            finishedSteps: finishedQualitySteps,
          };
        },
      },
    );

    const first = await run(["verify", "gates", "GH-517", "--quality-gates"], runtime);
    expect(first.exitCode).toBe(1);
    expect(first.envelope?.data).toBeUndefined();
    expect(errorOf(first).code).toBe("verify.gates.failed");
    expect(String(errorOf(first).summary)).toContain("timed out");
    const firstReport = failureReportOf(first);
    expect(firstReport?.boundMs).toBe(4_200_000);
    expect(firstReport?.boundOrigin).toBe("configured");
    expect(firstReport?.elapsedMs).toBe(3_000_000);
    expect(firstReport?.steps).toEqual([...finishedQualitySteps]);
    expect(aggregateCommands[0]?.steps).toEqual(["pnpm lint", "pnpm format:check"]);
    expect(aggregateOptions[0]?.timeoutMs).toBe(4_200_000);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toEqual({
      changeRef: "GH-517",
      elapsedMs: 3_000_000,
      timedOut: true,
      verdict: "fail",
    });
    expect(requests).toHaveLength(1);
    const payload = requests[0]?.payload ?? {};
    expect(payloadFieldViolations("gate.outcome", payload)).toEqual([]);
    expect(payload.gateSet).toBe("delivery.quality-gates.v1:tests,lint");
    expect(payload.elapsedMs).toBe(3_000_000);
    expect(payload.steps).toEqual([...finishedQualitySteps]);
    expect(payload.gates).toEqual([
      { gateId: "tests", verdict: "fail", reason: "aggregate-check-timed-out" },
      { gateId: "lint", verdict: "fail", reason: "aggregate-check-timed-out" },
    ]);

    const repeat = await run(["verify", "gates", "GH-517", "--quality-gates"], runtime);
    expect(repeat.exitCode).toBe(1);
    expect(repeat.envelope?.data).toBeUndefined();
    expect(errorOf(repeat).code).toBe("verify.gates.failed");
    const repeatReport = failureReportOf(repeat);
    expect(repeatReport?.elapsedMs).toBe(3_000_000);
    expect(repeatReport?.steps).toEqual([...finishedQualitySteps]);
    expect(requests).toHaveLength(1);
    expect(runs).toHaveLength(2);
    expect(runs[1]).toEqual({
      changeRef: "GH-517",
      elapsedMs: 3_000_000,
      timedOut: true,
      verdict: "fail",
    });
  }, 30_000);

  test("a completed run records elapsedMs and pass steps in green data and the gate.outcome payload", async () => {
    const requests: CapsuleProducerRequest[] = [];
    const capsule = strictGateCapsule(requests);
    const runs: {
      readonly changeRef: string;
      readonly elapsedMs: number;
      readonly timedOut: boolean;
      readonly verdict: "pass" | "fail";
    }[] = [];
    let clock = 5_000;
    const runtime = qualityRuntime(
      capsule,
      { lifecycle: 0, provider: 0, verification: 0 },
      {
        nowMs: () => clock,
        readAggregateCommand: () => ({
          ok: true as const,
          file: "bun",
          args: ["run", "check"],
          cwd: ".",
          steps: ["pnpm lint", "pnpm format:check"],
        }),
        readBound: () => ({ ok: true, boundMs: 4_200_000, origin: "configured" }),
        recordRun: (record) => {
          runs.push(record);
        },
        runAggregate: async () => {
          clock += 1_500_000;
          return {
            stdout: "",
            stderr: "",
            status: 0,
            timedOut: false,
            finishedSteps: finishedQualitySteps,
          };
        },
      },
    );

    const outcome = await run(["verify", "gates", "GH-517", "--quality-gates"], runtime);
    expect(outcome.exitCode).toBe(0);
    const data = outcome.envelope?.data as Record<string, unknown>;
    expect(data.elapsedMs).toBe(1_500_000);
    expect(data.steps).toEqual([...finishedQualitySteps]);
    expect(runs).toEqual([
      { changeRef: "GH-517", elapsedMs: 1_500_000, timedOut: false, verdict: "pass" },
    ]);
    expect(requests).toHaveLength(1);
    const payload = requests[0]?.payload ?? {};
    expect(payloadFieldViolations("gate.outcome", payload)).toEqual([]);
    expect(payload.elapsedMs).toBe(1_500_000);
    expect(payload.steps).toEqual([...finishedQualitySteps]);
    expect(payload.gates).toEqual([
      { gateId: "tests", verdict: "pass", reason: "aggregate-check-passed" },
      { gateId: "lint", verdict: "pass", reason: "aggregate-check-passed" },
    ]);
  }, 30_000);

  test("a long finished step chain is bounded under the capsule event cap while keeping gate identity and elapsedMs", async () => {
    const requests: CapsuleProducerRequest[] = [];
    const capsule = strictGateCapsule(requests);
    const suites = Array.from({ length: 8 }, (_, index) => `suite-${String(index)}`);
    const steps = Array.from({ length: 80 }, (_, index) => ({
      step: `run-step-${String(index)}-${"x".repeat(100)}`,
      verdict: "pass" as const,
    }));
    let clock = 1_000;
    const runtime = qualityRuntime(
      capsule,
      { lifecycle: 0, provider: 0, verification: 0 },
      {
        nowMs: () => clock,
        readLocalSuites: () => suites,
        readAggregateCommand: () => ({
          ok: true as const,
          file: "bun",
          args: ["run", "check"],
          cwd: ".",
          steps: steps.map((entry) => entry.step),
        }),
        readBound: () => ({ ok: true, boundMs: 4_200_000, origin: "configured" }),
        runAggregate: async () => {
          clock += 1_000;
          return {
            stdout: "",
            stderr: "",
            status: 0,
            timedOut: false,
            finishedSteps: steps,
          };
        },
      },
    );

    const outcome = await run(["verify", "gates", "GH-517", "--quality-gates"], runtime);
    expect(outcome.exitCode).toBe(0);
    expect(requests).toHaveLength(1);
    const payload = requests[0]?.payload ?? {};
    expect(payloadFieldViolations("gate.outcome", payload)).toEqual([]);
    expect(new TextEncoder().encode(JSON.stringify(payload)).length).toBeLessThanOrEqual(
      CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
    );
    expect(payload.gateSet).toBe(`delivery.quality-gates.v1:${suites.join(",")}`);
    expect(payload.headSha).toBe("0".repeat(40));
    expect(payload.elapsedMs).toBe(1_000);
    expect(payload.gates).toHaveLength(8);
    const boundedSteps = payload.steps as readonly { readonly step: string }[] | undefined;
    expect(Array.isArray(boundedSteps)).toBe(true);
    expect((boundedSteps ?? []).length).toBeGreaterThan(0);
    expect((boundedSteps ?? []).length).toBeLessThan(steps.length);
    for (const entry of boundedSteps ?? []) {
      expect(entry.step.length).toBeLessThanOrEqual(120);
    }
  }, 30_000);

  const gh658TempHostRoot = (): string => {
    mkdirSync(join(ROOT, "tmp", "tmpdir"), { recursive: true });
    return mkdtempSync(join(ROOT, "tmp", "tmpdir", "gh-658-persistence-"));
  };

  test("GH-658 TC-04 proven termination releases only that run's slot once across competing reconcilers", () => {
    const hostRoot = gh658TempHostRoot();
    try {
      const slotDirectory = join(hostRoot, "gate-battery-slots");
      mkdirSync(slotDirectory, { recursive: true });
      const caller = { pid: 7001, startIdentity: "start-caller-7001" } as const;
      const child = { pid: 7101, startIdentity: "start-child-7101" } as const;
      const tree = {
        child,
        descendants: [{ pid: 7102, startIdentity: "start-desc-7102" }],
      } as const;
      const targetRow: GateBatteryRunRecord = {
        schemaId: GATE_BATTERY_RUN_SCHEMA_ID,
        runId: "run-gh658-target",
        changeRef: "GH-658",
        state: "running",
        allocatedAtMs: 1_000,
        waitStartedAtMs: 1_000,
        acquiredAtMs: 1_500,
        startedAtMs: 1_600,
        slot: "slot-01",
        process: caller,
        tree,
      };
      writeFileSync(
        join(slotDirectory, "slot-01"),
        JSON.stringify({
          changeRef: "GH-658",
          pid: caller.pid,
          acquiredAt: "2026-12-20T00:00:00.000Z",
          runId: "run-gh658-target",
          process: caller,
          tree,
        }),
        { mode: 0o600 },
      );
      const otherHolderText = JSON.stringify({
        changeRef: "GH-OTHER",
        pid: 9002,
        acquiredAt: "2026-12-20T00:00:00.000Z",
      });
      writeFileSync(join(slotDirectory, "slot-02"), otherHolderText, { mode: 0o600 });
      let terminations = 0;
      const reconciler = (ownPid: number) =>
        createGateBatterySlotStore({
          hostRoot,
          stateRoot: hostRoot,
          pid: ownPid,
          isAlive: () => true,
          nowMs: () => 5_000,
          processPort: {
            observeProcess: (observed) => {
              if (observed === caller.pid) return { kind: "gone" };
              if (observed === ownPid) {
                return {
                  kind: "alive",
                  identity: { pid: ownPid, startIdentity: `start-${String(ownPid)}` },
                };
              }
              return { kind: "gone" };
            },
            terminateTree: () => {
              terminations += 1;
              return { kind: "terminated" };
            },
          },
        });
      const firstStore = reconciler(8001);
      firstStore.runLedger.write(targetRow);
      const secondStore = reconciler(8002);

      const first = firstStore.reconcile();
      const second = secondStore.reconcile();

      expect(first.releasedSlots).toEqual(["slot-01"]);
      expect(first.resolvedRuns.map((row) => row.runId)).toEqual(["run-gh658-target"]);
      expect(second.releasedSlots).toEqual([]);
      expect(second.resolvedRuns).toEqual([]);
      expect(terminations).toBe(1);
      expect(
        firstStore.runLedger.list().filter((row) => row.runId === "run-gh658-target"),
      ).toHaveLength(1);
      expect(firstStore.runLedger.read("run-gh658-target")).toMatchObject({
        state: "terminal",
        terminalOutcome: "abandoned",
      });
      expect(existsSync(join(slotDirectory, "slot-01"))).toBe(false);
      expect(readFileSync(join(slotDirectory, "slot-02"), "utf8")).toBe(otherHolderText);

      firstStore.runLedger.write({
        ...targetRow,
        state: "terminal",
        terminalOutcome: "pass",
        endedAtMs: 6_000,
      });
      expect(firstStore.runLedger.read("run-gh658-target")).toMatchObject({
        state: "terminal",
        terminalOutcome: "abandoned",
      });
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }
  }, 30_000);

  test("GH-658 TC-04 a failed initial ownership write prevents spawn with zero spawns", async () => {
    const { capsule, requests } = recorder();
    const reads = { lifecycle: 0, provider: 0, verification: 0 };
    let writes = 0;
    let acquires = 0;
    let spawns = 0;
    const ledger: GateBatteryRunLedgerPort = {
      write: () => {
        writes += 1;
        throw new Error("the ledger write failed");
      },
      read: () => undefined,
      list: () => [],
    };
    const slots: GateBatterySlotPort = {
      acquire: () => {
        acquires += 1;
        return { ok: false, reason: "full", heldBy: [] };
      },
      release: () => {},
    };
    const runtime = qualityRuntime(capsule, reads, {
      gateBatterySlots: slots,
      gateBatteryRunLedger: ledger,
      newRunId: () => "run-gh658-failed-ownership",
      runAggregate: async () => {
        spawns += 1;
        return { stdout: "", stderr: "", status: 0, timedOut: false };
      },
    });

    const outcome = await run(["verify", "gates", "GH-658", "--quality-gates"], runtime);
    expect(outcome.exitCode).toBe(2);
    expect(errorOf(outcome).code).toBe("verify.gates.unavailable");
    expect(writes).toBe(1);
    expect(acquires).toBe(0);
    expect(spawns).toBe(0);
    expect(requests).toHaveLength(0);
  }, 30_000);

  test("GH-658 TC-04 lost terminal evidence yields a non-green outcome and never green gate.outcome", async () => {
    const hostRoot = gh658TempHostRoot();
    try {
      const baseStore = createGateBatterySlotStore({
        hostRoot,
        stateRoot: hostRoot,
        pid: 7001,
        isAlive: () => true,
        processPort: {
          observeProcess: (pid) => ({
            kind: "alive",
            identity: { pid, startIdentity: `start-${String(pid)}` },
          }),
        },
      });
      const lostTerminal: GateBatteryRunLedgerPort = {
        write: (record) => {
          if (record.state === "terminal") return;
          baseStore.runLedger.write(record);
        },
        read: (runId) => baseStore.runLedger.read(runId),
        list: () => baseStore.runLedger.list(),
      };
      const unreadableTerminal: GateBatteryRunLedgerPort = {
        write: (record) => {
          if (record.state === "terminal") {
            writeFileSync(join(hostRoot, GATE_BATTERY_RUNS_FILE_NAME), "{not-json\n", {
              mode: 0o600,
            });
            return;
          }
          baseStore.runLedger.write(record);
        },
        read: (runId) => baseStore.runLedger.read(runId),
        list: () => baseStore.runLedger.list(),
      };
      const cases = [
        { runId: "run-gh658-lost-terminal", ledger: lostTerminal },
        { runId: "run-gh658-unreadable-terminal", ledger: unreadableTerminal },
      ] as const;
      for (const entry of cases) {
        const { capsule, requests } = recorder();
        let spawns = 0;
        let recordedRuns = 0;
        const runtime = qualityRuntime(
          capsule,
          { lifecycle: 0, provider: 0, verification: 0 },
          {
            gateBatterySlots: baseStore,
            gateBatteryRunLedger: entry.ledger,
            newRunId: () => entry.runId,
            recordRun: () => {
              recordedRuns += 1;
            },
            runAggregate: async () => {
              spawns += 1;
              return { stdout: "2 pass\n0 fail\n", stderr: "", status: 0, timedOut: false };
            },
          },
        );
        const outcome = await run(["verify", "gates", "GH-658", "--quality-gates"], runtime);
        expect(outcome.exitCode).toBe(2);
        expect(errorOf(outcome).code).toBe("verify.gates.unavailable");
        expect(spawns).toBe(1);
        expect(requests).toHaveLength(0);
        expect(recordedRuns).toBe(0);
        if (entry.runId === "run-gh658-lost-terminal") {
          expect(baseStore.runLedger.read(entry.runId)?.state).not.toBe("terminal");
        } else {
          expect(() => baseStore.runLedger.read(entry.runId)).toThrow();
        }
      }
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }
  }, 30_000);

  test("GH-658 TC-04 the recorder records an observed owned tree on the running ledger row and slot holder before terminal", async () => {
    const hostRoot = gh658TempHostRoot();
    try {
      const store = createGateBatterySlotStore({
        hostRoot,
        stateRoot: hostRoot,
        pid: 7001,
        isAlive: () => true,
        processPort: {
          observeProcess: (pid) => ({
            kind: "alive",
            identity: { pid, startIdentity: `start-${String(pid)}` },
          }),
        },
        nowMs: () => 5_000,
      });
      const tree = {
        child: { pid: 7101, startIdentity: "start-7101" },
        descendants: [{ pid: 7102, startIdentity: "start-7102" }],
      } as const;
      const { capsule, requests } = recorder();
      const reads = { lifecycle: 0, provider: 0, verification: 0 };
      let runningRow: GateBatteryRunRecord | undefined;
      let holderTree: unknown;
      const runtime = qualityRuntime(capsule, reads, {
        gateBatterySlots: store,
        gateBatteryRunLedger: store.runLedger,
        newRunId: () => "run-gh658-owned-tree",
        runAggregate: async (_command, options) => {
          options.onOwnedTree?.(tree);
          runningRow = store.runLedger.read("run-gh658-owned-tree");
          const holderText = readFileSync(join(hostRoot, "gate-battery-slots", "slot-01"), "utf8");
          holderTree = (JSON.parse(holderText) as { readonly tree?: unknown }).tree;
          return { stdout: "2 pass\n0 fail\n", stderr: "", status: 0, timedOut: false };
        },
      });
      const outcome = await run(["verify", "gates", "GH-658", "--quality-gates"], runtime);
      expect(outcome.exitCode).toBe(0);
      expect(runningRow).toMatchObject({ state: "running", tree });
      expect(holderTree).toEqual(tree);
      const terminal = store.runLedger.read("run-gh658-owned-tree");
      expect(terminal).toMatchObject({ state: "terminal", terminalOutcome: "pass", tree });
      expect(requests).toHaveLength(1);
      expect(requests[0]?.payload).toMatchObject({
        gateSet: "delivery.quality-gates.v1:tests,lint",
      });
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }
  }, 30_000);

  test("GH-658 TC-04 an ownership write failure after spawn yields unavailable and never green", async () => {
    const hostRoot = gh658TempHostRoot();
    try {
      const baseStore = createGateBatterySlotStore({
        hostRoot,
        stateRoot: hostRoot,
        pid: 7001,
        isAlive: () => true,
        processPort: {
          observeProcess: (pid) => ({
            kind: "alive",
            identity: { pid, startIdentity: `start-${String(pid)}` },
          }),
        },
        nowMs: () => 5_000,
      });
      const tree = { child: { pid: 7201, startIdentity: "start-7201" } } as const;
      const failingSlots: GateBatterySlotPort = {
        acquire: (request) => baseStore.acquire(request),
        release: (slot) => baseStore.release(slot),
        updateOwnership: () => {
          throw new Error("ownership update failed");
        },
        reconcile: (input) => baseStore.reconcile(input),
      };
      const droppingTreeLedger: GateBatteryRunLedgerPort = {
        write: (record) => {
          if (record.state === "running" && record.tree !== undefined) return;
          baseStore.runLedger.write(record);
        },
        read: (runId) => baseStore.runLedger.read(runId),
        list: () => baseStore.runLedger.list(),
      };
      const cases = [
        {
          runId: "run-gh658-ownership-slot-failure",
          slots: failingSlots,
          ledger: baseStore.runLedger,
        },
        {
          runId: "run-gh658-ownership-ledger-failure",
          slots: baseStore,
          ledger: droppingTreeLedger,
        },
      ] as const;
      for (const entry of cases) {
        const { capsule, requests } = recorder();
        let spawns = 0;
        const runtime = qualityRuntime(
          capsule,
          { lifecycle: 0, provider: 0, verification: 0 },
          {
            gateBatterySlots: entry.slots,
            gateBatteryRunLedger: entry.ledger,
            newRunId: () => entry.runId,
            runAggregate: async (_command, options) => {
              spawns += 1;
              options.onOwnedTree?.(tree);
              return { stdout: "2 pass\n0 fail\n", stderr: "", status: 0, timedOut: false };
            },
          },
        );
        const outcome = await run(["verify", "gates", "GH-658", "--quality-gates"], runtime);
        expect(outcome.exitCode).toBe(2);
        expect(errorOf(outcome).code).toBe("verify.gates.unavailable");
        expect(spawns).toBe(1);
        expect(requests).toHaveLength(0);
        expect(entry.ledger.read(entry.runId)).toMatchObject({
          state: "terminal",
          terminalOutcome: "fail",
        });
      }
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }
  }, 30_000);

  test("GH-658 TC-06 retention keeps newest 200 runs pruning only older terminal rows, and compatibility stays unchanged", async () => {
    const hostRoot = gh658TempHostRoot();
    try {
      const store = createGateBatterySlotStore({
        hostRoot,
        stateRoot: hostRoot,
        pid: 8000,
        isAlive: () => true,
      });
      const nonterminal: readonly GateBatteryRunRecord[] = [
        {
          schemaId: GATE_BATTERY_RUN_SCHEMA_ID,
          runId: "run-gh658-waiting-old",
          changeRef: "GH-658",
          state: "waiting",
          allocatedAtMs: 1,
          waitStartedAtMs: 1,
        },
        {
          schemaId: GATE_BATTERY_RUN_SCHEMA_ID,
          runId: "run-gh658-acquired-old",
          changeRef: "GH-658",
          state: "acquired",
          allocatedAtMs: 2,
          acquiredAtMs: 2,
        },
        {
          schemaId: GATE_BATTERY_RUN_SCHEMA_ID,
          runId: "run-gh658-running-old",
          changeRef: "GH-658",
          state: "running",
          allocatedAtMs: 3,
          startedAtMs: 3,
        },
      ];
      for (const row of nonterminal) store.runLedger.write(row);
      for (let index = 0; index < 205; index += 1) {
        store.runLedger.write({
          schemaId: GATE_BATTERY_RUN_SCHEMA_ID,
          runId: `run-gh658-t-${String(index).padStart(3, "0")}`,
          changeRef: "GH-658",
          state: "terminal",
          terminalOutcome: "pass",
          allocatedAtMs: 1_000 + index,
          endedAtMs: 2_000 + index,
        });
      }
      const rows = store.runLedger.list();
      expect(rows.map((row) => row.runId)).toEqual(
        expect.arrayContaining([
          "run-gh658-waiting-old",
          "run-gh658-acquired-old",
          "run-gh658-running-old",
        ]),
      );
      for (const row of nonterminal) {
        expect(rows.find((entry) => entry.runId === row.runId)?.state).toBe(row.state);
      }
      const terminals = rows.filter((row) => row.state === "terminal");
      expect(terminals).toHaveLength(200);
      expect(terminals[0]?.runId).toBe("run-gh658-t-005");
      expect(terminals[199]?.runId).toBe("run-gh658-t-204");
      expect(rows).toHaveLength(203);
      const runLedgerContent = readFileSync(join(hostRoot, GATE_BATTERY_RUNS_FILE_NAME), "utf8");
      const lines = runLedgerContent.trimEnd().split("\n");
      expect(lines).toHaveLength(203);
      for (const line of lines) {
        expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(4096);
      }
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }

    const { capsule, requests } = recorder();
    const reads = { lifecycle: 0, provider: 0, verification: 0 };
    const runs: {
      readonly changeRef: string;
      readonly elapsedMs: number;
      readonly timedOut: boolean;
      readonly verdict: "pass" | "fail";
    }[] = [];
    let clock = 1_000;
    let status = 0;
    const runtime = qualityRuntime(capsule, reads, {
      nowMs: () => clock,
      recordRun: (record) => {
        runs.push(record);
      },
      runAggregate: async () => {
        clock += status === 0 ? 250 : 100;
        return { stdout: "", stderr: "", status, timedOut: false };
      },
    });
    const passed = await run(["verify", "gates", "GH-658", "--quality-gates"], runtime);
    expect(passed.exitCode).toBe(0);
    status = 1;
    const failed = await run(["verify", "gates", "GH-658", "--quality-gates"], runtime);
    expect(failed.exitCode).toBe(1);
    expect(runs).toEqual([
      { changeRef: "GH-658", elapsedMs: 250, timedOut: false, verdict: "pass" },
      { changeRef: "GH-658", elapsedMs: 100, timedOut: false, verdict: "fail" },
    ]);
    const passRecord = runs[0];
    if (passRecord === undefined) return;
    const serialized = serializeQualityGatesRunRecord(passRecord);
    expect(serialized).toBe(
      `${JSON.stringify({
        schemaId: QUALITY_GATES_RUNS_SCHEMA_ID,
        changeRef: "GH-658",
        elapsedMs: 250,
        timedOut: false,
        verdict: "pass",
      })}\n`,
    );
    expect(parseQualityGatesRunDurations(serialized)).toEqual([250]);
    expect(requests).toHaveLength(2);
    const passPayload = requests[0]?.payload ?? {};
    const failPayload = requests[1]?.payload ?? {};
    expect(payloadFieldViolations("gate.outcome", passPayload)).toEqual([]);
    expect(passPayload).toMatchObject({
      gateSet: "delivery.quality-gates.v1:tests,lint",
      headSha: "0".repeat(40),
      elapsedMs: 250,
      gates: [
        { gateId: "tests", verdict: "pass", reason: "aggregate-check-passed" },
        { gateId: "lint", verdict: "pass", reason: "aggregate-check-passed" },
      ],
    });
    expect(failPayload).toMatchObject({
      gateSet: "delivery.quality-gates.v1:tests,lint",
      headSha: "0".repeat(40),
      elapsedMs: 100,
      gates: [
        { gateId: "tests", verdict: "fail", reason: "aggregate-check-failed" },
        { gateId: "lint", verdict: "fail", reason: "aggregate-check-failed" },
      ],
    });
  }, 30_000);
});

describe("GH-614 production quality-gates bound, run records and concurrency rehearsal", () => {
  const aggregateCounts = "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n";
  const packageJson = { scripts: { check: "pnpm lint" } };
  const qualityConfigYaml = (bound?: string): string =>
    [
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
      ...(bound === undefined ? [] : [`  quality-gates-bound-ms: ${bound}`]),
      "",
    ].join("\n");
  const runFileOf = (harness: { readonly stateLocation: string }): string =>
    join(harness.stateLocation, QUALITY_GATES_RUNS_FILE_NAME);

  const gateOutcomePayloads = (harness: {
    readonly checkout: string;
  }): readonly Record<string, unknown>[] => {
    const eventsFile = join(
      harness.checkout,
      `doc/changes/2026-11/2026-11-23--${VG_PROD_REF}--verify-gates-persistence/events.jsonl`,
    );
    return readFileSync(eventsFile, "utf8")
      .split("\n")
      .filter((line) => line.length > 0)
      .map((line) => JSON.parse(line) as { readonly kind?: string; readonly payload?: unknown })
      .filter((event) => event.kind === "gate.outcome")
      .map((event) => (event.payload as Record<string, unknown> | undefined) ?? {});
  };

  const recordingSpawnRunner =
    (
      calls: {
        readonly file: string;
        readonly args: readonly string[];
        readonly timeout: number;
      }[],
    ): HarnessSpawnRunner =>
    async (file, args, options) => {
      calls.push({ file, args, timeout: options.timeout });
      return { stdout: aggregateCounts, stderr: "", status: 0, timedOut: false };
    };

  test("a configured bound is passed as the aggregate timeout, printed and recorded per run", async () => {
    const calls: {
      readonly file: string;
      readonly args: readonly string[];
      readonly timeout: number;
    }[] = [];
    const harness = createVerifyGatesProductionHarness({
      label: "gh614-bound-configured",
      packageJson,
      configYaml: qualityConfigYaml("4200000"),
      spawnRunner: recordingSpawnRunner(calls),
    });
    try {
      const json = await harness.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(0);
      const data = json.envelope?.data as Record<string, unknown>;
      expect(data.boundMs).toBe(4_200_000);
      expect(data.boundOrigin).toBe("configured");
      expect(typeof data.elapsedMs).toBe("number");
      expect(Array.isArray(data.steps)).toBe(true);
      expect(calls).toHaveLength(1);
      expect(calls[0]?.timeout).toBe(4_200_000);
      expect(calls[0]?.file).toBe("bun");
      expect(calls[0]?.args).toEqual(["run", "check"]);

      const file = runFileOf(harness);
      expect(statSync(file).mode & 0o777).toBe(0o600);
      const firstLines = readFileSync(file, "utf8").trimEnd().split("\n");
      expect(firstLines).toHaveLength(1);
      expect(JSON.parse(firstLines[0] ?? "{}")).toMatchObject({
        schemaId: QUALITY_GATES_RUNS_SCHEMA_ID,
        changeRef: VG_PROD_REF,
        timedOut: false,
        verdict: "pass",
      });

      const human = await harness.run(["verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(human.exitCode, human.stderr).toBe(0);
      expect(human.stdout).toContain("boundMs=4200000 origin=configured");
      expect(calls).toHaveLength(2);
      expect(calls[1]?.timeout).toBe(4_200_000);
      expect(readFileSync(file, "utf8").trimEnd().split("\n")).toHaveLength(2);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("an absent configured bound uses the 3600000 ms floor with origin default", async () => {
    const calls: {
      readonly file: string;
      readonly args: readonly string[];
      readonly timeout: number;
    }[] = [];
    const harness = createVerifyGatesProductionHarness({
      label: "gh614-bound-default",
      packageJson,
      configYaml: qualityConfigYaml(),
      spawnRunner: recordingSpawnRunner(calls),
    });
    try {
      const json = await harness.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(0);
      const data = json.envelope?.data as Record<string, unknown>;
      expect(data.boundMs).toBe(3_600_000);
      expect(data.boundOrigin).toBe("default");
      expect(calls[0]?.timeout).toBe(3_600_000);
      const lines = readFileSync(runFileOf(harness), "utf8").trimEnd().split("\n");
      expect(lines).toHaveLength(1);
      expect(JSON.parse(lines[0] ?? "{}")).toMatchObject({
        schemaId: QUALITY_GATES_RUNS_SCHEMA_ID,
        changeRef: VG_PROD_REF,
        timedOut: false,
        verdict: "pass",
      });
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("recorded green verdict-pass durations feed the adaptive 2.5x median bound", async () => {
    const calls: {
      readonly file: string;
      readonly args: readonly string[];
      readonly timeout: number;
    }[] = [];
    const harness = createVerifyGatesProductionHarness({
      label: "gh614-bound-adaptive",
      packageJson,
      configYaml: qualityConfigYaml(),
      spawnRunner: recordingSpawnRunner(calls),
    });
    try {
      const file = runFileOf(harness);
      mkdirSync(harness.stateLocation, { recursive: true });
      const seeded = [
        serializeQualityGatesRunRecord({
          changeRef: VG_PROD_REF,
          elapsedMs: 2_000_000,
          timedOut: false,
          verdict: "pass",
        }),
        serializeQualityGatesRunRecord({
          changeRef: VG_PROD_REF,
          elapsedMs: 3_000_000,
          timedOut: false,
          verdict: "pass",
        }),
        serializeQualityGatesRunRecord({
          changeRef: VG_PROD_REF,
          elapsedMs: 4_000_000,
          timedOut: false,
          verdict: "pass",
        }),
        serializeQualityGatesRunRecord({
          changeRef: VG_PROD_REF,
          elapsedMs: 5_000_000,
          timedOut: false,
          verdict: "pass",
        }),
        serializeQualityGatesRunRecord({
          changeRef: VG_PROD_REF,
          elapsedMs: 6_000_000,
          timedOut: false,
          verdict: "pass",
        }),
        serializeQualityGatesRunRecord({
          changeRef: VG_PROD_REF,
          elapsedMs: 999_000_000,
          timedOut: true,
          verdict: "fail",
        }),
        serializeQualityGatesRunRecord({
          changeRef: VG_PROD_REF,
          elapsedMs: 20_000,
          timedOut: false,
          verdict: "fail",
        }),
        `${JSON.stringify({
          schemaId: QUALITY_GATES_RUNS_SCHEMA_ID,
          changeRef: VG_PROD_REF,
          elapsedMs: 30_000,
          timedOut: false,
        })}\n`,
      ].join("");
      writeFileSync(file, seeded, "utf8");

      const json = await harness.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(0);
      const data = json.envelope?.data as Record<string, unknown>;
      // Last five completed durations: 2,3,4,5,6 (millions); median 4M * 2.5 = 10M.
      expect(data.boundMs).toBe(10_000_000);
      expect(data.boundOrigin).toBe("adaptive");
      expect(calls[0]?.timeout).toBe(10_000_000);
      const lines = readFileSync(file, "utf8").trimEnd().split("\n");
      expect(lines).toHaveLength(9);
      expect(JSON.parse(lines.at(-1) ?? "{}")).toMatchObject({
        schemaId: QUALITY_GATES_RUNS_SCHEMA_ID,
        changeRef: VG_PROD_REF,
        timedOut: false,
        verdict: "pass",
      });
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("an invalid configured bound is refused config.value.invalid naming the field before any step spawns", async () => {
    for (const configured of ["0", "1.5", '"not-a-number"', "2147483648"]) {
      const calls: {
        readonly file: string;
        readonly args: readonly string[];
        readonly timeout: number;
      }[] = [];
      const harness = createVerifyGatesProductionHarness({
        label: `gh614-bound-invalid-${configured.replace(/[^a-z0-9]/giu, "")}`,
        packageJson,
        configYaml: qualityConfigYaml(configured),
        spawnRunner: recordingSpawnRunner(calls),
      });
      try {
        const json = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(json.exitCode, `${configured}: ${json.stderr}`).toBe(1);
        expect(errorOf(json).code).toBe("config.value.invalid");
        const detail = json.envelope?.detail as { readonly field?: string } | undefined;
        expect(detail?.field).toBe(QUALITY_GATES_BOUND_CONFIG_KEY);
        expect(calls).toHaveLength(0);
      } finally {
        harness.dispose();
      }
    }
  }, 30_000);

  test("production runs the three declared scripts.check steps in order and stops on timeout recording finished steps", async () => {
    const calls: {
      readonly file: string;
      readonly args: readonly string[];
      readonly timeout: number;
    }[] = [];
    let now = 10_000;
    const spawnRunner: HarnessSpawnRunner = async (file, args, options) => {
      calls.push({ file, args, timeout: options.timeout });
      if (calls.length === 1) {
        now += 60_000;
        return { stdout: aggregateCounts, stderr: "", status: 0, timedOut: false };
      }
      if (calls.length === 2) {
        now += 2_940_000;
        return { stdout: "", stderr: "timed out", status: 143, timedOut: true };
      }
      throw new Error(`unexpected step ${file}`);
    };
    const harness = createVerifyGatesProductionHarness({
      label: "gh614-step-timeout",
      packageJson: { scripts: { check: "cmd-one && cmd-two && cmd-three" } },
      configYaml: qualityConfigYaml("4200000"),
      clockMs: () => now,
      clockIso: () => "2026-11-23T10:00:00.000Z",
      spawnRunner,
    });
    try {
      const json = await harness.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(1);
      expect(json.envelope?.data).toBeUndefined();
      expect(errorOf(json).code).toBe("verify.gates.failed");
      expect(calls.map((call) => call.file)).toEqual(["cmd-one", "cmd-two"]);
      expect(calls[0]?.args).toEqual([]);
      expect(calls[1]?.args).toEqual([]);
      expect(calls[0]?.timeout).toBe(4_200_000);
      expect(calls[1]?.timeout).toBe(4_140_000);
      const report = failureReportOf(json);
      expect(report?.boundMs).toBe(4_200_000);
      expect(report?.elapsedMs).toBe(3_000_000);
      expect(report?.steps).toEqual([{ step: "cmd-one", verdict: "pass" }]);

      const payloads = gateOutcomePayloads(harness);
      expect(payloads).toHaveLength(1);
      const payload = payloads[0] ?? {};
      expect(payloadFieldViolations("gate.outcome", payload)).toEqual([]);
      expect(payload.gateSet).toBe("delivery.quality-gates.v1:tests,lint");
      expect(payload.elapsedMs).toBe(3_000_000);
      expect(payload.steps).toEqual([{ step: "cmd-one", verdict: "pass" }]);
      const gates = (payload.gates as readonly Record<string, unknown>[] | undefined) ?? [];
      expect(gates).toHaveLength(2);
      for (const gate of gates) {
        expect(gate.verdict).toBe("fail");
        expect(String(gate.reason)).toContain("aggregate-check-timed-out");
      }

      const lines = readFileSync(runFileOf(harness), "utf8").trimEnd().split("\n");
      expect(lines).toHaveLength(1);
      expect(JSON.parse(lines[0] ?? "{}")).toMatchObject({
        schemaId: QUALITY_GATES_RUNS_SCHEMA_ID,
        changeRef: VG_PROD_REF,
        elapsedMs: 3_000_000,
        timedOut: true,
        verdict: "fail",
      });
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("production stops on a non-zero declared step and records pass and fail finished steps", async () => {
    const calls: {
      readonly file: string;
      readonly args: readonly string[];
      readonly timeout: number;
    }[] = [];
    let now = 20_000;
    const spawnRunner: HarnessSpawnRunner = async (file, args, options) => {
      calls.push({ file, args, timeout: options.timeout });
      if (calls.length === 1) {
        now += 100_000;
        return { stdout: aggregateCounts, stderr: "", status: 0, timedOut: false };
      }
      if (calls.length === 2) {
        now += 400_000;
        return { stdout: "", stderr: "step failed", status: 2, timedOut: false };
      }
      throw new Error(`unexpected step ${file}`);
    };
    const harness = createVerifyGatesProductionHarness({
      label: "gh614-step-nonzero",
      packageJson: { scripts: { check: "cmd-one && cmd-two && cmd-three" } },
      configYaml: qualityConfigYaml("4200000"),
      clockMs: () => now,
      clockIso: () => "2026-11-23T10:00:00.000Z",
      spawnRunner,
    });
    try {
      const json = await harness.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(1);
      expect(json.envelope?.data).toBeUndefined();
      expect(errorOf(json).code).toBe("verify.gates.failed");
      expect(calls.map((call) => call.file)).toEqual(["cmd-one", "cmd-two"]);
      expect(calls[0]?.timeout).toBe(4_200_000);
      expect(calls[1]?.timeout).toBe(4_100_000);
      const report = failureReportOf(json);
      expect(report?.elapsedMs).toBe(500_000);
      expect(report?.steps).toEqual([
        { step: "cmd-one", verdict: "pass" },
        { step: "cmd-two", verdict: "fail" },
      ]);

      const payload = gateOutcomePayloads(harness)[0] ?? {};
      expect(payloadFieldViolations("gate.outcome", payload)).toEqual([]);
      expect(payload.elapsedMs).toBe(500_000);
      expect(payload.steps).toEqual([
        { step: "cmd-one", verdict: "pass" },
        { step: "cmd-two", verdict: "fail" },
      ]);
      const gates = (payload.gates as readonly Record<string, unknown>[] | undefined) ?? [];
      expect(gates).toHaveLength(2);
      for (const gate of gates) {
        expect(gate.verdict).toBe("fail");
        expect(String(gate.reason)).toContain("aggregate-check-failed");
      }
      const lines = readFileSync(runFileOf(harness), "utf8").trimEnd().split("\n");
      expect(lines).toHaveLength(1);
      expect(JSON.parse(lines[0] ?? "{}")).toMatchObject({
        schemaId: QUALITY_GATES_RUNS_SCHEMA_ID,
        changeRef: VG_PROD_REF,
        elapsedMs: 500_000,
        timedOut: false,
        verdict: "fail",
      });
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("shell syntax in a declared script chain falls back to one unchanged spawn", async () => {
    const scripts = [
      "pnpm lint && pnpm test 2>&1",
      "pnpm lint && cat *.txt | wc -l",
      "pnpm lint || true && pnpm test",
      "CI=true pnpm test && pnpm lint",
      "cd packages/cli && pnpm test",
      "echo $(echo 5000) && pnpm test",
      'echo "a\\"b" && pnpm test',
    ];
    for (const [index, script] of scripts.entries()) {
      const calls: {
        readonly file: string;
        readonly args: readonly string[];
        readonly timeout: number;
      }[] = [];
      const harness = createVerifyGatesProductionHarness({
        label: `gh614-shell-fallback-${String(index)}`,
        packageJson: { scripts: { check: script } },
        configYaml: qualityConfigYaml("4200000"),
        spawnRunner: recordingSpawnRunner(calls),
      });
      try {
        const json = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(json.exitCode, `${script}: ${json.stderr}`).toBe(0);
        expect(calls).toHaveLength(1);
        expect(calls[0]?.file).toBe("bun");
        expect(calls[0]?.args).toEqual(["run", "check"]);
        expect(calls[0]?.timeout).toBe(4_200_000);
      } finally {
        harness.dispose();
      }
    }
  }, 30_000);

  test("the repository's flat 21-step scripts.check chain still spawns every step in order", async () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      readonly scripts: { readonly check: string };
    };
    const expectedSteps = manifest.scripts.check.split("&&").map((segment) => segment.trim());
    expect(expectedSteps).toHaveLength(21);
    const calls: {
      readonly file: string;
      readonly args: readonly string[];
      readonly timeout: number;
    }[] = [];
    const harness = createVerifyGatesProductionHarness({
      label: "gh614-repository-chain",
      packageJson: manifest,
      configYaml: qualityConfigYaml("4200000"),
      spawnRunner: recordingSpawnRunner(calls),
    });
    try {
      const json = await harness.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(0);
      expect(calls).toHaveLength(21);
      expect(calls[0]?.file).toBe("pnpm");
      expect(calls[0]?.args).toEqual(["lint"]);
      expect(calls[3]?.file).toBe("bun");
      expect(calls[3]?.args).toEqual(["run", "scripts/checks/changeset-precheck.ts"]);
      expect(calls[20]?.file).toBe("bun");
      expect(calls[20]?.args).toEqual(["run", "scripts/checks/exports-parity.ts"]);
      const data = json.envelope?.data as {
        readonly steps?: readonly { readonly verdict?: string }[];
      };
      expect(data.steps).toHaveLength(21);
      expect(data.steps?.every((entry) => entry.verdict === "pass")).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("multiple independent bun writer processes released from a start barrier overlap and append complete JSONL lines atomically, and a torn trailing line is skipped", async () => {
    const harness = createVerifyGatesProductionHarness({ label: "gh614-run-record-rehearsal" });
    try {
      const stateDirectory = harness.stateLocation;
      const file = runFileOf(harness);
      const writers = 6;
      const perWriter = 100;
      const total = writers * perWriter;
      const barrierDirectory = join(stateDirectory, "rehearsal-barrier");
      mkdirSync(barrierDirectory, { recursive: true });
      const script = [
        'import { existsSync, writeFileSync } from "node:fs";',
        'import { join } from "node:path";',
        'import { appendQualityGatesRunForRehearsal } from "./tests/fixtures/verify-gates/production-composition.ts";',
        'const stateDirectory = process.env.GH614_STATE_DIR ?? "";',
        'const barrierDirectory = process.env.GH614_BARRIER_DIR ?? "";',
        'const writer = Number(process.env.GH614_WRITER ?? "0");',
        'const count = Number(process.env.GH614_COUNT ?? "0");',
        'writeFileSync(join(barrierDirectory, "ready-" + String(writer)), "ready\\n", "utf8");',
        'const goFile = join(barrierDirectory, "go");',
        "while (!existsSync(goFile)) { await Bun.sleep(1); }",
        "const started = process.hrtime.bigint().toString();",
        "for (let index = 0; index < count; index += 1) {",
        "  appendQualityGatesRunForRehearsal({",
        "    stateDirectory,",
        '    changeRef: "GH-614",',
        "    elapsedMs: 1_000_000 + writer * 100_000 + index,",
        "    timedOut: false,",
        '    verdict: "pass",',
        "  });",
        "}",
        "const finished = process.hrtime.bigint().toString();",
        'writeFileSync(join(barrierDirectory, "timing-" + String(writer) + ".json"), JSON.stringify({ writer, started, finished }), "utf8");',
      ].join("\n");
      const processes = Array.from({ length: writers }, (_, writer) =>
        Bun.spawn(["bun", "-e", script], {
          cwd: process.cwd(),
          env: {
            ...process.env,
            GH614_STATE_DIR: stateDirectory,
            GH614_BARRIER_DIR: barrierDirectory,
            GH614_WRITER: String(writer),
            GH614_COUNT: String(perWriter),
          },
          stdout: "pipe",
          stderr: "pipe",
        }),
      );
      const readyFile = (writer: number): string =>
        join(barrierDirectory, `ready-${String(writer)}`);
      const readyDeadline = Date.now() + 15_000;
      while (
        Array.from({ length: writers }, (_, writer) => existsSync(readyFile(writer))).includes(
          false,
        )
      ) {
        if (Date.now() > readyDeadline) {
          throw new Error("timed out waiting for the writer start barrier");
        }
        await Bun.sleep(5);
      }
      writeFileSync(join(barrierDirectory, "go"), "go\n", "utf8");
      const outcomes = await Promise.all(
        processes.map(async (child) => ({
          exitCode: await child.exited,
          stderr: await new Response(child.stderr).text(),
          stdout: await new Response(child.stdout).text(),
        })),
      );
      for (const outcome of outcomes) {
        expect(outcome.exitCode, outcome.stderr).toBe(0);
        expect(outcome.stderr).toBe("");
      }

      const timings = Array.from({ length: writers }, (_, writer) => {
        const raw = JSON.parse(
          readFileSync(join(barrierDirectory, `timing-${String(writer)}.json`), "utf8"),
        ) as { readonly started: string; readonly finished: string };
        return { started: BigInt(raw.started), finished: BigInt(raw.finished) };
      });
      const events = timings
        .flatMap((timing) => [
          { at: timing.started, delta: 1 },
          { at: timing.finished, delta: -1 },
        ])
        .sort((left, right) => {
          if (left.at === right.at) return left.delta - right.delta;
          return left.at < right.at ? -1 : 1;
        });
      let active = 0;
      let maxConcurrent = 0;
      for (const event of events) {
        active += event.delta;
        if (active > maxConcurrent) maxConcurrent = active;
      }
      expect(maxConcurrent).toBeGreaterThanOrEqual(2);

      const text = readFileSync(file, "utf8");
      const lines = text.split("\n").filter((line) => line.length > 0);
      expect(lines).toHaveLength(total);
      const elapsedValues = new Set<number>();
      for (const line of lines) {
        expect(line.includes("}{")).toBe(false);
        const parsed = JSON.parse(line) as Record<string, unknown>;
        expect(parsed.schemaId).toBe(QUALITY_GATES_RUNS_SCHEMA_ID);
        expect(parsed.changeRef).toBe("GH-614");
        expect(parsed.timedOut).toBe(false);
        expect(parsed.verdict).toBe("pass");
        expect(typeof parsed.elapsedMs).toBe("number");
        elapsedValues.add(parsed.elapsedMs as number);
      }
      expect(elapsedValues.size).toBe(total);
      const expectedCorpus = lines.map(
        (line) => (JSON.parse(line) as { readonly elapsedMs: number }).elapsedMs,
      );

      const torn = '{"schemaId":"delivery.quality-gates.run.v1","changeRef":"GH-614","elapsedMs":';
      appendFileSync(file, torn, { flag: "a", encoding: "utf8" });
      const afterTorn = readFileSync(file, "utf8");
      expect(afterTorn.endsWith(torn)).toBe(true);
      expect(parseQualityGatesRunDurations(afterTorn)).toEqual(expectedCorpus.slice(-5));
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("GH-656 quality-gates diagnostics checkpoint, redaction and success tail", () => {
  const aggregateCounts = "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n";
  const qualityConfigYaml = (): string =>
    [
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
  const diagnosticsPathOf = (harness: { readonly stateLocation: string }): string =>
    join(harness.stateLocation, QUALITY_GATES_DIAGNOSTICS_FILE_NAME);
  const proofObligationContractYaml = [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${VG_PROD_REF}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "Fixture change with a required proof obligation"',
    'kind: "feature"',
    "milestone: none",
    "goal:",
    '  statement: "The fixture proof."',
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
    '    - {id: "PROOF-01", criterion: "AC-01", establishes: "The fixture proof.", observable: "The fixture test result.", predicate: "The fixture test passes.", method: "test", notProven: "An unrun fixture test.", test: "TC-01", expectedOnBase: "green", requiredForMerge: true}',
    "  tests:",
    '    - {id: "TC-01", path: "tests/behaviour/verify-gates-persistence.test.ts", case: "the fixture proof case"}',
    "work:",
    "  phases:",
    '    - id: "PH-01"',
    '      title: "Deliver the fixture"',
    '      goal: "One phase delivers the fixture."',
    '      criteria: ["AC-01"]',
    "      paths:",
    '        - ".github/workflows/ci.yml"',
    "      steps:",
    '        - id: "PH-01-S01"',
    '          action: "Assert the fixture."',
    '          verify: [{gate: "bun test"}]',
    '      verify: [{gate: "bun test"}]',
    "      dependsOn: []",
    "      handover:",
    "        required: false",
    "        nextInputs: []",
    "flags:",
    "  active: []",
    "  removed: []",
    "  risks: []",
    "",
  ].join("\n");
  const readDiagnostics = (harness: { readonly stateLocation: string }) => {
    const file = diagnosticsPathOf(harness);
    expect(existsSync(file)).toBe(true);
    const text = readFileSync(file, "utf8");
    const parsed = JSON.parse(text) as { readonly schemaId?: string; readonly state?: string };
    expect(parsed.schemaId).toBe(QUALITY_GATES_DIAGNOSTICS_SCHEMA_ID);
    return { text, diagnostics: parseQualityGatesDiagnostics(text), parsed };
  };
  const gateOutcomePayloads = (harness: {
    readonly checkout: string;
  }): readonly Record<string, unknown>[] => {
    const eventsFile = join(
      harness.checkout,
      `doc/changes/2026-11/2026-11-23--${VG_PROD_REF}--verify-gates-persistence/events.jsonl`,
    );
    if (!existsSync(eventsFile)) return [];
    return readFileSync(eventsFile, "utf8")
      .split("\n")
      .filter((line) => line.length > 0)
      .map((line) => JSON.parse(line) as { readonly kind?: string; readonly payload?: unknown })
      .filter((event) => event.kind === "gate.outcome")
      .map((event) => (event.payload as Record<string, unknown> | undefined) ?? {});
  };

  test("TC-02 a multi-step timeout leaves the last completed step checkpoint readable and never green", async () => {
    let calls = 0;
    const spawnRunner: HarnessSpawnRunner = async () => {
      calls += 1;
      if (calls === 1) {
        return { stdout: aggregateCounts, stderr: "", status: 0, timedOut: false };
      }
      return {
        stdout: "timed out output",
        stderr: "second step timed out",
        status: 143,
        timedOut: true,
      };
    };
    const harness = createVerifyGatesProductionHarness({
      label: "gh656-timeout-checkpoint",
      packageJson: { scripts: { check: "cmd-one && cmd-two" } },
      configYaml: qualityConfigYaml(),
      spawnRunner,
    });
    try {
      const json = await harness.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(1);
      expect(json.envelope?.data).toBeUndefined();
      expect(errorOf(json).code).toBe("verify.gates.failed");
      const file = diagnosticsPathOf(harness);
      expect(statSync(file).mode & 0o777).toBe(0o600);
      const { diagnostics, parsed } = readDiagnostics(harness);
      expect(diagnostics).toBeDefined();
      expect(parsed.state).not.toBe("passed");
      expect(["timed-out", "incomplete"]).toContain(parsed.state);
      expect(diagnostics?.state).not.toBe("passed");
      expect(diagnostics?.steps[0]).toMatchObject({ step: "cmd-one", verdict: "pass" });
      expect(diagnostics?.changeRef).toBe(VG_PROD_REF);
      const payloads = gateOutcomePayloads(harness);
      for (const payload of payloads) {
        const gates = (payload.gates as readonly Record<string, unknown>[] | undefined) ?? [];
        for (const gate of gates) expect(gate.verdict).not.toBe("pass");
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("TC-02 a throwing spawn runner after the first step leaves an incomplete checkpoint and appends no pass gate.outcome", async () => {
    let calls = 0;
    const spawnRunner: HarnessSpawnRunner = async () => {
      calls += 1;
      if (calls === 1) {
        return { stdout: aggregateCounts, stderr: "", status: 0, timedOut: false };
      }
      throw new Error("synthetic runner interruption");
    };
    const harness = createVerifyGatesProductionHarness({
      label: "gh656-interrupted-checkpoint",
      packageJson: { scripts: { check: "cmd-one && cmd-two" } },
      configYaml: qualityConfigYaml(),
      spawnRunner,
    });
    try {
      const json = await harness.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(2);
      expect(errorOf(json).code).toBe("verify.gates.unavailable");
      const { diagnostics, parsed } = readDiagnostics(harness);
      expect(diagnostics).toBeDefined();
      expect(parsed.state).toBe("incomplete");
      expect(diagnostics?.changeRef).toBe(VG_PROD_REF);
      expect(diagnostics?.steps[0]).toMatchObject({ step: "cmd-one", verdict: "pass" });
      const payloads = gateOutcomePayloads(harness);
      expect(
        payloads.filter((payload) =>
          ((payload.gates as readonly Record<string, unknown>[] | undefined) ?? []).some(
            (gate) => gate.verdict === "pass",
          ),
        ),
      ).toEqual([]);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("TC-02 a throwing recordDiagnostics leaves verdict, exit code and report unchanged", async () => {
    const runtimeFor = (throwOnRecord: boolean): Parameters<typeof runVerify>[0] => {
      const base = combinedRuntime();
      const gates = base.gates;
      if (gates === undefined) throw new Error("combined runtime is missing the gates member");
      return {
        ...base,
        gates: {
          ...gates,
          qualityGates: {
            readAggregateCommand: () => ({
              ok: true as const,
              file: "bun",
              args: ["run", "check"],
              cwd: ".",
              steps: ["scripts.check"],
            }),
            runAggregate: async () => ({
              stdout: "step failed output",
              stderr: "step failed stderr",
              status: 2,
              timedOut: false,
              finishedSteps: [{ step: "scripts.check", verdict: "fail" }],
            }),
            ...(throwOnRecord
              ? {
                  recordDiagnostics: () => {
                    throw new Error("synthetic checkpoint write failure");
                  },
                }
              : {}),
            readLocalSuites: () => ["tests"],
            readHeadSha: async () => "0".repeat(40),
          },
        },
      };
    };
    const baseline = await runVerify(runtimeFor(false), ["gates", "GH-517", "--quality-gates"]);
    const throwing = await runVerify(runtimeFor(true), ["gates", "GH-517", "--quality-gates"]);
    expect(throwing.exitCode).toBe(baseline.exitCode);
    expect(throwing.exitCode).toBe(1);
    expect(errorOf(throwing).code).toBe("verify.gates.failed");
    expect(errorOf(throwing).summary).toBe(errorOf(baseline).summary);
    const baselineReport = (baseline.envelope?.detail as { readonly report?: unknown } | undefined)
      ?.report;
    const throwingReport = (throwing.envelope?.detail as { readonly report?: unknown } | undefined)
      ?.report;
    expect(JSON.stringify(throwingReport)).toBe(JSON.stringify(baselineReport));
  }, 30_000);

  test("TC-02 a checkpoint write failure at an unwritable target leaves the gate verdict and report unchanged", async () => {
    const harness = createVerifyGatesProductionHarness({
      label: "gh656-checkpoint-write-failure",
      packageJson: { scripts: { check: "bun test" } },
      configYaml: qualityConfigYaml(),
      spawnRunner: async () => ({
        stdout: "not bun output",
        stderr: "raw failure",
        status: 2,
        timedOut: false,
      }),
    });
    try {
      const target = diagnosticsPathOf(harness);
      mkdirSync(target, { recursive: true });
      const json = await harness.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(1);
      expect(errorOf(json).code).toBe("verify.gates.failed");
      const report = failureReportOf(json);
      expect(report?.changeRef).toBe(VG_PROD_REF);
      expect(report?.timedOut).toBe(false);
      expect(JSON.stringify(report?.diagnostics)).toContain("failed");
      expect(statSync(target).isDirectory()).toBe(true);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("TC-02 completed green and failed runs finalize checkpoint state passed and failed", async () => {
    const green = createVerifyGatesProductionHarness({
      label: "gh656-final-green",
      packageJson: { scripts: { check: "bun test" } },
      configYaml: qualityConfigYaml(),
      spawnRunner: async () => ({
        stdout: aggregateCounts,
        stderr: "",
        status: 0,
        timedOut: false,
      }),
    });
    try {
      const json = await green.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(0);
      const { parsed } = readDiagnostics(green);
      expect(parsed.state).toBe("passed");
    } finally {
      green.dispose();
    }
    const failed = createVerifyGatesProductionHarness({
      label: "gh656-final-failed",
      packageJson: { scripts: { check: "bun test" } },
      configYaml: qualityConfigYaml(),
      spawnRunner: async () => ({
        stdout: "not bun output",
        stderr: "step failed",
        status: 2,
        timedOut: false,
      }),
    });
    try {
      const json = await failed.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(1);
      expect(errorOf(json).code).toBe("verify.gates.failed");
      const { parsed } = readDiagnostics(failed);
      expect(parsed.state).toBe("failed");
      const payload = gateOutcomePayloads(failed)[0] ?? {};
      const gates = (payload.gates as readonly Record<string, unknown>[] | undefined) ?? [];
      for (const gate of gates) {
        expect(gate.verdict).toBe("fail");
        expect(String(gate.reason)).toContain("aggregate-check-failed");
      }
      expect(Object.hasOwn(payload, "diagnostics")).toBe(false);
    } finally {
      failed.dispose();
    }
  }, 30_000);

  test("TC-05 production custom required proof obligation refuses before the slot instead of running the aggregate", async () => {
    let spawns = 0;
    const harness = createVerifyGatesProductionHarness({
      label: "gh657-custom-required-proof-refusal",
      packageJson: { scripts: { check: "cmd-one && cmd-two" } },
      configYaml: qualityConfigYaml(),
      contractYaml: proofObligationContractYaml,
      spawnRunner: async () => {
        spawns += 1;
        return {
          stdout: "not bun output\n[unterminated",
          stderr: "another malformed fragment",
          status: 1,
          timedOut: false,
        };
      },
    });
    try {
      const json = await harness.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(1);
      expect(errorOf(json).code).toBe("verify.gates.failed");
      expect(String(errorOf(json).summary)).toContain("PROOF-01");
      expect(String(errorOf(json).summary)).toContain("UNATTEMPTED");
      expect(String(errorOf(json).summary)).toContain("jaiship obligation run");
      const report = failureReportOf(json);
      const admission = (report?.admission ?? {}) as Record<string, unknown>;
      expect(admission.code).toBe("verify.gates.failed");
      expect(admission.reason).toContain("PROOF-01");
      const findings = (admission.findings ?? []) as readonly Record<string, unknown>[];
      expect(findings[0]).toMatchObject({
        kind: "evidence",
        code: "verify.gates.failed",
        identifier: "PROOF-01",
        status: "UNATTEMPTED",
      });
      expect(spawns).toBe(0);
      expect(existsSync(diagnosticsPathOf(harness))).toBe(false);
      expect(gateOutcomePayloads(harness)).toEqual([]);
      expect(existsSync(join(harness.stateLocation, QUALITY_GATES_RUNS_FILE_NAME))).toBe(false);

      const human = await harness.run(["verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(human.exitCode, human.stderr).toBe(1);
      expect(human.stderr).toContain("PROOF-01");
      expect(human.stderr).toContain("UNATTEMPTED");
      expect(spawns).toBe(0);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("TC-04 registered secrets and host roots never reach the checkpoint, JSON report or human output, and tails stay bounded", async () => {
    const canary = "gh656-secret-canary-9f8e7d";
    const roots = { checkout: "", hostRoot: "", home: "" };
    const harness = createVerifyGatesProductionHarness({
      label: "gh656-disk-output-canary",
      packageJson: { scripts: { check: "bun test" } },
      configYaml: qualityConfigYaml(),
      registeredSecrets: [canary],
      spawnRunner: async () => ({
        stdout: [
          "tests/behaviour/canary.test.ts:",
          `(fail) Canary suite > leaks ${canary} [1ms]`,
          `${roots.checkout}/src/file.ts ${canary}`,
          `${roots.hostRoot}/state/marker ${canary}`,
          `${roots.home}/.config/marker ${canary}`,
          "é".repeat(1500),
        ].join("\n"),
        stderr: `stderr ${canary} ${roots.checkout}/src/a.ts ${"尾".repeat(1200)}`,
        status: 1,
        timedOut: false,
      }),
    });
    roots.checkout = harness.checkout;
    roots.hostRoot = harness.host.hostRoot;
    roots.home = harness.host.home;
    try {
      const json = await harness.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(1);
      expect(errorOf(json).code).toBe("verify.gates.failed");
      const file = diagnosticsPathOf(harness);
      expect(statSync(file).mode & 0o777).toBe(0o600);
      const text = readFileSync(file, "utf8");
      const diagnostics = parseQualityGatesDiagnostics(text);
      expect(diagnostics).toBeDefined();
      expect(diagnostics?.schemaId).toBe(QUALITY_GATES_DIAGNOSTICS_SCHEMA_ID);
      for (const forbidden of [canary, roots.checkout, roots.hostRoot, roots.home]) {
        expect(text).not.toContain(forbidden);
        expect(json.stdout).not.toContain(forbidden);
        expect(json.stderr).not.toContain(forbidden);
      }
      for (const tail of [diagnostics?.stdoutTail, diagnostics?.stderrTail]) {
        expect(tail).toBeDefined();
        expect(new TextEncoder().encode(tail ?? "").length).toBeLessThanOrEqual(2048);
        for (const forbidden of [canary, roots.checkout, roots.hostRoot, roots.home]) {
          expect(tail ?? "").not.toContain(forbidden);
        }
      }
      const report = failureReportOf(json);
      const reportDiagnostics = (report?.diagnostics ?? {}) as Record<string, unknown>;
      expect(reportDiagnostics.stdoutTail).toBeUndefined();
      expect(reportDiagnostics.stderrTail).toBeUndefined();
      expect(JSON.stringify(reportDiagnostics)).not.toContain(canary);
      expect(JSON.stringify(reportDiagnostics)).not.toContain(roots.checkout);
      expect(json.stdout).not.toContain(canary);
      expect(json.stdout).not.toContain(roots.checkout);

      const human = await harness.run(["verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(human.exitCode, human.stderr).toBe(1);
      for (const forbidden of [canary, roots.checkout, roots.hostRoot, roots.home]) {
        expect(human.stdout).not.toContain(forbidden);
      }
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("TC-11 a green run success data.stderrTail is redacted before tailing and capped at 2048 UTF-8 bytes without splitting a character", async () => {
    const canary = "gh656-green-secret-canary-2c1b";
    const harness = createVerifyGatesProductionHarness({
      label: "gh656-green-stderr-tail",
      packageJson: { scripts: { check: "bun test" } },
      configYaml: qualityConfigYaml(),
      registeredSecrets: [canary],
      spawnRunner: async () => ({
        stdout: aggregateCounts,
        stderr: `${canary}\n${"é".repeat(1100)}${canary}`,
        status: 0,
        timedOut: false,
      }),
    });
    try {
      const json = await harness.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(0);
      const data = (json.envelope?.data ?? {}) as Record<string, unknown>;
      for (const key of [
        "schemaVersion",
        "changeRef",
        "target",
        "mode",
        "gateSet",
        "headSha",
        "command",
        "status",
        "timedOut",
        "boundMs",
        "boundOrigin",
        "elapsedMs",
        "steps",
        "summary",
        "gates",
      ]) {
        expect(Object.hasOwn(data, key)).toBe(true);
      }
      expect(Object.hasOwn(data, "diagnostics")).toBe(false);
      const tail = data.stderrTail;
      expect(typeof tail).toBe("string");
      const text = String(tail);
      expect(text).not.toContain(canary);
      expect([...text].length).toBeGreaterThan(120);
      const bytes = new TextEncoder().encode(text);
      expect(bytes.length).toBeLessThanOrEqual(2048);
      expect(new TextDecoder("utf-8", { fatal: true }).decode(bytes)).toBe(text);
      expect(text).not.toContain("\uFFFD");
    } finally {
      harness.dispose();
    }
  }, 30_000);
});

describe("GH-657 production admission and replacement malformed-output cases", () => {
  const aggregateCounts = "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n";
  const passingAggregate = (): {
    readonly stdout: string;
    readonly stderr: string;
    readonly status: number;
    readonly timedOut: boolean;
  } => ({ stdout: aggregateCounts, stderr: "", status: 0, timedOut: false });

  const qualityConfigYaml = (): string =>
    [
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

  const requiredContractYaml = (): string =>
    VG_PROD_DEFAULT_CONTRACT_YAML.replace("requiredForMerge: false", "requiredForMerge: true");

  const contractFileOf = (harness: { readonly checkout: string }): string =>
    join(
      harness.checkout,
      `doc/changes/2026-11/2026-11-23--${VG_PROD_REF}--verify-gates-persistence/chg-${VG_PROD_REF}-contract.yaml`,
    );
  const eventsFileOf = (harness: { readonly checkout: string }): string =>
    join(
      harness.checkout,
      `doc/changes/2026-11/2026-11-23--${VG_PROD_REF}--verify-gates-persistence/events.jsonl`,
    );
  const diagnosticsPathOf = (harness: { readonly stateLocation: string }): string =>
    join(harness.stateLocation, QUALITY_GATES_DIAGNOSTICS_FILE_NAME);
  const runFilePathOf = (harness: { readonly stateLocation: string }): string =>
    join(harness.stateLocation, QUALITY_GATES_RUNS_FILE_NAME);
  const slotDirectoryOf = (harness: { readonly host: { readonly hostRoot: string } }): string =>
    join(harness.host.hostRoot, "gate-battery-slots");
  const slotFilesOf = (harness: {
    readonly host: { readonly hostRoot: string };
  }): readonly string[] => {
    const directory = slotDirectoryOf(harness);
    if (!existsSync(directory)) return [];
    return readdirSync(directory)
      .filter((name) => name.startsWith("slot-"))
      .sort();
  };
  const gateOutcomePayloads = (harness: {
    readonly checkout: string;
  }): readonly Record<string, unknown>[] => {
    const file = eventsFileOf(harness);
    if (!existsSync(file)) return [];
    return readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => line.length > 0)
      .flatMap((line) => {
        try {
          const event = JSON.parse(line) as { readonly kind?: string; readonly payload?: unknown };
          return event.kind === "gate.outcome"
            ? [(event.payload as Record<string, unknown> | undefined) ?? {}]
            : [];
        } catch {
          return [];
        }
      });
  };
  const admissionOf = (run: {
    readonly envelope?: Record<string, unknown>;
  }): Record<string, unknown> => {
    const detail = run.envelope?.detail as
      | { readonly report?: { readonly admission?: Record<string, unknown> } }
      | undefined;
    const admission = detail?.report?.admission;
    if (admission === undefined) throw new Error("the refusal carries no detail.report.admission");
    return admission;
  };
  const packageManagerOf = (checkout: string): string => {
    try {
      const manifest: unknown = JSON.parse(readFileSync(join(checkout, "package.json"), "utf8"));
      if (typeof manifest !== "object" || manifest === null || Array.isArray(manifest)) {
        return "unknown";
      }
      const value = (manifest as Record<string, unknown>).packageManager;
      return typeof value === "string" ? value : "unknown";
    } catch {
      return "unknown";
    }
  };
  const seedCandidateGateRun = (
    harness: VerifyGatesProductionHarness,
    evidenceKind:
      | "fresh"
      | "absent-record"
      | "missing-body"
      | "integrity-failure"
      | "torn-record" = "fresh",
  ): { readonly ref: string } => {
    const cloneKey = basename(harness.stateLocation);
    const headSha = git(harness.checkout, ["rev-parse", "HEAD"]).trim();
    const treeSha = git(harness.checkout, ["rev-parse", "HEAD^{tree}"]).trim();
    const envFingerprint = obligationEnvironmentFingerprint({
      platform: process.platform,
      arch: process.arch,
      bunVersion: (process.versions as { readonly bun?: string }).bun ?? "unknown",
      pnpmVersion: packageManagerOf(harness.checkout),
      nodeVersion: process.versions.node ?? "unknown",
    });
    const nowIso = "2026-11-23T10:00:00.000Z";
    const vault = createNodeEvidenceVaultStore({
      stateRoot: harness.stateLocation,
      rules: evidenceVaultRules,
    });
    const context = {
      repositoryId: cloneKey,
      changeRef: VG_PROD_REF,
      changeId: `${cloneKey}:${VG_PROD_REF}`,
      commit: headSha,
      tree: treeSha,
      environmentFingerprint: envFingerprint,
      attemptId: "seed-candidate-proof",
      nowMs: Date.parse(nowIso),
      nowIso,
    };
    let ref: string;
    if (
      evidenceKind === "fresh" ||
      evidenceKind === "missing-body" ||
      evidenceKind === "integrity-failure"
    ) {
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
      if (evidenceKind === "missing-body") rmSync(put.bodyPath, { force: true });
      if (evidenceKind === "integrity-failure") {
        writeFileSync(put.bodyPath, "corrupted seeded body bytes", "utf8");
      }
    } else if (evidenceKind === "absent-record") {
      ref = "c".repeat(64);
    } else {
      ref = "d".repeat(64);
      const recordsDirectory = join(
        harness.stateLocation,
        "evidence",
        cloneKey,
        VG_PROD_REF,
        "records",
      );
      mkdirSync(recordsDirectory, { recursive: true });
      writeFileSync(join(recordsDirectory, `${ref}.json`), "{not valid json", "utf8");
    }
    const eventsFile = eventsFileOf(harness);
    mkdirSync(dirname(eventsFile), { recursive: true });
    const opened = {
      schemaId: "delivery.capsule.event.v5",
      sequence: 1,
      eventKey: "seed-opened",
      workItemRef: VG_PROD_REF,
      runId: "seed",
      kind: "capsule.opened",
      writer: "contract",
      occurredAt: nowIso,
      payload: { contractVersion: "delivery.capsule.v1", workItemRef: VG_PROD_REF },
    };
    const gateRun = {
      schemaId: "delivery.capsule.event.v5",
      sequence: 2,
      eventKey: "seed-gate-run-proof-01",
      workItemRef: VG_PROD_REF,
      runId: "seed",
      kind: "gate.run",
      writer: "verify",
      occurredAt: nowIso,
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
  const commitPath = (
    harness: VerifyGatesProductionHarness,
    relativePath: string,
    content: string,
  ): void => {
    const full = join(harness.checkout, relativePath);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content, "utf8");
    git(harness.checkout, ["add", "--", relativePath]);
    git(harness.checkout, ["commit", "-m", `feat: add ${relativePath}`]);
  };
  const expectSilentComposition = (harness: VerifyGatesProductionHarness): void => {
    expect(harness.transportCalls).toEqual([]);
    expect(harness.transportRequests).toEqual([]);
    expect(harness.credentialReads()).toBe(0);
  };
  const expectRefusalZero = (
    harness: VerifyGatesProductionHarness,
    run: { readonly stdout: string; readonly stderr: string },
    spawns: number,
  ): void => {
    expect(spawns).toBe(0);
    expect(slotFilesOf(harness)).toEqual([]);
    expect(`${run.stdout}\n${run.stderr}`).not.toContain("waiting for a gate battery slot");
    expect(existsSync(diagnosticsPathOf(harness))).toBe(false);
    expect(existsSync(runFilePathOf(harness))).toBe(false);
    expect(gateOutcomePayloads(harness)).toEqual([]);
    expectSilentComposition(harness);
  };
  const expectUnavailableNotMissing = (
    json: VerifyGatesProductionRun,
    expectedKinds: readonly string[],
  ): readonly Record<string, unknown>[] => {
    expect(json.exitCode, json.stderr).toBe(2);
    expect(errorOf(json).code).toBe("verify.gates.unavailable");
    const admission = admissionOf(json);
    expect(admission.code).toBe("verify.gates.unavailable");
    expect(JSON.stringify(admission).toLowerCase()).not.toContain("missing");
    const findings = (admission.findings ?? []) as readonly Record<string, unknown>[];
    for (const kind of expectedKinds) {
      const finding = findings.find((entry) => entry.kind === kind);
      expect(finding, `expected a ${kind} findings entry`).toBeDefined();
      expect(finding).toMatchObject({ status: "unavailable" });
      expect(String(finding?.detail).toLowerCase()).toContain("unavailable");
      expect(String(finding?.detail).toLowerCase()).not.toContain("missing");
    }
    expect(findings.every((finding) => finding.status === "unavailable")).toBe(true);
    return findings;
  };

  test("TC-13 absent or unreadable contract and torn capsule events report unavailable not missing with zero counters", async () => {
    for (const mode of ["absent", "unreadable"] as const) {
      let spawns = 0;
      const harness = createVerifyGatesProductionHarness({
        label: `gh657-contract-${mode}`,
        packageJson: { scripts: { check: "bun test" } },
        configYaml: qualityConfigYaml(),
        spawnRunner: async () => {
          spawns += 1;
          return passingAggregate();
        },
      });
      try {
        const contractFile = contractFileOf(harness);
        if (mode === "absent") rmSync(contractFile, { force: true });
        else writeFileSync(contractFile, "schemaVersion: [unterminated\n", "utf8");
        const json = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        const findings = expectUnavailableNotMissing(json, ["paths", "evidence"]);
        expect(findings.length).toBeGreaterThanOrEqual(2);
        expectRefusalZero(harness, json, spawns);
      } finally {
        harness.dispose();
      }
    }
    {
      let spawns = 0;
      const harness = createVerifyGatesProductionHarness({
        label: "gh657-torn-events",
        packageJson: { scripts: { check: "bun test" } },
        configYaml: qualityConfigYaml(),
        spawnRunner: async () => {
          spawns += 1;
          return passingAggregate();
        },
      });
      try {
        writeFileSync(
          eventsFileOf(harness),
          '{"schemaId":"delivery.capsule.event.v5","sequence":1}\n{"broken"',
          "utf8",
        );
        const json = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expectUnavailableNotMissing(json, ["evidence"]);
        expectRefusalZero(harness, json, spawns);
      } finally {
        harness.dispose();
      }
    }
  }, 30_000);

  test("TC-13 a vault read failure reports unavailable not missing while absent or unusable evidence bodies report failed proof findings", async () => {
    {
      let spawns = 0;
      const harness = createVerifyGatesProductionHarness({
        label: "gh657-vault-torn",
        packageJson: { scripts: { check: "bun test" } },
        configYaml: qualityConfigYaml(),
        contractYaml: requiredContractYaml(),
        spawnRunner: async () => {
          spawns += 1;
          return passingAggregate();
        },
      });
      try {
        seedCandidateGateRun(harness, "torn-record");
        const json = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expectUnavailableNotMissing(json, ["evidence"]);
        expectRefusalZero(harness, json, spawns);
      } finally {
        harness.dispose();
      }
    }
    for (const evidenceKind of ["absent-record", "missing-body", "integrity-failure"] as const) {
      let spawns = 0;
      const harness = createVerifyGatesProductionHarness({
        label: `gh657-evidence-${evidenceKind}`,
        packageJson: { scripts: { check: "bun test" } },
        configYaml: qualityConfigYaml(),
        contractYaml: requiredContractYaml(),
        spawnRunner: async () => {
          spawns += 1;
          return passingAggregate();
        },
      });
      try {
        seedCandidateGateRun(harness, evidenceKind);
        const json = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(json.exitCode, `${evidenceKind}: ${json.stderr}`).toBe(1);
        expect(errorOf(json).code).toBe("verify.gates.failed");
        const summary = String(errorOf(json).summary);
        expect(summary).toContain("PROOF-01");
        expect(summary).toContain(
          `jaiship obligation run ${VG_PROD_REF} --leg candidate --id PROOF-01`,
        );
        const admission = admissionOf(json);
        expect(admission.code).toBe("verify.gates.failed");
        const findings = (admission.findings ?? []) as readonly Record<string, unknown>[];
        const proofFinding = findings.find(
          (finding) => finding.kind === "evidence" && finding.identifier === "PROOF-01",
        );
        expect(proofFinding, evidenceKind).toBeDefined();
        expect(proofFinding).toMatchObject({
          kind: "evidence",
          code: "verify.gates.failed",
          identifier: "PROOF-01",
          status: "PASS",
        });
        expect(String(proofFinding?.remediation)).toBe(
          `jaiship obligation run ${VG_PROD_REF} --leg candidate --id PROOF-01`,
        );
        expectRefusalZero(harness, json, spawns);
      } finally {
        harness.dispose();
      }
    }
  }, 30_000);

  test("TC-13 an unresolved head or unresolved tree reports unavailable not missing with zero counters", async () => {
    const cases: readonly {
      readonly label: string;
      readonly corruptHead: (harness: VerifyGatesProductionHarness) => void;
    }[] = [
      {
        label: "head",
        corruptHead: (harness) => {
          writeFileSync(
            join(harness.checkout, ".git", "HEAD"),
            "ref: refs/heads/nonexistent-branch\n",
            "utf8",
          );
        },
      },
      {
        label: "tree",
        corruptHead: (harness) => {
          const blobSha = git(harness.checkout, [
            "hash-object",
            "-w",
            ".jaiship/config.yaml",
          ]).trim();
          writeFileSync(join(harness.checkout, ".git", "HEAD"), `${blobSha}\n`, "utf8");
        },
      },
    ];
    for (const entry of cases) {
      let spawns = 0;
      const harness = createVerifyGatesProductionHarness({
        label: `gh657-unresolved-${entry.label}`,
        packageJson: { scripts: { check: "bun test" } },
        configYaml: qualityConfigYaml(),
        spawnRunner: async () => {
          spawns += 1;
          return passingAggregate();
        },
      });
      try {
        entry.corruptHead(harness);
        const json = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expectUnavailableNotMissing(json, ["head"]);
        expectRefusalZero(harness, json, spawns);
      } finally {
        harness.dispose();
      }
    }
  }, 30_000);

  test("TC-14 out-of-scope and protected committed paths refuse blocking with zero counters", async () => {
    {
      let spawns = 0;
      const harness = createVerifyGatesProductionHarness({
        label: "gh657-out-of-scope",
        packageJson: { scripts: { check: "bun test" } },
        configYaml: qualityConfigYaml(),
        spawnRunner: async () => {
          spawns += 1;
          return passingAggregate();
        },
      });
      try {
        const relativePath = "packages/core/src/domain/elsewhere.ts";
        commitPath(harness, relativePath, "export const elsewhere = 1;\n");
        const json = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(json.exitCode, json.stderr).toBe(1);
        expect(errorOf(json).code).toBe("verify.gates.failed");
        expect(String(errorOf(json).summary)).toContain(relativePath);
        const admission = admissionOf(json);
        expect(admission.code).toBe("verify.gates.failed");
        const findings = (admission.findings ?? []) as readonly Record<string, unknown>[];
        expect(findings).toContainEqual(
          expect.objectContaining({
            kind: "paths",
            code: "change.paths.out-of-scope",
            status: "blocking",
          }),
        );
        expectRefusalZero(harness, json, spawns);
      } finally {
        harness.dispose();
      }
    }
    {
      let spawns = 0;
      const protectedPath = "packages/core/src/contracts/probe.ts";
      const protectedContract = VG_PROD_DEFAULT_CONTRACT_YAML.replaceAll(
        '        - ".github/workflows/ci.yml"',
        `        - "${protectedPath}"`,
      );
      expect(protectedContract).not.toBe(VG_PROD_DEFAULT_CONTRACT_YAML);
      const harness = createVerifyGatesProductionHarness({
        label: "gh657-protected-path",
        packageJson: { scripts: { check: "bun test" } },
        configYaml: qualityConfigYaml(),
        contractYaml: protectedContract,
        spawnRunner: async () => {
          spawns += 1;
          return passingAggregate();
        },
      });
      try {
        commitPath(harness, protectedPath, "export const probe = 1;\n");
        const json = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(json.exitCode, json.stderr).toBe(1);
        expect(errorOf(json).code).toBe("verify.gates.failed");
        const admission = admissionOf(json);
        expect(admission.code).toBe("verify.gates.failed");
        const findings = (admission.findings ?? []) as readonly Record<string, unknown>[];
        const protectedFinding = findings.find(
          (finding) => finding.code === "change.map.protected",
        );
        expect(protectedFinding).toBeDefined();
        expect(protectedFinding).toMatchObject({
          kind: "paths",
          code: "change.map.protected",
          status: "blocking",
        });
        expect(String(protectedFinding?.detail)).toContain(protectedPath);
        expectRefusalZero(harness, json, spawns);
      } finally {
        harness.dispose();
      }
    }
  }, 30_000);

  test("TC-14 a change.paths.undeclared warning-only admission admits and runs the aggregate once", async () => {
    let spawns = 0;
    const warningContract = VG_PROD_DEFAULT_CONTRACT_YAML.replaceAll(
      '        - ".github/workflows/ci.yml"',
      '        - "packages/core/src/domain/"',
    );
    expect(warningContract).not.toBe(VG_PROD_DEFAULT_CONTRACT_YAML);
    const harness = createVerifyGatesProductionHarness({
      label: "gh657-warning-only-admission",
      packageJson: { scripts: { check: "bun test" } },
      configYaml: qualityConfigYaml(),
      contractYaml: warningContract,
      spawnRunner: async () => {
        spawns += 1;
        return passingAggregate();
      },
    });
    try {
      commitPath(harness, "packages/core/src/domain/probe.ts", "export const probe = 2;\n");
      const json = await harness.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(0);
      expect(spawns).toBe(1);
      expect(slotFilesOf(harness)).toEqual([]);
      expectSilentComposition(harness);
      const file = diagnosticsPathOf(harness);
      expect(existsSync(file)).toBe(true);
      const parsed = JSON.parse(readFileSync(file, "utf8")) as { readonly state?: string };
      expect(parsed.state).toBe("passed");
      const payloads = gateOutcomePayloads(harness);
      expect(payloads).toHaveLength(1);
      const gates = (payloads[0]?.gates as readonly Record<string, unknown>[] | undefined) ?? [];
      expect(gates.length).toBeGreaterThan(0);
      for (const gate of gates) expect(gate.verdict).toBe("pass");
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("TC-14 the canonical default fixture contract admits and runs the aggregate once, while a custom required-UNATTEMPTED proof refuses before the slot", async () => {
    {
      let spawns = 0;
      const harness = createVerifyGatesProductionHarness({
        label: "gh657-default-contract-admissible",
        packageJson: { scripts: { check: "bun test" } },
        configYaml: qualityConfigYaml(),
        spawnRunner: async () => {
          spawns += 1;
          return passingAggregate();
        },
      });
      try {
        const json = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(json.exitCode, json.stderr).toBe(0);
        expect(spawns).toBe(1);
        expect(slotFilesOf(harness)).toEqual([]);
        expectSilentComposition(harness);
        const file = diagnosticsPathOf(harness);
        expect(existsSync(file)).toBe(true);
        const parsed = JSON.parse(readFileSync(file, "utf8")) as { readonly state?: string };
        expect(parsed.state).toBe("passed");
        const payloads = gateOutcomePayloads(harness);
        expect(payloads).toHaveLength(1);
        const gates = (payloads[0]?.gates as readonly Record<string, unknown>[] | undefined) ?? [];
        expect(gates.length).toBeGreaterThan(0);
        for (const gate of gates) expect(gate.verdict).toBe("pass");
      } finally {
        harness.dispose();
      }
    }
    {
      let spawns = 0;
      const harness = createVerifyGatesProductionHarness({
        label: "gh657-canonical-required-unattempted",
        packageJson: { scripts: { check: "bun test" } },
        configYaml: qualityConfigYaml(),
        contractYaml: requiredContractYaml(),
        spawnRunner: async () => {
          spawns += 1;
          return passingAggregate();
        },
      });
      try {
        const json = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(json.exitCode, json.stderr).toBe(1);
        expect(errorOf(json).code).toBe("verify.gates.failed");
        const summary = String(errorOf(json).summary);
        expect(summary).toContain("PROOF-01");
        expect(summary).toContain("UNATTEMPTED");
        expect(summary).toContain(
          `jaiship obligation run ${VG_PROD_REF} --leg candidate --id PROOF-01`,
        );
        const admission = admissionOf(json);
        expect(admission.code).toBe("verify.gates.failed");
        const findings = (admission.findings ?? []) as readonly Record<string, unknown>[];
        expect(findings[0]).toMatchObject({
          kind: "evidence",
          code: "verify.gates.failed",
          identifier: "PROOF-01",
          status: "UNATTEMPTED",
        });
        expect(String(findings[0]?.remediation)).toBe(
          `jaiship obligation run ${VG_PROD_REF} --leg candidate --id PROOF-01`,
        );
        expectRefusalZero(harness, json, spawns);
      } finally {
        harness.dispose();
      }
    }
  }, 30_000);

  test("TC-15 an admissible fresh-PASS proof obligation keeps the replacement malformed-output diagnostics, checkpoint and human output", async () => {
    let spawns = 0;
    const harness = createVerifyGatesProductionHarness({
      label: "gh656-malformed-with-admissible-proof",
      packageJson: { scripts: { check: "cmd-one && cmd-two" } },
      configYaml: qualityConfigYaml(),
      contractYaml: requiredContractYaml(),
      spawnRunner: async () => {
        spawns += 1;
        return {
          stdout: "not bun output\n[unterminated",
          stderr: "another malformed fragment",
          status: 1,
          timedOut: false,
        };
      },
    });
    try {
      seedCandidateGateRun(harness, "fresh");
      const json = await harness.run(["--json", "verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(json.exitCode, json.stderr).toBe(1);
      expect(errorOf(json).code).toBe("verify.gates.failed");
      const report = failureReportOf(json);
      const diagnostics = (report?.diagnostics ?? {}) as Record<string, unknown>;
      expect(diagnostics.parsing).toBe("unparseable");
      expect(diagnostics.failingStep).toBe("cmd-one");
      expect(diagnostics.failingCases).toEqual([]);
      expect(diagnostics.evidence).toEqual([{ proofId: "PROOF-01", status: "PASS" }]);
      expect(typeof diagnostics.limitation).toBe("string");
      expect([...String(diagnostics.limitation ?? "")].length).toBeLessThanOrEqual(120);
      const checkpointFile = diagnosticsPathOf(harness);
      expect(existsSync(checkpointFile)).toBe(true);
      const checkpoint = parseQualityGatesDiagnostics(readFileSync(checkpointFile, "utf8"));
      expect(checkpoint?.parsing).toBe("unparseable");
      expect(checkpoint?.failingCases).toEqual([]);
      expect(typeof checkpoint?.limitation).toBe("string");
      expect(spawns).toBe(1);
      expect(slotFilesOf(harness)).toEqual([]);

      const human = await harness.run(["verify", "gates", VG_PROD_REF, "--quality-gates"]);
      expect(human.exitCode, human.stderr).toBe(1);
      expect(human.stdout).toContain("failingStep=cmd-one");
      expect(human.stdout).toContain("parsing=unparseable");
      expect(human.stdout).toContain(`limitation=${String(diagnostics.limitation)}`);
      expect(human.stdout).toContain("evidence=PROOF-01=PASS");
      expect(spawns).toBe(2);
      expect(slotFilesOf(harness)).toEqual([]);
    } finally {
      harness.dispose();
    }
  }, 30_000);

  test("TC-17 production admission composes locally with zero transport calls, zero transport requests and zero credential reads", async () => {
    {
      let spawns = 0;
      const harness = createVerifyGatesProductionHarness({
        label: "gh657-tc17-unresolved-head",
        packageJson: { scripts: { check: "bun test" } },
        configYaml: qualityConfigYaml(),
        spawnRunner: async () => {
          spawns += 1;
          return passingAggregate();
        },
      });
      try {
        writeFileSync(
          join(harness.checkout, ".git", "HEAD"),
          "ref: refs/heads/does-not-exist\n",
          "utf8",
        );
        const json = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expectUnavailableNotMissing(json, ["head"]);
        expectRefusalZero(harness, json, spawns);
      } finally {
        harness.dispose();
      }
    }
    {
      let spawns = 0;
      const harness = createVerifyGatesProductionHarness({
        label: "gh657-tc17-out-of-scope",
        packageJson: { scripts: { check: "bun test" } },
        configYaml: qualityConfigYaml(),
        spawnRunner: async () => {
          spawns += 1;
          return passingAggregate();
        },
      });
      try {
        commitPath(harness, "packages/core/src/domain/elsewhere.ts", "export const x = 1;\n");
        const json = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(json.exitCode, json.stderr).toBe(1);
        expect(errorOf(json).code).toBe("verify.gates.failed");
        expectRefusalZero(harness, json, spawns);
      } finally {
        harness.dispose();
      }
    }
    {
      let spawns = 0;
      const protectedPath = "packages/core/src/contracts/probe.ts";
      const protectedContract = VG_PROD_DEFAULT_CONTRACT_YAML.replaceAll(
        '        - ".github/workflows/ci.yml"',
        `        - "${protectedPath}"`,
      );
      const harness = createVerifyGatesProductionHarness({
        label: "gh657-tc17-protected",
        packageJson: { scripts: { check: "bun test" } },
        configYaml: qualityConfigYaml(),
        contractYaml: protectedContract,
        spawnRunner: async () => {
          spawns += 1;
          return passingAggregate();
        },
      });
      try {
        commitPath(harness, protectedPath, "export const probe = 1;\n");
        const json = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(json.exitCode, json.stderr).toBe(1);
        expect(errorOf(json).code).toBe("verify.gates.failed");
        const admission = admissionOf(json);
        const findings = (admission.findings ?? []) as readonly Record<string, unknown>[];
        expect(findings).toContainEqual(
          expect.objectContaining({
            kind: "paths",
            code: "change.map.protected",
            status: "blocking",
          }),
        );
        expectRefusalZero(harness, json, spawns);
      } finally {
        harness.dispose();
      }
    }
    {
      let spawns = 0;
      const harness = createVerifyGatesProductionHarness({
        label: "gh657-tc17-required-unattempted",
        packageJson: { scripts: { check: "bun test" } },
        configYaml: qualityConfigYaml(),
        contractYaml: requiredContractYaml(),
        spawnRunner: async () => {
          spawns += 1;
          return passingAggregate();
        },
      });
      try {
        const json = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(json.exitCode, json.stderr).toBe(1);
        expect(errorOf(json).code).toBe("verify.gates.failed");
        expectRefusalZero(harness, json, spawns);
      } finally {
        harness.dispose();
      }
    }
    {
      let spawns = 0;
      const harness = createVerifyGatesProductionHarness({
        label: "gh657-tc17-admissible",
        packageJson: { scripts: { check: "bun test" } },
        configYaml: qualityConfigYaml(),
        spawnRunner: async () => {
          spawns += 1;
          return passingAggregate();
        },
      });
      try {
        const json = await harness.run([
          "--json",
          "verify",
          "gates",
          VG_PROD_REF,
          "--quality-gates",
        ]);
        expect(json.exitCode, json.stderr).toBe(0);
        expect(spawns).toBe(1);
        expect(slotFilesOf(harness)).toEqual([]);
        expectSilentComposition(harness);
        expect(gateOutcomePayloads(harness)).toHaveLength(1);
      } finally {
        harness.dispose();
      }
    }
  }, 60_000);

  test("TC-19 a thrown vault read keeps admission evidence unavailable and dod/brief verify.gates.unavailable classification", async () => {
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
              throw new Error("synthetic evidence vault read failure");
            }
            return real.show(request);
          },
        };
      },
    };
    const fixtureQuery = "gh657-persistence-vault-fixture";
    mock.module("@delivery-os/adapters/host", () => wrappedHost);
    const freshProduction = await import(`${productionPath}?${fixtureQuery}`);
    mock.module(productionPath, () => freshProduction);
    const freshHarness: typeof import("../fixtures/verify-gates/production-composition") =
      await import(`${harnessPath}?${fixtureQuery}`);
    try {
      const newHarness = (
        label: string,
        onSpawn?: () => void,
      ): { readonly harness: VerifyGatesProductionHarness; readonly spawns: () => number } => {
        let spawns = 0;
        const harness = freshHarness.createVerifyGatesProductionHarness({
          label,
          packageJson: { scripts: { check: "bun test" } },
          configYaml: qualityConfigYaml(),
          contractYaml: requiredContractYaml(),
          spawnRunner: async () => {
            spawns += 1;
            onSpawn?.();
            return passingAggregate();
          },
        });
        return { harness, spawns: () => spawns };
      };

      // Admission seam: thrown vault read is evidence unavailable, never missing,
      // with zero slot, wait, spawn and green side effects.
      {
        throwOnCall = 1;
        throwAfterSpawn = false;
        const { harness, spawns } = newHarness("gh657-tc19-admission");
        try {
          seedCandidateGateRun(harness, "fresh");
          const json = await harness.run([
            "--json",
            "verify",
            "gates",
            VG_PROD_REF,
            "--quality-gates",
          ]);
          expect(json.exitCode, json.stderr).toBe(2);
          expect(errorOf(json).code).toBe("verify.gates.unavailable");
          const admission = admissionOf(json);
          expect(admission.code).toBe("verify.gates.unavailable");
          expect(JSON.stringify(admission).toLowerCase()).not.toContain("missing");
          const findings = (admission.findings ?? []) as readonly Record<string, unknown>[];
          expect(findings).toContainEqual(
            expect.objectContaining({
              kind: "evidence",
              code: "verify.gates.unavailable",
              status: "unavailable",
            }),
          );
          expectRefusalZero(harness, json, spawns());
        } finally {
          harness.dispose();
        }
      }

      // Post-run readExecutionEvidence keeps the unavailable classification.
      {
        throwOnCall = undefined;
        throwAfterSpawn = false;
        const { harness, spawns } = newHarness("gh657-tc19-post-run", () => {
          throwAfterSpawn = true;
        });
        try {
          seedCandidateGateRun(harness, "fresh");
          const json = await harness.run([
            "--json",
            "verify",
            "gates",
            VG_PROD_REF,
            "--quality-gates",
          ]);
          expect(json.exitCode, json.stderr).toBe(2);
          expect(errorOf(json).code).toBe("verify.gates.unavailable");
          expect(String(errorOf(json).summary).toLowerCase()).not.toContain("missing");
          expect(
            `${json.stdout}\n${json.stderr}\n${JSON.stringify(json.envelope ?? {})}`,
          ).not.toContain('"verify.gates.failed"');
          expect(spawns()).toBe(1);
          expect(slotFilesOf(harness)).toEqual([]);
          expect(gateOutcomePayloads(harness)).toEqual([]);
          expectSilentComposition(harness);
        } finally {
          harness.dispose();
        }
      }

      // Brief definition-of-done preserves unavailable classification.
      {
        throwOnCall = 1;
        throwAfterSpawn = false;
        const { harness } = newHarness("gh657-tc19-brief");
        try {
          seedCandidateGateRun(harness, "fresh");
          const brief = await harness.run(["--json", "brief", "change", VG_PROD_REF]);
          expect(brief.exitCode, brief.stderr).toBe(2);
          expect(errorOf(brief).code).toBe("verify.gates.unavailable");
          const text = `${brief.stdout}\n${brief.stderr}\n${JSON.stringify(brief.envelope ?? {})}`;
          expect(text.toLowerCase()).not.toContain("missing evidence body");
          expect(text).not.toContain('"verify.gates.failed"');
        } finally {
          harness.dispose();
        }
      }

      // Workflow status preserves unavailable classification.
      {
        throwOnCall = 1;
        throwAfterSpawn = false;
        const { harness } = newHarness("gh657-tc19-workflow");
        try {
          seedCandidateGateRun(harness, "fresh");
          const workflow = await harness.run(["--json", "workflow", "status", VG_PROD_REF]);
          expect(workflow.exitCode, workflow.stderr).toBe(2);
          expect(errorOf(workflow).code).toBe("verify.gates.unavailable");
          const text = `${workflow.stdout}\n${workflow.stderr}\n${JSON.stringify(workflow.envelope ?? {})}`;
          expect(text.toLowerCase()).not.toContain("missing evidence body");
          expect(text).not.toContain('"verify.gates.failed"');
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

  test("TC-22 a production post-run thrown vault read scrubs a seeded host path and registered secret from the refusal summary", async () => {
    const productionPath = join(ROOT, "packages/cli/src/production.ts");
    const harnessPath = join(ROOT, "tests/fixtures/verify-gates/production-composition.ts");
    type HostModule = typeof import("@delivery-os/adapters/host");
    type EvidenceVaultStore = ReturnType<typeof createNodeEvidenceVaultStore>;
    type EvidenceVaultShowRequest = Parameters<EvidenceVaultStore["show"]>[0];
    const loadedHost: HostModule = await import("@delivery-os/adapters/host");
    const realCreateNodeEvidenceVaultStore = loadedHost.createNodeEvidenceVaultStore;
    const actualHost: HostModule = { ...loadedHost };
    const originalProduction = await import(productionPath);
    const postRunCanary = "GH657-PROD-POSTRUN-CANARY-3e9b1f";
    const defaultThrow = "synthetic evidence vault read failure";
    let throwAfterSpawn = false;
    let throwMessage = defaultThrow;
    const wrappedHost: HostModule = {
      ...actualHost,
      createNodeEvidenceVaultStore: (
        options: Parameters<typeof createNodeEvidenceVaultStore>[0],
      ): EvidenceVaultStore => {
        const real = realCreateNodeEvidenceVaultStore(options);
        return {
          ...real,
          show: (request: EvidenceVaultShowRequest) => {
            if (throwAfterSpawn) throw new Error(throwMessage);
            return real.show(request);
          },
        };
      },
    };
    const fixtureQuery = "gh657-persistence-postrun-privacy";
    mock.module("@delivery-os/adapters/host", () => wrappedHost);
    const freshProduction = await import(`${productionPath}?${fixtureQuery}`);
    mock.module(productionPath, () => freshProduction);
    const freshHarness: typeof import("../fixtures/verify-gates/production-composition") =
      await import(`${harnessPath}?${fixtureQuery}`);
    const absoluteHostPath = /(?:^|[\s'"(`])\/[A-Za-z0-9._-]+\/[^\s'"]*/u;
    try {
      const runPostRun = async (label: string, argv: readonly string[]): Promise<void> => {
        throwAfterSpawn = false;
        throwMessage = defaultThrow;
        let spawns = 0;
        const harness = freshHarness.createVerifyGatesProductionHarness({
          label,
          packageJson: { scripts: { check: "bun test" } },
          configYaml: qualityConfigYaml(),
          contractYaml: requiredContractYaml(),
          registeredSecrets: [postRunCanary],
          spawnRunner: async () => {
            spawns += 1;
            throwAfterSpawn = true;
            return passingAggregate();
          },
        });
        try {
          seedCandidateGateRun(harness, "fresh");
          const seededPath = `${harness.checkout}/doc/changes/events.jsonl`;
          throwMessage = `vault read failed at ${seededPath} with ${postRunCanary}`;
          const result = await harness.run(argv);
          expect(result.exitCode, result.stderr).toBe(2);
          const text = `${result.stdout}\n${result.stderr}\n${JSON.stringify(result.envelope ?? {})}`;
          expect(spawns).toBe(1);
          expect(slotFilesOf(harness)).toEqual([]);
          expect(gateOutcomePayloads(harness)).toEqual([]);
          expect(text).not.toContain(seededPath);
          expect(text).not.toContain(postRunCanary);
          expect(absoluteHostPath.test(text)).toBe(false);
          expectSilentComposition(harness);
          if (argv.includes("--json")) {
            expect(errorOf(result).code).toBe("verify.gates.unavailable");
            const summary = String(errorOf(result).summary);
            expect(summary).toContain("execution evidence read failed");
            expect(summary).toContain(`verify gates ${VG_PROD_REF} --quality-gates`);
            expect([...summary].length).toBeLessThanOrEqual(512);
            expect(summary.toLowerCase()).not.toContain("missing");
            expect(summary).not.toContain(seededPath);
            expect(summary).not.toContain(postRunCanary);
            expect(absoluteHostPath.test(summary)).toBe(false);
            expect(text).not.toContain('"verify.gates.failed"');
          } else {
            expect(text).toContain("unavailable");
            expect(text).toContain(`verify gates ${VG_PROD_REF} --quality-gates`);
          }
        } finally {
          throwAfterSpawn = false;
          throwMessage = defaultThrow;
          harness.dispose();
        }
      };
      await runPostRun("gh657-tc22-post-run-json", [
        "--json",
        "verify",
        "gates",
        VG_PROD_REF,
        "--quality-gates",
      ]);
      await runPostRun("gh657-tc22-post-run-human", [
        "verify",
        "gates",
        VG_PROD_REF,
        "--quality-gates",
      ]);
    } finally {
      throwAfterSpawn = false;
      throwMessage = defaultThrow;
      mock.module(productionPath, () => originalProduction);
      mock.module("@delivery-os/adapters/host", () => actualHost);
    }
  }, 120_000);
});

describe("GH-667 PH-02 production store fixture and injected check-run evidence", () => {
  test("the production harness state root round-trips the systemic base-failure store without provider transport or credential reads", () => {
    const harness = createVerifyGatesProductionHarness({
      label: "gh667-ph02-store-fixture",
    });
    try {
      const integrationSha = git(harness.checkout, ["merge-base", "HEAD", "main-tools"]).trim();
      const classifiedAt = "2026-12-26T08:00:00.000Z";
      const entry: SystemicBaseFailureEntry = {
        repository: basename(harness.stateLocation),
        integrationSha,
        checks: ["tests"],
        evidence: {
          kind: "integration-base-observation",
          baseSha: integrationSha,
          observedAt: classifiedAt,
        },
        fixRef: "GH-651",
        classifiedAt,
        expiresAt: new Date(
          Date.parse(classifiedAt) + SYSTEMIC_BASE_FAILURE_EVIDENCE_TTL_MS,
        ).toISOString(),
      };
      const absent = systemicBaseFailureStoreForRehearsal({
        stateDirectory: harness.stateLocation,
      });
      expect(absent.read.status).toBe("absent");
      expect(absent.record).toBeUndefined();

      const recorded = systemicBaseFailureStoreForRehearsal({
        stateDirectory: harness.stateLocation,
        entry,
      });
      expect(recorded.record).toEqual({ ok: true, entries: 1 });
      expect(recorded.read.status).toBe("read");
      const recordPath = join(harness.stateLocation, SYSTEMIC_BASE_FAILURE_FILE_NAME);
      expect(existsSync(recordPath)).toBe(true);
      expect(statSync(recordPath).mode & 0o777).toBe(0o600);
      const raw = JSON.parse(readFileSync(recordPath, "utf8")) as {
        schemaId?: string;
        entries?: unknown[];
      };
      expect(raw.schemaId).toBe(SYSTEMIC_BASE_FAILURE_SCHEMA_ID);
      expect(raw.entries).toHaveLength(1);
      expect(harness.transportCalls).toEqual([]);
      expect(harness.credentialReads()).toBe(0);
    } finally {
      harness.dispose();
    }
  }, 60_000);
});

describe("GH-667 PH-03 production systemic composition and fallback", () => {
  const NOW_ISO = "2026-12-26T10:00:00.000Z";
  const BASE_OBSERVED_ISO = "2026-12-26T08:00:00.000Z";
  const CANDIDATE_OBSERVED_ISO = "2026-12-26T09:59:00.000Z";
  const TTL_MS = SYSTEMIC_BASE_FAILURE_EVIDENCE_TTL_MS;
  const PROD_REF = VG_PROD_REF;
  const CHANGES_REL = `doc/changes/2026-11/2026-11-23--${PROD_REF}--verify-gates-persistence`;
  const CONFIG_YAML = [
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
  const MULTI_SUITE_CONFIG_YAML = [
    "commandPolicy:",
    "  allow:",
    "    - [bun, test]",
    "    - [pnpm, test]",
    "    - [pnpm, lint]",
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
    "      - job: TS aggregate check",
    "        suites:",
    "          - tests",
    "          - lint",
    "    local:",
    "      - tests",
    "      - lint",
    "",
  ].join("\n");
  const MULTI_SUITE_WORKFLOW_YAML = [
    "jobs:",
    "  ts-test:",
    "    name: TS tests",
    "    steps:",
    "      - run: pnpm test",
    "  ts-lint:",
    "    name: TS lint",
    "    steps:",
    "      - run: pnpm lint",
    "  ts-aggregate:",
    "    name: TS aggregate check",
    "    steps:",
    "      - run: pnpm check",
    "",
  ].join("\n");
  const REPO_SUITES = [
    "tests",
    "lint",
    "format",
    "typecheck",
    "boundaries",
    "prompt-conformance",
    "help-guide-coverage",
    "exports-parity",
  ] as const;
  const REPO_CHAIN = [
    "pnpm lint",
    "pnpm format:check",
    "pnpm typecheck",
    "pnpm test",
    "pnpm check:boundaries",
    "bun run scripts/checks/prompt-conformance.ts",
    "bun run scripts/checks/help-guide-coverage.ts",
    "bun run scripts/checks/exports-parity.ts",
  ].join(" && ");
  const REPO_CONFIG_YAML = [
    "commandPolicy:",
    "  allow:",
    "    - [bun, test]",
    "    - [bun, run, scripts/checks]",
    "    - [pnpm, lint]",
    "    - [pnpm, format:check]",
    "    - [pnpm, typecheck]",
    "    - [pnpm, test]",
    "    - [pnpm, check:boundaries]",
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
    "      - job: TS aggregate check",
    "        suites:",
    ...REPO_SUITES.map((suite) => `          - ${suite}`),
    "    local:",
    ...REPO_SUITES.map((suite) => `      - ${suite}`),
    "",
  ].join("\n");
  const REPO_WORKFLOW_YAML = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
  const PASS_OUTPUT = "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n";
  const FAIL_OUTPUT = "(fail) tests [1.0ms]\n\n1 fail\n0 pass\nRan 1 test across 1 file.\n";

  type SpawnCall = {
    readonly file: string;
    readonly args: readonly string[];
    readonly timeout: number;
  };

  const baseShaOf = (harness: VerifyGatesProductionHarness): string =>
    git(harness.checkout, ["merge-base", "HEAD", "main-tools"]).trim();
  const cloneKeyOf = (harness: VerifyGatesProductionHarness): string =>
    basename(harness.stateLocation);
  const recordPathOf = (harness: VerifyGatesProductionHarness): string =>
    join(harness.stateLocation, SYSTEMIC_BASE_FAILURE_FILE_NAME);
  const lockPathOf = (harness: VerifyGatesProductionHarness): string =>
    join(harness.stateLocation, "systemic-base-failures.lock");
  const slotDirectoryOf = (harness: VerifyGatesProductionHarness): string =>
    join(harness.host.hostRoot, "gate-battery-slots");
  const eventsPathOf = (harness: VerifyGatesProductionHarness): string =>
    join(harness.checkout, CHANGES_REL, "events.jsonl");
  const gateOutcomeCountOf = (harness: VerifyGatesProductionHarness): number => {
    const file = eventsPathOf(harness);
    if (!existsSync(file)) return 0;
    return readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => line.length > 0)
      .flatMap((line) => {
        try {
          const parsed = JSON.parse(line) as unknown;
          return typeof parsed === "object" && parsed !== null
            ? [(parsed as Record<string, unknown>).kind]
            : [];
        } catch {
          return [];
        }
      })
      .filter((kind) => kind === "gate.outcome").length;
  };

  const entryOf = (input: {
    readonly repository: string;
    readonly integrationSha: string;
    readonly checks?: readonly string[];
    readonly classifiedAt?: string;
    readonly fixRef?: string;
  }): SystemicBaseFailureEntry => {
    const classifiedAt = input.classifiedAt ?? BASE_OBSERVED_ISO;
    return {
      repository: input.repository,
      integrationSha: input.integrationSha,
      checks: [...(input.checks ?? ["tests"])],
      evidence: {
        kind: "integration-base-observation",
        baseSha: input.integrationSha,
        observedAt: classifiedAt,
      },
      ...(input.fixRef === undefined ? {} : { fixRef: input.fixRef }),
      classifiedAt,
      expiresAt: new Date(Date.parse(classifiedAt) + TTL_MS).toISOString(),
    };
  };

  const seedRecord = (
    harness: VerifyGatesProductionHarness,
    entry: SystemicBaseFailureEntry | undefined,
  ): void => {
    if (entry === undefined) return;
    const recorded = systemicBaseFailureStoreForRehearsal({
      stateDirectory: harness.stateLocation,
      entry,
    });
    expect(recorded.record?.ok).toBe(true);
  };

  const makeHarness = (input: {
    readonly label: string;
    readonly fail?: boolean;
    readonly stdout?: string;
    readonly stderr?: string;
    readonly status?: number;
    readonly spawnRunner?: HarnessSpawnRunner;
    readonly configYaml?: string;
    readonly packageJson?: string | Readonly<Record<string, unknown>>;
    readonly ciWorkflowYaml?: string;
    readonly systemicCandidateProbe?: (query: {
      readonly repository: string;
      readonly integrationSha: string;
      readonly checks: readonly string[];
    }) =>
      | { readonly file: string; readonly args: readonly string[]; readonly cwd?: string }
      | undefined;
  }): { readonly harness: VerifyGatesProductionHarness; readonly calls: readonly SpawnCall[] } => {
    const calls: SpawnCall[] = [];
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
      packageJson: input.packageJson ?? { scripts: { check: "bun test" } },
      configYaml: input.configYaml ?? CONFIG_YAML,
      contractYaml: VG_PROD_DEFAULT_CONTRACT_YAML,
      ...(input.ciWorkflowYaml === undefined ? {} : { ciWorkflowYaml: input.ciWorkflowYaml }),
      spawnRunner,
      clockIso: () => NOW_ISO,
      ...(input.systemicCandidateProbe === undefined
        ? {}
        : { systemicCandidateProbe: input.systemicCandidateProbe }),
    });
    return { harness, calls };
  };

  type CheckReply =
    | "failure"
    | "success"
    | "empty"
    | "pending"
    | "malformed"
    | "many"
    | "not-found";

  const checkRunsBody = (
    reply: CheckReply,
    observedAt: string,
    name = "tests",
  ): { readonly status: number; readonly body: unknown } => {
    if (reply === "empty") return { status: 200, body: { check_runs: [] } };
    if (reply === "malformed") return { status: 200, body: {} };
    if (reply === "not-found") return { status: 404, body: {} };
    if (reply === "pending") {
      return {
        status: 200,
        body: {
          check_runs: [{ id: 7001, name, status: "in_progress", started_at: observedAt }],
        },
      };
    }
    if (reply === "many") {
      return {
        status: 200,
        body: {
          check_runs: Array.from({ length: 100 }, (_, index) => ({
            id: 7100 + index,
            name,
            status: "completed",
            conclusion: index === 0 ? "failure" : "success",
            started_at: observedAt,
            completed_at: observedAt,
          })),
        },
      };
    }
    const conclusion = reply === "failure" ? "failure" : "success";
    return {
      status: 200,
      body: {
        check_runs: [
          {
            id: 7001,
            name,
            status: "completed",
            conclusion,
            started_at: observedAt,
            completed_at: observedAt,
          },
        ],
      },
    };
  };

  const setReplies = (
    harness: VerifyGatesProductionHarness,
    options: {
      readonly base?: CheckReply;
      readonly head?: CheckReply;
      readonly baseName?: string;
      readonly headName?: string;
    },
  ): { readonly baseSha: string; readonly headSha: string } => {
    const baseSha = baseShaOf(harness);
    const headSha = harness.headSha;
    harness.setReply((url: string) => {
      if (url.includes(`/commits/${baseSha}/check-runs`)) {
        return checkRunsBody(
          options.base ?? "success",
          BASE_OBSERVED_ISO,
          options.baseName ?? "tests",
        );
      }
      if (url.includes(`/commits/${headSha}/check-runs`)) {
        return checkRunsBody(
          options.head ?? "success",
          CANDIDATE_OBSERVED_ISO,
          options.headName ?? "tests",
        );
      }
      return harness.defaultReply(url) as { readonly status: number; readonly body: unknown };
    });
    return { baseSha, headSha };
  };

  type NamedCheckJob = {
    readonly name: string;
    readonly state: "failure" | "success" | "pending";
  };
  const namedCheckRunsBody = (
    jobs: readonly NamedCheckJob[],
    observedAt: string,
  ): { readonly status: number; readonly body: unknown } => ({
    status: 200,
    body: {
      check_runs: jobs.map((job, index) =>
        job.state === "pending"
          ? {
              id: 7200 + index,
              name: job.name,
              status: "in_progress",
              started_at: observedAt,
            }
          : {
              id: 7200 + index,
              name: job.name,
              status: "completed",
              conclusion: job.state,
              started_at: observedAt,
              completed_at: observedAt,
            },
      ),
    },
  });
  const setNamedReplies = (
    harness: VerifyGatesProductionHarness,
    options: {
      readonly base: readonly NamedCheckJob[];
      readonly head: readonly NamedCheckJob[];
    },
  ): { readonly baseSha: string; readonly headSha: string } => {
    const baseSha = baseShaOf(harness);
    const headSha = harness.headSha;
    harness.setReply((url: string) => {
      if (url.includes(`/commits/${baseSha}/check-runs`)) {
        return namedCheckRunsBody(options.base, BASE_OBSERVED_ISO);
      }
      if (url.includes(`/commits/${headSha}/check-runs`)) {
        return namedCheckRunsBody(options.head, CANDIDATE_OBSERVED_ISO);
      }
      return harness.defaultReply(url) as { readonly status: number; readonly body: unknown };
    });
    return { baseSha, headSha };
  };

  const systemicDetailOf = (run: {
    readonly envelope?: Record<string, unknown>;
  }): Record<string, unknown> | undefined => {
    const detail = run.envelope?.detail as
      | { readonly report?: { readonly systemicBaseFailure?: Record<string, unknown> } }
      | undefined;
    return detail?.report?.systemicBaseFailure;
  };
  const errorOf = (run: {
    readonly envelope?: Record<string, unknown>;
  }): Record<string, unknown> => {
    const error = run.envelope?.error;
    return typeof error === "object" && error !== null ? (error as Record<string, unknown>) : {};
  };

  test("PROOF-05 production derives cloneKey and exact merge-base SHA and refuses pre-slot on candidate check-run evidence", async () => {
    const { harness, calls } = makeHarness({ label: "gh667-ph03-refusal" });
    try {
      const baseSha = baseShaOf(harness);
      seedRecord(
        harness,
        entryOf({
          repository: cloneKeyOf(harness),
          integrationSha: baseSha,
          checks: ["tests"],
          fixRef: "GH-651",
        }),
      );
      setReplies(harness, { base: "success", head: "failure" });
      const run = await harness.run(["--json", "verify", "gates", PROD_REF, "--quality-gates"]);
      expect(run.exitCode, run.stderr).toBe(1);
      expect(errorOf(run).code).toBe("verify.gates.failed");
      expect(run.envelope?.data).toBeUndefined();
      const detail = systemicDetailOf(run);
      expect(detail).toBeDefined();
      expect(detail?.integrationSha).toBe(baseSha);
      expect(detail?.checks).toEqual(["tests"]);
      expect(detail?.fixRef).toBe("GH-651");
      expect(detail?.confirmationSource).toBe("same-candidate-evidence");
      expect(calls).toEqual([]);
      expect(existsSync(slotDirectoryOf(harness))).toBe(false);
      expect(gateOutcomeCountOf(harness)).toBe(0);
      expect(
        harness.transportCalls.some((url) =>
          url.includes(`/commits/${harness.headSha}/check-runs`),
        ),
      ).toBe(true);
      expect(harness.credentialReads()).toBeGreaterThan(0);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("PROOF-05 positive base check-run evidence at the exact integration SHA records one entry; incomplete, green, wrong or non-matching evidence records nothing", async () => {
    const positive = makeHarness({ label: "gh667-ph03-base-positive", fail: true });
    try {
      setReplies(positive.harness, { base: "failure", head: "failure" });
      const run = await positive.harness.run([
        "--json",
        "verify",
        "gates",
        PROD_REF,
        "--quality-gates",
      ]);
      expect(run.exitCode, run.stderr).toBe(1);
      expect(errorOf(run).code).toBe("verify.gates.failed");
      expect(systemicDetailOf(run)).toBeUndefined();
      expect(positive.calls).toHaveLength(1);
      expect(positive.calls[0]?.args).toEqual(["run", "check"]);
      const baseSha = baseShaOf(positive.harness);
      const recordPath = recordPathOf(positive.harness);
      expect(existsSync(recordPath)).toBe(true);
      expect(statSync(recordPath).mode & 0o777).toBe(0o600);
      const record = JSON.parse(readFileSync(recordPath, "utf8")) as {
        readonly schemaId?: string;
        readonly entries?: readonly Record<string, unknown>[];
      };
      expect(record.schemaId).toBe(SYSTEMIC_BASE_FAILURE_SCHEMA_ID);
      expect(record.entries).toHaveLength(1);
      const entry = record.entries?.[0] ?? {};
      expect(entry.repository).toBe(cloneKeyOf(positive.harness));
      expect(entry.integrationSha).toBe(baseSha);
      expect(entry.checks).toEqual(["tests"]);
      expect(entry.evidence).toMatchObject({
        kind: "integration-base-observation",
        baseSha,
      });
      const classifiedMs = Date.parse(String(entry.classifiedAt));
      expect(Date.parse(String(entry.expiresAt)) - classifiedMs).toBe(TTL_MS);
    } finally {
      positive.harness.dispose();
    }

    const negativeModes: readonly CheckReply[] = [
      "success",
      "empty",
      "pending",
      "malformed",
      "not-found",
    ];
    for (const mode of negativeModes) {
      const negative = makeHarness({ label: `gh667-ph03-base-${mode}`, fail: true });
      try {
        setReplies(negative.harness, { base: mode, head: "failure" });
        const run = await negative.harness.run([
          "--json",
          "verify",
          "gates",
          PROD_REF,
          "--quality-gates",
        ]);
        expect(run.exitCode, mode).toBe(1);
        expect(errorOf(run).code, mode).toBe("verify.gates.failed");
        expect(systemicDetailOf(run), mode).toBeUndefined();
        expect(negative.calls, mode).toHaveLength(1);
        expect(existsSync(recordPathOf(negative.harness)), mode).toBe(false);
      } finally {
        negative.harness.dispose();
      }
    }
  }, 120_000);

  test("PROOF-05 a non-matching lookup performs zero provider transport, zero credential reads and zero confirmation spawns", async () => {
    const cases = ["absent", "other-repository"] as const;
    for (const mode of cases) {
      const { harness, calls } = makeHarness({ label: `gh667-ph03-nonmatch-${mode}` });
      try {
        const baseSha = baseShaOf(harness);
        if (mode === "other-repository") {
          seedRecord(
            harness,
            entryOf({
              repository: "another-repository-clone-key",
              integrationSha: baseSha,
              checks: ["tests"],
              fixRef: "GH-651",
            }),
          );
        }
        setReplies(harness, { base: "failure", head: "failure" });
        const run = await harness.run(["--json", "verify", "gates", PROD_REF, "--quality-gates"]);
        expect(run.exitCode, `${mode}: ${run.stderr}`).toBe(0);
        expect(systemicDetailOf(run), mode).toBeUndefined();
        expect(calls, mode).toHaveLength(1);
        expect(calls[0]?.file, mode).toBe("bun");
        expect(calls[0]?.args, mode).toEqual(["run", "check"]);
        expect(harness.transportCalls, mode).toEqual([]);
        expect(harness.credentialReads(), mode).toBe(0);
        expect(gateOutcomeCountOf(harness), mode).toBe(1);
      } finally {
        harness.dispose();
      }
    }
  }, 60_000);

  test("PROOF-05 a bounded candidate probe confirms within 30_000 ms and a timed-out, truncated or ambiguous confirmation runs full verification", async () => {
    const probeCalls: SpawnCall[] = [];
    const aggregateCalls: SpawnCall[] = [];
    const probeHarness = makeHarness({
      label: "gh667-ph03-probe-confirm",
      systemicCandidateProbe: () => ({ file: "sys-probe", args: ["probe", "tests"] }),
      spawnRunner: async (file, args, options) => {
        const call = { file, args: [...args], timeout: options.timeout };
        if (file === "sys-probe") {
          probeCalls.push(call);
          return { stdout: "", stderr: "", status: 1, timedOut: false };
        }
        aggregateCalls.push(call);
        return { stdout: PASS_OUTPUT, stderr: "", status: 0, timedOut: false };
      },
    });
    try {
      const baseSha = baseShaOf(probeHarness.harness);
      seedRecord(
        probeHarness.harness,
        entryOf({ repository: cloneKeyOf(probeHarness.harness), integrationSha: baseSha }),
      );
      setReplies(probeHarness.harness, { head: "empty" });
      const run = await probeHarness.harness.run([
        "--json",
        "verify",
        "gates",
        PROD_REF,
        "--quality-gates",
      ]);
      expect(run.exitCode, run.stderr).toBe(1);
      expect(errorOf(run).code).toBe("verify.gates.failed");
      const detail = systemicDetailOf(run);
      expect(detail?.confirmationSource).toBe("candidate-check");
      expect(detail?.integrationSha).toBe(baseSha);
      expect(probeCalls).toHaveLength(1);
      expect(probeCalls[0]?.file).toBe("sys-probe");
      expect(probeCalls[0]?.timeout).toBe(SYSTEMIC_BASE_FAILURE_CONFIRM_TIMEOUT_MS);
      expect(aggregateCalls).toEqual([]);
    } finally {
      probeHarness.harness.dispose();
    }

    const timeoutProbes: SpawnCall[] = [];
    const timeoutHarness = makeHarness({
      label: "gh667-ph03-probe-timeout",
      systemicCandidateProbe: () => ({ file: "sys-probe", args: ["probe"] }),
      spawnRunner: async (file, args, options) => {
        if (file === "sys-probe") {
          timeoutProbes.push({ file, args: [...args], timeout: options.timeout });
          return { stdout: "", stderr: "", status: 1, timedOut: true };
        }
        return { stdout: PASS_OUTPUT, stderr: "", status: 0, timedOut: false };
      },
    });
    try {
      const baseSha = baseShaOf(timeoutHarness.harness);
      seedRecord(
        timeoutHarness.harness,
        entryOf({ repository: cloneKeyOf(timeoutHarness.harness), integrationSha: baseSha }),
      );
      setReplies(timeoutHarness.harness, { head: "empty" });
      const run = await timeoutHarness.harness.run([
        "--json",
        "verify",
        "gates",
        PROD_REF,
        "--quality-gates",
      ]);
      expect(run.exitCode, run.stderr).toBe(0);
      expect(systemicDetailOf(run)).toBeUndefined();
      expect(timeoutProbes).toHaveLength(1);
      expect(timeoutProbes[0]?.timeout).toBe(SYSTEMIC_BASE_FAILURE_CONFIRM_TIMEOUT_MS);
      expect(gateOutcomeCountOf(timeoutHarness.harness)).toBe(1);
    } finally {
      timeoutHarness.harness.dispose();
    }

    for (const head of ["many", "pending"] as const) {
      const { harness, calls } = makeHarness({ label: `gh667-ph03-confirm-${head}` });
      try {
        const baseSha = baseShaOf(harness);
        seedRecord(harness, entryOf({ repository: cloneKeyOf(harness), integrationSha: baseSha }));
        setReplies(harness, { head });
        const run = await harness.run(["--json", "verify", "gates", PROD_REF, "--quality-gates"]);
        expect(run.exitCode, `${head}: ${run.stderr}`).toBe(0);
        expect(systemicDetailOf(run), head).toBeUndefined();
        expect(calls, head).toHaveLength(1);
        expect(calls[0]?.args, head).toEqual(["run", "check"]);
        expect(gateOutcomeCountOf(harness), head).toBe(1);
      } finally {
        harness.dispose();
      }
    }
  }, 120_000);

  test("PROOF-14 absent, unreadable, oversized, wrong-schema, wrong-mode or write-refused storage falls back to full verification without approval", async () => {
    const modes = [
      "absent",
      "corrupt",
      "wrong-schema",
      "oversized",
      "unreadable",
      "wrong-mode",
    ] as const;
    for (const mode of modes) {
      const { harness, calls } = makeHarness({ label: `gh667-ph03-storage-${mode}` });
      try {
        setReplies(harness, { base: "failure", head: "failure" });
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
          writeFileSync(recordPath, "x".repeat(SYSTEMIC_BASE_FAILURE_FILE_MAX_BYTES + 1), {
            encoding: "utf8",
            mode: 0o600,
          });
          chmodSync(recordPath, 0o600);
        } else if (mode === "unreadable") {
          mkdirSync(recordPath, { recursive: true, mode: 0o700 });
        } else if (mode === "wrong-mode") {
          seedRecord(
            harness,
            entryOf({
              repository: cloneKeyOf(harness),
              integrationSha: baseShaOf(harness),
              checks: ["tests"],
              fixRef: "GH-651",
            }),
          );
          chmodSync(recordPath, 0o644);
        }
        const run = await harness.run(["--json", "verify", "gates", PROD_REF, "--quality-gates"]);
        expect(run.exitCode, `${mode}: ${run.stderr}`).toBe(0);
        expect(systemicDetailOf(run), mode).toBeUndefined();
        expect(calls, mode).toHaveLength(1);
        expect(calls[0]?.args, mode).toEqual(["run", "check"]);
        expect(harness.transportCalls, mode).toEqual([]);
        expect(harness.credentialReads(), mode).toBe(0);
        expect(gateOutcomeCountOf(harness), mode).toBe(1);
      } finally {
        harness.dispose();
      }
    }

    const writer = makeHarness({ label: "gh667-ph03-writer-refusal", fail: true });
    try {
      const baseSha = baseShaOf(writer.harness);
      seedRecord(
        writer.harness,
        entryOf({
          repository: cloneKeyOf(writer.harness),
          integrationSha: baseSha,
          checks: ["tests"],
          fixRef: "GH-651",
        }),
      );
      const originalText = readFileSync(recordPathOf(writer.harness), "utf8");
      setReplies(writer.harness, { base: "failure", head: "success" });
      mkdirSync(lockPathOf(writer.harness), { recursive: true, mode: 0o700 });
      const run = await writer.harness.run([
        "--json",
        "verify",
        "gates",
        PROD_REF,
        "--quality-gates",
      ]);
      expect(run.exitCode, run.stderr).toBe(1);
      expect(errorOf(run).code).toBe("verify.gates.failed");
      expect(systemicDetailOf(run)).toBeUndefined();
      expect(writer.calls).toHaveLength(1);
      expect(readFileSync(recordPathOf(writer.harness), "utf8")).toBe(originalText);
      expect(statSync(recordPathOf(writer.harness)).mode & 0o777).toBe(0o600);
      expect(gateOutcomeCountOf(writer.harness)).toBe(1);
    } finally {
      writer.harness.dispose();
    }
  }, 120_000);

  const createMultiSuiteHarness = (input: {
    readonly label: string;
    readonly failStep?: "test" | "lint";
  }): {
    readonly harness: VerifyGatesProductionHarness;
    readonly spawnCalls: readonly SpawnCall[];
  } => {
    const spawnCalls: SpawnCall[] = [];
    const spawnRunner: HarnessSpawnRunner = async (file, args, options) => {
      spawnCalls.push({ file, args: [...args], timeout: options.timeout });
      const stepName = args[0] ?? "";
      const fail = input.failStep !== undefined && stepName === input.failStep;
      return {
        stdout: fail ? FAIL_OUTPUT : PASS_OUTPUT,
        stderr: "",
        status: fail ? 1 : 0,
        timedOut: false,
      };
    };
    const { harness } = makeHarness({
      label: input.label,
      packageJson: { scripts: { check: "pnpm test && pnpm lint" } },
      configYaml: MULTI_SUITE_CONFIG_YAML,
      ciWorkflowYaml: MULTI_SUITE_WORKFLOW_YAML,
      spawnRunner,
    });
    return { harness, spawnCalls };
  };

  test("RFIND-09 a multi-suite battery with a real CI job name records the failing local suite from positive base evidence", async () => {
    const { harness, spawnCalls } = createMultiSuiteHarness({
      label: "gh667-rfind09-multi-record",
      failStep: "test",
    });
    try {
      setReplies(harness, {
        base: "failure",
        head: "success",
        baseName: "TS tests",
        headName: "TS tests",
      });
      const run = await harness.run(["--json", "verify", "gates", PROD_REF, "--quality-gates"]);
      expect(run.exitCode, run.stderr).toBe(1);
      expect(errorOf(run).code).toBe("verify.gates.failed");
      expect(systemicDetailOf(run)).toBeUndefined();
      expect(spawnCalls.map((call) => `${call.file} ${call.args.join(" ")}`)).toEqual([
        "pnpm test",
      ]);
      const recordPath = recordPathOf(harness);
      expect(existsSync(recordPath)).toBe(true);
      expect(statSync(recordPath).mode & 0o777).toBe(0o600);
      const record = JSON.parse(readFileSync(recordPath, "utf8")) as {
        readonly entries?: readonly Record<string, unknown>[];
      };
      expect(record.entries).toHaveLength(1);
      const entry = record.entries?.[0] ?? {};
      expect(entry.repository).toBe(cloneKeyOf(harness));
      expect(entry.integrationSha).toBe(baseShaOf(harness));
      expect(entry.checks).toEqual(["tests"]);
      expect(entry.evidence).toMatchObject({
        kind: "integration-base-observation",
        baseSha: baseShaOf(harness),
      });
      expect(gateOutcomeCountOf(harness)).toBe(1);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("RFIND-09 a confirmed pre-slot refusal maps a real CI job name to the canonical stored check identity", async () => {
    const { harness, spawnCalls } = createMultiSuiteHarness({
      label: "gh667-rfind09-multi-refusal",
    });
    try {
      seedRecord(
        harness,
        entryOf({
          repository: cloneKeyOf(harness),
          integrationSha: baseShaOf(harness),
          checks: ["tests"],
          fixRef: "GH-651",
        }),
      );
      setReplies(harness, {
        base: "success",
        head: "failure",
        baseName: "TS tests",
        headName: "TS tests",
      });
      const run = await harness.run(["--json", "verify", "gates", PROD_REF, "--quality-gates"]);
      expect(run.exitCode, run.stderr).toBe(1);
      expect(errorOf(run).code).toBe("verify.gates.failed");
      expect(run.envelope?.data).toBeUndefined();
      const detail = systemicDetailOf(run);
      expect(detail?.integrationSha).toBe(baseShaOf(harness));
      expect(detail?.checks).toEqual(["tests"]);
      expect(detail?.fixRef).toBe("GH-651");
      expect(detail?.confirmationSource).toBe("same-candidate-evidence");
      expect(spawnCalls).toEqual([]);
      expect(existsSync(slotDirectoryOf(harness))).toBe(false);
      expect(gateOutcomeCountOf(harness)).toBe(0);
      expect(
        harness.transportCalls.some((url) =>
          url.includes(`/commits/${harness.headSha}/check-runs`),
        ),
      ).toBe(true);
      expect(harness.credentialReads()).toBeGreaterThan(0);
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("RFIND-09 fix-lane, changed-base and stale-record negatives run normal full verification with the multi-suite battery", async () => {
    const fixLane = createMultiSuiteHarness({ label: "gh667-rfind09-fix-lane" });
    try {
      seedRecord(
        fixLane.harness,
        entryOf({
          repository: cloneKeyOf(fixLane.harness),
          integrationSha: baseShaOf(fixLane.harness),
          checks: ["tests"],
          fixRef: PROD_REF,
        }),
      );
      setReplies(fixLane.harness, {
        base: "failure",
        head: "success",
        baseName: "TS tests",
        headName: "TS tests",
      });
      const run = await fixLane.harness.run([
        "--json",
        "verify",
        "gates",
        PROD_REF,
        "--quality-gates",
      ]);
      expect(run.exitCode, run.stderr).toBe(0);
      expect(systemicDetailOf(run)).toBeUndefined();
      expect(fixLane.spawnCalls.map((call) => `${call.file} ${call.args.join(" ")}`)).toEqual([
        "pnpm test",
        "pnpm lint",
      ]);
      expect(gateOutcomeCountOf(fixLane.harness)).toBe(1);
      expect(
        fixLane.harness.transportCalls.some((url) =>
          url.includes(`/commits/${fixLane.harness.headSha}/check-runs`),
        ),
      ).toBe(true);
    } finally {
      fixLane.harness.dispose();
    }

    const negatives = [
      {
        label: "changed-base",
        entry: (harness: VerifyGatesProductionHarness): SystemicBaseFailureEntry =>
          entryOf({
            repository: cloneKeyOf(harness),
            integrationSha: "9".repeat(40),
            checks: ["tests"],
            fixRef: "GH-651",
          }),
      },
      {
        label: "stale-record",
        entry: (harness: VerifyGatesProductionHarness): SystemicBaseFailureEntry =>
          entryOf({
            repository: cloneKeyOf(harness),
            integrationSha: baseShaOf(harness),
            checks: ["tests"],
            classifiedAt: "2026-12-24T08:00:00.000Z",
            fixRef: "GH-651",
          }),
      },
    ] as const;
    for (const negative of negatives) {
      const { harness, spawnCalls } = createMultiSuiteHarness({
        label: `gh667-rfind09-${negative.label}`,
      });
      try {
        seedRecord(harness, negative.entry(harness));
        setReplies(harness, {
          base: "failure",
          head: "failure",
          baseName: "TS tests",
          headName: "TS tests",
        });
        const run = await harness.run(["--json", "verify", "gates", PROD_REF, "--quality-gates"]);
        expect(run.exitCode, `${negative.label}: ${run.stderr}`).toBe(0);
        expect(systemicDetailOf(run), negative.label).toBeUndefined();
        expect(
          spawnCalls.map((call) => `${call.file} ${call.args.join(" ")}`),
          negative.label,
        ).toEqual(["pnpm test", "pnpm lint"]);
        expect(harness.transportCalls, negative.label).toEqual([]);
        expect(harness.credentialReads(), negative.label).toBe(0);
        expect(gateOutcomeCountOf(harness), negative.label).toBe(1);
      } finally {
        harness.dispose();
      }
    }
  }, 120_000);

  const createRepoShapedHarness = (input: {
    readonly label: string;
    readonly failCommand?: string;
  }): {
    readonly harness: VerifyGatesProductionHarness;
    readonly spawnCalls: readonly SpawnCall[];
  } => {
    const spawnCalls: SpawnCall[] = [];
    const spawnRunner: HarnessSpawnRunner = async (file, args, options) => {
      spawnCalls.push({ file, args: [...args], timeout: options.timeout });
      const command = `${file} ${args.join(" ")}`.trim();
      const fail = input.failCommand !== undefined && command === input.failCommand;
      return {
        stdout: fail ? FAIL_OUTPUT : PASS_OUTPUT,
        stderr: "",
        status: fail ? 1 : 0,
        timedOut: false,
      };
    };
    const { harness } = makeHarness({
      label: input.label,
      packageJson: { scripts: { check: REPO_CHAIN } },
      configYaml: REPO_CONFIG_YAML,
      ciWorkflowYaml: REPO_WORKFLOW_YAML,
      spawnRunner,
    });
    return { harness, spawnCalls };
  };
  const repoCommandsOf = (calls: readonly SpawnCall[]): readonly string[] =>
    calls.map((call) => `${call.file} ${call.args.join(" ")}`.trim());
  const UNRELATED_NON_BATTERY_JOBS = [
    "TS wall-clock latency budgets",
    "Doc distribution drift guard",
  ] as const;

  test("RFIND-21 repository-shaped positive base evidence still records the mapped failing suite", async () => {
    const { harness, spawnCalls } = createRepoShapedHarness({
      label: "gh667-rfind21-repo-record",
      failCommand: "pnpm test",
    });
    try {
      setNamedReplies(harness, {
        base: [
          { name: "TS tests", state: "failure" },
          { name: "TS aggregate check", state: "failure" },
        ],
        head: [
          { name: "TS tests", state: "success" },
          { name: "TS aggregate check", state: "success" },
        ],
      });
      const run = await harness.run(["--json", "verify", "gates", PROD_REF, "--quality-gates"]);
      expect(run.exitCode, run.stderr).toBe(1);
      expect(errorOf(run).code).toBe("verify.gates.failed");
      expect(systemicDetailOf(run)).toBeUndefined();
      expect(repoCommandsOf(spawnCalls)).toEqual([
        "pnpm lint",
        "pnpm format:check",
        "pnpm typecheck",
        "pnpm test",
      ]);
      const recordPath = recordPathOf(harness);
      expect(existsSync(recordPath)).toBe(true);
      expect(statSync(recordPath).mode & 0o777).toBe(0o600);
      const record = JSON.parse(readFileSync(recordPath, "utf8")) as {
        readonly entries?: readonly Record<string, unknown>[];
      };
      expect(record.entries).toHaveLength(1);
      expect(record.entries?.[0]?.checks).toEqual(["tests"]);
      expect(record.entries?.[0]?.repository).toBe(cloneKeyOf(harness));
      expect(record.entries?.[0]?.integrationSha).toBe(baseShaOf(harness));
    } finally {
      harness.dispose();
    }
  }, 60_000);

  test("RFIND-21 recording ignores unrelated non-battery jobs whose run commands mention test scripts", async () => {
    for (const unrelated of UNRELATED_NON_BATTERY_JOBS) {
      const { harness, spawnCalls } = createRepoShapedHarness({
        label: `gh667-rfind21-ignore-record-${unrelated.replace(/[^a-z0-9]+/giu, "-")}`,
        failCommand: "pnpm test",
      });
      try {
        setNamedReplies(harness, {
          base: [
            { name: "TS tests", state: "success" },
            { name: "TS aggregate check", state: "success" },
            { name: unrelated, state: "failure" },
          ],
          head: [
            { name: "TS tests", state: "success" },
            { name: "TS aggregate check", state: "success" },
          ],
        });
        const run = await harness.run(["--json", "verify", "gates", PROD_REF, "--quality-gates"]);
        expect(run.exitCode, `${unrelated}: ${run.stderr}`).toBe(1);
        expect(errorOf(run).code, unrelated).toBe("verify.gates.failed");
        expect(systemicDetailOf(run), unrelated).toBeUndefined();
        expect(repoCommandsOf(spawnCalls), unrelated).toEqual([
          "pnpm lint",
          "pnpm format:check",
          "pnpm typecheck",
          "pnpm test",
        ]);
        expect(existsSync(recordPathOf(harness)), unrelated).toBe(false);
      } finally {
        harness.dispose();
      }
    }
  }, 120_000);

  test("RFIND-21 refusal ignores unrelated non-battery jobs red while TS tests and the aggregate are green", async () => {
    for (const unrelated of UNRELATED_NON_BATTERY_JOBS) {
      const { harness, spawnCalls } = createRepoShapedHarness({
        label: `gh667-rfind21-ignore-refusal-${unrelated.replace(/[^a-z0-9]+/giu, "-")}`,
      });
      try {
        seedRecord(
          harness,
          entryOf({
            repository: cloneKeyOf(harness),
            integrationSha: baseShaOf(harness),
            checks: ["tests"],
            fixRef: "GH-651",
          }),
        );
        setNamedReplies(harness, {
          base: [
            { name: "TS tests", state: "failure" },
            { name: "TS aggregate check", state: "failure" },
          ],
          head: [
            { name: "TS tests", state: "success" },
            { name: "TS aggregate check", state: "success" },
            { name: unrelated, state: "failure" },
          ],
        });
        const run = await harness.run(["--json", "verify", "gates", PROD_REF, "--quality-gates"]);
        expect(run.exitCode, `${unrelated}: ${run.stderr}`).toBe(0);
        expect(systemicDetailOf(run), unrelated).toBeUndefined();
        expect(repoCommandsOf(spawnCalls), unrelated).toHaveLength(REPO_SUITES.length);
        expect(gateOutcomeCountOf(harness), unrelated).toBe(1);
        expect(
          harness.transportCalls.some((url) =>
            url.includes(`/commits/${harness.headSha}/check-runs`),
          ),
          unrelated,
        ).toBe(true);
      } finally {
        harness.dispose();
      }
    }
  }, 120_000);

  test("RFIND-21 different-cause and pending candidate evidence still run normal verification", async () => {
    const cases: readonly {
      readonly label: string;
      readonly head: readonly NamedCheckJob[];
    }[] = [
      {
        label: "different-cause",
        head: [
          { name: "TS tests", state: "success" },
          { name: "TS aggregate check", state: "success" },
          { name: "TS lint", state: "failure" },
        ],
      },
      {
        label: "pending-evidence",
        head: [
          { name: "TS tests", state: "pending" },
          { name: "TS aggregate check", state: "success" },
        ],
      },
    ];
    for (const item of cases) {
      const { harness, spawnCalls } = createRepoShapedHarness({
        label: `gh667-rfind21-${item.label}`,
      });
      try {
        seedRecord(
          harness,
          entryOf({
            repository: cloneKeyOf(harness),
            integrationSha: baseShaOf(harness),
            checks: ["tests"],
            fixRef: "GH-651",
          }),
        );
        setNamedReplies(harness, {
          base: [
            { name: "TS tests", state: "failure" },
            { name: "TS aggregate check", state: "failure" },
          ],
          head: item.head,
        });
        const run = await harness.run(["--json", "verify", "gates", PROD_REF, "--quality-gates"]);
        expect(run.exitCode, `${item.label}: ${run.stderr}`).toBe(0);
        expect(systemicDetailOf(run), item.label).toBeUndefined();
        expect(repoCommandsOf(spawnCalls), item.label).toHaveLength(REPO_SUITES.length);
        expect(gateOutcomeCountOf(harness), item.label).toBe(1);
      } finally {
        harness.dispose();
      }
    }
  }, 120_000);
});
