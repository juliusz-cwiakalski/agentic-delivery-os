# Readiness Review Iteration 1

Verdict: NOT_READY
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
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Verification Evidence (what was checked, not assumed)

1. **Ticket → spec traceability.** Ticket GH-419 read with `gh issue view 419` (open, milestone 5 "M4: Jaiship-native delivery", zero comments). Its five required behaviours map to F-1..F-9 and its five acceptance criteria to AC-F1-1/AC-F2-1, AC-F3-1/AC-F3-2, AC-F6-1, AC-F5-1/AC-F5-2, AC-F9-2 (spec §17 ticket trace). Ticket behaviour 5 ("prints, per limit, the percentage and the reset") is covered by F-7/AC-F7-1, which is a superset (type + percentage + reset). No ticket requirement is dropped: the delivered-code claims in §2.1 (DeepSeek reads a numeric top-level `balance`; coding plan reads `weekly`/`rolling`; `packages/core/src/provider/quota.ts` already reads `data.limits[]`) were re-read in source and hold.
2. **Code-area claims verified against the tree.** Every path the plan declares exists: the three adapter `provider-quota` modules, `packages/core/src/provider/quota.ts` (both the core quota normalizer/evaluator and the watch reader), `packages/core/src/config/catalog.ts` (`PROVIDER_WATCH_TARGET`), `packages/core/src/provider/validate.ts` (`parseWatchTarget` exact-key allowlist at L1003), `packages/cli/src/commands/provider.ts` (`isWatchStatusData` / `humanText` at L344-387), `packages/core/src/provider/parks.ts` (`formatUtcIso`), all eight delivered test files the plan re-pins, `tests/structure/inventory.json` (504 entries, six packages, no fixture entry — spec §8.5's corrected claim is accurate), `EXECUTABLE_ALLOWANCES`, and `tests/fixtures/provider/profile/golden/{data.ts,watch-status.json,watch-status.txt}` with its hand-authored `watchProviders` (L125).
3. **Replaced-fixture blast radius is complete.** Every consumer of `deepseek/{above,at,below}.json`, `coding-plan/{nominal,boundary,malformed}.json`, and `malformed/{wrong-types,malformed-json}` was located by grep and each sits in a phase: `provider-watch-mappings` (2, 3), `provider-watch-status` (2, 3, 4), `provider-watch-freshness` (3), `provider-profile-legacy-decision-table` (3), `provider-profile-edge-wiring` (2, inline body), `provider-quota-evaluation` (3), golden host (4). No consumer is left declared by no phase. No OpenAI file, state, transport, or policy module is touched, matching NG-1/NG-4/DEC-8.
4. **Shared-endpoint feasibility.** `normalizeQuotaEnvelopeResult`/`evaluateQuotaSnapshot` (core) and the adapter mappings both sit in the files the plan declares; `QuotaLimit.type` is a plain `string` (`packages/core/src/contracts/provider.ts:420`), so DM-7's "shapes unchanged" while carrying `TIME_LIMIT`/`TOKENS_LIMIT` is accurate. The core path's current reset line (`typeof reset === "number" && Number.isFinite(reset) ? reset : undefined`) is exactly the behavior AC-F8-3/RSK-10 change, and `reset: null` can stay "no reset" without contradiction.
5. **Coverage arithmetic.** 28 ACs / 45 test cases / six plan phases: every AC has at least one named case (27 automated, AC-F9-2 manual), and every case is owned by exactly one phase (3 in phase 1, 19 in phase 2 incl. the split TC-WCURR-002/003, 10 in phase 3, 5 in phase 4, 7 in phase 5, 1 in phase 6). Cross-checks: `tests/structure/port-contract-inventory.test.ts`, `tests/fixtures/ports/v1-contract-inventory.json`, `tests/checks/error-table*.test.ts`, and `tests/types/` (reached by `pnpm typecheck`) all exist as the test plan states; `pnpm pretest`/`pretypecheck` run `pnpm build`, so the regenerated dist config artifacts (`defaults-positions.json`, `config.schema.json`) need no plan declaration.
6. **Gate mechanics.** `jaiship plan validate GH-419` returns `verdict=valid`, `tier=full`, `readyForDevelopment=true`. `.changeset` front matter demands exactly the five fixed-group packages at `minor` (`.changeset/config.json`, `tests/structure/changeset-additivity.test.ts`), matching plan phase 1 and TC-WGATE-001; the added changeset is derived from the diff, never pinned by name.
7. **Closed-set posture confirmed in source.** `conditionForFailure` maps `provider.quota.exceeded` → `quota-exhausted` and `provider.outage` → `provider-outage`, so DEC-2/DEC-3 are reachable without widening the six-value set; `tests/checks/provider-profile-evidence-bounds.test.ts:240` does assert the exact seven stale keys, which the plan's "stale branch keeps seven keys" instruction preserves.
8. **Deduplication.** No prior readiness records exist under this change folder (iteration 1); no finding below repeats an earlier record. The two specification reopens (spec v1.1, v1.2) and two retro notes are recorded in `chg-GH-419-pm-notes.yaml` and were honoured, not re-litigated.
9. **Observation, not a finding.** `git log main-tools..HEAD` shows six commits, while the hand-off described twelve. No artifact depends on the count and every artifact phase is present and coherent; flagged only so the PM can reconcile the count before the DoD narrative is written.

## Findings

1. [major] plan_doc_update_coverage — chg-GH-419-spec.md#22, #24 Appendix E bullet 11, chg-GH-419-plan.yaml#phase-6 (`feature-provider-engine.md`)
   Gap: This change deliberately reclassifies a present non-null non-numeric `nextResetTime` on the **delivered** `provider quota` path from an absent reset (`provider.quota.exceeded` + `provider.quota.reset_missing`, or a park at another limit's reset) to `provider.quota.malformed` (DEC-4, §8.5 "Behavior (core `provider quota` path)", AC-F8-3, RSK-10). The system-spec page that owns that path is `feature-provider-engine.md`: its "Malformed JSON, an invalid envelope …, a non-object limit, a non-string limit type, and a non-numeric percentage are malformed-response failures" list (L145) omits the mistyped reset, and its evaluation rule (L143) tells the reader that "if at least one exhausted limit has no valid reset … failed with `provider.quota.exceeded` and a `provider.quota.reset_missing` announcement". After delivery that page is silent-to-wrong for an input class the change classifies on purpose. Neither §22 nor Appendix E bullet 11 nor plan phase 6 puts this statement in the reconciliation set; the plan explicitly narrows the engine page to "the cross-reference must name the watch as a second reader". This is the same defect class the test plan raised as C-1 and that reopened the specification once already: a declared behaviour change with no documentation row.
   Suggested remediation target phase: specification
   Suggested fix: Add one line to §22 (and mirror it in Appendix E bullet 11): phase 7 must also state in `feature-provider-engine.md` that a present non-null non-numeric `nextResetTime` is a malformed-response failure (added to the L145 list) and that the "no valid reset → `reset_missing`" rule of L143 applies to an absent or `null` reset only. Plan phase 6 then inherits the obligation.

2. [minor] plan_doc_update_coverage — chg-GH-419-spec.md#22 (against doc/spec/features/feature-provider-profiles.md L34, L46)
   Gap: The page phase 7 reconciles carries two further statements the change falsifies or leaves incomplete, and §22's specific edit list names neither: (a) L34, "coding-plan subscription windows (weekly and rolling)" — the mapping now reads `data.limits[]` with token and count limits; (b) L46, "each target declares a mapping kind, an HTTPS endpoint, a credential reference, an optional `maxAgeSeconds` … and optional floor and threshold" — the key list is extended by `currency` (DM-1/DM-6), and §22 assigns the key-list update to `feature-config-layer.md` only.
   Suggested remediation target phase: specification
   Suggested fix: Extend §22's provider-profiles bullet to name the page's opening summary sentence and its watch-target key enumeration alongside the Watching table, the source summaries, and the view member list; Appendix E bullet 11 follows.

3. [minor] plan_code_area_coverage — chg-GH-419-plan.yaml#phase-6 (missing `tests/checks/doc-conformance.test.ts`)
   Gap: The phase table in `tests/checks/doc-conformance.test.ts` (GH-350 phase 6/7 rows) holds a **required** phrase over `feature-provider-profiles.md` — "additive view fields `observedAt`, `ageSeconds`, and `maxAgeSeconds`" — and a stale-phrase arm on the same sentence. Phase 6 instructs the editor to rewrite exactly that member-list sentence to add `limits` and `observedFields`. Whether the gate fails (dropped required phrase) or the rows must move to pin the new truth, the edit lands in a file no phase declares; repo precedent (GH-350 phase 7 rows, GH-416 plan L144/L1280/L1868 which declares `tests/checks/doc-conformance.test.ts` in phase scope) is to declare it. The plan's own declaration discipline ("a file this change edits is declared by no phase … stop") makes this a self-declared stop condition.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Declare `tests/checks/doc-conformance.test.ts` in phase 6 with the arm it adds (preserve the existing required phrase, add the change's own stale/required row for the profiles and config-layer edits), or state explicitly that the existing required phrase must be preserved verbatim and no row moves.

4. [minor] ac_quality — chg-GH-419-spec.md#17 AC-F5-1 (against §5.1 F-5 and §8.3 DM-3)
   Gap: AC-F5-1 says "**Given** a response containing none of the documented fields … `observedFields` is the empty bounded list". F-5 and DM-3 say `observedFields` is present only when the body parses to an object and is **absent** for a non-JSON or non-object body. A response that contains none of the documented fields may be a non-object body, where the AC's predicate is unsatisfiable. Execution is safe today only because TC-WSHAPE-015 binds the AC to the `{}` fixture and TC-WSHAPE-019 carries the non-object arm; the AC text itself is not conditional on the body being a parsed object.
   Suggested remediation target phase: specification
   Suggested fix: Qualify AC-F5-1 with "a JSON **object** response containing none of the documented fields", leaving the non-object case to F-5/DM-3 and TC-WSHAPE-019.

5. [minor] cross_artifact_consistency — chg-GH-419-test-plan.md#2 (References)
   Gap: The test plan's ticket and spec reference lines are stale relative to the artifacts they describe: "the four required behaviours" (the ticket states five, and spec §17/AUTHORS' guideline and pm-notes all count five) and "§11 risks RSK-1..RSK-9" (spec §11 carries RSK-1..RSK-10 after v1.1). The §2 PM-notes line repeats "the intake scope reading (four required behaviours)", which is the intake's four-item scope list, not the ticket's five required behaviours — the two counts are being conflated in prose.
   Suggested remediation target phase: test_planning
   Suggested fix: Correct §2 to "the five required behaviours" (and attribute the four-item list to the intake scope reading), and widen the risk reference to RSK-1..RSK-10.

6. [minor] test_traceability — chg-GH-419-test-plan.md#5.2 TC-WHERM-001 and #7 automation mapping
   Gap: TC-WHERM-001's location names `tests/checks/provider-hermetic.test.ts` **and** `tests/behaviour/provider-watch-deepseek-shape.test.ts`, while §7 maps the case to the checks file "plus assertions inside the shape suites". The delivered `providerTestFiles()` scan in `tests/checks/provider-hermetic.test.ts:110-116` asserts that every `tests/behaviour/provider-*.test.ts` contains none of `globalThis.fetch`, `/\bfetch\(/`, `child_process`. Steps 1 and 3 of the case involve a fetch spy and a literal `no fetch(` assertion; written textually inside a `tests/behaviour/provider-*` file they trip that scan and fail the very invariant the case is proving. The delivered rule makes the checks file the only legal home for those assertions.
   Suggested remediation target phase: test_planning
   Suggested fix: State in TC-WHERM-001 that every fetch/timer/`process.env` assertion lives in `tests/checks/provider-hermetic.test.ts`, and that the behaviour suites carry only fixture-driven arms, because `providerTestFiles()` forbids the literal `fetch(` in `tests/behaviour/provider-*.test.ts`.

7. [nit] plan_coverage — chg-GH-419-plan.yaml#phase-6 ownership note
   Gap: Phase 6 declares the three doc pages and states both that "the coder edits none of the three pages" and that "this phase declares them so the phase commit stages them". Those cannot both hold: the edits happen at lifecycle phase 7, after phase 6's `phase complete` and its commit, so the phase-6 commit stages nothing of them.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Replace the staging rationale with the actual mechanism (the declaration reserves the paths so phase 7's edits are not undeclared drift; the phase-7 commit carries them), so a coder is not invited to commit doc changes at phase 6.

8. [nit] cross_artifact_consistency — chg-GH-419-plan.yaml header (L5-7)
   Gap: The header says the plan derives from "change spec v1.1 (… Appendices A..D)"; the spec is now v1.2 and carries Appendix E (the Definition of Done) that the header does not name.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Re-point the header to spec v1.2 and Appendices A..E.

9. [nit] ac_quality — chg-GH-419-spec.md#17 AC-F9-2
   Gap: The manual criterion carries two `Given` clauses in one AC (the credentialed-clear arm and the absent-credential arm), which is not a single Given/When/Then. It stays testable because TC-WLIVE-001 defines both procedures with non-execution steps, but the criterion's shape is the one AC that cannot be read as a conditional predicate.
   Suggested remediation target phase: specification
   Suggested fix: Split AC-F9-2 into the conditional criterion and its honest non-execution record, or recast it as one predicate over "either both credentials resolve and both targets read `clear`, or the record states the non-execution and its reason".

10. [nit] decision_capture — chg-GH-419-plan.yaml#phase-3/4 (against packages/core/src/provider/announcements.ts:36-47)
    Gap: The new stable failure-class tokens (`unknown_shape`, `currency-absent`, `duplicate-currency`, `account-unavailable:top-up`) are not in the malformed-class list of `announcementCodeForCondition`, which returns `provider.quota.unreachable` for an unrecognised `provider-outage` class. No delivered seam consults it for a watch failure today (it is reached only through park evidence, and the watch path persists nothing — NG-6), so there is no behaviour gap; the omission is simply unstated, and a later park-deriving consumer would silently announce `unreachable` for a malformed read.
    Suggested remediation target phase: delivery_planning
    Suggested fix: Add one plan note (phase 3 or 5) recording that the failure classes stay free-text, that `announcementCodeForCondition` is deliberately not extended, and that a future park-derived consumer must register the malformed classes before it announces from a watch failure.

## Gate Result

NOT_READY — one blocking finding (1, `plan_doc_update_coverage`, major): the change's own deliberate reclassification of a mistyped `nextResetTime` on the delivered `provider quota` path is missing from the phase-7 documentation reconciliation set, so `feature-provider-engine.md` would ship contradicting the behaviour this change lands. Remediation belongs to `specification` (§22 + Appendix E bullet 11), after which `delivery_planning` inherits the obligation in plan phase 6; `delivery` is never the remediation target. Findings 2-10 are non-blocking and can be folded in during the same reopen; findings 3 and 7 should travel with the plan edit. No pause flag: no owner decision is required, and the manual credentialed-host constraint on AC-F9-2 is accepted as a declared, honestly-recorded boundary, not a gap.
