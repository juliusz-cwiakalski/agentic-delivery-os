---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Scope workflow review verdicts to the reviewer seat: `latestReviewRound` in
`packages/cli/src/production.ts` now reads only `review.verdict` events keyed
by event identity for the `reviewer` reader and round, so the `review` state's
`noFurtherRound` and `gates` state's `reviewVerdictStands` facts fail closed
when no reviewer-seat verdict exists and a pre-code-reader verdict or a
closeout-ingested legacy-key verdict never completes the review state or masks
a reviewer failure. Update the `reviewVerdict` test seed helper to derive keys
through `buildReviewVerdict(...).request.eventKey`, add GH-704 regression cases
for the pre-code-reader pass and closeout legacy key ignored, the reviewer-seat
pass advancing review to gates, and a later pre-code-reader pass not masking a
reviewer fail, and reconcile
`doc/spec/features/feature-workflow-family.md` section 3.4 with the
review/gates guard facts and reviewer-seat scoping. Capsule payload keys,
schema, finding lifecycle and closeout ingestion stay unchanged.

Rollback: revert the change commits (the `production.ts` guard scoping, the
guard test seed helper and regression cases, the `feature-workflow-family.md`
reconciliation and this changeset) with no state, data or schema migration;
the owner gate sign-off for the irreversible surface remains at PR merge.
