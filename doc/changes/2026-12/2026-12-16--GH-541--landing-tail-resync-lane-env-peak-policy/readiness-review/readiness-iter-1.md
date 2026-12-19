# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-541
Date: 2026-12-16
Reader: pre-code-reader (round 1)
Pause Required: no
Contract: `chg-GH-541-contract.yaml` revision 8 — bundle `sha256:e5cffd5c8277fc574fffd1356e1e44e4cd396167d194cc4bb8299bc4380785e9`
Shape: phased — flags `thin-coverage`, `first-of-a-kind` — state `pre_code_read`
Findings commit: `f8fab9717e8b722162251d8d113b1e792df9fca8` (RFIND-01..RFIND-09, one `review.findings.raised`)

## Reproduction record

Read (no command outside the policy allowlist was needed beyond tracker reads):

| Ticket fact | Result | Evidence |
|---|---|---|
| Base profile declares a weekday 01:00–04:00Z peak window | reproduced | `.jaiship/config.yaml:158-162,196-197` (`preferenceChain.base: delivery`, buffers 1800/300 → 00:30–04:05Z; second window 05:55–10:10Z) |
| The `pm` seat refuses `source` | reproduced | `.opencode/agents/pm.md:12-63` — allowlist seat, no `source` allow (default deny) |
| Lane sessions lack the token; MCP reads another variable | reproduced | `packages/core/src/config/defaults.ts` four-entry environment; `harnessEnvironmentEntries` maps the ref name literally (`packages/cli/src/production.ts:5629-5647`); `.opencode/opencode.jsonc:47` reads `{env:GITHUB_API_TOKEN}` |
| Peak watch covers lanes, not sessions started outside a lane | reproduced | coordinator `runSessionEffect` and loop spawn/resume call the harness port directly (`production.ts:8016-8080`, loop `spawn`/`resume`); `ProductionCompositionFacts` carries no session delay |
| Re-sync is hand-run where `sync <ref>` is the typed verb | reproduced | `packages/cli/src/commands/sync.ts:37-48` one-ref grammar; the lane's sync is one completed merge per lifetime (below) |
| Nine merges in 24 h; PR-to-merge 1.5–3.7 h; GH-520 22.2 h | reproduced in order of magnitude | `gh pr list -R juliusz-cwiakalski/agentic-delivery-os --state merged --base main-tools` read: eight merges 2026-12-14T16:56Z..2026-12-15T02:27Z; PR #537 open 3.7 h; PR #524 open 22.2 h |
| 1,093 turns, 100 seat refusals (per-prefix split), 234 in-window turns, ≈0.31 USD | **not reproduced** | state telemetry; no command this lane's policy admits exposes per-session turn/refusal counts. Recorded in RFIND-05, which depends on the in-window split |

Contract facts VFACT-01..18 were spot-checked against the cited targets and hold. All declared paths exist on base (the changeset is `add`). `plan validate` = valid; `contract classify` = one proposal (`first-of-a-kind`, source=history).

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 3 material (RFIND-01, 02, 03) · 5 useful on the change (RFIND-04..07) · 2 useful process, out of scope (RFIND-08, 09) · 1 cosmetic clause folded into RFIND-03.

## Findings

1. [material|critical] spec_completeness — contract#AC-01, DEC-01, API-02, PROOF-01/03 (RFIND-01)
   Gap: `sync --open` reuses `runLaneSync`, whose sync iteration is the lane's one **completed** merge over its whole life (`packages/core/src/app/dispatch-lane-sync.ts:6-8,173,370-388`; `doc/spec/features/feature-dispatch-engine.md:437-445`). From the second landing every open lane answers `sync-budget-exhausted`, the lane's own `pr_creation` tail stops (`.opencode/agents/pm.md:484-491`), merge answers `merge.sync-required` (`feature-merge-verify-deploy.md:328`), and the open sync has also spent the iteration a fresh re-dispatch needs. Tracker read shows five base moves while PR #537 was open. No DEC/OQ/RSK names the budget.
   Suggested remediation target: contract
   Suggested fix: decide and specify the budget model for post-landing open syncs, reconcile the `queue.sync-budget-exhausted` admission row, add a DEC/OQ/RSK and a second-landing proof, and add the pages stating the one-iteration rule to `goal.docs`.

2. [material|major] ac_quality — contract#AC-02, API-06, DEC-04, PROOF-11/TC-11, PH-04-S01 (RFIND-02)
   Gap: the appended containing-form deny `*source *` is `^.*source .*$` under the pinned last-match-wins semantics (`tests/checks/pm-seat-permissions.test.ts:505-533`; `feature-agents-and-commands.md:70`), so it refuses every PM `jaiship *` command whose summary/reason/note contains "source " or "resource ". PROOF-11 has no free-text control.
   Suggested remediation target: contract
   Suggested fix: drop or narrow `*source *`, keep `source *` and `. *`, and add a negative control to PROOF-11/TC-11.

3. [material|major] test_traceability — contract#PROOF-03, PROOF-04, TC-03, TC-04, API-03 (RFIND-03)
   Gap: no proof drives a lane with a recorded worktree through `sync --open`'s production path; PROOF-04 is skip-only, PROOF-03 restates cases green on base (`dispatch-sync-real-git.test.ts:17-83`; `dispatch-sync-command.test.ts:97-121`) so its `expectedOnBase: red` is unsupported. Cosmetic, same cause: PROOF-14 names two jobs and one gate; PH-05-S02 is verified by a job that does not run its test (`ci.yml:76,83`).
   Suggested remediation target: contract
   Suggested fix: add a production-composition positive case (seeded lane + worktree + scripted open page → selected, synced in the worktree, verified there at full tier); correct PROOF-03; name both gates on PROOF-14 and verify PH-05-S02 with `ts-aggregate`.

4. [useful|minor] decision_capture — contract#DEC-01, OQ-01, NG-01 (RFIND-04): no role or command owns the post-landing `sync --open` invocation (PM cannot merge, CEO prompt and merge unchanged), and synced heads are not pushed. Target: contract — record an OQ/DEC or declare the ceo.md / merge next-step change.
5. [useful|minor] spec_completeness — contract#AC-03, DEC-05 (RFIND-05): a non-lane session already running when a window opens is not parked; ticket scope 3 says "same rules as a lane"; telemetry unreproduced. Target: contract — record the residual as an OQ and state pre-spawn-only parking in AC-05.
6. [useful|minor] cross_artifact_consistency — contract#API-04, DEC-02, AC-05; `feature-harness-adapters.md:662-663` (RFIND-06): the dispatch admission version probe now resolves and carries GITHUB_TOKEN and fails closed earlier; unstated. Target: contract — state it and pin the reconciled sentence.
7. [useful|minor] system_spec_consistency — contract#OQ-05; `onboarding-existing-project.md:660,722`; `pr-instructions--github-mcp.md:75,90` (RFIND-07): adopter docs still teach GITHUB_API_TOKEN while the shipped default requires GITHUB_TOKEN. Target: contract — add the consequence to OQ-05 and the changeset.
8. [useful|nit] process, out of scope — `packages/core/src/domain/flag-proposal.ts:221` (RFIND-08): `contract classify` proposes `first-of-a-kind` from the change's own contract path. A ticket must be filed.
9. [useful|minor] process, out of scope — `packages/core/src/messages/registry.ts:160`, `contracts/message.ts:141` (RFIND-09): `review finding add-batch` fails `fallback.internal` at ten entries (108-character `Findings` trailer over a 100 cap). A ticket must be filed.

## Decision routing

- RFIND-01, 02, 03, 06: `change` — revise the contract. If the RFIND-01 fix changes the whole-life iteration contract or the `queue.sync-budget-exhausted` admission row, route that part to `@decision-advisor` for a record.
- RFIND-04, 05, 07: `change` — one OQ/DEC each with a stated default.
- RFIND-08, 09: `process` — the PM proposes the tickets; the human decides.
- No decision needs human input before the next round: Pause Required = no.

## Gate result

NOT_READY. Three facets carry a material finding. The PM reopens `contract` naming the blocking finding; the change then re-enters `pre_code_read`. Round 2 is earned by this round's material findings and must be requested before it starts.

Recorded verdict command: `jaiship review verdict GH-541 --reader pre-code-reader --round 1 --verdict fail`
