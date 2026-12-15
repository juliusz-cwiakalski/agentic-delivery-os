/**
 * The obligation mutation vocabulary (GH-437 F-06; AC-09, DEC-09, DEC-13,
 * OQ-04).
 *
 * `obligation mutate` copies the tree, applies a declared fault set, runs one
 * proof obligation's command under the delivered command policy and records one
 * host-local result. Nothing here writes a capsule event, a contract byte or a
 * vault body: the result is a JSONL record under the configured state root and
 * the source tree stays read-only (DEC-09, NG-03).
 *
 * Runtime-neutral by construction: constants, types and injected ports only. The
 * pure domain decides and the host adapter performs the copy, the fault set and
 * the run through the ports declared here.
 */
import type { ContractCommandOrigin } from "./contract.js";

/** The mutation result record schema name. */
export const OBLIGATION_MUTATION_SCHEMA_NAME = "delivery.obligation-mutation" as const;

/** The mutation result record schema version. */
export const OBLIGATION_MUTATION_SCHEMA_VERSION = "v1" as const;

/** The mutation result record schema identifier. */
export const OBLIGATION_MUTATION_SCHEMA_ID =
  `${OBLIGATION_MUTATION_SCHEMA_NAME}.${OBLIGATION_MUTATION_SCHEMA_VERSION}` as const;

/** The one directory a fault set is read from, relative to the worktree (OQ-04). */
export const OBLIGATION_FAULT_SET_DIRECTORY = ".jaiship/mutation" as const;

/** The file extensions a fault set may carry, in resolution order. */
export const OBLIGATION_FAULT_SET_EXTENSIONS = ["yaml", "yml", "json"] as const;

/** The fault set a run applies when `--fault-set` is absent. */
export const OBLIGATION_FAULT_SET_DEFAULT = "default" as const;

/** The delivered refusal code an invalid fault-set name answers with (OQ-04). */
export const OBLIGATION_FAULT_SET_REFUSAL_CODE = "change.command.not-allowed" as const;

/** The roles that may request a mutation: the reviewer and nobody else. */
export const OBLIGATION_MUTATION_ROLES = ["reviewer"] as const;

/** One mutation role. */
export type ObligationMutationRole = (typeof OBLIGATION_MUTATION_ROLES)[number];

/** The host-local store directory under the configured state root. */
export const OBLIGATION_MUTATION_STORE_DIRECTORY = "obligation-mutations" as const;

/** The one JSONL file the store owns under one state root and change. */
export const OBLIGATION_MUTATION_RESULT_FILE = "mutation-results.jsonl" as const;

/** The four outcomes a mutation record distinguishes. */
export const OBLIGATION_MUTATION_STATUSES = ["killed", "survived", "error", "refused"] as const;

/** One mutation outcome. */
export type ObligationMutationStatus = (typeof OBLIGATION_MUTATION_STATUSES)[number];

/**
 * One declared fault: a literal in one repository file replaced by another.
 *
 * A fault names a repository-relative path and the exact text the application
 * must find exactly once. A fault that matches zero or several times is refused,
 * so a fault set applies deterministically or not at all.
 */
export type MutationFault = {
  readonly path: string;
  readonly find: string;
  readonly replace: string;
};

/** One declared fault set: a name and the faults it applies in declared order. */
export type MutationFaultSet = {
  readonly name: string;
  readonly mutations: readonly MutationFault[];
};

/** The one host-local result a mutation writes; the time is the tool's own. */
export type ObligationMutationRecord = {
  readonly schemaVersion: typeof OBLIGATION_MUTATION_SCHEMA_ID;
  readonly changeRef: string;
  readonly obligationId: string;
  readonly criterion: string;
  readonly faultSet: string;
  readonly status: ObligationMutationStatus;
  readonly command: readonly string[];
  readonly cwd: string;
  readonly exitCode?: number;
  readonly result: string;
  readonly decisionId: string;
  readonly occurredAt: string;
};

/**
 * The tree port: the copy, the fault application and the removal.
 *
 * The domain decides and names the destination; the host adapter performs each
 * step. A refused copy, application or removal throws a typed error whose
 * `code` and `detail` the domain carries into its own refusal.
 */
export type MutationTreePort = {
  readonly copy: (sourceRoot: string, destinationRoot: string) => void;
  readonly apply: (destinationRoot: string, faultSet: MutationFaultSet) => void;
  readonly remove: (destinationRoot: string) => void;
};

/** The invocation one mutation hands the policy: a cited vector inside a copy. */
export type ObligationPolicyInvocation = {
  readonly argv: readonly string[];
  readonly cwd: string;
  readonly origin: ContractCommandOrigin;
  readonly allowlist: readonly (readonly string[])[];
  /** The copy root the cwd resolves inside; the source root is never handed. */
  readonly worktreeRoot: string;
};

/** The one line a policy run reports back, structurally the delivered record. */
export type ObligationPolicyRecord = {
  readonly outcome: "ran" | "failed" | "refused";
  readonly exitCode?: number;
  readonly result: string;
  readonly decisionId: string;
};

/** The refusal a policy denial carries, structurally the delivered denial. */
export type ObligationPolicyDenial = {
  readonly code: string;
  readonly reason: string;
  readonly detail: string;
  readonly decisionId: string;
};

/** What one policy run produced. */
export type ObligationPolicyResult = {
  readonly record: ObligationPolicyRecord;
  readonly denial?: ObligationPolicyDenial;
  readonly timedOut?: boolean;
};

/** The policy port the domain consumes; the composition injects the runner. */
export type ObligationPolicyPort = {
  readonly run: (invocation: ObligationPolicyInvocation) => Promise<ObligationPolicyResult>;
};

/**
 * The closed obligation run status vocabulary (GH-438 AC-03, DEC-02).
 *
 * Every recorded run maps deterministically to one of these statuses. A
 * green run is `PASS`; `WAIVED`, `STALE` and `NOT_APPLICABLE` are explicit
 * states never rendered as `PASS`. Only a failed assertion is a red.
 */
export const OBLIGATION_STATUSES = [
  "PASS",
  "FAIL",
  "ERROR",
  "FLAKY",
  "SKIPPED",
  "NOT_APPLICABLE",
  "STALE",
  "WAIVED",
] as const;

/** One closed obligation status. */
export type ObligationStatus = (typeof OBLIGATION_STATUSES)[number];

/**
 * The closed red-kind vocabulary (GH-438 AC-03, DEC-02).
 *
 * Missing symbols, unresolved imports, harness errors and environment failures
 * are recorded with their kind and are not reds; only `assertion-failure` is.
 */
export const OBLIGATION_RED_KINDS = [
  "assertion-failure",
  "missing-symbol",
  "unresolved-import",
  "harness-error",
  "environment",
] as const;

/** One closed obligation red or non-red failure kind. */
export type ObligationRedKind = (typeof OBLIGATION_RED_KINDS)[number];

/** The declared obligation methods the guard accepts on a proof obligation. */
export const OBLIGATION_METHODS = ["test", "command", "manual"] as const;

/** One declared obligation method. */
export type ObligationMethod = (typeof OBLIGATION_METHODS)[number];

/** The declared values of an obligation's `expectedOnBase` field. */
export const OBLIGATION_EXPECTED_ON_BASE = ["red", "green", "unknown"] as const;

/** One declared `expectedOnBase` value. */
export type ObligationExpectedOnBase = (typeof OBLIGATION_EXPECTED_ON_BASE)[number];

/** The obligation fields the guard requires non-empty on every obligation (AC-01). */
export const OBLIGATION_GUARD_REQUIRED_FIELDS = [
  "observable",
  "predicate",
  "method",
  "notProven",
  "expectedOnBase",
  "requiredForMerge",
] as const;

/** One guard-required obligation field. */
export type ObligationGuardRequiredField = (typeof OBLIGATION_GUARD_REQUIRED_FIELDS)[number];
