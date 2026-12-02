# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-423
Date: 2026-12-02
Pause Required: no

Facet convention: FAIL when the facet carries a critical or major finding; PASS when it carries only minor or nit findings (recorded below). Iteration 1; no prior readiness record exists, so nothing is marked persistent.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Counts: 1 critical, 2 major, 5 minor, 2 nit. Blocking: findings 1, 2, 3. Next remediation phases: delivery_planning (findings 1, 3, 4, 5), specification (findings 2, 7, 9), test_planning (findings 2, 6, 8).

## Findings

1. [critical] plan_code_area_coverage — chg-GH-423-plan.yaml#phase 6 (scope.files lines 417-423, verify lines 429-431, exit criteria 440-441), header "DECLARATION DISCIPLINE" lines 94-104, escalation trigger 4 (line 151); chg-GH-423-test-plan.md#§2, TC-CHGSET-057 preconditions (lines 1502-1507), TRSK-4, §7 rows 055-057
   Gap: The aggregate is pinned by six assertions in five suites, not "four delivered aggregate literals" in four suites. `tests/checks/milestone-gate.test.ts` (TC-GATE-001, lines 34-38, 41, 43, 66) asserts that the first five steps are the named checks, that `parts[5]` is the allowlist tripwire, that `memoryIndex === 6`, and that `parts.length === 16`. The plan inserts the pre-check step immediately before `pnpm test` (index 3; `pnpm test` moves to index 4), which breaks all four. Reproduced in memory against the real `package.json`: first-five `[true,true,true,false,false]`, `parts[5]=pnpm check:boundaries`, `memoryIndex=7`, length 17. The file is in no phase's scope and in no verify line; the DECLARATION DISCIPLINE asserts the other `scripts.check` readers are "membership and post-`test` order assertions only", which is false for this file. Escalation trigger 4 then forces a stop at phase 6 ("a re-pin touches a suite outside the four declared aggregate pins"), or the red surfaces only at the 28-minute phase-9 battery. Second undeclared pin: `tests/checks/ci-checks.test.ts` GH-422 block (lines 851-878) asserts `without` (the chain minus the seat-binding member) equals an exact 15-step list; with the new step it has 16. The plan names only "the pinned literal near line 706" and says "nothing else in them moves"; TC-057 names the same single line. (`script-surface` and `id-prefix-register-binding` do stay green under the insertion, as the plan claims; verified by the same simulation.)
   Suggested remediation target phase: delivery_planning
   Suggested fix: Add `tests/checks/milestone-gate.test.ts` to phase 6 `scope.files` and to both verify lines; name the GH-422 list as the second `ci-checks` pin; restate the population as five suites and six pins in the phase-6 comment, exit criterion 2, trigger 4 and the header; align test-plan TC-057 steps 1-2, TRSK-4, §2 and the §7 map.

2. [major] cross_artifact_consistency — chg-GH-423-spec.md#F-4 (line 152), AC-F4-1 (line 375), §16 (line 343), Flow 5 (line 195); TDR-0083#DC-5 (line 500) vs chg-GH-423-plan.yaml#N1 (lines 107-111), phase 7 comment (lines 458-459) and exit criterion 3 (line 498); chg-GH-423-test-plan.md#TC-CHGSET-062 (lines 1643-1657, 1671)
   Gap: The spec and the TDR place the guide sentence in the lifecycle guide's "delivery phase". The guide's delivery phase is `### 6) delivery` (line 301), where `@coder` executes the phases and `@runner` runs the gate commands. The plan and the test plan instead target the `**Delivery mode**` block (line 62): three bullets about commit-trigger ownership under "Branch and Commit Responsibility Model". TC-062 step 4 goes further and asserts `### 6) delivery` carries zero occurrences, so the case that proves AC-F4-1 forbids the spec's own reading; a literal check of the AC finds the delivery phase silent while TC-062 passes. The deviation is recorded only as plan placement note N1 and a pm-notes note; the spec was not reconciled.
   Suggested remediation target phase: specification
   Suggested fix: Prefer placing the sentence in `### 6) delivery` (it matches the spec, TDR DC-5 and the reader's path) and re-cut N1, phase 7 and TC-062 to that window. Otherwise amend spec F-4, AC-F4-1, §16, Flow 5 and TDR DC-5 to name the `**Delivery mode**` block explicitly, and drop TC-062's zero-count assertion over `### 6) delivery` so the AC's wording is not contradicted by its own test.

3. [major] cross_artifact_consistency — chg-GH-423-plan.yaml#phase 1 (verify line 199 and its comment 198; comments 185-186; header lines 5-13) vs the landed state 30fe4483c and chg-GH-423-pm-notes.yaml (landing correction, lines 253-278)
   Gap: Phase 1's verify expects `git status --porcelain -- .changeset` to print exactly one `?? .changeset/gh-423-release-gate-docs-only-minor.md` line. The changeset has been tracked since 30fe4483c and the command prints nothing (run from this session). The commit-intent comment says the record was "already landed by the delivery-planning commit" and the v1.1 header says the record "lands in its own commit": the record and the changeset landed together in 30fe4483c, and no delivery-planning completion staged either (pm-notes: `excluded.untrackedNotStaged` twice). The v1.1 header moved no verify line by design and the pm-notes says the expectation "becomes a tracked-file check", but the plan the coder executes does not: phase 1 is `kind: delivery` with nothing to deliver, a verify line that cannot match its stated expectation, and no statement that the phase produces no commit.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Replace the verify line with a tracked-file check (`git diff --name-status origin/main-tools...HEAD -- .changeset/` expecting exactly one `A\t` line, plus `git ls-files --error-unmatch .changeset/gh-423-release-gate-docs-only-minor.md`); correct the commit-intent comment to "landed as 30fe4483c together with the record; this phase verifies and commits nothing"; state the same in the phase summary and exit criteria.

4. [minor] plan_code_area_coverage — chg-GH-423-plan.yaml#phase 5 (lines 360-372), N2 (lines 112-115); chg-GH-423-test-plan.md#TR-5 (lines 203-208), TC-CHGSET-054 step 1 (lines 1383-1386)
   Gap: `tests/gate/gate-wiring-invariants.test.ts` TC-GWIRE-005 (lines 279-290) pins the runner's non-builtin import specifiers to exactly `["yaml"]`. If `runRunCommand` imports the pre-check entry into `scripts/gate/battery-durations.ts`, that delivered pin fails, and the plan allows only the count and slice assertions to move in that file. The production wiring must therefore spawn the entry, resolved relative to the runner's module location, because TC-054 runs the real `run` entry with `cwd = fixture` and a cwd-relative `scripts/checks/...` path would not resolve there. Neither artifact states spawn-versus-import or the path-resolution rule.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Add placement note N6: the production `preCheck` spawns the entry by a module-relative absolute path with `cwd = root` and never imports it into the runner; TC-GWIRE-005 stays untouched.

5. [minor] plan_doc_update_coverage — chg-GH-423-plan.yaml#DOC-UPDATE DECLARATION (lines 54-77) and phase 8 scope (lines 517-522); chg-GH-423-pm-notes.yaml#doc-risk register (lines 62-77); chg-GH-423-spec.md#A-5 (line 298)
   Gap: `.ai/rules/testing-strategy.md` is absent from the doc-update declaration. Its line 63 ("exits with the child's own code on green and on red") gains two pre-spawn exit classes with no child (1 missing-changeset, 2 cannot-classify), and its line 92 moving-base prohibition gains the release suite as a standing exception that A-5 says is "recorded in RSK-7 and in the phase-7 reconciliation". No page in the reconciliation list is the rule, and `@doc-syncer`'s scope (guide line 332) excludes `.ai/rules/**`, so the rule is never reconciled unless it is declared.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Declare `.ai/rules/testing-strategy.md` in the doc-update list and the pm-notes doc-risk register for the pre-spawn exit classes and the recorded exception, or state why it is deliberately untouched.

6. [minor] system_spec_consistency — chg-GH-423-test-plan.md#TC-CHGSET-071 step 3 (lines 1787-1789), §4 table (line 162), TRSK-1 (line 1958); chg-GH-423-plan.yaml#phase 4 exit criterion 4 (line 351)
   Gap: TC-071 is an automated permanent case and its step 3 compares the file to `git show MERGE_BASE:…`, a moving-base assertion that `.ai/rules/testing-strategy.md:92` forbids and that the test plan's own framing denies ("no branch state assumed"; "asserts a file's shape and bytes, not a verdict about this branch"). It is redundant with the delivered suite's byte-identity guarantee and with delivery-time TC-070. The plan correctly keeps TC-070 out of permanent invariants but encodes this second one in phase 4.
   Suggested remediation target phase: test_planning
   Suggested fix: Drop TC-071 step 3; keep the shape assertion and the tree-local `git status --porcelain` check; align phase 4 exit criterion 4.

7. [minor] cross_artifact_consistency — chg-GH-423-spec.md#§8.5 (lines 250-255); chg-GH-423-plan.yaml#phase 5 comment (lines 360-366); scripts/gate/battery-durations.ts#PRE_SPAWN_FAILURE_EXIT_CODE (lines 47-48), runBattery docstring (lines 533-541)
   Gap: The runner carries exit 1 for missing-changeset while its documented pre-spawn code is 2 ("The exit code a documented pre-spawn failure exits with"; "the exit code is always the child's"). Exit 1 from `pnpm test` therefore also means "no tests ran", and exit 2 is shared by cannot-classify, setup failures and a child returning 2. Spec F-3, TDR DC-4, the plan and TC-050/051 all state the carry, so no artifact changes silently against another; but §8.5 lists only the docs-only verdict change, and the plan does not tell the coder to update the constant's comment and the docstring in the file it edits. Lifecycle routing to `@fixer` is covered by F-4's gate-command guidance, so no pause.
   Suggested remediation target phase: specification
   Suggested fix: Add the exit-code semantics to §8.5; add a phase-5 note to update the docstring and the constant's comment in the same commit.

8. [minor] test_traceability — chg-GH-423-spec.md#NFR-1 (line 261), A-4 (line 297); chg-GH-423-test-plan.md#TC-CHGSET-028 (lines 888-937), TA-1 (line 1969), OQ-4 (line 2003)
   Gap: "Reference host" is undefined; TA-1 redefines it as "the host the gate runs on", which includes the GitHub-hosted `ts-test` and `ts-aggregate` runners, so a hard wall-clock bound gates every PR, and the declared remedy ("escalate the host") names no host for a CI flake. OQ-4's premise ("running concurrently with other test files in the same process pool") is unverified: `bunfig.toml` sets no concurrency, so Bun runs files sequentially in one process. The contract is executable as written (synchronous spawn around `performance.now`, a known-good warm-up, three samples, no retry); the median assertion is implied by the every-sample one.
   Suggested remediation target phase: test_planning
   Suggested fix: State the host set the case asserts on and the CI-flake escalation route; correct OQ-4's premise.

9. [nit] cross_artifact_consistency — chg-GH-423-spec.md#§18 (line 385) vs chg-GH-423-plan.yaml#PHASE ORDER (lines 25-35)
   Gap: The spec lists the wiring before the suite adoption; the plan lands the adoption first (declared with rationale in the plan header and the pm-notes; the TDR Implementation Plan matches the plan). The dependency order is sound: nothing is wired before what it calls exists. The stated reason (TC-046's vocabulary) is weak, since the wiring cases read the message from phase 3's entry rather than from the suite; only the spec text still states the other order.
   Suggested remediation target phase: specification
   Suggested fix: Align §18 or state that the plan may reorder within a declared rationale.

10. [nit] cross_artifact_consistency — TDR-0083#governance.contributors (line 33)
    Gap: cites "the GH-423 plan v1.0"; the plan is v1.1.
    Suggested remediation target phase: delivery_planning
    Suggested fix: Correct the citation when the record is next touched at owner acceptance; not blocking.

11. [nit] spec_completeness — chg-GH-423-spec.md#§22 (line 412), §4.1 KPI row 1 (line 70)
    Gap: "Fails fast and cheaply" holds for the battery, not for the lane clock: `pnpm test` runs `pretest: pnpm build` before the runner, and `pnpm check` runs lint, format and typecheck (with its build) before the pre-check step, so the time to the verdict is minutes although the invocation is under one second and the battery never starts. The ticket's wording is satisfied; the residual is unstated.
    Suggested remediation target phase: specification
    Suggested fix: State the build residual in §22.

## Verified State (evidence, not trust)

- Branch `feat/GH-423/release-gate-docs-only`; `origin/main-tools` = `db6529f74` = merge base. Branch diff outside the change folder: the changeset, `doc/decisions/00-index.md`, `doc/decisions/00-register.md`, `TDR-0083-…md` (all four declared in phase 1 scope). Working tree: pm-notes modified (read from disk).
- `bun test tests/checks/decision-record.test.ts tests/checks/doc-conformance.test.ts` → 83 pass, 0 fail. TDR-0083 status `Proposed`, `decision_date: null`, index row directly after TDR-0082 with binding-design prose, register topic row after "Release model".
- `bun test tests/checks/privacy-release.test.ts -t "TC-RELEASE-001"` → 4 pass, 0 fail. `changesets-group` → OK. `git diff --name-status origin/main-tools...HEAD -- .changeset/` → exactly one `A` line; `install-lifecycle-minor.md`, the gh-424 changeset and `config.json` byte-identical to the base.
- `git status --porcelain -- .changeset` → empty (finding 3).
- `jaiship plan validate GH-423` → `verdict=valid`, `readyForDevelopment=true` (schema level; findings 1-3 are beyond schema validation). Plan arithmetic checked: 8 phases, 14 triggers, 34 scope entries (32 distinct), ownership ledger 14 ACs and 50 TCs.
- `jaiship phase list GH-423` from this session → `phases: {}`, `verifiedEmpty: false`, prior-identity-fallback in effect: the registry could not be read from this session, so the four completions (clarify_scope, specification, test_planning, delivery_planning) are corroborated only by the pm-notes timestamps on disk. Not an artifact finding.
- `bun run scripts/checks/id-prefix-register.ts` → OK, 0 findings; the `TR-`, `TA-`, `TRSK-` prefixes have 66 precedents under `doc/changes/**`.
- CI preconditions for TC-058 hold today: `ts-test` and `ts-aggregate` check out with `fetch-depth: 0` and run `git fetch --no-tags origin main-tools`. `dist/`, `packages/*/dist/`, `tmp/`, `node_modules/` are git-ignored, so build output never enters the changed-path set.

## Scrutiny Points (the ten questions put to this gate)

1. Plan order against spec §18: dependency order sound; deviation declared in the plan header and pm-notes; spec §18 not aligned (nit 9).
2. OQ-4: the latency contract is executable; the host set is undefined and CI is implicitly inside it (minor 8). OQ-5: the decomposition is faithful: structural position (055), real `&&` stop semantics by executing the real prefix with a recording `pnpm` stub and an absent sentinel (056), and runner no-spawn by two independent signals (050/054); the full-chain run stays a §10 delivery-time obligation.
3. A-5: the justification is complete for the delivered suite (A-5, RSK-7, OQ-2, TDR DC-6 and its revisit trigger). The plan keeps TC-070 out of permanent invariants, but TC-071 step 3 adds a new moving-base assertion to a new permanent suite (minor 6); the lane-clock residual is unstated (nit 11).
4. Exit code: reconciled across spec F-3, TDR DC-4, plan and TC-050/051; §8.5 and the runner's docstring are not updated (minor 7). Not a silent change between artifacts.
5. Phase 8's declaration is a legitimate reconciliation-input declaration: plan scope is declaration data for `plan diff` and the commit primitive, the lifecycle phase-7 commit of those pages needs the declaration, and exit criterion 5 records the input list. The one-directional audit (every changed path is declared) holds. No violation.
6. Coherent in intent ("verify and re-land nothing") but the phase-1 verify expectation and two comments contradict the landed state (major 3).
7. Not all readers accounted for: `milestone-gate.test.ts` (four pins) and the second `ci-checks` list (critical 1). `script-surface`, `id-prefix-register-binding`, `capsule-ci-parity`, `ci-wiring`, `harness-ci-parity`, `namespace-gate-binding`, `memory-lint-wiring`, `memory-bootstrap-templates` and `build-artifact-entry` are membership or relative-order only and stay green (the first two verified by simulation). No delivered assertion is weakened by the plan's text; the under-count makes an undeclared re-pin necessary.
8. Both ticket criteria are covered: "publishable edits with no changeset fail in under a second, naming it" → AC-F1-1 with F-2 and F-3; "a docs-only branch still passes" → AC-F1-2, AC-F1-3, AC-F2-3. The three required behaviours → F-5, F-4, F-2/F-3. Beyond the ticket: "publishable" expands from `packages/` minus testkit to everything outside DOC-1..DOC-5, so previously passing deliveries that touch `scripts/**`, `tests/**`, `.opencode/**`, `.ai/rules/**`, root configuration, `LICENSE`, `SECURITY.md`, `CONTRIBUTING.md` or `.gitignore` now fail. This is declared (DEC-1, §8.5, TDR DC-1, TA-5) and routed to owner acceptance at PR review: a recorded decision, not an invention.
9. TDR-0083 is the right home (repository-internal gate and release policy; TDR over ADR per its type note; R2 because it sets precedent); its D1-D4 map onto DEC-1, DEC-2/3, DEC-4 and DEC-5; `Proposed` with human acceptance at PR review matches the TDR-0082 precedent and the index prose; the register row is a disclosed choice; 83/83 green. Nit 10.
10. File names, the default base (`origin/main-tools`), the fixture strategy (`gate-423-*` hermetic repositories, `--base main` everywhere except TC-054's production-default arm), the phrase contract (P1) and the manual cases (070, 072) agree across test plan and plan. The one contradiction is the guide window (major 2).

## Decision Routing

- No `needs_human_input`. The documentation-only boundary is system-level and precedent-setting and is already carried by TDR-0083 (`Proposed`, owner acceptance at PR review), so no new decision record is requested.
- `change` decisions (the plan order, the phase-1 landing correction) are recorded in pm-notes `notes:`; the pm-notes tool-defect entry explains why the typed store is empty.
- DoR findings reopen `delivery_planning`, `specification` and `test_planning` only. No `delivery` reopening.
