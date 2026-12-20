# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-616
Date: 2026-12-19
Pause Required: no

Reader: pre-code-reader, round 1. Bundle read at `shape=phased flags=contract, thin-coverage, data, protected-path, irreversible state=pre_code_read revision=5 bundle=sha256:4d119a9a250888608287c8af0bc150d8a0174f89fdfa0dc19f2b7e355bd4a46a` (`missing: none`; one tool warning, `words-per-criterion` on `criteria`). The ticket was read directly from the tracker.

## Facet Summary
- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Findings: 8 raised in one batch (commit `a59736944`) — 1 material (RFIND-01), 6 useful (RFIND-02, RFIND-03, RFIND-04, RFIND-05, RFIND-06, RFIND-08), 1 cosmetic (RFIND-07). By root cause: (a) RFIND-01 material — the refusal text a caller reads is assembled in an undeclared file and is not covered by any criterion, proof or step; (b) RFIND-02 useful — the goal, scope, API-2 and squash message over-claim "every state.lock.busy refusal" against DEC-02's central-refusal scope; (c) RFIND-03 useful, process — owner gates not materialized, protected-path deep review unscheduled, RSK-02 and the note state a present fact that does not hold; (d) RFIND-04 useful — DEC-04 describes the pre-classification flag state; (e) RFIND-05 useful — the frozen GH-543 boundary sentence is preserved unconditionally; (f) RFIND-06 useful — the contract flag's consumer check is cited only in PH-05; (g) RFIND-07 cosmetic — two 30 s wall-clock production cases; (h) RFIND-08 useful — the existing `numericField` regex also matches the new `maxWaitMs` key.

## Reproduction performed
- Loaded ticket `GH-616` with `gh issue view 616 --json …`: labels `bug`, `change`, `priority:high`; milestone `M6: Efficient change delivery` (number 7); four acceptance criteria; scope, out-of-scope list and the three "not to do" rules; non-functional "Observability: the refusal names the effective bound and the largest askable wait"; done boundary "the lifted clamp, the refusal text, the role guidance, and the green suite are demonstrated"; zero comments. VFACT-01 holds.
- Read the bundle header and the eight sections with `jaiship context get GH-616 --section <id> --role pre-code-reader --ref GH-616`. `jaiship brief change GH-616` reports the read telemetry over target (3 bundles, 9 fetches) — the over-read is the reader's, not a finding against the change.
- Established the ticket's mechanism by file reads: `packages/cli/src/entrypoint.ts:319-335` (`resolveFenceWait`: flag, then a valid environment value, then 8,000 ms, capped at 30,000 ms; `0` stays `0`) resolved at `:589` before the step verb is read at `:634`; `packages/cli/src/production.ts:914-936` (`productionStateOptions` takes `min(requested, maxFenceWaitMs)`) and `:3878-3885` (the `step done` composition passes `maxFenceWaitMs: STEP_DONE_FENCE_WAIT_MS`); `packages/core/src/contracts/step.ts:79-94` (2,500 and the 6,000 / 29,000 bounds); `packages/core/src/state/index.ts:396,399` (8,000 and 30,000) and `:1939-1945` (the busy location carries `path`, `attempts`, `bound`, `elapsedMs`); `packages/core/src/contracts/state.ts:76-86`; `packages/cli/src/index.ts:825-853` (envelope projection). VFACT-02 … VFACT-06 hold.
- Ran the reported behaviour: a scratch test outside the repository (`bun test` over a scratch file built from the GH-543 scratch scaffolding of `tests/structure/contract-production-composition.test.ts`; writes only under the repository's ignored `tmp/tmpdir` and the session temp directory), holding both the root and the change-shard fence of a scratch state root:
  - A — composer invocation fact `fenceWaitMs: 10000`: exit 2, `state.lock.busy`, `bound 2500`, `elapsedMs 2500`, wall 2,548 ms, `attempts 10`.
  - B — `step done … --wait-ms 10000` through `runEntrypoint`: exit 2, `bound 2500`, `elapsedMs 2500`, wall 2,530 ms.
  - C — `STATE_FENCE_WAIT_MS=10000` through `runEntrypoint`: exit 2, `bound 2500`, `elapsedMs 2500`, wall 2,520 ms.
  - D — unasked `step done`: exit 2, `bound 2500`, `elapsedMs 2501`.
  - The JSON error keys are `code, category, retryable, consequence, remediationHint, summary, bound, attempts, elapsedMs` — no `maxWaitMs`.
  - E — human (non-JSON) mode prints `state.lock.busy` and `summary: state.lock.busy; bound 2500; waited 2500 ms; attempts 10`; `error.summary` carries the same string in JSON mode. The string is built by `stateBatchDetail` at `packages/cli/src/edge.ts:1274-1283` and reaches `step done` through `packages/cli/src/commands/step.ts:771`.
  The ticket's steps 1 to 3 and its three "what is already known" code facts are reproduced (RFIND-01 rests on E).
- Ran, all policy-admitted and green on the merge base: `bun test` over `state-fence-wait`, `state-telemetry`, `agent-role-conformance`, `contract-plugin-current` and `content-inventory` → 75 pass, 0 fail; `bun test tests/checks/doc-conformance.test.ts` → 140 pass; `bun test tests/structure/contract-production-composition.test.ts -t 'GH-543 production step done bounded fence wait|GH-543 fence-wait clamp is scoped to step done'` → 2 pass; `pnpm typecheck` → exit 0.
- Read: `jaiship plan validate GH-616` → `verdict=valid artifact=yaml:chg-GH-616-contract.yaml tier=full readyForDevelopment=true`; `jaiship review rounds allowed GH-616 --reader pre-code-reader --round 1` → `allowed=yes`; `jaiship review finding list GH-616` → 0 before this round; `jaiship workflow status GH-616` → `pre_code_read`, shape phased; `jaiship brief change GH-616` → every flag line with its add-ons, `open items: none`, `missing: open-items, handover`; `jaiship blockers list GH-616` → revision 0; `events.jsonl` → lint (sequence 15) and preflight (sequence 16) at head `2defe055d`, which is revision 5, all gates `pass` (lint warns on `paths`, `commands`, `measures` with no recorded detail); `change.classified` at sequences 10 and 11.
- Live demonstration while recording this round: the first `jaiship review finding add-batch GH-616 … --wait-ms 30000` refused with `state.lock.busy; bound 30000; waited 30000 ms; attempts 64` (exit 2) while six other lanes wrote on this host; one re-run landed `a59736944`. The product's own printed refusal names no largest askable wait.
- Checked and found no gap: only `.opencode/agents/coder.md:98` carries the busy retry loop (all of `.opencode/agents` and `.opencode/commands` searched); no page outside the ten `goal.docs` pages states the step done clamp, 2,500 ms or the retry loop; no existing check pins the clamp sentences or the "once more" wording — only `GH543_BOUNDARY` and the token `STEP_DONE_FENCE_WAIT_MS` 2500 ms (`tests/checks/doc-conformance.test.ts:4988-4996`); no golden or deep-equal test pins the busy envelope key set; the shard composition delegates acquisition to the central store, so the `step done` busy refusal comes from `acquireFence`; the breach evaluation is a pure list and gates nothing (`packages/core/src/domain/step-state.ts:236-246`, DEC-05 holds); PH-01 is first in array, PH-id and dependency order with executor `acceptance-author` and the acceptance path declared `edit: add`; the toolsmith authoring follows GH-436 DEC-18 (the phase-level declaration lets the phase commit stage the authored definition); `requiredForMerge: false` on the gate proof is precedent (11 of the 57 December contracts); the MCP and OpenCode packages project no busy envelope field; `tests/behaviour/state-fence-cli.test.ts` (named by the ticket's context map) asserts exit codes and a byte-identical store, not the envelope shape.
- Could not reproduce (recorded as gaps, not assumptions): the ticket's window counts (980 busy answers, 17 of 17 sessions, the coder session's 18 loops and 259 attempts) and the one-lane `commit` reading — both come from the delivery retrospective outside this lane; the CI `ts-aggregate` job on base — `pnpm check` is outside the command policy, so it is read through the recorded preflight and the lifecycle gate only; the detail of the three lint warnings — `lint change` appends an event, so it was not re-run; who authorized the owner-role classification of `data`, `protected-path` and `irreversible` — not observable from the repository; the full `contract-production-composition` suite — only its two held-fence cases were re-run.
- Not re-raised: `review finding add-batch` is implemented and routed but absent from the usage block and the command reference — already recorded as a process finding on GH-611.

## Findings

1. [material|major] RFIND-01 spec_completeness (also cross_artifact_consistency, plan_code_area_coverage, decision_capture) — `packages/cli/src/edge.ts:1274-1283`; `chg-GH-616-contract.yaml`#AC-04 (63), PROOF-04 (122), AC-06 (65), DEC-02 (98), PH-02-S05 (185)
   Gap: ticket AC2, the observability NFR and the done boundary ("the refusal text") require the `state.lock.busy` refusal to name the effective bound and the largest askable wait. The refusal a caller reads — the human line and `error.summary` — is built by `stateBatchDetail` from `location.bound`, `elapsedMs` and `attempts` only (reproduced: `state.lock.busy; bound 2500; waited 2500 ms; attempts 10`). `packages/cli/src/edge.ts` is declared in no phase; AC-04, PROOF-04, TC-04, AC-08 and TC-07 assert only the store location and the `--json` envelope; PROOF-04's `notProven` drops human rendering with no DEC or OQ. As contracted, the delivered refusal text omits the cap while AC-06 pins ten pages to "the state.lock.busy refusal naming effective bound and maxWaitMs 30000", and only `coder.md` gains guidance (OQ-03), so the loops the ticket counted behind `review finding`, `commit`, `workflow next` and `contract revise` get no in-band signal.
   Suggested remediation target: contract
   Suggested fix: declare `packages/cli/src/edge.ts` in PH-02-S05 and extend AC-04, PROOF-04, TC-04 and TC-07 so the refusal detail names the largest askable wait beside bound, waited and attempts; or record a DEC/OQ that the printed detail stays unchanged and narrow AC-06's wording to the JSON envelope.

2. [useful|minor] RFIND-02 cross_artifact_consistency — `chg-GH-616-contract.yaml`#goal.statement (16), scope.in (32), API-2 (38), squash commitMessage (13)
   Gap: all four say every `state.lock.busy` refusal location and envelope names the effective bound and `maxWaitMs`, while DEC-02, the semantics note and PH-02-S05 change only the central `acquireFence` refusal; `packages/core/src/state/index.ts:1187,1190,1951,1954,1980,1988,1992`, `state/shard/composition.ts:271,312,537,556,609,652`, `state/retro-sidecar.ts:459,539`, `state/daemon-lock.ts:85,102,112` and `packages/adapters/src/file/capsule.ts:235` refuse with a path-only location, so the squash message would record an untrue claim. Would be material if a proof or a TC-06 pin asserted the claim for every `state.lock.busy` refusal.
   Suggested remediation target: contract
   Suggested fix: narrow the four sentences to the state-store fence-wait (`acquireFence`) refusal and its CLI envelope.

3. [useful|minor] RFIND-03 process — `chg-GH-616-contract.yaml`#RSK-02 (324), note `definitions-dispatch-and-flags` (330)
   Gap: `jaiship blockers list GH-616` answers revision 0, the open-items store is missing, and the brief shows `irreversible unmet: a rollback plan, sign-off` beside `open items: none`, while RSK-02 and the note state that the protected-path and irreversible owner gates are materialized and signed by the owner; nothing schedules the protected-path "a deep review" add-on that is due by the review state. Sign-off is due by `pr` and `dod` guards `ownerGatesCleared`, so delivery is not blocked now.
   Suggested remediation target: PM (typed command and open item)
   Suggested fix: run `jaiship blockers sync GH-616` before delivery so the irreversible sign-off is a typed owner gate, record the deep review for the `review_fix` phase, and reword RSK-02 and the note to the planned tense.

4. [useful|minor] RFIND-04 decision_capture — `chg-GH-616-contract.yaml`#DEC-04 (102)
   Gap: DEC-04 states that the contract writes `flags.active` and `flags.removed` empty and that the stored contract has empty `flags.active`; revision 5 stores five active flags confirmed by the `change.classified` events of sequences 10 and 11. Would be material if a reader or check took DEC-04's consequence as the current flag set.
   Suggested remediation target: contract
   Suggested fix: revise DEC-04's consequence to name the confirmed flags, the classifying roles and the owner gates that remain.

5. [useful|minor] RFIND-05 system_spec_consistency — `tests/checks/doc-conformance.test.ts:4988`; `chg-GH-616-contract.yaml`#DEC-07 (108), PH-04-S03 (238)
   Gap: DEC-07 and PH-04-S03 preserve the frozen `GH543_BOUNDARY` sentence "the 2500 ms per-batch fence wait bound (`STEP_DONE_FENCE_WAIT_MS`) sits within `stateWriteMs` 6000 ms" verbatim on nine pages, but after the lift it holds only for a caller asking nothing (DEC-05, RSK-01), so each reconciled page keeps an unconditional sentence beside the new lift statement while AC-06 demands no old unconditional wording. Would be material if TC-06's stale-phrase detection had to flag the frozen sentence or the reviewer read it as contradicting AC-06.
   Suggested remediation target: contract
   Suggested fix: have PH-04-S03 state the unasked-caller qualifier in the sentence beside the frozen one and have TC-06 pin that qualifier, keeping the frozen phrase byte-identical.

6. [useful|nit] RFIND-06 plan_coverage — `chg-GH-616-contract.yaml`#PH-05-S02 (261), PH-02-S05 (185)
   Gap: the `contract` flag's "a consumer check" add-on is discharged only by `cmd-inventory` cited in PH-05-S02, three phases after PH-02-S05 adds `maxWaitMs` to `StateSafeLocation`, and it is framed as confirming that no export moves; the GH-540 and GH-568 precedents name the consumer check in the phase that edits the source. Would be material if a runtime consumer pinned the busy location key set.
   Suggested remediation target: contract
   Suggested fix: cite `cmd-inventory` (and `tests/structure/state-contract.test.ts`) in PH-02-S05's verify as the named consumer check.

7. [cosmetic|nit] RFIND-07 ac_quality — `chg-GH-616-contract.yaml`#TC-02 (130), TC-07 (135)
   Gap: both require a production `--wait-ms 60000` refusal against a held fence, which waits the full 30,000 ms cap and adds about a minute of wall-clock to every run of the two suites, each obligation leg and `ts-aggregate`, while the cap clamp is unit-proven by TC-03. Would be material if the gate or an obligation leg exceeded its time budget.
   Suggested remediation target: contract
   Suggested fix: keep one 30 s production case in the acceptance file and prove the 30,000 bound at the resolver or store level elsewhere.

8. [useful|nit] RFIND-08 test_traceability — `tests/behaviour/state-fence-wait.test.ts:24-38`
   Gap: the existing `numericField` helper returns the first number under a key matching `/bound|wait|deadline/i`, so the additive `maxWaitMs` key also matches; the reads at lines 240, 348 and 373 return `error.bound` only while it precedes `error.maxWaitMs` in key order.
   Suggested remediation target: delivery
   Suggested fix: when PH-02-S05 extends the suite, read `error.bound` and `location.bound` directly in those cases.

## Notes for the next reader
- The bundle's `words-per-criterion` warning comes from AC-06 and AC-07 each bundling several assertions (ten pages and four statements, the doc-conformance pins and the changeset shape; the whole CI chain); it is recorded here, not as a finding.
- The `.local/preflight-check-cache.json` still holds the revision-3 check reports (`7 criteria`, 43 commands, 22 paths); the revision-5 preflight is evidenced by the sequence-16 event alone.
- The tool's own behavior during this round is the ticket's case: one 30,000 ms ask refused after 30 s under six concurrent lanes, and the printed line gave no hint of a larger ask.
