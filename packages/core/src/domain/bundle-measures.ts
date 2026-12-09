/**
 * The context-bundle measures (GH-436 F-1; DEC-16; AC-03, AC-32).
 *
 * Pure by construction: the three measures are computed from the section values
 * a bundle carries, so an author and a reader see the same numbers. A bundle
 * over its shape's warning line is still served whole and carries one warning
 * naming the measure and the sections that carry the excess (DEC-16, decision
 * 65). The fetch-rate and read-amplification helpers are pure folds over the
 * host-local record store.
 */
import {
  CONTEXT_BUNDLE_DUPLICATE_LINE_SHARE_TARGET,
  CONTEXT_BUNDLE_MAX_WORDS_PER_CRITERION,
  CONTEXT_BUNDLE_WARNING_LINES,
  type ContextBundleMeasures,
  type ContextBundleSection,
  type ContextBundleShape,
  type ContextBundleWarning,
} from "#contracts";

/** One warning measure name, taken from the declared warning shape. */
export type ContextBundleMeasureName = ContextBundleWarning["measure"];

/** One bundle section's content, keyed by the section identifier. */
export type BundleSectionValues = Readonly<Partial<Record<ContextBundleSection, unknown>>>;

/** The line count of each section (used for the shape-line warning attribution). */
export type BundleSectionLineCounts = Readonly<Partial<Record<ContextBundleSection, number>>>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** UTF-8 byte length of a string, without an ambient encoding dependency. */
export const utf8ByteLength = (value: string): number => new TextEncoder().encode(value).length;

/** One declared measure name, in the precedence a single warning is chosen by. */
export const CONTEXT_BUNDLE_MEASURE_NAMES = [
  "shape-line",
  "duplicate-line-share",
  "words-per-criterion",
] as const satisfies readonly ContextBundleMeasureName[];

const stringField = (value: unknown, field: string): string | undefined => {
  if (!isRecord(value)) return undefined;
  const candidate = value[field];
  return typeof candidate === "string" ? candidate : undefined;
};

/**
 * The meaningful lines a section carries. Object keys and structural
 * punctuation are not content; a line is one item's text, so a duplicate is one
 * fact stated twice rather than the word `id` appearing in many items.
 */
export const bundleSectionLines = (
  section: ContextBundleSection,
  value: unknown,
): readonly string[] => {
  const lines: string[] = [];
  const push = (text: string | undefined): void => {
    if (text === undefined) return;
    const trimmed = text.trim();
    if (trimmed.length > 0) lines.push(trimmed);
  };
  const itemFields = (item: unknown): void => {
    if (!isRecord(item)) {
      if (typeof item === "string") push(item);
      return;
    }
    for (const field of [
      "statement",
      "question",
      "choice",
      "predicate",
      "observable",
      "establishes",
      "action",
      "title",
      "goal",
      "reason",
      "text",
      "summary",
    ]) {
      push(stringField(item, field));
    }
    const id = stringField(item, "id");
    if (id !== undefined && lines.length === 0) push(id);
  };

  if (section === "goal") {
    if (isRecord(value)) {
      push(stringField(value, "statement"));
      for (const entry of Array.isArray(value.nonGoals) ? value.nonGoals : []) itemFields(entry);
    } else if (typeof value === "string") {
      push(value);
    }
  } else if (section === "ticket") {
    if (isRecord(value)) {
      push(stringField(value, "title"));
      push(stringField(value, "body"));
    } else if (typeof value === "string") {
      push(value);
    }
  } else if (section === "facts" || section === "criteria") {
    for (const entry of Array.isArray(value) ? value : []) itemFields(entry);
  } else if (section === "decisions") {
    if (isRecord(value)) {
      for (const entry of Array.isArray(value.taken) ? value.taken : []) itemFields(entry);
      for (const entry of Array.isArray(value.openQuestions) ? value.openQuestions : []) {
        itemFields(entry);
      }
    }
  } else if (section === "proofs") {
    if (isRecord(value)) {
      for (const entry of Array.isArray(value.obligations) ? value.obligations : [])
        itemFields(entry);
      for (const entry of Array.isArray(value.tests) ? value.tests : []) itemFields(entry);
    }
  } else if (section === "work") {
    if (isRecord(value)) {
      for (const entry of Array.isArray(value.phases) ? value.phases : []) itemFields(entry);
    }
  } else if (section === "flags") {
    if (isRecord(value)) {
      for (const entry of Array.isArray(value.risks) ? value.risks : []) itemFields(entry);
      for (const entry of Array.isArray(value.removed) ? value.removed : []) itemFields(entry);
    }
  } else if (section === "notes") {
    for (const entry of Array.isArray(value) ? value : []) itemFields(entry);
  } else if (section === "handover") {
    if (Array.isArray(value)) for (const entry of value) itemFields(entry);
    else if (isRecord(value)) itemFields(value);
  } else if (section === "state") {
    if (isRecord(value)) {
      push(stringField(value, "state"));
      push(stringField(value, "phase"));
    }
  }
  return lines;
};

/** The share of the bundle's lines that occur in more than one section, in percent. */
export const computeDuplicateLineShare = (
  sections: Readonly<Partial<Record<ContextBundleSection, readonly string[]>>>,
): number => {
  const homes = new Map<string, Set<ContextBundleSection>>();
  let total = 0;
  for (const [section, lines] of Object.entries(sections) as [
    ContextBundleSection,
    readonly string[] | undefined,
  ][]) {
    for (const line of lines ?? []) {
      total += 1;
      const normalized = line.toLowerCase();
      const set = homes.get(normalized) ?? new Set<ContextBundleSection>();
      set.add(section);
      homes.set(normalized, set);
    }
  }
  if (total === 0) return 0;
  let duplicated = 0;
  for (const set of homes.values()) if (set.size > 1) duplicated += 1;
  return Math.round((duplicated / total) * 100);
};

/** The words of free text carried by the largest criterion (DEC-16). */
export const computeWordsPerCriterion = (criteria: unknown): number => {
  const items = Array.isArray(criteria) ? criteria : [];
  let largest = 0;
  for (const item of items) {
    const statement = stringField(item, "statement") ?? "";
    const words = statement.trim().length === 0 ? 0 : statement.trim().split(/\s+/u).length;
    if (words > largest) largest = words;
  }
  return largest;
};

/** Compute the three measures plus the emitted size from the section values. */
export const computeBundleMeasures = (
  sectionLines: Readonly<Partial<Record<ContextBundleSection, readonly string[]>>>,
  criteria: unknown,
): ContextBundleMeasures => {
  const allLines = Object.values(sectionLines).flatMap((lines) => lines ?? []);
  const emitted = allLines.join("\n");
  return {
    bytes: utf8ByteLength(emitted),
    lines: allLines.length,
    duplicateLineShare: computeDuplicateLineShare(sectionLines),
    wordsPerCriterion: computeWordsPerCriterion(criteria),
  };
};

/** The line count of each section, for the shape-line warning attribution. */
export const sectionLineCounts = (
  sectionLines: Readonly<Partial<Record<ContextBundleSection, readonly string[]>>>,
): BundleSectionLineCounts =>
  Object.fromEntries(
    Object.entries(sectionLines).map(([section, lines]) => [section, (lines ?? []).length]),
  ) as BundleSectionLineCounts;

/** The sections carrying the most lines, most first, as the excess attribution. */
export const heaviestSections = (
  sectionLines: Readonly<Partial<Record<ContextBundleSection, readonly string[]>>>,
  limit = 3,
): readonly ContextBundleSection[] =>
  (Object.entries(sectionLines) as [ContextBundleSection, readonly string[] | undefined][])
    .map(([section, lines]) => ({ section, count: (lines ?? []).length }))
    .filter((entry) => entry.count > 0)
    .sort((left, right) => right.count - left.count || left.section.localeCompare(right.section))
    .slice(0, limit)
    .map((entry) => entry.section);

/**
 * The one warning a bundle carries when a measure is over its line, chosen by
 * the declared precedence. Nothing is dropped; the bundle is served whole.
 */
export const warningForBundle = (
  measures: ContextBundleMeasures,
  shape: ContextBundleShape,
  sectionLines: Readonly<Partial<Record<ContextBundleSection, readonly string[]>>>,
): ContextBundleWarning | undefined => {
  if (measures.lines > CONTEXT_BUNDLE_WARNING_LINES[shape]) {
    return { measure: "shape-line", sections: heaviestSections(sectionLines) };
  }
  if (measures.duplicateLineShare > CONTEXT_BUNDLE_DUPLICATE_LINE_SHARE_TARGET) {
    return { measure: "duplicate-line-share", sections: heaviestSections(sectionLines) };
  }
  if (measures.wordsPerCriterion > CONTEXT_BUNDLE_MAX_WORDS_PER_CRITERION) {
    return { measure: "words-per-criterion", sections: ["criteria"] };
  }
  return undefined;
};

/**
 * The served-read amplification: bundle bytes over the artifact set's bytes
 * (AC-32). The 5x bound is a target and a risk signal, never a merge gate.
 */
export const servedReadAmplification = (bundleBytes: number, artifactSetBytes: number): number =>
  artifactSetBytes <= 0 ? 0 : bundleBytes / artifactSetBytes;

/** The declared amplification bound (AC-32). */
export const SERVED_READ_AMPLIFICATION_TARGET = 5 as const;

/** The declared bundle-fetch-rate target, in percent (DEC-17, AC-32). */
export const BUNDLE_FETCH_RATE_TARGET = 10 as const;

/** The bundle fetch rate computed from the host-local store (DEC-17). */
export type BundleFetchRate = {
  readonly bundles: number;
  readonly fetches: number;
  readonly ratePercent: number;
  readonly targetPercent: number;
  readonly withinTarget: boolean;
};

/** Fold the host-local read records into the bundle fetch rate (AC-32). */
export const computeBundleFetchRate = (kinds: readonly ("bundle" | "fetch")[]): BundleFetchRate => {
  const bundles = kinds.filter((kind) => kind === "bundle").length;
  const fetches = kinds.filter((kind) => kind === "fetch").length;
  const ratePercent = bundles === 0 ? 0 : Math.round((fetches / bundles) * 100);
  return {
    bundles,
    fetches,
    ratePercent,
    targetPercent: BUNDLE_FETCH_RATE_TARGET,
    withinTarget: ratePercent <= BUNDLE_FETCH_RATE_TARGET,
  };
};

/** The part of one host-local record the fetch-rate fold reads (DEC-17). */
export type BundleFetchRateRecord = {
  readonly kind: "bundle" | "fetch";
  readonly role: string;
  readonly phase?: string;
  readonly bytes?: number;
};

/** The fetch rate of one role and phase (DEC-17: per role and per phase). */
export type BundleFetchRateScope = {
  readonly role: string;
  readonly phase?: string;
  readonly bundles: number;
  readonly fetches: number;
  readonly ratePercent: number;
  readonly targetPercent: number;
  readonly withinTarget: boolean;
};

/**
 * Fold the host-local store into one fetch rate per role and phase (DEC-17).
 *
 * A record with no phase folds into the role's phase-less scope. The scopes
 * are ordered by role then phase so the report is deterministic, and a role
 * with no reads is absent rather than reported as a zero it never served.
 */
export const computeBundleFetchRates = (
  records: readonly BundleFetchRateRecord[],
): readonly BundleFetchRateScope[] => {
  const scopes = new Map<string, { role: string; phase?: string; kinds: ("bundle" | "fetch")[] }>();
  for (const record of records) {
    const key = `${record.role}\u0000${record.phase ?? ""}`;
    const scope = scopes.get(key) ?? {
      role: record.role,
      ...(record.phase === undefined ? {} : { phase: record.phase }),
      kinds: [],
    };
    scope.kinds.push(record.kind);
    scopes.set(key, scope);
  }
  return [...scopes.values()]
    .sort(
      (left, right) =>
        left.role.localeCompare(right.role) || (left.phase ?? "").localeCompare(right.phase ?? ""),
    )
    .map((scope) => {
      const rate = computeBundleFetchRate(scope.kinds);
      return {
        role: scope.role,
        ...(scope.phase === undefined ? {} : { phase: scope.phase }),
        bundles: rate.bundles,
        fetches: rate.fetches,
        ratePercent: rate.ratePercent,
        targetPercent: rate.targetPercent,
        withinTarget: rate.withinTarget,
      };
    });
};

/** The reported read measures the brief carries: the rate and the amplification. */
export type BundleReadReport = {
  readonly scopes: readonly BundleFetchRateScope[];
  readonly bundles: number;
  readonly fetches: number;
  readonly ratePercent: number;
  readonly targetPercent: number;
  readonly withinTarget: boolean;
  readonly servedBytes: number;
  readonly artifactSetBytes: number;
  /** `null` when no bundle byte was recorded or the artifact set is empty. */
  readonly amplification: number | null;
  readonly amplificationTarget: number;
};

/**
 * Fold the host-local store and the artifact set's bytes into the report
 * (AC-32, DEC-17). Both figures are reported signals, never a gate.
 */
export const bundleReadReport = (
  records: readonly BundleFetchRateRecord[],
  artifactSetBytes: number,
): BundleReadReport => {
  const overall = computeBundleFetchRate(records.map((record) => record.kind));
  const servedBytes = records
    .filter((record) => record.kind === "bundle")
    .reduce((total, record) => total + (record.bytes ?? 0), 0);
  return {
    scopes: computeBundleFetchRates(records),
    bundles: overall.bundles,
    fetches: overall.fetches,
    ratePercent: overall.ratePercent,
    targetPercent: overall.targetPercent,
    withinTarget: overall.withinTarget,
    servedBytes,
    artifactSetBytes,
    amplification:
      servedBytes <= 0 || artifactSetBytes <= 0
        ? null
        : servedReadAmplification(servedBytes, artifactSetBytes),
    amplificationTarget: SERVED_READ_AMPLIFICATION_TARGET,
  };
};
