# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-615
Date: 2026-12-20
Pause Required: no

Reader: readiness-reviewer (pre-code-reader), round 1, first reading.
Contract revision read: 32 (bundle `sha256:4a4164b5…8840`, served per section through `context get`).
HEAD at read: `ab3f07490` on `fix/GH-615/gate-battery-wall-clock-budgets`, base `main-tools` at `b35cc5f44` (0 behind, 38 ahead).
Shape: phased; flags environment-bound, contract, thin-coverage.
Ticket: GH-615 OPEN, "M6: Efficient change delivery", labels bug/change/priority:high, one owner comment (the TC-POL-CFG-003 locator).
Prior readiness records: none. `review finding list` before this round: 0 findings.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Two root causes are material (RFIND-01, RFIND-02); the other three are useful and fail no facet.

## Reproduction

Command policy (`.jaiship/config.yaml` `commandPolicy.allow`, read from the merge base): `bun test`, `bun run scripts/checks`, `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries`, `git diff`. Only `bun test` probes and read-only `jaiship`/`git`/`gh` reads were run. No source file and no contract section was edited.

Established:

- Ticket facts. `bunfig.toml:1-11` has no timeout key; `package.json:14` `test` is `bun run scripts/gate/battery-durations.ts run` and `:27` `pretest` is `pnpm build`; Bun 1.4.4, `--timeout` default 5000 (VFACT-01). The runner builds one child per run (`battery-durations.ts:482,617-623`) and `run-affected` two steps (`:1211-1214,1298-1307`) (VFACT-02).
- The clock-reading invocation (the owner's open question). `tests/behaviour/provider-policy-adoption.test.ts:409` TC-POL-CFG-003 has two tests. The second (`:485-497`) runs `provider resolve --json` twice (`current-only`, `bothPresent`) through `runThroughEntrypoint` (`:416`), which builds `createProductionComposer` at `:440` with no `clock` fact and passes `clock: { now: () => NOON_MS }` only to `runEntrypoint` at `:456`. The composer falls back to `Date.now()`/`new Date()` (`production.ts:3725-3726`) and feeds `clock: { nowMs }` to the provider composition (`:14095`); the engine stamps park `createdAtMs: nowMs` (`engine.ts:531,718`). The entrypoint clock reaches only `CliDependencies` (`entrypoint.ts:483`). So both invocations of the byte-equality test read the wall clock; `NOON_MS` affects envelope timing only (VFACT-03). Peak windows: 01:00-04:00 and 06:00-10:00 UTC, Mon-Fri, with the stated buffers (`.jaiship/config.yaml:158-162`); the same file's TC-WDAY-028 already parks the chain at a Friday 07:00Z injected clock (`:1784-1792`), so AC-03's scenario is realizable and the fix is test composition only (VFACT-04).
- `bun test tests/behaviour/daemon-foreground-stop-latency.test.ts`: 1 pass, 0 fail, 1.68 s, samples 232.5-235.5 ms against the 250 ms budget (VFACT-05). `bun test` on the two peak-pause suites: 14 pass (VFACT-09). `bun test tests/gate/battery-durations-run.test.ts tests/gate/gate-wiring-invariants.test.ts`: 41 pass. `bun test tests/behaviour/provider-policy-adoption.test.ts`: 37 pass.
- Bun mechanics (VFACT-07), re-probed under `/tmp/opencode`: `--path-ignore-patterns` replaces the bunfig list and takes one glob per occurrence, a bare file path works as a pattern, named files execute in sorted order, a second child's `--update-timings` rows merge into the first child's file, a bunfig `[test] timeout` is ignored and the CLI `--timeout` is honoured. One clause did not reproduce (RFIND-01).
- Read facts: `doc/spec/features/feature-verify-gates.md:653` and `scripts/checks/changeset/classification.ts:154,163` (VFACT-12); `tests/behaviour/state-fence-wait.test.ts:267,353,376` and the GH-532 pm-notes red at 10 712 ms (VFACT-15); the four documents' single-child statements and front matter (VFACT-10); #591 CLOSED, #582 OPEN; `main-tools` has not moved since the base.
- The test tree: 1 984 `*.test.ts` files under `tests/` (behaviour 1350, checks 257, structure 238, golden 70, conformance 48, acceptance 12, gate 7, boundaries 2); none under `packages/*/test/`.

Not established (a gap, not an assumption):

- The 22-record window, the host load figures and the GH-571/GH-603 readings are the ticket's and the retrospective's; not re-read here (as VFACT-11 says).
- The park-decision red itself: 2026-12-20 is a Sunday, outside every declared window, so the suite is green today; only its mechanism was reproduced.
- `--max-concurrency=1` binding only `test.concurrent` was not re-probed.
- `step done` admission on a path-only red lint was not executed (it is a write); RFIND-03's non-materiality rests on the documented rule (`workflow.md:147`) and the lint source (`lint-change.ts:889-910`).

## Findings

1. [material|major] cross_artifact_consistency, plan_coverage — contract#VFACT-07 (also DEC-01, API-1, AC-01, PROOF-01, PH-01-S02) and TDR-0097#D-1 item 3 (lines 233, 355, 386) — RFIND-01
   Gap: "a declared path matching no file exits 1" holds only when every named path is missing. `bun test nope/missing.test.ts` exits 1; `bun test x.test.ts y.test.ts nope/missing.test.ts` exits 0 and runs the rest, as do the `./nope/…` form and a `tests/...` path. DEC-01, API-1, AC-01 and PROOF-01 attribute the stale-declaration guard to the child's exit code, and TDR-0097 says "a stale declaration is red, not silently narrower". PH-01-S02 names no runner-side existence check and TC-01 observes only the injected child runner, so the guard is either absent (a renamed suite runs nowhere and the run exits 0) or asserted vacuously.
   Suggested remediation target: contract, plus the PM-owned record.
   Suggested fix: correct VFACT-07; state in DEC-01 and API-1 that the runner verifies every declared path exists through an injectable seam and fails naming the missing path; add the mechanism to PH-01-S02 and the seam-driven assertion to PH-01-S01; correct TDR-0097 D-1 item 3.

2. [material|major] spec_completeness, ac_quality, plan_coverage, plan_code_area_coverage — contract#AC-02 (also API-4, DEC-03, PROOF-02, PH-02) and TDR-0097#D-2 — RFIND-02
   Gap: AC-02 states the ticket's universal ("none relies on Bun's 5 000 ms default") while the scan's reach is deferred to delivery ("only as far as its rules follow imports", "as far as practical", PROOF-02 `notProven`, TDR-0097 `TO-CONFIRM`), and PH-02 is sized on the file-lexical 104 files. By import closure (an over-approximation of runtime reach) 114 test files at one import level and 196 transitively name no spawn API, import a support module that does, and declare no timeout. `tests/fixtures/projects/temp-repos.ts:33` (`spawnSync("git", …)`) is imported by 48 test files, 37 without a timeout; `tests/behaviour/commit-support.ts:115` (`execFileSync("git", …)`) by 3 of 3. Six of them sit in `tests/golden/` (5) and `tests/boundaries/` (1), which PH-02 does not declare. A file-lexical scan is green with zero findings while those tests stay on the default; an import-following scan cannot be remediated inside the declared paths.
   Suggested remediation target: contract.
   Suggested fix: decide the reach in AC-02, API-4, DEC-03 and PROOF-02. Either the scan resolves relative imports under `tests/**` transitively and PH-02 declares `tests/golden/` and `tests/boundaries/` with the re-stated base-red size, or AC-02 is narrowed to the file-lexical scope with the helper-reached class recorded as a non-goal or OQ the owner accepts. Mirror the choice in TDR-0097 D-2.

3. [useful|minor] decision_capture, plan_coverage — contract#VFACT-14 (also DEC-06, NG-04, OQ-01, PH-05, PH-06) — RFIND-03
   Gap: TDR-0097 landed in `ab3f07490` after revision 32 was set (`25170ab14`). VFACT-14's "still untracked … for PM commit", DEC-06's rationale and OQ-01's answer are stale, and PH-05/PH-06 declare the landed record `access: write / edit: add`. `jaiship lint change GH-615` at `ab3f07490` fails its `paths` gate with `change.paths.unmodified` at `work.phases[0].paths[0]` (mechanical RFIND-77, capsule event 51) where it passed with a warning at `25170ab14` (event 49): `lint-change.ts:889-910` treats any declared write path in the diff as delivery started, so the handoff's "lint change pass" no longer holds at HEAD.
   Suggested remediation target: contract.
   Suggested fix: correct VFACT-14 and DEC-06; declare the landed record `access: read` in PH-05/PH-06, which returns pre-delivery lint to `change.paths.not-started`; drop the "committed by PM" confirmations from PH-05-S03 and PH-06-S03.
   Non-material because: `edit: add` stays true against base, the requirements the stale fact supports are already met by `ab3f07490`, and `step done` admits a path-only red lint when reconciliation would empty a phase (PH-01 to PH-04 and PH-06 here).

4. [useful|minor] system_spec_consistency, spec_completeness — contract#AC-04/AC-05 (also DEC-05, PROOF-05) — RFIND-04
   Gap: the ticket's NFR row "a failed budget test names its timeout and measured value" is addressed for TC-DAEMON-121 only. `tests/behaviour/projects-performance.test.ts:93-94,147,202` asserts bare `expect(p95(...)).toBeLessThanOrEqual(...)`, while AC-05/PROOF-05 require four pages to state "the observability requirement" and TDR-0097 D-3 generalizes the rule to every elapsed-time-bound test.
   Suggested remediation target: contract.
   Suggested fix: extend DEC-05's message rule to the projects-performance p95 assertions, or word the doc statement as scoped to the daemon suite.
   Non-material because: the ticket carries the row as an NFR without an acceptance criterion, and Bun's default assertion output already names the measured value and the bound.

5. [useful|minor] ac_quality, test_traceability — contract#AC-02 floor clause (also DEC-03, PROOF-02) — RFIND-05
   Gap: "any new declaration is at least 30 000 ms … existing declared timeouts are preserved" has no proof obligation; PROOF-02 requires only an explicit positive timeout and disclaims the values, and "new" versus "existing" is not decidable by a tree scan while the tree holds preserved sub-floor test timeouts (for example `}, 20_000);` at `tests/behaviour/watchdog-teardown.test.ts:107`, `tests/golden/watchdog-output.test.ts:167`).
   Suggested remediation target: contract.
   Suggested fix: make the floor a diff-review obligation on PROOF-02 (every timeout the diff adds is at least 30 000 ms), or move it out of AC-02's statement into DEC-03.
   Non-material because: the floor is the contract's own rule, not a ticket requirement, and is checkable on the delivery diff.

## Considered and not raised

- The declared list is three hand-maintained suites; `state-fence-wait` and other elapsed-bound suites stay in the main child. The ticket names the three suites, VFACT-07 shows the section isolates nothing from sibling-lane load, and DEC-02 and TDR-0097 record the residual.
- `last_updated: 2026-12-19` is pinned ahead of the edit date, which follows the repository's convention (the GH-591 doc-conformance case pins the same date).
- A real-Bun exclusion is not proven by TC-01 (injected runner only). The ticket's own check is "a behaviour test reading the battery's declared run order or flag output", and a bare file path does work as an ignore pattern (probe 9).
- PH-01 edits `run-affected`, but the `tests/gate/affected-*.test.ts` suites are in no verify cite; the aggregate covers them.

## Open items (not findings)

- Owner-role flag proposals (`protected-path`, `irreversible`, `data`, `security`) are unconfirmed; all eight proposals are history-derived through `doc/decisions/00-index.md`. PH-06 adds `.changeset/**`, which the surface map lists under `irreversible`, so the owner's irreversible sign-off (rollback plan add-on) is required before completion; the rollback statement is in the contract (API-5).
- Disclosure: this round's reproduction ran `jaiship lint change GH-615`, which appended capsule event 51 (a `change.lint.v1` outcome with a path-only red `paths` gate at `ab3f07490`). It was committed with the findings in `bb8dcf8ae`. The first `step done` will name `jaiship lint change GH-615` as stale either way.

## Record

- Findings: `readiness-review/readiness-iter-1-findings.yaml`, recorded by `jaiship review finding add-batch GH-615 --round 1 --reader pre-code-reader` (commit `bb8dcf8ae`).
- Verdict: `jaiship review verdict GH-615 --reader pre-code-reader --round 1 --verdict fail` (commit `cae7414c5`; `round_earned=yes`, round 2 allowed, ceiling 3).
- State after the round: `pre_code_read`; guard "no material finding stands" is not met (RFIND-01, RFIND-02). No state was reopened by the reader. Next: `jaiship workflow reopen GH-615 contract --reason RFIND-01`.
- This record and the findings file are untracked in the lane worktree: `jaiship commit GH-615 --wait-ms 120000` refuses `commit.staging-blocked-untracked`, because standalone mode with a plan present scopes staging to the declared phase paths (`packages/cli/src/commands/commit.ts:431-437`). A `--phase`/`--from-phase` commit or the pull request sweeps them with the change folder.
- Full reproduction log (local, git-ignored): `.local/readiness-round1-full.log` under this change folder.
