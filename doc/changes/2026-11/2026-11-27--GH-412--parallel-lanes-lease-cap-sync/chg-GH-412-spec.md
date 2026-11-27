---
change:
  ref: GH-412
  type: feat
  status: Proposed
  slug: parallel-lanes-lease-cap-sync
  title: "M4-S41: Parallel lanes — a lease per lane, a cap per repository, admission, sync before the pull request (M4)"
  owners: ["Juliusz Ćwiąkalski"]
  service: "the dispatch engine's lane lease and admission (a per-lane lease, the per-repository lane cap, the declared budget, the durable sync-iteration fact), the `pr_creation` tail's sync-before-pull-request sequence, per-lane closeout removal, and the three lane operator surfaces (`lanes`, `board`, `dispatch status`)"
  milestone: "M4: Jaiship-native delivery"
  labels:
    - change
    - m4
    - dispatch
    - queue
    - lease
    - concurrency
    - closeout
    - cli
    - config
  version_impact: minor
  audience: internal
  security_impact: low
  risk_level: high
  dependencies:
    internal:
      - "delivered queue lease ledger and contract: the closed scope set `repo-exclusive | worktree` with `worktree` declared-only, the append-only `queue.lease` record, and the fold that keeps at most one active lease per repository keyed `queue.leases:<repository>` (this change implements the declared `worktree` scope and keys the ledger per lane)"
      - "delivered atomic dispatch admission (TDR-0050): the verdict decided inside the claim from the live lease observed under the fence, the same-ref `queue.single-flight` refusal naming the holder, the other-ref `queue.lease-conflict`, the evidenced stale takeover, and the bounded fence wait"
      - "delivered lease heartbeat (TDR-0078): the holding invocation renews its repository lease at `min(lane.liveness-interval, queue.lease-ttl / 2)` without acquiring, taking over, or displacing"
      - "delivered dispatch-owned durable lane record (TDR-0049): one `dispatch.lane` record per state change keyed per ref, latest-wins, with additive optional `worktreePath` and `providerProfile`, engine-written at acquisition and at terminal classification"
      - "delivered worktree lane foundation (GH-404): `addWorktree`/`removeWorktree`, the deterministic path `<worktree-root>/<checkout-basename>-<ref>`, detached provisioning at the base tip, resume verification, and the bounded runner-log sweep before removal"
      - "delivered lane's own push (GH-416 / TDR-0079): the prompt-required `push <ref>`, the append-only `dispatch.lane-push` record, and the reserved `lane-push:<verdict>` evidence fold"
      - "delivered merge seam: one fixed-argv, no-shell, bounds-checked operation family including `refresh` (one attempt, conflicted-paths refusal with an abort) and `isContained`/`readBranchHead` local reads; its no-network contract and its scan stay green, and the merge transaction's `merge.sync-required` refusal is the merge-time backstop"
      - "delivered push seam's house style: fixed argv, a literal non-shell child, one attempt, a bounded local destination read, an injectable 60 000 ms timeout, and closed typed refusals — the shape the new fetch seam follows"
      - "delivered commit-range gate: `scripts/lint-commit-range.sh --base <base>` with its `PASS | FAIL | SKIP | ERROR` verdict; the conventional configuration ignores merge subjects"
      - "delivered `verify gates` workflow/check-run read and the `ci` corroboration source, which gains one declared CI-only head mode (`--head <sha>`) that needs no open pull request and returns the delivered `verify gates` verdict (`pass | fail | unknown`) together with the delivered CI outcome and reason tokens (`ci-green`, `ci-failed`, `ci-pending`, and the delivered unresolved causes)"
      - "delivered per-member scheduling model (GH-310): one queue entry and one lane per declared plan member keyed `<canonicalChangeRef>@<repoKey>`, and the rule that there is never a cross-repository lane"
      - "delivered plan reader and `parsePlanMembers` used by `queue add` for one bounded local plan-member read"
      - "delivered operator surfaces: `dispatch status` (lane read plus bounded park and lane-push reads, no network, no process start) and the ref-keyed `worktreePath` join on `lanes` and `board`"
      - "TDR-0050, TDR-0078 (lease scope and admission) and TDR-0049 (lane record), which this change amends; TDR-0076 and TDR-0079 (the non-force push the sync tail must respect)"
    external:
      - "the checkout's configured git remote and its ambient credential chain, for one bounded base fetch per `pr_creation` tail and the synced-head push; no credential resolution, storage, or transport is introduced"
      - "the delivery provider's required checks on the pushed head, read through the delivered check-run read"
links:
  issue: https://github.com/juliusz-cwiakalski/agentic-delivery-os/issues/412
  related_changes: ["GH-404", "GH-405", "GH-406", "GH-408", "GH-413", "GH-416", "GH-310", "GH-378"]
  related_decisions: ["TDR-0050", "TDR-0078", "TDR-0049", "TDR-0076", "TDR-0079", "ODR-0006"]
  contracts:
    - "packages/core/src/contracts/queue.ts"
    - "packages/core/src/contracts/dispatch.ts"
    - "packages/core/src/contracts/dispatch-operator.ts"
    - "packages/core/src/contracts/error-table.ts"
    - "packages/core/src/domain/queue-lease.ts"
    - "packages/core/src/domain/queue-readiness.ts"
    - "packages/core/src/domain/queue-precedence.ts"
    - "packages/core/src/domain/queue-lanes.ts"
    - "packages/core/src/domain/lane-worktree-plan.ts"
    - "packages/core/src/domain/closeout.ts"
    - "packages/core/src/app/queue.ts"
    - "packages/core/src/app/dispatch.ts"
    - "packages/core/src/app/dispatch-lane-view.ts"
    - "packages/core/src/app/dispatch-lane-push.ts"
    - "packages/cli/src/production.ts"
    - "packages/cli/src/commands/lanes.ts"
    - "packages/cli/src/commands/board.ts"
    - "packages/cli/src/commands/dispatch.ts"
    - "packages/cli/src/commands/verify-gates.ts"
    - "packages/core/src/contracts/verify-gates.ts"
    - "packages/adapters/src/git/merge.ts"
    - "packages/adapters/src/git/fetch.ts"
    - ".opencode/agent/pm.md"
---

# CHANGE SPECIFICATION

> **PURPOSE**: Let a repository deliver more than one lane at a time — a lease held per lane rather than per repository, a per-repository cap whose shipped default is 1 (today's behaviour), admission that refuses a second lane unless the cap, the declared budget, and the live lanes' sync record all allow it, a lane that syncs with the base before it reports a pull request, a closeout that removes only its own lane's worktree, and three operator surfaces that say where each lane works and whether it is behind — so parallel delivery of non-conflicting changes becomes possible without giving up per-work-item single flight or the delivered safety of the one lane that already runs.

## 1. SUMMARY

The dispatch engine delivers one lane per repository at a time because the lease is repository-exclusive: one claim before the lane spawns, one fold that keeps at most one active lease per repository, and one `queue.lease-conflict` for any other ref in the same repository. Sibling worktrees are provisioned per lane (GH-404), but nothing can run two of them. That is correct for a single lane and wrong for a product whose non-conflicting changes could deliver in parallel.

This change makes the lease a **lane** lease while keeping the repository as the contention domain. The dispatch family claims a lease whose recorded scope is the declared-but-unimplemented `worktree` scope, keyed by repository and work item; the ledger folds one active lease per `(repository, work item)`; and admission of a lane beyond the first is decided inside the same atomic claim from three declared conditions — the per-repository lane cap (`lane.max-concurrent-lanes`, shipped default **1**, which reproduces today's behaviour exactly), the declared budget (a minimum paid balance per live lane against a declared paid balance; nothing derives from `spend`'s zero cost), and the durable record that no live lane has already used its one **sync iteration**. A second dispatch for a work item that already has a live lane, from any worktree of the clone, is still refused by the delivered `queue.single-flight` naming the live holder, because per-work-item single flight is a property of the work item, not of the worktree.

Parallel lanes make two existing gaps load-bearing. A lane that falls behind the base cannot merge, because branch protection requires an up-to-date branch, and today that is discovered at merge time. The `pr_creation` tail therefore gains a **sync before the pull request**: one bounded fetch of the base, a local behind test, and — only when behind — one append-only merge of the base into the lane branch (never a rebase, because the landed push contract is non-force), recorded as one durable `dispatch.lane-sync` record. When a sync ran, the delivered commit-range gate re-runs, the synced head is pushed, and the pushed head's CI is read through a CI-only head mode of `verify gates` within one bounded wait before a pull request is created on it; a conflict, a gate failure, a refused push, or a red CI stops the tail with a named refusal and no pull request, so the delivered `pr-open` arm cannot fire for a branch that is behind. The one-iteration budget bounds merges, not fetches or answers, so a lane whose tail stopped downstream can re-enter: a spent lane still fetches and tests, answers `up-to-date` when its branch already contains the base, and refuses a further merge only when one would be needed. Closeout gains the per-lane rule: each lane's worktree is removed only after **that lane's** merge is confirmed, after **that lane's** logs are swept, and never another lane's, and a landed lane's queue entry is removed per lane even while a sibling lane's lease is live. Finally, `lanes`, `board` and `dispatch status` say, per lane, whether its branch is behind the base, computed locally from the lane's own worktree and the base head its last fetch recorded, with no network call from a query.

The growth is declared and bounded: the `worktree` scope becomes implemented for the dispatch lane claim, the lease ledger is keyed per lane, three closed-set refusal identities are added, one durable record kind (`dispatch.lane-sync`) and two evidence references (`sync:<outcome>`, `sync-cause:<cause>`) are added, four `lane.*` configuration keys are added, one new adapter fetch seam is added (the typed stack's first remote-read act, beside the merge seam rather than inside it), one declared CI-only head mode is added to `verify gates`, and two additive optional facts (`behind` on three operator payloads and on the `sync` answer) join existing shapes. Cap 1 reproduces every delivered refusal and every delivered payload shape, with one declared value delta (the lane lease's `leaseScope` reads `worktree`); a decision record (TDR-0080) amends TDR-0050's lease scope and TDR-0078's per-repository renewal. The owner's multi-repository amendment is settled here: a multi-repository work item has **no worktree until a later change**, and `dispatch` refuses it by name, because the code cannot dispatch a member of another repository at all (Appendix E).

## 2. CONTEXT

### 2.1 Current State Snapshot

- **The lease is repository-exclusive and the fold keeps one per repository.** The closed lease-scope set is `["repo-exclusive", "worktree"]` and only `repo-exclusive` is implemented; the record carries `repository`, `holder`, `ref`, `runner`, `weightClass`, `scope`, `acquiredAt`, `heartbeatAt`, `ttlMs`, and an evidenced `takeover`; the ledger appends under `queue.leases:<repository>`; and the fold's latest record per repository governs, so at most one active lease exists per repository (code truth: `packages/core/src/contracts/queue.ts`, `QUEUE_LEASE_SCOPES` and `QUEUE_IMPLEMENTED_LEASE_SCOPES`; `packages/core/src/domain/queue-lease.ts`, `foldActiveLeases`).
- **Admission is decided atomically inside the claim.** The dispatch claim observes the live lease under the fence: a live same-ref lease under any holder refuses `queue.single-flight` at exit 1 naming the holder, a live other-ref lease in the same repository refuses `queue.lease-conflict`, a stale lease is taken over with incident evidence, and no live lease claims. The dispatch holder is the fixed token `dispatch` and never renews; fence contention is waited out in bounded steps and re-decided (TDR-0050; code truth: `packages/core/src/app/queue.ts`, `claimQueueLease` and `claimDispatchLease`).
- **Per-work-item single flight is already one identity, decided inside the claim.** The dispatch composition invokes the claim exactly once; the claim observes the live lease under the fence and its in-fence verdicts are the production path for same-ref single flight, the cap, the budget, the sync iteration, and the other-ref lease conflict. The pre-claim predicate (`dispatchAdmissionRefusal`, `singleFlightRefusalFromLeases`) is not invoked by any production module and is not described as a dispatch path. The state root is derived from the clone's common git directory, which every linked worktree shares, so the in-fence verdict already sees a lane started from a sibling worktree (`claimDispatchLease`; `resolveProductionRepository` over `commonDir`).
- **Renewal is per repository.** The holding invocation renews the live lease at `min(lane.liveness-interval, queue.lease-ttl / 2)`; the renewal finds the active lease by repository, then checks the holder, ref, and the heartbeat this invocation last wrote, so a later writer owns the lease and nothing is appended (TDR-0078; `renewDispatchLease`).
- **A lane runs in its own worktree, keyed per ref.** The worktree path is `<worktree-root>/<checkout-basename>-<ref>`, provisioned detached at the base tip after the lease claim; the lane record carries an additive optional `worktreePath`; resume reuses it; closeout removes it after the merge is confirmed, sweeping the lane's runner logs first (GH-404; `laneWorktreePath`, `provisionLaneWorktree`, `planCloseoutWorktreeRemoval`).
- **The dispatch grammar admits one work-item reference, not a member ref.** The run form requires `^[A-Z]+-\d+$`; the deterministic spawn title requires the same shape; the fresh prompt is parameterized by that ref and the resolved base branch; and the whole composition binds exactly one repository, resolved from the invoking clone and the ref's queue entry (code truth: `packages/cli/src/commands/dispatch.ts` the run-form grammar; `spawnTitleFor`; `dispatchComposition(…, repository, …)`; `resolveProductionRepository(schedulerKeyForRef(ref), …)`).
- **A cross-repository change is modelled per member, not per lane.** When a plan declares `members[]`, the queue creates one entry and one lane per member keyed `<canonicalChangeRef>@<repoKey>`; release and landing removal address one member at a time; no entry is keyed by the bare change ref; and there is never a cross-repository lane (GH-310; `feature-scheduling-engine.md`; `parsePlanMembers`).
- **The plan-member read is available but not wired into the dispatch path today.** `queue add` performs one bounded local plan read and parses `members[]`; this change performs that one bounded local plan read at dispatch **before** the queue-entry lookup, so the multi-repository refusal can name a condition whose bare-ref entry does not exist, and an absent or unreadable plan keeps today's `queue.entry.unobserved` (code truth: `packages/cli/src/production.ts`, the `readPlanMembers` composition fact).
- **A behind branch is discovered at merge time.** The merge transaction refuses `merge.sync-required` when the pull request is behind or conflicting; there is no lane-side sync and no behind indicator. The `pr_creation` tail is: pr-manager creates/updates the PR (with its own pre-PR push), the PM records the URL as a pm-notes `notes:` entry, `phase complete <ref> pr_creation` lands the completion commit, `push <ref>` puts the head on the remote and appends one `dispatch.lane-push` record, and the final message names the URL and the push outcome (GH-416). The delivery CI read today is part of `verify gates`' full workflow, which resolves an open pull request first and evaluates lifecycle and pull-request gates; it has no mode that reads a pushed head's CI alone.
- **The push is non-force and append-only.** One bounded fast-forward push of `HEAD` to `refs/heads/<branch>` on the resolved push remote, one attempt, a literal non-shell child, and no force-capable variant. A rebased history could not be pushed by it (TDR-0079; code truth: `packages/adapters/src/git/push.ts`).
- **The git adapter seams are separated by contract.** The merge seam declares fixed argv, no shell, **no network, no remotes**, and its scan asserts that no fetch exists on the merge path; the push seam is the typed stack's remote-write surface, with fixed argv, a literal non-shell child, one attempt, and bounded remote resolution. No `git fetch` exists anywhere in the typed stack today, so a fetch is a new remote-read seam, not a widening of the merge seam (code truth: `packages/adapters/src/git/merge.ts`; `packages/adapters/src/git/push.ts`; `tests/checks/merge-branch-read-scan.test.ts`).
- **The merge seam's `refresh` is a rebase.** One bounded `checkout` + `rebase`, then on conflict the conflicted paths are read and the rebase is aborted; the seam declares fixed argv, no shell, no network, and no force-capable variant (code truth: `packages/adapters/src/git/merge.ts`, `refresh`).
- **The operator surfaces are record-derived.** `dispatch status` takes at most one bounded lane read, one bounded park read, and one bounded lane-push read; it makes no network call, starts no process, takes no fence, appends nothing, and deletes nothing. `lanes` folds the schedule, economics and parks; `board` projects per-repository facts and joins worktree paths through a ref-keyed map. The behind fact adds exactly one bounded lane-sync family read when a comparison base is needed, and at most two bounded local read-only git invocations per lane. The lane payload already carries an additive optional `worktreePath` (`dispatch-lane-view.ts`, `foldLanes`, `createBoardCommandDefinition`).
- **The vocabulary is fixed.** A product is one or more repositories planned and delivered as one; a member is a repository; Jaiship is the tool, never "the product"; "project" appears only as a tracker's own word or inside an existing identifier (ODR-0006, restated by the owner on 2026-11-27).

### 2.2 Pain Points / Gaps

- Only one lane per repository can exist, so a product with non-conflicting changes serialises them behind a lease they do not contend for.
- There is no cap, no second-lane admission, and no record of why a second lane was or was not admitted.
- A lane that falls behind the base pushes a head that cannot merge, reports `pr-open`, and the divergence surfaces only when a human runs `merge` and receives `merge.sync-required`. The lane's own evidence says "open and at this head" while the branch is unmergeable.
- The tail has no way to establish that a pushed head can merge: no behind test, no post-sync gate, no CI read on the pushed head. The delivered CI read is part of a full `verify gates` run that needs an open pull request, so it cannot answer before the pull request exists.
- A lane that has spent its one sync iteration cannot presently re-enter the tail after a downstream stop (a gate FAIL or unresolved ERROR, a refused synced-head push, a red, pending or unknown CI), although its branch may already contain the base; the budget must bound merges, not fetches or answers.
- Closeout's worktree removal was designed around one worktree per work item, and its queue-removal lease checks are repository-wide; with concurrent lanes both need an explicit per-lane rule that is safe when several exist.
- An operator cannot answer "where is this lane working, and is it behind the base?" from any surface; `dispatch status` answers state, staleness, probe, park, push and worktree path, but not staleness against the base.
- The multi-repository scope question is unresolved: a work item that spans two repositories has no worktree story, and nothing refuses it by name — a bare-ref dispatch of such a work item fails obscurely (`queue.entry.unobserved`) or, worse, could be started in the main checkout on a single member.

## 3. PROBLEM STATEMENT

Because the dispatch lease is repository-exclusive and the fold keeps one active lease per repository, and because nothing tests a lane's branch against the base before a pull request is reported, a repository can deliver only one lane at a time even when its changes do not conflict — and a lane that has fallen behind is reported as `pr-open` for a branch that cannot merge, discovered only at merge time, while closeout and the operator surfaces have no per-lane rule for the concurrent case.

## 4. GOALS

- **G-1**: A lease per lane keyed by repository and work item, with a per-repository lane cap whose shipped default is **1** (today's behaviour), and per-work-item single flight that holds across the worktrees of one clone.
- **G-2**: A second lane is admitted only when the cap allows it, the declared budget funds it, and no live lane has already used its one sync iteration — decided inside the atomic claim and refused by a declared identity.
- **G-3**: The budget is declared configuration until per-lane spend exists: the maximum number of concurrent lanes and a minimum paid balance per live lane; nothing derives from `spend`'s zero cost.
- **G-4**: Sync before the pull request: a lane whose branch is behind is synced, the post-sync commit-range gate passes, and CI is green on the pushed head, read through a CI-only head mode of `verify gates` that needs no open pull request, before a pull request is created on it; `result=pr-open` is never reported for a branch that cannot merge because it is behind, and a lane whose tail stopped downstream can re-enter.
- **G-5**: Closeout removes each lane's worktree only after that lane's own merge is confirmed, sweeping that lane's logs first, and removes only that lane's queue entry; it is safe when several lanes exist.
- **G-6**: `lanes`, `board` and `dispatch status` show, per lane, its worktree path and whether its branch is behind the base, without a network call from a query.
- **G-7**: The owner's multi-repository amendment is settled and named: a multi-repository work item has no worktree until a later change, and `dispatch` refuses it by name, with the main checkout left on the base branch.
- **G-8**: No silent growth: every new record kind, evidence reference, refusal identity, configuration key, adapter seam, command mode, additive payload member, and widened read is declared and bounded, and cap 1 reproduces today's refusals and payload shapes, with the one declared `leaseScope` value delta.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|--------|--------|
| Governing fixtures (the ticket's six acceptance criteria) | 6 of 6 pass |
| Second dispatch refused at cap 1 | 1 of 1, exactly the delivered identity and exit |
| Lanes of different work items running concurrently at cap 2 | 2, in two worktrees |
| Second dispatch of a live work item refused, from a sibling worktree | 1 of 1, naming the live holder |
| Lanes reported `pr-open` with a branch behind the base | 0 (fixture-proven; the sync precedes the pull request) |
| Worktrees removed by a closeout of one lane among several | exactly the closed-out lane's, 0 others |
| Surfaces reporting `behind` | 3 of 3 (`dispatch status`, `lanes`, `board`) |
| Delivered refusals and payloads changed at cap 1 | 0 refusals; the delivered `queue.lease-conflict` detail and projection byte-identical (capacity text only when cap > 1); the only payload delta is the lane lease's `leaseScope` value (declared) |
| Added network calls in the three operator queries | 0 / 0 / 0 |
| Added bounded local read-only git invocations per query per lane | ≤ 2 |
| New refusal identities / new record kinds / new evidence references | 3 / 1 / 2, each justified in §15 |
| Tail re-entry after each downstream stop (gate `FAIL`, unresolved `ERROR`, refused push, red, pending, unknown CI) | 6 of 6 return to the pull-request step once the work is corrected; a spent lane fetches and answers `up-to-date` when the base is contained |
| New adapter seams / new declared command modes | 1 (the fetch seam) / 1 (`verify gates --head <sha>`), each declared in §13 and §16 |
| Prompt-required commands | 29 → 30 (`sync`), with every pinned prompt-required count and tail moved in this change |
| Measured spend increase for a real pair (owner's number, measured after landing, not a gate) | observed and recorded, not assumed: up to 5–10 % for a significant wall-clock reduction |
| Measured delivery time for a real pair (owner's number, measured after landing, not a gate) | observed and recorded: two to three times faster |

### 4.2 Non-Goals

- **NG-1**: No scope-classified locks and no per-work-item lock for shared paths (GH-405).
- **NG-2**: No per-lane spend accounting and no cost derivation from `spend` (delivered as cost 0 today; GH-378 territory).
- **NG-3**: No change to the provider peak/quota behaviour, the profile-window watch, the park model, or `dispatch stop`.
- **NG-4**: No pre-session park and no change to the stop/start semantics (GH-413).
- **NG-5**: No change to the non-force push contract, no force push, no history rewrite (TDR-0079).
- **NG-6**: No multi-repository lane, no per-member worktree, and no change to the per-member queue model (GH-310); the amendment is settled by refusal, not by delivery.
- **NG-7**: No change to the daemon lane's claim scope: the operator `queue claim` and the daemon keep the `repo-exclusive` lease and their delivered one-lane-per-repository behaviour.
- **NG-8**: No new result token, dispatch derivation arm, corroboration source, comparison reason, or attempt-record field.
- **NG-9**: No renames: identifiers keep their names until GH-408; this change coins no identifier containing "project" (ODR-0006).
- **NG-10**: No planning-horizon change (GH-407) and no merge-authority change.
- **NG-11**: No change to `@pr-manager`'s own pre-PR push, the engine's ensure-push backstop, or the bash wrappers.
- **NG-12**: No fetch inside the merge seam and no widening of its declared no-network contract; the fetch is a separate adapter seam, and the existing merge scan stays green unchanged.
- **NG-13**: No change to `verify gates`' full workflow or to the lifecycle and pull-request gates it evaluates; the CI-only head mode skips them and adds no verdict, reason, or failure class.

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | A lane lease: the dispatch family claims a `worktree`-scope lease keyed by repository and work item, and the ledger folds one active lease per `(repository, work item)` | Requirement 1: a lease per lane replaces the repository-exclusive lease as the dispatch family's admission fact |
| F-2 | The per-repository lane cap with admission in the atomic claim, preserving the cap-1 regression exactly | Requirements 1 and 2: the cap is the only thing that makes a second lane possible, and default 1 must be today |
| F-3 | The declared budget: a maximum concurrent-lane count, a minimum paid balance per live lane, and a declared paid balance, with a named refusal | Requirement 3: the budget must govern admission without deriving anything from `spend` |
| F-4 | The durable sync-iteration fact and its admission consequence: one merge iteration per lane, with fetches and answers unconstrained so a spent lane can still re-enter | Requirement 2: "no live lane has needed more than one sync iteration" must be a readable, bounded fact |
| F-5 | Sync before the pull request: one bounded fetch, the behind test, one append-only sync, the post-sync commit-range gate, the synced-head push, and the CI-green read through the CI-only head mode — with a pull request created only on a head that passed, and a re-entry rule after any downstream stop | Requirement 4: a lane's `pr-open` must refer to a branch that can merge |
| F-6 | The per-lane behind indicator on `dispatch status`, `lanes` and `board` | Requirement 6: an operator can see a lane falling behind without a comparison by hand |
| F-7 | Per-lane closeout removal | Requirement 5: each worktree is removed only after its own lane's merge is confirmed |
| F-8 | The multi-repository refusal, by name | The owner's amendment, settled as the second arm |
| F-9 | Preserved delivered guarantees: per-work-item single flight across worktrees, the in-fence verdict path, evidenced stale takeover, release/park semantics, `leaseHolder`, per-lane queue removal, readiness and precedence, the bounded read posture, and cap-1 payload stability | Regression contract for every requirement |

### 5.1 Capability Details

**F-1 — A lease per lane.** The dispatch family's lane lease is keyed by `(repository, work item)`:

- **Scope.** The dispatch claim acquires the declared `worktree` scope. The closed scope set is unchanged; the implemented set grows from `["repo-exclusive"]` to `["repo-exclusive", "worktree"]`, and only the dispatch family's lane claim may acquire `worktree`. The record's `scope` member is the truthful value for the lease it names, so a lane lease reads `worktree` and a `queue claim`/daemon lease still reads `repo-exclusive`.
- **Identity and key.** The lease id keeps the delivered `repository#holder@acquiredAt` shape; the append target becomes one per lane, `queue.leases:<repository>#<work item>`, so two lanes never share one append target. The record carries the `(repository, ref)` lane identity it already has.
- **The fold.** The lease fold keeps at most one active lease per `(repository, ref)` instead of per repository. The latest operation per lane governs; a duplicate acquisition for one `(repository, holder, acquiredAt)` is still a corrupted history that fails closed.
- **The read.** The claim's in-fence read stays the delivered one: one verified snapshot over the store (`store.readRecords()`), classified in memory by the delivered `queue.leases:` prefix, the `queue.lease` kind, and the schema. The per-lane append target still begins with `queue.leases:`, so that prefix classification is unchanged; admission then filters the classified lease records to the addressed repository by each record's own `repository` member and folds them per `(repository, ref)`. No new read primitive, no per-key loop, no second store read, and no network call is added to the claim.
- **Cap 1 is today.** With a single live lane the fold returns the same one lease per repository, the same `leaseId`, the same `leaseScope` semantics on the `queue claim` path, and the same readiness and precedence outcomes.
- **The contention domain stays the repository.** The cap, not the fold, decides how many lanes may hold the repository at once; the repository remains the key that admission counts against.

**F-2 — The cap and admission.** The per-repository lane cap is `lane.max-concurrent-lanes` (positive integer, default `1`). Admission of a lane beyond the first is decided inside the delivered atomic claim, in this order, and every refusal is pre-session (no spawn, no resume, no attempt, no lane record, no event, no worktree):

1. **Per-work-item single flight.** A live lease recording the requested work item under any holder refuses `queue.single-flight` at exit 1 naming the live holder — unchanged, across worktrees, and unchanged at every cap.
2. **The cap.** The claim counts the repository's live lane leases. A live `repo-exclusive` lease in the repository fills every slot (the operator and daemon paths are unchanged and still mean one lane). When the live lane count is at or above the cap and the requesting work item is not itself one of them, the claim refuses the delivered `queue.lease-conflict` at exit 1. **At cap 1 the refusal is byte-identical to today's**: the delivered bounded detail shape `holder:<holder>; lease:<leaseId>; heartbeatAgeMs:<n>; earliestTakeoverAt:<iso>` and the delivered `conflict` projection (`holder`, `leaseId`, `acquiredAt`, `heartbeatAgeMs`, `earliestTakeoverAt`), with no capacity text. **Only when the configured cap admits more than one lane** (cap > 1) does the bounded detail append `cap:<cap>; live:<count>` after the delivered fields; the identity, exit, category, summary, and remediation never change. The named holder and lease are deterministic: the **newest other-ref live lease**, ordered by `acquiredAt` and then by `leaseId`. `live` counts admitted lanes, and a live `repo-exclusive` lease fills every slot, so `live` reads the full cap in that case. With cap 1 this is exactly today's refusal for a second work item.
3. **The budget.** When the cap allows the lane, the declared budget must fund it (F-3); otherwise `queue.budget-unmet` at exit 1.
4. **The sync record.** When the cap and the budget allow the lane, no live lane in the repository may have consumed its sync iteration (F-4); otherwise `queue.sync-budget-exhausted` at exit 1.
5. **Claim.** Otherwise the claim acquires the lane's lease inside the fence and the dispatch proceeds.

The claim is invoked exactly once per dispatch; every verdict above is decided inside its fence from facts read there. **Worktree guard:** a configuration with `lane.max-concurrent-lanes` greater than `1` and `lane.disable-worktrees: true` fails closed at configuration validation with the delivered `config.value.invalid` identity naming `lane.max-concurrent-lanes`, because two lanes would otherwise run in one checkout; cap 1 with worktrees disabled keeps today's behaviour.

An evidenced stale takeover, the bounded fence wait, the owner-hold precondition, the weight-class hold, and the scheduler's `repo-free`/precedence rules are preserved; F-9 states how.

**F-3 — The declared budget.** Two declared policy values and one declared balance:

- `lane.max-concurrent-lanes` — the maximum number of concurrent lanes the rail admits per repository, and the budget's lane-count ceiling (positive integer, default `1`).
- `lane.min-paid-balance-per-lane` — the minimum paid balance each live lane requires (non-negative integer in minor currency units, default `0`).
- `lane.paid-balance` — the operator's declared paid balance (non-negative integer in minor currency units, absent by default).

The budget admits an additional lane exactly when `lane.min-paid-balance-per-lane` is `0`, or when `lane.paid-balance` is present and at least `lane.min-paid-balance-per-lane × (live lane count + 1)`. **The rule applies from the first lane:** with no live lane the required total is `lane.min-paid-balance-per-lane × 1`, so an empty repository with a positive floor and an absent or insufficient balance refuses the first lane with `queue.budget-unmet` as well. When the floor is positive and the declared balance is absent, the budget cannot fund the lane and the refusal is `queue.budget-unmet`: fail closed, because an unproven balance is not funding. Nothing is read from `spend`; its zero cost is never an input, and the spec states this so no later change derives funding from a zero. The refusal names the floor, the required total, and the declared balance (or its absence), and its remediation is to declare a balance at least the required total or lower the floor.

**F-4 — The durable sync-iteration fact.** A lane consumes at most one sync **merge** iteration (F-5). The fact is durable, bounded, and session-written:

- **The record.** One new append-only record kind, `dispatch.lane-sync` (`delivery.dispatch.lane-sync.v1`), keyed per work item (`dispatch.lane-syncs:<ref>`), latest-wins. One record per default-form invocation that fetched and reached a recordable outcome, appended under the store fence after the act, carrying the branch, the base ref, the fetched base head, the head before and (on a merge) after, the record outcome, the consumed iteration ordinal when one was consumed, the attempt and session identities when the lane record was readable, and the recorded instant. **The record outcome set is exactly `up-to-date | synced | conflicted | failed`.** An `up-to-date` invocation writes one record even when the lane's iteration is already spent, because it fetched; the spent-lane refusal that fetched and found the branch behind merges nothing and writes no record.
- **The budget.** Exactly one merge iteration per lane. A sync invocation on a lane whose iteration is already spent is still allowed to **fetch and test**, because the budget bounds merges, not fetches or answers: when the branch already contains the base it appends one `up-to-date` record and answers `up-to-date`; it answers the answer-only `sync-budget-exhausted` (data-bearing, exit 1, no record) only when a merge would be needed (the branch is behind). `--check` remains available on a spent lane because it merges nothing. An `up-to-date` outcome consumes no iteration.
- **Two vocabularies, named once.** The **record** outcome set (`up-to-date | synced | conflicted | failed`) is written; the **answer** outcome set (`up-to-date | synced | conflicted | failed | sync-budget-exhausted`) is answered. `sync-budget-exhausted` is answer-only: it is a post-fetch, pre-merge refusal, so no `dispatch.lane-sync` record exists for it and nothing is folded from it (DM-4, DM-5, §8.1).
- **The admission read.** Admission reads, for each live lane of the repository, **any record in the lane's `dispatch.lane-sync` family that records a consumed iteration**. The read is one prefix-scoped verified snapshot read over `dispatch.lane-syncs:`, filtered in memory to the repository's live lanes — the same delivered whole-store read shape as the lease read, with no new primitive, no per-key loop, and no second store read. A live lane whose family records a consumed iteration refuses a further lane. The reason is stated because it is not the same question as "what is this lane's current sync state": NFR-5 bounds the iteration across the lane's **whole life**, so a later `up-to-date` record must not hide an earlier consumed iteration; a newest-only read would admit a second merge after one `up-to-date`. A lane with no record has consumed none, and a lane whose only refusal was answer-only `sync-budget-exhausted` has consumed none because no record exists for it. **An unreadable family fails closed**: admission refuses with the delivered `state.*` identity and admits nothing, rather than treating an unreadable history as "no consumption" (DEC-4, NFR-9).

**F-5 — Sync before the pull request.** The `pr_creation` tail gains the sequence below, with the sync strictly before the pull request is created or updated (Appendix C). It runs in the lane's worktree and reuses delivered seams:

- **The iteration budget.** Before the fetch, one bounded read of the lane's own `dispatch.lane-sync` history. The budget bounds merges, not fetches or answers: when the iteration is already spent, the default form still performs the one bounded fetch and the behind test; if the branch already contains the fetched base head it appends one `up-to-date` record and answers `up-to-date`, and it answers `sync-budget-exhausted` (no merge, no record) only when a merge would be needed. `--check` is not subject to it because it merges nothing, which is why the post-final re-check still works on a spent lane (F-4, NFR-5).
- **One bounded fetch.** The tail resolves the fetch remote by one bounded local configuration read (`branch.<branch>.remote`, then `origin`) and fetches the base branch once through the fetch seam (`git fetch --no-tags <remote> <base>`, one attempt, the 60 000 ms budget, literal non-shell child). A missing or ambiguous remote, an unreachable remote, and a refused credential are named refusals that start no merge and create no pull request. The fetched base head is recorded on the sync record, and every later behind test in that invocation is local against it — there is no second fetch in one invocation.
- **The behind test.** One bounded local ancestry read: the fetched base head is contained in the lane's head. Contained means up to date; not contained means behind.
- **The sync act.** Only when behind **and the iteration is unspent**: one append-only merge of the fetched base into the lane branch, in the lane's worktree (`git merge <fetched base head>` family, fixed argv, no shell, one attempt, bounded). It is a **merge, not a rebase**, because the landed push contract is non-force and a rebased history could not be pushed by it; the merge is an append-only commit whose subject is a merge subject the delivered commit-range gate ignores. The merge declares three preconditions — an **attached HEAD on the lane's change branch**, a **clean working tree**, and **no merge in progress** — and a failed precondition is the delivered `merge.transaction-aborted` refusal naming the unmet precondition, with no merge started, no record, and no pull request. A conflict is refused by name (`conflicted`) with the conflicted paths named (bounded), the merge is aborted, and no commit is left behind. The sync record is appended after the act.
- **The post-sync commit-range gate.** When a sync ran and moved the head, the delivered commit-range gate re-runs over the new range (`--base <base>`). `FAIL` and an unresolved `ERROR` stop the tail with the gate's own verdict named; `SKIP` proceeds with the skip recorded, as delivered. The gate is a **lane-run instruction** ordered by the agent definition and the lifecycle prompt — the `pm` agent definition's `pr_creation` step (the step whose id is `8`) and one sentence in the built lifecycle prompt — and **not a typed port inside `sync`**: the typed parts this change delivers for the tail are the `sync` command and the CI-only head read. A typed gate act would carry a script path into the dispatch flow, would need a spec amendment (an answer member or a new flag), and is **out of scope** (I-11).
- **The synced-head push and the CI-green read.** When a sync ran, the tail orders four steps: the post-sync gate above, the synced-head `push <ref>` (one non-force act; a refusal stops the tail through GH-416's own refusal path), the CI-only head read, and only then the pull request. CI is read through the declared **CI-only head mode of `verify gates`** (`verify gates --head <sha>`), which needs no open pull request and skips the lifecycle and pull-request gates, returning the delivered `verify gates` verdict (`pass | fail | unknown`) together with the delivered CI outcome and reason tokens (`ci-green`, `ci-failed`, `ci-pending`, and the delivered unresolved causes) for the pushed synced head. The read is bounded by `lane.ci-wait` (default `1800000` ms, validated as a non-negative integer; `0` means one read and report the observed verdict). The tail derives exactly one decision label from that read: `green` from `pass`; `red` from `fail` with `ci-failed`; `pending` from `ci-pending` at the bound; `unknown` from `unknown` or an unconfirmed read at the bound. A derived `green` proceeds; a derived `red` stops the tail naming the verdict; `pending` or `unknown` at the end of the bound stops the tail naming that label as observed, and the report names the bound and the operator remedy: raise `lane.ci-wait` and re-run the tail; the lane is not re-synced. `sync` keeps its five-value answer and gains **no** CI member.
- **The pull request.** Only a tail that reached this point creates or updates the pull request, so a behind lane, a spent-lane refusal when a merge would be needed, a conflicting sync, a precondition refusal, a failed post-sync gate, a refused synced-head push, and a red or unconfirmed CI each produce **no pull request at all**, and the delivered `pr-open` arm cannot fire for them. The GH-416 tail then runs unchanged: URL note, `phase complete <ref> pr_creation`, `push <ref>`, final message.
- **The post-final behind re-check.** After the evidence push, one local behind test against the fetched base head (the `sync <ref> --check` form: no fetch, no merge, no record). `--check` reports the newest record's outcome plus the additive `behind` boolean and invents no outcome. If the branch is behind again, the iteration is spent: the lane names it, does not claim the pull request is mergeable, and the delivered merge-time `merge.sync-required` remains the backstop. No second fetch runs. **The tail skips this re-check when it recorded no base head**, and `sync <ref> --check` with **no recorded base head** answers `failed` with the delivered `unclassified` cause inside the five-value answer set, appends no record, and guesses no base from the checkout; a sixth answer token is drift (I-12).
- **Re-entry after a downstream stop.** A lane whose sync succeeded and whose tail then stopped downstream (gate `FAIL` or unresolved `ERROR`, a refused synced-head push, or red, pending or unknown CI) can re-enter the tail once the work is corrected. Re-entry starts at the same `sync <ref>` step, and the budget never blocks the fetch or the answer: a spent lane fetches and tests, appends one `up-to-date` record and answers `up-to-date` when its branch already contains the base, so the tail reaches the gate, push, CI-only head read and pull request again; it is refused only when the branch is behind and a further merge would be needed.
- **Reported.** The final message names the pull request URL, the push outcome, the sync outcome (including `up-to-date`), the CI verdict, and — when the CI bound was reached — the bound and the operator remedy (raise `lane.ci-wait` and re-run the tail; the lane is not re-synced). A conflict, a failed gate, a refused push, and a red or unconfirmed CI are named and never reported as a mergeable pull request. The instruction reaches the lane through the `pm` agent definition's `pr_creation` step and one sentence in the built lifecycle prompt, and the attempt record carries the folded `sync:<outcome>` evidence at classification (DM-5).
- **What `pr-open` means.** The delivered `pr-open` token remains the artifact fact — an open pull request whose head equals the branch head — and never a mergeability claim. This change makes the artifact fact true only for a branch that is not behind (the pull request is created only after the sync and a clean behind test), and it makes the lane's own report honest (a red or unconfirmed CI is named and the lane does not claim mergeability). The merge path's exact-head `ci-green` gate stays the authority that refuses a red pull request.

**F-6 — The per-lane behind indicator.** Three surfaces gain one additive optional fact, `behind`:

- **`dispatch status <ref>`**: additive optional `behind` (boolean), present exactly when the comparison is computable.
- **`lanes`**: additive optional `behind` on each existing lane row.
- **`board`**: additive optional `behind` on each existing lane row, contributed by the same ref-keyed join shape as the delivered `worktreePath` join.

The fact is computed from the lane's own recorded worktree and the comparison base: the newest `dispatch.lane-sync` record's fetched base head when one stands, otherwise the local base ref's head resolved from the lane record's additive `baseRef`. The record read is exactly **one bounded `dispatch.lane-sync` family read** when a comparison base is needed, over the same prefix-scoped verified snapshot the admission read uses; the comparison is one bounded local ancestry read, and resolving the local base ref (only when no sync record stands) is one further bounded local read. The whole answer therefore stays within the delivered lane read plus the delivered park and lane-push reads, one lane-sync family read when needed, and at most two bounded local read-only git invocations per lane. No network call is made, no fence is taken, nothing is appended or deleted, and a lane with no worktree record, no readable base, or a failed read answers absence, which renders exactly as today. The honest consequence is declared: a stale local base under-reports until the lane's next fetch, which is why the sync tail fetches and why the indicator is an aid, not a merge authority.

**F-7 — Per-lane closeout.** Closeout's worktree removal becomes explicitly per lane: it resolves the closed-out work item's own worktree from that work item's own lane record, confirms **that lane's** merge (the merged request's head equals that lane's branch head), sweeps **that lane's** runner logs to the per-work-item closeout directory, evaluates the delivered safety predicate on the post-sweep state of **that** worktree, and removes **that** worktree, then completes the deferred branch deletion. It never removes another lane's worktree, never deletes another lane's branch, never treats the main checkout as a removal target, and is safe with any number of concurrent lanes. The ordering is merge confirmation → bounded log sweep → destination verification → post-sweep safety → removal → branch deletion. A lane stopped without a merge keeps its worktree, as delivered.

**F-8 — The multi-repository refusal.** A work item whose plan declares two or more members (`members[]` with distinct repository keys) is a multi-repository work item. It has **no worktree until a later change**, and `dispatch <changeRef>` refuses it by name, `dispatch.multi-repository-unsupported`, at exit 1, before any claim, spawn, resume, worktree, or record. The detection is one bounded local plan read (the delivered plan reader plus the delivered member parser), and that read **precedes the queue-entry lookup**, so the refusal can name a condition whose bare-ref entry does not exist. The plan must be readable in the invoking checkout; an absent or unreadable plan leaves today's `queue.entry.unobserved`, and an unparseable or member-less plan leaves today's path byte-identical. The refusal names the work item and its declared member repository keys (bounded), and the main checkout is never used to start such a work item. A member ref (`<changeRef>@<repoKey>`) is not a work item and keeps the delivered input-grammar refusal, `input.value.rejected`. Arm (a) — one worktree per member — is not reachable from the code (Appendix E).

**F-9 — Preserved delivered guarantees.** One lane's lease, admission, release, park, readiness, precedence, and projection keep their delivered meaning:

- **Single flight across worktrees**: a live lease for the work item refuses a second dispatch from any worktree of the clone, naming the holder (the state root is the clone's, shared by its worktrees).
- **Stale takeover with evidence**: a stale lease for the same lane is taken over with its incident; a stale lease for another lane is simply not live.
- **Release and park**: releasing one lane releases only that lane's lease and appends that work item's park; the other lanes are untouched. Releasing with a stale expected heartbeat stays a noop.
- **Renewal**: a lane renews its own lease only; a lane's `not-owned` no-op is unchanged, and a second lane's lease never masquerades as the first's.
- **`leaseHolder`**: the lane's live lease holder, per lane, never inferred.
- **Readiness (`repo-free`)**: a lane entry is satisfied when its own lease is live, or when the repository's live lane count is below the cap (a live `repo-exclusive` lease counts as the full cap); otherwise unsatisfied with evidence naming the live lanes. At cap 1 this is exactly today.
- **Precedence**: a lane is held by `lease-held` only when no lane slot is free; the pass projects at most the repository's remaining lane capacity per pass (one at cap 1), so the batch scheduler can admit a second lane only when the cap allows it.
- **Queue removal per lane**: removing a landed lane removes only **that lane's** queue entry; the two removal-time lease checks are evaluated per lane, so a sibling live lane's lease neither blocks the removal nor is released by it, and cap 1 stays byte-identical.
- **Bounded read posture**: admission and the three queries keep their delivered read counts plus the declared additions — one lane-sync family read when a comparison base is needed and at most two bounded local read-only git invocations per lane (DM-7, §9).

## 6. USER & SYSTEM FLOWS

```
Flow 1: cap 1 (default) — today, exactly
  Operator dispatches work item A
    → the lane lease is claimed (`worktree` scope, keyed (repository, A))
    → the worktree is provisioned; the lane runs
  Operator dispatches work item B in the same repository
    → inside the claim: no live lease on B; the live lane count (1) is at the cap (1)
    → `queue.lease-conflict` at exit 1, exit as today; nothing spawned, nothing appended

Flow 2: cap 2 — two lanes in two worktrees
  Work item A is live (1 of 2 slots)
  Operator dispatches work item B
    → single flight: no lease on B
    → the cap allows it (1 < 2)
    → the budget funds it (floor 0, or a declared balance ≥ floor × 2)
    → no live lane has consumed its sync iteration
    → the lane lease is claimed, B's worktree is provisioned, B runs beside A

Flow 3: single flight across worktrees
  A is live from worktree 1, dispatched from the main checkout
  A second dispatch for A starts in worktree 2 (same clone, same state root)
    → inside the claim: a live lease records A under holder `dispatch`
    → `queue.single-flight` at exit 1, `detail.holder` naming the live holder
    → no session, no worktree, no record

Flow 4: a lane falls behind and syncs before its pull request
  A lane's `pr_creation` tail, in the lane's worktree:
    → one bounded fetch of the base through the fetch seam; the fetched base head is recorded
    → local behind test: base head not contained in the lane head → behind
    → one append-only merge of the base into the lane branch (conventional merge subject;
       attached HEAD on the change branch, clean tree, no merge in progress)
    → one `dispatch.lane-sync` record: `synced`, iteration 1, base head, head before/after
    → the post-sync commit-range gate over the new range: PASS
    → `push <ref>` the synced head (non-force), one `dispatch.lane-push` record
    → the CI-only head read `verify gates --head <sha>` on the pushed head within `lane.ci-wait`: green
    → @pr-manager creates the pull request on that head
    → URL note, `phase complete <ref> pr_creation`, `push <ref>`
    → post-final behind re-check (local, against the fetched base): not behind, `behind: false`
    → final message: URL, push verdict, sync outcome, CI verdict

Flow 5: the sync conflicts, the gate fails, the push is refused, or CI is red
  ... sync merge conflicts
    → conflicted paths named, merge aborted, `dispatch.lane-sync` outcome `conflicted`
    → NO pull request is created; the lane names the refusal and stops
  ... or a merge precondition is unmet / the post-sync gate FAILs / `push` is refused / CI is red-or-unconfirmed
    → NO pull request is created; the named refusal is reported and recorded
  ... the tail may re-enter after the work is corrected:
    → `sync <ref>` on a spent lane still fetches and tests
    → branch contains the base → one `up-to-date` record, answer `up-to-date`, tail continues
    → branch behind → `sync-budget-exhausted` (no merge, no record), tail stops
  ... at classification, the attempt carries the folded `sync:<outcome>` evidence

Flow 6: a lane is behind and the operator asks
  Operator runs `dispatch status A` (or `lanes`, or `board`)
    → one bounded lane read, the delivered park/push reads, one ref-keyed behind join
    → one bounded lane-sync family read when a comparison base is needed
    → the lane's worktree head vs. the recorded base head: one local ancestry read
    → `behind: true` rendered as one additive line; absent renders exactly as today
    → no network call, no fence, no append, no deletion

Flow 7: closeout of one lane among several
  The pull request of lane A merges (lane B is still live)
    → closeout for A resolves A's own worktree from A's lane record
    → A's merge is confirmed (merged request head equals A's branch head)
    → A's runner logs are swept, bounded, to the per-work-item closeout directory
    → A's worktree passes the post-sweep safety predicate and is removed
    → A's branch is deleted (the deferred deletion completes)
    → A's queue entry is removed per lane, even while B's lease is live
    → B's worktree, branch, logs, lease, queue entry and lane record are untouched

Flow 8: a multi-repository work item
  Operator dispatches a work item whose plan declares two members
    → one bounded local plan read precedes the queue-entry lookup: `members[]` names two repository keys
    → `dispatch.multi-repository-unsupported` at exit 1, naming the work item and the members
    → no lease, no worktree, no session; the main checkout is not used
```

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- The lane lease: the `worktree` scope implemented for the dispatch family's claim, the per-lane ledger key, and the per-`(repository, work item)` fold (F-1, DM-1).
- The per-repository lane cap, its configuration key, its validation (including the fail-closed guard for a cap above 1 with worktrees disabled), its deterministic capacity detail, and admission inside the atomic claim (F-2, DM-2, DM-11).
- The declared budget keys, the admission arithmetic (applied from the first lane), the fail-closed absent-balance rule, and `queue.budget-unmet` (F-3, DM-3, DM-11).
- The durable `dispatch.lane-sync` record, the one-merge-iteration budget with its re-entry rule, the bounded family read, and its fail-closed unreadable-family behaviour (F-4, DM-4).
- The `pr_creation` tail's sync-before-pull-request sequence: one bounded fetch through the new fetch seam, the behind test, the append-only sync, the post-sync commit-range gate, the synced-head push, the CI-only head read with `lane.ci-wait`, the post-final behind re-check, re-entry after a downstream stop, the reported outcomes, and the folded `sync:<outcome>` evidence (F-5, DM-5, DM-10).
- The prompt-required `sync <ref>` command, its composition, help, reference page, and coverage-inventory entry (F-5) — and its declared family movement: `sync` is the **thirtieth** prompt-required command (GH-416 delivered twenty-nine, with `push` last), so adding it moves the pinned prompt-required family counts and tails — the pinning suites, the mounting fixtures, the alias baseline help cell, the doc-conformance truth rows, and the command reference/help coverage inventory. That movement is part of this change's declared growth and is covered by the plan and the test plan, not discovered in delivery.
- The new adapter fetch seam and its non-interactive and remote-name guards; the merge seam's no-network contract and its scan stay unchanged and green (F-5, §16).
- The declared CI-only head mode of `verify gates` (`--head <sha>`), which skips the lifecycle and pull-request gates and returns the delivered `verify gates` verdict (`pass | fail | unknown`) with the delivered CI outcome and reason tokens for a pushed head with no open pull request, from which the tail derives its four decision labels (F-5, §8.1).
- The additive optional `behind` fact on `dispatch status`, `lanes` and `board`, and on the `sync` answer object, with the ref-keyed join and the per-lane local read (F-6, DM-7, DM-12).
- The additive optional `baseRef` on the lane record (DM-6).
- The per-lane closeout rule, its ordering, and per-lane queue removal (F-7, F-9, DM-8).
- The multi-repository refusal, its identity, and its one bounded plan read (F-8, DM-9).
- The preserved delivered guarantees and their regression pins (F-9, §17).
- Documentation reconciliation of the named current-truth pages (§16, §18), and the companion decision record TDR-0080.
- The standing lockstep changeset (five fixed-group packages, all minor), added before the first gate run.

### 7.2 Out of Scope

- [OUT] Scope-classified locks and per-path locking (GH-405).
- [OUT] Per-lane spend accounting and any derivation from `spend` (GH-378).
- [OUT] Provider peak/quota behaviour, the park model, the peak-window watch, and `dispatch stop` (GH-413).
- [OUT] Force pushes, history rewrites, and any push variant other than the landed non-force act.
- [OUT] A fetch inside the merge seam, or any widening of that seam's no-network contract.
- [OUT] New CI verdicts, reasons, or failure classes in `verify gates`; the CI-only head mode reuses the delivered verdict and reason vocabulary.
- [OUT] Rebasing a lane branch as the sync mechanism (the landed push contract forbids the force such a push needs).
- [OUT] Any multi-repository lane, per-member worktree, per-member checkout, per-member base branch, or per-member admission; and any change to the per-member queue model (GH-310).
- [OUT] A change to the operator `queue claim` or daemon claim scope, or to their one-lane-per-repository behaviour.
- [OUT] New dispatch result tokens, derivation arms, corroboration sources, comparison reasons, or attempt-record fields.
- [OUT] A rename of any command, payload field, record key, or configuration key (GH-408); and any identifier containing "project" (ODR-0006).
- [OUT] A change to `@pr-manager`'s own push, the engine's ensure-push, or the bash wrappers.
- [OUT] Planning-horizon work (GH-407) and merge-authority changes.

### 7.3 Deferred / Maybe-Later

- Refining the behind indicator with a bounded fetch on the operator surfaces, if operators report the stale-local-base under-report as a problem (it would widen the posture the surfaces declare).
- A one-member member-declaring plan's dispatch path: it is not a multi-repository work item, and its current behaviour (`queue.entry.unobserved` because the per-member queue keys no bare-ref entry) is left as delivered; closing it is a separate change.
- Carrying per-lane cost once a real per-lane spend read exists, so the two declared budget keys can be replaced by a measured one.
- A third and later sync iteration, if operator evidence shows one is too tight; the budget is a declared policy, not one this change re-tunes.
- Surfacing the sync record on `dispatch status` beyond the folded evidence and the `behind` fact, if operators ask.

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 REST / HTTP Endpoints

Not applicable — no HTTP surface is added or changed. The change adds one prompt-required CLI command, one declared mode on an existing CLI command, and additive members on three existing CLI surfaces:

| Invocation | Purpose |
|---|---|
| `sync <ref> [--check]` | Default: read the lane's own sync history. A spent lane still fetches and tests: when its branch contains the fetched base it appends one `up-to-date` record and answers `up-to-date`; it answers `sync-budget-exhausted` (no merge, no record) only when a merge would be needed. Otherwise resolve the fetch remote, fetch the base once, test the lane's head for behind-ness, and — only when behind and the iteration is unspent — merge the base into the lane branch, append one `dispatch.lane-sync` record, and answer the outcome (and the conflicted paths, or the cause, on a refusal). `--check`: one local behind test against the base head the lane's last fetch recorded, with no fetch, no merge, no record, never subject to the iteration budget, reporting the newest record's outcome plus `behind`; with no recorded base head it answers `failed` with the delivered `unclassified` cause, appends no record, and guesses no base from the checkout. |
| `verify gates --head <sha>` | The declared CI-only head mode: reads the required checks for the named pushed head through the delivered workflow/check-run read, requires no open pull request, skips the lifecycle and pull-request gates, and returns the delivered verdict `pass \| fail \| unknown` with the delivered CI outcome and reason tokens (`ci-green`, `ci-failed`, `ci-pending`, and the delivered unresolved causes), from which the tail derives exactly one of `green`, `red`, `pending`, `unknown`. No new verdict, reason, or failure class. |
| `dispatch status <ref>` | Gains the additive optional `behind` boolean, alongside the delivered `worktreePath`, `park`, and `lanePush` facts. |
| `lanes list \| show <ref>` | Each lane row gains the additive optional `behind` boolean. |
| `board` | Each lane row gains the additive optional `behind` boolean. |

- **`sync` grammar.** Exactly one positional, the work-item reference; the only command-specific flag is `--check`; a missing, empty, or malformed reference is `input.value.rejected` before any read, act, or append; an undeclared flag is the delivered `fallback.invocation`.
- **`sync` answer (machine).** `ref`, `repository`, and one bounded `laneSync` object: `outcome` over the five-value **answer set** `up-to-date | synced | conflicted | failed | sync-budget-exhausted`, `behind` (boolean, present when computable, for every form), `branch`, `baseRef`, `baseHead`, `headBefore`, `headAfter` (present exactly when `synced`), `paths` (present exactly when `conflicted`, bounded and sorted), `cause` (present exactly when `failed`, over the reused closed set `remote-unavailable | auth-rejected | spawn-failed | timed-out | unclassified`), `iteration` (present exactly when an iteration was consumed), `recorded` (whether a `dispatch.lane-sync` record landed), and `recordedAt` (present exactly when `recorded`).
- **Two `sync` vocabularies, and two distinct subjects.** The **record** outcome set is the four values `up-to-date | synced | conflicted | failed`; the **answer** outcome set adds `sync-budget-exhausted`, which is an answer-only post-fetch, pre-merge refusal (the fetch and behind test ran, no merge, no record) that appends no record (`recorded: false`, no `recordedAt`). A sixth answer token is drift. The folded `sync:<outcome>` evidence is drawn only from a record, so the four record outcomes are the only foldable ones (DM-4, DM-5). The command's answer-only `sync-budget-exhausted` is the **sync command refusing to merge on a lane whose iteration is spent**; the admission identity `queue.sync-budget-exhausted` is the **dispatch claim refusing a second lane** because a live lane consumed its iteration. Same word, two subjects, two surfaces, and neither is a record outcome.
- **`behind` on the `sync` answer.** The additive boolean reports whether the lane's branch is behind the comparison base; `--check` reports the newest record's outcome plus `behind` and invents no outcome. Present when computable, absent when there is no recorded base head or the local read fails; absence never changes the answer's outcome token (DM-12).
- **`--check` with no recorded base head.** A lane that never fetched, or whose only invocations were spent-lane refusals, has no base head to compare against. `sync <ref> --check` then answers `failed` with the delivered `unclassified` cause — inside the five-value answer set, with no sixth token — appends no record, and guesses no base from the checkout. Nothing is fetched and nothing is recorded (I-12).
- **`sync` answer (human).** One `key=value` block over the same facts, bounded to 16 lines and 2 KiB.
- **`sync` exits.** `0` exactly when the outcome is `up-to-date` or `synced`; `1` for `conflicted`, `failed`, and `sync-budget-exhausted`, each a data-bearing answer with no top-level error identity (the delivered lifecycle-refusal shape).
- **`sync` merge preconditions.** An unmet precondition (detached HEAD or HEAD not on the lane's change branch, a dirty working tree, or a merge already in progress) is the delivered `merge.transaction-aborted` refusal at exit 1, naming the unmet precondition. It starts no merge, appends no record, creates no pull request, and produces no `laneSync` outcome.
- **`sync` documentation.** Its reference page belongs to the current milestone's command-page root, carries `--help`/`--version`, and is recorded in the coverage inventory so the help/guide coverage check and the reference-page parity pins pass unchanged in shape.
- **`verify gates --head <sha>` contract.** The declared mode reads the pushed head's required checks and adds no pull request requirement and no lifecycle or pull-request gate evaluation. It returns the delivered `verify gates` verdict (`pass | fail | unknown`) together with the delivered CI outcome and reason tokens (`ci-green`, `ci-failed`, `ci-pending`, and the delivered unresolved causes) for the pushed head, and the tail derives exactly one of its four decision labels (`green`, `red`, `pending`, `unknown`) from that read; the full `verify gates` workflow and its gates are unchanged, and no verdict, reason, or failure class is added (NG-13).
- **`behind` typing.** `behind` is a boolean present exactly when computable; absent means the fact could not be computed (no worktree record, no readable comparison base, or a failed local read) and renders byte-identically to today's output.
- **Admission refusals.** `queue.single-flight` (per-work-item single flight), `queue.lease-conflict` (cap reached), `queue.budget-unmet` (the budget cannot fund the lane), `queue.sync-budget-exhausted` (a live lane consumed its sync iteration), and `dispatch.multi-repository-unsupported` (the work item declares two or more members) are pre-session refusals: they name their cause, append no lease, lane, attempt, sync record, or event, start nothing, and exit their row's mapped code.

### 8.2 Events / Messages

One durable record kind is added to the state layer's append-only set; no event-taxonomy kind, no message, and no control-protocol frame is added.

| Kind | Key | Appended by | Fold |
|---|---|---|---|
| `dispatch.lane-sync` (`delivery.dispatch.lane-sync.v1`) | `dispatch.lane-syncs:<ref>` | the `sync` command, once per invocation that fetched and produced a record outcome (`up-to-date`, `synced`, `conflicted`, `failed`), under the store fence; the spent-lane refusal that fetched and found the branch behind writes no record | latest-wins per work item answers the lane's **current sync state**; **consumption** is decided by any record in the family that records a consumed iteration (a later `up-to-date` record never hides an earlier consumed one); an unreadable family fails closed with the delivered `state.*` identity |

The record is append-only, never rewritten, and replayed reads are the same reads. It carries identifiers, refs, and full-hex SHAs only — no prompt, transcript, diff, remote URL, stderr, credential, or provider payload. The lease ledger's own record kind is unchanged; only its per-lane append target changes (DM-1). No CI member is added to `sync`.

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | Lane lease record and fold | The dispatch family acquires the `worktree` scope; the append target is `queue.leases:<repository>#<work item>`; the fold keeps at most one active lease per `(repository, ref)`. The claim still reads the ledger through the one delivered verified snapshot (`store.readRecords()` plus the delivered `queue.leases:` prefix/kind/schema classification) and filters the classified records to the repository by the record's own `repository` member — the per-lane key keeps the delivered prefix, so no read primitive, per-key loop, or second store read is added. The `queue claim` and daemon paths keep `repo-exclusive` and their one-lease-per-repository semantics. Cap 1 returns the same one lease per repository |
| DM-2 | `lane.max-concurrent-lanes` | Positive integer, shipped default `1`; a non-integer, zero, or negative value is `config.value.invalid` naming the key. **A value above `1` with `lane.disable-worktrees: true` also fails closed at configuration validation** with the delivered `config.value.invalid` identity naming `lane.max-concurrent-lanes`, because two lanes would share one checkout; cap 1 with worktrees disabled keeps today's behaviour. Read once at composition, like the delivered `lane.*` keys |
| DM-3 | `lane.min-paid-balance-per-lane` and `lane.paid-balance` | Non-negative integers in minor currency units; floor default `0`, balance absent by default; a non-integer or negative value is `config.value.invalid` naming the key. Nothing derives from `spend` |
| DM-4 | `dispatch.lane-sync` record | Bounded members: schema, ref, repository, branch, baseRef, baseHead, headBefore, headAfter, outcome (the four-value **record set** `up-to-date | synced | conflicted | failed`), paths (bounded, `conflicted` only), cause (closed, `failed` only), iteration (consumed only), attemptId/sessionId (readable lane only), recordedAt. One record per default-form invocation that fetched and produced a record outcome, including `up-to-date`; the spent-lane refusal that fetched and found the branch behind merges nothing and appends no record. Latest-wins answers the lane's current sync state; **consumption** is decided by any record in the family that carries `iteration` — the same bounded family read returns it, so no newest-only filter may hide a consumed iteration. An unreadable family fails closed with the delivered `state.*` identity. Whole payload ≤ 512 UTF-8 bytes |
| DM-5 | `sync:<outcome>` and `sync-cause:<cause>` evidence references | Bounded identifiers in the delivered evidence-reference family, reserved ahead of the slice; foldable outcomes are the four record outcomes (`up-to-date`, `synced`, `conflicted`, `failed`), with `sync-cause:<cause>` on `failed`; the answer-only `sync-budget-exhausted` refusal runs the fetch and behind test, merges nothing, has no record and folds nothing. The delivered reservations (five, plus GH-416's two lane-push references) grow by at most two, so the post-change reserved set is at most nine of the sixteen-reference budget |
| DM-6 | Additive optional `baseRef` on the `dispatch.lane` record | The base branch the lane was provisioned against, written on every `active` record this invocation appends; absent on pre-change records and never inferred. It is the comparison base the operator `behind` fact falls back to |
| DM-7 | Additive optional `behind` fact | `dispatch status`: a boolean. `lanes`: a boolean on each lane row. `board`: a boolean on each lane row, through the same ref-keyed join shape as `worktreePath`. Present exactly when computable; absent renders exactly as today. Per lane: the delivered lane read plus the delivered park and lane-push reads, exactly one bounded `dispatch.lane-sync` family read when a comparison base is needed, at most two bounded local read-only git invocations, zero network, zero fence, zero append, zero delete |
| DM-8 | Per-lane closeout rule | Removal is keyed to the closed-out work item's own lane record: own merge confirmation → own bounded log sweep → destination verification → post-sweep safety predicate → removal → deferred branch deletion → per-lane queue removal. No other lane's worktree, branch, logs, lease, queue entry, or record is touched |
| DM-9 | `dispatch.multi-repository-unsupported` and its detection | One bounded local plan read (delivered plan reader + delivered member parser) that precedes the queue-entry lookup; a plan declaring two or more distinct member repository keys refuses at exit 1 before any claim, spawn, resume, worktree, or record, naming the work item and the member keys (bounded). An absent or unreadable plan keeps today's `queue.entry.unobserved`; an unparseable or member-less plan leaves today's path byte-identical |
| DM-10 | `lane.ci-wait` | Non-negative integer milliseconds, shipped default `1800000` (30 minutes), justified by the owner's measured ~28-minute gate battery for this repository; `0` means one read and report the observed verdict; a non-integer or negative value is `config.value.invalid` naming the key. The tail's report names the bound and the operator remedy (raise `lane.ci-wait` and re-run the tail; the lane is not re-synced) |
| DM-11 | Closed-set refusal additions | `queue.budget-unmet` (queue, user, not retryable, `not_landed`, user-validation, exit 1), `queue.sync-budget-exhausted` (queue, user, not retryable, `not_landed`, user-validation, exit 1), `dispatch.multi-repository-unsupported` (dispatch, user, not retryable, `not_landed`, user-validation, exit 1). The delivered `queue.lease-conflict` row is **unchanged** — identity, exit, category, summary, and remediation — because capacity wording rides only in the bounded `detail`, and only when the cap exceeds 1: at cap 1 the detail and `conflict` projection are byte-identical to today's delivered shape (F-2), so the stored error-table strings never move. The sync merge's precondition refusal reuses the delivered `merge.transaction-aborted` row unchanged |
| DM-12 | Additive optional `behind` on the `sync` answer | A boolean on the `laneSync` answer object for every `sync` form, present exactly when computable; `--check` reports the newest record's outcome plus `behind` and invents no outcome; absence never changes the outcome token. The answer set stays five values and a sixth token is drift |

### 8.4 External Integrations

- **Git remote (the provider)**: one bounded fetch of the base branch per `pr_creation` tail invocation through the new fetch seam, and the delivered non-force push of the synced and final heads. The fetch uses the checkout's configured remote (`branch.<branch>.remote`, then `origin`) and its ambient credential chain; no new credential resolution, storage, or transport is introduced. The fetch seam carries the push seam's non-interactive and remote-name guards and is the typed stack's first remote-read act; the merge seam remains network-free.
- **The delivery provider's required checks**: one bounded CI-only head read of the pushed head (`verify gates --head <sha>`) within `lane.ci-wait`, with no open pull request required. No new provider API is introduced; the read reuses the delivered workflow/check-run read and its verdict vocabulary.

### 8.5 Backward Compatibility

- **Cap 1 (the shipped default) reproduces today.** Every refusal is the delivered identity at the delivered exit; the fold returns one lease per repository; readiness, precedence, release, park, renewal, and `leaseHolder` are unchanged; the whole `pr_creation` tail is today's plus one fetch, one local behind test, the CI-only head read, and the additive facts.
- **The one declared payload delta at cap 1** is the lane lease's `leaseScope` value: a dispatch lane's lease now reads `worktree` (the truthful scope) where it read `repo-exclusive`; the `queue claim` path's lease still reads `repo-exclusive`. The closed scope set is unchanged. The delivered `queue.lease-conflict` refusal is otherwise byte-identical at cap 1 — identity, exit, category, summary, remediation, the bounded detail, and the `conflict` projection — and gains `cap`/`live` capacity text only when the cap exceeds 1 (F-2, DM-11).
- **The worktree guard is new and closed.** A configuration with a cap above 1 and worktrees disabled is rejected at configuration validation; it is not a silently accepted combination, and cap 1 with worktrees disabled behaves as today.
- **Additive, absent-by-default members.** `behind` is absent when not computable and renders byte-identically to today on all three operator surfaces and on the `sync` answer; `baseRef` is absent on pre-change lane records; the sync record family starts empty and every reader answers classified absence.
- **The push contract is unchanged.** The tail's pushes are the delivered non-force acts; the engine's ensure-push stays the backstop; `@pr-manager`'s own push is unchanged; the new fetch seam adds no push variant.
- **Configuration keeps loading.** The four new `lane.*` keys are additive with declared defaults; a configuration without them behaves exactly as today (cap 1, no balance floor, and the sync path's CI wait at its new declared default).
- **Existing lanes keep running.** A pre-change lane record carries no `baseRef`; its `behind` fact is absent and its `pr_creation` tail still syncs by the delivered branch convention.
- **No migration.** No record is re-keyed, rewritten, or backfilled (see §19).

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Cap-1 fidelity | With `lane.max-concurrent-lanes` at `1`: 0 changed refusal identities, 0 changed exits, 0 changed readiness/precedence outcomes, 1 lease per repository in the fold; the delivered `queue.lease-conflict` detail and `conflict` projection are byte-identical (capacity text only when the cap exceeds 1); the only payload delta is the declared `leaseScope` value |
| NFR-2 | Admission boundedness | Per dispatch admission, with the claim invoked exactly once: at most one bounded active-lease read — the delivered in-fence verified snapshot read, classified by the delivered `queue.leases:` prefix and filtered to the repository in memory (no new primitive, no per-key loop, no second store read) — at most one bounded lane-sync family read (one prefix-scoped verified snapshot read over `dispatch.lane-syncs:` filtered in memory to the repository's live lanes), at most one bounded plan read (for the multi-repository refusal, before the entry lookup), 0 new network calls before the claim, 0 appends on any refusal |
| NFR-3 | Claim atomicity | The cap, budget, and sync-iteration verdicts are decided from facts read under the claim fence; a concurrent second claim can never be admitted past the cap; 0 double-claims (fixture with a deterministic two-invocation interleaving) |
| NFR-4 | Sync boundedness | Per `pr_creation` tail invocation: exactly one bounded base fetch through the fetch seam; at most one sync merge; at most one post-sync commit-range gate run; at most one synced-head push, one CI-only head read window of at most `lane.ci-wait`, and one final push; every git act is fixed-argv, literal non-shell, one attempt, 60 000 ms. A re-entered tail performs at most one fetch and one read window per invocation and never more than one merge across the lane's life |
| NFR-5 | Sync budget | At most one sync **merge** per lane across the lane's whole life. A default-form invocation on a spent lane still performs the one bounded fetch and behind test: when the branch contains the base it appends one `up-to-date` record and answers `up-to-date`; it answers `sync-budget-exhausted` (no merge, no record) only when a merge would be needed. `--check` merges nothing and stays available on a spent lane |
| NFR-6 | Operator-surface posture | Per answer: 0 network calls, 0 fence acquisitions, 0 appends, 0 deletions; the delivered lane read plus the delivered park and lane-push reads, exactly one bounded lane-sync family read when a comparison base is needed, and at most two bounded local read-only git invocations per lane for `behind` |
| NFR-7 | Output stability | Every delivered member and line byte-identical when the additive members are absent; cap 1 byte-identical except the declared `leaseScope` value; the `sync` human form ≤ 16 lines and ≤ 2 KiB |
| NFR-8 | Evidence integrity | At most nine references reserved ahead of the slice of the sixteen-reference budget; the lane-sync payload ≤ 512 UTF-8 bytes; the behind fact carries no paths or SHAs beyond what the payloads already carry |
| NFR-9 | Data integrity | The fold fails closed on a duplicate acquisition; a torn or unreadable ledger, or an unreadable `dispatch.lane-sync` family at admission, keeps its delivered `state.*` identity and is never a queue refusal; no refusal appends |
| NFR-10 | No-shell invariant | The sync command, its fetch and merge acts, the new fetch seam, and the closeout path stay inside the declared static no-shell surface set: zero script-path literals, zero `shell: true`, fixed argv only |
| NFR-11 | Closeout safety | 0 removals of an unmerged lane's worktree; 0 removals of another lane's worktree; 0 silent log loss; the safety predicate is evaluated on the closed-out lane's post-sweep state |
| NFR-12 | Deterministic refusal set | Every refusal in §8.1 is a declared row with its exit and remediation; no refusal is a `fallback.internal`; no new result token or derivation arm |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

- The `dispatch.lane-sync` record is the sync telemetry: outcome, base ref and head, heads before and after, conflicted paths, the consumed iteration, the bound identities, and the instant, in one bounded append per invocation that fetched and produced a record outcome. A default-form invocation on a spent lane that finds the branch behind answers `sync-budget-exhausted` and merges nothing: it has no record and folds nothing, so it is reported by the command's answer and the lane's final message and nowhere else. A spent lane that finds the base contained writes one `up-to-date` record, so re-entry is visible.
- The attempt's `sync:<outcome>` reference makes the lane's sync visible in the attempts digest beside the delivered `push:<verdict>` and `lane-push:<verdict>` evidence, so an operator can tell which act produced which fact. Only the four record outcomes are foldable; the answer-only `sync-budget-exhausted` refusal has no record to fold.
- `dispatch status`, `lanes` and `board` answer `behind` from the recorded base and the lane's own worktree without a network call; the sync record's `baseHead` is the comparison base the indicator prefers, so the indicator is as current as the lane's last fetch and its staleness is disclosed by the absent fact otherwise. The `sync` answer carries the same `behind` boolean for every form.
- The CI-only head read (`verify gates --head <sha>`) is the tail's CI signal; it introduces no new metric surface, log stream, or alert, and returns the delivered verdict vocabulary.
- The three admission refusals are countable from the error identities (`queue.lease-conflict`, `queue.budget-unmet`, `queue.sync-budget-exhausted`); the multi-repository refusal is countable from `dispatch.multi-repository-unsupported`. No new metric surface, log stream, or alert is introduced, and dual-run coverage counting is unchanged because no result token or failure class is added.
- A refused second lane is never silent: it has a declared identity, a bounded detail naming the cap, the budget, or the live lane that consumed its iteration, and a remediation. A conflict, a failed post-sync gate, a refused push, and a red CI are each named by the sync/push answer and the lane's final message, and folded into the attempt when a classification follows.
- The owner's two numeric expectations (up to 5–10 % additional spend for a significant wall-clock reduction; two to three times faster delivery) are measured on a real pair after landing and recorded in the delivering lane's pm-notes; they are observations, not gates.

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | The per-lane lease lets two lanes mutate one repository's checkout state (refs, index, branch deletion) | H | M | Every lane works in its own worktree; the main checkout is never a lane's working directory; closeout is per lane; the operator/daemon claim keeps `repo-exclusive` and blocks any lane in its repository; a cap above 1 with `lane.disable-worktrees: true` fails closed at configuration validation (DM-2) | L — the ambiguous configuration is refused, and cap 1 remains the default |
| RSK-2 | The cap, budget, and sync verdicts are decided outside the fence and race | H | L | All three are decided inside the delivered atomic claim from facts read under the fence (NFR-3); a race is proven with a deterministic two-invocation interleaving | L |
| RSK-3 | The per-lane fold or key change corrupts or hides a live lease | H | L | The fold fails closed on a duplicate acquisition; the ledger is append-only; cap 1 returns the same one lease per repository (fixture); the read is the delivered verified read | L |
| RSK-4 | The sync merge conflicts, or the sync changes the commit range in a way the gate rejects | M | M | The conflicted paths are named and the merge is aborted (no half-sync); the post-sync gate re-runs and a FAIL stops the tail with no pull request; the merge subject is a merge subject the delivered gate ignores | L |
| RSK-5 | The base moves after the fetch, so the reported head is behind again | M | M | The post-final behind re-check names it and the lane does not claim mergeability; the delivered `merge.sync-required` is the merge-time backstop; the next lane's admission sees the consumed sync iteration | M — declared: one iteration is the policy |
| RSK-6 | A CI read is pending or unknown at the end of `lane.ci-wait`, so a lane that would pass is stopped | M | L | The shipped default is 1 800 000 ms, above the owner's measured ~28-minute battery; the outcome is named as observed (`pending`/`unknown`), and the tail's report names the bound and the remedy (raise `lane.ci-wait` and re-run the tail; the lane is not re-synced) | L |
| RSK-7 | The behind indicator under-reports because the local base is stale | M | M | The indicator prefers the fetched base head recorded by the lane; the sync tail fetches at the moment it matters; the merge gate remains the authority; the under-report is declared | M — by design |
| RSK-8 | The widened operator read posture (one lane-sync family read plus local git invocations) becomes an unbounded scan across many lanes | M | L | A hard per-lane cap of two read-only invocations, exactly one bounded lane-sync family read when a comparison base is needed, and one prefix-scoped snapshot; a failed or slow read answers absence, never a retry loop | L |
| RSK-9 | A new refusal identity or key drifts the error-table inventory, the configuration page, or the help inventory | L | M | Every addition is pinned in the same change; the conformance and coverage checks gate the merge; the config page and the reference pages are reconciled in phase 7 | L |
| RSK-10 | The multi-repository refusal misfires on a plan read failure and refuses a single-repository work item | M | L | Only a parsed plan with two or more distinct member keys refuses; an absent, unreadable, unparseable, or member-less plan leaves today's path byte-identical; the refusal names the members it read | L |
| RSK-11 | Two lanes of one clone collide on the lane record, the park record, or the sync record key | M | L | Every family is keyed per work item, which two lanes of one repository never share; a duplicate acquisition fails closed | L |
| RSK-12 | The changeset is missing at the first gate run and the release check fails the change | L | M | The standing lockstep changeset (five packages, all minor) is added before the first gate run, per the delivery brief | L |
| RSK-13 | Re-entry after a downstream stop spends one more bounded fetch per attempt even on a lane whose iteration is spent, so a repeatedly failing tail costs repeated network reads | L | M | The fetch is one bounded act per invocation with a 60 000 ms budget and no retry loop; the budget still bounds merges at one; the tail reports the stop cause so an operator corrects the work instead of re-running blindly | L — residual fetch cost is declared, not hidden |
| RSK-14 | The new fetch seam is the typed stack's first remote-read act, so a defect could add an interactive prompt, a shell, or an unbounded remote read | M | L | The seam follows the push seam's house style: fixed argv, a literal non-shell child, one attempt, a 60 000 ms default, bounded remote resolution, and explicit non-interactive environment; the merge seam's no-network contract and its scan stay green; the no-shell invariant covers the new seam | L |
| RSK-15 | An unreadable `dispatch.lane-sync` family fails admission closed, so a store fault can block a second lane instead of admitting it unsafely | L | L | The refusal is the delivered `state.*` identity, is never a queue refusal, and names the store condition; the same fault already blocks the delivered lease read, so the behaviour is consistent with the delivered fail-closed posture | L |

## 12. ASSUMPTIONS

- The state root is derived from the clone's common git directory and is shared by every linked worktree, so a lease written by a lane in one worktree is visible to a dispatch started from another worktree of the same clone (the delivered identity resolution over `commonDir`).
- A worker's lane lease is written to that worker's clone state; two separate clones of one repository are separate state roots and are out of the single-flight guarantee's scope.
- The dispatch family is the only path allowed to acquire the `worktree` scope; the operator `queue claim` and the daemon keep `repo-exclusive`.
- The operator's declared paid balance and minimum per-lane balance are honest declarations until a per-lane spend read exists; the change never derives funding from `spend`.
- A lane's branch is local to the clone and readable from its worktree; the base branch is the branch the lane was provisioned against and is recorded on the lane record.
- The plan artifact is readable in the invoking checkout when the multi-repository refusal runs; when it is not, today's `queue.entry.unobserved` stands and no refusal is fabricated.
- Worktrees are the lane isolation mechanism; an operator who disables them keeps cap 1, because a higher cap with worktrees disabled is refused at configuration validation.
- The delivered commit-range gate ignores merge subjects under the repository's conventional configuration, so an append-only sync merge does not fail the gate (current-truth: `feature-quality-gates-and-pr.md`).
- The delivered check-run read can answer the pushed head's required checks within `lane.ci-wait`, whose default of 1 800 000 ms is above the owner's measured ~28-minute battery for this repository; a slower repository raises `lane.ci-wait`.
- A cross-repository change is a plan that declares `members[]`; a member ref is not a work item and is never a dispatch target.
- The five fixed-group packages are the lockstep changeset set, all minor.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|-----------|------|-------|
| Depends on | Delivered queue lease ledger and claim | Reused with three declared changes: the implemented scope set grows by `worktree`, the append target becomes per lane, and the fold groups per `(repository, ref)`; the atomicity, fence wait, stale takeover, and refusal pair production are unchanged |
| Depends on | TDR-0050 and TDR-0078 | Amended by TDR-0080: the lease scope and the per-repository renewal become per lane for the dispatch family |
| Depends on | Delivered lane record (TDR-0049) | Gains the additive `baseRef`; its identity, latest-wins read, and engine ownership are unchanged |
| Depends on | Delivered worktree foundation (GH-404) | The worktree path, provisioning, and the closeout sweep and safety predicate are reused per lane |
| Depends on | Delivered lane push (GH-416) | The synced-head and final pushes reuse `push <ref>` and its record; the non-force contract is what makes the sync a merge |
| Depends on | Delivered merge seam | The sync reuses its fixed-argv, one-attempt, conflicted-paths-with-abort discipline; the merge operation is append-only, not `refresh`'s rebase, and is a declared member of the seam's closed `MERGE_GIT_OPERATIONS` union. The seam's no-network contract and its scan are unchanged and stay green; the fetch is not added here |
| Depends on | Delivered push seam's house style | The new fetch seam follows the same fixed-argv, literal non-shell, one-attempt, bounded-remote-resolution, 60 000 ms shape; the push seam itself is unchanged |
| Depends on | Delivered commit-range gate | The post-sync re-run reuses the gate and its four verdicts |
| Depends on | Delivered `verify gates` check-run read | The CI-only head mode (`--head <sha>`) reuses the workflow and check-run read, skips the lifecycle and pull-request gates, and adds no verdict, reason, or failure class |
| Depends on | Delivered `merge.transaction-aborted` refusal | The sync merge's precondition refusal reuses the delivered identity rather than adding a row |
| Depends on | Delivered plan reader and member parser | The multi-repository detection is one bounded read plus the delivered parser, taken before the queue-entry lookup; an absent or unreadable plan keeps today's `queue.entry.unobserved` |
| Depends on | Delivered operator surfaces | The additive `behind` follows the `worktreePath` join and the additive-fact precedent |
| Depends on | TDR-0080 (new) | Required, authored within the change through `@decision-advisor`; it amends TDR-0050 DC-1…DC-3 and TDR-0078 and records the declared budget, the durable sync fact, the sync-before-PR history shape, the fetch seam, the worktree guard, and the multi-repository arm |
| Enables | The owner's parallel-delivery direction | A repository can deliver non-conflicting changes concurrently once the cap is raised |
| Blocks | Any later per-lane spend or cost-aware admission | The declared budget is the seam a measured budget would replace |
| Related | GH-405, GH-413, GH-378, GH-310, GH-406, GH-408 | Out of scope or already landed; §7.2 names each |

## 14. OPEN QUESTIONS

None. The owner's 2026-11-27 comments declare the requirements complete and assign the one amendment to this change; no blocking human question exists. The readings below were needed where the ticket's wording meets the delivered posture, and they are declared here rather than carried as questions:

- **"A lease per lane keyed by repository and work item"** meets a delivered ledger whose fold keeps one lease per repository and a declared-only `worktree` scope. Adopted reading: the dispatch family implements the `worktree` scope, the ledger is keyed per lane, and the fold is per `(repository, ref)`; the repository remains the contention domain and the cap is the only thing that admits a second lane (DEC-1, F-1).
- **"The maximum number of concurrent lanes the rail admits, and a minimum paid balance per live lane"** meets a `spend` read that reports zero cost. Adopted reading: both are declared policy, the balance is a third declared value, and the budget admits a lane only when the declared balance covers the floor times the lane count — absent balance with a positive floor fails closed; nothing derives from `spend` (DEC-3, F-3).
- **"Sync before the pull request"** meets a landed non-force push and a merge seam whose sync form is a rebase. Adopted reading: the sync is one bounded fetch plus one append-only merge (a rebase could not be pushed without force); it runs before the pull request is created; when it moved the head, the gate re-runs, the synced head is pushed, and CI is read through the CI-only head mode before the pull request exists; a conflict, gate failure, refused push, or red CI means no pull request, so `pr-open` cannot fire for a behind branch (DEC-5, F-5, Appendix C).
- **"CI is green on the pushed head"** meets a delivered `pr-open` arm that derives from the pull-request artifact and head parity, a merge path whose exact-head `ci-green` gate is the CI authority, and a `verify gates` that resolves an open pull request first and evaluates lifecycle and pull-request gates. Adopted reading: the CI-green read is a declared CI-only head mode of `verify gates` (`--head <sha>`, lifecycle and pull-request gates skipped) that needs no open pull request and returns the delivered `verify gates` verdict (`pass | fail | unknown`) together with the delivered CI outcome and reason tokens (`ci-green`, `ci-failed`, `ci-pending`, and the delivered unresolved causes) for the pushed synced head, from which the tail derives exactly one of `green`, `red`, `pending`, `unknown`; the tail confirms CI on that head and names a red or unconfirmed decision, and the lane never claims mergeability for it; the `pr-open` token stays an artifact fact and is never a mergeability claim; the merge gate remains the enforcement point; `sync` keeps its five-value answer and gains no CI member (DEC-5, F-5).
- **"No live lane has needed more than one sync iteration"** meets the absence of any sync fact today. Adopted reading: the sync command appends one durable record per invocation that fetched; admission reads the lane's own `dispatch.lane-sync` family once and a consumed iteration found in any of its records refuses a further lane (a later `up-to-date` record does not erase it); the delivered `dispatch.lane-push` record cannot carry it honestly because the sync precedes the push and its absence would be ambiguous (DEC-4, F-4). The phrase is read through ticket AC-4's "already used its one sync iteration": **one merge iteration**, bounded across the lane's whole life (DEC-11). It bounds merges, not fetches or answers, so a spent lane can still re-enter the tail: it fetches, tests, appends one `up-to-date` record and answers `up-to-date` when its branch contains the base, and refuses only when a merge would be needed (F-4, F-5).
- **The final evidence head.** The owner's sentence is read at the synced head: the CI read happens on the head the tail pushed after the sync, before `result=pr-open`. The final evidence head after `phase complete <ref> pr_creation` and the final `push <ref>` receives no second CI read; the merge path's exact-head `ci-green` gate remains the authority for the evidence head (DEC-5, F-5).
- **The budget's first lane.** The ticket words budget admission for "a second lane", but the arithmetic is the same rule at every count. Adopted reading: the budget applies from the first lane of an empty repository, where `live` is `0` and the required total is `floor × 1`; the "second lane" wording describes when a cap above 1 makes the condition visible (DEC-3, F-3).
- **An unreadable sync history at admission.** Adopted reading: it fails closed with the delivered `state.*` identity rather than treating "unreadable" as "no consumption", matching the budget's declared fail-closed posture and the ticket's condition that admission depends on the fact being known (DEC-4, F-4, NFR-9).
- **A cap above 1 with worktrees disabled.** Adopted reading: the combination is refused at configuration validation with the delivered `config.value.invalid` identity naming `lane.max-concurrent-lanes`, because two lanes would share one checkout; cap 1 with worktrees disabled keeps today's behaviour (DEC-13, DM-2).
- **The multi-repository plan read.** Adopted reading: the one bounded plan read precedes the queue-entry lookup, the plan must be readable in the invoking checkout, and an absent or unreadable plan keeps today's `queue.entry.unobserved` rather than fabricating a refusal (DEC-8, F-8).
- **`behind` on the `sync` answer.** Adopted reading: `behind` is an additive boolean on the `laneSync` answer object for every form, present when computable; `--check` reports the newest record's outcome plus `behind` and invents no outcome; the five-value answer set is unchanged and a sixth token is drift (DEC-14, F-5, DM-12).
- **The multi-repository amendment** meets a dispatch grammar that admits only `^[A-Z]+-\d+$`, a spawn title with the same grammar, one bound repository per composition, and a worktree path keyed by ref alone. Adopted reading: arm (b) — no worktree until a later change, refused by name — because arm (a) needs a per-member checkout, repository identity, base branch, worktree path, lease, and lane that the code does not have (DEC-8, Appendix E).

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | The dispatch family's lane lease implements the declared `worktree` scope, is appended under `queue.leases:<repository>#<work item>`, and folds one active lease per `(repository, ref)`; the operator `queue claim` and daemon keep `repo-exclusive`; admission of a second lane is the cap, decided inside the delivered atomic claim | Rejected: **keeping `repo-exclusive` and layering the cap on top** — the record would say repository-exclusive while two exist, and the projection would lie; **a per-ref lease with no scope change** — it leaves the declared scope unimplemented and hides the contract change; **per-repository counting with a shared key** — two lanes would share one append target. The repository stays the contention domain and the cap is the single admission authority, so cap 1 is exactly today. Consequence: `QUEUE_IMPLEMENTED_LEASE_SCOPES` grows by `worktree`, and the delivery lane's `leaseScope` reads `worktree` (declared in §8.5) | 2026-11-27 |
| DEC-2 | The cap is `lane.max-concurrent-lanes` (positive integer, default `1`), read once at composition like the delivered `lane.*` keys; an invalid value is `config.value.invalid` naming the key and refuses the dispatch. At a cap above 1 the bounded refusal detail appends `cap:<n>; live:<n>` and names the deterministic newest other-ref live lease (`acquiredAt`, then `leaseId`); a live `repo-exclusive` lease fills every slot; at cap 1 the detail is byte-identical to today's. A cap above 1 with `lane.disable-worktrees: true` fails closed at configuration validation with `config.value.invalid` naming `lane.max-concurrent-lanes` (DEC-13) | Rejected: **a `queue.*` key** — the cap is a lane-rail policy, and the `lane.*` family already carries rail settings; **a boolean "parallel" switch** — it cannot express the cap the ticket requires and would need a second number; **a hidden default above 1** — the ticket pins today's behaviour as the default. The name contains no "project" (ODR-0006) | 2026-11-27 |
| DEC-3 | The declared budget is `lane.max-concurrent-lanes` (the lane-count ceiling), `lane.min-paid-balance-per-lane` (default `0`), and `lane.paid-balance` (absent); admission requires `balance ≥ floor × (live + 1)` and fails closed when the floor is positive and the balance is absent; the rule applies from the first lane (`live` = 0, required total `floor × 1`); the refusal is `queue.budget-unmet` at exit 1 | Rejected: **deriving funding from `spend`** — it reports zero cost today, so any derivation would admit everything; **a single "max spend" number** — it cannot express a per-live-lane floor, and the ticket asks for both; **silently admitting when the balance is undeclared** — an unproven balance is not funding; **applying the budget only from the second lane** — the same rule must hold at every count, and an empty repository with an unfunded floor is not funded. The explicit statement that nothing derives from `spend`'s zero is part of the decision | 2026-11-27 |
| DEC-4 | The sync-iteration fact is one new append-only record kind, `dispatch.lane-sync`, keyed per work item, appended by the prompt-required `sync <ref>` on every default-form invocation that fetched and produced a record outcome (including `up-to-date`), read by admission through at most one bounded family read; one **merge** iteration per lane, and a second merging invocation refuses. An unreadable family fails admission closed with the delivered `state.*` identity, never as "no consumption" | Rejected: **overloading `dispatch.lane-push`** — its contract is one record per push with a verdict and a head, and the sync precedes the push, so absence would be ambiguous between "never synced" and "no push"; **the lane record** — engine-written, with a one-active/one-terminal invariant the session would break; **the pm-notes** — untyped prose the admission surface does not read; **deriving it from merge commits on the branch** — a local history read at admission that cannot distinguish a sync from a manual merge; **treating an unreadable family as empty** — it would admit a second lane on an unknown fact. One record kind is the declared growth, its read is bounded, and its failure mode is the delivered fail-closed `state.*` identity | 2026-11-27 |
| DEC-5 | The `pr_creation` tail is: one bounded fetch → behind test → (when behind and unspent) one append-only merge → post-sync commit-range gate → synced-head `push <ref>` → CI-only head read through `verify gates --head <sha>` within `lane.ci-wait` → @pr-manager creates/updates the pull request → URL note → `phase complete <ref> pr_creation` → `push <ref>` → post-final local behind re-check → report. The CI read is a declared mode of `verify gates` that skips lifecycle and pull-request gates and needs no open pull request, and `sync` gains no CI member. A conflict, a gate FAIL/ERROR, a refused push, a precondition refusal, and a red or unconfirmed CI each stop the tail with a named refusal and **no pull request**; a spent lane may re-enter and still fetches, answers `up-to-date` when the base is contained, and refuses only when a merge would be needed (DEC-11); `pr-open` stays an artifact fact and is never a mergeability claim | Rejected: **reusing `refresh`'s rebase** — a rebase cannot be pushed by the landed non-force push; **syncing after the pull request** — it reports a behind head first, the exact defect; **a CI read after the final evidence push only** — it leaves the pull request created on an unverified head; **a CI read built into `sync`** — it adds a sixth answer member or a verdict surface to a command whose five-value answer is declared, and the delivered `verify gates` already owns the CI read; **the full `verify gates` workflow before the pull request** — it needs an open pull request and evaluates gates that cannot pass at `pr_creation`; **adding a CI precondition to the engine's `pr-open` arm** — a new token or arm the ticket does not need, because creating the pull request only after the checks is the stronger and simpler guarantee. The conventional merge subject keeps the post-sync gate green | 2026-11-27 |
| DEC-6 | The `behind` fact is computed locally per lane from the lane's recorded worktree against the base head recorded by its last fetch (falling back to the lane record's `baseRef`'s local head), at most two bounded read-only local git invocations per lane, zero network calls; it is additive and optional on the three surfaces, and a stale local base under-reports | Rejected: **one bounded fetch on the query surfaces** — it breaks the declared no-network posture and adds a credential-dependent read to a read-only query; **a recorded head updated on every commit** — no writer exists on the lane's hot path; **a gateway/provider read** — a network dependency for an advisory fact. The sync tail fetches at the moment mergeability matters, and the indicator's staleness is disclosed by absence | 2026-11-27 |
| DEC-7 | Closeout is per lane: the closed-out work item's own worktree is resolved from its own lane record; its own merge is confirmed; its own logs are swept; the safety predicate is evaluated on its own post-sweep state; only then is its worktree removed and its branch deleted. No other lane's worktree, branch, logs, lease, or record is touched | The delivered removal already resolves one worktree per work item; the change makes the per-lane rule explicit and pinned, which is what the concurrency case needs. Rejected: **a repository-wide sweep** — it would remove a live lane's worktree; **removal keyed by the repository** — it cannot identify a lane | 2026-11-27 |
| DEC-8 | The multi-repository amendment is settled as arm (b): a work item whose plan declares two or more members has no worktree until a later change, and `dispatch <changeRef>` refuses it with `dispatch.multi-repository-unsupported` at exit 1, before any claim, spawn, resume, worktree, or record, detected by one bounded local plan read that precedes the queue-entry lookup; the plan must be readable in the invoking checkout, and an absent or unreadable plan keeps today's `queue.entry.unobserved`; the main checkout is never used for it; a member ref keeps the delivered input-grammar refusal | Arm (a) is not reachable: the dispatch grammar admits only `^[A-Z]+-\d+$`, the spawn title requires the same shape, the composition binds exactly one repository resolved from the invoking clone, and the worktree path is keyed by ref alone; a per-member lane would need a per-member checkout, repository identity, base branch, path, lease, and lane (Appendix E). Rejected: **a silent in-checkout lane** — it would violate the base-branch guarantee; **leaving it to `queue.entry.unobserved` when the plan is readable** — an obscurely named failure for a known, nameable condition; **reading the plan after the entry lookup** — the refusal could not name a condition whose bare-ref entry does not exist. The boundary is stated: a one-member member-declaring plan is not multi-repository and is left as delivered | 2026-11-27 |
| DEC-9 | A decision record is required and is an expected artifact of the plan: **TDR-0080**, authored through `@decision-advisor` within the change, amending TDR-0050 (DC-1…DC-3: the lease scope, the same-ref/other-ref verdicts, and the never-renew rule as they now apply to a lane lease) and TDR-0078 (the per-repository renewal becomes per lane), and recording the declared budget, the merge-bounded sync budget and re-entry, the durable sync fact, the sync-before-PR history shape, the new fetch seam and the merge seam's unchanged no-network contract, the worktree guard, and the multi-repository arm | Both records are the binding design of the delivered lease and admission, and this change moves their central identity (repository → lane) and adds a second history shape and a second session-side durable fact. Authoring it inside the change keeps authority, code, and record in one reviewable unit | 2026-11-27 |
| DEC-10 | The change's prose and its identifiers follow ODR-0006: prose says product, repository, member, work item, lane; Jaiship is the tool; no new code name, key, flag, schema field, or help text contains "project"; the existing identifiers are renamed by GH-408 | The owner restated the vocabulary on 2026-11-27; the four new keys and three rows are coined here and must comply now, not be renamed later | 2026-11-27 |
| DEC-11 | The one-sync-iteration budget bounds **merges**, not fetches or answers. A spent lane's default-form `sync <ref>` still performs the one bounded fetch and behind test; it appends one `up-to-date` record and answers `up-to-date` when the branch already contains the fetched base, and answers the answer-only `sync-budget-exhausted` (no merge, no record) only when a merge would be needed. A lane whose tail stopped downstream may therefore re-enter and reach the pull request once the work is corrected | The earlier reading refused before any act, which made a spent lane unable to re-enter after a gate `FAIL`, a refused push, or a red/pending/unknown CI, although its branch already contained the base — defeating ticket requirement 4 and AC-3 on the re-entry path. The budget's purpose is to bound merges, and one merge per lane remains the invariant. Rejected: **a pre-act refusal** — it deadlocks a corrected lane; **counting a fetch as an iteration** — it would spend the merge budget on a read; **removing the budget** — it would allow a second merge | 2026-11-27 |
| DEC-12 | The base fetch is a **new adapter seam** (`packages/adapters/src/git/fetch.ts`) in the push seam's house style, not an operation inside the merge seam. It carries the push seam's non-interactive and remote-name guards, fixed argv, one attempt, and a 60 000 ms default. The merge seam keeps its declared no-network contract, its scan stays green, and the append-only sync merge remains a member of `MERGE_GIT_OPERATIONS` (DEC-1, R4) | No `git fetch` exists in the typed stack today, and the merge seam's contract is pinned as network-free by its scan and by system truth; placing a fetch there would either break the pin or force an evasion. The push seam is the existing remote-act house style, and a sibling seam keeps each contract truthful. Rejected: **widening the merge seam** — it contradicts a delivered, scanned contract; **a fetch in the command layer** — it puts a remote act outside the adapter boundary; **a shell `git fetch`** — it breaks the no-shell invariant | 2026-11-27 |
| DEC-13 | A configuration with `lane.max-concurrent-lanes` above `1` and `lane.disable-worktrees: true` **fails closed at configuration validation** with the delivered `config.value.invalid` identity naming `lane.max-concurrent-lanes`. Cap 1 with worktrees disabled keeps today's behaviour | A cap above 1 with worktrees disabled admits two lanes into one checkout, a hazard this change would otherwise create; the combination is refused rather than declared as a residual. Rejected: **warning only** — a warning does not prevent the collision; **silently forcing the cap to 1** — it hides the operator's declaration; **a new refusal identity** — the delivered configuration identity names the key and is sufficient | 2026-11-27 |
| DEC-14 | `behind` is an additive boolean on the `laneSync` answer object for every `sync` form, present when computable. `sync <ref> --check` reports the newest record's outcome plus `behind` and invents no outcome; the five-value answer set is unchanged and a sixth token is drift | The post-final re-check must name "behind again" without a sixth answer token and without changing the outcome vocabulary. An additive boolean expresses the fact while the outcome remains the record's. Rejected: **a sixth `behind` answer token** — declared drift; **reusing `failed`** — it would claim a failure that did not occur; **a separate command or flag** — it duplicates a surface for one boolean | 2026-11-27 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|-----------|--------|
| Queue lease contracts | Updated — the implemented scope set grows by `worktree`, the per-lane append target and the per-lane fold identity, and the additive `behind` member on the lane payload |
| Lease domain (`queue-lease.ts`) | Updated — `foldActiveLeases` groups by `(repository, ref)`; the liveness, staleness, and takeover predicates are unchanged |
| Queue application (`app/queue.ts`) | Updated — the claim's scope and cap/ budget/ sync verdicts, the claim counter, the release, renewal, removal and admission predicates keyed per lane (including per-lane queue removal); the whole-store read and the fence are unchanged |
| Readiness and precedence | Updated — `repo-free` computes free lane slots (a live `repo-exclusive` lease fills them); `lease-held` and the pass's per-repository projection count the cap |
| Lanes fold | Updated — the lease join keys per lane instead of per repository; the `behind` join is ref-keyed and reads one lane-sync family when needed |
| Dispatch engine (`app/dispatch.ts`) | Updated — the lane claim passes `worktree`, the active lane record carries `baseRef`, and the multi-repository refusal runs before the claim |
| Dispatch operator view (`app/dispatch-lane-view.ts`) | Updated — the additive `behind` fact and its bounded lane-sync family plus local read posture |
| Dispatch contracts | Updated — the lane-sync payload and its closed outcome/cause vocabularies, the `behind` shape (operator payloads and the `sync` answer), the `baseRef` lane member, and the `sync` command answer |
| Error table | Updated — three new rows (`queue.budget-unmet`, `queue.sync-budget-exhausted`, `dispatch.multi-repository-unsupported`); the delivered `queue.lease-conflict` row is unchanged (identity, exit, category, summary, remediation), and capacity facts ride only in its bounded `detail` when the cap exceeds 1 |
| Prompt-required CLI composition | Updated — one new `sync <ref>` command (the thirtieth prompt-required command; GH-416 delivered twenty-nine with `push` last), its help page, reference page, coverage-inventory entry, and entrypoint restriction; every pinned prompt-required family count and tail moves with it (the pinning suites, the mounting fixtures, the alias baseline help cell, the doc-conformance truth rows, and the command reference/help coverage inventory) |
| Merge adapter (`src/git/merge.ts`) | Updated — one append-only sync **merge** operation in the seam's house style, declared as a member of the seam's closed `MERGE_GIT_OPERATIONS` union so the exported union stays the truth of everything the seam performs (recorded in TDR-0080); `refresh` itself is unchanged and unused by the sync; the seam's no-network contract and its scan stay green |
| Fetch adapter (`src/git/fetch.ts`) | New — the typed stack's first remote-read act: one bounded base fetch in the push seam's house style, with the push seam's non-interactive and remote-name guards, fixed argv, a literal non-shell child, one attempt, and a 60 000 ms default. The merge seam is not touched |
| `verify gates` command and contract | Updated — one declared CI-only head mode (`--head <sha>`) that reads the pushed head's required checks, needs no open pull request, skips the lifecycle and pull-request gates, and returns the delivered verdict (`pass | fail | unknown`) with the delivered CI outcome and reason tokens, from which the tail derives `green`, `red`, `pending`, `unknown`; no new verdict, reason, or failure class |
| Closeout domain | Updated — the per-lane removal rule and ordering, pinned for the concurrent case, plus per-lane queue removal |
| `lanes`, `board`, `dispatch status` | Updated — the additive optional `behind` on all three |
| `pm` agent definition and the built lifecycle prompt | Updated — the `pr_creation` step gains the sync sequence and the reporting rule; the five section markers are unchanged |
| Configuration layer | Updated — `lane.max-concurrent-lanes` (with the worktree guard), `lane.min-paid-balance-per-lane`, `lane.paid-balance`, `lane.ci-wait` (default 1 800 000 ms) |
| Error-table pinned statements and documented rows | Updated in the **delivery** phase that adds the three rows (plan phase 1), in the **same commit** — because the aggregate gate's error-table sync check fails an undocumented source entry: the table totals and the queue row set, the two-segment allowlist counts, the five count-bearing current-truth pages (`feature-ceremony-runner`, `feature-install-lifecycle`, `feature-metrics`, `feature-supervise`, and the conditionally pinned `feature-session-lifecycle-economics`), and `doc/spec/features/feature-result-contract.md`'s documented rows. The behavioural reconciliation of every other current-truth page stays with lifecycle phase 7 |
| Current-truth feature pages | Updated in phase 7 — the **behavioural** reconciliation only, since the count-bearing error-table statements and documented rows move with the rows in delivery (row above): the dispatch engine (lease, admission, lane record, operator surface, lane worktrees), the scheduling engine (lease fold, readiness, precedence, per-member lanes unchanged), closeout (per-lane removal and queue removal), quality-gates/PR (the `pr_creation` tail, the sync and the CI-only head mode), delivery lifecycle, merge-verify-deploy (the merge-time backstop and the network-free seam), peak pausing (renewal now per lane), the board, and the config layer; plus the reference pages for `sync`, `verify gates`, `lanes`, `board`, `dispatch` and the engine-first operations guide, `change-lifecycle.md`, and `AGENTS.md` |
| Decision records | New — TDR-0080, amending TDR-0050 and TDR-0078 |
| Changesets | Updated — standing lockstep invariant: five fixed-group packages, all minor, before the first gate run |

## 17. ACCEPTANCE CRITERIA

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F1-1 | **Given** the shipped default `lane.max-concurrent-lanes` of `1` and a live lane for work item A in a repository, **when** work item B of the same repository is dispatched, **then** the claim refuses exactly the delivered `queue.lease-conflict` at exit 1 with its delivered category, detail, and `conflict` projection (byte-identical; no capacity text), appends no lease, lane, attempt, or event, starts nothing, and the fold returns one active lease per repository (ticket AC-1, the cap-1 regression pin) | F-1, F-2, F-9, DM-1, DM-11, NFR-1 |
| AC-F1-2 | **Given** `lane.max-concurrent-lanes` at `2` and a live lane for work item A, **when** work item B of the same repository is dispatched and the budget and sync conditions allow it, **then** B's lane lease is claimed with the `worktree` scope under its own key, B's worktree is provisioned at its own path, and both lanes run concurrently in two worktrees while the main checkout stays on the base branch (ticket AC-1) | F-1, F-2, DM-1, DM-2 |
| AC-F1-3 | **Given** a live lane for work item A started from one worktree of a clone, **when** a second dispatch for A starts from another worktree of the same clone, **then** the claim is invoked exactly once and refuses `queue.single-flight` at exit 1 with `detail.holder` naming the live holder, starts no session, provisions no worktree, and appends nothing (ticket AC-2) | F-1, F-9, DM-1, NFR-2 |
| AC-F2-1 | **Given** `lane.max-concurrent-lanes` at `2` and `lane.disable-worktrees: true`, **when** configuration is validated, **then** it fails closed with the delivered `config.value.invalid` identity naming `lane.max-concurrent-lanes` and no lane is admitted; **and given** the same `disable-worktrees: true` with cap `1`, **then** today's behaviour is unchanged (the worktree guard) | F-2, F-9, DM-2, NFR-12 |
| AC-F2-2 | **Given** `lane.max-concurrent-lanes` at `2` and two live lanes of the repository, **when** a third work item is dispatched, **then** the delivered `queue.lease-conflict` at exit 1 carries the bounded detail `cap:2; live:2` and names the deterministic newest other-ref live lease (latest `acquiredAt`, then `leaseId`); **and given** a live `repo-exclusive` lease in the repository, **then** `live` reads the full cap and every slot is filled; **and given** cap 1, **then** no capacity text appears (the capacity rule) | F-2, DM-11, NFR-1 |
| AC-F3-1 | **Given** a positive `lane.min-paid-balance-per-lane` and either no declared `lane.paid-balance` or one below `floor × (live + 1)`, **when** a lane is otherwise admissible, **then** the claim refuses `queue.budget-unmet` at exit 1 naming the floor, the required total, and the declared balance (or its absence), appends nothing, and starts nothing; **and given** an empty repository (`live` = 0), **then** the same rule refuses the first lane when the balance is below `floor × 1` (ticket AC-4) | F-3, DM-3, DM-11 |
| AC-F4-1 | **Given** a live lane whose `dispatch.lane-sync` family records a consumed sync iteration in any of its records (including a case where a later `up-to-date` record follows the `synced` one), **when** a second lane is otherwise admissible, **then** the claim refuses `queue.sync-budget-exhausted` at exit 1 naming the live lane, reads at most one bounded lane-sync family (one prefix-scoped verified snapshot filtered in memory), appends nothing, and starts nothing; **and given** an unreadable family, **then** admission fails closed with the delivered `state.*` identity and admits no lane (ticket AC-4) | F-4, DM-4, NFR-2, NFR-5, NFR-9 |
| AC-F5-1 | **Given** a lane whose head does not contain the fetched base head at `pr_creation`, **when** the tail runs with an injected fetch/merge/push/check transport, **then** it performs one bounded fetch and one append-only merge, appends one `dispatch.lane-sync` record with outcome `synced` and iteration `1`, re-runs the post-sync commit-range gate, pushes the synced head, reads CI green through `verify gates --head <sha>` within `lane.ci-wait`, and creates the pull request only on that head, so the pull request is reported with a branch that contains the base tip (ticket AC-3) | F-5, DM-4, DM-5, DM-10, NFR-4 |
| AC-F5-2 | **Given** a sync that conflicts, a merge precondition that is unmet, a post-sync commit-range gate that returns `FAIL` or an unresolved `ERROR`, a refused synced-head push, and a red or unconfirmed CI, each in its own fixture, **when** the tail runs, **then** each stops with its own named refusal (conflicted paths, the delivered `merge.transaction-aborted` precondition, the gate verdict, the push cause, or the CI verdict), the merge is aborted on conflict and no merge is started on an unmet precondition, no pull request is created on the lane's behalf, and the agent definition and the lifecycle prompt name the refusal and never report the lane as a mergeable pull request (the two-surface pin, judged from observed evidence) (ticket AC-3) | F-5, DM-4, DM-5, NFR-5 |
| AC-F5-3 | **Given** a lane that is up to date, **when** its `pr_creation` tail runs, **then** the sync answers `up-to-date`, appends one `dispatch.lane-sync` record for the fetched invocation, consumes no iteration, performs no merge, adds no gate re-run and no pre-pull-request CI read, and the delivered GH-416 tail and the delivered `pr-open` outcome are otherwise unchanged (the no-regression arm of ticket AC-3) | F-5, NFR-1, NFR-4 |
| AC-F5-4 | **Given** a lane whose iteration is spent and whose tail previously stopped downstream — gate `FAIL` or unresolved `ERROR`, a refused synced-head push, or red/pending/unknown CI — **when** the corrected lane re-enters `sync <ref>` and its branch already contains the fetched base, **then** the invocation performs one bounded fetch and behind test, appends one `up-to-date` record, answers `up-to-date`, and the tail proceeds to the gate, push, CI-only head read and pull request; **and when** the branch is behind, **then** it answers `sync-budget-exhausted` with no merge and no record (the re-entry rule) | F-4, F-5, DM-4, NFR-5 |
| AC-F5-5 | **Given** a pushed synced head and no open pull request, **when** the tail invokes `verify gates --head <sha>`, **then** the declared CI-only head mode returns the delivered `verify gates` verdict (`pass`, `fail`, or `unknown`) together with the delivered CI outcome and reason tokens (`ci-green`, `ci-failed`, `ci-pending`, and the delivered unresolved causes) for that head, with no pull-request resolution and with the lifecycle and pull-request gates skipped, and the tail derives exactly one of `green`, `red`, `pending`, `unknown` from that read (`green` from `pass`; `red` from `fail` with `ci-failed`; `pending` from `ci-pending` at the bound; `unknown` from `unknown` or an unconfirmed read at the bound), adding no new contract verdict, reason, or failure class; **and** the `sync` answer still carries exactly its five outcome values and no CI member (the CI-only head read) | F-5, DM-10, NFR-4, NFR-12 |
| AC-F5-6 | **Given** the post-final `sync <ref> --check` after the evidence push, **when** the branch is behind the recorded base again, **then** the answer reports the newest record's outcome and `behind: true` without inventing a different outcome; **and when** the branch contains the base, **then** `behind: false`; **and** the answer set remains five values with no sixth token (ticket AC-3, the `behind` member) | F-5, DM-12, NFR-7 |
| AC-F6-1 | **Given** a lane with a recorded worktree and a recorded base head, **when** `dispatch status <ref>`, `lanes`, and `board` answer, **then** each carries the additive `behind` boolean computed within the delivered lane read plus the delivered park and lane-push reads, exactly one bounded lane-sync family read when a comparison base is needed, at most two bounded local read-only git invocations per lane, and zero network calls, with no fence, append, or deletion, and every delivered member and line byte-identical when the fact is absent (ticket AC-5) | F-6, DM-6, DM-7, NFR-6, NFR-7 |
| AC-F7-1 | **Given** two live lanes in one repository, **when** one lane's pull request is merged and closeout runs for that lane, **then** only that lane's worktree is removed — after its own merge is confirmed, after its own runner logs are swept, and after the safety predicate passes on its own post-sweep state — its branch is deleted, and the other lane's worktree, branch, logs, lease, and lane record are untouched (ticket AC-6) | F-7, DM-8, NFR-11 |
| AC-F8-1 | **Given** the plan artifact is readable in the invoking checkout and declares two or more distinct member repository keys, **when** `dispatch <changeRef>` runs, **then** it refuses `dispatch.multi-repository-unsupported` at exit 1 naming the work item and the member keys, after one bounded local plan read that precedes the queue-entry lookup, before any claim, spawn, resume, worktree, or record, and the main checkout is not used; **and given** an absent or unreadable plan, **then** today's `queue.entry.unobserved` stands; **and given** an unparseable or member-less plan, **then** the path is byte-identical to today (the amendment) | F-8, DM-9, DM-11 |
| AC-F9-1 | **Given** cap 1, a stale lane lease, a live lease on another work item, and an operator `queue claim`, **when** the delivered stale-takeover, release, park, renewal, `leaseHolder`, readiness (`repo-free`) and precedence paths run, **then** every outcome equals today's, the stale takeover carries its incident evidence, and a lockstep regression suite proves the equality | F-9, DM-1, NFR-1 |
| AC-F9-2 | **Given** the change's documentation reconciliation, **when** the pages are read, **then** the dispatch-engine, scheduling-engine, closeout, quality-gates/PR, delivery-lifecycle, merge-verify-deploy, peak-pausing, board, config-layer, operations-guide and command-reference pages state the lane lease, the cap and budget, the sync tail and its CI-only head read, the per-lane closeout and queue removal, the behind fact, the multi-repository refusal, the unchanged operator/daemon scope, and the amended decisions; **and** TDR-0080 is Proposed and amends TDR-0050 and TDR-0078 (DEC-9) | F-9, DEC-9 |
| AC-F9-3 | **Given** two live lanes of one repository (cap 2) and one landed lane, **when** closeout removes the landed lane's queue entry, **then** only that lane's entry is removed, a sibling live lane's lease neither blocks the removal nor is released by it, the two removal-time lease checks are evaluated per lane, and the sibling's worktree, branch, logs, lease, queue entry and lane record are untouched; **and given** cap 1, **then** the removal is byte-identical to today (ticket AC-6, per-lane queue removal) | F-9, DM-8, NFR-11 |

Ticket traceability: ticket AC-1 (cap 1 refuses exactly as today; cap 2 runs two lanes in two worktrees) → AC-F1-1 + AC-F1-2, with the capacity rule AC-F2-2 and the worktree guard AC-F2-1; ticket AC-2 (a second dispatch of a live work item from any worktree is refused and names the holder) → AC-F1-3; ticket AC-3 (a behind lane is synced and `pr-open` only with a mergeable branch, injected transport) → AC-F5-1 with AC-F5-2, AC-F5-3, AC-F5-4, AC-F5-5 and AC-F5-6; ticket AC-4 (no second lane when the budget cannot fund it, or a live lane used its one sync iteration) → AC-F3-1 + AC-F4-1; ticket AC-5 (`dispatch status` reports `behind`) → AC-F6-1; ticket AC-6 (closeout of one lane removes only that lane's worktree after its merge, and only its queue entry) → AC-F7-1 + AC-F9-3; the owner's amendment → AC-F8-1; the preserved delivered guarantees (a requirement of the ticket's first behaviour) → AC-F9-1 and AC-F9-2.

AC-F4-1 mapping note: ticket AC-4's "a live lane used its one sync iteration" is a statement about the lane's **whole life**, not about its newest record. AC-F4-1 therefore reads the lane's whole `dispatch.lane-sync` family for a consumed iteration (one bounded family read) and is satisfied by any record that carries `iteration`; a lane whose `synced` record is followed by an `up-to-date` record is still refused a second lane. Latest-wins remains the rule for the lane's current sync state only. An unreadable family is not "no consumption": it fails closed with the delivered `state.*` identity (F-4, DM-4, NFR-5, NFR-9, Appendix D).

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- Full 11-phase lifecycle on the change branch; commits through the commit primitive; gate evidence uses `TMPDIR=$PWD/tmp/tmpdir`; the pull request targets `main-tools` and stops open.
- The standing lockstep changeset (five fixed-group packages, all minor) is added before the first gate run.
- Tests affected by the change run while working; the full battery runs once, at the gate, and is not re-run for an edit that cannot change its result.
- Documentation moves in two steps, by design: the three refusal rows' pinned statements and documented rows (the error-table totals and the queue row set, the two-segment allowlist counts, the five count-bearing current-truth pages, and `doc/spec/features/feature-result-contract.md`'s documented rows) move in the **delivery** phase that adds the rows (plan phase 1), in the **same commit**, because the aggregate gate's error-table sync check fails an undocumented source entry; the behavioural reconciliation of every other current-truth page stays with lifecycle phase 7 (§16). AC-F9-2 judges the pages' **content**; this sequencing is the rollout obligation and is not part of that criterion.
- The fetch seam lands beside the merge seam and the merge seam's network-free scan runs green before the change lands; the no-shell invariant covers the new seam.
- The worktree guard lands with the cap key, so a cap above 1 cannot be configured while worktrees are disabled; the shipped default remains cap 1.
- The re-entry rule is exercised by the gate fixtures: one arm per downstream stop shows the corrected lane returning to the pull-request step after a fetch-and-test that appends `up-to-date`.
- TDR-0080 is authored through `@decision-advisor` within the change, ships `Proposed`, and the owner accepts or rejects it at the pull request.
- Shipped defaults land inert: `lane.max-concurrent-lanes` `1` reproduces today; the budget keys default to no floor; the `behind` fact is additive; `lane.ci-wait` defaults to 1 800 000 ms only on the sync path. Raising the cap is an operator act, not a delivery act, and a cap above 1 with worktrees disabled is refused.
- In-merge gate: the six ticket fixtures, the cap-1 lockstep regression, the atomic-admission interleaving, the capacity-text fixtures, the worktree guard, the conflict/precondition/gate/push/CI refusal arms, the re-entry arm per downstream stop, the CI-only head read, the per-lane closeout and queue-removal fixtures, and the multi-repository refusal gate the merge; the dispatch-engine and scheduling-engine test-spec coverage maps are reconciled in the same change.
- Post-merge, the owner's numbers are measured on a real pair and recorded in the delivering lane's pm-notes: added spend (expected up to 5–10 %) and wall-clock reduction (expected two to three times faster). They are observations, not gates, and a result outside the expectation is a follow-up input, not a failure of this change.
- No repository flip, no handover record, no merge-authority change.
- The declared budget lands in the `lane.*` rail family, not in the provider-profile configuration, so the provider-profiles page is unchanged; phase 7 records that placement.

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

None. Every record kind is append-only and shape-stable. The lease ledger's append target becomes per lane, but no existing record is rewritten, re-keyed, or moved; the delivered fold reads the same log and groups it per `(repository, ref)`, so a pre-change store with one lease per repository folds to the same one lease. The `dispatch.lane-sync` family starts empty: readers answer classified absence and fabricate nothing. The lane record gains `baseRef` additively; a pre-change record carries none, its `behind` fact is absent, and its tail reverts to the delivered branch convention. The four new configuration keys are additive with declared defaults; a configuration without them loads and behaves exactly as today. No seed data, backfill, or migration step exists.

## 20. PRIVACY / COMPLIANCE REVIEW

Not applicable. No personal data is introduced. The records carry work-item references, repository identities, branch names, base refs, full-hex SHAs, a closed outcome or cause token, a declared balance in minor units, and instants — all already present in delivered records or in the repository's own git state. The `behind` boolean and the CI-only head read carry no additional data beyond a head and a verdict already read today. A declared paid balance is an operator-declared configuration number, not customer data. Git's own failure text is classified inside the seam and never stored, so a remote URL, a user name in a URL, or a credential fragment cannot reach a record, an answer, a status fact, or the attempt evidence. The `sync` answer is redacted and bounded by the delivered serialization chokepoint.

## 21. SECURITY REVIEW HIGHLIGHTS

- The sync's fetch and merge and the two pushes run fixed argv through the delivered bounded, literal non-shell seams; the fetch is a new adapter seam in the push seam's house style with the same non-interactive and remote-name guards, and the static no-shell invariant's surface set covers it. No script path or shell is introduced.
- The sync never forces and never rewrites history: it is an append-only merge, and the push stays the landed non-force act. No force-capable variant is added anywhere, and the sync's own operation cannot name a ref other than the branch, the base, and the fetched head. The merge seam remains network-free and its scan stays green.
- The sync merge refuses before mutating unless HEAD is attached on the lane's change branch, the tree is clean, and no merge is in progress, using the delivered `merge.transaction-aborted` identity.
- The operator surfaces gain only bounded, read-only local git invocations against the lane's own worktree and a recorded base; they start no other process, open no socket, and write nothing.
- The CI-only head read (`verify gates --head <sha>`) skips lifecycle and pull-request gates, requires no open pull request, and adds no verdict, reason, or failure class; it reads the same provider checks the delivered command already reads.
- Admission refusals append nothing and start nothing; the cap and budget are decided under the store fence from a verified read, so a refused lane cannot leave a partial lease, worktree, or record; an unreadable lane-sync family fails closed with the delivered `state.*` identity.
- The multi-repository refusal runs before the claim and names only the work item and its declared member keys — no path, no credential, no provider payload.
- The behind comparison and the sync record carry identifiers and SHAs only; no raw git output is stored, and the lane's log sweep stays bounded and destination-verified.
- `security_impact: low`: one additional network read (the base fetch) through a new guarded seam and one additional local mutation (the append-only merge) on an existing credential boundary, with declared bounds, closed vocabularies, and named refusals.

## 22. MAINTENANCE & OPERATIONS IMPACT

- Raising the cap is an operator configuration act; the shipped default keeps a repository single-lane until the owner declares otherwise. The budget keys are the declared funding policy until a per-lane spend read exists.
- Operators diagnose a refused second lane from one declared identity and a bounded detail: the cap and its deterministic named holder and lease, the required and declared balance, or the live lane that consumed its sync iteration. No store inspection is needed.
- A lane that fell behind is visible before the merge (`behind`) and is synced by its own tail; the merge-time `merge.sync-required` remains the backstop for a base that moved after the fetch. A lane whose tail stopped downstream can re-enter: a spent lane still fetches and answers `up-to-date` when it contains the base, so the operator corrects the work and re-runs the tail rather than needing a second merge.
- The `dispatch.lane-sync` family grows by **one record per tail invocation that fetched and produced a record outcome, including `up-to-date`**, and by none for the answer-only `sync-budget-exhausted` refusal; it is bounded in size and never deleted by this change; retention follows the store's ledger discipline. Re-entry therefore adds at most one record per corrected attempt.
- A CI read that reaches its bound names `pending` or `unknown` and the operator raises `lane.ci-wait` before re-running the tail; the lane is not re-synced. The default of 1 800 000 ms is above the owner's measured ~28-minute battery for this repository.
- Stalled lanes still keep their worktrees until resumed or closed out; with the cap raised, several may accumulate per repository. `dispatch status`, `lanes` and `board` answer where each works, and closeout removes each on its own merge and then removes only that lane's queue entry.
- The dispatch-engine and scheduling-engine test-spec coverage maps gain the lane-lease, cap, budget, sync, behind, per-lane closeout, and multi-repository refusal classes so the offline battery remains the contract's proof surface.
- A change to the closed outcome, cause, or refusal vocabularies is a documented contract change for the listed surfaces, not a test detail.

## 23. GLOSSARY

| Term | Definition |
|------|------------|
| Product | One or more repositories planned and delivered as one (ODR-0006). |
| Repository | One git repository, a member of exactly one product (ODR-0006). |
| Member | A repository that belongs to a product; a multi-repository work item declares two or more. |
| Work item | A tracker item — the `workItemRef` — that a lane delivers. |
| Lane | One work item's delivery in one repository, resumable across dispatch attempts; a lane is never an attempt. |
| Lane lease | The `worktree`-scope lease the dispatch family claims for one lane, keyed by repository and work item. |
| `repo-exclusive` lease | The lease the operator `queue claim` and the daemon still acquire: at most one lane per repository for those paths. |
| Lane cap | `lane.max-concurrent-lanes`: the maximum number of concurrent lane leases a repository admits; shipped default `1`. |
| Declared budget | The declared funding policy: the lane cap, the minimum paid balance per live lane, and the operator-declared paid balance. |
| Sync iteration | One append-only merge of the base into a lane branch, at most one per lane; a fetch, an answer, and an `up-to-date` result consume none. |
| Sync re-entry | A corrected lane re-running the tail after a downstream stop; the spent-lane budget still permits the fetch and the behind test. |
| `dispatch.lane-sync` | The append-only record of one sync invocation that fetched and produced a record outcome: outcome, base ref and head, heads before and after, conflicted paths, the consumed iteration, and the instant. |
| CI-only head read | The `verify gates --head <sha>` mode: the delivered check-run read for one pushed head, with no open pull request and with the lifecycle and pull-request gates skipped. |
| Worktree guard | The configuration rule that a lane cap above 1 with `lane.disable-worktrees: true` is refused, naming `lane.max-concurrent-lanes`. |
| Sync-before-PR | The `pr_creation` sequence that fetches the base, tests and syncs the lane, gates and pushes the synced head, confirms CI, and only then creates the pull request. |
| Behind | The lane's branch does not contain the base head its last fetch recorded; an additive advisory fact, not a merge authority. |
| Per-lane closeout | Removal of one lane's worktree only after that lane's own merge is confirmed and its own logs are swept. |
| Multi-repository work item | A work item whose plan declares two or more member repositories; refused by name until a later change. |
| Base branch | The branch a lane is provisioned against and syncs with; recorded on the lane record. |

## 24. APPENDICES

### Appendix A — Code-truth basis for the declared mechanism

- The lease-scope set is `["repo-exclusive", "worktree"]` and the implemented set is `["repo-exclusive"]`; the record key is `queue.leases:<repository>`; the fold's latest record per repository governs. `worktree` is therefore a declared, unimplemented scope — the natural home for a lane lease (`packages/core/src/contracts/queue.ts`; `packages/core/src/domain/queue-lease.ts`, `foldActiveLeases`).
- Admission is decided inside the claim from the live lease under the fence, with `queue.single-flight` for a live same-ref lease under any holder and `queue.lease-conflict` for another ref; the dispatch holder is fixed and never renews; fence contention is a bounded wait (`packages/core/src/app/queue.ts`, `claimQueueLease`, `claimDispatchLease`; TDR-0050). The composition invokes the claim exactly once; the pre-claim predicate (`dispatchAdmissionRefusal`) is invoked by no production module and is not the production path.
- The state root is the clone's (the identity marker lives in the common git directory), so a lease written from one linked worktree is visible to a dispatch from another; per-work-item single flight across worktrees already holds once the lease is per lane (`resolveProductionRepository` over `commonDir`).
- Renewal finds the active lease by repository, then checks holder, ref, and the invocation's own last heartbeat; a per-lane fold requires the lookup to key on `(repository, ref)` so one lane's renewal cannot observe another's lease (`renewDispatchLease`; TDR-0078).
- Readiness `repo-free` takes the first lease of the entry's repository and reports satisfied when it is the entry's own, unsatisfied otherwise; precedence holds a lane on any live lease of the repository and projects at most one action per repository per pass. Both become "free lane slots" and "remaining capacity" (`queue-readiness.ts` `repoFreeCondition`; `queue-precedence.ts` the `liveLease` hold and step 13b).
- The lanes fold joins leases by repository (`queue-lanes.ts`, `leaseByRepository`), and the worktree path joins by `repository|ref`; the behind fact follows the same join shape.
- The dispatch run form admits only `^[A-Z]+-\d+$`; the spawn title requires the same shape; the prompt is parameterized by the ref; the composition binds exactly one repository, resolved from the invoking clone and the ref's queue entry (`packages/cli/src/commands/dispatch.ts`; `spawnTitleFor`; `dispatchComposition(…, repository, …)`; `resolveProductionRepository(schedulerKeyForRef(ref), …)`).
- A member ref `<changeRef>@<repoKey>` is a valid queue identity and the scheduling engine keys one entry and one lane per member; a member-declaring plan keys no bare-ref entry, and there is never a cross-repository lane (`parsePlanMembers`; `feature-scheduling-engine.md`; `canonicalQueueRef`).
- The plan-member read is one bounded local read plus the delivered parser, already composed for `queue add` (`packages/cli/src/production.ts`, `readPlanMembers`), and it precedes the queue-entry lookup at dispatch.
- The lane worktree path is `<worktree-root>/<checkout-basename>-<ref>` — keyed by ref alone — and provisioning is detached at the base tip (`laneWorktreePath`, `provisionLaneWorktree`). A lane HEAD is therefore attached onto its change branch before the sync merge, which is why the merge declares that precondition.
- The push is one non-force fast-forward act of `HEAD` to the change branch, so a rebased branch could not be pushed by it; the sync must be an append-only merge (TDR-0079; `packages/adapters/src/git/push.ts`). The push seam's house style — fixed argv, literal non-shell child, one attempt, bounded destination read, 60 000 ms default — is the shape the new fetch seam follows; the push seam itself is unchanged.
- The merge seam's `refresh` is a rebase with a conflicted-paths read and an abort; its contract (fixed argv, no shell, one attempt, conflicts as paths) is the discipline the sync merge reuses, while the operation itself is append-only (`packages/adapters/src/git/merge.ts`, `refresh`, `isContained`, `readBranchHead`). The seam declares no network and no remotes, and `tests/checks/merge-branch-read-scan.test.ts` asserts that no fetch exists on the merge path; the fetch is therefore a sibling adapter seam (`packages/adapters/src/git/fetch.ts`), not a member of this seam. The append-only sync operation is a declared member of the seam's closed `MERGE_GIT_OPERATIONS` union, so the exported union stays the truth of everything the seam performs; TDR-0080 records that membership.
- The commit-range gate lints the commits in `merge-base..HEAD`; the repository's conventional configuration ignores merge subjects, so an append-only sync merge does not fail the gate (current truth: `feature-quality-gates-and-pr.md`). The gate is invoked as a lane-run instruction by the agent definition and the lifecycle prompt; no typed invocation of it exists in the typed stack and none is added, because a dispatch-flow module naming a script path would break the static no-shell invariant (NFR-10).
- `dispatch status` reads one bounded lane family, one park family, and one lane-push family, in that order, and declares no network call and no process start; the additive `behind` read adds exactly one bounded lane-sync family read when a comparison base is needed and at most two local read-only git invocations per lane (`dispatch-lane-view.ts`, `readOperatorStatus`).
- `verify gates` today resolves an open pull request before its check-run read and evaluates lifecycle and pull-request gates; the CI-only head mode (`--head <sha>`) is the declared mode that skips both and answers the delivered verdict `pass | fail | unknown` with the delivered CI outcome and reason tokens (`ci-green`, `ci-failed`, `ci-pending`, and the delivered unresolved causes) for the named head, while `green`, `red`, `pending` and `unknown` are the tail's derived decision labels, not contract tokens (`packages/cli/src/commands/verify-gates.ts`; `packages/core/src/contracts/verify-gates.ts`).

### Appendix B — The per-lane ledger and the admission decision order

```
lease record            scope: worktree (dispatch lane) | repo-exclusive (queue claim, daemon)
append target           queue.leases:<repository>#<work-item>
fold                    one active lease per (repository, work-item); duplicate acquisition fails closed
contention domain       the repository; the cap is the admission authority

admission inside the claim fence (the claim is invoked exactly once):
  1. live lease on the requested work item, any holder  → queue.single-flight (names holder)
  2. live lane count >= cap, work item not live          → queue.lease-conflict
     (cap > 1: detail appends cap:<n>; live:<n>, names the newest other-ref live lease
      by acquiredAt then leaseId; a live repo-exclusive lease fills every slot)
  3. budget cannot fund a further lane (live = 0 counts)→ queue.budget-unmet
  4. a live lane consumed its sync iteration             → queue.sync-budget-exhausted
     (an unreadable lane-sync family fails closed with the delivered state.* identity)
  5. otherwise                                           → claim (acquired | renewed | taken-over)
refusals: pre-session, zero appends, zero spawns, zero worktrees
```

### Appendix C — The `pr_creation` tail

```
0. (delivered) phases 1..9 complete; the lane runs in its worktree
1. sync <ref>
     is the lane's merge iteration spent? (any record in the family records a consumed
     iteration) — this bounds merges, not fetches or answers
     one bounded fetch of the base through the fetch seam (remote resolved locally);
     fetched base head recorded
     behind test: base head contained in the lane head?
       yes → outcome up-to-date, append one dispatch.lane-sync record (no iteration, no merge)
             → continue (even when the iteration is spent: re-entry)
       no  → is the iteration spent?
               yes → answer sync-budget-exhausted (no merge, no record), STOP
               no  → one append-only merge of the base, after the preconditions
                     (attached HEAD on the change branch, clean tree, no merge in progress)
                     precondition unmet → merge.transaction-aborted, STOP (no PR)
                     conflict → paths named, merge aborted, outcome conflicted, STOP (no PR)
                     success  → outcome synced, iteration 1, append one record
     (gate, push and CI read below are lane-run instructions, not acts of sync)
2. when a merge happened: post-sync commit-range gate over the new range
     (the delivered lane-run gate instruction the agent definition and lifecycle prompt order,
      not an act of sync)
     PASS/SKIP → continue   FAIL/ERROR → STOP (no PR)
3. when a merge happened: push <ref> the synced head (non-force; GH-416 record)
     refusal → STOP (no PR)
      then one CI-only head read `verify gates --head <sha>` within lane.ci-wait
     green → continue   red | pending | unknown at the bound → STOP (no PR)
       (pending/unknown report names the bound and the remedy: raise lane.ci-wait,
        re-run the tail; the lane is not re-synced)
4. @pr-manager creates or updates the pull request on the checked head
5. the PM records the PR URL note; phase complete <ref> pr_creation
6. push <ref> the final head (non-force; GH-416 record)
7. local behind re-check against the fetched base head (no second fetch)
     `sync <ref> --check` reports the newest record's outcome plus behind and invents no outcome
     skipped when the tail recorded no base head; then it answers failed/unclassified,
     appends no record, and never guesses a base from the checkout
     behind again → iteration spent: name it, never claim mergeability (merge-time backstop)
8. final message: PR URL, push verdict, sync outcome, CI verdict; then STOP

re-entry: after a gate FAIL/ERROR, a refused push, or red/pending/unknown CI, a corrected
lane re-enters at step 1; a spent lane still fetches and answers up-to-date when its branch
contains the base, and is refused only when a merge would be needed

not reported as a mergeable pull request, ever: a behind lane, a conflicted sync,
an unmet merge precondition, a failed post-sync gate, a refused push, a red-or-unconfirmed CI
```

### Appendix D — The `dispatch.lane-sync` record and the folded evidence

```
dispatch.lane-sync  (delivery.dispatch.lane-sync.v1)   key: dispatch.lane-syncs:<ref>
  schema:      "delivery.dispatch.lane-sync.v1"
  ref:         <work-item reference>
  repository:  <normalized host/owner/name>
  branch:      <change branch>
  baseRef:     <base branch>
  baseHead:    <full-hex fetched base head>
  headBefore:  <full-hex lane head before the act>
  headAfter:   <full-hex lane head after a merge>     present iff outcome = synced
  outcome:     up-to-date | synced | conflicted | failed      (the RECORD set)
  paths:       [<conflicted path>…]                   present iff outcome = conflicted
  cause:       <closed cause token>                   present iff outcome = failed
  iteration:   1                                      present iff an iteration was consumed
  attemptId / sessionId                               present when the lane record was readable
  recordedAt:  <iso instant>

the ANSWER set adds one value that is NEVER recorded:
  sync-budget-exhausted    spent-lane refusal after the fetch and behind test; no merge,
                           no record, recorded: false
the ANSWER object also carries `behind` (boolean, present when computable) for every form;
`--check` reports the newest record's outcome plus `behind` and invents no outcome

folded attempt evidence, reserved ahead of the slice:
  sync:up-to-date | sync:synced | sync:conflicted | sync:failed
  plus sync-cause:<cause> on failed
  never folded: the answer-only sync-budget-exhausted refusal (no record exists for it)
budget: at most 9 reserved references of the 16-reference budget (5 delivered + 2 lane-push + ≤2 sync)
```

Bounded: identifiers, refs, and full-hex SHAs only; whole payload ≤ 512 UTF-8 bytes; append-only; one record for every default-form invocation that fetched and produced a record outcome, including `up-to-date`; latest-wins per work item answers the lane's **current sync state**; **consumption** is decided by any record in the family that carries `iteration` (one bounded family read), so a later `up-to-date` record never hides an earlier consumed iteration; an unreadable family fails closed with the delivered `state.*` identity. No stderr, remote URL, diff, prompt, transcript, credential, or provider payload.

### Appendix E — The multi-repository amendment: evidence and the chosen arm

| Question | Code truth | Consequence |
|---|---|---|
| Can `dispatch` accept a member ref (`<changeRef>@<repoKey>`)? | The run form requires `^[A-Z]+-\d+$` and refuses anything else with `input.value.rejected`; the deterministic spawn title requires the same grammar | No. A member ref never reaches a claim |
| Can the composition run in a member's repository? | The composition binds one `repository` resolved from the invoking clone and the ref's queue entry; the worktree path is `<worktree-root>/<checkout-basename>-<ref>` derived from that checkout | No. There is no per-member checkout, base branch, or path |
| Does the queue create a bare-ref entry for a member-declaring plan? | `queue add <changeRef>` creates one entry per declared member keyed `<changeRef>@<repoKey>`; no entry is keyed by the bare ref; there is never a cross-repository lane | No. A bare-ref dispatch of a member-declaring plan has no entry, so it fails obscurely today (`queue.entry.unobserved`) |
| Is a member list resolvable at admission? | One bounded local plan read plus the delivered parser exists in the queue composition and is not wired into dispatch; when wired it runs before the queue-entry lookup | Yes, with one bounded read — which is what the named refusal uses; an absent or unreadable plan keeps `queue.entry.unobserved` |

**Chosen arm: (b).** A multi-repository work item (a plan declaring two or more distinct member repository keys) has no worktree until a later change, and `dispatch` refuses it with `dispatch.multi-repository-unsupported` at exit 1, naming the work item and its member keys, before any claim, spawn, resume, worktree, or record. The main checkout stays on the base branch. Arm (a) — one worktree per member — needs a per-member checkout, repository identity, base branch, worktree path, lease, and lane record, and a dispatch grammar that admits member refs: a larger change than this ticket. The boundary is stated: a one-member member-declaring plan is not multi-repository and is left as delivered.

### Appendix F — The ticket's six acceptance criteria mapped

| Ticket criterion | Spec criterion |
|---|---|
| Cap 1 refuses a second dispatch exactly as today; cap 2 runs two lanes in two worktrees | AC-F1-1, AC-F1-2, AC-F2-1, AC-F2-2 |
| A second dispatch of a live work item, from any worktree, is refused and names the holder | AC-F1-3 |
| A behind lane is synced; `pr-open` only with a mergeable branch (injected transport) | AC-F5-1, AC-F5-2, AC-F5-3, AC-F5-4, AC-F5-5, AC-F5-6 |
| No second lane when the budget cannot fund it, or a live lane used its one sync iteration | AC-F3-1, AC-F4-1 |
| `dispatch status` reports `behind` | AC-F6-1 |
| Closeout of one lane removes only that lane's worktree after its merge; only that lane's queue entry | AC-F7-1, AC-F9-3 |
| (the owner's amendment) | AC-F8-1 |
| (the preserved delivered guarantees) | AC-F9-1, AC-F9-2 |

### Appendix G — Definition of Done

- All six ticket acceptance criteria are met by their named fixtures, and the amendment is refused by name (§17, Appendix F).
- Cap 1 reproduces the delivered refusal identities, exits, readiness, precedence, release, park, renewal, and `leaseHolder` outcomes; the lockstep regression suite is green.
- The atomic claim decides the cap, budget, and sync-iteration verdicts under the fence, proven by a deterministic two-invocation interleaving; the claim is invoked exactly once per dispatch.
- The `pr_creation` tail performs one bounded fetch, syncs only when behind and unspent, re-runs the gate only after a sync, pushes the synced head only after a sync, reads CI through the CI-only head mode (`verify gates --head <sha>`) within `lane.ci-wait`, and creates no pull request on any refusal; a corrected lane re-enters and reaches the pull request, and a spent lane fetches and answers `up-to-date` when the base is contained.
- Merge preconditions (attached HEAD on the change branch, clean tree, no merge in progress) are enforced with the delivered `merge.transaction-aborted` identity.
- Closeout removes only the closed-out lane's worktree, after its own merge and its own sweep, and removes only that lane's queue entry, with the other lane's state untouched.
- `behind` is present on all three operator surfaces and on the `sync` answer when computable, and absent (byte-identical) otherwise.
- A cap above 1 with `lane.disable-worktrees: true` is refused at configuration validation naming `lane.max-concurrent-lanes`; cap 1 with worktrees disabled is unchanged.
- Every declared growth landed: the `worktree` scope for the lane claim, the per-lane ledger key and fold, `dispatch.lane-sync`, `sync:<outcome>`/`sync-cause:<cause>`, the three refusal rows, the four `lane.*` keys, the additive `baseRef`, `behind` and `sync`-answer `behind` members, the new fetch seam, the CI-only head mode, and the thirtieth prompt-required command with every pinned prompt-required count and tail moved (the pinning suites, the mounting fixtures, the alias baseline help cell, the doc-conformance truth rows, and the command reference/help coverage inventory) — each pinned by a test.
- TDR-0080 is authored, `Proposed`, and amends TDR-0050 and TDR-0078; the current-truth pages are reconciled; the lockstep changeset landed before the first gate run.
- No force push, no history rewrite, no new result token, no derivation arm, no "project" identifier.

### Appendix H — Capability to acceptance-criterion matrix

| Capability | Acceptance criteria |
|---|---|
| F-1 (lane lease) | AC-F1-1, AC-F1-2, AC-F1-3 |
| F-2 (cap and admission) | AC-F1-1, AC-F1-2, AC-F2-1, AC-F2-2 |
| F-3 (declared budget) | AC-F3-1 |
| F-4 (sync-iteration fact) | AC-F4-1, AC-F5-4 |
| F-5 (sync before the pull request) | AC-F5-1, AC-F5-2, AC-F5-3, AC-F5-4, AC-F5-5, AC-F5-6 |
| F-6 (behind indicator) | AC-F6-1 |
| F-7 (per-lane closeout) | AC-F7-1 |
| F-8 (multi-repository refusal) | AC-F8-1 |
| F-9 (preserved delivered guarantees) | AC-F1-1, AC-F1-3, AC-F9-1, AC-F9-2, AC-F9-3 |

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-11-27 | @spec-writer (DeepSeek V4.1 Flash 1017) | Initial specification from ticket GH-412 (body plus the three owner comments of 2026-11-27: the multi-repository amendment, the delivery brief, and the ODR-0006 vocabulary restatement), the change's pm-notes intake, the current-truth feature pages, TDR-0050/TDR-0078/TDR-0049/TDR-0076/TDR-0079/ODR-0006, and the code truth read directly (queue lease contracts and fold, the atomic claim, the lane record and worktree plan, the dispatch grammar and composition, the merge and push seams, the closeout removal, and the operator views) |
| 1.1 | 2026-11-27 | @spec-writer (DeepSeek V4.1 Flash 1017) | Consistency pass from PM validation, no scope or design change. (1) The sync vocabularies are split and named: the record outcome set is `up-to-date | synced | conflicted | failed`, the answer set adds the answer-only `sync-budget-exhausted` which appends no record, and the `sync:<outcome>` fold draws only from a record — stated in F-4, §8.1, DM-4, DM-5, §10, DEC-5 and Appendix D, with the command refusal distinguished from the admission row `queue.sync-budget-exhausted`. (2) Cap-1 payload stability is made true: the delivered `queue.lease-conflict` row, detail, and `conflict` projection are unchanged, and `cap`/`live` capacity text is emitted only when the cap exceeds 1 — stated in F-2, DM-11, §8.5, NFR-1, §4.1, §16 and AC-F1-1. (3) The per-lane lease read names its delivered mechanism: one verified snapshot read classified by the delivered `queue.leases:` prefix and filtered to the repository by the record's own `repository` member, with no new primitive, per-key loop, or second read — stated in F-1, DM-1 and NFR-2. (4) The prompt-required surface growth is declared: `sync` is the thirtieth command (twenty-nine after GH-416) and every pinned prompt-required count and tail moves with it — stated in §4.1, §7.1, §16 and Appendix G |
| 1.2 | 2026-11-27 | @spec-writer (DeepSeek V4.1 Flash 1017) | Consistency corrections from the implementation plan's findings; DEC-1..DEC-10 and ticket scope unchanged. PM rulings applied: **R2 (I-13)** consumption is decided by any record in the lane's `dispatch.lane-sync` family that records a consumed iteration, one bounded family read, because NFR-5 bounds the iteration across the lane's whole life and a later `up-to-date` record must not hide an earlier one — F-4, §8.2, DM-4, AC-F4-1 with its mapping note, Appendix D. **R3 (I-15)** the iteration budget is consulted before any act on the lane's own recorded history (no fetch, no merge), with `--check` still available because it merges nothing — F-4, §8.1, DM-5, NFR-5, Appendix C. **R7 (I-1/I-2)** the three refusal rows' pinned statements and documented rows (error-table totals and queue row set, allowlist counts, the five count-bearing pages, `feature-result-contract.md`'s documented rows) move in the delivery phase that adds the rows, in the same commit, while behavioural reconciliation stays with lifecycle phase 7 — §16, §18, AC-F9-2. **R9 (I-12)** `sync --check` with no recorded base head answers `failed`/`unclassified` in the five-value set, appends no record, and guesses no base; the tail skips the re-check when it recorded no base head — F-5, §8.1, Appendix C. **R1 (I-11)** the commit-range gate is a lane-run instruction ordered by the two product surfaces, not a typed port inside `sync`; the typed parts delivered are the `sync` command and the bounded CI read, and a typed gate act needs a spec amendment — F-5, Appendix A/C. **R4 (I-4)** the append-only sync operation is a declared member of the seam's closed `MERGE_GIT_OPERATIONS` union, recorded in TDR-0080 — §13, §16, Appendix A |
| 1.3 | 2026-11-27 | @spec-writer (DeepSeek V4.1 Flash 1017) | Definition of Ready iteration 1 remediation (readiness-iter-1.md, findings 1-5, 8-12, 14-20, 24, 25); ticket scope and every existing ID unchanged. PM rulings R11-R24 applied: **R11 (finding 1)** the one-iteration budget bounds merges, not fetches or answers — a spent lane fetches, tests, appends one `up-to-date` record and answers `up-to-date` when the base is contained, and answers `sync-budget-exhausted` only when a merge would be needed, with a re-entry rule after each downstream stop and AC-F5-4 — F-3, F-4, F-5, DM-4, DM-5, NFR-5, §8.1, §8.2, §10, §14, Appendix C, Appendix D, DEC-11. **R12 (finding 2)** the CI-green read is the declared CI-only head mode `verify gates --head <sha>` (lifecycle and pull-request gates skipped), with sync, gate, push, CI-only head read, pull request order, and no CI member on `sync` — F-5, §8.1, §13, §16, AC-F5-5, DEC-5. **R13 (finding 3)** the fetch is a new adapter seam (`packages/adapters/src/git/fetch.ts`) in the push seam's house style; the merge seam keeps its no-network contract and scan, and the append-only merge stays a `MERGE_GIT_OPERATIONS` member — §1, §2.1, §13, §16, Appendix A, DEC-12. **R14 (finding 4)** the in-fence truth: the claim is invoked exactly once and the pre-claim predicate is not the production path — §2.1, Appendix A, AC-F1-3. **R15 (finding 5)** the behind posture adds one lane-sync family read and at most two local git invocations per lane — F-6, DM-7, NFR-6, AC-F6-1. **R16 (finding 8)** per-lane queue removal — F-9, DM-8, AC-F9-3. **R17 (finding 9)** additive `behind` on the `sync` answer for every form, no sixth token — §8.1, DM-12, AC-F5-6, DEC-14. **R18 (finding 10)** a cap above 1 with worktrees disabled fails closed at configuration validation — F-2, DM-2, AC-F2-1, RSK-1, DEC-13. **R19 (finding 11)** `lane.ci-wait` default 1 800 000 ms with the operator remedy — F-5, DM-10, RSK-6, §22. **R20 (finding 12)** capacity detail rule, deterministic holder/lease, and `live` semantics — F-2, AC-F2-2. **R21 (findings 14-20)** §22 record count, lane-sync read mechanism, fail-closed unreadable family, budget from the first lane, sync merge preconditions with `merge.transaction-aborted`, plan read before the entry lookup, and the final-evidence-head and one-iteration readings — F-3, F-4, F-5, F-8, DM-2, DM-9, NFR-9, §14, §22, DEC-3, DEC-4. **R22 (findings 6, 21, 22)** carried only as spec-visible consequences; no spec change beyond the above. **R24 (finding 24)** AC-F9-2's process clauses moved to §18 and AC-F5-2 restated as the two-surface pin. **Finding 25** says the agent definition and the lifecycle prompt instead of product surfaces. New ACs AC-F2-1, AC-F2-2, AC-F5-4, AC-F5-5, AC-F5-6, AC-F9-3; new decisions DEC-11..DEC-14; new risks RSK-13..RSK-15 |
| 1.4 | 2026-11-28 | @spec-writer (DeepSeek V4.1 Flash 1017) | PM ruling R25 applied, vocabulary correction with no scope, criterion, decision or ticket-mapping change: the CI-only head mode returns the delivered `verify gates` verdict (`pass | fail | unknown`) together with the delivered CI outcome and reason tokens (`ci-green`, `ci-failed`, `ci-pending`, and the delivered unresolved causes), and `green`, `red`, `pending` and `unknown` are the tail's four derived decision labels rather than delivered contract tokens — corrected in the external-dependency bullet, F-5, §7.1, §7.2, the §8.1 table row and `--head` contract, §14, §16, AC-F5-5 and Appendix A; no new verdict, reason or failure class is added, and `sync` keeps its five-value answer with no CI member |

---

## AUTHORING GUIDELINES

- Sources: ticket GH-412 (body plus owner comments 7210264518, 7211106375, and 7211251150), the change's pm-notes (intake, milestone, scope reading, the multi-repository settlement, the delivery notes, the doc-risk inventory), the current-truth dispatch-engine, scheduling-engine, closeout, quality-gates/PR, delivery-lifecycle, merge-verify-deploy, peak-pausing, board, and config-layer pages, the delivered queue/dispatch/operator/merge/push/closeout contracts, TDR-0050, TDR-0078, TDR-0049, TDR-0076, TDR-0079, ODR-0006, and the code truth cited in Appendix A.
- Current-state writing throughout: delivered behaviour and declared behaviour are stated; the two motivating defects (a serialised repository and a behind branch discovered at merge time) appear as the KPI baseline, not as build-to-build history.
- Mechanism declaration was delegated to this spec from code truth: the lane lease and fold (DEC-1), the cap key (DEC-2), the declared budget (DEC-3), the durable sync fact (DEC-4), the sync-before-PR tail and its history shape (DEC-5), the behind indicator and its read posture (DEC-6), the per-lane closeout rule (DEC-7), the multi-repository arm (DEC-8), the decision-record requirement (DEC-9), the vocabulary (DEC-10), the merge-bounded budget and re-entry (DEC-11), the separate fetch seam (DEC-12), the worktree guard (DEC-13), and the `sync`-answer `behind` member (DEC-14) each state the rejected alternatives and rest on a delivered seam.
- The owner's amendment is settled with code evidence (Appendix E), not deferred; the ticket's six acceptance criteria are kept verbatim in meaning and mapped one-to-one in §17 and Appendix F; the one spec-decomposed criterion (AC-F9-2) comes from the change's own doc-impact obligation.
- Vocabulary is ODR-0006 throughout: product, repository, member, work item, lane; no new identifier contains "project".
- No implementation tasks, file paths as instructions, or code-level steps: components and seams are named by their delivered behaviour and contract names; fixture mechanics belong to the test plan.

## VALIDATION CHECKLIST

- [x] `change.ref` matches provided `workItemRef` (GH-412)
- [x] `owners` has at least one entry
- [x] `status` is "Proposed"
- [x] `change.milestone` equals the tracker milestone title verbatim ("M4: Jaiship-native delivery") and the pm-notes `milestone`
- [x] `links.issue` is `https://github.com/juliusz-cwiakalski/agentic-delivery-os/issues/412`
- [x] All sections present in order (1–25 + guidelines + checklist)
- [x] ID prefixes consistent and unique (F-1..F-9, DM-1..DM-12, NFR-1..NFR-12, RSK-1..RSK-15, DEC-1..DEC-14, G-1..G-8, NG-1..NG-13, AC-F1-*, AC-F2-*, AC-F3-*, AC-F4-*, AC-F5-*, AC-F6-*, AC-F7-*, AC-F8-*, AC-F9-*)
- [x] Acceptance criteria reference at least one F-/DM-/NFR-/DEC- ID and use Given/When/Then
- [x] Every ticket acceptance criterion and required behaviour is traceable (§17 traceability line, Appendix F)
- [x] NFRs include measurable values
- [x] Risks include Impact & Probability and a residual
- [x] No implementation details in the body (no step-by-step tasks; symbols and delivered contracts only)
- [x] No content duplicated verbatim from linked docs beyond the owner-directed vocabulary and ticket criteria required verbatim
- [x] Open questions empty; the adopted readings are declared in §14
- [x] Declared growth limited to the implemented `worktree` scope, one record kind, two evidence references, three refusal rows, four configuration keys, one new fetch seam, one declared CI-only head mode, the additive `behind` members (three surfaces plus the `sync` answer), and the thirtieth prompt-required command with every pinned prompt-required count and tail moved, each justified (§15, §8.3, §7.1, §16, Appendix G)
