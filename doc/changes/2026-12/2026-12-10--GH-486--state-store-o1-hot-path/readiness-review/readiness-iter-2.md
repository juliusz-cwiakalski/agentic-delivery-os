# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-486
Date: 2026-12-11
Pause Required: no

## Reproduction and Delta

Round 2 re-reads the delta from the round-1 revision (contract revision 8, head
`2fe650e17`) to the current revision 10 (head `9863badf4`), and the source delta
since base `13dc5e28480da5ccccaa0d1e2cf33acbca80f6ab`. The delta touches `goal`,
`criteria`, `proofs` and `work`; `decisions`, `facts` and `flags` are unchanged,
so `decision_capture` is not re-evaluated and its round-1 PASS stands.

Established by reproduction this round:

- `jaiship lint change GH-486` → `verdict=pass`, `reachedStep=measures`
  (was `verdict=fail`, `reachedStep=paths`, `change.paths.unmodified` at round 1).
- `jaiship preflight GH-486` → `verdict=pass checks=7 misses=0`; `typed-block`
  `skipped` (the known GH-473 fold; not treated as a failure).
- `jaiship plan validate GH-486` → `verdict=valid`, artifact
  `yaml:chg-GH-486-contract.yaml`, tier `full`, `readyForDevelopment=true`.
- Ticket `GH-486` (OPEN) read via the tracker; its five acceptance statements map
  to AC-01..AC-05 and are covered.
- The acceptance author's commit `f43435236` added exactly four expected-red test
  files: `state-append-tail`, `state-verify`, `state-concurrency`,
  `state-fence-wait`. All four are now declared `access: read` in PH-01/PH-03.
- Acceptance-test constants match the contract: `state-append-tail.test.ts:40` is
  `256 * 1024`; `state-verify.test.ts:312,332,348` invokes `state verify --json`
  with no positional ref; `state-concurrency.test.ts:147` releases the held fence
  80 ms after the barrier.
- Read `state-append-tail.test.ts` and `state-verify.test.ts`: TC-01 asserts only
  the tail byte window, sequence/checksum contiguity and the tail-verifier link;
  it records no p50/p99 latency. TC-04 asserts torn detection, zero mutation and a
  pre-change ledger opening unchanged; it never exercises the optional open-time
  flag.

## Facet Summary (re-evaluated on the delta)

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS (unchanged — not re-evaluated)
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Verification of the Remediation

- RFIND-01 (process/material) — RESOLVED. The four committed acceptance tests are
  `access: read`, and the `edit: add` tests are declared write paths; lint passes.
- RFIND-02 (contract/material) — RESOLVED. API-5 and PH-01-S02 declare
  `state verify [--json]` as a no-positional-ref verb over the invoking store.
- RFIND-03 (coverage/useful) — RESOLVED. AC-01 and the `append-tail-cap` note
  declare the 256 KiB cap; PROOF-01/PROOF-09 and TC-01/TC-09 cover cap and
  p50/p99 (see RFIND-08 for the residual predicate mismatch).
- RFIND-04 (coverage/useful) — RESOLVED. AC-07/PROOF-07 scope telemetry to CLI
  commands over the invoking store and exclude the audit and MCP compositions.
- RFIND-05 (coverage/useful) — RESOLVED. AC-04/PROOF-04 and PROOF-10/TC-10 cover
  the optional open-time full-verify flag; PH-01-S01 adds it (see RFIND-08 for the
  residual predicate mismatch).
- RFIND-06 (contract/material) — RESOLVED. AC-08/PROOF-08 name the state-layer
  tear-detection sentence and require the size-fresh/explicit-verify boundary;
  PH-04 delivers the reconciliation and TC-08 asserts it.
- RFIND-07 (coverage/useful) — RESOLVED. The `fence-wait-defaults` note declares
  40 attempts x 25 ms base plus 0-10 ms jitter (~1.0-1.4 s), which absorbs the
  80 ms fence release.

## Coverage Cross-Checks

- Every criterion has an obligation: AC-01 (PROOF-01, PROOF-09), AC-02 (PROOF-02),
  AC-03 (PROOF-03), AC-04 (PROOF-04, PROOF-10), AC-05 (PROOF-05), AC-06
  (PROOF-06), AC-07 (PROOF-07), AC-08 (PROOF-08). 8/8 covered.
- The plan delivers every criterion: PH-01 {AC-01, AC-04}, PH-02 {AC-02, AC-04},
  PH-03 {AC-03, AC-05, AC-06, AC-07}, PH-04 {AC-08}. AC-01..AC-08 all delivered.
- Every acceptance test the acceptance author wrote is covered: `state-append-tail`
  (PH-01 read), `state-verify` (PH-01 read), `state-concurrency` (PH-03 read),
  `state-fence-wait` (PH-03 read). New tests TC-02..TC-10 are declared in PH-01/
  PH-02/PH-03/PH-04.

## Findings

1. [material/major] cross_artifact_consistency / test_traceability — `chg-GH-486-contract.yaml#PROOF-01` and `#PROOF-04` (RFIND-08, `contract`, route contract-author)
   Gap: the RFIND-03/RFIND-05 remediation appended evidence clauses to the existing
   obligations while also creating dedicated obligations for the same evidence.
   PROOF-01's predicate asserts "the append p50/p99 at 10k, 50k and 200k is
   independent of ledger size (200k p99 within twice the 10k p99)", but its cited
   test TC-01 (`tests/behaviour/state-append-tail.test.ts`, declared `access: read`)
   measures only the tail byte window and the sequence/checksum contiguity; it
   records no latency. PROOF-04's predicate asserts "the optional open-time flag
   performs the full verification at open and refuses a torn ledger at that point",
   but its cited test TC-04 (`tests/behaviour/state-verify.test.ts`, `access: read`)
   never exercises the flag. Both clauses are already proven by the dedicated
   PROOF-09/TC-09 and PROOF-10/TC-10. Because the cited tests are `access: read`,
   the coder cannot make them satisfy these predicates: the obligation-to-test join
   is internally contradictory and will read as an unproven obligation at DoD.
   Suggested remediation target: contract (proofs).
   Suggested fix: drop the p50/p99 clause from PROOF-01's predicate (keep the cap,
   contiguity and checksum clauses) and drop the open-time-flag clause from
   PROOF-04's predicate (keep torn detection, zero mutation and pre-change open);
   PROOF-09 and PROOF-10 already own the removed clauses.
