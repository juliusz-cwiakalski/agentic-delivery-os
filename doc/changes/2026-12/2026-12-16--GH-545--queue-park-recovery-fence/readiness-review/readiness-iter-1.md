# Readiness Review Iteration 1

Verdict: READY
Work Item: GH-545
Date: 2026-12-16
Pause Required: no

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

## Artifact set read
- `jaiship context bundle GH-545 --for pre-code-reader --ref GH-545`: shape `phased`, flags `thin-coverage, data, irreversible`, state `pre_code_read`, revision 7, bundle `sha256:ec71bd80d57f3400c52421a36e3fb3bc316c055ab5fcfb7eca7e878df030b415`, missing `ticket` (tracker read not supplied). The bundle prints only the section index, so `goal`, `facts`, `criteria`, `decisions`, `proofs`, `work`, `flags`, `notes` and `state` were read with `jaiship context get ... --role pre-code-reader`; the ticket section carries the title only.
- Source ticket `gh issue view 545` (OPEN, labels `bug, change, priority:high`, milestone `M6: Efficient change delivery`): problem, observed evidence of 2026-12-15, and three expected bullets.
- `jaiship plan validate GH-545` -> `valid`, artifact `yaml:chg-GH-545-contract.yaml`, tier `full`, `readyForDevelopment=true`. `jaiship review rounds allowed GH-545 --reader pre-code-reader --round 1` -> allowed. `jaiship review finding list GH-545` -> 0 findings before this round. `jaiship lint change GH-545` -> 9 gates pass (its `gate.outcome` event is sequence 19 in the batch commit). `jaiship brief change GH-545` -> all add-ons position-unmet before delivery, only `irreversible` sign-off (due `pr`) owner-signable; `jaiship blockers list GH-545` -> revision 0. `jaiship contract classify GH-545` -> one history-derived `first-of-a-kind` proposal, nothing written.
- Spec pages `feature-scheduling-engine.md`, `feature-state-layer.md`, `feature-peak-pausing.md`, `feature-dispatch-engine.md`, plus `feature-result-contract.md`, TDR-0092 (C-2), the GH-487 contract and `.changeset/config.json`, `.github/workflows/ci.yml` (`ts-aggregate` runs `pnpm check`), `.jaiship/config.yaml` (command policy, surface map).

## Ticket reproduction (what was established)
Scratch reproduction written to the per-change `.local` scope and run there with `bun test ./doc/changes/2026-12/2026-12-16--GH-545--queue-park-recovery-fence/.local/dor-repro/repro.test.ts`: 4 pass, 0 fail, 11 expects, 10.4 s. A passing assertion means the ticket's base behaviour was reproduced on `a8d8d9d30`. The scratch was removed after the round (see "Round outcome"); the sources and the run log are kept beside this record as `readiness-iter-1-repro.source.txt`, `readiness-iter-1-repro-child.source.txt` and `readiness-iter-1-repro.log.txt`.
- R1 fence capability: on a sharded root a no-arg `acquireFence` leaves `fenceStatus().held` false and a second store's no-arg `acquireFence(otherToken)` with `fenceWaitMs: 0` succeeds while the first handle is live. Matches `packages/core/src/state/shard/composition.ts:444-467` (root fence taken only when `changes/` is absent; VFACT-01).
- R2 stuck evaluation: a `clear-observed` record whose provider-window `expiresAt` is before `nowMs` evaluates `stuck`. Matches `packages/core/src/domain/queue-park.ts:151-163` (VFACT-05).
- R3 permanent stuck: a sharded root seeded with an orphan `clear-observed` marker returns `recovered []`, `stuck [GH-545]` from the next `recoverQueueParks` and appends nothing.
- R4 concurrency: 24 rounds of two spawned Bun processes (shared start instant) over one sharded root with one expired parked provider-window park. 24/24 rounds had one pass fail `state.store.torn` while the other recovered; rounds 6 and 7 ended in the orphan state (`{"ok":true,"recovered":[],"stuck":["GH-545"]}` for the pass that met the other's marker), which is the ticket's bricking outcome. Matches `appendLeaseRecords`/`verifyAppends` (`packages/core/src/app/queue.ts:926-963`, `2243-2264`; VFACT-03) and the pass sequence `queue.ts:3245-3358` (VFACT-06).
- Code-read reproduction of the remaining ticket claims: `production.ts:7469-7498` maps a non-empty `value.stuck` to `queue.park-condition-stuck` and `dispatch.ts:1694-1718` calls it before the loop with `the standing park could not be recovered (<code>); stuck: <refs>` (VFACT-07); `queue remove` withdraws only when the ref's latest record is `parked` (`queue.ts:1538-1540`), `releaseLandedPeakParks` releases only a landed ref's `peak-window` parks (`queue.ts:3378-3438`).
- Declared commands on base: `bun test` of `state-shard-independence` (2 pass), `queue-park` (19 pass), `dispatch-peak-standing-park` (5 pass), `queue-cli` (26 pass), `doc-conformance` (99 pass), `dispatch-peak-production` (4 pass), all exit 0; `pnpm typecheck` not re-run (preflight commands gate passed at `55b9799f8`).
- Not reproduced: the ticket's observed-evidence block (ledger sequence 80689, timestamps, the manual recovery record). The host state root is opened only through the typed command that owns it and the incident predates this worktree; no contract fact cites it (RFIND-06). `pnpm check` is off the merge-base allowlist, so PROOF-07 rests on the preflight gate record and CI.

## Facet evidence
- spec_completeness: ticket expected 1 (atomic pass) -> AC-01, AC-02, DEC-01; expected 2 (completion by the next pass) -> AC-03 with AC-04 as the not-clear control, DEC-02, DEC-03; expected 3 (two-process regression, second dispatch) -> AC-02, AC-05. Non-goals NG-01..04 keep the ticket's optional operator path as OQ-01.
- ac_quality: every criterion names its trigger, observable and expected values; AC-03 and AC-04 carry three vectors each over the three condition types. Unpinned wording is recorded as RFIND-04.
- plan_coverage: PH-01 (AC-01..05, acceptance-author), PH-02 (AC-01..05, three source files), PH-03 (AC-06, four pages, doc-syncer), PH-04 (AC-06, AC-07, doc-conformance and changeset); `dependsOn` is acyclic. All seven criteria appear in at least one phase.
- test_traceability: PROOF-01..07 map one-to-one to AC-01..07; TC-01..06 name existing test files, PROOF-07 is the `ts-aggregate` gate. Every test path exists on base and is green.
- cross_artifact_consistency: ticket -> goal -> API-01..03 -> AC -> proofs -> phases agree on the fence rule, the clear-condition completion, the not-clear stuck class and the production regression. Deviations are RFIND-02 and RFIND-04 (useful) and RFIND-05 (cosmetic).
- decision_capture: DEC-01..05 and OQ-01..03 with defaults are in the contract; routing class `change` for all of them. DEC-01 reverses GH-487's capability-handle implementation but not TDR-0092 C-2's letter (the group store is a shard with its own fence), so no decision record is owed; RFIND-01 asks that the reversal be named. No `needs_human_input` item.
- system_spec_consistency: API-01 matches the `StateStorePort` documentation (`packages/core/src/contracts/state.ts:416-420`). VFACT-01..12 were each re-read and hold. The four pages state the claims PH-03 reconciles (VFACT-11). RFIND-03 records the identity text that drifts.
- plan_doc_update_coverage: `goal.docs` lists the four pages and PH-03 edits exactly those; `feature-result-contract.md:278` mirrors the error-table row and is not listed (folded into RFIND-03).
- plan_code_area_coverage: PH-01 five test files, PH-02 `composition.ts`, `queue-park.ts`, `queue.ts`, PH-03 four pages, PH-04 `doc-conformance.test.ts` and the changeset (edit `add`). No fixture or new file is needed: the sharded store opens over `createProductionQueueHarness`'s `stateDirectory`, and the two-process test follows `state-fence-concurrency-rehearsal.test.ts` (worker source written to a temp root). DEC-01's behavioural radius is RFIND-01.
- dod_defined: seven criteria with seven merge-required proofs and the aggregate gate define the Done; the `irreversible` owner gate is owed before completion (RFIND-07).

## Findings
All nine are non-material; none fails a facet. Recorded in one `review.findings.raised` commit, `4663b0d7b`.

1. [useful|minor] design, plan_code_area_coverage, decision_capture — contract#decisions.DEC-01, `packages/core/src/state/shard/composition.ts:457`
   Gap: DEC-01 changes the no-arg fence for every group-scoped writer: 35 no-arg `acquireFence` call sites under `packages/*/src` (grep) move from per-append transient root fences to a whole-pass hold. Not stated or verified: an age-based 30 s stale fence (`state/index.ts:383`, `:862`) pins every no-arg writer after a crashed holder against the 8 s wait bound (`:391`); `fenceStatus().held` observers (`coordinator-loop.ts:1534`, `service-main.ts:279`, `:431`, `commands/state.ts:585`) observe held more often; a handle can transiently take a second directory in the opposite order (`composition.ts:185-196`); GH-487's capability-handle choice (`composition.ts:457-459`, TDR-0092 C-2) is reversed without being named; PH-02 verify names only park and queue suites.
   Suggested remediation target: contract
   Suggested fix: name GH-487 and TDR-0092 C-2 in DEC-01 and add the two consequences to it; cite a wider existing battery in PH-02 verify (`pnpm test` is on the allowlist) so a regression in another group writer surfaces in PH-02 rather than at the PH-04 gate.
2. [useful|minor] contract, cross_artifact_consistency — contract#goal.scope.interfaces.API-02, API-03, nonGoals.NG-03
   Gap: a clear-condition marker becomes `resumable`, so `evaluateClaimPreconditions` (`queue-lease.ts:262-270`) no longer refuses it: a claim for a clear-condition marker whose recovery append failed in the same pass proceeds, because the precheck runs before the fence (`queue.ts:2371`) and the in-fence re-read covers leases only (`queue.ts:2296-2307`; `edge.ts` claim runs `recoverParksForMutation` first). Under an active owner hold the read-only branch (`queue.ts:3256-3275`) no longer lists a clear-condition marker as stuck although nothing recovers it, which contradicts NG-03.
   Suggested remediation target: contract
   Suggested fix: record the intended result for "clear-condition marker, failed recovery append, then a claim" (a vector under AC-03 or a sentence in `recovery-semantics`) and reword NG-03 to say the hold still skips the mutating pass while the read evaluation follows DEC-02.
3. [useful|minor] contract, system_spec_consistency — `packages/core/src/contracts/error-table.ts:1489-1497`, `packages/cli/src/edge.ts:8056`, `packages/core/src/domain/queue-precedence.ts:619`, `doc/spec/features/feature-result-contract.md:278`
   Gap: the `queue.park-condition-stuck` text describes only the cleared-without-recovery class ("A cleared park stayed active without a recovery record"; "restore the recovery append path, then retry"; "park condition cleared without recovery"), and after DEC-02 the identity is also raised for a not-clear marker, whose condition did not clear. The spec mirror is not in `goal.docs`.
   Suggested remediation target: contract
   Suggested fix: either add the row text and its mirror to the scope (which raises `contract`) or state in NG-01 that the texts stay and why.
4. [useful|minor] contract, cross_artifact_consistency — contract#goal.scope.in[2] against DEC-02, the `recovery-semantics` note and AC-03
   Gap: the scope says the completion preserves "clearObservedAt and the observation gap", but `recoveredRecord` (`queue-park.ts:305-317`) and the incident evidence (`queue.ts:3321-3329`) overwrite `observationGapMs` with now minus the marker's `evaluatedAt`, the stall duration, as the note itself states; AC-03 and PROOF-03 require only a numeric-string gap.
   Suggested remediation target: contract
   Suggested fix: reword scope.in[2] to "preserving clearObservedAt and recording the stall as the observation gap", or pin the intended value in AC-03.
5. [cosmetic|nit] contract, test_traceability — contract#proofs.PROOF-06
   Gap: `expectedOnBase: red` cannot be observed: `bun test tests/checks/doc-conformance.test.ts` exits 0 on base (99 pass) and PH-04-S01 authors the assertions after PH-03 reconciles the pages.
   Suggested remediation target: contract
   Suggested fix: set `expectedOnBase` to `green`, or author the assertions in PH-01 against the base pages.
6. [useful|minor] fact, spec_completeness — ticket GH-545 "Observed evidence"
   Gap: the ledger sequence, timestamps and manual recovery record could not be reproduced from this lane; the mechanism was reproduced synthetically (R1 to R4) and no contract fact cites the block.
   Suggested remediation target: change docs (pm-notes intake entry)
   Suggested fix: note in the intake entry that the incident evidence is taken from the ticket and that the mechanism was reproduced on the base tree.
7. [useful|minor] process, dod_defined — `chg-GH-545-contract.yaml#notes.flags-and-rollback`
   Gap: the `irreversible` owner gate is not materialized (`jaiship blockers list GH-545` revision 0; `brief change` shows `sign-off` unmet, due `pr`); the note says the PM materializes "data and irreversible owner gates" although only the `irreversible` sign-off is owner-signable (`change-brief.ts:206-209`, `246-283`); the thin-coverage baseline (preflight commands gate pass, six suites green on base) is recorded in `verify-and-tests` without naming the add-on.
   Suggested remediation target: change docs (contract note and pm-notes)
   Suggested fix: run `jaiship blockers sync GH-545` before completion, correct the note's wording, and label the base-green suites as the thin-coverage characterization baseline.
8. [useful|minor] process — `packages/cli/src/commands/context.ts:181-215`, `packages/core/src/domain/context-bundle.ts:195-231`
   Gap: `context bundle` serves only the section index, so the pre-code read is one bundle plus eight `context get` calls (`brief change` reports the read rate 200 percent over target), and the `pre-code-reader` mandatory set (`packages/core/src/contracts/context-bundle.ts:70-79`) omits `notes`. Outside this change's scope; no existing ticket found, a ticket must be filed.
   Suggested remediation target: typed tooling (a new ticket)
   Suggested fix: serve the rendered sections in the bundle payload and add `notes` to the reader's mandatory set.
9. [useful|minor] process — `packages/core/src/domain/flag-proposal.ts:221-223`
   Gap: `contract classify` proposes `first-of-a-kind` from history for the change's own contract path, a proposal every new change receives and this contract's note dismisses by hand. Outside this change's scope; no existing ticket found, a ticket must be filed.
   Suggested remediation target: typed tooling (a new ticket)
   Suggested fix: exclude the change's own capsule paths from the history-derived proposal.

## Round outcome
- No material finding stands and no pause flag exists: verdict `pass`, READY. Nine non-material findings are raised (8 `useful`, 1 `cosmetic`); none earns a further pre-code round.
- Verdict recorded by the `review` family: `jaiship review verdict GH-545 --reader pre-code-reader --round 1 --verdict pass` -> `verdict: pass`, commit `2d4b15074 fix(review): record pass review verdict`. Findings landed in `4663b0d7b fix(review): raise review findings` (events 19 to 28: the lint gate outcome and RFIND-01..09). No source or contract byte was edited; this folder's records are left for the lifecycle commit.
- Open items for the PM: RFIND-01..09 stay `raised` (settled only when resolved, withdrawn or accepted); `jaiship blockers sync GH-545` owes the `irreversible` owner gate before completion; `chg-GH-545-pm-notes.yaml` is untracked; `jaiship workflow next GH-545` advances the state (the guard reads "no material finding stands").
- Scratch hazard, noted for the lane and not raised as a finding: `bunfig.toml` discovers `*.test.ts` from the repository root and Bun ignores no `.gitignore`, so a scratch `*.test.ts` under `<changeFolder>/.local/` joins `pnpm test`. The reproduction asserted base behaviour and would have failed the battery after PH-02, so it was deleted once the round closed.
- Logs: `/tmp/opencode/gh545/repro.log`, `/tmp/opencode/gh545/base-suites.log`, `/tmp/opencode/gh545/base-peak-prod.log`, `/tmp/opencode/gh545/add-batch.json`, `/tmp/opencode/gh545/verdict.json`; bundle and section captures under `/tmp/opencode/gh545/`.
- Next: `jaiship workflow next GH-545`.
