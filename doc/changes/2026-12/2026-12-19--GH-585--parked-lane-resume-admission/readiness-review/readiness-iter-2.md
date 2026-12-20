# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-585
Date: 2026-12-19
Pause Required: no

Reader: pre-code-reader, round 2 (allowed=yes, material_findings=3, large=yes, ceiling=3, escalation=yes).
Scope: targeted re-review of the delta contract revision 1 (`7d44a6e3f`, read at head `2f35c4820`) → revision 11 (read at head `fe4e5bcae`); widened to every facet because the delta rewrites DEC-01's keying, adds AC-06/PROOF-09/TC-08 and risks RSK-01..03.
Reviewed: bundle `sha256:85832b2b111d8302b80e3df11560b621e5d620a93e247b9fa43c210fddb05b3b`; shape=phased; flags=thin-coverage, irreversible, contract; `plan validate` = valid / tier full / readyForDevelopment=true (re-run this round); `lint change` = pass (PM-reported for this revision; not re-run, it appends a capsule event).
Source base: unchanged since round 1 — `git diff --stat 2f35c4820 fe4e5bcae -- doc/ packages/ tests/ .changeset/ scripts/` lists only change-folder files, so the round-1 reproductions S1–S6 hold at the same source revision.
Ticket re-read from the tracker (OPEN, labels bug/change/priority:high).
Prior records: readiness-iter-1.md (3 material, 3 useful, 1 cosmetic).

## Round-1 findings

| Finding | Status in the tool | This round's reading |
|---|---|---|
| RFIND-01 (lease-record arm unproven) | resolved | Addressed: AC-03, PROOF-03, TC-03 and DEC-03 carry both arms; API-1 and PH-02-S01 state the per-record attribution; base-red named for the lease-record arm. |
| RFIND-02 (VFACT-03 false) | resolved | Addressed: VFACT-03 and VFACT-09 state the attempt-bound return (matches `verify.ts:290-293`, constants at `:202-204`); DEC-02 decides by budget alone; PH-03-S01 reconciles `feature-state-layer.md`. |
| RFIND-03 (no proof of the tear retry) | resolved | Half addressed: PROOF-09/TC-08/AC-06 prove the claim-level retry; the resolution-level retry the delta promises in API-2 and PH-02-S02 has no proof (RFIND-09). |
| RFIND-04 (reconciliation set) | raised | Addressed by revision 11: `goal.docs` lists 13 pages including TDR-0080, PH-03-S01/S02 cover them, DEC-05 and the staged amendment record the TDR act. The PM's resolve write did not land (`state.lock.busy`); the tool still needs `review finding resolve` for RFIND-04. |
| RFIND-05 (base-red race) | resolved | Addressed: TC-01 has a deterministic core-seam arm; the production composition is named as the concurrent arm's seam. |
| RFIND-06 (impactAnswers boilerplate) | resolved | Addressed: the four entries carry the no-edit reason; DEC-06 and VFACT-13 record it. |
| RFIND-07 (VFACT-01 "committed") | resolved | Addressed: VFACT-01 names commit `22f3e2ba3` (`git show --stat` confirms the pm-notes file). |

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Count: 2 material, 1 useful, 1 cosmetic. Facets are read on the round-2 delta; the two failing facets fail on RFIND-08 and RFIND-09 only.

## Findings

1. [material|major] cross_artifact_consistency — contract#criteria.AC-01, decisions.DEC-01, proofs.PROOF-01, work.PH-02, notes.admission-detail (RFIND-08)
   Gap: AC-01 promises an operator-level outcome (two recorded parked lanes resumed with `--resume-prompt`: both leases claimed, no `queue.lease-conflict scope:unresolved`), but the design, every proof and the plan start after the resume fact exists. `lane.resume` is `lane !== undefined` (`packages/cli/src/edge.ts:9729-9730`, `:9847`), answered by `resolveDispatchLane` (`packages/core/src/app/dispatch-lane.ts:70-108`) from two unfenced, unretried ledger reads that skip a failed read as "no lane" (`production.ts:9018-9032` calls it unwrapped). Those reads meet the attempt-bound torn return the contract budgets for everywhere else (VFACT-03, VFACT-09, DEC-02), so a transient `state.store.torn` there turns the operator's resume into a fresh dispatch: refused the ticket's first identity when the scope snapshot is stale, or an explicit fresh spawn with the operator's text (`packages/core/src/app/dispatch.ts:1751-1753`, read). No decision, criterion, proof or PH-02 step covers that read, and the staged TDR-0080 amendment (A-1) records the same key.
   Evidence: S10 (3/3, delivered jsonl store) — a sibling instance holding a live fence mid-append makes `readDispatchLanes` answer `{"ok":false,"code":"state.store.torn"}` after 75.3–75.8 ms and `resolveDispatchLane` answer `undefined` after 150.2–150.6 ms; S11 — the same store resolves the lane once the frame completes. S8 (first read torn once through a store double) gives `undefined`; S9 — the flipped invocation with the stale snapshot is refused `queue.lease-conflict … scope:unresolved; ref:GH-542`. Not established: how often the lane ledger tears in the incident.
   Suggested remediation target: contract
   Suggested fix: decide it. Either (a) retry the lane resolution's `state.store.torn`/`state.lock.busy` through the same claim-fence budget before answering "no lane", with a red-on-base proof at that seam and the path named in PH-02 (`production.ts` `existingLane`; `dispatch-lane.ts` if edited), mirrored in the staged TDR-0080 A-1/A-3; or (b) record the exclusion as a decision, reword AC-01 to "resumed and resolved", file the follow-up ticket, and have the PM confirm the narrowing with the owner.

2. [material|major] test_traceability — contract#proofs.PROOF-09, proofs.PROOF-01, criteria.AC-06, goal.scope.interfaces.API-2, work.PH-02-S02 (RFIND-09)
   Gap: API-2, DEC-02 and PH-02-S02 promise that every `state.store.torn` or `state.lock.busy` observed while the production `claimLease` composition resolves scopes is retried through the claim-fence budget. PROOF-09 wraps `claimDispatchLease` only (its `notProven` says so), AC-06 is scoped to `claimDispatchLease`, and PROOF-01's concurrent arm injects no tear. A coder who implements PH-02-S01 and omits S02's resolution retry passes every gate.
   Evidence: S12 (base) — `laneDeclaredScope` returns `undefined` when its pre-fence `readActiveLeases` fails (`packages/cli/src/production.ts:8520-8521`) and treats every live lane as record-less when `readDispatchLanes` fails (`:8531`); `claimLease` (`:8756-8771`) hands the claim no `declaredScope`; a resuming claim at cap 1 beside a live sibling is refused `ok=false kind=queue code=queue.lease-conflict`, summary `holder:dispatch; lease:…; heartbeatAgeMs:200; earliestTakeoverAt:…` — a resume refused under a transient tear, carrying neither `scope:unresolved` nor `state.store.torn`, so no listed predicate would see it.
   Suggested remediation target: contract
   Suggested fix: add a proof obligation (AC-01 or AC-06) and a test that drive the production composition (`createProductionComposer`, or the extracted `claimLease` seam) over a store double failing `readRecords` once with `state.store.torn` during scope resolution, asserting the delay with reason `claim-fence`, the re-resolved scope and the admitted resume; name that seam in the test case and in PH-01.

3. [useful|minor] plan_coverage — contract#work.PH-03-S02, work.phases.PH-03.handover, decisions.DEC-05 (RFIND-10)
   Gap: PH-03-S02 and the PH-03 handover require the TDR-0080 in-place amendment but name no source for its text. The authored amendment exists only as `.ai/local/tdr-0080-amended.md`, git-ignored checkout-local scratch (`git check-ignore` → `.gitignore:7`; AGENTS.md: "never committed"); its landing `c6b49b91b` was reverted in `75a8604c3`. A lane resumed in a re-created worktree has only DEC-01..DEC-05 and AC-05 to re-author the text that PH-03-S04 then pins.
   Suggested remediation target: contract
   Suggested fix: state in PH-03-S02 whether `@decision-advisor` re-authors the amendment at that step from DEC-01..DEC-05 or a staged text is carried inside the change folder.

4. [cosmetic|nit] cross_artifact_consistency — contract#flags.risks.RSK-03 (RFIND-11)
   Gap: "Reconciling thirteen pages and TDR-0080" is one page more than the change reconciles; twelve current-truth pages plus TDR-0080 are the thirteen of `goal.docs`, AC-05, PROOF-07 and PH-03.
   Suggested remediation target: contract
   Suggested fix: correct the count.

## What reproduction established

Run from the lane worktree on base, read-only for source; scratch under `<changeFolder>/.local/dor-r2/` (git-ignored).

| Command | Observed |
|---|---|
| `bun run .local/dor-r2/repro-resume-fact-live.ts` ×3 | S10: `readDispatchLanes` `state.store.torn` after 75.3–75.8 ms; `resolveDispatchLane` `undefined` after 150.2–150.6 ms. S11: lane `ses-543` resolved after the frame completed and the fence was released |
| `bun run .local/dor-r2/repro-resume-fact.ts` | S7: control resolves `ses-543`; S8: one torn answer on the first ledger read → `undefined`; S9: resume fact false with the stale snapshot → `queue.lease-conflict … scope:unresolved; ref:GH-542` |
| `bun run .local/dor-r2/repro-no-snapshot.ts` | S12: resume without a scope snapshot beside a live sibling at cap 1 → `queue.lease-conflict`, `holder:dispatch; lease:…; heartbeatAgeMs:200; earliestTakeoverAt:…` |
| `bun run .local/dor-r2/repro-overlap-resume.ts` | S13: resuming lane with an overlapping scope → `queue.lease-conflict … overlap:GH-542; shared:packages/a.ts` (PROOF-02 `expectedOnBase: green` holds) |
| `bun test` over the six `cmd-consumers` suites | 67 pass, 0 fail (VFACT-13 holds) |
| `jaiship plan validate GH-585` | valid, tier full, readyForDevelopment=true |
| `jaiship review rounds allowed GH-585 --reader pre-code-reader --round 2` | allowed=yes, ceiling=3, escalation=yes |

Established: the revision's keying depends on two reads that the delivered store answers torn under the conditions the contract itself budgets for; a resume that loses its resume fact is refused the ticket's first identity; a resume that reaches the claim without its scope snapshot is refused on base; PROOF-02's base-green claim and the consumer-suite fact hold.
Not established: how often the lane ledger tears in the incident (no incident evidence); the incident's own session counts; whether PH-02-S02's retry, once written, would be reached by any listed test (that is RFIND-09's gap, not an observed failure).

## Decision routing

- RFIND-08: `change` — the contract author decides cover or narrow. A narrowing changes what the ticket's Expected requires ("each parked lane resumes on its first attempt"), so the PM confirms it with the owner; the staged TDR-0080 amendment is `@decision-advisor`'s to mirror.
- RFIND-09, RFIND-10: `change` — proofs, criteria and plan wording of the contract.
- RFIND-11: `change` — one count in the contract's risks.
- No decision needs a human pause.

## Observations that are not findings

- The staged TDR-0080 amendment keeps the GH-549 pinned substrings at D2 and D6 (appended "Amended by GH-585" sentences) and leaves D9 as written; the GH549 rows pin substrings, so "qualify and preserve" is satisfiable.
- `queue.lease-conflict` gains a `record:` bounded-detail token (AC-03, DEC-03, TDR A-4/A-6). "Grammar" in NG-03 and TDR C-15 reads as CLI grammar; the token is reconciled through `feature-dispatch-engine.md:426` in PH-03-S01 and should stay so.
- PH-03 `handover.required: true` is new in revision 11 and satisfiable: a confirmed entry on the phase's last step, or the phase commit as the declared legacy evidence (`production.ts:12988-13012`).
- `laneDeclaredScope` and `claimLease` are closures inside `createProductionComposer`; the concurrent arm reaches them through the composer's dispatch entrypoint or an extraction inside PH-02's declared paths.
- By the read-skipping rule at `dispatch-lane.ts:76-83` and VFACT-09 (read, not reproduced), a malformed `dispatch.lane` record would resolve the lane `undefined` for as long as the record stays malformed; that is a stored-data condition outside this ticket.

## Next command

`jaiship workflow reopen GH-585 contract --reason RFIND-08` (PM); RFIND-09 blocks the same reopen. Round 3 is the ceiling: a material finding there escalates to the human rather than opening a fourth round.
