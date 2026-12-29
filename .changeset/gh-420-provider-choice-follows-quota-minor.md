---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Make provider choice follow quota headroom and projection: add the `quota-headroom` condition, park cause, condition tie order member and skip reason; the provider observation ledger record (`provider.observation`) and shared refresh seam across dispatch admission and the resident daemon heartbeat; burn-rate projection verdicts (`will-exhaust`, `will-expire`, `clear`) over the declared effective peak multiplier schedule including a disabled policy's retained projection-only override; read-only `provider explain` as the provider family's eighth subcommand; additive provider profile/observation summaries on `dispatch status` and board lane rows; and the committed three-profile policy including the subscription-only profile and preference chain. The change adds no destructive state migration, no new announcement code, no new error identity and no new state record kind beyond the additive `provider.observation`.

Rollback: reverting this change's commits removes the changeset and the additive behavior, including the `provider.observation` record writes, `provider explain`, quota-headroom parks, projection verdicts and status/board observation summaries; existing parks, profile-target records and state ledgers stay readable with no destructive state or schema migration, and additive observation records are inert when the feature is unused.
