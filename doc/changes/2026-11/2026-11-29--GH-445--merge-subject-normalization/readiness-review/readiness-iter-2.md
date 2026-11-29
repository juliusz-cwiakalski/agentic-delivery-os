# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-445
Date: 2026-11-29
Pause Required: no

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Iteration-1 closure

| Iter-1 finding | Status | Evidence |
|---|---|---|
| 1 [critical] two-line decision / leading-space routing | **Partially closed** | F-1/DEC-2/DEC-6 and the plan now distinguish the asserted title from the whitespace-normalized candidate and fix a six-step order; AC-F1-5, TC-NORMALIZE-009 and the leading-space repair are satisfiable. The **newline** half is still broken (finding 2 below). |
| 2 [critical] conformance corpus unsatisfiable | **Closed** | TC-CONTRACT-004 now has two modes: verdict/rule-name agreement on header-bearing candidates, routing-plus-engine-rejection on fallback lines, candidate-vs-asserted cells separately. The engine-exception expectations were re-verified against the installed engine (below) and are correct. |
| 3 [critical] second positional baseline missing from scope | **Closed** | `tests/structure/supervision-error-family.test.ts` is in phase 1 scope with `NEW_GH445_CODES`; the events and supervise fixtures stay byte-unchanged; `cross-repository-contract.test.ts` and `error-table.test.ts` carry the additive sets and are in scope; all three are in the phase-1 Verify line. |
| 4 [major] fallback residual reach | **Closed** | G-1, §4.1, F-4, Flow C, RSK-6/RSK-7 and DEC-7 now state the fallback is reached from a provider-asserted title with no contract header and lands red; the metric is honest. |
| 5 [major] empty-scope `feat(): x` | **Closed** | DEC-3/DEC-11/AS-12 make it a contract header in the landing module's engine-compatible parse while `parseHeader` stays untouched; AC-F1-4 and TC-LANDBYTES-006 pin the exact bytes and the shared parser's narrower grammar. |
| 6 [major] engine rule semantics | **Closed** | The predicate mirrors the `...`, trailing-colon, cased-letter-guard and quote-ordering semantics; the six exception cells were re-verified against the installed engine and are correct. |
| 7 [major] TC-NORMALIZE-005 vacuous whitespace cells | **Closed** | Every whitespace fixture is non-compliant by construction with a stated reason; the single-space control is the byte-identical case. |
| 8 [major] waiver claim | **Closed** | F-5/AC-F5-1 scope the claim to the run's own declared waivers; the step-5 ordering is stated; TC-REFUSE-006 and DoD item 3 add the waived-run obligation. |
| 9 [major] TC-PRIVACY-002 reads a nonexistent `error.evidence` | **Closed** | The token is read from the rendered `error.summary` `subject-reason=` line; the envelope key set is pinned unchanged. |
| 10-15 [minor] | **Closed** | Pin class replaces the line list; events fixture byte-unchanged; `merge-privacy` observes `harness.landings` only and `merge-suite-obligations` is a read-only control; the ASCII-`I` and U+0130 cells replace the mislabelled Turkish-I cell; TC-LANDBYTES-005 lints only the normalized case; 23 ACs are stated; `@commitlint/lint` and `@commitlint/load` land offline with a frozen-lockfile check. |

## Verified (strengths)

- The six engine exception cells reproduce exactly on the installed engine **with `parserOpts` loaded via `@commitlint/load`**: `feat(): x` valid; `feat(GH-1): done...` valid; `feat(GH-1): Done...` invalid `{subject-case}` only; `feat(GH-1): x:` valid; `feat(GH-1): x.` invalid `{subject-full-stop}`; `feat(GH-1): "Start" rest` valid; `feat(GH-1): Start "x"` invalid `{subject-case}`; digit-leading valid; double space valid; uppercase scope valid.
- R10 is real: a rules-only `lint` rejects `feat(GH-1)!: breaking change` and `feat(GH-1)!: x` with `{subject-empty, type-empty}`, while the CLI and the loaded-config linter accept both; `feat(GH-1)!: Breaking change` is invalid `{subject-case}` only. The `@commitlint/load` dependency is justified, and both packages resolve from the local store.
- The exact 121-code-unit subject still normalizes to the exact 97-code-unit value accepted by the engine; the 100/101 pair is correct on the `feat(GH-1): ` 12-code-unit prefix.
- The register arithmetic is unchanged and correct (75→76, 12→13, 176→177, 175→176, +142→+143); `FEAT(): x` etc. aside, the phase-1 scope contains the 31 files the register/two-line change needs; `jaiship plan validate GH-445` returns `verdict=valid`, `tier=full`, `readyForDevelopment=true`.

## Findings

1. [critical] cross_artifact_consistency — spec F-1 step 4 (spec line 143), NFR-4 (line 283), AC-F2-2 (line 395); plan `evaluateLandingSubject` step 4 (plan lines 203-211); test plan TC-CONTRACT-002 (line 296) and TC-LANDBYTES-007 (line 1292)
   Gap: Compliance applies `header-max-length` to the **candidate**, not to the asserted title. A provider title whose only difference from its candidate is a collapsed whitespace run can be 101 code units as asserted and 100 as a candidate: verified in-process against the installed engine, the raw line is rejected `{header-max-length}` while the candidate is `valid: true`. Step 4 therefore judges the asserted title compliant, returns its exact 101-code-unit bytes, and the landing is red — violating NFR-4 and G-1 for a provider title that carries a contract header. The double-space cell (TC-LANDBYTES-007) is short and never reaches the bound, so the hole is unexercised. The same applies to a tab run or an un-collapsed internal whitespace run.
   Suggested remediation target phase: specification
   Suggested fix: In F-1 step 4, measure `header-max-length` (and the `header-trim` edge test) on the **asserted title's own header**, not on the candidate; keep the candidate only for header detection and normalization. Update the plan's step 4 to the same wording. Add a behavior cell whose asserted title is 101 code units because of a double/tab run and whose candidate is 100: it must normalize to the 100-code-unit conforming value, never transmit the 101-code-unit asserted bytes. Add a corpus entry for the raw/candidate length split.

2. [major] spec_completeness — spec F-1 step 4 (line 143), F-3 (line 151), AC-F1-5 (line 393), AC-F3-5 (line 400), DM-1 (line 257); test plan TC-NORMALIZE-005 newline row (line 782) and TC-NORMALIZE-009 newline fixture (line 983)
   Gap: Step 4 has no **one-line** condition. A lowercase title containing an internal line break (`feat(GH-1): repair\nthe parser`) equals its own trimmed form and its candidate (`feat(GH-1): repair the parser`) is compliant, so step 4 judges the asserted title compliant and returns the multi-line bytes — violating DM-1 and contradicting AC-F1-5/AC-F3-5, which require such a title to be non-compliant and normalized. Both newline fixtures use `Repair` (capital `R`), which is non-compliant on `subject-case`, so they normalize for the wrong reason and pass without ever exercising the one-line rule; the installed engine accepts the lowercase multi-line message (`valid: true`, only a `body-leading-blank` warning), which is exactly why the predicate must enforce the one-line requirement itself.
   Suggested remediation target phase: specification
   Suggested fix: Add "the asserted title contains no line break" to F-1 step 4 (and restate it in AC-F1-5), and add a lowercase-newline behavior cell (`feat(GH-1): repair\nthe parser` → `feat(GH-1): repair the parser`) that fails if the one-line condition is dropped.

3. [major] test_traceability — test plan TC-CONTRACT-005 (lines 533-549); spec AS-3 (line 315)
   Gap: TC-CONTRACT-005 asserts the installed `type-enum` is "identical in content **and order** to `COMMIT_TYPES`". The installed config order is `build, chore, ci, docs, feat, fix, perf, refactor, revert, style, test`; `COMMIT_TYPES` is `feat, fix, docs, chore, test, refactor, perf, build, ci, style, revert`. A deep-equality/order assertion fails, and a coder implementing the cell literally will either fail phase 2 or "fix" the test to match the implementation. The requirement is set equality: the same eleven values, no second vocabulary.
   Suggested remediation target phase: test_planning
   Suggested fix: Compare the two lists as sorted sets (`[...engineTypeEnum].sort()` vs `[...COMMIT_TYPES].sort()`), and say "the same eleven values" rather than "identical in content and order". Keep `LANDING_SUBJECT_CONTRACT.type-enum` as `COMMIT_TYPES` (the production vocabulary).

## Advisories (non-blocking)

4. [minor] test plan TC-CONTRACT-004 precondition (line 381) says "at least 20 cases" while the floor assertion and AC-NFR-6-1 require `≥ 24`; align the precondition to 24.
5. [minor] test plan TC-ERRTABLE-004 step 7 (line 1915) says the events-fixture `delivered` population equals 150; the `cross-repository-contract.test.ts` consumer's `delivered` is 153 (the 150-row snapshot plus its 3 events rows). The 150 figure applies to the `error-table.test.ts` consumer, which excludes events/install. State both populations.
6. [minor] test plan TC-REFUSE-003 step 3 (line 1429) "drive the refusal constructor directly with `"some-other-reason"`" is not reachable through the four exported names and no runtime guard is specified. Assert the closed constant's three members, or add a render-time validator for `landingSubjectReason` (mirroring `assertMergeRefusalOperation`) and test that it rejects an out-of-vocabulary token.
7. [minor] NFR-6 says "one case per remaining header rule", but `header-trim` cannot appear in agreement mode (the candidate is trimmed). Say explicitly that `header-trim` is exercised on the asserted line in the candidate-vs-asserted mode, or add a trailing-space cell.
8. [minor] TC-DETERMINISM-001 step 4 (line 1721) "run under a `tr-TR` locale and once under `C`" is a no-op for `toLowerCase`; TC-NORMALIZE-008 already notes no locale environment is needed. Align the wording with the code-point assertion.
9. [minor] The plan comments cite "test plan v1.2" while the artifact on disk is v1.3; update the references.
10. [minor] The plan's `landingSubjectReason` render line should be validated against `MERGE_LANDING_SUBJECT_REFUSAL_REASONS` at render time, as `operation` is, so the delivered "out-of-vocabulary is a rendering failure" discipline is preserved at runtime and not only in the type union.
