# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-424
Date: 2026-12-01
Pause Required: no

**Iteration budget exhausted.** This is iteration 3 of the maximum 3. The gate has no further
automatic iteration: the blocking findings below need one owner-authored fix pass across the
three artifacts before delivery may start, and then a human decision on whether to accept the
result without a fourth automatic pass.

**Single most important remaining defect (for the human):** the rendered **target cell** has two
incompatible shapes in the artifact set. The plan (phase 1 and phase 2, and its own iteration-2
resolution note) says the *per-row target column* carries the budget, or `target unset` **on every
row**; the test plan (TC-RENDER-001 step 3, TC-RENDER-003 steps 3 and 7, TC-RUN-003 step 2,
TC-RUN-008 step 1) says the per-row column carries **only `over`/`ok`**, the budget lives in the
**footer**, and `target unset` appears **once, in the footer, never per row**, with "no per-row
repetition of `target unset`" asserted explicitly. Phase 1's completion criterion is "the renderer
suite is green"; that suite cannot be green against phase 1's own description.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Iteration-2 Disposition (R1–R11)

Verified against the current artifacts. All eleven are substantively resolved; two leave a
residual that is recorded as a new non-blocking finding rather than a re-opened R item.

| ID | Status | Evidence |
|---|---|---|
| R1 (was blocking) | **Resolved** | plan phase 2 `scope.folders` now declares `tests/fixtures/gate/maps` (plan L610-612) and creates `no-budget.yaml` (L580-587); phase 3 declares the same folder for the remaining maps (L700-707, L724-727); the declaration-discipline block records the one folder declared twice (L66-75). Test plan §6.1 L1358 and §7 L1388 state the same phase-2 ownership, so TC-RUN-008 Arm B is green inside phase 2's own declared scope. No other path is declared twice (checked exhaustively across all four phases). `jaiship plan validate GH-424` → `verdict=valid`. |
| R2 | **Resolved** | TC-RENDER-003 gains steps 7-8 (test plan L315-316) and is mapped to AC-F3-5 in §5.1 L191; plan phase 1 now names those steps and disclaims the wrapper half (L383-389). Residual wording is N1 below, not a re-open of R2's "no arm the test plan does not carry". |
| R3 | **Resolved** | spec §18 L403 restates the delivery order as the plan's four phases (renderer/`--budget` → wrapper/re-pins → declaration/resolver/selector → map+budget+rule+wiring) and explicitly places the data file in phase 4. |
| R4 | **Resolved for the declared-budget case only** | DM-2 L247, AC-F3-1 L373 and Appendix C L544 now pin per-row `over`/`ok` + footer budget; TC-RENDER-001 L250, TC-RENDER-003 L309-311, TC-RUN-003 L542 and TC-RUN-008 L675 agree. The **unset** case was left unaligned — that is N1/N2. |
| R5 | **Resolved** | spec §7.1 L210, §16 L355, §18 L402, §22 L438, DoD bullet 14 L590; plan header L80-83 and phase 1 L450-456. "Already tracked at `a48f9ff26`, verify only, no re-land" — the vacuous evidence line is gone. Confirmed: the TDR file is in git. |
| R6 | **Resolved** | §2 reference range now ends AC-F3-5 (L64), the D4 settlement row maps AC-F3-1..AC-F3-5 (L123), and the TC-RUN-008 index row carries AC-F3-5 (L204). |
| R7 | **Resolved** | spec DM-4 L249 + AC-F2-3 L370 and Flow 2 L161: `0` for a declaration or a fail-open announcement, `2` only for a malformed invocation; pinned by TC-DECL-004 step 4 (L799) and TC-DECL-006 steps 4-5 (L853-854). |
| R8 | **Resolved structurally** | test plan §7.1 L1419 lists `REPIN_PROPERTIES` as a **test-owned** constant (not an implementation seam); TC-GWIRE-003 step 4 (L1223) declares the identifiers in `tests/gate/gate-wiring-invariants.test.ts` and checks marker + asserting call. See N6 for the residual "marker" looseness. |
| R9 | **Resolved (accepted posture)** | plan phase-4 step 6 L816-824 states the evidence-only CLI posture; test plan §8.3 L1590 and TP-R12 L1524 record it. |
| R10 | **Resolved** | Appendix A L468 now reads `budgetMs: <measured at phase 4>` with no pinned number; §18 L407 no longer contradicts DEC-4 except as recorded in N5. |
| R11 | **Resolved** | plan phase-4 step 2 L784-788 says the map is taken from Appendix A INCLUDING the root-config rows this change adds and that step 3 reconciles the rule to it; step 3 L803-807 and step 5 L812-815 say the same. |

## Findings

### N1 — [major] cross_artifact_consistency / cross-artifact → plan phases 1-2 and the v1.3 revision log vs test plan TC-RENDER-001/003 and TC-RUN-003/008

**Gap.** The plan describes the rendered target cell two ways that the test plan forbids:

- plan phase 1, `renderTable` (plan L414-419): "with a declared budget **the target column reads
  `budgetMs`** and `raw > budget` marks `over` strictly; with NO budget supplied it returns the
  unset target and **renders the column as exactly `target unset` on every row**".
- plan phase 2, `run` (plan L524-528): "**the target column reads the declared `budgetMs`** when
  the map is present and reads exactly `target unset` when the map is absent …".
- plan v1.3 revision log, R2 note (plan L293-296): "the **target column reads exactly `target
  unset` on every row**".

Against the test plan:

- TC-RENDER-003 step 3 (L311): the footer reads the budget; "**assert the per-row column carries
  only `over`/`ok` and never a minutes value**".
- TC-RENDER-003 step 7 (L315): `target unset` appears "in place of the **footer budget** (one
  occurrence, not per row) … and **no per-row repetition of `target unset`**".
- TC-RENDER-001 step 3 (L250) and TC-RUN-003 step 2 (L542): four columns of which the fourth is
  `over`/`ok`, plus a footer `target = 5.0m`.
- TC-RUN-008 step 1 (L675): "the **footer** target reads exactly `target unset` once (in place of
  the budget line)".

**Why it blocks.** Phase 1's completion criterion is "the renderer suite is green" and phase 2's is
"the wrapper suite is green". A coder implementing the plan's renderer (`target` per row) produces
output that fails TC-RENDER-001 step 3, TC-RENDER-003 step 3 and TC-RENDER-003 step 7; a coder
implementing the test plan produces output the plan's phase text does not describe. Either way a
phase cannot close inside its own declared scope without silently overriding one artifact — the
same class as iteration-2 R1 and iteration-1 F4. This is not the resolved half of R4: R4 pinned
only the declared-budget shape, and its own remediation note in the plan (L293-296) restates the
unset shape as per-row, which the test plan explicitly refuses.

**Owning artifact phase:** delivery_planning.
**Suggested fix:** In phase 1 and phase 2 (and the R2 note), restate the renderer contract as one
shape: per-row target status `over`/`ok` only; the budget in the footer as `target = 5.0m`; when
unresolved, the footer reads exactly `target unset` once and no row is marked — delete every
"target column reads `budgetMs` / `target unset` on every row" phrase.

### N2 — [major] ac_quality / spec_completeness → spec AC-F3-5, DM-5, NFR-6, §5.1 F-1, Flow 5, DoD bullet 1 vs DM-2 and Appendix C

**Gap.** Within the same specification the unset-target state still has two shapes. DM-2 (L247) and
Appendix C (L544) — both revised by v1.4 — place `target unset` "in place of the footer budget". But
AC-F3-5 (L377) says "**its target column reads exactly `target unset`**", and the same "target
column reads `target unset`" formulation survives in DM-5 (L250, which even cites DM-2), NFR-6
(L278), §5.1 F-1 (L128), Flow 5 (L192) and DoD bullet 1 (L577).

**Why it blocks.** AC-F3-5 is the acceptance criterion a phase is judged against, and the document
defines "target column" as the per-row `over`/`ok` column (DM-2). As written, the AC's "target
column reads `target unset`" is the per-row shape the test plan forbids, so the criterion has two
readings and one of them is untestable-by-design. This is the residual of R4, not a re-open.

**Owning artifact phase:** specification.
**Suggested fix:** Rewrite AC-F3-5 and every "target column reads `target unset`" instance to "the
table footer reads exactly `target unset` (one occurrence) and no row is marked", matching DM-2 and
Appendix C; optionally tighten AC-F3-1's "(or its footer)" to "footer".

### N3 — [major] test_traceability / implementability → test plan §7.1 `renderTable` seam vs TC-RENDER-003 steps 7-8 and TC-RENDER-008

**Gap.** §7.1 declares the renderer's shape as
`renderTable(input: { timing: TimingDocument; budgetMs: number; compare?: … })` — `budgetMs` is
**required** — and says it returns the rendered string plus rows "**and no exit decision**"
(L1410). Two cases require the opposite: TC-RENDER-003 steps 7-8 render with **no declared budget**
(a required `number` argument cannot express the unset record `resolveTargetBudget` returns), and
TC-RENDER-008 steps 1-3 assert "**the planned exit code**" produced by the renderer and that "the
only exit input is the child's code" — which requires the renderer to carry an exit plan, the same
thing the plan phase 1 requires at plan L424-426.

**Why it blocks.** §7.1 states "Names are proposals; **the shape is the requirement**". A coder
following the declared shape cannot implement TC-RENDER-003 steps 7-8 or TC-RENDER-008 as written,
and would have to depart from the test plan's own seam contract in a phase whose completion is
"the renderer suite is green".

**Owning artifact phase:** test_planning.
**Suggested fix:** Widen the declared shape to `{ timing; target: { status: "declared"; budgetMs }
| { status: "unset"; dataFile; field }; compare?: … }` (or `budgetMs?: number`) and replace "and no
exit decision" with "returns the rows, the rendered string, and the planned exit code it was given
(the child's code or a refusal's non-zero plan); it never derives an exit code from a duration".

### N4 — [minor] cross_artifact_consistency → plan phase 3 vs TC-DECL-008 step 7

**Gap.** Plan phase 3 states TC-DECL-008 step 7 is "phase 4's, because it reads the real data file"
(plan L631-634), but TC-DECL-008's declared location is `tests/gate/affected-declaration.test.ts`
(a phase-3 file, not in phase 4's scope). Phase 4's own file description does carry the equivalent
assertion in `tests/gate/affected-map-consistency.test.ts` (plan L869-871), so no file is
undeclared — but the case's step 7 is executed outside the case's declared layer.

**Owning artifact phase:** test_planning (or delivery_planning).
**Suggested fix:** State in TC-DECL-008 step 7 that the assertion is implemented in
`tests/gate/affected-map-consistency.test.ts` (phase 4) and cross-referenced to TC-GMAP-001 step 3,
or drop the step and let TC-GMAP-001 own it.

### N5 — [minor] spec_completeness → spec §18 last bullet

**Gap.** §18 (L407): "If the first full run's per-file table is unavailable for any reason, the
budget ships at the declared derivation's fallback (**the measured median**)". If the table is
unavailable there is no measured median, so the named fallback cannot exist; the sentence also
contradicts "no fabricated number ships" in the same bullet. The plan's escalation trigger 10
(L354) and the test plan §7.3 (L1474) state the correct behaviour (stop, record the honest gap, no
number).

**Owning artifact phase:** specification.
**Suggested fix:** Replace with "if the measurement cannot produce a timing file or a median, the
phase stops, records the honest gap and a retune follow-up, and ships no `budgetMs`".

### N6 — [nit] test_traceability → test plan TC-GWIRE-003 step 4

**Gap.** Step 4 requires each preserved property's "marker" in the named suite's source plus "an
asserting call that binds it", but the marker per identifier is never defined, so the check can
degrade to a substring scan that a renamed-but-live property passes or a live property with a
different comment fails. The asserting-call half is the real guard and is well defined.

**Owning artifact phase:** test_planning.
**Suggested fix:** Give each identifier one exact marker (for example, the `expect(...)` subject
expression it must contain), as step 6 already does for the tree invariant.

### N7 — [nit] test_planning / specification → §6.1 `maps/no-budget.yaml` vs `maps/missing-key.yaml`

**Gap.** Two fixtures have the same document shape (a `version` + `entries` map with no
`budgetMs`): `no-budget.yaml` is described as "**well-formed**" for the run path (TC-RUN-008) and
`missing-key.yaml` as "**DM-3 required key**"-violating for the declaration path (TC-DECL-005
step 5). The split is only coherent if the declaration's loader rejects a missing `budgetMs` while
`resolveTargetBudget` tolerates it on `run`/`render` — which no artifact states. DM-3's fail-open
enumeration also omits "missing required key", so it is unclear which printed reason that arm
names.

**Owning artifact phase:** specification (DM-3/DM-5 wording) then test_planning.
**Suggested fix:** State the path-dependent rule once ("a map without `budgetMs` is a
shape-refusal for `affected`/`run-affected` and resolves to `target unset` for `run`/`render`"),
add it to DM-3's fail-open/refusal list, and merge or differentiate the two fixtures.

## What Was Verified (not findings)

- Ticket re-read via `gh issue view 424`: three required behaviours, two acceptance criteria, the
  1 707 s / 27.8-minute baseline, `TMPDIR=$PWD/tmp/tmpdir`, PR to `main-tools`. AC coverage is
  complete: all 15 ACs are mapped in test plan §3.1 and claimed by a phase (phase 1 renderer half,
  phase 2 wrapper/AC-F1 family, phase 3 F-2 family, phase 4 run-level AC-F1-1 + AC-F2-5 + wiring half).
- `package.json`: `test` = `bun test`, `pretest` = `pnpm build`, the fourteen-step `check` chain,
  `yaml` 2.9.1 at the root, no `test:affected` yet. Exactly four suites pin `scripts.test`
  (`privacy-ci-wiring` L246, `parity-gate-wiring` L217, `milestone-gate` L112,
  `merge-suite-discovery` L121) — INC-1 holds.
- `.ai/rules/testing-strategy.md` §Module-to-test mapping documents `doc/**`, `tools/<tool>`,
  `scripts/<script>.sh`, `packages/**`, `packages/testkit/src/conformance/**`,
  `tests/conformance/**`, `scripts/checks/<check>.ts`, `.dependency-cruiser.cjs`,
  `packages/*/package.json` edges, `.github/workflows/ci.yml|release.yml`, and "mixed changes". No
  root-config rows — so F3's diagnosis and the phase-4 rule edit remain the right remedy; every
  documented area maps to an Appendix A prefix or to `*.test.ts` self-selection, so AC-F2-5 is
  satisfiable after that edit.
- `bunfig.toml` (`root = "."`, ignores `tmp/**`, `node_modules/**`, `**/dist/**`,
  `preload = ./tests/preload.ts`); `tests/preload.ts` creates `tmp/tmpdir` and intercepts only
  owner-CLI binaries (`gh`, `opencode`, `claude`, `claude-code`) — it does not intercept `bun`, and
  no case spawns one. `tests/fixtures/**` exists and the new `tests/fixtures/gate/**` tree is new.
- `scripts/checks/new-code-naming.ts`: the governed surface is `packages/**`, `tests/**`,
  `scripts/checks/**`; the retired noun is `project`, which none of the proposed names carries; the
  fence does not sweep `scripts/gate/**` (matching test plan 4.1).
- `scripts/checks/script-surface.ts`: `NAMED_CHECKS` (five, in order), `ALTERNATE_AGGREGATES`,
  and `validate()` — additive `test:affected`/`test:affected:run` entries are permitted.
- `doc/spec/**`: no page pins `scripts.test` or the `test` script value (`grep` for
  `scripts.test`, `"test"`, `pnpm test` across `doc/spec/` returns no test-entry pin), so "no
  `doc/spec/**` page changes" remains true and `system_spec_consistency` passes.
- `jaiship plan validate GH-424` → `verdict=valid`, `tier=full`, `readyForDevelopment=true`.
- pm-notes: `open_questions: []`; the recorded decisions (surface, duration capture,
  affected-selection, target, TDR-0081) match the spec's DEC-1..DEC-6; phase `dor_check` is the
  current gate.
- Fixture/phase ownership checked exhaustively: phase 1 `tests/fixtures/gate/timings` (+ nested
  `malformed/`), phase 2 `tests/fixtures/gate/maps` + `.../scripts`, phase 3 `.../maps`,
  `.../changed-paths`, `.../data`, phase 4 the rule, the conditional `AGENTS.md`, and the data
  file. Every §6.1 fixture row lands in a declared folder; the only folders declared twice are
  `tests/fixtures/gate/maps` (with its arm stated) and the one file with three arms.
- Prior records: `readiness-iter-1.md` and `readiness-iter-2.md`. No iteration-1 or iteration-2
  finding is repeated verbatim; N1/N2 are the unaligned residual of R4, and N3-N7 are new.

## Blocking Set and Routing

Blocking (must be resolved before delivery): **N1 (major)**, **N2 (major)**, **N3 (major)**.

Reopen: `delivery_planning` (N1, and N4 if taken there), `specification` (N2, N5, N7),
`test_planning` (N3, N6, N7, N4 if taken there). Do not reopen `delivery`.

All three blockers are the same underlying question — **what exactly the target cell and the
unset footer look like** — so they should be fixed in one pass, in this order: specification
(one shape, N2) → test plan (§7.1 shape + case wording, N3/N7) → plan (phase 1/2 prose, N1).
Fixing N1 alone is not sufficient: the AC would still carry the per-row reading.

No human input is required to resolve these; Pause Required is **no**. TDR-0081 remains
`Proposed` and is accepted by the human at PR review per its own governance section, which is not
a DoR pause condition. No new decision record is proposed: N1-N3 settle rendering wording already
inside DEC-4/DM-2, not a precedent-setting decision.

## Iteration Budget

This is the third and final automatic iteration. If the same target-shape contradiction persists
after the next revision, do not run a fourth gate: escalate to the human with this record and
decide explicitly whether to accept the rendered table as described by the test plan (the
interpreter of DM-2/Appendix C) and let the plan prose be corrected during delivery review.

## Note on Severity

The revision is materially stronger than v1.3: R1 (the blocking item) is genuinely closed, the
phase/fixture ownership is now consistent, R3-R11 are applied, and the plan validates. The verdict
is NOT_READY on the target-cell contradiction only, because it lands inside a phase whose
completion criterion is a green suite — the one place where a wording drift makes a phase
unclosable rather than merely imprecise. Every remaining item is a small, mechanical edit to one
of three sections.
