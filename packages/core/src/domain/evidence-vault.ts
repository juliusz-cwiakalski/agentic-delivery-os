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
  EVIDENCE_KINDS,
  EVIDENCE_PACKAGE_MAX_BYTES,
  EVIDENCE_PACKAGE_SCHEMA_ID,
  EVIDENCE_PUT_ROLE,
  EVIDENCE_RECORD_SCHEMA_ID,
  EVIDENCE_RETENTION_DAYS,
  EVIDENCE_RETENTION_MS,
  EVIDENCE_TRUST_LEVELS,
  EVIDENCE_VAULT_DIRECTORY,
  type EvidenceAvailability,
  type EvidenceAvailabilityInput,
  type EvidenceIdentity,
  type EvidenceKind,
  type EvidencePackage,
  type EvidencePackageBuildEntry,
  type EvidencePackageBuildInput,
  type EvidencePackageBuildResult,
  type EvidencePackageDecodedEntry,
  type EvidencePackageEntry,
  type EvidencePackageParseResult,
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

/** Whether a value is one of the closed evidence kinds. */
export const isEvidenceKind = (value: unknown): value is EvidenceKind =>
  typeof value === "string" && (EVIDENCE_KINDS as readonly string[]).includes(value);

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
  if (!isEvidenceKind(request.kind)) {
    return invalid(
      `the evidence kind ${String(request.kind)} is not one of ${EVIDENCE_KINDS.join(", ")}`,
    );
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
  if (!isNonEmptyString(value.changeRef) || !isSingleLine(value.kind)) return undefined;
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

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const base64Encode = (bytes: Uint8Array): string => {
  let output = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const byte0 = bytes[index] ?? 0;
    const hasByte1 = index + 1 < bytes.length;
    const hasByte2 = index + 2 < bytes.length;
    const byte1 = hasByte1 ? (bytes[index + 1] ?? 0) : 0;
    const byte2 = hasByte2 ? (bytes[index + 2] ?? 0) : 0;
    const triple = (byte0 << 16) | (byte1 << 8) | byte2;
    output += BASE64_ALPHABET[(triple >> 18) & 63] ?? "";
    output += BASE64_ALPHABET[(triple >> 12) & 63] ?? "";
    output += hasByte1 ? (BASE64_ALPHABET[(triple >> 6) & 63] ?? "") : "=";
    output += hasByte2 ? (BASE64_ALPHABET[triple & 63] ?? "") : "=";
  }
  return output;
};

const base64Value = (character: string | undefined): number | undefined => {
  if (character === undefined || character.length !== 1) return undefined;
  const code = character.charCodeAt(0);
  if (code >= 65 && code <= 90) return code - 65;
  if (code >= 97 && code <= 122) return code - 71;
  if (code >= 48 && code <= 57) return code + 4;
  if (character === "+") return 62;
  if (character === "/") return 63;
  return undefined;
};

const base64Decode = (value: string): Uint8Array | undefined => {
  if (value.length === 0) return new Uint8Array();
  if (value.length % 4 !== 0) return undefined;
  const output: number[] = [];
  for (let offset = 0; offset < value.length; offset += 4) {
    const last = offset + 4 === value.length;
    const c0 = value[offset];
    const c1 = value[offset + 1];
    const c2 = value[offset + 2];
    const c3 = value[offset + 3];
    const v0 = base64Value(c0);
    const v1 = base64Value(c1);
    if (v0 === undefined || v1 === undefined) return undefined;
    if (c2 === "=") {
      if (!last || c3 !== "=") return undefined;
      if ((v1 & 0x0f) !== 0) return undefined;
      output.push((v0 << 2) | (v1 >> 4));
      continue;
    }
    const v2 = base64Value(c2);
    if (v2 === undefined) return undefined;
    if (c3 === "=") {
      if (!last) return undefined;
      if ((v2 & 0x03) !== 0) return undefined;
      output.push((v0 << 2) | (v1 >> 4), ((v1 & 0x0f) << 4) | (v2 >> 2));
      continue;
    }
    const v3 = base64Value(c3);
    if (v3 === undefined) return undefined;
    output.push(
      (v0 << 2) | (v1 >> 4),
      ((v1 & 0x0f) << 4) | (v2 >> 2),
      ((v2 & 0x03) << 6) | v3,
    );
  }
  return Uint8Array.from(output);
};

const SHA256_ROUND_CONSTANTS = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
] as const;

const sha256RotateRight = (value: number, bits: number): number =>
  ((value >>> bits) | (value << (32 - bits))) >>> 0;

/** Return the lowercase 64-hex SHA-256 digest of raw bytes (pure). */
const sha256HexBytes = (input: Uint8Array): string => {
  const padded: number[] = [];
  for (const byte of input) padded.push(byte & 0xff);
  const bitLength = input.byteLength * 8;
  padded.push(0x80);
  while (padded.length % 64 !== 56) padded.push(0x00);
  const high = Math.floor(bitLength / 0x100000000);
  const low = bitLength >>> 0;
  for (let shift = 24; shift >= 0; shift -= 8) padded.push((high >>> shift) & 0xff);
  for (let shift = 24; shift >= 0; shift -= 8) padded.push((low >>> shift) & 0xff);

  const state = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const schedule = Array<number>(64).fill(0);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let index = 0; index < 16; index += 1) {
      const base = offset + index * 4;
      schedule[index] =
        (((padded[base] ?? 0) << 24) |
          ((padded[base + 1] ?? 0) << 16) |
          ((padded[base + 2] ?? 0) << 8) |
          (padded[base + 3] ?? 0)) >>>
        0;
    }
    for (let index = 16; index < 64; index += 1) {
      const prior15 = schedule[index - 15] ?? 0;
      const prior2 = schedule[index - 2] ?? 0;
      const sigma0 =
        sha256RotateRight(prior15, 7) ^ sha256RotateRight(prior15, 18) ^ (prior15 >>> 3);
      const sigma1 =
        sha256RotateRight(prior2, 17) ^ sha256RotateRight(prior2, 19) ^ (prior2 >>> 10);
      schedule[index] =
        ((schedule[index - 16] ?? 0) + sigma0 + (schedule[index - 7] ?? 0) + sigma1) >>> 0;
    }
    let a = state[0] ?? 0;
    let b = state[1] ?? 0;
    let c = state[2] ?? 0;
    let d = state[3] ?? 0;
    let e = state[4] ?? 0;
    let f = state[5] ?? 0;
    let g = state[6] ?? 0;
    let h = state[7] ?? 0;
    for (let index = 0; index < 64; index += 1) {
      const sigma1 = sha256RotateRight(e, 6) ^ sha256RotateRight(e, 11) ^ sha256RotateRight(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 =
        (h + sigma1 + ch + (SHA256_ROUND_CONSTANTS[index] ?? 0) + (schedule[index] ?? 0)) >>> 0;
      const sigma0 = sha256RotateRight(a, 2) ^ sha256RotateRight(a, 13) ^ sha256RotateRight(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (sigma0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    state[0] = ((state[0] ?? 0) + a) >>> 0;
    state[1] = ((state[1] ?? 0) + b) >>> 0;
    state[2] = ((state[2] ?? 0) + c) >>> 0;
    state[3] = ((state[3] ?? 0) + d) >>> 0;
    state[4] = ((state[4] ?? 0) + e) >>> 0;
    state[5] = ((state[5] ?? 0) + f) >>> 0;
    state[6] = ((state[6] ?? 0) + g) >>> 0;
    state[7] = ((state[7] ?? 0) + h) >>> 0;
  }
  return state.map((value) => value.toString(16).padStart(8, "0")).join("");
};

const canonicalRecord = (record: EvidenceRecord): Record<string, unknown> => ({
  schemaVersion: record.schemaVersion,
  identity: {
    repositoryId: record.identity.repositoryId,
    changeId: record.identity.changeId,
    attemptId: record.identity.attemptId,
    contentHash: record.identity.contentHash,
  },
  changeRef: record.changeRef,
  kind: record.kind,
  summary: record.summary,
  bodyBytes: record.bodyBytes,
  producer: {
    role: record.producer.role,
    command: record.producer.command,
    toolVersion: record.producer.toolVersion,
  },
  commit: record.commit,
  tree: record.tree,
  environmentFingerprint: record.environmentFingerprint,
  trustLevel: record.trustLevel,
  ...(record.branch === undefined ? {} : { branch: record.branch }),
  ...(record.ref === undefined ? {} : { ref: record.ref }),
  createdAt: record.createdAt,
  ...(record.kept === undefined ? {} : { kept: record.kept }),
  ...(record.keptAt === undefined ? {} : { keptAt: record.keptAt }),
  ...(record.keptBy === undefined ? {} : { keptBy: record.keptBy }),
});

const candidateRefOf = (value: unknown): string => {
  if (!isRecord(value)) return "(unknown)";
  const identity = value.identity;
  if (!isRecord(identity)) return "(unknown)";
  const hash = identity.contentHash;
  return typeof hash === "string" && hash.length > 0 ? hash : "(unknown)";
};

const packageRefusal = (
  code: EvidenceVaultRefusal["code"],
  detail: string,
): EvidencePackageBuildResult => ({ ok: false, refusal: refusal(code, detail) });

const parseRefusal = (
  code: EvidenceVaultRefusal["code"],
  detail: string,
): EvidencePackageParseResult => ({ ok: false, refusal: refusal(code, detail) });

/** Build deterministic delivery.evidence.package.v1 bytes from records and bodies. */
const evidencePackageBytes = (input: EvidencePackageBuildInput): EvidencePackageBuildResult => {
  if (!isEvidenceSafeSegment(input.repositoryId)) {
    return packageRefusal("change.schema.invalid", "the evidence package repository id is invalid");
  }
  if (typeof input.changeRef !== "string" || !CHANGE_REF_PATTERN.test(input.changeRef)) {
    return packageRefusal("change.schema.invalid", "the evidence package change ref is invalid");
  }
  if (!Array.isArray(input.entries)) {
    return packageRefusal("change.schema.invalid", "the evidence package entries are missing");
  }
  const seen = new Set<string>();
  const entries: EvidencePackageEntry[] = [];
  const orderedRefs: { readonly ref: string; readonly entry: EvidencePackageBuildEntry }[] = [];
  for (const rawEntry of input.entries) {
    const record = parseEvidenceRecord(rawEntry.record);
    if (record === undefined) {
      return packageRefusal(
        "state.store.torn",
        `the evidence record metadata for entry ${candidateRefOf(rawEntry.record)} is malformed or corrupt`,
      );
    }
    const ref = record.identity.contentHash;
    if (seen.has(ref)) {
      return packageRefusal(
        "change.schema.invalid",
        `the evidence package contains a duplicate entry for reference ${ref}`,
      );
    }
    seen.add(ref);
    if (!(rawEntry.body instanceof Uint8Array)) {
      return packageRefusal(
        "state.store.torn",
        `the evidence body for reference ${ref} is not a byte array`,
      );
    }
    const body = rawEntry.body;
    if (record.bodyBytes !== body.byteLength) {
      return packageRefusal(
        "state.store.torn",
        `the evidence body for reference ${ref} is ${body.byteLength} bytes but the record declares ${record.bodyBytes}`,
      );
    }
    const bodySha256 = sha256HexBytes(body);
    if (!evidenceIntegrityMatches(record.identity.contentHash, bodySha256)) {
      return packageRefusal(
        "state.store.torn",
        `the evidence body for reference ${ref} failed its content hash integrity check (hash mismatch)`,
      );
    }
    if (record.changeRef !== input.changeRef) {
      return packageRefusal(
        "change.schema.invalid",
        `the evidence record ${ref} change ref ${record.changeRef} does not match the package change ref ${input.changeRef}`,
      );
    }
    if (record.identity.repositoryId !== input.repositoryId) {
      return packageRefusal(
        "change.schema.invalid",
        `the evidence record ${ref} repository id does not match the package repository id`,
      );
    }
    orderedRefs.push({ ref, entry: rawEntry });
  }
  orderedRefs.sort((left, right) => (left.ref < right.ref ? -1 : left.ref > right.ref ? 1 : 0));
  let totalBodyBytes = 0;
  for (const ordered of orderedRefs) {
    const record = parseEvidenceRecord(ordered.entry.record);
    if (record === undefined) {
      return packageRefusal(
        "state.store.torn",
        `the evidence record metadata for entry ${ordered.ref} is malformed or corrupt`,
      );
    }
    const body = ordered.entry.body;
    if (!(body instanceof Uint8Array)) {
      return packageRefusal(
        "state.store.torn",
        `the evidence body for reference ${ordered.ref} is not a byte array`,
      );
    }
    const bodyCap = evidenceBodyCapRefusal(body.byteLength);
    if (bodyCap !== undefined) {
      return { ok: false, refusal: bodyCap };
    }
    const changeCap = evidenceChangeCapRefusal(totalBodyBytes, body.byteLength);
    if (changeCap !== undefined) {
      return { ok: false, refusal: changeCap };
    }
    totalBodyBytes += body.byteLength;
    entries.push({
      ref: ordered.ref,
      record,
      bodyBytes: body.byteLength,
      bodySha256: record.identity.contentHash,
      bodyBase64: base64Encode(body),
    });
  }
  const pkg: EvidencePackage = {
    schemaVersion: EVIDENCE_PACKAGE_SCHEMA_ID,
    repositoryId: input.repositoryId,
    changeRef: input.changeRef,
    entries,
  };
  const canonical = {
    schemaVersion: pkg.schemaVersion,
    repositoryId: pkg.repositoryId,
    changeRef: pkg.changeRef,
    entries: pkg.entries.map((entry) => ({
      ref: entry.ref,
      record: canonicalRecord(entry.record),
      bodyBytes: entry.bodyBytes,
      bodySha256: entry.bodySha256,
      bodyBase64: entry.bodyBase64,
    })),
  };
  const bytes = new TextEncoder().encode(`${JSON.stringify(canonical)}\n`);
  if (bytes.byteLength > EVIDENCE_PACKAGE_MAX_BYTES) {
    return packageRefusal(
      "change.schema.invalid",
      `the evidence package size ${bytes.byteLength} bytes exceeds the package size cap of ${EVIDENCE_PACKAGE_MAX_BYTES} bytes`,
    );
  }
  return {
    ok: true,
    package: pkg,
    bytes,
    entries: entries.length,
    bodyBytes: totalBodyBytes,
    packageSha256: sha256HexBytes(bytes),
  };
};

/** Parse and validate a delivery.evidence.package.v1 value into decoded entries. */
const parseEvidencePackage = (value: unknown): EvidencePackageParseResult => {
  if (!isRecord(value)) {
    return parseRefusal("change.schema.invalid", "the evidence package is not a JSON object");
  }
  if (value.schemaVersion !== EVIDENCE_PACKAGE_SCHEMA_ID) {
    return parseRefusal(
      "change.schema.invalid",
      `the evidence package schemaVersion ${String(value.schemaVersion)} is not ${EVIDENCE_PACKAGE_SCHEMA_ID}`,
    );
  }
  const repositoryId = value.repositoryId;
  if (!isEvidenceSafeSegment(repositoryId)) {
    return parseRefusal(
      "change.schema.invalid",
      "the evidence package repositoryId is not a safe repository id",
    );
  }
  const changeRef = value.changeRef;
  if (typeof changeRef !== "string" || !CHANGE_REF_PATTERN.test(changeRef)) {
    return parseRefusal(
      "change.schema.invalid",
      `the evidence package changeRef ${String(changeRef)} is not a valid change ref`,
    );
  }
  const rawEntries = value.entries;
  if (!Array.isArray(rawEntries)) {
    return parseRefusal("change.schema.invalid", "the evidence package entries are missing");
  }
  const seen = new Set<string>();
  const decoded: EvidencePackageDecodedEntry[] = [];
  const parsedEntries: EvidencePackageEntry[] = [];
  let totalBodyBytes = 0;
  for (const rawEntry of rawEntries) {
    if (!isRecord(rawEntry)) {
      return parseRefusal("change.schema.invalid", "an evidence package entry is malformed");
    }
    const record = parseEvidenceRecord(rawEntry.record);
    if (record === undefined) {
      return parseRefusal(
        "change.schema.invalid",
        `the evidence package entry ${String(rawEntry.ref)} record metadata is malformed or invalid`,
      );
    }
    const ref = record.identity.contentHash;
    if (rawEntry.ref !== ref) {
      return parseRefusal(
        "change.schema.invalid",
        `the evidence package entry ref ${String(rawEntry.ref)} does not match the record content hash ${ref}`,
      );
    }
    if (seen.has(ref)) {
      return parseRefusal(
        "change.schema.invalid",
        `the evidence package contains a duplicate entry for reference ${ref}`,
      );
    }
    seen.add(ref);
    if (record.changeRef !== changeRef) {
      return parseRefusal(
        "change.schema.invalid",
        `the evidence record ${ref} change ref ${record.changeRef} does not match the package change ref ${changeRef}`,
      );
    }
    if (record.identity.repositoryId !== repositoryId) {
      return parseRefusal(
        "change.schema.invalid",
        `the evidence record ${ref} repository id does not match the package repository id`,
      );
    }
    if (record.identity.changeId !== evidenceQualifiedChangeId(repositoryId, changeRef)) {
      return parseRefusal(
        "change.schema.invalid",
        `the evidence record ${ref} qualified change identity does not match the package identity`,
      );
    }
    if (typeof rawEntry.bodyBytes !== "number" || !Number.isInteger(rawEntry.bodyBytes) || rawEntry.bodyBytes < 0) {
      return parseRefusal(
        "change.schema.invalid",
        `the evidence package entry ${ref} bodyBytes is not a non-negative integer`,
      );
    }
    if (rawEntry.bodyBytes !== record.bodyBytes) {
      return parseRefusal(
        "change.schema.invalid",
        `the evidence package entry ${ref} bodyBytes ${String(rawEntry.bodyBytes)} does not match the record bodyBytes ${record.bodyBytes}`,
      );
    }
    if (typeof rawEntry.bodySha256 !== "string" || rawEntry.bodySha256 !== ref) {
      return parseRefusal(
        "change.schema.invalid",
        `the evidence package entry ${ref} bodySha256 does not match the record content hash`,
      );
    }
    if (typeof rawEntry.bodyBase64 !== "string") {
      return parseRefusal(
        "change.schema.invalid",
        `the evidence package entry ${ref} bodyBase64 is missing`,
      );
    }
    const body = base64Decode(rawEntry.bodyBase64);
    if (body === undefined) {
      return parseRefusal(
        "change.schema.invalid",
        `the evidence package entry ${ref} bodyBase64 is not valid base64`,
      );
    }
    if (body.byteLength !== record.bodyBytes) {
      return parseRefusal(
        "change.schema.invalid",
        `the evidence package entry ${ref} decoded body length ${body.byteLength} does not match bodyBytes ${record.bodyBytes}`,
      );
    }
    const computed = sha256HexBytes(body);
    if (!evidenceIntegrityMatches(ref, computed)) {
      return parseRefusal(
        "state.store.torn",
        `the evidence package entry ${ref} body failed its SHA-256 integrity check (hash mismatch)`,
      );
    }
    const bodyCap = evidenceBodyCapRefusal(body.byteLength);
    if (bodyCap !== undefined) {
      return { ok: false, refusal: bodyCap };
    }
    const changeCap = evidenceChangeCapRefusal(totalBodyBytes, body.byteLength);
    if (changeCap !== undefined) {
      return { ok: false, refusal: changeCap };
    }
    totalBodyBytes += body.byteLength;
    parsedEntries.push({
      ref,
      record,
      bodyBytes: body.byteLength,
      bodySha256: ref,
      bodyBase64: rawEntry.bodyBase64,
    });
    decoded.push({
      ref,
      record,
      bodyBytes: body.byteLength,
      bodySha256: ref,
      body,
    });
  }
  parsedEntries.sort((left, right) => (left.ref < right.ref ? -1 : left.ref > right.ref ? 1 : 0));
  const orderedDecoded = [...decoded].sort((left, right) =>
    left.ref < right.ref ? -1 : left.ref > right.ref ? 1 : 0,
  );
  const pkg: EvidencePackage = {
    schemaVersion: EVIDENCE_PACKAGE_SCHEMA_ID,
    repositoryId,
    changeRef,
    entries: parsedEntries,
  };
  return {
    ok: true,
    package: pkg,
    entries: orderedDecoded,
    bodyBytes: totalBodyBytes,
  };
};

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
  packageBytes: evidencePackageBytes,
  parsePackage: parseEvidencePackage,
};

/** The vault root under one configured project state root (never a worktree). */
export const evidenceVaultRoot = (stateRoot: string): string =>
  `${stateRoot.replace(/[\\/]+$/u, "")}/${EVIDENCE_VAULT_DIRECTORY}`;

/** The default trust level exported for command surfaces. */
export const evidenceDefaultTrustLevel: EvidenceTrustLevel = EVIDENCE_DEFAULT_TRUST_LEVEL;
