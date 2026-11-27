---
id: chg-GH-412-test-plan
status: Updated
version: 1.1
created: 2026-11-27
last_updated: 2026-11-27
owners: ["Juliusz Ćwiąkalski"]
service: "the dispatch engine's lane lease and admission (a per-lane lease, the per-repository lane cap, the declared budget, the durable sync-iteration fact), the `pr_creation` tail's sync-before-pull-request sequence, per-lane closeout removal, and the three lane operator surfaces (`lanes`, `board`, `dispatch status`)"
labels: [change, m4, dispatch, queue, lease, concurrency, closeout, cli, config]
version_impact: minor
summary: "Verification map for parallel lanes: the `worktree`-scope lane lease appended per lane and folded per (repository, work item); the per-repository cap with admission decided inside the delivered atomic claim (cap 1 byte-identical to today, cap 2 admitting two lanes in two worktrees); per-work-item single flight across the worktrees of one clone; the declared budget's fail-closed arithmetic and `queue.budget-unmet`; the durable `dispatch.lane-sync` record, its one-iteration budget, the answer-only `sync-budget-exhausted`, and the admission row `queue.sync-budget-exhausted`; the `pr_creation` tail's one bounded fetch, behind test, append-only merge, post-sync commit-range gate (a lane-run instruction, not a typed port), synced-head push and CI-green read, with no pull request on any refusal; the additive `behind` fact on three surfaces from at most two bounded local reads; per-lane closeout removal; the `dispatch.multi-repository-unsupported` refusal; the preserved cap-1 lease, readiness, precedence, release, park and renewal outcomes; the three new error-table rows; the no-shell invariant over the sync acts; the thirtieth prompt-required command with every pinned count and tail moved; the reconciliation of the named current-truth pages and TDR-0080; and the lockstep changeset. Every arm is offline: injected transports and clocks, temporary real git repositories for the argv-determinism suites, never a real remote, never a network call."
links:
  change_spec: ./chg-GH-412-spec.md
  implementation_plan: ./chg-GH-412-plan.yaml   # phase-4 artifact; not present when this plan was written
  testing_strategy: ../../../../.ai/rules/testing-strategy.md
---

# Test Plan - M4-S41: Parallel lanes - a lease per lane, a cap per repository, admission, sync before the pull request (M4)

## 1. Scope and Objectives

This plan protects the behaviour the ticket names, in the order the change makes it load-bearing. First, the repository stops being a whole-repository lock: the dispatch family claims a `worktree`-scope lease keyed by repository and work item, the ledger is appended per lane, and the fold keeps one active lease per `(repository, work item)` while the repository stays the contention domain and the cap is the one admission authority. Second, a second lane is admitted only when the cap allows it, the declared budget funds it, and no live lane has already consumed its one sync iteration - all three verdicts decided inside the delivered atomic claim, from facts read under the fence, with every refusal pre-session. Third, a lane that has fallen behind is synced before it reports a pull request: one bounded fetch, a local behind test, one append-only merge, the post-sync commit-range gate, the synced-head push, and a CI-green read on the pushed head, with no pull request on a conflict, a gate failure, a refused push, or a red or unconfirmed CI. Fourth, closeout removes one lane's worktree and never another's. Fifth, `dispatch status`, `lanes` and `board` answer `behind` from bounded local reads with no network call. Sixth, a multi-repository work item is refused by name rather than started obscurely or in the main checkout.

The integrity risks this plan is built against are the ones where a plausible implementation is silently wrong: a cap verdict decided outside the fence, so two concurrent claims both pass and a repository runs past its cap; a cap-1 refusal that gains capacity text and moves a delivered error detail consumers already parse; admission that counts the ledger per repository but keys it per lane, so a second lane is refused by a fold that no longer sees the first; a budget that silently admits an unproven balance or derives funding from `spend`'s zero; a sync implemented as `refresh`'s rebase, which the landed non-force push could never push; a sync that runs after the pull request exists and thus reports a head that cannot merge - the exact defect the change exists to close; a conflicted merge left half-applied; a closeout that sweeps or removes another live lane's worktree or logs; a `behind` query that borrows a network read or an unbounded scan from a read-only operator surface; a multi-repository refusal that misfires on a plan read failure and refuses a single-repository work item; and a thirtieth prompt-required command whose pinned counts and tails are re-pinned inconsistently across the pinning suites, the mounting fixtures, the alias baseline, the doc-conformance phrase rows and the coverage inventory.

The plan is a verification map, not an execution claim: nothing here was run against a new implementation at authoring time, and phase ownership belongs to `chg-GH-412-plan.yaml`, authored in phase 4 after this plan. All thirteen acceptance criteria (AC-F1-1, AC-F1-2, AC-F1-3, AC-F3-1, AC-F4-1, AC-F5-1, AC-F5-2, AC-F5-3, AC-F6-1, AC-F7-1, AC-F8-1, AC-F9-1, AC-F9-2) are covered by at least one named case; the ticket's six acceptance criteria and the owner's amendment each have their own row in §3.1 and their own fixture arms. There are no TODO rows and no orphan cases: `TC-RELGATE-001` is the one case that traces to the change's declared delivery obligation (spec §18, Appendix G) rather than to an `AC-` id. One accepted coverage boundary (CB-1) and three declared residuals are stated in §8.3; eight test-plan readings (TP-R1..TP-R8) record the choices this plan had to make where the spec is deliberately silent - including that the post-sync gate is a lane-run instruction and not a typed port (TP-R7) and that `sync <ref> --check` with no recorded base head answers `failed` with the delivered `unclassified` cause (TP-R8).

### 1.1 In Scope

- **F-1, the lane lease**: the dispatch family's claim acquires the declared `worktree` scope (`QUEUE_IMPLEMENTED_LEASE_SCOPES` grows by one member), the append target is `queue.leases:<repository>#<work item>`, the fold groups one active lease per `(repository, ref)` with the delivered duplicate-acquisition failure, and the claim keeps the delivered one-snapshot read (prefix `queue.leases:`, kind `queue.lease`, schema) with an in-memory repository filter. The sibling `queue claim` and daemon paths keep `repo-exclusive` and their one-lane-per-repository semantics; the one declared cap-1 payload delta is the lane lease's `leaseScope` value.
- **F-2, the cap and admission**: `lane.max-concurrent-lanes` (positive integer, default `1`); the five-step order inside the claim (single flight, cap, budget, sync record, claim); the cap-1 `queue.lease-conflict` detail and `conflict` projection byte-identical to today with no capacity text, and `cap:<n>; live:<n>` appended only when the cap exceeds 1; per-work-item single flight across the worktrees of one clone; a live `repo-exclusive` lease filling every slot; the atomicity of the verdicts against a deterministic two-invocation interleaving; and the pre-session shape of every refusal (zero spawns, zero worktrees, zero appends, zero events).
- **F-3, the declared budget**: `lane.min-paid-balance-per-lane` (non-negative integer, default `0`) and `lane.paid-balance` (non-negative integer, absent by default); admission exactly when the floor is `0` or the balance is at least `floor × (live + 1)`; fail-closed absence; `queue.budget-unmet` naming floor, required total and declared balance or its absence; validation of all four new keys; and the explicit prohibition on reading `spend`.
- **F-4, the durable sync fact**: the `dispatch.lane-sync` record (`delivery.dispatch.lane-sync.v1`, key `dispatch.lane-syncs:<ref>`) with its bounded members, its four-value **record** outcome set, its append-only latest-wins history, the five-value **answer** set with the answer-only `sync-budget-exhausted` that appends nothing, the one-iteration budget, the single bounded admission family read over **any** record of the lane's family that records a consumed iteration (not the newest record only), the three no-consumption arms, and the folded `sync:<outcome>` / `sync-cause:<cause>` evidence inside the sixteen-reference budget.
- **F-5, sync before the pull request**: the `pr_creation` tail's sequence with the sync strictly before the pull request - one bounded base fetch with the remote resolved locally, the behind test, the append-only merge (never a rebase), the post-sync commit-range gate **as a lane-run instruction over the delivered script** (TP-R7), the synced-head push, the CI-green read within `lane.ci-wait`, the post-final `sync <ref> --check`, the reported outcomes, and the rule that no pull request is created on any refusal. Also the prompt-required `sync <ref>` command: its grammar, both answer forms, its exits, and its `--help`/reference page/coverage-inventory registration.
- **F-6, the behind indicator**: the additive optional `behind` boolean on `dispatch status`, `lanes` and `board`; the comparison-base preference (the newest lane-sync `baseHead`, then the lane record's `baseRef` local head); at most two bounded local read-only git invocations per lane; zero network, zero fence, zero append, zero deletion; and byte-identical output whenever the fact is absent.
- **F-7, per-lane closeout**: removal keyed to the closed-out work item's own lane record, the ordering merge confirmation -> bounded log sweep -> destination verification -> post-sweep safety predicate -> removal -> deferred branch deletion, and the rule that no other lane's worktree, branch, logs, lease or record is touched.
- **F-8, the multi-repository refusal**: `dispatch.multi-repository-unsupported` at exit 1 after one bounded local plan read, naming the work item and its distinct member keys, before any claim, spawn, resume, worktree or record; the byte-identical path for an absent, unreadable, unparseable or member-less plan; the delivered input-grammar refusal for a member ref; and the stated boundary for a one-member member-declaring plan.
- **F-9, the preserved guarantees and the declared growth surfaces**: the cap-1 lockstep regression over the delivered lease, takeover, release, park, renewal, `leaseHolder`, readiness (`repo-free`) and precedence outcomes and the delivered read counts; the three new error-table rows with `queue.lease-conflict` unchanged; the no-shell invariant over the sync acts; the thirtieth prompt-required `sync` command and every pinned prompt-required count and tail that moves with it (pinning suites, mounting fixtures, alias baseline help cell, doc-conformance truth rows, reference-page/help coverage inventory); the reconciliation of the current-truth pages spec §16 names and TDR-0080; and the standing lockstep changeset.
- **Backward compatibility**: cap 1 reproduces every delivered refusal identity, exit, readiness/precedence outcome and payload shape except the declared `leaseScope` value; `behind` and `baseRef` are additive and absent by default; the sync record family starts empty and every reader answers classified absence; the push contract (non-force, append-only) and `@pr-manager`'s own pre-PR push are untouched.

### 1.2 Out of Scope & Known Gaps

- **Real remotes, real credentials, and any network call.** Never exercised. The fetch, the two pushes, the CI read and the clock are injected; the CI read is the delivered `github-check-runs` source behind the `verify-gates` contract, driven by a recording provider transport. Local git processes appear in exactly three declared places: the two-worktree fixtures of the admission cases (which build a temporary clone and its linked worktrees through the delivered `addWorktree` seam, TP-R5), the real-git argv suite (`TC-SYNCTAIL-009`), which uses temporary repositories and, for the fetch arm only, a local bare repository as a filesystem path - never a URL - and the gate's verdict suite (`TC-SYNCTAIL-004`), which runs the delivered `scripts/lint-commit-range.sh` as-is against temporary repositories because the gate's own verdicts are its subject (TP-R7).
- **Per-lane spend accounting and any derivation from `spend`** (spec NG-2). `TC-LANEBUDGET-005` asserts the prohibition (zero spend reads, no spend-derived fact); no case asserts a cost or a cost-aware admission.
- **Scope-classified locks and per-path locking** (GH-405, NG-1): no case asserts a shared-path lock; the `worktree` scope is a lease scope, not a path lock.
- **Provider peak/quota behaviour, the park model, `dispatch stop`, pre-session park, stop/start semantics** (NG-3, NG-4): unchanged and protected only by the delivered suites re-run in `TC-LOCKSTEP-001`; no new case asserts a peak or park outcome.
- **Force pushes, history rewrites and any push variant other than the landed non-force act** (NG-5): the plan asserts the absence of a force-capable variant (`TC-SYNCTAIL-009`, `TC-NOSHELL-001`) and never exercises one.
- **Any multi-repository lane, per-member worktree, per-member base branch or per-member admission** (NG-6), and any change to the per-member queue model. Arm (a) of the owner's amendment is not reachable from the code (spec Appendix E) and therefore not tested; the refusal is what is tested.
- **A change to the operator `queue claim` or daemon claim scope** (NG-7): their `repo-exclusive` behaviour is asserted as preserved, not extended.
- **New result tokens, dispatch derivation arms, corroboration sources, comparison reasons or attempt-record fields** (NG-8): `TC-ERRTABLE-001` and `TC-SYNCFACT-004` pin the closure; no case expects one.
- **Renames of any command, payload field, record key or configuration key, and any identifier containing "project"** (NG-9): `TC-PROMPTSURF-002` asserts the naming baseline is unchanged apart from the count; no case asserts a rename.
- **Planning-horizon work and merge-authority changes** (NG-10), **`@pr-manager`'s own pre-PR push, the engine's ensure-push, the bash wrappers** (NG-11): unchanged; the delivered GH-386 and GH-416 suites stay authoritative and are re-run, not re-pinned.
- **A session transcript as an artifact.** No delivered seam exposes a session's final message as a value, so the tail's ordering and its "never claims mergeability" rule are pinned on the two product surfaces plus the act-level refusals (CB-1, §8.3).
- **`lane.disable-worktrees` with a cap above 1.** Spec RSK-1's residual declares that the cap still admits a second lane in one checkout under that exception. No case asserts two lanes in one checkout: the supported parallel configuration is one worktree per lane, and the exception case is declared as a residual (§8.3 R-2), not silently untested.
- **The owner's two numeric expectations** (up to 5-10 % added spend; two to three times faster delivery). They are observations measured on a real pair after landing and recorded in the delivering lane's pm-notes; no case asserts a duration or a cost (§8.3 R-3).
- **Fresh-worktree provisioning timing** and any wall-clock assertion anywhere: no case in this plan asserts a duration.
- **The post-sync gate's own verdict logic, and the gate as a seam.** The delivered `scripts/lint-commit-range.sh` and its four verdicts are reused unchanged; the plan asserts the tail's **ordered instruction** to run it as a lane-run act over the new range (TP-R7), its four verdict cells and the merge-subject rule, never re-derives the gate and never presumes a typed gate port inside `sync`.

### 1.3 Definition of Done (consolidated)

The change is Done when all of the following hold, each judged from evidence rather than assertion. This complements the AC matrix in §3; it does not replace it.

1. **All thirteen ACs proven by their mapped TCs** (§3.1): AC-F1-1 -> `TC-LANECAP-001` (the byte-identity fixture) plus `TC-LANECAP-004`, `TC-LANECAP-006`, `TC-LANELEASE-001`, `TC-LANELEASE-003`, `TC-LOCKSTEP-001`, `TC-ERRTABLE-001`; AC-F1-2 -> `TC-LANECAP-002`, `TC-LANECAP-005`, `TC-LANECAP-006`, `TC-LANELEASE-002`; AC-F1-3 -> `TC-LANECAP-003`, `TC-LOCKSTEP-001`; AC-F3-1 -> `TC-LANEBUDGET-001..005`, `TC-ERRTABLE-001`; AC-F4-1 -> `TC-SYNCFACT-002/003/004`, `TC-ERRTABLE-001`; AC-F5-1 -> `TC-SYNCTAIL-002/007/008/009/010/011`, `TC-SYNCFACT-001/004`; AC-F5-2 -> `TC-SYNCTAIL-003/004/005/006/010/011`; AC-F5-3 -> `TC-SYNCTAIL-001/010`; AC-F6-1 -> `TC-BEHIND-001..004`; AC-F7-1 -> `TC-LANECLOSE-001..003`; AC-F8-1 -> `TC-MULTIREPO-001..003`, `TC-ERRTABLE-001`; AC-F9-1 -> `TC-LOCKSTEP-001/002/003`, `TC-LANELEASE-002/003`; AC-F9-2 -> `TC-PROMPTSURF-001/002`, `TC-DOCCHECK-001`.
2. **Cap 1 is provably today.** The `queue.lease-conflict` detail and `conflict` projection match the branch-point fixture byte for byte (`TC-LANECAP-001`), the lockstep regression equals today (`TC-LOCKSTEP-001/002`), and the only payload delta is the lane lease's `leaseScope` (`TC-LANELEASE-001`). The delivery records in its pm-notes that the cap-1 fixture was captured **before** the cap work started (TP-R6).
3. **Every admission refusal is measured as pre-session**: zero spawns, zero worktrees, zero lease/lane/attempt/sync/event appends, exit 1 (`TC-LANECAP-006`, `TC-SYNCFACT-002`, `TC-MULTIREPO-001`).
4. **The atomic claim is proven, not asserted**: the deterministic two-invocation interleaving at cap 1 and cap 2 shows zero double-claims past the cap and a re-decision after fence contention (`TC-LANECAP-005`).
5. **The sync tail refuses by name and never reports a mergeable pull request**: each refusal arm stops with its own named refusal and no pull request (`TC-SYNCTAIL-003..006`, `TC-SYNCTAIL-011`), and the up-to-date arm adds no gate run and no pre-PR CI read (`TC-SYNCTAIL-001`).
6. **The three surfaces satisfy the ticket's visibility criterion together**: `behind` present when computable on `dispatch status`, `lanes` and `board` (`TC-BEHIND-001`), absent and byte-identical otherwise (`TC-BEHIND-002`), inside the declared read posture (`TC-BEHIND-003`).
7. **The declared growth landed and is pinned**: the three error rows (`TC-ERRTABLE-001`), the no-shell surface set (`TC-NOSHELL-001`), the thirtieth command with every pinned count and tail moved in one change (`TC-PROMPTSURF-001/002`), the reconciled pages and `TDR-0080` as `Proposed` (`TC-DOCCHECK-001`), and the lockstep changeset before the first gate run (`TC-RELGATE-001`).
8. **Gates green with recorded evidence**: `pnpm check` passes; `./scripts/lint-commit-range.sh --base origin/main-tools` returns `PASS` (or `SKIP` with the reason recorded); every gate command's evidence is recorded in the change's pm-notes `notes:` trail under `TMPDIR=$PWD/tmp/tmpdir`. A check that did not run is never reported as passing. The PR targets `main-tools` and stops open; the declared residuals (CB-1, R-1..R-3) are stated in the PR description.

## 2. References

- Change specification: `./chg-GH-412-spec.md` - §4 goals and §4.1 success metrics, §5 capabilities F-1..F-9 with §5.1 declared behaviours, §6 flows 1-8, §7 scope boundaries, §8.1 CLI surface/grammar/answers/exits, §8.2 the one record kind, §8.3 data-model impacts DM-1..DM-11, §8.4 external integrations, §8.5 backward compatibility (including the declared `leaseScope` delta and the capacity-text rule), §9 NFR-1..NFR-12, §10 telemetry, §11 risks RSK-1..RSK-12, §12 assumptions, §13 dependencies, §14 the six adopted readings, §15 DEC-1..DEC-10, §16 affected components, §17 acceptance criteria with its ticket-traceability line, §18 rollout, §19 no migration, §20-§21 privacy and security, §22 maintenance impact, Appendix A code-truth basis, Appendix B the per-lane ledger and the admission order, Appendix C the `pr_creation` tail, Appendix D the record payload and the fold, Appendix E the multi-repository arm, Appendix F the ticket mapping, Appendix G the Definition of Done, Appendix H the capability matrix.
- PM notes: `./chg-GH-412-pm-notes.yaml` - the intake scope reading, the amendment settlement as arm (b), the accepted declared-growth list, the delivery notes (changeset before the first gate run; only affected tests while working and the whole battery once; gate evidence `TMPDIR=$PWD/tmp/tmpdir`; commits via the commit primitive; PR targets `main-tools`; no file-system search outside the checkout and this change folder), the phase-7 doc-risk inventory, and the validation retro on written-versus-answered vocabularies.
- Ticket: `juliusz-cwiakalski/agentic-delivery-os` issue #412 (M4-S41, milestone "M4: Jaiship-native delivery") - the body's six required behaviours and six acceptance criteria, and the three owner comments of 2026-11-27 (the multi-repository amendment; the delivery brief with the three delivery notes; the ODR-0006 vocabulary restatement).
- Testing strategy: `.ai/rules/testing-strategy.md` - bun:test under `tests/**/*.test.ts`, fixtures never named `*.test.ts`, permanent suites assert the current tree and never a branch diff, goldens regenerated only by an explicit command, aggregate gate `pnpm check`, evidence recorded in change artifacts.
- TypeScript authoring rules: `.ai/rules/typescript.md` §9 (fakes over `mock.module`, determinism, golden discipline) and §10 (iterate with `pnpm typecheck` and a narrow `bun test`, finish with `pnpm check`).
- Enduring coverage maps this plan joins: `doc/quality/test-specs/test-spec-dispatch-engine.md` (admission and single-flight cells `TC-ADMIT-001..006`, the lease cells, the operator-surface posture, help/registration guards) and `doc/quality/test-specs/test-spec-merge-verify-deploy.md` (the merge-time `merge.sync-required` backstop and the gate battery).
- Current-truth pages the change reconciles: `doc/spec/features/feature-dispatch-engine.md`, `feature-scheduling-engine.md`, `feature-closeout.md`, `feature-quality-gates-and-pr.md`, `feature-delivery-lifecycle.md`, `feature-merge-verify-deploy.md`, `feature-peak-pausing.md`, `feature-board.md`, `feature-config-layer.md`, `doc/guides/engine-first-operations.md`, `doc/guides/change-lifecycle.md`, `AGENTS.md` (the phase table's `pr_creation` row).
- Delivered code surfaces the plan grounds its seams in: `packages/core/src/contracts/queue.ts` (`QUEUE_LEASE_SCOPES`, `QUEUE_IMPLEMENTED_LEASE_SCOPES`, `QUEUE_LEASE_KEY_PREFIX`), `packages/core/src/domain/queue-lease.ts` (`foldActiveLeases`, `leaseConflict`, `makeLeaseId`, `isLeaseStale`, `renewalCadenceMs`), `packages/core/src/app/queue.ts` (`claimQueueLease`, `claimDispatchLease`, `dispatchAdmissionRefusal`, `singleFlightRefusalFromLeases`, `readActiveLeases`, `renewDispatchLease`, `releaseQueueLease`, `recoverQueueParks`), `packages/core/src/domain/queue-readiness.ts` (`repoFreeCondition`), `packages/core/src/domain/queue-precedence.ts` (the `liveLease` hold and the per-pass projection), `packages/core/src/domain/queue-lanes.ts` (the ref-keyed join), `packages/core/src/domain/lane-worktree-plan.ts` (`laneWorktreePath`, `LANE_LOG_SWEEP_BYTE_CAP`, `deriveLaneWorktreeEnvironment`), `packages/core/src/domain/closeout.ts` (`branchConvention`, `selectMatchingBranch`, `buildCloseoutPlan`, `runCloseout`), `packages/core/src/app/dispatch.ts` (the reserved-evidence block, the attempt append, the lease claim port), `packages/core/src/app/dispatch-lane-view.ts` (`readOperatorStatus`, `newestDispatchLaneWorktreePaths`), `packages/core/src/app/dispatch-lane-push.ts`, `packages/core/src/contracts/dispatch.ts` (`DISPATCH_LANE_RECORD_KIND`, `DISPATCH_LANE_KEY_PREFIX`, `DISPATCH_LANE_PUSH_KEY_PREFIX`, `DISPATCH_PUSH_VERDICTS`, `DISPATCH_MAX_EVIDENCE_REFS`), `packages/core/src/contracts/dispatch-operator.ts`, `packages/core/src/contracts/error-table.ts` (the `queue.lease-conflict` and `queue.single-flight` rows), `packages/core/src/contracts/verify-gates.ts` (the `ci-green` source set), `packages/cli/src/production.ts` (`claimDispatchLease` composition, `readPlanMembers`, `provisionLaneWorktree`), `packages/cli/src/commands/dispatch.ts` (the `^[A-Z]+-\d+$` run-form grammar, `spawnTitleFor`), `packages/cli/src/commands/lanes.ts`, `packages/cli/src/commands/board.ts`, `packages/cli/src/commands/verify-gates.ts`, `packages/adapters/src/git/merge.ts` (`refresh`, `isContained`, `readBranchHead`, `MERGE_SEAM_OPERATIONS`), `packages/adapters/src/git/push.ts`, `packages/cli/src/help/prompt-required-commands.ts` (29 commands, `push` last), `packages/cli/src/help.ts`, `packages/core/src/domain/dispatch-prompt.ts` (the five lifecycle section markers), `.opencode/agent/pm.md` (`pr_creation` step).
- Delivered suites this plan extends (never duplicates): `tests/behaviour/queue-lease.test.ts` (`TC-LEASE-001/003/004/005`), `queue-lease-takeover.test.ts`, `queue-lease-concurrency.test.ts`, `queue-lease-renewal-narrowing.test.ts`, `queue-single-flight-purity.test.ts`, `queue-single-flight-read-cost.test.ts`, `queue-readiness.test.ts`, `queue-precedence.test.ts`, `queue-park.test.ts`, `queue-hold-claim.test.ts`, `queue-remove-lease.test.ts`, `queue-cli.test.ts`, `dispatch-single-flight.test.ts` (`TC-QLC-040`), `dispatch-harness-lease.test.ts`, `dispatch-admission-preflight.test.ts`, `dispatch-admission-diagnostics.test.ts`, `tests/conformance/dispatch/dispatch-parity-admission.test.ts` (`TC-ADMIT-001..006`), `dispatch-operator-status.test.ts`, `dispatch-operator-posture.test.ts`, `tests/behaviour/dispatch-status-park.test.ts`, `dispatch-status-lane-push.test.ts`, `dispatch-additive-stability.test.ts`, `tests/golden/dispatch-status-worktree.test.ts`, `dispatch-text.test.ts`, `lanes-list.test.ts`, `lanes-show.test.ts`, `board-grid.test.ts`, `tests/behaviour/lanes.test.ts` (`TC-LANES-001..006`, `TC-SCHED-012`), `board-lanes.test.ts`, `tests/behaviour/closeout-worktree.test.ts`, `closeout-worktree-refusal.test.ts`, `closeout-worktree-idempotency.test.ts`, `merge-production-composition.test.ts`, `merge-rebase.test.ts`, `tests/checks/closeout-mutants.test.ts`, `tests/behaviour/config-lane.test.ts` (`TC-ECON-070/071`), `tests/structure/config-contract.test.ts`, `tests/checks/config-default-positions.test.ts`, `tests/behaviour/dispatch-lane-push.test.ts`, `dispatch-lane-push-command.test.ts`, `dispatch-lane-push-real-git.test.ts`, `dispatch-push-evidence.test.ts`, `dispatch-push-parity.test.ts`, `tests/conformance/dispatch/dispatch-parity-push.test.ts`, `tests/checks/no-shell-dispatch.test.ts`, `tests/checks/dispatch-contract-invariance.test.ts`, `tests/checks/doc-conformance.test.ts`, `tests/checks/help-guide-coverage.test.ts`, `tests/checks/reference-page-parity.test.ts`, `tests/checks/prompt-conformance.test.ts`, `tests/checks/privacy-release.test.ts` (`TC-RELEASE-001`), `tests/checks/provider-alias-baseline.test.ts`, `tests/structure/dispatch-help-inventory.test.ts`, `provider-mounting.test.ts`, `metrics-mounting.test.ts`, `supervision-mounting.test.ts`, `steer-mounting.test.ts`, `tests/behaviour/entrypoint-composition.test.ts`, `tests/structure/entrypoint-bin.test.ts`, `tests/behaviour/entrypoint-help-coverage.test.ts`, `tests/checks/lane-push-surfaces.test.ts` (`TC-LMSG-001/002`, the evidence-push pin re-keyed), `tests/structure/merge-contract.test.ts` and `tests/checks/merge-landing-retirement.test.ts` (the `MERGE_GIT_OPERATIONS` exact pins).
- Delivered fixtures this plan builds on: `tests/fixtures/dispatch/parity/interleave.ts` (the deterministic two-invocation fence latch, written for exactly this property), `tests/fixtures/dispatch/parity/temp-repo.ts` (the temporary git landscape with an isolated configuration), `tests/fixtures/dispatch/parity/harness.ts`, `lane.ts`, `seams.ts`, `process-runner.ts`, `tests/fixtures/dispatch/attempts-harness.ts` (`countStore`), `tests/fixtures/dispatch/admission.ts`, `tests/fixtures/cross-repository/two-members.ts`, `tests/fixtures/config/lane.ts`, `tests/fixtures/metrics/mounting.ts`, `tests/fixtures/supervise/mounting.ts`, `tests/fixtures/steer/mounting.ts`, `tests/fixtures/entrypoint/alias-baseline.json`, `tests/fixtures/help-guide/coverage.json`, `tests/fixtures/prompt-inventory/lifecycle.json`.
- Related decisions: TDR-0050 (atomic dispatch admission), TDR-0078 (lease heartbeat), TDR-0049 (the dispatch-owned lane record), TDR-0076 and TDR-0079 (the non-force push), ODR-0006 (the vocabulary), and TDR-0080, which this change authors as `Proposed` and which amends TDR-0050 (DC-1..DC-3) and TDR-0078.
- Spec decisions carried through: DEC-1 (lane lease and fold), DEC-2 (the cap key), DEC-3 (the declared budget), DEC-4 (the durable sync fact), DEC-5 (the sync tail), DEC-6 (the behind indicator), DEC-7 (per-lane closeout), DEC-8 (the multi-repository arm), DEC-9 (`TDR-0080`), DEC-10 (vocabulary).

## 3. Coverage Overview

Every AC maps to at least one named case; every case traces to at least one AC, except `TC-RELGATE-001`, which traces to the change's declared delivery obligation (spec §18, Appendix G) and is labelled as such. No AC is TODO. The TC prefixes are new in this plan and were verified unused in the delivered tree immediately before authoring: a grep over `tests/`, `packages/`, `scripts/` and `doc/` for `TC-LANELEASE-`, `TC-LANECAP-`, `TC-LANEBUDGET-`, `TC-SYNCFACT-`, `TC-SYNCTAIL-`, `TC-BEHIND-`, `TC-LANECLOSE-`, `TC-MULTIREPO-`, `TC-LOCKSTEP-`, `TC-PROMPTSURF-`, `TC-DOCCHECK-`, `TC-ERRTABLE-`, `TC-NOSHELL-` and `TC-RELGATE-` returned zero files. The delivered `TC-LEASE-`, `TC-ADMIT-`, `TC-QLC-`, `TC-LANES-`, `TC-STATUS-`, `TC-RELEASE-` and `TC-ECON-` series are **not** reused or renumbered: this plan's cases are distinct acts, and where it extends a delivered suite it names the delivered cell it extends.

### 3.1 Functional Coverage (F-#, AC-#)

| AC ID | Criterion (compressed) | TC ID(s) | Status |
|-------|------------------------|----------|--------|
| AC-F1-1 | Cap 1: a second dispatch for another work item refuses exactly the delivered `queue.lease-conflict` at exit 1 (byte-identical detail and `conflict` projection, no capacity text), appends no lease/lane/attempt/event, starts nothing, and the fold returns one active lease per repository | TC-LANECAP-001, TC-LANECAP-004, TC-LANECAP-006, TC-LANELEASE-001, TC-LANELEASE-003, TC-LOCKSTEP-001, TC-ERRTABLE-001 | Covered |
| AC-F1-2 | Cap 2: two different work items claim two `worktree`-scope leases under distinct per-lane keys, two worktrees are provisioned at their own paths, both lanes run, and the main checkout stays on the base branch | TC-LANECAP-002, TC-LANECAP-005, TC-LANECAP-006, TC-LANELEASE-002 | Covered |
| AC-F1-3 | A second dispatch for a work item that already has a live lane, started from another worktree of the same clone, refuses `queue.single-flight` at exit 1 with `detail.holder` naming the live holder, starts no session, provisions no worktree, and appends nothing | TC-LANECAP-003, TC-LOCKSTEP-001 | Covered |
| AC-F3-1 | A positive floor with an absent or insufficient declared balance refuses `queue.budget-unmet` at exit 1 naming floor, required total and declared balance or its absence; a sufficient balance and a zero floor admit; nothing is written and nothing is read from `spend` | TC-LANEBUDGET-001, TC-LANEBUDGET-002, TC-LANEBUDGET-003, TC-LANEBUDGET-004, TC-LANEBUDGET-005, TC-ERRTABLE-001 | Covered |
| AC-F4-1 | A live lane whose `dispatch.lane-sync` family records a **consumed iteration in any record** (a later `up-to-date` record does not hide an earlier `synced` one) refuses a further lane with `queue.sync-budget-exhausted` at exit 1 naming the live lane, after at most one bounded family read, appending and starting nothing; no record, an unreadable family and an answer-only refusal all count as no consumption | TC-SYNCFACT-002, TC-SYNCFACT-003, TC-SYNCFACT-004, TC-ERRTABLE-001 | Covered |
| AC-F5-1 | Behind at `pr_creation`: one bounded fetch, one append-only merge, one record (`synced`, iteration 1), the post-sync commit-range gate, the synced-head push, a CI-green read within `lane.ci-wait`, and the pull request created only on that head | TC-SYNCTAIL-002, TC-SYNCTAIL-007, TC-SYNCTAIL-008, TC-SYNCTAIL-009, TC-SYNCTAIL-010, TC-SYNCTAIL-011, TC-SYNCFACT-001, TC-SYNCFACT-004 | Covered |
| AC-F5-2 | A conflict, a gate `FAIL`/unresolved `ERROR`, a refused synced-head push, and a red or unconfirmed CI each stop the tail with its own named refusal, the merge is aborted on conflict, no pull request is created, and the final message never claims a mergeable pull request | TC-SYNCTAIL-003, TC-SYNCTAIL-004, TC-SYNCTAIL-005, TC-SYNCTAIL-006, TC-SYNCTAIL-010, TC-SYNCTAIL-011 | Covered |
| AC-F5-3 | An up-to-date lane answers `up-to-date`, consumes no iteration, performs no merge, adds no gate re-run and no pre-pull-request CI read, and the delivered GH-416 tail and `pr-open` outcome are otherwise unchanged | TC-SYNCTAIL-001, TC-SYNCTAIL-010 | Covered |
| AC-F6-1 | `dispatch status`, `lanes` and `board` each carry the additive `behind` boolean computed by at most two bounded local read-only git invocations and zero network calls, with no fence, append or deletion, and every delivered member and line byte-identical when the fact is absent | TC-BEHIND-001, TC-BEHIND-002, TC-BEHIND-003, TC-BEHIND-004 | Covered |
| AC-F7-1 | With two live lanes in one repository, closeout of one lane removes only that lane's worktree - after its own merge is confirmed, its own logs are swept and the safety predicate passes on its own post-sweep state - deletes that lane's branch, and leaves the other lane's worktree, branch, logs, lease and lane record untouched | TC-LANECLOSE-001, TC-LANECLOSE-002, TC-LANECLOSE-003 | Covered |
| AC-F8-1 | A work item whose plan declares two or more distinct member keys refuses `dispatch.multi-repository-unsupported` at exit 1 naming the work item and the member keys after one bounded local plan read, before any claim, spawn, resume, worktree or record, with the main checkout unused; an absent, unreadable, unparseable or member-less plan leaves today's path byte-identical | TC-MULTIREPO-001, TC-MULTIREPO-002, TC-MULTIREPO-003, TC-ERRTABLE-001 | Covered |
| AC-F9-1 | At cap 1 with a stale lane lease, a live lease on another work item and an operator `queue claim`, every delivered stale-takeover (with incident evidence), release, park, renewal, `leaseHolder`, readiness (`repo-free`) and precedence outcome equals today's, proven by a lockstep regression | TC-LOCKSTEP-001, TC-LOCKSTEP-002, TC-LOCKSTEP-003, TC-LANELEASE-002, TC-LANELEASE-003 | Covered |
| AC-F9-2 | The reconciled pages state the lane lease, the cap and budget, the sync tail, the per-lane closeout, the `behind` fact, the multi-repository refusal, the unchanged operator/daemon scope and the amended decisions; `TDR-0080` is `Proposed` and amends TDR-0050 and TDR-0078 | TC-PROMPTSURF-001, TC-PROMPTSURF-002, TC-DOCCHECK-001 | Covered |
| (delivery obligation, no AC id) | The standing lockstep changeset (five fixed-group packages, all minor) exists before the first gate run | TC-RELGATE-001 | Covered |

Functional capability roll-up:

| F-# | Capability | TC ID(s) |
|-----|------------|----------|
| F-1 | A lane lease: `worktree` scope, per-lane append target, per-`(repository, work item)` fold | TC-LANELEASE-001, TC-LANELEASE-002, TC-LANELEASE-003, TC-LANECAP-001, TC-LANECAP-002 |
| F-2 | The per-repository cap and admission inside the atomic claim, with the cap-1 regression exact | TC-LANECAP-001, TC-LANECAP-002, TC-LANECAP-003, TC-LANECAP-004, TC-LANECAP-005, TC-LANECAP-006 |
| F-3 | The declared budget and `queue.budget-unmet` | TC-LANEBUDGET-001..005 |
| F-4 | The durable sync-iteration fact and its admission consequence | TC-SYNCFACT-001..004 |
| F-5 | Sync before the pull request: fetch, behind test, merge, gate, push, CI, report | TC-SYNCTAIL-001..011 |
| F-6 | The per-lane `behind` indicator on three surfaces | TC-BEHIND-001..004 |
| F-7 | Per-lane closeout removal | TC-LANECLOSE-001..003 |
| F-8 | The multi-repository refusal, by name | TC-MULTIREPO-001..003 |
| F-9 | Preserved delivered guarantees, the error table, the no-shell surface, the thirtieth command, the docs and the release invariant | TC-LOCKSTEP-001..003, TC-ERRTABLE-001, TC-NOSHELL-001, TC-PROMPTSURF-001/002, TC-DOCCHECK-001, TC-RELGATE-001 |

Ticket acceptance-criteria and requirement traceability (spec §17 traceability line, Appendix F):

| Ticket AC / requirement | Spec criterion | TC ID(s) |
|-------------------------|----------------|----------|
| **Ticket AC-1** - cap 1 refuses a second dispatch exactly as today; cap 2 runs two lanes in two worktrees | AC-F1-1 + AC-F1-2 | **TC-LANECAP-001** (the cap-1 pin), **TC-LANECAP-002** (the cap-2 fixture), TC-LANECAP-004, TC-LANECAP-005, TC-LANECAP-006, TC-LANELEASE-001, TC-LANELEASE-002 |
| **Ticket AC-2** - a second dispatch of a live work item, from any worktree, is refused and names the holder (fixture) | AC-F1-3 | **TC-LANECAP-003** |
| **Ticket AC-3** - a behind lane is synced and `pr-open` is reported only with a branch that can merge (fixture with an injected transport) | AC-F5-1 + AC-F5-2 + AC-F5-3 | **TC-SYNCTAIL-002** (the fixture), TC-SYNCTAIL-001 (no-regression arm), TC-SYNCTAIL-003..006 (the four refusal arms), TC-SYNCTAIL-007..011 |
| **Ticket AC-4** - no second lane when the declared budget cannot fund it, or when a live lane has used its one sync iteration | AC-F3-1 + AC-F4-1 | **TC-LANEBUDGET-001** (absent balance), **TC-SYNCFACT-002** (consumed iteration), TC-LANEBUDGET-002..005, TC-SYNCFACT-003, TC-SYNCFACT-004 |
| **Ticket AC-5** - `dispatch status` reports `behind` for a lane whose branch is behind the base (fixture) | AC-F6-1 | **TC-BEHIND-001**, TC-BEHIND-002..004 |
| **Ticket AC-6** - closeout of one lane removes only that lane's worktree, after its merge is confirmed (fixture) | AC-F7-1 | **TC-LANECLOSE-001**, TC-LANECLOSE-002, TC-LANECLOSE-003 |
| **The owner's amendment** - a multi-repository work item is refused by name, or gets one worktree per member | AC-F8-1 | **TC-MULTIREPO-001**, TC-MULTIREPO-002, TC-MULTIREPO-003 |
| **Preserved guarantees** - per-work-item single flight, stale takeover with evidence, release/park/renewal/`leaseHolder`/readiness/precedence and cap-1 payload stability | AC-F9-1 | **TC-LOCKSTEP-001**, TC-LOCKSTEP-002, TC-LOCKSTEP-003, TC-LANELEASE-002 |
| Requirement 1, "a per-repository lane cap is configuration; its shipped default is 1" | AC-F1-1, AC-F1-2, DM-2 | TC-LANECAP-001, TC-LANECAP-002, TC-LANEBUDGET-004 |
| Requirement 2, "the cap allows it; the declared budget admits it; no live lane has needed more than one sync iteration" | AC-F1-2, AC-F3-1, AC-F4-1 | TC-LANECAP-002, TC-LANEBUDGET-001/002, TC-SYNCFACT-002 |
| Requirement 3, "`spend` reports 0 today, so nothing may be derived from it" | AC-F3-1, NG-2 | TC-LANEBUDGET-005 |
| Requirement 4, "the sync commit must satisfy the commit-range gate" | AC-F5-1, AC-F5-2 | TC-SYNCTAIL-002 (the ordered act, `PASS`/`SKIP` continue), TC-SYNCTAIL-004 (the gate's own `FAIL`/`ERROR` cells), TC-SYNCTAIL-009 (the merge subject the gate ignores) |
| Requirement 5, "sweeping that lane's logs first" | AC-F7-1 | TC-LANECLOSE-001, TC-LANECLOSE-003 |
| Requirement 6, "worktree path and whether its branch is behind the base" on three surfaces | AC-F6-1 | TC-BEHIND-001..004 (the `worktreePath` join is delivered and asserted unchanged in TC-BEHIND-002) |

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

No HTTP/REST surface and no event-taxonomy kind, message or control frame is added (spec §8.1, §8.2): nothing to cover there, by absence. The interface growth is one prompt-required CLI command, one durable record kind, two evidence references, four configuration keys, three refusal rows and two additive optional members:

| ID | Element | TC ID(s) / note |
|----|---------|-----------------|
| DM-1 | Lane lease record and fold: `worktree` scope on the dispatch claim, append target `queue.leases:<repository>#<work item>`, fold per `(repository, ref)`, duplicate acquisition fails closed, one delivered snapshot read with an in-memory repository filter; `queue claim`/daemon stay `repo-exclusive` | TC-LANELEASE-001 (scope, key, identity, cap-1 fold), TC-LANELEASE-002 (per-lane fold, duplicate failure, terminal isolation), TC-LANELEASE-003 (read posture), TC-LANECAP-001 (cap-1 fold parity) |
| DM-2 | `lane.max-concurrent-lanes` (positive integer, default `1`; invalid is `config.value.invalid` naming the key) | TC-LANEBUDGET-004 |
| DM-3 | `lane.min-paid-balance-per-lane` (default `0`) and `lane.paid-balance` (absent); non-negative integers in minor units; nothing derives from `spend` | TC-LANEBUDGET-001/002/003 (arithmetic), TC-LANEBUDGET-004 (validation), TC-LANEBUDGET-005 (no `spend` read) |
| DM-4 | `dispatch.lane-sync` (`delivery.dispatch.lane-sync.v1`, key `dispatch.lane-syncs:<ref>`): bounded members, four-value record set, `paths`/`cause`/`headAfter`/`iteration` presence rules, ≤ 512 UTF-8 bytes, append-only latest-wins | TC-SYNCFACT-001 (payload, bounds, validator refusals), TC-SYNCFACT-004 (vocabularies) |
| DM-5 | `sync:<outcome>` and `sync-cause:<cause>` evidence references; foldable outcomes are the four record outcomes; ≤ 9 of 16 reserved | TC-SYNCFACT-004 |
| DM-6 | Additive optional `baseRef` on `dispatch.lane` | TC-BEHIND-002 (pre-change record absent), TC-BEHIND-004 (the fallback base), TC-LANELEASE-001 (written on every `active` record this invocation appends) |
| DM-7 | Additive optional `behind` on `dispatch status`, `lanes` and `board`; present exactly when computable; ≤ 2 bounded local reads per lane; zero network | TC-BEHIND-001 (presence and both renderings), TC-BEHIND-002 (absence and byte identity), TC-BEHIND-003 (posture and counts), TC-BEHIND-004 (comparison base) |
| DM-8 | Per-lane closeout rule and ordering | TC-LANECLOSE-001 (the fixture), TC-LANECLOSE-002 (refusals), TC-LANECLOSE-003 (ordering mutants, deferred deletion) |
| DM-9 | `dispatch.multi-repository-unsupported` and its one bounded plan read | TC-MULTIREPO-001 (refusal and ordering), TC-MULTIREPO-002 (unchanged path), TC-MULTIREPO-003 (member ref, one-member plan) |
| DM-10 | `lane.ci-wait` (non-negative integer ms, default `900000`; `0` means one read and report) | TC-LANEBUDGET-004 (validation and default), TC-SYNCTAIL-006 (the `0` and bounded arms) |
| DM-11 | The three new refusal rows, with `queue.lease-conflict` unchanged | TC-ERRTABLE-001, TC-LANECAP-006 (capacity text only at cap > 1), TC-LANEBUDGET-001, TC-SYNCFACT-002, TC-MULTIREPO-001 |
| API-1 (`sync <ref> [--check]`) | The command: grammar, machine and human answers, exits 0/1, no new error identity | TC-SYNCTAIL-008 (contract), TC-SYNCTAIL-001/002 (both outcomes), TC-PROMPTSURF-001 (registration) |
| API-2 (`dispatch status <ref>`) | Additive `behind` beside the delivered `worktreePath`, `park` and `lanePush` facts | TC-BEHIND-001/002/003 |
| API-3 (`lanes list \| show <ref>`, `board`) | Additive `behind` on each lane row through the delivered ref-keyed join shape | TC-BEHIND-001/002/003 |
| EVT | No event-taxonomy kind, message or control frame is added (spec §8.2); the capsule's event kinds are unchanged | No new case; the delivered capsule suites ride `pnpm check`, and every refusal case asserts **zero** events appended |

The seam's exported `MERGE_GIT_OPERATIONS` union gains exactly one declared member for the append-only sync operation, so the union stays the truth of everything the seam performs: its two exact-array pins (`tests/structure/merge-contract.test.ts`, `tests/checks/merge-landing-retirement.test.ts`) move by one member and the no-force-capable pattern pin stays green (`TC-SYNCTAIL-009` step 8). No new DM or API id is introduced by that membership.

External integrations (spec §8.4) are covered at the seam only: the one base fetch and the two non-force pushes are asserted through the injected child runner's recorded argv, count and order (`TC-SYNCTAIL-002`, `TC-SYNCTAIL-009`, `TC-SYNCTAIL-010`, `TC-NOSHELL-001`), and the CI read is asserted through the recording `github-check-runs` transport (`TC-SYNCTAIL-002`, `TC-SYNCTAIL-006`). The post-sync commit-range gate is **not** an integration seam: it is a lane-run instruction over the delivered script, pinned as an ordered instruction (`TC-SYNCTAIL-011`) and through the gate's own four verdict cells (`TC-SYNCTAIL-009` step 6 for `PASS`/`SKIP`, `TC-SYNCTAIL-004` for `FAIL`/`ERROR`) - no typed gate port exists or is asserted (TP-R7). No case opens a network connection or reads a real remote.

### 3.3 Non-Functional Coverage (NFR-#)

| NFR | Requirement | TC ID(s) / note |
|-----|-------------|-----------------|
| NFR-1 | Cap-1 fidelity: 0 changed refusal identities/exits/readiness/precedence outcomes, one lease per repository in the fold, the `queue.lease-conflict` detail and projection byte-identical (capacity text only at cap > 1), the only payload delta the declared `leaseScope` | TC-LANECAP-001 (byte identity against the branch-point fixture), TC-LANECAP-004, TC-LANECAP-006, TC-LANELEASE-001 (the `leaseScope` delta and nothing else), TC-LOCKSTEP-001/002, TC-ERRTABLE-001 |
| NFR-2 | Admission boundedness: one in-fence verified snapshot lease read, at most one lane-sync family read, at most one plan read, 0 new network calls before the claim, 0 appends on any refusal | TC-LANELEASE-003, TC-LOCKSTEP-003, TC-SYNCFACT-002, TC-MULTIREPO-001, TC-LANECAP-006 |
| NFR-3 | Claim atomicity: cap, budget and sync verdicts decided from facts read under the fence; 0 double-claims past the cap in a deterministic two-invocation interleaving | TC-LANECAP-005 |
| NFR-4 | Sync boundedness: exactly one fetch, at most one merge, at most one post-sync gate run **by the lane-run instruction** (zero typed gate acts), at most one synced-head push and one final push, one CI window, every git act fixed-argv, literal non-shell, one attempt, 60 000 ms | TC-SYNCTAIL-010, TC-SYNCTAIL-009, TC-SYNCTAIL-004, TC-NOSHELL-001 |
| NFR-5 | Sync budget: at most one iteration per lane for its whole life; a second merging invocation refuses **before any act** (zero fetch, zero merge, zero push per a recording transport), appends no record, and `--check` stays available; a consumed iteration in **any** record of the family counts, so a later `up-to-date` record cannot re-open the budget | TC-SYNCFACT-002 (including the mixed-family arm), TC-SYNCFACT-004 (the answer-only arm with zero acts), TC-SYNCTAIL-008 (the pre-act refusal and the `--check` arm), TC-SYNCTAIL-010 (no retry, no second merge) |
| NFR-6 | Operator-surface posture: 0 network calls, 0 fences, 0 appends, 0 deletions per answer; at most the delivered reads plus two bounded local git invocations per lane | TC-BEHIND-003, TC-LOCKSTEP-003 |
| NFR-7 | Output stability: delivered members and lines byte-identical when the additive members are absent; cap 1 byte-identical except `leaseScope`; the `sync` human form ≤ 16 lines and ≤ 2 KiB | TC-BEHIND-002, TC-LANECAP-001, TC-SYNCTAIL-008 |
| NFR-8 | Evidence integrity: ≤ 9 of 16 references reserved; the sync payload ≤ 512 UTF-8 bytes; the `behind` fact carries no path or SHA beyond what the payloads already carry | TC-SYNCFACT-001 (bounds), TC-SYNCFACT-004 (reservation under an overflowing slice), TC-BEHIND-003 (the fact's content shape) |
| NFR-9 | Data integrity: the fold fails closed on a duplicate acquisition; a torn/unreadable ledger keeps its delivered `state.*` identity and is never a queue refusal; no refusal appends | TC-LANELEASE-002 (duplicate failure and terminal isolation), TC-SYNCFACT-003 (unreadable family contributes nothing), TC-LANECAP-006 (no refusal appends), TC-LOCKSTEP-001 (the delivered `state.*` cells) |
| NFR-10 | No-shell invariant: the sync command, its fetch and merge acts and the closeout path stay inside the declared static surface set (zero script-path literals, zero `shell: true`, fixed argv) | TC-NOSHELL-001, TC-SYNCTAIL-009 |
| NFR-11 | Closeout safety: 0 removals of an unmerged lane's worktree, 0 removals of another lane's worktree, 0 silent log loss, the predicate evaluated on the closed-out lane's post-sweep state | TC-LANECLOSE-001/002/003 |
| NFR-12 | Deterministic refusal set: every refusal in spec §8.1 is a declared row with its exit and remediation; no `fallback.internal`; no new result token or derivation arm | TC-ERRTABLE-001, TC-SYNCTAIL-008 (grammar refusals use delivered identities), TC-MULTIREPO-003 (the delivered input row) |

## 4. Test Types and Layers

Per `.ai/rules/testing-strategy.md`. All suites are `bun:test` under `tests/**/*.test.ts`; every fixture is named `*.ts`, never `*.test.ts`.

| Layer | Framework / location | Role in this plan |
|-------|----------------------|-------------------|
| Unit / domain | `bun:test`, `tests/behaviour/*lease*.test.ts` and `tests/structure/*contract*.test.ts` | The lease fold and identity, the budget arithmetic as a pure predicate, the `behind` comparison-base rule as a pure function, DM-1/DM-3/DM-6 contract pins |
| Behaviour / integration (real command path) | `bun:test`, `tests/behaviour/dispatch-*.test.ts`, `tests/behaviour/queue-*.test.ts`, `tests/behaviour/closeout-*.test.ts` | The admission matrix, the two-worktree fixtures, the sync tail and its refusals, the `sync` command contract, the per-lane closeout fixture, the multi-repository refusal, the lockstep regression - all through the composed production program with injected seams |
| Conformance | `bun:test`, `tests/conformance/dispatch/*.test.ts` | Registry-proven admission rows (`TC-ADMIT-001..006` extended), the operator `behind` surface over a counted store, the zero-posture sweep, the sync-tail rows over the parity harness |
| Real-git suite | `bun:test`, `tests/behaviour/dispatch-sync-real-git.test.ts` over `tests/fixtures/dispatch/parity/temp-repo.ts` | The fetch and merge argv proven by git itself against temporary repositories, with a local bare repository as the fetch remote (a filesystem path, never a URL) - the only layer that proves the argv is one git accepts |
| Structure / contract pins | `bun:test`, `tests/structure/*.test.ts`, `tests/checks/*.test.ts` | Closed vocabularies (record and answer outcome sets, cause set, refusal rows), additive-only pins, the prompt-required count and its inventories, the doc-conformance phrase table, reference-page parity, the no-shell static scan, the changeset invariant |
| Golden | `bun:test`, `tests/golden/*.test.ts` | `dispatch status`, `lanes list/show` and `board` byte stability when `behind` is absent, plus one additive snapshot when it is present; deliberate regeneration only |
| Static invariant (script) | `scripts/checks/no-shell-dispatch.ts` via `pnpm check:no-shell`; `scripts/checks/prompt-conformance.ts` via `pnpm check:prompt`; `scripts/checks/help-guide-coverage.ts` via `pnpm check:help` | NFR-10's home, the prompt-conformance rule set over the edited `pm.md` and the built lifecycle prompt, and the coverage matrix |
| Manual / content checks | Testing-strategy docs layer (traceability review, markdown/link review, YAML syntax) | TC-DOCCHECK-001: the reconciled pages, `TDR-0080`'s state, and the "no silent drift" reading |
| Aggregate gate | `pnpm check` | Final verification; evidence recorded with `TMPDIR=$PWD/tmp/tmpdir` |

Fixture strategy, applicable to every automated layer: the lease, lane, sync and push families are seeded through the delivered record builders; the store is the delivered temporary state root wrapped in `countStore`; the clock is an injected instant so every `recordedAt`, `heartbeatAgeMs` and `earliestTakeoverAt` is deterministic; the dispatch `delay` is the fence latch from `tests/fixtures/dispatch/parity/interleave.ts`, so concurrency is deterministic by hand-off and never by scheduler luck or a sleep; the child runner records argv, count and order; the provider transports (the CI check-run read) record their requests. **No act under test starts a real child process except in `TC-SYNCTAIL-009`, `TC-SYNCTAIL-004` and the two-worktree fixtures of `TC-LANECAP-002` and `TC-LANECAP-003`**, where git (and, in `TC-SYNCTAIL-004`, the delivered gate script) is the point: linked worktrees and a temporary clone are built by the delivered sibling seam, a local bare repository is the only "remote" (a path), and the gate script is run as-is against temporary repositories. No case opens a network connection, reads a real remote, or asserts a wall-clock duration.

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Type | Level | Priority | AC Coverage |
|-------|-------|------|-------|----------|-------------|
| TC-LANELEASE-001 | The lane lease is a `worktree`-scope lease under a per-lane key; cap 1 folds one lease per repository | Happy Path | behaviour + structure | High | AC-F1-1, DM-1, NFR-1 |
| TC-LANELEASE-002 | The per-lane fold: two lanes coexist, a duplicate acquisition fails closed, terminal records are lane-scoped | Corner Case | behaviour + unit | High | AC-F1-2, AC-F9-1, DM-1, NFR-9 |
| TC-LANELEASE-003 | The claim's read posture: one verified snapshot, delivered classification, in-memory repository filter | Corner Case | behaviour (counted store) | High | AC-F1-1, AC-F9-1, DM-1, NFR-2 |
| TC-LANECAP-001 | **Ticket AC-1 pin**: cap 1 refuses a second work item with the delivered `queue.lease-conflict`, byte for byte | Regression | behaviour + conformance | High | AC-F1-1, F-2, DM-11, NFR-1 |
| TC-LANECAP-002 | **Ticket AC-1 fixture**: cap 2 admits two lanes in two worktrees, main checkout on the base branch | Happy Path | behaviour (real git worktrees) | High | AC-F1-2, F-1, F-2, DM-1 |
| TC-LANECAP-003 | **Ticket AC-2 fixture**: a second dispatch of a live work item from another worktree refuses `queue.single-flight` naming the holder | Negative | behaviour (real git worktrees) | High | AC-F1-3, F-9, NFR-2 |
| TC-LANECAP-004 | A live `repo-exclusive` lease fills every slot, even at cap 2 (NG-7) | Edge Case | behaviour + conformance | High | AC-F1-1, AC-F9-1, NG-7 |
| TC-LANECAP-005 | Atomic admission: the deterministic two-invocation interleaving admits nothing past the cap | Corner Case | behaviour (fence latch) | High | AC-F1-2, NFR-3 |
| TC-LANECAP-006 | Every admission refusal is pre-session; capacity text appears only above cap 1 | Negative | behaviour + conformance | High | AC-F1-1, AC-F1-2, DM-11, NFR-2, NFR-12 |
| TC-LANEBUDGET-001 | **Ticket AC-4 fixture (budget)**: a positive floor with no declared balance refuses `queue.budget-unmet`, fail closed | Negative | behaviour | High | AC-F3-1, DM-3, DM-11 |
| TC-LANEBUDGET-002 | The floor arithmetic boundary: below `floor × (live + 1)` refused, at the total admitted | Edge Case | behaviour + unit | High | AC-F3-1, DM-3 |
| TC-LANEBUDGET-003 | A zero floor always funds the lane | Happy Path | behaviour | Medium | AC-F3-1 |
| TC-LANEBUDGET-004 | The four `lane.*` keys validate and default as declared | Negative | behaviour + structure + checks | High | AC-F3-1, DM-2, DM-3, DM-10 |
| TC-LANEBUDGET-005 | Nothing reads `spend` on the admission path | Corner Case | behaviour + structure | High | AC-F3-1, NG-2 |
| TC-SYNCFACT-001 | The `dispatch.lane-sync` record is bounded, identifier-only, append-only and validated | Corner Case | behaviour + contract | High | AC-F5-1, DM-4, NFR-8 |
| TC-SYNCFACT-002 | **Ticket AC-4 fixture (sync)**: a consumed iteration in **any** record of the lane's family refuses the second lane with `queue.sync-budget-exhausted` (including `synced` then a later `up-to-date`) | Negative | behaviour + conformance | High | AC-F4-1, DM-4, NFR-2 |
| TC-SYNCFACT-003 | The three no-consumption arms: no record, an unreadable family, and an answer-only refusal | Edge Case | behaviour + conformance | High | AC-F4-1, NFR-9 |
| TC-SYNCFACT-004 | Two vocabularies: four record outcomes, five answers, a fold that draws only from a record, and a pre-act budget refusal with zero acts | Corner Case | behaviour + contract | High | AC-F4-1, AC-F5-1, DM-4, DM-5, NFR-5, NFR-8 |
| TC-SYNCTAIL-001 | **Ticket AC-3 no-regression arm**: up to date adds no merge, no gate run and no pre-PR CI read | Regression | behaviour | High | AC-F5-3, NFR-1, NFR-4 |
| TC-SYNCTAIL-002 | **Ticket AC-3 fixture**: behind - fetch, append-only merge, record, gate, synced-head push, CI green, pull request on that head | Happy Path | behaviour (injected transport) | High | AC-F5-1, DM-4, NFR-4 |
| TC-SYNCTAIL-003 | The conflicted merge: paths named, merge aborted, no commit left, no pull request | Negative | behaviour | High | AC-F5-2, DM-4, NFR-5 |
| TC-SYNCTAIL-004 | The post-sync gate's `FAIL` and unresolved `ERROR`: a lane-run verdict stops the tail with the gate's own words, and the typed stack runs no gate | Negative | real gate behaviour + structure | High | AC-F5-2, NFR-4 |
| TC-SYNCTAIL-005 | A refused synced-head push stops the tail, claims no mergeability and creates no pull request | Negative | behaviour | High | AC-F5-2, NG-5 |
| TC-SYNCTAIL-006 | CI red, pending at the bound, and unknown at the bound each stop the tail naming the observed verdict | Negative | behaviour (injected clock) | High | AC-F5-2, DM-10 |
| TC-SYNCTAIL-007 | The post-final `sync <ref> --check`: no fetch, no merge, no record; behind again is named, never claimed mergeable; with no recorded base it answers `failed`/`unclassified` and the tail skips the re-check | Corner Case | behaviour | High | AC-F5-1, F-5 |
| TC-SYNCTAIL-008 | The `sync` command contract: grammar, both answer forms, exits, bounds and redaction | Contract | behaviour + structure | High | AC-F5-1, API-1, NFR-7 |
| TC-SYNCTAIL-009 | **Real-git arm**: the fetch and merge argv are ones git accepts; the sync is a merge, never a rebase | Happy Path + Negative | real-git behaviour | High | AC-F5-1, NFR-4, NFR-10 |
| TC-SYNCTAIL-010 | The tail's bounds: one fetch, one merge, one lane-run gate, two pushes, one CI window, one attempt each | Corner Case | behaviour | High | AC-F5-1, AC-F5-2, AC-F5-3, NFR-4, NFR-5 |
| TC-SYNCTAIL-011 | The ordered `pr_creation` tail is pinned on both product surfaces, with a planted inversion that must fail; the GH-416 evidence-push pin is re-keyed, never relaxed | Contract | structure + doc-conformance | High | AC-F5-1, AC-F5-2, DEC-5 |
| TC-BEHIND-001 | **Ticket AC-5 fixture**: `behind` is present on all three surfaces when computable | Happy Path | conformance + golden | High | AC-F6-1, DM-6, DM-7 |
| TC-BEHIND-002 | Absence is byte-identical on all three surfaces | Regression | conformance + golden | High | AC-F6-1, DM-7, NFR-7 |
| TC-BEHIND-003 | The read posture: at most two bounded local reads per lane, zero network, fence, append or delete | Corner Case | conformance | High | AC-F6-1, DM-7, NFR-6, NFR-8 |
| TC-BEHIND-004 | The comparison-base preference: the newest lane-sync `baseHead`, then the lane record's `baseRef` | Edge Case | behaviour + unit | High | AC-F6-1, DM-6, DM-7 |
| TC-LANECLOSE-001 | **Ticket AC-6 fixture**: closeout of lane A among two live lanes removes only A's worktree, after A's own merge and sweep | Happy Path | behaviour | High | AC-F7-1, DM-8, NFR-11 |
| TC-LANECLOSE-002 | An unmerged, missing or foreign worktree is refused without removing anything | Negative | behaviour | High | AC-F7-1, DM-8, NFR-11 |
| TC-LANECLOSE-003 | The ordering is load-bearing (mutants) and the deferred branch deletion is lane-scoped | Canary | checks (mutation) + behaviour | High | AC-F7-1, NFR-11 |
| TC-MULTIREPO-001 | **The amendment fixture**: a two-member plan refuses `dispatch.multi-repository-unsupported` before the claim | Negative | behaviour | High | AC-F8-1, DM-9, DM-11 |
| TC-MULTIREPO-002 | An absent, unreadable, unparseable or member-less plan leaves today's path byte-identical | Regression | behaviour | High | AC-F8-1, DM-9 |
| TC-MULTIREPO-003 | A member ref keeps the delivered grammar refusal; a one-member plan is not refused by this rule | Edge Case | behaviour | High | AC-F8-1, DM-9, NFR-12 |
| TC-LOCKSTEP-001 | **Lockstep regression**: every delivered cap-1 lease, takeover, release, park, renewal and `leaseHolder` outcome equals today | Regression | behaviour + conformance | High | AC-F9-1, AC-F1-1, AC-F1-3, NFR-1, NFR-9 |
| TC-LOCKSTEP-002 | Readiness (`repo-free`) and precedence: slot arithmetic at cap 1 and cap 2 | Regression | behaviour + unit | High | AC-F9-1, NFR-1 |
| TC-LOCKSTEP-003 | Read counts and posture at admission and on the three queries, at both caps | Corner Case | behaviour (counted store) | High | AC-F9-1, NFR-2, NFR-6 |
| TC-PROMPTSURF-001 | `sync` is the thirtieth prompt-required command, composed, helped, paged and inventoried | Regression | structure + checks | High | AC-F9-2, API-1 |
| TC-PROMPTSURF-002 | Every pinned prompt-required count and tail moves in one change, and nothing else does | Regression | structure + checks | High | AC-F9-2 |
| TC-DOCCHECK-001 | The reconciled pages and `TDR-0080` state the change, and nothing silently drifts | Manual | docs content check | High | AC-F9-2 |
| TC-ERRTABLE-001 | Three new rows with their projections; `queue.lease-conflict` unchanged; no new token, arm, source or field | Regression | checks + contract | High | DM-11, NFR-12, AC-F1-1, AC-F3-1, AC-F4-1, AC-F8-1 |
| TC-NOSHELL-001 | The no-shell invariant covers the sync fetch, merge and both pushes | Corner Case | static + behaviour | High | AC-F5-1, NFR-10, NG-5 |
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
4. Assert the refusal precedes the claim: the claim port records zero invocations for this dispatch.
5. Repeat at `lane.max-concurrent-lanes: 1`; assert the same identity and the same `detail.holder`, so single flight is a property of the work item at every cap.

**Expected Outcome**:

- A work item with a live lane is a single flight across the worktrees of one clone, and the refusal names the holder (spec Flow 3, AC-F1-3).

#### TC-LANECAP-004 - A live `repo-exclusive` lease fills every slot, even at cap 2

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-9, AC-F1-1, AC-F9-1, NG-7, DM-1
**Test Type(s)**: Integration (real command path), conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-lane-cap.test.ts` (new) + `tests/conformance/dispatch/dispatch-parity-admission.test.ts` (Existing - Update: one row); the claim in `packages/core/src/app/queue.ts`
**Tags**: @backend, @api

**Preconditions**:

- A live `repo-exclusive` lease in repository R acquired through the operator `queue claim` (holder `operator`), heartbeating at the injected instant; `lane.max-concurrent-lanes: 2`; two other queue entries A and B in R.

**Steps**:

1. Dispatch A; assert `queue.lease-conflict` at exit 1 with the delivered detail naming the operator holder, and assert the detail carries no `cap:`/`live:` explanation that would imply a free slot.
2. Dispatch B; assert the same refusal and the same detail (the `repo-exclusive` lease fills **every** slot, so the cap value is irrelevant).
3. Dispatch the operator's own work item through the dispatch family; assert `queue.single-flight` naming the operator holder (the same predicate as TC-LANECAP-003).
4. Release the operator lease through the delivered release path; assert A is then admitted at cap 2 and B after it (two lanes, the cap allows).
5. Assert the operator `queue claim` path's own behaviour is unchanged: it still claims `repo-exclusive`, still refuses a live other-ref lease with the delivered conflict, and still renews only its own same-ref lease.

**Expected Outcome**:

- A `repo-exclusive` lease means one lane per repository for the operator and daemon paths, and it blocks any dispatch lane regardless of the cap (spec F-2 step 2, NG-7, RSK-1).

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
**Related IDs**: F-2, AC-F1-1, AC-F1-2, DM-11, NFR-2, NFR-12, §21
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
4. **Capacity text**: at cap 1 assert the `queue.lease-conflict` detail contains no `cap:`/`live:`; at cap 3 with two live lanes assert the detail is the delivered four fields **followed by** `cap:3; live:2`, and that the identity, exit, category, summary and remediation are unchanged in both arms.
5. Assert no refusal case appends a partial record and no case leaves a worktree, a branch or a session behind, so a refused dispatch is observationally absent from the store and the clone.
6. Assert none of the four is a `fallback.internal` and each maps to its declared error-table projection (the full row assertions live in TC-ERRTABLE-001).

**Expected Outcome**:

- Refusals are pre-session and silent in the store; capacity facts appear only when the cap exceeds 1, so cap-1 consumers see today's bytes (spec F-2, DM-11, §8.1 "Admission refusals").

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
- The valid control arms: cap `1` and `3`; floor `0` and `7`; balance absent and `0`; CI wait `0`, `1` and `900000`.

**Steps**:

1. For each invalid value, assert `config.value.invalid` naming **the key** (not a generic message), the delivered config exit, and that no dispatch proceeds on a silently defaulted value.
2. Assert the shipped defaults: cap `1`, floor `0`, balance absent, CI wait `900000`; assert each default is declared once in the defaults layer with its declared origin.
3. Assert `lane.ci-wait: 0` is **valid** (one read and report the observed verdict) and is the only zero accepted of the four.
4. Assert the four keys are additive: a configuration without them resolves exactly today's lane settings, and the existing lane keys (`liveness-interval`, `restart-budget`, `worktree-root`, `disable-worktrees`, `disable-peak-pausing`) keep their values and origins.
5. Assert no new configuration identity was added to the error table (validation reuses `config.value.invalid`), and that the key spellings match the spec (`max-concurrent-lanes`, `min-paid-balance-per-lane`, `paid-balance`, `ci-wait`) with no "project" substring.

**Expected Outcome**:

- The four keys validate at their own key and land inert; an invalid value never silently falls back (spec DM-2, DM-3, DM-10).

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

- One record per outcome produced by a real `sync <ref>` invocation on each arm: `up-to-date`, `synced`, `conflicted`, `failed`.
- Boundary fixtures: the longest full-hex SHA form, a maximum-length branch name, a maximum-length base ref, a verbose child stderr carrying a URL with user info and a token-shaped fragment, a 60-path conflict list.

**Steps**:

1. Read the records back through the store; assert the exact member set of spec Appendix D: `schema` (exactly `delivery.dispatch.lane-sync.v1`), `ref`, `repository`, `branch`, `baseRef`, `baseHead`, `headBefore`, `outcome`, `recordedAt`, plus `headAfter` iff `synced`, `paths` iff `conflicted`, `cause` iff `failed`, `iteration` iff consumed, `attemptId`/`sessionId` when the lane record was readable.
2. Assert the whole serialized payload is <= 512 UTF-8 bytes in every arm, measured on the stored bytes.
3. Assert every member is single-line and identifier-shaped: refs and SHAs full-hex or the declared identifier shape, `outcome` in the four-value set, `cause` in the reused closed set (`remote-unavailable | auth-rejected | spawn-failed | timed-out | unclassified`), `paths` bounded and sorted, `recordedAt` an ISO instant.
4. Assert the forbidden content is structurally absent: no stderr, remote URL, diff, prompt, transcript, credential or provider payload - including the arm where the child returned a URL and a token-shaped fragment (the seam classifies it away).
5. Assert one append per act and append-only history: two invocations produce two records under `dispatch.lane-syncs:<ref>`, the newest is the fact, and no earlier record is rewritten or deleted. Assert the key is per work item, so two refs never share a family entry.
6. **Validator refusals**: append each malformed record through the delivered append path and assert each is refused as `state.write.failed` with no record landing - (a) a fifth outcome token; (b) `headAfter` on `up-to-date`; (c) `paths` on `synced`; (d) `cause` on `conflicted`; (e) a short or non-hex `baseHead`; (f) a payload over 512 bytes. Assert the well-formed record is accepted in the same run, so the refusals are not the validator rejecting everything.
7. Assert the attempt/session binding uses the newest readable `dispatch.lane` record and is absent (not null, not an empty string) when no lane record is readable.

**Expected Outcome**:

- The record is a bounded, append-only, identifier-only fact with one closed outcome vocabulary and honest presence rules; no child text can reach it (spec §8.2, Appendix D, NFR-8).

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
2. **Any record in the family decides it (I-13)**: repeat with the mixed-family fixture (a `synced` record at iteration 1, then a later `up-to-date` record with no `iteration`) and assert B is still refused with `queue.sync-budget-exhausted`, naming the lane's spent iteration. Assert the verdict is drawn from the family as a whole, not from the newest record: a newest-only read would have admitted B and enabled a second merge, and that difference is the property this arm exists to catch. Assert also that the earlier record is not rewritten, deleted or superseded by the later one (append-only, latest-wins for state, any-record for consumption).
3. Assert the refusal is decided after the cap and budget verdicts allow the lane (the order of spec Appendix B): with a cap that refuses, the identity is `queue.lease-conflict`, not this one; with a floor that refuses, it is `queue.budget-unmet`.
4. Assert **at most one** bounded lane-sync family read for the admission (measured on the counted store), and that a repository with two live lanes still costs one read, not one per lane - the any-record rule costs no extra read, because the one family read already returns the whole history.
5. Assert zero appends (lease, lane, attempt, sync record, event) and zero spawns.
6. Assert the refusal is not retryable-by-waiting in the message: its remediation names the consumed iteration and the lane, not a wait.

**Expected Outcome**:

- A live lane whose family records a consumed iteration - in any record, not only the newest - refuses a further lane by name, after one bounded read, appending nothing (spec F-4 "The admission read", AC-F4-1, I-13).

#### TC-SYNCFACT-003 - The three no-consumption arms

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-1, NFR-9, DM-4
**Test Type(s)**: Integration + conformance
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-lane-sync-admission.test.ts` (new)
**Tags**: @backend

**Preconditions**:

- Arm A: a live lane A with no `dispatch.lane-sync` record at all (a pre-change store).
- Arm B: a live lane A whose sync family is unreadable or torn.
- Arm C: a live lane A whose only sync invocation answered the answer-only `sync-budget-exhausted` (so no record exists).
- Arm D: a live lane A whose family holds **only** an `up-to-date` record, with no `iteration` member - no consumed record anywhere in the family (the mixed `synced`-then-`up-to-date` family, which refuses, is TC-SYNCFACT-002 step 2).
- Cap 2, floor 0 in every arm.

**Steps**:

1. Dispatch B in each arm; assert it is admitted with a claimed lease and starts, in every arm.
2. Assert the unreadable-family arm contributes nothing and fabricates nothing: no `queue.sync-budget-exhausted`, no `state.*` surfaced as a queue refusal, and the admission proceeds (spec F-4: "An unreadable family contributes nothing and never fabricates a consumption").
3. Assert arm C's refusal left no record anywhere in the family (the answer-only rule is asserted again at the admission boundary, not only at the command): the family is empty, and admission reads one bounded family and finds none.
4. Assert arm D's `up-to-date` record consumes nothing (`iteration` absent) and therefore refuses nothing, and that the any-record rule reads the whole family for it: an `up-to-date`-only family is an honest zero, while the mixed family of TC-SYNCFACT-002 step 2 is not (I-13).
5. Assert each arm performed exactly one bounded family read and appended nothing extra.
6. Assert the classification of an unreadable family is the delivered behaviour for a pre-change store, not a new arm: no new read class and no new identity appear.

**Expected Outcome**:

- Only a **recorded** consumed iteration - in any record of the family - refuses a lane; absence, an `up-to-date`-only family and unreadability are honest zeros (spec F-4, NFR-9, I-13).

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
- For the pre-act arm: a recording fetch/merge/push transport that fails loudly if invoked, a counted store, and a lane whose family already records `iteration: 1`.

**Steps**:

1. **The vocabulary pin**: assert the record set is exactly `up-to-date | synced | conflicted | failed` (four) and the answer set is exactly those four plus `sync-budget-exhausted` (five); assert a sixth answer token or a fifth record token fails by name.
2. **The answer-only refusal, pre-act (I-15)**: drive a second merging `sync` on a lane whose iteration is spent; assert the answer is `sync-budget-exhausted`, exit `1`, `recorded: false`, no `recordedAt`, and that **no** record was appended; assert the answer carries the lane and the spent iteration; assert the budget was consulted **before any act** - a recording transport proves **zero** fetch, **zero** merge and **zero** push calls, the read is one bounded family read of the lane's own history, and nothing was folded; assert `--check` remains available on the same lane and answers per `TC-SYNCTAIL-007`.
3. **The fold draws only from a record**: classify an attempt after the refusal and assert the attempt carries **zero** `sync:` references (nothing to fold); then classify after a recorded `conflicted` and assert exactly one `sync:conflicted` plus `sync-cause:<cause>` when `failed`, in the reserved block.
4. Assert the fold set is the four record outcomes: `sync:up-to-date`, `sync:synced`, `sync:conflicted`, `sync:failed`, each with the cause form only on `failed`; assert `sync:sync-budget-exhausted` cannot exist.
5. **Reservation**: fill the evidence slice to `DISPATCH_MAX_EVIDENCE_REFS` (16) with ordinary references, fold a `failed` sync, and assert the two sync references survive while ordinary references are cut; assert the reserved block grew by at most two over the delivered reservation and the post-change maximum is at most nine of sixteen (five delivered + two lane-push + at most two sync).
6. **Closure**: assert no new result token, derivation arm, corroboration source, comparison reason or attempt-record field exists (the closure pins), and that the two command-versus-admission subjects are distinguishable: the command's answer-only refusal and the admission identity `queue.sync-budget-exhausted` are different surfaces with the same word, and neither is a record outcome.

**Expected Outcome**:

- One word, two subjects, two surfaces; the written vocabulary is four values, the answered vocabulary five, and only records fold (spec §8.1 "Two `sync` vocabularies", DM-5, Appendix D, NFR-5).

#### TC-SYNCTAIL-001 - Ticket AC-3 no-regression arm: up to date adds no merge, no gate run and no pre-PR CI read

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-3, NFR-1, NFR-4, DEC-5
**Test Type(s)**: Integration (real command path over injected transports)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-tail.test.ts` (new); the tail instruction on `.opencode/agent/pm.md` and `packages/core/src/domain/dispatch-prompt.ts`; the command in `packages/cli/src/production.ts`
**Tags**: @backend, @api

**Preconditions**:

- A lane whose head already contains the fetched base head; an injected fetch transport that reports a base head contained in the lane head, recording its argv; a recording push transport; a recording `github-check-runs` transport; an injected clock and a recording child runner (there is **no** gate port: the gate is a lane-run act, TP-R7).
- A readable lane record with `attemptId`/`sessionId` and `baseRef`.

**Steps**:

1. Run `sync <ref>`; assert the answer is `up-to-date`, exit `0`, `recorded: true` with `recordedAt`, **no** `iteration`, **no** `headAfter`, **no** `paths`, **no** `cause` (TP-R1: an invocation that fetched writes one record, and `up-to-date` consumes no iteration).
2. Assert exactly one fetch and zero merges: the merge port recorded no invocation, and the child runner's argv list contains no `merge` and no `rebase`.
3. Assert zero post-sync gate invocations and zero `github-check-runs` reads: the head did not move, so the ordered instruction runs no gate, and the tail added no CI read (TP-R7).
4. Assert zero pushes from the sync itself (the tail's `push <ref>` steps are asserted in their delivered positions below).
5. Assert the delivered GH-416 tail is unchanged around it: PR note -> `phase complete <ref> pr_creation` -> `push <ref>` -> final message -> STOP, each present in its delivered position, with the final message naming the sync outcome (`up-to-date`) beside the URL and the push verdict.
6. Assert no `pr-open` payload or outcome changed: the delivered envelope members are byte-identical to the branch point, and the `pr-open` token still derives from the artifact fact.

**Expected Outcome**:

- An up-to-date lane changes nothing but adds the honest `up-to-date` line to the report; the delivered tail and `pr-open` outcome are otherwise untouched (AC-F5-3, NFR-1).

#### TC-SYNCTAIL-002 - Ticket AC-3 fixture: behind - fetch, append-only merge, record, gate, synced-head push, CI green, pull request on that head

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, DM-4, DM-5, DM-10, NFR-4, G-4
**Test Type(s)**: Integration (fixture over injected transports)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-tail.test.ts` (new); the sync operation in `packages/adapters/src/git/merge.ts`; the push seam in `packages/adapters/src/git/push.ts`; the CI read behind `packages/core/src/contracts/verify-gates.ts`
**Tags**: @backend, @api

**Preconditions**:

- A lane whose head does **not** contain the fetched base head; the base branch configured as `branch.<branch>.remote` -> a named remote, with `origin` as the fallback arm.
- Injected: the fetch transport (reports a full-hex base head and records argv), the merge transport (records argv, moves the head from `headBefore` to `headAfter`), the push transport (records argv and returns accepted), the `github-check-runs` transport (returns a green conclusion), the clock, and the recording child runner. There is **no gate port**: the post-sync gate is a lane-run act over the delivered script, never a typed seam (TP-R7).
- A readable lane record with `attemptId`/`sessionId`.

**Steps**:

1. Run `sync <ref>`; assert the answer is `synced`, exit `0`, `iteration: 1`, `headBefore` and `headAfter` both full-hex and different, `baseHead` equal to the fetched head, `recorded: true`.
2. Assert **exactly one** fetch, with argv `fetch --no-tags <remote> <base>` resolved from the local configuration, one attempt, and no second fetch anywhere in the tail.
3. Assert **exactly one** merge, append-only: argv names the fetched base head, and the argv contains no `rebase`, no `refresh` and no force-capable flag. Assert the resulting commit has two parents (the lane's previous head first) and a merge subject.
4. Assert the record's members: `outcome: synced`, `iteration: 1`, `baseHead`, `headBefore`, `headAfter`, `attemptId`/`sessionId`, and no `paths`, no `cause`.
5. Assert the head moved, and assert the tail's **ordered instruction** runs the delivered commit-range gate over the new range (`./scripts/lint-commit-range.sh --base <base>`) as a **lane-run act** and not as a typed port: the observed `PASS` verdict is the fact that continues the tail, and `SKIP` does the same with the skip recorded as delivered (TP-R7). Assert the typed stack itself ran no gate - zero child-runner invocations naming the gate script and no script-path literal in the dispatch flow (the no-shell first rule) - and cross-reference the gate's own verdict behaviour (`TC-SYNCTAIL-009` step 6 for `PASS`/`SKIP`, `TC-SYNCTAIL-004` for `FAIL`/`ERROR`) and the ordered-instruction pin (`TC-SYNCTAIL-011`).
6. Assert the synced head was pushed through the delivered `push <ref>`: one non-force act, `HEAD:refs/heads/<branch>`, and one `dispatch.lane-push` record.
7. Assert the CI read happened once, on the pushed head, within `lane.ci-wait`, and returned green.
8. Assert the pull request was created only on that head: the head the tail hands the PR step equals the pushed head, and the phase completion and the final `push <ref>` follow (GH-416 order).
9. Assert the final message names the URL, the push verdict, the sync outcome (`synced`) and the CI verdict.

**Expected Outcome**:

- A behind lane reaches a pull request only after the base is merged in, the gate passes on the new range, the synced head is on the remote, and CI is green on it - the ticket's AC-3 fixture (spec Flow 4, Appendix C, AC-F5-1).

**Notes / Clarifications**:

- The merge's parent count and subject are asserted on the injected merge result's recorded head, and proven by real git in TC-SYNCTAIL-009; this case keeps the transport injected for determinism and covers the ordering and the recorded facts.

#### TC-SYNCTAIL-003 - The conflicted merge: paths named, merge aborted, no commit left, no pull request

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-2, DM-4, NFR-5, RSK-4
**Test Type(s)**: Integration (injected conflict), plus the delivered conflicted-path read
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-tail-refusals.test.ts` (new); the conflicted-path read and abort in `packages/adapters/src/git/merge.ts` (the delivered `refresh` discipline, reused)
**Tags**: @backend

**Preconditions**:

- A behind lane whose merge conflicts on two named paths; the merge transport returns the conflict with the paths and then the abort result; the recording push and CI transports (which must record zero invocations).

**Steps**:

1. Run `sync <ref>`; assert the answer is `conflicted`, exit `1`, `paths` present, bounded and sorted, and no top-level error identity (the data-bearing lifecycle-refusal shape).
2. Assert the merge was aborted: the abort argv is recorded, and the lane head is unchanged (`headBefore` equals the head after the abort), with no merge commit left and no conflicted index entry.
3. Assert the record: `outcome: conflicted`, `paths` present, no `headAfter`, no `iteration`, and the record landed once.
4. Assert the tail stopped: no gate act (the ordered instruction runs the gate only when the head moved, so zero gate invocations), zero pushes, zero CI reads, and no pull request.
5. Assert the final message names the conflict and the affected paths and never claims a mergeable pull request; assert the delivered merge-time `merge.sync-required` remains untouched as the backstop (the merge path's refusal is unchanged).
6. Assert a re-run of `sync` after the abort re-fetches and re-tests (one fetch), and still refuses if the conflict persists, with no iteration consumed. Per TP-R1 the second invocation **fetched**, so it appends its **own** `conflicted` record: the family then holds two `conflicted` records under `dispatch.lane-syncs:<ref>`, append-only and latest-wins, neither carrying an `iteration`. Only the answer-only `sync-budget-exhausted` refusal appends nothing, because it performs no act at all (I-14, I-15).

**Expected Outcome**:

- A conflicted sync is named with its paths, leaves no half-merge, consumes no iteration and creates no pull request (spec Flow 5, AC-F5-2, RSK-4).

#### TC-SYNCTAIL-004 - The post-sync gate's `FAIL` and unresolved `ERROR`: a lane-run verdict stops the tail with the gate's own words

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-2, NFR-4, NFR-10, RSK-4
**Test Type(s)**: Integration (the delivered gate script against temporary repositories) + structure (the no-typed-gate pin and the ordered instruction)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-gate-verdicts.test.ts` (new: the delivered script's `FAIL` and `ERROR` cells) over `tests/fixtures/dispatch/parity/temp-repo.ts`; the no-typed-gate pin over the dispatch-flow modules (the same surface set `scripts/checks/no-shell-dispatch.ts` declares); the ordered instruction pinned in `tests/checks/dispatch-sync-tail-surfaces.test.ts` (`TC-SYNCTAIL-011`)
**Tags**: @backend, @git

**Preconditions**:

- Two arms, each in its own temporary repository: arm A a range whose commits violate the repository's conventional configuration (so the gate returns `FAIL`); arm B a temporary repository with no commitlint configuration to mirror (so the gate cannot verify and returns `ERROR`).
- A successful sync that moved the head in each arm's lane fixture (the merge transport reports `synced`, `iteration: 1`); recording push and CI transports.
- No gate port: the gate is a lane-run act, and the typed stack performs none (TP-R7).

**Steps**:

1. Arm A: run the delivered `./scripts/lint-commit-range.sh --base <base>` against the temporary repository; assert the verdict is `FAIL` and that the offending commit subject is named.
2. Arm B: run the same script against the temporary repository with no commitlint configuration; assert the verdict is `ERROR` (cannot verify) and that it is never reported as a pass.
3. Assert the four verdict values are the delivered script's own closed set, that this case adds no verdict and re-derives no rule, and that `PASS`/`SKIP` are proven by `TC-SYNCTAIL-009` step 6 - the four cells are covered across the two cases and nowhere duplicated.
4. Assert no typed gate act exists: `sync <ref>` runs no gate (zero child-runner invocations naming `scripts/lint-commit-range.sh`) and no dispatch-flow module carries a script-path literal, which is the static no-shell invariant's first rule (NFR-10). A typed gate port is declared drift, not an assertion of this plan.
5. Assert the ordered instruction's refusal rule for these two verdicts: `FAIL` and an unresolved `ERROR` each stop the tail with the gate's own verdict named and **no pull request**, while `PASS` and `SKIP` continue - asserted as the same prohibition fragment `TC-SYNCTAIL-011` step 3 pins, referenced rather than duplicated.
6. Assert the sync record for both arms remains `outcome: synced` with `iteration: 1` - the gate verdict is the tail's next step, not a sync outcome (TP-R3) - and that no additional record kind or field was invented to carry it.
7. Assert the gate runs once per arm over the new range with `--base <base>`, and that an arm which stopped performed no retry (one script invocation), with the branch left on the remote at the synced head (a pushed head is a fact; the refusal is about the pull request).
8. Assert the merge-subject rule is what makes the `PASS` arm reachable: re-run the delivered gate script against a temporary repository whose range ends with a conventional merge commit and assert the verdict is `PASS` or `SKIP` (the delivered conventional configuration ignores merge subjects; shared with `TC-SYNCTAIL-009` step 6).

**Expected Outcome**:

- A failed or unverifiable gate stops the tail with the gate's own words and no pull request is created on a range the gate rejected, while the typed stack is proven to carry no gate act at all (AC-F5-2, NFR-10, spec Appendix C step 2, TP-R7).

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

#### TC-SYNCTAIL-006 - CI red, pending at the bound, and unknown at the bound

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-2, DM-10, RSK-6
**Test Type(s)**: Integration (injected clock and check-run transport)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-tail-refusals.test.ts` (new); the `github-check-runs` source behind `packages/core/src/contracts/verify-gates.ts`
**Tags**: @backend, @api

**Preconditions**:

- Three arms after a successful sync, the gate's observed `PASS` (a lane-run act, TP-R7) and the push: arm A a definitive red conclusion; arm B still pending when the injected clock reaches `lane.ci-wait`; arm C an unknown/unreadable conclusion at the bound.
- `lane.ci-wait` injected at a small bound in arms B and C, and at `0` in a fourth arm (one read and report, per DM-10).

**Steps**:

1. Arm A: assert the tail stops naming the red verdict, zero further reads, no pull request, and the final message names the red CI.
2. Arm B: assert the read window ends at the injected bound (the clock advanced by exactly the bound), the observed verdict is named `pending`, no pull request, and no retry beyond the bound.
3. Arm C: assert the verdict is named `unknown` at the bound, no pull request, and that an unreadable CI is never treated as green or as a pass.
4. The `lane.ci-wait: 0` arm: assert exactly one read and the observed verdict reported, with no wait and no second read.
5. Assert in every arm exactly one read window and that the pull request step is never reached; assert the sync and push records are unchanged.
6. Assert the green control (TC-SYNCTAIL-002 step 7) is the only arm that proceeds, so the case is not vacuous.

**Expected Outcome**:

- Only a confirmed green head proceeds to a pull request; red, pending at the bound and unknown at the bound are named as observed (AC-F5-2, RSK-6, DM-10).

#### TC-SYNCTAIL-007 - The post-final `sync <ref> --check`

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, RSK-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-tail.test.ts` (new) (the tail's last step) and the command contract in TC-SYNCTAIL-008
**Tags**: @backend, @api

**Preconditions**:

- A completed tail: the synced head pushed, the pull request note recorded, `phase complete` landed, the final `push <ref>` done, and the fetched base head recorded on the sync record.
- Three arms: arm A not behind again; arm B the base moved so the branch is behind again (a further commit in the fixture's base, not a fetch); arm C no recorded base head at all, in the two sub-forms the spec names - a lane that never fetched, and a lane whose only invocations answered `sync-budget-exhausted` (so no record landed). A fourth tail-level arm: a tail that itself recorded no base head and therefore skips the post-final re-check.

**Steps**:

1. Run `sync <ref> --check`; assert **zero** fetches, **zero** merges and **zero** records: the answer carries `recorded: false` and no `recordedAt`.
2. Assert exactly one bounded local ancestry read against the recorded `baseHead`, with no network and no second fetch.
3. Arm A: assert the answer is `up-to-date` and that the lane's report stands.
4. Arm B: assert the answer names "behind again", that the iteration is spent (no second merge is attempted, `sync-budget-exhausted` if a merge is requested), and that the lane does **not** claim mergeability; assert the delivered `merge.sync-required` remains the backstop and is unchanged.
5. **Arm C, no recorded base head** (TP-R8): assert the answer is `failed` with the delivered `cause: unclassified` (inside the five-value answer set, no sixth token), exit `1`, `recorded: false` and no `recordedAt`; assert **no** record was appended in either sub-form, that no base was guessed from the checkout (zero base-ref resolution, zero ancestry read against an inferred base), and that `--check` stayed available (it is never subject to the iteration budget).
6. **Arm D, the tail's skip rule**: with a tail that recorded no base head, assert the ordered instruction skips the post-final re-check rather than running a comparison against an invented base, and that the final message names the absence honestly and never claims mergeability.
7. Assert the `--check` form never runs the gate, never pushes and never reads CI.

**Expected Outcome**:

- The last check is local and free of acts; a base that moved after the fetch is named rather than hidden, one iteration is the declared policy, and "no base recorded" is an honest `failed`/`unclassified` answer rather than a guess (AC-F5-1, RSK-5, spec Appendix C step 7, TP-R8).

#### TC-SYNCTAIL-008 - The `sync` command contract

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, API-1, DM-4, NFR-7, §20
**Test Type(s)**: Integration (real command path) + structure
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-command.test.ts` (new) + `tests/structure/dispatch-sync-answer.test.ts` (new: the answer bounds and the redaction chokepoint)
**Tags**: @backend, @api

**Preconditions**:

- The command composed into the production program; a recording set of reads, acts and appends; boundary fixtures (a maximum-length branch name, the longest base ref, a five-token `paths` list, a maximum-length cause, a planted secret-shaped environment fact).

**Steps**:

1. Grammar: assert exactly one positional is required and accepted; assert a missing, empty and malformed reference is `input.value.rejected` **before** any read, act or append (zero fetches, zero merges, zero store reads, zero appends); assert `GH-400@repo-a` is refused by the same grammar (shared with TC-MULTIREPO-003).
2. Flags: assert `--check` is the only command-specific flag and is idempotent in position; assert an undeclared flag yields the delivered `fallback.invocation` with no act.
3. Machine answer: assert `ref`, `repository` and `laneSync` with `outcome` over the five-value answer set and the presence rules - `headAfter` iff `synced`, `paths` iff `conflicted`, `cause` iff `failed`, `iteration` iff consumed, `recordedAt` iff `recorded`; assert every absent member is an absent key, never `null` and never `{}`. Assert the no-base `--check` arm answers `failed` with `cause: unclassified` and `recorded: false` under the same presence rules, with no sixth token (TP-R8).
4. Human answer: assert one bounded `key=value` block over the same facts, <= 16 lines and <= 2 KiB, single-line values, in the declared key order.
5. Exits: assert `0` exactly for `up-to-date` and `synced`; assert `1` for `conflicted`, `failed` and `sync-budget-exhausted`, each a data-bearing answer with **no** top-level error identity.
6. **The pre-act budget refusal** (DM-5, §8.1; I-15): on a lane whose iteration is spent, drive the default form and assert the answer is `sync-budget-exhausted` with exit `1`, `recorded: false` and no `recordedAt`; assert **zero** fetch, **zero** merge and **zero** push invocations, proven by a recording transport that would fail loudly on any act; assert no record was appended anywhere in the lane's family; and assert `--check` remains available on the same lane (it merges nothing, so the budget never bars it) and answers per `TC-SYNCTAIL-007`.
7. Redaction: assert the delivered serialization chokepoint is used unchanged, so a planted secret-shaped fact appears in neither form, and that a value exceeding the bound is truncated or refused by the declared rule rather than emitted unbounded.
8. Assert no delivered error identity was added for the refusal path and that the command is reachable only through the prompt-required composition.

**Expected Outcome**:

- `sync` is a peer of its 29 delivered siblings: typed grammar, bounded answers, declared exits, no new identity (spec §8.1, DM-4, NFR-7).

#### TC-SYNCTAIL-009 - Real-git arm: the fetch and merge argv are ones git accepts; the sync is a merge, never a rebase

**Scenario Type**: Happy Path + Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, NFR-4, NFR-10, NG-5, RSK-4
**Test Type(s)**: Integration (real git, real child process, local bare repository), Contract (the declared operation union)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-real-git.test.ts` (new) over `tests/fixtures/dispatch/parity/temp-repo.ts`; the sync operation in `packages/adapters/src/git/merge.ts` with **no** child-runner override; the declared union in `packages/core/src/contracts/merge.ts` (`MERGE_GIT_OPERATIONS`) with its two exact pins `tests/structure/merge-contract.test.ts` and `tests/checks/merge-landing-retirement.test.ts` (Existing - Update)
**Tags**: @backend, @git

**Preconditions**:

- A temporary base repository, a **local bare repository** as the fetch remote (a directory path, never a URL), and a temporary clone holding the lane branch and its commits; the user and system git configuration neutralized by the delivered fixture helper, a fixed identity and date (TP-R5).
- The seam constructed with its **default runner** and default timeout: this is the one layer where a real git process is the point.

**Steps**:

1. Advance the base in the base repository and push it to the bare remote, then move the lane branch behind; run the sync's fetch through the seam's default runner; assert the fetch is accepted by git, that `--no-tags` and the explicit base ref are what git received, and that the fetched head is readable from the clone.
2. Run the merge through the default runner with the fetched head; assert it is accepted, that the resulting commit is a merge (two parents, the lane's previous head first) and that the merge subject is a conventional merge subject.
3. Assert `git status` is clean and the lane head equals the recorded `headAfter`.
4. **Negative arm**: force a real conflict on one path; assert the seam returns the conflicted path, that the abort restores the pre-merge state (head unchanged, clean status, no merge in progress), and that no commit was left.
5. **The rebuttal of `refresh`**: assert by argv scan across every invocation of this suite that no `rebase` and no `refresh` operation ran, so the delivered rebase path is neither reused nor reachable from the sync.
6. **Gate interaction**: run the delivered `scripts/lint-commit-range.sh --base <base>` against the temporary repository whose range ends with the merge commit; assert `PASS` or `SKIP` and never `FAIL`, proving the conventional configuration ignores the merge subject.
7. Assert every configured remote is a local filesystem path (no `://`), so the case cannot reach a network even if a credential domain were configured; run the matrix twice and assert identical outcomes; dispose both repositories.
8. **The declared operation union (I-4)**: assert the append-only sync operation is a declared member of the seam's closed `MERGE_GIT_OPERATIONS` export in `packages/core/src/contracts/merge.ts`, so the exported union stays the truth of everything the seam performs; assert the two exact-array pins (`tests/structure/merge-contract.test.ts`, `tests/checks/merge-landing-retirement.test.ts`) moved by exactly **one** member and were not relaxed; and assert the no-force-capable pattern pin stays green - the new member's name matches none of `force|push|reset|hard|delete-remote`, and the pin still enumerates every member rather than being weakened to a subset check.

**Expected Outcome**:

- The sync's fetch and merge are argv git accepts, the sync is an append-only merge and never a rebase, the operation is a declared member of the seam's closed union with no force-capable variant anywhere, and the merge subject keeps the post-sync gate green (AC-F5-1, NFR-4, NFR-10; spec Appendix A's push-contract argument).

**Notes / Clarifications**:

- This case exists because every other sync proof injects a child runner that returns scripted text: an injected runner validates the argv literally, not git's grammar. An argv git rejects would keep the rest of the battery green - the exact failure mode the delivered GH-416 real-git arm was added to close.
- The bare remote is a local path, so "no network" holds at the transport level; determinism comes from the fixture's fixed identity, date and isolated configuration.

#### TC-SYNCTAIL-010 - The tail's bounds

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, AC-F5-2, AC-F5-3, NFR-4, NFR-5
**Test Type(s)**: Integration (recording transports)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-sync-bounds.test.ts` (new)
**Tags**: @backend

**Preconditions**:

- Recording ports for the fetch, the merge, the push and the CI read (there is **no** gate port, TP-R7), plus the child runner's argv log; every arm of TC-SYNCTAIL-001..007 replayed through the counters.

**Steps**:

1. Per tail, assert exactly **one** fetch; assert the post-final `--check` performs zero fetches, so a tail never fetches twice.
2. Assert at most one merge, at most one post-sync gate run **by the lane-run instruction** - an ordered act over the delivered script, not a typed port: the typed stack records zero gate invocations on every arm (TP-R7) - at most one synced-head push and one final push (two pushes total, and only after a sync for the first), and one CI read window of at most `lane.ci-wait`.
3. Assert every git act is fixed argv, one attempt, 60 000 ms, and literal non-shell; assert no act retried after any refusal (invocation counts across all arms), and that no act is skipped on a path that requires it.
4. Assert the tail's total act count is at its declared maximum in the happy arm and strictly less in each refusal arm, so the bound is a ceiling and not a description.
5. Assert the run performed zero network calls beyond the injected transports, and that the clock was read from the injected source only.
6. Assert the second lane admitted beside a synced lane does not repeat any of the first lane's acts (the acts are per tail, not per repository).

**Expected Outcome**:

- The tail is bounded exactly as declared, on every path, with no retry and no second fetch (NFR-4, NFR-5, spec Appendix C).

#### TC-SYNCTAIL-011 - The ordered `pr_creation` tail is pinned on both product surfaces, with a planted inversion

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, AC-F5-2, DEC-5, RSK-5
**Test Type(s)**: Structure + doc-conformance (position assertions over product surfaces)
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/dispatch-sync-tail-surfaces.test.ts` (new); the surfaces `.opencode/agent/pm.md` (the `pr_creation` step) and `packages/core/src/domain/dispatch-prompt.ts` (the built lifecycle prompt, whose five section markers are unchanged); the landed GH-416 pin `tests/checks/lane-push-surfaces.test.ts` (Existing - Update: re-keyed, see step 7)
**Tags**: @backend, @docs

**Preconditions**:

- The delivered `pm` agent definition's `pr_creation` step and the built lifecycle prompt.
- The prompt inventory (`tests/fixtures/prompt-inventory/lifecycle.json`).

**Steps**:

1. **Agent surface, order**: assert the `pr_creation` step states the sequence in the declared order - sync (fetch, behind test, merge when behind) -> post-sync gate when the head moved -> synced-head push -> CI read -> pull-request create/update -> PR-URL note -> `phase complete <ref> pr_creation` -> `push <ref>` -> post-final `--check` -> final message - by **position** in the text: the index of the sync instruction precedes the index of the pull-request create/update instruction, which precedes the phase-completion instruction, which precedes the final-push instruction.
2. **Prompt surface, order**: build the lifecycle prompt and assert it carries the one sentence naming the sync before the pull request and the reporting rule, with the same positional order, and that the five declared section markers are present, in order, and byte-identical to the branch point.
3. **The refusal rule**: assert the step states that a conflict, a gate failure, a refused push, a red or unconfirmed CI and an exhausted iteration each stop the tail with no pull request, and that the lane does not claim mergeability. Pin the prohibition clause itself (a distinctive fragment), not the bare words "stop" or "no pull request": a presence check on those words passes even when the prompt instructs the opposite.
4. **The planted inversion**: on a scratch copy of `pm.md`, move the pull-request create/update instruction before the sync instruction and re-run the pin; assert the case fails **by name**. A pin that survives the inversion is a presence check, not an ordering check, and is rejected.
5. Assert no new lifecycle section marker or prompt phase was added (DEC-5), and that `pnpm check:prompt` passes with the edited `pm.md`.
6. Assert the two surfaces are asserted **separately**, so a missing sequence in either fails by name (they reach different lanes: a typed spawn versus an operator-run `pm`).
7. **The GH-416 pin re-key (I-3)**: the landed `tests/checks/lane-push-surfaces.test.ts` takes the **first** literal `push <workItemRef>` in step 10 and requires it after the phase completion. The synced-head push this change inserts earlier in the same step trips that. Assert the pin is **re-keyed, never relaxed**: it resolves the evidence push - the occurrence after `phase complete <workItemRef> pr_creation` - by position (for example by searching the step text from the phase-completion index), and still asserts that this occurrence follows the phase completion and precedes the final message and `STOP`. Assert the re-key keeps the pin's meaning ("the evidence push never precedes the phase completion"), that the delivered prohibition sentence is still pinned as a sentence and not by word presence, and that the planted-mutation arms of the delivered suite still fail. Assert also that the pin's re-key is the only change to that suite.

**Expected Outcome**:

- Both product surfaces carry the same ordered tail and the same refusal rule, the ordering is proven load-bearing by a planted inversion, and the GH-416 evidence-push pin is re-keyed to the post-completion occurrence without weakening it (AC-F5-1, AC-F5-2, CB-1's route (ii)).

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
**Target Layer / Location**: the same suites as TC-BEHIND-001, plus `tests/behaviour/dispatch-additive-stability.test.ts` (Existing - Update: `behind` joins the additive-only pin)
**Tags**: @backend, @api

**Preconditions**:

- The four not-computable arms: (a) a lane record with no `worktreePath`; (b) no readable comparison base (no lane-sync record and no `baseRef`, i.e. a pre-change lane record); (c) a failed local ancestry read; (d) a failed local base-ref read.
- The delivered branch-point goldens and captured fixtures for every surface and state (live, stale, terminal, absent ref, unreadable store, pre-change store).

**Steps**:

1. Render machine and human output for every arm on all three surfaces and compare **byte for byte** against the branch-point output.
2. Assert the machine form omits the key entirely (never `null`, never `false`, never `{}`) and the human form gains no line, no trailing space and no reordering.
3. Assert the `behind` fact's absence does not perturb the delivered `worktreePath` join: a lane with a worktree path but no base renders exactly as today's worktree line.
4. Assert a lane with an unreadable store answers the delivered `status.collector.*` identity rather than an absence of `behind` masquerading as computability.
5. Assert no golden was regenerated for this change on the absent arms; a regenerated absent-arm golden is a defect to escalate.
6. Assert the pre-change lane record arm is the declared backward-compatibility case: absent `baseRef` -> absent `behind` -> today's bytes (spec §8.5, §19).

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

**Steps**:

1. For one `dispatch status` answer with a computable fact, assert at most **two** bounded local read-only invocations for that lane: one when a lane-sync `baseHead` stands, two when the `baseRef` fallback must resolve.
2. Assert the count is per lane, not per row: three lanes cost at most six, and neither surface takes a per-row extra read.
3. Assert zero network calls (no transport is composed), zero fence acquisitions, zero appends, zero deletions, and zero process starts other than the recorded read-only git invocations.
4. Assert a failed or slow read answers absence with **no retry loop**: exactly one attempt, then absence.
5. Assert the delivered read counts are unchanged: one bounded lane read, one bounded park read, one bounded lane-push read for `dispatch status`; the delivered bounded reads for `lanes` and `board`; plus, for `lanes`, one lane-sync family read when the comparison base is needed.
6. Assert byte/mode/mtime stability of the state directory and the worktree across the three answers, with planted decoy artifacts unchanged.

**Expected Outcome**:

- The widened posture is exactly two bounded local reads per lane and nothing else is added (NFR-6, RSK-8, DM-7).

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
- Arm D: no lane-sync record and no `baseRef` (pre-change record; absent, shared with TC-BEHIND-002).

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
**Related IDs**: F-7, AC-F7-1, DM-8, NFR-11, G-5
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

- A plan for the dispatched change declaring two distinct member repository keys, built by the delivered two-members fixture (one entry and one lane per member keyed `<changeRef>@<repoKey>`, and no bare-ref entry).
- A recording plan read that counts invocations; recording claim, spawn, resume and worktree ports; a counted store; a capsule-event counter; the main checkout on the base branch.

**Steps**:

1. Dispatch `<changeRef>`; assert exit `1`, code `dispatch.multi-repository-unsupported`, one bounded single-line detail naming the work item and both member keys.
2. Assert **exactly one** bounded local plan read and that it used the delivered plan reader and member parser (no second read, no provider read).
3. Assert the refusal precedes the claim: the claim port recorded zero invocations, and zero lease, lane, attempt, sync and event appends exist.
4. Assert zero spawns, zero resumes and zero worktree provisions.
5. Assert the main checkout is untouched: `HEAD` still the base branch, working tree clean, no change branch created.
6. Assert the identity is drawn from the error table and is not a `fallback.internal` (the row assertions are TC-ERRTABLE-001).

**Expected Outcome**:

- A two-member work item is refused by name, after one bounded read, before anything is claimed or started, and never in the main checkout (AC-F8-1, spec Appendix E).

#### TC-MULTIREPO-002 - An absent, unreadable, unparseable or member-less plan leaves today's path byte-identical

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-8, AC-F8-1, DM-9, RSK-10
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/dispatch-multi-repository.test.ts` (new)
**Tags**: @backend

**Preconditions**:

- Four arms, each a single-repository work item: (a) no plan file; (b) a plan that cannot be read (permission or I/O failure); (c) a plan that parses as invalid; (d) a plan with `members: []`.
- The delivered dispatch fixtures for the same work item at the branch point, captured as captured-string baselines.

**Steps**:

1. For each arm, drive the dispatch and assert it proceeds exactly as today: the same admission outcome, the same refusal identity if any, the same spawn, the same appended records.
2. Assert **no** `dispatch.multi-repository-unsupported` is produced in any arm, and that a plan read failure never refuses a single-repository work item (RSK-10's exact failure direction).
3. Assert the bounded plan read happened once in each arm, and that a read failure is not surfaced as a dispatch refusal.
4. Assert the output (text and machine envelope) is byte-identical to the branch-point baseline in every arm.
5. Assert a member-less plan and a plan with one member both take the unchanged path (shared with TC-MULTIREPO-003 arm B).

**Expected Outcome**:

- The detection refuses only a parsed plan with two or more distinct member keys; every other state is today (AC-F8-1, RSK-10).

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
**Target Layer / Location**: `tests/behaviour/queue-lease.test.ts` (`TC-LEASE-001/003/004/005`), `tests/behaviour/queue-lease-takeover.test.ts`, `queue-lease-renewal-narrowing.test.ts`, `queue-hold-claim.test.ts`, `queue-park.test.ts`, `queue-remove-lease.test.ts`, `queue-single-flight-purity.test.ts`, `dispatch-single-flight.test.ts` (`TC-QLC-040`), `dispatch-harness-lease.test.ts`, `tests/conformance/dispatch/dispatch-parity-admission.test.ts` (`TC-ADMIT-001..006`) - all Existing, extended only with the per-lane shapes the change declares
**Tags**: @backend, @api

**Preconditions**:

- The cap set to the shipped default `1` in every arm; the delivered fixtures and the delivered refusal table.

**Steps**:

1. **Stale takeover with evidence**: assert a stale lease for the same lane is taken over and the takeover record carries the delivered incident evidence (previous holder, lease, heartbeat age, last heartbeat) exactly as today; assert a stale lease for another lane is simply not live (not taken over).
2. **Release and park**: assert releasing lane A releases only A's lease and appends A's park; assert the sibling lanes are untouched; assert releasing with a stale expected heartbeat stays a noop.
3. **Renewal**: assert a lane renews only its own lease at `min(lane.liveness-interval, queue.lease-ttl / 2)`, that its `not-owned` noop is unchanged, and that a second lane's lease never masquerades as the first's (the renewal lookup keys on `(repository, ref)`).
4. **`leaseHolder`**: assert the answer is the lane's own live holder, per lane, never inferred from a sibling and never from the fold's first entry.
5. **Single flight and conflict**: assert the delivered `queue.single-flight` (same-ref, any holder, including the dispatch holder itself) and `queue.lease-conflict` (other ref) cells pass unchanged; assert a lease at its TTL is stale and the dispatch proceeds.
6. **Readiness and precedence at cap 1** are asserted in TC-LOCKSTEP-002; **the fold parity** in TC-LANELEASE-001/002.
7. Assert the whole delivered battery's outcomes are **equal**, not merely green: capture each cell's verdict tuple (identity, exit, projection) and compare against the branch-point baseline fixture. The only permitted delta anywhere in this case is the lane lease's `leaseScope` value.

**Expected Outcome**:

- Cap 1 is today: every delivered lease outcome, its evidence and its projection are unchanged, and the equality is proven rather than assumed (AC-F9-1, NFR-1).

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

**Steps**:

1. Admission at cap 1 and cap 2: assert at most one verified snapshot lease read, at most one lane-sync family read and at most one plan read; assert zero new network calls before the claim and zero appends on any refusal.
2. `dispatch status`: assert the delivered three bounded record reads plus at most two local git invocations per lane, and no new record read class.
3. `lanes` and `board`: assert their delivered bounded reads plus the lane-sync family read only when the comparison base requires it, and zero other additions.
4. Assert zero `append`, `replaceDocument`, `acquireFence`, `releaseFence` and `delete` deltas on every query, and zero process starts beyond the recorded read-only git invocations.
5. Assert a pre-change store (no lane-sync family, one lease per repository) costs no more than today and answers with the fact absent.
6. Assert no read count in this case is a growing literal: the assertions are bounds ("delivered plus at most N") per the testing-strategy rule, so a later family addition has an obvious place to update.

**Expected Outcome**:

- The change's read cost is exactly the declared bound at both caps, measured rather than asserted (NFR-2, NFR-6).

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

#### TC-DOCCHECK-001 - The reconciled pages and `TDR-0080` state the change, and nothing silently drifts

**Scenario Type**: Manual
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-9, AC-F9-2, DEC-9, RSK-9, §16
**Test Type(s)**: Manual content check (docs layer: traceability review, markdown/link review, YAML syntax)
**Automation Level**: Manual (with `git diff --check` and the existing phrase pins)
**Target Layer / Location**: `doc/spec/features/feature-dispatch-engine.md`, `feature-scheduling-engine.md`, `feature-closeout.md`, `feature-quality-gates-and-pr.md`, `feature-delivery-lifecycle.md`, `feature-merge-verify-deploy.md`, `feature-peak-pausing.md`, `feature-board.md`, `feature-config-layer.md`, `doc/guides/engine-first-operations.md`, `doc/guides/change-lifecycle.md`, `AGENTS.md`, the reference pages for `sync`, `lanes`, `board`, `dispatch`, `doc/quality/test-specs/test-spec-dispatch-engine.md` and `test-spec-merge-verify-deploy.md`, and `doc/decisions/TDR-0080-*.md`
**Tags**: @manual, @docs

**Preconditions**:

- The phase-7 documentation reconciliation has landed; `TDR-0080` is authored through `@decision-advisor` and ships `Proposed`.

**Steps**:

1. **Dispatch engine**: assert the page declares the lane lease (`worktree` scope, per-lane key, per-`(repository, work item)` fold), the admission order and the four refusals, the additive `baseRef` on the lane record, the `dispatch.lane-sync` record in the record-kind inventory, the folded `sync:<outcome>`/`sync-cause:<cause>` evidence beside `push:` and `lane-push:`, the `behind` fact on the operator view with its widened read posture, and the multi-repository refusal.
2. **Scheduling engine**: assert the page declares the per-lane fold, the readiness slot arithmetic (a `repo-exclusive` lease filling every slot), the precedence capacity per pass, and that the per-member queue model is unchanged.
3. **Closeout**: assert the page declares the per-lane ordering (own merge -> own sweep -> destination verification -> post-sweep safety -> removal -> branch deletion) and the untouched sibling lanes.
4. **Quality gates / PR and delivery lifecycle**: assert both pages declare the sync tail's order, the fetch, the append-only merge, the post-sync gate, the synced-head push, the CI read and the rule that no pull request exists on any refusal, and that `@pr-manager`'s own pre-PR push remains first.
5. **Merge / verify / deploy**: assert the page declares the merged-in base and that `merge.sync-required` remains the merge-time backstop for a base that moved after the fetch.
6. **Peak pausing, board, config layer**: assert renewal is stated per lane; the board page declares the `behind` row fact; the config page declares the four `lane.*` keys with their defaults and their `config.value.invalid` validation, and states that the budget lives in the `lane.*` rail family (not the provider-profile page).
7. **Guides and `AGENTS.md`**: assert the engine-first operations guide states how to raise the cap, how to read a refused second lane, and what `behind` does and does not mean; that `change-lifecycle.md` and `AGENTS.md`'s phase table describe the sync tail; and that the operator/daemon scope is stated as unchanged.
8. **Test-spec coverage maps**: assert `test-spec-dispatch-engine.md` and `test-spec-merge-verify-deploy.md` name the lane-lease, cap, budget, sync-fact, sync-tail, `behind`, per-lane closeout and multi-repository refusal classes with their suites, so this plan's output joins the enduring map.
9. **`TDR-0080`**: assert the record exists, is `Proposed`, has its index row, and amends TDR-0050 (DC-1..DC-3: the lease scope, the same-ref/other-ref verdicts, the never-renew rule as they now apply to a lane lease) and TDR-0078 (the per-repository renewal becoming per lane) in substance, and records the declared budget, the durable sync fact, the sync-before-PR history shape and the multi-repository arm.
10. **Docs-layer checks**: run `git diff --check`; review markdown rendering, heading order, list and table integrity, and every changed link and path; validate every changed `.yaml` syntactically.

**Expected Outcome**:

- No silent drift: every reader is told what a lane now is, how a second lane is admitted, what the sync does and when it refuses, what closeout removes, what `behind` means, and what did not change (AC-F9-2, DEC-9).

**Notes / Clarifications**:

- The manual review's result is recorded as a one-line pm-notes `notes:` entry naming the pages reviewed, per the testing strategy's evidence rule.

#### TC-ERRTABLE-001 - Three new rows with their projections; `queue.lease-conflict` unchanged; no new token, arm, source or field

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: DM-11, NFR-12, AC-F1-1, AC-F3-1, AC-F4-1, AC-F8-1, NG-8
**Test Type(s)**: Checks + contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/dispatch-contract-invariance.test.ts` (Existing - Update: the refusal-row and closure pins) + `tests/checks/dispatch-doc-conformance.test.ts` (Existing - Update: the reference-page rows) + a row cell over `packages/core/src/contracts/error-table.ts`
**Tags**: @backend, @api

**Preconditions**:

- The branch-point `queue.lease-conflict` row, captured as a fixture: `domainKind: queue`, `category: transient`, `retryable: true`, `consequence: not_landed`, its summary and its remediation hint.

**Steps**:

1. Assert the three new rows exist with the declared projections: `queue.budget-unmet`, `queue.sync-budget-exhausted` and `dispatch.multi-repository-unsupported` each `category: user`, `retryable: false`, `consequence: not_landed`, `projectionClass: user-validation`, exit `1`, with a remediation hint that names the next action (declare a balance or lower the floor; wait for the named lane or accept the spent iteration; dispatch a single-repository work item).
2. Assert `queue.lease-conflict` is **byte-identical** to the fixture on every member - identity, category, retryability, consequence, projection class, summary and remediation - so capacity wording rides only in the bounded detail and only above cap 1.
3. Assert no refusal in this change is a `fallback.internal`, and that every emitted identity of the five refusal cases is present in the table.
4. Assert the closure pins: the result-token set, the dispatch derivation arms, the corroboration source set, the comparison reasons and the attempt-record fields are byte-identical to the branch point (NG-8); no case in this plan expects one to move.
5. Assert the three rows' exits are `1` and that none is mapped to exit `2` (that remains the state and park territory, asserted by the delivered suites).
6. Assert the `dispatch.multi-repository-unsupported` row's `domainKind` is `dispatch`, so the identity's domain matches its prefix.

**Expected Outcome**:

- Three declared rows, one untouched row, and a closed vocabulary: no refusal is internal and no new token or field appeared (spec DM-11, NFR-12).

#### TC-NOSHELL-001 - The no-shell invariant covers the sync fetch, merge and both pushes

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, NFR-10, NG-5, §21
**Test Type(s)**: Static invariant + behaviour
**Automation Level**: Automated
**Target Layer / Location**: `scripts/checks/no-shell-dispatch.ts` + `tests/checks/no-shell-dispatch.test.ts` (Existing - Update: the declared surface list) + the argv cells in `tests/behaviour/dispatch-sync-tail.test.ts`
**Tags**: @backend

**Preconditions**:

- The sync command composed and the sync operation present in `packages/adapters/src/git/merge.ts`; the delivered push seam unchanged.

**Steps**:

1. Assert the declared static surface list (`DISPATCH_FLOW_SURFACE`) gained the sync command module and the file carrying the sync operation, and that the command's own read and append paths are covered.
2. Run `pnpm check:no-shell` and assert the scan is clean; plant a `shell: true`, a script-path literal and a shell-capable import in a scratch fixture of the check's mechanism and assert each fails **by name**.
3. Assert one child process per git act (counted) with the literal non-shell spawn; assert the fetch argv is `fetch --no-tags <remote> <base>` and the merge argv names the fetched head, both fixed and shell-free.
4. Assert every act's timeout is the injected value with 60 000 ms as the production default, one attempt, and no retry.
5. Assert no force-capable variant exists anywhere: the push seam has none (the delivered invariant), the sync has none, and `--force`, `--force-with-lease` and `+<ref>` appear in no argv expectation.
6. Assert the sync operation's argument surface cannot name a ref other than the branch, the base and the fetched head (a structural pin on the operation's input type).

**Expected Outcome**:

- The sync's fetch, merge and both pushes are inside the declared no-shell regime, with fixed argv and no force-capable act (NFR-10, NG-5, §21).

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
- **Offline posture**: zero live network calls, zero real remotes, zero wall-clock assertions and zero dependence on the host's git credential chain. Transports are injected everywhere: the fetch, merge, push and CI reads, and the clock, are recording doubles; the CI transport is the delivered check-run read's port; the child runner records argv, count and order; the dispatch `delay` is the fence latch. **The post-sync gate is not a transport**: it is a lane-run act over the delivered script (TP-R7), so no gate port is injected anywhere, and `TC-SYNCTAIL-009` step 6 / `TC-SYNCTAIL-004` run the delivered script itself against temporary repositories. **Local git processes appear in exactly three declared places**: the two-worktree fixtures of `TC-LANECAP-002` and `TC-LANECAP-003` (which build a temporary clone and its linked worktrees, TP-R5), and `TC-SYNCTAIL-009` (the real-git argv suite, whose only "remote" is a local bare repository directory). All three use local paths and the delivered fixture's isolated configuration; none reaches a network.
- **Injected facts**: full-hex fixture SHAs for `baseHead`, `headBefore`, `headAfter`, the lane head and the pushed head; the lane record as the delivered `dispatch.lane` fixture shape with controllable `attemptId`, `sessionId`, `worktreePath` and `baseRef`; the sync record as the delivered builder; the clock as an injected instant so every `recordedAt`, `heartbeatAgeMs` and `earliestTakeoverAt` is deterministic; the four `lane.*` configuration values as resolved facts; the member lists as `tests/fixtures/cross-repository/two-members.ts` plan fixtures.
- **Fixture locations**: extend `tests/fixtures/dispatch/` with a lane-lease record builder, a lane-sync record builder and a budget/cap facts table; add the cap-1 byte-identity fixture `tests/fixtures/dispatch/lease-conflict-cap-1.json` (captured at the branch point, TP-R6); extend `tests/fixtures/dispatch/parity/` only where the parity registry needs a row (the sync tail's rows join the existing `push`-family conventions, and no new group or seam is declared by the spec beyond the sync operation); reuse `tests/fixtures/dispatch/parity/interleave.ts` for atomicity and `temp-repo.ts` for the real-git arms, extending the latter with a lane branch behind a base and a conflict path; extend `tests/fixtures/config/lane.ts` with the four key values; extend `tests/fixtures/cross-repository/two-members.ts` usage for the multi-repository arms. Fixtures are never named `*.test.ts`.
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
| TC-LANECAP-001, TC-LANECAP-004, TC-LANECAP-006 | `tests/behaviour/dispatch-lane-cap.test.ts` (new) + `tests/conformance/dispatch/dispatch-parity-admission.test.ts` (Existing - Update) | `bun test tests/behaviour/dispatch-lane-cap.test.ts tests/conformance/dispatch/dispatch-parity-admission.test.ts` | Committed cap-1 byte-identity fixture; recording spawn/worktree ports; counted store; capsule-event counter; a live operator lease fixture | To Implement |
| TC-LANECAP-002, TC-LANECAP-003 | `tests/behaviour/dispatch-lane-cap.test.ts` (new) + `tests/behaviour/dispatch-single-flight.test.ts` (Existing - Update: the cross-worktree cell) | `bun test tests/behaviour/dispatch-lane-cap.test.ts tests/behaviour/dispatch-single-flight.test.ts` | **Real** temporary clone and linked worktrees via the delivered `addWorktree` seam and `tests/fixtures/dispatch/parity/temp-repo.ts`; injected clock, store, spawn and harness ports | To Implement |
| TC-LANECAP-005 | `tests/behaviour/dispatch-lane-cap-atomicity.test.ts` (new) | `bun test tests/behaviour/dispatch-lane-cap-atomicity.test.ts` | The delivered fence latch `tests/fixtures/dispatch/parity/interleave.ts`; the parity harness; a store that records append order | To Implement |
| TC-LANEBUDGET-001, TC-LANEBUDGET-002, TC-LANEBUDGET-003, TC-LANEBUDGET-005 | `tests/behaviour/dispatch-lane-budget.test.ts` (new) | `bun test tests/behaviour/dispatch-lane-budget.test.ts` | Config fixtures per arm; recording spend port; the pure budget predicate exposed for the unit cell; counted store | To Implement |
| TC-LANEBUDGET-004 | `tests/behaviour/config-lane.test.ts` (Existing - Update: `TC-ECON-070/071`) + `tests/structure/config-contract.test.ts` (Existing - Update) + `tests/checks/config-default-positions.test.ts` (Existing - Update) + `tests/fixtures/config/lane.ts` (Existing - Update) | `bun test tests/behaviour/config-lane.test.ts tests/structure/config-contract.test.ts tests/checks/config-default-positions.test.ts` | The delivered invalid matrix and defaults layer; no new identity | Existing - Update |
| TC-SYNCFACT-001 | `tests/behaviour/dispatch-lane-sync-record.test.ts` (new) | `bun test tests/behaviour/dispatch-lane-sync-record.test.ts` | Real temporary store + injected clock; boundary payloads; the store validator's refusal arms (six malformed records beside one accepted) | To Implement |
| TC-SYNCFACT-002, TC-SYNCFACT-003 | `tests/behaviour/dispatch-lane-sync-admission.test.ts` (new) + `tests/conformance/dispatch/dispatch-parity-admission.test.ts` (Existing - Update: one row) | `bun test tests/behaviour/dispatch-lane-sync-admission.test.ts tests/conformance/dispatch/dispatch-parity-admission.test.ts` | Seeded sync families per arm, including the **mixed** family (`synced` at iteration 1, then a later `up-to-date`) and the `up-to-date`-only arm; counted store (one family read); recording spawn port; torn-family fixture | To Implement |
| TC-SYNCFACT-004 | `tests/behaviour/dispatch-lane-sync-fold.test.ts` (new) + `tests/checks/dispatch-contract-invariance.test.ts` (Existing - Update) | `bun test tests/behaviour/dispatch-lane-sync-fold.test.ts tests/checks/dispatch-contract-invariance.test.ts` | Seeded records per record outcome; the evidence-slice stress technique from `dispatch-push-evidence.test.ts`; a recording fetch/merge/push transport that fails loudly on any act (the pre-act budget arm); the closure pins | To Implement |
| TC-SYNCTAIL-001, TC-SYNCTAIL-002, TC-SYNCTAIL-007 | `tests/behaviour/dispatch-sync-tail.test.ts` (new) | `bun test tests/behaviour/dispatch-sync-tail.test.ts` | Injected fetch/merge/push/CI transports, the recording child runner and the clock; **no gate port** (TP-R7); a readable lane record with `attemptId`/`sessionId`; the recorded base head for the `--check` arms and the no-base arm (no record at all, TP-R8) | To Implement |
| TC-SYNCTAIL-003, TC-SYNCTAIL-005, TC-SYNCTAIL-006 | `tests/behaviour/dispatch-sync-tail-refusals.test.ts` (new) | `bun test tests/behaviour/dispatch-sync-tail-refusals.test.ts` | Injected conflict (with two named paths), push refusals (two causes), CI verdicts (red, pending, unknown) and the `lane.ci-wait` clock | To Implement |
| TC-SYNCTAIL-004 | `tests/behaviour/dispatch-sync-gate-verdicts.test.ts` (new) over `tests/fixtures/dispatch/parity/temp-repo.ts` + the no-typed-gate pin (the dispatch-flow surface set) | `bun test tests/behaviour/dispatch-sync-gate-verdicts.test.ts tests/checks/dispatch-sync-tail-surfaces.test.ts` | Two temporary repositories (a non-conventional range for `FAIL`; no commitlint configuration for `ERROR`) and the delivered script run as-is; no gate port, no injected verdict (TP-R7) | To Implement |
| TC-SYNCTAIL-008 | `tests/behaviour/dispatch-sync-command.test.ts` (new) + `tests/structure/dispatch-sync-answer.test.ts` (new) | `bun test tests/behaviour/dispatch-sync-command.test.ts tests/structure/dispatch-sync-answer.test.ts` | The real command path with recording reads/acts/appends (including a transport that fails loudly on any act, for the pre-act `sync-budget-exhausted` arm); boundary fixtures; a planted secret-shaped environment fact | To Implement |
| TC-SYNCTAIL-009 | `tests/behaviour/dispatch-sync-real-git.test.ts` (new) over `tests/fixtures/dispatch/parity/temp-repo.ts` + `tests/structure/merge-contract.test.ts`, `tests/checks/merge-landing-retirement.test.ts` (Existing - Update: the union's two exact pins) | `bun test tests/behaviour/dispatch-sync-real-git.test.ts tests/structure/merge-contract.test.ts tests/checks/merge-landing-retirement.test.ts` | **No injection at all** for the git arms: the seam's default runner and timeout; a temporary base repository, a local **bare** repository as the fetch remote, a temporary clone; the delivered gate script run against the temporary repository; a real conflict arm; isolated git configuration; the `MERGE_GIT_OPERATIONS` membership and no-force pattern pins | To Implement |
| TC-SYNCTAIL-010 | `tests/behaviour/dispatch-sync-bounds.test.ts` (new) | `bun test tests/behaviour/dispatch-sync-bounds.test.ts` | Recording ports for every act (no gate port, TP-R7) and the child runner's argv log; every tail arm replayed through the counters | To Implement |
| TC-SYNCTAIL-011 | `tests/checks/dispatch-sync-tail-surfaces.test.ts` (new) + `tests/checks/lane-push-surfaces.test.ts` (Existing - Update: the GH-416 evidence-push pin re-keyed, never relaxed) + `tests/fixtures/prompt-inventory/lifecycle.json` (Existing - Update: `sync` among `pm.md`'s required phrases) | `bun test tests/checks/dispatch-sync-tail-surfaces.test.ts tests/checks/lane-push-surfaces.test.ts && pnpm check:prompt` | Tree content assertions only; `dispatchLifecyclePrompt` built in-process; a scratch copy for the planted inversion; the re-keyed push-pin resolves the occurrence after the phase completion | To Implement |
| TC-BEHIND-001 | `tests/behaviour/dispatch-status-behind.test.ts` (new) + `tests/conformance/dispatch/dispatch-operator-status.test.ts` (Existing - Update) + `tests/golden/dispatch-status-worktree.test.ts`, `lanes-list.test.ts`, `lanes-show.test.ts`, `board-grid.test.ts` (Existing - Update) + `tests/behaviour/lanes.test.ts`, `board-lanes.test.ts` (Existing - Update) | `bun test tests/behaviour/dispatch-status-behind.test.ts tests/conformance/dispatch/dispatch-operator-status.test.ts tests/golden/dispatch-status-worktree.test.ts tests/golden/lanes-list.test.ts tests/golden/lanes-show.test.ts tests/golden/board-grid.test.ts tests/behaviour/lanes.test.ts tests/behaviour/board-lanes.test.ts` | Seeded lane + lane-sync families; the additive snapshot `tests/golden/status-behind.txt` created by explicit regeneration; one rule, three renderings | Existing - Update (goldens) + To Implement |
| TC-BEHIND-002 | `tests/conformance/dispatch/dispatch-operator-status.test.ts` + the four golden hosts above + `tests/behaviour/dispatch-additive-stability.test.ts` (all Existing - Update) | `bun test tests/conformance/dispatch/dispatch-operator-status.test.ts tests/golden tests/behaviour/dispatch-additive-stability.test.ts` | The four not-computable arms; the branch-point goldens; the pre-change lane record fixture | Existing - Update |
| TC-BEHIND-003 | `tests/conformance/dispatch/dispatch-operator-behind-posture.test.ts` (new) + `tests/conformance/dispatch/dispatch-operator-posture.test.ts` (Existing - Update) + `tests/behaviour/lanes.test.ts` (Existing - Update: the `TC-SCHED-012` zero-write cells) | `bun test tests/conformance/dispatch/dispatch-operator-behind-posture.test.ts tests/conformance/dispatch/dispatch-operator-posture.test.ts tests/behaviour/lanes.test.ts` | Recording local-git double counted per lane; `countStore`; recording filesystem edge; no provider transport | To Implement |
| TC-BEHIND-004 | `tests/behaviour/dispatch-status-behind.test.ts` (new) + a unit cell for the pure comparison-base rule | `bun test tests/behaviour/dispatch-status-behind.test.ts` | The four base arms; a recording local-git double proving the fallback read happens only when needed | To Implement |
| TC-LANECLOSE-001, TC-LANECLOSE-002 | `tests/behaviour/closeout-per-lane.test.ts` (new) + `tests/behaviour/closeout-worktree-refusal.test.ts` (Existing - Update) | `bun test tests/behaviour/closeout-per-lane.test.ts tests/behaviour/closeout-worktree-refusal.test.ts` | The hermetic closeout production composition: a temporary repository, two worktrees, seeded logs, merged-head fixture; recording filesystem edge and git seam; harness fakes for tracker/PR | To Implement |
| TC-LANECLOSE-003 | `tests/checks/closeout-mutants.test.ts` (Existing - Update) + `tests/behaviour/closeout-worktree-idempotency.test.ts` (Existing - Update) | `bun test tests/checks/closeout-mutants.test.ts tests/behaviour/closeout-worktree-idempotency.test.ts` | Five per-lane mutants on a scratch copy; the deferred-deletion arms | Existing - Update |
| TC-MULTIREPO-001, TC-MULTIREPO-002, TC-MULTIREPO-003 | `tests/behaviour/dispatch-multi-repository.test.ts` (new) | `bun test tests/behaviour/dispatch-multi-repository.test.ts` | `tests/fixtures/cross-repository/two-members.ts` plan fixtures; a recording plan read; recording claim/spawn/resume/worktree ports; the delivered grammar fixture for the member ref | To Implement |
| TC-LOCKSTEP-001 | `tests/behaviour/queue-lease.test.ts`, `queue-lease-takeover.test.ts`, `queue-lease-renewal-narrowing.test.ts`, `queue-hold-claim.test.ts`, `queue-park.test.ts`, `queue-remove-lease.test.ts`, `queue-single-flight-purity.test.ts`, `dispatch-single-flight.test.ts`, `dispatch-harness-lease.test.ts`, `tests/conformance/dispatch/dispatch-parity-admission.test.ts` (all Existing - Update only with the declared per-lane shapes) | `bun test tests/behaviour/queue-lease.test.ts tests/behaviour/queue-lease-takeover.test.ts tests/behaviour/queue-lease-renewal-narrowing.test.ts tests/behaviour/queue-hold-claim.test.ts tests/behaviour/queue-park.test.ts tests/behaviour/queue-remove-lease.test.ts tests/behaviour/queue-single-flight-purity.test.ts tests/behaviour/dispatch-single-flight.test.ts tests/behaviour/dispatch-harness-lease.test.ts tests/conformance/dispatch/dispatch-parity-admission.test.ts` | Cap 1 throughout; the branch-point verdict-tuple baseline fixture; the delivered refusal table | Existing - Update |
| TC-LOCKSTEP-002 | `tests/behaviour/queue-readiness.test.ts`, `tests/behaviour/queue-precedence.test.ts` (Existing - Update) | `bun test tests/behaviour/queue-readiness.test.ts tests/behaviour/queue-precedence.test.ts` | The four lease fixtures; a two-repository batch; the pure conditions exposed for the unit cell | Existing - Update |
| TC-LOCKSTEP-003 | `tests/behaviour/queue-single-flight-read-cost.test.ts` (Existing - Update) + `tests/conformance/dispatch/dispatch-operator-status.test.ts`, `dispatch-operator-posture.test.ts` (Existing - Update) | `bun test tests/behaviour/queue-single-flight-read-cost.test.ts tests/conformance/dispatch/dispatch-operator-status.test.ts tests/conformance/dispatch/dispatch-operator-posture.test.ts` | `countStore`; recording filesystem edge; recording local-git double; bound-style assertions | Existing - Update |
| TC-PROMPTSURF-001 | `packages/cli/src/help/prompt-required-commands.ts`, `packages/cli/src/help.ts`, `packages/cli/src/production.ts`, `tests/fixtures/help-guide/coverage.json`, `tests/fixtures/prompt-inventory/lifecycle.json`, `doc/planning/oss-tooling/milestones/m4/commands/sync.md` (new/updated) + the delivered guard suites (Existing - Update where the set grows). `packages/cli/src/entrypoint.ts` needs no edit: it mounts the declared set | `pnpm check:help && pnpm check:prompt && bun test tests/structure/dispatch-help-inventory.test.ts tests/behaviour/entrypoint-composition.test.ts tests/structure/entrypoint-bin.test.ts tests/behaviour/entrypoint-help-coverage.test.ts tests/checks/help-guide-coverage.test.ts tests/checks/reference-page-parity.test.ts tests/checks/doc-conformance.test.ts` | None beyond the tree | To Implement |
| TC-PROMPTSURF-002 | `tests/fixtures/metrics/mounting.ts`, `tests/fixtures/supervise/mounting.ts`, `tests/fixtures/entrypoint/alias-baseline.json`, `tests/checks/provider-alias-baseline.test.ts`, `tests/checks/doc-conformance.test.ts`, `tests/checks/lane-push-surfaces.test.ts` (Existing - Update: the GH-416 evidence-push re-key), `doc/planning/oss-tooling/milestones/m1/commands/provider.md`, `packages/cli/src/help.ts` (all Existing - Update) and `tests/fixtures/steer/mounting.ts` (Existing - No Change) | `bun test tests/structure/metrics-mounting.test.ts tests/structure/provider-mounting.test.ts tests/structure/supervision-mounting.test.ts tests/structure/steer-mounting.test.ts tests/checks/provider-alias-baseline.test.ts tests/checks/doc-conformance.test.ts tests/checks/lane-push-surfaces.test.ts` | The branch-point count baseline; the deliberate-regeneration clause; the evidence-push re-key asserted as a re-key, never a relaxation; the negative control on any other movement | Existing - Update |
| TC-DOCCHECK-001 | The nine feature pages, the two guides, `AGENTS.md`, the four reference pages, the two test-spec coverage maps and `doc/decisions/TDR-0080-*.md` (all edited or new) | Manual review + `git diff --check` | None | Manual Only |
| TC-ERRTABLE-001 | `tests/checks/dispatch-contract-invariance.test.ts` (Existing - Update) + `tests/checks/dispatch-doc-conformance.test.ts` (Existing - Update) + a row cell over `packages/core/src/contracts/error-table.ts` | `bun test tests/checks/dispatch-contract-invariance.test.ts tests/checks/dispatch-doc-conformance.test.ts` | The branch-point `queue.lease-conflict` row fixture; the closure pins | Existing - Update |
| TC-NOSHELL-001 | `scripts/checks/no-shell-dispatch.ts` + `tests/checks/no-shell-dispatch.test.ts` (Existing - Update: the surface list) + the argv cells in `tests/behaviour/dispatch-sync-tail.test.ts` | `pnpm check:no-shell && bun test tests/checks/no-shell-dispatch.test.ts tests/behaviour/dispatch-sync-tail.test.ts` | Planted shell references through the check's fixture mechanism; the by-name refusal runner | Existing - Update |
| TC-RELGATE-001 | `tests/checks/privacy-release.test.ts` (Existing - No Change) + one new `.changeset/*.md` | `bun test tests/checks/privacy-release.test.ts` | None | Existing - No Change |

Broad Existing - Update note: every delivered suite whose fixture resolves a dispatch claim gains the **mechanical** facts this change declares - a lane-sync family read that returns no record when the fixture seeds none, a `lane.*` config block with its declared defaults, and a lane record carrying `baseRef` (absent where the fixture is a pre-change record). Most suites need nothing because the delivered `readRecords` double returns what the fixture seeds. The rest of the expected diff is the mechanical re-pin of the command count and its inventories, because a thirtieth prompt-required command moves every place that states 29: the declared `PINNING_FILES` suites, the two captured family-list mounting fixtures (with `tests/fixtures/steer/mounting.ts` explicitly unchanged), the alias baseline's `help` cell, and the ordinal phrase rows naming the last family on the pages that state the count - plus **one declared re-key**, the GH-416 evidence-push pin in `tests/checks/lane-push-surfaces.test.ts` (I-3), which resolves the `push <workItemRef>` occurrence **after** the phase completion instead of the first one in the step, so its meaning ("the evidence push never precedes the phase completion") is unchanged and it is never relaxed to word presence. Those re-pins and re-keys, together with the new cases, are the expected diff; a re-pin that moves anything other than the count, the registration, the last-family entry, the alias help cell, the ordinal rows and that one evidence-push re-key is a defect in the change, not a planned update.

Suite placement (joining the enduring map): lease and admission cases -> `tests/behaviour/queue-lane-lease*.test.ts` and `tests/behaviour/dispatch-lane-cap*.test.ts` plus the conformance admission suite; budget cases -> `tests/behaviour/dispatch-lane-budget.test.ts` and the config suites; sync-fact cases -> `tests/behaviour/dispatch-lane-sync-*.test.ts`; sync-tail cases -> `tests/behaviour/dispatch-sync-*.test.ts`; `behind` cases -> `tests/behaviour/dispatch-status-behind.test.ts` plus the conformance operator suites and the four golden hosts; closeout cases -> `tests/behaviour/closeout-per-lane.test.ts` plus the delivered closeout suites; multi-repository cases -> `tests/behaviour/dispatch-multi-repository.test.ts`; preserved-guarantee cases -> the delivered lease, readiness, precedence and read-cost suites; surface and docs cases -> `tests/structure/*`, `tests/checks/*`; release invariant -> `tests/checks/privacy-release.test.ts`. `TC-DOCCHECK-001` step 8 names each of these in the test-spec coverage maps.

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
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-status-behind.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/closeout-per-lane.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-multi-repository.test.ts

# 3. The delivered suites this change extends or must not disturb
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/queue-lease.test.ts tests/behaviour/queue-lease-takeover.test.ts tests/behaviour/queue-lease-renewal-narrowing.test.ts tests/behaviour/queue-single-flight-purity.test.ts tests/behaviour/queue-single-flight-read-cost.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/queue-readiness.test.ts tests/behaviour/queue-precedence.test.ts tests/behaviour/queue-park.test.ts tests/behaviour/queue-hold-claim.test.ts tests/behaviour/queue-remove-lease.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/dispatch-single-flight.test.ts tests/behaviour/dispatch-harness-lease.test.ts tests/behaviour/dispatch-admission-preflight.test.ts tests/behaviour/dispatch-admission-diagnostics.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/conformance/dispatch
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/config-lane.test.ts tests/behaviour/closeout-worktree.test.ts tests/behaviour/closeout-worktree-refusal.test.ts tests/behaviour/closeout-worktree-idempotency.test.ts tests/behaviour/lanes.test.ts tests/behaviour/board-lanes.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/closeout-mutants.test.ts tests/checks/dispatch-contract-invariance.test.ts tests/checks/doc-conformance.test.ts tests/checks/help-guide-coverage.test.ts tests/checks/reference-page-parity.test.ts tests/checks/provider-alias-baseline.test.ts tests/checks/lane-push-surfaces.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/merge-contract.test.ts tests/checks/merge-landing-retirement.test.ts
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

Evidence recording: each command's exit status and a one-line summary go into the change's pm-notes `notes:` evidence (the testing-strategy rule "record evidence in change artifacts"); a command that did not run is never reported as passing, and a knowingly waived gate is recorded with its follow-up. Do not run `tsc` directly; `pnpm typecheck` is the declared entry point. The owner's delivery note governs the cadence: only the affected tests while working, the whole battery once at the gate (about 28 minutes, 97 per cent of it the test step).

### 7.2 Risk-based prioritisation

Ranked by (a) damage if wrong and (b) likelihood of a plausible-but-wrong implementation. The order is also the recommended implementation order of the test files, so the highest-risk seam is provable earliest.

| Rank | Cases | Why first |
|------|-------|-----------|
| 1 | TC-LANECAP-001, TC-LANECAP-005, TC-LANECAP-006 | Cap 1 must be today and the cap verdict must be decided inside the fence: a cap-1 byte drift breaks every existing consumer of the detail, and a pre-read verdict silently runs a repository past its cap. Both are cheap to prove and expensive to discover late. |
| 2 | TC-LANELEASE-001, TC-LANELEASE-002, TC-LANELEASE-003 | The per-lane key and fold are the change's structural premise: if the fold still groups by repository, a second lane is refused by a fold that cannot see it, and if the read gained a per-key loop, the atomicity argument is void. |
| 3 | TC-LANECAP-002, TC-LANECAP-003 | The ticket's two headline fixtures: two lanes in two worktrees, and single flight naming the holder from another worktree. They prove the capability the owner asked for and the guarantee the design must not lose. |
| 4 | TC-SYNCTAIL-002, TC-SYNCTAIL-003, TC-SYNCTAIL-004, TC-SYNCTAIL-005, TC-SYNCTAIL-006 | The sync tail is where a silent wrong answer is worst: a pull request on an unmergeable head is the defect the change exists to close, and a half-applied merge or a rebase would be undetectable downstream. Five refusal arms plus the happy path are the guard. |
| 5 | TC-SYNCTAIL-009, TC-SYNCTAIL-010 | Every other sync proof injects a runner; only the real-git arm proves the argv is one git accepts, and only the bounds case proves the tail cannot escalate or retry. |
| 6 | TC-SYNCFACT-001, TC-SYNCFACT-002, TC-SYNCFACT-004 | The durable fact is what admission reads and what the attempt folds: an ambiguous vocabulary (a refusal that looks like a record) would make "one iteration" unauditable. |
| 7 | TC-LANECLOSE-001, TC-LANECLOSE-003 | Removing another lane's worktree or logs is destructive and hard to detect after the fact; the mutant corpus is what makes the ordering load-bearing. |
| 8 | TC-LANEBUDGET-001, TC-LANEBUDGET-002, TC-LANEBUDGET-005 | The budget is the money-adjacent rule: fail-open on an absent balance admits unproven funding, and a `spend`-derived verdict would be silently wrong forever. |
| 9 | TC-BEHIND-001, TC-BEHIND-002, TC-BEHIND-003 | Operator-surface regressions are cheap to introduce (an extra read, a rendered line when absent) and expensive to notice; the byte-identity and posture proofs are the guard. |
| 10 | TC-MULTIREPO-001, TC-MULTIREPO-002, TC-MULTIREPO-003 | A misfiring refusal blocks a legitimate single-repository work item, and a missing one starts an invalid lane; the four unchanged-path arms are the counterweight. |
| 11 | TC-LOCKSTEP-001, TC-LOCKSTEP-002, TC-LOCKSTEP-003 | The lockstep proof is broad rather than deep: it is the merge gate that makes every other case safe to rely on, and it is the one place where "we did not change it" is measured. |
| 12 | TC-ERRTABLE-001, TC-NOSHELL-001, TC-PROMPTSURF-001, TC-PROMPTSURF-002 | Declared-growth pins: visible, gated, and easy to verify once the behaviour exists, but a drift here is a contract break for consumers and for the help inventory. |
| 13 | TC-DOCCHECK-001, TC-RELGATE-001, TC-SYNCFACT-003, TC-BEHIND-004, TC-LANECAP-004, TC-LANEBUDGET-003 | Content, release and edge arms: important for the phase-7 and release gates and for the honest-zero rules, with a low risk of being silently wrong. |

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| The cap-1 byte-identity claim decays: someone "improves" the detail with capacity text at cap 1, or reorders its fields, and every parser of the delivered detail breaks silently | H | TC-LANECAP-001 compares the detail and projection against a committed branch-point fixture, not against a computed value; TC-ERRTABLE-001 pins the row byte-identically; TC-LANECAP-006 asserts the `cap:`/`live:` append happens only above cap 1. The fixture is captured **before** the change (TP-R6) and updated only deliberately. |
| The per-lane fold is implemented as a per-lane **key** with a per-repository **grouping** (or the reverse), so a second lane is either invisible to admission or silently folded away | H | TC-LANELEASE-002 asserts two active leases, one per `(repository, ref)`, and lane-scoped release/takeover; TC-LANECAP-002 asserts two leases under two keys; TC-LANECAP-001 asserts the cap-1 fold is unchanged; TC-SYNCFACT-002 asserts the live-lane count used by admission is two when two lanes exist. |
| A verdict is decided outside the fence, so two concurrent claims both pass and the cap is exceeded | H | TC-LANECAP-005 uses the delivered fence latch: the parked invocation must re-decide from the in-fence read, and a pre-read implementation cannot survive the cap-2 and budget arms. The case asserts zero double-claims, not merely a refusal. |
| The sync is implemented as `refresh`'s rebase (the seam's existing sync-shaped operation), producing a branch the non-force push cannot push | H | TC-SYNCTAIL-002 asserts the merge argv contains no `rebase`/`refresh` and that the result has two parents; TC-SYNCTAIL-009 proves it against real git and asserts by argv scan that no rebase ran; TC-NOSHELL-001 pins the operation's argument surface. |
| The pull request is created before the sync, or on a head the sync replaced, so `pr-open` again refers to an unmergeable branch | H | TC-SYNCTAIL-002 step 8 asserts the head handed to the PR step equals the pushed head; TC-SYNCTAIL-003..006 assert the PR step is never reached on a refusal; CB-1 declares the observable route for the ordering (two product surfaces plus the act-level refusals). |
| A conflicted merge is left half-applied, so the lane's next attempt starts from a corrupt state | H | TC-SYNCTAIL-003 asserts the abort argv, an unchanged head, a clean index and no merge in progress; TC-SYNCTAIL-009 step 4 proves the same against real git. |
| Closeout removes a live sibling's worktree or sweeps its logs, which is destructive and silent | H | TC-LANECLOSE-001 asserts the sibling's worktree, branch, logs, lease and record are untouched after a full closeout; TC-LANECLOSE-002 refuses missing/foreign paths; TC-LANECLOSE-003 proves the removal-before-sweep and remove-another-worktree mutants fail by name. |
| The `behind` fact borrows a network read or an unbounded scan, changing a read-only operator surface into an I/O surface | H | TC-BEHIND-003 asserts zero network calls, zero fences, zero appends, zero deletions and at most two local reads per lane, with a per-lane (not per-row) count and no retry loop; TC-LOCKSTEP-003 asserts the delivered read counts are otherwise unchanged and uses bound-style assertions. |
| The multi-repository detection misfires on a plan read failure and refuses a legitimate single-repository work item | M | TC-MULTIREPO-002's four arms (absent, unreadable, unparseable, member-less) assert the unchanged path byte-identically and that no read failure becomes a refusal; TC-MULTIREPO-003 pins the one-member boundary. |
| A thirtieth prompt-required command is re-pinned inconsistently: one parity suite reads 30 and another 29, or an M1 snapshot page is rewritten instead of the ordinal statement moving with its row | M | TC-PROMPTSURF-002 asserts the whole pinning set reads 30, names the two captured mounting fixtures and the one `steer` base that must not move, requires the ordinal statement and its doc-conformance rows to move as one unit, and states the negative control. |
| A golden regeneration is used to "fix" the absent-arm byte identity, hiding a rendered line when the fact is absent | M | TC-BEHIND-002 forbids golden churn on the absent arms and asserts byte identity against the branch-point output; the testing strategy forbids blanket rewrites. |
| The budget derives from `spend`'s zero, so every lane is admitted and the money rule is decoration | M | TC-LANEBUDGET-005 asserts zero spend reads behaviourally and structurally, and that the verdict is insensitive to the spend figure. |
| The record/answer vocabulary collapses: `sync-budget-exhausted` becomes a recorded outcome, or a record is written for a refused second merge | M | TC-SYNCFACT-004 pins both sets and asserts the answer-only refusal appends nothing and folds nothing; TC-SYNCFACT-001's validator refuses a fifth record token; TC-SYNCFACT-003 arm C asserts the admission read sees nothing for a refused merge. |
| The two-worktree fixtures make the suite slow or flaky (real git, real directories) | L | The fixtures are one clone and at most two linked worktrees, created once per suite with the delivered helper, disposed afterwards; no case asserts a duration; the acts under test stay injected so no second process is spawned. |
| The delivered suites' mechanical fixture additions are misread as behavioural updates, so a real regression is "fixed" by editing a delivered expectation | M | Every `Existing - Update` row names the delivered cell it extends, and §7's broad note states that the expected diff is the mechanical fixture facts plus the count re-pin; anything else is a defect. TC-LOCKSTEP-001 compares verdict tuples against a baseline rather than accepting a green run. |

### 8.2 Assumptions

- **The transports are injectable at the delivered seams.** The child runner for the merge and push families, the store, the clock, the dispatch `delay`, the CI check-run read and the plan reader are injection points; no new test-only configuration key is introduced. The two-worktree and real-git fixtures are the declared exceptions where git itself is the subject.
- **The lease, lane, park and lane-push record shapes are the delivered ones**, extended additively. The sync record is a new family with a builder in the same shape, so a fixture can seed it without a new identity source.
- **The state root is the clone's**, resolved over the common git directory, so a lease written from one linked worktree is visible to a dispatch started in another (the premise of TC-LANECAP-003, which asserts the equality rather than assuming it).
- **The delivered commit-range gate ignores merge subjects** under the repository's conventional configuration, so an append-only sync merge does not fail it. This is asserted against the delivered script itself - `TC-SYNCTAIL-009` step 6 for `PASS`/`SKIP`, `TC-SYNCTAIL-004` for `FAIL`/`ERROR` - and on the ordered instruction (`TC-SYNCTAIL-011`); no typed gate port exists or is asserted (TP-R7).
- **The delivered `github-check-runs` read can answer the pushed head's required checks** within the injected bound, and a repository whose CI outruns the default raises `lane.ci-wait` as configuration.
- **The delivered closeout production-composition pattern extends** to two live lanes (a temporary repository with a squash landing and a delivery worktree per lane), as the GH-404 suite already does for one.
- **`TDR-0080` lands inside this change** through `@decision-advisor`, so TC-DOCCHECK-001 can assert it as an artifact of the change.
- **The five fixed-group packages are the lockstep changeset set**, all minor, as the delivered release check declares.
- **`lane.disable-worktrees` remains a declared configuration exception**, not a supported parallel configuration (R-2): no case asserts two lanes in one checkout.
- **The bash wrappers and the engine's ensure-push are out of test scope beyond documentation**; their delivered suites stay authoritative.

### 8.3 Test-Plan Readings, Residuals, and the Accepted Coverage Boundary

**Test-plan readings** (where the spec is deliberately silent, this plan chooses and declares the choice so the delivery is not left to guess):

| # | Reading | Where the spec leaves room | What this plan asserts |
|---|---------|---------------------------|------------------------|
| TP-R1 | An invocation that **fetched** writes one record, including `up-to-date`, which carries no `iteration` and no `headAfter`; `sync --check` writes none | Spec F-4 says "one record per sync invocation that performed an act ... a record is written only for an invocation that fetched", and the record set includes `up-to-date`, but the up-to-date arm's record is not spelled out | TC-SYNCTAIL-001 asserts `recorded: true`, `iteration` absent, `headAfter` absent; TC-SYNCTAIL-007 asserts `recorded: false` for `--check`; TC-SYNCFACT-001 asserts the presence rules. A delivery that writes no record for `up-to-date` would fail these cases and must change the reading openly, not silently |
| TP-R2 | The human rendering of `behind`: one additive `behind=<bool>` line/cell per lane row, appended after the delivered fields; the machine key is a boolean present-or-absent, never `null` or `false`-by-default | Spec DM-7 declares the fact's typing and absence but not its textual form | TC-BEHIND-001 asserts presence and the additive position; TC-BEHIND-002 asserts the absent form is byte-identical; TC-BEHIND-003 asserts the fact carries no path or SHA |
| TP-R3 | The post-sync gate verdict is **not** a sync record outcome: after a gate `FAIL`/`ERROR` the record remains `outcome: synced` with `iteration: 1`, and the tail names the gate verdict in its answer and message | Spec F-5 says the gate re-runs and a failure stops the tail, and DM-4's record set has no gate value | TC-SYNCTAIL-004 asserts the record stays `synced`, that no new kind or field carries the gate verdict, and that the tail names it |
| TP-R4 | The multi-repository refusal's ordering against nomination, owner-hold and preflight is **not** constrained; the asserted order is only "before claim, spawn, resume, worktree, record", after one bounded plan read | Spec F-8 names the order relative to the claim and the session acts, not relative to the other pre-session predicates | TC-MULTIREPO-001 asserts exactly the named order (zero claim invocations, zero spawns/resumes/worktrees/appends) and one plan read; it makes no claim about the others |
| TP-R5 | The two-worktree fixtures and the real-git suite build temporary clones and linked worktrees through the delivered `addWorktree` seam with the delivered fixture's isolated git configuration; every other transport stays injected | Spec F-1/F-2 declare real worktrees per lane; the testing strategy forbids network and wall-clock dependence but not local git | TC-LANECAP-002/003 assert two real worktrees and a clean main checkout; TC-SYNCTAIL-009 asserts real argv; every other case stays injected |
| TP-R6 | The cap-1 byte-identity baseline is a committed fixture captured from the branch point **before** the cap work starts: `tests/fixtures/dispatch/lease-conflict-cap-1.json` (the delivered detail string and `conflict` projection) | Spec AC-F1-1 and NFR-1 require byte identity with today, but "today" is not a test artifact until it is captured | TC-LANECAP-001 compares against the fixture; the delivery records in its pm-notes that the fixture predates the change, so a later "regeneration" of it is visible as a contract change rather than a fix |
| TP-R7 | The post-sync commit-range gate is a **lane-run instruction, not a typed port**: the tail's ordered instruction runs the delivered `./scripts/lint-commit-range.sh --base <base>` as a lane act over the new range, and its verdict (`PASS`/`SKIP`/`FAIL`/`ERROR`) is an **observed fact** that continues or stops the tail. The typed stack delivers no gate act: a dispatch-flow module naming a script path would break the static no-shell invariant's first rule, and a typed gate would need a spec amendment (an answer member or a new flag) | Spec F-5 and Appendix C order "the post-sync commit-range gate" in the tail and keep `sync <ref>` to fetch/test/merge/record/answer; the spec names no gate seam, and the code truth has no typed invocation of that script | TC-SYNCTAIL-002 step 5 and TC-SYNCTAIL-010 step 2 assert the ordered instruction runs the gate once over the new range **and** that the typed stack runs none (zero child invocations of the script, no script-path literal); the refusal arms (`FAIL`, unresolved `ERROR` stop with no pull request) are asserted on the instruction (`TC-SYNCTAIL-011` step 3) and the gate's own four verdict cells are proven by the delivered script (`TC-SYNCTAIL-009` step 6, `TC-SYNCTAIL-004`). A delivery that adds a gate port is declared drift: it needs that spec amendment, a no-shell ruling and this plan's update, in that order |
| TP-R8 | `sync <ref> --check` with **no recorded base head** answers `failed` with the delivered `cause: unclassified` (inside the five-value answer set, no sixth token), exit `1`, `recorded: false`, appends no record, and **guesses no base** from the checkout; a tail that itself recorded no base head skips the post-final re-check | The spec states the comparison base ("the base head the lane's last fetch recorded") but a lane that never fetched - or whose only invocations were answer-only refusals - has none, and the tail's step 7 has nothing to compare | TC-SYNCTAIL-007 arm C asserts the answer, the absent `recordedAt`, the zero appends, the absent base resolution and the arm D skip rule; TC-SYNCTAIL-008 step 3 asserts the same arm holds the machine presence rules; a sixth answer token or an inferred base is a failure of these cases |

**Declared residuals** (spec-declared, not coverage gaps):

| # | Residual | Where declared | How the plan handles it |
|---|----------|----------------|-------------------------|
| R-1 | The `behind` indicator under-reports while the local base is stale, because it compares against the lane's last fetched head; it is an advisory fact, never a merge authority | Spec F-6, DEC-6, RSK-7 | TC-BEHIND-004 arm C asserts the under-report **as declared** (the recorded head is used, not a newer local head), and TC-SYNCTAIL-002/007 assert that the tail fetches at the moment mergeability matters and that `merge.sync-required` remains the backstop |
| R-2 | With `lane.disable-worktrees`, the cap can still admit a second lane in one checkout; that configuration exception is declared, not supported, and cap 1 is the default | Spec RSK-1's residual column | No case asserts two lanes in one checkout (§1.2). The supported parallel configuration - one worktree per lane - is proven by TC-LANECAP-002, and the shipped default keeps a repository single-lane |
| R-3 | The owner's numeric expectations (up to 5-10 % added spend; two to three times faster delivery) are observations measured on a real pair after landing, recorded in the pm-notes, not gates | Spec §4.1, §10, §18; the ticket's "Owner-stated numbers, to be measured" | No case asserts a duration or a cost. TC-DOCCHECK-001 does not require them; the delivery records them as observations |

**Accepted coverage boundary** (one, and not a spec defect):

| # | Boundary | Why it stands | How this plan covers what is coverable |
|---|----------|---------------|----------------------------------------|
| CB-1 | "The pull request is created only on a head that passed" cannot be observed as a seam: the create/update act belongs to `@pr-manager` (a prompt-instructed agent step), and no delivered seam exposes a session's final message or its PR call as a value | Spec F-5 places the contract on the `pr_creation` tail and on the agent definitions; asserting a session's obedience would invent a capability the system does not have (and GH-416's plan declared the same boundary for the final message) | Three complementary assertions: (i) the **act-level** refusals - every refusal arm asserts the sync/push/gate/CI act exits with a named refusal and that no further act of the tail ran (TC-SYNCTAIL-001..007, TC-SYNCTAIL-010); (ii) the **ordered instruction** on both product surfaces, pinned by position with a planted inversion that must fail the pin (TC-SYNCTAIL-011), plus the prompt-conformance rule set (TC-PROMPTSURF-001 step 6) and the surfaces review (TC-DOCCHECK-001 step 4); (iii) the **head identity** - the head the PR step is given equals the pushed head, and on every refusal there is no such head (TC-SYNCTAIL-002 step 8, TC-SYNCTAIL-003..006) |

No open question remains. Every reading is declared above, the one boundary is stated with its covering route, and the three residuals are spec-declared rather than accepted gaps. Nothing here blocks the Definition of Ready.

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-11-27 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Initial test plan from the completed GH-412 specification (§17 AC-F1-1..AC-F9-2): 48 cases across 14 families - TC-LANELEASE-001..003 (the lane lease, the per-lane fold, the claim's read posture), TC-LANECAP-001..006 (the cap-1 byte pin, the cap-2 two-worktree fixture, cross-worktree single flight, the `repo-exclusive` full-slot rule, the atomic interleaving, the pre-session refusal shape), TC-LANEBUDGET-001..005 (the fail-closed absent balance, the exact arithmetic, the zero floor, the four keys' validation and defaults, the no-`spend` prohibition), TC-SYNCFACT-001..004 (the record, the consumed-iteration refusal, the three no-consumption arms, the two vocabularies and the fold), TC-SYNCTAIL-001..011 (the up-to-date arm, the behind fixture, the four refusal arms plus the CI arms, the `--check`, the command contract, the real-git argv, the bounds, the ordered tail), TC-BEHIND-001..004 (presence, absence, posture, comparison base), TC-LANECLOSE-001..003 (the per-lane fixture, the refusals, the ordering mutants), TC-MULTIREPO-001..003 (the refusal, the unchanged path, the member-ref boundary), TC-LOCKSTEP-001..003 (the delivered lease outcomes, the slot arithmetic, the read counts), TC-PROMPTSURF-001/002 (the thirtieth command, the pinned counts and tails), TC-DOCCHECK-001 (the pages and TDR-0080), TC-ERRTABLE-001 (three rows, one untouched row, the closure pins), TC-NOSHELL-001 (the sync acts under the no-shell regime) and TC-RELGATE-001 (the lockstep changeset). Every AC is covered by at least one case; the ticket's six criteria and the amendment are mapped in §3.1; six test-plan readings (TP-R1..TP-R6 as first drafted; TP-R7 and TP-R8 added at 1.1), three declared residuals (R-1..R-3) and one accepted coverage boundary (CB-1) are stated in §8.3. |
| 1.1 | 2026-11-27 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | PM rulings on the implementation plan's cross-artifact findings, with no AC or family added or removed: **R1/I-11** the post-sync gate is a lane-run instruction over the delivered `scripts/lint-commit-range.sh`, not a typed port - the gate-port seam is removed from `TC-SYNCTAIL-002` step 5, `TC-SYNCTAIL-004` and `TC-SYNCTAIL-010` step 2 (and from the 001/003/005/006 preconditions), the tail now asserts the ordered act plus the verdict as an observed fact, the typed stack is asserted to run no gate, the `FAIL`/unresolved-`ERROR` refusal arms are kept, and TP-R7 declares the reading; **R2/I-13** consumption is any record in the lane's family - `TC-SYNCFACT-002` gains the decisive `synced`-then-`up-to-date` arm, `TC-SYNCFACT-003` arm D is narrowed to an `up-to-date`-only family, and the AC-F4-1 cell and NFR-5 row follow; **R3/I-15** the budget refusal is pre-act - `TC-SYNCFACT-004` step 2 and `TC-SYNCTAIL-008` step 6 assert `sync-budget-exhausted` with **zero** fetch/merge/push calls (a recording transport), no record, and `--check` still available; **R8/I-3, I-10, I-14** the GH-416 evidence-push pin re-key in `tests/checks/lane-push-surfaces.test.ts` is named in `TC-SYNCTAIL-011` step 7 and `TC-PROMPTSURF-002`, the non-existent `tests/structure/entrypoint-composition.test.ts` is replaced everywhere by `tests/behaviour/entrypoint-composition.test.ts` and `tests/structure/entrypoint-bin.test.ts`, and `TC-SYNCTAIL-003` step 6 follows TP-R1 (a second fetching conflict appends a second `conflicted` record; only the answer-only refusal appends nothing); **R4/I-4** `TC-SYNCTAIL-009` step 8 asserts the sync operation is a declared member of `MERGE_GIT_OPERATIONS` with its two exact pins moved by one and the no-force-capable pattern pin still green; **R9/I-12** `TC-SYNCTAIL-007` arms C/D and `TC-SYNCTAIL-008` step 3 add `sync <ref> --check` with no recorded base answering `failed`/`unclassified`, appending nothing, guessing no base and skipping the tail's re-check, declared as TP-R8. §8.3 now carries TP-R1..TP-R8; the scenario set is unchanged (48 cases), as is every AC mapping. |

## 10. Test Execution Log

| TC ID | Run Date | Result | Notes |
|-------|----------|--------|-------|
| — | — | — | Populated during the delivery phase and the quality-gates phase; gate evidence recorded with `TMPDIR=$PWD/tmp/tmpdir`. TC-DOCCHECK-001 is manual and recorded in the change's pm-notes `notes:` evidence. |
