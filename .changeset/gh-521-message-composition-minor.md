---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Add the message composition service: a typed `delivery.message.context.v1`, a
declarative template registry with layered overrides, a pure renderer and
validator, the read-only `message` family, the normalizer and phase-subject
fixes that replace the identifier-stripping sanitizer, and the remaining typed
producers — typed writes, blockers answers, open-items repairs and
`commit --from-phase` — rendered through the service.
