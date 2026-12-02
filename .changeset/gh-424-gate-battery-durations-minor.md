---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Make the closeout lane-log sweep deterministic when dated entries share a
directory timestamp: equal mtimes now tie-break by name descending, so a
filesystem whose timestamps collapse to one tick (tmpfs stamps whole jiffies)
cannot let an older over-cap entry take the budget and disclose a newer small
entry as omitted. The newest-first order, the 33,554,432-byte cap, the truncation
disclosure, the merge/refusal semantics, and the nothing-fits refusal are
unchanged.
