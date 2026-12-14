---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Create state store files atomically at POSIX mode 0600 so concurrent writers never observe a
transient wide-mode file and refuse `state.permission.denied`: the runtime edge passes mode
0600 when creating header, ledger, artifact and derived files and precreates the SQLite index
temporary and absent index at 0600 before SQLite opens them, while keeping post-create mode
healing and exact open-time permission verification. A non-port creation-observation hook and
regression pin the creation window, and the state-layer and TDR-0004 permission wording is
reconciled to atomic creation.
