/**
 * The one `document` record kind's family resolution (GH-487 API-09,
 * TDR-0091 D-1/D-5).
 *
 * A document is placed by its document-id family, never by its producer: a
 * `phase-state.<REF>.json` document and the file it intends belong to that
 * change's shard, while `queue-graph.json`, `provider-parks.json` and
 * `dispatch-authority.json` stay in the repository group store. Any other name
 * is refused rather than defaulted.
 */
import {
  STATE_GROUP_DOCUMENTS,
  canonicalChangeRefValue,
  isCanonicalChangeRef,
  type StateDocumentFamily,
} from "#contracts";

/** The record key prefix every document intent record carries. */
export const DOCUMENT_RECORD_KEY_PREFIX = "document:" as const;

/** The phase-state document family's file-name shape. */
const PHASE_STATE_NAME = /^phase-state\.([A-Za-z][A-Za-z0-9]*-[0-9]+)\.json$/u;

/** A document replacement's resolved home, or a refusal naming the family. */
export type DocumentShardResolution =
  | { readonly ok: true; readonly family: StateDocumentFamily }
  | { readonly ok: false; readonly detail: string };

/** Resolve one document file name to its declared family and shard. */
export const resolveDocumentFamily = (name: string): DocumentShardResolution => {
  if (name === "." || name === ".." || name.includes("/") || name.includes("\\")) {
    return { ok: false, detail: `document name "${name}" escapes the documents directory` };
  }
  if ((STATE_GROUP_DOCUMENTS as readonly string[]).includes(name)) {
    return {
      ok: true,
      family: { family: "group", name: name as (typeof STATE_GROUP_DOCUMENTS)[number] },
    };
  }
  const phase = PHASE_STATE_NAME.exec(name);
  if (phase !== null) {
    const rawRef = phase[1] ?? "";
    if (!isCanonicalChangeRef(rawRef)) {
      return {
        ok: false,
        detail: `document "${name}" carries the non-canonical ref "${rawRef}"`,
      };
    }
    const canonical = canonicalChangeRefValue(rawRef);
    if (canonical === undefined) {
      return { ok: false, detail: `document "${name}" carries no canonical ref` };
    }
    return { ok: true, family: { family: "phase-state", changeRef: canonical } };
  }
  return { ok: false, detail: `document "${name}" names no declared document family` };
};

/** The document file name a `document:<name>` record key carries. */
export const documentNameOfRecordKey = (recordKey: string): string | undefined =>
  recordKey.startsWith(DOCUMENT_RECORD_KEY_PREFIX)
    ? recordKey.slice(DOCUMENT_RECORD_KEY_PREFIX.length)
    : undefined;

/** The document record key for one file name. */
export const documentRecordKey = (name: string): string => `${DOCUMENT_RECORD_KEY_PREFIX}${name}`;
