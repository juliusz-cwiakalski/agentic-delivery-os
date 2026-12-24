# Repository Testing Strategy

Canonical testing strategy for this repository. Use this file as the default rule when creating test plans and validating changes.

## Scope

- Applies to documentation/templates, `tools/`, `scripts/`, and the TypeScript workspace (`packages/`, `tests/`, root workspace configs) changes.
- Align with `AGENTS.md` and `.ai/rules/README.md`.
- For Bash-related changes, also load `.ai/rules/bash.md`.
- For TypeScript workspace changes, also follow `tsconfig.base.json`, `biome.json`, and `.dependency-cruiser.cjs`.

## Test layers and types

1. **Static/diff checks (always)**
   - `git diff --check` (whitespace/conflict marker guard).
   - Changed-file review for naming/path conventions.
2. **Content checks (docs/templates changes)**
   - Manual traceability review against change spec/plan/AC.
   - Markdown rendering review (headings, lists, tables, code fences).
   - Link/path review for changed links and references.
   - YAML syntax check for changed `.yaml`/`.yml` files.
3. **Automated shell/tool tests (when code changes)**
   - `tools/`: run `bash tools/.tests/test-<tool-name>.sh`.
   - `scripts/`: run `bash scripts/.tests/test-<script-name>.sh`.
4. **TypeScript workspace checks (when TS changes)**
   - Runner: `bun test` (or `pnpm test`) for `tests/**/*.test.ts` — structure, boundaries, behaviour, checks, golden, gate, and the provider `tests/conformance` suite — plus the `tests/types` type-test tree under `pnpm typecheck`. Fixtures are never named `*.test.ts`, so temporary workspaces and the `tests/conformance/live/run-live.ts` entrypoint are not discovered as suites.
   - Repository invariants: `bun run scripts/checks/*.ts` must exit non-zero and name the offending field; `tests/checks/**` mutation-tests them.
   - Boundaries: `check:boundaries` chains `depcruise packages` → the ambient-globals AST guard → `scripts/checks/workspace-entrypoints.ts` (declared `workspaceImports` edges and undeclared package-name imports). `bun test tests/boundaries` runs every negative fixture in a temporary workspace against the production `.dependency-cruiser.cjs`; fixture manifests export `dist` targets with `dist` materialized, so package-name probes mirror production resolution. The fixture-coverage meta-check fails any rule without a failing fixture.
   - Aggregate: `pnpm check` is the single entry point (`lint → format:check → typecheck → test → check:boundaries`). Prefer it for final verification; use the narrow suites while iterating.
   - CI order: `pnpm install --frozen-lockfile` → typecheck, lint, format, test, boundaries → **build before** exports/publint/attw (those checks read `dist/`) → pins, publish guard, license audit, vulnerability gate, aggregate, commitlint.

## Module-to-test mapping

- `doc/**` and templates (`doc/templates/**`) → static/diff + content checks.
- `tools/<tool>` → corresponding `tools/.tests/test-<tool>.sh`.
- `scripts/<script>.sh` → corresponding `scripts/.tests/test-<script>.sh`.
- `scripts/gate/**` → `bun test tests/gate` (the duration report and the affected-file selector's suites).
- `packages/**` → `bun test tests/structure tests/behaviour`, `bun test tests/boundaries`, and `pnpm typecheck`.
- `packages/testkit/src/conformance/**` → `bun test tests/structure/conformance-coverage.test.ts` and `bun test tests/conformance`; the mock tier rides the existing `pnpm test` path (no new CI job).
- `tests/conformance/**` and the scheduled live workflow → `bun test tests/conformance`, `bun test tests/checks/conformance-workflow.test.ts`, and the documented live entrypoint invocation.
- `scripts/checks/<check>.ts` → `bun run scripts/checks/<check>.ts` plus the matching `tests/checks/**` mutation tests; the declared map translates this check target to `bun test tests/checks`.
- `.dependency-cruiser.cjs` or any boundary rule → `bun test tests/boundaries` (including the fixture-coverage meta-check).
- `packages/*/package.json` `workspaceImports` or any declared cross-package edge → `bun run scripts/checks/workspace-entrypoints.ts` (part of `check:boundaries`) plus the boundary suite.
- `.github/workflows/ci.yml` or `release.yml` → `bun run scripts/checks/ci-topology.ts`, `ci-bindingness.ts`, and `ci-supply-chain.ts`; the declared map translates a changed `.github/workflows/**` path to `bun test tests/checks`.
- Root workspace configs — the exact file names `package.json`, `tsconfig.json`, `tsconfig.base.json`, `biome.json`, and `bunfig.toml` (no glob) → `bun test tests/structure tests/behaviour`, `bun test tests/boundaries`, and `pnpm typecheck`.
- Mixed changes → run all applicable layers for each touched area.

`scripts/gate/affected-tests.yaml` is the canonical mapping data for the selective
run: it mirrors this table row by row, translating the check and CI targets above
to their `bun test` suites, and this rule remains the authority for the mapping's
meaning. A changed `*.test.ts` file selects itself. `tests/fixtures/**`, `.ai/**`,
and `AGENTS.md` have no prefix entry and are deliberately unplaced, so a change to
any of them fails open to the whole battery; a new module area needs a prefix entry
in the data file before it gets a narrow run.

## Battery reporting and affected selection

- The `test` step runs Bun's own runner over the whole tree in one two-phase
  battery through `bun run scripts/gate/battery-durations.ts run`. It truncates
  `tmp/tmpdir/gate-battery-timings.json` once before the first child and runs a
  main `bun test` child with the wrapper-owned `--timings` and `--update-timings`
  flags; the main child restates `bunfig.toml`'s `tmp/**`, `node_modules/**`
  and `**/dist/**` ignore patterns as repeated `--path-ignore-patterns`
  occurrences (the flag replaces bunfig's list and takes one glob per
  occurrence) beside the declared wall-clock budget suites it excludes. Before
  the final serial child spawns, the runner verifies every declared suite path
  exists through its injectable existence seam and fails naming any missing
  declared path, because Bun treats a non-matching named path as a filter when
  another named file matches. The final child runs `bun test --max-concurrency=1`
  with the timing flags over exactly the declared `WALL_CLOCK_BUDGET_SUITES`
  (`tests/conformance/dispatch/dispatch-parity-battery.test.ts` after GH-661);
  `tests/behaviour/daemon-foreground-stop-latency.test.ts` and
  `tests/behaviour/projects-performance.test.ts` are declared in
  `DEDICATED_CI_ONLY_SUITES`, excluded from every local child through repeated
  `--path-ignore-patterns` occurrences and filtered out of `run-affected`, so
  `ts-test`/`pnpm test` runs neither suite and the dedicated non-advisory
  `ubuntu-latest` CI job `ts-wall-clock-budgets` (display name `TS wall-clock
  latency budgets`) is their sole CI execution. The printed
  per-file duration table merges both children's rows once, names the ten
  slowest files in minutes, and exits with the first non-zero child code on
  green and on red. The declared order is declaration, argument and
  printed-output order, not Bun's sorted execution order: Bun runs named files
  in its own order and `--max-concurrency=1` binds only concurrent tests. The
  fresh final process removes the battery's own heap and process-state
  contribution; sibling-lane host load and each budget's own margin remain
  residual (#582; TDR-0096), and `tests/behaviour/state-fence-wait.test.ts`
  stays outside the declared list in the main child. A changeset pre-check
  refusal stops the run before any child is spawned: exit 1 for a missing
  changeset (which on that arm also means a gate precondition failed and no test
  ran) and exit 2 for cannot-classify; a satisfied pre-check runs once before
  any child. `run-affected` routes a selected declared wall-clock budget suite
  to the same final serial child. The two-phase battery applies to `run` and to
  both `run-affected` arms: the fail-open whole-battery arm uses the same main
  exclusion/ignore-pattern child then final serial child with the existence
  check, one pre-check and merged timing, and the `--changed` arm excludes every
  declared suite from step one and restates `bunfig.toml`'s `tmp/**`,
  `node_modules/**` and `**/dist/**` ignore patterns as repeated
  `--path-ignore-patterns` occurrences there, so a declared suite selected by
  `--changed` or the diff runs only in the final serial child, never step one.
  When a changed path's affected-tests map entry selects an exact declared
  suite path or a directory suite containing a declared wall-clock budget test
  (for example `tests/conformance/dispatch` contains `dispatch-parity-battery`),
  every selected declared wall-clock budget test is
  excluded from the regular step-two child and runs only in the final serial
  child with `--max-concurrency=1` and the declared existence check on both
  `run-affected` arms; the regular step-two child carries repeated
  `--path-ignore-patterns` occurrences for the bunfig ignore patterns and the
  declared suites.
- Parallel workers and declared serial isolation (GH-639): `bun run
  scripts/gate/battery-durations.ts run` runs the main `bun test` child with
  the default `--parallel=2` (`DEFAULT_TEST_PARALLEL_WORKERS = 2`); a caller
  `--parallel` or `--parallel=<n>` replaces the default once. The
  contention-sensitive live-tree reader suites in `PARALLEL_ISOLATED_SUITES`
  (`tests/checks/forbidden-literals.test.ts`,
  `tests/checks/privacy-release.test.ts` and
  `tests/checks/namespace-gate-binding.test.ts`) are excluded from the main and
  non-final children through repeated `--path-ignore-patterns`, verified through
  the injectable existence check, and run in a dedicated serial
  `bun test --max-concurrency=1` child with the timing flags and no `--parallel`
  after the main child and before the final wall-clock child, never removed or
  skipped; an explicit-target invocation runs only the requested targets and
  only declared isolated suites among them, injecting no unrelated isolated
  suites. The final serial wall-clock child stays exactly
  `bun test --max-concurrency=1` over the `WALL_CLOCK_BUDGET_SUITES`
  (`tests/conformance/dispatch/dispatch-parity-battery.test.ts`) with the timing
  flags and no `--parallel`, the two transferred latency suites in
  `DEDICATED_CI_ONLY_SUITES` are excluded from every local child through
  repeated `--path-ignore-patterns` occurrences, filtered out of `run-affected`
  and run only in the dedicated `ts-wall-clock-budgets` CI job, and the
  two-phase wall-clock serial
  section still applies to `run` and to both `run-affected` arms (each
  non-final child carries the default parallel token once). The wrapper refuses
  `--changed`, `--shard`, `--filter`, `--passWithNoTests`, `--bail` and the
  wrapper-owned timing flags before spawning any child; full suite breadth, the
  timing report, `--update-timings`, truncation, the budget target and affected
  selection stay unchanged. Duplicate test registration under parallel workers
  is removed by moving shared helpers from `*.test` modules into non-test
  `*-support.ts` modules without dropping any test or assertion, never with
  `--no-isolate` or runtime filtering. No new typed verify configuration key is
  added; `.jaiship/config.yaml`, `bunfig.toml` and
  `doc/spec/features/feature-config-layer.md` stay unchanged. The change's
  committed `benchmark.md` records the PH-03 measured default `--parallel=2`
  batteries finishing in at most 1,440 s each against the same-head serial
  reference with equal executed test count, suite set and verdicts.
- **Per-test timeout rule for process-spawning and build-invoking tests.** Every
  test under `tests/**` (and `packages/*/test/**` when present) that spawns a
  process or invokes a build — directly, or through transitive relative imports
  under `tests/**`, `packages/testkit/src/**` or `scripts/build-binary.ts`,
  including relative `.js`/`.mjs`/`.cjs` specifiers mapped to their TypeScript
  sources (`./foo.js` -> `./foo.ts`) and literal string dynamic `import()`
  specifiers, while computed dynamic imports remain stated residue — declares
  its own explicit positive per-test timeout in either Bun form
  (`{ timeout: n }` or positional third argument) and never relies on Bun's
  5 000 ms default. A new declaration is at least 30 000 ms — a judgment at six
  times the default, not a measured slow-down ratio — with
  the six preserved 20 000 ms files held as a fixed declared baseline in the check, never derived
  from the scanned tree, including
  `tests/conformance/daemon-mount/real-reentry.test.ts` whose restored
  `HARD_TIMEOUT_MS = 20_000` is passed positionally to TC-DAEMON-039. The check
  in `tests/gate/gate-wiring-invariants.test.ts`
  follows that import closure, accepts both forms, fails naming each offending
  file and test, and carries planted negative controls (direct, helper-imported
  through a `.js`-suffixed specifier and literal dynamic import, support-root
  and sub-floor); tests reaching a spawn only through product code or another
  script outside the three roots are outside the check and not claimed. The
  declared wall-clock budget assertions keep their budgets and a failed bound
  names the measured value (maximum or p95), the budget and the declared
  timeout: the daemon test keeps 250 ms cancellation and 1 000 ms stop over five
  samples under a 60 000 ms timeout, projects-performance keeps its 120 000 ms
  timeouts and p95 budgets of 500 ms (text/json), 4 000 ms (200-entry) and 10 ms
  (maintenance), and dispatch-parity-battery keeps its 60 000 ms timeout. The
  policy and its limits are recorded in
  [TDR-0098](../../doc/decisions/TDR-0098-serial-wall-clock-budget-section-and-test-timeouts.md).
  TDR-0098's role is unchanged (GH-661): its text stays as recorded, its timeout
  policy and two-phase serial-section mechanics remain authoritative for the
  kept local dispatch-parity suite and the per-test timeout policy, and the
  transferred membership of the two latency suites belongs to the dedicated
  `ts-wall-clock-budgets` CI job; amending or superseding TDR-0098 is a separate
  owner-accepted decision act outside this change. The repository CI job set is twenty-six jobs (nineteen TypeScript jobs and seven bash jobs) including the dedicated non-advisory `ubuntu-latest` job `ts-wall-clock-budgets` (display name `TS wall-clock latency budgets`) running the real TC-DAEMON-121 and TC-PROJ-037 latency suites directly, so `ts-test`/`pnpm test` runs neither latency suite, and the final serial child spawns only `WALL_CLOCK_BUDGET_SUITES`. GH-661 preserved coverage: every numeric latency budget, sample rule and harness timeout is unchanged (TC-DAEMON-121 cancellation 250 ms and stop 1 000 ms over five samples under a 60 000 ms timeout; TC-PROJ-037 p95 500 ms text/json, 4 000 ms 200-entry and 10 ms maintenance over ten samples under a 120 000 ms timeout), and dispatch parity (TC-PARITY-001..005 with their two 60 000 ms timeouts and 30 000 ms guards), TC-WATCHDOG-060 (30 000 ms guards) and deterministic daemon cancellation and durable release semantics remain in the local battery. Release and rollback (GH-661): released on the next `main-tools` build with no feature flag, migration, schema, state or published-content change; rolling back reverts the change commits (the `ci.yml` dedicated job, topology and pin edits, `WALL_CLOCK_BUDGET_SUITES`/`DEDICATED_CI_ONLY_SUITES` wiring and pins, docs and the changeset) restoring prior wiring while keeping local coverage.
- **Required CI fan-in posture (GH-665, branch decision (b)).** The baseline twenty-six-job CI set (nineteen TypeScript jobs and seven bash jobs) is retained: no `ts-fan-in` job exists in `.github/workflows/ci.yml`, `TS aggregate check` remains the authoritative aggregate, the verify suite-map mirror stays `TS aggregate check`, and the `ci-bindingness` allowance is reverted so every `if: always()` on `ts-*` jobs is refused while the fan-in negative workflow fixtures remain test-only fixtures refused by `ci-bindingness`. The committed `CI_OPERATION_COVERAGE` matrix in `scripts/checks/ci-topology.ts` now maps seventy-three operations — all twenty-one local aggregate steps, every unique operation of the baseline CI jobs, and the seven mapped setup operations (`pnpm-install`, `git-fetch-main-tools`, `git-fetch-corpus-baseline`, `fresh-clone-checkout`, `plugin-chmod`, `install-jq` and `node-version-record`) with their declared duplicate occurrences — to exactly one authoritative execution with declared retained-baseline-duplicate occurrences; `coverageViolations` enumerates every live workflow run step so an operation absent from the matrix, including a duplicated setup operation, fails by name with a planted unmapped live-operation fixture, and the committed `BRANCH_A_REPLACEMENTS` declaration enumerates the exact branch (a) duplicate-line replacements without applying them. The shadow-versus-authoritative comparison is recorded from real public Actions runs at the evaluated SHA `a5a6f3dd8d2a3a0f7c2af4762aa99075a5dc35aa` (push 51647807170 and pull_request 51652380804) and the post-change retained-baseline run 51656419585 at `44693f2aeb07689a359023bccbbb29cd02b713d9` in `doc/changes/2026-12/2026-12-24--GH-665--required-ci-fan-in/ci-fan-in-evidence.md`: 24 of 26 jobs succeeded, `TS tests` and `TS aggregate check` failed only on the missing-changeset precondition, the aggregate aborted at `changeset-precheck` leaving the remaining local steps unreached, so per-operation equivalence was not demonstrated; the gap is the missing release changeset (added by this change) and the reason is that branch (a) is permitted only on demonstrated equivalent coverage. Timings are reported as two separate metrics: runner-minutes (sum of job durations, with queue and run minutes where available) and elapsed critical path (workflow start to finish including queue time), comparing the shadow 27-job revision as baseline with the post-change retained-baseline 26-job run and disclosing that the pair is not a like-for-like job-count baseline. The change makes no branch-protection edit, adds no advisory or skipped job, no new checker script under `scripts/checks/` and no second gate cache, and keeps the twenty-one-step local `pnpm check` chain byte-unchanged with every baseline job identity and unique check preserved. Rollback reverts the change commits restoring the workflow, topology pins, suite map, docs and changeset with no schema, state or data migration; the irreversible surface is confirmed active (owner commit fda81101e) with owner sign-off retained as an owner gate at blockers sync/DoD.
- The table carries a report-only target from `budgetMs` in
  `scripts/gate/affected-tests.yaml`: a row whose raw duration exceeds it is
  marked `over` and never changes the verdict or the exit code. Before a measured
  budget exists — or with no data file, an unparseable one, or no `budgetMs` —
  the footer reads exactly `target unset`, one line names the data file and the
  field, and the run still renders.
- Before running tests, with the change present, declare the affected test files:
  `bun run scripts/gate/battery-durations.ts affected --base <ref>` prints the
  changed paths, the affected test files, and every unplaced path, and executes
  no test. `pnpm test:affected --base <ref>` runs that declaration;
  `pnpm test:affected:run --base <ref>` runs the selective iteration set; without
  `--base` each exits 2 and runs nothing.
- The selective run unions Bun's `bun test --changed=<ref>` selection with the
  declared remainder and fails open to the whole battery — printing the reason —
  for an unplaced path, an absent map, an unparseable map, an unknown map
  version, or an unresolvable base. A run that executes nothing says
  `nothing selected` and exits 0; it is never reported as a pass. The full
  `pnpm check` battery remains the gate.
- After a fix in a lane, direct `@runner` to run
  `pnpm test:affected:run --base <the last green commit of the lane>` and keep
  that base for the next re-run. The last green commit of the lane is the head
  SHA of the latest green `delivery.quality-gates.v1` record read from the
  change's `events.jsonl` `gate.outcome` events (the latest `gate.outcome` event
  whose `gateSet` starts with `delivery.quality-gates.v1` and whose gates all
  report pass); when the lane has no green record yet, fall back to the merge
  base with the integration branch `main-tools` (named in `AGENTS.md`). A run
  executing nothing (e.g. `nothing selected`, such as `--base HEAD` after a
  committed fix) is never reported green; the full battery runs before claiming
  green.
- For battery-form test runs only, the runner's `.meta.json` record carries
  `selection`: `affected` for `pnpm test:affected:run --base <ref>` (including a
  run that fails open to the whole battery) or `full` for an explicitly requested
  whole-battery run such as `pnpm test` / `pnpm check`; `selection` is omitted
  for narrow single-suite test commands and non-test commands. `base` records
  the `--base <ref>` value when the affected selection ran, and
  `failOpenCondition` records one of the five `FAIL_OPEN_CONDITIONS` when the
  affected selection fails open: `unplaced-path`, `absent-map`,
  `unparseable-map`, `unknown-version`, `unresolvable-base`. An unplaced path
  still runs the whole battery.
- Current quality-gates behavior: `verify gates <workItemRef> --quality-gates`
  runs the full battery on every record, and one green full quality-gates record
  is required before the pull request. After a red record the fixer verifies
  with the affected selection and does not add a whole-battery run of its own;
  the PM then takes one fresh full record. The PM's gates-state conventions run
  (the `@pm invokes @runner` line in the `quality_gates` section of
  `doc/guides/change-lifecycle.md` and the `Delegate to @runner to run
  builds/tests/lint per repo conventions` instruction in `pm.md` step 8) and a
  true one-run cap are recorded as out-of-scope follow-ups.
- The orchestrator delegates every gate run to `@runner` and starts none
  itself; `@runner` is the role that starts a gate battery while staying a
  neutral executor for requested commands except this gate-battery starter rule.
  A battery-starting `verify gates` call acquires the per-lane unrecorded-battery
  marker at `<roots.projectRoot>/gate-batteries/<changeRef>.json` before the
  first battery read or spawn, refuses a second call for the same lane with
  `verify.gates.unavailable` at exit `2`, reports a stale marker `overStale`
  with liveness-confirmed operator-removal recovery and never steals it, and
  exempts the `--head` read and the unguarded `verify gate-run`, `/check` and
  `/check-fix` runs.

## Conventions

- Bash test files must follow `test-*.sh` naming in adjacent `.tests/` folders.
- TypeScript test files follow `*.test.ts` under `tests/<layer>/`; fixtures live in `tests/fixtures/**` or as committed case definitions. TypeScript tests use `bun:test`, not Jest or Vitest.
- Prefer narrow, changed-module checks first; escalate to broader checks only when risk requires it.
- Record evidence in change artifacts (commands run + result summary).

## Invariant-test authoring (permanent suites)

- Permanent suites (`tests/**`) assert properties of the current tree or HEAD. They must never assert a diff against a moving base branch (`origin/main-tools...HEAD`): such an assertion only holds at the PR that introduced it and fails every later delivery. One declared exception is the release-integrity suite's gate-time role: it classifies the delivery's diff against the merge base to decide whether a changeset is required, because that distinction exists only at the gate moment, and its permanent shape invariants stay in the tree-invariant suites.
- Branch-diff shape checks (exactly one changeset added, only these files changed, coverage titles preserved) belong to review and CI PR-time gates, not the permanent suite. When such a check is needed permanently, convert it to a tree invariant (golden/snapshot fixture, coverage floor, structural assertion).
- Snapshots and goldens that pin preserved data are updated deliberately in review; regenerate them with an explicit command, never by blanket rewrite.
- Assert the value's meaning, not a count that grows (non-vacuity bounds such as `toBeGreaterThan(0)` or a floor), when the population is expected to grow.

## Quality gates

- Required before completion:
  - Relevant tests/checks pass for touched modules.
  - No unresolved formatting issues from `git diff --check`.
  - For TypeScript workspace changes, `pnpm check` passes.
  - For docs-only/template-only changes, manual verification is completed and documented.

## Fallback rules

- If no automated tests exist for docs/template-only changes: mark automated tests as **N/A**, then require manual verification + `git diff --check`.
- If a shell/tool module lacks a matching test script: treat as a gap, document it in the plan/test-plan, and run at least targeted manual execution for changed behavior.
- If a boundary rule changes without a matching negative fixture, treat it as a gap: the fixture-coverage meta-check fails the rule as unenforced. Add the fixture in the same change.
