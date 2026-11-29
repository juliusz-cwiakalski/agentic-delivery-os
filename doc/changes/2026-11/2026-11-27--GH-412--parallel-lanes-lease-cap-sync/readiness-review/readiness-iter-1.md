# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-412
Date: 2026-11-27
Pause Required: no

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Counts: 25 findings - 2 critical, 10 major, 11 minor, 2 nit. No prior readiness record exists for this change, so nothing is persistent or deduplicated.

## Verification performed

- Ticket #412 loaded (body, milestone M4, plus the three owner comments; all three are `OWNER` association): six required behaviours, six acceptance criteria, the multi-repository amendment, the vocabulary line, the delivery notes.
- Artifacts read in full: spec 1.2 (819 lines), test plan 1.1 (1884 lines, 48 TCs), plan v1.0 (2295 lines, 9 phases), pm-notes (R1-R10, intake decisions).
- System truth read where a claim depended on it: feature-dispatch-engine.md, feature-scheduling-engine.md, feature-closeout.md, feature-merge-verify-deploy.md, TDR-0050, ODR-0006, plus the cited source and test lines.
- Pins and counts the plan asserts were checked in the tree and are accurate: 29 prompt-required commands with `push` last; error table 173 with 5 dispatch and 7 queue rows; two-segment allowlist 72; contract baseline 173/94; `MERGE_GIT_OPERATIONS` seven members with its two exact pins; `DISPATCH_MAX_EVIDENCE_REFS` 16 with a delivered reserved maximum of seven (so nine is right); 43 command pages; the five-package lockstep group; `tests/fixtures/steer/mounting.ts` at 22 to 23; the GH-416 evidence-push pin at `lane-push-surfaces.test.ts:36` and `:43`; TDR-0079 as the highest record, so TDR-0080 is the next free id; the composition suites at `tests/behaviour/entrypoint-composition.test.ts` and `tests/structure/entrypoint-bin.test.ts`.
- On paper the trace is complete: every ticket criterion and the amendment map to an AC, every AC maps to at least one TC, and every AC and TC has one plan phase.
- Rulings R1-R10 were checked for being carried: the spec and the test plan carry them; the plan does not (finding 13).

## Findings

1. [critical] spec_completeness / cross_artifact_consistency — spec#F-4 "The budget", F-5 "The pre-act iteration check", Appendix C step 1; plan#phase 5 item 2 (I-15)
   Gap: A lane whose iteration is spent answers `sync-budget-exhausted` for every default-form invocation, before any act. A lane whose sync succeeded and whose tail then stopped downstream (gate FAIL or ERROR, refused push, red, pending or unknown CI) therefore stops at step 1 on every re-entry, although its branch already contains the base. It can never reach the pull request step again. No AC, TC, risk or recovery path covers tail re-entry; TC-SYNCTAIL-005 and TC-SYNCTAIL-006 stop at the refusal. Ticket requirement 4 and AC-3 are defeated on this path.
   Suggested remediation target phase: specification
   Suggested fix: Define re-entry. For example, on a spent lane the default form still performs the bounded fetch and behind test and answers `up-to-date` when the branch contains the base, refusing only when a merge would be needed; or the tail skips step 1 when the newest record is `synced` and the local `--check` is up to date. Add an AC and one TC per downstream stop, and a risk row.

2. [critical] spec_completeness — spec#F-5 "The synced-head push and the CI-green read", §8.1 (no invocation), DM-10; plan#phase 5 (I-5 home); test-plan#TC-SYNCTAIL-002 step 7, TC-SYNCTAIL-006
   Gap: The CI-green read before the pull request has no surface the lane can invoke. `verify gates` resolves the open pull request first and leaves the check-run read `not-attempted` without one (`packages/cli/src/commands/verify-gates.ts:300-345`), and it evaluates lifecycle and PR gates that cannot pass at `pr_creation` (its reference page: "phases 11/11"); `pm.md` never invokes it. `sync`'s declared grammar and answer carry no CI member. R5 left the home as "verify-gates command and/or the sync use case", and neither works as specified. "CI is green on the pushed head" (ticket requirement 4, owner comment) is undeliverable as written, and TC-SYNCTAIL-002 step 7 and TC-SYNCTAIL-006 have no seam to bind to.
   Suggested remediation target phase: specification
   Suggested fix: Amend the spec to name the surface and its answer: a CI-by-head read that needs no pull request (a declared flag or answer member on `sync`, a dedicated command, or a CI-only mode of `verify gates`), with its existing verdict and reason tokens mapped to green, red, pending and unknown. Then re-anchor TC-SYNCTAIL-002 step 7, TC-SYNCTAIL-006 and the plan's phase 5 home.

3. [major] system_spec_consistency / plan_code_area_coverage — spec#§16 "Merge adapter", Appendix A, §13; plan#phase 4
   Gap: The fetch is placed inside `packages/adapters/src/git/merge.ts`, whose delivered contract is "Fixed argv, no shell, no network, no remotes" (`merge.ts:1-7`). That contract is pinned: `tests/checks/merge-branch-read-scan.test.ts:97-111` asserts "no fetch exists on the merge path" (`expect(seam).not.toMatch(/"fetch"/u)`), and system truth says `merge` performs no fetch (`feature-merge-verify-deploy.md:419`, `:488`). No `git fetch` exists anywhere in the typed stack today, so this is the adapters' first remote-read act; the spec's declared-growth list (G-8, §1) omits it. Neither the plan's phase-4 scope nor the test plan names the scan suite, so the gate goes red or the pin gets evaded.
   Suggested remediation target phase: specification
   Suggested fix: Decide and declare the fetch's home: a separate fetch seam in the house style of `push.ts`, or an explicit recorded widening of the merge seam's contract. Reuse the push seam's non-interactive and remote-name guards. Then, in delivery_planning, add `tests/checks/merge-branch-read-scan.test.ts` to scope and record the ruling in TDR-0080.

4. [major] system_spec_consistency / cross_artifact_consistency — spec#§2.1 "Per-work-item single flight is already one identity", Appendix A bullet 2; test-plan#TC-LANECAP-003 step 4; plan#I-8 (R6), phase 2 step 1
   Gap: The artifacts describe a pre-claim predicate (`dispatchAdmissionRefusal`) as the dispatch family's delivered refusal path. The production binding calls `claimDispatchLease` only (`packages/cli/src/production.ts:4955-4963`); `dispatchAdmissionRefusal` is invoked by no production module. The single-flight and lease-conflict verdicts are produced inside the fence (`queue.ts:2151`, `:2176-2225`; TDR-0050 C-2; `feature-dispatch-engine.md:106`). So TC-LANECAP-003 step 4 ("the claim port records zero invocations") contradicts spec F-2 step 1 and AC-F1-3 ("the claim refuses"), and could be satisfied only by reintroducing the pre-read TDR-0050 removed. R6 retires an arm that is not on the production path.
   Suggested remediation target phase: specification
   Suggested fix: Correct §2.1 and Appendix A to the in-fence truth. In test_planning re-express the step as "the claim port is invoked exactly once; no lease, lane, attempt or event is appended". In delivery_planning rewrite I-8 and phase 2 step 1.

5. [major] cross_artifact_consistency / test_traceability — spec#F-6, NFR-6, F-9 "Bounded read posture", DM-7; test-plan#TC-LOCKSTEP-003 step 2 against TC-BEHIND-003 step 5; plan#header fence, phase 6
   Gap: The `behind` fact needs the lane's newest `dispatch.lane-sync` record, which is a fourth record-family read on each surface. Plan phase 6 says so, but the spec's NFR-6 bounds the surfaces to "the delivered lane read plus the delivered park and lane-push reads", TC-LOCKSTEP-003 step 2 asserts "the delivered three bounded record reads ... and no new record read class", and TC-BEHIND-003 step 5 grants the read to `lanes` only. System truth pins three reads and "no process start" (`feature-dispatch-engine.md:672-681`; `dispatch-operator-posture.test.ts:193`; `dispatch-operator-status.test.ts:380`).
   Suggested remediation target phase: specification
   Suggested fix: Declare the widened posture in NFR-6, DM-7 and AC-F6-1 (the delivered reads plus one lane-sync family read when the base is needed; at most two read-only git invocations per lane). Then align TC-LOCKSTEP-003 step 2, TC-BEHIND-003 step 5 and the plan's header fence ("and nothing else").

6. [major] test_traceability — test-plan#TC-SYNCTAIL-004 arm B and step 8, TC-SYNCTAIL-009 step 6 (AC-F5-2's gate arms; ticket requirement 4)
   Gap: `scripts/lint-commit-range.sh:860` returns `SKIP` with exit 0 for a repository with no commitlint configuration. The stated ERROR fixture ("no commitlint configuration") yields the verdict that continues the tail, so "an unresolved ERROR stops the tail" has no valid fixture. The same fact makes the "PASS or SKIP" merge-subject assertions vacuous, so "the sync commit must satisfy the commit-range gate" is not proven.
   Suggested remediation target phase: test_planning
   Suggested fix: Build ERROR from an unresolvable `--base` (script `:288`) or a missing binary (`:897`). Seed the repository's commitlint configuration into the gate fixtures and assert `PASS` for the merge commit.

7. [major] plan_coverage / plan_code_area_coverage — plan#phases 4 and 5 scope and Verify lines; test-plan#section 7 row TC-SYNCTAIL-004
   Gap: `tests/behaviour/dispatch-sync-gate-verdicts.test.ts` (TC-SYNCTAIL-004, owned by phase 5 under "TC-SYNCTAIL-001 to 008") is in no phase's `scope.files` and in no Verify line. The commit primitive stages an untracked file only inside the declared scope (plan header, "Declaration discipline"), so the suite that proves AC-F5-2's gate arms would land unstaged.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Declare the file and its run in phase 5 (or phase 4).

8. [major] spec_completeness / test_traceability — spec#§16 "Queue application" only; plan#phase 2 ("the two removal-time lease checks"); test-plan#TC-LANECLOSE-001
   Gap: The closeout queue-removal hook and the removal-time lease checks are by repository today (`queue.ts:1413`, `:1530`: the first live lease of the repository gives `lease-held` or `queue.precondition.unmet`). With a sibling lane live, a landed lane cannot leave the queue. The plan changes this to per lane, but the spec has no capability statement or AC, and no cap-2 case asserts that lane A's entry is removed while B's lease is live, although AC-F7-1 depends on it.
   Suggested remediation target phase: specification
   Suggested fix: State the rule in F-9 with an AC clause. In test_planning add the arm to TC-LANECLOSE-001 (A's queue removal proceeds and names A only) and keep the cap-1 cells in TC-LOCKSTEP-001.

9. [major] spec_completeness / decision_capture — spec#F-5 "The post-final behind re-check", §8.1 `--check` and the answer set; test-plan#TC-SYNCTAIL-007 step 4
   Gap: `sync <ref> --check` has no declared answer when the branch is behind again. The five-value answer set has no `behind` token and the cause set has no fitting cause; R9 covered only the no-base case. TC-SYNCTAIL-007 step 4 asserts "the answer names behind again", which no declared token can express, and a sixth token is declared drift.
   Suggested remediation target phase: specification
   Suggested fix: Declare the answer (for example an additive `behind` boolean on the `laneSync` object). In test_planning align TC-SYNCTAIL-007 and TC-SYNCTAIL-008.

10. [major] spec_completeness / decision_capture — spec#RSK-1 residual; test-plan#section 1.2, R-2
    Gap: `lane.disable-worktrees: true` with a cap above 1 admits two lanes into one checkout (`feature-dispatch-engine.md:325`: the lane then runs in the invoking checkout). This change creates the hazard and declares it as a residual with no guard, no test and no follow-up.
    Suggested remediation target phase: specification
    Suggested fix: Fail closed: a config validation or admission refusal when the cap exceeds 1 and worktrees are disabled, with a TC; or record the decision and a named follow-up.

11. [major] spec_completeness — spec#DM-10, §12, RSK-6
    Gap: The shipped `lane.ci-wait` default of 900 000 ms has no stated basis and is shorter than the only measured figure the owner gave for this repository's battery (about 28 minutes; ticket comment 2, #423, #424). With "pending at the bound stops the tail" and finding 1, a synced lane here would stop and then be unable to re-enter.
    Suggested remediation target phase: specification
    Suggested fix: Justify the default against a measured CI duration or raise it, and state the operator remedy in the tail's report.

12. [major] cross_artifact_consistency / ac_quality — spec#F-2 step 2, DM-11; test-plan#TC-LANECAP-004 step 1, TC-LANECAP-006 step 4
    Gap: The capacity text for a cap above 1 has no satisfiable positive test. TC-LANECAP-006 step 4 asserts `cap:3; live:2` at cap 3 with two live lanes, which is not at cap, so no refusal occurs. TC-LANECAP-004 step 1 asserts no `cap:` or `live:` at cap 2, where F-2 requires the text. The spec also leaves undefined which lane's holder and lease are named when several are live, and what `live` reads when a `repo-exclusive` lease fills every slot. No AC covers the positive rule.
    Suggested remediation target phase: specification
    Suggested fix: State the rule for several live lanes and for `repo-exclusive`, and add the AC clause. In test_planning correct both steps (cap 2 with two live lanes gives `cap:2; live:2`).

13. [minor] cross_artifact_consistency — plan#phase 5 item 5, header lines 1-8 and 78-83
    Gap: Plan v1.0 still says the `--check` no-base token "is the delivery's call ... because the spec is silent on it (finding I-12)", but R9 fixed it to `failed` with `unclassified` (spec §8.1, TP-R8). The header also counts "five delivered disclosures, the push parity reference, at most two lane-push references", which double-counts: the code's five already include the push parity reference (`app/dispatch.ts:1128-1137`, "maximum is seven").
    Suggested remediation target phase: delivery_planning
    Suggested fix: Revise the plan to v1.1 carrying R1-R10 and correct the reserved-block description.

14. [minor] cross_artifact_consistency — spec#§22 "Maintenance & Operations Impact" against F-4, DM-4, Appendix D and TP-R1
    Gap: §22 says the lane-sync family grows by "zero [records] when up to date"; F-4, DM-4, Appendix D and TP-R1 say an invocation that fetched writes one record, including `up-to-date`.
    Suggested remediation target phase: specification
    Suggested fix: Align §22 with F-4.

15. [minor] spec_completeness — spec#F-4 "The admission read", NFR-2; plan#phase 2 step 4; test-plan#TC-SYNCFACT-002 step 4
    Gap: The lane-sync family is keyed per work item, yet admission is bounded to "at most one bounded family read" across all live lanes. The read's mechanism is never stated, unlike the lease read in F-1: one prefix-scoped verified snapshot read over `dispatch.lane-syncs:`, filtered in memory to the repository's live lanes.
    Suggested remediation target phase: specification
    Suggested fix: State the mechanism in F-4, mirroring F-1 "The read".

16. [minor] decision_capture — spec#F-4 "An unreadable family contributes nothing"; test-plan#TC-SYNCFACT-003 arm B
    Gap: The sync-iteration admission condition fails open on an unreadable family: the second lane is admitted. That is the opposite of the budget's declared fail-closed rule (F-3) and of the ticket's "only when ... no live lane has needed more than one sync iteration". It is in neither DEC-4 nor the risk register.
    Suggested remediation target phase: specification
    Suggested fix: Decide and record it: fail closed with the delivered `state.*` identity (NFR-9), or declare the fail-open with a rationale. Align TC-SYNCFACT-003 arm B.

17. [minor] spec_completeness / decision_capture — spec#F-2, F-3, AC-F3-1; test-plan#TC-LANEBUDGET-002 arm "(floor 1, balance 0, live 0) -> refused"
    Gap: Whether the budget applies to the first lane of an empty repository is unstated; the ticket words the condition for "admission of a second lane", while the test plan applies it to the first lane.
    Suggested remediation target phase: specification
    Suggested fix: State and record the reading in DEC-3.

18. [minor] spec_completeness — spec#F-5 "The sync act", §12
    Gap: The merge's preconditions are unstated. The worktree is provisioned detached (`feature-dispatch-engine.md:177`, `:211`) and `pm.md:303-304` may carry uncommitted files onto the branch. The spec never requires an attached HEAD on the lane's change branch, a clean tree and no merge in progress, nor a named refusal otherwise.
    Suggested remediation target phase: specification
    Suggested fix: Declare the preconditions and the refusal; add the refusal arms in test_planning.

19. [minor] spec_completeness — spec#F-8, AC-F8-1; test-plan#TC-MULTIREPO-001
    Gap: The named refusal presupposes that the plan artifact is readable in the invoking checkout (`plan.readPlan(ref)`, `production.ts:2986-2998`). The normal flow does not guarantee that, because the lane authors its plan on its own change branch. AC-F8-1's Given omits the precondition, and the spec does not say the plan read precedes the entry lookup (`queue.entry.unobserved`, produced inside the claim at `queue.ts:1393`).
    Suggested remediation target phase: specification
    Suggested fix: State the precondition, the order, and the honest limit (an absent plan keeps today's `queue.entry.unobserved`).

20. [minor] decision_capture — spec#§14 (the adopted readings), F-5 "What `pr-open` means"
    Gap: Two adopted readings are not declared. (a) The final evidence head that `pr-open` names, after `phase complete` and the final `push <ref>`, receives no CI read; only the synced head does. The owner's sentence reads "CI is green on the pushed head before `result=pr-open`". (b) Required-behaviour 2's "needed more than one sync iteration" is read through ticket AC-4's "already used its one sync iteration".
    Suggested remediation target phase: specification
    Suggested fix: Add both to §14.

21. [minor] test_traceability — test-plan#TC-LANEBUDGET-004 step 3
    Gap: "`lane.ci-wait: 0` ... is the only zero accepted of the four" contradicts the same case's valid arms (floor `0`, balance `0`) and spec DM-3 (non-negative integers).
    Suggested remediation target phase: test_planning
    Suggested fix: Drop the clause.

22. [minor] test_traceability — owner comment 3 (vocabulary); test-plan#TC-LANEBUDGET-004 step 5
    Gap: No case scans every coined identifier for the reserved word. Step 5 checks only the four keys; the rows, the record kind, schema and prefix, the evidence references, `baseRef`, `behind`, `sync`, `--check` and the help text are unchecked.
    Suggested remediation target phase: test_planning
    Suggested fix: Add a structural case over the change's added identifiers.

23. [minor] plan_doc_update_coverage — plan#phase 9 reach list
    Gap: Two pages that the GH-416 precedent reconciled are absent: `doc/spec/features/feature-monorepo-scaffold-toolchain.md` (the git seam's admitted surface, `:232`) and `doc/spec/features/feature-autonomous-delivery.md` (the declared shell-fallback divergence for session-side acts).
    Suggested remediation target phase: delivery_planning
    Suggested fix: Add both; the first moves with finding 3.

24. [nit] ac_quality — spec#AC-F9-2, AC-F5-2 last clause
    Gap: AC-F9-2 couples documentation content to plan-phase numbering and commit timing, and judges TDR-0080 by "amends ... in substance". AC-F5-2's "the final message never claims a mergeable pull request" is not observable by any seam (CB-1).
    Suggested remediation target phase: specification
    Suggested fix: Move the process clauses to §18 and restate the unobservable clause as a surface pin.

25. [nit] system_spec_consistency — spec#F-5, §16 ("the two product surfaces"); plan#header (the gate instruction as "step 9")
    Gap: ODR-0006 and the owner's comment reserve "product" for the delivered unit and call Jaiship "the tool"; the prose calls the agent definition and the lifecycle prompt "product surfaces". `.opencode/agent/pm.md:380-383` is `<step id="8">` (phase 9), not step 9.
    Suggested remediation target phase: specification
    Suggested fix: Say "agent definition and lifecycle prompt"; correct the step reference in delivery_planning.

## Decision routing

- `change` (record in the change docs): findings 1, 2, 5, 6, 7, 8, 9, 11, 12 and 13 to 25.
- `system` or precedent-setting (propose in TDR-0080, which DEC-9 already plans; `@pm` delegates to `@decision-advisor`): finding 3 (the git seam's first remote-read act and the merge seam's no-network contract), finding 1 (what one sync iteration bounds), finding 10 (the cap and disabled worktrees).
- `needs_human_input`: none. No owner question blocks the rework; findings 1, 3 and 20 are owner-visible at pull-request review.

## Next remediation targets

1. specification: findings 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 14 to 20, 24, 25.
2. test_planning: findings 4, 5, 6, 8, 9, 12, 16, 18, 21, 22.
3. delivery_planning: findings 3, 4, 5, 7, 13, 23, 25.

Re-run this gate after the three artifacts are revised. This is iteration 1 of about 3.
