# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-526
Date: 2026-12-14
Pause Required: yes

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Verification performed
- Ticket GH-526 read with `gh issue view 526 --json number,title,body,labels,milestone,state,comments`: state OPEN, labels bug/change/priority:high, milestone `M6: Efficient change delivery`, body carries scope items 1-3 and AC1-AC4.
- Contract bundle read with `GITHUB_TOKEN="$(gh auth token)" jaiship context bundle GH-526 --for pre-code-reader --ref GH-526` (revision 3, shape phased, flags contract,thin-coverage, bundle sha256:d68f11ce...); sections goal, facts, criteria, decisions, proofs, work, flags fetched through `context get`; `jaiship plan validate GH-526` returned `verdict=valid artifact=yaml:chg-GH-526-contract.yaml tier=full readyForDevelopment=true`; `lint change GH-526` passed; `review finding list GH-526` reported 0 findings before this round.
- Reproduced base PH-00 bug read-only with `bun -e` importing `packages/core/src/domain/contract-scope.ts` and `plan-validate.ts`: a PH-00 + PH-01 contract projects ids `[1, 1]` and `validatePlanValue` reports `duplicate phase id`; source `contract-scope.ts:152-157` keeps `parsed > 0 ? parsed : index + 1`, so PH-00 falls back to index 1.
- Verified the proposed PH-00 projection fix alone does not satisfy AC-02: `validatePlanValue` on a projected plan with ids `[0, 1]` returns both `{"detail":"expected a positive integer","field":"id","phase":1}` and `{"detail":"duplicate phase id","field":"id","phase":1}`, because `plan-validate.ts:303-307` coerces an invalid raw id to the 1-based position and adds it to the `seen` set before `plan-validate.ts:511-516` checks duplicates.
- Verified actual derived phase commit type read-only with `bun -e` calling `resolveCommitSkeleton` and `derivePhaseCommitMessage` for phase `PH-01`: skeleton type is `chore`; tests `tests/behaviour/commit-from-phase.test.ts:57,291` also expect `chore(<ref>): ...`. `packages/core/src/contracts/commit.ts:73-90` maps only lifecycle phase names and defaults to `chore`; `packages/cli/src/commands/commit.ts:252-257` passes that skeleton type into `derivePhaseCommitMessage`. For the same title a `fix` prefix is 2 characters shorter than the actual `chore` prefix.
- Verified current write path and fact claims: `contract-write.ts:1832-1906` refusal hook checks canonical parse, cap, secret scan, command policy and references only; `contract-document.ts:210-250` accepts paths without directory classification; `contract-document.ts:1047` accepts any one-line phase title; `lint-change.ts:284-302` holds `phaseTitleViolation`; `phase-commit-message.ts:14,78` and `lint-change.ts:360` consume it; `.jaiship/config.yaml:169-178` allowlist and `:187-224` surface map match VFACT-10/11; named bases suites exist; `.jaiship/config.yaml:218-222` protects `.opencode/agents/**` and `:201` maps `.changeset/**` to `irreversible`.
- Verified active flags and contract note via `jaiship brief change GH-526 --json` and contract lines 235-245: active flags are only `contract` and `thin-coverage`; note `recommended-flags` at line 245 recommends also `irreversible` and `protected-path`; PM classification event confirmed only contract,thin-coverage.
- Verified barrel/inventory wiring: `packages/core/src/contracts/index.ts:806-886` explicitly re-exports contract vocabulary; `tests/fixtures/ports/v1-contract-inventory.json:719,1739` pins both `contract.ts` and `index.ts` exports; `tests/structure/content-inventory.test.ts:2344-2352,2430-2437` pins `lint-change.ts` and `contract-document.ts` executable exports.
- Could not reproduce the ticket's cost/session telemetry claims (P-012 43 hits, 24 contract-author sessions) because no lane telemetry is available read-only; no contract fact depends on those numbers.

## Findings

1. [material|critical] system_spec_consistency — `doc/changes/2026-12/2026-12-14--GH-526--contract-write-time-lint-and-path-sync/chg-GH-526-contract.yaml#L236` (RFIND-01)
   Gap: The deliverable's own PH-03 modifies `.opencode/agents/contract-author.md` and `.opencode/agents/coder.md` (contract lines 207-208), which match the merge-base surface-map protected pattern `.opencode/agents/**` (`.jaiship/config.yaml:218-222`), and adds `.changeset/gh-526-contract-write-time-lint-minor.md` (contract line 211), which matches `flags.irreversible` (`.jaiship/config.yaml:201`). `flags.active` is only `["contract","thin-coverage"]` (line 236) and no owner signature is recorded, even though the contract note at line 245 recommends `irreversible` and `protected-path` and says both require/ open owner gates. `lintChange` step 4 calls `checkSurfaceMap` with `document.flags.active` and `signedFlags` (`lint-change.ts:1141-1151`); `surface-map.ts:346-363,375-390` raises `change.map.protected` on every protected touch unless `protected-path` is active and owner-signed. The workflow's `ownerGatesCleared` fact also depends on owner add-ons (`workflow-state.ts:486-487`; `production.ts:10150-10175`). As written, delivery stalls at `lint change` in PH-03 and the DoD owner gate; the contract/PM cannot merely skip the owner-only flags.
   Suggested remediation target: contract
   Suggested fix: Resolve the owner gate before delivery: obtain the owner sign-off via `blockers answer`/owner gate and confirm the required `protected-path` (and `irreversible`) flags with the owner's role, add the gated work/blocker treatment to the contract, or narrow PH-03 to avoid protected/irreversible paths. This requires human owner input; pause the gate.

2. [material|major] cross_artifact_consistency — `packages/core/src/domain/plan-validate.ts#L304` (RFIND-02)
   Gap: AC-02, PROOF-02 (predicate), DEC-01 (choice and consequence "plan validate never reports a duplicate phase id caused by a PH-00 and PH-01 pair"), API-3, and RSK-01 rest on a false fact about current `validatePlanValue`. `parsePhase` sets `id = position` when `raw.id` is not a positive integer (`plan-validate.ts:303-307`) and returns that fallback id (`:362-376`); the duplicate set then compares the fallback id 1 against PH-01's id 1 (`:498-516`). A read-only run with projected ids `[0, 1]` returned both `expected a positive integer` and `duplicate phase id`. The plan's PH-01 edits only `contract-scope.ts` and does not list or edit `plan-validate.ts`, so PROOF-02/TC-02's "invalid positive phase id rather than duplicate phase id" predicate is unachievable as written and the planned PH-00 projection changes still leave a duplicate error for a PH-00+PH-01 pair.
   Suggested remediation target: contract
   Suggested fix: Either add `packages/core/src/domain/plan-validate.ts` to PH-01 paths and a step that stops an invalid projected id from colliding (e.g., preserve/flag raw id 0 without adding fallback 1 to the duplicate set) and update the facts, or correct AC-02/API-3/PROOF-02/DEC-01/RSK-01 to accept that duplicate is also reported and make TC-02 assert only what the planned fix produces.

3. [material|major] cross_artifact_consistency — `packages/core/src/contracts/commit.ts#L73` (RFIND-03)
   Gap: AC-04, API-1, DEC-02 and the contract note at line 246 define the derived phase subject as `${changeType}(${ref}): ${lowerFirst(title)}` and bound the title by that formula "using the contract's changeType or feat". Current-truth derivation uses the commit skeleton type: `resolveCommitSkeleton` passes `commitTypeForPhase(phaseId)` (`commit-skeleton.ts:27-36`), which maps only lifecycle profile names and defaults to `chore` (`contracts/commit.ts:73-90`), and `commit --from-phase` passes that type to `derivePhaseCommitMessage` (`commands/commit.ts:252-257`). Tests assert `chore(...)` for PH-01 (`commit-from-phase.test.ts:57,291`). For GH-526's `changeType: fix` the formula prefix is 2 characters shorter than the actual `chore` prefix, so a 58-59 character title would be accepted at write time yet derive a 73-74 character subject that `validateCommitMessage` rejects (`commit-message.ts:98-100`); the write-time bound therefore cannot guarantee the stated commit-subject cap.
   Suggested remediation target: contract
   Suggested fix: Align AC-04/API-1/DEC-02/PROOF-04 and TC-04 with the actual derivation (use the same type resolution as the phase commit skeleton, i.e. `chore` for PH-nn, or explicitly include a commit-type change and its docs/tests/paths in the work), and state the exact max title length per type.

4. [material|major] plan_code_area_coverage — `packages/core/src/domain/lint-change.ts#L284` (RFIND-04)
   Gap: The declared phase paths omit files that the phase steps necessarily edit. PH-01-S02 moves `phaseTitleViolation`/`PHASE_TITLE_VERBS` out of `lint-change.ts` to `contract-document.ts` to break the `contract-document -> lint-change -> contract-write -> contract-document` cycle; `lint-change.ts:284` defines the helper and `lint-change.ts:360` consumes it, while `phase-commit-message.ts:14,78` imports it, yet neither file is in PH-01 `paths` (lines 133-145) and `lint-change.ts` is only a test path in PH-02. PH-02-S01 adds `CONTRACT_PATH_SYNC_MAX_ENTRIES` to `contracts/contract.ts`, but domain modules import `#contracts` through `packages/core/src/contracts/index.ts` whose explicit re-export list (lines 806-886) must be extended; `index.ts` is not in PH-02 `paths` (lines 168-178), while the port inventory pins both `contract.ts` and `index.ts` (`v1-contract-inventory.json:719,1739`). A coder cannot complete the steps within declared paths, and edits outside the plan recreate the mid-delivery path churn this ticket targets.
   Suggested remediation target: contract
   Suggested fix: Add `packages/core/src/domain/lint-change.ts` and `packages/core/src/domain/phase-commit-message.ts` to PH-01 paths; add `packages/core/src/contracts/index.ts` (and any public core re-export the chosen export surface requires, with its inventory entry) to PH-02 paths; add `plan-validate.ts` if finding RFIND-02 extends the fix there.

5. [useful|minor] cross_artifact_consistency — `doc/changes/2026-12/2026-12-14--GH-526--contract-write-time-lint-and-path-sync/chg-GH-526-contract.yaml#L69` (RFIND-05)
   Gap: VFACT-07's `observed` names `commit.ts:91`; the symbol `COMMIT_MAX_SUBJECT_CHARS = 72` is at `packages/core/src/contracts/commit.ts:91` (there is no `packages/core/src/domain/commit.ts`).
   Suggested remediation target: contract
   Suggested fix: Correct the observed citation path.

6. [useful|minor] test_traceability — `doc/changes/2026-12/2026-12-14--GH-526--contract-write-time-lint-and-path-sync/chg-GH-526-contract.yaml#L36` (RFIND-06)
   Gap: AC-06 and PROOF-06 require path-sync to refuse an "invalid-title form", but API-2/DEC-03 define the path-sync form as one existing phase id plus add/remove compact path entries; the form carries no title field, so "invalid-title form" is ambiguous (an unknown-field refusal is not a title-rule refusal).
   Suggested remediation target: contract
   Suggested fix: Clarify that the case seeds an existing stored contract with an invalid title (or define how a form carries a title and the expected refusal), and reflect it in AC-06/PROOF-06.

## Notes
- Material findings RFIND-01..RFIND-04 block delivery; a further round is earned by these material findings and must be requested by the PM before it starts. RFIND-05 and RFIND-06 are non-blocking.
- Three phases means the change is `phased` (large-change ceiling 3 for the pre-code reader); no round 2 is requested by this reader.
