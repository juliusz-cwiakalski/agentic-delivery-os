---
id: chg-GH-412-test-plan
status: Updated
version: 1.8
created: 2026-11-27
last_updated: 2026-11-29
owners: ["Juliusz Ćwiąkalski"]
service: "the dispatch engine's lane lease and admission (a per-lane lease, the per-repository lane cap, the declared budget, the durable sync-iteration fact), the `pr_creation` tail's sync-before-pull-request sequence, per-lane closeout removal, and the three lane operator surfaces (`lanes`, `board`, `dispatch status`)"
labels: [change, m4, dispatch, queue, lease, concurrency, closeout, cli, config]
version_impact: minor
summary: "Verification map for parallel lanes: the `worktree`-scope lane lease appended per lane and folded per (repository, work item); the per-repository cap with admission decided inside the delivered atomic claim (cap 1 byte-identical to today, cap 2 admitting two lanes in two worktrees), its deterministic capacity detail above cap 1, and the fail-closed worktree guard; per-work-item single flight across the worktrees of one clone; the declared budget's fail-closed arithmetic and `queue.budget-unmet`; the durable `dispatch.lane-sync` record, its merge-bounded one-iteration budget with re-entry after a downstream stop, the answer-only `sync-budget-exhausted`, the admission row `queue.sync-budget-exhausted`, and the fail-closed unreadable family; the `pr_creation` tail's one bounded fetch through the new fetch seam, behind test, append-only merge with its three preconditions, post-sync commit-range gate (a lane-run instruction, not a typed port), synced-head push and CI read through the declared CI-only head mode `verify gates <ref> --head <sha>`, with no pull request on any refusal; the additive `behind` fact on three surfaces and on the `sync` answer from at most two bounded local reads, the additive `consumed` boolean on the `sync` answer, computed from the one bounded family read and keyed on by the tail's evidence sequence, and the `conflicted` record's additive integer `pathsTotal` beside its sorted whole-path prefix, echoed by the `sync` answer; per-lane closeout removal and per-lane queue removal; the `dispatch.multi-repository-unsupported` refusal after a plan read that precedes the entry lookup; the preserved cap-1 lease, readiness, precedence, release, park and renewal outcomes; the three new error-table rows; the no-shell invariant over the `sync` command, the fetch seam and both pushes, with the sync merge proven by the merge seam's own scans; the reserved-word scan over every identifier the change coins; the thirtieth prompt-required command with every pinned count and tail moved; the reconciliation of the named current-truth pages and TDR-0080; and the lockstep changeset. Every arm is offline: injected transports and clocks, temporary real git repositories for the argv-determinism suites and a local bare repository as the only 'remote' (a path, never a URL), never a network call."
links:
  change_spec: ./chg-GH-412-spec.md   # revision 1.9 (19 acceptance criteria)
  implementation_plan: ./chg-GH-412-plan.yaml
  testing_strategy: ../../../../.ai/rules/testing-strategy.md
---

# Test Plan - M4-S41: Parallel lanes - a lease per lane, a cap per repository, admission, sync before the pull request (M4)

## 1. Scope and Objectives

This plan protects the behaviour the ticket names, in the order the change makes it load-bearing. First, the repository stops being a whole-repository lock: the dispatch family claims a `worktree`-scope lease keyed by repository and work item, the ledger is appended per lane, and the fold keeps one active lease per `(repository, work item)` while the repository stays the contention domain and the cap is the one admission authority. Second, a second lane is admitted only when the cap allows it, the declared budget funds it, and no live lane has already consumed its one sync iteration - all three verdicts decided inside the delivered atomic claim, from facts read under the fence, with every refusal pre-session, and with the capacity detail (`cap:<n>; live:<n>`) appearing only above cap 1. Third, a lane that has fallen behind is synced before it reports a pull request: one bounded fetch through a new fetch seam, a local behind test, one append-only merge, the post-sync commit-range gate, the synced-head push, and a CI read on the pushed head through the declared CI-only head mode of `verify gates` (`<ref> --head <sha>`), with no pull request on a conflict, a gate failure, a refused push, or a red or unconfirmed CI. One rule governs that evidence sequence: the gate, the synced-head push and the CI read run whenever `sync` answers that the lane's `dispatch.lane-sync` family records a consumed iteration (the additive `consumed` boolean) and no pull request exists yet - after a merge and on every re-entry - while a lane that has never synced and is up to date keeps today's tail. Because the budget bounds merges and not fetches or answers, a lane whose tail stopped downstream can re-enter and reach the pull request again. Fourth, closeout removes one lane's worktree and queue entry and never another's. Fifth, `dispatch status`, `lanes` and `board` answer `behind` from bounded local reads with no network call. Sixth, a multi-repository work item is refused by name rather than started obscurely or in the main checkout.

The integrity risks this plan is built against are the ones where a plausible implementation is silently wrong: a cap verdict decided outside the fence, so two concurrent claims both pass and a repository runs past its cap; a cap-1 refusal that gains capacity text and moves a delivered error detail consumers already parse, or a capacity-bearing refusal that names a non-deterministic holder; a worktree configuration that admits two lanes into one checkout; admission that counts the ledger per repository but keys it per lane, so a second lane is refused by a fold that no longer sees the first; a budget that silently admits an unproven balance or derives funding from `spend`'s zero; a sync-iteration budget applied to the fetch, which deadlocks a corrected lane after a downstream stop; a sync implemented as `refresh`'s rebase, which the landed non-force push could never push; a sync that runs after the pull request exists and thus reports a head that cannot merge - the exact defect the change exists to close; a CI read bound to a surface the lane cannot invoke before a pull request exists; a fetch smuggled into the merge seam, whose no-network contract is scanned; a conflicted merge or an unmet precondition left half-applied; a closeout that sweeps or removes another live lane's worktree or logs, or that a sibling's live lease blocks from removing a landed lane's queue entry; a `behind` query that borrows a network read or an unbounded scan from a read-only operator surface; a multi-repository refusal that misfires on a plan read failure and refuses a single-repository work item, or that is looked up after the entry read and so cannot name its condition; and a thirtieth prompt-required command whose pinned counts and tails are re-pinned inconsistently across the pinning suites, the mounting fixtures, the alias baseline, the doc-conformance phrase rows and the coverage inventory.

The plan is a verification map, not an execution claim: nothing here was run against a new implementation at authoring time, and phase ownership belongs to `chg-GH-412-plan.yaml`, which is revised separately and re-declares it. All nineteen acceptance criteria (AC-F1-1, AC-F1-2, AC-F1-3, AC-F2-1, AC-F2-2, AC-F3-1, AC-F4-1, AC-F5-1, AC-F5-2, AC-F5-3, AC-F5-4, AC-F5-5, AC-F5-6, AC-F6-1, AC-F7-1, AC-F8-1, AC-F9-1, AC-F9-2, AC-F9-3) are covered by at least one named case; the ticket's six acceptance criteria and the owner's amendment each have their own row in §3.1 and their own fixture arms. There are no TODO rows and no orphan cases: two cases trace to a declared obligation rather than to an `AC-` id and are labelled as such - `TC-RELGATE-001` (the changeset, spec §18 and Appendix G) and `TC-VOCAB-001` (the ODR-0006 vocabulary rule, DEC-10 and NG-9). One accepted coverage boundary (CB-1) and three declared residuals (R-1, R-3, R-4, with R-2 recorded as closed by the worktree guard) are stated in §8.3; seventeen test-plan readings (TP-R1..TP-R17) record the choices this plan had to make where the spec leaves a mechanism to the fixtures - including that the post-sync gate is a lane-run instruction and not a typed port (TP-R7), that `sync <ref> --check` with no recorded base head answers `failed` with the delivered `unclassified` cause (TP-R8), that the iteration budget bounds merges and not fetches or answers so a spent lane can re-enter (TP-R9), that the CI read is the CI-only head mode `verify gates <ref> --head <sha>` (TP-R10) and that the fetch is a sibling seam with the merge seam's no-network scan still green (TP-R11).

### 1.1 In Scope

- **F-1, the lane lease**: the dispatch family's claim acquires the declared `worktree` scope (`QUEUE_IMPLEMENTED_LEASE_SCOPES` grows by one member), the append target is `queue.leases:<repository>#<work item>`, the fold groups one active lease per `(repository, ref)` with the delivered duplicate-acquisition failure, and the claim keeps the delivered one-snapshot read (prefix `queue.leases:`, kind `queue.lease`, schema) with an in-memory repository filter. The sibling `queue claim` and daemon paths keep `repo-exclusive` and their one-lane-per-repository semantics; the one declared cap-1 payload delta is the lane lease's `leaseScope` value.
- **F-2, the cap and admission**: `lane.max-concurrent-lanes` (positive integer, default `1`); the five-step order inside the claim (single flight, cap, budget, sync record, claim); the cap-1 `queue.lease-conflict` detail and `conflict` projection byte-identical to today with no capacity text, and `cap:<n>; live:<n>` appended only when the cap exceeds 1, naming the deterministic newest other-ref live lease (latest `acquiredAt`, then `leaseId`); per-work-item single flight across the worktrees of one clone; a live `repo-exclusive` lease filling every slot and reading the full cap; the fail-closed worktree guard (a cap above `1` with `lane.disable-worktrees: true` refused at configuration validation); the atomicity of the verdicts against a deterministic two-invocation interleaving; and the pre-session shape of every refusal (zero spawns, zero worktrees, zero appends, zero events).
- **F-3, the declared budget**: `lane.min-paid-balance-per-lane` (non-negative integer, default `0`) and `lane.paid-balance` (non-negative integer, absent by default); admission exactly when the floor is `0` or the balance is at least `floor × (live + 1)`, applied from the first lane; fail-closed absence; `queue.budget-unmet` naming floor, required total and declared balance or its absence; validation of all four new keys including the worktree guard; and the explicit prohibition on reading `spend`.
- **F-4, the durable sync fact**: the `dispatch.lane-sync` record (`delivery.dispatch.lane-sync.v1`, key `dispatch.lane-syncs:<ref>`) with its bounded members, its four-value **record** outcome set, its append-only latest-wins history, the five-value **answer** set with the answer-only `sync-budget-exhausted` that merges nothing and appends nothing, the **merge**-bounded one-iteration budget (a spent lane still fetches, tests and answers `up-to-date` when the base is contained), the single bounded admission family read over **any** record of the lane's family that records a consumed iteration (not the newest record only), the fail-closed unreadable family, the no-consumption arms, and the folded `sync:<outcome>` / `sync-cause:<cause>` evidence inside the sixteen-reference budget.
- **F-5, sync before the pull request**: the `pr_creation` tail's sequence with the sync strictly before the pull request - one bounded base fetch through the new fetch seam with the remote resolved locally, the behind test, the append-only merge (never a rebase) behind its three declared preconditions, the post-sync commit-range gate **as a lane-run instruction over the delivered script** (TP-R7), the synced-head push and the CI read through the declared CI-only head mode `verify gates <ref> --head <sha>` within `lane.ci-wait` (default 1 800 000 ms) - the three of them running as one sequence whenever the lane's `dispatch.lane-sync` family records a consumed iteration and no pull request exists, with that family fact reported to the lane as the additive `consumed` boolean on the `sync` answer (R26, R38) - the post-final `sync <ref> --check` with its additive `behind` member (and the additive `pathsTotal` count on a `conflicted` echo), re-entry after any downstream stop, the reported outcomes, and the rule that no pull request is created on any refusal. Also the prompt-required `sync <ref>` command: its grammar, both answer forms, its exits, and its `--help`/reference page/coverage-inventory registration.
- **F-6, the behind indicator**: the additive optional `behind` boolean on `dispatch status`, `lanes`, `board` and the `sync` answer object (every `sync` form, including `--check`, which invents no outcome); the comparison-base preference (the newest lane-sync `baseHead`, then the lane record's `baseRef` local head); the widened declared posture - the delivered lane read plus the delivered park and lane-push reads, one bounded lane-sync family read **per lane-sync store** (exactly one on the repository's own store for `dispatch status` and `lanes`, and one per project store `board` lists, so `board --all` may take one per project store; never a cross-store read on the invoking store for another project's lane), taken only when at least one listed lane of that store has a worktree path (zero when none has one), and at most two bounded local read-only git invocations per lane; zero network, zero fence, zero append, zero deletion; and byte-identical output whenever the fact is absent.
- **F-7, per-lane closeout**: removal keyed to the closed-out work item's own lane record, the ordering merge confirmation -> bounded log sweep -> destination verification -> post-sweep safety predicate -> removal -> deferred branch deletion, the per-lane queue removal (a sibling live lane's lease neither blocks it nor is released by it), and the rule that no other lane's worktree, branch, logs, lease, queue entry or record is touched.
- **F-8, the multi-repository refusal**: `dispatch.multi-repository-unsupported` at exit 1 after one bounded local plan read that **precedes the queue-entry lookup**, naming the work item and its distinct member keys, before any claim, spawn, resume, worktree or record; the byte-identical path for an absent, unreadable, unparseable or member-less plan (an absent or unreadable plan keeps the delivered `queue.entry.unobserved`); the delivered input-grammar refusal for a member ref; and the stated boundary for a one-member member-declaring plan.
- **F-9, the preserved guarantees and the declared growth surfaces**: the cap-1 lockstep regression over the delivered lease, takeover, release, park, renewal, `leaseHolder`, readiness (`repo-free`) and precedence outcomes and the delivered read counts; the three new error-table rows with `queue.lease-conflict` unchanged and `merge.transaction-aborted` reused; the no-shell invariant over the `sync` command, the fetch seam and both pushes, with the sync merge proven by the merge seam's own scans; the reserved-word scan over every identifier the change coins; the thirtieth prompt-required `sync` command and every pinned prompt-required count and tail that moves with it (pinning suites, mounting fixtures, alias baseline help cell, doc-conformance truth rows, reference-page/help coverage inventory); the reconciliation of the current-truth pages spec §16 names and TDR-0080; and the standing lockstep changeset.
- **Backward compatibility**: cap 1 reproduces every delivered refusal identity, exit, readiness/precedence outcome and payload shape except the declared `leaseScope` value; `behind` and `baseRef` are additive and absent by default; the sync record family starts empty and every reader answers classified absence; the push contract (non-force, append-only) and `@pr-manager`'s own pre-PR push are untouched.

### 1.2 Out of Scope & Known Gaps

- **Real remotes, real credentials, and any network call.** Never exercised. The fetch, the two pushes, the CI read and the clock are injected; the CI read is the delivered `github-check-runs` source behind the `verify-gates` contract, driven by a recording provider transport. Local git processes and the delivered gate script appear in exactly five declared places: the two-worktree fixtures of `TC-LANECAP-002` and `TC-LANECAP-003` (which build a temporary clone and its linked worktrees through the delivered `addWorktree` seam, TP-R5), the real-git argv suite (`TC-SYNCTAIL-009`), the fetch seam's real-git suite (`TC-FETCH-001`), each of which uses temporary repositories and a local bare repository as a filesystem path - never a URL - and the gate's verdict suite (`TC-SYNCTAIL-004`), which runs the delivered `scripts/lint-commit-range.sh` as-is against temporary repositories because the gate's own verdicts are its subject (TP-R7, TP-R17). That is four local-git places plus the one gate-script place; §4 and §6 count the same five.
- **Per-lane spend accounting and any derivation from `spend`** (spec NG-2). `TC-LANEBUDGET-005` asserts the prohibition (zero spend reads, no spend-derived fact); no case asserts a cost or a cost-aware admission.
- **Scope-classified locks and per-path locking** (GH-405, NG-1): no case asserts a shared-path lock; the `worktree` scope is a lease scope, not a path lock.
- **Provider peak/quota behaviour, the park model, `dispatch stop`, pre-session park, stop/start semantics** (NG-3, NG-4): unchanged and protected only by the delivered suites re-run in `TC-LOCKSTEP-001`; no new case asserts a peak or park outcome.
- **Force pushes, history rewrites and any push variant other than the landed non-force act** (NG-5): the plan asserts the absence of a force-capable variant (`TC-SYNCTAIL-009`, `TC-NOSHELL-001`) and never exercises one.
- **Any multi-repository lane, per-member worktree, per-member base branch or per-member admission** (NG-6), and any change to the per-member queue model. Arm (a) of the owner's amendment is not reachable from the code (spec Appendix E) and therefore not tested; the refusal is what is tested.
- **A change to the operator `queue claim` or daemon claim scope** (NG-7): their `repo-exclusive` behaviour is asserted as preserved, not extended.
- **New result tokens, dispatch derivation arms, corroboration sources, comparison reasons, attempt-record fields, CI verdicts, reasons or failure classes** (NG-8, NG-13): `TC-ERRTABLE-001`, `TC-SYNCFACT-004` and `TC-SYNCTAIL-013` pin the closure; no case expects one.
- **Renames of any command, payload field, record key or configuration key** (NG-9): `TC-PROMPTSURF-002` asserts the naming baseline is unchanged apart from the count; no case asserts a rename. The reserved word itself is scanned over every identifier this change coins (`TC-VOCAB-001`).
- **Planning-horizon work and merge-authority changes** (NG-10), **`@pr-manager`'s own pre-PR push, the engine's ensure-push, the bash wrappers** (NG-11): unchanged; the delivered GH-386 and GH-416 suites stay authoritative and are re-run, not re-pinned.
- **A session transcript as an artifact.** No delivered seam exposes a session's final message as a value, so the tail's ordering and its "never claims mergeability" rule are pinned on the agent definition and the lifecycle prompt plus the act-level refusals (CB-1, §8.3).
- **Two lanes in one checkout.** That configuration no longer exists: a cap above `1` with `lane.disable-worktrees: true` is refused at configuration validation (spec DM-2, DEC-13), and `TC-LANECAP-007` asserts the refusal and the unchanged cap-1 behaviour. No case asserts two lanes in one checkout, because the combination cannot be configured.
- **The owner's two numeric expectations** (up to 5-10 % added spend; two to three times faster delivery). They are observations measured on a real pair after landing and recorded in the delivering lane's pm-notes; no case asserts a duration or a cost (§8.3 R-3).
- **Fresh-worktree provisioning timing** and any wall-clock assertion anywhere: no case in this plan asserts a duration.
- **The post-sync gate's own verdict logic, and the gate as a seam.** The delivered `scripts/lint-commit-range.sh` and its four verdicts are reused unchanged; the plan asserts the tail's **ordered instruction** to run it as a lane-run act over the new range (TP-R7), all four verdict cells (with the repository's own commitlint configuration seeded into the fixtures, TP-R17) and the merge-subject rule, never re-derives the gate and never presumes a typed gate port inside `sync`.
- **A pull-request resolution in the CI-only head mode.** `verify gates <ref> --head <sha>` requires none (spec §8.1, NG-13); the plan asserts the absence rather than exercising a partial mode, and the full `verify gates` workflow stays covered by its delivered suites.
- **Rebasing the lane branch.** Out of scope by contract (spec §7.2); the fixpoint assertions are that no rebase runs (`TC-SYNCTAIL-009` step 5) and that the sync is an append-only merge.

### 1.3 Definition of Done (consolidated)

The change is Done when all of the following hold, each judged from evidence rather than assertion. This complements the AC matrix in §3; it does not replace it.

1. **All nineteen ACs proven by their mapped TCs** (§3.1): AC-F1-1 -> `TC-LANECAP-001` (the byte-identity fixture) plus `TC-LANECAP-004`, `TC-LANECAP-006`, `TC-LANELEASE-001`, `TC-LANELEASE-003`, `TC-LOCKSTEP-001`, `TC-ERRTABLE-001`; AC-F1-2 -> `TC-LANECAP-002`, `TC-LANECAP-005`, `TC-LANECAP-006`, `TC-LANELEASE-002`; AC-F1-3 -> `TC-LANECAP-003`, `TC-LOCKSTEP-001`; AC-F2-1 -> `TC-LANECAP-007`, `TC-LANEBUDGET-004`; AC-F2-2 -> `TC-LANECAP-004`, `TC-LANECAP-006`; AC-F3-1 -> `TC-LANEBUDGET-001..005`, `TC-ERRTABLE-001`; AC-F4-1 -> `TC-SYNCFACT-002/003/004`, `TC-ERRTABLE-001`; AC-F5-1 -> `TC-SYNCTAIL-002/007/008/009/010/011`, `TC-FETCH-001`, `TC-SYNCFACT-001/004`; AC-F5-2 -> `TC-SYNCTAIL-003/004/005/006/010/011/012`; AC-F5-3 -> `TC-SYNCTAIL-001/010`; AC-F5-4 -> `TC-SYNCTAIL-012`, `TC-SYNCTAIL-010`; AC-F5-5 -> `TC-SYNCTAIL-013`, `TC-SYNCTAIL-002/006`, `TC-SYNCFACT-004`; AC-F5-6 -> `TC-SYNCTAIL-007/008`; AC-F6-1 -> `TC-BEHIND-001..004`; AC-F7-1 -> `TC-LANECLOSE-001..003`; AC-F8-1 -> `TC-MULTIREPO-001..003`, `TC-ERRTABLE-001`; AC-F9-1 -> `TC-LOCKSTEP-001/002/003`, `TC-LANELEASE-002/003`; AC-F9-2 -> `TC-PROMPTSURF-001/002`, `TC-DOCCHECK-001`; AC-F9-3 -> `TC-LANECLOSE-004`, `TC-LANECLOSE-001`.
2. **Cap 1 is provably today.** The `queue.lease-conflict` detail and `conflict` projection match the branch-point fixture byte for byte (`TC-LANECAP-001`), the lockstep regression equals today (`TC-LOCKSTEP-001/002`), cap 1 carries no capacity text (`TC-LANECAP-006`) and no per-lane queue-removal delta (`TC-LANECLOSE-004`), and the only payload delta is the lane lease's `leaseScope` (`TC-LANELEASE-001`). The delivery records in its pm-notes that the cap-1 fixture was captured **before** the cap work started (TP-R6).
3. **Every admission refusal is measured as pre-session**: zero spawns, zero worktrees, zero lease/lane/attempt/sync/event appends, exit 1, and the claim invoked exactly once (`TC-LANECAP-003`, `TC-LANECAP-006`, `TC-SYNCFACT-002`, `TC-MULTIREPO-001`).
4. **The atomic claim is proven, not asserted**: the deterministic two-invocation interleaving at cap 1 and cap 2 shows zero double-claims past the cap and a re-decision after fence contention (`TC-LANECAP-005`).
5. **The sync tail refuses by name and never reports a mergeable pull request**: each refusal arm stops with its own named refusal and no pull request (`TC-SYNCTAIL-003..006`, `TC-SYNCTAIL-011`); a never-synced lane whose family records no consumed iteration answers `consumed: false` and adds no gate run, no synced-head push and no pre-PR CI read (`TC-SYNCTAIL-001`); and a corrected lane whose family records the consumed iteration answers `consumed: true` on its `up-to-date` re-entry, re-enters, re-runs the gate over the corrected range **before** the push, then pushes, reads CI and reaches the pull-request step after each of the six downstream stops (`TC-SYNCTAIL-012`, `TC-SYNCTAIL-010`).
6. **The CI read is the declared CI-only head mode**: `verify gates <ref> --head <sha>` returns the delivered `verify gates` verdict (`pass | fail | unknown`) together with the delivered CI outcome and reason tokens for a pushed head with no pull request resolved and the lifecycle and pull-request gates skipped; the tail derives exactly one of `green` (pass), `red` (fail with `ci-failed`), `pending` (`ci-pending` at the bound) or `unknown` (unknown or unconfirmed at the bound), and no new contract verdict, reason or failure class is added; `sync` still answers five values with no CI member (`TC-SYNCTAIL-013`).
7. **The three surfaces satisfy the ticket's visibility criterion together**: `behind` present when computable on `dispatch status`, `lanes`, `board` and the `sync` answer (`TC-BEHIND-001`, `TC-SYNCTAIL-008`), absent and byte-identical otherwise (`TC-BEHIND-002`), inside the declared read posture (`TC-BEHIND-003`, `TC-LOCKSTEP-003`).
8. **Closeout is per lane on every axis**: one worktree, one branch, one log sweep, and one queue entry, with the sibling lane's lease neither blocking nor released (`TC-LANECLOSE-001/004`).
9. **The declared growth landed and is pinned**: the three error rows (`TC-ERRTABLE-001`), the new fetch seam with the merge seam still network-free (`TC-FETCH-001/002`, `TC-NOSHELL-001`), no coined identifier carrying the reserved word (`TC-VOCAB-001`), the thirtieth command with every pinned count and tail moved in one change (`TC-PROMPTSURF-001/002`), the reconciled pages and `TDR-0080` as `Proposed` (`TC-DOCCHECK-001`), and the lockstep changeset before the first gate run (`TC-RELGATE-001`).
10. **Gates green with recorded evidence**: `pnpm check` passes; `./scripts/lint-commit-range.sh --base origin/main-tools` returns `PASS` (or `SKIP` with the reason recorded, never `ERROR`); every gate command's evidence is recorded in the change's pm-notes `notes:` trail under `TMPDIR=$PWD/tmp/tmpdir`. A check that did not run is never reported as passing. The PR targets `main-tools` and stops open; the declared residuals (CB-1, R-1, R-3, R-4) are stated in the PR description.

## 2. References

- Change specification: `./chg-GH-412-spec.md` (revision 1.9) - §4 goals and §4.1 success metrics (including the re-entry metric and the new-seam/new-mode metric), §5 capabilities F-1..F-9 with §5.1 declared behaviours, §6 flows 1-8, §7 scope boundaries, §8.1 CLI surface/grammar/answers/exits (including the CI-only head mode, its `gates`-only scope, the `consumed`, `behind` and `pathsTotal` answer members and the merge preconditions), §8.2 the one record kind, §8.3 data-model impacts DM-1..DM-12, §8.4 external integrations, §8.5 backward compatibility (including the declared `leaseScope` delta, the capacity-text rule and the worktree guard), §9 NFR-1..NFR-12, §10 telemetry, §11 risks RSK-1..RSK-15, §12 assumptions, §13 dependencies, §14 the adopted readings, §15 DEC-1..DEC-14, §16 affected components, §17 acceptance criteria AC-F1-1..AC-F9-3 with its ticket-traceability line and the AC-F4-1 mapping note, §18 rollout, §19 no migration, §20-§21 privacy and security, §22 maintenance impact, Appendix A code-truth basis, Appendix B the per-lane ledger and the admission order, Appendix C the `pr_creation` tail with its re-entry rule, Appendix D the record payload and the fold, Appendix E the multi-repository arm, Appendix F the ticket mapping, Appendix G the Definition of Done, Appendix H the capability matrix.
- PM notes: `./chg-GH-412-pm-notes.yaml` - the intake scope reading, the amendment settlement as arm (b), the accepted declared-growth list, the delivery notes (changeset before the first gate run; only affected tests while working and the whole battery once; gate evidence `TMPDIR=$PWD/tmp/tmpdir`; commits via the commit primitive; PR targets `main-tools`; no file-system search outside the checkout and this change folder), the phase-7 doc-risk inventory, the validation retro on written-versus-answered vocabularies, and the binding rulings R11-R66 (the merge-bounded budget and re-entry, the CI-only head mode, the fetch seam, the in-fence claim truth, the widened behind posture, per-lane queue removal, the `behind` answer member, the worktree guard, the CI-wait default, the capacity detail, the fail-closed family and the merge preconditions, the plan read order, the gate fixtures, the one tail rule and the fact its observable reports, the no-shell surface correction, the `--refmap=` fetch argv, the worktree-conditioned family read, `sync`'s base resolution, the `pr_creation` step id and the gate instruction's source step, the reconciled push order, the delivered `ConfigFailure` identity, the completed-merge reading, the head mode's no-append posture, the two named doc pages, the DM-10 report pin, the `consumed` answer member that keys the tail, the `failed` record's member-presence rules, the `gates`-only scope of `--head`, and - review iteration 1 - the value-taking `--head` with its parser-level arm (R42), the `--check` flag read with its no-act parser arm (R43), the 1024-byte payload bound with production-length identifiers and the named append failure (R44), the injected-clock `lane.ci-wait` window with its `0` arm (R45), the operator claim's live-lease-first refusal and stale takeover (R46), the production `behind` closure with its single conditioned family read and newest-per-lane dedupe (R47), the ancestry-failure/merge-up-to-date/record-not-landed readings (R48), the wired orphan fixtures, the production parity rows and the composed production arms (R49), and the duplicate-acquisition docs, `--check` echoing no `iteration` and the remaining minors (R50); the delivered state-failure exit and the unchanged `--head` grammar (R51, R52); and - review iteration 3 - the per-lane-sync-store `behind` read with the two-checkout `board` arm (R59), the real production closures in the counted arms (R60), and the record rules: an absent `headBefore` as a valid form, the sorted `paths` prefix that fits the 1024-byte record with `pathsTotal` naming the total path count in the answer, and the append-failure split (`synced` and both `up-to-date` answers fail closed with `state.write.failed` at exit 2, while `conflicted` and `failed` keep their own outcome with `recorded: false` at exit 1), the truncation guard and poll interval at the wiring point, the single-sourced `lane.ci-wait`, and the distinct multi-repository arms (R61); and - review iteration 4 - the real `createVerifyGatesCommandRuntime` transport arm with its no-resolution control (R62), the composed-runtime `lane.ci-wait` arm at a non-default value and `0` (R63), the append-failure split across spec, plan and test plan (R64), and the conflicted `paths` prefix rule with the eight-long-path arm (R65), and the record's additive `pathsTotal` beside that prefix with the answer and any `--check` echo naming the record's total (R66)).
- Ticket: `juliusz-cwiakalski/agentic-delivery-os` issue #412 (M4-S41, milestone "M4: Jaiship-native delivery") - the body's six required behaviours and six acceptance criteria, and the three owner comments of 2026-11-27 (the multi-repository amendment; the delivery brief with the three delivery notes; the ODR-0006 vocabulary restatement).
- Testing strategy: `.ai/rules/testing-strategy.md` - bun:test under `tests/**/*.test.ts`, fixtures never named `*.test.ts`, permanent suites assert the current tree and never a branch diff, goldens regenerated only by an explicit command, aggregate gate `pnpm check`, evidence recorded in change artifacts.
- TypeScript authoring rules: `.ai/rules/typescript.md` §9 (fakes over `mock.module`, determinism, golden discipline) and §10 (iterate with `pnpm typecheck` and a narrow `bun test`, finish with `pnpm check`).
- Enduring coverage maps this plan joins: `doc/quality/test-specs/test-spec-dispatch-engine.md` (admission and single-flight cells `TC-ADMIT-001..006`, the lease cells, the operator-surface posture, help/registration guards) and `doc/quality/test-specs/test-spec-merge-verify-deploy.md` (the merge-time `merge.sync-required` backstop, the gate battery and the merge seam's network-free contract).
- Current-truth pages the change reconciles: `doc/spec/features/feature-dispatch-engine.md`, `feature-scheduling-engine.md`, `feature-closeout.md`, `feature-quality-gates-and-pr.md`, `feature-delivery-lifecycle.md`, `feature-merge-verify-deploy.md`, `feature-peak-pausing.md`, `feature-board.md`, `feature-config-layer.md`, `feature-monorepo-scaffold-toolchain.md` (the git seam's admitted surface), `feature-autonomous-delivery.md` (the declared shell-fallback divergence for session-side acts), `doc/guides/engine-first-operations.md`, `doc/guides/change-lifecycle.md`, `AGENTS.md` (the phase table's `pr_creation` row).
- Delivered code surfaces the plan grounds its seams in: `packages/core/src/contracts/queue.ts` (`QUEUE_LEASE_SCOPES`, `QUEUE_IMPLEMENTED_LEASE_SCOPES`, `QUEUE_LEASE_KEY_PREFIX`), `packages/core/src/domain/queue-lease.ts` (`foldActiveLeases`, `leaseConflict`, `makeLeaseId`, `isLeaseStale`, `renewalCadenceMs`), `packages/core/src/app/queue.ts` (`claimQueueLease`, `claimDispatchLease`, `dispatchAdmissionRefusal`, `singleFlightRefusalFromLeases`, `readActiveLeases`, `renewDispatchLease`, `releaseQueueLease`, `recoverQueueParks`), `packages/core/src/domain/queue-readiness.ts` (`repoFreeCondition`), `packages/core/src/domain/queue-precedence.ts` (the `liveLease` hold and the per-pass projection), `packages/core/src/domain/queue-lanes.ts` (the ref-keyed join), `packages/core/src/domain/lane-worktree-plan.ts` (`laneWorktreePath`, `LANE_LOG_SWEEP_BYTE_CAP`, `deriveLaneWorktreeEnvironment`), `packages/core/src/domain/closeout.ts` (`branchConvention`, `selectMatchingBranch`, `buildCloseoutPlan`, `runCloseout`), `packages/core/src/app/dispatch.ts` (the reserved-evidence block, the attempt append, the lease claim port), `packages/core/src/app/dispatch-lane-view.ts` (`readOperatorStatus`, `newestDispatchLaneWorktreePaths`), `packages/core/src/app/dispatch-lane-push.ts`, `packages/core/src/contracts/dispatch.ts` (`DISPATCH_LANE_RECORD_KIND`, `DISPATCH_LANE_KEY_PREFIX`, `DISPATCH_LANE_PUSH_KEY_PREFIX`, `DISPATCH_PUSH_VERDICTS`, `DISPATCH_MAX_EVIDENCE_REFS`), `packages/core/src/contracts/dispatch-operator.ts`, `packages/core/src/contracts/error-table.ts` (the `queue.lease-conflict` and `queue.single-flight` rows), `packages/core/src/contracts/verify-gates.ts` (the `ci-green` source set), `packages/cli/src/production.ts` (`claimDispatchLease` composition, `readPlanMembers`, `provisionLaneWorktree`), `packages/cli/src/commands/dispatch.ts` (the `^[A-Z]+-\d+$` run-form grammar, `spawnTitleFor`), `packages/cli/src/commands/lanes.ts`, `packages/cli/src/commands/board.ts`, `packages/cli/src/commands/verify-gates.ts` (the declared CI-only head mode `verify gates <ref> --head <sha>`), `packages/adapters/src/git/merge.ts` (`refresh`, `isContained`, `readBranchHead`, `MERGE_SEAM_OPERATIONS`), `packages/adapters/src/git/fetch.ts` (the new fetch seam, in the push seam's house style), `packages/adapters/src/git/push.ts`, `packages/cli/src/help/prompt-required-commands.ts` (29 commands, `push` last), `packages/cli/src/help.ts`, `packages/core/src/domain/dispatch-prompt.ts` (the five lifecycle section markers), `.opencode/agent/pm.md` (`pr_creation` step, the step whose id is `10`, using the commit-range gate instruction the quality-gates step, id `8`, already uses).
- Delivered suites this plan extends (never duplicates): `tests/behaviour/queue-lease.test.ts` (`TC-LEASE-001/003/004/005`), `queue-lease-takeover.test.ts`, `queue-lease-concurrency.test.ts`, `queue-lease-renewal-narrowing.test.ts`, `queue-single-flight-purity.test.ts`, `queue-single-flight-read-cost.test.ts`, `queue-readiness.test.ts`, `queue-precedence.test.ts`, `queue-park.test.ts`, `queue-hold-claim.test.ts`, `queue-remove-lease.test.ts`, `queue-cli.test.ts`, `dispatch-single-flight.test.ts` (`TC-QLC-040`), `dispatch-harness-lease.test.ts`, `dispatch-admission-preflight.test.ts`, `dispatch-admission-diagnostics.test.ts`, `tests/conformance/dispatch/dispatch-parity-admission.test.ts` (`TC-ADMIT-001..006`), `dispatch-operator-status.test.ts`, `dispatch-operator-posture.test.ts`, `tests/behaviour/dispatch-status-park.test.ts`, `dispatch-status-lane-push.test.ts`, `dispatch-additive-stability.test.ts`, `tests/golden/dispatch-status-worktree.test.ts`, `dispatch-text.test.ts`, `lanes-list.test.ts`, `lanes-show.test.ts`, `board-grid.test.ts`, `tests/behaviour/lanes.test.ts` (`TC-LANES-001..006`, `TC-SCHED-012`), `board-lanes.test.ts`, `tests/behaviour/closeout-worktree.test.ts`, `closeout-worktree-refusal.test.ts`, `closeout-worktree-idempotency.test.ts`, `merge-production-composition.test.ts`, `merge-rebase.test.ts`, `tests/checks/closeout-mutants.test.ts`, `tests/behaviour/config-lane.test.ts` (`TC-ECON-070/071`), `tests/structure/config-contract.test.ts`, `tests/checks/config-default-positions.test.ts`, `tests/behaviour/dispatch-lane-push.test.ts`, `dispatch-lane-push-command.test.ts`, `dispatch-lane-push-real-git.test.ts`, `dispatch-push-evidence.test.ts`, `dispatch-push-parity.test.ts`, `tests/conformance/dispatch/dispatch-parity-push.test.ts`, `tests/checks/no-shell-dispatch.test.ts`, `tests/checks/dispatch-contract-invariance.test.ts`, `tests/checks/doc-conformance.test.ts`, `tests/checks/help-guide-coverage.test.ts`, `tests/checks/reference-page-parity.test.ts`, `tests/checks/prompt-conformance.test.ts`, `tests/checks/privacy-release.test.ts` (`TC-RELEASE-001`), `tests/checks/provider-alias-baseline.test.ts`, `tests/structure/dispatch-help-inventory.test.ts`, `provider-mounting.test.ts`, `metrics-mounting.test.ts`, `supervision-mounting.test.ts`, `steer-mounting.test.ts`, `tests/behaviour/entrypoint-composition.test.ts`, `tests/structure/entrypoint-bin.test.ts`, `tests/behaviour/entrypoint-help-coverage.test.ts`, `tests/checks/lane-push-surfaces.test.ts` (`TC-LMSG-001/002`, the evidence-push pin re-keyed), `tests/structure/merge-contract.test.ts` and `tests/checks/merge-landing-retirement.test.ts` (the `MERGE_GIT_OPERATIONS` exact pins).
- Delivered fixtures this plan builds on: `tests/fixtures/dispatch/parity/interleave.ts` (the deterministic two-invocation fence latch, written for exactly this property), `tests/fixtures/dispatch/parity/temp-repo.ts` (the temporary git landscape with an isolated configuration and the `isolateGitConfiguration` neutralizer), `tests/fixtures/dispatch/parity/harness.ts`, `lane.ts`, `seams.ts`, `process-runner.ts`, `tests/fixtures/dispatch/attempts-harness.ts` (`countStore`), `tests/fixtures/dispatch/admission.ts`, `tests/fixtures/cross-repository/two-members.ts`, `tests/fixtures/config/lane.ts`, `tests/fixtures/merge/git-harness.ts`, `tests/fixtures/metrics/mounting.ts`, `tests/fixtures/supervise/mounting.ts`, `tests/fixtures/steer/mounting.ts`, `tests/fixtures/entrypoint/alias-baseline.json`, `tests/fixtures/help-guide/coverage.json`, `tests/fixtures/prompt-inventory/lifecycle.json`. Two fixtures are new in this change and are named where they are used: `tests/fixtures/dispatch/parity/fetch-remote.ts` (the temporary base repository, the local bare remote - a directory path, never a URL - and the clone whose branch is behind it, for `TC-FETCH-001` and `TC-SYNCTAIL-009`) and `tests/fixtures/lint/commitlint-repo.ts` (a temporary repository seeded with the repository's own `commitlint.config.js` and a `node_modules` link, so the gate can reach `PASS` and `SKIP` honestly, for `TC-SYNCTAIL-004` and `TC-SYNCTAIL-009`).
- Related decisions: TDR-0050 (atomic dispatch admission), TDR-0078 (lease heartbeat), TDR-0049 (the dispatch-owned lane record), TDR-0076 and TDR-0079 (the non-force push), ODR-0006 (the vocabulary), and TDR-0080, which this change authors as `Proposed` and which amends TDR-0050 (DC-1..DC-3) and TDR-0078 and records the declared budget, the merge-bounded sync budget and re-entry, the fetch seam and the merge seam's unchanged no-network contract, the worktree guard, and the multi-repository arm.
- Spec decisions carried through: DEC-1 (lane lease and fold), DEC-2 (the cap key and its deterministic capacity detail), DEC-3 (the declared budget, applied from the first lane), DEC-4 (the durable sync fact and the fail-closed family), DEC-5 (the sync tail and the CI-only head mode), DEC-6 (the behind indicator), DEC-7 (per-lane closeout), DEC-8 (the multi-repository arm and the plan-read order), DEC-9 (`TDR-0080`), DEC-10 (vocabulary), DEC-11 (the merge-bounded budget and re-entry), DEC-12 (the separate fetch seam), DEC-13 (the worktree guard), DEC-14 (the `behind` member on the `sync` answer).

## 3. Coverage Overview

Every AC maps to at least one named case; every case traces to at least one AC, except two that trace to the change's declared obligations rather than to an `AC-` id and are labelled as such: `TC-RELGATE-001` (the standing changeset, spec §18 and Appendix G) and `TC-VOCAB-001` (the ODR-0006 vocabulary rule, DEC-10 and NG-9). No AC is TODO. The TC prefixes are new in this plan and were verified unused in the delivered tree immediately before authoring: a grep over `tests/`, `packages/`, `scripts/` and `doc/` for `TC-LANELEASE-`, `TC-LANECAP-`, `TC-LANEBUDGET-`, `TC-SYNCFACT-`, `TC-SYNCTAIL-`, `TC-FETCH-`, `TC-BEHIND-`, `TC-LANECLOSE-`, `TC-MULTIREPO-`, `TC-LOCKSTEP-`, `TC-PROMPTSURF-`, `TC-DOCCHECK-`, `TC-ERRTABLE-`, `TC-NOSHELL-`, `TC-VOCAB-` and `TC-RELGATE-` returned zero files. The delivered `TC-LEASE-`, `TC-ADMIT-`, `TC-QLC-`, `TC-LANES-`, `TC-STATUS-`, `TC-RELEASE-` and `TC-ECON-` series are **not** reused or renumbered: this plan's cases are distinct acts, and where it extends a delivered suite it names the delivered cell it extends.

### 3.1 Functional Coverage (F-#, AC-#)

| AC ID | Criterion (compressed) | TC ID(s) | Status |
|-------|------------------------|----------|--------|
| AC-F1-1 | Cap 1: a second dispatch for another work item refuses exactly the delivered `queue.lease-conflict` at exit 1 (byte-identical detail and `conflict` projection, no capacity text), appends no lease/lane/attempt/event, starts nothing, and the fold returns one active lease per repository | TC-LANECAP-001, TC-LANECAP-004, TC-LANECAP-006, TC-LANELEASE-001, TC-LANELEASE-003, TC-LOCKSTEP-001, TC-ERRTABLE-001 | Covered |
| AC-F1-2 | Cap 2: two different work items claim two `worktree`-scope leases under distinct per-lane keys, two worktrees are provisioned at their own paths, both lanes run, and the main checkout stays on the base branch | TC-LANECAP-002, TC-LANECAP-005, TC-LANECAP-006, TC-LANELEASE-002 | Covered |
| AC-F1-3 | A second dispatch for a work item that already has a live lane, started from another worktree of the same clone, refuses `queue.single-flight` at exit 1 with `detail.holder` naming the live holder, starts no session, provisions no worktree, and appends nothing, with the claim invoked exactly once | TC-LANECAP-003, TC-LOCKSTEP-001 | Covered |
| AC-F2-1 | The worktree guard: cap `2` with `lane.disable-worktrees: true` fails closed at configuration validation with the delivered `config.value.invalid` identity naming `lane.max-concurrent-lanes` and admits no lane; the same `disable-worktrees` with cap `1` behaves exactly as today | TC-LANECAP-007, TC-LANEBUDGET-004 | Covered |
| AC-F2-2 | The capacity rule: at cap 2 with two live lanes a third dispatch's `queue.lease-conflict` carries `cap:2; live:2` and names the deterministic newest other-ref live lease; a live `repo-exclusive` lease fills every slot so `live` reads the full cap; cap 1 carries no capacity text | TC-LANECAP-004, TC-LANECAP-006 | Covered |
| AC-F3-1 | A positive floor with an absent or insufficient declared balance refuses `queue.budget-unmet` at exit 1 naming floor, required total and declared balance or its absence; a sufficient balance and a zero floor admit; the rule applies from the first lane; nothing is written and nothing is read from `spend` | TC-LANEBUDGET-001, TC-LANEBUDGET-002, TC-LANEBUDGET-003, TC-LANEBUDGET-004, TC-LANEBUDGET-005, TC-ERRTABLE-001 | Covered |
| AC-F4-1 | A live lane whose `dispatch.lane-sync` family records a **consumed iteration in any record** (a later `up-to-date` record does not hide an earlier `synced` one) refuses a further lane with `queue.sync-budget-exhausted` at exit 1 naming the live lane, after at most one bounded family read, appending and starting nothing; an unreadable family fails closed with the delivered `state.*` identity and admits no lane; no record, an `up-to-date`-only family and a `conflicted`-only family all count as no consumption | TC-SYNCFACT-002, TC-SYNCFACT-003, TC-SYNCFACT-004, TC-ERRTABLE-001 | Covered |
| AC-F5-1 | Behind at `pr_creation`: one bounded fetch through the fetch seam, one append-only merge, one record (`synced`, iteration 1), the post-sync commit-range gate, the synced-head push, a CI-green read through `verify gates <ref> --head <sha>` within `lane.ci-wait`, and the pull request created only on that head | TC-SYNCTAIL-002, TC-SYNCTAIL-007, TC-SYNCTAIL-008, TC-SYNCTAIL-009, TC-SYNCTAIL-010, TC-SYNCTAIL-011, TC-FETCH-001, TC-SYNCFACT-001, TC-SYNCFACT-004 | Covered |
| AC-F5-2 | A conflict, an unmet merge precondition, a gate `FAIL`/unresolved `ERROR`, a refused synced-head push, and a red or unconfirmed CI each stop the tail with its own named refusal, the merge is aborted on conflict and never started on an unmet precondition, no pull request is created, and the agent definition and the lifecycle prompt name the refusal and never report a mergeable pull request | TC-SYNCTAIL-003, TC-SYNCTAIL-004, TC-SYNCTAIL-005, TC-SYNCTAIL-006, TC-SYNCTAIL-010, TC-SYNCTAIL-011, TC-SYNCTAIL-012 | Covered |
| AC-F5-3 | A lane that has never synced - its `dispatch.lane-sync` family records no consumed iteration, so the `sync` answer carries `consumed: false` - and is up to date answers `up-to-date`, appends one record with no `iteration`, consumes no iteration, performs no merge, adds no gate run, no synced-head push and no pre-pull-request CI read, and the delivered GH-416 tail and `pr-open` outcome are otherwise unchanged | TC-SYNCTAIL-001, TC-SYNCTAIL-010 | Covered |
| AC-F5-4 | Re-entry: a lane whose iteration is spent and whose tail stopped downstream re-enters `sync <ref>`, performs one bounded fetch and behind test, appends one `up-to-date` record and answers `up-to-date` with `consumed: true` when the branch contains the base; the tail, reading that member (the family's consumed iteration reported on the answer) and a still-absent pull request, re-runs the post-sync gate over the corrected range **before** the push, pushes the corrected head, reads CI on it and reaches the pull request; when the branch is behind it answers `sync-budget-exhausted` with no merge and no record | TC-SYNCTAIL-012, TC-SYNCTAIL-010, TC-SYNCFACT-004 | Covered |
| AC-F5-5 | The CI-only head mode: `verify gates <ref> --head <sha>` returns the delivered `verify gates` verdict (`pass | fail | unknown`) together with the delivered CI outcome and reason tokens for a pushed head with no pull-request resolution and with the lifecycle and pull-request gates skipped, and the tail derives exactly one of `green` (pass), `red` (fail with `ci-failed`), `pending` (`ci-pending` at the bound) or `unknown` (unknown or unconfirmed at the bound) with no new verdict, reason or failure class; the `sync` answer still carries exactly five outcome values and no CI member | TC-SYNCTAIL-013, TC-SYNCTAIL-002, TC-SYNCTAIL-006, TC-SYNCFACT-004 | Covered |
| AC-F5-6 | The post-final `sync <ref> --check`: the answer reports the newest record's outcome plus `behind: true` when the branch is behind the recorded base and `behind: false` when it contains it, invents no outcome, and the answer set remains five values | TC-SYNCTAIL-007, TC-SYNCTAIL-008 | Covered |
| AC-F6-1 | `dispatch status`, `lanes` and `board` each carry the additive `behind` boolean computed within the delivered lane read plus the delivered park and lane-push reads, one bounded lane-sync family read **per lane-sync store** - exactly one on the repository's own store for `dispatch status` and `lanes`, and one per project store `board` lists (so `board --all` takes one per project store), never a cross-store read on the invoking store for another project's lane - taken only when at least one listed lane of that store has a worktree path (zero when none of that store's listed lanes has one), at most two bounded local read-only git invocations per lane, and zero network calls, with no fence, append or deletion, and every delivered member and line byte-identical when the fact is absent; a pre-change store costs the delivered three reads plus at most one per listed store | TC-BEHIND-001, TC-BEHIND-002, TC-BEHIND-003, TC-BEHIND-004, TC-LOCKSTEP-003 | Covered |
| AC-F7-1 | With two live lanes in one repository, closeout of one lane removes only that lane's worktree - after its own merge is confirmed, its own logs are swept and the safety predicate passes on its own post-sweep state - deletes that lane's branch, and leaves the other lane's worktree, branch, logs, lease and lane record untouched | TC-LANECLOSE-001, TC-LANECLOSE-002, TC-LANECLOSE-003 | Covered |
| AC-F8-1 | A work item whose plan declares two or more distinct member keys refuses `dispatch.multi-repository-unsupported` at exit 1 naming the work item and the member keys, after one bounded local plan read that **precedes the queue-entry lookup**, before any claim, spawn, resume, worktree or record, with the main checkout unused; an absent or unreadable plan keeps today's `queue.entry.unobserved`; an unparseable or member-less plan is byte-identical | TC-MULTIREPO-001, TC-MULTIREPO-002, TC-MULTIREPO-003, TC-ERRTABLE-001 | Covered |
| AC-F9-1 | At cap 1 with a stale lane lease, a live lease on another work item and an operator `queue claim`, every delivered stale-takeover (with incident evidence), release, park, renewal, `leaseHolder`, readiness (`repo-free`) and precedence outcome equals today's, proven by a lockstep regression | TC-LOCKSTEP-001, TC-LOCKSTEP-002, TC-LOCKSTEP-003, TC-LANELEASE-002, TC-LANELEASE-003 | Covered |
| AC-F9-2 | The reconciled pages state the lane lease, the cap and budget, the sync tail and its CI-only head read, the per-lane closeout and queue removal, the `behind` fact, the multi-repository refusal, the unchanged operator/daemon scope and the amended decisions; `TDR-0080` is `Proposed` and amends TDR-0050 and TDR-0078 | TC-PROMPTSURF-001, TC-PROMPTSURF-002, TC-DOCCHECK-001 | Covered |
| AC-F9-3 | Per-lane queue removal: at cap 2 with two live lanes and one landed lane, only the landed lane's queue entry is removed, the sibling's lease neither blocks the removal nor is released by it, the two removal-time lease checks are per lane, the sibling's state is untouched, and at cap 1 the removal is byte-identical to today | TC-LANECLOSE-004, TC-LANECLOSE-001 | Covered |
| (delivery obligation, no AC id) | The standing lockstep changeset (five fixed-group packages, all minor) exists before the first gate run | TC-RELGATE-001 | Covered |
| (declared rule, no AC id) | No identifier this change coins carries the reserved word (ODR-0006, DEC-10, NG-9) | TC-VOCAB-001 | Covered |

Functional capability roll-up:

| F-# | Capability | TC ID(s) |
|-----|------------|----------|
| F-1 | A lane lease: `worktree` scope, per-lane append target, per-`(repository, work item)` fold | TC-LANELEASE-001, TC-LANELEASE-002, TC-LANELEASE-003, TC-LANECAP-001, TC-LANECAP-002 |
| F-2 | The per-repository cap and admission inside the atomic claim, with the cap-1 regression exact, the capacity detail above cap 1, and the worktree guard | TC-LANECAP-001, TC-LANECAP-002, TC-LANECAP-003, TC-LANECAP-004, TC-LANECAP-005, TC-LANECAP-006, TC-LANECAP-007 |
| F-3 | The declared budget and `queue.budget-unmet` | TC-LANEBUDGET-001..005 |
| F-4 | The durable sync-iteration fact, its merge-bounded budget and its admission consequence | TC-SYNCFACT-001..004, TC-SYNCTAIL-012 |
| F-5 | Sync before the pull request: fetch seam, behind test, merge, gate, push, CI-only head read, report, re-entry | TC-SYNCTAIL-001..013, TC-FETCH-001, TC-FETCH-002 |
| F-6 | The per-lane `behind` indicator on three surfaces and the `sync` answer | TC-BEHIND-001..004 |
| F-7 | Per-lane closeout removal | TC-LANECLOSE-001..003 |
| F-8 | The multi-repository refusal, by name | TC-MULTIREPO-001..003 |
| F-9 | Preserved delivered guarantees, per-lane queue removal, the error table, the no-shell surface, the vocabulary, the thirtieth command, the docs and the release invariant | TC-LOCKSTEP-001..003, TC-LANECLOSE-004, TC-ERRTABLE-001, TC-NOSHELL-001, TC-VOCAB-001, TC-PROMPTSURF-001/002, TC-DOCCHECK-001, TC-RELGATE-001 |

Ticket acceptance-criteria and requirement traceability (spec §17 traceability line, Appendix F):

| Ticket AC / requirement | Spec criterion | TC ID(s) |
|-------------------------|----------------|----------|
| **Ticket AC-1** - cap 1 refuses a second dispatch exactly as today; cap 2 runs two lanes in two worktrees | AC-F1-1 + AC-F1-2, with AC-F2-1 (the worktree guard) and AC-F2-2 (the capacity rule) | **TC-LANECAP-001** (the cap-1 pin), **TC-LANECAP-002** (the cap-2 fixture), TC-LANECAP-004, TC-LANECAP-005, TC-LANECAP-006, TC-LANECAP-007, TC-LANELEASE-001, TC-LANELEASE-002 |
| **Ticket AC-2** - a second dispatch of a live work item, from any worktree, is refused and names the holder (fixture) | AC-F1-3 | **TC-LANECAP-003** |
| **Ticket AC-3** - a behind lane is synced and `pr-open` is reported only with a branch that can merge (fixture with an injected transport) | AC-F5-1 + AC-F5-2 + AC-F5-3, with AC-F5-4 (re-entry), AC-F5-5 (the CI-only head read) and AC-F5-6 (the `behind` re-check) | **TC-SYNCTAIL-002** (the fixture), TC-SYNCTAIL-001 (no-regression arm), TC-SYNCTAIL-003..006 (the refusal arms), TC-SYNCTAIL-007..011, TC-SYNCTAIL-012, TC-SYNCTAIL-013, TC-FETCH-001 |
| **Ticket AC-4** - no second lane when the declared budget cannot fund it, or when a live lane has used its one sync iteration | AC-F3-1 + AC-F4-1 | **TC-LANEBUDGET-001** (absent balance), **TC-SYNCFACT-002** (consumed iteration), TC-LANEBUDGET-002..005, TC-SYNCFACT-003, TC-SYNCFACT-004 |
| **Ticket AC-5** - `dispatch status` reports `behind` for a lane whose branch is behind the base (fixture) | AC-F6-1 | **TC-BEHIND-001**, TC-BEHIND-002..004, TC-LOCKSTEP-003 |
| **Ticket AC-6** - closeout of one lane removes only that lane's worktree, after its merge is confirmed (fixture), and only that lane's queue entry | AC-F7-1 + AC-F9-3 | **TC-LANECLOSE-001**, TC-LANECLOSE-002, TC-LANECLOSE-003, TC-LANECLOSE-004 |
| **The owner's amendment** - a multi-repository work item is refused by name, or gets one worktree per member | AC-F8-1 | **TC-MULTIREPO-001**, TC-MULTIREPO-002, TC-MULTIREPO-003 |
| **Preserved guarantees** - per-work-item single flight, stale takeover with evidence, release/park/renewal/`leaseHolder`/readiness/precedence and cap-1 payload stability | AC-F9-1 | **TC-LOCKSTEP-001**, TC-LOCKSTEP-002, TC-LOCKSTEP-003, TC-LANELEASE-002 |
| Requirement 1, "a per-repository lane cap is configuration; its shipped default is 1" | AC-F1-1, AC-F1-2, AC-F2-1, DM-2 | TC-LANECAP-001, TC-LANECAP-002, TC-LANECAP-007, TC-LANEBUDGET-004 |
| Requirement 2, "the cap allows it; the declared budget admits it; no live lane has needed more than one sync iteration" | AC-F1-2, AC-F3-1, AC-F4-1 | TC-LANECAP-002, TC-LANEBUDGET-001/002, TC-SYNCFACT-002 |
| Requirement 3, "`spend` reports 0 today, so nothing may be derived from it" | AC-F3-1, NG-2 | TC-LANEBUDGET-005 |
| Requirement 4, "the sync commit must satisfy the commit-range gate", and "CI is green on the pushed head before `result=pr-open`" | AC-F5-1, AC-F5-2, AC-F5-5 | TC-SYNCTAIL-002 (the ordered act, `PASS`/`SKIP` continue), TC-SYNCTAIL-004 (the gate's own `FAIL`/`ERROR` cells), TC-SYNCTAIL-009 (the merge subject the gate ignores), TC-SYNCTAIL-013 (the CI-only head read) |
| Requirement 5, "sweeping that lane's logs first" | AC-F7-1 | TC-LANECLOSE-001, TC-LANECLOSE-003 |
| Requirement 6, "worktree path and whether its branch is behind the base" on three surfaces | AC-F6-1 | TC-BEHIND-001..004 (the `worktreePath` join is delivered and asserted unchanged in TC-BEHIND-002) |
| The amendment's ordering, "the plan must be readable in the invoking checkout" | AC-F8-1, DM-9 | TC-MULTIREPO-001 (the read precedes the entry lookup), TC-MULTIREPO-002 (an absent or unreadable plan keeps `queue.entry.unobserved`) |

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

No HTTP/REST surface and no event-taxonomy kind, message or control frame is added (spec §8.1, §8.2): nothing to cover there, by absence. The interface growth is one prompt-required CLI command, one durable record kind, two evidence references, four configuration keys, three refusal rows and two additive optional members:

| ID | Element | TC ID(s) / note |
|----|---------|-----------------|
| DM-1 | Lane lease record and fold: `worktree` scope on the dispatch claim, append target `queue.leases:<repository>#<work item>`, fold per `(repository, ref)`, duplicate acquisition fails closed, one delivered snapshot read with an in-memory repository filter; `queue claim`/daemon stay `repo-exclusive` | TC-LANELEASE-001 (scope, key, identity, cap-1 fold), TC-LANELEASE-002 (per-lane fold, duplicate failure, terminal isolation), TC-LANELEASE-003 (read posture), TC-LANECAP-001 (cap-1 fold parity) |
| DM-2 | `lane.max-concurrent-lanes` (positive integer, default `1`; invalid is `config.value.invalid` naming the key; a value above `1` with `lane.disable-worktrees: true` also fails closed at configuration validation naming the key) | TC-LANEBUDGET-004 (validation and default), TC-LANECAP-007 (the worktree guard) |
| DM-3 | `lane.min-paid-balance-per-lane` (default `0`) and `lane.paid-balance` (absent); non-negative integers in minor units; the rule applies from the first lane; nothing derives from `spend` | TC-LANEBUDGET-001/002/003 (arithmetic), TC-LANEBUDGET-004 (validation), TC-LANEBUDGET-005 (no `spend` read) |
| DM-4 | `dispatch.lane-sync` (`delivery.dispatch.lane-sync.v1`, key `dispatch.lane-syncs:<ref>`): bounded members, four-value record set, `paths`/`cause`/`headAfter`/`iteration` presence rules plus the additive integer `pathsTotal` (present exactly when `conflicted`, naming the total before truncation) that the answer and any `--check` echo name from the record, ≤ 1024 UTF-8 bytes (production-length identifiers fit), append-only latest-wins, consumption decided by any record carrying `iteration`, an unreadable family failing closed with `state.*` | TC-SYNCFACT-001 (payload, bounds, validator refusals), TC-SYNCFACT-002 (any-record consumption), TC-SYNCFACT-003 (the fail-closed family), TC-SYNCFACT-004 (vocabularies), TC-SYNCTAIL-012 (the re-entry record) |
| DM-5 | `sync:<outcome>` and `sync-cause:<cause>` evidence references; foldable outcomes are the four record outcomes; the answer-only refusal folds nothing; ≤ 9 of 16 reserved | TC-SYNCFACT-004 |
| DM-6 | Additive optional `baseRef` on `dispatch.lane` | TC-BEHIND-002 (pre-change record absent), TC-BEHIND-004 (the fallback base), TC-LANELEASE-001 (written on every `active` record this invocation appends) |
| DM-7 | Additive optional `behind` on `dispatch status`, `lanes` and `board`; present exactly when computable; the delivered lane read plus the delivered park and lane-push reads, one bounded lane-sync family read **per lane-sync store** - exactly one on the repository's own store for `dispatch status` and `lanes`, and one per project store `board` lists (`board --all` may take one per project store), never a cross-store read on the invoking store for another project's lane - taken only when at least one listed lane of that store has a worktree path (zero when none of that store's listed lanes has one); ≤ 2 bounded local reads per lane; a pre-change store costs the delivered three reads plus at most one per listed store; zero network | TC-BEHIND-001 (presence and both renderings), TC-BEHIND-002 (absence and byte identity), TC-BEHIND-003 (posture and counts), TC-BEHIND-004 (comparison base), TC-LOCKSTEP-003 (the delivered counts unchanged) |
| DM-8 | Per-lane closeout rule and ordering, including per-lane queue removal | TC-LANECLOSE-001 (the fixture), TC-LANECLOSE-002 (refusals), TC-LANECLOSE-003 (ordering mutants, deferred deletion), TC-LANECLOSE-004 (per-lane queue removal) |
| DM-9 | `dispatch.multi-repository-unsupported` and its one bounded plan read, which precedes the queue-entry lookup | TC-MULTIREPO-001 (refusal and ordering), TC-MULTIREPO-002 (the unchanged path, including an absent plan keeping `queue.entry.unobserved`), TC-MULTIREPO-003 (member ref, one-member plan) |
| DM-10 | `lane.ci-wait` (non-negative integer ms, default `1800000`; `0` means one read and report; the report names the bound and the remedy, and that rule is pinned on the agent definition and the lifecycle prompt) | TC-LANEBUDGET-004 (validation and default), TC-SYNCTAIL-006 (the `0`, bounded and remedy arms), TC-SYNCTAIL-011 (the two-surface report pin), TC-SYNCTAIL-013 (the read window's scope) |
| DM-11 | The three new refusal rows, with `queue.lease-conflict` unchanged (capacity text only above cap 1) and `merge.transaction-aborted` reused for the sync merge's preconditions | TC-ERRTABLE-001, TC-LANECAP-004, TC-LANECAP-006 (capacity text only at cap > 1), TC-LANEBUDGET-001, TC-SYNCFACT-002, TC-MULTIREPO-001, TC-SYNCTAIL-003 (the precondition refusal row) |
| DM-12 | Additive optional `behind` and additive `consumed` on the `sync` answer object for every form; `--check` invents no outcome; absence of `behind` never changes the outcome token; `consumed` is a boolean always present, `true` exactly when any record in the lane's family carries `iteration`, computed from the one bounded family read the invocation already performs; the answer set stays five values; `--check` echoes no `iteration` member (it completed no merge) | TC-SYNCTAIL-007 (the `behind: true`/`false` arms and the no-`iteration` echo), TC-SYNCTAIL-008 (both members' presence rules, both values, both forms, no extra read) |
| API-1 (`sync <ref> [--check]`) | The command: grammar, machine and human answers, exits 0/1, no new error identity, five answer values with no CI member, the additive `behind` and `consumed` booleans, and the additive `pathsTotal` count on a `conflicted` answer | TC-SYNCTAIL-008 (contract), TC-SYNCTAIL-001/002 (outcomes), TC-SYNCTAIL-012 (re-entry), TC-SYNCTAIL-013 (no CI member), TC-PROMPTSURF-001 (registration) |
| API-2 (`dispatch status <ref>`) | Additive `behind` beside the delivered `worktreePath`, `park` and `lanePush` facts | TC-BEHIND-001/002/003 |
| API-3 (`lanes list \| show <ref>`, `board`) | Additive `behind` on each lane row through the delivered ref-keyed join shape | TC-BEHIND-001/002/003 |
| API-4 (`verify gates <ref> --head <sha>`) | The declared CI-only head mode: no pull-request resolution, the lifecycle and pull-request gates skipped, the delivered `verify gates` verdict (`pass \| fail \| unknown`) together with the delivered CI outcome and reason tokens, from which the tail derives exactly one of `green`/`red`/`pending`/`unknown`, no new verdict/reason/failure class; `--head` is accepted with `gates` only (`verify change` and `verify deploy` refuse it before any read) | TC-SYNCTAIL-013 (the mode's contract and the refused forms), TC-SYNCTAIL-002 step 7 and TC-SYNCTAIL-006 (the tail's binding) |
| EVT | No event-taxonomy kind, message or control frame is added (spec §8.2); the capsule's event kinds are unchanged | No new case; the delivered capsule suites ride `pnpm check`, and every refusal case asserts **zero** events appended |

The seam's exported `MERGE_GIT_OPERATIONS` union gains exactly one declared member for the append-only sync operation, so the union stays the truth of everything the seam performs: its two exact-array pins (`tests/structure/merge-contract.test.ts`, `tests/checks/merge-landing-retirement.test.ts`) move by one member and the no-force-capable pattern pin stays green (`TC-SYNCTAIL-009` step 8). No new DM or API id is introduced by that membership. The fetch is **not** a member: it is the sibling seam `packages/adapters/src/git/fetch.ts` (DEC-12), covered as a seam by `TC-FETCH-001` and kept out of the merge path by `TC-FETCH-002`, which runs the delivered `tests/checks/merge-branch-read-scan.test.ts` unchanged.

External integrations (spec §8.4) are covered at the seam only: the one base fetch is asserted through the new fetch seam's own argv, guards and bounds (`TC-FETCH-001`) and through the injected child runner's recorded argv, count and order in the tail (`TC-SYNCTAIL-002`, `TC-SYNCTAIL-010`, `TC-NOSHELL-001`); the two non-force pushes the same way (`TC-SYNCTAIL-002`, `TC-SYNCTAIL-009`, `TC-SYNCTAIL-010`); and the CI read through the recording `github-check-runs` transport behind the declared CI-only head mode (`TC-SYNCTAIL-002` step 7, `TC-SYNCTAIL-006`, `TC-SYNCTAIL-013`). The post-sync commit-range gate is **not** an integration seam: it is a lane-run instruction over the delivered script, pinned as an ordered instruction (`TC-SYNCTAIL-011`) and through the gate's own four verdict cells (`TC-SYNCTAIL-009` step 6 for `PASS`/`SKIP`, `TC-SYNCTAIL-004` for `FAIL`/`ERROR`) - no typed gate port exists or is asserted (TP-R7). No case opens a network connection or reads a real remote.

### 3.3 Non-Functional Coverage (NFR-#)

| NFR | Requirement | TC ID(s) / note |
|-----|-------------|-----------------|
| NFR-1 | Cap-1 fidelity: 0 changed refusal identities/exits/readiness/precedence outcomes, one lease per repository in the fold, the `queue.lease-conflict` detail and projection byte-identical (capacity text only at cap > 1), the per-lane queue removal byte-identical, the only payload delta the declared `leaseScope` | TC-LANECAP-001 (byte identity against the branch-point fixture), TC-LANECAP-004, TC-LANECAP-006, TC-LANECLOSE-004 (the cap-1 removal arm), TC-LANELEASE-001 (the `leaseScope` delta and nothing else), TC-LOCKSTEP-001/002, TC-ERRTABLE-001 |
| NFR-2 | Admission boundedness: one in-fence verified snapshot lease read, at most one lane-sync family read, at most one plan read, 0 new network calls before the claim, 0 appends on any refusal | TC-LANELEASE-003, TC-LOCKSTEP-003, TC-SYNCFACT-002, TC-MULTIREPO-001, TC-LANECAP-006 |
| NFR-3 | Claim atomicity: cap, budget and sync verdicts decided from facts read under the fence; 0 double-claims past the cap in a deterministic two-invocation interleaving | TC-LANECAP-005 |
| NFR-4 | Sync boundedness: exactly one fetch, at most one completed merge, at most one post-sync gate run **by the lane-run instruction** (zero typed gate acts), one synced-head push and one CI window of at most `lane.ci-wait` per evidence-sequence invocation, one delivered final push, every git act fixed-argv, literal non-shell, one attempt, 60 000 ms; a re-entered tail performs at most one fetch, one gate run, one synced-head push and one read window per invocation and **no merge** | TC-SYNCTAIL-010, TC-SYNCTAIL-009, TC-SYNCTAIL-004, TC-SYNCTAIL-012, TC-SYNCTAIL-013, TC-FETCH-001, TC-NOSHELL-001 |
| NFR-5 | Sync budget: at most one sync **merge** per lane for its whole life; a spent lane's default form still performs the one bounded fetch and behind test and appends one `up-to-date` record when the base is contained, answering the answer-only `sync-budget-exhausted` (no merge, no record) only when a merge would be needed; `--check` stays available; a consumed iteration in **any** record of the family counts, so a later `up-to-date` record cannot re-open the budget | TC-SYNCFACT-002 (including the mixed-family arm), TC-SYNCTAIL-008 (the answer-only arm and the `--check` arm), TC-SYNCTAIL-012 (re-entry: one fetch, one `up-to-date` record, no merge), TC-SYNCTAIL-010 (no retry, no second merge) |
| NFR-6 | Operator-surface posture: 0 network calls, 0 fences, 0 appends, 0 deletions per answer; the delivered lane read plus the delivered park and lane-push reads, one bounded lane-sync family read **per lane-sync store** - exactly one on the repository's own store for `dispatch status` and `lanes`, and one per project store `board` lists (`board --all` may take one per project store), never a cross-store read on the invoking store for another project's lane - taken only when at least one listed lane of that store has a worktree path (zero when none of that store's listed lanes has one), and at most two bounded local git invocations per lane; a pre-change store costs the delivered three reads plus at most one per listed store | TC-BEHIND-003, TC-LOCKSTEP-003 |
| NFR-7 | Output stability: delivered members and lines byte-identical when the additive members are absent; cap 1 byte-identical except `leaseScope`; the `sync` human form ≤ 16 lines and ≤ 2 KiB; the answer set stays five values, and the additive `behind` and `consumed` members never move the outcome token | TC-BEHIND-002, TC-LANECAP-001, TC-SYNCTAIL-008, TC-SYNCTAIL-013 |
| NFR-8 | Evidence integrity: ≤ 9 of 16 references reserved; the sync payload ≤ 1024 UTF-8 bytes; the `behind` fact carries no path or SHA beyond what the payloads already carry | TC-SYNCFACT-001 (bounds), TC-SYNCFACT-004 (reservation under an overflowing slice), TC-BEHIND-003 (the fact's content shape) |
| NFR-9 | Data integrity: the fold fails closed on a duplicate acquisition; a torn/unreadable ledger or an unreadable `dispatch.lane-sync` family keeps its delivered `state.*` identity and is never a queue refusal; no refusal appends | TC-LANELEASE-002 (duplicate failure and terminal isolation), TC-SYNCFACT-003 (the unreadable family fails closed and admits nothing), TC-LANECAP-006 (no refusal appends), TC-LOCKSTEP-001 (the delivered `state.*` cells) |
| NFR-10 | No-shell invariant: the `sync` command, the fetch seam and the closeout path stay inside the declared static surface set (zero script-path literals, zero `shell: true`, fixed argv); the sync merge stays in the merge seam and is proven by its own scans (the no-fetch scan, the no-force-capable pattern pin, the landing-retirement check), because the merge seam is not and cannot be on that surface - its `execFile` import is a rule-R3 hit | TC-NOSHELL-001, TC-SYNCTAIL-009, TC-FETCH-001, TC-FETCH-002 |
| NFR-11 | Closeout safety: 0 removals of an unmerged lane's worktree, 0 removals of another lane's worktree, 0 removals or releases of another lane's lease or queue entry, 0 silent log loss, the predicate evaluated on the closed-out lane's post-sweep state | TC-LANECLOSE-001/002/003/004 |
| NFR-12 | Deterministic refusal set: every refusal in spec §8.1 is a declared row with its exit and remediation; no `fallback.internal`; no new result token or derivation arm | TC-ERRTABLE-001, TC-SYNCTAIL-008 (grammar refusals use delivered identities), TC-MULTIREPO-003 (the delivered input row) |

## 4. Test Types and Layers

Per `.ai/rules/testing-strategy.md`. All suites are `bun:test` under `tests/**/*.test.ts`; every fixture is named `*.ts`, never `*.test.ts`.

| Layer | Framework / location | Role in this plan |
|-------|----------------------|-------------------|
| Unit / domain | `bun:test`, `tests/behaviour/*lease*.test.ts` and `tests/structure/*contract*.test.ts` | The lease fold and identity, the budget arithmetic as a pure predicate, the `behind` comparison-base rule as a pure function, DM-1/DM-3/DM-6 contract pins |
| Behaviour / integration (real command path) | `bun:test`, `tests/behaviour/dispatch-*.test.ts`, `tests/behaviour/queue-*.test.ts`, `tests/behaviour/closeout-*.test.ts`, `tests/behaviour/git-fetch-seam.test.ts` | The admission matrix, the two-worktree fixtures, the sync tail and its refusals and re-entry, the `sync` command contract, the CI-only head mode, the fetch seam's contract, the per-lane closeout and queue removal, the multi-repository refusal, the lockstep regression - all through the composed production program with injected seams |
| Conformance | `bun:test`, `tests/conformance/dispatch/*.test.ts` | Registry-proven admission rows (`TC-ADMIT-001..006` extended), the operator `behind` surface over a counted store, the zero-posture sweep, the sync-tail rows over the parity harness |
| Real-git suite | `bun:test`, `tests/behaviour/dispatch-sync-real-git.test.ts` and `tests/behaviour/git-fetch-seam-real-git.test.ts` over `tests/fixtures/dispatch/parity/temp-repo.ts` and `tests/fixtures/dispatch/parity/fetch-remote.ts` | The fetch and merge argv proven by git itself against temporary repositories, with a local bare repository as the fetch remote (a filesystem path, never a URL), and the fetch seam's own guards, timeout and refusal classification proven the same way - the only layer that proves an argv is one git accepts |
| Structure / contract pins | `bun:test`, `tests/structure/*.test.ts`, `tests/checks/*.test.ts` | Closed vocabularies (record and answer outcome sets, cause set, refusal rows), additive-only pins, the prompt-required count and its inventories, the doc-conformance phrase table, reference-page parity, the no-shell static scan, the merge seam's no-fetch scan, the reserved-word scan over the coined identifiers, the changeset invariant |
| Golden | `bun:test`, `tests/golden/*.test.ts` | `dispatch status`, `lanes list/show` and `board` byte stability when `behind` is absent, plus one additive snapshot when it is present; deliberate regeneration only |
| Static invariant (script) | `scripts/checks/no-shell-dispatch.ts` via `pnpm check:no-shell`; `scripts/checks/prompt-conformance.ts` via `pnpm check:prompt`; `scripts/checks/help-guide-coverage.ts` via `pnpm check:help` | NFR-10's home, the prompt-conformance rule set over the edited `pm.md` and the built lifecycle prompt, and the coverage matrix |
| Manual / content checks | Testing-strategy docs layer (traceability review, markdown/link review, YAML syntax) | TC-DOCCHECK-001: the reconciled pages, `TDR-0080`'s state, and the "no silent drift" reading |
| Aggregate gate | `pnpm check` | Final verification; evidence recorded with `TMPDIR=$PWD/tmp/tmpdir` |

Fixture strategy, applicable to every automated layer: the lease, lane, sync and push families are seeded through the delivered record builders; the store is the delivered temporary state root wrapped in `countStore`; the clock is an injected instant so every `recordedAt`, `heartbeatAgeMs` and `earliestTakeoverAt` is deterministic; the dispatch `delay` is the fence latch from `tests/fixtures/dispatch/parity/interleave.ts`, so concurrency is deterministic by hand-off and never by scheduler luck or a sleep; the child runner records argv, count and order; the provider transports (the CI check-run read) record their requests. **No act under test starts a real child process except in `TC-SYNCTAIL-009`, `TC-FETCH-001`, `TC-SYNCTAIL-004` and the two-worktree fixtures of `TC-LANECAP-002` and `TC-LANECAP-003`**, where git (and, in `TC-SYNCTAIL-004`, the delivered gate script) is the point: linked worktrees and a temporary clone are built by the delivered sibling seam, a local bare repository is the only "remote" (a path), the fetch seam is exercised with its default runner and default timeout, and the gate script is run as-is against temporary repositories seeded with the repository's own commitlint configuration (TP-R17). No case opens a network connection, reads a real remote, or asserts a wall-clock duration.

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Type | Level | Priority | AC Coverage |
|-------|-------|------|-------|----------|-------------|
| TC-LANELEASE-001 | The lane lease is a `worktree`-scope lease under a per-lane key; cap 1 folds one lease per repository | Happy Path | behaviour + structure | High | AC-F1-1, DM-1, NFR-1 |
| TC-LANELEASE-002 | The per-lane fold: two lanes coexist, a duplicate acquisition fails closed, terminal records are lane-scoped | Corner Case | behaviour + unit | High | AC-F1-2, AC-F9-1, DM-1, NFR-9 |
| TC-LANELEASE-003 | The claim's read posture: one verified snapshot, delivered classification, in-memory repository filter | Corner Case | behaviour (counted store) | High | AC-F1-1, AC-F9-1, DM-1, NFR-2 |
| TC-LANECAP-001 | **Ticket AC-1 pin**: cap 1 refuses a second work item with the delivered `queue.lease-conflict`, byte for byte | Regression | behaviour + conformance | High | AC-F1-1, F-2, DM-11, NFR-1 |
| TC-LANECAP-002 | **Ticket AC-1 fixture**: cap 2 admits two lanes in two worktrees, main checkout on the base branch | Happy Path | behaviour (real git worktrees) | High | AC-F1-2, F-1, F-2, DM-1 |
| TC-LANECAP-003 | **Ticket AC-2 fixture**: a second dispatch of a live work item from another worktree refuses `queue.single-flight` naming the holder, with the claim invoked exactly once | Negative | behaviour (real git worktrees) | High | AC-F1-3, F-9, NFR-2 |
| TC-LANECAP-004 | A live `repo-exclusive` lease fills every slot and reads the full cap, even at cap 2 (NG-7, AC-F2-2) | Edge Case | behaviour + conformance | High | AC-F1-1, AC-F2-2, AC-F9-1, NG-7 |
| TC-LANECAP-005 | Atomic admission: the deterministic two-invocation interleaving admits nothing past the cap | Corner Case | behaviour (fence latch) | High | AC-F1-2, NFR-3 |
| TC-LANECAP-006 | Every admission refusal is pre-session; capacity text appears only above cap 1 and reads `cap:<n>; live:<n>` | Negative | behaviour + conformance | High | AC-F1-1, AC-F1-2, AC-F2-2, DM-11, NFR-2, NFR-12 |
| TC-LANECAP-007 | The worktree guard: a cap above 1 with `lane.disable-worktrees: true` is refused at configuration validation; cap 1 is unchanged | Negative | behaviour + structure | High | AC-F2-1, AC-F9-1, DM-2, NFR-12 |
| TC-LANEBUDGET-001 | **Ticket AC-4 fixture (budget)**: a positive floor with no declared balance refuses `queue.budget-unmet`, fail closed | Negative | behaviour | High | AC-F3-1, DM-3, DM-11 |
| TC-LANEBUDGET-002 | The floor arithmetic boundary: below `floor × (live + 1)` refused, at the total admitted | Edge Case | behaviour + unit | High | AC-F3-1, DM-3 |
| TC-LANEBUDGET-003 | A zero floor always funds the lane | Happy Path | behaviour | Medium | AC-F3-1 |
| TC-LANEBUDGET-004 | The four `lane.*` keys validate and default as declared | Negative | behaviour + structure + checks | High | AC-F3-1, DM-2, DM-3, DM-10 |
| TC-LANEBUDGET-005 | Nothing reads `spend` on the admission path | Corner Case | behaviour + structure | High | AC-F3-1, NG-2 |
| TC-SYNCFACT-001 | The `dispatch.lane-sync` record is bounded, identifier-only, append-only and validated | Corner Case | behaviour + contract | High | AC-F5-1, DM-4, NFR-8 |
| TC-SYNCFACT-002 | **Ticket AC-4 fixture (sync)**: a consumed iteration in **any** record of the lane's family refuses the second lane with `queue.sync-budget-exhausted` (including `synced` then a later `up-to-date`) | Negative | behaviour + conformance | High | AC-F4-1, DM-4, NFR-2 |
| TC-SYNCFACT-003 | The no-consumption arms: no record, an `up-to-date`-only family and a `conflicted`-only family, beside the fail-closed unreadable family | Edge Case | behaviour + conformance | High | AC-F4-1, NFR-9 |
| TC-SYNCFACT-004 | Two vocabularies: four record outcomes, five answers, a fold that draws only from a record, and an answer-only refusal that merges nothing | Corner Case | behaviour + contract | High | AC-F4-1, AC-F5-1, AC-F5-5, DM-4, DM-5, NFR-5, NFR-8 |
| TC-SYNCTAIL-001 | **Ticket AC-3 no-regression arm**: a never-synced up-to-date lane answers `consumed: false` and adds no merge, no gate run, no synced-head push and no pre-PR CI read | Regression | behaviour | High | AC-F5-3, NFR-1, NFR-4 |
| TC-SYNCTAIL-002 | **Ticket AC-3 fixture**: behind - fetch, append-only merge, record, gate, synced-head push, CI green, pull request on that head | Happy Path | behaviour (injected transport) | High | AC-F5-1, DM-4, NFR-4 |
| TC-SYNCTAIL-003 | The merge refused: a conflict's paths, the unmet preconditions (the clean-tree definition: tracked or staged and merge/rebase refuse, an untracked file does not), no half-merge, no pull request | Negative | behaviour | High | AC-F5-2, DM-4, NFR-5 |
| TC-SYNCTAIL-004 | The post-sync gate's `FAIL` and unresolved `ERROR`: a lane-run verdict stops the tail with the gate's own words, and the typed stack runs no gate | Negative | real gate behaviour + structure | High | AC-F5-2, NFR-4 |
| TC-SYNCTAIL-005 | A refused synced-head push stops the tail, claims no mergeability and creates no pull request | Negative | behaviour | High | AC-F5-2, NG-5 |
| TC-SYNCTAIL-006 | CI red, pending at the bound, and unknown at the bound each stop the tail naming the observed verdict, read through `verify gates <ref> --head <sha>`; the report names the bound and the remedy | Negative | behaviour (injected clock) | High | AC-F5-2, AC-F5-5, DM-10, RSK-6 |
| TC-SYNCTAIL-007 | The post-final `sync <ref> --check`: no fetch, no merge, no record; `behind: true`/`behind: false` on the answer and no invented outcome; with no recorded base it answers `failed`/`unclassified` and the tail skips the re-check | Corner Case | behaviour | High | AC-F5-6, AC-F5-1 |
| TC-SYNCTAIL-008 | The `sync` command contract: grammar, both answer forms, exits, bounds, redaction, five answer values with no CI member, the `behind` and `consumed` presence rules (both values on the default and `--check` forms), the `pathsTotal` count on a `conflicted` answer, and the base-resolution order | Contract | behaviour + structure | High | AC-F5-1, AC-F5-5, AC-F5-6, API-1, DM-6, DM-12, NFR-7 |
| TC-SYNCTAIL-009 | **Real-git arm**: the fetch and merge argv are ones git accepts; the sync is a merge, never a rebase; the gate's `PASS`/`SKIP` cells are produced with the repository's own commitlint configuration seeded | Happy Path + Negative | real-git behaviour | High | AC-F5-1, NFR-4, NFR-10 |
| TC-SYNCTAIL-010 | The tail's bounds: per invocation one fetch, at most one merge, at most one gate, one synced-head push and one CI window (the delivered final push separate), one attempt each; a re-entry merges nothing | Corner Case | behaviour | High | AC-F5-1, AC-F5-2, AC-F5-3, AC-F5-4, NFR-4, NFR-5 |
| TC-SYNCTAIL-011 | The ordered `pr_creation` tail is pinned on the agent definition and the lifecycle prompt, keyed on the `consumed` answer member, with a planted inversion that must fail; the GH-416 evidence-push pin is re-keyed, never relaxed | Contract | structure + doc-conformance | High | AC-F5-1, AC-F5-2, DEC-5 |
| TC-SYNCTAIL-012 | **Re-entry after each downstream stop**: the corrected lane fetches, tests, appends one `up-to-date` record, answers `up-to-date` with `consumed: true` and reaches the pull request; a behind spent lane answers `sync-budget-exhausted` with no merge and no record | Corner Case | behaviour (injected transports) | High | AC-F5-4, F-4, DM-4, NFR-5, RSK-13 |
| TC-SYNCTAIL-013 | **The CI-only head mode**: `verify gates <ref> --head <sha>` resolves no pull request, skips the lifecycle and pull-request gates, returns the delivered `pass`/`fail`/`unknown` verdict with its CI outcome and reason tokens, derives exactly one `green`/`red`/`pending`/`unknown` label with no new verdict, reason or failure class, adds no CI member to `sync`, and refuses the flag on `verify change`/`verify deploy` before any read | Contract | behaviour + structure | High | AC-F5-5, API-4, NFR-12, NG-13 |
| TC-FETCH-001 | The fetch seam's house style: fixed argv, literal non-shell, one attempt, the 60 000 ms default, the non-interactive and remote-name guards, honest refusals - proven against a local bare repository | Happy Path + Negative | real-git behaviour + contract | High | AC-F5-1, NFR-4, NFR-10, RSK-14, DEC-12 |
| TC-FETCH-002 | The merge seam stays network-free: its no-fetch scan is green unchanged, and the no-shell surface set covers the new seam | Regression | checks (static scan) | High | NFR-10, NG-12, DEC-12 |
| TC-BEHIND-001 | **Ticket AC-5 fixture**: `behind` is present on all three surfaces when computable | Happy Path | conformance + golden | High | AC-F6-1, DM-6, DM-7 |
| TC-BEHIND-002 | Absence is byte-identical on all three surfaces | Regression | conformance + golden | High | AC-F6-1, DM-7, NFR-7 |
| TC-BEHIND-003 | The read posture: at most two bounded local reads per lane, zero network, fence, append or delete | Corner Case | conformance | High | AC-F6-1, DM-7, NFR-6, NFR-8 |
| TC-BEHIND-004 | The comparison-base preference: the newest lane-sync `baseHead`, then the lane record's `baseRef` | Edge Case | behaviour + unit | High | AC-F6-1, DM-6, DM-7 |
| TC-LANECLOSE-001 | **Ticket AC-6 fixture**: closeout of lane A among two live lanes removes only A's worktree, after A's own merge and sweep | Happy Path | behaviour | High | AC-F7-1, DM-8, NFR-11 |
| TC-LANECLOSE-002 | An unmerged, missing or foreign worktree is refused without removing anything | Negative | behaviour | High | AC-F7-1, DM-8, NFR-11 |
| TC-LANECLOSE-003 | The ordering is load-bearing (mutants) and the deferred branch deletion is lane-scoped | Canary | checks (mutation) + behaviour | High | AC-F7-1, NFR-11 |
| TC-LANECLOSE-004 | **Per-lane queue removal**: at cap 2 a landed lane's queue entry is removed while the sibling's lease is live and stays untouched; cap 1 is byte-identical | Happy Path + Regression | behaviour | High | AC-F9-3, DM-8, NFR-11 |
| TC-MULTIREPO-001 | **The amendment fixture**: a two-member plan refuses `dispatch.multi-repository-unsupported` before the claim | Negative | behaviour | High | AC-F8-1, DM-9, DM-11 |
| TC-MULTIREPO-002 | An absent or unreadable plan keeps today's `queue.entry.unobserved`; an unparseable or member-less plan is byte-identical | Regression | behaviour | High | AC-F8-1, DM-9 |
| TC-MULTIREPO-003 | A member ref keeps the delivered grammar refusal; a one-member plan is not refused by this rule | Edge Case | behaviour | High | AC-F8-1, DM-9, NFR-12 |
| TC-LOCKSTEP-001 | **Lockstep regression**: every delivered cap-1 lease, takeover, release, park, renewal and `leaseHolder` outcome equals today | Regression | behaviour + conformance | High | AC-F9-1, AC-F1-1, AC-F1-3, NFR-1, NFR-9 |
| TC-LOCKSTEP-002 | Readiness (`repo-free`) and precedence: slot arithmetic at cap 1 and cap 2 | Regression | behaviour + unit | High | AC-F9-1, NFR-1 |
| TC-LOCKSTEP-003 | Read counts and posture at admission and on the three queries, at both caps | Corner Case | behaviour (counted store) | High | AC-F9-1, NFR-2, NFR-6 |
| TC-PROMPTSURF-001 | `sync` is the thirtieth prompt-required command, composed, helped, paged and inventoried | Regression | structure + checks | High | AC-F9-2, API-1 |
| TC-PROMPTSURF-002 | Every pinned prompt-required count and tail moves in one change, and nothing else does | Regression | structure + checks | High | AC-F9-2 |
| TC-DOCCHECK-001 | The reconciled pages and `TDR-0080` state the change, and nothing silently drifts | Manual | docs content check | High | AC-F9-2 |
| TC-ERRTABLE-001 | Three new rows with their projections; `queue.lease-conflict` and `merge.transaction-aborted` unchanged; no new token, arm, source, field or CI verdict | Regression | checks + contract | High | DM-11, NFR-12, AC-F1-1, AC-F3-1, AC-F4-1, AC-F8-1 |
| TC-NOSHELL-001 | The no-shell invariant covers the sync command, the fetch seam and both pushes; the sync merge is proven by the merge seam's own scans | Corner Case | static + behaviour | High | AC-F5-1, NFR-10, NG-5 |
| TC-VOCAB-001 | No identifier this change coins carries the reserved word, and the scan's population is enumerated from the declared contracts | Regression | checks (structural scan) | High | DEC-10, NG-9, ODR-0006 |
| TC-RELGATE-001 | The standing lockstep changeset exists before the first gate run | Regression | checks | High | §18, Appendix G, RSK-12 |

### 5.2 Scenario Details

#### TC-LANELEASE-001 - The lane lease is a `worktree`-scope lease under a per-lane key; cap 1 folds one lease per repository

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, DM-1, NFR-1, DEC-1
**Test Type(s)**: Integration (real command path over an injected store), Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/queue-lane-lease.test.ts` (new); the fold in `packages/core/src/domain/queue-lease.ts`; the claim in `packages/core/src/app/queue.ts`; the contract set in `packages/core/src/contracts/queue.ts`
**Tags**: @backend

**Preconditions**:

- One queue entry for work item A in repository R, one owner-hold-free fixture, an injected clock, and a temporary state store.
- The branch-point constants captured as fixture facts: `QUEUE_LEASE_SCOPES` (`["repo-exclusive", "worktree"]`) and `QUEUE_IMPLEMENTED_LEASE_SCOPES` (today `["repo-exclusive"]`).

**Steps**:

1. Claim the dispatch lane for A; read the appended record and assert `scope: "worktree"`, `repository: R`, `ref: A`, `holder: "dispatch"`, the delivered `runner`/`weightClass`/`ttlMs` members, and a `leaseId` of the delivered `repository#holder@acquiredAt` shape.
2. Assert the append target is `queue.leases:<R>#<A>` (one key per lane) and that the record's own `repository` member still names R.
3. Fold the ledger; assert exactly one active lease for R at cap 1, with the same `leaseId` and the same readiness/precedence inputs as the branch point.
4. Claim through the sibling `queue claim` for the same repository; assert its record reads `scope: "repo-exclusive"` under the delivered repository key and folds exactly as today.
5. Assert the implemented-scope set grew by exactly one member (`worktree`) and that no other constant moved: `QUEUE_LEASE_SCOPES` is byte-identical, and the only lane-lease payload value that differs from a `queue claim` lease is `scope`.

**Expected Outcome**:

- The lane lease is truthful about its scope and its key, the operator path is untouched, and cap 1 folds the same one lease per repository with `leaseScope` as the single declared value delta (spec §8.5, NFR-1).

**Notes / Clarifications**:

- The `leaseScope` value is asserted as the **only** delta by comparing the two records member by member; a second differing member is the defect this case exists to catch (spec §4.1's metric row).

#### TC-LANELEASE-002 - The per-lane fold: two lanes coexist, a duplicate acquisition fails closed, terminal records are lane-scoped

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-2, AC-F9-1, DM-1, NFR-9, RSK-3, RSK-11
**Test Type(s)**: Integration (real command path), unit (the fold)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/queue-lane-lease.test.ts` (new) for the command path, plus a unit cell over `foldActiveLeases`; `tests/behaviour/queue-lease.test.ts` (`TC-LEASE-004` duplicate refusal) is extended with the per-lane shape
**Tags**: @backend

**Preconditions**:

- Two entries, A and B, in one repository R; the cap set to 2 for the coexistence arms and 1 for the fold-parity arm.
- Seeded ledgers for each arm, built from the delivered record builders: two acquisitions (A and B); a duplicate acquisition for one `(repository, holder, acquiredAt)`; a release record for A only; a takeover record for B only; a pre-change single-lease store; a torn record.

**Steps**:

1. Fold the two-acquisition ledger; assert two active leases, one per `(R, ref)`, each naming its own holder, lease id and heartbeat age, in the delivered deterministic order.
2. Fold the duplicate-acquisition ledger; assert the fold returns the delivered failure (`undefined`) and the claim path classifies it as the delivered corrupted-history failure, never as a queue refusal.
3. Fold the release-for-A ledger; assert A is gone and B is still active, with B's `leaseId` and heartbeat untouched (release is lane-scoped, not repository-scoped).
4. Fold the takeover-for-B ledger; assert B's active lease is the takeover record and A's is unchanged.
5. Fold the pre-change single-lease store; assert exactly one active lease for R, identical to the delivered result.
6. Assert two lanes of one repository never share an append key, and that the park and lane records (both keyed per ref) are written under distinct keys for A and B.

**Expected Outcome**:

- The fold keeps at most one active lease per lane and fails closed on a duplicated history; terminal operations affect one lane only; a pre-change store folds to the same single lease (spec RSK-3, RSK-11, NFR-9).

#### TC-LANELEASE-003 - The claim's read posture

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, AC-F9-1, DM-1, NFR-2
**Test Type(s)**: Integration (counted store), structure pin
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/queue-lane-lease-read-cost.test.ts` (new) + `tests/behaviour/queue-single-flight-read-cost.test.ts` (Existing - Update: the per-lane arm)
**Tags**: @backend

**Preconditions**:

- `countStore` around a real store holding two lane leases and their entries; a recording store edge; no provider transport composed.

**Steps**:

1. Measure `readRecords` deltas for one dispatch claim; assert exactly one verified snapshot read and no second store read (the delivered bound), with the ledger classified by the delivered `queue.leases:` prefix, `queue.lease` kind and schema.
2. Assert the repository filter happens in memory: seed leases for two repositories in one snapshot and assert the fold is filtered to the addressed repository with no per-key loop and no additional read.
3. Assert the per-lane append target is still classified by the delivered prefix (a `queue.leases:<R>#<ref>` key begins with `queue.leases:`), so no new classification arm or read primitive exists.
4. Assert zero network calls, zero provider reads and zero spawns before the claim.
5. Assert a pre-change store (one lease per repository, delivered key) classifies and folds identically.

**Expected Outcome**:

- The per-lane key and fold add no read: one snapshot, the delivered classification, an in-memory filter (spec F-1 "The read", DM-1, NFR-2).

#### TC-LANECAP-001 - Ticket AC-1 pin: cap 1 refuses a second work item with the delivered `queue.lease-conflict`, byte for byte

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-2, AC-F1-1, DM-11, NFR-1, RSK-3, G-1
**Test Type(s)**: Integration (real command path), conformance (the delivered refusal row)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-lane-cap.test.ts` (new) + `tests/conformance/dispatch/dispatch-parity-admission.test.ts` (Existing - Update: the cap-1 cap row beside `TC-ADMIT-002`); the byte-identity fixture `tests/fixtures/dispatch/lease-conflict-cap-1.json` (new, captured at the branch point)
**Tags**: @backend, @api

**Preconditions**:

- A live lane for work item A in repository R, claimed through the dispatch claim at `lane.max-concurrent-lanes` unset (default 1), with a live heartbeat at an injected instant.
- The committed byte-identity fixture, captured **before** the cap work: the delivered bounded `summary` string `holder:<holder>; lease:<leaseId>; heartbeatAgeMs:<n>; earliestTakeoverAt:<iso>` and the delivered `conflict` projection members (`holder`, `leaseId`, `acquiredAt`, `heartbeatAgeMs`, `earliestTakeoverAt`).
- A recording worktree port, a recording spawn port, a counted store and a capsule-event counter.

**Steps**:

1. Dispatch work item B of the same repository; assert exit `1`, `kind: "queue"`, code `queue.lease-conflict`.
2. Assert the bounded detail string **equals** the fixture string byte for byte, including member order and separators, and assert it contains no `cap:` and no `live:` substring.
3. Assert the `conflict` projection has exactly the five delivered members with the delivered values (no sixth member, no renamed member).
4. Assert zero appends: no lease record, no lane record, no attempt record, no sync record, no capsule event.
5. Assert zero spawns and zero worktree provisions, and that the fold still returns exactly one active lease for R.
6. Assert the delivered `TC-LEASE-005 conflict identity` cell in `queue-lease.test.ts` still passes unchanged, so the detail shape has one home and this case pins the cap-1 path against it.

**Expected Outcome**:

- At the shipped default the refusal is today's, byte for byte, and nothing was written or started - the ticket's first regression pin (spec AC-F1-1, NFR-1, §8.5).

**Notes / Clarifications**:

- TP-R6: the fixture is captured from the branch point and committed before the implementation lands. A later delivery that changes the delivered detail must change this fixture deliberately; the case compares against the committed file, not against a value computed by the implementation under test.

#### TC-LANECAP-002 - Ticket AC-1 fixture: cap 2 admits two lanes in two worktrees

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-2, AC-F1-2, DM-1, DM-2, G-1, G-2
**Test Type(s)**: Integration (real git worktrees), conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-lane-cap.test.ts` (new); the worktree seam and `laneWorktreePath` in `packages/core/src/domain/lane-worktree-plan.ts`; provisioning in `packages/cli/src/production.ts`; the real-git fixture `tests/fixtures/dispatch/parity/temp-repo.ts`
**Tags**: @backend, @git

**Preconditions**:

- A temporary real clone of a base branch with at least two commits, created through the delivered fixture helper with an isolated git configuration (TP-R5).
- Two queue entries, A and B, in that repository; `lane.max-concurrent-lanes: 2`; `lane.min-paid-balance-per-lane` unset (floor 0); no lane-sync record for A; the base branch recorded as `baseRef`.
- Injected: the clock, the store, the delayed fence, the session spawn port and the harness port. The worktree provisioning is **real** (a real linked worktree), because the fixture's claim is that two worktrees exist at two paths.

**Steps**:

1. Dispatch A at cap 2; assert the claim acquired, A's lease reads `worktree` under `queue.leases:<R>#A`, and A's worktree exists at `<worktree-root>/<checkout-basename>-A` with the lane record's `worktreePath` and `baseRef` naming the base branch.
2. Dispatch B; assert the claim acquired without any refusal, B's lease reads `worktree` under `queue.leases:<R>#B`, and B's worktree exists at its own path with a distinct directory name.
3. Fold the ledger; assert two active leases for R, one per work item, with distinct append keys and distinct lease ids.
4. Assert the main checkout is untouched: its `HEAD` is the base branch's tip, its working tree is clean, and its branch is the base branch (not a change branch), while both worktrees are detached at the base tip.
5. Assert the spawn port recorded exactly two sessions, one per work item, each with its own worktree as the working directory.
6. Assert the run used no refusal identity at all, and that neither lane's record carries a terminal marker.

**Expected Outcome**:

- Two lanes of two work items run concurrently in two worktrees while the main checkout stays on the base branch - the ticket's second half of AC-1 (spec Flow 2, AC-F1-2).

**Notes / Clarifications**:

- The fixture uses real worktrees and a real clone but injected transports for everything else: the claim's admission fact, the budget read and the sync read are facts, not processes. No network is reachable: the clone has no remote, or only a local path.
- TP-R5 declares this fixture shape. A suite that stubs worktree provisioning would assert nothing about the ticket's "two worktrees" claim.

#### TC-LANECAP-003 - Ticket AC-2 fixture: a second dispatch of a live work item from another worktree

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-9, AC-F1-3, DM-1, NFR-2, G-1
**Test Type(s)**: Integration (real git worktrees), conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-single-flight.test.ts` (Existing - Update: the cross-worktree cell beside `TC-QLC-040`); `tests/behaviour/dispatch-lane-cap.test.ts` (new) for the fixture setup; the state root resolved over the clone's common git directory
**Tags**: @backend, @git

**Preconditions**:

- One temporary clone with two linked worktrees (worktree 1 and worktree 2), both resolving the same clone identity and the same state root through the common git directory.
- A live lane for A started from worktree 1 (its lease written under the shared state root), `lane.max-concurrent-lanes` at 2 so the cap cannot explain the refusal.
- A recording spawn port, a recording worktree port, a counted store and a capsule-event counter.

**Steps**:

1. From worktree 2, dispatch A; assert exit `1`, code `queue.single-flight`, and `detail.holder` equals the live holder recorded by worktree 1's lease (`dispatch`).
2. Assert the state root both invocations resolved is identical (asserted as an equality of the resolved identity), which is why the predicate can see the other worktree's lease at all.
3. Assert zero spawns, zero worktree provisions, zero lease appends, zero lane appends, zero attempt appends and zero events.
4. Assert the claim is invoked **exactly once** (a counting claim port) and that the refusal is decided inside its fence: no lease, lane, attempt or event is appended by that invocation. The pre-claim predicate (`dispatchAdmissionRefusal`) is not the production path and must not be described or asserted as one (R14, spec §2.1, Appendix A).
5. Repeat at `lane.max-concurrent-lanes: 1`; assert the same identity, the same `detail.holder` and the same one claim invocation, so single flight is a property of the work item at every cap.

**Expected Outcome**:

- A work item with a live lane is a single flight across the worktrees of one clone, the refusal names the holder, and the verdict is produced by the one in-fence claim rather than by a pre-read (spec Flow 3, AC-F1-3, NFR-2).

#### TC-LANECAP-004 - A live `repo-exclusive` lease fills every slot, even at cap 2

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-9, AC-F1-1, AC-F2-2, AC-F9-1, NG-7, DM-1, DM-11
**Test Type(s)**: Integration (real command path), conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-lane-cap.test.ts` (new) + `tests/conformance/dispatch/dispatch-parity-admission.test.ts` (Existing - Update: one row); the claim in `packages/core/src/app/queue.ts`
**Tags**: @backend, @api

**Preconditions**:

- A live `repo-exclusive` lease in repository R acquired through the operator `queue claim` (holder `operator`), heartbeating at the injected instant; `lane.max-concurrent-lanes: 2`; two other queue entries A and B in R.

**Steps**:

1. Dispatch A; assert `queue.lease-conflict` at exit 1 with the delivered four detail fields naming the operator holder, **followed by** the capacity text `cap:2; live:2` - the `repo-exclusive` lease fills every slot, so `live` reads the full cap and the requesting work item is not itself live (R20, spec F-2 step 2).
2. Dispatch B; assert the same refusal and the same detail (the cap value is irrelevant once every slot is filled), and that the named holder and lease remain the deterministic operator lease.
3. Assert the decided order of the capacity fields: the delivered four fields keep their delivered order and the two capacity fields are appended after them, so a consumer that parses the delivered prefix is unaffected.
4. Dispatch the operator's own work item through the dispatch family; assert `queue.single-flight` naming the operator holder (the same predicate as TC-LANECAP-003).
5. Release the operator lease through the delivered release path; assert A is then admitted at cap 2 and B after it (two lanes, the cap allows).
6. Assert the operator `queue claim` path's own behaviour is unchanged: it still claims `repo-exclusive`, still refuses a live other-ref lease with the delivered conflict **without** capacity text (the operator path's detail is not a lane admission decision), and still renews only its own same-ref lease.

**Expected Outcome**:

- A `repo-exclusive` lease means one lane per repository for the operator and daemon paths, it fills every lane slot regardless of the cap, and the capacity text tells the truth about that (`live` reads the full cap) without moving the delivered detail prefix (spec F-2 step 2, AC-F2-2, NG-7, RSK-1).

#### TC-LANECAP-005 - Atomic admission: the deterministic two-invocation interleaving

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F1-2, NFR-3, RSK-2
**Test Type(s)**: Integration (real command path over the fence latch)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-lane-cap-atomicity.test.ts` (new) over `tests/fixtures/dispatch/parity/interleave.ts` (the delivered latch) and `tests/fixtures/dispatch/parity/harness.ts`
**Tags**: @backend

**Preconditions**:

- The delivered fence latch: the first arrival at a `claim-fence` wait parks until the latch is released, and the release is wired to the winning invocation's live-lease append. Determinism comes from that hand-off, never from a sleep.
- Two queue entries A and B in one repository; a store that records append order; the injected clock.

**Steps**:

1. **Cap 1 arm**: start both invocations; park the first; let the second (or the first, by the latch's declared rule) win and append its lease; release the parked wait. Assert exactly one admitted lane, exactly one `queue.lease-conflict` for the other work item, exactly one lease record, and zero double-claims.
2. **Cap 2 arm**: repeat with `lane.max-concurrent-lanes: 2`; assert both admitted, two lease records under two per-lane keys, and still zero double-claims: the second verdict was decided from the lease read **inside** the fence, after the first append.
3. **Budget arm**: at cap 2 with a floor and a balance that funds exactly one further lane, park the first invocation, let the second append, release; assert the second decision re-reads the live count and refuses `queue.budget-unmet` if the funding no longer covers it, and never admits past the funded total.
4. **Sync arm**: at cap 2 with one live lane that has a consumed iteration, assert the parked invocation's re-decision reads the sync family inside the fence and refuses `queue.sync-budget-exhausted` rather than admitting on a pre-read fact.
5. **Fence contention**: assert the delivered bounded wait and re-decision still hold (recorded waits, never surfaced to the caller), and that a persistent fence holder yields the delivered `state.*` kind with zero records (the delivered `TC-ADMIT-003/004` behaviour).
6. Assert every arm appended no attempt, lane or event for a refused invocation.

**Expected Outcome**:

- No claim is admitted past the cap, and no verdict is decided from a fact read before the fence - the property a pre-read implementation cannot survive (NFR-3, RSK-2, spec Appendix B).

#### TC-LANECAP-006 - Every admission refusal is pre-session; capacity text appears only above cap 1

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F1-1, AC-F1-2, AC-F2-2, DM-11, NFR-2, NFR-12, §21
**Test Type(s)**: Integration (real command path), conformance (the refusal table)
**Automation Level**: Automated
**Target Layer / Location**: `tests/conformance/dispatch/dispatch-parity-admission.test.ts` (Existing - Update: the pre-session zero-effect sweep) + `tests/behaviour/dispatch-admission-preflight.test.ts` (Existing - Update: the ordering of the refusal classes) + `tests/behaviour/dispatch-lane-cap.test.ts` (new: the capacity-text cells)
**Tags**: @backend, @api

**Preconditions**:

- One fixture per refusal: `queue.single-flight` (live same-ref), `queue.lease-conflict` (cap reached), `queue.budget-unmet` (floor not funded), `queue.sync-budget-exhausted` (consumed iteration).
- Recording ports for spawn, worktree provisioning, store append and capsule events; the delivered refusal table.

**Steps**:

1. For each refusal, assert exit `1`, the declared identity, and one bounded single-line detail.
2. For each refusal, assert zero spawns, zero worktree provisions, zero lease appends, zero lane appends, zero attempt appends, zero sync records and zero capsule events.
3. Assert the refusal is decided before the session starts: the spawn port is never invoked, and the harness port is never asked to create a session.
4. **Capacity text**: at cap 1 assert the `queue.lease-conflict` detail contains no `cap:`/`live:`; at cap 2 with **two** live lanes, assert a third work item's refusal carries the delivered four fields **followed by** `cap:2; live:2`, and that the named holder and lease are the deterministic newest other-ref live lease (latest `acquiredAt`, then `leaseId`); assert the identity, exit, category, summary and remediation are unchanged in both arms, and that at cap 3 with two live lanes **no** refusal occurs (the cap allows the lane; the third dispatch is admitted, which is the negative control that keeps this arm non-vacuous).
5. Assert no refusal case appends a partial record and no case leaves a worktree, a branch or a session behind, so a refused dispatch is observationally absent from the store and the clone.
6. Assert none of the four is a `fallback.internal` and each maps to its declared error-table projection (the full row assertions live in TC-ERRTABLE-001).
7. **The composed production arms (R49, review M4)**: drive the cap, budget and sync-admission refusals through the **production composition** (`claimDispatchLease` as composed in `packages/cli/src/production.ts`, with the in-fence order of Appendix B), not a test-local predicate and not an error-table lookup, and assert the same identity, exit and zero-effect shape. State that the three parity rows behind cap 1, cap 2 and sync admission are the **production claim's** rows, exercised by the composition, not the error table alone.

**Expected Outcome**:

- Refusals are pre-session and silent in the store; capacity facts appear only when the cap exceeds 1 and read the truthful lane count, and the cap/budget/sync refusals are exercised through the production claim composition rather than the error table alone (spec F-2, AC-F2-2, DM-11, §8.1 "Admission refusals", R49).

#### TC-LANECAP-007 - The worktree guard: a cap above 1 with worktrees disabled is refused at configuration validation

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-9, AC-F2-1, DM-2, NFR-12, DEC-13, RSK-1
**Test Type(s)**: Integration (config resolution over the real command path), structure (the config contract's declared values)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/config-lane.test.ts` (Existing - Update: `TC-ECON-071`'s invalid matrix gains the guard arm) + `tests/structure/config-contract.test.ts` (Existing - Update: the guard's declared condition) + `tests/fixtures/config/lane.ts` (Existing - Update: the guard arms) + a composed-dispatch arm in `tests/behaviour/dispatch-lane-cap.test.ts` (new) proving no lane is admitted under the refused configuration
**Tags**: @backend, @config

**Preconditions**:

- Arm A: `lane.max-concurrent-lanes: 2` with `lane.disable-worktrees: true`.
- Arm B: `lane.max-concurrent-lanes: 1` with `lane.disable-worktrees: true` (the delivered behaviour, unchanged).
- Arm C: `lane.max-concurrent-lanes: 2` with `lane.disable-worktrees: false` or absent (the supported parallel configuration, the control).
- A recording spawn port, a recording worktree port, a counted store and a capsule-event counter in every arm.

**Steps**:

1. Arm A: resolve the configuration and assert the refusal is the delivered `config.value.invalid` identity **naming `lane.max-concurrent-lanes`** (not the worktree key, not a generic message), at the delivered configuration exit, and that it is the delivered `ConfigFailure` shape - the location of the offending key, its `kind` and its `code`, with **no detail member**, because `ConfigFailure` carries no detail and the worktree guard adds none (R33).
2. Arm A composed: drive a dispatch under that configuration and assert no lane is admitted - zero claim invocations, zero lease/lane/attempt/sync/event appends, zero spawns, zero worktrees - so the guard is decided before any admission attempt rather than as a late refusal.
3. Arm B: assert the configuration resolves, a dispatch proceeds exactly as today, and the worktree provisioning path is the delivered in-checkout behaviour; cap 1 with worktrees disabled is **not** refused.
4. Arm C: assert the configuration resolves and the cap-2 admission arms of `TC-LANECAP-002` are reachable, so the guard rejects exactly one combination and not the parallel configuration.
5. Assert no new configuration identity was added: the refusal reuses `config.value.invalid` (the row assertions are `TC-ERRTABLE-001`), and the guard appears in the config page's declared validation (the page check is `TC-DOCCHECK-001`).
6. Assert the guard is a delivery-time invariant and not a runtime warning: no configuration load emits a warning-and-continue path for the same values, and a validator that silently coerces the cap to `1` fails this case by name.
7. **The composed production arm (R49)**: load the configuration through the **production configuration loader** (not a test-local validator) and assert the refusal identity and named key, zero claim invocations and zero appends, so the worktree guard is proven where production decides it.

**Expected Outcome**:

- The one configuration that would put two lanes in one checkout is refused by name at validation, and cap 1 with worktrees disabled keeps today's behaviour (spec F-2 "Worktree guard", DM-2, AC-F2-1, DEC-13).

**Notes / Clarifications**:

- This case is the closed boundary that replaced the earlier declared residual: the combination is not a supported-but-warned configuration (spec RSK-1's mitigation, spec §8.5 "The worktree guard is new and closed").

#### TC-LANEBUDGET-001 - Ticket AC-4 fixture (budget): a positive floor with no declared balance fails closed

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-1, DM-3, DM-11, G-3
**Test Type(s)**: Integration (real command path)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-lane-budget.test.ts` (new); the budget predicate composed beside the cap verdict in `packages/core/src/app/queue.ts`
**Tags**: @backend

**Preconditions**:

- `lane.max-concurrent-lanes: 2`, `lane.min-paid-balance-per-lane: 5`, `lane.paid-balance` absent; one live lane A in repository R; no sync record; a recording spawn port and a counted store.

**Steps**:

1. Dispatch B; assert exit `1`, code `queue.budget-unmet`, one bounded single-line detail.
2. Assert the detail names the floor (`5`), the required total (`10` = floor x (1 live + 1)) and the declared balance **absence** (never `0`, which would read as a declared zero).
3. Assert the remediation names both remedies (declare a balance at least the required total, or lower the floor).
4. Assert zero appends (lease, lane, attempt, sync record, event) and zero spawns.
5. Assert the case is fail-closed in the spec's sense: no arm of this fixture admits, and the refusal is not a transient one (the row's retryability is asserted in TC-ERRTABLE-001).

**Expected Outcome**:

- An unproven balance is not funding: the lane is refused by name with the three facts an operator needs (spec F-3, AC-F3-1).

#### TC-LANEBUDGET-002 - The floor arithmetic boundary

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-1, DM-3
**Test Type(s)**: Integration + unit (the pure predicate)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-lane-budget.test.ts` (new) plus a unit cell over the pure budget predicate
**Tags**: @backend

**Preconditions**:

- A table of arms: (floor 5, balance 9, live 1) -> required 10 -> refused; (floor 5, balance 10, live 1) -> admitted; (floor 5, balance 10, live 2) -> required 15 -> refused; (floor 5, balance 15, live 2) -> admitted; (floor 0, balance absent) -> admitted (TC-LANEBUDGET-003); (floor 1, balance 0, live 0) -> required 1 -> refused.
- Cap high enough to admit in every arm, so only the budget decides.

**Steps**:

1. For each arm, drive one dispatch and assert the outcome (`admitted` with a claimed lease, or `queue.budget-unmet` at exit 1).
2. Assert the refusal's required total is exactly `floor x (live + 1)` in every arm, with no off-by-one: a balance exactly at the required total admits, one minor unit below refuses.
3. Assert the live count is the repository's live **lane** count read under the fence (a live `repo-exclusive` lease filling every slot composes with TC-LANECAP-004, and that arm is asserted here too: no lane is admitted while a `repo-exclusive` lease is live).
4. Assert the unit predicate's returned shape is the same one the claim uses (no second arithmetic).

**Expected Outcome**:

- The funded boundary is exact and inclusive at the total, and one predicate computes it (spec F-3, DEC-3).

#### TC-LANEBUDGET-003 - A zero floor always funds the lane

**Scenario Type**: Happy Path
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-3, AC-F3-1, DM-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-lane-budget.test.ts` (new)
**Tags**: @backend

**Preconditions**:

- `lane.min-paid-balance-per-lane: 0` (explicit) and the key absent (the default) in two arms; `lane.paid-balance` absent in one and present with a small value in the other; cap 2; one live lane.

**Steps**:

1. Dispatch a second lane in each arm; assert it is admitted with a claimed lease and starts.
2. Assert no `queue.budget-unmet` is produced in any arm, and that the absence of `lane.paid-balance` is irrelevant when the floor is 0.
3. Assert the configured floor is read once per composition (a recording config read), as the delivered `lane.*` keys are.
4. Assert the default floor resolves to `0` with its declared origin, so a configuration without the key behaves exactly as today.

**Expected Outcome**:

- The shipped default funds every admissible lane, so the budget is inert until an operator declares a floor (spec §18 "Shipped defaults land inert").

#### TC-LANEBUDGET-004 - The four `lane.*` keys validate and default as declared

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-1, DM-2, DM-3, DM-10, RSK-9
**Test Type(s)**: Integration (config resolution), structure and checks
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/config-lane.test.ts` (Existing - Update: `TC-ECON-070` gains the four keys and their defaults; `TC-ECON-071`'s invalid matrix gains their invalid values) + `tests/structure/config-contract.test.ts` (Existing - Update: the key list) + `tests/checks/config-default-positions.test.ts` (Existing - Update: the shipped defaults) + `tests/fixtures/config/lane.ts` (Existing - Update: fixture values)
**Tags**: @backend, @config

**Preconditions**:

- The invalid matrix: `lane.max-concurrent-lanes` with `0`, `-1`, `1.5`, `"two"`, `null`; `lane.min-paid-balance-per-lane` with `-1`, `0.5`, `"free"`; `lane.paid-balance` with `-1`, `2.5`, `"none"`; `lane.ci-wait` with `-1`, `1.5`, `"long"`.
- The valid control arms: cap `1` and `3`; floor `0` and `7`; balance absent and `0`; CI wait `0`, `1`, `1800000` and `3600000`.
- The worktree-guard arms owned by `TC-LANECAP-007` (cap `2` with `lane.disable-worktrees: true`, and cap `1` with it), cross-referenced here because they are configuration validation of the same key.

**Steps**:

1. For each invalid value, assert `config.value.invalid` naming **the key** (not a generic message), the delivered config exit, and that no dispatch proceeds on a silently defaulted value.
2. Assert the shipped defaults: cap `1`, floor `0`, balance absent, CI wait `1800000`; assert each default is declared once in the defaults layer with its declared origin, and that the CI-wait default's declared justification (the owner's measured ~28-minute battery; DM-10, RSK-6) is stated on the key rather than left implicit.
3. Assert `lane.ci-wait: 0` is **valid** (one read and report the observed verdict) and that every non-negative integer is accepted at the key - `0`, `1`, `1800000` and `3600000` all resolve - so no "only zero" special case exists and the only rule is non-negativity.
4. Assert the four keys are additive: a configuration without them resolves exactly today's lane settings, and the existing lane keys (`liveness-interval`, `restart-budget`, `worktree-root`, `disable-worktrees`, `disable-peak-pausing`) keep their values and origins.
5. Assert no new configuration identity was added to the error table (validation reuses `config.value.invalid`), and that the key spellings match the spec (`max-concurrent-lanes`, `min-paid-balance-per-lane`, `paid-balance`, `ci-wait`) with no "project" substring (the whole-population scan is `TC-VOCAB-001`).

**Expected Outcome**:

- The four keys validate at their own key and land inert; an invalid value never silently falls back, and the worktree guard is the one cross-key rule (spec DM-2, DM-3, DM-10, AC-F2-1).

#### TC-LANEBUDGET-005 - Nothing reads `spend` on the admission path

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-1, NG-2, DEC-3, §21
**Test Type(s)**: Integration (recording ports) + structure pin
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-lane-budget.test.ts` (new) for the behavioural arm and a structure pin over the admission modules' imports
**Tags**: @backend

**Preconditions**:

- A recording spend port that fails loudly if read and records every invocation; the four budget arms of TC-LANEBUDGET-001/002/003 plus the admission arm.

**Steps**:

1. Drive each arm; assert the spend port recorded **zero** reads, and that no answer, refusal detail or record carries a spend-derived number.
2. Assert the admission result is not sensitive to the spend port: substitute a spend read that reports a large cost and a spend read that reports zero, and assert the same verdicts (the verdict cannot be derived from it).
3. Assert structurally that the admission composition does not import the spend read (a source pin over the dispatch and queue application modules), so a later change cannot "improve" the budget by deriving it.
4. Assert the refusal detail's balance is the **declared** configuration value, never a computed cost.

**Expected Outcome**:

- `spend`'s zero is never an input, and the prohibition is asserted rather than trusted (spec F-3, NG-2, DEC-3).

#### TC-SYNCFACT-001 - The `dispatch.lane-sync` record is bounded, identifier-only, append-only and validated

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F5-1, DM-4, NFR-8, §20
**Test Type(s)**: Integration (real command path), Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-lane-sync-record.test.ts` (new); the contract in `packages/core/src/contracts/dispatch.ts`; the store's validator
**Tags**: @backend, @api

**Preconditions**:

- One record per outcome produced by a real `sync <ref>` invocation on each arm: `up-to-date`, `synced`, `conflicted`, and both `failed` sources - a refused fetch (the base ref resolved, no base head fetched) and an unresolvable base (neither resolved) (R39).
- Boundary fixtures at **production length**, not toy values: a production-length work-item ref, repository key, branch name, base ref and base head (the longest full-hex SHA and the longest declared identifier forms the production naming rules admit), a lane record whose `attemptId`/`sessionId` are production-length, a verbose child stderr carrying a URL with user info and a token-shaped fragment, a 24-path conflict list (the wide arm, so its `pathsTotal` is `24`), and an eight-path conflict list whose entries are long enough that eight sorted paths exceed the 1024-byte record (the eight-long-path arm, whose `pathsTotal` is `8`; R44, R65, R66).
- Three further arms required by R61, R65 and R66: an **unreadable-HEAD** arm (the lane's HEAD cannot be read before the act), a **wide-conflict** arm (24 conflicted paths, so the record carries `pathsTotal: 24`), and the **eight-long-path** arm (eight sorted paths that fit the 8-entry bound but not the 1024-byte record, `pathsTotal: 8`), each driven through a real `sync <ref>` invocation.

**Steps**:

1. Read the records back through the store; assert the member set of spec Appendix D arm by arm: `schema` (exactly `delivery.dispatch.lane-sync.v1`), `ref`, `repository`, `branch`, `outcome`, `recordedAt` on every record, plus `headBefore` present exactly when the lane's HEAD could be read before the act and **absent** when it could not (a valid record, never an empty string and never a fabricated SHA - R61), `headAfter` iff `synced`, `paths` iff `conflicted`, beside the additive integer `pathsTotal` present exactly when `conflicted` too and naming the total conflicted path count before truncation (`24` in the wide arm, `8` in the eight-long-path arm) on the record (R66), `cause` iff `failed`, `iteration` iff this invocation completed a merge, `attemptId`/`sessionId` when the lane record was readable. Assert the **unreadable-HEAD** arm lands its record with `headBefore` absent rather than `""`, so the record is appendable. Assert the **`failed` record's own presence rule** (R39): `baseRef` is present exactly when a base resolved - present on the refused-fetch arm, **absent** on the unresolvable-base arm - and `baseHead` is **absent on every `failed` record**, because no base head was fetched; assert every absent member is an absent key, never `null` and never an empty string.
2. Assert the whole serialized payload is <= **1024** UTF-8 bytes in every arm, measured on the stored bytes, with the production-length identifiers in place; assert a production-length `synced` record carrying `headBefore`, `headAfter`, `baseHead`, `attemptId` and `sessionId` fits inside the bound, and that the bound is 1024 and not the former 512 (R44).
3. Assert every member is single-line and identifier-shaped: refs and SHAs full-hex or the declared identifier shape, `outcome` in the four-value set, `cause` in the reused closed set (`remote-unavailable | auth-rejected | spawn-failed | timed-out | unclassified`), `paths` **sorted ascending, cut to at most 8 entries** (the delivered `MERGE_MAX_CONFLICT_PATHS` bound) **and then cut to the largest prefix that fits the 1024-byte record**, so the wide-conflict arm's 24 paths land as the sorted prefix that still fits and the eight-long-path arm drops trailing paths until the record fits; assert the record's additive **`pathsTotal`** member names the **total** conflicted path count (the count before truncation: `24` in the wide arm, `8` in the eight-long-path arm) and that the answer echoes that same total from the record, re-deriving no count from the cut list, and that no retained path is partial (R61, R65, R66), `recordedAt` an ISO instant.
4. Assert the forbidden content is structurally absent: no stderr, remote URL, diff, prompt, transcript, credential or provider payload - including the arm where the child returned a URL and a token-shaped fragment (the seam classifies it away).
5. Assert one append per act and append-only history: two invocations produce two records under `dispatch.lane-syncs:<ref>`, the newest is the fact, and no earlier record is rewritten or deleted. Assert the key is per work item, so two refs never share a family entry.
6. **Validator refusals**: append each malformed record through the delivered append path and assert each is refused as `state.write.failed` with no record landing - (a) a fifth outcome token; (b) `headAfter` on `up-to-date`; (c) `paths` on `synced`; (d) `cause` on `conflicted`; (e) a short or non-hex `baseHead`; (f) a payload over **1024** bytes, built from production-length identifiers so the refusal is reachable without a toy padding value; (g) a `failed` record carrying `baseHead` (no fetched base head precedes a `failed` outcome); (h) a `synced` record whose append fails through the delivered append path exits **2** with the delivered **`state.write.failed`** identity (the state-failure exit) and no successful answer - never exit `1`, never a `recorded: false` success, never a silent drop (R44, R52); (i) a `conflicted` record whose `paths` are unsorted; (j) a `conflicted` record carrying 9 `paths` (the delivered 8-entry bound exceeded); (k) a record carrying `headBefore: ""` (an unreadable HEAD must omit the member, never fabricate an empty string - R61); (l) an **`up-to-date`** record whose append fails through the delivered append path, on **both** the contained path and the merge-port `up-to-date` answer, exits **2** with the delivered **`state.write.failed`** identity and no successful answer, exactly as `synced` does (R52, R61); (m) a **`conflicted`** record whose append fails through the delivered append path still answers `conflicted` with its data-bearing `paths`, `recorded: false` and no `recordedAt` at exit **1** - never exit `2`, never `state.write.failed` - so the conflicted paths stay visible (R64); (n) a **`failed`** record whose append fails through the delivered append path still answers `failed` with its `cause`, `recorded: false` and no `recordedAt` at exit **1** - never exit `2`, never `state.write.failed` - so the sync cause stays visible (R64). Assert that the well-formed record, the unresolvable-base `failed` record with no `baseRef` and no `baseHead`, the unreadable-HEAD record with `headBefore` absent, a sorted 8-entry `conflicted` `paths` record, the wide-conflict's sorted prefix record (with `pathsTotal` `24` naming the total) and the eight-long-path conflict's sorted prefix record (with `pathsTotal` `8` naming the total) are accepted in the same run, so the presence and bound rules and the `pathsTotal` integer are validated in both directions and the `recorded: true` that the no-fetch `failed` arm requires is reachable (R39, R61, R65, R66).
7. Assert the attempt/session binding uses the newest readable `dispatch.lane` record and is absent (not null, not an empty string) when no lane record is readable.

**Expected Outcome**:

- The record is a bounded, append-only, identifier-only fact with one closed outcome vocabulary and honest presence rules at production length: a production-length record fits within 1024 bytes, a `failed` record carries no base head and a `baseRef` only when a base resolved, an unreadable HEAD yields an absent `headBefore` (a valid record, never `""`), a wide conflict's `paths` are sorted, cut to at most 8 entries and then to the largest prefix that fits the 1024-byte record, with the record's `pathsTotal` naming the total (`24` in the wide arm, `8` in the eight-long-path arm) and the answer echoing it, and no partial path retained, and a record whose append fails is split by outcome - `synced` and both `up-to-date` answers exit 2 with the delivered `state.write.failed` identity and no successful answer, while `conflicted` and `failed` keep their own outcome with `recorded: false` at exit 1 so their `paths` and `cause` stay visible (spec §8.2, Appendix D, NFR-8, R39, R44, R52, R61, R64, R65, R66); no child text can reach it.

#### TC-SYNCFACT-002 - Ticket AC-4 fixture (sync): a consumed iteration refuses the second lane

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-1, DM-4, NFR-2, G-2
**Test Type(s)**: Integration (real command path), conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-lane-sync-admission.test.ts` (new) + `tests/conformance/dispatch/dispatch-parity-admission.test.ts` (Existing - Update: one row); the admission read composed beside the cap and budget verdicts
**Tags**: @backend, @api

**Preconditions**:

- A live lane A in repository R whose `dispatch.lane-sync` family contains a record with `iteration: 1` (`outcome: synced`); cap 2; floor 0; no refusal for B yet; a counted store; a recording spawn port.
- A second seeded family for the decisive arm: a `synced` record (iteration 1) followed by a later `up-to-date` record with no `iteration` member, so the newest record alone would look unconsumed.

**Steps**:

1. Dispatch B; assert exit `1`, code `queue.sync-budget-exhausted`, one bounded single-line detail naming the live lane that consumed its iteration (the ref, and the record's instant).
2. **Any record in the family decides it (R2)**: repeat with the mixed-family fixture (a `synced` record at iteration 1, then a later `up-to-date` record with no `iteration`) and assert B is still refused with `queue.sync-budget-exhausted`, naming the lane's spent iteration. Assert the verdict is drawn from the family as a whole, not from the newest record: a newest-only read would have admitted B and enabled a second merge, and that difference is the property this arm exists to catch. Assert also that the earlier record is not rewritten, deleted or superseded by the later one (append-only, latest-wins for state, any-record for consumption).
3. Assert the refusal is decided after the cap and budget verdicts allow the lane (the order of spec Appendix B): with a cap that refuses, the identity is `queue.lease-conflict`, not this one; with a floor that refuses, it is `queue.budget-unmet`.
4. Assert **at most one** bounded lane-sync family read for the admission (measured on the counted store), and that a repository with two live lanes still costs one read, not one per lane - the any-record rule costs no extra read, because the one family read already returns the whole history.
5. Assert zero appends (lease, lane, attempt, sync record, event) and zero spawns.
6. Assert the refusal is not retryable-by-waiting in the message: its remediation names the consumed iteration and the lane, not a wait.

**Expected Outcome**:

- A live lane whose family records a consumed iteration - in any record, not only the newest - refuses a further lane by name, after one bounded read, appending nothing (spec F-4 "The admission read", AC-F4-1, R2).

#### TC-SYNCFACT-003 - The no-consumption arms beside the fail-closed unreadable family

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-1, NFR-9, DM-4, DEC-4, RSK-15
**Test Type(s)**: Integration + conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-lane-sync-admission.test.ts` (new)
**Tags**: @backend

**Preconditions**:

- Arm A: a live lane A with no `dispatch.lane-sync` record at all (a pre-change store).
- Arm B: a live lane A whose sync family is unreadable or torn (the store read fails, or a record fails its schema validation).
- Arm C: a live lane A whose family holds **one `conflicted` record and no `synced` record** - a fetch that conflicted, no `iteration` anywhere (a spent lane always holds a `synced` record, so a family consisting only of post-fetch refusals is not a reachable state, R37).
- Arm D: a live lane A whose family holds **only** an `up-to-date` record, with no `iteration` member - no consumed record anywhere in the family (the mixed `synced`-then-`up-to-date` family, which refuses, is TC-SYNCFACT-002 step 2).
- Cap 2, floor 0 in every arm.

**Steps**:

1. Dispatch B in arms A, C and D; assert it is admitted with a claimed lease and starts.
2. **Arm B fails closed (R21, finding 16)**: dispatch B against the unreadable family and assert the admission refuses with the **delivered `state.*` identity** (the same identity class the delivered torn-ledger read produces; the exact row is the store's own), asserts **nothing** is admitted, and that the refusal is never a queue refusal (`queue.sync-budget-exhausted`, `queue.lease-conflict` and `queue.budget-unmet` are all absent) and never a fabricated "no consumption" verdict (spec F-4 "The admission read" last sentence, DEC-4, NFR-9).
3. Assert arm B's refusal appends nothing (no lease, lane, attempt, sync record, event), starts nothing (zero spawns, zero worktrees), and that the store fault is surfaced with its own identity rather than absorbed - a fail-open implementation that admitted B fails this step by name (RSK-15's declared direction).
4. Assert arm C's family is exactly the one seeded `conflicted` record (a conflict appends its own record and no other), that the record carries no `iteration`, and that admission reads the one bounded family and finds no consumed iteration - so a conflicted attempt is an honest zero, not a refusal.
5. Assert arm D's `up-to-date` record consumes nothing (`iteration` absent) and therefore refuses nothing, and that the any-record rule reads the whole family for it: an `up-to-date`-only family is an honest zero, while the mixed family of TC-SYNCFACT-002 step 2 is not (R2, spec AC-F4-1's mapping note).
6. Assert arms A, C and D each performed exactly one bounded family read and appended nothing extra, and that arm B performed at most one family read before its refusal (no retry loop on the failed read).
7. Assert the fail-closed behaviour is not a new read class or a new identity: it reuses the delivered `state.*` refusal, so the same store fault that already blocks the delivered lease read is the one that blocks admission here.

**Expected Outcome**:

- A **recorded** consumed iteration - in any record of the family - refuses a lane; absence, an `up-to-date`-only family and a `conflicted`-only family are honest zeros; an **unreadable** family is not a zero at all but a fail-closed `state.*` refusal that admits nothing (spec F-4, DEC-4, NFR-9, RSK-15, R37).

#### TC-SYNCFACT-004 - Two vocabularies: four record outcomes, five answers, and a fold that draws only from a record

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-1, AC-F5-1, DM-4, DM-5, NFR-5, NFR-8
**Test Type(s)**: Integration + Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-lane-sync-fold.test.ts` (new) + `tests/checks/dispatch-contract-invariance.test.ts` (Existing - Update: the outcome-set and reservation pins)
**Tags**: @backend, @api

**Preconditions**:

- The answer set and the record set as declared in spec §8.1 and DM-4.
- A durable record per record outcome, each bound to an attempt being classified.
- A disclosure-stress fixture: an attempt whose evidence slice is filled toward the sixteen-reference budget (the delivered `dispatch-push-evidence.test.ts` technique).
- For the answer-only arm: a spent lane whose branch is **behind** the fetched base (so a merge would be needed), a recording fetch/merge/push transport, a counted store, and a family already holding `iteration: 1`.

**Steps**:

1. **The vocabulary pin**: assert the record set is exactly `up-to-date | synced | conflicted | failed` (four) and the answer set is exactly those four plus `sync-budget-exhausted` (five); assert a sixth answer token or a fifth record token fails by name; assert the `sync` answer object carries **no CI member** of any kind (the CI read is `verify gates <ref> --head <sha>`, `TC-SYNCTAIL-013`), so the answer surface stays five values (R12, spec §8.1, AC-F5-5).
2. **The answer-only refusal, post-fetch and pre-merge (R11, DEC-11)**: drive a default-form `sync` on a spent lane whose branch is behind; assert the one bounded fetch and the behind test **did** run (one fetch recorded; the behind comparison resolved from the fetched head), that the merge port records **zero** invocations and the push port records **zero**, and that the answer is `sync-budget-exhausted` with exit `1`, `recorded: false`, no `recordedAt`, and **no record appended** anywhere in the family; assert the answer carries the lane and the spent iteration and that the budget bounded the **merge**, not the fetch or the answer; then assert the same lane whose branch **contains** the base answers `up-to-date` and appends one record instead (`TC-SYNCTAIL-012`, AC-F5-4), so the arm is not vacuous; assert `--check` remains available and answers per `TC-SYNCTAIL-007`.
3. **The fold draws only from a record**: classify an attempt after the refusal and assert the attempt carries **zero** `sync:` references (nothing to fold); then classify after a recorded `conflicted` and assert exactly one `sync:conflicted` plus `sync-cause:<cause>` when `failed`, in the reserved block.
4. Assert the fold set is the four record outcomes: `sync:up-to-date`, `sync:synced`, `sync:conflicted`, `sync:failed`, each with the cause form only on `failed`; assert `sync:sync-budget-exhausted` cannot exist.
5. **Reservation**: fill the evidence slice to `DISPATCH_MAX_EVIDENCE_REFS` (16) with ordinary references, fold a `failed` sync, and assert the two sync references survive while ordinary references are cut; assert the reserved block grew by at most two over the delivered reservation and the post-change maximum is at most nine of sixteen (five delivered + two lane-push + at most two sync).
6. **Closure**: assert no new result token, derivation arm, corroboration source, comparison reason, attempt-record field or CI verdict exists (the closure pins), and that the two command-versus-admission subjects are distinguishable: the command's answer-only refusal and the admission identity `queue.sync-budget-exhausted` are different surfaces with the same word, and neither is a record outcome.
7. **The edge readings (R48, R64)**: assert an **ancestry-read failure** yields `failed` with `cause: unclassified` and folds at most `sync:failed` + `sync-cause:unclassified`, never `synced` (a failed comparison is not "behind"); assert a merge that answers **up-to-date** writes one `up-to-date` record (no `iteration`), consumes no iteration, and folds no `sync:synced`, so a later admission still treats the lane as unspent; assert that same **merge-port `up-to-date` answer whose append fails** exits **2** with the delivered `state.write.failed` identity and never produces a successful answer, exactly as `synced` does, so no `sync:up-to-date` is folded from a record that did not land (R52, R61); assert a **completed merge whose record cannot land** exits 2 with the delivered `state.write.failed` identity and never produces a successful answer, so no `sync:synced` is folded from a record that did not land (R44, R48, R52); and assert a **`conflicted` or `failed` record whose append fails** keeps its own answer with `recorded: false` and no `recordedAt` at exit 1 and folds **nothing**, because the fold draws only from a landed record (R64).

**Expected Outcome**:

- One word, two subjects, two surfaces; the written vocabulary is four values, the answered vocabulary five with no CI member, the budget bounds merges and not fetches or answers, and only records fold - with the edge readings (a failed ancestry read, an up-to-date merge, an unlanded `synced` record, and a `conflicted`/`failed` append failure that keeps its own answer at `recorded: false`) folding no successful outcome; `synced` and both `up-to-date` append failures fail closed at exit 2, while `conflicted` and `failed` keep their outcome with `recorded: false` at exit 1 (spec §8.1 "Two `sync` vocabularies", DM-5, Appendix D, NFR-5, R48, R64).

#### TC-SYNCTAIL-001 - Ticket AC-3 no-regression arm: a never-synced up-to-date lane adds no merge, no gate run, no synced-head push and no pre-PR CI read

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-3, NFR-1, NFR-4, DEC-5
**Test Type(s)**: Integration (real command path over injected transports)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-tail.test.ts` (new); the tail instruction on `.opencode/agent/pm.md` and `packages/core/src/domain/dispatch-prompt.ts`; the command in `packages/cli/src/production.ts`
**Tags**: @backend, @api

**Preconditions**:

- A lane whose head already contains the fetched base head **and whose `dispatch.lane-sync` family records no consumed iteration** (the lane has never synced; this is the first-pass up-to-date arm, not a re-entry); an injected fetch transport that reports a base head contained in the lane head, recording its argv; a recording push transport; a recording `github-check-runs` transport; an injected clock and a recording child runner (there is **no** gate port: the gate is a lane-run act, TP-R7).
- A readable lane record with `attemptId`/`sessionId` and `baseRef`.

**Steps**:

1. Run `sync <ref>`; assert the answer is `up-to-date`, exit `0`, `recorded: true` with `recordedAt`, **no** `iteration`, **no** `headAfter`, **no** `paths`, **no** `cause` (TP-R1: an invocation that performed an act - here a fetch - writes one record, and `up-to-date` consumes no iteration). Assert the additive **`consumed` member is present and `false`** on that answer's `laneSync` object, because no record in the family carries an `iteration` (R38, DM-12).
2. Assert exactly one fetch and zero merges: the merge port recorded no invocation, and the child runner's argv list contains no `merge` and no `rebase`.
3. Assert zero post-sync gate invocations and zero `github-check-runs` reads: **no record in the family carries `iteration`**, so the evidence sequence is not entered - the lane-readable fact is the answer's `consumed: false`, which is that family fact and never the `iteration` member - and the tail added no gate run and no CI read (TP-R7, R26, R38).
4. Assert zero synced-head pushes and zero pushes before the pull-request step (the delivered GH-416 `push <ref>` after the phase completion is asserted in its delivered position below; the sync and the evidence sequence add none).
5. Assert the delivered GH-416 tail is unchanged around it: PR note -> `phase complete <ref> pr_creation` -> `push <ref>` -> final message -> STOP, each present in its delivered position, with the final message naming the sync outcome (`up-to-date`) beside the URL and the push verdict.
6. Assert no `pr-open` payload or outcome changed: the delivered envelope members are byte-identical to the branch point, and the `pr-open` token still derives from the artifact fact.

**Expected Outcome**:

- A never-synced, up-to-date lane changes nothing but adds the honest `up-to-date` line to the report: no gate, no synced-head push and no CI read are added, because the family records no consumed iteration and the answer says `consumed: false`; the delivered tail and `pr-open` outcome are otherwise untouched (AC-F5-3, NFR-1, R26, R38).

#### TC-SYNCTAIL-002 - Ticket AC-3 fixture: behind - fetch, append-only merge, record, gate, synced-head push, CI green, pull request on that head

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, DM-4, DM-5, DM-10, NFR-4, G-4
**Test Type(s)**: Integration (fixture over injected transports)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-tail.test.ts` (new); the sync operation in `packages/adapters/src/git/merge.ts`; the fetch seam in `packages/adapters/src/git/fetch.ts`; the push seam in `packages/adapters/src/git/push.ts`; the CI-only head mode in `packages/cli/src/commands/verify-gates.ts` behind `packages/core/src/contracts/verify-gates.ts`
**Tags**: @backend, @api

**Preconditions**:

- A lane whose head does **not** contain the fetched base head; the base branch configured as `branch.<branch>.remote` -> a named remote, with `origin` as the fallback arm.
- Injected: the fetch transport (reports a full-hex base head and records argv), the merge transport (records argv, moves the head from `headBefore` to `headAfter`), the push transport (records argv and returns accepted), the `github-check-runs` transport behind the CI-only head mode (returns a green conclusion), the clock, and the recording child runner. There is **no gate port**: the post-sync gate is a lane-run act over the delivered script, never a typed seam (TP-R7).
- The merge preconditions hold in this arm (attached HEAD on the change branch, clean tree, no merge in progress); their refusals are `TC-SYNCTAIL-003`.

**Steps**:

1. Run `sync <ref>`; assert the answer is `synced`, exit `0`, `iteration: 1`, `headBefore` and `headAfter` both full-hex and different, `baseHead` equal to the fetched head, `recorded: true`, and the additive `consumed` member `true` (this invocation completed a merge, R38).
2. Assert **exactly one** fetch, through the fetch seam, with argv `fetch --no-tags --refmap= <remote> <base>` resolved from the local configuration, one attempt, literal non-shell, and no second fetch anywhere in the tail (`TC-FETCH-001` carries the seam's own guards and refusals). The `--refmap=` is required because without it git opportunistically updates the shared `refs/remotes/<remote>/<base>`, where parallel tails would contend on one ref lock, while with it the seam writes only `FETCH_HEAD` (R28).
3. Assert **exactly one** merge, append-only: argv names the fetched base head, and the argv contains no `rebase`, no `refresh` and no force-capable flag. Assert the resulting commit has two parents (the lane's previous head first) and a merge subject.
4. Assert the record's members: `outcome: synced`, `iteration: 1`, `baseHead`, `headBefore`, `headAfter`, `attemptId`/`sessionId`, and no `paths`, no `cause`.
5. Assert the head moved and that the family now records `iteration: 1` with no pull request yet - the answer's `consumed: true` is that family fact's lane-readable face, and the sequence is entered from it, never from the `iteration` member alone - and assert the tail's **ordered instruction** runs the delivered commit-range gate over the new range (`./scripts/lint-commit-range.sh --base <base>`) as a **lane-run act** and not as a typed port, **before** the synced-head push: the observed `PASS` verdict is the fact that continues the tail, and `SKIP` does the same with the skip recorded as delivered (TP-R7, R26, R38). Assert the typed stack itself ran no gate - zero child-runner invocations naming the gate script and no script-path literal in the dispatch flow (the no-shell first rule) - and cross-reference the gate's own verdict behaviour (`TC-SYNCTAIL-009` step 6 for `PASS`/`SKIP`, `TC-SYNCTAIL-004` for `FAIL`/`ERROR`) and the ordered-instruction pin (`TC-SYNCTAIL-011`).
6. Assert the synced head was pushed through the delivered `push <ref>`: one non-force act, `HEAD:refs/heads/<branch>`, and one `dispatch.lane-push` record.
7. Assert the CI read happened **once, on the pushed head**, through the declared CI-only head mode `verify gates <ref> --head <sha>` within `lane.ci-wait`, and returned the delivered verdict `pass` together with the delivered `ci-green` outcome token, from which the tail derived its `green` decision label: the mode resolved no pull request (zero open-PR reads), the lifecycle and pull-request gates were skipped (zero lifecycle/PR gate evaluations), and no contract verdict, reason or failure class outside the delivered set was produced (`TC-SYNCTAIL-013` carries the mode's own contract; this step binds the tail to it, R25, AC-F5-5). Assert the read happened after the gate and after the push, so the sequence ran in the one declared order and was entered from the `consumed: true` of step 5 (R26, R38).
8. Assert the pull request was created only on that head: the head the tail hands the PR step equals the pushed head, and the phase completion and the final `push <ref>` follow (GH-416 order).
9. Assert the final message names the URL, the push verdict, the sync outcome (`synced`) and the CI verdict.

**Expected Outcome**:

- A behind lane reaches a pull request only after the base is merged in, the gate passes on the new range, the synced head is on the remote, and CI is green on it - the ticket's AC-3 fixture (spec Flow 4, Appendix C, AC-F5-1).

**Notes / Clarifications**:

- The merge's parent count and subject are asserted on the injected merge result's recorded head, and proven by real git in TC-SYNCTAIL-009; this case keeps the transport injected for determinism and covers the ordering and the recorded facts.

#### TC-SYNCTAIL-003 - The merge refused: a conflict's paths, the unmet preconditions (the clean-tree definition), no half-merge, no pull request

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-2, DM-4, DM-11, NFR-5, RSK-4
**Test Type(s)**: Integration (injected conflict and precondition states), plus the delivered conflicted-path read
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-tail-refusals.test.ts` (new); the conflicted-path read and abort in `packages/adapters/src/git/merge.ts` (the delivered `refresh` discipline, reused); the delivered `merge.transaction-aborted` row in `packages/core/src/contracts/error-table.ts`
**Tags**: @backend

**Preconditions**:

- Arm A: a behind lane whose merge conflicts on two named paths; the merge transport returns the conflict with the paths and then the abort result; the recording push and CI transports (which must record zero invocations).
- Arms B, C and D: a behind lane whose sync act is attempted with, respectively, a **detached HEAD** (or a HEAD on a branch other than the lane's change branch), a **tracked or staged modification** (a sub-arm each: an unstaged modification of a tracked file, and a staged change), and a **merge or rebase in progress** (a sub-arm each). Each fixture reports the precondition as unmet from the seam and records zero merge invocations.
- Arm E (R34): a behind lane with a **clean tree carrying one untracked file** - no tracked or staged modification and no merge or rebase in progress - so the merge preconditions hold; the merge transport reports `synced` and moves the head. `untracked` is the arm that fixes what "clean" means.
- Arm F (R61, R65, R66): a behind lane whose merge conflicts on **24 paths** (a wide conflict), so the record's and the answer's `paths` list must be sorted, cut to the delivered `MERGE_MAX_CONFLICT_PATHS` bound of 8, and then cut to the largest prefix that fits the 1024-byte payload bound; the record's `pathsTotal` is `24` (the total conflicted path count before truncation), the answer echoes `24` from the record, and the record carries no partial path.
- Arm G (R65, R66): a behind lane whose merge conflicts on **exactly 8 long paths** (each long enough that the eight sorted entries exceed the 1024-byte record with production-length `attemptId`/`sessionId`), so trailing paths are dropped until the record fits, the record's `pathsTotal` is `8`, the answer echoes `8` from the record, and the record carries no partial path.

**Steps**:

1. Arm A: run `sync <ref>`; assert the answer is `conflicted`, exit `1`, `paths` present, sorted ascending, the largest prefix that fits the 1024-byte record (at most the delivered `MERGE_MAX_CONFLICT_PATHS` bound of 8), the answer's `pathsTotal` is `2` (arm A's total conflicted path count) and equals the record's, no retained path is partial, and no top-level error identity (the data-bearing lifecycle-refusal shape).
2. Arm A: assert the merge was aborted: the abort argv is recorded, and the lane head is unchanged (`headBefore` equals the head after the abort), with no merge commit left and no conflicted index entry.
3. Arm A: assert the record: `outcome: conflicted`, `paths` present, sorted and the same prefix as the answer (at most 8 entries, cut to fit 1024 bytes), the additive integer `pathsTotal` present and equal to `2` beside that prefix (the total before truncation - R66), no `headAfter`, no `iteration`, `headBefore` present because the HEAD was readable, and the record landed once.
4. **Arms B, C and D (R21, finding 18)**: for each unmet precondition, assert the refusal is the delivered **`merge.transaction-aborted`** identity at exit 1, naming the unmet precondition (the detached/foreign HEAD, the **tracked or staged modification**, or the **merge or rebase in progress**), and that **no merge was started** (zero merge invocations recorded), no record was appended, no `laneSync` outcome was produced, and no pull request exists.
5. **Arm E, the clean-tree definition (R34)**: with only an untracked file in the lane worktree, run `sync <ref>`; assert the merge preconditions hold, no `merge.transaction-aborted` is produced, the answer is `synced` at exit `0`, and exactly one `dispatch.lane-sync` record lands with `outcome: synced`, `iteration: 1`, `headBefore` and `headAfter`; assert the untracked file is still present and byte-identical after the merge, and that the clean-tree check never treats an untracked file as a modification (a delivery that refuses on an untracked file fails this arm by name).
6. Assert the preconditions are checked **before** the merge act in every arm and that the check reads the lane's own worktree, so a clean tree in the main checkout cannot satisfy a dirty lane worktree (or the reverse).
7. Assert the tail stopped in every **refused** arm (A-D and F): no gate act (no record in the family carries `iteration` for the invocation, so the evidence sequence is never entered and there are zero gate invocations, R26), zero pushes, zero CI reads, and no pull request. Assert arm E instead entered the evidence sequence once, because its `synced` record carries `iteration: 1` (R26).
8. Assert the final message names the conflict and the affected paths (arm A), the unmet precondition (arms B-D), or the sync outcome `synced` (arm E), and never claims a mergeable pull request on a refusal; assert the delivered merge-time `merge.sync-required` remains untouched as the backstop (the merge path's refusal is unchanged).
9. Assert a re-run of `sync` after the abort or after the precondition is corrected re-fetches and re-tests (one fetch), and still refuses if the condition persists, with no iteration consumed. Per TP-R1 the second invocation **fetched**, so a conflicted re-run appends its **own** `conflicted` record: the family then holds two `conflicted` records under `dispatch.lane-syncs:<ref>`, append-only and latest-wins, neither carrying an `iteration`. A precondition refusal appends none (it never reached the act); only the answer-only `sync-budget-exhausted` merges nothing while still having fetched.
10. **Arm F, the sorted prefix bound (R61, R65, R66)**: with 24 conflicted paths, assert the answer's `paths` and the landed record's `paths` are the **same sorted list cut to at most 8 entries and then to the largest prefix that fits the 1024-byte payload**, that the record's `pathsTotal` is `24` and the answer echoes `24` from the record - naming the **total** path count without recounting the cut list -, that the record lands once inside the 1024-byte bound (no `recorded: false` from an oversized conflict), that the merge is still aborted with the lane head unchanged, and that the cut is deterministic across the arm's two runs; assert no retained path is partial. **Arm G, the eight-long-path case (R65, R66)**: with exactly eight long paths, assert the record drops trailing entries until it fits the 1024-byte payload, the record's `pathsTotal` is `8` and the answer echoes `8`, and no retained path is partial.

**Expected Outcome**:

- A conflict is named with its paths - **sorted, cut to at most 8 entries and then to the largest prefix that fits the 1024-byte record**, with the record's `pathsTotal` naming the total (`24` in the wide arm, `8` in the eight-long-path arm) and the answer echoing it, and no partial path retained, so a wide conflict and an eight-long-path conflict still land their records - and aborted, an unmet precondition is refused by the delivered `merge.transaction-aborted` identity with no merge started, and in both cases no half-merge is left, no iteration is consumed and no pull request exists. The clean-tree definition is pinned both ways: a tracked or staged modification and a merge or rebase in progress refuse, while an untracked file does not and the merge proceeds, appends its `synced` record and enters the evidence sequence (spec Flow 5, spec §8.1 "`sync` merge preconditions", spec §14's adopted reading, AC-F5-2, RSK-4, R34, R61, R65, R66).

#### TC-SYNCTAIL-004 - The post-sync gate's `FAIL` and unresolved `ERROR`: a lane-run verdict stops the tail with the gate's own words

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-2, NFR-4, NFR-10, RSK-4, RSK-14
**Test Type(s)**: Integration (the delivered gate script against temporary repositories) + structure (the no-typed-gate pin and the ordered instruction)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-gate-verdicts.test.ts` (new: the delivered script's `FAIL` and `ERROR` cells) over `tests/fixtures/lint/commitlint-repo.ts` (new) and `tests/fixtures/dispatch/parity/temp-repo.ts`; the no-typed-gate pin over the dispatch-flow modules (the same surface set `scripts/checks/no-shell-dispatch.ts` declares); the ordered instruction pinned in `tests/checks/dispatch-sync-tail-surfaces.test.ts` (`TC-SYNCTAIL-011`)
**Tags**: @backend, @git

**Preconditions**:

- Each arm lives in its own temporary repository created by the new fixture `tests/fixtures/lint/commitlint-repo.ts`, which **seeds the repository's own commitlint configuration** (`commitlint.config.js`, `extends @commitlint/config-conventional`) and links the checkout's `node_modules` into the temporary repository, so the delivered script resolves a real configuration and a real binary (TP-R17, R22/finding 6).
- Arm A (`FAIL`): a range whose commits violate the conventional configuration.
- Arm B (`ERROR`): a range whose `--base` is unresolvable, and a second sub-arm where the resolved configuration exists but the commitlint binary is unavailable (both produce the delivered `ERROR` verdict at `scripts/lint-commit-range.sh:288` and `:897`). **An absent commitlint configuration is never the `ERROR` fixture**: that path returns `SKIP` at exit 0 (`:860`), which continues the tail.
- Arm C (`SKIP`): a temporary repository with no commitlint configuration, asserted as `SKIP` with its reason recorded and the tail continuing - the control that keeps the `ERROR` arms honest.
- A successful sync that moved the head in each arm's lane fixture (the merge transport reports `synced`, `iteration: 1`); recording push and CI transports.
- No gate port: the gate is a lane-run act, and the typed stack performs none (TP-R7).

**Steps**:

1. Arm A: run the delivered `./scripts/lint-commit-range.sh --base <base>` against the temporary repository; assert the verdict is `FAIL` and that the offending commit subject is named.
2. Arm B: run the same script with an **unresolvable base** and, in the second sub-arm, with **no commitlint binary reachable**; assert both verdicts are `ERROR` (cannot verify) at the delivered unverifiable exit, that each names its cause, and that neither is ever reported as a pass.
3. Arm C: run the same script in the config-less repository; assert `SKIP` at exit `0` with its reason, and that the tail continues on `SKIP` (the delivered behaviour) - so the `ERROR` arms and the `SKIP` arm cannot be confused again.
4. Assert the four verdict values are the delivered script's own closed set, that this case adds no verdict and re-derives no rule, and that `PASS` is proven by `TC-SYNCTAIL-009` step 6 against a seeded configuration - the four cells are covered across the two cases and nowhere duplicated.
5. Assert no typed gate act exists: `sync <ref>` runs no gate (zero child-runner invocations naming `scripts/lint-commit-range.sh`) and no dispatch-flow module carries a script-path literal, which is the static no-shell invariant's first rule (NFR-10). A typed gate port is declared drift, not an assertion of this plan.
6. Assert the ordered instruction's refusal rule for these verdicts: `FAIL` and an unresolved `ERROR` each stop the tail with the gate's own verdict named and **no pull request**, while `PASS` and `SKIP` continue - asserted as the same prohibition fragment `TC-SYNCTAIL-011` step 3 pins, referenced rather than duplicated.
7. Assert the sync record for every arm remains `outcome: synced` with `iteration: 1` - the gate verdict is the tail's next step, not a sync outcome (TP-R3) - and that no additional record kind or field was invented to carry it.
8. Assert the gate runs once per arm over the new range with `--base <base>`, and that an arm which stopped performed no retry (one script invocation), with the branch left on the remote at the synced head (a pushed head is a fact; the refusal is about the pull request).
9. Assert the merge-subject rule is what makes the `PASS` arm reachable: re-run the delivered gate script in the seeded fixture against a range that ends with the sync's conventional merge commit and assert the verdict is `PASS` (with the seeded configuration, `SKIP` is no longer an acceptable substitute for a `PASS` claim here); the merge-subject matrix itself is shared with `TC-SYNCTAIL-009` step 6.

**Expected Outcome**:

- A failed or unverifiable gate stops the tail with the gate's own words and no pull request is created on a range the gate rejected, while `SKIP` is proven to be a continuation and never an `ERROR`, and the typed stack is proven to carry no gate act at all (AC-F5-2, NFR-10, spec Appendix C step 2, TP-R7, TP-R17).

#### TC-SYNCTAIL-005 - A refused synced-head push stops the tail and claims no mergeability

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-2, NG-5, TDR-0079
**Test Type(s)**: Integration (injected push refusal)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-tail-refusals.test.ts` (new); the delivered push refusal path from GH-416 (`dispatch-lane-push.ts`, `packages/adapters/src/git/push.ts`)
**Tags**: @backend, @api

**Preconditions**:

- A successful sync and the post-sync gate's observed `PASS` (a lane-run act, TP-R7); the push transport refuses the synced head with each of two recordable causes in two arms (`non-fast-forward` and `auth-rejected`).
- A recording CI transport.

**Steps**:

1. For each arm, assert the synced-head push was attempted once and refused, that the delivered `push` refusal path produced its data-bearing answer (exit `1`, the closed cause), and that one `dispatch.lane-push` record with `verdict: failed` and the cause landed.
2. Assert the tail stopped: zero CI reads and no pull request.
3. Assert the sync record still reads `synced` with `iteration: 1`, and that the refused push did not rewrite or delete it.
4. Assert the final message names the push cause and never claims the branch is on the remote or that the pull request is mergeable.
5. Assert no force-capable act was attempted in either arm, and no retry of the push occurred (exactly one push invocation per arm).
6. Assert the delivered ensure-push backstop and `@pr-manager`'s own pre-PR push remain untouched and are not invoked by this tail.

**Expected Outcome**:

- A refused synced-head push ends the tail honestly: the sync is recorded, the push refusal is named, and no pull request exists (AC-F5-2, NG-5).

#### TC-SYNCTAIL-006 - CI red, pending at the bound, and unknown at the bound, read through the CI-only head mode

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-2, AC-F5-5, DM-10, RSK-6
**Test Type(s)**: Integration (injected clock and check-run transport through the CI-only head mode)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-tail-refusals.test.ts` (new); the declared head mode in `packages/cli/src/commands/verify-gates.ts` and the `github-check-runs` source behind `packages/core/src/contracts/verify-gates.ts`
**Tags**: @backend, @api

**Preconditions**:

- Four arms after a successful sync, the gate's observed `PASS` (a lane-run act, TP-R7) and the push: arm G the green control (all required checks succeeded); arm A a definitive red conclusion; arm B still pending when the injected clock reaches `lane.ci-wait`; arm C an unknown/unreadable conclusion at the bound. Every arm is measured by the injected clock only (R45).
- Every read in every arm goes through `verify gates <ref> --head <sha>` for the pushed head (R12): no open pull request is created in the fixture, and the mode must answer anyway.
- `lane.ci-wait` injected at a small bound in arms B and C, and at `0` in a fifth arm (one read and report, per DM-10); the shipped default is asserted as `1800000` in `TC-LANEBUDGET-004`.

**Steps**:

1. Arm A: assert the tail stops naming the derived `red` decision label (from the delivered `fail` verdict with `ci-failed`), zero further reads, no pull request, and the final message names the red CI by that label.
2. Arm B: assert the read window ends at the injected bound (the clock advanced by exactly the bound), the derived decision label is `pending` (from `ci-pending` at the bound), no pull request, and no retry beyond the bound.
3. Arm C: assert the derived decision label is `unknown` at the bound (from the delivered `unknown` verdict or an unconfirmed read), no pull request, and that an unreadable CI is never treated as `green` or as a pass.
4. **The bound and the remedy (R19)**: in arms B and C, assert the report names the bound it reached and the operator remedy - raise `lane.ci-wait` and re-run the tail, with the lane **not** re-synced - and that no second sync act, no second push and no record append accompany the report.
5. The `lane.ci-wait: 0` arm: assert exactly one read and the observed verdict reported, with no wait and no second read.
6. Assert in every arm exactly one read window and that the pull request step is never reached; assert the sync and push records are unchanged.
7. Assert every arm's read is the CI-only head mode on the pushed head: zero open-pull-request reads, zero lifecycle-gate and zero pull-request-gate evaluations (`TC-SYNCTAIL-013` carries the mode's contract, so this case asserts the binding and not a second copy of the mode's rules).
8. **Arm G, the green control (R45)**: with the injected clock, assert exactly one read returns the delivered `pass`/`ci-green`, the derived label is `green`, and the tail proceeds to the pull-request step - the only arm that proceeds, so the red/pending/unknown refusals are not vacuous. Assert arms A-C each stopped on the same injected-clock read that produced their label, with no wall-clock read anywhere.

**Expected Outcome**:

- Only a confirmed green head proceeds to a pull request; red, pending at the bound and unknown at the bound are named as observed through the declared head mode, with the bound and the operator remedy stated (AC-F5-2, AC-F5-5, RSK-6, DM-10).

#### TC-SYNCTAIL-007 - The post-final `sync <ref> --check`

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-6, AC-F5-1, DM-12, RSK-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-tail.test.ts` (new) (the tail's last step) and the command contract in TC-SYNCTAIL-008
**Tags**: @backend, @api

**Preconditions**:

- A completed tail: the synced head pushed, the pull request note recorded, `phase complete` landed, the final `push <ref>` done, and the fetched base head recorded on the sync record.
- Three arms: arm A not behind again; arm B the base moved so the branch is behind again (a further commit in the fixture's base, not a fetch); arm C no recorded base head at all, in the two reachable sub-forms - a lane that has never fetched (no record at all), and a lane whose newest record is a `failed` record from base resolution (no fetch ran, so no base head was recorded; a spent lane always holds a `synced` record and therefore is not a third sub-form, R37). A fourth tail-level arm: a tail that itself recorded no base head and therefore skips the post-final re-check.

**Steps**:

1. Run `sync <ref> --check`; assert **zero** fetches, **zero** merges and **zero** records: the answer carries `recorded: false` and no `recordedAt`, and echoes no `iteration` member even when the newest record carries one (the `--check` form completed no merge - R50); assert it also echoes no `headBefore`, because no HEAD was read before an act (R61).
2. Assert exactly one bounded local ancestry read against the recorded `baseHead`, with no network and no second fetch.
3. Arm A: assert the answer's `outcome` is the newest record's outcome (`up-to-date` or `synced`, per the record) and that the additive `behind` member is present and `false`; assert the additive `consumed` member is present and `true` (the family still holds the `iteration: 1` record, R38), so both answer members are carried on the `--check` form; assert the lane's report stands.
4. Arm B: assert the answer carries **`behind: true`** as an additive boolean on the `laneSync` object while its `outcome` remains the newest record's outcome - the answer reports the fact and **invents no outcome** and no sixth token (R17, DEC-14, AC-F5-6). Assert the iteration is spent (no second merge is attempted, and the default form would answer `sync-budget-exhausted` if a merge were requested), and that the lane does **not** claim mergeability; assert the delivered `merge.sync-required` remains the backstop and is unchanged.
5. **Arm C, no recorded base head** (TP-R8): assert the answer is `failed` with the delivered `cause: unclassified` (inside the five-value answer set, no sixth token), exit `1`, `recorded: false` and no `recordedAt`, and that `behind` is **absent** (not computable) without changing the outcome token; assert `consumed` is present and `false` in both sub-forms (no record carries an `iteration`, R38); assert **no** record was appended in either sub-form, that no base was guessed from the checkout (zero base-ref resolution, zero ancestry read against an inferred base), and that `--check` stayed available (it is never subject to the iteration budget).
6. **Arm D, the tail's skip rule**: with a tail that recorded no base head, assert the ordered instruction skips the post-final re-check rather than running a comparison against an invented base, and that the final message names the absence honestly and never claims mergeability.
7. Assert the `--check` form never runs the gate, never pushes and never reads CI.
8. **The newest record's echoed facts stay bounded (R61, R65, R66)**: when the newest record is `conflicted`, assert the `--check` answer's `outcome` is `conflicted` and its `paths` is that record's list, **sorted, cut to at most 8 entries and then to the largest prefix that fits the 1024-byte record**, with the answer's `pathsTotal` taken from the record's own `pathsTotal` - `24` on the wide-conflict record and `8` on the eight-long-path record - rather than recounted from the echoed list, and no partial path, and `behind` still carried; on the eight-long-path record assert the echo drops trailing entries exactly as the record did, `pathsTotal` is `8`, and it invents no field; assert no record is appended and no field is invented by the echo.

**Expected Outcome**:

- The last check is local and free of acts; a base that moved after the fetch is reported as `behind: true` beside the newest record's unchanged outcome, one iteration is the declared policy and `consumed` reports it on every `--check` form, an echoed `conflicted` outcome carries the same sorted prefix (at most 8 entries, cut to fit 1024 bytes) with `pathsTotal` naming the record's total path count (`24` on the wide-conflict record, `8` on the eight-long-path record) and never recounting the echoed list, and "no base recorded" is an honest `failed`/`unclassified` answer with `behind` absent and `consumed: false` rather than a guess (AC-F5-6, AC-F5-1, RSK-5, spec Appendix C step 7, TP-R8, TP-R14, R38, R61, R65, R66).

#### TC-SYNCTAIL-008 - The `sync` command contract, including the base-resolution order

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, AC-F5-5, AC-F5-6, API-1, DM-4, DM-6, DM-12, NFR-2, NFR-7, §20
**Test Type(s)**: Integration (real command path) + structure
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-command.test.ts` (new) + `tests/structure/dispatch-sync-answer.test.ts` (new: the answer bounds and the redaction chokepoint)
**Tags**: @backend, @api

**Preconditions**:

- The command composed into the production program; a recording set of reads, acts and appends; boundary fixtures (a maximum-length branch name, the longest base ref, a five-token `paths` list, a maximum-length cause, a planted secret-shaped environment fact).
- **Base-resolution arms (R30)**, each on a lane whose newest active lane record is readable and whose iteration is unspent: arm A the record carries a `baseRef` and the composition also has a resolved base (which must not be consulted); arm B the record carries **no** `baseRef` and the composition resolves the base (`dispatchBaseBranch`, with a sub-arm where it is absent and the delivered integration-base fallback is used); arm C neither the record nor the composition resolves a base. Ports: a **recording base read** (the bounded lane-record read plus the composition's resolved-base fact), a **recording fetch transport** and a **recording merge transport**, each counting invocations and recording argv.
- **The `consumed` arms (R38)**, driven on both the default form and `--check`: a lane whose `dispatch.lane-sync` family holds no record carrying `iteration` (`consumed: false`) and a lane whose family holds an `iteration: 1` record, optionally followed by a later `up-to-date` record with no `iteration` (`consumed: true`). The same one bounded family read serves the member, so the counted store must show no extra read on either arm.
- **The production-length fixtures (R44)**: the longest production work-item ref, repository key, branch name, base ref and base head the naming rules admit, plus production-length `attemptId`/`sessionId`, so the 1024-byte bound is exercised on the data production actually writes rather than on toy values.

**Steps**:

1. Grammar: assert exactly one positional is required and accepted; assert a missing, empty and malformed reference is `input.value.rejected` **before** any read, act or append (zero fetches, zero merges, zero store reads, zero appends); assert `GH-400@repo-a` is refused by the same grammar (shared with TC-MULTIREPO-003).
2. Flags: assert `--check` is the only command-specific flag and is idempotent in position; assert an undeclared flag yields the delivered `fallback.invocation` with no act.
3. Machine answer: assert `ref`, `repository` and `laneSync` with `outcome` over the five-value answer set and the presence rules - `headBefore` present exactly when the lane's HEAD could be read before the act and **absent** when it could not (a valid answer, never an empty string, never a fabricated SHA - R61), `headAfter` iff `synced`, `paths` iff `conflicted` and then **sorted ascending, cut to at most 8 entries and then to the largest prefix that fits the 1024-byte record**, with no partial path, and the additive **`pathsTotal`** member iff `conflicted`, carrying the record's own total count before truncation (`24` in the wide arm, `8` in the eight-long-path arm) exactly as the record has it and never recounted from the cut `paths` list (R61, R65, R66), `cause` iff `failed`, `iteration` iff this invocation completed a merge, `recordedAt` iff `recorded`; assert every absent member is an absent key, never `null` and never `{}`. Assert the **additive `behind` member's presence rule** (R17, DM-12, AC-F5-6): a boolean present exactly when the comparison is computable, for every `sync` form (default and `--check`), `true` and `false` both being present values; absent - not `false`, not `null` - when there is no recorded base head or the local read fails; and that its absence never changes the `outcome` token. Assert the **additive `consumed` member's presence rule** (R38, spec §8.1, DM-12): one boolean on the `laneSync` object on **every** `sync` form, `true` exactly when any record in the lane's `dispatch.lane-sync` family carries `iteration` and `false` otherwise - always present, never absent, never `null`, and computed from the one bounded family read the invocation already performs, so the counted store shows the same single family read with the member as without it; assert `true` and `false` both on the default form and on `--check` (the values are exercised by `TC-SYNCTAIL-001`, `TC-SYNCTAIL-012` and `TC-SYNCTAIL-007`; this step pins the contract), and that the member moves no outcome token and adds no sixth answer value. Assert the no-base `--check` arm answers `failed` with `cause: unclassified` and `recorded: false` under the same presence rules, with no sixth token (TP-R8).
4. Human answer: assert one bounded `key=value` block over the same facts, <= 16 lines and <= 2 KiB, single-line values, in the declared key order, with `behind` rendered as one additive line when present and no line when absent.
5. Exits: assert `0` exactly for `up-to-date` and `synced`; assert `1` for `conflicted`, `failed` and `sync-budget-exhausted`, each a data-bearing answer with **no** top-level error identity; assert the append-failure split: a **`synced`** record or **either `up-to-date` answer** (the contained path and the merge-port `up-to-date`) whose append fails exits **2** with the delivered `state.write.failed` identity and no successful answer, while a **`conflicted`** or **`failed`** record whose append fails keeps its own outcome with its `paths` or `cause`, `recorded: false` and no `recordedAt` at exit **1** - never exit `2`, never `state.write.failed` (R52, R61, R64).
6. **The answer-only refusal is post-fetch and pre-merge** (R11, DEC-11, DM-5, §8.1): on a lane whose iteration is spent and whose branch is behind, drive the default form and assert the answer is `sync-budget-exhausted` with exit `1`, `recorded: false`, no `recordedAt` and `behind: true`; assert **exactly one fetch** ran and the behind test resolved from the fetched head (the budget bounds merges, not fetches or answers), that **zero** merge and **zero** push invocations occurred, proven by recording transports, and that no record was appended anywhere in the lane's family; assert the same lane whose branch contains the base instead answers `up-to-date` with one record appended (`TC-SYNCTAIL-012`), so a pre-act implementation fails this step by name; and assert `--check` remains available on the same lane (it merges nothing, so the budget never bars it) and answers per `TC-SYNCTAIL-007`.
7. Assert the answer carries **no CI member**: no verdict, no conclusion, no check-run count - the CI read is `verify gates <ref> --head <sha>` (`TC-SYNCTAIL-013`), and a CI member on `sync` is declared drift (R12, AC-F5-5).
8. Redaction: assert the delivered serialization chokepoint is used unchanged, so a planted secret-shaped fact appears in neither form, and that a value exceeding the bound is truncated or refused by the declared rule rather than emitted unbounded.
9. Assert no delivered error identity was added for the refusal path and that the command is reachable only through the prompt-required composition.
10. **The base-resolution order (R30)**: drive the default form in the three arms and assert the declared order, exactly and in this sequence:
    - Arm A: the newest active lane record's `baseRef` wins; assert the composition's resolved-base fact recorded **zero** consultations, the one fetch argv names the record's `baseRef` (`fetch --no-tags --refmap= <remote> <baseRef>`), and the appended `dispatch.lane-sync` record carries that `baseRef` and the fetched `baseHead`.
    - Arm B: with no `baseRef`, assert the composition's resolved base for the lane is used (`dispatchBaseBranch` with its delivered integration-base fallback, the same value provisioning records), including the sub-arm where `dispatchBaseBranch` is absent and the fallback value is the one fetched and recorded; assert one fetch and one record naming that branch.
    - Arm C: with neither resolving, assert the answer is `failed` with the delivered `cause: unclassified` at exit `1` and `recorded: true` with `recordedAt`, that **exactly one** `dispatch.lane-sync` record lands with `outcome: failed`, the `unclassified` cause, **no `baseRef`** (no base resolved), **no `baseHead`** (no base head was fetched, and a `failed` record carries none - R39), no `paths` and no `iteration`, and that the recording fetch and merge transports recorded **zero** invocations, no push ran and no pull request exists (no base is guessed from the checkout).
    - Assert the resolution stays inside the one bounded read posture: one bounded lane-record read (the delivered lane read shape), the one bounded lane-sync family read the invocation already performs for the iteration budget (TP-R9), and the composition's resolved-base fact already in hand - no second lane-record read, no extra family read, no second store read, no network call; assert the recording base read's count is the same in all three arms, so a failed resolution adds no read.
11. **The parser-level arm (R42, R43)**: invoke the **real `runCli` parser**, not the handler directly, for `sync <ref> --check` and assert the delivered result - the machine answer's `outcome`, `behind`, `consumed`, `recorded: false`, the exit code, and no `iteration` echo - and for a malformed ref or an undeclared extra argument assert the delivered grammar refusal **before** any read, act or append. The parser must store `--check` so the handler reads it (the defect this arm pins: a handler reading `flags.check` silently performs a default-form sync); assert the `--check` form performs zero fetches, zero merges and zero records. A direct handler call would miss the parser defect this arm exists to catch.
12. **The edge readings on production-length data (R44, R48, R52, R61, R64, R65, R66)**: with the production-length fixtures, assert a `synced` record fits within the **1024**-byte bound and that a `synced` record whose append fails exits **2** with the delivered **`state.write.failed`** identity (the state-failure exit), never exit `1` and never a `recorded: false` success; assert the **`up-to-date` record whose append fails**, at the command's wiring point on both the contained path and the merge-port `up-to-date` answer, exits **2** with the same identity and no successful answer, exactly as `synced` (R61); assert a **`conflicted` or `failed` record whose append fails** keeps its own outcome with `paths` or `cause`, `recorded: false` and no `recordedAt` at exit **1**, never exit 2 and never `state.write.failed`, so the more useful report survives (R64); assert an **unreadable HEAD** answers with `headBefore` **absent** (a valid record and answer, never `""`) while the record still lands; assert an **ancestry-read failure** answers `failed` with `cause: unclassified` at exit 1, performs no merge and appends no `synced` record (a failed read is never "behind" and never a merge); assert a merge that answers **up-to-date** is never recorded as `synced` and never consumes the iteration (answer `up-to-date`, one record with no `iteration`); assert an **eight-long-path** conflict answers with the sorted prefix that fits the 1024-byte record, with `pathsTotal` naming the total path count as `8` on both the record and the answer, and lands its record (R65, R66); and assert a **completed merge whose record cannot land** exits **2** with the delivered `state.write.failed` identity and no `synced` answer, while `consumed` stays `true` because the merge completed (R48, R52).

**Expected Outcome**:

- `sync` is a peer of its 29 delivered siblings: typed grammar, bounded answers, declared exits, no new identity, five outcome values with no CI member, additive `behind` and `consumed` booleans whose presence rules never move an outcome token (with `consumed` present on every form and costing no extra read), a `failed` record whose `baseRef` is present only when a base resolved and whose `baseHead` is always absent, an absent `headBefore` when the HEAD is unreadable and a sorted `paths` prefix (at most 8 entries, cut to fit 1024 bytes, `pathsTotal` naming the record's total: `24` in the wide arm, `8` in the eight-long-path arm) when `conflicted`, the append-failure split (`synced` and both `up-to-date` answers fail closed with `state.write.failed` at exit 2; `conflicted` and `failed` keep their outcome with `recorded: false` at exit 1), and the declared base-resolution order applied exactly (the newest active lane record's `baseRef`; else the composition's resolved base with its integration-base fallback; else `failed`/`unclassified` with one `failed` record and no fetch or merge), and the behaviour is proven through the real `runCli` parser beside the production-length and edge-reading arms (spec §8.1, spec F-5 "The base branch", DM-4, DM-6, DM-12, NFR-2, NFR-7, AC-F5-1, AC-F5-5, AC-F5-6, R30, R38, R39, R42, R43, R44, R48, R61, R64, R65, R66).

#### TC-SYNCTAIL-009 - Real-git arm: the fetch and merge argv are ones git accepts; the sync is a merge, never a rebase

**Scenario Type**: Happy Path + Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, AC-F5-2, NFR-4, NFR-10, NG-5, RSK-4, RSK-14
**Test Type(s)**: Integration (real git, real child process, local bare repository), Contract (the declared operation union)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-real-git.test.ts` (new) over `tests/fixtures/dispatch/parity/temp-repo.ts` and `tests/fixtures/dispatch/parity/fetch-remote.ts`; the sync operation in `packages/adapters/src/git/merge.ts` with **no** child-runner override; the declared union in `packages/core/src/contracts/merge.ts` (`MERGE_GIT_OPERATIONS`) with its two exact pins `tests/structure/merge-contract.test.ts` and `tests/checks/merge-landing-retirement.test.ts` (Existing - Update); the seeded gate fixture `tests/fixtures/lint/commitlint-repo.ts` for step 6
**Tags**: @backend, @git

**Preconditions**:

- A temporary base repository, a **local bare repository** as the fetch remote (a directory path, never a URL), and a temporary clone holding the lane branch and its commits; the user and system git configuration neutralized by the delivered fixture helper, a fixed identity and date (TP-R5).
- The seam constructed with its **default runner** and default timeout: this is the one layer where a real git process is the point.
- The gate fixture for step 6 is created by `tests/fixtures/lint/commitlint-repo.ts`, which seeds the repository's own `commitlint.config.js` and links the checkout's `node_modules` (TP-R17), so `PASS` is produced by the real tool with a real configuration.

**Steps**:

1. Advance the base in the base repository and push it to the bare remote, then move the lane branch behind; run the sync's fetch through the seam's default runner; assert the fetch is accepted by git, that `--no-tags`, `--refmap=` and the explicit base ref are what git received, and that the fetched head is readable from the clone.
2. Run the merge through the default runner with the fetched head; assert it is accepted, that the resulting commit is a merge (two parents, the lane's previous head first) and that the merge subject is a conventional merge subject.
3. Assert `git status` is clean and the lane head equals the recorded `headAfter`.
4. **Negative arms**: (a) force a real conflict on one path and assert the seam returns the conflicted path, the abort restores the pre-merge state (head unchanged, clean status, no merge in progress) and no commit was left; (b) leave the lane worktree with a dirty tracked file and assert the sync refuses with `merge.transaction-aborted` naming the dirty tree and starts no merge; (c) leave the lane HEAD detached (the delivered provisioning state) and assert it refuses naming the unattached/foreign HEAD and starts no merge.
5. **The rebuttal of `refresh`**: assert by argv scan across every invocation of this suite that no `rebase` and no `refresh` operation ran, so the delivered rebase path is neither reused nor reachable from the sync.
6. **Gate interaction**: run the delivered `scripts/lint-commit-range.sh --base <base>` against the seeded fixture whose range ends with the merge commit; assert the verdict is **`PASS`** (not `SKIP`, which is now the config-less control in `TC-SYNCTAIL-004` arm C) and never `FAIL`, proving the repository's conventional configuration ignores the merge subject.
7. Assert every configured remote is a local filesystem path (no `://`), so the case cannot reach a network even if a credential domain were configured; run the matrix twice and assert identical outcomes; dispose both repositories.
8. **The declared operation union (R4)**: assert the append-only sync operation is a declared member of the seam's closed `MERGE_GIT_OPERATIONS` export in `packages/core/src/contracts/merge.ts`, so the exported union stays the truth of everything the seam performs; assert the two exact-array pins (`tests/structure/merge-contract.test.ts`, `tests/checks/merge-landing-retirement.test.ts`) moved by exactly **one** member and were not relaxed; and assert the no-force-capable pattern pin stays green - the new member's name matches none of `force|push|reset|hard|delete-remote`, and the pin still enumerates every member rather than being weakened to a subset check.
9. Assert the seam performs **no fetch** of its own: the fetch ran through the fetch seam (recorded once, step 1) and no merge-seam invocation carries a `fetch` verb, which is the merge seam's unchanged contract and the subject of `TC-FETCH-002`.

**Expected Outcome**:

- The sync's fetch and merge are argv git accepts, the merge's preconditions refuse honestly against real git, the sync is an append-only merge and never a rebase, the operation is a declared member of the seam's closed union with no force-capable variant anywhere, and the merge subject keeps the post-sync gate honestly `PASS` under the repository's own configuration (AC-F5-1, AC-F5-2, NFR-4, NFR-10; spec Appendix A's push-contract argument, TP-R17).

**Notes / Clarifications**:

- This case exists because every other sync proof injects a child runner that returns scripted text: an injected runner validates the argv literally, not git's grammar. An argv git rejects would keep the rest of the battery green - the exact failure mode the delivered GH-416 real-git arm was added to close.
- The bare remote is a local path, so "no network" holds at the transport level; determinism comes from the fixture's fixed identity, date and isolated configuration.

#### TC-SYNCTAIL-010 - The tail's bounds

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, AC-F5-2, AC-F5-3, AC-F5-4, NFR-4, NFR-5
**Test Type(s)**: Integration (recording transports)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-bounds.test.ts` (new)
**Tags**: @backend

**Preconditions**:

- Recording ports for the fetch, the merge, the push and the CI read (there is **no** gate port, TP-R7), plus the child runner's argv log; every arm of TC-SYNCTAIL-001..007 and TC-SYNCTAIL-012 replayed through the counters.

**Steps**:

1. Per tail invocation, assert exactly **one** fetch and **at most one** merge; assert the post-final `--check` performs zero fetches, so one invocation never fetches twice; assert a **re-entered** tail performs at most one fetch **per invocation** and **no merge at all** (its iteration is spent), so the merge budget is per life and every other bound is per invocation (`TC-SYNCTAIL-012`, NFR-4, NFR-5).
2. Per evidence-sequence invocation, assert at most one post-sync gate run **by the lane-run instruction** - an ordered act over the delivered script, not a typed port: the typed stack records zero gate invocations on every arm (TP-R7) - **one** synced-head push, and **one** CI read window of at most `lane.ci-wait`; the delivered GH-416 final `push <ref>` is that step's own act and is bounded separately (one per tail).
3. Assert every git act is fixed argv, one attempt, 60 000 ms, and literal non-shell; assert no act retried after any refusal (invocation counts across all arms), and that no act is skipped on a path that requires it.
4. Assert the tail's total act count is at its declared maximum in the happy arm and strictly less in each refusal arm, so the bound is a ceiling and not a description; assert the re-entry arms spend exactly one fetch and one record per corrected attempt, re-run the gate once over the corrected range before the push, and perform **no merge** while the budget is spent.
5. Assert the run performed zero network calls beyond the injected transports, and that the clock was read from the injected source only.
6. Assert the second lane admitted beside a synced lane does not repeat any of the first lane's acts (the acts are per tail, not per repository).

**Expected Outcome**:

- The tail is bounded exactly as declared, on every path, with no retry, no second fetch per invocation, and no second merge across the lane's life (NFR-4, NFR-5, spec Appendix C, TP-R9).

#### TC-SYNCTAIL-011 - The ordered `pr_creation` tail is pinned on the agent definition and the lifecycle prompt, with a planted inversion

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, AC-F5-2, DEC-5, RSK-5
**Test Type(s)**: Structure + doc-conformance (position assertions over the agent definition and the lifecycle prompt)
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/dispatch-sync-tail-surfaces.test.ts` (new); the surfaces `.opencode/agent/pm.md` (the `pr_creation` step) and `packages/core/src/domain/dispatch-prompt.ts` (the built lifecycle prompt, whose five section markers are unchanged); the landed GH-416 pin `tests/checks/lane-push-surfaces.test.ts` (Existing - Update: re-keyed, see step 7)
**Tags**: @backend, @docs

**Preconditions**:

- The delivered `pm` agent definition's `pr_creation` step and the built lifecycle prompt.
- The prompt inventory (`tests/fixtures/prompt-inventory/lifecycle.json`).

**Steps**:

1. **Agent surface, order and the one rule**: assert the `pr_creation` step - **the step whose id is `10`** - states the sequence in the declared order: sync (fetch, behind test, merge when behind) -> the evidence sequence (post-sync gate -> synced-head push -> CI read through `verify gates <ref> --head <sha>`) -> pull-request create/update -> PR-URL note -> `phase complete <ref> pr_creation` -> `push <ref>` -> post-final `--check` -> final message, with the re-entry rule stated for a lane whose tail stopped downstream. Pin **the one rule and the fact a lane reads exactly**: the gate, the synced-head push and the CI read run whenever the `sync` answer the lane just received carries `consumed: true` - the lane's `dispatch.lane-sync` family records a consumed iteration, because this invocation completed a merge or an earlier record did, read by the one bounded family read - and no pull request exists yet; they run after a merge and on every re-entry, and never when the answer carries `consumed: false`. Assert the instruction names the member `consumed` (the `sync` answer's always-present boolean) and keys the sequence on it, and **never** on the answer's `iteration` member, which is present only when this invocation completed a merge (R38). Pin the commit-range gate instruction as the one the quality-gates step (the step whose id is `8`) already uses. Assert the order by **position** in the text: the index of the sync instruction precedes the index of the evidence-sequence instruction, which precedes the index of the pull-request create/update instruction, which precedes the phase-completion instruction, which precedes the final-push instruction.
2. **Prompt surface, order and the one rule**: build the lifecycle prompt and assert it carries the one sentence naming the sync before the pull request and the reporting rule, with the same positional order and the same one-rule condition keyed on the `consumed` answer member (`true` = the family records a consumed iteration, `false` = none; never the `iteration` member), and that the five declared section markers are present, in order, and byte-identical to the branch point.
3. **The refusal rule and the DM-10 report rule**: assert the step states that a conflict, an unmet merge precondition, a gate failure, a refused push, a red or unconfirmed CI and a spent-lane refusal with a merge needed each stop the tail with no pull request, that a spent lane still fetches and answers `up-to-date` when the base is contained so the tail can re-enter, and that the lane does not claim mergeability. Pin the prohibition clause itself (a distinctive fragment), not the bare words "stop" or "no pull request": a presence check on those words passes even when the prompt instructs the opposite. Assert also that **both the agent definition and the lifecycle prompt name the CI bound (`lane.ci-wait`) and the operator remedy** - raise `lane.ci-wait` and re-run the tail, with the lane not re-synced - so the DM-10 report rule is pinned on the agent definition and the lifecycle prompt as a sentence (the two-surface pin, judged from observed evidence; AC-F5-5).
4. **The planted inversions**: on a scratch copy of `pm.md`, move the pull-request create/update instruction before the sync instruction and re-run the pin; assert the case fails **by name**. On a second scratch copy, replace the `consumed` condition with the answer's `iteration` member (the pre-ruling wording) and re-run the pin; assert the case fails **by name**, so the pin is on the member that decides and not on a phrase that reads the same either way (R38). A pin that survives either inversion is a presence check, not an ordering-and-condition check, and is rejected.
5. Assert no new lifecycle section marker or prompt phase was added (DEC-5), and that `pnpm check:prompt` passes with the edited `pm.md`.
6. Assert the two surfaces are asserted **separately**, so a missing sequence in either fails by name (they reach different lanes: a typed spawn versus an operator-run `pm`).
7. **The GH-416 pin re-key (I-3)**: the landed `tests/checks/lane-push-surfaces.test.ts` takes the **first** literal `push <workItemRef>` in step 10 and requires it after the phase completion. The synced-head push this change inserts earlier in the same step trips that. Assert the pin is **re-keyed, never relaxed**: it resolves the evidence push - the occurrence after `phase complete <workItemRef> pr_creation` - by position (for example by searching the step text from the phase-completion index), and still asserts that this occurrence follows the phase completion and precedes the final message and `STOP`. Assert the re-key keeps the pin's meaning ("the evidence push never precedes the phase completion"), that the delivered prohibition sentence is still pinned as a sentence and not by word presence, and that the planted-mutation arms of the delivered suite still fail. Assert also that the pin's re-key is the only change to that suite.

**Expected Outcome**:

- The agent definition and the lifecycle prompt carry the same ordered tail, the same one rule keyed on the `consumed` answer member and its family fact, the same refusal rule and the same DM-10 report rule; the ordering and the condition are proven load-bearing by two planted inversions, and the GH-416 evidence-push pin is re-keyed to the post-completion occurrence without weakening it (AC-F5-1, AC-F5-2, AC-F5-5, CB-1's route (ii), R26, R37, R38).

#### TC-SYNCTAIL-012 - Re-entry after each downstream stop: the corrected lane fetches, appends `up-to-date` and reaches the pull request

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, F-5, AC-F5-4, AC-F5-2, DM-4, NFR-5, RSK-13, DEC-11
**Test Type(s)**: Integration (injected transports, recording counters)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-reentry.test.ts` (new); the budget read and the record append in the `sync` command's use case; the tail's ordered instruction in `.opencode/agent/pm.md` and `packages/core/src/domain/dispatch-prompt.ts` (the re-entry rule is pinned by `TC-SYNCTAIL-011` step 1)
**Tags**: @backend, @api

**Preconditions**:

- Six stopped arms, each starting from a lane whose iteration is **spent** (`iteration: 1` already recorded) and whose branch **already contains** the fetched base head: arm 1 a post-sync gate `FAIL`; arm 2 an unresolved gate `ERROR`; arm 3 a refused synced-head push; arm 4 a red CI; arm 5 a `pending` CI at the bound; arm 6 an `unknown` CI at the bound.
- A seventh (negative) arm: a spent lane whose branch is **behind** the fetched base head.
- Injected: the fetch transport (returns the base head; records argv and count), the merge transport (records invocations), the push transport, the `github-check-runs` transport behind the CI-only head mode, the clock, and a counted store. The gate is the lane-run instruction (TP-R7), so the arms assert the **observed** verdict that stopped the first pass, not a typed port.

**Steps**:

1. For each of the six arms, drive the first pass to its stop and assert the stop is the named one (gate verdict, push cause, or CI verdict) with **no pull request** created - the precondition that makes re-entry the subject.
2. Re-enter with `sync <ref>` and assert **exactly one** bounded fetch and one behind test ran (the budget bounds merges, not fetches or answers), that the behind test resolved `contained` from the fetched head, and that **zero** merge invocations occurred (R11, DEC-11, spec F-4 "The budget").
3. Assert the re-entry appends **exactly one** `dispatch.lane-sync` record with `outcome: up-to-date`, **no** `iteration` member, **no** `headAfter`, and the fetched `baseHead`; assert the family still holds the earlier `iteration: 1` record unchanged (append-only, and consumption still reads spent from any record). Assert also that when this `up-to-date` record's append fails - including the `up-to-date` answer the merge port reaches - the invocation exits **2** with the delivered `state.write.failed` identity and returns no successful `up-to-date` answer, exactly as `synced` fails closed (R61).
4. Assert the answer is `up-to-date` at exit `0`, with `recorded: true`, `recordedAt` present and `behind: false`, and that the additive **`consumed` member is present and `true`** on that `up-to-date` answer, because the family still holds the earlier `iteration: 1` record while this invocation appended none (R38, DM-12); assert that `sync` performed no gate act, no push and no CI read (those belong to the tail's ordered instruction, not to the sync command), so the member is what carries the fact forward.
5. Assert the tail proceeds past the sync in **all six arms**: because the answer carries `consumed: true` (the family's earlier `iteration: 1` record, step 3) and no pull request exists, the ordered instruction re-runs the post-sync commit-range gate over the corrected range **before** the push (the gate is the lane-run instruction the quality-gates step, id `8`, already uses), then the corrected head is pushed by the delivered non-force `push <ref>`, then the CI-only head read answers for the pushed head, and the pull-request create/update step is **reached**. Assert the observable the tail reads is that `consumed: true`, and not the `iteration` member, which the re-entry answer does not carry - the property finding 1 said no lane-readable surface could convey (AC-F5-4, spec Appendix C's re-entry note, R26, R38).
6. Arm 7 (negative): assert the answer is `sync-budget-exhausted` at exit `1` with `recorded: false`, no `recordedAt`, `behind: true` and `consumed: true` (the family still records the consumed iteration, R38), **zero** merge invocations and **no** record appended; assert the tail stops there with no pull request and that the lane names the reason rather than claiming mergeability.
7. Assert the fetch cost is declared and bounded rather than hidden: each re-entry costs exactly one bounded fetch (60 000 ms, one attempt, no retry loop), the record count grows by exactly one per corrected attempt, and no arm re-fetches within one invocation (`TC-SYNCTAIL-010` step 1) - the residual this case accepts is stated in §8.3 R-4 (RSK-13).
8. Assert the `up-to-date` re-entry record is foldable evidence (`sync:up-to-date`) when a classification follows, and that no arm invents a new record outcome, cause or answer token (`TC-SYNCFACT-004`).

**Expected Outcome**:

- A lane whose sync succeeded and whose tail stopped downstream can be corrected and re-enter: it fetches, tests, appends one `up-to-date` record, answers `up-to-date` with `consumed: true`, then - because that member says the family records the consumed iteration and no pull request exists - re-runs the gate over the corrected range before the push, pushes, reads CI and reaches the pull request again, while a lane that is genuinely behind is refused with no merge and no record (AC-F5-4, spec F-5 "Re-entry after a downstream stop", Appendix C's re-entry note, DEC-11, R26, R38).

**Notes / Clarifications**:

- This is the case that closes the deadlock the readiness gate found: a pre-act budget refusal made every downstream stop terminal for a spent lane. The assertion that distinguishes the corrected implementation from that one is step 2's **one fetch with zero merges**, not the answer token alone.

#### TC-SYNCTAIL-013 - The CI-only head mode: `verify gates <ref> --head <sha>` needs no pull request and returns the delivered `pass`/`fail`/`unknown` verdict behind four derived decision labels

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-5, API-4, DM-10, NFR-4, NFR-12, NG-13, DEC-5
**Test Type(s)**: Integration (real command path over injected provider transport, the real edge runtime, and the composed production runtime) + structure (the answer vocabulary)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/verify-gates-head-mode.test.ts` (new: the mode's contract, the real `createVerifyGatesCommandRuntime` transport arm with its no-resolution control, and the composed-production `lane.ci-wait` arm) + `tests/behaviour/verify-gates-ci.test.ts` (Existing - Update: the head-mode cell beside the delivered full-workflow cells) + `tests/behaviour/verify-gates-surface.test.ts` (Existing - Update: the flag's grammar and the `verify change`/`verify deploy` refusals) + `tests/structure/verify-gates-contract.test.ts` (Existing - Update: the mode's declared contract)
**Tags**: @backend, @api

**Preconditions**:

- A pushed head SHA and a recording `github-check-runs` transport; **no open pull request exists** in the fixture and the open-PR read records any invocation (it must record none).
- Four arms, named by the decision label the tail derives from each: all required checks succeeded (`green`, from the delivered `pass` verdict); a required check failed (`red`, from `fail` with `ci-failed`); a required check is still running at the read window's end (`pending`, from `ci-pending` at the bound); a check is unreadable or absent (`unknown`, from the delivered `unknown` verdict or an unconfirmed outcome at the bound). A recorded lifecycle/PR-gate evaluator that fails loudly if invoked.
- `lane.ci-wait` at a small injected bound for the `pending` arm, and at `0` for a one-read arm.
- Two refused-form arms (R40): `verify change <ref> --head <sha>` and `verify deploy <ref> --head <sha>`, against a recording set of reads, provider transports and appends that must record nothing.
- The parser-level arms (R42, R51, R52): `verify gates <ref> --head <sha>`, the equals form `verify gates <ref> --head=<sha>`, and a bare `--head` with no value, each invoked through the real `runCli` parser; only `--head <sha>` is accepted and returns the delivered verdict, the equals form is refused by the delivered unknown-flag/invocation identity (the shared parser is not widened, R51), and the bare `--head` is refused with the delivered `fallback.invocation` identity (no new identity, R52).
- **The wiring-point fixtures (R61, F-3/F-9)**: a `github-check-runs` page whose `pageItemCount` is exactly `VERIFY_GATES_CI_RUN_LIMIT` (and a 99-item control beside it); a pending read over a **25 s** injected bound; and the composed-production runtime (`createProductionComposer` plus `runEntrypoint`) carrying a **non-default** `lane.ci-wait` and the `0` value, with the four fallback sites deriving from `LANE_DEFAULTS.ciWaitMs` rather than a second literal. The source-text pin is **replaced** by these behavioural arms, not supplemented (R63).
- **The real-runtime transport arm (R62)**: a temporary checkout with an `origin` remote; the **REAL** `createVerifyGatesCommandRuntime` in its production instance shape (the repository resolution is not stubbed away and the check-run read is not injected as a function) over an injected provider transport; a green check-run page. A control runtime with the repository resolution removed (the pre-fix shape) must fail with `verify.gates.unavailable`/`address-unresolved` and record zero transport calls, so the arm discriminates. The injected-read arms alone are explicitly not evidence for this arm (R62).

**Steps**:

1. **No pull-request resolution**: invoke `verify gates <ref> --head <sha>` and assert the open-pull-request read records **zero** invocations, that no `pull request` resolution is required, and that the command succeeds with no pull request present (R12, spec §8.1).
2. **The lifecycle and pull-request gates are skipped**: assert the lifecycle-finalization, owner-gate, squash-preflight and push-parity evaluations record **zero** invocations, and that the report's verdict is drawn from the `ci-green` source alone. A mode that still evaluated them fails this step by name (NG-13).
3. **One delivered verdict behind the four derived decision labels**: for each of the four arms, assert the mode returns exactly one of the delivered `verify gates` verdict values (`pass | fail | unknown`) for the named head, together with the delivered CI outcome and reason tokens (`ci-green`, `ci-failed`, `ci-pending`, and the delivered unresolved causes), and that the arm's decision label is exactly the one the tail derives from those values - `green` (pass), `red` (fail with `ci-failed`), `pending` (`ci-pending` at the bound), `unknown` (unknown or unconfirmed at the bound); assert that no contract verdict, reason or failure class outside the delivered set exists, and that the four labels are derived decisions rather than contract tokens (NFR-12, R25).
4. **The bound and the observed verdict**: for the `pending` and `unknown` arms, assert the read window ends at `lane.ci-wait`, the observed verdict is what is reported, and the answer names the bound; assert the `lane.ci-wait: 0` arm performs exactly one read and reports the observed verdict with no wait.
5. **Grammar and errors**: assert `--head` takes exactly one full-hex SHA, that a short, non-hex or repeated value is the delivered `input.value.rejected` before any read, that a bare `--head` with no value is the delivered `fallback.invocation` (no new identity, R52), and that the mode introduces no new error identity.
6. **The full workflow is unchanged**: assert a `verify gates` invocation without `--head` still resolves the open pull request and still evaluates the lifecycle and pull-request gates (the delivered suites' cells pass unchanged), so the mode is additive and not a rewrite (NG-13).
7. **`sync` keeps five values and no CI member**: assert the `sync` answer object carries no CI verdict, conclusion or check-run count in any form, and that its outcome set is exactly the five declared values - the tail's CI evidence comes from this mode and nowhere else (R12, AC-F5-5; shared with `TC-SYNCFACT-004` step 1 and `TC-SYNCTAIL-008` step 7).
8. Assert the mode starts no act other than the check-run read: zero pushes, zero merges, zero fetches, zero appends and zero capsule events.
9. **`--head` is accepted with `gates` only (R40, spec §8.1 "`verify gates <ref> --head <sha>` contract")**: invoke `verify change <ref> --head <sha>` and `verify deploy <ref> --head <sha>` and assert each is refused by the **delivered** unknown-flag/input rejection for that form - the identity the delivered grammar already produces for an undeclared flag or an invalid value on the `verify` command, with no new error identity introduced - at exit `1` and **before any read**: zero store reads, zero provider/check-run reads, zero open-PR reads, zero lifecycle or pull-request gate evaluations, zero appends and zero capsule events, and no verification record. `verify` is one command definition whose handler dispatches on the first positional, so a flag declared for `gates` is parsed for the sibling forms; assert the mode is scoped to `gates` and that no artifact, test or agent instruction composes `verify change`/`verify deploy` with `--head`. Asserted in `tests/behaviour/verify-gates-surface.test.ts` beside the flag's grammar.
10. **The parser-level arms (R42, R51, R52)**: invoke the **real `runCli` parser** (never the handler directly) for `verify gates <ref> --head <sha>` and assert it returns the delivered verdict for the pushed head with no pull-request resolution - proving the parser stores the flag as `--head` and the handler reads it. Invoke the equals form `verify gates <ref> --head=<sha>` and assert it is **refused by the delivered unknown-flag/invocation identity** (the shared parser is not widened, so `--head=<sha>` does not reach the handler and produces no verdict, R51). Invoke the bare `--head` (no value) and assert it is refused with the delivered **`fallback.invocation`** identity (no new identity, R52), before any read, with zero store reads, zero provider reads and zero appends. A direct handler call would miss the parser and human-renderer defect this arm exists to catch.
11. **The injected-clock window (R45)**: assert the `lane.ci-wait` window in every arm is measured by the **injected clock only** (no wall-clock read): `green` and `red` complete on their first read, `pending` ends exactly at the injected bound with the derived `pending` label, `unknown` ends at the bound with the derived `unknown` label, and the `0` arm performs exactly one read and reports the observed verdict with no wait and no second read.
12. **The truncation guard at the wiring point (R61, F-3)**: invoke the mode through the real `verify gates <ref> --head <sha>` handler and composed runtime - never the pure `evaluateHeadCi` alone - with a full check-run page whose `pageItemCount` is exactly `VERIFY_GATES_CI_RUN_LIMIT`; assert the delivered `unknown` verdict with the delivered `ci-truncated` reason (never `pass`), and assert the 99-item control (one below the limit) answers `pass`, so the guard is wired rather than present only in the evaluator. Assert the expected-job set is honoured on the same path: a missing expected job is never read as green.
13. **The poll interval at the wiring point (R61, F-3)**: through the same handler and composed runtime, drive a pending read over a **25 s** injected bound and assert the recorded sleeps are exactly `10 000`, `10 000` and `5 000` ms (the delivered poll interval, the short final wait inside the bound), that the clock advanced by exactly the bound, and that the window ends with the derived `pending` label; a `0` bound still performs exactly one read with no sleep.
14. **The composed-runtime `lane.ci-wait` arm (R61, F-9, R63)**: through `createProductionComposer` plus `runEntrypoint` with a real config directory, inject a **non-default** `lane.ci-wait` and drive a pending read; assert the read reaches the transport, the pending answer's `boundMs` equals the configured value, and the four fallback sites derive from the single `LANE_DEFAULTS.ciWaitMs` declaration (no second literal states the default). With `lane.ci-wait: 0`, assert exactly one read, no sleep and the observed verdict; assert the same composed path names a missing expected job as `unknown`/`ci-missing-jobs` rather than green. Assert this behavioural arm **replaces** the source-text pin on `production.ts` - no `expect(source).toContain(...)` remains as the threading proof (R63).
15. **The real-runtime transport arm (R62)**: build one runtime through the **REAL** `createVerifyGatesCommandRuntime` over a temporary checkout with an `origin` remote and an injected provider transport, then invoke `verify gates <ref> --head <sha>`. Assert the transport receives the check-runs URL `/commits/<sha>/check-runs?per_page=100`, a green page answers the delivered `pass` verdict (with `ci-green`), and no pull request was resolved. Then build the control runtime with the repository resolution removed (the pre-fix shape, no `readRepository`) and assert the same invocation answers `verify.gates.unavailable`/`address-unresolved` with **zero** transport calls - so the arm discriminates and is not another injected-read arm (R62).

**Expected Outcome**:

- The lane has a CI read it can invoke before any pull request exists: one declared mode that resolves no pull request, skips the lifecycle and pull-request gates, returns the delivered `verify gates` verdict (`pass | fail | unknown`) with the delivered CI outcome and reason tokens for the pushed head within the bound, from which exactly one of `green`/`red`/`pending`/`unknown` is derived with no new verdict, reason or failure class, and leaves `sync`'s five-value answer untouched; the flag is accepted with `gates` only, so `verify change`/`verify deploy` with `--head` are refused before any read; the mode is proven through the real `runCli` parser and every `lane.ci-wait` arm runs on the injected clock; the truncation guard and the poll interval are proven at the **wiring point** through the handler; the composed-production runtime (`createProductionComposer` plus `runEntrypoint`) proves a non-default `lane.ci-wait` and `0` in place of the source-text pin; and the REAL `createVerifyGatesCommandRuntime` over an injected transport requests the check-runs URL and answers `pass` on a green page, with a no-resolution control that fails (AC-F5-5, spec §8.1 "`verify gates <ref> --head <sha>` contract", DEC-5, NG-13, R40, R42, R45, R61, R62, R63).

#### TC-FETCH-001 - The fetch seam's house style: fixed argv, non-interactive, no credential read, bounded - proven against a local bare repository

**Scenario Type**: Happy Path + Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, NFR-4, NFR-10, RSK-14, DEC-12
**Test Type(s)**: Integration (real git, real child process, local bare repository as a path) + Contract (argv, guards, refusal classification)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/git-fetch-seam.test.ts` (new: the contract, the guards and the refusals over a recording child runner) + `tests/behaviour/git-fetch-seam-real-git.test.ts` (new: the real-git arm) over the new fixture `tests/fixtures/dispatch/parity/fetch-remote.ts` and the delivered `tests/fixtures/dispatch/parity/temp-repo.ts` (`isolateGitConfiguration`); the seam `packages/adapters/src/git/fetch.ts`
**Tags**: @backend, @git

**Preconditions**:

- A temporary base repository with at least two commits, a **local bare repository** as the fetch remote (a directory path, never a URL), and a temporary clone whose base branch is behind the bare remote's branch; the user and system git configuration neutralized by the delivered helper, a fixed identity and date (TP-R5, TP-R11).
- The seam constructed with its **default runner** and default timeout for the real-git arms; a recording child runner for the contract arms.
- A planted ambient credential surface: a credential helper configured in the isolated configuration, a token-shaped environment variable, and a `GIT_TERMINAL_PROMPT`-sensitive expectation, each of which the seam must neither read nor let prompt.

**Steps**:

1. **Fixed argv**: assert the seam's invocation is exactly `fetch --no-tags --refmap= <remote> <base>` as an argv array (no shell string, no interpolated ref), one attempt, and that the resolved remote comes from the one bounded local configuration read (`branch.<branch>.remote`, then `origin`) - the remote name is an argument, never a URL. The `--refmap=` is required because without it git opportunistically updates the shared `refs/remotes/<remote>/<base>` in the clone's common directory, where parallel tails would contend on one ref lock, while with it the seam writes only `FETCH_HEAD` (R28).
2. **Real git accepts it**: run the seam against the local bare repository and assert git accepts the fetch, the fetched base head is readable in the clone, and `--no-tags`, `--refmap=` and the explicit base ref are what git received.
3. **No shell, no script path**: assert the child is spawned literally (no `shell: true`), the seam declares no script-path literal, and the argv array is frozen (a mutated argv attempt fails rather than reaching the child) - shared with `TC-NOSHELL-001` step 1-3 and asserted here at the seam.
4. **Non-interactive and no credential read (RSK-14)**: assert the child is spawned non-interactively in the delivered guard's own form - no inherited terminal and no inherited stdin (the same literal-spawn shape the push seam uses: `shell: false`, piped stdio), so a prompt cannot be answered - that **zero** credential-helper invocations are recorded, that the planted token-shaped environment variable is never read or echoed, and that the seam reads no credential store or helper output; assert a negative control where a remote that would prompt causes the delivered named refusal (e.g. `auth-rejected`/`remote-unavailable`) rather than a hang, and that the child is terminated at the bound.
5. **Bounded**: assert the timeout is the injectable value with 60 000 ms as the production default, that a timeout produces the delivered `timed-out` cause, that there is exactly one attempt with no retry, and that a hung child is terminated rather than waited past the bound.
6. **Honest refusals**: for each declared cause, drive one arm and assert the closed classification - a missing or ambiguous remote, an unreachable remote and a refused credential map to `remote-unavailable` / `auth-rejected` as declared, a spawn failure to `spawn-failed`, a timeout to `timed-out`, and anything unclassifiable to `unclassified`; assert no stderr, remote URL, user name or credential fragment reaches the classified cause or any record.
7. **Remote-name guard**: assert a remote name that is not a plain configured name (a path, a URL, a `-`-leading token, an option-looking value) is refused before any child starts, in the push seam's declared guard style.
8. **No push, no force, and the write confined to `FETCH_HEAD` (R28)**: in a temporary clone, capture `git for-each-ref` before and after the real-git fetch and assert every `refs/remotes/**` ref is unchanged and that `FETCH_HEAD` was written; assert no push, no prune and no tag write, and that the seam's argument surface cannot express a force, a refspec destination or a ref other than the base.
9. Assert the whole suite configures only local filesystem remotes (never a URL containing `://`) and runs twice with identical outcomes; dispose every repository.

**Expected Outcome**:

- The typed stack's first remote-read act is a bounded, fixed-argv, literal non-shell, non-interactive fetch that writes only `FETCH_HEAD`, leaves every `refs/remotes/**` ref unchanged, reads no credential, refuses by a closed cause, and is accepted by real git against a local bare repository - with the merge seam untouched (AC-F5-1, NFR-4, NFR-10, RSK-14, DEC-12, R28).

**Notes / Clarifications**:

- This case exists because the fetch is a **new seam**, not a widening of the merge seam: every property the merge seam never had to carry (a remote, a credential chain, an interactive prompt, a network read) is proven here and nowhere else, so the merge seam's unchanged no-network contract stays truthful (`TC-FETCH-002`).

#### TC-FETCH-002 - The merge seam stays network-free: its no-fetch scan is green unchanged, and the no-shell surface covers the new seam

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-10, NG-12, DEC-12, RSK-14
**Test Type(s)**: Checks (static scan over the committed tree) + structure (the declared surface sets)
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/merge-branch-read-scan.test.ts` (Existing - No Change; run as delivered) + `scripts/checks/no-shell-dispatch.ts` and `tests/checks/no-shell-dispatch.test.ts` (Existing - Update: the declared surface list)
**Tags**: @backend

**Preconditions**:

- The delivered `tests/checks/merge-branch-read-scan.test.ts`, whose "no fetch exists on the merge path" cell asserts zero `fetch(` findings in `merge-transaction.ts`, `commands/merge.ts`, `packages/adapters/src/git/merge.ts` and the composition's merge block, and asserts the seam contains no `"fetch"` verb, with a planted control the matcher must find.
- The delivered no-shell surface set and the new fetch seam module.

**Steps**:

1. Run `bun test tests/checks/merge-branch-read-scan.test.ts` **as delivered** and assert it is green with **zero edits** to that file: no assertion is relaxed, no matcher is narrowed, and its planted controls still fail when planted. A change to this file is a contract change and is declared drift (R13, spec NG-12).
2. Assert the merge seam's source contains no `fetch` verb and no network primitive, and that the fetch lives only in `packages/adapters/src/git/fetch.ts` - asserted by the scan's own population, read from the tree rather than from this plan.
3. Assert the sync's merge and the fetch are separate operations: the sync's fetch call is attributed to the fetch seam and the merge act to the merge seam, and no module imports the fetch seam into the merge path.
4. Assert the no-shell surface set **covers** the new seam: removing the fetch module from the declared surface list fails the check by name (a planted-surface control), so the new seam cannot be added to the tree without entering the invariant's population.
5. Assert the scan and the surface-list check both run inside the aggregate gate (`pnpm check:no-shell` and `pnpm check`'s test step), so a later fetch added inside the merge seam is caught.

**Expected Outcome**:

- The fetch is a sibling seam and the merge seam remains network-free by its delivered scan, with the new seam inside the no-shell invariant (NFR-10, NG-12, DEC-12, RSK-14, R13).

#### TC-BEHIND-001 - Ticket AC-5 fixture: `behind` is present on all three surfaces when computable

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, AC-F6-1, DM-6, DM-7, G-6
**Test Type(s)**: Conformance (real operator command path over a counted store) + golden
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-status-behind.test.ts` (new) + `tests/conformance/dispatch/dispatch-operator-status.test.ts` (Existing - Update: two cases) + `tests/golden/dispatch-status-worktree.test.ts` (Existing - Update: new snapshot `tests/golden/status-behind.txt`) + `tests/golden/lanes-list.test.ts`, `lanes-show.test.ts`, `board-grid.test.ts` (Existing - Update) + `tests/behaviour/lanes.test.ts`, `board-lanes.test.ts` (Existing - Update)
**Tags**: @backend, @api

**Preconditions**:

- A lane with a readable lane record carrying `worktreePath` and `baseRef`, and a newest `dispatch.lane-sync` record carrying `baseHead`; the lane's worktree head ahead of and behind the base in two arms.

**Steps**:

1. `dispatch status <ref> --json`: assert `behind: true` in the behind arm and `behind: false` in the up-to-date arm, as a boolean, with every delivered member unchanged (`worktreePath`, `park`, `lanePush`, the state and staleness facts).
2. `lanes list` and `lanes show <ref>`: assert each lane row carries `behind` as a boolean in both arms, and that the delivered row members are unchanged.
3. `board`: assert each lane row carries `behind` as a boolean in both arms, through the same ref-keyed join shape as the delivered `worktreePath` join, and that a lane without a worktree is unaffected.
4. Assert the human renderings gain exactly one additive line/cell per row when present, appended after the delivered fields, with the value rendered from the boolean (TP-R2).
5. Assert machine presence and human presence cannot disagree, on all three surfaces.
6. Assert the three surfaces answer with the **same** boolean for the same lane in the same fixture state (one rule, three renderings).

**Expected Outcome**:

- All three surfaces say whether each lane is behind, additively and consistently (AC-F6-1, spec Flow 6).

#### TC-BEHIND-002 - Absence is byte-identical on all three surfaces

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, AC-F6-1, DM-7, NFR-7, §8.5
**Test Type(s)**: Conformance + golden
**Automation Level**: Automated
**Target Layer / Location**: the same suites as TC-BEHIND-001, plus `tests/behaviour/dispatch-additive-stability.test.ts` (Existing - Update: `behind` joins the additive-only pin) and the committed `tests/fixtures/dispatch/lane-record-branch-point.ts` (the pre-change lane record: `worktreePath` present, `baseRef` absent)
**Tags**: @backend, @api

**Preconditions**:

- The four not-computable arms: (a) a lane record with no `worktreePath`; (b) no readable comparison base (no lane-sync record and no `baseRef`, i.e. a pre-change lane record); (c) a failed local ancestry read; (d) a failed local base-ref read.
- The delivered branch-point goldens and captured fixtures for every surface and state (live, stale, terminal, absent ref, unreadable store, pre-change store), including the committed `tests/fixtures/dispatch/lane-record-branch-point.ts` as the pre-change lane record for arms (b) and (d).

**Steps**:

1. Render machine and human output for every arm on all three surfaces and compare **byte for byte** against the branch-point output.
2. Assert the machine form omits the key entirely (never `null`, never `false`, never `{}`) and the human form gains no line, no trailing space and no reordering.
3. Assert the `behind` fact's absence does not perturb the delivered `worktreePath` join: a lane with a worktree path but no base renders exactly as today's worktree line.
4. Assert a lane with an unreadable store answers the delivered `status.collector.*` identity rather than an absence of `behind` masquerading as computability.
5. Assert no golden was regenerated for this change on the absent arms; a regenerated absent-arm golden is a defect to escalate.
6. Assert the pre-change lane record arm is the declared backward-compatibility case, using the committed `tests/fixtures/dispatch/lane-record-branch-point.ts`: absent `baseRef` -> absent `behind` -> today's bytes (spec §8.5, §19, R49).

**Expected Outcome**:

- Existing consumers see no change until the fact is computable, and then one additive member (AC-F6-1, NFR-7).

#### TC-BEHIND-003 - The read posture: at most two bounded local reads per lane

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, AC-F6-1, DM-7, NFR-6, NFR-8, RSK-8
**Test Type(s)**: Conformance (counted store, recording filesystem edge, recording local-git double)
**Automation Level**: Automated
**Target Layer / Location**: `tests/conformance/dispatch/dispatch-operator-behind-posture.test.ts` (new) + `tests/conformance/dispatch/dispatch-operator-posture.test.ts` (Existing - Update: the `behind` read joins the posture sweep) + `tests/behaviour/lanes.test.ts` (`TC-SCHED-012` zero-write cells)
**Tags**: @backend, @api

**Preconditions**:

- A recording local-git double that counts invocations **per lane** (the ancestry read and, when needed, the base-ref head read); `countStore` around the lane, park and lane-push families; a recording filesystem edge; no provider transport composed.
- Every count is taken through the **production closures** (the same composition the three operator surfaces run), not a test-local helper: the counted store wraps the production read path and the recording local-git double wraps the production comparison (R47).

**Steps**:

1. For one `dispatch status` answer with a computable fact, assert at most **two** bounded local read-only invocations for that lane: one when a lane-sync `baseHead` stands, two when the `baseRef` fallback must resolve.
2. Assert the count is per lane, not per row: three lanes cost at most six, and neither surface takes a per-row extra read.
3. Assert zero network calls (no transport is composed), zero fence acquisitions, zero appends, zero deletions, and zero process starts other than the recorded read-only git invocations.
4. Assert a failed or slow read answers absence with **no retry loop**: exactly one attempt, then absence.
5. **The widened posture, stated once (R15, R29, R59)**: assert each of the three surfaces answers within the delivered lane read plus the delivered park and lane-push reads (the three delivered record reads), plus **one bounded `dispatch.lane-sync` family read per lane-sync store**: exactly one on the repository's own store for `dispatch status` and `lanes`, and one per project store `board` lists (so `board --all` over two stores takes one on each), **never** a cross-store read on the invoking store for another project's lane; plus at most the two bounded local read-only git invocations per lane. Condition each store's family read on a listed lane **of that store** having a worktree path, not on the current lane's computability: when any listed lane of the store has one, one family read is taken for that store's contribution (so a lane with a worktree path but no readable base still costs that one read and then answers absence), and the read is never one per lane and never repeated after a failed or slow read; **zero** family reads are taken for a store when none of its listed lanes has a worktree path. Assert a pre-change store whose lanes carry no worktree path costs the delivered three reads plus at most one **per listed store**, on `lanes` and `board` as well as on `dispatch status`.
6. Assert byte/mode/mtime stability of the state directory and the worktree across the three answers, with planted decoy artifacts unchanged.
7. **The production closure and newest-per-lane dedupe (R47, R59)**: seed the lane-sync family with three records for the same lane (two older, one newest) and assert the production closure reads the newest per `(repository, ref)` only, so that lane costs **two** git invocations (not three or six); assert the one family read **on that store** serves the dedupe, that **zero** family reads are taken for a store whose listed lanes have no worktree path, and that the three delivered reads plus at most one family read **per listed store** is the whole cost - measured on the counted store and the recording local-git double, not on a test-local double.
8. **The two-checkout board arm (R59)**: seed two checkouts (project `alpha` and project `beta`) each with its own lane-sync store and a lane whose branch is behind its own base. Assert `board --project beta` renders beta's **own** `behind` (computed from a family read on beta's store, not the invoking store), taking exactly **one** family read on that project store; assert `board --all` takes exactly **one family read per listed project store** (one on alpha, one on beta - never one on a single invoking store for both), that each lane row's `behind` matches its own store's records (a cross-store join would report the wrong boolean for one project), and that a third listed project with no worktree path costs zero family reads. Assert the same two-checkout fixture answers `lanes` with one read on the invoking repository's own store.

**Expected Outcome**:

- The widened posture is exactly the three delivered record reads plus one bounded lane-sync family read **per lane-sync store** - exactly one on the repository's own store for `dispatch status` and `lanes`, one per project store `board` lists (so `board --all` may take one per project store), never a cross-store read on the invoking store for another project's lane - when at least one listed lane of that store has a worktree path (zero for a store when none of its listed lanes has one), and at most two bounded local reads per lane (with three records for one lane costing two git invocations through the production closure), with nothing else added; a pre-change store costs the delivered three reads plus at most one per listed store (NFR-6, RSK-8, DM-7, R15, R29, R47, R59).

#### TC-BEHIND-004 - The comparison-base preference

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, AC-F6-1, DM-6, DM-7, DEC-6
**Test Type(s)**: Integration + unit (the pure comparison-base rule)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-status-behind.test.ts` (new) plus a unit cell over the pure comparison-base function
**Tags**: @backend

**Preconditions**:

- Arm A: a newest lane-sync record with `baseHead` H1 **and** a lane record whose `baseRef` local head is H2 (moved ahead of H1).
- Arm B: no lane-sync record, a lane record with `baseRef`; the local base head resolves.
- Arm C: a lane-sync record whose `baseHead` is older than a newer local base head (the stale-base case).
- Arm D: no lane-sync record and no `baseRef`, using the committed `tests/fixtures/dispatch/lane-record-branch-point.ts` (pre-change record; absent, shared with TC-BEHIND-002).

**Steps**:

1. Arm A: assert the comparison used H1 (the recorded fetched head), that the answer is computed against it, and that the local `baseRef` head was **not** read (one invocation only).
2. Arm B: assert the local `baseRef` head was resolved and compared (two invocations, or one plus the resolution).
3. Arm C: assert the stale recorded head under-reports as declared - the answer is computed from H1, not from the newer local head - and that the surface declares no more than the advisory fact (spec DEC-6, RSK-7).
4. Assert the unit rule returns the same choice the three surfaces use (one function, three call sites).
5. Assert the rule never infers a base: with no record and no `baseRef` it returns "not computable", never the repository's default branch guessed from the checkout.
6. Assert the fact carries no path or SHA in any answer beyond what the lane payloads already carry (NFR-8).

**Expected Outcome**:

- The indicator prefers the lane's own fetch and falls back to the recorded base branch, discloses its staleness by absence where it cannot compute, and never guesses (DEC-6, RSK-7).

#### TC-LANECLOSE-001 - Ticket AC-6 fixture: closeout of lane A among two live lanes

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-1, AC-F9-3, DM-8, NFR-11, G-5
**Test Type(s)**: Integration (the hermetic closeout production composition)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/closeout-per-lane.test.ts` (new) over the delivered production-composition pattern; the rule in `packages/core/src/domain/closeout.ts` (`buildCloseoutPlan`, `runCloseout`) and `packages/core/src/domain/lane-worktree-plan.ts` (the sweep)
**Tags**: @backend, @git

**Preconditions**:

- One temporary repository with two live lanes A and B, each with its own worktree at its own path, its own branch, seeded runner logs, a live lease, and a lane record; the cap 2.
- A's pull request merged with the merged head equal to A's branch head; B's lane still live and unmerged.
- A recording filesystem edge, a recording git seam, an injected clock; the tracker/PR interactions are harness fakes (the delivered no-live-calls discipline).

**Steps**:

1. Run closeout for A; assert the plan resolved A's worktree from **A's** lane record only (the B record is not a candidate).
2. Assert the order of operations, observed from the recorded calls: A's merge confirmation (merged head equals A's branch head) -> bounded sweep of A's runner logs to the per-work-item closeout directory -> destination verification -> post-sweep safety predicate on A's worktree -> removal -> deferred branch deletion.
3. Assert A's worktree no longer exists and A's branch is deleted.
4. Assert B is untouched on every axis: B's worktree path exists and its contents are unchanged, B's branch exists at the same head, B's runner logs are intact (byte-identical), B's lease is still live at the same heartbeat, and B's newest lane record is unchanged.
5. Assert the sweep was bounded (`LANE_LOG_SWEEP_BYTE_CAP`) and destination-verified, and that no log byte of B's crossed into A's closeout directory.
6. Assert exactly one lease-related append, if any, and that it concerns A only; assert zero deletions outside A's worktree.
7. Assert A's **queue entry** is removed while B's lease is live (the per-lane queue-removal rule; `TC-LANECLOSE-004` owns the rule's arms and this step only asserts that the fixture's full closeout performs it), and that B's queue entry is untouched.

**Expected Outcome**:

- One lane's closeout removes exactly one worktree, after that lane's own merge and sweep, and disturbs no other lane - the ticket's AC-6 fixture (spec Flow 7, AC-F7-1, NFR-11).

#### TC-LANECLOSE-002 - An unmerged, missing or foreign worktree is refused without removing anything

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-1, DM-8, NFR-11
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/closeout-worktree-refusal.test.ts` (Existing - Update) + `tests/behaviour/closeout-per-lane.test.ts` (new)
**Tags**: @backend

**Preconditions**:

- Arm A: a lane stopped without a merge (delivered behaviour, restated for the concurrent case), with a live sibling lane.
- Arm B: a lane record whose `worktreePath` is missing on disk.
- Arm C: a lane record whose `worktreePath` is another live work item's worktree (a forged or copied record).
- Arm D: a lane record whose `worktreePath` equals the main checkout.

**Steps**:

1. Run closeout for each arm; assert a named refusal and that **no** worktree was removed in any arm.
2. Assert the logs of the addressed lane and of every live sibling are intact, and that no branch was deleted.
3. Arm D: assert the main checkout is never a removal target, by identity (the clone's main checkout path) rather than by name only.
4. Arm C: assert the foreign path is refused and that the owner lane's record, worktree and lease are untouched.
5. Assert each refusal left the lane record and the lease unchanged, and appended nothing but the closeout's own declared refusal evidence.
6. Assert re-running closeout after the refusal with a corrected state proceeds (the refusal is not sticky).

**Expected Outcome**:

- Removal is strictly gated: an unmerged, missing or foreign worktree is refused and nothing is destroyed (NFR-11, DM-8).

#### TC-LANECLOSE-003 - The ordering is load-bearing (mutants) and the deferred branch deletion is lane-scoped

**Scenario Type**: Canary
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-1, NFR-11, RSK-1
**Test Type(s)**: Checks (mutation) + behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/closeout-mutants.test.ts` (Existing - Update: the per-lane ordering rules) + `tests/behaviour/closeout-worktree-idempotency.test.ts` (Existing - Update: the deferred deletion arm)
**Tags**: @backend

**Preconditions**:

- The delivered mutant corpus for closeout worktree ordering, extended with five per-lane mutants: removal before merge confirmation; removal before the sweep; sweep to a wrong destination; the safety predicate evaluated on the pre-sweep state; removal of the repository's other worktree.

**Steps**:

1. Apply each mutant against TC-LANECLOSE-001's fixture and assert the per-lane suite fails **by name**; a mutant that leaves the suite green is a missing assertion, and the case fails.
2. Assert the planted mutants never leak into output, residue or capsule evidence, and that they are applied to a scratch copy, never to the working tree.
3. Assert the deferred branch deletion completes for the closed-out lane only: A's branch is gone, B's branch exists at the same head, and the deferred deletion is idempotent on a re-run (no second deletion, no error).
4. Assert the main checkout is never a removal or deletion target in any mutant or valid arm.
5. Assert the delivered single-lane closeout ordering cells still pass unchanged (the change makes the rule explicit; it does not relax it).

**Expected Outcome**:

- Each named ordering rule and the lane scoping are proven load-bearing by a failing mutant (NFR-11, spec DEC-7).

#### TC-LANECLOSE-004 - Per-lane queue removal: a landed lane's entry is removed while a sibling's lease is live

**Scenario Type**: Happy Path + Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, F-7, AC-F9-3, AC-F7-1, DM-8, NFR-11, RSK-1
**Test Type(s)**: Integration (the hermetic closeout production composition over a real store)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/closeout-queue-removal.test.ts` (Existing - Update; the delivered TC-QLC-020..022 suite) - extended additively with the per-lane queue-removal arms over the delivered production-composition fixture; the two removal-time lease checks and the per-lane predicates in `packages/core/src/app/queue.ts` (`queue-remove-lease`'s delivered cells are the baseline) and `packages/core/src/domain/closeout.ts`
**Tags**: @backend

**Preconditions**:

- Cap 2, one repository, two live lanes A and B, each with its own worktree, branch, lease and lane record, and one queue entry each.
- A's pull request merged (merged head equals A's branch head); B's lane still live, unmerged, heartbeating at the injected instant.
- A delivered cap-1 baseline: the same closeout for a single-lane repository, captured from the branch point as a captured-string fixture (TP-R6's discipline), so the cap-1 path can be compared byte for byte.
- A recording store and a capsule-event counter.

**Steps**:

1. Run closeout for A; assert only A's queue entry is removed and B's queue entry is present and byte-identical (same key, same members).
2. Assert **B's live lease neither blocks nor is released**: the removal completes with B's lease live, and after the removal B's lease record is unchanged (same `leaseId`, same heartbeat, no release record for B appended) - the per-lane form of the two removal-time lease checks (R16, spec F-9 "Queue removal per lane").
3. Assert the two removal-time lease checks are evaluated **per lane**: a live lease for A at removal time gives the delivered `lease-held`/`queue.precondition.unmet` refusal for **A's** entry only, while B's live lease does not produce either refusal for A's entry; seed both cases and assert the identity each produces.
4. Assert B's worktree, branch, logs, lane record and lease are untouched on every axis (shared with `TC-LANECLOSE-001` step 4), so the queue-removal arm does not reach beyond the entry.
5. Assert A's own lease is released by A's closeout as delivered (or left per the delivered rule), and that releasing A never releases B.
6. **Cap 1 is byte-identical**: run the single-lane closeout and assert the removal output, the identities and the appended records match the branch-point baseline byte for byte, with no capacity or per-lane text.
7. Assert the removal appends no record kind beyond the delivered set (no new kind, no new field for the per-lane rule) and that a second closeout of A is a delivered no-op.
8. Assert the whole arm performed zero network calls and no unrelated process start (the delivered closeout posture).

**Expected Outcome**:

- Removing a landed lane removes exactly that lane's queue entry; a sibling's live lease neither blocks it nor is released by it; the two removal-time lease checks are per lane; and cap 1 is byte-identical to today (AC-F9-3, spec F-9, DM-8, NFR-11, DEC-7).

#### TC-MULTIREPO-001 - The amendment fixture: a two-member plan refuses before the claim

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-8, AC-F8-1, DM-9, DM-11, G-7, RSK-10
**Test Type(s)**: Integration (real command path over an injected plan read)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-multi-repository.test.ts` (new) over `tests/fixtures/cross-repository/two-members.ts`; the detection wired at the dispatch composition in `packages/cli/src/production.ts` (`readPlanMembers` + `parsePlanMembers`)
**Tags**: @backend, @api

**Preconditions**:

- A plan for the dispatched change declaring two distinct member repository keys, built by the delivered two-members fixture (one entry and one lane per member keyed `<changeRef>@<repoKey>`, and no bare-ref entry). The plan is **readable in the invoking checkout** (the spec's declared precondition).
- A recording plan read that counts invocations and records its position in the composition's call order; a recording queue-entry read that records whether it ran; recording claim, spawn, resume and worktree ports; a counted store; a capsule-event counter; the main checkout on the base branch.

**Steps**:

1. Dispatch `<changeRef>`; assert exit `1`, code `dispatch.multi-repository-unsupported`, one bounded single-line detail naming the work item and both member keys.
2. Assert **exactly one** bounded local plan read and that it used the delivered plan reader and member parser (no second read, no provider read).
3. **The plan read precedes the queue-entry lookup (R21, finding 19)**: assert from the recorded call order that the plan read ran **before** the queue-entry read, and that the refusal is produced without needing a bare-ref entry to exist - which is the property that makes the refusal nameable for a member-declaring plan at all (spec F-8, DM-9, DEC-8).
4. Assert the refusal precedes the claim: the claim port recorded zero invocations, and zero lease, lane, attempt, sync and event appends exist.
5. Assert zero spawns, zero resumes and zero worktree provisions.
6. Assert the main checkout is untouched: `HEAD` still the base branch, working tree clean, no change branch created.
7. Assert the identity is drawn from the error table and is not a `fallback.internal` (the row assertions are TC-ERRTABLE-001).

**Expected Outcome**:

- A two-member work item is refused by name, after one bounded read that precedes the entry lookup, before anything is claimed or started, and never in the main checkout (AC-F8-1, spec Appendix E, R21).

#### TC-MULTIREPO-002 - An absent or unreadable plan keeps today's `queue.entry.unobserved`; an unparseable or member-less plan is byte-identical

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-8, AC-F8-1, DM-9, RSK-10
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-multi-repository.test.ts` (new); the composition order in `packages/cli/src/production.ts` (`readPlanMembers` before the entry lookup)
**Tags**: @backend

**Preconditions**:

- Four arms, each a single-repository work item: (a) no plan file; (b) a plan that cannot be read (permission or I/O failure); (c) a plan that parses as invalid; (d) a plan with `members: []`.
- The delivered dispatch fixtures for the same work item at the branch point, captured as captured-string baselines.

**Steps**:

1. Arm (a) and arm (b): drive the dispatch and assert the outcome is the **delivered `queue.entry.unobserved`** refusal - the honest limit the spec declares (spec F-8, §14, DEC-8) - with the same identity, exit and detail as the branch-point baseline, and that no refusal is fabricated in its place.
2. Arm (c) and arm (d): drive the dispatch and assert the path is byte-identical to today - the same admission outcome, the same refusal identity if any, the same spawn, the same appended records - because an unparseable or member-less plan is not a multi-repository plan.
3. Assert **no** `dispatch.multi-repository-unsupported` is produced in any arm, and that a plan read failure never refuses a single-repository work item with a misleading identity (RSK-10's exact failure direction).
4. Assert the bounded plan read happened **once** in each arm and **before** the queue-entry lookup: a recording entry read proves the plan read precedes it, and that an absent or unreadable plan is not re-read after the entry lookup fails.
5. Assert the output (text and machine envelope) is byte-identical to the branch-point baseline in every arm, including arm (a)/(b)'s `queue.entry.unobserved`.
6. Assert a member-less plan and a plan with one member both take the unchanged path (shared with TC-MULTIREPO-003 arm B).

**Expected Outcome**:

- The detection refuses only a parsed plan with two or more distinct member keys; an absent or unreadable plan keeps today's `queue.entry.unobserved`, and every other state is today (AC-F8-1, DM-9, RSK-10, R21).

#### TC-MULTIREPO-003 - A member ref keeps the delivered grammar refusal; a one-member plan is not refused by this rule

**Scenario Type**: Edge Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-8, AC-F8-1, DM-9, NFR-12
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-multi-repository.test.ts` (new); the run-form grammar in `packages/cli/src/commands/dispatch.ts`
**Tags**: @backend

**Preconditions**:

- Arm A: `dispatch <changeRef>@<repoKey>`; arm B: a plan declaring exactly one member.

**Steps**:

1. Arm A: assert the delivered `input.value.rejected` grammar refusal (the `^[A-Z]+-\d+$` run-form rule), with **zero** plan reads (the grammar refuses before the plan is read), zero claims and zero acts.
2. Arm A: assert the refusal names the grammar, not the multi-repository rule, so the two refusals stay distinguishable.
3. Arm B: assert no `dispatch.multi-repository-unsupported` is produced; assert the work item then takes the delivered path, whose outcome for a bare-ref dispatch of a member-declaring plan is the delivered `queue.entry.unobserved` (the declared deferred behaviour, spec §7.3) - asserted as "not this change's refusal", not as a claimed improvement.
4. Assert a member ref never reaches a claim in any arm.
5. Assert the two identities map to distinct error-table rows and distinct exits (the row detail is TC-ERRTABLE-001).

**Expected Outcome**:

- A member ref is not a work item; a one-member plan is not multi-repository; only the two-or-more case is refused by the new identity (AC-F8-1, spec DEC-8 boundary).

#### TC-LOCKSTEP-001 - Lockstep regression: every delivered cap-1 lease outcome equals today

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, AC-F9-1, AC-F1-1, AC-F1-3, NFR-1, NFR-9, DM-1
**Test Type(s)**: Integration + conformance (the delivered cells, extended not rewritten)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/queue-lease.test.ts` (`TC-LEASE-001/003/004/005`), `tests/behaviour/queue-lease-takeover.test.ts`, `queue-lease-renewal-narrowing.test.ts`, `queue-hold-claim.test.ts`, `queue-park.test.ts`, `queue-remove-lease.test.ts`, `queue-single-flight-purity.test.ts`, `dispatch-single-flight.test.ts` (`TC-QLC-040`), `dispatch-harness-lease.test.ts`, `tests/conformance/dispatch/dispatch-parity-admission.test.ts` (`TC-ADMIT-001..006`) - all Existing, extended only with the per-lane shapes the change declares; the committed `tests/fixtures/dispatch/lockstep-baseline.ts` (the delivered verdict-tuple baseline, captured at the branch point)
**Tags**: @backend, @api

**Preconditions**:

- The cap set to the shipped default `1` in every arm; the delivered fixtures and the delivered refusal table.
- The committed `tests/fixtures/dispatch/lockstep-baseline.ts`, holding the delivered verdict tuples (identity, exit, projection) including the error-table projection tuples, so this case compares against a captured baseline rather than asserting equality informally.

**Steps**:

1. **Stale takeover with evidence**: assert a stale lease for the same lane is taken over and the takeover record carries the delivered incident evidence (previous holder, lease, heartbeat age, last heartbeat) exactly as today; assert a stale lease for another lane is simply not live (not taken over).
2. **Release and park**: assert releasing lane A releases only A's lease and appends A's park; assert the sibling lanes are untouched; assert releasing with a stale expected heartbeat stays a noop.
3. **Renewal**: assert a lane renews only its own lease at `min(lane.liveness-interval, queue.lease-ttl / 2)`, that its `not-owned` noop is unchanged, and that a second lane's lease never masquerades as the first's (the renewal lookup keys on `(repository, ref)`).
4. **`leaseHolder`**: assert the answer is the lane's own live holder, per lane, never inferred from a sibling and never from the fold's first entry.
5. **Single flight and conflict**: assert the delivered `queue.single-flight` (same-ref, any holder, including the dispatch holder itself) and `queue.lease-conflict` (other ref) cells pass unchanged; assert a lease at its TTL is stale and the dispatch proceeds.
6. **Readiness and precedence at cap 1** are asserted in TC-LOCKSTEP-002; **the fold parity** in TC-LANELEASE-001/002.
7. Assert the whole delivered battery's outcomes are **equal**, not merely green: capture each cell's verdict tuple (identity, exit, projection) and compare against the committed `tests/fixtures/dispatch/lockstep-baseline.ts`. The only permitted delta anywhere in this case is the lane lease's `leaseScope` value.
8. **The operator claim beside live and stale lane leases (R46, review B6)**: at cap 1, seed a live lane lease in the repository and drive the operator `queue claim`; assert it **refuses on any live lane lease first**, before any takeover, for **both ref orders** (the operator's ref equal to the live lane's ref, and the operator's ref different from it), so a live lane lease always blocks the operator claim. Then seed a **stale** lane lease and assert the operator claim takes it over, again in both ref orders, with the delivered stale-takeover evidence. Assert the live-first ordering explicitly: no stale takeover is attempted while any live lane lease stands, and the stale takeover happens only after no live lease blocks it.

**Expected Outcome**:

- Cap 1 is today: every delivered lease outcome, its evidence and its projection are unchanged, the operator claim still refuses on any live lane lease before any stale takeover (in both ref orders), and the equality is proven against the committed baseline rather than assumed (AC-F9-1, NFR-1, R46).

#### TC-LOCKSTEP-002 - Readiness (`repo-free`) and precedence: slot arithmetic at cap 1 and cap 2

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, AC-F9-1, NFR-1, DM-1
**Test Type(s)**: Integration + unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/queue-readiness.test.ts` (Existing - Update: the slot cells), `tests/behaviour/queue-precedence.test.ts` (Existing - Update: the capacity cells), the pure conditions in `packages/core/src/domain/queue-readiness.ts` (`repoFreeCondition`) and `packages/core/src/domain/queue-precedence.ts`
**Tags**: @backend

**Preconditions**:

- Three fixtures: (i) one lane's own live lease; (ii) another lane's live lease with the cap 1; (iii) another lane's live lease with the cap 2; (iv) a live `repo-exclusive` lease at cap 2.
- Two entries in one repository, and a batch of entries across two repositories.

**Steps**:

1. **Readiness**: assert a lane entry is satisfied when its **own** lease is live; unsatisfied when the repository's live lane count is at the cap, with evidence naming the live lanes; satisfied when a slot is free below the cap (cap 2 with one live lane); and unsatisfied when a live `repo-exclusive` lease stands, at any cap.
2. Assert the cap-1 arms are byte-identical to the branch point (one lease per repository, the same reason and evidence strings).
3. **Precedence**: assert a lane is held by `lease-held` only when no slot is free; assert the pass projects at most the repository's remaining capacity per pass (one at cap 1, two at cap 2 with an empty repository, one with one live lane).
4. Assert the per-member lane model is unchanged: a member entry (`<changeRef>@<repoKey>`) is keyed and counted in its own repository, and there is never a cross-repository lane (GH-310's model, asserted unchanged).
5. Assert the batch scheduler can admit a second lane only when the cap and a free slot allow it, and never more than the cap in one pass.

**Expected Outcome**:

- The slot arithmetic generalises the delivered rules and reproduces them exactly at cap 1 (AC-F9-1, spec F-9 "Readiness" and "Precedence").

#### TC-LOCKSTEP-003 - Read counts and posture at admission and on the three queries

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, AC-F9-1, NFR-2, NFR-6, DM-7
**Test Type(s)**: Integration (counted store, recording edges)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/queue-single-flight-read-cost.test.ts` (Existing - Update), `tests/conformance/dispatch/dispatch-operator-status.test.ts` (Existing - Update: the delivered read-count cell), `tests/conformance/dispatch/dispatch-operator-posture.test.ts` (Existing - Update: the `behind` read joins the sweep)
**Tags**: @backend, @api

**Preconditions**:

- A counted store holding entries, leases, lanes, parks, lane-push records and one lane-sync record; recording filesystem edge; recording local-git double; the delivered posture fixtures.
- Every count is measured through the **production closures** (the composed admission claim and the composed `dispatch status`/`lanes`/`board` read path), not a test-local predicate (R47).

**Steps**:

1. Admission at cap 1 and cap 2: assert at most one verified snapshot lease read, at most one lane-sync family read and at most one plan read; assert zero new network calls before the claim and zero appends on any refusal.
2. **`dispatch status` (R15, R29, R59)**: assert the posture is the delivered lane read plus the delivered park and lane-push reads, plus **exactly one** bounded lane-sync family read on the repository's **own** store, taken only when at least one listed lane has a worktree path (zero when none has one), plus at most two bounded local git invocations per lane; assert no new record read class, no per-lane family read and no cross-store read.
3. **`lanes` and `board` (R15, R29, R59)**: assert `lanes` takes its one family read on the invoking repository's own store under the same worktree-path condition, and `board` takes **one per project store it lists** (`board --all` one per project store), never a cross-store read on the invoking store for another project's lane; plus at most two local reads per lane - and zero other additions. Assert the family read is per store, not per lane and not one for all stores; assert zero family reads for a store when none of its listed lanes has a worktree path, and that a two-store `board --all` takes exactly two.
4. Assert zero `append`, `replaceDocument`, `acquireFence`, `releaseFence` and `delete` deltas on every query, and zero process starts beyond the recorded read-only git invocations.
5. Assert a pre-change store (no listed lane has a worktree path, no lane-sync family, one lease per repository) costs the delivered three reads plus at most one **per listed store** - the family read is not taken - and answers with the fact absent, so the widened posture is only paid when a listed lane of a store has a worktree path (R29, R59).
6. Assert no read count in this case is a growing literal: the assertions are bounds ("delivered plus at most N") per the testing-strategy rule, so a later family addition has an obvious place to update.
7. **The production closure and newest-per-lane dedupe (R47, review B7)**: assert every count is measured on the production composition (the composed admission claim and the composed `dispatch status`/`lanes`/`board` closures), not a test-local predicate; seed three lane-sync records for one lane and assert the closure dedupes to the newest per `(repository, ref)` so three records cost **two** git invocations, not three or six; assert **zero** family reads for a store when no listed lane of that store has a worktree path, and that the one family read is taken once **per lane-sync store**, never per lane and never once for all stores.

**Expected Outcome**:

- The change's read cost is exactly the declared bound at both caps and on all three surfaces - one bounded lane-sync family read **per lane-sync store**, exactly one on `dispatch status`'s and `lanes`'s own store and one per project store `board` lists, never a cross-store read - measured through the production closures with the newest-per-lane dedupe costing two git invocations for three records (NFR-2, NFR-6, R15, R47, R59).

#### TC-PROMPTSURF-001 - `sync` is the thirtieth prompt-required command

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F9-2, API-1, RSK-9, §7.1, §8.1
**Test Type(s)**: Structure + checks (scripted guards)
**Automation Level**: Automated
**Target Layer / Location**: `packages/cli/src/help/prompt-required-commands.ts` (the composed set), `packages/cli/src/help.ts` (the delivered help inventory), `packages/cli/src/production.ts` (the command definition), `tests/fixtures/help-guide/coverage.json`, `doc/planning/oss-tooling/milestones/m4/commands/sync.md` (new); guards `tests/structure/dispatch-help-inventory.test.ts`, `tests/checks/help-guide-coverage.test.ts`, `tests/checks/reference-page-parity.test.ts`, `tests/checks/doc-conformance.test.ts`, `tests/behaviour/entrypoint-help-coverage.test.ts`, `tests/behaviour/entrypoint-composition.test.ts` (the composition proof), `tests/structure/entrypoint-bin.test.ts` (the entrypoint/bin pin)
**Tags**: @backend, @docs

**Preconditions**:

- The delivered 29-command composition (`push` last) and its inventories at the branch point.

**Steps**:

1. Assert `PROMPT_REQUIRED_COMMANDS` grew by exactly one - `sync` - to 30, with `sync` last and the 29 delivered members unchanged and in their order.
2. Assert the entrypoint composes it without an entrypoint edit (it mounts every member of the declared set), that the composition test enumerating the program's commands equals the prompt-required set exactly, and that the entrypoint restriction still rejects a non-listed command. The composition proof lives at `tests/behaviour/entrypoint-composition.test.ts` and the entrypoint/bin pin at `tests/structure/entrypoint-bin.test.ts`; no `tests/structure/entrypoint-composition.test.ts` exists and none is created.
3. Assert the help inventory has an entry for `sync` with a see-also target, and that `dispatch`'s delivered entries are unchanged.
4. Assert the coverage inventory registers the command and its page, that the page exists at the **M4** command-page root (`doc/planning/oss-tooling/milestones/m4/commands/sync.md`) and not at a frozen earlier-milestone root, and that it documents `--help` and `--version`.
5. Run `pnpm check:help`, `pnpm check:prompt` and the mirror suites green: `bun test tests/checks/reference-page-parity.test.ts tests/behaviour/entrypoint-help-coverage.test.ts tests/checks/help-guide-coverage.test.ts tests/checks/doc-conformance.test.ts tests/structure/dispatch-help-inventory.test.ts tests/behaviour/entrypoint-composition.test.ts tests/structure/entrypoint-bin.test.ts`.
6. Assert the prompt inventory (`tests/fixtures/prompt-inventory/lifecycle.json`) gains `sync` among `pm.md`'s required phrases, and that `pnpm check:prompt` reports the edited `pm.md` introduces no raw git write, no hand-edited phase state, no plan progress and no PR-URL phase write.
7. Assert the reference page's content declarations (the tail, the exits, the answer tokens) match the command's contract as asserted in TC-SYNCTAIL-008, so the page and the behaviour cannot drift apart.

**Expected Outcome**:

- The new command is composed, helped, paged, counted and gated exactly like its 29 peers; no inventory drifts (spec §7.1, §16, Appendix G).

#### TC-PROMPTSURF-002 - Every pinned prompt-required count and tail moves in one change, and nothing else does

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-9, AC-F9-2, RSK-9, §7.1, §16
**Test Type(s)**: Structure + checks
**Automation Level**: Automated
**Target Layer / Location**: `tests/fixtures/metrics/mounting.ts` (the `PINNING_FILES` list and the captured family list), `tests/fixtures/supervise/mounting.ts`, `tests/fixtures/steer/mounting.ts` (the historical base - **unchanged**), `tests/structure/metrics-mounting.test.ts`, `provider-mounting.test.ts`, `supervision-mounting.test.ts`, `steer-mounting.test.ts`, `tests/fixtures/entrypoint/alias-baseline.json` + `tests/checks/provider-alias-baseline.test.ts` (the help cell), `tests/checks/doc-conformance.test.ts` (the truth rows), `tests/checks/lane-push-surfaces.test.ts` (Existing - Update: the GH-416 evidence-push pin re-keyed, never relaxed - `TC-SYNCTAIL-011` step 7), `doc/planning/oss-tooling/milestones/m1/commands/provider.md` (the ordinal statement), `packages/cli/src/help.ts` (the family comment)
**Tags**: @backend, @docs

**Preconditions**:

- The branch-point baseline where every pinning suite reads 29 and `provider.md` states that `push` is the twenty-ninth and last.

**Steps**:

1. Assert every suite in the declared pinning set reads **30** (`tests/structure/metrics-mounting.test.ts`, `provider-mounting.test.ts`, `supervision-mounting.test.ts`, `steer-mounting.test.ts`), and that the declared pinning file list is unchanged apart from what the new family requires.
2. Assert the two captured family-list mounting fixtures (`tests/fixtures/metrics/mounting.ts`, `tests/fixtures/supervise/mounting.ts`) gain the thirtieth family (`sync`) as the last entry, and that every earlier entry is byte-unchanged; assert `tests/fixtures/steer/mounting.ts` is byte-unchanged (it is the historical 22 -> 23 base and does not move).
3. Assert the alias baseline's `help` cell gained exactly one `sync` line in its Commands list, with every other cell byte-unchanged, and that its deliberate-regeneration clause names this change's family (a single pinned clause, not a free-text rewrite).
4. Assert `doc/planning/oss-tooling/milestones/m1/commands/provider.md`'s ordinal statement moved from "`push` is the twenty-ninth and last" to the thirtieth tail, **as one unit with its `doc-conformance` phrase rows** in `tests/checks/doc-conformance.test.ts`; assert every other M1/M2 reference page is byte-unchanged, so this page's ordinal sentence and its rows are the only M1 exemption the change claims.
5. Assert `packages/cli/src/help.ts`'s family comment names the thirtieth and last family and that no other comment or constant moved.
6. **The negative control**: assert that a re-pin which moves anything other than the count, the registration, the last-family entry, the alias help cell, the ordinal phrase rows **and the one declared GH-416 evidence-push re-key** fails by name; state in the case's notes that this is the declared diff, so a coder cannot "fix" a failure by rewriting a snapshot page. The re-key is counted here because it is a pinned-surface edit, and it is asserted as a re-key to the post-completion occurrence, never as a relaxation of the delivered pin.
7. Assert `pnpm check:prompt` and `pnpm check:help` pass with the moved counts, and that `tests/checks/doc-conformance.test.ts`, `tests/checks/prompt-conformance-mutants.test.ts` and the re-keyed `tests/checks/lane-push-surfaces.test.ts` are green.

**Expected Outcome**:

- A thirtieth prompt-required command moves every place that states 29, in one change, by name, and nothing else (RSK-9, spec §4.1's "29 -> 30" metric, Appendix G).

**Notes / Clarifications**:

- Review B5 reports two suites gone red from the 29 -> 30 movement, not a missing test surface. The count pins are covered by the existing prompt-set cases in this plan (`TC-PROMPTSURF-001` and this case), which name every pinning suite, the two captured mounting fixtures, the alias help cell and the ordinal phrase rows; no case is added for it, and a red pin is corrected by moving the count in those suites, never by weakening this case.

#### TC-DOCCHECK-001 - The reconciled pages and `TDR-0080` state the change, and nothing silently drifts

**Scenario Type**: Manual
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-9, AC-F9-2, DEC-9, RSK-9, §16
**Test Type(s)**: Manual content check (docs layer: traceability review, markdown/link review, YAML syntax)
**Automation Level**: Manual (with `git diff --check` and the existing phrase pins)
**Target Layer / Location**: `doc/spec/features/feature-dispatch-engine.md`, `feature-scheduling-engine.md`, `feature-closeout.md`, `feature-quality-gates-and-pr.md`, `feature-delivery-lifecycle.md`, `feature-merge-verify-deploy.md`, `feature-peak-pausing.md`, `feature-board.md`, `feature-config-layer.md`, `feature-monorepo-scaffold-toolchain.md`, `feature-autonomous-delivery.md`, `doc/guides/engine-first-operations.md`, `doc/guides/change-lifecycle.md`, `AGENTS.md`, the reference pages for `sync`, `verify gates`, `lanes`, `board`, `dispatch`, `doc/quality/test-specs/test-spec-dispatch-engine.md` and `test-spec-merge-verify-deploy.md`, and `doc/decisions/TDR-0080-*.md`
**Tags**: @manual, @docs

**Preconditions**:

- The phase-7 documentation reconciliation has landed; `TDR-0080` is authored through `@decision-advisor` and ships `Proposed`.

**Steps**:

1. **Dispatch engine**: assert the page declares the lane lease (`worktree` scope, per-lane key, per-`(repository, work item)` fold), the admission order and the four refusals with the capacity detail above cap 1 and the deterministic named lease, the worktree guard, the additive `baseRef` on the lane record, the `dispatch.lane-sync` record in the record-kind inventory, the folded `sync:<outcome>`/`sync-cause:<cause>` evidence beside `push:` and `lane-push:`, the `behind` fact on the operator view with its widened read posture (the three delivered reads plus one lane-sync family read **per lane-sync store** - exactly one on `dispatch status`'s and `lanes`'s own store, one per project store `board` lists, never a cross-store read - and at most two local reads per lane), the per-lane queue removal, and the multi-repository refusal.
2. **Scheduling engine**: assert the page declares the per-lane fold, the readiness slot arithmetic (a `repo-exclusive` lease filling every slot), the precedence capacity per pass, and that the per-member queue model is unchanged.
3. **Closeout**: assert the page declares the per-lane ordering (own merge -> own sweep -> destination verification -> post-sweep safety -> removal -> branch deletion), the per-lane queue removal, and the untouched sibling lanes.
4. **Quality gates / PR and delivery lifecycle**: assert both pages declare the sync tail's order, the fetch through the new seam, the append-only merge with its three preconditions, the post-sync gate, the synced-head push, the CI read through `verify gates <ref> --head <sha>`, the re-entry rule after a downstream stop, and the rule that no pull request exists on any refusal, and that `@pr-manager`'s own pre-PR push is unchanged and follows the synced-head push when a sync ran - it is never the first remote write of a synced tail (R32, spec NG-11).
5. **Merge / verify / deploy**: assert the page declares the merged-in base, that the merge seam remains network-free with the fetch as a sibling seam, and that `merge.sync-required` remains the merge-time backstop for a base that moved after the fetch.
6. **Peak pausing, board, config layer**: assert renewal is stated per lane; the board page declares the `behind` row fact; the config page declares the four `lane.*` keys with their defaults (including `lane.ci-wait` at `1800000`), their `config.value.invalid` validation, the worktree guard, and states that the budget lives in the `lane.*` rail family (not the provider-profile page).
7. **Guides and `AGENTS.md`**: assert the engine-first operations guide states how to raise the cap, how to read a refused second lane (cap, budget, or the lane that consumed its iteration), what `behind` does and does not mean, and the CI-bound remedy; that `change-lifecycle.md` and `AGENTS.md`'s phase table describe the sync tail and its re-entry; and that the operator/daemon scope is stated as unchanged.
8. **The two kept pages**: assert `feature-monorepo-scaffold-toolchain.md` declares the new fetch seam as the git package's admitted surface (and the merge seam unchanged), and that `feature-autonomous-delivery.md` states the declared shell-fallback divergence for the session-side acts this tail adds (R23).
9. **Test-spec coverage maps**: assert `test-spec-dispatch-engine.md` and `test-spec-merge-verify-deploy.md` name the lane-lease, cap, budget, sync-fact, sync-tail, re-entry, CI-only head read, fetch seam, `behind`, per-lane closeout and queue removal, and multi-repository refusal classes with their suites, so this plan's output joins the enduring map.
10. **`TDR-0080`**: assert the record exists, is `Proposed`, has its index row, and amends TDR-0050 (DC-1..DC-3: the lease scope, the same-ref/other-ref verdicts, the never-renew rule as they now apply to a lane lease) and TDR-0078 (the per-repository renewal becoming per lane) in substance, and records the declared budget, the merge-bounded sync budget and re-entry (DEC-11), the durable sync fact, the sync-before-PR history shape, the new fetch seam with the merge seam's unchanged no-network contract (DEC-12), the worktree guard (DEC-13), and the multi-repository arm (DEC-9).
11. **Docs-layer checks**: run `git diff --check`; review markdown rendering, heading order, list and table integrity, and every changed link and path; validate every changed `.yaml` syntactically.

**Expected Outcome**:

- No silent drift: every reader is told what a lane now is, how a second lane is admitted, what the sync does and when it refuses and when it can re-enter, how CI is read before a pull request, what closeout and queue removal do, what `behind` means, and what did not change (AC-F9-2, DEC-9, DEC-11, DEC-12, DEC-13).

**Notes / Clarifications**:

- The manual review's result is recorded as a one-line pm-notes `notes:` entry naming the pages reviewed, per the testing strategy's evidence rule.

#### TC-ERRTABLE-001 - Three new rows with their projections; `queue.lease-conflict` unchanged; no new token, arm, source or field

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: DM-11, NFR-12, AC-F1-1, AC-F2-2, AC-F3-1, AC-F4-1, AC-F5-2, AC-F8-1, NG-8, NG-13
**Test Type(s)**: Checks + contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/dispatch-contract-invariance.test.ts` (Existing - Update: the refusal-row and closure pins) + `tests/checks/dispatch-doc-conformance.test.ts` (Existing - Update: the reference-page rows) + a row cell over `packages/core/src/contracts/error-table.ts`
**Tags**: @backend, @api

**Preconditions**:

- The branch-point `queue.lease-conflict` row, captured as a fixture: `domainKind: queue`, `category: transient`, `retryable: true`, `consequence: not_landed`, its summary and its remediation hint.
- The branch-point `merge.transaction-aborted` row, captured the same way, because the sync merge reuses it.

**Steps**:

1. Assert the three new rows exist with the declared projections: `queue.budget-unmet`, `queue.sync-budget-exhausted` and `dispatch.multi-repository-unsupported` each `category: user`, `retryable: false`, `consequence: not_landed`, `projectionClass: user-validation`, exit `1`, with a remediation hint that names the next action (declare a balance or lower the floor; wait for the named lane or accept the spent iteration; dispatch a single-repository work item).
2. Assert `queue.lease-conflict` is **byte-identical** to the fixture on every member - identity, category, retryability, consequence, projection class, summary and remediation - so capacity wording rides only in the bounded detail and only above cap 1 (AC-F1-1, AC-F2-2).
3. Assert `merge.transaction-aborted` is **byte-identical** to its branch-point fixture: the sync merge's precondition refusal reuses the delivered row with a detail naming the unmet precondition, so no fourth row and no altered remediation appears (R21, spec DM-11).
4. Assert no refusal in this change is a `fallback.internal`, and that every emitted identity of the five admission/refusal cases and of the sync merge's precondition arms is present in the table.
5. Assert the closure pins: the result-token set, the dispatch derivation arms, the corroboration source set, the comparison reasons, the attempt-record fields and the CI verdict vocabulary are byte-identical to the branch point (NG-8, NG-13); no case in this plan expects one to move.
6. Assert every row is documented in the pinned statements that move with it in the same commit: the table totals, the queue row set, the two-segment allowlist counts, the five count-bearing current-truth pages and `doc/spec/features/feature-result-contract.md`'s documented rows (R7, spec §18), so the error-table sync check cannot pass an undocumented entry.
7. Assert the three rows' exits are `1` and that none is mapped to exit `2` (that remains the state and park territory, asserted by the delivered suites).
8. Assert the `dispatch.multi-repository-unsupported` row's `domainKind` is `dispatch`, so the identity's domain matches its prefix.

**Expected Outcome**:

- Three declared rows, two untouched rows (`queue.lease-conflict`, `merge.transaction-aborted`), documented statements that move in the same commit, and a closed vocabulary: no refusal is internal and no new token, field or CI verdict appeared (spec DM-11, NFR-12, NG-13).

#### TC-NOSHELL-001 - The no-shell invariant covers the sync command, the fetch seam and both pushes; the sync merge is proven by the merge seam's own scans

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, NFR-10, NG-5, §21, RSK-14
**Test Type(s)**: Static invariant + behaviour
**Automation Level**: Automated
**Target Layer / Location**: `scripts/checks/no-shell-dispatch.ts` + `tests/checks/no-shell-dispatch.test.ts` (Existing - Update: the declared surface list) + the argv cells in `tests/behaviour/dispatch-sync-tail.test.ts` and `tests/behaviour/git-fetch-seam.test.ts`
**Tags**: @backend

**Preconditions**:

- The sync command composed, the sync operation present in `packages/adapters/src/git/merge.ts`, and the new fetch seam present in `packages/adapters/src/git/fetch.ts`; the delivered push seam unchanged.

**Steps**:

1. Assert the declared static surface list (`DISPATCH_FLOW_SURFACE`) gained the sync command module **and the new fetch seam module**, and that the command's own read and append paths are covered. Assert the merge seam stays **off** that surface and is proven by its own scans instead - the merge path's no-fetch scan (`TC-FETCH-002`), the no-force-capable pattern pin, and the landing-retirement check - because its `execFile` import is a rule-R3 hit, so no merge-seam entry is added and none is claimed (R27, spec NFR-10).
2. Run `pnpm check:no-shell` and assert the scan is clean; plant a `shell: true`, a script-path literal and a shell-capable import in a scratch fixture of the check's mechanism and assert each fails **by name**, including one planted **inside the fetch seam's** surface so the new seam is proven covered rather than merely listed.
3. Assert one child process per git act (counted) with the literal non-shell spawn; assert the fetch argv is `fetch --no-tags --refmap= <remote> <base>` and the merge argv names the fetched head, both fixed and shell-free.
4. Assert every act's timeout is the injected value with 60 000 ms as the production default, one attempt, and no retry; assert the fetch seam carries the push seam's non-interactive guard in the same literal-spawn form (piped stdio, `shell: false`, no inherited terminal or stdin) and reads no credential helper, whose behavioural proof is `TC-FETCH-001`.
5. Assert no force-capable variant exists anywhere: the push seam has none (the delivered invariant), the sync has none, the fetch seam has none, and `--force`, `--force-with-lease` and `+<ref>` appear in no argv expectation.
6. Assert the sync operation's argument surface cannot name a ref other than the branch, the base and the fetched head (a structural pin on the operation's input type), and that the fetch seam's own argument surface is fixed to the resolved remote and the base ref.

**Expected Outcome**:

- The `sync` command, the fetch seam and both pushes are inside the declared no-shell regime, with fixed argv, a non-interactive environment and no force-capable act, while the sync merge stays in the merge seam and is proven by that seam's own scans (NFR-10, NG-5, §21, RSK-14, R27).

#### TC-VOCAB-001 - No identifier this change coins carries the reserved word, and the scan's population is enumerated

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: High
**Related IDs**: DEC-10, NG-9, ODR-0006, AC-F9-2, RSK-9
**Test Type(s)**: Checks (structural scan over the declared contracts and surfaces)
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/dispatch-reserved-word.test.ts` (new); the population read from `packages/core/src/contracts/dispatch.ts`, `dispatch-operator.ts`, `queue.ts`, `verify-gates.ts`, `error-table.ts`, `packages/cli/src/help/prompt-required-commands.ts`, the `sync` reference page and the config key declarations
**Tags**: @backend, @docs

**Preconditions**:

- The change's coined identifiers, enumerated explicitly so the population cannot silently shrink: the four configuration keys (`lane.max-concurrent-lanes`, `lane.min-paid-balance-per-lane`, `lane.paid-balance`, `lane.ci-wait`); the record kind, schema and key prefix (`dispatch.lane-sync`, `delivery.dispatch.lane-sync.v1`, `dispatch.lane-syncs:`); every record member of Appendix D; the two evidence references (`sync:<outcome>`, `sync-cause:<cause>`) and their folded forms; the three refusal rows (`queue.budget-unmet`, `queue.sync-budget-exhausted`, `dispatch.multi-repository-unsupported`); the additive members `baseRef`, `behind` (on three payloads and on the `sync` answer), `consumed` (on the `sync` answer) and `laneSync`; the command `sync` and its `--check` flag; the `--head` flag on `verify gates`; and the help and reference-page text of `sync`, `lanes`, `board`, `dispatch status` and `verify gates`.

**Steps**:

1. Build the population above from the declared contract modules and the surface files (not from a hand-typed list that can drift), and assert the population is non-empty and contains every item named in the preconditions - a scan over a shrunken population is a vacuous pass, so this step fails by name if an item is missing.
2. Scan every member of the population for the reserved word (ODR-0006's term for a bounded project, case-insensitive, and its plural) and assert zero findings.
3. Assert the scan covers the prose surfaces too: the `sync` reference page's help text, the config page's key descriptions and the error-table remediation strings coined by this change carry no reserved word.
4. **The planted control**: insert the reserved word into a scratch copy of one member's declaration and one help line and assert the scan finds each **by name** with the offending identifier and its source location, so the scan cannot pass vacuously.
5. Assert the scan does not flag an existing delivered identifier that legitimately contains the word inside a tracker's own vocabulary or a pre-existing name (the population is the change's coined identifiers, not the whole tree), and that no delivered identifier was renamed by this change (NG-9; `TC-PROMPTSURF-002` owns the naming baseline).
6. Assert the check runs inside the aggregate gate (`tests/checks/**` is discovered by `pnpm check`), so a later identifier added to the change's contracts cannot escape it.

**Expected Outcome**:

- Every identifier this change coins - keys, record kind, schema, prefix, evidence references, additive members (`baseRef`, `behind`, `consumed`, `laneSync`), command, flags and help text - is free of the reserved word, proven by a scan whose population is enumerated rather than assumed (DEC-10, NG-9, ODR-0006).

#### TC-RELGATE-001 - The standing lockstep changeset exists before the first gate run

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: High
**Related IDs**: §18, Appendix G, RSK-12
**Test Type(s)**: Checks (the delivered PR-time release gate `TC-RELEASE-001`)
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/privacy-release.test.ts` (Existing - No Change; run as delivered)
**Tags**: @backend

**Preconditions**:

- The change edits `packages/**`, so a changeset is required; the delivered suite's declared base is `origin/main-tools`.
- The changeset is added **before** the first gate run, per the owner's delivery note.

**Steps**:

1. Run `bun test tests/checks/privacy-release.test.ts` and assert exactly one added changeset exists for the branch.
2. Assert the changeset's frontmatter names exactly the five fixed-group packages (`@delivery-os/core`, `adapters`, `cli`, `mcp`, `opencode`), all `minor`, and that no sixth package and no other bump type appears.
3. Assert no `package.json` version was hand-edited, the lockfile is unchanged, and no pre-existing changeset was rewritten.
4. Assert the suite is understood as a PR-time gate (the testing-strategy rule): it asserts a branch diff by design, and the permanent suite must supply the changeset rather than pin a tree invariant on its name. Record the run in the pm-notes.

**Expected Outcome**:

- The declared release invariant holds from the first gate run onward; the change is releasable as a five-package minor lockstep (RSK-12, spec §18).

## 6. Environments and Test Data

- **Environment**: local development and CI only (the strategy's hermetic tier). Runner `bun test` for `tests/**/*.test.ts`; `pnpm typecheck` for types; `pnpm check` for the aggregate gate. Gate evidence commands run with `TMPDIR=$PWD/tmp/tmpdir`, per the change's declared evidence convention. No CI topology change is introduced: every new suite runs inside the existing `bun test` discovery.
- **Offline posture**: zero live network calls, zero real remotes, zero wall-clock assertions and zero dependence on the host's git credential chain. Transports are injected everywhere: the fetch, merge, push and CI reads, and the clock, are recording doubles; the CI transport is the delivered check-run read's port behind the declared CI-only head mode (`verify gates <ref> --head <sha>`); the child runner records argv, count and order; the dispatch `delay` is the fence latch. **The post-sync gate is not a transport**: it is a lane-run act over the delivered script (TP-R7), so no gate port is injected anywhere, and `TC-SYNCTAIL-009` step 6 / `TC-SYNCTAIL-004` run the delivered script itself against temporary repositories seeded with the repository's own commitlint configuration. **Local processes appear in exactly five declared places, the same five §1.2 and §4 count**: four local-git places - the two-worktree fixtures of `TC-LANECAP-002` and `TC-LANECAP-003` (which build a temporary clone and its linked worktrees, TP-R5), `TC-SYNCTAIL-009` (the sync's real-git argv suite), and `TC-FETCH-001` (the fetch seam's own real-git suite) - plus the gate's verdict suite `TC-SYNCTAIL-004`, which runs the delivered `scripts/lint-commit-range.sh` against temporary repositories because the gate's own verdicts are its subject (TP-R17). All five use local paths - a temporary repository and a local bare repository as the only "remote" - and the delivered fixture's isolated configuration; none reaches a network.
- **Injected facts**: full-hex fixture SHAs for `baseHead`, `headBefore`, `headAfter`, the lane head and the pushed head; the lane record as the delivered `dispatch.lane` fixture shape with controllable `attemptId`, `sessionId`, `worktreePath` and `baseRef`; the sync record as the delivered builder, including the re-entry `up-to-date` record; the clock as an injected instant so every `recordedAt`, `heartbeatAgeMs` and `earliestTakeoverAt` is deterministic; the four `lane.*` configuration values as resolved facts (with `lane.ci-wait` at `1800000` in the default arms); the head SHA handed to `verify gates <ref> --head <sha>`; the member lists as `tests/fixtures/cross-repository/two-members.ts` plan fixtures.
- **Fixture locations**: extend `tests/fixtures/dispatch/` with a lane-lease record builder, a lane-sync record builder and a budget/cap facts table; add the cap-1 byte-identity fixture `tests/fixtures/dispatch/lease-conflict-cap-1.json` and the `merge.transaction-aborted` baseline (both captured at the branch point, TP-R6); add `tests/fixtures/dispatch/parity/fetch-remote.ts` (the temporary base repository, the local bare remote and the behind clone for `TC-FETCH-001` and `TC-SYNCTAIL-009`); add `tests/fixtures/lint/commitlint-repo.ts` (a temporary repository seeded with the repository's own `commitlint.config.js` and a `node_modules` link, so `PASS` and `SKIP` are honest - TP-R17); extend `tests/fixtures/dispatch/parity/` only where the parity registry needs a row (the sync tail's rows join the existing `push`-family conventions, and no new group or seam is declared by the spec beyond the sync operation); reuse `tests/fixtures/dispatch/parity/interleave.ts` for atomicity and `temp-repo.ts`'s `createGitFixture`/`isolateGitConfiguration` for the real-git arms, extending the latter with a lane branch behind a base and a conflict path; extend `tests/fixtures/config/lane.ts` with the four key values and the worktree-guard arms; extend `tests/fixtures/cross-repository/two-members.ts` usage for the multi-repository arms. Fixtures are never named `*.test.ts`.
- **Isolation**: every case uses the delivered temporary state-store root and disposes it (`scenario.dispose()`); the real-git suites dispose their repositories and their bare remotes; no case leaves records or refs in the operator's real state directory or the operator's clone; the doc and inventory guards read the working tree read-only; mock-free by preference (injected fakes only, no `mock.module`). The new suites inherit the delivered isolation checks (`tests/checks/dispatch-attempts-test-isolation.test.ts`, `dispatch-operator-test-isolation.test.ts`) and are order-independent.
- **Goldens**: the delivered `tests/golden/*` cells are the baseline. `dispatch status`, `lanes list/show` and `board` goldens must not change on the absent arms (`TC-BEHIND-002`); one additive snapshot per surface is permitted for the present arm, owned by the surface's existing golden host (`tests/golden/dispatch-status-worktree.test.ts`, `lanes-list.test.ts`, `lanes-show.test.ts`, `board-grid.test.ts`), and must be created by the explicit regeneration path, never by a blanket rewrite. `dispatch-text.test.ts` holds only `dispatch <ref>` cells and gains none of these.
- **Privacy and path hygiene**: no absolute user path, home directory or host name appears in this plan or in any new fixture; temporary roots derive from `TMPDIR=$PWD/tmp/tmpdir` or the runtime temp directory; the sync record, the `behind` fact and every refusal detail carry identifiers and full-hex SHAs only; the `tests/checks/privacy-release.test.ts` and the privacy-literal suites run inside `pnpm check` unchanged.
- **Cleanup**: no temp worktree, no linked-worktree residue, no bare-remote directory and no `tmp/` residue beyond the declared `TMPDIR` root; the static-scan planted artefacts are exercised through the check's fixture mechanism, never against the working tree.
- **No file-system search**: every fixture path this plan names is inside the checkout or this change folder, per the owner's delivery note; no case enumerates the host's file system.

## 7. Automation Plan and Implementation Mapping

| TC ID | Test file to create or update | Execution command | Mocking / injection requirements | Status |
|-------|-------------------------------|-------------------|----------------------------------|--------|
| TC-LANELEASE-001, TC-LANELEASE-002 | `tests/behaviour/queue-lane-lease.test.ts` (new); `tests/behaviour/queue-lease.test.ts` (Existing - Update: the per-lane shape beside `TC-LEASE-004`) | `bun test tests/behaviour/queue-lane-lease.test.ts tests/behaviour/queue-lease.test.ts` | Real temporary store, injected clock, delivered record builders; arms: two acquisitions, duplicate, release-A, takeover-B, pre-change store, torn record | To Implement |
| TC-LANELEASE-003 | `tests/behaviour/queue-lane-lease-read-cost.test.ts` (new) + `tests/behaviour/queue-single-flight-read-cost.test.ts` (Existing - Update) | `bun test tests/behaviour/queue-lane-lease-read-cost.test.ts tests/behaviour/queue-single-flight-read-cost.test.ts` | `countStore` from `tests/fixtures/dispatch/attempts-harness.ts`; recording store edge; two-repository snapshot fixture | To Implement |
| TC-LANECAP-001, TC-LANECAP-004, TC-LANECAP-006 | `tests/behaviour/dispatch-lane-cap.test.ts` (new) + `tests/conformance/dispatch/dispatch-parity-admission.test.ts` (Existing - Update) | `bun test tests/behaviour/dispatch-lane-cap.test.ts tests/conformance/dispatch/dispatch-parity-admission.test.ts` | Committed cap-1 byte-identity fixture; recording spawn/worktree ports; counted store; capsule-event counter; a live operator lease fixture; the capacity arms at cap 2 with two live lanes and at cap 3 as the negative control | To Implement |
| TC-LANECAP-007 | `tests/behaviour/config-lane.test.ts` (Existing - Update: `TC-ECON-071`'s invalid matrix) + `tests/structure/config-contract.test.ts` (Existing - Update) + `tests/fixtures/config/lane.ts` (Existing - Update) + the composed dispatch arm in `tests/behaviour/dispatch-lane-cap.test.ts` (new) | `bun test tests/behaviour/config-lane.test.ts tests/structure/config-contract.test.ts tests/behaviour/dispatch-lane-cap.test.ts tests/checks/config-default-positions.test.ts` | The three configuration arms (cap 2 + disabled worktrees, cap 1 + disabled, cap 2 + worktrees); recording ports proving no lane is admitted under the refused configuration; no new identity | To Implement |
| TC-LANECAP-002, TC-LANECAP-003 | `tests/behaviour/dispatch-lane-cap.test.ts` (new) + `tests/behaviour/dispatch-single-flight.test.ts` (Existing - Update: the cross-worktree cell) | `bun test tests/behaviour/dispatch-lane-cap.test.ts tests/behaviour/dispatch-single-flight.test.ts` | **Real** temporary clone and linked worktrees via the delivered `addWorktree` seam and `tests/fixtures/dispatch/parity/temp-repo.ts`; injected clock, store, spawn and harness ports | To Implement |
| TC-LANECAP-005 | `tests/behaviour/dispatch-lane-cap-atomicity.test.ts` (new) | `bun test tests/behaviour/dispatch-lane-cap-atomicity.test.ts` | The delivered fence latch `tests/fixtures/dispatch/parity/interleave.ts`; the parity harness; a store that records append order | To Implement |
| TC-LANEBUDGET-001, TC-LANEBUDGET-002, TC-LANEBUDGET-003, TC-LANEBUDGET-005 | `tests/behaviour/dispatch-lane-budget.test.ts` (new) | `bun test tests/behaviour/dispatch-lane-budget.test.ts` | Config fixtures per arm; recording spend port; the pure budget predicate exposed for the unit cell; counted store | To Implement |
| TC-LANEBUDGET-004 | `tests/behaviour/config-lane.test.ts` (Existing - Update: `TC-ECON-070/071`) + `tests/structure/config-contract.test.ts` (Existing - Update) + `tests/checks/config-default-positions.test.ts` (Existing - Update) + `tests/fixtures/config/lane.ts` (Existing - Update) | `bun test tests/behaviour/config-lane.test.ts tests/structure/config-contract.test.ts tests/checks/config-default-positions.test.ts` | The delivered invalid matrix and defaults layer; no new identity | Existing - Update |
| TC-SYNCFACT-001 | `tests/behaviour/dispatch-lane-sync-record.test.ts` (new) | `bun test tests/behaviour/dispatch-lane-sync-record.test.ts` | Real temporary store + injected clock; boundary payloads including the eight-long-path conflict (R65); the store validator's refusal arms (malformed records beside accepted ones, including the unresolved-base `failed` record with no `baseRef`/`baseHead`, the unreadable-HEAD record with `headBefore` absent, a sorted `paths` prefix record and the eight-long-path prefix record (with `pathsTotal` naming the total), the `up-to-date` append failure on the contained and merge-port paths at exit 2, and the `conflicted`/`failed` append failures that keep their outcome at `recorded: false` on exit 1 - R61, R64, R65) | To Implement |
| TC-SYNCFACT-002, TC-SYNCFACT-003 | `tests/behaviour/dispatch-lane-sync-admission.test.ts` (new) + `tests/conformance/dispatch/dispatch-parity-admission.test.ts` (Existing - Update: one row) | `bun test tests/behaviour/dispatch-lane-sync-admission.test.ts tests/conformance/dispatch/dispatch-parity-admission.test.ts` | Seeded sync families per arm, including the **mixed** family (`synced` at iteration 1, then a later `up-to-date`), the `up-to-date`-only arm, and the **unreadable/torn** family that must fail closed with a `state.*` identity; counted store (one family read); recording spawn port | To Implement |
| TC-SYNCFACT-004 | `tests/behaviour/dispatch-lane-sync-fold.test.ts` (new) + `tests/checks/dispatch-contract-invariance.test.ts` (Existing - Update) | `bun test tests/behaviour/dispatch-lane-sync-fold.test.ts tests/checks/dispatch-contract-invariance.test.ts` | Seeded records per record outcome; the evidence-slice stress technique from `dispatch-push-evidence.test.ts`; a spent lane whose branch is behind with recording fetch/merge/push transports (one fetch, **zero** merges, no record); the merge-port `up-to-date` append-failure arm (exit 2, `state.write.failed`, no `sync:up-to-date` folded from an unlanded record, R61); the `conflicted`/`failed` append-failure arms (outcome kept, `recorded: false`, exit 1, nothing folded - R64); the no-CI-member pin; the closure pins | To Implement |
| TC-SYNCTAIL-001, TC-SYNCTAIL-002, TC-SYNCTAIL-007 | `tests/behaviour/dispatch-sync-tail.test.ts` (new) | `bun test tests/behaviour/dispatch-sync-tail.test.ts` | Injected fetch/merge/push/CI transports, the recording child runner and the clock; **no gate port** (TP-R7); a readable lane record with `attemptId`/`sessionId`; the recorded base head for the `--check` arms and the no-base arm (no record at all, TP-R8); the newest-`conflicted` `--check` arm echoing its sorted `paths` prefix (cut to fit 1024 bytes, `pathsTotal` naming the total) and no `headBefore`, with the eight-long-path echo (R61, R65) | To Implement |
| TC-SYNCTAIL-003, TC-SYNCTAIL-005, TC-SYNCTAIL-006 | `tests/behaviour/dispatch-sync-tail-refusals.test.ts` (new) | `bun test tests/behaviour/dispatch-sync-tail-refusals.test.ts` | Injected conflict (with two named paths, the wide-conflict arm of more than 8 paths, and the eight-long-path arm, asserting the sorted prefix cut to fit 1024 bytes in the answer and record with `pathsTotal` naming the total - R61, R65), the unmet merge preconditions (detached/foreign HEAD, tracked or staged modification, merge or rebase in progress) **and the untracked-file arm that merges and appends its `synced` record** (R34), push refusals (two causes), CI verdicts (red, pending, unknown) read through the CI-only head mode, the `lane.ci-wait` clock with the bound-and-remedy assertions | To Implement |
| TC-SYNCTAIL-004 | `tests/behaviour/dispatch-sync-gate-verdicts.test.ts` (new) over `tests/fixtures/lint/commitlint-repo.ts` (new) and `tests/fixtures/dispatch/parity/temp-repo.ts` + the no-typed-gate pin (the dispatch-flow surface set) | `bun test tests/behaviour/dispatch-sync-gate-verdicts.test.ts tests/checks/dispatch-sync-tail-surfaces.test.ts` | Three temporary repositories from the seeded fixture: a non-conventional range (`FAIL`), an unresolvable base and a missing binary (`ERROR`), and a config-less repository (`SKIP`); the delivered script run as-is; no gate port, no injected verdict (TP-R7, TP-R17) | To Implement |
| TC-SYNCTAIL-008 | `tests/behaviour/dispatch-sync-command.test.ts` (new) + `tests/structure/dispatch-sync-answer.test.ts` (new) | `bun test tests/behaviour/dispatch-sync-command.test.ts tests/structure/dispatch-sync-answer.test.ts` | The real command path with recording reads/acts/appends (the spent-lane arm proves **one fetch, zero merges** for the answer-only refusal); the three base-resolution arms (recorded `baseRef` wins, composition fallback, unresolved `failed`/`unclassified` with one `failed` record carrying no `baseRef` and no `baseHead` and **zero** fetch/merge) over a recording base read and recording fetch/merge transports, with equal base-read counts (R30); the `consumed` arms on both forms with a counted store proving no extra family read (R38); the `headBefore` absent arm, the sorted `paths` prefix answer arm (cut to fit 1024 bytes, `pathsTotal` named) with the eight-long-path arm; the `up-to-date` append-failure arm on the contained and merge-port paths (exit 2, `state.write.failed` - R61); the `conflicted`/`failed` append-failure arms (outcome kept, `recorded: false`, exit 1 - R64); boundary fixtures; the `behind` presence arms; a planted secret-shaped environment fact | To Implement |
| TC-SYNCTAIL-012 | `tests/behaviour/dispatch-sync-reentry.test.ts` (new) | `bun test tests/behaviour/dispatch-sync-reentry.test.ts` | Six stopped arms (gate `FAIL`, gate `ERROR`, refused push, red, pending, unknown CI) each re-entered on a spent lane with the base contained, plus the behind spent-lane arm; recording fetch/merge/push/CI transports, a counted store and the injected clock; the `up-to-date` append-failure arm (exit 2, `state.write.failed`, including the merge-port path - R61); the gate as the lane-run instruction | To Implement |
| TC-SYNCTAIL-013 | `tests/behaviour/verify-gates-head-mode.test.ts` (new) + `tests/behaviour/verify-gates-ci.test.ts`, `verify-gates-surface.test.ts`, `tests/structure/verify-gates-contract.test.ts` (Existing - Update) | `bun test tests/behaviour/verify-gates-head-mode.test.ts tests/behaviour/verify-gates-ci.test.ts tests/behaviour/verify-gates-surface.test.ts tests/structure/verify-gates-contract.test.ts` | A pushed head with **no** open pull request; a recording open-PR read (must record zero) and a recording lifecycle/PR-gate evaluator (must record zero); four verdict arms; the `lane.ci-wait` clock; the wiring-point arms (a full page at `VERIFY_GATES_CI_RUN_LIMIT` answering `ci-truncated`, a 25 s pending bound recording sleeps of 10 000/10 000/5 000 ms, and the composed-production `lane.ci-wait` arm at a non-default value and `0` - R61, R63); the real `createVerifyGatesCommandRuntime` arm over a temporary checkout with an `origin` remote and an injected transport (the `/commits/<sha>/check-runs?per_page=100` URL requested, a green page answers `pass`) beside a no-resolution control that answers `verify.gates.unavailable` with zero transport calls (R62); the two refused forms `verify change`/`verify deploy` with `--head` over recording reads and appends that must record nothing (R40) | To Implement |
| TC-FETCH-001 | `tests/behaviour/git-fetch-seam.test.ts` (new: contract, guards, refusals) + `tests/behaviour/git-fetch-seam-real-git.test.ts` (new) over `tests/fixtures/dispatch/parity/fetch-remote.ts` (new) and `temp-repo.ts`'s `isolateGitConfiguration` | `bun test tests/behaviour/git-fetch-seam.test.ts tests/behaviour/git-fetch-seam-real-git.test.ts` | The seam's **default** runner and timeout against a local bare repository (a path, never a URL); a recording child runner for the contract arms; a planted credential helper and token-shaped environment variable that must never be read; the closed cause arms | To Implement |
| TC-FETCH-002 | `tests/checks/merge-branch-read-scan.test.ts` (Existing - **No Change**, run as delivered) + `scripts/checks/no-shell-dispatch.ts`, `tests/checks/no-shell-dispatch.test.ts` (Existing - Update: the surface list) | `bun test tests/checks/merge-branch-read-scan.test.ts tests/checks/no-shell-dispatch.test.ts && pnpm check:no-shell` | Tree content assertions only; a planted-surface control proving the fetch module is inside the no-shell population; zero edits to the merge scan | Existing - No Change (scan) + Existing - Update (surface list) |
| TC-SYNCTAIL-009 | `tests/behaviour/dispatch-sync-real-git.test.ts` (new) over `tests/fixtures/dispatch/parity/temp-repo.ts`, `fetch-remote.ts` and `tests/fixtures/lint/commitlint-repo.ts` + `tests/structure/merge-contract.test.ts`, `tests/checks/merge-landing-retirement.test.ts` (Existing - Update: the union's two exact pins) | `bun test tests/behaviour/dispatch-sync-real-git.test.ts tests/structure/merge-contract.test.ts tests/checks/merge-landing-retirement.test.ts` | **No injection at all** for the git arms: the seam's default runner and timeout; a temporary base repository, a local **bare** repository as the fetch remote, a temporary clone; the delivered gate script run against the seeded fixture (asserting `PASS`); a real conflict arm and the dirty-tree/detached-HEAD arms; isolated git configuration; the `MERGE_GIT_OPERATIONS` membership and no-force pattern pins | To Implement |
| TC-SYNCTAIL-010 | `tests/behaviour/dispatch-sync-bounds.test.ts` (new) | `bun test tests/behaviour/dispatch-sync-bounds.test.ts` | Recording ports for every act (no gate port, TP-R7) and the child runner's argv log; every tail arm replayed through the counters | To Implement |
| TC-SYNCTAIL-011 | `tests/checks/dispatch-sync-tail-surfaces.test.ts` (new) + `tests/checks/lane-push-surfaces.test.ts` (Existing - Update: the GH-416 evidence-push pin re-keyed, never relaxed) + `tests/fixtures/prompt-inventory/lifecycle.json` (Existing - Update: `sync` among `pm.md`'s required phrases) | `bun test tests/checks/dispatch-sync-tail-surfaces.test.ts tests/checks/lane-push-surfaces.test.ts && pnpm check:prompt` | Tree content assertions only; `dispatchLifecyclePrompt` built in-process; a scratch copy for the planted inversion; the re-keyed push-pin resolves the occurrence after the phase completion | To Implement |
| TC-BEHIND-001 | `tests/behaviour/dispatch-status-behind.test.ts` (new) + `tests/conformance/dispatch/dispatch-operator-status.test.ts` (Existing - Update) + `tests/golden/dispatch-status-worktree.test.ts`, `lanes-list.test.ts`, `lanes-show.test.ts`, `board-grid.test.ts` (Existing - Update) + `tests/behaviour/lanes.test.ts`, `board-lanes.test.ts` (Existing - Update) | `bun test tests/behaviour/dispatch-status-behind.test.ts tests/conformance/dispatch/dispatch-operator-status.test.ts tests/golden/dispatch-status-worktree.test.ts tests/golden/lanes-list.test.ts tests/golden/lanes-show.test.ts tests/golden/board-grid.test.ts tests/behaviour/lanes.test.ts tests/behaviour/board-lanes.test.ts` | Seeded lane + lane-sync families; the additive snapshot `tests/golden/status-behind.txt` created by explicit regeneration; one rule, three renderings | Existing - Update (goldens) + To Implement |
| TC-BEHIND-002 | `tests/conformance/dispatch/dispatch-operator-status.test.ts` + the four golden hosts above + `tests/behaviour/dispatch-additive-stability.test.ts` (all Existing - Update) | `bun test tests/conformance/dispatch/dispatch-operator-status.test.ts tests/golden tests/behaviour/dispatch-additive-stability.test.ts` | The four not-computable arms; the branch-point goldens; the pre-change lane record fixture | Existing - Update |
| TC-BEHIND-003 | `tests/conformance/dispatch/dispatch-operator-behind-posture.test.ts` (new) + `tests/conformance/dispatch/dispatch-operator-posture.test.ts` (Existing - Update) + `tests/behaviour/lanes.test.ts` (Existing - Update: the `TC-SCHED-012` zero-write cells) | `bun test tests/conformance/dispatch/dispatch-operator-behind-posture.test.ts tests/conformance/dispatch/dispatch-operator-posture.test.ts tests/behaviour/lanes.test.ts` | Recording local-git double counted per lane; `countStore`; recording filesystem edge; no provider transport; the two-checkout board arm (two project stores: `board --project beta` renders beta's own `behind` with one read on beta's store, `board --all` takes one family read per listed project store, never a cross-store read - R59) | To Implement |
| TC-BEHIND-004 | `tests/behaviour/dispatch-status-behind.test.ts` (new) + a unit cell for the pure comparison-base rule | `bun test tests/behaviour/dispatch-status-behind.test.ts` | The four base arms; a recording local-git double proving the fallback read happens only when needed | To Implement |
| TC-LANECLOSE-001, TC-LANECLOSE-002 | `tests/behaviour/closeout-per-lane.test.ts` (new) + `tests/behaviour/closeout-worktree-refusal.test.ts` (Existing - Update) | `bun test tests/behaviour/closeout-per-lane.test.ts tests/behaviour/closeout-worktree-refusal.test.ts` | The hermetic closeout production composition: a temporary repository, two worktrees, seeded logs, merged-head fixture; recording filesystem edge and git seam; harness fakes for tracker/PR | To Implement |
| TC-LANECLOSE-003 | `tests/checks/closeout-mutants.test.ts` (Existing - Update) + `tests/behaviour/closeout-worktree-idempotency.test.ts` (Existing - Update) | `bun test tests/checks/closeout-mutants.test.ts tests/behaviour/closeout-worktree-idempotency.test.ts` | Five per-lane mutants on a scratch copy; the deferred-deletion arms | Existing - Update |
| TC-LANECLOSE-004 | `tests/behaviour/closeout-queue-removal.test.ts` (Existing - Update; the delivered TC-QLC-020..022 suite, extended additively with the per-lane queue-removal cells) + `tests/behaviour/queue-remove-lease.test.ts` (Existing - Update: the per-lane removal-time cells) | `bun test tests/behaviour/closeout-queue-removal.test.ts tests/behaviour/queue-remove-lease.test.ts` | Two live lanes at cap 2 with a landed lane; a recording store and a capsule-event counter; the cap-1 branch-point baseline captured as a fixture (TP-R6) | Existing - Update |
| TC-MULTIREPO-001, TC-MULTIREPO-002, TC-MULTIREPO-003 | `tests/behaviour/dispatch-multi-repository.test.ts` (new) | `bun test tests/behaviour/dispatch-multi-repository.test.ts` | `tests/fixtures/cross-repository/two-members.ts` plan fixtures; a recording plan read; recording claim/spawn/resume/worktree ports; the delivered grammar fixture for the member ref | To Implement |
| TC-LOCKSTEP-001 | `tests/behaviour/queue-lease.test.ts`, `queue-lease-takeover.test.ts`, `queue-lease-renewal-narrowing.test.ts`, `queue-hold-claim.test.ts`, `queue-park.test.ts`, `queue-remove-lease.test.ts`, `queue-single-flight-purity.test.ts`, `dispatch-single-flight.test.ts`, `dispatch-harness-lease.test.ts`, `tests/conformance/dispatch/dispatch-parity-admission.test.ts` (all Existing - Update only with the declared per-lane shapes) | `bun test tests/behaviour/queue-lease.test.ts tests/behaviour/queue-lease-takeover.test.ts tests/behaviour/queue-lease-renewal-narrowing.test.ts tests/behaviour/queue-hold-claim.test.ts tests/behaviour/queue-park.test.ts tests/behaviour/queue-remove-lease.test.ts tests/behaviour/queue-single-flight-purity.test.ts tests/behaviour/dispatch-single-flight.test.ts tests/behaviour/dispatch-harness-lease.test.ts tests/conformance/dispatch/dispatch-parity-admission.test.ts` | Cap 1 throughout; the branch-point verdict-tuple baseline fixture; the delivered refusal table | Existing - Update |
| TC-LOCKSTEP-002 | `tests/behaviour/queue-readiness.test.ts`, `tests/behaviour/queue-precedence.test.ts` (Existing - Update) | `bun test tests/behaviour/queue-readiness.test.ts tests/behaviour/queue-precedence.test.ts` | The four lease fixtures; a two-repository batch; the pure conditions exposed for the unit cell | Existing - Update |
| TC-LOCKSTEP-003 | `tests/behaviour/queue-single-flight-read-cost.test.ts` (Existing - Update) + `tests/conformance/dispatch/dispatch-operator-status.test.ts`, `dispatch-operator-posture.test.ts` (Existing - Update) | `bun test tests/behaviour/queue-single-flight-read-cost.test.ts tests/conformance/dispatch/dispatch-operator-status.test.ts tests/conformance/dispatch/dispatch-operator-posture.test.ts` | `countStore`; recording filesystem edge; recording local-git double; bound-style assertions; the per-lane-sync-store read counts (`dispatch status`/`lanes` one on their own store, `board --all` one per project store - R59) | Existing - Update |
| TC-PROMPTSURF-001 | `packages/cli/src/help/prompt-required-commands.ts`, `packages/cli/src/help.ts`, `packages/cli/src/production.ts`, `tests/fixtures/help-guide/coverage.json`, `tests/fixtures/prompt-inventory/lifecycle.json`, `doc/planning/oss-tooling/milestones/m4/commands/sync.md` (new/updated) + the delivered guard suites (Existing - Update where the set grows). `packages/cli/src/entrypoint.ts` needs no edit: it mounts the declared set | `pnpm check:help && pnpm check:prompt && bun test tests/structure/dispatch-help-inventory.test.ts tests/behaviour/entrypoint-composition.test.ts tests/structure/entrypoint-bin.test.ts tests/behaviour/entrypoint-help-coverage.test.ts tests/checks/help-guide-coverage.test.ts tests/checks/reference-page-parity.test.ts tests/checks/doc-conformance.test.ts` | None beyond the tree | To Implement |
| TC-PROMPTSURF-002 | `tests/fixtures/metrics/mounting.ts`, `tests/fixtures/supervise/mounting.ts`, `tests/fixtures/entrypoint/alias-baseline.json`, `tests/checks/provider-alias-baseline.test.ts`, `tests/checks/doc-conformance.test.ts`, `tests/checks/lane-push-surfaces.test.ts` (Existing - Update: the GH-416 evidence-push re-key), `doc/planning/oss-tooling/milestones/m1/commands/provider.md`, `packages/cli/src/help.ts` (all Existing - Update) and `tests/fixtures/steer/mounting.ts` (Existing - No Change) | `bun test tests/structure/metrics-mounting.test.ts tests/structure/provider-mounting.test.ts tests/structure/supervision-mounting.test.ts tests/structure/steer-mounting.test.ts tests/checks/provider-alias-baseline.test.ts tests/checks/doc-conformance.test.ts tests/checks/lane-push-surfaces.test.ts` | The branch-point count baseline; the deliberate-regeneration clause; the evidence-push re-key asserted as a re-key, never a relaxation; the negative control on any other movement | Existing - Update |
| TC-DOCCHECK-001 | The eleven feature pages (`feature-dispatch-engine`, `scheduling-engine`, `closeout`, `quality-gates-and-pr`, `delivery-lifecycle`, `merge-verify-deploy`, `peak-pausing`, `board`, `config-layer`, `monorepo-scaffold-toolchain`, `autonomous-delivery`), the two guides, `AGENTS.md`, the five reference pages, the two test-spec coverage maps and `doc/decisions/TDR-0080-*.md` (all edited or new) | Manual review + `git diff --check` | None | Manual Only |
| TC-ERRTABLE-001 | `tests/checks/dispatch-contract-invariance.test.ts` (Existing - Update) + `tests/checks/dispatch-doc-conformance.test.ts` (Existing - Update) + a row cell over `packages/core/src/contracts/error-table.ts` | `bun test tests/checks/dispatch-contract-invariance.test.ts tests/checks/dispatch-doc-conformance.test.ts` | The branch-point `queue.lease-conflict` row fixture; the closure pins | Existing - Update |
| TC-NOSHELL-001 | `scripts/checks/no-shell-dispatch.ts` + `tests/checks/no-shell-dispatch.test.ts` (Existing - Update: the surface list) + the argv cells in `tests/behaviour/dispatch-sync-tail.test.ts` and `tests/behaviour/git-fetch-seam.test.ts` | `pnpm check:no-shell && bun test tests/checks/no-shell-dispatch.test.ts tests/behaviour/dispatch-sync-tail.test.ts tests/behaviour/git-fetch-seam.test.ts` | Planted shell references through the check's fixture mechanism, including one inside the fetch seam's surface; the by-name refusal runner | Existing - Update |
| TC-VOCAB-001 | `tests/checks/dispatch-reserved-word.test.ts` (new) | `bun test tests/checks/dispatch-reserved-word.test.ts` | The population built from the declared contract modules and surface files; planted reserved-word controls in a scratch copy; no tree edits | To Implement |
| TC-RELGATE-001 | `tests/checks/privacy-release.test.ts` (Existing - No Change) + one new `.changeset/*.md` | `bun test tests/checks/privacy-release.test.ts` | None | Existing - No Change |

Broad Existing - Update note: every delivered suite whose fixture resolves a dispatch claim gains the **mechanical** facts this change declares - a lane-sync family read that returns no record when the fixture seeds none, a `lane.*` config block with its declared defaults, and a lane record carrying `baseRef` (absent where the fixture is a pre-change record). Most suites need nothing because the delivered `readRecords` double returns what the fixture seeds. The rest of the expected diff is the mechanical re-pin of the command count and its inventories, because a thirtieth prompt-required command moves every place that states 29: the declared `PINNING_FILES` suites, the two captured family-list mounting fixtures (with `tests/fixtures/steer/mounting.ts` explicitly unchanged), the alias baseline's `help` cell, and the ordinal phrase rows naming the last family on the pages that state the count - plus **one declared re-key**, the GH-416 evidence-push pin in `tests/checks/lane-push-surfaces.test.ts` (I-3), which resolves the `push <workItemRef>` occurrence **after** the phase completion instead of the first one in the step, so its meaning ("the evidence push never precedes the phase completion") is unchanged and it is never relaxed to word presence. Those re-pins and re-keys, together with the new cases and the two new fixtures (`tests/fixtures/dispatch/parity/fetch-remote.ts`, `tests/fixtures/lint/commitlint-repo.ts`), are the expected diff; a re-pin that moves anything other than the count, the registration, the last-family entry, the alias help cell, the ordinal rows and that one evidence-push re-key is a defect in the change, not a planned update. Two further declared edits are **additive only**: the error-table pinned statements and the documented rows move in the same commit as the three rows land (R7, `TC-ERRTABLE-001` step 6), and the no-shell surface list gains the fetch seam (`TC-NOSHELL-001`, `TC-FETCH-002`). Neither may relax an assertion. Three parity rows - cap 1, cap 2 and the sync admission row - are exercised through the **production claim composition**, not the error-table projection alone, so the parity registry proves the delivered admission order (R49; `TC-LANECAP-006` step 7, `TC-LANECAP-007` step 7).

Suite placement (joining the enduring map): lease and admission cases -> `tests/behaviour/queue-lane-lease*.test.ts` and `tests/behaviour/dispatch-lane-cap*.test.ts` plus the conformance admission suite; budget cases -> `tests/behaviour/dispatch-lane-budget.test.ts` and the config suites; sync-fact cases -> `tests/behaviour/dispatch-lane-sync-*.test.ts`; sync-tail cases -> `tests/behaviour/dispatch-sync-*.test.ts`; `behind` cases -> `tests/behaviour/dispatch-status-behind.test.ts` plus the conformance operator suites and the four golden hosts; closeout cases -> `tests/behaviour/closeout-per-lane.test.ts` and `tests/behaviour/closeout-queue-removal.test.ts` plus the delivered closeout suites; multi-repository cases -> `tests/behaviour/dispatch-multi-repository.test.ts`; re-entry cases -> `tests/behaviour/dispatch-sync-reentry.test.ts`; the CI-only head mode -> `tests/behaviour/verify-gates-head-mode.test.ts` plus the delivered verify-gates suites; the fetch seam -> `tests/behaviour/git-fetch-seam.test.ts`, `tests/behaviour/git-fetch-seam-real-git.test.ts` and the delivered `tests/checks/merge-branch-read-scan.test.ts`; preserved-guarantee cases -> the delivered lease, readiness, precedence and read-cost suites; surface and docs cases -> `tests/structure/*`, `tests/checks/*` (including `tests/checks/dispatch-reserved-word.test.ts`); release invariant -> `tests/checks/privacy-release.test.ts`. `TC-DOCCHECK-001` step 9 names each of these in the test-spec coverage maps.

### 7.1 Quality gate execution

Targeted runs while working (narrow first, per the testing strategy), with gate evidence captured under `TMPDIR=$PWD/tmp/tmpdir`:

```bash
# 1. Types for the touched packages
TMPDIR=$PWD/tmp/tmpdir pnpm typecheck

# 2. The change's own new and updated suites, one command per seam
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/queue-lane-lease.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/queue-lane-lease-read-cost.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-lane-cap.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-lane-cap-atomicity.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-lane-budget.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-lane-sync-record.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-lane-sync-admission.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-lane-sync-fold.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-sync-command.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-sync-tail.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-sync-tail-refusals.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-sync-gate-verdicts.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-sync-bounds.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-sync-real-git.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-sync-reentry.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/dispatch-sync-tail-surfaces.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/verify-gates-head-mode.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/git-fetch-seam.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/git-fetch-seam-real-git.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/merge-branch-read-scan.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-status-behind.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/closeout-per-lane.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/closeout-queue-removal.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/dispatch-reserved-word.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-multi-repository.test.ts

# 3. The delivered suites this change extends or must not disturb
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/queue-lease.test.ts tests/behaviour/queue-lease-takeover.test.ts tests/behaviour/queue-lease-renewal-narrowing.test.ts tests/behaviour/queue-single-flight-purity.test.ts tests/behaviour/queue-single-flight-read-cost.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/queue-readiness.test.ts tests/behaviour/queue-precedence.test.ts tests/behaviour/queue-park.test.ts tests/behaviour/queue-hold-claim.test.ts tests/behaviour/queue-remove-lease.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-single-flight.test.ts tests/behaviour/dispatch-harness-lease.test.ts tests/behaviour/dispatch-admission-preflight.test.ts tests/behaviour/dispatch-admission-diagnostics.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/dispatch
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/config-lane.test.ts tests/behaviour/closeout-worktree.test.ts tests/behaviour/closeout-worktree-refusal.test.ts tests/behaviour/closeout-worktree-idempotency.test.ts tests/behaviour/lanes.test.ts tests/behaviour/board-lanes.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/closeout-mutants.test.ts tests/checks/dispatch-contract-invariance.test.ts tests/checks/doc-conformance.test.ts tests/checks/help-guide-coverage.test.ts tests/checks/reference-page-parity.test.ts tests/checks/provider-alias-baseline.test.ts tests/checks/lane-push-surfaces.test.ts tests/checks/no-shell-dispatch.test.ts tests/checks/config-default-positions.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/merge-contract.test.ts tests/checks/merge-landing-retirement.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/verify-gates-ci.test.ts tests/behaviour/verify-gates-surface.test.ts tests/structure/verify-gates-contract.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/golden

# 4. The repository invariant scripts the change can move
TMPDIR=$PWD/tmp/tmpdir pnpm check:help
TMPDIR=$PWD/tmp/tmpdir pnpm check:prompt
TMPDIR=$PWD/tmp/tmpdir pnpm check:no-shell

# 5. Whitespace / conflict-marker guard
git diff --check
```

The full battery, once, after the change is complete and before the phase gate is claimed:

```bash
# The changeset must exist first (the release check fails a packages change without one)
TMPDIR=$PWD/tmp/tmpdir pnpm check
# The supplementary pre-PR commit-message gate, at the PR boundary
./scripts/lint-commit-range.sh --base origin/main-tools
```

The PR-boundary gate must report `PASS` or `SKIP` and never `ERROR`; the gate fixtures that prove its four verdicts are `TC-SYNCTAIL-004`'s seeded temporary repositories (TP-R17), so the change does not rely on this repository's own configuration to exercise them.

Evidence recording: each command's exit status and a one-line summary go into the change's pm-notes `notes:` evidence (the testing-strategy rule "record evidence in change artifacts"); a command that did not run is never reported as passing, and a knowingly waived gate is recorded with its follow-up. Do not run `tsc` directly; `pnpm typecheck` is the declared entry point. The owner's delivery note governs the cadence: only the affected tests while working, the whole battery once at the gate (about 28 minutes, 97 per cent of it the test step).

### 7.2 Risk-based prioritisation

Ranked by (a) damage if wrong and (b) likelihood of a plausible-but-wrong implementation. The order is also the recommended implementation order of the test files, so the highest-risk seam is provable earliest.

| Rank | Cases | Why first |
|------|-------|-----------|
| 1 | TC-LANECAP-001, TC-LANECAP-005, TC-LANECAP-006 | Cap 1 must be today and the cap verdict must be decided inside the fence: a cap-1 byte drift breaks every existing consumer of the detail, and a pre-read verdict silently runs a repository past its cap. Both are cheap to prove and expensive to discover late. |
| 2 | TC-LANELEASE-001, TC-LANELEASE-002, TC-LANELEASE-003 | The per-lane key and fold are the change's structural premise: if the fold still groups by repository, a second lane is refused by a fold that cannot see it, and if the read gained a per-key loop, the atomicity argument is void. |
| 3 | TC-LANECAP-002, TC-LANECAP-003 | The ticket's two headline fixtures: two lanes in two worktrees, and single flight naming the holder from another worktree. They prove the capability the owner asked for and the guarantee the design must not lose. |
| 4 | TC-SYNCTAIL-002, TC-SYNCTAIL-003, TC-SYNCTAIL-004, TC-SYNCTAIL-005, TC-SYNCTAIL-006, TC-SYNCTAIL-012, TC-SYNCTAIL-013 | The sync tail is where a silent wrong answer is worst: a pull request on an unmergeable head is the defect the change exists to close; a half-applied merge, a rebase, or a CI read with no invocable surface would be undetectable downstream; and a lane that cannot re-enter after a downstream stop defeats the change outright. The six refusal arms, the re-entry arms and the CI-only head mode are the guard. |
| 5 | TC-SYNCTAIL-009, TC-SYNCTAIL-010, TC-FETCH-001, TC-FETCH-002 | Every other sync proof injects a runner; only the real-git arms prove an argv git accepts, and only the bounds case proves the tail cannot escalate or retry. The fetch is the typed stack's first remote read, so its guards (no shell, no prompt, no credential, no force) and the merge seam's unchanged no-fetch scan carry the security weight. |
| 6 | TC-SYNCFACT-001, TC-SYNCFACT-002, TC-SYNCFACT-004 | The durable fact is what admission reads and what the attempt folds: an ambiguous vocabulary (a refusal that looks like a record) would make "one iteration" unauditable. |
| 7 | TC-LANECLOSE-001, TC-LANECLOSE-003, TC-LANECLOSE-004 | Removing another lane's worktree, logs or queue entry is destructive and hard to detect after the fact; the mutant corpus is what makes the ordering load-bearing, and the per-lane removal arms are what keep a sibling's live lease from either blocking or being released. |
| 8 | TC-LANEBUDGET-001, TC-LANEBUDGET-002, TC-LANEBUDGET-005 | The budget is the money-adjacent rule: fail-open on an absent balance admits unproven funding, and a `spend`-derived verdict would be silently wrong forever. |
| 9 | TC-BEHIND-001, TC-BEHIND-002, TC-BEHIND-003 | Operator-surface regressions are cheap to introduce (an extra read, a rendered line when absent) and expensive to notice; the byte-identity and posture proofs are the guard. |
| 10 | TC-MULTIREPO-001, TC-MULTIREPO-002, TC-MULTIREPO-003 | A misfiring refusal blocks a legitimate single-repository work item, and a missing one starts an invalid lane; the four unchanged-path arms are the counterweight. |
| 11 | TC-LOCKSTEP-001, TC-LOCKSTEP-002, TC-LOCKSTEP-003 | The lockstep proof is broad rather than deep: it is the merge gate that makes every other case safe to rely on, and it is the one place where "we did not change it" is measured. |
| 12 | TC-ERRTABLE-001, TC-NOSHELL-001, TC-VOCAB-001, TC-PROMPTSURF-001, TC-PROMPTSURF-002 | Declared-growth pins: visible, gated, and easy to verify once the behaviour exists, but a drift here is a contract break for consumers, a contract break for the no-shell invariant, a vocabulary violation, or a mismatch in the help inventory. |
| 13 | TC-DOCCHECK-001, TC-RELGATE-001, TC-SYNCFACT-003, TC-BEHIND-004, TC-LANECAP-004, TC-LANECAP-007, TC-LANEBUDGET-003, TC-LANECLOSE-004 | Content, release, configuration and edge arms: important for the phase-7 and release gates, for the worktree guard and the capacity rule, for per-lane queue removal, and for the honest-zero rules, with a low risk of being silently wrong. |

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| The cap-1 byte-identity claim decays: someone "improves" the detail with capacity text at cap 1, or reorders its fields, and every parser of the delivered detail breaks silently | H | TC-LANECAP-001 compares the detail and projection against a committed branch-point fixture, not against a computed value; TC-ERRTABLE-001 pins the row byte-identically; TC-LANECAP-006 asserts the `cap:`/`live:` append happens only above cap 1. The fixture is captured **before** the change (TP-R6) and updated only deliberately. |
| The per-lane fold is implemented as a per-lane **key** with a per-repository **grouping** (or the reverse), so a second lane is either invisible to admission or silently folded away | H | TC-LANELEASE-002 asserts two active leases, one per `(repository, ref)`, and lane-scoped release/takeover; TC-LANECAP-002 asserts two leases under two keys; TC-LANECAP-001 asserts the cap-1 fold is unchanged; TC-SYNCFACT-002 asserts the live-lane count used by admission is two when two lanes exist. |
| A verdict is decided outside the fence, so two concurrent claims both pass and the cap is exceeded | H | TC-LANECAP-005 uses the delivered fence latch: the parked invocation must re-decide from the in-fence read, and a pre-read implementation cannot survive the cap-2 and budget arms. The case asserts zero double-claims, not merely a refusal. |
| The sync is implemented as `refresh`'s rebase (the seam's existing sync-shaped operation), producing a branch the non-force push cannot push | H | TC-SYNCTAIL-002 asserts the merge argv contains no `rebase`/`refresh` and that the result has two parents; TC-SYNCTAIL-009 proves it against real git and asserts by argv scan that no rebase ran; TC-NOSHELL-001 pins the operation's argument surface. |
| The pull request is created before the sync, or on a head the sync replaced, so `pr-open` again refers to an unmergeable branch | H | TC-SYNCTAIL-002 step 8 asserts the head handed to the PR step equals the pushed head; TC-SYNCTAIL-003..006 assert the PR step is never reached on a refusal; CB-1 declares the observable route for the ordering (the agent definition and the lifecycle prompt plus the act-level refusals). |
| A conflicted merge is left half-applied, so the lane's next attempt starts from a corrupt state | H | TC-SYNCTAIL-003 asserts the abort argv, an unchanged head, a clean index and no merge in progress; TC-SYNCTAIL-009 step 4 proves the same against real git. |
| A wide or long-path conflict or an unreadable HEAD makes the record unappendable (an oversized `paths` list, a `headBefore: ""`), or an append failure answers success or masks the more useful report, so the sync's durable fact silently diverges from what happened | H | TC-SYNCTAIL-003 arms F/G assert the sorted `paths` prefix cut to fit the 1024-byte record, with `pathsTotal` naming the total and no partial path; TC-SYNCFACT-001 asserts the absent-`headBefore` form, refuses unsorted/9-entry `paths` and `headBefore: ""`, and accepts the eight-long-path prefix; TC-SYNCFACT-001/004, TC-SYNCTAIL-008 and TC-SYNCTAIL-012 assert `synced` and both `up-to-date` append failures exit 2 with `state.write.failed`, while `conflicted`/`failed` keep their own outcome with `recorded: false` at exit 1 so `paths`/`cause` stay visible (R61, R64, R65). |
| Closeout removes a live sibling's worktree or sweeps its logs, which is destructive and silent | H | TC-LANECLOSE-001 asserts the sibling's worktree, branch, logs, lease and record are untouched after a full closeout; TC-LANECLOSE-002 refuses missing/foreign paths; TC-LANECLOSE-003 proves the removal-before-sweep and remove-another-worktree mutants fail by name. |
| The `behind` fact borrows a network read or an unbounded scan, or `board` joins another project's lane against the invoking repository's sync store, so a read-only operator surface becomes an I/O surface answering a wrong boolean | H | TC-BEHIND-003 asserts zero network calls, zero fences, zero appends, zero deletions, at most two local reads per lane and **one family read per lane-sync store**, with a per-lane (not per-row) count and no retry loop; its two-checkout arm asserts `board --project beta` reads beta's own store and `board --all` takes one read per project store, never a cross-store read (R59); TC-LOCKSTEP-003 asserts the delivered read counts are otherwise unchanged and uses bound-style assertions. |
| The multi-repository detection misfires on a plan read failure and refuses a legitimate single-repository work item | M | TC-MULTIREPO-002's four arms (absent, unreadable, unparseable, member-less) assert the unchanged path byte-identically and that no read failure becomes a refusal; TC-MULTIREPO-003 pins the one-member boundary. |
| A thirtieth prompt-required command is re-pinned inconsistently: one parity suite reads 30 and another 29, or an M1 snapshot page is rewritten instead of the ordinal statement moving with its row | M | TC-PROMPTSURF-002 asserts the whole pinning set reads 30, names the two captured mounting fixtures and the one `steer` base that must not move, requires the ordinal statement and its doc-conformance rows to move as one unit, and states the negative control. |
| A golden regeneration is used to "fix" the absent-arm byte identity, hiding a rendered line when the fact is absent | M | TC-BEHIND-002 forbids golden churn on the absent arms and asserts byte identity against the branch-point output; the testing strategy forbids blanket rewrites. |
| The budget derives from `spend`'s zero, so every lane is admitted and the money rule is decoration | M | TC-LANEBUDGET-005 asserts zero spend reads behaviourally and structurally, and that the verdict is insensitive to the spend figure. |
| The record/answer vocabulary collapses: `sync-budget-exhausted` becomes a recorded outcome, or a record is written for a refused second merge | M | TC-SYNCFACT-004 pins both sets and asserts the answer-only refusal appends nothing and folds nothing; TC-SYNCFACT-001's validator refuses a fifth record token; TC-SYNCFACT-003 arm C asserts the admission read sees no consumed iteration for a `conflicted` attempt. |
| The sync-iteration budget is applied to the fetch, so a lane whose tail stopped downstream can never re-enter and the tail deadlocks on a branch that already contains the base | H | TC-SYNCTAIL-012's six stopped arms each re-enter on a spent lane and must show **one fetch and zero merges** before answering `up-to-date`, then re-run the gate over the corrected range before the push, read CI and reach the pull request - the tail reads the answer's `consumed: true` (the family's fact), never the `iteration` member; TC-SYNCFACT-004 step 2 and TC-SYNCTAIL-008 step 6 re-express the answer-only refusal as post-fetch, and a pre-act implementation fails them by name. |
| A cap above 1 is configured while worktrees are disabled, so two lanes share one checkout and corrupt each other's index and refs | H | TC-LANECAP-007 asserts the fail-closed `config.value.invalid` refusal naming `lane.max-concurrent-lanes`, that no lane is admitted under that configuration, and that cap 1 with worktrees disabled is unchanged. No case asserts two lanes in one checkout, because the combination cannot be configured. |
| The fetch seam becomes an interactive or credential-reading act, or a shell, because it is the typed stack's first remote read | H | TC-FETCH-001 asserts the fixed `fetch --no-tags --refmap= <remote> <base>` argv with only `FETCH_HEAD` written, the literal non-shell child, the non-interactive spawn form (piped stdio, no inherited terminal or stdin), zero credential-helper invocations, the planted token never read, the 60 000 ms bound and the closed causes; TC-NOSHELL-001 step 1-4 puts the seam's module inside the static surface set with a planted control; TC-FETCH-002 keeps the merge seam's no-fetch scan green and unchanged. |
| The fetch is added inside the merge seam, quietly widening a contract that is scanned as network-free | H | TC-FETCH-002 runs the delivered `tests/checks/merge-branch-read-scan.test.ts` with **zero edits** and asserts a planted surface-list removal fails by name, so the fetch can only live in its sibling seam. |
| The capacity detail is asserted only on an arm where no refusal occurs (a cap that is not full), so the positive rule is never exercised | M | TC-LANECAP-006 step 4 tests a third dispatch at cap 2 with **two** live lanes (`cap:2; live:2`) and carries a cap-3 negative control where the lane is admitted; TC-LANECAP-004 asserts `live` reads the full cap under a `repo-exclusive` lease. |
| An unreadable `dispatch.lane-sync` family is treated as "no consumption", so a second lane is admitted on an unknown fact | M | TC-SYNCFACT-003 arm B asserts the fail-closed delivered `state.*` identity, that nothing is admitted, and that the refusal is not a queue refusal; a fail-open implementation fails that step by name. |
| The sync merge runs on a detached HEAD, a tracked or staged modification or an in-progress merge/rebase and leaves a half-applied state or a commit on the wrong branch - or, the reverse, refuses a clean tree merely because an untracked file exists | H | TC-SYNCTAIL-003 arms B-D assert the delivered `merge.transaction-aborted` refusal naming each unmet precondition with **zero** merge invocations and no record, and arm E asserts an untracked file does **not** refuse, with the merge and its `synced` record landing (R34); TC-SYNCTAIL-009 steps 4b/4c prove the tracked-modification and detached-HEAD arms against real git. |
| A landed lane's queue entry cannot be removed because a sibling lane's lease is live, so closeout silently stops completing | M | TC-LANECLOSE-004 asserts the entry is removed while B's lease is live, that B's lease neither blocks nor is released, and that the two removal-time checks are per lane, with cap 1 byte-identical. |
| The two-worktree fixtures make the suite slow or flaky (real git, real directories) | L | The fixtures are one clone and at most two linked worktrees, created once per suite with the delivered helper, disposed afterwards; no case asserts a duration; the acts under test stay injected so no second process is spawned. |
| The delivered suites' mechanical fixture additions are misread as behavioural updates, so a real regression is "fixed" by editing a delivered expectation | M | Every `Existing - Update` row names the delivered cell it extends, and §7's broad note states that the expected diff is the mechanical fixture facts plus the count re-pin; anything else is a defect. TC-LOCKSTEP-001 compares verdict tuples against a baseline rather than accepting a green run. |

### 8.2 Assumptions

- **The transports are injectable at the delivered seams.** The child runner for the merge and push families, the store, the clock, the dispatch `delay`, the CI check-run read and the plan reader are injection points; no new test-only configuration key is introduced. The two-worktree and real-git fixtures are the declared exceptions where git itself is the subject.
- **The lease, lane, park and lane-push record shapes are the delivered ones**, extended additively. The sync record is a new family with a builder in the same shape, so a fixture can seed it without a new identity source.
- **The state root is the clone's**, resolved over the common git directory, so a lease written from one linked worktree is visible to a dispatch started in another (the premise of TC-LANECAP-003, which asserts the equality rather than assuming it).
- **The delivered commit-range gate ignores merge subjects** under the repository's conventional configuration, so an append-only sync merge does not fail it. This is asserted against the delivered script itself - `TC-SYNCTAIL-009` step 6 for `PASS`/`SKIP`, `TC-SYNCTAIL-004` for `FAIL`/`ERROR` - and on the ordered instruction (`TC-SYNCTAIL-011`); no typed gate port exists or is asserted (TP-R7).
- **The delivered `github-check-runs` read can answer the pushed head's required checks through the declared CI-only head mode** (`verify gates <ref> --head <sha>`) within the injected bound, and a repository whose CI outruns the shipped default of `1800000` ms raises `lane.ci-wait` as configuration (RSK-6).
- **The new fetch seam is injectable and constructible with its default runner**, exactly as the push seam is: a recording child runner for the contract arms, and the default runner over a local bare repository for the real-git arms. No new test-only configuration key is introduced.
- **The gate fixtures can reach a real configuration and a real binary**: the temporary repository carries the repository's own `commitlint.config.js` and a link to the checkout's `node_modules`, all inside the checkout, so `PASS` and `SKIP` are produced by the delivered script with its own configuration rather than by a stub (TP-R17).
- **The delivered closeout production-composition pattern extends** to two live lanes (a temporary repository with a squash landing and a delivery worktree per lane), as the GH-404 suite already does for one.
- **`TDR-0080` lands inside this change** through `@decision-advisor`, so TC-DOCCHECK-001 can assert it as an artifact of the change.
- **The five fixed-group packages are the lockstep changeset set**, all minor, as the delivered release check declares.
- **`lane.disable-worktrees` above cap 1 is refused, not merely declared.** The combination is now closed by configuration validation (DEC-13, `TC-LANECAP-007`), so no case asserts two lanes in one checkout; cap 1 with worktrees disabled is asserted unchanged.
- **The bash wrappers and the engine's ensure-push are out of test scope beyond documentation**; their delivered suites stay authoritative.

### 8.3 Test-Plan Readings, Residuals, and the Accepted Coverage Boundary

**Test-plan readings** (where the spec is deliberately silent, this plan chooses and declares the choice so the delivery is not left to guess):

| # | Reading | Where the spec leaves room | What this plan asserts |
|---|---------|---------------------------|------------------------|
| TP-R1 | An invocation that **performed an act** - it fetched, or it failed to resolve a base - writes one record for its recordable outcome, including `up-to-date`, which carries no `iteration` and no `headAfter`, and including the `failed` record from an unresolvable base, which carries **no `baseRef`** (no base resolved) and **no `baseHead`** (no head fetched); a refused fetch writes its `failed` record with a `baseRef` and no `baseHead`; a spent lane that fetched and found the branch behind writes **none**; `sync --check` writes none | Spec F-4's rule is one record per default-form invocation that performed an act (fetched, or failed to resolve a base) and reached a recordable outcome, and the record set includes `up-to-date` and `failed`; the spent-lane arm's absence of a record and the no-fetch `failed` arm's presence are the interesting cases (R39) | TC-SYNCTAIL-001 asserts `recorded: true`, `iteration` absent, `headAfter` absent; TC-SYNCTAIL-012 step 3 asserts the re-entry's one `up-to-date` record with no `iteration`; TC-SYNCTAIL-007 asserts `recorded: false` for `--check`; TC-SYNCTAIL-008 step 6 asserts `recorded: false` for the answer-only refusal **after** its one fetch; TC-SYNCTAIL-008 step 10 arm C asserts the one no-fetch `failed` record with no `baseRef` and no `baseHead`; TC-SYNCFACT-001 asserts the presence rules and the validator in both directions. A delivery that writes no record for `up-to-date`, no record for the unresolvable-base `failed` outcome, or one for the answer-only refusal, fails these cases and must change the reading openly, not silently |
| TP-R2 | The human rendering of `behind`: one additive `behind=<bool>` line/cell per lane row, appended after the delivered fields; the machine key is a boolean present-or-absent, never `null` or `false`-by-default | Spec DM-7 declares the fact's typing and absence but not its textual form | TC-BEHIND-001 asserts presence and the additive position; TC-BEHIND-002 asserts the absent form is byte-identical; TC-BEHIND-003 asserts the fact carries no path or SHA |
| TP-R3 | The post-sync gate verdict and the CI **derived decision label** are **not** sync record outcomes: after a gate `FAIL`/`ERROR`, a refused push or a red/unconfirmed CI the sync record remains `outcome: synced` with `iteration: 1`, and the tail names the gate verdict, the push cause or the CI decision label in its answer and message | Spec F-5 says the gate re-runs and a failure stops the tail, DM-4's record set has no gate value, and R25 makes `green`/`red`/`pending`/`unknown` the tail's derived labels rather than contract tokens | TC-SYNCTAIL-004 asserts the record stays `synced`, that no new kind or field carries the gate verdict, and that the tail names it; TC-SYNCTAIL-006 asserts the CI decision label is named |
| TP-R4 | The multi-repository refusal's ordering against nomination, owner-hold and preflight is **not** constrained; the asserted order is (i) the one bounded plan read, (ii) then the queue-entry lookup, (iii) then "before claim, spawn, resume, worktree, record" | Spec F-8 and DM-9 name the order relative to the entry lookup and the claim/session acts, not relative to the other pre-session predicates | TC-MULTIREPO-001 asserts the named order (the plan read precedes the entry read; zero claim invocations, zero spawns/resumes/worktrees/appends); TC-MULTIREPO-002 asserts an absent or unreadable plan leaves today's `queue.entry.unobserved`; neither makes a claim about nomination, owner-hold or preflight |
| TP-R5 | The two-worktree fixtures, the sync's real-git suite and the fetch seam's real-git suite build temporary repositories and linked worktrees through the delivered `addWorktree` seam and `temp-repo.ts`'s isolated configuration, with a **local bare repository as the only remote (a path, never a URL)**; every other transport stays injected | Spec F-1/F-2 declare real worktrees per lane and DEC-12 makes the fetch a seam; the testing strategy forbids network and wall-clock dependence but not local git | TC-LANECAP-002/003 assert two real worktrees and a clean main checkout; TC-SYNCTAIL-009 and TC-FETCH-001 assert real argv and every configured remote is a local path (asserted, not assumed); every other case stays injected |
| TP-R6 | The cap-1 byte-identity baselines are committed fixtures captured from the branch point **before** the cap work starts: `tests/fixtures/dispatch/lease-conflict-cap-1.json` (the delivered detail string and `conflict` projection), the `merge.transaction-aborted` row baseline, and the single-lane queue-removal baseline for `TC-LANECLOSE-004` | Spec AC-F1-1, AC-F9-3 and NFR-1 require byte identity with today, but "today" is not a test artifact until it is captured | TC-LANECAP-001, TC-ERRTABLE-001 and TC-LANECLOSE-004 compare against the fixtures; the delivery records in its pm-notes that they predate the change, so a later "regeneration" of one is visible as a contract change rather than a fix |
| TP-R7 | The post-sync commit-range gate is a **lane-run instruction, not a typed port**: the tail's ordered instruction runs the delivered `./scripts/lint-commit-range.sh --base <base>` as a lane act over the new range, and its verdict (`PASS`/`SKIP`/`FAIL`/`ERROR`) is an **observed fact** that continues or stops the tail. The typed stack delivers no gate act: a dispatch-flow module naming a script path would break the static no-shell invariant's first rule, and a typed gate would need a spec amendment (an answer member or a new flag) | Spec F-5 and Appendix C order "the post-sync commit-range gate" in the tail and keep `sync <ref>` to fetch/test/merge/record/answer; the spec names no gate seam, and the code truth has no typed invocation of that script | TC-SYNCTAIL-002 step 5 and TC-SYNCTAIL-010 step 2 assert the ordered instruction runs the gate once over the new range **and** that the typed stack runs none (zero child invocations of the script, no script-path literal); the refusal arms (`FAIL`, unresolved `ERROR` stop with no pull request) are asserted on the instruction (`TC-SYNCTAIL-011` step 3) and the gate's own four verdict cells are proven by the delivered script (`TC-SYNCTAIL-009` step 6, `TC-SYNCTAIL-004`). A delivery that adds a gate port is declared drift: it needs that spec amendment, a no-shell ruling and this plan's update, in that order |
| TP-R8 | `sync <ref> --check` with **no recorded base head** answers `failed` with the delivered `cause: unclassified` (inside the five-value answer set, no sixth token), exit `1`, `recorded: false`, appends no record, and **guesses no base** from the checkout; a tail that itself recorded no base head skips the post-final re-check | The spec states the comparison base ("the base head the lane's last fetch recorded") but a lane that never fetched, or whose newest record is a `failed` record from base resolution (no fetch ran), has none; a spent lane always holds a `synced` record and therefore is not a no-base case - and the tail's step 7 has nothing to compare | TC-SYNCTAIL-007 arm C asserts the answer, the absent `recordedAt`, the zero appends, the absent base resolution and the arm D skip rule; TC-SYNCTAIL-008 step 3 asserts the same arm holds the machine presence rules; a sixth answer token or an inferred base is a failure of these cases |
| TP-R9 | The one-iteration budget bounds **completed merges**, not fetches or answers: a spent lane's default-form `sync <ref>` always performs the one bounded fetch and the behind test, appends one `up-to-date` record and answers `up-to-date` when its branch contains the fetched base, and answers the answer-only `sync-budget-exhausted` (no merge, no record) only when a merge would be needed - so a corrected lane re-enters after a downstream stop. The tail's evidence sequence is entered from the answer's `consumed` member (the family's consumed iteration reported on the answer), never from the `iteration` member, so every re-entry re-runs the gate over the corrected range **before** the push (R26, R38) | Spec F-4 "The budget" and F-5 "Re-entry after a downstream stop" state the rule; DEC-11 settles it after the readiness gate showed a pre-act refusal deadlocks the tail | TC-SYNCTAIL-012 asserts one fetch and **zero** merges in each of the six re-entry arms, the one `up-to-date` record, the gate re-run before the push, and the pull-request step being reached; its seventh arm asserts the behind spent lane answers `sync-budget-exhausted` with no merge and no record; TC-SYNCFACT-004 step 2 and TC-SYNCTAIL-008 step 6 assert the answer-only refusal is post-fetch; TC-SYNCTAIL-011 pins the one rule on the two surfaces. A pre-act refusal fails these cases by name |
| TP-R10 | The CI read before the pull request is the declared **CI-only head mode** of the delivered command - `verify gates <ref> --head <sha>` - which resolves no open pull request and skips the lifecycle and pull-request gates, returning the delivered `verify gates` verdict (`pass | fail | unknown`) with the delivered CI outcome and reason tokens (`ci-green`, `ci-failed`, `ci-pending`, the delivered unresolved causes), from which the tail derives exactly one of `green | red | pending | unknown`; `sync` gains no CI member | Spec F-5 names the mode and its answer, and §8.1 fixes `sync` at five values; DEC-5 and NG-13 bound it; R25 separates the delivered verdict and tokens from the tail's derived labels | TC-SYNCTAIL-013 asserts the mode's contract (zero open-PR reads, zero lifecycle/PR gate evaluations, one delivered verdict with its outcome and reason tokens, no new contract verdict, reason or failure class); TC-SYNCTAIL-002 step 7 and TC-SYNCTAIL-006 assert the tail binds to it and derives its label; TC-SYNCFACT-004 step 1 and TC-SYNCTAIL-008 step 7 assert `sync` carries no CI member. A second CI surface, or a sixth `sync` member, is declared drift |
| TP-R11 | The base fetch is a **new sibling adapter seam** (`packages/adapters/src/git/fetch.ts`) in the push seam's house style; the merge seam keeps its declared no-network contract and its delivered scan stays green **unchanged** | Spec §16, DEC-12 and NG-12 settle the home; the merge seam's scan asserts "no fetch exists on the merge path" and system truth says the merge performs none | TC-FETCH-001 proves the seam's argv, guards and closed causes against a local bare repository; TC-FETCH-002 runs `tests/checks/merge-branch-read-scan.test.ts` with zero edits and asserts the fetch module is inside the no-shell surface set; TC-SYNCTAIL-009 step 9 asserts the merge seam itself fetches nothing |
| TP-R12 | The capacity text is `cap:<n>; live:<n>` appended **after** the delivered four detail fields, only when the cap exceeds 1, and the named holder and lease are the deterministic newest other-ref live lease (latest `acquiredAt`, then `leaseId`); a live `repo-exclusive` lease reads `live` at the full cap | Spec F-2 step 2 and DM-11 declare the rule and the byte-identical cap-1 detail, but not the field order or the tie-break's observable consequence | TC-LANECAP-006 step 4 asserts the append order, the cap-2/two-live-lanes values and the determinism, with a cap-3 admitted control; TC-LANECAP-004 asserts `live` at the full cap under a `repo-exclusive` lease; TC-LANECAP-001 asserts no capacity text at cap 1 |
| TP-R13 | The worktree guard is decided at **configuration validation**, before any admission attempt, and it names `lane.max-concurrent-lanes` (not the worktree key) | Spec DM-2, DEC-13 and AC-F2-1 declare the refusal and the key it names; the point of the test is that the refusal precedes admission | TC-LANECAP-007 asserts the identity and key, zero claim invocations and zero appends under the refused configuration, and that cap 1 with worktrees disabled is unchanged; a warning-and-continue or a silent coercion to `1` fails by name |
| TP-R14 | The `sync` answer's `behind` is an additive boolean present exactly when computable, for every form; `--check` reports the newest record's outcome plus `behind` and invents none; absence never changes the outcome token | Spec DM-12 and DEC-14 declare the member and forbid a sixth token, but the absence case's exact shape is left to the tests | TC-SYNCTAIL-008 step 3 asserts `true`/`false`/absent (`behind: false` is present, absence is an absent key), and that absence leaves the outcome untouched; TC-SYNCTAIL-007 asserts `behind: true` on the behind-again arm and absence on the no-base arm |
| TP-R15 | An unreadable `dispatch.lane-sync` family **fails admission closed** with the delivered `state.*` identity and admits nothing; it is never read as "no consumption" and never surfaces as a queue refusal | Spec F-4's last sentence, DEC-4 and NFR-9 declare it; the delivered identity class is the store's own, so the plan does not coin one | TC-SYNCFACT-003 arm B asserts the refusal, the absence of a queue identity, zero appends and zero spawns; RSK-15's direction (a store fault blocking a second lane) is asserted as the intended behaviour rather than a defect |
| TP-R16 | The sync merge declares three preconditions - an **attached HEAD on the lane's change branch**, a **clean working tree**, and **no merge or rebase in progress** - and refuses each with the delivered `merge.transaction-aborted` identity naming the unmet precondition, starting no merge and appending no record. A clean tree means **no tracked or staged modification** and no merge or rebase in progress; **untracked files are permitted**, because the delivered provisioning rule may carry them, so an untracked file does not refuse the merge (R34) | Spec F-5 "The sync act", §8.1 "`sync` merge preconditions" and §14's "What one iteration bounds" reading declare the preconditions, the reused row and the clean-tree definition; the spec does not name a new identity | TC-SYNCTAIL-003 arms B-D assert the identity, the named precondition, zero merge invocations and no record; **arm E asserts an untracked file does not refuse: the merge proceeds, the answer is `synced` and one `iteration: 1` record lands, with the untracked file untouched**; TC-SYNCTAIL-009 steps 4b/4c prove the tracked-modification and detached-HEAD arms against real git; TC-ERRTABLE-001 step 3 asserts the row is byte-identical to its branch-point baseline |
| TP-R17 | The gate's `ERROR` fixture is built from an **unresolvable `--base` or a missing binary**, never from an absent commitlint configuration (which is `SKIP` at exit 0); the `PASS` fixtures seed the repository's own configuration so the merge-subject claim is not vacuous | The delivered `scripts/lint-commit-range.sh` returns `SKIP` at `:860` for a repository with no configuration, `ERROR` at `:288` for an unresolvable base and `:897` for a missing binary; the spec requires `PASS`/`SKIP` to continue and `FAIL`/`ERROR` to stop | TC-SYNCTAIL-004 builds all four cells (arm A `FAIL`, arm B `ERROR` from both causes, arm C `SKIP`) over `tests/fixtures/lint/commitlint-repo.ts`, which seeds `commitlint.config.js` and links `node_modules`; TC-SYNCTAIL-009 step 6 asserts `PASS` (not `SKIP`) on the seeded merge-commit range |


**Declared residuals** (spec-declared, not coverage gaps):

| # | Residual | Where declared | How the plan handles it |
|---|----------|----------------|-------------------------|
| R-1 | The `behind` indicator under-reports while the local base is stale, because it compares against the lane's last fetched head; it is an advisory fact, never a merge authority | Spec F-6, DEC-6, RSK-7 | TC-BEHIND-004 arm C asserts the under-report **as declared** (the recorded head is used, not a newer local head), and TC-SYNCTAIL-002/007 assert that the tail fetches at the moment mergeability matters and that `merge.sync-required` remains the backstop |
| R-2 | (closed, not a residual) With `lane.disable-worktrees`, a cap above 1 is refused at configuration validation, so the "two lanes in one checkout" hazard no longer exists; cap 1 with worktrees disabled keeps today's behaviour | Spec RSK-1's mitigation, DM-2, DEC-13 | TC-LANECAP-007 asserts the refusal, the named key, no admission under it, and the unchanged cap-1 path; no case asserts two lanes in one checkout, because the combination cannot be configured (§1.2) |
| R-3 | The owner's numeric expectations (up to 5-10 % added spend; two to three times faster delivery) are observations measured on a real pair after landing, recorded in the pm-notes, not gates | Spec §4.1, §10, §18; the ticket's "Owner-stated numbers, to be measured" | No case asserts a duration or a cost. TC-DOCCHECK-001 does not require them; the delivery records them as observations |
| R-4 | Every re-entry costs one bounded fetch (60 000 ms, one attempt, no retry) even on a lane whose merge budget is spent, so a repeatedly failing tail costs repeated network reads; the record family grows by one `up-to-date` record per corrected attempt | Spec RSK-13, F-4 "The budget" | TC-SYNCTAIL-012 step 7 asserts exactly one bounded fetch and one record per corrected attempt, no re-fetch within one invocation, and no merge once the budget is spent; the cost is declared here rather than hidden, and the tail reports the stop cause so an operator corrects the work instead of re-running blindly |

**Accepted coverage boundary** (one, and not a spec defect):

| # | Boundary | Why it stands | How this plan covers what is coverable |
|---|----------|---------------|----------------------------------------|
| CB-1 | "The pull request is created only on a head that passed" cannot be observed as a seam: the create/update act belongs to `@pr-manager` (a prompt-instructed agent step), and no delivered seam exposes a session's final message or its PR call as a value | Spec F-5 places the contract on the `pr_creation` tail and on the agent definitions; asserting a session's obedience would invent a capability the system does not have (and GH-416's plan declared the same boundary for the final message) | Three complementary assertions: (i) the **act-level** refusals - every refusal arm asserts the sync/push/gate/CI act exits with a named refusal and that no further act of the tail ran (TC-SYNCTAIL-001..007, TC-SYNCTAIL-010, TC-SYNCTAIL-012's stop arms); (ii) the **ordered instruction** on the agent definition and the lifecycle prompt, pinned by position with a planted inversion that must fail the pin and with the one rule, the DM-10 report rule and the re-entry rule stated in the same step (TC-SYNCTAIL-011), plus the prompt-conformance rule set (TC-PROMPTSURF-001 step 6) and the surfaces review (TC-DOCCHECK-001 step 4); (iii) the **head identity** - the head the PR step is given equals the pushed head, the CI decision label for that head comes from the declared head mode (TC-SYNCTAIL-013), and on every refusal there is no such head (TC-SYNCTAIL-002 step 8, TC-SYNCTAIL-003..006) |

No open question remains. Every reading is declared above, the one boundary (CB-1, the unobservable session final message) is stated with its covering route, and the residuals are spec-declared rather than accepted gaps: R-1 (the stale-local-base under-report), R-3 (the owner's post-landing numbers) and R-4 (the residual fetch cost of re-entry). R-2 is recorded as closed by the worktree guard rather than carried as a residual. Nothing here blocks the Definition of Ready.

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-11-27 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Initial test plan from the completed GH-412 specification (§17 AC-F1-1..AC-F9-2): 48 cases across 14 families - TC-LANELEASE-001..003 (the lane lease, the per-lane fold, the claim's read posture), TC-LANECAP-001..006 (the cap-1 byte pin, the cap-2 two-worktree fixture, cross-worktree single flight, the `repo-exclusive` full-slot rule, the atomic interleaving, the pre-session refusal shape), TC-LANEBUDGET-001..005 (the fail-closed absent balance, the exact arithmetic, the zero floor, the four keys' validation and defaults, the no-`spend` prohibition), TC-SYNCFACT-001..004 (the record, the consumed-iteration refusal, the three no-consumption arms, the two vocabularies and the fold), TC-SYNCTAIL-001..011 (the up-to-date arm, the behind fixture, the four refusal arms plus the CI arms, the `--check`, the command contract, the real-git argv, the bounds, the ordered tail), TC-BEHIND-001..004 (presence, absence, posture, comparison base), TC-LANECLOSE-001..003 (the per-lane fixture, the refusals, the ordering mutants), TC-MULTIREPO-001..003 (the refusal, the unchanged path, the member-ref boundary), TC-LOCKSTEP-001..003 (the delivered lease outcomes, the slot arithmetic, the read counts), TC-PROMPTSURF-001/002 (the thirtieth command, the pinned counts and tails), TC-DOCCHECK-001 (the pages and TDR-0080), TC-ERRTABLE-001 (three rows, one untouched row, the closure pins), TC-NOSHELL-001 (the sync acts under the no-shell regime) and TC-RELGATE-001 (the lockstep changeset). Every AC is covered by at least one case; the ticket's six criteria and the amendment are mapped in §3.1; six test-plan readings (TP-R1..TP-R6 as first drafted; TP-R7 and TP-R8 added at 1.1), three declared residuals (R-1..R-3) and one accepted coverage boundary (CB-1) are stated in §8.3. |
| 1.1 | 2026-11-27 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | PM rulings on the implementation plan's cross-artifact findings, with no AC or family added or removed: **R1/I-11** the post-sync gate is a lane-run instruction over the delivered `scripts/lint-commit-range.sh`, not a typed port - the gate-port seam is removed from `TC-SYNCTAIL-002` step 5, `TC-SYNCTAIL-004` and `TC-SYNCTAIL-010` step 2 (and from the 001/003/005/006 preconditions), the tail now asserts the ordered act plus the verdict as an observed fact, the typed stack is asserted to run no gate, the `FAIL`/unresolved-`ERROR` refusal arms are kept, and TP-R7 declares the reading; **R2/I-13** consumption is any record in the lane's family - `TC-SYNCFACT-002` gains the decisive `synced`-then-`up-to-date` arm, `TC-SYNCFACT-003` arm D is narrowed to an `up-to-date`-only family, and the AC-F4-1 cell and NFR-5 row follow; **R3/I-15** the budget refusal is pre-act - `TC-SYNCFACT-004` step 2 and `TC-SYNCTAIL-008` step 6 assert `sync-budget-exhausted` with **zero** fetch/merge/push calls (a recording transport), no record, and `--check` still available; **R8/I-3, I-10, I-14** the GH-416 evidence-push pin re-key in `tests/checks/lane-push-surfaces.test.ts` is named in `TC-SYNCTAIL-011` step 7 and `TC-PROMPTSURF-002`, the non-existent `tests/structure/entrypoint-composition.test.ts` is replaced everywhere by `tests/behaviour/entrypoint-composition.test.ts` and `tests/structure/entrypoint-bin.test.ts`, and `TC-SYNCTAIL-003` step 6 follows TP-R1 (a second fetching conflict appends a second `conflicted` record; only the answer-only refusal appends nothing); **R4/I-4** `TC-SYNCTAIL-009` step 8 asserts the sync operation is a declared member of `MERGE_GIT_OPERATIONS` with its two exact pins moved by one and the no-force-capable pattern pin still green; **R9/I-12** `TC-SYNCTAIL-007` arms C/D and `TC-SYNCTAIL-008` step 3 add `sync <ref> --check` with no recorded base answering `failed`/`unclassified`, appending nothing, guessing no base and skipping the tail's re-check, declared as TP-R8. §8.3 now carries TP-R1..TP-R8; the scenario set is unchanged (48 cases), as is every AC mapping. |
| 1.2 | 2026-11-27 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Definition of Ready iteration 1 remediation for the findings routed to `test_planning` (readiness-iter-1.md findings 4, 5, 6, 8, 9, 12, 16, 18, 21, 22; PM rulings R11-R22). No delivered assertion was weakened: seven cases were added (48 -> 55) and the affected cases were re-expressed or corrected, with the coverage tables, automation map, risks and readings following. **Added (7)**: `TC-LANECAP-007` (AC-F2-1, the worktree guard: cap > 1 with `lane.disable-worktrees: true` refused at configuration validation naming `lane.max-concurrent-lanes`, no lane admitted, cap 1 unchanged - R18/finding 10); `TC-SYNCTAIL-012` (AC-F5-4, re-entry after each of the six downstream stops: one fetch, zero merges, one `up-to-date` record, `up-to-date`, the pull-request step reached; the behind spent lane answers `sync-budget-exhausted` with no merge and no record - R11/finding 1); `TC-SYNCTAIL-013` (AC-F5-5, the CI-only head mode `verify gates <ref> --head <sha>`: no pull-request resolution, lifecycle and PR gates skipped, exactly one delivered verdict, `sync` still five values with no CI member - R12/finding 2); `TC-FETCH-001` (the fetch seam's house style - fixed argv, non-shell, non-interactive, no credential read, bounded, closed causes - proven against a local bare repository as a path - R13/finding 3); `TC-FETCH-002` (the merge seam's `tests/checks/merge-branch-read-scan.test.ts` green **unchanged**, and the no-shell surface set covering the new seam - R13/finding 3); `TC-LANECLOSE-004` (AC-F9-3, per-lane queue removal at cap 2 with the sibling's lease live: removed neither blocked nor released, cap 1 byte-identical - R16/finding 8); `TC-VOCAB-001` (the reserved-word scan over every identifier the change coins, population enumerated - R22/finding 22); and the two new fixtures both named in the automation map (`tests/fixtures/dispatch/parity/fetch-remote.ts`, `tests/fixtures/lint/commitlint-repo.ts`). **Corrected / re-expressed**: `TC-LANECAP-003` step 4 now states the in-fence truth - the claim is invoked exactly once and no lease, lane, attempt or event is appended (R14/finding 4); `TC-LANECAP-004` step 1 and `TC-LANECAP-006` step 4 now read `cap:2; live:2` for a third dispatch at cap 2 with two live lanes, `live` at the full cap under a `repo-exclusive` lease, no capacity text at cap 1, and a cap-3 admitted control (R20/finding 12); `TC-LOCKSTEP-003` step 2 and `TC-BEHIND-003` step 5 state the widened posture - the three delivered reads plus exactly one bounded lane-sync family read when a comparison base is needed and at most two local reads per lane (R15/finding 5); `TC-SYNCTAIL-007` step 4 asserts `behind: true` on the answer object with the newest record's unchanged outcome, and `TC-SYNCTAIL-008` step 3 adds the member's presence rule (`true`/`false` present, absent when not computable, never a sixth token) (R17/finding 9); `TC-SYNCFACT-003` arm B flips to fail-closed with the delivered `state.*` identity, admitting nothing and never surfacing as a queue refusal (R21/finding 16); `TC-SYNCTAIL-003` gains the three merge-precondition arms (attached HEAD, clean tree, no merge in progress) with the delivered `merge.transaction-aborted` refusal and no merge started (R21/finding 18); `TC-SYNCTAIL-004` rebuilds the gate fixtures from an unresolvable `--base` and a missing binary for `ERROR`, seeds the repository's own commitlint configuration for `PASS`, keeps a config-less `SKIP` control, and drops the "`lane.ci-wait: 0` is the only zero" clause in `TC-LANEBUDGET-004` step 3 with the `1800000` default (R22/findings 6 and 21, R19/finding 11); `TC-MULTIREPO-001` and `TC-MULTIREPO-002` bind to the plan read preceding the entry lookup and to the absent/unreadable plan keeping today's `queue.entry.unobserved` (R21/finding 19). **Follow-through**: the merge-bounded budget supersedes the pre-act reading, so `TC-SYNCFACT-004` step 2, `TC-SYNCTAIL-008` step 6 and `TC-SYNCTAIL-003` step 8 now assert post-fetch / pre-merge behaviour (one fetch, zero merges, no record); §3.1 covers all nineteen ACs (AC-F1-1..3, AC-F2-1, AC-F2-2, AC-F3-1, AC-F4-1, AC-F5-1..6, AC-F6-1, AC-F7-1, AC-F8-1, AC-F9-1..3) plus the ticket's six criteria and the amendment; §3.2 gains DM-12 and API-4 and re-states DM-2/DM-7/DM-10/DM-11; §3.3 re-states NFR-1, NFR-4, NFR-5, NFR-6, NFR-9, NFR-10 and NFR-11; §8.1 gains eight risk rows (re-entry deadlock, the worktree hazard, the fetch seam's guards, a fetch inside the merge seam, a vacuous capacity arm, a fail-open family, a dirty/detached sync merge, a blocked per-lane queue removal); §8.2 closes the worktrees-disabled assumption; §8.3 adds readings TP-R9..TP-R17 (re-entry, the CI-only head mode, the fetch seam, the capacity rule, the worktree guard, the `behind` member, the fail-closed family, the merge preconditions, the gate fixtures) and re-states TP-R1, TP-R4, TP-R5 and TP-R6 while keeping TP-R7 and TP-R8 exactly as delivered, records R-2 as closed by the worktree guard and adds R-4 (the residual fetch cost of re-entry); CB-1 stays the one accepted boundary, restated with the head mode as route (iii). Phase ownership is not declared here; `chg-GH-412-plan.yaml` re-declares it in its own revision. |
| 1.3 | 2026-11-28 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | PM ruling **R25** applied (plan v1.1 cross-artifact verification) plus one delivered-suite label correction; no case added or removed (55 cases), no AC or family mapped differently, no delivered assertion weakened. **The derived CI labels (R25)**: the CI-only head mode returns the delivered `verify gates` verdict (`pass | fail | unknown`) together with the delivered CI outcome and reason tokens (`ci-green`, `ci-failed`, `ci-pending` and the delivered unresolved causes), and `green`, `red`, `pending` and `unknown` are the tail's four derived decision labels, not delivered contract tokens - so the plan no longer presents them as delivered verdicts or as "the delivered vocabulary", and no new contract verdict, reason or failure class is added. Restated at §1.3 item 6, the §3.1 AC-F5-5 criterion cell (TC column unchanged), the §3.2 API-4 row (TC column unchanged), the §5.1 row for `TC-SYNCTAIL-013`, `TC-SYNCTAIL-002` step 7, the `TC-SYNCTAIL-013` title, precondition arms, step 3 and Expected Outcome, and the TP-R10 reading; the four behavioural arms stay in `TC-SYNCTAIL-013`'s preconditions as the labels the tail derives. `TC-SYNCTAIL-007` states no verdict vocabulary and is unchanged. **The closeout label**: `tests/behaviour/closeout-queue-removal.test.ts` is a delivered suite (`TC-QLC-020..022`, GH-292) extended additively, not a new file - relabelled "Existing - Update; the delivered TC-QLC-020..022 suite" on `TC-LANECLOSE-004`'s Target Layer line and in the §7 automation map, whose status cell moves from "To Implement" to "Existing - Update". The change-spec references move to revision 1.4. |
| 1.4 | 2026-11-28 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Definition of Ready iteration 2 remediation for the findings routed to `test_planning` (readiness-review/readiness-iter-2.md findings 1, 2, 3, 4, 6, 7, 8 and 12; PM rulings R26-R37). No case added or removed (55 cases), no AC mapping weakened, no family renumbered. **R26/finding 1 - one tail rule**: the evidence sequence (post-sync gate -> synced-head push -> CI-only head read -> pull request) is stated once and runs whenever the lane's `dispatch.lane-sync` family records a consumed iteration and no pull request exists yet, with that family record - never the current answer - as the observable; it runs after a merge and on every re-entry, and a never-synced up-to-date lane keeps today's tail. Applied in §1, §1.1, §1.3 items 5 and 10, §2, the §3.1 AC-F5-3 and AC-F5-4 cells, §3.3 NFR-4, `TC-SYNCTAIL-001` (its precondition, steps 3-4 and outcome now name the family with no consumed iteration), `TC-SYNCTAIL-002` steps 5 and 7, `TC-SYNCTAIL-003` step 6, `TC-SYNCTAIL-007`, `TC-SYNCTAIL-010` steps 1, 2 and 4 (bounds per invocation: one fetch, at most one merge, at most one gate, one synced-head push, one CI window; a re-entry merges nothing), `TC-SYNCTAIL-011` steps 1-3 (the rule and its observable pinned on the agent definition and the lifecycle prompt), `TC-SYNCTAIL-012` step 5 (all six arms re-run the gate over the corrected range before the push, then push, read CI and reach the PR; "runs no new gate act" removed), the §8.1 re-entry risk, TP-R9 and CB-1. **R27/finding 2**: `TC-NOSHELL-001` now says the fetch seam's entry is added while the merge seam stays **off** the static surface and is proven by its own scans (the no-fetch scan, the no-force pattern pin, the landing-retirement check); the NFR-10 row follows. **R28/finding 3**: the fetch argv is `fetch --no-tags --refmap= <remote> <base>` in `TC-FETCH-001` steps 1-2, `TC-SYNCTAIL-002` step 2, `TC-SYNCTAIL-009` step 1 and `TC-NOSHELL-001` step 3, with the one-sentence shared-ref reason; `TC-FETCH-001` step 8 now asserts `refs/remotes/**` unchanged and `FETCH_HEAD` written via `git for-each-ref` before/after in a temporary clone. **R29/finding 4**: `TC-BEHIND-003` step 5 and `TC-LOCKSTEP-003` steps 2-3 and 5 condition the family read on at least one listed lane having a worktree path (at most one per answer when any has one, zero when none), keep at most two local git invocations per lane, and state a pre-change store costs the delivered three reads plus at most one; the AC-F6-1, DM-7, NFR-6 and §1.1 F-6 rows follow. **R31/finding 6**: the former two-surface wording is replaced everywhere by "the agent definition and the lifecycle prompt" (§1.2, the AC-F5-2 cell, `TC-SYNCTAIL-011`, the §8.1 risk and CB-1), and `TC-SYNCTAIL-011` step 1 names `pr_creation` as the step whose id is `10` using the gate instruction the quality-gates step (id `8`) already uses. **R32/finding 7**: `TC-DOCCHECK-001` step 4 asserts the PR workflow's own pre-PR push is unchanged and **follows** the synced-head push when a sync ran, never "first". **R33/finding 8**: `TC-LANECAP-007` step 1 drops the "bounded detail naming both values" clause and asserts the delivered `config.value.invalid` identity at the `lane.max-concurrent-lanes` location in the `ConfigFailure` shape (location + `kind` + `code`, no detail member). **R37/finding 12**: (a) `TC-SYNCTAIL-011` step 3 pins the DM-10 report rule (the bound and the operator remedy) on the agent definition and the lifecycle prompt, and the DM-10 row names it; (b) every invocation is written `verify gates <ref> --head <sha>`; (c) `TC-SYNCTAIL-006` steps 1-3 and TP-R3 use the derived-label wording instead of "the verdict"; (d) §1.3's items are numbered 1-10, its AC-F5-2 mapping includes `TC-SYNCTAIL-012`, and the process counts agree at five places in §1.2, §4 and §6 (four local-git places plus the gate's verdict suite); (e) the R3-era "whose only invocations were spent-lane refusals" construction is removed from `TC-SYNCTAIL-007` arm C, `TC-SYNCFACT-003` arm C and TP-R8 (a spent lane always holds a `synced` record; a `conflicted`-only family is the reachable zero), with the AC-F4-1 and risk cells following; (f) §2 cites the binding rulings as R11-R37 and the change specification as revision 1.5. **Coverage additions at the same revision**: **R30** - `TC-SYNCTAIL-008` step 10 pins `sync`'s base-resolution order (the newest active lane record's `baseRef`; else the composition's resolved base with the delivered integration-base fallback; else `failed`/`unclassified` with exactly one `failed` record and no fetch and no merge), exercised over a recording base read plus recording fetch and merge transports and bounded to one lane-record read, the one lane-sync family read and the composition fact in hand (no extra read, no network); **R34** - `TC-SYNCTAIL-003` arm E pins the clean-tree definition (an untracked file does not refuse the merge: the merge proceeds, the answer is `synced` and one `iteration: 1` record lands, with the file untouched, while a tracked or staged modification and an in-progress merge or rebase refuse with the delivered `merge.transaction-aborted`), with TP-R16 and the §8.1 dirty/detached risk row carrying the definition and the automation-map rows for both cases updated. The case count is unchanged (55) and no AC mapping moved. The front matter moves to version 1.4 with `last_updated` 2026-11-28. |
| 1.5 | 2026-11-28 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Definition of Ready iteration 3 remediation for the findings routed to `test_planning` (readiness-review/readiness-iter-3.md findings 1, 2 and 3; PM rulings R38-R40). No case added or removed (55 cases in 16 families), no AC mapping weakened, no family or TC id renumbered. **R38/finding 1 - the lane gets a readable fact**: `sync`'s answer carries one additive boolean `consumed` on the `laneSync` object, on every form, `true` exactly when any record in the lane's `dispatch.lane-sync` family carries `iteration`, computed from the one bounded family read the invocation already performs (no new read), and the tail keys the evidence sequence on it. Applied in the front-matter summary, §1 (the one rule now read off the answer), §1.1 F-5, §1.3 item 5, §2 (rulings R11-R40), the §3.1 AC-F5-3 (`consumed: false`) and AC-F5-4 (`consumed: true`) cells, the §3.2 DM-12 and API-1 rows, §3.3 NFR-7, the §5.1 rows for `TC-SYNCTAIL-001`, `-008`, `-011` and `-012`, `TC-SYNCTAIL-001` steps 1 and 3 (`consumed: false` plus no gate/push/CI), `TC-SYNCTAIL-002` steps 1, 5 and 7, `TC-SYNCTAIL-007` steps 3 and 5 (both values on `--check`), `TC-SYNCTAIL-008` preconditions and step 3 (presence rule, both values, both forms, no extra read), `TC-SYNCTAIL-011` steps 1, 2 and 4 (the instruction names `consumed` and is keyed on it, with a second planted inversion that rewrites the condition to the `iteration` member and must fail), `TC-SYNCTAIL-012` steps 4, 5 and 6 (the up-to-date re-entry answer carries `consumed: true` and the tail keys the gate/push/CI sequence on it), the §8.1 re-entry risk row, TP-R9, `TC-VOCAB-001`'s enumerated population and Expected Outcome (which now name the newly coined `consumed` answer member), and the §7 row for `TC-SYNCTAIL-008`; the former clause that set the whole answer aside as an observable is replaced everywhere by "never the `iteration` member". The five-value answer set is unchanged and no sixth token is introduced. **R39/finding 2 - the `failed` record's presence rule**: `baseRef` is present exactly when a base resolved (absent on the unresolvable-base arm) and `baseHead` is absent on every `failed` record. Applied in `TC-SYNCFACT-001` preconditions, step 1 (the member set per arm and the `failed` presence rule), step 6 (a validator refusal for a `failed` record carrying `baseHead`, beside the accepted no-`baseHead`/no-`baseRef` record, so the `recorded: true` arm is reachable) and Expected Outcome, `TC-SYNCTAIL-008` step 10 arm C and Expected Outcome, TP-R1 (reworded to "one record per invocation that performed an act (fetched, or failed to resolve a base)" with the `failed` member rule), and the §7 row for `TC-SYNCFACT-001`. **R40/finding 3 - the flag's scope**: `--head` is accepted with `verify gates` only; `verify change <ref> --head <sha>` and `verify deploy <ref> --head <sha>` are refused by the delivered unknown-flag/input rejection before any read. Applied in `TC-SYNCTAIL-013` preconditions, a new step 9 (zero reads, zero appends, no verification record, no artifact composing the refused forms), its Target Layer line and Expected Outcome, the §3.2 API-4 row, the §5.1 row and the §7 row. §2 moves to change-specification revision 1.6 and rulings R11-R40. The case count is unchanged (55) and no AC mapping moved. The front matter moves to version 1.5 with `last_updated` 2026-11-28. |
| 1.6 | 2026-11-28 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Review iteration 1 remediation for the coverage findings routed to `test_planning` (PM rulings R42-R50). No case added or removed (55 cases in 16 families), no AC mapping weakened, no family or TC id renumbered. **B1/B2 - parser-level arms**: `TC-SYNCTAIL-013` gains a parser-level step (real `runCli` for `verify gates <ref> --head <sha>`, the equals form `--head=<sha>` and a bare `--head`, asserting the delivered verdict or the delivered refusal, never a direct handler call) and `TC-SYNCTAIL-008` gains the same for `sync <ref> --check`, with `TC-SYNCTAIL-007` and the DM-12 row recording that `--check` echoes no `iteration`. **B3 - the bound and the named failure**: `TC-SYNCFACT-001` and `TC-SYNCTAIL-008` use production-length identifiers, assert the **1024**-byte payload bound (all former 512 references moved), and assert a `synced` record whose append fails exits **2** with the delivered `state.write.failed` identity (state-failure exit), never exit `1` and never a successful `recorded: false` answer (corrected by R52). **B4 - the CI window**: `TC-SYNCTAIL-013` and `TC-SYNCTAIL-006` cover the `lane.ci-wait` window on the injected clock with green, red, pending-at-the-bound, unknown-at-the-bound and the `0` arm; `TC-SYNCTAIL-006` gains the in-case green control. **B5 - the count pins**: a note in `TC-PROMPTSURF-002` records that the 29 -> 30 movement is covered by the existing prompt-set cases and adds no case. **B6 - the operator claim**: `TC-LOCKSTEP-001` pins the operator `queue claim` refusing on any live lane lease first, then the stale takeover, in both ref orders. **B7 - the production closures**: `TC-BEHIND-003` and `TC-LOCKSTEP-003` take their counts through the production closures, assert three delivered reads plus at most one family read, zero family reads without a worktree path, and the newest-per-lane dedupe (three records cost two git invocations). **M1 - the edge readings**: `TC-SYNCFACT-004` and `TC-SYNCTAIL-008` add the ancestry-failure, merge-up-to-date and record-not-landed arms. **M2-M4 - the wired fixtures and composed arms**: `TC-LOCKSTEP-001` uses `tests/fixtures/dispatch/lockstep-baseline.ts`, `TC-BEHIND-002`/`-004` use `tests/fixtures/dispatch/lane-record-branch-point.ts`, the three parity rows (cap 1, cap 2, sync admission) are stated as production-claim rows, and `TC-LANECAP-006`/`-007` add the composed production arms for cap/budget/sync admission and the worktree guard. **R50 - the minors**: every 512-byte reference moves to 1024 and `--check` is recorded as echoing no `iteration`. §2 moves to change-specification revision 1.7 and rulings R11-R50. The front matter moves to version 1.6 with `last_updated` 2026-11-28. **Correction (R51, R52)**: the shared parser is not widened - `verify gates <ref> --head=<sha>` is refused by the delivered unknown-flag/invocation identity and only `--head <sha>` is accepted (R51); a bare `--head` is refused with the delivered `fallback.invocation` identity (no new identity); a `synced` record whose append fails exits **2** with the delivered `state.write.failed` identity (state-failure exit), never exit `1` and never a successful answer (R52). Applied in `TC-SYNCTAIL-013` preconditions and step 10, `TC-SYNCFACT-001` step 6(h) and outcome, and, for consistency, `TC-SYNCTAIL-008` step 12 and `TC-SYNCFACT-004` step 7. Counts unchanged (55 cases, 19 ACs). |
| 1.7 | 2026-11-29 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Review iteration 3 remediation for the findings routed to `test_planning` (`code-review/review-iter-3.yaml` findings F-1, F-3, F-5, F-8, F-9, F-12; PM rulings R59-R61), re-derived from spec v1.8. No case added or removed (55 cases in 16 families), no AC mapping weakened, no family or TC id renumbered. **R59/F-1 - the per-store `behind` read**: the posture is restated as one bounded lane-sync family read **per lane-sync store** - exactly one on the repository's own store for `dispatch status` and `lanes`, and one per project store `board` lists (`board --all` may take one per project store), never a cross-store read on the invoking store for another project's lane - conditioned on a listed lane **of that store** having a worktree path. Applied in §1.1 F-6, the §3.1 AC-F6-1 cell, the §3.2 DM-7 row, the §3.3 NFR-6 row, `TC-BEHIND-003` steps 5 and 7 plus a new step 8 (the two-checkout board arm: `board --project beta` renders beta's own `behind` with one read on beta's store, `board --all` takes one family read per listed project store), `TC-LOCKSTEP-003` steps 2, 3, 5 and 7 and its outcome, `TC-DOCCHECK-001` step 1, and the §7 rows for both cases. **R61/F-3, F-5, F-8, F-9, F-12 - the record rules**: an unreadable HEAD yields an **absent** `headBefore` (a valid record, never `""` and never a fabricated SHA), conflicted `paths` are **sorted and bounded to at most 8 entries** (the delivered `MERGE_MAX_CONFLICT_PATHS` bound) in the record and the answer, and a record-append failure fails closed for **every** record outcome - the merge-port `up-to-date` exactly as `synced` - with the delivered `state.write.failed` identity at exit `2` and no successful answer. Applied in `TC-SYNCFACT-001` (preconditions; step 1's `headBefore` presence rule; step 3's 8-entry bound; step 6's new refusals (i) unsorted `paths`, (j) 9 `paths`, (k) `headBefore: ""`, (l) the `up-to-date` append failure on both paths, with four accepted records), `TC-SYNCFACT-004` step 7 (the merge-port `up-to-date` failure folds no `sync:up-to-date`), `TC-SYNCTAIL-003` (arm F and a new step 10 for the wide-conflict sorted 8-entry bound), `TC-SYNCTAIL-007` (step 1's no-`headBefore` echo and a new step 8 for the echoed `conflicted` `paths` bound), `TC-SYNCTAIL-008` (step 3's `headBefore` and `paths` rules, step 5's exit-2 rule for every record outcome, step 12's `up-to-date` and unreadable-HEAD arms), and `TC-SYNCTAIL-012` step 3 (the re-entry `up-to-date` append failure). **F-3/F-9 - the wiring-point arms**: `TC-SYNCTAIL-013` gains preconditions and steps 12-14 - a full page at `VERIFY_GATES_CI_RUN_LIMIT` answering the delivered `unknown`/`ci-truncated` (with the 99-item `pass` control and the expected-job set), a 25 s pending bound recording exactly `10 000`, `10 000` and `5 000` ms of sleep, and a non-default `lane.ci-wait` threaded from the single `LANE_DEFAULTS.ciWaitMs` declaration through the composed runtime in place of the source-text pin. **Follow-through**: the §7 automation map names the new arms for `TC-SYNCFACT-001/004`, `TC-SYNCTAIL-001/002/007`, `TC-SYNCTAIL-003/005/006`, `TC-SYNCTAIL-008`, `TC-SYNCTAIL-012`, `TC-SYNCTAIL-013`, `TC-BEHIND-003` and `TC-LOCKSTEP-003`; §8.1 restates the per-store risk (including the cross-store `board` join) and adds the record-integrity risk. §2 moves to change-specification revision 1.8 and rulings R11-R61. The case count is unchanged (55), the AC count is unchanged (19), and no AC mapping moved. The front matter moves to version 1.7 with `last_updated` 2026-11-29. |
| 1.8 | 2026-11-29 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Review iteration 4 remediation for the findings routed to `test_planning` (`code-review/review-iter-4.yaml` findings F-1, F-2, F-3, F-4, I-33; PM rulings R62-R66), re-derived from spec v1.9. No case added or removed (55 cases in 16 families), no AC mapping weakened, no family or TC id renumbered. **R62/F-1 - the real runtime arm**: `TC-SYNCTAIL-013` gains a real-runtime precondition and step 15 - a temporary checkout with an `origin` remote and the **REAL** `createVerifyGatesCommandRuntime` over an injected transport, asserting the check-runs URL `/commits/<sha>/check-runs?per_page=100` is requested and a green page answers the delivered `pass`; a control runtime with the repository resolution removed answers `verify.gates.unavailable`/`address-unresolved` with **zero** transport calls, so the arm discriminates where the injected-read arms hid the production defect. Applied in its Test Type, Target Layer, preconditions, Expected Outcome and §7 row. **R63/F-2 - the composed-runtime `lane.ci-wait` arm**: `TC-SYNCTAIL-013` step 14 now runs through `createProductionComposer` plus `runEntrypoint` with a **non-default** `lane.ci-wait` (asserting the pending answer's `boundMs`) and the `0` value (exactly one read, no sleep), names a missing expected job as `unknown`/`ci-missing-jobs`, and **replaces** the source-text pin on `production.ts`; the preconditions, Expected Outcome and §7 row follow. **R64/F-3 - the append-failure split**: `synced` and both `up-to-date` answers (the contained path and the merge-port `up-to-date`) exit **2** with the delivered `state.write.failed` identity, while `conflicted` and `failed` records whose append fails keep their own outcome with `recorded: false` and no `recordedAt` at exit **1** so the conflicted `paths` and the sync `cause` stay visible - applied in `TC-SYNCFACT-001` step 6(m)/(n) and its outcome, `TC-SYNCFACT-004` step 7 and outcome, `TC-SYNCTAIL-008` steps 5 and 12 and its outcome, and the §8.1 record-integrity risk; `TC-SYNCTAIL-012` step 3 remains the `up-to-date` exit-2 arm. **R65/F-4 - the conflicted `paths` prefix**: conflicted `paths` are sorted, cut to at most 8 entries, and then cut to the **largest prefix that fits the 1024-byte record**, with the additive `pathsTotal` member naming the **total** path count and no partial path; an **eight-long-path arm** joins `TC-SYNCFACT-001` (preconditions, step 3, accepted records), `TC-SYNCTAIL-003` (arm G, step 10), `TC-SYNCTAIL-007` step 8 and `TC-SYNCTAIL-008` steps 3 and 12, with the §7 rows and the §8.1 risk following. **R66/I-33 - the record's `pathsTotal`**: a `conflicted` `dispatch.lane-sync` record carries the additive integer `pathsTotal` (present exactly when `conflicted`) beside the cut `paths` prefix, and the answer and any `--check` echo name that total from the record without recounting the cut list or inventing a field - applied in `TC-SYNCFACT-001` (preconditions; step 1's presence rule; step 3; step 6's accepted records; outcome), `TC-SYNCTAIL-003` (arms F/G, steps 1, 3 and 10, outcome), `TC-SYNCTAIL-007` step 8 and outcome, and `TC-SYNCTAIL-008` step 3, step 12 and outcome, with the wide arm fixed at `24` paths (`pathsTotal: 24`) and the eight-long-path arm at `8`, and the §3.2 DM-4 row and the front-matter summary now state that the `conflicted` record carries the member and the answer echoes it. §2 moves to change-specification revision 1.9 and rulings R11-R66. The case count is unchanged (55), the AC count is unchanged (19), and no AC mapping moved. The front matter moves to version 1.8 with `last_updated` 2026-11-29. |

## 10. Test Execution Log

| TC ID | Run Date | Result | Notes |
|-------|----------|--------|-------|
| — | — | — | Populated during the delivery phase and the quality-gates phase; gate evidence recorded with `TMPDIR=$PWD/tmp/tmpdir`. TC-DOCCHECK-001 is manual and recorded in the change's pm-notes `notes:` evidence. |
