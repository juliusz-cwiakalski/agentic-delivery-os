# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-611
Date: 2026-12-19
Pause Required: no

Reader: pre-code-reader (round 2). Change shape `phased`, flags `thin-coverage`, `irreversible`; state `pre_code_read`.
Contract: `chg-GH-611-contract.yaml` revision 6. Bundle `sha256:e9df7664cd1c9635aa5aaa66a32784c317896fc9e405a33d424e3944d1af9407` (tracker env supplied; `missing: none`).
Prior report: `readiness-review/readiness-iter-1.md` (unchanged; TDR-0078 cites its line anchors).

## Scope of this re-review

- Reviewed revision: contract revision 2 at `dc257bb4b` (round 1). Read now: revision 6 at HEAD `77497fe4c`, through commits `1e2d64199`, `b78a54807`, `c01606a4d`, `677e9f6ad`, `b634b238e` (decision amendment), `45a7481fa`, `4472af440`, `6043f9702`, `4750f6e28`, `45b13d2cf`, `77497fe4c`.
- Delta since round 1: the change folder, `doc/decisions/TDR-0078-…md` (+201 lines), `doc/decisions/TDR-0080-…md` (+35), `doc/decisions/00-index.md` (+2). No source file changed; the merge-base with `main-tools` is still `0e6500ed9`, so round-1 source evidence holds at the same revision and was re-read only where the revised contract makes a new claim.
- Widened to every facet: the delta changes scope (two new claim inputs), an interface (API-1, API-2), an assumption (the signal behind the stale same-ref refusal) and risk (RSK-01, RSK-02).
- Round admission read before starting: `jaiship review rounds allowed GH-611 --reader pre-code-reader --round 2` → `allowed=yes material_findings=4 ceiling=3`. The ceiling was not raised.

## Reproduction record

Established by reading on this base (line numbers are this base):

- VFACT-08 holds in all five parts. `sessionActivityOf` returns `working` when a run is in flight (a published start, the end absent or older), `idle` when the row is readable with no run in flight, `unknown` when the source cannot answer, the row lacks the run columns or no session identity stands (`packages/core/src/domain/dispatch-operator-view.ts:136-165`). The run path composes `sessionActivityRead` and `supportsSessionIntrospection` (`packages/cli/src/production.ts:8997`, `:9010`); the OpenCode adapter spreads every lifecycle capability (`packages/adapters/src/harness/opencode.ts:57`); the Claude Code adapter lists `session-introspection` under `declaredGaps` (`packages/adapters/src/harness/claude.ts:47`). The signal is therefore real and read from the adapter's persisted session store (`packages/adapters/src/harness/opencode-transcript.ts:158-163`).
- The signal does not by itself separate a crashed lane from a live one: a run whose end was never published reads `working`. The contract says so and bounds it: DEC-08 consequence 0 ("blocks its ref at most two TTLs"), D10 A-3 "Why two TTLs" (`TDR-0078-…md:461`), AC-08 and PROOF-08's two-TTL case.
- PROOF-06's five base-red claims hold against the base detail strings: cause-less `scope:unresolved; ref:<ref>` (`packages/core/src/app/queue.ts:2145`); declared-path `scope:repo-exclusive` with no `ref` (`:2129`); empty capacity text at cap 1 and no `lane-cap` token at any cap (`:2455`); bare prefix on the repo-exclusive other-ref refusal (`:2659-2667`); `requesting-scope:unreadable` is new.
- D10's timing model rests on real constants: `STATE_DEFAULT_FENCE_WAIT_MS = 8_000`, `STATE_FENCE_WAIT_CAP_MS = 30_000` (`packages/core/src/state/index.ts:396`, `:399`). Its survival arithmetic recomputes: each refused attempt costs the resolved wait plus the 11,250 ms step, so at the defaults 30,000 + 3 × 19,250 = 87,750 < 90,000 (three), at zero wait five, at the widest cadence two (three at zero wait), at the cap one (`TDR-0078-…md:449`).
- Contract and records agree clause by clause on the three mechanisms: A-1 against AC-02, DEC-06, PROOF-02 and PH-01-S03 (counted lease-TTL budget, one `claim-fence` step per round, `cause:retry-exhausted`, `cause:snapshot-fixed`, both pins kept); A-2 against AC-03, DEC-07, PH-01-S02; A-3 against AC-04, AC-08, API-2, DEC-08, PROOF-04, PROOF-08 and RSK-01, including residuals i to iv and the no-introspection arm.
- The proofs observe the core seam only. `tests/behaviour/dispatch-lane-overlap-admission.test.ts` calls `claimDispatchLease` from `packages/core/src/app` with a test-built `declaredScope` (`:10-11`, `:21-29`); `laneDeclaredScope` and the `claimLease` closure (`packages/cli/src/production.ts:8756-8772`) are referenced by no test. The parity harness does run the production entrypoint with an injectable transcript read (`tests/fixtures/dispatch/parity/harness.ts:19-25`).
- Executed: `bun test tests/behaviour/lane-admission-spec-current-truth.test.ts` (the plan's `cmd-lane-admission-truth`) → 14 pass, 0 fail, 253 expects, on a branch that already carries the amended TDR-0080. `tests/behaviour/dispatch-lane-cap.test.ts` stays green under the declared delta: `lane-cap` has no colon, so its cap-1 case (`:143-144`) holds, and its cap-2 cases assert the `; cap:2; live:2` substring (`:71`), which API-1's ordering preserves.
- Tool state re-read: `jaiship plan validate GH-611` → `verdict=valid artifact=yaml:chg-GH-611-contract.yaml tier=full readyForDevelopment=true`; the PM's preflight event (sequence 35, head `77497fe4c`) shows every gate passing.

Not established (gaps, not assumptions):

- No mechanism exists in code yet; nothing of the change was executed. The three proofs' red-on-base claims are judged from base behaviour, not from a failing run.
- The production cause of the eight `scope:unresolved` refusals stays an inference; D10 says the same (`TDR-0078-…md:433`).
- `@decision-critic`'s challenge of the amendment (REWORK, then PASS_WITH_RISKS) is read as text in D10 A-8; it was not re-run.

Commands run: the admission read; `jaiship context bundle GH-611 --for pre-code-reader --ref GH-611` with the tracker env; seven `jaiship context get` reads; `gh issue view 611` (unchanged since round 1: updated 2026-12-19T11:43:26Z, no comments); `git log`, `git diff`, `git show`, `git merge-base`; the two commands above; source reads under `packages/**`, `tests/**`, `doc/spec/**`; `jaiship review finding list GH-611` before and after the landing. No source file was edited and no git write was run.

Writes made through tools: one `review finding add-batch` (commit `d16100695ae3bbb1c8be9aeffa496fc3f911acf4`), one `review verdict` (commit `8b82badb6`, `verdict fail`, `round_earned=yes`). Scratch lives in `.local/r2/` (git-ignored).

## Facet Summary

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

`spec_completeness` passes: the ticket's seven acceptance criteria and its observability and load requirements each map to a criterion (AC-01..08), and the departure from the ticket's literal "while the original lane is alive" is recorded in D10 A-3. The gap between AC-04 and the shipped program is carried by `plan_coverage` and `test_traceability` (RFIND-12).

## Prior findings

RFIND-01..09 are verified remediated on this revision. They still stand `raised` and `open` in the tool; resolution belongs to the addressing role.

| Finding | Status | Evidence |
|---|---|---|
| RFIND-01 | remediated | TDR-0078 D10 (`:412-506`) and the inline amendments (C-1 `:131`, C-2 `:138`, C-7 `:173`, C-8 `:180`, C-9 `:187`, D5, D7, D8 `:374-400`); TDR-0080 C-1 `:103`, C-2 `:104`, D2 `:169`; the index paragraph; DEC-01..08 `record` fields; `goal.docs` `:17`; PH-02 paths; OQ-02 and OQ-03 decided; AC-02 keeps both pins. |
| RFIND-02 | remediated | VFACT-08 (`:64`) checked against source; AC-08, PROOF-08, TC-07; the two-TTL cap. |
| RFIND-03 | remediated | PROOF-06 (`:100`) red on tokens base does not emit; API-1 (`:33`) requires them. |
| RFIND-04 | remediated | AC-01 (`:41`), AC-02 (`:42`), PROOF-01, PROOF-02, TC-01, TC-02, PH-01-S01, PH-01-S03, VFACT-01 all name the lease acquired or taken over during the claimant's own fence wait. |
| RFIND-05 | remediated for the named rows | `goal.docs` and PH-02-S02 (`:171`) cover `feature-scheduling-engine.md` and the dispatch-engine admission table. A page outside that finding is RFIND-15. |
| RFIND-06 | remediated | AC-03 (`:43`): three consecutive refusals, the retry-before-cadence assertion, one bounded evidence reference. Wording residual is RFIND-13. |
| RFIND-07 | remediated | VFACT-09, PH-01-S01, PH-01-S04 name the re-scoped cases; TC-06 sits in the overlap suite (DEC-01). |
| RFIND-08 | remediated | API-1, AC-06 (`:46`), PROOF-06: `lane-cap` at every cap, `requesting-scope:unreadable`, the repo-exclusive other-ref refusal. |
| RFIND-09 | remediated | AC-05 (`:45`) lists the five remedies and pins D1-D6 and S1-S3. Residual is RFIND-16. |

RFIND-10 and RFIND-11 are accepted by the PM and are not re-raised.

## Findings

Recorded through the review family in commit `d16100695ae3bbb1c8be9aeffa496fc3f911acf4`. Count: 1 material, 3 useful, 1 cosmetic. Blocking: RFIND-12.

1. [material|major] plan_coverage, test_traceability — contract#PH-01-S02 (:132), PH-01-S03 (:138), goal.scope (:26), PROOF-02 (:96), PROOF-04 (:98) — RFIND-12
   Gap: AC-04 in the shipped program depends on the composition supplying the session run-state read to the claim (`goal.scope` `:26`: "supply the declared-scope resolver and the stale same-ref session run-state read to the claim"). No step's action names that supply: PH-01-S02 (paths `dispatch.ts`, `queue.ts`) says only "through the injected session run-state read", and PH-01-S03's `production.ts` action covers the A-1 resolver and the API-1 suffixes alone. No proof observes it: TC-04 and TC-07 call `claimDispatchLease` from core with test-injected inputs (`tests/behaviour/dispatch-lane-overlap-admission.test.ts:10-11`, `:21-29`), and the composition point (`packages/cli/src/production.ts:8756-8772`) is referenced by no test. With `production.ts` supplying neither input every proof and gate stays green (PROOF-02's `notProven` concedes "an injected resolver") while the stale same-ref arm takes the delivered takeover and a snapshot mismatch refuses `scope:unresolved; cause:snapshot-fixed`: the ticket's fourth and second acceptance criteria unproven in the program.
   Suggested remediation target: contract
   Suggested fix: name both supplies in PH-01-S02 and PH-01-S03 with `packages/cli/src/production.ts` in the step paths; give PROOF-04 and PROOF-02 a composition-level observable (a parity case through the production program, `tests/fixtures/dispatch/parity/harness.ts`, or a composition pin in an existing checks suite), or declare the composition supply unproven in `notProven` under a risk.

2. [useful|minor] ac_quality, cross_artifact_consistency — contract#AC-03 (:43), DEC-07 (:82), PROOF-03 (:97) — RFIND-13
   Gap: AC-03's "when at least three consecutive refusals occur … heartbeatAgeMs stays below queue.lease-ttl" is an open quantifier. D10 A-2 (`TDR-0078-…md:449`) and DEC-07 bound survival by condition: at the 8,000 ms default wait the fourth attempt starts at 87,750 ms and returns past the TTL, so the criterion is false for four refusals while PROOF-03 proves three. TDR-0078's Implementation Plan step 7 (`:559`) and verification bullet (`:578`) also state that the change's proofs carry the retry ladder at the cap fence wait and at the widest cadence, with no renewal-only wake advancing a budgeted count; PROOF-03 carries none of those.
   Suggested remediation target: contract
   Suggested fix: state AC-03 as three consecutive refusals up to the D10 bound; extend PROOF-03 and TC-03 with the cap-wait and widest-cadence ladders and the renewal-only wake assertion, or amend D10 step 7 to the proofs the contract carries.

3. [useful|minor] decision_capture, cross_artifact_consistency — TDR-0080#C-1 (:103), TDR-0078#D10 A-6 (:499) — RFIND-14
   Gap: both records say "the bounded detail of two refusals gains a suffix". API-1 and AC-06 change five: also `lane-cap` on the cap-1 refusal that C-1 still calls "byte for byte" (base emits no token, `packages/core/src/app/queue.ts:2455`), `scope:repo-exclusive; ref:<ref>` on the declared-path arm (`:2129`), the repo-exclusive other-ref refusal (`:2659-2667`) and `requesting-scope:unreadable`. D10 A-1 (`:441`) delegates only the last to the contract. PH-02-S02 verifies C-1 against delivered behaviour and would report this during delivery.
   Suggested remediation target: contract and the two decision records
   Suggested fix: amend the C-1 and A-6 sentences to list every detail delta API-1 makes.

4. [useful|minor] plan_doc_update_coverage, system_spec_consistency — contract#goal.docs (:17), PH-02-S02 (:171) — RFIND-15
   Gap: `doc/spec/features/feature-queue-ready.md` states the reversed behaviour outside `goal.docs` and every phase path: `:401-412` (the claim's "one fixed order" and the cap detail) and `:414-416` ("or takes over a stale one with incident evidence"). Only token pins read the page, so nothing forces the reconcile.
   Suggested remediation target: contract
   Suggested fix: add the page to `goal.docs` and PH-02-S02, or file a ticket.

5. [cosmetic|nit] ac_quality — contract#proofs.tests TC-05 (:108) — RFIND-16
   Gap: TC-05's `case` carries the pinned sentences and guide row pairs after its name (about 1,400 characters); the other six carry a one-line name.
   Suggested remediation target: contract
   Suggested fix: keep a one-line case name; leave the pinned text in AC-05 and PROOF-05.

## Decision routing

- RFIND-12, RFIND-13, RFIND-15 and RFIND-16 are `change` decisions: contract revisions by `@contract-author`.
- RFIND-14 is `system`: the governing records' own sentences move, so `@pm` delegates the one-sentence amendments to `@decision-advisor`. It is not `needs_human_input`; acceptance of the amended records stays the owner's at pull-request review, as D10 A-8 states.
- No pause flag.

## Landing notes

- The batch landed as one commit of five findings.
- That commit also carries the PM's own preflight `gate.outcome` event (sequence 35, `change.preflight.v1` at head `77497fe4c`), which was uncommitted in `events.jsonl` before this round began; the tool commits the capsule whole. The working tree is clean.

## Next

Round 2 carried a material finding and closed with `round_earned=yes`, but earned is not admitted. Read right after the verdict: `jaiship review rounds allowed GH-611 --reader pre-code-reader --round 3` → `allowed=no`, reason "the third round of a large change needs the goal or a decision to have changed in between". The ceiling is 3 and was not raised.

Consequence for the reopen: a revision confined to the `work` and `proofs` sections would leave round 3 refused. The honest remediation of RFIND-12 already reaches further than that, since DEC-06 and DEC-08 state who supplies each input and what proves it, and RFIND-14 asks for a decision-record sentence; whether that satisfies the rule is the tool's to answer, not this record's. After the contract revision, re-read `review rounds allowed … --round 3` before starting: on `allowed=yes` round 3 runs as the last allowed round; on `allowed=no` the blocking gap goes to the owner instead of another reading.
