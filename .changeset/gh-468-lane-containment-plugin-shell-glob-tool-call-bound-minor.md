---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Carry a lane's shell and glob containment and its per-tool-call bound by one committed OpenCode Plugin API v2 module `.opencode/plugin/lane-containment.ts` (TDR-0105): the `permission.evaluate` hook denies escaping shell commands and glob patterns with session-visible named boundary messages and leaves other calls to the committed rules, the `tool.transform` wrapper bounds each tool call at 2,700,000 ms by default with `0` disabling and the factory as the only override while composing `execCtx.signal`, the `.opencode/opencode.jsonc` permissions block stays byte-unchanged with only its comment updated, and the behaviour tests, doc pins, reconciled docs and live v2.6.7 probe evidence record the truthful limits. No list tool is modelled and no product package, API, configuration key, environment variable, flag or evidence family is added.

Release: minor lockstep bump across the five fixed-group packages with no package added or dropped and no configuration key or feature flag; the change adds the committed plugin, tests, documentation, pins and this changeset with no schema, data, state or migration effect.

Rollback: normal revert of the plugin, comment, test, pin, documentation and changeset commits per TDR-0105, with no data, schema or state migration effect; an operator can also disable the bound by committing bound `0` or remove the plugin file in a reviewable change.
