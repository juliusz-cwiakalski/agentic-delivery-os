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
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createVerifyCommandDefinition } from "../../packages/cli/src/commands/verify";
import type { CommandProgram } from "../../packages/cli/src/index";
import { runCli } from "../../packages/cli/src/index";
import { projectExitCode } from "../../packages/cli/src/projection";
import {
  type CapsuleProducerPort,
  type CapsuleProducerRequest,
  ERROR_TABLE,
  MERGE_GATE_VERIFICATION_SCHEMA,
  type StateStorePort,
  VERIFY_GATES_MAX_CITATION_NAMES,
} from "../../packages/core/src/contracts/index";
import { resolveMergeGateSet } from "../../packages/core/src/domain/merge-gate-set";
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
  VG_PROD_REF,
} from "../fixtures/verify-gates/production-composition";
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
      readonly runAggregate?: () => Promise<{
        readonly stdout: string;
        readonly stderr: string;
        readonly status: number;
        readonly timedOut: boolean;
      }>;
      readonly readLocalSuites?: () => readonly string[];
      readonly readHeadSha?: () => Promise<string | undefined>;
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
        nowMs: () => 1,
        qualityGates: {
          readAggregateCommand: () => ({
            ok: true as const,
            file: "bun",
            args: ["run", "check"],
            cwd: ".",
          }),
          runAggregate:
            overrides.runAggregate ??
            (async () => ({ stdout: "", stderr: "", status: 0, timedOut: false })),
          readLocalSuites: overrides.readLocalSuites ?? (() => ["tests", "lint"]),
          readHeadSha: overrides.readHeadSha ?? (async () => "0".repeat(40)),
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
        `${SYNTHETIC_BRAND.binaryName} verify gates GH-617  pass  2/2`,
        "tests  pass  aggregate-check-passed",
        "lint  pass  aggregate-check-passed",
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
        `${SYNTHETIC_BRAND.binaryName} verify gates GH-617  pass  2/2`,
        "tests  pass  aggregate-check-passed",
        "lint  pass  aggregate-check-passed",
        "capsule: not appended (capsule.append-failed)",
      ].join("\n") + "\n",
    );
    expect(outcome.stdout.split("capsule: not appended (capsule.append-failed)")).toHaveLength(2);
  }, 30_000);
});
