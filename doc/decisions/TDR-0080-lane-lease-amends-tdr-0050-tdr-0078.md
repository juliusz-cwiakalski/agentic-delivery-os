---
id: TDR-0080
decision_type: tdr
status: Proposed
created: 2026-11-28
decision_date: null
last_updated: 2026-11-28
summary: "GH-412 DEC-1..DEC-14: the dispatch family's lease becomes a per-lane lease — the declared `worktree` scope acquired under `queue.leases:<repository>#<work-item>`, one active lease per (repository, ref) — while the repository remains the contention domain and a per-repository cap (`lane.max-concurrent-lanes`, shipped default 1) admits a second lane inside the same atomic claim as the declared budget (`lane.min-paid-balance-per-lane` against `lane.paid-balance`, applied from the first lane and fail closed on an absent balance) and the durable `dispatch.lane-sync` sync-iteration fact. The `pr_creation` tail gains one bounded base fetch through a new adapter fetch seam (`fetch --no-tags --refmap= <remote> <base>`), a local behind test, and one append-only sync merge (never a rebase, because the landed push is non-force), recorded as `dispatch.lane-sync` (`delivery.dispatch.lane-sync.v1`); the evidence sequence (post-sync commit-range gate, synced-head push, CI-only `verify gates <ref> --head <sha>` read) runs whenever the `sync` answer's additive `consumed` boolean is true and no pull request exists yet, on the merge invocation and on every re-entry, so a spent lane still fetches and answers `up-to-date`. A cap above 1 with `lane.disable-worktrees: true` fails closed at configuration validation naming `lane.max-concurrent-lanes`; the append-only sync merge is a declared member of MERGE_GIT_OPERATIONS; and a work item whose plan declares two or more member repositories is refused by name after one bounded plan read. This record amends TDR-0050 (DC-1..DC-3) and TDR-0078; neither is edited."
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
  reviewers:
    - "@reviewer"
    - "Human owner (GH-412 pull-request review)"
  performers:
    - "@coder (the contracts, the lease and admission, the fetch and merge seams, the sync command and head mode, the behind surfaces, and per-lane closeout)"
    - "@toolsmith (the `pm` agent definition's `pr_creation` tail)"
    - "@doc-syncer (the lifecycle documentation reconciliation)"
  informed:
    - "Owners of repositories raising `lane.max-concurrent-lanes`"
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
  - "A second sync merge per lane is proposed. One completed merge is the lane's lifetime bound; raising it re-decides the interim spend bound. GH-549 did not call this trigger: it adds no second merge and leaves the one-completed-merge lifetime bound in place, admitting only a recorded-lane resume past the consumed-iteration refusal."
  - "A fetch is proposed inside the merge seam, or a second remote-read act is added to the fetch seam. The merge seam's no-network contract is delivered and scanned."
  - "A cap above 1 is proposed to be accepted with worktrees disabled, or coerced to 1. The combination is a validation refusal, not a residual."
  - "A multi-repository lane or a per-member worktree is proposed. The refusal is this record's settled arm until that later change."
  - "`consumed` is proposed to be replaced by the `iteration` member as the tail's condition. The two members are distinct by construction."
---

# TDR-0080: A Lease per Lane and a Sync Before the Pull Request

## Context

The delivered lease is repository-exclusive: one claim before a lane spawns, one fold keeping at most one active lease per repository, and one `queue.lease-conflict` for any other ref in the same repository. Sibling worktrees are provisioned per lane, but nothing can run two of them. A branch that falls behind is discovered at merge time (`merge.sync-required`), after the lane has already reported `pr-open`. Closeout and the operator surfaces have no explicit rule for the concurrent case. This record settles the per-lane lease, the declared admission, the sync-before-pull-request tail, the per-lane closeout, and the operator facts, and amends the two delivered records whose identity it moves.

## Problem Framing (Clarified)

- A repository cannot deliver two non-conflicting changes concurrently because the lease, not the work, is the serialiser.
- Admission of a second lane has no declared conditions: no cap, no budget, and no readable sync-iteration fact.
- `pr-open` is reported for a head that cannot merge because it is behind; the unmergeability surfaces only to a human at merge time.
- The delivered `verify gates` needs an open pull request, so it cannot read CI on a pushed head before the pull request exists.
- A spent lane whose tail stopped downstream cannot re-enter if the budget refuses before any act.
- Nothing refuses a multi-repository work item by name.

## Constraints (Hard Requirements)

- **C-1: Cap 1 is today, byte for byte.** Every delivered refusal identity, exit, bounded detail, and projection is unchanged, the fold returns one lease per repository, and the only payload delta is the lane lease's `leaseScope` value.
- **C-2: Every admission verdict is decided inside the one claim**, from facts read under its fence; the claim is invoked exactly once per dispatch.
- **C-3: The sync is append-only.** The landed push is non-force, so a rebased history could not be pushed; the sync is one merge, never a rebase, never a force.
- **C-4: The merge seam stays network-free.** The fetch is a sibling adapter seam; the merge path's no-fetch scan is unedited and green.
- **C-5: The budget bounds completed merges, not fetches or answers.** A spent lane still fetches and tests, so a corrected lane can re-enter.
- **C-6: No new result token, derivation arm, corroboration source, comparison reason, or attempt-record field.** The answer set stays five values and gains no CI member.
- **C-7: The operator surfaces stay read-only.** At most one lane-sync family read per answer, taken only when a listed lane has a worktree path, and at most two local read-only git invocations per lane.
- **C-8: The vocabulary is ODR-0006's.** No coined identifier contains the tracker's reserved word.

## Decision Drivers

Parallel delivery without giving up per-work-item single flight; an honest `pr-open` for a branch that can merge; a bounded, declared growth with cap-1 fidelity; a failure mode that is named, not silent; and a typed stack that stays a typed stack (no shell, no raw git, no credential handling in a new place).

## Decision Rights (DACI)

Driver and author: the GH-412 delivery session, which drafted the record from the specification's DEC-1..DEC-14 and the TDR-0079 structure, adopted as `Proposed` by the PM. `@decision-advisor` was consulted; its alternate draft was not adopted. Contributors: the artifact authors and the readiness gate. Decider: the human owner at pull-request review. Consulted: the reviewer. Informed: operators raising the cap and future per-lane spend authors.

## Evidence, Assumptions & Unknowns

- Code truth (read for this record): the closed scope set `["repo-exclusive","worktree"]` with `worktree` declared-only; the repository-keyed append target and fold; the in-fence claim with `queue.single-flight`, `queue.lease-conflict`, and the evidenced stale takeover; the repository-keyed renewal; the lane record keyed per ref with additive `worktreePath`; the push seam's fixed-argv, literal non-shell, one-attempt, 60 000 ms house style; the merge seam's no-network scan and the `refresh` rebase; the delivered commit-range gate's four verdicts and its merge-subject tolerance; and the `verify gates` open-pull-request-first workflow.
- Assumption: the state root is the clone's, shared by every linked worktree, so a lease written by one lane is visible to a dispatch from another.
- Assumption: the plan artifact is readable in the invoking checkout when the multi-repository refusal runs; an absent or unreadable plan keeps today's `queue.entry.unobserved`.
- Unknown: live operator evidence on whether one sync iteration is too tight; the budget is a declared policy that later evidence may re-tune (a revisit trigger). GH-549 leaves the one-completed-merge bound unchanged and does not call this trigger: there is no operator evidence that the bound is too tight, only that a recorded lane must be able to resume after its consumed iteration.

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

## Decision

### D1: The lane lease

The dispatch family acquires the declared `worktree` scope under `queue.leases:<repository>#<work-item>`. The fold keeps one active lease per (repository, ref); a duplicate acquisition for one (repository, holder, acquiredAt) still fails closed. The repository remains the contention domain and the cap is the admission authority. The operator `queue claim` and the daemon keep `repo-exclusive`, the repository key, and their one-lane behaviour.

### D2: The cap and the admission order

Admission is decided inside the one atomic claim, in this order: per-work-item single flight naming the holder; the cap (the repository's live lane leases, with a live `repo-exclusive` lease filling every slot; at or above the cap the delivered `queue.lease-conflict`, with `cap:<n>; live:<n>` appended only above cap 1 and the deterministic newest other-ref live lease named); the declared budget; the sync iteration; the claim. Every refusal is pre-session and appends nothing. Amended by GH-549: the sync-iteration refusal applies only to a fresh dispatch, keeping `queue.sync-budget-exhausted` with detail `lane:<ref>; iteration:<n>` projected into `error.summary`; a recorded-lane resume (`--resume-prompt` plus a resolved recorded lane carrying a session identity) skips only that refusal, while the admission order, the unreadable-family fail-closed refusal, per-ref scope, and the error identity and table stay unchanged with no CLI help or grammar change.

### D3: The declared budget

`lane.max-concurrent-lanes` (positive integer, default 1), `lane.min-paid-balance-per-lane` (non-negative integer, default 0), and `lane.paid-balance` (non-negative integer, absent by default). Admission requires `balance >= floor x (live + 1)`; floor 0 always funds; a positive floor with an absent balance fails closed as `queue.budget-unmet` naming the floor, the required total, and the absence. The rule applies from the first lane. Nothing reads `spend`.

### D4: The durable sync fact

One append-only record kind `dispatch.lane-sync` (`delivery.dispatch.lane-sync.v1`, key `dispatch.lane-syncs:<ref>`), with four record outcomes (`up-to-date | synced | conflicted | failed`) and five answer outcomes (the four plus the answer-only `sync-budget-exhausted`). One record per invocation that performed an act — fetched, or failed to resolve a base — including `up-to-date`. `baseRef` is present exactly when a base resolved; `baseHead` is absent on every `failed` record. Consumption is decided by any record in the family that carries `iteration`.

### D5: The sync-before-pull-request history shape, and the fact the tail keys on

One bounded fetch through the new fetch seam, one local behind test, and one append-only merge of the fetched base into the change branch only when behind and unspent. The tail's evidence sequence (post-sync commit-range gate, synced-head push, CI-only head read) runs whenever the `sync` answer's `consumed` boolean is true and no pull request exists yet, on the merge invocation and on every re-entry. `consumed` is present on every answer and is true exactly when any record in the lane's family carries `iteration`; `iteration` is present exactly when THIS invocation completed a merge, so an `up-to-date` re-entry carries `consumed: true` with no `iteration`. The tail keys on `consumed`, never on `iteration`. Amended by GH-576: the one append-only sync merge invokes git with fixed-argv `-c rerere.enabled=false -c merge.conflictStyle=merge merge --no-ff --no-edit <baseHead>` and resolves a conflict by rule when every conflicted file is readable within 1048576 bytes, is strict UTF-8, and every git-produced conflict hunk is parsed line-wise (equal-length sides paired by index; single-line, adjacent-key multi-line and folded multi-line hunks with identical lines preserved verbatim), with every differing pair a same-key front-matter line on `last_updated` (later valid `YYYY-MM-DD` date wins) or `related_changes` (deduplicated union preserving lane list order then base-only entries in base order, written as a double-quoted inline flow list, with at most one differing pair per key and only differing pair lines replaced, preserving every other byte including BOM, line endings and trailing newline, and ending a resolvable EOF hunk that lacked a trailing newline with one newline), staging with `git add -- <paths>` and completing with `git -c commit.cleanup=strip commit --no-edit` whose message carries only git's generated merge subject with no `# Conflicts:` or `#\t<path>` commentary and naming the resolved entries and count in additive `resolved`/`resolvedTotal` fields on the synced record and answer (echoed by `--check`, with the zero-fit form `resolved: []` and `resolvedTotal >= 1`); the parser fault set — markerless/modify-delete or zero recognized differing pairs, marker-like lines outside a hunk, missing or unterminated markers, a `diff3` `|||||||` section, a surplus marker line, unequal hunk sides or an empty side, a non-key or malformed differing pair, a same-key second hunk or repeated pair, a multiline list, and an unreadable, over-1048576-byte or non-UTF-8 file — fails closed as `conflicted` with the merge aborted and head and tree untouched, and a post-resolution file-write, staging, or commit failure runs `git merge --abort` once and reports the existing `failed` arm with code `merge-failed`, never `conflicted`.

### D6: The merge-bounded budget and re-entry

One completed merge per lane for its lifetime, and that bound is unchanged by GH-549. A conflicted attempt and a precondition-refused attempt complete no merge and consume nothing. A spent lane's default form still performs the one bounded fetch and behind test; when the branch contains the base it appends one `up-to-date` record and answers `up-to-date`, and it answers `sync-budget-exhausted` (no merge, no record) only when a merge would be needed. `--check` merges nothing and stays available. Amended by GH-549: a recorded-lane resume is admitted past a consumed sync iteration so a lane whose pre-PR sync completed can finish its remaining lifecycle work; the fresh-dispatch refusal is unchanged and still carries `lane:<ref>; iteration:<n>` in `error.summary`.

### D7: The fetch seam as the first remote-read act

A new adapter seam in the push seam's house style, fixed argv `fetch --no-tags --refmap= <remote> <base>`, one attempt, a literal non-shell child, the 60 000 ms injectable bound, a bounded local remote resolution, and the push seam's remote-name and non-interactive guards. The empty `--refmap=` is required: without it git would update the shared `refs/remotes/<remote>/<base>` in the clone's common directory and parallel tails would contend on one ref lock; with it only `FETCH_HEAD` is written. The merge seam keeps its no-network contract and its scan is unedited. The append-only sync merge is a declared member of `MERGE_GIT_OPERATIONS`, so the union stays the truth of everything the seam performs. Amended by GH-576: the GH-576 front-matter conflict resolution's fixed-argv `git add -- <paths>`, `git commit --no-edit`, and failure `git merge --abort` are the conflict path of the existing declared `append-only-merge` member, with the commit run as fixed-argv `git -c commit.cleanup=strip commit --no-edit` so the merge commit message carries only git's generated merge subject with no `# Conflicts:` or `#\t<path>` commentary and every declared parser fault fails closed as `conflicted` with the merge aborted and head and tree untouched. `MERGE_GIT_OPERATIONS` is unchanged with no new member, the merge seam keeps its no-network contract, and the sync command grammar, exit projection, and record/answer outcome vocabulary are unchanged.

### D8: The worktree guard, the operator facts, and the multi-repository arm

A cap above 1 with `lane.disable-worktrees: true` fails closed at configuration validation with `config.value.invalid` naming `lane.max-concurrent-lanes`, in the delivered failure shape. `behind` (three operator surfaces plus the `sync` answer) and `consumed` (the `sync` answer) are additive booleans: `behind` present when computable and absent byte-identically otherwise; `consumed` always present. A work item whose plan declares two or more distinct member repository keys is refused `dispatch.multi-repository-unsupported` after one bounded local plan read that precedes the queue-entry lookup, before any claim, spawn, resume, worktree, or record.

### D9: The amendment, stated exactly

TDR-0050's DC-1 (the lease scope), DC-2 (the same-ref and other-ref verdicts), and DC-3 (the never-renew rule) are amended as they now apply to a per-lane lease; TDR-0078's per-repository renewal is amended to per lane. Neither record is edited. TDR-0080 stands alone with its index row.

## Trade-offs & Consequences

### Positive Outcomes

- A repository can deliver non-conflicting changes concurrently when its owner raises the cap, and cap 1 remains today.
- A behind lane is stopped before the pull request, and its refusal is named.
- A corrected lane can re-enter the tail instead of deadlocking on a spent budget.
- Admission, the sync, the closeout, and the operator facts each have one declared rule and one bounded read.

### Negative Outcomes

- Raising the cap is an operator act with real concurrency risk; the worktree guard removes the worst configuration but not every hazard.
- A re-entry spends one more bounded fetch per attempt (declared residual).
- The budget is declarative, not measured, until a per-lane spend read exists.
- The `behind` indicator under-reports while the local base is stale; the merge gate remains the authority.

### Unresolved Questions

None blocking. The single-iteration budget is a declared policy a later change may re-tune on operator evidence; GH-549 keeps the one-completed-merge lifetime bound and records that the revisit trigger is not called for lack of operator evidence.

## Implementation Plan

The change specification (v1.9), plan (v1.7) and test plan (v1.8) carry DEC-1..DEC-14 and the nine delivery phases; the work lands in this change's branch, with cap 1 proven byte-identical and every growth pinned by a test. Documentation reconciliation and the owner's post-landing measurements follow the lifecycle.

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

## Confidence Rating

Medium-high. Every clause rests on delivered code and a passed test; the residual uncertainty is operational (concurrency at a raised cap and the single-iteration policy), which the revisit triggers and the declared residuals name.

## Provenance

This record was drafted in the GH-412 delivery session after the delegated `@decision-advisor` run did not return in time, and the in-session draft was adopted by the PM as the record on the branch; the owner accepts or rejects it at the pull request.

## References

- GH-412 specification v1.9 (`doc/changes/2026-11/2026-11-27--GH-412--parallel-lanes-lease-cap-sync/chg-GH-412-spec.md`), DEC-1..DEC-14 and Appendices A–G.
- GH-412 plan v1.7 and test plan v1.8.
- TDR-0050 (atomic dispatch admission), TDR-0078 (lease heartbeat), TDR-0079 (the lane's own push), TDR-0049 (the lane record), ODR-0006 (vocabulary).
