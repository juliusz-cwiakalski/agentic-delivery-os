/**
 * The pure archive-tag domain (GH-546 DEC-01, DEC-03, DEC-05).
 *
 * Tag names are derived from the UTC landing date and the change ref; the
 * message is rendered through the shipped `archive.tag.v1` tag-channel
 * template from injected landing facts. Nothing here reads a clock, the
 * filesystem, the environment or a provider: callers supply every fact and
 * every outcome is typed data.
 */
import {
  type ArchiveOutcomeKind,
  type ArchiveOutcomeReport,
  type ArchiveTagOutcome,
  type ArchiveTagResult,
  type ArchiveTagTagger,
  type MessageContext,
  type MessageLandingFacts,
  type MessageLandingStep,
} from "#contracts";
import { createMessageContext } from "../messages/context.js";
import { messageMetaOf } from "../messages/builders.js";
import { type ComposeMessageOutcome, composeMessage } from "../messages/render.js";

/** The archive tag namespace and the consumer exclusion glob (GH-546 DEC-08). */
export const ARCHIVE_TAG_PREFIX = "archive/" as const;
export const ARCHIVE_TAG_EXCLUDE_GLOB = "archive/**" as const;

/** Whether a tag name or ref lies in the archive tag namespace. */
export const isArchiveTag = (value: string): boolean =>
  value.startsWith(ARCHIVE_TAG_PREFIX) || value.startsWith("refs/tags/archive/");

/** The UTC calendar date of a provider-asserted landing instant. */
export const archiveTagDateOf = (mergedAt: string): string | undefined => {
  const parsed = Date.parse(mergedAt);
  if (Number.isNaN(parsed)) return undefined;
  return new Date(parsed).toISOString().slice(0, 10);
};

/** The next free same-day tag name given the exact names already present. */
export const nextArchiveTagName = (
  baseName: string,
  existingTagNames: readonly string[] = [],
): string => {
  const existing = new Set(existingTagNames);
  if (!existing.has(baseName)) return baseName;
  for (let suffix = 2; suffix < 1000; suffix += 1) {
    const candidate = `${baseName}-${String(suffix)}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `${baseName}-999`;
};

/**
 * Derive the archive tag name for one change landing: `archive/<UTC date>/<ref>`.
 * A suffix applies only when that exact name exists; distinct refs never collide.
 */
export const deriveArchiveTagName = (input: {
  readonly changeRef: string;
  readonly mergedAt: string;
  readonly existingTagNames?: readonly string[];
}): string | undefined => {
  const date = archiveTagDateOf(input.mergedAt);
  if (date === undefined) return undefined;
  if (!/^[A-Z][A-Z0-9]*-\d+$/u.test(input.changeRef)) return undefined;
  return nextArchiveTagName(
    `${ARCHIVE_TAG_PREFIX}${date}/${input.changeRef}`,
    input.existingTagNames ?? [],
  );
};

/** The landing facts the tag renderer and merge archive step share. */
export type ArchiveLandingFacts = {
  readonly changeRef: string;
  readonly title: string;
  readonly branch: string;
  readonly mergedHeadSha: string;
  readonly baseSha: string;
  readonly squashSha: string;
  readonly requestUrl: string;
  readonly requestNumber?: number;
  readonly mergedAt: string;
  readonly changeFolder: string;
  readonly steps: readonly MessageLandingStep[];
  readonly commitCount: number;
};

/** Render input: the derived tag name plus the landing facts. */
export type ArchiveTagRenderInput = {
  readonly tagName: string;
  readonly landing: ArchiveLandingFacts;
  readonly outcome?: ArchiveOutcomeKind;
  readonly actor?: string;
  readonly toolName?: string;
  readonly toolVersion?: string;
  readonly requestNumber?: number;
};

/** Build the `delivery.message.context.v1` context for a tag-channel render. */
export const archiveTagContextOf = (input: ArchiveTagRenderInput): MessageContext => {
  const landing: MessageLandingFacts = {
    tagName: input.tagName,
    squashSha: input.landing.squashSha,
    baseSha: input.landing.baseSha,
    mergedHeadSha: input.landing.mergedHeadSha,
    mergedAt: input.landing.mergedAt,
    branch: input.landing.branch,
    changeFolder: input.landing.changeFolder,
    steps: input.landing.steps,
    commitCount: input.landing.commitCount,
  };
  const at = Number.isNaN(Date.parse(input.landing.mergedAt))
    ? input.landing.mergedAt
    : new Date(Date.parse(input.landing.mergedAt)).toISOString();
  return createMessageContext({
    change: {
      ref: input.landing.changeRef,
      title: input.landing.title,
      changeType: "chore",
    },
    operation: {
      kind: "archive.tag",
      actor: input.actor ?? "archive",
      domain: "landing",
      command: "merge",
      at,
    },
    payload: {
      outcome: input.outcome ?? "created",
      tagName: input.tagName,
      targetSha: input.landing.mergedHeadSha,
    },
    references: {
      changeRef: input.landing.changeRef,
      pullRequest: {
        number: input.requestNumber ?? input.landing.requestNumber ?? 1,
        url: input.landing.requestUrl,
      },
    },
    landing,
    meta: messageMetaOf({
      toolName: input.toolName ?? "",
      toolVersion: input.toolVersion ?? "0.0.0",
    }),
  });
};

/** Render the annotated tag message through the shipped tag-channel template. */
export const renderArchiveTagMessage = (input: ArchiveTagRenderInput): ComposeMessageOutcome =>
  composeMessage({
    context: archiveTagContextOf(input),
    channel: "tag",
  });

/** Map a provider tag outcome to the closed archive outcome vocabulary. */
export const archiveOutcomeKindOf = (
  outcome: ArchiveTagOutcome | ArchiveOutcomeKind,
): ArchiveOutcomeKind => (outcome === "conflict" ? "refused" : outcome);

/** Build the typed archive outcome report from a provider tag result. */
export const archiveOutcomeFromTagResult = (
  result: ArchiveTagResult,
  commitCount?: number,
): ArchiveOutcomeReport => ({
  outcome: archiveOutcomeKindOf(result.outcome),
  tagName: result.tagName,
  targetSha: result.targetSha,
  ...(commitCount === undefined ? {} : { commitCount }),
});

/** The tagger identity with the landing instant as its date. */
export const archiveTaggerAt = (
  tagger: ArchiveTagTagger,
  mergedAt: string,
): ArchiveTagTagger => ({
  name: tagger.name,
  email: tagger.email,
  date: tagger.date ?? mergedAt,
});
