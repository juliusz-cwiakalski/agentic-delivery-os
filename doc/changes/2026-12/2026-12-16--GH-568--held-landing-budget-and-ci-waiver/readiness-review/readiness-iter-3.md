# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-568
Date: 2026-12-16
Pause Required: no

Reader: pre-code-reader
Contract revision: 15 (`chg-GH-568-contract.yaml`), revised from revision 13
Bundle: `jaiship context bundle GH-568 --for pre-code-reader --ref GH-568` revision 15, bundle `sha256:e42bbe05f1795439b61dec4e56ab8d7bd978593e19ecba4062c1b5b7d22408c7`, shape `phased`, flags `contract, thin-coverage, data, irreversible`, state `pre_code_read`, 56,621 bytes, 149 lines, words-per-criterion 236 (warning). The bundle again reported `ticket` missing; the ticket is unchanged since round 1.
Round authorization: `jaiship review rounds allowed GH-568 --reader pre-code-reader --round 3 --goal-changed` -> `allowed=yes material_findings=1 large=yes ceiling=3`. This is the ceiling round.
Contract signals: `lint change` 0 findings, `plan validate` valid and ready, preflight pass 179 checks, 0 misses, 24 commands exit 0 (per PM; not re-run by this reader).

## Scope of this re-review

Targeted delta read, revision 13 -> 15, against RFIND-15..22 and the ticket. Every section changed. New identifiers: VFACT-22..24, RSK-06, NG-09, PH-06-S07, cmd-acceptance.

## Round-2 findings against revision 15

- RFIND-15 (evaluator reachability): partly addressed. The pass no longer depends on a supervisor, coordinator tick or loop cycle (NG-09), and eligibility now uses the pass's own CI read. It persists as RFIND-23: the pull-request-tail anchors read CI at the instant the tail's last push restarts it.
- RFIND-16 ("recorded" failure undefined): addressed. A recorded ci-green failure is a `merge.gate-verification` record with matching `headSha` and a `ci-green` fail entry; a workflow-start failure is the observed `startup_failure` (VFACT-23).
- RFIND-17 (flaky unreachable): addressed. Episode-level flaky rule in DEC-03, API-02 and the new AC-02 vector.
- RFIND-18 (per-tick evidence cost): addressed. `MERGE_EVIDENCE_MAX_REQUESTS` 16 per pass, `HELD_EVIDENCE_REFRESH_MS` 300000 per-head cache, no supervisor tick. Residual: RFIND-27 (cap tightness).
- RFIND-19 (TDR-0056): addressed. No loop-cycle publication; `loop-supervisor.ts` and `coordinator-loop.ts` left the paths; the loop page stays in PH-07 to state the unchanged boundary.
- RFIND-20 (docs): addressed for provider-client-seeds, blockers and the CEO rule. The delta then added four commands with new behavior and one protected path; residuals RFIND-26 and RFIND-25.
- RFIND-21 (acceptance not a cited command): addressed. `cmd-acceptance` cited at PH-06-S05 and the PH-06 verify.
- RFIND-22 (AC-07 length): addressed for AC-07 (124 words); the cause moved to AC-01 (RFIND-28).

## Verification performed (read-only)

- **Pull-request tail order:** `push` reference page states the act runs after the phase-completion commit has landed, "so the commit pushed is the lane's actual last commit" (m4/commands/push.md:13-15). CI runs on every push to `feat/**` and `fix/**` and on `pull_request`, with no path filter, and cancels the superseded run for a non-integration ref (.github/workflows/ci.yml:8-18).
- **The ticket's own PR #560 (GitHub reads):** created 2026-12-15T23:45:40Z. After creation the lane pushed `fc60f65e4` (URL-note commit, 23:46:03Z) and `42d1fae0d` ("ci(workflow): record pr complete", 23:46:33Z). `fc60f65e4` carries zero check runs (superseded before any ran). `42d1fae0d` carries 26 check runs; the first started at 23:47:22Z, the first completed at 23:47:24Z, "TS vulnerability gate" failed at 23:48:02Z. So the evaluator invoked at the tail's `workflow next` or `push` would have observed no failing check-run, and no later command ran on that lane.
- **Classification of the declared paths:** `jaiship contract classify GH-568 --paths <all 94 declared paths> --role pm` (writes nothing) -> "escalation inputs: 2 mapped path(s) the contract does not flag": `protected-path` for `.opencode/agents/ceo.md` (pattern `.opencode/agents/**`, `.jaiship/config.yaml:263`) and `first-of-a-kind` for `packages/adapters/src/github/client.ts`. The aggregate check `scripts/checks/surface-map.ts` reports `change.map.protected` and exits 1 for an unflagged mapped path (lines 5-8, 212, 232); on the current tree it reads OK because no mapped file has changed yet. `jaiship brief change GH-568` shows no protected-path owner gate; open items carry only the irreversible sign-off.
- **Role rule:** `.opencode/agents/coder.md:78` ("Never author or edit an agent or command definition. A definition change is authored by `@toolsmith` under the PM's dispatch before the phase runs"), AGENTS.md:165, `CONTRACT_EXECUTORS` = coder, doc-syncer, acceptance-author (`packages/core/src/contracts/contract.ts:150`). Delivered precedent GH-473 touched ceo.md with `protected-path` active and a PM-read pre-dispatch note (its RFIND-02).
- **Facts:** VFACT-22, VFACT-23 and VFACT-24 read true on the base (workflow, push and verify-gates handlers; `MergeGateVerificationRecord` fields; the three omitted pages; loop boundary).
- **Workflow runs per head:** PR #560's current head carries three workflow runs (CI push, CI pull_request, PR base guard).
- **Not established:** how a provider sequences check-run creation after a push beyond PR #560's 49-second gap; whether a deployment outside this repository runs a supervisor.

## Facet Summary

- spec_completeness: PASS — the five scope items and five done-when items map to AC-01..AC-16; RFIND-23 is a reachability gap recorded under cross-artifact consistency.
- ac_quality: PASS — useful RFIND-27 (cap tightness), cosmetic RFIND-28 (AC-01 length).
- plan_coverage: PASS — every criterion appears in its delivering phase; `cmd-acceptance` covers TC-13 before PH-07.
- test_traceability: PASS — PROOF-01..16 over AC-01..16; TC-07 moved to `verify-gates-ci.test.ts` and runs in cmd-ph03 and cmd-ph06.
- cross_artifact_consistency: FAIL — RFIND-23 (tail anchors precede the CI result), RFIND-24 (two mapped paths unflagged, aggregate gate will fail), RFIND-25 (coder step authors an agent definition).
- decision_capture: PASS — DEC-12..14 stand; TDR-0056 C-8 is untouched, so no record is needed.
- system_spec_consistency: PASS — API-10 follows the bounded-reader precedent; NG-09 keeps the loop boundary.
- plan_doc_update_coverage: PASS — nineteen documents declared; RFIND-26 (useful) names the pages of the four commands that gained the pass.
- plan_code_area_coverage: PASS — adapter, command and test paths are declared per phase.
- dod_defined: PASS — criteria and proofs define a testable Definition of Done; it would pass with the three gaps above unproven.

## Findings

Recorded through the `review` family in commit `1c7688655`: 6 findings, 3 material, 2 useful, 1 cosmetic.

1. [material|major] cross_artifact_consistency — DEC-13, DEC-01, API-07, AC-07, PH-03-S03, RFIND-23 (RFIND-15 persists in part)
   Gap: the tail's `workflow next` and `push` run before CI exists on the final head (PR #560: push 23:46:33Z, first check run 23:47:22Z, failure 23:48:02Z); no evaluated-head definition, no CI wait, no later command on a stopped lane.
   Suggested remediation target: contract — DEC-13, DEC-01, AC-07, PH-03-S03, PH-06-S01
   Suggested fix: a bounded CI wait on the tail's final push before the pass, a post-tail trigger or timer, and an acceptance case for a red that lands after the last tail command.
2. [material|major] cross_artifact_consistency — flags, PH-03, PH-06-S07, RFIND-24 (route PM with the owner)
   Gap: `.opencode/agents/ceo.md` is a protected path and `packages/adapters/src/github/client.ts` a first-of-a-kind path, neither flagged; `change.map.protected` fails `ts-aggregate`; no protected-path owner gate.
   Suggested remediation target: classification — owner confirms `protected-path`, PM syncs the owner gate and decides `first-of-a-kind` with a VFACT.
3. [material|major] cross_artifact_consistency — PH-06-S07, RFIND-25
   Gap: a coder step edits an agent definition against coder.md:78, with no `@toolsmith` dispatch (precedent GH-473 RFIND-02).
   Suggested remediation target: contract — notes and PH-06-S07
   Suggested fix: a PM-read pre-dispatch note; the coder step regenerates the plugin and checks currency only.
4. [useful|minor] plan_doc_update_coverage — DEC-13, AC-12, RFIND-26: workflow, push and verify-gates reference pages, feature-workflow-family.md:103 and the dispatch-engine tail step are omitted.
5. [useful|minor] ac_quality — DEC-03, API-02, RSK-06, RFIND-27: the 16-request cap leaves 7 requests for run and attempt reads.
6. [cosmetic|nit] ac_quality — AC-01, RFIND-28: 236 words in one example.

## Decision routing

- `change`: RFIND-23, RFIND-25, RFIND-26, RFIND-27, RFIND-28 route to the contract author through the PM.
- `system`: none; TDR-0056 needs no amendment.
- `needs_human_input`: none at this gate. The owner must confirm `protected-path` (RFIND-24) and, if the supervisor-free design is kept, decide whether a wake that fires only on the next command satisfies ticket Scope 4.

## Next

This is the ceiling round: `review rounds allowed ... --round 4` is refused. `jaiship workflow reopen GH-568 contract --reason RFIND-23` reopens the contract; after revision the material findings RFIND-23..25 are resolved through the `review` family and the PM or the CEO decides past the ceiling, or the gap is escalated to the owner.
