# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-596
Date: 2026-12-20
Pause Required: no

Reader: readiness-reviewer (pre-code-reader), round 3 (targeted re-review)
Change folder: `doc/changes/2026-12/2026-12-20--GH-596--environmental-gate-stop-readmission/`
Branch: `feat/GH-596/environmental-gate-stop-readmission` (base `main-tools`)
Contract read: `chg-GH-596-contract.yaml` revision 7, bundle `sha256:97710faf749178a58c98b2904a28ca088cba2ef4c9f1b0510f416b166efff0c4`, shape `phased`, flags `thin-coverage`, `contract`
Delta read: revision 5 (round 2) to revision 7 (`16e0ccf57`); TDR-0097 as corrected in `bd6200b58`. Source read at HEAD `2d2eef32a` (before this round's writes).
Plan source: `yaml:chg-GH-596-contract.yaml` (`jaiship plan validate GH-596` → valid, tier full, readyForDevelopment=true)
Round allowance: `jaiship review rounds allowed GH-596 --reader pre-code-reader --round 3` → allowed=no by the default rule (the third round of a large change needs the goal or a decision to have changed); the PM recorded the raise (`--allow --goal-changed`, commit `2d2eef32a`, capsule sequence 54), and the same read with `--goal-changed` answers allowed=yes. The claimed decision change is real: DEC-02's choice now defines a gate-stop reference instant captured on every iteration, separate from the ladder's resume-only capture.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Re-review scope: RFIND-10 and RFIND-11, the revision 5 to 7 delta, and the corrected TDR-0097. No facet carries a material finding. RFIND-12 is `cosmetic` and RFIND-13 is a `useful` process finding outside the change's scope.

## RFIND-10 (material) — Closed

- **The false fact is corrected at its source.** TDR-0097 D-1 now defines a gate-stop reference instant "captured from the injected clock immediately before that iteration's harness call, on every iteration, whether the call is a spawn or a resume", separate from the ladder's resume reference instant (`feature-dispatch-engine.md:128`, TDR-0088 D1); it states that on base only the resume-only capture exists (`dispatch.ts:1724-1731`) and that a composition supplying no instant selects no recorded outcome. The D-1 edit, the trigger (step 1), step 6, D-5's step-5 sentence, D-6 item 2 and implementation-plan item 1 all carry the same rule.
- **The contract is aligned end to end.** Goal statement, scope, API-03, API-04, AC-01, AC-02, AC-04, AC-06, DEC-02, DEC-03, DEC-05, DEC-06, DEC-07, RSK-01 and RSK-02 all name the gate-stop reference instant, the spawn-or-resume capture, the separation from the ladder's instant and the no-instant rule. No unqualified "iteration reference instant" sentence remains in the contract.
- **The first-stop binding has a proof.** PROOF-26 (AC-01, test, red on base, TC-24 in `tests/behaviour/dispatch-resume.test.ts`): iteration 1 of an ordinary invocation captures the instant before spawn, ignores an outcome at or before it, selects none when no instant is supplied, and leaves the ladder's resume-only instant and `lane.resume-start-bound` unchanged. PROOF-24 and TC-22 keep the negative.
- **The fresh-spawn ladder path has a command proof.** PROOF-27 (AC-04, command, green on base) cites `cmd-freshspawn`, defined once in `work.commands` and cited in PH-02's verify list. Run this round: `bun test tests/behaviour/dispatch-resume-observation-core.test.ts tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts` → 54 pass, 0 fail, 2 files, exit 0. Log: `/tmp/opencode/gh596-dor/r3-freshspawn.log`.
- **TDR-0088, TDR-0052 and TDR-0049 are unchanged.** `git diff --stat 6ccbbd754 HEAD -- doc/decisions` lists TDR-0097 only. AC-04, API-04, DEC-02 and PH-02-S02 name TDR-0088 C-5 as standing.
- **The step-5 sentence is reconciled by plan.** PH-03-S01 and DEC-05 keep the resume-only capture sentence at step 5 (`feature-dispatch-engine.md:128`, verified: step 5 begins at that line and carries "On a resume iteration the invocation also captures one reference instant") and add one sentence for the gate-stop instant.
- PH-02-S02 and PH-02-S05 carry the capture and the select-none rule; VFACT-15 records the base facts.

## RFIND-11 (cosmetic) — Closed

VFACT-11 `check.observed` now records that TDR-0097 and its index row are tracked and clean. Verified: index row at `doc/decisions/00-index.md:129`, `git status --porcelain -- doc/decisions` empty, PH-03-S03 declares both as read scope.

## RFIND-01 to RFIND-08 — Remain Closed

The delta does not touch what closed them: DEC-07 still cites TDR-0097 with a `record:` field, `goal.docs` is the same eight pages, AC-07 and PROOF-16 to PROOF-19 and PROOF-25 are unchanged, and TDR-0097 D-2 to D-4 are unchanged. RFIND-09 stays accepted. The round-3 verdict closed RFIND-01 to RFIND-08, RFIND-10 and RFIND-11 on the contract-author's resolutions.

## Findings

1. [cosmetic|nit] cross_artifact_consistency — contract `chg-GH-596-contract.yaml:78` and `:86` (VFACT-11 and VFACT-15 `check.observed`) — **RFIND-12**
   Gap: VFACT-11 says TDR-0097 D-1 defines the instant "rejecting none when no instant is supplied", the inverse of D-1 ("selects no recorded outcome") and of AC-01, API-04, DEC-02, PROOF-26 and PH-02-S02. VFACT-15 says "step 10 keeps the fresh-spawn stall path unchanged", but `feature-dispatch-engine.md:133` carries no statement about a fresh spawn; the same field's other citations establish the fact.
   Suggested remediation target: contract (VFACT-11, VFACT-15)
   Suggested fix: Write "selecting no outcome when no instant is supplied" and drop "step 10" from the VFACT-15 clause.

2. [useful|minor] process — `packages/cli/src/commands/review.ts:770-775` — **RFIND-13**
   Gap: `review rounds allowed --allow` records the ceiling raise as a `review.verdict` event with verdict `pass` under the reader's identity for that round (event key from reader, round and verdict, `packages/core/src/domain/finding-lifecycle.ts:697-731`). On GH-596 the capsule carries an iteration-3 `pass` at sequence 54 before this read. This round's `pass` therefore landed as an idempotent replay of that event; a `fail` would have left a contradictory `pass` beside it. No open ticket tracks it (`gh issue list --search "ceiling-raised in:body"` returns none); a ticket must be filed.
   Suggested remediation target: tooling (a new ticket), not this change

## Reproduction

Established in this round, with the command or line read:

- `cmd-freshspawn`: 54 pass, 0 fail, 2 files, exit 0 (above).
- VFACT-08: `bun test` over the fourteen cited files → 237 pass, 0 fail, 14 files, exit 0. Log: `/tmp/opencode/gh596-dor/r3-vfact08.log`. Source, tests and scripts are unchanged since the round-2 read (`git diff --stat 6ccbbd754 HEAD -- packages tests scripts tools package.json` is empty).
- All nine `work.commands` name files that exist on base.
- `lane.resume-start-bound` default is 120000 ms (`packages/core/src/config/catalog.ts:612`, `packages/core/src/app/dispatch.ts:1879`).
- The recorded `change.lint.v1` and `change.preflight.v1` outcomes at heads `16e0ccf57` and `8f9e1e469` pass every gate, and the contract file is unchanged since `16e0ccf57`. I did not re-run `lint change` or `preflight`: both append gate outcomes to the capsule, which is not this role's write.
- The ticket is unchanged since round 1: two owner comments, `updatedAt` 2026-12-19T11:22:11Z.

Not reproduced: live host load under a real timed-out battery; production clock skew between the injected clock and a capsule `occurredAt` (PROOF-26 declares both unproven).

## Observations, Not Findings

- An iteration that parks and resumes inside the invocation makes two harness calls. The contract binds the selection to "that iteration's gate-stop reference instant" and DEC-03 to the latest capture before a resume, so an outcome recorded before an in-iteration park is excluded when the resumed run exits without recording a new one. The result is the delivered terminal classification, never a wrong re-admission.
- `readiness-review/findings-iter-3.yaml` and this record are untracked and are not in PH-03-S03's declared read scope, which names the iteration 1 and 2 files. They ride the lane's next commit through the commit primitive.

## Result

- Findings recorded: `jaiship review finding add-batch GH-596 --round 3 --reader pre-code-reader --from-file readiness-review/findings-iter-3.yaml` → 2 operations, commit `0d064315f`. One attempt refused with `state.lock.busy` and appended nothing (events 54 before and after).
- Verdict recorded: `jaiship review verdict GH-596 --reader pre-code-reader --round 3 --verdict pass` → `verdict pass round_earned=no`, closed RFIND-01 to RFIND-08, RFIND-10 and RFIND-11, commit `c7b485306` (events 56 to 66: ten closure events; the verdict event is the recorded raise at sequence 54).

## Next

1. `jaiship workflow next GH-596` leaves `pre_code_read`; the guard "no material finding stands" holds.
2. Before DoD, settle RFIND-12 (`jaiship review finding accept GH-596 RFIND-12 --by pm --reason <text> --expires <YYYY-MM-DD>`, or a contract touch) and RFIND-13 (accept with an expiry, or file the ticket and withdraw).
