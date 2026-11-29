# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-445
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
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Iteration-2 blocking closure

| Iter-2 finding | Status | Evidence |
|---|---|---|
| B1 [critical] `header-max-length` measured on the candidate | **Closed** | Spec F-1 step 4 is now five conditions on the **asserted line**: (a) no `\r`/`\n`, (b) trim-clean, (c) its own header matches the grammar, (d) its own header ≤ 100 UTF-16 code units measured before any collapsing, (e) its own description passes the exact rules (spec lines 145-153; F-2 line 161; NFR-4 line 299). The plan mirrors all five (plan lines 221-258) and states the candidate is never the byte-identity input. `TC-NORMALIZE-010` (test plan lines 1062-1122) builds a raw-101/candidate-100 double-space and two-tab fixture, asserts the 100-code-unit candidate lands, the control lands byte-identically, and explicitly fails if the bound is measured on the candidate; the `predicate-only` corpus cell records the raw/candidate verdicts. `AC-F1-6`, `AC-F2-2` (scoped to the short double-space), `TC-CONTRACT-002` (pair's asserted line and candidate coincide), and `TC-LANDBYTES-007` (opposite direction) complete the pin. Engine facts re-verified: raw-101 rejected `{header-max-length}`, candidate-100 valid. |
| B2 [major] missing one-line condition | **Closed** | F-1 step 4a is explicit ("contains no `\r` and no `\n`"), repeated in F-3, DM-1, NFR-4 and AC-F1-5 (spec lines 147, 163, 273, 299, 409). `TC-NORMALIZE-005` adds the lowercase row `feat(GH-1): repair\nthe parser` whose discriminating failure is the one-line rule alone (the engine accepts it as a multi-line message, verified: `valid: true`, only a `body-leading-blank` warning); `TC-NORMALIZE-009`, the candidate-vs-asserted table, and a `predicate-only` corpus entry also carry it. A dropped one-line rule fails loudly. |
| B3 [major] `type-enum` order equality | **Closed** | `TC-CONTRACT-005` now compares `[...engineTypeEnum].sort()` against `[...COMMIT_TYPES].sort()` ("the same eleven values", set equality, not order), states the actual differing orders, and keeps `LANDING_SUBJECT_CONTRACT.type-enum` as `COMMIT_TYPES` (test plan lines 562-586). The plan states the sorted-set comparison (plan lines 630-638). |

## Iteration-2 advisories

| Advisory | Status |
|---|---|
| 4 — corpus floor ≥24 | Closed: spec NFR-6/AC-NFR-6-1, test plan NFR-6 and `TC-CONTRACT-004`, and the plan all say `≥ 25`; the v1.5 history records the two added cells. |
| 5 — both delivered populations | Closed: `TC-ERRTABLE-004` step 7 states **150** (`error-table.test.ts`, excluding events/install) and **153** (`cross-repository-contract.test.ts`, snapshot + three events rows). |
| 6 / 10 — render-time validator | Closed: the plan exports `assertLandingSubjectReason`, uses it in `renderMergeFailure` beside the `operation` assertion, and lists all five module exports in the content inventory; `TC-REFUSE-003` step 4 exercises the declared tokens (accepted) and an out-of-vocabulary token (rejected). |
| 7 — `header-trim` on the asserted line | Closed: NFR-6 and the plan state `header-trim` is exercised on the asserted line in candidate-vs-asserted mode; the trailing-space row (`{header-trim}`) is present. |
| 8 — determinism locale wording | Closed: the locale-environment step is gone; `TC-DETERMINISM-001` asserts the emitted `i` (U+0069) over 20 runs and `TC-NORMALIZE-008` keeps the ASCII-`I` and U+0130 cells. |

## Verified (no regressions)

- The exact `2e00eb268` subject (121 code units) still normalizes to the exact 97-code-unit value accepted by the installed engine; the 100/101 pair is correct on the `feat(GH-1): ` 12-code-unit prefix.
- The engine-exception cells still reproduce with `parserOpts` loaded via `@commitlint/load`: `feat(): x` valid; `done...` valid; `Done...` `{subject-case}` only; `x:` valid; `x.` `{subject-full-stop}`; `"Start" rest` valid; `Start "x"` `{subject-case}`; digit-leading valid; double space valid; uppercase scope valid; the breaking-header discriminator behaves as R10 states.
- The fallback residual's reach remains declared (G-1, §4.1, F-4, Flow C, RSK-6/RSK-7, DEC-7); DEC-8, DEC-10 (A1 `none`), DEC-11 (landing-local engine-compatible parse; shared `parseHeader` untouched) are unchanged.
- The register arithmetic is unchanged and correct (75→76, 12→13, 176→177, 175→176, +142→+143); the events and supervise fixtures stay byte-unchanged with the three additive exclusion sets (`NEW_GH445_CODES`, `gh445Additive`, `additive`); the phase-1 scope is the 31 files the register/two-line change needs.
- Both `@commitlint/lint@21.2.4` and `@commitlint/load@21.2.4` are the only added dependencies, resolve from the local store, and `pnpm install --frozen-lockfile` is a phase-2 verify.
- The two ticket-named red tests (GH-404 cap-truncation, `TC-DAEMON-121`) are untouched (NG-1, spec §7.2); `jaiship plan validate GH-445` returns `verdict=valid`, `tier=full`, `readyForDevelopment=true`.

## Advisories (non-blocking)

1. **Spec AC-NFR-6-1 mode count (spec line 427).** The criterion says "in its two declared modes" and then enumerates three items — (i) agreement, (ii) candidate-vs-asserted, (iii) routing. Reword to "three modes" (or to the test plan's taxonomy: agreement / routing / predicate-only, with candidate-vs-asserted as a named table). This is a wording error only; the cells are complete and testable.
2. **Plan conformance-mode list (plan phase 2, ~lines 622-630).** The plan says "three declared modes: (a) agreement, (b) routing, (c) the candidate-versus-asserted cells", while test plan v1.5 defines agreement / routing / predicate-only plus the candidate-vs-asserted table. Align the plan's list so the predicate-only mode (lowercase newline, raw/candidate split) is named explicitly.
3. **TC-CONTRACT-004 steps do not explicitly execute the candidate-vs-asserted table (test plan lines 487-503).** The table is named and the plan says it is a mode, but the numbered steps cover only agreement, routing and predicate-only. Add a step "for every candidate-vs-asserted cell, assert the candidate verdict, the asserted-line verdict and the decision", so the table cannot be built but left unexecuted.
4. **Plan version reference.** The plan header (line 6) and phase 3 (line 763) cite "test plan v1.4"; the artifact on disk is v1.5 (the only v1.5 change is the corpus floor ≥24→≥25, which the plan already states as ≥25). Update the reference to v1.5.
5. **TC-REFUSE-003 naming (test plan lines 1538-1543).** The step calls "the exported `landingSubjectReason` validator" and says "the four exported names"; the plan exports `assertLandingSubjectReason` and five names. Use the exact name and count so the coder and the test agree.
6. **`evaluateLandingSubject` signature (spec line 138 vs plan line 210).** The spec says the function "takes both lines"; the plan says it takes the asserted title and derives the candidate internally. Align the wording (the plan's shape is fine; the two-line input is the decision's data, not necessarily the signature).
7. **TC-NORMALIZE-005 lowercase-newline wording (test plan line 822).** "The only non-compliance is the one-line rule" is strictly true only if condition (c) is evaluated on the first line; an implementation that applies the asserted-line grammar to the whole string also fails (c). The cell passes either way; reword to "the one-line rule is the discriminating condition".

---

**Verdict: READY.** All iteration-2 blocking findings are closed; the remaining items are non-blocking wording/consistency advisories and do not prevent delivery.
