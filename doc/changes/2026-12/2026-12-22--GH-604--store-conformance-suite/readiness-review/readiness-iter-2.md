# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-604
Date: 2026-12-22
Pause Required: no

Reader: pre-code-reader (readiness-reviewer), round 2 (targeted re-review earned by round 1 material findings). Read at contract revision 7 (bundle `sha256:182870b0933fca247483c55e76df14c609bacbc4e96d5ea9cf596d8c561407bd`, sections goal/facts/criteria/decisions/proofs/work/flags; ticket read was not supplied in the offline bundle, unchanged from round 1) on branch `test/GH-604/store-conformance-suite`, change folder `doc/changes/2026-12/2026-12-22--GH-604--store-conformance-suite/`. Shape `phased`, active flags `environment-bound`, `irreversible`.

## Scope and delta read

- Prior findings: `jaiship review finding list GH-604` -> RFIND-01 and RFIND-02 `resolved` by PM (revision 7); RFIND-03 and RFIND-04 `accepted`/settled by PM (not re-raised); 0 new findings before this round. `jaiship review rounds allowed GH-604 --reader pre-code-reader --round 2` -> `allowed=yes material_findings=2 large=yes ceiling=3 escalation=yes`.
- Contract state: `jaiship plan validate GH-604` -> `verdict=valid tier=full readyForDevelopment=true`; `jaiship workflow status GH-604` -> `state: pre_code_read shape: phased` flags environment-bound, irreversible; contract revisions recorded in events.jsonl (revision 5 `proofs` probe RFIND-01; revision 6 `work` set; revision 7 `goal/criteria/facts/decisions/proofs` RFIND-01 driver/probe alignment and RFIND-02 type-test proof). Commits dc9c1d994 and d7517c154 are the contract revisions; preflight pass 8/0 recorded at d7517c154.
- Delta verified section by section:
  - **RFIND-01 (probe/driver) addressed.** API-01 and DEC-05 now pin the delivered `file-store` entry to `createStateStore` over `createNodeStateEdge` with `driver: "jsonl"` and state sqlite is not relied on for fresh-index metadata; PH-01-S01/S02/S03 repeat `driver: "jsonl"` and the metadata-derived probe counts. VFACT-04 now records `probeShardMetadata`'s `last sealed segment toSeq + (activeBytes > 0 ? 1 : 0)` rule (composition.ts:259-283; feature-state-layer.md:121). AC-04/PROOF-04/TC-04 are corrected to populated-shard probe `recordCount 3`, `atSeq {group:1, GH-10:1, GH-20:1}`, `verification []`; AC-06/PROOF-06/TC-06 are corrected to a fresh empty group shard moving `atSeq.group 0->1`, `recordCount 2->3`, with change shards unchanged at 1. DEC-03 consequences and PH-01-S02 match. The round-1 contradiction (jsonl metadata counts vs sqlite fresh-index counts) is removed.
  - **RFIND-02 (compile-time type enforcement) addressed.** AC-02, DEC-02, VFACT-05, PROOF-02 and TC-02 now separate runtime projection assertions from compile-time enforcement and name `tests/types/store-conformance-observable.type-test.ts` compiled by `cmd-typecheck` through `tests/types/tsconfig.json` (`./**/*.type-test.ts`). PROOF-14 and TC-12 are added; PH-01 declares the type-test path `edit add`, includes it in PH-01-S03, and adds `cmd-typecheck` to PH-01/PH-02/PH-04/PH-05 verifies. `cmd-typecheck` (`pnpm typecheck`) is in the declared command list with expect exit 0 and is allowed by VFACT-13. PROOF-12's allowed path list includes the new type-test path. The round-1 false typecheck claim is removed.
- Cross-reference spot checks: AC-03/PROOF-03/TC-03 prefix-order counts (`recordCount 4`, `atSeq {group:1, GH-10:2, GH-20:1}` via `readRecords`) remain distinct from the probe count and still match composition.ts `atSeqEvidence` over materialised shard record counts; AC-05/PROOF-05/TC-05 unreadable/tolerant expectations remain unchanged and unaffected by the jsonl driver pin; AC-08/PROOF-08/DEC-05/OQ-03 CI step (RFIND-03 settled) and AC-10/PROOF-10 doc scope (RFIND-04 settled) are untouched; PH-04 executor and paths unchanged.
- Not re-verified (targeted re-review): GitHub Actions live wiring, full battery duration, classification AST base count (not changed by this delta).

## Facet Summary (targeted; unaffected facets carry forward round 1)

- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS (RFIND-02 addressed; new RFIND-06 wording only)
- cross_artifact_consistency: PASS (RFIND-01 addressed; new RFIND-05 factory-seam wording only)
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

## Findings (round 2, non-material only)

5. [useful|minor] contract — `chg-GH-604-contract.yaml` API-01 line 26, DEC-05 line 105, PH-01-S01 lines 163-164 (RFIND-05)
   Gap: RFIND-01's driver pinning now specifies the registry factory as opening `createStateStore(identity, { driver: "jsonl", edge: createNodeStateEdge() })`, but AC-05/PROOF-05/TC-05 require every named case to inject an edge wrapper whose `readText` returns malformed JSON for GH-20's header and run for every `STORE_IMPLEMENTATIONS` entry; the contract does not state that the factory accepts an edge override/option (PH-01-S01 reads as a fixed `createNodeStateEdge()` call). Non-material reason: a coder can add an optional edge parameter defaulting to `createNodeStateEdge()`; it becomes material if the literal factory signature is hardcoded with no injection seam, making AC-05/PROOF-05 fail for every implementation. Suggested remediation target: contract. Suggested fix: state the factory signature accepts an optional `StateRuntimeEdge` (default `createNodeStateEdge()`) or returns the edge, so the AC-05 fault wrapper can be injected.

6. [useful|minor] contract — `chg-GH-604-contract.yaml` PROOF-06 line 127 (RFIND-06)
   Gap: PROOF-06 presents both AC-06 appends in one predicate on "a store whose group shard starts empty ...": the first append moves probe `atSeq.group` 0->1 and `recordCount` 2->3, then the second refused append is said to leave `atSeq {group:0, GH-10:1, GH-20:1}` and `recordCount 2` unchanged. Read sequentially on the same store this contradicts the first clause; AC-06's second vector is a separate fresh-store input with an empty group shard. Non-material reason: AC-06's vectors each name an empty group shard and fresh fixtures per vector satisfy the predicate; it becomes material if both appends run sequentially on one store and the second vector's expectations fail. Suggested remediation target: contract. Suggested fix: state in PROOF-06/TC-06/PH-01-S02 that the refusal vector starts from its own fresh store with an empty group shard, or rephrase the refusal expectation relative to the pre-append {0,1,1}/2 state on a fresh fixture.

## Prior findings

- RFIND-01 (material, round 1): addressed by revision 7 — resolved.
- RFIND-02 (material, round 1): addressed by revision 7 — resolved.
- RFIND-03, RFIND-04 (useful, round 1): accepted by PM — settled, not re-raised.
- Round 2 findings recorded in commit `c8cbe23d3b6e11062212cbd44b5784e36cade17e` (RFIND-05, RFIND-06).
