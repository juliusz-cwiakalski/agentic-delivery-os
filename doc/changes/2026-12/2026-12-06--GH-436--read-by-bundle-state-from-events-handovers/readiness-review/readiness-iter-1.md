# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-436
Date: 2026-12-06
Pause Required: yes

Reviewed artifact set: contract `chg-GH-436-contract.yaml` revision 28 (read directly, not through the
bounded renderer), `chg-GH-436-pm-notes.yaml`, the typed open-items store, ticket #436 body + both owner
comments, design pack `doc/planning/concepts/structured-change-artifacts/`, delivered `doc/spec/features/**`,
and the tree at `0dc94f04e`. Every load-bearing `VFACT-` was checked by grep/command, not taken on faith.

## Facet Summary
- spec_completeness: PASS — all six ticket parts, the four "also in this ticket" clauses and both owner points map to a criterion.
- ac_quality: PASS — criteria are clear, testable and non-overlapping; AC-37 correctly carries two obligations.
- plan_coverage: FAIL — AC-21 has no phase; four live guides and the testkit conformance file are undeclared; no rebuild step.
- test_traceability: PASS — every criterion has at least one proof (39 criteria, 40 obligations; AC-37 twice).
- cross_artifact_consistency: FAIL — PH-14 cannot run before implementation under the executor; flags contradict decision 61; `contextFor` silently reverses decision 56.
- decision_capture: FAIL — decision 56's deferral of `contextFor` is reversed without a citation, and decision 61's owner gate for a CI workflow on an obligation watchlist is not recorded (open-items store is empty).
- system_spec_consistency: FAIL — the retirement inventory misses live current-truth guides that instruct `phase complete/list/reopen`, so AC-33 is not satisfiable as planned.
- plan_doc_update_coverage: FAIL — `goal.docs` omits `feature-event-taxonomy.md` and the four guides.
- plan_code_area_coverage: FAIL — `packages/testkit/src/conformance/capsule.ts` is a required edit in no phase; broad `packages/cli/src/`, `packages/core/src/domain/` and `tests/` declarations hide undeclared edits.
- dod_defined: PASS — AC-17 + `PROOF-17` carry decision 50's rule that every finding is `closed`, `withdrawn` or `accepted`.

## Findings

### Critical

1. [critical] cross_artifact_consistency — `.opencode/agents/coder.md:89,123`; `.opencode/commands/run-plan.md:67,76`; contract `work.phases[PH-14]` (lines 685–703), `PH-01.dependsOn` (line 349), AC-36 (line 92), `PROOF-36` (line 267), DEC-26 (line 216)
   Gap: The plan relies on `PH-01.dependsOn: ["PH-14"]` to make the acceptance-author phase run first (AC-36, DEC-26: "runs first by dependsOn … nothing is renumbered"). But the executor does not order by `dependsOn`: the coder and `run-plan` both read `phases[]` **in `id` order** and state "parsing never reorders phases". `PH-14` sorts after `PH-13`, so the acceptance suite is written **last**, after every implementation phase. `PROOF-36` only asserts the graph edge, not execution order, so it would pass while AC-36 fails. This also leaves the `data` flag's "acceptance tests written first by the acceptance author" add-on undischarged, contradicting `VFACT-32` and DEC-26. AC-36 is therefore unachievable as planned, and the `plan validate` result (`valid`) is misleading because the plan schema does not check execution order or per-criterion phase coverage (`change-migrate.ts:797` only rejects a phase with no criterion).
   Suggested remediation target phase: delivery_planning
   Suggested fix: Give the acceptance phase an id that sorts first (e.g. `PH-01`, shift the rest) so `id`-order execution honours acceptance-first; or, if the executor is to honour `dependsOn`, that capability is a separate, planned change — do not claim an ordering the engine does not implement. Re-derive `PROOF-36` to assert execution order, not just the graph.

### Major

2. [major] plan_coverage — contract line 77 (`AC-21`); no `work.phases[].criteria` entry names it (verified by script over all 14 phases)
   Gap: AC-21 (reviewer served a bundle with `--ref` outside a lane, one of the ticket's explicit "also in this ticket" clauses) is the only criterion no phase declares. It has `PROOF-21`/`TC-21`, and `tests/behaviour/` is folder-declared in PH-02, but no phase owns the criterion, so it is invisible to phase-level acceptance evidence and to `plan validate`'s per-phase criterion requirement.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Add `AC-21` to PH-02's `criteria` (its `context bundle --for reviewer --ref` surface) and confirm `TC-21` is produced there.

3. [major] plan_code_area_coverage — `packages/testkit/src/conformance/capsule.ts:23–45` (13-entry registry); `tests/conformance/capsule-events.test.ts:14–15`; contract PH-01 paths (lines 318–334) and PH-13 paths (lines 659–669)
   Gap: The envelope moves to 15 kinds and 7 writers (`AC-27`, `VFACT-01`). `CAPSULE_CONFORMANCE_REGISTRY` is a closed bijection with `CAPSULE_EVENT_KINDS`; `capsuleConformanceViolations(registry)` must be empty and `registry.length === kinds.length` (`capsule-events.test.ts:14–15`). Adding `step.done` and `review.finding` in `capsule.ts` makes that suite fail unless the testkit registry gains two entries — but `packages/testkit/` appears in **no** phase path (PH-01 declares core contracts; PH-13 declares `packages/core/src/{contracts,domain}`, `packages/cli/src`, `packages/adapters/src`). Under declared-scope staging the coder cannot stage this file, and the aggregate battery will red. `packages/adapters/src/file/capsule.ts` needs no edit (it consumes the constants), but the testkit file is a mandatory undeclared edit.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Declare `packages/testkit/src/conformance/capsule.ts` in PH-01 (the envelope-bump step) and prove it with a test that includes the conformance suite.

4. [major] plan_coverage / system_spec_consistency — `doc/guides/opencode-agents-and-commands-guide.md:152,240,250,253`; `doc/guides/unified-change-convention-tracker-agnostic-specification.md:171,278`; `doc/guides/delivery-modes.md:410`; `doc/guides/definition-of-done.md:26`; contract PH-12 paths (lines 633–642, only `change-lifecycle.md`), `goal.docs` (lines 10–24), `PROOF-33`/`TC-33`
   Gap: Retiring the `phase` family (AC-23, AC-33) requires updating every live caller. Four current-truth **guides** still instruct `phase complete/list/reopen` and are declared in no phase. Only `doc/guides/change-lifecycle.md` is declared. AC-33 ("no live phase caller outside frozen history remains") is therefore unsatisfiable as planned, and the commit scope cannot stage the fixes. The m1 milestone pack is arguably a frozen snapshot (milestone `README.md`: "After exit, the pack is the milestone snapshot"), but DEC-20 only names change folders, superseded changesets and decision records — it does not classify milestone snapshots, so TC-33's exclusion set is undefined.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Declare the four guides in PH-12 (or `doc/guides/` with a named exception list) and state in DEC-20 whether milestone packs are frozen history, so TC-33's scan scope is explicit.

5. [major] decision_capture / cross_artifact_consistency — contract `flags.active` (line 718); pm-notes flags judgment (lines 370–389); design pack `15-classification-and-rounds.md:44` (`environment-bound` definition) and `14-review-decisions.md:884–890` (decision 61 pts 1 and 4); PH-13 edits `.github/workflows/ci.yml` (line 665) and `package.json#scripts.check`
   Gap: `environment-bound` "fires when the change alters CI, deploy plumbing, build images". The plan adds a CI job and a `package.json` check → it alters CI and test configuration, so the flag fires. Decision 61 pt 1 lets the PM remove it **only with a verified fact**; the PM's reason ("the only CI edit adds a check and removes none") is a rationale that the change is benign, not a verified fact that the trigger does not fire. Decision 61 pt 4 additionally makes "a CI workflow or test configuration on the watchlist of an obligation" an **owner gate with no default**. `PROOF-29` (and `PROOF-37/38`) watch exactly the new CI wiring, so an owner gate is owed; the typed open-items store is empty (`blockers: []`, `questions: []`, `decisions: []`). (Caveat: "watchlist" is a design-pack concept not yet delivered, but this change's own proofs declare the CI workflow as their concern.) The PM notes explicitly ask the readiness gate to challenge this, and it does not hold.
   Suggested remediation target phase: specification
   Suggested fix: Record `environment-bound` active with its add-ons (exact CI job battery, post-merge integration check, mutation battery) or supply a true verified fact for removal, and open the decision-61 owner gate as a typed open item before delivery.

6. [major] plan_coverage — `package.json:13` (typecheck) and `:25` (build is separate); `packages/cli/package.json` (`@delivery-os/core`/`adapters` → `./dist/...`); `packages/core/package.json` (`./contracts` → `./dist/contracts/index.js`); contract commands (lines 705–716) and notes (lines 730–732)
   Gap: The launcher and cross-package imports resolve through `packages/*/dist`, which is gitignored. Every phase that adds or changes an exported symbol (PH-01's six new contract modules, PH-02/04/06/07/08/10) leaves the lane's own `jaiship` unable to link until `pnpm build` runs. No step, verify command or note plans a build; the lane-wide failure you observed today (a stale `adapters/dist` breaking every `jaiship` call) is exactly this. This is material to executing the plan, even though it is not a criterion.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Add an explicit `pnpm build` action (or a per-phase note) after any phase that changes an exported symbol, or make the first post-symbol-change verify rebuild.

### Minor

7. [minor] decision_capture — contract DEC-21 (line 205) and PH-01 schema edit (line 329); design pack `14-review-decisions.md:810` (decision 56) and `03-schemas.md:102`
   Gap: Decision 56 (CEO) defers `contextFor` "until the bundle fetch rate shows a need". The contract adds `contextFor` outright and tests it (AC-02) without citing decision 56 or recording that T3 is the slice where the rate is now measured and the deferral is lifted.
   Suggested remediation target phase: specification
   Suggested fix: Cite decision 56 in DEC-21 (or add a decision) and state why the deferral is lifted now.

8. [minor] plan_doc_update_coverage — contract `goal.docs` (lines 10–24); `doc/spec/features/feature-event-taxonomy.md` (documents `phase.transition` and its `timestamp`)
   Gap: The change adds two capsule kinds and the RFC 3339 event-time rule (AC-25/26/27), which `feature-event-taxonomy.md` describes, yet it is not in `goal.docs` (PH-12's `doc/spec/features/` would cover it, but the explicit list omits it).
   Suggested remediation target phase: specification
   Suggested fix: Add `feature-event-taxonomy.md` (and `feature-delivery-lifecycle.md` if the lifecycle wording is touched) to `goal.docs`.

9. [minor] plan_coverage — pm-notes line 217; actual file `scripts/batch-deliver.sh` (AGENTS.md line 51 uses the correct name)
   Gap: The PM notes and the review brief call the fallback `batch-delivery.sh`; the file is `batch-deliver.sh`. If TC-37's static inventory copies the stale name it will fail existence. `VFACT-21` checks only `deliver-ticket.sh`.
   Suggested remediation target phase: delivery_planning
   Suggested fix: Use the real four names in the inventory and in `VFACT-21`'s check.

10. [minor] plan_code_area_coverage — contract PH-13 paths (lines 659–669: `packages/cli/src/`, `packages/core/src/domain/`, `packages/adapters/src/`, `tests/`); PH-01 `tests/structure/`, `tests/checks/`, `tests/behaviour/` (lines 332–334)
    Gap: Broad folder declarations widen commit scope and can hide an undeclared edit (acknowledged as RSK-05 but left broad). PH-13 in particular declares nearly all first-party source.
    Suggested remediation target phase: delivery_planning
    Suggested fix: Narrow PH-13's declarations to the files it actually adds (`scripts/checks/*`, `.github/workflows/ci.yml`, `package.json`, `doc/spec/features/*`, the new test files) and keep folder declarations only where the change genuinely owns the area.

### Nit

11. [nit] cross_artifact_consistency — pm-notes / contract `VFACT-06` ("36 with sync last") and PH-02-S03 ("thirty-seventh family")
    Gap: Adding `context` (and later `workflow`, `step`, `review`) moves the prompt-required count and tail; the final count/order is not stated. RSK-02 mitigates, but the coder must derive four carriers.
    Suggested remediation target phase: delivery_planning
    Suggested fix: State the final prompt-required set order once in a note so the carriers agree.

12. [nit] cross_artifact_consistency — `events.jsonl` is modified in the working tree (2 uncommitted insertions at review time)
    Gap: The capsule log is command-owned; the tree was reported clean but is not. Not a DoR blocker, but the PM should land the verdict/events through the `commit` primitive rather than leaving a dirty log.
    Suggested remediation target phase: delivery_planning
    Suggested fix: Commit the command-owned events before the gate result is recorded.

## Judgment calls and evidence

- **Guard (#464) is honest.** `tests/behaviour/contract-plan-read-budget.test.ts` ran green on the base (8 pass, 0 fail). Its `TC-01` covers the `contract-projection` seam plus `plan validate` echo and the plan-shaped-document refusal; `TC-03` covers the commit dry-run scope. `PROOF-40` correctly cites `suiteId: TC-01` and `expectedOnBase: green`. The deletion of `PH-02-S05` is consistent: the change writes no plan-read code, and DEC-28 keeps `packages/cli/src/edge.ts` declared only where a family is mounted. No under-declared scope from that deletion.
- **Capsule bump counts are right on the wire, incomplete in the plan.** `CAPSULE_EVENT_KINDS` is 13 (confirmed: `capsule.opened`…`contract.written`), `CAPSULE_WRITERS` is 5 (`phase, commit, verify, closeout, contract`), the fold has 10 inputs with `step.done`/`review.finding` `t3Only: true`, and `gate.outcome→gate-run` / `review.verdict→round-decision` mappings exist. +2 kinds/+2 writers = 15/7, and the fold stays 10. The plan names `capsule.ts`, `capsule-fold.ts`, the spec page and the structure pin, but not the testkit conformance registry (Finding 3).
- **AC-38 is sound and testable through the real entrypoint.** `packages/cli/src/commands/contract.ts:552–576` returns `sections.counts`/`sections.omitted`; `packages/cli/src/output/contract-text.ts:334–337` reads only `sections[name]` and prints `none`. `PROOF-39` reads through `packages/cli/src/entrypoint.ts`, so the defect is reachable and its fix is correctly placed in PH-02 (`contract-text.ts` is a declared path). This judgement does not block readiness.
- **Flags: only the `environment-bound`/owner-gate point is a blocker.** `data` and `contract` are correctly active; their `contract` add-on (pre-code reader + consumer check) is discharged by AC-37/`PROOF-37`/`PROOF-38` (the five consumer suites exist and `cmd-01`'s files are all present). The `data` rehearsal is discharged (AC-35). The `data` acceptance-first add-on is **not**, because of Finding 1.
- **Shell fallbacks.** No `scripts/*.sh` invokes a `jaiship`/`phase` subcommand (`grep` over the four scripts finds only prose uses of "phase"); `deliver-ticket.sh` drives `opencode` sessions. `VFACT-21`'s substantive claim holds, with the naming caveat in Finding 9.
- **DoD rule.** Decision 50's "every finding `closed`, `withdrawn` or `accepted`" is carried by AC-17 and `PROOF-17`, and AC-16 enforces the five-status lifecycle. `dod_defined` passes.
- **No scope leak into #426.** NG-07 and the planned paths do not reach the dispatch attempt/result or lane-status surface; the two lanes share only the state fence.
- **No prior readiness records**, so this is a fresh iteration 1; no finding is marked persistent.

Blocking findings: 1 critical, 5 major. The change cannot enter delivery until at least the critical finding and the plan-coverage/owner-gate majors are resolved. Re-run this gate after revision.
