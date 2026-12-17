# Readiness Review Iteration 4

Verdict: NOT_READY
Work Item: GH-467
Date: 2026-12-15
Pause Required: no

Targeted round-4 review of contract `chg-GH-467-contract.yaml` revision 24 (delta since revision 13 read with `jaiship contract show GH-467 --since-revision 13` and sections fetched with `jaiship context get --section <id>`), `chg-GH-467-open-items.yaml` revision 6, events through sequence 107, the round-3 record, and the live tree at HEAD `e7ae0b3b8` (base `5f766bfa5`). Bundle revision 24 `sha256:1ac6a20b7881e3015c858972324220d68fa6473a46f9f768a5a13f21d482bd59`, shape `flagged`, flags `environment-bound, irreversible`, state `pre_code_read`.

## Round-3 findings settlement

- RFIND-10 addressed in revision 24: AC-08/PROOF-08/PH-02-S03/DEC-06/RSK-06/notes now state `brief change` has no `ownerGatesCleared` field, the internal guard flips only on the revision-less irreversible signature (question ref 2), question ref 1 is not an owner-signable add-on, and DoD/PR evidence explicitly verifies both ref 1 and ref 2 are answered and signed. Verified against `packages/core/src/domain/change-brief.ts:72-92,164-196,246-283,336-368` and `jaiship brief change GH-467 --json` (no `ownerGatesCleared` field; irreversible sign-off met now true).
- RFIND-11 addressed in revision 24: VFACT-11, AC-08, PROOF-08, DEC-06, RSK-02 and notes record event seq 57 in commit `c718218c7` (trailer `Role: pm`) PM-role `contract classify --confirm irreversible`, no revision-less signature at that time, ref 2 owner signature required, and GH-553 for the out-of-scope classify enforcement defect (verified via `gh issue view 553`). Owner gates were subsequently answered by commits `a4c1a1113` (question 1), `6ce154a46` (question 2), `3f2048f1a` (question 3), with the revision-less `change.classified` signature at event seq 104 and open-items revision 6 `questions: []`.
- RFIND-12 addressed: AC-02, TC-02, VFACT-06 and the pin note now scope `validate` to job-set mutation facts (a missing listed job fails by name; an added extra job does not) and name concurrency, trigger, special job posture and check-script wiring checks separately; verified against `scripts/checks/ci-topology.ts:333-396`.
- Mechanical gates re-run: `jaiship plan validate GH-467` valid; `jaiship lint change GH-467` pass (expected `change.paths.not-started`, `ci-mirror-missing`, `measure` warnings); `GITHUB_TOKEN="$(gh auth token)" jaiship preflight GH-467` pass checks=7 misses=0. `ownerAddOnsOf` with signed flags `[irreversible]` returns `ownerGatesCleared: true`; `jaiship brief change GH-467 --json` shows openItems `[]` and irreversible sign-off met true.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: FAIL

## Findings

1. [material|major] cross_artifact_consistency / system_spec_consistency / dod_defined — `chg-GH-467-contract.yaml:87` (VFACT-11), `:188` (RSK-02), `:196` (owner-gate-and-closeout note), `:117` (PROOF-08), `:39` (NG-06), `:99` (DEC-05) — **RFIND-13**
   Gap: The contract was not reconciled after the owner answers/signatures landed. It still states "no revision-less owner signature exists yet (only revision-bearing seq 11 and 57), the owner signature for question ref 2 ... remains required and open" (VFACT-11), "the owner signature for question ref 2 remains open" (RSK-02), "both typed owner-gate questions ... are open ... while only revision-bearing seq 11 and 57 exist" (note), "No answer or signature for either owner gate ... both remain typed owner-gate open items" (NG-06), and "the decision-61 owner gate ... remains the PM's typed open item" (DEC-05). PROOF-08 observes "typed owner-gate questions ref 1 and ref 2 in chg-GH-467-open-items.yaml" and predicates them "stored with owner juliusz-cwiakalski, no default and no answer before owner signing", while open-items revision 6 has `questions: []`; the recorded owner answers are in commits `a4c1a1113`, `6ce154a46`, `3f2048f1a` and the revision-less signature is event seq 104 (`change.classified:GH-467:irreversible`). `jaiship brief change GH-467 --json` reports irreversible sign-off met true and `ownerAddOnsOf` returns `ownerGatesCleared: true`. The contract's facts, risk, note and proof observable are now false or point at cleared open items, so PROOF-08 as written cannot be observed as stated.
   Suggested remediation target: contract
   Suggested fix: Revise VFACT-11, RSK-02, NG-06, DEC-05, the owner-gate note and PROOF-08 observable/predicate/notProven to record the actual answered/signed state: owner-gate questions ref 1/ref 2/ref 3 answered and removed from open-items revision 6, answer commits `a4c1a1113`/`6ce154a46`/`3f2048f1a`, revision-less signature event seq 104, `ownerGatesCleared` true and brief sign-off met true; retain the historical event seq 57 / GH-553 record without saying the signature is still required or open.
