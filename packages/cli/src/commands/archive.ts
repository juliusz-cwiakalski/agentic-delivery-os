/**
 * The `archive` command family (GH-546 PH-04-S03, DEC-07).
 *
 * Two bounded recovery verbs over the provider discovery seam and the
 * archive-tag adapter: `archive retry <ref>` completes a failed tag create or
 * read-back on the merged head and never moves an existing tag, and
 * `archive backfill --since <date or ref> [--apply]` plans by default and
 * creates only resolved, parsed, in-range archive tags when `--apply` is set.
 * The handler owns no stream write and chooses no exit code.
 */
import { QUEUE_REF_PATTERN } from "@delivery-os/core/contracts";
import type { CommandDefinition } from "../index.js";
import { renderArchiveBackfillText, renderArchiveRetryText } from "../output/archive-text.js";

const CHANGE_REF_GRAMMAR = new RegExp(QUEUE_REF_PATTERN, "u");

/** One typed archive outcome a recovery verb reports per change. */
export type ArchiveRecoveryEntry = {
  readonly changeRef?: string;
  readonly tagName?: string;
  readonly targetSha?: string;
  readonly outcome: string;
  readonly reason?: string;
  readonly layer?: string;
};

/** The `archive retry` data payload. */
export type ArchiveRetryData = {
  readonly changeRef: string;
  readonly outcome: string;
  readonly tagName?: string;
  readonly targetSha?: string;
  readonly reason?: string;
  readonly archive: ArchiveRecoveryEntry;
};

/** The `archive backfill` data payload. */
export type ArchiveBackfillData = {
  readonly since: string;
  readonly apply: boolean;
  readonly truncated: boolean;
  readonly entries: readonly ArchiveRecoveryEntry[];
};

/** The runtime outcome of one archive recovery verb. */
export type ArchiveCommandOutcome<TData> =
  | { readonly ok: true; readonly data: TData }
  | {
      readonly ok: false;
      readonly kind?: string;
      readonly code: string;
      readonly summary?: string;
    };

/** Everything the archive family needs, injected at the edge. */
export type ArchiveCommandRuntime = {
  readonly retry: (changeRef: string) => Promise<ArchiveCommandOutcome<ArchiveRetryData>>;
  readonly backfill: (input: {
    readonly since: string;
    readonly apply: boolean;
  }) => Promise<ArchiveCommandOutcome<ArchiveBackfillData>>;
};

const invocationFailure = (summary: string) => ({
  ok: false as const,
  error: { kind: "input", code: "input.value.rejected", summary },
});

const failureEnvelope = <T>(outcome: Exclude<ArchiveCommandOutcome<T>, { readonly ok: true }>) => ({
  ok: false as const,
  error: {
    kind: outcome.kind ?? "archive",
    code: outcome.code,
    ...(outcome.summary === undefined ? {} : { summary: outcome.summary }),
  },
});

/** Build the `archive` command definition over the injected runtime. */
export const createArchiveCommandDefinition = (
  runtime: ArchiveCommandRuntime,
): CommandDefinition => ({
  flags: ["--since", "--apply"],
  requiresValue: ["--since"],
  positionals: { max: 2 },
  humanSuccess: true,
  humanText: (data) => {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return undefined;
    if ("entries" in data) return renderArchiveBackfillText(data as ArchiveBackfillData);
    if ("archive" in data) return renderArchiveRetryText(data as ArchiveRetryData);
    return undefined;
  },
  handler: async ({ flags, positionals }) => {
    const verb = positionals[0];
    if (verb === "retry") {
      const ref = positionals[1];
      if (positionals.length !== 2 || ref === undefined || !CHANGE_REF_GRAMMAR.test(ref)) {
        return invocationFailure("archive retry requires: retry <ref>");
      }
      const outcome = await runtime.retry(ref);
      return outcome.ok ? { ok: true, data: outcome.data } : failureEnvelope(outcome);
    }
    if (verb === "backfill") {
      if (positionals.length !== 1) {
        return invocationFailure(
          "archive backfill requires: backfill --since <date or ref> [--apply]",
        );
      }
      const since = flags["--since"];
      if (typeof since !== "string" || since.trim().length === 0) {
        return invocationFailure(
          "archive backfill requires: backfill --since <date or ref> [--apply]",
        );
      }
      const outcome = await runtime.backfill({ since, apply: flags["--apply"] === true });
      return outcome.ok ? { ok: true, data: outcome.data } : failureEnvelope(outcome);
    }
    return invocationFailure(
      "archive supports: retry <ref> and backfill --since <date or ref> [--apply]",
    );
  },
});
