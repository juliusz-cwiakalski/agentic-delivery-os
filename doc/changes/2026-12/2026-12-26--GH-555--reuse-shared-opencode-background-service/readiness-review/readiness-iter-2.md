# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-555
Date: 2026-12-26
Pause Required: no

Reader: pre-code-reader (round 2, targeted re-review)
Contract revision: 7 (`sha256:9091a9b644998df8e1521e4759137adbedf928008a181cb63f2c74b87d195bb8`)
Reviewed at: `699a46001` (contract rev 7; previous round reviewed rev 3 at `4d50e8d3e`; source/test/spec files unchanged since)
Bundle observed: `sha256:27bcf9bd8b8397969e2eade415cb910da15e98a4a308fc5c3e3adb1f5d416d18` (revision=7; ticket section served, `missing: none`; full log `/tmp/opencode/gh555-bundle-r2.txt`)
Round 2 authorization: `review rounds allowed GH-555 --reader pre-code-reader --round 2` => allowed=yes, material_findings=2, ceiling=3.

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

## Delta Reviewed (rev 3 -> rev 7)

`git diff --name-only 4d50e8d3e..699a46001` shows only contract revisions, pm-notes accepts, events and readiness-iter-1 changed; `packages/**`, `tests/**`, `doc/spec/**` are unchanged. Source facts from round 1 reproduction still hold (`production.ts` harnessFor/callers, `opencode.ts` preSessionRefusal/terminate, `config/harness.ts:113-116`, `domain/harness-mode.ts`, `changeset-additivity.test.ts:125-129`).

Changes addressing RFIND-01 (configured `running-server-client` in non-admission compositions):
- `API-02` now requires spawn/deliver/resume/listSessions to evaluate `preSessionRefusal` before starter/runner or args injection; an unsupported configured mode with omitted args refuses with zero child/runner invocations.
- `API-03`/`DEC-03` now type `PRODUCTION_OPENCODE_ARGS_BY_MODE` as `Readonly<Record<(typeof SUPPORTED_HARNESS_MODES)[number], { spawn; resume; list }>>` with exactly two own keys (no `running-server-client` key), define the `harnessFor` unsupported branch so `running-server-client` passes `mode` with no args lookup/spread, and keep `PRODUCTION_OPENCODE_ARGS` as managed alias.
- `AC-03` defines the configured `running-server-client` behavior across every non-admission composition (coordinator/capability spawn and listSessions refuse `harness.mode.unavailable` naming requested/supported with zero invocation; mounted operator stop succeeds exact client-pid terminate with no group signal).
- `PROOF-04`/`TC-04` updated for omitted-args refusal; `PROOF-05` broadened; new `PROOF-24` + `TC-22` cover mounted operator stop (existing `tests/behaviour/dispatch-production-worktree.test.ts` stop-world suite); `PH-02-S02` paths/verify expanded (32 paths, 11 step paths, 8 verify entries); `cmd-coordinator-production-session`/`cmd-harness-mode-selection` cited. All 22 proof test paths exist and are cited by verify entries; `jaiship plan validate GH-555` => valid, readyForDevelopment=true.

Changes addressing RFIND-02 (PROOF-21 overclaim):
- `AC-09`, `DEC-08`, `DEC-10`, `RSK-04`, `PROOF-21`, `TC-21` narrowed to what `tests/structure/changeset-additivity.test.ts` actually asserts (five packages at minor, `@delivery-os/testkit` absent, non-empty trimmed body, 64 baseline digests, no hand-edited versions); `PROOF-21.notProven` explicitly states it does not assert body wording.
- The change/rollback-plan wording requirement is now reviewed in `PH-03-S03`, which also names the test's actual assertions, without editing the undeclared test path.

## Findings Status

- RFIND-01 (material, RFIND-01) — resolved in round 2 after verifying rev 7 API-02/API-03/DEC-03/AC-03/PROOF-05/PROOF-24/TC-22 and PH-02-S02.
- RFIND-02 (material, RFIND-02) — resolved in round 2 after verifying rev 7 AC-09/DEC-08/DEC-10/PROOF-21/TC-21 and PH-03-S03.
- RFIND-03, RFIND-04, RFIND-05, RFIND-06 (useful) — accepted by PM with deferral (expiry 2027-03-31); untouched in the delta, not re-raised.
- No new material or useful findings in the rev 3->7 delta.

## Reproduction / Gaps

Round 1 reproduction stands (ticket read with `gh issue view 555`; contract/bundle/spec/source read). Remaining known gaps unchanged and not relied upon by the contract:
- Live OpenCode background-service liveness (`opencode service status` not in `.jaiship/config.yaml:216-223` allowlist) and real concurrent-lane RSS/CPU values; the measurement remains a host manual artifact (PROOF-22).
- External workspace-local shim file is outside this repository (NG-02).

## Next
All material findings resolved; round 2 verdict recorded `pass`. Delivery may proceed; `@pm` runs `jaiship workflow next GH-555` to advance from `pre_code_read` once the verdict commit is in place. Do not reopen `contract`.
