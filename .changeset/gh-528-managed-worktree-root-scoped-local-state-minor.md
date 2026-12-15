---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Manage lane worktrees under one external hierarchy at
`<worktree-root>/<cloneKey>/<ref>`, defaulting to
`<hostRoot>/worktrees` with an explicit `lane.worktree-root` root and
parent-directory creation; recorded worktree paths remain authoritative for
resume, recovery, lanes, sync, merge and closeout. The committed lane
containment keeps the `external_directory *` deny and default state-root
allow, adds sibling-worktree external denial under
`~/.jaiship-state/worktrees/**`, allows the repository-shared local scope
`~/.jaiship-state/projects/*/local/**` for external, read and edit, restates
`read *.env` ask, `read *.env.*` ask and `read *.env.example` allow after the
state-root read allow, and allows edit on the worktrees and repository-shared
local subtrees while the rest of the state store stays edit-denied for
coder/pm/contract-author. Expose the three local-state scopes (workstation
`<hostRoot>`, repository-shared `<projectStateRoot>/local` and per-change
`<changeFolder>/.local`) through `jaiship context scopes <ref>` and mirror the
convention across seat prompts, the built lifecycle prompt, root `AGENTS.md`
and the generated Claude plugin. Ignore `doc/changes/**/.local/`, exclude it
from `commit` staging as a forbidden path, and remove the per-change `.local`
directory idempotently during merged closeout apply without touching the
repository-shared scope.
