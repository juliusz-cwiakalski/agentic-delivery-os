---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Declare the PM seat's shell policy in the delivered agent definition: the
lifecycle families on the `jaiship` binary and the branch-state git reads are
allowed, the CEO's authority verbs, arbitrary build and gate execution and raw
git writes are denied, and the project harness configuration stops contradicting
the definition. The policy is a role boundary, not a sandbox; shell, glob and
list remain uncontained on harness 2.3.2 (#468).
