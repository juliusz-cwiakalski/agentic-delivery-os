/**
 * Static self-description for the executable (GH-242 F-1, DEC-10).
 *
 * Help is a pure data lookup: rendering reads no configuration, state, git, or
 * network. Usage, options, examples, exit codes, and a see-also pointer are the
 * five declared sections; every prompt-required command and subcommand has one
 * entry. The binary name always arrives through the branding seam.
 */
import type { BrandIdentity } from "@delivery-os/core/contracts";
import { PROMPT_REQUIRED_COMMANDS } from "./help/prompt-required-commands.js";

/** One help page: a command path plus its five declared sections. */
export type HelpEntry = {
  /** Command path; the empty path is root help. */
  readonly path: readonly string[];
  /** One-line summary rendered next to the usage heading. */
  readonly summary: string;
  /** Usage lines; `<binary>` is substituted with the resolved binary name. */
  readonly usage: readonly string[];
  /** Flag/option list, in declaration order. */
  readonly options: readonly (readonly [string, string])[];
  /** Example invocations; `<binary>` is substituted. */
  readonly examples: readonly string[];
  /** Reference pages this page points at. */
  readonly seeAlso: readonly string[];
};

const REFERENCE_ROOT = "doc/planning/oss-tooling/milestones/m1";
const MAN_PAGE = `${REFERENCE_ROOT}/man-page.md`;
const ENTRYPOINT_PAGE = `${REFERENCE_ROOT}/commands/entrypoint.md`;

/**
 * The per-command reference-page root (GH-288 DEC-13). A command family
 * documents itself in its own milestone's page root, so an M2 page serves an M2
 * command while every M1 snapshot page stays byte-unchanged.
 */
const M2_REFERENCE_ROOT = "doc/planning/oss-tooling/milestones/m2";

const page = (name: string): string => `${REFERENCE_ROOT}/commands/${name}.md`;

const pageIn = (root: string, name: string): string => `${root}/commands/${name}.md`;

const GLOBAL_OPTIONS: readonly (readonly [string, string])[] = [
  ["--json", "Emit the machine envelope instead of the human report"],
  ["--verbose", "Add diagnostic detail to human output"],
  ["--pretty", "Indent machine output"],
  ["--no-service", "Force the offline state file path instead of the resident state service"],
];

const STANDARD_EXIT_CODES: readonly (readonly [number, string])[] = [
  [0, "The operation completed and returned its declared verdict"],
  [1, "The request was refused, invalid, or returned a negative verdict"],
  [2, "A platform, state, or provider failure prevented the operation"],
];

/** Root help: families, global flags, and the see-also pointer. */
export const ROOT_HELP: HelpEntry = {
  path: [],
  summary: "Spec-driven delivery tooling",
  usage: ["<binary> <command> [options]"],
  options: [
    ["--help", "Show root help"],
    ["--version", "Show version and build identity"],
    ...GLOBAL_OPTIONS,
  ],
  examples: ["<binary> --help", "<binary> --version", "<binary> status --json"],
  seeAlso: [MAN_PAGE, ENTRYPOINT_PAGE],
};

const entry = (
  path: readonly string[],
  summary: string,
  usage: readonly string[],
  options: readonly (readonly [string, string])[],
  examples: readonly string[],
  pageName: string,
): HelpEntry => ({
  path,
  summary,
  usage,
  options: [...options, ...GLOBAL_OPTIONS],
  examples,
  seeAlso: [page(pageName)],
});

/** An M2-rooted family page for one named reference page. */
const m2PageEntry =
  (pageName: string) =>
  (
    path: readonly string[],
    summary: string,
    usage: readonly string[],
    options: readonly (readonly [string, string])[],
    examples: readonly string[],
  ): HelpEntry => ({
    path,
    summary,
    usage,
    options: [...options, ...GLOBAL_OPTIONS],
    examples,
    seeAlso: [pageIn(M2_REFERENCE_ROOT, pageName)],
  });

/** The M4-rooted family pages (GH-346): the install lifecycle's own milestone. */
const M4_REFERENCE_ROOT = "doc/planning/oss-tooling/milestones/m4";
const M6_REFERENCE_ROOT = "doc/planning/oss-tooling/milestones/m6";

/** An M4-rooted family page for one named reference page. */
const m6PageEntry =
  (pageName: string) =>
  (
    path: readonly string[],
    summary: string,
    usage: readonly string[],
    options: readonly (readonly [string, string])[],
    examples: readonly string[],
  ): HelpEntry => ({
    path,
    summary,
    usage,
    options: [...options, ...GLOBAL_OPTIONS],
    examples,
    seeAlso: [pageIn(M6_REFERENCE_ROOT, pageName)],
  });

const m4PageEntry =
  (pageName: string) =>
  (
    path: readonly string[],
    summary: string,
    usage: readonly string[],
    options: readonly (readonly [string, string])[],
    examples: readonly string[],
  ): HelpEntry => ({
    path,
    summary,
    usage,
    options: [...options, ...GLOBAL_OPTIONS],
    examples,
    seeAlso: [pageIn(M4_REFERENCE_ROOT, pageName)],
  });

/** The M2-rooted family pages (GH-298): steer documents itself in its milestone. */
const m2Entry = (
  path: readonly string[],
  summary: string,
  usage: readonly string[],
  options: readonly (readonly [string, string])[],
  examples: readonly string[],
): HelpEntry => ({
  path,
  summary,
  usage,
  options: [...options, ...GLOBAL_OPTIONS],
  examples,
  seeAlso: [pageIn(M2_REFERENCE_ROOT, "steer")],
});

/** Every prompt-required command and subcommand help page. */
export const COMMAND_HELP: readonly HelpEntry[] = [
  entry(
    ["status"],
    "Collect the nine-section delivery digest",
    ["<binary> status [--repo <path>]", "<binary> status --project <productKey>"],
    [
      ["--repo", "Target repository path (repeatable)"],
      ["--project <productKey>", "Scope the read to one configured project group"],
    ],
    [
      "<binary> status",
      "<binary> status --json",
      "<binary> status --repo . --json",
      "<binary> status --project platform --json",
    ],
    "status",
  ),
  entry(
    ["brief"],
    "Render the owner-facing delivery brief",
    ["<binary> brief", "<binary> brief change <ref>"],
    [],
    ["<binary> brief", "<binary> brief --json", "<binary> brief change GH-436"],
    "brief",
  ),
  // GH-436: the brief's change arm is state plus typed open items (DEC-07).
  entry(
    ["brief", "change"],
    "Read the PM brief as state plus typed open items",
    ["<binary> brief change <ref>"],
    [],
    ["<binary> brief change GH-436", "<binary> brief change GH-436 --json"],
    "brief",
  ),
  entry(
    ["queue"],
    "Read and mutate the scheduling queue",
    [
      "<binary> queue <list|plan|add|prioritize|dep|claim|release|remove|reconcile> [options]",
      "<binary> queue dep [add|remove] <ref> <on-ref>",
      "<binary> queue list --project <productKey>",
      "<binary> queue reconcile --leases",
    ],
    [
      ["--next <n>", "Limit the planned next actions"],
      ["--priority <n>", "Set or filter entry priority"],
      ["--dep <ref>", "Declare a dependency edge"],
      ["--holder <id>", "Claim or release holder identity"],
      ["--park <cause>", "Park a released entry with a condition"],
      ["--until <iso>", "Provider-window expiry for a park"],
      ["--reason <reason>", "Removal reason: landed | abandoned | superseded | reconciled"],
      ["--ref <ref>", "Reconcile a single entry"],
      [
        "--leases",
        "Reconcile orphan leases: release a no-entry lease that is stale or whose lane is gone",
      ],
      ["--project <productKey>", "Scope `queue list` to one configured project group"],
      ["--watch", "Watch the queue (requires the resident daemon)"],
    ],
    [
      "<binary> queue list",
      "<binary> queue plan --next 3",
      "<binary> queue add GH-242",
      "<binary> queue remove GH-242 --reason abandoned",
      "<binary> queue dep add GH-243 GH-242",
      "<binary> queue dep remove GH-243 GH-242",
      "<binary> queue reconcile",
      "<binary> queue reconcile --ref GH-242",
      "<binary> queue reconcile --leases",
    ],
    "queue",
  ),
  entry(
    ["queue", "list"],
    "List observed queue entries",
    ["<binary> queue list", "<binary> queue list --project <productKey>"],
    [["--project <productKey>", "Scope the read to one configured project group"]],
    [
      "<binary> queue list",
      "<binary> queue list --json",
      "<binary> queue list --project platform --json",
    ],
    "queue",
  ),
  entry(
    ["queue", "plan"],
    "Plan the next scheduling actions",
    ["<binary> queue plan [--next <n>]", "<binary> queue plan --overlap [<ref...>]"],
    [
      ["--next <n>", "Number of next actions to return"],
      ["--overlap", "Read-only declared-path overlap matrix, delivery order and waves"],
    ],
    [
      "<binary> queue plan --next 3",
      "<binary> queue plan --overlap GH-497 GH-498",
      "<binary> queue plan --json",
    ],
    "queue",
  ),
  entry(
    ["queue", "add"],
    "Declare a queue entry",
    ["<binary> queue add <ref> [--priority <n>] [--dep <ref>]"],
    [
      ["--priority <n>", "Entry priority"],
      ["--dep <ref>", "Declare a dependency edge"],
    ],
    ["<binary> queue add GH-242", "<binary> queue add GH-242 --priority 10"],
    "queue",
  ),
  entry(
    ["queue", "prioritize"],
    "Change an entry priority",
    ["<binary> queue prioritize <ref> --priority <n>"],
    [["--priority <n>", "New entry priority"]],
    ["<binary> queue prioritize GH-242 --priority 5"],
    "queue",
  ),
  entry(
    ["queue", "dep"],
    "Declare or remove a dependency edge",
    [
      "<binary> queue dep <ref> <on-ref>",
      "<binary> queue dep add <ref> <on-ref>",
      "<binary> queue dep remove <ref> <on-ref>",
    ],
    [],
    [
      "<binary> queue dep GH-243 GH-242",
      "<binary> queue dep add GH-243 GH-242",
      "<binary> queue dep remove GH-243 GH-242",
    ],
    "queue",
  ),
  entry(
    ["queue", "claim"],
    "Claim the next eligible entry",
    ["<binary> queue claim [<ref>] --holder <id>"],
    [["--holder <id>", "Claim holder identity"]],
    ["<binary> queue claim --holder lane-1", "<binary> queue claim GH-242 --holder lane-1"],
    "queue",
  ),
  entry(
    ["queue", "release"],
    "Release a claim or park an entry",
    ["<binary> queue release <ref> [--park <cause>] [--until <iso>]"],
    [
      ["--park <cause>", "Park cause"],
      ["--until <iso>", "Provider-window expiry"],
    ],
    ["<binary> queue release GH-242", "<binary> queue release GH-242 --park merge-conflict"],
    "queue",
  ),
  entry(
    ["queue", "remove"],
    "Remove a queue entry with a recorded reason",
    ["<binary> queue remove <ref> --reason <landed|abandoned|superseded|reconciled>"],
    [["--reason <reason>", "Removal reason: landed | abandoned | superseded | reconciled"]],
    [
      "<binary> queue remove GH-242 --reason abandoned",
      "<binary> queue remove GH-242 --reason landed",
    ],
    "queue",
  ),
  entry(
    ["queue", "reconcile"],
    "Remove entries whose tracked work item is done or canceled",
    ["<binary> queue reconcile [--ref <ref>]"],
    [["--ref <ref>", "Examine exactly one entry"]],
    ["<binary> queue reconcile", "<binary> queue reconcile --ref GH-242"],
    "queue",
  ),
  entry(
    ["lanes"],
    "Read lane occupancy and economics",
    ["<binary> lanes <list|show <ref>>"],
    [],
    ["<binary> lanes list", "<binary> lanes show GH-242"],
    "lanes",
  ),
  entry(
    ["lanes", "list"],
    "List lanes",
    ["<binary> lanes list"],
    [],
    ["<binary> lanes list", "<binary> lanes list --json"],
    "lanes",
  ),
  entry(
    ["lanes", "show"],
    "Show one lane",
    ["<binary> lanes show <ref>"],
    [],
    ["<binary> lanes show GH-242"],
    "lanes",
  ),
  entry(
    ["blockers"],
    "Record, close, list and answer typed questions and owner gates: the lane arm with --lane, or the change arm on a resolved change ref",
    [
      "<binary> blockers <publish|answer|list> --lane <id> [options]",
      "<binary> blockers <add|clear|list|publish|answer|sync> <ref> [options]",
    ],
    [
      ["--lane <id>", "Lane arm: publishing lane identity"],
      ["--options <list>", "Lane arm: declared answer options"],
      ["--audience <name>", "Lane arm: target audience"],
      ["--choice <n>", "Lane arm: selected answer option"],
      ["--text <text>", "Lane arm answer, or the change-arm signature text"],
      ["--open", "List only open questions (either arm)"],
      ["--owner <owner>", "Change arm: the item's owner"],
      ["--due <PH-id>", "Change arm: the phase the item is due by"],
      ["--default <text>", "Change arm: a question's default answer"],
      ["--expires <iso>", "Change arm: a question's expiry"],
      ["--no-default", "Change arm: publish an owner gate (no default, no expiry)"],
      ["--flag <name>", "Change arm: the owner-only flag the signature removes"],
    ],
    [
      "<binary> blockers list --open",
      "<binary> blockers list GH-434",
      '<binary> blockers add GH-434 "Write the item" --owner pm --due PH-03',
      '<binary> blockers publish owner-gate GH-434 "Sign the gate" --owner owner --no-default',
      "<binary> blockers sync GH-434",
      '<binary> blockers publish decision --lane lane-1 "Which gate applies?"',
      "<binary> blockers answer question-1 --choice 2",
    ],
    "blockers",
  ),
  entry(
    ["blockers", "publish"],
    "Publish a typed question",
    ['<binary> blockers publish <type> --lane <id> "<question>" [--options ...] [--audience ...]'],
    [
      ["--lane <id>", "Publishing lane identity"],
      ["--options <list>", "Declared answer options"],
      ["--audience <name>", "Target audience"],
    ],
    ['<binary> blockers publish decision --lane lane-1 "Which gate applies?"'],
    "blockers",
  ),
  entry(
    ["blockers", "list"],
    "List typed questions and answers",
    ["<binary> blockers list [--open]"],
    [["--open", "List only open questions"]],
    ["<binary> blockers list", "<binary> blockers list --open --json"],
    "blockers",
  ),
  entry(
    ["blockers", "answer"],
    "Answer a typed question",
    ["<binary> blockers answer <id> [--choice <n>] [--text <text>]"],
    [
      ["--choice <n>", "Selected answer option"],
      ["--text <text>", "Free-text answer"],
    ],
    ["<binary> blockers answer question-1 --choice 2"],
    "blockers",
  ),
  entry(
    ["blockers", "sync"],
    "Materialize the applicable unmet owner add-ons as typed owner gates",
    ["<binary> blockers sync <ref>"],
    [],
    ["<binary> blockers sync GH-434"],
    "blockers",
  ),
  entry(
    ["commit"],
    "Create one commit through the commit primitive",
    ["<binary> commit [<ref>] [--phase <phase>] [--from-phase <id>] [--dry-run]"],
    [
      [
        "--phase <phase>",
        "Scope the staging set to a lifecycle phase's plan phases (records no lifecycle completion)",
      ],
      [
        "--from-phase <id>",
        "Derive the subject and body from the stored phase title, criteria and handover",
      ],
      ["--dry-run", "Compute the staging set and message without committing"],
    ],
    ["<binary> commit", "<binary> commit GH-436 --from-phase PH-04", "<binary> commit --dry-run"],
    "commit",
  ),
  entry(
    ["lint"],
    "Check pm-notes and plan conformance",
    [
      "<binary> lint <ref> [--registry]",
      "<binary> lint change <ref>",
      "<binary> lint <ref> --open-items",
      "<binary> lint plan <ref>",
    ],
    [
      ["--registry", "Check the phase-state registry projection"],
      [
        "--open-items",
        "Check the tool-written open-items store for schema and canonical conformance; it never repairs",
      ],
      ["--pm-notes", "Select the pm-notes target (the default when no target flag is given)"],
    ],
    ["<binary> lint GH-242", "<binary> lint plan GH-242"],
    "lint",
  ),
  entry(
    ["plan"],
    "Validate and compare delivery plans",
    ["<binary> plan <validate|diff|overlap> [options]"],
    [["--against <base>", "Base ref for a plan diff"]],
    [
      "<binary> plan validate GH-242",
      "<binary> plan diff GH-242 --against origin/main-tools",
      "<binary> plan overlap GH-242 GH-243",
    ],
    "plan",
  ),
  entry(
    ["plan", "validate"],
    "Validate a delivery plan",
    ["<binary> plan validate <ref>"],
    [],
    ["<binary> plan validate GH-242", "<binary> plan validate GH-242 --json"],
    "plan",
  ),
  entry(
    ["plan", "diff"],
    "Diff a plan's declared scope against a base",
    ["<binary> plan diff <ref> [--against <base>]"],
    [["--against <base>", "Base ref for the scope diff"]],
    ["<binary> plan diff GH-242 --against origin/main-tools"],
    "plan",
  ),
  entry(
    ["plan", "overlap"],
    "Check scope overlap between two plans",
    ["<binary> plan overlap <refA> <refB>"],
    [],
    ["<binary> plan overlap GH-242 GH-243"],
    "plan",
  ),
  entry(
    ["verify"],
    "Verify artifact, gate, and deploy evidence",
    [
      "<binary> verify <change|gates|gate-run|deploy> <ref> [--head <sha>] [--tier fast|full] [--quality-gates]",
    ],
    [
      [
        "--head <sha>",
        "With `gates`, read the named pushed head's CI only; with `gate-run`, evaluate that head",
      ],
      ["--tier <fast|full>", "With `gate-run`, run or reuse the declared tier"],
      [
        "--quality-gates",
        "With `gates`, run the aggregate quality command once and record the lifecycle outcome",
      ],
    ],
    [
      "<binary> verify change GH-242",
      "<binary> verify gates GH-242 --quality-gates",
      "<binary> verify gates GH-242 --head 0123456789abcdef0123456789abcdef01234567",
      "<binary> verify gate-run GH-242 --tier fast",
      "<binary> verify deploy GH-242",
    ],
    "verify-change",
  ),
  entry(
    ["verify", "change"],
    "Verify the change artifact ledger",
    ["<binary> verify change <ref>"],
    [],
    ["<binary> verify change GH-242"],
    "verify-change",
  ),
  entry(
    ["verify", "gates"],
    "Verify CI gate evidence or record the lifecycle quality-gates outcome",
    ["<binary> verify gates <ref> [--head <sha>] [--quality-gates]"],
    [
      ["--head <sha>", "Read the named pushed head's CI only; no pull request, no lifecycle gate"],
      [
        "--quality-gates",
        "Run the aggregate quality command once and append the delivery.quality-gates.v1 lifecycle outcome",
      ],
    ],
    [
      "<binary> verify gates GH-242",
      "<binary> verify gates GH-242 --quality-gates",
      "<binary> verify gates GH-242 --head 0123456789abcdef0123456789abcdef01234567",
    ],
    "verify-gates",
  ),
  entry(
    ["verify", "gate-run"],
    "Evaluate, reuse or run the declared gate tier",
    ["<binary> verify gate-run <ref> [--tier fast|full] [--head <sha>]"],
    [
      ["--tier <fast|full>", "The declared tier to evaluate; defaults to `full`"],
      ["--head <sha>", "Evaluate the named commit instead of the current HEAD"],
    ],
    ["<binary> verify gate-run GH-242", "<binary> verify gate-run GH-242 --tier fast"],
    "verify-change",
  ),
  entry(
    ["verify", "deploy"],
    "Verify deploy trace evidence",
    ["<binary> verify deploy <ref>"],
    [],
    ["<binary> verify deploy GH-242"],
    "verify-deploy",
  ),
  entry(
    ["merge"],
    "Merge a verified ready item",
    ["<binary> merge <ref> [--dry-run]"],
    [
      ["--dry-run", "Verify merge readiness without landing"],
      ["--waive <gate>", "Waive one gate identity"],
      ["--waived-by <principal>", "Waiver authority"],
      ["--waive-reason <text>", "Waiver rationale"],
    ],
    ["<binary> merge GH-242 --dry-run", "<binary> merge GH-242"],
    "merge",
  ),
  entry(
    ["closeout"],
    "Plan or apply the post-merge sweep",
    ["<binary> closeout <ref> [--apply]"],
    [["--apply", "Apply the closeout writes"]],
    ["<binary> closeout GH-242", "<binary> closeout GH-242 --apply"],
    "closeout",
  ),
  entry(
    ["dispatch"],
    "Run one typed dispatch, read dual-run evidence, or move authority",
    [
      "<binary> dispatch <ref> [--harness <name>] [--resume-prompt <text>]",
      "<binary> dispatch wave <ref...>",
      "<binary> dispatch attempts [--ref <ref>] [--limit <n>]",
      "<binary> dispatch dual-run summary --repo <repo>",
      "<binary> dispatch dual-run resolve <divergence-id> --note <text>",
      "<binary> dispatch handover <repo> [--revert]",
      "<binary> dispatch status <ref> [--json]",
      "<binary> dispatch log <ref> [--tail <n>] [--json]",
      "<binary> dispatch is-delivering [<ref>] [--json]",
      "<binary> dispatch last-message <ref> [--json]",
      "<binary> dispatch stop <ref> --cause peak-window --until <iso>",
    ],
    [
      ["--harness <name>", "Harness adapter (opencode, claude-code); default from config"],
      ["--resume-prompt <text>", "Resume the existing lane with guidance"],
      ["--ref <ref>", "Work item reference to inspect; default is the active change"],
      ["--limit <n>", "Page size, 1..100 (default 20)"],
      ["--repo <repo>", "Repository identity for summary and handover"],
      ["--note <text>", "Bounded divergence-resolution note"],
      ["--revert", "Revert a recorded handover to dual-run"],
      ["--tail <n>", "Log tail size, 1..500 (default 50); refused, never clamped"],
      ["--cause <cause>", "Stop cause; peak-window is the one admitted cause"],
      ["--until <iso>", "The declared park end; required for peak-window"],
    ],
    [
      "<binary> dispatch GH-242",
      "<binary> dispatch wave GH-497 GH-498 GH-499",
      "<binary> dispatch GH-242 --harness claude-code",
      "<binary> dispatch attempts --ref GH-242 --limit 5",
      "<binary> dispatch dual-run summary --repo github.com/owner/repo",
      '<binary> dispatch dual-run resolve DIV-1 --note "tracker was stale"',
      "<binary> dispatch handover github.com/owner/repo --revert",
      "<binary> dispatch status GH-354 --json",
      "<binary> dispatch log GH-354 --tail 200",
      "<binary> dispatch is-delivering GH-354",
      "<binary> dispatch last-message GH-354 --json",
      "<binary> dispatch stop GH-354 --cause peak-window --until 2026-11-12T10:00:00Z",
    ],
    "dispatch",
  ),
  entry(
    ["dispatch", "stop"],
    "Stop a running lane with the same bounded-grace stop the window watch sends",
    ["<binary> dispatch stop <ref> --cause peak-window --until <iso>"],
    [
      ["--cause <cause>", "Stop cause; peak-window is the one admitted cause"],
      ["--until <iso>", "The declared park end; required for peak-window"],
    ],
    ["<binary> dispatch stop GH-354 --cause peak-window --until 2026-11-12T10:00:00Z"],
    "dispatch",
  ),
  {
    path: ["dispatch", "attempts"],
    summary:
      "Read one work item's recorded attempts, newest first; coverage and floor come from dispatch dual-run summary --repo <repo>",
    usage: ["<binary> dispatch attempts [--ref <ref>] [--limit <n>]"],
    options: [
      ["--ref <ref>", "Work item reference to inspect; default is the active change"],
      ["--limit <n>", "Page size, 1..100 (default 20)"],
      ...GLOBAL_OPTIONS,
    ],
    examples: [
      "<binary> dispatch attempts --ref GH-242 --limit 5",
      "<binary> dispatch attempts --json",
    ],
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "attempts")],
  },
  {
    path: ["dispatch", "status"],
    summary:
      "Answer the newest durable lane for a ref: delivering/stale/marker/probe, the owner facts, and the last outcome (exit 0 in every state)",
    usage: ["<binary> dispatch status <ref> [--json]"],
    options: [...GLOBAL_OPTIONS],
    examples: ["<binary> dispatch status GH-354", "<binary> dispatch status GH-354 --json"],
    seeAlso: [page("dispatch")],
  },
  {
    path: ["dispatch", "log"],
    summary:
      "Answer the bounded per-ref tail of the streaming harness's own stdout; no artifact is no-log (exit 0), an unreadable file is unreadable (exit 1)",
    usage: ["<binary> dispatch log <ref> [--tail <n>] [--json]"],
    options: [
      ["--tail <n>", "Newest lines to return, 1..500 (default 50); refused, never clamped"],
      ...GLOBAL_OPTIONS,
    ],
    examples: ["<binary> dispatch log GH-354", "<binary> dispatch log GH-354 --tail 200 --json"],
    seeAlso: [page("dispatch")],
  },
  {
    path: ["dispatch", "is-delivering"],
    summary:
      "Answer whether a ref (or the repository) has an active, non-stale lane: exit 0 in progress, exit 1 not; the JSON answer carries the boolean",
    usage: ["<binary> dispatch is-delivering [<ref>] [--json]"],
    options: [...GLOBAL_OPTIONS],
    examples: ["<binary> dispatch is-delivering GH-354", "<binary> dispatch is-delivering --json"],
    seeAlso: [page("dispatch")],
  },
  {
    path: ["dispatch", "last-message"],
    summary:
      "Answer the session's final assistant message for a ref, composed redact -> flatten -> bound -> mark; a closed reason at exit 1 when it cannot",
    usage: ["<binary> dispatch last-message <ref> [--json]"],
    options: [...GLOBAL_OPTIONS],
    examples: [
      "<binary> dispatch last-message GH-354",
      "<binary> dispatch last-message GH-354 --json",
    ],
    seeAlso: [page("dispatch")],
  },
  entry(
    ["dispatch", "dual-run", "summary"],
    "Report the dual-run evidence window and the four-condition verdict",
    ["<binary> dispatch dual-run summary --repo <repo>"],
    [["--repo <repo>", "Repository identity to summarize"]],
    ["<binary> dispatch dual-run summary --repo github.com/owner/repo --json"],
    "dispatch",
  ),
  entry(
    ["dispatch", "dual-run", "resolve"],
    "Resolve one open divergence with a bounded note",
    ["<binary> dispatch dual-run resolve <divergence-id> --note <text>"],
    [["--note <text>", "Bounded resolution note"]],
    ['<binary> dispatch dual-run resolve DIV-1 --note "tracker was stale"'],
    "dispatch",
  ),
  entry(
    ["dispatch", "handover"],
    "Flip one repository to engine-authoritative, or revert it",
    ["<binary> dispatch handover <repo> [--revert]"],
    [["--revert", "Restore dual-run authority"]],
    [
      "<binary> dispatch handover github.com/owner/repo",
      "<binary> dispatch handover github.com/owner/repo --revert",
    ],
    "dispatch",
  ),
  entry(
    ["spend"],
    "Report captured spend and amplification",
    [
      "<binary> spend [--ref <ref>] [--phase <phase>] [--breakdown <field>] [--amplification]",
      "<binary> spend change [--ref <ref>] [--phase <phase>] [--by role|phase|gate]",
    ],
    [
      ["--ref <ref>", "Work item ref"],
      ["--phase <phase>", "Lifecycle phase"],
      ["--breakdown <field>", "Lead with one breakdown: ticket, repository, lane, role, model"],
      ["--amplification", "Render the amplification view"],
      [
        "--by role|phase|gate",
        "The spend change breakdown over role, phase and gate; distinct from the family's --breakdown <field>",
      ],
    ],
    [
      "<binary> spend --ref GH-242",
      "<binary> spend --ref GH-242 --breakdown model --amplification --json",
      "<binary> spend change --ref GH-242 --by role",
    ],
    "spend",
  ),
  {
    ...entry(
      ["retro"],
      "Collect and report retro evidence; file, close, and list follow-through actions; audit conflict predictions",
      [
        "<binary> retro <collect|report|action <file|close|list>|conflicts <ref>> [--level <name>] [--base <base>]",
      ],
      [
        ["--level <name>", "Retro level (change, session, incident, window, project)"],
        ["--base <base>", "Git ref the audit reads each landed diff over (conflicts; required)"],
        ["--window <name>", "Improvement window (action file/list)"],
        ["--owner <name>", "Named owner: one agent role or one human (action file)"],
        ["--owner-kind <kind>", "agent-role | human (action file)"],
        ["--verb <verb>", "add | remove | change | test | deploy (action file)"],
        ["--outcome <text>", "Measurable outcome (action file)"],
        ["--tracker <ref>", "Real tracker entry (action file)"],
        ["--due <date>", "Due date (action file)"],
        ["--artifact <ref>", "Verification artifact (action file/close)"],
        ["--outcome-evidence <ref>", "Delayed-metric evidence (action file)"],
        ["--outcome-window <start>..<end>", "Verifier window (action file)"],
        ["--rollback <text>", "Rollback condition (action file)"],
        ["--action <id>", "Action reference (action close)"],
        ["--route <route>", "done | deprioritized | superseded (action close)"],
        ["--decision <ref>", "Explicit closure decision (action close)"],
        ["--reason <text>", "Deprioritize reason (action close)"],
        ["--successor <id>", "Superseding action reference (action close)"],
        ["--evidence <ref>", "In-window verifier evidence (action close)"],
        ["--plane <plane>", "artifact | outcome (action close)"],
      ],
      [
        "<binary> retro collect",
        "<binary> retro report --level milestone",
        "<binary> retro action list --window window-a",
        "<binary> retro conflicts <ref> --base <base> --json",
      ],
      "retro",
    ),
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "retro")],
  },
  {
    ...entry(
      ["retro", "action"],
      "File, close, and list follow-through actions in the retro action registry",
      ["<binary> retro action <file|close|list> [options]"],
      [["--help", "Show this help"]],
      [
        "<binary> retro action file --owner agent-role:reviewer --owner-kind agent-role --verb add",
        "<binary> retro action close --action action-1 --route done --decision decision-1",
        "<binary> retro action list",
      ],
      "retro",
    ),
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "retro")],
  },
  {
    ...entry(
      ["retro", "collect"],
      "Collect retro evidence",
      ["<binary> retro collect [--level <name>]"],
      [["--level <name>", "Retro level"]],
      ["<binary> retro collect --level change"],
      "retro",
    ),
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "retro")],
  },
  {
    ...entry(
      ["retro", "report"],
      "Render a retro report",
      ["<binary> retro report [--level <name>]"],
      [["--level <name>", "Retro level"]],
      ["<binary> retro report --level milestone"],
      "retro",
    ),
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "retro")],
  },
  {
    ...entry(
      ["ceremony"],
      "Run declared ceremonies: list, run, resume, catch-up",
      ["<binary> ceremony <list|run <name>|resume <runId>|catch-up> [options]"],
      [
        ["--note <path>", "Ceremony note document (required by note-consuming ceremonies)"],
        ["--window <start>..<end>", "Run window"],
        ["--apply", "Land declared sync effects; dry-run is the default"],
        ["--name <name>", "Limit catch-up to one ceremony"],
      ],
      [
        "<binary> ceremony list",
        "<binary> ceremony run morning-brief",
        "<binary> ceremony resume run-123",
        "<binary> ceremony catch-up --name morning-brief",
      ],
      "ceremony",
    ),
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "ceremony"), MAN_PAGE],
  },
  {
    ...entry(
      ["ceremony", "list"],
      "List every declared ceremony",
      ["<binary> ceremony list"],
      [],
      ["<binary> ceremony list", "<binary> ceremony list --json"],
      "ceremony",
    ),
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "ceremony")],
  },
  {
    ...entry(
      ["ceremony", "run"],
      "Run one declared ceremony",
      ["<binary> ceremony run <name> [--note <path>] [--window <start>..<end>] [--apply]"],
      [
        ["--note <path>", "Ceremony note document"],
        ["--window <start>..<end>", "Run window"],
        ["--apply", "Land declared sync effects"],
      ],
      ["<binary> ceremony run morning-brief", "<binary> ceremony run night-watch --json"],
      "ceremony",
    ),
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "ceremony")],
  },
  {
    ...entry(
      ["ceremony", "resume"],
      "Continue an interrupted ceremony run",
      ["<binary> ceremony resume <runId> [--apply]"],
      [["--apply", "Land declared sync effects"]],
      ["<binary> ceremony resume run-123"],
      "ceremony",
    ),
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "ceremony")],
  },
  {
    ...entry(
      ["ceremony", "catch-up"],
      "Replay at most one missed window per ceremony",
      ["<binary> ceremony catch-up [--name <name>]"],
      [["--name <name>", "Limit catch-up to one ceremony"]],
      ["<binary> ceremony catch-up", "<binary> ceremony catch-up --name morning-brief"],
      "ceremony",
    ),
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "ceremony")],
  },
  {
    ...entry(
      ["daemon"],
      "Run and manage the resident daemon: start, stop, status, install, uninstall",
      [
        "<binary> daemon <start [--foreground]|stop [--mode drain|immediate]|status [--live]|install|uninstall>",
      ],
      [
        ["--foreground", "Own the resident loop in this process until a signal (start only)"],
        ["--live", "Fail closed when the composed socket is unreachable (status only)"],
        ["--mode <mode>", "Stop mode: drain or immediate (stop only)"],
      ],
      [
        "<binary> daemon start --foreground",
        "<binary> daemon status",
        "<binary> daemon stop --mode drain",
        "<binary> daemon install",
      ],
      "daemon",
    ),
    seeAlso: [page("daemon"), MAN_PAGE],
  },
  entry(
    ["daemon", "start"],
    "Start the resident daemon, detached or in the foreground",
    ["<binary> daemon start [--foreground]"],
    [["--foreground", "Run the resident loop in this process"]],
    ["<binary> daemon start", "<binary> daemon start --foreground"],
    "daemon",
  ),
  entry(
    ["daemon", "stop"],
    "Stop the resident daemon, draining or immediately",
    ["<binary> daemon stop [--mode drain|immediate]"],
    [["--mode <mode>", "Stop mode: drain or immediate"]],
    ["<binary> daemon stop", "<binary> daemon stop --mode immediate"],
    "daemon",
  ),
  entry(
    ["daemon", "status"],
    "Report the durable daemon projection and socket reachability",
    ["<binary> daemon status [--live]"],
    [["--live", "Fail closed when the composed socket is unreachable"]],
    ["<binary> daemon status", "<binary> daemon status --live --json"],
    "daemon",
  ),
  entry(
    ["daemon", "install"],
    "Install the per-user supervisor unit for the daemon",
    ["<binary> daemon install"],
    [],
    ["<binary> daemon install", "<binary> daemon install --json"],
    "daemon",
  ),
  entry(
    ["daemon", "uninstall"],
    "Remove this installation's supervisor unit and marker",
    ["<binary> daemon uninstall"],
    [],
    ["<binary> daemon uninstall", "<binary> daemon uninstall --json"],
    "daemon",
  ),
  entry(
    ["coordinator"],
    "Supervise the coordinator session: start, stop, status, tick",
    ["<binary> coordinator <start --foreground [--fresh-budget]|stop|status [--live]|tick>"],
    [
      ["--foreground", "Run the foreground supervision loop (start only)"],
      ["--fresh-budget", "Open a new restart budget epoch (start only)"],
      ["--live", "Report bounded live process facts (status only)"],
    ],
    [
      "<binary> coordinator status",
      "<binary> coordinator start --foreground",
      "<binary> coordinator tick --json",
    ],
    "coordinator",
  ),
  {
    path: ["projects"],
    summary: "Project groups: the declared repositories and their aggregate health",
    usage: ["<binary> projects <list> [options]"],
    options: [
      ["--flat", "Return the delivered flat projects.v1 payload (permanent alias)"],
      ["--product <productKey>", "Scope the read to one declared product"],
      ["--project <productKey>", "Legacy alias for --product on this command"],
      ...GLOBAL_OPTIONS,
    ],
    examples: ["<binary> projects list", "<binary> projects list --json"],
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "projects")],
  },
  {
    path: ["projects", "list"],
    summary: "List the configured project groups, or the delivered flat payload alias",
    usage: ["<binary> projects list [--flat] [--project <productKey>] [options]"],
    options: [
      ["--flat", "Return the delivered flat projects.v1 payload (deprecation alias)"],
      ["--project <productKey>", "Scope the read to one configured project group"],
      ...GLOBAL_OPTIONS,
    ],
    examples: [
      "<binary> projects list",
      "<binary> projects list --json",
      "<binary> projects list --project platform",
      "<binary> projects list --flat --json",
    ],
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "projects")],
  },
  {
    path: ["repos"],
    summary: "The flat record set of delivery-managed checkouts on the host",
    usage: ["<binary> repos <list> [options]"],
    options: [...GLOBAL_OPTIONS],
    examples: ["<binary> repos list", "<binary> repos list --json"],
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "repos")],
  },
  {
    path: ["repos", "list"],
    summary: "List every managed checkout with its state and handover",
    usage: ["<binary> repos list [options]"],
    options: [...GLOBAL_OPTIONS],
    examples: ["<binary> repos list", "<binary> repos list --json"],
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "repos")],
  },
  {
    path: ["events"],
    summary: "Read the subscribe event taxonomy: list topics and describe one",
    usage: ["<binary> events <list|describe <topic>> [options]"],
    options: [...GLOBAL_OPTIONS],
    examples: [
      "<binary> events list",
      "<binary> events describe queue.graph",
      "<binary> events list --json",
    ],
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "events")],
  },
  {
    path: ["events", "list"],
    summary: "List the declared topics, their shapes, kinds, ordering, and overflow",
    usage: ["<binary> events list [options]"],
    options: [...GLOBAL_OPTIONS],
    examples: ["<binary> events list", "<binary> events list --json"],
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "events")],
  },
  {
    path: ["events", "describe"],
    summary: "Describe one topic's kinds, payload fields, lane, ordering, and frame",
    usage: ["<binary> events describe <topic> [options]"],
    options: [...GLOBAL_OPTIONS],
    examples: [
      "<binary> events describe queue.graph",
      "<binary> events describe queue.graph --json",
    ],
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "events")],
  },
  {
    path: ["board"],
    summary: "One screen of lanes, gates, owner asks, and parked work across managed repositories",
    usage: ["<binary> board [--all] [--project <key>] [--json]"],
    options: [
      ["--all", "Span every managed repository (bounded to 128, overflow counted)"],
      ["--project <key>", "Narrow to one clone identity"],
      ...GLOBAL_OPTIONS,
    ],
    examples: [
      "<binary> board",
      "<binary> board --all",
      "<binary> board --project delivery-a-1a2b3c4d --json",
    ],
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "board")],
  },
  {
    path: ["steer"],
    summary: "File steering notes and read them at the phase boundary",
    usage: [
      "<binary> steer <send|list|read|complete> [options]",
      '<binary> steer send "<text>" [--kind request|escalate] [--priority low|normal|high|urgent] [--ttl <duration>] [--ref <artifact>]',
      "<binary> steer list",
      "<binary> steer read",
      "<binary> steer complete <id> --ref <artifact>",
    ],
    options: [
      ["--kind request|escalate", "Filing kind (drawn default: request)"],
      ["--priority low|normal|high|urgent", "Filing priority (drawn default: normal)"],
      [
        "--ttl <duration>",
        "Time to live as <positive-integer><unit>, unit s|m|h|d, max 30d (drawn default: 24h)",
      ],
      ["--ref <artifact>", "Artifact reference (at most 160 characters); required on complete"],
      ...GLOBAL_OPTIONS,
    ],
    examples: [
      '<binary> steer send "prefer smaller diffs; split the refactor"',
      '<binary> steer send "escalate the review" --kind escalate --priority urgent --ttl 14d',
      "<binary> steer list --json",
      "<binary> steer read",
      "<binary> steer complete msg-1 --ref doc/changes/proof.yaml",
    ],
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "steer")],
  },

  {
    path: ["metrics"],
    summary:
      "Report the delivery's metrics, per-dispatch spend, burn-rate alarms, and comparison view",
    usage: [
      "<binary> metrics [--ref <ref>] [--from <iso>] [--through <iso>] [--json]",
      "<binary> metrics --from 2026-10-18T00:00:00Z --through 2026-11-17T00:00:00Z",
    ],
    options: [
      ["--ref <ref>", "Evaluate this work-item ref (drawn from the active change context)"],
      [
        "--from <iso>",
        "Inclusive evidence-window start (jointly required with --through; drawn: trailing 30 days)",
      ],
      ["--through <iso>", "Inclusive evidence-window end (drawn: the read instant)"],
      ...GLOBAL_OPTIONS,
    ],
    examples: [
      "<binary> metrics",
      "<binary> metrics --ref GH-299 --json",
      "<binary> metrics --from 2026-10-18T00:00:00Z --through 2026-11-17T00:00:00Z",
    ],
    seeAlso: [pageIn(M2_REFERENCE_ROOT, "metrics")],
  },

  m2Entry(
    ["steer", "send"],
    "File one steering note with drawn defaults",
    [
      '<binary> steer send "<text>" [--kind request|escalate] [--priority low|normal|high|urgent] [--ttl <duration>] [--ref <artifact>]',
    ],
    [
      ["--kind request|escalate", "Filing kind (default request)"],
      ["--priority low|normal|high|urgent", "Filing priority (default normal)"],
      ["--ttl <duration>", "Duration <positive-integer><unit>, unit s|m|h|d, max 30d, default 24h"],
      ["--ref <artifact>", "Artifact reference, at most 160 characters"],
    ],
    [
      '<binary> steer send "prefer smaller diffs"',
      '<binary> steer send "escalate" --kind escalate --priority urgent --ttl 14d',
    ],
  ),
  m2Entry(
    ["steer", "list"],
    "Render the queued, landed, and expired steering notes side by side",
    ["<binary> steer list"],
    [],
    ["<binary> steer list", "<binary> steer list --json"],
  ),
  m2Entry(
    ["steer", "read"],
    "Read the boundary read point: land due notes and batch the owner asks",
    ["<binary> steer read"],
    [],
    ["<binary> steer read", "<binary> steer read --json"],
  ),
  m2Entry(
    ["steer", "complete"],
    "Complete a landed note against the artifact that proves the course change",
    ["<binary> steer complete <id> --ref <artifact>"],
    [["--ref <artifact>", "The proving artifact reference (required, at most 160 characters)"]],
    ["<binary> steer complete msg-1 --ref doc/changes/proof.yaml"],
  ),

  m2PageEntry("supervise")(
    ["supervise"],
    "Run the supervisor battery: classify every lane and supervision claim from artifact evidence",
    ["<binary> supervise [--json]"],
    [],
    ["<binary> supervise", "<binary> supervise --json"],
  ),
  {
    path: ["products"],
    summary: "Products: the declared repositories and their aggregate health",
    usage: ["<binary> products <list> [options]"],
    options: [
      ["--product <productKey>", "Scope the read to one declared product"],
      ...GLOBAL_OPTIONS,
    ],
    examples: ["<binary> products list", "<binary> products list --json"],
    seeAlso: [pageIn(M4_REFERENCE_ROOT, "products")],
  },
  {
    path: ["products", "list"],
    summary: "List the declared products and their member repositories",
    usage: ["<binary> products list [--product <productKey>] [options]"],
    options: [
      ["--product <productKey>", "Scope the read to one declared product"],
      ...GLOBAL_OPTIONS,
    ],
    examples: [
      "<binary> products list",
      "<binary> products list --json",
      "<binary> products list --product platform",
    ],
    seeAlso: [pageIn(M4_REFERENCE_ROOT, "products")],
  },
  {
    path: ["clones"],
    summary: "The flat record set of delivery-managed checkouts on the host",
    usage: ["<binary> clones <list> [options]"],
    options: [...GLOBAL_OPTIONS],
    examples: ["<binary> clones list", "<binary> clones list --json"],
    seeAlso: [pageIn(M4_REFERENCE_ROOT, "clones")],
  },
  {
    path: ["clones", "list"],
    summary: "List every managed checkout with its state and handover",
    usage: ["<binary> clones list [options]"],
    options: [...GLOBAL_OPTIONS],
    examples: ["<binary> clones list", "<binary> clones list --json"],
    seeAlso: [pageIn(M4_REFERENCE_ROOT, "clones")],
  },

  m4PageEntry("install")(
    ["install"],
    "Install, upgrade, inspect, roll back, and remove the installed product; the run also installs the OpenCode agent and command definitions from the same verified revision into the harness's global agents and commands directory (OPENCODE_GLOBAL_DIR, otherwise <home>/.config/opencode), copying by name and deleting nothing, so a file the product does not ship is never changed or removed; installation is owned by the primary identity, so the compatibility alias advertises the family and refuses it — the alias is a declared compatibility shim removed in release 0.2.0, so run the lifecycle through the installed product binary as the reference page and the local install guide document",
    [
      "<binary> install [--add-to-path] [--shell-profile <path>] [--dry-run] [--stop-daemon]",
      "<binary> install status [--json]",
      "<binary> install rollback [--dry-run] [--stop-daemon]",
      "<binary> install uninstall [--dry-run] [--stop-daemon]",
      "<binary> install purge [--dry-run] [--stop-daemon] [--yes]",
    ],
    [
      ["--add-to-path", "Append one delimited PATH block to the operator's profile"],
      [
        "--shell-profile <path>",
        "The profile file to manage; overrides the declared shell mapping",
      ],
      ["--dry-run", "Print the complete plan and write nothing"],
      [
        "--stop-daemon",
        "Stop a live daemon through the delivered stop path before the swap or removal",
      ],
      ["--yes", "Confirm `install purge`"],
    ],
    [
      "<binary> install --dry-run",
      "<binary> install status --json",
      "<binary> install rollback",
      "<binary> install uninstall --dry-run",
      "<binary> install purge --yes",
    ],
  ),
  m4PageEntry("install")(
    ["install", "migrate"],
    "Move the three prior-namespace roots (host configuration, host state, invoking project configuration) to the current identity with a dry-run, a verified backup, per-entry precedence, idempotence, and recovery; the retired `install --migrate` form is refused and points at this verb",
    ["<binary> install migrate [--dry-run] [--backup-dir <abs>] [--stop-daemon]"],
    [
      ["--dry-run", "Print the complete plan and write nothing"],
      ["--backup-dir <abs>", "Place the verified backup at this absolute path"],
      ["--stop-daemon", "Stop a live daemon through the delivered stop path before the first move"],
    ],
    ["<binary> install migrate --dry-run", "<binary> install migrate"],
  ),
  m4PageEntry("install")(
    ["install", "status"],
    "Report the running identity, the installed record, the record condition, the slot, the target stability, the state-format verdict, the managed block, and the definitions condition (current, stale, modified, unknown, or absent) with its recorded and running revisions and the command that updates the definitions; the report is read-only",
    ["<binary> install status [--json]"],
    [],
    ["<binary> install status", "<binary> install status --json"],
  ),
  m4PageEntry("install")(
    ["install", "rollback"],
    "Swap the rollback slot and the destination with two renames in reverse order",
    ["<binary> install rollback [--dry-run] [--stop-daemon]"],
    [
      [
        "--dry-run",
        "Print the two identities, the two renames, and the record update, or the refusal",
      ],
      ["--stop-daemon", "Stop a live daemon through the delivered stop path before the swap"],
    ],
    ["<binary> install rollback", "<binary> install rollback --dry-run"],
  ),
  m4PageEntry("install")(
    ["install", "uninstall"],
    "Remove the artifact, the slot, the record, and the managed PATH block, always printing the purge residual set",
    ["<binary> install uninstall [--dry-run] [--stop-daemon]"],
    [
      ["--dry-run", "Print the removal list and the residual set in two separated blocks"],
      ["--stop-daemon", "Stop a live daemon through the delivered stop path before removal"],
    ],
    ["<binary> install uninstall", "<binary> install uninstall --dry-run"],
  ),
  m4PageEntry("install")(
    ["install", "purge"],
    "Remove the artifact surface and both roots behind an explicit confirmation",
    ["<binary> install purge [--dry-run] [--stop-daemon] [--yes]"],
    [
      ["--dry-run", "Print the removal list including every enumerated project root"],
      ["--stop-daemon", "Stop a live daemon through the delivered stop path before removal"],
      ["--yes", "Confirm the purge; without it the run refuses and removes nothing"],
    ],
    ["<binary> install purge", "<binary> install purge --yes", "<binary> install purge --dry-run"],
  ),
  m4PageEntry("loop")(
    ["loop"],
    "Run, stop, inspect, tail, and reset the CEO outer delivery loop — a composition profile over the delivered supervision engine under the loop-main identity",
    [
      "<binary> loop start --foreground [--fresh-budget]",
      "<binary> loop stop [--mode drain|immediate]",
      "<binary> loop status [--json]",
      "<binary> loop log [--lines <n>]",
      "<binary> loop reset",
    ],
    [
      ["--foreground", "Run the supervision cycle in the foreground (required by start)"],
      ["--fresh-budget", "Open the next restart-budget epoch on start"],
      [
        "--mode <drain|immediate>",
        "Stop mode: drain finishes the session; immediate terminates it",
      ],
      ["--lines <n>", "Read the last n log lines (1..100, default 50)"],
    ],
    [
      "<binary> loop start --foreground",
      "<binary> loop status --json",
      "<binary> loop log --lines 20",
      "<binary> loop stop --mode immediate",
      "<binary> loop reset",
    ],
  ),
  m4PageEntry("loop")(
    ["loop", "start"],
    "Claim the instance lease, establish or re-find the CEO session, and run the supervision cycle",
    ["<binary> loop start --foreground [--fresh-budget]"],
    [
      ["--foreground", "Required in v1; detached hosting is not declared"],
      ["--fresh-budget", "Open the next restart-budget epoch"],
    ],
    ["<binary> loop start --foreground", "<binary> loop start --foreground --fresh-budget"],
  ),
  m4PageEntry("loop")(
    ["loop", "stop"],
    "Append one durable loop-identity stop request; the loop honours it at its next boundary",
    ["<binary> loop stop [--mode drain|immediate]"],
    [["--mode <drain|immediate>", "drain (default) finishes the session; immediate terminates it"]],
    ["<binary> loop stop", "<binary> loop stop --mode immediate"],
  ),
  m4PageEntry("loop")(
    ["loop", "status"],
    "Project the delivery.loop.v1 observation read-only: the six shell keys, then the additive keys",
    ["<binary> loop status [--json]"],
    [],
    ["<binary> loop status", "<binary> loop status --json"],
  ),
  m4PageEntry("loop")(
    ["loop", "log"],
    "Return the bounded tail of the loop's operational log",
    ["<binary> loop log [--lines <n>]"],
    [["--lines <n>", "An integer 1..100 (default 50)"]],
    ["<binary> loop log", "<binary> loop log --lines 100"],
  ),
  m4PageEntry("loop")(
    ["loop", "reset"],
    "Append one durable stop clearance when a request is folded; otherwise a no-op success",
    ["<binary> loop reset"],
    [],
    ["<binary> loop reset"],
  ),
  entry(
    ["provider"],
    "Inspect and resolve AI provider policy: chains, quota, parks, profiles, watches, simulation, and legacy migration",
    [
      "<binary> provider resolve [--chain <name>] [--profile <name>]",
      "<binary> provider quota [--provider <name>]",
      "<binary> provider parks list [--all] [--provider <name>]",
      "<binary> provider profile resolve [--agent <name>] [--for-spawn]",
      "<binary> provider watch status [--provider <name>]",
      "<binary> provider explain [--profile <name>] [--provider <name>]",
      "<binary> provider simulate --fixture <path>",
      "<binary> provider migrate legacy [--profiles-dir <dir>] [--hook <path>] [--file <name>]... [--write]",
    ],
    [
      ["--chain <name>", "Resolve one declared chain instead of the default chain (`resolve`)"],
      [
        "--profile <name>",
        "Scope the resolution or explanation to one named profile's providers (`resolve`, `explain`)",
      ],
      [
        "--provider <name>",
        "Narrow `explain`, `quota`, `parks list`, or `watch status` to one provider",
      ],
      ["--all", "Include cleared and expired parks (`parks list`)"],
      ["--agent <name>", "Select the seat for one agent (`profile resolve`)"],
      ["--for-spawn", "Emit the spawn env record (`profile resolve`)"],
      ["--fixture <path>", "The bounded simulation fixture to replay (`simulate`)"],
      [
        "--profiles-dir <dir>",
        "Read legacy profiles from one declared directory (`migrate legacy`)",
      ],
      ["--hook <path>", "Read the pre-iteration hook from one declared path (`migrate legacy`)"],
      [
        "--file <name>",
        "Select one legacy profile file by bare basename; repeatable (migrate legacy)",
      ],
      [
        "--write",
        "Write the migration proposal to the project-committed document (`migrate legacy`)",
      ],
    ],
    [
      "<binary> provider resolve",
      "<binary> provider quota --provider coding-plan",
      "<binary> provider watch status --json",
    ],
    "provider",
  ),
  entry(
    ["provider", "resolve"],
    "Resolve one chain decision and persist its parks and announcements",
    ["<binary> provider resolve [--chain <name>] [--profile <name>]"],
    [
      ["--chain <name>", "Resolve one declared chain instead of the default chain"],
      ["--profile <name>", "Scope the resolution to one named profile's providers"],
    ],
    ["<binary> provider resolve", "<binary> provider resolve --profile mixed --json"],
    "provider",
  ),
  entry(
    ["provider", "quota"],
    "Evaluate quota conditions for one provider or the default chain without writing state",
    ["<binary> provider quota [--provider <name>]"],
    [["--provider <name>", "Evaluate one declared provider instead of the default chain"]],
    ["<binary> provider quota", "<binary> provider quota --provider coding-plan --json"],
    "provider",
  ),
  entry(
    ["provider", "parks", "list"],
    "Read the active park projection, optionally including cleared and expired parks",
    ["<binary> provider parks list [--all] [--provider <name>]"],
    [
      ["--all", "Include cleared and expired parks"],
      ["--provider <name>", "Narrow the projection to one provider"],
    ],
    ["<binary> provider parks list", "<binary> provider parks list --all --json"],
    "provider",
  ),
  entry(
    ["provider", "profile", "resolve"],
    "Resolve the profile selection decision for an agent, optionally as the spawn env record",
    ["<binary> provider profile resolve [--agent <name>] [--for-spawn]"],
    [
      ["--agent <name>", "Select the seat for one agent instead of the preference chain"],
      ["--for-spawn", "Emit the validated model environment record for the spawn wrapper"],
    ],
    [
      "<binary> provider profile resolve",
      "<binary> provider profile resolve --agent reviewer --for-spawn --json",
    ],
    "provider",
  ),
  entry(
    ["provider", "watch", "status"],
    "Read the declared watch conditions and their observation freshness",
    ["<binary> provider watch status [--provider <name>]"],
    [["--provider <name>", "Read one declared watch target instead of every target"]],
    ["<binary> provider watch status", "<binary> provider watch status --json"],
    "provider",
  ),
  entry(
    ["provider", "explain"],
    "Explain the latest observation, projected quota and resulting nomination for each profile with zero writes, fetch, or credential reads",
    ["<binary> provider explain [--profile <name>] [--provider <name>]"],
    [
      ["--profile <name>", "Explain one declared profile instead of every profile"],
      ["--provider <name>", "Explain one declared provider instead of every chain provider"],
    ],
    ["<binary> provider explain", "<binary> provider explain --profile delivery --json"],
    "provider",
  ),
  entry(
    ["provider", "simulate"],
    "Replay a resolution from one bounded fixture with zero state, credential, network, or spend effect",
    ["<binary> provider simulate --fixture <path>"],
    [["--fixture <path>", "The bounded simulation fixture to replay"]],
    [
      "<binary> provider simulate --fixture tmp/simulate.json",
      "<binary> provider simulate --fixture tmp/simulate.json --json",
    ],
    "provider",
  ),
  entry(
    ["provider", "migrate", "legacy"],
    "Read legacy provider profiles and the pre-iteration hook as compatibility input and emit a proposal",
    [
      "<binary> provider migrate legacy [--profiles-dir <dir>] [--hook <path>] [--file <name>]... [--write]",
    ],
    [
      ["--profiles-dir <dir>", "Read legacy profiles from one declared directory"],
      ["--hook <path>", "Read the pre-iteration hook from one declared path"],
      [
        "--file <name>",
        "Select one legacy profile file by bare basename; repeatable (migrate legacy)",
      ],
      ["--write", "Write the proposal to the project-committed configuration document"],
    ],
    [
      "<binary> provider migrate legacy",
      "<binary> provider migrate legacy --profiles-dir ./legacy/profiles --json",
    ],
    "provider",
  ),
  // GH-416: the lane-push command is the twenty-ninth and last family.
  m4PageEntry("push")(
    ["push"],
    "Push the change branch's head fast-forward once, record the lane's own act, and answer the verdict",
    ["<binary> push <ref>"],
    [],
    ["<binary> push GH-242"],
  ),
  // GH-434: the typed working-state family documents itself in the M6 root.
  m6PageEntry("state")(
    ["state"],
    "Run the resident state service, repair a tool-written open-items file, convert an earlier change, apply an operations batch, and verify the invoking state store",
    [
      "<binary> state service start --foreground",
      "<binary> state service stop",
      "<binary> state service status",
      "<binary> state service stats",
      "<binary> state service migrate [--dry-run]",
      "<binary> state service ensure [--dry-run]",
      "<binary> state repair <ref> --file <path>",
      "<binary> state migrate <ref> [--dry-run]",
      "<binary> state apply <ref> --from-file <ops.yaml>",
      "<binary> state verify",
      "<binary> state salvage [--dry-run]",
      "<binary> state fence status",
      "<binary> state fence recover",
      "<binary> state outbox status (per-shard lag and counts fold)",
      "<binary> state outbox list (read-only listing of the folded effects)",
      "<binary> state outbox show <effect-id> (read-only inspection of one effect)",
      "<binary> state outbox replay <effect-id> (re-queue a dead-lettered effect under the shard fence)",
    ],
    [
      ["--foreground", "Run the resident state service in the invoking process"],
      ["--file <path>", "The open-items file the lint --open-items target rejects"],
      [
        "--dry-run",
        "Print the mapping and write nothing (state migrate), report without writing a snapshot (state service migrate or ensure), or report the salvage classification without writing (state salvage)",
      ],
      ["--from-file <ops.yaml>", "The ordered operations list (apply only)"],
    ],
    [
      "<binary> state service start --foreground",
      "<binary> state service stats",
      "<binary> state repair GH-434 --file doc/changes/2026-12/2026-12-01--GH-434--typed-working-state-and-cost/chg-GH-434-open-items.yaml",
      "<binary> state verify --json",
      "<binary> state salvage --dry-run",
      "<binary> state service ensure",
      "<binary> state fence recover",
      "<binary> state outbox status",
      "<binary> state outbox replay effect-1",
    ],
  ),
  // GH-434: the decisions family documents itself in the M6 root.
  m6PageEntry("decisions")(
    ["decisions"],
    "Record and close a decision to take in the change's typed open-items store",
    [
      "<binary> decisions add <ref> <text> --owner <owner> --due <PH-id> [--cites a,b]",
      "<binary> decisions close <ref> <item-ref>",
    ],
    [
      ["--owner <owner>", "The decision's owner"],
      ["--due <PH-id>", "The phase reference the decision is due by"],
      ["--cites <list>", "Comma-separated identifiers the decision cites"],
    ],
    ['<binary> decisions add GH-434 "Choose the lock path" --owner pm --due PH-03'],
  ),
  // GH-435: the contract family documents itself in the M6 root, before the tail.
  m6PageEntry("contract")(
    ["contract"],
    "Write and classify the change contract, and read it back as a projection",
    [
      "<binary> contract set <ref> [--from-file <form>] --role <role>",
      "<binary> contract add <ref> --section <id> --from-file <item> --role <role> [--id <id>]",
      "<binary> contract revise <ref> --reason <text> --from-file <form> --role <role> [--finding RFIND-<nn>]",
      "<binary> contract path-sync <ref> (--from-file <form> | --from-diff) --role <role>",
      "<binary> contract classify <ref> [--paths <path,...>] (--confirm <flags> | --remove <flag> --reason <text>) --role <role>",
      "<binary> contract show <ref> [--since-revision <n>]",
      "<binary> contract ids <ref>",
      "<binary> contract conflicts <ref> <ref>",
    ],
    [
      ["--from-file <path>", "The form or item the write reads; never stdin"],
      [
        "--from-diff",
        "Reconcile declared paths from the committed diff after a path-only lint failure",
      ],
      ["--section <id>", "The section the write addresses"],
      ["--id <id>", "An existing identifier to update; never renumbered"],
      ["--reason <text>", "Why the revision or the removal happened"],
      ["--finding <RFIND-nn>", "The finding the revision addresses"],
      ["--confirm <flags>", "Comma-separated flags the classification confirms"],
      ["--remove <flag>", "The declared flag the classification removes"],
      [
        "--paths <list>",
        "Comma-separated paths the proposal reads; with neither --confirm nor --remove the classification proposes and writes nothing",
      ],
      ["--role <role>", "The writing role: contract-author, acceptance-author, pm, owner or coder"],
      ["--expect-revision <n>", "Refuse unless the stored content revision matches"],
      ["--expect-generation <g>", "Refuse unless the observed state generation matches"],
      ["--since-revision <n>", "Add the sections and classifications recorded after a revision"],
    ],
    [
      "<binary> contract set GH-435 --from-file ./tmp/tmpdir/form.yaml --role contract-author",
      "<binary> contract path-sync GH-435 --from-file ./tmp/tmpdir/path-sync.yaml --role coder",
      "<binary> contract classify GH-435 --paths packages/core/src/index.ts",
      "<binary> contract classify GH-435 --confirm contract --role pm",
      "<binary> contract show GH-435 --since-revision 4",
      "<binary> contract conflicts GH-435 GH-436",
    ],
  ),
  // GH-435: the preflight documents itself in the M6 root, before the tail.
  m6PageEntry("preflight")(
    ["preflight"],
    "Check every citation, version, command, gate, changed literal and obligation before any reader",
    ["<binary> preflight <ref>"],
    [],
    ["<binary> preflight GH-435", "<binary> preflight GH-435 --json"],
  ),
  // GH-412: the lane's sync before the pull request.
  m4PageEntry("sync")(
    ["sync"],
    "Fetch the base once, test the lane's head, record the sync fact, and answer behind-ness and whether the lane consumed its merge",
    ["<binary> sync <ref> [--check]"],
    [
      [
        "--check",
        "Report the newest sync record plus behind and consumed; fetch, merge, and record nothing",
      ],
    ],
    ["<binary> sync GH-242", "<binary> sync GH-242 --check"],
  ),
  // GH-436: the context-bundle family documents itself in the M6 root, after sync.
  m6PageEntry("context")(
    ["context"],
    "Serve a role its mandatory bundle, one section on demand, or the three resolved local-state scopes",
    [
      "<binary> context bundle <ref> --for <role> [--phase <PH-nn>] [--ref <ref>]",
      "<binary> context get <ref> --section <id> --role <role> [--phase <PH-nn>] [--reason <text>] [--ref <ref>]",
      "<binary> context scopes <ref> [--ref <ref>]",
    ],
    [
      ["--for <role>", "The role the bundle is built for (bundle only)"],
      ["--role <role>", "The role the bundle or section is built for"],
      ["--phase <PH-nn>", "The phase whose sections and handover the bundle carries"],
      ["--ref <ref>", "Read a change from outside a lane"],
      ["--section <id>", "The one section `context get` serves"],
      ["--reason <text>", "Why the section was fetched (get only)"],
    ],
    [
      "<binary> context bundle GH-436 --for coder --phase PH-02",
      "<binary> context get GH-436 --section contract.goal --role reviewer --ref GH-436",
      "<binary> context scopes GH-436",
    ],
  ),
  // GH-436: the step family records progress as an event over the step id.
  m6PageEntry("step")(
    ["step"],
    "Record a step's landing or reopen as an event over its stable identifier",
    [
      "<binary> step done <ref> <PH-nn-Snn> [--role <role>] [--session <id>]",
      "<binary> step reopen <ref> <PH-nn-Snn> --reason <text>",
      "<binary> step handover <ref> --phase <PH-nn>",
    ],
    [
      ["--role <role>", "The role the landing records: coder, doc-syncer or acceptance-author"],
      ["--session <id>", "The session the landing was observed in"],
      ["--reason <text>", "Why the step is reopened (reopen only)"],
      ["--phase <PH-nn>", "The phase whose handover the verb drafts (handover only)"],
      ["--handover <file>", "The confirmed entry the phase's last done lands (done only)"],
    ],
    [
      "<binary> step done GH-436 PH-03-S01",
      '<binary> step reopen GH-436 PH-03-S01 --reason "RFIND-01"',
    ],
  ),
  // GH-436: the workflow family prints the folded state and records a reopen.
  m6PageEntry("workflow")(
    ["workflow"],
    "Print the folded change state and the next allowed step, and record a reopen",
    [
      "<binary> workflow status <ref>",
      "<binary> workflow next <ref>",
      "<binary> workflow reopen <ref> <state> --reason RFIND-<nn>|VFACT-<nn>",
    ],
    [["--reason <RFIND-<nn>|VFACT-<nn>>", "The finding or verified fact the reopen cites"]],
    [
      "<binary> workflow status GH-436",
      "<binary> workflow next GH-436",
      "<binary> workflow reopen GH-436 delivery --reason RFIND-01",
    ],
  ),
  // GH-436: the review family owns the finding life cycle and the earned round.
  m6PageEntry("review")(
    ["review"],
    "Record a finding's life cycle, decide whether a further round is allowed, and record the closing verdict",
    [
      "<binary> review finding add <ref> --category <category> --raised-by <role> --summary <text> [--materiality <m>] [--round <n>] [--path <p>] [--line <n>]",
      "<binary> review finding resolve <ref> <RFIND-nn> --by <role> (--step <PH-nn-Snn> | --note <text>)",
      "<binary> review finding accept <ref> <RFIND-nn> --by <pm|ceo> --reason <text> --expires <YYYY-MM-DD>",
      "<binary> review finding withdraw <ref> <RFIND-nn> --by <role>",
      "<binary> review finding list <ref>",
      "<binary> review round-start <ref> --round <n> [--role <role>]",
      "<binary> review launch-refused <ref> --round <n> --provider <name> --failure-class <quota|availability> [--wait-seconds <n>]",
      "<binary> review rounds allowed <ref> --reader <pre-code-reader|reviewer> --round <n> [--allow --reason <text>]",
      "<binary> review verdict <ref> --reader <pre-code-reader|reviewer> --round <n> --verdict <pass|fail>",
    ],
    [
      ["--category <category>", "One of the ten finding categories"],
      [
        "--materiality <materiality>",
        "material, useful or cosmetic; a reader's finding declares one",
      ],
      ["--raised-by <role>", "pre-code-reader, reviewer, coder, lint or preflight"],
      ["--summary <text>", "The one-line finding"],
      ["--round <n>", "The round the reader raised it in"],
      ["--role <role>", "The role the round runs as; defaults to reviewer"],
      ["--provider <name>", "The provider whose role launch was refused"],
      ["--failure-class <quota|availability>", "The observed launch refusal class"],
      ["--wait-seconds <n>", "How long to park the provider before the next resolution"],
      [
        "--non-material-reason <text>",
        "What would make a design, contract, security or data finding material",
      ],
      ["--path <path>", "The repository path the finding is on"],
      ["--line <n>", "The line on that path"],
      ["--cites <list>", "Comma-separated identifiers the finding cites"],
      ["--ticket <locator>", "The tracker locator the finding cites"],
      ["--checkable-by <checker>", "lint or reader: who confirms the fix"],
      ["--by <role>", "The addressing, accepting or withdrawing role"],
      ["--step <PH-nn-Snn>", "The step that addresses the finding (resolve)"],
      ["--note <text>", "One line of what addresses the finding, when no step does"],
      ["--reason <text>", "The acceptance reason, or the recorded ceiling-raise reason"],
      ["--expires <YYYY-MM-DD>", "The date the acceptance expires"],
      ["--reader <reader>", "pre-code-reader or reviewer: the seat the round belongs to"],
      ["--verdict <pass|fail>", "The recorded verdict of the round"],
      ["--allow", "Record the PM's or CEO's ceiling raise for one change"],
      ["--goal-changed", "The goal or a decision changed between rounds (the third round)"],
    ],
    [
      '<binary> review finding add GH-436 --category code --materiality material --raised-by reviewer --summary "the fold drops a reopen" --round 1',
      "<binary> review finding resolve GH-436 RFIND-01 --by coder --step PH-02-S02",
      '<binary> review finding accept GH-436 RFIND-02 --by pm --reason "the wording is cosmetic" --expires 2026-12-31',
      "<binary> review finding list GH-436",
      "<binary> review round-start GH-436 --round 1 --role reviewer",
      "<binary> review launch-refused GH-436 --round 1 --provider zai-coding-plan --failure-class quota --wait-seconds 300",
      "<binary> review rounds allowed GH-436 --reader reviewer --round 2",
      "<binary> review verdict GH-436 --reader reviewer --round 1 --verdict pass",
    ],
  ),
  // GH-437/GH-438: the obligation family runs a leg or the reviewer's mutation.
  m6PageEntry("obligation")(
    ["obligation"],
    "Run one obligation set on a base or candidate leg, or mutate one obligation in a copy, under the command policy",
    [
      "<binary> obligation run <ref> --leg base|candidate [--scope acceptance] [--id PROOF-<nn>]",
      "<binary> obligation mutate <ref> --id PROOF-<nn> [--fault-set <name>] [--removal] --role reviewer",
    ],
    [
      ["--leg base|candidate", "The leg an obligation run executes"],
      ["--scope acceptance", "Run the acceptance obligation set once per change (base leg)"],
      ["--id PROOF-<nn>", "The stored proof obligation the run or mutation targets"],
      [
        "--fault-set <name>",
        "The fault set under the repository's mutation directory; absent reads the default set",
      ],
      ["--removal", "Revert the change's changed source files in the copy to the merge base"],
      ["--role reviewer", "The one role that may request a mutation"],
    ],
    [
      "<binary> obligation run GH-438 --leg candidate --scope acceptance",
      "<binary> obligation run GH-438 --leg base --scope acceptance",
      "<binary> obligation mutate GH-437 --id PROOF-01 --fault-set default --role reviewer",
      "<binary> obligation mutate GH-437 --id PROOF-09 --removal --role reviewer",
    ],
  ),
  // GH-521: the read-only message family renders, shows, lints and explains the
  // templates and prints the pull request and landing text.
  m6PageEntry("message")(
    ["message"],
    "Render, inspect and lint the message templates, and print the pull request and landing text",
    [
      "<binary> message render <operation> --context <file|-> [--channel <commit|pr|squash|tag>]",
      "<binary> message show <operation> [--effective] [--layers]",
      "<binary> message lint",
      "<binary> message explain <sha>",
      "<binary> message pr <ref>",
      "<binary> message landing <ref>",
    ],
    [
      [
        "--context <file|->",
        "The delivery.message.context.v1 JSON the renderer reads (render only)",
      ],
      ["--channel <commit|pr|squash|tag>", "The template channel to render; commit when absent"],
      ["--effective", "Print the effective template (show only)"],
      ["--layers", "List every declaring layer and the diff it contributes (show only)"],
    ],
    [
      "<binary> message render step.done --context context.json",
      "<binary> message show step.done --effective --layers",
      "<binary> message lint",
      "<binary> message explain <sha>",
      "<binary> message pr GH-521",
      "<binary> message landing GH-521",
    ],
  ),
  // GH-438: the host-level evidence vault family, appended after message.
  m6PageEntry("evidence")(
    ["evidence"],
    "Store, inspect, read, pin, archive, unpack and export verification evidence bodies in the host-level vault",
    [
      "<binary> evidence put <ref> --file <path> --kind <kind> [--trust <level>] [--role tool]",
      "<binary> evidence show <ref> [<evidence-ref>]",
      "<binary> evidence get <ref> <evidence-ref> [--ref <evidence-ref>] [--out <path>]",
      "<binary> evidence list <ref>",
      "<binary> evidence keep <ref> <evidence-ref> --role pm|ceo",
      "<binary> evidence archive <ref> --out <path>",
      "<binary> evidence unpack <ref> --from <path>",
      "<binary> evidence export <ref> --to <path-or-directory>",
    ],
    [
      ["--file <path>", "The body file evidence put stores (also --from-file)"],
      [
        "--kind <kind>",
        "The evidence kind: evidence, test-execution or video; absent reads evidence",
      ],
      ["--trust <level>", "claimed, tool-observed or independently-verified"],
      ["--role tool|pm|ceo", "put is tool-only; keep admits only pm or ceo"],
      ["--summary <text>", "A one-line summary carried on the stored record"],
      ["--ref <evidence-ref>", "The content-hash reference show/get/keep reads"],
      ["--pin", "Pin the reference with keep (no expiry or release surface in T5)"],
      ["--out <path>", "Write the archive package or get verified raw body at this path"],
      ["--from <path>", "The package file unpack restores"],
      ["--to <path-or-directory>", "Export the package to a file path or existing directory"],
    ],
    [
      "<binary> evidence put GH-438 --file body.txt --kind test-execution --trust tool-observed",
      "<binary> evidence show GH-438",
      "<binary> evidence get GH-438 <content-hash>",
      "<binary> evidence list GH-438",
      "<binary> evidence keep GH-438 <content-hash> --role pm",
      "<binary> evidence archive GH-438 --out GH-438.evidence-package.json",
      "<binary> evidence unpack GH-438 --from GH-438.evidence-package.json",
      "<binary> evidence export GH-438 --to ./exports",
    ],
  ),
  // GH-542: the read-only doctor diagnosis family is mounted as the
  // forty-third prompt-required family, before archive.
  entry(
    ["doctor"],
    "Diagnose wiring problems across repo, tracker, provider, state and CI with fix hints",
    ["<binary> doctor [--json]"],
    [],
    ["<binary> doctor", "<binary> doctor --json"],
    "doctor",
  ),
  // GH-546: the archive recovery family is appended after doctor as the
  // forty-fourth and last prompt-required family.
  m6PageEntry("archive")(
    ["archive"],
    "Retry or backfill annotated archive tags on landed pull requests",
    [
      "<binary> archive retry <ref> [--json]",
      "<binary> archive backfill --since <date or ref> [--apply] [--json]",
    ],
    [
      [
        "--since <date or ref>",
        "Include landed requests merged at or after this UTC date or commit ref",
      ],
      ["--apply", "Create the planned archive tags (absent runs dry-run and writes nothing)"],
    ],
    [
      "<binary> archive retry GH-546",
      "<binary> archive backfill --since 2026-11-01",
      "<binary> archive backfill --since 2026-11-01 --apply",
    ],
  ),
];

const ALL_HELP: readonly HelpEntry[] = [ROOT_HELP, ...COMMAND_HELP];

const pathKey = (path: readonly string[]): string => path.join(" ");

/** Resolve the help entry for a command path, or `undefined`. */
export const helpEntryFor = (path: readonly string[]): HelpEntry | undefined => {
  const key = pathKey(path);
  const exact = ALL_HELP.find((candidate) => pathKey(candidate.path) === key);
  if (exact !== undefined) return exact;
  // A deeper spelling of a documented entry renders that entry: the `dep`
  // grammar's `add`/`remove` spellings have no separate help path (GH-292
  // F-7), so `queue dep add --help` shows the `queue dep` page that documents
  // all three accepted spellings.
  for (let end = path.length - 1; end > 0; end -= 1) {
    const parent = helpEntryFor(path.slice(0, end));
    if (parent !== undefined) return parent;
  }
  return undefined;
};

/** Every help entry, root first. */
export const allHelpEntries = (): readonly HelpEntry[] => ALL_HELP;

const withBinary = (text: string, brand: BrandIdentity): string =>
  text.replaceAll("<binary>", brand.binaryName);

/**
 * Render one help page with the five declared sections.
 *
 * The rendering is pure: the only dynamic fact is the injected binary name.
 */
export const renderHelp = (help: HelpEntry, brand: BrandIdentity): string => {
  const title =
    help.path.length === 0
      ? `${brand.binaryName} — ${help.summary}`
      : `${brand.binaryName} ${help.path.join(" ")} — ${help.summary}`;
  const usage = help.usage.map((line) => `  ${withBinary(line, brand)}`).join("\n");
  const options =
    help.options.length === 0
      ? "  (none)"
      : help.options.map(([flag, description]) => `  ${flag}  ${description}`).join("\n");
  const examples = help.examples.map((line) => `  ${withBinary(line, brand)}`).join("\n");
  const exitCodes = STANDARD_EXIT_CODES.map(([code, meaning]) => `  ${code}  ${meaning}`).join(
    "\n",
  );
  const seeAlso = help.seeAlso.map((target) => `  ${target}`).join("\n");
  return [
    title,
    "",
    "Usage:",
    usage,
    "",
    "Options:",
    options,
    "",
    "Examples:",
    examples,
    "",
    "Exit codes:",
    exitCodes,
    "",
    "See also:",
    seeAlso,
    "",
  ].join("\n");
};

/** Root help with the command families named explicitly. */
export const renderRootHelp = (brand: BrandIdentity): string => {
  // The root lists exactly the composed families (GH-436 DEC-11): a retired
  // family keeps its frozen page for a direct `--help` read, but it is not a
  // live root command and is never advertised as one.
  const live = new Set<string>(PROMPT_REQUIRED_COMMANDS);
  const families = COMMAND_HELP.filter(
    (help) => help.path.length === 1 && help.path[0] !== undefined && live.has(help.path[0]),
  )
    .map((help) => `  ${help.path[0]}  ${help.summary}`)
    .join("\n");
  const base = renderHelp(ROOT_HELP, brand);
  return `${base}\nCommands:\n${families}\n`;
};
