# Readiness Review Iteration 2 (targeted delta re-review)

Verdict: READY
Work Item: GH-566
Date: 2026-12-27
Pause Required: no
Reviewed revision: contract revision 7 (was revision 4 at round 1)
Scope: targeted delta re-review of RFIND-01..05 plus replay of the code/spec facts each fix rests on; no full re-read of unchanged facets (AC-02/03/05/06/07, PH-01/02 runtime requirements carried over from round 1).

## Facet Summary (delta)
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

## Finding dispositions (RFIND-01..05, all raised at round 1, contract rev 4)

1. RFIND-01 (material, fact) — doctor declared predicate. FIXED, withdrawn.
   Contract rev 7 (API-4/DEC-04/AC-04/VFACT-13/PH-02-S01/TC-04/TC-05/PROOF-04/PROOF-05/RSK-01) now derives `declared` as `any origin key == 'compaction' or starting 'compaction.' with layer !== 'defaults'` from the existing `acquireProjectConfiguration` + `resolveConfig` read. Re-verified against code: `packages/core/src/config/resolver.ts` seeds `PRODUCTION_DEFAULTS.compaction` and its descendants with layer `defaults` (defaultFacts + markDescendantOrigins, lines ~364-403); every validated file source must carry supplied origins for each node path (`checkPositions`, lines ~233-255); merge replaces node/leaf origins with the source layer (`if (supplied[path]) origins[path] = supplied[path]` and leaf `removeOrigins`/`copyOrigins`, lines ~303-315). So defaults-only config yields `declared:false` and a compaction branch in `.jaiship/config.yaml` yields `declared:true`; TC-05 now proves both directions over real temp checkouts. `tests/behaviour/config-schema.test.ts:652-660` confirms defaults-only `origins.compaction.layer === "defaults"`. Fix sound and implementable.

2. RFIND-02 (material, contract) — four-reason cap and detail-clamp collision. FIXED, withdrawn.
   Contract rev 7 (AC-04/DEC-04/API-4/TC-04/TC-10/PROOF-04/PROOF-10/RSK-02) locks the closed set at 24 reasons (compaction-policy-absent immediately after owner-hold), keeps `DOCTOR_MAX_EVIDENCE_REASONS=4`, `DOCTOR_MAX_DETAIL_CHARS=200`, `OWNER_HOLD_MAX_REASON_CHARS=160`, pins otherwise-ok reason precedence `observed, park-active, compaction-policy-absent, owner-hold, announcement-recorded` with the cap keeping the first four (announcement-recorded yields only when all five co-occur), and pins detail order base → owner-hold segment → `; compaction policy not declared (compaction)` with base detail yielding first (to zero), compaction segment whole, owner-hold prefix whole, only the owner-hold reason clamped by code points. Re-verified against code: `buildEvidence` truncates unique reasons at 4 (`packages/core/src/domain/doctor.ts:131-158`); `providerCheck` can push observed/park-active/announcement-recorded and appends owner-hold (`domain/doctor.ts:668-704`); `appendOwnerHoldDetail` clamps by code points (`domain/doctor.ts:75-90`). Length check: compaction segment is 45 chars (`; compaction policy not declared (compaction)`), owner-hold prefix `; owner hold active (env|marker)...: ` is 27/30 chars, leaving 125-128 code points for the reason at the 200 cap, so both segments fit whole with only the reason clamped; feasible. TC-04 adds the five-way co-occurrence case; PH-03 paths and AC-08/TC-15/PROOF-16 now include `tests/checks/owner-hold-doc.test.ts` pin reconciliation. Existing owner-hold pins ("owner-hold", "fourth reason", whole hold segment, never cut mid-word, fix hint, exit change, `<PREFIX>_OWNER_HOLD`) remain satisfiable: owner-hold is still the fourth emitted reason in the full co-occurrence and the whole hold segment still holds when no compaction annotation co-occurs (owner-hold-only tests `tests/behaviour/doctor-owner-hold.test.ts:34-52` stay unchanged).

3. RFIND-03 (useful, contract) — contract-author not a reachable `step done` role. FIXED, withdrawn.
   AC-01, DEC-02 (choice + consequence), TC-01, TC-08 and contract notes now state `roles.contract-author` is declared config parity only, that `STEP_ROLES`/`CONTRACT_EXECUTORS` are `coder, doc-syncer, acceptance-author`, and that `step done --role contract-author` is refused. Re-verified: `packages/core/src/contracts/step.ts:20` and `packages/core/src/contracts/contract.ts:151` list exactly those three roles.

4. RFIND-04 (useful, process) — missing risks RSK entries / pm-notes overclaim. FIXED, withdrawn.
   Contract rev 7 carries `flags.risks` RSK-01..05 (doctor predicate, cap/clamp collision, observer false-count risk, protected/irreversible rollout, retro absence), each with a mitigation tied to DEC/AC/TC ids and consistent with the settled fixes. `chg-GH-566-pm-notes.yaml` now records the round-1 overclaim correction and the revision-7 risk allocation.

5. RFIND-05 (useful, contract) — doctor command reference page omitted. FIXED, withdrawn.
   `doc/planning/oss-tooling/milestones/m1/commands/doctor.md` is now in `goal.docs`, PH-03 paths, PH-03-S02, AC-08, TC-09, TC-15, PROOF-09 and PROOF-16, with a parallel compaction annotation section required while preserving the owner-hold and doctor-page pins pinned by `tests/checks/owner-hold-doc.test.ts:151-163`.

## New findings
None. Revision 7 introduced no new requirement or contradiction that invalidates a facet. Coverage re-checked: every AC-01..08 still maps to at least one proof obligation and at least one proof test (PROOF-15 aggregate gate remains the non-TC CI obligation), every TC-01..15 is referenced by a proof, and every AC appears in a PH-01..03 phase.

## Reproduction / verification runs (2026-12-27)
- Tracker ticket GH-566 read through `GITHUB_TOKEN="$(gh auth token)" gh issue view 566 --json title,body,labels,state,comments` (OPEN, labels change + priority:medium; scope items 1-4 and Done-when re-read against AC-01..08; post-merge trend metrics still covered by NG-04/OQ-02 default).
- Bundle: `jaiship context bundle --for pre-code-reader --ref GH-566` reported `revision=7 bundle=sha256:c536ff42594c4ecb359d87a9c585e255e3886b18ef5e69240808d499f0fa16a1`, shape `phased`, flags `contract, thin-coverage, first-of-a-kind, protected-path, irreversible`, role `pre-code-reader`, state `pre_code_read`; ticket section missing in bundle, fetched separately via tracker.
- Round budget: `jaiship review rounds allowed GH-566 --reader pre-code-reader --round 2` answered `allowed=yes material_findings=2 large=yes ceiling=3 escalation=yes` (earned by round-1 material RFIND-01/02).
- Prior findings: `jaiship review finding list GH-566` listed RFIND-01..05 all open before this round.
- Gates re-run on revision 7 at HEAD `fee0ed93a`: `jaiship plan validate GH-566` -> `verdict=valid artifact=yaml:chg-GH-566-contract.yaml tier=full readyForDevelopment=true`; `jaiship lint change GH-566` -> gate outcome appended, parse-and-schema/identifiers/proof-join/secrets/shape/provenance pass (paths/commands/measures warn); `jaiship preflight GH-566` -> exit 0, all 8 gates pass/skipped, all verify commands allowlisted and base-green/expected-red per proof expectations.
- Code/spec facts re-verified: `resolver.ts` origins/defaults semantics, `defaults.ts:177-185`, `config-schema.test.ts:652-660`, `doctor.ts:75-90,131-158,640-704`, `contracts/doctor.ts:316,328`, `contracts/owner-hold.ts:20`, `contracts/step.ts:20`, `contracts/contract.ts:151`, `feature-doctor.md:105-106,154-175`, `owner-hold-doc.test.ts:112-163`, `doctor-owner-hold.test.ts:34-52`, `doc/planning/oss-tooling/milestones/m1/commands/doctor.md:80-101`, `.jaiship/config.yaml` still declares no `compaction` key and stays on `surfaceMap.protected`.

## Not established (unchanged limits)
- The five-lane post-declaration trend metrics remain post-merge observations (OQ-02 default, NG-04); not in-change provable.
- Live boundary directive/telemetry emission was not run on base; AC-03 stays a planned proof obligation.

## Review Records
- Withdrawals recorded through `jaiship review finding withdraw GH-566 RFIND-0n --by pre-code-reader` for RFIND-01..05 (see `readiness-iter-2.log` in this folder for command output): RFIND-01 `aee72dd86`, RFIND-02 `dd32aa3e9`, RFIND-03 `c30a72ee1`, RFIND-04 `55d702f03`, RFIND-05 `bfd484b96`.
- `jaiship review finding list GH-566` after withdrawals: 5 findings, all `withdrawn`/`settled`, `definition of done  met  open: ` (none open).
- Round 2 verdict recorded through `jaiship review verdict GH-566 --reader pre-code-reader --round 2 --verdict pass` (commit `d5f5c4851`, `verdict pass round_earned=yes`).
- State after round 2: `pre_code_read`, shape `phased`, flags `contract, thin-coverage, first-of-a-kind, protected-path, irreversible`; tool next command is `jaiship workflow next GH-566` (not run by the reader).
