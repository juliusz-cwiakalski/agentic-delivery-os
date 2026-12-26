# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-658
Date: 2026-12-26
Pause Required: yes (owner-only confirmation/sign-off for the `irreversible` flag on the declared `.changeset/**` path)

## Facet Summary
- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Reproduced / Verified Facts
- Change folder `doc/changes/2026-12/2026-12-26--GH-658--durable-battery-run-identity/`, contract revision 3; `jaiship context bundle GH-658 --for pre-code-reader --ref GH-658` reports shape=phased, flags=contract, first-of-a-kind, thin-coverage, bundle `sha256:beebe6452cfc08c62eaac170699bd9450c1333fdf1571755644eace9e27ce57c`; `missing: ticket — the tracker read was not supplied` (GITHUB_TOKEN not exported in this shell). The bundle served the section index only, so the seven sections were read with `jaiship context get GH-658 --section <id> --role pre-code-reader --ref GH-658` (the same tooling gap recorded in GH-545/GH-581 readiness reviews; not re-raised as a finding).
- Ticket loaded directly with `GITHUB_TOKEN="$(gh auth token)" gh issue view 658 --repo juliusz-cwiakalski/agentic-delivery-os --comments`: OPEN, labels change/priority:high, milestone `M6: Efficient change delivery`; 5 acceptance criteria, scope, out-of-scope, not-to-do, NFRs, risk surfaces and owner retention decision (newest 200 runs per project, older terminal rows pruned on append, lowering later) read; two owner comments (superseded first ready record, revalidated second: ownership proven or unknown held pending safe reconciliation).
- Ticket behaviours reproduced as to current state by reading source: `packages/adapters/src/file/gate-battery-slots.ts` holder `{changeRef, pid, acquiredAt}`, `wx` slot files, `.lock`, `publishHolder` rename, `reapDeadHolders` on `isAlive(pid)` and `release` removing the file; `packages/cli/src/commands/verify-gates.ts` admits the per-lane marker, polls `gateBatterySlots.acquire` at `GATE_BATTERY_POLL_INTERVAL_MS` 5000 with no run ID allocated before waiting and no run ledger, runs `quality.runAggregate` once, records `recordRun`, diagnostics and `gate.outcome`, releases the lease in `finally`; `packages/cli/src/production.ts` composes `createGateBatterySlotStore({hostRoot, pid: facts.processId ?? process.pid, isAlive: (pid) => processPort.isAlive(pid)})`, appends `<stateDirectory>/quality-gates-runs.jsonl` mode 0600, and runs `harnessSpawnRunner` foreground with no process-tree seam; `packages/core/src/contracts/verify-gates.ts:369-388` declares only the slot lease/acquisition/port types; the three specs state the delivered holder, dead-pid reaping and `quality-gates-runs.jsonl` with no run ledger (`feature-verify-gates.md:440-490`, `feature-state-layer.md:211,246`, `feature-quality-gates-and-pr.md:47`).
- `bun test tests/behaviour/gh-582-gate-battery-slot-contention.test.ts`: 3 pass, 0 fail, 69 expect() calls, 1.79 s (VFACT-09 reproduced). `pnpm typecheck`: exit 0 across core/adapters/cli/mcp/opencode/testkit plus `tests/types` and `tests/acceptance/tsconfig.verification-evidence.json` (VFACT-10 reproduced).
- `jaiship lint change GH-658`: verdict pass (warnings only); `jaiship plan validate GH-658`: valid, tier=full, readyForDevelopment=true; `jaiship preflight GH-658`: pass. `jaiship review rounds allowed GH-658 --reader pre-code-reader --round 1`: allowed=yes, ceiling=3.
- `jaiship contract classify GH-658 --paths packages/cli/src/commands/verify-gates.ts,packages/cli/src/production.ts,packages/adapters/src/file/gate-battery-slots.ts,packages/core/src/contracts/verify-gates.ts`: proposed the three active flags plus history proposals. Re-run with `--paths .changeset/gh-658-durable-battery-run-identity-minor.md`: `escalation inputs: 1 mapped path(s) the contract does not flag: irreversible .changeset/gh-658-durable-battery-run-identity-minor.md matches irreversible pattern .changeset/**`.
- `bun test tests/structure/event-state-additivity.test.ts`: 5 pass, 0 fail on base. `bun test tests/structure/changeset-additivity.test.ts`: 12 pass, 0 fail, 591 expect() calls on base (PROOF-09 expectedOnBase green reproduced).
- Not reproduced: real foreground caller-loss, process-tree termination, competing reconciler or failing-store behaviour (not implemented in this pre-code state; verified absent by source reading). A fact I could not check is a gap, not an assumption.

## Findings

1. RFIND-01 [material|major] decision_capture / contract — `chg-GH-658-contract.yaml#flags` (line 454), `.jaiship/config.yaml:247-250`, API-05, PH-03-S02, OQ-02
   Gap: PH-03-S02 and API-05 add `.changeset/gh-658-durable-battery-run-identity-minor.md`, and the surface map maps `.changeset/**` to `irreversible`, but `flags.active` is only `[contract, first-of-a-kind, thin-coverage]` and OQ-02 treats owner flags only as history proposals. `jaiship contract classify GH-658 --paths .changeset/gh-658-durable-battery-run-identity-minor.md` reports `escalation inputs: 1 mapped path(s) the contract does not flag: irreversible`; `irreversible` is in `CONTRACT_OWNER_FLAGS` (`packages/core/src/contracts/contract.ts:142`), so the aggregate `surface-map` step of `pnpm check` (`scripts/checks/surface-map.ts`) will report `change.map.protected` and exit 1 at PH-03-S03 ts-aggregate once the changeset lands, and the owner sign-off/rollback gate is unmet.
   Suggested remediation target: contract
   Suggested fix: owner confirms `irreversible` via `jaiship contract classify GH-658 --confirm irreversible --role owner` with the changeset path, adds it to `flags.active`/OQ-02, and records the owner gate and rollback add-on. Pause required.

2. RFIND-02 [material|major] plan_code_area_coverage — `chg-GH-658-contract.yaml#impactAnswers` (line 402), `tests/fixtures/events/state-additivity-baseline.json`, PH-01-S01, API-01
   Gap: PH-01-S01 adds the ledger schema constant `delivery.gate-battery.run.v1` to `packages/core/src/contracts/verify-gates.ts`, but the fail-closed contract-constant baseline is neither declared nor modified. `tests/structure/event-state-additivity.test.ts:13,21-43`, `tests/structure/cross-repository-contract.test.ts:341-366` and `tests/structure/supervision-additivity.test.ts:14,20-39` scan every contract `export const ... = "..." as const` whose name ends `_SCHEMA`, `_SCHEMA_ID`, `_PAYLOAD_SCHEMA`, `_RECORD_KIND` or `_KEY_PREFIX` and assert exact equality with `tests/fixtures/events/state-additivity-baseline.json`; `bun test tests/structure/event-state-additivity.test.ts` is 5 pass on base. Adding the mandatory schema constant (mirroring `QUALITY_GATES_RUNS_SCHEMA_ID`) turns all three red unless the baseline fixture gains the constant, yet the contract `impactAnswers` says `this change does not modify this file` and no phase path or cited command names it; `pnpm test` / ts-aggregate then fails at PH-03-S03.
   Suggested remediation target: contract
   Suggested fix: add `tests/fixtures/events/state-additivity-baseline.json` to PH-01 paths/steps and verify commands, correct the impactAnswer, and record the new constant in the baseline.

3. RFIND-03 [material|minor] fact — `chg-GH-658-contract.yaml#DEC-05` (line 80), `packages/core/src/config/catalog.ts:485`, `defaults.ts:95`, `production.ts:7785`, `doc/spec/features/feature-verify-gates.md:442`
   Gap: DEC-05 names the preserved host slot limit key as `verify.max-concurrent-gates`, but the shipped configuration key is `verify.max-concurrent-gate-batteries` (catalog, defaults, production composition, current-truth spec and the GH-582 contract agree). The decision meant to ground the surviving constants rests on a false config identifier, and PH-03-S01 spec reconciliation could copy the wrong key into current-truth docs.
   Suggested remediation target: contract
   Suggested fix: correct DEC-05 to `verify.max-concurrent-gate-batteries` and ensure PH-03-S01/doc-conformance state that exact key.

4. RFIND-04 [material|major] cross_artifact_consistency / spec_completeness — `chg-GH-658-contract.yaml#NG-01` (line 37), `packages/core/src/contracts/verify-gates.ts:259-275`, API-01/API-03/API-05, PH-01/PH-02/PH-03
   Gap: the ticket GH-656 Related line says "Its diagnostic artifact joins this run identity; read now", but NG-01 line 37 downgrades this to "GH-656's diagnostic artifact may join the run identity", and no API, criterion, proof or work step adds a run-id link to the diagnostics artifact: `QualityGatesDiagnostics` and the checkpoint write carry no `runId`, `recordDiagnostics` has no run-id input, and the contract never mentions the diagnostics document. Left as it is, all gates and AC-01..06 can pass while the ticket-stated join is unimplemented.
   Suggested remediation target: contract
   Suggested fix: either require the additive `runId` (or run link) on the diagnostics document/checkpoint written under the same run ID in API-01/API-03/PH-01-S03/PH-02-S03 with a criterion/proof (extend AC-01/PROOF-01 or AC-06), or record an explicit owner-confirmed exclusion of that ticket sentence; do not leave "may join".

5. RFIND-05 [useful|minor] spec_completeness / contract — ticket NFR observability, latency/load and availability/cost; goal/API-02/DEC-01/DEC-03/NG-03, PROOF-01/PROOF-03/PROOF-07
   Gap: observability (run id, slot, state, elapsed and result readable), latency/load (bounded appends before wait, acquisition and terminal add no aggregate work or poll loop) and availability/cost (no daemon, timer or detached process) are stated in the contract/goal, but no criterion or proof predicate asserts them: PROOF-01 asserts run state and terminal transitions without asserting slot, elapsed and result fields are readable; no proof asserts bounded append work or no added poll loop beyond TC-07's existing poll floor; no proof asserts no timer/daemon/detach.
   Suggested remediation target: contract
   Suggested fix: add these assertions to AC-01/AC-03/AC-05 or PROOF-01/PROOF-03/PROOF-07 predicates.
   Non-material reason: material only if an implementation could add a timer, daemon or poll loop, or drop slot/elapsed observability fields, while AC-01..06 and all proofs still pass; NG-03/API-04/DEC-03 forbid the timer/detach and TC-02/TC-07 keep spawn-once and the poll floor.

6. RFIND-06 [useful|minor] plan_doc_update_coverage / contract — `doc/guides/change-lifecycle.md:418`, `doc/planning/oss-tooling/cli-command-registry.md`, `tests/checks/doc-conformance.test.ts:11143-11215`
   Gap: goal.docs/API-05/PH-03 reconcile only feature-verify-gates.md, feature-state-layer.md and feature-quality-gates-and-pr.md, but two other current-truth pages pinned by the delivered GH-582 doc-conformance rows (`GH582_PAGES` required phrases) state the slot holder `{ changeRef, pid, acquiredAt }`, dead-pid reaping and release: `doc/guides/change-lifecycle.md:418` and `doc/planning/oss-tooling/cli-command-registry.md`. After GH-658 those pages still describe the legacy holder shape and PID-only reaping as the whole rule while new holders carry run/process-tree identity and PID reuse, unknown liveness or elapsed TTL never authorize release.
   Suggested remediation target: contract
   Suggested fix: add both pages to goal.docs/PH-03-S01 and update their recorder prose while preserving the GH-582 required phrases.
   Non-material reason: material only if a doc-conformance pin required the new GH-658 wording on those pages or their legacy-only wording contradicted the delivered rule; the GH-582 required phrases stay true for legacy holders (DEC-02) and no gate checks the pages for GH-658.

7. RFIND-07 [useful|minor] plan_code_area_coverage / contract — `tests/checks/config-default-positions.test.ts:409-466`, `tests/behaviour/verify-gates-output.test.ts:444,646,943`, `tests/acceptance/gh-657-quality-gates-admission.acceptance.test.ts:438-470`, `tests/acceptance/capsule-additive-keys.acceptance.test.ts:784-800`
   Gap: existing undeclared suites construct the recorder without the new seams and would break if the new adapter options or handler fields are required rather than optional/legacy-defaulted. `tests/checks/config-default-positions.test.ts:409-413` calls `createGateBatterySlotStore({hostRoot, pid, isAlive})` and its qualityGates runtime at 442-466 omits ledger/process-tree fields; the other three suites build `qualityGates` without them; all are absent from phase paths/cited commands and their impactAnswers say not modified. If options or `VerifyGatesQualityRuntime` fields become required, these suites fail at `bun test` (bun does not typecheck) or the handler refuses, turning `pnpm test` / ts-aggregate red.
   Suggested remediation target: contract
   Suggested fix: declare these paths to the relevant phase or state explicitly in API-02/API-03/PH-02 that new options/seams are optional with legacy default behavior.
   Non-material reason: material only if new store options or handler seams are required with no legacy fallback so these undeclared suites fail or stop composing the recorder.

## Notes
- Pause Required: yes — owner confirmation of `irreversible` (RFIND-01) is outside the agent's authority.
- Findings recorded one by one with `jaiship review finding add GH-658 --round 1 --raised-by pre-code-reader` (RFIND-01..RFIND-07; RFIND-04..RFIND-07 recorded after state.lock.busy retries); the installed revision's `review` family has no `add-batch`.
- Round record commit: `5c94b5067` (`feat(review): record fail review verdict`); findings commits precede it on `feat/GH-658/durable-battery-run-identity`.
- State left: workflow state `pre_code_read`; `review finding list GH-658` lists RFIND-01..RFIND-07; no source code or contract was edited; no workflow reopen/next was run by this reader. Reopen `contract` naming a material finding (e.g. `jaiship workflow reopen GH-658 contract --reason RFIND-01`) then re-enter `pre_code_read`; a further round is earned by this round's material findings.
