/**
 * Obligation watchlists (GH-438 PH-05; AC-05, DEC-06).
 *
 * Pure by construction: the test file, its relative imports, the test
 * configuration and the CI workflow form each obligation's watchlist. A diff
 * touching any watchlist file is reported to the reviewer with the affected
 * obligations, and a CI workflow or test configuration touch opens an owner
 * gate with no default through the delivered blockers channel.
 */
import type { ContractDocument, ContractProofObligation } from "#contracts";
import { resolveObligationTestPath } from "./obligation-run.js";

/** The closed watchlist file classes (DEC-06). */
export const OBLIGATION_WATCHLIST_CATEGORIES = [
  "test",
  "import",
  "test-config",
  "ci-workflow",
  "command",
] as const;

/** One watchlist file class. */
export type ObligationWatchlistCategory = (typeof OBLIGATION_WATCHLIST_CATEGORIES)[number];

/** The conventional test configuration paths on every obligation's watchlist. */
export const OBLIGATION_WATCHLIST_TEST_CONFIG_PATHS = [
  "package.json",
  "bunfig.toml",
  "tsconfig.json",
  "biome.json",
] as const;

/** The conventional CI workflow path on every obligation's watchlist. */
export const OBLIGATION_WATCHLIST_CI_WORKFLOW_PATHS = [".github/workflows/ci.yml"] as const;

/** One path entry on one obligation's watchlist. */
export type ObligationWatchlistPath = {
  readonly path: string;
  readonly category: ObligationWatchlistCategory;
};

/** One obligation's computed watchlist. */
export type ObligationWatchlistEntry = {
  readonly obligationId: string;
  readonly criterion: string;
  readonly testFile?: string;
  readonly paths: readonly ObligationWatchlistPath[];
};

/** The complete computed watchlist for a contract. */
export type ObligationWatchlist = {
  readonly entries: readonly ObligationWatchlistEntry[];
  readonly paths: readonly ObligationWatchlistPath[];
};

/** One changed file that touches the watchlist, with the affected obligations. */
export type ObligationWatchlistTouch = {
  readonly path: string;
  readonly category: ObligationWatchlistCategory;
  readonly obligationIds: readonly string[];
};

/** The reviewer-facing watchlist report over a changed-path set. */
export type ObligationWatchlistReport = {
  readonly obligations: readonly ObligationWatchlistEntry[];
  readonly touches: readonly ObligationWatchlistTouch[];
  readonly ownerGateRequired: boolean;
  readonly ownerGatePaths: readonly string[];
};

/** One watchlist-derived owner gate the blockers channel materializes. */
export type WatchedOwnerGate = {
  readonly key: string;
  readonly text: string;
  readonly path: string;
  readonly owner: "owner";
};

/** The file reader a watchlist computation consumes; absent means no file text. */
export type WatchlistFileReader = (path: string) => string | undefined;

/** The inputs a watchlist computation reads; every file fact is injected. */
export type ObligationWatchlistInput = {
  readonly document: ContractDocument;
  readonly readFile?: WatchlistFileReader;
  readonly files?: Readonly<Record<string, string>> | ReadonlyMap<string, string>;
  readonly knownPaths?: readonly string[];
  readonly testConfigPaths?: readonly string[];
  readonly ciWorkflowPaths?: readonly string[];
};

/** Normalize a repository-relative POSIX path, collapsing `.` and `..` segments. */
export const normalizeWatchlistPath = (path: string): string => {
  const parts: string[] = [];
  for (const segment of path.replace(/\\/gu, "/").split("/")) {
    if (segment.length === 0 || segment === ".") continue;
    if (segment === "..") {
      parts.pop();
      continue;
    }
    parts.push(segment);
  }
  return parts.join("/");
};

const dirnameOf = (path: string): string => {
  const index = path.lastIndexOf("/");
  return index < 0 ? "" : path.slice(0, index);
};

const joinPath = (base: string, relative: string): string =>
  normalizeWatchlistPath(base.length === 0 ? relative : `${base}/${relative}`);

/** Classify a repository path into its watchlist class, when one applies. */
export const watchlistCategoryOfPath = (path: string): ObligationWatchlistCategory | undefined => {
  const normalized = normalizeWatchlistPath(path);
  if (/^\.github\/workflows\/.+\.(?:ya?ml)$/u.test(normalized)) return "ci-workflow";
  if (
    /(?:^|\/)(?:bunfig\.toml|package\.json|tsconfig[^/]*\.json|biome\.json|vitest\.config\.[cm]?[jt]s|jest\.config\.[cm]?[jt]s)$/u.test(
      normalized,
    )
  ) {
    return "test-config";
  }
  return undefined;
};

const IMPORT_PATTERN = /(?:from\s*|import\s*|require\s*\(\s*)["']([^"']+)["']/gu;

/** Extract the relative import specifiers a source file names. */
export const relativeImportSpecifiers = (source: string): readonly string[] => {
  const found: string[] = [];
  for (const match of source.matchAll(IMPORT_PATTERN)) {
    const specifier = match[1];
    if (specifier === undefined || !specifier.startsWith(".")) continue;
    if (!found.includes(specifier)) found.push(specifier);
  }
  return found;
};

const MODULE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json"] as const;

const candidateExtensions = (path: string): readonly string[] => {
  if (/\.[A-Za-z0-9]+$/u.test(path)) {
    const swapped = path.endsWith(".js")
      ? [path, `${path.slice(0, -3)}.ts`, `${path.slice(0, -3)}.tsx`]
      : [path];
    return swapped;
  }
  return [
    ...MODULE_EXTENSIONS.map((extension) => `${path}${extension}`),
    ...MODULE_EXTENSIONS.map((extension) => `${path}/index${extension}`),
  ];
};

const readerOf = (input: ObligationWatchlistInput): WatchlistFileReader => {
  if (input.readFile !== undefined) return input.readFile;
  const files = input.files;
  if (files === undefined) return () => undefined;
  if (typeof (files as ReadonlyMap<string, string>).get === "function") {
    const map = files as ReadonlyMap<string, string>;
    return (path) => map.get(path);
  }
  const record = files as Readonly<Record<string, string>>;
  return (path) => (Object.hasOwn(record, path) ? record[path] : undefined);
};

const resolveImportPath = (
  importer: string,
  specifier: string,
  readFile: WatchlistFileReader,
): string | undefined => {
  const base = joinPath(dirnameOf(importer), specifier);
  for (const candidate of candidateExtensions(base)) {
    if (readFile(candidate) !== undefined) return candidate;
  }
  return /\.[A-Za-z0-9]+$/u.test(base) ? base : undefined;
};

const importedPathsOf = (
  testFile: string,
  readFile: WatchlistFileReader,
): readonly string[] => {
  const seen = new Set<string>();
  const imported: string[] = [];
  const visit = (path: string): void => {
    if (seen.has(path)) return;
    seen.add(path);
    const source = readFile(path);
    if (source === undefined) return;
    for (const specifier of relativeImportSpecifiers(source)) {
      const resolved = resolveImportPath(path, specifier, readFile);
      if (resolved === undefined || resolved === testFile) continue;
      if (!imported.includes(resolved)) imported.push(resolved);
      visit(resolved);
    }
  };
  visit(testFile);
  return imported;
};

const commandPathsOf = (obligation: ContractProofObligation): readonly string[] => {
  const slot = obligation.command;
  if (slot === undefined) return [];
  if (slot.kind === "spec") {
    return slot.spec.argv.filter(
      (token) => token.includes("/") && token.length > 0 && !token.startsWith("-"),
    );
  }
  return [];
};

const configPathsOf = (input: ObligationWatchlistInput, category: "test-config" | "ci-workflow"): readonly string[] => {
  const explicit =
    category === "test-config"
      ? input.testConfigPaths
      : input.ciWorkflowPaths;
  const discovered = (input.knownPaths ?? []).filter(
    (path) => watchlistCategoryOfPath(path) === category,
  );
  const fallback =
    category === "test-config"
      ? OBLIGATION_WATCHLIST_TEST_CONFIG_PATHS
      : OBLIGATION_WATCHLIST_CI_WORKFLOW_PATHS;
  const source = explicit ?? [...fallback, ...discovered];
  return [...new Set(source.map(normalizeWatchlistPath))].sort();
};

const pathEntriesOf = (
  pairs: readonly { readonly path: string; readonly category: ObligationWatchlistCategory }[],
): readonly ObligationWatchlistPath[] => {
  const byPath = new Map<string, ObligationWatchlistCategory>();
  for (const pair of pairs) {
    const normalized = normalizeWatchlistPath(pair.path);
    if (normalized.length === 0) continue;
    if (!byPath.has(normalized)) byPath.set(normalized, pair.category);
  }
  return [...byPath.entries()]
    .map(([path, category]) => ({ path, category }))
    .sort((left, right) => left.path.localeCompare(right.path));
};

/** Compute the watchlist of every obligation in a stored contract. */
export const computeObligationWatchlist = (
  input: ObligationWatchlistInput,
): ObligationWatchlist => {
  const readFile = readerOf(input);
  const testConfigs = configPathsOf(input, "test-config");
  const ciWorkflows = configPathsOf(input, "ci-workflow");
  const entries: ObligationWatchlistEntry[] = [];
  for (const obligation of input.document.proofs.obligations) {
    const testFile = resolveObligationTestPath(input.document, obligation);
    const pairs: { readonly path: string; readonly category: ObligationWatchlistCategory }[] = [];
    if (testFile !== undefined) {
      pairs.push({ path: testFile, category: "test" });
      for (const imported of importedPathsOf(normalizeWatchlistPath(testFile), readFile)) {
        pairs.push({ path: imported, category: "import" });
      }
    }
    for (const path of commandPathsOf(obligation)) pairs.push({ path, category: "command" });
    for (const path of testConfigs) pairs.push({ path, category: "test-config" });
    for (const path of ciWorkflows) pairs.push({ path, category: "ci-workflow" });
    entries.push({
      obligationId: obligation.id,
      criterion: obligation.criterion,
      ...(testFile === undefined ? {} : { testFile: normalizeWatchlistPath(testFile) }),
      paths: pathEntriesOf(pairs),
    });
  }
  const allPairs = entries.flatMap((entry) => entry.paths);
  return { entries, paths: pathEntriesOf(allPairs) };
};

/**
 * Report the watchlist touches of a changed-path set and the owner gate they
 * require (AC-05, DEC-06).
 *
 * A diff touching a watchlist path names every affected obligation with the
 * path; a CI workflow or test configuration touch requires an owner gate with
 * no default.
 */
export const obligationWatchlistReport = (
  input: ObligationWatchlistInput & { readonly changedPaths: readonly string[] },
): ObligationWatchlistReport => {
  const watchlist = computeObligationWatchlist(input);
  const changed = [...new Set(input.changedPaths.map(normalizeWatchlistPath))].sort();
  const obligationsByPath = new Map<string, string[]>();
  for (const entry of watchlist.entries) {
    for (const pathEntry of entry.paths) {
      const list = obligationsByPath.get(pathEntry.path) ?? [];
      if (!list.includes(entry.obligationId)) list.push(entry.obligationId);
      obligationsByPath.set(pathEntry.path, list);
    }
  }
  const allObligations = watchlist.entries.map((entry) => entry.obligationId);
  const touches: ObligationWatchlistTouch[] = [];
  for (const path of changed) {
    const direct = obligationsByPath.get(path);
    const category =
      watchlistCategoryOfPath(path) ??
      watchlist.paths.find((entry) => entry.path === path)?.category;
    if (direct === undefined && category !== "test-config" && category !== "ci-workflow") {
      continue;
    }
    if (category === undefined) continue;
    touches.push({
      path,
      category,
      obligationIds: [...(direct ?? allObligations)].sort(),
    });
  }
  const ownerGatePaths = touches
    .filter((touch) => touch.category === "ci-workflow" || touch.category === "test-config")
    .map((touch) => touch.path)
    .sort();
  return {
    obligations: watchlist.entries,
    touches,
    ownerGateRequired: ownerGatePaths.length > 0,
    ownerGatePaths,
  };
};

/** The blockers-channel owner gates a watchlist report opens (no default). */
export const watchlistOwnerGatesOf = (
  report: ObligationWatchlistReport,
): readonly WatchedOwnerGate[] =>
  report.touches
    .filter((touch) => touch.category === "ci-workflow" || touch.category === "test-config")
    .map((touch) => ({
      key: `watchlist:${touch.category}:${touch.path}`,
      text: `owner gate: ${touch.category} touch on ${touch.path} affects ${touch.obligationIds.join(", ")}`,
      path: touch.path,
      owner: "owner" as const,
    }));
