/**
 * The `spend [--ref <ref>] [--phase <phase>] [--breakdown <field>]
 * [--amplification] [--json]` command definition (GH-236 F-6, PIN-11; GH-291
 * F-5, AC-F5-3).
 *
 * The handler owns the value grammar before any read: a malformed ref shape, an
 * out-of-vocabulary phase, a breakdown value outside the five declared
 * dimensions, a missing value, or an unexpected positional is
 * `input.value.rejected`; an undeclared flag is the shared parser's
 * `fallback.invocation`. The handler performs no stream write and chooses no
 * exit code. `--json` is a global flag the handler never inspects.
 */
import {
  buildSpendChangeReport,
  isSpendChangeBreakdown,
  renderSpendChangeHuman,
  renderSpendHuman,
  spendChangeOutboxMissingSource,
} from "@delivery-os/core";
import {
  type BrandIdentity,
  CANONICAL_PHASE_IDS,
  type PmNotesPhaseId,
  SPEND_BREAKDOWN_FIELDS,
  SPEND_BREAKDOWN_FLAG,
  SPEND_CHANGE_FLAGS,
  SPEND_CHANGE_SCHEMA_ID,
  SPEND_FLAGS,
  SPEND_HUMAN_AMPLIFICATION_FLAG,
  SPEND_MAX_HUMAN_LINES,
  SPEND_WINDOW_EVIDENCE_FLAG,
  SPEND_WINDOW_FROM_FLAG,
  SPEND_WINDOW_THROUGH_FLAG,
  SPEND_WORK_ITEM_REF_PATTERN,
  type SpendBreakdownField,
  type SpendChangeBreakdown,
  type SpendChangeOutboxGap,
  type SpendChangeReport,
  type SpendChangeSelection,
  type SpendCommandRuntime,
  type SpendReport,
  type SpendSelection,
  type SpendTruncation,
  type SpendWindowEvidence,
} from "@delivery-os/core/contracts";
import type { CommandDefinition } from "../index.js";

export type { SpendCommandRuntime } from "@delivery-os/core/contracts";

const REF_PATTERN = new RegExp(SPEND_WORK_ITEM_REF_PATTERN);
const CANONICAL = new Set<string>(CANONICAL_PHASE_IDS);
const BREAKDOWN_FIELDS = new Set<string>(SPEND_BREAKDOWN_FIELDS);

/** Human-emphasis hints: keyed on the returned data object only. */
const HUMAN_AMPLIFICATION: unique symbol = Symbol("spend human amplification hint");
const HUMAN_BREAKDOWN: unique symbol = Symbol("spend human breakdown hint");
const HUMAN_TRUNCATION: unique symbol = Symbol("spend human truncation hint");
type HumanAnnotatedReport = SpendReport & {
  readonly [HUMAN_AMPLIFICATION]?: boolean;
  readonly [HUMAN_BREAKDOWN]?: SpendBreakdownField;
  readonly [HUMAN_TRUNCATION]?: SpendTruncation;
};

const isCanonicalPhase = (value: string): value is PmNotesPhaseId => CANONICAL.has(value);

const isBreakdownField = (value: string): value is SpendBreakdownField =>
  BREAKDOWN_FIELDS.has(value);

const reject = (detail: string): { readonly error: unknown } => ({
  error: { kind: "input", code: "input.value.rejected", summary: `spend: ${detail}` },
});

const unknownFlag = (): { readonly error: unknown } => ({
  error: { kind: "fallback", code: "fallback.invocation" },
});

const isSpendChangeFlag = (token: string): boolean =>
  (SPEND_CHANGE_FLAGS as readonly string[]).includes(token);

/**
 * `spend change` (GH-434 F-8): its own flag grammar, parsed here before any
 * read; an out-of-vocabulary phase or breakdown refuses `input.value.rejected`
 * before the runtime is called, and the delivered `spend` grammar is untouched.
 */
const changeHandler = (
  runtime: SpendCommandRuntime,
  tokens: readonly string[],
): { readonly data?: unknown; readonly error?: unknown } => {
  let ref: string | undefined;
  let phase: PmNotesPhaseId | undefined;
  let by: SpendChangeBreakdown | undefined;
  for (let index = 2; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === undefined) continue;
    if (!isSpendChangeFlag(token)) {
      return token.startsWith("--") ? unknownFlag() : reject(`unexpected positional "${token}"`);
    }
    const value = tokens[index + 1];
    if (value === undefined || value.startsWith("--")) {
      return reject(`missing value for "${token}"`);
    }
    index += 1;
    if (token === "--ref") {
      if (!REF_PATTERN.test(value)) {
        return reject(`invalid ref "${value}"; expected the canonical uppercase shape`);
      }
      ref = value;
      continue;
    }
    if (token === "--phase") {
      if (!isCanonicalPhase(value)) {
        return reject(
          `unknown phase "${value}"; declared phases: ${CANONICAL_PHASE_IDS.join(", ")}`,
        );
      }
      phase = value;
      continue;
    }
    if (!isSpendChangeBreakdown(value)) {
      return reject("unknown breakdown; declared values: role, phase, gate");
    }
    by = value;
  }
  const active = ref ?? runtime.resolveActiveRef().ref;
  if (active === null) {
    return reject("no active change context; pass --ref <ref>");
  }
  if (runtime.change === undefined) {
    return reject("spend change is not composed in this runtime");
  }
  const selection: SpendChangeSelection = {
    workItemRef: active,
    ...(phase === undefined ? {} : { phase }),
    ...(by === undefined ? {} : { breakdown: by }),
  };
  const outcome = runtime.change(selection);
  if (!outcome.ok) return { error: outcome.error };
  return {
    data: buildSpendChangeReport({
      ref: active,
      report: outcome.report,
      join: outcome.join,
      ...(phase === undefined ? {} : { phase }),
      ...(by === undefined ? {} : { breakdown: by }),
      ...(outcome.outbox === undefined ? {} : { outbox: outcome.outbox }),
    }),
  };
};

/**
 * The gap lines the human digest appends (GH-490 AC-09, DEC-07): every pending,
 * dead-lettered and dropped effect identity is spelled, and the closeout cost
 * row is stated PARTIAL with the same identities as its missingSource. The
 * delivered `delivery.spend.v1` report member is never rendered here.
 */
const outboxGapLines = (gap: SpendChangeOutboxGap): string[] => {
  const lines: string[] = [];
  if (gap.pending.length > 0) lines.push(`  pending: ${gap.pending.join(", ")}`);
  if (gap.deadLettered.length > 0) lines.push(`  dead-lettered: ${gap.deadLettered.join(", ")}`);
  if (gap.dropped.length > 0) lines.push(`  dropped: ${gap.dropped.join(", ")}`);
  if (lines.length === 0) return lines;
  const missing = spendChangeOutboxMissingSource(gap);
  return [
    "async outbox gap:",
    ...lines,
    `  cost row: PARTIAL${missing === undefined ? "" : ` missingSource=${missing}`}`,
  ];
};

/** The `spend change` digest with the additive outbox gap section appended. */
const renderSpendChangeWithGap = (report: SpendChangeReport): string => {
  const base = renderSpendChangeHuman(report).replace(/\n+$/u, "");
  if (report.outbox === undefined) return `${base}\n`;
  const gapLines = outboxGapLines(report.outbox);
  if (gapLines.length === 0) return `${base}\n`;
  // The human bound still holds: the delivered tail is cut (its own renderer
  // already truncates from the tail) so the named gap always fits.
  const baseLines = base.split("\n").slice(0, Math.max(2, SPEND_MAX_HUMAN_LINES - gapLines.length));
  return `${[...baseLines, ...gapLines].join("\n")}\n`;
};

/** The selection summary the classified absence names. */
const selectionText = (selection: SpendSelection): string =>
  [
    `ref ${selection.workItemRef}`,
    ...(selection.phase === undefined ? [] : [`phase ${selection.phase}`]),
    ...(selection.breakdown === undefined ? [] : [`breakdown ${selection.breakdown}`]),
  ].join(", ");

const renderFailure = (error: unknown, brand: BrandIdentity): string | undefined => {
  if (typeof error !== "object" || error === null) return undefined;
  const value = error as {
    readonly kind?: unknown;
    readonly code?: unknown;
    readonly summary?: unknown;
    readonly location?: { readonly path?: unknown; readonly record?: unknown };
  };
  if (value.kind === "state" && typeof value.code === "string") {
    const path = typeof value.location?.path === "string" ? value.location.path : "state store";
    const position =
      typeof value.location?.record === "number" ? ` record ${String(value.location.record)}` : "";
    return `${brand.binaryName}: ${value.code} at ${path}${position}\n`;
  }
  if (value.kind === "spend" && typeof value.code === "string") {
    const summary = typeof value.summary === "string" ? value.summary : undefined;
    return summary === undefined ? undefined : `${summary}\n`;
  }
  return undefined;
};

const isWindowEvidence = (data: unknown): data is SpendWindowEvidence =>
  typeof data === "object" &&
  data !== null &&
  typeof (data as { readonly telemetryState?: unknown }).telemetryState === "string" &&
  typeof (data as { readonly from?: unknown }).from === "string" &&
  typeof (data as { readonly through?: unknown }).through === "string" &&
  (data as { readonly tokensByClass?: unknown }).tokensByClass === undefined;

/** The window-evidence human render: the reading, its state, and its scope disclosure. */
const renderWindowEvidence = (data: SpendWindowEvidence, brand: BrandIdentity): string => {
  const count =
    data.telemetryState === "absent"
      ? "count=absent (telemetry absence is never reported as zero)"
      : `billableCalls=${String(data.billableCalls ?? 0)}`;
  const matched = (data.matchedPositions ?? [])
    .map((position: number) => String(position))
    .join(",");
  const excluded = (data.excluded ?? [])
    .map(
      (entry: { readonly position: number; readonly reason: string }) =>
        `${entry.position}:${entry.reason}`,
    )
    .join(",");
  return [
    `${brand.binaryName} spend window evidence`,
    `lane=${data.ref} profile=${data.providerProfile}`,
    `scope: from ${data.from} through ${data.through} (both instants included)`,
    `telemetry=${data.telemetryState} ${count}${data.basis === undefined ? "" : ` basis=${data.basis}`}`,
    `matched=[${matched}] excluded=[${excluded}]`,
  ].join("\n");
};

/** Build the spend command definition over the injected runtime. */
export const createSpendCommandDefinition = (runtime: SpendCommandRuntime): CommandDefinition => ({
  flags: [...SPEND_FLAGS],
  // The handler parses the whole argv itself: the delivered forms keep their
  // exact refusals and `spend change` carries its own subcommand grammar.
  acceptsAnyFlag: true,
  positionals: { max: 8 },
  humanText: (data: unknown, brand: BrandIdentity): string | undefined => {
    if (isWindowEvidence(data)) return renderWindowEvidence(data, brand);
    if (
      typeof data === "object" &&
      data !== null &&
      !Array.isArray(data) &&
      (data as { readonly schemaId?: unknown }).schemaId === SPEND_CHANGE_SCHEMA_ID
    ) {
      return renderSpendChangeWithGap(data as SpendChangeReport);
    }
    const report = data as HumanAnnotatedReport;
    return renderSpendHuman(report, {
      brand,
      amplification: report[HUMAN_AMPLIFICATION] === true,
      ...(report[HUMAN_BREAKDOWN] === undefined ? {} : { breakdown: report[HUMAN_BREAKDOWN] }),
      ...(report[HUMAN_TRUNCATION] === undefined ? {} : { truncation: report[HUMAN_TRUNCATION] }),
    });
  },
  humanFailureText: (error: unknown, brand: BrandIdentity): string | undefined =>
    renderFailure(error, brand),
  handler: async (invocation) => {
    const tokens = invocation.argv;
    if (tokens[1] === "change") return changeHandler(runtime, tokens);
    let ref: string | undefined;
    let phase: PmNotesPhaseId | undefined;
    let breakdown: SpendBreakdownField | undefined;
    let amplification = false;
    let windowEvidence: { readonly from: string; readonly through: string } | undefined;
    for (let index = 1; index < tokens.length; index += 1) {
      const token = tokens[index];
      if (token === undefined) continue;
      if (token === SPEND_HUMAN_AMPLIFICATION_FLAG) {
        amplification = true;
        continue;
      }
      if (token === SPEND_WINDOW_EVIDENCE_FLAG) {
        if (windowEvidence !== undefined) {
          return reject("--window-evidence is declared once");
        }
        windowEvidence = { from: "", through: "" };
        continue;
      }
      if (
        token !== "--ref" &&
        token !== "--phase" &&
        token !== SPEND_BREAKDOWN_FLAG &&
        token !== SPEND_WINDOW_FROM_FLAG &&
        token !== SPEND_WINDOW_THROUGH_FLAG
      ) {
        // An undeclared flag keeps the delivered fallback.invocation identity
        // (now classified in the handler, because the handler owns the grammar);
        // a stray positional stays input.value.rejected.
        if (token.startsWith("--")) return unknownFlag();
        return reject(`unexpected positional "${token}"`);
      }
      const value = tokens[index + 1];
      if (value === undefined || value.startsWith("--")) {
        return reject(`missing value for "${token}"`);
      }
      index += 1;
      if (token === "--ref") {
        if (!REF_PATTERN.test(value)) {
          return reject(`invalid ref "${value}"; expected the canonical uppercase shape`);
        }
        ref = value;
        continue;
      }
      if (token === "--phase") {
        if (!isCanonicalPhase(value)) {
          return reject(
            `unknown phase "${value}"; declared phases: ${CANONICAL_PHASE_IDS.join(", ")}`,
          );
        }
        phase = value;
        continue;
      }
      if (token === SPEND_WINDOW_FROM_FLAG || token === SPEND_WINDOW_THROUGH_FLAG) {
        if (windowEvidence === undefined) {
          return reject(`${token} requires --window-evidence`);
        }
        if (!Number.isFinite(Date.parse(value))) {
          return reject(`invalid instant "${value}"; expected an ISO-8601 instant`);
        }
        windowEvidence =
          token === SPEND_WINDOW_FROM_FLAG
            ? { from: value, through: windowEvidence.through }
            : { from: windowEvidence.from, through: value };
        continue;
      }
      // The breakdown value is validated here, before any record read (AC-F5-3).
      if (!isBreakdownField(value)) {
        return reject(
          `unknown breakdown "${value}"; declared fields: ${SPEND_BREAKDOWN_FIELDS.join(", ")}`,
        );
      }
      breakdown = value;
    }
    let resolvedRef = ref;
    if (resolvedRef === undefined) {
      const active = runtime.resolveActiveRef();
      if (active.ref === null) {
        return reject("no active change context; pass --ref <ref>");
      }
      resolvedRef = active.ref;
    }
    // The window-scoped zero-spend evidence form (GH-294 F-6, DM-5): a
    // separate data shape over the telemetry v2 storage identity, never mixed
    // into the six-key report.
    if (windowEvidence !== undefined) {
      if (runtime.windowEvidence === undefined) {
        return reject("--window-evidence is not composed in this runtime");
      }
      if (windowEvidence.from === "" || windowEvidence.through === "") {
        return reject("--window-evidence requires --from <iso> and --through <iso>");
      }
      const outcome = runtime.windowEvidence({
        ref: resolvedRef,
        from: windowEvidence.from,
        through: windowEvidence.through,
      });
      if (!outcome.ok) return { error: outcome.error };
      return { data: outcome.data };
    }
    const selection: SpendSelection = {
      workItemRef: resolvedRef,
      ...(phase === undefined ? {} : { phase }),
      ...(breakdown === undefined ? {} : { breakdown }),
    };
    const outcome = runtime.report(selection);
    if (!outcome.ok) {
      const error = outcome.error;
      if (error.kind === "spend") {
        return {
          error: {
            kind: "spend",
            code: error.code,
            summary: `spend: no captured harness telemetry for ${selectionText(selection)}`,
          },
        };
      }
      return { error };
    }
    const data: HumanAnnotatedReport = {
      ...outcome.data,
      [HUMAN_AMPLIFICATION]: amplification,
      ...(breakdown === undefined ? {} : { [HUMAN_BREAKDOWN]: breakdown }),
      ...(outcome.truncation === undefined ? {} : { [HUMAN_TRUNCATION]: outcome.truncation }),
    };
    return outcome.warnings === undefined ? { data } : { data, warnings: outcome.warnings };
  },
});
