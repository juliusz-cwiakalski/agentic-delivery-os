# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-445
Date: 2026-11-29
Pause Required: no

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Verified (strengths)

- The exact `2e00eb268` subject is 121 UTF-16 code units and the installed engine rejects it with exactly `header-max-length` and `subject-case`; the declared normalized value is 97 code units and the installed engine accepts it (re-run in-process against `@commitlint/config-conventional@21.2.4`). The 100/101 boundary pair and the leading-space/trailing-full-stop/uppercase-type engine verdicts also reproduce.
- Error-register counts are real: `ERROR_TABLE` is 176 rows, `merge` 12, non-spend 175; both `RESERVED_TWO_SEGMENT_CODES` copies are 75 with `merge` 12; `BASELINE_ROWS.length + 142` resolves to 176 (array length 34). 75→76 / 12→13 / 176→177 / 175→176 / +142→+143 is the correct arithmetic.
- `MERGE_REFUSAL_OPERATIONS` already contains `github-merge-delivery-request`; `MergeFailureEvidence` is the right optional-field home; the five mechanically pinned pages and both `doc-conformance` phrase sets are named.
- `pnpm add -D -w @commitlint/lint@21.2.4 --offline` resolves entirely from the local store (verified in an isolated temp project); the in-process `lint(message, config.rules)` call reproduces the CLI verdicts for header rules.
- `jaiship plan validate GH-445` returns `verdict=valid`, `tier=full`, `readyForDevelopment=true`.

## Findings

1. [critical] cross_artifact_consistency — plan `phase 1` comment `evaluateLandingSubject` (lines 130-144) vs. spec F-1/DEC-3 (spec lines 122, 300) and AC-F3-3/AC-F3-5/DEC-6 (spec lines 347, 349, 303)
   Gap: Header presence is defined on the raw title ("matches the repository grammar … no match … is `no-header` (routed to the fallback)"). The leading-space title `" feat(GH-349): leading space"` and any title containing a newline fail the raw grammar (`^…$` anchors; `.` does not match newline; `[a-z]+` rejects the leading space), so the plan routes them to the **fallback**, not to normalization. But AC-F3-3/AC-F3-5/DEC-6, TC-NORMALIZE-003/005, the revised TC-F1-006 cell 3, and phase 1's own exit criterion ("the leading-space title lands trimmed") require them to be trimmed/normalized. A literal implementation of the plan contradicts the headline behavior change and fails those cells; an implementation that trims before the grammar check can instead violate F-2 byte-identity for a compliant double-space title unless the two lines are distinguished.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Specify the decision order explicitly: (1) build a whitespace-normalized candidate (trim + collapse) used only for header detection; (2) absent/empty/whitespace-only → fallback; (3) no header in the candidate (uppercase/non-contract type) → fallback; (4) evaluate the **asserted** title for compliance and return its exact bytes when compliant; (5) otherwise normalize the candidate. Make `evaluateLandingSubject` take both the candidate and the asserted line, and add the leading-space and newline cells to the conformance corpus on that basis.

2. [critical] test_traceability — test plan TC-CONTRACT-004 (lines 337-383) and its corpus (lines 425-433) vs. plan `evaluateLandingSubject` routing (lines 130-144)
   Gap: The corpus comparison requires "zero disagreements between the predicate and the engine" over "the leading-space case … one case per each of the eight header-relevant rules … one rejected type". The predicate returns `no-header` (no rule set) for every line that fails the raw grammar, while the engine returns an invalid verdict with rule names — e.g. leading space → `{header-trim, subject-empty, type-empty}`; `Feat(…)` → `{type-case, type-enum}`; `feature(…)` → `{type-enum}`; a plain sentence → `{subject-empty, type-empty}`. These can never agree. The test is therefore unsatisfiable as written and will fail phase 2.
   Suggested remediation target phase: test_planning
   Suggested fix: Define the conformance contract as agreement **only over header-bearing lines** (both sides evaluated on the same whitespace-normalized candidate), and assert the fallback-routed cases separately as "predicate routes to fallback; engine rejects" (not rule-set equality). Add the exact lead-space and rejected-type expectations to the corpus in that shape.

3. [critical] plan_code_area_coverage — plan `phase 1 scope.files` (lines 327-359); `tests/structure/supervision-error-family.test.ts:79,125-126`; `tests/fixtures/supervise/error-table-baseline.json`
   Gap: `tests/structure/supervision-error-family.test.ts` builds a **second** full positional baseline (150 rows) and asserts `live` (all rows minus supervise/metrics/install and its `NEW_*` exclusion sets) has length 150 and equals the baseline. `merge.landing-subject-unusable` is a `merge` row, is not in any exclusion set, and is not in that fixture, so `live` becomes 151 and `toEqual(baseline.rows)` fails. Neither the test nor `tests/fixtures/supervise/error-table-baseline.json` is in any phase scope, so the coder cannot repair it without scope drift; `pnpm check` (phase 9) will be red. The plan's "seven FLOOR_IDENTITY_SITES" does not include this file.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Add `tests/structure/supervision-error-family.test.ts` to phase 1's `scope.files` and either add a `NEW_GH445_CODES = {"merge.landing-subject-unusable"}` exclusion set (preferred; the fixture is described as a pre-change capture) or update the fixture and the two `150` literals. Add the file to phase 1's Verify line.

4. [major] system_spec_consistency — spec RSK-6 (line 262), DEC-7 (line 304), §4.1 success metric (line 93), G-1 (line 82) vs. F-4/AC-F4-2 (lines 128, 353)
   Gap: RSK-6 claims "the fallback only fires when the provider asserts no title, which a provider-created request does not do." That is false: F-4/AC-F4-2 route a provider-asserted uppercase or non-contract type (`Feat(GH-1): x`, `feature(GH-1): x`) to the delivered fallback, and that fallback fails `type-enum` (`merge` is not one of the eleven types), so a provider title can still land red. The residual's reach is understated and the success metric ("Landing subjects outside the contract on the provider-title paths | 0") contradicts F-4/RSK-7. A rule-1 failure for a real provider title is being reported as if it could not occur.
   Suggested remediation target phase: specification
   Suggested fix: Correct RSK-6/DEC-7 and the metric wording to say the fallback is selected for absent titles **and for provider-asserted titles that do not carry a contract header**, and that those land the non-conforming fallback (the declared residual) until the owner decides the fallback's type. Report this broader residual in phase 7/11.

5. [major] spec_completeness — spec DEC-3 (line 300), F-1 (line 122), AC-F1-3 (line 343); test plan TC-CONTRACT-003 precondition (line 320)
   Gap: The reused repository grammar `^([a-z]+)(\(([^)]+)\))?(!)?: (.+)$` rejects an empty scope (`feat(): x`), but the installed engine accepts `feat(): x` (verified: `valid: true`, zero errors). The plan routes `feat(): x` to `no-header` → fallback, which is the red `merge(...)` subject. This is a valid provider title replaced by a red landing, with no recorded decision and no owner rule requiring it (rule 4 covers "no Conventional Commit header", and the engine says this line does have one).
   Suggested remediation target phase: specification
   Suggested fix: Either align header detection with the engine (treat an empty scope as absent, e.g. accept `\(([^)]*)\)` and parse `feat():` as type `feat` + no scope, preserving the asserted bytes), or record an explicit decision that the narrower grammar intentionally routes `feat():` to the fallback residual and report it to the owner. Add a cell for it.

6. [major] ac_quality — spec NFR-6/NFR-8 (lines 242, 244), AC-NFR-6-1 (line 359); test plan TC-CONTRACT-001..006 / corpus (lines 337-464)
   Gap: Two engine semantics are not represented in the predicate contract or corpus. `subject-full-stop` passes a header ending in `...` (the engine's rule has `if (input.slice(-3) === "...") hasStop = false;`) and the case rule is skipped entirely unless the subject starts with a cased letter (`subject-case` returns `[true]` otherwise), with quoted content stripped only after that guard. A predicate that implements "description does not end with `.`" and "strip quotes then case-check" will wrongly refuse `feat(GH-1): done...` and `feat(GH-1): "Start" rest` (both engine-accepted, verified), violating NFR-6's "0 disagreements"; the corpus's named "trailing full stop" and "quoted content" cells do not exercise these exceptions.
   Suggested remediation target phase: test_planning
   Suggested fix: Specify the predicate rules as the engine's exact semantics (the `...` and header-ending-`:` exceptions, the `startsWithLetterRegex` guard, quote-stripping after that guard) and add corpus cells for `feat(GH-1): done...`, `feat(GH-1): x:`, and `feat(GH-1): "Start" rest`.

7. [major] test_traceability — test plan TC-NORMALIZE-005 (lines 620-650) and AC-F3-5 (spec line 349)
   Gap: The precondition only says the titles "contain" a four-space run, a tab, a newline, etc.; it does not say they are otherwise non-compliant. A lowercase title with a four-space run or a tab is **compliant** by the eight rules (the engine accepts it), so the unchanged path transmits it byte-identically and the expected "each run collapses to one space" does not happen. The newline case additionally depends on the unresolved pre-collapse ordering (finding 1). The cell as written can fail or pass vacuously.
   Suggested remediation target phase: test_planning
   Suggested fix: Make each whitespace-run/tab/newline fixture non-compliant for a stated reason (e.g. sentence-case description, or a newline that the decision explicitly collapses), and state that the single-space control is the byte-identical compliant case. Reconcile with finding 1's pre-collapse order.

8. [major] ac_quality — spec F-5/AC-F5-1 (lines 130, 354) and plan phase 1 refusal semantics (lines 183-185); `packages/core/src/domain/merge-transaction.ts:1565-1607`
   Gap: "no waiver record" is false on a waived run: waiver authorization and `appendWaiver` happen at transaction step 5, before the landing-decision sites where the subject refusal is computed. TC-REFUSE-001 exercises only the no-waiver harness, so the claim is untested and would mislead a reviewer. (The "no transaction record" half is true; the transaction record is written only after landing.)
   Suggested remediation target phase: specification
   Suggested fix: Scope the claim to "no transaction record; and no waiver record beyond any waiver the run declared and the gate path already appended", or add a waived-refusal cell that asserts exactly the declared waiver record and no additional record. State the ordering explicitly.

9. [major] test_traceability — test plan TC-PRIVACY-002 (lines 1197-1212); `packages/cli/src/commands/merge.ts:79-105`
   Gap: TC-PRIVACY-002 step 2 says "Serialize `envelope.error.evidence`", but the delivered merge failure envelope has only `{kind, code, summary}` (plus optional `trustedRefusal`/`credential`); there is no `evidence` key and adding one would violate "no new envelope key". The reason token is observable only through the rendered `error.summary` (the new `subject-reason=<token>` line). As written the cell cannot be implemented as specified.
   Suggested remediation target phase: test_planning
   Suggested fix: Read the reason from the rendered `error.summary` / the human render (and, if needed, from the unexported evidence via the harness seam), and keep the assertion that the envelope key set is unchanged.

10. [minor] plan_code_area_coverage — spec §16.1 pinned-site enumeration (spec lines 321, 360)
    Gap: The listed `toHaveLength(176)` sites omit `tests/structure/error-table.test.ts:3557` and the `size`/`toHaveLength(75)` pins at `:3014`, `:3061`, plus the doc-phrase assertions at `:1982`, `:2481`, `:2796-2798`, `:2923-2925`, `:3004-3006`, `:3564-3568`. The plan's generic "every literal, test name, and comment … move" covers them, so delivery can still succeed, but the spec's "these are the pinned sites" claim is incomplete and invites a missed pin.
    Suggested remediation target phase: specification
    Suggested fix: Replace the line-number enumeration with the stated class ("every `toHaveLength(75)`, `toHaveLength(176)`, `size).toBe(75)`, `IDENTITY_TOTAL`/`DELIVERED_TOTAL`/`ALLOWLIST_TOTAL`, doc-phrase assertion and legacy-token pin in both suites") or list the missing sites.

11. [minor] cross_artifact_consistency — `tests/fixtures/events/error-table-baseline.json` (`capturedFrom`) and `tests/structure/cross-repository-contract.test.ts:503-538`
    Gap: The plan adds the new row to the events baseline but not to the consumers' `additive` sets; the `cross-repository` test still passes (both sides gain the row), but its stated intent ("the pre-change snapshot is never edited for an additive row") is subverted and the fixture's `capturedFrom` string becomes stale.
    Suggested remediation target phase: delivery_planning
    Suggested fix: Prefer adding `merge.landing-subject-unusable` to the consumers' additive sets (and adding those files to scope) or, if the fixture edit is kept, update `capturedFrom` and the test's comment and add the row to the additive sets so the snapshot remains a pre-change capture.

12. [minor] plan_code_area_coverage — `tests/structure/merge-suite-obligations.test.ts` (GREEN inventory)
    Gap: The test requires the GREEN suite `merge-privacy` to contain neither `counts.landing` nor the two sync/mergeability tokens. The plan extends `merge-privacy` for refusals; if the new cells observe landing counts via `counts.landing`, the suite turns red, and the file is not in scope. The test's "sixteen delivered merge suites" population comment also becomes stale with the two new suites (no failure, but the "closed population" claim is no longer true).
    Suggested remediation target phase: delivery_planning
    Suggested fix: State in phase 2 that `merge-privacy` must observe the landing via `harness.landings` (not `counts.landing`), or add `tests/structure/merge-suite-obligations.test.ts` to scope and make the population/inventory explicit.

13. [minor] ac_quality — test plan TC-NORMALIZE-008 (lines 744-748)
    Gap: The precondition calls `feat(GH-1): Istanbul lanes` "the Turkish capital dotted I", but `Istanbul` begins with ASCII `I` (U+0049), not `İ` (U+0130). The cell still distinguishes `toLowerCase` from `toLocaleLowerCase('tr')` for ASCII `I` (`i` vs `ı`) and is useful, but the wording is wrong and the "run under a tr-TR locale environment" method does not change `toLowerCase` in-process.
    Suggested remediation target phase: test_planning
    Suggested fix: Keep the ASCII-`I` cell and assert the emitted first character is `i` (not `ı`) directly; correct the label. If a true U+0130 cell is wanted, add it explicitly and note `İ`.toLowerCase()` yields two code units.

14. [minor] test_traceability — test plan TC-LANDBYTES-005 step 4 (line 936)
    Gap: "Lint the captured `commit_title`" is stated for the whole cell, but the second case is the fallback, which is the declared non-conforming residual. A coder who lints and asserts `valid` for both cases will fail; a coder who silently skips it hides the residual.
    Suggested remediation target phase: test_planning
    Suggested fix: State that only the first (normalized) case is linted and must be `valid`; the second (fallback) case asserts bytes only and is explicitly not linted clean.

15. [minor] decision_capture — pm-notes ("21 ACs", line 88) vs. spec §17.1 (20 ACs); plan phase 2 dependency (lines 43-51, 446-450)
    Gap: The pm-notes says "21 ACs" then "all 20 spec ACs"; the spec declares 20. The dependency decision is feasible, but the plan says "`--offline` if the store suffices" without making `--offline` the required mode or stating that `pnpm install --frozen-lockfile` (TC-RELEASE-002) must remain green after the lockfile edit. A network-dependent `pnpm add` is a silent escalation risk in this environment.
    Suggested remediation target phase: delivery_planning
    Suggested fix: Correct the AC count note; require `pnpm add -D -w @commitlint/lint@21.2.4 --offline` and record that a frozen-lockfile install stays green, with a network fallback treated as an escalation.
