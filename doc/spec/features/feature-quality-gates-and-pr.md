---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main/doc/spec/features/feature-quality-gates-and-pr.md
ados_distribution: internal
id: SPEC-QUALITY-GATES-AND-PR
status: Current
created: 2026-06-28
last_updated: 2026-12-14
owners: ["engineering"]
service: delivery-os
summary: "The verification-and-release neighborhood of the lifecycle: quality gates (/check, /check-fix), the lifecycle quality-gates recorder (`verify gates <ref> --quality-gates`) that runs the declared aggregate command once and records the `delivery.quality-gates.v1` outcome while the merge transaction keeps its fresh full `delivery.merge.gates.v1` battery, the declared fast and full gate tiers with their gate-set identities and bounds and the head-keyed CI concurrency posture, the fast changeset pre-check that answers ahead of the gate battery on both wired surfaces with a three-way exit contract, the pre-PR branch-range commit-message lint (scripts/lint-commit-range.sh) with the committer/PM message contract, the one-Conventional-Commit workflow through the commit primitive (@committer), and the `pr_creation` tail whose prompt-required `sync <ref>` command fetches the base once, merges it append-only when the lane is behind, and answers `consumed`, after which the lane re-runs the post-sync commit-range gate, pushes the synced head with the typed `push <ref>`, and reads CI only on the pushed head before any pull request, and whose typed `push <ref>` pushes the lane's own last evidence commit to the configured push remote and reports the outcome, with a platform/repository configuration layer, the composed pull request and landing text (the authored title verbatim, the Evidence and Risk sections, and `Closes` only when the contract declares it), and the change contract as the one source of the delivery title, description and landing pair."
links:
  related_changes: ["GH-79", "GH-242", "GH-268", "GH-386", "GH-412", "GH-416", "GH-423", "GH-418", "GH-436", "GH-437", "GH-496", "GH-517", "GH-520", "GH-521"]
  related_decisions: ["TDR-0083", "TDR-0094"]
  guides:
    - "doc/guides/pr-platform-integration.md"
---

# Feature: Quality Gates and PR/MR Workflow

## Overview

This spec covers the **verification and release neighborhood** of the delivery lifecycle — the agents and commands that run quality gates, create commits, and open/update the PR/MR. Concretely: `/check` and `/check-fix` (run vs run+fix), the pre-PR branch-range commit-message lint (`scripts/lint-commit-range.sh`) with the message contract stated where `@committer` and `@pm` read it, the commit workflow (`@committer` producing exactly one Conventional Commit), and the PR/MR workflow (`@pr-manager`), supported by the `@runner`/`@fixer`/`@committer`/`@pr-manager` roles and a platform/repository configuration layer in `.ai/agent/`.

> **Phase placement.** These capabilities implement the tail of the **11-phase lifecycle**: `review_fix` (8), `quality_gates` (9), `dod_check` (10), and `pr_creation` (11). The full lifecycle, PM orchestration, and gating are specced in the sibling [feature-delivery-lifecycle.md](feature-delivery-lifecycle.md). This spec does not restate the lifecycle; it scopes its verification/release slice.

## Business Context

### Problem Statement

- **Problem:** Without deterministic, configuration-driven quality gates and a disciplined commit/PR workflow, verification becomes ad hoc and PRs become un-reviewable.
- **Affected Users:** Developers, reviewers, and the AI agent team running delivery.
- **Business Impact:** Inconsistent gate runs and sloppy commits slow review and erode traceability. A commit-message rule violation is enforced by CI commitlint, so it surfaces after the PR exists, when the only remedy is a history rewrite and force-push.

### Goals & Success Metrics

- **Primary Goal:** Quality gates run from a single resolution path; every commit is one high-quality Conventional Commit; every change branch has an open, up-to-date PR/MR.
- **KPIs:** `/check` and `/check-fix` invocable; `@committer` never pushes or rewrites history; `@pr-manager` never merges; the branch-range lint reports `PASS` or `SKIP` before PR creation with the verdict recorded; zero commit-message CI failures per delivered change.

## User Experience & Functionality

### Capabilities

- **Quality gates — run only (`/check`, F-1):** Runs the repository's configured quality gates command and returns a concise, high-signal summary with log pointers. It **does not attempt fixes** — it is run-only. It delegates execution to `@runner` and resolves the gates command from `AGENTS.md` (preferred) or defaults to `./scripts/quality-gates.sh`. Logs land under `tmp/run-logs-runner/<YYYY-MM-DD>/`. Intended for direct human invocation.
- **Quality gates — run + fix (`/check-fix`, F-2):** Runs quality gates (fast gates first, then full gates when applicable), systematically fixes any issues found, then creates **a single** Conventional Commit summarizing the changes by delegating to `@committer`. Delegates to `@fixer` for the diagnosis/fix work.
- **Lifecycle quality-gates recording (F-10):** the `quality_gates` phase records its outcome with `verify gates <workItemRef> --quality-gates`. The command resolves the root `package.json` `scripts.check` entry, runs it once through the delivered bounded spawn, and appends one `gate.outcome` under `delivery.quality-gates.v1:<local suite ids>` with one entry per declared local suite from `verify.suite-map`; it writes no `merge.gate-verification` record and reads no ledger and no CI ([Verify Gates](feature-verify-gates.md)). `workflow next` completes `gates` over that recorded outcome. The merge transaction still requires its own fresh full `delivery.merge.gates.v1` battery, so the lifecycle outcome is never presented as the merge evaluation. The order is: record the lifecycle outcome at `quality_gates`, clear the owner add-ons at `dod_check`, open the PR/MR at `pr_creation`, and let the merge transaction consume a fresh full battery.
- **Commit workflow (`@committer`, F-3):** Produces exactly **one** high-quality Conventional Commit for all current, safe-to-commit worktree changes by invoking the `commit` primitive. `@committer` invokes the `commit` primitive and performs no direct staging, commit, re-stage, or amend; the primitive owns staging precision, the safety scan, message selection, validation, and the commit act. Never push, never rewrite history, never lose work, never include raw diff hunks in the body, STOP on suspected secrets, never commit `tmp/` or `.ai/local/`. **Message contract:** the subject is a conventional header (`type(scope): summary`) carrying the work item reference; body and footer lines stay within 100 characters each, counting the whole line; a sync from the delivery branch never leaves a plain `Merge remote-tracking branch ...` subject behind — the sync carries a conventional subject referencing the work item, or the branch is integrated without a merge commit; a failing range is remediated by `MODE: SURGICAL REWORD` (one or two offending commits) or `MODE: CONDENSE-TO-ONE` (three or more), with offenders counted per commit and never per violation. The committer owns the message it produces and never rewrites history; the PM owns the range verdict and selects the remediation mode; the acting agent performs the history action outside the gate; the gate only reports. Gate and PR obligations unchanged.
- **PR/MR workflow (`@pr-manager`, F-4):** Ensures an **open** PR/MR exists for the current branch and its title + description are up to date. It **always checks for an existing open PR/MR before creating** (update vs create) and reads the pull request text with `jaiship message pr <ref>`: the title is `deliveryRequest.title` verbatim, and the body is the authored `deliveryRequest.description` followed by an `## Evidence` section when evidence is supplied, a `## Risk and rollback` section when the contract declares risks, and one close line — `Closes #<n>` only when the contract declares `deliveryRequest.closes: true`, `Refs #<n>` when a pull request number is resolved, otherwise the `Refs: <ref>` trailer ([the composed delivery text](#the-composed-pull-request-and-landing-text) below). The title must equal `deliveryRequest.title` exactly. `squash.commitTitle` and `squash.commitMessage` are the landing text and are never regenerated. Only a contract that declares no `deliveryRequest` (one created before this change) falls back to generating `tmp/pr/<branchPath>/description.md` from the branch diff. It detects GitHub vs GitLab from `origin` and creates/updates via the platform tooling defined in `.ai/agent/pr-instructions.md`. Hard rules: **never merge** and no raw-git commit; when the worktree is dirty at PR time it invokes the `commit` primitive (or the thin `@committer`, which only invokes `commit`), so its pre-PR push and the PR/MR creation or update remain its retained git writes. Before it creates the PR/MR, the tail runs `sync <ref>` and, keyed on its `consumed` answer and with no pull request open, the post-sync commit-range gate, the synced-head `push <ref>`, and one CI-only head read. It stops and asks the user to review + merge manually. The provider-asserted PR title is what the merge evaluates: a title that diverges from `deliveryRequest.title` after whitespace normalization refuses `merge.landing-metadata-divergent` with `title-mismatch` before any landing call, and `squash` (when declared) supplies the landing title and message. The lane's own last evidence commit is pushed by the lane: after `@pr-manager` returns, the PM records the PR/MR URL as a pm-notes note, `workflow next <ref>` records the `pr` completion when its guard passes and commits the event log, and the prompt-required `push <ref>` command performs one fast-forward push of that commit and appends one durable `dispatch.lane-push` record. The engine's bounded ensure-push at the derivation arm stays the reconciliation backstop, so the pre-PR push, the lane's push, and the engine's act are three idempotent steps over one branch, and a repeat push of an equal head is never an error. Contract detail: the [push reference page](../../planning/oss-tooling/milestones/m4/commands/push.md) and [Dispatch Engine](feature-dispatch-engine.md).
- **Runner role (`@runner`, F-5):** A subagent that executes commands for a parent agent/human, captures all output as log artifacts under `tmp/run-logs-runner/`, and returns a tight summary. It never proposes/implements code changes and never runs destructive commands unless explicitly requested.
- **Fixer role (`@fixer`, F-6):** Reproduces failures and applies targeted fixes (invoked by `/check-fix` and the lifecycle when gates fail).
- **Platform/repository configuration layer (F-7):** Two repository-local files externalize platform and review specifics:
  - `.ai/agent/pr-instructions.md` — PR/MR platform config (platform type, access method, an Operations Reference table mapping every PR/MR operation to a concrete CLI command), read by `@pr-manager`, `@reviewer`, and `@review-feedback-applier`.
  - `.ai/agent/code-review-instructions.md` — repository-local review guidance (priorities, checklist, conventions), read by `@reviewer`.
- **Pre-PR branch-range commit-message lint (`scripts/lint-commit-range.sh`, F-8):** A repository-owned gate that lints the change branch's own commit range — every commit from the merge-base of the delivery base branch with `HEAD` up to `HEAD` — against the repository's single root commitlint configuration, and reports exactly one verdict:
  - `PASS` (exit `0`) — every commit in range satisfies the configuration; an empty range is reported explicitly as zero commits.
  - `FAIL` (exit `1`) — one or more offending commits, with attributed diagnostics and a remediation mode.
  - `SKIP` (exit `0`) — the repository configures no commitlint, so there is no authority to mirror.
  - `ERROR` (exit `2`) — cannot verify: unresolvable base, undeterminable merge-base, no usable commitlint binary, unusable configuration, or a usage error. A signal-interrupted run produces no verdict and exits by the shell interrupt convention (`130`).

  Invocation is `./scripts/lint-commit-range.sh [--base <ref>]`. The base resolves in a fixed precedence — `--base`, then `ADOS_BASE_BRANCH`, then the `Default base branch` line of `.ai/agent/pr-instructions.md`, then `main` — preferring the remote-tracking ref when it resolves. The lint binary resolves to the repository-local `node_modules/.bin/commitlint` first and a `commitlint` on `PATH` second; the verdict header names the binary and its origin, so a tool resolved from outside the repository is visible rather than silent. Every offending commit gets one block, oldest to newest, carrying its short SHA, full SHA, the violated rule id(s) with the offending line number, and a bounded line excerpt; the summary counts commits in range, offending commits, and distinct rules hit, and names the remediation mode — `MODE: SURGICAL REWORD` for one or two offenders, `MODE: CONDENSE-TO-ONE` for three or more. The gate is read-only and offline (no fetch, no network, no ref/index/working-tree/stash write), creates no repository files, and holds no history-mutating capability; per-commit results live in a transient temporary directory under `TMPDIR` that the gate removes on exit, so no state survives a run. It **mirrors** the CI `ts-commitlint` authority rather than replacing it: it applies no rule of its own, rejects nothing the authority accepts, and accepts nothing the authority rejects. It is a required step of the lifecycle `quality_gates` phase with a verdict recorded in PM notes; it is not part of `pnpm check`, `/check`, or `/check-fix`, which stay working-tree gates.

- **Changeset pre-check ahead of the battery (F-9):** A fast, deterministic pre-flight answers whether the delivery owes a changeset before any test process starts, so a missing changeset costs a second rather than a battery run. `scripts/checks/changeset-precheck.ts` classifies the delivery's changed paths and added changesets through the shared classification core (`scripts/checks/changeset/classification.ts`) against the base anchor `origin/main-tools` — the merge base of that branch and `HEAD`. Neither the pre-check nor the core builds anything, spawns a test runner, reads the network, or writes a file; the only child processes are the bounded local git reads that produce the changed-path set.
  - **Three-way exit contract.** `0` (`satisfied`) means every changed path is inside one of the five declared documentation-only classes, or at least one changeset was added; `1` (`missing-changeset`) means at least one release-affecting path changed and no changeset was added; `2` (`cannot-classify`) means the base is unresolvable, the directory is not a repository, or the invocation is malformed. `cannot-classify` is never a pass and never rendered as satisfied. The only accepted flag is `--base <ref>`; no skip, force, or no-verify flag exists.
  - **Bounded named message.** The `missing-changeset` message names the cause, the count of release-affecting paths, at most ten paths then a `+N more` tail, and the remedy (one changeset under `.changeset/` listing the five fixed-group packages at `minor`; documentation-only deliveries need none). It never exceeds 2 KiB, and it prints no absolute path, clock, or environment value. The pre-check validates presence only; the changeset's shape stays the release suite's rule.
  - **Two wired surfaces, zero spawns on refusal.** The battery runner (`scripts/gate/battery-durations.ts run`) invokes the real entry through its pre-spawn pre-check seam before it prepares the scratch file and before its single `bun test` spawn; a non-satisfied answer stops the run with the pre-check's exit code and message, spawns no child, prints no table, and writes no timing file, while on that arm exit `1` also means a gate precondition failed and no test ran and exit `2` keeps its meaning for `cannot-classify` and the runner's existing pre-spawn refusals. The aggregate chain runs `bun run scripts/checks/changeset-precheck.ts` as its own step at position four, immediately before `pnpm test`, so `/check` and `/check-fix` reach it through the repository's gate command with no per-lane configuration. A `satisfied` answer proceeds to the one unchanged test spawn, so the battery's verdict and exit code are unchanged.
  - **Aggregate chain and its pins.** The aggregate `check` chain is twenty-one steps: `lint`, `format:check`, `typecheck`, the changeset pre-check, `test`, `check:boundaries`, `allowlist-tripwire`, `check:memory`, `check:forbidden-literals`, `new-code-naming`, `check:vocabulary-prose`, `check:namespace-tree`, `id-prefix-register`, `harness-seat-binding`, `prompt-conformance`, `v1-frontmatter`, `help-guide-coverage`, `contract-schema-examples`, `surface-map`, `retired-phase-callers`, and `exports-parity`. The V1-frontmatter invariant enters immediately after the prompt-conformance scan and has its own `ts-invariants` step. The surface-map check is the merge-base read the delivered `ts-aggregate` job runs; it adds no workflow line and no CI job. The pin suite set holds that shape and its step literals: `tests/gate/gate-wiring-invariants.test.ts` (the step count and the pre-check's position, with the no-`scripts/gate/` property and the `yaml` import pin intact), `tests/gate/changeset-precheck-wiring.test.ts` (the cross-suite exact-string equality loop), `tests/checks/ci-checks.test.ts` (the main literal plus its sixteen-entry exclusion list), `tests/checks/ci-wiring.test.ts` (the invariant's own wiring block: the chain member, the CI step, the check file, and the three new suites), `tests/checks/license-ci-binding.test.ts` (the pinned chain), `tests/checks/privacy-ci-wiring.test.ts` (the aggregate literal), and `tests/checks/milestone-gate.test.ts` (the ordered named-check positions and the total). CI inherits the wiring through the existing job that invokes the aggregate; no job is added, removed, renamed, or reordered.
  - **The order the lane reads.** Four `.opencode` surfaces state that a delivery adds its changeset before its first gate run: the `@coder` definition, `/run-plan`, and `/check` and `/check-fix`, where a failing pre-check is answered by adding the changeset and re-running rather than by treating it as a test failure. The generated `.ados-claude` plugin carries the same instruction as its source. The human guide states the order in exactly one sentence inside its `### 6) delivery` section. `@runner` stays a neutral executor and carries no guidance rule; the pre-check's own message is self-explaining.

- **Declared gate tiers — fast and full (F-10):** The aggregate `pnpm check` chain is the full tier and records under `delivery.merge.gates.v1`; it remains the only evidence the merge candidate accepts. `pnpm check:fast` runs the declared fast tier — ten ordered steps (`lint`, `format:check`, `typecheck`, `test-structure`, `check:boundaries`, `prompt-conformance`, `help-guide-coverage`, `contract-schema-examples`, `exports-parity`, `check:namespace-tree`) recorded under `delivery.gate.fast.v1`, where `test-structure` runs the delivered test runner over `tests/structure` and is a declared refinement of the chain's `test` step. Both plans come from one tier declaration in `.jaiship/config.yaml` projected by one closed step table in core and consumed by the script and `verify gate-run` alike, so they cannot drift, and the fast tier adds no member to the aggregate chain. The fast tier completes below 300 s in total with a 120 s per-step ceiling on the reference host; the recorded reference-host run measured 122.46 s, with `test-structure` the slowest step at 78.90 s. The tiers, the identity they are decided on and the reuse rule are in [Verify Gates](feature-verify-gates.md#gate-tiers-and-outcome-reuse).
- **One CI battery per head (F-11):** `.github/workflows/ci.yml` declares one workflow-level concurrency block whose group is `${{ github.workflow }}-${{ github.head_ref || github.ref_name }}` and whose `cancel-in-progress` is `${{ !(github.ref == 'refs/heads/main' || github.ref == 'refs/heads/main-tools') }}`. `head_ref` is the bare branch name on `pull_request` and empty on `push` while `ref` is fully qualified, so `ref_name` is what resolves a push run and the `pull_request` run of one branch to one identical group; a newer head of that branch supersedes the older run, and no run on `refs/heads/main` or `refs/heads/main-tools` is cancelled. No trigger is narrowed and no job, display name, or `pull_request` execution changes. `scripts/checks/ci-topology.ts` pins the group and the integration-ref exception as additions, refusing a group that is not head-keyed and cancellation enabled on an integration ref.

### User Flows

```
Run gates only:    /check                 → @runner runs gates → summary + log pointers
Run + fix:         /check-fix             → @fixer diagnoses/fixes → @committer one Conventional Commit
Changeset check:   pnpm check             → changeset pre-check (exit 0/1/2) → battery only when satisfied
Fast tier:         pnpm check:fast        → declared ten-step fast plan → records under delivery.gate.fast.v1
Range lint:        ./scripts/lint-commit-range.sh --base <ref>
                     → PASS / SKIP → record the verdict in PM notes, the state guard passes
                     → FAIL       → remediate in the named mode, re-run the gate
                     → ERROR      → fix the cause it names, re-run; never recorded as a pass
Commit:            /commit (→ @committer) → one Conventional Commit (never push)
Open/update PR:    /pr (→ @pr-manager)    → update existing open PR/MR, or create → STOP (never merge)
Sync before PR:    sync <ref>             → one bounded fetch, one behind test, one append-only merge when behind
                                             → consumed:true → post-sync gate → push synced head → CI on head → PR
Lane push:         push <ref>             → one fast-forward act + one dispatch.lane-push record → STOP
```

### The composed pull request and landing text

Both surfaces read one function of the contract's authored text, so neither can invent prose and neither can turn into a commit inventory.

- **The pull request.** The title is `deliveryRequest.title` verbatim, byte for byte. The body is the authored `deliveryRequest.description`, then `## Evidence` with one bullet per supplied evidence entry (at most ten, each one line of at most 100 characters) and omitted when no evidence is supplied, then `## Risk and rollback` at most three declared statement-and-mitigation pairs in declaration order and omitted when none is declared, then one close line — `Closes #<n>` only when the contract declares `deliveryRequest.closes: true`, `Refs #<n>` when a pull request number is resolved, otherwise the `Refs: <ref>` trailer. `jaiship message pr <ref>` prints exactly this pair, and it refuses an authored description over the 16 384-character bound rather than trimming it.
- **The landing.** The title is the declared `squash.commitTitle`, else `deliveryRequest.title`, and the merge transaction validates it through the one landing header evaluator and transmits a value that evaluator reads `unchanged`; a value it would normalize or fall back from refuses `merge.landing-subject-unusable` with `residual-non-conforming`, and nothing is transmitted. The composed body is the authored `squash.commitMessage`, else `deliveryRequest.description`, then a bounded `Evidence:` block omitted when no evidence is supplied, then `Refs`, `Areas` when areas are supplied, `Generated-by`, `Co-authored-by` when co-authors are supplied, and — only when declared and a pull request number is resolved — `Closes: #<n>`. `jaiship message landing <ref>` prints that pair.
- **The delivery facts.** Both surfaces read their facts from the change's own records: evidence from the recorded capsule events — each `review.verdict` as `review round <n>: <verdict>`, and the latest `gate.outcome` per gate set as `gate <set> (<head>): <n> <verdict>, ...` — areas from pm-notes `areas` else derived from the contract's declared phase and step paths, the pull request number and URL from pm-notes `pullRequest` or the newest `notes` entry naming a pull request or merge-request URL, and co-authors from pm-notes `coAuthors` or `co-authors`. An absent fact omits its section, bullet or trailer rather than printing a placeholder.
- **The bounds.** The authored landing text is never truncated: an authored body over 60 lines or 6 000 characters, or one shaped as a commit inventory (a line starting `* <type>(`), is refused with the exceeded rule named and no message created. Commit messages stay at 40 lines and 4 000 characters.
- **The close policy.** `deliveryRequest.closes` is an additive optional boolean, default `false`. `Refs` is always present, and `Closes` is emitted only when the declaration is `true`, because a provider closes a work item from a closing keyword only when the pull request merges into the default branch, and a ticket that spans several repositories must not be closed by one repository's merge. Closeout owns the tracker closure in every case.

The landing message the merge transaction transmits is the composed pair itself: the renderer composes the pair to validate it — bounds, inventory shape and title conformity — and the transaction submits the rendered title and body, so the landed squash equals `jaiship message landing <ref>`: the authored squash message or delivery-request description intact inside its bound, then the `Evidence:` block when evidence is supplied, then the `Refs`, `Areas`, `Generated-by`, `Co-authored-by` and conditional `Closes` trailers. A landing never carries a generated inventory. `squash-preflight` validates the same rendered pair before the merge.

### The `pr_creation` tail: the sync, the evidence sequence, and the lane's own push

The phase runs in one order. The sync precedes the pull request, and the pull
request is created only on a head that contains the base:

1. `sync <ref>` performs one bounded fetch of the base, one behind test, and one
   append-only merge only when the lane is behind and its one merge iteration is
   unspent; the answer carries `consumed` (`true` exactly when the lane's
   `dispatch.lane-sync` family records a consumed iteration) and `behind`.
2. When that answer's `consumed` is `true` and no pull request exists yet, the
   evidence sequence runs in this order: the post-sync commit-range gate over the
   current range (the delivered lane-run instruction the agent definition and the
   lifecycle prompt order), `push <ref>` of the synced head, and one CI-only head
   read `verify gates <ref> --head <sha>` on the pushed head within
   `lane.ci-wait`. A `FAIL` or unresolved `ERROR` gate, a refused push, and a red,
   pending, or unknown CI each stop the tail with no pull request. When the answer
   is `up-to-date` with `consumed: false`, none of the three runs.
3. `@pr-manager` creates or updates the PR/MR. Its own pre-PR push stays first and
   unchanged; when a sync ran, that pre-PR push follows the synced-head push, so
   it is never the first remote write of a synced tail.
4. The PM records the PR/MR URL as a pm-notes `notes:` entry, landed by the commit primitive, and assigns the ticket to a human reviewer.
5. `workflow next <ref>` records the `pr` completion when its guard passes and commits the event log.
6. `push <ref>` performs one fast-forward push of the change branch's head and appends one `dispatch.lane-push` record.
7. `sync <ref> --check` reports the newest sync record plus `behind` and invents no
   outcome; it fetches, merges, gates, pushes, and records nothing.
8. The final message names the PR/MR URL, the push outcome, the sync outcome, and
   the CI decision label, then the lane stops.

No pull request is created on any refusal: a conflicted sync, an unmet merge
precondition, a failed post-sync gate, a refused synced-head push, and a red or
unconfirmed CI all stop before the pull-request step. The sync's record, answer, and folded
evidence are specified in [feature-dispatch-engine.md](feature-dispatch-engine.md);
the CI-only head read is a mode of `verify gates` that appends no verification
record and no capsule event ([Verify Gates](feature-verify-gates.md)).

**Grammar and answer.** `push <ref>` takes exactly one positional work-item reference and no command-specific flag; a missing, empty, or malformed reference is `input.value.rejected` before any branch read, act, or append, and an undeclared flag is `fallback.invocation`. The machine answer carries `ref`, `repository`, and one `lanePush` object (`verdict`, `branch`, `head`, `cause` exactly when `failed`, `recorded`, and `recordedAt` exactly when the record landed); the human answer is one `key=value` block over the same facts, at most 16 lines and 2 KiB. Exit `0` means the verdict is `pushed` (an already-up-to-date branch included); exit `1` is a refused act as a data-bearing answer with no top-level error identity.

**Branch resolution.** The change branch comes from the change record's optional, opaque `branch:` declaration cross-checked with the delivered local branch read narrowed by the branch convention. Exactly one agreement resolves; every other state is a typed input refusal that names what was observed, performs no act, and appends no record: a declaration/convention disagreement, no convention match, more than one convention match, or a resolved name that fails the shared safe-ref predicate. There is no current-checkout fallback and no guessed branch. The protected-name set (`main`, `main-tools`, `HEAD`) stays `as const` data in the closeout contract module; the safe-ref predicate lives in the dispatch contract module and both layers import it through the `@delivery-os/core/contracts` barrel, so the command applies one predicate and the seam keeps its guards for its direct consumers.

**The act.** One call of the delivered push seam: the fixed argv `git push <resolved push remote> HEAD:refs/heads/<branch>` — one repository argument, one refspec, no `--ff-only`, no force flag and no `+` prefix — a literal non-shell child process, the 60 000 ms injectable budget with no configuration key, one attempt with no retry, and no force-capable variant. The push remote is resolved by one bounded local configuration read in the order `branch.<branch>.pushRemote`, `remote.pushDefault`, `branch.<branch>.remote`, then `origin`; a missing or ambiguous destination is a typed `remote-unavailable` refusal that starts no child and pushes nothing. Fast-forward-only semantics are git's own default for a non-force push. The command stages, commits, amends, resets, and rewrites nothing. It runs in the invocation's own checkout — the lane's worktree for a dispatch-provisioned lane — and records the checkout's `HEAD` read at act time.

**Refusals.** The seam's `detail` member carries one token from the closed eight-token cause vocabulary (`protected-ref`, `non-fast-forward`, `auth-rejected`, `remote-unavailable`, `spawn-failed`, `timed-out`, `unsafe-branch`, `unclassified`); seven are recordable child-act causes recorded as `failed`, and `unsafe-branch` is guard-only because the predicate refuses such a name before any child. `protected-ref` is recordable only from a server-side protection or hook decline. A pre-act resolution refusal appends no record at all. A missing or ambiguous push destination, and a remote path that no longer resolves to a repository, are `remote-unavailable`; an HTTP 403 or a `Write access … not granted` rejection is `auth-rejected`, matched before the unavailable row and never reported as `remote-unavailable` or `unclassified`. The raw failure text never leaves the seam, and the engine's parity act consumes the outcome only.

**Reported, not just logged.** A refusal is named in the command's answer, in the lane's final message, and — at the next classification — in the attempt record, where the reserved evidence carries `lane-push:failed` and `lane-push-cause:<cause>` (or `lane-push:pushed` on acceptance). `dispatch status <ref>` carries the newest matching record as the additive `lanePush` fact, read through one additional bounded record read with no network call. The sync's own record folds as `sync:<outcome>` and, on a `failed` record, `sync-cause:<cause>`; `dispatch status <ref>`, `lanes`, and `board` carry the additive `behind` fact. Both surfaces are specified in [feature-dispatch-engine.md](feature-dispatch-engine.md).

**Final-message contract.** The message names the PR/MR URL, the push outcome, the sync outcome, and the CI decision label; on a refusal it names the cause and never states or implies that the branch is on the remote; when an accepted push's record did not land it says the push landed and its record did not, and when a refused push's record did not land it names the cause and says that its record did not land. A CI read that reaches its bound reports `pending` or `unknown`, and the remedy is to raise `lane.ci-wait` and re-run the tail; the lane is not re-synced. The lane does not retry, does not force, does not author a commit to make the push succeed, and does not reopen a phase. Under the delivered `no commit` invocation directive the phase-completion commit is skipped and the push still runs, still records, and is still named by the message. The instruction is carried by the `pm` agent definition's `pr_creation` step and by one sentence in the built lifecycle prompt, and the applied surfaces are specified in [feature-agents-and-commands.md](feature-agents-and-commands.md).

**Declared residuals.** A lane that runs no `pr_creation` step (a custom prompt, or a harness running no `pm` agent) performs no session-side push and no sync, and for it the merge bar plus the engine's ensure-push remain the backstops. A pre-act resolution refusal has no durable fact by design, so its only immediate report is the lane's final message. Resolution refuses a ref, never a checkout state, and the operational rule is that `pr_creation` runs in the lane's worktree.

### Edge Cases & Error Handling

- **No changes to commit:** `@committer` outputs exactly "No changes to commit." and stops.
- **Commit hooks modify files:** the `commit` primitive owns hook and staging behavior; a hook that modifies files is handled by the primitive, never by an agent re-stage or amend.
- **No open PR/MR:** `@pr-manager` creates one; if one exists, it updates.
- **Missing `pr-instructions.md`:** `@pr-manager` (and the review agents) fall back per their documented platform-detection behavior; the range lint then resolves its base from `--base`, `ADOS_BASE_BRANCH`, or `main`.
- **Range lint cannot verify:** the gate exits `ERROR` with the cause and a remediation hint (fetch the base, install dependencies, pass a resolvable `--base`). The lane fixes the cause and re-runs; an unresolved error is never recorded as a pass and blocks the `quality_gates` phase.
- **Repository without commitlint configuration:** the gate reports `SKIP` and the phase proceeds with the skip recorded — there is no authority to mirror.
- **Plain merge subject in the range:** the gate accepts it, because the conventional configuration ignores merge subjects; the rule is preventive and lives in the stated committer/PM contract, not in the gate's verdict.
- **Lane lacks the delivery base branch locally:** the gate fails loudly with a fetch hint instead of reporting a pass over a guessed range.

## Technical Architecture & Codebase Map

### Core Components

| Path | Component | Responsibility |
|------|-----------|----------------|
| `.opencode/commands/check.md` | `/check` command | Run-only quality gates; delegates to `@runner` |
| `.opencode/commands/check-fix.md` | `/check-fix` command | Run + fix + one Conventional Commit via `@fixer` → `@committer` |
| `.opencode/commands/commit.md` | `/commit` command | Thin entry delegating to `@committer` |
| `.opencode/commands/pr.md` | `/pr` command | Thin entry delegating to `@pr-manager` |
| `.opencode/agents/runner.md` | Runner agent | Execute commands, capture logs, summarize (subagent) |
| `.opencode/agents/fixer.md` | Fixer agent | Reproduce failures, apply targeted fixes |
| `.opencode/agents/committer.md` | Committer agent | Exactly one Conventional Commit; never push/rewrite |
| `.opencode/agents/pr-manager.md` | PR manager agent | Create/update open PR/MR; never merge |
| `scripts/lint-commit-range.sh` | Range lint gate | Pre-PR branch-range commit-message lint against the root commitlint configuration: base and merge-base resolution, repository-local-then-`PATH` binary resolution with origin disclosure, per-commit diagnostics, remediation mode, `PASS`/`FAIL`/`SKIP`/`ERROR` exit contract; read-only and offline |
| `scripts/checks/changeset/classification.ts` | Classification core | The five-class documentation-only allowlist with the default-requires rule, the `origin/main-tools` base anchor, the segment-exact prefix match, the pure classifier, the changed-path read, and the bounded missing-changeset message |
| `scripts/checks/changeset-precheck.ts` | Fast changeset pre-check | One verdict and exit code per invocation (`satisfied` 0, `missing-changeset` 1, `cannot-classify` 2), presence only, `--base <ref>` the only flag, no build, no test spawn, no network, no write |
| `scripts/gate/battery-durations.ts` | Gate battery runner | The aggregate test step's single spawn, with the pre-spawn pre-check seam that stops the run before the child, the timing table, and the unchanged child exit code |
| `.ai/agent/pr-instructions.md` | Platform config | PR/MR platform type + Operations Reference (CLI command table) |
| `.ai/agent/code-review-instructions.md` | Review config | Repository-local review guidance |
| `packages/core/src/messages/delivery-text.ts` | Composed delivery text | The pull request title verbatim with its Evidence, Risk and rollback sections and close line; the landing title and message with its evidence tail and trailers; the authored-text bounds and the inventory guard |
| `packages/core/src/domain/merge-contract-metadata.ts` | Landing decision | Validates the declared landing pair through the composed text and the one landing header evaluator, and refuses a value it would rewrite |
| `packages/cli/src/commands/message.ts` | `message` family | The read-only `message pr`, `message landing`, `render`, `show`, `lint` and `explain` verbs |
| `packages/core/src/messages/**` | Message service | The typed context, the shipped registry, the layered resolver, the pure renderer and the validator ([Commit Primitive](feature-commit-primitive.md)) |

## Non-Functional Requirements

| ID | Category | Requirement | Threshold |
|----|----------|-------------|-----------|
| NFR-1 | Gate parity | `/check` resolves the gates command from `AGENTS.md` (default `./scripts/quality-gates.sh`) | Deterministic resolution |
| NFR-2 | Commit discipline | `@committer` produces exactly one Conventional Commit; never pushes or rewrites history | One commit per invocation |
| NFR-3 | PR idempotency | `@pr-manager` updates an existing open PR/MR rather than duplicating | One open PR/MR per branch |
| NFR-4 | Safety | `@committer` never commits `tmp/`/`.ai/local/`; `@pr-manager` never merges | Enforced by prompts |
| NFR-5 | Range-lint parity | The range lint consumes the single root commitlint configuration and CLI; it adds no rule and relaxes none | 0 parity drift against CI `ts-commitlint` |
| NFR-6 | Range-lint truthfulness | A verdict the gate cannot render is `ERROR`, never a pass; a repository without commitlint reports `SKIP` | 0 silent passes |
| NFR-7 | Range-lint read-only | The gate performs no fetch, no network access, and no ref/index/working-tree/stash write | 0 mutations per run |
| NFR-8 | Range-lint determinism and bounds | The same range, configuration, and tool version yield the same diagnostics and exit code, within runtime and output budgets | 0 variance; ≤20 rule lines per commit; ≤200 diagnostic lines; excerpt ≤160 characters; ≤10 s for ≤20 commits |
| NFR-9 | Pre-check ordering | A non-satisfied pre-check spawns no test process on either wired surface | 0 test spawns on `missing-changeset` and `cannot-classify` |
| NFR-10 | Pre-check truthfulness and bounds | `cannot-classify` is never a pass; the message stays bounded and content-free | 0 silent passes; ≤10 listed paths; ≤2 KiB per message; 0 writes, 0 network calls, 0 build spawns |
| NFR-11 | Fast-tier bounds | The declared ten-step fast tier completes within its bounds on the reference host, with every step below its ceiling, and the measured run is recorded | Whole tier <300 s; every step <120 s; 122.46 s and 78.90 s worst step at the 2026-12-13 measurement |
| NFR-12 | CI run deduplication | One head-keyed concurrency group per branch cancels a superseded run and never cancels a run on an integration ref; the topology guard pins both facts | 0 cancelled runs on `refs/heads/main` and `refs/heads/main-tools`; 1 surviving run per group |

## Quality Assurance Strategy

### Testing Approach

| Level | Scope | Notes |
|-------|-------|-------|
| Manual | `/check` | Run on a clean tree; verify summary + log pointers, no fixes |
| Manual | `/check-fix` | Introduce a failing gate; verify fix + single commit |
| Manual | `/commit` | Verify one Conventional Commit; verify no push |
| Manual | `/pr` | Verify update-vs-create behavior and never-merge |
| Automated | Lane's own push | `tests/behaviour/dispatch-lane-push-command.test.ts`, `dispatch-lane-push.test.ts`, `dispatch-lane-push-resolution.test.ts`, `dispatch-lane-push-record.test.ts`, `dispatch-lane-push-causes.test.ts`, `dispatch-lane-push-fold.test.ts`, and `dispatch-status-lane-push.test.ts` — grammar, answer and exits, act-then-append ordering, the four resolution refusals, the record payload and bound, the closed causes, the folded evidence, and the status fact; `tests/checks/lane-push-surfaces.test.ts` pins this page's tail to the same order as the two product surfaces |
| Automated | Sync tail and CI-only head read | `tests/behaviour/dispatch-sync-command.test.ts`, `dispatch-sync-tail.test.ts`, `dispatch-sync-tail-refusals.test.ts`, `dispatch-sync-gate-verdicts.test.ts`, `dispatch-sync-reentry.test.ts`, `dispatch-sync-bounds.test.ts`, and `dispatch-sync-real-git.test.ts` — grammar and answer, the `consumed` rule, the append-only merge, the post-sync gate, the synced-head push, the CI-only head read and its refusals, the re-entry rule, and the fetch bound |
| Automated | Range lint gate | `bash scripts/.tests/test-lint-commit-range.sh` — verdicts and exit codes, per-commit attribution, remediation mode, base precedence, binary resolution and origin disclosure, skip, preconditions, determinism, read-only/no-network, runtime budgets |
| Automated | Composed pull request and landing text | `tests/behaviour/message-pr.test.ts` (the authored title verbatim, the Evidence section, the Risk section, the close line) and `tests/behaviour/message-landing.test.ts` (the authored squash inside its bound, an over-bound and an inventory body refused, the landing trailers, and this change's own landing) |
| Automated | Classification core and changeset pre-check | `tests/checks/changeset-classification.test.ts` (the boundary table over every class, unknown paths, prefix lookalikes, deletions and renames, determinism, mutation probes), `changeset-precheck.test.ts` (three verdicts, argument grammar, hermeticity), `changeset-release-verdict.test.ts` (the suite's pure verdict), `changeset-precheck-wiring.test.ts` (both wired surfaces, the zero-spawn arms, the pinned chain and literals), and `changeset-lifecycle-guidance.test.ts` (the four surfaces and the guide) |
| Manual | Range lint in a lane | Run `./scripts/lint-commit-range.sh --base <ref>` on a clean range (expect `PASS`) and on a range with one over-long body line (expect `FAIL` plus a named mode) |

## Dependencies & Risks

- **Depends on:** a repo quality-gates script (`./scripts/quality-gates.sh` or the path named in `AGENTS.md`).
- **Depends on:** `.ai/agent/pr-instructions.md` for platform CLI mapping (optional with documented fallback).
- **Depends on:** the root `commitlint.config.js` and its CLI (root dev dependencies) for the range lint — the gate mirrors their verdict and introduces no rule of its own.
- **Depends on:** a locally resolvable delivery base branch at `quality_gates` time; when it is absent the gate reports `ERROR` with a fetch hint rather than passing.
- **Depends on:** a locally resolvable `origin/main-tools` for the changeset pre-check; a host that has not fetched the base answers `cannot-classify` at exit 2 with a fetch-or-name-a-base remedy, and the battery does not start.
- **Depends on:** the release-integrity suite and the shared classification core, so presence (the pre-check) and shape (the suite) stay split across one class table.
- **Risk:** A sloppy multi-commit history — mitigated by `@committer`'s one-commit discipline and the Conventional Commits format.
- **Risk:** Duplicate PRs — mitigated by `@pr-manager`'s check-before-create invariant.
- **Risk:** A commit-message violation discovered only after PR creation, when the only remedy is a history rewrite — mitigated by the pre-PR range lint and by the message contract stated in the committer/PM instructions.
- **Risk:** A pull request body that restates or regenerates the contract — mitigated by `jaiship message pr <ref>` composing it from the authored description and one bounded Evidence section, and by the title landing verbatim.
- **Risk:** A landing that replaces the curated squash text with a commit inventory — mitigated by the composed landing text, which refuses an inventory-shaped or over-bound authored body, and by the repository squash setting as the operational backstop.
- **Risk:** Plain merge subjects (`Merge remote-tracking branch ...`) pass the gate because the conventional configuration ignores them — mitigated by the stated contract and by the resume-sync instruction that emits a conventional sync subject; the gate deliberately stays at parity with the authority.
- **Risk:** A missing changeset discovered only after a ~28-minute battery run — mitigated by the pre-check on both wired surfaces and by the changeset-before-the-first-gate-run rule the four lifecycle surfaces state.
- **Risk:** A release-affecting delivery passing as documentation-only — mitigated by an allowlist whose default is changeset-required, so an unrecognised path is never exempt, with the class table placed by a reviewed edit and a positive fixture.
- **Risk:** The pre-check and the release suite drifting apart — mitigated by one shared classification core, one base anchor, and the pins that bind both surfaces to the same class table and verdict vocabulary.

## Related Documentation

- **Commands:** `.opencode/commands/{check,check-fix,commit,pr}.md`.
- **Agents:** `.opencode/agents/{runner,fixer,committer,pr-manager}.md`.
- **Range lint gate:** `scripts/lint-commit-range.sh` (`--help` prints the invocation and exit contract); suite `scripts/.tests/test-lint-commit-range.sh`.
- **Changeset pre-check:** `scripts/checks/changeset-precheck.ts` and the shared core `scripts/checks/changeset/classification.ts`; suites `tests/checks/changeset-{classification,precheck,release-verdict,precheck-wiring,lifecycle-guidance}.test.ts`. The boundary and its rationale are recorded in [TDR-0083](../../decisions/TDR-0083-release-gate-docs-only-boundary-by-changed-paths.md); the release suite's adoption of the core is specified in [Privacy and No-Cloud Guards](feature-privacy-guard.md).
- **Platform config:** `.ai/agent/pr-instructions.md`; review config: `.ai/agent/code-review-instructions.md`.
- **Composed delivery text:** `jaiship message pr <ref>` prints the pull request title and body, `jaiship message landing <ref>` prints the landing pair, and [Commit Primitive](feature-commit-primitive.md) specifies the registry, renderer and validator behind them; the landing decision lives in `packages/core/src/domain/merge-contract-metadata.ts`.
- **PR/MR integration guide:** [doc/guides/pr-platform-integration.md](../../guides/pr-platform-integration.md).
- **System bootstrap:** [AGENTS.md](../../../AGENTS.md) — runner/fixer/committer/pr-manager roles, command table, pre-PR range gate.
- **`pr_creation` tail:** `sync <ref>` runs first; when its answer carries `consumed: true` and no pull request exists, the post-sync commit-range gate runs over the current range, `push <ref>` pushes the synced head, and one CI-only `verify gates <ref> --head <sha>` read confirms CI within `lane.ci-wait`, all before the pull request. After the PR/MR is created or updated and its URL is recorded as a pm-notes note, `workflow next <ref>` records the `pr` completion when its guard passes and commits the event log, and the prompt-required `push <ref>` command then performs one non-force push of that last commit to the checkout's configured push remote and appends one durable `dispatch.lane-push` record; `sync <ref> --check` reports the newest sync record plus `behind` without fetching. The lane's final message names the PR/MR URL, the push outcome, the sync outcome, and the CI decision label; on a refusal it names the cause and never claims the branch is on the remote; the lane does not retry, force, author a commit to make the push succeed, or reopen a phase. The PR workflow's own pre-PR push stays unchanged and, when a sync ran, follows the synced-head push.
- **Sibling spec (the lane's own push):** `push <ref>` is a prompt-required command; its contract is the [push reference page](../../planning/oss-tooling/milestones/m4/commands/push.md), and the record, the folded evidence, and the `lanePush` status fact are specified in [feature-dispatch-engine.md](feature-dispatch-engine.md).
- **Sibling spec (lifecycle context):** [feature-delivery-lifecycle.md](feature-delivery-lifecycle.md) — phases 8–11 (review_fix, quality_gates, dod_check, pr_creation).
- **Sibling spec (local review):** [feature-local-code-review.md](feature-local-code-review.md) — `/review`/`/review-deep` and the remediation loop, adjacent to this verification neighborhood.
