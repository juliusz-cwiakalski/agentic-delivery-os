/**
 * The cross-phase handover contract (GH-436 F-5; DEC-03, DEC-13;
 * design pack 03-schemas).
 *
 * Runtime-neutral by construction: types plus `as const` data only. One
 * committed file per change holds one entry per phase; an entry is at most 1 KB
 * and carries what the next phase must adjust to. The tool drafts the entry and
 * the coder confirms it; the event log never carries the prose.
 */

/** The handover document schema name, the stable part of its identity (DEC-03). */
export const HANDOVER_SCHEMA_NAME = "change.handover" as const;

/** The handover document schema version, additive over its name (DEC-03). */
export const HANDOVER_SCHEMA_VERSION = "v1" as const;

/** The handover document schema identifier carried by every write (DEC-03). */
export const HANDOVER_SCHEMA_ID = `${HANDOVER_SCHEMA_NAME}.${HANDOVER_SCHEMA_VERSION}` as const;

/** The change-folder store file suffix: `chg-<ref>-handovers.yaml` (DEC-03). */
export const HANDOVER_FILE_SUFFIX = "-handovers.yaml" as const;

/** The change-folder store name pattern for one ref (DEC-03). */
export const HANDOVER_FILE_PATTERN = "^chg-[A-Za-z]+-[0-9]+-handovers\\.yaml$" as const;

/** The declared header keys a handover document carries (03-schemas). */
export const HANDOVER_HEADER_KEYS = [
  "schemaVersion",
  "changeRef",
  "revision",
  "generatedBy",
] as const;

/** The entry keys, in declared order (03-schemas). */
export const HANDOVER_ENTRY_KEYS = [
  "phase",
  "done",
  "deviations",
  "openRisks",
  "nextInputs",
  "evidence",
] as const;

/** One entry is at most 1 KB (DEC-03). */
export const HANDOVER_ENTRY_MAX_BYTES = 1024 as const;

/** The whole handover document is at most 64 KiB (03-schemas, proposal). */
export const HANDOVER_MAX_BYTES = 64 * 1024;

/** The reference kinds a handover evidence entry may name (03-schemas). */
export const HANDOVER_EVIDENCE_KINDS = ["test", "command", "run", "gate", "review"] as const;

/** One handover evidence reference kind. */
export type HandoverEvidenceKind = (typeof HANDOVER_EVIDENCE_KINDS)[number];

/** One bounded evidence reference the tool writes and a role cites. */
export type HandoverEvidence = {
  readonly kind: HandoverEvidenceKind;
  readonly digest: string;
  readonly bytes: number;
  readonly runId: string;
  readonly summary: string;
};

/** One phase's handover entry: what is true, what deviated and what comes next. */
export type HandoverEntry = {
  readonly phase: string;
  readonly done: readonly string[];
  readonly deviations: readonly string[];
  readonly openRisks: readonly string[];
  readonly nextInputs: readonly string[];
  readonly evidence: readonly HandoverEvidence[];
};

/** The parsed handover document: the header and one entry per phase (DEC-03). */
export type HandoverDocument = {
  readonly schemaVersion: typeof HANDOVER_SCHEMA_ID;
  readonly changeRef: string;
  readonly revision: number;
  readonly generatedBy: string;
  readonly handovers: readonly HandoverEntry[];
};
