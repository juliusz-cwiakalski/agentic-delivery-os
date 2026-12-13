/**
 * The product tree identity (GH-520 PH-02; DEC-02, API-2).
 *
 * One identity over the committed tree entries: each contributes its path, its
 * mode, its type and its blob sha. The identity excludes `.changeset/` and the
 * change's own evidence artifacts under `doc/changes/` while keeping the
 * change's contract, and it applies `verify.evidence-paths` prefixes that the
 * configuration layer already validated under the exclusion rule.
 *
 * Data and types only. The identity is a sha256 digest rendered as lower-case
 * hex at `PRODUCT_TREE_HASH_CHARS`; it stores no schema identifier. The pure
 * digest, the toolchain identity and the tree read port's types are declared
 * here; nothing reads a file, a clock or a network in this module.
 */

/** The digest width of every tree and toolchain identity: lower-case hex sha256. */
export const PRODUCT_TREE_HASH_CHARS = 64 as const;

/** The longest accepted tree path, in characters. */
export const PRODUCT_TREE_MAX_PATH_CHARS = 4096 as const;

/** The most tree entries one read may return. */
export const PRODUCT_TREE_MAX_TREE_ENTRIES = 50_000 as const;

/** The built-in evidence-only exclusion: no step opens a changeset body. */
export const PRODUCT_TREE_CHANGESET_PREFIX = ".changeset/" as const;

/** The change folder's evidence directories, relative to the folder. */
export const PRODUCT_TREE_EVIDENCE_DIRECTORIES = ["candidates/", "readiness-review/"] as const;

/** The change folder's evidence files, relative to the folder. */
export const PRODUCT_TREE_EVIDENCE_FILE_NAMES = ["events.jsonl", "measurements.md"] as const;

/** The change folder's per-identity evidence files, relative to the folder. */
export const PRODUCT_TREE_EVIDENCE_FILE_SUFFIXES = [
  "-pm-notes.yaml",
  "-open-items.yaml",
  "-handovers.yaml",
] as const;

/** One entry of the committed tree. */
export type ProductTreeEntry = {
  readonly path: string;
  readonly mode: string;
  readonly type: string;
  readonly blobSha: string;
};

/** The inputs one identity is computed over. */
export type ProductTreeIdentityInput = {
  /** The committed tree entries at the identity's ref. */
  readonly entries: readonly ProductTreeEntry[];
  /** The change folder, repository-relative and without a trailing slash. */
  readonly changeFolder: string;
  /** The change reference the evidence file names are derived from. */
  readonly changeRef: string;
  /** The validated `verify.evidence-paths` prefixes, in declaration order. */
  readonly evidencePaths?: readonly string[];
};

/** The identity of one committed tree. */
export type ProductTreeIdentity = {
  /** The lower-case hex sha256 over the ordered non-excluded entries. */
  readonly digest: string;
  /** How many committed entries the exclusions removed. */
  readonly excludedPathCount: number;
  /** The ordered prefixes applied, built-ins first. */
  readonly excludedPrefixes: readonly string[];
};

/** The declared toolchain pins the toolchain identity is computed over. */
export type ToolchainPins = {
  /** The `.bun-version` pin. */
  readonly bunVersion: string;
  /** The root `packageManager` field. */
  readonly packageManager: string;
  /** The lockfile digest. */
  readonly lockfileSha: string;
};

/** The identity over the declared toolchain pins. */
export type ToolchainIdentity = {
  readonly digest: string;
  readonly pins: ToolchainPins;
};
