/**
 * `push` command — the lane's own evidence push (GH-416 F-1..F-4, DM-5).
 *
 * Grammar runs first: exactly one positional work-item reference. The injected
 * runtime performs the one fast-forward act and appends the durable record; a
 * pre-act resolution refusal is the delivered `input.value.rejected` row, and a
 * refused act is a data-bearing answer (exit 1) with no top-level error
 * identity — the delivered lifecycle push-failure shape.
 */
import type { DispatchLanePushResult } from "@delivery-os/core";
import type { CommandDefinition } from "../index.js";
import { renderPushText } from "../output/push-text.js";

/** The runtime answer, carrying optional bounded contextual warnings. */
export type PushCommandRunResult =
  | Extract<DispatchLanePushResult, { readonly kind: "refused" }>
  | (Extract<DispatchLanePushResult, { readonly kind: "answered" }> & {
      readonly warnings?: readonly string[];
    });

/** The injected push surface runtime; every I/O edge is a port. */
export type PushCommandRuntime = {
  readonly run: (ref: string) => Promise<PushCommandRunResult> | PushCommandRunResult;
};

const REF_PATTERN = /^[A-Z][A-Z0-9]*-\d+$/;

const MAX_HUMAN_LINES = 16;
const MAX_HUMAN_BYTES = 2048;
const MAX_LINE_VALUE_CHARS = 240;
const MAX_CHECK_NAMES = 8;
const MAX_CONFLICTS = 8;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const singleLineValue = (value: string): string => {
  const single = value.replace(/[\r\n]+/gu, " ").trim();
  return single.length <= MAX_LINE_VALUE_CHARS
    ? single
    : `${single.slice(0, MAX_LINE_VALUE_CHARS - 1)}…`;
};

const requestLineParts = (request: unknown): string[] => {
  if (!isRecord(request)) return [];
  const parts: string[] = [];
  for (const key of ["entityId", "sourceRef", "targetRef", "sourceHeadSha"] as const) {
    const value = request[key];
    if (typeof value === "string" && value.length > 0) {
      parts.push(`${key}=${singleLineValue(value)}`);
    }
  }
  return parts;
};

const prOutcomeLine = (outcome: unknown): string | undefined => {
  if (!isRecord(outcome) || typeof outcome.kind !== "string") return undefined;
  if (outcome.kind === "create-or-link") {
    const parts: string[] = [];
    for (const key of ["repository", "target", "deliveryBranch", "head"] as const) {
      const value = outcome[key];
      if (typeof value === "string") parts.push(`${key}=${singleLineValue(value)}`);
    }
    return `prOutcome=create-or-link${parts.length === 0 ? "" : ` ${parts.join(" ")}`}`;
  }
  if (outcome.kind === "stale") {
    const parts = [
      ...requestLineParts(outcome.request),
      ...(typeof outcome.head === "string" ? [`head=${singleLineValue(outcome.head)}`] : []),
      "status=stale",
    ];
    return `prOutcome=stale ${parts.join(" ")}`;
  }
  if (outcome.kind === "unknown") {
    const parts = [
      ...(typeof outcome.reason === "string" ? [`reason=${singleLineValue(outcome.reason)}`] : []),
      ...requestLineParts(outcome.request),
    ];
    return `prOutcome=unknown${parts.length === 0 ? "" : ` ${parts.join(" ")}`}`;
  }
  if (outcome.kind === "observed") {
    const parts = [
      ...requestLineParts(outcome.request),
      ...(typeof outcome.head === "string" ? [`head=${singleLineValue(outcome.head)}`] : []),
      ...(typeof outcome.status === "string" ? [`status=${singleLineValue(outcome.status)}`] : []),
    ];
    if (Array.isArray(outcome.failingCheckNames)) {
      const names = outcome.failingCheckNames
        .filter((entry): entry is string => typeof entry === "string")
        .slice(0, MAX_CHECK_NAMES)
        .map((entry) => singleLineValue(entry).slice(0, 80));
      if (names.length > 0) parts.push(`failingCheckNames=${names.join(",")}`);
    }
    return `prOutcome=observed${parts.length === 0 ? "" : ` ${parts.join(" ")}`}`;
  }
  return undefined;
};

const timingDurationText = (value: unknown): string | undefined => {
  if (!isRecord(value) || typeof value.status !== "string") return undefined;
  if (value.status === "measured") {
    if (
      typeof value.fromRecordedAt !== "string" ||
      typeof value.toRecordedAt !== "string" ||
      typeof value.durationMs !== "number" ||
      !Number.isFinite(value.durationMs)
    ) {
      return undefined;
    }
    return `measured from=${singleLineValue(value.fromRecordedAt)} to=${singleLineValue(value.toRecordedAt)} durationMs=${String(value.durationMs)}`;
  }
  if (value.status === "absent" && typeof value.reason === "string") {
    return `absent reason=${singleLineValue(value.reason)}`;
  }
  return undefined;
};

const stringListValue = (value: unknown): string =>
  Array.isArray(value)
    ? value
        .filter((entry): entry is string => typeof entry === "string")
        .map((entry) => singleLineValue(entry))
        .join(",")
    : "";

const conflictLines = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  const lines: string[] = [];
  for (const entry of value.slice(0, MAX_CONFLICTS)) {
    if (!isRecord(entry)) continue;
    const ref = typeof entry.ref === "string" ? singleLineValue(entry.ref) : "";
    lines.push(
      `conflict ref=${ref} verdict=${singleLineValue(String(entry.verdict ?? ""))} class=${singleLineValue(String(entry.conflictClass ?? ""))} lock=${singleLineValue(String(entry.lockClass ?? ""))} reason=${singleLineValue(String(entry.reason ?? ""))} refs=${stringListValue(entry.refs)} paths=${stringListValue(entry.overlappingPaths)} order=${stringListValue(entry.order)}`,
    );
  }
  return lines;
};

const additiveHumanLines = (data: unknown): string[] => {
  if (!isRecord(data)) return [];
  const lines: string[] = [];
  const outcome = prOutcomeLine(data.prOutcome);
  if (outcome !== undefined) lines.push(outcome);
  const timing = data.timing;
  if (isRecord(timing)) {
    for (const key of ["publicationToPrCreation", "ciExecution", "terminalCiToMerge"] as const) {
      const rendered = timingDurationText(timing[key]);
      if (rendered !== undefined) lines.push(`timing.${key}=${rendered}`);
    }
  }
  lines.push(...conflictLines(data.conflicts));
  return lines;
};

/** Append the bounded single-line additive lines within 16 lines and 2 KiB. */
const renderPushHumanText = (data: unknown): string | undefined => {
  const base = renderPushText(data);
  if (base === undefined) return undefined;
  const baseLines = base.trimEnd().split("\n");
  const additive = additiveHumanLines(data);
  if (additive.length === 0) return base;
  const room = Math.max(0, MAX_HUMAN_LINES - baseLines.length);
  let text = `${[...baseLines, ...additive.slice(0, room)].join("\n")}\n`;
  if (Buffer.byteLength(text, "utf8") > MAX_HUMAN_BYTES) {
    while (Buffer.byteLength(text, "utf8") > MAX_HUMAN_BYTES) {
      text = text.slice(0, Math.max(0, text.length - 8));
    }
    text = `${text.trimEnd()}\n`;
  }
  return text;
};

const failure = (summary: string): { readonly error: Record<string, unknown> } => ({
  error: { kind: "input", code: "input.value.rejected", summary },
});

/**
 * The exit class: `0` exactly when the verdict is `pushed` (already-up-to-date
 * included), `1` for a refused act as a data-bearing answer.
 */
const exitProjectionFor = (data: unknown): "success" | "user-validation" => {
  if (typeof data !== "object" || data === null) return "success";
  const lanePush = (data as { readonly lanePush?: { readonly verdict?: unknown } }).lanePush;
  return lanePush?.verdict === "pushed" ? "success" : "user-validation";
};

/** Build the push command definition over the injected runtime. */
export const createPushCommandDefinition = (runtime: PushCommandRuntime): CommandDefinition => ({
  positionals: { max: 1 },
  flags: [],
  humanSuccess: true,
  humanText: (data) => renderPushHumanText(data),
  exitProjection: (data) => exitProjectionFor(data),
  handler: async ({ positionals }) => {
    const [ref, ...extra] = positionals;
    if (extra.length > 0) return failure(`unexpected argument "${extra[0] as string}"`);
    if (ref === undefined || ref.length === 0) return failure("a work-item reference is required");
    if (!REF_PATTERN.test(ref)) return failure(`"${ref}" is not a work item ref`);
    const result = await runtime.run(ref);
    if (result.kind === "refused") return failure(result.detail);
    const warnings = Array.isArray(result.warnings)
      ? result.warnings.filter((entry): entry is string => typeof entry === "string")
      : [];
    return {
      data: result.data,
      ...(warnings.length === 0 ? {} : { warnings }),
    };
  },
});
