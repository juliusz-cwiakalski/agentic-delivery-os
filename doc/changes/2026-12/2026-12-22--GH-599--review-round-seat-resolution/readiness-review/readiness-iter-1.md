# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-599
Date: 2026-12-22
Pause Required: no

## Reproduction Summary

Reproduced against branch `feat/GH-599/review-round-seat-resolution` at contract revision 4 (`bundle=sha256:4025151f697572add635e2d5dc4608d08890f4e1f38c2fbf282fa7f41965561c`), ticket `juliusz-cwiakalski/agentic-delivery-os#599`.

Established by reading/running:
- `gh issue view 599 -R juliusz-cwiakalski/agentic-delivery-os --comments` read the ticket and its readiness note.
- `GITHUB_TOKEN="$(gh auth token)" jaiship context bundle GH-599 --for pre-code-reader --ref GH-599` and `context get` for `ticket, goal, facts, criteria, decisions, proofs, work, flags` read revision 4.
- `jaiship plan validate GH-599` returned `verdict=valid artifact=yaml:chg-GH-599-contract.yaml tier=full readyForDevelopment=true`.
- `jaiship review rounds allowed GH-599 --reader pre-code-reader --round 1` returned `allowed=yes material_findings=0 large=yes ceiling=3 escalation=no`.
- `bun test tests/behaviour/provider-profile-selection.test.ts tests/behaviour/provider-profile-spawn.test.ts tests/behaviour/provider-chain-resolution.test.ts tests/behaviour/review-finding-lifecycle.test.ts tests/behaviour/verify-change-classification.test.ts tests/behaviour/status-changes-ci.test.ts tests/behaviour/brief-change-state.test.ts tests/behaviour/closeout-capsule-review-ingest.test.ts tests/checks/agent-role-conformance.test.ts tests/checks/reviewer-second-seat.test.ts tests/checks/doc-conformance.test.ts` passed 412 tests, 0 failures, 3285 expect() calls in 22.84s.
- Read code/spec evidence: `packages/core/src/provider/profile.ts` (selection, seat substitution, refusal), `packages/core/src/domain/harness-profile-propagation.ts` (`resolveBinding`), `packages/cli/src/commands/review.ts`, `packages/cli/src/output/review-text.ts`, `packages/core/src/domain/finding-lifecycle.ts`, `packages/core/src/provider/parks.ts`, `packages/core/src/provider/engine.ts`, `packages/cli/src/production.ts`, `packages/core/src/app/dispatch.ts`, `.opencode/agents/pm.md`, `.opencode/agents/reviewer.md`, `doc/spec/features/feature-provider-profiles.md`, `doc/spec/features/feature-harness-adapters.md`, `doc/spec/features/feature-local-code-review.md`, `.jaiship/config.yaml`, `packages/core/src/domain/surface-map.ts`.
- Ticket facts verified: seats bind at admission and substitution/refusal exist only in profile selection; the recorded-unavailability probe and `provider.profile.unavailable` seat-level refusal are as specified; `review.verdict` payload has `iteration`, `verdict`, optional `artifact` only; review verdict text shows round/verdict/round_earned/closed/next only; status/brief/verify change/closeout do not report review seats; `PARK_CAUSES`/`PARK_EVIDENCE_FIELDS` are closed and reused as claimed; `pm.md`/`reviewer.md` carry second-seat text but no round-start refusal/substitution rules; `.ados-claude` counterparts exist with GENERATED FILE headers; surface map matches VFACT-11; cited test suites exist and pass on base.
- Flags evidence: `contract.yaml:414-415` has `active: ["thin-coverage"]`; `events.jsonl` sequence 15 and commit `bc14b29d3` record `change.classified:GH-599:protected-path` (owner answer only); `open-items.yaml` revision 2 has no open questions.

Could not reproduce:
- The ticket's telemetry count "7 review rounds on 4 lanes on a reference host in a 24-hour window" is not derivable from the repository or accessible tracker data; only the code-level premise was reproduced (RFIND-05, useful).

## Facet Summary
- spec_completeness: PASS
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: FAIL

## Findings

1. [material|major] plan_coverage / system_spec_consistency / cross_artifact_consistency — `contract.yaml` DEC-02:89, PH-02-S01/S02, API-3; `packages/cli/src/production.ts:10055,15135-15192` — RFIND-01
   Gap: The contract wires review round-start reviewer seat resolution and launch refusal into `packages/cli/src/production.ts`, but production.ts launches only the lane/loop `pm`/`ceo` sessions (dispatch spawn at `packages/core/src/app/dispatch.ts:1931-1947`); the reviewer is a harness `subagent` the PM delegates (`pm.md:161,447`), and `doc/spec/features/feature-harness-adapters.md:621-629` states a lane's seats are never calls at the port. `review.ts` has no round-start verb. TC-03/TC-05 in `provider-profile-spawn.test.ts` / `provider-chain-resolution.test.ts` exercise only pure `runProfileSpawn` and fixture ports, so AC-02/AC-03/AC-05 cannot prove the real launch/refusal path.
   Suggested remediation target: contract (API-1/API-3, DEC-02/DEC-03, PH-02 steps, PROOF-03/PROOF-05, TC-03/TC-05; associated doc/spec reconciliation)
   Suggested fix: Name an implementable round-start/launch seam that actually exists in this architecture (for example a CLI command or orchestrator step the PM invokes before delegating `@reviewer`, or a harness adapter hook) and specify how refusal/recorded-unavailability park wiring reaches it; align the affected paths, proofs and spec truth accordingly.

2. [material|major] cross_artifact_consistency / ac_quality / test_traceability / dod_defined — `contract.yaml` goal scope:30, API-2:37, DEC-01:87, PH-01-S02:160, PROOF-01:114; `packages/cli/src/commands/review.ts:114-155,950-1045`; `.opencode/agents/reviewer.md:320,453-497` — RFIND-02
   Gap: No declared path writes the optional `review_seat` block into `code-review/review-iter-<N>.yaml`. The artifact is written by the reviewer agent, whose schema has no `review_seat`; `ReviewCommandRuntime` has only `readTextFile`/`parseYaml` and no record-write port; PH-03 adds only rule prose and no record-writing instruction. PROOF-01's own `notProven` says it does not prove a live orchestrator writing the block, and TC-01 supplies a pre-built fixture record. Consequently AC-01 is unproven in production, and a general-purpose round with no block reads legacy-unchanged, so AC-05/AC-06..09 have no source that records an actual non-reviewer runner role.
   Suggested remediation target: contract (DEC-01/DEC-04, API-2/API-4, PH-01-S02, PH-03, PH-04, PROOF-01/06/07, TC-01/06/07)
   Suggested fix: Define and list the concrete producer of `review_seat` and of the actual runner role (who writes it, from which resolver result, and how non-reviewer rounds are recorded), update the reviewer schema/definition and production command wiring, and make the proof obligations assert that producer rather than a fixture-only parse.

3. [material|major] cross_artifact_consistency / system_spec_consistency — `contract.yaml` flags:414-415, notes:421; `events.jsonl` sequence 15; `packages/core/src/domain/surface-map.ts:381-387` — RFIND-03
   Gap: The contract's active flags remain `["thin-coverage"]` after the owner answered question 1 (commit `bc14b29d3`, `change.classified:GH-599:protected-path`), while notes line 421 claims `flags.active` includes `protected-path` and the ticket declares `protected-path`. `checkSurfaceMap` requires `protected-path` in both `activeFlags` and `signedFlags`; editing `.opencode/agents/**` will fail `change.map.protected` until the contract declares the flag.
   Suggested remediation target: contract (flags section / notes; owner-confirmed classification)
   Suggested fix: Confirm `protected-path` in the contract through `jaiship contract classify GH-599 --confirm protected-path --role owner` (or the equivalent contract revision) and correct the false note claim; keep the owner-signature event as the signature half.

4. [material|major] ac_quality / cross_artifact_consistency / dod_defined — `contract.yaml` DEC-01:87, DEC-02:89, PROOF-02:115, AC-01/AC-02:49-50; `packages/core/src/provider/profile.ts:430,527,547-556`; `.jaiship/config.yaml` reviewer rows — RFIND-04
   Gap: The recorded `profile` on a substituted seat contradicts itself: DEC-02 says `resolveBinding` uses the selected profile name (which stays the base profile, `profile.ts:430,547-556`), while PROOF-02 requires "provider, model and profile of the substitute" (the later supplying profile). `replacedSeat` is also undefined and both profiles name the seat `reviewer`, so `replacedSeat: reviewer` cannot identify what was replaced; AC-01/AC-02/PROOF-02/TC-02 cannot pin one expected record.
   Suggested remediation target: contract (DEC-01/DEC-02, API-1, AC-01/AC-02, PROOF-02, TC-02)
   Suggested fix: Define `profile` for a substituted seat consistently (supplying profile vs selected profile, including how `selectProfile` exposes it) and define `replacedSeat`'s identity format (for example original seat + profile/model) in every criterion and proof.

5. [useful|minor] spec_completeness? fact — ticket Why/Outcome; `contract.yaml` description line 10 — RFIND-05
   Gap: The telemetry count (7 rounds/4 lanes on a reference host in 24h) could not be reproduced from the repository or tracker; the contract does not reassert it in facts. Reproduction did confirm the code premise and cited base suites.
   Suggested remediation target: contract (fact/evidence note) or ticket context
   Suggested fix: Cite the telemetry source/evidence artifact if the count is to remain, or keep it as unverified ticket context without relying on it.

6. [useful|nit] plan_code_area_coverage / process — `contract.yaml` PH-04-S01/S02/S03:254-287 — RFIND-06
   Gap: Step path lists omit `packages/cli/src/production.ts` for the new verify-change/status/brief review readers while listing it only for closeout read wiring in PH-04-S03; fixture-injected runtime tests could pass while the shipped CLI composition never supplies those readers.
   Suggested remediation target: contract (PH-04 step paths/actions)
   Suggested fix: Add the production.ts composition read wiring explicitly to the verify-change/status/brief steps (or state that one production edit covers all three) and assert it in the phase verification.
