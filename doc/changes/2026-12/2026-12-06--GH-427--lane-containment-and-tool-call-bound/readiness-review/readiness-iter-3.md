# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-427
Date: 2026-12-06
Pause Required: yes

Finding counts: critical 0, major 2, minor 7, nit 0.

Final automated iteration. The nine iteration-2 findings are substantively
closed **in the contract**, except finding 4, which the remediation moved rather
than closed: the contract now states the running-part shape as an assumption
confirmed by the scheduled read, but the governing TDR-0089 still asserts in
three places that the bound is "verified on installed 2.3.2" while its own
Evidence table labels the same running-call identification an ASSUMPTION with
"no live store was read by this record". A new major also appears in the
acceptance fixture: TC-01's `isExternal` exempts the state root, so the
committed `external_directory` state-root allow rules are never evaluated and
the state-root "allowed" cells pass on the base policy. Because this is the
third iteration and the same substantive "verified without an observation" gap
persists (now in the owner-decided governing record), the cap is reached and the
gate escalates rather than runs a fourth silent pass.

Mechanical claims re-verified at HEAD: TC-01 runs 29 cases (12 pass / 17 fail);
TC-02 runs 9 cases (5 pass / 4 fail); `plan validate GH-427` is `valid`,
`tier full`, `readyForDevelopment true`, artifact `yaml:chg-GH-427-contract.yaml`.
`lint change` and `preflight` pass at revision 31 per `events.jsonl`
(head acda532 / 10fb9d0). The failures below are fidelity failures, not lint
failures.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [major] cross_artifact_consistency / decision_capture — TDR-0089 summary
   (line 8), D4 (line 420), Negative Outcomes (line 456) vs its Evidence table
   (line 256) and Assumptions paragraph (line 264), and vs contract DEC-02
   (`chg-GH-427-contract.yaml` line 77) and PROOF-02 `notProven` (line 95).
   Gap: The TDR says "verified on installed 2.3.2" (summary), "The read is
   verified on installed **2.3.2** ... the minimum verified generation for the
   bound is 2.3.2" (D4) and "the bound is verified only on 2.3.2" (line 456).
   The same record's Evidence row labels the running-call identification an
   **ASSUMPTION** with "no live store was read by this record", line 264 calls
   it "the contract's assumption, confirmed by the scheduled manual read, and not
   a verified behaviour", and the contract's DEC-02 says "assumption ... confirmed
   by the scheduled manual read, not verified behaviour on every generation".
   The scheduled manual read (PH-04-S02) has not run at DoR time, so "verified"
   is still unbacked by any observation. This is iteration-2 finding 4 relocated
   from the contract into the governing record; the a5e4ac12e amendment changed
   the summary and D3 but left D4, line 456 and line 264 contradicting the
   contract and the TDR's own Evidence. A reader accepting the TDR at the PR
   would be told the store read is verified when it is an assumption.
   Suggested remediation target phase: specification (decision-record
   reconciliation by `@decision-advisor`)
   Suggested fix: Reconcile the TDR to one statement: the running-part shape is
   an assumption from the observed 2.3.2 DDL confirmed by the scheduled manual
   read; 2.3.2 is the minimum *claimed* generation, not a verified one until the
   read answers. Remove "verified on installed 2.3.2", "minimum verified
   generation for the bound is 2.3.2", "bound is verified only on 2.3.2" and
   "confirmed arm" unless a live read is actually recorded.

2. [major] test_traceability / cross_artifact_consistency — `tests/checks/
   harness-lane-containment.test.ts` `isExternal` (lines 205-207) and
   `evaluatePath` (lines 231-248) vs contract API-01/DEC-01/D1 rule 2
   ("allow `~/.jaiship-state/*` and `/**` on `external_directory`") and PROOF-01
   (contract line 94, "a path ... under `~/.jaiship-state/**` is allowed to read,
   list and search").
   Gap: `isExternal` returns false for any path under `STATE_ROOT`, so
   `evaluatePath` skips the `external_directory` check entirely for the state
   root. The committed `external_directory` state-root allow rules (D1 rule 2)
   and the state-root `read` allow (rule 3) are therefore **never matched by any
   test**: external non-state paths match only the `*` deny; state-root paths go
   straight to the base `* * allow`. This is why the state-root read/glob/grep/
   list cells are green on the base and would stay green even if the coder
   omitted the required allow rules. In the real harness the state root is
   outside the worktree Location, so it is external and depends on the allow
   rules to be reachable; TC-01 passes without them and does not establish
   AC-01's "state root is readable" clause.
   Suggested remediation target phase: test_planning
   Suggested fix: Model the state root as external and let the committed
   `external_directory`/`read` allow rules produce the allow (e.g. compute the
   boundary and evaluate `external_directory` for state-root paths too), and add
   a case that fails when the state-root allow rules are absent. Re-word the
   TC-01 comment that currently claims "the committed state-root allow keeps the
   base policy's search allow".

3. [minor] cross_artifact_consistency — TDR-0089 D3 (line 402).
   Gap: D3 states "The contract's goal, AC-01, DEC-01, PROOF-01 and RSK-02, and
   TC-01's header, still call the unanalyzable case a 'declared residual' in
   places; that wording is stale". At HEAD those artifacts all state the
   unanalyzable command is refused and reserve "declared residual" for the
   non-inferred external path / nested interpreter. The TDR now mis-describes
   the contract it governs; the stale claim was introduced by the a5e4ac12e
   amendment and invalidated by contract revisions 24-31 that landed afterwards.
   Suggested remediation target phase: specification
   Suggested fix: State D3 as the corrected result only ("the unanalyzable
   command is refused; the residual is the narrower class"), deleting the "still
   call ... in places; that wording is stale" sentence.

4. [minor] cross_artifact_consistency / ac_quality — TDR-0089 C-1 statement
   (line 152) and C-1 Verification (line 154) vs contract AC-01/PROOF-01 and
   D1.
   Gap: C-1 still says "A `read`, `glob`, `grep` or `edit` ... is denied" and
   "TC-01 evaluates the committed rules for external read, glob, grep and edit",
   omitting `list`, while the summary, D1, the contract and TC-01 all include
   `list`. The governing hard requirement under-describes the class the change
   added.
   Suggested remediation target phase: specification
   Suggested fix: Add `list` to C-1's statement and its verification parenthetical.

5. [minor] cross_artifact_consistency — contract VFACT-14 `observed`
   (`chg-GH-427-contract.yaml` line 70) vs `evaluatePath` (which now handles
   `list`).
   Gap: VFACT-14's observed text says `evaluatePath` "checks it against
   `external_directory` first for read, edit, glob and grep", omitting `list`,
   although the fixture's `PathQuery`/`evaluatePath` handle `list`. The fact's
   evidence text is stale after the list remediation.
   Suggested remediation target phase: specification
   Suggested fix: Add `list` to VFACT-14's observed description.

6. [minor] cross_artifact_consistency — contract PROOF-02 `notProven`
   (`chg-GH-427-contract.yaml` line 95) vs DEC-02/OQ-02/RSK-04/the
   tool-call-bound note.
   Gap: PROOF-02 says "the live store shape is the declared residual", but the
   contract elsewhere frames the shape as an assumption confirmed by the
   scheduled manual read, and reserves "declared residual" for the shell class.
   Using "declared residual" for the store shape re-introduces the vocabulary
   collision finding 1 removed.
   Suggested remediation target phase: test_planning
   Suggested fix: Say "the live store shape is unproven by the test and is
   confirmed by the scheduled manual read (PH-04-S02)".

7. [minor] test_traceability — contract PROOF-01 `notProven`
   (`chg-GH-427-contract.yaml` line 94).
   Gap: It says "the manual check covers the live session and the unanalyzable
   refusal", but AC-03/PROOF-03/PH-04-S02 schedule only a `glob`/`grep` search, a
   `list` and a shell `find` with an external inferred directory — no
   unanalyzable command. The unanalyzable refusal is actually exercised by
   TC-01 as data (lines 492-510), not by the manual check.
   Suggested remediation target phase: test_planning
   Suggested fix: State that TC-01 models the unanalyzable refusal and that the
   manual check covers the live `glob`/`grep`/`list`/shell arms only.

8. [minor] cross_artifact_consistency — `tests/checks/
   harness-lane-containment.test.ts` comment at lines 522-535.
   Gap: The case asserts a shell command whose working directory is the state
   root is allowed and calls that "the declared residual (AC-01; RSK-02;
   TDR-0089 D3)". Those artifacts define "the declared residual" narrowly as a
   shell command whose external path the scanner does not infer or a nested
   interpreter it does not descend; a within-boundary state-root shell mutation
   is a different fact. The comment mis-cites the contract.
   Suggested remediation target phase: test_planning
   Suggested fix: Call it a shell-class consequence (host authority / the
   permission surface distinguishes the `edit` tool, not shell file writes) and
   drop the "declared residual" citation, or have the contract name it.

9. [minor] plan_doc_update_coverage — contract PH-04-S01
   (`chg-GH-427-contract.yaml` line 217) vs `feature-config-layer.md` line 384
   ("All ten keys are policy-as-data") and lines 399-411 (the defaults prose
   "The cap and the CI bound ship as declared defaults ..."), and
   `engine-first-operations.md` line 547 ("Seven limits are stated").
   Gap: PH-04-S01 names the config-layer key table, the `Lane branch` definition
   row (line 290) and the dispatch-lane prose (line 514), but not the "All ten
   keys" count nor the defaults paragraph; adding `lane.tool-call-bound` makes
   both stale. It also schedules the state-root limitation onto the operator
   note but does not say to update that note's "Seven limits" count when the
   limitation becomes an eighth declared residual. The pages would be
   internally inconsistent after delivery.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Name the "All ten keys" count and the defaults paragraph in
   PH-04-S01, and the operator note's "Seven limits" count when the state-root
   limitation is added there.

## Iteration-2 Findings — Closure

Confirmed genuinely closed on the current artifacts:
- 2 (`list`): AC-01, PROOF-01, DEC-01, the containment note, TC-01, AC-03/
  PROOF-03 and TDR summary/D1 now name `list`; TC-01 evaluates it. (Residual
  omissions: findings 4 and 5 above.)
- 5 (agents-and-commands page): in `goal.docs` and PH-04; PH-04-S01 updates the
  F-9 invariants list and the conformance table/count for TC-03.
- 7 (transcript-read seam): PH-04-S01 extends the seam section with the bounded
  running-part projection.
- 8 (migration guide): in `goal.docs` and PH-04; PH-04-S01 states the
  default-root-only denial and the remedy.
- 9 (shell external-working-directory and state-root search vectors): TC-01 now
  exercises an external shell working directory (lines 480-490) and state-root
  glob/grep (lines 356-373). (But the state-root vectors are vacuous against the
  committed allow rules — finding 2 above.)

Partly closed / refuted:
- 1 (shell truth): the contract's goal/AC-01/DEC-01/PROOF-01/RSK-02/note and
  PH-04-S02 now say the unanalyzable command is refused and the residual is the
  narrower external class — closed in the contract. The TDR's D3 still asserts
  the contract carries the stale wording (finding 3 above).
- 3 (PROOF-01 precision): `notProven` is rewritten and the predicate states the
  four-seat edit outcome; TC-01 asserts it. The `notProven` still mis-attributes
  the unanalyzable refusal to the manual check (finding 7 above).
- 4 (running-part truth): the contract is softened and PH-04-S02 schedules the
  live read, but the governing TDR still says "verified on installed 2.3.2" and
  contradicts its own Evidence (finding 1 above). **Not closed.**
- 6 (config-layer locations): the three named locations are covered, but the
  "All ten keys" count and defaults prose remain unnamed (finding 9 above).

## Next Remediation Targets
- specification (decision-record reconciliation): findings 1, 3, 4, 5
- test_planning: findings 2, 6, 7, 8
- delivery_planning: finding 9

Escalation: this is iteration 3 and finding 1 is the substantive iteration-2
finding 4 persisting in the owner-decided governing record. Per the reopen cap,
the PM should stop and escalate to the human rather than run a fourth automated
iteration. The human decision is narrow: accept the TDR as written and proceed,
or require the TDR reconciliation in finding 1 (and, independently, require the
TC-01 state-root model fix in finding 2) before delivery.
