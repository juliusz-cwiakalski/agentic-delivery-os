# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-474
Date: 2026-12-10
Pause Required: no

## Reviewed inputs

- Contract revision 3 (`chg-GH-474-contract.yaml`), bundle `sha256:82ced659d161a006846e8f0c6a1d6ee640450ca7f6a5ef36eeb36e1ae8751bbe`, shape `phased`, state `preflight`, flags none.
- Source ticket GH-474 (title, body, labels, milestone M6) read with `gh issue view 474`; the ticket's root-cause comment was read as well.
- `doc/spec/features/feature-open-items-store.md`, `doc/spec/features/feature-commit-primitive.md`, the delivered `commitlint.ts`, `commit-message.ts`, `blockers.ts`, `classify.ts`, `workflow.ts`, `error-table.ts`, and the delivered test fixtures (`tests/fixtures/change-txn/harness.ts`, `tests/fixtures/commit/harness.ts`).
- The change's open-items store and pm-notes, including the recorded #473/GH-410 waiver. The stuck `preflight` fold (#473) is a delivered defect and is not treated as a contract gap; `delivery` is not reopened.
- Prior readiness findings: none (first round). The bundle's `ticket` section reports missing because the CLI invocation supplied no tracker read; the ticket was read directly, so this is a bundle limitation, not a contract finding.

## Facet Summary
- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: FAIL

## Findings

1. [major] test_traceability / spec_completeness — contract#goal, criteria AC-01, proofs PROOF-01 (RFIND-01)
   Gap: the goal says the answer "lands the answer commit" and the ticket's first acceptance is "applies the answer and commits it on the change branch", but AC-01 is narrowed to "the write records one commit request" and PROOF-01 explicitly declares "That the primitive's git commit itself lands" not proven. No criterion or proof observes the commit landing. The delivered `tests/fixtures/commit/harness.ts#commitRepositoryPort` already runs the commit primitive over a real temporary git repository (`change-write-transaction.test.ts`), so the observable exists; DEC-05's "no live git" chose the in-memory fake instead.
   Suggested remediation target: contract
   Suggested fix: extend AC-01/PROOF-01 to apply the answer handler's request through `runChangeWrite` over `commitRepositoryPort(createCommitHarness())`, assert the commit lands (clean worktree, body in the commit object), and add `tests/fixtures/commit/harness.ts` to the work paths — or record why the ticket's commit acceptance is carried by delivery evidence instead.

2. [major] ac_quality — criteria AC-05, proofs PROOF-05 (RFIND-02)
   Gap: AC-05's vectors are not a deterministic oracle. The body includes `Question: <item-ref>` plus the `Answer:` framing and wrap newlines, so a 1200-character answer cannot stay under the 1200-character body cap (computed example: 1230 characters before truncation). Vector 3's "the body at or under 1200 characters, no marker when it fits" is therefore false or untestable for its stated input, and vectors 1-2's "the whole answer in the body, no marker" depend on an unpinned item-ref length and on the answer containing spaces.
   Suggested remediation target: contract
   Suggested fix: state the expected outcome of each vector deterministically (pin the item ref; say "truncated with marker" for the 1200-character answer and keep "whole answer, no marker" only for lengths that provably fit under the framing).

3. [major] test_traceability — criteria AC-05/AC-02, interface API-01 (RFIND-03)
   Gap: the ticket requires that "a free-text answer cannot make it invalid (body wrapping, length, or special characters)" and API-01 promises "every line at most 100 columns", but no criterion or vector covers an answer containing a single unbroken token longer than 100 columns. The delivered wrap precedent (`workflow.ts#wrapCommitLine`) keeps an over-long word whole, so a 150-character URL/hash produces a 150-column line that `body-max-line-length` refuses; the builder's split rule is not stated.
   Suggested remediation target: contract
   Suggested fix: add a long-token vector to AC-05 (and the AC-02 determinism case), require the builder to split an over-long token so every line stays within 100 columns, and name the split rule in `notes.answer-body-contract`.

4. [major] ac_quality (fact) — VFACT-16 and notes.answer-body-contract (RFIND-04)
   Gap: VFACT-16's observed and the `answer-body-contract` note misstate the sanitizer. `sanitizeCommitMessage` calls `stripInventedRefs`, which collapses every run of two or more whitespace characters (including a blank line) to one space, before the `\n{3,}` replacement; the `\n{3,}` rule can never match. The note's "keeps at most one blank line" therefore produces a joined line: two wrapped ~89-character lines separated by a blank line become one 187-column line and the message fails commitlint — the exact failure class the ticket removes. The note's "collapses three or more newlines" is also untrue.
   Suggested remediation target: contract
   Suggested fix: correct VFACT-16's observed and the note (no two consecutive whitespace characters; no preserved blank line), require the builder to render a blank line as a single newline or remove it, and add an AC-02/AC-05 case with a blank-line answer.

5. [major] test_traceability — criteria AC-04, proofs PROOF-04, fact VFACT-02 (RFIND-05)
   Gap: the reported root cause is the production `execFileRunner`, which maps `execFile`'s ENOENT to status 1 with empty stdout/stderr, so the probe's existing `catch` is unreachable and the generic rejection is returned. PROOF-04 exercises an injected runner that already reports the failed spawn, so the production mapping is not proven; a regression in `execFileRunner` would silently reintroduce the ticket's exact symptom.
   Suggested remediation target: contract
   Suggested fix: extend AC-04/PROOF-04 to exercise the production mapping — extract the child-result mapping into a tested pure function and feed it an ENOENT-shaped error, or spawn a missing binary in a temporary cwd — and name that path in the work section.

6. [minor] cross_artifact_consistency — contract#goal (RFIND-06)
   Gap: the goal says a change-arm refusal reports its own declared code "never as `fallback.internal`", but VFACT-10, DEC-02's consequences and PROOF-03's `notProven` all state that `capsule.folder-absent` has no table row and remains contained. The headline universal claim contradicts the contract's own facts; only AC-03's three declared codes are actually covered.
   Suggested remediation target: contract
   Suggested fix: narrow the goal to "a declared code of another family" (the three named codes) or "every code the error table declares", and keep the row-less capsule exception explicit.

7. [minor] cross_artifact_consistency — work PH-01-S04, PH-01-S05, cmd-answer-suite (RFIND-07)
   Gap: PH-01-S04's verify is `cmd-answer-suite`, which names `commitlint-probe-resolution.test.ts` and `blockers-change-arm.test.ts`; both are added/modified in PH-01-S05. `bun test` treats an absent path as a filter and exits 0, so S04's guard can pass without running the probe and classification cases. The phase verify and PROOF-06 do run the full suite after S05, so no proof is lost, but the step guard is misleading.
   Suggested remediation target: contract
   Suggested fix: reorder S04/S05 or scope S04's verify to `blockers-answer-commit.test.ts` alone.

## Considered and not raised

- The ticket's "the answer is persisted in the open-items change folder": the store spec (§1, §3.2) makes the removal commit the record and the verb removes the item, so DEC-01's body-in-commit choice is consistent with current truth; the mapping is implicit but not a gap.
- The missing bundle `ticket` section is a bundle/tracker-read limitation, not a contract defect.
- #473's stuck `preflight` fold is the delivered defect the PM has waived with the GH-410/DEC-12 pattern; not a contract gap.
- No pause flag: every finding routes to the contract author, and no human decision is required to remediate.

## Gate decision

NOT_READY. Five material findings (RFIND-01..05) block delivery; two useful findings (RFIND-06, RFIND-07) should be fixed with the same contract revision. The round closes `fail`; the PM reopens `contract` naming RFIND-01 as the blocking finding.
