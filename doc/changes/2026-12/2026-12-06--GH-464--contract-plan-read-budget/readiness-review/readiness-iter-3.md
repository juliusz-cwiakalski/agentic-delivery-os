# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-464
Date: 2026-12-06
Pause Required: no

Reviewed: `chg-GH-464-contract.yaml` revision 15 (the YAML itself, not only `contract show`), `chg-GH-464-pm-notes.yaml`, `events.jsonl` (37 events; `capsule.opened` first; one `contract.written` for every revision 1..15; sequences 1..37 monotonic), `readiness-review/readiness-iter-1.md` and `readiness-iter-2.md`, the source ticket `juliusz-cwiakalski/agentic-delivery-os#464` (read with `gh issue view 464`), the base tree at `0f40b599d`, and `doc/spec/**`. Commands: `plan validate GH-464` (`verdict=valid`, `artifact=yaml:chg-GH-464-contract.yaml`, `tier=full`, `readyForDevelopment=true`; `--json` artifact `{kind:"yaml",path:"chg-GH-464-contract.yaml"}`), `lint change GH-464` (pass 9/9; warnings `change.paths.not-started`, `ci-mirror-missing` on S01's authored-red command, three measure warnings), `preflight GH-464` (pass 7/7, 0 misses; `typed-block: skipped`; the authored-red command runs and exits 1 as declared). Code read to verify the facts and blast radius: `yaml-parser.ts` (budget keyed on `file === "contract"`; `MAX_NODES=2_048`; `CONTRACT_NODE_BUDGET=CONTRACT_MAX_BYTES=262_144`), `edge.ts#resolvePlanRead` (passes the contract's full path) and `#projectedTierOf`/`#readPlanContext` (parse `read.artifact.path` over synthesized projection text, stay on `MAX_NODES`), `production.ts#contractYamlParse` (label `"contract"`) and its five `yaml:` ports plus `contractRead` at 8620, `production.ts#resolveAnchorInContent` (YAML/`yml` via `parseConfigYaml`, JSON via `JSON.parse`), `plan-validate.ts#validatePlan` (field `document`), `PlanDiffRead` (`{ok:true, paths}`), `contract show`/`ids` (`revision`, `title`, `identifiers`), `tests/fixtures/entrypoint/prior-identity/harness.ts#runThroughComposition` (`runEntrypoint` + `createProductionComposer`), `tests/checks/contract-bounds.test.ts:37` (`largeContract(600)`, about 2,400 visits), `tests/fixtures/contract/write/harness.ts:80` (`largeValue` with 3,000 `scope.in` entries), and the `content-inventory` executable allowance.

## Prior Finding Disposition

- Iteration 1 findings: all remain closed. Iteration 2 closed 1, 2, 3, 5, 6, 7, 8, 9, 10, 11 at requirement level; iteration 3 re-verified the closures that iteration 2 depended on and found no regression.
- Iteration 2 finding 1 (major, production wiring): **closed** — AC-07 (`#criteria`) asserts `contract show` and `contract ids` exit 0 over the above-2,048-node contract through the production composition; PROOF-07 (`#proofs`) names `runThroughComposition`'s `runEntrypoint`/`createProductionComposer` shape, exit 0, revision/title echoed, no `change.schema.invalid`, and discloses that it does not drive each of the five shared ports; TC-06 covers it; PH-01 `criteria` includes AC-07; PROOF-01 `notProven` now says "PROOF-07 owns that read". The `contract show`/`ids` path reaches `contractRead` → `contractYamlParse` (the function all five `yaml:` ports call), so a missed reroute turns TC-06 red.
- Iteration 2 finding 2 (major, anchor placement): **closed** — DEC-04 places the basename test inside `resolveAnchorInContent` ("itself tests the target basename against `CONTRACT_FILE_PATTERN`"); PH-01-S02 says "the anchor reader testing its own target basename"; PROOF-05's direct-call observable now matches the decision.
- Iteration 2 finding 3 (minor, red window): **closed** — the `intermediate-red-window` note lists TC-01/02/03/05 plus `tests/checks/contract-bounds.test.ts:37` and `tests/fixtures/contract/write/harness.ts:80`; the two ports turn red at S02 and close at S03; TC-04 and TC-06 stay green; the window is S01→S03. Both cited ports are verified above-budget (600 criteria ≈2,400 visits; 3,000 `scope.in` entries).
- Iteration 2 finding 4 (minor, S01 gate): **closed** — S01 verifies `cmd-01` (`bun test tests/behaviour/contract-plan-read-budget.test.ts`, `expect.exit: 1`), so it exercises the authored-red file; `ts-test` is at S03; PH-01 `ts-aggregate` is green after S03.
- Iteration 2 finding 5 (minor, plan-shaped refusal): **closed** — PROOF-01 says the control is refused `plan.schema.invalid` field `document`, never by the `unreadable` artifact path.
- Nits: VFACT-08 scopes YAML/`yml` and names the JSON `JSON.parse` branch; PROOF-02 names `{ok: true, paths}`; PROOF-01's artifact is `{kind, path}`. Closed. The interface-id width nit persists (see finding 1).

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 0 critical, 0 major, 0 minor, 2 nit (one persistent). Both nits are non-blocking and do not fail a facet.

## Findings

1. [nit] cross_artifact_consistency — `chg-GH-464-contract.yaml`#goal.scope.interfaces `API-01` / `API-2`
   Gap: The two interface ids differ in zero-padding (`API-01` vs `API-2`). The register declares `API` as `bodyStyle: slug`, code-native, width not applicable (`doc/planning/concepts/id-prefix-register.yaml`), the delivered schema accepts `^API-[A-Za-z0-9_-]+$`, and `lint change` passes 9/9, so this is cosmetic. The tool refuses to re-mint a dropped id and has no rename verb, so a rename would add ids and abandon old ones — worse than the mismatch. Persistent from iteration 2; accepted as non-blocking.
   Suggested remediation target phase: specification (only if the contract is ever re-revised for another reason; otherwise accept)
   Suggested fix: leave as recorded, or use one form (`API-<slug>` or two-digit numeric) if a later revision touches the interface table.

2. [nit] test_traceability — `chg-GH-464-contract.yaml`#proofs PROOF-07 and #notes `intermediate-red-window`
   Gap: PROOF-07 is `expectedOnBase: green`, and the base leg runs the change's test files on the merge-base tree. The claim is usable because the observables name only pre-existing entry points (`createPlanCommandRuntime`, `runThroughComposition`, `resolveAnchorInContent`, the commit harness), and the fixture's node count can be asserted structurally. But the contract does not state that `tests/behaviour/contract-plan-read-budget.test.ts` must import no symbol added by S01/S02. If the test imports `parseContractYaml`, S01's exit 1 (and the base leg) becomes an unresolved-import ERROR rather than an assertion red, and an ERROR is not a red (`16-testing-in-a-change.md` §3). Non-blocking: the named observables already point at base-existing symbols.
   Suggested remediation target phase: test_planning
   Suggested fix: add one sentence to `intermediate-red-window` (or `seam-and-fixture`) that the behaviour file imports only pre-existing entry points, so the S01 red is a failed assertion and the PROOF-07 base leg loads.

## Residual Dispositions (explicitly weighed)

- **RSK-05 — non-blocking, correctly mitigated.** `run-plan` admission runs `preflight <ref>` once per invocation before the first selected phase (`.opencode/commands/run-plan.md:84`; `.opencode/agents/pm.md:369`). The planned one-invocation delivery (PH-01 then PH-02) admits before S01, when the file is absent or red, so `expect.exit: 1` is met. A lane that resumes at PH-02 after PH-01 landed must revise S01's expectation to green before that admission, exactly as RSK-05 states. This is a delivery-shape constraint, not a contract contradiction.
- **PROOF-07 base-leg green — usable, non-blocking.** The base production read is green via the label branch (VFACT-03), and TC-06 uses `runThroughComposition`, which composes the production entrypoint and needs no new symbol. The file-must-not-import-the-seam constraint is unstated (finding 2), but the observables make it satisfiable without a new import. It is a disclosed limit, not an unusable claim.
- **NG-05 (projection re-parse) — recorded decision, non-blocking.** `projectedTierOf`/`readPlanContext` pass `read.artifact.path` to `parseConfigYaml`, but the input is `emitProjectedPlan` text, not the stored contract; AC-01 keeps the fixture's projection ≤ 2,048 nodes and asserts it, and NG-05 records the scope boundary with its reason. Defensible reading of the ticket's "if it labels by path" clause.
- **`contract show ## goal` display defect — not a readiness finding.** Confirmed again: `showHandler` projects `sections.goal` as a string (`packages/cli/src/commands/contract.ts` ~523/~565) while `goalLines` expects the record (`packages/cli/src/output/contract-text.ts` 101–116,270). The stored YAML carries a complete goal and `lint change`/`preflight`/`plan validate` read it. Outside this ticket's plan-read surface; the pm-notes already flag it for a separate defect.

## Observations (not readiness findings)

- **Ticket coverage is complete.** The ticket's minimum (key the budget at `edge.ts:980`) plus the sibling clause are covered: AC-01 (plan validate), AC-02 (`lint plan`, `plan diff`), AC-03 (commit scope), AC-05 (preflight anchor reader), AC-07 (production contract read), AC-04 (small-contract identity), AC-06 (docs). The at-the-cap test and the "every call site" class are addressed by TC-01/02/03/05/06 and the red-owned production read.
- **Blast radius complete.** The only contract-by-name/path readers are `edge.ts:980` (TC-01/03), `production.ts:8590`/`contractRead` (TC-06), and `production.ts:2585` (TC-05); the projection re-parses at `edge.ts:1017/1033` are NG-05. Every other `parseConfigYaml` call reads configuration, open items, a measurement log, the id register, or a plan; none reads a contract. The two above-budget test ports are the ones named in the red window.
- **Docs.** Only `doc/spec/features/feature-config-layer.md:225` and `doc/spec/nonfunctional.md:310` state the flat 2,048 parser bound; both are in `goal.docs` and PH-02-S01. `feature-plan-schema.md` and `feature-contract.md` are in the same set. No other current-truth page states the parser's node bound.
- **`preflight typed-block: skipped`** is disclosed by the command ("nothing is assumed absent") and is not counted as a pass; the ticket was read with `gh issue view 464`.
- **Capsule side effect.** This review ran `plan validate`, `lint change` and `preflight`; their content-addressed `gate.outcome` keys were already present (sequences 36–37), so no new capsule event was appended. The working tree still shows `events.jsonl` modified with those two events from the PM's pre-verification run. The readiness reviewer performed no git operation and writes only this verdict; the PM commits it through the commit primitive.
- **A6 cross-check.** GH-436's AC-39, PROOF-40, TC-39, DEC-28 and PH-02-S05 are cited as the ticket records; PROOF-40's predicate has no `origin` clause, and this change's PROOF-01/07 are the narrower, production-inclusive successors.

## Next Step

All ten facets pass and no pause flag exists. Iteration 3 is READY; delivery is unblocked. The PM records this verdict, marks `dor_check` complete, and proceeds to delivery (PH-01 then PH-02 in one `/run-plan` invocation, per RSK-05). The two nits are non-blocking and recorded for the author's discretion.
