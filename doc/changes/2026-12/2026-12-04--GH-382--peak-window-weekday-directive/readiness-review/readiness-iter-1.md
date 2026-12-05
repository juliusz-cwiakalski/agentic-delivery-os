# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-382
Date: 2026-12-05
Pause Required: no

Artifact set reviewed in full: `chg-GH-382-spec.md` v1.3 (F-1..F-7, DEC-1..DEC-11, NFR-1..NFR-10, DM-1..DM-8, RSK-1..RSK-10, 28 ACs), `chg-GH-382-test-plan.md` v1.2 (39 cases), `chg-GH-382-plan.yaml` v1.2 (8 phases, all `kind: delivery`), `chg-GH-382-pm-notes.yaml`, and the untracked `TDR-0086` read from disk. No prior readiness record exists.

Headline: the set is strongly evidenced and most of my attacks landed in its favour (verified below). One contradiction with the delivered code blocks: the profile-branch refusal path that the spec, the test plan and the plan all name is not the path the delivered parser produces, and the test case written against it is red on the delivered contract.

Facet convention: a facet is FAIL when a blocking finding lands on it; a PASS facet may carry advisories, and none of them gates this verdict.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 1 blocking, 2 material, 6 minor; all new this iteration.

## What I checked and how

- Read all four change artifacts and TDR-0086 end to end. The tracker is not reachable from this session, so the ticket text is the brief's.
- Checked every code and test citation the artifacts lean on against the tree: `peak.ts`, `daemon-peak-pause.ts`, `validate.ts`, `peak-rules.ts`, `catalog.ts`, `defaults.ts`, `resolver.ts`, `schema.ts`, `chain.ts`, `conditions.ts`, `parks.ts`, the contracts, `.jaiship/config.yaml`, `.dependency-cruiser.cjs`, and the boundary, hermetic, evidence, policy-pin, conformance, inventory and changeset suites. Every line number the plan cites resolves to what the plan says it is.
- Executed the delivered parser through a read-only scratch probe under `tmp/tmpdir` to observe the composed profile failure field, and re-derived the weekday arithmetic (2026-06-01 is a Monday; 1969-12-29 is day number -3, a Monday; the Tokyo and Honolulu pairs straddle local midnight one second apart).
- Ran, read-only: `bun test tests/checks/decision-record.test.ts tests/checks/doc-conformance.test.ts` (85 pass, with TDR-0086 on disk), `jaiship plan validate GH-382` (`verdict=valid`, `readyForDevelopment=true`), `jaiship lint plan GH-382` and `jaiship lint GH-382` (both valid). The working tree was unchanged afterwards.
- Not done: no simulated delivery and no full battery. Whether each of the seven coder commits is green was assessed statically, from the tripwires each phase's edit flips.
- Settled rulings in the brief were not re-litigated: `days` over `weekdaysOnly`, both window shapes, eligibility pinned, the retained 01:00-04:00Z profile window, and the conformance-table re-pin to exactly 10 all held up against the code and pages.

Verified in the artifacts' favour:

- **Ticket trace.** Every ticket acceptance criterion maps to spec ACs, and all 28 ACs map to at least one of the 39 cases. The operator-overlay half of AC-F5-7 is a declared boundary with a compensating case.
- **Shipped-default equality.** `provider-chain-resolution.test.ts:40-45` is the exact four-field pin the plan names, owned by phase 5.
- **14/17 evidence counts.** The eight reading suites, three evidence fixtures and two inventories are all real pin sites; the maximal evidence fixture is 354 and 484 bytes, so the `days` growth is nowhere near 1024.
- **Committed-policy pin.** `EXPECTED_ENTRIES` (159), `DELIVERY_WINDOWS` (226), `PAID_WINDOWS` (248), `peak:deepseek` (493), `peak-narrowed` (1374), `TC-POL-CFG-009` (1036) and `TC-POL-NOM-002` (1527) are where the plan says. The no-paid-escalation rule (`chain.ts:110-137`) does keep the `TC-POL-SIM-005` peak arm green. The weekend instants on the committed policy exist only in the named pin; the other committed-policy readers evaluate on Thursday, Friday and Tuesday instants I checked.
- **Boundary matrix.** `.dependency-cruiser.cjs:132-141` is a file-level `pathNot`; the registry and both fixtures are as cited; `boundaries.test.ts` does need its local rule type widened, as the test plan says.
- **Conformance rows.** The guide's four daily-policy phrases (2652, 2653, 2658, 2659), the stale and retired entries (2666, 2734-2735), the eight-page set (2715-2724), the count assertion (2826), both-directions arms (2836-2861) and delta test (2863-2869) are as cited; 12 retired claims minus the two now-true ones is exactly 10. The plan's warning that `pauses only 04:00–10:00` must stay retired is correct and load-bearing.
- **Changeset.** The five fixed packages at `minor` with `@delivery-os/testkit` absent matches `.changeset/config.json` and the additivity suite; it rides with phase 1.
- **Phase order.** The day gate is inert for every delivered day-less window after phase 2, no golden embeds a peak-window evidence object, and the documentation gap is green on both sides. The hermetic constraints on the child-process case match `provider-hermetic.test.ts` and `peak-pause-hermetic.test.ts`.

## Findings

| ID | Severity | Facet | Artifact | Gap | One-line remediation | Reopen |
|---|---|---|---|---|---|---|
| RR1-01 | blocking | cross_artifact_consistency, system_spec_consistency, ac_quality, spec_completeness, test_traceability | spec F-4, Flow 3, DM-7, DEC-9, section 16, AC-F4-2; test plan TC-WDAY-018, 3.1, 3.2; plan phase 3 "WHAT LANDS" | The profile-branch refusal field is claimed as `profiles.<name>.peakWindows.windows[<i>].days`; the delivered path on both the parser and the composed path is `peakWindows.windows[<i>].days`, so TC-WDAY-018 as written is red. | Re-pin the path to the delivered form in DEC-9, DM-7, AC-F4-2, F-4, Flow 3, section 16, TC-WDAY-018 and plan phase 3; or declare the profile prefix as an intended contract change with its re-pins. | specification, test_planning, delivery_planning |
| RR1-02 | material | test_traceability, cross_artifact_consistency | spec F-2, Flow 2, Appendix C; test plan TC-WDAY-006, 007, 021, 024, 7.2; plan phase 2 | Plan phase 2 requires a non-governed window to continue to the next window; the spec reads as an early `open: false`, and no case reddens an early return, so the weekday/weekend pair F-7 legitimises could never pause a weekend lane. | State the multi-window rule in F-2, Flow 2 and Appendix C, and add a `peakWindowOpenAt` arm (weekday window first, weekend window second, weekend instant opens) with a 7.2 mutation row. | specification, test_planning |
| RR1-03 | material | cross_artifact_consistency | test plan TC-WDAY-018 (expected outcome), TC-WDAY-033 step 5, TC-WDAY-034 step 4; plan phase 1 exit criteria, phase 3 conditional, N14, trigger 15 | Both parsers must apply one day-list rule, but sharing it needs a new export, which "exactly two exported symbols" forbids while plan phase 3 expects it; the natural implementation stops the lane. | Decide now: allow a third registered export and set the cardinality to three, or require two private copies with the 014/015 versus 018/019 pairs as the parity proof. | test_planning, delivery_planning |
| RR1-04 | minor | cross_artifact_consistency | test plan front matter, section 2, GAP-T1, TC-WDAY-039 preconditions, 7.3 ordering note, 8.2 | The test plan predates spec 1.3: it cites spec 1.2, puts the dispatch-engine page and the glossary in the coder's one-commit step (plan phase 8 and trigger 16 reserve them for `@doc-syncer`), and says only the parks guide is in the table's checked set. | Re-align the test plan to the 1.3 author split and correct the checked-set sentence. | test_planning |
| RR1-05 | minor | system_spec_consistency | spec section 12; test plan 8.2 | "No production composition mounts the lane watcher today" is false: `packages/core/src/app/dispatch.ts:1711` composes `observeDispatchPeak`, as `feature-dispatch-engine.md:80` states. | Correct the assumption in both artifacts; optionally add one composed weekend arm through `observeDispatchPeak`. | specification |
| RR1-06 | minor | decision_capture, cross_artifact_consistency | TDR-0086 front matter, C-4, DEC-1, Execution step 3; plan trigger 10 | The record assigns three pages to `@doc-syncer` that spec 1.3 gives to the coder, says "DEC-1 to DEC-4", and promises a field-named failure for malformed lists where the spec rules the non-list arm carries no field name; it must land unedited. | The PM aligns the execution notes before phase 1 commits the record, and the spec records its reading of C-4 for the non-list arm. | specification (reading); PM edit before delivery |
| RR1-07 | minor | plan_code_area_coverage | plan TRIPWIRES and phase 7 Verify; `provider-evidence-bounds.test.ts:287`; `credential-vocabulary-invariants.test.ts:18`; `provider-policy-adoption-reference.test.ts:1019-1034` | Three unlisted hazards: the `not.toHaveLength(15)` pin beside the named line 286, a hand-copied 14-field allowlist outside every phase's scope, and `isClosed` dropping `days`; phase 7's Verify also omits `provider-hermetic.test.ts`, which pins phrases on the rewritten guide. | Name line 287 (re-pin to 16), declare or import the hand copy, note `isClosed`, add `provider-hermetic` to phase 7's second Verify line. | delivery_planning |
| RR1-08 | minor | test_traceability | test plan TC-WDAY-008 step 5, TC-WDAY-034 step 3, TC-WDAY-009 step 4; spec NFR-7 | TC-WDAY-008 step 5 self-trips the hermetic scans if written with verbatim literals; TC-WDAY-034's word scan trips on pre-existing occurrences in touched files; the "3/3 per-call budget" belongs to `peakWindowEndInstantMs`, not to a full evaluation. | Drop TC-WDAY-008 step 5, scope TC-WDAY-034 to newly coined identifiers, and attribute the 3/3 budget to `peakWindowEndInstantMs`. | test_planning, specification |
| RR1-09 | minor | cross_artifact_consistency | spec F-7, 7.1, 16, 22; pm-notes (14 shared paths) versus plan (15) | F-7 says overlapping sets "produce separate episodes" while `peakWindowOpenAt` returns the first open window; the plan conditionally declares two pages the spec's write lists omit; the shared-path count differs. | Align the F-7 wording and the count, and add `doc/00-index.md` and `doc/spec/nonfunctional.md` to the spec's conditional write lists. | specification |

### RR1-01 evidence

- `packages/core/src/provider/validate.ts:895-899` passes `peakWindows.failure.field` through unprefixed: `profileInvalid(peakWindows.failure.detail, peakWindows.failure.field)`. `parseProfilePeakWindows` is called with its default field, so the field is `peakWindows.windows[<i>].<field>`.
- Executed through the composed `parseAndValidateProfileConfiguration` with a broken window 1: `{"code":"provider.profile.invalid","detail":"peakWindows.windows[1].timezone must be ...","field":"peakWindows.windows[1].timezone"}`. No profile name in either member.
- Fifteen delivered assertions in `tests/structure/provider-peak-rules-schema.test.ts` (lines 222 to 410) pin the unprefixed form through `parseProfileConfiguration`, and `provider-policy-adoption-reference.test.ts:1446` pins `peakWindows.graceSeconds`. TC-WDAY-018 is told to reuse that suite's `expectRefusal` helper, so the helper and the expected path contradict each other.
- The spec's own evidence E-6 describes the real prefixing ("prefixes the window index"); DEC-9's rationale ("matches the delivered parser prefixing") does not follow from it.
- Plan phase 3 disagrees with itself: "WHAT LANDS" (lines 665-669) asserts the composed path prefixes `profiles.` plus the name, while its exit criteria (lines 721-723) name `peakWindows.windows[i].days`.
- The provider-entry branch is correct: `entries.<name>.peak.days` is what `parseEntry` and `invalid()` produce, carried in `error.detail`.

Consequence: the coder either leaves phase 3 red, or prefixes every existing peak-window failure (an undeclared change to a delivered contract plus fifteen undeclared re-pins), or deviates from AC-F4-2 and fails review.

Note for the choice: the delivered path does not name the profile, which is a pre-existing diagnostic gap for all peak-window refusals. Fixing it is legitimate, but it is then a declared behaviour change in the spec, test plan and plan, not a wording correction.

### RR1-02 evidence

- Plan phase 2 (lines 509-515): "A non-governed window CONTINUES to the next window and never returns early, so a weekday window and a weekend window at the same hours are both honoured (F-7)."
- Spec F-2 (line 143): a non-governed window makes `peakWindowOpenAt` "return `open: false` with no window end". Flow 2 and Appendix C step 3 say the same. None mentions the remaining windows.
- `peakWindowOpenAt` iterates `rules.windows` (`daemon-peak-pause.ts:108-136`); a `return` on the first non-governed window would be a faithful reading of the spec and a silent behaviour loss.
- TC-WDAY-006 builds every row "with one window" (line 459); TC-WDAY-007 and TC-WDAY-024 are single-window; TC-WDAY-021 step 4 covers only the weekday case where both are open. Section 7.2 has no row for an early return.

### RR1-03 evidence

- `validate.ts:44-45` and `peak-rules.ts:30` share helpers only through exports. The precedent for exactly this need, `isZoneNameGrammar`, is exported from `peak.ts` and registered in the content-inventory allowance row (line 3042).
- TC-WDAY-034 step 4: "exactly two exported runtime symbols and no third"; plan phase 1 exit criteria: "one new public constant and its type, and no other name".
- Plan phase 3 (lines 678-680) expects the validator may be exported from `validate.ts` or `peak-rules.ts`. TC-WDAY-018's expected outcome asks for "shared semantics rather than duplicated wording".

## What would flip this to READY

1. RR1-01 resolved in all three artifacts, by matching the delivered path or by declaring the prefix as a change.
2. RR1-02 and RR1-03 resolved, or explicitly accepted by the PM with a recorded reason.

The six minor findings can ride the same revision pass and do not gate on their own. No human decision is needed for any of them. Re-run the gate as iteration 2 after the artifacts change.
