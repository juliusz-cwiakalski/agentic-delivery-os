# Readiness Review Iteration 4

Verdict: READY
Work Item: GH-568
Date: 2026-12-16
Pause Required: no

Reader: pre-code-reader
Contract revision: 17 (`chg-GH-568-contract.yaml`), revised from revision 15
Bundle: `jaiship context bundle GH-568 --for pre-code-reader --ref GH-568` revision 17, bundle `sha256:d1eeba46619139cbe4d872373119cfba5f860ff1f0496079177f71a058d18b7a`, shape `phased`, flags `contract, thin-coverage, data, irreversible, protected-path, first-of-a-kind`, state `pre_code_read`, 61,178 bytes, 151 lines, words-per-criterion 147 (warning). The bundle again reported `ticket` missing; the ticket is unchanged since round 1.
Round authorization: past the ceiling of 3. `jaiship review rounds allowed GH-568 --reader pre-code-reader --round 4 --allow --reason ...` recorded the PM's decision as commit `6dd79f852` (capsule event 118, `review.verdict` iteration 4 with the artifact `ceiling-raised: ...`); the plain query still answers "past the ceiling", as the tool reports by design.
Contract signals: `jaiship lint change GH-568` exit 0 (re-run by this reader; it appended gate outcome 119); `jaiship plan validate GH-568` -> valid, tier full, ready; preflight pass 7 checks, 0 misses, 27 commands exit 0 (per PM).

## Scope of this re-review

Targeted delta read, revision 15 -> 17, against RFIND-23..28 and the ticket. Changed: goal, facts (VFACT-25, VFACT-26), criteria, decisions, proofs, work (cmd-plugin-current added), flags (protected-path, first-of-a-kind). New identifiers: VFACT-25, VFACT-26, cmd-plugin-current, the note `predispatch-and-test-extension`.

## Round-3 findings against revision 17

- RFIND-23 (tail anchors precede the CI result): resolved. The evaluated head is the open request's `sourceHeadSha`, matched at the PR tail to the head just pushed (the `dispatch.lane-push` head); the final PR-tail `push` polls the check-run page at `VERIFY_GATES_CI_POLL_MS` 10000 within `lane.ci-wait` (default 1 800 000 ms, 0 means one read), re-reads the open request until the head matches, runs the evidence pass once on a terminal observation and, after a red, waits bounded by `merge.held-landing-budget` from `heldSince` re-evaluating every 300 000 ms, appending the wake once in the same invocation; the push verdict is unchanged and nothing is appended when CI never turns terminal or the head never matches. TC-07 and TC-13 carry the ticket timeline (push before the first check run, failure after the push). No supervisor, daemon, loop or timer is involved and TDR-0056 C-8 is untouched.
- RFIND-24 (unflagged mapped paths): resolved. Flags now carry `protected-path` and `first-of-a-kind`; `jaiship contract classify GH-568 --paths <the 99 declared paths> --role pm` reports no unflagged mapped path. `jaiship brief change` shows the protected-path add-on "a deep review" (the owner gate applies only when the map itself is touched) and first-of-a-kind "the pre-code reader"; open items still carry only the irreversible sign-off.
- RFIND-25 (coder authors an agent definition): resolved. Note `predispatch-and-test-extension` (readBy pm, coder, reviewer) dispatches `@toolsmith` before PH-06; PH-06-S07 is the mechanical plugin regeneration checked by the new `cmd-plugin-current`; VFACT-26 records the base facts.
- RFIND-26 (docs of the commands that gained the pass): resolved. `goal.docs` holds 24 documents: 16 spec pages, 7 command references and the CEO rule; PH-07 paths match.
- RFIND-27 (cap tightness): resolved. The 16-request pass is allocated 4 base, 3 peer (`CI_EVIDENCE_PEER_PR_LIMIT` 3) and 9 workflow-run/attempt/job reads in a fixed order; TC-02 gains a rerun fixture under the allocation.
- RFIND-28 (AC-01 length): resolved. AC-01 is 92 words.

Earlier findings RFIND-01..11 and 15..22: each resolution note names the revision and item this reader verified in rounds 1 to 3. RFIND-12 stays raised on the coder route by the PM's decision (AC-13 accepts a module-load red on the base). RFIND-07 and RFIND-14 are accepted by the PM; RFIND-13 is closed.

## Verification performed (read-only)

- **Wait precedent and bound:** `verify gates --head` already polls the head check-run page within `lane.ci-wait` at 10 000 ms (`packages/cli/src/commands/verify-gates.ts:809-892`); `lane.ci-wait` defaults to 1 800 000 ms and `lane.max-concurrent-lanes` to 1 (`packages/core/src/config/catalog.ts:598-605`).
- **Ticket timeline against the new design:** for PR #560's tail head the first check run started 49 seconds after the push and the vulnerability gate failed 88 seconds after it, so the bounded CI wait would observe the red and the budget wait would append the wake in the same `push` invocation.
- **Classification:** all 99 declared paths classified; zero escalation inputs.
- **Role rule:** `.opencode/agents/coder.md:78` and the pre-dispatch note read together; `CONTRACT_EXECUTORS` is unchanged.
- **Not established:** how a harness backgrounds a command that waits up to 60 minutes, and whether any deployment runs a supervisor during the tail (none runs on this clone). Both are carried by RFIND-29.

## Facet Summary

- spec_completeness: PASS — the five scope items and five done-when items map to AC-01..AC-16; the ticket's own red-after-tail timeline is now an acceptance case.
- ac_quality: PASS — useful RFIND-29 (wait cost and supervision interplay), RFIND-30 (push answer does not disclose the wait outcome).
- plan_coverage: PASS — every criterion appears in its delivering phase; the PR-tail wait is delivered in PH-03 and proven in PH-03 and PH-06.
- test_traceability: PASS — PROOF-01..16 over AC-01..16; TC-07 and TC-13 name the tail timeline; `cmd-acceptance` and `cmd-plugin-current` are cited before PH-07.
- cross_artifact_consistency: PASS — evaluated head, anchors, wait bounds, flags, role dispatch and docs agree with base truth and the ticket.
- decision_capture: PASS — DEC-12..14 stand; TDR-0056 C-8 is untouched.
- system_spec_consistency: PASS — the tail wait follows the delivered `verify gates --head` wait; the push, workflow and dispatch-engine pages are in scope.
- plan_doc_update_coverage: PASS — 16 spec pages, 7 command references and the CEO rule are declared and in PH-07 paths.
- plan_code_area_coverage: PASS — adapter, command, test and prompt paths are declared per phase.
- dod_defined: PASS — criteria and proofs define a testable Definition of Done.

## Findings

Recorded through the `review` family in commit `b7850c268`: 2 findings, both useful, no material finding.

1. [useful|minor] ac_quality — DEC-13, API-07, AC-07, RFIND-29 (route contract-author)
   Gap: the tail wait holds the lane up to 60 minutes at the defaults on every tail, green or red; no risk states the throughput cost against `lane.max-concurrent-lanes` 1 or the interaction with `coordinator.stuck-window` 600 000 ms.
   Suggested remediation target: contract — DEC-13, flags.risks
   Suggested fix: add the risk; consider ending the budget wait early for class own or counting the held observation as artifact evidence.
2. [useful|minor] ac_quality — API-07, DEC-13, AC-07, RFIND-30 (route contract-author)
   Gap: the push answer carries no held observation, class, wake reference or wait-ended outcome.
   Suggested remediation target: contract — API-07, AC-07, PH-07 push reference
   Suggested fix: an additive held member on the push result.

## Decision routing

- `change`: RFIND-29 and RFIND-30 route to the contract author through the PM.
- `system`: none.
- `needs_human_input`: none at this gate. The owner irreversible sign-off (open-items question 1) stays open for the PR gate.

## Next

`jaiship workflow next GH-568` advances past `pre_code_read` once this round's verdict stands; delivery starts at PH-01 (acceptance-author).
