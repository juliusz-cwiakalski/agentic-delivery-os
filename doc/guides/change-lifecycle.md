---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/guides/change-lifecycle.md
ados_distribution: redistributable
id: GUIDE-CHANGE-LIFECYCLE
status: Draft
created: 2026-02-03
last_updated: 2027-01-01
owners: ["engineering"]
summary: "End-to-end change delivery workflow (planning to PR) with PM-led gates, artifacts, proof obligations and verification evidence."
links:
  related_changes: ["GH-177", "GH-185", "GH-226", "GH-242", "GH-268", "GH-313", "GH-300", "GH-366", "GH-404", "GH-412", "GH-413", "GH-416", "GH-418", "GH-435", "GH-436", "GH-437", "GH-438", "GH-489", "GH-458", "GH-526", "GH-528", "GH-543", "GH-544", "GH-584", "GH-581", "GH-597", "GH-614", "GH-616", "GH-582", "GH-627", "GH-596", "GH-639", "GH-661", "GH-665", "GH-567", "GH-566", "GH-439", "GH-421", "GH-469", "GH-442"]
  related_decisions: ["TDR-0101", "TDR-0103"]
---

# Change Lifecycle

This guide defines the canonical change workflow for this repository. The PM agent (`@pm`) orchestrates the entire lifecycle, delegating to specialized agents at each phase.

> Part of the [ADOS process map](ados-processes.md) — Change Delivery is the steady-state loop; [Decision Making](decision-making.md) is consulted on demand during artifact creation, and [Documentation Reconciliation](#7-system_spec_update) runs as phase 7. Engine-first operation is detailed in [Engine-first Delivery Operations](engine-first-operations.md).

## Principles

- One ticket = one change.
- The ticket tracker is the source of truth for status.
- Change artifacts live under `doc/changes/` following the Unified Change Convention.
- Local state lives in three scopes `jaiship context scopes <ref>` resolves as locations agents may read and write: the workstation scope `~/.jaiship-state/**`, the repository-shared scope `~/.jaiship-state/projects/<cloneKey>/local` (writable through the repository-shared local-scope carve-out) and the per-change scope `<changeFolder>/.local`. The repository-shared and per-change scopes are readable and writable local-state locations; `.ai/local/**` is checkout-local scratch only and is git-ignored.
- `@pm` focuses on one ticket per conversation unless the user explicitly requests a planning-only session.
- Phases can be reopened: if PM discovers incomplete work in a later phase, PM reopens the relevant phase and delegates to the appropriate agent.
- Artifact-creation phases (`specification` → `test_planning` → `delivery_planning`) are **strictly sequential typed passes over one contract**: each writes its own sections of `chg-<workItemRef>-contract.yaml`, must complete before the next begins, and the next pass reads the contract the previous one wrote. The tool allocates every identifier, so no author mints one, and one artifact cannot drift against two others. The PM delegates them one at a time, waiting for completion.
- A change on the earlier shape — a separate specification, test plan and plan — stays readable through the compatibility projection until it lands; the tool never writes those files.

## Lifecycle Compaction Policy

The repository declares its lifecycle soft context-compaction policy in committed `.jaiship/config.yaml` (GH-566, [TDR-0101](../decisions/TDR-0101-lifecycle-compaction-policy-declaration.md)): `enabled: true`, the `phase`, `workflow` and `review` boundaries all `true`, base `soft-limit-tokens: 200000`, roles `coder`, `contract-author`, `doc-syncer`, `acceptance-author`, `pre-code-reader` and `reviewer` at `220000`, and `roles.pm` at `200000` as explicit parity. Shipped product defaults in `packages/core/src/config/defaults.ts` stay unchanged at `120000` with empty override maps.

Scope mapping: the role-less `workflow-boundary` (`workflow next`) resolves the base `200000` and `compaction.roles.pm` can never match it; `review-boundary` (`review verdict`) passes the reader role `pre-code-reader` or `reviewer`, so `readiness-reviewer` maps to `pre-code-reader` and resolves `220000` with no `readiness-reviewer` key declared; the reachable final-step `step done` roles `coder`, `doc-syncer` and `acceptance-author` resolve `220000` while `roles.contract-author` is declared config parity only. The production compaction seam (`createProductionCompactionSeam`) attaches a read-only opencode usage observer that scans at most 32 newest candidate message rows of the invoking session and selects the newest completed assistant usage row with a complete five-class token set without fabricating a count, and attaches no compaction port, so an above-limit boundary returns `data.compaction` and emits trigger-only host-local telemetry. Doctor names a missing compaction policy as the additive non-failing reason `compaction-policy-absent` derived from non-defaults configuration origins, and the `compaction-telemetry` host-local file is the ninth retro evidence source with trigger-only per-boundary counts and classified absence.

## Change Shape

Every change has one shape, derived from its contract and never stored: three or more declared phases is `phased`; below that count an active flag is `flagged`; below that a decision whose stored entry carries the record it needed is `phased`; and neither is `light` ([Workflow Family](../spec/features/feature-workflow-family.md)).

| Shape | States | Pre-code reading | Required phase set when pm-notes declares no variant |
|---|---|---|---|
| `light` | The declared nine-state order without `pre_code_read` | None — the coder is the change's first reader | `lite` (no `dor_check`) |
| `flagged` | All nine | `@readiness-reviewer` reproduces the ticket, then judges the artifacts | `full` |
| `phased` | All nine | `@readiness-reviewer` reproduces the ticket, then judges the artifacts | `full` |

- **A light change's coder is its first reader.** `context bundle <ref> --for coder` carries the ticket and the card, and the bundle refuses a card that leaves a ticket check without an obligation, naming the uncovered check. That refusal is a stop: the card goes back to its author and no step lands in its place.
- **The pre-code reader reproduces before it judges.** `@readiness-reviewer` runs the read-only commands the ticket cites that the command policy admits, and records in its readiness record what reproduction established and what it could not: a fact it could not check is a gap, never an assumption, and a facet passes only on evidence it read or ran.
- **A round is earned.** A further reading or review round runs only after a round that carried a material finding, and the reader requests the answer with `review rounds allowed` before it starts; a round with no material finding earns none.
- **Escalation follows the category and the materiality.** A material finding in `design`, `contract`, `security` or `data` names the flag it earns, that flag's add-ons and the `contract classify` command that declares it; the PM applies it. A material `code` finding on a surface the contract does not flag is a `process` finding — a misclassification. A `useful` or `cosmetic` finding, and a severity word alone, names no escalation.
- **The reviewer mutates, never edits.** `obligation mutate <ref> --id PROOF-<nn> --fault-set <name> --role reviewer` copies the tree, applies the declared fault set, runs the obligation under the command policy and records one host-local result, and `--removal --role reviewer` reverts the change's changed source files in the copy to the merge base; a survived mutation is a material `coverage` finding. The source tree, the contract and the capsule stay unchanged apart from the recorded `gate.run` audit event ([`obligation` reference page](../planning/oss-tooling/milestones/m6/commands/obligation.md)).

The change shape is not the plan `tier` (`full` or `lite`) and not the pm-notes `variant`: those two stay as the ceremony and verification vocabulary, and the closed #154 tier-selection proposal is superseded by the three shapes ([Machine-Readable Plan Schema](../spec/features/feature-plan-schema.md)).

## Branch and Commit Responsibility Model

This repository enforces a single source of truth for commits: the orchestrator of a phase owns the commit trigger for that phase's output, and all lifecycle commits route through the `commit` primitive (directly or through the thin `@committer`, which only invokes `commit`).

### Branch Ownership

**Autonomous mode** (PM-driven delivery):
- The PM ensures the change branch exists and is checked out before its first delegation (step 4a of phase 1).
- Branch name format: `<type>/<workItemRef>/<slug>` (e.g., `feat/GH-123/some-feature`)
- The PM records the branch in `.ai/local/pm-context.yaml` under `active_change.branch`.
- Delegated agents never touch branch state (no checkout, create, or switch operations).

**Manual mode** (command-driven):
- The manual artifact commands (`/write-contract`, `/sync-docs`, `/write-decision`) perform a branch-ensure step as a safety net.
- Branch setup happens before agent delegation, consistent with autonomous mode.

### Commit Trigger Ownership

**Autonomous mode** (PM-driven delivery):
- After a delegate returns, the PM validates the outcome and runs `workflow next <workItemRef>`: the tool records the state completion when its guard passes, and the command lands the completion commit. Incomplete outcomes record the applicable iteration, verdict, reopened state, blocker, remediation, and retrospective state, and publish a typed blocker.
- The PM then commits the phase output together with the recorded transition. The next phase or remediation is not delegated until the commit succeeds.
- PM-owned commit checkpoints cover `specification`, `test_planning`, `delivery_planning`, each `dor_check` verdict, post-`@coder` delivery outcomes, completed `system_spec_update`, each `review_fix` verdict, completed `quality_gates`, and `dod_check` outcomes.
- The PM commits the `@readiness-reviewer` verdict file for traceability of each DoR iteration.
- The `no commit` directive (a bare string in the delegation request or command invocation) suppresses the trigger for a phase, but not the preceding PM-notes update; the checkpoint completes after that update and remote durability is intentionally waived.

**Manual mode** (command-driven):
- Each manual command invokes the `commit` primitive after the delegated agent returns, with an appropriate intent hint.
- Phases with commit triggers: `/write-contract`, `/sync-docs`, `/write-decision`.
- The `no commit` directive (bare string in the request) suppresses the `/commit` trigger.
- `/commit` is the only command that creates commits in manual mode; agents never commit directly.

**Delivery mode** (@coder executing a plan):
- `@coder` records every step with `step done` and follows the state the tool records when a guard passes at the lifecycle boundary. An open `step done` is admitted from the latest recorded `change.preflight.v1` outcome without executing any cited command inline, and when preflight admits and the latest recorded `change.lint.v1` outcome is path-only red it refuses naming `jaiship contract path-sync <ref> --from-diff --role coder` at the current HEAD only when `pathOnlyMissClearable` is not false (when `pathOnlyMissClearable` is false it admits under the preflight decision without naming a dead-end command) or names `jaiship lint change <ref>` when stale (a recorded `headSha` differing from the current HEAD or a `contract.written` event following the lint outcome); an already-done step returns before admission, and each call returns and best-effort records its `delivery.command.telemetry.v1` eight-part duration split with declared bounds and breaches.
- Each state completion produces one commit.
- The PM delivery-transition checkpoint contains only PM-owned lifecycle state.

### Commit Primitive Routing

All lifecycle commits route through the `commit` primitive, directly or through the thin `@committer`, which only invokes `commit`. This ensures:

- Secret/credential scanning on every commit
- `tmp/`/`.ai/local/`, per-change scratch under `doc/changes/**/.local/`, and other prohibited-path exclusion from staged files
- Precise staging: plan scope, and for a completion the change folder; unrelated strays are never staged
- Message composition through the typed service: typed lifecycle producers and caller-rendered messages render a `delivery.message.context.v1` context through layered declarative templates with no model call, while the standalone commit keeps the deterministic skeleton, one constrained message call and a marked template fallback
- Breaking-change detection and classified failure identities

### Declared-path locks and the conflict verdict

`.jaiship/config.yaml` declares the typed `lockClasses` table (`delivery.lock-classes.v1`, closed keys `schemaVersion`, `hard` and `soft`) with the frozen hard lifecycle-core pattern set (thirty patterns) and fifteen soft shared-file paths. The table is read at the merge base, never the working tree: a hard pattern match wins over a soft match, an unmatched path resolves hard, a declared glob or folder is conservatively hard unless only soft can match, and an absent or unreadable table falls back to all hard with a non-gating warning. A contract path may only escalate a soft path to hard with `lock: hard` and a required non-empty `lockReason`; `soft` or any other value, or a missing or blank reason, is refused, so a hard path is never demoted. The Work section compiles to one deduplicated path list carrying write-if-any access, edit, effective lock class and a caller-supplied repository identity that is never stored in the contract.

`jaiship contract conflicts <ref> <ref>` is read-only and compares two stored current-repository contracts under the single current invocation repository identity, returning the closed verdict (`parallel|serialize|order`), conflict class, lock class, overlapping paths and deterministic order; identical relative paths in unrelated repositories are not a conflict. After a change lands, the read-only audit `retro conflicts <ref> --base <base>` recomputes the recorded prediction through the same delivered engine against what actually collided in the landed diffs, reports the mispredictions, the design-pack misprediction rate and the learning signal, and never gates a merge — it exits 0 on every data outcome, writes nothing, and reports missing data as a classified absence row, never as zero. A hard lock is exclusive at queue and dispatch admission and in the commit fence: an overlapping same-repository hard lock refuses `queue.lease-conflict` at admission with zero lease appended and refuses a candidate commit with `commit.path.hard-locked` and zero staged or committed work, while a soft overlap is admitted and reported non-gating. `brief change <ref>` and `push <ref>` (recomputed before pull-request creation with no state writes) report the same-repository conflict verdicts; a commit records an out-of-scope write as a `change.paths.out-of-scope` scope finding and an undeclared path inside a declared folder or glob as a never-gating `change.paths.undeclared` warning.

Lifecycle state is written only through the `workflow` family (`workflow status`, `workflow next`, `workflow reopen`) and the step events it folds (`step done`). `workflow next` records a state completion when its guard passes; no agent types one. The fold is gating: `step done` requires the prior state guard; a red guard blocks the next step; no lane may improvise an evidence bypass; every required gate and the independent review stay in place. A red guard is satisfied, or reopened with `jaiship workflow reopen` and its finding or verified fact, never bypassed by hand-editing events or inventing evidence. No prompt hand-edits phase timestamps or the PR-URL field; the PR URL is a pm-notes `notes:` entry. The store behind the fold appends by reading only a bounded ledger tail and serves reads from a size-fresh disposable index, so append and read cost does not grow with ledger history; `state verify` is the explicit whole-ledger verification, and the default fence wait absorbs transient contention (2,500 ms for an unasked `step done`, 8,000 ms for other commands; an explicit `--wait-ms` or valid `JAISHIP_STATE_FENCE_WAIT_MS` ask is honored up to 30,000 ms, flag over environment, and `--no-wait` or `0` makes one attempt). A host that runs the resident state service (`state service start --foreground`, one service per host state root) serves the same reads and writes from its in-memory shard at a pinned sequence and acknowledges a batch after one positioned write and one fsync; with no live service the same commands run on the offline O(1) file path, a write prints one warning line, and `--no-service` forces that path, while a live lock whose socket is unreachable refuses a gating write `state.service.unavailable` instead of starting a second writer. Every delivery state runs either way: the service is a latency and fold-freshness optimization, never a precondition for a state transition, and a lane stop or a daemon stop signals no service process. A recorded state completion is durable: `workflow next` completes `preflight` over the recorded `change.preflight.v1` outcome and never re-runs the check, completes `gates` over the recorded `delivery.quality-gates.v1` outcome, and requires `ownerGatesCleared` at `dod` and `pr`; an explicit `workflow reopen` or the one late-confirmation reopen clears a completion, and a flag confirmed after a committed preflight reopens it once with `reason flag-confirmed:<eventKey>` in the landing commit body; for that late preflight reopen the displayed token is `flag-confirmed:` plus the first 16 hex of the confirmation event key so the `reason flag-confirmed:` line stays at most 72 characters for a 64-hex key, while the full 64-hex confirmation event key derives the workflow-state event key and the append-once and replay behavior is unchanged. The nine-state fold, the handover that a fresh session reads, and the derived phase commit are specified in [Workflow Family](../spec/features/feature-workflow-family.md); each role's reading is its [context bundle](../spec/features/feature-context-bundle.md). The typed engine is the regular delivery path: `dispatch <ref>` appends real `pilot` attempts, and the lifecycle merge and closeout run through the engine primitives. The shell entry points (`deliver-ticket.sh`, `batch-deliver.sh`, `pm-liveness.sh`, `ceo-loop.sh`) are the documented, still-executable fallback, and their authoritative-mode deprecation pointer names `dispatch <ref>` and `dispatch handover <repo> --revert`. A repository is flipped only by a separate owner act (`dispatch handover <repo>`) once its gate reads eligible; nothing in the lifecycle flips one.

**Step done admission and latency budget.** `alreadyDone` is checked before admission: a rerun of a done step returns `alreadyDone: true` with `appended: false` and performs no admission, commitlint, hook, signing or commit work. For an open step, admission reads the latest recorded `change.preflight.v1` `gate.outcome` from the capsule events and never runs preflight or executes any cited command inline: an outcome whose gates are all `pass` or `skipped` admits unless the latest recorded `change.lint.v1` outcome is path-only red below; a recorded non-passing gate refuses with the recorded gate id, its reason, a deterministic mechanical `RFIND-` derived from the recorded gate and the next command `jaiship preflight <ref>`; an absent outcome refuses `change.ref.unresolved` naming `jaiship preflight <ref>`; a malformed outcome (including a `gates` array mixing gate records and non-record entries) refuses naming `gate.outcome` and `jaiship preflight <ref>`. A later preflight run at the same head records a new event when its verdict changes because the gate event key chains the latest preflight event key and payload, while an identical re-run dedupes, so admission reads the latest outcome: a later red fails closed and a later green recorded after the cause is removed admits without a head move. Admission reads the latest recorded `change.lint.v1` outcome beside the preflight: when preflight admits and that lint outcome is path-only red — its only non-passing gate (a verdict outside `pass` and `skipped`, so `skipped` counts as passing) is `paths` with reason `change.paths.unmodified` or `change.paths.out-of-scope` — `step done` refuses `change.ref.unresolved` with a deterministic mechanical `RFIND-` (`change.lint.v1:admission`) and appends no `step.done` event and lands no commit: when the recorded `headSha` equals the current HEAD it names `jaiship contract path-sync <ref> --from-diff --role coder` only when `pathOnlyMissClearable` is not false, and when `pathOnlyMissClearable` is false (the diff reconciliation would refuse whole, including removing a phase's last declared write path) `step done` admits under the preflight decision without naming a dead-end command, and when the recorded `headSha` differs from the current HEAD or a `contract.written` event follows the lint outcome (stale) it names `jaiship lint change <ref>`; absent, green, non-path-only or non-path-reason lint outcomes leave the preflight decision unchanged, and no cited command executes inline. The stale check runs first, before clearability is evaluated, so one fresh lint run per step in the non-clearable state is intended. `jaiship contract path-sync <ref> --from-diff --role contract-author|coder` reconciles declared paths from the diff only after that current-HEAD path-only red `change.lint.v1` outcome with no live surface-map finding and no impact pin surviving reconciliation on the reconciled draft: it removes each unmodified declared write path from every phase and exact step path that declares it regardless of phase completion while every phase retains at least one effective declared path (emptying is judged on the net reconciled phase result after additions attributed to the phase, so a replacement path added in the same diff prevents the refusal, and a removal that would still leave a phase with no effective declared path refuses whole `change.schema.invalid` at field `paths` naming the phase and the `--from-file` form and instructing the caller to include the replacement add path in the same form, so a phase never empties), adds each out-of-scope diff path outside the change folder (a deleted path stored with `edit: delete`) to the phase attributed by a bounded 20-commit newest-first per-path walk that reads each path through a literal pathspec (`:(literal)<path>`) so glob metacharacters match only that exact path and skips commits carrying a `Contract-Revision` trailer and trailerless commits (last declared phase fallback), refuses whole a declared write path the diff deleted or renamed naming the `--from-file` remove or revise action with replacement-add guidance (include the replacement add path in the same `--from-file` form when removing a phase's last path) (`jaiship contract path-sync <ref> --from-file --role coder`), refuses a modified `change.map.protected` path whole without adding it, leaves criteria, proofs and phases unchanged, and lands one revision and one `contract.written` event with reason naming every moved path and target phase and head-derived same-head replay; `--from-file` keeps its 32-entry bound, roles and refusals. An over-cap generated `path-sync --from-diff` event payload (over the 4 KiB capsule payload cap) refuses whole `change.budget.exceeded` at field `paths` naming the `--from-file` route (`jaiship contract path-sync <ref> --from-file --role coder`) to split the moved paths across bounded 32-entry forms with zero bytes, no event and no commit. One exported domain function `evaluatePathSyncFromDiff` is the single exported clearability evaluation: it covers net-result emptying, live map findings, impact pins on the reconciled draft and the 4 KiB payload budget cap, and both the write trigger and production admission consume it with no private predicate copy. A refusal leaves no event, commit or state write. Rendered step verify verdicts in the landing commit are executor-attested and verification stays backed by the recorded preflight outcome, coder and step evidence including inline acceptance and verify runs recorded in step evidence and handovers, `verify gates` re-verification on a moved base, the merge transaction freshness rule, CI `ts-aggregate` and post-merge checks, and the workflow completion guards. One `step done` call returns an additive `data.telemetry` record under schema `delivery.command.telemetry.v1` with the eight-part split `admissionMs` 2000, `stepRecordMs` 2000, `stateWriteMs` 6000, `commitHooksMs` 0, `commitLintMs` 15000, `signingMs` 0, `remainderMs` 3000 and `telemetryRecordMs` 1000, `totalMs` equal to their sum and bounded at 29000 ms below the 30000 ms median budget and the 90000 ms p90 target, `bounds` and `breaches` naming every part or `totalMs` over its bound. The commitlint probe keeps its 15000 ms default timeout, reports `commitlint could not be executed: timeout after 15000 ms` on timeout and becomes a bounded `commit.commitlint-failed` refusal with no retry loop. An unasked `step done` with no `--wait-ms` flag and no valid `JAISHIP_STATE_FENCE_WAIT_MS` keeps the `STEP_DONE_FENCE_WAIT_MS` 2500 ms default within `stateWriteMs` 6000 ms, while an explicit `--wait-ms` or valid `JAISHIP_STATE_FENCE_WAIT_MS` ask lifts the wait up to `STATE_FENCE_WAIT_CAP_MS` 30000 ms with the flag winning over the environment, `0` and `--no-wait` making one attempt, and other commands keeping the 8000 ms default; contention beyond the bound refuses `state.lock.busy` without retry loop or partial write. The central state-store `acquireFence` `state.lock.busy` refusal names the effective bound and the largest askable wait `maxWaitMs` 30000 beside `attempts` and `elapsedMs` in the store failure location, the CLI JSON error envelope, and the human printed refusal detail and `error.summary` (for example `state.lock.busy; bound 2500; waited <ms> ms; attempts <n>; maxWaitMs 30000`), with path-only `state.lock.busy` refusals unchanged; `.opencode/agents/coder.md` carries the one-time wait-ask guidance to ask for a longer wait once with `--wait-ms` up to 30000 ms or `JAISHIP_STATE_FENCE_WAIT_MS`, rerun, and treat a second refusal as a typed blocker, with no retry loop in `step done`; hooks and signing are bypassed with `--no-verify` and `--no-gpg-sign` and report zero duration; commit telemetry is deferred to one async outbox intent drained idempotently; and the commit effect closes in at most two fenced `appendBatch` state writes with one tree read. The commit-effect identity and pending async-intent reads use the bounded recent-record read, whose 256 KiB tail window doubles until it frames the last two complete records so its extent is bounded by the tail frames rather than ledger history; the pending intent read is scoped to `outbox.async:<REF>:` in the change shard, the close reuses the start batch's effect record, and production forwards the change ref to `acquireFence` and preserves `readRecentRecords`. The bounded recent read is implemented by the single and sharded file stores; the service-backed store and protocol have no `readRecentRecords` and fall back to paged prefix `readRecords` on live-service lanes. Dedupe and idempotency of the step done closure hold within the bounded tail window rather than as a ledger-wide invariant (a prior effect record outside the window yields a second accepted and in-flight pair with the latest state applied, and the pending count covers this ref's recent intents only). A change-scoped `acquireFence` takes the root fence on a never-split legacy root with no `changes/<REF>/` shard side effect and the change shard's fence on a fresh or begun-sharded root. A pre-commit fence refusal leaves no partial state or commit; a post-commit fence refusal leaves the already-landed commit with the state closure atomic and recoverable. The record is appended best-effort to the host-local JSONL path `<projectStateRoot>/command-telemetry/<changeRef>/command-telemetry.jsonl`; an append or validation failure is non-gating with `recorded: false` and a disclosure and never changes the exit code or landing outcome.

**Step done boundary.** Recorded-outcome admission executes no inline cited command execution; `alreadyDone` is checked before admission; rendered step verify verdicts are executor-attested with preflight, coder/step evidence, verify gates and the merge transaction backing verification; the eight-part `delivery.command.telemetry.v1` split reports bounds and breaches; commitlint keeps its 15000 ms default timeout; the 2500 ms per-batch fence wait bound (`STEP_DONE_FENCE_WAIT_MS`) sits within `stateWriteMs` 6000 ms; hooks and signing are bypassed with zero hook and signing bypass durations; commit telemetry is async; and two-batch state closure lands in at most two fenced `appendBatch` state writes with one tree read. The 2500 ms per-batch fence wait bound applies to a caller asking nothing, while an explicit or environment ask raises it up to 30000 ms.

A dispatched work item runs its whole lifecycle in its own linked worktree, created before the first phase, so the main checkout stays on the base branch and clean while the lane delivers. Every fresh worktree uses the managed hierarchy `<worktree-root>/<cloneKey>/<ref>`: `lane.worktree-root` declares the root when set and defaults to `<hostRoot>/worktrees`, while a recorded worktree path remains authoritative for resume, sync, merge and closeout; `lane.disable-worktrees: true` runs a lane in the invoking checkout instead. The per-change local scope `<changeFolder>/.local` is git-ignored and excluded from commit staging, and a merged applied closeout removes it idempotently without touching the repository-shared local scope. The committed lane containment confines read, grep and edit to the active worktree, the repository-shared local scope and the default state root, keeps sibling worktrees external-denied, and restores the `.env`/`.env.*` secret ask inside managed worktrees ([Engine-first Delivery Operations](engine-first-operations.md)).

The committed lane containment also admits reads of the shared host shell-output pattern `~/.local/share/opencode/shell/<shell-dir>/sh_*.out`. The shared tree is not session-partitioned across host sessions and sibling lanes and counts vary: non-`sh_*.out` files can exist and are read-denied for the five declaring
standard seats without an appended `read *` allow (`ceo-assistant`, `coder`,
`contract-author`, `pm`, `pr-manager`) and for list-less seats, and are readable
for the six seats appending `read *` allow (`readiness-reviewer`,
`review-feedback-applier`, `reviewer`, `toolsmith`, `external-researcher`,
`image-generator`) as a declared limitation; reads are limited to `sh_*.out`,
shell-tree edits are allowed only for the four edit-* seats appending `edit *`
allow (`readiness-reviewer`, `review-feedback-applier`, `reviewer`, `toolsmith`)
and denied for every other seat (including the two read-only seats
`external-researcher` and `image-generator`, which append `edit *` deny), and
grep reaches the shared tree through the base grep allow. Paths under `~/.local/share/opencode/` outside the shell tree stay external-denied. Under lane containment, proactive allowed-location naming keeps roles inside the allowed locations: every role's context bundle scopes name the three local-state scopes (`workstation`, `repositoryShared`, `changeLocal` `<changeFolder>/.local`), per-change scratch is `<changeFolder>/.local`, and `/tmp` and `/tmp/opencode` are external and refused, so roles use `<changeFolder>/.local` and the three local-state scopes instead. A harness refusal reads `Permission denied: external_directory`, its failure header names the target path, and the message prints no literal directory string. See the TDR-0089 GH-567 amendment.

After a verified merge the landing archives the change as one annotated tag `archive/<YYYY-MM-DD>/<changeRef>` (with a `-2`/`-3` suffix only when that exact tag name already exists, never moving a tag) before the branch is deleted; the tag message is rendered by `archive.tag.v1` on the `tag` channel, `archive.enabled` and `archive.sign` gate and sign it, branch-commit secret findings keep the branch and publish an owner blocker, and `archive retry` / `archive backfill` recover failed or historical tags ([Archive Landed Changes](../spec/features/feature-archive.md)). Tag-triggered workflows, changelog tooling and version tooling exclude the archive namespace (`archive/**`), and every workflow with a tag-push trigger must exclude `archive/**` or declare no tag trigger.

**Peak windows and provider conditions switch a lane before they park it.** When the profile a lane was nominated to declares an open peak window, or a seat's bound provider is observed quota-exhausted or below its balance floor, and a later eligible profile in the preference chain supplies a valid available seat, the watch shared by the dispatch-owned and resident daemon compositions switches the affected seat for every session spawned after the switch: a running session receives one bounded-grace stop and restarts from preserved state on the substituted seat in the same branch and worktree, with no second session, one `dispatch.attempt/switched` event per switch under taxonomy v3, and additive bounded `seatSwitches` on the lane record; the seat returns to its bound provider between sessions, never mid-session. When no profile supplies a substitute, the invocation that owns the lane stops it with one bounded-grace stop, parks it with cause `peak-window` (until the window end), `quota-exhausted` (until the limit reset) or `balance-below-floor` (no expiry, no automatic resume, a classified stop naming the top-up), keeps its repository lease live through the pause, and resumes preserved state once the end or reset is observed with zero calls to the affected provider between park and resume — `dispatch status <ref>`, `lanes`, and `board` explain the switch or pause, and the invocation still returns one result at the end. The decision is recorded in [TDR-0103](../decisions/TDR-0103-lane-survives-provider-exhaustion-park-or-move.md). This holds on a harness that declares the terminate operation; a harness that declares none composes no watch, so its lanes run through a window and `lanes` reports `iteration-start-gating` for them even with pausing enabled. Nothing is lost or duplicated: the same session, branch, worktree, change folder, phases, and queue state survive, and a second dispatch of the work item stays refused. Two operator facts follow. A parked lane is **silent by design**, so activity-keyed stall detection (`pm-liveness.sh`, `deliver-ticket.sh`, `ceo-loop.sh`, and any probe with the same shape) must be relaxed or must exclude a parked lane before a lane is dispatched into a window, or the probe kills the waiting invocation and orphans the park. And a lane paused on purpose can be requested with `dispatch stop <ref> --cause peak-window --until <iso>`, which parks a running lane at the declared end only after a confirmed terminate; a lane that is not running is refused with nothing written. The pausing is on by default and only applies where a profile declares windows; `lane.disable-peak-pausing: true` restores admission-gating-only behaviour ([Provider Peak Pausing](../spec/features/feature-peak-pausing.md)).

### Pure-Writer Agents

The following delegated agents are pure writers: they produce their artifact and return with zero git operations, except `@acceptance-author`'s declared suite commit and step records. The orchestrator handles branch setup (if applicable) and commits:

- `@contract-author` (writes the change contract through the `contract` family; PM commits via the `commit` primitive)
- `@acceptance-author` (writes acceptance criteria and tests; the lifecycle pure-writer exception: commits its declared acceptance suite first with `jaiship commit <workItemRef> --from-phase <acceptance phase>` under the `acceptance-author` identity and records each declared phase step with `jaiship step done <workItemRef> <PH-nn-Snn> --role acceptance-author`, committing before `step done` and before any coder phase)
- `@doc-syncer` (writes docs; PM or `/sync-docs` invokes the `commit` primitive)
- `@reviewer` (local mode: writes review artifact; `/review` or `/review-deep` invokes the `commit` primitive)
- `@decision-advisor` (writes decision record; PM or `/write-decision` invokes the `commit` primitive)
- `@readiness-reviewer` (writes verdict; PM commits via the `commit` primitive)

### Traceability and History

- Commit history is phase-aligned: at least one commit per lifecycle phase in autonomous mode, one commit per manual command invocation.
- Each commit is produced by the `commit` primitive. A typed producer or caller supplies a `delivery.message.context.v1` context rendered through the message service's templates with no model call; a standalone commit derives its Conventional Commit message from the staged bundle and caller context.
- The PM commits `@readiness-reviewer` verdicts for DoR traceability.
- Decision records and doc-spec reconciliation each become a single `commit` primitive commit.

## Required Artifacts (per change)

Inside the change folder `doc/changes/YYYY-MM/YYYY-MM-DD--<workItemRef>--<slug>/`. A change has one contract; the specification, test plan and plan rows stay only for a change on the earlier shape:

| Artifact | Purpose | Mandatory |
|----------|---------|-----------|
| `chg-<workItemRef>-contract.yaml` | The change contract under `change.contract.v1`: goal, criteria, facts, decisions, proofs, work, flags, written only through the `contract` family | Yes |
| `chg-<workItemRef>-spec.md` | Earlier-shape canonical specification; read through the compatibility projection and never tool-written | Only for a change on the earlier shape |
| `chg-<workItemRef>-test-plan.md` | Earlier-shape test strategy and traceability to AC | Only for a change on the earlier shape |
| `chg-<workItemRef>-plan.yaml` | Earlier-shape machine-readable phased plan with declared per-phase scope; the plan source only when no contract exists | Only for a change on the earlier shape |
| `chg-<workItemRef>-plan.md` | Earlier-shape markdown plan; readable and classified `plan.format.legacy-markdown` | Only for a change on the earlier shape |
| `chg-<workItemRef>-pm-notes.yaml` | PM progress tracking, decisions, open questions (git-committed for traceability). Carries the top-level `branch` declaration — written when the change is opened, capped at 256 characters, read by `merge` at the delivery request's asserted head; a record whose declaration cannot be established refuses `merge.branch-unresolved` with one closed reason (`declaration-missing`, `declaration-unusable`, `declaration-disagrees`, `record-missing`, `record-invalid`, `record-unreadable`), and an already-merged convergence re-run needs no declaration | **Yes** |
| `chg-<workItemRef>-open-items.yaml` | The tool-written typed working state: open blockers, questions and owner gates, and decisions, written only through the `blockers` change arm, the `decisions` family and `state repair`; an absent file is verified-empty | No (created by the first typed command at revision 1, with a repository-relative staging scope; a `commit.*` refusal is reported as that code, never as `fallback.internal`) |
| `chg-<workItemRef>-notes.md` | Free-form notes, experiments, links | No |

**Optional artifacts (produced when warranted):**

| Artifact | Purpose | When |
|----------|---------|------|
| `doc/decisions/<TYPE>-<zeroPad4>-<slug>.md` | Decision record for a major decision arising during the change | When a hard-to-reverse, precedent-setting, or cross-component decision is needed (typically during specification or delivery) |

## Change Phases (PM-controlled)

Phases are ordered and gated. A phase is not complete unless its artifacts exist and are consistent.

**Key**: Phases can be reopened. If PM discovers incomplete work in a later phase (e.g., `dod_check` finds missing delivery tasks), PM reopens the relevant phase (`delivery`) and delegates to the appropriate agent.

```mermaid
flowchart TD
    subgraph "Artifact Creation"
        A[1. clarify_scope<br/>@pm] --> B[2. specification<br/>@contract-author]
        B --> C[3. test_planning<br/>@contract-author]
        C --> D[4. delivery_planning<br/>@contract-author]
        D --> E[5. dor_check<br/>@readiness-reviewer]
        W((Wait for Human))
        %% Decision consulting (optional, on demand during artifact creation)
        DA(("@decision-advisor<br/>optional"))
        DR[(doc/decisions/**)]
        B -.->|decision?| DA
        D -.->|decision?| DA
        DA -.->|decision record| DR
    end

    subgraph "Implementation"
        E -->|READY| F[6. delivery<br/>@coder]
        F --> G[7. system_spec_update<br/>@doc-syncer]
    end

    subgraph "Verification"
        G --> H[8. review_fix<br/>@reviewer]
        H --> I[9. quality_gates<br/>@runner]
        I --> J[10. dod_check<br/>@pm]
    end

    subgraph "Finalization"
        J --> K[11. pr_creation<br/>@pr-manager]
        K --> L((STOP<br/>Human Review))
    end

    %% Feedback loops - gaps discovered
    A -.->|gaps/questions| W
    W -.->|feedback received| A
    E -.->|NOT_READY: reopen goal/criteria| B
    E -.->|NOT_READY: reopen proofs| C
    E -.->|NOT_READY: reopen work| D
    C -.->|reopen goal/criteria gap| B
    D -.->|reopen goal/criteria gap| B
    D -.->|reopen proofs gap| C
    H -.->|remediation needed| F
    I -.->|fixes needed| F
    J -.->|gaps found| F
    J -.->|spec issues| B
```

**Legend**:
- Solid arrows: normal forward flow.
- Dashed arrows: feedback loops (state reopening when gaps are discovered).
- Dashed `decision?` edges: `@decision-advisor` is consulted on demand during artifact creation (0+ decisions per change); precedent-setting decisions become records under `doc/decisions/**`.
- Every phase-reopening (dashed feedback loop) triggers a PM `retro` note in `chg-<ref>-pm-notes.yaml` so each reopened gap becomes process learning.

### 1) clarify_scope

**Owner**: `@pm`

**Goal**: Fully understand the intention of the change and ensure all information is complete before proceeding. This phase aims to minimize late-discovered gaps that would require returning to earlier phases.

**Actions**:

- Read the ticket from the tracker (via MCP).
- **Review current system specification** (`doc/spec/**`) to understand existing behavior, contracts, and constraints relevant to this change.
- Cross-check ticket requirements against system specification:
  - Identify contradictions between requested changes and existing system behavior.
  - Identify dependencies on existing features or contracts.
  - Identify edge cases that may not be addressed in the ticket.
- Analyze requirements for completeness: acceptance criteria, constraints, dependencies, edge cases.
- **Verify milestone attachment before any artifact work** (prompt-authoritative; the `@pm` prompt governs):
  - The ticket must belong to an existing milestone. When it does, record the milestone title in `chg-<workItemRef>-pm-notes.yaml` under `milestone`.
  - When it does not, ask the human a question naming the milestone you propose and **STOP**. Artifact phases do not begin until the attachment exists; a capture-exempt ticket is still unattached for delivery.
  - Never create a milestone autonomously; propose it exactly as you would propose a ticket. The full operating rule is in the [milestone-management guide](milestone-management.md).
- Identify any gaps, contradictions, or missing key information.
- If issues are found:
  1. Add a comment to the ticket with specific questions (referencing system spec where relevant).
  2. Assign the ticket back to the human owner.
  3. **STOP and wait** for human feedback.
  4. Resume only after feedback is provided.
- Record all open questions, assumptions, and clarifications in `chg-<workItemRef>-pm-notes.yaml`.

**Outcome**: Requirements are complete, unambiguous, and consistent with the current system specification — ready to write the contract, OR ticket is assigned back to human with questions.

**Exit criteria**:

- No blocking open questions remain (all answered by human).
- Requirements are consistent with current system specification.
- Ticket is attached to a milestone, and the milestone title is recorded in PM notes under `milestone`.
- PM notes updated with assumptions, clarifications, and relevant system spec references.
- Ticket is assigned to PM (not waiting on human).

### 2) specification

**Owner**: `@pm` delegates to `@contract-author` (or the PM writes a light card under the rule below)

**Goal**: Write the contract's goal, criteria, facts and decisions.

**Actions**:

- `@pm` proposes the flags first: `contract classify <workItemRef> --paths <the ticket's named paths> --role pm` is a read that writes nothing and prints each proposed flag with the surface-map pattern, the delivered change or the coverage fact that proposed it, plus the `--confirm` and `--remove` command for each. The proposal reads the repository's surface map at the merge base, never the change's own tree.
- `@pm` confirms the PM flags with `contract classify <workItemRef> --confirm <flags> --role pm`. The PM's four flags (`contract`, `environment-bound`, `first-of-a-kind`, `thin-coverage`) confirm with `--role pm` and are removed only with a `VFACT-`; the owner's four (`security`, `data`, `irreversible`, `protected-path`) are confirmed only with `--role owner` and removed only after the owner's answer to a gate, recorded with `blockers answer <workItemRef> <item-ref> --flag <flag>`. A `--role pm` confirm of an owner-only flag is refused before any write. A change that touches the map or a protected path is itself the owner's gate. The classify carries `--paths` at intake and reads the change's diff at the merge base at review, so the same propose read answers both moments.
- **Owner gates are materialized and signed by the owner before completion.** A change touching protected paths or protected/irreversible surfaces has its owner gates materialized with `blockers sync <workItemRef>` and signed by the owner with `blockers answer <workItemRef> <item-ref> --flag <flag>`; the `irreversible` sign-off includes the rollback plan add-on, and no owner signature is recorded for this change yet (GH-526).
- **The contract write-time invariant gate.** Every contract write (`contract set`, `contract add`, `contract revise` and `contract path-sync`) runs one shared pure validator before commit: it refuses a `PH-00` phase id `change.schema.invalid` at `work.phases[i].id` naming the `PH-01` convention (identifiers start at `PH-01`), a bare directory path lacking a trailing slash `change.schema.invalid` at its path field naming the trailing slash, a phase title failing the verb-phrase grammar or the derived 72-code-unit phase commit-subject bound `change.phase.title.invalid` at `work.phases[i].title` (maximum title length `68 - type.length - changeRef.length` UTF-16 code units: 57 for `chore` at ref `GH-526`, 59 for `fix`, 58 for `feat`; `commitTypeForPhase` returns `chore` for `PH-nn`), and a projected plan-validation error `change.schema.invalid` at the named plan field. Every refusal writes zero bytes, appends no event and creates no commit; mechanical defects therefore fail at write time rather than in readiness review or mid-delivery `lint change`.
- **The write-time impact scan.** For `contract set` and `contract revise` only, a second hook after the invariant gate evaluates declared source paths through `impactInputOf(document)` against the narrowed derivation (only locally declared exported symbols and three-or-more-segment dotted contractual-code literals, including generator declarations; local names, comments, prose, arbitrary strings or keys and re-export barrels are never identifiers), suppresses any identifier matching more than three corpus files (three-file ubiquity cutoff, bounding false positives without live corpus-count or exact-pin-total claims), reads declared source paths without the 256 KiB cap, and collects references from the bounded offline reverse index over `tests/**` and `doc/**` excluding `doc/changes/**`, `doc/decisions/**`, `doc/inception/**` and `doc/planning/**` except `doc/planning/oss-tooling/**`, with corpus files bounded at 5000 files and 256 KiB per file. An undeclared and unanswered pin refuses `change.impact.undeclared` with field the pinning path and detail from the shared `impactPinDetail(pin)` helper naming the declared source path and linking identifier, with zero bytes, no event and no commit. A pin is declared by a path in any effective phase or step work path, any `proofs.tests` path or (for documents) `goal.docs`, and answered by a closed `work.impactAnswers` `{ path, reason }` entry with a one-line path and a trimmed non-empty one-line reason with no leading or trailing whitespace (empty, whitespace-only, leading/trailing-whitespace or multi-line reasons are `change.schema.invalid` at `work.impactAnswers[i].reason`). `contract add`, `add-batch`, `classify`, `path-sync` and `state migrate` do not run the impact refusal, and lint change and preflight still check every stored contract, sharing `impactInputOf`/`impactPinDetail` and one answer type aliased `ContractImpactAnswer`/`ImpactAnswer` plus `impactBoundsDetail`; lazily derived `ImpactScanDiagnostics` truncation and sorted oversized corpus skips are reported as the non-gating `change.impact.bounded` lint warning and rendered in the preflight `impact` check detail through `impactBoundsDetail`.
- **Light-card rule**: the PM writes the card itself — `contract set <workItemRef> --from-file <card> --role contract-author` — only when the ticket carries a typed block or a complete diagnosis and the change is expected to fit one phase. Every other change goes to `@contract-author`.
- `@pm` delegates to `@contract-author` with `workItemRef` and the planning summary. The author writes the contract through `contract set <workItemRef> --from-file <form> --role contract-author`, or appends and revises with `contract add` and `contract revise`.
- **Major decisions**: If the contract surfaces a hard-to-reverse, precedent-setting, or cross-component decision, delegate to `@decision-advisor` to produce a decision record (`doc/decisions/<TYPE>-<zeroPad4>-<slug>.md`) before proceeding, and record it as a `DEC-` in the contract.
- **Minor decisions**: For routine/reversible choices (R0/R1), consult `@decision-advisor` for quick sparring even if no record is produced.

**Outcome**: A contract whose goal, criteria, facts and decisions are written and whose flags are classified.

**Exit criteria**:

- `chg-<workItemRef>-contract.yaml` exists and its goal, criteria and facts sections are committed.
- Every criterion is an example, a property or a table with vectors.

### 3) test_planning

**Owner**: `@pm` delegates to `@contract-author`; `@acceptance-author` writes acceptance tests when the `security` or `data` flag is set

**Goal**: Give every criterion an obligation, and write the acceptance tests before the coder starts where the flags require them.

**Actions**:

- `@pm` delegates to `@contract-author` with `workItemRef`. The author writes the contract's `proofs` section: one `PROOF-` per criterion naming its `observable`, `predicate`, `method` (`test`, `command` or `manual`), `notProven`, `expectedOnBase` (`red`, `green` or `unknown`) and `requiredForMerge`, with the method-matching test or command slot (and optional command `mirrors`) and the test identifiers it resolves to. A bare test reference or a missing field is refused at write, `lint change` and `preflight` naming the field and identifier with zero bytes written and no event; the stored proof carries the obligation only, while recorded statuses, legs, watchlists, waivers and evidence stay out of the contract.
- When the change carries the `security` or `data` flag, the contract declares an acceptance-author phase with `executor: acceptance-author` ahead of every coder phase in phase-array order, `PH-<nn>` id order and transitive `dependsOn` order, and declares the acceptance test path; a late phase is refused `change.schema.invalid` naming the offending coder phase (`work.phases.<id>.executor` or `.dependsOn`). `@acceptance-author` writes the acceptance tests first, through `contract add --section criteria --role acceptance-author` for the criteria it accepts and the test files it adds inside the declared acceptance test path, and records the acceptance base leg once with `obligation run <workItemRef> --leg base --scope acceptance` on the merge-base tree by digest with the change's test files added. The coder writes developer tests and implements, and never edits or commits a declared acceptance test path; a write or commit by any other identity is refused naming the path and identity. The acceptance-test-path declaration guard refuses a `security`/`data` contract whose acceptance proof test path no acceptance-author phase declares, or whose acceptance-author phase pins no acceptance test path in `proofs.tests`, with `change.schema.invalid` from contract write, `lint change` and `preflight` and `plan.schema.invalid` from plan validation. A contract note with `readBy: ["pm"]` carries the segmented dispatch order to the PM's mandatory `notes` bundle section, and `@acceptance-author` commits its declared acceptance suite first with `jaiship commit <workItemRef> --from-phase <acceptance phase>` under the `acceptance-author` identity before `step done` and before any coder phase, then records each declared step with `jaiship step done <workItemRef> <PH-nn-Snn> --role acceptance-author`.

**Outcome**: A contract in which every criterion has a guarded proof obligation, and the acceptance tests exist where the flags require them.

**Exit criteria**:

- Every criterion has at least one `proofs` entry; an unpinned criterion is `change.coverage.missing`, and every obligation passes the shared guard.
- Where the flags require them, the acceptance-author phase precedes every coder phase, the declared acceptance test path is populated and the acceptance base leg is recorded.

### 4) delivery_planning

**Owner**: `@pm` delegates to `@contract-author`

**Goal**: Write the contract's work section — the phases, steps, paths and verify commands — and pass the lint and the preflight.

**Actions**:

- `@pm` delegates to `@contract-author` with `workItemRef`. The author writes the `work` section through `contract revise <workItemRef> --reason <text> --from-file <form> --role contract-author`: `PH-` phases (starting at `PH-01`; `PH-00` is refused naming the `PH-01` convention), `PH-<nn>-S<nn>` steps, paths (a directory carries a trailing slash), verify commands, dependencies and, where declared, the `leases`, `weightClass` and `doneArtifacts` fields. The shared write-time invariant gate refuses invalid or over-long phase titles (`change.phase.title.invalid`), bare directory paths, `PH-00` and projected plan-validation errors before commit with zero bytes, no event and no commit; the phase title must satisfy the verb-phrase grammar and keep the derived phase commit subject (`commitTypeForPhase(phaseId)(<ref>): <lowerFirst(title)>`) within 72 UTF-16 code units, so the maximum title length is `68 - type.length - changeRef.length` code units (57 for `chore` at ref `GH-526`, 59 for `fix`, 58 for `feat`). Declaring a source path under `packages/`, `scripts/`, `schemas/` or `.opencode/` whose locally declared exported symbol or three-or-more-segment dotted contractual-code literal (present in at most three corpus files) is quoted by an existing test or document requires declaring the pinning path in effective work paths, `proofs.tests` or `goal.docs` or answering it not affected with a trimmed non-empty one-line reason (no leading or trailing whitespace) in the closed `work.impactAnswers` `{ path, reason }` field; otherwise `contract set` and `contract revise` refuse `change.impact.undeclared` with zero bytes, no event and no commit, the same scan reading declared sources without the 256 KiB cap over the bounded 5000-file/256 KiB corpus with hermetic bounded-scan properties rather than live corpus counts or exact pin totals.
- The author runs `lint change <workItemRef>` and `preflight <workItemRef>`. Both must exit `0` before any reader is invoked; a miss returns a deterministic mechanical `RFIND-` the author addresses through `contract revise`. Preflight runs the shared obligation guard (required fields, method-matching slot, at least one proof per criterion) and, on a `security` or `data` change, the acceptance-author phase-order guard; a malformed obligation is a `coverage` miss naming the obligation field and identifier, and a late acceptance phase fails `change.schema.invalid` naming the offending coder phase. The same run applies the acceptance-test-path declaration guard, failing `change.schema.invalid` naming the acceptance-author phase and the path when an acceptance proof test path is undeclared by every acceptance-author phase or no acceptance test path is pinned in `proofs.tests`. `lint change` step 4 reports an undeclared pin as `change.impact.undeclared` with the pinning file in field and the linking identifier in identifier (detail from `impactPinDetail`), and emits the non-gating `change.impact.bounded` warning at field `work` when `ImpactScanDiagnostics` reports corpus truncation at the 5000-file cap or sorted oversized skips; preflight runs its eighth `impact` check with miss category `impact` over the same scan (narrowed derivation including generators, three-file ubiquity cutoff, deterministic bounded scan, uncapped declared-source reads, bounded 5000-file/256 KiB corpus, same `impactInputOf`/`impactPinDetail`/`impactBoundsDetail` helpers and one answer type aliased `ContractImpactAnswer`/`ImpactAnswer`) and renders the same diagnostics in its check detail before any readiness reader runs; declaring the pin path or adding a `work.impactAnswers` entry with a trimmed non-empty reason clears both.
- The plan source is the contract's `work` section projected as the plan: `plan validate <workItemRef>` takes the artifact its answer names, which for a contract-only change is `chg-<workItemRef>-contract.yaml`. A change on the earlier shape writes `chg-<workItemRef>-plan.yaml` instead and validates it with `plan validate`.

**Outcome**: A contract with a phased work section whose citations, commands, gates, obligations and declared impact pins all pass the lint and the preflight.

**Exit criteria**:

- The contract's `work` section is committed and `lint change <workItemRef>` reports a pass.
- `preflight <workItemRef>` exits `0`; `plan validate <workItemRef>` reports `verdict=valid` with `readyForDevelopment=true`.

### 5) dor_check

**Owner**: `@pm` delegates to `@readiness-reviewer`

**Goal**: Adversarially critique the change's contract — or, for a change on the earlier shape, its specification, test plan and plan together — against the source ticket **and the existing system spec** (`doc/spec/**`) **before** any code is written — the Definition of Ready gate. Catch gaps, contradictions, and unstated assumptions when they are cheap to fix. The gate also verifies the contract names the system docs to update in `goal.docs` (`plan_doc_update_coverage`) and lists the affected paths per phase in `work` (`plan_code_area_coverage`), that the change is consistent with the existing system spec and quality docs (`system_spec_consistency`), and that a clear, testable Definition of Done is defined for this change (`dod_defined`). See [Definition of Ready](definition-of-ready.md).

**Actions**:

- This phase runs for a `flagged` or `phased` change. A `light` change runs no pre-code reading: its coder is its first reader (phase 6), and the bundle refuses a card that leaves a ticket check without an obligation.
- Confirm the `contract` state has completed with `workflow status <workItemRef>` before the gate; do not hand-edit timestamps.
- `@pm` delegates to `@readiness-reviewer` with `workItemRef`.
- `@readiness-reviewer` reproduces the ticket's reported behavior and facts before it judges — running the read-only commands the ticket cites that the command policy admits and recording what it could not reproduce as a gap — then critiques the contract vs the ticket under an adversarial stance and emits `READY` or `NOT_READY` (with per-facet findings and a suggested remediation target phase); a change on the earlier shape is critiqued as its three documents.
- **On `READY`**: record the verdict/iteration and complete `dor_check` in PM notes, then commit the verdict and notes transition before delivery.
- **On `NOT_READY`**: record the verdict/iteration, findings, reopened artifact-creation phase (`specification`, `test_planning`, or `delivery_planning`) — **never `delivery`** — remediation state, and retrospective note; commit that durable state with the verdict before re-delegating to the matching author agent. A further reading round is earned only by a round that carried a material finding: the reader requests the answer with `review rounds allowed <workItemRef> --reader pre-code-reader --round <n>` and the tool's ceiling decides; when the tool refuses another round, escalate to the human rather than looping.
- **On a surfaced decision needing human input**: STOP and wait.
- Hard gate by default; only an **explicit, recorded override** for a genuinely trivial change may bypass it (no silent skip). The override (`workItemRef`, triviality rationale, human approver, date) is recorded in `chg-<workItemRef>-pm-notes.yaml`.
- Change-scoped decisions go to change docs; system-wide or precedent-setting decisions go to decision records via `@decision-advisor`.

**Outcome**: A `READY` verdict (or a valid trivial override) recorded; the artifacts are validated as a consistent set against the ticket before delivery begins.

**Exit criteria**:

- `@readiness-reviewer` returns `READY` (or a valid trivial-change override is recorded).
- `workflow status <workItemRef>` reports the `pre_code_read` state, or `delivery` for a light change.

### 6) delivery

**Owner**: `@pm` delegates to `@coder`

**Goal**: Implement the change in code according to the plan.

**Actions**:

- `@pm` invokes `@coder` (via `/run-plan <workItemRef> execute all remaining phases no review`).
- On a `light` change the coder is the change's first reader: it starts from `context bundle <workItemRef> --for coder`, which carries the ticket and the card, and it stops on a refusal that names a ticket check no obligation covers — the card returns to its author.
- `@coder` executes all plan phases, handing a phase whose `executor` is not `coder` to that executor (`@doc-syncer` for a document in `docs:`, `@acceptance-author` when `security` or `data` is active) and waiting for its report. It writes developer tests and implements, and never edits or commits a declared acceptance test path — the acceptance author writes those and a coder write or commit touching one is refused naming the path. On a `security` or `data` change `step done` refuses a coder-phase step while any step of a preceding acceptance-author phase is open (naming the acceptance-author phase and the open step) and `commit` refuses a non-acceptance-author commit with `commit.atomic-abort` naming the acceptance-author phase while it records no done step; the acceptance author commits its declared acceptance suite first with `jaiship commit <workItemRef> --from-phase <acceptance phase>` under the `acceptance-author` identity before `step done`, then records each declared step with `jaiship step done <workItemRef> <PH-nn-Snn> --role acceptance-author`.
- For every criterion, `@coder` runs the candidate obligation leg (`obligation run <workItemRef> --leg candidate [--id PROOF-<nn>]`) under the command policy and reads the recorded status, counts, tree, duration, environment fingerprint and evidence reference with `evidence show|get|list`. The closed statuses are `PASS`, `FAIL`, `ERROR`, `FLAKY`, `SKIPPED`, `NOT_APPLICABLE`, `STALE` and `WAIVED`; only `assertion-failure` is a red (red kinds `assertion-failure`, `missing-symbol`, `unresolved-import`, `harness-error`, `environment`), a retry keeps earlier failures (`FLAKY`, never `PASS`), a missing or expired body is reported absent and never green, and only a fresh `PASS` on the merge candidate is reported `PASSED`. Mutation and removal checks belong to `@reviewer` through `obligation mutate`.
- `@coder` delegates to:
  - `@designer` for UI/UX work
  - `@decision-advisor` for decisions (any type)
  - the `commit` primitive (or thin `@committer`) for checkpointing progress
  - `@runner` for heavy command execution (full builds, full test suites)
- A phase commit is derived with `commit --from-phase <id>`, which renders a `commit.phase` context through the `commit.phase.v1` template with no model call: the subject is `<type>(commit): <phase title with its first character lowercased>` (the stored contract `changeType` when known, otherwise the skeleton's type), truncated at a word boundary at 72 characters, while the stored phase title stays capitalized. The contract write-time gate bounds the phase title so the derived subject stays within 72 UTF-16 code units, and `commitTypeForPhase(phaseId)` returns `chore` for `PH-nn`, which satisfies the repository's conventional-commit `subject-case` rule. The body opens with the full title, lists the criterion identifiers and landed step identifiers, then the handover `done` and `deviation` evidence lines when present; `Refs`, `Phase`, `Areas` and `Generated-by` are the trailers, and the telemetry records the template id, template version and context hash.
- When delivery needs a newly touched file added to a phase's declared paths, `@coder` reconciles that phase through `jaiship contract path-sync <workItemRef> --from-file <form> --role coder` instead of re-authoring: one existing phase id with `add` and `remove` lists of compact path entries, each list bounded to 32 entries per invocation; the write updates only that phase's declared paths (removing an exact removed path from that phase's steps too), bumps the revision, keeps every identifier, writes only paths (no flags or classifications), appends one `contract.written` event with `throughCommand: "path-sync"` and the declared payload key set, and lands one replay-safe commit through the delivered transaction with `generatedBy: contract path-sync@0.1.0`, which production and harness `lint change` provenance recognize without an override. Declared-path overlap, `queue plan --overlap`, dispatch lane admission, `lint change` and surface-map classification read the same stored work paths; a newly touched flagged or protected path still requires the normal `contract classify` or owner gate, and no automatic declaration policy is added. When the only failing gate is the stale path list, `@coder` or `@contract-author` runs the mutually exclusive `jaiship contract path-sync <workItemRef> --from-diff --role coder` (or `--role contract-author`) forms: it triggers only when the latest recorded `change.lint.v1` `gate.outcome` for the current HEAD has `paths` as its only non-passing gate (a verdict outside `pass` and `skipped`, counting `skipped` as passing) with reason `change.paths.unmodified` or `change.paths.out-of-scope`, with no live surface-map finding and no impact pin surviving reconciliation on the reconciled draft (adding the pinning path in the diff clears its pin), removes each unmodified declared write path from every phase and exact step path that declares it regardless of phase completion while every phase retains at least one effective declared path (emptying is judged on the net reconciled phase result after additions attributed to the phase, so a replacement path added in the same diff prevents the refusal, and a removal that would still leave a phase with no effective declared path refuses whole `change.schema.invalid` at field `paths` naming the phase and the `--from-file` form and instructing the caller to include the replacement add path in the same form, so a phase never empties; a mid-delivery run also strips later phases' not-yet-modified declared paths while every phase retains at least one effective declared path), attributes each out-of-scope diff path outside the change folder (a deleted path stored with `edit: delete`) to the phase of the newest commit touching it within a bounded 20-commit newest-first per-path walk that reads each path through a literal pathspec (`:(literal)<path>`) so glob metacharacters match only that exact path and skips commits carrying a `Contract-Revision` trailer and trailerless commits (reading `Phase:` or `Step:` trailers when the phase exists, else the last declared phase), refuses whole a declared write path the diff deleted or renamed naming the `--from-file` remove or revise action with replacement-add guidance (include the replacement add path in the same `--from-file` form when removing a phase's last path) (`jaiship contract path-sync <workItemRef> --from-file --role coder`), refuses a modified `change.map.protected` path whole and never adds it, leaves criteria, proofs and phases unchanged with only declared paths differing, and records one revision and one `contract.written` event with reason naming every moved path and target phase, `generatedBy: contract path-sync@0.1.0`, one commit and head-derived same-head replay (a retry after the commit moved HEAD is refused stale, naming `jaiship lint change <workItemRef>`); `--from-file` keeps its 32-entry bound, roles and refusals.
- Add the delivery's changeset before the first gate run, so the pre-check passes and the battery is not spent on a missing changeset.
- At delivery completion, `workflow next <workItemRef>` runs the repository's static checks before review through the production default runner: the default set is `pnpm lint`, `pnpm format:check`, `pnpm check:boundaries` and new-code naming (`bun run scripts/checks/new-code-naming.ts`), or the ordered subset the contract cites in `work.staticChecks` from those same four cheap checks, sharing a 180 000 ms total budget. The default runner starts each check in its own process group and kills that group at the deadline (SIGTERM, then SIGKILL), so the 180 000 ms budget bounds a real check, and an exhausted budget before a check starts refuses naming the budget exhaustion with no output tail. The production default runner is the adapters host seam `createHostSpawnTreeRunner` in `packages/adapters/src/host/index.ts` beside `createHostSpawnRunner`; it forwards `SIGINT`, `SIGTERM` and `SIGHUP` received by the CLI process to the check process group and keeps the `SIGKILL` escalation timer referenced until it fires. A failure or timeout stops the lane before review with `verify.gates.failed` naming the check, the failing file when reported and a redacted output tail of at most 512 characters, appends no completion event, and routes the refusal back to `@coder` to fix and re-run `workflow next`; an absent static-check runner seam fails closed with `verify.gates.unavailable`. The failing file is read only from the first error-severity diagnostic across the recorded Biome lint, Biome format, depcruise and `FAIL <rule>:` shapes (Biome warnings and infos are skipped and absolute, parent-relative and redacted paths are skipped), and the tail is the bounded excerpt of that error diagnostic's own block when one is reported. A clean set appends only the delivery completion event and never runs `pnpm check` or a whole-repository `bun test`; the full battery and the quality gates phase stay after review unchanged.

**Outcome**: All implementation phases in the plan are complete with code changes committed.

**Exit criteria**:

- Implementation phases declared in the plan are complete with evidence (commits, tests, logs).
- All implementation phases declared in the plan are complete with evidence.

### 7) system_spec_update

**Owner**: `@pm` delegates to `@doc-syncer`

**Goal**: Ensure repo-level system specs/docs reflect the new truth.

**Actions**:

- `@pm` invokes `@doc-syncer` with `workItemRef`.
- `@doc-syncer` reconciles all affected current-truth documentation in scope: `doc/00-index.md`, `doc/guides/**`, `doc/overview/**`, `doc/spec/**`, `doc/contracts/**`, `doc/domain/**`, `doc/quality/**`, `doc/ops/**`, `doc/diagrams/**`, and `doc/decisions/**`.
- `@pm` inspects the report and re-runs `@doc-syncer` with explicit residual gaps until none remain. Only then does the `delivery` state record its completion through `workflow next <workItemRef>` when its guard passes, which lands the docs and the completion in one commit.
- Missing/stale/incomplete docs are resolved in-change (reconcile existing docs or create missing docs when the change introduces/exposes an enduring concept).
- Feature-spec coverage remains part of phase 7: when a modified feature area warrants `doc/spec/features/feature-<slug>.md` and none exists, `@doc-syncer` authors the missing first spec in-change; existing specs are reconciled, not re-authored.
- Documentation gaps are resolved as doc artifacts in the same change; no tracker ticket is created for documentation coverage handoff.

**Outcome**: Current-truth docs are complete, accurate, and consistent with the implementation.

**Exit criteria**:

- Updated/created docs are committed.
- No discrepancies between implementation and current-truth docs.
- No unresolved documentation gaps remain from phase 7 output.

### 8) review_fix

**Owner**: `@pm` delegates to `@reviewer`, then `@coder` for fixes

**Goal**: Ensure the implementation matches the spec and plan.

**Actions**:

- `@pm` invokes `@reviewer` with `workItemRef`.
- Review starts only after the delivery completion's static checks are clean: a `verify.gates.failed` or `verify.gates.unavailable` refusal at delivery completion keeps the fold in `delivery` and routes back to `@coder`.
- `@reviewer` reproduces the change locally, runs `obligation run <workItemRef> --leg candidate` where the recorded status needs to be observed, reads recorded statuses and evidence references with `evidence show|get|list`, and requests a mutation or removal check through `obligation mutate <workItemRef> --id PROOF-<nn> [--fault-set <name>] --role reviewer` or `obligation mutate <workItemRef> --id PROOF-<nn> --removal --role reviewer` where a proof needs it; a survived mutation is a material `coverage` finding, and the source tree, the contract and the capsule stay unchanged apart from the audit event. It reads the watchlist touches for the diff (test file, relative imports, test configuration, CI workflow, command path tokens), reports an owner gate for a CI-workflow or test-configuration touch and never clears it, audits code vs. spec/plan, checks test coverage, and identifies gaps.
- Every finding is a `review finding` event with a category and a materiality. A material finding in `design`, `contract`, `security` or `data` names the flag it earns, that flag's add-ons and the `contract classify` command, and the PM applies it through that command with the role it names; a material `code` finding on a surface the contract does not flag is reported as a `process` finding. A `useful` or `cosmetic` finding, and a severity word alone, names no escalation.
- A non-material finding (useful or cosmetic) is settled without a contract revision or a code change: the PM accepts it with `jaiship review finding accept <workItemRef> <RFIND-nn> --by pm --reason <text> --expires <YYYY-MM-DD>` or the raiser withdraws it, and only a material finding earns a contract revision or a reopen.
- A further review round is earned only by a round that carried a material finding, and the reviewer requests it with `review rounds allowed <workItemRef> --reader reviewer --round <n>` before it starts. A second reviewer seat joins round 1 only for a change flagged `security`, on a model class different from the first seat's.
- After every result, `@pm` records the review iteration and verdict in a pm-notes `notes:` entry before `workflow next` records the review state's completion.
- On `Status=PASS`, PM runs `workflow next <workItemRef>` so the `review` completion lands before the next state.
- If reviewer returns `Status=FAIL` or adds remediation tasks for a material finding:
  - A remediation phase is added to the plan source: `@contract-author` writes it into the contract's `work` section through `contract revise`, or, for a change on the earlier shape, it is appended to `chg-<workItemRef>-plan.yaml` (`chg-<workItemRef>-plan.md` stays readable through the classified transition).
  - PM records findings, remediation/reopen state, and a retrospective note, then commits that durable state before invoking `@coder` (via `/run-plan <workItemRef> execute all remaining phases no review`).
  - Re-run `@reviewer` until `Status=PASS`.

**Outcome**: All review findings addressed; implementation verified against spec.

**Exit criteria**:

- `@reviewer` returns `Status=PASS`.
- No open remediation items remain in the plan.

### 9) quality_gates

**Owner**: `@pm` delegates to `@runner`, then `@fixer` if needed

**Goal**: Ensure builds/tests and repo conventions pass.

**Actions**:

- `@pm` delegates the delivery quality-gates battery to `@runner`, which runs `verify gates <workItemRef> --quality-gates`: `verify gates <workItemRef> --quality-gates` runs the full battery on every record (the ordered declared `scripts.check` steps under one resolved bound, with a single-spawn fallback when no flat chain is derivable or a segment carries shell syntax the shell-less spawner cannot reproduce), prints the effective bound (`boundMs=<n> origin=<configured|adaptive|default>`) and `elapsedMs=<n>` with the finished steps, and appends one `delivery.quality-gates.v1` outcome with the declared local suite set and additive `elapsedMs` and `steps` on the `gate.outcome` payload, and no merge record. The bound resolves from the declared `verify.quality-gates-bound-ms` key (positive integer up to the 2 147 483 647 ms timer ceiling) or, when absent, `max(3600000, ceil(2.5 * median(last five green verdict-pass non-timed-out recorded host durations)))` with the 3 600 000 ms floor (adaptive clamped to the timer ceiling); the host-local `<projectStateRoot>/quality-gates-runs.jsonl` store records each run's `elapsedMs`, `timedOut` and computed `verdict`, and failed, timed-out and legacy verdict-less runs are excluded from the sample. A non-green or timed-out run has no data, reports `verify.gates.failed` at exit 1 with `boundMs`, `boundOrigin`, `elapsedMs` and the finished steps in its error detail, and keeps the gate identity and reason vocabulary unchanged; a repeated same-verdict run at an unchanged head appends no second `gate.outcome` event (a later different verdict at that head supersedes and appends), while a repeated timed-out run still reports elapsed and steps and appends its host-local run record. `workflow next` completes `gates` only over that recorded outcome. One green full quality-gates record is required before the pull request. The merge transaction still requires its own fresh full `delivery.merge.gates.v1` battery; the lifecycle outcome is never presented as that battery. The lifecycle recorder caps concurrent batteries on a host root under `verify.max-concurrent-gate-batteries` (integer >= 1, shipped default 2; absent or partial `verify` declaration resolves to 2, and an invalid value is refused `config.value.invalid` at that key before any slot acquisition or aggregate start): a per-directory exclusive `.lock` file serializes stale reaping, claiming and release across recorder processes, recording the owner pid and a token, waiting up to 30 s to acquire, and stealing a lock whose owner pid is dead or an unparseable lock older than 5 s through a verified atomic-rename swap that compares the observed lock content and restores a fresher lock; it admits a run by claiming one numbered slot file `slot-01` to `slot-<limit>` under `<hostRoot>/gate-battery-slots/` under the resolved host root with an exclusive create that is itself the admission, so there is no count-then-claim race; an `EEXIST` moves to the next numbered slot; its holder `{ changeRef, pid, acquiredAt }` is published through a temporary file and atomic rename, so a written holder is complete and visible in the `heldBy` holder list and the waiting line; each acquisition first reaps stale dead-pid holder records while a live holder pid is never reaped, and reaps a corrupt or empty holder file only after a 30 s grace (30 000 ms); release removes the claimed slot file in a `finally` on every aggregate outcome, and a lock failure or slot-store read or write failure refuses `verify.gates.unavailable` before the aggregate runs and appends no `gate.outcome`. When the configured limit of live holders is reached, the recorder emits one waiting line naming the limit and the holder lane change refs within 1 s (`GATE_BATTERY_WAIT_LINE_BOUND_MS` 1000), polls no faster than 5000 ms (`GATE_BATTERY_POLL_INTERVAL_MS`), and records `waitSeconds` as the optional sixth wait-record key on its `gate.outcome` payload while the five provenance keys stay unchanged. The merge battery, the `--head` read, `verify gate-run` including `--tier full`, a direct `pnpm check` and green-outcome reuse are uncoordinated and unchanged, so the limit is a recorder limit and not a host-wide guarantee. The orchestrator delegates every gate run to `@runner` and starts none itself; `@runner` is the role that starts a gate battery, while the CI-only `verify gates <workItemRef> --head <sha>` read remains a read, not a battery. A battery-starting `verify gates` call is guarded per lane by the unrecorded-battery marker at `<roots.projectRoot>/gate-batteries/<changeRef>.json`, refusing a second call for the same lane with `verify.gates.unavailable` before starting a battery ([Verify Gates](../spec/features/feature-verify-gates.md#per-lane-in-flight-gate-battery-guard)).
- The quality-gates `pnpm test` step reaches the battery wrapper default `--parallel=2` (`DEFAULT_TEST_PARALLEL_WORKERS = 2`) with no caller flags through the unchanged `package.json` `scripts.test` and twenty-one-step `scripts.check` chain; a caller `--parallel` or `--parallel=<n>` replaces the default once. The final serial wall-clock child stays `bun test --max-concurrency=1` over the `WALL_CLOCK_BUDGET_SUITES` (`tests/conformance/dispatch/dispatch-parity-battery.test.ts`) with timing flags and no `--parallel`, the two transferred latency suites in `DEDICATED_CI_ONLY_SUITES` are excluded from every local child through repeated `--path-ignore-patterns` occurrences, filtered out of `run-affected` and run only in the dedicated `ts-wall-clock-budgets` CI job, so `ts-test`/`pnpm test` does not run them, while the three contention-sensitive live-tree reader suites in `PARALLEL_ISOLATED_SUITES` (`tests/checks/forbidden-literals.test.ts`, `tests/checks/privacy-release.test.ts`, `tests/checks/namespace-gate-binding.test.ts`) run in a dedicated serial `--max-concurrency=1` child after the main child and before the final child, excluded from the main child via repeated `--path-ignore-patterns` and existence-checked, never removed or skipped (explicit-target invocation runs only requested targets and only declared isolated suites among them, with no unrelated isolated suites injected). `--changed`, `--shard`, `--filter`, `--passWithNoTests`, `--bail` and wrapper-owned timing flags are refused before spawn; full suite breadth, timing report, `--update-timings`, truncation, budget target and affected selection stay unchanged; duplicate test registration is removed by moving shared helpers from `*.test` modules into non-test `*-support.ts` modules without dropping tests (never `--no-isolate` or runtime filtering); no new typed verify configuration key is added and `.jaiship/config.yaml`, `bunfig.toml` and `feature-config-layer.md` stay unchanged. The change's committed `benchmark.md` records the PH-03 measured default `--parallel=2` batteries at most 1,440 s against the same-head serial reference. TDR-0098's role is unchanged (GH-661): its text stays as recorded, its timeout policy and two-phase serial-section mechanics remain authoritative for the kept local dispatch-parity suite and the per-test timeout policy, and the transferred membership of the two latency suites belongs to the dedicated `ts-wall-clock-budgets` CI job; amending or superseding TDR-0098 is a separate owner-accepted decision act outside this change. The repository CI job set is twenty-six jobs (nineteen TypeScript jobs and seven bash jobs) including the dedicated non-advisory `ubuntu-latest` job `ts-wall-clock-budgets` (display name `TS wall-clock latency budgets`) running the real TC-DAEMON-121 and TC-PROJ-037 latency suites directly, so `ts-test`/`pnpm test` runs neither latency suite, and the final serial child spawns only `WALL_CLOCK_BUDGET_SUITES`. GH-661 preserved coverage: every numeric latency budget, sample rule and harness timeout is unchanged (TC-DAEMON-121 cancellation 250 ms and stop 1 000 ms over five samples under a 60 000 ms timeout; TC-PROJ-037 p95 500 ms text/json, 4 000 ms 200-entry and 10 ms maintenance over ten samples under a 120 000 ms timeout), and dispatch parity (TC-PARITY-001..005 with their two 60 000 ms timeouts and 30 000 ms guards), TC-WATCHDOG-060 (30 000 ms guards) and deterministic daemon cancellation and durable release semantics remain in the local battery. Release and rollback (GH-661): released on the next `main-tools` build with no feature flag, migration, schema, state or published-content change; rolling back reverts the change commits (the `ci.yml` dedicated job, topology and pin edits, `WALL_CLOCK_BUDGET_SUITES`/`DEDICATED_CI_ONLY_SUITES` wiring and pins, docs and the changeset) restoring prior wiring while keeping local coverage.
- **Required CI fan-in posture (GH-665, branch decision (b)).** The baseline twenty-six-job CI set (nineteen TypeScript jobs and seven bash jobs) is retained: no `ts-fan-in` job exists in `.github/workflows/ci.yml`, `TS aggregate check` remains the authoritative aggregate, the verify suite-map mirror stays `TS aggregate check`, and the `ci-bindingness` allowance is reverted so every `if: always()` on `ts-*` jobs is refused while the fan-in negative workflow fixtures remain test-only fixtures refused by `ci-bindingness`. The committed `CI_OPERATION_COVERAGE` matrix in `scripts/checks/ci-topology.ts` now maps seventy-three operations — all twenty-one local aggregate steps, every unique operation of the baseline CI jobs, and the seven mapped setup operations (`pnpm-install`, `git-fetch-main-tools`, `git-fetch-corpus-baseline`, `fresh-clone-checkout`, `plugin-chmod`, `install-jq` and `node-version-record`) with their declared duplicate occurrences — to exactly one authoritative execution with declared retained-baseline-duplicate occurrences; `coverageViolations` enumerates every live workflow run step so an operation absent from the matrix, including a duplicated setup operation, fails by name with a planted unmapped live-operation fixture, and the committed `BRANCH_A_REPLACEMENTS` declaration enumerates the exact branch (a) duplicate-line replacements without applying them. The shadow-versus-authoritative comparison is recorded from real public Actions runs at the evaluated SHA `a5a6f3dd8d2a3a0f7c2af4762aa99075a5dc35aa` (push 51647807170 and pull_request 51652380804) and the post-change retained-baseline run 51656419585 at `44693f2aeb07689a359023bccbbb29cd02b713d9` in `doc/changes/2026-12/2026-12-24--GH-665--required-ci-fan-in/ci-fan-in-evidence.md`: 24 of 26 jobs succeeded, `TS tests` and `TS aggregate check` failed only on the missing-changeset precondition, the aggregate aborted at `changeset-precheck` leaving the remaining local steps unreached, so per-operation equivalence was not demonstrated; the gap is the missing release changeset (added by this change) and the reason is that branch (a) is permitted only on demonstrated equivalent coverage. Timings are reported as two separate metrics: runner-minutes (sum of job durations, with queue and run minutes where available) and elapsed critical path (workflow start to finish including queue time), comparing the shadow 27-job revision as baseline with the post-change retained-baseline 26-job run and disclosing that the pair is not a like-for-like job-count baseline. The change makes no branch-protection edit, adds no advisory or skipped job, no new checker script under `scripts/checks/` and no second gate cache, and keeps the twenty-one-step local `pnpm check` chain byte-unchanged with every baseline job identity and unique check preserved. Rollback reverts the change commits restoring the workflow, topology pins, suite map, docs and changeset with no schema, state or data migration; the irreversible surface is confirmed active (owner commit fda81101e) with owner sign-off retained as an owner gate at blockers sync/DoD.
- A dispatch lane stopped at the `gates` state on a recorded environmental gate stop is re-admitted by the engine under the two-re-admission bound (at most twice) (TDR-0097): a clean session exit stays terminal except a recorded environmental gate stop; the gate-stop reference instant captured from the injected clock before every harness call, spawn or resume binds a failed quality-gates `RecordedGateOutcome` selected through `recordedGateOutcomeOf` at the lane head after that instant; an environmental stop records the active stop record with `stopCause` and `parkReason` `environmental` or `non-environmental` (no `parked:` prefix, separate from `QueueParkedReason` and queue `parked:<cause>` grammar), `eligibleAt` and `readmissionCount`, waits while the eligible-at condition does not hold — host load at or above `lane.environmental-load-threshold` (default 4) and `lane.environmental-cool-down` (default 300000 ms) unelapsed — and re-admits when host load is strictly below the threshold or the cool-down is elapsed; the production host-load reader supplies the absolute 1-minute load average from `node:os.loadavg()[0]`; a third environmental stop publishes one typed blocker question instead of a third re-admission, a non-environmental stop stays terminal with no `eligibleAt`, and a re-admission is not a restart (no `economics.restart`, no restart ordinal, not bound by `lane.restart-budget`); `dispatch status` exposes the additive `gateStop` fact; the measured reach is 15 timed-out versus 7 failed on 2026-12-17 and 0 versus 8 on 2026-12-18, so a load-induced aggregate-check-failed waits for a prompt.
- The quality-gates surface absorbs the #93 test-execution evidence gate: with the execution-evidence reader composed, green requires the aggregate command to exit zero without timing out, parsable test-execution counts showing at least one executed test, selected not greater than executed, zero failed, and every `requiredForMerge` obligation to be a fresh `PASS` on the current merge candidate with an available vault evidence body. Zero executed, fewer executed than selected, a stale or missing body, an expired waiver or any other status (`FAIL`, `ERROR`, `FLAKY`, `SKIPPED`, `WAIVED`) refuses green; the reason names the obligation id and evidence reference, and the data carries `evidence` with `verdict`, `reason`, `references` and per-obligation `obligations`.
- `@pm` invokes `@runner` to run quality gates per repo conventions (build, test, lint, etc.).
- After a red record the fixer verifies with the affected selection `pnpm test:affected:run --base <the last green commit of the lane>` and does not add a whole-battery run of its own; the PM then takes one fresh full record. The last green commit of the lane is the head SHA of the latest green `delivery.quality-gates.v1` record read from the change's `events.jsonl` `gate.outcome` events (the latest `gate.outcome` event whose `gateSet` starts with `delivery.quality-gates.v1` and whose gates all report pass); when the lane has no green record yet, fall back to the merge base with the integration branch `main-tools` (named in `AGENTS.md`). A run executing nothing (`nothing selected`, e.g. `--base HEAD` after a committed fix) is never reported green; the full battery runs before claiming green.
- For battery-form test runs only, `@runner` writes the `.meta.json` record fields `selection`, `base` and `failOpenCondition`: `selection` is `affected` for `pnpm test:affected:run --base <ref>` (including a run that fails open to the whole battery) or `full` for an explicitly requested whole-battery run such as `pnpm test` / `pnpm check`, and is omitted for narrow single-suite test commands and non-test commands; `base` is the `--base <ref>` value when the affected selection ran; `failOpenCondition` names one of the five `FAIL_OPEN_CONDITIONS` when the affected selection fails open to the whole battery: `unplaced-path`, `absent-map`, `unparseable-map`, `unknown-version`, `unresolvable-base`. An unplaced path still runs the whole battery.
- The `@pm` gates-state conventions run (the `@pm invokes @runner` line in this `quality_gates` section and the `Delegate to @runner to run builds/tests/lint per repo conventions` instruction in `pm.md` step 8) is a second full run beside the PM's own `scripts.check` run inside `verify gates <workItemRef> --quality-gates`; a true one-run cap is recorded as out-of-scope follow-ups.
- `@pm` runs the branch-range commit-message lint `./scripts/lint-commit-range.sh --base <base>` over the change branch's own range. It mirrors the repository's commitlint configuration and reports one verdict: `PASS`, `FAIL`, `SKIP` (no commitlint configuration to mirror), or `ERROR`.
  - `FAIL`: `@coder` remediates the named commits in the mode the gate reports — `MODE: SURGICAL REWORD` for one or two offending commits, `MODE: CONDENSE-TO-ONE` for three or more — and the gate is re-run.
  - `ERROR`: the gate could not verify. Resolve the cause it names (fetch the base, install dependencies, pass a resolvable `--base`) and re-run.
- `@pm` records the passing verdict (outcome, commit count, offending count, mode, resolved binary and origin) as a pm-notes `notes:` entry.
- If failures occur:
  - `@pm` invokes `@fixer` to diagnose and fix.
  - Re-run quality gates until all pass.

**Outcome**: All required checks pass; logs/evidence captured.

**Exit criteria**:

- Build passes.
- Tests pass.
- Lint/format checks pass.
- Any other repo-specific quality gates pass.
- The change branch's range lint reports `PASS`, or `SKIP` for a repository that configures no commitlint, and the verdict is recorded in pm-notes. An unresolved `ERROR` verdict is never recorded as a pass and blocks phase completion.

### 10) dod_check

**Owner**: `@pm`

**Goal**: Confirm the change is actually done — final acceptance gate.

**Actions**:

- `@pm` performs a checklist review:
  - All lifecycle work completed (verify with `workflow status <workItemRef>` and `brief change <workItemRef>`, which report the fold over the change's capsule events; `verify change <workItemRef>` remains the read-only ledger check for a change whose pm-notes ledger is its recorded truth).
  - All plan-source phases complete (every phase of the contract's `work` section, or of a `chg-<workItemRef>-plan.yaml` on the earlier shape, has completion evidence in the phase ledger and PM notes).
  - All criteria satisfied (verify the contract's `criteria` and `proofs` with `contract show <workItemRef>`; a change on the earlier shape verifies against `chg-<workItemRef>-spec.md`). For a contract-era change, read `brief change <ref>`'s `definitionOfDone`: a criterion is proved only by a fresh `PASS` on the current merge candidate with an available vault evidence body and an attempted base leg, or by an authorized unexpired `WAIVED` exception; a `FAIL`, `ERROR`, `FLAKY`, `SKIPPED`, `STALE`, missing body or expired waiver leaves the obligation unproven with its id and reason, and an unattempted base leg is shown with its reason and never silently accepted. Read evidence status with `evidence show|get|list`; a missing or expired body is reported absent and never green.
  - Current-truth documentation is complete and up to date for the delivered change (phase 7 has no unresolved documentation gaps).
  - No pending TODOs without an explicit follow-up ticket.
  - Record any authorized obligation waiver through the blockers channel as an audited `gate.run` event: `blockers answer <workItemRef> PROOF-<nn> --waiver --reason <text> --expires <YYYY-MM-DD> --role <owner|pm|ceo>`. Only `owner`, `pm` and `ceo` may approve; `WAIVED` is never `PASS`, the waiver stays open until the end of its expiry date, and an expired waiver leaves the obligation unproven. Pin a vault body past its 90-day post-closeout retention with `evidence keep <workItemRef> <evidence-ref> --role pm|ceo`; `evidence put` is tool-only.
  - Every applicable owner add-on is cleared: run `blockers sync <workItemRef>` so each unmet owner-signable add-on is one typed owner gate, close it with `blockers answer <workItemRef> <item-ref> --flag <flag>`, and read the recorded signature through `brief change <workItemRef>`. The two owner-signable add-ons are the `protected-path` owner gate (applicable when the change touches the protected surface map) and the `irreversible` sign-off, which includes the rollback plan add-on; a change touching protected paths or protected/irreversible surfaces has its owner gates materialized and signed by the owner before completion, and no owner signature is recorded for this change yet (GH-526). The same `blockers sync` materializes each watchlist CI-workflow or test-configuration touch as an owner gate with no default (`watchlist:<category>:<path>`), cleared only by the owner's recorded answer; the reviewer reports it and the PM never signs for the owner. A flag confirmed after a committed preflight reopens it once through `workflow next`, with `reason flag-confirmed:<eventKey>` in the landing commit body; for that late preflight reopen the displayed token is `flag-confirmed:` plus the first 16 hex of the confirmation event key so the line stays at most 72 characters for a 64-hex key, while the full 64-hex confirmation event key derives the workflow-state event key and the append-once and replay behavior is unchanged.
  - `verify change <ref>` reports the declared variant's ledger as complete for a change whose pm-notes ledger is its recorded truth: `finished` with exit `0`. An incomplete or unverifiable ledger is a non-zero failure naming the missing required phases, and that change's finalization does not proceed until the gap is resolved or the phase is reopened. A capsule-era change's completion evidence is the workflow fold, and no composed command writes a second ledger for `verify change` to read. After `pr_creation` opens the PR/MR, `verify gates <ref>` evaluates the config-declared merge battery (by default lifecycle, CI on the pushed commit, push parity, owner labels, and squash preflight) and records the verification — it reads the invoking working tree, so under a worktree lane it runs in the lane's worktree; a fresh recorded verification is required before the merge transaction lands. A reported run also cites its suite breadth and the mirrored CI job (`data.suiteBreadth`/`data.mirrorsJob`), and a run whose declared local breadth is narrower than that CI job refuses at exit `1` with `verify.narrowed-scope` and records no fresh verification, so finalization cannot consume a narrow run as full green.
- The finalization order is: record the lifecycle quality-gates outcome at `quality_gates`, clear the owner add-ons at `dod_check`, open the PR/MR at `pr_creation`, then run the full `delivery.merge.gates.v1` battery and let the merge transaction consume only that fresh full verification. The `delivery.quality-gates.v1` outcome is never presented as the merge battery.
- Finalization is variant-aware. A `full` change requires the canonical eleven phases; an explicit `lite` change requires the pinned six (`clarify_scope`, `specification`, `delivery`, `quality_gates`, `dod_check`, `pr_creation`). Verification never infers LITE from omission, and a completed declared-variant ledger is necessary but not sufficient for merge: the merge battery evaluated by `verify gates` supplies the gate evidence, and the merge transaction consumes a fresh verification.
- **If any gap is found**: reopen the appropriate phase and delegate to the relevant agent.
  - Example: if a delivery plan phase is incomplete, reopen `delivery` and delegate to `@coder`.
  - Example: if docs are incomplete or stale, reopen `system_spec_update` and re-run `@doc-syncer` with explicit gaps.

**Outcome**: Full verification that the change meets the Definition of Done.

**Exit criteria**:

- DoD satisfied.
- `verify change <workItemRef>` reports all required phases completed for the declared variant.

### 11) pr_creation

**Owner**: `@pm` delegates to `@pr-manager`

**Goal**: Create the PR/MR and hand off to a human reviewer.

**Actions**:

- `@pm` runs `sync <workItemRef>` first: one bounded fetch of the base branch, one behind test, and one append-only merge of the fetched base only when the lane is behind and its one merge iteration is unspent. The answer carries `consumed` and `behind` ([sync reference page](../planning/oss-tooling/milestones/m4/commands/sync.md)).
- When that answer's `consumed` is `true` (the lane's `dispatch.lane-sync` family records a consumed iteration) and no PR/MR exists yet, `@pm` runs the evidence sequence in this order: the post-sync commit-range gate over the current range (`./scripts/lint-commit-range.sh --base <base>`), `push <workItemRef>` of the synced head, and one CI-only `verify gates <workItemRef> --head <sha>` read on the pushed head within `lane.ci-wait`. A `FAIL` or unresolved `ERROR` gate, a refused push, and a red, pending, or unknown CI each stop the phase with no PR/MR. When the answer is `up-to-date` with `consumed: false`, none of the three runs.
- `@pm` invokes `@pr-manager` to create or update the PR/MR. `@pr-manager` pushes a clean branch before any create or update, and that pre-PR push is unchanged; when a sync ran, it follows the synced-head push, so it is never the first remote write of a synced tail. `@pr-manager` reads the rendered text once with `jaiship message pr <ref> --json` and uses it verbatim: the title is `deliveryRequest.title`, and the body is the authored `deliveryRequest.description`, then `## Evidence` when recorded capsule evidence is supplied, `## Risk and rollback` when the contract declares risks, and one close line — `Closes #<n>` only when the contract declares `deliveryRequest.closes: true` and a pull request number is resolved, `Refs #<n>` when a number is resolved otherwise, or the `Refs: <ref>` trailer when none is. The title must equal `deliveryRequest.title` exactly: the merge primitive refuses a provider-asserted title that diverges after whitespace normalization with `merge.landing-metadata-divergent` and the reason `title-mismatch`, before any landing call. Only a contract written before this change declares no `deliveryRequest`, and only then is the title and body generated from the branch diff.
- `@pm` records the PR/MR URL as a pm-notes `notes:` entry, landed by the commit primitive.
- `@pm` assigns the ticket to a human reviewer in the tracker.
- `@pm` runs `workflow next <workItemRef>` so the tool records the `pr` completion when its guard passes and lands the completion commit.
- `@pm` runs `push <workItemRef>`: one non-force push of the change branch's head — the phase-completion commit just landed — to the checkout's configured push remote through the delivered push seam, followed by one durable `dispatch.lane-push` record. A refused push is a data-bearing answer at exit `1` with one closed cause; the lane does not retry, force, author a commit to make it succeed, or reopen a phase. The engine's ensure-push reconciles a pushable branch at the next classification ([push reference page](../planning/oss-tooling/milestones/m4/commands/push.md)).
- `@pm` runs `sync <workItemRef> --check`: it reports the newest sync record plus `behind` and invents no outcome; it fetches, merges, gates, pushes, and records nothing.
- `@pm` states the final message: the PR/MR URL, the push outcome, the sync outcome, and the CI decision label, naming the cause on a refusal and never claiming the branch is on the remote.
- **STOP**: Do not start another ticket automatically.

**Outcome**: PR/MR is ready for human review, the lane's last commit is on the remote (or the refusal is named with its cause), the lane's sync outcome and CI decision are named, and the ticket is assigned.

**Exit criteria**:

- PR/MR exists and is up to date, and was created only on a head that contains the fetched base.
- The PR/MR title equals the contract's `deliveryRequest.title` exactly, and its body equals the text `jaiship message pr <ref>` composes from the authored `deliveryRequest.description` with its evidence, risk and close-line sections; a divergent title is corrected before the merge, never regenerated.
- The `push <workItemRef>` answer is recorded (`pushed`), or a refusal is reported with its cause.
- The sync outcome and the CI decision label are named in the final message.
- Ticket is assigned to a human reviewer.
- `@pm` stops and waits for human approval and merge.

> **Mode A (autonomous CEO):** in autonomous mode, the `@ceo` agent is the
> merge authority. After `pr_creation`, the CEO verifies PM finalization (all
> 11 phases complete in `chg-<ref>-pm-notes.yaml`), then merges approved PRs
> through the `merge` primitive. The CEO **must merge, not yield** — a
> ready, approved, PM-finalized PR is merged, not deferred indefinitely. Note
> the per-ticket engine never merges: `deliver-ticket.sh` returns `pr-open`.
> See `.opencode/agents/ceo.md` for the autonomous delivery model, and
> [delivery-modes.md](delivery-modes.md) for the canonical modes guide and
> behavioral invariants (INV-DM-1..6).

---

## Phase Reopening

Phases are not strictly linear. If PM discovers incomplete work in a later phase, PM can reopen an earlier phase.

**Reopen-on-gap (artifact-creation chain):** the three artifact-creation phases are strictly sequential and all write the one contract. When a downstream reader discovers a gap in an earlier section, PM reopens the **owning artifact-creation phase** (`specification` for goal, criteria, facts and decisions; `test_planning` for proofs; `delivery_planning` for work), re-delegates to `@contract-author` to correct the contract through `contract revise`, then resumes the chain. The reopen target is **always** an artifact-creation phase — never `delivery`, `dor_check`, or later (mirrors the DoR reopen discipline, applied earlier in the chain).

Whenever a phase is reopened, `@pm` records a `retro` note in the change's pm-notes (`chg-<ref>-pm-notes.yaml`) — what gap, where discovered, why it was missed earlier, and how to improve. This applies to every feedback loop in the diagram: DoR `NOT_READY`, review remediation, quality-gate fixes, and DoD gaps. Each reopened gap becomes process learning.

| Discovery in... | Gap found | Action |
|-----------------|-----------|--------|
| `dor_check` | Artifacts not ready (`NOT_READY`) | Reopen `specification`, `test_planning`, or `delivery_planning` (never `delivery`); re-run gate until `READY` |
| `test_planning` | A criterion gap found (e.g., an untestable criterion) | Reopen `specification`, re-delegate to `@contract-author`, then resume `test_planning` |
| `delivery_planning` | A goal, criteria or proof gap found | Reopen `specification` or `test_planning` as needed, re-delegate to `@contract-author`, then resume `delivery_planning` |
| `dod_check` | Delivery plan phase incomplete | Reopen `delivery`, delegate to `@coder` |
| `dod_check` | AC not satisfied | Reopen `delivery` or `specification` as needed |
| `quality_gates` | Test failure reveals missing implementation | Reopen `delivery`, delegate to `@fixer` or `@coder` |
| `review_fix` | Spec ambiguity discovered | Reopen `clarify_scope` or `specification` |

After addressing the gap, PM continues from the reopened phase through the remaining phases.

**Escalation bound:** If the same gap reopens more than 3 times within the artifact-creation chain, escalate to the human (same max-3-iterations + human-escalation rule as the DoR gate).

### The Canonical DoR Trap

**Anti-pattern**: When artifact authoring is parallelized (or sequential but each author does not consume the previous one), each author independently invents canonical values — identifiers, file names, enum values, endpoint paths. These diverge and collide at the DoR gate, requiring expensive rework.

**Structural fix**: One contract with one author and three sequential typed passes eliminates independent invention; the tool allocates every identifier, so no author mints one. A lightweight pre-DoR cross-check catches any residual drift.

### Pre-DoR Cross-Check

After the contract passes `lint change` and `preflight` and before `dor_check`, run a lightweight cross-check:

1. **Criterion↔proof coverage**: Every `AC-` has at least one `PROOF-`; every `PROOF-` names the criterion it serves.
2. **File inventory**: The paths in the `work` section match the files the criteria and proofs name.
3. **Shared values**: Identifier formats, file names, field names and canonical values agree across the sections.

A change on the earlier shape runs the same cross-check across its specification, test plan and plan.

This is a safety net, not a replacement for the adversarial `dor_check` gate. If drift is found, reopen the relevant artifact-creation phase.

---

## Typed Working State (`chg-<workItemRef>-open-items.yaml`)

The PM's open blockers, questions, owner gates and decisions live in the change
folder as `chg-<workItemRef>-open-items.yaml`, beside the pm-notes and the
capsule. The tool is its only writer: every typed command runs the one write
transaction (lock, committed-blob comparison, expected revision and generation,
full validation, canonical emission, stage-only-written files, the `commit`
primitive), and a failed validation writes nothing.

In a clean worktree the first typed command creates the file at revision 1, and
its commit names exactly the written files. The staging scope is
repository-relative, so that first file is staged by the write rather than
classified as an untracked stray, and a file outside that scope stays untracked
and is never staged. A refusal the `commit` primitive raises keeps
its own `commit.*` code (`commit.staging-blocked-untracked`,
`commit.commitlint-failed`, `commit.safety.*`) and is reported as that identity,
never as `fallback.internal`, so the remediation names the rule that blocked the
write.

- `blockers add <ref> "<text>" --owner <owner> --due <PH-id>` records a blocker.
- `blockers clear <ref> <item-ref>` closes one.
- `blockers list <ref>` reads the open items in ranked order (blockers, then
  questions, then decisions; oldest first, then the within-file `ref`).
- `blockers publish <question|owner-gate> <ref> "<text>" --owner <owner>` records
  a question with `--default` and `--expires`, or an owner gate with
  `--no-default` (a gate carries no default and cannot expire).
- `blockers answer <ref> <item-ref> [--text <answer>] [--flag <owner-only-flag>]`
  records the answer or the owner signature; a removed owner-only flag is
  appended as a `change.classified` event inside the same transaction.
- `decisions add <ref> "<text>" --owner <owner> --due <PH-id> [--cites a,b]` and
  `decisions close <ref> <item-ref>` record a decision to take; the commit is the
  record and no next-actions list exists.

The file holds **open items only**: a closed item leaves it. A hand edit is
detected (`change.file.diverges`) and `jaiship lint <ref> --open-items` reports
`change.canonical.diverges` for a formatting-only edit or
`change.schema.invalid` for a semantic one; `state repair <ref> --file <path>`
restores the canonical emission and preserves every parsed value, while a
value-changing edit refuses `change.repair.unsafe` and is rewritten through a
typed command. The pm-notes `notes:` collection stays free-form prose and is not
state.

## PM Notes Structure (`chg-<workItemRef>-pm-notes.yaml`)

### Who authors pm-notes

The PM (`@pm`) is the **sole author** of `chg-<workItemRef>-pm-notes.yaml`.

- **When:** at every state boundary, validate the outcome, then run `workflow next <workItemRef>` so the state completion and its commit land together. Reopening a state also gets a retro note explaining why, and the reopen names the `RFIND-` or `VFACT-` that authorised it.
- **Who must not:** delivery agents (for example `@coder`) and other delegates never author or hand-edit pm-notes. They report outcomes to the PM, who records them.
- **Why:** the file is the delivery ledger. The artifact-first close-out keys `finished` (exit 0) versus `partial` (exit 1, "resume the SAME branch") on pm-notes completeness; the CEO's merge-not-yield verification reads PM finalization from it; and `verify change <ref>` consumes the same ledger as its declaration evidence. The `lint` command family is the schema-validated conformance check for the document, the `workflow` family is the lifecycle state write path, and verify reuses the same evidence as a read-only consumer.

The PM notes file is **mandatory** for every change. It serves as:
- PM's long-term memory for the change
- Status tracking across sessions
- Traceability via git history

```yaml
change_id: GH-5
title: "Improve PM agent configuration and context storage"
delivery_mode: interactive
# Optional: variant: lite (the pinned six-phase required set). Absence means full.
phases:
  clarify_scope: { started: "2026-02-02T10:00:00Z", completed: "2026-02-02T10:30:00Z" }
  specification: { started: "2026-02-02T10:30:00Z", completed: "2026-02-02T11:00:00Z" }
  test_planning: { started: null, completed: null }
  delivery_planning: { started: null, completed: null }
  dor_check: { started: null, completed: null }
  delivery: { started: null, completed: null }
  system_spec_update: { started: null, completed: null }
  review_fix: { started: null, completed: null }
  quality_gates: { started: null, completed: null }
  dod_check: { started: null, completed: null }
  pr_creation: { started: null, completed: null }
decisions: []
open_questions: []
blockers: []
notes: [] # { text, type, date } — the PR URL is recorded here
```

The enforced schema requires `change_id`, `title`, `delivery_mode`, and `phases`; `milestone`, `story_code`, and `variant` are optional typed keys, and the declared collections are validated when present. Extra phase or entry keys (for example `url`, `commits`, or `reopened`) are opaque and preserved.

The default `full` variant requires the canonical eleven lifecycle phases. An explicit `variant: lite` declares the pinned six-phase required set (`clarify_scope`, `specification`, `delivery`, `quality_gates`, `dod_check`, `pr_creation`) for small changes. When the key is absent the change shape supplies the set — a `light` contract requires `lite`, a `flagged` or `phased` one `full` — so omission never yields LITE on a `flagged` or `phased` change. The `variant` is not the change shape. The CLI provides the `workflow` family as the state write path: `workflow status` reads the fold over the change's events, `workflow next` records exactly one completion when the state's guard passes, and `workflow reopen <state> --reason RFIND-<nn>|VFACT-<nn>` reopens a state with the finding or verified fact that authorised it. Lifecycle agents are its callers, and step progress is a `step done` event. The PR URL is recorded as a pm-notes `notes:` entry rather than a state field. The registry transition record, its idempotency matrix and the lint surface are specified at `doc/spec/features/feature-pm-notes-lint-and-phase-transitions.md`; the workflow family is specified at `doc/spec/features/feature-workflow-family.md`.

Finalization is variant-aware and read-only. `verify change <ref>` checks the effective variant's required set against the declaration plus the verified delivery registry, names any missing phases in required-set order, and classifies the delivery result. Only a fully completed declared variant yields `finished` and exit `0`; `partial`, malformed, missing-target, and unverifiable outcomes are non-zero failures. The surface is specified at `doc/spec/features/feature-verify-change-and-exit-taxonomy.md`.

---

## Agent Responsibilities Summary

| Phase | Primary Agent | Supporting Agents |
|-------|---------------|-------------------|
| 1. clarify_scope | `@pm` | — |
| 2. specification | `@contract-author` | `@pm` (flags, light card), `@decision-advisor` |
| 3. test_planning | `@contract-author` | `@acceptance-author` (a declared `executor: acceptance-author` phase ahead of every coder phase for the `security`/`data` flags) |
| 4. delivery_planning | `@contract-author` | — |
| 5. dor_check | `@readiness-reviewer` | — |
| 6. delivery | `@coder` | `@acceptance-author` (executor phases), `obligation run`, `evidence`, `@designer`, `@decision-advisor`, `commit`, `@runner` |
| 7. system_spec_update | `@doc-syncer` | — |
| 8. review_fix | `@reviewer` | `@coder`, `obligation run`, `obligation mutate`, `evidence` |
| 9. quality_gates | `@runner` | `@fixer`, `verify gates --quality-gates` |
| 10. dod_check | `@pm` | `brief change`, `blockers sync`, `blockers answer --waiver`, `evidence` |
| 11. pr_creation | `@pr-manager` | `@pm` (runs `sync <ref>`, the evidence sequence keyed on `consumed`, records the PR URL note, runs `workflow next <ref>` so the `pr` completion is recorded, runs `push <ref>` and `sync <ref> --check`) |

---

## Issue Tracker Communication Policy

Use comments as a knowledge base. Comment only when it adds durable value:

- Decisions taken (and rationale)
- Scope changes
- Open questions + answers
- Blockers and investigative findings

Avoid generic status updates. Use tracker state/labels for status.
