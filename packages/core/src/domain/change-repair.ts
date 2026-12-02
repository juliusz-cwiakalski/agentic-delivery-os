/**
 * The open-items repair decision (GH-434 F-5, DEC-13; AC-F5-1, AC-F5-2).
 *
 * Pure: it compares parsed values and canonical bytes supplied by the caller and
 * decides whether a repair would change a parsed value. It never reads a file,
 * never parses YAML and never invents a value: a semantic divergence is
 * `change.repair.unsafe`, and only a formatting-only divergence is repairable.
 */
import type { ChangeOpenItemsDocument } from "#contracts";
import { canonicalOpenItemsBytes, type ChangeOpenItemsParseResult } from "./change-open-items.js";

/** The closed repair outcomes (contract data, read here). */
export type ChangeRepairOutcome = "canonical" | "formatting-only" | "value-change" | "unparseable";

/** The repair verdict the command path consumes (F-5). */
export type ChangeRepairDecision =
  | {
      readonly outcome: "canonical";
      readonly code: "change.repair.not-needed";
      readonly detail: string;
    }
  | {
      readonly outcome: "formatting-only";
      readonly bytes: string;
      readonly valuesPreserved: true;
    }
  | {
      readonly outcome: "value-change" | "unparseable";
      readonly code: "change.repair.unsafe";
      readonly detail: string;
    };

/** The facts the decision consumes; every string and parse is injected. */
export type ChangeRepairInput = {
  /** The parsed working-tree file, or its parse failure. */
  readonly working: ChangeOpenItemsParseResult;
  /** The parsed committed blob, or its parse failure. */
  readonly committed: ChangeOpenItemsParseResult;
  /** The raw working-tree bytes (what a reader would see). */
  readonly workingBytes: string;
  /** The committed blob's bytes (the tool's canonical emission at land time). */
  readonly committedBytes: string;
};

/** The canonical bytes of a parsed document, or undefined when it did not parse. */
const canonicalOf = (result: ChangeOpenItemsParseResult): string | undefined =>
  result.ok ? canonicalOpenItemsBytes(result.document) : undefined;

/** Structural equality over the parsed document (order-sensitive by list). */
const sameDocument = (left: ChangeOpenItemsDocument, right: ChangeOpenItemsDocument): boolean =>
  canonicalOpenItemsBytes(left) === canonicalOpenItemsBytes(right);

/**
 * Decide the repair of one open-items file.
 *
 * - a working file that does not parse is `change.repair.unsafe`;
 * - a working parse whose values differ from the committed parse is
 *   `change.repair.unsafe` — repair never changes a parsed value and never
 *   guesses one;
 * - a working file that re-emits its own canonical bytes and equals the
 *   committed canonical bytes is `change.repair.not-needed`;
 * - otherwise the divergence is formatting-only and the canonical bytes are the
 *   repair, preserving every parsed value.
 */
export const decideChangeRepair = (input: ChangeRepairInput): ChangeRepairDecision => {
  if (!input.working.ok) {
    return {
      outcome: "unparseable",
      code: "change.repair.unsafe",
      detail: `the document does not parse: ${input.working.issues[0]?.field ?? "document"}`,
    };
  }
  if (!input.committed.ok) {
    return {
      outcome: "unparseable",
      code: "change.repair.unsafe",
      detail: `the committed blob does not parse: ${input.committed.issues[0]?.field ?? "document"}`,
    };
  }
  if (!sameDocument(input.working.document, input.committed.document)) {
    return {
      outcome: "value-change",
      code: "change.repair.unsafe",
      detail: "repair would change a parsed value; rewrite the item through a typed command",
    };
  }
  const canonical = canonicalOf(input.working);
  if (canonical === undefined) {
    return {
      outcome: "unparseable",
      code: "change.repair.unsafe",
      detail: "the canonical emission is unavailable",
    };
  }
  if (input.workingBytes === canonical && input.committedBytes === canonical) {
    return {
      outcome: "canonical",
      code: "change.repair.not-needed",
      detail: "the file is already the canonical emission",
    };
  }
  return { outcome: "formatting-only", bytes: canonical, valuesPreserved: true };
};

/** The repair the lint target requires: whether the file re-emits byte for byte. */
export const isCanonicalBytes = (parsed: ChangeOpenItemsParseResult, bytes: string): boolean =>
  parsed.ok && canonicalOpenItemsBytes(parsed.document) === bytes;
