/**
 * The product tree identity (GH-520 PH-02; DEC-02, API-2).
 *
 * Pure domain code. One deterministic digest over the committed tree entries
 * (mode, type, blob sha and path per entry), the evidence-only exclusions and
 * the toolchain identity over the declared pins. Nothing here reads a file, the
 * working tree, a clock or a network; the adapter hands the bounded entry list
 * in and the configuration layer validates every declared evidence prefix
 * before it reaches this module.
 */
import {
  PRODUCT_TREE_CHANGESET_PREFIX,
  PRODUCT_TREE_EVIDENCE_DIRECTORIES,
  PRODUCT_TREE_EVIDENCE_FILE_NAMES,
  PRODUCT_TREE_EVIDENCE_FILE_SUFFIXES,
  type ProductTreeEntry,
  type ProductTreeIdentity,
  type ProductTreeIdentityInput,
  type ToolchainIdentity,
  type ToolchainPins,
} from "#contracts";
import { sha256Hex } from "./sha256.js";

/** The folder form the exclusion prefixes use: one trailing slash, never doubled. */
const folderPrefix = (folder: string): string => (folder.endsWith("/") ? folder : `${folder}/`);

/**
 * The ordered exclusion prefixes one identity applies: the built-ins first
 * (`.changeset/`, then the change folder's evidence directories, files and
 * per-identity files), then the validated `verify.evidence-paths` prefixes in
 * their declaration order. The change's own contract is never a prefix.
 */
export const productTreeExcludedPrefixes = (
  input: Pick<ProductTreeIdentityInput, "changeFolder" | "changeRef" | "evidencePaths">,
): readonly string[] => {
  const folder = folderPrefix(input.changeFolder);
  const prefixes: string[] = [PRODUCT_TREE_CHANGESET_PREFIX];
  for (const directory of PRODUCT_TREE_EVIDENCE_DIRECTORIES) prefixes.push(`${folder}${directory}`);
  for (const file of PRODUCT_TREE_EVIDENCE_FILE_NAMES) prefixes.push(`${folder}${file}`);
  for (const suffix of PRODUCT_TREE_EVIDENCE_FILE_SUFFIXES) {
    prefixes.push(`${folder}chg-${input.changeRef}${suffix}`);
  }
  for (const evidencePath of input.evidencePaths ?? []) prefixes.push(evidencePath);
  return prefixes;
};

/** True when one committed path is excluded by one ordered prefix list. */
const isExcluded = (path: string, prefixes: readonly string[]): boolean =>
  prefixes.some((prefix) => (prefix.endsWith("/") ? path.startsWith(prefix) : path === prefix));

/**
 * The paths that make the working tree dirty for a reuse decision: every
 * reported path that is part of the identity. A modification confined to an
 * excluded evidence artifact is not dirty.
 */
export const productTreeDirtyPaths = (
  paths: readonly string[],
  excludedPrefixes: readonly string[],
): readonly string[] => paths.filter((path) => !isExcluded(path, excludedPrefixes));

/**
 * The identity of one committed tree: the sha256 over the non-excluded entries
 * in path order, each contributing mode, type, blob sha and path. An entry set
 * that repeats a path is hashed as given; the adapter's read is the boundary
 * that owns tree well-formedness.
 */
export const productTreeIdentity = (input: ProductTreeIdentityInput): ProductTreeIdentity => {
  const excludedPrefixes = productTreeExcludedPrefixes(input);
  const kept: ProductTreeEntry[] = [];
  for (const entry of input.entries) {
    if (!isExcluded(entry.path, excludedPrefixes)) kept.push(entry);
  }
  kept.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  const canonical = kept
    .map((entry) => `${entry.mode} ${entry.type} ${entry.blobSha} ${entry.path}\n`)
    .join("");
  return {
    digest: sha256Hex(canonical),
    excludedPathCount: input.entries.length - kept.length,
    excludedPrefixes,
  };
};

/**
 * The merge-base identity: the same digest and the same exclusions over the
 * entries of the declared integration base's merge base. The caller reads that
 * ref through the same port; this function only fixes the computation.
 */
export const mergeBaseProductTreeIdentity = (
  input: ProductTreeIdentityInput,
): ProductTreeIdentity => productTreeIdentity(input);

/** The identity over the declared toolchain pins, in their fixed order. */
export const toolchainIdentity = (pins: ToolchainPins): ToolchainIdentity => ({
  digest: sha256Hex(
    `bun-version ${pins.bunVersion}\npackageManager ${pins.packageManager}\nlockfile ${pins.lockfileSha}\n`,
  ),
  pins,
});
