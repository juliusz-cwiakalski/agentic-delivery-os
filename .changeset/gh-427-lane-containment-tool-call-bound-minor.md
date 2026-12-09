---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Confine a lane's read, grep and edit tools to its checkout, worktree and default
`~/.jaiship-state` root with a committed `external_directory` permission block, and
declare in every seat prompt where its state lives. Shell, glob, list and the
withdrawn `lane.tool-call-bound` running-part read are not delivered here; each is
a residual tracked by #468 with its refuting reference-host evidence.
