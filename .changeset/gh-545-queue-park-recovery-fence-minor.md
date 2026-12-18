---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Fix the sharded state fence and queue-park recovery: a no-arg
`acquireFence(token)` on a sharded root always holds the repository group-store
fence at the root while an explicit change ref holds only that change shard's
fence, and a clear-observed park whose recorded condition is clear completes
recovery directly with its recovered record and `park-auto-recovery` incident,
preserving `clearObservedAt` without appending a second marker, while a
not-clear marker stays the stuck finding and claim refusal. Production dispatch
runs the recovery pass before any session so a second dispatch does not fail
`queue.park-condition-stuck` once the marker has recovered. The changeset is
released lockstep across the five fixed-group packages.
