---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Add the GitLab code host: the adapter creates, updates, reads, resolves and
lands merge requests, declares five supported operations and five
`plan-restriction` gaps with their anchored reasons, and reads pipelines and one
bounded failure-log excerpt in depth. The transport is CLI-first — one
`ProviderTransport` over `glab api` with a bounded composition probe, a declared
API fallback and no per-request failover — and the closeout thread step
delegates to the adapter's supported member.
