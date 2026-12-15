# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-540
Date: 2026-12-15
Pause Required: no

Reader: pre-code-reader
Contract revision: 3 (`chg-GH-540-contract.yaml`)
Bundle: `jaiship context bundle GH-540 --for pre-code-reader --ref GH-540` revision 3, bundle `sha256:fe381f3c195fe16a5a4ef861aee959b659853efcecaa5e8c4cf34e8d3c33904f`, shape `phased`, flags `contract, thin-coverage, first-of-a-kind, data, security, irreversible, protected-path`, state `pre_code_read`
Round authorization: `jaiship review rounds allowed GH-540 --reader pre-code-reader --round 2` -> `allowed=yes material_findings=2 large=yes ceiling=3 escalation=yes` (round 2 earned by round-1 material findings; PM raised the ceiling)

## Delta reproduction and verification

- Read revision 3 bundle sections goal, facts (VFACT-11..13 added), criteria (AC-05 added), decisions (DEC-02/DEC-03 updated, DEC-04 added), proofs (PROOF-05/TC-04 added), work (PH-01..PH-04), flags.
- `jaiship plan validate GH-540` -> valid/full/readyForDevelopment=true; `jaiship preflight GH-540` -> pass 7/7, 0 misses, 21 command runs exit 0 (includes new cmd-inventory); `jaiship workflow status GH-540` -> state `pre_code_read`, shape `phased`.
- Role/rule reads for the delta: `.opencode/agents/acceptance-author.md`; `.opencode/agents/doc-syncer.md` allowed surface and non-goals; `.opencode/agents/coder.md:77` ("Add the delivery's changeset before the first gate run; a release-affecting phase that has not added it is a gate precondition, not a test failure").
- Gate/precheck reads: `package.json:13` (`typecheck`: `pnpm -r typecheck && pnpm exec tsc -p tests/types/tsconfig.json`); `tests/types/tsconfig.json` includes only `./**/*.type-test.ts`; `scripts/checks/changeset-precheck.ts` `evaluatePrecheck` returns `missing-changeset` exit 1 for release-affecting changed paths with zero added changesets; `scripts/checks/changeset/classification.ts` `BASE_ANCHOR = "origin/main-tools"` and `packages/adapters/**` is release-affecting; `package.json:21` `check` runs `changeset-precheck`; `packages/core/src/contracts/gate-tier.ts` defines `ts-aggregate` full tier including `changeset-precheck`.
- Base transport reproduction from round 1 still applies (real `createNodeServiceClientTransport` exchange of a 600,070-byte two-frame reply threw `state.service.unavailable: incomplete-reply`; write-callback exits return full bytes on bun and node; live service remains stopped so live CLI refusal is not re-run).

## Claimed-finding check (delta)

- **RFIND-01 (material) — resolved.** PH-01 is first in array and id order with `executor: acceptance-author`, `dependsOn: []`, path `tests/acceptance/state-service-client-reply-flush.acceptance.test.ts` (`edit: add`), criterion AC-05, proof PROOF-05, test TC-04; NG-03 now permits exactly that new acceptance test file; PH-02..PH-04 declare predecessor `dependsOn` chains.
- **RFIND-02 (material) — resolved.** PH-03 `executor: doc-syncer` declares only path `doc/spec/features/feature-state-layer.md`; its steps edit only that page. `tests/behaviour/state-service-spec-current-truth.test.ts` and `.changeset/gh-540-state-service-client-reply-flush-minor.md` moved to coder-owned PH-04.
- **RFIND-03 (useful) — resolved.** PH-02-S00 records the pre-change characterization baseline (socket/fallback/current-truth suites); PH-02-S05 and PH-04 cite `cmd-inventory` as the named consumer check; DEC-04 and the contract notes record the rollback plan (revert transport edit, regressions/acceptance additions, spec sentence, current-truth assertion, remove changeset; no schema/migration rollback); irreversible owner sign-off remains at PR-open.

## Facet Summary

- spec_completeness: PASS — ticket requirements remain mapped to AC-01..AC-04; AC-05 adds the security/data acceptance layer.
- ac_quality: PASS — AC-01..AC-05 are clear and testable at the command/transport boundary; RFIND-06 notes one over-specified predicate phrase.
- plan_coverage: FAIL — RFIND-04: PH-02's `ts-aggregate` verify gate cannot pass before PH-04 adds the changeset.
- test_traceability: PASS — AC-01..AC-05 each map to PROOF-01..PROOF-05 and TC-01..TC-04 or the ts-aggregate gate.
- cross_artifact_consistency: FAIL — RFIND-04: PH-02 gate ordering contradicts PH-04 changeset ownership and coder rule 77; RFIND-05 is a false verification claim (useful).
- decision_capture: PASS — DEC-01..DEC-04 are change-scoped; no decision record is required.
- system_spec_consistency: PASS — the state-layer page already specifies paged readRecords reassembly and classified failures; PH-03 reconciliation is additive.
- plan_doc_update_coverage: PASS — `goal.docs` names `doc/spec/features/feature-state-layer.md`, and PH-03 updates it.
- plan_code_area_coverage: PASS — every phase declares its paths (PH-02's `content-inventory.test.ts` path is declared `access: read`; PH-01 declares the acceptance file add path).
- dod_defined: PASS — criteria and proofs define a clear, testable Definition of Done.

## New findings from the revision-3 delta

1. [material|major] contract — `chg-GH-540-contract.yaml` PH-02 / PH-02-S04 / PH-04, RFIND-04
   Gap: PH-02-S04 and PH-02's `verify` declare gate `ts-aggregate`, which runs `changeset-precheck`. After PH-02 modifies release-affecting `packages/adapters/src/service/transport.ts` and before PH-04 adds the changeset, `changeset-precheck` returns `missing-changeset` exit 1 (`scripts/checks/changeset-precheck.ts`, `classification.ts`: base `origin/main-tools`; `packages/adapters/**` release-affecting)! The contract's own chain is PH-02 -> PH-03 -> PH-04, so PH-02 cannot satisfy its declared verify gate; `.opencode/agents/coder.md:77` requires the changeset before the first gate run, while PH-02's declared paths omit `.changeset` and PH-04 owns it. Delivery stalls or the coder violates declared phase scope.
   Suggested remediation target: contract — `work.PH-02`, `PH-02-S04`, `PH-04`, `decisions.DEC-03`, `AC-03`/notes
   Suggested fix: remove gate `ts-aggregate` from PH-02-S04 and PH-02 `verify` (keep PH-02 citing its existing suites, `cmd-inventory`, `ts-typecheck`, and the acceptance-suite inline run as step evidence) and leave `ts-aggregate` only in PH-04 after the changeset exists; or move the changeset add path/step into PH-02 before the first `ts-aggregate` run and remove it from PH-04, updating AC-03/DEC-03/notes.

2. [useful|minor] contract — `chg-GH-540-contract.yaml` DEC-02 / notes `preflight-and-suite-choice`, RFIND-05
   Gap: DEC-02 and the note say the new acceptance file is "verified through the ts-typecheck gate in PH-01", but `pnpm typecheck` is `pnpm -r typecheck` (package `src/**`) plus `tsc -p tests/types/tsconfig.json` (only `tests/types/**/*.type-test.ts`), so PH-01's only verify gate passes without compiling or running `tests/acceptance/state-service-client-reply-flush.acceptance.test.ts`.
   Suggested remediation target: contract — `decisions.DEC-02` and notes (specification)
   Suggested fix: state honestly that `ts-typecheck` is a base-green gate that does not cover the new file, and that the acceptance file is compiled/executed by the acceptance-author's expected-red run in PH-01 and by PH-02-S04 plus the ts-aggregate gate.

3. [useful|minor] coverage — `chg-GH-540-contract.yaml` AC-05 / PROOF-05, RFIND-06
   Gap: AC-05/PROOF-05 require observing a nonzero child exit, but `createNodeServiceClientTransport.exchange` returns frames or throws fixed `{code:"state.service.unavailable", detail:"socket-unreachable"|"incomplete-reply"}` errors and never exposes the `spawnSync` status; `CLIENT_EXCHANGE_SCRIPT` is module-private (`packages/adapters/src/service/transport.ts:225-231`). The acceptance test can assert the classified refusal, bounded timing and detail boundedness, but not the child exit code through the public surface.
   Suggested remediation target: contract — `criteria.AC-05`, `proofs.PROOF-05` (specification/test_planning)
   Suggested fix: replace "nonzero child exit" in the acceptance predicate with the observable `state.service.unavailable` refusal detail mapping and bounded timeout (or name the seam by which exit status is observable); keep the no-partial-frame and no-leak assertions.

## Root-cause groups

1. **Gate ordering vs changeset ownership (RFIND-04):** PH-02's ts-aggregate gate depends on the changeset that PH-04 adds; material.
2. **Verification-claim accuracy (RFIND-05, RFIND-06):** ts-typecheck does not cover the acceptance file and the child exit status is not observable through the public exchange API; both useful.

## Round result

RFIND-01..RFIND-03 are resolved by contract revision 3 (settled closed by this verdict). One new material finding stands: **RFIND-04** (PH-02 ts-aggregate gate cannot pass before PH-04 adds the changeset), with RFIND-05/06 as useful. `@pm` should reopen `contract` with `jaiship workflow reopen GH-540 contract --reason RFIND-04`; `@contract-author` should fix the gate/changeset ordering (and may fold RFIND-05/06 wording). A third pre-code round requires `jaiship review rounds allowed GH-540 --reader pre-code-reader --round 3`; the tool currently reports `escalation=yes` (ceiling 3, round 3 needs PM/CEO `--allow --reason` or goal/decision change).
