#!/usr/bin/env bun
/**
 * The gate battery's per-file duration report and selective runner.
 *
 * One battery run prints a per-file duration table from Bun's timing file and
 * the ten slowest files in minutes, with a report-only target resolved from the
 * declared data file. A lane declares the test files its change affects before
 * running anything, and the selective run unions Bun's `--changed` selection
 * with the declared map and fails open to the whole battery.
 *
 * The binding inputs are Bun's timing document (`{version, files}`) and the
 * declared YAML map. Nothing here spawns a second test execution, parses an
 * XML/JUnit report, reads the network, or reads a credential. The renderer
 * reads no clock and produces byte-identical output for a fixed input.
 */
import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";

/** The scratch timing file, repository-relative (under the git-ignored `tmp/`). */
export const TIMING_PATH_RELATIVE = "tmp/tmpdir/gate-battery-timings.json";

/** The one declared data file: the path-prefix-to-suite map plus `budgetMs`. */
export const DATA_FILE_RELATIVE = "scripts/gate/affected-tests.yaml";

/** The two timing flags the wrapper owns; a caller may supply neither. */
export const TIMING_FLAGS = ["--timings", "--update-timings"] as const;

/** The five conditions that fail open to the whole battery (declaration/selection only). */
export const FAIL_OPEN_CONDITIONS = [
  "unplaced-path",
  "absent-map",
  "unparseable-map",
  "unknown-version",
  "unresolvable-base",
] as const;

export type FailOpenCondition = (typeof FAIL_OPEN_CONDITIONS)[number];

/** The canonical empty timing document a wrapper truncates to before a run. */
export const EMPTY_TIMING_DOCUMENT = '{"version":1,"files":{}}';

/** The timing-document version this tool understands. */
export const SUPPORTED_TIMING_VERSION = 1;

/** The exit code a documented pre-spawn failure exits with. */
export const PRE_SPAWN_FAILURE_EXIT_CODE = 2;

/** The field the target budget is read from. */
export const BUDGET_FIELD = "budgetMs" as const;

/** One parsed Bun timing document. */
export type TimingDocument = {
  readonly version: number;
  readonly files: Readonly<Record<string, number>>;
};

/** The refusal classes for the timing-document contract. */
export type TimingRefusalCode =
  | "timing.file-not-found"
  | "timing.unparseable"
  | "timing.top-level-shape"
  | "timing.unknown-version"
  | "timing.files-shape"
  | "timing.value-invalid";

/** A fail-loud refusal naming the observed shape; no table is ever printed for it. */
export type TimingRefusal = {
  readonly kind: "refusal";
  readonly code: TimingRefusalCode;
  readonly detail: string;
  readonly exitCode: number;
};

/** One timing-document source: its repository-relative path and its text, if any. */
export type TimingSource = {
  readonly path: string;
  readonly text: string | undefined;
};

/** The declared target: a positive integer budget in milliseconds. */
export type DeclaredTarget = {
  readonly status: "declared";
  readonly budgetMs: number;
};

/** The unset target: the data file and the field it would be read from. */
export type UnsetTarget = {
  readonly status: "unset";
  readonly dataFile: string;
  readonly field: typeof BUDGET_FIELD;
};

export type TargetBudget = DeclaredTarget | UnsetTarget;

/** One rendered row: rank, path, raw milliseconds, one-decimal minutes, target status. */
export type RenderRow = {
  readonly rank: number;
  readonly path: string;
  readonly rawMs: number;
  readonly minutes: string;
  readonly target: "over" | "ok";
};

/** The minimal pair a comparator sees; injecting one makes the sort shape countable. */
export type RenderComparison = {
  readonly path: string;
  readonly rawMs: number;
};

export type RenderCompare = (left: RenderComparison, right: RenderComparison) => number;

/** The pure renderer input. `target` wins over `budgetMs`; neither means unset. */
export type RenderInput = {
  readonly timing: TimingDocument;
  readonly target?: TargetBudget;
  readonly budgetMs?: number;
  readonly childCode?: number;
  readonly compare?: RenderCompare;
};

/** The pure renderer output: structured rows, the slowest block, the table bytes. */
export type RenderResult = {
  readonly rows: readonly RenderRow[];
  readonly slowest: readonly RenderRow[];
  readonly slowestHeading: string;
  readonly footer: string;
  readonly table: string;
  readonly exitCode: number;
};

/** The rendered-or-refused outcome of rendering one timing source. */
export type RenderOutcome =
  | { readonly kind: "rendered"; readonly result: RenderResult }
  | { readonly kind: "refused"; readonly refusal: TimingRefusal };

/** One validated `--budget` override: display only, never persisted. */
export type BudgetOverride =
  | { readonly ok: true; readonly budgetMs: number }
  | { readonly ok: false; readonly detail: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Name an observed JSON shape without echoing a raw body. */
const describeShape = (value: unknown): string => {
  if (value === null) return "null";
  if (Array.isArray(value)) return "an array";
  if (value === undefined) return "absent";
  return typeof value === "object" ? "an object" : `a ${typeof value}`;
};

/** Render an observed scalar for a diagnostic; never throws. */
const describeValue = (value: unknown): string => {
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return describeShape(value);
};

/**
 * Parse one Bun timing document, purely.
 *
 * Absent text, unparseable JSON, a non-object top level, an unknown `version`,
 * a non-object `files`, and any non-non-negative-integer value are distinct
 * named refusals. Nothing is printed here; the caller decides.
 */
export const parseTimingDocument = (source: TimingSource): TimingDocument | TimingRefusal => {
  if (source.text === undefined) {
    return {
      kind: "refusal",
      code: "timing.file-not-found",
      detail: `the timing file ${source.path} was not found`,
      exitCode: PRE_SPAWN_FAILURE_EXIT_CODE,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(source.text);
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : "an unknown parse error";
    return {
      kind: "refusal",
      code: "timing.unparseable",
      detail: `the timing file ${source.path} is not valid JSON (${reason})`,
      exitCode: PRE_SPAWN_FAILURE_EXIT_CODE,
    };
  }
  if (!isRecord(parsed)) {
    return {
      kind: "refusal",
      code: "timing.top-level-shape",
      detail: `the timing file ${source.path} declares ${describeShape(parsed)} at the top level; an object is required`,
      exitCode: PRE_SPAWN_FAILURE_EXIT_CODE,
    };
  }
  const version = parsed.version;
  if (version !== SUPPORTED_TIMING_VERSION) {
    return {
      kind: "refusal",
      code: "timing.unknown-version",
      detail: `the timing file ${source.path} declares version ${describeValue(version)}; the supported version is ${SUPPORTED_TIMING_VERSION}`,
      exitCode: PRE_SPAWN_FAILURE_EXIT_CODE,
    };
  }
  const files = parsed.files;
  if (!isRecord(files)) {
    return {
      kind: "refusal",
      code: "timing.files-shape",
      detail: `the timing file ${source.path} declares "files" as ${describeShape(files)}; an object is required`,
      exitCode: PRE_SPAWN_FAILURE_EXIT_CODE,
    };
  }
  const validated: Record<string, number> = {};
  for (const [file, value] of Object.entries(files)) {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
      return {
        kind: "refusal",
        code: "timing.value-invalid",
        detail: `the timing file ${source.path} records ${describeValue(value)} for "${file}"; a non-negative integer millisecond count is required`,
        exitCode: PRE_SPAWN_FAILURE_EXIT_CODE,
      };
    }
    validated[file] = value;
  }
  return { version: SUPPORTED_TIMING_VERSION, files: validated };
};

/** Resolve the report-only target from the declared map text, purely. */
export const resolveTargetBudget = (input: {
  readonly mapText?: string | undefined;
}): TargetBudget => {
  const unset: UnsetTarget = {
    status: "unset",
    dataFile: DATA_FILE_RELATIVE,
    field: BUDGET_FIELD,
  };
  if (input.mapText === undefined) return unset;
  let parsed: unknown;
  try {
    parsed = parseYaml(input.mapText);
  } catch {
    return unset;
  }
  if (!isRecord(parsed)) return unset;
  const budget = parsed.budgetMs;
  if (typeof budget !== "number" || !Number.isInteger(budget) || budget <= 0) return unset;
  return { status: "declared", budgetMs: budget };
};

/** Validate one `--budget` override, purely; an invalid value is refused by name. */
export const parseBudgetOverride = (value: string | undefined): BudgetOverride => {
  if (value === undefined) {
    return { ok: false, detail: "--budget requires a positive integer millisecond value" };
  }
  if (!/^\d+$/.test(value) || Number(value) <= 0) {
    return {
      ok: false,
      detail: `--budget must be a positive integer number of milliseconds; observed "${value}"`,
    };
  }
  return { ok: true, budgetMs: Number(value) };
};

/** The deterministic order: raw milliseconds descending, then path ascending. */
export const compareByDurationDescThenPathAsc: RenderCompare = (left, right) => {
  if (left.rawMs !== right.rawMs) return right.rawMs - left.rawMs;
  if (left.path === right.path) return 0;
  return left.path < right.path ? -1 : 1;
};

/** Minutes to exactly one decimal, fixed formatting (no locale, no clock). */
export const formatMinutes = (rawMs: number): string => (rawMs / 60000).toFixed(1);

const RANK_WIDTH = 3;
const PATH_WIDTH = 48;
const MINUTES_WIDTH = 7;
const SLOWEST_LIMIT = 10;

const formatRowLine = (row: RenderRow): string =>
  `${String(row.rank).padStart(RANK_WIDTH)}  ${row.path.padEnd(PATH_WIDTH)}  ${row.minutes.padStart(MINUTES_WIDTH)}  ${row.target}`;

const formatSlowestLine = (row: RenderRow): string =>
  `${String(row.rank).padStart(RANK_WIDTH)}  ${row.path.padEnd(PATH_WIDTH)}  ${row.minutes}m`;

const countLine = (count: number): string =>
  `Per-file test durations (this run: ${String(count)} ${count === 1 ? "file" : "files"})`;

const headerLine = (): string =>
  `${"#".padStart(RANK_WIDTH)}  ${"file".padEnd(PATH_WIDTH)}  ${"minutes".padStart(MINUTES_WIDTH)}  target`;

const slowestHeadingFor = (count: number): string => {
  if (count === 0) return "Slowest files (none recorded)";
  if (count >= SLOWEST_LIMIT) return `Ten slowest files`;
  if (count === 1) return "Slowest file (all 1; fewer than ten)";
  return `Slowest files (all ${String(count)}; fewer than ten)`;
};

const resolveTarget = (input: RenderInput): TargetBudget => {
  if (input.target !== undefined) return input.target;
  if (input.budgetMs !== undefined) return { status: "declared", budgetMs: input.budgetMs };
  return { status: "unset", dataFile: DATA_FILE_RELATIVE, field: BUDGET_FIELD };
};

const footerFor = (target: TargetBudget): string =>
  target.status === "declared" ? `target = ${formatMinutes(target.budgetMs)}m` : "target unset";

/**
 * Render the per-file table, purely.
 *
 * One row per file in the timing document, ordered by raw milliseconds
 * descending then path ascending, minutes to one decimal, and a per-row
 * `over`/`ok` status against the resolved target. With no declared target the
 * footer reads exactly `target unset` and every row is `ok`. No clock, no
 * filesystem, no child, and no exit decision beyond the caller's child code.
 */
export const renderTable = (input: RenderInput): RenderResult => {
  const target = resolveTarget(input);
  const compare = input.compare ?? compareByDurationDescThenPathAsc;
  const budgetMs = target.status === "declared" ? target.budgetMs : undefined;
  const ordered: RenderComparison[] = Object.entries(input.timing.files).map(([path, rawMs]) => ({
    path,
    rawMs,
  }));
  ordered.sort(compare);
  const rows: RenderRow[] = ordered.map((entry, index) => ({
    rank: index + 1,
    path: entry.path,
    rawMs: entry.rawMs,
    minutes: formatMinutes(entry.rawMs),
    target: budgetMs !== undefined && entry.rawMs > budgetMs ? "over" : "ok",
  }));
  const slowest = rows.slice(0, SLOWEST_LIMIT);
  const slowestHeading = slowestHeadingFor(rows.length);
  const lines: string[] = [countLine(rows.length), headerLine()];
  if (rows.length === 0) {
    lines.push("no per-file durations were recorded in the timing file");
  } else {
    for (const row of rows) lines.push(formatRowLine(row));
  }
  lines.push("");
  lines.push(slowestHeading);
  for (const row of slowest) lines.push(formatSlowestLine(row));
  lines.push("");
  const footer = footerFor(target);
  lines.push(footer);
  return {
    rows,
    slowest,
    slowestHeading,
    footer,
    table: lines.join("\n"),
    exitCode: input.childCode ?? 0,
  };
};

/** Parse and render one timing source, purely; a refusal carries a non-zero plan. */
export const renderTiming = (input: {
  readonly path: string;
  readonly text: string | undefined;
  readonly target?: TargetBudget;
  readonly budgetMs?: number;
  readonly childCode?: number;
  readonly compare?: RenderCompare;
}): RenderOutcome => {
  const parsed = parseTimingDocument({ path: input.path, text: input.text });
  if ("kind" in parsed) return { kind: "refused", refusal: parsed };
  return {
    kind: "rendered",
    result: renderTable({
      timing: parsed,
      ...(input.target === undefined ? {} : { target: input.target }),
      ...(input.budgetMs === undefined ? {} : { budgetMs: input.budgetMs }),
      ...(input.childCode === undefined ? {} : { childCode: input.childCode }),
      ...(input.compare === undefined ? {} : { compare: input.compare }),
    }),
  };
};

const USAGE = [
  "Usage: bun run scripts/gate/battery-durations.ts <command> [options]",
  "",
  "Commands:",
  "  render   Render the table from the scratch timing file",
  "",
  "Options:",
  "  --budget <ms>   Display-only target override (positive integer)",
  "  --timings <p>   The timing file to read (render only)",
  "",
].join("\n");

const runRenderCommand = (arguments_: readonly string[]): number => {
  let timingPath = TIMING_PATH_RELATIVE;
  let budgetOverride: number | undefined;
  for (let index = 0; index < arguments_.length; index += 1) {
    const token = arguments_[index];
    if (token === "--timings") {
      const value = arguments_[index + 1];
      if (value === undefined || value.length === 0) {
        process.stderr.write("battery-durations: --timings requires a path\n");
        return PRE_SPAWN_FAILURE_EXIT_CODE;
      }
      timingPath = value;
      index += 1;
      continue;
    }
    if (token === "--budget") {
      const parsed = parseBudgetOverride(arguments_[index + 1]);
      if (!parsed.ok) {
        process.stderr.write(`battery-durations: ${parsed.detail}\n`);
        return PRE_SPAWN_FAILURE_EXIT_CODE;
      }
      budgetOverride = parsed.budgetMs;
      index += 1;
      continue;
    }
    process.stderr.write(`battery-durations: unrecognised argument "${String(token)}"\n`);
    return PRE_SPAWN_FAILURE_EXIT_CODE;
  }
  let text: string | undefined;
  try {
    text = readFileSync(timingPath, "utf8");
  } catch {
    text = undefined;
  }
  const outcome = renderTiming({
    path: timingPath,
    text,
    ...(budgetOverride === undefined ? {} : { budgetMs: budgetOverride }),
  });
  if (outcome.kind === "refused") {
    process.stderr.write(`battery-durations: report unavailable: ${outcome.refusal.detail}\n`);
    return outcome.refusal.exitCode;
  }
  process.stdout.write(`${outcome.result.table}\n`);
  return 0;
};

const runCli = (arguments_: readonly string[]): number => {
  const [command, ...rest] = arguments_;
  if (command === undefined || command === "--help") {
    process.stdout.write(USAGE);
    return command === undefined ? PRE_SPAWN_FAILURE_EXIT_CODE : 0;
  }
  if (command === "render") return runRenderCommand(rest);
  process.stderr.write(`battery-durations: unknown command "${command}"\n\n${USAGE}`);
  return PRE_SPAWN_FAILURE_EXIT_CODE;
};

if (import.meta.main) {
  process.exitCode = runCli(process.argv.slice(2));
}
