# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-541
Date: 2026-12-16
Reader: pre-code-reader (round 2, targeted re-review)
Pause Required: no
Contract: revision 8 → **revision 18** — bundle `sha256:b71781c016a98fadf793e8a9bb35d9284153b0be9ee8140a2b3e3ca354b669dc`
Delta: every section rewritten (`contract show GH-541 --since-revision 8`); AC-06, DEC-07, OQ-06, OQ-07, RSK-08, RSK-09, VFACT-19..21, PROOF-15/16 added; paths added in `packages/core/src/contracts/dispatch.ts`, `.opencode/agents/ceo.md`, the adopter guide and blueprint, four budget pages and TDR-0080.
Source delta since round 1: none — `git diff --stat 96b7d8422..HEAD` lists only the contract, pm-notes, events and this folder, so round-1 source evidence is reused at the same revision; the contract was read again.
Scope widening: the delta changes scope, four interfaces and the risk set, so every facet was re-applied on the delta only.
Commits: findings `f5ac4db3b58b9f25a68d21c1f3329437cce71bc6` (RFIND-10..13); seven withdrawals; verdict below.

## Prior findings at revision 18

| Finding | Status | What settled it |
|---|---|---|
| RFIND-01 (material, sync budget) | withdrawn | DEC-07 engine re-sync mode, VFACT-19, PROOF-15/TC-01, PROOF-03/TC-03 over two landings, RSK-08; admission still reads `iteration` only (`packages/core/src/app/queue.ts:2489`). Its tail consequence is re-raised as RFIND-10. |
| RFIND-02 (material, `*source *`) | withdrawn | containing-form deny dropped; `source *`, `. *`, `git fetch*`; lifecycle-argument allow control in AC-02, PROOF-11, TC-11. |
| RFIND-03 (material, production path unproven) | withdrawn | PROOF-04(b)/TC-04(b) positive recorded-worktree case; PROOF-03 repointed; AC-04 → PROOF-14 `ts-aggregate`; AC-06 → PROOF-16 `doc-distribution-guard`; PH-05-S02 verified by `ts-aggregate`. |
| RFIND-04 (useful, tail ownership) | withdrawn | owner resolved by the CEO coordinated iteration and OQ-06; its publication clause is re-raised with the revision-18 root cause as RFIND-10. |
| RFIND-05 (useful, in-flight residual, telemetry) | withdrawn | OQ-07, RSK-09, AC-03, AC-05, DEC-05, PROOF-09/10 notProven, PH-03, PH-05. |
| RFIND-06 (useful, admission probe) | withdrawn | VFACT-20; API-04, DEC-02, AC-02, PROOF-06/TC-06, PH-02-S01/S03, PH-05. |
| RFIND-07 (useful, adopter docs) | withdrawn | VFACT-21; OQ-05 = yes; guide and blueprint in goal.docs, AC-05, PH-05, TC-13; migration note in the changeset. |
| RFIND-08, RFIND-09 (process) | accepted by PM | out of scope, no contract change. |

Withdrawal is the reader's own transition for a finding that no longer stands; resolve and accept belong to the addressing role and the PM/CEO.

## Reproduction record (round 2)

- `.opencode/agents/pm.md:483-492,497` read: the tail's three acts run only on `consumed: true`; `consumed: false` with `up-to-date` is the no-work arm.
- `.opencode/agents/pr-manager.md:282-291` read: the branch is pushed raw before any PR operation.
- `.opencode/agents/ceo.md:287` read: the coordinated iteration merges per ready item then closeout and queue plan; no sync, no push.
- `doc/spec/features/feature-merge-verify-deploy.md:153,324-331` read: merge performs no fetch; a behind request is `merge.sync-required` (`behind-unconfirmed`).
- `jaiship contract classify GH-541 --paths packages/core/src/contracts/dispatch.ts,…` (a read that writes nothing): `contract` proposed from the path; `scripts/checks/surface-map.ts` read: `unflaggedSurfaces` → `change.map.protected`, exit 1, a member of `pnpm check`.
- `doc/decisions/TDR-0080-…:55,101` read: the one-merge bound and its revisit trigger; status `Proposed`.
- Ticket telemetry stays unreproduced (RFIND-05, now recorded in OQ-07/RSK-09).

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 2 material (RFIND-10, 11) · 2 useful on the change (RFIND-12, 13) · 7 withdrawn · 2 accepted.

## Findings

1. [material|critical] cross_artifact_consistency — contract#AC-01, DEC-01, DEC-07, OQ-06 (RFIND-10)
   Gap: open-sync records carry no `iteration`, so `consumed` stays false and the lane's own tail takes its no-work arm after an engine merge: no commit-range gate re-run and no CI read over the merged range for a lane without a pull request, and no push at all for a lane whose pull request exists, so the request stays behind and the next `jaiship merge` answers `merge.sync-required`. OQ-06's "each lane's own tail publishes the synced head" contradicts `pm.md:484-490`; no phase reconciles that rule; the CEO iteration AC-01 adds cannot complete.
   Suggested remediation target: contract
   Suggested fix: make the engine sync visible to the tail and the provider (additive answer member or unpublished-merge key for the three acts, or `sync --open` pushing verified heads through the lane push use case); declare the pm.md/spec/sync-page reconciliation and a proof of tail behaviour after an open sync.

2. [material|major] system_spec_consistency — contract#VFACT-18, flags, API-02, PH-01 (RFIND-11)
   Gap: `packages/core/src/contracts/dispatch.ts` matches the surface map's `contract` pattern; `flags.active`, the flags note and VFACT-18 say `contract` is not active. `check:surface-map` fails `pnpm check` on that touch, so AC-04 cannot hold.
   Suggested remediation target: contract (VFACT-18, note) and the PM's classify
   Suggested fix: `jaiship contract classify GH-541 --confirm contract --role pm`, decide the history-sourced proposals, correct VFACT-18.

3. [useful|minor] decision_capture — `doc/decisions/TDR-0080-…:55`; contract#DEC-07, NG-02, PH-05-S01 (RFIND-12): DEC-07 calls TDR-0080's revisit trigger but the amendment is an in-place doc-syncer edit. Target: contract — name it as a decision act delegated to @decision-advisor, or record why in-place.
4. [useful|minor] test_traceability — contract#PROOF-11, PROOF-12, DEC-06, PH-04-S01 (RFIND-13): PROOF-11's chained case now yields no rule (default-deny); the CEO-iteration proof is filed under AC-02; "merge stays byte-identical" has no notProven; DEC-06 is stale; the CEO's handling of `sync --open` exit 1 is unstated. Target: contract.

## Decision routing

- RFIND-10, 13: `change` — revise the contract. The publication choice (tail re-key vs push in `sync --open`) is the contract author's and PM's to record as a DEC/OQ; no human pause is needed.
- RFIND-11: PM command plus a VFACT-18 correction by the author.
- RFIND-12: `change` — or, if the owner treats the called trigger as a supersession, a record under `doc/decisions/**` through @decision-advisor.
- Pause Required: no.

## Gate result

NOT_READY. Two facets carry a material finding. The PM reopens `contract` naming RFIND-10. Round 3 is earned by this round's material findings and is within the large-change ceiling of 3; it requires that the goal or a decision changed in between, which RFIND-10's fix supplies.

Recorded verdict command: `jaiship review verdict GH-541 --reader pre-code-reader --round 2 --verdict fail`
