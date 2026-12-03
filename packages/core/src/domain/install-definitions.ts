/**
 * The install definitions step's pure rules (GH-415 F-1..F-7, F-11; DM-1..DM-7).
 *
 * One command installs the product's OpenCode agent and command definitions from
 * the running build's own checkout, accepted only at the running commit and
 * clean against it. Everything here is pure: the source reads, the destination
 * listing, the digests, and the clock arrive as values, so the step's order and
 * its refusals are testable without a filesystem or a child process.
 */
import type {
  InstallDefinitionsDisposition,
  InstallDefinitionsRecordGroup,
  InstallDefinitionsRevision,
  InstallDefinitionsUnavailableCause,
  InstallFileStat,
  InstallGitCommitRead,
  InstallGitRead,
  InstallGitStatusRead,
  InstallRecord,
} from "../contracts/install.js";
import { installDefinitionsEntriesOf, installDefinitionsRollupDigest } from "./install-record.js";

/** The two source directories under a checkout (GH-415 §5.1.2). */
export const DEFINITIONS_SOURCE_DIRECTORIES = [".opencode/agents", ".opencode/commands"] as const;

/** The delivered destination override (DEC-2, DEC-13). */
export const DEFINITIONS_DESTINATION_OVERRIDE = "OPENCODE_GLOBAL_DIR";

/** The home default, exactly as the shell scripts resolve it (DEC-13). */
export const DEFINITIONS_DEFAULT_CONFIG_DIRECTORY = ".config/opencode";

/** The declared definitions destination: one root, two subdirectories. */
export type DefinitionsDestination = {
  readonly root: string;
  readonly agentsDirectory: string;
  readonly commandsDirectory: string;
  /**
   * Whether an explicit override resolved outside the operator's home.
   *
   * The install line and the status group surface it as an additive
   * `outsideHome` member and a "destination outside home" note (§5.1.3).
   */
  readonly outsideHome: boolean;
};

/** Lexical normalisation: drop `.` segments and resolve `..` without I/O. */
const normalizePath = (path: string): string => {
  const absolute = path.startsWith("/");
  const segments: string[] = [];
  for (const segment of path.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (segments.length > 0 && segments[segments.length - 1] !== "..") segments.pop();
      else if (!absolute) segments.push("..");
      continue;
    }
    segments.push(segment);
  }
  return `${absolute ? "/" : ""}${segments.join("/")}`;
};

const inside = (home: string, path: string): boolean => {
  const normalizedHome = normalizePath(home);
  const normalizedPath = normalizePath(path);
  return normalizedPath === normalizedHome || normalizedPath.startsWith(`${normalizedHome}/`);
};

/**
 * Derive the destination from exactly two rungs (DEC-2, DEC-13).
 *
 * `OPENCODE_GLOBAL_DIR` when set, otherwise `<home>/.config/opencode`. No XDG
 * rung is taken: a lifecycle-only rung would split the seed, the install, and
 * the removal across three roots on an XDG host.
 */
export const definitionsDestinationOf = (input: {
  readonly homeDirectory: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
}): DefinitionsDestination => {
  const override = input.environment[DEFINITIONS_DESTINATION_OVERRIDE];
  const root =
    override !== undefined && override.length > 0
      ? override
      : `${input.homeDirectory.replace(/\/+$/u, "")}/${DEFINITIONS_DEFAULT_CONFIG_DIRECTORY}`;
  return {
    root,
    agentsDirectory: `${root}/agents`,
    commandsDirectory: `${root}/commands`,
    outsideHome: !inside(input.homeDirectory, root),
  };
};

/** The two source directories' absolute paths for one checkout. */
export const definitionsSourceDirectoriesOf = (checkout: string): readonly string[] =>
  DEFINITIONS_SOURCE_DIRECTORIES.map((directory) => `${checkout}/${directory}`);

/** One source resolution outcome, in the declared order (GH-415 §5.1.2). */
export type DefinitionsSourceResolution =
  | {
      readonly kind: "accepted";
      readonly checkout: string;
      readonly revision: InstallDefinitionsRevision;
    }
  | {
      readonly kind: "revision-mismatch";
      readonly checkout: string;
      readonly expectedCommit: string;
      readonly actualCommit: string;
    }
  | { readonly kind: "source-dirty"; readonly checkout: string; readonly paths: readonly string[] }
  | {
      readonly kind: "unavailable";
      readonly cause: InstallDefinitionsUnavailableCause;
      readonly reason?: string;
    };

/**
 * Resolve the source: the artifact's checkout first, the recorded checkout second.
 *
 * ONLY a candidate that does not resolve to a stable checkout falls through. The
 * first resolved candidate is the only one read, its outcome is the one
 * reported, and no later candidate is read after it is judged. Each of the two
 * local reads is issued at most once per run. A read that cannot be performed is
 * terminal: `unavailable` with cause `git-unreadable`, never a fall-through
 * reason and never a new error identity.
 */
export const resolveDefinitionsSource = (input: {
  /** The artifact's checkout, supplied only when admission resolved a stable one. */
  readonly artifactCheckout?: string;
  /** The record's `sourceCheckout`, tried only when the artifact's did not resolve. */
  readonly recordedCheckout?: string;
  readonly isStableCheckout: (directory: string) => boolean;
  readonly running: InstallDefinitionsRevision;
  readonly readCommit: (directory: string) => InstallGitCommitRead;
  readonly readStatus: (directory: string, paths: readonly string[]) => InstallGitStatusRead;
}): DefinitionsSourceResolution => {
  let candidate: string | undefined;
  if (input.artifactCheckout !== undefined) {
    candidate = input.artifactCheckout;
  } else if (input.recordedCheckout !== undefined) {
    candidate = input.isStableCheckout(input.recordedCheckout) ? input.recordedCheckout : undefined;
  }
  if (candidate === undefined) return { kind: "unavailable", cause: "no-source" };

  const commit = input.readCommit(candidate);
  if (commit.kind === "unreadable") {
    return { kind: "unavailable", cause: "git-unreadable", reason: commit.reason };
  }
  if (commit.commit !== input.running.commit) {
    return {
      kind: "revision-mismatch",
      checkout: candidate,
      expectedCommit: input.running.commit,
      actualCommit: commit.commit,
    };
  }
  const status = input.readStatus(candidate, definitionsSourceDirectoriesOf(candidate));
  if (status.kind === "unreadable") {
    return { kind: "unavailable", cause: "git-unreadable", reason: status.reason };
  }
  if (!status.clean) return { kind: "source-dirty", checkout: candidate, paths: status.paths };
  return { kind: "accepted", checkout: candidate, revision: input.running };
};

/** The stable-checkout predicate the recorded-candidate arm consumes. */
export const stableCheckoutOf = (read: InstallGitRead): boolean => read.kind === "resolved";

/** One planned copy of a differing product file. */
export type DefinitionsCopy = {
  readonly name: string;
  readonly subdirectory: "agents" | "commands";
  readonly sourcePath: string;
  readonly destinationPath: string;
};

/** The copy plan over one accepted source and one destination. */
export type DefinitionsCopyPlan = {
  readonly agents: readonly string[];
  readonly commands: readonly string[];
  readonly copies: readonly DefinitionsCopy[];
  readonly identical: readonly string[];
  /** `agents/<name>` or `commands/<name>` for a symlink or directory occupant. */
  readonly blocked: readonly string[];
};

const markdownNamesOf = (names: readonly string[]): readonly string[] =>
  names
    .filter((name) => name.endsWith(".md"))
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

/**
 * Plan the by-name copy (GH-415 §5.1.4, DEC-5).
 *
 * Only the product's own `*.md` names are considered. Identical content is not
 * written, a same-named symlink or directory is blocked by name (never followed,
 * never replaced) while the rest of the set continues, and nothing is removed.
 */
export const planDefinitionsCopy = (input: {
  readonly checkout: string;
  readonly destination: DefinitionsDestination;
  readonly list: (directory: string) => readonly string[];
  readonly stat: (path: string) => InstallFileStat | undefined;
  readonly digest: (path: string) => string | undefined;
}): DefinitionsCopyPlan => {
  const agents = markdownNamesOf(input.list(`${input.checkout}/.opencode/agents`));
  const commands = markdownNamesOf(input.list(`${input.checkout}/.opencode/commands`));
  const copies: DefinitionsCopy[] = [];
  const identical: string[] = [];
  const blocked: string[] = [];
  const subdirectories: readonly ("agents" | "commands")[] = ["agents", "commands"];
  for (const subdirectory of subdirectories) {
    const names = subdirectory === "agents" ? agents : commands;
    const destinationDirectory =
      subdirectory === "agents"
        ? input.destination.agentsDirectory
        : input.destination.commandsDirectory;
    for (const name of names) {
      const sourcePath = `${input.checkout}/.opencode/${subdirectory}/${name}`;
      const destinationPath = `${destinationDirectory}/${name}`;
      const stats = input.stat(destinationPath);
      if (stats !== undefined && (stats.kind === "symlink" || stats.kind === "directory")) {
        blocked.push(`${subdirectory}/${name}`);
        continue;
      }
      const sourceDigest = input.digest(sourcePath);
      const destinationDigest = stats === undefined ? undefined : input.digest(destinationPath);
      if (
        stats !== undefined &&
        sourceDigest !== undefined &&
        destinationDigest !== undefined &&
        sourceDigest === destinationDigest
      ) {
        identical.push(`${subdirectory}/${name}`);
        continue;
      }
      copies.push({ name, subdirectory, sourcePath, destinationPath });
    }
  }
  return { agents, commands, copies, identical, blocked };
};

/**
 * The disposition of one step (GH-415 DM-6).
 *
 * A failed write wins over a blocked name (the run must report the failure it
 * hit); a blocked name wins over a copy (the set is incomplete and the record
 * must not advance); anything copied is `installed`; nothing copied with a
 * recorded group is `unchanged`, and nothing copied without one `adopted`.
 */
export const definitionsDispositionOf = (input: {
  readonly failed: boolean;
  readonly blocked: readonly string[];
  readonly copied: number;
  readonly recorded: boolean;
}): InstallDefinitionsDisposition => {
  if (input.failed) return "failed";
  if (input.blocked.length > 0) return "blocked";
  if (input.copied > 0) return "installed";
  return input.recorded ? "unchanged" : "adopted";
};

/**
 * Build the record group from the destination alone (DM-3).
 *
 * The digest is the rollup over the sorted names and the destination's own
 * per-file digests, so `install status` recomputes it without a source copy.
 */
export const definitionsGroupOf = (input: {
  readonly revision: InstallDefinitionsRevision;
  readonly agents: readonly string[];
  readonly commands: readonly string[];
  readonly destination: DefinitionsDestination;
  readonly digest: (path: string) => string | undefined;
  readonly installedAt: string;
}): InstallDefinitionsRecordGroup => {
  const entries = installDefinitionsEntriesOf({
    agents: input.agents,
    commands: input.commands,
    digestOf: (name) => input.digest(`${input.destination.root}/${name}`),
  });
  return {
    revision: input.revision,
    agents: input.agents,
    commands: input.commands,
    digest: installDefinitionsRollupDigest(entries),
    installedAt: input.installedAt,
  };
};

const sameNames = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((name, index) => name === right[index]);

/**
 * Whether an existing group already names exactly the set that would be written.
 *
 * Used to keep an identical second install byte-for-byte silent: the group is
 * rewritten only when a member other than its instant would change (NFR-1).
 */
export const definitionsGroupMatches = (
  existing: InstallDefinitionsRecordGroup | undefined,
  next: InstallDefinitionsRecordGroup,
): boolean =>
  existing !== undefined &&
  existing.revision.commit === next.revision.commit &&
  existing.revision.dirty === next.revision.dirty &&
  sameNames(existing.agents, next.agents) &&
  sameNames(existing.commands, next.commands) &&
  existing.digest === next.digest;

/** The recorded group of a readable record, if any. */
export const recordedDefinitionsOf = (
  record: InstallRecord | undefined,
): InstallDefinitionsRecordGroup | undefined => record?.definitions;

/**
 * The remedy one non-serviceable disposition names (GH-415 §5.1.9, TQ-4).
 *
 * The three arms are distinguishable: `unavailable` names the bootstrap path,
 * `revision-mismatch` names the rebuild, and `source-dirty` names the offending
 * paths and its two arms (revert and re-run the same artifact, or commit,
 * rebuild at the new commit, and run the new build).
 */
export const definitionsRemedyOf = (input: {
  readonly disposition: InstallDefinitionsDisposition;
  readonly invokedIdentity: string;
  readonly offending?: readonly string[];
  readonly blocked?: readonly string[];
  readonly expectedCommit?: string;
  readonly actualCommit?: string;
  readonly cause?: InstallDefinitionsUnavailableCause;
}): string | undefined => {
  switch (input.disposition) {
    case "installed":
    case "unchanged":
    case "adopted":
      return undefined;
    case "unavailable":
      return input.cause === "git-unreadable"
        ? `the definitions source cannot be read: install \`git\` on PATH and re-run \`${input.invokedIdentity} install\`; the binary is installed and the record keeps its previous definitions claim`
        : "no definitions source is available to this build: bootstrap with `scripts/install.sh --global` from a clone, then rebuild (`bun run build:binary`) and run the new build's `install`";
    case "revision-mismatch":
      return `this build is ${shortCommit(input.expectedCommit ?? "unknown")} but the source checkout is at ${shortCommit(input.actualCommit ?? "unknown")}: rebuild at the checkout's commit with \`bun run build:binary\` and run the new build's \`install\``;
    case "source-dirty":
      return `the definitions source carries uncommitted edits${input.offending === undefined || input.offending.length === 0 ? "" : ` (${input.offending.join(", ")})`}: revert them and re-run the same artifact's \`install\`, or commit them, rebuild at the new commit (\`bun run build:binary\`), and run the new build's \`install\``;
    case "blocked":
      return `${(input.blocked ?? []).join(", ")} cannot be replaced (a symlink or a directory): remove the entry and re-run \`${input.invokedIdentity} install\`; the rest of the set was installed and the record was not advanced`;
    default:
      return `the definitions write failed: correct the destination's rights and re-run \`${input.invokedIdentity} install\`; the previous bytes are in place`;
  }
};

/** The short form of a commit: its leading seven characters. */
export const shortCommit = (commit: string): string => commit.slice(0, 7);

/** A revision's short form with its dirty suffix (GH-415 §5.1.9). */
export const shortRevisionOf = (revision: InstallDefinitionsRevision): string =>
  `${shortCommit(revision.commit)}${revision.dirty ? "-dirty" : ""}`;
