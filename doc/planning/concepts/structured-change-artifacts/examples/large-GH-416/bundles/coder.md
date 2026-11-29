---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/bundles/coder.md
---
# Bundle: coder, phase PH-02

The envelope the tool serves to a fresh coder session at the start of PH-02. Every section and every row names its origin: the contract (a section), the ticket, the last handover, or the event log.

```markdown
# Bundle: coder / GH-416 / PH-02
change=GH-416 phase=PH-02 role=coder shape=phased flags=data,contract,first-of-a-kind,protected-path
revisions=contract:5 handover-PH-01:1 bundle=sha256:c81f5a3e7d42

## Ticket (origin: the ticket)
The lane pushes its own last evidence commit before it stops: no wrapper needed; a second push is a no-op; a refused push is named in the lane's last message and in the attempt record; status says whether the branch head is on the remote. The ticket carries no typed block.

## Phase (origin: contract.work.PH-02)
Title: Read the lane's push at classification and on dispatch status.
Goal: Make the lane's own act visible in the attempt's reserved evidence and in the operator's answer, from the record and from nothing else.
Makes true: AC-04, AC-06.

## Criteria (origin: contract.criteria)
| ID | Statement |
|---|---|
| AC-04 | A refused push recorded by the lane reaches the attempt's reserved evidence at classification; a record of another attempt or an unreadable store contributes nothing. |
| AC-06 | `dispatch status` carries the additive `lanePush` fact verbatim, is byte-identical without it, and costs at most one bounded record read. |

## Step, paths and verify (origin: contract.work.PH-02; the state from the event log)
| Step | Action | State | Paths | Verify (origin of each command: author) |
|---|---|---|---|---|
| PH-02-S01 | Fold the newest matching record into the reserved evidence at classification, and carry it verbatim as the additive fact of the status answer. | next | write: packages/core/src/app/dispatch.ts, dispatch-lane-view.ts (modify); the fold suite, tests/golden/status-lane-push.txt (add); its host (modify). read: packages/core/src/contracts/dispatch.ts | `pnpm test tests/behaviour/dispatch-lane-push-fold.test.ts` (cwd `.`, exit 0); `pnpm test tests/golden/dispatch-status-worktree.test.ts` (cwd `.`, exit 0) |

## Tests and obligations (origin: contract.proofs)
| PROOF | AC | Test | Observable | Predicate |
|---|---|---|---|---|
| PROOF-03 | AC-03 | TC-LPUSH-003 | The engine push runner's counter and the attempt's evidence after another pusher equalized the heads | Zero engine acts; pr-open; push:clean and lane-push:pushed each once |
| PROOF-04 | AC-04 | TC-LFOLD-001 | The attempt's evidence references after one classification per recordable cause, with a full slice | lane-push:failed and lane-push-cause:<cause> reserved, each once, never truncated |
| PROOF-07 | AC-06 | TC-LSTATUS-002 | The status answer with no matching record and with one | Byte-identical without the fact; verbatim and additive with it |

## Handover from PH-01 (origin: handovers, entry PH-01)
- Done: the seam names one closed cause per child-act outcome; the lane has its push command.
- Deviations: the entrypoint needed no edit; it composes the declared set.
- Open risks: the seam's argv is used as delivered; this phase changed no argument of it.
- Next inputs: one record per act, bound to the attempt identity; a pre-act refusal appends none.

## Non-goals (origin: contract.goal.nonGoals)
| ID | Non-goal |
|---|---|
| NG-01, NG-06, NG-07 | No force push; no merge capability; no credential change. |
| NG-02, NG-03, NG-05 | No vocabulary growth; the engine envelope unchanged; the session convention does change. |
| NG-04, NG-08 to NG-11 | Delivered pushes kept; no retry; no pm-notes schema, wrapper or changeset change. |

## Invariants (origin: contract.decisions.taken, contract.goal.nonGoals)
- DEC-05: no classification growth; the delivered push-parity-unmet row stays the only consequence.
- NG-03 is the non-goal this phase touches: the fold adds its references inside the reserved evidence and leaves the envelope of `dispatch <ref>` as delivered.

## Next phase expects (origin: contract.work.PH-03.handover)
PH-03 in a fresh session after the handover of PH-02 is confirmed; it consumes the cause from the record.

## Missing (fetch on demand)
- decisions.taken[].why: `jaiship context get --section decisions`
- facts: `jaiship context get --section facts`
- work.PH-03.steps: served at the boundary of PH-03
```
