---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/bundles/pre-code-reader.md
---
# Bundle: pre-code reader, round 1

Served after the preflight passed on revision 2, for one adversarial pass over the side effects of the design, contract gaps and test adequacy. Every row names its origin.

```markdown
# Bundle: pre-code-reader / GH-416 / round 1
change=GH-416 role=pre-code-reader round=1 shape=phased flags=data,contract,first-of-a-kind,protected-path
revisions=contract:2 bundle=sha256:6b0e92d41a73

## Ticket (origin: the ticket)
The lane pushes its own last evidence commit before it stops: no wrapper needed; a second push is a no-op; a refused push is named in the lane's last message and in the attempt record; status says whether the branch head is on the remote. The ticket carries no typed block.

## Goal and non-goals (origin: contract.goal)
Statement: when the lifecycle ends, the lane itself has pushed its last evidence commit, recorded the outcome and named any refusal.
| ID | Non-goal |
|---|---|
| NG-01, NG-06, NG-07 | No force push; no merge capability; no credential change. |
| NG-02, NG-03, NG-05 | No vocabulary growth; the engine envelope unchanged; the session convention does change. |
| NG-04, NG-08 to NG-11 | Delivered pushes kept; no retry; no pm-notes schema, wrapper or changeset change. |

## Criteria and their proofs (origin: contract.criteria, contract.proofs)
| AC | PROOF | Method | Test or command | Expected on base |
|---|---|---|---|---|
| AC-01 | PROOF-01 | test | TC-LPUSH-001 | red |
| AC-02 | PROOF-02 | test | TC-LRES-001 | red |
| AC-03 | PROOF-03 | test | TC-LPUSH-003 | red |
| AC-04 | PROOF-04 | test | TC-LFOLD-001 | red |
| AC-05 | PROOF-05, PROOF-06 | test | TC-LCAUSE-001, TC-LMSG-001 | red |
| AC-06 | PROOF-07 | test | TC-LSTATUS-002 | red |
| AC-07 | PROOF-08 | command | the three documentation suites | green, a guard |

## Decisions (origin: contract.decisions.taken; one line each)
| DEC | Choice |
|---|---|
| DEC-01 | A prompt-required command, thin over the delivered seam. |
| DEC-02 | One append-only record kind, folded at classification. |
| DEC-03 | Status reads the record; the answer is a snapshot. |
| DEC-04 | A closed cause vocabulary produced inside the seam. |
| DEC-05 | No classification growth. |
| DEC-06 | Pull request, its URL on the delivery request, the phase completion commit, `push <ref>`, final message, stop. |
| DEC-07 | One decision record amends the push ownership. |

## Verified facts (origin: contract.facts)
| ID | Statement | Checked by |
|---|---|---|
| VFACT-01 | The commit primitive never pushes; the engine pushes only at classification. | read |
| VFACT-02 | The seam's argv is not a git invocation. | read |
| VFACT-03 | The reserved block holds five references. | read |
| VFACT-04 | No delivered test runs the seam against git. | command |
| VFACT-05 | The push seam resolves no credential; git reads the ambient credential chain. | read |

## Work, flags, preflight (origins: contract.work, contract.flags, the event log)
Work: PH-01 declares the contracts, corrects the seam and adds the command (AC-01, AC-02, AC-03, AC-05; 2 steps); PH-02 reads the push at classification and on status (AC-04, AC-06); PH-03 instructs the push on the agent surfaces and records the decision (AC-05, AC-07).
Flags: data, contract, first-of-a-kind, protected-path; their add-ons are this reader, a rehearsal, a consumer check, acceptance tests written first and a deep review.
Preflight: PASS on revision 2, which closed the three mechanical findings raised on revision 1.

## Missing (fetch on demand)
- decisions.taken[].why: `jaiship context get --section decisions`
- work.PH-*.steps: the reader judges the design and the proofs, not the steps
```
