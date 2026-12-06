# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-464
Date: 2026-12-06
Pause Required: no

Reviewed: `chg-GH-464-contract.yaml` revision 4 (the YAML itself, not only `contract show`), `chg-GH-464-pm-notes.yaml`, `events.jsonl` (14 events, `capsule.opened` first), `readiness-review/readiness-iter-1.md`, the source ticket `juliusz-cwiakalski/agentic-delivery-os#464` with its OWNER section-5 comment, A6's cited contract at `ab31e1a58` (AC-39, PROOF-40, TC-39, DEC-28, PH-02-S05), the base tree at `0f40b599d`, and the current `doc/spec/**`. Commands: `plan validate GH-464` (`verdict=valid`, `artifact=yaml:chg-GH-464-contract.yaml`, `tier=full`, `readyForDevelopment=true`), `lint change GH-464` (pass 9/9, one `change.paths.not-started` warning), `preflight GH-464` (pass 7/7, `typed-block: skipped` because the tracker read failed). Code read to verify facts and blast radius: `yaml-parser.ts:18-300`, `edge.ts:948-1050,3860-3890`, `production.ts:2574-2620,3840-3870,8580-8660`, `plan-validate.ts:570-660`, `plan-artifact.ts`, `commit-staging.ts`, `contract-document.ts:450-600`, `contract-scope.ts:181-262`, `schemas/contract.schema.json`, `tests/checks/contract-bounds.test.ts`, `tests/behaviour/contract-write-budget.test.ts`, the five `"contract"` test ports, `content-inventory.test.ts`, and the four `goal.docs` pages. A deterministic re-projection of A6's contract measured 3,887 stored nodes and a 380-node projection.

## Prior Finding Disposition

- 1 (sibling call sites): **closed** — VFACT-07 records `projectedTierOf` and `readPlanContext`; NG-05 declares the projection re-parse out of scope. The rationale holds: both pass `read.artifact.path` (never the literal `contract`) on `emitProjectedPlan` text, so they keep `MAX_NODES`; A6's projection is 380 nodes, so NG-05 does not reintroduce A6's blocker.
- 2 + 3 (doc drift): **closed** — `feature-config-layer.md` and `nonfunctional.md` are in `goal.docs`, PH-02 paths and PH-02-S01; OQ-01 is revised to qualify both pages. Only the two flat 2,048 node-bound statements exist (verified by grep).
- 4 (red window): **partially closed** — S01 is authored-red with `ts-typecheck`, and the window is declared; residual gap at finding 3 below.
- 5 (origin observable): **closed** — PROOF-01 now uses `createPlanCommandRuntime(...).readPlan(ref).origin`; `resolvePlanRead` returns `origin: "contract-projection"` (`edge.ts:1006`).
- 6 (AC precision): **closed** — AC-01 names the derived 262,144-visit budget, the projection's own 2,048-node bound, and the fixture asserts stored > 2,048 and projection <= 2,048 with extra nodes outside `work`.
- 7 (plan diff): **closed** — PROOF-02 names the injected `readDiff` port, the `within` verdict, no `plan.schema.invalid`, and discloses the shipped runtime's `input.value.rejected`.
- 8 (PH-02 criteria): **closed** — AC-06 + PROOF-06 added; PH-02 criteria `["AC-06"]`.
- 9 (wording/interface): **closed** — goal and AC-01 name the derived 262,144-visit budget; API-2 documents `parseConfigYaml`'s changed input contract.
- 10 (golden): **closed** — PROOF-04/TC-04/seam note state the expected bytes are inline; no golden path.
- 11 (anchor reader): **closed at requirement level** — VFACT-08/DEC-04/AC-05/PROOF-05/TC-05/PH-01 route contract targets through the seam; the DEC-04 wording inconsistency is new finding 2.

## Facet Summary
- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 0 critical, 2 major, 3 minor, 4 nit (9 findings).

## Findings

1. [major] spec_completeness / test_traceability — `chg-GH-464-contract.yaml`#facts VFACT-03, #criteria AC-01..AC-06, #proofs PROOF-01
   Gap: VFACT-03 records that the production contract read `packages/cli/src/production.ts#contractYamlParse` keys on the name `"contract"`, and PH-01-S02 routes it through the seam — it *must* be rerouted because DEC-02 removes label-based selection and the contract family plus preflight (five call sites at `production.ts:3438,3848,8646,8707,8901`) would otherwise fall to `MAX_NODES` and break on any above-2,048-node contract. No criterion or proof obligation covers that call site at the cap. PROOF-01's `notProven` asserts "the contract reader is exercised beside it on the same bytes", but PROOF-01's observable/predicate list only the seam read, the `plan validate` artifact, and the plan-shaped control — never `contractYamlParse`. The existing at-cap suites (`contract-bounds.test.ts:37`, `write/harness.ts:80`) use a local `yaml` port that will call `parseContractYaml` after S03; they prove the seam, not that `production.ts:8590` calls it. The change's own contract is 699 nodes and the generated fixture is not read through the production wiring, so a missed reroute of `contractYamlParse` would not be caught by `contract show GH-464`, `preflight GH-464`, or the declared TCs. This is exactly the class the ticket's "proved on every call site" lesson names.
   Suggested remediation target phase: specification
   Suggested fix: add a criterion (e.g. AC-07) and proof obligation for the production contract read — `contract show`/`contract ids`/preflight serves an above-2,048-node contract — and name it in PH-01's criteria; or extend PROOF-01/TC-01 with a `contract show`/`contract ids` assertion on the same fixture, and correct PROOF-01's `notProven` claim to match the observable.

2. [major] cross_artifact_consistency — `chg-GH-464-contract.yaml`#decisions DEC-04 vs #proofs PROOF-05 and #work PH-01-S02
   Gap: DEC-04 says "Its caller tests the target's basename against `CONTRACT_FILE_PATTERN` and calls `parseContractYaml`". Read against PROOF-05, whose observable is `resolveAnchorInContent` called directly, and PH-01-S02, which routes "the anchor reader's contract targets", the decision places the basename test in the *caller of* `resolveAnchorInContent` (the `anchorResolves` closure at `production.ts:3859`). If implemented there, `resolveAnchorInContent` still calls `parseConfigYaml` and PROOF-05's direct call cannot observe the fix; the implementation and its proof would disagree.
   Suggested remediation target phase: specification
   Suggested fix: state that `resolveAnchorInContent` itself tests the target basename and chooses `parseContractYaml`, matching AC-05/PROOF-05/PH-01-S02; drop the "its caller" phrasing.

3. [minor] plan_coverage — `chg-GH-464-contract.yaml`#notes `intermediate-red-window` vs #facts VFACT-03/RSK-03
   Gap: The expected-red set is "TC-01, TC-02, TC-03 and TC-05 and only those", but removing label-based budget selection at PH-01-S02 turns the two above-budget test ports `tests/checks/contract-bounds.test.ts:37` and `tests/fixtures/contract/write/harness.ts:80` red until PH-01-S03 moves them. The note says "a red test outside that set is a defect to stop on, not a window member"; a coder who runs the suite after S02 sees two red suites outside the set and is instructed to stop, while RSK-03 and the plan expect S03 to continue. S02's own gate is `ts-typecheck`, so the red is not gate-visible, but it is a real transient the declaration does not cover.
   Suggested remediation target phase: delivery_planning
   Suggested fix: extend the window to S02→S03 and list the two migrated ports as transient-red (or fold the port migration into S02 so the seam removal and port migration land in one step).

4. [minor] plan_coverage — `chg-GH-464-contract.yaml`#work PH-01-S01 `verify: ts-typecheck`
   Gap: `ts-typecheck` is `pnpm -r typecheck && tsc -p tests/types/tsconfig.json`; each package tsconfig includes only `src/**/*.ts`, and `tests/types/tsconfig.json` includes only `./**/*.type-test.ts`. Neither compiles `tests/behaviour/*.test.ts`, so S01's gate does not check the file S01 writes. It is not a red-gate problem (the file is intentionally red and is run by S03's `ts-test`), but the plan should state that the gate is a repository-typecheck, not a check of the new test.
   Suggested remediation target phase: delivery_planning
   Suggested fix: state in the intermediate-red note that `ts-typecheck` does not compile `tests/behaviour`, so S01's gate only proves the workspace still typechecks; the authored test is first executed at S03's `ts-test`.

5. [minor] test_traceability — `chg-GH-464-contract.yaml`#proofs PROOF-01 predicate
   Gap: The predicate says "the plan-shaped document of the same node count is refused as unreadable". A plan-shaped document above 2,048 nodes is read by `readPlanArtifact` (which does not parse) and refused later by `validatePlan` → `plan.schema.invalid` field `document` ("not parseable YAML" / "exceeds the parse bound"), not by the `unreadable`/`artifact` path. A test author following the wording will assert the wrong code/field.
   Suggested remediation target phase: test_planning
   Suggested fix: say the control is refused `plan.schema.invalid` field `document` (never `valid`), or assert only `verdict !== "valid"`, and reserve "unreadable" for the `read.ok:false` path.

6. [nit] cross_artifact_consistency — `chg-GH-464-contract.yaml`#goal.scope.interfaces API-01 / API-2
   Gap: The two interface ids are inconsistently zero-padded (`API-01` vs `API-2`) and diverge from the register's API body style (`bodyStyle: slug`, used by the previous `API-PARSE-CONTRACT-YAML`). They pass the delivered schema (`^API-[A-Za-z0-9_-]+$`) and `lint change`, so this is not a gate failure, but the mismatch reads as a typo and the register's slug intent is no longer followed.
   Suggested remediation target phase: specification
   Suggested fix: use one slug form (`API-PARSE-CONTRACT-YAML`, `API-PARSE-CONFIG-YAML`) or, if numeric ids are intended, make them consistently two-digit and reconcile the register's `bodyStyle`.

7. [nit] cross_artifact_consistency — `chg-GH-464-contract.yaml`#facts VFACT-08 observed
   Gap: The observed text says "A YAML or JSON target is parsed with `parseConfigYaml(text, \"repository-committed\", path)`". JSON targets use `JSON.parse`; only YAML/`yml` targets call `parseConfigYaml` (`production.ts:2580-2586`). AC-05/TC-05 are YAML-only, so the inaccuracy is cosmetic but the verified fact is not strictly true.
   Suggested remediation target phase: specification
   Suggested fix: scope the observed text to YAML/`yml` targets, noting the JSON branch uses `JSON.parse`.

8. [nit] test_traceability — `chg-GH-464-contract.yaml`#proofs PROOF-02 observable
   Gap: "an injected `readDiff` port that returns the fixture's base head" — `PlanDiffPort` returns `{ ok: true, paths }` (or `unreadable`), not a "base head". The wording leaves the test author to guess the shape.
   Suggested remediation target phase: test_planning
   Suggested fix: say the port returns the fixture's base-diff paths, and name the `within` verdict as the target.

9. [nit] test_traceability — `chg-GH-464-contract.yaml`#proofs PROOF-01 predicate
   Gap: The predicate hardcodes artifact `yaml:chg-GH-464-contract.yaml`, which is the text-render form; the `plan validate --json` payload's `artifact` is `{ kind: "yaml", path: "chg-GH-464-contract.yaml" }` (confirmed on `plan validate GH-464 --json`). A fixture that uses a synthetic change ref would also change the path.
   Suggested remediation target phase: test_planning
   Suggested fix: state the artifact as `{ kind: "yaml", path: "chg-<ref>-contract.yaml" }` for the fixture's ref, and keep the `yaml:` form only for the text render.

## Observations (not readiness findings)

- **`contract show` still renders `## goal` as `none`.** Verified as the delivered display defect from iteration 1: `showHandler` projects `sections.goal` as a string while `goalLines` expects the record (`packages/cli/src/commands/contract.ts` ~523/~565; `packages/cli/src/output/contract-text.ts` 101-116,270). The stored YAML carries a complete goal and `lint change`/`preflight`/`plan validate` read it. Outside this ticket's plan-read surface; the pm-notes already flag it for a separate defect.
- **A6's projection is 380 nodes.** Derived deterministically from `ab31e1a58`'s contract (3,887 stored nodes, 14 phases, 39 steps) via `deriveContractPlan`/`emitProjectedPlan`. NG-05's decision to leave the projection re-parse on `MAX_NODES` does not leave A6 blocked.
- **`preflight typed-block: skipped`** is disclosed by the command's own wording and is not counted as a pass; the ticket was read through `gh issue view 464` during this review.
- **The plan read enforces the derived node budget but not the 256 KiB byte cap.** `parseConfigYaml`/`parseContractYaml` enforce `MAX_SOURCE_BYTES` (1 MiB), and the 256 KiB contract cap lives in the write path and `parseContractDocument`. AC-01 claims only the same *node* budget, so this is not a contradiction, but it is a pre-existing edge a contract hand-edited above 256 KiB would expose. Out of this ticket's scope.
- **Capsule side effect:** `plan validate`, `lint change` and `preflight` appended `gate.outcome` events to `events.jsonl` during this review. The readiness reviewer performed no git operation; the PM commits the verdict through the commit primitive.
- **A6 cross-check:** GH-436's contract carries AC-39, PROOF-40, TC-39, DEC-28 and PH-02-S05 as cited; PROOF-40's predicate has no `origin` clause, consistent with this change's seam-read observable.

## Next remediation

Reopen `specification` (findings 1, 2, 6, 7), then `test_planning` (5, 8, 9) and `delivery_planning` (3, 4). Delivery stays blocked until the verdict is READY. This is iteration 2 of ~3; if the same blocking gap persists after the next revise, escalate to the human rather than loop.
