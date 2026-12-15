# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-533
Date: 2026-12-14
Pause Required: no

Reader: pre-code-reader
Contract revision: 1 (`chg-GH-533-contract.yaml`)
Bundle: `jaiship context bundle --for pre-code-reader --ref GH-533` revision 1 (`sha256:fa2c44987bd0f01bdbd612885a14631eaf7a01eeaa676dca2e22a4338ca3b978`), shape `flagged`, flags `thin-coverage, contract, first-of-a-kind, data, irreversible, security, protected-path`, state `pre_code_read`

## Reproduction

- **Ticket read directly with `gh issue view 533 --json number,title,body,state,labels,milestone,url`** (the bundle reports `ticket — the tracker read was not supplied`). Ticket #533 is OPEN, labels `bug`, `change`, `priority:high`, milestone `M6: Efficient change delivery`. Its cited CI runs (GH-476 run `49281947539`, GH-520 run `49283777486`) are not local and cannot be checked here; the intermittent CI failure itself was not reproduced.
- **Ticket facts reproduced by read-only source reads at the lane base:**
  - `packages/core/src/state/driver/runtime-edge.ts:226-240`: `writeFile` calls `writeFileSync(path, text)` with no options then `ensureMode`; `appendFile` calls `openSync(path, "a")` with no mode then writes, fsyncs and calls `ensureMode` (VFACT-01 confirmed).
  - `runtime-edge.ts:242-256,269-279`: `createExclusiveFile` uses `openSync(path, "wx", 0o600)` and `writeTemporaryFile` uses `writeFileSync(path, content, { mode: 0o600 })` (VFACT-02 confirmed).
  - `runtime-edge.ts:366-426`: `indexWrite` opens SQLite on `${path}.tmp` before chmod, `indexAppend` opens SQLite on `path` and chmods after commit (VFACT-03 confirmed).
  - `packages/core/src/state/index.ts:721-812`: `openFailure` checks `stateDirectory`, `ledgerPath`, `headerPath`, `fencePath`, `indexPath`, `documentsDirectory` and `quarantineDirectory`; it does **not** check store artifacts (VFACT-04 confirmed; relevant to RFIND-03).
  - `packages/core/src/state/index.ts:1166-1170,1244-1246,1357-1416`: header uses `edge.writeFile`, ledger uses `edge.appendFile`, artifacts use `edge.createExclusiveFile`, derived documents use `edge.writeTemporaryFile`; `readArtifactFile` verifies artifact bits only when the artifact is read (VFACT-05 confirmed).
  - `doc/spec/features/feature-state-layer.md:137,384`: both passages still say `after creation` (VFACT-07 confirmed).
  - `packages/core/src/contracts/state.ts` `STATE_SCHEMA_VERSION` is `delivery.state.v1`; no schema/port change in the contract (VFACT-08 confirmed).
  - `tests/behaviour/state-permissions.test.ts` and `state-spec-current-truth.test.ts`: final-mode assertions only, no creation-window observation (VFACT-09 confirmed).
  - `packages/adapters/src/service/node-service-edge.ts:82,106,124,138`: service edge already passes `0o600` at creation (VFACT-10 confirmed).
- **Admitted commands run at base `b31990a8e`:**
  - `bun test tests/behaviour/state-permissions.test.ts` -> 10 pass, 0 fail, 50 expect calls (127 ms).
  - `bun test tests/behaviour/state-fence-concurrency-rehearsal.test.ts` -> 3 pass, 0 fail, 42 expect calls (4.43 s); the base rehearsal is green locally, which refutes PROOF-03's `expectedOnBase: red` (RFIND-05).
  - `jaiship plan validate GH-533` -> `verdict=valid`, `artifact=yaml:chg-GH-533-contract.yaml`, `tier=full`, `readyForDevelopment=true`.
  - `jaiship brief change GH-533` -> state `pre_code_read`; flags show `data` unmet on `the pre-code reader, a concurrency rehearsal, acceptance tests written first`; `security` unmet on `a security-aimed review, acceptance tests written first`; `irreversible` unmet on `a rollback plan, sign-off`; `thin-coverage` unmet on `characterization tests first`; `contract` unmet on `the pre-code reader, a consumer check`; `protected-path` unmet on `a deep review`.
- **Not reproduced:** the CI timing-dependent `state.permission.denied` flake, the cited CI runs, and Windows ACL behavior (platform-conditional). These remain intake/CI evidence, not facts this review verified.

## Facet Summary

- spec_completeness: PASS — ticket requirements for 0600 creation, deterministic regression, rehearsal and unweakened verification map to AC-01..AC-06; the gaps below are plan/testability/consistency, not a missing ticket requirement.
- ac_quality: FAIL — AC-02's observation window has no implementable seam and AC-04's artifact arm is false (RFIND-02, RFIND-03).
- plan_coverage: FAIL — `security`/`data` acceptance-author phase and acceptance-test path are missing (RFIND-01); PH-02's doc-syncer phase carries test and changeset steps outside its role (RFIND-04).
- test_traceability: FAIL — PROOF-02/TC-02 cannot observe the creation window as written; PROOF-04/TC-04 assert a false artifact refusal (RFIND-02, RFIND-03). PROOF-03's base result is also false (RFIND-05, useful).
- cross_artifact_consistency: FAIL — VFACT-04 contradicts AC-04/PROOF-04/TC-04 on artifact verification (RFIND-03); the active security/data flags contradict the all-coder/doc-syncer work section (RFIND-01); a stale note contradicts the stored active flags (RFIND-07); PH-02 conflicts with the doc-syncer role rules (RFIND-04).
- decision_capture: PASS — DEC-01..DEC-04 are change-scoped; no precedent-setting decision is required; the TDR-0004 wording drift is recorded as a useful finding (RFIND-08).
- system_spec_consistency: PASS — the contract reconciles the stale `after creation` wording in `doc/spec/features/feature-state-layer.md`; no material contradiction with current spec beyond the useful TDR-0004 note (RFIND-08).
- plan_doc_update_coverage: PASS — `goal.docs` names `doc/spec/features/feature-state-layer.md` and PH-02 updates it; the TDR-0004 useful finding is non-material (RFIND-08).
- plan_code_area_coverage: PASS — every declared phase names its affected code/test paths; missing acceptance-test paths are captured under plan_coverage (RFIND-01).
- dod_defined: FAIL — the Definition of Done includes an unobservable creation-window proof and a false widened-artifact predicate (RFIND-02, RFIND-03).

## Findings

1. [material|major] contract — `chg-GH-533-contract.yaml` flags / `work.phases` (L161, PH-01, PH-02), RFIND-01
   Gap: `security` and `data` are active, so `@acceptance-author` must write the acceptance tests before the coder starts (change-lifecycle phase 3; coder handoff; `brief change GH-533` marks "acceptance tests written first" unmet for both). PH-01 has no `executor` (default coder), PH-02 is `doc-syncer`, and the contract declares no `tests/acceptance/**` path, no acceptance-author criterion and no proof obligation; acceptance tests have nowhere to land before delivery admission.
   Suggested remediation target: contract — `work` (delivery_planning) and `criteria`/`proofs`/`tests` (specification/test_planning)
   Suggested fix: add a first-executed phase with `executor: acceptance-author` (id sorting first, with dependencies or shifted ids so id order matches execution order), a declared acceptance-test path (e.g. `tests/acceptance/state-store-atomic-file-mode.acceptance.test.ts`), and criteria/proofs that phase pins; or record a verified fact and existing test path that discharges the add-on, as GH-493/GH-472 required.

2. [material|major] design — `chg-GH-533-contract.yaml` AC-02 / PROOF-02 / TC-02 / DEC-02 / PH-01-S03 (L91), RFIND-02
   Gap: AC-02 and PROOF-02 require a deterministic observation of each file's mode "immediately after its creation call and before any chmod". The production `createNodeStateEdge` performs creation and `ensureMode(chmodSync)` inside one call (`runtime-edge.ts:226-240,366-426`), imports `node:fs` named bindings, and PH-01 adds no observation hook or creation/apply split. A test using the production edge can only `statSync` after the call returns, when mode is already `0600` on the base too, so `expectedOnBase: red` is not achievable and a test can pass on base without proving the ticket requirement. The contract's own note says to use the production edge, not a stand-in double, for the creation seam.
   Suggested remediation target: contract — `criteria.AC-02`, `proofs.PROOF-02`, `work.PH-01` (specification/test_planning/delivery_planning)
   Suggested fix: specify the deterministic observation mechanism in the contract: either an injected filesystem/permission hook or a creation/apply split in `runtime-edge.ts` that keeps the creation mode observable before `ensureMode` without adding a public `StateRuntimeEdge` member, or name an admissible interception seam; add its declared path/step and make TC-02 fail on base at the creation observation.

3. [material|major] contract — `chg-GH-533-contract.yaml` AC-04 / PROOF-04 / TC-04 vs VFACT-04 and PH-01-S01 (L93), RFIND-03
   Gap: AC-04/PROOF-04/TC-04 require a widened `artifact` to make "a fresh store report `state.permission.denied` ... and no write lands". `openFailure` checks only `stateDirectory`, `ledgerPath`, `headerPath`, `fencePath`, `indexPath`, documents and quarantine (`index.ts:721-812`; VFACT-04); `readArtifactFile` checks artifact bits only on `readStoreArtifact`/`ensureStoreArtifact` (`index.ts:1357-1416`). PH-01-S01 also instructs leaving `openFailure` untouched. The artifact arm is therefore false before and after the planned fix; a fresh store constructed with a widened artifact reads/appends without refusal.
   Suggested remediation target: contract — `criteria.AC-04`, `proofs.PROOF-04`, `tests.TC-04`, `work.PH-01-S03` (specification/test_planning/delivery_planning)
   Suggested fix: split the artifact refusal into a `readStoreArtifact`/`ensureStoreArtifact` check (the delivered artifact seam) and remove artifact from the fresh-store construction predicate, or explicitly add artifact paths to `openFailure` and remove the "openFailure untouched" constraint; align AC-04/PROOF-04/TC-04 wording with the chosen behavior.

4. [material|major] process — `chg-GH-533-contract.yaml` PH-02 / PH-02-S02 / PH-02-S03 (L132,L144,L147), RFIND-04
   Gap: PH-02 declares `executor: doc-syncer`, but PH-02-S02 modifies `tests/behaviour/state-spec-current-truth.test.ts` and PH-02-S03 adds `.changeset/gh-533-state-store-atomic-file-mode-patch.md`. The doc-syncer prompt forbids source/test changes and limits its allowed surface to `doc/**` (`doc/00-index.md`, `doc/guides/**`, `doc/spec/**`, `doc/decisions/**`, etc.), excluding `tests/` and `.changeset/`; the phase cannot be delegated as written.
   Suggested remediation target: contract — `work.PH-02` and steps (delivery_planning)
   Suggested fix: keep a `doc-syncer` phase for `doc/spec/features/feature-state-layer.md` only, and place the current-truth test edit and patch changeset in a coder-owned phase (or remove `executor: doc-syncer` and let the coder run all PH-02 steps).

5. [useful|minor] fact — `chg-GH-533-contract.yaml` PROOF-03 / AC-03 / TC-03 (L92), RFIND-05
   Gap: PROOF-03 declares `expectedOnBase: red`, but the base 12-writer rehearsal passes locally in this review (`bun test tests/behaviour/state-fence-concurrency-rehearsal.test.ts` -> 3 pass, 0 fail, 4.43 s) and the ticket says local runs pass; only CI is intermittently red. The rehearsal cannot serve as the base-leg-red proof, and `expectedOnBase: red` is false.
   Suggested remediation target: contract — `proofs.PROOF-03` (test_planning)
   Suggested fix: set `expectedOnBase: unknown` (or `green` for the local base) and record that the rehearsal is the concurrency symptom check while PROOF-02/TC-02 is the deterministic red proof; or state the base-leg evidence expectation honestly.

6. [useful|minor] process — `chg-GH-533-contract.yaml` flags and `work` (L161), RFIND-06
   Gap: `brief change GH-533` reports other active-flag add-ons unmet and unrecorded: `irreversible` "a rollback plan" (plus sign-off) has no rollback plan in the contract or pm-notes; `thin-coverage` "characterization tests first" has no characterization step or recorded baseline (base `state-permissions` and rehearsal suites pass and could be named); `contract` "a consumer check" has no named consumer check step beyond the state-conformance run.
   Suggested remediation target: contract — `notes` / `work` and `chg-GH-533-pm-notes.yaml` (specification/delivery_planning)
   Suggested fix: record a rollback plan (revert the changeset and runtime-edge edits; no migration or schema change), record the characterization baseline (existing state-permissions/state-conformance/rehearsal suites on base) or add a characterization step, and name the consumer check (state-conformance or a named command) that discharges the `contract` add-on.

7. [useful|minor] contract — `chg-GH-533-contract.yaml` note `scope-and-classification` (L166), RFIND-07
   Gap: the note says "The author has left flags.active empty: PM must run `jaiship contract classify GH-533 --paths ...` and confirm or remove the proposed flags", while `flags.active` is populated with seven flags and the event log records each classification. The note is stale and contradicts the stored contract.
   Suggested remediation target: contract — `notes` (specification)
   Suggested fix: revise the note to state the current classification and remove the obsolete "flags.active empty / PM must run classify" instruction.

8. [useful|minor] contract — `doc/decisions/TDR-0004-state-storage-engine.md:193` vs AC-05/DEC-04, RFIND-08
   Gap: TDR-0004 still says POSIX exact bits are "mode set after creation so umask cannot widen it". AC-05 and PH-02 reconcile only `doc/spec/features/feature-state-layer.md`, and DEC-04 says no decision record is amended, leaving a related decision record stating the old post-creation mechanism. (TDR-0004 status is `Proposed`, so the state-layer spec remains the authoritative current truth.)
   Suggested remediation target: contract — `decisions.DEC-04` and `goal.docs`/`work.PH-02` if reconciliation is desired (specification/delivery_planning)
   Suggested fix: state in DEC-04 why the Proposed TDR-0004 remains historical while the spec is reconciled, or add `doc/decisions/TDR-0004-state-storage-engine.md` to the doc-syncer scope and update its §6 POSIX sentence (doc-syncer's allowed surface includes `doc/decisions/**`).

## Root-cause groups

1. **Unmet flag add-ons (RFIND-01, RFIND-06, RFIND-07):** security/data acceptance-author phase and paths are absent (material); irreversible rollback plan, thin-coverage characterization baseline and contract consumer check are unrecorded (useful); the scope-and-classification note still claims flags are unclassified (useful).
2. **Creation-window proof is not implementable as planned (RFIND-02, RFIND-05):** no observation seam exists between creation and `ensureMode`, and the rehearsal's `expectedOnBase: red` is refuted by the locally green base.
3. **False artifact refusal criterion (RFIND-03):** AC-04/PROOF-04/TC-04 extend fresh-store `openFailure` behavior to artifacts, which `openFailure` does not verify and PH-01-S01 says to leave untouched.
4. **Executor/path mismatch in PH-02 (RFIND-04):** a `doc-syncer` phase carries test and changeset edits outside its allowed surface.
5. **Related decision-record drift (RFIND-08):** TDR-0004's post-creation wording is not covered by DEC-04 or the doc update scope (useful).

## Gate result

Delivery is blocked: RFIND-01, RFIND-02, RFIND-03 and RFIND-04 are material and five facets fail. `@pm` reopens the `contract` state with `jaiship workflow reopen GH-533 contract --reason RFIND-01` (grouping the material root causes; RFIND-02/RFIND-03/RFIND-04 should be addressed in the same revision). `@contract-author` must revise the contract's criteria, proofs, work phases/executors/paths and notes; the useful findings RFIND-05..RFIND-08 should be corrected in the same revision. A further pre-code round is earned by this round's material finding and must be requested with `jaiship review rounds allowed GH-533 --reader pre-code-reader --round 2` before it starts.
