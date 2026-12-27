# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-686
Date: 2026-12-26
Pause Required: no

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Verification performed (reproduce before judging)
- Targeted re-review on the contract revision 6 delta (rev 4 → rev 5 `d644a10d1`, rev 6 `6c602ee8d`) answering round-1 RFIND-01..04; additive VFACT-10, VFACT-11, PH-03-S03; all prior identifiers preserved.
- Bundle: `jaiship context bundle GH-686 --for pre-code-reader --ref GH-686` → shape=phased flags=contract,thin-coverage,irreversible revision=6 bundle=sha256:1861e3920090d35ce66fb1f795469e5b45b5344276e6ba478226106f247f33b9; ticket section not served (fetched from GitHub instead: `GITHUB_TOKEN="$(gh auth token)" gh issue view 686 --repo juliusz-cwiakalski/agentic-delivery-os --json ...` → OPEN, M6, ACs for parallel fresh admission, wave admission, genuine-unreadable fail-closed, unit/behaviour tests). Sections goal/criteria/facts/decisions/proofs/work/flags fetched via `jaiship context get`.
- Gates: `jaiship plan validate GH-686` → verdict=valid artifact=yaml:chg-GH-686-contract.yaml tier=full readyForDevelopment=true; `jaiship lint change GH-686` → verdict pass, exit 0; `jaiship preflight GH-686 --json --no-service` → exit 0 verdict pass (citations 42, commands 55, literals 23, gates 3, obligations 6, impact 25, no misses; typed-block skipped); `jaiship workflow status GH-686` → pre_code_read; `jaiship review rounds allowed GH-686 --reader pre-code-reader --round 2` → allowed=yes (material_findings=4, ceiling=3).
- RFIND-01 verification (source + contract): contract goal/DEC-01/AC-04/API-1/API-2/PH-01-S02/S03/note/RSK-02 now define provisioning as no durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet, and resolve precedence newest `dispatch.lane` decides (`worktreePath` reads it, pathless reads invoking checkout regardless of any lane-worktree record), else newest pre-session `dispatch.lane-worktree` `worktreePath`. `packages/core/src/contracts/queue.ts` QueueActiveLease carries `acquiredAt`; `packages/core/src/app/dispatch-ledger.ts` `latestDispatchLaneWorktreeFor` and `readDispatchLanes` return newest per ref; `packages/cli/src/production.ts` laneDeclaredScope/resolveLiveDeclaredScopes read only `dispatch.lane` today; `packages/cli/src/edge.ts` readLiveDeclaredScope returns unreadable when lane undefined/absent (base behavior reproduced from source). Addressed.
- RFIND-02 verification: PH-03-S03 now a @decision-advisor decision act (PM coordinates) amending TDR-0078/TDR-0080 in place from DEC-01..DEC-03/AC-01..AC-06, including TDR-0080 B-5 qualification; PH-03-S01/S02 text kept free of decision-record authoring. Addressed.
- RFIND-03 verification: `doc/spec/features/feature-state-layer.md` added to goal.docs, PH-03 paths, AC-06, API-3, VFACT-07/VFACT-11, PROOF-07, TC-06; qualification of prior GH-585 clauses and TDR-0080 B-5 planned. Partially addressed; residual incomplete pin inventory raised as RFIND-07 (test evidence below).
- RFIND-04 verification: newly claimed lease arm (`acquiredAt` later than newest durable record's `recordedAt`, recorded worktree absent) added as provisioning pending with pinned bound refusal `; scope:unresolved; ref:<ref>; cause:retry-exhausted` (matches existing `scopeUnresolvedFailure` in `packages/core/src/app/queue.ts` line 3181); older-lease recorded absence stays immediate `scope:unreadable`. VFACT-04/VFACT-10 support the ordering (lease claim before provisioning/lane record; fresh dispatch re-creates worktree at recorded path per `feature-dispatch-engine.md` line 233). Addressed.
- RFIND-05: accepted by PM (settled); rev 6 additionally pins the bound token in AC-03/DEC-01/API-1/PROOF-04/note.
- RFIND-06: accepted by PM (settled); RSK-01/OQ-01 now record the stale-mid-provisioning residual.
- Doc pin evidence for RFIND-07: `tests/checks/doc-conformance.test.ts` GH585_ROWS require fresh-dispatch fail-closed clauses on 12 pages, including feature-dispatch-engine.md (line 10297), feature-queue-ready.md (10313) and m1/commands/dispatch.md (10329), plus feature-scheduling-engine.md (10376); GH630_PRESERVED_PHRASES repeats the queue-ready phrase (12868). Contract VFACT-11 (line 90), AC-06 (line 68), PH-03-S01 (line 208) and PH-03-S02 (line 225) enumerate only 9 rows and omit the three pages above and the GH-630 preserved phrase; PH-03-S02 also omits feature-scheduling-engine and says "preserve every other prior pin".

## Findings
1. [material|major] cross_artifact_consistency / system_spec_consistency / plan_doc_update_coverage — doc/changes/2026-12/2026-12-26--GH-686--concurrent-fresh-dispatch-admission/chg-GH-686-contract.yaml#VFACT-11/AC-06/PH-03-S01/PH-03-S02 (RFIND-07)
   Gap: The doc-reconciliation plan enumerates only 9 GH-585 rows and omits three GH585_ROWS that pin fresh-dispatch fail-closed clauses on declared pages: feature-dispatch-engine.md (doc-conformance.test.ts:10288/10297 "Fresh dispatch ... keeps the delivered fail-closed scope:unreadable/scope:unresolved refusal"), feature-queue-ready.md (10303/10313 "Fresh-dispatch admission stays fail-closed: ..."), and m1/commands/dispatch.md (10319/10329 "Fresh-dispatch admission keeps the fail-closed ..."). It also misses GH630_PRESERVED_PHRASES (12859-12868) which re-pins the queue-ready phrase in the same test file, and PH-03-S02's row list omits feature-scheduling-engine (10376) although AC-06 and PH-03-S01 include it. AC-06 requires each prior GH-585 fresh-dispatch-unchanged clause to be qualified while PH-03-S02 says "preserve every other prior pin", so qualifying these pages as required makes `bun test tests/checks/doc-conformance.test.ts` (cmd-docs) fail on those pins unless the coder edits pins the plan declares out of scope; conversely, preserving them leaves stale current-truth claims. VFACT-11's observed statement that only the 9 listed rows require the clause is incomplete/false.
   Suggested remediation target: contract
   Suggested fix: List all 12 GH585_ROWS pages with fresh-dispatch clauses (add feature-dispatch-engine, feature-queue-ready and m1/commands/dispatch) and feature-scheduling-engine in PH-03-S02, name GH630_PRESERVED_PHRASES and its queue-ready phrase as an updatable pin, correct VFACT-11, and replace "preserve every other prior pin" with preserving all other pins except the qualified fresh-dispatch clauses.

2. [useful|minor] contract — doc/changes/2026-12/2026-12-26--GH-686--concurrent-fresh-dispatch-admission/chg-GH-686-contract.yaml#goal/DEC-01/API-2 (RFIND-08)
   Gap: "newly claimed session-less live lease" names no field or predicate in the sources: QueueActiveLease (packages/core/src/contracts/queue.ts lines 84-97) carries no session identity, and API-2/PH-01-S03 pass only the lane fact, live lease `acquiredAt` and newest durable record `recordedAt` into resolution. The actual discriminator is `acquiredAt` later than the newest durable record's `recordedAt` with the recorded worktree absent; "session-less" risks a coder adding a session read the contract otherwise excludes.
   Suggested remediation target: contract
   Suggested fix: Define "session-less" or remove it and state the predicate solely as newly claimed (`acquiredAt` later than the newest durable record's `recordedAt`) with absent recorded worktree.
   Non-material reason: Material only if classification required reading session state or a session-introspection/file read, which would add a read the contract otherwise excludes; the stated acquiredAt/recordedAt and absent-worktree comparison is implementable without it.

## RFIND status
- RFIND-01: addressed (resolved, closed by this verdict).
- RFIND-02: addressed (resolved, closed by this verdict).
- RFIND-03: addressed for its named fix (feature-state-layer added, qualification planned); residual incomplete pin inventory carried as RFIND-07.
- RFIND-04: addressed (resolved, closed by this verdict).
- RFIND-05: accepted by PM (settled); bound token pinned in rev 6.
- RFIND-06: accepted by PM (settled); stale-mid-provisioning residual recorded in RSK-01/OQ-01.
- RFIND-07: material, open — blocks READY.
- RFIND-08: useful, open — non-material.

## Next remediation target
`contract` via `@contract-author`: fix RFIND-07 (and optionally RFIND-08), then re-run lint change, preflight, plan validate. Round 3 requires a material finding in round 2 (RFIND-07) and the large-change third-round goal/decision change gate.
