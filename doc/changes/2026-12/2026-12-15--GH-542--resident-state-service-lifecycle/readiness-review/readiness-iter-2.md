# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-542
Date: 2026-12-15
Pause Required: no
Reader: pre-code-reader (round 2 of a ceiling of 3; the next round is the last the tool grants)
Contract: chg-GH-542-contract.yaml revision 6, bundle sha256:3201aa03…76dba (state read as `pre_code_read` via `workflow status`)
Governing record: doc/decisions/TDR-0095 (Proposed; scoped supersession of TDR-0090 D1/C-10; amends GH-518 DEC-04)
Plan source: `jaiship plan validate GH-542` → `verdict=valid artifact=yaml:chg-GH-542-contract.yaml tier=full readyForDevelopment=true`

Scope of this round: the delta from revision 3 (round 1) to revision 6 — commits `33b0907c7`, `dbf960d9c`, `41d9037a1`,
`f0e62ea39` — plus TDR-0095 and its index/register rows. The delta changes scope (the production doctor is now mounted)
and interfaces (API-4, API-5), so every facet was re-evaluated against the delta rather than only the touched ones.
No code exists yet (branch diff since the round-1 verdict: contract, pm-notes, events, readiness-iter-1, TDR-0095,
00-index.md, 00-register.md). RFIND-10 and RFIND-11 are accepted by the PM and were not re-raised.

No pause is required: all four material findings are contract revisions the PM and contract-author can make (one needs
a TDR-0095 wording change by @decision-advisor). None needs the owner's answer before round 3; the owner's host check
is a delivery-time dependency that must be typed as a gate (RFIND-15), not a DoR pause.

## Round-1 findings: verified against revision 6

| Finding | Status | What revision 6 does | Evidence read or run |
|---|---|---|---|
| RFIND-01 | Confirmed fixed | TDR-0095 D-2 verdict: marker presence and consistency with the composed source, never snapshot freshness; one verdict read by status, ensure, first-start, install status and doctor; append-between-starts vector in AC-04, PROOF-05, TC-05; prior pin re-pinned by PROOF-09, TC-08; `state-service-process.test.ts` declared in PH-03 | criteria, decisions DEC-03, proofs, PH-03 paths; `service-main.ts:525-545` still the delivered freshness verdict to be replaced |
| RFIND-02 | Confirmed fixed | Production doctor mounted in this change: API-4, API-5, AC-03, PROOF-04, PROOF-11, TC-04, TC-10; PH-04-S03; OQ-01 removed; NG-04 forbids deferral | goal, work PH-04; `reference-page-parity.test.ts:104-106` (the pin to flip) |
| RFIND-03 | Fixed except readiness | Install chain recorded as VFACT-18/19 and stated in AC-01, DEC-01, TDR-0095 D-1.6; stop bound, timeout action and no-escalation defined; owner-run host check added as PH-06-S05. The readiness predicate still cannot observe the first migration (RFIND-12) | `install.ts:176-196`; `service-main.ts:577,591,883,972`; `lock.ts:106-112` |
| RFIND-04 | Confirmed fixed | DEC-04 and the notes say all eight flags are confirmed and cite capsule events 5 and 13 | decisions, notes |
| RFIND-05 | Confirmed fixed | `cmd-baseline` runs 15 touched suites before the first edit (PH-02-S00) | work commands |
| RFIND-06 | Confirmed fixed | PH-05 keeps "signals no service process" scoped to a lane stop or kill; PH-06-S02 narrows the pin | PH-05-S01, DEC-04, notes |
| RFIND-07 | Confirmed fixed | TDR-0095 with scoped supersession, index row and prose, register row; state and doctor reference pages in goal.docs and PH-05; PROOF-10, TC-09 pin the record | TDR-0095 lines 1-100, 389-465; `00-index.md:127,289`; `00-register.md:14,30,45`; 213 doc/decision checks pass |
| RFIND-08 | Confirmed fixed | Relative `backupPath`, mode 0600 via `writeSnapshotAtomically`, partial-file cleanup, identical-backup reuse — all in AC-04, API-2, DEC-03 | criteria, goal |
| RFIND-09 | Confirmed fixed | AC-02, API-1, DEC-01, PROOF-02, TC-02 cover drain and immediate stops; TDR-0095 D-1.3 | criteria, proofs |

All nine are `resolved` in the typed record and none is re-raised. RFIND-03's residual is carried by the new RFIND-12.

## Reproduction (what was established this round, and what was not)

Established:

- `jaiship workflow status GH-542` → `state: pre_code_read`; `review rounds allowed --round 2` → allowed (3 material findings, ceiling 3).
- Sections read through `context get` at revision 6 (goal, facts, criteria, decisions, proofs, work, flags, notes); TDR-0095 read in full.
- `stateServiceAvailability` is lock liveness only (`packages/core/src/state/service/lock.ts:106-112`); `status` answers `running: current.live` (`service-main.ts:972`); the lock is acquired at `:577`, before the load at `:591` and the listen at `:883`. This is the basis of RFIND-12.
- Doctor-mount blast radius: `grep` finds seven undeclared tests pinning the 41-family count or tail and two using `doctor` as the undeclared family, plus two `MOUNTED_FAMILIES` fixtures that must equal the list; none of the eleven is named in the contract. `bun test` over the nine test files on the base → 65 pass, 775 expects (green today, red after PH-04-S03).
- `bun test` over the four parity and coverage suites PH-04 will flip → 24 pass on the base.
- `bun test` over eleven doc/decision check suites (213 tests, 1390 expects) → all pass with TDR-0095, its index row and its register row in place; TDR-0090 is unedited (`git diff --stat` shows no change to it).
- Every path the six phases declare exists on the base; `jaiship blockers list GH-542` → `revision 0`; `jaiship plan validate GH-542` → valid.
- VFACT-10 now states the freshness verdict accurately; VFACT-18..22 line references spot-checked (install gate 176-196, prompt-required set 41 entries ending `message`, parity pin at 104-106).

Not checked, and so not assumed:

- `jaiship state service status`, `install status`, `doctor` and any `systemctl` call were not run: outside the command-policy allowlist and, for the host check, the owner's to run.
- First-start migration duration on the real store remains unmeasured; the cost of the verdict on a real store is inferred from `inspectComposedShard` calling `verifyStoreDirectoryStable`, not timed.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: FAIL
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

test_traceability passes structurally: AC-01..07 each carry a proof (PROOF-01..11) and a test case (TC-01..10); the missing
vectors are charged to RFIND-12 and RFIND-13 under ac_quality. decision_capture passes: the lifecycle and verdict decisions
are now in TDR-0095, cited by DEC-01, DEC-03 and DEC-05, with the register and index rows in place (RFIND-16 is a wording
note). plan_doc_update_coverage passes: goal.docs names thirteen documentation paths (RFIND-17 notes one budget sentence
outside them). dod_defined passes.

## Findings

Recorded through `jaiship review finding add-batch` in one commit, `9000684f9` (RFIND-12..17).

1. [material|major] ac_quality, cross_artifact_consistency, system_spec_consistency — RFIND-12 (design) — contract AC-01, API-1, API-2, DEC-01, PROOF-01
   Gap: The "unbounded first-migration wait" returns at lock acquisition. Readiness is "live lock + status answering
   running"; the contract's own API-2 orders lock → verdict → migration → load → listen, and `status.running` is lock
   liveness (`service-main.ts:577,591,883,972`; `lock.ts:106-112`). Daemon start therefore reports success before the
   service is reachable; a first migration that fails after spawn leaves a running daemon without its service, against
   DEC-01's fail-closed model; during the migration window a live lock makes gating writes refuse
   `state.service.unavailable` with no fallback (`feature-state-layer.md:134`). No vector injects a slow or failing first
   migration. This is the part of RFIND-03 that persists.
   Flag escalation: `contract` (pm). Suggested remediation target: contract.
   Suggested fix: readiness = socket reachability + matching live lock, and for a store read not-migrated before the spawn
   also verdict = migrated; state the post-spawn migration failure outcome; add the slow and failing first-migration vectors
   to PROOF-01.

2. [material|major] spec_completeness, ac_quality, cross_artifact_consistency — RFIND-13 (contract) — contract AC-04, API-2, DEC-03, PROOF-05
   Gap: "An existing differing backup is refused untouched" and "migrate repairs every not-migrated verdict" contradict
   each other in a reachable state (post-split re-migration, a crash between backup and marker writes followed by offline
   appends, a store restored beneath its marker), and the guard contradicts TDR-0095 C-8, D-2.4 and D-3. Under DEC-01 the
   daemon then fails closed with no named operator remedy; the vectors test the two rules separately.
   Flag escalation: `contract` (pm). Suggested remediation target: contract.
   Suggested fix: per-extent backup names, or archive-and-replace on explicit migrate, or a typed operator-repairable
   refusal with its remedy; reconcile TDR-0095 D-3; add the combined vector.

3. [material|major] plan_coverage, plan_code_area_coverage — RFIND-14 (contract) — contract API-5, PROOF-11, PH-04-S03, PH-06-S04
   Gap: Appending doctor as the 42nd family breaks nine undeclared test files and two undeclared fixtures that pin 41,
   the tail order, fixture equality, or `doctor` as the undeclared family. None is in cmd-parity or cmd-baseline; all nine
   are green on the base (65 pass), so the regression appears first at PH-06's aggregate gate when only three PH-06 paths
   are writable.
   Flag escalation: `contract` (pm). Suggested remediation target: contract.
   Suggested fix: declare the eleven files in PH-04, add them to cmd-parity and cmd-baseline, extend PROOF-11 and TC-10.

4. [material|major] plan_coverage — RFIND-15 (contract) — contract PH-06-S05, OQ-08, DEC-04
   Gap: A coder step whose evidence only the owner can produce (an install on the reference host, a daemon unit restart),
   with `handsOver.required` false on every phase, no blocker or owner gate (`blockers list` → revision 0), an autonomous
   delivery mode, and a `ts-aggregate` verify that proves nothing about it. The every-step-done guard then stalls PH-06,
   or the coder overreaches or records placeholder evidence.
   Flag escalation: `contract` (pm). Suggested remediation target: contract.
   Suggested fix: type the host check as an owner gate or question due by PH-06, or move it to the pull-request gate;
   keep S05 as "record the evidence once answered" with a matching verify.

5. [useful|minor] decision_capture — RFIND-16 (design) — TDR-0095 lines 126, D-4, Negative Outcomes, Unresolved Questions
   Gap: The record still says it does not mount the production doctor (GH-542 OQ-01) and defers to OQ-03; revision 6 mounts
   it and numbers its questions OQ-02..08. "A daemon never run without its owned service" sits beside D-1.7. PH-05-S03
   makes the record read-only, so only @decision-advisor can correct it.
   Suggested remediation target: contract (a decision-advisor edit to the record before PH-06 pins it).

6. [useful|minor] system_spec_consistency — RFIND-17 (design) — contract API-2, API-3, API-4
   Gap: `install status` and each doctor run now pay a composed-source verification to the recorded extent plus a backup
   hash; `feature-doctor.md:383` and the nonfunctional doctor row promise one shared verified ledger read, and
   nonfunctional.md is outside goal.docs.
   Suggested remediation target: contract — a cost note or bound, and the budget sentence in the reconciliation scope.

## Checks that passed on the delta

- Ticket fidelity: scope items 1 and 3 and AC-01, 02, 04 and 05 are each carried; the doctor clause of AC-03 is now
  delivered on the product surface by mounting (RFIND-14 is about declaring its test blast radius).
- Security and data acceptance first: PH-01 (acceptance-author, `dependsOn: []`) covers the append-between-starts case,
  the backup guard, the relative path and the production-mounted doctor.
- Stop modes: AC-02 covers drain and immediate, the terminal record and control-server stop before the single
  pid-targeted SIGTERM.
- Decision record: TDR-0095 is Proposed with null `decision_date`, `supersedes: [TDR-0090]`, D-1..D-4; index and register
  rows present; TDR-0090 unedited; 213 existing doc/decision checks pass.
- Pin ordering: PH-05 keeps the current-truth pin green; only PH-06 narrows it.
- Changeset and gate ordering unchanged from round 1 (PH-06 adds the changeset before the aggregate).
- Rollback plan and risks are in the notes (`scheduling-rollback-preflight`); all eight flags confirmed; owner gates
  remain to be materialized by the PM before completion.

## Next

This is the last round the ceiling grants after this one. `jaiship workflow reopen GH-542 contract --reason RFIND-12`
(naming also RFIND-13, RFIND-14, RFIND-15), revise, then
`jaiship review rounds allowed GH-542 --reader pre-code-reader --round 3`. If the same gap persists past the ceiling, the
tool refuses and the PM escalates to the owner.
