# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-464
Date: 2026-12-06
Pause Required: no

Reviewed: `chg-GH-464-contract.yaml` revision 2 (the YAML itself, not only `contract show`), `chg-GH-464-pm-notes.yaml`, `events.jsonl` (5 events, `capsule.opened` first), the change folder's empty `readiness-review/` (no prior record), the source ticket `juliusz-cwiakalski/agentic-delivery-os#464` with its one OWNER comment (section-5 surface check), A6's cited contract at `ab31e1a58:doc/changes/2026-12/2026-12-06--GH-436--read-by-bundle-state-from-events-handovers/chg-GH-436-contract.yaml` (AC-39, PROOF-40, TC-39, DEC-28, PH-02-S05), the tree at base `0f40b599d` (clean at session start), and the current `doc/spec/**`. Commands: `plan validate GH-464` (`verdict=valid`, `artifact=yaml:chg-GH-464-contract.yaml`, `tier=full`, `readyForDevelopment=true`), `lint change GH-464` (pass, 9 steps, one `change.paths.not-started` warning), `preflight GH-464` (pass, 7 checks, `typed-block: skipped` because the tracker read failed), `plan validate --json` (payload fields read in full). Code read to verify the facts and the blast radius: `packages/adapters/src/file/yaml-parser.ts:170-300`, `packages/cli/src/edge.ts:948-1050,1195-1225,1340-1365,3860-3890,5200-5220`, `packages/cli/src/production.ts:3340-3360,8580-8660,8795-8830`, `packages/core/src/domain/plan-validate.ts:540-660`, `packages/cli/src/commands/plan.ts`, `packages/cli/src/commands/lint.ts:240-260,470-510`, `packages/adapters/src/file/index.ts`, the two above-budget test ports, the commit/plan harnesses, `.changeset/config.json`.

## Facet Summary
- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 0 critical, 4 major, 6 minor, 1 nit (11 findings).

## Findings

1. [major] cross_artifact_consistency — `chg-GH-464-contract.yaml`#facts / #criteria (AC-01) / #goal.scope.in
   Gap: The ticket's fix clause names "the plan runtime's re-parse of the projection at the corresponding call site if it labels by path", and A6's retro requires every reader that keys a budget on a document name to be proved on every call site. Two call sites label a document by path inside the plan family: `packages/cli/src/edge.ts:1017` (`projectedTierOf`) and `edge.ts:1033` (`readPlanContext`), both passing `read.artifact.path` (the contract path) while parsing the synthesized projection text. No VFACT records them, no AC/NG names them, and no proof pins them; only a pm-notes sentence states they consume the emitted projection. The contract therefore cannot be audited on the exact class the ticket tells the change to close, and the coder/reviewer must infer the decision from operator notes.
   Suggested remediation target phase: specification
   Suggested fix: add a VFACT for both call sites (input is `emitProjectedPlan` text, not the stored contract; budget stays `MAX_NODES`) and either an AC/proof obligation or an explicit non-goal naming them as deliberately unchanged.

2. [major] plan_doc_update_coverage — `chg-GH-464-contract.yaml`#goal.docs, #work PH-02 paths, #decisions OQ-01
   Gap: The pages that state the parser's node bound are not in the change's doc set. `doc/spec/features/feature-config-layer.md:225` states "The YAML parser ... bounds nodes/depth/aliases at 2048/64/100" for the same `yaml-parser.ts` the change alters, and `doc/spec/nonfunctional.md:310` uses the same flat 2,048 bound as a delivered bounded-input security control. After PH-02 puts the reader-side rule (contract budget = one visit per byte of the 256 KiB cap) on `feature-contract.md`, doc/spec states two different bounds for one module without a scoping sentence. OQ-01's default ("No; the configuration page states the configuration budget") answers only the configuration-file budget and leaves these statements unqualified.
   Suggested remediation target phase: specification
   Suggested fix: reopen OQ-01, add `doc/spec/features/feature-config-layer.md` (and, as a one-line qualification, the `doc/spec/nonfunctional.md` bounded-input statement) to `goal.docs`; PH-02's paths follow in delivery planning.

3. [major] system_spec_consistency — `chg-GH-464-contract.yaml`#goal.statement / #facts VFACT-06 vs `doc/spec/**`
   Gap: Same drift as finding 2, stated from the spec side: `feature-config-layer.md:225` and `nonfunctional.md:310` are current-truth statements about the YAML parser's node bound that the change makes materially incomplete, and the change declares no reconciliation for them. The drift predates this change (GH-435's U-1 introduced `CONTRACT_NODE_BUDGET`), but GH-464 is the change that documents the two-budget rule and is the right place for the one-sentence qualification.
   Suggested remediation target phase: specification
   Suggested fix: as in finding 2; if the authors deliberately leave these pages untouched, record that as a decision with the reason, not as a silent omission.

4. [major] plan_coverage — `chg-GH-464-contract.yaml`#work PH-01 / PH-01-S01
   Gap: PH-01-S01 writes the at-the-cap behaviour test and declares `verify: [{gate: "ts-test"}]`. `ts-test` runs `pnpm test` (the whole suite, per `.github/workflows/ci.yml` and `tests/checks/privacy-ci-wiring.test.ts:243`), while PROOF-01, PROOF-02 and PROOF-03 declare `expectedOnBase: red` for exactly the tests S01 adds. The step's gate cannot pass by construction, and the plan declares no intermediate-red window or expected-red set — the delivered plan style (e.g. `chg-GH-375-plan.yaml` phase 1) declares both, with the exact red rows. The coder is left to choose between a knowingly red gate and reordering the phase, neither of which the plan authorises.
   Suggested remediation target phase: delivery_planning
   Suggested fix: declare the intermediate-red window and the expected-red set (TC-01/02/03 and only those), or move the `ts-test` gate to the phase boundary after PH-01-S02 and state that S01 is authored-red.

5. [major] test_traceability — `chg-GH-464-contract.yaml`#proofs PROOF-01
   Gap: The observable and predicate require "the `plan validate` payload and echoed artifact and origin" with "origin `contract-projection`". The delivered `plan validate` data has no `origin` member: `PlanValidateData` carries `verdict`, `readyForDevelopment`, `perPhase`, `errors`, `truncated`, `totalErrors`, `artifact`, and optionally `schemaVersion`/`tier`/`tierDeclaration`/`members` (`packages/core/src/domain/plan-validate.ts:560-680`; confirmed on `plan validate GH-464 --json`, whose text render prints only `artifact=yaml:...`). `origin` exists only on the seam read (`PlanArtifactRead.origin`, `packages/core/src/contracts/plan.ts:364`). As written the predicate is unobservable through the named command, and a test author will silently drop the clause or assert the seam instead — either way the trace from AC-01 to TC-01 is broken.
   Suggested remediation target phase: test_planning
   Suggested fix: name the seam read (`createPlanCommandRuntime(...).readPlan(ref).origin`) as the origin observable, or remove the origin clause and keep A6 PROOF-40's predicate ("the contract's plan is served and validates; the plan-shaped document is still refused").

6. [minor] ac_quality — `chg-GH-464-contract.yaml`#criteria AC-01
   Gap: "the plan is served exactly as the contract reader serves the same bytes" is not an observable, and the endpoint is unstated: after the contract read, the emitted projection is re-parsed under the 2,048-node configuration budget (`packages/cli/src/commands/plan.ts:97` via `edge.ts:3873`, and `edge.ts:1017/1033`), so a contract whose `work` section projects above 2,048 nodes is still refused while the contract itself is readable. The at-the-cap fixture is not constrained to keep its extra nodes outside `work`, so the test can pass without exercising the boundary.
   Suggested remediation target phase: specification
   Suggested fix: define "exactly" as same-budget acceptance at the cap, state the projection's own 2,048-node bound, and require the fixture to assert both its contract node count and its projection node count.

7. [minor] test_traceability — `chg-GH-464-contract.yaml`#proofs PROOF-02 (AC-02)
   Gap: "`plan diff` returns a classified verdict" does not name the expected verdict, and production composes no diff reader: `packages/cli/src/production.ts:3355` builds the plan runtime without `readDiff`, so `plan diff` returns `input.value.rejected` ("repository diff could not be read", exit 1) before any diff is computed. A test that runs the shipped CLI would satisfy the predicate with that error while never exercising `computePlanDiff` — the one thing AC-02 claims.
   Suggested remediation target phase: test_planning
   Suggested fix: name the injected `readDiff` port and the expected `verdict` (`within` for the fixture), and require that no `plan.schema.invalid` error is present.

8. [minor] plan_coverage — `chg-GH-464-contract.yaml`#work PH-02 `criteria`
   Gap: PH-02 declares `criteria: ["AC-01"]`, but PH-02 only documents the reader-side rule; it establishes nothing AC-01 asserts. A phase-criteria field that over-claims makes per-phase coverage evidence wrong.
   Suggested remediation target phase: delivery_planning
   Suggested fix: drop AC-01 from PH-02 (the doc obligation is covered by the goal's `docs`), or point it at a documentation obligation if one is added under finding 2.

9. [minor] spec_completeness — `chg-GH-464-contract.yaml`#goal.statement and #goal.scope.interfaces
   Gap: "under the contract's declared node bound" names a bound the contract does not declare: `feature-contract.md` declares a 256 KiB byte cap, and the node budget is derived from it (262,144 visits in `yaml-parser.ts:32`). Separately, `parseConfigYaml`'s behaviour for a caller that passes the label `contract` changes (it no longer selects the contract budget), yet `goal.scope.in` calls `parseConfigYaml` "unchanged" and the interface table declares only the additive `API-PARSE-CONTRACT-YAML`. The adapters module is a published surface, so the changed input contract should be declared even though DEC-02 chose it.
   Suggested remediation target phase: specification
   Suggested fix: say "derived node budget" (or name 262,144), and add a `parseConfigYaml` interface row with `impact: changed` stating that no document name selects a budget and a caller wanting the contract budget uses the seam.

10. [nit] test_traceability — `chg-GH-464-contract.yaml`#proofs PROOF-04 / #tests TC-04
    Gap: AC-04 and TC-04 require output "byte-identical to the base output" but name no golden, and no fixture path is declared. A committed golden would be a write outside PH-01's declared paths.
    Suggested remediation target phase: test_planning
    Suggested fix: state that the expected bytes are inline in the test file, or declare the golden's path in the plan.

11. [minor] plan_coverage — `chg-GH-464-contract.yaml`#goal.scope.in (sibling readers) vs `packages/cli/src/production.ts:2585`
    Gap: The ticket extends scope to "any sibling reader that labels a contract by path". The only other path-labelled reader of arbitrary YAML in production is `resolveAnchorInContent` (`production.ts:2585`), which parses by path under the configuration budget; a preflight citation resolving an anchor inside an above-2,048-node contract would miss silently. The contract neither routes it nor records it as out of scope, so the blast-radius statement is incomplete.
    Suggested remediation target phase: specification
    Suggested fix: record the call site in a VFACT and either route it through the seam or add a non-goal stating that anchor resolution keeps the configuration budget and why.

## Observations (not readiness findings)

- **`contract show` renders `## goal` as `none`.** Verified as a delivered-tool display defect, not an artifact gap: `showHandler` sets `sections.goal = read.document.goal.statement` (a string, `packages/cli/src/commands/contract.ts:523`, same in the truncated branch at `:565`), while `goalLines` requires the goal record (`packages/cli/src/output/contract-text.ts:101-116,270`). The stored contract carries `goal.statement`, `goal.docs`, `goal.scope` and `goal.nonGoals`; `lint change`, `preflight` and `plan validate` all read them. GH-464 is the repository's first contract-shaped change, so the defect is first exercised here. It is outside this ticket's declared surface (plan read); recommend a separate defect. A6's AC-38/PH-02-S04 covers only the over-bound "omitted section prints its total" case, not this path.
- **`preflight typed-block: skipped`** is disclosed by the command's own wording ("nothing is assumed absent") and is not counted as a pass. The tracker was in fact readable through `gh issue view 464` during this review; the artifact was reviewed against the real ticket body and the owner's section-5 comment.
- **Capsule side effect of this review:** `lint change` and `preflight` appended two `gate.outcome` events (sequences 6 and 7) to `events.jsonl`; the only working-tree change at the end of this review is that file. The readiness reviewer performed no git operation; the PM commits the verdict through the commit primitive.
- **A6 cross-check passes:** GH-436's contract at `ab31e1a58` carries AC-39, PROOF-40, TC-39, DEC-28 and PH-02-S05 as cited, and TC-39 names the same `tests/behaviour/contract-plan-read-budget.test.ts` this change declares. PROOF-40's predicate is narrower than GH-464's PROOF-01 (no `origin` clause), which supports finding 5's fix.
- **Blast radius otherwise checked and found complete:** the only production call passing the magic label is `production.ts:8590` (all contract verbs route through that one `contractYamlParse`, so one seam covers them); the only above-budget test ports are `tests/checks/contract-bounds.test.ts:37` and `tests/fixtures/contract/write/harness.ts:80`; the four remaining test ports (`contract-examples.test.ts:95`, `contract-show.test.ts:27`, `contract-show-defaults.test.ts:25`, `lint/harness.ts:88`, `preflight/harness.ts:68`) parse stored/small contracts well under 2,048 value nodes (largest stored contract example measures ~490 value nodes). The commit and plan harnesses need no edit (the commit harness accepts `omitPlan` + `seedFiles`, the plan runtime's real `readPlan` is composed from `edge.ts`). `.changeset/config.json` fixed groups match DEC-03's five packages.
- **Counter calibration:** the parser counts value nodes only (keys are not visits), so "above 2,048 nodes" in the frozen `largeContract(600)` helper means roughly 2,400 visits; the notes' generator instruction is consistent with that count.

## Next remediation

Reopen `specification` (findings 1, 2, 3, 6, 9, 11), then `test_planning` (5, 7, 10) and `delivery_planning` (4, 8, and PH-02's paths from 2). Re-run this gate after the contract is revised; delivery stays blocked until the verdict is READY.
