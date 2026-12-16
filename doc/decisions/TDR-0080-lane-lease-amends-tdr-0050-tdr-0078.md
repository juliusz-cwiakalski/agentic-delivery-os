---
id: TDR-0080
decision_type: tdr
status: Proposed
created: 2026-11-28
decision_date: null
last_updated: 2026-12-16
summary: "GH-412 DEC-1..DEC-14: the dispatch family's lease becomes a per-lane lease — the declared `worktree` scope acquired under `queue.leases:<repository>#<work-item>`, one active lease per (repository, ref) — while the repository remains the contention domain and a per-repository cap (`lane.max-concurrent-lanes`, shipped default 1) admits a second lane inside the same atomic claim as the declared budget (`lane.min-paid-balance-per-lane` against `lane.paid-balance`, applied from the first lane and fail closed on an absent balance) and the durable `dispatch.lane-sync` sync-iteration fact. The `pr_creation` tail gains one bounded base fetch through a new adapter fetch seam (`fetch --no-tags --refmap= <remote> <base>`), a local behind test, and one append-only sync merge (never a rebase, because the landed push is non-force), recorded as `dispatch.lane-sync` (`delivery.dispatch.lane-sync.v1`); the evidence sequence (post-sync commit-range gate, synced-head push, CI-only `verify gates <ref> --head <sha>` read) runs whenever the `sync` answer's additive `consumed` boolean is true and no pull request exists yet, on the merge invocation and on every re-entry, so a spent lane still fetches and answers `up-to-date`. A cap above 1 with `lane.disable-worktrees: true` fails closed at configuration validation naming `lane.max-concurrent-lanes`; the append-only sync merge is a declared member of MERGE_GIT_OPERATIONS; and a work item whose plan declares two or more member repositories is refused by name after one bounded plan read. This record amends TDR-0050 (DC-1..DC-3) and TDR-0078; neither is edited. Amended by GH-541 (DEC-07): the lane-owned one-completed-merge lifetime bound is unchanged, and a separate engine re-sync budget governs `jaiship sync --open` — at most one bounded fetch, behind test and append-only merge per open lane per invocation, recorded in the same `dispatch.lane-sync` family with the additive optional `trigger: \"open-sync\"` member and no `iteration`, so a landing re-sync never spends the lane's own iteration or changes its admission; each verified synced head is published through the delivered lane push use case with one `dispatch.lane-push` record, which keeps the tail's `consumed: false` no-work arm honest save the one ordering D10's A-4 names, while a lane-owned merge keeps the three-act tail. The amendment calls the second-sync-merge revisit trigger and is made in place because the record is Proposed; no new decision record is created. Delivery status at authoring: the delivered composition reads the lane's branch declaration, change folder and gate-run capsule from the invoking checkout, so an unlanded lane behind the base, run from the main checkout, is refused before its merge and nothing is published (Unresolved Questions)."
owners: ["Juliusz Ćwiąkalski"]
service: "the dispatch engine's lane lease and admission, the `pr_creation` sync tail and its CI-only head read, per-lane closeout, and the lane operator surfaces"
decision_scope: repo
review_date: null
business_impact: "A repository can deliver non-conflicting changes concurrently once its owner raises the cap, instead of serialising them behind one repository-exclusive lease; the shipped default of 1 keeps today's behaviour and cost. A lane that has fallen behind can no longer report a pull request on a head that cannot merge: the tail syncs, gates, pushes and confirms CI before the pull request, so a behind branch is stopped by name rather than discovered at merge time."
customer_impact: "An operator reads a refused second lane from one declared identity with a bounded detail (the cap and its deterministic named lease, the required and declared balance, or the requesting ref whose fresh dispatch consumed its iteration), sees each lane's worktree and behind-ness on three surfaces without a network call, and sees a refused tail (conflict, unmet precondition, gate verdict, push cause, CI label) named in the lane's own report and folded into the attempt evidence."
classification:
  domains: [dispatch, queue, lease, concurrency, delivery-lifecycle, git-seams, closeout, configuration, operations]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: moderate
  stakes: high
  urgency: medium
  uncertainty: medium
  blast_radius: org
  recurrence: recurring
governance:
  driver: "@pm (the GH-412 delivery session: the record was drafted in-session from the specification's DEC-1..DEC-14 and the TDR-0079 structure, and the PM adopted it as Proposed)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-412 pull-request review; AI does not accept this R2 record"
  contributors:
    - "@pm (GH-412 intake and the binding rulings R1 to R41)"
    - "@spec-writer (GH-412 specification v1.9: DEC-1 to DEC-14, F-1 to F-9, DM-1 to DM-12, NFR-1 to NFR-12, AC-F1-1..AC-F9-3)"
    - "@readiness-reviewer (GH-412 Definition-of-Ready iterations 1 to 4)"
    - "@test-plan-writer (GH-412 test plan v1.8)"
    - "@plan-writer (GH-412 plan v1.7)"
    - "@decision-advisor (consulted on the decision; its alternate draft was not adopted)"
    - "@decision-advisor (the GH-541 decision act: the in-place amendment recording the engine open-sync budget, the additive optional `trigger` member, verified-head publication and the called revisit trigger)"
    - "@contract-author (GH-541 contract DEC-01, DEC-07, NG-01, NG-02, NG-03, OQ-01, OQ-02, OQ-06 and RSK-08: the source the amendment formalizes)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-412 pull-request review)"
    - "@decision-critic (GH-541: read-only challenge of the in-place amendment; verdicts REWORK, REWORK, PASS_WITH_RISKS; every finding verified against source and applied)"
  performers:
    - "@coder (the contracts, the lease and admission, the fetch and merge seams, the sync command and head mode, the behind surfaces, and per-lane closeout)"
    - "@toolsmith (the `pm` agent definition's `pr_creation` tail)"
    - "@doc-syncer (the lifecycle documentation reconciliation)"
    - "@coder (GH-541: the `sync --open` form, the engine re-sync mode, the additive optional `trigger` member and its validator, and verified-head publication through the delivered lane push use case)"
  informed:
    - "Owners of repositories raising `lane.max-concurrent-lanes`"
    - "Operators running several open lanes: the CEO coordinated iteration invokes `jaiship sync --open` after each `jaiship merge` (GH-541)"
    - "Future authors of per-lane spend or cost-aware admission (GH-378)"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, critic, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "A per-lane spend read or a cost-derived budget is proposed. The declared budget is the seam it replaces; deriving funding from `spend`'s zero is rejected here."
  - "A second sync merge per lane is proposed. One completed merge is the lane's lifetime bound; raising it re-decides the interim spend bound. GH-549 did not call this trigger: it adds no second merge and leaves the one-completed-merge lifetime bound in place, admitting only a recorded-lane resume past the consumed-iteration refusal. GH-541 calls this trigger: `jaiship sync --open` performs one append-only sync merge per open lane per invocation under a separate engine re-sync budget, so a long-lived lane takes a second sync merge and one more per later landing. The interim spend bound is re-decided as two budgets (D10): the lane-owned whole-life bound of one completed merge stands unchanged, and the engine bound is one completed merge per lane per invocation, limited by the number of landings and never by the lane's own iteration. Neither bound is cost-derived, so the per-lane spend read trigger above stays open."
  - "A fetch is proposed inside the merge seam, or a second remote-read act is added to the fetch seam. The merge seam's no-network contract is delivered and scanned."
  - "A cap above 1 is proposed to be accepted with worktrees disabled, or coerced to 1. The combination is a validation refusal, not a residual."
  - "A multi-repository lane or a per-member worktree is proposed. The refusal is this record's settled arm until that later change."
  - "`consumed` is proposed to be replaced by the `iteration` member as the tail's condition. The two members are distinct by construction."
links:
  related_changes: ["GH-412", "GH-549", "GH-541"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/spec/features/feature-dispatch-engine.md"
  contracts:
    - "doc/changes/2026-12/2026-12-16--GH-541--landing-tail-resync-lane-env-peak-policy/chg-GH-541-contract.yaml"
    - "doc/changes/2026-12/2026-12-15--GH-549--dispatch-resume-after-consumed-sync/chg-GH-549-contract.yaml"
  diagrams: []
  decisions: ["TDR-0050", "TDR-0078", "TDR-0079", "TDR-0049", "TDR-0011", "ODR-0006"]
---

# TDR-0080: A Lease per Lane and a Sync Before the Pull Request

## Context

The delivered lease is repository-exclusive: one claim before a lane spawns, one fold keeping at most one active lease per repository, and one `queue.lease-conflict` for any other ref in the same repository. Sibling worktrees are provisioned per lane, but nothing can run two of them. A branch that falls behind is discovered at merge time (`merge.sync-required`), after the lane has already reported `pr-open`. Closeout and the operator surfaces have no explicit rule for the concurrent case. This record settles the per-lane lease, the declared admission, the sync-before-pull-request tail, the per-lane closeout, and the operator facts, and amends the two delivered records whose identity it moves.

Amended by GH-541. The delivered tail syncs a lane once, before its pull request. With several lanes open at once, every landing moves the base branch and leaves the other open pull requests behind, and the one-completed-merge lifetime bound cannot re-sync them: one more merge would spend the iteration the lane's own tail and a fresh dispatch still need. Re-sync was being done by hand from outside the lanes and refused by the seat, and an open pull request gets no `pr_creation` tail run from the CEO coordinated iteration, so a merge performed by the engine alone would leave the provider head unpublished. This amendment records the separate engine budget, the verified-head publication, the tail split and the disposition of the revisit trigger it calls (D10).

## Problem Framing (Clarified)

- A repository cannot deliver two non-conflicting changes concurrently because the lease, not the work, is the serialiser.
- Admission of a second lane has no declared conditions: no cap, no budget, and no readable sync-iteration fact.
- `pr-open` is reported for a head that cannot merge because it is behind; the unmergeability surfaces only to a human at merge time.
- The delivered `verify gates` needs an open pull request, so it cannot read CI on a pushed head before the pull request exists.
- A spent lane whose tail stopped downstream cannot re-enter if the budget refuses before any act.
- Nothing refuses a multi-repository work item by name.
- Amended (GH-541): after a landing every other open lane is behind, the whole-life bound cannot re-sync a lane without spending its own iteration, and an open pull request has no tail run to publish a re-synced head.

## Constraints (Hard Requirements)

- **C-1: Cap 1 is today, byte for byte.** Every delivered refusal identity, exit, bounded detail, and projection is unchanged, the fold returns one lease per repository, and the only payload delta is the lane lease's `leaseScope` value.
- **C-2: Every admission verdict is decided inside the one claim**, from facts read under its fence; the claim is invoked exactly once per dispatch.
- **C-3: The sync is append-only.** The landed push is non-force, so a rebased history could not be pushed; the sync is one merge, never a rebase, never a force.
- **C-4: The merge seam stays network-free.** The fetch is a sibling adapter seam; the merge path's no-fetch scan is unedited and green.
- **C-5: The budget bounds completed merges, not fetches or answers.** A spent lane still fetches and tests, so a corrected lane can re-enter.
- **C-6: No new result token, derivation arm, corroboration source, comparison reason, or attempt-record field.** The answer set stays five values and gains no CI member.
- **C-7: The operator surfaces stay read-only.** At most one lane-sync family read per answer, taken only when a listed lane has a worktree path, and at most two local read-only git invocations per lane.
- **C-8: The vocabulary is ODR-0006's.** No coined identifier contains the tracker's reserved word.
- **C-9 (GH-541): The lane-owned budget is untouched.** The lane-owned bound, the `consumed` answer member and the `queue.sync-budget-exhausted` admission are unchanged and read only records carrying `iteration`; no engine re-sync spends, restores or refuses a lane's iteration; this holds within the family's bounded read window (Negative Outcomes).
- **C-10 (GH-541): One additive optional member, no new record surface.** `trigger` joins the delivered `dispatch.lane-sync` record; no record kind, key, payload schema version, error identity or exit class is added, and publication reuses the delivered `dispatch.lane-push` record.
- **C-11 (GH-541): `merge` stays byte-identical.** The re-sync is one typed command invoked after a landing, never a step inside the merge transaction or its post-landing hook.
- **C-12 (GH-541): A published head is a verified head.** Only a `synced` entry is verified, at the full gate tier, and only a verified entry is published; a refused push fails its own entry and no other. Negotiable only for the one exception D10 declares.
- **C-13 (GH-541): No raw git and no main-checkout sync.** Every act runs in the lane's own worktree through the delivered fetch, merge and push seams; an open pull request with no recorded lane worktree is reported `skipped` and is never synced in the main checkout.

## Decision Drivers

Parallel delivery without giving up per-work-item single flight; an honest `pr-open` for a branch that can merge; a bounded, declared growth with cap-1 fidelity; a failure mode that is named, not silent; and a typed stack that stays a typed stack (no shell, no raw git, no credential handling in a new place). Amended by GH-541: an open lane stays mergeable after each landing without spending the iteration its own tail needs; a published head is a verified head; and one typed command, not a hook, owns the re-sync.

## Decision Rights (DACI)

Driver and author: the GH-412 delivery session, which drafted the record from the specification's DEC-1..DEC-14 and the TDR-0079 structure, adopted as `Proposed` by the PM. `@decision-advisor` was consulted; its alternate draft was not adopted. Contributors: the artifact authors and the readiness gate. Decider: the human owner at pull-request review. Consulted: the reviewer. Informed: operators raising the cap and future per-lane spend authors. Amended by GH-541: the in-place amendment is a decision act delegated to `@decision-advisor` at the change's PH-05-S04 step, because the engine budget calls this record's second-sync-merge revisit trigger and a governing-decision change is the decision owner's to write, not a documentation edit; the decider and the acceptance act are unchanged.

## Evidence, Assumptions & Unknowns

- Code truth (read for this record): the closed scope set `["repo-exclusive","worktree"]` with `worktree` declared-only; the repository-keyed append target and fold; the in-fence claim with `queue.single-flight`, `queue.lease-conflict`, and the evidenced stale takeover; the repository-keyed renewal; the lane record keyed per ref with additive `worktreePath`; the push seam's fixed-argv, literal non-shell, one-attempt, 60 000 ms house style; the merge seam's no-network scan and the `refresh` rebase; the delivered commit-range gate's four verdicts and its merge-subject tolerance; and the `verify gates` open-pull-request-first workflow.
- Code truth (read for the GH-541 amendment): `runLaneSync` takes an optional `mode` whose absent value is the lane-owned path. In `engine-resync` mode every appended record carries `trigger: "open-sync"`, the consumed refusal is skipped and a completed merge omits `iteration`, so the family's `consumed` is still decided only by records carrying `iteration`; the record validator refuses any other `trigger` value and a record carrying both `trigger` and `iteration`. `runOpenSync` dedupes and sorts candidates by ref, caps the processed set at 100, skips a candidate with no recorded lane worktree, verifies only a `synced` entry at tier `full`, publishes only a verified entry and isolates a per-ref refusal; publication answers `pushed`, `failed` or `none`. The lane push use case performs one fast-forward push and appends one `delivery.dispatch.lane-push.v1` record after the act, never forcing, amending or resetting; the seam pushes `HEAD` to the change branch at act time, and the publication port reports `failed` with reason `head-mismatch` when the pushed head is not the verified head. The sync merge seam checks its preconditions before any merge starts, so a detached head, the wrong branch, a tracked or staged modification, or a merge or rebase in progress is refused and starts no merge. Admission consumption reads only records carrying `iteration`.
- Fact: the GH-541 contract (DEC-01, DEC-07, NG-01, NG-02, NG-03, OQ-01, OQ-02, OQ-06, RSK-08) is the source this amendment formalizes; the record must not diverge from it.
- Fact: the PM `pr_creation` tail rule states the same split: a lane the engine re-synced answers `consumed: false` for a head the engine already verified and published, and a lane-owned merge records `iteration: 1` and keeps the three-act tail.
- Fact (delivery status at authoring, reproduced through the production composition after the `@decision-critic` challenge): the open-sync composition resolves the lane's branch declaration, its change folder and its gate-run capsule from the invoking checkout, not from the lane worktree. The branch name comes from the pm-notes `branch:` declaration read over the invoking checkout's `doc/changes`; for an unlanded lane it is absent, `runLaneSync` falls back to `HEAD`, and the merge seam refuses `wrong-branch`. Behind that refusal the same lookup resolves no change folder for the lane, so `runGateRun` would refuse with `the change folder is absent`. Run from the main checkout, `sync --open` therefore reports every unlanded open lane that is behind the base `failed` (`merge.transaction-aborted`), appends no record for it and publishes nothing, while an unlanded lane already up to date is recorded `up-to-date` with `branch: "HEAD"` in place of its branch name. The production proof passes only because its fixture carries the lane's change folder and pm-notes in the invoking checkout.
- Unknown (GH-541): `sync --open` takes no lane lease and checks no live session, and the change's risk register does not list a lane that is still working when the engine merges into its worktree. The delivered behaviour is stated under Negative Outcomes and in D10; whether a lane with a live lease or session should be skipped is undecided.
- Assumption: the state root is the clone's, shared by every linked worktree, so a lease written by one lane is visible to a dispatch from another.
- Assumption: the plan artifact is readable in the invoking checkout when the multi-repository refusal runs; an absent or unreadable plan keeps today's `queue.entry.unobserved`.
- Unknown: live operator evidence on whether one sync iteration is too tight; the budget is a declared policy that later evidence may re-tune (a revisit trigger). GH-549 leaves the one-completed-merge bound unchanged and does not call this trigger: there is no operator evidence that the bound is too tight, only that a recorded lane must be able to resume after its consumed iteration. GH-541 brings operator evidence of another kind: re-sync after a landing was being done by hand outside the lanes and refused by the seat, so an open lane needs a re-sync the whole-life bound cannot give. The answer is a separate engine budget, not a raised lane-owned bound; whether one lane-owned iteration is too tight for the lane's own tail is still unknown.

## Mental Models & Techniques Used

Contention domain versus admission authority; a fence as the one decision point; an append-only ledger with latest-wins per key and consumption decided across the whole family; a history shape chosen by what the landing contract can carry; and a read posture stated as a bound rather than a promise.

## Alternatives Considered

- **Keep the repository-exclusive lease and layer the cap on top** — the record would say exclusive while two lanes exist, and the projection would lie. Rejected.
- **A per-ref lease with no scope change** — leaves the declared scope unimplemented and hides the contract change. Rejected.
- **Per-repository counting with a shared append key** — two lanes would share one target. Rejected.
- **A hidden default above 1** — the ticket pins today's behaviour as the default. Rejected.
- **Deriving funding from `spend`** — it reports zero cost, so any derivation admits everything. Rejected.
- **A pre-act budget refusal** — it deadlocks a corrected lane; the budget bounds merges. Rejected (DEC-11).
- **Reusing `refresh`'s rebase as the sync** — the landed non-force push cannot carry it. Rejected.
- **Syncing after the pull request** — it reports a behind head first, the exact defect. Rejected.
- **A CI read built into `sync`** — it adds a sixth answer member or a verdict surface to a five-value answer. Rejected.
- **A full `verify gates` run before the pull request** — it needs an open pull request and evaluates gates that cannot pass yet. Rejected.
- **A fetch inside the merge seam** — it contradicts a delivered, scanned no-network contract. Rejected.
- **Accepting the shared remote-tracking update** — it makes one clone's common ref a shared point of failure across lanes. Rejected; `--refmap=` is required.
- **Warning on, or coercing, a cap above 1 with worktrees disabled** — it hides a hazard; the combination fails closed. Rejected.
- **A cache or a live equality for `behind`** — a query must stay network-free and record-derived. Rejected.
- **Selected: the per-lane lease, the in-fence admission, the fetch sibling seam, the append-only merge, the consumed-keyed tail, the per-lane closeout, and the named multi-repository refusal.**
- **Amendment alternatives (GH-541) are evaluated in D10, A-6**: a raised lane-owned bound, a re-sync inside `merge`, a new record kind or schema version, an `iteration`-carrying open-sync record or a push left to the lane tail, and a superseding decision record are each rejected there against C-9 to C-13.

## Decision

### D1: The lane lease

The dispatch family acquires the declared `worktree` scope under `queue.leases:<repository>#<work-item>`. The fold keeps one active lease per (repository, ref); a duplicate acquisition for one (repository, holder, acquiredAt) still fails closed. The repository remains the contention domain and the cap is the admission authority. The operator `queue claim` and the daemon keep `repo-exclusive`, the repository key, and their one-lane behaviour.

### D2: The cap and the admission order

Admission is decided inside the one atomic claim, in this order: per-work-item single flight naming the holder; the cap (the repository's live lane leases, with a live `repo-exclusive` lease filling every slot; at or above the cap the delivered `queue.lease-conflict`, with `cap:<n>; live:<n>` appended only above cap 1 and the deterministic newest other-ref live lease named); the declared budget; the sync iteration; the claim. Every refusal is pre-session and appends nothing. Amended by GH-549: the sync-iteration refusal applies only to a fresh dispatch, keeping `queue.sync-budget-exhausted` with detail `lane:<ref>; iteration:<n>` projected into `error.summary`; a recorded-lane resume (`--resume-prompt` plus a resolved recorded lane carrying a session identity) skips only that refusal, while the admission order, the unreadable-family fail-closed refusal, per-ref scope, and the error identity and table stay unchanged with no CLI help or grammar change. Amended by GH-541: the sync-iteration step and `queue.sync-budget-exhausted` read only records carrying `iteration`; an engine open-sync record carries `trigger: "open-sync"` and no `iteration`, so a landing re-sync neither spends nor restores a lane's iteration and the admission order is unchanged.

### D3: The declared budget

`lane.max-concurrent-lanes` (positive integer, default 1), `lane.min-paid-balance-per-lane` (non-negative integer, default 0), and `lane.paid-balance` (non-negative integer, absent by default). Admission requires `balance >= floor x (live + 1)`; floor 0 always funds; a positive floor with an absent balance fails closed as `queue.budget-unmet` naming the floor, the required total, and the absence. The rule applies from the first lane. Nothing reads `spend`.

### D4: The durable sync fact

One append-only record kind `dispatch.lane-sync` (`delivery.dispatch.lane-sync.v1`, key `dispatch.lane-syncs:<ref>`), with four record outcomes (`up-to-date | synced | conflicted | failed`) and five answer outcomes (the four plus the answer-only `sync-budget-exhausted`). One record per invocation that performed an act — fetched, or failed to resolve a base — including `up-to-date`. `baseRef` is present exactly when a base resolved; `baseHead` is absent on every `failed` record. Consumption is decided by any record in the family that carries `iteration`. Amended by GH-541: the record gains one additive optional member, `trigger`, whose only value is `"open-sync"`. Every record the engine re-sync mode appends carries it (`failed`, `up-to-date`, `conflicted` or `synced`) and none carries `iteration`; a lane-owned record never carries `trigger`; the validator refuses any other value and a record carrying both members. No record kind, key or payload schema version is added, and the four record outcomes and five answer outcomes are unchanged.

### D5: The sync-before-pull-request history shape, and the fact the tail keys on

One bounded fetch through the new fetch seam, one local behind test, and one append-only merge of the fetched base into the change branch only when behind and unspent. The tail's evidence sequence (post-sync commit-range gate, synced-head push, CI-only head read) runs whenever the `sync` answer's `consumed` boolean is true and no pull request exists yet, on the merge invocation and on every re-entry. `consumed` is present on every answer and is true exactly when any record in the lane's family carries `iteration`; `iteration` is present exactly when THIS invocation completed a merge, so an `up-to-date` re-entry carries `consumed: true` with no `iteration`. The tail keys on `consumed`, never on `iteration`. Amended by GH-541: the engine's `jaiship sync --open` runs the same fetch, behind test and append-only merge in each open lane's worktree, verifies a `synced` head through the full gate tier with green gate reuse, and publishes only a verified head through the delivered lane push use case: one fast-forward push, reported pushed only when the pushed head is the verified head, and one `dispatch.lane-push` (`delivery.dispatch.lane-push.v1`) record appended after the act. Because an open-sync record omits `iteration`, a lane the engine re-synced answers `up-to-date` with `consumed: false` and the tail takes its no-work arm; D10's A-4 states exactly when that arm is honest and what it skips. The rule that `iteration` is present exactly when the invocation completed a merge is the lane-owned path's rule: a lane-owned merge records `iteration: 1`, answers `consumed: true` and keeps the three-act tail, while an engine merge records `trigger` in its place.

### D6: The merge-bounded budget and re-entry

One completed merge per lane for its lifetime, and that bound is unchanged by GH-549. A conflicted attempt and a precondition-refused attempt complete no merge and consume nothing. A spent lane's default form still performs the one bounded fetch and behind test; when the branch contains the base it appends one `up-to-date` record and answers `up-to-date`, and it answers `sync-budget-exhausted` (no merge, no record) only when a merge would be needed. `--check` merges nothing and stays available. Amended by GH-549: a recorded-lane resume is admitted past a consumed sync iteration so a lane whose pre-PR sync completed can finish its remaining lifecycle work; the fresh-dispatch refusal is unchanged and still carries `lane:<ref>; iteration:<n>` in `error.summary`. Amended by GH-541: that lane-owned bound is unchanged, and a second, separate budget governs the engine's `sync --open` (D10). Each invocation performs at most one bounded fetch, one behind test and one append-only merge per open lane, whatever the lane's lane-owned `consumed` flag, and records the act without `iteration`. A lane whose lane-owned iteration is spent therefore still re-syncs after a landing, while `sync <ref>` on that lane keeps the delivered `sync-budget-exhausted` answer with no merge and no record. The two budgets never share consumption.

### D7: The fetch seam as the first remote-read act

A new adapter seam in the push seam's house style, fixed argv `fetch --no-tags --refmap= <remote> <base>`, one attempt, a literal non-shell child, the 60 000 ms injectable bound, a bounded local remote resolution, and the push seam's remote-name and non-interactive guards. The empty `--refmap=` is required: without it git would update the shared `refs/remotes/<remote>/<base>` in the clone's common directory and parallel tails would contend on one ref lock; with it only `FETCH_HEAD` is written. The merge seam keeps its no-network contract and its scan is unedited. The append-only sync merge is a declared member of `MERGE_GIT_OPERATIONS`, so the union stays the truth of everything the seam performs.

### D8: The worktree guard, the operator facts, and the multi-repository arm

A cap above 1 with `lane.disable-worktrees: true` fails closed at configuration validation with `config.value.invalid` naming `lane.max-concurrent-lanes`, in the delivered failure shape. `behind` (three operator surfaces plus the `sync` answer) and `consumed` (the `sync` answer) are additive booleans: `behind` present when computable and absent byte-identically otherwise; `consumed` always present. A work item whose plan declares two or more distinct member repository keys is refused `dispatch.multi-repository-unsupported` after one bounded local plan read that precedes the queue-entry lookup, before any claim, spawn, resume, worktree, or record.

### D9: The amendment, stated exactly

TDR-0050's DC-1 (the lease scope), DC-2 (the same-ref and other-ref verdicts), and DC-3 (the never-renew rule) are amended as they now apply to a per-lane lease; TDR-0078's per-repository renewal is amended to per lane. Neither record is edited. TDR-0080 stands alone with its index row.

### D10: The engine open-sync budget, verified-head publication, and the called revisit trigger (GH-541)

This subsection is the GH-541 amendment's operative statement. It extends D2, D4, D5 and D6 as marked in place above and leaves D1, D3, D7, D8 and D9 as written.

**A-1: The separate engine budget.** `jaiship sync --open` is the one typed post-landing re-sync command. Per invocation it selects the active dispatch lanes that have a recorded worktree path and the open delivery requests whose source refs map by branch convention, dedupes and sorts them by ref, caps the processed set at 100 and reports `saturated` and `truncated`. A candidate with no recorded lane worktree is reported `skipped` with reason `no-lane-worktree` and is never synced in the main checkout. For each remaining ref it performs at most one bounded fetch, one behind test and one append-only merge in that lane's worktree, whatever the lane's lane-owned `consumed` flag. The bound is one completed merge per lane per invocation, separate from the lane-owned whole-life bound: the two never share consumption, so repeated landings each re-sync the same open lane, and a lane whose lane-owned iteration is spent still re-syncs. Delivery status at authoring is recorded at the end of A-3.

**A-2: The additive optional `trigger` member.** Every record an engine re-sync appends to the delivered `dispatch.lane-sync` family carries `trigger: "open-sync"` and never `iteration`; a lane-owned record never carries `trigger`. Lane-owned consumption, the `consumed` answer member and the `queue.sync-budget-exhausted` admission read only records carrying `iteration`, so an engine re-sync neither spends nor restores a lane's iteration, within the family's bounded read window (Negative Outcomes). No record kind, key or payload schema version is added.

**A-3: Verified-head publication.** Only a `synced` entry is verified, through the full gate tier with green gate reuse (`reuse` when a green full-tier outcome already stands at the same three identities, else `run`). Only a verified entry is published: one call to the delivered lane push use case bound to the lane worktree, which pushes the worktree's head fast-forward and appends one `dispatch.lane-push` record after the act; the open-sync answer reports publication `pushed` only when the pushed head is the verified head. An entry that is not a verified `synced` entry publishes nothing (`none`). A refused push marks publication `failed` with the delivered cause, fails only that entry and never stops a later ref. The answer is data-bearing, with sync, verification and publication facts on every entry and one rendered line per entry, and exits 0 only when every entry is `synced`, `up-to-date` or `skipped` with verification passed and publication `pushed` for a `synced` entry or `none` otherwise; any other entry exits 1. The CEO coordinated iteration invokes the command after each `jaiship merge`, names the failing entries on exit 1 and continues without retrying or halting. `merge` stays byte-identical. Delivery status at authoring: A-1 to A-3 state the decision, not a claim that the delivery is complete. The delivered composition reads the lane's branch declaration, change folder and gate-run capsule from the invoking checkout, so an unlanded lane behind the base, run from the main checkout, is refused before its merge (`wrong-branch`), and behind that refusal verification would refuse the absent change folder; nothing is merged or published for that lane (Evidence; Unresolved Questions). C-12 is therefore satisfied only vacuously for an unlanded lane until those reads are bound to the lane worktree.

**A-4: The tail split.** Because an open-sync record omits `iteration`, a lane the engine re-synced answers `consumed: false`, and when it is up to date the tail takes its no-work arm. That arm is the arm a lane that was never behind already took, so it is honest in the delivered sense, with one exact condition: when the lane has not advanced since the re-sync, the head the arm would have gated and pushed is the head the engine verified and published, and the tail would only repeat both acts. When the lane has advanced since, its own quality-gates phase stands behind the final head only when that phase still lies ahead of the lane after the merge, as it does for every lane that was never behind; what the arm then skips is the tail's own re-run of the commit-range gate and its CI-only head read, which are declared under Negative Outcomes rather than assumed away. The arm also runs when the engine's verification failed or its publication was refused, because the open-sync record then stands without a publication: nothing was published and the provider head stays stale until the lane's own tail push. The two sub-cases differ in what stands behind the head that push publishes. After a refused publication the engine's verification passed, because publication follows only a passed verification, so the head is engine-verified and the arm's claim holds in full; only the publication was missing, and the tail's own push supplies it. After a failed verification no gate from the engine stands behind the merged head; it is gated by the lane's quality-gates phase only when that phase still lies ahead of the lane after the merge. A lane already past that phase publishes a head its own gates never saw and the engine's gates rejected or never examined; the pull request then rests on the merge command's gate verification alone, because the arm also skips the CI-only head read. That ordering, a failed engine verification on a lane already past its quality-gates phase, is the arm's one dishonest case. The tail keys on `consumed`, which an open-sync record never sets, so it cannot tell the case apart; the case is declared here, under Negative Outcomes and as an open item rather than assumed away. A lane-owned merge records `iteration: 1`, answers `consumed: true` and keeps the delivered three-act tail (post-sync commit-range gate, synced-head push, CI-only head read). The tail still keys on `consumed`, never on `iteration`, and still gates the three acts, never the pull request itself.

**A-5: The revisit trigger, called.** The trigger "a second sync merge per lane is proposed" is called: an open lane can now take one engine merge per landing besides its one lane-owned merge. The interim spend bound that trigger guarded is re-decided as two budgets, each with its own reason. The lane-owned bound stays one completed merge for the lane's lifetime, because the lane's own pre-pull-request sync is a single lifecycle act and admission refuses a lane that has spent it. The engine bound is one completed merge per lane per invocation, because a landing is exactly the event that makes an open lane stale and each landing deserves one re-sync; its total for one lane is limited only by the number of landings, never by the lane's own iteration; the candidate cap bounds one invocation, not a lane's lifetime. Neither bound is cost-derived. The per-lane spend read trigger stays open, and a cost-derived engine budget re-decides this clause through a reviewed change.

**A-6: Rejected amendment alternatives.**

- **Raise the lane-owned whole-life bound** — admission reads `iteration`, so landings would spend a lane's iteration before its own tail ran, and no count has a principled value. Rejected (fails C-9).
- **Re-sync inside `merge` or its post-landing hook** — it couples landing latency and failure to network sync and full gate execution, and `merge` would not stay byte-identical. Rejected (fails C-11).
- **A new record kind or payload schema version for open-sync acts** — one additive optional member on the delivered record carries the origin. Rejected (fails C-10).
- **An `iteration`-carrying open-sync record, or a push left to the lane tail** — the first spends the lane-owned budget and refuses a later fresh dispatch; the second waits for a tail run that an open pull request does not get, so its head stays unpublished. Rejected (fails C-9 and C-12).
- **A superseding decision record** — the immutability rule binds Accepted records and this record is Proposed; the GH-549 amendment of this record and the TDR-0011 amendment of a Proposed record are the in-place precedent, and the change declares no new decision record. Rejected.

**A-7: Unchanged, with the constraint attestation.** The lane lease (D1), the declared budget (D3), the fetch seam and the merge seam's no-network contract (D7), the worktree guard, the operator facts and the multi-repository arm (D8), and the amendment of TDR-0050 and TDR-0078 (D9) stand as written. The amendment satisfies C-1 to C-11 and C-13, C-9 within the family's read window, and takes one declared accepted-risk exception on C-12, recorded after this paragraph. C-1 holds because the amendment touches neither the lane lease, the fold, nor any refusal identity, exit or projection, and the lane-owned `sync <ref>` and `sync <ref> --check` grammar, answers and exit values are byte-identical. C-2 holds because an engine re-sync claims nothing and admits nothing. C-3 to C-5 hold because each engine re-sync is one append-only merge, never a rebase or a force, through the same seams under its own merge-bounded budget, and its publication is the lane push seam's one fast-forward push. C-6 holds for the lane-owned single-ref answer and the attempt record: that answer keeps its five values and gains no CI member, and the attempt record gains no field, the one new member being on the lane-sync record. C-6 does not reach the engine form, which is a new answer shape declared by its own contract and governed by C-10; this amendment does not claim C-6 for it. C-7 holds because `sync --open` is an engine command, not an operator surface: the operator read is unchanged at one family read, newest record per ref, and because an open-sync record carries the base head it fetched, the `behind` posture compares against the latest re-sync's base. C-8 holds because `open-sync`, `engine-resync` and `no-lane-worktree` contain no reserved word. C-9 holds by A-1 and A-2 within the family's read window; C-10 and C-11 hold by A-1 to A-3; C-13 holds for the fetch, merge and push acts, which are bound to the lane worktree, while the lane-scoped reads, and the gate-run capsule write, that the composition still makes against the invoking checkout are the delivery gap named under A-3, not a C-13 exception; C-12 holds by A-3 except for the declared exception, and only vacuously for an unlanded lane at authoring. The verification criteria below pin each.

**Accepted-risk exception on C-12 (negotiable only for a live lane session).** Nature of the violation: the lane push seam pushes the worktree's head at act time and the head comparison follows the push, so a commit a live lane session makes after the merge reported its head and before the push act, during the gate run as well as after it, reaches the provider branch without the engine's verification; the entry is then reported publication `failed` with reason `head-mismatch` and the command exits 1, never `pushed`; the lane-push record the use case appended after the act still says `pushed` at that head, because the comparison follows the append. Accepted risk: the window spans one gate run and ends at the push, inside a lane that `sync --open` does not check for a live session, the push is non-force, the answer never reports that head as published, and the merge command's gate verification remains the authority before anything lands. Mitigation and revisit trigger: the open item on skipping a lane whose lease or session is live; a push pinned to the verified head would remove the exception and re-decides C-12 through a reviewed change.

**A-8: Form of the amendment.** Made in place as a decision act authored by `@decision-advisor`, because the engine budget calls this record's revisit trigger and a governing-decision change is the decision owner's to write, not a documentation edit. Status stays `Proposed` and acceptance stays the human owner's. No new decision record is created, and nothing here supersedes or is superseded. The risks the owner accepts or rejects with the amended record are those named under Negative Outcomes: the publication path unreached for unlanded lanes as delivered, the C-12 live-session exception, an engine merge into a live lane, the no-work arm's ungated ordering, the family read window, the unmeasured engine cost and the absent CI-only head read.

## Trade-offs & Consequences

### Positive Outcomes

- A repository can deliver non-conflicting changes concurrently when its owner raises the cap, and cap 1 remains today.
- A behind lane is stopped before the pull request, and its refusal is named.
- A corrected lane can re-enter the tail instead of deadlocking on a spent budget.
- Admission, the sync, the closeout, and the operator facts each have one declared rule and one bounded read.
- After each landing one typed command re-syncs, verifies and publishes every open lane; repeated landings neither spend a lane's own iteration nor refuse its fresh dispatch (GH-541; the decided outcome, whose delivery status at authoring is under Unresolved Questions).
- An open pull request head becomes current without a hand-run push (decided; not reached for an unlanded lane at authoring, Unresolved Questions), and one lane's conflict, failure or refused push stops no other lane (GH-541).

### Negative Outcomes

- Raising the cap is an operator act with real concurrency risk; the worktree guard removes the worst configuration but not every hazard.
- A re-entry spends one more bounded fetch per attempt (declared residual).
- The budget is declarative, not measured, until a per-lane spend read exists.
- The `behind` indicator under-reports while the local base is stale; the merge gate remains the authority.
- Engine merges are bounded per invocation, not per lifetime: a long-lived lane takes one more append-only merge commit per landing and can meet a conflict later in its life. A conflict aborts and is recorded without losing the lane head, and the lane stays open until corrected (GH-541).
- The engine budget is declarative, not measured: its cost grows with landings and open lanes, at most 100 candidates per invocation, and no per-lane spend read bounds it (GH-541).
- Each synced lane is verified at the full tier after every landing: a sync merge usually changes the lane's tree, so no earlier green outcome stands at the new identities and the first verification is a full gate run. Green reuse applies only when a green full-tier outcome already stands at the merged head's identities, and an unchanged head is not verified at all, because only a `synced` entry verifies (GH-541, RSK-02).
- An engine-published head gets no CI-only head read: `sync --open` verifies through the gate run and reads no CI, and the no-work arm skips the read. CI runs on the provider when the head changes, the merge command's gate verification remains the authority, and `verify gates <ref> --head <sha>` stays available to an operator (GH-541).
- `sync --open` takes no lane lease and checks no live session. A lane worktree with a detached head, the wrong branch, a tracked or staged modification, or a merge or rebase in progress is refused before any merge starts (no merge, no record) and reported `failed` for that entry only; a lane whose tree is clean receives its merge while its session may still be running, and the session's next act builds on the merged head; a commit that session makes after the merge reported its head and before the push act, during the gate run as well as after it, reaches the provider branch unverified, is reported publication `failed` with reason `head-mismatch`, and leaves a lane-push record that still says `pushed` at that head (D10's exception on C-12) (GH-541).
- On exit 1 the CEO coordinated iteration names the failing entries and continues without retrying, so a failed lane stays open and unmerged until something else corrects it (GH-541).
- A failed engine verification or a refused publication leaves an open-sync record without a publication, so the provider head stays stale until the lane's own tail push. After a refused publication the head that push publishes is engine-verified, because publication follows only a passed verification. After a failed verification no engine gate stands behind it: it is gated by the lane's quality-gates phase only when that phase still lies ahead of the lane after the merge, and a lane already past that phase opens its pull request on a head gated by neither, with no CI-only head read, resting on the merge command's gate verification alone (GH-541; D10's A-4, the no-work arm's one dishonest case).
- The lane-sync family is read through a trailing window of its newest 5000 records across every lane. Open-sync records advance that window by one record per open lane per invocation, so a lane-owned `iteration` record leaves the window once 5000 records stand after it across every lane, which can happen while its lane is still open; the lane then reads unspent, a later `sync <ref>` merges again, and a fresh dispatch is no longer refused `queue.sync-budget-exhausted`. The bound is the delivered ledger's; the engine budget makes it arrive sooner (GH-541).
- Delivery status at authoring: the open-sync composition reads the lane's branch declaration, change folder and gate-run capsule from the invoking checkout, so `sync --open` run from the main checkout refuses every unlanded open lane that is behind the base before its merge (`wrong-branch`), records an unlanded lane that is up to date under `branch: "HEAD"`, and behind the refusal its verification would refuse the absent change folder. The decision's publication path is not reached for such a lane until those reads and writes are bound to the lane worktree, and the production proof passes only with the lane's change folder and pm-notes present in the invoking checkout (GH-541).

### Unresolved Questions

None blocking. The single-iteration budget is a declared policy a later change may re-tune on operator evidence; GH-549 keeps the one-completed-merge lifetime bound and records that the revisit trigger is not called for lack of operator evidence. GH-541 calls the second-sync-merge trigger: the interim spend bound is re-decided as two budgets (D10), the lane-owned lifetime bound is unchanged, and the per-lane spend read is still the open question. Six further items stay open; none blocks this record. The first concerns the delivery as it stands and the second the design once that delivery gap is closed:

- [ ] Delivery gap: bind the open-sync lane-scoped reads and writes (the pm-notes `branch:` declaration, the change folder, and the gate-run capsule, which is also written there) to the lane worktree, and extend the production proof with the precondition that the invoking checkout does not carry the lane's folder. As delivered, `sync --open` from the main checkout refuses every unlanded lane behind the base before its merge and records an up-to-date one under `branch: "HEAD"`; the first blocks the change's AC-01 (owner: `@coder` with `@reviewer`, GH-541).
- [ ] Whether the no-work arm should require a green engine verification, or a re-run of the tail's gate, when an open-sync record is newer than the lane's own gate evidence, so a lane already past its quality-gates phase cannot open its pull request on a head gated by neither (owner: Juliusz Ćwiąkalski with `@decision-advisor`; D10's A-4).
- [ ] Whether `consumed` should be decided independently of the lane-sync family's 5000-record read window, so a long-lived lane cannot read unspent (owner: `@decision-advisor` with the next ledger change).
- [ ] Whether `sync --open` should skip a lane whose lease or session is live, so a working lane never receives an engine merge mid-life, and whether publication should be pinned to the verified head, which would close D10's exception on C-12 (owner: Juliusz Ćwiąkalski; a follow-up change decides it).
- [ ] Whether the CEO coordinated iteration should invoke `sync --open` from inside `merge` instead of after it (GH-541 OQ-01, default no; owner: the repository owner, on operator demand).
- [ ] The validator's `trigger` rule (only `"open-sync"`, never together with `iteration`) is read from source and exercised only by records that pass; it has no negative test of its own (owner: `@coder` with `@reviewer`, in the GH-541 review).

## Implementation Plan

The change specification (v1.9), plan (v1.7) and test plan (v1.8) carry DEC-1..DEC-14 and the nine delivery phases; the work lands in this change's branch, with cap 1 proven byte-identical and every growth pinned by a test. Documentation reconciliation and the owner's post-landing measurements follow the lifecycle.

GH-541 delivers this amendment in its own change: the engine re-sync mode, the `trigger` member and its validator, `runOpenSync`, the `sync --open` form, verified-head publication through the lane push use case, the CEO coordinated iteration and the reconciled PM tail rule, each pinned by a test in the delivered suites except the validator's `trigger` rule, which those tests exercise only through records that pass, and the publication path, whose production proof carries the lane's change folder in the invoking checkout (Unresolved Questions). The amendment text itself is authored in place by the delegated decision act, and the change's documentation reconciliation points the pages that state the one-iteration budget at D10.

## Verification Criteria

- Cap 1: the committed branch-point fixture, the lockstep verdict-tuple baseline, and the unchanged-path baselines match byte for byte.
- The two-invocation interleaving admits nothing past the cap at cap 1 or 2.
- A bare-exclusive lease fills every slot; the capacity text appears only above cap 1.
- The budget refuses at `floor x (live + 1) - 1` and admits at the total, from the first lane.
- An unreadable lane-sync family fails admission closed with the delivered `state.*` identity.
- The fetch argv is one git accepts and writes only `FETCH_HEAD`; the merge is a two-parent commit; the merge path carries no fetch.
- A spent lane re-enters: one fetch, one `up-to-date` record, `consumed: true`, no merge, and the pull request is reached.
- Every refusal arm creates no pull request.
- Per-lane closeout removes only its own worktree and queue entry.
- No coined identifier carries the reserved word.
- GH-541, budget separation: after two landings move the base tip, engine re-sync mode merges append-only twice and records two `synced` records with `trigger: "open-sync"` and no `iteration`; lane-owned `consumed` stays false, and a lane-owned merge over a family holding only open-sync records still records `iteration: 1`.
- GH-541, the spent lane: a lane whose lane-owned iteration is spent still re-syncs through `sync --open`, while `sync <ref>` on that lane behind the base answers `sync-budget-exhausted` with no merge and no record, and admission consumption reads only records carrying `iteration`.
- GH-541, the validator: a record whose `trigger` is not `"open-sync"`, or that carries both `trigger` and `iteration`, is refused (the rule is delivered; its negative test is an open item).
- GH-541, orchestration: candidates are deduped, sorted by ref and capped at 100 with `truncated` set only above the cap; a candidate with no recorded lane worktree is `skipped` with reason `no-lane-worktree` and triggers no sync, verify or publish; only a `synced` entry verifies at tier `full`; only a verified entry publishes, once; a publication refusal fails only that entry.
- GH-541, publication: a verified synced head is pushed through the delivered lane push use case, one `dispatch.lane-push` record with verdict `pushed` is appended at that head, and the provider branch head equals it.
- GH-541, the production precondition: an open lane behind the base whose change folder and pm-notes exist only in its worktree is merged, verified and published when `sync --open` runs from a checkout that does not carry them. As delivered this criterion fails: the merge is refused `wrong-branch`, no record is appended for that lane and nothing is published.
- GH-541, the tail split: after engine publication a lane-owned `sync <ref>` answers `up-to-date` with `consumed: false` and the tail runs none of the three acts, while a lane-owned merge with `iteration: 1` still yields `consumed: true` and the three-act tail.
- GH-541, the command surface: `sync --open` exits 0 only when every entry is `synced`, `up-to-date` or `skipped` with verification passed and publication `pushed` or `none`, and `merge` is byte-identical.

## Confidence Rating

Medium-high. Every clause rests on delivered code and a passed test; the residual uncertainty is operational (concurrency at a raised cap and the single-iteration policy), which the revisit triggers and the declared residuals name. The GH-541 amendment's clauses are pinned by passing tests in the change's suites with the exceptions named under Unresolved Questions: the publication path is proven only with the lane's change folder present in the invoking checkout and is reproduced to fail before the merge under the production precondition; the validator's `trigger` rule has no negative test; and the live-session merge, the act-time push head, the family read window, the no-work arm's ungated ordering and the engine budget's unmeasured cost are declared residuals, not tested bounds.

## Provenance

This record was drafted in the GH-412 delivery session after the delegated `@decision-advisor` run did not return in time, and the in-session draft was adopted by the PM as the record on the branch; the owner accepts or rejects it at the pull request.

Amended in place by GH-541: `@decision-advisor` authored the amendment as the decision act delegated at the change's PH-05-S04 step, because the engine budget calls this record's second-sync-merge revisit trigger and a governing-decision change is the decision owner's to write rather than a documentation edit. The author challenged the amendment before writing it (inversion and premortem: the live-session merge, the act-time push head and the unmeasured engine cost are that challenge's output). A `@decision-critic` challenge (a separate read-only session; the critic and the author ran on the same model, so it is a first-pass check and the human review remains the independent one) returned `REWORK` with three material and three minor findings. Every finding was checked against the source; the material one on verification was reproduced through the production composition and found to fail one layer earlier, at the merge; all six were applied. A second challenge of the applied text returned `REWORK` again with one material finding, the no-work arm's false assurance about the lane's quality-gates phase, and four minor ones; all five are applied in this text. A third challenge returned `PASS_WITH_RISKS`, with no material finding and three minor ones, applied here; it listed the risks the owner accepts or rejects with the amended record, which A-8 names. The owner accepts or rejects the amended record with the GH-541 pull request.

## References

- GH-412 specification v1.9 (`doc/changes/2026-11/2026-11-27--GH-412--parallel-lanes-lease-cap-sync/chg-GH-412-spec.md`), DEC-1..DEC-14 and Appendices A–G.
- GH-412 plan v1.7 and test plan v1.8.
- TDR-0050 (atomic dispatch admission), TDR-0078 (lease heartbeat), TDR-0079 (the lane's own push), TDR-0049 (the lane record), ODR-0006 (vocabulary).
- GH-541 contract (`doc/changes/2026-12/2026-12-16--GH-541--landing-tail-resync-lane-env-peak-policy/chg-GH-541-contract.yaml`): DEC-01 and DEC-07 (the engine budget, `trigger`, publication, the tail split and this amendment), NG-01 to NG-03, OQ-01, OQ-02, OQ-06, RSK-08, RSK-10, VFACT-19, VFACT-22, VFACT-23.
- GH-549 contract (`doc/changes/2026-12/2026-12-15--GH-549--dispatch-resume-after-consumed-sync/chg-GH-549-contract.yaml`): the in-place amendment of D2 and D6 and the first revisit-trigger disposition.
- TDR-0011 (spend v0 resume amplification): the in-place amendment of a Proposed record as an additive refinement within the same decision.
- `doc/guides/decision-records-management.md` (Immutability): the supersession rule binds Accepted records.
- Code read for the GH-541 amendment: `packages/core/src/app/dispatch-lane-sync.ts` (`runLaneSync` engine re-sync mode, `runOpenSync`), `packages/core/src/contracts/dispatch.ts` (`DispatchLaneSyncRecord.trigger`), `packages/core/src/app/dispatch-ledger.ts` (the lane-sync record validator), `packages/core/src/app/queue.ts` (admission consumption), `packages/core/src/app/dispatch-lane-push.ts` and `packages/adapters/src/git/merge.ts` (`syncMerge` preconditions), `packages/core/src/domain/dispatch-operator-behind.ts` (the `behind` posture), `packages/cli/src/commands/sync.ts` (the `--open` grammar and exit projection), `.opencode/agents/pm.md` and `.opencode/agents/ceo.md` (the tail rule and the coordinated iteration).
