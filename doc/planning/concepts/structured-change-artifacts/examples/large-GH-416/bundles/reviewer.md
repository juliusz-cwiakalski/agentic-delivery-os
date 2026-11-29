---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/bundles/reviewer.md
---
# Bundle: reviewer, round 1

Served on the candidate of revision 5. It carries the framing sections of the contract, not the diff, and every command the tool ran. Every row names its origin.

```markdown
# Bundle: reviewer / GH-416 / round 1
change=GH-416 role=reviewer round=1 shape=phased flags=data,contract,first-of-a-kind,protected-path
revisions=contract:5 handovers:PH-01:1 PH-02:1 PH-03:1 bundle=sha256:e4d7b28c5f16

## Ticket (origin: the ticket)
The lane pushes its own last evidence commit before it stops, with seven acceptance criteria; the full text on demand.

## Goal (origin: contract.goal)
When the lifecycle ends, the lane itself has pushed its last evidence commit, recorded the outcome and named any refusal, whether or not its dispatch wrapper is alive.

## Criteria claimed and the proofs recorded (origin: contract.proofs; runs from the event log)
| AC | PROOF | Candidate leg | Evidence |
|---|---|---|---|
| AC-01 | PROOF-01 | PASS | the lane-push suite, 2 cases |
| AC-02 | PROOF-02 | PASS | the resolution suite |
| AC-03 | PROOF-03 | PASS | the fold suite, 12 cases |
| AC-04 | PROOF-04 | PASS | the fold suite |
| AC-05 | PROOF-05, PROOF-06 | PASS | the causes suite; the surfaces suite, 12 cases |
| AC-06 | PROOF-07 | PASS | the status golden host |
| AC-07 | PROOF-08 | PASS | three documentation suites |
Base leg, recorded before the first phase: PROOF-06 and PROOF-07 red by failed assertions; PROOF-08 green, a guard.

## Commands the tool ran (origin of each: author or tool; results from the event log)
| Command | Origin | Result |
|---|---|---|
| pnpm typecheck; pnpm test on the lane-push suites; pnpm check:prompt; obligation run, both legs | author; author; author; tool | exit 0; exit 0; exit 0; recorded above |

## Decisions, non-goals, handovers (origins: contract.decisions.taken, contract.goal.nonGoals, handovers)
DEC-01 to DEC-07 and NG-01 to NG-11, one line each. The two the diff can break by accident: NG-02 (no vocabulary growth) and NG-04 (no delivered push removed or narrowed).
Open risks of the handovers: PH-01, the seam's argv is used as delivered; PH-02, a record of another attempt contributes nothing; PH-03, the final message is not machine-observable.

## Flags and the watchlist (origins: contract.flags; computed by the tool)
Flags: data, contract, first-of-a-kind, protected-path; a deep review in this round, and no flag names a second seat.
Watchlist: no file on the watchlist of an obligation changed outside the phase that owns the obligation.

## Findings of earlier rounds (pre-code reader)
RFIND-25, process, material, resolved: the contract author claims revision 5, which declares the page in the paths of the phase that moves the count. The verdict of this round closes it or sends it back.

## Missing (fetch on demand)
- work.steps: the reviewer reads the diff, not the steps
- decisions.taken[].why and facts: `jaiship context get --section decisions` and `--section facts`
```
