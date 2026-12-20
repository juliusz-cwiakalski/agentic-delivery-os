# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-585
Date: 2026-12-19
Pause Required: no

Reader: pre-code-reader, round 1 (allowed=yes, material_findings=0, large=yes, ceiling=3).
Reviewed: contract revision 1 (`7d44a6e3f`) at head `2f35c4820`; bundle `sha256:1babbf8389954df9d4061e412e52a872a3293d23823befffbd4fbce74ded014b3`; shape=phased; flags=thin-coverage, irreversible; `plan validate` = valid / tier full / readyForDevelopment=true; `lint change` = pass.
Ticket read from the tracker (OPEN, labels bug/change/priority:high, milestone M6: Efficient change delivery).
Prior readiness records: none. Prior findings: none.

## Facet Summary

- spec_completeness: FAIL
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: FAIL
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Count: 3 material, 3 useful, 1 cosmetic.

## Findings

1. [material|major] spec_completeness — contract#criteria.AC-03, proofs.PROOF-03, proofs.tests.TC-03, decisions.DEC-02/DEC-03, goal.scope.interfaces.API-2 (RFIND-01)
   Gap: Ticket AC-3's own check — "Checked by the same test with one lane's lease record unreadable: the other lane resumes" — is not traced. AC-03 and TC-03 say "lease or declared-scope record", but PROOF-03's observable builds only the declared-scope arm ("missing lane record or absent recorded worktree/contract"), and DEC-02/API-2 send a store-level unreadable lease record to the tear retry whose end state is the same refusal.
   Evidence (reproduced on base, `.local/dor-r1/repro.ts` S3, real `createSingleStateStore` jsonl store + `claimDispatchLease` with `lane.resume: true`): with GH-542's lease record unreadable, `readActiveLeases` answers `ok=false reason=torn code=state.store.torn` and GH-543's resume with a readable disjoint scope answers `ok=false kind=state code=state.store.torn summary="state failure (state.store.torn)"` — no lane named. Code: `packages/core/src/app/queue.ts:683-693` (one malformed record under the prefix is torn for the whole read), `:1987-1992`, `:2391-2392`, `:2415-2422`. The declared-scope arm already names the lane on base (S4: `…; scope:unreadable; ref:GH-542`), so the ticket's "names the lane whose record is unreadable" clause and the observability NFR point at the lease-record arm.
   Suggested remediation target: contract
   Suggested fix: add the lease-record arm — a resuming lane tolerates another lane's unreadable lease record, and a refusal names that lane and the record — with a red-on-base proof; or narrow AC-03 by a recorded decision that the PM confirms with the owner.

2. [material|major] system_spec_consistency — contract#facts.VFACT-03, decisions.DEC-02, API-1, API-2, work.PH-03-S01 (RFIND-02)
   Gap: VFACT-03's observed rule ("reports `state.store.torn` only when two consecutive observations are identical and the fence is absent or stale", copied from `doc/spec/features/feature-state-layer.md:165`) is false against the code and the base behaviour. `packages/core/src/state/shard/verify.ts:290-293` also returns the torn verdict at the fifth observation while the observation moved or a live fence is held; its comment at `:251-252` says "or at the declared attempt bound".
   Evidence (reproduced 3/3, `.local/dor-r1/repro-torn.ts`): a second store instance holding a live fence plus a ledger that fails verification makes the offline `readRecords` return `state.store.torn` after 75.2 ms; the same damage with no fence held returns it in 0.1 ms. That attempt-bound return is the path by which a healthy store under concurrent offline writers yields the ticket's `state.store.torn`, so DEC-02's "transient tear" premise rests on behaviour VFACT-03 denies, and API-1/API-2's "confirmed tear with no concurrent writer" cannot be decided at the claim.
   Suggested remediation target: contract
   Suggested fix: state the attempt-bound return in VFACT-03 and in PH-03-S01's `feature-state-layer.md` sentence; define the rule by budget alone — every `state.store.torn` on a resuming lane's resolution or claim is retried until the queue lease TTL (90 000 ms, `packages/core/src/contracts/queue.ts:52`) is spent, and only a tear that outlives the budget is returned.

3. [material|major] test_traceability — contract#proofs.PROOF-01, PROOF-07, TC-01, TC-06; work.PH-02-S02 (RFIND-03)
   Gap: no proof constructs a transient `state.store.torn` or `state.lock.busy` during a resuming lane's resolution or claim, so the bounded tear retry — the contract's whole remedy for the ticket's second identity — has no proof that can fail. PROOF-01/TC-01 only assert the identity's absence over a healthy store; PROOF-07/TC-06 pin doc sentences. `claimDispatchLease` today retries only `state.lock.busy` (`packages/core/src/app/queue.ts:2931`); a coder who omits or mis-implements the retry passes every gate.
   Evidence: finding 2's reproduction shows a transient torn verdict is constructible in about 75 ms, so a deterministic proof is feasible. Not reproduced on base: `state.store.torn` under real concurrent resumes (no run exercised it) — a gap, recorded as such.
   Suggested remediation target: contract
   Suggested fix: add a test and a proof obligation that inject a transient `state.store.torn` (then success through the injected delay with reason `claim-fence`) and a persistent one (budget spent, `state.store.torn`, no lease appended) on a resuming claim.

4. [useful|minor] plan_doc_update_coverage — contract#goal.docs, AC-05, PROOF-07, VFACT-11, PH-03-S01 (RFIND-04)
   Gap: the reconciliation set omits the pages that state the resume predicate being changed. "A recorded-lane resume … skips only the (consumed-iteration | that | this) refusal" is pinned by the doc-conformance GH549 rows (`tests/checks/doc-conformance.test.ts:5490-5620, 5738`) and stated on `feature-scheduling-engine.md` (:106, 366, 628, 665-666, 951), `feature-resident-daemon.md` (:328), `feature-result-contract.md` (:587), `nonfunctional.md` (:189), `guides/engine-first-operations.md` (:176), the m1 and m2 `queue` references, and `TDR-0080` (:163, :180), which records the lane-admission decision and its in-place GH-549 amendment. GH-585 makes a resume skip more than that refusal, yet none of these pages is listed and no amendment is recorded.
   Suggested remediation target: contract
   Suggested fix: add TDR-0080 (amended in place through `@decision-advisor`, as GH-549 did) and the other pages to `goal.docs`/PH-03, or record why each stays; keep AC-05's preserved "skips only" clauses qualified to the sync-iteration verdicts.

5. [useful|minor] test_traceability — contract#proofs.PROOF-01, TC-01, DEC-04, PH-01-S01 (RFIND-05)
   Gap: PROOF-01's base-red claim rests on a scheduling race. With two real processes a resume is refused `scope:unresolved` only when the second process's pre-fence read (`packages/cli/src/production.ts:8520`) precedes the first process's lease append and its in-fence read (`packages/core/src/app/queue.ts:2415`) follows it; a loaded runner can pass the case on base. The observable does not name the seam, and the re-resolution loop lives in the production `claimLease` composition.
   Evidence (reproduced deterministically on base, `repro.ts` S1/S2): two parked lanes with stale leases (heartbeat age 600 s against the 90 s TTL); GH-542 resumes first; GH-543 resuming with the snapshot taken before that claim is refused `queue.lease-conflict …; scope:unresolved; ref:GH-542` — the ticket's first identity; with the snapshot taken after the claim it is admitted.
   Suggested remediation target: contract
   Suggested fix: add a deterministic interleaving arm at the core seam and name the production composition as the seam the concurrent arm drives.

6. [useful|minor] plan_code_area_coverage — contract#work.impactAnswers, PH-02-S01, PH-02-S02 (RFIND-06)
   Gap: every impactAnswers entry says "this change leaves that behavior unchanged", including for surfaces PH-02 modifies: `tests/behaviour/queue-plan-overlap.test.ts` references `readDeclaredScopePaths` (`packages/cli/src/edge.ts:1172`), whose boundary errors PH-02-S02 changes; `tests/fixtures/queue/leases/fence-harness.ts`, `tests/fixtures/queue/integrity-breaches.ts` and `tests/behaviour/dispatch-lane-sync-admission.test.ts` consume `QueueClaimResult`, `DispatchAdmissionRefusal` and `QueueDeclaredScope`, which gain the retryable signal of PH-02-S01.
   Suggested remediation target: contract
   Suggested fix: state which consumer edits are expected (none, with the reason), so a ripple is a plan gap and not an out-of-plan edit.

7. [cosmetic|nit] cross_artifact_consistency — contract#facts.VFACT-01 (RFIND-07)
   Gap: VFACT-01 calls the pm-notes "committed"; `chg-GH-585-pm-notes.yaml` is untracked at the reviewed head (`git status` `??`). The fact holds for the working-tree file only.
   Suggested remediation target: contract
   Suggested fix: write "the pm-notes in the change folder", or commit the file before the contract is revised.

## What reproduction established

Run from the lane worktree on base, read-only for source; scratch under `<changeFolder>/.local/dor-r1/` (git-ignored).

| Command | Observed |
|---|---|
| `bun test tests/behaviour/dispatch-lane-overlap-admission.test.ts` | 18 pass, 0 fail |
| `bun test tests/behaviour/queue-park-causes-s17.test.ts` | 7 pass, 0 fail |
| `bun test tests/behaviour/lane-admission-spec-current-truth.test.ts` | 14 pass, 0 fail |
| `bun test tests/behaviour/dispatch-lane-sync-admission.test.ts` | 15 pass, 0 fail |
| `bun run .local/dor-r1/repro.ts` (S1–S4) | S1 `queue.lease-conflict … scope:unresolved; ref:GH-542`; S2 admitted; S3 `state.store.torn`, no lane named; S4 `… scope:unreadable; ref:GH-542` |
| `bun run .local/dor-r1/repro-torn.ts` ×3 | live fence held: `state.store.torn` after 75.2 ms; no fence: 0.1 ms |
| `jaiship plan validate GH-585` | valid, tier full, readyForDevelopment=true |
| `jaiship lint change GH-585` | pass (it appended capsule event sequence 10, `gate.outcome change.lint.v1`; landed with the findings commit) |

Established: the ticket's first identity and its mechanism (DEC-02's race claim is confirmed); a persistent unreadable lease record produces an unnamed `state.store.torn` on base; a live fence with a non-verifying ledger produces a transient `state.store.torn` at the observation bound.
Not established: the incident's own session evidence (2026-12-17 04:08Z–05:10Z counts and timings), whether the incident's `state.store.torn` was transient or persistent, and `state.store.torn` under real concurrent resumes.

## Decision routing

- RFIND-01: `change` — the contract author covers the lease-record arm or narrows AC-03; a narrowing needs the PM's confirmation with the owner, because it changes what the ticket's third criterion requires.
- RFIND-02, RFIND-03: `change` — facts, decision and proofs of the contract.
- RFIND-04: `change` for the page list; the TDR-0080 in-place amendment is a decision-record act for `@decision-advisor` once the PM agrees.
- No decision needs a human pause.

## Observations that are not findings

- PROOF-04 (the `ts-aggregate` gate) is `requiredForMerge: false`; sibling contracts use both values, and phase 9 runs the gate.
- A resuming lane is admitted independent of the numeric cap even when no live scope is readable (API-1, DEC-03). This follows ticket AC-3 and is recorded; the reconciled spec should say it in one sentence.

## Next command

`jaiship workflow reopen GH-585 contract --reason RFIND-01` (PM), then the contract author revises; RFIND-02 and RFIND-03 block the same reopen.
