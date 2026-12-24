/**
 * The `closeout` command definition (GH-183 F-1, PIN-17).
 *
 * The handler validates the canonical ref case-sensitively, delegates plan or
 * apply to the injected runtime, and returns data or the classified failure.
 * The shared CLI edge owns rendering and exit projection; the handler never
 * inspects `--json` and performs no source read before grammar validation.
 */
import { renderCloseoutHuman } from "@delivery-os/core";
import type { CloseoutData } from "@delivery-os/core/contracts";
import type { CommandDefinition } from "../index.js";

/** One substituted review round reported additively by the closeout answer (GH-599). */
export type CloseoutReviewSubstitution = {
  readonly round: number;
  readonly role: string;
  readonly seat: string;
  readonly provider: string;
  readonly model: string;
  readonly profile: string;
  readonly substituted: boolean;
  readonly independent: boolean;
  readonly nonIndependent: boolean;
  readonly independentReview: "satisfied" | "unsatisfied";
  readonly replacedSeat?: {
    readonly profile: string;
    readonly seat: string;
    readonly provider: string;
    readonly model: string;
  };
};

type CloseoutDataView = CloseoutData & {
  readonly reviewSubstitutions?: readonly CloseoutReviewSubstitution[];
};

/** The outcome the command runtime returns (shape of `runCloseout`). */
export type CloseoutCommandOutcome =
  | { readonly ok: true; readonly data: CloseoutDataView }
  | {
      readonly ok: false;
      readonly error: {
        readonly kind: string;
        readonly code: string;
        readonly summary?: string;
        /** The narrow trusted-refusal marker a source-named credential refusal sets (GH-410). */
        readonly trustedRefusal?: true;
      };
    };

/** Everything the closeout handler reads, injected at the edge. */
/** The additive measurement operation's report (GH-434 F-9, AC-F9-1). */
export type CloseoutMeasurementReport = {
  readonly outcome: "appended" | "already-present";
  readonly changeFolder: string;
  readonly status: "MEASURED" | "PARTIAL" | "UNAVAILABLE";
  readonly missingSource?: string;
};

export type CloseoutCommandRuntime = {
  plan(input: { readonly workItemRef: string }): Promise<CloseoutCommandOutcome>;
  apply(input: { readonly workItemRef: string }): Promise<CloseoutCommandOutcome>;
  /**
   * The aggregate cost row written at closeout (GH-434 F-9). Absent means the
   * operation is not composed; closeout itself is never blocked by it.
   */
  measurement?: (input: {
    readonly workItemRef: string;
  }) => CloseoutMeasurementReport | Promise<CloseoutMeasurementReport>;
};

const REF_PATTERN = /^[A-Z][A-Z0-9]*-\d+$/;

const reject = (detail: string): { readonly error: unknown } => ({
  error: { kind: "input", code: "input.value.rejected", summary: `closeout: ${detail}` },
});

const isCloseoutData = (value: unknown): value is CloseoutDataView =>
  typeof value === "object" &&
  value !== null &&
  "schemaId" in value &&
  value.schemaId === "delivery.closeout.v1";

/** Build the `closeout` command definition over the injected runtime. */
export const createCloseoutCommandDefinition = (
  runtime: CloseoutCommandRuntime,
): CommandDefinition => ({
  flags: ["--apply"],
  positionals: { max: 2 },
  humanText: (data: unknown): string => (isCloseoutData(data) ? renderCloseoutHuman(data) : ""),
  /**
   * The residue that is the routine, success-shaped outcome (GH-349 AC-F4-3,
   * AC-F4-7): a withheld milestone closure is the normal result whenever the
   * change has no conforming declaration or another attached ticket is open. It
   * still appears in the data; it just never raises the attention exit on its
   * own. Every other residue kind keeps the delivered projection, and a gated
   * failure never reaches this projection at all.
   */
  exitProjection: (data: unknown) =>
    isCloseoutData(data) &&
    data.mode === "applied" &&
    (data.residue ?? []).some((item) => item.kind !== "milestone-sync-withheld")
      ? "attention"
      : "success",
  handler: async (invocation) => {
    if (invocation.positionals.length !== 1) {
      return reject(
        invocation.positionals.length === 0
          ? "missing work item ref"
          : "exactly one work item ref is accepted",
      );
    }
    const workItemRef = invocation.positionals[0];
    if (workItemRef === undefined || !REF_PATTERN.test(workItemRef)) {
      return reject("the work item ref must match <PREFIX>-<digits> exactly");
    }
    const apply = invocation.flags["--apply"] === true;
    const outcome = apply
      ? await runtime.apply({ workItemRef })
      : await runtime.plan({ workItemRef });
    if (!outcome.ok) return { error: outcome.error };
    if (!apply || runtime.measurement === undefined) return { data: outcome.data };
    const measurement = await runtime.measurement({ workItemRef });
    return {
      data: {
        ...(outcome.data as Record<string, unknown>),
        measurement: {
          ...measurement,
          ...(measurement.missingSource === undefined
            ? {}
            : { missingSource: measurement.missingSource }),
        },
      },
    };
  },
});
