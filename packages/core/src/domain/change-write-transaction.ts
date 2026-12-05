/**
 * The one typed-write transaction (GH-434 F-4; AC-F4-1..AC-F4-6, AC-F1-3,
 * AC-F1-4, AC-F6-1, AC-F6-2, AC-F10-3, AC-G1-1, AC-G1-3).
 *
 * The declared order runs exactly once per attempt: resolve, lock, idempotency
 * receipt, committed-blob comparison, expected revision, expected generation,
 * role, full validation, canonical bytes through a same-directory temporary and
 * rename, the optional state event, stage only the written files and commit
 * through the delivered primitive, release the lock, report. Every refusal
 * returns before any byte is visible, and a late refusal restores the previous
 * bytes.
 */
import {
  type CapsuleEventKind,
  type CapsulePayload,
  CHANGE_WRITER_ROLES,
  type ChangeClockPort,
  type ChangeCommitRequest,
  type ChangeGenerationInput,
  type ChangeLockPort,
  type ChangeOpenItemsDocument,
  type ChangeRepositoryPort,
  type ChangeStorePort,
  type ChangeWriteReport,
  type ChangeWriterRole,
} from "#contracts";
import { computeChangeGeneration } from "./change-generation.js";
import { acquireChangeLock, type ChangeLockAcquisition } from "./change-lock.js";
import {
  type ChangeIssue,
  canonicalOpenItemsBytes,
  parseOpenItemsValue,
} from "./change-open-items.js";

/** The capsule append the transaction performs for a state-carrying write. */
export type ChangeStateEvent = {
  readonly kind: CapsuleEventKind;
  readonly eventKey: string;
  readonly payload: CapsulePayload;
};

/**
 * The capsule's pre-append bytes, captured under the lock and restored when a
 * later step refuses (F-2): a refused commit leaves no event a retry could
 * replay.
 */
export type ChangeCapsuleSnapshot = {
  readonly folder: string;
  /** The `events.jsonl` bytes, or `undefined` when the file did not exist. */
  readonly bytes: string | undefined;
};

/** The injected capsule append runtime (the delivered append path). */
export type ChangeCapsulePort = {
  readonly append: (
    request: ChangeStateEvent & { readonly changeRef: string },
  ) =>
    | { readonly ok: true; readonly appended: boolean }
    | { readonly ok: false; readonly code: string; readonly detail: string };
  /** Capture the capsule bytes before an append; absent skips the rollback. */
  readonly snapshot?: (folder: string) => ChangeCapsuleSnapshot;
  /** Restore a captured capsule, deleting the file when it did not exist. */
  readonly restore?: (snapshot: ChangeCapsuleSnapshot) => void;
};

/** The generation facts the runtime reads under the lock (DM-4). */
export type ChangeGenerationFacts = {
  readonly eventCount: number;
  readonly tailEventKey?: string;
  readonly artifacts: readonly { readonly name: string; readonly contentHash: string }[];
};

/**
 * The document hooks a second artifact file supplies to the same transaction.
 *
 * The ordered transaction is artifact-agnostic; the store, the schema, the
 * canonical emission, the whole-file validation and the idempotency receipt are
 * the artifact's. The open-items store is the default hook set (the delivered
 * GH-434 behaviour, byte-unchanged); the contract store supplies its own.
 */
export type ChangeWriteHooks<TDocument> = {
  readonly decode: (text: string) => unknown;
  readonly parse: (
    value: unknown,
  ) =>
    | { readonly ok: true; readonly document: TDocument }
    | { readonly ok: false; readonly issues: readonly ChangeIssue[] };
  readonly base: (changeRef: string, generatedBy: string) => TDocument;
  readonly canonicalBytes: (document: TDocument) => string;
  readonly validate: (document: TDocument) => readonly ChangeIssue[];
  /**
   * The idempotency receipt. The open-items document carries it in its header;
   * a document whose schema declares no receipt reads the recorded result from
   * its state store instead.
   */
  readonly isReplay: (document: TDocument | undefined, idempotencyKey: string) => boolean;
  readonly revisionOf: (document: TDocument) => number;
  readonly withRevision: (document: TDocument, revision: number) => TDocument;
  readonly changeRefOf: (document: TDocument) => string;
  /**
   * An artifact-specific refusal evaluated after whole-file validation and
   * before any byte is written: the byte cap, the secret scan, and the rights
   * over the section a write addresses. Returning a refusal refuses the write
   * with its declared code; returning nothing continues the order.
   */
  readonly refusalFor?: (document: TDocument) => ChangeTransactionRefusal | undefined;
};

/** One typed write. Every dependency is injected; nothing is ambient. */
export type ChangeTypedWriteRequest<TDocument> = {
  readonly changeRef: string;
  readonly role: ChangeWriterRole;
  readonly idempotencyKey: string;
  readonly expectedRevision?: number;
  readonly expectedGeneration?: string;
  readonly generatedBy: string;
  /** The pure transform from the current document to the next one. */
  readonly mutate: (current: TDocument) => TDocument;
  readonly message: { readonly subject: string; readonly body?: string };
  readonly stateEvent?: ChangeStateEvent;
};

/** One open-items write (the delivered artifact's request shape). */
export type ChangeWriteRequest = ChangeTypedWriteRequest<ChangeOpenItemsDocument>;

/** The runtime the transaction consumes. */
export type ChangeTransactionRuntime = {
  readonly clock: ChangeClockPort;
  readonly store: ChangeStorePort;
  readonly repository: ChangeRepositoryPort;
  readonly decode: (text: string) => unknown;
  readonly lockPath: string;
  readonly lock: {
    readonly port: ChangeLockPort;
    readonly sleep: (milliseconds: number) => void;
    readonly maxAttempts?: number;
    readonly retryMs?: number;
    readonly stalenessMs?: number;
  };
  readonly generationFacts: (folder: string) => ChangeGenerationFacts;
  /** The whole-file validation (schema, grammar, references, policy, secrets). */
  readonly validate: (document: ChangeOpenItemsDocument) => readonly ChangeIssue[];
  readonly capsule?: ChangeCapsulePort;
};

/** One refusal the transaction returns; every code is a declared identity. */
export type ChangeTransactionRefusal = {
  readonly ok: false;
  readonly code: string;
  readonly detail: string;
  readonly field?: string;
  readonly observedRevision?: number;
  readonly observedGeneration?: string;
  readonly attempts?: number;
  readonly ageMs?: number;
  readonly overStale?: boolean;
};

/** The transaction outcome. */
export type ChangeTypedTransactionOutcome<TDocument> =
  | {
      readonly ok: true;
      readonly report: ChangeWriteReport;
      readonly document: TDocument;
      readonly lock: ChangeLockAcquisition;
    }
  | ChangeTransactionRefusal;

/** The open-items transaction outcome (the delivered artifact's shape). */
export type ChangeTransactionOutcome = ChangeTypedTransactionOutcome<ChangeOpenItemsDocument>;

const refusal = (
  code: string,
  detail: string,
  extra: Omit<ChangeTransactionRefusal, "ok" | "code" | "detail"> = {},
): ChangeTransactionRefusal => ({ ok: false, code, detail, ...extra });

const generationOf = (changeRef: string, facts: ChangeGenerationFacts): string =>
  computeChangeGeneration({
    changeRef,
    eventCount: facts.eventCount,
    ...(facts.tailEventKey === undefined ? {} : { tailEventKey: facts.tailEventKey }),
    artifacts: facts.artifacts,
  } satisfies ChangeGenerationInput);

const parseCurrent = <TDocument>(
  runtime: ChangeTransactionRuntime,
  hooks: ChangeWriteHooks<TDocument>,
  file: string | undefined,
):
  | { readonly ok: true; readonly document: TDocument }
  | { readonly ok: false; readonly issues: readonly ChangeIssue[] }
  | undefined => {
  if (file === undefined) return undefined;
  const text = runtime.store.read(file);
  if (text === undefined) return undefined;
  return hooks.parse(hooks.decode(text));
};

/** The open-items hook set: the delivered GH-434 document, unchanged. */
const openItemsHooks = (
  runtime: ChangeTransactionRuntime,
): ChangeWriteHooks<ChangeOpenItemsDocument> => ({
  decode: runtime.decode,
  parse: (value) => parseOpenItemsValue(value),
  base: (changeRef, generatedBy) =>
    ({
      schemaVersion: "change.open-items.v1",
      changeRef,
      revision: 0,
      generatedBy,
      blockers: [],
      questions: [],
      decisions: [],
    }) satisfies ChangeOpenItemsDocument,
  canonicalBytes: canonicalOpenItemsBytes,
  validate: runtime.validate,
  isReplay: (document, idempotencyKey) => document?.receipt?.key === idempotencyKey,
  revisionOf: (document) => document.revision,
  withRevision: (document, revision) => ({ ...document, revision }),
  changeRefOf: (document) => document.changeRef,
});

/**
 * Run one typed write.
 *
 * The transaction is total: every path returns an outcome, the lock is always
 * released, and a refusal never leaves a byte behind.
 */
export const runTypedChangeWrite = async <TDocument>(
  runtime: ChangeTransactionRuntime,
  request: ChangeTypedWriteRequest<TDocument>,
  hooks: ChangeWriteHooks<TDocument>,
): Promise<ChangeTypedTransactionOutcome<TDocument>> => {
  if (!(CHANGE_WRITER_ROLES as readonly string[]).includes(request.role)) {
    return refusal("change.schema.invalid", `role "${request.role}" is not declared`, {
      field: "role",
    });
  }
  const resolved = runtime.store.resolve(request.changeRef);
  if (!resolved.ok) return refusal(resolved.code, resolved.detail);

  const lock = acquireChangeLock({
    changeRef: request.changeRef,
    path: runtime.lockPath,
    port: runtime.lock.port,
    sleep: runtime.lock.sleep,
    ...(runtime.lock.maxAttempts === undefined ? {} : { maxAttempts: runtime.lock.maxAttempts }),
    ...(runtime.lock.retryMs === undefined ? {} : { retryMs: runtime.lock.retryMs }),
    ...(runtime.lock.stalenessMs === undefined ? {} : { stalenessMs: runtime.lock.stalenessMs }),
  });
  if (!lock.ok) {
    return refusal(lock.code, "another writer holds the per-change lock", {
      attempts: lock.attempts,
      ...(lock.ageMs === undefined ? {} : { ageMs: lock.ageMs }),
      overStale: lock.overStale,
    });
  }

  try {
    const currentBytes = runtime.store.read(resolved.file);
    const currentParse = parseCurrent(runtime, hooks, resolved.file);
    if (currentParse !== undefined && !currentParse.ok) {
      return refusal(
        "change.schema.invalid",
        "the stored document does not satisfy its artifact's declared schema",
        {
          ...(currentParse.issues[0]?.field === undefined
            ? {}
            : { field: currentParse.issues[0].field }),
        },
      );
    }
    const current = currentParse?.document;

    // 3. Idempotency receipt: a replay returns the recorded result and writes
    // nothing. N-16: a receipt with no stored document is a declared refusal,
    // never a dereference of an absent document.
    if (hooks.isReplay(current, request.idempotencyKey)) {
      if (current === undefined) {
        return refusal(
          "change.schema.invalid",
          "the idempotency receipt matches but no stored document is present",
          { field: "document" },
        );
      }
      const replayDocument = current as TDocument;
      const facts = runtime.generationFacts(resolved.folder);
      const generation = generationOf(request.changeRef, facts);
      const revision = hooks.revisionOf(replayDocument);
      return {
        ok: true,
        lock,
        document: replayDocument,
        report: {
          changeRef: request.changeRef,
          file: resolved.file,
          revisionBefore: revision,
          revisionAfter: revision,
          generationBefore: generation,
          generationAfter: generation,
          idempotencyKey: request.idempotencyKey,
          lintVerdict: "clean",
          replayed: true,
        },
      };
    }

    // 4. Committed-blob comparison: a hand edit is refused before anything else.
    const committed = runtime.store.committedBlob(resolved.file);
    if (committed !== undefined && committed !== (currentBytes ?? undefined)) {
      return refusal(
        "change.file.diverges",
        "the stored file no longer matches its committed blob",
      );
    }

    // 5. Expected revision.
    const revisionBefore = current === undefined ? 0 : hooks.revisionOf(current);
    if (request.expectedRevision !== undefined && request.expectedRevision !== revisionBefore) {
      return refusal("change.revision.stale", "the expected revision is not the stored revision", {
        observedRevision: revisionBefore,
      });
    }

    // 6. Expected state generation.
    const beforeFacts = runtime.generationFacts(resolved.folder);
    const generationBefore = generationOf(request.changeRef, beforeFacts);
    if (
      request.expectedGeneration !== undefined &&
      request.expectedGeneration !== generationBefore
    ) {
      return refusal("change.generation.stale", "the expected generation is not the observed one", {
        observedGeneration: generationBefore,
      });
    }

    // 7-9. Role (typed), the pure transform, and the whole-file validation.
    const base = current ?? hooks.base(request.changeRef, request.generatedBy);
    const transformed = request.mutate(base);
    // A first write creates the file at revision 1 (AC-F1-1): the absent-file
    // base is revision 0, and the create is the content write that increments.
    const next =
      hooks.revisionOf(transformed) === 0 ? hooks.withRevision(transformed, 1) : transformed;
    if (hooks.changeRefOf(next) !== request.changeRef) {
      return refusal("change.schema.invalid", "the transform changed the change ref", {
        field: "changeRef",
      });
    }
    const issues = hooks.validate(next);
    if (issues.length > 0) {
      const first = issues[0];
      return refusal(
        first?.code ?? "change.schema.invalid",
        first?.detail ?? "the document is invalid",
        {
          ...(first?.field === undefined ? {} : { field: first.field }),
        },
      );
    }
    const specific = hooks.refusalFor?.(next);
    if (specific !== undefined) return specific;

    // 10. Canonical bytes to a same-directory temporary and rename.
    const bytes = hooks.canonicalBytes(next);
    // F-2: capture the capsule before it can change, so the rollback restores
    // the exact bytes a refused commit must leave behind — no event a retry
    // could then replay.
    const capsuleSnapshot =
      request.stateEvent === undefined ? undefined : runtime.capsule?.snapshot?.(resolved.folder);
    runtime.store.writeAtomic(resolved.file, bytes);

    const rollback = (): void => {
      runtime.store.restore(resolved.file, currentBytes);
      if (capsuleSnapshot !== undefined) runtime.capsule?.restore?.(capsuleSnapshot);
    };

    // 11. The optional state event; its refusal refuses the whole write.
    if (request.stateEvent !== undefined) {
      if (runtime.capsule === undefined) {
        rollback();
        return refusal("capsule.write-failed", "no capsule append runtime is composed");
      }
      const appended = runtime.capsule.append({
        changeRef: request.changeRef,
        kind: request.stateEvent.kind,
        eventKey: request.stateEvent.eventKey,
        payload: request.stateEvent.payload,
      });
      if (!appended.ok) {
        rollback();
        return refusal(appended.code, appended.detail);
      }
    }

    // 12. Stage only the written files — the target plus the change folder's
    //     `events.jsonl` when the state event was appended — and commit through
    //     the delivered primitive.
    const writtenFiles =
      request.stateEvent === undefined
        ? [resolved.file]
        : [resolved.file, `${resolved.folder}/events.jsonl`];
    const commitRequest: ChangeCommitRequest = {
      files: writtenFiles,
      subject: request.message.subject,
      ...(request.message.body === undefined ? {} : { body: request.message.body }),
    };
    const committedResult = await runtime.repository.commit(commitRequest);
    if (!committedResult.ok) {
      rollback();
      return refusal(committedResult.code, committedResult.detail);
    }

    const afterFacts = runtime.generationFacts(resolved.folder);
    return {
      ok: true,
      lock,
      document: next,
      report: {
        changeRef: request.changeRef,
        file: resolved.file,
        commitSha: committedResult.sha,
        revisionBefore,
        revisionAfter: hooks.revisionOf(next),
        generationBefore,
        generationAfter: generationOf(request.changeRef, afterFacts),
        idempotencyKey: request.idempotencyKey,
        lintVerdict: "clean",
        replayed: false,
      },
    };
  } finally {
    runtime.lock.port.release(runtime.lockPath);
  }
};

/** Run one open-items write: the delivered GH-434 path over the same order. */
export const runChangeWrite = async (
  runtime: ChangeTransactionRuntime,
  request: ChangeWriteRequest,
): Promise<ChangeTransactionOutcome> =>
  runTypedChangeWrite(runtime, request, openItemsHooks(runtime));
