/**
 * The resident state-service foreground entry and command composition
 * (GH-489 API-5; DEC-02, DEC-03, DEC-05; AC-09, AC-11, AC-13, AC-16).
 *
 * `state service start --foreground` acquires the single-instance lock, loads
 * each shard from a snapshot plus the ledger tail, binds the 0600 socket in the
 * verified 0700 host root, serves until stop, writes a final snapshot and
 * releases the lock. The rest of the family (`stop`, `status`, `stats`,
 * `migrate`) is composed here over the injected edge, transport and store, so the
 * command handlers stay free of any runtime call.
 */
import { existsSync, readdirSync } from "node:fs";
import { createNodeProcessPort } from "@delivery-os/adapters/daemon";
import {
  acquireStateServiceLock,
  createStateServiceEngine,
  createStateServiceGroupCommitWriter,
  createStateServiceServer,
  daemonScopeDigest,
  decodeStateServiceFrame,
  encodeStateServiceFrame,
  encodeStateServiceSnapshot,
  foldOutboxLag,
  loadComposedStateServiceEngine,
  loadStateServiceShard,
  loadVerifiedStateServiceEngine,
  type OutboxApplyPorts,
  type OutboxConsumerPort,
  type OutboxDrainLoop,
  type OutboxShardPort,
  parseStateServiceSnapshot,
  releaseStateServiceLock,
  type StateServiceEngine,
  startOutboxDrain,
  stateServiceAvailability,
  stateServiceDigest,
} from "@delivery-os/core";
import {
  isCanonicalChangeRef,
  PROJECT_KEY_PATTERN,
  PROJECT_UNBOUND_SEGMENT,
  PROJECTS_CONTAINER_SEGMENT,
  STATE_SCHEMA_VERSION,
  STATE_SERVICE_MIGRATION_SCHEMA,
  type StateAppendRequest,
  type StateJsonValue,
  type StateServiceEdgePort,
  type StateServiceFrame,
  type StateServiceLockRecord,
  type StateServiceMigrationMarker,
  type StateServiceOperationRequest,
  type StateServiceRequestFrame,
  type StateServiceResult,
  type StateServiceStatusSnapshot,
  type StateServiceTelemetrySnapshot,
  type StateServiceTransportPort,
  type StateStorePort,
} from "@delivery-os/core/contracts";
import {
  createNodeStateEdge,
  createSingleStateStore,
  listSealedSegments,
  type StateRuntimeEdge,
  verifyStoreDirectoryStable,
} from "@delivery-os/core/state";
import type {
  StateServiceCommandRuntime,
  StateServiceEnsureData,
  StateServiceMigrateData,
  StateServiceStatsData,
  StateServiceStatusData,
  StateServiceStopData,
} from "./commands/state-service.js";

/** Everything the service runtime reads; no runtime call is composed here. */
export type StateServiceComposition = {
  readonly buildId: string;
  readonly primaryRoot: string;
  readonly workspaceId: string;
  readonly hostRoot: string;
  readonly socketPath: string;
  readonly lockPath: string;
  readonly snapshotPath: string;
  readonly ledgerPath: string;
  readonly migrationPath: string;
  readonly telemetryPath: string;
  readonly auditPath: string;
  readonly edge: StateServiceEdgePort;
  readonly transport: StateServiceTransportPort;
  readonly store: StateStorePort;
  readonly unit: string;
  readonly newToken: () => string;
  /**
   * The invoking binary's public name (GH-518 API-5), used to render the exact
   * command that fixes a not-running or not-migrated state. Absent renders the
   * verb alone, so an embedder that composes no brand keeps a truthful line.
   */
  readonly binaryName?: string;
  /**
   * The injected idempotent outbox consumer (GH-490 API-4). Present means the
   * drain starts with the service: the group store at start and a change shard
   * when that shard first loads. Absent composes no drain.
   */
  readonly outboxConsumer?: OutboxConsumerPort;
  /**
   * The per-shard consumer factory (GH-490 API-4): the drain builds one
   * consumer per loaded shard over that shard's append surface, so an applied
   * effect writes the delivered row into the same shard the drain serves.
   */
  readonly outboxConsumerFactory?: (ports: OutboxApplyPorts) => OutboxConsumerPort;
};

/** The per-root artifact paths a host-scoped service serves (GH-417 AC-08). */
type RootPaths = {
  readonly root: string;
  readonly snapshotPath: string;
  readonly ledgerPath: string;
  readonly migrationPath: string;
  readonly telemetryPath: string;
  readonly auditPath: string;
};

/** The primary root keeps its composed paths; every other canonical root derives them. */
const rootPathsOf = (composition: StateServiceComposition, root: string): RootPaths => {
  if (root === composition.primaryRoot) {
    return {
      root,
      snapshotPath: composition.snapshotPath,
      ledgerPath: composition.ledgerPath,
      migrationPath: composition.migrationPath,
      telemetryPath: composition.telemetryPath,
      auditPath: composition.auditPath,
    };
  }
  const workspace = encodeURIComponent(composition.workspaceId);
  return {
    root,
    snapshotPath: `${root}/snapshot.${workspace}.json`,
    ledgerPath: `${root}/ledger.${workspace}.jsonl`,
    migrationPath: `${root}/migration.${workspace}.json`,
    telemetryPath: `${root}/service-telemetry.${workspace}.jsonl`,
    auditPath: `${root}/service-audit.${workspace}.jsonl`,
  };
};

type Failure = {
  readonly error: { readonly kind: string; readonly code: string; readonly summary?: string };
};

const failure = (code: string, summary: string): Failure => ({
  error: { kind: "state", code, summary },
});

const concat = (left: Uint8Array, right: Uint8Array): Uint8Array => {
  const merged = new Uint8Array(left.length + right.length);
  merged.set(left, 0);
  merged.set(right, left.length);
  return merged;
};

const asJson = (value: unknown): StateJsonValue => value as StateJsonValue;

const adminFailure = (code: string): StateServiceResult<StateJsonValue> => ({
  ok: false,
  error: { reason: "service-unavailable", detail: code },
});

/** The store and token source one admin operation needs. */
export type StateServiceAdminContext = {
  readonly store: StateStorePort;
  readonly newToken: () => string;
};

/** Map one framed admin operation onto the invoking store. */
const adminOperation = (
  store: StateStorePort,
  composition: StateServiceAdminContext,
  request: StateServiceOperationRequest,
): StateServiceResult<StateJsonValue> => {
  switch (request.operation) {
    case "verify": {
      const selector = request.shard.shard ?? "all";
      const verified = store.verifyShards?.(selector);
      if (verified !== undefined) {
        return verified.ok
          ? {
              ok: true,
              value: asJson({
                status: "verified",
                store: verified.value.storePath,
                records: verified.value.records,
                verifiedEmpty: verified.value.records === 0,
                entries: verified.value.entries,
                ...(verified.value.closed === undefined ? {} : { closed: verified.value.closed }),
              }),
            }
          : {
              ok: true,
              value: asJson({
                status: "torn",
                code: verified.error.code,
                position: verified.error.location.record ?? null,
                path: verified.error.location.path,
              }),
            };
      }
      const integrity = store.checkIntegrity();
      return integrity.ok
        ? {
            ok: true,
            value: asJson({
              status: "verified",
              store: integrity.value.evidence.storePath,
              records: integrity.value.evidence.recordCount,
              verifiedEmpty: integrity.value.evidence.verifiedEmpty,
              verification: integrity.value.evidence.verification,
            }),
          }
        : {
            ok: true,
            value: asJson({
              status: "torn",
              code: integrity.error.code,
              position: integrity.error.location.record ?? null,
              path: integrity.error.location.path,
            }),
          };
    }
    case "repairTornTail": {
      const repaired = store.repairTornTail();
      return repaired.ok
        ? { ok: true, value: asJson({ status: "repaired", ...repaired.value.report }) }
        : adminFailure(repaired.error.code);
    }
    case "salvage": {
      const fence = store.acquireFence(composition.newToken());
      if (!fence.ok) return adminFailure(fence.error.code);
      try {
        const salvaged = store.salvage(fence.value.handle);
        if (!salvaged.ok) return adminFailure(salvaged.error.code);
        return { ok: true, value: asJson(salvaged.value) };
      } finally {
        store.releaseFence(fence.value.handle);
      }
    }
    case "salvagePreview": {
      // The read-only composed classification (GH-518 API-1, DEC-02): the same
      // base-aware verdict the apply reads, served without a fence and without a
      // write, so a live resident service never refuses the dry run.
      const preview = store.salvagePreview;
      if (preview === undefined) return adminFailure("state.store.unknown");
      const planned = preview();
      if (!planned.ok) {
        return {
          ok: true,
          value: asJson({
            status: "torn",
            code: planned.error.code,
            position: planned.error.location.record ?? null,
            path: planned.error.location.path,
          }),
        };
      }
      const plan = planned.value;
      return {
        ok: true,
        value: asJson(
          plan.status === "no-op"
            ? { status: "no-op", records: plan.records }
            : {
                status: "salvageable",
                position: plan.position,
                keptRecords: plan.keptRecords,
                truncationOffset: plan.truncationOffset,
                removedBytes: plan.removedBytes,
                removedRecords: plan.removedRecords,
                quarantinedBytes: plan.quarantinedBytes,
              },
        ),
      };
    }
    case "recoverFence": {
      const recovered = store.recoverFence(request.fence.token ?? composition.newToken());
      return recovered.ok
        ? { ok: true, value: asJson(recovered.value) }
        : adminFailure(recovered.error.code);
    }
    case "readStoreArtifact": {
      const artifact = store.readStoreArtifact({ name: request.artifact.name });
      return artifact.ok
        ? { ok: true, value: asJson(artifact.value) }
        : adminFailure(artifact.error.code);
    }
    case "ensureStoreArtifact": {
      // The wire request carries no create callback; PH-02 serves the read form
      // and a later phase composes the get-or-create. A declared, non-writing
      // outcome is returned rather than a silent local write.
      const artifact = store.readStoreArtifact({ name: request.artifact.name });
      return artifact.ok
        ? { ok: true, value: asJson(artifact.value) }
        : adminFailure(artifact.error.code);
    }
    case "replaceDocument": {
      const fence = store.acquireFence(composition.newToken());
      if (!fence.ok) return adminFailure(fence.error.code);
      try {
        const replaced = store.replaceDocument(fence.value.handle, {
          name: request.document.name,
          content: request.document.content,
        });
        return replaced.ok
          ? { ok: true, value: asJson(replaced.value) }
          : adminFailure(replaced.error.code);
      } finally {
        store.releaseFence(fence.value.handle);
      }
    }
    case "fence": {
      const status = store.fenceStatus();
      return { ok: true, value: asJson(status) };
    }
    default:
      return adminFailure("state.store.unknown");
  }
};

/**
 * The production admin composition both the resident server and a behaviour
 * suite drive (GH-518 RFIND-16), so a test exercises the salvagePreview branch
 * instead of duplicating it.
 */
export const stateServiceAdminOperation = (
  context: StateServiceAdminContext,
  request: StateServiceOperationRequest,
): StateServiceResult<StateJsonValue> => adminOperation(context.store, context, request);

const encodeFrame = (frame: StateServiceFrame): Uint8Array | undefined => {
  const encoded = encodeStateServiceFrame(frame);
  return encoded.ok ? encoded.value : undefined;
};

/** One root-addressed request the composition sends over its fresh connection. */
type ServiceQueryRequest = StateServiceOperationRequest & {
  readonly shard?: { readonly root: string; readonly shard?: string };
};

/** Send one hello + request on a fresh connection and await the matching reply. */
const queryService = async (
  composition: StateServiceComposition,
  request: ServiceQueryRequest,
  timeoutMs: number,
): Promise<StateServiceFrame | undefined> => {
  let connection: Awaited<ReturnType<StateServiceTransportPort["connect"]>>;
  try {
    connection = await composition.transport.connect();
  } catch {
    return undefined;
  }
  const requestId = 2;
  return new Promise<StateServiceFrame | undefined>((resolve) => {
    let buffer: Uint8Array = new Uint8Array(0);
    let settled = false;
    const finish = (frame?: StateServiceFrame): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      connection.close();
      resolve(frame);
    };
    const timer = setTimeout(() => finish(undefined), timeoutMs);
    connection.onBytes((chunk) => {
      buffer = concat(buffer, chunk);
      for (;;) {
        if (buffer.length < 4) return;
        const declared = new DataView(buffer.buffer, buffer.byteOffset, 4).getUint32(0, false);
        if (buffer.length < 4 + declared) return;
        const frameBytes = buffer.slice(0, 4 + declared);
        buffer = buffer.slice(4 + declared);
        const decoded = decodeStateServiceFrame(frameBytes);
        if (!decoded.ok) continue;
        const frame = decoded.value;
        if (
          (frame.frame === "response" || frame.frame === "refusal") &&
          frame.requestId === requestId
        ) {
          finish(frame);
          return;
        }
      }
    });
    connection.onClose(() => finish(undefined));
    const hello = encodeFrame({
      frame: "hello",
      requestId: 1,
      minVersion: "state.protocol.v1",
      maxVersion: "state.protocol.v1",
      client: {
        pid: composition.edge.processId(),
        processStartMs: composition.edge.processStartMs(),
        buildId: composition.buildId,
      },
    });
    const frame = encodeFrame({
      frame: "request",
      requestId,
      ...request,
    } as StateServiceRequestFrame);
    const send = connection.write;
    if (hello !== undefined) send(hello);
    if (frame !== undefined) send(frame);
  });
};

/** One verify-once migration outcome over the composition's ledger (DEC-07). */
type MigrationOutcome =
  | { readonly ok: true; readonly data: StateServiceMigrateData }
  | { readonly ok: false; readonly code: string; readonly summary: string };

/**
 * The state runtime edge over the composed service edge (GH-518 API-4): the
 * injected edge answers every read and size; the directory listing and the
 * digest come from the runtime the composition runs on.
 */
const composedStateEdge = (composition: StateServiceComposition): StateRuntimeEdge => {
  const base = createNodeStateEdge();
  return {
    ...base,
    exists: (path) => composition.edge.exists(path),
    readText: (path) => composition.edge.readText(path) ?? "",
    byteSize: (path) => composition.edge.byteSize(path),
  };
};

/**
 * The store directory the composition's ledger lives in: the group store for
 * the group ledger, one change shard for a shard ledger (GH-487 layout).
 */
const storeDirectoryOf = (ledgerPath: string): string =>
  ledgerPath.slice(0, ledgerPath.lastIndexOf("/"));

type ComposedShardInspection =
  | {
      readonly ok: true;
      readonly engine: StateServiceEngine;
      readonly sourceDigest: string;
      readonly byteCount: number;
      readonly recordCount: number;
      readonly sourceText: string;
      readonly snapshot: ReturnType<typeof parseStateServiceSnapshot>;
      readonly alreadyFresh: boolean;
    }
  | { readonly ok: false; readonly code: string; readonly summary: string };

/**
 * Verify the shard through the one bounded stable observation every production
 * verify path uses (`verifyStoreDirectoryStable`, GH-518 DEC-01/RFIND-11), build
 * the in-memory shard over the composed records, and compare the snapshot with
 * the current composed head (GH-518 API-4, DEC-05; DEC-07). The sealed archive
 * and the active ledger both feed the verdict, so a compacted ledger verifies at
 * its derived base and a genuine gap is refused at its true record position.
 * The ledger is never truncated or rewritten, so an interrupted run resumes on
 * the next call.
 */
const inspectComposedShard = (
  composition: StateServiceComposition,
  paths: RootPaths,
): ComposedShardInspection => {
  const edge = composition.edge;
  const storeDirectory = storeDirectoryOf(paths.ledgerPath);
  const stateEdge = composedStateEdge(composition);
  const composed = verifyStoreDirectoryStable(
    {
      edge: stateEdge,
      storeDirectory,
      workspaceId: composition.workspaceId,
      shard: "group",
    },
    {
      liveFence: () => {
        const status = composition.store.fenceStatus();
        return status.held && !status.stale;
      },
      sleep: (milliseconds) => stateEdge.sleep(milliseconds),
    },
  );
  if (!composed.ok) {
    return {
      ok: false,
      code: composed.failure.code,
      summary: `${composed.failure.detail} at record ${composed.failure.record}`,
    };
  }
  // The composed source the migration's digest and byte count describe: every
  // sealed segment in sequence order followed by the active ledger.
  const sealedText = listSealedSegments(stateEdge, storeDirectory)
    .map((segment) => edge.readText(segment.path) ?? "")
    .join("");
  const sourceText = `${sealedText}${composed.activeText}`;
  const verified = loadComposedStateServiceEngine({
    records: composed.records,
    activeText: composed.activeText,
    activeOffset: composed.activeOffset,
    sourceText,
    schemaVersion: STATE_SCHEMA_VERSION,
  });
  if (!verified.ok) {
    return {
      ok: false,
      code: verified.code,
      summary:
        verified.position === undefined
          ? verified.detail
          : `${verified.detail} at record ${verified.position}`,
    };
  }
  const snapshotText = edge.exists(paths.snapshotPath)
    ? edge.readText(paths.snapshotPath)
    : undefined;
  const snapshot = snapshotText === undefined ? undefined : parseStateServiceSnapshot(snapshotText);
  const engine = verified.engine;
  return {
    ok: true,
    engine,
    sourceDigest: verified.sourceDigest,
    byteCount: verified.byteCount,
    recordCount: verified.recordCount,
    sourceText,
    snapshot,
    // Freshness is the current composed head, never the marker alone: an append
    // after the migration makes the snapshot stale (GH-518 RFIND-13).
    alreadyFresh:
      snapshot !== undefined &&
      snapshot.seq === engine.currentSeq() &&
      snapshot.byteLength === engine.currentByteOffset() &&
      snapshot.lastChecksum === engine.currentChecksum(),
  };
};

const utf8Length = (text: string): number => new TextEncoder().encode(text).length;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const parseMigrationMarker = (text: string): StateServiceMigrationMarker | undefined => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(parsed)) return undefined;
  if (parsed.schema !== STATE_SERVICE_MIGRATION_SCHEMA) return undefined;
  const sourceDigest = parsed.sourceDigest;
  const byteCount = parsed.byteCount;
  const recordCount = parsed.recordCount;
  const perRootCounts = parsed.perRootCounts;
  const completedAt = parsed.completedAt;
  if (typeof sourceDigest !== "string" || sourceDigest.length === 0) return undefined;
  if (typeof byteCount !== "number" || !Number.isInteger(byteCount) || byteCount < 0) {
    return undefined;
  }
  if (typeof recordCount !== "number" || !Number.isInteger(recordCount) || recordCount < 0) {
    return undefined;
  }
  if (typeof completedAt !== "string" || completedAt.length === 0) return undefined;
  if (!isRecord(perRootCounts)) return undefined;
  const counts: Record<string, number> = {};
  for (const [key, value] of Object.entries(perRootCounts)) {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return undefined;
    counts[key] = value;
  }
  const backupPath = parsed.backupPath;
  const backupDigest = parsed.backupDigest;
  if (backupPath !== undefined && typeof backupPath !== "string") return undefined;
  if (backupDigest !== undefined && typeof backupDigest !== "string") return undefined;
  return {
    schema: STATE_SERVICE_MIGRATION_SCHEMA,
    sourceDigest,
    byteCount,
    recordCount,
    perRootCounts: counts,
    completedAt,
    ...(backupPath === undefined ? {} : { backupPath }),
    ...(backupDigest === undefined ? {} : { backupDigest }),
  };
};

const migrateShard = (
  composition: StateServiceComposition,
  dryRun: boolean,
  paths: RootPaths = rootPathsOf(composition, composition.primaryRoot),
): MigrationOutcome => {
  const edge = composition.edge;
  const activation = shardActivation(composition, paths);
  const inspected = inspectComposedShard(composition, paths);
  if (!inspected.ok) return inspected;
  const { engine, alreadyFresh } = inspected;
  let snapshotsWritten = 0;
  const writeSnapshot = (): void => {
    edge.writeSnapshotAtomically(paths.snapshotPath, encodeStateServiceSnapshot(engine.snapshot()));
    snapshotsWritten = 1;
  };
  if (activation === "migrated") {
    if (!dryRun && !alreadyFresh) writeSnapshot();
    return {
      ok: true,
      data: {
        root: paths.root,
        snapshot: paths.snapshotPath,
        seq: engine.currentSeq(),
        byteOffset: engine.currentByteOffset(),
        records: inspected.recordCount,
        snapshotsWritten,
        alreadyFresh,
        result: dryRun ? "dry-run" : "already-current",
      },
    };
  }

  const workspaceEncoded = encodeURIComponent(composition.workspaceId);
  const backupPath = `migration-backup.${workspaceEncoded}.${inspected.sourceDigest}.jsonl`;
  const backupAbs = `${paths.root}/${backupPath}`;
  if (edge.exists(backupAbs)) {
    const existingText = edge.readText(backupAbs);
    if (existingText === undefined || existingText !== inspected.sourceText) {
      return {
        ok: false,
        code: "state.schema.mismatch",
        summary:
          `the migration backup ${backupPath} (expected ${inspected.byteCount} bytes, ` +
          `digest ${inspected.sourceDigest}) differs from this store extent; ` +
          "move it aside, then run state service migrate",
      };
    }
  } else if (!dryRun) {
    const cleanupBackupAttempt = (): void => {
      try {
        for (const name of readdirSync(paths.root)) {
          if (name.startsWith(`${backupPath}.tmp-`)) {
            composition.edge.remove(`${paths.root}/${name}`);
          }
        }
      } catch {
        // Best-effort cleanup of a same-directory temporary partial.
      }
      if (composition.edge.exists(backupAbs)) composition.edge.remove(backupAbs);
    };
    try {
      edge.writeSnapshotAtomically(backupAbs, inspected.sourceText);
    } catch {
      cleanupBackupAttempt();
      return {
        ok: false,
        code: "state.write.failed",
        summary:
          `the migration backup ${backupPath} could not be written; ` +
          "run state service migrate once the cause is removed",
      };
    }
    const readbackText = edge.readText(backupAbs);
    const readback =
      readbackText === undefined
        ? undefined
        : loadVerifiedStateServiceEngine({
            text: readbackText,
            schemaVersion: STATE_SCHEMA_VERSION,
          });
    if (
      readbackText === undefined ||
      readbackText !== inspected.sourceText ||
      utf8Length(readbackText) !== inspected.byteCount ||
      readback === undefined ||
      !readback.ok ||
      readback.recordCount !== inspected.recordCount ||
      readback.byteCount !== inspected.byteCount ||
      readback.sourceDigest !== inspected.sourceDigest
    ) {
      cleanupBackupAttempt();
      return {
        ok: false,
        code: "state.write.failed",
        summary:
          `the migration backup ${backupPath} failed readback verification; ` +
          "run state service migrate once the cause is removed",
      };
    }
  }

  if (!dryRun) {
    if (!alreadyFresh) writeSnapshot();
    const marker: StateServiceMigrationMarker = {
      schema: STATE_SERVICE_MIGRATION_SCHEMA,
      sourceDigest: inspected.sourceDigest,
      byteCount: inspected.byteCount,
      recordCount: inspected.recordCount,
      perRootCounts: { [composition.workspaceId]: inspected.recordCount },
      completedAt: new Date(edge.now()).toISOString(),
      backupPath,
      backupDigest: inspected.sourceDigest,
    };
    edge.writeSnapshotAtomically(paths.migrationPath, `${JSON.stringify(marker)}\n`);
  }
  return {
    ok: true,
    data: {
      root: paths.root,
      snapshot: paths.snapshotPath,
      seq: engine.currentSeq(),
      byteOffset: engine.currentByteOffset(),
      records: inspected.recordCount,
      snapshotsWritten,
      alreadyFresh,
      result: dryRun ? "dry-run" : "migrated",
    },
  };
};

/** The composed source's byte size from sealed segment and ledger sizes alone. */
const composedSourceByteSize = (
  composition: StateServiceComposition,
  paths: RootPaths,
): number => {
  const stateEdge = composedStateEdge(composition);
  const storeDirectory = storeDirectoryOf(paths.ledgerPath);
  let total = 0;
  for (const segment of listSealedSegments(stateEdge, storeDirectory)) {
    total += composition.edge.byteSize(segment.path);
  }
  if (composition.edge.exists(paths.ledgerPath)) {
    total += composition.edge.byteSize(paths.ledgerPath);
  }
  return total;
};

/**
 * The bounded marker gate (TDR-0095 D-2.2/D-2.5): marker presence, schema,
 * required members, and byteCount not greater than the composed source's
 * byte-size sum from sealed segments and the active ledger. Reads no store
 * bytes, snapshot or backup.
 */
const markerGate = (
  composition: StateServiceComposition,
  paths: RootPaths,
):
  | { readonly status: "migrated"; readonly marker: StateServiceMigrationMarker }
  | { readonly status: "not-migrated" } => {
  const markerText = composition.edge.exists(paths.migrationPath)
    ? composition.edge.readText(paths.migrationPath)
    : undefined;
  if (markerText === undefined) return { status: "not-migrated" };
  const marker = parseMigrationMarker(markerText);
  if (marker === undefined) return { status: "not-migrated" };
  if (marker.byteCount > composedSourceByteSize(composition, paths)) {
    return { status: "not-migrated" };
  }
  return { status: "migrated", marker };
};

/** Whether the marker's recorded leading extent still describes the composed source. */
const extentMatches = (
  composition: StateServiceComposition,
  paths: RootPaths,
  marker: StateServiceMigrationMarker,
): boolean => {
  const stateEdge = composedStateEdge(composition);
  const storeDirectory = storeDirectoryOf(paths.ledgerPath);
  const chunks: Uint8Array[] = [];
  let remaining = marker.byteCount;
  for (const segment of listSealedSegments(stateEdge, storeDirectory)) {
    if (remaining <= 0) break;
    const bytes = composition.edge.readFrom(segment.path, 0);
    const take = Math.min(remaining, bytes.length);
    chunks.push(bytes.subarray(0, take));
    remaining -= take;
  }
  if (remaining > 0) {
    const activeBytes = composition.edge.exists(paths.ledgerPath)
      ? composition.edge.readFrom(paths.ledgerPath, 0)
      : new Uint8Array(0);
    const take = Math.min(remaining, activeBytes.length);
    chunks.push(activeBytes.subarray(0, take));
    remaining -= take;
  }
  if (remaining !== 0) return false;
  const single = chunks.length === 1 ? chunks[0] : undefined;
  let prefixBytes: Uint8Array;
  if (single !== undefined) {
    prefixBytes = single;
  } else {
    const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const joined = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      joined.set(chunk, offset);
      offset += chunk.length;
    }
    prefixBytes = joined;
  }
  let recordCount = 0;
  let lineStart = 0;
  for (;;) {
    const newline = prefixBytes.indexOf(10, lineStart);
    if (newline === -1) {
      if (prefixBytes.length > lineStart) recordCount += 1;
      break;
    }
    if (newline > lineStart) recordCount += 1;
    lineStart = newline + 1;
  }
  return (
    recordCount === marker.recordCount && stateServiceDigest(prefixBytes) === marker.sourceDigest
  );
};

/** Whether the marker's named backup still exists with its byte count and digest. */
const backupMatches = (
  composition: StateServiceComposition,
  paths: RootPaths,
  marker: StateServiceMigrationMarker,
): boolean => {
  if (marker.backupPath === undefined && marker.backupDigest === undefined) return true;
  if (marker.backupPath === undefined || marker.backupDigest === undefined) return false;
  const backupPath = marker.backupPath;
  if (
    backupPath.length === 0 ||
    backupPath.startsWith("/") ||
    backupPath.includes("/") ||
    backupPath.includes("\\") ||
    backupPath === "." ||
    backupPath === ".."
  ) {
    return false;
  }
  const backupAbs = `${paths.root}/${backupPath}`;
  if (!composition.edge.exists(backupAbs)) return false;
  const backupBytes = composition.edge.readFrom(backupAbs, 0);
  return (
    backupBytes.length === marker.byteCount &&
    stateServiceDigest(backupBytes) === marker.backupDigest
  );
};

/**
 * The one migration verdict (TDR-0095 D-2, GH-542 API-2): the bounded marker
 * gate, the leading-extent byte digest and record count, and the named
 * backup's byte count and digest. Snapshot presence and freshness are never
 * consulted; a per-record chain verification is not part of the verdict.
 */
const shardActivation = (
  composition: StateServiceComposition,
  paths: RootPaths = rootPathsOf(composition, composition.primaryRoot),
): "migrated" | "not-migrated" => {
  const gate = markerGate(composition, paths);
  if (gate.status === "not-migrated") return "not-migrated";
  if (!extentMatches(composition, paths, gate.marker)) return "not-migrated";
  if (!backupMatches(composition, paths, gate.marker)) return "not-migrated";
  return "migrated";
};

/** The exact command that fixes one missing condition, brand-derived. */
const nextCommandFor = (composition: StateServiceComposition, verb: string): string =>
  composition.binaryName === undefined
    ? `state service ${verb}`
    : `${composition.binaryName} state service ${verb}`;

/** The live process start instant observed through the process port, or the edge fallback. */
const processStartMsForLock = (edge: StateServiceEdgePort): number => {
  const observed = createNodeProcessPort().startTimeMs?.(edge.processId());
  return observed ?? edge.processStartMs();
};

/** Run the resident service until stop; returns the served shard sequences. */
const runForeground = async (
  composition: StateServiceComposition,
): Promise<
  | {
      readonly ok: true;
      readonly shards: readonly {
        readonly root: string;
        readonly seq: number;
        readonly shard?: string;
      }[];
    }
  | { readonly ok: false; readonly code: string; readonly summary: string }
> => {
  const edge = composition.edge;
  edge.ensurePrivateDirectory(composition.hostRoot);
  const hostRootTrimmed = composition.hostRoot.replace(/\/+$/u, '');
  const lockToken = composition.newToken();
  const record: StateServiceLockRecord = {
    token: lockToken,
    pid: edge.processId(),
    processStartMs: processStartMsForLock(edge),
    buildId: composition.buildId,
    acquiredAtMs: edge.now(),
    scope: daemonScopeDigest(composition.hostRoot),
  };
  const acquired = acquireStateServiceLock(edge, composition.lockPath, record);
  if (acquired.state === 'held') {
    return {
      ok: false,
      code: 'state.lock.busy',
      summary: `another state service holds the lock (pid ${acquired.holder.pid})`,
    };
  }

  const workspace = encodeURIComponent(composition.workspaceId);
  const shardDirectoryOf = (root: string, shard: string): string => `${root}/changes/${shard}`;
  const shardLedgerOf = (root: string, shard: string): string =>
    `${shardDirectoryOf(root, shard)}/ledger.${workspace}.jsonl`;
  const shardSnapshotOf = (root: string, shard: string): string =>
    `${shardDirectoryOf(root, shard)}/snapshot.${workspace}.json`;

  type RootState = {
    readonly paths: RootPaths;
    readonly engine: StateServiceEngine;
    readonly writer: ReturnType<typeof createStateServiceGroupCommitWriter>;
  };
  const rootStates = new Map<string, RootState>();
  const shardWriters = new Map<string, ReturnType<typeof createStateServiceGroupCommitWriter>>();
  const shardAdminStores = new Map<string, StateStorePort>();
  const rootAdminStores = new Map<string, StateStorePort>();
  const drainLoops = new Map<string, OutboxDrainLoop>();

  /** The bounded shard surface one drain reads and appends through. */
  const engineShardPort = (
    shardKey: string,
    shardEngine: StateServiceEngine,
    ledgerPath: string,
  ): OutboxShardPort => {
    const shardWriter = createStateServiceGroupCommitWriter(edge, shardEngine);
    return {
      records: () => {
        const read = shardEngine.readRecordsAt(
          shardEngine.currentSeq(),
          shardKey === 'group' ? 'outbox.' : `outbox.async:${shardKey}:`,
        );
        return read.ok
          ? read.value.records.map((record) => ({ kind: record.kind, payload: record.payload }))
          : [];
      },
      append: (intent) => {
        const appended = shardWriter.appendBatch(
          { path: ledgerPath, schemaVersion: STATE_SCHEMA_VERSION },
          [
            {
              kind: 'outbox.effect',
              recordKey: `outbox.async:${intent.ref}:${intent.effectId}`,
              payload: intent as never,
              ...(shardKey === 'group' ? {} : { workItemRef: shardKey }),
            },
          ],
        );
        return appended.ok;
      },
    };
  };

  /**
   * The consumer the shard's drain applies through: the injected one, or the
   * factory's consumer over this shard's own append surface. The append writes
   * the delivered row into the same ledger the drain serves; the read answers
   * the idempotency check under the effect's keys.
   */
  const consumerOf = (
    shardEngine: StateServiceEngine,
    ledgerPath: string,
  ): OutboxConsumerPort | undefined => {
    if (composition.outboxConsumer !== undefined) return composition.outboxConsumer;
    const factory = composition.outboxConsumerFactory;
    if (factory === undefined) return undefined;
    const writer = createStateServiceGroupCommitWriter(edge, shardEngine);
    return factory({
      append: (request) =>
        writer.appendBatch({ path: ledgerPath, schemaVersion: STATE_SCHEMA_VERSION }, [
          request as never,
        ]).ok,
      records: (keyPrefix) => {
        const read = shardEngine.readRecordsAt(shardEngine.currentSeq(), keyPrefix);
        return read.ok
          ? read.value.records.map((record) => ({
              key: record.key,
              kind: record.kind,
              payload: record.payload,
            }))
          : [];
      },
    });
  };

  /** Start one root shard's drain; a second load of the same root/shard is a no-op. */
  const drainShard = (
    root: string,
    shardKey: string,
    shardEngine: StateServiceEngine,
    path: string,
  ): void => {
    const consumer = consumerOf(shardEngine, path);
    const key = `${root}\u0000${shardKey}`;
    if (consumer === undefined || drainLoops.has(key)) return;
    drainLoops.set(
      key,
      startOutboxDrain({
        shard: engineShardPort(shardKey, shardEngine, path),
        shardKey,
        consumer,
        nowMs: edge.now,
        newFenceToken: composition.newToken,
        wait: (milliseconds) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)),
      }),
    );
  };

  type RootPreparation =
    | { readonly ok: true; readonly state: RootState }
    | { readonly ok: false; readonly code: string; readonly summary: string };

  /**
   * Prepare one root's group store once: run the first-start marker gate and
   * migration, load the fresh snapshot plus the ledger suffix, then start its
   * one group drain. Every canonical root gets its own paths, engine, writer and
   * snapshot; no root's request ever targets another root's ledger.
   */
  const prepareRoot = (root: string): RootPreparation => {
    const existing = rootStates.get(root);
    if (existing !== undefined) return { ok: true, state: existing };
    const paths = rootPathsOf(composition, root);
    const gate = markerGate(composition, paths);
    if (gate.status === 'not-migrated') {
      const migrated = migrateShard(composition, false, paths);
      if (!migrated.ok) return { ok: false, code: migrated.code, summary: migrated.summary };
    }
    // Start loads the fresh snapshot plus only the ledger suffix; an absent or
    // stale snapshot does one full verified load and rewrites the snapshot, so a
    // restart stays bounded by the snapshot cadence (DEC-03).
    const snapshotText = edge.exists(paths.snapshotPath)
      ? edge.readText(paths.snapshotPath)
      : undefined;
    const snapshot =
      snapshotText === undefined ? undefined : parseStateServiceSnapshot(snapshotText);
    const ledgerSize = edge.exists(paths.ledgerPath) ? edge.byteSize(paths.ledgerPath) : 0;
    const loadPort: StateServiceEdgePort =
      snapshot === undefined || snapshot.byteLength === ledgerSize
        ? edge
        : {
            ...edge,
            exists: (path) => (path === paths.snapshotPath ? false : edge.exists(path)),
            readText: (path) => (path === paths.snapshotPath ? undefined : edge.readText(path)),
          };
    const loaded = loadStateServiceShard({
      port: loadPort,
      snapshotPath: paths.snapshotPath,
      ledgerPath: paths.ledgerPath,
      schemaVersion: STATE_SCHEMA_VERSION,
      createEngine: (options) => createStateServiceEngine(options),
    });
    if (!loaded.ok) return { ok: false, code: loaded.code, summary: loaded.detail };
    if (
      gate.status === 'migrated' &&
      loaded.value.usedSnapshot === false &&
      !extentMatches(composition, paths, gate.marker)
    ) {
      const migrated = migrateShard(composition, false, paths);
      if (!migrated.ok) return { ok: false, code: migrated.code, summary: migrated.summary };
    }
    const engine = loaded.value.engine;
    const state: RootState = {
      paths,
      engine,
      writer: createStateServiceGroupCommitWriter(edge, engine),
    };
    rootStates.set(root, state);
    // The group store's drain starts when its root first loads; a change
    // shard's drain starts at the load that first serves it (GH-490 AC-02). No
    // timer and no background process exist: each drain is one bounded pass.
    drainShard(root, 'group', engine, paths.ledgerPath);
    return { ok: true, state };
  };

  const persistSnapshotFor = (root: string): void => {
    const state = rootStates.get(root);
    if (state === undefined) return;
    edge.writeSnapshotAtomically(
      state.paths.snapshotPath,
      encodeStateServiceSnapshot(state.engine.snapshot()),
    );
  };

  const servedShardKeys = (root: string): readonly string[] => {
    const directory = `${root}/changes`;
    if (!existsSync(directory)) return ['group'];
    const refs = readdirSync(directory)
      .filter((name) => isCanonicalChangeRef(name))
      .sort();
    return ['group', ...refs];
  };

  const projectsDirectory = `${hostRootTrimmed}/${PROJECTS_CONTAINER_SEGMENT}`;
  const projectsPrefix = `${projectsDirectory}/`;
  const unboundRoot = `${hostRootTrimmed}/${PROJECT_UNBOUND_SEGMENT}`;

  /** Every canonical project root under the host root (GH-417 AC-08). */
  const canonicalRootsUnderHost = (): readonly string[] => {
    const roots = new Set<string>([composition.primaryRoot]);
    try {
      for (const entry of readdirSync(projectsDirectory, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        if (!PROJECT_KEY_PATTERN.test(entry.name)) continue;
        roots.add(`${projectsPrefix}${entry.name}`);
      }
    } catch {
      // The projects container is absent before the first project writes.
    }
    try {
      if (existsSync(unboundRoot)) roots.add(unboundRoot);
    } catch {
      // An unreadable unbound root is judged by the primary root only.
    }
    return [...roots].sort();
  };

  const canAdmitRoot = (root: string): boolean => {
    if (root === composition.primaryRoot) return true;
    if (root === unboundRoot) return true;
    if (!root.startsWith(projectsPrefix)) return false;
    const key = root.slice(projectsPrefix.length);
    if (key.length === 0 || key.includes('/') || key.includes('\\')) return false;
    return PROJECT_KEY_PATTERN.test(key);
  };

  const loadShardEngine = (root: string, shard: string): StateServiceResult<StateServiceEngine> => {
    const directory = shardDirectoryOf(root, shard);
    const archive = `${directory}/archive`;
    const segments = existsSync(archive)
      ? readdirSync(archive)
          .filter((name) => /^[0-9]+-[0-9]+\.jsonl$/u.test(name))
          .sort((left, right) => Number(left.split('-')[0]) - Number(right.split('-')[0]))
      : [];
    const sealed = segments.map((name) => edge.readText(`${archive}/${name}`) ?? '').join('');
    const ledger = shardLedgerOf(root, shard);
    const active = edge.exists(ledger) ? (edge.readText(ledger) ?? '') : '';
    const text = `${sealed}${active}`;
    if (text.length === 0) {
      const empty = createStateServiceEngine({});
      drainShard(root, shard, empty, ledger);
      return { ok: true, value: empty };
    }
    const loadedShard = loadVerifiedStateServiceEngine({ text });
    if (!loadedShard.ok) {
      return {
        ok: false,
        error: { reason: 'service-unavailable', detail: loadedShard.detail },
      };
    }
    const records = loadedShard.engine.snapshot().records;
    const activeBytes = new TextEncoder().encode(active).length;
    const shardEngine = createStateServiceEngine({
      records,
      byteOffset: activeBytes,
      lastChecksum: records.at(-1)?.checksum ?? '',
    });
    drainShard(root, shard, shardEngine, ledger);
    return { ok: true, value: shardEngine };
  };

  const rootAdminStore = (root: string): StateStorePort => {
    if (root === composition.primaryRoot) return composition.store;
    const cached = rootAdminStores.get(root);
    if (cached !== undefined) return cached;
    const store = createSingleStateStore(
      {
        level: 'local',
        workspaceId: composition.workspaceId,
        fenceNamespace: 'cli',
        schemaVersion: STATE_SCHEMA_VERSION,
        stateDirectory: root,
      },
      { driver: 'jsonl', edge: createNodeStateEdge() },
    );
    rootAdminStores.set(root, store);
    return store;
  };

  const primaryPrepared = prepareRoot(composition.primaryRoot);
  if (!primaryPrepared.ok) {
    releaseStateServiceLock(edge, composition.lockPath, record.token);
    return { ok: false, code: primaryPrepared.code, summary: primaryPrepared.summary };
  }

  const server = createStateServiceServer({
    buildId: composition.buildId,
    primaryRoot: composition.primaryRoot,
    servedRoots: [composition.primaryRoot],
    listRoots: canonicalRootsUnderHost,
    admitRoot: canAdmitRoot,
    servedShards: servedShardKeys,
    now: edge.now,
    foldOutboxLag,
    load: (root) => {
      const prepared = prepareRoot(root);
      return prepared.ok
        ? { ok: true, value: prepared.state.engine }
        : {
            ok: false,
            error: {
              reason: 'service-unavailable',
              detail: `${prepared.code}: ${prepared.summary}`,
            },
          };
    },
    loadShard: loadShardEngine,
    commit: (root, engine, requests: readonly StateAppendRequest[]) => {
      const state = rootStates.get(root);
      const writer = state?.writer ?? createStateServiceGroupCommitWriter(edge, engine);
      const committed = writer.appendBatch(
        { path: rootPathsOf(composition, root).ledgerPath, schemaVersion: STATE_SCHEMA_VERSION },
        requests,
      );
      if (!committed.ok) {
        return {
          ok: false,
          error: { reason: 'service-unavailable', detail: committed.detail },
        };
      }
      return {
        ok: true,
        value: {
          outcomes: committed.value.outcomes,
          records: committed.value.records.length,
          fsyncLatencyMs: committed.value.fsyncLatencyMs,
        },
      };
    },
    commitShard: (
      root,
      shard,
      shardEngine,
      requests: readonly StateAppendRequest[],
    ) => {
      const key = `${root}\u0000${shard}`;
      const cached = shardWriters.get(key);
      const shardWriter = cached ?? createStateServiceGroupCommitWriter(edge, shardEngine);
      if (cached === undefined) shardWriters.set(key, shardWriter);
      const committed = shardWriter.appendBatch(
        { path: shardLedgerOf(root, shard), schemaVersion: STATE_SCHEMA_VERSION },
        requests,
      );
      if (!committed.ok) {
        return { ok: false, error: { reason: 'service-unavailable', detail: committed.detail } };
      }
      return {
        ok: true,
        value: {
          outcomes: committed.value.outcomes,
          records: committed.value.records.length,
          fsyncLatencyMs: committed.value.fsyncLatencyMs,
        },
      };
    },
    admin: (root, request) =>
      stateServiceAdminOperation(
        { store: rootAdminStore(root), newToken: composition.newToken },
        request,
      ),
    adminShard: (root, shard, request) => {
      const baseStore = rootAdminStore(root);
      const context = { store: baseStore, newToken: composition.newToken };
      if (request.operation === 'verify' || request.operation === 'checkIntegrity') {
        return adminOperation(baseStore, context, request);
      }
      if (shard === 'group') return adminOperation(baseStore, context, request);
      const allowed = new Set([
        'salvage',
        'repairTornTail',
        'checkIntegrity',
        'verify',
        'readStoreArtifact',
        'ensureStoreArtifact',
      ]);
      if (!allowed.has(request.operation)) {
        return {
          ok: false,
          error: {
            reason: 'service-unavailable',
            detail: `the admin operation ${request.operation} is group-scoped`,
          },
        };
      }
      const key = `${root}\u0000${shard}`;
      const cached = shardAdminStores.get(key);
      const shardStore =
        cached ??
        createSingleStateStore(
          {
            level: 'local',
            workspaceId: composition.workspaceId,
            fenceNamespace: 'cli',
            schemaVersion: STATE_SCHEMA_VERSION,
            stateDirectory: shardDirectoryOf(root, shard),
          },
          { driver: 'jsonl', edge: createNodeStateEdge() },
        );
      if (cached === undefined) shardAdminStores.set(key, shardStore);
      return adminOperation(shardStore, context, request);
    },
    status: (root, shardEngine): StateServiceStatusSnapshot => ({
      root,
      seq: shardEngine.currentSeq(),
      byteOffset: shardEngine.currentByteOffset(),
      lastChecksum: shardEngine.currentChecksum(),
      records: shardEngine.recordCount(),
    }),
    snapshot: (root, engine) =>
      edge.writeSnapshotAtomically(
        rootPathsOf(composition, root).snapshotPath,
        encodeStateServiceSnapshot(engine.snapshot()),
      ),
    snapshotShard: (root, shard, shardEngine) =>
      edge.writeSnapshotAtomically(
        shardSnapshotOf(root, shard),
        encodeStateServiceSnapshot(shardEngine.snapshot()),
      ),
    statusShard: (root, _shard, shardEngine): StateServiceStatusSnapshot => ({
      root,
      seq: shardEngine.currentSeq(),
      byteOffset: shardEngine.currentByteOffset(),
      lastChecksum: shardEngine.currentChecksum(),
      records: shardEngine.recordCount(),
    }),
    recordTelemetry: (snapshot: StateServiceTelemetrySnapshot) => {
      edge.appendLine(
        composition.telemetryPath,
        JSON.stringify({ recordedAt: edge.now(), ...snapshot }),
      );
    },
    audit: (entry) => edge.appendLine(composition.auditPath, JSON.stringify(entry)),
  });

  await composition.transport.listen((connection) => {
    const session = server.openConnection(connection);
    const send = connection.write;
    connection.onBytes((bytes) => {
      for (const encoded of session.receive(bytes)) send(encoded);
    });
    connection.onClose(() => session.close());
  });

  try {
    await edge.waitForStopSignal();
  } finally {
    for (const loop of drainLoops.values()) loop.stop();
    await Promise.all([...drainLoops.values()].map((loop) => loop.whenIdle()));
    await composition.transport.close();
    for (const root of rootStates.keys()) persistSnapshotFor(root);
    releaseStateServiceLock(edge, composition.lockPath, record.token);
  }
  return { ok: true, shards: server.shards() };
};

/** Whether the socket probe reaches a live service serving this invoking root. */
const probeReachable = async (composition: StateServiceComposition): Promise<boolean> => {
  const frame = await queryService(
    composition,
    { operation: "status", shard: { root: composition.primaryRoot, shard: "group" } },
    1_000,
  );
  return (
    frame !== undefined &&
    frame.frame === "response" &&
    (frame.body as { readonly root?: unknown }).root === composition.primaryRoot
  );
};

/** Compose the `state service` runtime over the injected composition. */
export const createStateServiceRuntime = (
  composition: StateServiceComposition,
): StateServiceCommandRuntime => {
  const availability = () => stateServiceAvailability(composition.edge, composition.lockPath);
  const ownScope = daemonScopeDigest(composition.hostRoot);
  const rootSelector = { root: composition.primaryRoot, shard: "group" } as const;
  const ownAvailability = () => {
    const current = availability();
    if (!current.live || current.record === undefined) return { live: false as const };
    if (current.identified !== true) return { live: false as const };
    if (current.record.scope !== ownScope) return { live: false as const };
    return { live: true as const, record: current.record };
  };

  return {
    start: async ({ foreground }) => {
      void foreground; // The resident service always runs foreground here.
      const started = await runForeground(composition);
      if (!started.ok) return failure(started.code, started.summary);
      return {
        data: {
          running: true,
          pid: composition.edge.processId(),
          root: composition.primaryRoot,
          socket: composition.socketPath,
          shards: started.shards,
        },
      };
    },

    stop: async () => {
      const current = availability();
      if (!current.live || current.record === undefined) return { data: { result: "noop" } };
      if (current.record.pid === composition.edge.processId()) {
        return { data: { result: "noop", pid: current.record.pid } };
      }
      if (current.identified !== true) {
        const result: StateServiceStopData & { readonly detail: string } = {
          result: "noop",
          pid: current.record.pid,
          detail:
            `the state service lock holder pid ${current.record.pid} cannot be verified; ` +
            "confirm the holder with the host's process tools, stop it by its pid, or remove " +
            `${composition.lockPath} once it is gone`,
        };
        return { data: result };
      }
      const signalled = composition.edge.signalProcess(current.record.pid, "SIGTERM");
      return signalled
        ? { data: { result: "stopped", pid: current.record.pid } }
        : failure("state.lock.busy", "the lock holder could not be signalled");
    },

    status: async (): Promise<{ data: StateServiceStatusData } | Failure> => {
      const current = ownAvailability();
      const reachable = current.live ? await probeReachable(composition) : false;
      const statusFrame = reachable
        ? await queryService(composition, { operation: "status", shard: rootSelector }, 1_000)
        : undefined;
      const shards: {
        readonly root: string;
        readonly seq: number;
        readonly shard?: string;
      }[] =
        statusFrame !== undefined && statusFrame.frame === "response"
          ? [
              {
                root: String(
                  (statusFrame.body as { root?: unknown }).root ?? composition.primaryRoot,
                ),
                seq: Number((statusFrame.body as { seq?: unknown }).seq ?? 0),
              },
            ]
          : current.live
            ? [{ root: composition.primaryRoot, seq: 0 }]
            : [];
      // GH-518 DEC-04: one service line and one shard line name every missing
      // condition beside the exact command that fixes it.
      const activation = shardActivation(composition);
      return {
        data: {
          running: current.live,
          root: composition.primaryRoot,
          socket: composition.socketPath,
          shards,
          ...(current.record === undefined ? {} : { pid: current.record.pid }),
          ...(current.record === undefined ? {} : { lockToken: current.record.token }),
          service: current.live
            ? { state: "running" }
            : { state: "not-running", next: nextCommandFor(composition, "start") },
          shard:
            activation === "migrated"
              ? { state: "migrated" }
              : { state: "not-migrated", next: nextCommandFor(composition, "migrate") },
        },
      };
    },

    stats: async (): Promise<{ data: StateServiceStatsData } | Failure> => {
      const current = availability();
      if (current.live) {
        const frame = await queryService(
          composition,
          { operation: "stats", shard: { root: composition.primaryRoot } },
          1_000,
        );
        if (frame !== undefined && frame.frame === "response") {
          const body = frame.body as Partial<StateServiceTelemetrySnapshot>;
          return {
            data: {
              queueDepth: Number(body.queueDepth ?? 0),
              fsyncLatencyMs: Number(body.fsyncLatencyMs ?? 0),
              appendRatePerSec: Number(body.appendRatePerSec ?? 0),
              clientWaitMs: Number(body.clientWaitMs ?? 0),
              snapshotCadenceFrames: Number(body.snapshotCadenceFrames ?? 0),
              source: "live",
            },
          };
        }
      }
      const text = composition.edge.readText(composition.telemetryPath);
      const lastLine = text
        ?.split("\n")
        .filter((line) => line.length > 0)
        .at(-1);
      if (lastLine !== undefined) {
        try {
          const parsed = JSON.parse(lastLine) as Partial<StateServiceTelemetrySnapshot>;
          return {
            data: {
              queueDepth: Number(parsed.queueDepth ?? 0),
              fsyncLatencyMs: Number(parsed.fsyncLatencyMs ?? 0),
              appendRatePerSec: Number(parsed.appendRatePerSec ?? 0),
              clientWaitMs: Number(parsed.clientWaitMs ?? 0),
              snapshotCadenceFrames: Number(parsed.snapshotCadenceFrames ?? 0),
              source: "artifact",
            },
          };
        } catch {
          // Fall through to the unavailable shape.
        }
      }
      return {
        data: {
          queueDepth: 0,
          fsyncLatencyMs: 0,
          appendRatePerSec: 0,
          clientWaitMs: 0,
          snapshotCadenceFrames: 0,
          source: "unavailable",
        },
      };
    },

    migrate: async ({ dryRun }): Promise<{ data: StateServiceMigrateData } | Failure> => {
      const migrated = migrateShard(composition, dryRun);
      return migrated.ok ? { data: migrated.data } : failure(migrated.code, migrated.summary);
    },

    /**
     * The idempotent activation (GH-518 API-5, DEC-04): one composed migration
     * plus the status verdict, with the next command for each missing condition.
     * It never starts the resident service, whose start stays an explicit
     * foreground act.
     */
    ensure: async ({ dryRun }): Promise<{ data: StateServiceEnsureData } | Failure> => {
      const migrated = migrateShard(composition, dryRun);
      if (!migrated.ok) return failure(migrated.code, migrated.summary);
      const running = ownAvailability().live;
      const activation = shardActivation(composition);
      return {
        data: {
          ...migrated.data,
          service: running
            ? { state: "running" }
            : { state: "not-running", next: nextCommandFor(composition, "start") },
          shard:
            activation === "migrated"
              ? { state: "migrated" }
              : { state: "not-migrated", next: nextCommandFor(composition, "migrate") },
          started: false,
        },
      };
    },
  };
};
