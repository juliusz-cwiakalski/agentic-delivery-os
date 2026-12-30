/**
 * The pinned closed-contract baseline (GH-354 §6.1, TC-CONTRACT-001).
 *
 * Every value below is a LITERAL pin of the delivered surface before this
 * change. The invariance suite re-derives each surface from the live modules and
 * compares it against these pins, so a diff is a failure rather than a
 * self-fulfilling capture.
 */

import { CLAUDE_CAPABILITIES } from "../../../../packages/adapters/src/harness/claude";
import { OPENCODE_CAPABILITIES } from "../../../../packages/adapters/src/harness/opencode";
import { catalogPaths, PRODUCTION_CATALOG } from "../../../../packages/core/src/config/catalog";
import {
  DELIVERY_RESULT_TAXONOMY,
  DOMAIN_KINDS,
  ERROR_TABLE,
  HARNESS_GAP_REASONS,
  HARNESS_KINDS,
  HARNESS_LIFECYCLE_CAPABILITIES,
  HARNESS_OPERATIONS,
} from "../../../../packages/core/src/contracts/index";

export type AdapterDeclaration = {
  readonly supportedOperations: readonly string[];
  readonly lifecycleCapabilities: readonly string[];
  readonly declaredGaps: readonly string[];
};

export type ContractBaseline = {
  readonly operations: readonly string[];
  readonly lifecycleCapabilities: readonly string[];
  readonly gapReasons: readonly string[];
  readonly harnessKinds: readonly string[];
  readonly errorRowCount: number;
  readonly tokens: readonly (readonly [string, string])[];
  readonly domainKinds: readonly string[];
  readonly laneKeys: readonly string[];
  readonly attemptKeys: readonly string[];
  readonly evidenceRefs: number;
  readonly attemptsHumanLines: number;
  readonly attemptsHumanBytes: number;
  readonly configurationKeyCount: number;
  readonly opencode: AdapterDeclaration;
  readonly claude: AdapterDeclaration;
};

/** The lane record key set (the delivered field set plus the GH-404 additive worktree context). */
export const LANE_KEYS = [
  "schema",
  "ref",
  "repository",
  "attemptId",
  "sessionId",
  "harnessKind",
  "owner",
  "iterationOrdinal",
  "restartsConsumed",
  "state",
  "recordedAt",
  "lastToken",
  "lastOutcome",
  "worktreePath",
  "providerProfile",
  "baseRef",
  // GH-422 DM-4: the lane's binding set, additive and optional.
  "seats",
] as const;

/**
 * The attempt record key set. Exactly one additive field may be added on top of
 * the delivered set: GH-426's `observedRun` (DM-1); no other field is admitted.
 */
export const ATTEMPT_KEYS = [
  "schema",
  "attemptId",
  "repository",
  "ref",
  "harness",
  "evidenceClass",
  "startedAt",
  "finishedAt",
  "handoverState",
  "outcome",
  "token",
  "comparison",
  "falseSuccess",
  "corroboration",
  "evidenceRefs",
  "recordedAt",
  "sessionIds",
  // GH-426 DM-1: the observed run, additive and optional.
  "observedRun",
] as const;

export const CONTRACT_BASELINE: ContractBaseline = {
  operations: ["spawn", "deliver", "resume", "steer", "collect", "session-list", "terminate"],
  lifecycleCapabilities: [
    "headless-spawn",
    "resume-steer-injection",
    "session-introspection",
    "telemetry-extraction",
  ],
  gapReasons: [
    "provider-unsupported",
    "adapter-not-implemented",
    "plan-restriction",
    "headless-mode-limitation",
  ],
  harnessKinds: ["opencode", "claude-code"],
  // GH-439 adds the `commit.path.hard-locked` refusal row (230 -> 231).
  errorRowCount: 231,
  tokens: [
    ["merged", "success"],
    ["blocked", "success"],
    ["pr-open", "success"],
    ["pr-open-unverified", "success"],
    ["failed", "user-validation"],
    ["finished", "success"],
    ["max-restarts", "user-validation"],
    ["state-unverified", "platform-provider"],
    ["partial", "user-validation"],
    ["noop-lane-permission", "user-validation"],
    ["noop-lane-nothing-to-do", "success"],
  ],
  domainKinds: [
    "provider",
    "input",
    "config",
    "state",
    "lint",
    "verify",
    "db",
    "closeout",
    "plan",
    "watchdog",
    "commit",
    "status",
    "blockers",
    "doctor",
    "merge",
    "harness",
    "retro",
    "spend",
    "ceremony",
    "queue",
    "dispatch",
    "daemon",
    "coordinator",
    "projects",
    "repos",
    "events",
    "board",
    "steer",
    "supervise",
    "metrics",
    "install",
    "change",
    "message",
  ],
  laneKeys: [...LANE_KEYS],
  attemptKeys: [...ATTEMPT_KEYS],
  evidenceRefs: 16,
  attemptsHumanLines: 40,
  attemptsHumanBytes: 8192,
  // GH-394 DM-5: the declarable tracker credential reference grows the
  // catalog by the github branch (the branch, its credential node, its
  // source-key node, and the eight per-style keys). GH-404 DM-3/DM-4: the two
  // additive lane worktree worker settings grow it by two more leaf keys.
  // GH-413 DM-6: the peak-pausing exception grows it by one more leaf key.
  // GH-435 DM-6: the command policy's declaration grows it by the
  // `commandPolicy` branch and its one `allow` leaf; GH-426 DM-4 adds the one
  // `lane.resume-start-bound` leaf. GH-437 DM-1 adds the `surfaceMap` branch
  // and its eleven nodes (schemaVersion, flags, the seven pattern lists,
  // protected, thinCoverageBelow). GH-529 adds the `provider.peakDefaults`
  // record branch leaf. GH-532 adds the `compaction` branch and its keys.
  // GH-568 adds the `merge.held-landing-budget` leaf.
  // GH-571 adds the `lane.provisioning-bound` leaf. GH-595 adds the
  // `verify.preflight-max-concurrent-commands` leaf under verify. GH-614 adds
  // the `verify.quality-gates-bound-ms` leaf after GH-595. GH-582 adds the
  // `verify.max-concurrent-gate-batteries` leaf under verify. GH-596 adds the
  // two environmental gate-stop leaves under lane. GH-565 adds the
  // `landing.engine-owned` leaf under the landing branch.
  // GH-336 adds the `jira` branch (the branch, its credential node, its
  // source-key node, the eight per-style keys and the `jira.workflows` record).
  // GH-593 adds the `resources` branch node and its four leaves after
  // compaction; GH-546 adds the `archive` branch and its two leaves before
  // compaction. GH-439 adds the `lockClasses` branch and its three leaves
  // (`schemaVersion`, `hard`, `soft`) after surfaceMap. GH-396 adds the
  // additive host-only `credentials`, `bindings` and `integrations` record
  // branches after resources.
  configurationKeyCount: 169,
  opencode: {
    supportedOperations: [
      "spawn",
      "deliver",
      "resume",
      "steer",
      "collect",
      "session-list",
      "terminate",
    ],
    lifecycleCapabilities: [
      "headless-spawn",
      "resume-steer-injection",
      "session-introspection",
      "telemetry-extraction",
    ],
    declaredGaps: ["worktree-activity"],
  },
  claude: {
    supportedOperations: ["spawn", "collect"],
    lifecycleCapabilities: ["headless-spawn", "telemetry-extraction"],
    declaredGaps: [
      "terminate",
      "deliver",
      "resume",
      "steer",
      "session-list",
      "resume-steer-injection",
      "session-introspection",
      "session-traffic",
      "worktree-activity",
      "process",
    ],
  },
};

/** The live surfaces in the baseline's shape, re-derived for comparison. */
export const captureLiveContract = (): ContractBaseline => ({
  operations: [...HARNESS_OPERATIONS],
  lifecycleCapabilities: [...HARNESS_LIFECYCLE_CAPABILITIES],
  gapReasons: [...HARNESS_GAP_REASONS],
  harnessKinds: [...HARNESS_KINDS],
  errorRowCount: ERROR_TABLE.length,
  tokens: DELIVERY_RESULT_TAXONOMY.map((row) => [row.token, row.projectionClass] as const),
  domainKinds: [...DOMAIN_KINDS],
  laneKeys: [...LANE_KEYS],
  attemptKeys: [...ATTEMPT_KEYS],
  evidenceRefs: 16,
  attemptsHumanLines: 40,
  attemptsHumanBytes: 8192,
  configurationKeyCount: catalogPaths(PRODUCTION_CATALOG).length,
  opencode: {
    supportedOperations: [...OPENCODE_CAPABILITIES.supportedOperations],
    lifecycleCapabilities: [...OPENCODE_CAPABILITIES.lifecycleCapabilities],
    declaredGaps: OPENCODE_CAPABILITIES.declaredGaps.map((gap) => gap.capability),
  },
  claude: {
    supportedOperations: [...CLAUDE_CAPABILITIES.supportedOperations],
    lifecycleCapabilities: [...CLAUDE_CAPABILITIES.lifecycleCapabilities],
    declaredGaps: CLAUDE_CAPABILITIES.declaredGaps.map((gap) => gap.capability),
  },
});
