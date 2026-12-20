/** TC-VGATES-013..017, 062 — lifecycle finalization from structured evidence. */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type {
  VerifyGatesPmNotesRead,
  VerifyGatesRegistryRead,
} from "../../packages/cli/src/commands/verify-gates";
import {
  CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
  type CapsuleEvent,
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
  recordedGateOutcomeOf,
  verifyGatesUnknownIdentity,
} from "../../packages/core/src/domain/index";
import { baseFacts, CHANGE_REF, clone, lifecycle } from "../fixtures/verify-gates/cases/facts";
import { combinedRuntime, runVerify } from "../fixtures/verify-gates/cases/harness";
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
            ...(withEvidence
              ? { readExecutionEvidence: async () => obligations }
              : {}),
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
    const timedPayload = timedOut.requests[0]?.payload as
      | Record<string, unknown>
      | undefined;
    expect(Object.keys(timedPayload ?? {}).sort()).toEqual(["gateSet", "gates", "headSha"]);
    const timedGates = timedPayload?.["gates"] as readonly Record<string, unknown>[];
    expect(timedGates[0]?.["reason"]).toBe("aggregate-check-timed-out");
    expect(Object.keys(timedGates[0] ?? {}).sort()).toEqual(["gateId", "reason", "verdict"]);

    const failedRun = harness("", [], ["acceptance"], { status: 1, timedOut: false }, false);
    const failedResult = await runVerify(failedRun.runtime, [
      "gates",
      "GH-438",
      "--quality-gates",
    ]);
    expect(failedResult.exitCode).toBe(1);
    const failedPayload = failedRun.requests[0]?.payload as
      | Record<string, unknown>
      | undefined;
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

const dispatchResumeExports = dispatchResumeModule as unknown as Readonly<
  Record<string, unknown>
>;

const classifyGateStopOutcome = (
  outcome: RecordedGateOutcome | undefined,
): "environmental" | "non-environmental" | undefined => {
  const fn = dispatchResumeExports["classifyGateStopOutcome"];
  if (typeof fn !== "function") {
    throw new Error("classifyGateStopOutcome is not exported by domain/dispatch-resume");
  }
  return (fn as (value: RecordedGateOutcome | undefined) =>
    | "environmental"
    | "non-environmental"
    | undefined)(outcome);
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
      expect(classifyGateStopOutcome(gateOutcomeRecord(reason)), reason).toBe(
        "non-environmental",
      );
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
