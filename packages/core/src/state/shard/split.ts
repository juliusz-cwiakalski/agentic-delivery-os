/**
 * The one-time verified, idempotent, resumable split (GH-487 API-07,
 * TDR-0092 D-6).
 *
 * The source ledger is verified once before any write; the pre-split bytes are
 * archived before any replace; every record is routed by kind (every document
 * by its family, every change-scoped record by the ref it names); each change
 * shard is written create-once and verified; the group ledger is replaced
 * atomically; a zero-divergence dual run gates cutover; and the
 * `delivery.state.split.v1` marker is written last. A re-run reports
 * `already-split` and writes nothing; an interrupted run resumes at shard
 * granularity without duplicating a record; a rollback restores a verified
 * source inside the window.
 */
import {
  STATE_SCHEMA_VERSION,
  STATE_SPLIT_MARKER_FILE,
  STATE_SPLIT_MARKER_FORMAT,
  type StateJsonValue,
  type StateRecord,
  type StateShardDualRunReport,
  type StateShardSplitMarker,
} from "#contracts";
import type { StateRuntimeEdge } from "../edge.js";
import { buildRecord, serializeRecord, verifyLedger } from "../ledger.js";
import { documentNameOfRecordKey, resolveDocumentFamily } from "./documents.js";
import { dualRunReport } from "./dual-run.js";
import { changeRefOfRecordLike, isGroupShardKind, isChangeShardKind } from "./routing.js";
import {
  activeLedgerPath,
  archiveDirectory,
  changesDirectory,
  documentsDirectory,
  shardDirectory,
} from "./layout.js";
import { segmentDigest } from "./retention.js";

export type SplitOutcome =
  | { readonly status: "already-split"; readonly marker: StateShardSplitMarker }
  | { readonly status: "torn"; readonly position: number }
  | { readonly status: "schema"; readonly position: number; readonly version: string }
  | { readonly status: "refused"; readonly code: string; readonly detail: string }
  | {
      readonly status: "split";
      readonly marker: StateShardSplitMarker;
      readonly archivePath: string;
      readonly shards: Readonly<Record<string, number>>;
      readonly groupRecords: number;
      readonly dualRun: StateShardDualRunReport;
    };

const markerPathOf = (root: string): string => `${root}/${STATE_SPLIT_MARKER_FILE}`;

const readMarker = (edge: StateRuntimeEdge, root: string): StateShardSplitMarker | undefined => {
  const path = markerPathOf(root);
  if (!edge.exists(path)) return undefined;
  try {
    const parsed = JSON.parse(edge.readText(path)) as StateShardSplitMarker;
    return parsed.schemaVersion === STATE_SPLIT_MARKER_FORMAT ? parsed : undefined;
  } catch {
    return undefined;
  }
};

const refFromPayload = (record: StateRecord): string | undefined =>
  changeRefOfRecordLike(record.key, record.payload);

type RoutedRecord =
  | { readonly ok: true; readonly target: "group" }
  | { readonly ok: true; readonly target: "change"; readonly ref: string }
  | { readonly ok: false; readonly detail: string };

const routeSourceRecord = (record: StateRecord): RoutedRecord => {
  if (record.kind === "document") {
    const name = documentNameOfRecordKey(record.key);
    if (name === undefined)
      return { ok: false, detail: `document key ${record.key} carries no name` };
    const family = resolveDocumentFamily(name);
    if (!family.ok) return { ok: false, detail: family.detail };
    return family.family.family === "group"
      ? { ok: true, target: "group" }
      : { ok: true, target: "change", ref: family.family.changeRef };
  }
  if (isGroupShardKind(record.kind) || record.kind === "state.salvage") {
    return { ok: true, target: "group" };
  }
  if (isChangeShardKind(record.kind)) {
    const ref = refFromPayload(record);
    if (ref === undefined) {
      return { ok: false, detail: `${record.kind} ${record.key} names no canonical change ref` };
    }
    return { ok: true, target: "change", ref };
  }
  return { ok: false, detail: `record kind "${record.kind}" is not a delivered kind` };
};

const renumber = (records: readonly StateRecord[]): readonly StateRecord[] =>
  records.map((record, index) =>
    buildRecord(record.kind, record.key, index + 1, record.payload, record.schemaVersion),
  );

type ExistingShard = "absent" | "kept" | "differs";

const writeShardLedger = (
  edge: StateRuntimeEdge,
  storeDirectory: string,
  workspaceId: string,
  records: readonly StateRecord[],
): ExistingShard => {
  const ledgerPath = activeLedgerPath(storeDirectory, workspaceId);
  const text = records.map(serializeRecord).join("");
  if (edge.exists(ledgerPath)) {
    const current = edge.readText(ledgerPath);
    if (current === text) return "kept";
    const verified = verifyLedger(current, records[0]?.schemaVersion ?? STATE_SCHEMA_VERSION, 1);
    if (verified.status === "verified") {
      const identities = (items: readonly StateRecord[]): string[] =>
        items
          .map((item) =>
            [item.kind, item.key, JSON.stringify(item.payload), item.checksum].join("\u0000"),
          )
          .sort();
      if (JSON.stringify(identities(verified.records)) === JSON.stringify(identities(records))) {
        return "kept";
      }
    }
    return "differs";
  }
  if (!edge.exists(storeDirectory)) edge.ensureDirectory(storeDirectory);
  const header = `${storeDirectory}/header.${encodeURIComponent(workspaceId)}.json`;
  if (!edge.exists(header)) {
    edge.writeFile(header, `${JSON.stringify({ schemaVersion: STATE_SCHEMA_VERSION })}\n`);
  }
  edge.writeFile(ledgerPath, text);
  edge.applyPermissions(ledgerPath, "file");
  return "absent";
};

const writeDocuments = (
  edge: StateRuntimeEdge,
  directory: string,
  documents: readonly { readonly name: string; readonly payload: StateJsonValue }[],
): void => {
  if (documents.length === 0) return;
  if (!edge.exists(directory)) edge.ensureDirectory(directory);
  for (const document of documents) {
    const path = `${directory}/${document.name}`;
    const content = `${JSON.stringify(document.payload)}\n`;
    if (edge.exists(path)) {
      try {
        if (edge.readText(path) === content) continue;
      } catch {
        // fall through to replace
      }
    }
    edge.writeFile(path, content);
    edge.applyPermissions(path, "file");
  }
};

/** Run the split once. A re-run with a marker writes nothing. */
export const splitStateRoot = (input: {
  readonly edge: StateRuntimeEdge;
  readonly root: string;
  readonly workspaceId: string;
  readonly schemaVersion?: string;
  readonly nowIso: string;
}): SplitOutcome => {
  const { edge, root, workspaceId } = input;
  const schemaVersion = input.schemaVersion ?? STATE_SCHEMA_VERSION;
  const marker = readMarker(edge, root);
  if (marker !== undefined) return { status: "already-split", marker };

  const groupLedger = activeLedgerPath(root, workspaceId);
  if (!edge.exists(groupLedger)) {
    return { status: "refused", code: "state.store.unknown", detail: "no source ledger exists" };
  }
  const sourceText = edge.readText(groupLedger);
  const verification = verifyLedger(sourceText, schemaVersion, 1);
  if (verification.status === "torn") return { status: "torn", position: verification.position };
  if (verification.status === "schema") {
    return { status: "schema", position: verification.position, version: verification.version };
  }
  if (verification.status !== "verified") {
    return { status: "refused", code: "state.store.unknown", detail: "the source is empty" };
  }
  const sourceRecords = verification.records;

  const groupRecords: StateRecord[] = [];
  const byRef = new Map<string, StateRecord[]>();
  const documentsByRef = new Map<string, { name: string; payload: StateJsonValue }[]>();
  const groupDocuments: { name: string; payload: StateJsonValue }[] = [];
  for (const record of sourceRecords) {
    const routed = routeSourceRecord(record);
    if (!routed.ok)
      return { status: "refused", code: "state.store.unknown", detail: routed.detail };
    if (routed.target === "group") {
      groupRecords.push(record);
      if (record.kind === "document") {
        const name = documentNameOfRecordKey(record.key);
        if (name !== undefined) groupDocuments.push({ name, payload: record.payload });
      }
      continue;
    }
    const list = byRef.get(routed.ref) ?? [];
    list.push(record);
    byRef.set(routed.ref, list);
    if (record.kind === "document") {
      const name = documentNameOfRecordKey(record.key);
      if (name !== undefined) {
        const docs = documentsByRef.get(routed.ref) ?? [];
        docs.push({ name, payload: record.payload });
        documentsByRef.set(routed.ref, docs);
      }
    }
  }

  // 1. The pre-split archive, before any replace.
  const sourceDigest = segmentDigest(edge, sourceText);
  const archivePath = `${archiveDirectory(root)}/pre-split.${sourceDigest}.jsonl`;
  if (!edge.exists(archiveDirectory(root))) edge.ensureDirectory(archiveDirectory(root));
  if (!edge.exists(archivePath)) {
    edge.writeFile(archivePath, sourceText);
    edge.applyPermissions(archivePath, "file");
  }

  // 2. Each change shard, create-once and verified.
  const shardCounts: Record<string, number> = {};
  const shardDigests: Record<string, string> = {};
  for (const [ref, records] of [...byRef.entries()].sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    const directory = shardDirectory(root, ref);
    const renumbered = renumber(records);
    const written = writeShardLedger(edge, directory, workspaceId, renumbered);
    if (written === "differs") {
      return {
        status: "refused",
        code: "state.write.failed",
        detail: `the change shard ${ref} already holds different records`,
      };
    }
    writeDocuments(edge, documentsDirectory(directory, workspaceId), documentsByRef.get(ref) ?? []);
    shardCounts[ref] = renumbered.length;
    shardDigests[ref] = segmentDigest(
      edge,
      edge.readText(activeLedgerPath(directory, workspaceId)),
    );
  }

  // 3. The group ledger, atomically replaced with only the group-scoped records.
  const renumberedGroup = renumber(groupRecords);
  const groupText = renumberedGroup.map(serializeRecord).join("");
  const temporary = `${root}/ledger.${encodeURIComponent(workspaceId)}.jsonl.split.tmp`;
  edge.writeTemporaryFile(temporary, groupText);
  edge.renameFile(temporary, groupLedger);
  edge.applyPermissions(groupLedger, "file");
  writeDocuments(edge, documentsDirectory(root, workspaceId), groupDocuments);

  // 4. The dual-run gate: read each written store from disk and compare it with
  // the source attribution. Zero divergence gates cutover; a nonzero run leaves
  // the marker absent.
  const readWritten = (directory: string): readonly StateRecord[] => {
    const path = activeLedgerPath(directory, workspaceId);
    if (!edge.exists(path)) return [];
    const verdict = verifyLedger(edge.readText(path), schemaVersion, 1);
    return verdict.status === "verified" ? verdict.records : [];
  };
  const buckets = [
    {
      shard: "group",
      actual: readWritten(root),
      expected: renumber(groupRecords),
    },
    ...[...byRef.entries()].map(([ref, records]) => ({
      shard: ref,
      actual: readWritten(shardDirectory(root, ref)),
      expected: renumber(records),
    })),
  ];
  const dualRun = dualRunReport(buckets);
  if (!dualRun.eligible) {
    return {
      status: "refused",
      code: "state.write.failed",
      detail: `the dual run found ${dualRun.divergences.length} divergence(s)`,
    };
  }

  // 5. The marker, written last: it is the cutover.
  const splitMarker: StateShardSplitMarker = {
    schemaVersion: STATE_SPLIT_MARKER_FORMAT,
    workspaceId,
    sourceDigestSha256: sourceDigest,
    sourceBytes: new TextEncoder().encode(sourceText).length,
    sourceRecords: sourceRecords.length,
    archivePath,
    shards: shardCounts,
    completedAt: input.nowIso,
    groupDigestSha256: segmentDigest(edge, groupText),
    shardDigests,
  };
  edge.writeFile(markerPathOf(root), `${JSON.stringify(splitMarker, null, 2)}\n`);
  edge.applyPermissions(markerPathOf(root), "file");

  return {
    status: "split",
    marker: splitMarker,
    archivePath,
    shards: shardCounts,
    groupRecords: renumberedGroup.length,
    dualRun,
  };
};

export type RollbackOutcome =
  | { readonly status: "no-marker" }
  | { readonly status: "window-closed"; readonly detail: string }
  | { readonly status: "refused"; readonly code: string; readonly detail: string }
  | { readonly status: "rolled-back"; readonly records: number };

/** Restore the verified pre-split source inside the cutover window. */
export const rollbackSplit = (input: {
  readonly edge: StateRuntimeEdge;
  readonly root: string;
  readonly workspaceId: string;
}): RollbackOutcome => {
  const { edge, root, workspaceId } = input;
  const marker = readMarker(edge, root);
  if (marker === undefined) return { status: "no-marker" };
  const groupLedger = activeLedgerPath(root, workspaceId);
  if (!edge.exists(groupLedger)) {
    return { status: "window-closed", detail: "the group ledger is absent" };
  }
  if (
    marker.groupDigestSha256 !== undefined &&
    segmentDigest(edge, edge.readText(groupLedger)) !== marker.groupDigestSha256
  ) {
    return { status: "window-closed", detail: "a post-split write landed in the group store" };
  }
  for (const [ref, digest] of Object.entries(marker.shardDigests ?? {})) {
    const path = activeLedgerPath(shardDirectory(root, ref), workspaceId);
    if (!edge.exists(path) || segmentDigest(edge, edge.readText(path)) !== digest) {
      return {
        status: "window-closed",
        detail: `a post-split write landed in the ${ref} shard`,
      };
    }
  }
  if (!edge.exists(marker.archivePath)) {
    return {
      status: "refused",
      code: "state.store.unknown",
      detail: "the pre-split archive is absent",
    };
  }
  const sourceText = edge.readText(marker.archivePath);
  if (
    marker.sourceDigestSha256 !== undefined &&
    segmentDigest(edge, sourceText) !== marker.sourceDigestSha256
  ) {
    return {
      status: "refused",
      code: "state.store.torn",
      detail: "the pre-split archive digest disagrees",
    };
  }
  const temporary = `${root}/ledger.${encodeURIComponent(workspaceId)}.jsonl.rollback.tmp`;
  edge.writeTemporaryFile(temporary, sourceText);
  edge.renameFile(temporary, groupLedger);
  edge.applyPermissions(groupLedger, "file");
  edge.removeDirectory?.(changesDirectory(root));
  edge.removeFile(markerPathOf(root));
  const verified = verifyLedger(sourceText, STATE_SCHEMA_VERSION, 1);
  return {
    status: "rolled-back",
    records: verified.status === "verified" ? verified.records.length : 0,
  };
};
