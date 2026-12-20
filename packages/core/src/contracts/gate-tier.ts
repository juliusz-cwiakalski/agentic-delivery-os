/**
 * The declared gate tiers (GH-520 PH-01; DEC-04, DEC-05, API-5).
 *
 * One closed vocabulary and one closed step table: each step identifier maps to
 * one argv vector, the tiers whose membership it carries and the repository
 * paths its verdict reads. The typed `verify.tiers` branch declares the ordered
 * identifiers per tier; the pure projection in `#domain` turns that declaration
 * into the ordered plan both `pnpm check:fast` and the CLI consume, so the two
 * surfaces cannot drift.
 *
 * Data and types only. No caller-supplied token reaches argv, no step runs
 * here, and the table carries no clock, environment or I/O read.
 */

/** The closed tier vocabulary. */
export const GATE_TIER_IDS = ["fast", "full"] as const;

/** One declared tier. */
export type GateTierId = (typeof GATE_TIER_IDS)[number];

/** The gate set the full tier records under; the merge guard reads only this identity. */
export const GATE_SET_FULL = "delivery.merge.gates.v1" as const;

/** The gate set the fast tier records under; it is outside the merge guard's identity. */
export const GATE_SET_FAST = "delivery.gate.fast.v1" as const;

/** The gate set identity per tier. */
export const GATE_SET_BY_TIER = {
  fast: GATE_SET_FAST,
  full: GATE_SET_FULL,
} as const satisfies Record<GateTierId, string>;

/** The configuration key of the ordered tier membership. */
export const GATE_TIERS_CONFIG_KEY = "verify.tiers" as const;

/** The configuration key of the declared extra evidence-only prefixes. */
export const GATE_EVIDENCE_PATHS_CONFIG_KEY = "verify.evidence-paths" as const;

/** The whole-tier wall-clock bound of the fast tier, in milliseconds. */
export const FAST_TIER_TOTAL_BUDGET_MS = 300_000 as const;

/** The per-step wall-clock ceiling of the fast tier, in milliseconds. */
export const FAST_TIER_STEP_CEILING_MS = 120_000 as const;

/** The longest accepted evidence-path prefix, in characters. */
export const GATE_EVIDENCE_PATH_MAX_CHARS = 1024 as const;

/**
 * The closed evidence-path grammar. One entry is a repository-relative POSIX
 * directory prefix of at least two segments, terminated by `/`, with no empty,
 * `.` or `..` segment and no leading `/`; it is never the whole tree, never a
 * path a declared step reads in a way that can change its verdict, and never a
 * path that is not a directory in the committed tree.
 */
export const GATE_EVIDENCE_PATH_GRAMMAR =
  "A repository-relative POSIX directory prefix of at least two segments, terminated by '/', with no empty, '.' or '..' segment and no leading '/', that is a directory in the committed tree and that no declared fast- or full-tier step reads in a way that can change its verdict." as const;

/** One step's declaration: its one argv vector, tier membership and read paths. */
export type GateStepDeclaration = {
  /** The one argv vector; every token is declared here and none is caller-supplied. */
  readonly argv: readonly string[];
  /** The tiers whose membership includes this step. */
  readonly tiers: readonly GateTierId[];
  /** The repository paths whose content can change this step's verdict. */
  readonly inputPaths: readonly string[];
  /** The chain step this fast-only step refines, when it is a declared refinement. */
  readonly refines?: string;
};

/**
 * The closed step table: every identifier maps to one argv vector, its tier
 * membership and the paths it reads. The fast structure step is the declared
 * refinement of the chain's `test` step; every other fast identifier names the
 * same chain step it shares with the full tier.
 */
export const GATE_STEP_TABLE = {
  lint: {
    argv: ["pnpm", "lint"],
    tiers: ["fast", "full"],
    inputPaths: [
      "packages/",
      "tests/",
      "scripts/",
      "tools/",
      ".opencode/",
      "biome.json",
      "package.json",
      "tsconfig.json",
      "tsconfig.base.json",
    ],
  },
  "format:check": {
    argv: ["pnpm", "format:check"],
    tiers: ["fast", "full"],
    inputPaths: [
      "packages/",
      "tests/",
      "scripts/",
      "tools/",
      ".opencode/",
      "biome.json",
      "package.json",
      "tsconfig.json",
      "tsconfig.base.json",
    ],
  },
  typecheck: {
    argv: ["pnpm", "typecheck"],
    tiers: ["fast", "full"],
    inputPaths: ["packages/", "tests/", "tsconfig.json", "tsconfig.base.json"],
  },
  "changeset-precheck": {
    argv: ["bun", "run", "scripts/checks/changeset-precheck.ts"],
    tiers: ["full"],
    inputPaths: [".changeset/"],
  },
  test: {
    argv: ["pnpm", "test"],
    tiers: ["full"],
    inputPaths: [
      "packages/",
      "tests/",
      "scripts/",
      "schemas/",
      "doc/changes/",
      "doc/spec/",
      "doc/decisions/",
      ".opencode/",
      ".ai/",
      ".github/",
      "package.json",
      "bunfig.toml",
      "tsconfig.json",
      "tsconfig.base.json",
    ],
  },
  "test-structure": {
    argv: ["bun", "test", "tests/structure"],
    tiers: ["fast"],
    inputPaths: ["tests/structure/", "packages/", "scripts/checks/", "doc/changes/"],
    refines: "test",
  },
  "check:boundaries": {
    argv: ["pnpm", "check:boundaries"],
    tiers: ["fast", "full"],
    inputPaths: ["packages/", "scripts/checks/", ".dependency-cruiser.cjs", "package.json"],
  },
  "allowlist-tripwire": {
    argv: ["bun", "run", "scripts/checks/allowlist-tripwire.ts"],
    tiers: ["full"],
    inputPaths: ["package.json", "packages/", "scripts/checks/"],
  },
  "check:memory": {
    argv: ["pnpm", "check:memory"],
    tiers: ["full"],
    inputPaths: [".ai/"],
  },
  "check:forbidden-literals": {
    argv: ["pnpm", "check:forbidden-literals"],
    tiers: ["full"],
    inputPaths: ["packages/", "scripts/", ".opencode/", "doc/spec/"],
  },
  "new-code-naming": {
    argv: ["bun", "run", "scripts/checks/new-code-naming.ts"],
    tiers: ["full"],
    inputPaths: ["packages/", "scripts/"],
  },
  "check:vocabulary-prose": {
    argv: ["pnpm", "check:vocabulary-prose"],
    tiers: ["full"],
    inputPaths: [
      "doc/spec/",
      "doc/decisions/",
      "doc/guides/",
      "doc/templates/",
      "packages/",
      ".opencode/",
    ],
  },
  "check:namespace-tree": {
    argv: ["pnpm", "check:namespace-tree"],
    tiers: ["fast", "full"],
    inputPaths: ["packages/", "scripts/checks/"],
  },
  "id-prefix-register": {
    argv: ["bun", "run", "scripts/checks/id-prefix-register.ts"],
    tiers: ["full"],
    inputPaths: ["scripts/checks/id-prefix/", "scripts/checks/id-prefix-register.ts"],
  },
  "harness-seat-binding": {
    argv: ["bun", "run", "scripts/checks/harness-seat-binding.ts"],
    tiers: ["full"],
    inputPaths: [".jaiship/config.yaml", ".opencode/"],
  },
  "prompt-conformance": {
    argv: ["bun", "run", "scripts/checks/prompt-conformance.ts"],
    tiers: ["fast", "full"],
    inputPaths: [".opencode/"],
  },
  "v1-frontmatter": {
    argv: ["bun", "run", "scripts/checks/v1-frontmatter.ts"],
    tiers: ["full"],
    inputPaths: [".opencode/"],
  },
  "help-guide-coverage": {
    argv: ["bun", "run", "scripts/checks/help-guide-coverage.ts"],
    tiers: ["fast", "full"],
    inputPaths: ["packages/cli/", "doc/spec/", "doc/tools/", "doc/guides/"],
  },
  "contract-schema-examples": {
    argv: ["bun", "run", "scripts/checks/contract-schema-examples.ts"],
    tiers: ["fast", "full"],
    inputPaths: ["schemas/", "packages/core/src/contracts/"],
  },
  "surface-map": {
    argv: ["bun", "run", "scripts/checks/surface-map.ts"],
    tiers: ["full"],
    inputPaths: [".jaiship/config.yaml", "doc/changes/"],
  },
  "retired-phase-callers": {
    argv: ["bun", "run", "scripts/checks/retired-phase-callers.ts"],
    tiers: ["full"],
    inputPaths: [".opencode/", ".ai/", "packages/"],
  },
  "exports-parity": {
    argv: ["bun", "run", "scripts/checks/exports-parity.ts"],
    tiers: ["fast", "full"],
    inputPaths: ["packages/", "package.json", "pnpm-lock.yaml"],
  },
} as const satisfies Record<string, GateStepDeclaration>;

/** One declared step identifier. */
export type GateStepIdentifier = keyof typeof GATE_STEP_TABLE;

/**
 * The ordered default cheap static check identifiers run at delivery
 * completion, and the closed citable set for `work.staticChecks` (GH-581).
 */
export const DELIVERY_STATIC_CHECK_IDS = [
  "lint",
  "format:check",
  "check:boundaries",
  "new-code-naming",
] as const satisfies readonly GateStepIdentifier[];

/** One citable cheap static check identifier. */
export type DeliveryStaticCheckId = (typeof DELIVERY_STATIC_CHECK_IDS)[number];

/**
 * The total wall-clock budget shared by the delivery static-check set, in
 * milliseconds (GH-581).
 */
export const DELIVERY_STATIC_CHECK_BUDGET_MS = 180_000 as const;

/** The delivered aggregate chain in its declared order; the full tier names exactly these steps. */
export const GATE_CHAIN_STEP_IDS = [
  "lint",
  "format:check",
  "typecheck",
  "changeset-precheck",
  "test",
  "check:boundaries",
  "allowlist-tripwire",
  "check:memory",
  "check:forbidden-literals",
  "new-code-naming",
  "check:vocabulary-prose",
  "check:namespace-tree",
  "id-prefix-register",
  "harness-seat-binding",
  "prompt-conformance",
  "v1-frontmatter",
  "help-guide-coverage",
  "contract-schema-examples",
  "surface-map",
  "retired-phase-callers",
  "exports-parity",
] as const satisfies readonly GateStepIdentifier[];

/** The fast tier's declared membership, in its ordered plan. */
export const FAST_TIER_STEP_IDS = [
  "lint",
  "format:check",
  "typecheck",
  "test-structure",
  "check:boundaries",
  "prompt-conformance",
  "help-guide-coverage",
  "contract-schema-examples",
  "exports-parity",
  "check:namespace-tree",
] as const satisfies readonly GateStepIdentifier[];

/** The declared ordered membership per tier. */
export const GATE_TIER_STEP_IDS = {
  fast: FAST_TIER_STEP_IDS,
  full: GATE_CHAIN_STEP_IDS,
} as const satisfies Record<GateTierId, readonly GateStepIdentifier[]>;

/** One ordered tier declaration as the typed `verify.tiers` branch serves it. */
export type VerifyTiersDeclaration = {
  readonly fast: readonly string[];
  readonly full: readonly string[];
};

/** One step of a projected plan. */
export type GatePlanStep = {
  readonly identifier: GateStepIdentifier;
  readonly argv: readonly string[];
  readonly inputPaths: readonly string[];
};
