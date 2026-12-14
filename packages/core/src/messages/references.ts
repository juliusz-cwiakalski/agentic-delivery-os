/**
 * Reference trailers and the tracker grammar (GH-521 PH-02; AC-05, AC-06).
 *
 * The trailer vocabulary is declared here as data: a key, the context path it
 * renders from, an optional `when` guard and an optional join. Adding a
 * reference is a context field plus one mapping; the renderer never changes.
 *
 * `Refs` is always present on a branch commit and a squash. `Closes` is emitted
 * only when the payload declares `closes: true`. The tracker grammar is a
 * declared project prefix and a number, never an uppercase-dash-number scan, so
 * `PH-05`, `RFIND-01`, `AC-01` and `TDR-0091` are not tracker references.
 */
import {
  MESSAGE_DEFAULT_TRACKER_PREFIXES,
  type MessageContext,
  type MessageTrailerMapping,
} from "#contracts";

/** One declared trailer source. */
export type MessageTrailerSource = {
  readonly from: string;
  readonly join?: string;
  readonly when?: string;
};

/** The shipped vocabulary, in the declared rendering order. */
export const MESSAGE_TRAILER_SOURCES: Readonly<Record<string, MessageTrailerSource>> = {
  Refs: { from: "references.changeRef" },
  Closes: { from: "references.pullRequest.number", when: "payload.closes" },
  Areas: { from: "areas.all", join: ", ", when: "areas.all" },
  Step: { from: "payload.step" },
  Phase: { from: "payload.phase" },
  Role: { from: "payload.role" },
  Finding: { from: "references.findings" },
  Findings: { from: "references.findings", join: ", " },
  Materiality: { from: "payload.materiality" },
  "Review-Round": { from: "payload.round" },
  "Review-Verdict": { from: "payload.verdict" },
  "Reviewed-By": { from: "payload.reader" },
  "Contract-Revision": { from: "change.revision" },
  "Workflow-State": { from: "payload.state" },
  "Pull-Request": { from: "references.pullRequest.number" },
  "Gate-Set": { from: "references.gateSet" },
  "Generated-by": { from: "meta.generatedBy" },
  "Co-authored-by": { from: "meta.coAuthors", join: ", " },
  "Decision-Records": { from: "references.decisionRecords", join: ", " },
  "Repaired-By": { from: "payload.repairedBy" },
  "Repaired-File": { from: "payload.file" },
};

/** Read one dotted path from a context; arrays and numbers are returned as-is. */
export const resolveMessagePath = (context: unknown, path: string): unknown => {
  let current: unknown = context;
  for (const segment of path.split(".")) {
    if (current === null || typeof current !== "object" || Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
};

const empty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === false ||
  (typeof value === "string" && value.trim().length === 0) ||
  (Array.isArray(value) && value.length === 0);

const asText = (value: unknown, join = ", "): string | undefined => {
  if (Array.isArray(value)) {
    const parts = value
      .map((entry) => String(entry).trim())
      .filter((entry) => entry.length > 0);
    return parts.length === 0 ? undefined : parts.join(join);
  }
  if (typeof value === "string") {
    const text = value.trim();
    return text.length === 0 ? undefined : text;
  }
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  return undefined;
};

/** The rendered trailer lines for one context and mapping set. */
export const renderMessageTrailerLines = (
  context: MessageContext,
  mappings?: readonly MessageTrailerMapping[],
): readonly string[] => {
  const declared =
    mappings ??
    Object.entries(MESSAGE_TRAILER_SOURCES).map(([key, source]) => ({
      key,
      from: source.from,
      ...(source.when === undefined ? {} : { when: source.when }),
      ...(source.join === undefined ? {} : { join: source.join }),
    }));
  const lines: string[] = [];
  for (const mapping of declared) {
    if (mapping.key === "Closes") {
      const closes = resolveMessagePath(context, "payload.closes");
      if (closes !== true) continue;
    }
    if (mapping.when !== undefined && empty(resolveMessagePath(context, mapping.when))) continue;
    const text = asText(resolveMessagePath(context, mapping.from), mapping.join);
    if (text === undefined) continue;
    lines.push(`${mapping.key}: ${text}`);
  }
  return lines;
};

/** The exact tracker reference pattern for a declared prefix set. */
export const trackerReferencePattern = (
  prefixes: readonly string[] = MESSAGE_DEFAULT_TRACKER_PREFIXES,
): RegExp => {
  const escaped = prefixes
    .map((prefix) => prefix.trim().toUpperCase())
    .filter((prefix) => prefix.length > 0)
    .map((prefix) => prefix.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
  const source = escaped.length === 0 ? "(?:[A-Z][A-Z0-9_]*)" : `(?:${escaped.join("|")})`;
  return new RegExp(`\\b${source}-\\d+\\b`, "gu");
};

/** Every declared tracker reference in a text. */
export const trackerReferencesIn = (
  text: string,
  prefixes: readonly string[] = MESSAGE_DEFAULT_TRACKER_PREFIXES,
): readonly string[] => [...new Set(text.match(trackerReferencePattern(prefixes)) ?? [])];

/** Every tracker reference in a text other than the change ref. */
export const foreignTrackerReferences = (
  text: string,
  changeRef: string,
  prefixes: readonly string[] = MESSAGE_DEFAULT_TRACKER_PREFIXES,
): readonly string[] =>
  trackerReferencesIn(text, prefixes).filter((candidate) => candidate !== changeRef);
