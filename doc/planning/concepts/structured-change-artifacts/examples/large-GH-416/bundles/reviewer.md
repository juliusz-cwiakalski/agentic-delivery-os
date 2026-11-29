---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/bundles/reviewer.md
---
# Bundle: reviewer, round 1

Served on the candidate of revision 5. It carries the framing sections of the contract, not the diff, and every command the tool ran. Every row names its origin.

```markdown
# Bundle: reviewer / GH-416 / round 1
change=GH-416 role=reviewer round=1
revisions=contract:5 handovers:PH-01:1 PH-02:1 PH-03:1

## Ticket (origin: the ticket)
The lane pushes its own last evidence commit before it stops, with three acceptance criteria; the full text on demand.

## Criteria claimed and the proofs recorded (origin: contract.oracle; runs from the event log)
| AC | PROOF | Candidate leg | Evidence |
|---|---|---|---|
| AC-1 | PROOF-1 | PASS | the lane-push suite, 2 cases |
| AC-2 | PROOF-2 | PASS | the resolution suite |
| AC-3 | PROOF-3 | PASS | the fold suite, 12 cases |
| AC-4 | PROOF-4 | PASS | the fold suite |
| AC-5 | PROOF-5, PROOF-6 | PASS | the causes suite; the surfaces suite, 12 cases |
| AC-6 | PROOF-7 | PASS | the status golden host |
| AC-7 | PROOF-8 | PASS | three documentation suites |
Base leg, recorded before the first phase: PROOF-6 and PROOF-7 red by failed assertions; PROOF-8 green, a guard.

## Commands the tool ran (origin of each: author or tool; results from the event log)
| Command | Origin | Result |
|---|---|---|
| pnpm typecheck; pnpm test on the lane-push suites; pnpm check:prompt; obligation run, both legs | author; author; author; tool | exit 0; exit 0; exit 0; recorded above |

## Decisions, non-goals, handovers (origins: contract.decisions.taken, contract.goal.nonGoals, handovers)
DEC-1 to DEC-7 and NG-1 to NG-11, one line each. The two the diff can break by accident: NG-2 (no vocabulary growth) and NG-4 (no delivered push removed or narrowed).
Open risks of the handovers: PH-01, the seam's argv is used as delivered; PH-02, a record of another attempt contributes nothing; PH-03, the final message is not machine-observable.

## Flags and the watchlist (origins: contract.flags; computed by the tool)
Flags: data, contract, first-of-a-kind, protected-path; a deep review in this round, and no flag names a second seat.
Watchlist: no file on the watchlist of an obligation changed outside the phase that owns the obligation.

## Missing (fetch on demand)
- work.steps: the reviewer reads the diff, not the steps
- decisions.taken[].why and facts: `jaiship context get --section decisions` and `--section facts`
```
