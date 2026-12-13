# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-490
Date: 2026-12-13
Reader: pre-code-reader (round 3, the ceiling; the PM recorded the goal/decision-changed raise)
Contract revision read: 56 (bundle sha256:f4829f98d3a3340ff4e568aad7d0ae90e96cf664a08cd66a00d62f677e43e93f)
Pause Required: no

## Scope of this round

Targeted re-read of the revision 35 -> 56 delta only. No source file changed since round 1
(`git log` shows contract, review and state commits only), so the round-1 and round-2 code
evidence stands: `state/shard/composition.ts:234`, `state/index.ts:1393`,
`state/driver/runtime-edge.ts:230`, `state/service/server.ts:179-194,314-397`,
`cli/edge.ts:1173-1240`, `cli/commands/phase.ts:705`, `domain/commit-act.ts:91,398-410`,
`tests/structure/content-inventory.test.ts:4963-5036`, TDR-0090 D3/D6 (lines 439-476, 551).

Gates re-run at this revision:
- `jaiship lint change GH-490` -> verdict pass.
- `jaiship preflight GH-490` -> verdict pass, checks 7, misses 0, 58 commands at exit 0
  (including `tests/structure/content-inventory.test.ts`).
- `jaiship plan validate GH-490` -> valid, artifact `yaml:chg-GH-490-contract.yaml`, tier full.
- `jaiship review rounds allowed GH-490 --reader pre-code-reader --round 3` answers
  `allowed=no ... the third round of a large change needs the goal or a decision to have changed`,
  while the capsule already carried `review.verdict iteration=3 verdict=pass` at sequence 131 with
  the artifact "ceiling-raised: goal and decisions changed: offline path follows D6; routing scope
  recorded" (06:47:09Z). This session re-validated the delta and closed the iteration: the recorded
  verdict at `8d830fa4d` is the one that settled RFIND-12..18 (the earlier pass closed none).

## Closure verification (round-2 findings)

- RFIND-12 CLOSED. DEC-11 states the offline path writes the intent (D6's offline outbox) before
  the sync record and replays it, and argues D3/D6 need no record; DEC-10's consequence and AC-12
  say `TDR-0090 D3/D6 stay unamended`. The abandoned all-or-nothing offline drop leaves no text:
  `no-service` appears nowhere in the contract, API-1's only drop reason is `outbox-full`, and the
  goal statement now says the intent is "TDR-0090 D6 declares, appended before the sync record and
  replayed". D6's row ("the effect is written to the offline outbox and replayed") and D3's
  ("the outbox intent itself is sync") do support the reading; the crash semantics are stated
  honestly (AC-01: crash before the intent leaves no durable command, after it leaves the intent to
  replay; DEC-01's fourth consequence: the retried sync record lands and the idempotency key
  dedupes).
- RFIND-13 CLOSED. API-3 and PH-02-S01 name the co-built seam (`appendTransitionWithEffects`,
  `appendCloseoutWithEffects`), PH-02-S03 builds the transition and its telemetry intent before one
  appendBatch in `commit-act.ts` and `phase.ts` (both paths, and both are exactly the files where
  the record is built after `appendTransition`), PH-02-S05/S06 cover closeout and prove the real
  compositions, and TC-01's case names the real phase-commit and closeout compositions. AC-01 is
  composable as written.
- RFIND-14 CLOSED. API-1/DEC-05/DEC-09 give a dropped record the same `outbox.async:<REF>:<effectId>`
  key at the terminal `dropped` state, one per omitted effect, reason `outbox-full`, no content and
  no replay; API-6 and AC-06 make show and replay address it by effect id and no-op its replay.
- RFIND-15 CLOSED. DEC-03/API-4/AC-02/PH-03-S01/S02 declare one drain per loaded shard (group at
  start, change shard on first load), a sweep bounded to loaded shards, and re-drive of every
  non-terminal intent in every loaded shard; the O(all bytes) start is now an explicit
  non-goal rather than an undeclared cost.
- RFIND-16 CLOSED. PH-06 paths carry `doc/decisions/TDR-0093-async-outbox-routing-scope.md`,
  `doc/decisions/00-index.md` and `tests/structure/state-shard-decision-record.test.ts`;
  PH-06-S02 names the file at the next free TDR id (TDR-0093 is free: the register tops out at
  TDR-0092) and the index row; AC-12 and PROOF-12/TC-12 require both.
- RFIND-17 CLOSED. Intent-first makes a returned command's intent durable and AC-03/DEC-01 price the
  offline path as one intent flush plus the sync flush; the "never silent" wording now reads "a
  returned command never loses an effect silently", which holds for the returned case.
- RFIND-18 CLOSED. `packages/core/src/state/service/server.ts` is in PH-04's paths.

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
1. RFIND-19 [cosmetic|nit] format — API-4 / DEC-03
   Gap: "the startup sweep is bounded to loaded shards and never loads the root", in the same
   sentence as "the group store starts at service start" (the root's group ledger is loaded at
   construction), reads as a contradiction; the intended meaning is that the sweep loads no
   unloaded shard. Fails no facet.
   Suggested remediation target: contract
   Suggested fix: say "never loads an unloaded shard" (or "never sweeps the root").

## Gate result

READY on the artifacts at revision 56: no facet carries a material finding. RFIND-19 is cosmetic,
fails no facet, and earns no further round; `@pm` may accept it or let the author settle it in
delivery.
