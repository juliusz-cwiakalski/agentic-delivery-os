# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-587
Date: 2026-12-26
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

## Artifact set and delta read
- `jaiship review rounds allowed GH-587 --reader pre-code-reader --round 2` -> `allowed=yes material_findings=2 large=yes ceiling=3 escalation=yes`, reason round 2 earned by a material finding.
- `jaiship context bundle GH-587 --for pre-code-reader --ref GH-587`: shape `phased`, flags `thin-coverage, contract, irreversible`, state `pre_code_read`, revision 6, bundle `sha256:da39c713cbc3e51cf015a652960add4a234dc4aa17aa0a8f2a1eaa15af033dc3`, sections `ticket, goal, facts, criteria, decisions, proofs, work, flags`, missing none, warning `words-per-criterion` 96.
- Sections read whole through `jaiship context get GH-587 --section <id> --role pre-code-reader` (goal, facts, criteria, decisions, proofs, work, flags, notes) because the offline bundle printed its header only.
- Delta since round 1 (contract revision 4): commits `cf69c1189` (rev 5, work set) and `7946177ac` (rev 6, revise --finding RFIND-01; capsule event sequence 37 allocating AC-05, AC-06, VFACT-10, DEC-06, PROOF-09, PROOF-10, PH-01-S03, PH-03, PH-03-S01). Only the contract and `events.jsonl` changed; no source file changed.
- `jaiship plan validate GH-587` -> `verdict=valid`, artifact `yaml:chg-GH-587-contract.yaml`, tier `full`, `readyForDevelopment=true`.
- Capsule events sequences 38 and 39 (`change.lint.v1` and `change.preflight.v1` gate outcomes at head `7946177ac`) list all gates pass with no failure.
- `jaiship review finding list GH-587` before round 2 writes: RFIND-01/02 raised material; RFIND-03..07 accepted non-material (not reopened).
- `jaiship brief change GH-587` at revision 6 reports active flags thin-coverage, contract, irreversible with add-ons unmet at this state (they are marked met by lifecycle position at delivery/gates, `packages/core/src/domain/change-brief.ts:425,437`), open items none, DEC-01..06, handover absent.

## Reproduction (read-only)
Round 1 reproduction stands at the same source revision (no source commit since): base-leg materialization, VFACT-02 raw `last.result` at `packages/core/src/domain/obligation-run.ts:811,839` vs redacted evidence body at `:772`, private `redactFailureText` at `:350`, GH-545 base-leg events, live privacy scan green, `createPrivacyRepo` seed helper and doc-conformance pins.

Round 2 reproduced the new delta facts:
- `bun test tests/behaviour/obligation-run-legs.test.ts` -> `3 pass 0 fail 124 expect() calls Ran 3 tests across 1 file`: VFACT-07/VFACT-10/PROOF-09 baseline confirmed on the current tree.
- `bun test tests/structure/content-inventory.test.ts tests/behaviour/quality-gates-execution-evidence.test.ts tests/behaviour/state-service-telemetry.test.ts` -> `52 pass 0 fail 671 expect() calls Ran 52 tests across 3 files`: VFACT-10/PROOF-10 consumer check confirmed.
- Source read of `.opencode/agents/doc-syncer.md`: allowed surface includes `doc/spec/**` and "Never touch source code"; PH-02 paths are only the two spec pages, so the executor surface matches.
- `tests/checks/doc-conformance.test.ts` pins for `feature-verify-gates.md` check presence of phrases, `last_updated` 2026-12-26 and related_changes membership (GH-639/GH-656/GH-657/GH-669/GH-658), and grep finds no pin for `feature-privacy-guard.md`, so PH-02 edits of the two specs keep `cmd-doc-conformance` green before PH-03 adds GH-587 pins.
- `doc/changes/2026-12/2026-12-26--GH-587--sanitize-base-leg-gate-run-paths/chg-GH-587-open-items.yaml` revision 2: blockers, questions, decisions all empty (irreversible owner sign-off answered); capsule events 13, 14, 16 record `change.classified` for thin-coverage, contract and irreversible.

Not established / limits: historical GH-545 quality-gate failure log not re-run; live obligation runs, mutation and the aggregate battery remain for delivery gates; `jaiship brief change` still lists add-ons unmet because the lifecycle has not reached delivery/gates.

## Prior findings resolution
- RFIND-01 resolved: active flag add-ons are now named and exercised. Thin-coverage: AC-05 + PROOF-09 (`expectedOnBase: green`, method command `cmd-obligation-legs`) + PH-01-S01 runs the existing three-test obligation-run-legs baseline before PH-01-S02 edits `obligation-run.ts`. Contract: AC-06 + PROOF-10 (`expectedOnBase: green`, `cmd-consumer-check`) running the three impactAnswers consumer suites in PH-01-S03 and PH-03 verify; the new command is declared in `work.commands`. Flag-disposition note names the three stored active flags and add-on disposition; DEC-05/DEC-06 and VFACT-10 record the same. Resolved by pre-code-reader with a note; round 2 pass verdict closes it.
- RFIND-02 resolved: PH-02 (`executor: doc-syncer`) owns only `doc/spec/features/feature-verify-gates.md` and `doc/spec/features/feature-privacy-guard.md` inside the doc-syncer allowed surface; PH-03 (coder, `dependsOn: [PH-01, PH-02]`) owns `tests/checks/doc-conformance.test.ts` and `.changeset/gh-587-sanitize-base-leg-gate-run-paths-patch.md` with its own verify set including `cmd-doc-conformance`, `cmd-changeset`, `cmd-consumer-check`, `cmd-typecheck`, `cmd-boundaries`. Resolved by pre-code-reader with a note; round 2 pass verdict closes it.

## Facet evidence (delta-touched facets re-evaluated)
- spec_completeness: AC-01..06 cover all ticket requirements plus both flag add-ons; no ticket requirement unaddressed.
- ac_quality: AC-05 (green baseline before edit) and AC-06 (three consumer suites, 52 tests) are observable, testable and non-overlapping with AC-01..04.
- plan_coverage: PH-01 covers AC-01/02/03/05/06 with PH-01-S01 baseline before PH-01-S02 edit and PH-01-S03 regression plus `cmd-consumer-check`; PH-02 covers AC-04 specs; PH-03 covers AC-04/06 pins and changeset with all cited verify commands. Every phase criterion is mapped and every criterion is covered.
- test_traceability: every criterion maps to at least one proof and test (AC-05 PROOF-09 cmd-obligation-legs; AC-06 PROOF-10 cmd-consumer-check; prior AC-01..04 mappings unchanged). PROOF-09/10 pass the obligations guard (preflight sequence 39) and `expectedOnBase: green` matches the reproduced green runs.
- cross_artifact_consistency: ticket -> goal -> API-01..04 -> AC-01..06 -> PROOF-01..10/TC-01..08 -> PH-01..03 align; PH-02 doc surface and PH-03 coder surface align with executor rules; notes match DEC-04/DEC-05/DEC-06 except the wording attribution in RFIND-08 (non-material).
- decision_capture: DEC-01..06 and OQ-01/OQ-02 present; irreversible rollback plan in DEC-04; no new system decision record owed; no `needs_human_input` item.
- system_spec_consistency: VFACT-02/03/04/08 unchanged and re-verified; no contradiction with current `doc/spec/**`.
- plan_doc_update_coverage: `goal.docs` names the two spec pages edited by PH-02; pins and changeset are in PH-03; prior RFIND-06 remains accepted non-material.
- plan_code_area_coverage: PH-01 writes `obligation-run.ts` and `obligation-run-legs.test.ts`; PH-02 writes the two spec pages; PH-03 writes `doc-conformance.test.ts` and the changeset; `cmd-consumer-check` runs and does not edit the three existing consumer suites.
- dod_defined: AC-01..06 with PROOF-01..10 (all `requiredForMerge: true`), the cited verify commands and per-phase criteria define a testable Done.

## Findings
1. [useful|minor] cross_artifact_consistency — contract#notes.flag-disposition (line 194) vs DEC-05 (line 75) (RFIND-08)
   Gap: the flag-disposition note says "The PM confirmed thin-coverage, contract and irreversible" while DEC-05 says the PM confirmed thin-coverage and contract and the owner confirmed irreversible, and capsule event 16 attributes the irreversible confirmation to owner-delegated autonomous delivery. Stored active flags, classification events and add-on discharge are consistent, so no facet fails.
   Suggested remediation target: contract
   Suggested fix: align the flag-disposition wording with DEC-05/event 16 (PM confirmed thin-coverage and contract; owner confirmed irreversible via delegated sign-off).

## Round outcome
- No material finding remains: RFIND-01 and RFIND-02 resolved and closed by this pass verdict; one new non-material useful finding RFIND-08 recorded. Verdict `pass`, READY.
- Round 2 findings state: `jaiship review finding list GH-587` after writes shows RFIND-01/02 closed and RFIND-08 raised useful.
- Next: PM advances delivery; a round-3 pre-code read is not earned (no material finding in round 2).
