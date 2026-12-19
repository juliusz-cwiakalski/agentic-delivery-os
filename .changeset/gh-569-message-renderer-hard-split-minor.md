---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Harden the commit-message renderer so `wrapMessageText` wraps prose at the line limit and hard-splits any word longer than the available width at that width, preserving every token character across continuation lines with no leading space, while keeping the validator caps, template registry, error vocabulary and golden message fixtures unchanged.
