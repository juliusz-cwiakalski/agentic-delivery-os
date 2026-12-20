---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Lift the unconditional 2500 ms `step done` fence-wait clamp so an explicit
`--wait-ms` or valid `JAISHIP_STATE_FENCE_WAIT_MS` ask is honored up to the
30000 ms cap while an unasked caller keeps the 2500 ms default, preserving the
flag-over-environment precedence and one-attempt `0`/`--no-wait` behavior and
leaving other commands at their 8000 ms default. Report the effective bound and
additive `maxWaitMs` 30000 in the central state-store `acquireFence`
`state.lock.busy` refusal location, CLI JSON error envelope, printed refusal
detail and `error.summary`, with path-only refusals unchanged. Replace the
coder role retry loop with one-time wait-ask guidance, regenerate the Claude
plugin, and reconcile the ten affected current-truth pages while keeping the
frozen GH-543 Step done boundary sentence intact.
