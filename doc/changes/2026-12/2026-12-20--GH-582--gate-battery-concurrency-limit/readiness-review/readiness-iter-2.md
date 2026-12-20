# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-582
Date: 2026-12-20
Pause Required: no

Contract revision: 14 (shape phased, flags contract, thin-coverage, first-of-a-kind, data, irreversible), state `pre_code_read`.
Bundle: `sha256:c08173b053f59e67e858ec9b6d77a60b6be7fdbe56437eae7e967cd8f9deaeea` (`jaiship context bundle GH-582 --for pre-code-reader --ref GH-582`: size 38474 B, 82 lines; the seven sections were read with `jaiship context get GH-582 --section <id> --role pre-code-reader`; `ticket` was missing because the shell carries no tracker token, and the ticket was read with `gh issue view 582 --repo juliusz-cwiakalski/agentic-delivery-os`).
Plan source: `yaml:chg-GH-582-contract.yaml` (`jaiship plan validate GH-582`: verdict valid, tier full, readyForDevelopment true).
Tree read: HEAD `7a4939734` (merge base `6377c154`, the installed build). Delta read: revision 7 to revision 14 (commits `a8e5835a2`, `dc34ecf44`, `7ce2c1303`, `b7d570e29`, `a29a660c0`, `11fa12cb8`, `bc2a87beb`). Source and spec are unchanged since the round-1 read at `15a256b4e` (`git diff --stat 15a256b4e..HEAD -- . ':!doc/changes'` is empty), so the round-1 base facts stand and were reused at the same source revision. Round 2 was allowed (`review rounds allowed`: allowed=yes, material findings 2, ceiling 3). The delta rewrites criteria AC-01 and AC-06, adds AC-07, and changes the interfaces API-1 to API-3 and the risks, so every facet was read again.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 1 material (RFIND-09), 3 useful (RFIND-10 to RFIND-12), 0 cosmetic. All four are recorded in one `review.findings.raised` commit, `3bb7b5bbe`. The eight round-1 findings were verified against revision 14 and withdrawn by this reader (commits `bac989ada`, `914b5f2d2`, `d0c524d0f`, `ad6d36e2d`, `0f1924eec`, `5c29f19fb`, `6d5101818`, `afdfff3d6`).

## Prior Findings Verified (round 1 against revision 14)

| Finding | Result | Evidence at revision 14 |
|---|---|---|
| RFIND-01 (material) | verified, withdrawn | The acceptance carrier `tests/acceptance/gh-582-gate-battery-concurrency-limit.acceptance.test.ts` is TC-06 of PROOF-07 (AC-07), declared `edit add` in PH-01, and PH-01-S02 records the base leg. The runner selects it: `packages/core/src/domain/obligation-run.ts:190-197` treats a test path under `tests/acceptance/` as an acceptance obligation, and `packages/adapters/src/host/obligation-runner.ts:160-205` copies the working-tree test file onto the merge-base worktree. |
| RFIND-02 (material) | verified, withdrawn | `tests/fixtures/ports/v1-contract-inventory.json` and `tests/fixtures/dispatch/operator/contract-baseline.ts` are PH-02 write paths; `cmd-pins` cites `port-contract-inventory`, `operator-contract-invariance` and `queue-bounds`; VFACT-14 and DEC-06 state the `defaults.ts` word trap. `bun test` over the three suites at `7a4939734` = 30 pass. |
| RFIND-03 | verified, withdrawn | RSK-01 to RSK-06 are restated without quote wrapping; RSK-02 names the five stored flags. |
| RFIND-04 | verified, withdrawn | DEC-02, API-2, AC-01, PROOF-01, TC-01 and TC-06: admission is an exclusive `wx` create on a numbered slot, `EEXIST` moves to the next slot, and two simultaneous waiters are the main case. |
| RFIND-05 | verified, withdrawn | PROOF-01 to PROOF-04, AC-07 and DEC-05 state the base classification (`ERROR`, redKind `unresolved-import` or `missing-symbol`) and its cause. The residual wording conflict is RFIND-11. |
| RFIND-06 | verified, withdrawn | DEC-04 and VFACT-16 cite TDR-0094 D-1.2 and C-1; OQ-06 routes the amendment to `@decision-advisor`. |
| RFIND-07 | verified, withdrawn | AC-06, PROOF-06 and DEC-04 fix the sentence `The five optional provenance gate.outcome keys are the outcome's provenance, and waitSeconds is a wait record, not provenance.` and qualify the queue sentence at `doc/spec/features/feature-config-layer.md:548-549` to the `queue` branch; `tests/checks/t5-current-truth.test.ts` is a PH-03 path and `cmd-docs` cites both pin suites. |
| RFIND-08 | verified, withdrawn | NG-03, NG-04, OQ-01, API-2, API-3, RSK-06 and VFACT-15 name the uncoordinated starters (`verify gate-run` including `--tier full`, a direct `pnpm check`, the merge battery, the `--head` read, green-outcome reuse) and call the rule a recorder limit. |

## Findings (round 2)

Grouped by root cause. Ids are the recorded `RFIND-` identifiers (round 2, reader pre-code-reader).

### Material

1. [material|major] system_spec_consistency — `chg-GH-582-contract.yaml#work.phases[PH-01].steps[PH-01-S01]`, `#work.phases[PH-02].steps[PH-02-S02]`, `#work.phases[PH-03].steps[PH-03-S01]` — **RFIND-09**
   Gap: three step actions render a `step done` commit body over the 1200-character cap, so the step cannot be recorded and delivery stalls at its first step. `step done` passes the declared action into the commit (`packages/cli/src/commands/step.ts:724-755`); the `step.done.v1` template puts the whole action in the body (`packages/core/src/messages/registry.ts:221`); the landed body is the sections plus the trailers (`packages/core/src/messages/render.ts:341-342`); and a body over `COMMIT_MAX_BODY_CHARS` 1200 (`packages/core/src/contracts/commit.ts:101`) is refused as `commit.commitlint-failed` (`packages/core/src/domain/commit-message.ts:128-130`, `packages/core/src/domain/commit-act.ts:301-313`), after which `step done` rolls back (`step.ts:769-772`). `doc/spec/features/feature-commit-primitive.md:243` states the same cap.
   Evidence: rendering each step with the repository's own renderer (`buildMessageContext`, `composeMessage`, `renderedCommitBody`, `validateCommitMessage`) gives PH-01-S01 action 1084 characters, body 1227; PH-02-S02 action 1171, body 1319; PH-03-S01 action 1069, body 1222. The shortest tool metadata still gives 1220, 1312 and 1215. The other six steps fit (PH-02-S03 at 1105 is the closest). At revision 7 the largest body was 1087, and all nine actions were lengthened, so the revision introduced the gap. `lint change` and `preflight` measure no step action, and the pass verdicts of both gave no warning. Seventeen stored capsules hold a contract revision written mid-delivery to fit this cap (GH-467, GH-470, GH-528, GH-529, GH-532, GH-540, GH-541, GH-542, GH-544, GH-549, GH-571, GH-574, GH-576, GH-581, GH-584, GH-595, GH-616), several through a published blocker.
   Suggested remediation target: contract (work).
   Suggested fix: shorten the three actions to about 1000 characters or fewer (the body adds the verify evidence lines and about 110 trailer characters) and move the detail into the phase goals, which the `step.done` body does not carry. Re-render before the next round.

### Useful (no facet fails)

2. [useful|minor] test_traceability — `chg-GH-582-contract.yaml#goal.scope.interfaces[API-2]`, `#decisions[DEC-02]`, `#flags.risks[RSK-01]` — **RFIND-10**
   Gap: API-2, DEC-02 and RSK-01 declare dead-pid stale reaping, a live holder never reaped, the fail-closed refusal `verify.gates.unavailable` on a slot-store failure, and release in a finally on fail, timeout and throw. No criterion, proof or test case exercises them: PROOF-01 names the reaping edge as not proven and TC-06 lists none of them, so the change can meet its Definition of Done with a crashed holder blocking its host root.
   Target: contract (criteria, proofs). Fix: one criterion with a proof and a test case for reaping and the fail-closed refusal.

3. [useful|minor] cross_artifact_consistency — `chg-GH-582-contract.yaml#criteria[AC-07]`, `#proofs.obligations[PROOF-07]`, `#decisions[DEC-05]`, `.opencode/agents/acceptance-author.md:80` — **RFIND-11**
   Gap: AC-07, PROOF-07 and DEC-05 call the carrier's base run expected-red while requiring `ERROR` and not `FAIL` with `assertion-failure`, which inverts the role rule the acceptance-author reads at the same step ("An expected-red acceptance test is FAIL with redKind assertion-failure; a missing symbol, unresolved import or harness error is ERROR with its kind, not a red"; same vocabulary at `.opencode/agents/reviewer.md:145`). No gate requires a red base leg (`packages/core/src/domain/change-brief.ts:298-312` needs only an attempted, non-stale leg), and GH-616 and GH-543 recorded `ERROR unresolved-import` acceptance base legs and completed.
   Target: contract (criteria, proofs, work). Fix: say ERROR-classified rather than expected-red, or let the carrier fail by assertion where the base seams allow it.

4. [useful|minor] process — `packages/core/src/domain/lint-change.ts:1083` — **RFIND-12**
   Gap: outside this change. `lint change` and `preflight` measure no step `action` against the `step.done` commit body cap (`measureStep` covers duplicate lines, words per criterion and note words only), so an over-long action is refused only by `step done` during delivery. No ticket tracking it was found under `doc/changes`; a ticket must be filed to add a lint measure or a write-time refusal.

## What reproduction established

- Ticket: unchanged since round 1 (`updatedAt` 2026-12-19T11:43:36Z; title "At most two gate batteries run on one host at a time"; the same five acceptance criteria, scope, non-functional notes and three comments). Ticket criteria 1 to 5 map to AC-01 to AC-05 with the ticket-named test homes kept (`tests/behaviour/verify-gates-lifecycle.test.ts`, `tests/checks/config-default-positions.test.ts`); AC-01's two-waiter form is a superset of the single third call and `goal.scope.in[1]` keeps the single-third-call sentence.
- Source is unchanged since the round-1 read, so the round-1 reproduction stands: the recorder runs `quality.runAggregate` with no slot, the error identities exist, `hostRoot` is the workstation root.
- RFIND-09 reproduced as above with a read-only rendering script over the served `work` section of revision 14 (and of revision 7 for comparison).
- Acceptance base-leg mechanics read, not run: `obligation-run.ts:150-172` refuses a `gate` slot and resolves a `test` obligation to `bun test <path>`; `:190-197` is the acceptance predicate; `obligation-status.ts:204-213` classifies an error attempt as `ERROR` with its red kind; `obligation-run.ts:318-330` names `missing-symbol` and `unresolved-import`. Precedent: GH-616 and GH-543 acceptance carriers recorded `ERROR unresolved-import` on base and their changes completed.
- `jaiship plan validate GH-582`: valid, tier full, readyForDevelopment true. `jaiship lint change GH-582`: verdict pass through `measures`; warnings are `change.paths.not-started`, two `change.impact.bounded` and 30 `ci-mirror-missing`; measures are the criteria word average (102, guide 40) and three note word counts.
- Base runs at `7a4939734`: `bun test tests/checks/queue-bounds.test.ts tests/checks/operator-contract-invariance.test.ts tests/structure/port-contract-inventory.test.ts` = 30 pass, 0 fail.
- Plan paths at revision 14: every `modify` path exists and every `add` path is absent; the acceptance carrier is read-only in PH-02 and PH-04 and is written only by PH-01. Verify slots are identical to revision 7.
- No current-truth page outside the six `goal.docs` pages states the five-optional-keys sentence or a battery limit, so the documentation list is complete.
- Not reproduced: the acceptance base leg with the carrier (the file exists only after PH-01 and `obligation run` writes state); `pnpm check` (the command policy refuses it); the retrospective measurements (unchanged from round 1, and nothing in the contract rests on them).

## Decision routing

- RFIND-09, RFIND-10, RFIND-11: `change`, recorded in the contract by the author through the PM.
- RFIND-12: `process`, returns to the PM as a ticket to file.
- OQ-06 (carried from RFIND-06): `system`; the PM delegates the TDR-0094 D-1.2/C-1 amendment to `@decision-advisor`.
- OQ-01 and NG-03 narrow the ticket title (a host-wide limit) to a recorder limit and leave the merge battery, `--head`, `verify gate-run` and a direct `pnpm check` uncoordinated by default. This is recorded in the change docs; the ticket's criteria name only `jaiship verify gates`, so no pause is raised, and the owner meets the choice in the PR and at the data and irreversible owner gates.
- No decision needs human input.

## Next

The round was closed with `jaiship review verdict GH-582 --reader pre-code-reader --round 2 --verdict fail` (commit `2f33df026`, verdict fail, round earned). State `pre_code_read`; the guard reads "no material finding stands, or the PM or the CEO decides past the ceiling"; the printed next command is `jaiship workflow next GH-582`.

`jaiship workflow reopen GH-582 contract --reason RFIND-09` (the PM reopens the contract; the author shortens the three step actions). After the revision: `jaiship lint change GH-582`, `jaiship preflight GH-582`, then `jaiship review rounds allowed GH-582 --reader pre-code-reader --round 3` before round 3 starts. Read after this verdict it answers allowed=no (material findings 1, large=yes, ceiling 3, escalation=yes): the third round of a large change needs the goal or a decision to have changed in between, and shortening step actions changes neither. The PM or the CEO therefore decides past the ceiling for a verification round, or settles RFIND-09 by the recorded owner decision; the gap is one bounded edit and needs no loop.
