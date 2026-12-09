/**
 * The draft-map replay (GH-437 AC-13; PROOF-13, DEC-12; OQ-03).
 *
 * Runs the past delivered diffs against the draft map and reports the flagged
 * share with the map version and the corpus, so a map that would flag most past
 * changes is seen before it is frozen. A majority share is reported, never
 * blocked: the replay's exit code is always 0.
 *
 * The draft is the working-tree declaration when it exists, else the committed
 * one at HEAD; the corpus is the integration base's first-parent history,
 * bounded to the last fifty delivered changes by default (OQ-03). Every git read
 * is a seam, so the report is computable from values.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import {
  parseSurfaceMap,
  SURFACE_MAP_PATTERN_FLAGS,
  SURFACE_MAP_PROTECTED_FLAG,
  type SurfaceMap,
} from "../../packages/core/src/contracts/surface-map.js";
import {
  mappedSurfaces,
  SURFACE_MAP_DECLARATION_PATH,
  surfaceMapVersion,
} from "../../packages/core/src/domain/surface-map.js";
import { SURFACE_MAP_BASE_REF } from "./surface-map.js";

/** The corpus bound OQ-03 declares: the last fifty delivered changes. */
export const REPLAY_CORPUS_SIZE = 50 as const;

/** One past delivered diff: the commit and the paths it changed. */
export type ReplayCommit = {
  readonly ref: string;
  readonly paths: readonly string[];
};

/** The corpus the replay runs: a named base and its diffs. */
export type ReplayCorpus = {
  readonly ref: string;
  readonly commits: readonly ReplayCommit[];
};

/** One flag's share of the corpus. */
export type ReplayFlagShare = {
  readonly flag: string;
  readonly count: number;
};

/** The replay's answer: the numbers and the lines the command prints. */
export type ReplayReport = {
  readonly mapVersion: string;
  readonly mapSource: "draft" | "head";
  readonly corpus: { readonly ref: string; readonly size: number };
  readonly flagged: number;
  readonly flaggedShare: number;
  readonly majority: boolean;
  readonly blocked: false;
  readonly perFlag: readonly ReplayFlagShare[];
  readonly lines: readonly string[];
};

const percent = (share: number): string => `${String(Math.round(share * 100))}%`;

/** The flags a diff touches, one entry per flag. */
const touchedFlags = (map: SurfaceMap, paths: readonly string[]): readonly string[] => [
  ...new Set(mappedSurfaces(map, paths).map((touch) => touch.flag)),
];

/**
 * Compute the replay over the draft map and one corpus. A diff is flagged when
 * it touches any mapped surface; the share is the flagged diffs over the corpus
 * size, and a majority is reported, never blocked.
 */
export const replaySurfaceMap = (input: {
  readonly map: SurfaceMap;
  readonly corpus: ReplayCorpus;
  readonly mapSource?: "draft" | "head";
}): ReplayReport => {
  const size = input.corpus.commits.length;
  const perFlagCounts = new Map<string, number>();
  let flagged = 0;
  for (const commit of input.corpus.commits) {
    const flags = touchedFlags(input.map, commit.paths);
    if (flags.length > 0) flagged += 1;
    for (const flag of flags) {
      perFlagCounts.set(flag, (perFlagCounts.get(flag) ?? 0) + 1);
    }
  }
  const ordered = [...SURFACE_MAP_PATTERN_FLAGS, SURFACE_MAP_PROTECTED_FLAG];
  const perFlag: ReplayFlagShare[] = ordered
    .filter((flag) => perFlagCounts.has(flag))
    .map((flag) => ({ flag, count: perFlagCounts.get(flag) ?? 0 }));
  const flaggedShare = size === 0 ? 0 : flagged / size;
  const majority = flaggedShare > 0.5;
  const mapVersion = surfaceMapVersion(input.map);
  const lines = [
    "surface-map replay",
    `map      ${mapVersion} (${input.mapSource ?? "draft"})`,
    `corpus   ${input.corpus.ref}, ${String(size)} diff${size === 1 ? "" : "s"}`,
    `flagged  ${String(flagged)}/${String(size)} diffs (${percent(flaggedShare)}) touch a mapped surface`,
    ...perFlag.map(
      (entry) =>
        `  ${entry.flag.padEnd(18)} ${String(entry.count)}/${String(size)} (${percent(size === 0 ? 0 : entry.count / size)})`,
    ),
    majority
      ? "the flagged share is a majority: the map would flag most past changes and is reported, never blocked (DEC-12)"
      : "the flagged share is reported with the map version and the corpus before the map is frozen (DEC-12)",
  ];
  return {
    mapVersion,
    mapSource: input.mapSource ?? "draft",
    corpus: { ref: input.corpus.ref, size },
    flagged,
    flaggedShare,
    majority,
    blocked: false,
    perFlag,
    lines,
  };
};

const gitText = (root: string, args: readonly string[]): string | undefined => {
  try {
    return execFileSync("git", [...args], { cwd: root, encoding: "utf8" });
  } catch {
    return undefined;
  }
};

/** The map's declared value from a configuration text, or undefined. */
export const surfaceMapValueOf = (text: string | undefined): unknown => {
  if (text === undefined) return undefined;
  try {
    const parsed: unknown = parseYaml(text);
    if (typeof parsed !== "object" || parsed === null) return undefined;
    return (parsed as Record<string, unknown>).surfaceMap;
  } catch {
    return undefined;
  }
};

/** The corpus: the base's first-parent diffs, newest first, bounded by `size`. */
export const readReplayCorpus = (
  root: string,
  baseRef: string,
  size: number = REPLAY_CORPUS_SIZE,
): ReplayCorpus => {
  const text = gitText(root, [
    "log",
    "--first-parent",
    "-n",
    String(size),
    "--name-only",
    "--format=@@%H",
    baseRef,
  ]);
  if (text === undefined) return { ref: baseRef, commits: [] };
  const commits: { ref: string; paths: string[] }[] = [];
  for (const line of text.split("\n")) {
    if (line.startsWith("@@")) {
      commits.push({ ref: line.slice(2).trim(), paths: [] });
      continue;
    }
    const path = line.trim();
    const current = commits[commits.length - 1];
    if (current === undefined || path.length === 0) continue;
    current.paths.push(path);
  }
  return { ref: baseRef, commits };
};

/** Read the draft declaration: the working tree first, then HEAD. */
const readDraftText = (root: string): { text?: string; source: "draft" | "head" } => {
  const workingTree = join(root, SURFACE_MAP_DECLARATION_PATH);
  if (existsSync(workingTree)) return { text: readFileSync(workingTree, "utf8"), source: "draft" };
  const committed = gitText(root, ["show", `HEAD:${SURFACE_MAP_DECLARATION_PATH}`]);
  return committed === undefined ? { source: "head" } : { text: committed, source: "head" };
};

if (import.meta.main) {
  const root = process.cwd();
  const args = process.argv.slice(2);
  const baseIndex = args.indexOf("--base");
  const baseRef =
    baseIndex === -1 ? SURFACE_MAP_BASE_REF : (args[baseIndex + 1] ?? SURFACE_MAP_BASE_REF);
  const { text, source } = readDraftText(root);
  const parsed = parseSurfaceMap(surfaceMapValueOf(text));
  if (!parsed.ok) {
    const first = parsed.failures[0];
    process.stdout.write(
      `surface-map replay: the draft map is unreadable (${first?.field ?? "surfaceMap"} ${first?.detail ?? "is invalid"}); nothing to replay\n`,
    );
    process.exitCode = 0;
  } else {
    const report = replaySurfaceMap({
      map: parsed.map,
      corpus: readReplayCorpus(root, baseRef),
      mapSource: source,
    });
    process.stdout.write(`${report.lines.join("\n")}\n`);
    process.exitCode = 0;
  }
}
