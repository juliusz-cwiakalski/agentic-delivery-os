# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-587
Date: 2026-12-26
Pause Required: no

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Artifact set read
- `jaiship context bundle GH-587 --for pre-code-reader --ref GH-587`: shape `flagged`, flags `thin-coverage, contract, irreversible`, state `pre_code_read`, contract revision 4, bundle `sha256:e6487a5eca9a9777d7422caf6b548004bacfd7502cd92bafaf10df0ac7f67bc3`, sections `ticket, goal, facts, criteria, decisions, proofs, work, flags` all present, missing none, warning `words-per-criterion` 96. Sections read with `jaiship context get GH-587 --section <id> --role pre-code-reader`; notes read through the notes section.
- Source ticket `gh issue view 587`: OPEN, labels `bug, change, priority:medium`, milestone `M6: Efficient change delivery`, no comments; problem, goal, three scope bullets and GH-545 context read.
- `jaiship plan validate GH-587` -> `verdict=valid`, artifact `yaml:chg-GH-587-contract.yaml`, tier `full`, `readyForDevelopment=true`.
- `jaiship review rounds allowed GH-587 --reader pre-code-reader --round 1` -> `allowed=yes material_findings=0 large=yes ceiling=3 escalation=no`; `jaiship review finding list GH-587` -> 0 findings before this round.
- Capsule events: `contract.written` revisions through 4; `change.classified` events 13, 14 and 16 confirmed `thin-coverage, contract, irreversible`; `gate.outcome` sequence 20 `change.lint.v1` and sequence 21 `change.preflight.v1` carry all-pass gate lists (the earlier sequence 4 preflight miss is superseded by sequences 7/11/18/21).
- `jaiship brief change GH-587` -> active flags `thin-coverage` (add-on `characterization tests first`, due delivery, met false), `contract` (add-ons `the pre-code reader` and `a consumer check`, due delivery/gates, met false), `irreversible` (add-ons `a rollback plan` due delivery met false and `sign-off` due pr met true); open items empty (`jaiship blockers list GH-587` revision 2, no entries).

## Reproduction (read-only)
Established:
- `bun test tests/behaviour/obligation-run-legs.test.ts` -> 3 pass, 0 fail, 124 expect() calls, 358 ms: the base obligation-run legs suite is green and is the existing characterization baseline.
- `bun run scripts/checks/privacy-literals.ts` -> `OK privacy-literals: 7621 file(s) scanned, 7 rule(s), 0 distinct length(s), 0 violation(s)`, binary skipped 8, excluded 1, allowlisted 49: the live tree is green on the base.
- GH-545 capsule events sequences 110, 112, 113 and 131 are `gate.run` base-leg events for PROOF-02, PROOF-03, PROOF-04 and PROOF-07, each with a 200-character `result` that matches the `private.absolute-user-path` regex shape (boolean/count check only; no path literal reproduced). The registry allowlist carries `gh-545-capsule-events` and no GH-587 entry.
- Source read confirms VFACT-02: `packages/core/src/domain/obligation-run.ts:772` already uses `redactFailureText(last.result)` for the evidence body result; `:811` (`recordBase.result`) and `:839` (`payload.result`) use raw `last.result`; the private helper `redactFailureText` is at `:350`.
- Base-leg materialization adds the change's test files to the merge-base tree (`obligation-run.ts:667-676`), so a new test file fails on base when its new AC-01/AC-02 cases run against base source.
- Literal regex check of the `redactFailureText` path pattern: a Unix absolute path redacts to `<path>`; a backslash Windows drive path redacts to `<path>`; a forward-slash Windows drive path redacts to `C:<path>` (drive prefix retained). `packages/adapters/src/io/privacy-rules.ts:81` requires the users segment after the drive slash, so `C:<path>` still passes the live rule.
- `runPrivacyScan` (`scripts/checks/privacy-literals.ts:580-635`) validates the registry against the scanned tree (`:430-434`) and rejects any allowlist entry matching no file (`:343-357`); `tests/checks/privacy-support.ts:createPrivacyRepo` (`:54-84`) seeds the live registry and every allowlist target, and `tests/behaviour/envelope-content-policy.test.ts:35` imports it from `tests/behaviour`.

Not established / limits:
- The historical GH-545 quality-gate failure log was not reproduced (the aggregate quality gates were not run in this read-only pass); the mechanism was reproduced from the GH-545 capsule events, the registry allowlist entry and the live scan.
- The private `redactFailureText` helper was not imported; its regex behavior was checked by applying the literal pattern in a throwaway script. Full obligation runs, mutation runs and the aggregate battery remain for delivery.

## Facet evidence
- spec_completeness: ticket requirement 1 (sanitize error result before appending events/evidence) -> AC-01, API-01, DEC-01; requirement 2 (regression with unresolved-import path + live scan zero violations) -> AC-02, API-02, DEC-03, PROOF-02/03/04; requirement 3 (no allowlist widening, recorded events unrewritten) -> AC-03, NG-01/02, DEC-02, PROOF-05/08; contract, docs, pins and changeset -> AC-04, API-03/04, DEC-04. No ticket gap.
- ac_quality: AC-01..04 are observable, non-overlapping and testable over legs, artifacts, registry and release docs; the Windows forward-slash wording overstatement is recorded as RFIND-03 (non-material).
- plan_coverage: PH-01 covers AC-01..03 and PH-02 covers AC-04; fails on RFIND-01 (active flag add-ons undischarged) and RFIND-02 (PH-02 executor cannot own its declared test and changeset paths).
- test_traceability: every criterion maps to at least one proof obligation (AC-01 PROOF-01; AC-02 PROOF-02/03/04; AC-03 PROOF-05/08; AC-04 PROOF-06/07), all obligations pass the shared guard and the preflight obligations gate; feasibility details for PROOF-02 and expectedOnBase red for PROOF-05 are non-material RFIND-04 and RFIND-05.
- cross_artifact_consistency: ticket -> goal -> API-01 -> AC -> proofs agree on sanitizing the record and payload result with the already-redacted evidence body; fails on RFIND-01 because the active `thin-coverage` and `contract` flag add-ons are absent from the contract work/proofs/notes, and does not reach full alignment on the executor role (RFIND-02). API-01 Windows wording is RFIND-03 (non-material); changeset `-patch` filename is RFIND-07 (cosmetic).
- decision_capture: DEC-01..05 and OQ-01/OQ-02 with defaults are in the contract; the irreversible rollback plan is in DEC-04 and the docs-pins-and-release note; no system-wide decision record is owed; no `needs_human_input` item exists.
- system_spec_consistency: VFACT-02/03/04/08 re-verified; current `feature-verify-gates.md` (last_updated 2026-12-26) already promises redacted results and the privacy-guard page defines `private.absolute-user-path`; feature-capsule.md says bounded result (still true; RFIND-06 useful). No contradiction.
- plan_doc_update_coverage: `goal.docs` names `feature-verify-gates.md` and `feature-privacy-guard.md` and PH-02 edits them; doc-conformance pins and changeset are planned; feature-capsule.md omission is RFIND-06 (useful, not a stale contradiction).
- plan_code_area_coverage: PH-01 declares `packages/core/src/domain/obligation-run.ts` and `tests/behaviour/obligation-run-legs.test.ts`; PH-02 declares the two spec pages, `tests/checks/doc-conformance.test.ts` and the changeset (edit add); impactAnswers cover the three existing consumer suites.
- dod_defined: criteria AC-01..04 with merge-required proofs and the declared verify commands define a testable Done; the flag add-ons (RFIND-01) and executor mismatch (RFIND-02) block readiness before delivery.

## Findings
1. [material|major] cross_artifact_consistency, plan_coverage — contract#flags (line 164), notes.flag-disposition (line 172), work (RFIND-01)
   Gap: active flag add-ons are not discharged. `jaiship brief change GH-587` reports `thin-coverage` add-on `characterization tests first` (due delivery) and `contract` add-on `a consumer check` (due gates) unmet; grep over the contract finds no occurrence of `characterization` or `consumer`; no phase, step, criterion, proof, test or verify names either add-on; PH-01-S01 edits `packages/core/src/domain/obligation-run.ts` before any characterization baseline step; no verify runs the consumer suites named in `work.impactAnswers` (`tests/structure/content-inventory.test.ts`, `tests/behaviour/quality-gates-execution-evidence.test.ts`, `tests/behaviour/state-service-telemetry.test.ts`). `packages/core/src/domain/change-brief.ts:425,437` marks add-ons met by lifecycle position once delivery/gates are reached; precedent GH-438 RFIND-01/GH-472 RFIND-08/09/GH-521 RFIND-01 treated this as material because delivery passes the gates with the add-ons never executed or proven. The flag-disposition note still says stored `flags.active` and `flags.removed` are empty after PM confirmed `thin-coverage, contract, irreversible` (events 13, 14, 16).
   Suggested remediation target: contract
   Suggested fix: add a decision/step and proof/test for a green characterization baseline over the existing 3-test `obligation-run-legs` suite before the source edit, add a consumer-check command/test covering the obligation-run consumer suites (or a VFACT-backed removal), and update the flag-disposition note to record the confirmed flags and their add-on disposition.

2. [material|major] plan_coverage — contract#work.PH-02 (lines 129, 130, 149), notes.docs-pins-and-release (RFIND-02)
   Gap: PH-02 declares `executor: doc-syncer` (line 149) over `tests/checks/doc-conformance.test.ts` (line 129) and `.changeset/gh-587-sanitize-base-leg-gate-run-paths-patch.md` (line 130). `.opencode/agents/doc-syncer.md:69-79` limits the allowed surface to doc path roots ("never touched outside it") and `:118` says "Only modify docs in ... Never touch source code."; the docs-pins-and-release note (`readBy: [doc-syncer, ...]`) repeats the non-doc edits. The phase cannot be delegated as written (precedent GH-472 RFIND-11).
   Suggested remediation target: contract
   Suggested fix: split PH-02 into a doc-syncer phase over the two spec pages and a coder phase (depending on the doc-syncer phase) over `tests/checks/doc-conformance.test.ts` and the changeset, keeping the verify commands and criteria mapping.

3. [useful|minor] cross_artifact_consistency — contract#goal.scope.interfaces.API-01 (line 28), RSK-01 (line 167) (RFIND-03)
   Gap: API-01 and RSK-01 say absolute Unix and Windows host/worktree/temp paths become the `<path>` placeholder, but `redactFailureText` (`packages/core/src/domain/obligation-run.ts:350`) matches a backslash drive prefix or a leading slash; a forward-slash Windows drive path redacts to `C:<path>` leaving the drive prefix (literal regex check). `packages/adapters/src/io/privacy-rules.ts:81` requires the users segment after the drive slash, so the live `private.absolute-user-path` rule passes and AC-01 still holds; the interface wording overstates the replacement.
   Suggested remediation target: contract
   Suggested fix: reword API-01/RSK-01 to state the placeholder replacement leaves at most a drive prefix for forward-slash Windows paths, or extend the helper with a forward-slash vector and test.

4. [useful|minor] test_traceability — contract#proofs.PROOF-02 (line 81), TC-02 (line 90), PH-01-S02 (RFIND-04)
   Gap: PROOF-02/TC-02 require `runPrivacyScan` over a temp working tree containing the persisted artifacts to report zero failures and zero violations, but `scripts/checks/privacy-literals.ts` validates the registry against the scanned tree (`:430-434`) and refuses any allowlist entry matching no file (`:343-357`), so a bare temp tree holding only `events.jsonl` and the evidence body fails. The existing helper `tests/checks/privacy-support.ts:createPrivacyRepo` (`:54-84`) seeds the live registry and every allowlist target and is importable from `tests/behaviour` (`tests/behaviour/envelope-content-policy.test.ts:35`).
   Suggested remediation target: contract
   Suggested fix: name `createPrivacyRepo`/`readLiveRegistry` (or the registry and allowlist-target seeding) in PH-01-S02 or the sanitizer-and-tests note so the regression builds a valid scan root.

5. [useful|minor] test_traceability — contract#proofs.PROOF-05 (line 84) (RFIND-05)
   Gap: PROOF-05 declares `expectedOnBase: red`, but its AC-03 preservation assertions (no GH-587 registry allowlist entry; seeded pre-existing event lines byte-identical) are base-green on the merge-base tree; the cited suite exits non-zero on base only because the co-located PROOF-01/PROOF-02 cases fail against base source. The red is not attributable to the preservation requirement; the predicate's suite-exit-0 clause makes the declaration literally true.
   Suggested remediation target: contract
   Suggested fix: isolate the AC-03 preservation case in its own file/case with `expectedOnBase: green`, or record in `notProven` that the red comes from the co-located cases.

6. [useful|minor] plan_doc_update_coverage — doc/spec/features/feature-capsule.md#gate.run (line 113) (RFIND-06)
   Gap: `feature-capsule.md:113` describes the `gate.run` optional key as a "bounded result" and does not state sanitized result persistence; `goal.docs` (contract line 18) and PH-02 name only `feature-verify-gates.md` and `feature-privacy-guard.md`. "Bounded result" remains true, so there is no contradiction, but the capsule spec is silent on the persisted sanitization.
   Suggested remediation target: contract
   Suggested fix: add `doc/spec/features/feature-capsule.md` to `goal.docs` and PH-02 (or record why it is not stale) so the capsule spec states the sanitized result persistence.

7. [cosmetic|nit] cross_artifact_consistency — contract#goal.scope.interfaces.API-04 (line 31), PH-02 paths (line 130) (RFIND-07)
   Gap: all references name `.changeset/gh-587-sanitize-base-leg-gate-run-paths-patch.md` while API-04 and the changeset body require a five-package minor bump; peer delivery changesets use the `-minor.md` suffix and `changeset-additivity` validates content only, so the `-patch` filename is a naming-convention mismatch rather than a gate failure.
   Suggested remediation target: contract
   Suggested fix: rename the changeset to `-minor.md` and update all references, or keep the name only if the mismatch is intentional and recorded.

## Round outcome
- Two material findings stand (RFIND-01 and RFIND-02) and no pause flag exists: verdict `fail`, NOT_READY. Five non-material findings are raised (RFIND-03..RFIND-06 useful, RFIND-07 cosmetic); none fails a facet on its own.
- Findings landed in commit `f542855b1` (`fix(review): raise review findings`, capsule events 22-28, seven operations in one `review.findings.raised` transaction); verdict recorded in commit `c81d2587b` (`fix(review): record fail review verdict`, capsule event 29: `review.verdict` iteration 1 fail, `roundEarned: true`). `jaiship review finding list GH-587` shows RFIND-01..RFIND-07 `raised`; RFIND-01 routes to `contract-author`, RFIND-02/06/07 to `pm`, RFIND-03/05 to `contract-author`, RFIND-04 to `coder`.
- Round 2 is earned by the material findings: `jaiship review rounds allowed GH-587 --reader pre-code-reader --round 2` before starting it (the verdict answer already requests this). The PM reopens `contract` with `jaiship workflow reopen GH-587 contract --reason RFIND-01` (also naming RFIND-02) so the contract author can discharge the active flag add-ons and split the PH-02 executor surface; a readiness finding never reopens `delivery`.
- `bun run scripts/checks/privacy-literals.ts` after the readiness record and findings file were written -> 7623 files scanned, 7 rules, 0 violations, 49 allowlisted: both new records are privacy-clean. The readiness records and `chg-GH-587-pm-notes.yaml` remain untracked for the lifecycle commit; no source or contract byte was edited by this round.
