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
import type { VerifyCommandRuntime } from "../../packages/cli/src/commands/verify";
import type {
  VerifyGatesBatteryGuard,
  VerifyGatesCommandRuntime,
  VerifyGatesPmNotesRead,
  VerifyGatesRegistryRead,
} from "../../packages/cli/src/commands/verify-gates";
import { createVerifyGatesBatteryGuard } from "../../packages/cli/src/production";
import {
  CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
  type CapsuleProducerPort,
  type CapsuleProducerRequest,
  QUALITY_GATES_GATE_SET,
  QUALITY_GATES_TIMEOUT_MS,
  VERIFY_GATES_BATTERY_DIRECTORY,
  VERIFY_GATES_BATTERY_GUARD_SCHEMA,
  VERIFY_GATES_BATTERY_STALE_MS,
  type VerifyGatesQualityObligationEvidence,
} from "../../packages/core/src/contracts/index";
import {
  evaluateVerifyGates,
  isGreenGateOutcome,
  recordedGateOutcomeOf,
  verifyGatesUnknownIdentity,
} from "../../packages/core/src/domain/index";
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
              status: 0,
              timedOut: false,
            }),
            readLocalSuites: () => suites,
            readHeadSha: async () => "0".repeat(40),
            capsule,
            readExecutionEvidence: async () => obligations,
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
