# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-544
Date: 2026-12-15
Pause Required: no

Read: initial review, every facet applied independently. Bundle `sha256:a5e3fd522ff0029b17bcc599b9ed8bd48c896856e454707eecc7817faf5c591a` at contract `revision=3` (shape `phased`, flags `contract`, `thin-coverage`); sections fetched with `jaiship context get` because the bundle report is header-only (RFIND-06). `plan validate GH-544` → valid, `artifact=yaml:chg-GH-544-contract.yaml`, `tier=full`, `readyForDevelopment=true`. No prior readiness record; `review finding list` was empty before this round.

## Reproduction

Established:

- Ticket GH-544 (`gh issue view 544`): scope 1–3 and acceptance criteria 1–4 read in full; state OPEN, labels `change`, `priority:high`, milestone `M6: Efficient change delivery`.
- GH-529 round one: `readiness-review/readiness-iter-1.md` → `Verdict: NOT_READY`, 8 findings, 5 material (RFIND-01..05), the only format finding cosmetic (RFIND-08) — the ticket's "8 findings, 5 material, none a format defect" holds.
- "3 of 3" first write-time-lint lanes: GH-528 iter 1 `NOT_READY` (3 iters), GH-529 `NOT_READY` (2 iters), GH-532 `NOT_READY` (2 iters).
- Repo-wide: 158 `readiness-iter-1.md` records, 122 `NOT_READY`, 23 `READY`.
- VFACT-01..12 reproduced by read: `writeInvariantViolation` (contract-write.ts:1261, PH-00 / titles / directory / plan validation only); `LINT_CHANGE_FAILURE_CODES` fifteen codes, `CONTRACT_LINT_STEP_IDS` nine steps; `PREFLIGHT_CHECK_IDS` seven, `PREFLIGHT_MISS_CODES` seven; `parseWork` → `validator.object(value, "work", ["phases"], ["commands"])`, schema `$defs.work` closed to `phases`, `commands`; error table pinned at 229 entries / 26 change rows / 228 delivered / 79 allowlist / `BASELINE_ROWS.length + 195`, so DEC-05's 230 / 27 / 229 / 79 / +196 arithmetic is right; `searchLiteral` caps 5000 files and 256 KiB; every path the plan declares as `modify` exists; corpus today is 3,621 `tests/**` + 544 `doc/**` (excluding `doc/changes/**`) = 4,165 files, under the 5,000 cap.
- Count-pin blast radius: the only suites pinning 229/228/+195 are the ones PH-04 names (other `229` hits are `GH-229` references).
- `bun test tests/behaviour/preflight-typed-block.test.ts` on base → 3 pass, 31 expects, with the typed-block check asserted at `report.checks[6]`.

Not established:

- "6 of 6 merged lanes" and "3.0 pre-code rounds per lane, median": lane membership is not derivable from the change folders; only the aggregate 122/158 and the three named lanes were confirmed.
- Whether a closed change's `chg-<ref>-pm-notes.yaml` accepts a post-landing note (AC-04's recording target): no refusal code found in `ERROR_TABLE`, no admitting write path read.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Findings

1. [material|major] plan_code_area_coverage / cross_artifact_consistency — contract#work PH-02-S02, #proofs PROOF-07 (RFIND-01)
   Gap: PH-02 omits `tests/behaviour/preflight-typed-block.test.ts`, which pins the typed-block check at `report.checks[6]` (lines 27, 56, 67, 79, 91, 152). DEC-04 inserts `impact` between `obligations` and `typed-block`, so the suite fails once PH-02-S01 lands; PH-02-S02 names only `workflow-guard-completion` and `contract-performance` for check-order expectations and PROOF-07 names only `preflight-pass.test.ts`, although `feature-preflight.md:181` lists `preflight-typed-block.test.ts` as the typed-block check's suite. Repairing it undeclared fails lint step 4 `change.paths.out-of-scope` (`lint-change.ts:885-890`), so delivery stalls on a contract revision. This is the ticket's own failure class: a behaviour change with an undeclared test that pins it.
   Suggested remediation target: contract
   Suggested fix: declare the path in PH-02 (the -S02 action and paths; -S03 if the index moves) and list it under PROOF-07.

2. [material|minor] plan_doc_update_coverage / cross_artifact_consistency — contract#goal.docs, #work PH-03, #proofs PROOF-12 (RFIND-02)
   Gap: `goal.docs` and PH-03 omit two current-truth pages stating what the change supersedes: `doc/00-index.md:48` ("seven ordered checks over injected facts") and `doc/planning/oss-tooling/milestones/m1/commands/lint.md:121-128` (the closed list of `change` rows `lint change` raises, ending `change.provenance.missing`). DEC-04 says every doc statement moves with the eighth check, but AC-05 and PROOF-12 inspect only the named pages, so the change would merge with contradicting sentences — the omitted-guide class of GH-529 RFIND-05.
   Suggested remediation target: contract
   Suggested fix: add both pages to `goal.docs`, to the PH-03 paths and action, and to the PROOF-12 page set.

3. [useful|minor] spec_completeness — contract#decisions DEC-01, AC-02, OQ-03 (RFIND-03)
   Gap: the source extension list excludes every `scripts/*.sh` (16 of 17 top-level files) and all four `tools/` files (3 extensionless, 1 `.sh`), so two of the five declared roots can never yield a pin although AC-02 claims every declared source path under them, and their tests live in `scripts/.tests`, `tools/.tests`, outside the corpus; the corpus also scans `doc/decisions/**`, `doc/planning/**`, `doc/inception/**`, which are never reconciled, so later changes owe standing `impactAnswers` for historical documents.
   Non-material: the ticket fixes no roots and DEC-01 records the narrowing; material only if the PM requires shell and extensionless pins or a non-vacuous AC-02 for those roots.
   Suggested remediation target: contract
   Suggested fix: exclude the historical doc roots and either drop `scripts/`, `tools/` from AC-02 or add `.sh` / extensionless handling with the two `.tests` roots as an OQ.

4. [useful|minor] decision_capture — contract#criteria AC-04, #decisions DEC-06, #proofs PROOF-13 (RFIND-04)
   Gap: the first-eight-lane measurement has no trigger or durable tracking and PROOF-13 is non-blocking, so ticket AC-3 can silently go unmeasured after landing; the recording path into a closed change's pm-notes is not established.
   Non-material: AC-04 is a post-landing observation no pre-merge gate can prove; the baseline and method are recorded.
   Suggested remediation target: contract
   Suggested fix: name the trigger and recording path in DEC-06 (an open-items entry due after eight lanes, or a tracker comment once the capsule is closed).

5. [useful|minor] plan_coverage — contract#work PH-02-S01 vs PH-04-S01 (RFIND-05)
   Gap: PH-02-S01 lands the 230th `ERROR_TABLE` row while the suites pinning 229/228/+195 move only in PH-04-S01, and PH-02's cited verifies exclude them, so PH-02 and PH-03 complete with those suites red.
   Non-material: no gate between PH-02 and PH-04 runs them (`pnpm check` runs only in the CI `ts-aggregate` gate).
   Suggested remediation target: contract
   Suggested fix: move the test-side count-pin updates into PH-02-S01, or cite the three error-table commands in the PH-02 verify list.

6. [useful|minor] process — packages/cli/src/commands/context.ts (RFIND-06, outside GH-544's scope)
   Gap: `context bundle` returns only the header, section ids and measures and points at `context get --section`, while `.opencode/agents/readiness-reviewer.md` states the bundle serves every section in one call; this round needed eight `context get` calls. A ticket must be filed; none known to track it.

7. [cosmetic|nit] process — chg-GH-544-pm-notes.yaml, third note (RFIND-07)
   Gap: the note says the classify confirmation produced revision 4; the stored contract reads `revision: 3`, the bundle reports `revision=3` and `change.classified` carries revision 3 (classify writes only flags).
   Correction: the note should say revision 3.

## Decision routing

No `needs_human_input`: OQ-01..03 carry defaults consistent with the ticket and no pause flag is raised. RFIND-01, RFIND-02 and RFIND-05 are `change` decisions for the contract's work, docs and proofs sections; RFIND-03 suggests one additional OQ. No system or precedent-setting decision needs a record under `doc/decisions/**`. No prompt states the seven-check or fifteen-code counts, so NG-03 (no prompt change) is consistent with the repo.

## Next

Round 1 carried material findings, so round 2 is earned (`review rounds allowed` → `allowed=yes material_findings=2 ceiling=3`). The PM reopens the contract state with `jaiship workflow reopen GH-544 contract --reason RFIND-01` (naming RFIND-02 beside it); the change then re-enters `pre_code_read`, and round 2 is requested with `jaiship review rounds allowed GH-544 --reader pre-code-reader --round 2` before it starts.
