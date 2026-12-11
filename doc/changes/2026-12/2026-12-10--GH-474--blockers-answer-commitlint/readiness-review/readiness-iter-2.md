# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-474
Date: 2026-12-10
Pause Required: no

## Reviewed inputs

- Contract revision 10 (`chg-GH-474-contract.yaml`), bundle `sha256:1a3a212dcf5488fdbd42898e99977bf941cdc175a755f81e2a079ee6be4ee8b4`, shape `phased`, state `contract`, flags none.
- Round 1 record (`readiness-review/readiness-iter-1.md`) and the round-1 findings RFIND-01..07.
- The changed sections only: goal, criteria, facts VFACT-02/16, proofs, work PH-01-S01/S04/S05/S06, decisions DEC-01/04/05, notes `answer-body-contract`/`scope-boundary`/`probe-resolution`, and the delivered fixtures `tests/fixtures/commit/harness.ts` and `packages/testkit/src/commit/git-repo.ts`.
- Evidence supplied by the PM and re-read: `lint change` pass, `plan validate` valid, `preflight` pass (7 checks, 0 misses, 6 cited commands exit 0). The `preflight` fold still cannot record completion because #473 is open; the GH-410/DEC-12 waiver stands and is not a contract gap. `delivery` is not reopened.

## Round-1 finding dispositions

- RFIND-01 — **closed by revision.** AC-01 now observes the commit object at HEAD in a real temporary git repository through the delivered `commitRepositoryPort`; PROOF-01's observable/predicate and TC-01 match; PH-01 lists `tests/fixtures/commit/harness.ts` (S04, write) and S06 keeps the GH-310 default for `change-write-transaction.test.ts`. The fixture exposes `head()`, `statusPorcelain()` and `run()` (`packages/testkit/src/commit/git-repo.ts`), so the commit object and clean tree are readable.
- RFIND-02 — **closed by revision.** AC-05 is now computable: 20 framing characters for a one-digit ref, a wrap replaces one space with one newline, so 1180 is the largest answer under the 1200-character body cap. The 900/1180/1181/1200/5000 vectors and PROOF-05's 920/1200 measurements and "marker only above 1180" predicate are consistent (verified arithmetically).
- RFIND-03 — **closed by revision.** API-01 and PH-01-S03 hard-split a word longer than the remaining width; AC-05 and PROOF-05 add the single 250-character-token vector; the 92/100/58 segments and 272-character body are the only split consistent with the 100-column bound.
- RFIND-04 — **closed by revision.** VFACT-16 now states that `stripInventedRefs` collapses every run of two or more whitespace characters before the `\n{3,}` rule; `notes.answer-body-contract` states no run of two whitespace and no blank line survives and the builder normalizes before wrapping; AC-02 and the AC-05/PROOF-05 blank-line vector pin the result.
- RFIND-05 — **closed by revision.** The production child mapping is exported as `commitlintExecFileRunner`; AC-04/PROOF-04/TC-04 exercise its ENOENT mapping (status 1, empty output, string spawn code) and then the probe's `commitlint could not be executed: <detail>`; PH-01-S01 exports it from `commitlint.ts` and `index.ts` and updates the content-inventory pin.
- RFIND-06 — **closed by revision.** The goal now limits "never fallback.internal" to codes the error table declares and keeps the row-less `capsule.folder-absent` containment; VFACT-10, DEC-02 and PROOF-03's `notProven` align.
- RFIND-07 — **closed by revision.** `cmd-answer-commit` is absent; PH-01-S04 verifies with `ts-typecheck`, `cmd-answer-suite` runs at S05 and in the phase verify once the files exist.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS (two useful stale-prose findings, RFIND-08/09)
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## New findings

1. [minor] cross_artifact_consistency — decisions DEC-05, non-goal NG-06 (RFIND-08)
   Gap: DEC-05 still says the answer proof runs over `tests/fixtures/change-txn/harness` and that "No live tracker, git or network is used by any case", while AC-01/PROOF-01/TC-01 and PH-01-S04 use the real temporary git commit harness (`tests/fixtures/commit/harness.ts`). NG-06's "no live git" is consistent only if "live" means the project repository; the decision's "any case" is not.
   Suggested remediation target: contract
   Suggested fix: update DEC-05's choice/why/consequence to the commit harness and the temporary repository, and state in NG-06 that a disposable temporary repository is permitted (only the live project repository, tracker and network are excluded).

2. [minor] cross_artifact_consistency — decisions DEC-04, notes `scope-boundary` (RFIND-09)
   Gap: DEC-04's consequence says "No new export is added, so the content-inventory pins stay untouched" and `notes.scope-boundary` says "no export and no content-inventory pin moves", while API-03, `notes.probe-resolution` and PH-01-S01 require the `commitlintExecFileRunner` export and the `tests/structure/content-inventory.test.ts` update. The contract contradicts itself on whether the export is in scope.
   Suggested remediation target: contract
   Suggested fix: update DEC-04's consequence and the `scope-boundary` note to record the one new probe export and the content-inventory pin update; keep the "no shared commit-message module" scope decision.

3. [nit] ac_quality — criteria AC-05, proofs PROOF-05 (RFIND-10)
   Gap: the 250-token case is described as "answer lines of 92, 100 and 58 columns", but the first rendered line is 100 columns including the `Answer: ` prefix. The body length (272) and the 100-column bound determine the split, so the oracle is testable, but the wording can be read as the rendered line widths.
   Suggested remediation target: contract
   Suggested fix: state the token segments (92/100/58) and the rendered line widths (100/100/58), or name the first line's prefix explicitly.

## Gate decision

READY. All round-1 findings are closed by revision 10 and each proof now establishes its criterion. The three new findings are useful/cosmetic and non-blocking; the contract author should align DEC-04/DEC-05/NG-06 and the two notes in the same revision so the decisions do not contradict the proof. The round closes `pass`; the open findings remain for the coder/PM to resolve or accept during delivery.
