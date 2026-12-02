# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-424
Date: 2026-11-30
Pause Required: no

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## What Was Verified (not findings)

- Source ticket read via `gh issue view 424`: three required behaviours, two ACs, 1 707 s / 27.8 min baseline, `TMPDIR=$PWD/tmp/tmpdir`, PR to `main-tools`.
- `package.json`: `check` is the fourteen-step chain; `test` = `bun test`; `pretest` = `pnpm build`; `yaml` 2.9.1 is a root devDependency; the typecheck gap for `scripts/gate/**`/`tests/gate/**` is real (`pnpm -r typecheck && tsc -p tests/types/tsconfig.json`, whose include is `*.type-test.ts` only).
- Exactly four suites pin `scripts.test === "bun test"` (`privacy-ci-wiring`, `parity-gate-wiring`, `milestone-gate`, `merge-suite-discovery`); the three exact aggregate pins plus `capsule-ci-parity` are as the spec states.
- Bun 1.4.4 on this host lists `--changed=<val>`, `--timings=<val>`, and `--update-timings`.
- `.ai/rules/testing-strategy.md` §Module-to-test mapping (the delivered rule text) and `.ai/rules/README.md` (`.md`-only) are as the artifacts describe elsewhere, except where Finding F3 records a mismatch.
- No prior readiness-review records exist in this change folder; iteration 1 therefore has no duplicates to mark persistent.

## Findings

### F1 — [critical] spec_completeness / cross_artifact_consistency — spec §5.1 F-1, §6 Flow 1, §8.3 DM-2/DM-3/DM-5; plan phase 4 fixed order steps 1→2

**Gap.** The renderer's target column reads `budgetMs`, which by DEC-2/DM-3/DM-5 lives only in `scripts/gate/affected-tests.yaml`. The plan's deliberately fixed phase-4 order runs the change's only measurement — `TMPDIR=$PWD/tmp/tmpdir pnpm test`, the rewired `test` entry — **before** that data file is created (phase 3 explicitly does not create it; phase 2 rewires `test` and forbids running it). Neither the spec nor the test plan defines what `run`/`render` does when the map/budget is absent. Two outcomes are both unspecified and both bad:

- If the tool applies DM-3's map-side fail-open/refusal to the run path, the measurement is red, no honest table is produced, no median can be derived, DEC-4 forbids inventing a `budgetMs`, and TC-GMAP-002 requires a positive integer — delivery deadlocks at phase 4.
- If the tool silently omits the target, DM-2's table contract and AC-F3-1's declared target behavior are undefined and untested on the exact path the plan mandates.

**Why it blocks.** The sole source of `budgetMs` is a run the plan schedules before the file that holds `budgetMs` exists. There is no stated behavior that makes the phase-4 measurement executable, so the budget-seeding arm (the settled, accepted sequencing) cannot be carried out as specified.

**Owning artifact phase:** specification.
**Suggested fix:** State the budget resolution for `run` and `render` explicitly: whether they require the declared map, and — since the settled order measures before the map exists — that an absent/empty map renders with an explicit "target unset" target column and a one-line note (while the declaration/selection keep the five fail-open arms). Add the matching AC/DoD line. If instead the spec requires a budget to render, it must change the settled arm (e.g. allow a clearly-marked seed value before measurement), because DEC-4/§18 currently forbid a fabricated number; the plan order must then follow.

### F2 — [major] test_traceability-adjacent / plan_coverage — test plan TC-RUN-003, TC-RUN-004, §7.1 seams

**Gap.** Both wrapper cases assert the printed table contains "the target footer", but neither declares where the budget comes from: the `RunOptions.loadMap` seam is described only for the declaration cases, and TC-RUN-003/004 preconditions supply a child seam and a timing fixture only. No case covers `run`/`render` with an absent, empty, or invalid map/budget — which is exactly the state the phase-4 measurement executes in (F1).

**Why it blocks.** The wrapper behaviour the change depends on (rendering a table whose target column is sourced from the declared data file, and rendering when it is absent) is not proven, and the case that asserts a target footer cannot be implemented from its own preconditions.

**Owning artifact phase:** test_planning.
**Suggested fix:** Inject `loadMap` (returning the declared budget) in TC-RUN-003/004 and assert the exact target column; add an arm/case for `run`/`render` with an absent map/budget that pins the behaviour F1 defines; keep the no-map declaration/selection arms as they are.

### F3 — [major] cross_artifact_consistency / ac_quality / plan_doc_update_coverage — spec §17 AC-F2-5 and §22; test plan TC-GMAP-001 step 2 and §1.1; plan phase 4 rule-edit bullets

**Gap.** AC-F2-5 requires that "every documented module area in the rule's table (including … and the root workspace configs) has a matching placement", and TC-GMAP-001 step 2 requires that "the rule's §Module-to-test mapping documents every expected area", listing `.github/workflows/` → `tests/checks`. The delivered `.ai/rules/testing-strategy.md` §Module-to-test mapping has **no** root-workspace-config rows (it names `package.json`/`tsconfig*`/`biome.json`/`bunfig.toml` nowhere), and it maps workflows to `bun run scripts/checks/ci-*.ts`, not `tests/checks`. The plan's phase-4 rule edit adds only the `scripts/gate/**` row plus prose; it does not add root-config rows or a `tests/checks` workflow mapping. TC-GMAP-001 (critical, and the non-vacuity control) is therefore red as written against the delivered rule, or must be implemented as a loose text grep that does not verify the mapping.

**Why it blocks.** A critical acceptance criterion and its case assert a property of the delivered rule that is false, and the plan's documentation-update list does not include the edit that would make it true; the last delivery phase cannot leave the tree gate-ready without deviating from the plan.

**Owning artifact phase:** specification.
**Suggested fix:** Either narrow AC-F2-5 to the areas the rule actually enumerates and adjust TC-GMAP-001, or make the rule reconciliation an explicit requirement that the rule gains root-workspace-config mapping rows (and, if the test insists, a `tests/checks` workflow mapping) — then carry that into the plan's doc-update list. Resolve the "root configs vs. exact five files" scope in the same edit.

### F4 — [major] delivery_planning — plan phase 4 fixed order steps 4 and 5

**Gap.** Step 4 says "ADD the two new test files and make them green"; step 5 says "RECONCILE the rule". The phase-4 test `tests/gate/affected-map-consistency.test.ts` asserts that the rule names `scripts/gate/affected-tests.yaml`/the scratch file and carries the `scripts/gate/**` row (TC-GMAP-001 step 7) — all of which step 5 provides. As ordered, step 4 cannot be green before step 5.

**Why it blocks.** The "fixed order" the plan says makes the tree gate-ready is internally inconsistent; a coder following it either runs a red step or silently reorders the plan's declared sequence.

**Owning artifact phase:** delivery_planning.
**Suggested fix:** Move the rule reconciliation ahead of "make them green", or scope step 4's green criterion to exclude the rule-dependent assertions and say when they become green.

### F5 — [major] test_planning — test plan TC-GWIRE-003 step 6

**Gap.** Step 6 requires asserting that "each re-pin's diff is limited to the script value, the property wording, and the assertions the tool invocation forces". That is a comparison to the pre-change file (a base diff), or a hardcoded copy of the old content. `.ai/rules/testing-strategy.md` §Invariant-test authoring says permanent suites "must never assert a diff against a moving base branch", and permanent suites assert tree/HEAD properties. As written the step is either unimplementable as a permanent test or violates the rule; a hardcoded golden of the old suite is a change-specific assertion, not a tree invariant.

**Why it blocks.** The case is expected to run in `pnpm check` forever; a step that cannot be expressed as a tree invariant will either fail after merge or be silently dropped/weakened, which is what the case exists to prevent.

**Owning artifact phase:** test_planning.
**Suggested fix:** Delete step 6 and keep it as review scope (the review already inspects the diff), or restate it as a tree invariant limited to current content (each preserved property present, no forbidden token, every script value equal to the tool invocation) — which steps 1–5 already do.

### F6 — [major] cross_artifact_consistency — test plan TC-GMAP-001 step 3, TC-DECL-008 precondition/step 7; plan phase 4 step 2 ("NO `tests/` entry")

**Gap.** TC-GMAP-001 step 3 asserts "the map carries no `tests/` prefix"; TC-DECL-008's precondition says the fixture map "has no `tests/` prefix entry at all"; the plan says "NO `tests/` entry". But Appendix A and the required `maps/valid.yaml` both contain `prefix: "tests/conformance/"` (required by AC-F2-5), which is a `tests/`-prefixed entry. A literal implementation (`prefixes.some(p => p.startsWith("tests/"))`) rejects the correct map, and the fixture that claims to mirror Appendix A contradicts its own precondition.

**Why it blocks.** The central non-vacuity control (TC-GMAP-001) and TC-DECL-008 can be red against the correct, Appendix-A map; the intended rule ("no bare `tests/` entry that would place arbitrary test files") is not what is written.

**Owning artifact phase:** test_planning.
**Suggested fix:** Restate throughout as "no bare `tests/` entry; `tests/conformance/` is the only test-area prefix, and `tests/fixtures/**` is the sole unplaced test-area exception; self-selection covers changed `*.test.ts` files", and assert exactly that.

### F7 — [major] test_planning — test plan TC-DECL-002 steps 5 and 6, fixture `maps/precedence.yaml`

**Gap.** (a) Step 5 requires a path matched by two equal-length prefixes so the lexicographic tie-break decides. Under the placement rule ("path equals `prefix` or starts with `prefix + "/"`"), two distinct equal-length prefixes cannot both match one path (if both match, the first `|prefix|` characters are identical, so the prefixes are equal; duplicates are forbidden by TC-GMAP-002 step 5). The tie arm is unconstructible and the "two equal-length tie prefixes" fixture cannot exercise it. (b) Step 6 says "the resolved suites array order follows the map's entry order", which contradicts the resolver contract "suites (sorted, deduped)" (§7.1) and TC-DECL-001 step 2 ("sorted, deduplicated set").

**Why it blocks.** A critical case contains one unsatisfiable step and one step that contradicts the contract it is supposed to pin; the coder must either implement a meaningless assertion or leave the case red.

**Owning artifact phase:** test_planning.
**Suggested fix:** Drop the tie arm and the tie fixture (and, if kept, drop the dead lexicographic tie rule from DM-3), or define a reachable tie scenario; make step 6 assert deduplication only, and assert sorted output where the printed contract says sorted.

### F8 — [minor] spec_completeness — spec §2.1 evidence note, Appendix E SF-2, document history

**Gap.** SF-2 says "The ticket's depth-1-clone sentence names `new-code-mapping`". The ticket body (verified via `gh issue view 424`) says `new-code-naming`. The "typo" correction is itself factually wrong.

**Why it does not block now:** the spec introduces no check of the former name and the scope is unaffected; but the evidence note misstates the source ticket and should not ship as a correction.
**Owning artifact phase:** specification.
**Suggested fix:** Remove SF-2 or restate it as "the ticket already names `new-code-naming`; no change is needed".

### F9 — [minor] ac_quality — spec §17 AC-F2-1, §5.1 AC-2 reading

**Gap.** AC-F2-1's precondition is "when the lane runs the declaration command **before starting work**", but the declaration derives from `git diff <base>` plus the working tree, so on a clean branch before work starts the diff is empty. TDR-0081 C-2 correctly says "before any test executes"; the plan's only hand-run declaration is phase 4, after phases 1–3.

**Why it does not block now:** the intended reading (before tests run) is documented and TDR-backed; only AC-F2-1's wording is contradictory.
**Owning artifact phase:** specification.
**Suggested fix:** Reword AC-F2-1 to "before running tests, with the change present" (or equivalent) and align the demonstration point.

### F10 — [minor] plan_coverage — plan phase 1 and phase 4 AC ownership

**Gap.** AC-F1-1's run-level half ("one battery run prints the per-file table with the ten slowest") is not claimed by any phase: phase 1 claims only "the renderer half", phase 2 the wrapper, phase 4 the delivered target. The evidence comes from the phase-4 measurement and the phase-9 gate, but no phase declares AC-F1-1.

**Owning artifact phase:** delivery_planning.
**Suggested fix:** Add AC-F1-1 (run-level half) to phase 4's AC ownership alongside the delivered target, or to phase 2 where the rewired `test` first prints a table.

### F11 — [nit] specification — test plan §8.3 Q3/Q4, TC-SELECT-004 step 3, TC-RUN-005 step 1

**Gap.** The "nothing selected" exit code and the pre-spawn failure exit code are deliberately left to the implementation ("the case pins whichever the implementation declares"). A case that pins whatever the implementation does does not verify a contract.

**Owning artifact phase:** specification.
**Suggested fix:** Declare the exit behaviour in the spec (recommended: `0` with the explicit "nothing selected" sentence; a documented non-zero pre-spawn code), and have the cases pin those values.

## Blocking Set and Routing

Blocking (must be resolved before delivery): **F1 (critical)**, **F2, F3, F4, F5, F6, F7 (major)**.
Non-blocking advisories: F8, F9, F10, F11.

Reopen: `specification` (F1, F3, F8, F9, F11), `test_planning` (F2, F5, F6, F7), `delivery_planning` (F4, F10). Do not reopen `delivery`.

No human input is required to resolve these; Pause Required is **no**. The TDR-0081 record remains `Proposed` and is accepted by the human at PR review per its own governance section — that is not a DoR pause condition. No new decision record is proposed by this review.
