# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-596
Date: 2026-12-20
Pause Required: no

Reader: readiness-reviewer (pre-code-reader), round 1
Change folder: `doc/changes/2026-12/2026-12-20--GH-596--environmental-gate-stop-readmission/`
Branch: `feat/GH-596/environmental-gate-stop-readmission` (base `main-tools`)
Contract read: `chg-GH-596-contract.yaml` revision 2, bundle `sha256:3fd15fb52b9fdef03eac1f7c953179aee8172918c8a6d1dc028ff81a828e7411`, shape `phased`, flags `thin-coverage`, `contract`
Plan source: `yaml:chg-GH-596-contract.yaml` (`jaiship plan validate GH-596` → valid, tier full, readyForDevelopment=true)

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: FAIL
- system_spec_consistency: FAIL
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: PASS
- dod_defined: PASS

One root cause fails three facets: RFIND-01. The other eight findings are `useful`; they fail no facet and earn no round on their own.

## Reproduction

Established, with the command or line read:

- Ticket and both comments are owner-authored (`gh issue view 596 -R juliusz-cwiakalski/agentic-delivery-os --json ...`: two comments, association OWNER, 2026-12-18T11:37:46Z and 2026-12-19T11:22:11Z). The bundle's `ticket` section carries only the title ("the tracker read was not supplied"), so the body was read through `gh`.
- VFACT-08's command, `bun test` over the eleven cited files: 186 pass, 0 fail, 11 files, exit 0. This matches the contract's observed claim. Log: `/tmp/opencode/gh596-dor/vfact08.log`.
- VFACT-05: `packages/cli/src/commands/verify-gates.ts:857-865` records `aggregate-check-timed-out` for a timed-out aggregate run.
- VFACT-03: `packages/core/src/contracts/dispatch.ts:739-768` declares lane states `active | terminal` and a `DispatchLaneRecord` with no stop fields.
- VFACT-02 and VFACT-04: `packages/core/src/app/dispatch.ts:1149-1155` refuses `dispatch.resume-parked` on a standing peak park; `DispatchPorts` has no host-load or blocker-publication port.
- VFACT-06 and VFACT-07: `packages/core/src/config/catalog.ts:616-631` lists eleven lane keys; `.jaiship/config.yaml:216-266` carries the command policy and the surface map.
- Recorded gate outcomes under `doc/changes/**/events.jsonl`, gate set `delivery.quality-gates.v1*`: 864 gate entries (560 `fail`, 304 `pass`), 23 prefixed `aggregate-check-timed-out`, 537 other failed entries with none containing `timeout` or `load`. Outcomes per day: 2026-12-17 15 timed-out, 7 failed, 2 passed; 2026-12-18 0 timed-out, 8 failed, 7 passed. The payload is `{gateSet, headSha, gates:[{gateId, verdict, reason}]}`; 427 gate entries carry the marker `shared: see first gate`. The same files record `change.lint.v1`, `change.preflight.v1` and `delivery.merge.gates.v1` outcomes.
- The rule RFIND-01 turns on: `doc/decisions/TDR-0052-in-process-bounded-restart-loop.md:52` and `:116-129` (C-1 and C-2, each Negotiable: no); `doc/spec/features/feature-dispatch-engine.md:133` and `:166`; `doc/spec/features/feature-session-lifecycle-economics.md:195`; `doc/quality/test-specs/test-spec-dispatch-engine.md:72` and `:379-380`; `packages/core/src/app/dispatch.ts:1682-1685`; `tests/conformance/dispatch/dispatch-parity-stall-loop.test.ts:762`; `doc/guides/change-lifecycle.md:256`.
- `jaiship contract classify GH-596` proposes `first-of-a-kind` (source=history) and wrote nothing.
- Host at review: 16 threads, 1-minute load average 8.10.

Not established:

- Which recorded outcomes the six 2026-12-17 gate-state stops followed. The lane stop records live in the state store and were not read.
- Whether any 2026-12-18 `aggregate-check-failed` outcome was caused by host load.
- The 26.2 lane-hour measurement; it is retrospective data outside the repository.
- The ticket's claim that the host load signal comes from the product's existing host observation: no load reader exists under `packages/**` (RFIND-06).
- `preflight` and `lint change` were not re-run. The capsule records preflight gate outcomes at sequences 3, 5, 6 and 10.

## Findings

Recorded by one `review finding add-batch` (commit `934c414d7`), capsule sequences 12 to 20. Findings file: `readiness-review/findings-iter-1.yaml`.

1. [material|major] decision_capture, system_spec_consistency, plan_doc_update_coverage — contract#decisions.taken[DEC-03] (line 79), also DEC-05 (83), AC-06 (51), goal.docs (18) — RFIND-01, category `contract`, route contract-author
   Gap: DEC-03 waits after a completed session and then resumes the recorded session. That is a clean session exit made restart-eligible, which TDR-0052 C-1 and DC-2 forbid (Negotiable: no) and whose revisit trigger reopens "with an incident". Four current-truth statements say the same. The contract cites no TDR-0052 and carries no decision record, although `change-lifecycle.md:256` requires one for a precedent-setting decision. It is silent on `economics.restart` and `restart-budget` accounting for a re-admission iteration. `goal.docs` and AC-06 omit `feature-session-lifecycle-economics.md` and the dispatch-engine test-spec page, while AC-06 and DEC-05 require existing statements be preserved.
   Suggested remediation target: contract
   Suggested fix: add a DEC that cites TDR-0052 and routes the exception to a decision record under `doc/decisions/**` (PM delegates to @decision-advisor); state whether a re-admission appends `economics.restart` or consumes `restart-budget`; add both pages to `goal.docs`, AC-06 and PH-03; scope the "always terminal" sentences to the bounded exception.

2. [useful|minor] plan_coverage, cross_artifact_consistency — contract#DEC-02 (77), PH-02-S01..S03 — RFIND-02, category `design`
   Gap: a second outcome shape and a classifier in the handover-gate module, while `domain/gate-reuse.ts:40,266` and `production.ts:4559` already read recorded outcomes; no step or rule for the production `gateStop` read (`production.ts:7451`), and one events file interleaves four gate sets.
   Suggested remediation target: contract
   Suggested fix: anchor DEC-02 on `RecordedGateOutcome`, add a step and a selection rule (quality-gates gate set, lane head) with a proof over recorded events, and drop or declare the verify-gates.ts predicate sharing.

3. [useful|minor] ac_quality — contract#DEC-02 (77), PROOF-02 — RFIND-03, category `design`
   Gap: the signal is unmeasured against recorded evidence (15 timed-out against 7 failed on 2026-12-17; 0 against 8 on 2026-12-18), and the free-text `timeout`/`load` clause has no pinned negative.
   Suggested remediation target: contract
   Suggested fix: state the signal's reach in DEC-02 and pin the timed-out prefix only, or add negative cases for the token clause.

4. [useful|minor] system_spec_consistency — contract#DEC-01 (75) — RFIND-04, category `design`
   Gap: `parked:environmental` and `parked:non-environmental` form a third parked vocabulary; generic `startsWith("parked:")` parsers exist, and a non-parked stop is labelled parked.
   Suggested remediation target: contract
   Suggested fix: name the dispatch stop reasons without the queue's `parked:` grammar, or state the separation in DEC-01 and the scheduling-engine page.

5. [useful|minor] ac_quality — contract#DEC-03 (79), TC-03 — RFIND-05, category `design`
   Gap: stop-record state, lease renewal during the wait, the resume prompt and the lifetime of `readmissionCount` are unstated.
   Suggested remediation target: contract
   Suggested fix: decide each in DEC-03 and extend TC-03 where a proof can observe it.

6. [useful|minor] spec_completeness — contract#DEC-04 (81), OQ-03 — RFIND-06, category `design`
   Gap: the ticket's "existing host observation" is not reproduced; the reader is new and its unit lives only in an open question's default.
   Suggested remediation target: contract
   Suggested fix: state the new reader and its signal in DEC-04 and on the config-layer page.

7. [useful|minor] test_traceability — contract#AC-04 (49), PROOF-03 — RFIND-07, category `contract`
   Gap: "blocker timing unchanged" has no observable on the run path and no proof predicate.
   Suggested remediation target: contract
   Suggested fix: drop the clause or name the observable.

8. [useful|nit] cross_artifact_consistency — contract#DEC-05 (83) — RFIND-08, category `contract`
   Gap: DEC-05 says `flags.active` carries `irreversible`; the flag list is `[thin-coverage, contract]`.
   Suggested remediation target: contract
   Suggested fix: name `irreversible` as the pending owner gate.

9. [useful|minor] spec_completeness — ticket comment 2026-12-19, contract#openQuestions[OQ-01] (87) — RFIND-09, category `process`, route PM
   Gap: the owner's scope proposal is deferred by default and no follow-up ticket is named.
   Suggested remediation target: contract (OQ-01) and pm-notes
   Suggested fix: file a follow-up ticket or ask the owner.

## Decision routing

- RFIND-01 is a `system` decision: the bounded re-admission is a precedent-setting exception to TDR-0052. The PM delegates a decision record to @decision-advisor. No human input is needed, because ticket AC-02 is the owner's mandate for the exception.
- RFIND-09 is a `change` decision: a follow-up ticket or an owner ask.
- OQ-02 and OQ-03 are `change` decisions on owner-delegated defaults; both are recorded.

## Notes for the PM

- `contract classify GH-596` proposes `first-of-a-kind` (source=history). It is unanswered; confirm it or remove it with a VFACT.
- The state store answered `state.lock.busy` five times before the findings batch landed. Each failed attempt appended nothing; this was verified before every retry (findings 0, capsule ending at sequence 11). The batch landed once.
- Round 2 is earned by RFIND-01. Request it with `jaiship review rounds allowed GH-596 --reader pre-code-reader --round 2` before it starts; the ceiling is 3 for a large change.

## Result

NOT_READY. RFIND-01 blocks delivery. Remediation target: the contract (reopened through the PM), never delivery.
