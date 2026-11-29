---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/small-GH-389/brief/02-before-dod.md
---
# PM brief / GH-389
change=GH-389 shape=flagged flags=protected-path state=dod role=pm
revision=contract:6 open-items:9 bundle=sha256:e4a1...

## State (tool)
phase=PH-01 step=none done=PH-01-S01
next=the PM judges the definition of done, then the pull request opens
rounds: pre-code 1, closed with no material finding; review 1, verdict pass, no second round earned
parked=no

## Typed open items (pm)
| Ref | Kind | Statement | Owner | Due | Blocking |
|---|---|---|---|---|---|
| 1 | question | OQ-01, unanswered, so its default applies: glm-5.4 reads images on the word of the ticket. | owner | | no |
| 6 | decision | RFIND-02 stands as useful: does a follow-up change exercise an image read on a visual seat? | PM | PH-01 | no |
| 7 | decision | Tell the retrospective that a run found the digests of TC-LAYER-001 and no reader did. | PM | PH-01 | no |

Blockers: none. The items of mid-delivery are closed and have left the file.

## Flags with unmet add-ons (tool)
| Flag | Add-on | Status |
|---|---|---|
| `protected-path` | a deep review | met: one round, every command re-run, one mutation |
| `protected-path` | the sign-off of the owner, when the change touches the map | not triggered: no pattern changes |

## Findings standing (tool)
Raised: 1, none material. Closed: 1. The definition of done requires every finding to be `closed`,
`withdrawn` or `accepted`, so the PM accepts the raised one or sends it back before the verdict.

## Decisions (author), one line each
DEC-01: glm-5.4 on the eight judgment seats and on designer and image-reviewer; every other seat
and the paid profile stay as they are.
DEC-02: TC-LAYER-001 asserts the tracked set, the committed-clean state and the structural
anchors, and compares no digest.

## Missing (fetch on demand)
- obligations: the status of each on the merge candidate, in the view of the definition of done.
