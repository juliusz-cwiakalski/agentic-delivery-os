/**
 * Pure waiver authorization (GH-225 F-5, DEC-5, DEC-11, RSK-4).
 *
 * A declaration names a gate and an authorizer. The named gate must carry a
 * declared class; the authorizer must satisfy that class's declared policy
 * (never-merge classes: the provider-resolved owner principal). An unresolvable
 * principal never authorizes. Authorization is deterministic per (record,
 * class policy) and records nothing; recording is the transaction's act.
 */
import {
  MERGE_MAX_EVIDENCE_NAME_CHARS,
  MERGE_MAX_EVIDENCE_NAMES,
  MERGE_MAX_REASON_CHARS,
  MERGE_WAIVER_SCHEMA,
  type CiFailureClass,
  type MergeGateEntry,
  type MergeWaiverDeclaration,
  type MergeWaiverRecord,
  type MergeWaiverRefusalReason,
  type OwnerGateSlaPolicy,
} from "#contracts";

export type { MergeWaiverRefusalReason } from "#contracts";

/** The classified gate class a ci-green waiver record carries (GH-568 AC-05). */
const CI_FAILURE_GATE_CLASS = "ci-failure";

/** The non-own failure classes a ci-green waiver accepts for any principal. */
const CI_WAIVABLE_CLASSES: readonly CiFailureClass[] = ["systemic", "flaky", "infrastructure"];

/** One authorization verdict (a record to append, or a classified refusal). */
export type MergeWaiverVerdict =
  | {
      readonly ok: true;
      readonly record: MergeWaiverRecord;
      readonly gateClass: string;
    }
  | {
      readonly ok: false;
      readonly code: "merge.waiver-unauthorized";
      readonly gateId: string;
      readonly gateClass: string | undefined;
      readonly authorizer: string;
      readonly reason: MergeWaiverRefusalReason;
    };

const clamp = (value: string, maximum: number): string =>
  value.length > maximum ? value.slice(0, maximum) : value;

/** The bounded declared reason, or undefined when absent/empty. */
const boundedReason = (value: string | undefined): string | undefined => {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : clamp(trimmed, MERGE_MAX_REASON_CHARS);
};

/** Bound, trim, and dedupe failing-check names to the declared cap. */
const boundedChecks = (values: readonly string[] | undefined): readonly string[] => {
  const seen = new Set<string>();
  const bounded: string[] = [];
  for (const raw of values ?? []) {
    const name = raw.trim();
    if (name.length === 0) continue;
    const clamped = clamp(name, MERGE_MAX_EVIDENCE_NAME_CHARS);
    if (seen.has(clamped)) continue;
    seen.add(clamped);
    if (bounded.length < MERGE_MAX_EVIDENCE_NAMES) bounded.push(clamped);
  }
  return bounded;
};

const refusal = (
  declaration: MergeWaiverDeclaration,
  gateClass: string | undefined,
  reason: MergeWaiverRefusalReason,
): MergeWaiverVerdict => ({
  ok: false,
  code: "merge.waiver-unauthorized",
  gateId: declaration.gateId,
  gateClass,
  authorizer: declaration.authorizer,
  reason,
});

/**
 * Authorize one ci-green declaration from the classified failing checks
 * (GH-568 AC-05, DEC-04). Any resolvable principal authorizes a non-own class
 * with a non-empty reason and a fix ticket; own/unavailable-own is refused for
 * every principal and records nothing.
 */
const authorizeCiGreenWaiver = (
  input: {
    readonly declaration: MergeWaiverDeclaration;
    readonly changeRef: string;
    readonly authorizedAt: string;
  },
  classification: {
    readonly failureClass: CiFailureClass;
    readonly checks?: readonly string[];
  },
): MergeWaiverVerdict => {
  const { declaration } = input;
  const gateClass = CI_FAILURE_GATE_CLASS;
  const authorizer = declaration.authorizer;
  if (typeof authorizer !== "string" || authorizer.trim().length === 0) {
    return refusal(declaration, gateClass, "unresolvable-principal");
  }
  if (!CI_WAIVABLE_CLASSES.includes(classification.failureClass)) {
    return refusal(declaration, gateClass, "own-failure-class");
  }
  const reason = boundedReason(declaration.reason);
  if (reason === undefined) {
    return refusal(declaration, gateClass, "reason-required");
  }
  const fixTicket = declaration.fixTicket?.trim();
  if (fixTicket === undefined || fixTicket.length === 0) {
    return refusal(declaration, gateClass, "fix-ticket-required");
  }
  return {
    ok: true,
    gateClass,
    record: {
      schema: MERGE_WAIVER_SCHEMA,
      changeRef: input.changeRef,
      gateId: declaration.gateId,
      gateClass,
      authorizer,
      authorizedAt: input.authorizedAt,
      reason,
      checks: boundedChecks(classification.checks),
      failureClass: classification.failureClass,
      fixTicket,
    },
  };
};

/**
 * Authorize one override declaration against the declared class policy.
 *
 * `ownerPrincipal` is the provider-resolved repository identity; undefined means
 * unresolvable and therefore never authorizes a never-merge class. A ci-green
 * declaration carrying a classification uses the CI failure class policy
 * instead of a policy row.
 */
export const authorizeMergeWaiver = (input: {
  readonly declaration: MergeWaiverDeclaration;
  readonly changeRef: string;
  readonly entry: MergeGateEntry | undefined;
  readonly policy: OwnerGateSlaPolicy;
  readonly ownerPrincipal: string | undefined;
  readonly authorizedAt: string;
  readonly ciClassification?: {
    readonly failureClass: CiFailureClass;
    readonly checks?: readonly string[];
  };
}): MergeWaiverVerdict => {
  const { declaration, entry, policy } = input;
  if (
    entry !== undefined &&
    entry.id === "ci-green" &&
    declaration.gateId === "ci-green" &&
    input.ciClassification !== undefined
  ) {
    return authorizeCiGreenWaiver(
      {
        declaration,
        changeRef: input.changeRef,
        authorizedAt: input.authorizedAt,
      },
      input.ciClassification,
    );
  }
  const gateClass = entry?.class;
  if (gateClass === undefined) {
    return {
      ok: false,
      code: "merge.waiver-unauthorized",
      gateId: declaration.gateId,
      gateClass: undefined,
      authorizer: declaration.authorizer,
      reason: "non-waivable-gate",
    };
  }
  const row = policy.rows.find((candidate) => candidate.class === gateClass);
  if (row === undefined) {
    return {
      ok: false,
      code: "merge.waiver-unauthorized",
      gateId: declaration.gateId,
      gateClass,
      authorizer: declaration.authorizer,
      reason: "non-waivable-gate",
    };
  }
  const authorizer = declaration.authorizer;
  if (typeof authorizer !== "string" || authorizer.trim().length === 0) {
    return {
      ok: false,
      code: "merge.waiver-unauthorized",
      gateId: declaration.gateId,
      gateClass,
      authorizer,
      reason: "unresolvable-principal",
    };
  }
  if (row.waiverAuthorization === "owner-authored") {
    const owner = input.ownerPrincipal;
    if (owner === undefined || owner.trim().length === 0) {
      return {
        ok: false,
        code: "merge.waiver-unauthorized",
        gateId: declaration.gateId,
        gateClass,
        authorizer,
        reason: "unresolvable-principal",
      };
    }
    if (owner !== authorizer) {
      return {
        ok: false,
        code: "merge.waiver-unauthorized",
        gateId: declaration.gateId,
        gateClass,
        authorizer,
        reason: "unauthorized-principal",
      };
    }
  }
  const reason = boundedReason(declaration.reason);
  return {
    ok: true,
    gateClass,
    record: {
      schema: MERGE_WAIVER_SCHEMA,
      changeRef: input.changeRef,
      gateId: declaration.gateId,
      gateClass,
      authorizer,
      authorizedAt: input.authorizedAt,
      ...(reason === undefined ? {} : { reason }),
    },
  };
};

/** The newest waiver record per gate id (append-only history, last wins). */
export const newestWaiverByGate = (
  records: readonly MergeWaiverRecord[],
): ReadonlyMap<string, MergeWaiverRecord> => {
  const map = new Map<string, MergeWaiverRecord>();
  for (const record of records) map.set(record.gateId, record);
  return map;
};

/** The recorded waiver's authorizer for a gate, if any. */
export const recordedWaiverAuthorizer = (
  records: readonly MergeWaiverRecord[],
  gateId: string,
): string | undefined => newestWaiverByGate(records).get(gateId)?.authorizer;
