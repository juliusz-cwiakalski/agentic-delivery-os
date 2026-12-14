# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-475
Date: 2026-12-13
Contract revision: 15 (bundle sha256:7160dcd2e8825ad34b7c3e3764acc2939268c2d20cc41b2d958f036d796ebc9a)
Prior revision read: 8 (bundle sha256:fae2b426…, round 1)
Base: main-tools ee76dc3a918f0a2b09844a3dce2380dbb3b2fd46
Pause Required: no

## Scope of this round

Re-review only: the delta revision 8 → 15 plus the sections the six round-1 findings touched
(facts, goal.interfaces, criteria, decisions, proofs, work). The ticket and the whole contract were
not re-read; every round-1 VFACT was already read against its target at revision 8, and the facts
diff shows VFACT-16 as the only addition with no other VFACT changed.

## Delta checked against the file (not the author's claim)

- VFACT-16 added (only facts change). CONFIRMED true: `harnessFor` binds
  `terminateTree: productionTerminateTree` (production.ts:5394) and `ProductionCompositionFacts`
  (production.ts:1223-1350) declares no terminate fact; the adapter answers `terminated: false`
  when no process matches (opencode.ts:862-921).
- API-01 rewritten (per-invocation settings, the factory's members, the rejected-settings answer,
  the watch excluded). API-4 added; its shape matches the adapter's inline `terminateTree` option
  exactly (opencode.ts:137-152: list pid/argv/pgid, signalTree, optional signalPid/signalGroup).
- DEC-01 consequence for the queued entry traced; DEC-02 rewritten so the factory serves only the
  composition's stop members and the watch keeps its own closure.
- AC-01/AC-03 pin the composition clock at 2026-12-13T03:00:00Z; AC-03 adds the queued GH-600 case;
  AC-07 added for the rejected-settings arm.
- PROOF-01/TC-01 restated with the injected terminate tree; PROOF-06/TC-06 restated as a seeded
  standing park with the writer proved by PROOF-01/PROOF-02; PROOF-09/TC-08 added (queued gate);
  PROOF-10/TC-09 added (rejected settings).
- PH-01 rewritten: criteria AC-01..AC-04+AC-07, S01 mount + per-invocation settings +
  `facts.harnessTerminateTree ?? productionTerminateTree` + the watch closure untouched, S02 gate,
  S03 all production cases, S04 engine/hand-off counts; verify set cmd-stop-production,
  cmd-stop-engine, cmd-stop-refusal, cmd-stop-safety, cmd-stop-handoff, ts-typecheck.

Point checks:
(a) API-4 is real. `ProductionCompositionFacts` is an open optional-member type; `harnessFor` is in
scope of `facts`, so `facts.harnessTerminateTree ?? productionTerminateTree` is carryable and the
adapter's option accepts the shape structurally. `tests/types/daemon-mount.type-test.ts` asserts
only named members, so an added fact breaks no type test.
(b) AC-07's answer is producible with no new error-table row (`input.value.rejected` is a delivered
row, error-table.ts:332-340), and a malformed project configuration is reachable at the stop's
per-invocation resolution because no composition-time read fails closed at creation
(production.ts:7276-7284 inside the resolver; `acquireProjectConfiguration` call sites are all in
closures). But the "run arm's answer" equivalence is false — new finding RFIND-07.
(c) The pinned clock comes from `ProductionCompositionFacts.clock` (production.ts:1323), consumed by
`nowIso`/`nowMs` (production.ts:3157-3158).
(d) Every criterion AC-01..AC-07 has a named test and a verify command: TC-01/04/05/08/09 in the
production suite (cmd-stop-production, in PH-01's verify set), TC-02/03 (cmd-stop-engine,
cmd-stop-refusal), TC-06 (cmd-stop-handoff), TC-07 (cmd-engine-doc, PH-02). All five refusal arms
stay in dispatch-stop-refusal.test.ts.
(e) No new VFACT is false; VFACT-16 is accurate.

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

## Round-1 findings, each answered

- RFIND-01 (material) — answered by VFACT-16, API-4, PROOF-01/TC-01 and PH-01-S01's fact binding;
  the production suite can now confirm a terminate through an injected tree (resolved at PH-01-S01).
- RFIND-02 — answered by DEC-02 and API-01's watch exclusion plus PH-01-S01's "leave the automatic
  in-lane peak watch's own stop closure unchanged".
- RFIND-03 — answered by AC-07, PROOF-10/TC-09 and PH-01-S01/S03 (resolved; see RFIND-07 for the
  false equivalence in its rationale).
- RFIND-04 — answered by AC-03's queued GH-600 case, PROOF-09/TC-08 and DEC-01's traced consequence.
- RFIND-05 — answered by the pinned clock in AC-01/AC-03, PROOF-01/TC-01/TC-04 and PH-01-S03; the
  clock fact is real.
- RFIND-06 — answered by PROOF-06's seeded observable/notProven split and TC-06's restatement.

## New findings this round

- RFIND-07 [useful|major] fact — packages/cli/src/production.ts:7352. API-01, PH-01-S01 and
  PROOF-10 say a rejected settings resolution keeps the run arm's answer `input.value.rejected`;
  the run arm answers `code: resolution.code` (a config-layer code such as `config.value.invalid`,
  catalog.ts:808) with the summary `harness configuration rejected (<code>)`. The mounted stop's
  `input.value.rejected` is therefore a deliberate divergence (same exit class, user-validation),
  not the run arm's answer. Not material: AC-07/PROOF-10/TC-09 state the required code explicitly,
  so the coder cannot follow the wrong sentence without failing TC-09.
  Suggested remediation target: contract (API-01 wording, PH-01-S01, PROOF-10 establishes).
- RFIND-08 [cosmetic|nit] format — the terminate-tree interface is `API-4` in a family of
  `API-01..API-03` and nothing cites it; renumber to API-04 and cite it from PH-01-S01.

## Next

No material finding stands: `@pm` proceeds to delivery (`full` phase set, change shape `flagged`).
RFIND-07 and RFIND-08 ride the contract-author/PM addressing, not a further pre-code round (the
ceiling is 2 and both are non-material).

Full log: tmp/tmpdir/gh475-readiness-round2.log
