---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main/doc/spec/features/feature-delivery-lifecycle.md
ados_distribution: internal
id: SPEC-DELIVERY-LIFECYCLE
status: Current
created: 2026-06-28
last_updated: 2026-12-24
owners: ["engineering"]
service: delivery-os
summary: "The deterministic 11-phase spec→plan→deliver→review→PR change delivery workflow with PM-led orchestration, Definition of Ready / Definition of Done gating over the owner add-on rule and recorded proof obligations, the acceptance-author boundary for `security` and `data` changes, state reopening, durable state completions over the recorded gate outcomes, the per-change artifact set, variant-aware read-only ledger verification at finalization, the quality-gates recorder whose `delivery.quality-gates.v1` lifecycle outcome is separate from the merge transaction's fresh full `delivery.merge.gates.v1` battery, the typed change-folder working state with its one write transaction, the delivery phase's changeset-before-the-first-gate-run precondition whose fast pre-check stops a missing changeset before any battery spawn, the delivery-completion static check gate that runs the default four cheap checks (or a contract's restricted `work.staticChecks` subset) through the production default real-spawn runner before review under a 180 000 ms total budget with a bounded redacted `verify.gates.failed` refusal naming the check and failing file or a fail-closed `verify.gates.unavailable` absent seam while the quality gates phase, gate sets and full battery stay after review unchanged, phase-7 documentation reconciliation that closes documentation gaps in-change across current-truth docs (including feature-spec first-authoring when needed) with a registration step for a new page, and the one-lifecycle cross-repository change: one spec, plan, test plan, and shared definition of done over a declared member set with a branch and pull request per member and one review flow."
links:
  related_changes: ["GH-435", "GH-79", "GH-108", "GH-151", "GH-177", "GH-178", "GH-226", "GH-225", "GH-242", "GH-313", "GH-310", "GH-347", "GH-404", "GH-412", "GH-416", "GH-434", "GH-423", "GH-418", "GH-436", "GH-437", "GH-438", "GH-517", "GH-581", "GH-669", "GH-443", "GH-469"]
  related_decisions: ["TDR-0083"]
  guides:
    - "doc/guides/change-lifecycle.md"
    - "doc/guides/definition-of-ready.md"
    - "doc/guides/definition-of-done.md"
---

# Feature: Delivery Lifecycle

## Overview

ADOS turns a single tracker ticket (`workItemRef`) into a reviewed, tested PR/MR through a **deterministic, gated 11-phase workflow** orchestrated by the `@pm` agent. Each phase is owned by a specialized agent and produces or validates a concrete artifact. The workflow is the spine of the system: it is what `@pm` drives via `@pm deliver change <ref>` (autopilot) or what a human steps through manually (`/write-contract` → `/check-readiness` → `/run-plan` → `/sync-docs` → `/review` → `/check` → `/pr`).

> **Lifecycle phase count and owner are canonical.** The lifecycle is **11 phases** ending in `pr_creation`; `system_spec_update` is **phase 7** (run by `@doc-syncer`). The authoritative owner/agent table is in [AGENTS.md](../../../AGENTS.md) ("Delivery process"), and the full per-phase detail (actions, outcomes, exit criteria, the mermaid diagram) is in [doc/guides/change-lifecycle.md](../../guides/change-lifecycle.md). This spec does **not** restate that table; it names the capabilities and points to the canonical sources.

## Business Context

### Problem Statement

- **Problem:** Software delivery without a deterministic workflow produces late-discovered gaps, inconsistent artifacts, and un-reviewable PRs.
- **Affected Users:** Engineers, reviewers, and the AI agent team that delivers changes.
- **Business Impact:** A non-deterministic workflow makes quality, traceability, and coverage non-reproducible; the lifecycle's gates exist to catch gaps at the cheapest moment.

### Goals & Success Metrics

- **Primary Goal:** Every change flows through the same gated phases from ticket to PR, producing a traceable artifact set and a PASS at every gate.
- **KPIs:** Every change has its contract, pm-notes ledger, capsule event log and memory candidates (or its earlier-shape specification, test plan and plan); DoR returns `READY` (or a recorded trivial override); DoD confirms all AC met.

## User Experience & Functionality

### Capabilities

- **11-phase gated workflow (F-1):** `clarify_scope` → `specification` → `test_planning` → `delivery_planning` → `dor_check` → `delivery` → `system_spec_update` → `review_fix` → `quality_gates` → `dod_check` → `pr_creation`. See the canonical table in [AGENTS.md](../../../AGENTS.md) and the per-phase sections in [change-lifecycle.md](../../guides/change-lifecycle.md).
- **`pr_creation` tail (sync first):** the phase runs `sync <ref>` first — one bounded fetch of the base, one behind test, and one append-only merge when the lane is behind and its one merge iteration is unspent — and when the answer's `consumed` is `true` and no pull request exists yet it re-runs the post-sync commit-range gate over the current range, pushes the synced head with `push <ref>`, and reads CI through the CI-only `verify gates <ref> --head <sha>` within `lane.ci-wait`, before any pull request. A refusal at any of those steps stops the tail with no pull request. Then the PR/MR is created or updated, its URL is recorded as a pm-notes note, `workflow next <ref>` records the `pr` completion when its guard passes and commits the event log, and the typed `push <ref>` command performs the lane's own single fast-forward push of that last commit and appends one durable `dispatch.lane-push` record; `sync <ref> --check` reports the newest sync record plus `behind` without fetching. The final message names the PR/MR URL, the push outcome, the sync outcome, and the CI decision label, names the cause on a refusal, never claims the branch is on the remote, and the lane does not retry, force, author a commit, or reopen a phase ([Quality Gates and PR/MR Workflow](feature-quality-gates-and-pr.md) states the tail, its refusals, and its residuals).
- **PM orchestration (F-2):** `@pm` owns the lifecycle; it delegates each phase to the matching agent (e.g. `specification`, `test_planning` and `delivery_planning` → `@contract-author`, `delivery` → `@coder`, `dor_check` → `@readiness-reviewer`) and manages the ticket via MCP. `@pm` never implements code. (Authoritative: `.opencode/agents/pm.md`.)
- **Milestone intake precondition (F-2.1):** Within `clarify_scope` (phase 1), and before any artifact phase, `@pm` verifies that the ticket is attached to a milestone and records that milestone title in `chg-<workItemRef>-pm-notes.yaml` under `milestone`. An unattached ticket produces a question naming the milestone the PM proposes, and artifact phases do not begin until the attachment exists; a ticket carrying the capture exemption is still treated as unattached for delivery. The prompt is authoritative and the operating rule is specified in [Milestone Governance](feature-milestone-governance.md).
- **Definition of Ready gate (F-3):** `dor_check` (phase 5) is a **hard pre-delivery gate** for a `flagged` or `phased` change: `@readiness-reviewer` adversarially critiques the **change contract against the ticket** — or, for a change on the earlier shape, its specification, test plan and plan together — and emits `READY` / `NOT_READY`. The reader reproduces the ticket's reported behavior and facts before it judges, and records what it could not reproduce. A `light` change runs no pre-code reading: its coder is its first reader from a bundle that carries the ticket and the card, and the bundle refuses a card that leaves a ticket check without an obligation. See [definition-of-ready.md](../../guides/definition-of-ready.md) (a human-readable mirror; the `@readiness-reviewer` prompt is authoritative) and [Workflow Family](feature-workflow-family.md).
- **Definition of Done check (F-4):** `dod_check` (phase 10) verifies all phases complete, all plan phases done with evidence, and all acceptance criteria satisfied before PR creation. The read-only `verify change <ref>` surface reports whether the declared variant's phase ledger is complete; an incomplete or unverifiable ledger is a non-zero failure, not a success. For a contract-era change, `brief change <ref>` carries `definitionOfDone` and the `workflow` `dod` guard carries `criteriaProved`: a criterion is proved only by a fresh `PASS` on the current merge candidate whose evidence body is available in the host vault, or by an authorized unexpired `WAIVED` exception; a `FAIL`, `ERROR`, `FLAKY`, `SKIPPED`, `STALE`, missing body or expired waiver leaves it unproven with the obligation id and reason, and an unattempted base leg is shown with its reason. Every applicable owner add-on is also cleared: `blockers sync <ref>` materializes each unmet owner-signable add-on as one typed owner gate, `blockers answer <ref> <item-ref> --flag <flag>` records the owner signature, and the `ownerGatesCleared` guard fact reads the one pure owner add-on rule over the active flags, the recorded signatures and the surface-map touch. The same sync materializes each watchlist CI-workflow or test-configuration touch as an owner gate with no default, and an obligation waiver is recorded through `blockers answer <ref> PROOF-<nn> --waiver --reason <text> --expires <YYYY-MM-DD> --role <owner|pm|ceo>` as an audited `gate.run` event; `WAIVED` is never `PASS` ([Brief](feature-brief.md), [Typed Open-Items Store](feature-open-items-store.md), [Verify Gates](feature-verify-gates.md)). See [definition-of-done.md](../../guides/definition-of-done.md) and [Verify Change and Exit Taxonomy](feature-verify-change-and-exit-taxonomy.md).
- **Acceptance-first boundary and proof obligations (F-13):** Every criterion carries at least one proof obligation naming its `observable`, `predicate`, `method` (`test`, `command` or `manual`), `notProven`, `expectedOnBase` and `requiredForMerge`, with a method-matching test or command slot, optional `command.mirrors` and an optional `timeoutMs` positive integer in 1..600000 ms (an absent declaration keeps the 120000 ms default; a declared bound applies per cited command in preflight, obligation run and obligation mutation); a bare test reference or missing field is refused by the shared guard at contract write and by `lint change` and `preflight`. When `security` or `data` is active, the contract declares an acceptance-author phase with `executor: acceptance-author` ahead of every coder phase in phase-array order, id order and transitive dependency order, and `@acceptance-author` writes the acceptance criteria and tests first in its declared acceptance test paths; the coder writes developer tests and implements and never edits or commits a declared acceptance test path. The acceptance-test-path declaration guard refuses a `security`/`data` contract whose acceptance proof test path no acceptance-author phase declares, or whose acceptance-author phase pins no acceptance test path in `proofs.tests`, with `change.schema.invalid` from contract write, `lint change` and `preflight` and `plan.schema.invalid` from plan validation; for a `security`/`data` change `step done` refuses a coder-phase step while any step of a preceding acceptance-author phase is open, and `commit` refuses a non-acceptance-author commit with `commit.atomic-abort` naming the acceptance-author phase while it records no done step. `@acceptance-author` commits its declared acceptance suite first with `commit --from-phase <acceptance phase>` under the `acceptance-author` identity, before `step done` and before any coder phase, then records each declared step with `step done --role acceptance-author`; a contract note with `readBy: ["pm"]` carries the segmented dispatch order (the acceptance-author phase before every coder phase) to the PM's mandatory `notes` bundle section. Each obligation is recorded by `obligation run --leg base|candidate` under the command policy with the resolved command's declared `timeoutMs` applied to that obligation only and the closed statuses `PASS`, `FAIL`, `ERROR`, `FLAKY`, `SKIPPED`, `NOT_APPLICABLE`, `STALE`, `WAIVED` and the closed red kinds `assertion-failure`, `missing-symbol`, `unresolved-import`, `harness-error` and `environment`, only `assertion-failure` being red. The base leg materializes the merge-base tree by digest with the change's test files added once for acceptance obligations; the candidate leg runs on the merge candidate. A waiver is recorded through `blockers answer --waiver` as an audited `gate.run` event and is never `PASS`. The obligation watchlist names affected obligations for test, import, test-config, CI-workflow and command touches; a CI-workflow or test-config touch opens an owner gate with no default. The reviewer may request `obligation mutate --fault-set` or `--removal` in a copy and reports a survived mutation as a material `coverage` finding, with the source tree, contract and capsule unchanged ([Change Contract](feature-contract.md), [Preflight](feature-preflight.md), [Command Policy](feature-command-policy.md), [Verify Gates](feature-verify-gates.md)).
- **Durable state completions (F-12):** a state completion is recorded over the evidence it reads and is cleared by an explicit `workflow reopen` or the one late-confirmation reopen. `workflow next` never re-runs `preflight <ref>`: at `preflight` it completes over the recorded `change.preflight.v1` outcome and requires every active flag to be confirmed, at `gates` it completes over the recorded `delivery.quality-gates.v1` outcome, at `dod` it requires `criteriaProved` and `ownerGatesCleared`, and at `pr` it requires `ownerGatesCleared`. A flag confirmed after a committed preflight reopens it once, with the confirmation's deterministic event key in the landing commit body. Re-verification on a moved base belongs to `verify gates` and the merge transaction ([Workflow Family](feature-workflow-family.md)).
- **Pre-review static check gate at delivery completion (F-14):** when `workflow next` completes the `delivery` state, before any review can start, the tool runs the repository's static checks through the production default real-spawn runner that starts each `GATE_STEP_TABLE` argv vector as a child process in the repository cwd, in its own process group, and kills that group at the deadline (SIGTERM, then SIGKILL). The runner is the adapters host seam `createHostSpawnTreeRunner` in `packages/adapters/src/host/index.ts` beside `createHostSpawnRunner`; it forwards `SIGINT`, `SIGTERM` and `SIGHUP` received by the CLI process to the check process group and keeps the `SIGKILL` escalation timer referenced until it fires. The default set is the four cheap checks `pnpm lint`, `pnpm format:check`, `pnpm check:boundaries` and `bun run scripts/checks/new-code-naming.ts`, or the ordered unique subset a contract cites in the optional additive `work.staticChecks` field from those same four (no migration; an absent field runs the default four). The checks run sequentially and stop at the first failure or timeout under a shared 180 000 ms total budget; an exhausted budget before a check starts refuses `verify.gates.failed` naming the budget exhaustion with no output tail. A failure or timeout stops the lane before review with `verify.gates.failed` naming the check identifier, the reported failing repository-relative file and a bounded redacted output tail of at most 512 characters, appends no completion event and routes the refusal back to `@coder` to fix and re-run `workflow next`; an absent static-check runner seam fails closed with `verify.gates.unavailable`. The failing file is read only from the first error-severity diagnostic across the recorded Biome lint, Biome format, depcruise and `FAIL <rule>:` shapes (Biome warnings and infos are skipped; absolute, parent-relative and redacted paths are skipped), and the tail is the bounded excerpt of that error diagnostic's own block when one is reported. A clean set appends only the one completion event and never runs `pnpm check` or a whole-repository `bun test`. The quality gates phase, gate tiers, gate sets, CI and the full battery stay after review unchanged; `step done` runs no static check.
- **Phase reopening (F-5):** Phases are **not strictly linear**. When a gap is discovered in a later phase, `@pm` reopens the relevant earlier phase and re-delegates. Critically, a DoR `NOT_READY` reopens an **artifact-creation phase** (`specification`, `test_planning`, or `delivery_planning`) — **never `delivery`**. Review remediation, quality-gate fixes, and DoD gaps reopen `delivery` (or the relevant phase). Every reopening triggers a `retro` note in `chg-<ref>-pm-notes.yaml`.
  - **One contract, written in three typed passes.** Phases 2–4 keep their names and remain **strictly sequential**: `specification` writes the contract's goal, criteria, facts and decisions; `test_planning` writes its proofs (with `@acceptance-author` writing the acceptance tests first when the `security` or `data` flag is set, in the declared `executor: acceptance-author` phase ahead of every coder phase and inside the declared acceptance test path); `delivery_planning` writes its work section, then runs `lint change` and `preflight`. Each pass is a typed write through the `contract` family and each must validate before the next begins, so the change has one artifact rather than three that restate each other. A downstream reader that finds a gap reopens the owning phase and `@contract-author` corrects the contract through `contract revise`; the run does not create a second document. See the "Canonical DoR Trap" anti-pattern in [change-lifecycle.md](../../guides/change-lifecycle.md).
- **Artifact set (F-6):** Each change lives under `doc/changes/YYYY-MM/YYYY-MM-DD--<workItemRef>--<slug>/` and carries the tool-written contract, the pm-notes ledger, the capsule event log and the memory candidates, plus optional ones; a change on the earlier shape carries its specification, test plan and plan instead ([Change Contract](feature-contract.md)). The folder/branch/naming convention is defined authoritatively in [doc/guides/unified-change-convention-tracker-agnostic-specification.md](../../guides/unified-change-convention-tracker-agnostic-specification.md); this spec does not restate it.
- **Typed working state (F-9):** The PM's open blockers, questions, owner gates and decisions live in the tool-written `chg-<workItemRef>-open-items.yaml` store, written only through the `blockers` change arm, the `decisions` family and `state repair` under one write transaction. The PM prompt and the lifecycle prompts use those typed commands and do not hand-edit the pm-notes typed collections; the free-form `notes` stay prose. The store, its schema and the transaction are specified in [Typed Open-Items Store](feature-open-items-store.md) and [Change Write Transaction](feature-change-write-transaction.md), and the detection and repair path in the `lint --open-items` target ([pm-notes lint and phase transitions](feature-pm-notes-lint-and-phase-transitions.md)).
- **Phase-7 documentation reconciliation and gap closure (F-7):** At `system_spec_update` (phase 7), `@doc-syncer` reconciles all affected current-truth docs, including `doc/00-index.md`, `doc/guides/**`, `doc/overview/**`, `doc/spec/**`, `doc/contracts/**`, `doc/domain/**`, `doc/quality/**`, `doc/ops/**`, `doc/diagrams/**`, and `doc/decisions/**`.
  - Missing/stale/incomplete documentation is resolved in-change (reconcile existing docs or create missing docs when the change introduces/exposes enduring behavior or concepts).
  - Feature specs are one gap type: if a modified feature area warrants `doc/spec/features/feature-<slug>.md` and none exists, `@doc-syncer` authors the missing first spec in-change; existing specs are reconciled, not re-authored.
  - Documentation gap closure is implemented as doc artifacts in the same change and reviewed at the PR gate; no tracker ticket is created for documentation coverage handoff.
  - A repo-internal visibility aid (`scripts/spec-coverage-snapshot.sh`) makes the feature-specs-present vs changes-touching-feature-areas ratio computable to detect silent coverage erosion without manual audits.
  - **Registration ordering for a new page.** A new current-truth page authored in this phase is written into the working tree and is not committed alone: the post-doc-sync registration step adds its forbidden-literal registration entry and its `doc/00-index.md` row, and the commit that carries the page carries those entries and rows, landing before the `delivery` state records its completion when its guard passes. No committed tree therefore exists with a new page unregistered or with a registration entry for an absent page, and the registration step writes no page body. An existing document present at the corpus baseline takes no registration entry; it gains an index row only.
  (Authoritative behavior: `.opencode/agents/doc-syncer.md`; mirrored in [doc/guides/change-lifecycle.md](../../guides/change-lifecycle.md) phase 7.)
- **Git-operations responsibility model (F-8):** A single source of truth governs git operations across the agent/command team: the **orchestrator of a phase owns the commit trigger** for that phase's output, and **lifecycle commits route through the `commit` primitive (standalone or the derived `commit --from-phase`)** (`/commit` invokes the same primitive). The PM ensures the change branch before its first delegation and invokes `commit` after each delegated lifecycle phase returns (autonomous mode); manual commands keep their branch-ensure step and invoke `/commit` after the agent returns; `@coder` commits per delivery plan phase through the primitive (the delivery exception). The delegated artifact agents (`@contract-author`, `@acceptance-author`, `@doc-syncer`, `@reviewer` local mode, `@decision-advisor`, `@readiness-reviewer`) are **pure writers** — zero git operations — with one lifecycle exception: `@acceptance-author` records its declared phase steps and commits its declared acceptance suite first through `commit --from-phase <acceptance phase>` under the `acceptance-author` identity, before `step done` and before any coder phase. `@committer` is a thin executor that invokes `commit`; it performs no staging, no direct `git commit`, no re-stage/amend loop, and no independent message composition. Lifecycle state is written only through the `workflow` family and the progress events it folds. The full responsibility model (branch owner per mode, commit-trigger owner per phase, primitive routing) is documented in [doc/guides/change-lifecycle.md](../../guides/change-lifecycle.md) ("Branch and Commit Responsibility Model").
- **Change shape (F-11):** A change is `light`, `flagged` or `phased`, derived from its contract in one order — three or more declared phases reads `phased`; below that count an active flag reads `flagged`; below that a decision whose stored entry carries the record it needed reads `phased`; and neither reads `light`. The shape is derived once from the contract and read by the workflow fold, the role bundles, the readiness gate and the verifier, so no two surfaces disagree: a `light` change omits `pre_code_read` and requires the `lite` phase set, while a `flagged` or `phased` change runs the pre-code reader and requires the `full` set. The shape is neither the delivered plan `tier` (`full` or `lite`) nor the pm-notes `variant`: those two remain the ceremony and verification vocabulary, and the closed #154 tier-selection proposal is superseded by the three shapes ([Workflow Family](feature-workflow-family.md), [Machine-Readable Plan Schema](feature-plan-schema.md)).
- **Delivery-phase release precondition (F-10):** The `delivery` phase carries one release precondition: the delivery adds its changeset before its first gate run. A delivery that changed release-affecting surface and has not added its changeset is a gate precondition, not a test failure, and it is named as one. The repository's gate chain answers this before any test process starts: the fast changeset pre-check classifies the delivery's changed paths against the base anchor (the merge base of `origin/main-tools` and `HEAD`) and exits `0` `satisfied` (documentation-only paths, or at least one added changeset), `1` `missing-changeset`, or `2` `cannot-classify` (unresolvable base, not a repository, malformed invocation). `cannot-classify` is never a pass. The pre-check runs ahead of the gate battery on both wired surfaces — the battery runner's pre-spawn seam and the aggregate chain's step immediately before `pnpm test` — so a missing changeset spawns no test process, while a satisfied answer leaves the battery's verdict and cost unchanged. The order is stated on the four surfaces a lane reads (the `@coder` definition, `/run-plan`, `/check`, `/check-fix`) and in exactly one sentence of the lifecycle guide's `### 6) delivery` section; `@runner` stays a neutral executor. The boundary, the exit contract, and the aggregate chain are specified in [Quality Gates and PR/MR Workflow](feature-quality-gates-and-pr.md); the durable decision is [TDR-0083](../../decisions/TDR-0083-release-gate-docs-only-boundary-by-changed-paths.md).

### Cross-repository change

One change may span several member repositories of one product group. It remains
one change: one ticket, one lifecycle over the same eleven phases, one change
folder holding one spec, one plan, one test plan, and one pm-notes document, and
no per-member change folder.

- **Declared member set.** The member repositories, the slice each delivers, each
  member branch, and each member's gate identifiers are declared once in the
  plan's additive `members[]` (see [Machine-Readable Plan Schema](feature-plan-schema.md)).
  A change that declares no members is the single-repository change described on
  this page.
- **One delivery with per-member branches and pull requests.** The delivery phase
  still executes the plan's phases; each member carries its own branch and its own
  pull request, and the queue represents each member as its own entry and lane
  (see [Scheduling Engine](feature-scheduling-engine.md)). A member whose declared
  prerequisite has not landed is held and its start is refused until that
  prerequisite lands, so the declared dependency order holds across repositories.
- **One shared definition of done.** The gate verdict is one verdict over the
  whole member set rather than one member's evidence: `verify gates` reports
  `definitionOfDone` with a per-member CI reading and verdict, the ordered landing
  evidence, and the blocking members (see [Verify Gates](feature-verify-gates.md)).
  The change is green only when every declared member is `pass`; an unavailable CI
  reading or an unresolvable declared gate identifier blocks the change instead of
  passing it, and a partly landed change is never reported as done. `dod_check`
  still verifies the acceptance criteria and the completed plan phases as it does
  for any change.
- **One review flow.** Review covers the declared member pull-request set in one
  run with one verdict per member and no member reviewed twice; the run identity
  is stable over the declared set, so a second run over an unchanged set adds no
  verdict (see [Verify Gates](feature-verify-gates.md)).
- **Per-member closeout.** The post-merge transaction reports every member with
  its branch, merge-truth landing, and its own cleanup and issue-closure outcome,
  and retires each landed member's queue entry independently (see
  [Closeout Transaction](feature-closeout.md)).
- **Unchanged gates and artifacts.** DoR, DoD, artifact authoring, phase
  reopening, and the git-operations responsibility model apply to a
  cross-repository change exactly as to any other change; the member set is plan
  data, not a second lifecycle.

### The Mandatory Per-Change Artifact Set

| Artifact | Purpose | Mandatory |
|----------|---------|-----------|
| `chg-<ref>-contract.yaml` | The change contract under `change.contract.v1`: goal, criteria, facts, decisions, proofs, work and flags, written only through the `contract` family | Yes |
| `chg-<ref>-spec.md` | Earlier-shape canonical specification (problem, goals, AC, DoD), read through the compatibility projection | Only for a change on the earlier shape |
| `chg-<ref>-test-plan.md` | Earlier-shape test strategy and traceability to AC | Only for a change on the earlier shape |
| `chg-<ref>-plan.yaml` | Earlier-shape machine-readable plan validated by `plan validate`; the plan source only when no contract exists | Only for a change on the earlier shape |
| `chg-<ref>-plan.md` | Earlier-shape markdown plan, classified `plan.format.legacy-markdown` | Only for a change on the earlier shape |
| `chg-<ref>-pm-notes.yaml` | PM phase tracking and retro notes; its `blockers`, `open_questions` and `decisions` collections are admitted but are not a write target (git-committed) | Yes |
| `chg-<ref>-open-items.yaml` | The typed working state: open blockers, questions, owner gates and decisions, written only through the typed commands; an absent file is verified-empty | Created by the first typed write |
| `doc/decisions/<TYPE>-<zeroPad4>-<slug>.md` | Decision record for a major/precedent-setting decision | Optional |

### Two Gated Acceptance Checks (DoR / DoD)

The lifecycle is bracketed by two gates that mirror each other:

| Gate | Phase | Owner | When | Checks |
|------|-------|-------|------|--------|
| **Definition of Ready** | 5. `dor_check` | `@readiness-reviewer` | Before code, on a `flagged` or `phased` change | The contract vs ticket + existing system spec; spec_completeness, ac_quality, plan_coverage, test_traceability, cross_artifact_consistency, etc. A `light` change runs no pre-code reading and its coder is its first reader |
| **Definition of Done** | 10. `dod_check` | `@pm` | After code | All phases complete; all plan phases done with evidence; all AC satisfied; every criterion proved by a fresh candidate `PASS` with available evidence or an authorized unexpired `WAIVED` exception, with owner add-ons and watchlist owner gates cleared |

### User Flows

```
Autopilot:   @pm deliver change <ref>   → @pm drives all 11 phases, delegating per phase
Manual:      /plan-change → /write-contract
             → /check-readiness → /run-plan → /sync-docs → /review → /check → /pr
```

### Edge Cases & Error Handling

- **DoR stalemate:** after 3 `NOT_READY` iterations, escalate to human.
- **Trivial-change DoR bypass:** an explicit, recorded override (workItemRef, triviality rationale, human approver, date) in `pm-notes.yaml` is the **only** DoR bypass; no silent skip exists.
- **Phase reopening after code:** if `quality_gates` reveals missing implementation, reopen `delivery` and delegate to `@fixer` / `@coder`.

## Technical Architecture & Codebase Map

### Core Components

| Path | Component | Responsibility |
|------|-----------|----------------|
| `.opencode/agents/pm.md` | PM agent (orchestrator) | Owns the lifecycle; delegates phases; manages ticket via MCP; phase definitions live here |
| `.opencode/agents/contract-author.md`, `.opencode/agents/acceptance-author.md` | Contract and acceptance authors | Phases 2–4 (specification, test_planning, delivery_planning) through the `contract` family; the acceptance author is invoked only by the `security` and `data` flags |
| `.opencode/agents/readiness-reviewer.md` | Readiness reviewer | Phase 5 (dor_check) — authoritative DoR gate |
| `.opencode/agents/coder.md` | Coder agent | Phase 6 (delivery) — executes plan phases |
| `.opencode/agents/doc-syncer.md` | Doc-syncer agent | Phase 7 (system_spec_update) — reconciles affected current-truth docs and closes documentation gaps in-change; includes first-authoring missing feature specs when warranted |
| `.opencode/agents/{reviewer,runner,fixer,committer,pr-manager}.md` | Verification & finalization agents | Phases 8–11 |
| `doc/guides/change-lifecycle.md` | Lifecycle guide | Human-readable mirror of the 11 phases (status: Draft; prompts authoritative) |
| `doc/guides/definition-of-ready.md` | DoR guide | Human-readable mirror of the DoR gate (status: Draft; `@readiness-reviewer` prompt authoritative) |

### Key Agent Boundaries

- `@pm` orchestrates but does **not** implement, debug, or run gates, and commits only through the `commit` primitive (directly or through the thin `@committer`); it delegates to `@coder`, `@fixer`, `@runner`. In autonomous mode the PM ensures the change branch before its first delegation and follows the state the tool records: `workflow next <ref>` records each state completion when its guard passes, so the transition and its evidence land in one commit. At `dod_check` the PM reads `brief change <ref>`'s `definitionOfDone`, records obligation waivers through `blockers answer --waiver`, materializes owner gates and watchlist gates with `blockers sync`, and pins vault bodies through `evidence keep <ref> <evidence-ref> --role pm|ceo`.
- Delegated artifact agents (`@contract-author`, `@acceptance-author`, `@doc-syncer`, `@reviewer` local mode, `@decision-advisor`, `@readiness-reviewer`) are **pure writers**: they produce their artifact and return with zero git operations (no branch, staging, or commit logic). The orchestrator (PM, command, or `@coder`) owns the commit trigger. The lifecycle pure-writer exception is `@acceptance-author`: it writes the accepted criteria and acceptance tests first in its declared acceptance phase and path, commits its declared acceptance suite first through `commit --from-phase <acceptance phase>` under the `acceptance-author` identity (before `step done` and before any coder phase), and records each declared step of its phase with `step done --role acceptance-author`; `@coder` runs the declared candidate obligations, records the evidence reference, and never edits or commits a declared acceptance test path; `@reviewer` requests mutation or removal through `obligation mutate` rather than editing a file, and reports a survived mutation as a material `coverage` finding.
- `@committer` is a thin executor that invokes `commit`; it performs no direct staging, commit, re-stage, or amend, and every commit passes the primitive's secret/credential scan, `tmp/`/`.ai/local/` exclusion, and diff-derived Conventional Commit derivation.
- `@doc-syncer` reconciles affected current-truth docs and closes documentation gaps in-change, including first-authoring a missing feature spec when a modified feature area warrants one. It never modifies source code or change artifacts, and never creates a tracker ticket for documentation coverage handoff.
- The workflow state table in the workflow contract and the phase definitions in `.opencode/agents/pm.md` are the operational source of truth for the state list; the guide mirrors them.

### Delivery execution lanes

The eleven phases are executed by a session. The typed dispatch lane is the engine that runs one, and it is parity-complete for the eleven result classes and the shell's supervision semantics: a durable per-ref lane record, an atomic admission verdict, recorded-attempt resume, the tracker retry ladder, the stall termination, the in-process bounded restart loop, and the resolved spawn identity, title, and lifecycle prompt. It has no shell dependency: every harness process is a fixed argv with no shell and no script path, and the offline parity battery reproduces the eleven classes with no live network, no real child process, and no wall-clock assertion ([Dispatch Engine](feature-dispatch-engine.md)).

A dispatched work item's whole lifecycle runs in its own linked worktree: dispatch provisions it detached at the base tip after the lane lease is claimed and before `clarify_scope`, the lane's own intake creates its delivery branch inside it, dependencies and the gate build are in place before the first phase, and the lane's working directory is the worktree from `clarify_scope` to `pr_creation`. Merge lands through the provider API and defers the branch deletion to closeout while the branch is held by the lane's worktree; closeout preserves the lane's runner logs under a byte cap, then removes the worktree and the branch only after the merge is confirmed, and with several lanes of one repository live it removes only the closing lane's own. The main checkout stays on the base branch and clean for the whole lane, so an operator can keep working while a lane delivers. At `pr_creation` the lane's own session acts — `sync <ref>`, the post-sync commit-range gate, the synced-head `push <ref>`, the CI-only `verify gates <ref> --head <sha>` read, and the evidence `push <ref>` — are typed-lane behaviour that the bash fallback does not perform ([Autonomous Delivery](feature-autonomous-delivery.md)).

The shell entry points remain the documented fallback and stay executable. Their retirement is a separate owner act, not a consequence of the typed lane reaching parity; until that act, a repository in `dual-run` keeps the shell as its authoritative path and the typed lane records evidence beside it ([Autonomous Delivery](feature-autonomous-delivery.md)).

## Non-Functional Requirements

| ID | Category | Requirement | Threshold |
|----|----------|-------------|-----------|
| NFR-1 | Determinism | Every change follows the same 11-phase gated sequence | 100% of changes |
| NFR-2 | Gating | DoR (phase 5) and DoD (phase 10) are hard gates | No silent DoR bypass; only a recorded trivial override |
| NFR-3 | Traceability | Every change carries the 4 mandatory artifacts under the convention folder | 4/4 per change |
| NFR-4 | Reopening discipline | DoR `NOT_READY` reopens an artifact phase, never `delivery` | Zero `delivery` reopenings from DoR |
| NFR-5 | Documentation completeness & governance | Phase 7 must leave no unresolved documentation gaps across affected current-truth docs; for feature specs, author only the first spec of an unspecced modified feature area and reconcile existing specs; no tracker ticket for documentation coverage handoff | Zero unresolved doc gaps; zero re-authored feature specs; zero auto-tickets |
| NFR-6 | Release precondition before the first gate run | The delivery adds its changeset before its first gate run; a non-satisfied pre-check stops the run before any test process starts, and `cannot-classify` is never a pass | Zero battery spawns on `missing-changeset` and `cannot-classify`; zero silent passes |

## Quality Assurance Strategy

### Testing Approach

| Level | Scope | Notes |
|-------|-------|-------|
| Manual | Lifecycle walk-through | Deliver a change via autopilot and via manual commands; verify all phases run and gate |
| Structural | Artifact presence | Each change folder contains the 4 mandatory artifacts |
| Grep | Phase count | The lifecycle is described as **eleven** phases; `system_spec_update` = phase 7 (no stale shorter-phase phrasing) |
| Structural | Typed working state | The artifact set names the open-items store and its typed writers; no prompt-facing text instructs a hand edit of the pm-notes typed collections |
| Structural | Registration ordering | A new current-truth page is registered and indexed in the commit that carries it, before the state completion |
| Grep | Documentation gap closure | Phase 7 wording states reconciliation + in-change gap closure across current-truth docs; no language that allows unresolved documentation gaps to pass silently |
| Structural | Delivery release precondition | The delivery-capability wording states the changeset-before-the-first-gate-run order and the pre-check's three exits; the four prompt surfaces and the guide's `### 6) delivery` sentence pin the same phrase (`tests/checks/changeset-lifecycle-guidance.test.ts`); a missing phrase fails by name |
| Behaviour | Obligation guard and run legs | `tests/checks/obligation-guard.test.ts`, `tests/behaviour/preflight-obligations.test.ts`, `tests/behaviour/obligation-run-legs.test.ts`, `tests/behaviour/obligation-statuses-red-kinds.test.ts`, `tests/behaviour/obligation-command-policy.test.ts` — guard fields, method slot, base and candidate legs, statuses, red kinds, policy refusals |
| Behaviour | Acceptance boundary | `tests/behaviour/acceptance-author-guard.test.ts` — flag gating, phase-order refusal, acceptance-test-path declaration refusal, declared acceptance test path and coder immutability, the step-order guard in `step done`, and the commit-order guard in `commit` reusing `commit.atomic-abort` with the `acceptance-author` identity admitted |
| Behaviour | DoD, waiver, watchlist and mutation | `tests/behaviour/definition-of-done-obligations.test.ts`, `tests/behaviour/obligation-waiver.test.ts`, `tests/behaviour/obligation-watchlist.test.ts`, `tests/behaviour/blockers-owner-gate.test.ts`, `tests/behaviour/obligation-mutate.test.ts`, `tests/behaviour/obligation-mutate-removal.test.ts` |
| Behaviour | Evidence vault | `tests/behaviour/evidence-vault-identity.test.ts`, `tests/behaviour/evidence-vault-provenance.test.ts`, `tests/behaviour/evidence-vault-retention.test.ts`, `tests/behaviour/verification-evidence-concurrency-rehearsal.test.ts` — the extended identity and provenance suites cover deterministic `delivery.evidence.package.v1` archive and export with destination refusals and no absolute host path, the closed `video` kind with `get --out` raw-byte retrieval and refusals, and byte-for-byte idempotent unpack restore and refusal cases beside the retained T5 vault invariants |

## Dependencies & Risks

- **Depends on:** the full agent team (every phase has a dedicated agent).
- **Depends on:** the Unified Change Convention for folder/branch/naming (`doc/guides/unified-change-convention-tracker-agnostic-specification.md`).
- **Risk:** Guide drift — the lifecycle guide is `status: Draft`; the `@pm` prompt is the operational source of truth. Mitigated by the "prompt wins" rule recorded in `definition-of-ready.md`.

## Related Documentation

- **Lifecycle guide (canonical detail):** [doc/guides/change-lifecycle.md](../../guides/change-lifecycle.md) — full 11-phase sections, mermaid diagram, PM notes structure, reopening table.
- **Milestone governance:** [feature-milestone-governance.md](feature-milestone-governance.md) — the phase-1 attachment precondition and the operating rule.
- **PM agent prompt:** `.opencode/agents/pm.md` — phase definitions, delegation inventory, workflow steps.
- **Change convention:** [doc/guides/unified-change-convention-tracker-agnostic-specification.md](../../guides/unified-change-convention-tracker-agnostic-specification.md) — `workItemRef`, folder/branch naming.
- **Definition of Ready:** [definition-of-ready.md](../../guides/definition-of-ready.md) — phase 5 gate (mirror; `@readiness-reviewer` prompt authoritative).
- **Definition of Done:** [definition-of-done.md](../../guides/definition-of-done.md) — phase 10 gate.
- **System bootstrap:** [AGENTS.md](../../../AGENTS.md) — the 11-phase owner/agent table ("Delivery process").
- **Sibling spec:** [feature-quality-gates-and-pr.md](feature-quality-gates-and-pr.md) — phases 8–11 (review_fix, quality_gates, dod_check, pr_creation) are that spec's scope; it also states the changeset pre-check that runs ahead of the gate battery.
- **Release gate boundary:** [TDR-0083](../../decisions/TDR-0083-release-gate-docs-only-boundary-by-changed-paths.md) — the five documentation-only classes, the single classification core and base anchor, the three-way pre-check verdict, and the changeset-before-the-first-gate-run rule.
- **Cross-repository surfaces:** [feature-plan-schema.md](feature-plan-schema.md) (the member declaration), [feature-scheduling-engine.md](feature-scheduling-engine.md) (per-member entries and ordering), [feature-verify-gates.md](feature-verify-gates.md) (the shared definition of done and review flow), and [feature-closeout.md](feature-closeout.md) (the per-member report).
- **Execution lanes:** [feature-dispatch-engine.md](feature-dispatch-engine.md) (the typed lane that runs one session and its parity proof boundary) and [feature-harness-adapters.md](feature-harness-adapters.md) (the session port and the terminate operation).
- **Finalization verification:** [feature-verify-change-and-exit-taxonomy.md](feature-verify-change-and-exit-taxonomy.md) — the read-only ledger verdict and delivery-result exit taxonomy used at `dod_check`.
- **Typed working state:** [feature-open-items-store.md](feature-open-items-store.md), [feature-change-write-transaction.md](feature-change-write-transaction.md), and [feature-commit-primitive.md](feature-commit-primitive.md) — the open-items file, the one write transaction its writers and `state repair` run, and the commit path every typed write uses.
- **Verification evidence:** [feature-verify-gates.md](feature-verify-gates.md) and [feature-quality-gates-and-pr.md](feature-quality-gates-and-pr.md) — the obligation run legs, statuses and red kinds, waivers, watchlist owner gates, mutation and removal checks, the #93 execution-evidence gate, and the host-level evidence vault with its eight verbs (`put`, `show`, `get`, `list`, `keep`, `archive`, `unpack`, `export`), the deterministic `delivery.evidence.package.v1` package, the closed kinds including `video`, destination refusals, `get --out` raw-byte retrieval and byte-for-byte unpack restore; [feature-contract.md](feature-contract.md), [feature-preflight.md](feature-preflight.md) and [feature-plan-schema.md](feature-plan-schema.md) state the obligation guard and acceptance-author phase boundary.

## Merge-gate stage

`dod_check` verifies ledger and acceptance completeness; `verify change` verifies the ledger only; [`verify gates`](feature-verify-gates.md) evaluates the config-declared merge battery and appends its verification record; the [`merge` transaction](feature-merge-verify-deploy.md) lands only over a fresh verification; human review and approval remain external.
