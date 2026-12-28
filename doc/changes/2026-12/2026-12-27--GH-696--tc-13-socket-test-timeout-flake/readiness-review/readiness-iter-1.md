# Readiness Review Iteration 1

Verdict: READY
Work Item: GH-696
Date: 2026-12-27
Pause Required: no

Reader: pre-code-reader, round 1. Bundle read at `shape=flagged flags=contract, irreversible state=pre_code_read revision=1 bundle=sha256:1c999f415b27498b9852484b0f9eefd74547a34f5330142ea44563d151894537` with `missing: ticket` (tracker read was not supplied to the bundle; the ticket was read directly from GitHub with `gh issue view 696`).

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

Findings: 5 raised in one batch (commit `145df1998`) — 0 material, 5 useful (RFIND-01..05), 0 cosmetic. No facet carries a material finding, so every facet PASS. Grouped by root cause:
- RFIND-01 useful contract — DEC-04, its consequence and notes.classification-and-owner-gate still describe the pre-classification state (flags.active empty, owner proposals unanswered) while flags.active is `[contract, irreversible]` confirmed by change.classified events sequences 12-13 and preflight admitted with the history proposals unconfirmed.
- RFIND-02 useful design — the bounded wait condition is specified only for response requestId 2 and anonymous refusal requestId 1, while TC-13 lines 137-147 assert all four audit operations for requests 2-5 were written; server.ts:461 audits per processed frame, so the wait should also cover responses 2-5 or the audit lines to avoid a split-frame audit race.
- RFIND-03 useful contract — the active contract flag's `a consumer check` add-on is unmet in the brief and no phase names a consumer check command.
- RFIND-04 useful process — the irreversible owner gate is not materialized in typed blockers (`jaiship blockers list GH-696` revision 0, open-items missing; brief shows `irreversible unmet: a rollback plan, sign-off` although DEC-03 records the rollback plan).
- RFIND-05 useful process — NG-01 claims production close hardening is recorded as a residual, but no residual location or follow-up ticket is named.

## Reproduction performed
- Ticket read: `GITHUB_TOKEN="$(gh auth token)" gh issue view 696 --repo juliusz-cwiakalski/agentic-delivery-os --json number,title,body,labels,milestone,state,comments` → OPEN, labels bug/change/priority:high, milestone `M6: Efficient change delivery` (number 7); problem, evidence (PR run 52014168970 job 160823315503 `[30000.85ms]`; push run 52014164264 attempt 2 job 160840405259 `[30000.09ms]`, head 8f9a4c757), expected, scope and related GH-694/GH-686 match VFACT-04 and the pm-notes intake.
- Bundle sections read with `jaiship context get GH-696 --section goal|facts|criteria|decisions|proofs|work|flags|notes --role pre-code-reader`; `ticket` is refused as not served by the bundle.
- Base suite reproduced: `bun test tests/behaviour/state-service-socket.test.ts` → 8 pass, 0 fail, 275 expect() calls, 2.22s, exit 0 (VFACT-05; contract records 1.89s on base tip 0a68def6f).
- Cited paths/lines verified: `tests/behaviour/state-service-socket.test.ts` wait helper lines 88-91, `wait(50)` at lines 130 and 155, assertion/close ordering lines 134-135 and 159-164, finally lines 165-168, explicit timeout 30_000 at lines 169 and 175, GH-540 AC-01 case lines 525-675 with timeout 30_000 at 674; `packages/adapters/src/service/transport.ts` listen lines 78-92, connect 93-98, close 99-103 (VFACT-01..03).
- Root-cause mechanism reproduced in a scratch test outside the repository (`/tmp/opencode/gh696-hang.test.ts`): a server delaying its reply 200 ms, client `wait(50)`, an assertion that throws before `close()`, and `await transport.close()` in finally with a 300 ms per-test timeout produced `(fail) old pattern hangs on slow reply [300.12ms] ^ this test timed out after 300ms`, matching the ticket's timeout-only failure mode rather than an assertion failure.
- Transport close probe reproduced in `/tmp/opencode/gh696-probe.ts`: `transport.close()` with one open client was pending after 200 ms (`closed= false`) and resolved immediately after `client.close()` (`closed= true`), confirming VFACT-03.
- Timeout-policy and release-boundary facts read: `tests/gate/gate-wiring-invariants.test.ts` PROCESS_TIMEOUT_FLOOR_MS 30_000 at line 558, scanTimeoutPolicy at lines 1003-1044 follows relative imports to spawn-naming files and requires explicit per-test timeout >= 30_000; `scripts/checks/changeset/classification.ts` DOCUMENTATION_CLASSES lines 40-47 makes tests/** release-affecting; `.changeset/config.json` fixed group lists core/adapters/cli/mcp/opencode with testkit absent; `tests/checks/privacy-release.test.ts` TC-RELEASE-001/002 validates one added five-package minor changeset, testkit absent and non-empty body; `.jaiship/config.yaml` surfaceMap irreversible includes `.changeset/**` (lines 247-250) and commandPolicy allowlist lines 216-223 admits `[bun,test]`, `[bun,run,scripts/checks]`, `[pnpm,typecheck]`, `[pnpm,test]`, `[pnpm,check:boundaries]`, `[git,diff]` (VFACT-06..07).
- Spec consistency read: `doc/spec/features/feature-state-layer.md` lines 133/265 state the 0600 socket in verified 0700 host root and outside-root refusal, line 485 lists `state-service-socket` in the resident-service coverage row; grep found no TC-13 wait timing/50 ms/timeout statement, so `goal.docs: none` holds (VFACT-08).
- Store-test-classification census verified: `tests/structure/store-test-classification.test.ts:310,333` pin 2001/1999 and `tests/fixtures/state/store-test-classification.json:1287` already lists the file (VFACT-10).
- Classification reproducibility: `jaiship contract classify GH-696 --paths tests/behaviour/state-service-socket.test.ts,.changeset/gh-696-tc-13-socket-test-timeout-flake-minor.md --role pm` proposed 8 flags from 2 paths and wrote nothing (irreversible path from `.changeset/**`; history contract, thin-coverage, first-of-a-kind, data, security, irreversible, protected-path from GH-531), matching VFACT-09.
- Base privacy-release suite reproduced: `bun test tests/checks/privacy-release.test.ts` → 7 pass, 0 fail, 12 expect() calls, 12.27s, exit 0 (VFACT-11 records 13.70s).
- Mechanical gates: `jaiship plan validate GH-696` → `verdict=valid artifact=yaml:chg-GH-696-contract.yaml tier=full readyForDevelopment=true`; `jaiship lint change GH-696` → verdict pass (warnings only: paths not-started and commands ci-mirror-missing); `jaiship preflight GH-696` → `verdict=pass checks=8 misses=0` (all checks reused; typed-block skipped because the tracker was not readable in this shell — the ticket has no typed block); `jaiship workflow status GH-696` → state pre_code_read, shape flagged, flags contract, irreversible; `jaiship review finding list GH-696` → 0 before the round; `jaiship review rounds allowed GH-696 --reader pre-code-reader --round 1` → allowed=yes, ceiling=3.
- Reproduced evidence on flags: events.jsonl change.classified sequences 12 (`contract`, role pm) and 13 (`irreversible`, role owner); `jaiship blockers list GH-696` → revision 0; `jaiship brief change GH-696` → flags `contract unmet: the pre-code reader, a consumer check` and `irreversible unmet: a rollback plan, sign-off`, `open items: none`, `missing: open-items, handover`.
- Could not reproduce: the CI runs themselves (PR #695 runs 52014168970/52014164264 and jobs 160823315503/160840405259) are tracker/CI facts read in the ticket, not re-run here; `pnpm check` / ts-aggregate is outside the command policy allowlist (read through preflight/gates); the full CI timeout under load was not re-run — the mechanism was reproduced with a 300 ms scratch timeout.

## Findings

1. [useful|minor] RFIND-01 decision_capture (also cross_artifact_consistency) — `chg-GH-696-contract.yaml`#DEC-04 (66-67), notes.classification-and-owner-gate (133)
   Gap: DEC-04 and its consequence say the contract records `flags.active` empty and that owner must answer irreversible for the changeset plus history data/security/irreversible/protected-path before preflight admission, while the stored flags section has active `[contract, irreversible]` confirmed by change.classified sequences 12 and 13 and preflight admitted with data/security/protected-path proposals unconfirmed. Would be material if a reader or gate took DEC-04/notes as the current flag state or if an unconfirmed history proposal were later confirmed without the acceptance-author phase.
   Suggested remediation target: contract
   Suggested fix: revise DEC-04 and the classification note to name the confirmed flags and roles and record the disposition of the remaining history proposals.

2. [useful|minor] RFIND-02 ac_quality — `chg-GH-696-contract.yaml`#AC-01 (32), PH-01-S02 (94); `tests/behaviour/state-service-socket.test.ts:137-147`
   Gap: the bounded wait condition is specified for response requestId 2 and anonymous refusal requestId 1 only, while the unchanged audit assertion requires all four audit operations for requests 2-5; `packages/core/src/state/service/server.ts:461` writes one audit entry per processed frame and receive() processes frames per chunk, so waiting for requestId 2 alone does not guarantee requests 3-5 were audited. Would be material if frames split across server reads and TC-13 failed its audit assertion after the fix.
   Suggested remediation target: contract
   Suggested fix: extend the wait condition to responses for requestIds 2-5 (or until the four audit lines exist) before the audit assertion.

3. [useful|minor] RFIND-03 plan_coverage — `chg-GH-696-contract.yaml`#PH-01 (94-103), PH-02 (110-125); `jaiship brief change GH-696` flags line
   Gap: the active contract flag's `a consumer check` add-on is unmet in the brief and no phase or step names a consumer check; PH-01 verifies only cmd-socket-test and PH-02 verifies cmd-socket-test, cmd-privacy-release and the ts-test/ts-aggregate gates. Would be material if a repository consumer pinned this test file's census or timeout policy and the phase did not run that check.
   Suggested remediation target: contract
   Suggested fix: name a consumer check command in PH-01 or PH-02 verify (e.g. `bun test tests/structure/store-test-classification.test.ts` and/or the timeout-policy scan in tests/gate/gate-wiring-invariants.test.ts) or record why the aggregate gate discharges it.

4. [useful|minor] RFIND-04 decision_capture — `chg-GH-696-contract.yaml`#DEC-03, flags.irreversible; `jaiship blockers list GH-696`
   Gap: irreversible owner gate is not materialized in typed blockers: blockers revision 0, open-items store missing, brief shows `irreversible unmet: a rollback plan, sign-off` beside `open items: none` although DEC-03 records the rollback plan.
   Suggested remediation target: PM (typed command)
   Suggested fix: run `jaiship blockers sync GH-696` before delivery so the rollback plan and owner sign-off are typed owner gates due at the PR gate.

5. [useful|minor] RFIND-05 decision_capture — `chg-GH-696-contract.yaml`#NG-01 (28)
   Gap: NG-01 says production close hardening is `recorded as a residual`, but no residual location or follow-up ticket is named in the change folder or on GH-696; the reproduced transport.close behavior (pending with an open client, resolving after client.close) remains undocumented as a tracked follow-up.
   Suggested remediation target: PM (tracker)
   Suggested fix: name the tracking ticket or file a follow-up ticket for production createNodeServiceTransport close hardening against open connections.

## Notes for the next reader
- All five findings are non-material (`useful`); PM settles them by accept (with reason and expiry) or withdraws/accepts follow-up tickets. No facet failed, no round 2 is earned, and the DoR gate is READY.
- `preflight` recorded reused checks and typed-block skipped because the tracker was not readable in this shell; the ticket has no typed block, and the recorded gate outcome is pass (checks=8, misses=0).
- The readiness-review files are written under `<change_folder>/readiness-review/`; the review family commits only the capsule events (`145df1998` for the five findings).
