# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-412
Date: 2026-11-28
Pause Required: no

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 12 new findings - 1 critical, 2 major, 7 minor, 2 nit. Prior findings: 25 reviewed, 25 closed (1 closed differently), 0 open. None of the 25 recurs as written; eight leave a residual that is filed below as a new finding.

## Verification performed

- Ticket #412 loaded (body, milestone M4, the three owner comments, all `OWNER` association): six required behaviours, six acceptance criteria, the amendment, the vocabulary line, the delivery notes. No ticket change since iteration 1.
- Artifacts read in full: spec 1.4 (907 lines, 19 ACs, DEC-1..DEC-14, DM-1..DM-12, RSK-1..RSK-15), test plan 1.3 (2198 lines, 55 cases, TP-R1..TP-R17), plan v1.1 (3146 lines, nine phases), pm-notes (R1-R25).
- Every settlement R11-R25 was checked in the artifacts, not in the pm-notes text (the "Prior findings" table gives the location for each).
- Ownership arithmetic re-counted from the plan: 19 ACs and 55 cases, each owned by exactly one phase (phase 1: 4 cases, 2: 14, 3: 6, 4: 3, 5: 18, 6: 5, 7: 4, 8: 0, 9: 1). Every file the test plan labels new or "Existing - Update" is in some phase's `scope.files` or folder entry.
- Pins the plan asserts were re-read in the tree and hold: `.opencode/agent/pm.md` steps 8 (Quality gates, :377) and 10 (PR/MR creation, :403-418); `commands/verify.ts:139` `flags: []` and the "two positionals and no flags" cell at `verify-gates-surface.test.ts:143-151`; the GH-416 first-occurrence pin at `lane-push-surfaces.test.ts:36`, `:43`; error table 173, contract baseline 173/94, allowlist 72, 43 command pages, 17 `PINNING_FILES`; the two repository-wide lease checks at `queue.ts:1413`, `:1530`; the M4 command-page root (`install`, `loop`, `push`; no `sync.md`); the gate script's `ERROR`/`SKIP`/`ERROR` lines `:288`, `:860`, `:897`; `VERIFY_GATES_VERDICTS = pass | fail | unknown` with the `ci-*` reasons; `ConfigFailure` = location + `kind` + `code`; `merge.ts` on neither no-shell list and importing `execFile`.
- One probe, run under `tmp/tmpdir` and removed: `git fetch --no-tags origin main` in a clone with a configured fetch refspec moved `refs/remotes/origin/main`; the same command with `--refmap=` moved only `FETCH_HEAD`. This is the evidence for finding 3.

## Findings

1. [critical] cross_artifact_consistency / ac_quality / spec_completeness — spec#F-5 "The post-sync commit-range gate" (:228), "The synced-head push and the CI-green read" (:229), "Re-entry after a downstream stop" (:232), AC-F5-3 (:610), AC-F5-4 (:611), Appendix C steps 2-3 (:756-763); test-plan#TC-SYNCTAIL-001 step 3 (:867), TC-SYNCTAIL-010 steps 1-2 (:1157-1158), TC-SYNCTAIL-011 step 1 (:1186), TC-SYNCTAIL-012 step 5 (:1221); plan#phase 5 tail (:2073-2086), re-entry (:2094-2109), exit criteria (:2354-2365)
   Gap: The tail's gate, push and CI read carry a different condition in each artifact, and on the re-entry path two of them defeat ticket requirement 4. Appendix C conditions all three on "when a merge happened"; AC-F5-4 and F-5 say a re-entered lane "proceeds to the gate, push, CI-only head read and pull request"; TC-SYNCTAIL-012 step 5 and the plan's phase 5 say the re-entry "runs no new post-sync gate act (the gate ran in the first pass over the range that merge created)". For arms 1 and 2 (the first pass stopped on a gate `FAIL` or an unresolved `ERROR`) that reading creates the pull request on a corrected range the gate never passed, which is exactly "the sync commit must satisfy the commit-range gate" broken. AC-F5-3 (up to date: no gate re-run, no CI read) and AC-F5-4 (re-entry: gate, push, CI read) describe the same answer `up-to-date` with opposite tails and no stated discriminator; the plan's two exit criteria (:2354 and :2361) inherit the clash. The plan's tail also conditions the gate and the push on "when the head moved" but leaves the CI read unconditioned, so an up-to-date first run would read CI on a head that was never pushed. Finally, the tail is session-run, and no artifact names the fact a lane reads to know it is on the re-entry path: the `up-to-date` answer of a spent lane is not declared to differ from a first run's (the `iteration` member's presence on that answer is unspecified; TC-SYNCTAIL-012 step 4 is silent).
   Suggested remediation target phase: specification
   Suggested fix: State one rule for Appendix C steps 2-4 that serves both paths: the gate, the synced-head push and the CI-only head read run whenever the lane's family records a consumed iteration and no pull request exists yet (after a sync, and on every re-entry), and do not run for a lane that has never synced. Reword AC-F5-3 ("a lane that has never synced"), AC-F5-4 ("the gate re-runs over the corrected range, then the push and the CI read") and Appendix C. Name the observable that tells the lane it is on the re-entry path. Then, in test_planning, make TC-SYNCTAIL-012 step 5 assert the gate re-runs on all six arms before the push, pin the rule and its condition in TC-SYNCTAIL-011 step 1, and reword TC-SYNCTAIL-010 step 2; in delivery_planning, align the phase 5 tail comment and both exit criteria.

2. [major] system_spec_consistency / cross_artifact_consistency — spec#NFR-10 (:466); test-plan#TC-NOSHELL-001 step 1 (:1883); plan#I-17 (:732-747), phase 4 (:1765-1773)
   Gap: NFR-10 puts "its fetch and merge acts" "inside the declared static no-shell surface set", and TC-NOSHELL-001 step 1 asserts the surface "gained ... the file carrying the sync operation" and that "the merge seam's entry is unchanged in the list". Code truth: `packages/adapters/src/git/merge.ts` is on neither `DISPATCH_FLOW_SURFACE` nor `FIXED_SURFACE` and cannot join either, because its `execFile` import (`merge.ts:9`) is a rule-R3 hit (`scripts/checks/no-shell-dispatch.ts:116-123`). The plan states the opposite of the spec and the test plan (the merge seam stays off the surface; no runner rewrite is declared) and routes I-17 to the test-plan writer; test plan 1.3 did not carry it. A delivery that follows the test plan breaks `pnpm check:no-shell` or rewrites a delivered seam's runner.
   Suggested remediation target phase: specification
   Suggested fix: Reword NFR-10: the `sync` command, the fetch seam and the closeout path stay inside the declared static surface; the sync merge stays in the merge seam, proven by its own scans (the no-fetch scan, the no-force-capable pattern pin, `merge-landing-retirement`). In test_planning, make TC-NOSHELL-001 step 1 read "the fetch seam's entry is added; the merge seam stays off the surface, proven by its own scans".

3. [major] spec_completeness / system_spec_consistency — spec#F-5 "One bounded fetch" (:225), DEC-12 (:567), §16 "Fetch adapter" (:586), RSK-1 (:484), RSK-14 (:497); test-plan#TC-FETCH-001 steps 1 and 8 (:1285, :1292), TC-SYNCTAIL-002 step 2 (:896); plan#header fence (:530-535), phase 4 (:1660-1668, :1686-1688)
   Gap: The fetch is declared "a read act and nothing else - no push, no prune, no ref update, no tag write", and its argv is pinned as exactly `fetch --no-tags <remote> <base>` in three artifacts. Git's own semantics contradict the claim: with a configured `remote.<name>.fetch` refspec, which every clone has, that command performs the opportunistic update of `refs/remotes/<remote>/<base>` (verified). That ref lives in the clone's common git directory, so every sibling worktree shares it, two parallel tails contend on its lock (a losing fetch fails and its tail stops with a named refusal), and the seam is a second writer of shared repository state - the hazard RSK-1's mitigation says does not exist ("every lane works in its own worktree"). TC-FETCH-001 step 8's "no ref update" is unsatisfiable with the pinned argv; keeping it true changes a pinned argv in delivery, which the plan declares as drift.
   Suggested remediation target phase: specification
   Suggested fix: Decide and declare: either pin `fetch --no-tags --refmap= <remote> <base>` so the seam writes only `FETCH_HEAD` and "no ref update" stays true, or accept the remote-tracking update, correct the "read act" wording and add a risk row for the shared-ref contention among parallel tails (with the refusal and the re-run as the remedy). Align the argv in the spec, TC-FETCH-001 step 1, TC-SYNCTAIL-002 step 2 and the plan's fence and phase 4, and record the ruling in TDR-0080.

4. [minor] test_traceability / cross_artifact_consistency — spec#F-6 (:242); test-plan#TC-BEHIND-003 step 5 (:1409), TC-LOCKSTEP-003 step 5 (:1733); plan#phase 6 (:2572-2576), exit criterion (:2657-2658), escalation trigger (:820)
   Gap: The family read is the only way to learn whether a sync record stands, so a lane with a worktree path and no readable base (no sync record, no `baseRef`) costs one lane-sync family read and then answers absence. The assertions "the family read happens zero times when the fact is not computable" (TC-BEHIND-003 step 5, plan :2575, :2657, trigger :820) and "a pre-change store costs no more than today" (TC-LOCKSTEP-003 step 5) therefore cannot hold for TC-BEHIND-002 arms (b), (c) and (d) whenever the record carries a worktree path, which GH-404 records do.
   Suggested remediation target phase: test_planning
   Suggested fix: Condition the read on "the lane has a worktree path" and assert: at most one family read per answer whenever any listed lane has one, zero when none does, at most two local git invocations per lane; for the pre-change store assert the delivered three reads plus at most one.

5. [minor] spec_completeness — spec#§8.5 "Existing lanes keep running" (:450), F-6 (:242), DM-6 (:429), F-5 "One bounded fetch" (:225), §8.1 `sync` answer (:398); plan#phase 5 step 3 (:1950-1953)
   Gap: Two statements about a lane record without `baseRef` disagree, and `sync`'s base resolution is never stated. §8.5 says a pre-change lane's "`behind` fact is absent" and that its tail "still syncs by the delivered branch convention"; F-6 says the comparison base is the newest sync record's fetched head "when one stands", so the same lane is computable once its tail has synced. No artifact says which base branch `sync <ref>` fetches and records: the lane record's `baseRef` (absent on a pre-change record and on the terminal record) or the composition's `dispatchBaseBranch` with its integration-base fallback (`production.ts:3150-3153`), nor what `sync` answers when neither the record nor the convention names a base.
   Suggested remediation target phase: specification
   Suggested fix: State the resolution order for `sync`'s base branch and its refusal when none resolves, and align §8.5 with F-6 (absent until the lane's first fetch records a base head).

6. [minor] cross_artifact_consistency — spec#F-5 (:228); test-plan#§1.2 (:53), §3.1 (:107), TC-SYNCTAIL-011 (:253, :1168, :2181), §8.1 (:2108); plan#(:2187-2190)
   Gap: The R23 carry mislabels the step: spec :228 calls the `pr_creation` step "the step whose id is `8`"; `<step id="8">` is Quality gates (phase 9, `.opencode/agent/pm.md:377`) and `pr_creation` is `<step id="10">` (:403), as the plan correctly states. The test plan still calls the agent definition and the lifecycle prompt "product surfaces" in five places (never routed to test_planning in iteration 1), against ODR-0006 and the owner's vocabulary comment.
   Suggested remediation target phase: specification
   Suggested fix: Correct the parenthetical to "the `<step id="10">` element; the gate by the invocation `<step id="8">` already uses". In test_planning, replace "product surfaces" with "the agent definition and the lifecycle prompt".

7. [minor] cross_artifact_consistency — test-plan#TC-DOCCHECK-001 step 4 (:1818); plan#phase 9 input (:2975-2976); spec#F-5 (:229), NG-11 (:166)
   Gap: Both artifacts require the quality-gates page to state that "`@pr-manager`'s own pre-PR push remains first". The tail order makes the synced-head `push <ref>` the first remote write whenever a sync ran, before the PR workflow runs. The instruction would make `@doc-syncer` write a sentence the change falsifies.
   Suggested remediation target phase: test_planning
   Suggested fix: Assert "the PR workflow's own pre-PR push is unchanged and follows the synced-head push when a sync ran"; align the plan's phase 9 input.

8. [minor] test_traceability / cross_artifact_consistency — test-plan#TC-LANECAP-007 step 1 (:574); plan#phase 1 (:955-960); spec#DM-2 (:425), AC-F2-1 (:604)
   Gap: The test plan and the plan assert that the worktree-guard refusal "names both values it read (the cap and the disabled worktrees) in its bounded detail". The delivered `ConfigFailure` is `ConfigLocation & { kind, code }` ("constructed identity and safe metadata only", `packages/core/src/contracts/config.ts:60-63`) and carries no detail, and the spec declares only the identity naming `lane.max-concurrent-lanes`. Satisfying the assertion needs an undeclared contract change.
   Suggested remediation target phase: test_planning
   Suggested fix: Drop the "bounded detail naming both values" clause from the step and the plan comment, or declare the member in the spec as growth with its shape and pins.

9. [minor] decision_capture — spec#NFR-4 (:460), NFR-5 (:461), §23 "Sync iteration" (:685), F-5 "The sync act" (:227), DEC-11 (:566); test-plan#TC-SYNCTAIL-003 step 8 (:938), TC-SYNCTAIL-010 (:1157, :1166)
   Gap: Whether a conflicted or precondition-refused merge attempt consumes the iteration is not declared. NFR-4 and NFR-5 say "at most one merge across the lane's whole life" and TC-SYNCTAIL-010 repeats it, while TC-SYNCTAIL-003 step 8 allows unlimited conflicting re-runs, each a merge attempt that consumes nothing (the record carries no `iteration`). The ticket's condition is "an interim bound on wasted spend", so the reading that counts only the completed merge is an adopted reading and belongs in §14 and DEC-11. Related and also unstated: whether "a clean working tree" counts untracked files.
   Suggested remediation target phase: specification
   Suggested fix: Declare that only a completed merge consumes the iteration, reword NFR-4/NFR-5 to "one completed sync merge", add the reading to §14, and define "clean" (tracked modifications only, or including untracked).

10. [minor] decision_capture / spec_completeness — spec#§8.1 `--head` contract (:392, :406), §8.2 (:412), §16 "verify gates command and contract" (:587); test-plan#TC-SYNCTAIL-013 step 8 (:1260); plan#phase 5 (:2019-2020), escalation trigger (:814), phase 9 merge-verify-deploy input (:2977-2980)
   Gap: The head mode's append posture is asserted downstream but declared nowhere. The test plan and the plan require zero appends (no verification record, no capsule event), while system truth says every full `verify gates` evaluation that is not refused appends exactly one `merge.gate-verification` record that `merge`'s freshness read consumes (`feature-merge-verify-deploy.md:162-166`). The no-append choice is the right one (a CI-only evaluation must not feed `merge`'s freshness envelope), but it is a declared divergence the spec must own and the phase 9 reconciliation must state.
   Suggested remediation target phase: specification
   Suggested fix: Add to §8.1 and §16 that the head mode appends no verification record and no capsule event, and why; add the sentence to the plan's merge-verify-deploy reconciliation line.

11. [nit] plan_doc_update_coverage — spec#§16 "Current-truth feature pages" (:593), AC-F9-2 (:618); test-plan#TC-DOCCHECK-001 step 8 (:1822); plan#I-9 (:659-663)
   Gap: TC-DOCCHECK-001 step 8 is traced to AC-F9-2 and requires two pages (`feature-monorepo-scaffold-toolchain.md`, `feature-autonomous-delivery.md`) that neither AC-F9-2 nor spec §16 names; the plan notes the pair "stands on the test plan and on this plan's phase-9 scope".
   Suggested remediation target phase: specification
   Suggested fix: Add the two pages to §16 and AC-F9-2 so the AC, the test plan and the plan name one page set.

12. [nit] test_traceability / ac_quality — test-plan#DM-10 row (:170), TC-SYNCTAIL-006 steps 1-4 (:1028-1031), TC-SYNCTAIL-011 (:1186-1188), TC-SYNCTAIL-013 (:1253), §1.3 (:65-74), §1.2 (:43), §4 (:216), §6 (:1952), §2 (:79), TC-SYNCTAIL-007 (:1055), TC-SYNCFACT-003 (:798), TP-R8 (:2156); spec#§8.1 (:401)
   Gap: Small inconsistencies left by the revisions. (a) DM-10's report rule (the bound and the operator remedy, R19) has no AC clause and is asserted only as a final-message property TC-SYNCTAIL-006 step 4 cannot observe (CB-1); TC-SYNCTAIL-011 does not pin the sentence on the two surfaces. (b) Every artifact writes the invocation as `verify gates --head <sha>`, omitting the `<ref>` positional the delivered definition requires (`verify.ts:139-140`, handler :467-473). (c) TC-SYNCTAIL-006 steps 1-3 and TP-R3 still call the derived labels "the verdict", the wording R25 corrected elsewhere. (d) §1.3 numbers its items 8, 9, 8; §1.3 maps AC-F5-2 without TC-SYNCTAIL-012 while §3.1 includes it; §1.2 and §4 count five real-process places and §6 counts four. (e) R3-era wording survives R11: "whose only invocations were spent-lane refusals" (spec :401, TC-SYNCTAIL-007 arm C, TP-R8, plan :1977-1978) and TC-SYNCFACT-003 arm C describe a family that cannot exist, since a spent lane always holds a `synced` record. (f) §2 cites the binding rulings as R11-R24.
   Suggested remediation target phase: test_planning
   Suggested fix: Fold (a) into the TC-SYNCTAIL-011 pin once finding 1 is settled; write `verify gates <ref> --head <sha>` throughout; sweep (c)-(f).

## Prior findings

| # | Iteration-1 finding | Status | Where it now stands |
|---|---|---|---|
| 1 | Spent lane deadlocks on re-entry (critical) | closed differently | R11 bounds merges, not fetches: spec DEC-11, F-4 "The budget", F-5 "Re-entry", AC-F5-4, RSK-13; TC-SYNCTAIL-012; plan phase 5. The deadlock is gone; the remediation's tail steps are finding 1 above. |
| 2 | CI-green read has no invocable surface (critical) | closed | R12: `verify gates --head <sha>` in spec F-5, §8.1, AC-F5-5, DEC-5; TC-SYNCTAIL-013; plan phase 5 (handler, definition, contract, binding). |
| 3 | Fetch inside the network-free merge seam (major) | closed | R13: `packages/adapters/src/git/fetch.ts`, DEC-12, NG-12, §16; scan unedited under phase 4 Verify and in no scope; TC-FETCH-001/002. Residuals: NFR-10 (finding 2), the ref update (finding 3). |
| 4 | Pre-claim predicate described as production path (major) | closed | R14: spec §2.1, Appendix A, AC-F1-3; TC-LANECAP-003 step 4; plan I-8 and phase 2 step 1. |
| 5 | Behind posture needs a fourth read (major) | closed | R15: NFR-6, DM-7, AC-F6-1, F-6; TC-LOCKSTEP-003 step 2, TC-BEHIND-003 step 5; plan fence and phase 6. Residual: finding 4. |
| 6 | Gate `ERROR` fixture is really `SKIP` (major) | closed | R22: TC-SYNCTAIL-004 arms B and C, step 9; TC-SYNCTAIL-009 step 6; TP-R17; fixture `tests/fixtures/lint/commitlint-repo.ts`. |
| 7 | `dispatch-sync-gate-verdicts.test.ts` in no scope (major) | closed | Plan phase 5 `scope.files` (:2440) and Verify (:2323). |
| 8 | Per-lane queue removal has no AC (major) | closed | R16: F-9 "Queue removal per lane", DM-8, AC-F9-3, Flow 7; TC-LANECLOSE-004, TC-LANECLOSE-001 step 7; plan phases 2 and 7. |
| 9 | `--check` has no `behind` answer (major) | closed | R17: DM-12, DEC-14, §8.1, AC-F5-6; TC-SYNCTAIL-007 step 4, TC-SYNCTAIL-008 step 3. |
| 10 | Cap above 1 with worktrees disabled (major) | closed | R18: DEC-13, DM-2, AC-F2-1, RSK-1, §8.5; TC-LANECAP-007; plan phases 1 and 3. Residual: finding 8. |
| 11 | `lane.ci-wait` default unjustified (major) | closed | R19: DM-10 (1800000 ms), RSK-6, §22; TC-LANEBUDGET-004 step 2, TC-SYNCTAIL-006 step 4. Residual: finding 12a. |
| 12 | Capacity text has no satisfiable test (major) | closed | R20: F-2 step 2, AC-F2-2; TC-LANECAP-006 step 4 (`cap:2; live:2`, cap-3 control), TC-LANECAP-004 step 1. |
| 13 | Plan v1.0 pre-dates R1-R10; reserved block double-counted (minor) | closed | Plan v1.1 header (:16-76) and the reserved block (:2110-2118: five delivered including the push parity reference, maximum seven, at most nine). |
| 14 | §22 says zero records when up to date (minor) | closed | Spec §22 (:666): one record per invocation that fetched, including `up-to-date`. |
| 15 | Admission read mechanism unstated (minor) | closed | Spec F-4 "The admission read", NFR-2, Appendix A. |
| 16 | Unreadable family fails open (minor) | closed | Spec F-4 last sentence, DEC-4, NFR-9, RSK-15; TC-SYNCFACT-003 arm B; TP-R15. |
| 17 | Budget on the first lane unstated (minor) | closed | Spec DEC-3, F-3, §14, AC-F3-1; TC-LANEBUDGET-002. |
| 18 | Merge preconditions unstated (minor) | closed | Spec F-5 "The sync act", §8.1; TC-SYNCTAIL-003 arms B-D; TC-SYNCTAIL-009 4b/4c; TP-R16. Residual: "clean" undefined (finding 9). |
| 19 | Plan read precondition and order (minor) | closed | Spec F-8, DM-9, §14, AC-F8-1, Appendix A; TC-MULTIREPO-001 step 3, TC-MULTIREPO-002. |
| 20 | Two adopted readings undeclared (minor) | closed | Spec §14: "The final evidence head"; "needed more than one sync iteration" read through ticket AC-4. |
| 21 | "only zero accepted" (minor) | closed | TC-LANEBUDGET-004 step 3. |
| 22 | No whole-population reserved-word scan (minor) | closed | TC-VOCAB-001; plan phase 5. |
| 23 | Two pages missing from the phase 9 reach (minor) | closed | Plan phase 9 (:2981-2995); TC-DOCCHECK-001 step 8. Residual: finding 11. |
| 24 | AC-F9-2 process clauses; AC-F5-2 unobservable clause (nit) | closed | Spec §18 (:630); AC-F5-2 "the two-surface pin, judged from observed evidence". |
| 25 | "product surfaces"; gate step id (nit) | closed | Spec body and plan corrected (plan :41-43, :284-289, :2189-2194). Residuals: the spec's new mislabel and the test plan's wording (finding 6). |

## Decision routing

- `change` (record in the change docs as rulings after R25): findings 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12.
- `system` / precedent-setting (propose in TDR-0080, which DEC-9 already plans; `@pm` delegates to `@decision-advisor`): finding 3 (the fetch seam's write to a shared remote-tracking ref), finding 2 (the merge seam's position relative to the no-shell surface), finding 9 (what one iteration bounds, already routed to TDR-0080 in iteration 1), finding 10 (a `verify gates` mode that appends no verification record).
- `needs_human_input`: none. Findings 3 and 9 are owner-visible at pull-request review; neither blocks the rework.

## Next remediation targets

1. specification: findings 1, 2, 3, 5, 6, 9, 10, 11.
2. test_planning: findings 1, 2, 3, 4, 6, 7, 8, 12.
3. delivery_planning: findings 1, 2, 3, 7 (comment alignment only; every path and owner stays).

Re-run this gate after the three artifacts are revised. This is iteration 2 of about 3; if the same blocking gap persists at iteration 3, escalate to the human rather than looping.
