# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-486
Date: 2026-12-11
Pause Required: no

## Reproduction and Delta

Targeted re-review of the exact delta from the round-2 reviewed contract revision 10
(`4df2756e9`) to revision 13 (`635b4e5b5`). `git diff` between the two revisions shows
the delta is exactly:

- `revision`/`generatedBy` bookkeeping (10 -> 13).
- `DEC-07` added: an obligation's cited test must exercise exactly its predicate; evidence
  needing a second, different test is a second obligation.
- `PROOF-01` predicate trimmed: removed the "append p50/p99 at 10k/50k/200k is independent
  of ledger size" clause; kept the 256 KiB tail cap, contiguous sequences and checksum.
- `PROOF-04` predicate trimmed: removed the "optional open-time flag refuses a torn ledger
  at open" clause; kept torn-with-position, zero mutation and the pre-change open.

No other section changed. Because the delta touches `proofs` and `decisions`, this round
re-evaluates the affected facets and confirms the rest stand.

Established by reproduction this round (revision 13):

- `jaiship lint change GH-486` -> `verdict: pass`, `reachedStep: measures`.
- `jaiship preflight GH-486` -> `verdict=pass checks=7 misses=0`; every check `status=pass`
  (`citations` 10, `commands` 29, `literals` 70, `obligations` 8), all `verify` commands
  ran `exit=0`, and `typed-block` `skipped` (the known GH-473 fold; not a failure).
- Read the two read-only acceptance tests against the trimmed predicates:
  - `tests/behaviour/state-append-tail.test.ts` (TC-01) asserts the 256 KiB tail cap
    (`readBytes <= 256 * 1024` at 10k/50k/200k), contiguous sequences and checksums
    (`firstLedgerBreak` undefined), and the tail-verifier checksum/link refusal; it records
    no latency. Matches the trimmed PROOF-01 predicate; no over-claim.
  - `tests/behaviour/state-verify.test.ts` (TC-04) asserts `state.store.torn` with the
    record position and zero mutation, and a pre-change ledger opening unchanged (same
    digest, no migration artifact). It does not exercise the optional open-time flag.
    Matches the trimmed PROOF-04 predicate; no over-claim.
- Cross-checked the other read-only acceptance tests: TC-03 (`state-concurrency`) exercises
  PROOF-03's predicate, and TC-06 (`state-fence-wait`) exercises PROOF-06's predicate.

## Facet Summary (re-evaluated on the delta)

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

## Verification of RFIND-08

- RFIND-08 (contract/material) — RESOLVED. The proof-to-test join is explicit and every
  cited `access: read` test now exercises exactly its obligation's predicate:
  PROOF-01 -> TC-01 (cap, contiguity, checksum; no latency clause left on the obligation),
  PROOF-04 -> TC-04 (torn with position, zero mutation, pre-change open; no open-time-flag
  clause left on the obligation). PROOF-09/TC-09 own the p50/p99 evidence and
  PROOF-10/TC-10 own the open-time-flag evidence. DEC-07 records the join rule and is
  consistent with the two trims.

## Coverage Cross-Checks

- Every criterion has at least one obligation: AC-01 {PROOF-01, PROOF-09},
  AC-02 {PROOF-02}, AC-03 {PROOF-03}, AC-04 {PROOF-04, PROOF-10}, AC-05 {PROOF-05},
  AC-06 {PROOF-06}, AC-07 {PROOF-07}, AC-08 {PROOF-08}. 8/8 covered; the trims did not
  drop a criterion's coverage (AC-01 retains PROOF-09, AC-04 retains PROOF-10).
- Each criterion's remaining statement clause is owned by an obligation: AC-01's latency
  clause by PROOF-09; AC-04's open-time-flag clause by PROOF-10.
- Plan still delivers every criterion: PH-01 {AC-01, AC-04}, PH-02 {AC-02, AC-04},
  PH-03 {AC-03, AC-05, AC-06, AC-07}, PH-04 {AC-08}. The new tests TC-09/TC-10 remain
  declared `access: write edit: add` in PH-01.

## Findings

No remaining finding. RFIND-08 is genuinely resolved and the two trims introduced no new
inconsistency: each proof's predicate is now narrower than or equal to what its cited test
can show, while every AC statement clause still has an owning obligation.
