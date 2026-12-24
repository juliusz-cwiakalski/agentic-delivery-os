/**
 * The captured prompt-required family lists (GH-299 TC-METRICS-080).
 *
 * One statement of the delivered 23-family base (steer at index 22), one of the
 * metrics-mounted 24-family set (GH-299), the merged 25-family set (GH-295
 * appends `supervise`), the 26-family set GH-346 appends `install` to, and the
 * 34-family set GH-434 moves `state` and `decisions` into, plus the pinning
 * files every count must move in.
 */

/** The families through GH-298: 23 entries with steer last. */
export const DELIVERED_FAMILIES = [
  "status",
  "brief",
  "queue",
  "lanes",
  "blockers",
  "commit",
  "lint",
  "plan",
  "verify",
  "merge",
  "closeout",
  "spend",
  "retro",
  "dispatch",
  "coordinator",
  "daemon",
  "projects",
  "repos",
  "events",
  "board",
  "ceremony",
  "steer",
] as const;

/** The mounted set after GH-299: metrics appended as the twenty-fourth family. */
export const METRICS_MOUNTED_FAMILIES = [...DELIVERED_FAMILIES, "metrics"] as const;

/** The merged mounted set: supervise appended as the twenty-fifth family. */
export const SUPERVISE_MOUNTED_FAMILIES = [...METRICS_MOUNTED_FAMILIES, "supervise"] as const;

/** The mounted set after GH-408: products 26th and clones 27th, ahead of the tail. */
export const PRODUCTS_MOUNTED_FAMILIES = [
  ...SUPERVISE_MOUNTED_FAMILIES,
  "products",
  "clones",
] as const;

/** The mounted set after GH-346: install appended as the twenty-eighth family. */
export const INSTALL_MOUNTED_FAMILIES = [...PRODUCTS_MOUNTED_FAMILIES, "install"] as const;

/** The mounted set after GH-348: loop appended as the twenty-ninth family. */
export const LOOP_MOUNTED_FAMILIES = [...INSTALL_MOUNTED_FAMILIES, "loop"] as const;

/**
 * The mounted set after GH-416: provider 30th and push 31st.
 *
 * GH-434 appends the typed working-state and decisions families before the tail;
 * GH-435 appends the contract family and, in the same change, the preflight:
 * state 32nd, decisions 33rd, contract 34th, preflight 35th, sync 36th, and
 * GH-436's context, step and workflow as the thirty-seventh, thirty-eighth and
 * thirty-ninth, and its review as the fortieth. GH-437's phase retirement
 * leaves review at 39, and its obligation mutation family is appended as the
 * fortieth. GH-521 appends the message composition family as the forty-first
 * after obligation, GH-438 appends the host-level evidence vault family as the
 * forty-second after message, GH-542 mounts the doctor wiring diagnosis
 * family as the forty-third, and GH-546 appends the archive recovery family as
 * the forty-fourth and last.
 */
export const MOUNTED_FAMILIES = [
  ...LOOP_MOUNTED_FAMILIES,
  "provider",
  "push",
  "state",
  "decisions",
  "contract",
  "preflight",
  "sync",
  "context",
  "step",
  "workflow",
  "review",
  "obligation",
  "message",
  // GH-438 appends the host-level evidence vault family after message.
  "evidence",
  // GH-542 mounts the doctor wiring diagnosis family as the forty-third.
  "doctor",
  // GH-546 appends the archive recovery family as the forty-fourth and last.
  "archive",
] as const;

/** The suites that pin the family count and must all read 44. */
export const PINNING_FILES = [
  "tests/structure/entrypoint-bin.test.ts",
  "tests/structure/steer-mounting.test.ts",
  "tests/structure/board-mounting.test.ts",
  "tests/structure/events-production-composition.test.ts",
  "tests/structure/dispatch-attempts-composition.test.ts",
  "tests/structure/daemon-production-composition.test.ts",
  "tests/behaviour/repos-help.test.ts",
  "tests/behaviour/board-help.test.ts",
  "tests/behaviour/events-mount-help.test.ts",
  "tests/behaviour/ceremony-cli.test.ts",
  "tests/structure/metrics-mounting.test.ts",
  "tests/structure/supervision-mounting.test.ts",
  "tests/structure/install-conformance.test.ts",
  "tests/behaviour/install-family-surface.test.ts",
  "tests/behaviour/entrypoint-two-bins.test.ts",
  "tests/structure/loop-production-composition.test.ts",
  "tests/structure/loop-production-session.test.ts",
] as const;

/** The declared non-count residual: the queue-ready control-matrix count. */
export const NON_COUNT_RESIDUAL = "tests/behaviour/queue-ready-negative-controls.test.ts";
