# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-518
Date: 2026-12-13
Pause Required: no
Contract: revision 16 (delta 879db3a7f..115d3db78)
Plan source: yaml:chg-GH-518-contract.yaml (tier full, `plan validate` valid, readyForDevelopment=true)
Round: 2 (allowed=yes, earned by round 1's four material findings)

## Reproduction (reproduced before judging)

| Command at 115d3db78 | Observed | Ticket claim |
|---|---|---|
| `jaiship state verify` | `state verify (state arm): 66339 record(s) verified` | archive+live compose; no false tear at rest |
| `jaiship state service migrate --dry-run` | `state.store.torn` / `the ledger is torn (sequence-gap) at record 1` | reproduced |
| `jaiship state service status` | `running=false`, `shards=none` | reproduced |
| `jaiship state salvage` | `fallback.invocation` / `state requires: service, repair, migrate, apply, verify, fence` | reproduced |
| `jaiship state verify --shard GH-518` | `fallback.invocation` / `the state verify runtime does not select shards` | reproduced (VFACT-13) |
| `jaiship lint change GH-518` | `verdict=pass`, paths warning `change.paths.not-started` | mechanical half passes pre-delivery |
| probe of lint step 4 (below) | bare folder declaration → `change.paths.unmodified`; `folder/` → pass | **new fact** |

Source reads establishing the facts the contract cites: `salvage` verifies with no base
(`packages/core/src/state/index.ts:1724-1728`); `verifiedAllState` keeps its own sealed-plus-active
loop (`index.ts:847-885`); `verifyStoreDirectory` derives the base (`shard/verify.ts:92-150`);
`migrateShard` reads `composition.ledgerPath` at base 1 (`service-main.ts:315-321`);
`trackStateStore` omits `verifyShards` (`production.ts:1584-1640`); `appendRecord` verifies the
derived-base tail and refuses `state.store.torn` before appending (`index.ts:1152-1177`).

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: PASS
- cross_artifact_consistency: PASS
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL (RFIND-09)
- dod_defined: PASS

## Dispositions (round 1 → revision 16)

| Finding | Disposition | Evidence |
|---|---|---|
| RFIND-01 | FIXED | AC-02/API-2/DEC-02/PROOF-02/TC-02/PH-02-S01/S04 now classify dry-run and apply at the derived segment base, add the compacted-root no-op and terminal-tail cases; no target text describes a base-1 whole-ledger verify (VFACT-06 records base 1 only as current behaviour) |
| RFIND-02 | FIXED | PH-01 paths include `packages/cli/src/production.ts`; PH-01-S06 forwards `verifyShards`; AC-01/PROOF-01/TC-01 run `--shard` through the production store composition; VFACT-13 owns the base omission |
| RFIND-03 | FIXED | API-1/API-5/DEC-05/PH-04-S01 nominate `verifyStoreDirectory` as the one owner and make `verifiedAllState` delegate; AC-05/PROOF-05/TC-05/PH-04-S07 add the concurrent-writer migrate case |
| RFIND-04 | FIXED | AC-01/PROOF-01/TC-01 require the post-exit verify to equal the final composed verify and each interim answer to be a tear-free contiguous prefix from the derived base |
| RFIND-05 | FIXED | goal.docs lists TDR-0090/TDR-0092 as read-only references; PH-05 marks both `access: read`; PH-05-S03/PROOF-07 keep them byte-identical |
| RFIND-06 | FIXED | AC-03/PROOF-03/TC-03/PH-03-S04 carry the `JAISHIP_STATE_FENCE_WAIT_MS` precedence with the default last |
| RFIND-07 | FIXED | PH-05-S03 names `feature-state-layer.md` "The resident state service" (page line 83) beside the daemon page and the command reference |
| RFIND-08 | FIXED | API-3/DEC-03/PH-03-S02 clip every delay to the remaining bound; AC-03/PROOF-03/TC-03/PH-03-S04 assert elapsed within the resolved bound plus one final clipped attempt |

All eight are resolved through `review finding resolve` with the evidence above.

## Findings

1. [material|major] plan_code_area_coverage — `chg-GH-518-contract.yaml` PH-05 paths, line 278
   Gap: revision 16 declares the change folder as a bare directory
   (`doc/changes/2026-12/2026-12-13--GH-518--...`, `edit: "add"`) with no trailing slash and no
   glob. Lint step 4's `coversPath` matches a folder only with a trailing slash or a glob
   (`packages/core/src/domain/lint-change.ts:488-495`), while the default access is `write`
   (`contract.ts:196`). Once delivery starts (any declared write path appears in the committed
   diff), the unmodified rule (`lint-change.ts:875-890`) requires every write entry to match a
   diff path; a directory never equals a file path, so it reports `change.paths.unmodified` and
   `lint change` fails. Probe at HEAD reproducing the exact lint rule: a contract declaring a
   bare folder with one code path in the diff → `code=change.paths.unmodified`,
   `field=work.phases[0].paths[1]`; the same contract with `folder/` → `ok=true` (only the
   `change.paths.undeclared` warning). GH-436 declares a folder as `code-review/`, the form that
   passes. The contract-author's own `lint change` passed only because no code path is in the
   diff yet (`change.paths.not-started` warning observed).
   Suggested remediation target: contract (PH-05 paths)
   Suggested fix: declare the entry as `.../offline-state-concurrency-salvage-service-activation/`
   (trailing slash), or drop it — the change folder is already skipped as out-of-scope and is in
   every phase commit's scope; then re-run `lint change` and `preflight`.

2. [useful|minor] plan_code_area_coverage — `chg-GH-518-contract.yaml` PH-02/PH-04 paths
   Gap: the base-aware salvage classification (PH-02-S01) and the `verifiedAllState` delegation
   (PH-04-S01) both edit `packages/core/src/state/index.ts`, which neither phase lists; it is
   declared only by PH-01/PH-03. A PH-02 or PH-04 phase commit would disclose scope drift for
   that file. Non-material: the path is declared by the change, the lint union check passes, and
   the behaviour is fixed by the phase goals, AC-02/AC-05 and their tests.
   Suggested remediation target: contract (PH-02 and PH-04 paths)

## Risk re-check (bounded re-observation, live fence, no read lock)

- Reads acquire no fence: API-1 "no fence is acquired by a read", NG-05, note `reads-never-lock`,
  PH-01-S05 asserts no fence file is created by a read and no same-process deadlock. No read can
  deadlock an append.
- A genuine tear cannot be masked: the retry restarts only on a changed observation or a live
  non-stale fence; after the bound, two identical observations with no live fence report
  `state.store.torn` with its position (API-1/DEC-01, PH-01-S03, TC-01 torn matrix). A stale fence
  is treated as absent and the tear is reported once the fence ages out (DEC-01 consequence).
- A live fence cannot hide a genuine tear beyond a brief classify-and-refuse window: the fence
  holder itself verifies the derived-base tail and refuses `state.store.torn` before appending
  (`index.ts:1152-1177`), so it releases the fence instead of holding it over a torn ledger.
- Residual ambiguity, not raised as a finding this round: API-1/DEC-01 do not state the outcome
  after the 5-attempt bound if a fence is still live and the observations are identical; the
  coder should report the last classified tear rather than widen the wait, and the reviewer
  should assert it. It does not change the ticket's two observables.

## Revision 16 scope check (change folder in PH-05 paths)

- Scope: the folder is the change's own capsule (contract, pm-notes, readiness/code-review
  reports, `events.jsonl`, `candidates/`), already inside every phase commit's scope. No behaviour,
  interface, authority or tracker change; no creep.
- Protected path: the protected list is `.jaiship/config.yaml` and `.opencode/{agents,commands,skills}/**`
  (`.jaiship/config.yaml` `surfaceMap.protected`); `doc/changes/**` is not protected and not a
  secret/forbidden path. No protected-path conflict.
- PH-05-S05 lands artifacts through the phase commit; it neither writes `events.jsonl` nor
  rewrites command-owned records, and the review/contract/workflow family still owns every append.
  No ownership conflict.
- The only defect is the declaration form (RFIND-09).

## Next remediation target

Contract (PH-05 paths line 278; optionally the PH-02/PH-04 path attribution) — `@pm` reopens
`contract` naming RFIND-09. A round 3 is earned by this round's material finding and must be
requested with `jaiship review rounds allowed GH-518 --reader pre-code-reader --round 3` before it
starts (ceiling 3).
