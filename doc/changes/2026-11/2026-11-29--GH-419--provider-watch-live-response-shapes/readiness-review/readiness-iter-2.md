# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-419
Date: 2026-11-29
Pause Required: no

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS (two minor findings recorded, see Findings 1 and 2)
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Verification Evidence (re-read, not assumed)

1. **Artifact set and versions.** Read end to end at the current commit (`fc399d25b`, clean tree): spec v1.3 (28 ACs, DEC-1..DEC-8, DM-1..DM-7, NFR-1..NFR-12, RSK-1..RSK-10, Appendices A..E), test plan v1.2 (45 cases, 45 `Related IDs`, 45 `Target Layer / Location`), plan v1.1, pm-notes. `jaiship plan validate GH-419` returns `verdict=valid`, `tier=full`, `readyForDevelopment=true`; `jaiship lint plan GH-419` returns `valid` with zero errors.
2. **Ticket → spec → test plan → plan.** Ticket GH-419 re-read (`gh issue view 419`: open, milestone "M4: Jaiship-native delivery", 0 comments). Its five required behaviours map to F-1..F-9 and its five acceptance criteria to AC-F1-1/AC-F2-1, AC-F3-1/AC-F3-2, AC-F6-1, AC-F5-1/AC-F5-2, AC-F9-2; behaviour 5 (per-limit percentage and reset) is covered by F-7/AC-F7-1. Spec §17 carries 28 ACs; the test plan's §3.1 carries exactly the same 28 ids (programmatic set comparison: no spec-only, no plan-only AC).
3. **Coverage arithmetic.** 45 cases in the §5.1 index and 45 `####` details (no index-only or detail-only id). Every one of the 45 ids is owned by at least one plan phase; the ten ids appearing in two phases are the declared arm-splits (`TC-WSHAPE-015/016/018`, `TC-WCURR-002/003`, `TC-WSTRUCT-001/003`, `TC-WGATE-001`), each with the arm the second phase adds; three further matches in phase 2 (`TC-WSHAPE-013/014`) are exclusion notes that route them to phase 3. AC-F9-2 is the single manual case; 27 ACs are automated.
4. **Replaced-fixture blast radius re-verified by grep.** Consumers of `deepseek/{above,at,below}`, `coding-plan/{nominal,boundary,malformed}`, `malformed/{malformed-json,wrong-types}` are exactly `provider-watch-mappings` (phases 2, 3), `provider-watch-status` (2, 3, 4), `provider-watch-freshness` (3), `provider-profile-legacy-decision-table` (3), `provider-profile-edge-wiring` (inline body, 2), `provider-quota-evaluation` (3, its own quota fixtures), golden host (4). No consumer is undeclared.
5. **Delivered-code premises re-checked.** `normalizeQuotaEnvelopeResult` (`packages/core/src/provider/quota.ts:70-128`) fails `provider.outage` + `provider.quota.malformed` for malformed bodies and treats a non-finite reset as absent at L120 (the exact line the change moves); `tests/fixtures/provider/quota/reset-malformed.json` (`"later"`) and `mixed-reset.json` (one `"soon"`, one numeric) are the two cells TC-WPARITY-003 re-pins, and `reset-absent.json`/`mixed-past-future-reset.json` keep their verdicts. `announcementCodeForCondition` (`packages/core/src/provider/announcements.ts:25-52`) has no production call site outside its own module (only `src/provider/index.ts` re-export and `tests/behaviour/provider-announcements.test.ts`), so phase 5's recorded non-extension is safe.
6. **Test-placement premise confirmed.** `providerTestFiles()` (`tests/checks/provider-hermetic.test.ts:21-24`) scans every `tests/behaviour/provider-*.test.ts` and the scan at L108-117 forbids `globalThis.fetch` and `/\bfetch\(/`; the checks file is therefore the only legal home for the fetch/timer arms, exactly as test plan v1.2 now states.
7. **Doc-conformance premise confirmed.** `tests/checks/doc-conformance.test.ts:1850-1865` pins the required phrase "additive view fields `observedAt`, `ageSeconds`, and `maxAgeSeconds`" over `feature-provider-profiles.md`; plan phase 6 now declares the file and instructs preserving that phrase verbatim while adding the change's own row.
8. **System-page line references verified.** `feature-provider-profiles.md` L34 (opening summary "coding-plan subscription windows (weekly and rolling) … the DeepSeek balance (compared to a configured floor)") and L46 (watch-target key enumeration without `currency`) are the lines §22 and plan phase 6 now name. `feature-provider-engine.md` L143 ("If at least one exhausted limit has no valid reset … `provider.quota.reset_missing`") and L145 (the malformed list without a mistyped reset) are the lines the phase-7 obligation now targets.
9. **Inventory claims verified.** `tests/structure/inventory.json` holds six package keys, 504 entries, and no fixture path; `tests/structure/port-contract-inventory.test.ts` scans `packages/core/src/contracts` only; `packages/*/dist` is git-ignored and untracked, so regenerated build output is not undeclared drift.
10. **Decision capture / no pause.** No guarded set moves (three mapping kinds, six conditions, no new announcement code, error identity, record kind, transport, timer); no owner decision is required, and the manual credentialed-host constraint is an accepted, honestly-recorded boundary rather than an open question.
11. **Deduplication.** Iteration-1 findings are carried forward by id below; no earlier finding is repeated verbatim. Findings 1-5 below are new observations from this full re-read and none is a repeat of an iteration-1 finding.

## Iteration-1 Finding Closure

| # | Iter-1 severity / facet | Status | Evidence |
|---|---|---|---|
| 1 | major / plan_doc_update_coverage (`feature-provider-engine.md` missing) | **Closed** | Spec §22 L464 now requires the engine page to gain the mistyped reset in its malformed list and to narrow `reset_missing` to an absent or `null` reset; Appendix E bullet 11 (L552) mirrors it; plan phase 6 L504-510 inherits the obligation with the L143/L145 references. |
| 2 | minor / plan_doc_update_coverage (profiles opening summary + key enumeration) | **Closed** | §22 L464 names "its opening summary sentence (the 'coding-plan subscription windows (weekly and rolling)' and 'the DeepSeek balance (compared to a configured floor)' clauses)" and "the Configuration Model watch-target key enumeration (which gains the optional `currency`)"; plan phase 6 L489-499 names both with L34/L46. Both lines verified present in the page. |
| 3 | minor / plan_code_area_coverage (`doc-conformance.test.ts` undeclared) | **Closed** | Plan phase 6 scope `files` now lists `tests/checks/doc-conformance.test.ts`, with the preserve-verbatim instruction for the existing required phrase plus a new row for the change's wording. Required phrase verified at L1864. |
| 4 | minor / ac_quality (AC-F5-1 unqualified) | **Closed** | AC-F5-1 is now "**Given** a JSON **object** response containing none of the documented fields … `observedFields` is the empty bounded list"; test plan §3.1 row and TC-WSHAPE-019 carry the non-object arm under F-5/DM-3 with no AC of its own. |
| 5 | minor / cross_artifact_consistency (test plan §2 stale) | **Closed** | §2 now says "Change specification v1.3", "risks RSK-1..RSK-10", "the five required behaviours", and attributes the four-item list to "the intake scope reading (its four-item scope list)". |
| 6 | minor / test_traceability (TC-WHERM-001 location) | **Closed** | TC-WHERM-001's location states every fetch-spy/static-scan/`process.env` assertion lives in `tests/checks/provider-hermetic.test.ts` and gives the `providerTestFiles()` reason; steps 1-5 and the §7 row repeat the split. |
| 7 | nit / plan_coverage (phase-6 staging rationale) | **Closed** | Phase 6 L480-486 now says the declaration reserves the paths so the phase-7 edits are declared scope, that the phase-7 `system_spec_update` commit carries them, and that phase 6 lands no doc edit. |
| 8 | nit / cross_artifact_consistency (plan header) | **Closed** | Header L5-8 points to "change spec v1.3 … Appendices A..E" and "test plan v1.2 (45 cases …)". |
| 9 | nit / ac_quality (AC-F9-2 two Givens) | **Closed** | AC-F9-2 is now one predicate: one Given, one When, and a Then that admits either (a) the executed record or (b) the non-execution with its reason. AC-F8-2 was recast to a single Given/When/Then in the same pass. |
| 10 | nit / decision_capture (`announcementCodeForCondition`) | **Closed** | Plan phase 5 L445-455 records that the failure classes stay free text, that the map is deliberately not extended because no seam consumes a watch failure, and that a future park-derived consumer must register the malformed classes first; `announcements.ts` is in no phase scope. Verified no production call site. |

## Findings

1. [minor] plan_doc_update_coverage — spec §22 (L464) and Appendix E bullet 11 (L552); plan phase 6 note L504-511; against `doc/guides/provider-conditions-and-parks.md` L180-182
   Gap: The redistributable operator guide's fail-loud rule says "An exhausted quota entry with no honest reset is skipped as `quota-exhausted` and keeps its `provider.quota.reset_missing` announcement". This change reclassifies exactly one such input — a present non-null non-numeric `nextResetTime` (DEC-4, §8.5, AC-F8-3, RSK-10) — to `provider.quota.malformed`, so after delivery the guide predicts the wrong announcement for that input class. The guide is a distributable doc (`ados_distribution: redistributable`) whose phrases are partly contract-pinned by `tests/checks/provider-hermetic.test.ts:141-160`, and no artifact in the set names it: Appendix D's documents-read list covers only the three feature pages, plan phase 6 states "No other document is edited", and spec §22's closing line addresses runbooks only. This is the same defect class as iteration-1 finding 1, one page further out; it is **non-blocking** here, unlike finding 1 last iteration, because the owning current-truth page (`feature-provider-engine.md`) is now in the set, the guide's preceding sentence already classifies envelope/parse failures as announcements plus a classified error, and its `status` is `Draft`.
   Suggested remediation target phase: specification
   Suggested fix: Add the guide's fail-loud sentence to §22 and Appendix E bullet 11 as a fourth named reconciliation target ("`doc/guides/provider-conditions-and-parks.md`: `reset_missing` applies to an absent or `null` reset; a present non-numeric reset is `provider.quota.malformed`"), and have plan phase 6 declare the path. One sentence, folded into the existing phase-7 pass.

2. [minor] cross_artifact_consistency — chg-GH-419-spec.md §7.1 (L204) against §16 (L373), §22 (L464), Appendix E bullet 11 (L552) and plan phase 6 (L488-511)
   Gap: §7.1's in-scope bullet still reads "Phase-7 documentation reconciliation on the provider-profiles page and, because a currency key is added, the configuration-layer page" — the engine page that the v1.3 remediation added to §22, Appendix E and the plan is absent from the spec's own scope statement. The operative obligations are correct, so nothing is missing from the delivery; but the spec now describes its own scope two ways, which is the drift pattern that produced both prior reopens.
   Suggested remediation target phase: specification
   Suggested fix: Extend the §7.1 bullet to "on the provider-profiles page (opening summary, key enumeration, Watching table, source summaries, view members), the configuration-layer page (the `currency` key) and the provider-engine page (the mistyped-reset malformed class and the narrowed `reset_missing` rule)".

3. [nit] cross_artifact_consistency — chg-GH-419-plan.yaml tier `escalationTriggers` (L62) against phases 4 and 5 scope (L399-409, L461-465)
   Gap: The trigger "a delivered assertion outside the four named re-pin files changes (RSK-1, RSK-10, TC-WVIEW-004, TC-WSTRUCT-003): stop" is read against the four re-pin files named in test plan §7 (`provider-watch-mappings`, `provider-watch-status`, `provider-profile-edge-wiring`, `provider-quota-evaluation`). Phases 4 and 5 deliberately change delivered suites outside that set — `tests/golden/provider-watch-status.test.ts`, `tests/checks/provider-hermetic.test.ts` (the `toContain` join the GH-350 precedent uses) and `tests/structure/provider-watch-contract.test.ts` (extending `forbiddenWatchTokens` to the mapping modules including the new `evidence.ts`). A coder following the trigger literally stops at phase 5 for work the plan itself instructs; the fail-safe reads "stop and report", so this costs a round trip rather than a wrong delivery.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Scope the trigger to *fixture-derived behaviour assertions* ("a delivered suite's fixture-derived expectation outside the four re-pin files"), and name the additional declared structural edits (golden host, hermetic-join, contract-scan extension) as in-bounds.

4. [nit] plan_doc_update_coverage — spec §22 (L464) and plan phase 6 (L496-499) against `doc/spec/features/feature-provider-profiles.md` L86 and L110
   Gap: The profiles page enumerates the `provider watch status` members twice — L86 in prose ("reports `name`, `condition`, `source` (mapping summary), and `checkedAt` … plus the three additive view fields …") and L110 in the envelope listing ("(`watch status`) `providers[]` (name, condition, source, checkedAt, plus the additive observedAt, ageSeconds, and maxAgeSeconds)"). §22 and phase 6 say "the view member list" in the singular, and only the L86 sentence is phrase-pinned by `doc-conformance` (L1854). A phase-7 edit that touches L86 only would leave L110 contradicting the page with no gate catching it; the same singular-enumeration wording applies to the config-layer prose at L102 beside its key table.
   Suggested remediation target phase: specification
   Suggested fix: Say "the view member list in both places it is enumerated (the reporting sentence and the `providers[]` envelope listing)" in §22 and phase 6, and pin the added wording in the phase-6 doc-conformance row.

5. [nit] test_traceability — chg-GH-419-test-plan.md §3.1 AC-F8-2 row (L106) and TC-WPARITY-003 `Related IDs` (L1116)
   Gap: AC-F8-2's predicate is "both return `clear` for the all-past fixture and both return `reset_missing` for the mixed fixture". TC-WPARITY-002 asserts exactly that, but TC-WPARITY-003 also lists AC-F8-2, and the AC-F8-2 row lists both; TC-WPARITY-003 runs a non-numeric-reset body, which by AC-F8-3 must be `provider.quota.malformed`, not `reset_missing`. Coverage is unaffected (AC-F8-2 has a real case), but the cell over-attributes and could read as double coverage.
   Suggested remediation target phase: test_planning
   Suggested fix: Drop AC-F8-2 from TC-WPARITY-003's `Related IDs` and from the AC-F8-2 coverage cell (keeping AC-F8-1/AC-F8-3 there), or note that TC-WPARITY-003 covers the mixed *fixture family* only through the malformed-reset arm.

## Gate Result

READY — all ten facets pass. Every one of the ten iteration-1 findings is closed at its owning phase, and the one blocking defect from iteration 1 (the delivered `provider quota` reclassification absent from the phase-7 set) is now stated in spec §22, Appendix E bullet 11 and plan phase 6 with the exact page statements to correct.

Findings 1-5 above are non-blocking: the change's own behaviour, contracts, acceptance criteria, cases and phase scopes are complete and mutually consistent; each finding is a documentation-scope refinement (1-2, 4) or a wording refinement (3, 5) that can be folded into an existing phase without reopening a facet. Findings 1, 2 and 4 belong to `specification` with a one-line plan inheritance; finding 3 to `delivery_planning`; finding 5 to `test_planning`. None requires a `delivery` change, and none is a pause flag: no owner decision is open, and the manual credentialed-host constraint on AC-F9-2 remains a declared, honestly-recorded boundary rather than a gap.
