---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Scope workflow review verdicts and earned-round findings to the reviewer seat:
`latestReviewRound` and `noFurtherRound` in `packages/cli/src/production.ts`
now read only `review.verdict` events keyed by event identity for the
`reviewer` reader and round and count only findings raised by the reviewer
(`raisedBy === "reviewer"`) when deciding whether a further round is earned,
so the `review` state's `noFurtherRound` and `gates` state's
`reviewVerdictStands` facts fail closed when no reviewer-seat verdict exists,
a pre-code-reader verdict or closeout-ingested legacy-key verdict never
completes the review state or masks a reviewer failure, and a closed
pre-code-reader material finding never earns the reviewer's next round on a
large change. In `packages/cli/src/commands/review.ts`
`reviewRoundsAnswerOf` filters folded findings to `raisedBy === "reviewer"`
when the reader is `reviewer`, so `review rounds allowed --reader reviewer`
and `review verdict --reader reviewer` agree with the guard while
`pre-code-reader` queries, the `review-rounds` domain rule, `review.verdict`
payload keys, capsule schema, finding lifecycle and closeout ingestion stay
unchanged. Extend `tests/behaviour/workflow-guard-completion.test.ts` to
derive keys through `buildReviewVerdict(...).request.eventKey`, add GH-704
regression cases for the pre-code-reader pass and closeout legacy key
ignored, the reviewer-seat pass advancing review to gates on the clean and
large-change seeds carrying a closed pre-code-reader round-1 material
finding, reviewer-raised material refusal, a later pre-code-reader pass not
masking a reviewer fail, and a review-program command case for
`review rounds allowed --reader reviewer --round 2`; reconcile
`doc/spec/features/feature-workflow-family.md` section 3.4 with the
review/gates guard facts and reviewer-seat verdict and earned-round findings
scoping.

Rollback: revert the change commits (the `packages/cli/src/production.ts`
guard and earned-round scoping, the `packages/cli/src/commands/review.ts`
reviewer-seat earned-round filter, the
`tests/behaviour/workflow-guard-completion.test.ts` seed helper and
regression cases, the `doc/spec/features/feature-workflow-family.md`
reconciliation and this changeset) with no state, data or schema migration;
the owner gate sign-off for the irreversible surface remains at PR merge.
