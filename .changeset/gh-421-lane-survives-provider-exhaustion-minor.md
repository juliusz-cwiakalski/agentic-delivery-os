---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Keep a running lane alive through provider exhaustion and peak windows by moving affected seats to a later eligible profile's substitute through the shared switch-or-park watch layer used by both dispatch-owned and resident daemon watches; issue one bounded-grace stop and preserved-state restart on the same branch and worktree, return seats to their bound providers between sessions, record bounded `seatSwitches` on lane records, bump the event taxonomy to v3 with one `switched` frame per switch, and extend queue parks with `quota-exhausted` and `balance-below-floor` causes, surfaces and resume behavior.

Rollback plan: revert the change commits as a normal five-package minor revert restoring the prior watch, park, taxonomy and surface behavior with no stored-state migration or new state record kind.
