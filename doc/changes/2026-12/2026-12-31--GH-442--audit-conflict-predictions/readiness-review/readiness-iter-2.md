# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-442
Date: 2027-01-01
Pause Required: no

Targeted re-review of the contract revision 2 → 6 delta (round 2, earned by the two material round-1 findings; `jaiship review rounds allowed GH-442 --reader pre-code-reader --round 2` answered allowed=yes). Bundle sha256:1cd8c26dd8eae05098032c04850f728f6912e4e8ef5f911c7a6451b94a7e9810, state `pre_code_read`, lint/plan/preflight green (plan validate: valid / yaml contract / tier=full / readyForDevelopment=true).

## Re-review basis (per review_scope)

- Prior findings: RFIND-01 (material, fact — rate formula divergence), RFIND-02 (material, design — verdict-carrier ambiguity). RFIND-03..05: PM-accepted non-material, expiry 2027-03-31, settled — not re-raised.
- Exact delta read: `jaiship contract show GH-442 --since-revision 2` (sections written: goal, criteria, decisions, facts, proofs, work) plus section fetches of the revised goal/criteria/decisions/proofs/work/facts diffed against the round-1 snapshots in the change's `.local/`.
- Base: contract-only delta. All four revision commits (aaa7d35ab, 37ba80102, 4f6d3abd2 rev 5, e71d94754 rev 6) touch only `chg-GH-442-contract.yaml` + `events.jsonl` — no source delta, so round-1 evidence on the unchanged facts (engine exports, caps 25/40, pins 64/231, registry still-planned row, design-pack sections, proof-target files, CLOSED siblings #439/#437/#443) is reused validly; `contract show` confirms facts byte-identical to revision 2.
- Work delta: exactly one hunk — PH-01-S02's action now carries the revised rate formula. Phases, paths, commands, impactAnswers byte-identical; the plan source remains the contract projection (`plan validate` names it) and still covers AC-01..06 across PH-01..PH-03.

## Fix confirmations

**RFIND-01 FIXED — the rate now matches the design pack with no stale formula anywhere.**
- The false-match claim is gone (`matching the design-pack` → 0 hits; standalone `mispredictedRows` formula → 0 hits).
- Goal, description, squash commitMessage, DEC-02, AC-05, PROOF-05, TC-05, PH-01-S02 and the `semantics-summary` note all state one formula: `mispredictionRate = (undeclaredDriftUnits + falseParallelRows) / (declarationUnits + rowsWithCompleteData)`, 4 decimals, `null` on zero denominator (absence, never zero) — the design-pack share ("the share of audits with an undeclared path or a false parallel", `07-parallelism.md:131-132`, re-verified this round) computed over the invocation's declared audit units (the audited change's own declared-path audit plus each complete peer verdict row). Undeclared drift enters the numerator; a drift-only audit rates above zero (PROOF-05/TC-05 test exactly that case); falseSerialize stays outside the rate because the design-pack formula names only undeclared paths and false parallels.
- Internal coherence restored: the change-level `mispredicted` flag is true exactly when the rate numerator is nonzero (goal + DEC-02), so the payload no longer carries a `mispredicted` change with a zero rate; AC-03/PROOF-03's drift-alone flag case is consistent with the numerator.
- The unit granularity (invocation-level units vs the retrospective's cross-invocation per-change aggregation) is explicitly declared in DEC-02 with the OQ-01 aggregation consequence — a declared mapping, not a silent assumption.

**RFIND-02 FIXED — one fixed evaluation order, stated identically in every naming site.**
- Goal, DEC-04, AC-02, PROOF-02, TC-02, description and `semantics-summary` all state the same three-bucket order: (1) stored contract unreadable → exactly one `contract-unreadable` absence row inside the audit set; (2) readable with zero declared paths → counted in `withoutVerdict` with no row, never in the audit set; (3) readable with ≥1 declared path → verdict carrier appearing exactly once with complete data or one closed absence reason (`landed-head-unavailable`, `diff-unavailable`, `store-unreadable`).
- DEC-04's why states the resolution the round-1 finding demanded: "an unreadable contract is unavailable data inside the audit set (an absence row), not a without-verdict change"; the census is total ("every discovered change lands in exactly one bucket — unreadable absence row, withoutVerdict count, or carrier row").
- PROOF-02's fixture now exercises all three buckets (unreadable / zero-declared / carrier) asserting no omission, duplication or double-classification; TC-02 matches. The 100-percent done-when is unambiguously testable.
- Edge probes: an audited ref with an unreadable contract is a discovered change and lands in bucket (1) at exit 0 (never a gate — DEC-05's refusal list covers only a missing/unresolvable landed head); a peer row's `contract-unreadable` reason covers a pair whose either side is unreadable (the goal lists it among per-row absence reasons). Determinate; no finding.

## New-gap scan on the delta

- **NG-07** (new in the sweep): "No change to the delivered `retro collect`/`retro report` evidence pipeline or the `retro action` verb group ... one additive read-only verb ... alters no existing retro behavior." Consistent with the plan: PH-02-S02 extends `packages/core/src/contracts/retro.ts` additively (types) and adds the verb; the impactAnswers for the retro suites state the harness identifiers are unchanged. No contradiction.
- **Step body length constraint**: the changed step (PH-01-S02 action) is 892 chars; all eight step actions ≤ 1148 chars, well under `CONTRACT_DELIVERY_TEXT_MAX` 16384 (`packages/core/src/contracts/contract.ts:110`); the contract file is 113,004 bytes under `CONTRACT_MAX_BYTES` 262,144 (`:160`). Constraint holds; lint passed 0 findings.
- Criteria grew to 177 words per criterion (bundle advisory; the round-1 revision itself demanded the precision). Advisory is non-gating; not a finding.
- No new decisions (still 5 taken + 2 open questions with defaults); no new proof-target files; the changeset correctly does not exist yet (PH-03-S02 delivers it).

No new findings — material count 0. All resolved material findings carry route=contract-author and the revision commits absorb them (pm-notes round-1-remediation note; RFIND-01/02 resolved via 665032b31, 6458d4ccf).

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

## Findings

None raised this round.

## Gate result

READY — no facet carries a material finding, no pause flag. Delivery may start. Next command for @pm: `jaiship workflow next GH-442` (state `pre_code_read` → delivery; the tool records the completion when its guard passes).

Records: `readiness-review/readiness-iter-2.md`; round-1 record `readiness-review/readiness-iter-1.md` stands. Findings/verdict commits for round 2: recorded by the `review` family (see events.jsonl and the hashes in the round-2 report).
