# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-628
Date: 2026-12-20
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
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Reproduction and verification
- Ticket GH-628 loaded from GitHub; change bundle revision 1 (`sha256:f552aa59...d8c0a2b`) read section by section; shape=phased, flags=thin-coverage, protected-path, irreversible; `plan validate` valid/full/readyForDevelopment=true; `lint change` clean; no prior findings.
- Reproduced the reported defect from source at the lane head:
  - `packages/cli/src/commands/contract.ts:453-500` `reviseHandler` reads one `section` (`--section` or `form.section`) and one `id` (`--id` or `form.supersedes`), and refuses a missing section at line 484 with `the revise form names no section` (no accepted keys).
  - `packages/core/src/domain/contract-write.ts:929-1002` `parseContractWriteForm` has no closed key set and silently ignores undeclared form keys.
  - `packages/cli/src/commands/contract.ts:251-275` `refusalOf` builds `error.summary` from `outcome.detail` and never appends `outcome.field`; `changeFailure` (line 134) carries no field.
  - `packages/core/src/domain/contract-document.ts:206` `createValidator.object` records `undeclared field` without the accepted key set; this is the source of the ticket's `undeclared field; next: contract ids GH-615` refusals.
- Verified contract facts VFACT-01..12:
  - `bun test tests/behaviour/contract-cli-revise.test.ts tests/behaviour/contract-write-refusals.test.ts tests/behaviour/contract-write-transaction.test.ts` → 29 pass, 0 fail, 312 expect() calls.
  - `bun test tests/checks/doc-conformance.test.ts tests/structure/changeset-additivity.test.ts` → 179 pass, 0 fail, 1486 expect() calls.
  - `pnpm typecheck` → exit 0.
  - `.opencode/agents/contract-author.md:94,158,176` carry `where the grammar permits`; `.ados-claude` mirrors them; `doc/spec/features/feature-contract.md` contains no `where the grammar permits`, has `ados_distribution: internal`, related_changes ending GH-584/GH-581, and describes revise only at lines 99 and 262.
  - `.jaiship/config.yaml` commandPolicy allowlist and surfaceMap match VFACT-07; `.changeset/config.json` five-package fixed group and `tests/structure/changeset-additivity.test.ts` match VFACT-09; `tests/structure/content-inventory.test.ts:2753-2767` matches VFACT-12.
- Not reproduced: the ticket's window statistics (216 revise writes, per-finding fan-out, 39/23 schema refusals) originate from the delivery retrospective recorded in pm-notes; no local artefact was available to re-run those queries. No contract decision depends on the counts.

## Findings
1. [material|major] cross_artifact_consistency (also plan_coverage, plan_code_area_coverage) — RFIND-01 — contract `DEC-02`/`API-02` vs `work` PH-02 and `AC-03`/`PROOF-04`/`TC-04`
   Gap: `DEC-02` (accepted) requires "The document parser's undeclared-field detail names the field and its accepted keys" and `API-02` contracts "a document-level undeclared field names the field and its accepted keys". That detail is produced by `createValidator.object` in `packages/core/src/domain/contract-document.ts:206` (`invalid(... , "undeclared field")`), which is the exact refusal the ticket observed 5 times (`undeclared field; next: contract ids GH-615`). Yet no phase path, step action or `impactAnswers` entry in `work` declares `packages/core/src/domain/contract-document.ts` (PH-02 paths are only `contract-write.ts`, `cli contract.ts` and two test files; PH-02-S01/S02 never mention the document parser), so implementing API-02/DEC-02 would touch an undeclared path (lint `change.paths.undeclared`) while omitting it leaves an accepted decision and interface contract unimplemented. No criterion or proof covers the document-level undeclared-field summary either: `AC-03` enumerates only an undeclared form key, a missing section and an unknown section name, and `TC-04`/`PROOF-04` test only those three, so the ticket's "Checked by behaviour tests on an undeclared field" is unproven for the observed document-parser refusal.
   Suggested remediation target: contract
   Suggested fix: add `packages/core/src/domain/contract-document.ts` to PH-02 paths with a step action for the document-parser detail, extend AC-03/PROOF-04/TC-04 to assert the human and `--json` summary of a document-level undeclared-field refusal names the field and accepted keys with zero bytes, or drop the document-parser sentence from DEC-02/API-02 if the boundary is intentionally form-only.

2. [useful|minor] contract — RFIND-02 — plan `PH-02-S01` vs `AC-03`/`DEC-02`/`PH-02-S02`
   Gap: `PH-02-S01` ends "keep single-section revise forms and messages unchanged", while `AC-03`, `DEC-02` and `PH-02-S02` require refusal summaries to add the failing field and the missing-section/unknown-section details to add accepted section keys, which necessarily changes the single-section revise refusal messages (`the revise form names no section` at `contract.ts:484`).
   Suggested remediation target: contract
   Suggested fix: scope "unchanged" in PH-02-S01 to landed-write results, response fields and existing refusal codes/substrings, and point refusal-text additions to DEC-02.

3. [cosmetic|nit] contract — RFIND-03 — open question `OQ-01` / `DEC-01`
   Gap: `OQ-01` says a mixed `sections` + `--section`/`--id` refusal names "the entry-level `id` field", but the entry grammar (DEC-01/DEC-02) accepts `section, list, item, items, supersedes`; `id` lives on each entry's `item`. The wording could make the refusal name a key the entry grammar refuses.
   Suggested remediation target: contract
   Suggested fix: say "the `id` on each entry's item".
