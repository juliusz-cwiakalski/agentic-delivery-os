import type {
  ConfigFailure,
  ConfigNodeOrigins,
  ConfigOrigin,
  ConfigValue,
  DaemonImplementedTransport,
  DaemonSettings,
  PlatformPollSettings,
  PollPlatform,
  PollSettings,
  QueueParkConditionType,
  Result,
} from "#contracts";
import {
  DAEMON_DECLARED_TRANSPORTS,
  DAEMON_DEFAULT_HEARTBEAT_CYCLE_MS,
  DAEMON_DEFAULT_HEARTBEAT_INTERVAL_MS,
  DAEMON_DEFAULT_LOCK_STALENESS_MS,
  DAEMON_DEFAULT_POLL_INTERVAL_MS,
  DAEMON_DEFAULT_RECONCILE_MAX_LANES,
  DAEMON_DEFAULT_RESPONSE_TIMEOUT_MS,
  DAEMON_DEFAULT_SUBSCRIPTION_BUFFER,
  DAEMON_DEFAULT_WATCH_POLL_INTERVAL_MS,
  DAEMON_IMPLEMENTED_TRANSPORTS,
  DAEMON_MAX_FRAME_BYTES,
  POLL_PLATFORMS,
  QUEUE_PARK_CONDITION_TYPES,
  QUEUE_PARK_RECHECK_DEFAULTS,
} from "#contracts";

type DefaultMetadata = { readonly defaultOrigin?: ConfigOrigin & { readonly layer: "defaults" } };

type FieldMeta = {
  readonly nullable?: boolean;
  readonly deprecated?: boolean;
  readonly env?: boolean;
  readonly flag?: string;
} & (
  | {
      readonly required: true;
      readonly source: "environment-only";
      readonly default?: never;
      readonly defaultOrigin?: never;
    }
  | { readonly required?: false; readonly source: "environment-only" }
  | { readonly required?: boolean; readonly source?: "machine-path" }
);
type Defaultable<T> =
  | { readonly default?: never; readonly defaultOrigin?: never }
  | ({ readonly default: T } & DefaultMetadata);
export type ScalarField = FieldMeta &
  (
    | ({ readonly type: "string" } & Defaultable<string>)
    | ({ readonly type: "number" } & Defaultable<number>)
    | ({ readonly type: "boolean" } & Defaultable<boolean>)
  );
export type ListField = FieldMeta & {
  readonly type: "array";
  readonly items: CatalogField;
} & Defaultable<readonly ConfigValue[]>;
export type MapField = FieldMeta & {
  readonly type: "object";
  readonly fields: Readonly<Record<string, CatalogField>>;
} & Defaultable<Readonly<Record<string, ConfigValue>>>;
/** A dynamic-name map: any child key, one declared value shape (GH-182 PD-F). */
export type RecordField = FieldMeta & {
  readonly type: "record";
  readonly value: CatalogField;
} & Defaultable<Readonly<Record<string, ConfigValue>>>;
/** An additive union field: any one of the declared variants (GH-396 DEC-02). */
export type UnionField = FieldMeta & {
  readonly type: "union";
  readonly variants: readonly CatalogField[];
} & Defaultable<ConfigValue>;
export type CatalogField = ScalarField | ListField | MapField | RecordField | UnionField;
export type ConfigCatalog = Readonly<Record<string, CatalogField>>;

/** Bootstrap identity is supplied before discovery; it is never a resolved key. */
export const BOOTSTRAP_DESCRIPTOR = {
  workingName: { type: "string", required: true },
} as const;
/**
 * The credential source-key declaration shape (DM-1): the four closed styles
 * with their per-style explicit keys. The style-conditional field semantics
 * (which keys a style requires and refuses) are validated at configuration
 * load by the shared source-key validator.
 */
const CREDENTIAL_SOURCE_KEY_FIELDS = {
  style: { type: "string", required: true },
  name: { type: "string" },
  suffix: { type: "string" },
  program: { type: "string" },
  args: { type: "array", items: { type: "string" } },
  timeoutMs: { type: "number" },
  harness: { type: "string" },
  integrationId: { type: "string" },
} as const;

const PROVIDER_CREDENTIAL_VALUE = {
  type: "object",
  required: true,
  fields: {
    sourceKey: {
      type: "object",
      required: true,
      fields: CREDENTIAL_SOURCE_KEY_FIELDS,
    },
  },
} as const satisfies CatalogField;

/**
 * The declarable tracker credential reference (DM-5). The shipped default is
 * exactly the hard-coded value it replaces: the literal `GITHUB_TOKEN`
 * environment variable (defaults.ts).
 */
const GITHUB_BRANCH = {
  type: "object",
  fields: {
    credential: {
      type: "object",
      fields: {
        sourceKey: {
          type: "object",
          required: true,
          fields: CREDENTIAL_SOURCE_KEY_FIELDS,
        },
      },
    },
  },
} as const satisfies CatalogField;

const JIRA_WORKFLOW_STATE_FIELD = {
  type: "object",
  required: true,
  fields: {
    nativeStatus: { type: "string", required: true },
    deliveryState: { type: "string", required: true },
    transitionMechanism: { type: "string", required: true },
  },
} as const satisfies CatalogField;

/**
 * The Jira tracker branch (GH-336 DEC-01): the declarable credential reference
 * mirroring `github.credential` plus the per-issue-key-prefix workflow map
 * record validated at startup by `resolveJiraSettings`.
 */
const JIRA_BRANCH = {
  type: "object",
  fields: {
    credential: {
      type: "object",
      fields: {
        sourceKey: {
          type: "object",
          required: true,
          fields: CREDENTIAL_SOURCE_KEY_FIELDS,
        },
      },
    },
    workflows: {
      type: "record",
      value: {
        type: "object",
        fields: {
          states: { type: "array", items: JIRA_WORKFLOW_STATE_FIELD },
        },
      },
    },
  },
} as const satisfies CatalogField;

const PROVIDER_PEAK = {
  type: "object",
  fields: {
    timezone: { type: "string", default: "UTC" },
    startSecondsOfDay: { type: "number", required: true },
    endSecondsOfDay: { type: "number", required: true },
    bufferSeconds: { type: "number", default: 0 },
    days: { type: "array", items: { type: "string" } },
  },
} as const satisfies CatalogField;

const PROVIDER_QUOTA = {
  type: "object",
  fields: {
    enabled: { type: "boolean", default: true },
    endpoint: { type: "string", required: true },
    credentialRef: { type: "string", required: true },
    timeoutMs: { type: "number", default: 15000 },
    thresholdPercent: { type: "number", default: 100 },
    maxSleepLoops: { type: "number", default: 24 },
    outageParkTtlSeconds: { type: "number", default: 300 },
    credentialParkTtlSeconds: { type: "number", default: 900 },
    capParkTtlSeconds: { type: "number", default: 300 },
  },
} as const satisfies CatalogField;

const PROVIDER_ENTRY_VALUE = {
  type: "object",
  required: true,
  fields: {
    class: { type: "string", required: true },
    enabled: { type: "boolean", default: true },
    peak: PROVIDER_PEAK,
    quota: PROVIDER_QUOTA,
  },
} as const satisfies CatalogField;

const PROVIDER_CHAIN_VALUE = {
  type: "object",
  required: true,
  fields: {
    entries: { type: "array", items: { type: "string" }, required: true },
    allowPaidFallback: { type: "boolean", default: false },
  },
} as const satisfies CatalogField;

/**
 * The typed `provider.profiles` branch (GH-234 F-1, DM-1..DM-5).
 *
 * Dynamic-name maps use the `record` field kind (tiers, profiles, rungs, watch
 * targets); lists replace whole (preference chain, goal priorities); fixed
 * subshapes keep exact unknown-key discipline. The branch ships empty by
 * default (DEC-9), so a fresh installation declares nothing and fails closed.
 */
const PROVIDER_PROFILE_SEAT = {
  type: "object",
  required: true,
  fields: {
    model: { type: "string", required: true },
    pacingClass: { type: "string", required: true },
    capability: { type: "string", required: true },
    envName: { type: "string" },
  },
} as const satisfies CatalogField;

const PROVIDER_PROFILE_PEAK_WINDOW = {
  type: "object",
  required: true,
  fields: {
    timezone: { type: "string", default: "UTC" },
    startSecondsOfDay: { type: "number", required: true },
    endSecondsOfDay: { type: "number", required: true },
    multiplier: { type: "number", required: true },
    bufferBeforeSeconds: { type: "number", required: true },
    bufferAfterSeconds: { type: "number", required: true },
    days: { type: "array", items: { type: "string" } },
  },
} as const satisfies CatalogField;

/**
 * GH-294 F-2/DM-3 — per-profile peak-window rules as versioned profile data.
 * Validation semantics (the declared zone grammar, duplicate refusal, grace
 * bound) live in the provider rule parser; the catalog declares only the shapes
 * so the resolver passes declared values through.
 */
const PROVIDER_PROFILE_PEAK_WINDOWS = {
  type: "object",
  fields: {
    graceSeconds: { type: "number", required: true },
    windows: { type: "array", items: PROVIDER_PROFILE_PEAK_WINDOW, required: true },
  },
} as const satisfies CatalogField;

const PROVIDER_PROFILE_PEAK_POLICY = {
  type: "object",
  fields: {
    enabled: { type: "boolean", default: true },
    override: PROVIDER_PROFILE_PEAK_WINDOWS,
  },
} as const satisfies CatalogField;

const PROVIDER_PROFILE_VALUE = {
  type: "object",
  required: true,
  fields: {
    tier: { type: "string", required: true },
    providers: { type: "array", items: { type: "string" }, required: true },
    seats: { type: "record", value: PROVIDER_PROFILE_SEAT, required: true },
    agentOverrides: { type: "record", value: { type: "string" } },
    peakWindows: PROVIDER_PROFILE_PEAK_WINDOWS,
    peakPolicy: PROVIDER_PROFILE_PEAK_POLICY,
  },
} as const satisfies CatalogField;

const PROVIDER_PACING_RUNG = {
  type: "object",
  required: true,
  fields: {
    thresholdPercent: { type: "number", required: true },
    executionModel: { type: "string", required: true },
  },
} as const satisfies CatalogField;

const PROVIDER_WATCH_TARGET = {
  type: "object",
  required: true,
  fields: {
    mapping: { type: "string", required: true },
    endpoint: { type: "string", required: true },
    credentialRef: { type: "string", required: true },
    floor: { type: "number" },
    thresholdPercent: { type: "number" },
    // The declared balance basis for a DeepSeek target. The grammar (three
    // uppercase letters) belongs to the watch-target validator; the catalog
    // owns the shape only, so no default and no enum is declared here.
    currency: { type: "string" },
    // The observation-freshness bound (GH-350 F-7). The effective default (900)
    // is applied policy-side; this declaration is shape metadata, so an omitted
    // bound carries no defaults-layer origin. Positivity is refused by the
    // consumer that honours the bound.
    maxAgeSeconds: { type: "number" },
    // GH-420 headroom/expiration/burn-window policy; the defaults (80/50/3600)
    // are applied policy-side, so the catalog declares shapes only.
    headroomPercent: { type: "number" },
    expirePercent: { type: "number" },
    burnWindowSeconds: { type: "number" },
  },
} as const satisfies CatalogField;

const PROVIDER_PROFILES = {
  type: "object",
  fields: {
    tiers: {
      type: "record",
      value: {
        type: "object",
        fields: { description: { type: "string" } },
      },
    },
    profiles: { type: "record", value: PROVIDER_PROFILE_VALUE },
    preferenceChain: {
      type: "object",
      fields: {
        base: { type: "string", required: true },
        fallbacks: { type: "array", items: { type: "string" } },
      },
    },
    pacing: {
      type: "object",
      fields: {
        goalPriorities: { type: "array", items: { type: "string" } },
        tailThresholdPercent: { type: "number" },
        rungs: { type: "record", value: PROVIDER_PACING_RUNG },
      },
    },
    watch: { type: "record", value: PROVIDER_WATCH_TARGET },
    envRecord: {
      type: "object",
      fields: {
        header: { type: "string" },
        namePattern: { type: "string" },
        maxBytes: { type: "number" },
        maxLineBytes: { type: "number" },
        maxRecords: { type: "number" },
      },
    },
  },
} as const satisfies CatalogField;

/**
 * One declared spend ceiling (GH-350 F-2, DM-2; TDR-0059).
 *
 * The catalog pins the child *shape* only: `enabled` defaults to `true`, and
 * `scope`, `basis` and `ceiling` are required for every declared budget. The
 * conditional `windowSeconds` rule (required for `scope: window`, refused on
 * `scope: ticket`) and the closed scope/basis vocabularies are semantic and
 * validated fail-closed by the provider rule parser, which names the offending
 * field path. `entries` is a list of declared descriptor names and replaces
 * whole on merge. The record ships empty: no ceiling is invented.
 */
const PROVIDER_BUDGET_VALUE = {
  type: "object",
  required: true,
  fields: {
    enabled: { type: "boolean", default: true },
    scope: { type: "string", required: true },
    basis: { type: "string", required: true },
    ceiling: { type: "number", required: true },
    windowSeconds: { type: "number" },
    entries: { type: "array", items: { type: "string" } },
  },
} as const satisfies CatalogField;

/**
 * One declared gate entry (GH-225 DM-4). The closed recipe vocabulary and the
 * mandatory-built-in / reserved-id rules are semantic and validated by the
 * merge domain; this schema pins the entry shape.
 */
const MERGE_GATE_ENTRY = {
  type: "object",
  required: true,
  fields: {
    id: { type: "string", required: true },
    recipe: { type: "string", required: true },
    surface: { type: "string", required: true },
    class: { type: "string" },
    job: { type: "string" },
  },
} as const satisfies CatalogField;

/** The typed `merge` branch (GH-225 F-1, F-2, F-6). */
const MERGE_BRANCH = {
  type: "object",
  fields: {
    "gate-freshness": { type: "number" },
    gates: {
      type: "object",
      fields: {
        schemaVersion: { type: "string", required: true },
        entries: { type: "array", items: MERGE_GATE_ENTRY, required: true },
      },
    },
    "deploy-expectations": {
      type: "object",
      fields: {
        steps: { type: "array", items: { type: "string" } },
        artifacts: { type: "array", items: { type: "string" } },
      },
    },
    // GH-568: the held-landing budget in seconds; defaults to 1800.
    "held-landing-budget": { type: "number" },
  },
} as const satisfies CatalogField;

/**
 * The typed `landing` branch (GH-565 API-01, AC-02).
 *
 * One boolean leaf, `landing.engine-owned`, defaulting to false through
 * PRODUCTION_DEFAULTS: absent resolves false (shadow only), true enables
 * engine-owned landing, false records shadow decisions only. A non-boolean
 * value is refused `config.value.invalid`.
 */
export const LANDING_BRANCH = {
  type: "object",
  fields: {
    "engine-owned": { type: "boolean" },
  },
} as const satisfies CatalogField;

/**
 * The typed `verify` branch (GH-300 DM-1, D-6 item 6; GH-520 API-5).
 *
 * `verify.suite-map` constrains whole-document validity for consumers that
 * resolve the merged tree; it is NOT a validator for this node (it cannot
 * express the identifier grammar, the length and cap bounds, or list
 * uniqueness), and the gates surface never consumes its whole-document outcome
 * for the map.
 *
 * `verify.tiers` declares the ordered step identifiers per tier and
 * `verify.evidence-paths` the extra evidence-only prefixes.
 * `verify.preflight-max-concurrent-commands` is the maximum cited commands in
 * flight when the preflight commands check runs (integer >= 1, shipped default
 * 2 in `PRODUCTION_DEFAULTS`). The branch declares their shape only; the pure
 * reader in `#domain` owns the closed step vocabulary, the tier membership, the
 * full tier's chain order, the closed evidence-path grammar and the preflight
 * cap domain. Every key is default absent in the catalog: no tier, no extra
 * prefix and no cap value is invented here.
 */
export const VERIFY_BRANCH = {
  type: "object",
  fields: {
    "suite-map": {
      type: "object",
      fields: {
        schemaVersion: { type: "string" },
        jobs: {
          type: "array",
          items: {
            type: "object",
            fields: {
              job: { type: "string" },
              suites: { type: "array", items: { type: "string" } },
            },
          },
        },
        local: { type: "array", items: { type: "string" } },
      },
    },
    tiers: {
      type: "object",
      fields: {
        fast: { type: "array", items: { type: "string" } },
        full: { type: "array", items: { type: "string" } },
      },
    },
    "evidence-paths": { type: "array", items: { type: "string" } },
    "preflight-max-concurrent-commands": { type: "number" },
    // GH-614: the aggregate quality-gates bound in milliseconds. When absent
    // the recorder resolves the adaptive default max(3_600_000, ceil(2.5 *
    // median of the last five completed host run durations)).
    "quality-gates-bound-ms": { type: "number" },
    // GH-582: the maximum concurrent lifecycle gate-battery recorder runs on
    // one host root.
    "max-concurrent-gate-batteries": { type: "number" },
  },
} as const satisfies CatalogField;

/**
 * The typed `commandPolicy` branch (GH-435 DM-6, AC-F6-1).
 *
 * One key, `commandPolicy.allow`, default absent: no prefix is ever permitted by
 * default, so an absent declaration permits nothing. Like the `verify.suite-map`
 * branch, this constrains whole-document validity for consumers that resolve the
 * merged tree; it is NOT the reader the policy uses, because the policy reads the
 * declaration at the MERGE BASE and a change must not widen its own allowlist.
 * The branch declares no egress key: egress stays denied by default, and a
 * document that declares one is refused by the policy declaration's own read.
 */
export const COMMAND_POLICY_BRANCH = {
  type: "object",
  fields: {
    allow: {
      type: "array",
      items: { type: "array", items: { type: "string" } },
    },
  },
} as const satisfies CatalogField;

/**
 * The typed `surfaceMap` branch (GH-437 PH-01; DEC-01, AC-05).
 *
 * The repository's surface map: one repository-relative pattern list per risk
 * flag (the seven flags other than `protected-path`), the `protected` list
 * that supplies `protected-path` and the owner gate, and the thin-coverage
 * threshold. Like `commandPolicy.allow`, the consumer reads the declaration at
 * the MERGE BASE, so a change cannot widen the map that classifies it; this
 * branch constrains whole-document validity, while the pure parser owns the
 * pattern grammar, the non-empty lists and the threshold bound.
 *
 * `thinCoverageBelow` defaults to 0.6 at the catalog layer, so an absent key
 * still reports a defaults-layer origin; the parser applies the same value to
 * a map read outside the configuration resolver (OQ-01).
 */
const SURFACE_MAP_PATTERN_LIST = {
  type: "array",
  items: { type: "string" },
} as const satisfies CatalogField;

export const SURFACE_MAP_BRANCH = {
  type: "object",
  fields: {
    schemaVersion: { type: "string" },
    flags: {
      type: "object",
      fields: {
        contract: SURFACE_MAP_PATTERN_LIST,
        "environment-bound": SURFACE_MAP_PATTERN_LIST,
        "first-of-a-kind": SURFACE_MAP_PATTERN_LIST,
        "thin-coverage": SURFACE_MAP_PATTERN_LIST,
        security: SURFACE_MAP_PATTERN_LIST,
        data: SURFACE_MAP_PATTERN_LIST,
        irreversible: SURFACE_MAP_PATTERN_LIST,
      },
    },
    protected: SURFACE_MAP_PATTERN_LIST,
    thinCoverageBelow: {
      type: "number",
      default: 0.6,
      defaultOrigin: { layer: "defaults", file: "core/src/config/catalog.ts", line: 457 },
    },
  },
} as const satisfies CatalogField;

/**
 * The typed `lockClasses` branch (GH-439 PH-01; DEC-01, AC-01).
 *
 * The repository's path lock-class table: `schemaVersion` and one
 * repository-relative pattern list per lock class (`hard` and `soft`). Like
 * `surfaceMap` and `commandPolicy`, the consumer reads the declaration at the
 * MERGE BASE, so a change cannot weaken the locks that classify it; this
 * branch constrains whole-document validity, while the pure parser owns the
 * pattern grammar, the schema identity and the closed keys.
 */
export const LOCK_CLASSES_BRANCH = {
  type: "object",
  fields: {
    schemaVersion: {
      type: "string",
      default: "delivery.lock-classes.v1",
      defaultOrigin: { layer: "defaults", file: "core/src/config/catalog.ts", line: 570 },
    },
    hard: {
      type: "array",
      items: { type: "string" },
      default: [],
      defaultOrigin: { layer: "defaults", file: "core/src/config/catalog.ts", line: 576 },
    },
    soft: {
      type: "array",
      items: { type: "string" },
      default: [],
      defaultOrigin: { layer: "defaults", file: "core/src/config/catalog.ts", line: 582 },
    },
  },
} as const satisfies CatalogField;

/**
 * The typed `metrics` branch (GH-299 DM-6, DEC-4).
 *
 * One key, `metrics.burn-rate`, default absent: no default threshold is
 * invented. Like the `verify.suite-map` branch, this constrains whole-document
 * validity for consumers that resolve the merged tree; it is NOT the validator
 * for the node (it cannot express the positive-threshold rule or the window
 * grammar), and the metrics surface never consumes its outcome for the node.
 */
export const METRICS_BRANCH = {
  type: "object",
  fields: {
    "burn-rate": {
      type: "object",
      fields: {
        threshold: { type: "number" },
        basis: { type: "string" },
        window: { type: "string" },
      },
    },
  },
} as const satisfies CatalogField;
/**
 * The typed `harness` branch (GH-233 F-6, DM-3, DEC-8).
 *
 * Selection, per-harness store locations, and the declared environment
 * allowlist are configuration data. The allowlist carries variable names and
 * credential references only; a literal value beside a credential reference is
 * rejected with the existing secret-forbidden identity.
 */
const HARNESS_ENVIRONMENT_ENTRY = {
  type: "object",
  required: true,
  fields: {
    name: { type: "string", required: true },
    credentialRef: { type: "string" },
    optional: { type: "boolean" },
    value: { type: "string" },
    valueFrom: { type: "string" },
  },
} as const satisfies CatalogField;

const HARNESS_BRANCH = {
  type: "object",
  fields: {
    kind: { type: "string" },
    /** The declared integration mode (GH-335 F-2, DEC-2, TDR-0042). */
    mode: { type: "string" },
    execution: {
      type: "object",
      fields: {
        kind: { type: "string" },
      },
    },
    stores: {
      type: "object",
      fields: {
        opencode: {
          type: "object",
          fields: {
            databasePath: { type: "string" },
          },
        },
        "claude-code": {
          type: "object",
          fields: {
            sessionDirectory: { type: "string" },
          },
        },
      },
    },
    environment: {
      type: "array",
      items: HARNESS_ENVIRONMENT_ENTRY,
    },
    /**
     * The declared effective version window (GH-480; TDR-0091): an optional
     * list of minor lines that replaces the shipped window with origin
     * `configured`. Absent keeps `HARNESS_SUPPORTED_VERSION_WINDOW.minors` with
     * origin `shipped`; the resolver validates the grammar, the 16-entry cap
     * and uniqueness, refusing `config.value.invalid` naming this key.
     */
    versionWindow: {
      type: "array",
      items: { type: "string" },
    },
  },
} as const satisfies CatalogField;

/**
 * The typed `lane` branch (GH-235 F-7, DM-6, DEC-5, D-12; GH-404 DM-3, DM-4).
 *
 * `lane.liveness-interval` is the lane liveness evaluation cadence in
 * milliseconds (integer > 0). `lane.restart-budget` is the per-delivery restart
 * bound (integer >= 0; zero is a valid admit-no-restarts policy).
 * `lane.worktree-root` is the root under which managed lane worktrees are
 * created as `<worktree-root>/<cloneKey>/<ref>` (a path string; unset means the
 * managed `<hostRoot>/worktrees` default derived at dispatch time, GH-528
 * DEC-01). `lane.disable-worktrees` is the worktree-lane exception
 * (boolean; unset or false keeps worktree lanes on). `lane.disable-peak-pausing`
 * is the automatic peak-pausing exception (boolean; unset or false keeps
 * pausing on, true supplies no in-flight watch). `lane.max-concurrent-lanes`
 * is the per-repository lane cap (GH-412 DM-2, positive integer, default 1);
 * `lane.min-paid-balance-per-lane` and `lane.paid-balance` are the declared
 * budget (DM-3, non-negative integers in minor units; floor default 0, balance
 * absent); `lane.ci-wait` is the sync tail's bounded CI read window (DM-10,
 * non-negative integer milliseconds). `lane.resume-start-bound` bounds a
 * resumed iteration's wait for the resumed run's start (GH-426 DM-4, positive
 * integer milliseconds). `lane.provisioning-bound` bounds a fresh lane's
 * worktree provisioning (positive integer milliseconds). `lane.environmental-load-threshold`
 * is the absolute host-load threshold (finite number > 0, default 4) and
 * `lane.environmental-cool-down` the environmental gate-stop cool-down window
 * (positive integer milliseconds, default 300000) (GH-596 DEC-04). All thirteen
 * keys are policy-as-data.
 */
/** The shipped additive `lane.*` defaults, declared once (GH-412 R50). */
export const LANE_DEFAULTS = {
  maxConcurrentLanes: 1,
  minPaidBalancePerLane: 0,
  ciWaitMs: 1_800_000,
  // GH-426 DM-4: the resume-start bound's shipped default — four observation
  // cadences at the delivered `lane.liveness-interval` default of 30 000 ms.
  resumeStartBoundMs: 120_000,
  provisioningBoundMs: 120_000,
  // GH-596 DEC-04: the environmental gate-stop threshold and cool-down defaults.
  environmentalLoadThreshold: 4,
  environmentalCoolDownMs: 300_000,
} as const;

export const LANE_BRANCH = {
  type: "object",
  fields: {
    "liveness-interval": { type: "number" },
    "restart-budget": { type: "number" },
    "worktree-root": { type: "string" },
    "disable-worktrees": { type: "boolean" },
    "disable-peak-pausing": { type: "boolean" },
    "max-concurrent-lanes": { type: "number" },
    "min-paid-balance-per-lane": { type: "number" },
    "paid-balance": { type: "number" },
    "ci-wait": { type: "number" },
    "resume-start-bound": { type: "number" },
    "provisioning-bound": { type: "number" },
    "environmental-load-threshold": { type: "number" },
    "environmental-cool-down": { type: "number" },
  },
} as const satisfies CatalogField;

/**
 * The typed `queue` branch (GH-237 F-8, F-12, Appendix E).
 *
 * `queue.lease-ttl` is the lease staleness bound in integer milliseconds;
 * `queue.park-recheck` is a dynamic-name record whose valid child names are the
 * closed park condition-type set and whose values are integer milliseconds. The
 * shipped defaults live in the defaults layer. No capacity, bandwidth,
 * concurrency, or CI-slot key is declared or reserved.
 */
export const QUEUE_BRANCH = {
  type: "object",
  fields: {
    "lease-ttl": { type: "number" },
    "park-recheck": { type: "record", value: { type: "number" } },
  },
} as const satisfies CatalogField;

/**
 * The typed `daemon` branch (GH-238 F-1, F-5, F-14; Appendix E).
 *
 * Eleven keys with integer/string shapes; the transport/implemented-set and
 * socket-path rules are semantic and validated by `resolveDaemonSettings`.
 */
export const DAEMON_BRANCH = {
  type: "object",
  fields: {
    "heartbeat-interval": { type: "number" },
    "heartbeat-cycle": { type: "number" },
    "lock-staleness": { type: "number" },
    "poll-interval": { type: "number" },
    "watch-poll-interval": { type: "number" },
    "response-timeout": { type: "number" },
    "subscription-buffer": { type: "number" },
    "frame-max-bytes": { type: "number" },
    "reconcile-max-lanes": { type: "number" },
    transport: { type: "string" },
    "socket-path": { type: "string" },
  },
} as const satisfies CatalogField;

/**
 * The typed `coordinator` branch (GH-241 F-10, DM-6, DEC-10; Appendix D).
 *
 * Six policy keys, all integers: `stuck-window` (> 0), `kill-grace` (> 0),
 * `restart-budget` (>= 0), `resume-context-limit` (> 0), `collection-interval`
 * (> 0), and `progress-bound` (> 0). The shipped defaults live in the defaults
 * layer; no bound or default literal lives in a decision.
 */
export const COORDINATOR_BRANCH = {
  type: "object",
  fields: {
    "stuck-window": { type: "number" },
    "kill-grace": { type: "number" },
    "restart-budget": { type: "number" },
    "resume-context-limit": { type: "number" },
    "collection-interval": { type: "number" },
    "progress-bound": { type: "number" },
  },
} as const satisfies CatalogField;

/**
 * The typed `poll` branch: a dynamic-name record over the closed platform set,
 * each member an object with base/max/spacing integer milliseconds.
 */
export const POLL_BRANCH = {
  type: "record",
  value: {
    type: "object",
    fields: {
      "base-interval": { type: "number" },
      "max-interval": { type: "number" },
      "min-spacing": { type: "number" },
    },
  },
} as const satisfies CatalogField;

/**
 * The typed `compaction` branch (GH-532; AC-01).
 *
 * The branch declares the soft context-compaction policy at the three
 * lifecycle boundaries. `resolveConfig` owns the schema split (wrong types
 * `config.value.invalid`, unknown keys `config.key.unknown`, no key naming);
 * `resolveCompactionSettings` validates the positive integer domain and the
 * model-over-profile-over-role-over-base scope precedence fail closed.
 */
const COMPACTION_OVERRIDE_FIELD = {
  type: "object",
  fields: {
    enabled: { type: "boolean" },
    "soft-limit-tokens": { type: "number" },
  },
} as const satisfies CatalogField;

/**
 * The typed `archive` branch (GH-546; AC-10).
 *
 * `archive.enabled` gates the post-landing archive tag (default true) and
 * `archive.sign` requests a signed annotated tag (default false; an absent
 * signer fails closed). Both keys resolve over the existing layers.
 */
const ARCHIVE_BRANCH = {
  type: "object",
  fields: {
    enabled: { type: "boolean", env: true, flag: "--archive-enabled" },
    sign: { type: "boolean", env: true, flag: "--archive-sign" },
  },
} as const satisfies CatalogField;

export const COMPACTION_BRANCH = {
  type: "object",
  fields: {
    enabled: { type: "boolean" },
    "soft-limit-tokens": { type: "number" },
    boundaries: {
      type: "object",
      fields: {
        phase: { type: "boolean" },
        workflow: { type: "boolean" },
        review: { type: "boolean" },
      },
    },
    roles: { type: "record", value: COMPACTION_OVERRIDE_FIELD },
    profiles: { type: "record", value: COMPACTION_OVERRIDE_FIELD },
    models: { type: "record", value: COMPACTION_OVERRIDE_FIELD },
  },
} as const satisfies CatalogField;

/**
 * The typed `message.templates` branch (GH-521 PH-03; AC-17).
 *
 * One override document per configuration layer: a version and a map keyed by
 * template id. The catalog declares only the shape; the pure resolver owns the
 * precedence, the deep merge of `subject` and `limits`, and the full replacement
 * of `body` and `trailers`.
 */
const MESSAGE_PATH_SOURCE_FIELDS = {
  from: { type: "string" },
  const: { type: "string" },
  transforms: { type: "array", items: { type: "string" } },
} as const;

const MESSAGE_PATH_SOURCE = {
  type: "object",
  fields: MESSAGE_PATH_SOURCE_FIELDS,
} as const satisfies CatalogField;

const MESSAGE_SUMMARY_SOURCE = {
  type: "object",
  fields: {
    ...MESSAGE_PATH_SOURCE_FIELDS,
    parts: {
      type: "array",
      items: { type: "object", fields: MESSAGE_PATH_SOURCE_FIELDS },
    },
    separator: { type: "string" },
  },
} as const satisfies CatalogField;

const MESSAGE_TEMPLATE_OVERRIDE = {
  type: "object",
  fields: {
    operation: { type: "string" },
    channel: { type: "string" },
    subject: {
      type: "object",
      fields: {
        type: MESSAGE_PATH_SOURCE,
        area: MESSAGE_PATH_SOURCE,
        summary: { type: "array", items: MESSAGE_SUMMARY_SOURCE },
      },
    },
    body: {
      type: "array",
      items: {
        type: "object",
        fields: {
          kind: { type: "string" },
          from: { type: "string" },
          when: { type: "string" },
          item: { type: "string" },
          max: { type: "number" },
        },
      },
    },
    trailers: {
      type: "array",
      items: {
        type: "object",
        fields: {
          key: { type: "string" },
          from: { type: "string" },
          when: { type: "string" },
          join: { type: "string" },
        },
      },
    },
    limits: {
      type: "object",
      fields: {
        subjectMax: { type: "number" },
        lineMax: { type: "number" },
        bodyMaxLines: { type: "number" },
        bodyMaxChars: { type: "number" },
      },
    },
  },
} as const satisfies CatalogField;

export const MESSAGE_TEMPLATES_BRANCH = {
  type: "object",
  fields: {
    version: {
      type: "number",
      default: 1,
      defaultOrigin: { layer: "defaults", file: "core/src/config/catalog.ts", line: 760 },
    },
    templates: { type: "record", value: MESSAGE_TEMPLATE_OVERRIDE },
  },
} as const satisfies CatalogField;

const MESSAGE_BRANCH = {
  type: "object",
  fields: {
    templates: MESSAGE_TEMPLATES_BRANCH,
    trackerPrefixes: { type: "array", items: { type: "string" } },
  },
} as const satisfies CatalogField;

/**
 * The typed `resources` branch (GH-593 API-01, DEC-01).
 *
 * Opt-in resource accounting: `enabled` defaults false, and the three bounded
 * settings carry the owner-fixed defaults in `PRODUCTION_DEFAULTS`. The schema
 * owns the type split; `resolveResourcesSettings` validates the boolean and
 * positive safe integer domains and refuses `config.value.invalid` at
 * `resources.<field>` before work.
 */
const RESOURCES_BRANCH = {
  type: "object",
  fields: {
    enabled: { type: "boolean" },
    sampleIntervalMs: { type: "number" },
    retentionDays: { type: "number" },
    maxBytes: { type: "number" },
  },
} as const satisfies CatalogField;

/**
 * The additive host-layer credential branches (GH-396 DEC-02, API-1).
 *
 * Record branches keep integration, product, role and kind names dynamic like
 * existing provider maps. Layer placement is enforced by the pure placement
 * validator and config source rather than narrowed in the shared catalog shape.
 */
const CREDENTIAL_AUDIENCE_FIELD = {
  type: "union",
  variants: [{ type: "string" }, { type: "array", items: { type: "string" } }],
} as const satisfies CatalogField;

const CREDENTIAL_PROFILE_VALUE = {
  type: "object",
  required: true,
  fields: {
    sourceKey: {
      type: "object",
      required: true,
      fields: CREDENTIAL_SOURCE_KEY_FIELDS,
    },
    audience: CREDENTIAL_AUDIENCE_FIELD,
    targets: { type: "array", items: { type: "string" } },
  },
} as const satisfies CatalogField;

const CREDENTIALS_BRANCH = {
  type: "record",
  value: {
    type: "object",
    required: true,
    fields: {
      profiles: { type: "record", value: CREDENTIAL_PROFILE_VALUE },
    },
  },
} as const satisfies CatalogField;

const BINDINGS_BRANCH = {
  type: "record",
  value: {
    type: "record",
    value: { type: "string" },
  },
} as const satisfies CatalogField;

const INTEGRATIONS_BRANCH = {
  type: "record",
  value: {
    type: "object",
    required: true,
    fields: {
      host: { type: "string", required: true },
      credential: { type: "string" },
    },
  },
} as const satisfies CatalogField;

/**
 * The production catalog. `provider` is a typed branch (GH-182 F-1); its
 * dynamic-name maps use the additive record field kind (PD-F), while every
 * fixed branch keeps exact unknown-key discipline.
 */
export const PRODUCTION_CATALOG = {
  provider: {
    type: "object",
    fields: {
      defaultChain: { type: "string" },
      credentials: { type: "record", value: PROVIDER_CREDENTIAL_VALUE },
      entries: { type: "record", value: PROVIDER_ENTRY_VALUE },
      chains: { type: "record", value: PROVIDER_CHAIN_VALUE },
      profiles: PROVIDER_PROFILES,
      // GH-529 DEC-01: central per-provider peak defaults, dynamic by provider
      // name, using the same declared window shape as profile peakWindows.
      peakDefaults: { type: "record", value: PROVIDER_PROFILE_PEAK_WINDOWS },
      budgets: { type: "record", value: PROVIDER_BUDGET_VALUE },
    },
  },
  commit: {
    type: "object",
    fields: {
      phaseCommit: { type: "boolean" },
    },
  },
  merge: MERGE_BRANCH,
  landing: LANDING_BRANCH,
  harness: HARNESS_BRANCH,
  github: GITHUB_BRANCH,
  jira: JIRA_BRANCH,
  verify: VERIFY_BRANCH,
  commandPolicy: COMMAND_POLICY_BRANCH,
  metrics: METRICS_BRANCH,
  message: MESSAGE_BRANCH,
  surfaceMap: SURFACE_MAP_BRANCH,
  lockClasses: LOCK_CLASSES_BRANCH,
  lane: LANE_BRANCH,
  queue: QUEUE_BRANCH,
  daemon: DAEMON_BRANCH,
  coordinator: COORDINATOR_BRANCH,
  poll: POLL_BRANCH,
  archive: ARCHIVE_BRANCH,
  compaction: COMPACTION_BRANCH,
  resources: RESOURCES_BRANCH,
  credentials: CREDENTIALS_BRANCH,
  bindings: BINDINGS_BRANCH,
  integrations: INTEGRATIONS_BRANCH,
} as const satisfies ConfigCatalog;

export const fieldAt = (
  catalog: ConfigCatalog,
  path: readonly string[],
): CatalogField | undefined => {
  let fields: ConfigCatalog = catalog;
  let field: CatalogField | undefined;
  for (const segment of path) {
    field = fields[segment];
    if (!field) return undefined;
    fields = field.type === "object" ? field.fields : {};
  }
  return field;
};

export const catalogPaths = (catalog: ConfigCatalog): Array<[string, CatalogField]> => {
  const result: Array<[string, CatalogField]> = [];
  const walk = (fields: ConfigCatalog, prefix: string): void => {
    for (const [name, field] of Object.entries(fields)) {
      const path = prefix ? `${prefix}.${name}` : name;
      // GH-565 API-01: the landing policy contributes its one declared leaf
      // key `landing.engine-owned` to the operator configuration key count;
      // the structural branch node is not itself an operator key.
      if (path !== "landing") result.push([path, field]);
      if (field.type === "object") walk(field.fields, path);
    }
  };
  walk(catalog, "");
  return result;
};

/** The resolved lane branch: cadence, bound, and the worktree lane settings. */
export type LaneSettings = {
  /** Lane liveness evaluation cadence in milliseconds. */
  readonly livenessIntervalMs: number;
  /** Restarts per delivery; zero admits no restarts. */
  readonly restartBudget: number;
  /**
   * The managed lane worktree root (GH-404 DM-3; GH-528 DEC-01); absent means
   * `<hostRoot>/worktrees` derived from the resolved host state root at
   * dispatch time, and every placement nests under
   * `<worktree-root>/<cloneKey>/<ref>`.
   */
  readonly worktreeRoot?: string;
  /**
   * The worktree-lane exception (GH-404 DM-4); absent or false keeps worktree
   * lanes on — `true` restores today's in-checkout behaviour byte-for-byte.
   */
  readonly disableWorktrees?: boolean;
  /**
   * The automatic peak-pausing exception (GH-413 DM-6, DEC-2); absent or false
   * keeps automatic pausing on — `true` supplies no in-flight window watch.
   */
  readonly disablePeakPausing?: boolean;
  /**
   * The per-repository lane cap (GH-412 DM-2, DEC-2): the maximum number of
   * concurrent lane leases a repository admits. Resolved to the shipped `1`.
   */
  readonly maxConcurrentLanes: number;
  /**
   * The declared budget's per-live-lane floor and optional balance (GH-412
   * DM-3, DEC-3), in minor currency units. Nothing derives from `spend`.
   */
  readonly minPaidBalancePerLane: number;
  readonly paidBalance?: number;
  /**
   * The sync tail's bounded CI read window (GH-412 DM-10), in milliseconds;
   * `0` means one read and report the observed verdict. Resolved to 1 800 000.
   */
  readonly ciWaitMs: number;
  /**
   * The resume-start bound (GH-426 DM-4), in integer milliseconds greater than
   * zero: how long a resumed iteration awaits the resumed run's start, measured
   * on the injected clock. Resolved to the shipped 120 000; independent of
   * `lane.liveness-interval` (the observation cadence).
   */
  readonly resumeStartBoundMs: number;
  /**
   * The fresh-lane provisioning bound, in integer milliseconds greater than
   * zero: how long a lane's worktree provisioning may run before the dispatch
   * refuses it. Resolved to the shipped 120 000.
   */
  readonly provisioningBoundMs: number;
  /**
   * GH-596 DEC-04: the absolute host-load threshold below which the
   * eligible-at condition holds (finite number greater than zero; default 4).
   */
  readonly environmentalLoadThreshold: number;
  /**
   * GH-596 DEC-04: the environmental gate-stop cool-down window in positive
   * integer milliseconds (default 300000).
   */
  readonly environmentalCoolDownMs: number;
};

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const laneFailure = (
  code: ConfigFailure["code"],
  origins: ConfigNodeOrigins,
  key: string,
): Result<never, ConfigFailure> => {
  const origin = origins[key];
  return {
    ok: false,
    error: {
      kind: "config",
      code,
      key,
      ...(origin === undefined
        ? {}
        : origin.layer === "environment" || origin.layer === "cli"
          ? { layer: origin.layer }
          : { layer: origin.layer, file: origin.file, line: origin.line }),
    },
  };
};

/**
 * Validate the resolved `lane` branch and project it into typed settings. The
 * schema has already rejected wrong types and unknown keys; this function
 * enforces the integer domains and reuses the existing configuration identities.
 */
export const resolveLaneSettings = (
  values: Readonly<Record<string, ConfigValue>>,
  origins: ConfigNodeOrigins = {},
): Result<LaneSettings, ConfigFailure> => {
  const branch = values.lane;
  if (!isPlainRecord(branch)) return laneFailure("config.value.invalid", origins, "lane");
  for (const key of Object.keys(branch)) {
    if (
      key !== "liveness-interval" &&
      key !== "restart-budget" &&
      key !== "worktree-root" &&
      key !== "disable-worktrees" &&
      key !== "disable-peak-pausing" &&
      key !== "max-concurrent-lanes" &&
      key !== "min-paid-balance-per-lane" &&
      key !== "paid-balance" &&
      key !== "ci-wait" &&
      key !== "resume-start-bound" &&
      key !== "provisioning-bound" &&
      key !== "environmental-load-threshold" &&
      key !== "environmental-cool-down"
    ) {
      return laneFailure("config.key.unknown", origins, `lane.${key}`);
    }
  }
  const interval = branch["liveness-interval"];
  if (typeof interval !== "number" || !Number.isInteger(interval) || interval <= 0) {
    return laneFailure("config.value.invalid", origins, "lane.liveness-interval");
  }
  const budget = branch["restart-budget"];
  if (typeof budget !== "number" || !Number.isInteger(budget) || budget < 0) {
    return laneFailure("config.value.invalid", origins, "lane.restart-budget");
  }
  const worktreeRoot = branch["worktree-root"];
  if (
    worktreeRoot !== undefined &&
    (typeof worktreeRoot !== "string" || worktreeRoot.trim().length === 0)
  ) {
    return laneFailure("config.value.invalid", origins, "lane.worktree-root");
  }
  // Review F-10: the worktree root is a machine path — a relative or tilde
  // value is refused at the config boundary (config.value.invalid naming the
  // key), never deferred to a provisioning-time plan-restriction refusal; the
  // accepted value is trimmed once here.
  if (typeof worktreeRoot === "string") {
    const trimmed = worktreeRoot.trim();
    if (trimmed.startsWith("/") !== true) {
      return laneFailure("config.value.invalid", origins, "lane.worktree-root");
    }
  }
  const disableWorktrees = branch["disable-worktrees"];
  if (disableWorktrees !== undefined && typeof disableWorktrees !== "boolean") {
    return laneFailure("config.value.invalid", origins, "lane.disable-worktrees");
  }
  const disablePeakPausing = branch["disable-peak-pausing"];
  if (disablePeakPausing !== undefined && typeof disablePeakPausing !== "boolean") {
    return laneFailure("config.value.invalid", origins, "lane.disable-peak-pausing");
  }
  const maxConcurrentLanes = branch["max-concurrent-lanes"] ?? LANE_DEFAULTS.maxConcurrentLanes;
  if (
    typeof maxConcurrentLanes !== "number" ||
    !Number.isInteger(maxConcurrentLanes) ||
    maxConcurrentLanes < 1
  ) {
    return laneFailure("config.value.invalid", origins, "lane.max-concurrent-lanes");
  }
  const minPaidBalancePerLane =
    branch["min-paid-balance-per-lane"] ?? LANE_DEFAULTS.minPaidBalancePerLane;
  if (
    typeof minPaidBalancePerLane !== "number" ||
    !Number.isInteger(minPaidBalancePerLane) ||
    minPaidBalancePerLane < 0
  ) {
    return laneFailure("config.value.invalid", origins, "lane.min-paid-balance-per-lane");
  }
  const paidBalance = branch["paid-balance"];
  if (
    paidBalance !== undefined &&
    (typeof paidBalance !== "number" || !Number.isInteger(paidBalance) || paidBalance < 0)
  ) {
    return laneFailure("config.value.invalid", origins, "lane.paid-balance");
  }
  const ciWait = branch["ci-wait"] ?? LANE_DEFAULTS.ciWaitMs;
  if (typeof ciWait !== "number" || !Number.isInteger(ciWait) || ciWait < 0) {
    return laneFailure("config.value.invalid", origins, "lane.ci-wait");
  }
  const resumeStartBound = branch["resume-start-bound"] ?? LANE_DEFAULTS.resumeStartBoundMs;
  if (
    typeof resumeStartBound !== "number" ||
    !Number.isInteger(resumeStartBound) ||
    resumeStartBound <= 0
  ) {
    return laneFailure("config.value.invalid", origins, "lane.resume-start-bound");
  }
  const provisioningBound = branch["provisioning-bound"] ?? LANE_DEFAULTS.provisioningBoundMs;
  if (
    typeof provisioningBound !== "number" ||
    !Number.isInteger(provisioningBound) ||
    provisioningBound <= 0
  ) {
    return laneFailure("config.value.invalid", origins, "lane.provisioning-bound");
  }
  const environmentalLoadThreshold =
    branch["environmental-load-threshold"] ?? LANE_DEFAULTS.environmentalLoadThreshold;
  if (
    typeof environmentalLoadThreshold !== "number" ||
    !Number.isFinite(environmentalLoadThreshold) ||
    environmentalLoadThreshold <= 0
  ) {
    return laneFailure("config.value.invalid", origins, "lane.environmental-load-threshold");
  }
  const environmentalCoolDown =
    branch["environmental-cool-down"] ?? LANE_DEFAULTS.environmentalCoolDownMs;
  if (
    typeof environmentalCoolDown !== "number" ||
    !Number.isInteger(environmentalCoolDown) ||
    environmentalCoolDown <= 0
  ) {
    return laneFailure("config.value.invalid", origins, "lane.environmental-cool-down");
  }
  // The worktree guard (GH-412 DEC-13, R18, AC-F2-1): two lanes would share
  // one checkout, so the combination fails closed at the cap key, in the
  // delivered ConfigFailure shape (location, kind, code; no detail member).
  if (maxConcurrentLanes > 1 && disableWorktrees === true) {
    return laneFailure("config.value.invalid", origins, "lane.max-concurrent-lanes");
  }
  return {
    ok: true,
    value: {
      livenessIntervalMs: interval,
      restartBudget: budget,
      ...(typeof worktreeRoot === "string" && worktreeRoot.trim().length > 0
        ? { worktreeRoot: worktreeRoot.trim() }
        : {}),
      ...(disableWorktrees === true ? { disableWorktrees: true } : {}),
      ...(disablePeakPausing === true ? { disablePeakPausing: true } : {}),
      maxConcurrentLanes,
      minPaidBalancePerLane,
      ...(typeof paidBalance === "number" ? { paidBalance } : {}),
      ciWaitMs: ciWait,
      resumeStartBoundMs: resumeStartBound,
      provisioningBoundMs: provisioningBound,
      environmentalLoadThreshold,
      environmentalCoolDownMs: environmentalCoolDown,
    },
  };
};

/** The resolved `coordinator` branch: six policy values with declared units. */
export type CoordinatorSettings = {
  /** Time after an expectation before a no-progress coordinator is stuck. */
  readonly stuckWindowMs: number;
  /** TERM-to-SIGKILL grace for the coordinator process tree. */
  readonly killGraceMs: number;
  /** Restarts per budget epoch; `0` admits no restarts. */
  readonly restartBudget: number;
  /** Context size at or above which a fresh spawn is preferred. */
  readonly resumeContextLimit: number;
  /** One supervision collection cycle cadence. */
  readonly collectionIntervalMs: number;
  /** Liveness window in which positive sourced progress vetoes a stuck verdict. */
  readonly progressBoundMs: number;
};

/**
 * Validate the resolved `coordinator` branch and project it into typed settings.
 *
 * The schema has already rejected wrong types and unknown keys; this function
 * enforces the integer domains and reuses the delivered configuration
 * identities (`config.key.unknown` / `config.value.invalid`).
 */
export const resolveCoordinatorSettings = (
  values: Readonly<Record<string, ConfigValue>>,
  origins: ConfigNodeOrigins = {},
): Result<CoordinatorSettings, ConfigFailure> => {
  const branch = values.coordinator;
  if (!isPlainRecord(branch)) {
    return laneFailure("config.value.invalid", origins, "coordinator");
  }
  const allowed = new Set<string>([
    "stuck-window",
    "kill-grace",
    "restart-budget",
    "resume-context-limit",
    "collection-interval",
    "progress-bound",
  ]);
  for (const key of Object.keys(branch)) {
    if (!allowed.has(key)) {
      return laneFailure("config.key.unknown", origins, `coordinator.${key}`);
    }
  }
  const positive = (key: string): number | undefined => {
    const value = branch[key];
    return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
  };
  const stuckWindowMs = positive("stuck-window");
  if (stuckWindowMs === undefined) {
    return laneFailure("config.value.invalid", origins, "coordinator.stuck-window");
  }
  const killGraceMs = positive("kill-grace");
  if (killGraceMs === undefined) {
    return laneFailure("config.value.invalid", origins, "coordinator.kill-grace");
  }
  const budget = branch["restart-budget"];
  if (typeof budget !== "number" || !Number.isInteger(budget) || budget < 0) {
    return laneFailure("config.value.invalid", origins, "coordinator.restart-budget");
  }
  const resumeContextLimit = positive("resume-context-limit");
  if (resumeContextLimit === undefined) {
    return laneFailure("config.value.invalid", origins, "coordinator.resume-context-limit");
  }
  const collectionIntervalMs = positive("collection-interval");
  if (collectionIntervalMs === undefined) {
    return laneFailure("config.value.invalid", origins, "coordinator.collection-interval");
  }
  const progressBoundMs = positive("progress-bound");
  if (progressBoundMs === undefined) {
    return laneFailure("config.value.invalid", origins, "coordinator.progress-bound");
  }
  return {
    ok: true,
    value: {
      stuckWindowMs,
      killGraceMs,
      restartBudget: budget,
      resumeContextLimit,
      collectionIntervalMs,
      progressBoundMs,
    },
  };
};

/** The resolved `queue` branch: lease TTL and per-condition-type recheck. */
export type QueueSettings = {
  /** Lease staleness bound in milliseconds. */
  readonly leaseTtlMs: number;
  /** Recheck cadence per closed park condition type. */
  readonly parkRecheckMs: Readonly<Record<QueueParkConditionType, number>>;
};

/**
 * Validate the resolved `queue` branch and project it into typed settings.
 *
 * The dynamic-name `park-recheck` record is validated against the closed
 * condition-type set here (the JSON schema cannot close dynamic names); an
 * unknown child is `config.key.unknown`, and a non-integer, zero, or negative
 * value is `config.value.invalid`, both naming the key. No invalid input
 * silently falls back.
 */
export const resolveQueueSettings = (
  values: Readonly<Record<string, ConfigValue>>,
  origins: ConfigNodeOrigins = {},
): Result<QueueSettings, ConfigFailure> => {
  const branch = values.queue;
  if (branch === undefined) {
    return {
      ok: true,
      value: {
        leaseTtlMs: 90_000,
        parkRecheckMs: { ...QUEUE_PARK_RECHECK_DEFAULTS },
      },
    };
  }
  if (!isPlainRecord(branch)) return laneFailure("config.value.invalid", origins, "queue");
  for (const key of Object.keys(branch)) {
    if (key !== "lease-ttl" && key !== "park-recheck") {
      return laneFailure("config.key.unknown", origins, `queue.${key}`);
    }
  }
  const ttl = branch["lease-ttl"];
  if (typeof ttl !== "number" || !Number.isInteger(ttl) || ttl <= 0) {
    return laneFailure("config.value.invalid", origins, "queue.lease-ttl");
  }
  const recheckRaw = branch["park-recheck"];
  const recheck: Record<QueueParkConditionType, number> = {
    "provider-window": QUEUE_PARK_RECHECK_DEFAULTS["provider-window"],
    "provider-quota": QUEUE_PARK_RECHECK_DEFAULTS["provider-quota"],
    preemption: QUEUE_PARK_RECHECK_DEFAULTS.preemption,
  };
  if (recheckRaw !== undefined) {
    if (!isPlainRecord(recheckRaw)) {
      return laneFailure("config.value.invalid", origins, "queue.park-recheck");
    }
    for (const [child, value] of Object.entries(recheckRaw)) {
      if (!(QUEUE_PARK_CONDITION_TYPES as readonly string[]).includes(child)) {
        return laneFailure("config.key.unknown", origins, `queue.park-recheck.${child}`);
      }
      if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
        return laneFailure("config.value.invalid", origins, `queue.park-recheck.${child}`);
      }
      recheck[child as QueueParkConditionType] = value;
    }
  }
  return { ok: true, value: { leaseTtlMs: ttl, parkRecheckMs: recheck } };
};

/* ------------------------------- daemon ---------------------------------- */

const DAEMON_DEFAULT_SOCKET_NAME = "daemon.sock" as const;

const isAbsolutePath = (path: string): boolean =>
  path.startsWith("/") || /^[A-Za-z]:[\\/]/u.test(path);

/** Lexically normalize separators and dot segments; no filesystem access. */
const normalizePath = (path: string): string => {
  const unified = path.replaceAll("\\", "/");
  const absolute = unified.startsWith("/");
  const segments: string[] = [];
  for (const segment of unified.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (segments.length > 0 && segments[segments.length - 1] !== "..") segments.pop();
      else if (!absolute) segments.push("..");
      continue;
    }
    segments.push(segment);
  }
  const joined = segments.join("/");
  return absolute ? `/${joined}` : joined;
};

const isInside = (path: string, directory: string): boolean => {
  const normalizedDirectory = normalizePath(directory).replace(/\/+$/u, "");
  return path === normalizedDirectory || path.startsWith(`${normalizedDirectory}/`);
};

const positiveInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0;

/**
 * Validate the resolved `daemon` branch and project it into typed settings.
 *
 * The transport must be implemented (`unix` or `stdio`); a declared-but-not-
 * delivered value is refused naming the implemented set. The socket path
 * resolves inside the injected state directory; an outside path is
 * `config.value.invalid`.
 */
export const resolveDaemonSettings = (
  values: Readonly<Record<string, ConfigValue>>,
  origins: ConfigNodeOrigins = {},
  options: { readonly stateDirectory: string },
): Result<DaemonSettings, ConfigFailure> => {
  const branch = values.daemon;
  const merged: Record<string, unknown> = {
    "heartbeat-interval": DAEMON_DEFAULT_HEARTBEAT_INTERVAL_MS,
    "heartbeat-cycle": DAEMON_DEFAULT_HEARTBEAT_CYCLE_MS,
    "lock-staleness": DAEMON_DEFAULT_LOCK_STALENESS_MS,
    "poll-interval": DAEMON_DEFAULT_POLL_INTERVAL_MS,
    "watch-poll-interval": DAEMON_DEFAULT_WATCH_POLL_INTERVAL_MS,
    "response-timeout": DAEMON_DEFAULT_RESPONSE_TIMEOUT_MS,
    "subscription-buffer": DAEMON_DEFAULT_SUBSCRIPTION_BUFFER,
    "frame-max-bytes": DAEMON_MAX_FRAME_BYTES,
    "reconcile-max-lanes": DAEMON_DEFAULT_RECONCILE_MAX_LANES,
    transport: "unix",
  };
  if (branch !== undefined) {
    if (!isPlainRecord(branch)) return laneFailure("config.value.invalid", origins, "daemon");
    for (const [key, value] of Object.entries(branch)) {
      if (!(key in merged) && key !== "socket-path") {
        return laneFailure("config.key.unknown", origins, `daemon.${key}`);
      }
      merged[key] = value;
    }
  }
  for (const key of [
    "heartbeat-interval",
    "heartbeat-cycle",
    "lock-staleness",
    "poll-interval",
    "watch-poll-interval",
    "response-timeout",
    "subscription-buffer",
    "frame-max-bytes",
    "reconcile-max-lanes",
  ]) {
    if (!positiveInteger(merged[key])) {
      return laneFailure("config.value.invalid", origins, `daemon.${key}`);
    }
  }
  const transport = merged.transport;
  if (typeof transport !== "string") {
    return laneFailure("config.value.invalid", origins, "daemon.transport");
  }
  if (!(DAEMON_DECLARED_TRANSPORTS as readonly string[]).includes(transport)) {
    return laneFailure("config.value.invalid", origins, "daemon.transport");
  }
  if (!(DAEMON_IMPLEMENTED_TRANSPORTS as readonly string[]).includes(transport)) {
    return laneFailure("config.value.invalid", origins, "daemon.transport");
  }
  const stateDirectory = normalizePath(options.stateDirectory).replace(/\/+$/u, "");
  const rawSocket = merged["socket-path"];
  let socketPath: string;
  if (rawSocket === undefined) {
    socketPath = `${stateDirectory}/${DAEMON_DEFAULT_SOCKET_NAME}`;
  } else {
    if (typeof rawSocket !== "string" || rawSocket.length === 0) {
      return laneFailure("config.value.invalid", origins, "daemon.socket-path");
    }
    socketPath = isAbsolutePath(rawSocket)
      ? normalizePath(rawSocket)
      : `${stateDirectory}/${normalizePath(rawSocket)}`;
    if (!isInside(socketPath, stateDirectory)) {
      return laneFailure("config.value.invalid", origins, "daemon.socket-path");
    }
  }
  return {
    ok: true,
    value: {
      heartbeatIntervalMs: merged["heartbeat-interval"] as number,
      heartbeatCycleMs: merged["heartbeat-cycle"] as number,
      lockStalenessMs: merged["lock-staleness"] as number,
      pollIntervalMs: merged["poll-interval"] as number,
      watchPollIntervalMs: merged["watch-poll-interval"] as number,
      responseTimeoutMs: merged["response-timeout"] as number,
      subscriptionBuffer: merged["subscription-buffer"] as number,
      frameMaxBytes: merged["frame-max-bytes"] as number,
      reconcileMaxLanes: merged["reconcile-max-lanes"] as number,
      transport: transport as DaemonImplementedTransport,
      socketPath,
    },
  };
};

const POLL_KEY_NAMES = ["base-interval", "max-interval", "min-spacing"] as const;

const pollDefaults = (): Record<PollPlatform, PlatformPollSettings> => ({
  github: { baseIntervalMs: 5_000, maxIntervalMs: 60_000, minSpacingMs: 1_000 },
  gitlab: { baseIntervalMs: 5_000, maxIntervalMs: 60_000, minSpacingMs: 1_000 },
  jira: { baseIntervalMs: 5_000, maxIntervalMs: 60_000, minSpacingMs: 1_000 },
});

/**
 * Validate the resolved `poll` branch: the closed platform set and each key's
 * positive-integer domain. An unknown platform or key is `config.key.unknown`;
 * a bad value or base above max is `config.value.invalid`.
 */
export const resolvePollSettings = (
  values: Readonly<Record<string, ConfigValue>>,
  origins: ConfigNodeOrigins = {},
): Result<PollSettings, ConfigFailure> => {
  const branch = values.poll;
  const resolved = pollDefaults();
  if (branch === undefined) return { ok: true, value: resolved };
  if (!isPlainRecord(branch)) return laneFailure("config.value.invalid", origins, "poll");
  for (const [platform, settings] of Object.entries(branch)) {
    if (!(POLL_PLATFORMS as readonly string[]).includes(platform)) {
      return laneFailure("config.key.unknown", origins, `poll.${platform}`);
    }
    if (!isPlainRecord(settings)) {
      return laneFailure("config.value.invalid", origins, `poll.${platform}`);
    }
    for (const key of Object.keys(settings)) {
      if (!(POLL_KEY_NAMES as readonly string[]).includes(key)) {
        return laneFailure("config.key.unknown", origins, `poll.${platform}.${key}`);
      }
    }
    for (const key of POLL_KEY_NAMES) {
      if (!positiveInteger(settings[key])) {
        return laneFailure("config.value.invalid", origins, `poll.${platform}.${key}`);
      }
    }
    const base = settings["base-interval"] as number;
    const max = settings["max-interval"] as number;
    if (base > max) {
      return laneFailure("config.value.invalid", origins, `poll.${platform}.base-interval`);
    }
    resolved[platform as PollPlatform] = {
      baseIntervalMs: base,
      maxIntervalMs: max,
      minSpacingMs: settings["min-spacing"] as number,
    };
  }
  return { ok: true, value: resolved };
};

/** The scope selector a compaction policy resolves for one boundary. */
export type CompactionScope = {
  readonly role?: string;
  readonly profile?: string;
  readonly model?: string;
};

/** One resolved scope override; absent fields inherit the next-less-specific scope. */
export type CompactionScopeOverride = {
  readonly enabled?: boolean;
  readonly softLimitTokens?: number;
};

/** The resolved `compaction` branch for one scope selector. */
export type CompactionSettings = {
  readonly enabled: boolean;
  readonly softLimitTokens: number;
  readonly boundaries: {
    readonly phase: boolean;
    readonly workflow: boolean;
    readonly review: boolean;
  };
  readonly roles: Readonly<Record<string, CompactionScopeOverride>>;
  readonly profiles: Readonly<Record<string, CompactionScopeOverride>>;
  readonly models: Readonly<Record<string, CompactionScopeOverride>>;
};

const COMPACTION_ROOT_KEYS = [
  "enabled",
  "soft-limit-tokens",
  "boundaries",
  "roles",
  "profiles",
  "models",
] as const;
const COMPACTION_BOUNDARY_KEYS = ["phase", "workflow", "review"] as const;
const COMPACTION_OVERRIDE_KEYS = ["enabled", "soft-limit-tokens"] as const;

const positiveCompactionLimit = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && value > 0;

const parseCompactionOverrideMap = (
  branch: Record<string, unknown>,
  field: "roles" | "profiles" | "models",
  origins: ConfigNodeOrigins,
): Result<Record<string, CompactionScopeOverride>, ConfigFailure> => {
  const raw = branch[field];
  if (raw === undefined) return { ok: true, value: {} };
  if (!isPlainRecord(raw)) {
    return laneFailure("config.value.invalid", origins, `compaction.${field}`);
  }
  const resolved: Record<string, CompactionScopeOverride> = {};
  for (const [name, entry] of Object.entries(raw)) {
    const path = `compaction.${field}.${name}`;
    if (!isPlainRecord(entry)) return laneFailure("config.value.invalid", origins, path);
    for (const key of Object.keys(entry)) {
      if (!(COMPACTION_OVERRIDE_KEYS as readonly string[]).includes(key)) {
        return laneFailure("config.key.unknown", origins, `${path}.${key}`);
      }
    }
    let enabled: boolean | undefined;
    if (entry.enabled !== undefined) {
      if (typeof entry.enabled !== "boolean") {
        return laneFailure("config.value.invalid", origins, `${path}.enabled`);
      }
      enabled = entry.enabled;
    }
    let softLimitTokens: number | undefined;
    if (entry["soft-limit-tokens"] !== undefined) {
      if (!positiveCompactionLimit(entry["soft-limit-tokens"])) {
        return laneFailure("config.value.invalid", origins, `${path}.soft-limit-tokens`);
      }
      softLimitTokens = entry["soft-limit-tokens"];
    }
    resolved[name] = {
      ...(enabled === undefined ? {} : { enabled }),
      ...(softLimitTokens === undefined ? {} : { softLimitTokens }),
    };
  }
  return { ok: true, value: resolved };
};

/**
 * Validate the whole `compaction` branch fail closed (naming the dotted key and
 * its origin) and resolve the model-over-profile-over-role-over-base scope
 * selector field by field. Absent branch or fields resolve shipped defaults.
 */
export const resolveCompactionSettings = (
  values: Readonly<Record<string, ConfigValue>>,
  origins: ConfigNodeOrigins = {},
  scope: CompactionScope = {},
): Result<CompactionSettings, ConfigFailure> => {
  const branch = values.compaction;
  let enabled = true;
  let softLimitTokens = 120_000;
  let boundaries = { phase: true, workflow: true, review: true };
  let roles: Record<string, CompactionScopeOverride> = {};
  let profiles: Record<string, CompactionScopeOverride> = {};
  let models: Record<string, CompactionScopeOverride> = {};
  if (branch !== undefined) {
    if (!isPlainRecord(branch)) {
      return laneFailure("config.value.invalid", origins, "compaction");
    }
    for (const key of Object.keys(branch)) {
      if (!(COMPACTION_ROOT_KEYS as readonly string[]).includes(key)) {
        return laneFailure("config.key.unknown", origins, `compaction.${key}`);
      }
    }
    if (branch.enabled !== undefined) {
      if (typeof branch.enabled !== "boolean") {
        return laneFailure("config.value.invalid", origins, "compaction.enabled");
      }
      enabled = branch.enabled;
    }
    if (branch["soft-limit-tokens"] !== undefined) {
      if (!positiveCompactionLimit(branch["soft-limit-tokens"])) {
        return laneFailure("config.value.invalid", origins, "compaction.soft-limit-tokens");
      }
      softLimitTokens = branch["soft-limit-tokens"];
    }
    if (branch.boundaries !== undefined) {
      const rawBoundaries = branch.boundaries;
      if (!isPlainRecord(rawBoundaries)) {
        return laneFailure("config.value.invalid", origins, "compaction.boundaries");
      }
      for (const key of Object.keys(rawBoundaries)) {
        if (!(COMPACTION_BOUNDARY_KEYS as readonly string[]).includes(key)) {
          return laneFailure("config.key.unknown", origins, `compaction.boundaries.${key}`);
        }
      }
      const next = { phase: true, workflow: true, review: true };
      for (const key of COMPACTION_BOUNDARY_KEYS) {
        const value = rawBoundaries[key];
        if (value !== undefined) {
          if (typeof value !== "boolean") {
            return laneFailure("config.value.invalid", origins, `compaction.boundaries.${key}`);
          }
          next[key] = value;
        }
      }
      boundaries = next;
    }
    const parsedRoles = parseCompactionOverrideMap(branch, "roles", origins);
    if (!parsedRoles.ok) return parsedRoles;
    roles = parsedRoles.value;
    const parsedProfiles = parseCompactionOverrideMap(branch, "profiles", origins);
    if (!parsedProfiles.ok) return parsedProfiles;
    profiles = parsedProfiles.value;
    const parsedModels = parseCompactionOverrideMap(branch, "models", origins);
    if (!parsedModels.ok) return parsedModels;
    models = parsedModels.value;
  }
  const apply = (entry: CompactionScopeOverride | undefined): void => {
    if (entry === undefined) return;
    if (entry.enabled !== undefined) enabled = entry.enabled;
    if (entry.softLimitTokens !== undefined) softLimitTokens = entry.softLimitTokens;
  };
  if (scope.role !== undefined && Object.hasOwn(roles, scope.role)) apply(roles[scope.role]);
  if (scope.profile !== undefined && Object.hasOwn(profiles, scope.profile)) {
    apply(profiles[scope.profile]);
  }
  if (scope.model !== undefined && Object.hasOwn(models, scope.model)) {
    apply(models[scope.model]);
  }
  return {
    ok: true,
    value: { enabled, softLimitTokens, boundaries, roles, profiles, models },
  };
};

/* --------------------------- state-directory scope ----------------------- */

/**
 * The state-directory scope rule now lives in the app tier
 * (`packages/core/src/app/state-scope.ts`) so exactly one home-plus-brand
 * composition and one override precedence exist in the tree (GH-288 DEC-12).
 * Configuration keeps the daemon branch and every other resolved setting.
 */

/**
 * The declared current-prefix environment names for one catalog (GH-365 F-6).
 * The legacy adapter maps a pre-freeze name only when `<prefix><suffix>` is in
 * this set; the prefix is the invoking identity's derived environment prefix.
 */
export const configEnvironmentNames = (
  catalog: ConfigCatalog,
  environmentPrefix: string,
): ReadonlySet<string> =>
  new Set(
    catalogPaths(catalog).flatMap(([path, field]) =>
      field.env
        ? [`${environmentPrefix}${path.toUpperCase().replaceAll(".", "__").replaceAll("-", "_")}`]
        : [],
    ),
  );
