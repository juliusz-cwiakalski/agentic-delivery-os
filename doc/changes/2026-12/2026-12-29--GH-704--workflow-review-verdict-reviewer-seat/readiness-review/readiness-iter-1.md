# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-704
Date: 2026-12-29
Pause Required: no

Reader: pre-code-reader (readiness-reviewer, pre_code_read, round 1)
Contract: revision 2, bundle sha256:ff9559e38d19e67880b0fc00609e1133712f3ce193914c64346460915d2b0cdf
Shape: phased (3 phases PH-01..PH-03); flags thin-coverage, irreversible confirmed per the change's `events.jsonl` classification records; no owner pause is required (`jaiship blockers list GH-704` revision 0, irreversible sign-off materialized at the PR gate).
Ticket: GH-704 read via `gh issue view 704 --json title,body,labels,milestone,comments`; the bundle's `ticket` section was missing (`ticket — the tracker read was not supplied`) and `context get --section ticket` refused `change.schema.invalid`.

## Reproduction

- Reproduced in base code: `latestReviewRound` in `packages/cli/src/production.ts:18307-18322` folds every `review.verdict` event by payload `iteration` and `verdict` only, ignoring `eventKey` and reader, so a pre-code-reader pass can satisfy `noFurtherRound` and `reviewVerdictStands`. The real producers derive seat-scoped keys: `buildReviewVerdict` at `packages/core/src/domain/finding-lifecycle.ts:815-849` and `nextReviewerRound` at `packages/cli/src/commands/review.ts:752-780` use `[changeRef, "review.verdict", reader, "round", String(round), verdict]`.
- Existing capsule event-key scan: 506 `review.verdict` events across `doc/changes/*/*/events.jsonl` match exactly 229 reviewer 6-part keys, 255 pre-code-reader 6-part keys and 22 legacy 4-part keys; zero other derivations. This confirms the literal `"round"` segment and the reviewer-seat derivation used by real events.
- Base commands on `41961f18e8b87a73e6104ff5dd942f97258e17be` / current branch tree: `bun test tests/behaviour/workflow-guard-completion.test.ts tests/behaviour/review-finding-lifecycle.test.ts` 47 pass, 0 fail, 494 expects, 5.60s exit 0; `bun test tests/checks/doc-conformance.test.ts tests/checks/t5-current-truth.test.ts` 347 pass, 0 fail, 1687 expects, 32.16s exit 0; `bun test tests/checks/privacy-release.test.ts` 7 pass, 0 fail, 12 expects, 9.68s exit 0; `pnpm typecheck` exit 0; `jaiship plan validate GH-704` verdict valid, artifact yaml:chg-GH-704-contract.yaml, tier=full, readyForDevelopment=true; `jaiship lint change GH-704` pass (warnings only: paths not-started, impact bounded, ci-mirror-missing); `jaiship contract classify GH-704 --paths ... --role pm --json` proposed thin-coverage and irreversible matches plus history-only proposals, matching VFACT-06.
- Could not directly reproduce the ticket's cited GH-420 events sequences 153-154: the change folder `doc/changes/2026-12/2026-12-29--GH-420--provider-choice-follows-quota` is absent from this worktree and base, so that historical capsule was not read; the ticket's behavior was established from the base source and the real capsule event-key scan above. Recorded as a reproduction gap, not an assumption.
- `git rev-parse HEAD main-tools origin/main-tools` read `fe32cc37134a9d9aaf51b225ef7a01a033c1565c` for HEAD and `41961f18e8b87a73e6104ff5dd942f97258e17be` for both main-tools and origin/main-tools after the contract commits `fc7cb7b0f..fe32cc371`.
- Findings recorded on round 1 as RFIND-01..RFIND-05 (`jaiship review finding list GH-704`).

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS (RFIND-04 is useful only)
- plan_coverage: FAIL (RFIND-02)
- test_traceability: FAIL (RFIND-01)
- cross_artifact_consistency: FAIL (RFIND-01, RFIND-02, RFIND-03)
- decision_capture: PASS
- system_spec_consistency: FAIL (RFIND-03)
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [material|major] test_traceability / cross_artifact_consistency — tests/behaviour/workflow-guard-completion.test.ts:303 (RFIND-01, `coverage`)
   Gap: the new regression proofs hand-seed `review.verdict` events with a test-computed eventKey and no proof ties that key to the real producers `buildReviewVerdict` (`packages/core/src/domain/finding-lifecycle.ts:815-849`) or `nextReviewerRound` (`packages/cli/src/commands/review.ts:752-780`). PROOF-02/TC-02 and PROOF-03/TC-03 seed keys through the updated `reviewVerdict` helper (`tests/behaviour/workflow-guard-completion.test.ts:200-211,303-304`), while `review-finding-lifecycle.test.ts:744-762` asserts only payload keys and replay equality, not the exact key. A wrong guard key formula duplicated in the helper passes every test while a real `jaiship review verdict --reader reviewer` event never satisfies `noFurtherRound` or `reviewVerdictStands`, leaving the ticket's reviewer-seat completion requirement unproven. The contract also does not name the other `review.verdict` producer at `packages/core/src/domain/closeout.ts:2531-2536`, which appends key `${workItemRef}:review:${verdict.iteration}`; under the new filter those ingested reviewer verdicts are ignored, while RSK-01 mentions only generic legacy/unmatched keys.
   Suggested remediation target: contract (AC-02/AC-04, PROOF-02/PROOF-03, PH-01-S03)
   Suggested fix: require the guard test helper or cases to derive TC-02/TC-03 keys through `buildReviewVerdict` or assert exact equality with `buildReviewVerdict(...).request.eventKey` and `nextReviewerRound` behavior; explicitly record closeout-ingested keys as intentionally ignored or align them.

2. [material|major] plan_coverage / cross_artifact_consistency — chg-GH-704-contract.yaml:103 PH-01-S02 (RFIND-02, `contract`)
   Gap: PH-01-S02 verifies `cmd-guard-suite` before PH-01-S03 updates the `reviewVerdict` seed helper. Changing `latestReviewRound` in S02 to require derived reviewer-seat keys makes existing seeded tests fail: `tests/behaviour/workflow-guard-completion.test.ts:200-211` sets eventKey `seed-${sequence}`, `:303-304` `reviewVerdict` uses it, and `passingEvents` (`:323`), `gatesReadyEvents` (`:364`) and `e2eFacts` (`:1050`) rely on those verdicts for gates/dod completion. `.opencode/agents/coder.md` turn discipline requires every declared step verify to pass before `jaiship step done`, so PH-01-S02 cannot land as ordered without editing the test helper outside its action or failing verify.
   Suggested remediation target: contract (PH-01-S02/PH-01-S03)
   Suggested fix: move the `reviewVerdict` helper update into PH-01-S02 (or merge S02/S03), or drop `cmd-guard-suite` from S02 verify (keep `cmd-typecheck`) and run the guard suite at S03.

3. [material|major] system_spec_consistency / fact — chg-GH-704-contract.yaml:50 VFACT-05 (RFIND-03, `fact`)
   Gap: VFACT-05 asserts that `doc/spec/features/feature-workflow-family.md` section 3.4 declares `review` requires `diffComplete` and `noFurtherRound` and `gates` requires `reviewVerdictStands` and `gatesGreen`. The page contains no such statements: grep for `noFurtherRound`, `reviewVerdictStands` or `diffComplete` in that page returns no matches; section 3.4 (lines 101-113) names only `preflight`, `dod` and `pr` facts plus `gatesGreen`, and the guard table exists only in `packages/core/src/domain/workflow-state.ts:489-490`. AC-06, PROOF-07 and PH-02-S01 therefore direct doc-syncer to preserve existing review/gates guard statements and pinned phrases that do not exist; the change must add the review and gates guard facts while scoping them to reviewer-seat events.
   Suggested remediation target: contract (VFACT-05, AC-06, PROOF-07, PH-02-S01)
   Suggested fix: correct VFACT-05's statement/observed read to say the page does not enumerate review/gates guard facts, and reword AC-06/PROOF-07/PH-02-S01 to add those facts with reviewer-seat scoping while preserving the page's existing pins.

4. [useful|minor] ac_quality — chg-GH-704-contract.yaml:38 AC-05 (RFIND-04, `contract`)
   Gap: AC-05 states "the new regression cases fail against base source and pass with the fix", but TC-02 reviewer-seat pass is green on base source because base `latestReviewRound` (`packages/cli/src/production.ts:18307-18322`) ignores `eventKey` and accepts a reviewer pass at iteration 1. Only TC-01 and TC-03 fail individually on base; PROOF-02/PROOF-03 rely on the copied whole-file base leg going red because of sibling cases.
   Suggested remediation target: contract (AC-05)
   Suggested fix: reword AC-05 to say the new test file's base leg is red while the reviewer-pass case is green on base by itself.

5. [useful|minor] cross_artifact_consistency / fact — chg-GH-704-contract.yaml:58 VFACT-09 (RFIND-05, `fact`)
   Gap: VFACT-09 says the change branch HEAD, `main-tools` and `origin/main-tools` all point at `41961f18e8b87a73e6104ff5dd942f97258e17be`. `git rev-parse HEAD main-tools origin/main-tools` now reads `fe32cc37134a9d9aaf51b225ef7a01a033c1565c` for HEAD and `41961f18e8b87a73e6104ff5dd942f97258e17be` for both main-tools and origin/main-tools after contract commits `fc7cb7b0f..fe32cc371`.
   Suggested remediation target: contract (VFACT-09)
   Suggested fix: state the base anchor rather than claiming HEAD equals it.
