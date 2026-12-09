# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-378
Date: 2026-12-09
Reviewed revision: 16 (head `b43c24422a16ba95fa92619b6df72632dd879159`)
Bundle: `sha256:5c6f72ab65bb69c9602254609aa0909fce7f22d3befaa4f1797e85e57444582a` (shape=phased, flags=contract,data, role=pre-code-reader)
Pause Required: no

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

## Findings

None raised in round 2. Every round-1 disposition holds at revision 16; see the
disposition check below. No persistent gap survives, and no round-1 finding is
duplicated.

## Round-1 Disposition Check (all at revision 16)

| Finding | Claimed resolution | Verdict | Evidence read at rev 16 |
|---|---|---|---|
| RFIND-01 | `VFACT-15`, `DEC-10`, removal of `NG-04`/`OQ-01`, amended `AC-07`/`PROOF-07`/`TC-07`, `goal.statement`, `scope.in`, `PH-05` + `packages/core/src/app/dispatch-lane.ts` + `PH-05-S03` | HOLDS | `DispatchLaneRecord` declares `ref`, `attemptId` and a required `sessionId` under `dispatch.lanes:` (`contracts/dispatch.ts:747-753`); the dispatch writes that record with `sessionId: session.value.sessionId` at acquisition (`app/dispatch.ts:1737-1757`); `windowSpendEvidence` excludes `step.lane !== input.ref` as `other-lane` (`domain/spend.ts:968-973`). `NG-04` and `OQ-01` are absent; `DEC-10` and `VFACT-15` carry the derivation; `AC-07`, `PROOF-07`, `TC-07`, `goal.statement` and `scope.in` all name the lane. `PH-05` declares `dispatch-lane.ts` and `PH-05-S03` reads the record by matching session. |
| RFIND-02 | `notes.dispatch-order` rewritten in `work.phases` order | HOLDS | The note reads PH-08 first, then PH-01, PH-02, PH-03/PH-04, PH-05, PH-09, PH-06 (doc-syncer), PH-07 last; `work.phases[0]` is PH-08 and the array order is PH-08, PH-01, PH-02, PH-03, PH-04, PH-05, PH-09, PH-06, PH-07. The dependency claims in the note match `dependsOn`. |
| RFIND-03 | No-claim read covered | HOLDS | `AC-06` adds "a read that carries no reconciliation claim at all"; `PROOF-06` observable and predicate add the no-claim read; `TC-06` states the no-claim case. `DEC-03`'s no-claim sentence now has a criterion and a proof. |
| RFIND-04 | `PROOF-10`/`TC-10` assert capture-builder vs identity-only-projection parity | HOLDS | `PROOF-10` predicate: "The capture builder's fold and the identity-only projection's fold are equal for the same fixture session up to the usage bound"; `TC-10` states the same parity. `RSK-04`'s mitigation now names an actual obligation. |
| RFIND-05 | `PH-08-S02` writes + typechecks and records the red list as the phase handover; `PROOF-12`/`TC-12` and `handsOver.nextInputs` name that record; no new path in a verify slot | HOLDS | `PH-08-S02` action writes the cases, typechecks, and records every red leg as the phase handover; its verify is `typecheck` + `structure` (both base-present). `handsOver.nextInputs` names "the red list recorded as the phase handover artifact, one entry per case"; `PROOF-12` observable reads the acceptance phase's handover record; `TC-12` states the red list is recorded in the phase handover. No new path appears in a verify slot. |
| RFIND-06 | `PH-07` verify cites provider, harness and metrics suites | HOLDS | `PH-07.verify` lists `typecheck`, `structure`, `checks`, `boundaries`, `provider-suite`, `harness-suite`, `metrics-suite`, matching `PH-07-S03`'s "structure, checks, provider, harness, metrics and boundary gates". |
| RFIND-07 | `scope.in` and `AC-03`/`PROOF-03`/`TC-03` name the `spend --amplification` cost line | HOLDS | `scope.in` ends with "The spend --amplification human view rendering its cost line on the same figure and basis as the machine payload"; `AC-03`, `PROOF-03` and `TC-03` all name the amplification cost line beside the digest cost line. The view renders through `packages/core/src/domain/spend-text.ts` (`amplificationLines`), which `PH-02` modifies. |
| RFIND-08 | Positive calls count on the nominated seat row and positive window billable-call count | HOLDS | `AC-07` requires "the nominated seat's role row carries a positive calls count"; `PROOF-07` requires that plus "the window's billable call count is greater than zero"; `TC-07` requires the positive seat calls count and "no window step is excluded as other-lane". A positive seat calls count with no other-lane drop entails a positive billable count, so `TC-07` exercises the proof predicate. |
| RFIND-09 | `API-4` names `provider.budget.unreconciled` | HOLDS | `API-4` reads "fourteenth announcement code provider.budget.unreconciled"; `AC-08` pins fourteen codes; the delivered `ANNOUNCEMENT_CODES` uses the same dotted convention. |

## Notes

- **DEC-11 (structure-gate scope) — judged declared and honest; it does not hide coverage this change needs.**
  - The `structure` command cites exactly 21 structure files (verified by parsing `work.commands.structure.argv`: 21 test paths). The full battery is 228 structure test files (`ls tests/structure/*.test.ts | wc -l` = 228), matching DEC-11's "228-file" figure.
  - The 21 files carry the modules and pin carriers this change can move: spend, telemetry (contract+imports), provider (contract, budgets, surface, composition-absence), metrics, brief, retro, dispatch, harness-imports, status, content-inventory, port-contract-inventory and build-artifact-entry. `content-inventory.test.ts` covers the per-file executable-export allowlists, including `core/src/app/dispatch-lane.ts`, and `port-contract-inventory.test.ts` covers the contract export surface this change widens.
  - The full battery is genuinely retained: `pnpm check` runs `pnpm test` (whole battery) and CI runs `bun test tests/structure` (`.github/workflows/ci.yml:411`) and `pnpm check` (`:510`). DEC-11 states this consequence explicitly. The declared residual — an out-of-set structure invariant caught at quality gates/CI rather than at a phase — is acceptable and recorded, not hidden.
  - The measured rationale is consistent with the policy: `COMMAND_POLICY_RUN_TIMEOUT_MS = 120_000` (`packages/adapters/src/host/command-policy-runner.ts:31`). The scoped set is the right trade against a hard per-command bound; the full battery remains the gate-of-record elsewhere.
- **Residual observation (not a blocker, not a finding).** `doc/spec/features/feature-telemetry-v2.md:35` currently states that `lane` comes from the command-audit claimed identity, and `DEC-06`/`DEC-10` move the lane to the durable dispatch lane record. `PH-06-S02` schedules the telemetry-page rewrite and `goal.docs` lists the page, so the drift is declared and planned, not silent. However, `AC-09`/`PROOF-09`/`TC-09` pin `feature-spend.md`, `feature-provider-engine.md`, `feature-harness-adapters.md` and the global retired-spend rule only; they do not independently pin the telemetry page's lane-substrate sentence. The doc-syncer phase and the reviewer carry it. Recorded for the reviewer; it does not fail a readiness facet because the plan lists the doc (`plan_doc_update_coverage`), the change declares the supersession (`decision_capture`) and the update is scheduled in the phase that owns it (`plan_coverage`).
- **Gate evidence verified at revision 16, not taken on trust.** `jaiship lint change GH-378` returned `verdict: pass`, reached `measures`, 0 findings; the recorded `change.lint.v1` event at `b43c24422a` has all nine gates `pass`. `TMPDIR=$PWD/tmp/tmpdir jaiship preflight GH-378` returned `verdict=pass checks=7 misses=0`, 58 cited commands ran `exit 0`; the recorded `change.preflight.v1` event at `b43c24422a` has citations/versions/commands/literals/gates/obligations `pass` and `typed-block` `skipped`. `jaiship plan validate GH-378` returned `verdict=valid`, `artifact=yaml:chg-GH-378-contract.yaml`, `tier=full`, `readyForDevelopment=true`. `jaiship review rounds allowed GH-378 --reader pre-code-reader --round 2` returned `allowed=yes material_findings=2 ceiling=3`.
- **Known product defect (GH-473), not an artifact defect.** `preflight` records `typed-block: skipped` because GH-378 carries no typed block; the workflow guard `preflightPassed` requires every gate entry to be `pass`, so the fold cannot leave `preflight` and `pre_code_read` is unreachable. This round was authorised by the recorded question ref 1 default in `chg-GH-378-open-items.yaml`. The `review verdict` primitive has no workflow-state guard (`packages/cli/src/commands/review.ts:446-494`), so the round-closing verdict lands; the fold itself remains at `preflight`. This is not raised as an artifact finding.
- **Evidence is at revision 16.** Every section used here (goal, facts, criteria, decisions, proofs, work, flags, notes) was served at revision 16, and source/spec checks were read at `b43c24422a`; round-1 evidence was not reused across the revision change.
- Ticket requirements re-checked at the delta: required behaviour 3 (work item, phase, lane, role, model) is now carried by `AC-07`; required behaviour 2 by `AC-05`/`AC-06`; behaviour 1 by `AC-01`/`AC-02`/`AC-03`; behaviour 4 by `AC-04`; and the ticket's four acceptance bullets map to `AC-01`, `AC-05`/`AC-06`, `AC-07`, `AC-02`. The `contract` and `data` add-ons remain in place (AC-15/PH-09 consumer check; AC-13/PROOF-13 older-reader tolerance; AC-14/PROOF-14/PH-07-S02 concurrency rehearsal; AC-12/PH-08 acceptance-first).
