---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Re-sync open recorded lanes through the delivered lane-sync engine path after a
landing with `jaiship sync --open` (bounded engine re-sync budget separate from
the lane's one-iteration budget, additive optional `trigger: "open-sync"`, no
`iteration`; full-tier verification with green gate reuse and verified-head
publication through the delivered lane push use case recording one lane-push
fact); deliver the declared `github-read` credential as `GITHUB_TOKEN` with an
absolute `TMPDIR` beside `PATH` in the shipped harness environment and dispatch
admission version probe, reject a dispatch `--resume-prompt` prescribing a
shell `source`/`.` prefix, and deny `source *`, `. *` and `git fetch*` on the PM
seat with refused-prefix help; and park non-lane coordinator and loop sessions
until the configured base profile's effective peak window ends before spawning
(pre-spawn only; an already-running non-lane session is not parked).

Migration: every installation's shipped harness environment now resolves the
declared `github-read` credential as `GITHUB_TOKEN` at session spawn and the
dispatch admission `opencode --version` probe, and the MCP GitHub server reads
`{env:GITHUB_TOKEN}`. Set `GITHUB_TOKEN` instead of `GITHUB_API_TOKEN`.

Rollback plan: revert the single change commit, including the in-place TDR-0080
decision-act amendment; no persisted state format or migration changes, and the
record changes are one additive optional `trigger` member on
`delivery.dispatch.lane-sync.v1` plus the delivered `dispatch.lane-push` records
written by engine publication.
