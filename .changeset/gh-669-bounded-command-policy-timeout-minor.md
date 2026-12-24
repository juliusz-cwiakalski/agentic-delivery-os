---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Add an optional bounded `timeoutMs` (positive integer 1..600000 ms, absent keeps the 120000 ms default) to contract command specs (`work.commands` definitions and inline phase, step and obligation command specs), validate it in the schema, parser and lint with a typed `change.schema.invalid` refusal naming the exact `.timeoutMs` field and the 1..600000 bound, and carry a cited command's declared bound through the delivered command-policy runner for that citation only in preflight, obligation run and obligation mutation while preserving the 120000 ms default, the allowlist, `cwd`, environment, egress and every refusal rule. Reconcile the command-policy, contract, preflight, config-layer, verify-gates and delivery-lifecycle specs plus the M6 preflight command page, update the GH-595 doc-conformance phrase pins and add the seven-page GH-669 doc pin case.

Release: minor lockstep bump across the five fixed-group packages; no package is added or dropped and no configuration key is introduced. Rollback: revert the change commits normally; no data, state or migration is changed, so restoring the prior schema, parser, runner wiring, tests, documentation and changeset is a normal revert of the source, test, documentation and changeset commits.
