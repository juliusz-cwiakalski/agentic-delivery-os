/**
 * `delivery.contract-conflicts.v1` — the closed conflict-verdict vocabulary and
 * payload types (GH-439 PH-01; DEC-04, AC-03, AC-04).
 *
 * Data and types only: the pure compiler and evaluator live in `.#domain`
 * (`domain/contract-conflicts.ts`). The vocabularies are closed; the reserved
 * `interface-overlap` and `order-dependency` classes and the `order` verdict
 * stay representable but are never inferred from path-only input.
 */
import type { ContractAccess, ContractEdit } from "./contract.js";
import type { LockClass } from "./lock-classes.js";

/** The served conflict-verdict schema identity. */
export const CONTRACT_CONFLICTS_SCHEMA_VERSION = "delivery.contract-conflicts.v1" as const;

/** The closed verdict set. */
export const CONTRACT_CONFLICT_VERDICTS = ["parallel", "serialize", "order"] as const;

/** The closed conflict-class set (the last two are reserved and never inferred). */
export const CONTRACT_CONFLICT_CLASSES = [
  "disjoint",
  "read-only-overlap",
  "write-overlap",
  "test-overlap",
  "generated-or-lockfile",
  "interface-overlap",
  "order-dependency",
] as const;

/** The closed lock-class set carried by a verdict. */
export const CONTRACT_CONFLICT_LOCK_CLASSES = ["hard", "soft", "none"] as const;

/** The closed reason set. */
export const CONTRACT_CONFLICT_REASONS = [
  "no-overlap",
  "different-repository",
  "hard-lock",
  "soft-overlap",
  "read-only-overlap",
] as const;

/** One conflict verdict. */
export type ContractConflictVerdict = (typeof CONTRACT_CONFLICT_VERDICTS)[number];

/** One conflict class. */
export type ContractConflictClass = (typeof CONTRACT_CONFLICT_CLASSES)[number];

/** One lock class a verdict carries. */
export type ContractConflictLockClass = (typeof CONTRACT_CONFLICT_LOCK_CLASSES)[number];

/** One closed conflict reason. */
export type ContractConflictReason = (typeof CONTRACT_CONFLICT_REASONS)[number];

/** One compiled declared path with its normalized access, edit and effective lock class. */
export type CompiledScopePath = {
  readonly path: string;
  readonly access: ContractAccess;
  readonly edit: ContractEdit;
  readonly lockClass: LockClass;
};

/**
 * One contract's compiled scope: the deduplicated declared paths plus the
 * caller-supplied repository identity (never stored in the contract document)
 * and the caller-supplied stored-write ordering fact for deterministic order.
 */
export type CompiledContractScope = {
  readonly ref: string;
  readonly revision?: number;
  readonly repository?: string;
  readonly storedWriteAt?: string;
  readonly paths: readonly CompiledScopePath[];
};

/** The verdict payload `jaiship contract conflicts <ref> <ref>` returns. */
export type ContractConflictPayload = {
  readonly schemaVersion: typeof CONTRACT_CONFLICTS_SCHEMA_VERSION;
  readonly verdict: ContractConflictVerdict;
  readonly conflictClass: ContractConflictClass;
  readonly lockClass: ContractConflictLockClass;
  readonly overlappingPaths: readonly string[];
  readonly reason: ContractConflictReason;
  readonly order: readonly string[];
};
