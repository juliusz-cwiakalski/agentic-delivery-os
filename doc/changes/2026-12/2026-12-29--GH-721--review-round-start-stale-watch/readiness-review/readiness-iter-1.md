# Readiness Review Iteration 1

Verdict: READY
Work Item: GH-721
Date: 2026-12-29
Pause Required: no

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Inputs and reproduction
- Ticket GH-721 reproduced with `gh issue view 721 --repo juliusz-cwiakalski/agentic-delivery-os --json title,body,labels,milestone,state,comments`: title `review round-start refuses a lane once the admission watch observation is older than maxAge`, state OPEN, labels `change` and `priority:high`, milestone `M4: Jaiship-native delivery` (number 5), zero comments, and four acceptance criteria covering stale-round-start launch without operator intervention, watch-stale age/maxAge distinct from credential-missing, stale plus fresh-path regression test, and literal sourceKey credential resolution via harness pass-through or credential port. All four map to contract AC-01..AC-04; AC-05 (docs reconciliation) and AC-06 (changeset) are additive contract criteria.
- Bundle read with `jaiship context bundle --for pre-code-reader --ref GH-721`: revision 3, bundle sha256 b68a7ee5d295904bc297830190057c0ce54c20bddb5075315b36da263560e1c3, missing none.
- Mechanical reads run: `jaiship plan validate GH-721` -> `verdict=valid artifact=yaml:chg-GH-721-contract.yaml tier=full readyForDevelopment=true`; `jaiship lint change GH-721` -> pass (warnings only: paths not-started, bounded corpus skipped, ci-mirror-missing); `jaiship review rounds allowed GH-721 --reader pre-code-reader --round 1` -> `allowed=yes material_findings=0 large=yes ceiling=3 escalation=no`; `jaiship contract show GH-721 --since-revision 3 --role pre-code-reader` -> `classified: thin-coverage (confirmed thin-coverage; removed none; kind fix; shape 5 phases)`; `jaiship review finding list GH-721` before the round -> findings 0.
- Code and configuration facts verified by reads: `.jaiship/config.yaml` declares literal credential source keys `ZAI_API_KEY` and `DEEPSEEK_API_KEY` and watch targets with `maxAgeSeconds: 900`, and does not override `harness.environment`; `packages/cli/src/production.ts` `resolveReviewerSeat` is synchronous today while `packages/cli/src/commands/review.ts` accepts a Promise resolver and awaits it; `packages/core/src/provider/quota.ts#refreshProviderObservations` reuses fresh observations with zero fetch/write and fetches once for stale/absent observations; `packages/core/src/provider/profile.ts` reviewer-seat refusal branch currently names only parked providers; `packages/cli/src/edge.ts` probe already produces `provider <name>: watch target <name> observed <ageSeconds>s ago (max <maxAgeSeconds>s)` for watch-stale distinct from credential-missing; `packages/core/src/domain/harness-spawn-env.ts` exports only `buildHarnessSpawnEnvironment`, production `harnessEnvironmentEntries` maps only `settings.environment`, and `PRODUCTION_DEFAULTS.harness.environment` is the pinned five-entry list; existing fixtures (`provider-profile-spawn.test.ts`, `provider-profile-selection.test.ts`, `dispatch-production-worktree.test.ts`, `harness-spawn-credential.test.ts`, `doc-conformance.test.ts`, `privacy-release.test.ts`, `changeset-additivity.test.ts`) and the content-inventory/store-test-classification pins exist as declared; `doc/spec/**` pages carry the GH-420/GH-541/GH-599 pinned phrases and the config-layer refresh-seam invocation list.
- Decision routing: the contract captures change-scoped decisions DEC-01..DEC-06 and open questions OQ-01..OQ-03; no new system/precedent-setting decision needs a `doc/decisions/**` record; the `.changeset/**` irreversible owner gate remains pending for the owner at `dod`/`pr` and is not required at `pre_code_read`; no human input is needed to pass this gate.
- Not established by reproduction (gaps, not assumptions): the full `bun test` suites, `pnpm typecheck`, `pnpm check:boundaries`, and live provider quota/credential flows were not executed in this read-only round, and the doc-syncer reconciliation texts and changeset file are not present before delivery; the plan and contract were critiqued against the source and spec reads, not against delivered code.

## Findings
1. [useful|minor] decision_capture — `doc/changes/2026-12/2026-12-29--GH-721--review-round-start-stale-watch/chg-GH-721-pm-notes.yaml` line 22 (RFIND-01, category fact)
   Gap: note#2 claims the PM removed history-only `contract`, `first-of-a-kind` and `environment-bound` flags with `--reason VFACT-04`, but `events.jsonl` sequence 11 `change.classified` carries reason `confirmed thin-coverage; removed none` with no `reference` field and the contract has `flags.removed: []`; `jaiship contract show GH-721 --since-revision 3` confirms only thin-coverage was classified.
   Suggested remediation target: change docs (`chg-GH-721-pm-notes.yaml`)
   Suggested fix: correct the pm-notes prose to record only the confirmed `thin-coverage` flag and that the history-only proposals remain unconfirmed.

2. [useful|minor] plan_doc_update_coverage — `doc/changes/2026-12/2026-12-29--GH-721--review-round-start-stale-watch/chg-GH-721-contract.yaml` line 205 (PH-04-S02; also doc-syncer-release-note line 296) (RFIND-02, category contract)
   Gap: PH-04-S02 and the release note instruct `feature-config-layer.md` reconciliation only for provider credential pass-through, but `doc/spec/features/feature-config-layer.md` line 127 states the shared observation refresh seam "is invoked on demand at dispatch admission and on the resident daemon's heartbeat cadence"; after production review round-start also invokes the seam, that sentence is stale and AC-05 requires config-layer to state the same delivered behavior.
   Suggested remediation target: contract (PH-04-S02 / doc-syncer-release-note)
   Suggested fix: add updating the config-layer refresh-seam invocation list to include review round-start to PH-04-S02 and the release note.

3. [useful|minor] test_traceability — `doc/changes/2026-12/2026-12-29--GH-721--review-round-start-stale-watch/chg-GH-721-contract.yaml` line 97 (PROOF-07, AC-06) (RFIND-03, category coverage)
   Gap: AC-06 requires a non-empty summary and rollback statement, but PROOF-07's predicate and the `privacy-release`/`changeset-additivity` validators check only a non-empty body (the Rollback assertions in `changeset-additivity.test.ts` pin only the named GH-664 and GH-439 changesets); PROOF-07's `establishes` claims a rollback body its predicate does not verify.
   Suggested remediation target: contract (PROOF-07)
   Suggested fix: strengthen PROOF-07's predicate to assert the Rollback text (or state explicitly that prose accuracy is covered by review), keeping PH-05-S02's Rollback requirement.

4. [cosmetic|nit] cross_artifact_consistency — `doc/changes/2026-12/2026-12-29--GH-721--review-round-start-stale-watch/chg-GH-721-contract.yaml` lines 31 and 70 (API-2, DEC-01) (RFIND-04, category contract)
   Gap: API-2 and DEC-01 write the refresh-failure summary template as `provider observation refresh failed (<code>')` (quote misplaced inside the parenthesis), while `goal.scope.in`, OQ-03, PH-02-S01 and the implementation-detail note write the correct `provider observation refresh failed (<code>)`.
   Suggested remediation target: contract (API-2 / DEC-01)
   Suggested fix: correct both occurrences to `provider observation refresh failed (<code>)`.

No facet carries a `material` finding; all four findings are non-material and fail no facet.
