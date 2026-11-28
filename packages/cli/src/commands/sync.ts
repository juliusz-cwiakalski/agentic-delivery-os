/**
 * `sync` command — the lane's sync before the pull request (GH-412 F-5, DM-12).
 *
 * Grammar runs first: exactly one positional work-item reference and the one
 * command-specific flag `--check`. A missing, empty, or malformed reference is
 * the delivered `input.value.rejected` before any read, act, or append. The
 * answer is data-bearing: `up-to-date` and `synced` exit 0; `conflicted`,
 * `failed`, and `sync-budget-exhausted` exit 1 with no top-level error identity.
 */
import type { LaneSyncResult } from "@delivery-os/core";
import type { CommandDefinition } from "../index.js";
import { renderSyncText } from "../output/sync-text.js";

/** The injected sync surface runtime; every I/O edge is a port. */
export type SyncCommandRuntime = {
  readonly run: (input: {
    readonly ref: string;
    readonly check: boolean;
  }) => Promise<LaneSyncResult> | LaneSyncResult;
};

const REF_PATTERN = /^[A-Z][A-Z0-9]*-\d+$/;

const failure = (summary: string): { readonly error: Record<string, unknown> } => ({
  error: { kind: "input", code: "input.value.rejected", summary },
});

const exitProjectionFor = (data: unknown): "success" | "user-validation" => {
  if (typeof data !== "object" || data === null) return "success";
  const outcome = (data as { readonly laneSync?: { readonly outcome?: unknown } }).laneSync
    ?.outcome;
  return outcome === "up-to-date" || outcome === "synced" ? "success" : "user-validation";
};

/** Build the sync command definition over the injected runtime. */
export const createSyncCommandDefinition = (runtime: SyncCommandRuntime): CommandDefinition => ({
  positionals: { max: 1 },
  flags: ["--check"],
  humanSuccess: true,
  humanText: (data) => renderSyncText(data),
  exitProjection: (data) => exitProjectionFor(data),
  handler: async ({ positionals, flags }) => {
    const [ref, ...extra] = positionals;
    if (extra.length > 0) return failure(`unexpected argument "${extra[0] as string}"`);
    if (ref === undefined || ref.length === 0) return failure("a work-item reference is required");
    if (!REF_PATTERN.test(ref)) return failure(`"${ref}" is not a work item ref`);
    const check = flags["--check"] !== undefined;
    if (check && flags["--check"] !== true) return failure("--check takes no value");
    const result = await runtime.run({ ref, check });
    if (!result.ok)
      return { error: { kind: result.kind, code: result.code, summary: result.summary } };
    return { data: result.data };
  },
});
