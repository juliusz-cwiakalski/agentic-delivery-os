# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-582
Date: 2026-12-20
Pause Required: no

Contract revision: 7 (shape phased, flags contract, thin-coverage, first-of-a-kind, data, irreversible), state `pre_code_read`.
Bundle: `sha256:b2bcb29269c5fc51563b18f31db8e960eb2ebc44ce217f1ad3f7ca967b98030b` (`jaiship context bundle GH-582 --for pre-code-reader --ref GH-582`: size 26277 B, 73 lines; at this build the command reports the section index, so the seven sections were read with `jaiship context get GH-582 --section <id> --role pre-code-reader`; `ticket` was missing because the shell carries no tracker token, and the ticket was read with `gh issue view 582 --repo juliusz-cwiakalski/agentic-delivery-os`).
Plan source: `yaml:chg-GH-582-contract.yaml` (`jaiship plan validate GH-582`: verdict valid, tier full, readyForDevelopment true).
Tree read: HEAD `15a256b4` (merge base `6377c154`, the installed build). Prior readiness records: none; `jaiship review finding list GH-582` was empty before this round; round 1 allowed (`review rounds allowed`: allowed=yes, ceiling 3).

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Counts: 2 material (RFIND-01, RFIND-02), 6 useful (RFIND-03 to RFIND-08), 0 cosmetic. All eight are recorded in one `review.findings.raised` commit, `8fbb760c7`.

## Findings

Grouped by root cause. Ids are the recorded `RFIND-` identifiers (round 1, reader pre-code-reader).

### Material

1. [material|major] cross_artifact_consistency — `chg-GH-582-contract.yaml#work.phases[PH-01].steps[PH-01-S02]`, `#decisions[DEC-05]` — **RFIND-01**
   Gap: the plan tells the acceptance-author to "record the acceptance base leg once with `jaiship obligation run GH-582 --leg base --scope acceptance`". The runner recognises as acceptance obligations only those whose test file is under `tests/acceptance/` (`packages/core/src/domain/obligation-run.ts:191-197`). TC-01, TC-02 and TC-04 sit in `tests/behaviour/verify-gates-lifecycle.test.ts`, TC-03 and TC-05 in `tests/checks/`, and PROOF-05 is a refused `gate` slot, so the selection is empty: `selectObligationRunTargets` returns `change.ref.unresolved` "no obligation matches leg base scope acceptance" with nothing recorded (`obligation-run.ts:227-266`; `packages/cli/src/commands/obligation.ts:291-315` adds no fallback). A base leg without a scope selects the same empty set (`doc/spec/features/feature-verify-gates.md:639`). The role cannot return the base-leg status and evidence reference its process and output contract require (`.opencode/agents/acceptance-author.md:80`, `:87`), so PH-01, the first delivery phase, stalls on a role rule. The contract chose this deliberately ("no new test file exists", DEC-05) while following the ticket's test locations.
   Suggested remediation target: contract (work, proofs).
   Suggested fix: add a `tests/acceptance/*.acceptance.test.ts` carrier for TC-01 to TC-04, declared in PH-01 and cited by the proofs, as GH-542, GH-543, GH-568, GH-574 and GH-616 do, keeping the ticket-named files as the cases' home; or rewrite PH-01-S02 and DEC-05 to per-id base legs (`--leg base --id PROOF-nn`, the shape of the GH-545 `gate.run` records) and drop "once".

2. [material|major] plan_code_area_coverage — `chg-GH-582-contract.yaml#work.phases[PH-02].paths`, `#work.commands[cmd-pins]`, `#decisions[DEC-06]`, `#flags.risks[RSK-04]` — **RFIND-02**
   Gap: two closed-set pin suites go red from the declared edits, and neither fixture is a declared path or a verify vector.
   - `tests/structure/port-contract-inventory.test.ts:133-135` asserts that every export of every `packages/core/src/contracts` module equals `tests/fixtures/ports/v1-contract-inventory.json` in both directions; DEC-02, DEC-06 and PH-02-S02 add exported constants and port types to `packages/core/src/contracts/verify-gates.ts` and re-export them through `contracts/index.ts`.
   - `tests/checks/operator-contract-invariance.test.ts:78-79` asserts `catalogPaths(PRODUCTION_CATALOG).length` equals `tests/fixtures/dispatch/operator/contract-baseline.ts:178` `configurationKeyCount: 137`; DEC-01 adds one leaf under `verify` (138). The baseline's own comment log shows every key-adding change bumping it (GH-595 last).
   - Evidence: `bun test tests/checks/operator-contract-invariance.test.ts tests/structure/port-contract-inventory.test.ts` at `15a256b4` = 22 pass, so both are green today and turn red only from this change. DEC-06 and the RSK-04 mitigation name only capsule-contract, preflight-pass, verify-gates-suite-map-contract, content-inventory and inventory.json, and AC-05 enumerates the same set; the two suites are in no `bun test` vector, so they surface only at the PH-04 `ts-aggregate` gate, where `.opencode/agents/coder.md:214` refuses the fix until `jaiship contract path-sync`.
   - Associated trap: `tests/checks/queue-bounds.test.ts:116-118` refuses `capacity|bandwidth|concurrency|ci-slot` anywhere in `packages/core/src/config/defaults.ts`; the key name `max-concurrent-gate-batteries` is safe, a comment using "concurrency" is not.
   Suggested remediation target: contract (work).
   Suggested fix: declare both fixtures in PH-02, cite the three suites in `cmd-pins`, extend DEC-06 and RSK-04 to name them, and state the `defaults.ts` comment constraint in PH-02-S02.

### Useful (no facet fails)

3. [useful|minor] cross_artifact_consistency — `chg-GH-582-contract.yaml#flags.risks[RSK-02..RSK-06]` — **RFIND-03**
   Gap: RSK-02 says "flags.active is still empty pending PM contract classify, and owner gates for data and irreversible are not materialized yet", while revision 7 stores five active flags (commits `655da585d`, `040df65cc`); RSK-02 to RSK-06 statements are stored wrapped in literal double quotes.
   Target: contract (flags). Fix: restate RSK-02 against the stored flags and drop the quote wrapping.

4. [useful|minor] ac_quality — `chg-GH-582-contract.yaml#decisions[DEC-02]` — **RFIND-04**
   Gap: admission is reap, count live holders, then claim a unique holder file; count and claim are separate steps with no mutual exclusion, so two waiters (or three simultaneous starters) can both pass the count and both claim. TC-01 exercises one waiter only.
   Target: contract (decisions, criteria). Fix: make the claim the admission (numbered slot files claimed with `wx`) or guard reap, count and claim with one admission lock; add a two-waiter case.

5. [useful|minor] test_traceability — `chg-GH-582-contract.yaml#work.phases[PH-01]`, `#proofs.obligations[PROOF-01..04]` — **RFIND-05**
   Gap: the plan calls the acceptance tests "intentionally red" with `expectedOnBase: red`, but they are specified over seams absent on the base (real slot adapter, injected clock and sleep, wait-line sink), so the base leg classifies `ERROR` with redKind `unresolved-import` or `missing-symbol`, never `FAIL` with `assertion-failure`, the only red (`packages/core/src/domain/obligation-status.ts:173-175`; GH-545's base-leg records show that shape).
   Target: contract (work, proofs). Fix: state the expected base classification, or author the base-detecting cases to fail by assertion.

6. [useful|minor] decision_capture — `doc/decisions/TDR-0094-gate-outcome-reuse-and-ci-run-dedupe.md:120`, `:293` — **RFIND-06**
   Gap: DEC-04 adds a sixth optional key to the closed `gate.outcome` payload while TDR-0094 D-1.2 says "Exactly five optional keys are declared ... No other key is declared" and C-1 is "Negotiable: no"; the contract never cites the record and proposes no amendment.
   Target: decision record (route through `@decision-advisor`). Fix: cite TDR-0094 in DEC-04 and record the amendment or the explicit non-provenance note.

7. [useful|minor] system_spec_consistency — `doc/spec/features/feature-capsule.md:108`, `doc/spec/features/feature-config-layer.md:548-549` — **RFIND-07**
   Gap: AC-06 and PROOF-06 preserve "The five optional `gate.outcome` keys are the outcome's provenance" verbatim while the table row gains a sixth optional key, so the sentence then misstates the count; the queue-section sentence "No capacity, bandwidth, concurrency, or CI-slot key is declared or reserved" reads catalog-wide once the new key exists (it is not pinned).
   Target: contract (criteria, proofs) and the two pages. Fix: let the pins move to a precise sentence and qualify the queue sentence to the `queue` branch.

8. [useful|minor] spec_completeness — `chg-GH-582-contract.yaml#goal.nonGoals[NG-03]`, `#decisions.openQuestions[OQ-01]` — **RFIND-08**
   Gap: the limit covers only the `verify gates <ref> --quality-gates` recorder; `verify gate-run --tier full` runs the declared chain locally (`packages/cli/src/production.ts:4580-4584`), and a direct `pnpm check` starts the same battery with no slot. OQ-01 and NG-03 name only the merge battery, the `--head` read and `gate-run`.
   Target: contract (goal, decisions). Fix: name the uncoordinated starters so the docs state a recorder limit, not a host-wide guarantee.

## What reproduction established

- Ticket read: title, body (five acceptance criteria, scope, non-functional notes, known facts, owner default of two) and three owner comments on GH-582 (2026-12-17 ready note; 2026-12-18 measurement note; 2026-12-19 proposal to park and resume a slot wait with GH-596). GH-596 carries the matching 2026-12-19 comment, so NG-02's reference is accurate.
- Reported behaviour reproduced: `createVerifyGatesQualityHandler` awaits `quality.runAggregate` with no lock, slot, wait or clock before it (`packages/cli/src/commands/verify-gates.ts:774-938`, the run at 827-832); `grep -n -i slot` on that file returns nothing; the production wiring at `packages/cli/src/production.ts:6103-6167` composes no coordination; the aggregate is `bun run check` from the root manifest. Several batteries can run side by side on the base.
- `hostRoot` is the workstation root (`production.ts:3649-3658`, `packages/core/src/app/state-scope.ts:132`), so `<hostRoot>/gate-battery-slots/` is host-wide across checkouts and repositories: VFACT-06 holds.
- Ticket fact `aggregate-check-timed-out` on GH-561: reproduced, one `gate.outcome` with that reason at 2026-12-16T11:33:21Z in `doc/changes/2026-12/2026-12-16--GH-561--vulnerability-gate-moderate-only-audit/events.jsonl`.
- VFACT spot checks that hold: VFACT-01, VFACT-02 (`verify-gates.ts:142-160`, `774-938`), VFACT-04 (`catalog.ts:395-425`, `defaults.ts:82-84`), VFACT-07 (`bin-launcher.ts:103-145` is the one production composition path and passes no stream), VFACT-10 (only `capsule-contract.test.ts` and `preflight-pass.test.ts` pin the five optional keys; `contract-events`, `contract-light-card` and `t5-additive-rollback` pin required keys only). Every plan path marked `modify` exists at `15a256b4`; every path marked `add` is absent. `verify.gates.unavailable` and `config.value.invalid` exist (`packages/core/src/contracts/error-table.ts:766`), so NG-05 holds.
- Base runs at `15a256b4`: `bun test tests/behaviour/verify-gates-lifecycle.test.ts tests/checks/config-default-positions.test.ts` = 24 pass (the two acceptance files are green before PH-01); the two pin suites of RFIND-02 = 22 pass.
- Not reproduced: the retrospective measurements (twelve runs, 6.08 h, median 43 min; 27 calls, 8.1 lane-hours, p90 48 min; host load 15 to 25). They are not derivable read-only from this checkout; they motivate the change and no VFACT, criterion or proof rests on them.

## Decision routing

- RFIND-01, RFIND-02, RFIND-03, RFIND-04, RFIND-05, RFIND-07, RFIND-08: `change`, recorded in the contract by the author through the PM.
- RFIND-06: `system`, a recorded non-negotiable rule is amended; the PM delegates the record to `@decision-advisor`.
- No decision needs human input: the ticket body's criteria still ask for an in-call wait, and the owner's 2026-12-19 park-and-resume proposal is deferred to GH-596 by NG-02.

## Next

`jaiship workflow reopen GH-582 contract --reason RFIND-01` (RFIND-02 names the second blocking gap); after the revision, lint, preflight and `jaiship review rounds allowed GH-582 --reader pre-code-reader --round 2` before round 2 starts. The verdict was closed with `jaiship review verdict GH-582 --reader pre-code-reader --round 1 --verdict fail`.
