/**
 * TC-04 (GH-438 AC-04, DEC-03, DEC-07) — a waiver is an audited, time-bounded
 * exception recorded through `blockers answer --waiver`, refused without a
 * reason, expiry, approver or authorized role, and never printed as PASS.
 */
import { describe, expect, test } from "bun:test";
import {
  type BlockersCommandRuntime,
  type ChangeArmRuntime,
  createBlockersCommandDefinition,
} from "../../packages/cli/src/commands/blockers";
import type { CapsuleProducerRequest } from "../../packages/core/src/contracts/index";
import {
  buildObligationWaiverGateRunPayload,
  obligationWaiverEventKey,
  validateObligationWaiver,
  WAIVER_APPROVER_ROLES,
} from "../../packages/core/src/domain/blockers";
import { emptyOpenItemsDocument } from "../../packages/core/src/domain/change-open-items";
import { payloadFieldViolations } from "../../packages/core/src/domain/capsule";

const BRAND = {
  productName: "Jaiship",
  binaryName: "jaiship",
  packageScope: "@delivery-os",
  environmentPrefix: "JAISHIP_",
  configDirectoryName: ".jaiship",
  stateDirectoryName: "state",
  mcpToolPrefix: "jaiship_",
} as never;

const REF = "GH-438";

type Outcome = { error?: { code?: string; summary?: string }; data?: Record<string, unknown> };

const runtimeWith = (requests: CapsuleProducerRequest[]): BlockersCommandRuntime => {
  const arm: ChangeArmRuntime = {
    clockIso: () => "2026-12-15T10:00:00.000Z",
    read: (ref) => ({ ok: true, document: emptyOpenItemsDocument(ref, "test") }),
    apply: async () => ({ ok: false, code: "state.unavailable", detail: "not used" }),
    appendCapsule: (request) => {
      requests.push(request);
      return {
        ok: true,
        appended: true,
        sequence: requests.length,
        eventKey: request.eventKey,
      };
    },
  };
  return {
    brand: BRAND,
    clock: { nowMs: () => 0, nowIso: () => "2026-12-15T10:00:00.000Z" },
    newFenceToken: () => "fence",
    readBlockers: () => ({
      ok: true,
      value: { questions: [], answers: [], present: false, verifiedEmpty: true, recordCount: 0 },
    }),
    appendQuestion: () => ({ ok: false, error: { kind: "state", code: "state.unavailable" } }),
    appendAnswer: () => ({ ok: false, error: { kind: "state", code: "state.unavailable" } }),
    delegationPolicy: {} as never,
    secrets: [],
    change: arm,
  };
};

const runAnswer = async (
  flags: Record<string, string | true>,
  requests: CapsuleProducerRequest[],
  itemRef = "PROOF-01",
): Promise<Outcome> => {
  const definition = createBlockersCommandDefinition(runtimeWith(requests));
  return (await definition.handler?.({
    positionals: ["answer", REF, itemRef],
    flags,
  } as never)) as Outcome;
};

describe("TC-04 waiver validation and audited gate.run event", () => {
  test("the pure validator requires obligation id, reason, expiry and an authorized approver", () => {
    const valid = validateObligationWaiver({
      obligationId: "PROOF-01",
      reason: "accepted risk",
      expiresAt: "2026-12-30",
      approvedBy: "ceo",
    });
    expect(valid.ok).toBe(true);
    if (!valid.ok) return;
    expect(valid.value).toEqual({
      obligationId: "PROOF-01",
      reason: "accepted risk",
      expiresAt: "2026-12-30",
      approvedBy: "ceo",
    });
    expect(
      validateObligationWaiver({
        obligationId: "PROOF-01",
        expiresAt: "2026-12-30",
        approvedBy: "ceo",
      }).ok,
    ).toBe(false);
    expect(
      validateObligationWaiver({ obligationId: "PROOF-01", reason: "risk", approvedBy: "ceo" }).ok,
    ).toBe(false);
    expect(
      validateObligationWaiver({
        obligationId: "PROOF-01",
        reason: "risk",
        expiresAt: "2026-12-30",
      }).ok,
    ).toBe(false);
    expect(
      validateObligationWaiver({
        obligationId: "PROOF-01",
        reason: "risk",
        expiresAt: "2026-12-30",
        approvedBy: "coder",
      }).ok,
    ).toBe(false);
    expect(
      validateObligationWaiver({
        obligationId: "PROOF-01",
        reason: "risk",
        expiresAt: "not-a-date",
        approvedBy: "ceo",
      }).ok,
    ).toBe(false);
    for (const role of WAIVER_APPROVER_ROLES) {
      expect(
        validateObligationWaiver({
          obligationId: "PROOF-01",
          reason: "risk",
          expiresAt: "2026-12-30",
          approvedBy: role,
        }).ok,
      ).toBe(true);
    }
  });

  test("the gate.run payload is WAIVED, carries the waiver provenance and passes the capsule field set", () => {
    const waiver = {
      obligationId: "PROOF-01",
      reason: "accepted risk",
      expiresAt: "2026-12-30",
      approvedBy: "owner" as const,
    };
    const payload = buildObligationWaiverGateRunPayload({ changeRef: REF, waiver });
    expect(payload.status).toBe("WAIVED");
    expect(payload.status).not.toBe("PASS");
    expect(payload.waiverReason).toBe("accepted risk");
    expect(payload.waiverExpiresAt).toBe("2026-12-30");
    expect(payload.waiverApprovedBy).toBe("owner");
    expect(payloadFieldViolations("gate.run", payload)).toEqual([]);
    expect(obligationWaiverEventKey({ changeRef: REF, waiver })).toBe(
      obligationWaiverEventKey({ changeRef: REF, waiver: { ...waiver } }),
    );
  });

  test("missing reason, expiry, approver and unauthorized roles are refused with zero events", async () => {
    const requests: CapsuleProducerRequest[] = [];
    const cases: Record<string, string | true>[] = [
      { "--waiver": true, "--expires": "2026-12-30", "--role": "owner" },
      { "--waiver": true, "--reason": "accepted risk", "--role": "owner" },
      { "--waiver": true, "--reason": "accepted risk", "--expires": "2026-12-30" },
      {
        "--waiver": true,
        "--reason": "accepted risk",
        "--expires": "2026-12-30",
        "--role": "coder",
      },
    ];
    for (const flags of cases) {
      const outcome = await runAnswer(flags, requests);
      expect(outcome.error).toBeDefined();
    }
    expect(requests).toHaveLength(0);
  });

  test("an authorized approver appends one audited WAIVED gate.run event keyed by the waiver", async () => {
    const requests: CapsuleProducerRequest[] = [];
    const outcome = await runAnswer(
      {
        "--waiver": true,
        "--reason": "accepted risk for the probe",
        "--expires": "2026-12-30",
        "--role": "owner",
      },
      requests,
    );
    expect(outcome.error).toBeUndefined();
    expect(outcome.data?.status).toBe("WAIVED");
    expect(requests).toHaveLength(1);
    const request = requests[0];
    expect(request?.writer).toBe("verify");
    expect(request?.kind).toBe("gate.run");
    expect(request?.changeRef).toBe(REF);
    expect(request?.payload.status).toBe("WAIVED");
    expect(request?.payload.waiverReason).toBe("accepted risk for the probe");
    expect(request?.payload.waiverExpiresAt).toBe("2026-12-30");
    expect(request?.payload.waiverApprovedBy).toBe("owner");
    expect(payloadFieldViolations("gate.run", request?.payload)).toEqual([]);
    const text = JSON.stringify(request);
    expect(text).toContain("accepted risk for the probe");
    expect(text).toContain("2026-12-30");
    expect(text).toContain("owner");
  });

  test("each authorized approver role is admitted", async () => {
    for (const role of WAIVER_APPROVER_ROLES) {
      const requests: CapsuleProducerRequest[] = [];
      const outcome = await runAnswer(
        {
          "--waiver": true,
          "--reason": "accepted risk",
          "--expires": "2026-12-30",
          "--role": role,
        },
        requests,
      );
      expect(outcome.error).toBeUndefined();
      expect(requests).toHaveLength(1);
      expect(requests[0]?.payload.waiverApprovedBy).toBe(role);
    }
  });
});
