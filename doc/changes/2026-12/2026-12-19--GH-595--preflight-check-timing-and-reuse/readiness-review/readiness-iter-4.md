# Readiness Review Iteration 4

Verdict: READY
Work Item: GH-595
Date: 2026-12-19
Pause Required: no

Contract revision: 6 (shape phased, flags thin-coverage and irreversible), state `pre_code_read`.
Bundle at revision 6: `sha256:58ea52b04ef89dc2799832902c6d98002e58ed5110f12e506c1943cc9a52ae6c` (`jaiship context bundle GH-595 --for pre-code-reader --ref GH-595`).
Base of this re-review: revision 5, read in round 3 (`readiness-iter-3.md`, bundle `sha256:4494fc3b…`).
Plan source: `yaml:chg-GH-595-contract.yaml` (`jaiship plan validate GH-595` verdict valid, readyForDevelopment true; `jaiship lint change GH-595` pass, 0 findings).

## Round authorization

Round 4 is past the ceiling of 3. The PM raised it with a recorded reason (commit `da1cc8713`; capsule event 83). A plain `jaiship review rounds allowed GH-595 --reader pre-code-reader --round 4 --goal-changed` still answers `allowed=no … ceiling=3`, because the stored raise is not consulted; how the raise is recorded is the subject of RFIND-19. The reader did not pass `--allow`.

## Scope of this round

Delta re-review of revision 5 → 6. Source is unchanged since the round-3 verdict (`git diff --stat 4138aa2a4..HEAD -- . ':(exclude)doc/changes/**'` is empty), so source evidence from rounds 1 to 3 is reused at the same revision.

Item delta: decisions — DEC-04 (line 78); criteria — AC-04 (44); proofs — PROOF-05 (97); work — PH-04 goal (225), PH-04-S03 (256); goal — NG-04 (39) and `scope.in` item 5. Every other item, including DEC-07, API-2, AC-02, AC-06, PROOF-02, PROOF-08, PROOF-09, TC-07, PH-02, PH-03 and the facts, is unchanged.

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

No facet carries a material finding.

## Round-3 findings at revision 6

| Id | Verified at revision 6 | Result |
|---|---|---|
| RFIND-17 | The PROOF-05 closing sequence now follows the lifecycle order (detail below) | gap closed |
| RFIND-18 | accepted by the PM, settled; DEC-04, AC-04 and PROOF-05 now ask for a waiver reason that references the recorded measurement and its values | — |

## Carry-over

RFIND-01 … RFIND-08, RFIND-14 and RFIND-15 are closed in the tool, and none of their items changed in this delta.

## The closing sequence at revision 6

Checked against the lifecycle that round 3 established (`dod` precedes `pr`, `packages/core/src/contracts/workflow.ts:22-31`; the `dod` guard needs every required obligation proven, `packages/core/src/domain/workflow-state.ts:491, 542-545`; the coder never creates a pull request, `.opencode/agents/coder.md:84`).

1. The coder records the measurement before `dod`. DEC-04, AC-04, PROOF-05, the PH-04 goal, PH-04-S03, NG-04 and `scope.in` place the record "in the change's pm-notes notes: entry and/or on the GH-595 ticket (not on a pull request, which does not exist yet)" during PH-04. That location is within the coder's role: the coder appends pm-notes evidence (`.opencode/agents/coder.md:132`), commits it with the phase (`:164`), writes a pm-notes `notes:` entry per completed plan phase (`:177`) and confirms the evidence note exists before closing a phase (`:198`). PH-04-S03 now says "do not post to a pull request or record the PROOF-05 waiver in this coder step".
2. The PM verifies at `dod` and records the waiver citing the recorded measurement and its values, through `jaiship blockers answer GH-595 PROOF-05 --waiver --reason … --expires … --role pm`. The role `pm` is an authorized approver (`packages/core/src/domain/blockers.ts:806-814`).
3. The PR posting is not a precondition of the `dod` waiver. DEC-04 (choice and two consequences), AC-04, PROOF-05 (establishes, observable, predicate, notProven), NG-04 and `scope.in` state that the verified record is posted on the pull request at `pr_creation`, once it exists and before merge. That meets ticket line 29, which asks for the record on the PR.
4. Breach path: "a p95 above 60 s leaves AC-04 unmet at dod and files a follow-up ticket naming the dominant check before any merge, with an explicit owner-role waiver the only alternative path".
5. Per-`--id` runs and `requiredForMerge: true` are preserved: PROOF-05 is still `method: manual`, `requiredForMerge: true`, and DEC-04's consequence 4 keeps the whole-set candidate run refused at PROOF-05, with reviewers recording each obligation run per `--id`, and an expired waiver leaving PROOF-05 unproven.
6. No stale clause survives: every mention of a pull request in the contract sits in the six revised items and describes the `pr_creation` posting. AC-02, PROOF-02, PROOF-09 and PH-03 mention none.

## Findings

No material finding.

1. [useful|minor] process (outside the change's scope; no facet fails) — `packages/cli/src/commands/review.ts#roundsAllowedHandler` (line 770) — **RFIND-19**
   Gap: a ceiling raise is recorded as a pass verdict for the reader's round. `jaiship review rounds allowed <ref> --reader pre-code-reader --round 4 --allow --reason …` builds a verdict with `verdict: "pass"` and the artifact `ceiling-raised: …` and lands it under the `review` writer (`review.ts:770-775`). Capsule event 83 is therefore `review.verdict`, iteration 4, verdict pass, at 2026-12-19T05:08:50Z, before this round was read, and the `pre_code_read` guard ("no material finding stands") already read pass once RFIND-17 was resolved. A plain `review rounds allowed --round 4` still answers `allowed=no`. The raise derives the same event key as a reader's round-4 pass verdict (`packages/core/src/domain/finding-lifecycle.ts:720-727`) and the capsule validator rejects a repeated key (`packages/core/src/domain/capsule.ts:182-189`), so the capsule cannot hold both. For GH-595 the reader performed round 4 and its verdict agrees with the recorded pass, so no gate was skipped; the audit trail should distinguish a raise from a verdict.
   Suggested remediation target: process ticket (PM). No tracking ticket exists (open-issue search on 2026-12-19 found none).
   Suggested fix: record a raise as its own event kind (`review.round.allowed`) that lifts the ceiling for the named round, have the plain read consult it, and keep it out of the verdict stream.

## Decision routing

- `process` (ticket, PM): RFIND-19.
- No `needs_human_input`: Pause Required is `no`. The `irreversible` sign-off stays due by `pr`.
- No `system` or precedent-setting decision surfaced.

## Reproduction record

Established (read or run, read-only):

| Fact | Evidence | Observed |
|---|---|---|
| Source unchanged since round 3 | `git diff --stat 4138aa2a4..HEAD -- . ':(exclude)doc/changes/**'` | empty |
| Item delta | word-level diff of the served sections at revisions 5 and 6 | DEC-04, AC-04, PROOF-05, PH-04, PH-04-S03, NG-04, `scope.in` item 5 only |
| Coder may write the evidence location | `.opencode/agents/coder.md:132, 164, 177, 198` | the coder appends and commits pm-notes evidence |
| Lifecycle order and roles | unchanged from round 3 | `dod` precedes `pr`; `pm` is an authorized waiver approver |
| PROOF-05 shape | served `proofs` section | `method: manual`, `requiredForMerge: true` |
| Pull-request mentions | search of the served sections | six revised items only, all describing the `pr_creation` posting |
| Tool state at revision 6 | `plan validate`, `lint change`, `brief change`, `review rounds allowed`, `review finding list` | valid / pass, 0 findings / DoD lists PROOF-05 and PROOF-09 as unproven / plain read `allowed=no`, ceiling 3 / RFIND-17 resolved, all others closed or accepted |
| Ceiling raise record | capsule event 83; `review.ts:748-803` | a `review.verdict` pass for iteration 4 with the artifact `ceiling-raised: …` |

Not checked (gaps, not assumptions):

- The measurement itself: no implementation exists yet, `jaiship preflight` was not run, and the idle reference-tree 30-phase p95 remains unmeasured.
- Whether the coder's tracker access allows a ticket comment; the pm-notes alternative suffices for the step.

## Process notes

- `review finding add-batch` met a transient `state.lock.busy` once and landed on a single retry.
- `jaiship lint change GH-595` run in this round appended one `gate.outcome` line that the findings commit carried.
- No scratch file was written inside the worktree.

## Commits landed by this round

- `b5d6e98b0a40d2d179a77180407d1fc8cae852f2` — `review finding add-batch` (RFIND-19).
- `85aa9537e` — `jaiship review verdict GH-595 --reader pre-code-reader --round 4 --verdict pass` (answer: `verdict pass round_earned=no`, `closed RFIND-17`).
- The reader's verdict event was not appended a second time: it derives the same event key as the PM's raise, so the append deduped. The capsule's only round-4 verdict is event 83, which carries the artifact `ceiling-raised: …` at 05:08:50Z; the reader's verdict is evidenced by commit `85aa9537e`, the closure of RFIND-17 (event 86) and this record.
- One transient `state.lock.busy` on the finding batch, cleared by a single retry; no `workflow next` or `workflow reopen` was run.

## Next

`@pm`: `jaiship workflow next GH-595`. Open items for the PM: RFIND-19 (accept and file, or owner acceptance); `readiness-review/readiness-iter-4.md` is untracked; the `irreversible` sign-off is due by `pr`.
