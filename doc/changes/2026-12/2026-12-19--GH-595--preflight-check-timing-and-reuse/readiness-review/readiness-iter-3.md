# Readiness Review Iteration 3

Verdict: NOT_READY
Work Item: GH-595
Date: 2026-12-19
Pause Required: no

Contract revision: 5 (shape phased, flags thin-coverage and irreversible), state `pre_code_read`.
Bundle at revision 5: `sha256:4494fc3b055fa171804a385e35186e02fea6ab165331b5856303072b6b765c12` (`jaiship context bundle GH-595 --for pre-code-reader --ref GH-595`).
Base of this re-review: revision 3, read in round 2 (`readiness-iter-2.md`, bundle `sha256:c7fce4c9…`); revision 4 (`b0aecb2d4`) was not read separately because revision 5 supersedes it.
Plan source: `yaml:chg-GH-595-contract.yaml` (`jaiship plan validate GH-595` verdict valid, readyForDevelopment true; `jaiship lint change GH-595` pass, 0 findings).

## Scope of this round

Delta re-review of revision 3 → 5, the last round under the ceiling of 3. Source is unchanged since the round-2 verdict (`git diff --stat cc3190d17..HEAD -- . ':(exclude)doc/changes/**'` is empty), so source evidence from rounds 1 and 2 is reused at the same revision.

Item delta: goal — API-2 and two `scope.in` items; criteria — AC-02, AC-04, AC-06; decisions — DEC-04, DEC-05, DEC-07; proofs — PROOF-02, PROOF-05, PROOF-08, PROOF-09, TC-07; work — PH-02, PH-02-S02, PH-02-S04, PH-03, PH-03-S01, PH-04, PH-04-S01, PH-04-S03. Facts, AC-01, AC-03, AC-05, PROOF-01, PROOF-03, PROOF-04, PROOF-06, DEC-02, DEC-03, PH-01, PH-02-S01, PH-02-S03, PH-03-S02, PH-04-S02 and TC-01 … TC-06 are unchanged.

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: FAIL

Two facets fail on one material finding (RFIND-17, one root cause).

## Round-2 findings at revision 5

| Id | Verified at revision 5 | Result |
|---|---|---|
| RFIND-14 | DEC-07 (line 84) carves the change folder's tool-written lifecycle files and reports out of the commands check hash and fingerprint: `events.jsonl` including `contract.written` and `gate.outcome` appends, the `chg-<ref>-` pm-notes/open-items/handovers stores, `candidates/**`, `readiness-review/**`, `code-review/**`, `.local/**` and any other tool-written report. Remaining non-lifecycle change-folder files stay hashed and the never-reuse rule for a cited vector naming a change-folder path stands. The carve-out is carried into API-2, `scope.in`, AC-02, the AC-06 line-146 sentence, PROOF-02, PROOF-08, PROOF-09, TC-07, PH-02, PH-02-S02, PH-02-S04, PH-03, PH-03-S01 and PH-04-S01. PROOF-09 and PH-02-S04 now assert that a second consecutive run after the first `gate.outcome` append reuses `commands`, and that a cited-path-only revision appending `contract.written` leaves `commands` reusable while `citations` re-runs. DEC-07's consequences read coherently with the rule. The list covers every name the tool writes into a change folder (`events.jsonl`, the `chg-` prefixed contract and stores, `candidates/`, `code-review/`, `readiness-review/`). | gap closed |
| RFIND-15 | DEC-04 (line 78), AC-04 (44), PROOF-05 (97), the PH-04 goal and PH-04-S03 (255) state that PROOF-05 has no runnable command, that obligations run per `--id`, that a passing measurement closes through an authorized unexpired PM waiver, and that a breach takes an owner-role waiver | gap closed as asked; the stated sequence is ordered against the lifecycle (RFIND-17) |
| RFIND-16 | accepted by the PM, settled | — |

## Carry-over of round-1 findings

RFIND-01 … RFIND-08 remain closed. None of their items changed in this delta, and the items they share with it (AC-02, AC-06, PROOF-02, PH-02-S02, PH-03-S01, PH-04-S01) keep their round-2 remediation and add only the carve-out clauses. The round-3 verdict closed them, with RFIND-14 and RFIND-15, in the tool.

## Findings

### Material

1. [material|major] cross_artifact_consistency, dod_defined — `chg-GH-595-contract.yaml#decisions[DEC-04]` (line 78), `criteria[AC-04]` (44), `proofs.obligations[PROOF-05]` (97), `work.phases[PH-04].goal` (225), `work.phases[PH-04].steps[PH-04-S03]` (255) — **RFIND-17**
   Gap: the PROOF-05 closing sequence that revision 5 states cannot be executed in the lifecycle's order.
   - The waiver is due at `dod`. The `dod` guard needs every required obligation proven (`packages/core/src/domain/workflow-state.ts:491`, `542-545`), and `dod` precedes `pr` (`packages/core/src/contracts/workflow.ts:22-31`). The pull request is created in the `pr` step (`.opencode/agents/pm.md:369-370`: "when … no pull request exists yet … then create PR/MR").
   - DEC-04, AC-04 and PROOF-05 say a passing measurement closes "only when the PM verifies the recorded PR measurement and records an authorized unexpired waiver citing it", and PROOF-05's observable is "the measurement record posted on the GH-595 pull request". At `dod` no pull request exists.
   - PH-04-S03 is a coder step in the delivery phase that posts the measurement "on the pull request" and has the PM waive. The coder cannot create a pull request (`.opencode/agents/coder.md:84`) and none exists at delivery.
   - Delivered precedent confirms the order, from the stored capsules and GitHub: GH-571 recorded its waivers at 2026-12-18T13:48Z and 13:53Z, completed `dod` at 13:54Z and created PR #605 at 14:56Z; GH-543 recorded its waivers on 2026-12-17, completed `dod` on 2026-12-18T17:16:46Z and created PR #607 at 17:17:50Z. `gh pr list --head fix/GH-595/preflight-check-timing-and-reuse --state all` returns none.
   - So PH-04-S03 cannot be completed as written, and the PM at `dod` must stall, create the pull request out of order, or waive on evidence the contract does not name. This is the only stated way to prove the ticket's headline KPI (lines 29 and 32).
   Suggested remediation target: contract (decisions, criteria, proofs, work).
   Suggested fix: have PH-04-S03 record the measurement as evidence that exists before the pull request (a pm-notes `notes:` entry or a ticket comment) and drop the PR posting and the PM waiver from the coder step; let the PM verify that record at `dod` and record the waiver citing it; post the same record on the pull request at `pr_creation` before merge, which is what ticket line 29 requires. Apply the same order to DEC-04, AC-04, PROOF-05 and the PH-04 goal.

### Useful (no facet fails)

2. [useful|minor] process (outside the change's scope) — `packages/core/src/domain/blockers.ts#validateObligationWaiver` (line 793) — **RFIND-18**
   Gap: a waiver requires only a non-empty reason, a valid expiry and an approver role (`blockers.ts:786-816`); nothing requires an evidence reference. Two delivered changes closed required obligations with the placeholder reasons `waiver:GH-571:PROOF-02:2027-06-30` and `waiver:GH-543:PROOF-10:2027-01-15`, each before the change's pull request existed. The KPI gate in this change rests on such a waiver, so its reason is the only evidence link. The contract already asks for a reason citing the measurement.
   Suggested remediation target: process ticket (PM). No tracking ticket exists (open-issue search on 2026-12-19 found none).
   Suggested fix: file a ticket making an evidence reference mandatory for a waiver, or have the owner accept the current bar.

## Observations not raised as findings

- The carve-out leaves one residual by design: a cited command that reads a carved-out lifecycle file without naming the path is reused across lifecycle events. No such command was found — the only check under `pnpm check` that matched a lifecycle-file name, `scripts/checks/forbidden-literals.ts`, excludes `doc/changes/` — so nothing is recorded. The line-226 stale-preflight sentence that PH-03-S01 extends could name the residual for the doc-syncer.
- The PR-based evidence location was already in revision 3 (PH-04-S03 and the PROOF-05 observable named the pull request). Round 2 verified RFIND-04's and RFIND-15's items without testing that location against the lifecycle order; revision 5's explicit "only when the PM verifies the recorded PR measurement" made it a hard precondition, and this round tested it.

## Decision routing

- `change` (change docs): the evidence location and its order across DEC-04, AC-04, PROOF-05 and PH-04 (RFIND-17).
- `process` (ticket, PM): the waiver evidence bar (RFIND-18); a ticket must be filed or the owner accepts the bar.
- No `needs_human_input` at readiness: Pause Required is `no`. The `irreversible` sign-off stays due by `pr`.
- No `system` or precedent-setting decision surfaced.

## Reproduction record

Established (read or run, read-only):

| Fact | Evidence | Observed |
|---|---|---|
| Source unchanged since round 2 | `git diff --stat cc3190d17..HEAD -- . ':(exclude)doc/changes/**'` | empty |
| Lifecycle order | `packages/core/src/contracts/workflow.ts:22-31` | intake, contract, preflight, pre_code_read, delivery, review, gates, dod, pr |
| `dod` guard | `packages/core/src/domain/workflow-state.ts:491, 542-545` | dod needs criteriaProved; a required obligation is proven by a fresh PASS or an authorized unexpired waiver |
| Pull request creation | `.opencode/agents/pm.md:369-370`; `.opencode/agents/coder.md:84` | created in the `pr` step; never by the coder |
| Precedent order | stored capsules of GH-571 and GH-543; `gh pr list --state all --search` | waivers precede `dod` completion; PRs are created 64 seconds and 62 minutes after it |
| No pull request for GH-595 | `gh pr list --head fix/GH-595/preflight-check-timing-and-reuse --state all` | `[]` |
| Waiver validation | `packages/core/src/domain/blockers.ts:786-816`; precedent waiver payloads | non-empty reason, valid expiry, approver role; placeholder reasons accepted |
| Carve-out completeness | stored names under `packages/core/src/**` and `packages/cli/src/**`; the change folder listing | `events.jsonl`, `chg-` contract and stores, `candidates/`, `code-review/`, `readiness-review/` are all carved out |
| Tool state at revision 5 | `plan validate`, `lint change`, `brief change`, `review rounds allowed`, `review finding list` | valid / pass, 0 findings / DoD lists PROOF-05 and PROOF-09 as unproven / round 3 allowed, ceiling 3 / RFIND-01 … 08, 14, 15 resolved |

Not checked (gaps, not assumptions):

- No warm production run was executed: no implementation exists yet. RFIND-14's closure rests on the contract text and the append policy (`packages/cli/src/commands/preflight.ts:86-125`), not on a running build.
- `jaiship preflight` was not run; the idle reference-tree 30-phase p95 and the historical wall-time figures remain unreproduced.
- Whether a test under the `ts-aggregate` gate reads a real change-folder lifecycle file was not enumerated beyond `scripts/checks/*.ts`.

## Process notes

- `jaiship lint change GH-595` run in this round appended one `gate.outcome` line that stayed uncommitted until the findings commit carried it.
- No `state.lock.busy` occurred in this round; no scratch file was written inside the worktree.

## Commits landed by this round

- `5546bb140be2fe742e89fe310add1467c3ee7bd7` — `review finding add-batch` (RFIND-17, RFIND-18), first attempt.
- `4138aa2a4` — `jaiship review verdict GH-595 --reader pre-code-reader --round 3 --verdict fail` (answer: `verdict fail round_earned=no`), which also closed RFIND-01 … RFIND-08, RFIND-14 and RFIND-15 in the tool.
- No `state.lock.busy` occurred in this round; no `workflow next` or `workflow reopen` was run.

## Next

`@pm`: `jaiship workflow reopen GH-595 contract --reason RFIND-17`; the author revises the evidence location and its order, and the PM routes RFIND-18.

This was the last round under the ceiling. After the verdict, `jaiship review rounds allowed GH-595 --reader pre-code-reader --round 4` answered `allowed=no material_findings=1 large=yes ceiling=3 escalation=yes`, with and without `--goal-changed`: "round 4 is past the ceiling of 3; the PM or the CEO decides between the positions, or raises the ceiling with a recorded reason". A further pre-code read therefore needs the ceiling raised with a recorded reason; otherwise the PM or the CEO decides between the positions, and an unresolved disagreement goes to the human.

Open items for the PM: RFIND-17 (raised, material) and RFIND-18 (raised, useful; accept and file, or owner acceptance); `readiness-review/readiness-iter-3.md` is untracked; the `irreversible` sign-off is due by `pr`.
