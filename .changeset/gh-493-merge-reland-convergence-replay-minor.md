---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Distinguish a definite provider landing refusal from an indeterminate landing:
the GitHub CLI transport parses the `--include` status block on a non-zero child
exit so a parsed 4xx status and body reach the merge adapter, a definite 4xx
refusal appends no transaction and is classified by the one bounded
post-refusal re-read, and only an indeterminate landing (no status, a timeout, a
5xx, an unparsable body, a 2xx without merged truth, or a failed already-merged
read-back) records `landing-unverified`. `merge <ref> --reland` proceeds past a
recorded `landing-unverified` exactly once through the unchanged freshness
envelope, probe and gate evaluation and refuses `merge.transaction-aborted` with
detail `no-landing-unverified` when no such record exists. The merge transaction
record carries an optional additive `deliveryRequest` provider entity id, and
the convergence replay resolves the request by identity — newest transaction,
then newest verification citation — before falling back to the delivered merged
read at the declared 20-entry page limit. `verify gates` binds the appended
single-target record head to the resolved request's asserted full-hex source
head, and the merge ledger verifies its own landed record by sequence plus
payload identity instead of a global record count.
