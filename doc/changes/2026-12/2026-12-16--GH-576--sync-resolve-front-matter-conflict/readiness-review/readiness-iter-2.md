# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-576
Date: 2026-12-16
Pause Required: no

Targeted re-review of contract revision 3 → 5 (bundle sha256:62681dfb1dd727e853fdaae7800b6d11ac906c88b768a3d5990c7860f2522f11),
state `pre_code_read`, shape `phased`, flags `first-of-a-kind, thin-coverage, contract, irreversible`.
Base unchanged at 8ad9f4b3b; only change-folder files differ from the round-1 read head, so round-1
source evidence is reused at the same revision. The delta changes scope, interfaces, assumptions and
risks (new AC-09, PROOF-10/11, DEC-07, fixed-argv merge input, five documents plus TDR-0080), so every
facet was re-evaluated. Round 2 was requested and allowed (`review rounds allowed` → allowed=yes, ceiling=3).
Recorded tool verdicts at revision 5: lint pass (same three warn reasons as revision 3), preflight pass
(events seq 26/27 at a40462d4d; the contract at HEAD is byte-identical), plan validate valid/full.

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

No facet carries a material finding. The round's findings are `useful` and fail no facet.

## Disposition of round-1 findings

| Finding | Round 1 | Revision 5 | Disposition |
|---|---|---|---|
| RFIND-01 (design, material) | marker-less conflicted paths under rerere, modify/delete, diff3 | DEC-01/DEC-04 run the merge with fixed argv `-c rerere.enabled=false -c merge.conflictStyle=merge`, require at least one recognized hunk per conflicted file and fail closed; VFACT-12, AC-04/AC-09, PROOF-04/PROOF-11, TC-04/TC-10; reproduced | resolved, closed by this verdict |
| RFIND-02 (contract, material) | new exported type aliases break the v1 contract inventory | inline structural fields only; no export, no index.ts edit, no fixture change; VFACT-11 corrected; `cmd-contract-inventory` cited at PH-01-S01 and PH-01 | resolved, closed by this verdict |
| RFIND-03 (contract, useful) | unreachable equal-date vector; undefined zero-fit form | vector replaced by the identical-date case; zero-fit `resolved: []` with `resolvedTotal >= 1` defined end to end | resolved, closed by this verdict |
| RFIND-04 (design, useful) | union and TDR-0080 disposition implicit; OQs duplicated | DEC-07 and VFACT-13; OQ-01/02 removed; TDR-0080 D5/D7 amended in place and listed | resolved, closed by this verdict |
| RFIND-05 (design, useful) | commit-failure arm, uncapped reads, byte fidelity | `failed merge-failed` after one abort; 262144-byte cap; byte fidelity; AC-09/PROOF-11/TC-10; abort reproduced | resolved, closed by this verdict (residuals RFIND-10, RFIND-11) |
| RFIND-06 (contract, useful) | glossary row and test spec missing from the docs list | both added to `goal.docs`, PH-03, AC-07, PROOF-08, TC-08 | resolved, closed by this verdict (scoping RFIND-09) |
| RFIND-07 (contract, useful) | no proof drives `runLaneSync` over the real seam | PROOF-10/TC-09 | resolved, closed by this verdict |
| RFIND-08 (process, useful) | glossary says 512 bytes; code and spec say 1024 | out of scope by NG-06, PM-routed | remains open for the PM |

## Findings raised in round 2 (all useful, minor)

9. useful / minor — cross_artifact_consistency (also ac_quality) — contract#AC-07, PROOF-08, PH-04-S01 vs
   DEC-06, RSK-04, NG-06 — **RFIND-09 (contract)**
   Gap: AC-07 ("each states ..."), PROOF-08's predicate and PH-04-S01 require all five documents to carry
   the whole list, while DEC-06, RSK-04 and NG-06 scope the glossary row to the two member names.
   Suggested remediation target: contract. Suggested fix: scope the criterion, proof and pin step per document.

10. useful / minor — ac_quality — contract#DEC-01, work/PH-01-S02 — **RFIND-10 (design)**
    Gap: a file-system write error after the first resolved file is written, and a non-zero
    `git add -- <paths>`, are still unclassified between the two named arms.
    Suggested remediation target: contract. Suggested fix: one sentence (abort once, failed `merge-failed`)
    and one vector.

11. useful / minor — plan_code_area_coverage (cap sizing) — contract#DEC-01, AC-09 — **RFIND-11 (design)**
    Gap: the 262144-byte cap has no supporting fact and sits close to the documents it governs
    (glossary 232720 bytes, feature-dispatch-engine.md 226139 at base; TDR-0082 already exceeds it).
    Suggested remediation target: contract. Suggested fix: record the size fact and choose a cap with headroom.

## What reproduction established

- The isolated merge yields standard two-sided markers (6 marker lines, 2 hunks) both under a rerere
  replay that a plain merge turns marker-less and under repository-local `diff3`; it leaves rr-cache
  unchanged through the following commit.
- After resolved files are staged, a forced commit failure followed by `git merge --abort` restores the
  head, the tree and a clean status, and a second attempt starts clean (PROOF-11's assumption).
- No test pins the sync merge argv and no other suite drives `syncMerge`; `merge.transaction-aborted`
  projects `user-validation` (exit 1) with summary `sync merge failed: <code>` (API-04 holds).
- Evidence: `.local/reproduction-r2.md`, `.local/repro-r2.log`, `.local/repro-r2b.log`.

## Decision routing

- `change`: all remaining notes are contract wording; no owner decision and no human input is needed.
- RFIND-08 is a PM-routed process finding: accept it with a reason and an expiry, or resolve it with the
  follow-up ticket once filed.

## Round

Round 2 raised 3 useful findings (`review finding add-batch`, commit 08293eca5056c8ed78d896f876b15ce104228196),
resolved RFIND-01 to RFIND-07 with notes, and records `pass`. The verdict closes RFIND-01 to RFIND-07;
RFIND-08 to RFIND-11 stay open and do not block readiness.

Next: `jaiship workflow next GH-576` (the tool records the dor_check completion when its guard passes).
