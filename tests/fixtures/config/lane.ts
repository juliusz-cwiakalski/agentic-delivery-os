/**
 * Committed lane-configuration fixtures (GH-235 TC-ECON-070/071, D-12).
 *
 * The invalid matrix follows D-12: `lane.restart-budget` accepts integers >= 0
 * (zero is a valid admit-no-restarts policy), `lane.liveness-interval` accepts
 * integers > 0, unknown keys use `config.key.unknown`, and wrong types or
 * invalid values use `config.value.invalid`.
 */
import type { ConfigSourceFacts, ConfigValue } from "../../../packages/core/src/contracts/config";
import { fileFacts } from "./facts";

export const laneSource = (
  lane: ConfigValue,
  layer: "repository-committed" | "user-global" = "repository-committed",
): ConfigSourceFacts => fileFacts(layer, { lane }, 21);

export type InvalidLaneCase = {
  readonly id: string;
  readonly lane: ConfigValue;
  readonly code: "config.key.unknown" | "config.value.invalid";
  readonly key: string;
};

export const INVALID_LANE_CASES: readonly InvalidLaneCase[] = [
  {
    id: "unknown-key",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "max-restarts": 2 },
    code: "config.key.unknown",
    key: "lane",
  },
  {
    id: "budget-string",
    lane: { "liveness-interval": 30000, "restart-budget": "3" },
    code: "config.value.invalid",
    key: "lane",
  },
  {
    id: "budget-float",
    lane: { "liveness-interval": 30000, "restart-budget": 2.5 },
    code: "config.value.invalid",
    key: "lane.restart-budget",
  },
  {
    id: "budget-boolean",
    lane: { "liveness-interval": 30000, "restart-budget": true },
    code: "config.value.invalid",
    key: "lane",
  },
  {
    id: "budget-negative",
    lane: { "liveness-interval": 30000, "restart-budget": -1 },
    code: "config.value.invalid",
    key: "lane.restart-budget",
  },
  {
    id: "budget-non-integer",
    lane: { "liveness-interval": 30000, "restart-budget": 1.5 },
    code: "config.value.invalid",
    key: "lane.restart-budget",
  },
  {
    id: "interval-string",
    lane: { "liveness-interval": "30000", "restart-budget": 3 },
    code: "config.value.invalid",
    key: "lane",
  },
  {
    id: "interval-float",
    lane: { "liveness-interval": 30000.5, "restart-budget": 3 },
    code: "config.value.invalid",
    key: "lane.liveness-interval",
  },
  {
    id: "interval-boolean",
    lane: { "liveness-interval": false, "restart-budget": 3 },
    code: "config.value.invalid",
    key: "lane",
  },
  {
    id: "interval-zero",
    lane: { "liveness-interval": 0, "restart-budget": 3 },
    code: "config.value.invalid",
    key: "lane.liveness-interval",
  },
  {
    id: "interval-negative",
    lane: { "liveness-interval": -1, "restart-budget": 3 },
    code: "config.value.invalid",
    key: "lane.liveness-interval",
  },
  {
    id: "interval-non-integer",
    lane: { "liveness-interval": 1000.25, "restart-budget": 3 },
    code: "config.value.invalid",
    key: "lane.liveness-interval",
  },
  {
    id: "lane-scalar",
    lane: "lane",
    code: "config.value.invalid",
    key: "lane",
  },
  {
    id: "worktree-root-number",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "worktree-root": 42 },
    code: "config.value.invalid",
    key: "lane",
  },
  {
    id: "worktree-root-empty",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "worktree-root": "   " },
    code: "config.value.invalid",
    key: "lane.worktree-root",
  },
  {
    id: "disable-worktrees-string",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "disable-worktrees": "no" },
    code: "config.value.invalid",
    key: "lane",
  },
  {
    id: "disable-peak-pausing-string",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "disable-peak-pausing": "yes" },
    code: "config.value.invalid",
    key: "lane",
  },
  {
    id: "disable-peak-pausing-number",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "disable-peak-pausing": 1 },
    code: "config.value.invalid",
    key: "lane",
  },
  // GH-412 DM-2/DM-3/DM-10: the four additive keys validate at their own key.
  {
    id: "max-concurrent-zero",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "max-concurrent-lanes": 0 },
    code: "config.value.invalid",
    key: "lane.max-concurrent-lanes",
  },
  {
    id: "max-concurrent-negative",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "max-concurrent-lanes": -1 },
    code: "config.value.invalid",
    key: "lane.max-concurrent-lanes",
  },
  {
    id: "max-concurrent-non-integer",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "max-concurrent-lanes": 1.5 },
    code: "config.value.invalid",
    key: "lane.max-concurrent-lanes",
  },
  {
    id: "min-paid-balance-negative",
    lane: {
      "liveness-interval": 30000,
      "restart-budget": 3,
      "min-paid-balance-per-lane": -1,
    },
    code: "config.value.invalid",
    key: "lane.min-paid-balance-per-lane",
  },
  {
    id: "min-paid-balance-non-integer",
    lane: {
      "liveness-interval": 30000,
      "restart-budget": 3,
      "min-paid-balance-per-lane": 0.5,
    },
    code: "config.value.invalid",
    key: "lane.min-paid-balance-per-lane",
  },
  {
    id: "paid-balance-negative",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "paid-balance": -1 },
    code: "config.value.invalid",
    key: "lane.paid-balance",
  },
  {
    id: "paid-balance-non-integer",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "paid-balance": 2.5 },
    code: "config.value.invalid",
    key: "lane.paid-balance",
  },
  {
    id: "ci-wait-negative",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "ci-wait": -1 },
    code: "config.value.invalid",
    key: "lane.ci-wait",
  },
  {
    id: "ci-wait-non-integer",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "ci-wait": 1.5 },
    code: "config.value.invalid",
    key: "lane.ci-wait",
  },
  // The worktree guard (GH-412 DEC-13, AC-F2-1): a cap above 1 with worktrees
  // disabled is refused at the cap key, in the delivered ConfigFailure shape.
  {
    id: "worktree-guard",
    lane: {
      "liveness-interval": 30000,
      "restart-budget": 3,
      "max-concurrent-lanes": 2,
      "disable-worktrees": true,
    },
    code: "config.value.invalid",
    key: "lane.max-concurrent-lanes",
  },
  // GH-426 DM-4 (TC-RCLOSE-005 step 3): the resume-start bound is an integer
  // greater than zero. A STRING is refused at the config SCHEMA layer (the key
  // is `type: "number"`), whose ConfigFailure carries no `key` and is named by
  // the branch; the zero, negative and non-integer values pass the schema and
  // are refused semantically at the key itself (review F-1).
  {
    id: "resume-start-bound-string",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "resume-start-bound": "120000" },
    code: "config.value.invalid",
    key: "lane",
  },
  {
    id: "resume-start-bound-zero",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "resume-start-bound": 0 },
    code: "config.value.invalid",
    key: "lane.resume-start-bound",
  },
  {
    id: "resume-start-bound-negative",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "resume-start-bound": -1 },
    code: "config.value.invalid",
    key: "lane.resume-start-bound",
  },
  {
    id: "resume-start-bound-non-integer",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "resume-start-bound": 1.5 },
    code: "config.value.invalid",
    key: "lane.resume-start-bound",
  },
  // GH-571: the provisioning bound is an integer greater than zero. A STRING
  // falls at the config schema layer keylessly (named by the branch), while
  // integer-domain violations fail semantically at the key itself.
  {
    id: "provisioning-bound-string",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "provisioning-bound": "120000" },
    code: "config.value.invalid",
    key: "lane",
  },
  {
    id: "provisioning-bound-zero",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "provisioning-bound": 0 },
    code: "config.value.invalid",
    key: "lane.provisioning-bound",
  },
  {
    id: "provisioning-bound-negative",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "provisioning-bound": -1 },
    code: "config.value.invalid",
    key: "lane.provisioning-bound",
  },
  {
    id: "provisioning-bound-non-integer",
    lane: { "liveness-interval": 30000, "restart-budget": 3, "provisioning-bound": 1.5 },
    code: "config.value.invalid",
    key: "lane.provisioning-bound",
  },
] as const;

/** A valid raised resume-start bound (GH-426 DM-4). */
export const RESUME_START_BOUND_RAISED_SOURCE: ConfigSourceFacts = laneSource({
  "liveness-interval": 30000,
  "restart-budget": 3,
  "resume-start-bound": 240000,
});

/** A resolvable zero bound: the positive control proving budget 0 is valid (D-12). */
export const ZERO_BUDGET_SOURCE: ConfigSourceFacts = laneSource({
  "liveness-interval": 30000,
  "restart-budget": 0,
});

/** The valid non-zero control. */
export const VALID_LANE_SOURCE: ConfigSourceFacts = laneSource({
  "liveness-interval": 15000,
  "restart-budget": 5,
});

/**
 * A valid branch carrying both GH-404 worktree worker settings: the explicit
 * worktree root (DM-3) and the set exception flag (DM-4).
 */
export const WORKTREE_SETTINGS_SOURCE: ConfigSourceFacts = laneSource({
  "liveness-interval": 30000,
  "restart-budget": 3,
  "worktree-root": "/tmp/lane-worktrees",
  "disable-worktrees": false,
});

/** A valid branch with only the worktree root set (DM-3 without DM-4). */
export const WORKTREE_ROOT_SOURCE: ConfigSourceFacts = laneSource({
  "liveness-interval": 30000,
  "restart-budget": 3,
  "worktree-root": "/var/lane-worktrees",
});

/** A valid branch with only the exception flag set (DM-4 without DM-3). */
export const DISABLE_WORKTREES_SOURCE: ConfigSourceFacts = laneSource({
  "liveness-interval": 30000,
  "restart-budget": 3,
  "disable-worktrees": true,
});

/** A valid branch with automatic peak pausing disabled (GH-413 DM-6, DEC-2). */
export const DISABLE_PEAK_PAUSING_SOURCE: ConfigSourceFacts = laneSource({
  "liveness-interval": 30000,
  "restart-budget": 3,
  "disable-peak-pausing": true,
});

/** A valid branch with automatic peak pausing explicitly enabled (false). */
export const ENABLE_PEAK_PAUSING_SOURCE: ConfigSourceFacts = laneSource({
  "liveness-interval": 30000,
  "restart-budget": 3,
  "disable-peak-pausing": false,
});

/** A valid cap above 1 with worktrees enabled (the supported parallel control). */
export const MAX_LANES_SOURCE: ConfigSourceFacts = laneSource({
  "liveness-interval": 30000,
  "restart-budget": 3,
  "max-concurrent-lanes": 3,
});

/** A valid declared budget: floor 7 with a declared balance of 0. */
export const BUDGET_SOURCE: ConfigSourceFacts = laneSource({
  "liveness-interval": 30000,
  "restart-budget": 3,
  "min-paid-balance-per-lane": 7,
  "paid-balance": 0,
});

/** The valid CI-wait boundary: `0` means one read and report the verdict. */
export const CI_WAIT_ZERO_SOURCE: ConfigSourceFacts = laneSource({
  "liveness-interval": 30000,
  "restart-budget": 3,
  "ci-wait": 0,
});

/** A valid short CI wait. */
export const CI_WAIT_SHORT_SOURCE: ConfigSourceFacts = laneSource({
  "liveness-interval": 30000,
  "restart-budget": 3,
  "ci-wait": 1,
});

/** A valid long CI wait. */
export const CI_WAIT_LONG_SOURCE: ConfigSourceFacts = laneSource({
  "liveness-interval": 30000,
  "restart-budget": 3,
  "ci-wait": 3600000,
});
