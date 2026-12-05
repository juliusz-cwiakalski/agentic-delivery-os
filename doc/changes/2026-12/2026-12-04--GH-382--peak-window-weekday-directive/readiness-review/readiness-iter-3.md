# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-382
Date: 2026-12-05
Pause Required: no

Artifact set reviewed in full: `chg-GH-382-spec.md` v1.5, `chg-GH-382-test-plan.md` v1.4 (39 cases), `chg-GH-382-plan.yaml` v1.4 (8 phases), `chg-GH-382-pm-notes.yaml`, `readiness-review/readiness-iter-1.md`, `readiness-review/readiness-iter-2.md`, and the untracked `TDR-0086` read from disk. The source ticket was reached read-only through `gh` (body and all four comments), which iterations 1 and 2 could not do; the ticket text is no longer the brief's rendering but the tracker's.

Headline: all thirteen iteration-2 findings are closed against the text and, wherever the finding was about code truth, against the code (two carry minor wording residues). The final attack found no blocking gap. It found one wrong expected literal in a Critical case (TC-WDAY-029: the default two-entry chain reports the paid entry as `shadowed`, never an empty `skipped` list). That literal is red on a correct build, but the correct value is pinned twice in the very suite the case extends and no code change can satisfy the literal, so it cannot fail a lifecycle gate and cannot ship wrong behaviour: material, not blocking. The set is deliverable.

Facet convention (as iterations 1 and 2): a facet is FAIL when a blocking finding lands on it; a PASS facet may carry advisories.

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

Counts: 0 blocking; 1 material (non-blocking), 3 minor, 4 nits. All are new or residues of RR2-06 and RR2-07. No finding is persistent, and no iteration-1 or iteration-2 finding is withdrawn.

## What I checked and how

- Read all four change artifacts, both prior records and TDR-0086 end to end.
- Executed the delivered code through a read-only scratch probe under `tmp/tmpdir` (deleted afterwards): `evaluatePeakWindow` at the TC-WDAY-005 instants, TC-WDAY-010 step 4, the TC-WDAY-009 baseline probe counts, and the Appendix A weekday arithmetic for every date the artifacts name.
- Re-read the code behind each RR2 finding: `peak.ts`, `daemon-peak-pause.ts`, `validate.ts`, `peak-rules.ts`, `chain.ts`, `engine.ts`, the CLI resolve command, both contract inventory suites and their collectors, the `content-inventory` allowance rows, the provider and contracts barrels, `catalog.ts`, `schema.ts`, `resolver.ts`, `config-source.ts`, the policy pin's `isClosed` helper and `TC-POL-CFG-009`, `TC-POL-NOM-002`, the committed policy, and the boundary rule and fixtures.
- Swept for tripwires the earlier passes may have missed: every exact 14/17 count pin in the tree, every exact zone-probe count pin, every reader of the two allowlists, every `doc/**` page that states the window rule or the daily policy, the prior-namespace line scanner, the fixtures that enumerate the provider config directory, and GH-435's plan v1.8 for the shared-path count.
- Ran, read-only: `bun test` over `decision-record`, `doc-conformance`, `port-contract-inventory`, `provider-contract`, `provider-peak-rules-schema` (133 pass) and over `provider-peak-zone`, `provider-peak-window`, `provider-zone-refusal`, `provider-composition-absence`, `provider-chain-resolution` (56 pass); `jaiship plan validate GH-382` (`valid`, `readyForDevelopment=true`); `jaiship lint plan GH-382` and `jaiship lint GH-382` (valid, conforms); `bash scripts/lint-commit-range.sh --base origin/main-tools` (`PASS`, 16 commits, 0 offending); `gh issue view 382`. Of the 118 paths the plan names, every one exists except the seven it declares new and the operator overlay. The working tree was unchanged afterwards.
- Not done: no simulated delivery and no full battery. Phase greenness was assessed statically from each phase's edit against the suites its Verify lines and the tree pin.

Verified in the artifacts' favour this iteration:

- **Ticket trace, against the tracker.** Every acceptance criterion, the CEO-D-117 added criterion (committed windows corrected and pinned by a fixture; the eligibility rule decided and pinned) and the 2026-11-27 vocabulary amendment map to spec items (§17 trace, DEC-4, §5.2, NFR-6). The 2026-12-04 surface check excludes the lifecycle core and prompts, which NG-6 and plan trigger 11 hold; none of this change's files is in GH-435's declared surface.
- **Probe budget.** The only exact zone-probe pins in the tree are on `peakWindowEndInstantMs` called directly (`provider-peak-zone.test.ts:223, 234, 347`) and the unknown-zone zero-probe refusal (`provider-zone-refusal.test.ts:90`). No delivered suite pins an evaluation's total, so both predicate shapes NFR-7 allows stay green unedited.
- **Allowlist surface.** Every fourteen and seventeen count pin is in a suite phase 4 declares or runs; no unlisted reader exists.
- **Documentation sweep.** Beyond the resident-daemon page (now declared in phase 8), no other `doc/**` page states the window-open rule or the daily committed policy; the pages that only mention `peakWindows` or the `peak-window` cause defer to the peak-pausing page and are not stale.
- **Composed shapes.** A weekday chain park emits both `provider.chain.exhausted` and `provider.peak.parked` (TC-WDAY-028 step 2 is satisfiable); at weekday 05:00Z the corrected policy makes `delivery` ineligible and `paid` eligible (TC-WDAY-028 step 5); the production composer enables the project-local overlay outside CI (TC-WDAY-030's seam exists).
- **Phase order and commit hygiene.** The ledger still accounts for 28 ACs and 39 cases; the eight intended commit subjects are conventional and under the length limit; the sixteen lifecycle commits already on the branch pass the supplementary commit-range gate (`PASS`, 0 offending), so Appendix E item 13 starts from a clean range.

## Closure of iteration-2 findings

| ID | Status | Evidence |
|---|---|---|
| RR2-01 | Closed | TC-WDAY-005 preconditions (lines 427-429), step 1, the §6 row (1629), the TC-WDAY-006 oracle rows and M-30 all use 23:59:58 local. Code: both parsers cap `endSecondsOfDay` at 86399 (`validate.ts:105`, `peak-rules.ts:102`). Executed: the Tokyo and Honolulu pre-midnight instants are second-of-day 86398 and park inside `[0, 86399)` with `waitSeconds` 1; the old 23:59:59 instant is 86399 and reads clear. TC-WDAY-010 step 4 holds by the same run (86399 clear, 86398 parked). |
| RR2-02 | Closed | TC-WDAY-013 preconditions 2-3 and steps 2, 3, 5; M-31. Executed: 2026-06-03 is a Wednesday (civil day 20607, index 2), which both `["mon","tue","wed"]` and `["wed","thu","fri"]` govern. Code: the chain park's `contributing` list is every enabled parked entry (`chain.ts:170-175`) and `mergedContributingEvidence` is first-writer per key (`chain.ts:64-76`), so both entries park at one instant and A's set, B's set, the union and the intersection are four distinguishable answers. |
| RR2-03 | Closed | TC-WDAY-033 step 6, TC-WDAY-034 step 4, §3.1, §3.3, §6, M-24 and §7.1 now state one name in the inventories and two in the allowance row and barrel. Code: `port-contract-inventory.test.ts` reads `CONTRACTS_DIR` (`packages/core/src/contracts`, `index.ts` re-exports included) and `provider-contract.test.ts` reads `contracts/provider.ts` (83 names), so each gains only `PROVIDER_PEAK_DAYS`; both collectors count exported type aliases, so no token type may be exported. `EXECUTABLE_ALLOWANCES` has a `core/src/contracts/provider.ts` row (line 2936) and a `core/src/provider/peak.ts` row (line 3041); the provider barrel re-exports the peak helpers at lines 98-110. Plan phases 1, 2, 3 and 6, N14 and trigger 18 agree. |
| RR2-04 | Closed | DM-7 now states the composed failure is `{code, detail, field?}` and that the field is `peakWindows.windows[<index>].days`. Code: `profileInvalid(detail, field?)` builds exactly that (`validate.ts:746-753`) and is called with the parser's unprefixed field (`validate.ts:895-899`). Test plan §2, §3.2, TC-WDAY-018 and §8.3 carry the same statement. |
| RR2-05 | Closed | TC-WDAY-037 step 4 asserts on code identifiers only; plan phase 6 quotes the same form. |
| RR2-06 | Closed, residue RR3-02 | TC-WDAY-009 precondition 4 and step 2 use the clear-reading baseline and absolute counts. Step 5's parenthetical still reads as a delta. |
| RR2-07 | Closed, residue RR3-04 | Spec §7.1, §16, §22 and Appendix E item 11 name `feature-resident-daemon.md`; plan phase 8 declares it in `scope.files`, in the DOC-UPDATE DECLARATION and in trigger 16. The page states the open rule with no day dimension at lines 389-393, as the finding said. The test plan's own residual-page lists were not updated. |
| RR2-08 | Closed | TC-WDAY-021 step 4 and Expected Outcome state declared-order first-open. |
| RR2-09 | Closed | §9 carries the 1.2 row (line 1844). |
| RR2-10 | Closed | TDR-0086 `last_updated: 2026-12-05`; the performers note says "documentation phase" with no phase number. |
| RR2-11 | Closed | TC-WDAY-035 names `spyOn(globalThis, "fetch")`; TC-WDAY-016 step 1 names `resolveConfig`. Code: the only `config.value.invalid` sites are the layer path (`resolver.ts:265`) and the final path (`resolver.ts:428`). |
| RR2-12 | Closed | Appendix C worked example: "B governs and is closed by the clock". |
| RR2-13 | Closed | Plan phase 3: the constant from `#contracts`, the validator from `./peak.js`, each parser reading the constant in its refusal detail; phase 2 states the same import. |

## Findings

1. [major, material, non-blocking] test_traceability — test-plan#TC-WDAY-029 steps 1 and 2 (lines 1268-1269), precondition line 1262
   Gap: "with an empty `skipped` list" is false for the default two-entry chain. `resolveProviderChain` builds `skipped` from every entry other than the selected one (`chain.ts:149-153`) through `skipReason`, which returns `shadowed` for a clear entry that was not selected (`chain.ts:94-105`); the engine and the CLI pass it through unchanged (`engine.ts:794, 807`; `cli/src/commands/provider.ts:438`). At Saturday or Sunday 07:00Z a correct build reports `[{ providerName: "deepseek", reason: "shadowed" }]`. The suite this case extends pins that shape for exactly this outcome (`provider-policy-adoption.test.ts:349` and `1117`); its only empty-`skipped` arm is the single-entry `subscription-only` chain (line 376). Both steps are therefore red on a correct build. Not blocking: the coder's own phase-5 Verify reddens before any commit, the correct value is determined by the delivered pins, and no code change can empty the list without reddening TC-POL-CFG-002 and TC-POL-SIM-004. It differs from RR2-01 and RR2-02, where the fixture design itself was wrong.
   Suggested remediation target phase: test_planning
   Suggested fix: in steps 1 and 2 assert `skipped` equals `[{ providerName: "deepseek", reason: "shadowed" }]` (the paid entry is shadowed, not selected), which also carries step 4. Do not move the arm to `subscription-only`: that drops the default chain AC-F5-3 names.

2. [minor] test_traceability — test-plan#TC-WDAY-009 step 5 (line 582) against step 2 (line 579)
   Gap: step 2 asserts absolute counts; step 5 still says "the same delta shape (offset `0` or `1`, transitions `0`)". Executed: `peakWindowOpenAt`'s not-open reading on a counting port bound to a non-UTC zone costs exactly one offset probe as delivered, so the parenthetical is a delta. Read as an absolute count it is red for the delta-1 predicate NFR-7 allows (two probes) and vacuous for a `UTC` window (zero probes).
   Suggested remediation target phase: test_planning
   Suggested fix: "absolute 1 or 2 offset probes on a non-UTC window through the counting port, 0 transition lookups".

3. [minor] test_traceability — test-plan#TC-WDAY-030 step 4 (line 1304)
   Gap: a narrowed overlay cannot change the Sunday 07:00Z answer on the default chain. `zai-coding-plan` is first and clear on a Sunday, and the paid entry is shadowed whether or not its window is narrowed; the operator's overlay narrows `deepseek` (ticket, 2026-12-04 comment). The anti-vacuity control is right in intent but unsatisfiable as worded.
   Suggested remediation target phase: test_planning
   Suggested fix: use an overlay that changes the answer (for example a `zai-coding-plan` peak without `days`, which parks the chain on a Sunday) or compare decision facts at a weekday instant.

4. [minor] cross_artifact_consistency — test-plan#front matter (line 45), §2 (line 107), GAP-T1 (line 98), TC-WDAY-039 preconditions (line 1593), §7.3 ordering note (line 1770)
   Gap: these still cite spec revision 1.4 and list two documentation-phase residual pages (the dispatch-engine page and the glossary). Spec 1.5 and plan phase 8 carry three plus the conditional `nonfunctional.md`. No behaviour is affected; the plan owns the phase boundary.
   Suggested remediation target phase: test_planning
   Suggested fix: re-align the five sentences to spec 1.5.

5. [nit] plan_coverage — plan#trigger 19 (line 476)
   Gap: the parenthetical names "both export inventories" among the sixteen shared paths. Against GH-435's plan v1.8 only `tests/fixtures/ports/v1-contract-inventory.json` is shared, and `tests/behaviour/provider-policy-adoption.test.ts` is shared but unlisted there. The header's own list (lines 259-266) is right, and both sum to sixteen: eleven exact files plus five pages under GH-435's `doc/spec/features` folder.
   Suggested remediation target phase: delivery_planning
   Suggested fix: copy the header's list into the trigger's parenthetical.

6. [nit] test_traceability — test-plan#TC-WDAY-035 step 2 (line 1466)
   Gap: "no second literal list of the seven tokens exists in the tree" cannot be a tree-wide scan: the plan's own fixtures carry literal day lists (TC-WDAY-023's explicit all-seven window, the directive fixture, the committed policy, `defaults.ts`).
   Suggested remediation target phase: test_planning
   Suggested fix: scope the scan to `packages/core/src` outside `contracts/provider.ts`.

7. [nit] decision_capture — test-plan#TC-WDAY-023 step 4 (line 1059), TC-WDAY-031 step 2; spec#F-7
   Gap: both cases assert that a declared list is canonicalised in the parsed value. The spec defines the normalised set and the evidence render but has no sentence placing canonicalisation at the parser; the reading lives only in plan N5 and the findings note T-7.
   Suggested remediation target phase: specification
   Suggested fix: one sentence in F-7 stating that a declared list is canonicalised by the parser and an absent one is never materialised.

8. [nit] plan_coverage — plan#phases 7 and 8 Verify (lines 1475-1482, 1592-1596)
   Gap: both phases edit `doc/**`, but neither Verify line runs `tests/checks/forbidden-literals.test.ts`, whose `userFacingDocs` scope scans `doc`. It runs only in phase 6 (line 1302), so a branding literal in a rewritten paragraph would surface only at lifecycle phase 9.
   Suggested remediation target phase: delivery_planning
   Suggested fix: add the suite to both Verify lines.

## Decision routing

All findings are `change` decisions: wording in the test plan, the plan and (one sentence) the spec. No `system` or precedent-setting decision surfaced. The eligibility rule is settled (TDR-0086 DEC-3, DEC-4, §5.2); its owner acceptance belongs to the pull-request review and is not a pause for this gate.

## What would change this verdict

1. RR3-01 resolved by weakening: moving the arm to `subscription-only`, or asserting nothing about `skipped`, instead of asserting the delivered shape.
2. Any change to the artifacts beyond the RR3-01 literal and the wording fixes of RR3-02 to RR3-08. The PM may apply those before `/run-plan`, or the coder may apply RR3-01 at phase 5 as a recorded deviation, without a fourth iteration; the `@reviewer` should read a test asserting the `shadowed` paid entry as TC-WDAY-029 step 1 satisfied.
3. A delivery-time report that contradicts a code fact this record relies on: the `shadowed` skip reason on the selected branch, the first-writer evidence merge, the 86399 cap in both parsers, or the inventory read paths.

This is the third iteration and the verdict is READY; no escalation is needed.
