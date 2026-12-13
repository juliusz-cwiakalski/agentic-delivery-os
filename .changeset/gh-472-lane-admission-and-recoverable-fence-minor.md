---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Admit lanes by declared-path overlap from a pre-fence live-scope read, failing
closed on an unreadable live scope, scoping the sync-iteration budget to the
requesting ref, and keeping the numeric cap as a resource bound that never
serializes disjoint lanes. Recover a holderless stale state fence at acquire
time under a re-check and a transient recovery mutex, expose `state fence status`
and `state fence recover`, and reclaim only a worktree a failed dispatch created
through the dirty-refusing seam.
