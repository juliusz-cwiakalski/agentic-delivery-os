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
 * declared YAML map. A battery run executes a main `bun test` child over the
 * whole test tree and then one final serial child for the declared wall-clock
 * budget suites; nothing here parses an XML/JUnit report, reads the network, or
 * reads a credential. The renderer reads no clock and produces byte-identical
 * output for a fixed input.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import {
  configureGateSpanRecorder,
  epochNowMs,
  type GateResourceSink,
  type GateResourceSampler,
  type GateSpanHandle,
  type GateSpanIdFactory,
  type GateSpanRecorder,
} from "./resource-spans";

/** The scratch timing file, repository-relative (under the git-ignored `tmp/`). */
export const TIMING_PATH_RELATIVE = "tmp/tmpdir/gate-battery-timings.json";

/**
 * The ordered declared wall-clock budget suites. The main battery child excludes
 * every path in this list and one final serial child runs exactly this list.
 * The order is the declaration and argument order; Bun executes named files in
 * its own sorted order. `tests/behaviour/state-fence-wait.test.ts` stays outside
 * this list as a documented residual and runs in the main child.
 */
export const WALL_CLOCK_BUDGET_SUITES = [
  "tests/conformance/dispatch/dispatch-parity-battery.test.ts",
] as const;

/**
 * The latency suites whose only execution is the dedicated required CI job
 * `ts-wall-clock-budgets`. Every local child excludes this list through
 * `--path-ignore-patterns`, the selective run filters it out of executed and
 * regularRemainder, and the final serial child spawns only
 * WALL_CLOCK_BUDGET_SUITES, so no local battery child discovers or spawns them.
 */
export const DEDICATED_CI_ONLY_SUITES = [
  "tests/behaviour/daemon-foreground-stop-latency.test.ts",
  "tests/behaviour/projects-performance.test.ts",
] as const;

/**
 * The default worker count the non-final battery children run with.
 *
 * The measured smallest wall-time-passing provisional candidate; PH-03
 * validates it at the fixed PH-02 head.
 */
export const DEFAULT_TEST_PARALLEL_WORKERS = 2;

/**
 * The contention-sensitive suites that run in a dedicated serial child after
 * the parallel children and before the final wall-clock child. Every entry is
 * excluded from the non-final children through repeated
 * `--path-ignore-patterns` occurrences and never removed or skipped.
 */
export const PARALLEL_ISOLATED_SUITES = [
  "tests/checks/forbidden-literals.test.ts",
  "tests/checks/privacy-release.test.ts",
  "tests/checks/namespace-gate-binding.test.ts",
] as const;

/** The parallel flag the wrapper owns and injects by default. */
const PARALLEL_FLAG = "--parallel";

/**
 * The three ignore patterns bunfig.toml declares. `--path-ignore-patterns`
 * replaces bunfig's list instead of extending it, so the main child restates
 * them beside the declared wall-clock suite exclusions, one glob per occurrence.
 */
export const BUNFIG_IGNORE_PATTERNS = ["tmp/**", "node_modules/**", "**/dist/**"] as const;

/** The path-ignore flag the main child repeats once per glob. */
export const PATH_IGNORE_PATTERNS_FLAG = "--path-ignore-patterns";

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

/**
 * The exit code a documented pre-spawn failure exits with.
 *
 * On the pre-check arm a `cannot-classify` answer propagates as this code, and
 * a `missing-changeset` answer exits with the pre-check's own code (1), which on
 * that arm also means a gate precondition failed and no test ran.
 */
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
    const reason = (error instanceof Error ? error.message : "an unknown parse error")
      .replace(/\s+/g, " ")
      .trim();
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

/** The pre-check's verdict vocabulary. */
export type PreCheckVerdict = "satisfied" | "missing-changeset" | "cannot-classify";

/** One pre-check answer: the verdict, the code to propagate, and its message. */
export type PreCheckAnswer = {
  readonly verdict: PreCheckVerdict;
  readonly exitCode: 0 | 1 | 2;
  readonly message: string;
};

/** The injectable pre-check seam; production spawns the real entry. */
export type PreCheck = (input: { readonly root: string }) => PreCheckAnswer;

/** The injectable existence seam for the declared wall-clock budget suite paths. */
export type PathExists = (repositoryRelativePath: string) => boolean;

/** The wrapper's injectable seams; production wires the real filesystem and child. */
export type RunOptions = {
  readonly root?: string;
  readonly arguments?: readonly string[];
  readonly isolatedSuites?: readonly string[];
  readonly budgetOverrideMs?: number;
  readonly childRunner?: ChildRunner;
  readonly preCheck?: PreCheck;
  readonly pathExists?: PathExists;
  readonly loadMap?: (path: string) => string | undefined;
  readonly ensureDirectory?: (absolutePath: string) => void;
  readonly writeTimingText?: (absolutePath: string, text: string) => void;
  readonly readTimingText?: (absolutePath: string) => string | undefined;
  readonly write?: (line: string) => void;
  readonly writeDiagnostic?: (line: string) => void;
  readonly resources?: unknown;
  readonly clock?: () => number;
  readonly sink?: GateResourceSink;
  readonly sampler?: GateResourceSampler;
  readonly recorder?: GateSpanRecorder;
  readonly newSpanId?: GateSpanIdFactory;
  readonly changeRef?: string;
  readonly headSha?: string;
  readonly tier?: string;
  readonly gateId?: string;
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

type PreparedBatteryResource = {
  readonly recorder: GateSpanRecorder | undefined;
  readonly clock: () => number;
  readonly changeRef: string;
  readonly gateId: string;
  readonly headSha?: string;
  readonly tier?: string;
};

type ActiveBatteryResource = {
  readonly recorder: GateSpanRecorder;
  readonly clock: () => number;
  readonly changeRef: string;
  readonly gateId: string;
  readonly headSha?: string;
  readonly tier?: string;
  readonly gateHandle: GateSpanHandle | undefined;
};

const readBatteryResourceNow = (clock: () => number): number | undefined => {
  try {
    const now = clock();
    return Number.isFinite(now) ? now : undefined;
  } catch {
    return undefined;
  }
};

const defaultBatteryResourceValues = (root: string): unknown => {
  try {
    const text = readFileSync(resolve(root, ".jaiship/config.yaml"), "utf8");
    return parseYaml(text);
  } catch {
    return {};
  }
};

const prepareBatteryResource = (
  options: {
    readonly root?: string;
    readonly resources?: unknown;
    readonly clock?: () => number;
    readonly sink?: GateResourceSink;
    readonly sampler?: GateResourceSampler;
    readonly recorder?: GateSpanRecorder;
    readonly newSpanId?: GateSpanIdFactory;
    readonly changeRef?: string;
    readonly headSha?: string;
    readonly tier?: string;
    readonly gateId?: string;
  },
  defaultGateId: string,
): { readonly ok: true; readonly prepared: PreparedBatteryResource } | { readonly ok: false; readonly diagnostic: string } => {
  const root = options.root ?? process.cwd();
  const clock = options.clock ?? epochNowMs;
  const setup = configureGateSpanRecorder({
    values: options.resources ?? defaultBatteryResourceValues(root),
    clock,
    cwd: root,
    ...(options.changeRef === undefined ? {} : { changeRef: options.changeRef }),
    productionWiring: options.recorder === undefined,
    ...(options.sink === undefined ? {} : { sink: options.sink }),
    ...(options.sampler === undefined ? {} : { sampler: options.sampler }),
    ...(options.newSpanId === undefined ? {} : { newSpanId: options.newSpanId }),
  });
  if (!setup.ok) {
    return {
      ok: false,
      diagnostic: `battery-durations: ${setup.error.code} at ${setup.error.key}`,
    };
  }
  const recorder = setup.active ? (options.recorder ?? setup.recorder) : undefined;
  return {
    ok: true,
    prepared: {
      recorder,
      clock,
      changeRef: setup.changeRef ?? options.changeRef ?? "unknown-change",
      gateId: options.gateId ?? defaultGateId,
      ...(options.headSha === undefined && setup.headSha === undefined
        ? {}
        : { headSha: options.headSha ?? setup.headSha }),
      ...(options.tier === undefined ? {} : { tier: options.tier }),
    },
  };
};

const startBatteryGate = (
  prepared: PreparedBatteryResource,
): ActiveBatteryResource | undefined => {
  if (prepared.recorder === undefined) return undefined;
  const startedAtMs = readBatteryResourceNow(prepared.clock);
  const gateHandle = prepared.recorder.begin({
    kind: "gate",
    changeRef: prepared.changeRef,
    gateId: prepared.gateId,
    ...(prepared.headSha === undefined ? {} : { headSha: prepared.headSha }),
    ...(prepared.tier === undefined ? {} : { tier: prepared.tier }),
    ...(startedAtMs === undefined ? {} : { startedAtMs }),
  });
  return {
    recorder: prepared.recorder,
    clock: prepared.clock,
    changeRef: prepared.changeRef,
    gateId: prepared.gateId,
    ...(prepared.headSha === undefined ? {} : { headSha: prepared.headSha }),
    ...(prepared.tier === undefined ? {} : { tier: prepared.tier }),
    gateHandle,
  };
};

const finishBatteryGate = (resource: ActiveBatteryResource | undefined): void => {
  if (resource?.gateHandle === undefined) return;
  const endedAtMs = readBatteryResourceNow(resource.clock);
  resource.gateHandle.finish(endedAtMs === undefined ? null : endedAtMs);
};

const runBatteryChild = async (
  resource: ActiveBatteryResource | undefined,
  stepId: string,
  childRunner: ChildRunner,
  input: ChildRunInput,
): Promise<ChildRunResult> => {
  if (resource === undefined) return childRunner(input);
  const startedAtMs = readBatteryResourceNow(resource.clock);
  const stepHandle = resource.recorder.begin({
    kind: "gate-step",
    changeRef: resource.changeRef,
    gateId: resource.gateId,
    ...(resource.headSha === undefined ? {} : { headSha: resource.headSha }),
    ...(resource.tier === undefined ? {} : { tier: resource.tier }),
    ...(resource.gateHandle === undefined
      ? {}
      : { parentSpanId: resource.gateHandle.spanId }),
    stepId,
    ...(startedAtMs === undefined ? {} : { startedAtMs }),
  });
  try {
    const result = await childRunner(input);
    const endedAtMs = readBatteryResourceNow(resource.clock);
    stepHandle?.finish(endedAtMs === undefined ? null : endedAtMs);
    return result;
  } catch (error) {
    stepHandle?.finish(null);
    throw error;
  }
};

/**
 * The main child's repeated path-ignore patterns: bunfig's list, the declared
 * wall-clock budget suites and the dedicated-CI-only suites.
 */
export const wallClockIgnorePatterns = (): readonly string[] => [
  ...BUNFIG_IGNORE_PATTERNS,
  ...WALL_CLOCK_BUDGET_SUITES,
  ...DEDICATED_CI_ONLY_SUITES,
];

/**
 * The ignore patterns every non-final child restates: bunfig's list, the
 * declared wall-clock budget suites, the dedicated-CI-only suites and the
 * declared isolated suites.
 */
export const batteryIgnorePatterns = (
  isolatedSuites: readonly string[] = PARALLEL_ISOLATED_SUITES,
): readonly string[] => [...wallClockIgnorePatterns(), ...isolatedSuites];

const suiteSelectsDeclaredTest = (suite: string, declared: string): boolean => {
  const normalized = suite.endsWith("/") ? suite.slice(0, -1) : suite;
  return (
    normalized.length > 0 &&
    (declared === normalized || declared.startsWith(`${normalized}/`))
  );
};

/**
 * True when a selected suite names a declared wall-clock budget test exactly or
 * is a directory suite containing one (for example `tests/behaviour`).
 */
export const suiteSelectsWallClockBudgetTest = (suite: string, declared: string): boolean =>
  suiteSelectsDeclaredTest(suite, declared);

const selectedDeclaredTests = (
  declaredTests: readonly string[],
  input: {
    readonly mapSuites: readonly string[];
    readonly changedPaths: readonly string[];
    readonly executed: readonly string[];
  },
): readonly string[] =>
  declaredTests.filter((declared) =>
    [...input.mapSuites, ...input.changedPaths, ...input.executed].some((selected) =>
      suiteSelectsDeclaredTest(selected, declared),
    ),
  );

/**
 * The declared wall-clock budget tests selected by the affected-tests map, a
 * diff path or the step-one `--changed` run, in declaration order. A directory
 * suite such as `tests/behaviour` selects every declared test beneath it so the
 * regular step-two child can exclude them and the final serial child can run them.
 */
export const selectedWallClockBudgetTests = (input: {
  readonly mapSuites: readonly string[];
  readonly changedPaths: readonly string[];
  readonly executed: readonly string[];
}): readonly string[] => selectedDeclaredTests(WALL_CLOCK_BUDGET_SUITES, input);

/** The declared isolated suites selected by the map, diff or step-one run. */
export const selectedParallelIsolatedSuites = (input: {
  readonly mapSuites: readonly string[];
  readonly changedPaths: readonly string[];
  readonly executed: readonly string[];
}): readonly string[] => selectedDeclaredTests(PARALLEL_ISOLATED_SUITES, input);

const pathIgnoreArguments = (isolatedSuites: readonly string[]): string[] => [
  ...wallClockIgnorePatterns().map((pattern) => `${PATH_IGNORE_PATTERNS_FLAG}=${pattern}`),
  ...isolatedSuites.map((pattern) => `${PATH_IGNORE_PATTERNS_FLAG}=${pattern}`),
];

const isParallelFlag = (token: string): boolean =>
  token === PARALLEL_FLAG || token.startsWith(`${PARALLEL_FLAG}=`);

const parallelArgumentsFor = (callerArguments: readonly string[]): readonly string[] => {
  const supplied = callerArguments.find(isParallelFlag);
  if (supplied !== undefined) return [supplied];
  return [`${PARALLEL_FLAG}=${String(DEFAULT_TEST_PARALLEL_WORKERS)}`];
};

const withoutParallelTokens = (arguments_: readonly string[]): readonly string[] =>
  arguments_.filter((token) => !isParallelFlag(token));

const positionalTargetsOf = (arguments_: readonly string[]): readonly string[] =>
  arguments_.filter((token) => !token.startsWith("-"));

const isDeclaredIsolatedTarget = (
  target: string,
  isolatedSuites: readonly string[],
): boolean => {
  const normalized = target.endsWith("/") ? target.slice(0, -1) : target;
  return isolatedSuites.some((suite) => suite === normalized);
};

const defaultPathExists = (root: string): PathExists => (repositoryRelativePath) =>
  existsSync(resolve(root, repositoryRelativePath));

const missingDeclaredSuites = (
  suites: readonly string[],
  pathExists: PathExists,
): readonly string[] => suites.filter((suite) => !pathExists(suite));

const missingDeclaredPathDiagnostic = (missing: readonly string[]): string =>
  `battery-durations: declared wall-clock budget suite path(s) missing: ${missing.join(", ")}`;

const missingIsolatedPathDiagnostic = (missing: readonly string[]): string =>
  `battery-durations: declared isolated suite path(s) missing: ${missing.join(", ")}`;

/**
 * The flags the wrapper owns: the two timing flags and `--changed` (which would
 * narrow the whole-tree gate). A caller may supply none of them.
 */
const ownedFlagOf = (arguments_: readonly string[]): string | undefined =>
  arguments_.find(
    (token) =>
      token === TIMING_FLAGS[0] ||
      token.startsWith(`${TIMING_FLAGS[0]}=`) ||
      token === TIMING_FLAGS[1] ||
      token === "--changed" ||
      token.startsWith("--changed="),
  );

/** The child flags the wrapper refuses to forward (they would bypass or narrow). */
const forbiddenChildFlagOf = (arguments_: readonly string[]): string | undefined =>
  arguments_.find((token) =>
    ["--passWithNoTests", "--filter", "--bail", "--shard"].some(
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
 * When a `preCheck` seam is supplied it answers before anything is prepared: a
 * `missing-changeset` or `cannot-classify` answer stops the run with the
 * pre-check's own exit code and message, spawns no child, prints no table, and
 * writes no timing file; on that arm exit 1 also means a gate precondition
 * failed and no test ran, while 2 keeps its meaning for `cannot-classify` and
 * the existing pre-spawn refusals. A `satisfied` answer proceeds to the two
 * children.
 *
 * The scratch file is truncated once to the canonical empty document before the
 * first child. The main `bun test` child runs with the wrapper's timing flags,
 * the bunfig ignore patterns restated as repeated `--path-ignore-patterns`
 * occurrences beside each declared wall-clock budget suite path, plus any
 * forwarded positionals. Before the final serial child spawns, the injectable
 * existence seam verifies every declared suite path exists; a missing path
 * stops the run non-zero naming it without spawning that child. The final child
 * runs `bun test --max-concurrency=1` over exactly the declared suites with the
 * timing flags, so both children's timing rows merge in one file. The table is
 * rendered on green and on red, and once a child has been spawned the exit code
 * is the first non-zero child code. The declared order is observable in the
 * exported declaration, the arguments and the printed line; it is not a claim
 * that Bun executes named files in that order. A pre-spawn stop prints no
 * table. A `satisfied` pre-check's message is also written as a diagnostic, so
 * the gate log records the verdict on both wired surfaces.
 */
export const runBattery = async (options: RunOptions = {}): Promise<RunOutcome> => {
  const root = options.root ?? process.cwd();
  const forwarded = options.arguments ?? [];
  let isolatedSuites = options.isolatedSuites ?? PARALLEL_ISOLATED_SUITES;
  const write = options.write ?? defaultWrite;
  const writeDiagnostic = options.writeDiagnostic ?? defaultWriteDiagnostic;

  const preparedResource = prepareBatteryResource({ ...options, root }, "battery");
  if (!preparedResource.ok) {
    writeDiagnostic(preparedResource.diagnostic);
    return {
      exitCode: PRE_SPAWN_FAILURE_EXIT_CODE,
      diagnostic: preparedResource.diagnostic,
      childArguments: [],
    };
  }

  const owned = ownedFlagOf(forwarded);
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

  if (options.preCheck !== undefined) {
    const answer = options.preCheck({ root });
    if (answer.verdict !== "satisfied") {
      writeDiagnostic(answer.message);
      return { exitCode: answer.exitCode, diagnostic: answer.message, childArguments: [] };
    }
    // The satisfied verdict is recorded, so a gate log distinguishes a
    // satisfied pre-check from one that never ran.
    if (answer.message.length > 0) writeDiagnostic(answer.message);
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

  const gateResource = startBatteryGate(preparedResource.prepared);
  const timingArguments = [`${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`, TIMING_FLAGS[1]];
  const parallelArguments = parallelArgumentsFor(forwarded);
  const forwardedTargets = positionalTargetsOf(forwarded);
  const declaredIsolatedSuites = isolatedSuites;
  const mainTargets = forwardedTargets.filter(
    (target) => !isDeclaredIsolatedTarget(target, declaredIsolatedSuites),
  );
  const mainIsSkipped = forwardedTargets.length > 0 && mainTargets.length === 0;
  const mainForwarded =
    forwardedTargets.length === 0
      ? withoutParallelTokens(forwarded)
      : withoutParallelTokens(forwarded).filter(
          (token) => !isDeclaredIsolatedTarget(token, declaredIsolatedSuites),
        );
  const childArguments = [
    "test",
    ...parallelArguments,
    ...timingArguments,
    ...pathIgnoreArguments(isolatedSuites),
    ...mainForwarded,
  ];
  const baseChildRunner = options.childRunner ?? defaultSpawnChild;
  let nextChildStepId = "main";
  const childRunner: ChildRunner = (input) =>
    runBatteryChild(gateResource, nextChildStepId, baseChildRunner, input);
  let mainChildCode = 0;
  if (!mainIsSkipped) {
    nextChildStepId = "main";
    const mainChild = await childRunner({
      arguments: childArguments,
      timingPath: TIMING_PATH_RELATIVE,
      root,
    });
    mainChildCode = mainChild.code;
  }
  const mainChild = { code: mainChildCode };

  const pathExists = options.pathExists ?? defaultPathExists(root);
  if (forwardedTargets.length > 0) {
    isolatedSuites = selectedDeclaredTests(isolatedSuites, {
      mapSuites: forwardedTargets,
      changedPaths: [],
      executed: [],
    });
  }
  let isolatedChildCode = 0;
  if (isolatedSuites.length > 0) {
    const missingIsolated = missingDeclaredSuites(isolatedSuites, pathExists);
    if (missingIsolated.length > 0) {
      const diagnostic = missingIsolatedPathDiagnostic(missingIsolated);
      writeDiagnostic(diagnostic);
      finishBatteryGate(gateResource);
      return {
        exitCode: mainChild.code !== 0 ? mainChild.code : PRE_SPAWN_FAILURE_EXIT_CODE,
        childArguments,
        diagnostic,
      };
    }
    const isolatedChildArguments = [
      "test",
      "--max-concurrency=1",
      ...timingArguments,
      ...isolatedSuites,
    ];
    nextChildStepId = "isolated";
    const isolatedChild = await childRunner({
      arguments: isolatedChildArguments,
      timingPath: TIMING_PATH_RELATIVE,
      root,
    });
    isolatedChildCode = isolatedChild.code;
  }

  const missing = missingDeclaredSuites(WALL_CLOCK_BUDGET_SUITES, pathExists);
  if (missing.length > 0) {
    const diagnostic = missingDeclaredPathDiagnostic(missing);
    writeDiagnostic(diagnostic);
    finishBatteryGate(gateResource);
    return {
      exitCode:
        mainChild.code !== 0
          ? mainChild.code
          : isolatedChildCode !== 0
            ? isolatedChildCode
            : PRE_SPAWN_FAILURE_EXIT_CODE,
      childArguments,
      diagnostic,
    };
  }

  const finalChildArguments = [
    "test",
    "--max-concurrency=1",
    ...timingArguments,
    ...WALL_CLOCK_BUDGET_SUITES,
  ];
  nextChildStepId = "final";
  const finalChild = await childRunner({
    arguments: finalChildArguments,
    timingPath: TIMING_PATH_RELATIVE,
    root,
  });
  finishBatteryGate(gateResource);
  const exitCode =
    mainChild.code !== 0
      ? mainChild.code
      : isolatedChildCode !== 0
        ? isolatedChildCode
        : finalChild.code;
  write(
    `wall-clock budget suites (declared order, not Bun's sorted execution order): ${WALL_CLOCK_BUDGET_SUITES.join(", ")}`,
  );
  const mapText = (options.loadMap ?? defaultLoadMap(root))(DATA_FILE_RELATIVE);
  const report = reportTiming({
    root,
    timingRelative: TIMING_PATH_RELATIVE,
    mapText,
    budgetOverrideMs: options.budgetOverrideMs,
    childCode: exitCode,
    readTimingText: options.readTimingText ?? defaultReadTimingText,
    write,
    writeDiagnostic,
  });
  return {
    exitCode,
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

/** The selective run's own step-1 timing file, repository-relative. */
export const AFFECTED_TIMING_PATH_RELATIVE = "tmp/tmpdir/gate-battery-affected-timings.json";

/** The declared data file's supported version. */
export const SUPPORTED_MAP_VERSION = 1;

/** One declared path-prefix-to-suite entry. */
export type MapEntry = {
  readonly prefix: string;
  readonly suites: readonly string[];
};

/** The validated declared map. */
export type AffectedMap = {
  readonly version: number;
  readonly budgetMs: number;
  readonly entries: readonly MapEntry[];
};

/** The named refusal classes for the declared map. */
export type MapRefusalCode =
  | "map.absent"
  | "map.unparseable"
  | "map.unknown-version"
  | "map.missing-key"
  | "map.shape";

export type MapRefusal = {
  readonly kind: "refusal";
  readonly code: MapRefusalCode;
  readonly detail: string;
};

/** One map source: its repository-relative path and its text, if any. */
export type MapSource = {
  readonly path: string;
  readonly text: string | undefined;
};

/** One placement: the path, why it was placed, its prefix, and its suites. */
export type Placement = {
  readonly path: string;
  readonly reason: "prefix" | "self-selected";
  readonly prefix: string | null;
  readonly suites: readonly string[];
};

/** The pure resolver's result: placements, unplaced paths, sorted deduped suites. */
export type AffectedResult = {
  readonly placed: readonly Placement[];
  readonly unplaced: readonly string[];
  readonly suites: readonly string[];
};

/** The pure selector planner's result. */
export type SelectionPlan = {
  readonly remainder: readonly string[];
  readonly nothingSelected: boolean;
};

/** One injected local git read: the status and stdout, or undefined when git cannot run. */
export type GitReader = (
  arguments_: readonly string[],
) => { readonly status: number; readonly stdout: string } | undefined;

/** The declaration's injectable seams. */
export type DeclarationOptions = {
  readonly base: string | undefined;
  readonly root?: string;
  readonly git?: GitReader;
  readonly loadMap?: (path: string) => string | undefined;
  readonly write?: (line: string) => void;
  readonly writeDiagnostic?: (line: string) => void;
};

/** The non-printing declaration evaluation the run-affected path reuses. */
export type DeclarationEvaluation = {
  readonly base: string;
  readonly changedPaths: readonly string[];
  readonly affected: readonly string[];
  readonly unplaced: readonly string[];
  readonly failOpen?: FailOpenCondition;
  readonly reason?: string;
};

/** The declaration command's result. */
export type DeclarationResult = {
  readonly exitCode: number;
  readonly changedPaths: readonly string[];
  readonly affected: readonly string[];
  readonly unplaced: readonly string[];
  readonly failOpen?: FailOpenCondition;
};

const isPositiveInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0;

const hasWildcard = (value: string): boolean => /[*?[\]{}]/.test(value);

const isUsablePrefix = (value: string): boolean =>
  value.length > 0 &&
  !value.startsWith("/") &&
  !value.includes("..") &&
  !value.includes("\\") &&
  !hasWildcard(value);

const matchesPrefix = (prefix: string, path: string): boolean => {
  const normalized = prefix.endsWith("/") ? prefix.slice(0, -1) : prefix;
  if (normalized.length === 0) return false;
  return path === normalized || path.startsWith(`${normalized}/`);
};

const sortUnique = (values: readonly string[]): readonly string[] =>
  [...new Set(values)].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

const refusal = (code: MapRefusalCode, detail: string): MapRefusal => ({
  kind: "refusal",
  code,
  detail,
});

/**
 * Load the declared map, purely and fail-loud.
 *
 * Absent text, unparseable YAML, an unknown `version`, a document missing
 * `entries` or `budgetMs`, and a shape violation (a non-array `suites`, a
 * `suites` entry starting with `-` (flag-like), a wildcard or absolute prefix,
 * or a duplicate prefix) are distinct named refusals, so a half-written file
 * never reads as an empty map.
 */
export const loadMap = (source: MapSource): AffectedMap | MapRefusal => {
  if (source.text === undefined) {
    return refusal("map.absent", `the declared map ${source.path} was not found`);
  }
  let parsed: unknown;
  try {
    parsed = parseYaml(source.text);
  } catch (error: unknown) {
    const reason = (error instanceof Error ? error.message : "an unknown parse error")
      .replace(/\s+/g, " ")
      .trim();
    return refusal("map.unparseable", `the declared map ${source.path} is not valid YAML (${reason})`);
  }
  if (!isRecord(parsed)) {
    return refusal(
      "map.shape",
      `the declared map ${source.path} declares ${describeShape(parsed)} at the top level; a mapping is required`,
    );
  }
  const version = parsed.version;
  if (version !== SUPPORTED_MAP_VERSION) {
    return refusal(
      "map.unknown-version",
      `the declared map ${source.path} declares version ${describeValue(version)}; the supported version is ${SUPPORTED_MAP_VERSION}`,
    );
  }
  const budget = parsed.budgetMs;
  if (budget === undefined) {
    return refusal(
      "map.missing-key",
      `the declared map ${source.path} has no "${BUDGET_FIELD}" key; a half-written map is refused`,
    );
  }
  if (!isPositiveInteger(budget)) {
    return refusal(
      "map.shape",
      `the declared map ${source.path} records ${describeValue(budget)} for "${BUDGET_FIELD}"; a positive integer is required`,
    );
  }
  const rawEntries = parsed.entries;
  if (rawEntries === undefined) {
    return refusal(
      "map.missing-key",
      `the declared map ${source.path} has no "entries" key; a half-written map is refused`,
    );
  }
  if (!Array.isArray(rawEntries)) {
    return refusal(
      "map.shape",
      `the declared map ${source.path} declares "entries" as ${describeShape(rawEntries)}; an array is required`,
    );
  }
  const entries: MapEntry[] = [];
  for (const rawEntry of rawEntries) {
    if (!isRecord(rawEntry)) {
      return refusal(
        "map.shape",
        `the declared map ${source.path} carries ${describeShape(rawEntry)} in "entries"; an object is required`,
      );
    }
    const extra = Object.keys(rawEntry).filter((key) => key !== "prefix" && key !== "suites");
    if (extra.length > 0) {
      return refusal(
        "map.shape",
        `the declared map ${source.path} entry ${JSON.stringify(rawEntry.prefix)} carries unexpected key "${extra[0] ?? ""}"`,
      );
    }
    const prefix = rawEntry.prefix;
    if (typeof prefix !== "string" || !isUsablePrefix(prefix)) {
      return refusal(
        "map.shape",
        `the declared map ${source.path} carries the unusable prefix ${describeValue(prefix)}; a repository-relative prefix with no wildcard is required`,
      );
    }
    const suites = rawEntry.suites;
    if (
      !Array.isArray(suites) ||
      suites.some((suite) => typeof suite !== "string" || suite.length === 0)
    ) {
      return refusal(
        "map.shape",
        `the declared map ${source.path} entry "${prefix}" declares "suites" as ${describeShape(suites)}; an array of non-empty strings is required`,
      );
    }
    const stringSuites: string[] = suites.filter(
      (suite): suite is string => typeof suite === "string",
    );
    const flagLike = stringSuites.find((suite) => suite.startsWith("-"));
    if (flagLike !== undefined) {
      return refusal(
        "map.shape",
        `the declared map ${source.path} entry "${prefix}" carries the flag-like suite ${describeValue(flagLike)}; a suite filter may not start with "-"`,
      );
    }
    entries.push({ prefix, suites: stringSuites });
  }
  const prefixes = entries.map((entry) => entry.prefix);
  for (const prefix of prefixes) {
    if (prefixes.filter((candidate) => candidate === prefix).length > 1) {
      return refusal(
        "map.shape",
        `the declared map ${source.path} declares the prefix "${prefix}" more than once`,
      );
    }
  }
  return { version: SUPPORTED_MAP_VERSION, budgetMs: budget, entries };
};

/**
 * Place changed paths against the declared map, purely.
 *
 * A changed `*.test.ts` file self-selects before the prefix lookup, so editing a
 * test file always runs that file without a broad `tests/` entry. Every other
 * path is placed by the longest matching prefix; a path with no match is
 * unplaced. `suites: []` is a placement, not a gap. The suite set is sorted and
 * deduplicated, so the result is independent of the map's entry order.
 */
export const resolveAffected = (input: {
  readonly changedPaths: readonly string[];
  readonly entries: readonly MapEntry[];
}): AffectedResult => {
  const placed: Placement[] = [];
  const unplaced: string[] = [];
  const suites: string[] = [];
  for (const path of input.changedPaths) {
    if (path.endsWith(".test.ts")) {
      placed.push({ path, reason: "self-selected", prefix: null, suites: [path] });
      suites.push(path);
      continue;
    }
    let best: MapEntry | undefined;
    for (const entry of input.entries) {
      if (!matchesPrefix(entry.prefix, path)) continue;
      if (best === undefined || entry.prefix.length > best.prefix.length) best = entry;
    }
    if (best === undefined) {
      unplaced.push(path);
      continue;
    }
    placed.push({ path, reason: "prefix", prefix: best.prefix, suites: best.suites });
    suites.push(...best.suites);
  }
  return { placed, unplaced, suites: sortUnique(suites) };
};

/** Plan the union selection: the declared remainder and the both-empty flag. */
export const planSelection = (input: {
  readonly declared: readonly string[];
  readonly executed: readonly string[];
}): SelectionPlan => {
  const executed = new Set(input.executed);
  const remainder = sortUnique(input.declared.filter((suite) => !executed.has(suite)));
  return {
    remainder,
    nothingSelected: remainder.length === 0 && input.executed.length === 0,
  };
};

const parseNameOnly = (stdout: string): string[] =>
  stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

const defaultGitReader: GitReader = (arguments_) => {
  const result = spawnSync("git", [...arguments_], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  if (result.error !== undefined) return undefined;
  return { status: result.status ?? 0, stdout: result.stdout ?? "" };
};

const mapRefusalToCondition = (code: MapRefusalCode): FailOpenCondition => {
  if (code === "map.absent") return "absent-map";
  if (code === "map.unknown-version") return "unknown-version";
  return "unparseable-map";
};

/** Read the changed paths and place them; never prints and never runs a test. */
export const evaluateDeclaration = (options: DeclarationOptions): DeclarationEvaluation => {
  const base = options.base;
  if (base === undefined || base.length === 0) {
    return {
      base: "",
      changedPaths: [],
      affected: [],
      unplaced: [],
      failOpen: "unresolvable-base",
      reason: "the declaration requires --base <ref>",
    };
  }
  const root = options.root ?? process.cwd();
  const git = options.git ?? defaultGitReader;
  const committed = git(["diff", "--name-only", `${base}...HEAD`]);
  if (committed === undefined || committed.status !== 0) {
    const status = committed === undefined ? "unavailable" : String(committed.status);
    return {
      base,
      changedPaths: [],
      affected: [],
      unplaced: [],
      failOpen: "unresolvable-base",
      reason: `the base "${base}" could not be resolved by git (status ${status})`,
    };
  }
  const working = git(["diff", "--name-only", base]);
  if (working === undefined || working.status !== 0) {
    const status = working === undefined ? "unavailable" : String(working.status);
    return {
      base,
      changedPaths: [],
      affected: [],
      unplaced: [],
      failOpen: "unresolvable-base",
      reason: `the base "${base}" could not be resolved for the working tree by git (status ${status})`,
    };
  }
  const changedPaths = [
    ...new Set([...parseNameOnly(committed.stdout), ...parseNameOnly(working.stdout)]),
  ];
  const mapText = (options.loadMap ?? defaultLoadMap(root))(DATA_FILE_RELATIVE);
  const loaded = loadMap({ path: DATA_FILE_RELATIVE, text: mapText });
  if ("kind" in loaded) {
    return {
      base,
      changedPaths,
      affected: [],
      unplaced: [],
      failOpen: mapRefusalToCondition(loaded.code),
      reason: loaded.detail,
    };
  }
  const resolved = resolveAffected({ changedPaths, entries: loaded.entries });
  if (resolved.unplaced.length > 0) {
    return {
      base,
      changedPaths,
      affected: resolved.suites,
      unplaced: resolved.unplaced,
      failOpen: "unplaced-path",
      reason: `the changed path(s) ${resolved.unplaced.join(", ")} are not placed by ${DATA_FILE_RELATIVE}`,
    };
  }
  return {
    base,
    changedPaths,
    affected: resolved.suites,
    unplaced: [],
    ...(resolved.suites.length === 0
      ? { reason: "every changed path is placed by an entry with no bun suite" }
      : {}),
  };
};

const printDeclaration = (
  evaluation: DeclarationEvaluation,
  write: (line: string) => void,
): void => {
  write(`base: ${evaluation.base}`);
  if (evaluation.changedPaths.length > 0) {
    write(`changed paths (${String(evaluation.changedPaths.length)}):`);
    for (const path of evaluation.changedPaths) write(`  ${path}`);
  }
  if (evaluation.affected.length > 0) {
    write(`affected test files (${String(evaluation.affected.length)}):`);
    for (const suite of evaluation.affected) write(`  ${suite}`);
  }
  if (evaluation.unplaced.length > 0) {
    write(`unplaced paths (${String(evaluation.unplaced.length)}):`);
    for (const path of evaluation.unplaced) write(`  ${path}`);
  }
};

/**
 * The `affected` declaration: print the changed paths and their affected test
 * files before any test runs. It executes no test and exits 0 on a declaration or
 * a fail-open announcement; a malformed invocation is the caller's exit 2.
 */
export const declareAffected = (options: DeclarationOptions): DeclarationResult => {
  const write = options.write ?? defaultWrite;
  const writeDiagnostic = options.writeDiagnostic ?? defaultWriteDiagnostic;
  if (options.base === undefined || options.base.length === 0) {
    writeDiagnostic("battery-durations: the declaration requires --base <ref>");
    return { exitCode: PRE_SPAWN_FAILURE_EXIT_CODE, changedPaths: [], affected: [], unplaced: [] };
  }
  if (options.base.startsWith("-")) {
    writeDiagnostic(
      `battery-durations: the --base value "${options.base}" is not a usable base reference`,
    );
    return { exitCode: PRE_SPAWN_FAILURE_EXIT_CODE, changedPaths: [], affected: [], unplaced: [] };
  }
  const evaluation = evaluateDeclaration(options);
  if (evaluation.failOpen === "unresolvable-base") {
    write(`whole battery will run: ${evaluation.reason ?? "the base could not be resolved"}`);
    return {
      exitCode: 0,
      changedPaths: [],
      affected: [],
      unplaced: [],
      failOpen: evaluation.failOpen,
    };
  }
  if (evaluation.failOpen !== undefined && evaluation.failOpen !== "unplaced-path") {
    write(`whole battery will run: ${evaluation.reason ?? String(evaluation.failOpen)}`);
    return {
      exitCode: 0,
      changedPaths: evaluation.changedPaths,
      affected: [],
      unplaced: [],
      failOpen: evaluation.failOpen,
    };
  }
  printDeclaration(evaluation, write);
  if (evaluation.failOpen === "unplaced-path") {
    write(`whole battery will run: ${evaluation.reason ?? "the changed paths are not placed"}`);
    return {
      exitCode: 0,
      changedPaths: evaluation.changedPaths,
      affected: evaluation.affected,
      unplaced: evaluation.unplaced,
      failOpen: evaluation.failOpen,
    };
  }
  if (evaluation.affected.length === 0) {
    write(
      `no test file affected: ${evaluation.reason ?? "every changed path is placed by an entry with no bun suite"}`,
    );
  }
  return {
    exitCode: 0,
    changedPaths: evaluation.changedPaths,
    affected: evaluation.affected,
    unplaced: evaluation.unplaced,
  };
};

/** The selective run's injectable seams and outcome. */
export type SelectiveRunOptions = {
  readonly base: string | undefined;
  readonly root?: string;
  readonly arguments?: readonly string[];
  readonly isolatedSuites?: readonly string[];
  readonly git?: GitReader;
  readonly loadMap?: (path: string) => string | undefined;
  readonly childRunner?: ChildRunner;
  readonly pathExists?: PathExists;
  readonly preCheck?: PreCheck;
  readonly ensureDirectory?: (absolutePath: string) => void;
  readonly writeTimingText?: (absolutePath: string, text: string) => void;
  readonly readTimingText?: (absolutePath: string) => string | undefined;
  readonly write?: (line: string) => void;
  readonly writeDiagnostic?: (line: string) => void;
  readonly resources?: unknown;
  readonly clock?: () => number;
  readonly sink?: GateResourceSink;
  readonly sampler?: GateResourceSampler;
  readonly recorder?: GateSpanRecorder;
  readonly newSpanId?: GateSpanIdFactory;
  readonly changeRef?: string;
  readonly headSha?: string;
  readonly tier?: string;
  readonly gateId?: string;
};

export type SelectiveRunOutcome = {
  readonly exitCode: number;
  readonly failOpen?: FailOpenCondition;
  readonly executed: readonly string[];
  readonly remainder: readonly string[];
  readonly invocations: readonly (readonly string[])[];
};

const TIMING_FLAG_PREFIX = `${TIMING_FLAGS[0]}=`;

const readExecutedSuites = (
  text: string | undefined,
): { readonly readable: boolean; readonly suites: readonly string[] } => {
  if (text === undefined) return { readable: false, suites: [] };
  const parsed = parseTimingDocument({ path: AFFECTED_TIMING_PATH_RELATIVE, text });
  if ("kind" in parsed) return { readable: false, suites: [] };
  return { readable: true, suites: Object.keys(parsed.files).sort() };
};

/**
 * The selective iteration run: declare, then run `--changed` and the declared
 * remainder. Any of the five fail-open conditions runs the whole battery with its
 * reason printed; a run that executes nothing says `nothing selected` and exits
 * 0, never claiming a pass.
 */
export const runAffected = async (options: SelectiveRunOptions): Promise<SelectiveRunOutcome> => {
  const root = options.root ?? process.cwd();
  const forwarded = options.arguments ?? [];
  const parallelArguments = parallelArgumentsFor(forwarded);
  const isolatedSuites = options.isolatedSuites ?? PARALLEL_ISOLATED_SUITES;
  const write = options.write ?? defaultWrite;
  const writeDiagnostic = options.writeDiagnostic ?? defaultWriteDiagnostic;
  if (options.base === undefined || options.base.length === 0) {
    writeDiagnostic("battery-durations: the selective run requires --base <ref>");
    return { exitCode: PRE_SPAWN_FAILURE_EXIT_CODE, executed: [], remainder: [], invocations: [] };
  }
  if (options.base.startsWith("-")) {
    writeDiagnostic(
      `battery-durations: the --base value "${options.base}" is not a usable base reference`,
    );
    return { exitCode: PRE_SPAWN_FAILURE_EXIT_CODE, executed: [], remainder: [], invocations: [] };
  }
  const base = options.base;
  const ensureDirectory = options.ensureDirectory ?? defaultEnsureDirectory;
  const writeTimingText = options.writeTimingText ?? defaultWriteTimingText;
  const readTimingText = options.readTimingText ?? defaultReadTimingText;
  const baseChildRunner = options.childRunner ?? defaultSpawnChild;
  const invocations: string[][] = [];
  let activeGateResource: ActiveBatteryResource | undefined;
  let nextChildStepId = "changed";
  const childRunner: ChildRunner = (input) =>
    runBatteryChild(activeGateResource, nextChildStepId, baseChildRunner, input);
  const preparedResource = prepareBatteryResource({ ...options, root }, "battery");
  if (!preparedResource.ok) {
    writeDiagnostic(preparedResource.diagnostic);
    return {
      exitCode: PRE_SPAWN_FAILURE_EXIT_CODE,
      executed: [],
      remainder: [],
      invocations: [],
    };
  }

  if (options.preCheck !== undefined) {
    const answer = options.preCheck({ root });
    if (answer.verdict !== "satisfied") {
      writeDiagnostic(answer.message);
      return { exitCode: answer.exitCode, executed: [], remainder: [], invocations };
    }
    if (answer.message.length > 0) writeDiagnostic(answer.message);
  }

  const evaluation = evaluateDeclaration({ ...options, base });
  const runWholeBattery = async (reason: string): Promise<SelectiveRunOutcome> => {
    write(`whole battery will run: ${reason}`);
    const timingAbsolute = resolve(root, TIMING_PATH_RELATIVE);
    try {
      ensureDirectory(resolve(root, TIMING_DIRECTORY_RELATIVE));
      writeTimingText(timingAbsolute, EMPTY_TIMING_DOCUMENT);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "an unknown setup error";
      const diagnostic = `battery-durations: could not prepare ${TIMING_PATH_RELATIVE} before the run (${message})`;
      writeDiagnostic(diagnostic);
      return { exitCode: PRE_SPAWN_FAILURE_EXIT_CODE, executed: [], remainder: [], invocations };
    }
    const gateResource = startBatteryGate(preparedResource.prepared);
    activeGateResource = gateResource;
    const timingArguments = [`${TIMING_FLAGS[0]}=${TIMING_PATH_RELATIVE}`, TIMING_FLAGS[1]];
    const childArguments = [
      "test",
      ...parallelArguments,
      ...timingArguments,
      ...pathIgnoreArguments(isolatedSuites),
    ];
    invocations.push([...childArguments]);
    nextChildStepId = "main";
    const mainChild = await childRunner({
      arguments: childArguments,
      timingPath: TIMING_PATH_RELATIVE,
      root,
    });
    const pathExists = options.pathExists ?? defaultPathExists(root);
    let isolatedChildCode = 0;
    if (isolatedSuites.length > 0) {
      const missingIsolated = missingDeclaredSuites(isolatedSuites, pathExists);
      if (missingIsolated.length > 0) {
        const diagnostic = missingIsolatedPathDiagnostic(missingIsolated);
        writeDiagnostic(diagnostic);
        finishBatteryGate(gateResource);
        return {
          exitCode: mainChild.code !== 0 ? mainChild.code : PRE_SPAWN_FAILURE_EXIT_CODE,
          ...(evaluation.failOpen === undefined ? {} : { failOpen: evaluation.failOpen }),
          executed: [],
          remainder: [],
          invocations,
        };
      }
      const isolatedChildArguments = [
        "test",
        "--max-concurrency=1",
        ...timingArguments,
        ...isolatedSuites,
      ];
      invocations.push([...isolatedChildArguments]);
      nextChildStepId = "isolated";
      const isolatedChild = await childRunner({
        arguments: isolatedChildArguments,
        timingPath: TIMING_PATH_RELATIVE,
        root,
      });
      isolatedChildCode = isolatedChild.code;
    }
    const missing = missingDeclaredSuites(WALL_CLOCK_BUDGET_SUITES, pathExists);
    if (missing.length > 0) {
      const diagnostic = missingDeclaredPathDiagnostic(missing);
      writeDiagnostic(diagnostic);
      finishBatteryGate(gateResource);
      return {
        exitCode:
          mainChild.code !== 0
            ? mainChild.code
            : isolatedChildCode !== 0
              ? isolatedChildCode
              : PRE_SPAWN_FAILURE_EXIT_CODE,
        ...(evaluation.failOpen === undefined ? {} : { failOpen: evaluation.failOpen }),
        executed: [],
        remainder: [],
        invocations,
      };
    }
    const finalChildArguments = [
      "test",
      "--max-concurrency=1",
      ...timingArguments,
      ...WALL_CLOCK_BUDGET_SUITES,
    ];
    invocations.push([...finalChildArguments]);
    nextChildStepId = "final";
    const finalChild = await childRunner({
      arguments: finalChildArguments,
      timingPath: TIMING_PATH_RELATIVE,
      root,
    });
    finishBatteryGate(gateResource);
    const exitCode =
      mainChild.code !== 0
        ? mainChild.code
        : isolatedChildCode !== 0
          ? isolatedChildCode
          : finalChild.code;
    write(
      `wall-clock budget suites (declared order, not Bun's sorted execution order): ${WALL_CLOCK_BUDGET_SUITES.join(", ")}`,
    );
    reportTiming({
      root,
      timingRelative: TIMING_PATH_RELATIVE,
      mapText: (options.loadMap ?? defaultLoadMap(root))(DATA_FILE_RELATIVE),
      budgetOverrideMs: undefined,
      childCode: exitCode,
      readTimingText,
      write,
      writeDiagnostic,
    });
    return {
      exitCode,
      ...(evaluation.failOpen === undefined ? {} : { failOpen: evaluation.failOpen }),
      executed: [],
      remainder: [],
      invocations,
    };
  };

  if (evaluation.failOpen !== undefined) {
    return runWholeBattery(evaluation.reason ?? String(evaluation.failOpen));
  }

  const declared = evaluation.affected;
  const stepOneAbsolute = resolve(root, AFFECTED_TIMING_PATH_RELATIVE);
  try {
    ensureDirectory(resolve(root, TIMING_DIRECTORY_RELATIVE));
    writeTimingText(stepOneAbsolute, EMPTY_TIMING_DOCUMENT);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "an unknown setup error";
    writeDiagnostic(
      `battery-durations: could not prepare ${AFFECTED_TIMING_PATH_RELATIVE} before the run (${message})`,
    );
    return { exitCode: PRE_SPAWN_FAILURE_EXIT_CODE, executed: [], remainder: [], invocations };
  }
  const gateResource = startBatteryGate(preparedResource.prepared);
  activeGateResource = gateResource;
  const stepOneArguments = [
    "test",
    ...parallelArguments,
    `--changed=${base}`,
    `${TIMING_FLAG_PREFIX}${AFFECTED_TIMING_PATH_RELATIVE}`,
    TIMING_FLAGS[1],
    ...pathIgnoreArguments(isolatedSuites),
  ];
  invocations.push([...stepOneArguments]);
  nextChildStepId = "changed";
  const stepOne = await childRunner({
    arguments: stepOneArguments,
    timingPath: AFFECTED_TIMING_PATH_RELATIVE,
    root,
  });

  const executedReport = readExecutedSuites(readTimingText(stepOneAbsolute));
  const executed = executedReport.readable
    ? executedReport.suites.filter(
        (suite) =>
          !(WALL_CLOCK_BUDGET_SUITES as readonly string[]).includes(suite) &&
          !(DEDICATED_CI_ONLY_SUITES as readonly string[]).includes(suite) &&
          !isolatedSuites.includes(suite),
      )
    : [];
  const plan = planSelection({ declared, executed });

  if (executedReport.readable && executed.length > 0) {
    reportTiming({
      root,
      timingRelative: AFFECTED_TIMING_PATH_RELATIVE,
      mapText: (options.loadMap ?? defaultLoadMap(root))(DATA_FILE_RELATIVE),
      budgetOverrideMs: undefined,
      childCode: stepOne.code,
      readTimingText,
      write,
      writeDiagnostic,
    });
  }

  if (plan.nothingSelected) {
    write(`nothing selected: no test file is affected by the change against ${base}`);
    write("the full pnpm check is the gate");
    finishBatteryGate(gateResource);
    return { exitCode: 0, executed, remainder: [], invocations };
  }

  write(`executed via --changed (${String(executed.length)}):`);
  for (const suite of executed) write(`  ${suite}`);
  if (!executedReport.readable) {
    write(
      `the step-1 timing report at ${AFFECTED_TIMING_PATH_RELATIVE} was unreadable; the whole declared set runs`,
    );
  } else if (executed.length === 0) {
    write("--changed selected nothing; the declared remainder supplies the suites");
  }
  write(`declared remainder (${String(plan.remainder.length)}):`);
  for (const suite of plan.remainder) write(`  ${suite}`);

  const budgetRemainder = selectedWallClockBudgetTests({
    mapSuites: declared,
    changedPaths: evaluation.changedPaths,
    executed: executedReport.readable ? executedReport.suites : [],
  });
  const regularRemainder = plan.remainder.filter(
    (suite) =>
      !(WALL_CLOCK_BUDGET_SUITES as readonly string[]).includes(suite) &&
      !(DEDICATED_CI_ONLY_SUITES as readonly string[]).includes(suite) &&
      !isolatedSuites.includes(suite),
  );

  let stepTwoCode = 0;
  if (regularRemainder.length > 0) {
    const stepTwoArguments = [
      "test",
      ...parallelArguments,
      ...pathIgnoreArguments(isolatedSuites),
      ...regularRemainder,
    ];
    invocations.push([...stepTwoArguments]);
    nextChildStepId = "remainder";
    const stepTwo = await childRunner({
      arguments: stepTwoArguments,
      timingPath: AFFECTED_TIMING_PATH_RELATIVE,
      root,
    });
    stepTwoCode = stepTwo.code;
  }

  const isolatedRemainder = selectedDeclaredTests(isolatedSuites, {
    mapSuites: declared,
    changedPaths: evaluation.changedPaths,
    executed: executedReport.readable ? executedReport.suites : [],
  });
  let isolatedCode = 0;
  if (isolatedRemainder.length > 0) {
    const pathExists = options.pathExists ?? defaultPathExists(root);
    const missingIsolated = missingDeclaredSuites(isolatedRemainder, pathExists);
    if (missingIsolated.length > 0) {
      const diagnostic = missingIsolatedPathDiagnostic(missingIsolated);
      writeDiagnostic(diagnostic);
      const failureCode =
        stepOne.code !== 0
          ? stepOne.code
          : stepTwoCode !== 0
            ? stepTwoCode
            : PRE_SPAWN_FAILURE_EXIT_CODE;
      finishBatteryGate(gateResource);
      return { exitCode: failureCode, executed, remainder: plan.remainder, invocations };
    }
    const isolatedArguments = [
      "test",
      "--max-concurrency=1",
      `${TIMING_FLAG_PREFIX}${AFFECTED_TIMING_PATH_RELATIVE}`,
      TIMING_FLAGS[1],
      ...isolatedRemainder,
    ];
    invocations.push([...isolatedArguments]);
    nextChildStepId = "isolated";
    const isolatedChild = await childRunner({
      arguments: isolatedArguments,
      timingPath: AFFECTED_TIMING_PATH_RELATIVE,
      root,
    });
    isolatedCode = isolatedChild.code;
  }

  let finalCode = 0;
  if (budgetRemainder.length > 0) {
    const pathExists = options.pathExists ?? defaultPathExists(root);
    const missing = missingDeclaredSuites(budgetRemainder, pathExists);
    if (missing.length > 0) {
      const diagnostic = missingDeclaredPathDiagnostic(missing);
      writeDiagnostic(diagnostic);
      const failureCode =
        stepOne.code !== 0
          ? stepOne.code
          : stepTwoCode !== 0
            ? stepTwoCode
            : isolatedCode !== 0
              ? isolatedCode
              : PRE_SPAWN_FAILURE_EXIT_CODE;
      finishBatteryGate(gateResource);
      return { exitCode: failureCode, executed, remainder: plan.remainder, invocations };
    }
    const finalArguments = ["test", "--max-concurrency=1", ...budgetRemainder];
    invocations.push([...finalArguments]);
    nextChildStepId = "final";
    const finalChild = await childRunner({
      arguments: finalArguments,
      timingPath: AFFECTED_TIMING_PATH_RELATIVE,
      root,
    });
    finalCode = finalChild.code;
  }
  finishBatteryGate(gateResource);
  write("affected set only: the full pnpm check is the gate");
  const exitCode =
    stepOne.code !== 0
      ? stepOne.code
      : stepTwoCode !== 0
        ? stepTwoCode
        : isolatedCode !== 0
          ? isolatedCode
          : finalCode;
  return { exitCode, executed, remainder: plan.remainder, invocations };
};

/** Parse the `--base <ref>` flag and the optional caller `--parallel` override. */
export const parseBaseArguments = (
  arguments_: readonly string[],
):
  | { readonly ok: true; readonly base: string; readonly parallel?: string }
  | { readonly ok: false; readonly detail: string } => {
  let base: string | undefined;
  let parallel: string | undefined;
  for (let index = 0; index < arguments_.length; index += 1) {
    const token = arguments_[index];
    if (token === "--parallel" || /^--parallel=[1-9]\d*$/u.test(token ?? "")) {
      if (parallel !== undefined) {
        return { ok: false, detail: "--parallel was supplied more than once" };
      }
      parallel = token;
      continue;
    }
    if (token !== "--base") {
      return { ok: false, detail: `unrecognised argument "${String(token)}"; --base <ref> is required` };
    }
    const value = arguments_[index + 1];
    if (value === undefined || value.length === 0) {
      return { ok: false, detail: "--base requires a base reference value" };
    }
    if (value.startsWith("-")) {
      return { ok: false, detail: `the --base value "${value}" is not a usable base reference` };
    }
    base = value;
    index += 1;
  }
  if (base === undefined) return { ok: false, detail: "no --base <ref> value was supplied" };
  return parallel === undefined
    ? { ok: true, base }
    : { ok: true, base, parallel };
};

const runAffectedCommand = async (arguments_: readonly string[]): Promise<number> => {
  const parsed = parseBaseArguments(arguments_);
  if (!parsed.ok) {
    process.stderr.write(`battery-durations: ${parsed.detail}\n`);
    return PRE_SPAWN_FAILURE_EXIT_CODE;
  }
  const outcome = await runAffected({
    base: parsed.base,
    ...(parsed.parallel === undefined ? {} : { arguments: [parsed.parallel] }),
  });
  return outcome.exitCode;
};

const runAffectedDeclarationCommand = (arguments_: readonly string[]): number => {
  const parsed = parseBaseArguments(arguments_);
  if (!parsed.ok) {
    process.stderr.write(`battery-durations: ${parsed.detail}\n`);
    return PRE_SPAWN_FAILURE_EXIT_CODE;
  }
  return declareAffected({ base: parsed.base }).exitCode;
};

const USAGE = [
  "Usage: bun run scripts/gate/battery-durations.ts <command> [options]",
  "",
  "Commands:",
  "  render        Render the table from an existing timing file (no test run)",
  "  run           Run the battery once and report every file's duration",
  "  affected      Declare the changed paths and their affected test files",
  "  run-affected  Run --changed plus the declared remainder (fails open)",
  "",
  "Options:",
  "  --budget <ms>   Display-only target override (positive integer)",
  "  --timings <p>   The timing file to read (render only)",
  "  --base <ref>    The base reference (affected and run-affected)",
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

/**
 * The real pre-check seam: spawn the entry as a child process, by a path
 * resolved relative to this module and with `cwd = root`, so a fixture working
 * directory still resolves it. It is never imported: this module's only
 * non-builtin import stays `yaml`.
 */
const PRECHECK_ENTRY = fileURLToPath(new URL("../checks/changeset-precheck.ts", import.meta.url));

const spawnPreCheck: PreCheck = (input) => {
  const result = spawnSync("bun", ["run", PRECHECK_ENTRY], {
    cwd: input.root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error !== undefined) {
    return {
      verdict: "cannot-classify",
      exitCode: PRE_SPAWN_FAILURE_EXIT_CODE,
      message: `cannot-classify: the changeset pre-check could not be spawned (${result.error.message}); ensure bun is on PATH and run from the repository root`,
    };
  }
  const status = result.status ?? PRE_SPAWN_FAILURE_EXIT_CODE;
  const recorded = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
  const message =
    recorded.length > 0
      ? recorded
      : "cannot-classify: the changeset pre-check exited without a diagnostic; run it directly (bun run scripts/checks/changeset-precheck.ts) from the repository root";
  if (status === 0) return { verdict: "satisfied", exitCode: 0, message };
  if (status === 1) return { verdict: "missing-changeset", exitCode: 1, message };
  return { verdict: "cannot-classify", exitCode: PRE_SPAWN_FAILURE_EXIT_CODE, message };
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
    preCheck: spawnPreCheck,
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
  if (command === "affected") return runAffectedDeclarationCommand(rest);
  if (command === "run-affected") return runAffectedCommand(rest);
  process.stderr.write(`battery-durations: unknown command "${command}"\n\n${USAGE}`);
  return PRE_SPAWN_FAILURE_EXIT_CODE;
};

if (import.meta.main) {
  process.exitCode = await runCli(process.argv.slice(2));
}
