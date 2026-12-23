# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-662
Date: 2026-12-23
Pause Required: no

Reader: readiness-reviewer (pre_code_read, round 1)
Contract: revision 4, bundle sha256:25f3e32eb18febcd3a52b65297b28697ac1d8f77d2995d6926ec3af602384e56
Tree read: base main-tools 0f1d5eb11 / branch fix/GH-662/isolate-plugin-generation-and-pack-checks
at dc3b8bb74 (contract artifact commit), review findings commit f4b82bd0e.
Shape: flagged (irreversible from `.changeset/**`), 2 phases, tier full.
Ticket: GitHub #662 read in full (body and three ready comments, milestone M6 attached).

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Three material findings (RFIND-01..03) and three useful findings (RFIND-04..06) fail two
facets; useful findings are recorded, fail no facet, and earn no further round.

## Findings

1. [material|major] cross_artifact_consistency — contract#criteria.AC-01, criteria.AC-02, proofs.PROOF-01, proofs.PROOF-02, work.PH-01-S02, work.PH-01-S03 (RFIND-01, `contract`)
   Gap: AC-01/PROOF-01/DEC-03 require the legacy live-output control to fail the same
   assertion, and AC-02/PROOF-02/PH-01-S03 require the preserved default no-override
   regeneration to be covered, but neither says those live-output paths must run in an
   isolated copy. `scripts/build-claude-plugin.sh:108,383,534` writes and `rm -rf`s the
   live `.ados-claude` tree; `tests/checks/contract-plugin-current.test.ts:102-107` currently
   invokes the live generator, and `tests/checks/milestone-prompts.test.ts:236` and
   `tests/checks/provider-policy-adoption-prompt-scan.test.ts:345` still do. As written the
   coder can exercise the legacy control/default regeneration against the live checkout,
   reintroducing the exact writer race this ticket removes (ticket Defect: "no test writer
   mutates the checkout") and contradicting the goal "Tests stop mutating the live checkout".
   Suggested remediation target: contract
   Suggested fix: require the legacy control and default-regeneration assertions to run in a
   temp copy of the repo/package (the existing contract-plugin-current one-line control
   pattern) and state in PROOF-01/PROOF-02 that live `.ados-claude` and `packages/*` remain
   unchanged across every test invocation including controls.

2. [material|major] test_traceability — contract#criteria.AC-01, proofs.PROOF-01, proofs.TC-01, decisions.DEC-03, work.PH-01-S05 (RFIND-02, `contract`)
   Gap: AC-01/PROOF-01/TC-01 require holding each writer at its output boundary while "a real
   live-tree reader" inspects the checkout, but the contract names neither the real reader
   nor the hold mechanism, and PROOF-01's predicate observes only digest/path snapshots. A
   test that snapshots before/after, or runs a stub reader that only lists files, passes
   while the ticket's held-instant real-reader requirement (ticket AC-01 and Why: identical
   before/after status does not establish the tree was unchanged during the run) is unproven.
   Real live reader seams already exist: `scripts/checks/forbidden-literals.ts` `scan(ROOT)`
   (used at `tests/checks/forbidden-literals.test.ts:53,79`),
   `tests/checks/privacy-release-support.ts` `liveReleaseVerdict(ROOT, BASE)`, and the
   ci-topology/ci-bindingness validators (`tests/checks/namespace-gate-binding.test.ts:49-60`).
   Suggested remediation target: contract
   Suggested fix: name the reader(s) the regression must invoke at the held instant and the
   hold seam (for example a test-owned PATH shim for mkdir/pnpm or an injected spawn seam)
   that pauses each writer at its output boundary; add "the named real reader ran while the
   writer was paused" to PROOF-01/TC-01.

3. [material|major] test_traceability — contract#criteria.AC-02, proofs.PROOF-02, proofs.TC-02, work.PH-01-S03, work.commands cmd-generator-current; tests/checks/milestone-prompts.test.ts:236, tests/checks/provider-policy-adoption-prompt-scan.test.ts:345 (RFIND-03, `contract`)
   Gap: PH-01-S03 modifies both remaining live generator test callers to use scratch, but
   AC-02/PROOF-02/TC-02 name only `tests/checks/contract-plugin-current.test.ts` and the shell
   test, and PH-01-S03's verify cites only `cmd-generator-current` (contract-plugin-current)
   plus the non-gating `ts-test` gate. No requiredForMerge proof runs or statically checks
   those two callers, so leaving either live writer in place passes every required proof
   while the documented benchmark race source (GH-639 benchmark p3/p4 failures naming
   milestone-prompts and provider-policy-adoption) persists and the ticket requirement "tests
   stop mutating the live checkout" stays unproven.
   Suggested remediation target: contract
   Suggested fix: extend AC-02/PROOF-02/TC-02 (or add a proof) to assert deterministically
   that all three generator callers use scratch and leave live `.ados-claude` unchanged, and
   add `bun test tests/checks/milestone-prompts.test.ts tests/checks/provider-policy-adoption-prompt-scan.test.ts`
   to work.commands and PH-01-S03 verify (paths exist on base; `bun test` is allowed at
   `.jaiship/config.yaml:218`).

4. [useful|minor] plan_code_area_coverage — contract#work.PH-01.paths, work.PH-01-S05.paths (RFIND-04, `contract`)
   Gap: work.PH-01.paths and work.PH-01-S05.paths list
   `tests/checks/forbidden-literals.test.ts`, `tests/checks/privacy-release.test.ts` and
   `tests/checks/namespace-gate-binding.test.ts` with `access: read` and `edit: modify`,
   contradicting PH-01-S05's action "keep the three live readers in place", AC-04's unchanged
   reader list/controls, and the ticket scope (readers are read-only controls, not in-scope
   edits).
   Non-material reason: material if a coder or plan consumer treats `edit: modify` as
   authorization to change reader suites or their negative controls out of scope, or if
   lint/path diff flags the reader files as modified.
   Suggested remediation target: contract
   Suggested fix: set `edit: read` (or remove them from the modified path lists).

5. [useful|minor] system_spec_consistency — doc/spec/features/feature-claude-plugin-generation.md:42,53; doc/spec/features/feature-monorepo-scaffold-toolchain.md:9,169; contract#criteria.AC-02, criteria.AC-05, work.PH-02-S01, work.PH-02-S02 (RFIND-05, `contract`)
   Gap: Both specs PH-02 must reconcile contain pre-existing false counts that PH-02-S01/S02
   orders kept: the plugin spec says "42 generated files in total ... exactly the 24 agents,
   the 18 skills, and the manifest" while AC-02 and the tree have 43 files
   (`find .ados-claude -type f | wc -l` = 43: 24 agents, 18 skills, plugin.json), and the
   monorepo spec says the aggregate check chains eighteen steps while `package.json:23`
   chains twenty-one (the listed sequence omits contract-schema-examples, surface-map and
   retired-phase-callers).
   Non-material reason: pre-existing spec count errors do not change behaviour or gate
   outcomes; material if the new GH-662 doc-conformance pin freezes a false count or a
   reviewer treats F-1 as authoritative for AC-02's 43-file comparison.
   Suggested remediation target: contract
   Suggested fix: during PH-02 correct 43 and 21 (or record a separate ticket) and ensure the
   new GH-662 doc-conformance case does not pin the false counts.

6. [useful|minor] decision_capture — contract#decisions.OQ-01, decisions.DEC-02, goal.scope.API-2; scripts/checks/exports-parity.ts:106; tests/checks/exports-parity.test.ts:15-19 (RFIND-06, `contract`)
   Gap: The ticket NFR says "scratch uses host temp", but OQ-01's default lets the generator
   use host temp or the repository-ignored tmp/tmpdir root and lets exports-parity stay under
   `root/tmp/tmpdir`; the landed GH-546 `checkPackage` at `scripts/checks/exports-parity.ts:106`
   and `exports-parity.test.ts:15-19` rely on a repo-local copy so `pnpm exec attw` resolves
   the workspace binary.
   Non-material reason: the repo-local root is git-ignored and the ticket Preferred order
   directs reusing GH-546's landed scratch packing; material if the host-temp NFR is enforced
   literally or repo-local tmp residue affects live-tree scans or cleanup.
   Suggested remediation target: contract
   Suggested fix: resolve OQ-01 explicitly: pin generator test scratch to host temp and record
   the exports-parity tmp/tmpdir reuse as an accepted deviation (or move it to host temp while
   resolving attw from the workspace) and assert cleanup removes only the call's own directory
   and never the shared scratch root.

## Reproduction

Ticket read: `GITHUB_TOKEN="$(gh auth token)" gh issue view 662 --json title,body,comments,milestone,labels`
returned the full body (story/defect/why/AC-01..AC-04/scope/context map/NFRs/known facts/
dependencies/related/risk/release) and three ready comments (2026-12-23) recording the GH-546
cross-reference and revalidation after GH-546.

Bundle/state reads (offline path; tracker ticket section reported missing, fetched separately):
- `jaiship context bundle GH-662 --for pre-code-reader --ref GH-662` printed shape=flagged
  flags=irreversible state=pre_code_read revision=4 bundle sha256:25f3e32eb18f...; sections
  fetched with `jaiship context get GH-662 --section <goal|facts|criteria|decisions|proofs|work|flags> --role pre-code-reader`.
- `jaiship plan validate GH-662` -> verdict=valid artifact=yaml:chg-GH-662-contract.yaml tier=full readyForDevelopment=true.
- `jaiship lint change GH-662` -> pass (gateOutcome appended; measures/paths/commands warnings only).
- `jaiship workflow status GH-662` -> state=pre_code_read shape=flagged flags=irreversible.
- `jaiship review finding list GH-662` before round -> findings 0.
- `jaiship review rounds allowed GH-662 --reader pre-code-reader --round 1` -> allowed=yes material_findings=0 large=no ceiling=2 escalation=no.

Facts reproduced by read/command:
- `find .ados-claude -type f | wc -l` -> 43; agents 24; skills 18; manifest
  `.ados-claude/.claude-plugin/plugin.json`: matches AC-02's 43-file tree and contradicts the
  plugin spec's "42 generated files" at lines 42,53.
- `scripts/build-claude-plugin.sh:108,383,534` hard-codes `OUTPUT_DIR="${REPO_ROOT}/.ados-${TOOL}"`
  and `build_plugin` removes/regenerates it (VFACT-01 confirmed).
- `tests/checks/milestone-prompts.test.ts:236`, provider-policy-adoption-prompt-scan.test.ts:345
  and contract-plugin-current.test.ts:106 invoke the generator against ROOT with no output
  override (VFACT-02 confirmed); the existing one-line control copies `.opencode` and the
  script into `tmpdir` (contract-plugin-current.test.ts:240-270).
- `scripts/.tests/test-build-claude-plugin.sh` sources the generator and builds into
  `${_test_tmpdir}/fresh-plugin` in `test_committed_plugin_matches_fresh_build` (VFACT-03
  confirmed); CI `verify-claude-build`/`bash-tests` not run live.
- `git show 160d90d6d -- scripts/checks/exports-parity.ts` confirms GH-546 landed the
  `root/tmp/tmpdir` scratch copy, `cpSync` excluding node_modules, `attw --pack . --profile
  esm-only` in the copy, label/exit/detailExcerpt failure line and `finally rmSync(directory)`;
  `tests/checks/exports-parity.test.ts` has only validate(ROOT), mutated-declaration and
  missing-dist cases (VFACT-04 confirmed; no malformed-package or live-path listing case).
- `scripts/gate/battery-durations.ts:46,54-58` declares DEFAULT_TEST_PARALLEL_WORKERS=2 and
  PARALLEL_ISOLATED_SUITES exactly the three live readers; `tests/gate/battery-durations-run.test.ts`
  passed 39/39, 0 fail, 0.794s (VFACT-05 confirmed).
- `tests/checks/doc-conformance.test.ts` passed 235/235, 0 fail, 13.30s; matches VFACT-10's
  13.6s observed base timing and confirms the current doc-conformance base is green.
- `doc/spec/features/feature-claude-plugin-generation.md` last_updated 2026-12-13,
  related_changes ends GH-519; `feature-monorepo-scaffold-toolchain.md` last_updated
  2026-12-23, related_changes ends GH-651; both ados_distribution internal (VFACT-06
  confirmed). The monorepo spec's "eighteen steps" at lines 9,169 contradicts
  `package.json:23`'s 21-step `check` chain.
- `.jaiship/config.yaml:216-223` commandPolicy allow admits `bun test`, `bun run scripts/checks`,
  `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries`, `git diff`; surfaceMap flags match
  VFACT-08 (only `.changeset/**` irreversible among declared paths).
- GH-639 benchmark `doc/changes/2026-12/2026-12-21--GH-639--parallel-gate-battery-workers/benchmark.md:54-62`
  records p2/p3/p4 failures on transient `.ados-claude` deletions from
  `scripts/build-claude-plugin.sh` and transient `packages/core/delivery-os-core-0.0.0.tgz` /
  `packages/cli/delivery-os-cli-0.0.0.tgz` tarballs (VFACT-09 confirmed).
- `git log` confirms base `0f1d5eb11` includes GH-546 commit `160d90d6d`; branch adds only
  contract/state/review commits (dc3b8bb74, f4b82bd0e).

Facts not reproduced / limits:
- The live generator-invoking tests (`contract-plugin-current.test.ts`, milestone-prompts,
  provider-policy-adoption-prompt-scan) and the bash shell suite
  (`scripts/.tests/test-build-claude-plugin.sh`) were not run: the former mutate the live
  `.ados-claude` tree and the latter is outside the merge-base command policy allowlist
  (which admits no bash vector). Their behavior was established by reading source lines cited
  above; VFACT-10's exports-parity timing (15.5s) was not rerun because it runs attw and
  creates scratch under `tmp/` (read from source instead).
- No GitHub Actions run, benchmark rerun, full `pnpm test`/`pnpm check` battery, or network
  operation was executed; CI job wiring was read from source/workflow and the contract's
  cited gate slots.

## Decisions routed

- DEC-01..DEC-05, OQ-01..OQ-03 remain change-level contract decisions; no human-input pause
  is required now (OQ-01/02/03 carry defaults; the active irreversible flag requires owner
  sign-off at the owner gate as RSK-04 records). The useful findings RFIND-04..06 route to
  contract-author; material findings RFIND-01..03 reopen/demand contract revision before
  delivery.
