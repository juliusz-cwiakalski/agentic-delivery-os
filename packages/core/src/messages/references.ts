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
  "Change-Ref": { from: "references.changeRef" },
  Title: { from: "change.title" },
  Branch: { from: "landing.branch" },
  "Branch-Head": { from: "landing.mergedHeadSha" },
  Base: { from: "landing.baseSha" },
  Squash: { from: "landing.squashSha" },
  Request: { from: "references.pullRequest.url" },
  "Merged-At": { from: "landing.mergedAt" },
  "Change-Folder": { from: "landing.changeFolder" },
  Steps: { from: "landing.steps" },
  Commits: { from: "landing.commitCount" },
};

/** Wrap one tag-channel trailer line onto two-space-indented continuations. */
export const wrapTagTrailerLine = (
  line: string,
  maxWidth: number,
): readonly string[] => {
  const cap = Math.max(1, Math.trunc(maxWidth));
  if (line.length <= cap) return [line];
  const separator = line.indexOf(":");
  const label = separator === -1 ? "" : line.slice(0, separator + 1);
  const value = separator === -1 ? line.trim() : line.slice(separator + 1).trim();
  const firstPrefix = separator === -1 ? "" : `${label} `;
  const continuationPrefix = "  ";
  const words = value.split(/\s+/u).filter((word) => word.length > 0);
  if (words.length === 0) return [line];
  const lines: string[] = [];
  let current = firstPrefix;
  let prefix = firstPrefix;
  const flush = (): void => {
    if (current.trim().length > 0 || lines.length === 0) lines.push(current.trimEnd());
    current = continuationPrefix;
    prefix = continuationPrefix;
  };
  for (const word of words) {
    let rest = word;
    const available = (): number => Math.max(1, cap - current.length);
    if (current.length > prefix.length && current.length + 1 + rest.length <= cap) {
      current = `${current} ${rest}`;
      continue;
    }
    if (current.length > prefix.length) {
      flush();
    }
    while (rest.length > 0) {
      const room = available();
      if (rest.length <= room) {
        current = `${current}${rest}`;
        rest = "";
        break;
      }
      const slice = rest.slice(0, room);
      current = `${current}${slice}`;
      rest = rest.slice(room);
      lines.push(current.trimEnd());
      current = continuationPrefix;
      prefix = continuationPrefix;
    }
  }
  if (current.trim().length > 0) lines.push(current.trimEnd());
  const compacted = lines.filter((entry) => entry.length > 0);
  return compacted.length === 0 ? [line] : compacted;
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
    const parts = value.map((entry) => String(entry).trim()).filter((entry) => entry.length > 0);
    return parts.length === 0 ? undefined : parts.join(join);
  }
  if (typeof value === "string") {
    const text = value.trim();
    return text.length === 0 ? undefined : text;
  }
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  return undefined;
};

/** Whether a resolved value is the repeatable tag Steps list. */
const isStepList = (
  value: unknown,
): value is readonly { readonly stepId: string; readonly sha: string }[] =>
  Array.isArray(value) &&
  value.every(
    (entry) =>
      entry !== null &&
      typeof entry === "object" &&
      typeof (entry as Record<string, unknown>)["stepId"] === "string" &&
      typeof (entry as Record<string, unknown>)["sha"] === "string",
  );

/** The rendered trailer lines for one context and mapping set. */
export const renderMessageTrailerLines = (
  context: MessageContext,
  mappings?: readonly MessageTrailerMapping[],
  options?: { readonly wrapLineMax?: number },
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
  const pushLine = (line: string): void => {
    if (options?.wrapLineMax === undefined) {
      lines.push(line);
      return;
    }
    lines.push(...wrapTagTrailerLine(line, options.wrapLineMax));
  };
  for (const mapping of declared) {
    if (mapping.key === "Closes") {
      const closes = resolveMessagePath(context, "payload.closes");
      if (closes !== true) continue;
    }
    if (mapping.when !== undefined && empty(resolveMessagePath(context, mapping.when))) continue;
    const value = resolveMessagePath(context, mapping.from);
    if (mapping.key === "Steps" && isStepList(value)) {
      for (const step of value) {
        const id = step.stepId.trim();
        const sha = step.sha.trim();
        if (id.length === 0 || sha.length === 0) continue;
        pushLine(`${mapping.key}: ${id} ${sha}`);
      }
      continue;
    }
    const text = asText(value, mapping.join);
    if (text === undefined) continue;
    pushLine(`${mapping.key}: ${text}`);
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
