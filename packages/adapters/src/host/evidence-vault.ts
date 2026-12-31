/**
 * The host-level evidence vault store (GH-438 PH-03; AC-10, AC-11, AC-12).
 *
 * Files live under `<project state root>/evidence/` beside telemetry and never
 * inside a worktree: `<repoId>/<changeRef>/bodies/<contentHash>` holds the raw
 * body and `<repoId>/<changeRef>/records/<contentHash>.json` holds its
 * metadata. Every write runs behind one exclusive vault lock and becomes
 * visible through a same-directory temporary file and a rename, so concurrent
 * writers never leave a partial body or an interleaved record. No absolute
 * host path is persisted.
 */
import { createHash } from "node:crypto";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  EVIDENCE_LOCK_FILE_NAME,
  EVIDENCE_LOCK_MAX_ATTEMPTS,
  EVIDENCE_LOCK_RETRY_MS,
  EVIDENCE_PACKAGE_FILE_SUFFIX,
  EVIDENCE_PACKAGE_MAX_BYTES,
  EVIDENCE_RECORD_FILE_SUFFIX,
  EVIDENCE_VAULT_DIRECTORY,
  type EvidenceRecord,
  type EvidenceVaultArchiveResult,
  type EvidenceVaultContext,
  type EvidenceVaultExportResult,
  type EvidenceVaultFailure,
  type EvidenceVaultGetResult,
  type EvidenceVaultKeepResult,
  type EvidenceVaultListEntry,
  type EvidenceVaultListResult,
  type EvidenceVaultPutResult,
  type EvidenceVaultRefusal,
  type EvidenceVaultRules,
  type EvidenceVaultShowResult,
  type EvidenceVaultStore,
  type EvidenceVaultUnpackResult,
} from "@delivery-os/core/contracts";

/** The lock scheduler the store consumes; tests inject deterministic control. */
export type EvidenceVaultLockScheduler = {
  readonly sleep: (milliseconds: number) => void;
  readonly maxAttempts: number;
  readonly retryMs: number;
};

/** The store construction options: the configured state root and pure rules. */
export type NodeEvidenceVaultStoreOptions = {
  readonly stateRoot: string;
  readonly rules: EvidenceVaultRules;
  readonly lock?: EvidenceVaultLockScheduler;
};

const DEFAULT_LOCK: EvidenceVaultLockScheduler = {
  sleep: () => undefined,
  maxAttempts: EVIDENCE_LOCK_MAX_ATTEMPTS,
  retryMs: EVIDENCE_LOCK_RETRY_MS,
};

const CONTENT_HASH_PATTERN = /^[a-f0-9]{64}$/u;

const trimTrailingSeparators = (path: string): string => path.replace(/[\\/]+$/u, "");

/** The vault root under one configured project state root (never a worktree). */
export const evidenceVaultRoot = (stateRoot: string): string =>
  join(trimTrailingSeparators(stateRoot), EVIDENCE_VAULT_DIRECTORY);

const failure = (refusal: EvidenceVaultRefusal): EvidenceVaultFailure => ({
  ok: false,
  code: refusal.code,
  detail: refusal.detail,
  ...(refusal.retryable === undefined ? {} : { retryable: refusal.retryable }),
});

const writeFailed = (detail: string): EvidenceVaultFailure => ({
  ok: false,
  code: "state.write.failed",
  detail,
});

const lockBusy = (): EvidenceVaultFailure => ({
  ok: false,
  code: "state.lock.busy",
  detail: "the evidence vault lock is held by another writer",
  retryable: true,
});

const contentHashOf = (body: Uint8Array): string => createHash("sha256").update(body).digest("hex");

const listNames = (directory: string): readonly string[] => {
  try {
    if (!existsSync(directory)) return [];
    return readdirSync(directory).sort();
  } catch {
    return [];
  }
};

const readTextSafe = (path: string): string | undefined => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
};

const readBytesSafe = (path: string): Uint8Array | undefined => {
  try {
    return readFileSync(path);
  } catch {
    return undefined;
  }
};

const removeTempQuietly = (path: string): void => {
  try {
    rmSync(path, { force: true });
  } catch {
    // The write that follows reports its own failure.
  }
};

const resolvesInside = (root: string, candidate: string): boolean => {
  const rel = relative(resolve(root), resolve(candidate));
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
};

const writeExclusive = (
  path: string,
  data: Uint8Array,
): { readonly ok: true } | EvidenceVaultFailure => {
  const target = resolve(path);
  let created = false;
  try {
    mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
    const descriptor = openSync(target, "wx", 0o600);
    created = true;
    try {
      writeSync(descriptor, data);
    } finally {
      closeSync(descriptor);
    }
    return { ok: true };
  } catch (error) {
    if (created) removeTempQuietly(target);
    return writeFailed(
      `the evidence output write to ${path} did not land (${error instanceof Error ? error.message : "unknown error"})`,
    );
  }
};

const writeAtomic = (
  path: string,
  data: Uint8Array | string,
): { readonly ok: true } | EvidenceVaultFailure => {
  const temporary = `${path}.${process.pid.toString(36)}.tmp`;
  try {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    removeTempQuietly(temporary);
    const descriptor = openSync(temporary, "wx", 0o600);
    try {
      if (typeof data === "string") writeSync(descriptor, data, null, "utf8");
      else writeSync(descriptor, data);
    } finally {
      closeSync(descriptor);
    }
    renameSync(temporary, path);
    return { ok: true };
  } catch (error) {
    removeTempQuietly(temporary);
    return writeFailed(
      `the evidence vault write to ${path} did not land (${error instanceof Error ? error.message : "unknown error"})`,
    );
  }
};

/**
 * Open the host-level evidence vault store over one project state root.
 *
 * The configured state root is the project state root beside telemetry; it is
 * never derived from a worktree path. Every operation validates its context
 * through the injected rules and returns a typed refusal on failure.
 */
export const createNodeEvidenceVaultStore = (
  options: NodeEvidenceVaultStoreOptions,
): EvidenceVaultStore => {
  const vaultRoot = evidenceVaultRoot(options.stateRoot);
  const rules = options.rules;
  const lock = options.lock ?? DEFAULT_LOCK;

  const changeDirectory = (context: EvidenceVaultContext): string =>
    join(vaultRoot, context.repositoryId, context.changeRef);
  const recordsDirectory = (context: EvidenceVaultContext): string =>
    join(changeDirectory(context), "records");
  const bodiesDirectory = (context: EvidenceVaultContext): string =>
    join(changeDirectory(context), "bodies");
  const recordPath = (context: EvidenceVaultContext, ref: string): string =>
    join(recordsDirectory(context), `${ref}${EVIDENCE_RECORD_FILE_SUFFIX}`);
  const bodyPath = (context: EvidenceVaultContext, contentHash: string): string =>
    join(bodiesDirectory(context), contentHash);

  const acquire = (): (() => void) | undefined => {
    try {
      mkdirSync(vaultRoot, { recursive: true, mode: 0o700 });
    } catch {
      return undefined;
    }
    const lockPath = join(vaultRoot, EVIDENCE_LOCK_FILE_NAME);
    for (let attempt = 0; attempt < lock.maxAttempts; attempt += 1) {
      try {
        const descriptor = openSync(lockPath, "wx", 0o600);
        closeSync(descriptor);
        return () => {
          try {
            rmSync(lockPath, { force: true });
          } catch {
            // A lock left behind only delays the next writer to the busy bound.
          }
        };
      } catch {
        if (attempt + 1 < lock.maxAttempts) lock.sleep(lock.retryMs);
      }
    }
    return undefined;
  };

  const parseRecordFile = (
    path: string,
  ):
    | { readonly ok: true; readonly record: EvidenceRecord }
    | { readonly ok: false; readonly refusal: EvidenceVaultRefusal } => {
    const text = readTextSafe(path);
    if (text === undefined) {
      return {
        ok: false,
        refusal: {
          code: "change.ref.unresolved",
          detail: `the evidence record metadata at ${path} is absent or unreadable`,
        },
      };
    }
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return {
        ok: false,
        refusal: {
          code: "state.store.torn",
          detail: "the evidence record metadata is malformed JSON (corrupt store)",
        },
      };
    }
    const record = rules.parseRecord(value);
    if (record === undefined) {
      return {
        ok: false,
        refusal: {
          code: "state.store.torn",
          detail: "the evidence record metadata is malformed or corrupt",
        },
      };
    }
    return { ok: true, record };
  };

  const readRecord = (
    context: EvidenceVaultContext,
    ref: string,
  ):
    | { readonly ok: true; readonly record: EvidenceRecord }
    | { readonly ok: false; readonly refusal: EvidenceVaultRefusal } => {
    if (!CONTENT_HASH_PATTERN.test(ref)) {
      return {
        ok: false,
        refusal: {
          code: "change.ref.unresolved",
          detail: `the evidence ref ${ref} is absent: it is not a content hash`,
        },
      };
    }
    const path = recordPath(context, ref);
    if (!existsSync(path)) {
      return {
        ok: false,
        refusal: {
          code: "change.ref.unresolved",
          detail: `the evidence record ${ref} is absent: not found in the vault`,
        },
      };
    }
    const parsed = parseRecordFile(path);
    if (!parsed.ok) return parsed;
    if (parsed.record.identity.contentHash !== ref) {
      return {
        ok: false,
        refusal: {
          code: "state.store.torn",
          detail: `the evidence record ${ref} metadata failed its content hash integrity check (hash mismatch)`,
        },
      };
    }
    return { ok: true, record: parsed.record };
  };

  const availabilityFor = (
    context: EvidenceVaultContext,
    record: EvidenceRecord,
    computeIntegrity: boolean,
  ): {
    readonly availability: ReturnType<EvidenceVaultRules["availabilityOf"]>;
    readonly bytes?: Uint8Array;
  } => {
    const path = bodyPath(context, record.identity.contentHash);
    if (!existsSync(path)) {
      return {
        availability: rules.availabilityOf({
          record,
          bodyExists: false,
          nowMs: context.nowMs,
          ...(context.closeoutAt === undefined ? {} : { closeoutAt: context.closeoutAt }),
        }),
      };
    }
    if (!computeIntegrity) {
      return {
        availability: rules.availabilityOf({
          record,
          bodyExists: true,
          nowMs: context.nowMs,
          ...(context.closeoutAt === undefined ? {} : { closeoutAt: context.closeoutAt }),
        }),
      };
    }
    const bytes = readBytesSafe(path);
    if (bytes === undefined) {
      return {
        availability: rules.availabilityOf({
          record,
          bodyExists: false,
          nowMs: context.nowMs,
          ...(context.closeoutAt === undefined ? {} : { closeoutAt: context.closeoutAt }),
        }),
      };
    }
    return {
      availability: rules.availabilityOf({
        record,
        bodyExists: true,
        computedHash: contentHashOf(bytes),
        nowMs: context.nowMs,
        ...(context.closeoutAt === undefined ? {} : { closeoutAt: context.closeoutAt }),
      }),
      bytes,
    };
  };

  const destinationRefusal = (destination: string): EvidenceVaultRefusal | undefined => {
    if (destination.trim().length === 0) {
      return {
        code: "change.schema.invalid",
        detail: "the evidence package destination is empty",
      };
    }
    if (resolvesInside(vaultRoot, destination)) {
      return {
        code: "change.schema.invalid",
        detail: `the evidence package destination ${destination} resolves inside the configured vault root`,
      };
    }
    return undefined;
  };

  const buildPackage = (
    context: EvidenceVaultContext,
  ):
    | {
        readonly ok: true;
        readonly bytes: Uint8Array;
        readonly entries: number;
        readonly bodyBytes: number;
        readonly packageSha256: string;
      }
    | EvidenceVaultFailure => {
    const directory = recordsDirectory(context);
    const entries: { readonly record: EvidenceRecord; readonly body: Uint8Array }[] = [];
    for (const name of listNames(directory)) {
      if (!name.endsWith(EVIDENCE_RECORD_FILE_SUFFIX)) continue;
      const reference = name.slice(0, name.length - EVIDENCE_RECORD_FILE_SUFFIX.length);
      if (!CONTENT_HASH_PATTERN.test(reference)) {
        return failure({
          code: "state.store.torn",
          detail: `the evidence record metadata for reference ${reference} has a malformed file name`,
        });
      }
      const parsed = parseRecordFile(join(directory, name));
      if (!parsed.ok) {
        return failure({
          code: "state.store.torn",
          detail: `the evidence record metadata for reference ${reference} is corrupt: ${parsed.refusal.detail}`,
        });
      }
      if (parsed.record.identity.contentHash !== reference) {
        return failure({
          code: "state.store.torn",
          detail: `the evidence record ${reference} metadata failed its content hash integrity check (hash mismatch)`,
        });
      }
      const state = availabilityFor(context, parsed.record, true);
      const refusal = rules.readRefusal({
        availability: state.availability,
        ref: reference,
        record: parsed.record,
      });
      if (refusal !== undefined) return failure(refusal);
      if (state.bytes === undefined) {
        return failure({
          code: "state.store.torn",
          detail: `the evidence body for reference ${reference} is unreadable`,
        });
      }
      entries.push({ record: parsed.record, body: state.bytes });
    }
    const built = rules.packageBytes({
      repositoryId: context.repositoryId,
      changeRef: context.changeRef,
      entries,
    });
    if (!built.ok) return failure(built.refusal);
    return {
      ok: true,
      bytes: built.bytes,
      entries: built.entries,
      bodyBytes: built.bodyBytes,
      packageSha256: built.packageSha256,
    };
  };

  const put = (request: Parameters<EvidenceVaultStore["put"]>[0]): EvidenceVaultPutResult => {
    const invalid = rules.validatePut(request);
    if (invalid !== undefined) return failure(invalid);
    const capInvalid = rules.bodyCapRefusal(request.body.byteLength);
    if (capInvalid !== undefined) return failure(capInvalid);
    const release = acquire();
    if (release === undefined) return lockBusy();
    try {
      const context = request.context;
      const contentHash = contentHashOf(request.body);
      let currentTotal = 0;
      let existing = false;
      for (const name of listNames(recordsDirectory(context))) {
        if (!name.endsWith(EVIDENCE_RECORD_FILE_SUFFIX)) continue;
        const parsed = parseRecordFile(join(recordsDirectory(context), name));
        if (!parsed.ok) continue;
        currentTotal += parsed.record.bodyBytes;
        if (parsed.record.identity.contentHash === contentHash) existing = true;
      }
      const incoming = existing ? 0 : request.body.byteLength;
      const changeCapInvalid = rules.changeCapRefusal(currentTotal, incoming);
      if (changeCapInvalid !== undefined) return failure(changeCapInvalid);

      const targetBodyPath = bodyPath(context, contentHash);
      const bodyWrite = writeAtomic(targetBodyPath, request.body);
      if (!bodyWrite.ok) return bodyWrite;
      const record = rules.buildRecord({
        context,
        kind: request.kind,
        summary: request.summary,
        trustLevel: request.trustLevel,
        producer: request.producer,
        contentHash,
        bodyBytes: request.body.byteLength,
      });
      const targetRecordPath = recordPath(context, contentHash);
      const recordWrite = writeAtomic(targetRecordPath, `${JSON.stringify(record)}\n`);
      if (!recordWrite.ok) return recordWrite;
      return {
        ok: true,
        ref: contentHash,
        record,
        path: targetRecordPath,
        bodyPath: targetBodyPath,
        created: !existing,
      };
    } finally {
      release();
    }
  };

  const show = (request: Parameters<EvidenceVaultStore["show"]>[0]): EvidenceVaultShowResult => {
    const invalid = rules.validateContext(request.context);
    if (invalid !== undefined) return failure(invalid);
    const read = readRecord(request.context, request.ref);
    if (!read.ok) return failure(read.refusal);
    const state = availabilityFor(request.context, read.record, true);
    return {
      ok: true,
      ref: request.ref,
      record: read.record,
      availability: state.availability,
      path: recordPath(request.context, request.ref),
    };
  };

  const get = (request: Parameters<EvidenceVaultStore["get"]>[0]): EvidenceVaultGetResult => {
    const invalid = rules.validateContext(request.context);
    if (invalid !== undefined) return failure(invalid);
    const read = readRecord(request.context, request.ref);
    if (!read.ok) return failure(read.refusal);
    const state = availabilityFor(request.context, read.record, true);
    const refusal = rules.readRefusal({
      availability: state.availability,
      ref: request.ref,
      record: read.record,
    });
    if (refusal !== undefined) return failure(refusal);
    const bytes = state.bytes ?? new Uint8Array();
    let outPath: string | undefined;
    if (request.outPath !== undefined) {
      if (request.outPath.trim().length === 0) {
        return failure({
          code: "change.schema.invalid",
          detail: "the evidence output path is empty",
        });
      }
      if (resolvesInside(vaultRoot, request.outPath)) {
        return failure({
          code: "change.schema.invalid",
          detail: `the evidence output path ${request.outPath} resolves inside the configured vault root`,
        });
      }
      if (existsSync(resolve(request.outPath))) {
        return writeFailed(`the evidence output destination ${request.outPath} already exists`);
      }
      const write = writeExclusive(request.outPath, bytes);
      if (!write.ok) return write;
      outPath = request.outPath;
    }
    return {
      ok: true,
      ref: request.ref,
      record: read.record,
      body: new TextDecoder().decode(bytes),
      bodyBytes: bytes.byteLength,
      path: bodyPath(request.context, read.record.identity.contentHash),
      ...(outPath === undefined ? {} : { outPath }),
    };
  };

  const list = (request: Parameters<EvidenceVaultStore["list"]>[0]): EvidenceVaultListResult => {
    const invalid = rules.validateContext(request.context);
    if (invalid !== undefined) return failure(invalid);
    const directory = recordsDirectory(request.context);
    const entries: EvidenceVaultListEntry[] = [];
    for (const name of listNames(directory)) {
      if (!name.endsWith(EVIDENCE_RECORD_FILE_SUFFIX)) continue;
      const parsed = parseRecordFile(join(directory, name));
      if (!parsed.ok) continue;
      const state = availabilityFor(request.context, parsed.record, false);
      entries.push({
        ref: parsed.record.identity.contentHash,
        record: parsed.record,
        availability: state.availability,
      });
    }
    return { ok: true, entries, path: directory };
  };

  const keep = (request: Parameters<EvidenceVaultStore["keep"]>[0]): EvidenceVaultKeepResult => {
    const roleInvalid = rules.keepRoleRefusal(request.role);
    if (roleInvalid !== undefined) return failure(roleInvalid);
    const invalid = rules.validateContext(request.context);
    if (invalid !== undefined) return failure(invalid);
    const release = acquire();
    if (release === undefined) return lockBusy();
    try {
      const read = readRecord(request.context, request.ref);
      if (!read.ok) return failure(read.refusal);
      const state = availabilityFor(request.context, read.record, true);
      const availabilityRefusal = rules.readRefusal({
        availability: state.availability,
        ref: request.ref,
        record: read.record,
      });
      if (availabilityRefusal !== undefined) return failure(availabilityRefusal);
      const pinned = rules.keepRecord(read.record, request.role, request.context.nowIso);
      const targetRecordPath = recordPath(request.context, request.ref);
      const recordWrite = writeAtomic(targetRecordPath, `${JSON.stringify(pinned)}\n`);
      if (!recordWrite.ok) return recordWrite;
      return { ok: true, ref: request.ref, record: pinned, path: targetRecordPath };
    } finally {
      release();
    }
  };

  const archive = (
    request: Parameters<EvidenceVaultStore["archive"]>[0],
  ): EvidenceVaultArchiveResult => {
    const invalid = rules.validateContext(request.context);
    if (invalid !== undefined) return failure(invalid);
    const destinationIssue = destinationRefusal(request.destination);
    if (destinationIssue !== undefined) return failure(destinationIssue);
    if (existsSync(resolve(request.destination))) {
      return writeFailed(`the evidence package destination ${request.destination} already exists`);
    }
    const built = buildPackage(request.context);
    if (!built.ok) return built;
    const write = writeExclusive(request.destination, built.bytes);
    if (!write.ok) return write;
    return {
      ok: true,
      packagePath: request.destination,
      entries: built.entries,
      bodyBytes: built.bodyBytes,
      packageBytes: built.bytes.byteLength,
      packageSha256: built.packageSha256,
    };
  };

  const exportPackage = (
    request: Parameters<EvidenceVaultStore["export"]>[0],
  ): EvidenceVaultExportResult => {
    const invalid = rules.validateContext(request.context);
    if (invalid !== undefined) return failure(invalid);
    if (request.destination.trim().length === 0) {
      return failure({
        code: "change.schema.invalid",
        detail: "the evidence package destination is empty",
      });
    }
    let target = request.destination;
    if (existsSync(resolve(request.destination))) {
      try {
        if (statSync(resolve(request.destination)).isDirectory()) {
          target = join(
            request.destination,
            `${request.context.changeRef}${EVIDENCE_PACKAGE_FILE_SUFFIX}`,
          );
        }
      } catch {
        // An unreadable destination is reported by the exclusive write below.
      }
    }
    const destinationIssue = destinationRefusal(target);
    if (destinationIssue !== undefined) return failure(destinationIssue);
    if (existsSync(resolve(target))) {
      return writeFailed(`the evidence package destination ${target} already exists`);
    }
    const built = buildPackage(request.context);
    if (!built.ok) return built;
    const write = writeExclusive(target, built.bytes);
    if (!write.ok) return write;
    return {
      ok: true,
      packagePath: target,
      entries: built.entries,
      bodyBytes: built.bodyBytes,
      packageBytes: built.bytes.byteLength,
      packageSha256: built.packageSha256,
    };
  };

  const unpack = (
    request: Parameters<EvidenceVaultStore["unpack"]>[0],
  ): EvidenceVaultUnpackResult => {
    const invalid = rules.validateContext(request.context);
    if (invalid !== undefined) return failure(invalid);
    const packageBytes = readBytesSafe(request.packagePath);
    if (packageBytes === undefined) {
      return failure({
        code: "change.ref.unresolved",
        detail: `the evidence package ${request.packagePath} is absent or unreadable`,
      });
    }
    if (packageBytes.byteLength > EVIDENCE_PACKAGE_MAX_BYTES) {
      return failure({
        code: "change.schema.invalid",
        detail: `the evidence package ${request.packagePath} size ${packageBytes.byteLength} bytes exceeds the package size cap of ${EVIDENCE_PACKAGE_MAX_BYTES} bytes`,
      });
    }
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(packageBytes);
    } catch {
      return failure({
        code: "change.schema.invalid",
        detail: `the evidence package ${request.packagePath} is not valid UTF-8 text`,
      });
    }
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return failure({
        code: "change.schema.invalid",
        detail: `the evidence package ${request.packagePath} is not valid JSON`,
      });
    }
    const parsed = rules.parsePackage(value);
    if (!parsed.ok) return failure(parsed.refusal);
    if (
      parsed.package.repositoryId !== request.context.repositoryId ||
      parsed.package.changeRef !== request.context.changeRef
    ) {
      return failure({
        code: "change.schema.invalid",
        detail: `the evidence package identity ${parsed.package.repositoryId}:${parsed.package.changeRef} does not match the target identity ${request.context.repositoryId}:${request.context.changeRef}`,
      });
    }
    let existingTotal = 0;
    const existingRefs = new Set<string>();
    for (const name of listNames(recordsDirectory(request.context))) {
      if (!name.endsWith(EVIDENCE_RECORD_FILE_SUFFIX)) continue;
      const existing = parseRecordFile(join(recordsDirectory(request.context), name));
      if (!existing.ok) continue;
      existingTotal += existing.record.bodyBytes;
      existingRefs.add(existing.record.identity.contentHash);
    }
    let incomingBytes = 0;
    for (const entry of parsed.entries) {
      if (existingRefs.has(entry.ref)) continue;
      incomingBytes += entry.bodyBytes;
    }
    const capRefusal = rules.changeCapRefusal(existingTotal, incomingBytes);
    if (capRefusal !== undefined) return failure(capRefusal);
    const release = acquire();
    if (release === undefined) return lockBusy();
    try {
      for (const entry of parsed.entries) {
        const bodyWrite = writeAtomic(bodyPath(request.context, entry.ref), entry.body);
        if (!bodyWrite.ok) return bodyWrite;
        const recordWrite = writeAtomic(
          recordPath(request.context, entry.ref),
          `${JSON.stringify(entry.record)}\n`,
        );
        if (!recordWrite.ok) return recordWrite;
      }
      return {
        ok: true,
        packagePath: request.packagePath,
        restored: parsed.entries.length,
        bodyBytes: parsed.bodyBytes,
      };
    } finally {
      release();
    }
  };

  return { vaultRoot, put, show, get, list, keep, archive, export: exportPackage, unpack };
};
