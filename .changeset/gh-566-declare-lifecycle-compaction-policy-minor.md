---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Declare the repository lifecycle compaction policy in `.jaiship/config.yaml` and record it in TDR-0100: enabled true, all three boundaries on, base 200000 tokens, 220000 for coder, contract-author, doc-syncer, acceptance-author, pre-code-reader and reviewer, and explicit parity for pm at 200000, with shipped product defaults unchanged. Add the read-only opencode compaction usage observer wired through the production compaction seam with no compaction port, so above-limit boundary writes return `data.compaction` directives and emit trigger-only host-local telemetry. Add the additive doctor `compaction-policy-absent` provider annotation derived from non-defaults configuration origins with explicit reason precedence and detail clamp order, and append `compaction-telemetry` as the ninth retro evidence source with trigger-only boundary counts and classified absence. The observer, doctor annotation and retro source are additive with no configuration key, schema migration, state record kind or harness operation.

Rollback: normal revert of this change's commits and the declared policy branch in `.jaiship/config.yaml`, observer wiring, doctor annotation, retro source, reconciled docs and pins; no data migration and no recorded-event rewrite.
