---
id: ADR-0015
decision_type: adr
status: Proposed
created: 2026-12-21
decision_date: null
last_updated: 2026-12-21
summary: "GH-573: under main-tools strict up-to-date, enforce_admins, required linear history and the provider-side squash landing, no batch is adopted — one landing per CI run is kept and about 22 landings in 17 hours accepted — because batch and stacked landings cannot make each landed head a tested head without re-verifying every synced head, and the GitHub merge queue needs protection, merge-method, CI-trigger and landing-contract changes that are out of scope and unavailable on a user-owned public repository; revisit if the protection rule changes or CI drops well under 20 minutes."
owners:
  - "Juliusz Ćwiąkalski"
service: "delivery-os landing policy: merge path, lane sync budget, CI workflow and main-tools branch protection"
decision_scope: repo
ados_distribution: internal
review_date: null
business_impact: "Sets the multi-PR landing policy for the delivery lifecycle while keeping every landing backed by an exact tested head: it records why batching or stacking does not reduce verification under the current protection and why the platform merge queue is not adoptable without an out-of-scope platform and contract change."
customer_impact: "Operators keep the current one-landing-per-CI-run flow at about 22 landings in 17 hours; a ready head still invalidates the other ready heads after each landing, so the invalidation cost is accepted rather than hidden until the protection rule or CI duration changes."
classification:
  domains: [architecture, delivery-lifecycle, ci, operations]
  archetype: policy
  environment: complicated
  rigor: R2
  reversibility: moderate
  stakes: medium
  urgency: high
  uncertainty: medium
  blast_radius: team
  recurrence: recurring
governance:
  driver: "@decision-advisor (GH-573 clarify_scope and PH-01-S01 route the multi-PR landing policy to a decision record)"
  decider: "Juliusz Ćwiąkalski — human acceptance at the GH-573 pull-request review; AI does not accept this R2 record"
  contributors:
    - "@pm (GH-573 intake, scope and owner comment evidence)"
    - "@contract-author (GH-573 contract DEC-01..DEC-03, VFACT-01..VFACT-16, proofs)"
    - "@readiness-reviewer (round 1 coverage findings RFIND-03, RFIND-04 and RFIND-05)"
    - "@decision-advisor (repository investigation, cost model and this record)"
  reviewers:
    - "@readiness-reviewer"
    - "@reviewer"
    - "Human owner (GH-573 pull-request review — this record fixes the multi-PR landing policy)"
  performers:
    - "@decision-advisor (PH-01: this record)"
    - "@doc-syncer (PH-02: index publication and named-guide reconciliation; no behavior change)"
  informed:
    - "Operators and delivery coordinators running ready pull requests"
    - "The coordinator and @pm prompts that call merge and sync"
    - "GH-565 and GH-541 owners (separate work, not absorbed here)"
ai_assistance:
  used: true
  roles: [repository-analyst, researcher, analyst, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "The main-tools branch-protection rule changes (strict up-to-date, enforce_admins, required_linear_history, required status contexts, or merge-queue/merge-method settings) OR CI time for one landing drops well under 20 minutes: revalidate this choice, because the per-landing invalidation cost or the available platform options have materially changed."
  - "GitHub merge queue becomes available and representable for this repository (for example organization ownership or plan, a protection rule requiring a merge queue with the squash merge method, a merge_group CI trigger, and a decision amending ADR-0012's closed landing union): re-evaluate Option 2 against Option 4."
  - "Landing throughput falls materially below the accepted ~22 landings in 17 hours for consecutive windows, or slot waits and stale-head gate cancellations materially exceed the 2026-12-21 evidence (22 to 35 minutes recent, 30 to 67 minutes with 7 queued delivery-stage lanes): reopen the batch, queue and stacked options."
  - "GH-565 (landing class and CEO wake for an open gate, OPEN) or GH-541 (engine-driven re-sync of open lanes, CLOSED) delivers behavior that changes landing wake or open-lane sync cost: re-evaluate; neither is absorbed by this record."
  - "The delivered gate-outcome reuse or merge-evidence identity changes to permit a sound combined-tip verification of every landed head without weakening one-landing-one-verification: re-evaluate Option 1 or Option 3."
links:
  related_changes: ["GH-573", "GH-349"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/spec/features/feature-merge-verify-deploy.md"
    - "doc/spec/features/feature-adapter-ports.md"
    - "doc/spec/features/feature-dispatch-engine.md"
    - "doc/spec/features/feature-config-layer.md"
    - "doc/spec/features/feature-quality-gates-and-pr.md"
    - "doc/spec/features/feature-verify-gates.md"
  contracts:
    - "packages/cli/src/commands/merge.ts"
    - "packages/cli/src/commands/sync.ts"
    - "packages/core/src/app/queue.ts"
    - "packages/core/src/contracts/error-table.ts"
    - "packages/core/src/contracts/ports.ts"
    - "packages/core/src/contracts/adapter-capabilities.ts"
    - "packages/core/src/config/defaults.ts"
    - ".github/workflows/ci.yml"
    - ".github/workflows/pr-base-guard.yml"
  diagrams: []
  decisions: ["ADR-0012", "TDR-0094", "TDR-0033", "TDR-0081", "TDR-0083"]
  experiments: []
  metrics: []
  roadmap_items: ["M6"]
---

# ADR-0015: Multi-PR Landing Policy Under Strict Up-to-Date Squash Landings — No Batch by Default

## Context

GH-573 is a discovery whose exit is one owner-accepted decision record in `doc/decisions/` for how several ready pull requests can be verified once and landed in one CI period under the integration branch's protection and the delivered provider-side squash landing. The investigation read the delivered merge path, the lane sync budget, the CI workflow, the `main-tools` branch protection rule and the GitHub merge queue constraints; the facts are recorded in Evidence below. This record is decision-only: it implements no option and changes no branch protection, merge method, CI workflow or landing contract, and it does not absorb GH-565 (landing class and CEO wake for an open gate, OPEN) or GH-541 (engine-driven re-sync of open lanes, CLOSED).

**Relationship to ADR-0012.** ADR-0012 ("Provider-Side Landing Is the Lifecycle Merge Path — One Mechanism, Exact-Head Guards, and Typed Sync-Required Outcomes") delivered the single landing mechanism: `merge` composes the closed `merge-delivery-request` operation with the `squash` strategy only, an optional expected-head guard (`expectedHeadSha`) bound to the verified head, at most one landing call per invocation, provider-asserted merged truth as the only landing verdict, and typed `merge.sync-required` outcomes. Force, branch-protection bypass, auto-merge, merge queues, rebase and merge-commit strategies are not representable in that contract (`doc/spec/features/feature-adapter-ports.md:143`; `packages/core/src/contracts/ports.ts`). ADR-0015 **extends and conditions** that landing path with a multi-PR landing policy **under the same provider-side squash landing and exact-head guard**; it **does not supersede or reopen ADR-0012**. Any later option that needs a merge queue, auto-merge or another landing strategy would require its own decision amending ADR-0012's closed landing union, not a reinterpretation of this record.

The situation that prompts the decision is the delivery window under strict serialization. On 2026-12-21 `main-tools` protection requires branches to be up to date before merging (`required_status_checks.strict=true`), applies to administrators (`enforce_admins.enabled=true`), requires linear history (`required_linear_history.enabled=true`), and names eight required status contexts. The repository allows squash, merge-commit and rebase merges, does not allow auto-merge, and is a public repository owned by a user account. Because a squash landing creates a new base commit, every other ready head is behind the new base; each one must sync (one bounded fetch and one append-only merge, creating a new head), which invalidates both its full quality-gates battery and its pull-request CI run. A full battery takes about 37 to 40 minutes active over about 17,272 to 17,292 tests across about 1,988 files, and the shipped default `verify.max-concurrent-gate-batteries` is 2 with no repository override, capping host capacity at about three batteries per hour before slot waits.

On 2026-12-21 GH-601 landed at 13:20Z (squash `af2501382`, touching only `doc/changes/**`) and every other lane at `bb448195f` had to sync, refresh proofs and queue a new battery; six gate operations on stale heads were cancelled at 13:32 to 13:35Z. Recent slot waits (`gate.outcome.waitSeconds`) were 22 to 35 minutes, and observed waits reached 30 to 67 minutes with 7 queued delivery-stage lanes. The ticket records a median pull-request CI of 41 minutes over 23 merged pull requests from 2026-12-13 to 2026-12-16, about 22 landings fitting in 17 hours at one CI run per landing, five ready pull requests landing one every 44 to 72 minutes on 2026-12-15, and on 2026-12-16 after #570 merged GH-549 needed a merge commit and new CI run while GH-467's sync conflicted and needed a hand-written merge commit.

Three rules frame every option: **one ticket, one pull request**; **a squash landing**; and **one landing, one verification** (each landed head is a tested head). The ticket evaluates four options against those rules and for each asks for the CI time of three ready pull requests and the effect on all three rules: (1) batch landing by the product; (2) the platform merge queue; (3) stacked landings; and (4) no batch, keeping one landing per CI run and accepting about 22 landings in 17 hours.

## Problem Framing (Clarified)

The decision question is: **which multi-PR landing policy may the delivery lifecycle adopt so several ready pull requests are verified and landed efficiently while every landed head remains a tested head under the current squash landing and `main-tools` protection?**

Two symptoms hide one root cause.

- **Root cause — a landing moves the base under strict up-to-date.** Under `strict=true` + `enforce_admins=true` + `required_linear_history=true` + squash landing, each landing produces a new base commit; every other ready head is now behind that base and must sync, which creates a new head SHA. Both the full quality-gates outcome and the pull-request CI status contexts are bound to the head that ran them, so the new head invalidates both. The host admits only two gate batteries at once, so invalidation turns into 22 to 35 minute slot waits (30 to 67 minutes with 7 queued lanes), cancelled stale-head work, and a serial landing cadence.
- **Symptom A — one landing invalidates many.** A single small landing (GH-601, touching only `doc/changes/**`) forced every other lane to sync, refresh proofs and queue another 37 to 40 minute battery; six stale-head gate operations were cancelled.
- **Symptom B — the tempting fixes collide with the rules or the platform.** A batch that lands several pull requests one by one meets the up-to-date rule once per landing; stacked branches lose their ancestry when the bottom change is squashed; and the GitHub merge queue is not representable in the delivered landing contract, is not enabled on `main-tools`, has no `merge_group` CI trigger, and per GitHub's documentation is available for public repositories owned by an organization (or private organization repositories on GitHub Enterprise Cloud), while this repository is public and owned by a user.

The problem is therefore not "add a queue" or "batch harder". It is: **state which option keeps every landed head a tested head under the current protection and contract, and accept or reject the remaining options explicitly with their cost.** No real measurement of three ready pull requests or of a batch of three exists today; the record states estimates with their derivation and measurement method, and a real measurement needs a moment with three ready pull requests provided by the owner or delivery session (contract OQ-01).

## Constraints (Hard Requirements)

### C-1: One ticket, one pull request

- **Statement:** Each work item keeps exactly one delivery request; an option must not merge several work items into one pull request and must not land a work item without a pull request.
- **Source:** AC (GH-573 three rules) + internal standard.
- **Verification:** code review + demonstration.
- **Negotiable:** no.

### C-2: A landing is the delivered provider-side squash landing

- **Statement:** Every landing is a provider-side squash landing through the delivered closed landing contract (`merge-delivery-request`, strategy `squash`, exact-head guard, at most once per invocation, provider-asserted merged truth). Force, branch-protection bypass, auto-merge, merge queues, rebase and merge-commit strategies remain not representable; an option needing them requires its own contract decision amending ADR-0012 and is not eligible under this policy.
- **Source:** prior decision ADR-0012 (C-2, C-3, C-5); `doc/spec/features/feature-adapter-ports.md`; `packages/core/src/contracts/ports.ts`.
- **Verification:** code review + test.
- **Negotiable:** no.

### C-3: One landing, one verification — every landed head is a tested head

- **Statement:** The exact head SHA presented to the provider landing is a tested head: it carries a recorded green full-tier quality-gates outcome (`delivery.merge.gates.v1`) and the required pull-request status contexts. Identity-based reuse counts only when `productTreeHash`, `baseTreeHash` and `toolchainHash` all equal the recorded green outcome (TDR-0094); a green run on a different commit, tree or base is not evidence for the landed head, and a head that moved after verification must be synced and re-verified before landing.
- **Source:** AC (GH-573 three rules) + prior decision ADR-0012 C-5 + internal standard (`doc/spec/features/feature-merge-verify-deploy.md`).
- **Verification:** code review + test.
- **Negotiable:** no.

### C-4: The current `main-tools` protection and merge method stand

- **Statement:** The option must work under the protection observed on 2026-12-21 — required branches up to date (`strict=true`), rules enforced for admins (`enforce_admins.enabled=true`), required linear history (`required_linear_history.enabled=true`), and the eight required status contexts — without changing the branch-protection rule, repository merge methods, CI workflow or landing contract in this change (any such change is a separate owner act outside GH-573). It must not force-push, bypass admins, weaken a required check, or land an unverified head.
- **Source:** AC (GH-573 scope; branch-protection facts observed 2026-12-21 via `gh api`).
- **Verification:** demonstration (settings read) + code review.
- **Negotiable:** no.

**Table-stakes scope acknowledgment (satisfied by every option, not listed per option):** this change is decision-only — no option is implemented here; no production code, test, CI workflow, branch-protection rule or merge-method change is made; any implementation is a separate later change; and the decision depends on neither GH-565 (OPEN) nor GH-541 (CLOSED), neither of which is absorbed.

## Decision Drivers

Drivers rank the options that pass the constraints; the three rules and protection preservation are gates (C-1 to C-4), not tradeable preferences.

1. **D-1 Throughput within the CI window (highest):** ready pull requests verified and landed per 17-hour window, and CI minutes paid per landed pull request.
2. **D-2 Simplicity and low cognitive load:** fewest new product mechanisms, states or operator steps; predictable behaviour on the paved road.
3. **D-3 Failure isolation:** a red check, conflict or restack on one pull request must not couple to or block unrelated ready pull requests beyond the unavoidable base move.
4. **D-4 Reversibility and low switch cost:** the policy can be withdrawn or changed without state migration, platform lock-in or a protection rollback.
5. **D-5 Legibility of verification provenance:** every landed head's verification can be read from existing records without a new evidence interpretation.

Priority order: **D-1 > D-2 > D-3 > D-4 > D-5.**

*(Overlap check: evidence integrity and the three rules are gates C-1 to C-3 and are not re-scored here; D-1 ranks only how much throughput an eligible option recovers inside those gates, and D-5 ranks how plainly an eligible option exposes provenance.)*

## Decision Rights (DACI)

- **Driver:** `@decision-advisor` (GH-573 clarify_scope and PH-01-S01 routed the multi-PR landing policy to a record).
- **Decider / Approver:** Juliusz Ćwiąkalski — human acceptance at the GH-573 pull-request review. AI does not accept this R2 record; the record stays `Proposed` with `decision_date: null` until the owner accepts it.
- **Contributors:** `@pm` (intake, scope, owner comment evidence); `@contract-author` (DEC-01..DEC-03, VFACT-01..VFACT-16, proofs); `@readiness-reviewer` (round 1 findings RFIND-03, RFIND-04, RFIND-05); `@decision-advisor` (repository investigation, cost model, record).
- **Required reviewers:** `@readiness-reviewer`; `@reviewer`; the human owner for final acceptance at pull-request review.
- **Performers:** `@decision-advisor` authors this record (PH-01); `@doc-syncer` publishes the index row/paragraph and reconciles the named guides (PH-02). No implementation performer exists in this change.
- **Informed:** operators and delivery coordinators; the coordinator and `@pm` prompts that call `merge` and `sync`; GH-565 and GH-541 owners (separate work, not absorbed).

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| On 2026-12-21 `main-tools` protection has `required_status_checks.strict=true`, `enforce_admins.enabled=true`, `required_linear_history.enabled=true`, required conversation resolution, force pushes and deletions disabled, and exactly eight required status contexts: "Verify Claude Code plugin is current", "Delivery mutation sandbox", "Bash test suites", "Inception doc-set consistency guard", "Result-tuple doc guard", "Shellcheck", "Doc distribution drift guard", "Check PR base branch". | FACT | `gh api repos/juliusz-cwiakalski/agentic-delivery-os/branches/main-tools/protection` (read 2026-12-21) | The invalidation cost and the option eligibility analysis would change; every landing would not force the remaining heads behind | High |
| On 2026-12-21 repository merge settings are `allow_squash_merge=true`, `allow_merge_commit=true`, `allow_rebase_merge=true`, `allow_auto_merge=false`, `delete_branch_on_merge=false`, `default_branch=main`; the repository is public and owned by a user account (`owner_type=User`). | FACT | `gh api repos/juliusz-cwiakalski/agentic-delivery-os` (read 2026-12-21) | Auto-merge or merge-queue availability could differ; the platform option would need less configuration change | High |
| The delivered landing contract is closed: `merge-delivery-request` accepts only `strategy: "squash"`, optional `commitTitle`/`commitMessage`, and optional `expectedHeadSha`; force, branch-protection bypass, auto-merge, merge queues, rebase and merge-commit strategies are absent from the type; at most once per invocation, never retried; provider-asserted merged truth is the only landing verdict. ADR-0012 makes it the one composed landing path and is `Proposed` with `decision_date: null`. | FACT | `packages/core/src/contracts/ports.ts:253-284`; `packages/core/src/contracts/adapter-capabilities.ts:24-34`; `doc/spec/features/feature-adapter-ports.md:143`; `doc/decisions/ADR-0012-provider-side-merge-landing-path.md` (read 2026-12-21) | Option 2 would be representable and ADR-0012 would not need amending | High |
| The merge path is one landing per invocation: `packages/cli/src/commands/merge.ts` validates grammar, reads config and runs one pure `runMergeTransaction` over ports (with optional per-change serialization `runSerialized`, `--dry-run`, `--reland` and waiver flags; no batch/multi-ref positional); `packages/cli/src/commands/sync.ts` accepts either one work-item ref (`--check`) or `--open` and projects lane/open-sync results. | FACT | `packages/cli/src/commands/merge.ts:178-238`; `packages/cli/src/commands/sync.ts:56-88`; `doc/spec/features/feature-merge-verify-deploy.md` (read 2026-12-21) | A multi-ref or batch entry point could already exist | High |
| The lane sync budget is one completed append-only merge per lane lifetime: a fresh dispatch is refused `queue.sync-budget-exhausted` (detail `lane:<ref>; iteration:<n>`) when the requesting ref already consumed one sync iteration; `sync --open` runs under a separate engine open-sync budget (`trigger: "open-sync"`, no `iteration`, one bounded fetch, one behind test, at most one append-only merge per open lane per invocation). | FACT | `packages/core/src/app/queue.ts:2941-2951`; `packages/core/src/contracts/error-table.ts:1554-1564`; `doc/spec/features/feature-dispatch-engine.md:772-896` (read 2026-12-21) | A lane could re-sync repeatedly without extra admission cost, changing the invalidation analysis | High |
| The CI workflow runs on `push` to `[main, main-tools, feat/**, fix/**]` and `pull_request` to `[main, main-tools]`; one head-keyed concurrency group `${{ github.workflow }}-${{ github.head_ref || github.ref_name }}` has `cancel-in-progress` false for `refs/heads/main` and `refs/heads/main-tools` and true otherwise; jobs include `verify-claude-build` ("Verify Claude Code plugin is current"), `doc-distribution-guard` ("Doc distribution drift guard"), `ts-aggregate` ("TS aggregate check") and 24 jobs in total; the workflow has no `merge_group` trigger. `pr-base-guard.yml` supplies the required "Check PR base branch" context on `pull_request` to `main`/`main-tools`. | FACT | `.github/workflows/ci.yml:10-22,23-143,494-520`; `.github/workflows/pr-base-guard.yml:1-25` (read 2026-12-21) | A new head would not invalidate its CI run, or merge queue would already have a trigger | High |
| The shipped default `verify.max-concurrent-gate-batteries` is 2, capping concurrent lifecycle quality-gates recorder batteries per host root; `.jaiship/config.yaml` declares no override (only `verify.suite-map`, `verify.tiers` and `verify.evidence-paths`). | FACT | `packages/core/src/config/defaults.ts:84`; `packages/core/src/config/catalog.ts:430`; `.jaiship/config.yaml` (read 2026-12-21) | Host capacity could be higher than about 3 batteries/hour and waits shorter | High |
| A full quality-gates battery takes about 37 to 40 minutes active over about 17,272 to 17,292 tests across about 1,988 files: GH-614 run15 2390.8 s (~39.8 min) and run16 2266.5 s (~37.8 min). With concurrency 2 the host capacity is about 3 batteries/hour before waits. | FACT | GH-573 owner comment 2026-12-21T15:05:45Z (VFACT-08); contract VFACT-08 | Per-landing CI time and the batch/queue cost estimates would change | Medium-High |
| Recent slot waits (`gate.outcome.waitSeconds`) are 22 to 35 minutes: GH-614 1373 s at 13:29Z, GH-594 1898 s at 13:30Z, GH-615 2103 s at 12:48Z, GH-594 2047 s at 14:51Z, GH-565 1887 s at 15:01Z; observed waits are 30 to 67 minutes with 7 queued delivery-stage lanes. | FACT | GH-573 owner comment 2026-12-21T15:05:45Z; contract VFACT-08 | The accepted wall-clock cost of no batch would be over- or under-stated | Medium-High |
| On 2026-12-21 GH-601 landed at 13:20Z as squash `af2501382` (touched only `doc/changes/**`); every other lane at `bb448195f` had to sync, refresh proofs and queue a new battery; six gate operations on stale heads were cancelled at 13:32 to 13:35Z. | FACT | GH-573 owner comment 2026-12-21T15:05:45Z; contract VFACT-08 | The invalidation symptom would be weaker and batching less urgent | Medium-High |
| The ticket records a median pull-request CI of 41 minutes over 23 merged pull requests from 2026-12-13 to 2026-12-16, about 22 landings in 17 hours at one CI run per landing; on 2026-12-15 five ready pull requests landed one every 44 to 72 minutes; on 2026-12-16 after #570 merged GH-549 needed a merge commit and new CI run, and GH-467's sync conflicted needing a hand-written merge commit. | FACT | GH-573 ticket body and comments (VFACT-08) | The cost estimates and the revisit baseline would shift | Medium-High |
| GitHub merge queue constraints (docs fetched 2026-12-21): enabled by "Require merge queue" in branch protection/ruleset (cannot be enabled with a wildcard branch pattern; `main-tools` is an exact name); merge method is selectable among merge, rebase and squash (squash is supported); a `merge_group` event trigger is mandatory in CI or required checks are never reported and the merge fails; required checks run on temporary `gh-readonly-queue/{base_branch}` branches; the queue provides the same benefit as "Require branches to be up to date before merging"; a branch requiring a merge queue ignores the repository auto-merge setting and "Merge when ready" enables auto-merge even when `allow_auto_merge` is false; enqueue is available through the UI, `gh pr merge`, or the GraphQL `enqueuePullRequest` mutation (write access); merge limits configure min/max group size (1 to 100) and wait time, build concurrency configures concurrent `merge_group` builds (1 to 100), and status check timeout bounds the wait; merge limits do not combine `merge_group` builds; availability is public repositories owned by an organization, or private organization repositories on GitHub Enterprise Cloud. | FACT | GitHub docs: [Managing a merge queue](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue), [About protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches), [Managing a branch protection rule](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule), [Merging with a merge queue](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/merging-a-pull-request-with-a-merge-queue), [Automatically merging a pull request](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/incorporating-changes-from-a-pull-request/automatically-merging-a-pull-request) (fetched 2026-12-21) | Option 2's required protection rule, merge method or availability would be misstated | High |
| This repository has no merge queue today: the `main-tools` protection response has no required-merge-queue setting; `ci.yml` has no `merge_group` trigger; `allow_auto_merge=false`; and the repository is public and user-owned, while GitHub documents merge queues for public repositories owned by an organization (or private organization repositories on GitHub Enterprise Cloud). | FACT | `gh api repos/juliusz-cwiakalski/agentic-delivery-os/branches/main-tools/protection`; `gh api repos/juliusz-cwiakalski/agentic-delivery-os --jq '{owner_type: .owner.type, private, allow_auto_merge}'`; `.github/workflows/ci.yml` (read 2026-12-21) | Option 2 would be immediately available without ownership/plan or protection changes | High |
| Gate-outcome reuse requires `productTreeHash`, `baseTreeHash` and `toolchainHash` all equal to a recorded green full-tier outcome, with a clean tree; a moved base records its own outcome rather than reusing a stale green. | FACT | `doc/decisions/TDR-0094-gate-outcome-reuse-and-ci-run-dedupe.md` C-3; `doc/spec/features/feature-verify-gates.md` ("The reuse rule") (read 2026-12-21) | A synced head could reuse a prior battery and each landing would not need a new battery | High |
| No real measurement of the CI time of three ready pull requests or of a batch of three exists; the values in this record are estimates derived from the recorded 37 to 40 minute full battery and the 41 minute ticket median. A real measurement needs a moment with three ready pull requests provided by the owner or delivery session. | ASSUMPTION (estimate) / TO-CONFIRM (measurement) | GH-573 contract OQ-01; ticket evidence | The rejected options could show a different cost, which is why the measurement method and revisit trigger are recorded | Medium |
| A green test run on a combined tip does not prove a green result for an intermediate landed head: a later change in the batch can fix a failure that an earlier prefix introduces, and the landed head has a different SHA and `baseTreeHash` than the combined tip. | ASSUMPTION (logical consequence of test determinism and C-3) | TDR-0094 identity rule; C-3; C-4 strict protection | If an earlier prefix were guaranteed green by a superset run, batching could become sound without per-head re-verification | Medium |
| GH-541 is CLOSED and GH-565 is OPEN; the ticket keeps both outside this discovery and does not absorb either. | FACT | `gh issue view 541` / `gh issue view 565` states (VFACT-16) | Scope or dependency analysis would change | High |

## Mental Models & Techniques Used

- **First principles.** For `k` pull requests to share one verification, every landed head must still be a tested head: the landed SHA, its tree and its base must equal a verified identity. Under squash + strict up-to-date + enforce_admins, each of the `k` landings creates a new base commit and a new head for the next pull request, so one run on a combined tip cannot be the evidence for any earlier or later landed head.
- **Inversion.** What would make accepting the current no-batch approach wrong? Only if the protection stops invalidating ready heads, CI cost falls well under 20 minutes, or a mechanism (platform queue or a new verification identity) removes the per-head verification without weakening C-3. The revisit triggers name each.
- **Second-order thinking.** Batch and stack do not remove work; they move it: every squash landing still moves the base, so the product must sync and re-verify the remaining heads plus manage combined-tip runs and conflicts. A merge queue shifts the work to the platform but introduces asynchronous group verification, group CI builds and a contract/protection change.
- **Systems thinking.** The cost is a join across five surfaces: merge, strict protection, head-bound CI evidence, the one-sync-per-lane budget, and the two-slot gate-battery host. Changing one surface (for example landing strategy or protection) moves the others; the policy must hold across all five.
- **Opportunity cost.** The no-batch policy costs throughput and invalidation churn; batching would cost a new orchestration mechanism and an unsound tested-head rule; stacking would cost coupling and restacks; the merge queue would cost platform ownership/plan, protection, CI-trigger and landing-contract changes.
- **5 Whys.** Why do five ready pull requests land one every 44 to 72 minutes? Because each landing makes the others behind → because protection requires strict up-to-date → because a squash landing creates a new base → because squash is the required landing strategy. The chain ends at the chosen rules, not at a missing queue command.
- **KISS / paved road.** The chosen option is the delivered path with one landing per CI run; it reuses the provider-side squash landing, exact-head guard, lane sync and gate evidence unchanged.

## Alternatives Considered

Option mapping to the four GH-573 ticket options: **Alternative 0 = Option 4** (no batch; do-nothing baseline), **Alternative 1 = Option 1** (batch landing by the product), **Alternative 2 = Option 2** (platform merge queue), and **Alternative 3 = Option 3** (stacked landings).

### Per-Alternative Constraint-Compliance Evaluation

Legend: ✅ passes · ❌ fails · ⚠️ passes only via an accepted-risk exception (none taken; every constraint is `negotiable: no`).

| | C-1 one ticket one PR | C-2 delivered squash landing | C-3 one landing one verification | C-4 current protection and merge method stand |
|---|:---:|:---:|:---:|:---:|
| Alt 0 / Option 4 — No batch (baseline, chosen) | ✅ | ✅ | ✅ | ✅ |
| Alt 1 / Option 1 — Batch landing by the product (CI once) | ✅ | ✅ | ❌ | ✅ |
| Alt 2 / Option 2 — Platform merge queue | ✅ | ❌ | ❌ | ❌ |
| Alt 3 / Option 3 — Stacked landings | ✅ | ✅ | ❌ | ✅ |

### Alternative 0 — Option 4: No Batch — Keep One Landing per CI Run (baseline, chosen)

- **Eligibility:** Eligible (passes C-1 to C-4).
- **Summary:** Keep the delivered flow: one provider-side squash landing per pull request, one CI run per landing, each other ready head syncing and re-verifying after a landing. Accept about 22 landings in 17 hours under the current protection and host capacity.
- **Constraint compliance:** C-1 preserved exactly (one delivery request per ticket); C-2 preserved exactly (`merge-delivery-request`, squash, exact-head guard, no queue/auto-merge/force); C-3 preserved exactly (the exact verified head is the one that lands; every other ready head is synced to the new base and re-verified before it lands); C-4 preserved (no protection, merge-method, CI-workflow or contract change).
- **CI time of three ready pull requests (estimated; measurement method stated):** three serial landings at the ticket's 41-minute median pull-request CI ≈ **123 minutes active CI** (or about 111 to 120 minutes using the 37 to 40 minute full-battery bounds). Derivation: 3 × 41 min = 123 min; 3 × 37–40 min = 111–120 min. Wall clock adds sync and slot waits: with recent 22 to 35 minute waits, about 3 × (41 + 22..35) ≈ 189 to 228 minutes; with 7 queued lanes (30 to 67 minute waits) per-landing wall clock can approach 71 to 108 minutes; the observed 2026-12-15 cadence of 44 to 72 minutes between landings gives about 132 to 216 minutes for three (44–72 min × 3). About 22 landings in 17 hours is the accepted average (17 h = 1,020 min; 1,020 / 22 ≈ 46.4 min per landing wall clock). **How it will be measured:** timestamp three ready pull requests from "ready" to merged on `main-tools` (first-to-last merge timestamps), record each head's full-battery `gate.outcome.elapsedMs` and `waitSeconds` and each pull-request CI run start-to-finish from `gh run list`/`gh run view`, then sum active CI and report wall clock separately. No real measurement exists today; a real measurement needs a moment with three ready pull requests provided by the owner or delivery session.
- **Effect on the three rules:**
  - **One ticket, one pull request:** ✅ preserved — every ticket keeps its own delivery request and landing.
  - **A squash landing:** ✅ preserved — every landing is the delivered provider-side squash landing with the exact-head guard (ADR-0012).
  - **One landing, one verification:** ✅ preserved — each landing lands the exact head that carries the green full-tier battery and required PR contexts; every other ready head is synced (new head) and re-verified rather than landed on stale evidence. This is the cost the option accepts.
- **Driver fit:** Only surviving option, so it necessarily ranks first among eligible options; on D-1 it delivers the lowest throughput of the four (about 22 landings/17h, waits and invalidations accepted); on D-2, D-3, D-4 and D-5 it is best (no new mechanism, one PR failure does not block others, policy reverses trivially, provenance is the delivered exact-head record).
- **Pros:** No new product mechanism, no platform or protection change, no landing-contract change; every landed head is exactly tested; failure of one PR does not block unrelated PRs; predictable, reversible policy.
- **Cons:** A single landing invalidates every other ready head; each subsequent ready head pays a sync and a 37 to 40 minute battery plus PR CI; host concurrency 2 yields wait times of 22 to 35 minutes recently (30 to 67 minutes with 7 queued lanes) and cancelled stale-head operations; throughput ceiling is about 22 landings in 17 hours.
- **Why chosen:** It is the only option that passes all four constraints with no accepted-risk exception. The ticket's revalidation condition cuts the same way: if the protection rule changes or CI drops well under 20 minutes, the trade-off is reopened in a later decision.

### Alternative 1 — Option 1: Batch Landing by the Product (k branches on one combined tip, CI once, landed in order)

- **Eligibility:** Not eligible (fails C-3 in its stated CI-once form). Its tested-head-respecting variant passes C-3 only by re-verifying every synced head, which removes the CI-once property.
- **Summary:** Sync `k` ready branches onto one combined integration tip, run CI once on that tip, then land the pull requests in order (each ticket keeps its own PR and its own squash landing).
- **Tested-head rule (stated explicitly):** a landed head is a tested head **only when** the exact head SHA presented to the provider landing as `expectedHeadSha` carries a recorded green full-tier quality-gates outcome and the eight required pull-request status contexts on that same SHA, or is identity-equal under TDR-0094 to a recorded green full-tier outcome with `productTreeHash`, `baseTreeHash` and `toolchainHash` all equal. A combined-tip run is evidence only for the commit it ran on; after a squash landing creates a new base commit, syncing a remaining branch creates a new head SHA and a new `baseTreeHash`, so that head must be verified again. Accepting the combined-tip green for a later synced head would land an untested head and violate C-3; a green superset run does not prove an intermediate prefix (a later batch change may fix a failure an earlier prefix introduces).
- **Constraint compliance:** C-1 passes if each ticket keeps its own PR (a single batch PR containing `k` tickets would fail); C-2 passes (each PR still lands through the delivered provider-side squash landing); C-3 **fails in the CI-once form**: with squash landings + strict up-to-date + `enforce_admins`, a batch that lands `k` pull requests one by one meets the up-to-date rule `k` times, each landing moves the base, each remaining head is new, and the combined-tip run is not evidence for those landed heads. Re-verifying every synced head satisfies C-3 but makes the batch pay `k` verifications plus batch orchestration. C-4 passes (no protection or contract change). 
- **CI time of three ready pull requests (estimated; measurement method stated):** the theoretical CI-once form is one combined-tip battery of **about 37 to 40 minutes active** (≈41 minutes by the ticket median). Under the tested-head rule above, three landings each require their own fresh battery and PR CI on the synced head: **about 111 to 120 minutes active (≈123 minutes at the 41-minute median)** — the same as Option 4 — and if the combined-tip battery is also run up front, about **148 to 160 minutes active (≈164 minutes at the median)**. Derivation: 1 × 37–40 min (combined tip); 3 × 37–40 min (three tested-head batteries); 4 × 37–40 min (combined tip plus three). **Batch-of-three CI time explicitly:** no real measurement exists; the estimate is ~37 to 40 minutes for one combined-tip CI run, or ~111 to 123 minutes active under the tested-head rule for three landed heads (~148 to 160 minutes if the combined-tip run is retained). **How it will be measured:** time one combined-tip battery via `gate.outcome.elapsedMs` and each synced head's PR CI run from `gh run` start/end, plus the first-to-last merge timestamp, over a real batch; a real measurement needs a moment with three ready pull requests provided by the owner or delivery session.
- **Effect on the three rules:**
  - **One ticket, one pull request:** ✅ preserved if each ticket keeps its own PR and batch orchestration only sequences syncs and landings; a single combined batch PR would break it.
  - **A squash landing:** ✅ preserved — each ticket still lands as its own provider-side squash commit; batching does not replace squash with merge-commit or rebase.
  - **One landing, one verification:** ❌ in the CI-once form — the combined-tip commit is not the intermediate landed head (different SHA, different `baseTreeHash`), so an intermediate head lands untested; only ✅ if every synced head is re-verified, which gives up "CI once" and costs the same as Option 4 plus orchestration.
- **Driver fit:** Attractive on D-1 only in the unsound CI-once form; once C-3 is honoured it has the same throughput as Option 4 (plus a combined-tip run if kept), and it is worse on D-2 (new orchestration/conflict handling), D-3 (a failed/conflicting branch can block the batch ordering), D-4 (new product mechanism to maintain) and D-5 (needs a new combined-tip evidence interpretation).
- **Pros:** Preserves one PR per ticket and provider-side squash if implemented carefully; a combined-tip run gives early warning of cross-PR conflicts.
- **Cons:** Cannot make the CI-once verification honest under squash + strict up-to-date + enforce_admins; each landing still meets up-to-date once; combined tip green does not prove intermediate prefixes; adds a batch coordinator, conflict handling and an extra combined-tip battery if retained; conflicts/cherry-pick work can recreate the GH-467/GH-549 merge-commit pain.
- **Why rejected:** Fails C-3 in the form the option is stated; its C-3-compliant variant delivers no CI saving over Option 4 while adding new product complexity and failure coupling (D-2, D-3, D-4, D-5).

### Alternative 2 — Option 2: Platform Merge Queue (GitHub Merge Queue)

- **Eligibility:** Not eligible (fails C-2, C-3 and C-4 under the delivered contract and current repository).
- **Summary:** Enable GitHub's merge queue on the main integration branch so queued pull requests are tested as merge groups against the latest base and the entries ahead of them, then landed by the platform.
- **Required protection rule and merge method:** the branch protection rule (or ruleset) for `main-tools` must enable **"Require merge queue"**, and the queue's **merge method must be set to `squash`** (GitHub supports merge, rebase or squash; squash keeps the squash-landing rule and is compatible with `required_linear_history`). The existing exact branch name `main-tools` satisfies the no-wildcard requirement. The queue also needs the CI workflow to trigger on the **`merge_group`** event and report all eight required status contexts on the temporary `gh-readonly-queue/main-tools/...` branches; today `.github/workflows/ci.yml` triggers only on `push` and `pull_request` and has no `merge_group` trigger. `strict` up-to-date is compatible and effectively subsumed (GitHub documents the queue as providing the same benefit as requiring branches to be up to date); `enforce_admins` is not an obstacle. Merge limits (min/max group size and wait time) and build concurrency determine whether queued entries share group builds; merge limits do not combine `merge_group` builds.
- **What is and is not representable; change needed:** the delivered landing contract represents only a direct provider-side squash landing with an optional expected head and immediate provider-asserted merged truth. A merge queue needs an asynchronous enqueue/queue operation (UI "Merge when ready", `gh pr merge` CLI, or the GraphQL `enqueuePullRequest` mutation), group verification on the temporary merge-group branch, and a later provider landing verdict; merge queues and auto-merge are explicitly not representable in the current landing union (ADR-0012 C-3). Adopting Option 2 therefore needs, in a separate later change: (a) a branch-protection change enabling "Require merge queue" with the squash merge method; (b) a `merge_group` trigger and merge-group required-check coverage in CI; (c) a landing-contract decision amending ADR-0012 to add a representable queue/enqueue operation; and (d) the repository ownership/plan prerequisite below. None of these changes is made in GH-573; they are out of scope. Note that `allow_auto_merge=false` is not a blocker for "Merge when ready" on a merge-queue branch (GitHub documents that the repository setting does not apply there), but programmatic enqueue still needs a new operation.
- **Availability constraint:** GitHub's documentation states pull-request merge queues are available in public repositories owned by an organization, or private repositories owned by organizations using GitHub Enterprise Cloud. This repository is public and owned by a user account (`juliusz-cwiakalski`, owner type `User`), so merge queue is not available without an ownership/plan change or a platform change.
- **Constraint compliance:** C-1 passes (each PR is enqueued and merged individually); C-2 **fails** (merge queue/queue landing is not representable in the delivered landing contract and requires amending ADR-0012's closed landing union); C-3 **fails under the delivered exact-head rule** (the queue verifies the temporary `merge_group` branch against the latest base and queued entries, not the exact PR head presented to `merge-delivery-request`; the landed squash commit is provider-created after group validation, so a new group-verification equivalence policy would be needed); C-4 **fails** (requires enabling "Require merge queue" with the squash merge method — a protection and merge-method change — plus a CI trigger change; all out of scope).
- **CI time of three ready pull requests (estimated; measurement method stated):** merge-group runs are 37 to 40 minute batteries (41-minute ticket median). If merge limits group the three queued PRs into one merge group (min group size up to 3, wait time configured, build concurrency at least 1), one grouped `merge_group` CI run is **about 37 to 41 minutes active**; if the queue builds each queued entry cumulatively on its temporary branch (the GitHub docs example shows `main/pr-1`, then `main/pr-2` containing PR-1 and PR-2), three entries cost **about 74 to 123 minutes active** (2 to 3 cumulative runs). Estimate: **1 to 3 merge-group CI runs, about 41 minutes grouped up to ~123 minutes cumulative**, plus queue wait/timeout. Measurement method: after (and only if) the queue and `merge_group` trigger exist, read `gh run list --event merge_group` durations and the first-to-last merge timestamp over three ready PRs. No real measurement exists today.
- **Effect on the three rules:**
  - **One ticket, one pull request:** ✅ preserved — each ticket is enqueued and landed as its own PR; grouping for CI does not combine pull requests.
  - **A squash landing:** ✅ preserved if the queue's merge method is set to squash (supported by GitHub; compatible with required linear history).
  - **One landing, one verification:** ❌ under the delivered exact-head rule — the merge-group temporary branch is verified asynchronously and the landed squash commit is not the exact head presented to the guard; preserving this rule would require a new group-verification policy and an amendment to ADR-0012 (accepted at group level only after that policy exists).
- **Driver fit:** Strong nominal D-1 if grouping works and the queue is available; fails C-2/C-3/C-4, so no driver score can rescue it. On D-2 it adds platform/CI/contract complexity, on D-3 queue groups couple entries (a failure removes the entry and rebuilds following entries), on D-4 it locks the landing path to platform behavior and needs a contract change, on D-5 the verification provenance becomes a temporary group branch rather than the exact landed head.
- **Pros:** Platform-native handling of up-to-date and grouping; preserves one PR per ticket and squash landing; avoids manual per-head syncs once configured.
- **Cons:** Not representable in the delivered landing contract and contradicts ADR-0012 C-3 without an amendment; unavailable on a user-owned public repository; requires protection, merge-method, CI-trigger and contract changes; asynchronous group verification, group rebuild behaviour on failure and status-check timeout introduce new failure modes; queue grouping/merge-limit semantics make cost uncertain (1 to 3 runs).
- **Why rejected:** Fails C-2, C-3 and C-4 now; its protection, merge-method, CI-trigger, contract and ownership prerequisites are out of scope for GH-573 and would need their own decision amending ADR-0012 and an owner act on protection/repository ownership.

### Alternative 3 — Option 3: Stacked Landings (each change built on the one before it)

- **Eligibility:** Not eligible (fails C-3).
- **Summary:** Build each change on top of the change before it so a stack of three PRs shares a linear chain; verify the combined stack, then land bottom-up.
- **Constraint compliance:** C-1 passes nominally (one PR per ticket), though the upper PR's diff/review depends on the lower PR and must be retargeted as lower PRs merge; C-2 passes only if each ticket is squash-landed individually — squashing the whole stack as one commit would violate one ticket one PR/one landing; C-3 **fails**: each squash landing changes the commit identity of the lower change, so upper branches lose their ancestor and must be restacked/synced into new heads; a green run on the top stacked tip covers only that tip (different SHA and `baseTreeHash` from each landed intermediate head); each intermediate landed head is untested unless restacked and re-verified. C-4 passes (no protection/contract change).
- **CI time of three ready pull requests (estimated; measurement method stated):** one combined-stack CI run on the top tip is **about 37 to 41 minutes active** if verifying the whole stack, but after each squash landing the remaining stack must be restacked/synced into new heads and each landed head must be tested: **about 111 to 120 minutes active (≈123 minutes at the 41-minute median)** for three landed heads, plus restack time and conflict remediation (compare 2026-12-16 GH-549's merge commit and new CI run after #570 merged and GH-467's conflicted sync that needed a hand-written merge commit). Derivation: 1 × 37–41 min (top tip) and 3 × 37–41 min (three tested landed heads). Measurement method: per-head battery and PR CI durations from `gate.outcome.elapsedMs`/`gh run` plus first-to-last merge timestamps and count/time of restacks; no real measurement exists today; a real measurement needs a moment with three ready pull requests provided by the owner or delivery session.
- **Effect on the three rules:**
  - **One ticket, one pull request:** ✅ nominally — each ticket keeps one PR, but PRs are coupled (upper PR base/diff depends on lower PR; retargeting and review coupling).
  - **A squash landing:** ✅ per ticket if each lands squash, but the squash rewrites the lower commit and breaks the stack ancestry, requiring restack/sync and new heads; squashing the stack as one commit would break one ticket one PR.
  - **One landing, one verification:** ❌ unless each restacked/synced head is re-verified — the combined-stack green covers the top tip only, not each intermediate landed head; each landing moves the base and creates new heads.
- **Driver fit:** Good nominal D-1 for a combined-stack run only if it were sound (it is not under C-3); worse on D-2 (stack maintenance/restacks), D-3 (one failure or review change blocks the stack; conflicts propagate), D-4 (stateful stacked branches are harder to abandon), D-5 (verification of intermediate heads is obscured).
- **Pros:** A single top-tip battery can show the combined stack green; bottom-up order can feel natural for related work.
- **Cons:** Couples tickets and reviews; squash rewrites break stack ancestry and force restacks; conflicts and merge commits (GH-467, GH-549) are recurring; does not reduce tested-head verification; adds dependency latency.
- **Why rejected:** Fails C-3 (intermediate landed heads are untested unless re-verified, which removes the saving); adds dependency coupling and restack/conflict cost against D-2, D-3, D-4 and D-5.

## Decision

- **Decision:** Choose **Alternative 0 / Option 4 — No batch**: keep one provider-side squash landing per CI run, one pull request per ticket, and one landing one verification; accept about 22 landings in 17 hours under the current `main-tools` protection, delivered landing contract and two-slot gate-battery host.
- **Recommendation:** Adopt Option 4 and reject Options 1, 2 and 3 for the reasons below; this is a policy decision only — no option is implemented, and no protection, merge-method, CI-workflow or landing-contract change is made.
- **Authorized Decision (pending human acceptance):** none yet. The owner accepts or rejects this record at the GH-573 pull-request review; no delivery commit sets it `Accepted`. The record stays `Proposed` with `decision_date: null`.
- **Rationale (tied to drivers):** Option 4 is the only option that passes every constraint C-1 to C-4 without an accepted-risk exception. It preserves the three rules exactly: one ticket one PR (C-1), the delivered provider-side squash landing with the exact-head guard (C-2), and one landing one verification (C-3), and it needs no change to the protection rule, merge methods, CI workflow or landing contract (C-4). On the drivers it is intentionally not the theoretical throughput maximum (D-1), but the alternatives do not buy throughput lawfully: Option 1 fails C-3 in its CI-once form and, once fixed to re-verify every synced head, costs the same as Option 4 with more orchestration and coupling (D-2, D-3, D-4, D-5); Option 2 buys platform grouping only by failing C-2, C-3 and C-4 and is unavailable on a user-owned public repository; Option 3 fails C-3 and adds stack coupling and restack cost. Option 4 also has the best D-2, D-3, D-4 and D-5 profile and is trivially reversible.
- **Reasons for rejecting each other option:**
  - **Option 1 (batch landing by the product) rejected:** Under squash + strict up-to-date + `enforce_admins`, `k` sequential landings meet the up-to-date rule `k` times; each landing moves the base, so every remaining branch's synced head is a new SHA with a new `baseTreeHash`. A combined-tip green run is not evidence for an intermediate landed head (different SHA/tree/base; a superset green does not prove a prefix), so the CI-once form violates one-landing-one-verification (C-3). Its tested-head-respecting form re-verifies each synced head, costing about the same 111 to 123 minutes active for three ready PRs as Option 4, plus a combined-tip battery if retained, and adds batch orchestration, conflict handling and failure coupling.
  - **Option 2 (platform merge queue) rejected:** Requires enabling "Require merge queue" on `main-tools` protection with the `squash` merge method (a protection and merge-method change), adding a `merge_group` trigger and required-check coverage to `.github/workflows/ci.yml`, and a queue/enqueue operation that is not representable in the delivered landing contract (ADR-0012 C-3 forbids merge queues and auto-merge, so ADR-0012 would need amending). It also verifies a temporary merge-group branch rather than the exact landed head, so it fails C-3 under the delivered exact-head rule without a new group-verification policy, and GitHub documents merge queues as available for public organization-owned repositories (or private organization repositories on GitHub Enterprise Cloud) while this repository is public and user-owned. All required changes are out of scope for GH-573.
  - **Option 3 (stacked landings) rejected:** Each squash landing rewrites the lower change's commit identity, breaking the stack ancestry and forcing upper branches to restack/sync into new heads; a stacked-tip green run covers only the top tip, so each intermediate landed head still needs re-verification (fails C-3). It adds review/diff coupling, dependency blocking and conflict/merge-commit cost (as seen with GH-467 and GH-549 on 2026-12-16) without reducing tested-head verification.
- **Summary of the four ticket options (CI time of three ready pull requests and effect on the three rules):**

  | Ticket option | CI time of three ready pull requests (estimate; measurement method in the option) | One ticket one PR | Squash landing | One landing one verification |
  |---|---|---|---|---|
  | 1 — Batch landing by the product | ~37–40 min for one combined-tip run; ~111–123 min active when each landed head is tested (~148–160 min with combined tip retained) | ✅ if each ticket keeps its own PR | ✅ per ticket | ❌ in CI-once form (combined tip ≠ landed head); ✅ only if every synced head is re-verified (no saving) |
  | 2 — Platform merge queue | ~41 min if one grouped `merge_group` run; up to ~74–123 min if 2–3 cumulative runs | ✅ | ✅ with queue merge method `squash` | ❌ under delivered exact-head rule; group-level only after a new policy and ADR-0012 amendment |
  | 3 — Stacked landings | ~37–41 min for top-tip run; ~111–123 min active for three tested landed heads plus restack time | ✅ nominally (coupled) | ✅ per ticket, but squash breaks stack ancestry (restack) | ❌ unless each restacked head is re-verified |
  | 4 — No batch (chosen) | ~123 min active (3 × 41 min median; ~111–120 min at 37–40 min battery); wall clock ~132–216 min by observed cadence; ~22 landings/17 h accepted | ✅ | ✅ | ✅ |
- **Batch-of-three CI time (explicit):** no real measurement exists. The estimate for a batch of three ready pull requests is **about 37 to 40 minutes active for one combined-tip CI run (≈41 minutes at the ticket median)**, or **about 111 to 123 minutes active when every landed head is re-verified under the tested-head rule** (about 148 to 160 minutes active if the combined-tip run is kept alongside). It will be measured by timing the combined-tip battery (`gate.outcome.elapsedMs`), each synced head's PR CI run (`gh run list`/`gh run view`), and the first-to-last merge timestamp; **a real measurement needs a moment with three ready pull requests provided by the owner or delivery session.**
- **Relationship to ADR-0012 (restated):** ADR-0015 extends and conditions the provider-side landing path with a multi-PR landing policy under the same squash landing and exact-head guard; it does not supersede ADR-0012. Rejected Option 2 would require a separate decision amending ADR-0012's closed landing union before any queue landing could exist.
- **Decider:** Juliusz Ćwiąkalski — human acceptance at the GH-573 pull-request review; AI does not accept this R2 record.
- **Conditions for revisit:** See `revisit_triggers` — notably when the `main-tools` protection rule changes, when CI time drops well under 20 minutes, when merge queue availability/representability changes, or when landing throughput falls materially below the accepted ~22 landings in 17 hours.

### Constraint Compliance Attestation

The chosen alternative (Alternative 0 / Option 4 — No batch) satisfies every documented constraint C-1 to C-4. No accepted-risk exceptions are taken.

| Constraint | Attestation |
|---|---|
| C-1 | Each ticket keeps exactly one delivery request; no multi-ticket pull request and no landing without a pull request. |
| C-2 | Every landing is the delivered provider-side squash landing (`merge-delivery-request`, strategy `squash`, exact-head guard, at most once); no force, bypass, auto-merge, merge queue, rebase or merge-commit is introduced. |
| C-3 | Every landing lands the exact verified head carrying the green full-tier quality-gates outcome and the required PR status contexts; every other ready head is synced and re-verified before it lands. |
| C-4 | No change to `main-tools` protection (`strict=true`, `enforce_admins=true`, `required_linear_history=true`, eight required contexts), repository merge methods, CI workflow or landing contract; no force, admin bypass or weakened check. |

Table-stakes scope statement: GH-573 implements no option and makes no production code, test, CI workflow, branch-protection or merge-method change; GH-565 (OPEN) and GH-541 (CLOSED) are out of scope and not absorbed.

## Trade-offs & Consequences

### Positive Outcomes

- The three rules hold without reinterpretation: one ticket one pull request, a provider-side squash landing, and one landing one verification, with the exact-head guard of ADR-0012 unchanged.
- No platform, protection, merge-method, CI-workflow or landing-contract change is needed; no new product mechanism or batch coordinator is introduced.
- Every landed result is backed by the exact head's green full-tier battery and required PR status contexts, so evidence provenance stays legible.
- The policy is reversible and requires no state migration; one PR's failure or conflict does not block unrelated ready PRs.
- The decision's revisit conditions are explicit, so the accepted cost is re-opened when protection changes or CI becomes well under 20 minutes.

### Negative Outcomes

- A single landing invalidates every other ready head: each remaining head must sync (new head), refresh proofs and queue a new 37 to 40 minute battery plus a new PR CI run.
- Throughput is capped at about 22 landings in 17 hours; with `verify.max-concurrent-gate-batteries=2` and about 3 batteries/hour host capacity, waits are 22 to 35 minutes recently and 30 to 67 minutes with 7 queued delivery-stage lanes, with stale-head cancellations (six at 13:32 to 13:35Z on 2026-12-21 after GH-601 landed).
- Ready pull requests land slowly relative to their readiness (five ready PRs on 2026-12-15 landed one every 44 to 72 minutes), and sync can require a merge commit or conflict resolution (GH-549 and GH-467 on 2026-12-16).
- The CI-time figures for three ready PRs and a batch of three are estimates; the real batch measurement remains open until a moment with three ready pull requests exists.

### Unresolved Questions

- [ ] What is the measured CI time of three ready pull requests (and of a batch of three, if ever tried) when the owner or delivery session provides a moment with three ready pull requests? (owner: owner/delivery session; contract OQ-01; measurement method recorded in this record)
- [ ] Will the `main-tools` protection rule change, or will CI time drop well under 20 minutes, making the per-landing invalidation cost materially smaller? (owner: owner; this record's revisit triggers)
- [ ] Will GitHub merge queue become available and representable for this repository (organization ownership/plan, "Require merge queue" with squash merge method, `merge_group` trigger, and an ADR-0012 amendment)? (owner: owner / future decision)
- [ ] Do GH-565 (OPEN, landing class and CEO wake for an open gate) or GH-541 (CLOSED, engine-driven re-sync of open lanes) change landing wake or open-lane sync cost when delivered? (owner: those tickets; not absorbed here)
- [ ] Could a future merge-evidence identity soundly cover a moved base or combined tip without weakening one-landing-one-verification? (owner: future decision; if yes, re-evaluate Option 1 or Option 3)

## Implementation Plan

This record is decision-only; **no option is implemented in GH-573** and no production code, test, CI workflow, branch-protection rule or merge-method change is made here. The chosen option (Option 4) is the current delivered behavior, so no implementation follows from accepting it.

1. **In this change (documentation only):** PH-02 (`@doc-syncer`) publishes ADR-0015 in `doc/decisions/00-index.md` and reconciles `doc/guides/delivery-modes.md` and `doc/guides/engine-first-operations.md` with this record as a `Proposed` decision without claiming any option is implemented or changing any current-behavior claim; `doc/decisions/00-register.md` follows its own update rule. No other files change.
2. **Later, only if a revisit trigger fires:** a separate change opens a new decision or implementation. If the protection rule changes or CI drops well under 20 minutes, revalidate the option costs against the measured three-ready-pull-request baseline (method in this record). If merge queue availability/representability changes, a separate decision must first amend ADR-0012's closed landing union and address the required "Require merge queue" protection setting, `squash` merge method, `merge_group` CI trigger and repository ownership/plan before any implementation.
3. **Out of scope and guardrails:** implementing any option (Option 1, 2 or 3), changing `main-tools` branch protection or repository merge methods, changing `.github/workflows/ci.yml`, or absorbing GH-565 (OPEN) or GH-541 (CLOSED) is explicitly out of scope for GH-573. No delivery commit sets this record `Accepted`; acceptance happens only at the owner's pull-request review.

## Verification Criteria

- **Metric: rule preservation** — every observed landing lands the exact tested head through the delivered provider-side squash landing (`squash`, expected-head guard), with one PR per ticket and no force/bypass/queue/auto-merge added — **Target:** 0 violations, 0 contract changes — **Window:** 2026-12-21 baseline and each subsequent review.
- **Metric: protection and merge settings unchanged** — `main-tools` shows `strict=true`, `enforce_admins.enabled=true`, `required_linear_history.enabled=true`, the same eight required status contexts, `allow_squash_merge=true`, `allow_auto_merge=false` — **Target:** exact match with the 2026-12-21 observation — **Window:** each revisit trigger and after any owner settings change.
- **Metric: landing throughput** — landings per 17-hour window and per-landing wall clock — **Target:** keep the accepted ~22 landings in 17 hours; a sustained drop materially below it (or waits materially above the 2026-12-21 22 to 35 minute / 30 to 67 minute evidence) reopens this decision — **Window:** first two weeks after acceptance and first retrospective.
- **Metric: three-ready-PR CI time** — measured active CI (full-battery `gate.outcome.elapsedMs` + PR CI run durations) and wall clock (first-to-last merge timestamps, `waitSeconds`, cancelled stale-head gate operations) for three ready pull requests, plus a batch of three if ever tried — **Target:** record the real value once a moment with three ready pull requests is provided; compare with the current estimates (~123 min active serial; ~37–40 min one combined-tip run, ~111–123 min tested-head batch) — **Window:** first available three-ready-PR moment (contract OQ-01).
- **Metric: CI-duration and protection revisit threshold** — one-landing CI time and protection rule state — **Target:** revisit if CI drops well under 20 minutes or the protection rule changes — **Window:** each retrospective / on settings change.
- **Metric: scope boundary of GH-573** — diff touches only the decision record, index, named guides and change folder; no implementation, no CI/protection/merge-method change, neither GH-565 nor GH-541 absorbed — **Target:** exact — **Window:** GH-573 pull-request review.

## Confidence Rating

**Medium-High.** The load-bearing facts are High confidence because they were read directly on 2026-12-21: the `main-tools` protection response, repository merge settings and owner type via `gh api`; the delivered landing contract and merge/sync commands in source; the CI workflow and `pr-base-guard.yml`; the `verify.max-concurrent-gate-batteries` default and the absence of a repository override; the sync-budget refusal in `queue.ts` and `error-table.ts`; and the GitHub merge queue constraints in GitHub's current documentation. The 2026-12-21 delivery-window figures (37 to 40 minute battery, 17,272 to 17,292 tests, 22 to 35 minute and 30 to 67 minute waits, six cancelled gate operations, 41-minute ticket median over 23 merged pull requests) are Medium-High because they come from the ticket's recorded owner comment and evidence rather than a fresh independent run. The CI-time estimates and the batch-of-three cost are Medium: no real measurement exists until a moment with three ready pull requests is provided. AI-generated confidence is not evidence; the cited reads, API responses, docs and recorded observations are the evidence, and the owner's pull-request review is the acceptance authority.

## References

- Prior decision: [ADR-0012 — Provider-Side Landing Is the Lifecycle Merge Path](ADR-0012-provider-side-merge-landing-path.md) (the landing path this record extends and conditions without superseding).
- Related decisions: [TDR-0094 — Gate-Outcome Reuse on Three Identities](TDR-0094-gate-outcome-reuse-and-ci-run-dedupe.md) (the `productTreeHash`/`baseTreeHash`/`toolchainHash` reuse rule); [TDR-0033 — GitHub Adapter Completion Contract Extensions](TDR-0033-github-adapter-completion-contract-extensions.md); [TDR-0081 — Gate Battery Duration and Affected Selection](TDR-0081-gate-battery-duration-and-affected-selection.md); [TDR-0083 — Release Gate Docs-Only Boundary](TDR-0083-release-gate-docs-only-boundary-by-changed-paths.md).
- Current truth: [Merge and Verify Deploy](../spec/features/feature-merge-verify-deploy.md), [Adapter Ports](../spec/features/feature-adapter-ports.md), [Dispatch Engine](../spec/features/feature-dispatch-engine.md), [Config Layer](../spec/features/feature-config-layer.md), [Quality Gates and PR](../spec/features/feature-quality-gates-and-pr.md), [Verify Gates](../spec/features/feature-verify-gates.md).
- Delivered source read for this record: `packages/cli/src/commands/merge.ts`, `packages/cli/src/commands/sync.ts`, `packages/core/src/app/queue.ts`, `packages/core/src/contracts/error-table.ts`, `packages/core/src/contracts/ports.ts`, `packages/core/src/contracts/adapter-capabilities.ts`, `packages/core/src/config/defaults.ts`, `.github/workflows/ci.yml`, `.github/workflows/pr-base-guard.yml`.
- Change artifacts: `doc/changes/2026-12/2026-12-21--GH-573--batch-landing-policy/chg-GH-573-contract.yaml` (DEC-01..DEC-03, VFACT-01..VFACT-16, AC-01..AC-11, PROOF-01..PROOF-11) and `chg-GH-573-pm-notes.yaml`; GH-573 ticket body and 2026-12-21 owner comment.
- Branch protection and repository settings (read 2026-12-21): `https://api.github.com/repos/juliusz-cwiakalski/agentic-delivery-os/branches/main-tools/protection`; `https://api.github.com/repos/juliusz-cwiakalski/agentic-delivery-os` (`allow_squash_merge=true`, `allow_merge_commit=true`, `allow_rebase_merge=true`, `allow_auto_merge=false`, `delete_branch_on_merge=false`, `default_branch=main`, `owner_type=User`, `private=false`).
- GitHub documentation (fetched 2026-12-21): [Managing a merge queue](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue), [About protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches), [Managing a branch protection rule](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule), [Merging a pull request with a merge queue](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/merging-a-pull-request-with-a-merge-queue), [Automatically merging a pull request](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/incorporating-changes-from-a-pull-request/automatically-merging-a-pull-request).
- Out-of-scope separate items (not absorbed): GH-565 (OPEN, landing class and CEO wake for an open gate), GH-541 (CLOSED, engine-driven re-sync of open lanes).
