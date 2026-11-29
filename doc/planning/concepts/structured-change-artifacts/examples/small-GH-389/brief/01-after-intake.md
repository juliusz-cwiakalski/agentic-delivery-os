---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/concepts/structured-change-artifacts/examples/small-GH-389/brief/01-after-intake.md
---
# PM brief / GH-389
change=GH-389 shape=flagged flags=protected-path state=contract role=pm
revision=contract:4 open-items:2 bundle=sha256:5d02...

## State (tool)
intake=complete: three verified facts recorded, one flag proposed and confirmed, none removed
next=the contract author writes the card (`context bundle --for contract-author`)
rounds: pre-code 0; review 0. The flagged shape runs the pre-code reader after the preflight.
parked=no

## Typed open items (pm)
| Ref | Kind | Statement | Owner | Due | Blocking |
|---|---|---|---|---|---|
| 1 | question | Must a visual seat read one image on glm-5.4 before the merge? Default: no; the word of the ticket stands, and a failed read is a fix. | owner | | no |
| 2 | next action | Read the pre-code round before the coder starts; a material finding returns the card to its author. | PM | PH-01 | no |

Blockers: none.

## Flags with unmet add-ons (tool)
| Flag | Add-on | Status |
|---|---|---|
| `protected-path` | a deep review | open; due at the review |
| `protected-path` | the sign-off of the owner, when the change touches the map | not triggered: the change alters seat values and no pattern |

## Missing (fetch on demand)
- ticket: the mapping, seat by seat.
- facts: VFACT-01 to VFACT-03, with how each was checked.
