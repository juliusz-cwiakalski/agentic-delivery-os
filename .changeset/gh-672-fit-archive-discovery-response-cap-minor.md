---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Fit archive retry/backfill landed-request discovery within the unchanged GitHub CLI transport response cap (`GITHUB_CLI_MAX_OUTPUT_BYTES` = 1,048,576, 1 MiB): bound discovery to 25 requests per page over at most 40 pages (1000 items) with a truncation flag and the existing since-window and page/nextPage semantics, classify over-cap or malformed archive discovery/archive-tag payloads as `provider.payload.invalid` rather than generic `provider.outage` while keeping auth and credential refusal reasons unchanged, reconcile the archive, adapter-ports and provider-client-seeds specs plus the M6 archive command reference, and add doc-conformance pins and tests.

Rollback: revert the change commits normally; no schema, data, migration or transport-cap change is introduced, and the previous discovery constants can be restored by reverting the constants and client commit.
