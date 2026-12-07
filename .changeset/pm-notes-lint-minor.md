---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Add pm-notes and delivery-registry lint and the registry transition record:
typed-when-present pm-notes vocabulary with the full/lite variant and its
pinned required-phase set, a read-only `lint` command with named targets, five
classified lint error rows under a new `lint` domain kind, and the
`commit --phase` atomic form writing idempotent `phase.transition` records
through the state port with a rebuildable derived projection. The lifecycle
state itself is the `workflow` family's fold over the change's events, with
progress recorded by `step done`.
