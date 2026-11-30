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
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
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

/** The scratch directory, repository-relative (under the git-ignored `tmp/`). */
export const TIMING_DIRECTORY_RELATIVE = "tmp/tmpdir";

/** The one line printed when no `budgetMs` is declared: names the data file and the field. */
export const UNSET_TARGET_NOTE = `target is unset: ${DATA_FILE_RELATIVE} declares no ${BUDGET_FIELD}; a measured battery run supplies the budget`;

/** One child invocation request: the argument vector, the scratch path, the root. */
export type ChildRunInput = {
  readonly arguments: readonly string[];
  readonly timingPath: string;
  readonly root: string;
};

export type ChildRunResult = { readonly code: number };

export type ChildRunner = (input: ChildRunInput) => ChildRunResult | Promise<ChildRunResult>;

/** The wrapper's injectable seams; production wires the real filesystem and child. */
export type RunOptions = {
  readonly root?: string;
  readonly arguments?: readonly string[];
  readonly budgetOverrideMs?: number;
  readonly childRunner?: ChildRunner;
  readonly loadMap?: (path: string) => string | undefined;
  readonly ensureDirectory?: (absolutePath: string) => void;
  readonly writeTimingText?: (absolutePath: string, text: string) => void;
  readonly readTimingText?: (absolutePath: string) => string | undefined;
  readonly write?: (line: string) => void;
  readonly writeDiagnostic?: (line: string) => void;
};

/** The wrapper's outcome: the child's code, the printed table, and any diagnostic. */
export type RunOutcome = {
  readonly exitCode: number;
  readonly table?: string;
  readonly diagnostic?: string;
  readonly childArguments: readonly string[];
};

/** The standalone render command's options. */
export type RenderCommandOptions = {
  readonly root?: string;
  readonly timingsPath?: string;
  readonly budgetOverrideMs?: number;
  readonly loadMap?: (path: string) => string | undefined;
  readonly readTimingText?: (absolutePath: string) => string | undefined;
  readonly write?: (line: string) => void;
  readonly writeDiagnostic?: (line: string) => void;
};

const defaultWrite = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

const defaultWriteDiagnostic = (line: string): void => {
  process.stderr.write(`${line}\n`);
};

const defaultEnsureDirectory = (absolutePath: string): void => {
  mkdirSync(absolutePath, { recursive: true });
};

const defaultWriteTimingText = (absolutePath: string, text: string): void => {
  writeFileSync(absolutePath, text, "utf8");
};

const defaultReadTimingText = (absolutePath: string): string | undefined => {
  try {
    return readFileSync(absolutePath, "utf8");
  } catch {
    return undefined;
  }
};

const defaultLoadMap = (root: string) => (path: string): string | undefined =>
  defaultReadTimingText(resolve(root, path));

const defaultSpawnChild: ChildRunner = (input) => {
  const result = spawnSync("bun", [...input.arguments], { cwd: input.root, stdio: "inherit" });
  return { code: result.status ?? PRE_SPAWN_FAILURE_EXIT_CODE };
};

/** The flags the wrapper owns; a caller may supply neither. */
const ownedTimingFlagOf = (arguments_: readonly string[]): string | undefined =>
  arguments_.find(
    (token) =>
      token === TIMING_FLAGS[0] ||
      token.startsWith(`${TIMING_FLAGS[0]}=`) ||
      token === TIMING_FLAGS[1],
  );

/** The child flags the wrapper refuses to forward (they would bypass or narrow). */
const forbiddenChildFlagOf = (arguments_: readonly string[]): string | undefined =>
  arguments_.find((token) =>
    ["--passWithNoTests", "--filter", "--bail"].some(
      (flag) => token === flag || token.startsWith(`${flag}=`),
    ),
  );

type ReportInput = {
  readonly root: string;
  readonly timingRelative: string;
  readonly mapText: string | undefined;
  readonly budgetOverrideMs: number | undefined;
  readonly childCode: number | undefined;
  readonly readTimingText: (absolutePath: string) => string | undefined;
  readonly write: (line: string) => void;
  readonly writeDiagnostic: (line: string) => void;
};

type ReportOutcome = {
  readonly exitCode: number;
  readonly table?: string;
  readonly diagnostic?: string;
};

/** Render one timing file and report it; never prints a partial table. */
const reportTiming = (input: ReportInput): ReportOutcome => {
  const text = input.readTimingText(resolve(input.root, input.timingRelative));
  const target: TargetBudget =
    input.budgetOverrideMs === undefined
      ? resolveTargetBudget({ mapText: input.mapText })
      : { status: "declared", budgetMs: input.budgetOverrideMs };
  const outcome = renderTiming({
    path: input.timingRelative,
    text,
    target,
    ...(input.childCode === undefined ? {} : { childCode: input.childCode }),
  });
  if (outcome.kind === "refused") {
    const diagnostic = `battery-durations: report unavailable: ${outcome.refusal.detail}`;
    input.writeDiagnostic(diagnostic);
    return {
      exitCode: input.childCode ?? outcome.refusal.exitCode,
      diagnostic,
    };
  }
  input.write(outcome.result.table);
  if (outcome.result.footer === "target unset") input.write(UNSET_TARGET_NOTE);
  return {
    exitCode: input.childCode ?? 0,
    table: outcome.result.table,
  };
};

/**
 * Run the battery once through the timing wrapper.
 *
 * The scratch file is truncated to the canonical empty document before the
 * spawn, exactly one `bun test` child runs with the wrapper's timing flags plus
 * any forwarded positionals, the table is rendered on green and on red, and the
 * exit code is always the child's. A setup failure before the spawn exits with
 * the declared pre-spawn code and prints no table.
 */
export const runBattery = async (options: RunOptions = {}): Promise<RunOutcome> => {
  const root = options.root ?? process.cwd();
  const forwarded = options.arguments ?? [];
  const write = options.write ?? defaultWrite;
  const writeDiagnostic = options.writeDiagnostic ?? defaultWriteDiagnostic;

  const owned = ownedTimingFlagOf(forwarded);
  if (owned !== undefined) {
    const diagnostic = `battery-durations: "${owned}" is owned by the wrapper and cannot be supplied by a caller`;
    writeDiagnostic(diagnostic);
    return { exitCode: PRE_SPAWN_FAILURE_EXIT_CODE, diagnostic, childArguments: [] };
  }
  const forbidden = forbiddenChildFlagOf(forwarded);
  if (forbidden !== undefined) {
    const diagnostic = `battery-durations: "${forbidden}" would bypass or narrow the child and is refused`;
    writeDiagnostic(diagnostic);
    return { exitCode: PRE_SPAWN_FAILURE_EXIT_CODE, diagnostic, childArguments: [] };
  }

  const ensureDirectory = options.ensureDirectory ?? defaultEnsureDirectory;
  const writeTimingText = options.writeTimingText ?? defaultWriteTimingText;
  const timingAbsolute = resolve(root, TIMING_PATH_RELATIVE);
  try {
    ensureDirectory(resolve(root, TIMING_DIRECTORY_RELATIVE));
    writeTimingText(timingAbsolute, EMPTY_TIMING_DOCUMENT);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "an unknown setup error";
    const diagnostic = `battery-durations: could not prepare ${TIMING_PATH_RELATIVE} before the run (${message})`;
    writeDiagnostic(diagnostic);
    return { exitCode: PRE_SPAWN_FAILURE_EXIT_CODE, diagnostic, childArguments: [] };
  }

  const childArguments = [
    "test",
    `${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`,
    TIMING_FLAGS[1],
    ...forwarded,
  ];
  const childRunner = options.childRunner ?? defaultSpawnChild;
  const child = await childRunner({
    arguments: childArguments,
    timingPath: TIMING_PATH_RELATIVE,
    root,
  });
  const mapText = (options.loadMap ?? defaultLoadMap(root))(DATA_FILE_RELATIVE);
  const report = reportTiming({
    root,
    timingRelative: TIMING_PATH_RELATIVE,
    mapText,
    budgetOverrideMs: options.budgetOverrideMs,
    childCode: child.code,
    readTimingText: options.readTimingText ?? defaultReadTimingText,
    write,
    writeDiagnostic,
  });
  return {
    exitCode: child.code,
    childArguments,
    ...(report.table === undefined ? {} : { table: report.table }),
    ...(report.diagnostic === undefined ? {} : { diagnostic: report.diagnostic }),
  };
};

/**
 * Render the table from an existing timing file without running a test.
 *
 * This is the red-battery-after-stop path: no child runs, and a renderable file
 * exits 0; an unrenderable one carries the refusal's non-zero plan.
 */
export const renderBattery = (options: RenderCommandOptions = {}): number => {
  const root = options.root ?? process.cwd();
  const timingRelative = options.timingsPath ?? TIMING_PATH_RELATIVE;
  const mapText = (options.loadMap ?? defaultLoadMap(root))(DATA_FILE_RELATIVE);
  const report = reportTiming({
    root,
    timingRelative,
    mapText,
    budgetOverrideMs: options.budgetOverrideMs,
    childCode: undefined,
    readTimingText: options.readTimingText ?? defaultReadTimingText,
    write: options.write ?? defaultWrite,
    writeDiagnostic: options.writeDiagnostic ?? defaultWriteDiagnostic,
  });
  return report.exitCode;
};

const USAGE = [
  "Usage: bun run scripts/gate/battery-durations.ts <command> [options]",
  "",
  "Commands:",
  "  render   Render the table from an existing timing file (no test run)",
  "",
  "Options:",
  "  --budget <ms>   Display-only target override (positive integer)",
  "  --timings <p>   The timing file to read (render only)",
  "",
].join("\n");

/** Split the display-only `--budget` flag out of a command's arguments. */
const parseBudgetToken = (
  arguments_: readonly string[],
  index: number,
): { readonly ok: true; readonly value: number; readonly next: number } | { readonly ok: false; readonly detail: string } => {
  const parsed = parseBudgetOverride(arguments_[index + 1]);
  if (!parsed.ok) return { ok: false, detail: parsed.detail };
  return { ok: true, value: parsed.budgetMs, next: index + 1 };
};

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
      const parsed = parseBudgetToken(arguments_, index);
      if (!parsed.ok) {
        process.stderr.write(`battery-durations: ${parsed.detail}\n`);
        return PRE_SPAWN_FAILURE_EXIT_CODE;
      }
      budgetOverride = parsed.value;
      index = parsed.next;
      continue;
    }
    process.stderr.write(`battery-durations: unrecognised argument "${String(token)}"\n`);
    return PRE_SPAWN_FAILURE_EXIT_CODE;
  }
  return renderBattery({
    timingsPath: timingPath,
    ...(budgetOverride === undefined ? {} : { budgetOverrideMs: budgetOverride }),
  });
};

const runRunCommand = async (arguments_: readonly string[]): Promise<number> => {
  const forwarded: string[] = [];
  let budgetOverride: number | undefined;
  for (let index = 0; index < arguments_.length; index += 1) {
    const token = arguments_[index];
    if (token === "--budget") {
      const parsed = parseBudgetToken(arguments_, index);
      if (!parsed.ok) {
        process.stderr.write(`battery-durations: ${parsed.detail}\n`);
        return PRE_SPAWN_FAILURE_EXIT_CODE;
      }
      budgetOverride = parsed.value;
      index = parsed.next;
      continue;
    }
    if (token !== undefined) forwarded.push(token);
  }
  const outcome = await runBattery({
    arguments: forwarded,
    ...(budgetOverride === undefined ? {} : { budgetOverrideMs: budgetOverride }),
  });
  return outcome.exitCode;
};

const runCli = async (arguments_: readonly string[]): Promise<number> => {
  const [command, ...rest] = arguments_;
  if (command === undefined || command === "--help") {
    process.stdout.write(USAGE);
    return command === undefined ? PRE_SPAWN_FAILURE_EXIT_CODE : 0;
  }
  if (command === "render") return runRenderCommand(rest);
  if (command === "run") return runRunCommand(rest);
  process.stderr.write(`battery-durations: unknown command "${command}"\n\n${USAGE}`);
  return PRE_SPAWN_FAILURE_EXIT_CODE;
};

if (import.meta.main) {
  process.exitCode = await runCli(process.argv.slice(2));
}

