/**
 * Build a temporary shard from a shard's sealed segments, verify it and hand it
 * back (GH-487 API-07, TDR-0092 D-5).
 *
 * The live shard is never rewritten in place and no record is renumbered: the
 * segments' verified records are concatenated in sequence order into a fresh
 * directory, which is then verified through the same archive-aware verifier.
 */
import { STATE_SCHEMA_VERSION, type StateRecord } from "#contracts";
import type { StateRuntimeEdge } from "../edge.js";
import { serializeRecord, verifyLedger } from "../ledger.js";
import { activeLedgerPath, derivedSegmentBase, listSealedSegments } from "./layout.js";
import { verifyStoreDirectory } from "./verify.js";

export type RestoreOutcome =
  | {
      readonly status: "restored";
      readonly path: string;
      readonly records: number;
      readonly segments: number;
      readonly digest: string;
    }
  | { readonly status: "empty"; readonly path: string }
  | {
      readonly status: "refused";
      readonly code: string;
      readonly detail: string;
      readonly record?: number;
    };

/** Restore a shard's sealed segments into a temporary, verified directory. */
export const restoreShard = (input: {
  readonly edge: StateRuntimeEdge;
  readonly sourceDirectory: string;
  readonly targetDirectory: string;
  readonly workspaceId: string;
  readonly schemaVersion?: string;
  readonly digest: (text: string) => string;
}): RestoreOutcome => {
  const { edge, sourceDirectory, targetDirectory, workspaceId } = input;
  const schemaVersion = input.schemaVersion ?? STATE_SCHEMA_VERSION;
  const segments = listSealedSegments(edge, sourceDirectory);
  if (segments.length === 0) return { status: "empty", path: targetDirectory };
  const records: StateRecord[] = [];
  for (const segment of segments) {
    const verdict = verifyLedger(edge.readText(segment.path), schemaVersion, segment.from);
    if (verdict.status === "torn") {
      return {
        status: "refused",
        code: "state.store.torn",
        detail: `the sealed segment ${segment.path} does not verify`,
        record: verdict.position,
      };
    }
    if (verdict.status === "schema") {
      return {
        status: "refused",
        code: "state.schema.mismatch",
        detail: `the sealed segment ${segment.path} carries schema ${verdict.version}`,
        record: verdict.position,
      };
    }
    if (verdict.status === "verified") records.push(...verdict.records);
  }
  if (!edge.exists(targetDirectory)) edge.ensureDirectory(targetDirectory);
  const header = `${targetDirectory}/header.${encodeURIComponent(workspaceId)}.json`;
  if (!edge.exists(header)) {
    edge.writeFile(header, `${JSON.stringify({ schemaVersion })}\n`);
  }
  const ledgerPath = activeLedgerPath(targetDirectory, workspaceId);
  const text = records.map(serializeRecord).join("");
  edge.writeFile(ledgerPath, text);
  edge.applyPermissions(ledgerPath, "file");
  const verified = verifyStoreDirectory({
    edge,
    storeDirectory: targetDirectory,
    workspaceId,
    shard: targetDirectory.split("/").at(-1) ?? targetDirectory,
    schemaVersion,
  });
  if (!verified.ok) {
    return {
      status: "refused",
      code: verified.failure.code,
      detail: verified.failure.detail,
      record: verified.failure.record,
    };
  }
  return {
    status: "restored",
    path: targetDirectory,
    records: verified.records.length,
    segments: segments.length,
    digest: input.digest(text),
  };
};

/** The derived base a shard's active segment would start at after a restore. */
export const restoredBase = (edge: StateRuntimeEdge, sourceDirectory: string): number =>
  derivedSegmentBase(listSealedSegments(edge, sourceDirectory));
