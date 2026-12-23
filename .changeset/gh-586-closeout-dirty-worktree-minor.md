---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Preserve a merged lane worktree's uncommitted files byte-identically under
`<state root>/closeout-lane-files/<workItemRef>/` at their worktree-relative
paths, verify each copy, bring the worktree to a clean post-preservation state
and remove it while naming every kept relative path in the applied step detail
and human closeout summary; keep an open or unmerged change's dirty worktree
refused `closeout.branch.unsafe` with the uncommitted file paths named and the
outcome unchanged; append the missing pr completion `phase.transition` before
`capsule.closed` idempotently and include it in the close payload count and
digest; reconcile the closeout, capsule, state-layer and operations
documentation; and extend the doc-conformance assertions.
