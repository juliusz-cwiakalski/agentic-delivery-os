---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/small-GH-389/bundles/reviewer.md
---
# Bundle: reviewer / GH-389 / round 1
shape=flagged flags=protected-path role=reviewer round=1 ceiling=2
revision=contract:6 bundle=sha256:b480...
diff=4 files, +43 -54 candidate=5597c6d503a8

## Ticket (tracker)
GH-389: adopt zai-coding-plan/glm-5.4 wherever glm-5.3 was used, keep glm-5.3-flash, and treat
glm-5.4 as multimodal. Keep 24 seats, capability identical per seat across profiles, flash seats
text-only, vision seats on glm-5.4 or deepseek.

## Goal and non-goal (author)
Goal: the eight judgment seats and the two visual seats of the delivery profile run on
zai-coding-plan/glm-5.4. `docs:` is none.
NG-1: no change to the paid profile, to seats pm, editor and image-generator, to the schema of
the configuration, to the command allowlist or to a pattern of the surface map.

## Criteria, oracle and recorded runs (author; the runs are the tool's)
| ID | Proof: observable, predicate | Base | Candidate |
|---|---|---|---|
| AC-1 | PROOF-1, the exit status and case counts of `bun test` on the two reference suites: exit 0; selected, executed and passed are equal | red, a failed assertion | PASS, 91 of 91 |
| AC-2 | PROOF-2 (test TC-ADOPT-001), the 48 seat bodies the reference suite reads: every row of AC-2 holds | red, a failed assertion | PASS, 1 of 1 |
| AC-3 | PROOF-3 (test TC-LAYER-001), the run and its case names: exit 0; three cases pass; none compares a digest | green, a guard | PASS, 3 of 3 |

## Decisions that constrain the diff (author)
DEC-1: glm-5.4 on the eight judgment seats and on designer and image-reviewer; every other seat
and the paid profile stay as they are.
DEC-2: TC-LAYER-001 asserts the tracked set, the committed-clean state and the structural
anchors, and compares no digest.

## Flags and add-ons (tool proposed, PM confirmed)
`protected-path`: a deep review, this round. The sign-off of the owner is not triggered: no
pattern of the map changes.

## Watchlist hits (tool; the CI workflow of each obligation is untouched)
| Obligation | Touched by the diff | What to check |
|---|---|---|
| PROOF-1 | the two test files of its command | each edited expectation still follows a row of AC-2 |
| PROOF-2 | its test file; the configuration file | the seat matrix pin follows AC-2 and nothing is loosened |
| PROOF-3 | its test file; the configuration file | the rework asserts AC-3 and drops only the two digests |

## Commands the tool ran (tool; each has the origin author)
| Command | Where | Result |
|---|---|---|
| `bun test` on the three suites that read the file | PH-01_S01, twice | FAIL, 94 run and 2 failed; then PASS, 94 of 94 |
| `bun test tests/structure/namespace-layer.test.ts` | PROOF-3, base, then the mutant with the digests restored | PASS, 3 of 3 on the base; FAIL, 3 run and 2 failed on the mutant |
| the seat matrix case, alone | PROOF-2, base and candidate | FAIL, 1 run and 1 failed; then PASS, 1 of 1 |
| the two reference suites | PROOF-1, candidate | PASS, 91 of 91 |

## Findings of earlier rounds (coder)
RFIND-1, contract, material, resolved by the reviewer: TC-LAYER-001 compared the configuration
file with two digests, and the card named no criterion for it.

## Missing (fetch on demand)
- work: the step of PH-01. The reviewer reads the diff from git.
- facts: VFACT-1 to VFACT-4, with how each was checked.
- criteria.AC-2: its six rows.
