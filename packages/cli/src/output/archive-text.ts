/** Human-text rendering for the `archive` recovery family (GH-546 PH-04-S03). */
import type { ArchiveBackfillData, ArchiveRetryData } from "../commands/archive.js";

const outcomeLine = (entry: {
  readonly changeRef?: string;
  readonly tagName?: string;
  readonly outcome: string;
  readonly reason?: string;
}): string =>
  [
    entry.outcome,
    entry.changeRef ?? "unknown-ref",
    entry.tagName === undefined ? undefined : entry.tagName,
    entry.reason === undefined ? undefined : `reason=${entry.reason}`,
  ]
    .filter((part): part is string => part !== undefined)
    .join(" ");

/** Render one `archive retry` outcome. */
export const renderArchiveRetryText = (data: ArchiveRetryData): string =>
  `${outcomeLine({ ...data.archive, changeRef: data.changeRef })}\n`;

/** Render one `archive backfill` run report. */
export const renderArchiveBackfillText = (data: ArchiveBackfillData): string => {
  const lines = [
    `archive backfill since=${data.since} mode=${data.apply ? "apply" : "dry-run"}`,
    ...data.entries.map((entry) => `  ${outcomeLine(entry)}`),
    `entries=${data.entries.length}${data.truncated ? " truncated=true" : ""}`,
  ];
  return `${lines.join("\n")}\n`;
};
