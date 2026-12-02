---
id: chg-GH-424-test-plan
status: Proposed
created: 2026-11-30
last_updated: 2026-12-01
owners: ["Juliusz Ćwiąkalski"]
service: "the repository gate battery: the `pnpm check` chain, its Bun test step, the per-file duration report, the affected-file declaration and selective run, and the repository testing rule"
labels: [change, m4, tooling, testing, gate, developer-experience, scripts]
version_impact: none
summary: "Verification map for GH-424: one battery run renders a deterministic per-file duration table from Bun's timing file (every file present in the timing file — the files this run executed — with the ten slowest named in one-decimal minutes, a per-row target status (`over`/`ok`) and the declared budget in the table footer, or `target unset` when no budget is declared); the `test` entry point spawns exactly one child, truncates the scratch file before it, forwards positional filters, refuses a caller-supplied timing flag, renders on green and red, always exits with the child's code, exits 2 before a spawn it cannot set up, and renders `target unset` with a naming line when the map or its `budgetMs` is absent (the phase-4 measurement state); a declaration prints changed paths and declared suites through one path-prefix map using longest-prefix placement, self-selects a changed `*.test.ts` file even when no entry places it, keeps `tests/conformance/` as the only test-area prefix, leaves `tests/fixtures/**` as the sole deliberate test-area exception so it fails open, and executes no test; the selective run unions `--changed` with the declared remainder and fails open to the whole battery on all five named conditions, exits 0 with the explicit nothing-selected sentence when both sets are empty, and never reports a zero-test run as a pass; and the wiring keeps `scripts.test` on Bun's own runner over the whole tree with no bypass, the aggregate `check` string byte-unchanged, the four `scripts.test` pins re-pinned with intent preserved and no assertion deleted, and `script-surface` plus the three aggregate pins green. 38 cases, all automated and hermetic: pure renderer, resolver, and selector cores over committed fixtures, injected child-runner and git-read seams at the two process/IO edges, zero real spawn of a 28-minute child, zero network, zero credential, zero real clock in product logic, and zero new dependency. The budget is measured once by the phase-4 rewired test entry (`TMPDIR=$PWD/tmp/tmpdir pnpm test`), written as `budgetMs` (median rounded up to the next 5 s) and evidenced by re-rendering the same timing file; lifecycle phase 9 then runs `TMPDIR=$PWD/tmp/tmpdir pnpm check` once as the gate — two full test executions, the accepted cost of keeping the recorded value measured and committed before the evidence run."
links:
  change_spec: ./chg-GH-424-spec.md
  implementation_plan: ./chg-GH-424-plan.yaml   # plan v1.3: four delivery phases, the budget-sequencing arm, INC-1..INC-7, DoR iter-1 F1..F11 and iter-2 R1..R11
  testing_strategy: ../../../../.ai/rules/testing-strategy.md
---

# Test Plan - M4-S53: The gate battery takes about 28 minutes; 97 per cent is the test step (M4)

## 1. Scope and Objectives

The behaviour under protection is the one the ticket names: the repository's 1 707-second `pnpm check` battery must become attributable and a lane's iteration must become cheap, without changing what the gate decides. This change adds a repository Bun TypeScript tool under `scripts/gate/`, one declared YAML data file, and a `package.json` rewiring, and this plan is the verification map for that contract: one battery run prints a per-file duration table from Bun's own timing file, a declaration names the changed paths and the test files they affect before anything runs (a changed test file placing itself, a changed fixture falling open), a selective run executes only the union of `--changed` and the declared remainder, and one declared per-file budget feeds a report-only target.

The integrity risks this plan pins are the ones where a plausible implementation is silently wrong: a renderer that reads a merged (stale) timing file and prints a file that did not run; a table that drops the ten-slowest framing on red; a wrapper that spawns twice, swallows the child's exit code, or lets a caller inject a second timing flag; a declaration that silently skips a path it cannot place; a selective run whose `--changed` step selects nothing for a changed data file and whose remainder therefore never runs; a fallback that runs the whole battery but reports it as a narrow pass; and a wiring change that narrows the whole-tree runner while "fixing" the four pinned `scripts.test` suites by deleting an assertion.

The plan is a verification map, not an execution claim: nothing here was run against a new implementation at authoring time, and phase ownership belongs to `chg-GH-424-plan.yaml`, authored in phase 4 after this plan. All 15 acceptance criteria are covered by at least one executable case (§3.1), all eight NFRs have a measurable case (§3.3), and all seven data-model contracts have a case (§3.2), across 38 cases. The ticket's two acceptance criteria are traced in §3.1 (ticket AC-1 → AC-F1-1; ticket AC-2 → AC-F2-1), and the six spec decisions in the settlement table beside it. The plan was authored against spec v1.0, revised to spec v1.1 for its three findings, aligned to spec v1.2 and delivery plan v1.1 (INC-1..INC-7), was remediated against DoR iteration 1 with spec v1.3 and delivery plan v1.2 (F1..F11), and is now remediated against DoR iteration 2 with spec v1.4 and delivery plan v1.3 (R1..R11), all carried in §8.3; three open questions with recommended defaults remain, none blocking.

### 1.1 In Scope

- **F-1 / DM-1 / DM-2 / DM-7, the report**: the timing-file contract (`version`, `files`, non-negative integer milliseconds) and its fail-loud refusals; truncation of the scratch file to a fresh state before the child runs; one table over every file in the timing file, sorted by raw milliseconds descending and then path ascending, with one-decimal minutes, the ten slowest named (all rows when fewer than ten), a per-row target status (`over`/`ok`) from the declared budget with the budget in the table footer as `target = 5.0m`, byte-identical repeated rendering, a bounded render at 1 000 files, and the always-render-on-red path.
- **F-1 / DM-6 / NFR-1 / NFR-6, the wrapper**: exactly one child `bun test` invocation with the tool's own timing flags (`--timings` pointed at the scratch file, plus `--update-timings`), positional filters forwarded, a caller-supplied timing flag refused, the child's exit code preserved on green and red, a fail-closed non-zero exit before the spawn, a loud non-fatal diagnostic when a green child leaves an unrenderable timing file, and creation of `tmp/tmpdir` when absent.
- **F-2 / DM-3 / DM-4, declaration and selection**: local git diff against a base plus working tree, longest-prefix placement (including the equality and separator boundaries; duplicate prefixes are a map-validation refusal, so no tie rule exists), `suites: []` as "no bun suite" for a documentation-only change, `*.test.ts` self-selection so a changed test file is always affected without a broad `tests/` entry, `tests/fixtures/**` as the single deliberate unplaced exception that fails open, unplaced paths named, one declared map with `version`, `budgetMs`, and `entries`; declaration executes no test; selection runs `bun test --changed` with the base reference, then the declared remainder, and fails open to the whole battery with the printed reason on all five conditions (unplaced path, absent map, unparseable map, unknown version, unresolvable base), with "nothing selected" when both sets are empty and never a zero-test pass.
- **F-3 / DM-5, the report-only target**: the per-row `over`/`ok` target status, the footer budget line in minutes to one decimal, the display-only `--budget` override (a millisecond value), the `target unset` arm when the map or `budgetMs` is absent (one naming line, the child's code, a whole table), and the proof that an over-budget file changes no exit code and writes no data file.
- **AC-F2-5, map/rule consistency**: the YAML map and `.ai/rules/testing-strategy.md` §Module-to-test mapping cover the same documented areas (`doc/`, `tools/`, `scripts/`, `scripts/checks/`, `scripts/gate/`, `packages/`, `packages/testkit/src/conformance/`, `tests/conformance/`, `.github/workflows/`, `.dependency-cruiser.cjs`, and the root workspace configs), changed test files place themselves, `tests/fixtures/**` is the deliberate unplaced exception, and the rule names `scripts/gate/affected-tests.yaml` as the canonical mapping data.
- **AC-F1-5 / NFR-8, wiring integrity**: `scripts.test` invokes the tool, no bypass token, the aggregate `check` string byte-unchanged (still containing the literal `pnpm test`), `script-surface` green, the four `scripts.test` pins re-pinned with intent preserved and no assertion deleted (including `tests/checks/merge-suite-discovery.test.ts`, which keeps its discovery-root and CI `pnpm test` assertions), and the `capsule-ci-parity` aggregate assertions still holding.
- **Placement**: a new `tests/gate/` layer, verified permitted (§4.1) with the fallback recorded.

### 1.2 Out of Scope & Known Gaps

- **Any claim that the full-battery wall time falls** (spec NG-1). The 1 707 s and 27.8-minute test step are the report's denominator only; no case asserts a wall-time improvement, and no case asserts a wall-time bound on the test step.
- **A hard over-budget failure or a duration gate** (spec NG-2). No case expects a non-zero exit from a duration value; the one case that touches it proves the opposite (TC-RENDER-008).
- **The product surface** (spec NG-3): no case exercises a CLI family, a `verify gates` mode, a contract, a schema, a conformance inventory, a prompt-required command, a help page, or installer registration. `pnpm check:prompt`, `pnpm check:help`, and `pnpm check:exports-parity` are expected green as a consequence of not touching them, and the aggregate gate in phase 9 is the evidence.
- **The absent map/budget state is in scope, not a gap.** `run`/`render` do not require the map: an absent map or an absent `budgetMs` renders the table with the footer target exactly `target unset` plus one line naming the data file and `budgetMs`, keeps the child's exit code, and prints no partial table (this is the phase-4 measurement state, and TC-RUN-008 pins it). The declaration and selection keep their five fail-open arms unchanged.
- **A second test execution, a per-file re-run sweep, or any change to which tests the gate runs** (spec NG-5). No case performs a real full test run; the union and remainder arms are proved with an injected child-runner seam over fixture arguments.
- **CI job topology, workflow edits, and changesets** (spec NG-7). `scripts.test` stays a script, the CI `ts-test` job keeps running exactly `pnpm test`, and no `.changeset/*` file is expected.
- **A dependency-graph selector** (spec NG-8). No case asserts import-graph behaviour of the tool; `--changed` is treated as Bun's behaviour, not the tool's.
- **The real 28-minute battery** (the two deliberate exceptions, settled by the plan's budget arm, v1.0 carried into v1.2). No automated case invokes a full test execution. Phase 4 runs the rewired test entry once (`TMPDIR=$PWD/tmp/tmpdir pnpm test`) as the measurement: it is the battery's own test step, it writes `tmp/tmpdir/gate-battery-timings.json`, and its median per-file duration rounded up to the next 5 s becomes the `budgetMs` written in `scripts/gate/affected-tests.yaml`; the same timing file is then re-rendered with `render` (no re-run) to evidence the delivered target. Lifecycle phase 9 runs `TMPDIR=$PWD/tmp/tmpdir pnpm check` once as the gate. That is **two** full test executions, and the cost is accepted because the recorded value stays measured and committed before the evidence run (§7.3).
- **Phase-7 documentation reconciliation** (`chg-GH-424-spec.md` §22): the `scripts/gate/**` row in `.ai/rules/testing-strategy.md`, the battery/report description, the affected-selection and narrow-first rule, and the conditional `AGENTS.md` "Running tests" note. TC-GMAP-001 asserts that the rule names the data file, that every documented area is placed (by prefix or by test-file self-selection), and that `tests/fixtures/**` is the single declared exception; the prose quality of the rule edit is review scope, not a case. `doc/spec/**` product pages change nothing, so they carry no case.

### 1.3 Definition of Done (consolidated)

The change is Done when each of the following holds, judged from evidence rather than assertion.

1. **Every AC proven by its mapped cases** (§3.1): each of AC-F1-1..AC-F1-5, AC-F2-1..AC-F2-5 and AC-F3-1..AC-F3-5 has at least one executable case whose assertions are named.
2. **The report is deterministic and honest**: TC-RENDER-001..005 prove ordering, one-decimal minutes, the ten-slowest framing, the per-row `over`/`ok` target status, the footer budget line, byte-identical repeated rendering, and no clock/path/locale dependence; TC-RENDER-006 bounds the render at 1 000 files; and TC-RUN-003/004/008 prove the wrapper's target resolution from an injected `loadMap` — the declared budget, and `target unset` with one naming line when the map or `budgetMs` is absent, with the child's exit code and a whole table either way.
3. **The measurement rides one execution**: TC-RUN-002 counts exactly one child per run through the injectable child-runner seam; no case spawns a real test run.
4. **Nothing narrows silently**: TC-SELECT-001..006 and TC-DECL-004..008 cover the union, the data-file arm, the unreadable step-1 file, the empty-both arm, test-file self-selection, the deliberate fixture fall-open, and all five fail-open conditions with their printed reasons.
5. **The wiring preserves the gate**: TC-GWIRE-001..005 prove the tool invocation, the byte-unchanged aggregate string, `script-surface` green, `capsule-ci-parity` intact, the four deliberate re-pins with no assertion deleted — including `tests/checks/merge-suite-discovery.test.ts`, which keeps its three assertions — and zero new dependencies (the existing `yaml` 2.9.1 devDependency is the map loader's one non-builtin import).
6. **Hermeticity and hygiene**: zero network, zero credential read, zero real spawn of an owner CLI or of a test run, zero real clock in product logic, and a secret-free, repository-relative-only scratch file (TC-GHYG-001).
7. **The budget was measured once in phase 4 and the gate ran once at phase 9** (delivery plan v1.3, arm settled in v1.0). Phase 4: `TMPDIR=$PWD/tmp/tmpdir pnpm test` measured the tree once, the median per-file duration rounded up to the next 5 s was written as `budgetMs` in the data file, and the same timing file was re-rendered to evidence the delivered target with no re-run. Phase 9: `TMPDIR=$PWD/tmp/tmpdir pnpm check` ran once as the gate. The supplementary commit-range gate `./scripts/lint-commit-range.sh --base origin/main-tools` is PM-run at phase 9 and reports PASS or SKIP (§7.3). A check that did not run is never reported as passing.
8. **Every plan phase complete with per-phase `notes:` evidence** in `chg-GH-424-pm-notes.yaml`, and no AC met only by a TODO row (there are none).

## 2. References

- Change specification v1.4 (§25: v1.1 applied this plan's three findings; v1.2 applied the plan's INC-1, INC-3, INC-4 and INC-5; v1.3 settles DoR F1/F3/F8/F9/F11 — the map-free `run`/`render` target contract as the new AC-F3-5, AC-F2-5 requiring the rule's root-config rows and the map's check/CI translation, the corrected SF-2 note, the AC-F2-1 'before running any test, with the change present' wording, and the declared exit codes 0/2 carried by AC-F2-3 — and removes the unreachable lexicographic tie rule in favour of a duplicate-prefix refusal; v1.4 settles the declaration command's exit codes — 0 for a declaration or a fail-open announcement, 2 for a malformed invocation — and the remaining DoR iter-2 wording): `./chg-GH-424-spec.md` — §4 goals G-1..G-6 and §4.1 success metrics; §5 capabilities F-1..F-3 and §5.1 capability details (F-1 one run/one table, F-2 declared set/union/fail-open, F-3 report-only target, plus the AC-2 reading); §6 flows 1–5 (battery run, declaration, selective run, red battery still reports, reading the target); §7 scope boundaries; §8.3 DM-1..DM-7 (DM-3 self-selection and the deliberate `tests/fixtures/**` fail-open, DM-4 the five fail-open conditions split four map-side plus one execution-side), §8.4 external integrations, §8.5 backward compatibility (the four exact `scripts.test` re-pins and the unchanged aggregate pins); §9 NFR-1..NFR-8; §10 observability; §11 risks RSK-1..RSK-12; §12 assumptions; §14 open questions; §15 DEC-1..DEC-6; §16 affected components; §17 acceptance criteria AC-F1-1..AC-F3-5 (AC-F1-1 scoped to the files present in the timing file; AC-F2-5 aligned to the complete map plus self-selection; AC-F3-5 the map-free `target unset` render path) with the ticket trace and the TDR settlement trace; §18 rollout (evidence convention, delivery order, budget capture); §20 privacy; §21 security; §22 maintenance and phase-7 reconciliation; §24 Appendix A (the now-authoritative declared data file, with the longest-prefix, self-selection, deliberately-unplaced-fixtures, root-config and exact-prefix placement rules), Appendix B (timing file contract), Appendix C (table shape), Appendix F (pinned assertion re-pin sheet), Appendix G (Definition of Done), §25 the v1.1 revision note.
- Definition of Ready iteration 1: `./readiness-review/readiness-iter-1.md` — verdict NOT_READY; the seven blocking findings F1..F7 and the advisories F8..F11, of which this plan remediates F2, F5, F6, F7 and aligns F9 and F11 (§8.3).
- Delivery plan v1.3 (§ revision log: v1.0 the four-phase plan, v1.1 the INC-1..INC-7 alignment, v1.2 the DoR iter-1 F1..F11 remediation, v1.3 the DoR iter-2 remediation including the phase-2 `tests/fixtures/gate/maps` declaration): `./chg-GH-424-plan.yaml` — four delivery phases; the budget-sequencing arm (phase 4 measures `TMPDIR=$PWD/tmp/tmpdir pnpm test` once with `target unset`, writes the derived `budgetMs`, reconciles the rule, re-renders the same timing file, then lifecycle phase 9 runs `pnpm check` once; two full test executions, accepted); the gate convention (no `pnpm check` inside a plan phase except the phase-4 measurement); and the findings INC-1 (four `scripts.test` pins, adding `tests/checks/merge-suite-discovery.test.ts`), INC-2 (the 7.3 budget-ordering contradiction, resolved by the arm above), INC-3 (`yaml` 2.9.1 as the map loader's one non-builtin import), INC-4 (the `00-index.md` row is already committed and only verified), INC-5 (the `scripts/gate`/`tests/gate` typecheck gap, recorded with a later-ticket follow-up), INC-6 (the declaration demonstrated by hand; the selective run recorded as not executed because this change's own declaration plans the whole battery), and INC-7 (the pm-notes privacy-literal finding, resolved by redaction; `bun run scripts/checks/privacy-literals.ts` is green).
- Decision record: `doc/decisions/TDR-0081-gate-battery-duration-and-affected-selection.md` — D1 repository tooling, D2 one battery run with Bun's timing file and a fail-loud renderer, D3 git-diff declaration through a declared map plus `--changed` execution and the declared remainder, D4 a report-only target; constraints C-1..C-7; the measured engine facts (merge-on-write, red run still writes the file, `--changed` selects nothing for a changed data file, positional filters do not union with `--changed`).
- Testing strategy: `.ai/rules/testing-strategy.md` — `bun:test` under `tests/**/*.test.ts`; fixtures never named `*.test.ts`; permanent suites assert the current tree, never a diff against a moving base; §Module-to-test mapping and §Conventions (narrow first); evidence recorded in change artifacts; TypeScript authoring rules in `.ai/rules/typescript.md` (§0 non-negotiables, §5 purity/seams, §6 injection without frameworks, §9 test authoring).
- Ticket: GitHub issue #424 (M4-S53, milestone "M4: Jaiship-native delivery") — three required behaviours, two acceptance criteria, and the 1 707 s / 27.8-minute baseline.
- Delivered code and configuration the assertions rest on: `package.json` (`check` chain of fourteen steps, `test`, `pretest`, `build:binary` as the precedent entry for a `bun run` program at `scripts/`); `bunfig.toml` (`root = "."`, `pathIgnorePatterns` `tmp/**`, `node_modules/**`, `**/dist/**`, preload); `tests/preload.ts` (creates `tmp/tmpdir` once per process, intercepts real spawns of owner CLI binaries); `scripts/build-binary.ts` (the injected `now` and `git` seam precedent); `scripts/checks/script-surface.ts` (`NAMED_CHECKS`, `ALTERNATE_AGGREGATES`, the bypass list `|| true`, `--no-verify`, `--passWithNoTests`, `--filter`, `continue-on-error`).
- Delivered suites this change re-pins or must not disturb: the **four** `scripts.test` pins — `tests/checks/privacy-ci-wiring.test.ts` (TC-WIRE-003: `manifest.scripts.test` is `"bun test"` plus the bypass loop; `AGGREGATE`), `tests/checks/parity-gate-wiring.test.ts` (TC-GATE-001: the `ts-test` job runs exactly `pnpm test`, no narrowed invocation, `packageJson.scripts.test`, and the discovery-root case), `tests/checks/milestone-gate.test.ts` (`scripts.test`, and the serialized-scripts assertions forbidding `milestone` and `tests/checks` in any manifest script), and `tests/checks/merge-suite-discovery.test.ts` (TC-F7-006, "the aggregate test stage is the one that discovers them": `manifest.scripts?.test`, `bunfig.toml` `root = "."`, and CI containing `pnpm test`) — plus the aggregate pins: `tests/checks/ci-checks.test.ts` (the exact aggregate `check` string), `tests/checks/license-ci-binding.test.ts` (`PINNED_CHECK`), `tests/checks/capsule-ci-parity.test.ts` (TC-CAP-059: CI runs `pnpm check`, CI runs `bun test tests/structure`, and `check` contains `pnpm test` and `pnpm check:boundaries`).
- Repository invariants the new files must satisfy: `scripts/checks/new-code-naming.ts` sweeps `packages/**`, `tests/**`, and `scripts/checks/**` for the retired naming tokens (so `tests/gate/**` is in scope and `scripts/gate/**` is not); `scripts/checks/forbidden-literals.ts` `scriptSurface` scans the `scripts/` and `tools/` roots (so the new tool must not carry the seed literals), while `doc/changes/**` is excluded; `scripts/checks/privacy-literals.ts` scans the working tree (so neither the tool's output, its fixtures, nor this plan may carry an absolute user path or a credential-shaped literal).

## 3. Coverage Overview

Every AC maps to at least one named case and every case traces to at least one AC, NFR, or DM; no AC is TODO. The plan was written against spec v1.0, revised to spec v1.1 (its three findings SF-1/SF-2/SF-3 are resolved there and reflected here), was aligned to spec v1.2 and delivery plan v1.0 (the fourth `scripts.test` pin, the `yaml` allowance, the phase-4 budget sequencing and the declaration-only manual evidence), and is now aligned to spec v1.3 after DoR iteration 1: the map-free `run`/`render` target contract, the declared exit codes, the exact test-area map shape and the retired tie rule are applied throughout (§8.3). The `TC-RENDER`, `TC-RUN`, `TC-DECL`, `TC-SELECT`, `TC-GMAP`, `TC-GWIRE`, and `TC-GHYG` prefixes were checked against the delivered tree immediately before authoring (grep over `tests/`, `scripts/`, and `doc/` returned no case for any of them; the only near hit was a prose mention of `TC-MAP-008` in an unrelated GH-300 readiness review, which is why the map cases use `TC-GMAP`). The delivered `TC-WIRE-003`, `TC-GATE-001`, `TC-CAP-059`, and `TC-SCAFFOLD-021` identifiers are **not** reused: those are delivered cases this change re-pins or must not disturb.

### 3.1 Functional Coverage (F-#, AC-#)

| AC ID | Criterion (compressed) | TC ID(s) | Status |
|-------|------------------------|----------|--------|
| AC-F1-1 | One battery run prints a per-file table listing every test file present in the timing file — the files this run executed — and naming the ten slowest in minutes (ticket AC-1) | TC-RUN-003, TC-RENDER-001, TC-RENDER-002 | Covered |
| AC-F1-2 | A red test run still prints the table from the timing file the red run wrote, and the wrapper exits with the child's non-zero code | TC-RUN-004, TC-RENDER-001 | Covered |
| AC-F1-3 | A stale entry seeded in the timing file is truncated before the child runs and does not appear in the table | TC-RUN-001 | Covered |
| AC-F1-4 | An absent, unparseable, unknown-version, or non-integer/negative timing file is refused by name with no partial or empty table | TC-RENDER-007, TC-RUN-006 | Covered |
| AC-F1-5 | `scripts.test` invokes the tool that runs Bun's runner over the whole tree, no bypass token appears in `test` or `check`, the four `scripts.test` pins and the exact aggregate string hold with each suite's intent preserved (including `tests/checks/merge-suite-discovery.test.ts`'s discovery-root and CI `pnpm test` assertions), and `script-surface` reports no failure | TC-GWIRE-001, TC-GWIRE-002, TC-GWIRE-003, TC-GWIRE-004 | Covered |
| AC-F2-1 | **Before running any test, with the change present**, the declaration prints the changed paths and the affected test files (and any unplaced path) and executes no test; that print is the list the lane named before running tests (ticket AC-2; spec v1.3 wording) | TC-DECL-001, TC-DECL-002, TC-DECL-007, TC-DECL-008 | Covered |
| AC-F2-2 | A changed data file for which `--changed` selects nothing still has its declared mapped suite executed in the remainder | TC-SELECT-001, TC-SELECT-002 | Covered |
| AC-F2-3 | Each of the five fail-open conditions prints the specific reason and runs the whole battery; no zero-test selective run is reported as a pass; both sets empty exits 0 with the explicit `nothing selected` sentence; a documented pre-spawn failure exits 2; the declaration command exits 0 with a declaration or a fail-open announcement and 2 on a malformed invocation | TC-SELECT-005, TC-DECL-004, TC-DECL-005, TC-DECL-006, TC-SELECT-004, TC-RUN-005 | Covered |
| AC-F2-4 | A change placed entirely by entries with an empty suite list states that no test file is affected | TC-DECL-003 | Covered |
| AC-F2-5 | After this change's rule edit, the rule's table gains rows for the root workspace configs mapped to the TypeScript workspace layers, and every documented rule area (`doc/`, `tools/`, `scripts/`, `scripts/checks/`, `scripts/gate/`, `packages/`, `packages/testkit/src/conformance/`, `tests/conformance/`, `.github/workflows/`, the root workspace configs) has a matching placement — a prefix entry or `*.test.ts` self-selection; the map translates the rule's check/CI targets to their `bun test` suites (`.github/workflows/**`, `scripts/checks/<check>.ts` → `tests/checks`); `tests/fixtures/**` is deliberately unplaced and falls open; the rule names the data file canonical | TC-GMAP-001, TC-GMAP-002, TC-DECL-008 | Covered |
| AC-F3-1 | Each row carries a target status (`over` when the raw duration exceeds the budget, otherwise `ok`) and the table footer shows the declared budget in minutes to one decimal (`target = 5.0m`); when the map or its `budgetMs` is absent the target reads exactly `target unset` with one naming line and the run still renders | TC-RENDER-003, TC-RUN-008 | Covered |
| AC-F3-2 | An over-budget file changes neither the exit code nor the pass/fail verdict (green stays 0, red stays non-zero) | TC-RENDER-008, TC-RUN-003, TC-RUN-004 | Covered |
| AC-F3-3 | The target choice is a lane judgement from the measured list; the tool enforces no hard over-budget failure | TC-RENDER-008, TC-RENDER-003 | Covered |
| AC-F3-4 | A `--budget` override (a millisecond value) changes the display for one invocation only, leaves the data file unchanged, and changes no verdict | TC-RENDER-004 | Covered |
| AC-F3-5 | With no data file, an unparseable data file, or a data file without `budgetMs`, `run`/`render` still prints every file with the ten slowest in minutes, the target (the footer, in place of the budget line) reads exactly `target unset`, one line names the data file and `budgetMs`, no partial or empty table is printed, and the exit code remains the child's | TC-RUN-008 | Covered |

Functional capability roll-up:

| F-# | Capability | TC ID(s) |
|-----|------------|----------|
| F-1 | One battery run prints the per-file table, always, with the ten slowest in minutes | TC-RUN-001..TC-RUN-007, TC-RENDER-001..TC-RENDER-007 |
| F-2 | Declared affected set with test-file self-selection, unioned selection, fail-open safety | TC-DECL-001..TC-DECL-008, TC-SELECT-001..TC-SELECT-006, TC-GMAP-001, TC-GMAP-002 |
| F-3 | One declared budget feeding a per-row report-only target status and a footer budget, with `target unset` when no budget is declared | TC-RENDER-003, TC-RENDER-004, TC-RENDER-008, TC-RUN-008, TC-GMAP-002 |

Ticket acceptance trace (spec §17):

| Ticket requirement / criterion | Spec criterion | TC ID(s) |
|---|---|---|
| Report per-file durations, not one total | AC-F1-1 | **TC-RENDER-001**, TC-RENDER-002, TC-RUN-003 |
| **Ticket AC-1**: one battery run yields a per-file duration table, ten slowest named with minutes | AC-F1-1 | **TC-RUN-003**, **TC-RENDER-001**, TC-RENDER-002 |
| While it works, a lane runs the tests its change affects; the whole battery once, at the gate | AC-F2-1, AC-F2-2, AC-F2-3, AC-F3-2 | **TC-SELECT-001**, TC-SELECT-002, TC-SELECT-005, TC-DECL-001 |
| **Ticket AC-2**: a lane names, before it starts (read as before running any test, with the change present), which files its change affects | AC-F2-1 | **TC-DECL-001**, TC-DECL-002, TC-DECL-008 |
| The slowest files are named with a target, decided in the lane from the measured list | AC-F1-1, AC-F3-1, AC-F3-3 | TC-RENDER-001, TC-RENDER-003, TC-RENDER-008 |

Design-settlement trace (spec §15 / §17):

| Settlement | Decision | Acceptance | TC ID(s) |
|---|---|---|---|
| D1 repository tooling | DEC-1 | AC-F1-5 | TC-GWIRE-001, TC-GWIRE-004, TC-GWIRE-005 |
| D2 one run, timing file, renderer | DEC-1, DM-1, DM-2, DEC-3 | AC-F1-1..AC-F1-4 | TC-RENDER-001..007, TC-RUN-001, TC-RUN-006, TC-RUN-007 |
| D3 diff + declared map + `--changed` + remainder | DEC-1, DEC-2, DEC-6, DM-3, DM-4 | AC-F2-1..AC-F2-5 | TC-DECL-001..008, TC-SELECT-001..006, TC-GMAP-001/002 |
| D4 report-only target | DEC-1, DEC-4, DM-5 | AC-F3-1..AC-F3-5 | TC-RENDER-003, TC-RENDER-004, TC-RENDER-008, TC-RUN-008 |
| Wiring arm A | DEC-5, DM-6 | AC-F1-5 | TC-GWIRE-001..004, TC-RUN-002 |
| Map home/format, scratch file, budget derivation | DEC-2, DEC-3, DEC-4 | AC-F2-5, AC-F1-3, AC-F3-1 | TC-GMAP-001, TC-GMAP-002, TC-RUN-001, TC-RUN-007, TC-RENDER-003 |
| AC-2 reading (declaration, not Bun's selection) | DEC-6 | AC-F2-1 | TC-DECL-001, TC-SELECT-001 |

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

No HTTP endpoint and no event or state record is added (spec §8.1, §8.2). The observable surface is printed output plus an exit code, so the interface growth is the seven data-model contracts:

| ID | Element | TC ID(s) / note |
|----|---------|-----------------|
| DM-1 | Bun timing file input contract: `{version, files: {repository-relative path → non-negative integer ms}}`; absent/unparseable/unknown-version/non-integer is a fail-loud refusal naming the observed shape | TC-RENDER-007 (all refusal arms over committed fixtures), TC-RUN-001 (fresh canonical empty state), TC-RUN-006 (green child, unrenderable file) |
| DM-2 | Renderer output contract: one table, raw-ms descending then path ascending, columns rank/path/minutes-one-decimal/target-status (`over`/`ok`); the declared budget appears in the table footer in minutes to one decimal as `target = 5.0m`; the first ten rows named; fewer than ten names all; no absolute path, timestamp, or unstable ordering; when `budgetMs` cannot be resolved the footer target reads exactly `target unset`, no row is marked `over`, and the table stays whole | TC-RENDER-001 (rows/columns/ordering), TC-RENDER-002 (ten and fewer-than-ten), TC-RENDER-005 (determinism, no clock/path), TC-RENDER-006 (bounded), TC-RUN-008 (`target unset`, no partial table) |
| DM-3 | Declared data file `scripts/gate/affected-tests.yaml`: `version`, `budgetMs`, `entries[] {prefix, suites}`; longest-prefix placement; `suites: []` = no bun suite; `*.test.ts` self-selection (a changed test file is affected without a broad `tests/` entry); `tests/fixtures/**` deliberately unplaced; absent/unparseable/unknown-version/unplaced-and-not-self-selected fail open for the declaration and selection commands only — `run`/`render` never fail open and instead render `target unset` | TC-GMAP-002 (shape and prefix rules), TC-DECL-002 (placement), TC-DECL-003 (`suites: []`), TC-DECL-004 (unplaced), TC-DECL-005 (absent/unparseable/unknown), TC-DECL-008 (self-selection and the fixture exception), TC-GMAP-001 (rule coverage) |
| DM-4 | Selector contract: declaration from local git diff + working tree mapped through DM-3 with `*.test.ts` self-selection; selection `--changed` with the base reference, then the declared remainder; unreadable step-1 file runs the whole declared set; printed reasons for the five fail-open conditions (four map-side plus the execution-side unresolvable base), counts, and "nothing selected"; the declaration exits 0 for a declaration or a fail-open announcement and 2 for a malformed invocation, while the selective run exits 0 for both-empty, 2 for a documented pre-spawn failure, and non-zero for a failing executed test | TC-DECL-001, TC-DECL-008, TC-SELECT-001, TC-SELECT-003, TC-SELECT-004, TC-SELECT-005, TC-SELECT-006 |
| DM-5 | Budget declaration and override: required positive integer; median of the first full run rounded up to 5 s as delivery evidence; a display-only `--budget` value; over-budget is a mark, never a failure; an absent map or absent `budgetMs` resolves to `target unset` on the run/render path (not a refusal) | TC-GMAP-002 (positive integer), TC-RENDER-003 (target + mark), TC-RENDER-004 (override), TC-RENDER-008 (no verdict change), TC-RUN-008 (absent map and absent `budgetMs`) |
| DM-6 | Wiring and entry points: `test` = tool `run`; `pretest` retained; `test:affected` and `test:affected:run`; aggregate byte-unchanged; `run` owns the timing flags, forwards positional arguments, refuses a caller timing flag, always exits with the child's code, exits **2** when it fails closed before spawn, resolves the target from the map without requiring it | TC-GWIRE-001, TC-GWIRE-004, TC-RUN-002, TC-RUN-005 (exit 2), TC-RUN-006, TC-RUN-008 |
| DM-7 | Scratch timing file `tmp/tmpdir/gate-battery-timings.json`: created parent, truncated to the canonical empty document before each run, left for the renderer, git-ignored, never committed | TC-RUN-001 (truncate + canonical empty + exact path), TC-RUN-007 (parent created), TC-GHYG-001 (ignored, untracked, secret-free) |

External integration (spec §8.4) is covered at the seam only: TC-GWIRE-005 asserts no dependency and no parser; TC-GHYG-001 asserts no network and no credential read in the tool's emission path; TC-SELECT-006 asserts the child-runner seam is injected so no case starts a real `bun test`; TC-DECL-006 asserts the git-read seam is injected so no case runs a real `git diff` against a moving base.

### 3.3 Non-Functional Coverage (NFR-#)

| NFR | Requirement | Threshold | TC ID(s) / note |
|-----|-------------|-----------|-----------------|
| NFR-1 | One test execution per `pnpm test` | exactly 1 child; 0 second executions, 0 per-file re-runs, 0 sweep | TC-RUN-002 (counting child-runner seam asserts exactly one spawn and the exact child arguments), TC-SELECT-006 (the selective path is two declared invocations and no sweep; the count is asserted), TC-DECL-007 (declaration spawns no test), TC-RENDER-006 (the renderer spawns no process) |
| NFR-2 | No added dependency | 0 new packages, 0 XML/JUnit parsers, 0 alternative runners; the timing JSON is read directly and the YAML map with the existing root `yaml` 2.9.1 devDependency, which is the tool's only non-builtin import | TC-GWIRE-005 (dependency and lockfile diff, no XML/JUnit or alternative-runner import, `yaml` allowed as the single declared non-builtin import with the `tests/checks/parity-gate-wiring.test.ts` precedent, JSON parsed directly), TC-GHYG-001 (no network or credential module in the tool) |
| NFR-3 | Bounded renderer overhead | ≤ 1 s for 1 000 files, O(n log n), no process/network/credential | TC-RENDER-006 (1 000-row fixture; a counting comparator proves O(n log n) deterministically and one wall-clock observation is recorded as evidence, not asserted as a repeatable bound) |
| NFR-4 | Determinism | 100% byte-identical for fixed input; duration desc then path asc; fixed one-decimal minutes; no clock, no absolute path, no map-order dependence | TC-RENDER-005 (two renders byte-identical, shuffled input order yields identical bytes, static scan for `Date`/`toLocaleString`/`Intl`), TC-RENDER-001 (the ordering rule itself) |
| NFR-5 | Privacy and scratch hygiene | scratch under the git-ignored `tmp/` tree, never committed; only repo-relative paths and integer ms; 0 secrets, 0 account data, 0 network; map holds only repo paths | TC-GHYG-001 (git-ignored + untracked assertions, emitted-bytes scan, map-content scan), TC-RUN-007 (path under `tmp/`), TC-RENDER-005 (no absolute path in output) |
| NFR-6 | Verdict and exit preservation | wrapper exit equals the child's on every run; over-budget changes nothing; red still prints the table; the only non-child exits are the declared `2` (pre-spawn) and `0` (both sets empty) | TC-RUN-003 (green 0), TC-RUN-004 (red non-zero), TC-RUN-005 (pre-spawn exactly 2), TC-RUN-006 (green + unrenderable keeps the code), TC-RUN-008 (absent map keeps the child's code), TC-RENDER-008 (over-budget changes no code), TC-SELECT-004 (both sets empty exits 0) |
| NFR-7 | Fail-open safety | 100% of the five conditions (four map-side: unplaced path, absent map, unparseable map, unknown version; one execution-side: unresolvable base) run the whole battery with the reason printed; 0 zero-test runs reported as a pass; the split is deliberate — `affected`/`run-affected` fail open, `run`/`render` do not (they render `target unset`, AC-F3-5) | TC-SELECT-005 (all five conditions, one case, five arms, each asserting the reason string and the whole-battery plan), TC-DECL-004, TC-DECL-005, TC-DECL-006, TC-DECL-008 (the deliberately unplaced `tests/fixtures/**` arm), TC-SELECT-003, TC-SELECT-004 |
| NFR-8 | Gate wiring integrity | 0 bypass tokens in `test`/`check`; aggregate byte-unchanged; `script-surface` no failure; `test` non-empty | TC-GWIRE-001 (no bypass, non-empty, tool invocation), TC-GWIRE-002 (aggregate string byte-identical, `script-surface.validate` returns `[]`, three aggregate pins, `capsule-ci-parity`), TC-GWIRE-003 (re-pins keep the no-bypass/no-narrowing intent), TC-GWIRE-004 (additive entry points, no narrowed path, no alternate aggregate) |

## 4. Test Types and Layers

| Layer | Framework / location | Role in this plan |
|-------|----------------------|-------------------|
| Pure renderer core | `bun:test`, `tests/gate/battery-durations-render.test.ts` | Timing-document parsing and refusals, table rows/columns, ordering, one-decimal minutes, ten-slowest framing, per-row `over`/`ok` target status, footer budget and `target unset`, determinism, the 1 000-row bound — over committed fixtures, no process, no clock |
| Wrapper and declaration edges | `bun:test`, `tests/gate/battery-durations-run.test.ts` and `tests/gate/affected-declaration.test.ts` | Exactly one child spawn, argument forwarding, timing-flag ownership, truncation ordering, exit-code preservation, pre-spawn failure, parent-directory creation, changed-path reading, longest-prefix placement, unplaced paths, map refusals, base resolution — all through the injected child-runner and git-read seams |
| Pure selector core | `bun:test`, `tests/gate/affected-select.test.ts` | Executed-set versus declared-set planning, remainder, "nothing selected", the five fail-open arms, exit aggregation — fixtures only, and the child-runner seam returns fixture exit codes |
| Map and rule consistency | `bun:test`, `tests/gate/affected-map-consistency.test.ts` | The YAML data file's shape and prefix rules against the rule's §Module-to-test mapping, and the rule naming the data file canonical |
| Wiring and contract invariants | `bun:test`, `tests/gate/gate-wiring-invariants.test.ts` | `package.json` `test`/`check` pins, no bypass, `script-surface.validate`, `capsule-ci-parity` assertions, the four deliberate re-pins, zero new dependency (`yaml` is pre-existing), and the hygiene scans |
| Static workspace invariants | `pnpm check:boundaries` and the aggregate `pnpm check` | The new `tests/gate/**` files are inside the `new-code-naming` sweep and the privacy-literal working-tree scan; the new `scripts/gate/**` files are inside the forbidden-literal `scriptSurface` scan. No new dependency-cruiser edge exists because the tool is outside `packages/` |
| Manual / lifecycle evidence | The GH-424 pull request and `chg-GH-424-pm-notes.yaml` `notes:` | The phase-4 measurement (`pnpm test`) that derives `budgetMs`, the re-render of the same timing file, the hand-run declaration with its unplaced paths and whole-battery fallback (the selective run recorded as not executed), the phase-9 `pnpm check` gate, and the PM-run commit-range gate (§7.2, §7.3) |
| Aggregate gate | `TMPDIR=$PWD/tmp/tmpdir pnpm check` | Final verification, once at phase 9 |

Fixture posture for every automated layer: the timing document, the map, the changed-path list, and the child's behaviour are committed files or inline literals; the child is a Bun module invoked through the injected `childRunner` seam (never a real subprocess of the test step); git is an injected `(args) => string | undefined` reader; the clock is absent from product logic and only a single non-gating wall-clock observation exists in TC-RENDER-006. No case reads the network, a credential, `$HOME`, or a host path, and every fixture is named `*.json`/`*.yaml`/`*.ts` but never `*.test.ts`.

### 4.1 Layer placement and the check that could have forbidden it

The spec maps `scripts/gate/` → `tests/gate`, so the suite lives at `tests/gate/*.test.ts`. This was verified against the delivered invariants before authoring:

- `bunfig.toml` sets `root = "."` and ignores only `tmp/**`, `node_modules/**`, and `**/dist/**`, so `tests/gate/*.test.ts` is discovered by the aggregate `bun test` (and TC-GWIRE-002 asserts no manifest script names a suite, so no `pathIgnorePatterns` entry may be added for it).
- No structural or inventory check enumerates the `tests/*` layer directory names: `tests/structure/inventory.json` holds package source paths only (no `tests/` entry), `content-inventory.test.ts` walks package sources, and `scripts/checks/*.ts` contain no `tests/checks`/`tests/structure`/`tests/behaviour` literal. A new sibling layer is therefore permitted.
- `scripts/checks/new-code-naming.ts` sweeps `tests/**` (not `scripts/`outside `scripts/checks`), so the new test files must avoid the retired naming tokens in code; this is a naming constraint, not a structural prohibition.
- `scripts/checks/forbidden-literals.ts` `scriptSurface` scans `scripts/` and `tools/`, so `scripts/gate/battery-durations.ts` must not carry the seed literals; `doc/changes/**` is excluded and allowlisted, so this plan is not in that scan.

Fallback if delivery finds a prohibition this review missed: place the suite in `tests/checks/gate-*.test.ts`, keep every case and every seam identical, and record the deviation and its cause in `chg-GH-424-pm-notes.yaml`. The map entry would then be `scripts/gate/` → `["tests/checks"]`, which TC-GMAP-001 must follow; the preference is `tests/gate` because it keeps the layer's identity and does not widen a delivered suite's directory.

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Type | Level | Priority | AC / NFR Coverage |
|-------|-------|------|-------|----------|-------------------|
| TC-RENDER-001 | Every row, four columns, raw-ms descending then path ascending, one-decimal minutes | Happy Path | `tests/gate` | Critical | AC-F1-1, AC-F1-2, DM-2, NFR-4 |
| TC-RENDER-002 | The ten slowest are named; fewer than ten names all; the framing is explicit | Happy Path + Edge Case | `tests/gate` | High | AC-F1-1, DM-2 |
| TC-RENDER-003 | Per-row target status from `budgetMs` with the budget in the footer, over-budget rows marked and visible; `target unset` with no `over` marks when no budget is declared | Happy Path + Edge Case | `tests/gate` | Critical | AC-F3-1, AC-F3-3, AC-F3-5, DM-2, DM-5 |
| TC-RENDER-004 | A `--budget` value changes the display only, never the data file or a verdict | Corner Case | `tests/gate` | High | AC-F3-4, DM-5, NFR-6 |
| TC-RENDER-005 | Determinism: byte-identical twice, order-independent, no clock/path/locale | Regression | `tests/gate` | Critical | NFR-4, DM-2, NFR-5 |
| TC-RENDER-006 | Bounded render at 1 000 rows: O(n log n) proof, no process, no network | Performance | `tests/gate` | High | NFR-3, NFR-1 |
| TC-RENDER-007 | Fail-loud timing-file refusals: absent, unparseable, unknown version, negative, non-integer, non-object | Negative | `tests/gate` | Critical | AC-F1-4, DM-1 |
| TC-RENDER-008 | An over-budget file changes no exit code and adds no failure | Regression | `tests/gate` | Critical | AC-F3-2, AC-F3-3, NFR-6 |
| TC-RUN-001 | Truncation before the child: the seeded stale entry is gone, the file is the canonical empty document at the exact path | Corner Case | `tests/gate` | Critical | AC-F1-3, DM-1, DM-7 |
| TC-RUN-002 | Exactly one child, tool-owned timing flags, forwarded positional filters, a caller timing flag refused | Happy Path + Negative | `tests/gate` | Critical | NFR-1, DM-6 |
| TC-RUN-003 | Green child: exit 0 and the full table printed | Happy Path | `tests/gate` | Critical | AC-F1-1, AC-F3-2, NFR-6 |
| TC-RUN-004 | Red child: non-zero exit preserved and the table still printed | Negative | `tests/gate` | Critical | AC-F1-2, AC-F3-2, NFR-6 |
| TC-RUN-005 | A pre-spawn failure exits 2, prints a diagnostic, and prints no table | Negative | `tests/gate` | High | DM-6, NFR-6 |
| TC-RUN-006 | A green child with an unrenderable timing file prints a loud diagnostic and keeps the child's code | Corner Case | `tests/gate` | High | AC-F1-4, DM-6, NFR-6 |
| TC-RUN-007 | `tmp/tmpdir` is created when absent; the scratch path stays under `tmp/` | Edge Case | `tests/gate` | High | DM-7, NFR-5, RSK-8 |
| TC-RUN-008 | `run`/`render` without the map or without `budgetMs`: footer `target unset`, one naming line, the child's exit code, no partial table | Corner Case | `tests/gate` | Critical | AC-F1-1, AC-F3-1, AC-F3-5, DM-2, DM-5, DM-6 |
| TC-DECL-001 | The declaration prints changed paths and affected test files and executes no test | Happy Path | `tests/gate` | Critical | AC-F2-1, DM-4, NFR-1 |
| TC-DECL-002 | Longest-prefix placement, including the equality and separator boundaries, with sorted deduplicated output | Corner Case | `tests/gate` | Critical | AC-F2-1, DM-3 |
| TC-DECL-003 | A documentation-only change states that no test file is affected | Edge Case | `tests/gate` | High | AC-F2-4, DM-3 |
| TC-DECL-004 | An unplaced path is named in the declaration, never skipped silently | Negative | `tests/gate` | Critical | AC-F2-3, DM-3, DM-4, NFR-7 |
| TC-DECL-005 | Absent, unparseable, and unknown-version maps are refused by name and fail open | Negative | `tests/gate` | Critical | AC-F2-3, DM-3, NFR-7 |
| TC-DECL-006 | An unresolvable base is named and fails open at exit 0; a malformed invocation exits 2 | Negative | `tests/gate` | Critical | AC-F2-3, DM-4, NFR-7 |
| TC-DECL-007 | The declaration performs zero test executions and only the injected git read | Regression | `tests/gate` | High | AC-F2-1, NFR-1, DM-4 |
| TC-DECL-008 | A changed `*.test.ts` self-selects into the affected set; a changed `tests/fixtures/**` path stays deliberately unplaced and fails open | Corner Case | `tests/gate` | Critical | AC-F2-1, AC-F2-5, DM-3, DM-4, NFR-7 |
| TC-SELECT-001 | `--changed` selects X, the declared remainder Y\X runs, both counts printed | Happy Path | `tests/gate` | Critical | AC-F2-2, DM-4, NFR-1 |
| TC-SELECT-002 | A changed data file selected by no `--changed` test still runs its mapped suite | Corner Case | `tests/gate` | Critical | AC-F2-2, DM-4, NFR-7 |
| TC-SELECT-003 | An unreadable step-1 timing file runs the whole declared set, never fewer | Corner Case | `tests/gate` | Critical | DM-4, NFR-7 |
| TC-SELECT-004 | Both sets empty prints "nothing selected" and never a zero-test pass | Edge Case | `tests/gate` | Critical | DM-4, NFR-7 |
| TC-SELECT-005 | All five fail-open conditions run the whole battery with the printed reason | Negative | `tests/gate` | Critical | AC-F2-3, NFR-7, DM-3, DM-4 |
| TC-SELECT-006 | The selective path aggregates exit codes and spawns only the two declared invocations | Regression | `tests/gate` | High | NFR-1, NFR-6, DM-4 |
| TC-GMAP-001 | The map places every documented rule area, self-selection covers changed test files, and `tests/fixtures/**` is the single declared exception (non-vacuity control included) | Contract | `tests/gate` | Critical | AC-F2-5, DM-3, NFR-7 |
| TC-GMAP-002 | The data file's shape, `budgetMs` positivity, prefix uniqueness, exact root-config names, and empty-suite semantics | Contract | `tests/gate` | High | AC-F2-5, DM-3, DM-5 |
| TC-GWIRE-001 | `scripts.test` invokes the tool over the whole tree with no bypass | Contract | `tests/gate` | Critical | AC-F1-5, NFR-8, DM-6 |
| TC-GWIRE-002 | The aggregate `check` string is byte-unchanged, `script-surface` is green, and the aggregate pins hold | Regression | `tests/gate` | Critical | AC-F1-5, NFR-8, DM-6 |
| TC-GWIRE-003 | The four `scripts.test` pins are re-pinned with intent preserved and no assertion deleted | Regression | `tests/gate` | Critical | AC-F1-5, NFR-8, DEC-5, Appendix F |
| TC-GWIRE-004 | The new entry points are additive, name no suite, and add no alternate aggregate | Contract | `tests/gate` | High | AC-F1-5, NFR-8, DM-6 |
| TC-GWIRE-005 | Zero new dependency, zero XML/JUnit parser, zero alternative runner | Contract | `tests/gate` | Critical | NFR-2 |
| TC-GHYG-001 | The scratch file is git-ignored and untracked, and every emitted byte is repository-relative and secret-free | Regression | `tests/gate` | Critical | NFR-5, NFR-2, §20/§21 |

### 5.2 Scenario Details

#### TC-RENDER-001 - Every row, four columns, raw-ms descending then path ascending, one-decimal minutes

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, AC-F1-2, DM-2, NFR-4
**Test Type(s)**: Unit, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/battery-durations-render.test.ts` over `tests/fixtures/gate/timings/twelve-files.json`
**Tags**: @backend

**Preconditions**:

- A committed timing document with twelve neutral rows (repository-relative test paths and integer milliseconds), including a deliberate tie on raw milliseconds so the path-ascending tie-break is exercised.
- A committed `budgetMs` literal passed as an argument (never read from the real data file in this case).

**Steps**:

1. Render with the fixture document and the literal budget; assert the output has one row per file in `files` (twelve rows), and that the row count matches the input count.
2. Assert the row order equals the input sorted by raw milliseconds descending and, on ties, path ascending — computed independently in the case, not by re-running the renderer.
3. Assert the four columns are present for every row — rank (1-based, contiguous), repository-relative path, duration in minutes with exactly one decimal, and target status (`over` when the row's raw milliseconds exceed the budget, otherwise `ok`) — and that the table footer carries the declared budget as `target = 5.0m`, in minutes to one decimal.
4. Assert each duration is `ms / 60000` rounded to one decimal (a 1 000 ms row renders `0.0m`, a 124 000 ms row renders `2.1m`), and that no row prints raw milliseconds.
5. Assert the row count line names the number of files, and that the renderer returns the table as a string without writing any file.
6. Assert the first row's path is the input's slowest path and the last row's is its fastest.

**Expected Outcome**:

- One table over every file in the document with a deterministic total order and one-decimal minutes; the same input always yields the same bytes.

**Notes / Clarifications**:

- The one-tenth-minute rounding means very fast files can legitimately render `0.0m`; the ranking still uses raw milliseconds, so a `0.0m` row can outrank another `0.0m` row. This is asserted explicitly so a later "fix" does not re-sort on the rendered string.

#### TC-RENDER-002 - The ten slowest are named; fewer than ten names all; the framing is explicit

**Scenario Type**: Happy Path + Edge Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-1, AC-F1-1, DM-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/battery-durations-render.test.ts` over `tests/fixtures/gate/timings/twelve-files.json` and `tests/fixtures/gate/timings/three-files.json`
**Tags**: @backend

**Preconditions**:

- The twelve-row fixture and a three-row fixture.

**Steps**:

1. Render the twelve-row fixture; assert the ten-slowest block names exactly the first ten rows by rank, in order, with their minutes, and that the remaining two rows are still listed in the full table.
2. Assert the block's heading states that these are the ten slowest, so a reader cannot mistake the block for the whole report.
3. Render the three-row fixture; assert all three are named and the heading states the count (all rows, fewer than ten) rather than claiming ten.
4. Render a one-row fixture; assert one row is named and the pluralization is grammatical (no "1 files").
5. Assert the ten-slowest block is a deterministic prefix of the full table (same rows, same order) in both fixtures.

**Expected Outcome**:

- The report always names the slowest files, with honest framing at and below ten rows.

#### TC-RENDER-003 - Target column from `budgetMs`, over-budget rows marked and visible

**Scenario Type**: Happy Path + Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-1, AC-F3-3, AC-F3-5, DM-2, DM-5
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/battery-durations-render.test.ts` over `tests/fixtures/gate/timings/twelve-files.json`
**Tags**: @backend

**Preconditions**:

- A budget literal that sits strictly between the fixture's slowest raw duration and the next one, so exactly one row is over and the mark is not vacuous.
- The same fixture rendered at a budget above every row and at a budget below every row.
- A third arm with **no declared budget**: the pure renderer is called with the unset record `resolveTargetBudget` returns when the map is absent or carries no `budgetMs`.

**Steps**:

1. Render with the mid budget; assert exactly the rows whose raw milliseconds exceed it carry the `over` mark and every other row carries the non-over status.
2. Assert the boundary is strict (`raw > budget` marks, `raw === budget` does not), by rendering a budget equal to a row's raw milliseconds and asserting that row is not marked.
3. Assert the **table footer** (the table's closing line, not the per-row column) reads the declared budget in minutes to one decimal as `target = 5.0m`, matching `budgetMs / 60000`; assert the per-row column carries only `over`/`ok` and never a minutes value.
4. Assert the over-budget row remains in the full table at its ranked position (visible, not filtered out).
5. Render with a budget below every row; assert every row is marked and the table is otherwise identical in ordering and minutes.
6. Assert the renderer performs no exit-code decision: it returns data plus the rendered string and never throws for an over-budget row.
7. **Target-unset arm (AC-F3-5, pure renderer).** Render the same fixture with no declared budget; assert the target reads exactly `target unset` in place of the footer budget (one occurrence, not per row), that no row carries an `over` mark (there is no budget to exceed), and that the rest of the table is unchanged from the declared-budget render (ranks, paths, one-decimal minutes, ordering, ten-slowest block). Assert no fabricated target appears: no `0.0m` budget, no empty footer, and no per-row repetition of `target unset` (the naming line is emitted once by the wrapper path, TC-RUN-008, not per row by the renderer); every row carries the non-over status `ok`, which is the correct unset-budget row state, not a fabricated target.
8. Assert the unset arm is a *pure* renderer behaviour: it returns rows plus the rendered string, throws nothing, and needs no filesystem, child, or clock — so the unset branch is proven at the renderer (phase 1) and only its wiring is proven at the wrapper (TC-RUN-008, phase 2).

**Expected Outcome**:

- The footer shows the declared budget in minutes when present, the target reads exactly `target unset` with no `over` marks when not, and the mark carries no control-flow power.

#### TC-RENDER-004 - A `--budget` value changes the display only, never the data file or a verdict

**Scenario Type**: Corner Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-3, AC-F3-4, DM-5, NFR-6
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/battery-durations-render.test.ts`
**Tags**: @backend

**Preconditions**:

- The declared map literal with its `budgetMs`, and a captured copy of the fixture file bytes.
- An injected reader/writer recorder that would fail the case if the renderer wrote anything.

**Steps**:

1. Render with the declared budget and with an override half that value; assert the displayed target differs and the over marks follow the override.
2. Assert the declared map's bytes are unchanged after both renders and that no write was attempted (the recorder received zero write calls).
3. Assert the override changes no exit code: the wrapper case TC-RUN-003/TC-RUN-004 semantics are re-asserted here by rendering the same red and green fixtures with and without the override and asserting the planned exit code is identical.
4. Assert a non-integer or non-positive `--budget` value is refused with a diagnostic naming the observed value, and the declared budget is not silently substituted.
5. Assert the override is not persisted anywhere (no scratch file, no data-file write, no new file under `tmp/`).

**Expected Outcome**:

- The override is display-only, validated, and non-persistent.

#### TC-RENDER-005 - Determinism: byte-identical twice, order-independent, no clock/path/locale

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-4, DM-2, NFR-5
**Test Type(s)**: Unit, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/battery-durations-render.test.ts` plus one source scan in `tests/gate/gate-wiring-invariants.test.ts`
**Tags**: @backend

**Preconditions**:

- The twelve-row fixture, plus a second fixture with the same pairs written in a different key order.
- The renderer source text, read read-only.

**Steps**:

1. Render the same input twice; assert the two strings are byte-identical.
2. Render the reordered fixture; assert its output is byte-identical to the first fixture's output (no map-iteration-order dependence).
3. Assert no timestamp, date, run identifier, or absolute path appears in the output (scan for a leading `/`, for `T`-separated ISO timestamps, and for digits that could only be a clock reading above the largest fixture duration).
4. Assert the source contains no `Date.now`, no `new Date(`, no `toLocaleString`, and no `Intl` usage — fixed formatting only.
5. Assert every printed path is repository-relative and appears exactly as the input key spells it (no normalization churn).

**Expected Outcome**:

- The table is a pure function of the document and the budget.

#### TC-RENDER-006 - Bounded render at 1 000 rows: O(n log n) proof, no process, no network

**Scenario Type**: Performance
**Impact Level**: Important
**Priority**: High
**Related IDs**: NFR-3, NFR-1
**Test Type(s)**: Performance, Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/battery-durations-render.test.ts` with the builder `tests/fixtures/gate/timings/build-large.ts`
**Tags**: @backend, @perf

**Preconditions**:

- A deterministic builder that returns 1 000 rows with neutral synthetic paths and integer durations (a committed 1 000-row JSON file is avoided as fixture noise; the builder is not named `*.test.ts`).
- The renderer's comparator supplied through the injectable comparison counter (or an injected comparator wrapper) so the sort shape can be counted.

**Steps**:

1. Render the 1 000-row document; assert the output has 1 000 rows and the ordering rule still holds at the top and bottom.
2. Assert the comparator invocation count is bounded by `n * ceil(log2 n) * 2` (a generous O(n log n) ceiling), and that doubling the row count does not more than ~2.4x the count — the scale assertion, not a wall-clock assertion.
3. Observe one wall-clock duration for the 1 000-row render and record it in the execution log as evidence that the ≤ 1 s threshold holds on the authoring host; the assertion ceiling is deliberately generous (1 000 ms) so a loaded host does not produce a flake, and a breach prints the observed value.
4. Assert the render spawned no process: the injected child-runner recorder received zero calls.
5. Assert the renderer module imports no network, credential, or process surface (source scan), consistent with TC-GHYG-001.

**Expected Outcome**:

- A linear-logarithmic render that is fast in practice and does not depend on a fragile wall-clock assertion.

**Notes / Clarifications**:

- One wall-clock observation is the only clock read in the whole plan, and it is non-gating evidence for NFR-3 rather than a pass/fail signal on a shared host. The deterministic comparator-count assertion is the gate.

#### TC-RENDER-007 - Fail-loud timing-file refusals: absent, unparseable, unknown version, negative, non-integer, non-object

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-4, DM-1
**Test Type(s)**: Negative, Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/battery-durations-render.test.ts` over `tests/fixtures/gate/timings/malformed/**`
**Tags**: @backend

**Preconditions**:

- Committed malformed fixtures: `not-json.txt` (`not json at all`), `unknown-version.json` (`{"version":2,"files":{}}`), `version-string.json`, `negative-ms.json` (`{"version":1,"files":{"tests/behaviour/example.test.ts":-5}}`), `non-integer-ms.json` (`1.5`), `files-array.json`, `files-string.json`, `top-level-array.json`, `top-level-null.json`, and a missing-path case that passes a path with no file.

**Steps**:

1. For each fixture, assert the renderer returns a refusal naming the observed shape (the offending field or value class), and assert it is not an exception that escapes as an unlabelled crash.
2. Assert no refusal prints any table row, header, or "0 files" summary — no partial and no empty table.
3. Assert the refusal for the negative and non-integer arms names the offending path and the observed value.
4. Assert the unknown-version refusal names the observed version and the supported version.
5. Assert an absent path produces a distinct "not found" refusal naming the path (relative), not a generic parse error.
6. Assert a refusal contains no absolute path and no raw environment value.
7. Assert `render` returns a non-zero exit plan (the caller decides the process exit), consistent with TC-RUN-006's non-fatal path.

**Expected Outcome**:

- Every malformed input is refused by name with no table, so a shape drift is visible rather than silently blank.

#### TC-RENDER-008 - An over-budget file changes no exit code and adds no failure

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-2, AC-F3-3, NFR-6, DM-5
**Test Type(s)**: Contract, Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/battery-durations-render.test.ts`
**Tags**: @backend

**Preconditions**:

- A fixture whose slowest row far exceeds the budget, and a green-child and a red-child exit plan.

**Steps**:

1. With a green child code (0), render with a budget below the slowest row; assert the planned exit code is 0 and the output contains the `over` mark.
2. With a red child code (1), render with the same budget; assert the planned exit code is 1 (unchanged) and the `over` mark is present.
3. Assert the renderer exposes no "fail", "error", or non-zero path keyed on duration — the only exit input is the child's code.
4. Assert the over mark is not a bypass and not a suppression: the row and the verdict are both still printed.
5. Assert the declared budget's value does not appear in any error identity or diagnostic path.

**Expected Outcome**:

- Duration is evidence, never a verdict.

#### TC-RUN-001 - Truncation before the child: the seeded stale entry is gone, the file is the canonical empty document at the exact path

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-3, DM-1, DM-7, NFR-4
**Test Type(s)**: Integration (seam)
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/battery-durations-run.test.ts` over `tests/fixtures/gate/timings/stale-seed.json`
**Tags**: @backend

**Preconditions**:

- A scratch root created with `mkdtemp` under `tmp/tmpdir/` with the prefix `gate-424-run-` (never a system temp directory).
- A seeded timing file containing a file that the current invocation will not run (`tests/behaviour/ghost.test.ts`) plus one real entry, mirroring TDR-0081's merge evidence.
- The injected `childRunner` records the exact bytes of the timing path at the moment it is invoked, then writes a fixture document and returns a green code.

**Steps**:

1. Run the wrapper over the seeded file; assert the child observed the canonical empty document `{"version":1,"files":{}}` (or a missing file when removal is chosen — the implementation picks one and the case asserts that exact choice from the tool's own constant).
2. Assert the child's observation happened after the truncate: the recorded pre-child bytes contain no `tests/behaviour/ghost.test.ts`.
3. Assert the post-run table contains no row for the ghost path and does contain the row the child wrote.
4. Assert the scratch path used is the declared constant `tmp/tmpdir/gate-battery-timings.json` under the injected root (the tool exposes its relative path as a constant the case compares against).
5. Assert the truncate created no other file and wrote nothing outside the scratch root.

**Expected Outcome**:

- No stale row can survive into the report, and the truncation is provably before the spawn.

#### TC-RUN-002 - Exactly one child, tool-owned timing flags, forwarded positional filters, a caller timing flag refused

**Scenario Type**: Happy Path + Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: DM-6, NFR-1
**Test Type(s)**: Integration (seam), Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/battery-durations-run.test.ts`
**Tags**: @backend

**Preconditions**:

- An injected `childRunner` that records every invocation's argument vector and returns a green code.

**Steps**:

1. Run with no extra arguments; assert exactly one child invocation, whose arguments are exactly the declared set (`test`, the tool's `--timings` flag carrying the scratch path, and `--update-timings`, in the tool's own spelling) and that the spawn count is `1`.
2. Run with a positional filter (`tests/behaviour/example.test.ts`); assert one child whose arguments contain that filter after the tool's flags, so a narrow `pnpm test` invocation still narrows.
3. Run with a caller-supplied `--timings=elsewhere.json`; assert the wrapper refuses before spawning (zero child invocations), prints a diagnostic naming the flag, and exits non-zero.
4. Run with a caller-supplied `--update-timings`; assert the same refusal.
5. Assert the wrapper never passes `--passWithNoTests`, `--filter`, `--bail`, or a shell metacharacter through to the child, and that the child is invoked without a shell.
6. Assert the tool's own flags are owned exclusively by the wrapper: no caller argument can add a second `--timings`.

**Expected Outcome**:

- One, and only one, child per run, with the tool owning the timing flags and preserving a narrowed `pnpm test` invocation.

#### TC-RUN-003 - Green child: exit 0 and the full table printed

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, AC-F3-2, NFR-6, DM-6
**Test Type(s)**: Integration (seam)
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/battery-durations-run.test.ts` over `tests/fixtures/gate/timings/twelve-files.json`
**Tags**: @backend

**Preconditions**:

- A child seam that writes the twelve-row fixture document and returns code `0`.
- An injected `loadMap` whose text carries the declared budget literal `300000` (5.0 minutes), so the per-row target status and the footer budget have a declared source rather than an unstated one.

**Steps**:

1. Run the wrapper; assert the planned/actual exit code is `0`.
2. Assert the printed output contains the full table for the twelve rows and the ten-slowest block; assert each row's target status is `over` exactly when its raw milliseconds exceed `300000` and `ok` otherwise, and that the **table footer** reads the declared budget in minutes to one decimal as `target = 5.0m`; assert no `target unset` text appears anywhere.
3. Assert the table is printed after the child returns (the child's own output, if any, precedes it) and that the wrapper prints exactly one table.
4. Assert the wrapper returns the child's code unchanged and does not re-map `0` to anything else.

**Expected Outcome**:

- A green run stays green and gains the table.

#### TC-RUN-004 - Red child: non-zero exit preserved and the table still printed

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-2, AC-F3-2, NFR-6
**Test Type(s)**: Integration (seam)
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/battery-durations-run.test.ts` over `tests/fixtures/gate/timings/twelve-files.json`
**Tags**: @backend

**Preconditions**:

- A child seam that writes the fixture document and returns code `1` (a red run still writes its timing file — TDR-0081 evidence).
- The same injected `loadMap` budget (`300000`) as TC-RUN-003, so the red path's per-row statuses and footer budget are declared by the case rather than assumed.

**Steps**:

1. Run the wrapper; assert the exit code is `1`, exactly the child's code.
2. Assert the table with every row and the ten-slowest block is printed on the red path, each row's target status is `over` exactly when `rawMs > 300000` and `ok` otherwise, and the footer reads `target = 5.0m`; assert no `target unset` text.
3. Repeat with a different non-zero code (for example `2`) and assert the wrapper propagates that value unchanged, so the wrapper never normalizes a failure to `1`.
4. Assert the wrapper prints no success wording on the red path.

**Expected Outcome**:

- The red battery reports before it fails, with its own code intact.

#### TC-RUN-005 - A pre-spawn failure exits 2, prints a diagnostic, and prints no table

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: High
**Related IDs**: DM-6, NFR-6
**Test Type(s)**: Integration (seam)
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/battery-durations-run.test.ts`
**Tags**: @backend

**Preconditions**:

- A child seam that must not be called, plus a directory/creat factory that fails (for example an injected `mkdir` that throws or an injected root that cannot be created).

**Steps**:

1. Run the wrapper with the failing directory seam; assert the exit code is exactly `2`, the declared pre-spawn code (spec v1.3), distinct from a test failure's `1` and from the `0` of a clean run, so a caller can tell "the measurement could not start" from "a test failed".
2. Assert zero child invocations (fail closed, never "run without the timing file").
3. Assert the diagnostic names the failing step and the path (repository-relative) and prints no table row or header.
4. Assert the failure is not converted into a green run by a later render attempt.

**Expected Outcome**:

- A tool that cannot set up the measurement fails loudly with the declared code `2` instead of silently skipping it.

#### TC-RUN-006 - A green child with an unrenderable timing file prints a loud diagnostic and keeps the child's code

**Scenario Type**: Corner Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: AC-F1-4, DM-6, NFR-6
**Test Type(s)**: Integration (seam)
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/battery-durations-run.test.ts` over `tests/fixtures/gate/timings/malformed/not-json.txt`
**Tags**: @backend

**Preconditions**:

- A child seam that returns `0` and writes the malformed body into the scratch path.

**Steps**:

1. Run the wrapper; assert the exit code is `0` (the child's code is authoritative even when the report cannot be built).
2. Assert a loud diagnostic is printed naming the observed shape and stating that the report is unavailable.
3. Assert no partial table is printed: no header row, no "0 files" line, no fabricated row.
4. Assert the child's red-path counterpart (TC-RUN-004 with a malformed file) also keeps the non-zero code — the report never upgrades or downgrades a verdict.

**Expected Outcome**:

- A broken report never hides or invents a verdict.

#### TC-RUN-007 - `tmp/tmpdir` is created when absent; the scratch path stays under `tmp/`

**Scenario Type**: Edge Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: DM-7, NFR-5, RSK-8
**Test Type(s)**: Integration (seam)
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/battery-durations-run.test.ts`
**Tags**: @backend

**Preconditions**:

- A fresh, empty directory beneath `tmp/tmpdir/` used as the injected repository root, with no `tmp/tmpdir` child inside it (the real repository `tmp/tmpdir` is never deleted).

**Steps**:

1. Run the wrapper against the injected root; assert the parent directory now exists and the scratch file exists at the declared relative path.
2. Assert the creation is recursive and idempotent: a second run over the existing directory succeeds and does not fail on `EEXIST`.
3. Assert the resolved scratch path stays inside the injected root's `tmp/` subtree (no `..`, no absolute path, no system temp directory).
4. Assert the tool writes no file outside the scratch root (recursive before/after listing comparison).

**Expected Outcome**:

- The wrapper is safe on a fresh checkout and in CI, where `tmp/tmpdir` may be absent, and it never leaves the ignored tier.

#### TC-RUN-008 - `run`/`render` without the map or without `budgetMs`: `target unset`, one naming line, the child's exit code, no partial table

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-3, AC-F1-1, AC-F3-1, DM-2, DM-5, DM-6, NFR-6
**Test Type(s)**: Integration (seam), Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/battery-durations-run.test.ts` over `tests/fixtures/gate/timings/twelve-files.json`, `tests/fixtures/gate/maps/no-budget.yaml` (created in plan phase 2, the same phase that owns this case), and an absent map path
**Tags**: @backend

**Preconditions**:

- The twelve-row timing fixture; a child seam returning `0` and one returning `1`.
- Arm A: an injected `loadMap` returning `undefined` (the map file is absent).
- Arm B: `tests/fixtures/gate/maps/no-budget.yaml` — a well-formed map (`version`, `entries`) with the `budgetMs` key absent.
- The `render` entry point over the same timing file with the same `loadMap` seam.

**Steps**:

1. Arm A, green child: run the wrapper; assert the exit code is `0`, the full table is printed (header, all twelve rows, the ten-slowest block), the footer target reads exactly `target unset` once (in place of the budget line), and no row carries an `over` mark and no fabricated `ok` is claimed.
2. Assert exactly one line names the data file (`scripts/gate/affected-tests.yaml`, repository-relative) and the `budgetMs` field, and states that the target is unset until a measurement supplies it; assert that line and the `target unset` footer each appear once, not per row.
3. Assert the row sequence equals the measured-budget arm's (same ranks, same paths, same one-decimal minutes, same ordering), ignoring only the footer target line, the per-row status cell and the naming line — so no partial or degraded table is produced.
4. Arm A, red child: run the wrapper; assert the child's non-zero code is preserved and the same `target unset` table plus naming line is printed.
5. Arm B, green child: run the wrapper; assert the identical `target unset` output, proving the target is resolved from `budgetMs` alone and a valid map without it is not fatal on the run path.
6. `render` with Arm A and with Arm B: assert the rendered table block is byte-identical to the corresponding `run` arm's table block (the renderer applies the same budget resolution) and that `render` exits `0` on a renderable timing file (there is no child to supply a code).
7. Assert no partial table anywhere: the diagnostic/naming line never replaces the header, the rows, or the ten-slowest block, and no empty or `0 files` table is printed.
8. Assert the resolution is read-only: no write to `scripts/gate/affected-tests.yaml`, and nothing written outside `tmp/`.
9. Assert this is the **phase-4 measurement state**: with the map absent, the measurement completes and prints a table, so the run that seeds `budgetMs` is executable and the budget deadlock the DoR found cannot recur.

**Expected Outcome**:

- `run`/`render` never require the declared map: absence is explicit (`target unset` plus one naming line), the verdict and exit code stay the child's, and the table is always whole.

**Notes / Clarifications**:

- This case is the regression guard for DoR F1/F2: the settled budget arm measures before the data file exists, so an absent map must render, not refuse. The declaration and selection keep their five fail-open arms unchanged; the run/render path is deliberately not a fail-open path because there is no narrowing to fail open from.

#### TC-DECL-001 - The declaration prints changed paths and affected test files and executes no test

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, DM-4, NFR-1, DEC-6
**Test Type(s)**: Integration (seam), Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/affected-declaration.test.ts` with `tests/fixtures/gate/changed-paths/mixed.txt`
**Tags**: @backend

**Preconditions**:

- An injected git reader returning a committed changed-path list (`tests/fixtures/gate/changed-paths/mixed.txt`) covering at least a `packages/` path, a `scripts/checks/` path, and a `doc/` path.
- The committed valid map `tests/fixtures/gate/maps/valid.yaml`.
- A child-runner recorder that must receive zero calls.

**Steps**:

1. Run the declaration with `--base` and a ref; assert the printed output lists every changed path in the order the reader returned them (or a documented deterministic order) with no path omitted.
2. Assert the affected test files are printed as a sorted, deduplicated set, derived from the map's entries for those paths.
3. Assert the child-runner recorder received zero calls and that no test file was read as a suite to execute.
4. Assert the declaration's output names the base it diffed against, so the lane can tell which comparison produced the list.
5. Assert the exit code is 0 for a successful declaration and that the output contains no table (this command reports, it does not measure).
6. Assert the working-tree arm is exercised: the injected reader returns one path that exists only in the working tree list, and it appears in the output.

**Expected Outcome**:

- A pre-start list exists before any test runs: changed paths plus affected test files, with no execution side effect.

#### TC-DECL-002 - Longest-prefix placement, including the equality and separator boundaries, with sorted deduplicated output

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, DM-3
**Test Type(s)**: Unit, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/affected-declaration.test.ts` with `tests/fixtures/gate/maps/precedence.yaml`
**Tags**: @backend

**Preconditions**:

- A map with both `scripts/` and the longer `scripts/checks/` and `scripts/gate/` prefixes, so longest-prefix selection is observable.
- A prefix that is a string prefix but not a path prefix (`scripts/cheats`).
- No equal-length tie arm exists: under the placement rule two distinct equal-length prefixes cannot both match one path, and duplicate prefixes are a map-validation refusal (TC-GMAP-002 step 5), so the old lexicographic tie rule was unreachable and is removed (DoR F7).

**Steps**:

1. Place `scripts/checks/new-code-naming.ts`; assert the `scripts/checks/` suites win over the `scripts/` suites.
2. Place `scripts/gate/battery-durations.ts`; assert the `scripts/gate/` entry wins.
3. Place the exact prefix path `scripts/checks` (no trailing file); assert it matches the prefix itself (equality boundary).
4. Place `scripts/checks-extra/file.ts` and `scripts/cheats/x.ts`; assert neither matches `scripts/checks` (the separator boundary: only `prefix` or `prefix + "/"`).
5. Assert the resolved suites array is **sorted ascending and deduplicated** across multiple changed paths: two paths whose entries contribute an overlapping suite yield that suite once, and the array equals its own sorted form.
6. Assert the result is independent of the map's entry order: resolve the same changed paths with the entries presented in a reversed order and assert an identical suites array and identical printed declaration bytes — order independence, not "follows the entry order".

**Expected Outcome**:

- Placement is the longest matching prefix, with the equality and separator boundaries proven, and the suites output is sorted, deduplicated, and independent of the map's entry order.

#### TC-DECL-003 - A documentation-only change states that no test file is affected

**Scenario Type**: Edge Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-2, AC-F2-4, DM-3
**Test Type(s)**: Integration (seam)
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/affected-declaration.test.ts` with `tests/fixtures/gate/maps/valid.yaml` and `tests/fixtures/gate/changed-paths/docs-only.txt`
**Tags**: @backend

**Preconditions**:

- A changed-path list entirely inside `doc/` (the entry with `suites: []`).

**Steps**:

1. Run the declaration; assert the output states that no test file is affected, in explicit wording.
2. Assert the changed paths are still listed (the lane sees what it changed).
3. Assert the output does not say "run pending", "no tests selected yet", or anything implying a test run is outstanding, and does not report the paths as unplaced.
4. Assert the exit code is 0 and the selective run's plan for the same input reports "nothing selected" (cross-checked with TC-SELECT-004).

**Expected Outcome**:

- A docs-only change reads as "no test file affected", not as an unplaced failure and not as a pending run.

#### TC-DECL-004 - An unplaced path is named in the declaration, never skipped silently

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-3, DM-3, DM-4, NFR-7
**Test Type(s)**: Negative, Integration (seam)
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/affected-declaration.test.ts` with `tests/fixtures/gate/changed-paths/unplaced.txt`
**Tags**: @backend

**Preconditions**:

- A changed-path list containing a path no prefix matches (for example a root-level `Makefile` or an unusual top-level directory the map does not declare).

**Steps**:

1. Run the declaration; assert the unplaced path is printed by name in a distinct "unplaced" section.
2. Assert the placed paths are still reported (one unplaced path does not blank the whole declaration).
3. Assert the declaration announces that the selective run will run the whole battery, naming this condition.
4. Assert the declared exit codes (spec v1.4): the command **exits 0** here — a declaration that announces a fail-open fallback is a successful declaration, not a failure — and the wording, not the code, distinguishes "unplaced → whole battery" from "no test file affected". Assert the announcement names the unplaced path and that the code is not `2`.

**Expected Outcome**:

- The safety valve is visible at declaration time, not discovered when the gate was silently narrowed.

#### TC-DECL-005 - Absent, unparseable, and unknown-version maps are refused by name and fail open

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-3, DM-3, NFR-7
**Test Type(s)**: Negative, Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/affected-declaration.test.ts` over `tests/fixtures/gate/maps/**`
**Tags**: @backend

**Preconditions**:

- Three arms: no map file at the injected path; `unparseable.yaml` (a hard syntax error); `unknown-version.yaml` (`version: 2`).

**Steps**:

1. For each arm, run the declaration; assert a refusal names the arm's condition and the map path (repository-relative).
2. Assert each arm states that the whole battery will run instead of a narrow set.
3. Assert no arm prints an affected-suite list that could be mistaken for a successful mapping.
4. Assert an unknown version names the observed and supported versions.
5. Assert a map missing a required key (`entries`, `budgetMs`) is also refused, so a half-written file cannot read as an empty map.

**Expected Outcome**:

- A missing or broken map never yields a narrow selection.

#### TC-DECL-006 - An unresolvable base is named and fails open at exit 0; a malformed invocation exits 2

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-3, DM-4, NFR-7, RSK-12
**Test Type(s)**: Negative, Integration (seam)
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/affected-declaration.test.ts`
**Tags**: @backend

**Preconditions**:

- An injected git reader that returns `undefined` (or a non-zero result shape) for the diff invocation, mirroring a shallow clone or a bad revision.
- A second arm where the reader returns an empty stdout with a failure status.

**Steps**:

1. Run the declaration with the failing reader; assert the output names the unresolvable base and the git failure class, and states that the whole battery runs.
2. Assert the declaration does not treat the failure as "no changes" and does not print an empty affected list as if it were a result.
3. Assert the tool makes no second diff attempt against a fallback ref (zero additional reader invocations beyond the declared ones).
4. Assert the declared exit code: the declaration **exits 0** with the fail-open announcement (the unresolvable base is a successful declaration that says the whole battery runs), and the selective-run plan is the whole battery.
5. Assert the second declared code on the same command: a **malformed invocation** (no `--base` value, or an unknown flag) **exits 2**, prints a diagnostic naming the offending argument, prints no declaration output, and invokes the child-runner zero times — so `0` and `2` are distinguishable contract values rather than "the tool's documented behaviour".

**Expected Outcome**:

- An unresolvable base fails toward more testing, visibly, at exit 0; a malformed invocation is a usage failure at exit 2.

#### TC-DECL-007 - The declaration performs zero test executions and only the injected git read

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: High
**Related IDs**: AC-F2-1, NFR-1, DM-4
**Test Type(s)**: Contract, Integration (seam)
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/affected-declaration.test.ts`
**Tags**: @backend

**Preconditions**:

- Recording seams: a child-runner recorder, a git-read recorder, and a filesystem-read recorder.

**Steps**:

1. Run the declaration over the valid map; assert zero child-runner calls.
2. Assert the git-read recorder received only the declared diff invocation(s) — one for the committed range and one for the working tree, no fetch, no log, no remote query.
3. Assert every file read is a declared input (the map and its fixtures) read-only, and that no write occurred.
4. Assert the declaration's duration does not depend on a test run: no suite path is opened as a child.

**Expected Outcome**:

- The declaration is cheap, read-only, and provably execution-free.

#### TC-DECL-008 - A changed `*.test.ts` self-selects into the affected set; a changed `tests/fixtures/**` path stays deliberately unplaced and fails open

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, AC-F2-5, DM-3, DM-4, NFR-7
**Test Type(s)**: Unit, Integration (seam)
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/affected-declaration.test.ts` (declaration arms) and `tests/gate/affected-select.test.ts` (selection arm) over `tests/fixtures/gate/changed-paths/self-selection.txt`, `tests/fixtures/gate/changed-paths/fixture-only.txt`, and `tests/fixtures/gate/maps/valid.yaml`
**Tags**: @backend

**Preconditions**:

- A map mirroring Appendix A: its `tests/`-prefixed entries are exactly `tests/conformance/`, and there is no bare `tests/` entry and no `tests/fixtures/` entry, so self-selection is the only reason a changed test file can be affected.
- Arm A's changed-path list: `tests/behaviour/example-a.test.ts` (a test file, placed by no entry) plus `packages/core/src/example.ts` (placed by `packages/`).
- Arm B's changed-path list: `tests/fixtures/gate/data/example.json` only (the single deliberate unplaced exception).
- An injected git reader returning each list, and a recording child-runner seam.

**Steps**:

1. Arm A — run the declaration; assert `tests/behaviour/example-a.test.ts` appears in the affected test files even though no map entry places it, and that it appears once (sorted, deduped with any suite the `packages/` entry contributes).
2. Arm A — assert the changed test file is **not** reported as unplaced and does not trigger the whole-battery fallback, so editing a test file yields exactly that file (plus the placed suites), not a broad run.
3. Arm A — run the selective path; assert the changed test file is executed: it is either selected by `--changed` (then it is in the executed set) or, when the scripted step-1 child selects nothing, it is present in the declared remainder and step 2 runs it.
4. Arm A — assert the self-selected path is a `*.test.ts` file only: a non-test file inside `tests/` (for example `tests/gate/helpers.ts`) is not self-selected and is unplaced, so the rule cannot be widened to "anything under `tests/`".
5. Arm B — run the declaration; assert `tests/fixtures/gate/data/example.json` is reported as unplaced, the declaration names the whole-battery fallback as the consequence, and no affected suite is fabricated for it.
6. Arm B — run the selective path; assert the plan is the whole battery with the printed reason, and assert no zero-test pass is reported.
7. Arm B — assert the test-area shape is stable and exact (a case-local check over the delivered map): the prefixes beginning with `tests/` are exactly `tests/conformance/`, so neither a bare `tests/` entry nor a `tests/fixtures/` entry can be added without failing this case.
8. Both arms — assert zero test executions in the declaration arms and at most the two declared invocations in the selection arm.

**Expected Outcome**:

- Editing a test file always runs that file without a broad `tests/` entry, and editing a fixture fails open to the whole battery instead of narrowing silently; the map stays complete by prefix and deliberate by exception.

**Notes / Clarifications**:

- This case is what makes AC-F2-5 non-vacuous for `tests/**`: without self-selection, either every test edit would be unplaced (whole battery on every test change) or a broad `tests/` entry would place fixtures as well, which the specification deliberately forbids. The case asserts both halves plus the negative control (a non-test file under `tests/` is still unplaced).

#### TC-SELECT-001 - `--changed` selects X, the declared remainder Y\X runs, both counts printed

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-2, DM-4, NFR-1
**Test Type(s)**: Integration (seam)
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/affected-select.test.ts`
**Tags**: @backend

**Preconditions**:

- A declared set Y of three suites; a scripted step-1 child that writes a timing document recording X = one of them and exits 0.
- A scripted step-2 child that records the suites it was asked to run and exits 0.

**Steps**:

1. Run the selective path; assert exactly two child invocations in order: `--changed` with the base reference and the truncated scratch file, then the remainder.
2. Assert step 2's arguments are exactly Y minus X (two suites), sorted and deduplicated, and that no executed suite is repeated.
3. Assert the printed output names the executed set, the declared remainder, and both counts.
4. Assert the aggregate exit code is 0 when both children are green.
5. Assert no third invocation occurs (no per-suite loop, no sweep).

**Expected Outcome**:

- The union is executed as exactly two declared invocations, and the lane sees what ran and what was added.

#### TC-SELECT-002 - A changed data file selected by no `--changed` test still runs its mapped suite

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-2, DM-4, NFR-7, RSK-4
**Test Type(s)**: Integration (seam)
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/affected-select.test.ts`
**Tags**: @backend

**Preconditions**:

- A changed-path list consisting of a data file that a suite reads at runtime (the TDR-0081 measured case), whose map entry names one declared suite.
- A scripted step-1 child that records its own timing document as empty (selected nothing) and exits 0, mirroring Bun's observed behaviour.

**Steps**:

1. Run the selective path; assert step 1 selected nothing (executed set empty) and step 2 ran the declared mapped suite.
2. Assert the printed output states that `--changed` selected nothing and that the declared remainder supplied the suite, so the union is visible rather than implied.
3. Assert the aggregate exit code follows the child codes; a failing mapped suite makes the run non-zero.
4. Assert the tool never reports a pass on the step-1-only execution.

**Expected Outcome**:

- The declared map closes exactly the gap that `--changed` leaves open.

#### TC-SELECT-003 - An unreadable step-1 timing file runs the whole declared set, never fewer

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: DM-4, NFR-7
**Test Type(s)**: Integration (seam)
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/affected-select.test.ts`
**Tags**: @backend

**Preconditions**:

- A declared set Y of three suites; a scripted step-1 child that exits 0 but leaves an unreadable or absent timing file.

**Steps**:

1. Run the selective path; assert step 2 was asked to run all three declared suites (Y, not an empty remainder).
2. Assert the printed output names the unreadable step-1 report as the reason the whole declared set ran.
3. Assert the case distinguishes this arm from the fail-open-to-whole-battery arms: only the declared set is guaranteed here, not the entire battery, because the declaration itself succeeded.
4. Assert step 1's failure to report never reduces the executed set.

**Expected Outcome**:

- A measurement failure widens the run instead of narrowing it.

#### TC-SELECT-004 - Both sets empty prints "nothing selected" and never a zero-test pass

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: DM-4, NFR-7, AC-F2-4
**Test Type(s)**: Integration (seam)
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/affected-select.test.ts`
**Tags**: @backend

**Preconditions**:

- A documentation-only change (the map's `suites: []` area) and a scripted step-1 child that selects nothing and exits 0.

**Steps**:

1. Run the selective path; assert the output states "nothing selected" explicitly.
2. Assert the output does not claim tests passed and does not print a zero-test success line.
3. Assert the declared exit code is exactly `0` (spec v1.3): nothing failed, the full battery is still the gate, and the explicit "nothing selected" sentence — not the exit code — is what prevents a zero-test run reading as a pass. Assert the output contains no "passed", "green", or "0 failed" wording.
4. Assert no child invocation ran a suite path that does not exist (no `bun test` with an empty argument list that Bun would interpret as "run everything").

**Expected Outcome**:

- An empty selection is reported as nothing, never as a pass.

#### TC-SELECT-005 - All five fail-open conditions run the whole battery with the printed reason

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-3, NFR-7, DM-3, DM-4
**Test Type(s)**: Negative, Integration (seam)
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/affected-select.test.ts`
**Tags**: @backend

**Preconditions**:

- Five arms in one case: (1) an unplaced changed path, (2) an absent map, (3) an unparseable map, (4) an unknown map version, (5) an unresolvable base.
- A recording child-runner seam and a whole-battery plan value the case can compare against.

**Steps**:

1. For each arm, run the selective path; assert the planned child invocation is the whole battery (no `--changed` narrowing, no declared remainder), and assert the printed reason names that arm's specific condition and its subject (the path, the map path, the version, or the base).
2. Assert the five reasons are distinct strings, so an operator can tell which valve fired.
3. Assert no arm reports a pass with zero tests: each arm's plan executes the whole battery, and a red whole-battery child yields a non-zero exit.
4. Assert each arm exits with the whole battery's code, not with a "fallback chosen" success code.
5. Assert the arm count is five and the collection is exhaustive against the spec's enumerated list (a case-local constant compared to the five arm names, so a future sixth condition cannot be silently omitted).

**Expected Outcome**:

- All five safety valves are visible, distinct, and widen the run.

#### TC-SELECT-006 - The selective path aggregates exit codes and spawns only the two declared invocations

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: High
**Related IDs**: NFR-1, NFR-6, DM-4
**Test Type(s)**: Integration (seam), Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/affected-select.test.ts`
**Tags**: @backend

**Preconditions**:

- Scripted children for the four combinations of (step 1 green/red) x (step 2 green/red), a scripted child that writes a fixture timing file and exits 1, and a child-runner recorder.

**Steps**:

1. For each combination, assert the aggregate exit code is non-zero if either child is non-zero, and 0 only when both are 0.
2. Assert the recorder saw at most two invocations per run and never a third; the selective path is not a sweep.
3. Assert a step-1 failure still runs step 2 (the declared remainder is not skipped because the graph selection failed), and the reported counts reflect it.
4. Assert the tool prints no "all tests passed" wording when only a subset ran; the report states it is the affected set, and the full `pnpm check` is named as the gate.
5. Assert the scripted red child's fixture timing file is still rendered, so a failing selective suite is attributable too.

**Expected Outcome**:

- The selective run fails loudly, stays bounded, and never impersonates the gate.

#### TC-GMAP-001 - The map places every documented rule area, self-selection covers changed test files, and `tests/fixtures/**` is the single declared exception

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-5, DM-3, RSK-6, RSK-12
**Test Type(s)**: Contract, Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/affected-map-consistency.test.ts` over `scripts/gate/affected-tests.yaml`, `.ai/rules/testing-strategy.md`, and the pure resolver
**Tags**: @backend

**Preconditions**:

- The committed data file, the delivered rule text, and the pure resolver, all read through their declared inputs. Both sides are derived from their files (the rule from its §Module-to-test bullet list, the map from its YAML), never hand-copied into the assertion as a third list.
- A case-local constant naming the Appendix A v1.1 areas, used only as the expected **set**, so a missing area fails by name: `doc/`, `tools/`, `scripts/`, `scripts/checks/`, `scripts/gate/`, `packages/`, `packages/testkit/src/conformance/`, `tests/conformance/`, `.github/workflows/`, `.dependency-cruiser.cjs`, and the root workspace configs (`package.json`, `tsconfig.json`, `tsconfig.base.json`, `biome.json`, `bunfig.toml`).

**Steps**:

1. Assert the map's prefix set equals the expected area set — every listed area has a prefix entry and no prefix exists outside the list — so a missing area fails by name and a blanket extra prefix fails too.
2. Assert the rule-to-map direction against the rule **after this change's rule edit** (spec v1.3 AC-F2-5): the rule's table gains rows for the root workspace configs (`package.json`, `tsconfig.json`, `tsconfig.base.json`, `biome.json`, `bunfig.toml`) mapped to the TypeScript workspace layers; every documented rule area has a placement in the map; and where the rule names a check/CI target the map translates it to its `bun test` suite (`scripts/checks/<check>.ts` and `.github/workflows/**` → `tests/checks`, `scripts/gate/**` → `tests/gate` or the §4.1 fallback, `packages/` → its three layers, the two conformance areas → their conformance suites). Assert the rule still carries its own non-Bun command targets where it chooses to, and that the translation lives in the map rather than in a rewritten rule row.
3. Assert the exact test-area shape, not a `startsWith("tests/")` check: the set of prefixes that begin with `tests/` is exactly `{"tests/conformance/"}`; no prefix equals `tests/` or starts with `tests/fixtures/`; and an entry with `suites: []` (`doc/`, `tools/`, `scripts/`) is a placement rather than a gap. `tests/conformance/` is therefore the only test-area prefix, `tests/fixtures/**` is the sole unplaced test-area exception, and self-selection is the only mechanism that places a changed `*.test.ts`.
4. **Non-vacuity control**: call the pure resolver with the delivered map over four representative paths and assert all four outcomes: (a) `tests/behaviour/example-a.test.ts` is placed by self-selection and is not unplaced; (b) `tests/fixtures/gate/data/example.json` is unplaced (the deliberate exception); (c) `packages/core/src/example.ts` is placed by the `packages/` prefix with its three suites; (d) `tests/conformance/example-data.json` is placed by the `tests/conformance/` entry, so the one test-area prefix is live rather than vestigial. An empty map fails (a), (c) and (d); a blanket bare-`tests/` map fails step 3 and (b).
5. Assert the five root configs are placed as **exact file names**: each resolves to the TypeScript workspace layers, `package.json.bak` does not match `package.json`, and a non-enumerated `tsconfig.build.json` resolves to unplaced (Appendix A's exact-name rule), so the root-config coverage is neither vacuous nor a wildcard.
6. Assert every suite path an entry names exists in the tree (a floor assertion, so the map cannot point at a removed directory), and that every printed path is repository-relative.
7. Assert the rule names `scripts/gate/affected-tests.yaml` as the canonical mapping data and `tmp/tmpdir/gate-battery-timings.json` as the scratch file, and that the rule's `scripts/gate/**` row exists.
8. Assert the mismatch report is actionable: a failure names the area, the prefix, or the path, not just a count.

**Expected Outcome**:

- The map is complete against the rule, its two deliberate properties (test-file self-selection, the unplaced fixture area) are provable, and the case cannot pass vacuously.

**Notes / Clarifications**:

- The case is deliberately two-sided: step 1 catches a missing area (the v1.0 gap this revision closes), step 3 plus step 4(b) catch the opposite failure — a "helpful" bare `tests/` or `tests/fixtures/` entry that would silently place fixtures. Step 4 is the control that makes the two failures distinguishable; without it, an empty map and a complete map would both satisfy a set-equality assertion phrased over the map alone. The allowance for `tests/conformance/` (DoR F6) is why step 3 names the exact set instead of a prefix test.

#### TC-GMAP-002 - The data file's shape, `budgetMs` positivity, prefix uniqueness, exact root-config names, and empty-suite semantics

**Scenario Type**: Contract
**Impact Level**: Important
**Priority**: High
**Related IDs**: AC-F2-5, DM-3, DM-5, DEC-2
**Test Type(s)**: Contract, Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/affected-map-consistency.test.ts` over `scripts/gate/affected-tests.yaml`
**Tags**: @backend

**Preconditions**:

- The committed data file, plus inline malformed variants for the negative arms.

**Steps**:

1. Assert the document is one YAML mapping with exactly `version`, `budgetMs`, and `entries` at the top level (no extra keys, no missing key).
2. Assert `version` equals the supported integer, `budgetMs` is a positive integer (not a string, not a float, not zero), and `entries` is a non-empty array.
3. Assert every entry has exactly `prefix` and `suites`, that `prefix` is a non-empty repository-relative path with no leading `/`, no `..`, and no wildcard (a trailing `/` is permitted and normalized: a path equals the prefix with its trailing slash removed or starts with `prefix` followed by a path segment), and that `suites` is an array of strings; assert no prefix is exactly `tests/` and no prefix is `tests/fixtures/` (the only permitted `tests/`-prefixed entry is `tests/conformance/`, per TC-GMAP-001 step 3).
4. Assert the five root-config entries are exact file names (`package.json`, `tsconfig.json`, `tsconfig.base.json`, `biome.json`, `bunfig.toml`) and contain no glob character, per Appendix A's exact-name rule.
5. Assert no two entries share the same prefix (the longest-prefix rule must not have an ambiguous base case).
6. Assert an entry with `suites: []` is accepted and means "no bun suite", distinct from an absent entry (which is unplaced).
7. Assert a malformed variant of each rule (string `budgetMs`, duplicate prefix, absolute prefix, non-array `suites`, wildcard prefix) is refused by name in the pure loader.

**Expected Outcome**:

- One reviewable data file with a strict, fail-loud shape and no wildcard or duplicate placement.

#### TC-GWIRE-001 - `scripts.test` invokes the tool over the whole tree with no bypass

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F1-5, NFR-8, DM-6, DEC-5
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/gate-wiring-invariants.test.ts` over `package.json`
**Tags**: @backend

**Preconditions**:

- The root manifest, read read-only.

**Steps**:

1. Assert `scripts.test` is exactly the declared tool invocation (`bun run scripts/gate/battery-durations.ts run`), non-empty, and invokes the declared tool file.
2. Assert the value contains none of `|| true`, `--no-verify`, `--passWithNoTests`, `--filter`, `--bail`, and no narrowed path (no `tests/` literal, no `--changed`), so the whole-tree runner is intact.
3. Assert `pretest` still builds, so the build still precedes the test step.
4. Assert `scripts.test` does not name a suite file and does not point at the aggregate or at another script that would re-enter the gate.
5. Assert the tool file named by the script exists in the tree and is the only new executable the script references.

**Expected Outcome**:

- The gate still runs Bun's own runner over the whole tree, through the tool, with no bypass and no narrowing.

#### TC-GWIRE-002 - The aggregate `check` string is byte-unchanged, `script-surface` is green, and the aggregate pins hold

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F1-5, NFR-8, DM-6, §8.5
**Test Type(s)**: Contract, Regression
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/gate-wiring-invariants.test.ts`
**Tags**: @backend

**Preconditions**:

- The root manifest; `tests/checks/ci-checks.test.ts`'s pinned string, `tests/checks/privacy-ci-wiring.test.ts`'s `AGGREGATE`, and `tests/checks/license-ci-binding.test.ts`'s `PINNED_CHECK` are the delivered pins and stay authoritative (this case does not restate them as a further copy — it imports `validate` and compares against the values it can read, or asserts the three delivered aggregate-pin suites' expectations hold by invoking their predicates where exported).

**Steps**:

1. Assert `manifest.scripts.check` still contains the literal `pnpm test` and `pnpm check:boundaries`, and that the fourteen-step chain's members and order are unchanged by comparing to the delivered chain read from the tree's own pinned constant where one is exported.
2. Assert `validateScriptSurface(process.cwd())` returns `[]` — the five named checks exist at root and in all six packages, the aggregate chains them in order, no alternate aggregate name exists, and no bypass construct is present.
3. Assert the aggregate string contains no `scripts/gate/` reference and no new step: the report rides `pnpm test`, so the aggregate must not be edited.
4. Assert `capsule-ci-parity`'s three assertions still hold (CI runs `pnpm check`, CI runs `bun test tests/structure`, and `check` contains `pnpm test` and `pnpm check:boundaries`) by reading the workflow and manifest as that suite does.
5. Assert `scripts["test:affected"]` and `scripts["test:affected:run"]` are additive: their presence changes no named check and no aggregate member.

**Expected Outcome**:

- Wiring arm A is provable: the table rides `pnpm test`, the chain is byte-unchanged, and the invariants that pin it are green.

#### TC-GWIRE-003 - The four `scripts.test` pins are re-pinned with intent preserved and no assertion deleted

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F1-5, NFR-8, DEC-5, Appendix F, RSK-1, INC-1
**Test Type(s)**: Regression, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/gate-wiring-invariants.test.ts` reading the four delivered suites' source text
**Tags**: @backend

**Preconditions**:

- The four pinning suites after the deliberate re-pin: `tests/checks/privacy-ci-wiring.test.ts` (TC-WIRE-003), `tests/checks/parity-gate-wiring.test.ts` (TC-GATE-001), `tests/checks/milestone-gate.test.ts`, and `tests/checks/merge-suite-discovery.test.ts` (TC-F7-006, "the aggregate test stage is the one that discovers them").

**Steps**:

1. Assert each of the four suites still asserts the `test` script's value (the re-pinned tool invocation) rather than deleting the assertion.
2. Assert each still carries its no-bypass / no-narrowing intent: privacy-ci-wiring keeps the bypass loop over `--bail`, `--passWithNoTests`, `--filter`, `|| true`; parity-gate-wiring keeps the `ts-test` job running exactly `pnpm test` and keeps its no-narrowed-invocation regex; milestone-gate keeps the "no manifest script names a suite" property; merge-suite-discovery keeps all three of its own assertions — the aggregate test stage runs Bun's own runner over the whole tree, `bunfig.toml` carries `root = "."`, and CI contains `pnpm test`.
3. Assert the parity suite's test name no longer claims "exactly `bun test`" and instead states the property that holds (Bun's own runner over the whole tree, no bypass, no narrowed path).
4. **Structural property-presence check, no property-name export and no copy of the pre-change file.** The case declares a case-local list of the preserved property identifiers (`test-script-is-tool-invocation`, `no-bypass-token`, `no-narrowed-path`, `discovery-root-dot`, `ci-runs-pnpm-test`, `no-suite-named-in-manifest`) and asserts, for each, that the named suite's current source carries the property's marker **and** an asserting call that binds it (a `expect(...)` over the script value, the bypass loop, the root literal, or the CI `pnpm test` literal). The identifiers live in `tests/gate/gate-wiring-invariants.test.ts` as a test-owned constant — not an implementation export — so §7.1's seam list stays accurate. A property that loses its asserting call fails by identifier; a suite that keeps the marker but drops the assertion fails the binding check.
5. Assert the four are the **complete** pin set: a scan of `tests/checks/**` finds no other delivered suite asserting the literal `"bun test"` against `scripts.test`, so a fifth pin cannot be missed again (the INC-1 lesson, applied as a standing invariant).
6. **Tree invariant, not a diff.** Assert over the current tree only: the script value the suites assert equals the tool invocation; each preserved property is present (the bypass loop and the no-narrowed-invocation regex in privacy-ci-wiring and parity-gate-wiring, the no-suite-named property in milestone-gate, and the discovery-root-plus-CI-`pnpm test` pair in merge-suite-discovery); `bunfig.toml` still carries `root = "."`; CI still runs the literal `pnpm test`; and no forbidden token (`|| true`, `--passWithNoTests`, `--filter`, `--bail`) appears in `test`, `check`, or in the assertions those four suites make about the test step.

**Expected Outcome**:

- The tripwire still trips on a narrowed or bypassed test step, across all four pins, with no assertion lost to convenience.

**Notes / Clarifications**:

- The plan and spec v1.2 corrected the pin count from three to four (INC-1): `tests/checks/merge-suite-discovery.test.ts` also asserts `scripts.test === "bun test"` and turns red on the rewiring. Step 5 is what keeps the enumeration honest: it converts "we re-pinned the ones we knew about" into a checked completeness property.
- The case reads source text and named properties; it must not re-implement the four suites' full logic. The delivered suites remain the authority for their own behaviour; this case guards against deletion, silent loosening, and a missed pin.
- **The re-pin diff itself is review scope, not a case.** A perpetual suite must never assert a diff against a moving base (`.ai/rules/testing-strategy.md` §Invariant-test authoring), and a hardcoded copy of the pre-change file would be a change-specific golden rather than a tree invariant. Step 6 therefore asserts current-tree properties only; the reviewer reads the diff (DoR F5).

#### TC-GWIRE-004 - The new entry points are additive, name no suite, and add no alternate aggregate

**Scenario Type**: Contract
**Impact Level**: Important
**Priority**: High
**Related IDs**: AC-F1-5, NFR-8, DM-6
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/gate-wiring-invariants.test.ts` over `package.json`
**Tags**: @backend

**Preconditions**:

- The root manifest.

**Steps**:

1. Assert `test:affected` and `test:affected:run` exist, are non-empty, and invoke the tool's declaration and selective-run entry points respectively.
2. Assert neither names a suite path (no `tests/` literal), matching the delivered property that no manifest script names a suite (`tests/checks/milestone-gate.test.ts` — re-pinned but intent-preserved).
3. Assert neither contains a bypass token, and neither is referenced by `check`.
4. Assert no alternate aggregate name (`verify`, `ci`, `all`, `validate`, `precommit`) was added, consistent with `script-surface`'s `ALTERNATE_AGGREGATES`.
5. Assert the serialized `scripts` object contains no `milestone` literal (the delivered milestone-gate property) and no workflow path.

**Expected Outcome**:

- Two additive entry points with no aggregate and no suite pinning by name.

#### TC-GWIRE-005 - Zero new dependency, zero XML/JUnit parser, zero alternative runner; `yaml` is the one non-builtin import

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-2, NG-4, D2
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/gate-wiring-invariants.test.ts` over `package.json`, `pnpm-lock.yaml`, and the tool source
**Tags**: @backend

**Preconditions**:

- The root manifest, the lockfile, and the tool's source text.

**Steps**:

1. Assert `devDependencies` and `dependencies` at the root are byte-unchanged in membership relative to the delivered set (a floor comparison of the declared names, so a new package fails the case by name).
2. Assert the lockfile's importer section gains no new dependency entry beyond the delivered set.
3. Assert the tool's non-builtin import list is exactly `yaml` — the root `devDependencies` entry at 2.9.1 that already exists, with the delivered precedent `tests/checks/parity-gate-wiring.test.ts` importing `parse` from it — plus Node builtins (`node:fs`, `node:path`, `node:child_process` where the real seam lives) and the tool's own modules. Assert no XML/JUnit parser and no alternative test runner: no `junit`, `xml`, `fast-xml`, `xml2js`, `jest`, or `vitest` import anywhere in the tool's source.
4. Assert the timing document is parsed as JSON directly (one parse of the file's text, no schema library) and the map is parsed with `yaml`'s `parse`; assert no hand-rolled YAML tokenizer is present (no second, in-file implementation of block-mapping parsing).
5. Assert the `yaml` entry's version and specifier in the root manifest are unchanged from the delivered value, so the allowance is the existing dependency and not a new or bumped one.
6. Assert the tool adds no `package.json` entry to the workspace `packages/*` manifests and does not move the lockfile's importer set.

**Expected Outcome**:

- The measurement costs one JSON parse and one YAML parse on dependencies the repository already ships, and no new package enters the tree.

#### TC-GHYG-001 - The scratch file is git-ignored and untracked, and every emitted byte is repository-relative and secret-free

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-5, NFR-2, §20, §21, DM-7
**Test Type(s)**: Regression, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/gate/gate-wiring-invariants.test.ts` (static and emission scans) with fixture outputs from TC-RENDER-001/TC-DECL-001
**Tags**: @backend

**Preconditions**:

- The rendered table and declaration output captured from earlier cases; `.gitignore`; the delivered data file.

**Steps**:

1. Assert `tmp/` is ignored (read `.gitignore` or run `git check-ignore` on a representative scratch path) and that `git ls-files` reports no tracked path under `tmp/` — the scratch file can never be committed.
2. Assert the scratch path's directory name is ignored by `bunfig.toml`'s `pathIgnorePatterns`, so no scratch artifact is discovered as a suite.
3. Scan the rendered table, the declaration output, and the refusal diagnostics for an absolute path, a host name, a home-directory literal, an ISO timestamp, and a credential-shaped literal; assert zero matches.
4. Assert every path printed is repository-relative (no leading `/`, no drive letter, no `~`).
5. Assert the data file contains only repository path prefixes and suite filters — no environment value, no credential, no host.
6. Assert the tool source imports no network surface (`fetch`, `node:http`, `node:https`, `node:net`, `node:tls`) and no credential reader, so the same emission path cannot leak by construction.

**Expected Outcome**:

- The measurement is scrub-free by construction and by inspection, and it cannot enter version control.

## 6. Environments and Test Data

- **Environment**: local dev only. Runner `bun test` for `tests/gate/*.test.ts` (discovered by `bunfig.toml` `root = "."`); `pnpm typecheck` for the package projects (the `tests/types` project compiles only `*.type-test.ts`, so the new test files rely on `bun:test` plus Biome, and every exported seam in `scripts/gate/` still carries an explicit return type per `.ai/rules/typescript.md` §3); `pnpm check` for the aggregate gate. Gate evidence commands run with `TMPDIR=$PWD/tmp/tmpdir` (spec §18). No CI topology change is introduced and no workflow file is edited.
- **Offline and clock posture**: zero live network calls, zero live credential reads, zero real sleeps, zero real spawn of a test run or of an owner CLI binary, and zero ambient clock in product logic. `tests/preload.ts` already creates `tmp/tmpdir` and intercepts real owner-CLI spawns; the new cases additionally never spawn anything, because the child-runner and git-read edges are injected. The single wall-clock observation is TC-RENDER-006's non-gating NFR-3 evidence.
- **Process model in tests**: the wrapper is driven through an injected `childRunner` that records its argument vector, optionally writes a fixture timing document, and returns a fixture exit code. The declaration and selection are driven through an injected `git` reader returning a committed changed-path list or a failure shape. No case invokes `bun test` as a child, so the suite cannot recurse into the battery.
- **Scratch isolation**: every case that needs a real directory uses `mkdtempSync` beneath the repository scratch root `tmp/tmpdir/` with a `gate-424-` prefix (the convention the delivered suites use). The real `tmp/tmpdir` is never deleted or truncated; TC-RUN-007 uses a fresh empty directory as the injected repository root. Absolute system temp paths are never used.
- **Test data (neutral)**: test paths are `tests/behaviour/example-a.test.ts` … `example-l.test.ts`, `tests/structure/example-*.test.ts`, `tests/checks/example-*.test.ts`, `tests/boundaries/example.test.ts`, `packages/core/src/example.ts`, `scripts/checks/example.ts`, `scripts/gate/example.ts`, `doc/example.md`, `tools/example`; durations are integers `37`, `120`, `1 240`, `4 800`, `12 400`, `124 000`, `402 000`, `1 668 000` and the like; budgets are `300000` (5 minutes, the spec's illustrative value) and deliberately small literals such as `120000` where a mark is needed; versions are `1` (valid) and `2` (unknown); bases are `refs/heads/example-base` and `deadbeef`. No value is copied from a live run, no host name appears, and no figure is a performance contract.
- **Test-data hygiene (statement)**: no fixture, inline literal, golden, or assertion carries an absolute user path, a host name, a credential-shaped value, an account figure, a real email address, or a clock reading. Fixtures use repository-relative paths only, because `scripts/checks/privacy-literals.ts` scans the working tree for `private.absolute-user-path` and credential shapes and `doc/changes/**` is not blanket-exempt. Credential-shaped canaries, if any are ever needed, are obviously invalid (`CANARY-GATE-…`) and appear only to prove absence.
- **Fixture naming**: fixtures are `*.json`, `*.yaml`, or `.ts` builders/scripts under `tests/fixtures/gate/**`, never `*.test.ts`, so they are not discovered as suites.
- **Determinism**: no fixture embeds a clock, a random value, or a machine-dependent ordering; the large fixture is produced by a deterministic builder from a fixed seed-free formula.

### 6.1 Fixture inventory (`tests/fixtures/gate/**`)

Every entry is synthetic and neutral. "Pins" names the contract the file exercises; "Used by" names this plan's cases.

| File | Status | Neutral content | Pins | Used by |
|------|--------|-----------------|------|---------|
| `timings/twelve-files.json` | New | Twelve rows with one deliberate millisecond tie; slowest `tests/behaviour/example-a.test.ts` at `1668000` | DM-1 input, DM-2 ordering/columns/minutes | TC-RENDER-001, TC-RENDER-002, TC-RENDER-003, TC-RENDER-005, TC-RUN-003, TC-RUN-004 |
| `timings/three-files.json` | New | Three rows | DM-2 fewer-than-ten framing | TC-RENDER-002 |
| `timings/one-file.json` | New | One row | DM-2 singular framing | TC-RENDER-002 |
| `timings/empty-files.json` | New | `{"version":1,"files":{}}` | DM-1 canonical empty document; DM-2 empty report | TC-RUN-001, TC-SELECT-004 |
| `timings/stale-seed.json` | New | The empty document plus `tests/behaviour/ghost.test.ts` seeded (TDR-0081's merge evidence) | DM-1 merge hazard; DM-7 truncation | TC-RUN-001 |
| `timings/reordered.json` | New | The twelve pairs in a different key order | NFR-4 order independence | TC-RENDER-005 |
| `timings/build-large.ts` | New | A builder returning 1 000 deterministic rows | NFR-3 bound | TC-RENDER-006 |
| `timings/malformed/not-json.txt` | New | `not json at all` | DM-1 unparseable | TC-RENDER-007, TC-RUN-006 |
| `timings/malformed/unknown-version.json` | New | `{"version":2,"files":{}}` | DM-1 unknown version | TC-RENDER-007, TC-DECL-005 (parallel shape) |
| `timings/malformed/version-string.json` | New | `{"version":"1","files":{}}` | DM-1 version typing | TC-RENDER-007 |
| `timings/malformed/negative-ms.json` | New | One row `-5` | DM-1 negative value | TC-RENDER-007 |
| `timings/malformed/non-integer-ms.json` | New | One row `1.5` | DM-1 non-integer value | TC-RENDER-007 |
| `timings/malformed/files-array.json` | New | `files: []` | DM-1 `files` must be an object | TC-RENDER-007 |
| `timings/malformed/files-string.json` | New | `files: "none"` | DM-1 `files` typing | TC-RENDER-007 |
| `timings/malformed/top-level-array.json` | New | `[1,2,3]` | DM-1 top-level shape | TC-RENDER-007 |
| `timings/malformed/top-level-null.json` | New | `null` | DM-1 top-level shape | TC-RENDER-007 |
| `maps/valid.yaml` | New | `version: 1`, `budgetMs: 300000`, the complete Appendix A v1.1 entry set: `doc/` (`[]`), `tools/` (`[]`), `scripts/` (`[]`), `scripts/checks/`, `scripts/gate/`, `packages/`, `packages/testkit/src/conformance/`, `tests/conformance/`, `.github/workflows/`, `.dependency-cruiser.cjs`, and the five root config files — with `tests/conformance/` as the only `tests/`-prefixed entry, **no** bare `tests/` entry, and **no** `tests/fixtures/` entry | DM-3 shape, the self-selection premise (no bare `tests/` prefix), the deliberate fixture exception, DM-5 value | TC-DECL-001, TC-DECL-003, TC-DECL-007, TC-DECL-008, TC-SELECT-001 |
| `maps/precedence.yaml` | New | `scripts/`, `scripts/checks/`, `scripts/gate/`, `package.json` beside a `package.json.bak` look-alike, and a `scripts/cheats` look-alike; **no** equal-length tie prefixes (unreachable, and duplicates are refused — the tie arm is retired, DoR F7) | DM-3 longest-prefix, boundaries, and exact root-config file names | TC-DECL-002 |
| `maps/docs-only.yaml` | New | Only `doc/` with `suites: []` | DM-3 `suites: []` semantics | TC-DECL-003 |
| `maps/unparseable.yaml` | New | An indentation-broken document | DM-3 unparseable | TC-DECL-005 |
| `maps/unknown-version.yaml` | New | `version: 2` | DM-3 unknown version | TC-DECL-005 |
| `maps/no-budget.yaml` | New | A well-formed map (`version`, `entries`) with **no** `budgetMs` key. Created in **plan phase 2** (plan v1.3 declares the `tests/fixtures/gate/maps` folder there), so the phase-2 wrapper suite is green inside its own declared scope; the remaining `maps/*` fixtures are authored with the phase-3 declaration suites | DM-5 absence on the run path (`target unset`), distinct from a malformed map | TC-RUN-008 |
| (absent map path) | — | No file at the injected path; the case passes an `undefined`-returning `loadMap`. Creates nothing, so it is phase-2 safe | DM-5/DM-6 absence: the phase-4 measurement state | TC-RUN-008 |
| `maps/missing-key.yaml` | New | `version` and `entries` but no `budgetMs` | DM-3 required key | TC-DECL-005 |
| `maps/malformed-variants.ts` | New | Inline string variants (string `budgetMs`, duplicate prefix, absolute prefix, non-array `suites`, wildcard prefix, glob root-config prefix) | DM-3/DM-5 loader refusals | TC-GMAP-002 |
| `changed-paths/mixed.txt` | New | `packages/core/src/example.ts`, `scripts/checks/example.ts`, `scripts/gate/example.ts`, `doc/example.md`, plus a working-tree-only path | DM-4 declaration input | TC-DECL-001, TC-DECL-007 |
| `changed-paths/docs-only.txt` | New | `doc/example.md`, `doc/templates/example.md` | AC-F2-4 | TC-DECL-003, TC-SELECT-004 |
| `changed-paths/unplaced.txt` | New | `Makefile` and a `packages/core/README.md` (unmapped by design in the arm's map) | DM-3 unplaced | TC-DECL-004, TC-SELECT-005 |
| `changed-paths/data-file.txt` | New | One mapped data file a suite reads at runtime (`tests/conformance/example-data.json`, placed by the `tests/conformance/` entry — deliberately **not** under `tests/fixtures/`, which is the unplaced exception) | AC-F2-2 data-file arm | TC-SELECT-002 |
| `changed-paths/self-selection.txt` | New | `tests/behaviour/example-a.test.ts` plus `packages/core/src/example.ts`, against a map with no `tests/` entry | DM-3/DM-4 self-selection (positive arm) | TC-DECL-008 |
| `changed-paths/fixture-only.txt` | New | `tests/fixtures/gate/data/example.json` only | DM-3 deliberate `tests/fixtures/**` unplaced exception (fail-open arm) | TC-DECL-008, TC-SELECT-005 |
| `data/example.json` | New | `{"case":1}` | The runtime-read fixture path with no map entry: the deliberate unplaced exception (not the AC-F2-2 arm, which uses a mapped conformance data file) | TC-DECL-008 |
| `scripts/child-green.ts` | New | A scripted child that writes a given fixture document and exits 0 | DM-6 child seam | TC-RUN-003, TC-SELECT-001/006 |
| `scripts/child-red.ts` | New | The same, exiting 1 | DM-6 red path | TC-RUN-004, TC-SELECT-006 |
| `scripts/child-writes-fixture.ts` | New | Writes `timings/three-files.json` and exits 1 | DM-6 red + render | TC-RUN-004, TC-SELECT-006 |
| `scripts/child-writes-garbage.ts` | New | Writes `malformed/not-json.txt` and exits 0 | DM-6 green + unrenderable | TC-RUN-006 |
| `scripts/child-silent.ts` | New | Writes nothing and exits 0 | DM-4 unreadable step-1 report | TC-SELECT-003 |
| `scripts/child-records-args.ts` | New | Appends its argv to a case-scoped recorder file under the scratch root | DM-6/NFR-1 argument forwarding | TC-RUN-002, TC-SELECT-005 |

Notes on the table:

- **Fixture-to-phase ownership.** The run/render fixtures (`timings/**`, `scripts/**`, `maps/no-budget.yaml`) belong to plan phase 2, which owns `tests/gate/battery-durations-run.test.ts`; the declaration and selection fixtures (`maps/*` other than `no-budget.yaml`, `changed-paths/**`, `data/example.json`) belong to plan phase 3, which owns `tests/gate/affected-declaration.test.ts`, `tests/gate/affected-select.test.ts` and `tests/gate/affected-map-consistency.test.ts`. Plan v1.3 declares `tests/fixtures/gate/maps` in phase 2 so the two halves never depend on a later phase's scope (DoR iter-2 R1).
- `maps/valid.yaml` is a **fixture map**, not the delivered `scripts/gate/affected-tests.yaml`; the consistency cases (TC-GMAP-001/002) read the delivered file so the map's real content is asserted, while the placement cases use fixtures so they stay stable and neutral. The fixture map mirrors spec Appendix A including its three deliberate properties: `tests/conformance/` is the only `tests/`-prefixed entry, there is no bare `tests/` entry (self-selection covers changed test files), and there is no `tests/fixtures/` entry (the deliberate fall-open).
- No fixture is named `*.test.ts`; the scripted children live under `tests/fixtures/gate/scripts/` and are only ever invoked through the injected seam in production code paths, never by the test process.
- The seeded `ghost` entry is the same shape TDR-0081 measured; using it makes the staleness risk (RSK-3) a standing regression rather than a one-time note.

## 7. Automation Plan and Implementation Mapping

| TC ID | Test file to create or update | Execution command | Mocking / injection requirements | Status |
|-------|-------------------------------|-------------------|----------------------------------|--------|
| TC-RENDER-001..008 | `tests/gate/battery-durations-render.test.ts` (new) | `bun test tests/gate/battery-durations-render.test.ts` | Pure renderer core; committed timing fixtures; literal budgets; an injected comparison counter for TC-RENDER-006; no process, no clock except one recorded observation | To Implement |
| TC-RUN-001..008 | `tests/gate/battery-durations-run.test.ts` (new) | `bun test tests/gate/battery-durations-run.test.ts` | Injected `childRunner` recorder, injected `loadMap` (declared budget in TC-RUN-003/004; absent and budget-less arms in TC-RUN-008), injected directory/create seam, injected root under `tmp/tmpdir/`; scripted child fixtures **and `maps/no-budget.yaml`, both created in the same plan phase 2** (plan v1.3); never a real test run | To Implement |
| TC-DECL-001..008 | `tests/gate/affected-declaration.test.ts` (new) and `tests/gate/affected-select.test.ts` (the selection arm of TC-DECL-008) | `bun test tests/gate/affected-declaration.test.ts tests/gate/affected-select.test.ts` | Injected `git` reader (success, failure, empty), committed map fixtures (no bare `tests/` entry) and changed-path lists **authored in plan phase 3**, a recording child-runner seam | To Implement |
| TC-SELECT-001..006 | `tests/gate/affected-select.test.ts` (new) | `bun test tests/gate/affected-select.test.ts` | Injected `childRunner` scripted per arm, injected git reader, the pure selector planner, the five-arm constant | To Implement |
| TC-GMAP-001..002 | `tests/gate/affected-map-consistency.test.ts` (new) | `bun test tests/gate/affected-map-consistency.test.ts` | Reads `scripts/gate/affected-tests.yaml` and `.ai/rules/testing-strategy.md` read-only; parses both in the case; inline malformed map variants | To Implement |
| TC-GWIRE-001..005 | `tests/gate/gate-wiring-invariants.test.ts` (new) | `bun test tests/gate/gate-wiring-invariants.test.ts` | Reads `package.json`, `pnpm-lock.yaml`, the workflow, and the four delivered pinning suites' source; imports `validate` from `scripts/checks/script-surface.ts` | To Implement |
| TC-GHYG-001 | `tests/gate/gate-wiring-invariants.test.ts` (same file, hygiene describe block) | `bun test tests/gate/gate-wiring-invariants.test.ts` | Reads `.gitignore`, `bunfig.toml`, the data file, and captured emission strings; runs `git check-ignore` / `git ls-files` read-only | To Implement |
| (no case) | `tests/checks/privacy-ci-wiring.test.ts` (Existing – Update: TC-WIRE-003 re-pin) | `bun test tests/checks/privacy-ci-wiring.test.ts` | None | Existing – Update |
| (no case) | `tests/checks/parity-gate-wiring.test.ts` (Existing – Update: TC-GATE-001 re-pin, name reworded) | `bun test tests/checks/parity-gate-wiring.test.ts` | None | Existing – Update |
| (no case) | `tests/checks/milestone-gate.test.ts` (Existing – Update: `scripts.test` re-pin) | `bun test tests/checks/milestone-gate.test.ts` | None | Existing – Update |
| (no case) | `tests/checks/merge-suite-discovery.test.ts` (Existing – Update: the fourth `scripts.test` re-pin, TC-F7-006; keeps its discovery-root and CI `pnpm test` assertions) | `bun test tests/checks/merge-suite-discovery.test.ts` | None | Existing – Update |
| (no case) | `tests/checks/ci-checks.test.ts`, `tests/checks/license-ci-binding.test.ts`, `tests/checks/capsule-ci-parity.test.ts` (Existing – No Change; asserted green by TC-GWIRE-002) | `bun test tests/checks/ci-checks.test.ts tests/checks/license-ci-binding.test.ts tests/checks/capsule-ci-parity.test.ts` | None | Existing – No Change |
| (no case) | `scripts/gate/battery-durations.ts` and `scripts/gate/affected-tests.yaml` (the implementation) | `bun run scripts/gate/battery-durations.ts render` while developing | Must expose the seams in §7.2 | To Implement |

Broad Existing – Update note: the expected test diff outside the new `tests/gate/**` files is exactly four suites, each a deliberate re-pin of the `scripts.test` assertion with its intent preserved (the parity test's name is also corrected, and the fourth keeps its discovery-root and CI `pnpm test` assertions) (spec Appendix F, INC-1). A change to any other assertion in those files, or any edit to `ci-checks`, `license-ci-binding`, or `capsule-ci-parity`, is a defect in the change, not a planned re-pin.

### 7.1 Required seams from the implementation

The plan is only hermetic if the implementation exposes these seams. Names are proposals; the shape is the requirement. Each is a plain exported function or an options object per `.ai/rules/typescript.md` §6 (no framework, no container, no module-level singleton), and each pure member has an explicit return type.

| Seam (proposed name) | Shape | Why it is required |
|---|---|---|
| `parseTimingDocument(input: unknown): TimingDocument \| TimingRefusal` | Pure; takes parsed JSON (or a string plus a parse step) and returns either `{files: Record<string, number>}` or a refusal naming the observed shape | TC-RENDER-007 proves every refusal without a filesystem, and the wrapper needs one shared refusal type |
| `renderTable(input: { timing: TimingDocument; budgetMs?: number; compare?: (a, b) => number }): RenderResult` | Pure; returns the rendered string plus rows (rank, path, rawMs, minutes, per-row target status `over`/`ok`) and the footer target (`target = <b>m` when `budgetMs` is present, exactly `target unset` when absent), plus the planned exit the caller uses (a refusal's non-zero plan or the child's code); it writes no file and spawns nothing | TC-RENDER-001..008 and TC-RUN-003/004 need rows, footer, and bytes without stdout capture |
| `resolveAffected(input: { changedPaths: readonly string[]; entries: readonly MapEntry[] }): AffectedResult` | Pure; returns `{ placed (each with its reason: prefix or self-selected), unplaced, suites (sorted, deduped) }`, and applies the `*.test.ts` self-selection rule before the prefix lookup so a changed test file is never unplaced | TC-DECL-002/003/004/008 and TC-GMAP-002 prove placement, self-selection, and the deliberate fixture exception without git or YAML I/O |
| `planSelection(input: { declared: readonly string[]; executed: readonly string[] }): SelectionPlan` | Pure; returns `{ remainder, nothingSelected }` | TC-SELECT-001/002/003/004 prove the union and the empty arm with no child |
| `runBattery(options: RunOptions): Promise<RunResult>` with `RunOptions.childRunner` | Injected child runner `(args: readonly string[], ctx: { timingPath: string }) => Promise<{ code: number }>` | TC-RUN-001..007 and TC-SELECT-001..006 must never spawn a real test run; the child also observes the truncated file |
| `RunOptions.readChangedPaths` / `readBase` built on `RunOptions.git` | Injected git reader `(args: readonly string[]) => { status: number; stdout: string } \| undefined` | TC-DECL-001/006/007 and TC-SELECT-005 prove the diff and the unresolvable-base arm without a repository state |
| `RunOptions.loadMap` (injected reader) | Injected `(path: string) => string \| undefined`; the declaration and selection treat `undefined` as the absent-map fail-open arm, while `run`/`render` treat it as `target unset` | TC-DECL-005 and TC-GMAP-002 prove the declaration arms; TC-RUN-003/004 prove the declared-budget arm; TC-RUN-008 proves the absent-map and absent-`budgetMs` arms on the run/render path |
| `resolveTargetBudget(input: { mapText?: string }): { status: "declared"; budgetMs: number } \| { status: "unset"; dataFile: string; field: "budgetMs" }` | Pure; never throws, never fabricates a number, returns the unset record (with the repository-relative data-file path and the field name) when the text is absent, unparseable, or lacks a positive integer `budgetMs` | TC-RUN-008 renders `target unset` plus exactly one naming line from this record without a filesystem or a child |
| `RunOptions.ensureDirectory` / `RunOptions.root` | Injected directory creator and repository root | TC-RUN-007 proves parent creation and path containment without touching the real `tmp/tmpdir` |
| Exported constants: `TIMING_PATH_RELATIVE`, `TIMING_FLAGS`, `FAIL_OPEN_CONDITIONS` | `"tmp/tmpdir/gate-battery-timings.json"`, the two flag spellings, and the five condition identifiers | The cases compare against declared constants instead of pinning literals twice; TC-SELECT-005's five-arm exhaustiveness reads the constant |
| `REPIN_PROPERTIES` (test-owned, not an implementation seam) | Declared in `tests/gate/gate-wiring-invariants.test.ts`: the preserved property identifiers and, per identifier, the suite that must assert it | Gives TC-GWIRE-003 step 4 a declared list to check against without exporting anything from the delivered suites or copying the pre-change file (DoR iter-2 R8) |

The CLI entry (`scripts/gate/battery-durations.ts`) stays thin: it parses `argv`, wires the real `bun` child runner, the real `git`, the real filesystem, and the real clock-free renderer, and prints. No seam is required on the CLI layer itself; the CLI is exercised end-to-end only by the phase-4 measurement run (`pnpm test`) and the phase-9 gate (`pnpm check`), plus the phase-4 `render` re-render of the same timing file.

### 7.2 Targeted runs while working (narrow first)

```bash
# 1. The pure renderer core, the fastest feedback loop
TMPDIR=$PWD/tmp/tmpdir bun test tests/gate/battery-durations-render.test.ts

# 2. The two process/IO edges through their injected seams
TMPDIR=$PWD/tmp/tmpdir bun test tests/gate/battery-durations-run.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/gate/affected-declaration.test.ts

# 3. The selector and the map/rule consistency
TMPDIR=$PWD/tmp/tmpdir bun test tests/gate/affected-select.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/gate/affected-map-consistency.test.ts

# 4. The wiring and hygiene invariants
TMPDIR=$PWD/tmp/tmpdir bun test tests/gate/gate-wiring-invariants.test.ts

# 5. The four re-pinned suites, before and after the re-pin
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/privacy-ci-wiring.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/parity-gate-wiring.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/milestone-gate.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/merge-suite-discovery.test.ts

# 6. The aggregate pins that must not move
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/ci-checks.test.ts tests/checks/license-ci-binding.test.ts tests/checks/capsule-ci-parity.test.ts

# 7. Types and the declared-surface checks for the new tree
TMPDIR=$PWD/tmp/tmpdir pnpm typecheck
TMPDIR=$PWD/tmp/tmpdir bun run scripts/checks/script-surface.ts
TMPDIR=$PWD/tmp/tmpdir git diff --check
```

The **declaration** is run by hand once, in phase 4, on this change's own branch (delivery plan v1.3, INC-6). It executes no test, so it is free: the demonstration half of AC-F2-1, with the suite proving the contract. Its output is recorded in `chg-GH-424-pm-notes.yaml` (not in this plan's execution log as a case result) and it must show the changed paths, the affected test files, and the **unplaced** paths — `.ai/rules/testing-strategy.md` and `AGENTS.md` are deliberately unplaced (SF-4 / Q1), so this change's own declaration announces the whole-battery fallback.

The **selective run is not executed** on this change, and that is recorded with the declaration's printed reason: with those unplaced paths its plan is the whole battery, so executing it would be a third full test execution for no new evidence. AC-F2-2 therefore rests on TC-SELECT-002 (the union's data-file arm, proved over the injected seams) plus the phase-9 aggregate gate — not on a hand-run selective execution. No third full test execution exists anywhere in this change.

### 7.3 The measurement (phase 4), the budget, and the gate (phase 9)

The plan deliberately contains **no case that runs the whole tree**. Two real executions exist in this change, both declared by delivery plan v1.3 and both outside the automated suite; their total is the accepted cost of keeping the budget honest.

**Phase 4 — the measurement, once.** The rewired test entry is run over the whole tree:

```bash
TMPDIR=$PWD/tmp/tmpdir pnpm test
```

This is the battery's own test step, so it truncates the scratch file, spawns one `bun test` over the whole tree, prints the first real per-file table, and writes `tmp/tmpdir/gate-battery-timings.json`. Phase 4 runs it before its two new test files exist, so the measured tree is green and the table is the honest first table. It is a declared delivery step, never a case.

**Phase 4 — derive, write, and re-render (no re-run).**

1. The median of the measured per-file durations is taken and rounded **up** to the next 5 seconds.
2. That integer is written as `budgetMs` in `scripts/gate/affected-tests.yaml` (DEC-4, DM-5, RSK-9). The illustrative `300000` in fixtures is not the delivered value, and no fabricated number ships: if the measurement is red, leaves an absent or unparseable timing file, or cannot yield the median, the phase records the honest gap and the retune follow-up instead (spec §18).
3. The rule is reconciled (the `scripts/gate/**` row, the root-workspace-config rows AC-F2-5 now requires, and the affected-selection prose), and only then are the phase-4 suites authored, so `tests/gate/affected-map-consistency.test.ts` is green against the rule it asserts (delivery plan v1.2 F4).
4. The same timing file is re-rendered with the standalone entry point, so the evidence table already carries the delivered target:
   ```bash
   TMPDIR=$PWD/tmp/tmpdir bun run scripts/gate/battery-durations.ts render
   ```
   This is a render, not a test execution: no child `bun test` runs, and the row values are the measured ones. The first measurement's own table (step 1) is the `target unset` evidence for AC-F3-5.
5. The derived value and the ten slowest files are recorded as phase-4 `notes:` evidence together with the run's total.

**Phase 9 — the gate, once.**

```bash
TMPDIR=$PWD/tmp/tmpdir pnpm check
```

This is the only aggregate battery run, it happens after the data file carries the measured `budgetMs`, and its table already shows the delivered target. `pnpm check` is never started inside a plan phase except the phase-4 measurement of its `test` step.

**The accepted cost.** Two full test executions (the phase-4 measurement and the phase-9 gate). The trade-offs were weighed and rejected when the arm was settled (plan v1.0, carried unchanged into v1.3): a single phase-9 run with the budget written afterwards would leave the evidence run's target unwritten and invert the ordering; shipping the illustrative `300000` would violate DEC-4; measuring with a bare `bun test` would lose the end-to-end wiring demonstration and never exercise the truncate-before-run arm that RSK-3 is about. This plan follows the settled arm and states the cost rather than hiding it; no case, script, or hand-run adds a third.

**The supplementary commit-range gate** is PM-run at phase 9 and is not part of the automated suite:

```bash
./scripts/lint-commit-range.sh --base origin/main-tools
```

Its verdict is recorded as a `notes:` entry as `PASS`, `FAIL`, `SKIP` (with the reason there is no configuration to mirror), or `ERROR`. An unresolved `ERROR` is never recorded as a pass; a `FAIL` is remediated and the gate re-run.

Order matters: the four re-pinned suites must be green before the phase-9 aggregate run, because `pnpm check` runs them; and `budgetMs` must be written in phase 4, before the run that is claimed as evidence, so the evidence table already carries the delivered target.

### 7.4 Risk-based prioritisation

If time is short, in this order: TC-RUN-001 and TC-RUN-002 (the stale row and the double-spawn are the two silent-wrongness defects), TC-RUN-008 (the absent-map measurement state that unblocked the budget arm), TC-SELECT-002 and TC-SELECT-005 (the silent narrowing), TC-RENDER-007 (the fail-loud contract), TC-GWIRE-002/003 (the wiring and the no-lost-assertion guard), then the remaining renderer and declaration cases. Nothing beyond the first six may be dropped to reach a green claim: the coverage matrix is the claim.

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks

| ID | Risk | Impact | Mitigation in this plan |
|----|------|--------|-------------------------|
| TP-R1 | A case spawns a real `bun test` and the suite recurses (28 minutes, or an infinite loop) | H | Every child is an injected seam; TC-RUN-002 and TC-SELECT-006 assert the invocation count; no case imports a real spawn path |
| TP-R2 | A wall-clock assertion flakes on a loaded host and blocks delivery | M | TC-RENDER-006 gates on a comparator count and records the wall observation as non-gating evidence with a generous ceiling |
| TP-R3 | One of the four re-pins is "fixed" by deleting an assertion (RSK-1), or a fifth pin is missed as the fourth was (INC-1) | H | TC-GWIRE-003 asserts each suite's preserved properties, the absence of unrelated loosening, and completeness (no other suite pins `scripts.test` to `bun test`); the delivered suites remain authoritative |
| TP-R4 | The map/rule consistency case restates the rule's table and then compares it to itself | M | TC-GMAP-001 derives both sides from their files (the rule text and the YAML), never from a third hand-copied list |
| TP-R5 | A fixture or this plan carries an absolute path or a credential shape and trips `privacy-literals` | H | §6 states the hygiene rules; TC-GHYG-001 scans the emitted surfaces; fixtures use repository-relative paths only |
| TP-R6 | The selective-run cases drift from Bun's real `--changed`/`--timings` behaviour and prove only the seam | M | The seam cases prove the tool's contract; the phase-4 measurement, the phase-4 hand-run declaration, and the phase-9 gate prove the wiring end to end, and the selective execution is recorded as not executed with its printed whole-battery reason (INC-6) |
| TP-R7 | `scripts/gate/**` is outside the dependency-cruiser matrix, so purity is unenforced | M | TC-RENDER-006 and TC-GHYG-001 scan the tool's imports; `.ai/rules/typescript.md` §5 still binds; a later promotion into `packages/` would need the matrix |
| TP-R8 | The budget value is written from a noisy single run | M | Spec's derivation (median, rounded up to 5 s) is recorded with the run's numbers; the value is evidence, not a contract; TC-RENDER-003 only tests the mechanism, never the number |
| TP-R9 | Self-selection widens into "anything under `tests/` is affected", which would silently place fixtures too | H | TC-DECL-008 step 4 is the negative control (a non-test `.ts` under `tests/` stays unplaced) and step 7 asserts the map carries no `tests/fixtures/` entry |
| TP-R10 | The consistency case goes vacuously green when both sides derive from the same source | M | TC-GMAP-001 derives the rule side from the rule text and the map side from the YAML, asserts both directions, and asserts each placed suite's directory exists; TC-DECL-008 proves the self-selection half behaviourally |
| TP-R11 | The phase-4 measurement is mistaken for a case, re-run "to confirm", or its tree is not green, so the honest-gap fallback is skipped and a fabricated or illustrative `budgetMs` ships | H | §7.3 fixes the order (measure → write → re-render → phase-9 gate) and the honest-gap rule; no case invokes the battery; the plan's escalation trigger stops rather than inventing a number |
| TP-R12 | A CLI-only wiring defect passes every case because the cases drive injected seams | M | Accepted and recorded in §8.3 (R9): the phase-4 measurement and the phase-9 gate are the real-CLI evidence, and a wrong table stops delivery; a CLI-seam case is the named follow-up |

### 8.2 Assumptions

- Bun 1.4.4 writes `{version, files: {path: integer ms}}`, merges across runs, and writes even on a red run (measured; TDR-0081 evidence). If the shape changes, TC-RENDER-007 fails loudly and TDR-0081's revisit trigger fires.
- `bun test --changed` with a base reference selects nothing for a changed data file and positional filters do not union with it (measured). The union design and TC-SELECT-002 rest on this; the case simulates the observed step-1 behaviour rather than depending on a live repository state.
- `bunfig.toml` `root = "."` discovers `tests/gate/*.test.ts` and no check enumerates test layer directories (§4.1). If a prohibition is found, the recorded fallback is `tests/checks/gate-*.test.ts`.
- `tests/preload.ts` keeps creating `tmp/tmpdir`, so the wrapper's production path is safe in a fresh checkout and in CI.
- The delivered suites' exports and predicates used by TC-GWIRE-002 (`validate` from `script-surface`) stay stable; the case imports the delivered function rather than re-implementing the rule. TC-GWIRE-003 reads source text, so a delivered suite's internal refactor that preserves its asserted properties does not fail it.
- The phase-4 measurement and the phase-9 gate run on a host where `TMPDIR=$PWD/tmp/tmpdir` exists and is on the same filesystem as the checkout (the repository's recorded convention).
- `yaml` 2.9.1 remains a root devDependency at the delivered specifier, so the map loader's single non-builtin import adds no package and no lockfile entry (INC-3).

### 8.3 Resolved by spec, declared gaps, contradictions, and open questions

**Spec findings from v1.0 and their disposition in spec v1.1:**

- **SF-1 (map completeness; AC-F2-5) — resolved in spec v1.1.** Appendix A is now the authoritative complete map: `doc/`, `tools/`, `scripts/`, `scripts/checks/`, `scripts/gate/`, `packages/`, `packages/testkit/src/conformance/`, `tests/conformance/`, `.github/workflows/`, `.dependency-cruiser.cjs`, and five exact root-config files; a changed `*.test.ts` is self-selected; `tests/fixtures/**` is the single deliberate unplaced exception; empty-suite entries are a placement, not a gap. AC-F2-5 is aligned to that list. This plan follows it: TC-GMAP-001 was rewritten to assert the complete Appendix A set (every listed area placed — by prefix or by self-selection — and the single declared exception), TC-GMAP-002 pins the exact root-config file names and prefix uniqueness, and the new **TC-DECL-008** proves self-selection positively, proves a non-test file under `tests/` is still unplaced (the negative control), and proves the deliberate `tests/fixtures/**` fall-open. The case is non-vacuous because the fixture and delivered maps contain no `tests/` prefix: without self-selection, editing a test file would be unplaced.
- **SF-2 (fail-open enumeration 4 vs 5) — resolved in spec v1.1.** DM-3 now names the four map-side arms as the subset of DM-4's five, and DM-4 names the execution-side unresolvable base. This plan's five-arm case (TC-SELECT-005) matches the split; the copy in §3.3 says so explicitly.
- **SF-3 (the table's population) — resolved in spec v1.1.** AC-F1-1 is scoped to "every test file present in the timing file (the files this run executed)", matching the merge-and-narrow behaviour of §8.5. TC-RUN-003 and TC-RENDER-001/002 already asserted the executed-file reading; the criterion text in §3.1 now says so.

**Findings raised by the v1.1 revision (recorded for the specification's next revision, none blocking):**

- **SF-4 (areas outside Appendix A are unplaced).** Appendix A covers the rule's documented module areas and the root workspace configs, but several repository paths that lanes routinely touch remain unplaced and therefore fall open to the whole battery: `.ai/**` (including `.ai/rules/testing-strategy.md`, which **this change itself edits**), `.opencode/**`, `.github/**` outside `workflows/`, and root files other than the five enumerated configs (`.gitignore`, `pnpm-workspace.yaml`, `commitlint.config.js`, `.bun-version`, `.changeset/config.json`, `AGENTS.md`). Failing open is the safe direction, so this is a cost finding, not a correctness finding — but it means this change's own selective run will fall open until the map grows. *Recommended default:* add `.ai/` and `.opencode/` entries with `suites: ["tests/checks"]` (their guards, `doc-conformance`, `prompt-conformance`, `memory-lint`, and the vocabulary scans, live there), and leave the remaining root files unplaced deliberately. TC-GMAP-001 asserts only the areas the specification enumerates plus the one declared exception, so it neither fails on this gap nor silently blesses a broader set; SF-4 would add a case in a follow-up, not in this change.
- **SF-5 (self-selection scope wording).** DM-3 says "a changed path that is itself a `*.test.ts` file", without constraining the location, while the prose speaks of files "under `tests/` or beside a package". The two readings coincide today (every `*.test.ts` in the tree is a discovered suite). *Recommended default:* keep the unconstrained reading and state that it relies on `bunfig.toml` discovery; TC-DECL-008's negative control (a non-test `.ts` file under `tests/` is unplaced) pins the boundary that matters.

**Definition of Ready iteration 2 (`readiness-review/readiness-iter-2.md`) and its remediation:**

- **R1 (major, cross-artifact) — resolved on this side.** `tests/fixtures/gate/maps/no-budget.yaml` is now a **plan-phase-2** fixture in §6.1 and §7, matching plan v1.3's declaration of the `tests/fixtures/gate/maps` folder in phase 2, so the phase-2 wrapper suite (which owns TC-RUN-008) is green inside its own declared scope. A fixture-to-phase ownership note in §6.1 states the split: run/render fixtures in phase 2, declaration/selection fixtures in phase 3. The absent-map arm creates no file and is therefore phase-2 safe either way.
- **R2 (minor, cross-artifact) — resolved.** TC-RENDER-003 gains the pure-renderer target-unset arm (steps 7–8): with no declared budget the footer target reads exactly `target unset`, no row is marked `over`, the rest of the table is unchanged, no fabricated target appears, and the branch is proven to be pure (no filesystem, child, or clock). TC-RUN-008 keeps the run/render edge path (naming line, child's exit code, `render` parity), so phase 1 and phase 2 now each own the arm they claim.
- **R3, R4, R5, R10, R11 (spec/plan-owned) — recorded, not changed here.** The delivery-order list, the rendered target-cell shape, the TDR tracked-state wording, the illustrative `budgetMs` label and the phase-4 step-2 wording are specification and plan matters; this plan's assertions follow whichever shape the spec pins (TC-RUN-003/TC-RENDER-003 name the minutes value and the `over` mark, not a cell layout).
- **R6 (minor, traceability) — resolved.** AC-F3-5 now appears in §2's §17 range, in the D4 settlement trace row, and in the TC-RUN-008 index row, so every one-way trace that mentions the D4 family includes it.
- **R7 (minor, ac_quality) — resolved by spec v1.4 and pinned.** The declaration command's codes are contract values: **0** with a declaration or a fail-open announcement (TC-DECL-004 step 4, TC-DECL-006 step 4) and **2** for a malformed invocation (TC-DECL-006 step 5, which also asserts a diagnostic naming the argument, no declaration output, and zero child invocations). §3.1's AC-F2-3 row and §3.2's DM-4 row carry the three-code set (0/2/non-zero) explicitly.
- **R8 (minor, traceability) — resolved structurally.** TC-GWIRE-003 step 4 no longer needs a property-name export from the delivered suites. It declares the identifiers in `tests/gate/gate-wiring-invariants.test.ts` as a **test-owned** `REPIN_PROPERTIES` list (recorded in §7.1 beside the exported constants, explicitly *not* an implementation seam) and checks, per identifier, that the named suite's current source carries the property's marker and an asserting call that binds it. Step 6 remains the current-tree invariant; the diff stays review scope.
- **R9 (nit, traceability) — accepted and recorded.** §8.3 now states the evidence-only posture: the real CLI argument wiring is exercised only by the phase-4 measurement (`pnpm test`) and the phase-9 gate; every automated case drives the injected seams, so a CLI-only defect would surface there rather than in a case. A named follow-up (a CLI-seam case) is recorded, and §8.1 carries it as TP-R12.

**Definition of Ready iteration 1 (`readiness-review/readiness-iter-1.md`) and its remediation:**

- **F1 (critical, spec) — resolved by spec v1.3 as the new AC-F3-5, pinned here.** The phase-4 measurement runs before the data file exists, so `run`/`render` must not require the map. Spec v1.3 settles the contract this plan now pins in **TC-RUN-008** (mapped to AC-F3-5 in §3.1): an absent map or absent `budgetMs` renders the table with the footer target exactly `target unset` plus one line naming `scripts/gate/affected-tests.yaml` and `budgetMs`; the exit code stays the child's; no partial table. Consequence: the phase-4 measurement is executable, so the budget deadlock cannot recur. The declaration and selection keep their five fail-open arms (that split is deliberate: the run path has no narrowing to fail open from).
- **F2 (major, this artifact) — resolved.** `loadMap` is now injected in **TC-RUN-003** and **TC-RUN-004** with a declared `budgetMs` (300000), and the steps assert the exact per-row statuses and the footer budget (`target = 5.0m`). The new **TC-RUN-008** covers absent map, absent `budgetMs`, the green and red child, and the `render` entry point. The §7.1 seam table gains `resolveTargetBudget`, whose unset record carries the data-file path and the field name so the naming line is testable without a filesystem.
- **F3 (major, spec + this artifact) — resolved in spec v1.3 and aligned here.** AC-F2-5 now requires the rule's table to **gain** rows for the root workspace configs (mapped to the TypeScript workspace layers) and the map to translate the rule's check/CI targets to their `bun test` suites. **TC-GMAP-001 step 2** asserts exactly that against the post-edit rule, so the case is neither red against the delivered rule nor satisfiable by a loose text grep: the rule must carry the rows, the map must carry the translation, and step 1 still checks the complete placement set in both directions.
- **F4 and F10 (plan-owned) — resolved in delivery plan v1.2 (carried into v1.3) and mirrored here.** Phase 4's order is now measure → write → reconcile the rule → re-render → add the phase-4 suites → declaration demo, so `tests/gate/affected-map-consistency.test.ts` is authored after the rule edit it asserts (F4); and AC-F1-1's run-level half is assigned to phase 4 (F10), whose first real table is the evidence. §7.3 states the same order, and this plan owns AC-F1-1's table half in TC-RUN-003/008.
- **F5 (major, this artifact) — resolved.** **TC-GWIRE-003 step 6** no longer asks for a diff against the pre-change file. It is a current-tree invariant (script value equals the tool invocation; each preserved property present; `bunfig.toml` `root = "."`; CI `pnpm test`; no forbidden token), and the re-pin diff is explicitly review scope in the case's notes.
- **F6 (major, this artifact) — resolved.** Every "no `tests/` prefix" statement is restated as the exact test-area set: the `tests/`-prefixed prefixes are exactly `{"tests/conformance/"}`, there is no bare `tests/` entry, `tests/fixtures/**` is the sole unplaced test-area exception, and self-selection places changed `*.test.ts` files. Applied in **TC-GMAP-001 steps 3 and 4**, **TC-GMAP-002 step 3**, **TC-DECL-008** precondition and step 7, and the §6.1 fixture rows. A `startsWith("tests/")` check would reject the correct map and is explicitly not the assertion.
- **F7 (major, this artifact) — resolved.** The equal-length tie arm is unreachable (two distinct equal-length prefixes cannot both match one path, and duplicates are refused), so **TC-DECL-002** drops it: the fixture loses its tie prefixes, step 5 asserts a sorted deduplicated suites array, and step 6 asserts independence from the map's entry order instead of "follows the entry order". Spec v1.3 removes the tie rule from DM-3 in favour of the duplicate-prefix refusal, which TC-GMAP-002 step 5 already pins.
- **F8 (spec) — resolved there.** The SF-2 "ticket typo" correction is replaced in spec v1.3; this plan never asserted it.
- **F9 (spec, aligned here) — resolved.** AC-F2-1 now reads "before running tests, with the change present"; §3.1's AC-F2-1 row and the ticket trace use that wording, and TC-DECL-001's demonstration point (phase 4, change present) is consistent with it.
- **F11 (spec, pinned here) — resolved.** Spec v1.3 declares the two exit codes: `run-affected` with both sets empty exits **0** with the explicit "nothing selected" sentence (**TC-SELECT-004** step 3 pins it), and a pre-spawn failure exits **2** (**TC-RUN-005** step 1 pins it, distinct from a test failure's `1`). §8.3's Q3 and Q4 are closed by those values rather than left to the implementation.

**Applied in spec v1.2 and delivery plan v1.0 (INC-1..INC-7):**

- **INC-1 (four `scripts.test` pins) — applied.** The count is four, not three: `tests/checks/merge-suite-discovery.test.ts` (TC-F7-006, "the aggregate test stage is the one that discovers them") also pins `scripts.test`, `bunfig.toml` `root = "."`, and CI's `pnpm test`, and the rewiring turns it red. It is now in every enumeration (§2 references, TC-GWIRE-003, §1.1, §1.3, §3.1, §4, §5.1, §9, §10) and TC-GWIRE-003 asserts four re-pins with intent preserved — including the fourth's three assertions — plus a completeness scan so a fifth pin cannot be missed the same way. The three aggregate pins (`ci-checks`, `AGGREGATE`, `PINNED_CHECK`) and `capsule-ci-parity` are unchanged and stay green (TC-GWIRE-002).
- **INC-2 (budget ordering) — resolved, and the contradiction is removed.** This plan's earlier v1.0 text said the full battery runs once at phase 9 *and* that `budgetMs` must be written before the evidence run; those cannot both hold with one test execution. §7.3 now states the settled arm exactly: phase 4 runs `TMPDIR=$PWD/tmp/tmpdir pnpm test` once as the measurement, writes the median-derived `budgetMs`, and re-renders the same timing file with `render`; lifecycle phase 9 runs `pnpm check` once as the gate. The cost — **two** full test executions — is stated as accepted, with the rejected arms recorded. No "runs once at phase 9 and supplies the budget" statement remains anywhere in the plan.
- **INC-3 (`yaml`) — applied.** The map is YAML (DEC-2, DM-3), so the loader imports `parse` from `yaml` 2.9.1, which is already a root devDependency (precedent: `tests/checks/parity-gate-wiring.test.ts`). TC-GWIRE-005 now allows exactly that one non-builtin import, still forbids any XML/JUnit parser or alternative runner, and asserts no new dependency, no lockfile importer change, and no hand-rolled YAML tokenizer; the NFR-2 note carries the allowance.
- **INC-4 (`00-index.md`) — applied to this plan's references.** The TDR-0081 row is already committed at fc7731d7d and is only verified, so decision scope is the untracked TDR file; the plan reference no longer treats the index edit as work.
- **INC-5 (typecheck gap) — recorded.** `pnpm typecheck` covers the six package projects plus `tests/types` (`*.type-test.ts` only), so neither `scripts/gate/**` nor `tests/gate/**` is type-checked by the gate. No case can close that gap and no tsconfig change is in scope; the new files follow `.ai/rules/typescript.md` §3 by hand, Biome still lints them inside `pnpm check`, and TC-RENDER-005/TC-GWIRE-005's source scans remain the only static checks the plan can add. The gap is recorded for a later ticket and does not weaken any assertion.
- **INC-6 (manual evidence) — applied.** §7.2 now runs the **declaration** by hand once in phase 4 (it executes no test) and records its output, including the unplaced paths and the announced whole-battery fallback (`.ai/rules/testing-strategy.md` and `AGENTS.md` are deliberately unplaced, SF-4/Q1); the **selective run is recorded as not executed** with that printed reason, AC-F2-2 rests on TC-SELECT-002 plus the phase-9 aggregate, and no third full test execution exists.
- **INC-7 (pm-notes privacy-literal finding) — resolved.** The pm-notes absolute path was redacted by `@pm` and `bun run scripts/checks/privacy-literals.ts` now passes (green). Nothing in this plan depended on editing or allowlisting that artifact; TC-GHYG-001's hygiene scan and the §6 test-data rules already keep the plan and its fixtures free of absolute user paths, and the §2/§10 evidence references point at repository-relative descriptions only.

**Contradictions found:** none between spec v1.2 and TDR-0081. The one internal contradiction this plan carried (INC-2, the phase-9 budget ordering) was real and is removed by the §7.3 rewrite, not restated. The pm-notes' earlier JUnit-reporter decision is superseded by the later TDR-0081 entry (spec Appendix E SF-1) and this plan follows TDR-0081 D2; TC-GWIRE-005 asserts no XML/JUnit parser, so the superseded arm cannot creep back in.

**Declared gaps with no case (and why):**

- The wall-time reduction is not claimed (spec NG-1), so no case measures it.
- The product surface is unchanged (NG-3), so `check:prompt`, `check:help`, and `check:exports-parity` greenness is phase-9 gate evidence rather than a case.
- Phase-7 prose quality of the rule edit is review scope; TC-GMAP-001 asserts only the structural facts (areas placed, the single exception, the data file and scratch file named).
- SF-4's unplaced-area cost is a recommendation, not an acceptance criterion of this change, so it carries no case.
- **Accepted trade-off: the real CLI argument wiring is evidence-only (DoR iter-2 R9).** Every automated case drives the injected `childRunner`, `git`, and `loadMap` seams, so a CLI-layer defect in `scripts/gate/battery-durations.ts` — wrong `argv` slicing, an accidental extra flag, a mis-wired child invocation — would not fail a case. The real wiring is exercised exactly twice: the phase-4 measurement (`TMPDIR=$PWD/tmp/tmpdir pnpm test`, which runs the production CLI end to end and prints a table from a real `bun test`) and the phase-9 gate (`pnpm check`). Both are declared evidence steps, not assertions; a CLI-only defect surfaces there as a missing or wrong table and stops delivery. The posture is accepted because the alternative — a case that builds the production argument vector without spawning — would duplicate `TC-RUN-002`'s seam assertions while still not proving the process spawn, and would blur the NFR-1 "exactly one child" measurement. If a later change touches the CLI wiring, a CLI-seam case is the follow-up.

**Open questions (with recommended defaults, none blocking):**

1. **Q1 — the residual unplaced areas (SF-4).** Should `.ai/**` and `.opencode/**` be placed now? *Recommended default:* not in this change; record SF-4 and map them to `["tests/checks"]` in a follow-up, because adding entries here would change the map's meaning under review while the change itself cannot exercise the new entries safely. Owner: the owner at review, or a follow-up ticket.
2. **Q2 — the budget override's flag surface.** Does a `--budget` value exist on `run`, on `render`, or on both? *Recommended default:* both accept it (the red-battery-after-stop path invokes `render` directly), display-only, validated, never persisted. Resolved by TC-RENDER-004.
3. **Q3 — the "nothing selected" exit code.** *Resolved by spec v1.3:* exit **0** with the explicit "nothing selected" sentence (nothing failed, the full battery is still the gate, and the sentence — not the code — prevents a zero-test pass). Pinned by TC-SELECT-004 step 3.
4. **Q4 — the pre-spawn failure exit code.** *Resolved by spec v1.3:* **2**, distinct from a test failure's `1` and a clean run's `0`. Pinned exactly by TC-RUN-005 step 1.
5. **Q5 — TC-RENDER-006's wall-clock evidence.** Is one non-gating wall observation acceptable in an otherwise clock-free suite? *Recommended default:* yes, recorded in the execution log with the host and the observed value; the gate is the comparator-count assertion. If review objects, drop the observation and keep the count assertion plus the NFR-3 statement that the render is O(n log n) with no I/O.

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-11-30 | `@test-plan-writer` | Initial test plan for GH-424: 36 automated, hermetic cases across the pure renderer core, the wrapper and declaration edges, the pure selector, the map/rule consistency, the wiring invariants, and the hygiene scan; full AC/NFR/DM coverage matrices; the required injected seams; the fixture inventory; the placement verification for `tests/gate`; and the single phase-9 real-run and budget-derivation rule |
| 1.1 | 2026-11-30 | `@test-plan-writer` | Revision to match spec v1.1: all spec references moved to v1.1; added TC-DECL-008 (a changed `*.test.ts` self-selects and is executed even when no entry places it; a changed `tests/fixtures/**` path stays deliberately unplaced and fails open; a non-test file under `tests/` remains unplaced); realigned TC-GMAP-001/002 to the complete Appendix A map including `tools/`, `scripts/`, the five exact root configs and the single declared exception, with a non-vacuity control; aligned AC-F1-1 to the files present in the timing file; refreshed the fixture inventory (`maps/valid.yaml` mirrors v1.1, new `changed-paths/self-selection.txt` and `changed-paths/fixture-only.txt`, the AC-F2-2 data-file fixture moved out of the unplaced `tests/fixtures/` area); recorded SF-4/SF-5 and re-scoped the open questions; counts now 37 cases. No TC id removed and no assertion deleted |
| 1.2 | 2026-11-30 | `@test-plan-writer` | Revision to match spec v1.2 and delivery plan v1.0: INC-1 — the `scripts.test` pin count is four, so `tests/checks/merge-suite-discovery.test.ts` (TC-F7-006) joins §2, §1.1, §1.3, §3.1, §4, §5.1, TC-GWIRE-003, §9 and §10, and TC-GWIRE-003 now asserts four re-pins with intent preserved (the fourth keeps its discovery-root and CI `pnpm test` assertions) plus a completeness scan; the aggregate pins are untouched. INC-2 — §7.3 rewritten to the plan's budget-sequencing arm: phase-4 `pnpm test` measures once, the median-derived `budgetMs` is written, the same timing file is re-rendered with `render`, and phase-9 `pnpm check` is the gate; the earlier "one run at phase 9 supplies the budget" contradiction is removed and the two-execution cost is stated as accepted. INC-3 — TC-GWIRE-005 allows the existing `yaml` 2.9.1 as the single non-builtin import, still no XML/JUnit parser and no new dependency; NFR-2 note updated. INC-4/INC-5 recorded (index row already committed; typecheck gap). INC-6 — §7.2 now demonstrates the declaration by hand and records the selective run as not executed with its whole-battery reason; no third execution. INC-7 — the pm-notes privacy finding is marked resolved (`privacy-literals` green). Counts stay at 37 cases; no TC id removed and no assertion deleted |
| 1.3 | 2026-11-30 | `@test-plan-writer` | DoR iteration 1 remediation (spec v1.3): F2 — `loadMap` injected in TC-RUN-003/004 with a declared `budgetMs` and an exact target-column assertion, plus the new TC-RUN-008 (`run`/`render` with an absent map or absent `budgetMs`: `target unset`, one naming line, the child's exit code, no partial table, `render` parity, read-only) and the `resolveTargetBudget` seam; F5 — TC-GWIRE-003 step 6 replaced by a current-tree invariant, the re-pin diff declared review scope; F6 — every "no `tests/` prefix" statement restated as the exact test-area set (`tests/conformance/` the only prefix, no bare `tests/`, `tests/fixtures/**` the sole exception, self-selection for `*.test.ts`) in TC-GMAP-001/002, TC-DECL-008 and the fixtures; F7 — the unreachable tie arm and its fixture prefixes retired, TC-DECL-002 asserting sorted deduplicated output and entry-order independence; F11 — exit codes pinned as 0 ("nothing selected") and 2 (pre-spawn); F9 — AC-F2-1 read as "before running any test, with the change present"; F3 — AC-F2-5 aligned to the landed spec wording (the rule gains the root-config rows; the map carries the check/CI translation) and TC-GMAP-001 step 2 asserts it. Coverage realigned to spec v1.3's fifteen acceptance criteria: the new AC-F3-5 row maps to TC-RUN-008, and AC-F2-3 now carries the two declared exit codes (TC-SELECT-004, TC-RUN-005). Counts: 38 cases, 15/15 ACs. No TC id removed and no assertion deleted. |
| 1.4 | 2026-11-30 | `@test-plan-writer` | DoR iteration 2 remediation (spec v1.4, delivery plan v1.3): R1 — `maps/no-budget.yaml` is a plan-phase-2 fixture in §6.1/§7, with a fixture-to-phase ownership note (phase 2 run/render, phase 3 declaration/selection) and a phase note in TC-RUN-008; R2 — TC-RENDER-003 gains the pure target-unset arm (`target unset`, no `over`, unchanged table, no fabricated target, purity), with TC-RUN-008 keeping the edge path; R6 — AC-F3-5 added to §2's §17 range, the D4 settlement row and the TC-RUN-008 index row; R7 — the declaration command's exit codes pinned as 0 (declaration or fail-open announcement) in TC-DECL-004/006 and 2 (malformed invocation) in TC-DECL-006 step 5, with AC-F2-3 and DM-4 updated; R8 — TC-GWIRE-003 step 4 restated structurally against a test-owned `REPIN_PROPERTIES` list recorded in §7.1, no implementation export required; R9 — the evidence-only CLI-wiring trade-off recorded in §8.3 and as TP-R12. Counts stay at 38 cases and 15/15 ACs. No TC id removed and no assertion deleted. |
| 1.4.1 | 2026-12-01 | `@test-plan-writer` | Residual R4 alignment to spec v1.4's rendered target contract: the per-row target status (`over` when `rawMs > budgetMs`, otherwise `ok`) and the table footer budget in minutes to one decimal (`target = 5.0m`) are now asserted as two distinct elements in TC-RENDER-001 step 3 and TC-RENDER-003 step 3, and in TC-RUN-003 step 2 and TC-RUN-004 step 2 (which previously said the column itself carried the minutes); TC-RENDER-003 step 7 and TC-RUN-008 steps 1–3 now read `target unset` on the footer/target element rather than "on every row"; and the summary, §1.1/§1.2, the DoD line, AC-F3-1/AC-F3-5, the F-3 roll-up, §3.2 DM-2, §4 and the two index rows use the same two-element wording. No TC id changed, every step count and assertion preserved. |
| 1.4.2 | 2026-12-01 | `@pm` | Delivered-behaviour alignment after phase 6: TC-RENDER-003 step 7 now states that every row carries the non-over status `ok` in the unset-budget arm (the delivered renderer's actual state; the previous "no `ok`" contradicted the plan) and TC-GMAP-002 step 3 permits a trailing `/` in `prefix` and states the normalization, matching Appendix A and the delivered map. Both are factual corrections to the delivered behaviour; no case id, step count, or assertion intent changed. |

## 10. Test Execution Log

No case has been executed at authoring time; this plan is a verification map authored in phase 3, before the implementation. Rows are filled by the implementing lane, by the phase-4 measurement/declaration evidence, and by phase 9.

| TC ID | Run Date | Result | Notes |
|-------|----------|--------|-------|
| TC-RENDER-001..008 | 2026-12-01 | PASS | `bun test tests/gate/battery-durations-render.test.ts`: 28 pass / 0 fail (phase 1, commit 0c8ad094) |
| TC-RUN-001..008 | 2026-12-01 | PASS | `bun test tests/gate/battery-durations-run.test.ts`: 18 pass / 0 fail (phase 2, commit cad91ae34); TC-RUN-008 pins the `target unset` state |
| TC-DECL-001..008 | 2026-12-01 | PASS | `bun test tests/gate/affected-declaration.test.ts tests/gate/affected-select.test.ts`: 29 pass / 0 fail (phase 3, commit fcc2ec3c; shared with TC-SELECT) |
| TC-SELECT-001..006 | 2026-12-01 | PASS | Same run as TC-DECL: 29 pass / 0 fail total over the two suites |
| TC-GMAP-001..002 | 2026-12-01 | PASS | `bun test tests/gate/affected-map-consistency.test.ts tests/gate/gate-wiring-invariants.test.ts`: 33 pass / 0 fail (phase 4, commit fa3ffb48); all `tests/gate` 108 pass / 0 fail over 6 files |
| TC-GWIRE-001..005 | 2026-12-01 | PASS | Same phase-4 run (33 pass / 0 fail); the four re-pinned and three aggregate pins plus `build-artifact-entry` 87 pass / 0 fail; `script-surface` OK |
| TC-GHYG-001 | 2026-12-01 | PASS | Covered in the phase-4 gate-wiring-invariants suite |
| (NFR-3 evidence) | 2026-12-01 | PASS | The 1 000-row bound and O(n log n) comparator count are asserted in TC-RENDER-006; the non-gating wall observation is recorded in the coder's phase-1 run |
| (phase-4 measurement) | 2026-12-01 | PASS | `TMPDIR=$PWD/tmp/tmpdir pnpm test` once: exit 0, 13 754 pass / 0 fail across 13 758 tests and 1 618 files in 1 187.71 s; first table footer `target unset`; median 23 ms rounded up to 5 s → `budgetMs: 5000`; re-render footer `target = 0.1m` (39 files over target) |
| (phase-4 declaration demonstration) | 2026-12-01 | PASS | `bun run scripts/gate/battery-durations.ts affected --base origin/main-tools` exit 0: 57 changed paths, 12 affected test files, 38 unplaced paths (`tests/fixtures/gate/**` and `.ai/rules/testing-strategy.md`), whole-battery fallback announced; the selective run was not executed (INC-6) |
| (phase-9 real battery) | — | Not run | `TMPDIR=$PWD/tmp/tmpdir pnpm check` once at phase 9, after the data file carries the measured `budgetMs`; the PM-run `./scripts/lint-commit-range.sh --base origin/main-tools` verdict is recorded in `chg-GH-424-pm-notes.yaml` |
