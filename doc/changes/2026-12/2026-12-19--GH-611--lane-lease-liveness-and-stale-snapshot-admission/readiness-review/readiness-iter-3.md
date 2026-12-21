# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-611
Date: 2026-12-19
Pause Required: no

Reader: pre-code-reader (round 3, the last round the ceiling allows). Change shape `phased`, flags `thin-coverage`, `irreversible`; state `pre_code_read`.
Contract: `chg-GH-611-contract.yaml` revision 30. Bundle `sha256:4b4cb6b15686a4da4e2b9f272c9f81111be4377e49ea83d43103a2030002dc49` (tracker env supplied; `missing: none`).
Prior reports: `readiness-iter-1.md`, `readiness-iter-2.md` (both unchanged).

## Scope of this re-review

- Reviewed revision: contract revision 6 at `77497fe4c` (round 2). Read now: revision 30 at HEAD `9990d55d1`.
- Delta since round 2: the change folder, and `TDR-0078` (5 lines) and `TDR-0080` (2 lines) in `fd7eb4aee`. No file under `packages/`, `tests/` or `scripts/` differs from the merge-base `0e6500ed9`, so the source evidence of rounds 1 and 2 holds at the same revision.
- Contract delta by section, diffed line by line against my round-2 copies: `facts` and `flags` are byte-identical. Changed: `goal` (docs, scope.in[0], [4], [5], API-2), `criteria` (AC-02, AC-03, AC-04), `decisions` (DEC-04, DEC-06, DEC-07, DEC-08), `proofs` (PROOF-02, PROOF-03, PROOF-04; TC-02 to TC-05), `work` (PH-01 goal, S01, S02, S03; PH-02 goal, paths, S02). AC-01 and AC-05 to AC-08, PROOF-01 and PROOF-05 to PROOF-08, TC-01, TC-06, TC-07, PH-01-S04, PH-02-S01, PH-03 and the commands are byte-identical to round 2 and are not re-evaluated.
- Admission: the plain read `jaiship review rounds allowed GH-611 --reader pre-code-reader --round 3` answers `allowed=no` ("the third round of a large change needs the goal or a decision to have changed in between"). With that condition asserted (`--goal-changed`) it answers `allowed=yes`, ceiling 3. The condition's fact was verified before the read was relied on: `git diff --stat 8b82badb6 HEAD -- doc/decisions/` shows only `fd7eb4aee`, touching TDR-0078 and TDR-0080. The ceiling was not raised.

## Reproduction record

Established on this base (line numbers are this base):

- Every seam the two new parity cases depend on exists on base.
  - `tests/fixtures/dispatch/parity/harness.ts:349` `createParityHarness` composes the production program (`createProductionComposer`, `:21-24`). `:212-213` and `:532` inject `transcriptRead` as the composition's `operatorTranscript`, which `packages/cli/src/production.ts:8997` reads into the run path's `sessionActivityRead`. The injection therefore sits above the supply point TC-04 proves.
  - `harness.ts:677-693` `seedLease({ ref, holder, ageMs })` seeds a lease of any age under either holder; `:284-285` `holdFence` and `releaseFence`; the `fenceWaitMs` option shortens the fence bound.
  - `interleave.ts:39-77` `createFenceLatch` parks the first arrival at a `claim-fence` wait. `:95-135` is the choreography PROOF-02's parity case needs: hold the fence, start the production dispatch (it snapshots before the fence and parks), release, let a second claim land, and the parked claim re-decides.
  - `lane.ts:38-55` `seedDispatchLane` seeds an `active` lane record carrying a `sessionId` through the real append (`harness.ts:757`).
  - Executed: `bun test tests/conformance/dispatch/dispatch-parity-admission.test.ts` → 9 pass, 0 fail, 78 expects.
- The two inferences the parity cases rest on hold against base. A live lease absent from the snapshot is refused on base (`packages/core/src/app/queue.ts:2136-2147`), so an admission in that interleaving entails a supplied resolver. A stale same-ref lease is renewed or taken over on base (`:2501-2528`), so a `queue.single-flight` refusal entails a supplied session read answering `working`.
- RFIND-14: TDR-0080 C-1 (`:103`) now states that the change "no longer holds [GH-412's constraint] byte for byte" and lists six refusals with the base detail beside each. Each matches base: no cause on the unresolved arm (`queue.ts:2145`), no `ref` on the declared-path repo-exclusive arm (`:2129`), no token at cap 1 (`:2455`), a bare prefix on the repo-exclusive other-ref refusal (`:2659-2667`). D10 A-6 and A-7 (`TDR-0078-…md:499`, `:502`) say the same. No other count statement remains; `:506` records the correction's history.
- RFIND-13: AC-03, DEC-07, PROOF-03 and TC-03 carry D10's ladders with identical instants (`TDR-0078-…md:449`, `:578`) and the renewal-only-wake assertion.
- Tool state: `jaiship plan validate GH-611` → `verdict=valid`, `readyForDevelopment=true`. The PM's preflight event (sequence 79, head `9990d55d1`) shows 7 gates passing and 1 skipped.

Not established:

- Nothing of the change exists in code. The two parity cases are judged feasible and discriminating from the harness source and a green run of the existing suite, not from a failing run of the new cases.

Commands run: the two admission reads; `jaiship context bundle GH-611 --for pre-code-reader --ref GH-611` with the tracker env; seven `jaiship context get` reads; `git log`, `git diff`, `git show`, `git merge-base`; `gh issue view 611` (unchanged: updated 2026-12-19T11:43:26Z, no comments); the parity suite run; `jaiship plan validate GH-611`; `jaiship review finding list GH-611`. No source file was edited and no git write was run.

Writes made through tools: one `review verdict`. Scratch lives in `.local/r3/` (git-ignored).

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

## Prior findings

RFIND-12 to RFIND-16 are verified remediated on this revision. RFIND-01 to RFIND-06, RFIND-08 and RFIND-09 are resolved in the tool; RFIND-10 and RFIND-11 are accepted. RFIND-07 is still `raised` and coder-routed; its remediation was verified in round 2 and it is addressed at delivery.

| Finding | Status | Evidence |
|---|---|---|
| RFIND-12 (material) | remediated | PH-01-S02 names the supply of `sessionActivityRead` and `supportsSessionIntrospection` from `packages/cli/src/production.ts` and carries that path in its step paths; PH-01-S03 names the resolver supply. PROOF-02 and PROOF-04 each add a production-composition parity case through `createParityHarness` that fails when the composition supplies nothing. DEC-06 and DEC-08, `goal.scope`, API-2, AC-02 and AC-04 say the same. |
| RFIND-13 | remediated | AC-03 states D10's conditional counts (3, 5, 2, 3, 1); PROOF-03 and TC-03 carry the ladders at the 8,000 ms wait, zero wait, widest cadence and 30,000 ms cap with the renewal-only-wake assertion; DEC-07 and PH-01-S01 match. |
| RFIND-14 | remediated | TDR-0080 C-1 (`:103`) and TDR-0078 D10 A-6 and A-7 list all six detail deltas with the base detail beside each, consistent with API-1 and API-2. |
| RFIND-15 | remediated | `goal.docs` `:20`, `scope.in[5]`, DEC-04, PH-02's goal and paths, and PH-02-S02 name `doc/spec/features/feature-queue-ready.md` with row ranges that cover the claim order, the stale-takeover sentence, the resume predicate and the pre-fence paragraph. |
| RFIND-16 | remediated | TC-05's case is one line. |

## Findings

None new. No finding was recorded in round 3.

## Notes (not findings)

- Correction to my round-2 record: it says API-1 and AC-06 "change five" refusals while listing six. Six is right, as the amended records now state.
- D10 A-6's and TDR-0080's delivery-status bullet name three reconciled pages; revision 30 reconciles a fourth (`feature-queue-ready.md`, RFIND-15). Those sentences enumerate the amendment's own targets and do not claim completeness, so they are not a finding.
- The verdict commit carries the PM's preflight event (sequence 79), which was uncommitted in `events.jsonl` before this round began.

## Next

READY: the gate passes and delivery may start. Round 3 used the ceiling, so no further pre-code reading is available to this change.
