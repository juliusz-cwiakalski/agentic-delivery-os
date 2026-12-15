# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-540
Date: 2026-12-15
Pause Required: no

Reader: pre-code-reader
Contract revision: 1 (`chg-GH-540-contract.yaml`)
Bundle: `jaiship context bundle GH-540 --for pre-code-reader --ref GH-540` revision 1, bundle `sha256:50e71b6c4b417da7709440fbc929c559836453559eb2a16ceb3a9140c1361147`, shape `flagged`, flags `contract, thin-coverage, first-of-a-kind, data, security, irreversible, protected-path`, state `pre_code_read`
Round authorization: `jaiship review rounds allowed GH-540 --reader pre-code-reader --round 1` -> `allowed=yes material_findings=0 large=yes ceiling=3 escalation=no` (round 1 runs for every flagged or phased change)

## Reproduction and verification

- **Ticket read (GitHub Issue GH-540):** OPEN, labels bug/change/priority:high, milestone `M6: Efficient change delivery`. Reports `CLIENT_EXCHANGE_SCRIPT` in `packages/adapters/src/service/transport.ts` writes the two-frame reply to stdout and calls `process.exit(0)` before the pipe drains, truncating replies over ~64 KiB and yielding `state.service.unavailable: incomplete-reply`; expected flush/end wait plus a real Node transport exchange regression >64 KiB and live-service `queue list`/`queue add` on a store whose queue read frame exceeds 64 KiB.
- **Code read:** `packages/adapters/src/service/transport.ts` confirms `process.stdout.write(Buffer.concat(output)); socket.destroy(); process.exit(0);` with no write callback/end wait (VFACT-01), parent `spawnSync` maxBuffer 32 MiB and timeout 10,000 ms, `splitFrames` and `incomplete-reply` (VFACT-02).
- **Behaviour reproduction (base tree, read-only):** ran a temporary harness in `tmp/tmpdir/gh540-repro/` importing the real `createNodeServiceClientTransport` against a separate Unix-socket server process returning two length-prefixed frames totalling 600,070 bytes (`tmp/tmpdir/gh540-repro/repro.ts`). Result: `THREW {"code":"state.service.unavailable","detail":"incomplete-reply"}` — ticket root cause confirmed.
- **Fix feasibility check (isolated temp copy):** the same exchange with `process.stdout.write(reply, cb)` exiting 0 inside the write callback returned status 0 and full 600,070 stdout bytes on both `bun` and `node` — DEC-01's proposed mechanism is sound.
- **Live-service CLI path not reproduced:** `jaiship state service status` reports `running=false` (service stopped), so the ticket's live `queue list`/`lanes list`/`dispatch` refusal could not be re-run live; the transport truncation above reproduces the stated mechanism. Offline `jaiship queue list --json` exits 0.
- **Contract signals:** `jaiship plan validate GH-540` -> valid/full/readyForDevelopment=true; `jaiship preflight GH-540` -> pass 7/7, 0 misses, 16 commands exit 0; `jaiship brief change GH-540` shows `security`/`data` unmet on "acceptance tests written first", `thin-coverage` unmet on "characterization tests first", `irreversible` unmet on "a rollback plan", `contract` unmet on "a consumer check".
- **Rule reads:** `.opencode/agents/acceptance-author.md` (invoked for security/data flags; takes criteria via `contract add` and test files inside declared paths before coder); `.opencode/agents/pm.md:416` (with security or data confirmed, delegate first to `@acceptance-author`); `.opencode/agents/doc-syncer.md` allowed surface is `doc/**` and role non-goals forbid source/test/change-artifact changes.

## Facet Summary

- spec_completeness: PASS — ticket requirements (flush full reply, real Node transport >64 KiB regression, live queue list/add on >64 KiB queue frame, spec/changeset reconciliation) map to AC-01..AC-04.
- ac_quality: PASS — AC-01..AC-04 are clear, testable and non-overlapping; the 600,000-byte threshold is above the pipe buffer and inside the 8,388,608-byte page bound.
- plan_coverage: FAIL — RFIND-01: security/data acceptance-author phase and acceptance-test path are missing; RFIND-02: PH-02's doc-syncer phase carries test and changeset steps outside its role.
- test_traceability: PASS — AC-01..AC-04 each have PROOF-01..PROOF-04 with test TC-01..TC-03 or the ts-aggregate gate; missing acceptance-author criteria/tests are captured under plan_coverage (RFIND-01).
- cross_artifact_consistency: FAIL — active security/data flags contradict the all-coder/doc-syncer work section (RFIND-01); PH-02 conflicts with the doc-syncer allowed surface (RFIND-02).
- decision_capture: PASS — DEC-01..DEC-03 are change-scoped; no precedent-setting decision record is required; open questions OQ-01/OQ-02 have defaults.
- system_spec_consistency: PASS — `doc/spec/features/feature-state-layer.md` already specifies paged readRecords client reassembly and classified failures; the planned wording is additive and consistent.
- plan_doc_update_coverage: PASS — `goal.docs` names `doc/spec/features/feature-state-layer.md` and PH-02 updates it; current-truth suite and changeset are also declared.
- plan_code_area_coverage: PASS — every declared phase names affected paths; the missing acceptance-test path is captured under plan_coverage (RFIND-01).
- dod_defined: PASS — criteria and proofs define a clear, testable Definition of Done for the ticket fix.

## Findings

1. [material|major] contract — `chg-GH-540-contract.yaml` flags / `work.phases` / `criteria` / `proofs` / NG-03, RFIND-01
   Gap: `security` and `data` are active (`jaiship brief change GH-540`: "acceptance tests written first" unmet on both). The role rule requires `@acceptance-author` to write acceptance criteria and tests before the coder starts (`.opencode/agents/acceptance-author.md`, `.opencode/agents/pm.md:416`; GH-533 RFIND-01 precedent), but `work` declares no phase with `executor: acceptance-author`, no declared acceptance-test path, and no acceptance-author criterion/proof; PH-01 assigns the large-reply and live-queue regression tests to the coder, and NG-03 forbids a new test file, so acceptance tests have no declared place to land before delivery admission (and adding expected-red tests to the preflight-cited existing suites would break base preflight).
   Suggested remediation target: contract — `criteria`, `proofs`, `work` (specification/test_planning/delivery_planning), and NG-03/DEC-02 if a new acceptance path is needed
   Suggested fix: add a first-executed phase with `executor: acceptance-author` (id-first so id order equals execution order) declaring its acceptance-test path(s) and the criteria/proofs/tests it pins; relax NG-03/DEC-02 to permit the acceptance test file, or explicitly place acceptance tests in a non-preflight-cited declared path and record how preflight remains green; keep coder off acceptance-author test files.

2. [material|major] process — `chg-GH-540-contract.yaml` PH-02 / PH-02-S02 / PH-02-S03, RFIND-02
   Gap: PH-02 declares `executor: doc-syncer`, but PH-02-S02 modifies `tests/behaviour/state-service-spec-current-truth.test.ts` and PH-02-S03 adds `.changeset/gh-540-state-service-client-reply-flush-minor.md`. `.opencode/agents/doc-syncer.md` limits its allowed surface to `doc/**` and its role non-goals forbid modifying source/test/change artifacts, so the phase cannot be delegated as written (same defect as GH-533 RFIND-04).
   Suggested remediation target: contract — `work.PH-02` and steps (delivery_planning)
   Suggested fix: keep a `doc-syncer` phase for `doc/spec/features/feature-state-layer.md` only, and move the current-truth test edit and changeset into a coder-owned phase (or drop `executor: doc-syncer` and let the coder execute all PH-02 steps).

3. [useful|minor] process — `chg-GH-540-contract.yaml` flags / `work` / notes, RFIND-03
   Gap: other active-flag add-ons are unrecorded: `irreversible` "a rollback plan", `thin-coverage` "characterization tests first", and `contract` "a consumer check" (`jaiship brief change GH-540` lists them unmet; no rollback plan, characterization baseline step or consumer-check command appears in the contract).
   Suggested remediation target: contract — `notes` / `work` (specification/delivery_planning)
   Suggested fix: record a rollback plan (revert the transport flush edit, regressions and changeset/spec wording; no protocol/schema/migration change), record the green characterization baseline (existing socket/fallback suites on base) or add a characterization step, and name the consumer check (e.g. a consumer of `StateServiceClientTransportPort` sweep or the aggregate parity/check commands) that discharges the `contract` add-on.

## Root-cause groups

1. **Unmet flag add-ons (RFIND-01, RFIND-03):** security/data acceptance-author phase and acceptance-test path are missing (material); irreversible rollback plan, thin-coverage characterization baseline and contract consumer check are unrecorded (useful).
2. **Role boundary violation (RFIND-02):** PH-02's doc-syncer executor owns test and changeset paths outside its allowed surface (material).

## Round result

Verdict NOT_READY with two material findings (RFIND-01, RFIND-02) and one useful finding (RFIND-03). `@pm` should reopen the `contract` state with `jaiship workflow reopen GH-540 contract --reason RFIND-01` (naming RFIND-02 in the same revision), and `@contract-author` should revise the contract before a second pre-code round is requested with `jaiship review rounds allowed GH-540 --reader pre-code-reader --round 2`.
