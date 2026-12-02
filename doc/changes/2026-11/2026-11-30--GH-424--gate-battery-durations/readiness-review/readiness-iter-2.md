# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-424
Date: 2026-11-30
Pause Required: no

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## What Was Verified (not findings)

- Ticket re-read via `gh issue view 424`: three required behaviours, two acceptance criteria, the 1 707 s / 27.8-min baseline, `TMPDIR=$PWD/tmp/tmpdir`, PR to `main-tools`; the ticket text names `new-code-naming` (matching the v1.3 correction, so F8 is closed).
- `package.json`: `test` = `bun test`, `pretest` = `pnpm build`, `check` = the fourteen-step chain; `yaml` 2.9.1 is an existing root devDependency.
- Exactly four suites pin `scripts.test` (`privacy-ci-wiring` 246, `parity-gate-wiring` 217, `milestone-gate` 112, `merge-suite-discovery` 121); the three exact aggregate pins (`ci-checks`, `AGGREGATE`, `PINNED_CHECK`) and `capsule-ci-parity`'s three assertions exist as the artifacts state; `build-artifact-entry` pins `pretest`.
- `.ai/rules/README.md` admits `.md` only; `.ai/rules/testing-strategy.md` §Module-to-test mapping has no root-workspace-config rows and maps workflows to the CI check scripts, so the F3 diagnosis was correct and the plan's step-3 rule edit is the right remedy.
- TDR-0081 exists with status `Proposed`; its `doc/decisions/00-index.md` row is committed at `fc7731d7d`. Note: the TDR file itself is **tracked** (landed at `a48f9ff26`) - see R5.
- `bun run scripts/checks/privacy-literals.ts`: 5 637 files, 0 violations (INC-7 holds).
- `script-surface.ts`: five named checks, aggregate order, bypass list, `ALTERNATE_AGGREGATES` as described; new script names are permitted.
- The `tests/gate` layer is permitted: `bunfig.toml` `root = "."` with only `tmp/**`, `node_modules/**`, `**/dist/**` ignored; no check enumerates `tests/*` layer names; `new-code-naming` sweeps `tests/**` (not `scripts/gate/**`).
- Every suite path Appendix A names exists (`tests/structure`, `tests/behaviour`, `tests/boundaries`, `tests/conformance`, `tests/checks`, `tests/structure/conformance-coverage.test.ts`, `tests/checks/conformance-workflow.test.ts`).
- `chg-GH-424-plan.yaml` parses; schema shape (ids, kinds, scope, interactions, `doneArtifacts`) is consistent with `delivery.plan.v1`; `tier.phases` matches the repo's convention of the plan's own phase set.
- Prior readiness records: only `readiness-iter-1.md`; nothing to mark persistent beyond the items below.

## Iteration-1 Disposition

- **F1 (critical) - resolved.** Spec v1.3 F-1/DM-2/DM-5/NFR-6 and the new AC-F3-5 define the map-free render path (`target unset`, one naming line, no partial table, child's exit preserved); the plan states it in phase 2 and phase 4 step 1/step 4; TC-RUN-008 pins it. The phase-4 measurement is executable as specified.
- **F2 (major) - resolved, but its fix introduced R1.** `loadMap` is injected in TC-RUN-003/004 with a declared budget, TC-RUN-008 covers absent map and absent `budgetMs`, and `resolveTargetBudget` is a declared seam. TC-RUN-008, however, needs a fixture owned by a later phase (R1).
- **F3 (major) - resolved.** AC-F2-5 now requires the rule's root-config rows and the check/CI-to-`bun test` translation; plan phase 4 step 3 lists them; TC-GMAP-001 step 2 asserts them against the post-edit rule.
- **F4 (major) - resolved.** Phase 4 is measure -> write -> reconcile rule -> re-render -> add/green suites -> declare; the consistency test is authored only after the rule edit it asserts.
- **F5 (major) - resolved.** TC-GWIRE-003 step 6 is a current-tree invariant; the re-pin diff is review scope.
- **F6 (major) - resolved.** Every statement now reads "no bare `tests/` entry; `tests/conformance/` is the only test-area prefix; no `tests/fixtures/` entry; self-selection covers changed `*.test.ts`" (TC-GMAP-001/002, TC-DECL-008, fixtures).
- **F7 (major) - resolved.** The equal-length tie arm and fixture prefixes are retired; TC-DECL-002 asserts sorted/deduped output and entry-order independence; duplicate/equal-length prefixes are a loader refusal.
- **F8 (minor) - resolved.** The false ticket-typo finding is gone; Appendix E SF-2 is now the wiring choice.
- **F9 (minor) - resolved.** AC-F2-1 reads "before running any test, with the change present"; the traces follow.
- **F10 (minor) - resolved.** Phase 4 owns AC-F1-1's run-level half; phase 2 explicitly disclaims it.
- **F11 (nit) - resolved for the two named codes** (`0` both-empty, `2` pre-spawn; pinned by TC-SELECT-004 step 3 and TC-RUN-005 step 1). A third, declaration-path exit remains deferred (R7).

## Findings

### R1 - [major] cross_artifact_consistency / plan_coverage - plan phase 2 `scope.folders` and completion vs test plan TC-RUN-008 / §6.1 / §7

**Gap.** TC-RUN-008 (added by the F2 remediation) is owned by plan phase 2 ("TC ownership: ... and TC-RUN-008", plan phase 2) and is part of `tests/gate/battery-durations-run.test.ts`, whose phase-2 completion is "the wrapper suite is green". Its Arm B precondition and target layer are `tests/fixtures/gate/maps/no-budget.yaml` (test plan lines 660, 667, 1354). Phase 2 declares only `tests/fixtures/gate/scripts`; `tests/fixtures/gate/maps` is declared by **phase 3**. Phase 2 therefore cannot be green inside its declared scope: the only `tests/fixtures/gate/maps` fixture is created a phase later.

**Why it blocks.** The plan's own declaration discipline (each file declared by exactly one phase; the commit primitive stages declared scope) and escalation trigger 4 ("a local commit is green and a fresh checkout red") are violated whichever way the coder goes: creating the fixture in phase 2 is unstaged drift that only lands with phase 3, while implementing Arm B from an inline map literal contradicts the test plan's declared target location and leaves the §6.1 `maps/no-budget.yaml` row a phantom file. The phase cannot close as written, and this is the same class of defect as iteration-1 F4.

**Suggested remediation target phase:** delivery_planning.
**Suggested fix:** Add `tests/fixtures/gate/maps/no-budget.yaml` (or the folder, with phase 3 stated as owning the remaining maps) to phase 2's declared scope; alternatively, define Arm B in the test plan as an inline map literal and delete the fixture row, updating §6.1 and §7 together.

### R2 - [minor] cross_artifact_consistency - plan phase 1 comment vs test plan TC-RENDER-003

**Gap.** Phase 1 claims "TC-RENDER-003 (including the `target unset` arm spec v1.3 F-1 defines for a missing budget)". Test plan TC-RENDER-003 has no unset arm (its preconditions supply a budget); the only case that renders `target unset` is TC-RUN-008 (phase 2). Phase 1's completion criteria do not claim AC-F3-5 evidence, so coverage still exists, but the two artifacts disagree about where the renderer's unset branch is proven.

**Suggested remediation target phase:** test_planning (add a pure unset-render arm to TC-RENDER-003) or delivery_planning (drop the phase-1 claim).
**Suggested fix:** One of the two edits above, so a coder is not asked to invent a case arm.

### R3 - [minor] cross_artifact_consistency - spec §18 "Delivery order" vs plan phases

**Gap.** Spec §18 still lists "the data file, declaration, and union selector" together and "then the budget/override" after it, while the plan puts the declaration/selector in phase 3 with **no** data file, the data file plus budget in phase 4, and the `--budget` override in phase 1. The paragraph immediately after the list describes the plan's phase-4 order, so §18 contradicts itself in miniature.

**Suggested remediation target phase:** specification.
**Suggested fix:** Restate the §18 list as the plan's four phases (renderer -> wrapper/re-pins -> declaration/selector -> map+budget+rule+wiring), or label it indicative and point at the plan.

### R4 - [minor] ac_quality - spec AC-F3-1 vs DM-2 vs Appendix C vs test plan TC-RUN-003/TC-RENDER-001

**Gap.** AC-F3-1 says the target column "show[s] the budget in minutes"; DM-2 describes the fourth column as "target status"; Appendix C renders per-row `over`/`ok` with the budget in a footer; TC-RENDER-001 asserts the fourth column is "target status"; TC-RUN-003 asserts the "target column reading exactly the declared budget in minutes (the `5.0m` form)". The rendered target cell/footer shape is not pinned, so the two cases can disagree about where `5.0m` appears.

**Suggested remediation target phase:** specification.
**Suggested fix:** Pin the rendered shape (column status plus footer budget, or a combined cell) in DM-2/Appendix C and align TC-RUN-003's assertion wording.

### R5 - [minor] decision_capture / cross_artifact_consistency - plan phase 1 header and scope, spec §7.1, DoD bullet 14

**Gap.** The plan states TDR-0081 "is UNTRACKED at plan time" and assigns committing it to phase 1; spec §7.1 says the same; DoD bullet 14 requires "the untracked TDR-0081 file is committed as decision scope". The file is already tracked (landed at `a48f9ff26`), so this step is a no-op and the evidence line is vacuous. The index-row verification (present, `Proposed`) is correct and remains useful.

**Suggested remediation target phase:** specification (and delivery_planning for the phase-1 wording).
**Suggested fix:** Restate as "verify TDR-0081 is tracked and its index row is present with status `Proposed`", and drop the "commit the untracked file" assignment; remove it from phase-1 scope or note it as already landed.

### R6 - [minor] test_traceability - test plan §2, §3.1 settlement trace, §5.1 TC-RUN-008 row

**Gap.** Three stale references predate AC-F3-5: §2 says the spec's §17 holds "AC-F1-1..AC-F3-4"; the D4 settlement row maps to "AC-F3-1..AC-F3-4"; and the TC-RUN-008 index row omits AC-F3-5 although §3.1 maps AC-F3-5 to it. No AC is uncovered, but the one-way traces are inconsistent.

**Suggested remediation target phase:** test_planning.
**Suggested fix:** Update the three ranges/rows to include AC-F3-5.

### R7 - [minor] ac_quality - test plan TC-DECL-006 step 4 and TC-DECL-004 step 4

**Gap.** Both leave the declaration command's fail-open exit code to "the tool's documented contract" / "distinguish ... the exit code", which is the F11 pattern: a case that pins whatever the implementation does does not verify a contract. The two codes F11 named are now pinned, but the `affected` command's unplaced-map/unresolvable-base exit is still undeclared in spec DM-4 and AC-F2-3.

**Suggested remediation target phase:** specification (declare the code), then test_planning (pin it).
**Suggested fix:** Declare the declaration command's fail-open exit (e.g., `0` with the announced reason, or a distinct non-zero) and pin it in both cases.

### R8 - [minor] test_traceability - test plan TC-GWIRE-003 step 4 and §7.1

**Gap.** Step 4 requires "comparing the set of property names asserted (not literal strings)", but §7.1 requires no export or seam from the four delivered suites that would expose property names. As written the case can only degrade to a source-text scan; without a stated mechanism the step risks being unimplementable or silently loose in a critical case.

**Suggested remediation target phase:** test_planning.
**Suggested fix:** Restate step 4 as a text-marker tree invariant (as step 6 already is), or add the export requirement to §7.1 and the phase-2 scope.

### R9 - [nit] test_traceability - plan/test plan seam strategy vs the real CLI

**Gap.** No case exercises the real CLI's argument wiring: TC-RUN-002 proves the wrapper's arguments at the injected seam, and §7.1 states the CLI is "exercised end-to-end only by the phase-4 measurement run and the phase-9 gate". A CLI-side narrowing (wrong child args, an accidental flag) would pass every case; the real runs are evidence, not assertions.

**Suggested remediation target phase:** test_planning (optional CLI-seam case) or delivery_planning (record the accepted evidence-only posture).
**Suggested fix:** Accept explicitly in the plan's declared gaps, or add one case that builds the production child argument vector without spawning.

### R10 - [nit] spec_completeness - spec Appendix A `budgetMs: 300000`

**Gap.** Appendix A is called "authoritative sketch" and carries `budgetMs: 300000`, while §18/DEC-4 say no fabricated value is pinned and the plan calls that number illustrative. The comment mitigates it, but a coder can read the appendix as the value to ship.

**Suggested remediation target phase:** specification.
**Suggested fix:** Label the literal explicitly illustrative (or replace it with `<measured median, next 5 s>`), keeping the derivation.

### R11 - [nit] delivery_planning - plan phase 4 step 2 wording

**Gap.** Step 2 says the entries "are the COMPLETE Appendix A map, row by row from the rule", but the rule only gains the root-config and `scripts/gate/**` rows in step 3. The map is derived from Appendix A and the rule is then reconciled to it.

**Suggested remediation target phase:** delivery_planning.
**Suggested fix:** Say the map is taken from Appendix A and step 3 reconciles the rule to it.

## Blocking Set and Routing

Blocking (must be resolved before delivery): **R1 (major)**.

Reopen: `delivery_planning` (R1). Non-blocking advisories: R2, R3, R4, R5, R6, R7, R8, R9, R10, R11, and may be resolved in their named artifact phases (`specification`, `test_planning`, `delivery_planning`) at the PM's discretion. Do not reopen `delivery`.

No human input is required; Pause Required is **no**. TDR-0081 remains `Proposed` and is accepted by the human at PR review per its own governance section, which is not a DoR pause condition. No new decision record is proposed.

## Note on Severity

This review is deliberately adversarial: the revision is materially stronger than v1.2, and F1, F3, F4, F5, F6, F7 are genuinely closed. The verdict is NOT_READY on the single blocking item (R1) because the plan's phase-2 completion criterion cannot be met inside its own declared scope, and the plan's declaration-discipline escalation trigger forbids the two deviations that would otherwise work around it. Fixing R1 is a one-line scope change; the remaining findings can be folded into the same revision pass.
