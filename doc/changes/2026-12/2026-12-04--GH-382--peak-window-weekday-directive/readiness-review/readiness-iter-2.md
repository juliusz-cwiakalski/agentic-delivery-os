# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-382
Date: 2026-12-05
Pause Required: no

Artifact set reviewed in full: `chg-GH-382-spec.md` v1.4, `chg-GH-382-test-plan.md` v1.3 (39 cases), `chg-GH-382-plan.yaml` v1.3 (8 phases), `chg-GH-382-pm-notes.yaml`, `readiness-review/readiness-iter-1.md`, and the untracked `TDR-0086` read from disk.

Headline: every iteration-1 finding is closed except RR1-03, which is partially closed (its residue is RR2-03 below). Attacking fresh found three defects the first pass missed, all in the test plan and all against the delivered code: two Critical cases cannot pass as written (TC-WDAY-005, TC-WDAY-013), and one export-pin clause cannot be satisfied (TC-WDAY-033/034). None needs a human decision; all are fixed in one `test_planning` pass plus one DM-7 sentence in the spec.

Facet convention (as iteration 1): a facet is FAIL when a blocking finding lands on it; a PASS facet may carry advisories, and none of them gates this verdict.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 2 blocking, 1 material, 5 minor, 5 nits; all new this iteration. No finding is persistent.

## What I checked and how

- Read all four change artifacts and TDR-0086 end to end. The tracker is not reachable from this session, so the ticket text is the brief's.
- Re-checked code truth for each RR1 finding at the lines the artifacts cite: `peak.ts`, `peak-rules.ts`, `validate.ts`, `daemon-peak-pause.ts`, `app/dispatch.ts:1711`, `contracts/provider.ts`, `catalog.ts`, `chain.ts`, `conditions.ts`, `parks.ts`, `schema.ts`, `resolver.ts`, `.jaiship/config.yaml`, `.dependency-cruiser.cjs`, the boundary fixtures, both contract inventories and their collectors, the content-inventory allowance rows, the evidence fixtures and every reader of the allowlist, `provider-policy-adoption-reference.test.ts`, `provider-policy-adoption.test.ts`, `provider-evidence-bounds.test.ts`, the two hermetic scans, and the GH-374 block of `doc-conformance.test.ts`.
- Executed the delivered code through a read-only scratch probe under `tmp/tmpdir` (deleted afterwards): the composed profile failure shape, and `evaluatePeakWindow` at the TC-WDAY-005 boundary instants.
- Ran, read-only: `bun test tests/checks/decision-record.test.ts tests/checks/doc-conformance.test.ts` (85 pass, with the edited TDR-0086 on disk), `jaiship plan validate GH-382` (`valid`, `readyForDevelopment=true`), `jaiship lint plan GH-382` and `jaiship lint GH-382` (both valid). The working tree was unchanged afterwards.
- Not done: no simulated delivery and no full battery. Phase greenness was assessed statically from each phase's edit against the suites its Verify lines and the tree pin.
- Settled rulings were not re-litigated (`days` over `weekdaysOnly`, both shapes, eligibility pinned, the retained 01:00-04:00Z window, the ten-claim re-pin).

Verified in the artifacts' favour this iteration:

- **Phase greenness.** No suite outside a phase's declared scope reddens on that phase's edit: no delivered suite pins the two window types' member set, the provider barrel's names, or a `peak-window` evidence object by equality (the goldens carry budget parks only); `credential-compatibility` skips fixtures without a golden row; `driftFindings` and the origin assertions accept `peak.days[]` because the resolver records `origins[path[index]]` in the same form the pin's `declaredLeafPaths` emits.
- **Documentation readers.** Every suite that reads a phase-7 page is on phase 7's Verify lines; the fourteen/seventeen and daily-policy phrases exist only on pages phases 7 and 8 declare.
- **Committed-policy readers.** The only weekend instants in the tree are in `TC-POL-CFG-009`'s table, as the plan says.
- **Truth-table re-pin.** Four required phrases encode the daily policy (2652, 2653, 2658, 2659); the plan replaces three and re-pins the fourth; 12 minus 2 is 10; the provider-profiles sentence the GH-374 row requires is one the plan keeps verbatim.

## Closure of iteration-1 findings

| ID | Status | Evidence |
|---|---|---|
| RR1-01 | Closed | Path is `peakWindows.windows[<index>].days` in spec F-4, Flow 3, DM-7, DEC-9, §16, AC-F4-2; test plan §2, §3.1, §3.2, TC-WDAY-018; plan phase 3 WHAT LANDS and exit criteria now agree. Code: `validate.ts:895-899` forwards `peakWindows.failure.field` unprefixed. Executed: `{"code":"provider.profile.invalid","detail":"peakWindows.windows[1].endSecondsOfDay must be after start","field":"peakWindows.windows[1].endSecondsOfDay"}`. The suite's `expectRefusal` asserts the same unprefixed form. No `profiles.<name>` path remains outside historical records. Residue: the remediation added a false explanatory clause (RR2-04). |
| RR1-02 | Closed | Spec F-2, Flow 2, Appendix C (3'/4' and the worked example), AC-F2-3 scoped to a single-window profile; test plan TC-WDAY-007 steps 3-5, TC-WDAY-024 arm 5, M-27; plan phase 2 states the continue rule in WHAT LANDS and exit criteria; TDR-0086 DEC-1 carries it. |
| RR1-03 | Partially closed | Cardinality three is consistent across pm-notes, plan phases 1/2/3/6, N14 and trigger 17, and it matches the code (the `peak.ts` allowance row at `content-inventory.test.ts:3041`; the provider barrel at `provider/index.ts:98-110`). The test plan still says both JSON inventories gain all three names, which the inventory suites make impossible: carried as RR2-03. |
| RR1-04 | Closed | Test plan cites spec 1.4; GAP-T1, TC-WDAY-039 preconditions, §7.3 ordering note and §8.2 follow the 1.3 author split; the checked-set sentence names all eight closed pages. |
| RR1-05 | Closed | Spec §12 and test plan §8.2 state that `app/dispatch.ts` composes `observeDispatchPeak` (verified at line 1711). |
| RR1-06 | Closed | TDR-0086 C-4 states the layered split; execution step 3 gives the pinned pages to the delivery role; the DEC list is DEC-1..DEC-6; `decision-record` and `doc-conformance` pass with the edited record; spec §15 records the C-4 reading. |
| RR1-07 | Closed | Plan tripwires name the 286-287 pair (verified), the hand-copied allowlist at `credential-vocabulary-invariants.test.ts:18-33` (verified; phase 4 imports the constant), and `isClosed` at 1022-1034 (verified; TC-WDAY-025 step 8, M-28); `provider-hermetic.test.ts` is on the second Verify line of phases 7 and 8. |
| RR1-08 | Closed | TC-WDAY-008 has four steps; TC-WDAY-034 step 3 scans newly coined identifiers only; TC-WDAY-009 and spec NFR-7 attribute the 3/3 budget to `peakWindowEndInstantMs` per call, as `peak.ts:118-120` documents it. |
| RR1-09 | Closed | F-7 states declared-order first-open and limits "separate episodes"; `doc/00-index.md` and `doc/spec/nonfunctional.md` are in the spec's conditional lists and in plan phases 7 and 8; the plan's shared-path list recounts to 15. The pm-notes' dated 14-path entry stands as history. Residue: one test-plan phrase (RR2-08). |

No iteration-1 finding is withdrawn.

## Findings

1. [critical, blocking] test_traceability, cross_artifact_consistency, system_spec_consistency — test plan TC-WDAY-005 steps 1 and 3 (preconditions, lines 427-428; steps, line 434), §6 row "Non-UTC civil-weekday boundary" (line 1625), TC-WDAY-006 precondition row 4 (line 464); plan phase 2 exit criteria (line 685)
   Gap: the pre-midnight instants are 23:59:59 local, which is second-of-day 86399. The specified whole-day window `[0, 86399)` is half-open, so that instant reads clear whatever the day verdict is (`peak.ts:167`; executed: `{"status":"clear"}`), and no valid window covers second 86399 because both parsers cap `endSecondsOfDay` at 86399 (`validate.ts:105`, `peak-rules.ts:102`). "Assert parked then clear" is therefore red on a correct build, on the Critical case that carries AC-F2-1. The only literal ways to green it are an undeclarable `endSecondsOfDay: 86400` window or a change to the half-open interval, which F-6, AC-F6-2 and NG-8 forbid.
   Suggested remediation target phase: test_planning
   Suggested fix: move each pre-midnight instant one second earlier (Tokyo `2026-06-01T14:59:58Z` = 23:59:58 JST; Honolulu `2026-06-02T09:59:58Z` = 23:59:58 HST; executed: parks with `waitSeconds` 1) in TC-WDAY-005, the §6 row and the TC-WDAY-006 oracle rows, and describe the straddle as two seconds wide; or keep the one-second straddle with both instants inside a window that ends before 23:59:59.

2. [critical, blocking] test_traceability, cross_artifact_consistency — test plan TC-WDAY-013 preconditions 2-3 and steps 2, 3, 5 (lines 710-711, 717-720); §7.2 M-21 (line 1703)
   Gap: entry A `["mon".."fri"]` and entry B `["sat","sun"]` are disjoint, so no instant makes both entries park: the chain park's `contributing` list holds parked entries only (`chain.ts:169-174`). On a weekday only A contributes, which makes step 5 false for the reversed order (the winner is still A, now declared second); on a weekend only B contributes, which makes step 2 false. With one contributor, last-writer, union and intersection all equal A's set, so M-21 reddens nothing and the case cannot prove the "first contributing" half of AC-F3-3 and DM-4. By the plan's own §7.2 rule that is a coverage gap, not a control.
   Suggested remediation target phase: test_planning
   Suggested fix: give the two entries overlapping-unequal day sets that both govern the chosen instant (for example A `["mon","tue","wed"]`, B `["wed","thu","fri"]`, resolved on a Wednesday inside the interval), so union, intersection and each declared set differ; keep the reversed-order arm and step 3.

3. [major, material] cross_artifact_consistency, plan_coverage — test plan TC-WDAY-033 step 6 (line 1398), TC-WDAY-034 step 4 (line 1431), §3.1 derived list (line 170), §3.3 NFR-6 row (line 211), §6 "Provider contract inventory" row (line 1632), M-24 (line 1706); plan trigger 17 (line 416) and header RR1-03
   Gap: both JSON inventories pin `packages/core/src/contracts/*.ts` only (`port-contract-inventory.test.ts` reads `CONTRACTS_DIR`; `provider-contract.test.ts` reads `contracts/provider.ts`). `peakDayGoverns` and `parsePeakDays` live in `provider/peak.ts` and register in the `peak.ts` allowance row and the provider barrel, exactly as plan phases 1 and 2 state. "Each inventory gains exactly three" cannot hold: writing it reddens TC-PORT-001 and TC-PROV-001 in both directions, and trigger 17's "a sanctioned name missing from the export inventories" then reads as a stop on a correct tree.
   Suggested remediation target phase: test_planning (wording in delivery_planning)
   Suggested fix: state one name (`PROVIDER_PEAK_DAYS`) in both inventories and the contracts barrel, and two names in the `peak.ts` allowance row and the provider barrel; reword trigger 17 to "missing from the inventory that pins its module or from the executable-export allowance".

4. [minor] cross_artifact_consistency, system_spec_consistency — spec DM-7 (line 261, last clause); test plan §2 parser row (line 116), §3.2 DM-7 row (line 196), TC-WDAY-018 precondition (line 883), §8.3 record (line 1815)
   Gap: "the profile name is carried separately by the failure's profile argument" is false. `profileInvalid(detail, field)` receives the parser's field path as its second argument and nothing else on this branch (`validate.ts:746-753`, 895-899); the composed failure has exactly `code`, `detail` and `field`, and the profile name is in none of them (executed). Plan phase 3 and TC-WDAY-018 step 2 say the opposite, correctly, so the case's precondition contradicts its own assertion. Left as is, `@doc-syncer` can carry the false statement into `feature-provider-profiles.md`.
   Suggested remediation target phase: specification (mirrors in test_planning)
   Suggested fix: replace the clause with "the failure does not name the profile, a pre-existing diagnostic gap this change does not touch" and align the three test-plan mirrors.

5. [minor] test_traceability — test plan TC-WDAY-037 step 4; plan phase 6 WHAT LANDS
   Gap: "gained no `days`, weekday, or `peak` reference" cannot be an absolute assertion: `profile.ts` already contains "peak" at lines 127 and 433 (comments), and "gained no" is a diff-shaped assertion that §1.2 excludes.
   Suggested remediation target phase: test_planning
   Suggested fix: assert that `profile.ts` contains no `days` or `weekday` token and imports nothing from `./peak.js`.

6. [minor] test_traceability — test plan TC-WDAY-009 precondition 4 (line 574)
   Gap: the baseline "measured with the day member absent" is, at the non-governed instant (which lies inside the interval), a park with at least one transition lookup, so "the transition delta is exactly 0" cannot be taken against it. Only the clear-reading baseline fits the Expected Outcome.
   Suggested remediation target phase: test_planning
   Suggested fix: define that arm's baseline as the clear reading (one offset probe, zero lookups) and state the assertions as absolute counts.

7. [minor] plan_doc_update_coverage, spec_completeness — spec §7.1, §16, §22; plan phases 7 and 8
   Gap: `doc/spec/features/feature-resident-daemon.md:389-393` states the window-open rule (declared zone's clock, buffer included) with no day dimension. The PM's intake note names "the dispatch-engine/resident-daemon park descriptions" in the impact set, but the page is in neither the delivery write nor the documentation-phase declaration, so `@doc-syncer` must leave it stale or stop on the scope trigger.
   Suggested remediation target phase: specification, delivery_planning
   Suggested fix: add the page to the documentation-phase residual (spec §22, plan phase 8).

8. [minor] cross_artifact_consistency — test plan TC-WDAY-021 step 4 (line 991) and Expected Outcome (line 996)
   Gap: "two distinct rules with separate episodes" and "evaluated independently" describe the overlapping-unequal pair, for which F-7 at 1.4 says the opposite: windows that can be open at the same instant do not produce separate episodes, and the first open one governs.
   Suggested remediation target phase: test_planning
   Suggested fix: reword to "two distinct rules; where both govern an instant the first open one governs".

9. [nit] test plan §9 revision log (lines 1824-1828)
   Gap: the log has rows 1.0, 1.1 and 1.3; the 1.2 row that §10 and the pm-notes cite is missing.
   Suggested remediation target phase: test_planning
   Suggested fix: restore the 1.2 row.

10. [nit] decision_capture — TDR-0086 front matter (lines 7 and 39)
    Gap: the `@doc-syncer` performer note labels the residual "phase 7" (lifecycle numbering) where the plan numbers it phase 8 and the coder's write phase 7; `last_updated` is still 2026-12-04 after the 2026-12-05 edit.
    Suggested remediation target phase: specification (PM edit before phase 1 commits the record)
    Suggested fix: say "the `system_spec_update` phase" and set `last_updated`.

11. [nit] test_traceability — test plan TC-WDAY-035 precondition 3; TC-WDAY-016 step 1
    Gap: "a throwing `globalThis.fetch`" trips the provider-hermetic scan if written literally (plan N3's `spyOn(globalThis, "fetch")` is the compliant form). The `parseAndValidateProviderConfiguration` alternative in TC-WDAY-016 step 1 applies no schema, so `config.value.invalid` is observable there only through `resolveConfig` (`resolver.ts:265`, 428).
    Suggested remediation target phase: test_planning
    Suggested fix: name the spy form and `resolveConfig` as the two seams.

12. [nit] spec_completeness — spec Appendix C worked example (line 536)
    Gap: "B is non-governed or closed" at Saturday 11:00Z: B governs Saturday and is closed by the clock.
    Suggested remediation target phase: specification
    Suggested fix: write "B governs and is closed".

13. [nit] plan_coverage — plan phase 3 exit criteria (line 845) against phase 1 WHAT LANDS
    Gap: phase 3 says both parsers import the vocabulary constant "from `./peak.js`"; phase 1 says from `#contracts`. A parser that delegates the whole rule to `parsePeakDays` also need not import the constant, which an unused-import lint would reject.
    Suggested remediation target phase: delivery_planning
    Suggested fix: state that the constant comes from `#contracts`, the validator from `./peak.js`, and where the parsers use the constant (for example the refusal detail).

## Decision routing

All findings are `change` decisions: wording in the spec, the test plan and the plan. No `system` or precedent-setting decision surfaced, and no human input is needed.

## What would flip this to READY

1. RR2-01, RR2-02 and RR2-03 resolved in the test plan, with trigger 17 reworded in the plan.
2. RR2-04 corrected in DM-7.

The other minor findings and nits can ride the same revision pass and do not gate on their own. Re-run the gate as iteration 3 after the artifacts change. This is the second iteration; if a blocking gap persists at the third, escalate to the human rather than looping.
