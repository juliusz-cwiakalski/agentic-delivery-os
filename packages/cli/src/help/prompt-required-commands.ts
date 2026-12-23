/**
 * The prompt-required command set (GH-242 F-1, §8.1).
 *
 * This module is dependency-free on purpose: checks and tests that need the
 * command list import it directly, so they resolve no workspace entrypoint and
 * therefore no built `dist/` output. The entrypoint and the help inventory
 * import the same declaration.
 */

/** The exact §8.1 prompt-required command set composed by the entrypoint. */
export const PROMPT_REQUIRED_COMMANDS = [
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
  "metrics",
  "supervise",
  // GH-408 appends the live product and clone families ahead of the tail.
  "products",
  "clones",
  // GH-346 appends the install lifecycle family as the twenty-sixth.
  "install",
  // GH-348 appends the loop supervision family as the twenty-seventh.
  "loop",
  // GH-350 appends the provider family as the twenty-eighth and last.
  "provider",
  // GH-416 appends the lane-push command as the twenty-ninth and last.
  "push",
  // GH-434 appends the typed working-state and decisions families before the tail.
  "state",
  "decisions",
  // GH-435 appends the contract family as the thirty-fourth, before the tail.
  "contract",
  // GH-435 appends the preflight as the thirty-fifth, before the tail.
  "preflight",
  // GH-412 appends the lane's sync as the thirty-sixth.
  "sync",
  // GH-436 appends the context-bundle family as the thirty-seventh, after sync.
  "context",
  // GH-436 appends the step and workflow families as the thirty-eighth and
  // thirty-ninth, after context (DEC-29: context, step, workflow, then review).
  "step",
  "workflow",
  // GH-436 retires `phase` into `workflow` and leaves review as the
  // thirty-ninth and last member (DEC-11, DEC-29).
  "review",
  // GH-437 appends the obligation mutation family as the fortieth and last,
  // after review (DEC-13).
  "obligation",
  // GH-521 appends the message composition family as the forty-first, after
  // obligation.
  "message",
  // GH-438 appends the host-level evidence vault family as the forty-second,
  // after message.
  "evidence",
  // GH-542 mounts the doctor wiring diagnosis family as the forty-third,
  // after evidence (API-5).
  "doctor",
  // GH-546 appends the archive recovery family as the forty-fourth and last,
  // after doctor.
  "archive",
] as const;

export type PromptRequiredCommand = (typeof PROMPT_REQUIRED_COMMANDS)[number];
