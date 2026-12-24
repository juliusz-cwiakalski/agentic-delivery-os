# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-657
Date: 2026-12-24
Pause Required: yes
Contract Revision: 4 (bundle sha256:83dad926c3e2c3a61814db8a2b76342a6aeedeb625a1fb53d8f3d391dc188e9e)
Fold State Observed: delivery (pre_code_read recorded complete at commit 42790f6eb before this round)

## Reproduction

Read and ran:
- Ticket `GH-657` via `GITHUB_TOKEN=$(gh auth token) gh issue view 657 --repo juliusz-cwiakalski/agentic-delivery-os --json ...` (bundle reported `ticket — the tracker read was not supplied`; ticket read through GitHub CLI).
- `jaiship context bundle GH-657 --for pre-code-reader --ref GH-657`, contract sections read directly from `chg-GH-657-contract.yaml` (revision 4).
- `jaiship plan validate GH-657` → valid, artifact `yaml:chg-GH-657-contract.yaml`, tier=full, readyForDevelopment=true.
- `jaiship lint change GH-657` → pass (shape activeFlags [contract, thin-coverage]).
- `jaiship preflight GH-657` → all cited commands exit 0 (reused evidence).
- `jaiship brief change GH-657` → state delivery, flags contract (unmet consumer check) / thin-coverage (met), open items none.
- `jaiship blockers list GH-657` → revision 0 (no owner gate or item).
- `jaiship review finding list GH-657` before this round → findings 0; `jaiship review rounds allowed GH-657 --reader pre-code-reader --round 1` → allowed=yes.
- `jaiship contract classify GH-657 --paths <ticket + contract paths> --role pm` → proposed path flag `irreversible` for `.changeset/gh-657-refuse-inadmissible-battery-before-slot-minor.md`, `escalation inputs: 1 mapped path(s) the contract does not flag`.
- Source reads: `packages/cli/src/commands/verify-gates.ts` (1044-1410), `packages/cli/src/production.ts` (5422-5438, 5620-5720, 7552-7795, 14798-15035), `packages/core/src/domain/verify-gates.ts` (1510-1650), `packages/core/src/domain/lint-change.ts` (63-110, 860-950), `packages/core/src/domain/surface-map.ts` (175-300, 371-405), `packages/core/src/domain/change-brief.ts` (420-530), `.jaiship/config.yaml` surfaceMap (230-266), `scripts/checks/changeset/classification.ts`, `tests/structure/changeset-additivity.test.ts`, `tests/fixtures/verify-gates/production-composition.ts` (320-350), `tests/behaviour/verify-gates-persistence.test.ts` (2060-2100), both `doc/spec/features/feature-verify-gates.md` and `feature-quality-gates-and-pr.md` front matter, `tests/checks/doc-conformance.test.ts` pins.
- All named test paths exist on base: quality-gates-execution-evidence.test.ts, verify-gates-lifecycle.test.ts, verify-gates-output.test.ts, lint-change.test.ts, verify-gates-persistence.test.ts, doc-conformance.test.ts, changeset-additivity.test.ts, production-composition.ts.

Reproduction established the ticket's reported behaviour (`verify gates --quality-gates` acquires per-lane marker and slot before `runAggregate`, evaluates execution evidence and reads head only after the run) and the VFACT-01..09 file/line claims checked. What could NOT be established: any owner confirmation or owner gate for the `irreversible` surface touched by the contract's declared `.changeset/**` path; `jaiship blockers list GH-657` is empty and `flags.active` omits `irreversible`. This absence is recorded as RFIND-01, not assumed away.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings

1. [material|major] cross_artifact_consistency / decision_capture — chg-GH-657-contract.yaml `flags.active`, `work.phases[PH-03].paths`, `RSK-06`, `DEC-06` (RFIND-01, category contract)
   Gap: PH-03 declares the added path `.changeset/gh-657-refuse-inadmissible-battery-before-slot-minor.md`. `.jaiship/config.yaml` lines 247-248 map `.changeset/**` to `irreversible`, and `jaiship contract classify GH-657 --paths ... --role pm` reports `irreversible ... matches irreversible pattern .changeset/**` plus `escalation inputs: 1 mapped path(s) the contract does not flag`. The contract's own DEC-06/RSK-06/notes state owner confirmation for `irreversible` is required, but `flags.active` is only `[contract, thin-coverage]` (change.classified f6080f23d), `jaiship brief change GH-657` reports `open items: none`, and `jaiship blockers list GH-657` shows no owner gate. The ticket itself says "Decisions that are the owner's: None" and declares only contract/thin-coverage risk surfaces, which conflicts with the contract's added release changeset path. `ownerAddOnsOf` evaluates `irreversible` sign-off only over active flags (`packages/core/src/domain/change-brief.ts:495-525`), so without the active flag/owner gate the required owner sign-off on the irreversible release surface is silently skipped. Needs owner/human input.
   Suggested remediation target: contract (flags/risk surfaces, with PM/owner owner-gate resolution)
   Suggested fix: materialize and record the owner `irreversible` sign-off (owner gate + `contract classify --confirm irreversible --role owner`) before completion, update the ticket/contract risk-surface and owner-decision declarations, or record the owner's decision not to treat the required changeset path as irreversible; keep Pause Required until the owner answers.

2. [material|major] test_traceability / cross_artifact_consistency — chg-GH-657-contract.yaml `proofs.obligations`, `proofs.tests` (RFIND-02, category contract)
   Gap: No proof obligation or TC covers the production `readAdmission` composition (`packages/cli/src/production.ts`, DEC-02/API-3/VFACT-02/VFACT-05). PROOF-01..PROOF-12 exercise the pure evaluator and the handler over injected admission facts only; `proofs.tests` (TC-01..TC-12) names no `tests/fixtures/verify-gates/production-composition.ts` or `tests/behaviour/verify-gates-persistence.test.ts` case. PROOF-01.notProven and PROOF-04.notProven claim production composition is covered by "the production fixture cases", but no such proof exists. Left as is, the change can pass all DoD proofs while production still swallows contract/event/vault read failures as empty obligations (VFACT-02's exact defect), misreports unavailable as missing, maps head/tree/lint findings wrongly, or leaves the canonical default fixture contract and custom persistence refusal unverified. PH-02-S02/S04 cite `cmd-gates-persistence` only as a phase verify command, not a required proof.
   Suggested remediation target: contract (proofs/tests)
   Suggested fix: add a required proof obligation and TC over the production composition fixture (and persistence suite) asserting: contract/event/vault read failure reports unavailable not missing; unresolved head/tree maps to `verify.gates.unavailable`; existing lint rules turn out-of-scope/protected into blocking findings and `change.paths.undeclared` into warning-only; the canonical default fixture contract stays admissible and the custom required-UNATTEMPTED case refuses before any slot acquisition.

3. [useful|minor] ac_quality / ac_quality — packages/cli/src/production.ts:14925-14944; contract AC-01, DEC-02, API-3 (RFIND-03, category contract)
   Gap: AC-01's failed-required-read parenthetical "(contract, events, head, paths or surface map)" omits the evidence vault, while DEC-02/API-3 require a vault read failure to report unavailable. Existing `obligationProofFactsOf` collapses `obligationEvidenceVault.show` `ok:false` (missing record or read failure) into `evidenceStatus = "missing"`, so the contract should state how the admission reader distinguishes a vault read failure (unavailable) from an absent evidence body (proof finding, `verify.gates.failed`).
   Suggested remediation target: contract
   Suggested fix: name the evidence vault in AC-01/DEC-02 and specify the vault read-failure vs absent-body distinction using existing vault outcomes.
   Non-material reason: Material if the production admission reader cannot distinguish a vault read failure from an absent evidence body and misreports a failed required read as missing, violating the ticket's unavailable-not-missing constraint.

4. [useful|minor] test_traceability — tests/behaviour/verify-gates-persistence.test.ts:2076; contract DEC-02, VFACT-05, PH-02-S04 (RFIND-04, category contract)
   Gap: DEC-02/PH-02-S04 rewrite the existing production persistence TC-05 malformed-output-with-PROOF-01-UNATTEMPTED case to expect pre-slot refusal. That removes the only production fixture exercising malformed-output diagnostics with obligation evidence (GH-656 behaviour the ticket keeps out of scope), and PROOF-10's claim that existing diagnostics cases stay unchanged does not acknowledge it.
   Suggested remediation target: contract
   Suggested fix: keep GH-656 diagnostics coverage with an admissible fresh-PASS-obligation malformed-output fixture, or explicitly record the coverage change and replacement.
   Non-material reason: Material if flipping the only production malformed-output-with-obligations case removes the remaining GH-656 partial-diagnostics and UNATTEMPTED-obligation evidence coverage without an admissible replacement.

5. [useful|minor] process (outside change artifacts) — packages/core/src/domain/workflow-state.ts:487, events.jsonl sequence 16, commit 42790f6eb (RFIND-05, category process)
   Gap: The workflow left `pre_code_read` and entered `delivery` at commit 42790f6eb before any pre-code-reader round or verdict was recorded (`jaiship workflow status GH-657` state delivery; `jaiship review finding list GH-657` showed 0 findings). The `pre_code_read: ["noMaterialFinding"]` guard passes vacuously when no findings exist, bypassing the hard DoR gate for this phased change. This is a tooling/process defect outside GH-657's declared scope; a ticket must be filed so a recorded pre-code-reader pass verdict (or an open round) gates pre_code_read exit.
   Suggested remediation target: process (file a ticket; not a contract change)
   Suggested fix: file a tooling ticket for the pre_code_read exit guard.

## Decisions Routing
- RFIND-01 requires owner input on the `irreversible` surface for the required `.changeset/**` path: `needs_human_input` → Pause Required: yes.
- RFIND-02..04: `change` (contract revision by `@contract-author`).
- RFIND-05: outside-scope process defect to file as a ticket.

## Open Items
- Owner decision/sign-off on `irreversible` for the added changeset path (RFIND-01).
- Contract revision adding production-composition proof coverage (RFIND-02) and the clarifications in RFIND-03/RFIND-04.
- Tooling ticket for the pre_code_read guard bypass (RFIND-05).
