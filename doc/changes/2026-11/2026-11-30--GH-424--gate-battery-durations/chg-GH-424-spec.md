---
change:
  ref: GH-424
  type: feat
  status: Proposed
  slug: gate-battery-durations
  title: "M4-S53: The gate battery takes about 28 minutes; 97 per cent is the test step (M4)"
  owners: ["Juliusz Ćwiąkalski"]
  service: "the repository gate battery: the `pnpm check` chain, its Bun test step, the per-file duration report, the affected-file declaration and selective run, and the repository testing rule"
  milestone: "M4: Jaiship-native delivery"
  labels:
    - change
    - m4
    - tooling
    - testing
    - gate
    - developer-experience
    - scripts
  version_impact: none
  audience: internal
  security_impact: low
  risk_level: medium
  dependencies:
    internal:
      - "delivered aggregate gate: `package.json` `check`, the `test` step (`bun test`) and its `pretest` build hook"
      - "delivered named checks and their order: the five checks pinned by `scripts/checks/script-surface.ts` and the one aggregate `check` chain"
      - "delivered scratch and discovery contract: `tmp/` is git-ignored, `tests/preload.ts` creates `tmp/tmpdir`, and `bunfig.toml` ignores `tmp/**` and `**/dist/**`"
      - "delivered module-to-test mapping and narrow-first rule in `.ai/rules/testing-strategy.md`"
      - "delivered pinned assertions: `scripts.test` in `tests/checks/privacy-ci-wiring.test.ts`, `tests/checks/parity-gate-wiring.test.ts`, `tests/checks/milestone-gate.test.ts`, and `tests/checks/merge-suite-discovery.test.ts`; the exact aggregate string in `tests/checks/ci-checks.test.ts`, `tests/checks/privacy-ci-wiring.test.ts`, and `tests/checks/license-ci-binding.test.ts`"
      - "delivered repository Bun TypeScript precedent: `scripts/build-binary.ts` (a `bun run` program at the `scripts/` root referenced by a package entry)"
      - "TDR-0081 (`doc/decisions/TDR-0081-gate-battery-duration-and-affected-selection.md`), the four settled arms this specification renders"
    external:
      - "Bun 1.4.4 (the pinned engine): `bun test --timings=<path> --update-timings`, `bun test --changed=<ref>`, and the timing-file JSON shape"
      - "the local git history, for the changed-path diff against a base; no network and no credential"
---

# CHANGE SPECIFICATION

> **PURPOSE**: Make the repository's 1 707-second gate attributable and a lane's iteration cheap: one battery run prints a per-file duration table naming the ten slowest files in minutes with a report-only target, and a lane declares the test files its change affects before it starts and runs only those while it iterates — without a second test execution, a new dependency, or any change to the gate's verdict, and with the full `pnpm check` battery remaining the gate.

## 1. SUMMARY

The repository's aggregate gate is `package.json` `check`. On a developer host it measured **1 707 seconds** (about 28.5 minutes), and **27.8 minutes of that is the `test` step** (`pnpm test` = `pretest` build, then `bun test`); `typecheck` is 0.30 s, `exports-parity` 0.18 s, and each other step at most 0.08 s. The chain prints one total duration. A lane therefore knows the gate is slow but cannot see which test files carry the time, cannot run only the suites its change affects while it iterates, and has no target to work against.

This change adds repository-internal tooling under `scripts/gate/`, wired through the `test` script, that does three things. First, **one** battery run prints a per-file duration table: the `test` entry point truncates a scratch timing file before the run, invokes `bun test` once with `--timings=<scratch> --update-timings`, renders the table on every outcome (green or red), prints every test file's duration present in the timing file (the files this run executed) and the ten slowest in minutes with a target column, and exits with the test run's own code. Second, a **declaration** command prints the changed paths against a base and the test files they affect before any test runs, read through one declared path-prefix map that mirrors the module-to-test mapping in `.ai/rules/testing-strategy.md`; a **selective run** executes `bun test --changed=<base>` and then the declared affected test files it did not run, and fails open to the full battery when a path, the map, or the base cannot be placed or resolved. Third, one declared per-file **budget** feeds a report-only target column; over-budget files are marked and visible and never change the gate's verdict, and the lane chooses which files it targets from the measured list.

**This change does not claim to reduce the full-battery wall time.** The 1 707 seconds and the 27.8-minute test step are the measured baseline, stated so the report has a denominator. The speedup this change delivers is the *selective iteration run* a lane uses while it works; the full `pnpm check` battery stays the gate, once, at the end. The report rides that same execution: no second run, no per-file sweep, no XML parser, and no new dependency.

The decision record TDR-0081 settles the four arms this specification renders: D1 repository tooling (not a product CLI family), D2 one battery run with Bun's timing file and a fail-loud renderer, D3 a git-diff declaration through a declared map plus `--changed` execution and the declared remainder, and D4 a report-only target. This specification does not re-decide them; it settles only the three defaults TDR-0081 left to it (the budget derivation, the map's home and format, and the scratch file's name and lifetime), the wiring arm, and the reading of acceptance criterion 2.

## 2. CONTEXT

### 2.1 Current State Snapshot

- **The gate is one total.** `package.json` `check` chains fourteen steps: `lint`, `format:check`, `typecheck`, `test`, `check:boundaries`, the allowlist tripwire, `check:memory`, `check:forbidden-literals`, `new-code-naming`, `check:vocabulary-prose`, `check:namespace-tree`, `prompt-conformance`, `help-guide-coverage`, and `exports-parity`. `test` is `bun test`; `pretest` is `pnpm build`. Measured on a developer host: 1 707 s total, 27.8 min in `test`, 0.30 s in `typecheck`, 0.18 s in `exports-parity`, and at most 0.08 s in each other step. The chain prints one total.
- **The `pnpm check` chain is the observed object, not the product battery.** The product's `verify gates` evaluates merge evidence over a declared battery and runs no test suite (`doc/spec/features/feature-verify-gates.md`). The ticket measures the repository's own check chain on a developer host.
- **Bun 1.4.4 provides both needed mechanisms, and both were probed.** `bun test --timings=<path> --update-timings` writes one JSON document of shape `{"version":1,"files":{"<path>":<integer ms>}}`. The file is **merged** across runs, not replaced. A failing run still writes the file. `bun test --changed=<commit|branch>` selects test files from git plus Bun's import graph; a changed data file that a suite reads at runtime selected **no** test file and exited 0; positional file filters do **not** union with `--changed`. The probe also showed three disagreeing measures of one 19-test file (timings 552 ms, human 562 ms, JUnit 0.5198 s), so one measure must be bound.
- **The rule already states the mapping selection must mirror.** `.ai/rules/testing-strategy.md` §Module-to-test mapping maps `doc/**` and templates to static/content checks, `tools/<tool>` to `tools/.tests/test-<tool>.sh`, `scripts/<script>.sh` to `scripts/.tests/test-<script>.sh`, `packages/**` to `bun test tests/structure tests/behaviour` plus boundaries and typecheck, `scripts/checks/<check>.ts` to `bun run` plus `tests/checks/**` mutation tests, `.github/workflows/**` to the CI checks, and mixed changes to every applicable layer. §Conventions states the narrow-first rule.
- **The scratch root exists and is ignored.** `tmp/` is git-ignored; `tests/preload.ts` creates `tmp/tmpdir` once per test process; `bunfig.toml` sets `root = "."` and ignores `tmp/**`, `node_modules/**`, and `**/dist/**`.
- **A repository Bun TypeScript program has a precedent.** `scripts/build-binary.ts` is a `bun run` program at the `scripts/` root, referenced by the `build:binary` package entry; it injects its seams (clock, git reader), fails loudly on a wrong output, and writes only ignored tiers.
- **`script-surface` permits new script names and pins the aggregate.** `scripts/checks/script-surface.ts` requires the five named checks (`lint`, `format:check`, `typecheck`, `test`, `check:boundaries`) in each package and at the root, requires the aggregate `check` to contain those five names in order, forbids the bypass constructs `|| true`, `--no-verify`, `--passWithNoTests`, `--filter`, and `continue-on-error`, and forbids the alternate aggregate names `verify`, `ci`, `all`, `validate`, `precommit`. New script names and a new `scripts/gate/` tree are permitted.
- **Four suites pin `scripts.test === "bun test"`.** `tests/checks/privacy-ci-wiring.test.ts` (test "ts-test runs pnpm test and the test script has no bypass"), `tests/checks/parity-gate-wiring.test.ts` (TC-GATE-001, "the ts-test job runs exactly `pnpm test` and the script is exactly `bun test`"), `tests/checks/milestone-gate.test.ts` (test "the new suites ride bun test discovery and no manifest script names them"), and `tests/checks/merge-suite-discovery.test.ts` (TC-F7-006, "the aggregate test stage is the one that discovers them"). Their shared intent is that the test step runs Bun's own test runner over the whole tree with no bypass and no narrowed path; the fourth additionally pins the discovery root `.` and that CI runs `pnpm test`.
- **Three suites pin the exact aggregate `check` string.** `tests/checks/ci-checks.test.ts` (`expect(manifest.scripts.check).toBe(...)`), `tests/checks/privacy-ci-wiring.test.ts` (`AGGREGATE`), and `tests/checks/license-ci-binding.test.ts` (`PINNED_CHECK`). `tests/checks/capsule-ci-parity.test.ts` asserts the aggregate contains `pnpm test` and `pnpm check:boundaries`.
- **The measured baseline is a fact, not a contract.** The ticket's numbers describe one host on one day. Per-file durations vary with machine load and are rounded by Bun to integer milliseconds.

**Shallow-clone note.** The ticket observes that a depth-1 clone fails `test`, `forbidden-literals`, and `new-code-naming`; that is not a product defect: those checks anchor on recorded baseline commits and fail closed when a shallow clone cannot reach them. This specification does not change that behaviour.

### 2.2 Pain Points / Gaps

- **The gate's cost is unattributed.** One total number cannot say which files carry the 27.8 minutes, so the cost cannot be reduced deliberately.
- **A lane has no narrow iteration run it can trust.** The only test execution a lane has is the full battery at the end; running everything to learn whether one suite is green spends the resource the change exists to save.
- **The ticket's `target` has no surface.** Nothing names the slow files or gives the lane a target to work from.
- **A change cannot declare its affected tests before running them.** Bun cannot list the affected set without executing, and `--changed` silently selects nothing for a changed data file, so an execution-only selector can narrow the gate silently.
- **Duration measurement can lie in three ways.** Bun's timing file, its human output, and JUnit disagree; the timing file is merged across runs; and a red run must still produce a table. Any measurement added naively would either re-run the suite, report stale rows, or lose the table on failure.
- **The wiring is constrained by invariants.** The `test` script is pinned as exactly `bun test` by four suites, and the aggregate `check` string is pinned byte-for-byte by three others; the wiring must preserve the gate's meaning and re-pin only what genuinely changes.

## 3. PROBLEM STATEMENT

Because the `pnpm check` chain prints one total and its `test` step is 97.5 per cent of a measured 1 707-second gate, a lane cannot see which test files carry the time, cannot declare and run only the suites its change affects while it iterates, and has no target to work against; and because the available selection mechanism (`--changed`) silently selects nothing for a changed data file and cannot list its selection without executing, any selective run must be backed by a declared mapping and must fail open to the whole battery rather than narrow it silently.

## 4. GOALS

- **G-1**: One battery run produces a per-file duration table — every test file's duration present in the timing file (the files this run executed), the ten slowest named with their minutes, and a target column — from the same execution that decides pass or fail.
- **G-2**: Before it starts, a lane can name the changed paths and the test files its change affects, and while it iterates it can run exactly that affected set (the union of `--changed` and the declared map), with the full battery once at the gate.
- **G-3**: One declared per-file budget feeds a report-only target; over-budget files are marked and visible, never blocking, and the lane chooses which files it targets from the measured list.
- **G-4**: The measurement is honest and free: one test execution, no second run, no per-file sweep, no XML parser, no new dependency, and the run's pass/fail verdict and exit code are preserved on green and red.
- **G-5**: Selective running never narrows the gate silently: an unplaceable path, an absent or unparseable map, or an unresolvable base runs the whole battery with the reason printed, and a selective run that executes nothing is reported as nothing, never as a pass.
- **G-6**: The wiring preserves the gate's structure: `test` still runs Bun's own runner over the whole tree through the tool, the aggregate `check` chain is byte-unchanged, no bypass is introduced, and the invariant checks (`script-surface`, the aggregate pins) stay green.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|---|---|
| One battery run yields a per-file duration table with the ten slowest named in minutes | 1 of 1 (ticket AC-1) |
| A lane names the changed paths and affected test files before running them | 1 declaration printed before any test executes (ticket AC-2) |
| Test executions added to one `pnpm check` run | 0 (exactly one `bun test` child) |
| Full-battery wall-time reduction claimed by this change | 0 s (not claimed; the selective run is the speedup) |
| Absent data file or absent `budgetMs` renders `target unset` with an unchanged exit | 1 of 1 (AC-F3-5) |
| Added dependencies / XML parsers / second test sweeps | 0 / 0 / 0 |
| Fail-open conditions that run the whole battery with the reason printed | 5 of 5 (unplaceable path, absent map, unparseable map, unknown map version, unresolvable base) |
| Zero-test selective runs reported as a pass | 0 (reported as "nothing selected") |
| Gate verdict changes (green stays 0, red stays non-zero, over-budget changes nothing) | 0 |
| `scripts.test` pins re-pinned with intent preserved | 4 of 4 |
| Aggregate `check` pins changed | 0 of 3 (string byte-unchanged) |
| `script-surface` and all invariant suites | green |

### 4.2 Non-Goals

- **NG-1**: No claim to reduce the full-battery wall time. The 1 707 s / 27.8 min baseline is not a target; the lane's speedup is the selective iteration run.
- **NG-2**: No hard over-budget failure and no duration gate. The target is report-only.
- **NG-3**: No product surface change: no CLI family, no `verify gates` mode, no contract, schema, conformance inventory, prompt-required command, help page, or installer registration.
- **NG-4**: No XML/JUnit parser and no new dependency.
- **NG-5**: No second test execution, no per-file re-run sweep, and no change to which tests the gate runs.
- **NG-6**: No reordering, renaming, or replacement of the aggregate `check` chain and no alternate aggregate name.
- **NG-7**: No CI job-topology change, no workflow change, and no changeset (no published package surface changes).
- **NG-8**: No dependency-graph selector (a static graph cannot place a suite that reads a data file at runtime).

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | One battery run prints a per-file duration table from Bun's timing file, always, with the ten slowest in minutes | Ticket required behaviour 1 and AC-1; the 28 minutes are only reducible once attributable |
| F-2 | A before-running-tests affected-file declaration and a selective run through one declared path-prefix map, unioned with `--changed` and failing open | Ticket required behaviour 2 and AC-2; `--changed` alone silently narrows for a changed data file |
| F-3 | One declared per-file budget feeding a report-only target column with visible over-budget marks | Ticket required behaviour 3; the lane chooses targets from the measured list and no duration fails the gate |

### 5.1 Capability Details

**F-1 One battery run, one table, always rendered.** The `test` entry point runs the test step exactly once, through Bun's own runner, with a scratch timing file (`--timings=<scratch path> --update-timings`). It truncates the scratch file before the run so no stale entry survives, renders the table after the run on **every** outcome including a red one, prints every test file's duration present in the timing file (the files this run executed) and names the ten slowest with their minutes, and exits with the test run's own code. The render path does not require the declared data file and never applies the declaration's fail-open arms: when `scripts/gate/affected-tests.yaml` is absent or unparseable, or carries no `budgetMs`, the table still renders with its footer reading exactly `target unset` (the per-row target status is `ok`) and one line naming that data file and `budgetMs`; no partial or empty table is printed and the exit code remains the child's. The renderer reads Bun's timing file as its binding input; there is no second test execution, no per-file re-run, no XML parser, and no new dependency. An absent, unparseable, unknown-version, or non-integer timing file is a fail-loud refusal that names the observed shape and prints no partial table; the table is measured evidence from one run, not a performance contract.

**F-2 Declared affected set, unioned selection, fail-open safety.** A declaration command reads the changed paths from a local git diff against a base plus the working tree, maps each path through **one** declared path-prefix-to-suite map that mirrors `.ai/rules/testing-strategy.md` §Module-to-test mapping, and prints the changed paths, the affected test files, and every path it could not place. It executes no test. That print is the declaration the lane names before running tests, with the change present, and is the answer to acceptance criterion 2. The selective run selects with `bun test --changed=<base>` and then runs every declared affected test file it did not run — the union is required because `--changed` selects nothing for a changed data file and positional filters do not union with `--changed`. Any unplaceable path, an absent or unparseable map, an unknown map version, or a base git cannot resolve runs the whole battery and prints the reason; a declaration that places no test file (a documentation-only change) says so rather than implying a test run is pending. The full `pnpm check` battery stays the gate.

**F-3 Report-only target from one declared budget.** One declared per-file budget feeds a per-row target status and a table-footer target in the same table. Until the first measured run writes that budget, the footer reads `target unset` (F-1); once the data file carries it, the footer reads the measured budget and each row carries `over`/`ok`. A file over the budget is marked and visible; the mark never changes the gate's verdict or exit code, and no hard over-budget failure is added. The lane reads the measured list and chooses which slow files to target; the target is a lane judgement, not a battery threshold. A display-only override lets the lane test a different target for one invocation without editing the declared data.

**AC-2 reading (stated once, deliberately).** Acceptance criterion 2 ("A lane names, before it starts, which files its change affects") is read as: **the lane names the changed paths and the affected test files before running any test, with the change present — the changed paths are read against the base plus the working tree — and that declaration is what provides the list, because Bun cannot list the affected set without executing.** The declaration command is the source of the list; the selective run then executes it. No claim is made that the declaration predicts Bun's `--changed` selection exactly — the declaration states the map's affected set, `--changed` adds import-reachable suites, and the union is printed so a disagreement is visible.

## 6. USER & SYSTEM FLOWS

**Flow 1: the battery run (the gate).**
```
developer / lane -> pnpm check
  -> lint, format:check, typecheck
  -> pnpm test  (pretest: pnpm build)
       -> tool "run":
            truncate scratch timing file (canonical empty)
            one child: bun test --timings=<scratch> --update-timings
            always render the table (every file in the timing file, ten slowest in minutes, target column; `target unset` when no budget is declared yet)
            print the table even when the child is red
            exit with the child's exit code
  -> check:boundaries, invariant checks, exports-parity
  -> whole battery once, at the gate
```

**Flow 2: the lane's declaration before running tests.**
```
lane -> declaration command --base <ref>
  -> local git diff <base>... + working tree -> changed paths (the change is present)
  -> read ONE declared map (path prefix -> bun suites)
  -> for each changed path: place by the longest matching prefix
  -> print: changed paths, affected test files, unplaced paths (if any)
  -> execute no test
  -> exit 0 after printing (a declaration or a fail-open announcement); exit 2 only on a malformed invocation
  -> the lane now has the list it named before running any test (ticket AC-2)
```

**Flow 3: the selective iteration run.**
```
lane -> selective run --base <ref>
  -> declare (Flow 2; the declaration exits 0 on a declaration or fail-open announcement, 2 only on a malformed invocation)
  -> fail-open?  unplaced path / absent map / unparseable map / unresolvable base
       -> print the reason, run the WHOLE battery, stop
  -> step 1: bun test --changed=<ref> with a truncated scratch timing file
  -> executed = files recorded in that scratch timing file
  -> step 2: declared affected set minus executed -> bun test <remainder>
  -> print: executed via --changed, declared remainder, or "nothing selected" when both are empty
  -> exit non-zero if any executed test failed
  -> exit 0 with the explicit "nothing selected" sentence when both sets are empty (never a pass claim)
  -> exit 2 on a documented pre-spawn failure (an internal read error, not one of the five fail-open arms)
  -> the full pnpm check is still the gate
```

**Flow 4: a red battery still reports.**
```
pnpm test -> child bun test fails -> Bun still writes the timing file
  -> tool renders the table (ten slowest, minutes, target column or "target unset" when no budget)
  -> tool exits non-zero with the child's code
  -> pnpm check stops at the failed test step (as before); the table is already printed
```

**Flow 5: reading the target.**
```
table -> per-file rows sorted slowest first -> per-row target status over/ok; footer = declared budget (minutes) when present
  -> no data file, unparseable data file, or no budgetMs -> footer reads exactly "target unset"; rows carry over/ok only
     + one line naming scripts/gate/affected-tests.yaml and budgetMs
  -> row duration > budget -> marked "over" (visible, not blocking)
  -> lane picks the files it will target from the measured list
  -> optional --budget <ms> changes the displayed target only
  -> after the first measured run writes budgetMs, a re-render shows the measured target
```

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- The repository Bun TypeScript tool at `scripts/gate/battery-durations.ts`, with the `run`, `render`, `affected`, and `run-affected` entry points.
- One declared data file at `scripts/gate/affected-tests.yaml` holding the path-prefix-to-suite map and the per-file `budgetMs` (the "one declared map" and "one declared budget"); it is optional for rendering — without it, or without `budgetMs`, the table renders `target unset` (DM-5).
- The `test` script rewiring: `"test": "bun run scripts/gate/battery-durations.ts run"`, and two new entry points `test:affected` and `test:affected:run`.
- The scratch timing file at `tmp/tmpdir/gate-battery-timings.json`, its truncate-before-run and lifetime.
- Deliberate re-pins of the four `scripts.test` assertions, with each suite's intent preserved and its test name corrected where it says "exactly `bun test`".
- The rule update in `.ai/rules/testing-strategy.md`: the `scripts/gate/**` row in §Module-to-test mapping, new rows for the root workspace configs (`package.json`, `tsconfig.json`, `tsconfig.base.json`, `biome.json`, `bunfig.toml`) mapped to the TypeScript workspace layers, the battery/report description, and the affected-selection and narrow-first rule.
- Verifying that the already-tracked `doc/decisions/TDR-0081-gate-battery-duration-and-affected-selection.md` (committed at a48f9ff26) is present and that its already-committed `doc/decisions/00-index.md` row reads `Proposed`; this change re-lands and modifies neither.
- Tests for the timing-file contract, the renderer shape and determinism, the declaration, the union selector, the fail-open arms, and the wiring invariants.

### 7.2 Out of Scope

- [OUT] Any reduction claim for the full-battery wall time; the 1 707 s / 27.8 min baseline is diagnostic only.
- [OUT] A hard over-budget failure, a duration gate, or any change to `check`'s pass/fail semantics on duration.
- [OUT] Any product surface: a CLI family, a `verify gates` mode, contracts, schemas, conformance inventory, prompt-required commands, help pages, or installer registration (`ADOS_DELIVERY_SCRIPTS`, `ADOS_DELIVERY_TOOLS`).
- [OUT] An XML/JUnit parser, a new dependency, a second test execution, or a per-file re-run sweep.
- [OUT] Changing the aggregate `check` chain, its step order, the five named checks, or adding an alternate aggregate name.
- [OUT] Any CI job, workflow, or changeset change.
- [OUT] A dependency-graph selector or any selection that can narrow silently.
- [OUT] Persisting duration history, trends, or a machine-readable report beyond the printed table and the scratch file.

### 7.3 Deferred / Maybe-Later

- A per-file duration history or trend (needs persistence the ticket does not ask for).
- A hard duration gate on a chosen subset (would re-decide TDR-0081 D4 and C-4; a later decision).
- A dependency-graph selector for import-reachable suites (TDR-0081 D3-ALT-3; fails the fail-open gate for data-reading suites).
- Wiring the declaration into the product's `@coder`/`@pm` lifecycle prompt as a required step. Deferred because C-6 keeps the product prompt-required inventory unchanged; the rule documents the lane convention in this change. If an owner wants it as a lifecycle requirement, that is a separate decision record.
- A machine-readable JSON report output; the printed table is the required surface.

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 REST / HTTP Endpoints

None. The tool performs no network call and exposes no HTTP endpoint. The only processes it runs are a local one-child `bun test` invocation (F-1) and local git reads (F-2).

### 8.2 Events / Messages

None. No announcement, event, state record, or message is added. The tool's observable surface is its printed output and its exit code.

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | Bun timing file (input contract) | A JSON object with `version` (observed `1`) and `files`, a map from a repository-relative test-file path to an integer millisecond duration. The shape is binding: an absent file, unparseable JSON, an unknown `version`, or any `files` value that is not a non-negative integer is a fail-loud refusal that names the observed shape and prints no partial table. The file is merged across runs, so it is truncated to a fresh state before each battery run; a red run still writes it. |
| DM-2 | Renderer output (table contract) | One table over every file in the timing file, sorted by raw duration descending and then by path ascending (deterministic). Columns: rank, repository-relative file path, duration in minutes to one decimal, and target status (`over` when the raw duration exceeds the budget, otherwise `ok`); the table footer shows the declared budget in minutes to one decimal (for example `target = 5.0m`). The first ten rows are the ten slowest and are named as such; with fewer than ten files, all are named. When no data file or no `budgetMs` is present, the target reads exactly `target unset` in place of the footer budget, no row is marked `over`, and the rest of the table is unchanged. No absolute path, timestamp, or unstable ordering appears. |
| DM-3 | Declared data file (`scripts/gate/affected-tests.yaml`) | One YAML document with `version`, `budgetMs`, and `entries`. Each entry has a `prefix` and a `suites` array of `bun test` path filters. A changed path is placed by the **longest matching prefix** (a path equals the prefix or starts with `prefix + "/"`); the placement is unambiguous because duplicate prefixes, and equal-length prefixes that both match one path, are a map-validation refusal. An entry with `suites: []` places a path as "no bun suite" (the documentation, template, bash tool, and bash script areas) rather than unplaceable. **Self-selection:** a changed path that is itself a `*.test.ts` file is added to the affected set directly and is treated as placed, so editing a test file always runs that file without a broad `tests/` entry. **Deliberately unplaced:** `tests/fixtures/**` has no entry, so a changed fixture falls open to the whole battery, because it is a runtime-read data file whose suite is not statically knowable and running more is the safe direction. The map mirrors `.ai/rules/testing-strategy.md` §Module-to-test mapping row by row, translating the rule's check/CI targets to their `bun test` suites, and names the rule as its authority. It is parsed with the existing root devDependency `yaml` 2.9.1 — the tool's one non-builtin import, with Node/Bun built-ins for JSON, paths, files, and child processes — and no XML/JUnit parser or alternative runner is added. Fail-open arms (the declaration and selection commands `affected`/`run-affected` only; `run` and `render` do not require this file and never fail open): the map-side subset of DM-4's five fail-open arms — absent file, unparseable file, unknown `version`, and a changed path with no matching prefix that is not self-selected. It lives beside the tool because `.ai/rules/README.md` restricts `.ai/rules/` to `.md` rule files; the rule names this file as the canonical mapping data. |
| DM-4 | Selector contract | Declaration: local git diff of the base plus the working tree, mapped through DM-3 (with `*.test.ts` paths self-selected), printing changed paths, affected test files (sorted, deduped), and unplaced paths, executing no test. Selection: step 1 `bun test --changed=<base>` with a truncated per-invocation timing file; the executed set is the files recorded in that timing file; step 2 `bun test` over the declared affected set minus the executed set. If the step-1 timing file is unreadable, step 2 runs the whole declared set (never fewer). Printed reasons: which of the **five** fail-open conditions caused a whole-battery fallback — the four map-side arms (unplaced path, absent map, unparseable map, unknown version) and the execution-side arm (unresolvable base); the executed and declared-remainder counts; and `nothing selected` when both sets are empty. Exit behaviour: the declaration command `affected` exits 0 whenever it prints a declaration or a fail-open announcement (it executes no test) and exits 2 only on a malformed invocation (a grammar error); for `run-affected`, any executed test failure makes the command non-zero, both sets empty is exit 0 with the explicit `nothing selected` sentence (never a pass claim), and a documented pre-spawn failure — an internal read error, not one of the five fail-open arms — exits 2. The union is two invocations because positional filters do not union with `--changed`. |
| DM-5 | Budget declaration and override | `budgetMs` is a required positive integer **when the declared data file exists**; the data file itself is optional for rendering. A file with no `budgetMs`, or an absent or unparseable file, does not block `run`/`render`: the table footer reads `target unset` and the per-row target status is `ok` (DM-2). When present, `budgetMs` is a positive integer (the map-validation positivity check applies when present) and is seeded from this change's first full battery run as the median of the measured per-file durations rounded up to the nearest 5 seconds, recorded in the data file as delivery evidence (no fabricated number is pinned in this specification). After the file is written, the footer reads the measured budget and each row carries `over`/`ok`. A `--budget <ms>` flag overrides it for one invocation, for display only; an override never writes the data file and never changes a test result or the gate. Over-budget is a mark, never a failure. |
| DM-6 | Wiring and entry points | `package.json` `test` becomes `bun run scripts/gate/battery-durations.ts run`; the `pretest: pnpm build` hook is retained so the build still precedes the test step. New entry points: `test:affected` (the declaration) and `test:affected:run` (the selective run). The aggregate `check` chain is byte-unchanged and still contains the literal `pnpm test`, so `script-surface`'s five-in-order rule and all three aggregate pins hold. `run` owns the scratch `--timings`/`--update-timings` flags, forwards any other positional argument to the child (so `pnpm test <path>` still narrows), and refuses a caller-supplied timing flag. Its exit code is always the child's exit code; if it fails before spawning, it exits 2 (a documented pre-spawn failure); if a green child leaves an unrenderable timing file, it prints a loud diagnostic but does not change the child's exit code. |
| DM-7 | Scratch timing file name and lifetime | `tmp/tmpdir/gate-battery-timings.json`. The tool creates `tmp/tmpdir` if absent, truncates the file to a fresh state (the canonical empty document `{"version":1,"files":{}}`, or removal) before each wrapper run, and leaves it in place for the renderer. It is under the git-ignored `tmp/` tree, is never committed, and lives for one battery invocation. The standalone `render` entry point reads it, or a path passed with `--timings`, for the red-battery-after-stop case. |

### 8.4 External Integrations

- **Bun 1.4.4** is the engine: the testing entry point, the timing-file writer, and the `--changed` selector. The change adds no package and no alternative runner; the timing-file shape is the binding contract and a shape drift is a deliberate re-decision (TDR-0081 revisit trigger).
- **YAML 2.9.1 (existing root devDependency)** parses the declared data file. It is the tool's one non-builtin import (the rest are Node/Bun built-ins for JSON, paths, files, and child processes); precedent is `tests/checks/parity-gate-wiring.test.ts`, which imports `parse` from `yaml`. No XML/JUnit parser and no alternative runner is added.
- **Local git** supplies the changed-path diff for the declaration and selection. Reads are local; no fetch, network, credential, or repository write is performed.

### 8.5 Backward Compatibility

- **Gate meaning is preserved.** `pnpm check` still runs the same fourteen steps in the same order and runs the test suite exactly once. The only delta is that the `test` step now runs the tool, which runs `bun test` and prints an added table; the suite executed is the whole tree by default.
- **`pnpm test <path>` still narrows.** The tool forwards positional arguments to the child, so a developer's narrow invocation keeps working; the table then covers the files that ran.
- **Four invariant pins are re-pinned deliberately.** `tests/checks/privacy-ci-wiring.test.ts` (`scripts.test`), `tests/checks/parity-gate-wiring.test.ts` (TC-GATE-001, whose name says "exactly `bun test`" and is reworded to the property that still holds: the test step runs Bun's own runner over the whole tree, with no bypass and no narrowed path), `tests/checks/milestone-gate.test.ts` (`scripts.test`), and `tests/checks/merge-suite-discovery.test.ts` (TC-F7-006, whose disposition keeps its three assertions: the aggregate test stage runs Bun's own runner over the whole tree, `bunfig.toml` discovery root is `.`, and CI runs `pnpm test`). Each re-pin keeps the suite's original intent; no assertion is deleted or loosened, and each suite still fails on a bypass (`|| true`, `--passWithNoTests`, `--filter`, `--bail`) or a narrowed path in the script definition.
- **The aggregate pins do not move.** `tests/checks/ci-checks.test.ts`, `tests/checks/privacy-ci-wiring.test.ts`, and `tests/checks/license-ci-binding.test.ts` keep their exact `check` strings, because the chain still contains the literal `pnpm test` (wiring arm A).
- **The product surface is unchanged.** No contract, schema, conformance entry, prompt-required command, help page, or installer array changes; `pnpm check:prompt`, `pnpm check:help`, and `pnpm check:exports-parity` stay green.
- **No migration and no version bump.** No persisted schema changes; no changeset is required because no published package changes.

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | One test execution | Exactly 1 `bun test` child per `pnpm test`; 0 second executions, 0 per-file re-runs, 0 sweep |
| NFR-2 | No added dependency | 0 new packages; the tool's only non-builtin import is the existing root devDependency `yaml` 2.9.1 (the rest are Node/Bun built-ins); 0 XML/JUnit parsers and 0 alternative runners; the timing JSON is read directly |
| NFR-3 | Bounded renderer overhead | The renderer completes in ≤ 1 s for 1 000 files and is O(n log n); it spawns no process and performs no network or credential read |
| NFR-4 | Determinism | 100% byte-identical table for a fixed timing file, fixed budget, and fixed map; sorting by (duration desc, path asc), fixed one-decimal minutes, no clock, no absolute path, no map-order dependence |
| NFR-5 | Privacy and scratch hygiene | The scratch file lives under the git-ignored `tmp/` tree and is never committed; it contains only repository-relative test paths and integer milliseconds; 0 secrets, 0 account data, 0 network reads; the map contains only repository paths |
| NFR-6 | Verdict and exit preservation | The wrapper's exit code equals the test child's on every run: green stays 0, red stays non-zero; an over-budget mark changes no exit code; an absent or unparseable data file or an absent `budgetMs` only makes the table footer read `target unset` and changes no exit code; a red run still prints the table |
| NFR-7 | Fail-open safety | 100% of the five fail-open conditions (unplaceable path, absent map, unparseable map, unknown version, unresolvable base) run the whole battery with the reason printed; 0 zero-test selective runs reported as a pass |
| NFR-8 | Gate wiring integrity | 0 bypass tokens in `test` or `check` (`|| true`, `--passWithNoTests`, `--filter`, `--bail`); the aggregate `check` string is byte-unchanged; `script-surface` reports no failure; `test` remains non-empty |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

- The observability surface is the printed table and the declared reason lines; no metric, log field, trace span, state record, or persisted document is added.
- The table must let a developer answer three questions without opening the timing file: which files are slow (rank and minutes), how many files ran (row count), and which are over the target (the `over` mark).
- The declaration must let a lane answer two questions before it runs anything: which changed paths it has, and which test files those paths affect (with any unplaced path named).
- A whole-battery fallback prints its cause (the specific unplaced path, or the absent/unparseable/unknown map, or the unresolvable base) so the safety valve is visible, not silent.
- No secret, credential value, absolute host path, or raw environment value appears in any line.

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | The four `scripts.test` invariant suites go red and are "fixed" by loosening or deleting an assertion | M | H | Re-pin all four deliberately in the same change; keep each suite's intent (no bypass, no narrowed path, no suite named in a script; the fourth also keeps the discovery root and the CI `pnpm test` assertion); assert the wrapper and the absence of bypass tokens; review the diff for deleted assertions | Low |
| RSK-2 | Three disagreeing time measures (timings 552 ms, human 562 ms, JUnit 0.5198 s) make the table ambiguous | M | M | Bind Bun's timing file as the single reported value; state the rounding and the unit in DM-1/DM-2; do not read human or JUnit output | Low |
| RSK-3 | The timing file is merged, so a file not run in this invocation keeps a stale row | M | H | Truncate to a fresh state before every battery run (DM-7); test a seeded stale entry | Low |
| RSK-4 | `--changed` under-selects (a changed data file selects no suite at exit 0) and silently narrows the gate | H | H | Union `--changed` with the declared map; run the declared remainder; fail open to the whole battery; print executed and remainder counts | Low |
| RSK-5 | Per-file durations vary with machine load and are read as a contract | L | H | State measured evidence, not a contract, in the table caption and this spec; one-decimal rounding; no threshold fails the gate | Medium |
| RSK-6 | The declared map drifts or misses a new suite | M | M | Longest-prefix matching, the rule as the authority, an explicit unplaced-path fallback to the whole battery, and a consistency test between the map and the rule table | Medium |
| RSK-7 | The wrapper masks the child's exit code, or a tool crash hides a red run | H | L | Exit code is always the child's; a pre-spawn crash exits non-zero; a green-but-unrenderable file prints a loud diagnostic without changing the code; green and red fixtures pin both paths | Low |
| RSK-8 | CI has no `tmp/tmpdir`, so the truncate step fails | M | M | Create the parent directory if absent before truncating; the scratch path is already the repository convention | Low |
| RSK-9 | The budget value is unfounded without a full run | M | M | Derive it from the first full run at the median rounded up to 5 s, record it in the data file as delivery evidence, and record a retune trigger; no fabricated number ships | Medium |
| RSK-10 | The three aggregate pins are accidentally disturbed by a routing change | M | L | Keep the literal `pnpm test` in the chain (wiring arm A); the aggregate string is byte-unchanged and its three pins stay green | Low |
| RSK-11 | The `test` wrapper adds a process layer that slows every narrow `pnpm test` | L | M | One bounded wrapper process plus one child; renderer ≤ 1 s; the 28-minute test step dominates; no per-file loop | Low |
| RSK-12 | A shallow clone cannot resolve the base, so the declaration or selector fails | M | M | Treat an unresolvable base as a fail-open arm: print the reason and run the whole battery; never report a pass on a zero-test selection | Low |

## 12. ASSUMPTIONS

- Bun is pinned at 1.4.4, and its timing file is `{version: 1, files: {<path>: <integer ms>}}`, merged across runs, and written even on a red run (measured 2026-11-30).
- `bun test --changed=<ref>` selects by git plus Bun's import graph and exits 0 with no selected test for a changed data file; positional filters do not union with it (measured 2026-11-30).
- The measured 1 707 s total and 27.8-minute test step describe one developer host and are diagnostic, not a contract.
- `tmp/tmpdir` is the approved scratch root, `tmp/` is git-ignored, and `bunfig.toml` excludes `tmp/**` and `**/dist/**` from discovery, so a new `scripts/gate/` tree and the scratch file are never discovered as suites.
- The repository's lanes can run the declaration and selective run locally; the full `pnpm check` remains the gate they must pass.
- `.ai/rules/testing-strategy.md` is the authority for the module-to-test mapping; the data file mirrors it and names it.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|-----------|------|-------|
| Depends on | `package.json` `check`, `test`, `pretest` | The wiring keeps `pnpm test` literal in `check`; `pretest` still builds |
| Depends on | `scripts/checks/script-surface.ts` | New script names and a new tree are permitted; the five named checks and the one aggregate order are unchanged |
| Depends on | `bunfig.toml` and `tests/preload.ts` | Scratch root and discovery exclusions; the tool creates `tmp/tmpdir` if absent |
| Depends on | `.ai/rules/testing-strategy.md` | The declared map mirrors its module-to-test table and is named by it |
| Depends on | TDR-0081 | The four settled arms and the three defaults rendered here |
| Blocks | A later attempt to declare the affected run as a required lifecycle step | The tool must exist first; prompt wiring is deferred (NG-3, §7.3) |
| External | Bun 1.4.4 and local git | Timing-file shape drift or engine change is the maintenance trigger |
| External | none (network, credential, vendor) | 0 network, 0 credential |

## 14. OPEN QUESTIONS

None at specification time. The three defaults TDR-0081 left are settled here as DEC-2 (map home and format), DEC-3 (scratch file name and lifetime), and DEC-4 (budget derivation), and the wiring arm and the AC-2 reading are settled as DEC-5 and DEC-6. The concrete budget number is delivery evidence captured from the first full run, not an owner question. Recommended default if a reviewer disputes the derivation: calibrate `budgetMs` at the measured median of the first full run, rounded up to the nearest 5 seconds, and record it in the data file; never ship a fabricated number.

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | Adopt TDR-0081 D1–D4 as settled: repository tooling; one battery run with Bun's timing file and a fail-loud renderer; a git-diff declaration through a declared map plus `--changed` execution and the declared remainder; a report-only target from one declared budget | The decision record is the authority; this specification renders it into behaviour and acceptance criteria and re-decides none of the four arms | 2026-11-30 |
| DEC-2 | The declared map and budget live in one YAML data file at `scripts/gate/affected-tests.yaml`, with `version`, `budgetMs`, and `entries` of `{prefix, suites}`; placement is longest-prefix; `suites: []` marks a no-bun-suite area; the rule names the file as canonical | `.ai/rules/README.md` restricts `.ai/rules/` to `.md` rule files, so the data sits beside the tool; one file keeps the map and the budget reviewable together and mirrors the rule's table row by row | 2026-11-30 |
| DEC-3 | The scratch timing file is `tmp/tmpdir/gate-battery-timings.json`, truncated to a fresh state before each wrapper run, parent directory created if absent, left for the renderer, never committed | TDR-0081's recommended default; the path is already the repository's ignored scratch root and is excluded from discovery | 2026-11-30 |
| DEC-4 | `budgetMs` is a required positive integer seeded from this change's first full battery run as the median of per-file durations rounded up to the nearest 5 seconds, recorded in the data file; `--budget <ms>` overrides it for display only; over-budget is a mark, never a failure | TDR-0081 left the value open; the derivation is deterministic and the number is delivery evidence, so no fabricated value is pinned and the report stays honest | 2026-11-30 |
| DEC-5 | Wiring arm A: the `test` script becomes `bun run scripts/gate/battery-durations.ts run`; the aggregate `check` chain is byte-unchanged (still the literal `pnpm test`); `test:affected` and `test:affected:run` are added; the four `scripts.test` pins are re-pinned with intent preserved | Arm A keeps the table on `pnpm test` and on every `pnpm check`, keeps `pretest` for free, and leaves the three exact aggregate pins and the aggregate's meaning untouched; Arm B (wrapping `check` with a `test:timed` step) would re-pin the aggregate string in three suites and lose the table on `pnpm test`, so it is rejected. The four `scripts.test` re-pins are the only deliberate pin changes, each retaining its suite's no-bypass/no-narrowing intent, and the fourth also retains its discovery-root and CI `pnpm test` assertions | 2026-11-30 |
| DEC-6 | Acceptance criterion 2 is read as a **declaration made before running tests, with the change present**: the lane names the changed paths and the affected test files before running them, and that declaration is the source of the list, because Bun cannot list the affected set without executing | The ticket's "names, before it starts" cannot mean "name Bun's `--changed` selection" without executing, and on a clean branch before any edit the diff is empty; the declared map is the only pre-execution source, and the selective run then unions it with `--changed` | 2026-11-30 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|-----------|--------|
| `scripts/gate/battery-durations.ts` (new) | The repository Bun TypeScript tool: run, render, declare, and select; the only new executable |
| `scripts/gate/affected-tests.yaml` (new) | The one declared data file: the path-prefix-to-suite map and `budgetMs` |
| `package.json` | `test` rewired to the tool; `test:affected` and `test:affected:run` added; everything else unchanged |
| `.ai/rules/testing-strategy.md` | New `scripts/gate/**` mapping row and new rows for the root workspace configs (`package.json`, `tsconfig.json`, `tsconfig.base.json`, `biome.json`, `bunfig.toml`) mapped to the TypeScript workspace layers; the battery/report description; the affected-selection and narrow-first rule; names the data file and the scratch file |
| `AGENTS.md` ("Running tests") | Conditional: add the new affected commands and the per-file table note only if phase 7 finds the documented invocation materially changed; `pnpm test` and `pnpm check` remain the documented gate invocations |
| Four `scripts.test` invariant suites | Deliberate re-pins with intent preserved and the parity test's name corrected |
| The three exact aggregate pins | Unchanged (wiring arm A keeps the literal `pnpm test`); asserted green |
| `doc/decisions/TDR-0081-*.md` | Already tracked (committed at a48f9ff26); this change verifies it and does not re-land or modify it |
| `doc/decisions/00-index.md` | Already committed at fc7731d7d with the TDR-0081 row; this change only verifies it (present, status `Proposed`) and does not modify it |
| New tool tests | Timing-file contract, renderer shape and determinism, declaration, union selector, fail-open arms, and wiring invariants |

## 17. ACCEPTANCE CRITERIA

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F1-1 | **Given** one battery run (`pnpm check`, whose `test` step is one `bun test` execution over the whole tree), **when** the test step completes on a green run, **then** the run prints a per-file duration table listing every test file present in the timing file (the files this run executed) and naming the ten slowest test files with their minutes (ticket AC-1). | F-1, NFR-1, NFR-4 |
| AC-F1-2 | **Given** a test run in which at least one test fails, **when** the test step completes, **then** the table is still printed (every file in the timing file, ten slowest in minutes, target column) from the timing file the red run wrote, and the wrapper exits with the child's non-zero code (ticket required behaviour 1; red-run path). | F-1, NFR-6 |
| AC-F1-3 | **Given** a timing file that holds an entry for a test file not executed in the current invocation, **when** the battery run starts, **then** the scratch file is truncated to a fresh state before the child runs and the stale entry does not appear in the table. | F-1, DM-1, DM-7, NFR-4 |
| AC-F1-4 | **Given** a timing file that is absent, unparseable, has an unknown `version`, or holds a `files` value that is not a non-negative integer, **when** the renderer reads it, **then** it refuses with a diagnostic that names the observed shape and prints no partial or empty table. | F-1, DM-1, NFR-6 |
| AC-F1-5 | **Given** the rewired `test` script and the byte-unchanged aggregate `check` chain, **when** the invariant suites run, **then** `scripts.test` invokes the tool that runs Bun's own test runner over the whole tree, no bypass token (`\|\| true`, `--passWithNoTests`, `--filter`, `--bail`) appears in `test` or `check`, the four `scripts.test` pins and the exact aggregate string hold with each suite's intent preserved (including the fourth suite's discovery-root and CI `pnpm test` assertions), and `script-surface` reports no failure. | F-1, DM-6, NFR-8 |
| AC-F2-1 | **Given** a change against a resolvable base, **when** the lane runs the declaration command before running any test, with the change present (changed paths against the base plus the working tree), **then** it prints the changed paths and the affected test files (and any unplaced path) and executes no test, and that print is the list the lane named before running tests (ticket AC-2; see the AC-2 reading in §5.1). | F-2, DM-4 |
| AC-F2-2 | **Given** a changed data file that a suite reads at runtime and for which `--changed` selects no test file, **when** the lane runs the selective run against the base, **then** the declared mapped suite is executed in the declared remainder even though the `--changed` step selected nothing. | F-2, DM-4, NFR-7 |
| AC-F2-3 | **Given** any one of an unplaceable changed path, an absent map, an unparseable map, an unknown map version, or a base git cannot resolve, **when** the selective run starts, **then** it prints the specific reason and runs the whole battery, and no zero-test selective run is reported as a pass; a selective run with both sets empty exits 0 with the explicit `nothing selected` sentence, and a documented pre-spawn failure exits 2; the declaration command exits 0 whenever it prints a declaration or a fail-open announcement and exits 2 only on a malformed invocation. | F-2, DM-3, DM-4, NFR-7 |
| AC-F2-4 | **Given** a change whose paths are placed entirely by entries with an empty suite list (a documentation-only change), **when** the declaration runs, **then** it states that no test file is affected rather than implying that a test run is pending. | F-2, DM-3 |
| AC-F2-5 | **Given** the declared data file and `.ai/rules/testing-strategy.md` §Module-to-test mapping after this change's rule edit, **when** the consistency test compares them, **then** the rule's table gains rows for the root workspace configs (`package.json`, `tsconfig.json`, `tsconfig.base.json`, `biome.json`, `bunfig.toml`) mapped to the TypeScript workspace layers, and every documented module area in the rule's table (including `doc/`, `tools/`, `scripts/`, `scripts/checks/`, `scripts/gate/`, `packages/`, `packages/testkit/src/conformance/`, `tests/conformance/`, `.github/workflows/`, and the root workspace configs) has a matching placement — a prefix entry, or the `*.test.ts` self-selection rule for a changed test file; the declared map translates the rule's check/CI targets to their `bun test` suites (for example `.github/workflows/**` and `scripts/checks/<check>.ts` → `tests/checks`), the rule names the data file as the canonical mapping, and a `tests/fixtures/**` path is deliberately unplaced and falls open. | F-2, DM-3 |
| AC-F3-1 | **Given** a timing file and a data file that declares `budgetMs`, **when** the table renders, **then** the target column (or its footer) shows the budget in minutes to one decimal, and every file whose raw duration exceeds the budget is marked `over`; when no budget is declared the target reads exactly `target unset`. | F-3, DM-2, DM-5 |
| AC-F3-2 | **Given** a file over the declared budget, **when** the battery runs, **then** the exit code and the pass/fail verdict are unchanged (a green run stays green at exit 0 and a red run stays red at its non-zero code). | F-3, NFR-6 |
| AC-F3-3 | **Given** the measured table, **when** the lane chooses which slow files to target, **then** the choice is a lane judgement recorded from the measured list and the tool enforces no hard over-budget failure. | F-3, DM-5 |
| AC-F3-4 | **Given** a `--budget <ms>` override, **when** the renderer runs, **then** the displayed target uses the override for that invocation only, the declared data file is unchanged, and the test result and gate verdict are unchanged. | F-3, DM-5, NFR-6 |
| AC-F3-5 | **Given** no `scripts/gate/affected-tests.yaml`, an unparseable data file, or a data file without `budgetMs`, **when** `run` or `render` renders the table, **then** the table still prints every file in the timing file with the ten slowest in minutes, its table footer reads exactly `target unset` (the per-row target status carries only `over`/`ok`), one line names `scripts/gate/affected-tests.yaml` and `budgetMs`, no partial or empty table is printed, and the exit code remains the test child's (render never changes a verdict). | F-1, F-3, DM-2, DM-5, NFR-6 |

**Ticket acceptance trace:**

| Ticket requirement / criterion | Spec acceptance criteria |
|---|---|
| Report per-file durations, not one total | AC-F1-1 |
| Ticket AC-1: one battery run yields a per-file duration table, ten slowest named with minutes | AC-F1-1 |
| While it works, a lane runs the tests its change affects; the whole battery once, at the gate | AC-F2-1, AC-F2-2, AC-F2-3, AC-F3-2 |
| Ticket AC-2: a lane names, before it starts, which files its change affects | AC-F2-1 (reading in §5.1) |
| The slowest files are named with a target, decided in the lane from the measured list | AC-F1-1, AC-F3-1, AC-F3-3 |

**Design settlement trace (TDR-0081):**

| TDR arm / default | Decision | Acceptance |
|---|---|---|
| D1 repository tooling | DEC-1 | AC-F1-5, §7.2 |
| D2 one run, timing file, renderer | DEC-1, DM-1, DM-2, DEC-3 | AC-F1-1..AC-F1-4 |
| D3 diff + declared map + `--changed` + remainder | DEC-1, DM-3, DM-4, DEC-2, DEC-6 | AC-F2-1..AC-F2-5 |
| D4 report-only target | DEC-1, DM-5, DEC-4 | AC-F3-1..AC-F3-5 |
| Wiring arm unsettled by the TDR | DEC-5, DM-6 | AC-F1-5 |
| Three defaults (budget, map, scratch) | DEC-2, DEC-3, DEC-4 | AC-F2-5, AC-F1-3, AC-F3-1 |

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- One pull request against `main-tools`, carrying the new tool and data file, the `package.json` rewiring and two entry points, the rule update, the four deliberate `scripts.test` re-pins, and the new tool tests; the already-tracked TDR-0081 (committed at a48f9ff26) and its already-committed `00-index.md` row are verified, not re-landed.
- Delivery order (the plan's four phases): **phase 1** the timing-file contract, the pure renderer (including the `--budget` display override), and the decision record; **phase 2** the `run` wrapper, the `test` rewiring, and the four re-pins; **phase 3** the declaration, the resolver, and the selector; **phase 4** the measured map and budget, the rule reconciliation, the consistency and wiring tests, and the declaration demonstration. The data file is created in phase 4, not with the declaration; the `--budget` override belongs to phase 1, not after the data file.
- The budget's concrete value is captured from this change's first full battery run and recorded in the data file before the quality gate. The phase-4 order is deliberate and consistent with DM-2/DM-5: the first full measurement runs before the data file exists, so its table renders `target unset`; the measured median is then written as `budgetMs`, and a re-render shows the measured target. The change does not claim a wall-time reduction, and the PR description states the measured baseline and the selective-run scope plainly.
- No feature flag, no CI change, and no changeset. The commands `pnpm test` and `pnpm check` remain the documented gate invocations; the new affected commands are additive.
- Quality-gate evidence is captured with `TMPDIR=$PWD/tmp/tmpdir`, the workspace's approved temporary root.
- If the first full run's per-file table is unavailable for any reason, the budget ships at the declared derivation's fallback (the measured median), and the PR records the honest gap and the retune follow-up; no fabricated number ships.

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

None. There is no persisted record, schema identifier, or stored document to migrate. The data file is seeded from `.ai/rules/testing-strategy.md` §Module-to-test mapping, mirrored row by row, and is a committed development artifact. The budget is seeded from the first full run's measured table as delivery evidence. No runtime migration, no backfill, and no database change exist.

## 20. PRIVACY / COMPLIANCE REVIEW

- The scratch timing file contains only repository-relative test-file paths and integer millisecond durations. It lives under the git-ignored `tmp/` tree, is never committed, and contains no personal data, secret, credential, account figure, or host-specific absolute path.
- The declared data file contains only repository path prefixes and `bun test` filters; it contains no data from any external system.
- The tool performs no network read, no credential read, and no owner CLI invocation. It reads the local timing file, the local git diff, and local data files only.
- No telemetry leaves the host. No new third-party processor, consent, or retention obligation is created.

## 21. SECURITY REVIEW HIGHLIGHTS

- **No new remote surface.** The tool spawns exactly one local `bun test` child with fixed arguments; it runs no shell, fetches nothing, and reads no credential.
- **No arbitrary execution.** The data file's `suites` entries are passed to `bun test` as path filters, not executed as shell; the data file is parsed and an unknown `version` or malformed entry fails open to the whole battery rather than running an unexpected command.
- **No injection surface.** The table prints repository-relative paths and integers from Bun's own timing file; no raw response body, environment value, or free text is echoed.
- **Scratch hygiene.** The scratch file is under the ignored `tmp/` root and cannot be committed or discovered as a suite.
- **Gate integrity is a security property.** Selective running fails open, so a change cannot narrow the tests that decide merge evidence by touching an unmapped data file.

## 22. MAINTENANCE & OPERATIONS IMPACT

- **The map is maintained.** Every new suite or module area needs a matching prefix entry; a gap is safe (it falls open to the whole battery) but costly, so the consistency test and the rule's table keep the map current.
- **The budget is retuned deliberately.** The declared `budgetMs` is a target, not a contract; it is retuned from a measured table and recorded in the data file. A later hard duration gate would be a new decision (TDR-0081 revisit trigger).
- **The four re-pinned suites are the tripwire.** A future change that narrows the test step, adds a bypass, or names a suite in a script still fails them; the fourth also keeps the discovery root `.` and the CI `pnpm test` assertion. The re-pin preserves that intent.
- **Known typecheck gap.** `pnpm typecheck` compiles the six package projects plus `tests/types` (only `*.type-test.ts`), so `scripts/gate/**` and `tests/gate/**` are not type-checked by the gate. This change adds no tsconfig project (out of scope); the new files follow `.ai/rules/typescript.md` §3 by hand (explicit return types on exports, no `any`, no `!`, no unjustified `as`), and `biome lint` still covers them. Follow-up: a later ticket may add a typecheck project for the gate tool; this change records the gap and does not close it.
- **The aggregate stays the one gate.** `script-surface`, the three exact aggregate pins, and `capsule-ci-parity` keep the chain's shape; no alternate aggregate or reordered step is introduced.
- **Phase-7 documentation reconciliation:**
  - `.ai/rules/testing-strategy.md`: add the `scripts/gate/**` row to §Module-to-test mapping and rows for the root workspace configs (`package.json`, `tsconfig.json`, `tsconfig.base.json`, `biome.json`, `bunfig.toml`) mapped to the TypeScript workspace layers; state that the declared map translates the rule's check/CI targets to their `bun test` suites (for example `.github/workflows/**` and `scripts/checks/<check>.ts` → `tests/checks`); state the per-file table, the ten-slowest report, the report-only target, the declaration, the union selector, and the fail-open rule in the testing-strategy and quality-gate sections; name `scripts/gate/affected-tests.yaml` as the canonical map and `tmp/tmpdir/gate-battery-timings.json` as the scratch file.
  - `AGENTS.md` "Running tests": add the new affected commands and the per-file table note if phase 7 finds the documented invocation materially changed; the documented gate invocations (`pnpm test`, `pnpm check`) are unchanged.
  - `doc/decisions/00-index.md`: verify that the already-committed TDR-0081 row is present with status `Proposed`; this change does not modify the index.
  - No `doc/spec/**` feature page change is required: the product surface (`verify gates`, the CLI, contracts) is unchanged.

## 23. GLOSSARY

| Term | Definition |
|------|------------|
| Gate battery | The repository's aggregate `check` chain (`pnpm check`), measured at 1 707 s on a developer host |
| Test step | The `test` entry of the battery (`pnpm test`: `pretest` build, then `bun test`) |
| Timing file | Bun's `--timings` JSON document: `{version, files: {path: integer ms}}`, merged across runs |
| Per-file table | The printed report of the duration of every test file present in the timing file (the files this run executed), sorted slowest first |
| Ten slowest | The first ten rows of the table, named with their minutes |
| Target | The declared per-file budget shown in the table; a lane judgement, not a gate threshold |
| Over-budget | A file whose measured duration exceeds the declared budget; marked, never blocking |
| Declaration | The print of changed paths and the test files they affect, made before any test runs and with the change present; executes no test |
| Affected set | The union of Bun's `--changed` selection and the declared mapped suites |
| Declared map | The path-prefix-to-suite data in `scripts/gate/affected-tests.yaml` mirroring the rule's table |
| Fail-open | Running the whole battery with a printed reason instead of narrowing when a path, the map, or the base cannot be placed or resolved |
| Selective run | The lane's iteration run of the affected set only; never the gate |
| Scratch root | The git-ignored `tmp/tmpdir` tree approved for temporary files |
| Wiring arm A | `test` wraps the tool; the aggregate `check` chain is unchanged |

## 24. APPENDICES

### Appendix A: Declared data file (authoritative sketch)

The entries below are the complete map, derived row by row from `.ai/rules/testing-strategy.md` §Module-to-test mapping. The rule remains the authority and the consistency test (AC-F2-5) compares the two. Order is not semantically significant: placement is by the longest matching prefix. `budgetMs` is a placeholder filled from the phase-4 measurement (DEC-4); no concrete number is pinned in this specification.

```yaml
version: 1
budgetMs: <measured at phase 4>   # median of the first full run, up to the next 5 s; no value is pinned in this specification
entries:
  # Documentation and templates: static/diff and content checks only, no bun suite.
  - prefix: "doc/"
    suites: []
  # Bash tool and bash script tests run outside bun.
  - prefix: "tools/"
    suites: []
  - prefix: "scripts/"
    suites: []          # scripts/.tests bash suites are not bun suites; the longer prefixes below win
  # Longer prefixes outrank "scripts/": invariant checks and the gate tool.
  - prefix: "scripts/checks/"
    suites: ["tests/checks"]
  - prefix: "scripts/gate/"
    suites: ["tests/gate"]
  # TypeScript workspace layers.
  - prefix: "packages/"
    suites: ["tests/structure", "tests/behaviour", "tests/boundaries"]
  - prefix: "packages/testkit/src/conformance/"
    suites: ["tests/conformance", "tests/structure/conformance-coverage.test.ts"]
  - prefix: "tests/conformance/"
    suites: ["tests/conformance", "tests/checks/conformance-workflow.test.ts"]
  # CI workflow definitions and the boundary rule.
  - prefix: ".github/workflows/"
    suites: ["tests/checks"]
  - prefix: ".dependency-cruiser.cjs"
    suites: ["tests/boundaries"]
  # Root workspace configs resolve to the TypeScript workspace layers.
  - prefix: "package.json"
    suites: ["tests/structure", "tests/behaviour", "tests/boundaries"]
  - prefix: "tsconfig.json"
    suites: ["tests/structure", "tests/behaviour", "tests/boundaries"]
  - prefix: "tsconfig.base.json"
    suites: ["tests/structure", "tests/behaviour", "tests/boundaries"]
  - prefix: "biome.json"
    suites: ["tests/structure", "tests/behaviour", "tests/boundaries"]
  - prefix: "bunfig.toml"
    suites: ["tests/structure", "tests/behaviour", "tests/boundaries"]
```

Placement rules:

- **Longest prefix wins.** A path equals an entry's `prefix` or starts with `prefix + "/"`; the longest matching prefix governs, so `scripts/checks/` and `scripts/gate/` outrank `scripts/`, and `packages/testkit/src/conformance/` outranks `packages/`. Duplicate prefixes, and equal-length prefixes that both match one path, are a map-validation refusal (they would be unreachable or ambiguous), so no tie-break rule exists.
- **Translation.** The map translates the rule's check/CI targets to their `bun test` suites: for example `.github/workflows/**` and `scripts/checks/<check>.ts` both resolve to `tests/checks`, and the root workspace configs resolve to the TypeScript workspace layers.
- **Self-selection.** A changed path that is itself a `*.test.ts` file is added to the affected set directly, whether it lives under `tests/` or beside a package. Editing a test file therefore always runs that file without a broad `tests/` entry.
- **`tests/fixtures/**` is deliberately unplaced.** A changed fixture is a runtime-read data file whose suite cannot be placed statically, so it falls open to the whole battery; running more than the changed file needs is the safe direction required by TDR-0081 C-5.
- **Root workspace configs are exact file names.** The root `tsconfig*.json` set is enumerated as `tsconfig.json` and `tsconfig.base.json`; any other `tsconfig*.json` path that is not enumerated falls open rather than being guessed.
- **Empty suites are a placement, not a gap.** `doc/`, `tools/`, and `scripts/` are placed as "no bun suite" because the rule maps them to static/content or bash checks; they are not unplaced and do not trigger the whole-battery fallback.


### Appendix B: Timing file contract

```json
{
  "version": 1,
  "files": {
    "tests/behaviour/example.test.ts": 1240,
    "tests/structure/example.test.ts": 37
  }
}
```

The renderer accepts only a non-negative integer per `files` entry, a `version` it knows, and a `files` object; anything else is a refusal naming the observed shape. The file is merged by Bun across runs and is truncated before every battery run.

### Appendix C: Table shape

```
Per-file test durations (1 707 s measured baseline; this run: N files)
#    file                                         duration   target
1    tests/behaviour/<slowest>.test.ts            27.8m      over
2    tests/behaviour/<next>.test.ts               12.1m      ok
...
10   tests/structure/<tenth>.test.ts              0.4m       ok
     ten slowest named above; target = 5.0m (declared budget)
```

Minutes are one decimal, sorted by raw milliseconds descending, ties by path ascending. The target column is the per-row `over`/`ok` status; the declared budget appears in the footer in minutes to one decimal (`target = 5.0m`). An `over` mark is visible and never changes the exit code. When no data file or no `budgetMs` is present, the footer reads exactly `target unset`, one line names `scripts/gate/affected-tests.yaml` and `budgetMs`, no row is marked `over`, and the exit code is unchanged.

### Appendix D: Documents read to author this specification

- The GH-424 ticket body and the GH-424 pm-notes, including the measured Bun probe (timing file, `--changed`, JUnit) and the 1 707 s / 27.8 min baseline.
- TDR-0081 (the four settled arms and the three defaults left open) and its `doc/decisions/00-index.md` row.
- `.ai/rules/testing-strategy.md`, `.ai/rules/typescript.md`, and `AGENTS.md`.
- `package.json`, `bunfig.toml`, `tests/preload.ts`, `scripts/build-binary.ts`, and `scripts/checks/script-surface.ts`.
- The pinned assertions in `tests/checks/privacy-ci-wiring.test.ts`, `tests/checks/parity-gate-wiring.test.ts`, `tests/checks/milestone-gate.test.ts`, `tests/checks/ci-checks.test.ts`, `tests/checks/license-ci-binding.test.ts`, and `tests/checks/capsule-ci-parity.test.ts`.
- `doc/spec/features/feature-verify-gates.md` (the product merge battery that runs no suite).

### Appendix E: Specification findings

- **SF-1 (no TDR contradiction).** No contradiction with TDR-0081 was found. One pm-notes line records an earlier "JUnit reporter" duration decision (2026-11-30) that is superseded by the later pm-notes entry recording TDR-0081 and by TDR-0081 §Decision D2 ("One battery run, Bun's timing file, and a renderer with a binding input contract"). This specification follows TDR-0081 D2 and its Evidence row; the earlier pm-notes line is superseded, not a competing requirement.
- **SF-2 (wiring choice).** Arm A is chosen over Arm B; the reasoning and the exact re-pins are recorded in DEC-5 and §8.5.

### Appendix F: Pinned assertion re-pin sheet (wiring arm A)

| Suite | Assertion at specification time | Disposition |
|---|---|---|
| `tests/checks/privacy-ci-wiring.test.ts` | `manifest.scripts.test` is `"bun test"`; the script has no bypass | Re-pin to the tool invocation; keep the no-bypass loop and add the tool path |
| `tests/checks/parity-gate-wiring.test.ts` (TC-GATE-001) | `packageJson.scripts.test` is `"bun test"`; the ts-test job runs exactly `pnpm test` | Re-pin the script to the tool invocation; reword the test name to "runs Bun's own runner over the whole tree, no bypass, no narrowed path"; keep the workflow assertion |
| `tests/checks/milestone-gate.test.ts` | `scripts.test` is `"bun test"` | Re-pin to the tool invocation; keep "no manifest script names a suite / the workflow path" |
| `tests/checks/merge-suite-discovery.test.ts` (TC-F7-006) | `manifest.scripts?.test` is `"bun test"`; `bunfig.toml` contains `root = "."`; CI contains `pnpm test` | Re-pin the script to the tool invocation; keep all three assertions (Bun's own runner over the whole tree, discovery root `.`, CI `pnpm test`); no assertion deleted |
| `tests/checks/ci-checks.test.ts` | exact aggregate `check` string | Unchanged (arm A) |
| `tests/checks/privacy-ci-wiring.test.ts` (`AGGREGATE`) | exact aggregate `check` string | Unchanged (arm A) |
| `tests/checks/license-ci-binding.test.ts` (`PINNED_CHECK`) | exact aggregate `check` string | Unchanged (arm A) |
| `tests/checks/capsule-ci-parity.test.ts` | aggregate contains `pnpm test` and `pnpm check:boundaries` | Unchanged (arm A) |

### Appendix G — Definition of Done

The change is done when every bullet below is true and evidenced; each bullet names the acceptance criteria or NFRs that prove it.

1. One `pnpm check` (or `pnpm test`) run prints a per-file duration table with every file in the timing file (the files this run executed) and the ten slowest in minutes, from the single `bun test` execution; when no data file or no `budgetMs` exists, the table footer reads `target unset` and the exit code is unchanged. [AC-F1-1, AC-F3-5, NFR-1, NFR-4]
2. A red test run still prints the table and exits with the child's non-zero code. [AC-F1-2, NFR-6]
3. The scratch timing file is truncated before each run; a seeded stale entry does not appear. [AC-F1-3, DM-7]
4. An absent, unparseable, unknown-version, or non-integer timing file is refused by name with no partial table. [AC-F1-4, DM-1]
5. The `test` script runs the tool over the whole tree with no bypass; the aggregate `check` string is byte-unchanged; `script-surface` is green; the four `scripts.test` pins are re-pinned with intent preserved and no assertion deleted. [AC-F1-5, NFR-8, DEC-5, Appendix F]
6. The declaration prints changed paths and affected test files before any test runs. [AC-F2-1, DM-4]
7. A changed data file's mapped suite runs in the declared remainder even when `--changed` selects nothing. [AC-F2-2, DM-4]
8. Every fail-open condition runs the whole battery with the reason printed; a zero-test selective run is never a pass — it exits 0 with the explicit `nothing selected` sentence, and a documented pre-spawn failure exits 2; the declaration command exits 0 when it prints a declaration or a fail-open announcement and exits 2 only on a malformed invocation. [AC-F2-3, NFR-7]
9. A documentation-only change states that no test file is affected. [AC-F2-4]
10. The declared map matches the rule's table — which gains the root workspace-config rows and translates its check/CI targets to `bun test` suites — and the rule names it canonical. [AC-F2-5, DM-3]
11. The table carries the target column and marks over-budget files when a budget is declared; an absent data file or absent `budgetMs` renders `target unset` with a naming line and no `over` marks, and changes no verdict; an over-budget file changes no verdict; the lane chooses targets from the measured list; `--budget` is display-only. The phase-4 order is consistent: the first measurement renders `target unset`, the data file is then written from the measured median, and a re-render shows the measured budget. [AC-F3-1..AC-F3-5, NFR-6]
12. Zero second executions, zero added dependencies, zero XML parsers; the renderer is bounded and deterministic; the scratch file is git-ignored and secret-free. [NFR-1..NFR-5]
13. `TMPDIR=$PWD/tmp/tmpdir pnpm check` passes with every suite executed; the supplementary commit-range gate reports `PASS` or `SKIP`; an unresolved `ERROR` is never recorded as a pass.
14. TDR-0081 is already tracked (committed at a48f9ff26) and its `00-index.md` row is already committed at fc7731d7d; this change verifies both (present, status `Proposed`) and re-lands or modifies neither; phase 7 reconciles `.ai/rules/testing-strategy.md` and, if material, `AGENTS.md`; no `doc/spec/**` product page changes. [§22, §16]

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-11-30 | `@spec-writer` | Initial specification for GH-424; renders TDR-0081 D1–D4 into F-1..F-3 and fourteen acceptance criteria; settles the map home/format, the scratch file, the budget derivation, the wiring arm A, and the AC-2 reading; records the ticket typo and the superseded JUnit pm-notes line as findings |
| 1.1 | 2026-11-30 | `@spec-writer` | Revision after test-plan findings: SF-1 completes Appendix A into an authoritative map (all documented rule areas, the root workspace configs, `*.test.ts` self-selection, and `tests/fixtures/**` deliberately unplaced) and aligns AC-F2-5; SF-2 makes the fail-open enumeration consistent (five total, four map-side in DM-3, the unresolvable base named execution-side in DM-4); SF-3 scopes AC-F1-1 and §5.1 F-1 to the files present in the timing file. No AC renumbering, no scope, and no TDR-0081 re-decision |
| 1.2 | 2026-11-30 | `@spec-writer` | Revision after plan findings: INC-1 corrects the `scripts.test` pin count from three to four, adding `tests/checks/merge-suite-discovery.test.ts` (TC-F7-006) everywhere the pins are enumerated and preserving its discovery-root and CI assertions; INC-4 rewords the `00-index.md` row as already committed at fc7731d7d and only verified, so only the untracked TDR file is decision scope; INC-3 records that the map is parsed with the existing `yaml` 2.9.1 devDependency (no new package); INC-5 records the known `scripts/gate`/`tests/gate` typecheck gap and a later-ticket follow-up. No AC renumbering and no scope change |
| 1.3 | 2026-11-30 | `@spec-writer` | Revision after DoR iteration 1: F1 makes the phase-4 measurement executable — `run`/`render` do not require the data file, render `target unset` when the map or `budgetMs` is absent, and add AC-F3-5; F3 makes the rule edit explicit (root workspace-config rows and the check/CI-to-`bun test` translation) and aligns AC-F2-5; F7 removes the unreachable tie-break and makes duplicate/equal-length prefixes a validation refusal; F8 removes the false ticket-typo finding; F9 rewords AC-F2-1 to "before running tests, with the change present"; F11 declares the `nothing selected` exit 0 and the pre-spawn exit 2. One new AC (AC-F3-5); no renumbering and no scope change |
| 1.4 | 2026-11-30 | `@spec-writer` | Revision after DoR iteration 2 advisories: R3 restates §18's delivery order as the plan's four phases (renderer/override → wrapper and re-pins → declaration/resolver/selector → map+budget+rule+wiring); R4 pins the target contract (per-row `over`/`ok`, budget in the footer to one decimal, `target unset` when absent) in AC-F3-1/DM-2/Appendix C; R5 records TDR-0081 as already tracked at a48f9ff26 and only verified; R7 declares the declaration command's exits (0 on a declaration or fail-open announcement, 2 only on a malformed invocation); R10 replaces the pinned `budgetMs` literal with a phase-4 placeholder. No AC renumbering and no scope change |

**Revision note (v1.4).** DoR iteration 2's spec-owned advisories are applied: the delivery order matches the plan's four phases; the rendered target contract is one shape (status per row, budget in the footer, `target unset` when absent); TDR-0081 is already tracked and is only verified; the declaration command's exit codes are declared (0 on a declaration or fail-open announcement, 2 only on a malformed invocation); and Appendix A no longer pins a `budgetMs` number. AC IDs and scope are unchanged (15 ACs).

---

## AUTHORING GUIDELINES

This specification was authored from the GH-424 ticket body (three required behaviours, two acceptance criteria, and the measured baseline), the GH-424 pm-notes (the scope decision, the measured Bun probe, and the lane record), and TDR-0081 (the four settled arms and the three defaults left to the specification). The delivered code and the pinned invariant suites were read to confirm the wiring constraints: `scripts/checks/script-surface.ts` permits new script names and pins the five named checks and the aggregate order; `scripts/build-binary.ts` is the precedent for a repository Bun TypeScript program; and the four `scripts.test` assertions and three aggregate assertions were read to state exactly which pins move and which do not.

The four TDR arms are rendered, not re-decided. The specification settles only the defaults the TDR left open (DEC-2, DEC-3, DEC-4) and the two choices the TDR did not fix (DEC-5 the wiring arm, DEC-6 the AC-2 reading). No implementation steps, file-level code tasks, or commit instructions are included; the document states contracts, behaviour, evidence, and acceptance only, so the test plan and delivery plan can be derived deterministically.

## VALIDATION CHECKLIST

- [x] `change.ref` matches the provided `workItemRef` (`GH-424`)
- [x] `owners` has at least one entry
- [x] `status` is "Proposed"
- [x] `change.milestone` is the tracker milestone title verbatim and equals the pm-notes value (`M4: Jaiship-native delivery`)
- [x] All sections present in order (1–25 plus guidelines and checklist)
- [x] ID prefixes consistent and unique (`F-`, `AC-`, `NFR-`, `RSK-`, `DEC-`, `DM-`)
- [x] Acceptance criteria reference at least one `F-` or `NFR-` ID and use Given/When/Then
- [x] Ticket AC-1 is carried by AC-F1-1 and ticket AC-2 by AC-F2-1, with the AC-2 reading stated in §5.1
- [x] NFRs include measurable values
- [x] Risks include Impact and Probability, a mitigation, and a residual risk
- [x] The measured baseline (1 707 s; 27.8 min test) is stated and no full-battery reduction is claimed
- [x] The created and edited surfaces are named, with the wiring arm and the exact re-pins recorded
- [x] No implementation details (no step-by-step code tasks, no commit instructions)
- [x] Front matter validates per the front-matter rules
