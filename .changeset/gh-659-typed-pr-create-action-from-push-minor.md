---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Typed create-or-link PR outcome from `jaiship push` with one bounded observation and zero push waits, plus recorded-timestamp timing (`publicationToPrCreation`, `ciExecution`, `terminalCiToMerge`) projected additively on push and merge answers.

Rollback boundary: the push `prOutcome`/`timing` and merge `timing` fields are additive optional fields with existing records, exits and wait defaults unchanged; no schema, record-format or stored-data migration and no feature flag is introduced, and reverting the source, test, doc, conformance-pin and changeset commits together restores prior behavior. The irreversible owner gate rollback-plan add-on records this boundary.
