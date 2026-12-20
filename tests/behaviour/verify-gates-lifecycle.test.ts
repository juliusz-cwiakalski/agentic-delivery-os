/** TC-VGATES-013..017, 062 — lifecycle finalization from structured evidence. */
import { describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { createGateBatterySlotStore } from "../../packages/adapters/src/file/gate-battery-slots";
import type {
  VerifyGatesAggregateRun,
  VerifyGatesPmNotesRead,
  VerifyGatesRegistryRead,
} from "../../packages/cli/src/commands/verify-gates";
import {
  CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
  type CapsuleEvent,
  CAPSULE_PAYLOAD_FIELDS,
  type CapsuleProducerPort,
  type CapsuleProducerRequest,
  QUALITY_GATES_GATE_SET,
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
import { baseFacts, CHANGE_REF, clone, lifecycle } from "../fixtures/verify-gates/cases/facts";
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
      "gateSet",
      "gates",
      "headSha",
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
      "waitSeconds",
    ]);
    expect(optional.indexOf("waitSeconds")).toBe(5);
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
