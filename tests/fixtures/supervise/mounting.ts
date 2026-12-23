/**
 * The captured pre-change prompt-required family list (GH-295 TC-SUP-096): the
 * single statement of the delivered base of 23 (through GH-298's `steer`), so
 * the appended families (`metrics`, `supervise`, then GH-346's `install` = 26,
 * then GH-348's `loop` = 27, GH-350's `provider` = 28 and GH-416's `push` = 29) are asserted once and every count pin is
 * checked here.
 */
export const BASE_FAMILIES = [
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

/**
 * The mounted set: the delivered 23 plus metrics as the twenty-fourth family
 * (GH-299), supervise as the twenty-fifth (GH-295), GH-408's `products` and
 * `clones` as the twenty-sixth and twenty-seventh, GH-346's `install` as the
 * twenty-eighth, GH-348's `loop` as the twenty-ninth, GH-350's `provider`
 * as the thirtieth, GH-416's `push` as the thirty-first, GH-434's `state` as
 * the thirty-second and `decisions` as the thirty-third, GH-435's `contract`
 * as the thirty-fourth and its `preflight` as the thirty-fifth, GH-412's
 * `sync` as the thirty-sixth, GH-436's `context`, `step` and `workflow`
 * as the thirty-seventh, thirty-eighth and thirty-ninth, its `review` as the
 * thirty-ninth, GH-437's `obligation` as the fortieth, GH-521's `message` as the
 * forty-first, GH-438's `evidence` as the forty-second, GH-542's `doctor`
 * as the forty-third, and GH-546's `archive` as the forty-fourth and last.
 */
export const MOUNTED_FAMILIES = [
  ...BASE_FAMILIES,
  "metrics",
  "supervise",
  "products",
  "clones",
  "install",
  "loop",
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
  "evidence",
  "doctor",
  "archive",
] as const;
