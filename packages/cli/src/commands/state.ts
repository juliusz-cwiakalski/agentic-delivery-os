/**
 * The `state` family (GH-434 F-5; AC-F5-1..AC-F5-3, AC-G1-2).
 *
 * `state repair <ref> --file <path>` is accepted only on a file the
 * `lint --open-items` target rejects. It restores the canonical emission of the
 * parsed document, preserves every parsed value, refuses `change.repair.unsafe`
 * when a value would change or the document does not parse, refuses
 * `change.repair.not-needed` on a clean file, and commits through the delivered
 * `commit` primitive with the `Repaired-By` and `Repaired-File` trailer lines in
 * the message body.
 *
 * `state migrate <ref> [--dry-run]` (GH-435 F-10) converts a change in flight
 * from the earlier files to one contract through the delivered transaction: one
 * commit after a backup commit, no value changed, `change.migrate.loss` naming
 * every fact with no home, idempotent on a second run, and `--dry-run` printing
 * the mapping without writing.
 */

import type {
  ChangeMigrateOutcome,
  ChangeMigrateRequest,
  MigrationMappingEntry,
  StateApplyOutcome,
  StateApplyRequest,
} from "@delivery-os/core";
import {
  acquireChangeLock,
  buildMessageContext,
  composeMessage,
  decideChangeRepair,
  messageMetaOf,
  parseOpenItemsValue,
  releaseChangeLock,
  renderedCommitBody,
  stateRepairPayload,
} from "@delivery-os/core";
import type {
  AsyncEffectIntent,
  ChangeCommitRequest,
  ChangeLockPort,
  CommitType,
  MessageMeta,
  StateFailure,
  StateStorePort,
} from "@delivery-os/core/contracts";
import {
  FALLBACK_INVOCATION_CODE,
  isCanonicalChangeRef,
  OUTBOX_ASYNC_KEY_PREFIX,
  OUTBOX_EFFECT_RECORD_KIND,
  outboxAsyncRecordKey,
} from "@delivery-os/core/contracts";
import type { CommandDefinition } from "../index.js";
import {
  renderStateServiceHuman,
  runStateServiceCommand,
  type StateServiceCommandRuntime,
} from "./state-service.js";

/** Everything the repair reads or commits; all I/O is injected. */
export type StateCommandRuntime = {
  readonly repairedBy: string;
  readonly readFile: (path: string) => string | undefined;
  readonly committedBlob: (path: string) => string | undefined;
  readonly decode: (text: string) => unknown;
  readonly writeFile: (path: string, bytes: string) => void;
  /**
   * The per-change host-local lock (DEC-3). Repair takes it for the whole
   * read/rewrite/commit window so it cannot race a typed write on the same file.
   * It takes no expected revision: repair is accepted only on a lint-rejected
   * file and preserves every parsed value, so there is no content change to
   * guard (the declared exemption; the spec states it).
   */
  readonly lock?: {
    readonly path: (changeRef: string) => string;
    readonly port: ChangeLockPort;
    readonly sleep: (milliseconds: number) => void;
    readonly maxAttempts?: number;
    readonly retryMs?: number;
    readonly stalenessMs?: number;
  };
  readonly commit: (
    request: ChangeCommitRequest & {
      readonly message?: {
        readonly templateId: string;
        readonly templateVersion: string;
        readonly contextHash: string;
      };
    },
  ) => Promise<
    | { readonly ok: true; readonly sha: string }
    | { readonly ok: false; readonly code: string; readonly detail: string }
  >;
  /**
   * The additive `migrate` runtime (GH-435 F-10): absent keeps the delivered
   * repair surface and refuses the migration with a classified invocation.
   */
  readonly migrate?: (request: ChangeMigrateRequest) => Promise<ChangeMigrateOutcome>;
  /**
   * The additive `apply` runtime (GH-436 F-7, AC-18): absent refuses the
   * transaction with a classified invocation.
   */
  readonly apply?: (request: StateApplyRequest) => Promise<StateApplyOutcome>;
  /**
   * The invoking composition's store (GH-486 API-5): `state verify` performs the
   * explicit whole-ledger verification over it. Absent refuses the verb with a
   * classified invocation.
   */
  readonly store?: StateStorePort;
  /**
   * A fresh fence token for the operator recovery (GH-472 AC-02). Absent falls
   * back to the host's crypto identifier; the token only names the recovering
   * writer in the report and is never written to a live fence.
   */
  readonly newFenceToken?: () => string;
  /**
   * The additive `service` family (GH-489 API-5): the resident state service's
   * start/stop/status/stats/migrate runtime. Absent refuses the subcommand with
   * a classified invocation.
   */
  readonly service?: StateServiceCommandRuntime;
  /**
   * The additive split and restore verbs (GH-487 API-07): absent refuses each
   * verb with a classified invocation.
   */
  readonly split?: (
    flags: Readonly<Record<string, string | true>>,
  ) => Promise<Record<string, unknown>>;
  readonly restore?: (
    flags: Readonly<Record<string, string | true>>,
  ) => Promise<Record<string, unknown>>;
  /** The tool identity the repair message context carries; absent reads the default. */
  readonly messageMeta?: () => MessageMeta;
  /** The operation timestamp the repair message context carries; absent leaves it unset. */
  readonly nowIso?: () => string;
  /** The stored change facts the repair context carries when known. */
  readonly changeFacts?: (changeRef: string) =>
    | {
        readonly title: string;
        readonly changeType?: CommitType;
        readonly revision?: number;
      }
    | undefined;
};

/** The async intents the shard holds, one per effect id, latest wins. */
const intentsOfStore = (store: StateStorePort): readonly AsyncEffectIntent[] => {
  const read = store.readRecords(OUTBOX_ASYNC_KEY_PREFIX);
  if (!read.ok) return [];
  const latest = new Map<string, AsyncEffectIntent>();
  for (const record of read.value.records) {
    if (record.kind !== OUTBOX_EFFECT_RECORD_KIND) continue;
    const payload = record.payload as Partial<AsyncEffectIntent>;
    if (typeof payload.effectId !== "string" || typeof payload.state !== "string") continue;
    latest.set(payload.effectId, payload as AsyncEffectIntent);
  }
  return [...latest.values()];
};

const outboxView = (intent: AsyncEffectIntent): Record<string, unknown> => ({
  effectId: intent.effectId,
  class: intent.class,
  ref: intent.ref,
  target: intent.target,
  state: intent.state,
  attempts: intent.attempts,
  ...(intent.lastFailure === undefined ? {} : { lastFailure: intent.lastFailure }),
  ...(intent.reason === undefined ? {} : { reason: intent.reason }),
  ...(intent.replayEpoch === undefined ? {} : { replayEpoch: intent.replayEpoch }),
});

/**
 * The `state outbox` family (GH-490 API-6): status, list and show read the fold
 * and take no fence; show addresses a dropped record by its effect id; replay
 * appends one queued transition with a fresh attempt epoch under the shard
 * fence, no-ops an applied or dropped id and refuses an unknown id.
 */
const outboxHandler = (
  runtime: StateCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Record<string, unknown> => {
  const [, verb, effectId, ...extra] = positionals;
  if (extra.length > 0) return invocationFailure("state outbox takes at most one effect id");
  if (verb !== "status" && verb !== "list" && verb !== "show" && verb !== "replay") {
    return invocationFailure("state outbox needs status, list, show or replay");
  }
  const store = runtime.store;
  if (store === undefined) {
    return invocationFailure("state outbox needs a state store in this composition");
  }
  const intents = intentsOfStore(store);
  if (verb === "status") {
    const counts = { queued: 0, inFlight: 0, applied: 0, deadLettered: 0, dropped: 0 };
    for (const intent of intents) {
      if (intent.state === "queued") counts.queued += 1;
      else if (intent.state === "in-flight") counts.inFlight += 1;
      else if (intent.state === "applied") counts.applied += 1;
      else if (intent.state === "dead-lettered") counts.deadLettered += 1;
      else if (intent.state === "dropped") counts.dropped += 1;
    }
    return {
      data: { arm: "state", verb: "outbox status", shard: flags["--shard"] ?? "all", counts },
    };
  }
  if (verb === "list") {
    return { data: { arm: "state", verb: "outbox list", effects: intents.map(outboxView) } };
  }
  if (effectId === undefined) return invocationFailure(`state outbox ${verb} needs an effect id`);
  const found = intents.find((intent) => intent.effectId === effectId);
  if (found === undefined) {
    return {
      error: { kind: "state", code: "state.keys.missing", summary: `no async effect ${effectId}` },
    };
  }
  if (verb === "show") {
    return { data: { arm: "state", verb: "outbox show", effect: outboxView(found) } };
  }
  if (found.state === "applied" || found.state === "dropped") {
    return {
      data: {
        arm: "state",
        verb: "outbox replay",
        effectId,
        outcome: "no-op",
        reason: found.state === "dropped" ? found.reason : "applied",
      },
    };
  }
  const replayed: AsyncEffectIntent = {
    ...found,
    state: "queued",
    attempts: 0,
    replayEpoch: (found.replayEpoch ?? 0) + 1,
  };
  const fenceName = runtime.newFenceToken?.() ?? globalThis.crypto.randomUUID();
  const acquired = store.acquireFence(fenceName, found.ref === "" ? undefined : found.ref);
  if (!acquired.ok) return { error: acquired.error };
  const handle = acquired.value.handle;
  const appended = store.append(handle, {
    kind: OUTBOX_EFFECT_RECORD_KIND,
    recordKey: outboxAsyncRecordKey(found.ref, found.effectId),
    payload: replayed as never,
    ...(found.ref === "" ? {} : { workItemRef: found.ref }),
  });
  store.releaseFence(handle);
  if (!appended.ok) return { error: appended.error };
  return {
    data: {
      arm: "state",
      verb: "outbox replay",
      effectId,
      outcome: "replayed",
      replayEpoch: replayed.replayEpoch,
    },
  };
};

const invocationFailure = (summary: string) => ({
  error: { kind: "fallback", code: FALLBACK_INVOCATION_CODE, summary },
});

const repairFailure = (code: string, summary: string) => ({
  error: { kind: "change", code, summary },
});

const stringFlag = (
  flags: Readonly<Record<string, string | true>>,
  name: string,
): string | undefined => {
  const value = flags[name];
  return typeof value === "string" ? value : undefined;
};

/** One mapping line for the dry run: the source fact, its home and its value. */
const mappingLine = (entry: MigrationMappingEntry): string =>
  `${entry.from} -> ${entry.to} (${entry.form}): ${entry.value}`;

/** The salvage refusal: the delivered code, and its position when it names one. */
const salvageRefusal = (error: StateFailure): Record<string, unknown> => ({
  error: {
    kind: error.kind,
    code: error.code,
    summary:
      error.location.record === undefined
        ? `state salvage: ${error.code}`
        : `state salvage: ${error.code} at record ${error.location.record}`,
    ...(error.location.record === undefined ? {} : { record: error.location.record }),
  },
});

/** The one deterministic salvage envelope both modes print (DEC-02). */
const salvageEnvelope = (
  dryRun: boolean,
  outcome: {
    readonly salvaged: boolean;
    readonly records: number;
    readonly removedBytes: number;
    readonly removedRecords: number;
    readonly quarantine?: string;
    readonly position?: number;
  },
): Record<string, unknown> => ({
  data: {
    arm: "state",
    verb: "salvage",
    dryRun,
    salvaged: outcome.salvaged,
    records: outcome.records,
    removedBytes: outcome.removedBytes,
    removedRecords: outcome.removedRecords,
    quarantine: outcome.quarantine ?? null,
    position: outcome.position ?? null,
  },
});

/**
 * The composed salvage verb (GH-518 API-1, DEC-02): one base-aware
 * classification serves `--dry-run` and the apply. The dry run reads the store's
 * classification and writes nothing; the apply acquires the delivered bounded
 * fence, calls the delivered `salvage(handle)`, releases the fence, and maps the
 * delivered refusals unchanged.
 */
const salvageHandler = (
  runtime: StateCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Record<string, unknown> => {
  if (positionals.length > 1)
    return invocationFailure("state salvage takes no work-item reference");
  const store = runtime.store;
  if (store === undefined) {
    return invocationFailure("the state salvage runtime is not configured");
  }
  const dryRun = flags["--dry-run"] === true;
  if (dryRun) {
    const preview = store.salvagePreview;
    if (preview === undefined) {
      return invocationFailure(
        "state salvage --dry-run needs the offline store: this composition holds no preview",
      );
    }
    const classification = preview();
    if (!classification.ok) return salvageRefusal(classification.error);
    if (classification.value.status === "no-op") {
      return salvageEnvelope(true, {
        salvaged: false,
        records: classification.value.records,
        removedBytes: 0,
        removedRecords: 0,
      });
    }
    return salvageEnvelope(true, {
      salvaged: false,
      records: classification.value.keptRecords,
      removedBytes: classification.value.removedBytes,
      removedRecords: classification.value.removedRecords,
      position: classification.value.position,
    });
  }
  const acquired = store.acquireFence(runtime.newFenceToken?.() ?? globalThis.crypto.randomUUID());
  if (!acquired.ok) return salvageRefusal(acquired.error);
  const salvaged = store.salvage(acquired.value.handle);
  store.releaseFence(acquired.value.handle);
  if (!salvaged.ok) return salvageRefusal(salvaged.error);
  if (!salvaged.value.salvaged) {
    return salvageEnvelope(false, {
      salvaged: false,
      records: salvaged.value.evidence.recordCount,
      removedBytes: 0,
      removedRecords: 0,
    });
  }
  const report = salvaged.value.report;
  return salvageEnvelope(false, {
    salvaged: true,
    records: report.keptRecords + 1,
    removedBytes: report.quarantinedBytes,
    removedRecords: report.discardedFrames,
    quarantine: report.quarantinePath,
    position: report.sequence,
  });
};

/**
 * The additive `migrate` verb (GH-435 F-10, AC-F10-3).
 *
 * `--dry-run` prints the mapping and writes nothing; a real run converts in one
 * commit after the recorded backup commit and refuses `change.migrate.loss`
 * naming every fact with no home, with zero bytes and no commit.
 */
const migrateHandler = async (
  runtime: StateCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = positionals[1];
  if (ref === undefined || !/^[A-Z][A-Z0-9]*-[0-9]+$/u.test(ref)) {
    return invocationFailure("state migrate requires: migrate <ref> [--dry-run]");
  }
  if (flags["--file"] !== undefined) {
    return invocationFailure("state migrate accepts no --file");
  }
  if (runtime.migrate === undefined) {
    return invocationFailure("the state migrate runtime is not configured");
  }
  const dryRun = flags["--dry-run"] === true;
  const outcome = await runtime.migrate({ changeRef: ref, dryRun });
  if (!outcome.ok) {
    return {
      error: {
        kind: "change",
        code: outcome.code,
        summary: outcome.detail,
        ...(outcome.field === undefined ? {} : { field: outcome.field }),
      },
    };
  }
  const report = outcome.report;
  // Q-2: the entrypoint classifies a bare record as `fallback.internal`, so a
  // success always carries the envelope's `data` member and a refusal its
  // `error` (the shape the contract family returns).
  return {
    data: {
      arm: "change",
      ref,
      verb: "migrate",
      dryRun,
      mapping: report.mapping,
      ...(dryRun
        ? { wouldWrite: [report.contractFile, report.openItemsFile], writtenBytes: 0 }
        : {
            contract: report.contractFile,
            openItems: report.openItemsFile,
            openItemsOutcome: report.openItemsOutcome,
            revision: report.revision,
            writtenBytes: report.writtenBytes,
            alreadyMigrated: report.alreadyMigrated,
            ...(report.backupSha === undefined ? {} : { backupSha: report.backupSha }),
            ...(report.commitSha === undefined ? {} : { commitSha: report.commitSha }),
          }),
    },
  };
};

/**
 * The additive `apply` verb (GH-436 F-7, AC-18): the whole operations list
 * lands as one transaction, or a failing operation applies none of it.
 */
const applyHandler = async (
  runtime: StateCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = positionals[1];
  const fromFile = stringFlag(flags, "--from-file");
  if (ref === undefined || !/^[A-Z][A-Z0-9]*-[0-9]+$/u.test(ref) || fromFile === undefined) {
    return invocationFailure("state apply requires: apply <ref> --from-file <ops.yaml>");
  }
  if (flags["--file"] !== undefined || flags["--dry-run"] === true) {
    return invocationFailure("state apply accepts only --from-file");
  }
  if (runtime.apply === undefined) {
    return invocationFailure("the state apply runtime is not configured");
  }
  const text = runtime.readFile(fromFile);
  if (text === undefined) {
    return repairFailure("change.schema.invalid", `the operations file ${fromFile} does not exist`);
  }
  const outcome = await runtime.apply({ changeRef: ref, text });
  if (!outcome.ok) {
    return {
      error: {
        kind: outcome.code.startsWith("change.") ? "change" : "state",
        code: outcome.code,
        summary: outcome.detail,
        ...(outcome.field === undefined ? {} : { field: outcome.field }),
      },
    };
  }
  return { data: { arm: "change", verb: "apply", ...outcome.report } };
};

/**
 * The explicit whole-ledger verification (GH-486 API-5, AC-04).
 *
 * `state verify [--json]` takes no work-item reference: it verifies the store
 * the invoking composition resolves for the working directory, the same store
 * the other state-family verbs open. It reads and reports; it repairs nothing.
 */
const verifyHandler = (
  runtime: StateCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Record<string, unknown> => {
  if (positionals.length > 1) {
    return invocationFailure("state verify takes no work-item reference");
  }
  if (runtime.store === undefined) {
    return invocationFailure("the state verify runtime is not configured");
  }
  const selector = stringFlag(flags, "--shard") ?? "all";
  if (selector !== "all" && selector !== "group" && !isCanonicalChangeRef(selector)) {
    return invocationFailure(
      `state verify --shard accepts all, group or one canonical change ref, not "${selector}"`,
    );
  }
  const sharded =
    runtime.store.verifyShards === undefined ? undefined : runtime.store.verifyShards(selector);
  if (sharded !== undefined) {
    if (!sharded.ok) {
      const position = sharded.error.location.record;
      const summary =
        position === undefined
          ? `state verify: ${sharded.error.code}`
          : `state verify: ${sharded.error.code} at record ${position}`;
      return {
        error: { kind: sharded.error.kind, code: sharded.error.code, summary },
      };
    }
    return {
      data: {
        arm: "state",
        verb: "verify",
        selector: sharded.value.selector,
        store: sharded.value.storePath,
        records: sharded.value.records,
        verifiedEmpty: sharded.value.records === 0,
        entries: sharded.value.entries,
        ...(sharded.value.closed === undefined ? {} : { closed: sharded.value.closed }),
      },
    };
  }
  if (selector !== "all") {
    return invocationFailure("the state verify runtime does not select shards");
  }
  const integrity = runtime.store.checkIntegrity();
  if (!integrity.ok) {
    const position = integrity.error.location.record;
    const summary =
      position === undefined
        ? `state verify: ${integrity.error.code}`
        : `state verify: ${integrity.error.code} at record ${position}`;
    return {
      error: { kind: integrity.error.kind, code: integrity.error.code, summary },
    };
  }
  const evidence = integrity.value.evidence;
  return {
    data: {
      arm: "state",
      verb: "verify",
      store: evidence.storePath,
      records: evidence.recordCount,
      verifiedEmpty: evidence.verifiedEmpty,
      verification: evidence.verification,
    },
  };
};

/**
 * The operator fence surface (GH-472 AC-02, PROOF-02).
 *
 * `state fence status` reports the invoking store's fence and writes nothing;
 * `state fence recover` clears exactly a stale fence and reports the previous
 * token, while a live fence refuses the delivered `state.lock.busy` and leaves
 * the file byte-identical. Neither verb waits for a fence: they are operator
 * reads and one guarded removal, not ledger writers.
 */
const fenceHandler = (
  runtime: StateCommandRuntime,
  positionals: readonly string[],
): Record<string, unknown> => {
  const verb = positionals[1];
  if (verb !== "status" && verb !== "recover") {
    return invocationFailure("state fence requires: fence status | fence recover");
  }
  if (positionals.length > 2) {
    return invocationFailure("state fence takes no further positional");
  }
  if (runtime.store === undefined) {
    return invocationFailure("the state fence runtime is not configured");
  }
  if (verb === "status") {
    const status = runtime.store.fenceStatus();
    return {
      data: {
        arm: "state",
        verb: "fence",
        action: "status",
        held: status.held,
        stale: status.stale,
        ...(status.token === undefined ? {} : { token: status.token }),
      },
    };
  }
  const recoveringToken = runtime.newFenceToken?.() ?? globalThis.crypto.randomUUID();
  const recovered = runtime.store.recoverFence(recoveringToken);
  if (!recovered.ok) {
    return {
      error: {
        kind: recovered.error.kind,
        code: recovered.error.code,
        summary: `state fence recover: ${recovered.error.code}`,
      },
    };
  }
  const report = recovered.value;
  return {
    data: {
      arm: "state",
      verb: "fence",
      action: "recover",
      recovered: true,
      token: report.token,
      staleToken: report.staleToken,
      recoveredAtMs: report.recoveredAtMs,
      path: report.path,
    },
  };
};

const repairHandler = async (
  runtime: StateCommandRuntime,
  flags: Readonly<Record<string, string | true>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const ref = positionals[1];
  const file = stringFlag(flags, "--file");
  if (ref === undefined || !/^[A-Z][A-Z0-9]*-[0-9]+$/u.test(ref) || file === undefined) {
    return invocationFailure("state repair requires: repair <ref> --file <path>");
  }
  if (flags["--dry-run"] === true) {
    return invocationFailure("state repair accepts no --dry-run");
  }
  const lock = runtime.lock;
  const acquisition =
    lock === undefined
      ? undefined
      : acquireChangeLock({
          changeRef: ref,
          path: lock.path(ref),
          port: lock.port,
          sleep: lock.sleep,
          ...(lock.maxAttempts === undefined ? {} : { maxAttempts: lock.maxAttempts }),
          ...(lock.retryMs === undefined ? {} : { retryMs: lock.retryMs }),
          ...(lock.stalenessMs === undefined ? {} : { stalenessMs: lock.stalenessMs }),
        });
  if (acquisition !== undefined && !acquisition.ok) {
    return repairFailure(acquisition.code, "another writer holds the per-change lock");
  }
  try {
    // The working-tree read happens INSIDE the locked region: a concurrent typed
    // write between a pre-lock read and the rewrite would otherwise race the
    // repair the lock claims to serialise.
    const workingBytes = runtime.readFile(file);
    if (workingBytes === undefined) {
      return repairFailure("change.repair.unsafe", `the file ${file} does not exist`);
    }
    const committedBytes = runtime.committedBlob(file) ?? "";
    const working = parseOpenItemsValue(runtime.decode(workingBytes));
    const committed = parseOpenItemsValue(runtime.decode(committedBytes));
    const decision = decideChangeRepair({ working, committed, workingBytes, committedBytes });
    if (decision.outcome !== "formatting-only") {
      return repairFailure(decision.code, decision.detail);
    }
    const change = runtime.changeFacts?.(ref);
    const messageContext = buildMessageContext({
      change: {
        ref,
        title: change?.title ?? ref,
        changeType: change?.changeType ?? "fix",
        ...(change?.revision === undefined ? {} : { revision: change.revision }),
      },
      operation: {
        kind: "state.repair",
        actor: runtime.repairedBy,
        domain: "change",
        command: `state repair ${ref} --file ${file}`,
        at: runtime.nowIso?.() ?? "",
      },
      payload: stateRepairPayload({ file, repairedBy: runtime.repairedBy }),
      references: { changeRef: ref },
      meta: runtime.messageMeta?.() ?? messageMetaOf({ toolName: "", toolVersion: "0.0.0" }),
    });
    const rendered = composeMessage({ context: messageContext });
    if (!rendered.ok) {
      return {
        error: {
          kind: rendered.code.startsWith("message.") ? "message" : "change",
          code: rendered.code,
          summary: rendered.summary,
        },
      };
    }
    const body = renderedCommitBody(rendered);
    runtime.writeFile(file, decision.bytes);
    const committedResult = await runtime.commit({
      files: [file],
      subject: rendered.subject,
      body,
      message: {
        templateId: rendered.templateId,
        templateVersion: rendered.templateVersion,
        contextHash: rendered.contextHash,
      },
    });
    if (!committedResult.ok) {
      // NFR-1: a refused commit restores the previous bytes, so the tree is
      // unchanged byte for byte.
      runtime.writeFile(file, workingBytes);
      return repairFailure(committedResult.code, committedResult.detail);
    }
    return {
      data: {
        arm: "change",
        ref,
        file,
        outcome: decision.outcome,
        valuesPreserved: true,
        commitSha: committedResult.sha,
      },
    };
  } finally {
    if (runtime.lock !== undefined) releaseChangeLock(runtime.lock.port, runtime.lock.path(ref));
  }
};

/** Build the `state` command definition over the injected runtime. */
export const createStateCommandDefinition = (runtime: StateCommandRuntime): CommandDefinition => ({
  flags: ["--dry-run", "--foreground", "--rollback"],
  requiresValue: ["--file", "--from-file", "--shard", "--to"],
  positionals: { max: 4 },
  humanSuccess: true,
  humanText: (data) => {
    const serviceText = renderStateServiceHuman(data);
    if (serviceText !== undefined) return serviceText;
    if (typeof data !== "object" || data === null) return undefined;
    if ("mapping" in data) {
      const record = data as {
        readonly ref?: unknown;
        readonly dryRun?: unknown;
        readonly mapping?: unknown;
      };
      const mapping = Array.isArray(record.mapping)
        ? (record.mapping as readonly MigrationMappingEntry[])
        : [];
      const header =
        record.dryRun === true
          ? `state migrate (change arm) ${String(record.ref ?? "")} --dry-run: ${String(mapping.length)} entr(y/ies), nothing written`
          : `state migrate (change arm) ${String(record.ref ?? "")}: ${String(mapping.length)} entr(y/ies)`;
      return [header, ...mapping.map((entry) => `  ${mappingLine(entry)}`)].join("\n");
    }
    if ("operations" in data) {
      const record = data as {
        readonly changeRef?: unknown;
        readonly operations?: unknown;
        readonly events?: unknown;
      };
      return `state apply (change arm) ${String(record.changeRef ?? "")}: ${String(record.operations ?? 0)} operation(s), ${String(record.events ?? 0)} event(s)`;
    }
    if ("verb" in data && (data as { readonly verb?: unknown }).verb === "verify") {
      const record = data as { readonly records?: unknown };
      return `state verify (state arm): ${String(record.records ?? 0)} record(s) verified`;
    }
    if ("verb" in data && (data as { readonly verb?: unknown }).verb === "split") {
      const record = data as { readonly status?: unknown; readonly records?: unknown };
      return record.status === "already-split"
        ? "state split (state arm): already-split"
        : `state split (state arm): ${String(record.records ?? 0)} record(s) split`;
    }
    if ("verb" in data && (data as { readonly verb?: unknown }).verb === "restore") {
      const record = data as { readonly records?: unknown; readonly path?: unknown };
      return `state restore (state arm): ${String(record.records ?? 0)} record(s) at ${String(record.path ?? "")}`;
    }
    if ("verb" in data && (data as { readonly verb?: unknown }).verb === "salvage") {
      const record = data as {
        readonly dryRun?: unknown;
        readonly salvaged?: unknown;
        readonly records?: unknown;
        readonly removedBytes?: unknown;
        readonly removedRecords?: unknown;
        readonly quarantine?: unknown;
        readonly position?: unknown;
      };
      const mode = record.dryRun === true ? " --dry-run" : "";
      if (record.salvaged !== true) {
        // A verified or empty ledger carries no position (the JSON envelope
        // keeps `position: null`), so a null position is the no-op branch in
        // both the dry run and the apply (GH-518 RFIND-12).
        return record.position === undefined || record.position === null
          ? `state salvage${mode} (state arm): no terminal tail, nothing removed`
          : `state salvage${mode} (state arm): a terminal tail at record ${String(record.position)}, ${String(record.removedBytes)} byte(s) would be removed`;
      }
      return `state salvage (state arm): removed ${String(record.removedBytes)} byte(s) at record ${String(record.position)}, quarantined at ${String(record.quarantine ?? "")}, ${String(record.records ?? 0)} record(s) verified`;
    }
    if ("verb" in data && (data as { readonly verb?: unknown }).verb === "fence") {
      const record = data as {
        readonly action?: unknown;
        readonly held?: unknown;
        readonly stale?: unknown;
        readonly token?: unknown;
        readonly staleToken?: unknown;
      };
      if (record.action === "recover") {
        return `state fence recover (state arm): cleared the stale fence held by ${String(record.staleToken ?? "")}`;
      }
      const condition =
        record.held === true ? (record.stale === true ? "stale" : "live") : "absent";
      return `state fence status (state arm): ${condition}${record.token === undefined ? "" : ` (${String(record.token)})`}`;
    }
    if (typeof data === "object" && data !== null && "commitSha" in data) {
      return `state repair (change arm) ${String((data as { file?: unknown }).file ?? "")}`;
    }
    return undefined;
  },
  handler: ({ flags, positionals }) => {
    if (positionals[0] === "service") {
      return runStateServiceCommand(runtime.service, flags, positionals);
    }
    if (positionals[0] === "outbox") {
      return outboxHandler(runtime, flags, positionals);
    }
    if (positionals[0] === "split") {
      return runtime.split === undefined
        ? invocationFailure("the state split runtime is not configured")
        : runtime.split(flags);
    }
    if (positionals[0] === "restore") {
      return runtime.restore === undefined
        ? invocationFailure("the state restore runtime is not configured")
        : runtime.restore(flags);
    }
    if (positionals[0] === "repair") return repairHandler(runtime, flags, positionals);
    if (positionals[0] === "migrate") return migrateHandler(runtime, flags, positionals);
    if (positionals[0] === "apply") return applyHandler(runtime, flags, positionals);
    if (positionals[0] === "verify") return verifyHandler(runtime, flags, positionals);
    if (positionals[0] === "salvage") return salvageHandler(runtime, flags, positionals);
    if (positionals[0] === "fence") return fenceHandler(runtime, positionals);
    // `state` with no verb (and `state --shard <selector>`) is the explicit
    // whole-store verification the selector extends (GH-487 API-06).
    if (positionals[0] === undefined) return verifyHandler(runtime, flags, positionals);
    return invocationFailure(
      "state requires: service, repair, migrate, apply, verify, salvage, fence, outbox",
    );
  },
});
