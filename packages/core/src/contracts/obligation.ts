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
import type { CapsuleAppendResult, CapsuleProducerRequest } from "./capsule.js";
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
  readonly leg: "mutant";
  readonly removal?: true;
  readonly status: ObligationMutationStatus;
  readonly command: readonly string[];
  readonly cwd: string;
  readonly exitCode?: number;
  readonly result: string;
  readonly decisionId: string;
  readonly evidence?: string;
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
  /** Revert the named changed source paths in the copy to the merge base. */
  readonly revertToBase?: (
    destinationRoot: string,
    sourceRoot: string,
    input: {
      readonly mergeBase: string;
      readonly paths: readonly string[];
      /** Test paths that belong to the proof itself and never revert. */
      readonly excludePaths?: readonly string[];
    },
  ) => void;
  /** A deterministic digest of the tree content. */
  readonly digest?: (root: string) => string;
  /** Resolve the merge base against a base ref in the source repository. */
  readonly mergeBase?: (sourceRoot: string, baseRef: string) => string | undefined;
};

/** The invocation one mutation hands the policy: a cited vector inside a copy. */
export type ObligationPolicyInvocation = {
  readonly argv: readonly string[];
  readonly cwd: string;
  readonly origin: ContractCommandOrigin;
  readonly allowlist: readonly (readonly string[])[];
  /** The optional timeoutMs the resolved obligation command declares (GH-669). */
  readonly timeoutMs?: number;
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
  readonly stdout?: string;
  readonly stderr?: string;
  readonly truncated?: boolean;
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

/** The obligation run record schema name. */
export const OBLIGATION_RUN_SCHEMA_NAME = "delivery.obligation-run" as const;

/** The obligation run record schema version. */
export const OBLIGATION_RUN_SCHEMA_VERSION = "v1" as const;

/** The obligation run record schema identifier. */
export const OBLIGATION_RUN_SCHEMA_ID =
  `${OBLIGATION_RUN_SCHEMA_NAME}.${OBLIGATION_RUN_SCHEMA_VERSION}` as const;

/** The closed legs a gate.run event records. */
export const OBLIGATION_RUN_LEGS = ["base", "candidate", "mutant"] as const;

/** One obligation run leg. */
export type ObligationRunLeg = (typeof OBLIGATION_RUN_LEGS)[number];

/** The closed run scopes. */
export const OBLIGATION_RUN_SCOPES = ["acceptance", "all"] as const;

/** One obligation run scope. */
export type ObligationRunScope = (typeof OBLIGATION_RUN_SCOPES)[number];

/** The evidence kind an obligation run records (DEC-09 test-execution evidence). */
export const OBLIGATION_RUN_EVIDENCE_KIND = "test-execution" as const;

/** The five run counts recorded on every gate.run payload. */
export type ObligationCounts = {
  readonly selected: number;
  readonly executed: number;
  readonly passed: number;
  readonly failed: number;
  readonly skipped: number;
};

/** The injected host facts the environment fingerprint is derived from. */
export type ObligationEnvironmentFacts = {
  readonly platform: string;
  readonly arch: string;
  readonly bunVersion: string;
  readonly pnpmVersion: string;
  readonly nodeVersion: string;
};

/** The declared gate.run capsule payload (gh-438 API-6, DEC-03). */
export type ObligationGateRunPayload = {
  readonly subject: string;
  readonly leg: ObligationRunLeg;
  readonly tree: string;
  readonly candidate: string;
  readonly command: readonly string[];
  readonly status: string;
  readonly counts: ObligationCounts;
  readonly durationMs: number;
  readonly environment: string;
  readonly evidence: string;
  readonly redKind?: ObligationRedKind;
  readonly mergeBase?: string;
  readonly obligationDigest?: string;
  readonly watchlistDigest?: string;
  readonly origin?: ContractCommandOrigin;
  readonly result?: string;
  readonly decisionId?: string;
  readonly waiverReason?: string;
  readonly waiverExpiresAt?: string;
  readonly waiverApprovedBy?: string;
  readonly reason?: string;
  readonly faultSet?: string;
  readonly removal?: true;
};

/** One recorded obligation run result. */
export type ObligationRunRecord = {
  readonly schemaVersion: typeof OBLIGATION_RUN_SCHEMA_ID;
  readonly changeRef: string;
  readonly obligationId: string;
  readonly criterion: string;
  readonly leg: ObligationRunLeg;
  readonly scope: ObligationRunScope;
  readonly status: ObligationStatus;
  readonly redKind?: ObligationRedKind;
  readonly counts: ObligationCounts;
  readonly candidate: string;
  readonly mergeBase?: string;
  readonly tree: string;
  readonly command: readonly string[];
  readonly cwd: string;
  readonly origin: ContractCommandOrigin;
  readonly result: string;
  readonly decisionId: string;
  readonly durationMs: number;
  readonly environmentFingerprint: string;
  readonly evidence: string;
  readonly occurredAt: string;
  readonly attempts?: readonly ObligationAttemptRecord[];
  readonly reason?: string;
  readonly unexecuted?: number;
  readonly eventKey?: string;
};

/** One retained attempt on a run record. */
export type ObligationAttemptRecord = {
  readonly outcome: "passed" | "failed" | "error" | "skipped";
  readonly redKind?: ObligationRedKind;
  readonly exitCode?: number;
  readonly counts: ObligationCounts;
  /** The failing test name extracted from a failed attempt, never a path. */
  readonly failingTest?: string;
  /** Bounded redacted failure output from at or after the failing line. */
  readonly outputExcerpt?: string;
};

/** A port refusal: a code, a detail and the failing input. */
export type ObligationPortFailure = {
  readonly ok: false;
  readonly code: string;
  readonly detail: string;
};

/** The git facts port the runner consumes. */
export type ObligationGitPort = {
  readonly headSha: () => string | undefined;
  readonly mergeBase: (baseRef: string) => string | undefined;
};

/** One materialized tree root and its deterministic digest. */
export type ObligationMaterializedTree = {
  readonly ok: true;
  readonly root: string;
  readonly tree: string;
};

/** The tree materialization port: candidate root or merge-base tree by digest. */
export type ObligationRunTreePort = {
  readonly candidate: () => ObligationMaterializedTree | ObligationPortFailure;
  readonly materializeBase: (input: {
    readonly mergeBase: string;
    readonly testFiles: readonly string[];
  }) => ObligationMaterializedTree | ObligationPortFailure;
  readonly cleanup: (root: string) => void;
};

/** One evidence put the runner records for a test-execution body. */
export type ObligationEvidencePutRequest = {
  readonly changeRef: string;
  readonly kind: string;
  readonly summary: string;
  readonly body: Uint8Array;
  readonly command: string;
  readonly commit: string;
  readonly tree: string;
  readonly environmentFingerprint: string;
  readonly attemptId: string;
  readonly nowMs: number;
  readonly nowIso: string;
};

/** The evidence put outcome: the content-hash reference or a refusal. */
export type ObligationEvidencePutResult =
  | { readonly ok: true; readonly ref: string; readonly path?: string }
  | ObligationPortFailure;

/** The evidence sink the runner writes one test-execution body to. */
export type ObligationEvidencePort = {
  readonly put: (request: ObligationEvidencePutRequest) => ObligationEvidencePutResult;
};

/** The capsule sink the runner appends one gate.run event through. */
export type ObligationCapsulePort = {
  readonly append: (request: CapsuleProducerRequest) => CapsuleAppendResult;
};

/** The material coverage finding a survived mutation raises. */
export type ObligationCoverageFinding = {
  readonly category: "coverage";
  readonly materiality: "material";
  readonly raisedBy: "reviewer";
  readonly summary: string;
  readonly obligationId: string;
};

/** What the CLI records for a survived mutation finding. */
export type ObligationFindingRecordResult =
  | { readonly ok: true; readonly id?: string }
  | ObligationPortFailure;

/** The finding recorder port a survived mutation hands to the composition. */
export type ObligationFindingRecorder = {
  readonly record: (request: ObligationCoverageFinding) => ObligationFindingRecordResult;
};

/** The staleness facts recorded on one run. */
export type ObligationRunStalenessRecord = {
  readonly leg: ObligationRunLeg;
  readonly mergeBase?: string;
  readonly candidate: string;
  readonly tree: string;
  readonly environment: string;
  readonly obligationDigest?: string;
  readonly watchlistDigest?: string;
};

/** The current facts a recorded run is compared against. */
export type ObligationRunCurrentFacts = ObligationRunStalenessRecord;

/** The deterministic staleness verdict. */
export type ObligationRunStaleness = {
  readonly stale: boolean;
  readonly status: ObligationStatus;
  readonly reasons: readonly string[];
};
