# Readiness Review Iteration 3

Verdict: READY
Work Item: GH-476
Date: 2026-12-13
Pause Required: no

Contract revision 11, bundle `sha256:323202f83532539fc4f8245e03e349129907fbd220217a907108ae490cb54bc3`.
Targeted re-read of the RFIND-06 delta (declared structure pin suite + step PH-01-S04) and the
delivered PH-01/PH-02 artefacts, plus a regression check of the round-2 fixes. A facet the delta
does not touch is not re-evaluated. The protected-path owner gate (open-items question ref 1) is
open by design: it is the merge gate, and the contract (RSK-02, `notes.flags-and-owner-gate`) states
the PM publishes it separately, which is what `lint change` reports.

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
No new finding. No facet carries a material finding.

## Delta Resolution
1. RFIND-06 (material, contract) resolved at revision 11. `work` PH-01 now declares
   `tests/structure/provider-policy-adoption-reference.test.ts` as `write/modify` and adds
   PH-01-S04, which moves the two committed-profile late-window pins (`DELIVERY_WINDOWS` line 243,
   `PAID_WINDOWS` line 267) from 7200 to 300, keeps `provider.entries.zai-coding-plan.peak.bufferSeconds`
   7200, and verifies with `ts-test`. The delivered suite passes (63 tests, 0 fail, 815 expects),
   the two constants read 300 (lines 243, 267), and the entry pin stays 7200 (line 165).
2. PH-01 delivered. `.jaiship/config.yaml` lines 119 and 152 declare the late window
   `21600-36000` with `bufferBeforeSeconds: 300` on `delivery` and `paid`; early `1800/300`,
   `graceSeconds: 300`, late after-buffer 600, multipliers and day sets are unchanged. Entry-level
   admission is untouched: line 46 `zai-coding-plan.peak.bufferSeconds: 7200`, line 61 deepseek 0.
   `tests/behaviour/peak-window-gap-policy.test.ts` reads the committed file directly
   (`readFileSync(CONFIG_PATH)`, line 55; no overlay, no resolved document) and asserts TC-01
   (300/600, open 21300 = 05:55Z, 04:05Z no stop, 05:55Z one stop with grace deadline 06:00:00Z and
   window end 10:10:00Z), TC-02 (05:59Z park until 10:10Z), TC-03 (early 1800/300, 00:30Z open,
   04:05Z end, grace 300 = derived max 300), TC-04 (per-second scan 04:05:00Z..05:54:59Z with no
   stop, 04:04:59Z parks, 05:55:00Z stops), TC-05 (margin = start − open = 300 = grace).
3. PH-02 delivered. `doc/guides/provider-conditions-and-parks.md` keeps the two layers distinct: the
   entry-level admission pause (subscription 7200s opens 04:00Z, paid 0s closes 06:00Z, unchanged by
   the lane-watch layer) and the lane-watch late window (300s before-buffer opening 05:55Z, usable
   04:05-05:55Z, 300s grace, parked until 10:10Z), plus "No overlay required" because the committed
   config carries the margin. The handover records PH-02-S02 read and left unchanged
   feature-peak-pausing, feature-provider-profiles, feature-provider-engine and feature-config-layer,
   which state the mechanism and the unchanged shipped 7200s entry buffer, never committed profile
   values, so no current-truth page is stale.
4. Round-2 fixes regressed clean: AC-04/PROOF-04 whole-second scan present and exercised,
   AC-07/PROOF-07 margin present and exercised, `flags.removed: []` with the flags note unchanged.

## Reproduction
- `jaiship context bundle GH-476 --for pre-code-reader` (revision 11, hash above),
  `context get --section work`.
- `bun test tests/structure/provider-policy-adoption-reference.test.ts tests/behaviour/peak-window-gap-policy.test.ts`
  -> 63 pass, 0 fail.
- Read `.jaiship/config.yaml` (lines 46, 61, 116-119, 149-152), the two test files, the guide
  section, `doc/spec/**` peak references, `chg-GH-476-handovers.yaml`.
- `jaiship plan validate GH-476` -> valid, `yaml:chg-GH-476-contract.yaml`, tier full.
- `jaiship preflight GH-476` -> pass.
- `jaiship lint change GH-476` -> `change.map.protected` on `.jaiship/config.yaml` (owner sign-off
  pending), the designed open gate; no other finding.
- `jaiship review finding list GH-476` -> RFIND-01..05 closed, RFIND-06 resolved.

Not established: a live daemon observation and the operator host's overlay content (absent here, per
the ticket's 2026-12-09 evidence).

## Open Items
- Protected-path owner gate question ref 1 remains open by design; merge stays gated until the owner
  signs.
- No blocking readiness finding remains; the change may re-enter delivery.
