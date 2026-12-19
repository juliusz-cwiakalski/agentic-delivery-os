# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-568
Date: 2026-12-16
Pause Required: no

Reader: pre-code-reader
Contract revision: 13 (`chg-GH-568-contract.yaml`), revised from revision 5
Bundle: `jaiship context bundle GH-568 --for pre-code-reader --ref GH-568` revision 13, bundle `sha256:80b40cd28f4286f754ed65cd3ff12ed8c0fcd8a116f97ddbb0dc0cd1c0dfdea7`, shape `phased`, flags `contract, thin-coverage, data, irreversible`, state `pre_code_read`, 49,510 bytes, 144 lines, words-per-criterion 198 (warning). The bundle again reported `ticket` missing; the ticket was read from GitHub Issues in round 1 and is unchanged (no comments).
Round authorization: `jaiship review rounds allowed GH-568 --reader pre-code-reader --round 2` -> `allowed=yes material_findings=5 large=yes ceiling=3 escalation=yes`.
Contract signals: `jaiship plan validate GH-568` -> valid (per PM); preflight pass 7 checks, 0 misses, 21 commands exit 0 (per PM; not re-run by this reader).

## Scope of this re-review

Targeted delta read, revision 5 -> 13, against the round-1 findings and the ticket. Every section changed (`contract show --since-revision 5`: criteria, decisions, facts, flags, goal, proofs, work). New identifiers: VFACT-15..21, DEC-12..14, API-10, RSK-01..05, PH-06-S06. Prior findings: RFIND-13 resolved by the PM; RFIND-07 and RFIND-14 accepted by the PM (expiry 2027-01-15).

## Round-1 findings against revision 13

- RFIND-01 (check-name granularity): addressed. DEC-12 declares the granularity, AC-02 adds the own-failure-collision vector, DEC-04 states the waiver conditions, RSK-05 records the residual and mitigation. Own refusal stays coherent (AC-05: own and unavailable-own refused for every principal).
- RFIND-02 (no production evidence for flaky and infrastructure): addressed. API-10 adds a bounded GitHub workflow-run/attempt read, VFACT-15 and VFACT-16 establish the base facts, DEC-03 derives every evidence field with caps, PH-03 declares `packages/adapters/src/github/client.ts`, `normalize.ts`, `tests/structure/provider-surface.test.ts` and `tests/behaviour/providers/github-evidence.test.ts`; cmd-ph03 runs them. No adapter operation token is added, which follows the delivered bounded-reader precedent (deploy-trace, log-excerpt, thread-discussion). Residuals are RFIND-17 and RFIND-18.
- RFIND-03 (wake audience and evaluator): audience and authority addressed (owner audience, per-mode merge authority in DEC-13, no coordinator wake claimed). The evaluator half persists as RFIND-15.
- RFIND-04 (rehearsal before implementation): addressed. PH-05-S05 carries the waiver half, PH-06-S06 the wake half with the test file in PH-06 paths and cmd-ph06; DEC-10 and AC-14 say the same.
- RFIND-05 (doc-conformance under `ts-test`): addressed. PH-06 verifies with cmd-ph06 and ts-typecheck only; PH-07 carries cmd-ph07 and ts-aggregate. Residual: RFIND-21.
- RFIND-06, 08, 09, 10, 11: addressed (event-taxonomy and loop-supervision pages in goal.docs and PH-07; dry-run rule in AC-06 and DEC-05; DEC-14 for the `held` naming; eligibility in AC-01; retro read source, cap and age rules in AC-08).
- RFIND-12 (route coder): AC-13 now states that a module-load red on the base is acceptable; left to the coder as the PM routed it.

## Verification performed (read-only)

- **Delta:** each section of revision 13 diffed by identifier against the round-1 capture; every added path exists on the base except the four declared new files.
- **Supervision on this clone:** `jaiship coordinator status` -> `coordinator coordinator-main state=stopped`; `jaiship loop status` -> `loop_running=no`. No dispatch, daemon, script or agent definition starts a coordinator or loop (search of `packages/*/src`, `scripts`, `.opencode`); the only starters are the `coordinator` and `loop` commands themselves.
- **`coordinator tick` is a full cycle:** `tick` claims the lease and runs `cycle(..., "collection", true, ...)` (coordinator-loop.ts:1503-1507, 1396-1409); `applyLifecycle` on every cycle spawns a session when none is live (coordinator-loop.ts:701-773), with the production prompt at production.ts:7923.
- **Lane tail:** the CI read precedes the pull request and the CI-only read appends no verification record (dispatch-prompt.ts:59; feature-merge-verify-deploy.md:9); the up-to-date tail runs no CI read; `evaluateHeadCi` answers a zero-run page `unknown/ci-no-runs` (verify-gates.ts:1469-1471).
- **Surfaces the wake claims:** status `typed-questions` reads the blocker ledger (edge.ts:3994-4000, domain/status.ts:1666-1706); board asks carry owner-audience questions only (`BoardAskFact`, owner-gate-sla.ts:374-385); the lane brief mirrors the typed-questions section (feature-blockers.md:239). `brief change` reads typed open items only, so "brief" holds for the lane brief, not the change brief.
- **Cross-shard reads:** `readRecords(prefix)` routes a prefix and composes across shards (state/shard/composition.ts:373-398; routing.ts:220-252), which API-08 relies on.
- **Standing decisions:** feature-loop-supervision.md:151 and TDR-0056 C-8 say the loop publishes no blocker question; `coordinator.collection-interval` defaults to 30 000 ms (feature-coordinator-supervision.md:379).
- **Not established:** whether any deployment runs a coordinator or loop supervisor by convention outside this repository; whether GitHub throttles the Actions reads below the general REST budget.

## Facet Summary

- spec_completeness: PASS — ticket scope 1 to 5 and the five done-when items map to AC-01..AC-16; the granularity deviation from "same test" is declared (DEC-12, RSK-05).
- ac_quality: PASS — useful notes RFIND-16 ("recorded failure" undefined), RFIND-17 (flaky reachability), RFIND-18 (per-tick evidence cost), RFIND-22 (AC-07 length).
- plan_coverage: PASS — every criterion appears in the criteria of the phase that delivers it; AC-14 is split between PH-05 and PH-06 and AC-12 between PH-06 and PH-07.
- test_traceability: PASS — PROOF-01..16 cover AC-01..16; RFIND-21 (useful) notes the acceptance run is no longer a cited command before PH-07.
- cross_artifact_consistency: FAIL — RFIND-15: no evaluator runs for a stopped lane without a supervisor, and the declared operator fallback is not a bounded evaluator.
- decision_capture: PASS — DEC-12, DEC-13, DEC-14 recorded; RFIND-19 (useful) proposes a decision record for the loop-boundary amendment.
- system_spec_consistency: PASS — API-10 follows the delivered reader precedent; the loop page contradiction is scheduled for PH-07 and carried by RFIND-19.
- plan_doc_update_coverage: PASS — twelve pages and four references declared; RFIND-20 (useful) names three omitted surfaces.
- plan_code_area_coverage: PASS — adapter, loop-supervisor and test paths are declared per phase.
- dod_defined: PASS — criteria and proofs define a testable Definition of Done; it would pass with the RFIND-15 gap.

## Findings

Recorded through the `review` family in commit `166a31945`: 8 findings, 1 material, 6 useful, 1 cosmetic. All route to the contract author through the PM.

1. [material|major] cross_artifact_consistency — DEC-13, DEC-01, API-01, AC-03, AC-07, RFIND-15 (RFIND-03 persists in part)
   Gap: a red open request is detected only where a supervisor ticks or an operator acts. On this clone no coordinator or loop runs and nothing starts one; the lane's CI read precedes the request and records nothing; eligibility needs a recorded ci-green failure; reads never evaluate; `coordinator tick` claims the lease and spawns a coordinator session when none is live.
   Suggested remediation target: contract — DEC-13, DEC-01, API-01, PH-03-S03, PH-06-S01
   Suggested fix: anchor the first observation where the request exists (the pull-request tail after creation or update, and `merge` when it records a ci-green failure at the request head), let the evaluator's own CI read at an open request's head be the observation, expose a pure evaluator pass; or have the owner accept a supervisor requirement.
2. [useful|minor] ac_quality — DEC-01, API-01, AC-01, RFIND-16: "recorded ci-green failure or workflow-start failure" names no record; under the strict reading the infrastructure path is circular.
3. [useful|minor] ac_quality — DEC-03, AC-02, RFIND-17: `flaky` is reachable only on fail-pass-fail sequences.
4. [useful|minor] ac_quality — DEC-03, DEC-13, RSK-03, RFIND-18: evidence pass re-read on every 30 s tick, about 190 requests per evaluation at the caps, no budget, re-read rule or risk entry.
5. [useful|minor] decision_capture — DEC-13, PH-06-S01, RFIND-19: the loop cycle would publish a question against TDR-0056 C-8; propose a scoped supersession.
6. [useful|minor] plan_doc_update_coverage — API-10, DEC-06, AC-12, RFIND-20: feature-provider-client-seeds.md:58, feature-blockers.md producers and the CEO merge rule are omitted.
7. [useful|minor] test_traceability — PROOF-13, TC-13, PH-06-S05, RFIND-21: the acceptance run is no longer a cited command before PH-07.
8. [cosmetic|nit] ac_quality — AC-07, RFIND-22: 198 words, about ten outcomes in one example.

## Decision routing

- `change`: all eight findings route to the contract author through the PM.
- `system`: RFIND-19 proposes a decision record amending TDR-0056 C-8 for the held-landing question.
- `needs_human_input`: none at this gate. If the contract author keeps the supervisor-dependent design, the owner must accept that interactive lanes rely on an operator-run evaluator; that is then a ticket amendment.

## Next

`jaiship workflow reopen GH-568 contract --reason RFIND-15`; after revision the change re-enters `pre_code_read` and round 3 (the ceiling) is requested with `jaiship review rounds allowed GH-568 --reader pre-code-reader --round 3`.
