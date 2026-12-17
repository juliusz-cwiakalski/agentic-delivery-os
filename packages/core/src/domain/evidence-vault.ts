/**
 * Pure evidence vault rules (GH-438 PH-03; AC-10, AC-11, AC-12).
 *
 * Runtime-neutral by construction: no filesystem, clock, randomness or env.
 * The host adapter performs the locked reads and writes and delegates every
 * decision (context validation, caps, retention, provenance, trust and content
 * hash integrity) to this module.
 */
import {
  EVIDENCE_BODY_MAX_BYTES,
  EVIDENCE_CHANGE_MAX_BYTES,
  EVIDENCE_DEFAULT_TRUST_LEVEL,
  EVIDENCE_KEEP_ROLES,
  EVIDENCE_PUT_ROLE,
  EVIDENCE_RECORD_SCHEMA_ID,
  EVIDENCE_RETENTION_DAYS,
  EVIDENCE_RETENTION_MS,
  EVIDENCE_TRUST_LEVELS,
  EVIDENCE_VAULT_DIRECTORY,
  type EvidenceAvailability,
  type EvidenceAvailabilityInput,
  type EvidenceIdentity,
  type EvidenceProducer,
  type EvidenceRecord,
  type EvidenceRecordBuildInput,
  type EvidenceTrustLevel,
  type EvidenceVaultContext,
  type EvidenceVaultPutRequest,
  type EvidenceVaultRefusal,
  type EvidenceVaultRules,
} from "#contracts";
import { sha256Hex } from "./sha256.js";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const isSingleLine = (value: unknown): value is string =>
  isNonEmptyString(value) && !value.includes("\n") && !value.includes("\r");

const CHANGE_REF_PATTERN = /^[A-Z][A-Z0-9]*-[0-9]+$/u;
const SEGMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u;
const CONTENT_HASH_PATTERN = /^[a-f0-9]{64}$/u;

/** Whether a value is one of the closed trust levels. */
export const isEvidenceTrustLevel = (value: unknown): value is EvidenceTrustLevel =>
  typeof value === "string" && (EVIDENCE_TRUST_LEVELS as readonly string[]).includes(value);

/** Whether a role may keep an evidence reference (PM or CEO only). */
export const isEvidenceKeepRole = (value: unknown): boolean =>
  typeof value === "string" && (EVIDENCE_KEEP_ROLES as readonly string[]).includes(value);

/** Whether a role may write evidence; absent defaults to the tool role. */
export const isEvidencePutRole = (role: string | undefined): boolean =>
  role === undefined || role === EVIDENCE_PUT_ROLE;

/** Whether a value is a lowercase 64-hex content hash. */
export const isEvidenceContentHash = (value: unknown): value is string =>
  typeof value === "string" && CONTENT_HASH_PATTERN.test(value);

/** Whether a value is a safe single path segment under the vault root. */
export const isEvidenceSafeSegment = (value: unknown): value is string =>
  typeof value === "string" && SEGMENT_PATTERN.test(value);

/** The qualified change identity: stable repository id plus the change ref. */
export const evidenceQualifiedChangeId = (repositoryId: string, changeRef: string): string =>
  `${repositoryId}:${changeRef}`;

/** The pure environment fingerprint over injected platform and toolchain facts. */
export const evidenceEnvironmentFingerprint = (input: {
  readonly platform: string;
  readonly arch: string;
  readonly bunVersion: string;
  readonly pnpmVersion: string;
  readonly nodeVersion: string;
}): string =>
  sha256Hex(
    [
      `platform ${input.platform}`,
      `arch ${input.arch}`,
      `bun ${input.bunVersion}`,
      `pnpm ${input.pnpmVersion}`,
      `node ${input.nodeVersion}`,
      "",
    ].join("\n"),
  );

const refusal = (
  code: EvidenceVaultRefusal["code"],
  detail: string,
  retryable?: boolean,
): EvidenceVaultRefusal => ({
  code,
  detail,
  ...(retryable === undefined ? {} : { retryable }),
});

const invalid = (detail: string): EvidenceVaultRefusal => refusal("change.schema.invalid", detail);

/** Whether a closeout-anchored, unkept body is past its 90-day retention. */
export const evidenceRetentionExpired = (input: {
  readonly kept: boolean;
  readonly closeoutAt: string | undefined;
  readonly nowMs: number;
}): boolean => {
  if (input.kept) return false;
  if (input.closeoutAt === undefined) return false;
  const closeoutMs = Date.parse(input.closeoutAt);
  if (!Number.isFinite(closeoutMs)) return false;
  return input.nowMs - closeoutMs > EVIDENCE_RETENTION_MS;
};

/** Whether a recorded content hash matches the recomputed hash of the body. */
export const evidenceIntegrityMatches = (recorded: string, computed: string): boolean =>
  isEvidenceContentHash(recorded) &&
  isEvidenceContentHash(computed) &&
  recorded.toLowerCase() === computed.toLowerCase();

/** The per-body cap refusal naming the body size and the cap; undefined below/at cap. */
export const evidenceBodyCapRefusal = (bodyBytes: number): EvidenceVaultRefusal | undefined => {
  if (!Number.isInteger(bodyBytes) || bodyBytes < 0) {
    return invalid(`the evidence body size ${String(bodyBytes)} is not a non-negative byte count`);
  }
  if (bodyBytes <= EVIDENCE_BODY_MAX_BYTES) return undefined;
  return invalid(
    `the evidence body size ${bodyBytes} bytes exceeds the per-body size cap of ${EVIDENCE_BODY_MAX_BYTES} bytes`,
  );
};

/** The per-change cap refusal naming the total and cap; undefined at/below cap. */
export const evidenceChangeCapRefusal = (
  currentTotalBytes: number,
  incomingBytes: number,
): EvidenceVaultRefusal | undefined => {
  const total = currentTotalBytes + incomingBytes;
  if (total <= EVIDENCE_CHANGE_MAX_BYTES) return undefined;
  return invalid(
    `the change total ${total} bytes (existing ${currentTotalBytes} plus body ${incomingBytes}) exceeds the per-change size cap of ${EVIDENCE_CHANGE_MAX_BYTES} bytes`,
  );
};

/** Refuse a put role other than the tool; absent defaults to the tool. */
export const evidencePutRoleRefusal = (
  role: string | undefined,
): EvidenceVaultRefusal | undefined => {
  if (isEvidencePutRole(role)) return undefined;
  return refusal(
    "change.command.not-allowed",
    `the role ${role ?? "(absent)"} may not write evidence; evidence put is tool-only`,
  );
};

/** Refuse a keep role other than PM or CEO. */
export const evidenceKeepRoleRefusal = (
  role: string | undefined,
): EvidenceVaultRefusal | undefined => {
  if (isEvidenceKeepRole(role)) return undefined;
  return refusal(
    "change.command.not-allowed",
    `the role ${role ?? "(absent)"} may not keep evidence; only ${EVIDENCE_KEEP_ROLES.join(" or ")} may pin a reference`,
  );
};

/** Validate the injected vault context, naming each invalid field. */
export const validateEvidenceContext = (
  context: EvidenceVaultContext,
): EvidenceVaultRefusal | undefined => {
  if (!isEvidenceSafeSegment(context.repositoryId)) {
    return invalid("the evidence repository id must be a safe path segment");
  }
  if (typeof context.changeRef !== "string" || !CHANGE_REF_PATTERN.test(context.changeRef)) {
    return invalid(
      `the evidence change ref ${String(context.changeRef)} is not a valid change ref`,
    );
  }
  if (context.changeId !== evidenceQualifiedChangeId(context.repositoryId, context.changeRef)) {
    return invalid("the qualified change identity does not match the repository id and change ref");
  }
  if (!isNonEmptyString(context.commit)) return invalid("the evidence commit is missing");
  if (!isNonEmptyString(context.tree)) return invalid("the evidence tree is missing");
  if (!isNonEmptyString(context.environmentFingerprint)) {
    return invalid("the evidence environment fingerprint is missing");
  }
  if (!isNonEmptyString(context.attemptId)) return invalid("the evidence attempt id is missing");
  if (!Number.isFinite(context.nowMs) || context.nowMs < 0) {
    return invalid("the evidence clock reading is invalid");
  }
  if (!isNonEmptyString(context.nowIso)) return invalid("the evidence timestamp is missing");
  if (
    context.branch !== undefined &&
    (typeof context.branch !== "string" || context.branch.length > 512)
  ) {
    return invalid("the evidence branch metadata is over-bound");
  }
  if (context.ref !== undefined && (typeof context.ref !== "string" || context.ref.length > 512)) {
    return invalid("the evidence ref metadata is over-bound");
  }
  if (
    context.closeoutAt !== undefined &&
    (typeof context.closeoutAt !== "string" || context.closeoutAt.length === 0)
  ) {
    return invalid("the evidence closeout timestamp is malformed");
  }
  return undefined;
};

/** Validate a put request's structural and provenance fields. */
export const validateEvidencePut = (
  request: EvidenceVaultPutRequest,
): EvidenceVaultRefusal | undefined => {
  const contextIssue = validateEvidenceContext(request.context);
  if (contextIssue !== undefined) return contextIssue;
  if (!isEvidenceTrustLevel(request.trustLevel)) {
    return invalid(
      `the evidence trust level ${String(request.trustLevel)} is not one of ${EVIDENCE_TRUST_LEVELS.join(", ")}`,
    );
  }
  if (!isSingleLine(request.kind) || request.kind.length > 128) {
    return invalid("the evidence kind must be a non-empty single-line string");
  }
  if (
    typeof request.summary !== "string" ||
    request.summary.length === 0 ||
    request.summary.length > 4096
  ) {
    return invalid("the evidence summary must be a non-empty string");
  }
  if (!(request.body instanceof Uint8Array)) {
    return invalid("the evidence body must be a byte array");
  }
  const producer = request.producer as unknown;
  if (!isRecord(producer)) {
    return invalid("the evidence producer is missing");
  }
  const producerField = (field: keyof EvidenceProducer, bound: number): boolean => {
    const value = producer[field];
    return typeof value === "string" && value.trim().length > 0 && value.length <= bound;
  };
  if (
    !producerField("role", 128) ||
    !producerField("command", 4096) ||
    !producerField("toolVersion", 128)
  ) {
    return invalid("the evidence producer must name role, command and tool version");
  }
  return undefined;
};

/** Build one record from validated put facts; trust never upgrades. */
export const buildEvidenceRecord = (input: EvidenceRecordBuildInput): EvidenceRecord => {
  const identity: EvidenceIdentity = {
    repositoryId: input.context.repositoryId,
    changeId: input.context.changeId,
    attemptId: input.context.attemptId,
    contentHash: input.contentHash,
  };
  return {
    schemaVersion: EVIDENCE_RECORD_SCHEMA_ID,
    identity,
    changeRef: input.context.changeRef,
    kind: input.kind,
    summary: input.summary,
    bodyBytes: input.bodyBytes,
    producer: {
      role: input.producer.role,
      command: input.producer.command,
      toolVersion: input.producer.toolVersion,
    },
    commit: input.context.commit,
    tree: input.context.tree,
    environmentFingerprint: input.context.environmentFingerprint,
    trustLevel: input.trustLevel,
    ...(input.context.branch === undefined ? {} : { branch: input.context.branch }),
    ...(input.context.ref === undefined ? {} : { ref: input.context.ref }),
    createdAt: input.context.nowIso,
  };
};

/** Parse one stored metadata value, or `undefined` when malformed. */
export const parseEvidenceRecord = (value: unknown): EvidenceRecord | undefined => {
  if (!isRecord(value)) return undefined;
  if (value.schemaVersion !== EVIDENCE_RECORD_SCHEMA_ID) return undefined;
  const identityValue = value.identity;
  if (!isRecord(identityValue)) return undefined;
  if (
    !isEvidenceSafeSegment(identityValue.repositoryId) ||
    !isNonEmptyString(identityValue.changeId) ||
    !isNonEmptyString(identityValue.attemptId) ||
    !isEvidenceContentHash(identityValue.contentHash)
  ) {
    return undefined;
  }
  if (!isNonEmptyString(value.changeRef) || !isNonEmptyString(value.kind)) return undefined;
  if (typeof value.summary !== "string") return undefined;
  if (
    typeof value.bodyBytes !== "number" ||
    !Number.isInteger(value.bodyBytes) ||
    value.bodyBytes < 0
  ) {
    return undefined;
  }
  const producer = value.producer;
  if (!isRecord(producer)) return undefined;
  if (
    !isNonEmptyString(producer.role) ||
    !isNonEmptyString(producer.command) ||
    !isNonEmptyString(producer.toolVersion)
  ) {
    return undefined;
  }
  if (
    !isNonEmptyString(value.commit) ||
    !isNonEmptyString(value.tree) ||
    !isNonEmptyString(value.environmentFingerprint)
  ) {
    return undefined;
  }
  if (!isEvidenceTrustLevel(value.trustLevel)) return undefined;
  if (!isNonEmptyString(value.createdAt)) return undefined;
  if (value.branch !== undefined && typeof value.branch !== "string") return undefined;
  if (value.ref !== undefined && typeof value.ref !== "string") return undefined;
  if (value.kept !== undefined && typeof value.kept !== "boolean") return undefined;
  if (value.keptAt !== undefined && typeof value.keptAt !== "string") return undefined;
  if (value.keptBy !== undefined && typeof value.keptBy !== "string") return undefined;
  return {
    schemaVersion: EVIDENCE_RECORD_SCHEMA_ID,
    identity: {
      repositoryId: identityValue.repositoryId,
      changeId: identityValue.changeId,
      attemptId: identityValue.attemptId,
      contentHash: identityValue.contentHash,
    },
    changeRef: value.changeRef,
    kind: value.kind,
    summary: value.summary,
    bodyBytes: value.bodyBytes,
    producer: {
      role: producer.role,
      command: producer.command,
      toolVersion: producer.toolVersion,
    },
    commit: value.commit,
    tree: value.tree,
    environmentFingerprint: value.environmentFingerprint,
    trustLevel: value.trustLevel,
    ...(value.branch === undefined ? {} : { branch: value.branch }),
    ...(value.ref === undefined ? {} : { ref: value.ref }),
    createdAt: value.createdAt,
    ...(value.kept === undefined ? {} : { kept: value.kept }),
    ...(value.keptAt === undefined ? {} : { keptAt: value.keptAt }),
    ...(value.keptBy === undefined ? {} : { keptBy: value.keptBy }),
  };
};

/** Decide whether a stored body is available, missing, expired or tampered. */
export const evidenceAvailabilityOf = (input: EvidenceAvailabilityInput): EvidenceAvailability => {
  if (!input.bodyExists) return "missing";
  if (
    evidenceRetentionExpired({
      kept: input.record.kept === true,
      closeoutAt: input.closeoutAt,
      nowMs: input.nowMs,
    })
  ) {
    return "expired";
  }
  if (
    input.computedHash !== undefined &&
    !evidenceIntegrityMatches(input.record.identity.contentHash, input.computedHash)
  ) {
    return "integrity-failure";
  }
  return "available";
};

/** Map a non-available body state to its refusal; `available` never refuses. */
export const evidenceReadRefusal = (input: {
  readonly availability: EvidenceAvailability;
  readonly ref: string;
  readonly record: EvidenceRecord;
}): EvidenceVaultRefusal | undefined => {
  switch (input.availability) {
    case "available":
      return undefined;
    case "missing":
      return refusal(
        "change.ref.unresolved",
        `the evidence body ${input.ref} is absent: the stored body is missing`,
      );
    case "expired":
      return refusal(
        "change.ref.unresolved",
        `the evidence body ${input.ref} is absent: expired ${EVIDENCE_RETENTION_DAYS} days after closeout`,
      );
    case "integrity-failure":
      return refusal(
        "state.store.torn",
        `the evidence body ${input.ref} failed its content hash integrity check: the computed hash does not match the recorded hash ${input.record.identity.contentHash} (hash mismatch)`,
      );
    default:
      return refusal("change.ref.unresolved", `the evidence body ${input.ref} is absent`);
  }
};

/** Pin one record as kept by role at nowIso; no expiry or release exists in T5. */
export const markEvidenceKept = (
  record: EvidenceRecord,
  role: string,
  nowIso: string,
): EvidenceRecord => ({
  ...record,
  kept: true,
  keptAt: nowIso,
  keptBy: role,
});

/** The one pure rules object the host adapter delegates every decision to. */
export const evidenceVaultRules: EvidenceVaultRules = {
  validateContext: validateEvidenceContext,
  validatePut: validateEvidencePut,
  bodyCapRefusal: evidenceBodyCapRefusal,
  changeCapRefusal: evidenceChangeCapRefusal,
  buildRecord: buildEvidenceRecord,
  parseRecord: parseEvidenceRecord,
  availabilityOf: evidenceAvailabilityOf,
  readRefusal: evidenceReadRefusal,
  keepRoleRefusal: evidenceKeepRoleRefusal,
  keepRecord: markEvidenceKept,
};

/** The vault root under one configured project state root (never a worktree). */
export const evidenceVaultRoot = (stateRoot: string): string =>
  `${stateRoot.replace(/[\\/]+$/u, "")}/${EVIDENCE_VAULT_DIRECTORY}`;

/** The default trust level exported for command surfaces. */
export const evidenceDefaultTrustLevel: EvidenceTrustLevel = EVIDENCE_DEFAULT_TRUST_LEVEL;
