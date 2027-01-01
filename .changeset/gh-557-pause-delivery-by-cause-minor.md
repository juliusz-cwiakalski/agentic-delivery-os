---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Extend lane pausing beyond the peak window: `dispatch stop` admits the closed three-cause set (`peak-window`, `owner-hold`, `maintenance`) with the declared `--until` rules and an `--all` maintenance form that reports one truthful line per live lane, an `owner-hold` park stays parked until the operator explicitly resumes it, a `maintenance` park resumes at its declared end through preservation routing (including daemon-start recovery), every lane park episode appends one `delivery.paused` and one `delivery.resumed` frame under the additive v6 capsule envelope with the `dispatch` writer, and `brief`/`lanes` surfaces show the open pause beside a `parked:maintenance` reason and an additive metrics wait entry.

Rollback: revert this change's code, tests, docs and changeset paths; no ledger, capsule or schema-version rewrite is required.
