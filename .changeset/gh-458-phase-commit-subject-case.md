---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Derive a phase commit's subject with the stored title's first character lowercased, so a `commit --from-phase` subject satisfies the repository's conventional-commit `subject-case` rule.

The stored phase title, the derived body and the `change.phase.title.invalid` refusal are unchanged.
