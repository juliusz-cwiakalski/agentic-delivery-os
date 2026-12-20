# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-582
Date: 2026-12-20
Pause Required: no

Contract revision: 15 (shape phased, flags contract, thin-coverage, first-of-a-kind, data, irreversible), state `pre_code_read`.
Bundle: `sha256:38ebc1de1743bdc9f6ba9ed0b3879b82939410f2aa605daf4a4174f41a480e74` (`jaiship context bundle GH-582 --for pre-code-reader --ref GH-582`: size 40779 B, 86 lines; the seven sections were read with `jaiship context get GH-582 --section <id> --role pre-code-reader`; `ticket` was missing because the shell carries no tracker token, and the ticket was read with `gh issue view 582 --repo juliusz-cwiakalski/agentic-delivery-os`).
Plan source: `yaml:chg-GH-582-contract.yaml` (`jaiship plan validate GH-582`: verdict valid, tier full, readyForDevelopment true).
Tree read: HEAD `032156c4d`; the contract commit is `8aacc939c` (contract file and `events.jsonl` only). Delta read: revision 14 to revision 15, section by section against the round-2 reads: goal 0 differences, flags 0, facts 0, criteria 3, proofs 14, decisions 3, work 11. Source and spec are unchanged since the round-2 verdict commit (`git diff --stat 2f33df026..HEAD -- . ':!doc/changes'` is empty), so the base facts of rounds 1 and 2 stand.

Round basis: round 3 is earned by RFIND-09, the material finding of round 2. The third round of a large change also needs the goal or a decision to have changed in between; this delta changed DEC-02 (a fifth consequence) and DEC-05 (the choice), and `jaiship review rounds allowed GH-582 --reader pre-code-reader --round 3 --goal-changed` answers allowed=yes (material findings 1, ceiling 3). Without the flag the same read answers allowed=no. The PM's ceiling raise is recorded as event 58 (`review.verdict`, artifact `ceiling-raised: ...`).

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

The delta touches criteria, proofs, decisions and work only; goal, facts and flags are identical to revision 14, so the round-2 readings stand for those sections at the same revision, and every facet was read again for the delta's effect.

Counts: 0 findings against the change (0 material, 0 useful, 0 cosmetic); 1 useful process finding outside the change (RFIND-13, route PM), recorded in commit `3061bcb16`. RFIND-01 to RFIND-11 are withdrawn by this reader and RFIND-12 is accepted by the PM (expires 2027-01-19), so no material finding stands.

## Closing Verdict

The round's verdict is READY (pass). The closing command `jaiship review verdict GH-582 --reader pre-code-reader --round 3 --verdict pass` landed nothing: the PM's ceiling raise (`review rounds allowed --round 3 --allow`, event 58 at 03:58:59Z) is stored as a `review.verdict` with the same identity (reader pre-code-reader, round 3, pass), so the verdict append was an idempotent no-op and the commit primitive refused the empty staging plan with `commit.staging-blocked-untracked` (exit 1, consequence not_landed; log `/tmp/opencode/gh582-dor/r3-verdict-refusal.json`; the working tree was rolled back each time). The capsule's round-3 pass record is therefore event 58, whose artifact carries the ceiling reason; this file is the record of what the round actually read, in the order it happened. The state's guard does not depend on that event: no material finding stands.

## Prior Findings Verified (round 2 against revision 15)

| Finding | Result | Evidence at revision 15 |
|---|---|---|
| RFIND-09 (material) | verified, withdrawn | Re-rendered all nine step bodies with the repository renderer (`buildMessageContext`, `composeMessage`, `renderedCommitBody`, `validateCommitMessage` in `packages/core/src/messages` and `packages/core/src/domain/commit-message.ts`), with the binary's own tool meta (`jaiship --version` reports 0.0.0). PH-01-S01 964, PH-01-S02 791, PH-02-S01 598, PH-02-S02 979, PH-02-S03 996, PH-03-S01 994, PH-03-S02 818, PH-04-S01 587, PH-04-S02 524 characters: the largest is 996 against the cap of 1200, and the body-length error is gone from every step. With a longer tool name and version the largest is 1011. Five actions were shortened (PH-01-S01 1084 to 821, PH-01-S02 667 to 649, PH-02-S02 1171 to 831, PH-02-S03 939 to 830, PH-03-S01 1069 to 841); none lost a required element (the `defaults.ts` word constraint, the pin and fixture updates with 137 to 138, the base-leg recording, the stderr fact, the uncoordinated starters). |
| RFIND-10 | verified, withdrawn | AC-08 states dead-pid reaping before admission, a live holder never reaped, the fail-closed `verify.gates.unavailable` refusal before `runAggregate` with no `gate.outcome`, and release in a finally on every aggregate outcome. PROOF-08 (test, `requiredForMerge` true) resolves to TC-07 in `tests/behaviour/verify-gates-lifecycle.test.ts`; the carrier TC-06 under PROOF-07 covers the same cases; PH-01-S01 assigns TC-07 to the acceptance-author, so the protected file gets its case before any coder phase; PH-01 and PH-02 carry AC-08; PH-02-S03 runs `cmd-gates`, whose vector includes the lifecycle file; DEC-02 records the consequence and PH-03-S01 takes the behaviours into `feature-verify-gates`. PROOF-01 now names PROOF-08 for the reaping edge. |
| RFIND-11 | verified, withdrawn | No section carries "expected-red", "expected red" or "intentionally red". AC-07 says the first-run base result classifies `ERROR`; PROOF-01 to PROOF-04 and PROOF-08 state the `ERROR` classification with its cause; PROOF-07, DEC-05 and PH-01 say classified `ERROR`, in the vocabulary of `.opencode/agents/acceptance-author.md:80`. |
| RFIND-12 (process) | accepted | Accepted by the PM (event 59, expires 2027-01-19); the ticket to file is the PM's. |

## Findings (round 3)

No finding against the change's artifacts.

1. [useful|minor] process — `packages/cli/src/commands/review.ts:765` — **RFIND-13**
   Gap: outside this change. `review rounds allowed <ref> --round <n> --allow --reason ...` records its ceiling raise through `buildReviewVerdict` with verdict pass under the requesting reader's identity, and a verdict's identity is its reader, round and verdict (`packages/core/src/domain/finding-lifecycle.ts`, `buildReviewVerdict`). Two effects followed here: the capsule holds a round-3 pass verdict for pre-code-reader written at 03:58:59Z, before the contract revision 15 at 04:03:37Z that the round verifies; and the reader's real round-3 pass verdict carries the same event key, so the append is an idempotent no-op and the closing command fails with the commit primitive's misleading `commit.staging-blocked-untracked` instead of answering a replay.
   Target: PM (a ticket to file). Fix: give the ceiling raise its own event identity or kind, and answer an idempotent verdict replay as a replay.

## What reproduction established

- Ticket unchanged since round 1 (`updatedAt` 2026-12-19T11:43:36Z, title "At most two gate batteries run on one host at a time", three comments).
- RFIND-09 reproduced as fixed by a read-only rendering script over the served `work` section of revision 15 (log: `/tmp/opencode/gh582-dor/r3-stepdone-render.txt`). The script's only remaining validation line is its own artifact (it passes no tracker prefixes), not a body-length error.
- Proof join: AC-01 to AC-08 map one to one to PROOF-01 to PROOF-08; tests are TC-01 to TC-07. Only PROOF-07 sits under `tests/acceptance/`, so the acceptance base leg still selects the carrier alone (RFIND-01 stays fixed).
- Recorded tool outcomes at the contract commit `8aacc939c`: `change.lint.v1` passes all nine gates (paths, commands and measures with warnings) and `change.preflight.v1` passes citations, versions, commands, literals, gates, obligations and impact (typed-block skipped). Not re-run by this reader to avoid a capsule write; `plan validate` was re-run and is valid.
- Plan paths at revision 15 are the revision-14 paths: every `modify` path exists, the acceptance carrier is the only `add` path and is read-only in PH-02 and PH-04. Verify slots (30), commands and impact answers are identical to revision 14.
- The bundle reports 153 words per criterion (lint guide 40): AC-07 is 1151 characters. It is a lint measure that never changes a verdict, and each clause of AC-07 is checkable, so it is noted here and not raised.
- Not reproduced: the acceptance base leg with the carrier (the file exists only after PH-01); `pnpm check` (the command policy refuses it); the retrospective measurements (nothing in the contract rests on them).

## Decision routing

Unchanged from round 2. OQ-06 (TDR-0094 D-1.2/C-1 amendment) stays routed to `@decision-advisor`; OQ-01 and NG-03 keep the recorder limit against the ticket title, recorded in the change docs for the owner's review in the PR. No decision needs human input.

## Next

The verdict is pass (READY). No material finding stands, so the state's guard is satisfied: `jaiship workflow next GH-582` moves `pre_code_read` to delivery, where PH-01 (acceptance-author) runs first. RFIND-13 is open until the PM accepts or routes it. The ceiling of three rounds for this large change is reached; any further pre-code reading needs the PM or the CEO to decide past it.
