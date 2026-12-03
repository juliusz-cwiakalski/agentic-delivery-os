---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/guides/change-lifecycle.md
ados_distribution: redistributable
id: GUIDE-CHANGE-LIFECYCLE
status: Draft
created: 2026-02-03
owners: ["engineering"]
summary: "End-to-end change delivery workflow (planning to PR) with PM-led gates and artifacts." 
links:
  related_changes: ["GH-177", "GH-185", "GH-226", "GH-242", "GH-268", "GH-313", "GH-300", "GH-366", "GH-404", "GH-412", "GH-413", "GH-416", "GH-418"]
---

# Change Lifecycle

This guide defines the canonical change workflow for this repository. The PM agent (`@pm`) orchestrates the entire lifecycle, delegating to specialized agents at each phase.

> Part of the [ADOS process map](ados-processes.md) — Change Delivery is the steady-state loop; [Decision Making](decision-making.md) is consulted on demand during artifact creation, and [Documentation Reconciliation](#7-system_spec_update) runs as phase 7. Engine-first operation is detailed in [Engine-first Delivery Operations](engine-first-operations.md).

## Principles

- One ticket = one change.
- The ticket tracker is the source of truth for status.
- Change artifacts live under `doc/changes/` following the Unified Change Convention.
- Local, ephemeral agent state lives under `.ai/local/` and is git-ignored.
- `@pm` focuses on one ticket per conversation unless the user explicitly requests a planning-only session.
- Phases can be reopened: if PM discovers incomplete work in a later phase, PM reopens the relevant phase and delegates to the appropriate agent.
- Artifact-creation phases (`specification` → `test_planning` → `delivery_planning`) are **strictly sequential**: each phase must complete before the next begins, and each consumes the previous artifact(s). This prevents cross-artifact drift (TC IDs, file names, AC coverage, canonical values diverging). The PM delegates them one at a time, waiting for completion.

## Branch and Commit Responsibility Model

This repository enforces a single source of truth for commits: the orchestrator of a phase owns the commit trigger for that phase's output, and all lifecycle commits route through the `commit` primitive (directly or through the thin `@committer`, which only invokes `commit`).

### Branch Ownership

**Autonomous mode** (PM-driven delivery):
- The PM ensures the change branch exists and is checked out before its first delegation (step 4a of phase 1).
- Branch name format: `<type>/<workItemRef>/<slug>` (e.g., `feat/GH-123/some-feature`)
- The PM records the branch in `.ai/local/pm-context.yaml` under `active_change.branch`.
- Delegated agents never touch branch state (no checkout, create, or switch operations).

**Manual mode** (command-driven):
- The manual artifact commands (`/write-spec`, `/write-test-plan`, `/write-plan`, `/sync-docs`, `/write-decision`) perform a branch-ensure step as a safety net.
- Branch setup happens before agent delegation, consistent with autonomous mode.

### Commit Trigger Ownership

**Autonomous mode** (PM-driven delivery):
- After a delegate returns, the PM validates the outcome and runs `phase complete <workItemRef> <phase>`; the command writes the pm-notes transition and lands the completion commit atomically. Incomplete outcomes record the applicable iteration, verdict, reopened phase, blocker, remediation, and retrospective state, and publish a typed blocker.
- The PM then commits the phase output and matching PM-notes transition together. The next phase or remediation is not delegated until the commit succeeds.
- PM-owned commit checkpoints cover `specification`, `test_planning`, `delivery_planning`, each `dor_check` verdict, post-`@coder` delivery outcomes, completed `system_spec_update`, each `review_fix` verdict, completed `quality_gates`, and `dod_check` outcomes.
- The PM commits the `@readiness-reviewer` verdict file for traceability of each DoR iteration.
- The `no commit` directive (a bare string in the delegation request or command invocation) suppresses the trigger for a phase, but not the preceding PM-notes update; the checkpoint completes after that update and remote durability is intentionally waived.

**Manual mode** (command-driven):
- Each manual command invokes the `commit` primitive after the delegated agent returns, with an appropriate intent hint.
- Phases with commit triggers: `/write-spec`, `/write-test-plan`, `/write-plan`, `/sync-docs`, `/write-decision`.
- The `no commit` directive (bare string in the request) suppresses the `/commit` trigger.
- `/commit` is the only command that creates commits in manual mode; agents never commit directly.

**Delivery mode** (@coder executing a plan):
- `@coder` commits per plan phase through the `commit` primitive and runs `phase complete <workItemRef> delivery` at the lifecycle boundary.
- Each phase completion produces one commit.
- The PM delivery-transition checkpoint contains only PM-owned lifecycle state.

### Commit Primitive Routing

All lifecycle commits route through the `commit` primitive, directly or through the thin `@committer`, which only invokes `commit`. This ensures:

- Secret/credential scanning on every commit
- `tmp/`/`.ai/local/` and other prohibited-path exclusion from staged files
- Precise staging: plan scope, and for a completion the change folder; unrelated strays are never staged
- Deterministic skeleton plus one constrained message call, with a marked template fallback
- Breaking-change detection and classified failure identities

Lifecycle phase state is written only through the `phase` family (`phase list`, `phase complete`, `phase reopen`). No prompt hand-edits phase timestamps or the PR-URL field; the PR URL is a pm-notes `notes:` entry. The typed engine is the regular delivery path: `dispatch <ref>` appends real `pilot` attempts, and the lifecycle merge and closeout run through the engine primitives. The shell entry points (`deliver-ticket.sh`, `batch-deliver.sh`, `pm-liveness.sh`, `ceo-loop.sh`) are the documented, still-executable fallback, and their authoritative-mode deprecation pointer names `dispatch <ref>` and `dispatch handover <repo> --revert`. A repository is flipped only by a separate owner act (`dispatch handover <repo>`) once its gate reads eligible; nothing in the lifecycle flips one.

A dispatched work item runs its whole lifecycle in its own linked worktree, created before the first phase, so the main checkout stays on the base branch and clean while the lane delivers. `lane.worktree-root` places the worktrees elsewhere and `lane.disable-worktrees: true` runs a lane in the invoking checkout instead ([Engine-first Delivery Operations](engine-first-operations.md)).

**Peak windows pause a lane instead of failing it.** When the profile a lane was nominated to declares an open peak window, the invocation that owns the lane stops it with one bounded-grace stop, parks it with cause `peak-window` and the window's end, keeps its repository lease live through the pause, and resumes it once the end is observed — `dispatch status <ref>`, `lanes`, and `board` explain the pause, and the invocation still returns one result at the end. This holds on a harness that declares the terminate operation; a harness that declares none composes no watch, so its lanes run through a window and `lanes` reports `iteration-start-gating` for them even with pausing enabled. Nothing is lost or duplicated: the same session, branch, worktree, change folder, phases, and queue state survive, and a second dispatch of the work item stays refused. Two operator facts follow. A parked lane is **silent by design**, so activity-keyed stall detection (`pm-liveness.sh`, `deliver-ticket.sh`, `ceo-loop.sh`, and any probe with the same shape) must be relaxed or must exclude a parked lane before a lane is dispatched into a window, or the probe kills the waiting invocation and orphans the park. And a lane paused on purpose can be requested with `dispatch stop <ref> --cause peak-window --until <iso>`, which parks a running lane at the declared end only after a confirmed terminate; a lane that is not running is refused with nothing written. The pausing is on by default and only applies where a profile declares windows; `lane.disable-peak-pausing: true` restores admission-gating-only behaviour ([Provider Peak Pausing](../spec/features/feature-peak-pausing.md)).

### Pure-Writer Agents

The following delegated agents are pure writers: they produce their artifact and return with zero git operations. The orchestrator handles branch setup (if applicable) and commits:

- `@spec-writer` (writes spec; PM commits via the `commit` primitive)
- `@test-plan-writer` (writes test plan; PM commits via the `commit` primitive)
- `@plan-writer` (writes plan; PM commits via the `commit` primitive)
- `@doc-syncer` (writes docs; PM or `/sync-docs` invokes the `commit` primitive)
- `@reviewer` (local mode: writes review artifact; `/review` or `/review-deep` invokes the `commit` primitive)
- `@decision-advisor` (writes decision record; PM or `/write-decision` invokes the `commit` primitive)
- `@readiness-reviewer` (writes verdict; PM commits via the `commit` primitive)

### Traceability and History

- Commit history is phase-aligned: at least one commit per lifecycle phase in autonomous mode, one commit per manual command invocation.
- Each commit is produced by the `commit` primitive, which derives the Conventional Commit message from the staged bundle and caller context.
- The PM commits `@readiness-reviewer` verdicts for DoR traceability.
- Decision records and doc-spec reconciliation each become a single `commit` primitive commit.

## Required Artifacts (per change)

Inside the change folder `doc/changes/YYYY-MM/YYYY-MM-DD--<workItemRef>--<slug>/`:

| Artifact | Purpose | Mandatory |
|----------|---------|-----------|
| `chg-<workItemRef>-spec.md` | Canonical specification (problem, goals, AC, DoD) | Yes |
| `chg-<workItemRef>-test-plan.md` | Test strategy and traceability to AC | Yes |
| `chg-<workItemRef>-plan.yaml` | Machine-readable phased implementation plan with declared per-phase scope | Yes |
| `chg-<workItemRef>-plan.md` | Legacy markdown plan; readable during the transition and classified `plan.format.legacy-markdown` | Only for in-flight legacy changes |
| `chg-<workItemRef>-pm-notes.yaml` | PM progress tracking, decisions, open questions (git-committed for traceability). Carries the top-level `branch` declaration — written when the change is opened, capped at 256 characters, read by `merge` at the delivery request's asserted head; a record whose declaration cannot be established refuses `merge.branch-unresolved` with one closed reason (`declaration-missing`, `declaration-unusable`, `declaration-disagrees`, `record-missing`, `record-invalid`, `record-unreadable`), and an already-merged convergence re-run needs no declaration | **Yes** |
| `chg-<workItemRef>-open-items.yaml` | The tool-written typed working state: open blockers, questions and owner gates, and decisions, written only through the `blockers` change arm, the `decisions` family and `state repair`; an absent file is verified-empty | No (created by the first typed command) |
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
        A[1. clarify_scope<br/>@pm] --> B[2. specification<br/>@spec-writer]
        B --> C[3. test_planning<br/>@test-plan-writer]
        C --> D[4. delivery_planning<br/>@plan-writer]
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
    E -.->|NOT_READY: reopen spec| B
    E -.->|NOT_READY: reopen test-plan| C
    E -.->|NOT_READY: reopen plan| D
    C -.->|reopen spec gap| B
    D -.->|reopen spec gap| B
    D -.->|reopen test-plan gap| C
    H -.->|remediation needed| F
    I -.->|fixes needed| F
    J -.->|gaps found| F
    J -.->|spec issues| B
```

**Legend**:
- Solid arrows: normal forward flow.
- Dashed arrows: feedback loops (phase reopening when gaps are discovered).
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

**Outcome**: Requirements are complete, unambiguous, and consistent with the current system specification — ready to write the spec, OR ticket is assigned back to human with questions.

**Exit criteria**:

- No blocking open questions remain (all answered by human).
- Requirements are consistent with current system specification.
- Ticket is attached to a milestone, and the milestone title is recorded in PM notes under `milestone`.
- PM notes updated with assumptions, clarifications, and relevant system spec references.
- Ticket is assigned to PM (not waiting on human).

### 2) specification

**Owner**: `@pm` delegates to `@spec-writer`

**Goal**: Produce the canonical specification that drives planning and delivery.

**Actions**:

- `@pm` delegates to `@spec-writer` with `workItemRef` and planning summary.
- `@spec-writer` creates or updates `chg-<workItemRef>-spec.md`.
- **Major decisions**: If the spec surfaces a hard-to-reverse, precedent-setting, or cross-component decision, delegate to `@decision-advisor` to produce a decision record (`doc/decisions/<TYPE>-<zeroPad4>-<slug>.md`) before proceeding. Major decisions are best resolved before implementation begins.
- **Minor decisions**: For routine/reversible choices (R0/R1), consult `@decision-advisor` for quick sparring even if no record is produced — the advisor is available throughout the lifecycle, not only for record-worthy decisions.

**Outcome**: A complete spec with problem statement, goals, scope, acceptance criteria, and definition of done.

**Exit criteria**:

- `chg-<workItemRef>-spec.md` exists and is committed.
- Spec is complete enough for test planning and implementation planning.

### 3) test_planning

**Owner**: `@pm` delegates to `@test-plan-writer`

**Goal**: Define verification strategy and traceability to acceptance criteria.

**Actions**:

- `@pm` delegates to `@test-plan-writer` with `workItemRef`.
- `@test-plan-writer` reads the completed `chg-<workItemRef>-spec.md` first and derives all TC IDs, AC coverage, and values from it.
- `@test-plan-writer` creates or updates `chg-<workItemRef>-test-plan.md`.

**Outcome**: A test plan with test strategy, test cases, and traceability matrix linking tests to AC.

**Exit criteria**:

- `chg-<workItemRef>-test-plan.md` exists and is committed.
- Every acceptance criterion is covered or explicitly marked TODO with an open question.

### 4) delivery_planning

**Owner**: `@pm` delegates to `@plan-writer`

**Goal**: Produce an actionable phased plan for implementation.

**Actions**:

- `@pm` delegates to `@plan-writer` with `workItemRef`.
- `@plan-writer` reads the completed `chg-<workItemRef>-spec.md` **and** `chg-<workItemRef>-test-plan.md` first and derives all TC IDs, file names, AC coverage, phase structure, and test scenarios from them.
- `@plan-writer` creates or updates `chg-<workItemRef>-plan.yaml`. When both plan formats exist, the YAML plan is authoritative; a legacy `chg-<workItemRef>-plan.md` remains readable through the classified `plan.format.legacy-markdown` verdict.
- The plan validates with `plan validate <workItemRef>` and its write-time conformance is checked with `lint plan <workItemRef>`.

**Outcome**: A phased, machine-readable implementation plan aligned with the spec and test plan, with declared per-phase scope, an optional per-phase summary, done-artifacts, leases, weight class, interactions, and ceremony tier.

**Exit criteria**:

- `chg-<workItemRef>-plan.yaml` exists and is committed.
- `plan validate <workItemRef>` reports `verdict=valid` with `readyForDevelopment=true`; any reported error names the phase and field.

### 5) dor_check

**Owner**: `@pm` delegates to `@readiness-reviewer`

**Goal**: Adversarially critique the change's spec + test-plan + plan together against the source ticket **and the existing system spec** (`doc/spec/**`) **before** any code is written — the Definition of Ready gate. Catch gaps, contradictions, and unstated assumptions when they are cheap to fix. The gate also verifies the plan lists the system docs to update (`plan_doc_update_coverage`) and the affected code areas — files/modules/classes — per phase (`plan_code_area_coverage`), that the change is consistent with the existing system spec and quality docs (`system_spec_consistency`), and that a clear, testable Definition of Done is defined for this change (`dod_defined`). See [Definition of Ready](definition-of-ready.md).

**Actions**:

- Confirm `delivery_planning` is completed with `phase list <workItemRef>` before the gate; do not hand-edit phase timestamps.
- `@pm` delegates to `@readiness-reviewer` with `workItemRef`.
- `@readiness-reviewer` critiques spec + test-plan + plan vs the ticket under an adversarial stance and emits `READY` or `NOT_READY` (with per-facet findings and a suggested remediation target phase).
- **On `READY`**: record the verdict/iteration and complete `dor_check` in PM notes, then commit the verdict and notes transition before delivery.
- **On `NOT_READY`**: record the verdict/iteration, findings, reopened artifact-creation phase (`specification`, `test_planning`, or `delivery_planning`) — **never `delivery`** — remediation state, and retrospective note; commit that durable state with the verdict before re-delegating to the matching author agent. Re-run `dor_check` until `READY` (max 3 iterations; escalate to human on stalemate).
- **On a surfaced decision needing human input**: STOP and wait.
- Hard gate by default; only an **explicit, recorded override** for a genuinely trivial change may bypass it (no silent skip). The override (`workItemRef`, triviality rationale, human approver, date) is recorded in `chg-<workItemRef>-pm-notes.yaml`.
- Change-scoped decisions go to change docs; system-wide or precedent-setting decisions go to decision records via `@decision-advisor`.

**Outcome**: A `READY` verdict (or a valid trivial override) recorded; the artifacts are validated as a consistent set against the ticket before delivery begins.

**Exit criteria**:

- `@readiness-reviewer` returns `READY` (or a valid trivial-change override is recorded).
- `phase list <workItemRef>` reports `dor_check` completed.

### 6) delivery

**Owner**: `@pm` delegates to `@coder`

**Goal**: Implement the change in code according to the plan.

**Actions**:

- `@pm` invokes `@coder` (via `/run-plan <workItemRef> execute all remaining phases no review`).
- `@coder` executes all plan phases, delegating to:
  - `@designer` for UI/UX work
  - `@decision-advisor` for decisions (any type)
  - the `commit` primitive (or thin `@committer`) for checkpointing progress
  - `@runner` for heavy command execution (full builds, full test suites)
- Add the delivery's changeset before the first gate run, so the pre-check passes and the battery is not spent on a missing changeset.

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
- `@pm` inspects the report and re-runs `@doc-syncer` with explicit residual gaps until none remain. Only then does PM run `phase complete <workItemRef> system_spec_update`, which lands the docs and the transition in one commit.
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
- `@reviewer` audits code vs. spec/plan, checks test coverage, identifies gaps.
- After every result, `@pm` records the review iteration and verdict in a pm-notes `notes:` entry before running `phase complete` for the review artifact and matching state.
- On `Status=PASS`, PM runs `phase complete <workItemRef> review_fix` before the next phase.
- If reviewer returns `Status=FAIL` or adds remediation tasks:
  - Remediation phase is appended to the change's plan artifact (`chg-<workItemRef>-plan.yaml`; a legacy `chg-<workItemRef>-plan.md` stays readable during the transition).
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

- `@pm` invokes `@runner` to run quality gates per repo conventions (build, test, lint, etc.).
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
  - All phases above completed (verify with `phase list <workItemRef>`).
  - All delivery plan phases complete (every phase declared in `chg-<workItemRef>-plan.yaml` has completion evidence in the phase ledger and PM notes; a legacy markdown plan is read through the classified transition path).
  - All acceptance criteria satisfied (verify against `chg-<workItemRef>-spec.md`).
  - Current-truth documentation is complete and up to date for the delivered change (phase 7 has no unresolved documentation gaps).
  - No pending TODOs without an explicit follow-up ticket.
  - `verify change <ref>` reports the declared variant's ledger as complete: `finished` with exit `0`. An incomplete or unverifiable ledger is a non-zero failure naming the missing required phases, and finalization does not proceed until the gap is resolved or the phase is reopened. `verify gates <ref>` evaluates the config-declared merge battery (by default lifecycle, CI on the pushed commit, push parity, owner labels, and squash preflight) and records the verification — it reads the invoking working tree, so under a worktree lane it runs in the lane's worktree; a fresh recorded verification is required before the merge transaction lands. A reported run also cites its suite breadth and the mirrored CI job (`data.suiteBreadth`/`data.mirrorsJob`), and a run whose declared local breadth is narrower than that CI job refuses at exit `1` with `verify.narrowed-scope` and records no fresh verification, so finalization cannot consume a narrow run as full green.
- Finalization is variant-aware. A `full` change requires the canonical eleven phases; an explicit `lite` change requires the pinned six (`clarify_scope`, `specification`, `delivery`, `quality_gates`, `dod_check`, `pr_creation`). Verification never infers LITE from omission, and a completed declared-variant ledger is necessary but not sufficient for merge: the merge battery evaluated by `verify gates` supplies the gate evidence, and the merge transaction consumes a fresh verification.
- **If any gap is found**: reopen the appropriate phase and delegate to the relevant agent.
  - Example: if a delivery plan phase is incomplete, reopen `delivery` and delegate to `@coder`.
  - Example: if docs are incomplete or stale, reopen `system_spec_update` and re-run `@doc-syncer` with explicit gaps.

**Outcome**: Full verification that the change meets the Definition of Done.

**Exit criteria**:

- DoD satisfied.
- `phase list <workItemRef>` reports all phases completed for the declared variant.

### 11) pr_creation

**Owner**: `@pm` delegates to `@pr-manager`

**Goal**: Create the PR/MR and hand off to a human reviewer.

**Actions**:

- `@pm` runs `sync <workItemRef>` first: one bounded fetch of the base branch, one behind test, and one append-only merge of the fetched base only when the lane is behind and its one merge iteration is unspent. The answer carries `consumed` and `behind` ([sync reference page](../planning/oss-tooling/milestones/m4/commands/sync.md)).
- When that answer's `consumed` is `true` (the lane's `dispatch.lane-sync` family records a consumed iteration) and no PR/MR exists yet, `@pm` runs the evidence sequence in this order: the post-sync commit-range gate over the current range (`./scripts/lint-commit-range.sh --base <base>`), `push <workItemRef>` of the synced head, and one CI-only `verify gates <workItemRef> --head <sha>` read on the pushed head within `lane.ci-wait`. A `FAIL` or unresolved `ERROR` gate, a refused push, and a red, pending, or unknown CI each stop the phase with no PR/MR. When the answer is `up-to-date` with `consumed: false`, none of the three runs.
- `@pm` invokes `@pr-manager` to create or update the PR/MR. `@pr-manager` pushes a clean branch before any create or update, and that pre-PR push is unchanged; when a sync ran, it follows the synced-head push, so it is never the first remote write of a synced tail.
- `@pm` records the PR/MR URL as a pm-notes `notes:` entry, landed by the commit primitive.
- `@pm` assigns the ticket to a human reviewer in the tracker.
- `@pm` runs `phase complete <workItemRef> pr_creation`, which lands the phase-completion commit.
- `@pm` runs `push <workItemRef>`: one non-force push of the change branch's head — the phase-completion commit just landed — to the checkout's configured push remote through the delivered push seam, followed by one durable `dispatch.lane-push` record. A refused push is a data-bearing answer at exit `1` with one closed cause; the lane does not retry, force, author a commit to make it succeed, or reopen a phase. The engine's ensure-push reconciles a pushable branch at the next classification ([push reference page](../planning/oss-tooling/milestones/m4/commands/push.md)).
- `@pm` runs `sync <workItemRef> --check`: it reports the newest sync record plus `behind` and invents no outcome; it fetches, merges, gates, pushes, and records nothing.
- `@pm` states the final message: the PR/MR URL, the push outcome, the sync outcome, and the CI decision label, naming the cause on a refusal and never claiming the branch is on the remote.
- **STOP**: Do not start another ticket automatically.

**Outcome**: PR/MR is ready for human review, the lane's last commit is on the remote (or the refusal is named with its cause), the lane's sync outcome and CI decision are named, and the ticket is assigned.

**Exit criteria**:

- PR/MR exists and is up to date, and was created only on a head that contains the fetched base.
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

**Reopen-on-gap (artifact-creation chain):** because authoring is strictly sequential, a downstream author may discover a gap in an upstream artifact mid-chain. When this happens, PM reopens the **owning artifact-creation phase** (`specification`, `test_planning`, or `delivery_planning`), re-delegates to its author to correct the artifact, then resumes the chain. The reopen target is **always** an artifact-creation phase — never `delivery`, `dor_check`, or later (mirrors the DoR reopen discipline, applied earlier in the chain).

Whenever a phase is reopened, `@pm` records a `retro` note in the change's pm-notes (`chg-<ref>-pm-notes.yaml`) — what gap, where discovered, why it was missed earlier, and how to improve. This applies to every feedback loop in the diagram: DoR `NOT_READY`, review remediation, quality-gate fixes, and DoD gaps. Each reopened gap becomes process learning.

| Discovery in... | Gap found | Action |
|-----------------|-----------|--------|
| `dor_check` | Artifacts not ready (`NOT_READY`) | Reopen `specification`, `test_planning`, or `delivery_planning` (never `delivery`); re-run gate until `READY` |
| `test_planning` | Spec gap found (e.g., untestable AC) | Reopen `specification`, re-delegate to `@spec-writer`, then resume `test_planning` |
| `delivery_planning` | Spec or test-plan gap found | Reopen `specification` or `test_planning` as needed, re-delegate, then resume `delivery_planning` |
| `dod_check` | Delivery plan phase incomplete | Reopen `delivery`, delegate to `@coder` |
| `dod_check` | AC not satisfied | Reopen `delivery` or `specification` as needed |
| `quality_gates` | Test failure reveals missing implementation | Reopen `delivery`, delegate to `@fixer` or `@coder` |
| `review_fix` | Spec ambiguity discovered | Reopen `clarify_scope` or `specification` |

After addressing the gap, PM continues from the reopened phase through the remaining phases.

**Escalation bound:** If the same gap reopens more than 3 times within the artifact-creation chain, escalate to the human (same max-3-iterations + human-escalation rule as the DoR gate).

### The Canonical DoR Trap

**Anti-pattern**: When artifact authoring is parallelized (or sequential but each author doesn't consume the previous), each author independently invents canonical values — TC IDs, file names, enum values, endpoint paths. These diverge and collide at the DoR gate, requiring expensive rework.

**Structural fix**: Strictly sequential authoring (each artifact consumes the completed previous one) eliminates the independent invention. A lightweight pre-DoR cross-check catches any residual drift.

### Pre-DoR Cross-Check

After all three artifacts (spec, test-plan, plan) exist and before `dor_check`, run a lightweight cross-check:

1. **AC↔TC coverage**: Every AC in the spec has at least one TC in the test plan; every TC maps to an AC.
2. **File inventory**: Files listed in the plan match those referenced in the spec and test plan.
3. **Shared values**: TC ID format, file names, field names, and canonical values agree across all three artifacts.

This is a safety net, not a replacement for the adversarial `dor_check` gate. If drift is found, reopen the relevant artifact-creation phase.

---

## Typed Working State (`chg-<workItemRef>-open-items.yaml`)

The PM's open blockers, questions, owner gates and decisions live in the change
folder as `chg-<workItemRef>-open-items.yaml`, beside the pm-notes and the
capsule. The tool is its only writer: every typed command runs the one write
transaction (lock, committed-blob comparison, expected revision and generation,
full validation, canonical emission, stage-only-written files, the `commit`
primitive), and a failed validation writes nothing.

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

- **When:** at every phase transition — validate the phase outcome, then run `phase complete <workItemRef> <phase>` so the ledger transition and its commit land atomically. Reopening a phase also gets a retro note explaining why.
- **Who must not:** delivery agents (for example `@coder`) and other delegates never author or hand-edit pm-notes. They report outcomes to the PM, who records them.
- **Why:** the file is the delivery ledger. The artifact-first close-out keys `finished` (exit 0) versus `partial` (exit 1, "resume the SAME branch") on pm-notes completeness; the CEO's merge-not-yield verification reads PM finalization from it; and `verify change <ref>` consumes the same ledger as its declaration evidence. The `lint` and `phase` command family is the schema-validated conformance and write path for phase state, and verify reuses it as a read-only consumer.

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

The default `full` variant requires the canonical eleven lifecycle phases. An explicit `variant: lite` declares the pinned six-phase required set (`clarify_scope`, `specification`, `delivery`, `quality_gates`, `dod_check`, `pr_creation`) for small changes; omission never yields LITE. The CLI tooling provides the `phase` command family as the schema-validated, idempotent write path for phase state, linting the post-transition document before mutating it. Lifecycle agents are its callers: prompts complete phases with `phase complete <workItemRef> <phase>`, read with `phase list`, and reopen with `phase reopen`, recording the PR URL as a pm-notes `notes:` entry rather than a phase field. The behavior is specified at `doc/spec/features/feature-pm-notes-lint-and-phase-transitions.md`.

Finalization is variant-aware and read-only. `verify change <ref>` checks the effective variant's required set against the declaration plus the verified delivery registry, names any missing phases in required-set order, and classifies the delivery result. Only a fully completed declared variant yields `finished` and exit `0`; `partial`, malformed, missing-target, and unverifiable outcomes are non-zero failures. The surface is specified at `doc/spec/features/feature-verify-change-and-exit-taxonomy.md`.

---

## Agent Responsibilities Summary

| Phase | Primary Agent | Supporting Agents |
|-------|---------------|-------------------|
| 1. clarify_scope | `@pm` | — |
| 2. specification | `@spec-writer` | — |
| 3. test_planning | `@test-plan-writer` | — |
| 4. delivery_planning | `@plan-writer` | — |
| 5. dor_check | `@readiness-reviewer` | — |
| 6. delivery | `@coder` | `@designer`, `@decision-advisor`, `commit`, `@runner` |
| 7. system_spec_update | `@doc-syncer` | — |
| 8. review_fix | `@reviewer` | `@coder` |
| 9. quality_gates | `@runner` | `@fixer` |
| 10. dod_check | `@pm` | — |
| 11. pr_creation | `@pr-manager` | `@pm` (runs `sync <ref>`, the evidence sequence keyed on `consumed`, records the PR URL note, lands `phase complete <ref> pr_creation`, runs `push <ref>` and `sync <ref> --check`) |

---

## Issue Tracker Communication Policy

Use comments as a knowledge base. Comment only when it adds durable value:

- Decisions taken (and rationale)
- Scope changes
- Open questions + answers
- Blockers and investigative findings

Avoid generic status updates. Use tracker state/labels for status.
