---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Record the lane worktree durably at provisioning and before any spawn as an
append-only `dispatch.lane-worktree` family, so a failed spawn or a dead
dispatch CLI never poisons the retry: reuse tolerates the recorded path, adopts
a pristine unrecorded worktree at the placement path, refuses a dirty or
foreign-branch one untouched, and re-creates a missing recorded path. An
adopted worktree is ownership-tracked and never removed by the create-path
rollback.
