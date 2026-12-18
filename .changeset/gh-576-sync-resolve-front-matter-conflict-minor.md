---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Resolve front-matter-only sync merge conflicts by rule: invoke git with
fixed-argv `-c rerere.enabled=false -c merge.conflictStyle=merge`, resolve
`last_updated` to the later valid date and `related_changes` to the
deduplicated lane-then-base union, fail closed on any other conflict, and add
additive `resolved`/`resolvedTotal` fields to the lane-sync record, sync answer,
`--check` echo and human renderer.
