---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/small-GH-389/dod.md
---
# Definition of done / GH-389
change=GH-389 shape=flagged flags=protected-path state=dod role=pm
contract=6 candidate=5597c6d503a8

## Obligations on the merge candidate (tool)
| ID | For | Proof | Base leg | Candidate leg | Status |
|---|---|---|---|---|---|
| PROOF-01 | AC-01 | `bun test` on the two reference suites | red, a failed assertion | PASS: 91 selected, 91 executed, 91 passed | met |
| PROOF-02 | AC-02 | test TC-01, the seat matrix | red, a failed assertion | PASS: 1 of 1 | met |
| PROOF-03 | AC-03 | test TC-LAYER-001 | green, a guard | PASS: 3 of 3; red under the mutation that restores the digests | met |

All three are required for merge. None is WAIVED, STALE, SKIPPED or NOT_APPLICABLE, and no base
leg is unattempted. `docs:` is none, so there is no document to reconcile.

## Flags and their add-ons (the tool proposes, the PM confirms)
| Flag | Add-on | Met |
|---|---|---|
| `protected-path` | a deep review | yes: one round, every command re-run, one mutation |
| `protected-path` | the sign-off of the owner, when the change touches the map | not triggered: no pattern changes |

## Findings (tool)
The gate requires every finding to be `closed`, `withdrawn` or `accepted`: 1 closed, 1 accepted, none raised.

| ID | Category | Materiality | Status |
|---|---|---|---|
| RFIND-01 | contract | material | closed: the contract author's revision 6, confirmed by the verdict of review round 1 |
| RFIND-02 | fact | useful | accepted by the PM: a follow-up change exercises an image read on a visual seat; expires 2026-12-23 |

## Cost (`jaiship spend change GH-389`)
The delivery of GH-389 recorded no session, no token and no minute, so the join of the harness
telemetry by `runId` answers nothing. The tool prints the shape below and names the missing
source; a missing source never blocks.

Per role (pm, contract-author, pre-code-reader, coder, reviewer, pr-manager) and per phase, the
columns are sessions, input tokens, output tokens, cache tokens and minutes. Each cell reads
`unavailable` for this change, and so does every figure of the one row per change that the
closeout writes to `measurement-baseline.yaml`.

| Gate | Rounds | Findings, by category and materiality |
|---|---|---|
| preflight | 2 runs | none |
| pre-code reading | 1, not substantial | none |
| delivery | 1 step | 1 contract, material, raised by the coder |
| review | 1, not substantial | 1 fact, useful |
