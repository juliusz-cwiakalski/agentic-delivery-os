# Code Review — GH-424 (iteration 1)

- **Change**: GH-424 — M4-S53 gate battery durations (spec v1.4, test plan v1.4.2, plan v1.3)
- **Branch**: `feat/GH-424/gate-battery-durations` (base `origin/main-tools`)
- **Mode**: local (ADOS pipeline, review_fix phase)
- **Status**: **PASS**
- **Blocking findings**: 0 (critical 0 / high 0)
- **Non-blocking findings**: 9 (medium 0 / low 5 / info 4)
- **Iteration**: 1

---

## 1. What was verified

### 1.1 Delivered surface

| Path | Role |
|---|---|
| `scripts/gate/battery-durations.ts` (new, 1399 lines) | `run` / `render` / `affected` / `run-affected` with injected seams |
| `scripts/gate/affected-tests.yaml` (new, 15 entries, `budgetMs: 5000`) | The one declared map + budget |
| `package.json` | `test` rewired; `test:affected`, `test:affected:run` added |
| 4 re-pinned suites | `privacy-ci-wiring`, `parity-gate-wiring`, `milestone-gate`, `merge-suite-discovery` |
| `tests/gate/**` (6 suites) + `tests/fixtures/gate/**` | 38 test-plan cases |
| `.ai/rules/testing-strategy.md` | Mapping + battery/affected sections |

### 1.2 Commands actually run (evidence)

```
bun test tests/gate                                   -> 108 pass / 0 fail (6 files)
bun test <4 re-pinned + ci-checks + license + capsule + build-artifact-entry>
                                                      ->  87 pass / 0 fail (8 files)
bun run scripts/checks/script-surface.ts              -> OK (5 named checks, one aggregate in order)
bun run scripts/checks/new-code-naming.ts             -> OK (0 violations)
bun run scripts/checks/forbidden-literals.ts          -> OK (exit 0)
bun run scripts/checks/privacy-literals.ts            -> OK (0 violations)
bun run scripts/gate/battery-durations.ts --help      -> exit 0
bun run scripts/gate/battery-durations.ts render --timings <fixture> --budget 300000
                                                      -> table prints, footer "target = 5.0m", exit 0
bun run scripts/gate/battery-durations.ts affected --base origin/main-tools
                                                      -> changed paths, 14 affected test files,
                                                         38 unplaced (tests/fixtures/** + .ai/rules/...),
                                                         "whole battery will run: ...", exit 0
git diff --check origin/main-tools...HEAD             -> clean (no whitespace errors)
```

The two targeted `bun test` totals (108 and 87) match the pm-notes delivery evidence exactly.

### 1.3 Wiring invariants

- `package.json` `check` is **byte-identical** to `origin/main-tools` (diffed the raw `check` line; identical).
- `pretest: "pnpm build"` unchanged; `check` never touched.
- `scripts.test` = `bun run scripts/gate/battery-durations.ts run`; no bypass token; no `tests/` literal; no `--changed`.
- Four re-pins keep every original property and delete nothing:
  - `privacy-ci-wiring`: `AGGREGATE` untouched, bypass loop kept, tool path asserted (+ new no-narrow assertions).
  - `parity-gate-wiring` (TC-GATE-001): workflow keeps `pnpm test` + no-narrow regex, name reworded to the honest property, bypass loop added.
  - `milestone-gate`: `scripts.test` re-pinned; `not.toContain("tests/checks")`/`milestone`/workflow-path assertions kept.
  - `merge-suite-discovery` (TC-F7-006): `scripts.test` re-pinned; bunfig `root = "."` and CI `pnpm test` assertions kept.

### 1.4 Decisions / scope

- `doc/decisions/TDR-0081-*.md` and `doc/decisions/00-index.md` row (`Proposed`) are **untouched by every delivery-phase commit** (`git diff a48f9ff26..HEAD -- TDR` empty; `git diff fc7731d7d..HEAD -- 00-index` empty). They land in the clarify-phase lifecycle commits and are correctly not re-landed by phases 1–4.
- Every changed file maps to a declared phase scope **except** `doc/decisions/00-index.md`, which is a lifecycle-artifact commit (clarify scope), not delivery drift. `AGENTS.md` was declared conditionally and correctly **not** edited (documented GAP-4).
- `scripts/gate/**` is outside biome/typecheck — the recorded, pre-existing `build-binary.ts` pattern (INC-5). Not re-opened here.

### 1.5 Spec / plan compliance (summary)

All 15 ACs carry delivered evidence:

| AC | Evidence |
|---|---|
| AC-F1-1 | phase-4 measurement recorded (1 618 files, 13 754 pass, footer `target unset`, re-render `target = 0.1m`); renderer half TC-RENDER-001/002; run half TC-RUN-003 |
| AC-F1-2 | TC-RUN-003/004 (red keeps non-zero, table prints) |
| AC-F1-3 | TC-RUN-001 (stale seed truncated before child; canonical empty document observed) |
| AC-F1-4 | TC-RENDER-007 (9 malformed fixtures) + TC-RUN-006 (loud diagnostic, no table, code kept) |
| AC-F1-5 | TC-GWIRE-001..004; byte-identical aggregate; `script-surface` OK; 4 re-pins verified live |
| AC-F2-1 | TC-DECL-001/002/007/008 + live `affected` run |
| AC-F2-2 | TC-SELECT-001/002 (data-file suite runs in remainder) |
| AC-F2-3 | TC-SELECT-004/005 (five conditions, distinct reasons), TC-DECL-004/005/006, TC-RUN-005 (exit 2) |
| AC-F2-4 | TC-DECL-003 ("no test file affected") |
| AC-F2-5 | map↔rule consistency suite (15 entries, both directions) — see F-1 |
| AC-F3-1 | TC-RENDER-003 + re-render `target = 0.1m` |
| AC-F3-2 | TC-RENDER-008 + TC-RUN-003/004 |
| AC-F3-3 | renderer takes no exit decision; no hard failure |
| AC-F3-4 | TC-RENDER-004 (display-only, validated, non-persistent) |
| AC-F3-5 | TC-RENDER-003 unset arm + TC-RUN-008 (absent map / no `budgetMs`, one naming line, child code) |

Plan phases 1–4 each match their declared scope and TC ownership; no phase's declared file is missing and no undeclared delivery file exists.

---

## 2. Findings (all non-blocking)

### F-1 — low — map↔rule consistency test uses a hand-copied area set, not a derived one
**Location**: `tests/gate/affected-map-consistency.test.ts:24-60` (`EXPECTED_AREAS`, `RULE_TOKENS`)
**Why it matters**: The plan (phase-4, R11) states the consistency test "derives **BOTH** sides from their files, never from a third hand-copied list." The delivered test hard-codes both the expected area set and the per-area rule token, so it only proves the current map and current rule agree with a frozen list. A future rule row added without a map entry would **not** be caught (weakening RSK-6's drift guard), because neither side is enumerated from the rule text. AC-F2-5 is met for the current tree and the test is non-vacuous today.
**Remediation**: Derive the expected area set by parsing the rule's §Module-to-test rows (or add `expect(ruleRowCount).toBe(mapEntryCount)` plus a per-row token check) so a new documented area without a placement fails the suite.

### F-2 — low — `suites` map values are not validated against flag injection
**Location**: `scripts/gate/battery-durations.ts:827-834` (loadMap suites validation) → used as argv in `runAffected` step 2 (`~1245`)
**Why it matters**: `suites` entries are accepted as any non-empty string and then passed verbatim as positional argv to `bun test`. A value beginning with `-` (e.g. `--passWithNoTests`) would be injected as a **bypass flag**, not a path filter, contradicting spec §21 ("malformed entry fails open") and NFR-8 intent for the selective path. The gate path (`run`) never reads `suites`, and the map is committed/reviewed, so impact is limited.
**Remediation**: In `loadMap`, reject a suite entry that starts with `-` (or contains whitespace/control chars); alternatively pass `--` before positional suites to the child.

### F-3 — low — `--base` is interpolated into git args without option-termination
**Location**: `scripts/gate/battery-durations.ts:919-926` (`defaultGitReader`), `949`, `961` (`evaluateDeclaration`)
**Why it matters**: `git diff --name-only ${base}...HEAD` passes the user-supplied base with no guard against a leading `-`. A crafted `--base` such as `--output=/some/path` is parsed by git as an option rather than a revision (potentially writing a patch file). It is a local, developer-controlled tool and the normal path is read-only, so severity is low, but it is a genuine "no injection" gap.
**Remediation**: Reject a `base` that begins with `-` (or validate it against a ref-name pattern) before the git read.

### F-4 — low — `run` forwards `--changed`, so a direct `pnpm test --changed=<ref>` narrows the whole-tree run
**Location**: `scripts/gate/battery-durations.ts:474-480` (`forbiddenChildFlagOf`), `549-554`
**Why it matters**: `run` refuses the timing flags and `--passWithNoTests`/`--filter`/`--bail`, but `--changed` is forwarded, so a caller can narrow the "whole tree" run through the `test` entry. The aggregate `check` uses a bare `pnpm test`, so the gate/merge path is safe; this only affects a deliberate direct invocation and slightly contradicts the rule's "over the whole tree" wording for that case.
**Remediation**: Add `--changed` to the refused-flag list in `run` (narrowing is what `run-affected` is for), or document the intentional exception.

### F-5 — low — `test:affected:run` carries no build step (unverified; never executed)
**Location**: `package.json:16` (`test:affected:run`); only `pretest` (`package.json:26`) builds, and it applies to `test` only
**Why it matters**: Workspace packages resolve `@delivery-os/*` through `exports` → `./dist/...` (confirmed from `packages/core/package.json`), and `bun test` requires `dist`. The full `pnpm test` builds via `pretest`, but `pnpm test:affected:run` does not, so on a fresh worktree (no `dist`) the documented selective run would fail to resolve workspace packages. The selective run was never executed end-to-end (INC-6), so this is unverified rather than confirmed; once any build has produced `dist` it works. Confidence: medium.
**Remediation**: Add a `pretest:affected:run: "pnpm build"` hook (mirroring `pretest`), or have `run-affected` build first, or document the build prerequisite in the rule; execute `pnpm test:affected:run --base <ref>` once in a clean worktree to confirm.

### F-6 — info — three committed fixtures are unused
**Location**: `tests/fixtures/gate/timings/empty-files.json`, `tests/fixtures/gate/scripts/child-records-args.ts`, `tests/fixtures/gate/scripts/child-silent.ts`
**Why it matters**: No test references them (grep). The empty-`files` render path (header-only table) is therefore unexercised. Harmless, but stale.
**Remediation**: Add the intended cases (e.g. an empty-files render case) or remove the fixtures.

### F-7 — info — dead equal-length-ambiguous refusal + misnamed fixture
**Location**: `scripts/gate/battery-durations.ts:845-859`; `tests/fixtures/gate/maps/malformed-variants.ts` (`equalLengthAmbiguous`)
**Why it matters**: The equal-length-ambiguous branch is unreachable because the duplicate-prefix check (837-844) runs first (two distinct equal-length prefixes that both prefix-match one path must be equal). The `equalLengthAmbiguous` fixture uses different-length prefixes (`ab/` vs `ab/c`) and is unused. Defensive only; no behavioural effect. (Already recorded as delivery deviation 4.)
**Remediation**: Either drop the dead branch and the fixture, or add a true trigger and exercise it in a case.

### F-8 — info — TC-RUN-004 appears only inside the combined label
**Location**: `tests/gate/battery-durations-run.test.ts:220` — `describe("TC-RUN-003/004 ...")`
**Why it matters**: TC-RUN-004 (red child) is implemented and asserted, but its ID is not a standalone `TC-RUN-004` token, so a grep-based traceability check reports 37/38. Functionally covered.
**Remediation**: Split the describe into `TC-RUN-003` and `TC-RUN-004`, or add the explicit token in the red test title.

### F-9 — info — vacuous sub-assertion in the bounded-render case
**Location**: `tests/gate/battery-durations-render.test.ts:316-320`
**Why it matters**: "the renderer holds no child-runner seam and calls nothing" asserts a local `recorder.calls` that nothing mutates — trivially true. It adds no signal (the import/child-surface scans in `gate-wiring-invariants` already cover this). No AC is weakened.
**Remediation**: Remove the case, or make it assert a real property (e.g. that `renderTable` is a pure function returning byte-identical output twice).

---

## 3. Verdict

**PASS.** Every acceptance criterion has delivered evidence; the aggregate `check` string is byte-unchanged; `pretest` is unchanged; the four re-pins preserve their properties with no assertion deleted; `script-surface` and the static invariant checks are green; the map↔rule consistency suite passes against the delivered 15-entry map; and the live CLI (render and affected) behaves as specified. No critical or high finding exists. The findings above are hardening/cleanup items and one medium-confidence latent risk (F-5) arising from the intentionally unexecuted selective run; all can be addressed in a follow-up without re-deciding the TDR-0081 arms, the spec, or the plan.

**Next step**: `PROCEED` (optional remediation of F-2/F-3/F-5 before the quality-gate phase; F-1 as a maintainability follow-up).
