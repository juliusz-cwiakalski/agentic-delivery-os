/**
 * The host-level evidence vault vocabulary (GH-438 PH-03; AC-10, AC-11, AC-12).
 *
 * Runtime-neutral by construction: constants, record and port shapes only. The
 * vault sits under the configured project state root beside telemetry, never
 * inside a worktree; identity is the stable repository id, qualified change id,
 * attempt/run id and content hash, with branch and ref as metadata only.
 */

/** The vault directory name under the configured project state root. */
export const EVIDENCE_VAULT_DIRECTORY = "evidence" as const;

/** The closed evidence kind vocabulary accepted by put and carried in packages. */
export const EVIDENCE_KINDS = ["evidence", "test-execution", "video"] as const;

/** One closed evidence kind. */
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

/** The default evidence kind when a put declares none. */
export const EVIDENCE_DEFAULT_KIND = "evidence" as const;

/** The evidence record schema identifier. */
export const EVIDENCE_RECORD_SCHEMA_ID = "delivery.evidence.record.v1" as const;

/** The record metadata file suffix under a change's records directory. */
export const EVIDENCE_RECORD_FILE_SUFFIX = ".json" as const;

/** The one vault lock file name under the vault root. */
export const EVIDENCE_LOCK_FILE_NAME = ".lock" as const;

/** The bounded lock attempts before a writer reads `state.lock.busy`. */
export const EVIDENCE_LOCK_MAX_ATTEMPTS = 8 as const;

/** The bounded sleep between lock attempts, in milliseconds. */
export const EVIDENCE_LOCK_RETRY_MS = 25 as const;

/** The closed trust levels a record may carry. */
export const EVIDENCE_TRUST_LEVELS = [
  "claimed",
  "tool-observed",
  "independently-verified",
] as const;

/** One closed evidence trust level. */
export type EvidenceTrustLevel = (typeof EVIDENCE_TRUST_LEVELS)[number];

/** The default trust level when a put declares none: never an upgrade. */
export const EVIDENCE_DEFAULT_TRUST_LEVEL = "claimed" as const;

/** The only role admitted to write an evidence body: the tool itself. */
export const EVIDENCE_PUT_ROLE = "tool" as const;

/** The roles admitted to pin a reference with `evidence keep`. */
export const EVIDENCE_KEEP_ROLES = ["pm", "ceo"] as const;

/** One role that may keep an evidence reference. */
export type EvidenceKeepRole = (typeof EVIDENCE_KEEP_ROLES)[number];

/** The exact per-body byte cap (10 MB). */
export const EVIDENCE_BODY_MAX_BYTES = 10_485_760 as const;

/** The exact per-change byte cap across stored bodies (200 MB). */
export const EVIDENCE_CHANGE_MAX_BYTES = 209_715_200 as const;

/** The retention window after closeout, in days. */
export const EVIDENCE_RETENTION_DAYS = 90 as const;

/** The retention window after closeout, in milliseconds. */
export const EVIDENCE_RETENTION_MS = 7_776_000_000 as const;

/** The self-contained evidence package schema identifier. */
export const EVIDENCE_PACKAGE_SCHEMA_ID = "delivery.evidence.package.v1" as const;

/** The evidence package file suffix used for directory export targets. */
export const EVIDENCE_PACKAGE_FILE_SUFFIX = ".evidence-package.json" as const;

/** The exact package file byte cap (the per-change cap plus base64 overhead). */
export const EVIDENCE_PACKAGE_MAX_BYTES = 283_814_572 as const;

/** The closed vault refusal codes the store and handlers return. */
export const EVIDENCE_VAULT_REFUSAL_CODES = [
  "change.schema.invalid",
  "change.ref.unresolved",
  "change.command.not-allowed",
  "state.write.failed",
  "state.lock.busy",
  "state.store.torn",
] as const;

/** One closed vault refusal code. */
export type EvidenceVaultRefusalCode = (typeof EVIDENCE_VAULT_REFUSAL_CODES)[number];

/** One refusal: a symbolic code and a detail naming the failing input. */
export type EvidenceVaultRefusal = {
  readonly code: EvidenceVaultRefusalCode;
  readonly detail: string;
  readonly retryable?: boolean;
};

/** The producer that recorded one evidence body. */
export type EvidenceProducer = {
  readonly role: string;
  readonly command: string;
  readonly toolVersion: string;
};

/**
 * The record identity tuple: stable repository id, qualified change identity,
 * attempt/run identity and content hash. Branch and ref stay metadata only.
 */
export type EvidenceIdentity = {
  readonly repositoryId: string;
  readonly changeId: string;
  readonly attemptId: string;
  readonly contentHash: string;
};

/** One stored evidence record (metadata only; the body lives under its hash). */
export type EvidenceRecord = {
  readonly schemaVersion: typeof EVIDENCE_RECORD_SCHEMA_ID;
  readonly identity: EvidenceIdentity;
  readonly changeRef: string;
  readonly kind: string;
  readonly summary: string;
  readonly bodyBytes: number;
  readonly producer: EvidenceProducer;
  readonly commit: string;
  readonly tree: string;
  readonly environmentFingerprint: string;
  readonly trustLevel: EvidenceTrustLevel;
  readonly branch?: string;
  readonly ref?: string;
  readonly createdAt: string;
  readonly kept?: boolean;
  readonly keptAt?: string;
  readonly keptBy?: string;
};

/** The request context every vault operation consumes (all facts injected). */
export type EvidenceVaultContext = {
  readonly repositoryId: string;
  readonly changeRef: string;
  readonly changeId: string;
  readonly branch?: string;
  readonly ref?: string;
  readonly commit: string;
  readonly tree: string;
  readonly environmentFingerprint: string;
  readonly attemptId: string;
  readonly nowMs: number;
  readonly nowIso: string;
  readonly closeoutAt?: string;
};

/** One put request: body bytes plus provenance and trust facts. */
export type EvidenceVaultPutRequest = {
  readonly context: EvidenceVaultContext;
  readonly kind: string;
  readonly summary: string;
  readonly body: Uint8Array;
  readonly trustLevel: EvidenceTrustLevel;
  readonly producer: EvidenceProducer;
};

/** One show/get request: the context plus the reference or content hash. */
export type EvidenceVaultReadRequest = {
  readonly context: EvidenceVaultContext;
  readonly ref: string;
  readonly outPath?: string;
};

/** One list request: every recorded entry for the change. */
export type EvidenceVaultListRequest = {
  readonly context: EvidenceVaultContext;
};

/** One keep request: pin a reference as an authorized role. */
export type EvidenceVaultKeepRequest = {
  readonly context: EvidenceVaultContext;
  readonly ref: string;
  readonly role: string;
};

/** The closed body availability states a read reports. */
export const EVIDENCE_AVAILABILITY_STATES = [
  "available",
  "missing",
  "expired",
  "integrity-failure",
] as const;

/** One body availability state; never green for anything but `available`. */
export type EvidenceAvailability = (typeof EVIDENCE_AVAILABILITY_STATES)[number];

/** One vault failure result. */
export type EvidenceVaultFailure = {
  readonly ok: false;
  readonly code: EvidenceVaultRefusalCode;
  readonly detail: string;
  readonly retryable?: boolean;
};

/** One successful put result. */
export type EvidenceVaultPutResult =
  | {
      readonly ok: true;
      readonly ref: string;
      readonly record: EvidenceRecord;
      readonly path: string;
      readonly bodyPath: string;
      readonly created: boolean;
    }
  | EvidenceVaultFailure;

/** One show result: metadata plus the body availability state. */
export type EvidenceVaultShowResult =
  | {
      readonly ok: true;
      readonly ref: string;
      readonly record: EvidenceRecord;
      readonly availability: EvidenceAvailability;
      readonly path: string;
    }
  | EvidenceVaultFailure;

/** One get result: verified metadata and body text. */
export type EvidenceVaultGetResult =
  | {
      readonly ok: true;
      readonly ref: string;
      readonly record: EvidenceRecord;
      readonly body: string;
      readonly bodyBytes: number;
      readonly path: string;
      readonly outPath?: string;
    }
  | EvidenceVaultFailure;

/** One listed entry: reference, metadata and availability. */
export type EvidenceVaultListEntry = {
  readonly ref: string;
  readonly record: EvidenceRecord;
  readonly availability: EvidenceAvailability;
};

/** One list result. */
export type EvidenceVaultListResult =
  | {
      readonly ok: true;
      readonly entries: readonly EvidenceVaultListEntry[];
      readonly path: string;
    }
  | EvidenceVaultFailure;

/** One keep result: the pinned record. */
export type EvidenceVaultKeepResult =
  | {
      readonly ok: true;
      readonly ref: string;
      readonly record: EvidenceRecord;
      readonly path: string;
    }
  | EvidenceVaultFailure;

/** One package entry: full record metadata plus base64-encoded raw body bytes. */
export type EvidencePackageEntry = {
  readonly ref: string;
  readonly record: EvidenceRecord;
  readonly bodyBytes: number;
  readonly bodySha256: string;
  readonly bodyBase64: string;
};

/** One self-contained delivery.evidence.package.v1 package manifest. */
export type EvidencePackage = {
  readonly schemaVersion: typeof EVIDENCE_PACKAGE_SCHEMA_ID;
  readonly repositoryId: string;
  readonly changeRef: string;
  readonly entries: readonly EvidencePackageEntry[];
};

/** One decoded package entry: verified record metadata plus raw body bytes. */
export type EvidencePackageDecodedEntry = {
  readonly ref: string;
  readonly record: EvidenceRecord;
  readonly bodyBytes: number;
  readonly bodySha256: string;
  readonly body: Uint8Array;
};

/** One record-and-body pair the pure package builder serializes. */
export type EvidencePackageBuildEntry = {
  readonly record: EvidenceRecord;
  readonly body: Uint8Array;
};

/** The inputs the pure package builder consumes. */
export type EvidencePackageBuildInput = {
  readonly repositoryId: string;
  readonly changeRef: string;
  readonly entries: readonly EvidencePackageBuildEntry[];
};

/** The pure package build result: deterministic bytes or a refusal. */
export type EvidencePackageBuildResult =
  | {
      readonly ok: true;
      readonly package: EvidencePackage;
      readonly bytes: Uint8Array;
      readonly entries: number;
      readonly bodyBytes: number;
      readonly packageSha256: string;
    }
  | { readonly ok: false; readonly refusal: EvidenceVaultRefusal };

/** The pure package parse result: decoded verified entries or a refusal. */
export type EvidencePackageParseResult =
  | {
      readonly ok: true;
      readonly package: EvidencePackage;
      readonly entries: readonly EvidencePackageDecodedEntry[];
      readonly bodyBytes: number;
    }
  | { readonly ok: false; readonly refusal: EvidenceVaultRefusal };

/** One archive request: write one package file at the destination path. */
export type EvidenceVaultArchiveRequest = {
  readonly context: EvidenceVaultContext;
  readonly destination: string;
};

/** One export request: write one package file or directory target. */
export type EvidenceVaultExportRequest = {
  readonly context: EvidenceVaultContext;
  readonly destination: string;
};

/** One unpack request: restore every record and body from a package file. */
export type EvidenceVaultUnpackRequest = {
  readonly context: EvidenceVaultContext;
  readonly packagePath: string;
};

/** One archive result: the written package path and its deterministic facts. */
export type EvidenceVaultArchiveResult =
  | {
      readonly ok: true;
      readonly packagePath: string;
      readonly entries: number;
      readonly bodyBytes: number;
      readonly packageBytes: number;
      readonly packageSha256: string;
    }
  | EvidenceVaultFailure;

/** One export result: the written package path and its deterministic facts. */
export type EvidenceVaultExportResult =
  | {
      readonly ok: true;
      readonly packagePath: string;
      readonly entries: number;
      readonly bodyBytes: number;
      readonly packageBytes: number;
      readonly packageSha256: string;
    }
  | EvidenceVaultFailure;

/** One unpack result: the package path, restored count and restored bytes. */
export type EvidenceVaultUnpackResult =
  | {
      readonly ok: true;
      readonly packagePath: string;
      readonly restored: number;
      readonly bodyBytes: number;
    }
  | EvidenceVaultFailure;

/** The injected pure rules the host adapter delegates decisions to. */
export type EvidenceVaultRules = {
  readonly validateContext: (context: EvidenceVaultContext) => EvidenceVaultRefusal | undefined;
  readonly validatePut: (request: EvidenceVaultPutRequest) => EvidenceVaultRefusal | undefined;
  readonly bodyCapRefusal: (bodyBytes: number) => EvidenceVaultRefusal | undefined;
  readonly changeCapRefusal: (
    currentTotalBytes: number,
    incomingBytes: number,
  ) => EvidenceVaultRefusal | undefined;
  readonly buildRecord: (input: EvidenceRecordBuildInput) => EvidenceRecord;
  readonly parseRecord: (value: unknown) => EvidenceRecord | undefined;
  readonly availabilityOf: (input: EvidenceAvailabilityInput) => EvidenceAvailability;
  readonly readRefusal: (input: {
    readonly availability: EvidenceAvailability;
    readonly ref: string;
    readonly record: EvidenceRecord;
  }) => EvidenceVaultRefusal | undefined;
  readonly keepRoleRefusal: (role: string | undefined) => EvidenceVaultRefusal | undefined;
  readonly keepRecord: (record: EvidenceRecord, role: string, nowIso: string) => EvidenceRecord;
  readonly packageBytes: (input: EvidencePackageBuildInput) => EvidencePackageBuildResult;
  readonly parsePackage: (value: unknown) => EvidencePackageParseResult;
};

/** The inputs the pure record builder composes into one record. */
export type EvidenceRecordBuildInput = {
  readonly context: EvidenceVaultContext;
  readonly kind: string;
  readonly summary: string;
  readonly trustLevel: EvidenceTrustLevel;
  readonly producer: EvidenceProducer;
  readonly contentHash: string;
  readonly bodyBytes: number;
};

/** The inputs the pure availability rule decides over. */
export type EvidenceAvailabilityInput = {
  readonly record: EvidenceRecord;
  readonly bodyExists: boolean;
  readonly computedHash?: string;
  readonly nowMs: number;
  readonly closeoutAt?: string;
};

/** The host vault store seam; every operation is synchronous and locked. */
export type EvidenceVaultStore = {
  readonly vaultRoot: string;
  readonly put: (request: EvidenceVaultPutRequest) => EvidenceVaultPutResult;
  readonly show: (request: EvidenceVaultReadRequest) => EvidenceVaultShowResult;
  readonly get: (request: EvidenceVaultReadRequest) => EvidenceVaultGetResult;
  readonly list: (request: EvidenceVaultListRequest) => EvidenceVaultListResult;
  readonly keep: (request: EvidenceVaultKeepRequest) => EvidenceVaultKeepResult;
  readonly archive: (request: EvidenceVaultArchiveRequest) => EvidenceVaultArchiveResult;
  readonly export: (request: EvidenceVaultExportRequest) => EvidenceVaultExportResult;
  readonly unpack: (request: EvidenceVaultUnpackRequest) => EvidenceVaultUnpackResult;
};
