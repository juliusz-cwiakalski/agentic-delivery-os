/** TC-VGATES-013..017, 062 — lifecycle finalization from structured evidence. */
import { describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGateBatterySlotStore } from "../../packages/adapters/src/file/gate-battery-slots";
import { createNodeResourceAccountingStore } from "../../packages/adapters/src/host/resource-accounting-store";
import { resolveResourceConfig } from "../../packages/adapters/src/host/resource-sampler";
import type { VerifyCommandRuntime } from "../../packages/cli/src/commands/verify";
import type {
  VerifyGatesAggregateRun,
  VerifyGatesBatteryGuard,
  VerifyGatesCommandRuntime,
  VerifyGatesPmNotesRead,
  VerifyGatesRegistryRead,
} from "../../packages/cli/src/commands/verify-gates";
import {
  createProductionGateResourceRecorderFor,
  createVerifyGatesBatteryGuard,
} from "../../packages/cli/src/production";
import {
  CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
  CAPSULE_PAYLOAD_FIELDS,
  type CapsuleEvent,
  type CapsuleProducerPort,
  type CapsuleProducerRequest,
  FAST_TIER_STEP_IDS,
  GATE_BATTERY_RUN_SCHEMA_ID,
  GATE_BATTERY_RUNS_FILE_NAME,
  GATE_CHAIN_STEP_IDS,
  type GateBatteryRunLedgerPort,
  type GateBatteryRunRecord,
  type GateBatterySlotPort,
  type ProductTreeEntry,
  QUALITY_GATES_GATE_SET,
  QUALITY_GATES_TIMEOUT_MS,
  type QualityGatesDiagnostics,
  SYSTEMIC_BASE_FAILURE_SCHEMA_ID,
  type SystemicBaseClassificationPort,
  type SystemicBaseFailureEntry,
  type SystemicBaseFailureEvidenceObservation,
  type SystemicBaseFailureLookup,
  type SystemicCandidateConfirmation,
  RESOURCE_SAMPLE_SCHEMA_ID,
  RESOURCE_SPAN_SCHEMA_ID,
  type ResourceSampleRecord,
  type ResourceSpanRecord,
  type TreeReadPort,
  VERIFY_GATES_BATTERY_DIRECTORY,
  VERIFY_GATES_BATTERY_GUARD_SCHEMA,
  VERIFY_GATES_BATTERY_STALE_MS,
  type VerifyGatesAdmissionFacts,
  type VerifyGatesQualityObligationEvidence,
} from "../../packages/core/src/contracts/index";
import * as dispatchResumeModule from "../../packages/core/src/domain/dispatch-resume";
import type { RecordedGateOutcome } from "../../packages/core/src/domain/gate-reuse";
import {
  evaluateVerifyGates,
  isGreenGateOutcome,
  payloadFieldViolations,
  recordedGateOutcomeOf,
  verifyGatesUnknownIdentity,
} from "../../packages/core/src/domain/index";
import {
  buildResourceReport,
  buildResourceSampleRecord,
  buildResourceSpanRecord,
  joinResourceSamples,
} from "../../packages/core/src/domain/resources";
import { type GateRunPorts, runGateRun } from "../../packages/core/src/index";
import {
  parseQualityGatesDiagnostics,
  serializeQualityGatesDiagnostics,
} from "../../packages/core/src/domain/verify-gates";
import { API_MEMBER } from "../fixtures/cross-repository/constants";
import {
  declaredMember,
  greenMemberReads,
  landingObservation,
  type MemberGatesWorld,
  memberGatesRuntime,
  reviewObservation,
} from "../fixtures/cross-repository/facts";
import {
  baseFacts,
  CHANGE_REF,
  clone,
  lifecycle,
  workItem,
} from "../fixtures/verify-gates/cases/facts";
import { combinedRuntime, type Run, runVerify } from "../fixtures/verify-gates/cases/harness";
import { fullBase } from "./verify-support";

const lifecycleRecord = (facts: ReturnType<typeof baseFacts>) =>
  evaluateVerifyGates(facts).gates[0];

const countOf = (record: ReturnType<typeof lifecycleRecord>, name: string): number | undefined =>
  record.citation.counts.find((entry) => entry.name === name)?.value;

describe("TC-VGATES-013/014 complete full and LITE ledgers pass", () => {
  test("full finished passes with counts and registry evidence", () => {
    const record = lifecycleRecord(baseFacts());
    expect(record.id).toBe("lifecycle-finalization");
    expect(record.verdict).toBe("pass");
    expect(record.reason).toBe("lifecycle-complete");
    expect(record.citation.sources.map((source) => `${source.name}:${source.outcome}`)).toEqual([
      "pm-notes:read",
      "delivery-registry:read",
    ]);
    expect(countOf(record, "required")).toBe(11);
    expect(countOf(record, "completed")).toBe(11);
    expect(countOf(record, "missing")).toBe(0);
    expect(countOf(record, "registryRecords")).toBe(12);
    expect(countOf(record, "registryTransitions")).toBe(3);
    expect(countOf(record, "overlaid")).toBe(2);
    expect(record.citation.identity.changeRef).toBe(CHANGE_REF);
  });

  test("LITE finished passes with only the LITE set", () => {
    const facts = clone(baseFacts());
    const required = [
      "inception",
      "discovery",
      "specification",
      "test_planning",
      "delivery",
      "closeout",
    ];
    facts.lifecycle.evaluation = lifecycle({
      variant: "lite",
      requiredPhases: required,
      completedPhases: required,
      declaration: { requiredCount: 6, completedCount: 6 },
      registry: {
        present: true,
        verifiedEmpty: false,
        recordCount: 2,
        transitionCount: 1,
        overlaidPhases: [required[0] as string],
      },
    });
    const record = lifecycleRecord(facts);
    expect(record.verdict).toBe("pass");
    expect(countOf(record, "required")).toBe(6);
    expect(countOf(record, "completed")).toBe(6);
  });
});

describe("TC-VGATES-015 incomplete and terminal failures reuse identities", () => {
  test("partial carries ordered missing phases and the reused code", () => {
    const facts = clone(baseFacts());
    facts.lifecycle.evaluation = lifecycle({
      outcome: "partial",
      completedPhases: ["phase-1", "phase-2"],
      missingPhases: ["phase-3", "phase-4"],
      declaration: { requiredCount: 11, completedCount: 2 },
      code: "verify.ledger.incomplete",
    });
    const record = lifecycleRecord(facts);
    expect(record.verdict).toBe("fail");
    expect(record.reason).toBe("lifecycle-incomplete");
    expect(record.citation.names[0]?.values).toEqual(["phase-3", "phase-4"]);
    expect(countOf(record, "missing")).toBe(2);
    expect(record.citation.sources[0]?.failureCode).toBe("verify.ledger.incomplete");
  });

  test("malformed notes yields empty arrays, zero counts, and a failed source", () => {
    const facts = clone(baseFacts());
    facts.lifecycle.evaluation = {
      variant: "unknown",
      outcome: "failed",
      requiredPhases: [],
      completedPhases: [],
      missingPhases: [],
      declaration: { requiredCount: 0, completedCount: 0 },
      registry: {
        present: false,
        verifiedEmpty: false,
        recordCount: 0,
        transitionCount: 0,
        overlaidPhases: [],
      },
      kind: "lint",
      code: "lint.notes.malformed",
    };
    const record = lifecycleRecord(facts);
    expect(record.verdict).toBe("fail");
    expect(countOf(record, "required")).toBe(0);
    expect(countOf(record, "completed")).toBe(0);
    expect(record.citation.sources[0]).toMatchObject({
      name: "pm-notes",
      outcome: "failed",
      failureCode: "lint.notes.malformed",
    });
    expect(record.citation.sources[1]?.outcome).toBe("not-attempted");
  });

  test("missing target is absent, not failed", () => {
    const facts = clone(baseFacts());
    facts.lifecycle.evaluation = {
      variant: "unknown",
      outcome: "failed",
      requiredPhases: [],
      completedPhases: [],
      missingPhases: [],
      declaration: { requiredCount: 0, completedCount: 0 },
      registry: {
        present: false,
        verifiedEmpty: false,
        recordCount: 0,
        transitionCount: 0,
        overlaidPhases: [],
      },
      kind: "lint",
      code: "lint.target.missing",
    };
    const record = lifecycleRecord(facts);
    expect(record.verdict).toBe("fail");
    expect(record.citation.sources[0]?.outcome).toBe("absent");
  });
});

describe("TC-VGATES-016/017 registry failures are unknown with their identity", () => {
  test("platform state failure is unknown and reuses state.store.torn", () => {
    const facts = clone(baseFacts());
    facts.lifecycle.evaluation = lifecycle({
      outcome: "state-unverified",
      kind: "state",
      code: "state.store.torn",
      registry: {
        present: false,
        verifiedEmpty: false,
        recordCount: 0,
        transitionCount: 0,
        overlaidPhases: [],
      },
    });
    const evaluated = evaluateVerifyGates(facts);
    const record = evaluated.gates[0];
    expect(record?.verdict).toBe("unknown");
    expect(record?.reason).toBe("lifecycle-unverifiable");
    expect(record?.citation.sources[1]).toMatchObject({
      name: "delivery-registry",
      outcome: "failed",
      failureCode: "state.store.torn",
    });
    expect(verifyGatesUnknownIdentity(evaluated)?.code).toBe("state.store.torn");
  });

  test("user state failure keeps the user identity for the overall unknown", () => {
    const facts = clone(baseFacts());
    facts.lifecycle.evaluation = lifecycle({
      outcome: "state-unverified",
      kind: "state",
      code: "state.permission.denied",
    });
    const evaluated = evaluateVerifyGates(facts);
    expect(evaluated.overall).toBe("unknown");
    expect(verifyGatesUnknownIdentity(evaluated)?.code).toBe("state.permission.denied");
    expect(verifyGatesUnknownIdentity(evaluated)?.projectionClass).toBe("user-validation");
  });
});

describe("TC-VGATES-062 structured evidence is the only source", () => {
  test("mutating an evaluation field moves the citation and no summary is parsed", () => {
    const baseline = lifecycleRecord(baseFacts());
    const facts = clone(baseFacts());
    facts.lifecycle.evaluation = lifecycle({
      registry: {
        present: true,
        verifiedEmpty: false,
        recordCount: 99,
        transitionCount: 4,
        overlaidPhases: ["phase-1"],
      },
    });
    const mutated = lifecycleRecord(facts);
    expect(countOf(mutated, "registryRecords")).toBe(99);
    expect(countOf(mutated, "overlaid")).toBe(1);
    expect(countOf(mutated, "registryRecords")).not.toBe(countOf(baseline, "registryRecords"));
  });
});

describe("TC-VGATES-013/015/062 the handler drives the real EvaluateVerifyChange", () => {
  const lifecycleLine = (result: Awaited<ReturnType<typeof runVerify>>): string => {
    const summary = (result.envelope?.error as { summary?: string } | undefined)?.summary ?? "";
    return summary.split("\n").find((line) => line.startsWith("lifecycle-finalization ")) ?? "";
  };

  const runtimeWith = (document: VerifyGatesPmNotesRead, registry: VerifyGatesRegistryRead) => {
    const base = combinedRuntime();
    const gates = base.gates;
    if (gates === undefined) throw new Error("combined runtime is missing the gates member");
    return {
      ...base,
      gates: { ...gates, readLifecycle: () => ({ document, registry }) },
    };
  };

  const emptyRegistry: VerifyGatesRegistryRead = {
    ok: true,
    present: false,
    verifiedEmpty: false,
    transitions: [],
    recordCount: 0,
  };

  test("a missing target evaluates to a failed ledger with empty counts and an absent source", async () => {
    const result = await runVerify(runtimeWith({ ok: false, reason: "missing" }, emptyRegistry), [
      "gates",
      "GH-178",
    ]);
    expect(result.exitCode).toBe(1);
    const line = lifecycleLine(result);
    expect(line).toContain("reason=lifecycle-incomplete");
    expect(line).toContain("source=pm-notes:absent+delivery-registry:not-attempted");
    expect(line).toContain("counts=required=0,completed=0,missing=0");
    expect(line).toContain("names=-");
  });

  test("a malformed document evaluates to a failed ledger with a failed source", async () => {
    const result = await runVerify(
      runtimeWith(
        {
          ok: false,
          reason: "malformed",
          file: "chg-GH-178-pm-notes.yaml",
          parseFailure: { class: "syntax", location: "line 1" },
        },
        emptyRegistry,
      ),
      ["gates", "GH-178"],
    );
    expect(result.exitCode).toBe(1);
    const line = lifecycleLine(result);
    expect(line).toContain("reason=lifecycle-incomplete");
    expect(line).toContain("source=pm-notes:failed+delivery-registry:not-attempted");
    expect(line).toContain("counts=required=0,completed=0,missing=0");
  });

  test("a user state failure evaluates to an unknown lifecycle with failed registry evidence", async () => {
    const result = await runVerify(
      runtimeWith(
        { ok: true, file: "fixture.yaml", text: "", value: fullBase() },
        {
          ok: false,
          error: { kind: "state", code: "state.permission.denied", summary: "denied" },
        },
      ),
      ["gates", "GH-178"],
    );
    expect(result.exitCode).toBe(1);
    const line = lifecycleLine(result);
    expect(line).toContain("unknown reason=lifecycle-unverifiable");
    expect(line).toContain("source=pm-notes:read+delivery-registry:failed");
  });
});

describe("GH-438 AC-13 quality gates consume execution evidence", () => {
  const freshPass = (): VerifyGatesQualityObligationEvidence => ({
    proofId: "PROOF-01",
    criterion: "AC-01",
    requiredForMerge: true,
    status: "PASS",
    fresh: true,
    staleReasons: [],
    evidence: "ev-0123456789abcdef",
    evidenceAvailable: true,
  });

  const harness = (
    stdout: string,
    obligations: readonly VerifyGatesQualityObligationEvidence[],
    suites: readonly string[] = ["tests"],
    run: { readonly status: number; readonly timedOut: boolean } = {
      status: 0,
      timedOut: false,
    },
    withEvidence = true,
  ): {
    readonly runtime: Parameters<typeof runVerify>[0];
    readonly requests: CapsuleProducerRequest[];
  } => {
    const requests: CapsuleProducerRequest[] = [];
    const capsule: CapsuleProducerPort = {
      append: (request) => {
        requests.push(request);
        if (
          new TextEncoder().encode(JSON.stringify(request.payload)).length >
          CAPSULE_MAX_EVENT_PAYLOAD_BYTES
        ) {
          return {
            ok: false,
            code: "capsule.payload-cap",
            detail: `the payload exceeds ${CAPSULE_MAX_EVENT_PAYLOAD_BYTES} bytes`,
          };
        }
        return {
          ok: true,
          appended: true,
          sequence: requests.length,
          eventKey: request.eventKey,
        };
      },
    };
    const base = combinedRuntime();
    const gates = base.gates;
    if (gates === undefined) throw new Error("combined runtime is missing the gates member");
    return {
      requests,
      runtime: {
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
            runAggregate: async () => ({
              stdout,
              stderr: "",
              status: run.status,
              timedOut: run.timedOut,
            }),
            readLocalSuites: () => suites,
            readHeadSha: async () => "0".repeat(40),
            capsule,
            ...(withEvidence ? { readExecutionEvidence: async () => obligations } : {}),
          },
        },
      },
    };
  };

  test("executed tests with fresh PASS evidence pass and cite the reference", async () => {
    const { runtime, requests } = harness("2 pass\n0 fail\n\nRan 2 tests across 1 file.\n", [
      freshPass(),
    ]);
    const result = await runVerify(runtime, ["gates", "GH-438", "--quality-gates"]);
    expect(result.exitCode).toBe(0);
    expect(JSON.stringify(result.envelope).toLowerCase()).toContain("evidence");
    expect(requests).toHaveLength(1);
    expect(requests[0]?.kind).toBe("gate.outcome");
    expect(JSON.stringify(requests[0]?.payload)).toContain("ev-0123456789abcdef");
  });

  test("zero executed tests refuse green and append a non-green gate.outcome", async () => {
    const { runtime, requests } = harness("0 pass\n0 fail\n\nRan 0 tests across 1 file.\n", [
      freshPass(),
    ]);
    const result = await runVerify(runtime, ["gates", "GH-438", "--quality-gates"]);
    expect(result.exitCode).toBe(1);
    expect(JSON.stringify(result.envelope).toLowerCase()).toMatch(/zero|executed/u);
    expect(JSON.stringify(result.envelope).toLowerCase()).toContain("evidence");
    expect(requests).toHaveLength(1);
    expect(JSON.stringify(requests[0]?.payload).toLowerCase()).toMatch(/fail|zero|evidence/u);
  });

  test("a missing evidence body refuses green citing the proof id", async () => {
    const { runtime } = harness("2 pass\n0 fail\n\nRan 2 tests across 1 file.\n", [
      { ...freshPass(), evidenceAvailable: false, evidenceReason: "the evidence body is missing" },
    ]);
    const result = await runVerify(runtime, ["gates", "GH-438", "--quality-gates"]);
    expect(result.exitCode).toBe(1);
    const text = JSON.stringify(result.envelope).toLowerCase();
    expect(text).toContain("proof-01");
    expect(text).toMatch(/missing|absent|body/u);
  });

  test("many declared suites and required proofs keep the gate.outcome payload under the capsule cap and green", async () => {
    const suites = [
      "unit",
      "boundaries",
      "structure",
      "behaviour",
      "checks",
      "golden",
      "conformance",
      "gate",
    ];
    const obligations = Array.from(
      { length: 20 },
      (_, index): VerifyGatesQualityObligationEvidence => {
        const ordinal = index + 1;
        return {
          ...freshPass(),
          proofId: `PROOF-${String(ordinal).padStart(2, "0")}`,
          criterion: `AC-${String((index % 13) + 1).padStart(2, "0")}`,
          evidence: ordinal.toString(16).padStart(64, "0"),
        };
      },
    );
    const { runtime, requests } = harness(
      "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n",
      obligations,
      suites,
    );
    const result = await runVerify(runtime, ["gates", "GH-438", "--quality-gates"]);
    expect(result.exitCode).toBe(0);
    expect(requests).toHaveLength(1);
    const payload = requests[0]?.payload;
    if (payload === undefined)
      throw new Error("the quality gates appended no gate.outcome payload");
    const serialized = JSON.stringify(payload);
    expect(new TextEncoder().encode(serialized).length).toBeLessThanOrEqual(
      CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
    );
    expect(serialized).not.toContain("capsule.payload-cap");
    const disclosure = (result.envelope?.data as Record<string, unknown> | undefined)?.capsule as
      | { readonly appended?: boolean; readonly code?: string }
      | undefined;
    expect(disclosure?.appended).toBe(true);
    expect(disclosure?.code).toBeUndefined();
    expect(String(payload.gateSet)).toStartWith(`${QUALITY_GATES_GATE_SET}:`);
    const gates = payload.gates as readonly Record<string, unknown>[];
    expect(gates).toHaveLength(suites.length);
    expect(gates.map((gate) => gate.gateId)).toEqual(suites);
    for (const gate of gates) expect(gate.verdict).toBe("pass");
    for (const obligation of obligations) {
      expect(obligation.evidence).toBeDefined();
      if (obligation.evidence !== undefined) expect(serialized).toContain(obligation.evidence);
    }
    // The repeated detailed reason per suite would have exceeded the cap.
    const detailedReason = gates[0]?.reason;
    if (typeof detailedReason !== "string") throw new Error("the first gate carries no reason");
    const repeatedPayload = {
      gateSet: payload.gateSet,
      headSha: payload.headSha,
      gates: gates.map((gate) => ({
        gateId: gate.gateId,
        verdict: gate.verdict,
        reason: detailedReason,
      })),
    };
    expect(new TextEncoder().encode(JSON.stringify(repeatedPayload)).length).toBeGreaterThan(
      CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
    );
    const outcome = recordedGateOutcomeOf(payload);
    expect(outcome).toBeDefined();
    if (outcome !== undefined) expect(isGreenGateOutcome(outcome)).toBe(true);
  });

  test("GH-596 the recorder keeps aggregate-check-timed-out and aggregate-check-failed reasons and gate.outcome keys unchanged", async () => {
    const timedOut = harness("", [], ["acceptance"], { status: 1, timedOut: true }, false);
    const timedResult = await runVerify(timedOut.runtime, ["gates", "GH-438", "--quality-gates"]);
    expect(timedResult.exitCode).toBe(1);
    expect(timedOut.requests).toHaveLength(1);
    const timedPayload = timedOut.requests[0]?.payload as Record<string, unknown> | undefined;
    expect(Object.keys(timedPayload ?? {}).sort()).toEqual([
      "elapsedMs",
      "gateSet",
      "gates",
      "headSha",
      "steps",
      "waitSeconds",
    ]);
    const timedGates = timedPayload?.["gates"] as readonly Record<string, unknown>[];
    expect(timedGates[0]?.["reason"]).toBe("aggregate-check-timed-out");
    expect(Object.keys(timedGates[0] ?? {}).sort()).toEqual(["gateId", "reason", "verdict"]);

    const failedRun = harness("", [], ["acceptance"], { status: 1, timedOut: false }, false);
    const failedResult = await runVerify(failedRun.runtime, ["gates", "GH-438", "--quality-gates"]);
    expect(failedResult.exitCode).toBe(1);
    const failedPayload = failedRun.requests[0]?.payload as Record<string, unknown> | undefined;
    const failedGates = failedPayload?.["gates"] as readonly Record<string, unknown>[];
    expect(failedGates[0]?.["reason"]).toBe("aggregate-check-failed");

    // verify-gates.ts is unchanged and shares no classifier or selector predicate.
    const source = readFileSync(
      join(process.cwd(), "packages/cli/src/commands/verify-gates.ts"),
      "utf8",
    );
    expect(source).not.toContain("classifyGateStopOutcome");
    expect(source).not.toContain("selectGateStop");
    expect(source).toContain("aggregate-check-timed-out");
    expect(source).toContain("aggregate-check-failed");
  });
});

/* ------------------------------------------------------------------------- */
/* GH-596 — gate-outcome classification and gateStop selection (TC-02,       */
/* TC-21). The new cases are red until PH-02 implements the helpers.          */
/* ------------------------------------------------------------------------- */

const GH596_HEAD = "a".repeat(40);
const GH596_OTHER_HEAD = "b".repeat(40);
const GH596_REFERENCE_INSTANT = "2026-11-08T10:00:00.000Z";

type GateStopFixture = {
  readonly outcome: RecordedGateOutcome;
  readonly recordedAt: string;
  readonly workflowState: "gates";
};

const dispatchResumeExports = dispatchResumeModule as unknown as Readonly<Record<string, unknown>>;

const classifyGateStopOutcome = (
  outcome: RecordedGateOutcome | undefined,
): "environmental" | "non-environmental" | undefined => {
  const fn = dispatchResumeExports["classifyGateStopOutcome"];
  if (typeof fn !== "function") {
    throw new Error("classifyGateStopOutcome is not exported by domain/dispatch-resume");
  }
  return (
    fn as (
      value: RecordedGateOutcome | undefined,
    ) => "environmental" | "non-environmental" | undefined
  )(outcome);
};

const selectGateStop = (input: {
  readonly events: readonly CapsuleEvent[];
  readonly headSha: string;
  readonly referenceInstant?: string;
}): GateStopFixture | undefined => {
  const fn = dispatchResumeExports["selectGateStop"];
  if (typeof fn !== "function") {
    throw new Error("selectGateStop is not exported by domain/dispatch-resume");
  }
  return (fn as (value: typeof input) => GateStopFixture | undefined)(input);
};

const gateOutcomeRecord = (reason: string, verdict = "fail"): RecordedGateOutcome => ({
  gateSet: `${QUALITY_GATES_GATE_SET}:acceptance`,
  headSha: GH596_HEAD,
  gates: [{ gateId: "acceptance", verdict, reason }],
});

let gateEventSequence = 0;

const gateOutcomeEvent = (input: {
  readonly occurredAt: string;
  readonly gateSet?: string;
  readonly headSha?: string;
  readonly gates?: readonly {
    readonly gateId: string;
    readonly verdict: string;
    readonly reason: string;
  }[];
}): CapsuleEvent => {
  gateEventSequence += 1;
  return {
    schemaId: "delivery.capsule.event.v4",
    sequence: gateEventSequence,
    eventKey: `gate-event-${gateEventSequence}`,
    workItemRef: "GH-596",
    runId: "run-gh596",
    kind: "gate.outcome",
    writer: "verify",
    occurredAt: input.occurredAt,
    payload: {
      gateSet: input.gateSet ?? QUALITY_GATES_GATE_SET,
      headSha: input.headSha ?? GH596_HEAD,
      gates: input.gates ?? [
        { gateId: "acceptance", verdict: "fail", reason: "aggregate-check-timed-out" },
      ],
    },
  };
};

describe("GH-596 TC-02 RecordedGateOutcome classification", () => {
  test("aggregate-check-timed-out prefix and word-bounded timeout/timed-out/load tokens classify environmental", () => {
    for (const reason of [
      "aggregate-check-timed-out",
      "aggregate-check-timed-out: 3600000 ms",
      "gate timeout while running acceptance",
      "the battery TIMED-OUT under load",
      "host LOAD average too high",
      "reason=timeout",
    ]) {
      expect(classifyGateStopOutcome(gateOutcomeRecord(reason)), reason).toBe("environmental");
    }
  });

  test("aggregate-check-failed and payload/download substrings classify non-environmental", () => {
    for (const reason of [
      "aggregate-check-failed",
      "the payload exceeded the cap",
      "download of the archive failed",
      "upload failed",
      "overload",
    ]) {
      expect(classifyGateStopOutcome(gateOutcomeRecord(reason)), reason).toBe("non-environmental");
    }
  });

  test("a passing or absent outcome yields no gateStop", () => {
    expect(
      classifyGateStopOutcome(gateOutcomeRecord("aggregate-check-timed-out", "pass")),
    ).toBeUndefined();
    expect(classifyGateStopOutcome(undefined)).toBeUndefined();
  });
});

describe("GH-596 TC-21 gateStop selection over recorded gate.outcome events", () => {
  test("selects the latest quality-gates outcome at lane head after the reference instant", () => {
    const selectedGates = [
      { gateId: "acceptance", verdict: "fail", reason: "aggregate-check-failed" },
    ] as const;
    const events = [
      gateOutcomeEvent({
        occurredAt: "2026-11-08T10:00:01.000Z",
        gates: [{ gateId: "acceptance", verdict: "fail", reason: "aggregate-check-timed-out" }],
      }),
      gateOutcomeEvent({
        occurredAt: "2026-11-08T10:00:02.000Z",
        gateSet: "change.lint.v1",
        gates: [{ gateId: "lint", verdict: "pass", reason: "clean" }],
      }),
      gateOutcomeEvent({
        occurredAt: "2026-11-08T10:00:03.000Z",
        gateSet: "change.preflight.v1",
        gates: [{ gateId: "preflight", verdict: "pass", reason: "ok" }],
      }),
      gateOutcomeEvent({
        occurredAt: "2026-11-08T10:00:04.000Z",
        gateSet: `${QUALITY_GATES_GATE_SET}:acceptance`,
        gates: selectedGates,
      }),
      gateOutcomeEvent({
        occurredAt: "2026-11-08T10:00:05.000Z",
        gateSet: "delivery.merge.gates.v1",
        gates: [{ gateId: "merge", verdict: "pass", reason: "green" }],
      }),
      gateOutcomeEvent({
        occurredAt: "2026-11-08T10:00:06.000Z",
        headSha: GH596_OTHER_HEAD,
        gates: [{ gateId: "acceptance", verdict: "fail", reason: "aggregate-check-timed-out" }],
      }),
      gateOutcomeEvent({
        occurredAt: GH596_REFERENCE_INSTANT,
        gates: [{ gateId: "acceptance", verdict: "fail", reason: "aggregate-check-timed-out" }],
      }),
      gateOutcomeEvent({
        occurredAt: "2026-11-08T09:59:59.000Z",
        gates: [{ gateId: "acceptance", verdict: "fail", reason: "aggregate-check-timed-out" }],
      }),
    ];
    const selected = selectGateStop({
      events,
      headSha: GH596_HEAD,
      referenceInstant: GH596_REFERENCE_INSTANT,
    });
    expect(selected?.recordedAt).toBe("2026-11-08T10:00:04.000Z");
    expect(selected?.workflowState).toBe("gates");
    expect(selected?.outcome).toEqual(
      recordedGateOutcomeOf({
        gateSet: `${QUALITY_GATES_GATE_SET}:acceptance`,
        headSha: GH596_HEAD,
        gates: selectedGates,
      }),
    );
  });

  test("accepts the exact quality-gates gate set and selects the latest qualifying outcome", () => {
    const exact = gateOutcomeEvent({
      occurredAt: "2026-11-08T10:00:01.000Z",
      gateSet: QUALITY_GATES_GATE_SET,
      gates: [{ gateId: "acceptance", verdict: "fail", reason: "aggregate-check-failed" }],
    });
    const later = gateOutcomeEvent({
      occurredAt: "2026-11-08T10:00:02.000Z",
      gateSet: `${QUALITY_GATES_GATE_SET}:unit`,
      gates: [{ gateId: "unit", verdict: "fail", reason: "aggregate-check-timed-out" }],
    });
    const selected = selectGateStop({
      events: [exact, later],
      headSha: GH596_HEAD,
      referenceInstant: GH596_REFERENCE_INSTANT,
    });
    expect(selected?.outcome.gateSet).toBe(`${QUALITY_GATES_GATE_SET}:unit`);
    expect(selected?.recordedAt).toBe("2026-11-08T10:00:02.000Z");
  });

  test("a pass or an absent selected outcome yields no gateStop", () => {
    const earlierFail = gateOutcomeEvent({
      occurredAt: "2026-11-08T10:00:01.000Z",
      gates: [{ gateId: "acceptance", verdict: "fail", reason: "aggregate-check-timed-out" }],
    });
    const laterPass = gateOutcomeEvent({
      occurredAt: "2026-11-08T10:00:02.000Z",
      gates: [{ gateId: "acceptance", verdict: "pass", reason: "aggregate-check-passed" }],
    });
    expect(
      selectGateStop({
        events: [earlierFail, laterPass],
        headSha: GH596_HEAD,
        referenceInstant: GH596_REFERENCE_INSTANT,
      }),
    ).toBeUndefined();
    expect(
      selectGateStop({
        events: [],
        headSha: GH596_HEAD,
        referenceInstant: GH596_REFERENCE_INSTANT,
      }),
    ).toBeUndefined();
    const lintOnly = gateOutcomeEvent({
      occurredAt: "2026-11-08T10:00:01.000Z",
      gateSet: "change.lint.v1",
      gates: [{ gateId: "lint", verdict: "fail", reason: "aggregate-check-timed-out" }],
    });
    expect(
      selectGateStop({
        events: [lintOnly],
        headSha: GH596_HEAD,
        referenceInstant: GH596_REFERENCE_INSTANT,
      }),
    ).toBeUndefined();
  });

  test("no reference instant selects no outcome", () => {
    const failed = gateOutcomeEvent({ occurredAt: "2026-11-08T10:00:01.000Z" });
    expect(
      selectGateStop({ events: [failed], headSha: GH596_HEAD, referenceInstant: undefined }),
    ).toBeUndefined();
    expect(selectGateStop({ events: [failed], headSha: GH596_HEAD })).toBeUndefined();
  });
});

/* ------------------------------------------------------------------------- */
/* GH-582 — lifecycle gate battery limit (TC-01, TC-02, TC-04, TC-07).       */
/* The tests drive the real verify command over the real file slot adapter    */
/* in a temporary host root with deferred aggregates, injected clock, sleep,  */
/* process liveness and a recording wait-line sink. On the base the new      */
/* adapter module and runtime seams are absent, so the suite classifies      */
/* ERROR with redKind unresolved-import or missing-symbol.                   */
/* ------------------------------------------------------------------------- */

const GH582_BASE_TIME_MS = 5_000_000;
const GH582_POLL_FLOOR_MS = 5000;
const GH582_WAIT_LINE_BOUND_MS = 1000;

type Gh582SlotLease = {
  readonly slot: string;
  readonly path: string;
  readonly changeRef: string;
};

type Gh582SlotAcquisition =
  | ({ readonly ok: true } & Gh582SlotLease)
  | { readonly ok: false; readonly reason: "full"; readonly heldBy: readonly string[] }
  | { readonly ok: false; readonly reason: "unavailable"; readonly detail: string };

type Gh582SlotPort = {
  readonly acquire: (input: {
    readonly changeRef: string;
    readonly limit: number;
  }) => Gh582SlotAcquisition;
  readonly release: (lease: Gh582SlotLease) => void;
};

const gh582IsRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const gh582TempHostRoot = (): string =>
  mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh-582-lifecycle-"));

const gh582SlotDirectory = (hostRoot: string): string => join(hostRoot, "gate-battery-slots");

const gh582SlotPath = (hostRoot: string, ordinal: number): string =>
  join(hostRoot, "gate-battery-slots", `slot-${String(ordinal).padStart(2, "0")}`);

const gh582SlotFiles = (hostRoot: string): readonly string[] => {
  const directory = gh582SlotDirectory(hostRoot);
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => name.startsWith("slot-"))
    .sort();
};

const gh582ReadHolder = (path: string): Record<string, unknown> => {
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!gh582IsRecord(value)) throw new Error(`holder file ${path} is not an object`);
  return value;
};

const gh582SeedHolder = (
  hostRoot: string,
  ordinal: number,
  holder: { readonly changeRef: string; readonly pid: number; readonly acquiredAt: string },
): string => {
  mkdirSync(gh582SlotDirectory(hostRoot), { recursive: true });
  const file = gh582SlotPath(hostRoot, ordinal);
  writeFileSync(file, JSON.stringify(holder), { mode: 0o600 });
  return file;
};

const gh582Flush = async (turns = 60): Promise<void> => {
  for (let turn = 0; turn < turns; turn += 1) {
    await Promise.resolve();
  }
};

type Gh582FakeClock = {
  readonly nowMs: () => number;
  readonly sleep: (ms: number) => Promise<void>;
  readonly wake: (extraAdvanceMs?: number) => number;
  readonly pendingSleeps: () => number;
  readonly sleeps: readonly number[];
};

const gh582Clock = (startMs = GH582_BASE_TIME_MS): Gh582FakeClock => {
  let now = startMs;
  const sleeps: number[] = [];
  const pending: Array<() => void> = [];
  return {
    nowMs: () => now,
    sleep: (ms: number) => {
      sleeps.push(ms);
      now += ms;
      return new Promise<void>((resolve) => {
        pending.push(resolve);
      });
    },
    wake: (extraAdvanceMs = 0) => {
      now += extraAdvanceMs;
      const ready = pending.splice(0, pending.length);
      for (const resolve of ready) resolve();
      return ready.length;
    },
    pendingSleeps: () => pending.length,
    sleeps,
  };
};

type Gh582Deferred<T> = {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (reason?: unknown) => void;
};

const gh582Deferred = <T>(): Gh582Deferred<T> => {
  let resolveFn: ((value: T) => void) | undefined;
  let rejectFn: ((reason?: unknown) => void) | undefined;
  const promise = new Promise<T>((resolve, reject) => {
    resolveFn = resolve;
    rejectFn = reject;
  });
  return {
    promise,
    resolve: (value: T) => {
      if (resolveFn !== undefined) resolveFn(value);
    },
    reject: (reason?: unknown) => {
      if (rejectFn !== undefined) rejectFn(reason);
    },
  };
};

const gh582PassingRun = (): VerifyGatesAggregateRun => ({
  stdout: "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n",
  stderr: "",
  status: 0,
  timedOut: false,
});

type Gh582WaitLine = { readonly line: string; readonly atMs: number; readonly ref: string };

type Gh582Handle = {
  readonly ref: string;
  readonly result: Promise<Run>;
  readonly requests: readonly CapsuleProducerRequest[];
  readonly aggregateCalls: () => number;
  readonly releaseCalls: () => number;
  readonly resolveAggregate: (run?: VerifyGatesAggregateRun) => void;
  readonly rejectAggregate: (error?: unknown) => void;
};

const gh582Start = (input: {
  readonly ref: string;
  readonly hostRoot: string;
  readonly pid: number;
  readonly limit: number;
  readonly clock: Gh582FakeClock;
  readonly waitLines: Gh582WaitLine[];
  readonly isAlive?: (pid: number) => boolean;
  readonly aggregate?: () => Promise<VerifyGatesAggregateRun>;
  readonly onAggregateStart?: () => void;
  readonly onAggregateSettled?: () => void;
}): Gh582Handle => {
  const requests: CapsuleProducerRequest[] = [];
  const capsule: CapsuleProducerPort = {
    append: (request) => {
      requests.push(request);
      return {
        ok: true,
        appended: true,
        sequence: requests.length,
        eventKey: request.eventKey,
      };
    },
  };
  const store = createGateBatterySlotStore({
    hostRoot: input.hostRoot,
    pid: input.pid,
    isAlive: input.isAlive ?? (() => true),
  });
  let releaseCalls = 0;
  const gateBatterySlots: Gh582SlotPort = {
    acquire: (request) => store.acquire(request),
    release: (lease) => {
      releaseCalls += 1;
      store.release(lease);
    },
  };
  const pending = gh582Deferred<VerifyGatesAggregateRun>();
  let aggregateCalls = 0;
  const runAggregate = () => {
    aggregateCalls += 1;
    input.onAggregateStart?.();
    const promise = input.aggregate === undefined ? pending.promise : input.aggregate();
    return promise.then(
      (value) => {
        input.onAggregateSettled?.();
        return value;
      },
      (error: unknown) => {
        input.onAggregateSettled?.();
        throw error;
      },
    );
  };
  const base = combinedRuntime();
  const gates = base.gates;
  if (gates === undefined) throw new Error("combined runtime is missing the gates member");
  const runtime = {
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
        runAggregate,
        readLocalSuites: () => ["tests"],
        readHeadSha: async () => "a".repeat(40),
        capsule,
        maxConcurrentGateBatteries: input.limit,
        gateBatterySlots,
        writeWaitLine: (line: string) => {
          input.waitLines.push({ line, atMs: input.clock.nowMs(), ref: input.ref });
        },
        nowMs: input.clock.nowMs,
        sleep: input.clock.sleep,
      },
    },
  };
  const result = runVerify(runtime, ["gates", input.ref, "--quality-gates"]);
  return {
    ref: input.ref,
    result,
    requests,
    aggregateCalls: () => aggregateCalls,
    releaseCalls: () => releaseCalls,
    resolveAggregate: (run = gh582PassingRun()) => pending.resolve(run),
    rejectAggregate: (error: unknown = new Error("the aggregate rejected")) =>
      pending.reject(error),
  };
};

const gh582ErrorOf = (result: Run): Record<string, unknown> => {
  const error = result.envelope?.error;
  if (gh582IsRecord(error)) return error;
  throw new Error("the verify envelope carries no error object");
};

const gh582PayloadOf = (request: CapsuleProducerRequest | undefined): Record<string, unknown> => {
  if (request === undefined) throw new Error("no capsule request was appended");
  if (!gh582IsRecord(request.payload)) throw new Error("the capsule payload is not an object");
  return request.payload;
};

const gh582WithHostRoot = async (body: (hostRoot: string) => Promise<void>): Promise<void> => {
  const hostRoot = gh582TempHostRoot();
  try {
    await body(hostRoot);
  } finally {
    rmSync(hostRoot, { recursive: true, force: true });
  }
};

describe("GH-582 TC-01 two held lifecycle batteries and two simultaneous waiters", () => {
  test("waiters announce limit 2 and holders GH-A, GH-B within 1 s and exactly one claims the freed slot", async () => {
    await gh582WithHostRoot(async (hostRoot) => {
      const waits: Gh582WaitLine[] = [];
      const active = { current: 0, max: 0 };
      const onStart = () => {
        active.current += 1;
        active.max = Math.max(active.max, active.current);
      };
      const onSettled = () => {
        active.current -= 1;
      };
      const holderA = gh582Start({
        ref: "GH-A",
        hostRoot,
        pid: 1001,
        limit: 2,
        clock: gh582Clock(),
        waitLines: waits,
        onAggregateStart: onStart,
        onAggregateSettled: onSettled,
      });
      await gh582Flush();
      expect(holderA.aggregateCalls()).toBe(1);
      expect(gh582ReadHolder(gh582SlotPath(hostRoot, 1))).toMatchObject({
        changeRef: "GH-A",
        pid: 1001,
      });

      const holderB = gh582Start({
        ref: "GH-B",
        hostRoot,
        pid: 1002,
        limit: 2,
        clock: gh582Clock(),
        waitLines: waits,
        onAggregateStart: onStart,
        onAggregateSettled: onSettled,
      });
      await gh582Flush();
      expect(holderB.aggregateCalls()).toBe(1);
      expect(gh582ReadHolder(gh582SlotPath(hostRoot, 2))).toMatchObject({
        changeRef: "GH-B",
        pid: 1002,
      });
      expect(active.current).toBe(2);

      const clockC = gh582Clock();
      const clockG = gh582Clock();
      const waiterC = gh582Start({
        ref: "GH-C",
        hostRoot,
        pid: 2003,
        limit: 2,
        clock: clockC,
        waitLines: waits,
      });
      const waiterG = gh582Start({
        ref: "GH-G",
        hostRoot,
        pid: 2007,
        limit: 2,
        clock: clockG,
        waitLines: waits,
      });
      await gh582Flush();

      expect(waiterC.aggregateCalls()).toBe(0);
      expect(waiterG.aggregateCalls()).toBe(0);
      expect(active.max).toBeLessThanOrEqual(2);
      expect(waits).toHaveLength(2);
      const expectedLine = "waiting for a gate battery slot (limit 2; held by GH-A, GH-B)";
      for (const record of waits) {
        expect(record.line).toBe(expectedLine);
        expect(record.atMs - GH582_BASE_TIME_MS).toBeGreaterThanOrEqual(0);
        expect(record.atMs - GH582_BASE_TIME_MS).toBeLessThanOrEqual(GH582_WAIT_LINE_BOUND_MS);
      }
      for (const clock of [clockC, clockG]) {
        expect(clock.sleeps.length).toBeGreaterThanOrEqual(1);
        for (const ms of clock.sleeps) expect(ms).toBeGreaterThanOrEqual(GH582_POLL_FLOOR_MS);
      }
      expect(gh582SlotFiles(hostRoot)).toEqual(["slot-01", "slot-02"]);

      holderA.resolveAggregate(gh582PassingRun());
      expect((await holderA.result).exitCode).toBe(0);
      expect(gh582SlotFiles(hostRoot)).toEqual(["slot-02"]);
      expect(active.current).toBe(1);

      clockC.wake();
      clockG.wake();
      await gh582Flush();
      expect(active.max).toBeLessThanOrEqual(2);
      const started = [waiterC, waiterG].filter((handle) => handle.aggregateCalls() === 1);
      expect(started).toHaveLength(1);
      const winner = started[0];
      if (winner === undefined) throw new Error("no waiter claimed the freed slot");
      const other = winner.ref === waiterC.ref ? waiterG : waiterC;
      const otherClock = other === waiterC ? clockC : clockG;
      expect(other.aggregateCalls()).toBe(0);
      expect(gh582ReadHolder(gh582SlotPath(hostRoot, 1))).toMatchObject({ changeRef: winner.ref });
      expect(gh582ReadHolder(gh582SlotPath(hostRoot, 2))).toMatchObject({ changeRef: "GH-B" });
      expect(waits).toHaveLength(2);
      expect(otherClock.sleeps.length).toBeGreaterThanOrEqual(2);

      winner.resolveAggregate(gh582PassingRun());
      expect((await winner.result).exitCode).toBe(0);
      expect(gh582SlotFiles(hostRoot)).toEqual(["slot-02"]);

      otherClock.wake();
      await gh582Flush();
      expect(other.aggregateCalls()).toBe(1);
      other.resolveAggregate(gh582PassingRun());
      expect((await other.result).exitCode).toBe(0);
      expect(active.current).toBe(1);

      holderB.resolveAggregate(gh582PassingRun());
      expect((await holderB.result).exitCode).toBe(0);
      expect(gh582SlotFiles(hostRoot)).toEqual([]);
      expect(active.max).toBeLessThanOrEqual(2);
      expect(waits).toHaveLength(2);
    });
  });
});

describe("GH-582 TC-02 immediate starts on free slots", () => {
  test("two concurrent calls start at once and a later post-release call starts at once with waitSeconds 0", async () => {
    await gh582WithHostRoot(async (hostRoot) => {
      const waits: Gh582WaitLine[] = [];
      const active = { current: 0, max: 0 };
      const onStart = () => {
        active.current += 1;
        active.max = Math.max(active.max, active.current);
      };
      const onSettled = () => {
        active.current -= 1;
      };
      const clockD = gh582Clock();
      const clockE = gh582Clock();
      const first = gh582Start({
        ref: "GH-D",
        hostRoot,
        pid: 3004,
        limit: 2,
        clock: clockD,
        waitLines: waits,
        onAggregateStart: onStart,
        onAggregateSettled: onSettled,
      });
      const second = gh582Start({
        ref: "GH-E",
        hostRoot,
        pid: 3005,
        limit: 2,
        clock: clockE,
        waitLines: waits,
        onAggregateStart: onStart,
        onAggregateSettled: onSettled,
      });
      await gh582Flush();
      expect(first.aggregateCalls()).toBe(1);
      expect(second.aggregateCalls()).toBe(1);
      expect(active.max).toBe(2);
      expect(waits).toEqual([]);
      expect(clockD.sleeps).toHaveLength(0);
      expect(clockE.sleeps).toHaveLength(0);

      first.resolveAggregate(gh582PassingRun());
      second.resolveAggregate(gh582PassingRun());
      expect((await first.result).exitCode).toBe(0);
      expect((await second.result).exitCode).toBe(0);
      expect(gh582SlotFiles(hostRoot)).toEqual([]);

      const clockF = gh582Clock();
      const later = gh582Start({
        ref: "GH-F",
        hostRoot,
        pid: 3006,
        limit: 2,
        clock: clockF,
        waitLines: waits,
      });
      await gh582Flush();
      expect(later.aggregateCalls()).toBe(1);
      expect(clockF.sleeps).toHaveLength(0);
      expect(waits).toEqual([]);
      later.resolveAggregate(gh582PassingRun());
      expect((await later.result).exitCode).toBe(0);
      expect(later.requests).toHaveLength(1);
      expect(gh582PayloadOf(later.requests[0]).waitSeconds).toBe(0);
      expect(payloadFieldViolations("gate.outcome", gh582PayloadOf(later.requests[0]))).toEqual([]);
    });
  });
});

describe("GH-582 TC-04 poll floor and waitSeconds on gate.outcome", () => {
  const waitForOneSlot = async (
    extraAdvanceMs: number,
  ): Promise<{ readonly handle: Gh582Handle; readonly sleeps: readonly number[] }> => {
    let captured: { readonly handle: Gh582Handle; readonly sleeps: readonly number[] } | undefined;
    await gh582WithHostRoot(async (hostRoot) => {
      const waits: Gh582WaitLine[] = [];
      const holderClock = gh582Clock();
      const waiterClock = gh582Clock();
      const holder = gh582Start({
        ref: "GH-HOLD",
        hostRoot,
        pid: 4010,
        limit: 1,
        clock: holderClock,
        waitLines: waits,
      });
      await gh582Flush();
      const waiter = gh582Start({
        ref: "GH-WAIT",
        hostRoot,
        pid: 4011,
        limit: 1,
        clock: waiterClock,
        waitLines: waits,
      });
      await gh582Flush();
      expect(waiter.aggregateCalls()).toBe(0);
      expect(waits).toHaveLength(1);
      expect(waits[0]?.line).toBe("waiting for a gate battery slot (limit 1; held by GH-HOLD)");
      for (const ms of waiterClock.sleeps) expect(ms).toBeGreaterThanOrEqual(GH582_POLL_FLOOR_MS);
      holder.resolveAggregate(gh582PassingRun());
      expect((await holder.result).exitCode).toBe(0);
      waiterClock.wake(extraAdvanceMs);
      await gh582Flush();
      expect(waiter.aggregateCalls()).toBe(1);
      waiter.resolveAggregate(gh582PassingRun());
      expect((await waiter.result).exitCode).toBe(0);
      captured = { handle: waiter, sleeps: [...waiterClock.sleeps] };
    });
    if (captured === undefined) throw new Error("the waiting recorder did not complete");
    return captured;
  };

  test("a 5000 ms wait records integer waitSeconds 5 and a 5500 ms wait records 6", async () => {
    const five = await waitForOneSlot(0);
    expect(five.handle.requests).toHaveLength(1);
    const fivePayload = gh582PayloadOf(five.handle.requests[0]);
    expect(fivePayload.waitSeconds).toBe(5);
    expect(Number.isInteger(fivePayload.waitSeconds)).toBe(true);
    expect(five.sleeps.every((ms) => ms >= GH582_POLL_FLOOR_MS)).toBe(true);
    expect(payloadFieldViolations("gate.outcome", fivePayload)).toEqual([]);

    const six = await waitForOneSlot(500);
    expect(six.handle.requests).toHaveLength(1);
    const sixPayload = gh582PayloadOf(six.handle.requests[0]);
    expect(sixPayload.waitSeconds).toBe(6);
    expect(Number.isInteger(sixPayload.waitSeconds)).toBe(true);
    expect(six.sleeps.every((ms) => ms >= GH582_POLL_FLOOR_MS)).toBe(true);
    expect(payloadFieldViolations("gate.outcome", sixPayload)).toEqual([]);
  });

  test("an immediate call records waitSeconds 0 and the optional key list accepts waitSeconds sixth", async () => {
    await gh582WithHostRoot(async (hostRoot) => {
      const waits: Gh582WaitLine[] = [];
      const clock = gh582Clock();
      const immediate = gh582Start({
        ref: "GH-IMM",
        hostRoot,
        pid: 4012,
        limit: 2,
        clock,
        waitLines: waits,
      });
      await gh582Flush();
      immediate.resolveAggregate(gh582PassingRun());
      expect((await immediate.result).exitCode).toBe(0);
      expect(clock.sleeps).toHaveLength(0);
      expect(waits).toEqual([]);
      expect(immediate.requests).toHaveLength(1);
      const payload = gh582PayloadOf(immediate.requests[0]);
      expect(payload.waitSeconds).toBe(0);
      expect(payloadFieldViolations("gate.outcome", payload)).toEqual([]);
    });

    const optional = [...CAPSULE_PAYLOAD_FIELDS["gate.outcome"].optional];
    expect(optional).toEqual([
      "tier",
      "productTreeHash",
      "baseTreeHash",
      "toolchainHash",
      "reusedFromSha",
      "elapsedMs",
      "steps",
      "waitSeconds",
    ]);
    expect(optional.indexOf("waitSeconds")).toBe(7);
    expect(
      payloadFieldViolations("gate.outcome", {
        gateSet: "delivery.quality-gates.v1:tests",
        headSha: "a".repeat(40),
        gates: [],
      }),
    ).toEqual([]);
  });
});

describe("GH-582 TC-07 reaping, live-holder safety, fail-closed refusal and finally release", () => {
  test("a stale dead-pid holder is reaped before the next holder is admitted", async () => {
    await gh582WithHostRoot(async (hostRoot) => {
      gh582SeedHolder(hostRoot, 1, {
        changeRef: "GH-STALE",
        pid: 4242,
        acquiredAt: "2026-12-20T00:00:00.000Z",
      });
      const handle = gh582Start({
        ref: "GH-NEW",
        hostRoot,
        pid: 5001,
        limit: 2,
        clock: gh582Clock(),
        waitLines: [],
        isAlive: (pid) => pid !== 4242,
      });
      await gh582Flush();
      expect(handle.aggregateCalls()).toBe(1);
      const admitted = gh582ReadHolder(gh582SlotPath(hostRoot, 1));
      expect(admitted).toMatchObject({
        changeRef: "GH-NEW",
        pid: 5001,
      });
      expect(typeof admitted.acquiredAt).toBe("string");
      expect(Number.isFinite(Date.parse(String(admitted.acquiredAt)))).toBe(true);
      expect(existsSync(gh582SlotPath(hostRoot, 2))).toBe(false);
      handle.resolveAggregate(gh582PassingRun());
      expect((await handle.result).exitCode).toBe(0);
      expect(gh582SlotFiles(hostRoot)).toEqual([]);
    });
  });

  test("a live holder pid is never reaped and admission moves to the next free slot", async () => {
    await gh582WithHostRoot(async (hostRoot) => {
      gh582SeedHolder(hostRoot, 1, {
        changeRef: "GH-LIVE",
        pid: 7777,
        acquiredAt: "2026-12-20T00:00:00.000Z",
      });
      const handle = gh582Start({
        ref: "GH-NEXT",
        hostRoot,
        pid: 5002,
        limit: 2,
        clock: gh582Clock(),
        waitLines: [],
        isAlive: (pid) => pid === 7777 || pid === 5002,
      });
      await gh582Flush();
      expect(handle.aggregateCalls()).toBe(1);
      expect(gh582ReadHolder(gh582SlotPath(hostRoot, 1))).toMatchObject({
        changeRef: "GH-LIVE",
        pid: 7777,
      });
      expect(gh582ReadHolder(gh582SlotPath(hostRoot, 2))).toMatchObject({
        changeRef: "GH-NEXT",
        pid: 5002,
      });
      handle.resolveAggregate(gh582PassingRun());
      expect((await handle.result).exitCode).toBe(0);
    });
  });

  test("a slot-store read or write failure refuses verify.gates.unavailable with no runAggregate and no gate.outcome", async () => {
    await gh582WithHostRoot(async (hostRoot) => {
      writeFileSync(gh582SlotDirectory(hostRoot), "not a directory\n");
      const handle = gh582Start({
        ref: "GH-FAIL-CLOSED",
        hostRoot,
        pid: 5003,
        limit: 2,
        clock: gh582Clock(),
        waitLines: [],
      });
      await gh582Flush();
      const result = await handle.result;
      expect(result.exitCode).toBe(2);
      expect(gh582ErrorOf(result).code).toBe("verify.gates.unavailable");
      expect(handle.aggregateCalls()).toBe(0);
      expect(handle.requests).toHaveLength(0);
    });
  });

  test("aggregate reject, timeout and throw each remove the holder slot file in finally", async () => {
    for (const scenario of ["reject", "timeout"] as const) {
      await gh582WithHostRoot(async (hostRoot) => {
        const handle = gh582Start({
          ref: `GH-${scenario}`,
          hostRoot,
          pid: 5004,
          limit: 2,
          clock: gh582Clock(),
          waitLines: [],
        });
        await gh582Flush();
        expect(handle.aggregateCalls()).toBe(1);
        expect(gh582ReadHolder(gh582SlotPath(hostRoot, 1))).toMatchObject({
          changeRef: `GH-${scenario}`,
        });
        if (scenario === "reject") {
          handle.rejectAggregate(new Error("aggregate rejected"));
        } else {
          handle.resolveAggregate({ stdout: "", stderr: "", status: 0, timedOut: true });
        }
        const result = await handle.result;
        expect(result.exitCode, scenario).toBe(scenario === "reject" ? 2 : 1);
        expect(gh582ErrorOf(result).code, scenario).toBe(
          scenario === "reject" ? "verify.gates.unavailable" : "verify.gates.failed",
        );
        expect(gh582SlotFiles(hostRoot), scenario).toEqual([]);
        expect(handle.releaseCalls(), scenario).toBeGreaterThanOrEqual(1);
      });
    }

    await gh582WithHostRoot(async (hostRoot) => {
      let slotExistedDuringAggregate = false;
      const handle = gh582Start({
        ref: "GH-THROW",
        hostRoot,
        pid: 5005,
        limit: 2,
        clock: gh582Clock(),
        waitLines: [],
        aggregate: () => {
          slotExistedDuringAggregate = existsSync(gh582SlotPath(hostRoot, 1));
          throw new Error("aggregate threw");
        },
      });
      await gh582Flush();
      const result = await handle.result;
      expect(slotExistedDuringAggregate).toBe(true);
      expect(result.exitCode).toBe(2);
      expect(gh582ErrorOf(result).code).toBe("verify.gates.unavailable");
      expect(handle.releaseCalls()).toBeGreaterThanOrEqual(1);
      expect(gh582SlotFiles(hostRoot)).toEqual([]);
    });
  });
});

/* ------------------------------------------------------------------------- */
/* GH-597 — per-lane in-flight gate-battery guard (AC-02, AC-03).             */
/* ------------------------------------------------------------------------- */

const BATTERY_LANE = "GH-597";
const OTHER_LANE = "GH-596";
const HEAD_SHA = "1".repeat(40);

const deferred = (): { readonly promise: Promise<void>; readonly resolve: () => void } => {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

const tempProjectRoot = (
  label: string,
): { readonly root: string; readonly projectRoot: string; readonly dispose: () => void } => {
  const root = mkdtempSync(join(tmpdir(), `verify-gates-battery-${label}-`));
  return {
    root,
    projectRoot: join(root, "project-state"),
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

const markerPathOf = (projectRoot: string, lane: string): string =>
  join(projectRoot, VERIFY_GATES_BATTERY_DIRECTORY, `${lane}.json`);

const withGateOverrides = (
  overrides: Partial<VerifyGatesCommandRuntime>,
  base: VerifyCommandRuntime = combinedRuntime(),
): VerifyCommandRuntime => {
  const gates = base.gates;
  if (gates === undefined) throw new Error("combined runtime is missing the gates member");
  return { ...base, gates: { ...gates, ...overrides } };
};

type SpyCounts = {
  lifecycle: number;
  repository: number;
  workflow: number;
  openPr: number;
  detail: number;
  checkRuns: number;
  workItem: number;
  append: number;
  capsule: number;
  runAggregate: number;
};

const spyCounts = (): SpyCounts => ({
  lifecycle: 0,
  repository: 0,
  workflow: 0,
  openPr: 0,
  detail: 0,
  checkRuns: 0,
  workItem: 0,
  append: 0,
  capsule: 0,
  runAggregate: 0,
});

const spyRuntime = (
  guard: VerifyGatesBatteryGuard,
  counts: SpyCounts = spyCounts(),
  base: VerifyCommandRuntime = combinedRuntime(),
): VerifyCommandRuntime => {
  const gates = base.gates;
  if (gates === undefined) throw new Error("combined runtime is missing the gates member");
  const capsule: CapsuleProducerPort = {
    append: (request) => {
      counts.capsule += 1;
      return {
        ok: true,
        appended: true,
        sequence: counts.capsule,
        eventKey: request.eventKey,
      };
    },
  };
  return {
    ...base,
    gates: {
      ...gates,
      batteryGuard: guard,
      readLifecycle: (changeRef) => {
        counts.lifecycle += 1;
        return gates.readLifecycle(changeRef);
      },
      readRepository: () => {
        counts.repository += 1;
        return gates.readRepository();
      },
      readWorkflow: () => {
        counts.workflow += 1;
        return gates.readWorkflow();
      },
      readOpenPullRequests: async (limit) => {
        counts.openPr += 1;
        return gates.readOpenPullRequests(limit);
      },
      readDeliveryRequestDetail: async (pullNumber) => {
        counts.detail += 1;
        return gates.readDeliveryRequestDetail(pullNumber);
      },
      readCheckRuns: async (sha, limit) => {
        counts.checkRuns += 1;
        return gates.readCheckRuns(sha, limit);
      },
      readWorkItem: async (changeRef) => {
        counts.workItem += 1;
        return gates.readWorkItem(changeRef);
      },
      appendVerification: (record) => {
        counts.append += 1;
        return gates.appendVerification(record);
      },
      capsule,
    },
  };
};

type ErrorEnvelope = {
  readonly code?: string;
  readonly summary?: string;
  readonly remediationHint?: string;
};

const errorOf = (run: Awaited<ReturnType<typeof runVerify>>): ErrorEnvelope =>
  (run.envelope?.error as ErrorEnvelope | undefined) ?? {};

const memberWorld = (): MemberGatesWorld => ({
  members: [declaredMember(API_MEMBER)],
  reads: { [API_MEMBER.cloneKey]: greenMemberReads(API_MEMBER) },
  landings: [landingObservation(API_MEMBER, false)],
  reviews: [reviewObservation(API_MEMBER, ["pass"])],
});

const qualityRuntime = (
  guard: VerifyGatesBatteryGuard,
  counts: SpyCounts,
  options: {
    readonly runAggregate?: () => Promise<{
      stdout: string;
      stderr: string;
      status: number;
      timedOut: boolean;
    }>;
  } = {},
): VerifyCommandRuntime => {
  const base = spyRuntime(guard, counts);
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
        }),
        runAggregate: async () => {
          counts.runAggregate += 1;
          if (options.runAggregate !== undefined) return options.runAggregate();
          return { stdout: "", stderr: "", status: 0, timedOut: false };
        },
        readLocalSuites: () => ["tests"],
        readHeadSha: async () => "0".repeat(40),
        capsule: {
          append: (request) => {
            counts.capsule += 1;
            return {
              ok: true,
              appended: true,
              sequence: counts.capsule,
              eventKey: request.eventKey,
            };
          },
        },
      },
    },
  };
};

describe("GH-597 TC-01 held marker refuses every battery-starting path", () => {
  test("merge single-target is refused before any battery read, record, capsule or marker change", async () => {
    const temp = tempProjectRoot("merge-held");
    try {
      const now = Date.parse("2026-12-20T10:00:00Z");
      const guard = createVerifyGatesBatteryGuard({
        projectRoot: temp.projectRoot,
        nowMs: () => now,
      });
      const held = guard.acquire({ lane: BATTERY_LANE, mode: "merge" });
      expect(held.ok).toBe(true);
      if (!held.ok) return;
      try {
        const markerPath = markerPathOf(temp.projectRoot, BATTERY_LANE);
        const before = readFileSync(markerPath, "utf8");
        const counts = spyCounts();
        const result = await runVerify(spyRuntime(guard, counts), ["gates", BATTERY_LANE]);
        expect(result.exitCode).toBe(2);
        const error = errorOf(result);
        expect(error.code).toBe("verify.gates.unavailable");
        expect(error.summary).toContain(`lane ${BATTERY_LANE}`);
        expect(error.summary).toContain("mode=merge");
        expect(error.summary).toContain(`startedAtMs=${now}`);
        expect(error.summary).toContain("ageMs=0");
        expect(error.summary).toContain("overStale=false");
        expect(error.remediationHint).toContain("Wait");
        expect(error.remediationHint).toContain("re-run");
        expect(counts).toEqual(spyCounts());
        expect(readFileSync(markerPath, "utf8")).toBe(before);
        expect(readdirSync(join(temp.projectRoot, VERIFY_GATES_BATTERY_DIRECTORY))).toEqual([
          `${BATTERY_LANE}.json`,
        ]);
      } finally {
        held.release();
      }
      expect(existsSync(markerPathOf(temp.projectRoot, BATTERY_LANE))).toBe(false);
    } finally {
      temp.dispose();
    }
  });

  test("member-set is refused before any member or battery read", async () => {
    const temp = tempProjectRoot("member-held");
    try {
      const now = Date.parse("2026-12-20T10:00:00Z");
      const guard = createVerifyGatesBatteryGuard({
        projectRoot: temp.projectRoot,
        nowMs: () => now,
      });
      const held = guard.acquire({ lane: BATTERY_LANE, mode: "merge" });
      expect(held.ok).toBe(true);
      if (!held.ok) return;
      try {
        const world = memberWorld();
        const memberBase = memberGatesRuntime(world);
        const memberGates = memberBase.gates;
        if (memberGates === undefined)
          throw new Error("member runtime is missing the gates member");
        const members = memberGates.members;
        if (members === undefined) throw new Error("member runtime is missing the member seam");
        let readMembersCalls = 0;
        const base = withGateOverrides(
          {
            members: {
              ...members,
              readMembers: (ref) => {
                readMembersCalls += 1;
                return members.readMembers(ref);
              },
            },
          },
          memberBase,
        );
        const counts = spyCounts();
        const markerPath = markerPathOf(temp.projectRoot, BATTERY_LANE);
        const before = readFileSync(markerPath, "utf8");
        const result = await runVerify(spyRuntime(guard, counts, base), ["gates", BATTERY_LANE]);
        expect(result.exitCode).toBe(2);
        const error = errorOf(result);
        expect(error.code).toBe("verify.gates.unavailable");
        expect(error.summary).toContain(`lane ${BATTERY_LANE}`);
        expect(error.summary).toContain("mode=merge");
        expect(error.summary).toContain("overStale=false");
        expect(readMembersCalls).toBe(0);
        expect(world.readLog ?? []).toEqual([]);
        expect(counts).toEqual(spyCounts());
        expect(readFileSync(markerPath, "utf8")).toBe(before);
      } finally {
        held.release();
      }
    } finally {
      temp.dispose();
    }
  });

  test("--quality-gates is refused before aggregate spawn and capsule append", async () => {
    const temp = tempProjectRoot("quality-held");
    try {
      const now = Date.parse("2026-12-20T10:00:00Z");
      const guard = createVerifyGatesBatteryGuard({
        projectRoot: temp.projectRoot,
        nowMs: () => now,
      });
      const held = guard.acquire({ lane: BATTERY_LANE, mode: "quality-gates" });
      expect(held.ok).toBe(true);
      if (!held.ok) return;
      try {
        const markerPath = markerPathOf(temp.projectRoot, BATTERY_LANE);
        const before = readFileSync(markerPath, "utf8");
        const counts = spyCounts();
        const result = await runVerify(qualityRuntime(guard, counts), [
          "gates",
          BATTERY_LANE,
          "--quality-gates",
        ]);
        expect(result.exitCode).toBe(2);
        const error = errorOf(result);
        expect(error.code).toBe("verify.gates.unavailable");
        expect(error.summary).toContain(`lane ${BATTERY_LANE}`);
        expect(error.summary).toContain("mode=quality-gates");
        expect(error.summary).toContain(`startedAtMs=${now}`);
        expect(error.summary).toContain("ageMs=0");
        expect(error.summary).toContain("overStale=false");
        expect(error.remediationHint).toContain("Wait");
        expect(counts).toEqual(spyCounts());
        expect(readFileSync(markerPath, "utf8")).toBe(before);
        expect(readdirSync(join(temp.projectRoot, VERIFY_GATES_BATTERY_DIRECTORY))).toEqual([
          `${BATTERY_LANE}.json`,
        ]);
      } finally {
        held.release();
      }
    } finally {
      temp.dispose();
    }
  });

  test("a stale marker is reported overStale with liveness-confirmed removal hint and never stolen", async () => {
    const temp = tempProjectRoot("stale-held");
    try {
      const baseTime = Date.parse("2026-12-20T10:00:00Z");
      let now = baseTime;
      const guard = createVerifyGatesBatteryGuard({
        projectRoot: temp.projectRoot,
        nowMs: () => now,
      });
      const held = guard.acquire({ lane: BATTERY_LANE, mode: "quality-gates" });
      expect(held.ok).toBe(true);
      if (!held.ok) return;
      try {
        const markerPath = markerPathOf(temp.projectRoot, BATTERY_LANE);
        const before = readFileSync(markerPath, "utf8");
        now = baseTime + VERIFY_GATES_BATTERY_STALE_MS;
        const atBoundary = guard.acquire({ lane: BATTERY_LANE, mode: "merge" });
        expect(atBoundary).toMatchObject({
          ok: false,
          condition: "held",
          ageMs: VERIFY_GATES_BATTERY_STALE_MS,
          overStale: false,
        });
        now = baseTime + VERIFY_GATES_BATTERY_STALE_MS + 1;
        const counts = spyCounts();
        const result = await runVerify(spyRuntime(guard, counts), ["gates", BATTERY_LANE]);
        expect(result.exitCode).toBe(2);
        const error = errorOf(result);
        expect(error.code).toBe("verify.gates.unavailable");
        expect(error.summary).toContain(`lane ${BATTERY_LANE}`);
        expect(error.summary).toContain("mode=quality-gates");
        expect(error.summary).toContain(`ageMs=${VERIFY_GATES_BATTERY_STALE_MS + 1}`);
        expect(error.summary).toContain("overStale=true");
        expect(error.remediationHint).toContain(
          `Confirm no gate battery is still running for lane ${BATTERY_LANE}`,
        );
        expect(error.remediationHint).toContain(markerPath);
        expect(error.remediationHint).toContain("remove the stale marker file");
        expect(counts).toEqual(spyCounts());
        expect(existsSync(markerPath)).toBe(true);
        expect(readFileSync(markerPath, "utf8")).toBe(before);
      } finally {
        held.release();
      }
      expect(existsSync(markerPathOf(temp.projectRoot, BATTERY_LANE))).toBe(false);
    } finally {
      temp.dispose();
    }
  });
});

describe("GH-597 TC-02 cross-lane independence and terminal-path release", () => {
  test("a held GH-597 battery lets GH-596 proceed, then releases after green and the next GH-597 starts", async () => {
    const temp = tempProjectRoot("cross-lane");
    try {
      const now = Date.parse("2026-12-20T10:00:00Z");
      const guard = createVerifyGatesBatteryGuard({
        projectRoot: temp.projectRoot,
        nowMs: () => now,
      });
      const base = combinedRuntime();
      const baseGates = base.gates;
      if (baseGates === undefined) throw new Error("combined runtime is missing the gates member");
      const entered = deferred();
      const gate = deferred();
      const appendedLanes: string[] = [];
      const capsuleLanes: string[] = [];
      const firstRuntime = withGateOverrides(
        {
          batteryGuard: guard,
          nowMs: () => now,
          appendVerification: (record) => {
            appendedLanes.push(record.changeRef);
            return { ok: true };
          },
          capsule: {
            append: (request) => {
              capsuleLanes.push(request.changeRef);
              return {
                ok: true,
                appended: true,
                sequence: capsuleLanes.length,
                eventKey: request.eventKey,
              };
            },
          },
          readOpenPullRequests: async (limit) => {
            entered.resolve();
            await gate.promise;
            return baseGates.readOpenPullRequests(limit);
          },
        },
        base,
      );
      const first = runVerify(firstRuntime, ["gates", BATTERY_LANE]);
      await entered.promise;
      const heldPath = markerPathOf(temp.projectRoot, BATTERY_LANE);
      expect(existsSync(heldPath)).toBe(true);
      const heldText = readFileSync(heldPath, "utf8");

      const refused = await runVerify(spyRuntime(guard), ["gates", BATTERY_LANE]);
      expect(refused.exitCode).toBe(2);
      expect(errorOf(refused).code).toBe("verify.gates.unavailable");
      expect(readFileSync(heldPath, "utf8")).toBe(heldText);

      const otherCounts = spyCounts();
      const other = await runVerify(spyRuntime(guard, otherCounts, combinedRuntime()), [
        "gates",
        OTHER_LANE,
      ]);
      expect(other.exitCode).toBe(0);
      expect(otherCounts.append).toBe(1);
      expect(otherCounts.capsule).toBe(1);
      expect(existsSync(markerPathOf(temp.projectRoot, OTHER_LANE))).toBe(false);
      expect(readFileSync(heldPath, "utf8")).toBe(heldText);

      gate.resolve();
      const firstResult = await first;
      expect(firstResult.exitCode).toBe(0);
      expect(appendedLanes).toEqual([BATTERY_LANE]);
      expect(capsuleLanes).toEqual([BATTERY_LANE]);
      expect(existsSync(heldPath)).toBe(false);

      const nextCounts = spyCounts();
      const next = await runVerify(spyRuntime(guard, nextCounts), ["gates", BATTERY_LANE]);
      expect(next.exitCode).toBe(0);
      expect(nextCounts.append).toBe(1);
      expect(existsSync(heldPath)).toBe(false);
    } finally {
      temp.dispose();
    }
  });

  test("a red recorded outcome releases the marker and the next call starts", async () => {
    const temp = tempProjectRoot("red-release");
    try {
      const guard = createVerifyGatesBatteryGuard({
        projectRoot: temp.projectRoot,
        nowMs: () => Date.parse("2026-12-20T10:00:00Z"),
      });
      const markerPath = markerPathOf(temp.projectRoot, BATTERY_LANE);
      const base = combinedRuntime({
        facts: {
          workItem: { ok: true, value: { item: workItem(["human-input-needed"]) } },
        },
      });
      const counts = spyCounts();
      const result = await runVerify(spyRuntime(guard, counts, base), ["gates", BATTERY_LANE]);
      expect(result.exitCode).toBe(1);
      expect(errorOf(result).code).toBe("verify.gates.failed");
      expect(counts.append).toBe(1);
      expect(counts.capsule).toBe(1);
      expect(existsSync(markerPath)).toBe(false);

      const next = await runVerify(withGateOverrides({ batteryGuard: guard }), [
        "gates",
        BATTERY_LANE,
      ]);
      expect(next.exitCode).toBe(0);
      expect(existsSync(markerPath)).toBe(false);
    } finally {
      temp.dispose();
    }
  });

  test("errored no-record terminal paths release the marker", async () => {
    const temp = tempProjectRoot("error-release");
    try {
      const guard = createVerifyGatesBatteryGuard({
        projectRoot: temp.projectRoot,
        nowMs: () => Date.parse("2026-12-20T10:00:00Z"),
      });
      const markerPath = markerPathOf(temp.projectRoot, BATTERY_LANE);

      const appendFail = await runVerify(
        withGateOverrides({
          batteryGuard: guard,
          appendVerification: () => ({ ok: false, code: "state.store.torn" }),
        }),
        ["gates", BATTERY_LANE],
      );
      expect(appendFail.exitCode).not.toBe(0);
      expect(errorOf(appendFail).code).toBe("state.store.torn");
      expect(existsSync(markerPath)).toBe(false);
      const mergeNext = await runVerify(withGateOverrides({ batteryGuard: guard }), [
        "gates",
        BATTERY_LANE,
      ]);
      expect(mergeNext.exitCode).toBe(0);
      expect(existsSync(markerPath)).toBe(false);

      const qualityCounts = spyCounts();
      const qualityFail = await runVerify(
        qualityRuntime(guard, qualityCounts, {
          runAggregate: async () => {
            throw new Error("spawn failed");
          },
        }),
        ["gates", BATTERY_LANE, "--quality-gates"],
      );
      expect(qualityFail.exitCode).toBe(2);
      expect(errorOf(qualityFail).code).toBe("verify.gates.unavailable");
      expect(qualityCounts.runAggregate).toBe(1);
      expect(qualityCounts.capsule).toBe(0);
      expect(existsSync(markerPath)).toBe(false);

      const qualityNextCounts = spyCounts();
      const qualityNext = await runVerify(qualityRuntime(guard, qualityNextCounts), [
        "gates",
        BATTERY_LANE,
        "--quality-gates",
      ]);
      expect(qualityNext.exitCode).toBe(0);
      expect(qualityNextCounts.runAggregate).toBe(1);
      expect(existsSync(markerPath)).toBe(false);
    } finally {
      temp.dispose();
    }
  });

  test("a release failure leaves the outcome unchanged and the marker for the next call", async () => {
    const temp = tempProjectRoot("release-failure");
    try {
      const guard = createVerifyGatesBatteryGuard({
        projectRoot: temp.projectRoot,
        nowMs: () => Date.parse("2026-12-20T10:00:00Z"),
      });
      const releaseFailGuard: VerifyGatesBatteryGuard = {
        acquire: (input) => {
          const acquired = guard.acquire(input);
          if (!acquired.ok) return acquired;
          return {
            ok: true,
            release: () => {
              throw new Error("synthetic release failure");
            },
          };
        },
      };
      const counts = spyCounts();
      const result = await runVerify(spyRuntime(releaseFailGuard, counts), ["gates", BATTERY_LANE]);
      expect(result.exitCode).toBe(0);
      expect(counts.append).toBe(1);
      expect(existsSync(markerPathOf(temp.projectRoot, BATTERY_LANE))).toBe(true);

      const refusedCounts = spyCounts();
      const refused = await runVerify(spyRuntime(guard, refusedCounts), ["gates", BATTERY_LANE]);
      expect(refused.exitCode).toBe(2);
      expect(errorOf(refused).code).toBe("verify.gates.unavailable");
      expect(errorOf(refused).summary).toContain("overStale=false");
      expect(refusedCounts).toEqual(spyCounts());
    } finally {
      temp.dispose();
    }
  });

  test("clone-keyed project roots keep independent lane markers", () => {
    const temp = tempProjectRoot("clone-roots");
    try {
      const hostRoot = join(temp.root, "host");
      const projectA = join(hostRoot, "projects", "clone-a");
      const projectB = join(hostRoot, "projects", "clone-b");
      const guardA = createVerifyGatesBatteryGuard({
        projectRoot: projectA,
        nowMs: () => Date.parse("2026-12-20T10:00:00Z"),
      });
      const guardB = createVerifyGatesBatteryGuard({
        projectRoot: projectB,
        nowMs: () => Date.parse("2026-12-20T10:00:00Z"),
      });
      const heldA = guardA.acquire({ lane: BATTERY_LANE, mode: "merge" });
      expect(heldA.ok).toBe(true);
      if (!heldA.ok) return;
      try {
        const heldB = guardB.acquire({ lane: BATTERY_LANE, mode: "merge" });
        expect(heldB.ok).toBe(true);
        if (heldB.ok) heldB.release();
        expect(existsSync(markerPathOf(projectA, BATTERY_LANE))).toBe(true);
        expect(markerPathOf(projectA, BATTERY_LANE)).not.toBe(markerPathOf(projectB, BATTERY_LANE));
      } finally {
        heldA.release();
      }
    } finally {
      temp.dispose();
    }
  });
});

describe("GH-597 TC-01 real-filesystem marker lifecycle and fail-closed states", () => {
  test("acquire, refuse, release, re-acquire with mode 0600 and declared staleness window", () => {
    const temp = tempProjectRoot("marker-lifecycle");
    try {
      const baseTime = Date.parse("2026-12-20T10:00:00Z");
      let now = baseTime;
      const guard = createVerifyGatesBatteryGuard({
        projectRoot: temp.projectRoot,
        nowMs: () => now,
      });
      const markerPath = markerPathOf(temp.projectRoot, BATTERY_LANE);
      const first = guard.acquire({ lane: BATTERY_LANE, mode: "merge" });
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(existsSync(markerPath)).toBe(true);
      expect(JSON.parse(readFileSync(markerPath, "utf8"))).toEqual({
        schema: VERIFY_GATES_BATTERY_GUARD_SCHEMA,
        lane: BATTERY_LANE,
        mode: "merge",
        startedAtMs: baseTime,
      });
      expect(statSync(markerPath).mode & 0o777).toBe(0o600);

      now = baseTime + 1500;
      const second = guard.acquire({ lane: BATTERY_LANE, mode: "quality-gates" });
      expect(second).toMatchObject({
        ok: false,
        condition: "held",
        lane: BATTERY_LANE,
        markerPath,
        mode: "merge",
        startedAtMs: baseTime,
        ageMs: 1500,
        overStale: false,
      });
      expect(readFileSync(markerPath, "utf8")).toContain(`"startedAtMs":${baseTime}`);

      first.release();
      expect(existsSync(markerPath)).toBe(false);
      const third = guard.acquire({ lane: BATTERY_LANE, mode: "quality-gates" });
      expect(third.ok).toBe(true);
      if (third.ok) third.release();
      expect(existsSync(markerPath)).toBe(false);

      expect(VERIFY_GATES_BATTERY_DIRECTORY).toBe("gate-batteries");
      expect(VERIFY_GATES_BATTERY_STALE_MS).toBe(4_200_000);
      expect(VERIFY_GATES_BATTERY_STALE_MS).toBeGreaterThan(QUALITY_GATES_TIMEOUT_MS);
    } finally {
      temp.dispose();
    }
  });

  test("release re-reads the marker and preserves a later admission's marker after external removal", () => {
    const temp = tempProjectRoot("marker-ownership");
    try {
      const t1 = Date.parse("2026-12-20T10:00:00Z");
      const t2 = t1 + 5000;
      let now = t1;
      const guard = createVerifyGatesBatteryGuard({
        projectRoot: temp.projectRoot,
        nowMs: () => now,
      });
      const markerPath = markerPathOf(temp.projectRoot, BATTERY_LANE);
      const admissionA = guard.acquire({ lane: BATTERY_LANE, mode: "merge" });
      expect(admissionA.ok).toBe(true);
      if (!admissionA.ok) return;

      // External removal drops A's marker; a later admission B acquires one.
      unlinkSync(markerPath);
      now = t2;
      const admissionB = guard.acquire({ lane: BATTERY_LANE, mode: "quality-gates" });
      expect(admissionB.ok).toBe(true);
      if (!admissionB.ok) return;
      const markerB = readFileSync(markerPath, "utf8");
      expect(JSON.parse(markerB)).toEqual({
        schema: VERIFY_GATES_BATTERY_GUARD_SCHEMA,
        lane: BATTERY_LANE,
        mode: "quality-gates",
        startedAtMs: t2,
      });

      // A's release must not delete B's marker.
      admissionA.release();
      expect(existsSync(markerPath)).toBe(true);
      expect(readFileSync(markerPath, "utf8")).toBe(markerB);

      // B's release removes its own marker; releasing a missing marker is a no-op.
      admissionB.release();
      expect(existsSync(markerPath)).toBe(false);
      expect(() => admissionA.release()).not.toThrow();
      expect(() => admissionB.release()).not.toThrow();
      expect(existsSync(markerPath)).toBe(false);
    } finally {
      temp.dispose();
    }
  });

  test("release leaves corrupt, foreign-identity and unreadable markers untouched", () => {
    const temp = tempProjectRoot("marker-foreign");
    try {
      const startedAtMs = Date.parse("2026-12-20T10:00:00Z");
      const guard = createVerifyGatesBatteryGuard({
        projectRoot: temp.projectRoot,
        nowMs: () => startedAtMs,
      });
      const markerPath = markerPathOf(temp.projectRoot, BATTERY_LANE);
      const held = guard.acquire({ lane: BATTERY_LANE, mode: "merge" });
      expect(held.ok).toBe(true);
      if (!held.ok) return;

      const corrupt = "{not valid json";
      writeFileSync(markerPath, corrupt, "utf8");
      expect(() => held.release()).not.toThrow();
      expect(readFileSync(markerPath, "utf8")).toBe(corrupt);

      const foreignRecords = [
        {
          schema: VERIFY_GATES_BATTERY_GUARD_SCHEMA,
          lane: OTHER_LANE,
          mode: "merge",
          startedAtMs,
        },
        {
          schema: VERIFY_GATES_BATTERY_GUARD_SCHEMA,
          lane: BATTERY_LANE,
          mode: "quality-gates",
          startedAtMs,
        },
        {
          schema: VERIFY_GATES_BATTERY_GUARD_SCHEMA,
          lane: BATTERY_LANE,
          mode: "merge",
          startedAtMs: startedAtMs + 1,
        },
      ];
      for (const record of foreignRecords) {
        const text = JSON.stringify(record);
        writeFileSync(markerPath, text, "utf8");
        expect(() => held.release()).not.toThrow();
        expect(readFileSync(markerPath, "utf8")).toBe(text);
      }

      // An unreadable marker (a directory at the marker path) is left untouched.
      unlinkSync(markerPath);
      mkdirSync(markerPath, { recursive: true });
      expect(() => held.release()).not.toThrow();
      expect(existsSync(markerPath)).toBe(true);
      expect(statSync(markerPath).isDirectory()).toBe(true);
    } finally {
      temp.dispose();
    }
  });

  test("corrupt and unwritable markers refuse fail-closed without overwriting or stealing", async () => {
    const temp = tempProjectRoot("marker-fail-closed");
    try {
      const markerDirectory = join(temp.projectRoot, VERIFY_GATES_BATTERY_DIRECTORY);
      mkdirSync(markerDirectory, { recursive: true });
      const markerPath = markerPathOf(temp.projectRoot, BATTERY_LANE);
      writeFileSync(markerPath, "{not valid json", "utf8");
      const before = readFileSync(markerPath, "utf8");
      const guard = createVerifyGatesBatteryGuard({
        projectRoot: temp.projectRoot,
        nowMs: () => Date.parse("2026-12-20T10:00:00Z"),
      });
      const corrupt = guard.acquire({ lane: BATTERY_LANE, mode: "merge" });
      expect(corrupt).toMatchObject({
        ok: false,
        condition: "corrupt",
        lane: BATTERY_LANE,
        markerPath,
      });
      expect(readFileSync(markerPath, "utf8")).toBe(before);

      const counts = spyCounts();
      const refused = await runVerify(spyRuntime(guard, counts), ["gates", BATTERY_LANE]);
      expect(refused.exitCode).toBe(2);
      const error = errorOf(refused);
      expect(error.code).toBe("verify.gates.unavailable");
      expect(error.summary).toContain(`lane ${BATTERY_LANE}`);
      expect(error.summary).toContain("corrupt");
      expect(error.remediationHint).toContain(markerPath);
      expect(error.remediationHint).toContain("remove the corrupt marker file");
      expect(counts).toEqual(spyCounts());
      expect(readFileSync(markerPath, "utf8")).toBe(before);

      // An unwritable marker path (a directory where the file belongs) fails
      // closed instead of overwriting or starting a battery.
      const blockingPath = markerPathOf(temp.projectRoot, OTHER_LANE);
      mkdirSync(blockingPath, { recursive: true });
      const blockedCounts = spyCounts();
      const blocked = await runVerify(spyRuntime(guard, blockedCounts), ["gates", OTHER_LANE]);
      expect(blocked.exitCode).toBe(2);
      const blockedError = errorOf(blocked);
      expect(blockedError.code).toBe("verify.gates.unavailable");
      expect(blockedError.summary).toContain(`lane ${OTHER_LANE}`);
      expect(blockedError.remediationHint).toContain(blockingPath);
      expect(blockedCounts).toEqual(spyCounts());
      expect(existsSync(blockingPath)).toBe(true);
    } finally {
      temp.dispose();
    }
  });

  test("--head is exempt from the per-lane guard and leaves a held marker untouched", async () => {
    const temp = tempProjectRoot("head-exempt");
    try {
      const guard = createVerifyGatesBatteryGuard({
        projectRoot: temp.projectRoot,
        nowMs: () => Date.parse("2026-12-20T10:00:00Z"),
      });
      const held = guard.acquire({ lane: BATTERY_LANE, mode: "merge" });
      expect(held.ok).toBe(true);
      if (!held.ok) return;
      try {
        const markerPath = markerPathOf(temp.projectRoot, BATTERY_LANE);
        const before = readFileSync(markerPath, "utf8");
        const result = await runVerify(withGateOverrides({ batteryGuard: guard }), [
          "gates",
          BATTERY_LANE,
          "--head",
          HEAD_SHA,
        ]);
        expect(result.exitCode).toBe(0);
        expect((result.envelope?.data as Record<string, unknown> | undefined)?.mode).toBe("head");
        expect(existsSync(markerPath)).toBe(true);
        expect(readFileSync(markerPath, "utf8")).toBe(before);
      } finally {
        held.release();
      }
    } finally {
      temp.dispose();
    }
  });
});

describe("GH-656 quality-gates handler diagnostics", () => {
  const freshObligation = (index: number): VerifyGatesQualityObligationEvidence => ({
    proofId: `PROOF-${String(index + 1).padStart(2, "0")}`,
    criterion: `AC-${String((index % 7) + 1).padStart(2, "0")}`,
    requiredForMerge: true,
    status: index === 0 ? "FAIL" : "PASS",
    fresh: true,
    staleReasons: [],
    evidence: `ev-${String(index).padStart(16, "0")}`,
    evidenceAvailable: true,
  });

  const runtimeFor = (input: {
    readonly stdout: string;
    readonly stderr?: string;
    readonly status: number;
    readonly timedOut?: boolean;
    readonly finishedSteps?: readonly {
      readonly step: string;
      readonly verdict: "pass" | "fail";
    }[];
    readonly obligations?: readonly VerifyGatesQualityObligationEvidence[];
    readonly recordDiagnostics?: (diagnostics: QualityGatesDiagnostics) => void;
    readonly steps?: readonly string[];
  }): {
    readonly runtime: Parameters<typeof runVerify>[0];
    readonly requests: CapsuleProducerRequest[];
  } => {
    const requests: CapsuleProducerRequest[] = [];
    const capsule: CapsuleProducerPort = {
      append: (request) => {
        requests.push(request);
        return {
          ok: true,
          appended: true,
          sequence: requests.length,
          eventKey: request.eventKey,
        };
      },
    };
    const base = combinedRuntime();
    const gates = base.gates;
    if (gates === undefined) throw new Error("combined runtime is missing the gates member");
    return {
      requests,
      runtime: {
        ...base,
        gates: {
          ...gates,
          qualityGates: {
            readAggregateCommand: () => ({
              ok: true as const,
              file: "bun",
              args: ["run", "check"],
              cwd: ".",
              ...(input.steps === undefined ? {} : { steps: input.steps }),
            }),
            runAggregate: async () => ({
              stdout: input.stdout,
              stderr: input.stderr ?? "",
              status: input.status,
              timedOut: input.timedOut ?? false,
              ...(input.finishedSteps === undefined ? {} : { finishedSteps: input.finishedSteps }),
            }),
            ...(input.obligations === undefined
              ? {}
              : { readExecutionEvidence: async () => input.obligations ?? [] }),
            ...(input.recordDiagnostics === undefined
              ? {}
              : { recordDiagnostics: input.recordDiagnostics }),
            readLocalSuites: () => ["tests"],
            readHeadSha: async () => "0".repeat(40),
            capsule,
          },
        },
      },
    };
  };

  const diagnosticsOf = (result: Run): Record<string, unknown> => {
    const detail = result.envelope?.detail as
      | { readonly report?: { readonly diagnostics?: Record<string, unknown> } }
      | undefined;
    return detail?.report?.diagnostics ?? {};
  };

  test("TC-05 evidence-only failure lists proof IDs and statuses capped at 20 with disclosed omissions and no fictional case", async () => {
    const recorded: QualityGatesDiagnostics[] = [];
    const obligations = Array.from({ length: 23 }, (_, index) => freshObligation(index));
    const { runtime } = runtimeFor({
      stdout: "0 pass\n0 fail\n\nRan 0 tests across 1 file.\n",
      status: 0,
      finishedSteps: [{ step: "scripts.check", verdict: "pass" }],
      obligations,
      recordDiagnostics: (diagnostics) => recorded.push(diagnostics),
    });
    const result = await runVerify(runtime, ["gates", "GH-438", "--quality-gates"]);
    expect(result.exitCode).toBe(1);
    expect(errorOf(result).code).toBe("verify.gates.failed");
    const diagnostics = diagnosticsOf(result);
    expect(diagnostics.parsing).toBe("evidence-only");
    expect(diagnostics.limitation).toBeUndefined();
    expect(diagnostics.failingCases).toEqual([]);
    expect(diagnostics.failingStep).toBeUndefined();
    const evidence = diagnostics.evidence as readonly Record<string, unknown>[];
    expect(evidence).toHaveLength(20);
    expect(diagnostics.omittedEvidence).toBe(3);
    expect(evidence[0]).toEqual({ proofId: "PROOF-01", status: "FAIL" });
    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.state).toBe("failed");
    expect(recorded[0]?.evidence).toHaveLength(20);
    expect(recorded[0]?.omittedEvidence).toBe(3);
    expect(recorded[0]?.stdoutTail).toBeDefined();

    const human = await runVerify(runtime, ["gates", "GH-438", "--quality-gates"], {
      json: false,
    });
    const lines = human.stdout.trimEnd().split("\n");
    expect(lines).toContain("evidence=PROOF-01=FAIL");
    expect(lines).toContain("evidence=PROOF-20=PASS");
    expect(lines).toContain("omittedEvidence=3");
    expect(lines).toContain("parsing=evidence-only");
    expect(lines).not.toContain("evidence=PROOF-21=PASS");
    expect(lines.some((line) => line.startsWith("limitation="))).toBe(false);
    expect(lines.some((line) => line.startsWith("failingCase="))).toBe(false);
  });

  test("TC-05 unparseable failing runner output names the known step and bounded limitation without inventing a case", async () => {
    const { runtime } = runtimeFor({
      stdout: "not bun output\n[unterminated",
      stderr: "another malformed fragment",
      status: 1,
      finishedSteps: [{ step: "scripts.tests", verdict: "fail" }],
      steps: ["scripts.check", "scripts.tests"],
      obligations: [freshObligation(0), freshObligation(1)],
    });
    const result = await runVerify(runtime, ["gates", "GH-438", "--quality-gates"]);
    expect(result.exitCode).toBe(1);
    const diagnostics = diagnosticsOf(result);
    expect(diagnostics.parsing).toBe("unparseable");
    expect(diagnostics.failingStep).toBe("scripts.tests");
    expect(diagnostics.failingCases).toEqual([]);
    expect(diagnostics.evidence).toEqual([
      { proofId: "PROOF-01", status: "FAIL" },
      { proofId: "PROOF-02", status: "PASS" },
    ]);
    expect(typeof diagnostics.limitation).toBe("string");
    expect([...String(diagnostics.limitation ?? "")].length).toBeLessThanOrEqual(120);

    const human = await runVerify(runtime, ["gates", "GH-438", "--quality-gates"], {
      json: false,
    });
    const lines = human.stdout.trimEnd().split("\n");
    expect(lines).toContain("failingStep=scripts.tests");
    expect(lines).toContain("parsing=unparseable");
    expect(lines).toContain(`limitation=${String(diagnostics.limitation)}`);
    expect(lines).toContain("evidence=PROOF-01=FAIL");
    expect(lines).toContain("evidence=PROOF-02=PASS");
    expect(lines.some((line) => line.startsWith("failingCase="))).toBe(false);
  });

  test("TC-06 failed and timed-out runs keep existing report fields, gate.outcome keys, reason tokens and no raw logs", async () => {
    const rawStdout = "RAW-AGGREGATE-OUTPUT-MARKER";
    const rawStderr = "RAW-AGGREGATE-STDERR-MARKER";
    const failed = runtimeFor({
      stdout: rawStdout,
      stderr: rawStderr,
      status: 1,
      finishedSteps: [{ step: "scripts.check", verdict: "fail" }],
    });
    const failedResult = await runVerify(failed.runtime, ["gates", "GH-438", "--quality-gates"]);
    expect(failedResult.exitCode).toBe(1);
    expect(errorOf(failedResult).code).toBe("verify.gates.failed");
    expect(String(errorOf(failedResult).summary)).toContain("exited 1");
    const report = (failedResult.envelope?.detail as { readonly report?: Record<string, unknown> })
      ?.report;
    for (const key of [
      "changeRef",
      "gateSet",
      "timedOut",
      "boundMs",
      "boundOrigin",
      "elapsedMs",
      "steps",
      "gates",
      "diagnostics",
    ]) {
      expect(Object.hasOwn(report ?? {}, key)).toBe(true);
    }
    const diagnostics = (report?.diagnostics ?? {}) as Record<string, unknown>;
    expect(diagnostics.stdoutTail).toBeUndefined();
    expect(diagnostics.stderrTail).toBeUndefined();
    expect(JSON.stringify(diagnostics)).not.toContain(rawStdout);
    expect(JSON.stringify(diagnostics)).not.toContain(rawStderr);
    expect(failed.requests).toHaveLength(1);
    const payload = failed.requests[0]?.payload as Record<string, unknown> | undefined;
    expect(Object.keys(payload ?? {}).sort()).toEqual([
      "elapsedMs",
      "gateSet",
      "gates",
      "headSha",
      "steps",
      "waitSeconds",
    ]);
    expect(Object.hasOwn(payload ?? {}, "diagnostics")).toBe(false);
    const serializedPayload = JSON.stringify(payload);
    expect(serializedPayload).not.toContain(rawStdout);
    expect(serializedPayload).not.toContain(rawStderr);
    expect(payloadFieldViolations("gate.outcome", payload ?? {})).toEqual([]);
    const payloadGates = (payload?.gates as readonly Record<string, unknown>[]) ?? [];
    for (const gate of payloadGates) {
      expect(gate.verdict).toBe("fail");
      expect(gate.reason).toBe("aggregate-check-failed");
    }

    const timedOut = runtimeFor({
      stdout: rawStdout,
      stderr: rawStderr,
      status: 143,
      timedOut: true,
      finishedSteps: [{ step: "scripts.check", verdict: "pass" }],
      steps: ["scripts.check", "scripts.tests"],
    });
    const timedOutResult = await runVerify(timedOut.runtime, [
      "gates",
      "GH-438",
      "--quality-gates",
    ]);
    expect(timedOutResult.exitCode).toBe(1);
    expect(errorOf(timedOutResult).code).toBe("verify.gates.failed");
    expect(String(errorOf(timedOutResult).summary)).toContain("timed out");
    const timedPayload = timedOut.requests[0]?.payload as Record<string, unknown> | undefined;
    expect(Object.keys(timedPayload ?? {}).sort()).toEqual([
      "elapsedMs",
      "gateSet",
      "gates",
      "headSha",
      "steps",
      "waitSeconds",
    ]);
    const timedGates = (timedPayload?.gates as readonly Record<string, unknown>[]) ?? [];
    for (const gate of timedGates) {
      expect(gate.verdict).toBe("fail");
      expect(gate.reason).toBe("aggregate-check-timed-out");
    }
  });
});

describe("GH-657 recorder admission precondition and revalidation guards", () => {
  const gh657HeadA = "a".repeat(40);
  const gh657HeadB = "b".repeat(40);
  const gh657TreeA = "1".repeat(40);
  const gh657TreeB = "2".repeat(40);

  type Gh657Counters = {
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

  const gh657Counters = (): Gh657Counters => ({
    readAdmission: 0,
    slotAcquire: 0,
    slotRelease: 0,
    sleep: 0,
    waitLines: 0,
    runAggregate: 0,
    capsule: 0,
    recordRun: 0,
    recordDiagnostics: 0,
  });

  const gh657FreshProof = (
    overrides: Partial<VerifyGatesQualityObligationEvidence> = {},
  ): VerifyGatesQualityObligationEvidence => ({
    proofId: "PROOF-01",
    criterion: "AC-01",
    requiredForMerge: true,
    status: "PASS",
    fresh: true,
    staleReasons: [],
    evidence: "ev-0123456789abcdef",
    evidenceAvailable: true,
    ...overrides,
  });

  const gh657Facts = (
    input: {
      readonly head?: VerifyGatesAdmissionFacts["head"];
      readonly blocking?: readonly {
        readonly code: string;
        readonly path: string;
        readonly detail?: string;
      }[];
      readonly warnings?: readonly {
        readonly kind: string;
        readonly path: string;
        readonly detail?: string;
      }[];
      readonly obligations?: readonly VerifyGatesQualityObligationEvidence[];
      readonly pathsUnavailable?: string;
      readonly evidenceUnavailable?: string;
    } = {},
  ): VerifyGatesAdmissionFacts => ({
    head: input.head ?? { status: "resolved", headSha: gh657HeadA, treeDigest: gh657TreeA },
    paths:
      input.pathsUnavailable === undefined
        ? {
            status: "read",
            blocking: input.blocking ?? [],
            warnings: input.warnings ?? [],
          }
        : { status: "unavailable", detail: input.pathsUnavailable },
    evidence:
      input.evidenceUnavailable === undefined
        ? { status: "read", obligations: input.obligations ?? [gh657FreshProof()] }
        : { status: "unavailable", detail: input.evidenceUnavailable },
  });

  const gh657Temp = (
    label: string,
  ): {
    readonly hostRoot: string;
    readonly projectRoot: string;
    readonly dispose: () => void;
  } => {
    const root = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", `gh-657-${label}-`));
    return {
      hostRoot: join(root, "host"),
      projectRoot: join(root, "project"),
      dispose: () => rmSync(root, { recursive: true, force: true }),
    };
  };

  const gh657Guard = (projectRoot: string): VerifyGatesBatteryGuard =>
    createVerifyGatesBatteryGuard({
      projectRoot,
      nowMs: () => Date.parse("2026-12-24T10:00:00Z"),
    });

  const gh657Runtime = (input: {
    readonly hostRoot: string;
    readonly guard?: VerifyGatesBatteryGuard;
    readonly facts: readonly VerifyGatesAdmissionFacts[];
    readonly run?: () => Promise<VerifyGatesAggregateRun>;
    readonly obligations?: readonly VerifyGatesQualityObligationEvidence[];
    readonly clock?: Gh582FakeClock;
    readonly sleep?: (ms: number) => Promise<void>;
    readonly limit?: number;
    readonly waitLines?: string[];
    readonly headSha?: string;
    readonly pid?: number;
    readonly admissionRead?: (
      changeRef: string,
    ) => Promise<VerifyGatesAdmissionFacts> | VerifyGatesAdmissionFacts;
    readonly redactDiagnostics?: (text: string) => string;
  }): {
    readonly runtime: VerifyCommandRuntime;
    readonly counters: Gh657Counters;
    readonly requests: CapsuleProducerRequest[];
  } => {
    const counters = gh657Counters();
    const requests: CapsuleProducerRequest[] = [];
    const store = createGateBatterySlotStore({
      hostRoot: input.hostRoot,
      pid: input.pid ?? 6579,
      isAlive: () => true,
    });
    let admissionIndex = 0;
    const base = combinedRuntime();
    const gates = base.gates;
    if (gates === undefined) throw new Error("combined runtime is missing the gates member");
    const sleep =
      input.clock !== undefined
        ? (ms: number): Promise<void> => {
            counters.sleep += 1;
            return input.clock?.sleep(ms) ?? Promise.resolve();
          }
        : (ms: number): Promise<void> => {
            counters.sleep += 1;
            return input.sleep?.(ms) ?? Promise.resolve();
          };
    return {
      counters,
      requests,
      runtime: {
        ...base,
        gates: {
          ...gates,
          ...(input.guard === undefined ? {} : { batteryGuard: input.guard }),
          qualityGates: {
            readAggregateCommand: () => ({
              ok: true as const,
              file: "bun",
              args: ["run", "check"],
              cwd: ".",
            }),
            runAggregate: async () => {
              counters.runAggregate += 1;
              return input.run === undefined ? gh582PassingRun() : await input.run();
            },
            readLocalSuites: () => ["tests"],
            readHeadSha: async () => input.headSha ?? gh657HeadA,
            readAdmission: async (changeRef: string) => {
              counters.readAdmission += 1;
              if (input.admissionRead !== undefined) return await input.admissionRead(changeRef);
              const facts = input.facts[Math.min(admissionIndex, input.facts.length - 1)];
              admissionIndex += 1;
              if (facts === undefined) throw new Error("the fixture declares no admission facts");
              return facts;
            },
            ...(input.redactDiagnostics === undefined
              ? {}
              : { redactDiagnostics: input.redactDiagnostics }),
            ...(input.obligations === undefined
              ? {}
              : { readExecutionEvidence: async () => input.obligations ?? [] }),
            capsule: {
              append: (request) => {
                counters.capsule += 1;
                requests.push(request);
                return {
                  ok: true,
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
            maxConcurrentGateBatteries: input.limit ?? 2,
            gateBatterySlots: {
              acquire: (request) => {
                counters.slotAcquire += 1;
                return store.acquire(request);
              },
              release: (lease) => {
                counters.slotRelease += 1;
                store.release(lease);
              },
            },
            writeWaitLine: (line) => {
              counters.waitLines += 1;
              input.waitLines?.push(line);
            },
            ...(input.clock === undefined ? {} : { nowMs: input.clock.nowMs }),
            sleep,
          },
        },
      },
    };
  };

  const gh657AdmissionOf = (result: Run): Record<string, unknown> => {
    const detail = result.envelope?.detail as
      | { readonly report?: { readonly admission?: Record<string, unknown> } }
      | undefined;
    const admission = detail?.report?.admission;
    if (admission === undefined) throw new Error("the refusal carries no detail.report.admission");
    return admission;
  };

  const gh657ExpectZero = (
    env: {
      readonly counters: Gh657Counters;
      readonly requests: readonly CapsuleProducerRequest[];
    },
    hostRoot: string,
    markerPath: string,
  ): void => {
    expect(env.counters.slotAcquire).toBe(0);
    expect(env.counters.slotRelease).toBe(0);
    expect(env.counters.sleep).toBe(0);
    expect(env.counters.waitLines).toBe(0);
    expect(env.counters.runAggregate).toBe(0);
    expect(env.counters.capsule).toBe(0);
    expect(env.counters.recordRun).toBe(0);
    expect(env.counters.recordDiagnostics).toBe(0);
    expect(env.requests).toEqual([]);
    expect(gh582SlotFiles(hostRoot)).toEqual([]);
    expect(existsSync(markerPath)).toBe(false);
  };

  test("missing, stale, non-PASS or evidence-unavailable required proofs refuse pre-slot naming the proof and remediation", async () => {
    const cases: readonly {
      readonly label: string;
      readonly obligation: VerifyGatesQualityObligationEvidence;
      readonly status: string;
    }[] = [
      {
        label: "missing",
        obligation: gh657FreshProof({ status: "UNATTEMPTED", fresh: false }),
        status: "UNATTEMPTED",
      },
      {
        label: "stale",
        obligation: gh657FreshProof({
          status: "PASS",
          fresh: false,
          staleReasons: ["the tree changed"],
        }),
        status: "PASS",
      },
      {
        label: "non-pass",
        obligation: gh657FreshProof({ status: "FAIL" }),
        status: "FAIL",
      },
      {
        label: "evidence-unavailable",
        obligation: gh657FreshProof({
          evidenceAvailable: false,
          evidenceReason: "the evidence body is missing",
        }),
        status: "PASS",
      },
    ];
    for (const entry of cases) {
      const temp = gh657Temp(`proof-${entry.label}`);
      try {
        const guard = gh657Guard(temp.projectRoot);
        const env = gh657Runtime({
          hostRoot: temp.hostRoot,
          guard,
          facts: [gh657Facts({ obligations: [entry.obligation] })],
        });
        const result = await runVerify(env.runtime, ["gates", "GH-657", "--quality-gates"]);
        expect(result.exitCode, entry.label).toBe(1);
        const error = errorOf(result);
        expect(error.code).toBe("verify.gates.failed");
        expect(String(error.summary)).toContain("PROOF-01");
        expect(String(error.summary)).toContain(
          "jaiship obligation run GH-657 --leg candidate --id PROOF-01",
        );
        const admission = gh657AdmissionOf(result);
        expect(admission.code).toBe("verify.gates.failed");
        const findings = admission.findings as readonly Record<string, unknown>[];
        expect(findings[0]).toMatchObject({
          kind: "evidence",
          code: "verify.gates.failed",
          identifier: "PROOF-01",
          status: entry.status,
        });
        expect(String(findings[0]?.detail)).toContain("PROOF-01");
        expect(String(findings[0]?.remediation)).toBe(
          "jaiship obligation run GH-657 --leg candidate --id PROOF-01",
        );
        gh657ExpectZero(env, temp.hostRoot, markerPathOf(temp.projectRoot, "GH-657"));
      } finally {
        temp.dispose();
      }
    }
  }, 30_000);

  test("a failed required admission read reports unavailable and never missing with zero counters", async () => {
    const cases: readonly {
      readonly label: string;
      readonly facts: VerifyGatesAdmissionFacts;
      readonly kind: string;
    }[] = [
      {
        label: "head",
        facts: gh657Facts({
          head: { status: "unavailable", detail: "the git head read failed" },
        }),
        kind: "head",
      },
      {
        label: "paths",
        facts: gh657Facts({ pathsUnavailable: "the contract or surface map read failed" }),
        kind: "paths",
      },
      {
        label: "evidence",
        facts: gh657Facts({ evidenceUnavailable: "the evidence vault read failed" }),
        kind: "evidence",
      },
    ];
    for (const entry of cases) {
      const temp = gh657Temp(`read-${entry.label}`);
      try {
        const guard = gh657Guard(temp.projectRoot);
        const env = gh657Runtime({ hostRoot: temp.hostRoot, guard, facts: [entry.facts] });
        const result = await runVerify(env.runtime, ["gates", "GH-657", "--quality-gates"]);
        expect(result.exitCode, entry.label).toBe(2);
        const error = errorOf(result);
        expect(error.code).toBe("verify.gates.unavailable");
        expect(String(error.summary)).toContain("unavailable");
        const admission = gh657AdmissionOf(result);
        expect(admission.code).toBe("verify.gates.unavailable");
        expect(JSON.stringify(admission).toLowerCase()).not.toContain("missing");
        const findings = admission.findings as readonly Record<string, unknown>[];
        expect(findings[0]).toMatchObject({
          kind: entry.kind,
          code: "verify.gates.unavailable",
          status: "unavailable",
        });
        expect(String(findings[0]?.detail)).toContain("unavailable");
        gh657ExpectZero(env, temp.hostRoot, markerPathOf(temp.projectRoot, "GH-657"));
      } finally {
        temp.dispose();
      }
    }
  }, 30_000);

  test("an unresolved head and blocking path findings refuse before any slot acquisition", async () => {
    {
      const temp = gh657Temp("unresolved-head");
      try {
        const guard = gh657Guard(temp.projectRoot);
        const env = gh657Runtime({
          hostRoot: temp.hostRoot,
          guard,
          facts: [gh657Facts({ head: { status: "unresolved" } })],
        });
        const result = await runVerify(env.runtime, ["gates", "GH-657", "--quality-gates"]);
        expect(result.exitCode).toBe(2);
        expect(errorOf(result).code).toBe("verify.gates.unavailable");
        const admission = gh657AdmissionOf(result);
        const findings = admission.findings as readonly Record<string, unknown>[];
        expect(findings[0]).toMatchObject({
          kind: "head",
          code: "verify.gates.unavailable",
          status: "unavailable",
        });
        gh657ExpectZero(env, temp.hostRoot, markerPathOf(temp.projectRoot, "GH-657"));
      } finally {
        temp.dispose();
      }
    }
    for (const code of ["change.paths.out-of-scope", "change.map.protected"] as const) {
      const temp = gh657Temp(`blocking-${code.replaceAll(".", "-")}`);
      try {
        const blockingPath =
          code === "change.paths.out-of-scope"
            ? "packages/core/src/domain/elsewhere.ts"
            : ".opencode/agents/probe.md";
        const guard = gh657Guard(temp.projectRoot);
        const env = gh657Runtime({
          hostRoot: temp.hostRoot,
          guard,
          facts: [
            gh657Facts({
              blocking: [
                {
                  code,
                  path: blockingPath,
                  detail: `the diff touches ${blockingPath} outside the admitted scope`,
                },
              ],
            }),
          ],
        });
        const result = await runVerify(env.runtime, ["gates", "GH-657", "--quality-gates"]);
        expect(result.exitCode, code).toBe(1);
        expect(errorOf(result).code).toBe("verify.gates.failed");
        expect(String(errorOf(result).summary)).toContain(blockingPath);
        const admission = gh657AdmissionOf(result);
        const findings = admission.findings as readonly Record<string, unknown>[];
        expect(findings[0]).toMatchObject({
          kind: "paths",
          code,
          identifier: blockingPath,
          status: "blocking",
        });
        expect(String(findings[0]?.remediation)).toContain(
          "re-run jaiship verify gates GH-657 --quality-gates",
        );
        gh657ExpectZero(env, temp.hostRoot, markerPathOf(temp.projectRoot, "GH-657"));
      } finally {
        temp.dispose();
      }
    }
  }, 30_000);

  test("warning-only admission admits, runs the aggregate exactly once and records its measured pass or fail", async () => {
    const warnings = [
      {
        kind: "change.paths.undeclared",
        path: "packages/core/src/domain/probe.ts",
        detail: "the diff touches a path inside a declared covered directory",
      },
    ];
    {
      const temp = gh657Temp("admit-pass");
      try {
        const guard = gh657Guard(temp.projectRoot);
        const baseline = gh657Facts({ warnings });
        const env = gh657Runtime({
          hostRoot: temp.hostRoot,
          guard,
          facts: [baseline, baseline, baseline],
          obligations: [gh657FreshProof()],
          run: async () => gh582PassingRun(),
        });
        const result = await runVerify(env.runtime, ["gates", "GH-657", "--quality-gates"]);
        expect(result.exitCode, result.stderr).toBe(0);
        expect(env.counters.runAggregate).toBe(1);
        expect(env.counters.readAdmission).toBe(3);
        expect(env.counters.slotAcquire).toBe(1);
        expect(env.counters.slotRelease).toBe(1);
        expect(env.counters.sleep).toBe(0);
        expect(env.counters.capsule).toBe(1);
        expect(env.counters.recordRun).toBe(1);
        expect(env.requests).toHaveLength(1);
        const payload = gh582PayloadOf(env.requests[0]);
        expect(payloadFieldViolations("gate.outcome", payload)).toEqual([]);
        const outcome = recordedGateOutcomeOf(payload);
        expect(outcome).toBeDefined();
        if (outcome !== undefined) expect(isGreenGateOutcome(outcome)).toBe(true);
        expect(gh582SlotFiles(temp.hostRoot)).toEqual([]);
        expect(existsSync(markerPathOf(temp.projectRoot, "GH-657"))).toBe(false);
      } finally {
        temp.dispose();
      }
    }
    {
      const temp = gh657Temp("admit-fail");
      try {
        const guard = gh657Guard(temp.projectRoot);
        const baseline = gh657Facts({ warnings });
        const env = gh657Runtime({
          hostRoot: temp.hostRoot,
          guard,
          facts: [baseline, baseline, baseline],
          obligations: [gh657FreshProof()],
          run: async () => ({
            stdout: "0 pass\n0 fail\n\nRan 0 tests across 1 file.\n",
            stderr: "",
            status: 1,
            timedOut: false,
          }),
        });
        const result = await runVerify(env.runtime, ["gates", "GH-657", "--quality-gates"]);
        expect(result.exitCode, result.stderr).toBe(1);
        expect(errorOf(result).code).toBe("verify.gates.failed");
        expect(env.counters.runAggregate).toBe(1);
        expect(env.counters.slotAcquire).toBe(1);
        expect(env.counters.slotRelease).toBe(1);
        expect(env.requests).toHaveLength(1);
        const payload = gh582PayloadOf(env.requests[0]);
        expect(payloadFieldViolations("gate.outcome", payload)).toEqual([]);
        const outcome = recordedGateOutcomeOf(payload);
        expect(outcome).toBeDefined();
        if (outcome !== undefined) expect(isGreenGateOutcome(outcome)).toBe(false);
        expect(gh582SlotFiles(temp.hostRoot)).toEqual([]);
      } finally {
        temp.dispose();
      }
    }
  }, 30_000);

  test("head drift while waiting for a held slot releases the slot, names old and new head and calls no aggregate", async () => {
    const temp = gh657Temp("head-drift");
    try {
      const holderClock = gh582Clock();
      const holder = gh582Start({
        ref: "GH-657-HOLD",
        hostRoot: temp.hostRoot,
        pid: 6571,
        limit: 1,
        clock: holderClock,
        waitLines: [],
      });
      await gh582Flush();
      expect(holder.aggregateCalls()).toBe(1);

      const waiterClock = gh582Clock();
      const guard = gh657Guard(temp.projectRoot);
      const baseline = gh657Facts();
      const drifted = gh657Facts({
        head: { status: "resolved", headSha: gh657HeadB, treeDigest: gh657TreeA },
      });
      const waitLines: string[] = [];
      const env = gh657Runtime({
        hostRoot: temp.hostRoot,
        guard,
        facts: [baseline, drifted],
        clock: waiterClock,
        limit: 1,
        waitLines,
        pid: 6572,
      });
      const waiter = runVerify(env.runtime, ["gates", "GH-657", "--quality-gates"]);
      await gh582Flush();
      expect(env.counters.runAggregate).toBe(0);
      expect(env.counters.sleep).toBeGreaterThanOrEqual(1);
      expect(env.counters.waitLines).toBe(1);
      expect(waitLines).toHaveLength(1);

      holder.resolveAggregate(gh582PassingRun());
      expect((await holder.result).exitCode).toBe(0);
      waiterClock.wake();
      await gh582Flush();
      const result = await waiter;
      expect(result.exitCode).toBe(1);
      expect(errorOf(result).code).toBe("verify.gates.failed");
      expect(String(errorOf(result).summary)).toContain("head changed from");
      expect(String(errorOf(result).summary)).toContain(gh657HeadA.slice(0, 20));
      expect(String(errorOf(result).summary)).toContain(gh657HeadB.slice(0, 20));
      const admission = gh657AdmissionOf(result);
      const findings = admission.findings as readonly Record<string, unknown>[];
      expect(findings[0]).toMatchObject({
        kind: "drift",
        code: "verify.gates.failed",
        identifier: "head",
        status: "changed",
      });
      expect(String(findings[0]?.detail)).toContain(gh657HeadA);
      expect(String(findings[0]?.detail)).toContain(gh657HeadB);
      expect(env.counters.runAggregate).toBe(0);
      expect(env.counters.capsule).toBe(0);
      expect(env.counters.recordRun).toBe(0);
      expect(env.counters.recordDiagnostics).toBe(0);
      expect(env.requests).toEqual([]);
      expect(env.counters.slotRelease).toBeGreaterThanOrEqual(1);
      expect(gh582SlotFiles(temp.hostRoot)).toEqual([]);
      expect(existsSync(markerPathOf(temp.projectRoot, "GH-657"))).toBe(false);
    } finally {
      temp.dispose();
    }
  }, 30_000);

  test("tree and stale-vault proof drift after the run release the slot and record no green gate.outcome", async () => {
    const cases: readonly {
      readonly label: string;
      readonly factsFor: (baseline: VerifyGatesAdmissionFacts) => VerifyGatesAdmissionFacts;
      readonly identifier: string;
      readonly expectedStatus: string;
      readonly expectedDetail: string;
    }[] = [
      {
        label: "tree",
        factsFor: () =>
          gh657Facts({
            head: { status: "resolved", headSha: gh657HeadA, treeDigest: gh657TreeB },
          }),
        identifier: "tree",
        expectedStatus: "changed",
        expectedDetail: gh657TreeB,
      },
      {
        label: "stale-vault",
        factsFor: () =>
          gh657Facts({
            obligations: [
              gh657FreshProof({
                evidenceAvailable: false,
                evidenceReason: "the evidence body is missing",
              }),
            ],
          }),
        identifier: "PROOF-01",
        expectedStatus: "PASS",
        expectedDetail: "PROOF-01",
      },
    ];
    for (const entry of cases) {
      const temp = gh657Temp(`post-run-${entry.label}`);
      try {
        const guard = gh657Guard(temp.projectRoot);
        const baseline = gh657Facts();
        const env = gh657Runtime({
          hostRoot: temp.hostRoot,
          guard,
          facts: [baseline, baseline, entry.factsFor(baseline)],
          obligations: [gh657FreshProof()],
          run: async () => gh582PassingRun(),
        });
        const result = await runVerify(env.runtime, ["gates", "GH-657", "--quality-gates"]);
        expect(result.exitCode, entry.label).toBe(1);
        expect(errorOf(result).code).toBe("verify.gates.failed");
        const admission = gh657AdmissionOf(result);
        const findings = admission.findings as readonly Record<string, unknown>[];
        const driftFinding = findings.find(
          (finding) => finding.kind === "drift" && finding.identifier === entry.identifier,
        );
        expect(driftFinding).toMatchObject({
          kind: "drift",
          code: "verify.gates.failed",
          identifier: entry.identifier,
          status: entry.expectedStatus,
        });
        expect(String(driftFinding?.detail)).toContain(entry.expectedDetail);
        expect(env.counters.runAggregate).toBe(1);
        expect(env.counters.capsule).toBe(0);
        expect(env.counters.recordRun).toBe(0);
        expect(env.counters.recordDiagnostics).toBe(0);
        expect(env.requests).toEqual([]);
        expect(env.counters.slotRelease).toBeGreaterThanOrEqual(1);
        expect(gh582SlotFiles(temp.hostRoot)).toEqual([]);
        expect(existsSync(markerPathOf(temp.projectRoot, "GH-657"))).toBe(false);
      } finally {
        temp.dispose();
      }
    }
  }, 30_000);

  test("a seeded missing-prerequisite refusal returns in under 60 000 ms of real elapsed time with zero counters", async () => {
    const temp = gh657Temp("real-clock-timing");
    try {
      const guard = gh657Guard(temp.projectRoot);
      const env = gh657Runtime({
        hostRoot: temp.hostRoot,
        guard,
        facts: [
          gh657Facts({
            obligations: [gh657FreshProof({ status: "UNATTEMPTED", fresh: false })],
          }),
        ],
      });
      const startedAt = performance.now();
      const result = await runVerify(env.runtime, ["gates", "GH-657", "--quality-gates"]);
      const elapsedMs = performance.now() - startedAt;
      expect(elapsedMs).toBeLessThan(60_000);
      expect(result.exitCode).toBe(1);
      expect(errorOf(result).code).toBe("verify.gates.failed");
      expect(String(errorOf(result).summary)).toContain("PROOF-01");
      expect(String(errorOf(result).summary)).toContain(
        "jaiship obligation run GH-657 --leg candidate --id PROOF-01",
      );
      gh657ExpectZero(env, temp.hostRoot, markerPathOf(temp.projectRoot, "GH-657"));
    } finally {
      temp.dispose();
    }
  }, 30_000);

  test("a throwing readAdmission reports the failing fact kind with unavailable status and zero counters", async () => {
    const stringsOf = (value: unknown, out: string[] = []): string[] => {
      if (typeof value === "string") out.push(value);
      else if (Array.isArray(value)) for (const entry of value) stringsOf(entry, out);
      else if (typeof value === "object" && value !== null) {
        for (const entry of Object.values(value)) stringsOf(entry, out);
      }
      return out;
    };
    const taggedFailure = (tag: string): Error => {
      const error = new Error(
        `${tag} fact read failed at /home/synthetic-gh657-lifecycle-secret/${tag} with hidden-secret-value`,
      ) as Error & Record<string, unknown>;
      Object.assign(error, {
        factKind: tag,
        admissionFact: tag,
        admissionKind: tag,
        failingFact: tag,
        fact: tag,
        kind: tag,
        code: tag,
      });
      return error;
    };
    const cases: readonly {
      readonly label: string;
      readonly makeError: () => Error;
      readonly expectedKind: string;
    }[] = [
      { label: "head", makeError: () => taggedFailure("head"), expectedKind: "head" },
      { label: "paths", makeError: () => taggedFailure("paths"), expectedKind: "paths" },
      { label: "evidence", makeError: () => taggedFailure("evidence"), expectedKind: "evidence" },
      { label: "contract", makeError: () => taggedFailure("contract"), expectedKind: "paths" },
      {
        label: "untagged",
        makeError: () =>
          new Error(
            "admission facts could not be read at /home/synthetic-gh657-lifecycle-secret/raw with hidden-secret-value",
          ),
        expectedKind: "evidence",
      },
    ];
    for (const entry of cases) {
      const temp = gh657Temp(`throwing-${entry.label}`);
      try {
        const guard = gh657Guard(temp.projectRoot);
        const env = gh657Runtime({
          hostRoot: temp.hostRoot,
          guard,
          facts: [gh657Facts()],
          admissionRead: async () => {
            throw entry.makeError();
          },
        });
        const result = await runVerify(env.runtime, ["gates", "GH-657", "--quality-gates"]);
        expect(result.exitCode, entry.label).toBe(2);
        const error = errorOf(result);
        expect(error.code).toBe("verify.gates.unavailable");
        expect(String(error.summary)).toContain("unavailable");
        expect(String(error.summary)).toContain("verify gates GH-657 --quality-gates");
        expect(String(error.summary)).not.toContain("/home/synthetic-gh657-lifecycle-secret");
        expect(String(error.summary)).not.toContain("hidden-secret-value");
        const admission = gh657AdmissionOf(result);
        expect(admission.code).toBe("verify.gates.unavailable");
        expect(admission.omittedFindings).toBe(0);
        const findings = admission.findings as readonly Record<string, unknown>[];
        expect(findings[0], entry.label).toMatchObject({
          kind: entry.expectedKind,
          code: "verify.gates.unavailable",
          status: "unavailable",
        });
        expect(String(findings[0]?.detail)).toContain("unavailable");
        for (const text of stringsOf(admission)) {
          expect([...text].length).toBeLessThanOrEqual(120);
          expect(text).not.toContain("/home/synthetic-gh657-lifecycle-secret");
          expect(text).not.toContain("hidden-secret-value");
          expect(text).not.toContain("could not be read");
        }
        expect(env.counters.readAdmission).toBe(1);
        gh657ExpectZero(env, temp.hostRoot, markerPathOf(temp.projectRoot, "GH-657"));
      } finally {
        temp.dispose();
      }
    }
  }, 30_000);
});

describe("GH-667 systemic base-failure pre-slot admission", () => {
  const NOW_MS = Date.parse("2026-12-26T10:00:00.000Z");
  const NOW_ISO = "2026-12-26T10:00:00.000Z";
  const SHA = "a".repeat(40);
  const OTHER_SHA = "b".repeat(40);
  const REPO = "repo-clone-key";
  const CANDIDATE_ISO = "2026-12-26T09:59:00.000Z";

  const entryFixture = (
    checks: readonly string[] = ["tests"],
    overrides: Partial<SystemicBaseFailureEntry> = {},
  ): SystemicBaseFailureEntry => {
    const integrationSha = overrides.integrationSha ?? SHA;
    const classifiedAt = overrides.classifiedAt ?? "2026-12-26T08:00:00.000Z";
    return {
      repository: overrides.repository ?? REPO,
      integrationSha,
      checks: overrides.checks ?? [...checks],
      evidence: overrides.evidence ?? {
        kind: "integration-base-observation",
        baseSha: integrationSha,
        observedAt: classifiedAt,
      },
      ...(overrides.fixRef === undefined ? {} : { fixRef: overrides.fixRef }),
      classifiedAt,
      expiresAt:
        overrides.expiresAt ?? new Date(Date.parse(classifiedAt) + 86_400_000).toISOString(),
    };
  };

  const lookupFixture = (
    entries: readonly SystemicBaseFailureEntry[],
    overrides: {
      readonly repository?: string;
      readonly integrationSha?: string;
      readonly schemaId?: string;
    } = {},
  ): SystemicBaseFailureLookup => ({
    status: "read",
    repository: overrides.repository ?? REPO,
    integrationSha: overrides.integrationSha ?? SHA,
    record: {
      schemaId: (overrides.schemaId ??
        SYSTEMIC_BASE_FAILURE_SCHEMA_ID) as typeof SYSTEMIC_BASE_FAILURE_SCHEMA_ID,
      entries: [...entries],
    },
  });

  const confirmed = (
    overrides: Partial<
      Extract<SystemicCandidateConfirmation, { readonly status: "confirmed" }>
    > = {},
  ): SystemicCandidateConfirmation => ({
    status: "confirmed",
    checks: ["tests"],
    source: "same-candidate-evidence",
    observedAt: CANDIDATE_ISO,
    ...overrides,
  });

  const observationFixture = (
    checks: readonly string[] = ["tests"],
  ): SystemicBaseFailureEvidenceObservation => ({
    repository: REPO,
    integrationSha: SHA,
    checks: [...checks],
    evidence: {
      kind: "integration-base-observation",
      baseSha: SHA,
      observedAt: "2026-12-26T08:00:00.000Z",
      repository: REPO,
      checks: [...checks],
      complete: true,
      available: true,
      evidenceStatus: "observed",
    },
  });

  const admissionFacts = (): VerifyGatesAdmissionFacts => ({
    head: { status: "resolved", headSha: SHA, treeDigest: "1".repeat(40) },
    paths: { status: "read", blocking: [], warnings: [] },
    evidence: {
      status: "read",
      obligations: [
        {
          proofId: "PROOF-01",
          criterion: "AC-01",
          requiredForMerge: true,
          status: "PASS",
          fresh: true,
          staleReasons: [],
          evidence: "ev-0123456789abcdef",
          evidenceAvailable: true,
        },
      ],
    },
  });

  type SysCounters = {
    readAdmission: number;
    lookup: number;
    confirm: number;
    readBaseEvidence: number;
    record: number;
    markerAcquire: number;
    slotAcquire: number;
    slotRelease: number;
    sleep: number;
    waitLines: number;
    runAggregate: number;
    capsule: number;
    recordRun: number;
    recordDiagnostics: number;
  };

  const makeSysRuntime = (input: {
    readonly label: string;
    readonly port?: false;
    readonly lookup?: (
      changeRef: string,
    ) => Promise<SystemicBaseFailureLookup> | SystemicBaseFailureLookup;
    readonly confirm?: (
      match: SystemicBaseFailureEntry,
    ) => Promise<SystemicCandidateConfirmation> | SystemicCandidateConfirmation;
    readonly readBaseEvidence?: (
      changeRef: string,
      query: {
        readonly repository: string;
        readonly integrationSha: string;
        readonly checks: readonly string[];
      },
    ) =>
      | Promise<SystemicBaseFailureEvidenceObservation | undefined>
      | SystemicBaseFailureEvidenceObservation
      | undefined;
    readonly record?: (entry: SystemicBaseFailureEntry) => void | Promise<void>;
    readonly run?: () => Promise<VerifyGatesAggregateRun>;
    readonly redactDiagnostics?: (text: string) => string;
  }): {
    readonly runtime: VerifyCommandRuntime;
    readonly counters: SysCounters;
    readonly requests: CapsuleProducerRequest[];
    readonly sequence: string[];
    readonly recorded: SystemicBaseFailureEntry[];
    readonly hostRoot: string;
    readonly projectRoot: string;
    readonly dispose: () => void;
  } => {
    const root = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", `gh-667-sys-${input.label}-`));
    const hostRoot = join(root, "host");
    const projectRoot = join(root, "project");
    const counters: SysCounters = {
      readAdmission: 0,
      lookup: 0,
      confirm: 0,
      readBaseEvidence: 0,
      record: 0,
      markerAcquire: 0,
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
    const sequence: string[] = [];
    const recorded: SystemicBaseFailureEntry[] = [];
    const store = createGateBatterySlotStore({
      hostRoot,
      pid: 6679,
      isAlive: () => true,
    });
    const guard = createVerifyGatesBatteryGuard({
      projectRoot,
      nowMs: () => NOW_MS,
    });
    const batteryGuard: VerifyGatesBatteryGuard = {
      acquire: (request) => {
        counters.markerAcquire += 1;
        sequence.push("marker");
        return guard.acquire(request);
      },
    };
    const systemicBaseClassification: SystemicBaseClassificationPort | undefined =
      input.port === false
        ? undefined
        : {
            lookup: async (changeRef) => {
              counters.lookup += 1;
              sequence.push("lookup");
              if (input.lookup !== undefined) return await input.lookup(changeRef);
              return lookupFixture([entryFixture(["tests"], { fixRef: "GH-651" })]);
            },
            confirm: async (match) => {
              counters.confirm += 1;
              sequence.push("confirm");
              if (input.confirm !== undefined) return await input.confirm(match);
              return confirmed();
            },
            readBaseEvidence: async (changeRef, query) => {
              counters.readBaseEvidence += 1;
              if (input.readBaseEvidence !== undefined) {
                return await input.readBaseEvidence(changeRef, query);
              }
              return undefined;
            },
            record: async (entry) => {
              counters.record += 1;
              recorded.push(entry);
              if (input.record !== undefined) await input.record(entry);
            },
          };
    const base = combinedRuntime();
    const gates = base.gates;
    if (gates === undefined) throw new Error("combined runtime is missing the gates member");
    const runtime: VerifyCommandRuntime = {
      ...base,
      gates: {
        ...gates,
        batteryGuard,
        qualityGates: {
          readAggregateCommand: () => ({
            ok: true as const,
            file: "bun",
            args: ["run", "check"],
            cwd: ".",
          }),
          runAggregate: async () => {
            counters.runAggregate += 1;
            sequence.push("aggregate");
            return input.run === undefined ? gh582PassingRun() : await input.run();
          },
          readLocalSuites: () => ["tests"],
          readHeadSha: async () => SHA,
          readAdmission: async () => {
            counters.readAdmission += 1;
            sequence.push("admission");
            return admissionFacts();
          },
          ...(input.redactDiagnostics === undefined
            ? {}
            : { redactDiagnostics: input.redactDiagnostics }),
          capsule: {
            append: (request) => {
              counters.capsule += 1;
              requests.push(request);
              return {
                ok: true,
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
            acquire: (request) => {
              counters.slotAcquire += 1;
              sequence.push("slot");
              return store.acquire(request);
            },
            release: (lease) => {
              counters.slotRelease += 1;
              store.release(lease);
            },
          },
          writeWaitLine: () => {
            counters.waitLines += 1;
          },
          nowMs: () => NOW_MS,
          sleep: async () => {
            counters.sleep += 1;
          },
          ...(systemicBaseClassification === undefined ? {} : { systemicBaseClassification }),
        },
      },
    };
    return {
      runtime,
      counters,
      requests,
      sequence,
      recorded,
      hostRoot,
      projectRoot,
      dispose: () => rmSync(root, { recursive: true, force: true }),
    };
  };

  const systemicDetailOf = (result: Run): Record<string, unknown> | undefined => {
    const detail = result.envelope?.detail as
      | { readonly report?: { readonly systemicBaseFailure?: Record<string, unknown> } }
      | undefined;
    return detail?.report?.systemicBaseFailure;
  };

  const slotFilesOf = (hostRoot: string): readonly string[] => {
    try {
      return readdirSync(join(hostRoot, "gate-battery-slots"));
    } catch {
      return [];
    }
  };

  test("PROOF-04 a confirmed fresh match refuses pre-slot with zero counters and bounded detail naming checks, SHA, evidence and fixRef", async () => {
    const env = makeSysRuntime({
      label: "confirmed-refusal",
      lookup: async () => lookupFixture([entryFixture(["tests"], { fixRef: "GH-651" })]),
      confirm: async () => confirmed(),
    });
    try {
      const result = await runVerify(env.runtime, ["gates", "GH-667", "--quality-gates"]);
      expect(result.exitCode).toBe(1);
      expect(errorOf(result).code).toBe("verify.gates.failed");
      expect(result.envelope?.data).toBeUndefined();
      const error = errorOf(result);
      const summary = String(error.summary);
      expect(summary).toContain("tests");
      expect(summary).toContain(SHA);
      expect(summary).toMatch(/integration-base-observation|evidence/iu);
      expect(summary).toContain("GH-651");
      expect(summary).toContain("verify gates GH-667 --quality-gates");
      const detail = systemicDetailOf(result);
      expect(detail).toBeDefined();
      expect(detail?.integrationSha).toBe(SHA);
      expect(detail?.checks).toEqual(["tests"]);
      expect(detail?.evidence).toMatchObject({
        kind: "integration-base-observation",
        baseSha: SHA,
      });
      expect(detail?.fixRef).toBe("GH-651");
      expect(detail?.confirmationSource).toBe("same-candidate-evidence");
      expect(typeof detail?.reason).toBe("string");
      expect(String(detail?.reason)).not.toBe("");
      expect(env.counters.readAdmission).toBe(1);
      expect(env.counters.lookup).toBe(1);
      expect(env.counters.confirm).toBe(1);
      expect(env.counters.readBaseEvidence).toBe(0);
      expect(env.counters.record).toBe(0);
      expect(env.counters.markerAcquire).toBe(0);
      expect(env.counters.slotAcquire).toBe(0);
      expect(env.counters.slotRelease).toBe(0);
      expect(env.counters.sleep).toBe(0);
      expect(env.counters.waitLines).toBe(0);
      expect(env.counters.runAggregate).toBe(0);
      expect(env.counters.capsule).toBe(0);
      expect(env.counters.recordRun).toBe(0);
      expect(env.counters.recordDiagnostics).toBe(0);
      expect(env.requests).toEqual([]);
      expect(slotFilesOf(env.hostRoot)).toEqual([]);
      expect(existsSync(join(env.projectRoot, "gate-batteries", "GH-667.json"))).toBe(false);
      expect(env.sequence.indexOf("admission")).toBeLessThan(env.sequence.indexOf("lookup"));
      expect(env.sequence.indexOf("lookup")).toBeLessThan(env.sequence.indexOf("confirm"));
      expect(env.sequence).not.toContain("marker");
      expect(env.sequence).not.toContain("slot");
      expect(env.sequence).not.toContain("aggregate");
    } finally {
      env.dispose();
    }
  });

  test("PROOF-04 a non-matching lookup performs one lookup, zero confirm calls and zero processes, then runs normal admission", async () => {
    const cases: readonly {
      readonly label: string;
      readonly lookup: () => SystemicBaseFailureLookup;
    }[] = [
      { label: "absent", lookup: () => ({ status: "absent" }) },
      {
        label: "other-sha",
        lookup: () => lookupFixture([entryFixture(["tests"], { integrationSha: OTHER_SHA })]),
      },
      {
        label: "other-repository",
        lookup: () => lookupFixture([entryFixture(["tests"], { repository: "other-repo" })]),
      },
    ];
    for (const item of cases) {
      const env = makeSysRuntime({
        label: `nonmatch-${item.label}`,
        lookup: async () => item.lookup(),
      });
      try {
        const result = await runVerify(env.runtime, ["gates", "GH-667", "--quality-gates"]);
        expect(result.exitCode, item.label).toBe(0);
        expect(systemicDetailOf(result), item.label).toBeUndefined();
        expect(env.counters.lookup, item.label).toBe(1);
        expect(env.counters.confirm, item.label).toBe(0);
        expect(env.counters.markerAcquire, item.label).toBe(1);
        expect(env.counters.slotAcquire, item.label).toBe(1);
        expect(env.counters.runAggregate, item.label).toBe(1);
        expect(env.counters.recordRun, item.label).toBe(1);
        expect(env.counters.capsule, item.label).toBe(1);
        expect(env.requests, item.label).toHaveLength(1);
      } finally {
        env.dispose();
      }
    }
  });

  test("PROOF-04 an absent port preserves delivered handler behavior", async () => {
    const env = makeSysRuntime({ label: "absent-port", port: false });
    try {
      const result = await runVerify(env.runtime, ["gates", "GH-667", "--quality-gates"]);
      expect(result.exitCode).toBe(0);
      expect(systemicDetailOf(result)).toBeUndefined();
      const data = result.envelope?.data as Record<string, unknown> | undefined;
      expect(data?.mode).toBe("quality-gates");
      expect(env.counters.readAdmission).toBe(3);
      expect(env.counters.lookup).toBe(0);
      expect(env.counters.confirm).toBe(0);
      expect(env.counters.markerAcquire).toBe(1);
      expect(env.counters.slotAcquire).toBe(1);
      expect(env.counters.runAggregate).toBe(1);
      expect(env.counters.capsule).toBe(1);
      expect(env.requests).toHaveLength(1);
    } finally {
      env.dispose();
    }
  });

  test("PROOF-08 fix-lane, changed-base, expired, new-cause, cleared/ambiguous/unavailable and storage failures run normal full verification", async () => {
    const failRun = async (): Promise<VerifyGatesAggregateRun> => ({
      stdout: "1 fail\n0 pass\n",
      stderr: "",
      status: 1,
      timedOut: false,
    });
    const cases: readonly {
      readonly label: string;
      readonly input: Parameters<typeof makeSysRuntime>[0];
      readonly expectedExit: number;
      readonly expectConfirm: number;
      readonly expectRecord: number;
    }[] = [
      {
        label: "fix-lane-cleared",
        input: {
          label: "fix-lane-cleared",
          lookup: async () => lookupFixture([entryFixture(["tests"], { fixRef: "GH-667" })]),
          confirm: async () => ({ status: "cleared" }),
          readBaseEvidence: async () => observationFixture(["tests"]),
        },
        expectedExit: 0,
        expectConfirm: 1,
        expectRecord: 0,
      },
      {
        label: "changed-base",
        input: {
          label: "changed-base",
          lookup: async () =>
            lookupFixture([entryFixture(["tests"], { integrationSha: OTHER_SHA })]),
        },
        expectedExit: 0,
        expectConfirm: 0,
        expectRecord: 0,
      },
      {
        label: "expired",
        input: {
          label: "expired",
          lookup: async () =>
            lookupFixture([
              entryFixture(["tests"], {
                classifiedAt: "2026-12-25T08:00:00.000Z",
                expiresAt: "2026-12-26T09:00:00.000Z",
              }),
            ]),
        },
        expectedExit: 0,
        expectConfirm: 0,
        expectRecord: 0,
      },
      {
        label: "new-cause",
        input: {
          label: "new-cause",
          lookup: async () => lookupFixture([entryFixture(["lint"])]),
          confirm: async () => ({ status: "cleared" }),
        },
        expectedExit: 0,
        expectConfirm: 1,
        expectRecord: 0,
      },
      {
        label: "ambiguous",
        input: {
          label: "ambiguous",
          confirm: async () => ({ status: "ambiguous", detail: "pending" }),
        },
        expectedExit: 0,
        expectConfirm: 1,
        expectRecord: 0,
      },
      {
        label: "unavailable-confirmation",
        input: {
          label: "unavailable-confirmation",
          confirm: async () => ({ status: "unavailable", detail: "probe timed out" }),
        },
        expectedExit: 0,
        expectConfirm: 1,
        expectRecord: 0,
      },
      {
        label: "lookup-throws",
        input: {
          label: "lookup-throws",
          lookup: async () => {
            throw new Error("storage read failed");
          },
        },
        expectedExit: 0,
        expectConfirm: 0,
        expectRecord: 0,
      },
      {
        label: "lookup-unavailable",
        input: {
          label: "lookup-unavailable",
          lookup: async () => ({ status: "unavailable", detail: "record corrupt" }),
        },
        expectedExit: 0,
        expectConfirm: 0,
        expectRecord: 0,
      },
      {
        label: "malformed-storage",
        input: {
          label: "malformed-storage",
          lookup: async () =>
            lookupFixture([entryFixture(["tests"])], { schemaId: "delivery.other.v1" }),
        },
        expectedExit: 0,
        expectConfirm: 0,
        expectRecord: 0,
      },
      {
        label: "oversized-storage",
        input: {
          label: "oversized-storage",
          lookup: async () => ({ status: "unavailable", detail: "record content exceeds cap" }),
        },
        expectedExit: 0,
        expectConfirm: 0,
        expectRecord: 0,
      },
      {
        label: "failed-run-record-refusal",
        input: {
          label: "failed-run-record-refusal",
          lookup: async () => ({ status: "absent" }),
          run: failRun,
          readBaseEvidence: async () => observationFixture(["tests"]),
          record: () => {
            throw new Error("classification record lock is busy");
          },
        },
        expectedExit: 1,
        expectConfirm: 0,
        expectRecord: 1,
      },
    ];
    for (const item of cases) {
      const env = makeSysRuntime(item.input);
      try {
        const result = await runVerify(env.runtime, ["gates", "GH-667", "--quality-gates"]);
        expect(result.exitCode, item.label).toBe(item.expectedExit);
        expect(systemicDetailOf(result), item.label).toBeUndefined();
        expect(env.counters.readAdmission, item.label).toBe(3);
        expect(env.counters.markerAcquire, item.label).toBe(1);
        expect(env.counters.slotAcquire, item.label).toBe(1);
        expect(env.counters.runAggregate, item.label).toBe(1);
        expect(env.counters.capsule, item.label).toBe(1);
        expect(env.requests, item.label).toHaveLength(1);
        expect(env.counters.confirm, item.label).toBe(item.expectConfirm);
        expect(env.counters.record, item.label).toBe(item.expectRecord);
        if (item.label === "failed-run-record-refusal") {
          expect(errorOf(result).code).toBe("verify.gates.failed");
          expect(String(errorOf(result).summary)).toContain("exited 1");
          expect(env.recorded).toHaveLength(1);
          expect(env.recorded[0]).toMatchObject({
            repository: REPO,
            integrationSha: SHA,
            checks: ["tests"],
            evidence: {
              kind: "integration-base-observation",
              baseSha: SHA,
            },
          });
        } else {
          expect(env.counters.recordRun, item.label).toBe(1);
        }
      } finally {
        env.dispose();
      }
    }
  });
});

/* ------------------------------------------------------------------------- */
/* GH-593 TC-04 gate and declared-step spans for verify gates, gate-run and   */
/* quality-gates.                                                             */
/* ------------------------------------------------------------------------- */

describe("GH-593 TC-04 gate paths record bounded gate and child spans with no raw argv", () => {
  const HEAD_SHA = "e".repeat(40);
  const BASE_SHA = "f".repeat(40);
  const FORBIDDEN_KEY =
    /^(?:pid|argv|args|command|env|environment|prompt|transcript|diff|credential|credentials)$/u;
  type CollectedSpan = {
    readonly schemaVersion: string;
    readonly spanId: string;
    readonly kind: string;
    readonly changeRef: string;
    readonly gateId?: string;
    readonly headSha?: string;
    readonly tier?: string;
    readonly parentSpanId?: string;
    readonly stepId?: string;
    readonly startedAtMs: number;
    readonly endedAtMs?: number;
    readonly status: string;
  };
  const recorderHarness = (options: { readonly failing?: boolean } = {}) => {
    const spans: CollectedSpan[] = [];
    let tick = 1000;
    return {
      spans,
      recorder: {
        record: (span: CollectedSpan) => {
          if (options.failing) throw new Error("resource sink failed");
          if (span.schemaVersion === "delivery.resource.span.v1") spans.push(span);
        },
        nowMs: () => {
          if (options.failing) throw new Error("resource clock failed");
          tick += 5;
          return tick;
        },
      },
    };
  };
  const expectBounded = (
    spans: readonly CollectedSpan[],
    gateId: string,
    stepIds: readonly string[],
  ) => {
    const gate = spans.find((span) => span.kind === "gate");
    expect(gate).toBeDefined();
    if (gate === undefined) return;
    expect(gate).toMatchObject({
      schemaVersion: "delivery.resource.span.v1",
      kind: "gate",
      gateId,
      status: "closed",
    });
    expect(typeof gate.changeRef).toBe("string");
    expect(gate.changeRef.length).toBeGreaterThan(0);
    expect(Number.isFinite(gate.startedAtMs)).toBe(true);
    expect(gate.endedAtMs).toBeGreaterThanOrEqual(gate.startedAtMs);
    const children = spans.filter((span) => span.kind === "gate-step");
    expect(children).toHaveLength(stepIds.length);
    expect(children.map((child) => child.stepId)).toEqual([...stepIds]);
    for (const child of children) {
      expect(child).toMatchObject({
        kind: "gate-step",
        gateId,
        parentSpanId: gate.spanId,
        status: "closed",
      });
      expect(child.changeRef).toBe(gate.changeRef);
      expect(Number.isFinite(child.startedAtMs)).toBe(true);
      expect(child.endedAtMs).toBeGreaterThanOrEqual(child.startedAtMs);
      expect(Object.keys(child).some((key) => FORBIDDEN_KEY.test(key))).toBe(false);
    }
    const serialized = JSON.stringify(spans);
    expect(serialized).not.toContain('"argv"');
    expect(serialized).not.toContain('"pid"');
    expect(serialized).not.toContain('"prompt"');
    expect(serialized).not.toContain("pnpm");
    expect(serialized).not.toContain("bun run check");
  };

  test("verify gates merge path records one gate span and a child per declared battery entry", async () => {
    const { spans, recorder } = recorderHarness();
    const base = combinedRuntime();
    const gateSet = base.gates?.readGateSet();
    expect(gateSet?.ok).toBe(true);
    const declaredStepIds =
      gateSet?.ok === true ? gateSet.value.batteryEntries.map((entry) => entry.id) : [];
    expect(declaredStepIds.length).toBeGreaterThan(0);
    const result = await runVerify(withGateOverrides({ resourceRecorder: recorder }, base), [
      "gates",
      "GH-178",
    ]);
    expect(result.exitCode).toBe(0);
    expectBounded(spans, "verify-gates", declaredStepIds);
    const gate = spans.find((span) => span.kind === "gate");
    expect(gate?.changeRef).toBe("GH-178");
    expect((gate?.headSha ?? "").length).toBeGreaterThan(0);
  }, 30_000);

  test("gate-run records one gate span plus a closed child per declared fast step", async () => {
    const { spans, recorder } = recorderHarness();
    const folder = "doc/changes/2026-12/2026-12-22--GH-593--opt-in-resource-accounting";
    const treeEntry = (path: string): ProductTreeEntry => ({
      path,
      mode: "100644",
      type: "blob",
      blobSha: "d".repeat(40),
    });
    const treeEntries = [
      treeEntry(`${folder}/chg-GH-593-contract.yaml`),
      treeEntry("package.json"),
    ];
    const tree: TreeReadPort = {
      readTree: async () => ({ ok: true, entries: treeEntries, truncated: false }),
    };
    const spawned: string[][] = [];
    const ports: GateRunPorts = {
      readHead: () => HEAD_SHA,
      readMergeBase: () => BASE_SHA,
      readTree: tree,
      readToolchainPins: () => ({
        bunVersion: "1.4.4",
        packageManager: "pnpm@10.18.3",
        lockfileSha: "c".repeat(64),
      }),
      readDirtyPaths: () => [],
      readRecordedOutcomes: () => [],
      readTiers: () => ({ fast: [...FAST_TIER_STEP_IDS], full: [...GATE_CHAIN_STEP_IDS] }),
      readEvidencePaths: () => [],
      isCommittedDirectory: () => true,
      changeFolderOf: () => folder,
      appendOutcome: {
        append: (request) => ({
          ok: true,
          appended: true,
          sequence: 1,
          eventKey: request.eventKey,
        }),
      },
      spawnStep: (argv) => {
        spawned.push([...argv]);
        return { exitCode: 0 };
      },
      resourceRecorder: recorder,
    };
    const result = await runGateRun(
      { changeRef: "GH-593", tier: "fast", headSha: HEAD_SHA },
      ports,
    );
    expect(result.ok).toBe(true);
    expect(spawned).toHaveLength(FAST_TIER_STEP_IDS.length);
    expectBounded(spans, "gate-run", [...FAST_TIER_STEP_IDS]);
    const gate = spans.find((span) => span.kind === "gate");
    expect(gate).toMatchObject({
      gateId: "gate-run",
      changeRef: "GH-593",
      headSha: HEAD_SHA,
      tier: "fast",
    });
  }, 30_000);

  test("quality-gates records one gate span plus a child per finished declared step", async () => {
    const { spans, recorder } = recorderHarness();
    const runtime = withGateOverrides({
      resourceRecorder: recorder,
      qualityGates: {
        readAggregateCommand: () => ({
          ok: true as const,
          file: "bun",
          args: ["run", "check"],
          cwd: ".",
          steps: ["lint", "typecheck"],
        }),
        runAggregate: async () => ({
          stdout: "",
          stderr: "",
          status: 0,
          timedOut: false,
          finishedSteps: [
            { step: "lint", verdict: "pass" as const },
            { step: "typecheck", verdict: "pass" as const },
          ],
        }),
        readLocalSuites: () => ["tests"],
        readHeadSha: async () => HEAD_SHA,
      },
    });
    const result = await runVerify(runtime, ["gates", "GH-438", "--quality-gates"]);
    expect(result.exitCode).toBe(0);
    expectBounded(spans, "quality-gates", ["lint", "typecheck"]);
    const gate = spans.find((span) => span.kind === "gate");
    expect(gate).toMatchObject({
      gateId: "quality-gates",
      changeRef: "GH-438",
      headSha: HEAD_SHA,
    });
  }, 30_000);

  test("throwing recorder and clock seams never change merge or quality-gate outcomes", async () => {
    const baselineMerge = await runVerify(combinedRuntime(), ["gates", "GH-178"]);
    const failingMergeRecorder = recorderHarness({ failing: true });
    const failedMerge = await runVerify(
      withGateOverrides({ resourceRecorder: failingMergeRecorder.recorder }),
      ["gates", "GH-178"],
    );
    expect(failedMerge.exitCode).toBe(baselineMerge.exitCode);
    expect(failedMerge.stdout).toBe(baselineMerge.stdout);
    expect(failingMergeRecorder.spans).toEqual([]);

    const qualityFor = (
      recorder: ReturnType<typeof recorderHarness>["recorder"] | undefined,
    ): VerifyCommandRuntime =>
      withGateOverrides({
        ...(recorder === undefined ? {} : { resourceRecorder: recorder }),
        qualityGates: {
          readAggregateCommand: () => ({
            ok: true as const,
            file: "bun",
            args: ["run", "check"],
            cwd: ".",
            steps: ["lint"],
          }),
          runAggregate: async () => ({
            stdout: "",
            stderr: "",
            status: 0,
            timedOut: false,
            finishedSteps: [{ step: "lint", verdict: "pass" as const }],
          }),
          readLocalSuites: () => ["tests"],
          readHeadSha: async () => HEAD_SHA,
        },
      });
    const baselineQuality = await runVerify(qualityFor(undefined), [
      "gates",
      "GH-438",
      "--quality-gates",
    ]);
    const failingQuality = recorderHarness({ failing: true });
    const failedQuality = await runVerify(qualityFor(failingQuality.recorder), [
      "gates",
      "GH-438",
      "--quality-gates",
    ]);
    expect(failedQuality.exitCode).toBe(baselineQuality.exitCode);
    expect(failedQuality.stdout).toBe(baselineQuality.stdout);
    expect(failingQuality.spans).toEqual([]);
  }, 30_000);
});

describe("GH-593 RFIND-28 production CLI gate sampling composition", () => {
  const HEAD_SHA = "e".repeat(40);
  const BASE_SHA = "f".repeat(40);
  const FORBIDDEN_KEY =
    /^(?:pid|argv|args|command|env|environment|prompt|transcript|diff|credential|credentials)$/u;
  const settings = () => {
    const resolved = resolveResourceConfig({
      resources: { enabled: true, sampleIntervalMs: 5 },
    });
    if (!resolved.ok) throw new Error("fixture resources did not resolve");
    return resolved.settings;
  };
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  test("the production recorder samples quality-gates and gate-run active spans and joins per-step and gate aggregate facts without shared", async () => {
    mkdirSync(join(process.cwd(), "tmp/tmpdir"), { recursive: true });
    const root = mkdtempSync(join(process.cwd(), "tmp/tmpdir/gh593-rfind28-recorder-"));
    try {
      const recorder = createProductionGateResourceRecorderFor({
        stateDirectory: root,
        settings: settings(),
        nowMs: () => Date.now(),
      });
      const runtime = withGateOverrides({
        resourceRecorder: recorder,
        qualityGates: {
          readAggregateCommand: () => ({
            ok: true as const,
            file: "bun",
            args: ["run", "check"],
            cwd: ".",
            steps: ["lint", "typecheck"],
          }),
          runAggregate: async () => {
            await wait(120);
            return {
              stdout: "",
              stderr: "",
              status: 0,
              timedOut: false,
              finishedSteps: [
                { step: "lint", verdict: "pass" as const },
                { step: "typecheck", verdict: "pass" as const },
              ],
            };
          },
          readLocalSuites: () => ["tests"],
          readHeadSha: async () => HEAD_SHA,
        },
      });
      const quality = await runVerify(runtime, ["gates", "GH-438", "--quality-gates"]);
      expect(quality.exitCode).toBe(0);
      const qualityRead = createNodeResourceAccountingStore(root, "GH-438").read();
      expect(qualityRead.ok).toBe(true);
      if (!qualityRead.ok) return;
      const qualitySpans = qualityRead.records.filter(
        (record) => record.schemaVersion === RESOURCE_SPAN_SCHEMA_ID,
      ) as ResourceSpanRecord[];
      const qualitySamples = qualityRead.records.filter(
        (record) => record.schemaVersion === RESOURCE_SAMPLE_SCHEMA_ID,
      ) as ResourceSampleRecord[];
      const qualityGate = qualitySpans.find((span) => span.kind === "gate");
      expect(qualityGate).toMatchObject({
        gateId: "quality-gates",
        changeRef: "GH-438",
        headSha: HEAD_SHA,
        status: "closed",
      });
      expect(qualitySpans.filter((span) => span.kind === "gate-step")).toHaveLength(2);
      expect(qualitySamples.length).toBeGreaterThan(0);
      for (const sample of qualitySamples) {
        expect(sample.intervalStartMs).toBeGreaterThanOrEqual(qualityGate?.startedAtMs ?? 0);
        expect(sample.intervalEndMs).toBeLessThanOrEqual(qualityGate?.endedAtMs ?? 0);
        expect(sample.intervalEndMs).toBeGreaterThan(sample.intervalStartMs);
      }
      const qualityJoined = joinResourceSamples(qualitySpans, qualitySamples);
      expect(
        qualityJoined.find((entry) => entry.span.spanId === qualityGate?.spanId),
      ).toMatchObject({ coverage: "complete", status: "measured" });
      expect(qualityJoined.some((entry) => entry.coverage === "shared")).toBe(false);
      expect(Object.keys(qualityGate ?? {}).some((key) => FORBIDDEN_KEY.test(key))).toBe(false);

      const folder = "doc/changes/2026-12/2026-12-22--GH-593--opt-in-resource-accounting";
      const treeEntry = (path: string): ProductTreeEntry => ({
        path,
        mode: "100644",
        type: "blob",
        blobSha: "d".repeat(40),
      });
      const tree: TreeReadPort = {
        readTree: async () => ({
          ok: true,
          entries: [treeEntry(`${folder}/chg-GH-593-contract.yaml`), treeEntry("package.json")],
          truncated: false,
        }),
      };
      const ports: GateRunPorts = {
        readHead: () => HEAD_SHA,
        readMergeBase: () => BASE_SHA,
        readTree: tree,
        readToolchainPins: () => ({
          bunVersion: "1.4.4",
          packageManager: "pnpm@10.18.3",
          lockfileSha: "c".repeat(64),
        }),
        readDirtyPaths: () => [],
        readRecordedOutcomes: () => [],
        readTiers: () => ({ fast: [...FAST_TIER_STEP_IDS], full: [...GATE_CHAIN_STEP_IDS] }),
        readEvidencePaths: () => [],
        isCommittedDirectory: () => true,
        changeFolderOf: () => folder,
        appendOutcome: {
          append: (request) => ({
            ok: true,
            appended: true,
            sequence: 1,
            eventKey: request.eventKey,
          }),
        },
        spawnStep: async () => {
          await wait(60);
          return { exitCode: 0 };
        },
        resourceRecorder: recorder,
      };
      const gateRun = await runGateRun(
        { changeRef: "GH-593", tier: "fast", headSha: HEAD_SHA },
        ports,
      );
      expect(gateRun.ok).toBe(true);
      const runRead = createNodeResourceAccountingStore(root, "GH-593").read();
      expect(runRead.ok).toBe(true);
      if (!runRead.ok) return;
      const runSpans = runRead.records.filter(
        (record) => record.schemaVersion === RESOURCE_SPAN_SCHEMA_ID,
      ) as ResourceSpanRecord[];
      const runSamples = runRead.records.filter(
        (record) => record.schemaVersion === RESOURCE_SAMPLE_SCHEMA_ID,
      ) as ResourceSampleRecord[];
      expect(runSpans).toHaveLength(FAST_TIER_STEP_IDS.length + 1);
      expect(runSamples.length).toBeGreaterThan(0);
      const runJoined = joinResourceSamples(runSpans, runSamples);
      const runGate = runJoined.find((entry) => entry.span.kind === "gate");
      expect(runGate).toMatchObject({ coverage: "complete", status: "measured" });
      expect(runGate?.facts).toBeDefined();
      let childCpuTotal = 0;
      for (const child of runJoined.filter((entry) => entry.span.kind === "gate-step")) {
        expect(child).toMatchObject({ coverage: "complete", status: "measured" });
        expect(child.facts).toBeDefined();
        childCpuTotal += child.facts?.cpuTimeDeltaMs ?? 0;
      }
      expect(runJoined.some((entry) => entry.coverage === "shared")).toBe(false);
      expect(runGate?.facts?.cpuTimeDeltaMs ?? 0).toBeGreaterThanOrEqual(childCpuTotal);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);
});

describe("GH-593 TC-04 nested gate and step resource attribution", () => {
  const span = (overrides: Partial<Parameters<typeof buildResourceSpanRecord>[0]>) =>
    buildResourceSpanRecord({
      spanId: "span",
      kind: "gate-step",
      changeRef: "GH-593",
      gateId: "gate-run",
      startedAtMs: 0,
      endedAtMs: 1000,
      ...overrides,
    });
  const sample = (start: number, end: number, cpu: number, memory: number) =>
    buildResourceSampleRecord({
      intervalStartMs: start,
      intervalEndMs: end,
      cpuTimeDeltaMs: cpu,
      memoryUsedBytes: memory,
    });

  test("gate and step spans attribute to the deepest leaf and gate facts aggregate without double counting", () => {
    const gate = span({ spanId: "gate", kind: "gate", startedAtMs: 0, endedAtMs: 3000 });
    const first = span({
      spanId: "step-1",
      stepId: "lint",
      parentSpanId: "gate",
      startedAtMs: 0,
      endedAtMs: 1000,
    });
    const second = span({
      spanId: "step-2",
      stepId: "typecheck",
      parentSpanId: "gate",
      startedAtMs: 1000,
      endedAtMs: 2000,
    });
    const joined = joinResourceSamples(
      [gate, first, second],
      [sample(0, 1000, 1, 10), sample(1000, 2000, 2, 20), sample(2000, 3000, 3, 30)],
    );
    expect(joined.find((entry) => entry.span.spanId === "gate")).toMatchObject({
      coverage: "complete",
      status: "measured",
      facts: { cpuTimeDeltaMs: 6, memoryUsedBytes: 60 },
    });
    expect(joined.find((entry) => entry.span.spanId === "step-1")).toMatchObject({
      coverage: "complete",
      status: "measured",
      facts: { cpuTimeDeltaMs: 1, memoryUsedBytes: 10 },
    });
    expect(joined.find((entry) => entry.span.spanId === "step-2")).toMatchObject({
      coverage: "complete",
      status: "measured",
      facts: { cpuTimeDeltaMs: 2, memoryUsedBytes: 20 },
    });
  }, 30_000);

  test("sibling, two-gate and worker-plus-gate overlaps are shared; cap and unclosed bounds stay honest", () => {
    const siblings = [
      span({ spanId: "a", startedAtMs: 0, endedAtMs: 2000 }),
      span({ spanId: "b", startedAtMs: 1000, endedAtMs: 3000 }),
    ];
    for (const entry of joinResourceSamples(siblings, [sample(1200, 1800, 4, 40)])) {
      expect(entry.coverage).toBe("shared");
      expect(entry.status).toBe("shared");
      expect(entry.facts).toBeUndefined();
    }
    const twoGates = [
      span({ spanId: "gate-a", kind: "gate", startedAtMs: 0, endedAtMs: 2000 }),
      span({
        spanId: "gate-b",
        kind: "gate",
        gateId: "battery",
        startedAtMs: 1000,
        endedAtMs: 3000,
      }),
    ];
    for (const entry of joinResourceSamples(twoGates, [sample(1200, 1800, 5, 50)])) {
      expect(entry.coverage).toBe("shared");
      expect(entry.facts).toBeUndefined();
    }
    const workerAndGate = [
      span({
        spanId: "worker",
        kind: "worker",
        gateId: undefined,
        startedAtMs: 0,
        endedAtMs: 2000,
      }),
      span({ spanId: "gate", kind: "gate", startedAtMs: 500, endedAtMs: 2500 }),
    ];
    for (const entry of joinResourceSamples(workerAndGate, [sample(800, 1200, 6, 60)])) {
      expect(entry.coverage).toBe("shared");
      expect(entry.facts).toBeUndefined();
    }
    const capped = [
      span({ spanId: "reported", startedAtMs: 0, endedAtMs: 500_000 }),
      ...Array.from({ length: 50 }, (_, index) =>
        span({
          spanId: `middle-${String(index)}`,
          startedAtMs: 1000 + index * 100,
          endedAtMs: 1005 + index * 100,
        }),
      ),
      span({ spanId: "hidden", startedAtMs: 100_000, endedAtMs: 101_000 }),
    ];
    const report = buildResourceReport({
      ref: "GH-593",
      spans: capped,
      samples: [sample(100_000, 101_000, 8, 80)],
    });
    expect(report.state).toBe("present");
    if (report.state !== "present") return;
    expect(report.rows).toHaveLength(50);
    expect(report.truncated).toBe(true);
    expect(report.rows.find((row) => row.spanId === "reported")).toMatchObject({
      coverage: "shared",
      status: "shared",
    });
    const unclosed = span({
      spanId: "unclosed",
      kind: "worker",
      gateId: undefined,
      startedAtMs: 0,
      endedAtMs: undefined,
      status: "unclosed",
    });
    const later = span({ spanId: "later", kind: "gate", startedAtMs: 5000, endedAtMs: 6000 });
    const joined = joinResourceSamples(
      [unclosed, later],
      [sample(0, 1000, 1, 10), sample(5000, 6000, 2, 20)],
    );
    expect(joined.find((entry) => entry.span.spanId === "unclosed")).toMatchObject({
      coverage: "partial",
      status: "partial",
      facts: { cpuTimeDeltaMs: 1, memoryUsedBytes: 10 },
    });
    expect(joined.find((entry) => entry.span.spanId === "later")).toMatchObject({
      coverage: "complete",
      status: "measured",
      facts: { cpuTimeDeltaMs: 2, memoryUsedBytes: 20 },
    });
  }, 30_000);
});

describe("GH-658 durable run identity and run ledger state machine", () => {
  const gh658TempHostRoot = (): string =>
    mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh-658-run-ledger-"));

  type Gh658ScenarioKind = "pass" | "fail" | "timeout";

  const gh658RunScenario = async (input: {
    readonly kind: Gh658ScenarioKind;
    readonly runId: string;
    readonly hostRoot: string;
    readonly holdFirstAttempt: boolean;
  }): Promise<{
    readonly result: Run;
    readonly writes: readonly GateBatteryRunRecord[];
    readonly events: readonly string[];
    readonly recordedDiagnostics: readonly QualityGatesDiagnostics[];
    readonly ledgerRow: (runId: string) => GateBatteryRunRecord | undefined;
    readonly ledgerRows: () => readonly GateBatteryRunRecord[];
    readonly aggregateRunIds: readonly (string | undefined)[];
    readonly slotAcquireRunIds: readonly (string | undefined)[];
  }> => {
    const clock = {
      current: 5_000_000,
      nowMs: () => clock.current,
      sleep: async (ms: number) => {
        clock.current += ms;
      },
    };
    const store = createGateBatterySlotStore({
      hostRoot: input.hostRoot,
      pid: 6580,
      isAlive: () => true,
    });
    const writes: GateBatteryRunRecord[] = [];
    const events: string[] = [];
    const ledger: GateBatteryRunLedgerPort = {
      write: (record) => {
        writes.push(record);
        events.push(
          `write:${record.state}${record.terminalOutcome === undefined ? "" : `:${record.terminalOutcome}`}`,
        );
        store.runLedger.write(record);
      },
      read: (runId) => store.runLedger.read(runId),
      list: () => store.runLedger.list(),
    };
    let attempts = 0;
    const slotAcquireRunIds: (string | undefined)[] = [];
    const gateBatterySlots: GateBatterySlotPort = {
      acquire: (request) => {
        attempts += 1;
        slotAcquireRunIds.push(request.runId);
        events.push(`acquire:${String(attempts)}`);
        if (input.holdFirstAttempt && attempts === 1) {
          return { ok: false, reason: "full", heldBy: ["GH-HELD"] };
        }
        return {
          ok: true,
          slot: "slot-01",
          path: join(input.hostRoot, "slot-01"),
          changeRef: request.changeRef,
          ...(request.runId === undefined ? {} : { runId: request.runId }),
        };
      },
      release: () => {
        events.push("release");
      },
    };
    const recordedDiagnostics: QualityGatesDiagnostics[] = [];
    const aggregateRunIds: (string | undefined)[] = [];
    const base = combinedRuntime({ nowMs: clock.nowMs });
    const gates = base.gates;
    if (gates === undefined) throw new Error("combined runtime is missing the gates member");
    const runtime: Parameters<typeof runVerify>[0] = {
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
          runAggregate: async (_command, options) => {
            aggregateRunIds.push(options.runId);
            events.push(`run:${options.runId ?? ""}`);
            clock.current += 1000;
            if (input.kind === "pass") {
              return {
                stdout: "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n",
                stderr: "",
                status: 0,
                timedOut: false,
              };
            }
            if (input.kind === "fail") {
              return {
                stdout: "tests/behaviour/x.test.ts:\n(fail) suite > case [1ms]\n",
                stderr: "",
                status: 1,
                timedOut: false,
              };
            }
            return { stdout: "", stderr: "", status: 143, timedOut: true };
          },
          recordDiagnostics: (diagnostics) => {
            recordedDiagnostics.push(diagnostics);
          },
          readLocalSuites: () => ["tests"],
          readHeadSha: async () => "a".repeat(40),
          newRunId: () => input.runId,
          gateBatterySlots,
          gateBatteryRunLedger: ledger,
          writeWaitLine: (line) => {
            events.push(`wait-line:${line}`);
          },
          nowMs: clock.nowMs,
          sleep: clock.sleep,
        },
      },
    };
    const result = await runVerify(runtime, ["gates", "GH-658", "--quality-gates"]);
    return {
      result,
      writes,
      events,
      recordedDiagnostics,
      ledgerRow: (runId) => store.runLedger.read(runId),
      ledgerRows: () => store.runLedger.list(),
      aggregateRunIds,
      slotAcquireRunIds,
    };
  };

  const expectSingleTerminal = (
    scenario: Awaited<ReturnType<typeof gh658RunScenario>>,
    expected: "pass" | "fail" | "timeout",
  ): void => {
    expect(scenario.writes.map((record) => record.state)).toEqual([
      "waiting",
      "acquired",
      "running",
      "terminal",
    ]);
    const terminalWrites = scenario.writes.filter((record) => record.state === "terminal");
    expect(terminalWrites).toHaveLength(1);
    expect(terminalWrites[0]?.terminalOutcome).toBe(expected);
  };

  test("a normal pass allocates one run ID before the first wait and joins waiting, acquired, running and one terminal state", async () => {
    const hostRoot = gh658TempHostRoot();
    try {
      const runId = "run-gh658-pass-0001";
      const scenario = await gh658RunScenario({
        kind: "pass",
        runId,
        hostRoot,
        holdFirstAttempt: true,
      });
      expect(scenario.result.exitCode).toBe(0);
      expectSingleTerminal(scenario, "pass");
      expect(scenario.writes.every((record) => record.runId === runId)).toBe(true);
      expect(scenario.writes[0]?.allocatedAtMs).toBe(5_000_000);
      const waitingIndex = scenario.events.indexOf("write:waiting");
      const firstAcquireIndex = scenario.events.findIndex((event) => event.startsWith("acquire:"));
      expect(waitingIndex).toBeGreaterThanOrEqual(0);
      expect(firstAcquireIndex).toBeGreaterThan(waitingIndex);
      expect(scenario.slotAcquireRunIds).toEqual([runId, runId]);
      expect(scenario.aggregateRunIds).toEqual([runId]);
      const terminal = scenario.writes[scenario.writes.length - 1];
      expect(terminal?.slot).toBe("slot-01");
      expect(terminal?.waitedMs).toBe(5000);
      expect(terminal?.elapsedMs).toBe(1000);

      const ledgerFile = join(hostRoot, GATE_BATTERY_RUNS_FILE_NAME);
      const lines = readFileSync(ledgerFile, "utf8").trimEnd().split("\n");
      expect(lines).toHaveLength(1);
      const persisted = JSON.parse(lines[0] ?? "{}") as Record<string, unknown>;
      expect(persisted.schemaId).toBe(GATE_BATTERY_RUN_SCHEMA_ID);
      expect(persisted.runId).toBe(runId);
      expect(persisted.state).toBe("terminal");
      expect(persisted.terminalOutcome).toBe("pass");
      expect(statSync(ledgerFile).mode & 0o777).toBe(0o600);
      expect(scenario.ledgerRow(runId)?.state).toBe("terminal");
      expect(scenario.ledgerRows()).toHaveLength(1);

      expect(scenario.recordedDiagnostics).toHaveLength(1);
      const diagnostics = scenario.recordedDiagnostics[0];
      expect(diagnostics?.runId).toBe(runId);
      expect(diagnostics?.runId).toBe(scenario.ledgerRow(runId)?.runId);
      if (diagnostics === undefined) throw new Error("the recorder wrote no diagnostics");
      const roundTripped = parseQualityGatesDiagnostics(
        serializeQualityGatesDiagnostics(diagnostics),
      );
      expect(roundTripped?.runId).toBe(runId);
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }
  });

  test("a failing aggregate records exactly one terminal fail state under the same run ID and one ledger row", async () => {
    const hostRoot = gh658TempHostRoot();
    try {
      const runId = "run-gh658-fail-0001";
      const scenario = await gh658RunScenario({
        kind: "fail",
        runId,
        hostRoot,
        holdFirstAttempt: false,
      });
      expect(scenario.result.exitCode).toBe(1);
      expectSingleTerminal(scenario, "fail");
      expect(scenario.writes.every((record) => record.runId === runId)).toBe(true);
      expect(scenario.writes.filter((record) => record.state === "terminal")).toHaveLength(1);
      expect(scenario.ledgerRows()).toHaveLength(1);
      expect(scenario.ledgerRow(runId)?.terminalOutcome).toBe("fail");
      expect(scenario.recordedDiagnostics[0]?.runId).toBe(runId);
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }
  });

  test("a timed-out aggregate records exactly one terminal timeout state under the same run ID and one ledger row", async () => {
    const hostRoot = gh658TempHostRoot();
    try {
      const runId = "run-gh658-timeout-0001";
      const scenario = await gh658RunScenario({
        kind: "timeout",
        runId,
        hostRoot,
        holdFirstAttempt: false,
      });
      expect(scenario.result.exitCode).toBe(1);
      expectSingleTerminal(scenario, "timeout");
      expect(scenario.writes.every((record) => record.runId === runId)).toBe(true);
      expect(scenario.writes.filter((record) => record.state === "terminal")).toHaveLength(1);
      expect(scenario.ledgerRows()).toHaveLength(1);
      expect(scenario.ledgerRow(runId)?.terminalOutcome).toBe("timeout");
      expect(scenario.recordedDiagnostics[0]?.runId).toBe(runId);
      expect(scenario.recordedDiagnostics[0]?.state).toBe("timed-out");
    } finally {
      rmSync(hostRoot, { recursive: true, force: true });
    }
  });
});
