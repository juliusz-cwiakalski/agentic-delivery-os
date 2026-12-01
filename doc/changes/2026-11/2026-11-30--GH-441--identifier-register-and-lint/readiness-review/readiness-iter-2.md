# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-441
Date: 2026-11-30
Pause Required: no

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: PASS (all 22 ACs and 8 NFRs appear in the plan; every phase declares scope; `jaiship plan validate GH-441` = verdict=valid, readyForDevelopment=true)
- test_traceability: PASS (22/22 ACs mapped in test-plan §3.1; 34/34 TCs `TC-IDREG-001..034`; plan ownership is exactly 31 in phase 3 and 3 in phase 4, each once)
- cross_artifact_consistency: FAIL
- decision_capture: PASS (DEC-1..DEC-17 captured in spec §15; DEC-17/phase-6 hand the T1/T2 contract to ODR-0002; ODR-0002 is `Proposed`, so in-place revision is legitimate)
- system_spec_consistency: PASS (`decisions/ODR-0002` and `spec/features/feature-decision-records.md` adopt R1-R11 and are reconciled by phase 7; `feature-monorepo-scaffold-toolchain.md` is the check-battery page; `doc/spec/nonfunctional.md` carries `NFR-TOOL-001`; `chg-GH-26-spec.md` carries `NFR-1..NFR-10`)
- plan_doc_update_coverage: PASS (phase 6 names `ODR-0002`, `feature-decision-records.md`, `overview/glossary.md`, `feature-monorepo-scaffold-toolchain.md`)
- plan_code_area_coverage: PASS (loader and check declared in phase 2; 9-file binding set in phase 4 is complete; `scripts/checks/ci-topology.ts` uses a NON-RECURSIVE `readdirSync` and skips `scripts/checks/id-prefix/`, and `script-surface.ts`, `ci-bindingness.ts`, `boundary-ci-parity.ts` need no edit)
- dod_defined: PASS (measurable DoD in spec §17.8; its "lint exits zero on the current tree" bullet is blocked by findings 15 and 16, not by the definition)

## Iteration-1 Finding Status

| # | Prior verdict | Status now | Evidence |
|---|---------------|------------|----------|
| 1 | critical | CLOSED | Row model now carries `homes`, `widths {allocation, accepted}`, `forms` (DM-2, DEC-11, AC-F1-2); NFR/TC/C live widths expressed; `NFR-1..NFR-10`, `NFR-TOOL-001`, `TC-<nn>`/`TC-FEATURE-nnn`, `C-1..C-6` covered |
| 2 | critical | CLOSED | R5 gains a data-borne `r5.baseline` (DEC-12, Appendix A); the base-registry pairs (ADR/PDR/TDR/BDR/ODR, TC/AC, F/C) are admitted. (A new base pair is introduced by the added `CEO-` row — see finding 15, not a recurrence of this one.) |
| 3 | critical | CLOSED | R11 entries are `{value, meaning, admitted, reason}`; `API`/`RTC` admit their rows; free-text meanings never compared (DEC-13, AC-F2-2, TC-009) |
| 4 | critical | PERSISTENT (partially closed) | INVAR/PRC/JR/SPEC-`<AREA>`- now `not-adopted`; `MET-` a row; `CEO-` allowance; `PH-01_S02` sits in excluded `09-open-points.md`. But `DC-4`/`DC-5` in five scanned chapters and `RSK-1` in scanned `19-vocabulary.md` are still uncovered (finding 16) |
| 5 | critical | CLOSED | Loader at `scripts/checks/id-prefix/register-loader.ts`; `ci-topology.ts:347-355` `readdirSync` is non-recursive and skips the subdirectory; phase 2 declares both files; phase 4 declares the check by name |
| 6 | major | CLOSED | Permanent lint scans a declared document list (F-3, DEC-5/DEC-14); the `doc/**` census is one-time inventory evidence; extraction predicate and exclusions with reasons declared |
| 7 | major | CLOSED | AC-F6-2 / NFR-3 / DoD say "same CI run (lint in `ts-invariants`, suite in `ts-test`, both under `pnpm check` locally)", matching the actual jobs; TC-030 step 5 says not to require one job |
| 8 | major | CLOSED | DEC-17, plan phase 6 and DoD require the phase-7 ODR-0002 revision to record register path, schema `id-prefix-register.v1`, and the single-loader/never-fork/additive-rows contract for #434/#435 |
| 9 | minor | CLOSED | `chg-GH-26-spec.md` verified to carry `NFR-1..NFR-10`; spec Appendix D and AC-F1-3 cite that range |
| 10 | minor | CLOSED | TC-032 replaced the free-form literal scan with parse-path, literal-class and row-derived properties |
| 11 | minor | CLOSED | NFR-6 restated (unknown major fails; added row no code change; forward compatibility deferred to T1/T2) and test-plan NFR-6 matches |
| 12 | nit | CLOSED | F-5 now reads "no exemption value or pattern is a code constant; the exemption kinds are code behavior" |
| 13 | nit | CLOSED | Test-plan frontmatter `implementation_plan: ./chg-GH-441-plan.yaml` |
| 14 | nit | CLOSED | Three-disposition reading stated in spec §4.1, AC-F4-1 and Appendix E |

## Findings

15. [critical] cross_artifact_consistency — `chg-GH-441-spec.md` §5.1 F-1/F-2, §15 DEC-12/DEC-15, Appendix A, §17.2 AC-F2-1/AC-F2-4, §17.8 DoD
    Gap: the delivered register contains both `C-` (base registry, one-letter live-only) and `CEO-` (added live-only row via DEC-15/AC-F1-1). `C` is a strict prefix of `CEO`, so R5's unambiguous "strict prefix of another" condition flags the pair. Admission requires **both** prefixes in `r5.baseline` ("a pair both named in `r5.baseline`"), and the baseline is `[ADR, PDR, TDR, BDR, ODR, TC, AC, F, C]` — it does not contain `CEO`. No rule excludes a live-only one-letter prefix from the confusability comparison (only the minimum-length rule is suppressed). Therefore AC-F2-1 (a non-admitted confusable prefix must fail) and AC-F2-4/DoD (zero findings at the delivered commit) are mutually unsatisfiable on the very register this change ships.
    Suggested remediation target phase: specification
    Suggested fix: admit the `C`/`CEO` pair as data (add `CEO` to `r5.baseline` with its reason, since the catalog itself names the space) or state that a live-only one-letter prefix is excluded from the confusability comparison; record the choice in DEC-12 and Appendix A.

16. [critical] cross_artifact_consistency — `chg-GH-441-spec.md` §5.1 F-3/F-5, AC-F2-4, AC-F3-1, AC-F4-1, §4.2 NG-5, §15 DEC-14 vs the declared corpus
    Gap: the declared scan corpus (catalog + the design pack's identifier-bearing chapters + `schemas/` + `examples/`, with only `01-analysis.md`, `09-open-points.md`, `18-delivery-study.md`, `HANDOVER-*`/`REVIEW-*` excluded) contains tokens the register model cannot cover:
    - `DC-4` (×1) and `DC-5` (×5) in `08-migration.md`, `14-review-decisions.md`, `15-classification-and-rounds.md`, `17-roadmap.md`, `21-relations.md`. `DC-` is not a base-registry row and not in the `not-adopted` list; NG-5 forbids registering a new space beyond the base registry and the legacy rows (only `C`/`NFR`). AC-F4-1 permits a **grandfather entry**, but AC-F3-1's lint only excuses a registered row or a **declared exemption**, so a grandfathered `DC-` still fails the scan-scope rule.
    - `RSK-1` (width 1) in scanned `19-vocabulary.md`. `RSK` is a registered row declared `numeric width 2`; DEC-11 pins accepted widths only for NFR/TC/C, so a width outside `accepted` is the AC-F2-3 grammar finding and `RSK-1` fails.
    Consequence: "the lint exits zero on the current tree" (AC-F2-4, AC-F5-1, NFR-4, DoD) is not demonstrable over the corpus the spec declares.
    Suggested remediation target phase: specification
    Suggested fix: state how a grandfathered prefix is treated by the scan-scope rule (accounted, not a finding) and either give `DC-` a reasoned disposition (a legacy row admitted under a revised NG-5, or a `not-adopted`/excluded entry) or a reasoned exclusion for the chapters that only mention `DC-`; declare the accepted widths the corpus actually needs (e.g. `RSK`/`AC` accepted `[1,2]`) or normalize the illustrative forms. Pin the resulting cases in `test_planning`.

17. [major] ac_quality — `chg-GH-441-spec.md` §17.1 AC-F1-1/AC-F1-2 vs §5.1 F-5, §15 DEC-14 and plan phase 1
    Gap: AC-F1-1 requires "a row for every prefix named by the base registry"; the base-registry table also names tracker keys (`GH-`, product keys) and story codes (`M<n>-S<n>`), yet F-5/DEC-14 and test-plan TC-003 make these exemptions, never rows. Read literally, AC-F1-1 (and TC-001's "base-registry set") demands rows that TC-003 forbids. Separately AC-F1-2 requires "its allocation and accepted widths" for every row, though slug/code-native rows (`API`, `EVT`, `MET`) have no numeric width.
    Suggested remediation target phase: specification
    Suggested fix: qualify AC-F1-1 to allocatable base-registry prefixes (tracker keys and story codes are exemptions), and make the `widths` requirement conditional on a numeric body.

18. [minor] spec_completeness — `chg-GH-441-spec.md` §5.1 F-3/F-5, §8.3 DM-5, Appendix D
    Gap: the `not-adopted`/exemption pattern language is undefined (`SPEC-<AREA>-` and `INVAR-` contain a metavariable a lint must interpret, but the spec never says how), and several tokens the declared corpus yields have no declared disposition: `ACME-123` (`02-artifact-model.md`, an external/illustrative tracker key), `REPO-SLUG`/`UPPER-DASH`/`YYYY-MM` (catalog metavariables), and `CEO-D` (what the extraction yields from `CEO-D-…`/`CEO-D-` in the catalog and `14-review-decisions.md`; the one-character allowance is described for a *scope* segment, but the extracted token is bodyless, so the allowance does not obviously admit it).
    Suggested remediation target phase: specification
    Suggested fix: define the pattern semantics (e.g. glob/metavariable) and declare these tokens, or their exclusion, with a reason.

19. [minor] cross_artifact_consistency — `chg-GH-441-spec.md` §5.1 F-2, §8.3 DM-3, Appendix A vs test-plan TC-IDREG-008
    Gap: "differing by one character" is not defined (same-length Hamming vs insertion/deletion edit distance). TC-008 exercises only same-length cases (`PRJ` vs `PRC`, `XYZ`), so the ambiguity is untested. Under an edit-distance reading, the registered `RTC-`/`TC-` pair (both base rows, `RTC` not in the baseline) also collides; under a strict-prefix reading, `C`/`CEO` collides (finding 15). The predicate must be pinned for AC-F2-1/AC-F2-4 to be decidable.
    Suggested remediation target phase: specification
    Suggested fix: define the confusability predicate precisely and add the affected pairs to the baseline or the admission rule; extend TC-008 with a length-difference case.

## Notes on the requested focus checks

- R11 vs the catalog's abbreviation list and the registered `API-`/`RTC-` rows: PASS. Only `API` and `RTC` among the registered prefixes equal an abbreviation `value`; both are admitted (DEC-13, TC-009).
- Loader vs `ci-topology.ts` and the plan's phase scopes: PASS. `ci-topology.ts` `readdirSync(checkDirectory)` is non-recursive and filters `.ts`, so the `id-prefix/` subdirectory is skipped; phase 2 declares the loader and the check; phase 4's nine files cover all aggregate/pin/CI edits (`ci-checks.test.ts`, `privacy-ci-wiring.test.ts`, `license-ci-binding.test.ts`, `milestone-gate.test.ts`, `ci-wiring.test.ts`, `workflow-topology.json`, `ci.yml`, `package.json`, the new binding test); `ci-topology-pin.test.ts` only reads the pin and needs no edit.
- Same CI run: PASS (finding 7 closed).
- ODR-0002 phase-6/7 T1/T2 contract: PASS (finding 8 closed).
- 22-AC / 34-TC traceability and ownership: PASS (22/22, 34/34; 31 phase-3 + 3 phase-4).
- Ticket "Done when" and the three-disposition reading: PASS (Appendix E, §4.1, AC-F4-1).
- The tokens `INV-`, `SC-`, `BRD-`, `UQ-`, `PD-`, `TP-`, `RD-`, `RV-`, `FX-` named in the brief do **not** occur in the declared permanent corpus (they are in `doc/changes/**`, which is excluded and covered only by the one-time `doc/**` inventory); they are coverable as grandfather entries/exemptions for AC-F4-1. The genuine permanent-corpus gaps are `DC-` and `RSK-1` (finding 16).
