/**
 * GH-375 — the journaled migration fact source (test plan section 6.2).
 *
 * One recorder serves every case, so "read once", "never opened", "never
 * listed", "size checked before read" and "contained" are positive
 * observations rather than absences. Data and helpers only; never a suite.
 */
import { dirname } from "node:path";

export type MigrateJournal = {
  readonly reads: string[];
  readonly exists: string[];
  readonly lists: string[];
  readonly sizes: string[];
};

export type MigrateFactsInput = {
  readonly files?: Readonly<Record<string, string>>;
  readonly directories?: Readonly<Record<string, readonly string[]>>;
  readonly declaredSizes?: Readonly<Record<string, number>>;
  readonly failRead?: readonly string[];
  readonly failList?: readonly string[];
  readonly missing?: readonly string[];
};

export type RecordedMigrateFacts = {
  readonly facts: {
    readonly exists: (path: string) => boolean;
    readonly readText: (path: string) => string;
    readonly readDirectory: (path: string) => readonly string[];
    readonly size?: (path: string) => number | undefined;
  };
  readonly journal: MigrateJournal;
};

export const recordedMigrateFacts = (input: MigrateFactsInput): RecordedMigrateFacts => {
  const files = input.files ?? {};
  const directories = input.directories ?? {};
  const missing = new Set(input.missing ?? []);
  const failRead = new Set(input.failRead ?? []);
  const failList = new Set(input.failList ?? []);
  const reads: string[] = [];
  const exists: string[] = [];
  const lists: string[] = [];
  const sizes: string[] = [];
  return {
    facts: {
      exists: (path) => {
        exists.push(path);
        if (missing.has(path)) return false;
        return Object.hasOwn(files, path) || Object.hasOwn(directories, path);
      },
      readText: (path) => {
        reads.push(path);
        if (failRead.has(path)) throw new Error(`unreadable: ${path}`);
        const text = files[path];
        if (text === undefined) throw new Error(`absent: ${path}`);
        return text;
      },
      readDirectory: (path) => {
        lists.push(path);
        if (failList.has(path)) throw new Error(`unlistable: ${path}`);
        return directories[path] ?? [];
      },
      size: (path) => {
        sizes.push(path);
        return input.declaredSizes?.[path];
      },
    },
    journal: { reads, exists, lists, sizes },
  };
};

/** Return every journaled path that is not a descendant of `root`. */
export const expectInside = (root: string, journal: MigrateJournal): string[] => {
  const all = [...journal.reads, ...journal.exists, ...journal.lists, ...journal.sizes];
  const normalized = root.endsWith("/") ? root : `${root}/`;
  return all.filter((path) => path !== root && !path.startsWith(normalized));
};

/** The parent directory of a path, for materialising fixture maps under a root. */
export const directoryOf = (path: string): string => dirname(path);
