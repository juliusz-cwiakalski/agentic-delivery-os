# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-472
Date: 2026-12-12
Pause Required: no

## Reproduction

- Ticket read with `gh issue view 472 -R juliusz-cwiakalski/agentic-delivery-os --comments`. The owner intent, the 2026-12-08 clarification (live/queued lane scope; line-A stays serial; the CEO scope matrix is the manual guard) and the 2026-12-10 cost requirement (N concurrent appends, no caller-visible refusal within the bound, exactly one refusal after it) were read.
- Bundle read with `jaiship context bundle --for pre-code-reader --ref GH-472` at revision 7 (sha256:e6ac42c...d6a). The bundle serves no ticket body (tracker read not supplied), so the ticket was read directly. The contract, goal, facts, criteria, decisions, proofs, work and flags were then fetched by section.
- `jaiship plan validate GH-472`: valid, artifact=yaml:chg-GH-472-contract.yaml, tier=full, readyForDevelopment=true. `jaiship lint change GH-472`: pass (only ci-mirror-missing warnings). `jaiship preflight GH-472`: pass, 7 checks, 0 misses; every cited verify command ran green on the base.
- `jaiship state --help` lists repair/migrate/apply/verify; `jaiship state fence status` refuses fallback.invocation. `jaiship queue reconcile --help` lists only `--ref`. Both confirm VFACT-07/VFACT-18.
- `jaiship queue list --json` on the observed host: entries=39, leases=16, parks=15, daemon-unreachable, plan next=0. The active lease records with no queue entry are GH-337, GH-382, GH-394, GH-412, GH-427, GH-435, GH-464, GH-474 (8 orphans); GH-495 is the live sibling (heartbeat age about 0). This reproduces the ticket's orphan-lease symptom and identifies the operational target.
- The holderless state fence itself could not be observed because the base has no `state fence status`; that fact rests on the pm-notes evidence and is not independently reproduced here.
- Code checks reproduced the cited facts at the base: acquireFence is bounded and has no staleness check (`packages/core/src/state/index.ts:1259-1315`); recoverFence refuses absent/live and is reachable only from coordinator/supervisor loops (`:1345-1365`); the coordinator already recovers once and retries (`coordinator.ts:637-644`); the lane claim refuses only on the numeric cap and reads no declared scope (`queue.ts:2312-2331`); step 4 consults any live ref (`queue.ts:2354-2366`); claimDispatchLease writes worktree-scope leases; runDispatch releases only the lease on failure (`dispatch.ts:2885-2890`); releaseQueueLease refuses an unobserved ref (`queue.ts:2839`); the queue reconcile grammar has no lease arm (`packages/cli/src/commands/queue.ts:522-590`).
- Tests reproduced as the source of the plan gaps: `state-concurrency.test.ts` already drives 20 concurrent appenders and exactly the ticket's cost acceptance (2); `state-fence.test.ts:205,264` asserts a stale fence makes acquireFence refuse; `coordinator-claim-stale-fence.test.ts:25,42` and `coordinator-escalation-failed.test.ts:69` expect recoverFence count 1; `dispatch-parity-admission.test.ts:79` (TC-ADMIT-002) and the `admission-sync-iteration-consumed` parity row assert the old any-other-ref refusal; `queue-reference-page.test.ts:163` asserts `other ref, any holder`.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: FAIL

## Findings

1. [critical] design — `chg-GH-472-contract.yaml` AC-01 / DEC-01 (RFIND-01)
   Gap: acquire-time recovery removes a fence it observed stale without re-checking it at removal. A second acquirer can observe stale, lose the race to a writer that removes it and acquires a fresh fence, then remove that live fence. AC-01's "No call removes a fence it did not observe as stale" permits this. The same step cannot re-acquire under `--no-wait` if the implementation `continue`s into the bounded loop (maxAttempts=1). The never-steal predicate is not testable as written.
   Suggested remediation target: contract
   Suggested fix: require a re-read (token/acquiredAt) immediately before removal, or a compare-and-remove; fall through to the create attempt after recovery so `--no-wait` lands; add the interleaving seam and test.

2. [major] data — `chg-GH-472-contract.yaml` AC-01/PROOF-01; ticket cost requirement (RFIND-02)
   Gap: the `data` flag's "a concurrency rehearsal" add-on is unscheduled. The ticket's 2026-12-10 acceptance (2) requires a test driving N concurrent appends with no caller-visible refusal within the bound and exactly one refusal after it; no AC, proof, work phase or verify does this. `tests/behaviour/state-concurrency.test.ts` already has the 20-writer shape and is neither declared nor run by any phase verify.
   Suggested remediation target: contract
   Suggested fix: add the concurrency criterion/proof and cite the 20-writer suite (plus a stale-fence interleaving) in PH-01.

3. [major] coverage — `tests/behaviour/state-fence.test.ts:205,264`; coordinator claim/escalation tests (RFIND-03)
   Gap: the plan omits the existing suites that encode the pre-change behavior and will fail after AC-01. `state-fence.test.ts` asserts a stale fence makes `acquireFence` refuse and recovery explicit; `coordinator-claim-stale-fence.test.ts:25,42` and `coordinator-escalation-failed.test.ts:69` expect `recoverFence` count 1, which acquire-time recovery makes 0. None is declared read/write or named by a verify command.
   Suggested remediation target: contract
   Suggested fix: declare and update these suites in PH-01 (and decide whether the coordinator's explicit recoverFence branch is kept or removed).

4. [critical] design — `chg-GH-472-contract.yaml` AC-03 / DEC-06; `packages/cli/src/production.ts:6469` (RFIND-04)
   Gap: the contract does not say how a live lane's declared scope is read. Lane leases carry no paths; the composed plan read resolves the invoking checkout's `doc/changes`; a sibling lane's unmerged contract lives in its own worktree. An unreadable plan reads empty, so overlap admission fails open exactly when a live lane's scope matters.
   Suggested remediation target: contract
   Suggested fix: name the live-scope source (recorded lane worktree path, a shared read root, or a queue-carried scope) and prove the cross-worktree read; otherwise disjoint/overlap admission cannot be implemented as specified.

5. [major] design — `packages/core/src/app/queue.ts:2287` runClaimFence; AC-03/DEC-06 (RFIND-05)
   Gap: the declared-scope read runs inside `claimQueueLease`'s admission, inside `runClaimFence`. The plan read is filesystem I/O, so the state fence is held across reads for every live lane, lengthening the critical section the owner requires to stay a short per-write transaction. The contract neither places the read outside the fence nor bounds it.
   Suggested remediation target: contract
   Suggested fix: read declared scopes before the fence and re-check only the lease snapshot inside, or state and bound the in-fence read.

6. [major] contract — `chg-GH-472-contract.yaml` goal/scope (line 16), AC-03 (RFIND-06)
   Gap: the goal claims "a live repo-exclusive lease keeps line-A delivery serial", but dispatch lane claims write worktree-scope leases; the repo-exclusive lease is the operator/daemon `queue claim`, not a dispatch line-A lane. The pm-notes record "no lane-kind/line-A in code", and the ticket says the CEO scope matrix is the manual guard. No AC or proof tests line-A: TC-03 can pass while line-A is not serial.
   Suggested remediation target: contract
   Suggested fix: state line-A serialization as the CEO's operational guard (not a lease mechanism), or add a line-A marker and a criterion/proof; do not claim the repo-exclusive lease preserves it.

7. [major] coverage — `tests/conformance/dispatch/dispatch-parity-admission.test.ts:79`; parity rows; `tests/checks/queue-reference-page.test.ts:163` (RFIND-07)
   Gap: the plan omits the existing admission consumers the change invalidates. TC-ADMIT-002 (a live other-ref lease refuses) and the `admission-sync-iteration-consumed` parity row (a consumed sync on GH-347 refuses GH-412) will fail; the queue page test asserts the old `other ref, any holder` row. None is declared in PH-02/PH-03 or run by a verify.
   Suggested remediation target: contract
   Suggested fix: declare and update the parity registry/fixtures and the queue page test; add them to the phase verify set.

8. [major] process — `chg-GH-472-contract.yaml` PH-01..PH-04 (RFIND-08)
   Gap: the `data` flag's "acceptance tests written first" add-on is unmet. PH-01..PH-04 are coder/doc-syncer only and declare no acceptance-author executor or acceptance test path; `CONTRACT_EXECUTORS` already allows `acceptance-author`.
   Suggested remediation target: contract
   Suggested fix: add an acceptance-author-before-coder phase/test path for the fence and lease behavior.

9. [major] process — `chg-GH-472-contract.yaml` flags / PH-01, PH-02 (RFIND-09)
   Gap: the `thin-coverage` flag's "characterization tests first" add-on is unmet. The plan reads existing suites but schedules no characterization step or characterization test before the acquireFence/queue changes; PH-01-S03 and PH-02-S04 add only post-change behavior tests.
   Suggested remediation target: contract
   Suggested fix: add a characterization step that pins the current fence/claim behavior before modification, with its own verify.

10. [critical] data — `chg-GH-472-contract.yaml` AC-06 / DEC-09 / PROOF-06 / RSK-04 (RFIND-10)
    Gap: AC-06/DEC-09/PROOF-06 release every active lease whose ref has no queue entry, including a fresh lease whose entry was removed while its lane still runs. PROOF-06 calls that the #495 class, but #495 is dead-CLI/no-lane-record, not a live lane. Releasing a running lane's lease can admit an overlapping lane and double-write; the mitigation does not mitigate.
    Suggested remediation target: contract
    Suggested fix: bound the sweep to stale/terminal lanes or require an explicit operator confirmation; correct the risk classification and proof notProven.

11. [major] process — `chg-GH-472-contract.yaml` PH-04 (line 299), PH-04-S02 (RFIND-11)
    Gap: PH-04 names `executor: doc-syncer` but PH-04-S02 adds `tests/behaviour/lane-admission-spec-current-truth.test.ts` and `.changeset/gh-472-...-minor.md`. The doc-syncer prompt forbids source/test changes and limits its surface to `doc/**`, excluding `tests/` and `.changeset/`. The phase cannot be delegated as written.
    Suggested remediation target: contract
    Suggested fix: split the test/changeset into a coder step/phase, or change the executor of PH-04-S02.

12. [major] contract — `chg-GH-472-contract.yaml` AC-07; `doc/planning/oss-tooling/milestones/m1/commands/dispatch.md` (RFIND-12)
    Gap: AC-07 and `goal.docs` name the state and queue command pages for the failed-dispatch worktree cleanup, but that behavior belongs to the dispatch command reference page, which is neither in `goal.docs` nor updated. The current-truth dispatch page remains stale; the state/queue pages are the wrong home.
    Suggested remediation target: contract
    Suggested fix: add the dispatch page to `goal.docs` and AC-07/PH-03, and stop claiming the state/queue pages state the cleanup.

13. [minor] coverage — `chg-GH-472-contract.yaml` PROOF-02/TC-02, PROOF-07/TC-07 (RFIND-13)
    Gap: no declared verify runs the new proof tests. PH-01/PH-02/PH-03 cite pre-existing suites; PH-04 `spec-truth` runs `state-spec-current-truth.test.ts`, not the new `lane-admission-spec-current-truth.test.ts` (TC-07). PROOF-02's help/page clause is not in TC-02. The `verify-citation-budget` note relies on an unstated DoD run of the new files.
    Suggested remediation target: contract
    Suggested fix: name a DoD/verify command that runs every new proof file, and put the help/page clause in the proof's cited test (or cite the help test).

14. [minor] contract — `chg-GH-472-contract.yaml` AC-03/DEC-04/PROOF-03 (RFIND-14)
    Gap: the ticket says a live/queued lane's declared scope; the contract proves only live leases and PROOF-03 marks the queued candidate notProven without an owner-facing disposition. The claim-time fence re-check makes the exclusion safe, but the ticket divergence needs a recorded answer.
    Suggested remediation target: contract
    Suggested fix: record the queued-candidate exclusion as a change decision addressed to the ticket wording, or add a queue-time admission rule.

15. [minor] contract — `chg-GH-472-contract.yaml` AC-04/PROOF-04 (RFIND-15)
    Gap: AC-04's "when A claims again" expects `queue.sync-budget-exhausted`, but `claimQueueLease` refuses a live same-ref lease with `queue.single-flight` before the sync step. The scenario is unreachable while A's lease is live; the test must release or expire A first.
    Suggested remediation target: contract
    Suggested fix: state the lease-state precondition in AC-04 and the test plan.

16. [minor] design — `packages/core/src/app/dispatch.ts:1197-1213,2885`; AC-05/API-7 (RFIND-16)
    Gap: `runDispatch`'s failure result carries only an error, not the provisioned worktree path or created fact. AC-05/API-7 are implementable only if the CLI composition retains the `provisionWorktree` result; the contract does not state that. The dirty-worktree-refusing `removeWorktree` seam is reachable in `production.ts`, so the gap is the unstated capture, not the seam.
    Suggested remediation target: contract
    Suggested fix: state that the composition records the provisioning result (path + created) for the run and cleans up from it; or return the fact on the failure result.

17. [minor] contract — `packages/cli/src/commands/queue.ts:522` grammar; AC-06/API-5 (RFIND-17)
    Gap: the existing grammar is `queue reconcile [--ref <ref>]`; adding `--leases` leaves the both-flags form undefined (entry reconcile for one ref plus lease sweep for all, or a refusal). AC-06/API-5 do not state it, and the queue help/page tests assert the old synopsis.
    Suggested remediation target: contract
    Suggested fix: state the both-flags disposition and update the queue help/page tests.

## Root-cause groups

1. AC-01 recovery semantics and testing (RFIND-01, RFIND-02, RFIND-03): the recovery is placed without a removal-time re-check, the ticket's N-concurrent rehearsal is unscheduled, and the existing suites that encode the old behavior are omitted.
2. AC-03 admission source, fence duration and line-A (RFIND-04, RFIND-05, RFIND-06, RFIND-07, RFIND-14, RFIND-15): the live-lane scope source is unstated, the plan read extends the fence, the line-A mechanism is misattributed, the queued-candidate divergence is unrecorded, the admission parity/page consumers are omitted, and AC-04 omits the live-lease precondition that makes its expected refusal reachable.
3. Unmet flag add-ons (RFIND-08, RFIND-09): no acceptance-author-before-coder path and no characterization-tests-first step.
4. AC-06 orphan-lease safety and grammar (RFIND-10, RFIND-17): the sweep can release a running lane's lease, and the both-flags grammar is undefined.
5. Documentation/verification coverage (RFIND-11, RFIND-12, RFIND-13): the doc-syncer executor owns a test and changeset, the dispatch command page is omitted, and the new proof files are not run by a declared verify.
6. AC-05 provisioning-fact capture (RFIND-16): the composition must retain the provisioning result; the seam itself is real.
