# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-441
Date: 2026-12-01
Pause Required: yes

> Iteration 3 is the last planned DoR iteration (pm-notes: "last planned DoR iteration
> before escalation if iteration 3 is still NOT_READY"). The blocker below is a
> recurrence of the iteration-2 root cause (an R5 baseline that does not cover a row
> the change itself adds), which the iteration-2 retro already named. This is a
> stalemate on that root cause, so escalation is requested: authorize a focused
> iteration 4 or apply the listed remediation directly.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: PASS (all 22 ACs and 8 NFRs covered; every phase declares scope; `jaiship plan validate GH-441` = verdict=valid, readyForDevelopment=true)
- test_traceability: PASS (22/22 ACs mapped in test plan §3.1; 35/35 TCs `TC-IDREG-001..035`; plan ownership exactly 32 in phase 3 and 3 in phase 4, each once — but see finding 20: TC-IDREG-008/011/026 lack the `DC` control that the delivered register needs)
- cross_artifact_consistency: FAIL
- decision_capture: PASS (DEC-1..DEC-19 in spec §15; DEC-17/phase-6 hand the T1/T2 contract to ODR-0002, which is `Proposed`, so in-place revision is legitimate)
- system_spec_consistency: PASS (`decisions/ODR-0002` `status: Proposed`; `spec/features/feature-decision-records.md` still adopts R1–R11 and is reconciled by phase 7; `spec/nonfunctional.md` carries `NFR-TOOL-001`; `chg-GH-26-spec.md` carries `NFR-1..NFR-10`)
- plan_doc_update_coverage: PASS (phase 6 names `ODR-0002`, `feature-decision-records.md`, `overview/glossary.md`, `feature-monorepo-scaffold-toolchain.md`)
- plan_code_area_coverage: PASS (loader and check declared in phase 2; 9-file binding set in phase 4; `ci-topology.ts:347` `readdirSync` is non-recursive and skips `scripts/checks/id-prefix/`; `script-surface.ts`, `ci-bindingness.ts`, `boundary-ci-parity.ts` need no edit)
- dod_defined: PASS (measurable DoD in spec §17.8; its "lint exits zero on the current tree" bullet is blocked by finding 20, not by the definition)

## Iteration-2 Finding Status (15–19, plus the iteration-1 residual)

| # | Prior severity | Status now | Evidence |
|---|----------------|------------|----------|
| 15 | critical | CLOSED | R5 is Hamming-distance-1-at-equal-length plus a separate strict-prefix condition; admission requires **both** prefixes in `r5.baseline`; `CEO` is in the baseline everywhere (DEC-12, F-2, AC-F2-1, AC-F2-4, Appendix A line 473, glossary, DoD); `C`/`CEO` is admitted; `RTC`/`TC` is not a collision. |
| 16 | critical | CLOSED (but it introduced finding 20) | `DC-` is registered as a live repo-local row, allocation 1 / accepted `[1]`, evidence `ODR-0002 DC-1..DC-5` + `ODR-0003 DC-4` (DEC-18; F-1, §7.1, AC-F1-1, Appendix A/D, glossary); `RSK-1` (and `F-1`, `DEC-1`, `OQ-1`, `ALT-1`, `NG-1`, `DM-1`) are valid under DEC-11's union-plus-floor `[1,2]`. Corpus scan confirms `DC-4`/`DC-5` are handled by the `DC` row. **The act of adding a 2-letter `DC` row is what creates finding 20.** |
| 17 | major | CLOSED | AC-F1-1 now says "a **row or a declared entry**", with tracker keys and story codes as entries (exemptions), not rows; AC-F1-2 requires widths only for numeric rows and an explicit `width: not-applicable` marker for slug/code-native rows. |
| 18 | minor | CLOSED | A `metavariable`/`example` exemption kind with an exact-value-or-`*` pattern language (never regex) covers `ACME-123`/`REPO-SLUG`/`UPPER-DASH`/`YYYY-MM`; a bodyless token such as `CEO-D`/`NFR-TOOL` is a **scope citation**, not an item (DEC-19; F-3, F-5, DM-5, AC-F3-3, AC-F5-2, AC-F4-1, Appendix D, glossary). Residual: `DEC-0054` is not named (finding 21). |
| 19 | minor | CLOSED | "Differing by one character" is defined as Hamming distance 1 between equal-length prefixes, not edit distance; TC-IDREG-008 exercises the equal-length case, the Hamming-≥2 control, the `RTC`/`TC` different-length not-a-collision control, and the `C`/`CEO` and `ADR`/`PDR` baseline controls; TC-IDREG-011 flips on `r5.baseline` data. |
| 4 (iter-1) | critical | CLOSED-for-corpus (minor residual → finding 22) | `DC-`/`RSK-1` now covered; all 28 distinct corpus prefixes are accounted for. Residual: AC-F3-1 still does not state that a **grandfathered** prefix is "accounted, not a finding" in the scan-scope rule, though no grandfathered prefix occurs in the permanent corpus. |

## Findings

20. [critical] cross_artifact_consistency — `chg-GH-441-spec.md` §5.1 F-2, §15 DEC-12/DEC-18, §17.2 AC-F2-1/AC-F2-4, §17.8 DoD, Appendix A line 473; `chg-GH-441-plan.yaml` phase 1 (exit criteria, baseline list) and phase 3 (R5 fixtures); `chg-GH-441-test-plan.md` TC-IDREG-002/008/011/026
    Gap: the iteration-2 fix added the 2-letter `DC-` row (DEC-18) but did **not** add `DC` to `r5.baseline`, whose declared value is `[ADR, PDR, TDR, BDR, ODR, TC, AC, F, C, CEO]` everywhere (F-2, DEC-12, Appendix A line 473, plan phase 1, TC-IDREG-008 precondition). Under the spec's own R5 definition (`Hamming distance 1 between equal-length prefixes`, plus strict prefix) and its both-prefix admissibility rule, `DC` collides with three registered prefixes and none are admitted:
      - `AC`/`DC` — equal length 2, Hamming 1 (`A↔D`), `AC` baseline / `DC` not → **flagged**
      - `TC`/`DC` — equal length 2, Hamming 1 (`T↔D`), `TC` baseline / `DC` not → **flagged**
      - `DM`/`DC` — equal length 2, Hamming 1 (`M↔C`), **neither** in baseline → **flagged**
    `DM` is a required base-registry row (catalog line 108; DEC-11; plan phase 1 "TC/OQ/DEC/ALT/F/NG/API/EVT/DM groups expanded"), and `AC`/`TC` are required base-registry rows. `DC` is `status: live-only`, which suppresses **only** the minimum-length rule, not the confusability comparison (F-2), and 2 letters are above `min_length: 2` regardless. Therefore the delivered register yields **three R5 findings**, so AC-F2-1 (a non-admitted confusable prefix must fail) and AC-F2-4/DoD ("lint exits zero on the current tree") are mutually unsatisfiable — and the ticket's third "Done when" ("the lint green over every register") fails. No test case exercises the `DC` interactions: TC-IDREG-008 has `C`/`CEO`, `ADR`/`PDR` and `RTC`/`TC` controls but no `DC` control, and TC-IDREG-026 (delivered tree = zero findings) would itself fail. This is exactly the failure the iteration-2 retro predicted ("after a row model or corpus change … replay the confusability/width predicates over the resulting set").
    Suggested remediation target phase: specification
    Suggested fix: make `r5.baseline` cover every pre-existing registered prefix rather than only the mutually-confusable subset (so a row added later cannot re-open the defect), or, minimally, add **both** `DC` and `DM` to the baseline with their reasons (adding only `DC` leaves `DM`/`DC` flagged, because admission requires both sides); update DEC-12/F-2/Appendix A/glossary/AC-F2-4/DoD accordingly. Then extend TC-IDREG-008/011 with `AC`/`DC`, `TC`/`DC` and `DM`/`DC` controls (and a "remove `DC` from baseline → red" flip) and re-pin TC-IDREG-002/026.

21. [major] spec_completeness / cross_artifact_consistency — `chg-GH-441-spec.md` §5.1 F-5, §15 DEC-11/DEC-19, Appendix D; `chg-GH-441-test-plan.md` TC-IDREG-002 step 6 and TC-IDREG-035; corpus token `DEC-0054`
    Gap: the catalog itself (`id-prefix-catalog.md` line 158, inside the declared scan corpus) contains the full identifier `DEC-0054` (prefix `DEC`, numeric body width **4**) as the example of an alternative decision-numbering style. `DEC` is a change-local numeric row whose accepted widths are pinned to `[1, 2]` (DEC-11; AC-F1-2; TC-IDREG-002 step 6 explicitly asserts `DEC` accepts `[1, 2]`). Under the grammar check, `DEC-0054` at width 4 is a width-outside-`accepted` finding unless it is exempted, so AC-F2-4/TC-IDREG-026 (zero findings) is not green. The only mechanism that can exempt it is the `metavariable`/`example` class ("…and any token the inventory finds", DEC-19), but `DEC-0054` is never named; and DEC-11's "every width observed in a **live** identifier" rule pulls the other way — if `DEC-0054` is read as a live `DEC` identifier, `DEC`'s accepted set must widen to include 4, which contradicts TC-IDREG-002's pinned `[1, 2]` and its "a wider set fails" assertion. The two artifacts therefore point at opposite, incompatible outcomes for the same token.
    Suggested remediation target phase: specification
    Suggested fix: name `DEC-0054` explicitly (e.g., in F-5/DEC-19/Appendix D) as a `metavariable`/`example` exact-value entry with a reason ("an illustrative alternative decision-numbering style, not a live `DEC-` item") and state that it therefore does **not** widen `DEC`'s accepted widths; then have TC-IDREG-035 (or TC-IDREG-002) assert it produces no finding while `DEC` stays `[1, 2]`.

22. [minor] cross_artifact_consistency — `chg-GH-441-spec.md` §5.1 F-3, §17.3 AC-F3-1 vs §17.4 AC-F4-1/AC-F4-3
    Gap (persistent-partial of iteration-1 finding 4 / iteration-2 finding 16): AC-F3-1 fails a scanned "unregistered prefix … and no declared exemption covers it", but a **grandfathered** prefix is neither a registered row nor a declared exemption, so a grandfather entry that appeared in a scanned document would still be reported. No grandfathered prefix occurs in the permanent corpus today (all 28 distinct corpus prefixes are rows/exemptions/metavariables/tracker/story/external), so the delivered tree is unaffected — but the rule does not state, as finding 16 asked, that a grandfathered prefix is "accounted, not a finding."
    Suggested remediation target phase: specification
    Suggested fix: add a clause to AC-F3-1/F-3 that a prefix with a grandfathered entry is accounted for (no scan-scope finding) while remaining non-allocatable; no test change is strictly required for the current corpus, but a one-line assertion in TC-IDREG-015/023 would pin it.

## Notes on the requested focus checks

- **Full-identifier corpus coverage.** All 28 distinct prefix families the declared corpus yields are accounted for: `GH` (tracker), `PH`/`RFIND`/`PROOF`/`AC`/`DEC`/`VFACT`/`NG`/`OQ`/`RSK` (rows), `TC` (row/forms), `API`/`RTC` (rows + R11 admitted), `NFR`/`C`/`DC` (legacy/live rows), `ADR`/`ODR`/`TDR` (base rows), `MET` (row), `CEO` (live row), `CG` (external), `INVAR`/`PRC`/`JR` (`not-adopted`), `REPO`/`UPPER`/`YYYY`/`ACME` (`metavariable`/`example`). No `INS-`/`QUE-`/`HYP-`/`MILE-`/`UNK-`/`SPEC-`/`ALT-`/`DM-`/`EVT-`/`PDR-`/`BDR-` full token occurs in the corpus (declared anyway). `6+`-letter tokens (`EXPORT-001`, `LCAUSE-002`, `REVIEW-*`, `HANDOVER-*`) are outside the `[A-Z]{2,5}` grammar and are not extracted. Bodyless `CEO-D` is correctly treated as a scope citation (no finding, never allocatable). The one genuine uncovered full identifier is `DEC-0054` (finding 21).
- **R5 Hamming + strict-prefix + both-prefix baseline.** `C`/`CEO` admitted and `RTC`/`TC` not a collision both hold; a new non-baseline confusable row still fails. **But `DC` (added in iteration 2) is itself a non-baseline confusable row, producing `AC`/`DC`, `TC`/`DC`, `DM`/`DC` findings** — finding 20.
- **R11 admitted sets.** Only `API` and `RTC` among registered prefixes equal an abbreviation `value` (catalog R11 list: SLO/SLA/PR/CI/API/CAP/RTC/ASM/MRR/CAC/ARPU/KPI); both are admitted (DEC-13, TC-IDREG-009). PASS.
- **Numeric accepted widths.** `NFR-1..10` and `NFR-TOOL-001` (`[1,2,3]`), `TC-<nn>`/`TC-<FEATURE>-<nnn>` (`[2,3]`, forms), `C-1..6` (`[1,2]`), `RSK-1`/`F-1`/`DEC-1`/`OQ-1`/`ALT-1`/`NG-1`/`DM-1` (`[1,2]`), and `DC-1..5` (`[1]`) vs `DC-10` rejected all hold. Exception: `DEC-0054` width 4 vs `DEC` `[1,2]` — finding 21.
- **AC-F1-1/AC-F1-2 wording.** "Row or a declared entry", numeric-only widths, and the explicit `width: not-applicable` marker are all present. PASS.
- **Loader / plan scopes / topology.** Loader at `scripts/checks/id-prefix/register-loader.ts`; `ci-topology.ts:347-355` `readdirSync` is non-recursive and filters `.ts`, so the subdirectory is skipped; the check file is named by phase 4's `package.json` + `ci.yml` edits; the 9-file binding set is complete; `ci-topology-pin.test.ts` reads only the pin. PASS.
- **Same-CI-run claim.** AC-F6-2 / NFR-3 / DoD say the lint in `ts-invariants`, the suite in `ts-test`, both under the aggregate `pnpm check` locally; TC-IDREG-030 step 5 says not to require one job. PASS.
- **ODR-0002 T1/T2 contract.** DEC-17 and phase 6 require the phase-7 revision to record the register path, schema `id-prefix-register.v1`, and the single-loader/never-fork/additive-rows contract for #434/#435. PASS.
- **22-AC / 35-TC traceability and ownership.** 22/22 ACs mapped; 35/35 TCs (35 detail headings); phase 3 owns 32 (19 + 13 in the two suites) and phase 4 owns 3 (`028`, `029`, `031`), each exactly once. PASS structurally; content gap is finding 20.
- **Ticket's three "Done when" and the three-disposition reading.** Appendix E maps the three statements; §4.1 and AC-F4-1 state the three dispositions (row, evidenced grandfather entry, declared exemption) with the bodyless scope citation counted separately. PASS — but the third Done-when ("lint green over every register") is blocked by finding 20.

## Verdict rationale

Iteration-2 findings 15–19 are demonstrably closed in the current spec v1.5 / test plan v1.3 / plan v1.3. However, the `DC-` row introduced to close finding 16 re-opened the exact class of finding 15: the R5 baseline does not cover a row the change itself adds, so the delivered register is not green (`AC`/`DC`, `TC`/`DC`, `DM`/`DC`). Together with the un-dispositioned `DEC-0054` width conflict, `ac_quality`, `spec_completeness` and `cross_artifact_consistency` fail. Delivery remains blocked; escalate per the iteration cap.
