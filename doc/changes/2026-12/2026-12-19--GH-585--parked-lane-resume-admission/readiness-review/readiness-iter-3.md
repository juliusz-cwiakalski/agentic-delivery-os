# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-585
Date: 2026-12-19
Pause Required: no

Reader: pre-code-reader, round 3 (the ceiling for a large change: ceiling=3, escalation=yes).
Scope: targeted re-review of the delta contract revision 11 (read at head `fe4e5bcae`) → revision 22 (read at head `6f2bdecee`), widened to every facet because the delta changes the goal statement, DEC-01..DEC-07, AC-01/04/05/06/07, API-1/API-2, the proofs and all three phases.
Round request: the plain `review rounds allowed … --round 3` answered `allowed=no` ("the third round of a large change needs the goal or a decision to have changed in between"). The delta was verified first (`goal.statement` and DEC-01..DEC-07 changed between revisions 11 and 22), then the same request with `--goal-changed` answered `allowed=yes`.
Reviewed: bundle `sha256:dbed75f33625c8dd46968ad0974393a4dfcd8fc43cd7b12ca99bd04130bad57f` (43691 B, missing: none); shape=phased; flags=thin-coverage, irreversible, contract; `plan validate` = valid / tier full / readyForDevelopment=true (re-run this round); `lint change` = pass (PM-reported for this revision; not re-run, it appends a capsule event).
Workflow state at read time: `contract` (agent contract-author), not `pre_code_read`; the contract revision had not yet been advanced back to the reading state.
Source base: unchanged since round 2 — `git diff --stat e37883d95 HEAD -- . ':(exclude)doc/changes'` is empty, so the round-1 and round-2 reproductions (S1–S13) hold at the same source revision.
Prior records: readiness-iter-1.md, readiness-iter-2.md.

## Round-2 findings

| Finding | Status in the tool | This round's reading |
|---|---|---|
| RFIND-08 (resume fact decided by unretried reads) | resolved | Addressed. DEC-07 records the PM's choice to cover the reads; AC-01 carries the rule and AC-07 states it as a criterion; PROOF-10/TC-09 are red on base at the composition seam (S14); PH-02 and PH-02-S02 name `packages/core/src/app/dispatch-lane.ts`, `packages/cli/src/production.ts` and `packages/cli/src/edge.ts`; VFACT-14, API-1/API-2, the notes, RSK-01/02/04 and PH-03-S02's D11 directives mirror it. |
| RFIND-09 (composition-level retry unproven) | resolved | Addressed. PROOF-11/TC-10 drive `createProductionComposer` through its delivered `stateStoreWrap` and `dispatchDelay` facts; AC-07 names both seams; PH-01-S01, PH-02-S02 and PROOF-09's `notProven` agree; base-red reproduced at the composition seam (S15). |
| RFIND-10 (TDR text had no durable source) | resolved | Addressed. PH-03-S02 re-authors TDR-0080 at that step from DEC-01..DEC-07 and AC-01..AC-07 with no `.ai/local` dependency; VFACT-12, AC-05, PROOF-07, RSK-03, the PH-03 handover and the notes say the same. |
| RFIND-11 (RSK-03 count) | resolved | Addressed. RSK-03 reads "the twelve current-truth pages plus TDR-0080". |
| RFIND-04 (reconciliation set, round 1) | resolved | Addressed since revision 11 (`goal.docs` lists the twelve pages and TDR-0080). |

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

Count: 0 material, 2 useful, 1 cosmetic. No facet carries a material finding.

## Findings

1. [useful|minor] cross_artifact_consistency — contract#proofs.PROOF-10 (observable), proofs.tests.TC-09, decisions.DEC-04 (RFIND-12)
   Gap: three places offer "or the exported resolver" as an alternative seam for TC-09. Only the production composition can observe the predicate's "lane.resume stays true and no fresh dispatch occurs" and "appends no lease"; the exported resolver returns a value and nothing else. AC-07, PH-01-S01 and the admission-detail note name the production composition alone.
   Evidence: S14 (base, delivered parity harness over `createProductionComposer`) — one `state.store.torn` on the first `dispatch.lanes:` read makes `dispatch <ref> --resume-prompt` spawn a fresh session (spawns=1, resumes=0, exit 0, no `claim-fence` wait) where the healthy control resumes (resumes=1). A test written to the alternative would leave the PH-02-S02 wiring (existingLane passing delay and TTL, edge awaiting and propagating) unproven with every gate green.
   Suggested remediation target: contract
   Suggested fix: drop the alternative in PROOF-10, TC-09 and DEC-04 so TC-09 drives the production composition only, through the harness's `storeWrap` and `delay` facts (`tests/fixtures/dispatch/parity/harness.ts:175-305`).

2. [cosmetic|nit] cross_artifact_consistency — contract#decisions.DEC-06 (RFIND-13)
   Gap: DEC-06 still counts "the four impactAnswers entries" while its own text now also covers the four lane-resolution consumers added in revision 22; the release-and-rollback note names all eight.
   Suggested remediation target: contract
   Suggested fix: correct the count.

3. [useful|minor] process, outside the change's declared scope — `events.jsonl` sequence 78; `packages/cli/src/commands/review.ts:761-768` (RFIND-14)
   Gap: the PM's ceiling raise (`review rounds allowed --allow --reason`, commit `6f2bdecee`) is recorded as a `review.verdict` capsule event with `verdict: pass` for iteration 3, distinguishable from a reader's verdict only by its free-text `artifact` prefix "ceiling-raised:". Until this round's reader verdict lands, the capsule answers round 3 = pass with no pre-code read behind it.
   Suggested remediation target: a ticket against the `review` family (give the raise its own operation marker or payload field), unless one already tracks it.

## What reproduction established

Run from the lane worktree on base, read-only for source; scratch under `<changeFolder>/.local/dor-r3/` (git-ignored).

| Command | Observed |
|---|---|
| `bun run .local/dor-r3/repro-composition.ts` (delivered `createParityHarness`, which composes the real `createProductionComposer`) | S14 control: exit 0, resumes=1. S14, first `dispatch.lanes:` read torn once: exit 0, spawns=1, resumes=0, no `claim-fence` wait. S15 control, live sibling lane at cap 1: exit 0, resumes=1, leaseAcquisitions=2. S15, `laneDeclaredScope`'s pre-fence lease read torn once: exit 1, `queue.lease-conflict`, summary `holder:dispatch; lease:…; heartbeatAgeMs:1000; earliestTakeoverAt:…`, waits=[] |
| `bun test` over the five lane-resolution consumer suites (structure dispatch-composition, dispatch-resume-recovery, three golden dispatch suites) | 44 pass, 0 fail |
| `git diff --stat e37883d95 HEAD -- . ':(exclude)doc/changes'` | empty |
| `jaiship plan validate GH-585` | valid, tier full, readyForDevelopment=true |
| `jaiship review rounds allowed GH-585 --reader pre-code-reader --round 3 [--goal-changed]` | without the declaration: allowed=no; with it: allowed=yes, ceiling=3, escalation=yes |
| `jaiship workflow status GH-585` | state=contract, agent=contract-author |

Established: PROOF-10's and PROOF-11's base-red claims hold at the production composition, the seam both proofs name, and that seam is driveable with the delivered harness facts (`storeWrap`, `delay`) without a new exported symbol. VFACT-14 and VFACT-15 hold against the code (`production.ts:1499/1575/3716/3896/8520-8532/9018-9032`, `dispatch-lane.ts:70-108`, `edge.ts:9326/9729-9730/9847`). The structure pins the impactAnswers rely on exist as described (`tests/structure/dispatch-composition.test.ts:710-711`, `tests/structure/content-inventory.test.ts:601`, `tests/fixtures/dispatch/parity/seams.ts:33`).
Not established: real concurrent host timing (the proofs say so themselves); how the three retry seams share the budget (see observations).

## Decision routing

- RFIND-12, RFIND-13: `change` — wording of the contract; no criterion, proof or path changes.
- RFIND-14: `process` — the PM's; outside this change.
- No decision needs a human pause. DEC-07 is a change-level decision (cover, not narrow), so the ticket's Expected is not narrowed and no owner confirmation is needed.

## Observations that are not findings

- For TC-10: the sibling must hold a lane lease (`claimDispatchLease`). A lease seeded through the queue family (`claimQueueLease`, the parity harness's `seedLease`) answers `scope:repo-exclusive` and fills every cap slot — two S15 attempts showed it.
- For TC-10: the once-torn double must target `laneDeclaredScope`'s lease read; in the healthy resume flow it is the second `queue.`-prefixed read after the first `economics/` read. An untargeted first-`queue.` failure lands on an earlier pre-claim read and changes nothing (sequence in `.local/dor-r3/repro-composition.log`).
- API-2 reads as one cumulative wait for a resume across lane resolution, scope resolution and claim; DEC-02's consequence reads as the same bound per seam. The proofs at single seams cannot tell the two. One sentence in the contract would fix the reading before D11 is re-authored.
- PH-02's verify commands do not run the lane-resolution consumers; `ts-aggregate` in PH-03 and the gate do (44 pass on base).
- The bundle's `words_per_criterion=218` warning stands; it is a size note, not a gap.

## Next command

`jaiship workflow next GH-585` (PM): the tool holds the state at `contract`; its guards carry it forward. RFIND-12, RFIND-13 and RFIND-14 are non-material and open until the author resolves them and the next verdict closes them, or the PM accepts them.
