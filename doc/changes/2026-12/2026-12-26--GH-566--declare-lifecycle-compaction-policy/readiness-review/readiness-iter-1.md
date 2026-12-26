# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-566
Date: 2026-12-26
Pause Required: no

## Facet Summary
- spec_completeness: PASS
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings
1. [material|critical] cross_artifact_consistency, system_spec_consistency, ac_quality — chg-GH-566-contract.yaml#API-4/DEC-04/AC-04/PH-02-S01/TC-05 (RFIND-01)
   Gap: The production `readCompactionPolicy` predicate pinned by API-4/DEC-04/PH-02-S01 is `declared = values.compaction !== undefined`, but `resolveConfig` always seeds the shipped `PRODUCTION_DEFAULTS.compaction` branch into `values` with origin layer `defaults` (`packages/core/src/config/defaults.ts:177-185`; `packages/core/src/config/resolver.ts:348-394, 442-472`; `tests/behaviour/config-schema.test.ts:652-660` asserts `resolved.value.values.compaction` equals the default branch and `origins.compaction?.layer === "defaults"`). Under the specified implementation `declared` is always true, so production doctor would never report `compaction-policy-absent` even with no compaction branch in `.jaiship/config.yaml`, defeating ticket requirement 3 and making TC-05 impossible to pass.
   Suggested remediation target: contract
   Suggested fix: derive `declared` from non-defaults config origins/source layers (e.g. any `compaction*` origin whose layer is not `defaults`) or from the raw declared-branch read, and revise AC-04/DEC-04/API-4/PH-02-S01/TC-05 and the production sentence in `feature-doctor.md` accordingly.

2. [material|major] ac_quality, cross_artifact_consistency, system_spec_consistency — chg-GH-566-contract.yaml#AC-04/DEC-04/API-4/TC-04/PROOF-04/AC-08/TC-10 (RFIND-02)
   Gap: An otherwise-ok provider check already can carry the cap of four unique reasons `[observed, park-active, announcement-recorded, owner-hold]`; `buildEvidence` silently breaks at `DOCTOR_MAX_EVIDENCE_REASONS = 4` (`packages/core/src/domain/doctor.ts:131-158, 668-707`; `packages/core/src/contracts/doctor.ts:328`). Appending `compaction-policy-absent` as a fifth reason in co-occurrence drops it, contradicting AC-04/TC-04/PROOF-04 ("reason list gains compaction-policy-absent") while AC-08/TC-10 require bounds unchanged. The contract also gives two whole-segment-kept detail rules (`appendOwnerHoldDetail` and the new `; compaction policy not declared (compaction)` segment) without specifying which existing detail yields when both apply. `doc/spec/features/feature-doctor.md:158-166` and `tests/checks/owner-hold-doc.test.ts:117` pin owner-hold as the fourth reason at the four-reason cap, and PH-03 paths omit that pin test.
   Suggested remediation target: contract
   Suggested fix: decide and state reason precedence/cap behavior and detail-clamp order for co-occurrence (or explicitly change the bound with matching spec/pins), extend AC-04/TC-04/PROOF-04 with a co-occurrence proof, reconcile the feature-doctor wording/pins, and add `tests/checks/owner-hold-doc.test.ts` to PH-03 paths if pinned wording changes.

3. [useful|minor] cross_artifact_consistency — chg-GH-566-contract.yaml#DEC-02 consequence / AC-01 narrative (RFIND-03)
   Gap: DEC-02 consequence and AC-01 narrative claim a phase final-step `step done` can carry role `contract-author` and trigger at 220000, but `STEP_ROLES` and `CONTRACT_EXECUTORS` are `["coder","doc-syncer","acceptance-author"]` (`packages/core/src/contracts/step.ts:20`; `packages/core/src/contracts/contract.ts:151`); `step done --role contract-author` is refused and no phase executor can be `contract-author`.
   Suggested remediation target: contract
   Suggested fix: keep `roles.contract-author` parity if desired, but state that it is not a reachable `step done` role.

4. [useful|minor] cross_artifact_consistency — chg-GH-566-pm-notes.yaml#revision-4 note vs chg-GH-566-contract.yaml:401 (RFIND-04)
   Gap: pm-notes claims the revision-4 contract carries risks RSK-01..05, but `contract.yaml:401` has `flags.risks: []` and no RSK entry exists; `jaiship contract show GH-566` confirms zero risks.
   Suggested remediation target: contract (or correct the PM note)
   Suggested fix: restore the risk entries in `flags.risks` or correct the PM note so delivery/DoD does not track nonexistent risks.

5. [useful|minor] plan_doc_update_coverage — chg-GH-566-contract.yaml#goal.docs/PH-03-S02/AC-08 (RFIND-05)
   Gap: `doc/planning/oss-tooling/milestones/m1/commands/doctor.md` is named by `feature-doctor.md:54` as the doctor reference page and documented the owner-hold annotation (pinned by `tests/checks/owner-hold-doc.test.ts:152` and `tests/behaviour/state-service-spec-current-truth.test.ts`), but it is absent from `goal.docs`, PH-03 paths and AC-08/TC-09; the new annotation leaves the command reference without a parallel section.
   Suggested remediation target: contract
   Suggested fix: add the doctor command reference page to the docs/paths and describe the new annotation (with matching pins) if the page is to stay current-truth.

## Reproduction

### Established (read-only checks)
- Tracker/source ticket GH-566 loaded (OPEN, labels `change`, `priority:medium`, milestone `M6: Efficient change delivery`) and the change bundle read: `jaiship context bundle GH-566 --for pre-code-reader --ref GH-566` reported `shape=phased flags=contract, thin-coverage, first-of-a-kind, protected-path, irreversible role=pre-code-reader state=pre_code_read revision=4 bundle=sha256:84eb7b531b4a27b777f10038efda615e36cd4018030a90362af6cb1b2adabbab`.
- `jaiship workflow status GH-566` reported state `pre_code_read`, shape `phased`, active flags `contract, thin-coverage, first-of-a-kind, protected-path, irreversible`; `jaiship plan validate GH-566` reported `verdict=valid artifact=yaml:chg-GH-566-contract.yaml tier=full readyForDevelopment=true`; `jaiship context get` sections and `contract show GH-566` confirmed 8 criteria, 12 facts, 10 decisions (DEC-01..07 + OQ-01..03), 3 work phases, `flags.risks: []`.
- Open items revision 3 carries questions refs 1..3 with the in-force defaults matching OQ-01..03 and `expires: 2026-12-29T00:00:00Z`; no pause/human input required at this gate. `jaiship review rounds allowed GH-566 --reader pre-code-reader --round 1` answered `allowed=yes material_findings=0 large=yes ceiling=3`.
- `.jaiship/config.yaml` has no `compaction` key; `surfaceMap.protected` includes `.jaiship/config.yaml`.
- Config defaults/resolver facts (RFIND-01): `packages/core/src/config/defaults.ts:177-185` defines compaction defaults; resolver seeds them with layer `defaults`; `tests/behaviour/config-schema.test.ts:652-660` confirms resolved `values.compaction` always exists.
- Doctor facts (RFIND-02): `DOCTOR_EVIDENCE_REASONS` has 23 values with `owner-hold` after `park-credential-cause`; `DOCTOR_MAX_EVIDENCE_REASONS = 4`; `buildEvidence` truncates at the cap; `providerCheck` can push `observed`, `park-active`, `announcement-recorded`, `owner-hold` for one ok check; `feature-doctor.md:158-166` and `owner-hold-doc.test.ts:117` pin "fourth reason".
- Boundary/role facts: `STEP_ROLES = ["coder","doc-syncer","acceptance-author"]`; `CONTRACT_EXECUTORS = ["coder","doc-syncer","acceptance-author"]`; review reader role is `pre-code-reader`/`reviewer`; workflow boundary has no role.
- Retro/telemetry facts: `RETRO_EVIDENCE_SOURCES` has 8 sources ending `context-trace`; telemetry store read maps missing root to `state.root.missing`, missing/empty/malformed-only file to `ok:true records:[]`, and unreadable store to `state.write.failed`, consistent with AC-06 absence mapping. No compaction-telemetry file/directory was found under the checked `~/.jaiship-state` state paths.
- Test/spec pins: TC-01..14 paths exist; all verify commands (`bun test`, `pnpm typecheck`, `pnpm check:boundaries`) are allowlisted; changeset baseline pins 64 existing changesets and the five-package fixed group excludes `testkit`; GH-532/GH-556/owner-hold/state-service doc-conformance pins were checked.

### Not established (reproduction limits)
- The ticket's five-lane post-declaration trend metrics cannot be verified in-change (post-merge observation per OQ-02 default and `NG-04`).
- A full audit of host session history and historical token usage was not possible from this worktree; only the absence of a delivered compaction telemetry file under the checked state paths and the existing GH-532 seam code were established, so the ticket's historical p90/max usage evidence is not independently re-derived.
- No live boundary directive/telemetry emission was run on base (the change is unbuilt); AC-03 remains a planned proof obligation.

## Review Records
- Findings recorded through `jaiship review finding add-batch GH-566 --round 1 --reader pre-code-reader` (5 operations, commit `ae64852153bc377dbb2bf396f345f76f1cc39673`): RFIND-01..RFIND-05, all open.
- Round verdict: FAIL (NOT_READY); next remediation target is the contract/`@contract-author` addressing RFIND-01 and RFIND-02 on a re-opened `contract` state.
