/**
 * The aggregate surface-map check (GH-437 AC-06; PROOF-06, DEC-02, DEC-06).
 *
 * A member of the aggregate `check` chain the delivered `ts-aggregate` job
 * already runs, so the check reads the merge base in CI without a workflow line
 * (DEC-02). It reads the map at the merge base, reads the branch's change
 * contract, and reports `change.map.protected` for a mapped surface the contract
 * does not flag, naming the path, the flag and the pattern.
 *
 * The read is the merge-base read: the working tree's declaration is never
 * consulted. An unresolved base, an unreadable declaration and an invalid map
 * all report the read unreadable rather than empty; a configuration that
 * declares no `surfaceMap` branch is reported absent and is not a failure.
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { parseSurfaceMap } from "../../packages/core/src/contracts/surface-map.js";
import {
  SURFACE_MAP_DECLARATION_PATH,
  type SurfaceMap,
  unflaggedSurfaces,
} from "../../packages/core/src/domain/surface-map.js";

/** The integration base whose merge base the map is read at. */
export const SURFACE_MAP_BASE_REF = "origin/main-tools" as const;

/** The largest corpus the replay's sibling check accepts. */
const CONTRACT_SEARCH_LIMIT = 4000;

/** How the check read the map. */
export type SurfaceMapCheckStatus = "read" | "absent" | "unreadable" | "no-change";

/** One finding the check reports. */
export type SurfaceMapCheckFinding = {
  readonly code: string;
  readonly field: string;
  readonly detail: string;
};

/** The check's answer. */
export type SurfaceMapCheckResult = {
  readonly ref?: string;
  readonly baseRef?: string;
  readonly mapStatus: SurfaceMapCheckStatus;
  readonly findings: readonly SurfaceMapCheckFinding[];
  readonly detail?: string;
};

/** The check's inputs; every git read is a seam a test supplies. */
export type SurfaceMapCheckOptions = {
  readonly root: string;
  readonly baseRef?: string;
  readonly ref?: string;
  readonly branch?: string;
  readonly readBlob?: (ref: string, path: string) => string | undefined;
  readonly changedPaths?: readonly string[];
};

const gitText = (root: string, args: readonly string[]): string | undefined => {
  try {
    return execFileSync("git", [...args], { cwd: root, encoding: "utf8" });
  } catch {
    return undefined;
  }
};

const branchOf = (root: string): string | undefined =>
  gitText(root, ["rev-parse", "--abbrev-ref", "HEAD"])?.trim();

const refFromBranch = (branch: string | undefined): string | undefined => {
  if (branch === undefined) return undefined;
  const match = /(?:^|\/)([A-Z][A-Z0-9]*-[0-9]+)(?:\/|$)/u.exec(branch);
  return match?.[1];
};

const baseOf = (root: string): string | undefined => {
  const mergeBase = gitText(root, ["merge-base", SURFACE_MAP_BASE_REF, "HEAD"])?.trim();
  return mergeBase === undefined || mergeBase.length === 0 ? undefined : mergeBase;
};

const readBlobAtBase = (root: string, ref: string, path: string): string | undefined =>
  gitText(root, ["show", `${ref}:${path}`]);

const changedPathsAt = (root: string, baseRef: string): readonly string[] => {
  const text = gitText(root, ["diff", "--name-only", `${baseRef}...HEAD`]);
  return text === undefined
    ? []
    : text
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
};

/** The change's contract file under `doc/changes`, found by its work-item ref. */
export const findChangeContract = (root: string, ref: string): string | undefined => {
  const stack = [join(root, "doc/changes")];
  const fileName = `chg-${ref}-contract.yaml`;
  let visited = 0;
  while (stack.length > 0 && visited < CONTRACT_SEARCH_LIMIT) {
    const directory = stack.pop();
    if (directory === undefined) break;
    visited += 1;
    let entries: readonly { name: string; isDirectory(): boolean; isFile(): boolean }[];
    try {
      entries = readdirSync(directory, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        stack.push(path);
        continue;
      }
      if (entry.isFile() && entry.name === fileName) return path;
    }
  }
  return undefined;
};

/** The active flags one contract declares; an unreadable contract declares none. */
export const activeFlagsOf = (contractText: string): readonly string[] => {
  const parsed: unknown = parseYaml(contractText);
  if (typeof parsed !== "object" || parsed === null) return [];
  const flags = (parsed as { flags?: unknown }).flags;
  if (typeof flags !== "object" || flags === null) return [];
  const active = (flags as { active?: unknown }).active;
  return Array.isArray(active)
    ? active.filter((value): value is string => typeof value === "string")
    : [];
};

const readSurfaceMap = (
  text: string | undefined,
): { readonly map?: SurfaceMap; readonly absent?: true; readonly detail?: string } => {
  if (text === undefined) {
    return {
      detail: `no ${SURFACE_MAP_DECLARATION_PATH} is readable at the merge base; the map is unreadable, not empty`,
    };
  }
  let parsed: unknown;
  try {
    parsed = parseYaml(text);
  } catch {
    return { detail: `${SURFACE_MAP_DECLARATION_PATH} at the merge base does not parse` };
  }
  const values =
    typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  if (values.surfaceMap === undefined) return { absent: true };
  const map = parseSurfaceMap(values.surfaceMap);
  if (!map.ok) {
    const first = map.failures[0];
    return {
      detail: `the surface map at the merge base is invalid: ${first?.field ?? "surfaceMap"} ${first?.detail ?? "is invalid"}`,
    };
  }
  return { map: map.map };
};

/**
 * Run the check. A branch with no change ref, a branch with no contract and a
 * configuration with no `surfaceMap` branch are all "not applicable" and never
 * a failure; only a reported unflagged surface fails.
 */
export const runSurfaceMapCheck = (options: SurfaceMapCheckOptions): SurfaceMapCheckResult => {
  const branch = options.branch ?? branchOf(options.root);
  const ref = options.ref ?? refFromBranch(branch);
  if (ref === undefined) {
    return {
      mapStatus: "no-change",
      findings: [],
      detail: "no change ref is on the branch, so no change contract is read",
    };
  }
  const contractPath = findChangeContract(options.root, ref);
  if (contractPath === undefined) {
    return {
      ref,
      mapStatus: "no-change",
      findings: [],
      detail: `the branch names ${ref} and no contract for it is stored`,
    };
  }
  const activeFlags = activeFlagsOf(readFileSync(contractPath, "utf8"));
  const baseRef = options.baseRef ?? baseOf(options.root);
  if (baseRef === undefined) {
    return {
      ref,
      mapStatus: "unreadable",
      findings: [],
      detail: "the merge base is unresolvable; the map read is unreadable, not empty",
    };
  }
  const readBlob =
    options.readBlob ?? ((at: string, path: string) => readBlobAtBase(options.root, at, path));
  const read = readSurfaceMap(readBlob(baseRef, SURFACE_MAP_DECLARATION_PATH));
  if (read.map === undefined) {
    return {
      ref,
      baseRef,
      mapStatus: read.absent === true ? "absent" : "unreadable",
      findings: [],
      detail:
        read.absent === true
          ? `the configuration at ${baseRef} declares no surfaceMap branch; the check is not applicable`
          : (read.detail ?? "the map is unreadable, not empty"),
    };
  }
  const changedPaths = options.changedPaths ?? changedPathsAt(options.root, baseRef);
  const findings: SurfaceMapCheckFinding[] = unflaggedSurfaces(read.map, changedPaths, activeFlags)
    .map((touch) => ({
      code: "change.map.protected",
      field: touch.path,
      detail: `the diff touches ${touch.path}, which the surface map maps to ${touch.flag} through ${touch.pattern}, and the contract does not flag ${touch.flag}`,
    }))
    .sort((left, right) => left.field.localeCompare(right.field));
  return { ref, baseRef, mapStatus: "read", findings };
};

if (import.meta.main) {
  const result = runSurfaceMapCheck({ root: process.cwd() });
  for (const finding of result.findings) {
    process.stderr.write(`${finding.code}: ${finding.field}: ${finding.detail}\n`);
  }
  if (result.findings.length === 0) {
    process.stdout.write(
      `OK surface-map: ${result.mapStatus}${result.detail === undefined ? "" : ` (${result.detail})`}\n`,
    );
  }
  process.exitCode = result.findings.length > 0 ? 1 : 0;
}
