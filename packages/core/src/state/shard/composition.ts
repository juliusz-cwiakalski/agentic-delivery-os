/**
 * The shard-aware store composition (GH-487 API-01..05, TDR-0092 D-1/D-2/D-4).
 *
 * One port over a repository root. Every write resolves its shard by path
 * derivation from the record kind (and, for `document`, its family); an
 * explicit `workItemRef` writer takes only that change shard's fence, while a
 * no-arg writer holds the repository group-store fence at the root (including
 * when shards exist) and releasing the handle releases every held fence; a
 * read opens only the shard(s) its keys name and a multi-shard read names each
 * shard's atSeq and discloses an unreadable shard. Two shards never share a
 * fence, a write or a flush.
 */
import {
  isCanonicalChangeRef,
  type StateAppendOutcome,
  type StateAppendRequest,
  type StateDocumentReplaceRequest,
  type StateDocumentReport,
  type StateFailure,
  type StateFailureCode,
  type StateFenceAcquisition,
  type StateFenceHandle,
  type StateFenceRecoveryReport,
  type StateFenceReleaseReport,
  type StateFenceStatus,
  type StateIntegrityOutcome,
  type StateJsonValue,
  type StateReadEvidence,
  type StateReadOutcome,
  type StateReadRequest,
  type StateRecord,
  type StateRepairOutcome,
  type StateResult,
  type StateSafeLocation,
  type StateSalvageOutcome,
  type StateSalvagePlan,
  type StateShardVerifyEntry,
  type StateShardVerifyOutcome,
  type StateStoreArtifact,
  type StateStoreArtifactReadRequest,
  type StateStoreArtifactRequest,
  type StateStoreIdentity,
  type StateStorePort,
} from "#contracts";
import { verifyAuditChain } from "../audit.js";
import type { StateStoreOptions } from "../index.js";
import { resolveDocumentFamily } from "./documents.js";
import { activeLedgerPath, changesDirectory, shardDirectory } from "./layout.js";
import {
  changeRefOfRecordLike,
  isChangeShardKind,
  routeReadKey,
  routeRecord,
  type ShardReadTarget,
} from "./routing.js";
import { verifyStoreDirectoryStable } from "./verify.js";

/** The single-store factory the composition delegates one shard at a time. */
export type SingleStoreFactory = (
  identity: StateStoreIdentity,
  options: StateStoreOptions,
) => StateStorePort;

const fail = (code: StateFailureCode, location: StateSafeLocation): StateResult<never> => ({
  ok: false,
  error: { kind: "state", code, consequence: "not_landed", location },
});

const changedIdentity = (
  identity: StateStoreIdentity,
  stateDirectory: string,
): StateStoreIdentity => ({ ...identity, stateDirectory });

const canonicalOrFailure = (value: string): string | undefined =>
  isCanonicalChangeRef(value) ? value : undefined;

type HeldFence = {
  readonly token: string;
  readonly dirs: Map<string, StateFenceHandle>;
};

/** Create the shard-aware store over one repository root. */
export const createShardedStateStore = (
  identity: StateStoreIdentity,
  options: StateStoreOptions,
  createSingle: SingleStoreFactory,
): StateStorePort => {
  const root = identity.stateDirectory;
  const workspaceId = identity.workspaceId;
  const single = new Map<string, StateStorePort>();
  const activeHandles = new Map<StateFenceHandle, HeldFence>();

  const storeFor = (directory: string): StateStorePort => {
    const existing = single.get(directory);
    if (existing !== undefined) return existing;
    const created = createSingle(changedIdentity(identity, directory), options);
    single.set(directory, created);
    return created;
  };

  const group = (): StateStorePort => storeFor(root);

  // A refused change-scoped append still leaves an explicit, verified-empty
  // group store rather than an absent file (GH-487 AC-25). The fence alone
  // writes nothing; the first append names the store.
  const ensureGroupStoreFile = (): void => {
    if (!options.edge.exists(root)) options.edge.ensureDirectory(root);
    const header = `${root}/header.${encodeURIComponent(workspaceId)}.json`;
    if (!options.edge.exists(header)) {
      options.edge.writeFile(
        header,
        `${JSON.stringify({ schemaVersion: identity.schemaVersion })}\n`,
      );
    }
    const ledger = activeLedgerPath(root, workspaceId);
    if (!options.edge.exists(ledger)) options.edge.writeFile(ledger, "");
  };

  const changeShards = (): readonly string[] => {
    const directory = changesDirectory(root);
    if (!options.edge.exists(directory)) return [];
    return options.edge
      .listDirectory(directory)
      .filter((name) => canonicalOrFailure(name) === name)
      .sort();
  };

  // The split marker is the cutover (TDR-0092 D-6): until it exists a root is
  // the delivered single-ledger composition, so a change-family read still sees
  // the group ledger's legacy records beside any shard a routed write created.
  const legacyComposition = (): boolean =>
    !options.edge.exists(`${root}/split.default.json`) && changeShards().length === 0;

  // A legacy root (a non-empty delivered group ledger, no split marker and no
  // shard yet) keeps the delivered single-ledger WRITE placement; the split is
  // what moves the change kinds out. A fresh root begins sharded.
  const legacyWriteMode = (): boolean => {
    if (!legacyComposition()) return false;
    if (changeShards().length > 0) return false;
    const ledger = activeLedgerPath(root, workspaceId);
    return options.edge.exists(ledger) && options.edge.byteSize(ledger) > 0;
  };

  const dirsForRead = (target: ShardReadTarget): readonly string[] => {
    if (target.kind === "change" && legacyComposition()) {
      const shard = shardDirectory(root, target.ref);
      return options.edge.exists(shard) ? [root, shard] : [root];
    }
    return dirForTarget(target);
  };

  const dirForTarget = (target: ShardReadTarget): readonly string[] => {
    if (target.kind === "group") return [root];
    if (target.kind === "change") return [shardDirectory(root, target.ref)];
    return [root, ...changeShards().map((ref) => shardDirectory(root, ref))];
  };

  const shardNameOf = (directory: string): string =>
    directory === root ? "group" : (directory.split("/").at(-1) ?? directory);

  const atSeqEvidence = (
    parts: readonly { readonly shard: string; readonly evidence: StateReadEvidence }[],
    records: readonly StateRecord[],
    unreadable: readonly { readonly shard: string; readonly code: string }[] = [],
    closed?: boolean,
  ): StateReadEvidence => ({
    storePath: activeLedgerPath(root, workspaceId),
    verification: ["framing", "terminal", "sequence", "checksum"],
    verifiedEmpty: records.length === 0,
    recordCount: records.length,
    atSeq: Object.fromEntries(parts.map((part) => [part.shard, part.evidence.recordCount])),
    ...(unreadable.length > 0 ? { unreadable } : {}),
    ...(closed === undefined ? {} : { closed }),
  });

  const acquireDir = (directory: string, token: string): StateResult<StateFenceHandle> => {
    const acquired = storeFor(directory).acquireFence(token);
    return acquired.ok ? { ok: true, value: acquired.value.handle } : acquired;
  };

  const aggregateHandle = (token: string): StateFenceHandle =>
    ({
      token,
      workspaceId,
      fenceNamespace: identity.fenceNamespace,
    }) as StateFenceHandle;

  const heldHandleFor = (
    held: HeldFence,
    directory: string,
  ):
    | { readonly handle: StateFenceHandle; readonly transient: boolean }
    | { readonly error: StateFailure } => {
    const existing = held.dirs.get(directory);
    if (existing !== undefined) return { handle: existing, transient: false };
    const acquired = acquireDir(directory, held.token);
    if (!acquired.ok) return { error: acquired.error };
    return { handle: acquired.value, transient: true };
  };

  const appendOne = (
    held: HeldFence,
    request: StateAppendRequest,
  ): StateResult<StateAppendOutcome> => {
    // A raw caller that omits the additive field is routed by the ref its own
    // payload or key names, for every change kind except `phase.transition`
    // (whose strict missing-ref refusal is AC-25).
    const derivedRef =
      request.workItemRef === undefined &&
      request.kind !== "phase.transition" &&
      isChangeShardKind(request.kind)
        ? changeRefOfRecordLike(request.recordKey, request.payload)
        : undefined;
    const routed = routeRecord({
      kind: request.kind,
      ...(request.workItemRef === undefined
        ? derivedRef === undefined
          ? {}
          : { workItemRef: derivedRef }
        : { workItemRef: request.workItemRef }),
      recordKey: request.recordKey,
    });
    if (!routed.ok) {
      return fail(routed.refusal.code, { path: root, missingKeys: [request.kind] });
    }
    const directory =
      routed.target.class === "change" && !legacyWriteMode()
        ? shardDirectory(root, routed.target.key)
        : root;
    const target = heldHandleFor(held, directory);
    if ("error" in target) return { ok: false, error: target.error };
    const sub = storeFor(directory);
    const appended = sub.append(target.handle, request);
    if (target.transient) sub.releaseFence(target.handle);
    return appended;
  };

  const routeAppendDirectory = (
    request: StateAppendRequest,
  ): StateResult<{ readonly directory: string }> => {
    const derivedRef =
      request.workItemRef === undefined &&
      request.kind !== "phase.transition" &&
      isChangeShardKind(request.kind)
        ? changeRefOfRecordLike(request.recordKey, request.payload)
        : undefined;
    const routed = routeRecord({
      kind: request.kind,
      ...(request.workItemRef === undefined
        ? derivedRef === undefined
          ? {}
          : { workItemRef: derivedRef }
        : { workItemRef: request.workItemRef }),
      recordKey: request.recordKey,
    });
    if (!routed.ok) {
      return fail(routed.refusal.code, { path: root, missingKeys: [request.kind] });
    }
    const directory =
      routed.target.class === "change" && !legacyWriteMode()
        ? shardDirectory(root, routed.target.key)
        : root;
    return { ok: true, value: { directory } };
  };

  const appendBatch = (
    handle: StateFenceHandle,
    requests: readonly StateAppendRequest[],
  ): StateResult<readonly StateAppendOutcome[]> => {
    const held = activeHandles.get(handle);
    if (held === undefined) return fail("state.lock.busy", { path: root });
    if (requests.length === 0) return { ok: true, value: [] };
    // Resolve every target and pre-acquire the shard fences for the batch
    // before any record lands, so a refused fence leaves no partial state.
    const planned: { readonly request: StateAppendRequest; readonly directory: string }[] = [];
    for (const request of requests) {
      const routed = routeAppendDirectory(request);
      if (!routed.ok) return routed;
      planned.push({ request, directory: routed.value.directory });
    }
    const transientDirs: string[] = [];
    for (const directory of new Set(planned.map((entry) => entry.directory))) {
      if (held.dirs.has(directory)) continue;
      const acquired = acquireDir(directory, held.token);
      if (!acquired.ok) {
        for (const transient of transientDirs) {
          const transientHandle = held.dirs.get(transient);
          if (transientHandle !== undefined) {
            storeFor(transient).releaseFence(transientHandle);
            held.dirs.delete(transient);
          }
        }
        return acquired;
      }
      held.dirs.set(directory, acquired.value);
      transientDirs.push(directory);
    }
    const outcomes: StateAppendOutcome[] = [];
    try {
      let index = 0;
      while (index < planned.length) {
        const directory = planned[index]?.directory ?? root;
        const run: StateAppendRequest[] = [];
        while (index < planned.length && planned[index]?.directory === directory) {
          const entry = planned[index];
          if (entry !== undefined) run.push(entry.request);
          index += 1;
        }
        const sub = storeFor(directory);
        const subHandle = held.dirs.get(directory);
        if (subHandle === undefined) {
          return fail("state.lock.busy", { path: root });
        }
        const batch = sub.appendBatch;
        if (batch !== undefined) {
          const appended = batch.call(sub, subHandle, run);
          if (!appended.ok) return appended;
          outcomes.push(...appended.value);
          continue;
        }
        for (const request of run) {
          const appended = sub.append(subHandle, request);
          if (!appended.ok) return appended;
          outcomes.push(appended.value);
        }
      }
      return { ok: true, value: outcomes };
    } finally {
      for (const transient of transientDirs) {
        const transientHandle = held.dirs.get(transient);
        if (transientHandle !== undefined) {
          storeFor(transient).releaseFence(transientHandle);
          held.dirs.delete(transient);
        }
      }
    }
  };

  const selectDirs = (requiredKeys: readonly string[]): readonly string[] => {
    const directories = new Set<string>();
    if (requiredKeys.length === 0) {
      for (const directory of dirForTarget({ kind: "all" })) directories.add(directory);
      return [...directories];
    }
    for (const key of requiredKeys) {
      for (const directory of dirsForRead(routeReadKey(key))) directories.add(directory);
    }
    return [...directories];
  };

  const verifyShards = (selector?: string): StateResult<StateShardVerifyOutcome> => {
    const entries: StateShardVerifyEntry[] = [];
    let total = 0;
    let singleClosed: boolean | undefined;
    const selected: { readonly dir: string; readonly name: string }[] = [];
    if (selector === undefined || selector === "" || selector === "all") {
      selected.push({ dir: root, name: "group" });
      for (const ref of changeShards()) {
        selected.push({ dir: shardDirectory(root, ref), name: ref });
      }
    } else if (selector === "group") {
      selected.push({ dir: root, name: "group" });
    } else if (isCanonicalChangeRef(selector)) {
      selected.push({ dir: shardDirectory(root, selector), name: selector });
    } else {
      return fail("state.store.unknown", { path: root });
    }
    for (const item of selected) {
      const subStore = storeFor(item.dir);
      const verified = verifyStoreDirectoryStable(
        {
          edge: options.edge,
          storeDirectory: item.dir,
          workspaceId,
          shard: item.name,
          reportClosure: item.name !== "group",
        },
        {
          liveFence: () => {
            const status = subStore.fenceStatus();
            return status.held && !status.stale;
          },
          sleep: (milliseconds) => options.edge.sleep(milliseconds),
        },
      );
      if (!verified.ok) {
        return fail(verified.failure.code, {
          path: verified.failure.path,
          record: verified.failure.record,
        });
      }
      if (item.name === "group") {
        // The group store's audit keyed chain is part of the verify verdict
        // (AC-04): a rewritten audit record with a recomputed FNV checksum
        // passes the frame verifier but breaks the HMAC chain.
        const audit = verifyAuditChain(storeFor(root));
        if (!audit.ok) {
          return fail(audit.error.code as StateFailureCode, audit.error.location);
        }
        if (!audit.value.verified) {
          const firstBreak = audit.value.breaks[0];
          return fail("state.store.torn", {
            path: audit.value.storePath,
            ...(firstBreak === undefined ? {} : { record: firstBreak.position }),
          });
        }
      }
      entries.push(verified.entry);
      total += verified.entry.records;
      if (item.name !== "group") singleClosed = verified.entry.closed;
    }
    const onlyOne = selected.length === 1 ? selected[0] : undefined;
    return {
      ok: true,
      value: {
        selector: selector === undefined || selector === "" ? "all" : selector,
        entries,
        records: total,
        storePath:
          onlyOne === undefined
            ? activeLedgerPath(root, workspaceId)
            : activeLedgerPath(onlyOne.dir, workspaceId),
        ...(onlyOne !== undefined && onlyOne.name !== "group" && singleClosed !== undefined
          ? { closed: singleClosed }
          : {}),
      },
    };
  };

  /**
   * GH-543 RFIND-17: bounded recent-record read over the shard(s) the prefix
   * names. Each named shard reads only its constant tail window, so a mature
   * group ledger is never scanned under the shared fence. A single-store that
   * predates the additive method falls back to its prefix read.
   */
  const readRecentRecords = (
    prefix: string | undefined,
    maxBytes?: number,
  ): StateResult<{
    readonly records: readonly StateRecord[];
    readonly evidence: StateReadEvidence;
  }> => {
    const target = prefix === undefined ? { kind: "all" as const } : routeReadPrefixOf(prefix);
    const directories = dirsForRead(target);
    if (directories.length === 1) {
      const directory = directories[0] as string;
      const sub = storeFor(directory);
      const recent = sub.readRecentRecords;
      return recent === undefined
        ? sub.readRecords(prefix)
        : maxBytes === undefined
          ? recent.call(sub, prefix)
          : recent.call(sub, prefix, maxBytes);
    }
    const records: StateRecord[] = [];
    const parts: { shard: string; evidence: StateReadEvidence }[] = [];
    for (const directory of directories) {
      const sub = storeFor(directory);
      const recent = sub.readRecentRecords;
      const read =
        recent === undefined
          ? sub.readRecords(prefix)
          : maxBytes === undefined
            ? recent.call(sub, prefix)
            : recent.call(sub, prefix, maxBytes);
      if (!read.ok) return read;
      parts.push({ shard: shardNameOf(directory), evidence: read.value.evidence });
      records.push(...read.value.records);
    }
    return {
      ok: true,
      value: { records, evidence: atSeqEvidence(parts, records) },
    };
  };

  const port: StateStorePort = {
    identity,

    read(request: StateReadRequest): StateResult<StateReadOutcome> {
      if (changeShards().length === 0) return group().read(request);
      const directories = selectDirs(request.requiredKeys);
      const values: Record<string, StateJsonValue> = {};
      const parts: { shard: string; evidence: StateReadEvidence }[] = [];
      const records: StateRecord[] = [];
      for (const directory of directories) {
        const read = storeFor(directory).readRecords();
        if (!read.ok) return read;
        parts.push({ shard: shardNameOf(directory), evidence: read.value.evidence });
        records.push(...read.value.records);
        for (const record of read.value.records) values[record.key] = record.payload;
      }
      const missing = request.requiredKeys.filter((key) => !Object.hasOwn(values, key));
      if (missing.length > 0) {
        return fail("state.keys.missing", {
          path: activeLedgerPath(root, workspaceId),
          record: records.length,
          missingKeys: missing,
        });
      }
      const picked: Record<string, StateJsonValue> = {};
      for (const key of request.requiredKeys) picked[key] = values[key] as StateJsonValue;
      return {
        ok: true,
        value: { values: picked, evidence: atSeqEvidence(parts, records) },
      };
    },

    readRecords(prefix?: string): StateResult<{
      readonly records: readonly StateRecord[];
      readonly evidence: StateReadEvidence;
    }> {
      const target = prefix === undefined ? { kind: "all" as const } : routeReadPrefixOf(prefix);
      const directories = dirsForRead(target);
      if (directories.length === 1) {
        return storeFor(directories[0] as string).readRecords(prefix);
      }
      const records: StateRecord[] = [];
      const parts: { shard: string; evidence: StateReadEvidence }[] = [];
      const unreadable: { shard: string; code: string }[] = [];
      for (const directory of directories) {
        const read = storeFor(directory).readRecords(prefix);
        if (!read.ok) {
          unreadable.push({ shard: shardNameOf(directory), code: read.error.code });
          continue;
        }
        parts.push({ shard: shardNameOf(directory), evidence: read.value.evidence });
        records.push(...read.value.records);
      }
      return {
        ok: true,
        value: { records, evidence: atSeqEvidence(parts, records, unreadable) },
      };
    },

    append(handle: StateFenceHandle, request: StateAppendRequest): StateResult<StateAppendOutcome> {
      const held = activeHandles.get(handle);
      if (held === undefined) return fail("state.lock.busy", { path: root });
      const routed = routeRecord({
        kind: request.kind,
        recordKey: request.recordKey,
        ...(request.workItemRef === undefined ? {} : { workItemRef: request.workItemRef }),
      });
      if (!routed.ok) {
        // A refused write still leaves an explicit, verified-empty group store
        // (the delivered store's first-write creation), never an absent file.
        ensureGroupStoreFile();
      }
      return appendOne(held, request);
    },

    replaceDocument(
      handle: StateFenceHandle,
      request: StateDocumentReplaceRequest,
    ): StateResult<StateDocumentReport> {
      const held = activeHandles.get(handle);
      if (held === undefined) return fail("state.lock.busy", { path: root });
      const family = resolveDocumentFamily(request.name);
      let directory: string;
      if (!family.ok) {
        // A root that has never begun sharding keeps the delivered generic
        // document capability; once a change shard exists every document is
        // placed by its declared family and an unknown name refuses (AC-26).
        if (options.edge.exists(changesDirectory(root))) {
          return fail("state.store.unknown", { path: root });
        }
        directory = root;
      } else {
        directory =
          family.family.family === "group" ? root : shardDirectory(root, family.family.changeRef);
      }
      const target = heldHandleFor(held, directory);
      if ("error" in target) return { ok: false, error: target.error };
      const sub = storeFor(directory);
      const replaced = sub.replaceDocument(target.handle, request);
      if (target.transient) sub.releaseFence(target.handle);
      return replaced;
    },

    acquireFence(token: string, workItemRef?: string): StateResult<StateFenceAcquisition> {
      const handle = aggregateHandle(token);
      const dirs = new Map<string, StateFenceHandle>();
      if (workItemRef !== undefined) {
        if (!isCanonicalChangeRef(workItemRef)) {
          return fail("state.keys.missing", { path: root });
        }
        // RFIND-28: a never-split legacy root keeps single-ledger placement
        // until the split, so a change-scoped acquisition takes the root fence
        // and never creates the first change shard as a side effect. A fresh
        // root or one that has begun sharding takes the change shard's fence.
        const directory = legacyWriteMode() ? root : shardDirectory(root, workItemRef);
        const acquired = acquireDir(directory, token);
        if (!acquired.ok) return acquired;
        dirs.set(directory, acquired.value);
        activeHandles.set(handle, { token, dirs });
        return { ok: true, value: { handle, token } };
      }
      // A no-arg fence always holds the repository group-store fence at the
      // root, including when a change shard exists (GH-545 AC-01). Group-routed
      // appends reuse this held handle without a transient fence.
      const acquired = acquireDir(root, token);
      if (!acquired.ok) return acquired;
      dirs.set(root, acquired.value);
      activeHandles.set(handle, { token, dirs });
      return { ok: true, value: { handle, token } };
    },

    releaseFence(handle: StateFenceHandle): StateResult<StateFenceReleaseReport> {
      const held = activeHandles.get(handle);
      if (held === undefined) return fail("state.lock.busy", { path: root });
      let released = true;
      for (const [directory, subHandle] of held.dirs) {
        const result = storeFor(directory).releaseFence(subHandle);
        if (!result.ok || !result.value.released) released = false;
      }
      activeHandles.delete(handle);
      return { ok: true, value: { token: held.token, released } };
    },

    fenceStatus(): StateFenceStatus {
      return group().fenceStatus();
    },

    recoverFence(token: string): StateResult<StateFenceRecoveryReport> {
      const recovered = group().recoverFence(token);
      if (recovered.ok) activeHandles.clear();
      return recovered;
    },

    checkIntegrity(): StateResult<StateIntegrityOutcome> {
      if (changeShards().length === 0) return group().checkIntegrity();
      const verified = verifyShards("all");
      if (!verified.ok) return verified;
      return {
        ok: true,
        value: {
          evidence: {
            storePath: verified.value.storePath,
            verification: ["framing", "terminal", "sequence", "checksum"],
            verifiedEmpty: verified.value.records === 0,
            recordCount: verified.value.records,
          },
        },
      };
    },

    repairTornTail(): StateResult<StateRepairOutcome> {
      return group().repairTornTail();
    },

    salvage(handle: StateFenceHandle): StateResult<StateSalvageOutcome> {
      const held = activeHandles.get(handle);
      if (held === undefined) return fail("state.lock.busy", { path: root });
      // `state.salvage` is shard-local: a handle bound to one change shard
      // salvages that shard; a group handle salvages the group store.
      const changeDirs = [...held.dirs.keys()].filter((directory) => directory !== root);
      const directory = changeDirs.length === 1 ? (changeDirs[0] as string) : root;
      const subHandle = held.dirs.get(directory);
      if (subHandle === undefined) {
        const target = heldHandleFor(held, directory);
        if ("error" in target) return { ok: false, error: target.error };
        const sub = storeFor(directory);
        const salvaged = sub.salvage(target.handle);
        if (target.transient) sub.releaseFence(target.handle);
        return salvaged;
      }
      return storeFor(directory).salvage(subHandle);
    },

    /**
     * The composed salvage classification of the invoking store (GH-518
     * API-1, DEC-02): the group store's own base-aware verdict, with no fence
     * and no write, so a dry run and the apply share one classification.
     */
    salvagePreview(): StateResult<StateSalvagePlan> {
      const preview = group().salvagePreview;
      return preview === undefined ? fail("state.store.unknown", { path: root }) : preview();
    },

    readStoreArtifact(request: StateStoreArtifactReadRequest): StateResult<StateStoreArtifact> {
      return group().readStoreArtifact(request);
    },

    ensureStoreArtifact(request: StateStoreArtifactRequest): StateResult<StateStoreArtifact> {
      return group().ensureStoreArtifact(request);
    },
  };

  Object.defineProperty(port, "appendBatch", {
    value: appendBatch,
    enumerable: false,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(port, "verifyShards", {
    value: verifyShards,
    enumerable: false,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(port, "readRecentRecords", {
    value: readRecentRecords,
    enumerable: false,
    writable: true,
    configurable: true,
  });
  // Construction performs the delivered open checks for the group store at the
  // same boundary the single store did; a later header rewrite is a read-time
  // verdict, not a construction one.
  group();
  return port;
};

/** Local alias kept beside the port so the prefix router is read once. */
const routeReadPrefixOf = (prefix: string): ShardReadTarget => routeReadKey(prefix);
