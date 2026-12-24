# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-661
Date: 2026-12-23
Pause Required: no

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Scope of Round 2
Targeted re-review of contract revision 2 -> 5 (commits `07e9e6b94`, `18eaabbb1`, `a98d2fb23`, resolves `25d7dca00..d5bf47a5f`, owner classify `09b310903`, branch rename to `feat/GH-661/required-ci-wall-clock-budgets`) and confirmation of RFIND-01..RFIND-07, plus new-defect scan. Bundle revision 5 (`sha256:51478644...180`), shape=phased, flags active environment-bound, contract, thin-coverage, irreversible. `jaiship review rounds allowed GH-661 --reader pre-code-reader --round 2` allowed=yes (material_findings=5, ceiling=3).

## Rechecks (bounded)
- `jaiship lint change GH-661` exit 0, verdict pass (warnings only: not-started paths, oversized corpus skipped, ci-mirror-missing on local commands). `jaiship plan validate GH-661` valid/full/readyForDevelopment=true. `jaiship preflight GH-661` exit 0. These runs appended gate.outcome events 41/42 to events.jsonl (tool-written, left uncommitted; this reader committed no state transition).
- `git branch --show-current` = `feat/GH-661/required-ci-wall-clock-budgets`; `git show 09b310903` = `ci(contract): classify the change flags`, `Role: owner`, `Contract-Revision: 3`; events.jsonl sequence 21 change.classified flag irreversible flags [irreversible] (no role field in payload; role is the commit trailer).
- `.github/workflows/ci.yml:10-14` push branches `[main, main-tools, feat/**, fix/**]`, pull_request `[main, main-tools]`; `tests/checks/ci-wiring.test.ts:137` pins them; `jaiship push --help` exists and `packages/cli/src/commands/push.ts` + `packages/core/src/app/dispatch-lane-push.ts` impose no workflow-state gate (branch resolved from pm-notes declaration + matching local branch; lane identity optional); `.opencode/agents/pm.md:27` allows `jaiship push *`; `.opencode/agents/pr-manager.md` has permission `github*` and `.ai/agent/pr-instructions.md` targets `main-tools`.
- `scripts/gate/battery-durations.ts:34-38` WALL_CLOCK list; `:539-544` `wallClockIgnorePatterns = [...BUNFIG_IGNORE_PATTERNS, ...WALL_CLOCK_BUDGET_SUITES]`; `:594-610` `pathIgnoreArguments` and main child `childArguments`; `:865-875` final serial child over WALL_CLOCK_BUDGET_SUITES. `package.json` scripts.test -> `bun run scripts/gate/battery-durations.ts run`; ci.yml `ts-test` at :345-368 runs `pnpm test`; `doc/spec/features/feature-quality-gates-and-pr.md:74` documents "The main `bun test` child excludes the declared wall-clock budget suites ... The final child runs ... over exactly the three declared suites". `bunfig.toml` pathIgnorePatterns `["tmp/**", "node_modules/**", "**/dist/**"]` (no suite exclusions).
- `tests/structure/ci-topology-pin.test.ts:114,118` (25 jobs; checkNames equality), `tests/structure/store-conformance-ci.test.ts:157` (25 jobs), `ci-wiring.test.ts:137-140`, `ci-checks.test.ts:1232-1263` (25 jobs, checkNames 13), `workflow-topology.json` checkNames 13 for ci-checks; all listed in PH-02/PH-03 paths and `cmd-structure-pins`.
- `tests/checks/ci-checks.test.ts:835` "TS_JOBS lists eighteen ...", `:1232` "the pin fixture, checkNames ..." match `cmd-ci-checks -t "TS_JOBS lists|the pin fixture|GH-661"`. All declared command files exist.
- `tests/conformance/dispatch/dispatch-parity-battery.test.ts` VFACT-06: 30 000 ms guards and two 60 000 ms timeouts (round 1 verified; AC-02/API-2 wording now matches).
- `tests/checks/doc-conformance.test.ts:13330-13470` GH-639 six-page phrase pins; `doc/decisions/TDR-0098-serial-wall-clock-budget-section-and-test-timeouts.md` status Proposed.
- `jaiship blockers list GH-661 --json`: 0 blockers/questions; owner irreversible sign-off remains the DoD owner gate recorded in contract `flag-disposition` note, not a readiness pause.

## Prior Findings Confirmation
- RFIND-01 resolved: `irreversible` is active (flags.active; event 21; owner-role commit 09b310903); `.changeset/**` maps to irreversible (.jaiship/config.yaml:247-248); surface-map reads active flags only (`scripts/checks/surface-map.ts:123-131,186,212`), so the surface check will not fail; contract flag-disposition note records rollback plan and DoD owner sign-off gate, and the ticket risk-surface sentence correction. (Minor factual imprecision in VFACT-14 recorded as RFIND-10.)
- RFIND-02 resolved: `tests/structure/ci-topology-pin.test.ts` and `tests/structure/store-conformance-ci.test.ts` are in PH-02/PH-03 paths, goal.scope.in, AC-03/AC-07, PROOF-03/PROOF-07 and `cmd-structure-pins`; checkNames handling is in API-1, AC-03, PROOF-03, DEC-04, PH-02-S02 and scope note.
- RFIND-03 partially resolved: VFACT-03 now states base CI ts-test executes both suites via the battery, and AC/DEC/API-2 record current behavior; however the post-transfer claim is false — see RFIND-08 (new).
- RFIND-04 resolved: branch `feat/GH-661/required-ci-wall-clock-budgets` matches `ci.yml` push `feat/**`; `jaiship push GH-661` is permitted to @pm with no state gate; `@pr-manager` can open the PR targeting `main-tools`; DEC-07/PH-03-S01 declare the push, early PR and seeded-delay sequence and record concurrency ordering ("once that run completes"). (Role attribution wording recorded as RFIND-09 useful.)
- RFIND-05 resolved: AC-03/AC-04/AC-05/AC-06, PROOF-03/04/05/06 and PH-03-S02 define branch (a) and branch (b) postures consistently; branch (b) reverts job/pins to 25 jobs and keeps the three-suite list; expected-job red block applies only in branch (a). Branch (a)'s transfer edit is broken for a different reason (RFIND-08).
- RFIND-06 resolved: AC-02/API-2/DEC-02 now say "two 60 000 ms timeouts and 30 000 ms guards"; matches VFACT-06/PROOF-02.
- RFIND-07 resolved: PH-04-S02 and AC-08/PROOF-08 name GH-639 six-page pins; DEC-08/NG-06/API-3/AC-08/PROOF-08 record TDR-0098 unchanged role and why, with owner decision act outside this change.

## Findings

1. RFIND-08 [material|major] plan_coverage / cross_artifact_consistency / system_spec_consistency — `chg-GH-661-contract.yaml#PH-03-S02` (line 256), AC-03 (line 49), AC-06 (line 52), API-2 (line 36), DEC-03/DEC-05, VFACT-03 (line 60), PROOF-06 (line 124)
   Gap: Branch (a) specifies only removing `tests/behaviour/daemon-foreground-stop-latency.test.ts` and `tests/behaviour/projects-performance.test.ts` from `WALL_CLOCK_BUDGET_SUITES` (PH-03-S02, API-2, AC-06) and claims "ts-test's battery no longer runs the two suites and the dedicated job is their sole CI execution". In `scripts/gate/battery-durations.ts:539-544`, the main child's ignore patterns are `[...BUNFIG_IGNORE_PATTERNS, ...WALL_CLOCK_BUDGET_SUITES]`, passed through `pathIgnoreArguments` (:607-610) into the main `bun test` child (:811-819); the final serial child (:865-875) runs only what remains in the list. Removing the two suites from `WALL_CLOCK_BUDGET_SUITES` therefore removes them from the exclusion list, so the parallel main child discovers and runs both files; `pnpm test` (package.json scripts.test), CI `ts-test` (:345-368) and `ts-aggregate` (`pnpm check`) keep running them — now in the contended parallel child, the exact hazard the change exists to remove — contradicting AC-03/AC-06/API-2/DEC-03/DEC-05/scope note/evidence-record claims and `doc/spec/features/feature-quality-gates-and-pr.md:74` ("main bun test child excludes the declared wall-clock budget suites"). `bunfig.toml` is explicitly unchanged (NG-04; bunfig pathIgnorePatterns holds only tmp/node_modules/dist), `PARALLEL_ISOLATED_SUITES` also runs in the battery, and no step declares another exclusion mechanism. PROOF-06 only asserts the list contents plus job presence, so it would pass while AC-03/AC-06's behavioral claim is false and ts-test still executes both suites.
   Suggested remediation target: contract
   Suggested fix: declare a working branch (a) exclusion mechanism — e.g., add a separate dedicated-CI suite list in `scripts/gate/battery-durations.ts` excluded from the main/isolated children and not spawned by the battery, adding its pins/tests to PH-03 paths and `cmd-gate-run`/`cmd-gate-select`; or revise NG-04/API-2 to allow the bunfig pathIgnorePatterns change and note the battery's `BUNFIG_IGNORE_PATTERNS` mirror — then align AC-03/AC-06/API-2/DEC-03/DEC-05/VFACT-03/PH-03-S02/PROOF-06 and the evidence record's post-transfer ts-test statement.

2. RFIND-09 [useful|minor] decision_capture — `chg-GH-661-contract.yaml#PH-03-S01` (line 251), DEC-07 (line 104), OQ-03 (line 114)
   Gap: PH-03-S01/DEC-07/OQ-03 say a temporary evidence-only commit "pushed by @pm ... injects a scoped delay ... then reverts it and pushes the reverted head", reading as @pm authoring and reverting a source/test change, which @pm's role rule forbids (`tests/checks/agent-role-conformance.test.ts:221`, "the PM never implements source directly"). The actual push/PR mechanism is feasible; only the author of the injection/revert commits is unstated.
   Suggested remediation target: contract
   Suggested fix: state that @coder/@committer authors and commits the scoped-delay injection and its revert through the commit primitive, and @pm pushes both heads; @pr-manager opens the early draft PR.
   Non-material reason: the push/PR roles and mechanism are now declared and feasible; the commit authoring resolves through existing PM delegation/commit conventions, and no gate depends on the wording.

3. RFIND-10 [cosmetic|nit] fact — `chg-GH-661-contract.yaml#VFACT-14` (line 83)
   Gap: VFACT-14's observed text says "the change.classified event at sequence 21 records flag irreversible, flags [irreversible], role owner, revision 2 (commit 09b310903)", but the event 21 payload carries only `flag`, `flags`, `revision`, `reason`, `changeRef`; `role: owner` is only the `Role: owner` trailer of commit 09b310903.
   Suggested remediation target: contract
   Suggested fix: cite commit 09b310903's `Role: owner` trailer as the owner-role record and event 21 as the flag record.
   Non-material reason: the substantive owner confirmation and active `irreversible` flag exist; no gate reads a role field from the event.

## Notes
- New material finding RFIND-08 blocks readiness; state reopen warranted for `contract` naming RFIND-08 (`jaiship workflow reopen GH-661 contract --reason RFIND-08`). Round 2 carries a material finding, so a further round may be requested with `jaiship review rounds allowed GH-661 --reader pre-code-reader --round 3` (tool ceiling 3).
- Findings recorded with `jaiship review finding add-batch GH-661 --round 2 --reader pre-code-reader --from-file readiness-review/readiness-iter-2-findings.yaml`; verdict recorded with `jaiship review verdict GH-661 --reader pre-code-reader --round 2 --verdict fail`. No `workflow next`/`reopen` was run by this reader.
