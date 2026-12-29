import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import type {
  ConfigAcquisition,
  ConfigFailure,
  ConfigFileLayer,
  ConfigPriorOutcome,
  ConfigSkippedLayer,
  ConfigSourceFacts,
  ConfigValue,
  LaneWorktreeConfigOverlayFact,
  LaneWorktreeConfigOverlayOutcome,
  LaneWorktreeConfigOverlayRefusal,
  LaneWorktreeConfigOverlayRefusalReason,
  VerifyCommittedConfigDocumentRead,
} from "@delivery-os/core/contracts";
import {
  LANE_WORKTREE_CONFIG_OVERLAY_ALLOWLIST,
  validateCredentialIntegrations,
  validateCredentialPlacement,
} from "@delivery-os/core/contracts";
import { stringify } from "yaml";
import { parseConfigYaml } from "./yaml-parser.js";

export type RuntimePlatform = "linux" | "darwin" | "win32";

/** The repository-local operator configuration file name. */
export const LOCAL_CONFIG_FILE_NAME = "config.local.yaml" as const;

/** Injected filesystem facts. Tests supply deterministic maps; production wraps fs. */
export type FileSystemFacts = {
  readonly exists: (path: string) => boolean;
  readonly readText: (path: string) => string;
  /**
   * The file's size in bytes when the facts can supply it without reading the
   * content (production stats the file). Bounded readers use it to refuse an
   * oversized path before allocating its text; absent means the reader falls
   * back to measuring the text it already read.
   */
  readonly size?: (path: string) => number | undefined;
};

export type FileAcquisitionInput = {
  readonly platform: RuntimePlatform;
  readonly homeDirectory: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly gitRoot?: string | undefined;
  readonly explicitProjectRoot?: string | undefined;
  readonly selectedConfig?: string | undefined;
  readonly enableSystemConfig: boolean;
  readonly enableUserConfig: boolean;
  readonly enableProjectLocalConfig: boolean;
  readonly configurationDirectoryName: string;
  /**
   * The prior identity's configuration-directory name (GH-320 F-3, DM-2). When
   * present, the two repository-owned layers consider the prior file second;
   * machine-global layers and an explicitly selected file never fall back.
   */
  readonly priorConfigurationDirectoryName?: string;
  readonly fs: FileSystemFacts;
};

const trimTrailingSeparators = (path: string): string => path.replace(/[\\/]+$/, "");
const under = (base: string, configurationDirectoryName: string, name: string): string =>
  `${trimTrailingSeparators(base)}/${configurationDirectoryName}/${name}`;

const systemCandidates = (input: FileAcquisitionInput): string[] => {
  const variable = input.environment;
  if (input.platform === "linux") {
    const configured = (variable.XDG_CONFIG_DIRS ?? "")
      .split(":")
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    const bases = configured.length > 0 ? configured : ["/etc/xdg"];
    return bases.map((base) => under(base, input.configurationDirectoryName, "config.yaml"));
  }
  if (input.platform === "darwin") {
    return [under("/Library/Application Support", input.configurationDirectoryName, "config.yaml")];
  }
  const programData = variable.PROGRAMDATA;
  return programData ? [under(programData, input.configurationDirectoryName, "config.yaml")] : [];
};

const userCandidates = (input: FileAcquisitionInput): string[] => {
  const variable = input.environment;
  if (input.platform === "linux") {
    const base =
      variable.XDG_CONFIG_HOME || `${trimTrailingSeparators(input.homeDirectory)}/.config`;
    return [under(base, input.configurationDirectoryName, "config.yaml")];
  }
  if (input.platform === "darwin") {
    return [
      under(
        `${trimTrailingSeparators(input.homeDirectory)}/Library/Application Support`,
        input.configurationDirectoryName,
        "config.yaml",
      ),
    ];
  }
  const appData = variable.APPDATA;
  return appData ? [under(appData, input.configurationDirectoryName, "config.yaml")] : [];
};

const unreadable = (layer: ConfigFileLayer, file: string): ConfigFailure => ({
  kind: "config",
  code: "config.value.invalid",
  layer,
  file,
});
const optionalMissing = (layer: ConfigFileLayer): ConfigSkippedLayer => ({
  layer,
  reason: "missing",
});
const skipped = (
  layer: ConfigFileLayer,
  reason: ConfigSkippedLayer["reason"],
): ConfigSkippedLayer => ({
  layer,
  reason,
});

/**
 * Acquire ordered plain source facts. Eligibility and DM-2 reasons are decided
 * before any content read; skipped layers never call `readText` or parse. An
 * explicitly selected file is read before the optional discovery layers so its
 * failure carries the selected path, never a platform discovery candidate.
 */
export const acquireFileConfig = (input: FileAcquisitionInput): ConfigAcquisition => {
  const sources: ConfigSourceFacts[] = [];
  const skips: ConfigSkippedLayer[] = [];
  const prior: ConfigPriorOutcome[] = [];
  const ci = input.environment.CI === "true";
  const root = input.explicitProjectRoot || input.gitRoot || undefined;
  const selected = input.selectedConfig;
  const hasSelection = selected !== undefined;

  const readLayer = (
    layer: ConfigFileLayer,
    file: string,
    sink: ConfigSourceFacts[],
  ): ConfigFailure | undefined => {
    try {
      const text = input.fs.readText(file);
      const parsed = parseConfigYaml(text, layer, file);
      if (!parsed.ok) return parsed.error;
      const placement = validateCredentialPlacement({ layer, values: parsed.facts.values });
      if (!placement.ok) {
        return {
          kind: "config",
          code: "config.value.invalid",
          layer,
          file,
          key: placement.key,
          message: placement.message,
        };
      }
      if (layer === "repository-committed") {
        const rawIntegrations = parsed.facts.values.integrations;
        if (rawIntegrations !== undefined) {
          const integrations = validateCredentialIntegrations(rawIntegrations);
          if (!integrations.ok) {
            return {
              kind: "config",
              code: "config.value.invalid",
              layer,
              file,
              key: integrations.key,
              message: integrations.message,
            };
          }
        }
      }
      sink.push(parsed.facts);
      return undefined;
    } catch {
      return unreadable(layer, file);
    }
  };

  // Selection: read before optional discovery so an explicit selection failure
  // is attributed to the selected path; facts wait for the committed slot.
  const selectedFacts: ConfigSourceFacts[] = [];
  if (selected !== undefined) {
    if (selected.length === 0 || !input.fs.exists(selected))
      return { ok: false, error: unreadable("repository-committed", selected) };
    const failure = readLayer("repository-committed", selected, selectedFacts);
    if (failure) return { ok: false, error: failure };
  }

  // System: CI first-match, then first existing candidate, then missing.
  if (ci && !input.enableSystemConfig) {
    skips.push(skipped("system", "ci-disabled"));
  } else {
    const candidate = systemCandidates(input).find((path) => input.fs.exists(path));
    if (candidate === undefined) skips.push(optionalMissing("system"));
    else {
      const failure = readLayer("system", candidate, sources);
      if (failure) return { ok: false, error: failure };
    }
  }

  // User-global: independent CI switch.
  if (ci && !input.enableUserConfig) {
    skips.push(skipped("user-global", "ci-disabled"));
  } else {
    const candidate = userCandidates(input).find((path) => input.fs.exists(path));
    if (candidate === undefined) skips.push(optionalMissing("user-global"));
    else {
      const failure = readLayer("user-global", candidate, sources);
      if (failure) return { ok: false, error: failure };
    }
  }

  // The two repository-owned layers consider the prior identity's file second
  // (GH-320 F-3, DEC-7/DEC-8): the current file wins whenever it exists and the
  // prior file is then reported not used; the prior file is read only when the
  // current file is absent. Existence-only probing: a shadowed prior file is
  // never opened.
  const priorFileFor = (name: string): string | undefined =>
    root === undefined || input.priorConfigurationDirectoryName === undefined
      ? undefined
      : under(root, input.priorConfigurationDirectoryName, name);

  const readEligibleLayer = (
    layer: "repository-committed" | "repository-local",
    name: string,
  ): ConfigFailure | undefined => {
    if (root === undefined) return undefined;
    const currentFile = under(root, input.configurationDirectoryName, name);
    const priorFile = priorFileFor(name);
    if (input.fs.exists(currentFile)) {
      if (priorFile !== undefined && input.fs.exists(priorFile)) {
        prior.push({ state: "not used", layer, file: priorFile, currentFile });
      }
      return readLayer(layer, currentFile, sources);
    }
    if (priorFile !== undefined && input.fs.exists(priorFile)) {
      const failure = readLayer(layer, priorFile, sources);
      if (failure === undefined) {
        prior.push({ state: "read", layer, file: priorFile, currentFile });
      }
      return failure;
    }
    skips.push(optionalMissing(layer));
    return undefined;
  };

  // Project-committed: selection occupies this slot; otherwise root-only file.
  if (selected !== undefined) {
    sources.push(...selectedFacts);
  } else if (root === undefined) {
    skips.push(skipped("repository-committed", "no-git-root"));
  } else {
    const failure = readEligibleLayer("repository-committed", "config.yaml");
    if (failure) return { ok: false, error: failure };
  }

  // Project-local: selection > ci-disabled > no-git-root > missing.
  if (hasSelection) {
    skips.push(skipped("repository-local", "selected-config"));
  } else if (ci && !input.enableProjectLocalConfig) {
    skips.push(skipped("repository-local", "ci-disabled"));
  } else if (root === undefined) {
    skips.push(skipped("repository-local", "no-git-root"));
  } else {
    const failure = readEligibleLayer("repository-local", "config.local.yaml");
    if (failure) return { ok: false, error: failure };
  }

  return { ok: true, sources, skipped: skips, ...(prior.length === 0 ? {} : { prior }) };
};

/**
 * Read the one document that occupies the project-committed layer slot (DM-9).
 *
 * Exactly one path is resolved: the explicitly selected file when a selection is
 * in play, else `<root>/<configDirectoryName>/config.yaml` where `<root>` is
 * `explicitProjectRoot`, falling back to `gitRoot` — the same pair
 * `acquireFileConfig` resolves. At most one stat-class existence probe and at
 * most one bounded content read are performed, with zero content reads when
 * neither a selected nor a committed path exists. No system, user-global,
 * project-local, environment, or CLI source is read and the merged layer tree is
 * never consulted. The document's content is classified, never interpreted: a
 * parser-level failure anywhere is `unparseable`, an unreadable path is
 * `unreadable`, and a selection naming a missing or unreadable path is
 * `selected-unusable`, which the map read refuses rather than treating as
 * undeclared.
 */
export const readCommittedConfigDocument = (
  input: FileAcquisitionInput,
): VerifyCommittedConfigDocumentRead => {
  const root = input.explicitProjectRoot || input.gitRoot || undefined;
  const selected = input.selectedConfig;

  const readPath = (file: string): VerifyCommittedConfigDocumentRead => {
    let text: string;
    try {
      text = input.fs.readText(file);
    } catch {
      return { ok: false, state: "unreadable" };
    }
    const parsed = parseConfigYaml(text, "repository-committed", file);
    if (!parsed.ok) return { ok: false, state: "unparseable" };
    return { ok: true, state: "parsed", document: parsed.facts.values };
  };

  if (selected !== undefined) {
    if (selected.length === 0 || !input.fs.exists(selected)) {
      return { ok: false, state: "selected-unusable" };
    }
    const outcome = readPath(selected);
    return outcome.ok ? outcome : { ok: false, state: "selected-unusable" };
  }
  if (root === undefined) return { ok: true, state: "absent" };
  const file = under(root, input.configurationDirectoryName, "config.yaml");
  if (!input.fs.exists(file)) return { ok: true, state: "absent" };
  return readPath(file);
};

/**
 * Supply raw environment facts with only explicit recognized names excluded.
 * Prefix validation/mapping stays in the pure core catalog resolver.
 */
export const neutralEnvironmentFacts = (
  environment: Readonly<Record<string, string | undefined>>,
  excludedNames: readonly string[],
): Record<string, string | undefined> => {
  const facts: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(environment)) {
    if (value !== undefined && !excludedNames.includes(name)) facts[name] = value;
  }
  return facts;
};

/** Production filesystem facts; composition roots inject them into acquisition. */
export const nodeFileSystemFacts = (): FileSystemFacts => ({
  exists: (path) => existsSync(path),
  readText: (path) => readFileSync(path, "utf8"),
  size: (path) => {
    const stat = statSync(path, { throwIfNoEntry: false });
    return stat?.isFile() === true ? stat.size : undefined;
  },
});

/** The host platform is an injected fact; this wrapper is for the runtime edge. */
export const runtimePlatform = (): RuntimePlatform => {
  if (process.platform === "darwin") return "darwin";
  if (process.platform === "win32") return "win32";
  return "linux";
};

/**
 * The single allowlisted overlay key split into its section and field. Derived
 * from the core allowlist so the reader and writer can never drift from it.
 */
const overlayKeyParts = (): { readonly section: string; readonly field: string } => {
  const key = LANE_WORKTREE_CONFIG_OVERLAY_ALLOWLIST[0];
  const dot = key.indexOf(".");
  return { section: key.slice(0, dot), field: key.slice(dot + 1) };
};

const isConfigMapping = (
  value: ConfigValue | undefined,
): value is { readonly [key: string]: ConfigValue } =>
  value !== undefined && value !== null && typeof value === "object" && !Array.isArray(value);

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The lane worktree override read outcome (GH-660 API-2, DEC-02). */
export type LaneWorktreeConfigOverrideRead =
  | { readonly ok: true; readonly state: "absent" }
  | {
      readonly ok: true;
      readonly state: "present";
      readonly value: unknown;
      readonly sourcePath: string;
    }
  | {
      readonly ok: false;
      readonly reason: "source-config-invalid";
      readonly detail: string;
      readonly path: string;
    };

/**
 * Read the allowlisted lane worktree configuration override from the invoking
 * checkout's repository-local layer only (GH-660 API-2, DEC-02).
 *
 * Eligibility mirrors the delivered repository-local order exactly:
 * selected-config, then CI-disabled when `CI=true` and the layer is not enabled,
 * then no-git-root, then missing. The current-identity file wins silently; the
 * prior-identity file is read only when the current file is absent. Only the
 * allowlisted key's raw value and the real repository-local source path are
 * returned; unrelated keys never cross the boundary and an unreadable or
 * unparseable eligible file refuses as `source-config-invalid` without falling
 * back to the prior candidate.
 */
export const readLaneWorktreeConfigOverride = (
  input: FileAcquisitionInput,
): LaneWorktreeConfigOverrideRead => {
  if (input.selectedConfig !== undefined) return { ok: true, state: "absent" };
  if (input.environment.CI === "true" && !input.enableProjectLocalConfig) {
    return { ok: true, state: "absent" };
  }
  const root = input.explicitProjectRoot || input.gitRoot || undefined;
  if (root === undefined) return { ok: true, state: "absent" };
  const currentFile = under(root, input.configurationDirectoryName, "config.local.yaml");
  const priorFile =
    input.priorConfigurationDirectoryName === undefined
      ? undefined
      : under(root, input.priorConfigurationDirectoryName, "config.local.yaml");
  let file: string | undefined;
  if (input.fs.exists(currentFile)) file = currentFile;
  else if (priorFile !== undefined && input.fs.exists(priorFile)) file = priorFile;
  if (file === undefined) return { ok: true, state: "absent" };

  let text: string;
  try {
    text = input.fs.readText(file);
  } catch {
    return {
      ok: false,
      reason: "source-config-invalid",
      detail: `the repository-local configuration could not be read at ${file}`,
      path: file,
    };
  }
  const parsed = parseConfigYaml(text, "repository-local", file);
  if (!parsed.ok) {
    return {
      ok: false,
      reason: "source-config-invalid",
      detail: `the repository-local configuration could not be parsed at ${file}`,
      path: file,
    };
  }
  const { section, field } = overlayKeyParts();
  const values = parsed.facts.values;
  const branch = isPlainRecord(values) ? values[section] : undefined;
  if (!isPlainRecord(branch) || !Object.hasOwn(branch, field)) {
    return { ok: true, state: "absent" };
  }
  return { ok: true, state: "present", value: branch[field], sourcePath: file };
};

/** One injected lstat fact used by the overlay projection. */
export type LaneWorktreeConfigOverlayFileStat = {
  readonly isSymbolicLink: boolean;
  readonly isDirectory: boolean;
  readonly uid?: number;
};

/** The injected filesystem facts the overlay projection needs (GH-660 API-2). */
export type LaneWorktreeConfigOverlayFileSystem = {
  readonly lstat: (path: string) => LaneWorktreeConfigOverlayFileStat | undefined;
  readonly readText: (path: string) => string;
  readonly makeDirectory: (path: string) => void;
  readonly writeExclusive: (path: string, content: string, mode: number) => void;
  readonly rename: (from: string, to: string) => void;
  readonly chmod: (path: string, mode: number) => void;
  readonly unlink: (path: string) => void;
  readonly tempPath?: (directory: string) => string;
};

/** The injected ownership facts compared against the expected process uid. */
export type LaneWorktreeConfigOverlayOwnershipFacts = {
  readonly expectedUid?: number;
  readonly ownerUidOf: (path: string) => number | undefined;
};

/** Everything the safe overlay projection consumes (GH-660 API-2, DEC-03, DEC-04). */
export type ProjectLaneWorktreeConfigOverlayInput = {
  readonly worktreePath: string;
  readonly configurationDirectoryName: string;
  readonly cap: number;
  readonly fs: LaneWorktreeConfigOverlayFileSystem;
  readonly ownership: LaneWorktreeConfigOverlayOwnershipFacts;
  readonly tracked: boolean;
  readonly ignored: boolean;
};

const overlayFileMode = 0o600;
let overlayTempOrdinal = 0;

const defaultOverlayTempPath = (directory: string): string => {
  overlayTempOrdinal += 1;
  return `${directory}/.config.local.yaml.tmp-${String(process.pid)}-${String(overlayTempOrdinal)}`;
};

const overlayRefusal = (
  reason: LaneWorktreeConfigOverlayRefusalReason,
  targetPath: string,
  detail?: string,
): LaneWorktreeConfigOverlayOutcome => {
  const refusal: LaneWorktreeConfigOverlayRefusal = {
    reason,
    detail: detail ?? `lane worktree config overlay refused (${reason}) at ${targetPath}`,
    ...(targetPath.length === 0 ? {} : { path: targetPath }),
  };
  return { ok: false, refusal };
};

const overlaySafeDirectoryName = (name: string): boolean =>
  name.length > 0 &&
  name !== "." &&
  name !== ".." &&
  !name.includes("/") &&
  !name.includes("\\") &&
  !name.includes("\0");

const overlayTargetPath = (
  worktreePath: string,
  configurationDirectoryName: string,
): string | undefined => {
  if (!isAbsolute(worktreePath) || worktreePath.includes("\0")) return undefined;
  if (!overlaySafeDirectoryName(configurationDirectoryName)) return undefined;
  const base = resolve(worktreePath);
  const directory = join(base, configurationDirectoryName);
  const target = join(directory, "config.local.yaml");
  return target.startsWith(`${base}${sep}`) ? target : undefined;
};

const ownershipMismatch = (
  ownership: LaneWorktreeConfigOverlayOwnershipFacts,
  path: string,
): boolean => {
  if (ownership.expectedUid === undefined) return false;
  const owner = ownership.ownerUidOf(path);
  return owner !== undefined && owner !== ownership.expectedUid;
};

/**
 * Project only the validated gate-battery cap into an admitted worktree's own
 * ignored `<configurationDirectoryName>/config.local.yaml` (GH-660 API-2,
 * DEC-03, DEC-04).
 *
 * The target resolves strictly inside the worktree; symlink targets or config
 * directories, escaping paths, owner uid mismatches, tracked or unignored
 * targets, conflicting caps and malformed or non-mapping existing documents
 * refuse with their typed reason without overwriting or leaving a temporary
 * sibling. Unrelated existing lane-local values survive in parsed form, an
 * identical cap returns `unchanged` with no rewrite, and the write goes through
 * a same-directory exclusive 0600 temporary file renamed into place with final
 * mode 0600. Outcome and refusal text carry state, path and reason only.
 */
export const projectLaneWorktreeConfigOverlay = (
  input: ProjectLaneWorktreeConfigOverlayInput,
): LaneWorktreeConfigOverlayOutcome => {
  const targetPath = overlayTargetPath(input.worktreePath, input.configurationDirectoryName);
  if (targetPath === undefined) {
    return overlayRefusal(
      "symlink-target",
      `${input.worktreePath}/${input.configurationDirectoryName}/config.local.yaml`,
    );
  }
  if (!Number.isInteger(input.cap) || input.cap < 1) {
    return overlayRefusal("invalid-cap", targetPath);
  }
  const directory = dirname(targetPath);
  let directoryStat: LaneWorktreeConfigOverlayFileStat | undefined;
  try {
    directoryStat = input.fs.lstat(directory);
  } catch {
    return overlayRefusal("write-failed", targetPath);
  }
  if (directoryStat !== undefined) {
    if (directoryStat.isSymbolicLink) return overlayRefusal("symlink-target", targetPath);
    if (!directoryStat.isDirectory) return overlayRefusal("malformed-existing", targetPath);
    if (ownershipMismatch(input.ownership, directory)) {
      return overlayRefusal("unowned-target", targetPath);
    }
  }
  let targetStat: LaneWorktreeConfigOverlayFileStat | undefined;
  try {
    targetStat = input.fs.lstat(targetPath);
  } catch {
    return overlayRefusal("malformed-existing", targetPath);
  }
  if (targetStat !== undefined) {
    if (targetStat.isSymbolicLink) return overlayRefusal("symlink-target", targetPath);
    if (targetStat.isDirectory) return overlayRefusal("malformed-existing", targetPath);
    if (ownershipMismatch(input.ownership, targetPath)) {
      return overlayRefusal("unowned-target", targetPath);
    }
  }
  if (input.tracked) return overlayRefusal("tracked-target", targetPath);
  if (!input.ignored) return overlayRefusal("unignored-target", targetPath);

  const { section, field } = overlayKeyParts();
  let existing: { readonly [key: string]: ConfigValue } | undefined;
  if (targetStat !== undefined) {
    let text: string;
    try {
      text = input.fs.readText(targetPath);
    } catch {
      return overlayRefusal("malformed-existing", targetPath);
    }
    const parsed = parseConfigYaml(text, "repository-local", targetPath);
    if (!parsed.ok) return overlayRefusal("malformed-existing", targetPath);
    existing = { ...parsed.facts.values };
    const branch = existing[section];
    if (branch !== undefined && !isConfigMapping(branch)) {
      return overlayRefusal("malformed-existing", targetPath);
    }
    if (isConfigMapping(branch) && Object.hasOwn(branch, field)) {
      if (branch[field] === input.cap) {
        const overlay: LaneWorktreeConfigOverlayFact = { state: "unchanged", path: targetPath };
        return { ok: true, overlay };
      }
      return overlayRefusal("conflicting-cap", targetPath);
    }
  }
  const nextRoot: Record<string, ConfigValue> = existing === undefined ? {} : { ...existing };
  const existingBranch = nextRoot[section];
  const nextBranch: Record<string, ConfigValue> = isConfigMapping(existingBranch)
    ? { ...existingBranch }
    : {};
  nextBranch[field] = input.cap;
  nextRoot[section] = nextBranch;

  let content: string;
  try {
    content = stringify(nextRoot);
    if (!content.endsWith("\n")) content = `${content}\n`;
  } catch {
    return overlayRefusal("write-failed", targetPath);
  }
  try {
    if (directoryStat === undefined) input.fs.makeDirectory(directory);
    const tempPath = input.fs.tempPath?.(directory) ?? defaultOverlayTempPath(directory);
    try {
      input.fs.writeExclusive(tempPath, content, overlayFileMode);
      input.fs.chmod(tempPath, overlayFileMode);
      input.fs.rename(tempPath, targetPath);
    } catch {
      try {
        input.fs.unlink(tempPath);
      } catch {
        // Best-effort cleanup; the refusal still names only reason and path.
      }
      return overlayRefusal("write-failed", targetPath);
    }
  } catch {
    return overlayRefusal("write-failed", targetPath);
  }
  const overlay: LaneWorktreeConfigOverlayFact = { state: "present", path: targetPath };
  return { ok: true, overlay };
};
