---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/bundles/pre-code-reader.md
---
# Bundle: pre-code reader, round 1

Served after the preflight passed on revision 2, for one adversarial pass over the side effects of the design, contract gaps and test adequacy. Every row names its origin.

```markdown
# Bundle: pre-code-reader / GH-416 / round 1
change=GH-416 role=pre-code-reader round=1
revisions=contract:2

## Ticket (origin: the ticket)
The lane pushes its own last evidence commit before it stops: no wrapper needed; a second push is a no-op; a refused push is named in the lane's last message and in the attempt record; status says whether the branch head is on the remote. The ticket carries no typed block.

## Goal and non-goals (origin: contract.goal)
Statement: when the lifecycle ends, the lane itself has pushed its last evidence commit, recorded the outcome and named any refusal.
| ID | Non-goal |
|---|---|
| NG-1, NG-6, NG-7 | No force push; no merge capability; no credential change. |
| NG-2, NG-3, NG-5 | No vocabulary growth; the engine envelope unchanged; the session convention does change. |
| NG-4, NG-8 to NG-11 | Delivered pushes kept; no retry; no pm-notes schema, wrapper or changeset change. |

## Criteria and their proofs (origin: contract.criteria, contract.oracle)
| AC | PROOF | Method | Test or command | Baseline |
|---|---|---|---|---|
| AC-1 | PROOF-1 | test | TC-LPUSH-001 | red |
| AC-2 | PROOF-2 | test | TC-LRES-001 | red |
| AC-3 | PROOF-3 | test | TC-LPUSH-003 | red |
| AC-4 | PROOF-4 | test | TC-LFOLD-001 | red |
| AC-5 | PROOF-5, PROOF-6 | test | TC-LCAUSE-001, TC-LMSG-001 | red |
| AC-6 | PROOF-7 | test | TC-LSTATUS-002 | red |
| AC-7 | PROOF-8 | command | the three documentation suites | green, a guard |

## Decisions (origin: contract.decisions.taken; one line each)
| DEC | Choice |
|---|---|
| DEC-1 | A prompt-required command, thin over the delivered seam. |
| DEC-2 | One append-only record kind, folded at classification. |
| DEC-3 | Status reads the record; the answer is a snapshot. |
| DEC-4 | A closed cause vocabulary produced inside the seam. |
| DEC-5 | No classification growth. |
| DEC-6 | Pull request, URL note, phase complete, push, final message, stop. |
| DEC-7 | One decision record amends the push ownership. |

## Verified facts (origin: contract.facts)
| ID | Statement | Checked by |
|---|---|---|
| VFACT-1 | The commit primitive never pushes; the engine pushes only at classification. | read |
| VFACT-2 | The seam's argv is not a git invocation. | read |
| VFACT-3 | The reserved block holds five references. | read |
| VFACT-4 | No delivered test runs the seam against git. | command |

## Work, flags, preflight (origins: contract.work, contract.flags, the event log)
Work: PH-01 declares the contracts, corrects the seam and adds the command (AC-1, AC-2, AC-3, AC-5; 2 steps); PH-02 reads the push at classification and on status (AC-4, AC-6); PH-03 instructs the push on the agent surfaces and records the decision (AC-5, AC-7).
Flags: data, contract, first-of-a-kind, protected-path; their add-ons are this reader, a rehearsal, a consumer check, acceptance tests written first and a deep review.
Preflight: PASS on revision 2, after three mechanical findings closed on revision 1.

## Missing (fetch on demand)
- decisions.taken[].why: `jaiship context get --section decisions`
- work.PH-*.steps: the reader judges the design and the proofs, not the steps
```
