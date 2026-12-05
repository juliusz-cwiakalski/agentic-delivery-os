/**
 * Bounded discovery and one-shot reads of the legacy provider-policy sources
 * (GH-350 F-6, DM-7; GH-375, TDR-0087).
 *
 * Sources are the legacy profile directory (`<home>/<priorDirectoryName>/config/
 * profiles/*.sh`) and the pre-iteration hook
 * (`<home>/<priorDirectoryName>/hooks/pre-opencode-iteration`); the command's
 * flags override either path, and `--file` names profile files by bare
 * basename. Each selected present source is opened at most once and bounded by
 * the three declared caps, and the unit of refusal is the source: a source that
 * is absent by name, unreadable, or over a cap is recorded as skipped while the
 * others are read. Nothing here parses content: the pure migration grammar does
 * that, so no value ever reaches this edge.
 */
import {
  PROVIDER_MIGRATE_MAX_SOURCES,
  PROVIDER_MIGRATE_SOURCE_MAX_BYTES,
  PROVIDER_MIGRATE_SOURCE_MAX_LINES,
} from "@delivery-os/core/contracts";
import type { FileSystemFacts } from "./config-source.js";

/** The filesystem facts a migration read needs; listing is required for a directory. */
export type ProviderMigrateFileSystem = FileSystemFacts & {
  readonly readDirectory?: (path: string) => readonly string[];
};

export type ProviderMigrateSourceKind = "profiles" | "hook";

export type ProviderMigrateSourceRefusalReason =
  | "no-source"
  | "unreadable-source"
  | "oversized-source";

export type ProviderMigrateSourcesFailure = {
  readonly ok: false;
  readonly reason: ProviderMigrateSourceRefusalReason;
  readonly summary: string;
  readonly source?: string;
};

export type ProviderMigrateSourceFile = {
  readonly kind: ProviderMigrateSourceKind;
  readonly path: string;
  readonly text: string;
  readonly bytes: number;
  readonly lines: number;
};

/**
 * One verdict row per selected source. The states are a discriminated union so a
 * skipped row always carries its closed reason and a read row always carries its
 * byte count. The reader's declared-bound message is carried on the skip detail
 * (`ProviderMigrateSourceSkip`), never on the report row.
 */
export type ProviderMigrateSourceState =
  | {
      readonly kind: ProviderMigrateSourceKind;
      readonly path: string;
      readonly state: "read";
      readonly bytes: number;
    }
  | {
      readonly kind: ProviderMigrateSourceKind;
      readonly path: string;
      readonly state: "absent";
    }
  | {
      readonly kind: ProviderMigrateSourceKind;
      readonly path: string;
      readonly state: "skipped";
      readonly reason: ProviderMigrateSourceRefusalReason;
      readonly line?: number;
    };

/**
 * One skipped source with the bound/condition detail the refusal summary needs.
 * The detail is a declared message about the source's classification, never
 * content from it; the report row (DM-2) carries only path, reason and line.
 */
export type ProviderMigrateSourceSkip = {
  readonly kind: ProviderMigrateSourceKind;
  readonly path: string;
  readonly reason: ProviderMigrateSourceRefusalReason;
  readonly summary: string;
  readonly line?: number;
};

export type ProviderMigrateSourcesRead =
  | {
      readonly ok: true;
      readonly sources: readonly ProviderMigrateSourceFile[];
      readonly states: readonly ProviderMigrateSourceState[];
      readonly skips: readonly ProviderMigrateSourceSkip[];
      /** A content-free diagnostic for a selection that resolved no directory. */
      readonly notice?: string;
    }
  | ProviderMigrateSourcesFailure;

export type ProviderMigrateSourcesInput = {
  readonly homeDirectory: string;
  /**
   * The prior identity's configuration-directory name (for example
   * `.delivery-os`), which is the brand-derived `.<priorWorkingName>` directory.
   * Absent means the invoking identity declares no prior identity, so the legacy
   * identity does not exist.
   */
  readonly priorDirectoryName?: string;
  readonly profilesDir?: string;
  readonly hookPath?: string;
  /**
   * The explicit profile-file selection (GH-375 F-3, DEC-4): bare `.sh`
   * basenames already validated at invocation, sorted and deduplicated here so
   * flag order and repetition are not inputs. The directory is never listed
   * when this set is present.
   */
  readonly files?: readonly string[];
  readonly fs: ProviderMigrateFileSystem;
};

const NO_PRIOR_IDENTITY = "(no prior identity declared)" as const;

const join = (...parts: readonly string[]): string =>
  parts
    .join("/")
    .replaceAll(/\/{2,}/gu, "/")
    .replace(/\/$/u, "");

const refuse = (
  reason: ProviderMigrateSourceRefusalReason,
  summary: string,
  source?: string,
): ProviderMigrateSourcesFailure => ({
  ok: false,
  reason,
  summary,
  ...(source === undefined ? {} : { source }),
});

const unreadable = (path: string): ProviderMigrateSourcesFailure =>
  refuse("unreadable-source", "cannot be read as one regular file", path);

type SourceReadOutcome =
  | { readonly ok: true; readonly source: ProviderMigrateSourceFile }
  | {
      readonly ok: false;
      readonly reason: ProviderMigrateSourceRefusalReason;
      readonly summary: string;
    };

/** Read one source once and enforce the byte and line caps. */
const readSource = (
  input: ProviderMigrateSourcesInput,
  kind: ProviderMigrateSourceKind,
  path: string,
): SourceReadOutcome => {
  // Size first: an oversized path is refused from its stat entry and its text is
  // never allocated. The post-read byte/line checks below stay as defence in
  // depth for injected facts that cannot supply a size.
  const declaredSize = input.fs.size?.(path);
  if (declaredSize !== undefined && declaredSize > PROVIDER_MIGRATE_SOURCE_MAX_BYTES) {
    return {
      ok: false,
      reason: "oversized-source",
      summary: `is ${declaredSize} bytes; PROVIDER_MIGRATE_SOURCE_MAX_BYTES = ${PROVIDER_MIGRATE_SOURCE_MAX_BYTES}`,
    };
  }
  let text: string;
  try {
    text = input.fs.readText(path);
  } catch {
    return {
      ok: false,
      reason: "unreadable-source",
      summary: "cannot be read as one regular file",
    };
  }
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > PROVIDER_MIGRATE_SOURCE_MAX_BYTES) {
    return {
      ok: false,
      reason: "oversized-source",
      summary: `is ${bytes} bytes; PROVIDER_MIGRATE_SOURCE_MAX_BYTES = ${PROVIDER_MIGRATE_SOURCE_MAX_BYTES}`,
    };
  }
  const lines = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
  if (lines > PROVIDER_MIGRATE_SOURCE_MAX_LINES) {
    return {
      ok: false,
      reason: "oversized-source",
      summary: `is ${lines} lines; PROVIDER_MIGRATE_SOURCE_MAX_LINES = ${PROVIDER_MIGRATE_SOURCE_MAX_LINES}`,
    };
  }
  return { ok: true, source: { kind, path, text, bytes, lines } };
};

/**
 * Discover and read the legacy sources.
 *
 * An absent source kind is reported `absent`, never an error. A selected
 * present source that is unreadable or over a declared cap is a skip entry, and
 * a named `--file` target that is absent is skipped `no-source`; neither aborts
 * another source. Two whole-run failures remain: an empty selected set
 * (`no-source`) and a profiles directory that cannot be listed when no
 * `--file` is given (`unreadable-source`), because selection itself failed.
 */
export const readProviderMigrateSources = (
  input: ProviderMigrateSourcesInput,
): ProviderMigrateSourcesRead => {
  const prior = input.priorDirectoryName;
  const profilesDirectory =
    input.profilesDir ??
    (prior === undefined ? undefined : join(input.homeDirectory, prior, "config", "profiles"));
  const hookPath =
    input.hookPath ??
    (prior === undefined
      ? undefined
      : join(input.homeDirectory, prior, "hooks", "pre-opencode-iteration"));

  const sources: ProviderMigrateSourceFile[] = [];
  const states: ProviderMigrateSourceState[] = [];
  const skips: ProviderMigrateSourceSkip[] = [];
  let selectedCount = 0;

  const pushSkip = (
    kind: ProviderMigrateSourceKind,
    path: string,
    reason: ProviderMigrateSourceRefusalReason,
    summary: string,
    line?: number,
  ): void => {
    states.push({
      kind,
      path,
      state: "skipped",
      reason,
      ...(line === undefined ? {} : { line }),
    });
    skips.push({
      kind,
      path,
      reason,
      summary,
      ...(line === undefined ? {} : { line }),
    });
  };

  const readOne = (kind: ProviderMigrateSourceKind, path: string): void => {
    selectedCount += 1;
    if (selectedCount > PROVIDER_MIGRATE_MAX_SOURCES) {
      pushSkip(
        kind,
        path,
        "oversized-source",
        `declares more than PROVIDER_MIGRATE_MAX_SOURCES = ${PROVIDER_MIGRATE_MAX_SOURCES}`,
      );
      return;
    }
    const read = readSource(input, kind, path);
    if (!read.ok) {
      pushSkip(kind, path, read.reason, read.summary);
      return;
    }
    sources.push(read.source);
    states.push({ kind, path, state: "read", bytes: read.source.bytes });
  };

  const named = input.files === undefined ? undefined : [...new Set(input.files)].sort();
  const hasNamedSelection = named !== undefined && named.length > 0;
  let notice: string | undefined;

  if (hasNamedSelection) {
    // `--file` present: the directory is never listed. Each named file is
    // resolved under the declared directory (or its bare basename when no
    // directory can be constructed).
    if (profilesDirectory === undefined) {
      notice =
        "the legacy profiles directory is not declared; pass --profiles-dir or declare a prior identity";
      for (const name of named as readonly string[]) {
        pushSkip(
          "profiles",
          name,
          "no-source",
          "the declared profiles directory is not resolvable",
        );
      }
    } else {
      for (const name of named as readonly string[]) {
        const path = join(profilesDirectory, name);
        if (!input.fs.exists(path)) {
          pushSkip("profiles", path, "no-source", "does not exist");
          continue;
        }
        readOne("profiles", path);
      }
    }
  } else {
    // Profiles: the directory's `.sh` files, sorted so directory order is never
    // an input, each source read and classified on its own.
    const profilesPath = profilesDirectory ?? NO_PRIOR_IDENTITY;
    if (profilesDirectory === undefined || !input.fs.exists(profilesDirectory)) {
      states.push({ kind: "profiles", path: profilesPath, state: "absent" });
    } else {
      const list = input.fs.readDirectory;
      if (list === undefined) return unreadable(profilesDirectory);
      let entries: readonly string[];
      try {
        entries = [...list(profilesDirectory)];
      } catch {
        return unreadable(profilesDirectory);
      }
      const files = entries.filter((entry) => entry.endsWith(".sh")).sort();
      if (files.length === 0) {
        states.push({ kind: "profiles", path: profilesDirectory, state: "absent" });
      } else {
        for (const file of files) readOne("profiles", join(profilesDirectory, file));
      }
    }
  }

  // Hook: one file, read once; its governance is independent of `--file`.
  const hookLabel = hookPath ?? NO_PRIOR_IDENTITY;
  if (hookPath !== undefined && input.fs.exists(hookPath)) {
    readOne("hook", hookPath);
  } else {
    states.push({ kind: "hook", path: hookLabel, state: "absent" });
  }

  if (!hasNamedSelection && selectedCount === 0) {
    return refuse(
      "no-source",
      "neither the legacy profile directory nor the hook exists; declare provider policy in configuration, or pass --profiles-dir/--hook",
    );
  }
  return {
    ok: true,
    sources,
    states,
    skips,
    ...(notice === undefined ? {} : { notice }),
  };
};
