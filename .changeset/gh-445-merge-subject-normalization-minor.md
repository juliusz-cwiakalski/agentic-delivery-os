---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Evaluate the merge landing subject against the repository commitlint contract
before the squash landing: a compliant provider title is transmitted
byte-identically, a non-compliant title that carries a contract header is
normalized deterministically (prefix preserved, em/en dashes replaced,
first description character lower-cased, whitespace collapsed, and the whole
header cut to 100 code units at a word boundary), and an unrepairable subject
refuses the new `merge.landing-subject-unusable` identity (user,
non-retryable, not_landed, exit 1) with one closed reason
(`prefix-over-budget`, `description-unfittable`, `residual-non-conforming`)
before any landing call. The delivered `merge(<ref>): squash <sourceRef>`
fallback is preserved byte-for-byte; its `merge` type is outside the eleven
`type-enum` values, so a fallback landing remains the declared residual.
