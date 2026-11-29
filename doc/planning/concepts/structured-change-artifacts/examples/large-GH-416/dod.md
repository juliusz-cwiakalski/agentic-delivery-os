---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/dod.md
---
# Definition of done

The view `jaiship brief change GH-416` serves at the state `dod`. The statuses are illustrative: no leg was ever run for this change. They are the statuses the design would record, judged from the delivered tests.

## Criteria and obligations (candidate: the branch head the final gate ran on; contract revision 7)

| AC | PROOF | Method | Base leg | Candidate leg |
|---|---|---|---|---|
| AC-01 | PROOF-01 | test, TC-LPUSH-001 | not attempted: a developer test, written with the code | PASS, 2 cases |
| AC-02 | PROOF-02 | test, TC-LRES-001 | not attempted: a developer test, written with the code | PASS |
| AC-03 | PROOF-03 | test, TC-LPUSH-003 | not attempted: a developer test, written with the code | PASS |
| AC-04 | PROOF-04 | test, TC-LFOLD-001 | not attempted: a developer test, written with the code | PASS |
| AC-05 | PROOF-05 | test, TC-LCAUSE-001 | not attempted: a developer test, written with the code | PASS |
| AC-05 | PROOF-06 | test, TC-LMSG-001 | attempted: FAIL, red, failed assertion | PASS |
| AC-06 | PROOF-07 | test, TC-LSTATUS-002 | attempted: FAIL, red, failed assertion | PASS |
| AC-07 | PROOF-08 | command | attempted: PASS, a guard; the added case is the `push` page and its rows | PASS |
| AC-01 | PROOF-09 | test, TC-LGIT-001 | attempted at revision 6: FAIL, red, failed assertion, 9 of 14 cases | PASS, 14 cases |

- Base leg: attempted for the four obligations the log names, and for no other. The acceptance obligations PROOF-06, PROOF-07 and PROOF-08, written first under `data`, ran once before the first phase; the characterization obligation PROOF-09, the add-on of `thin-coverage`, ran at revision 6. None was unattemptable. Reds: three (PROOF-06, PROOF-07, PROOF-09). Guards: one. The five developer tests did not run on the base: a test that imports a module absent on the merge base cannot reach an assertion, and that is not a red.
- Candidate leg: nine of nine PASS, none skipped, none stale: the run followed the last edit. The aggregate gate reports four skipped cases; whether they fall on the watchlist of an obligation is not recorded.
- No waiver stands.

## Flags and their add-ons

| Flag | Add-ons | Met |
|---|---|---|
| data | the pre-code reader; a concurrency rehearsal (PROOF-03); acceptance tests written first | yes; yes; yes (PROOF-06 and PROOF-07, base leg recorded) |
| contract | the pre-code reader; a consumer check (PROOF-07) | yes; yes |
| first-of-a-kind | the pre-code reader | yes |
| protected-path | a deep review; the owner's sign-off only if the diff touches the map | yes; not required |
| thin-coverage | characterization tests first (PROOF-09) | yes, from revision 6 |

## Documents, findings, verdict

- Documents in `docs:`: four of four reconciled by the doc-syncer.
- Findings, 54 in all. The gate requires every finding to be `closed`, `withdrawn` or `accepted`.

| Status | Count | Findings |
|---|---|---|
| `closed` | 48 | the three of the preflight, by the run on revision 2; the others by the verdict of the round after the fix |
| `withdrawn` | 2 | RFIND-14, RFIND-54 |
| `accepted` | 4 | by the PM, to 2026-12-27: RFIND-38, ruled open; RFIND-39, the diagnostic channel is not delivered and no criterion requires it; RFIND-52 and RFIND-53, separate work |

- Verdict: met. It is the PM's judgment, recorded as an event.
