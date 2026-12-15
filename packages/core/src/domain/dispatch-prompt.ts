/**
 * The delivery-lifecycle prompt (GH-347 F-7, API-6, DM-6; DEC-8; TDR-0054).
 *
 * The fresh-spawn prompt is the lifecycle the shell lane carried, parameterized
 * by the work-item reference and the resolved base branch. It is data built by
 * one pure function; no constant sentence and no shell template lives here.
 */

/** The stable section markers the prompt carries (asserted, never prose-matched). */
export const DISPATCH_LIFECYCLE_SECTIONS = [
  "state-detection",
  "resume-sync",
  "actions-by-state",
  "eleven-phase-lifecycle",
  "merge-authority",
] as const;

export type DispatchLifecycleSection = (typeof DISPATCH_LIFECYCLE_SECTIONS)[number];

/** One section's stable marker plus its instruction text. */
export const DISPATCH_LIFECYCLE_SECTION_TITLES = {
  "state-detection": "State detection",
  "resume-sync": "Resume sync",
  "actions-by-state": "Actions by state",
  "eleven-phase-lifecycle": "Delivery lifecycle (eleven phases)",
  "merge-authority": "Merge authority",
} as const satisfies Readonly<Record<DispatchLifecycleSection, string>>;

export type DispatchLifecyclePromptInput = {
  readonly ref: string;
  readonly baseBranch: string;
};

/**
 * Build the lifecycle prompt for one dispatch.
 *
 * The five sections are present in the declared order, the ref and the base
 * branch appear literally, and the text is a single bounded document. A resume
 * with operator text uses that text instead (the caller decides).
 */
export const buildLifecyclePrompt = (input: DispatchLifecyclePromptInput): string => {
  const ref = input.ref;
  const base = input.baseBranch;
  return [
    `Deliver change ${ref} through the delivery lifecycle.`,
    "",
    "## State detection",
    `Determine the current state for ${ref} first: the recorded lane, the phase ledger, the branch, and the pull request. Never assume a state you did not observe.`,
    "State lives in the change folder under `doc/changes/**`: its typed stores (`chg-<workItemRef>-pm-notes.yaml`, `chg-<workItemRef>-open-items.yaml`, `events.jsonl`, `candidates/`), the clone state root `~/.jaiship-state/**` opened only through the typed command that owns it, and memory under `.ai/memory/**`. Local state lives in three scopes `jaiship context scopes <ref>` resolves as locations agents may read and write: the workstation scope `~/.jaiship-state/**`, the repository-shared scope `~/.jaiship-state/projects/<cloneKey>/local` (writable through the repository-shared local-scope carve-out) and the per-change scope `<changeFolder>/.local`. The repository-shared and per-change scopes are readable and writable local-state locations; `.ai/local/**` is checkout-local scratch only. State is never searched for outside the change folder's declared discovery path and product roots.",
    "",
    "## Resume sync",
    `Synchronize the working branch with ${base} before acting. Continue a recorded session when one exists; do not start a second session.`,
    "",
    "## Actions by state",
    "Act on the observed state: resume an interrupted lane, continue an open pull request, or start the lifecycle when nothing exists. Record every durable fact the rules require.",
    "",
    "## Delivery lifecycle (eleven phases)",
    "Run the eleven phases in order — clarify scope, specification, test planning, delivery planning, DoR, delivery, system spec update, review fix, quality gates, DoD, pull request — and never skip a gate.",
    "`sync <ref>` runs first, and whenever its answer carries `consumed: true` (the lane's `dispatch.lane-sync` family records a consumed iteration: this invocation completed a merge, or an earlier one did) and no pull request exists yet, the delivered commit-range gate re-runs over the current range, the synced head is pushed with `push <ref>`, and CI is read once through `verify gates <ref> --head <sha>` within `lane.ci-wait`, in that order and before the pull request, on the invocation that completed a merge and on every re-entry, while an answer carrying `consumed: false` (no consumed iteration) with outcome `up-to-date` runs none of the three — the rule is keyed on `consumed`, present on every answer, and never on the `iteration` member, present only when this invocation completed a merge — and every refusal (a spent lane that would need a merge, a conflicted sync, an unmet merge precondition, a failed or unverifiable gate, a refused push, or a red, pending, or unknown CI) stops the tail with the refusal named, creates no pull request, and is never reported as a mergeable pull request, and the final message names the pull request URL, the push outcome, the sync outcome (including `up-to-date`), and the CI decision label, and, when the CI bound (`lane.ci-wait`) was reached, that bound and the remedy: raise `lane.ci-wait` and re-run the tail, with the lane not re-synced.",
    "At the pull request phase, after the pull request is created or updated and its URL is recorded as a pm-notes note, the tool records the phase completion when its guard passes and `push <ref>` pushes that last commit and reports the outcome: the final message names the pull request URL and the push outcome, names the cause on a refusal and never claims the branch is on the remote, and the lane never retries, forces, authors a commit to make the push succeed, or reopens a state.",
    "",
    "## Merge authority",
    `Merge authority stays with the human owner. Target ${base} and leave the pull request open for review unless the owner decides otherwise.`,
  ].join("\n");
};

/** The prompt's declared capability check: does it carry every section marker? */
export const lifecyclePromptSectionsPresent = (prompt: string): boolean =>
  DISPATCH_LIFECYCLE_SECTIONS.every((section) =>
    prompt.includes(`## ${DISPATCH_LIFECYCLE_SECTION_TITLES[section]}`),
  );

/**
 * The contract-only prep prompt (GH-497 F-1, DEC-06).
 *
 * A prep wave contracts a change and stops at contract READY. The prompt names
 * the contract states, the declared-path rule and the stop condition, and it
 * forbids delivery; nothing here changes the delivery lifecycle, which the
 * prep lane never enters.
 */
export const DISPATCH_PREP_SECTIONS = [
  "contract-only-scope",
  "declared-paths",
  "stop-at-contract-ready",
] as const;

export type DispatchPrepSection = (typeof DISPATCH_PREP_SECTIONS)[number];

/** One prep section's stable marker. */
export const DISPATCH_PREP_SECTION_TITLES = {
  "contract-only-scope": "Contract-only scope",
  "declared-paths": "Declared paths",
  "stop-at-contract-ready": "Stop at contract READY",
} as const satisfies Readonly<Record<DispatchPrepSection, string>>;

/** The prep prompt's declared capability check: does it carry every section marker? */
export const prepPromptSectionsPresent = (prompt: string): boolean =>
  DISPATCH_PREP_SECTIONS.every((section) =>
    prompt.includes(`## ${DISPATCH_PREP_SECTION_TITLES[section]}`),
  );

/** Build the contract-only prep prompt for one ref. */
export const buildPrepWavePrompt = (input: DispatchLifecyclePromptInput): string =>
  [
    `Prepare change ${input.ref} to contract READY. Do not deliver it.`,
    "",
    "## Contract-only scope",
    `Run only the specification states for ${input.ref}: clarify the scope, write the change contract through the contract family (goal, criteria, facts, decisions, proofs and the work section), plan the proof tests and the delivery work, and pass \`lint change\` and \`preflight\`. Write the contract's delivery metadata (changeType, deliveryRequest and squash) and open a tracker question when a requirement is genuinely missing; never invent one.`,
    "## Declared paths",
    "Declare every path the change expects to write in the contract's work section. The delivery order reads those declarations, and a path changed outside the declaration is a contract revision through the contract family, never a silent widening.",
    "## Stop at contract READY",
    `Stop when \`jaiship workflow status ${input.ref}\` reports that the contract and preflight states are complete and no ticket question of yours is open. Do not run a delivery phase, do not commit source, do not push and do not open a pull request; the delivery lane starts from this contract.`,
    "",
    `Base ${input.baseBranch}.`,
  ].join("\n");
