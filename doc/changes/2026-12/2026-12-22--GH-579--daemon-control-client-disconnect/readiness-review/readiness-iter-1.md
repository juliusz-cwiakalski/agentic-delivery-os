# Readiness Review Iteration 1

Verdict: READY
Work Item: GH-579 — "A control client that disconnects while the daemon is busy no longer ends the daemon"
Date: 2026-12-22
Pause Required: no

Artifacts reviewed: `chg-GH-579-contract.yaml` (revision 1, shape `phased`, 3 phases, flags `first-of-a-kind, thin-coverage, irreversible`), source ticket GitHub issue 579 (branch `fix/GH-579/daemon-control-client-disconnect`, base `main-tools`), `doc/spec/features/feature-resident-daemon.md`, `doc/planning/oss-tooling/milestones/m1/commands/daemon.md`, and the cited source/test files.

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

All facets pass: five non-material (`useful`) findings are recorded; no facet carries a `material` finding and no pause flag is required.

## Reproduction Evidence

- Ticket defect reproduced with the read-only allowlisted `bun test` on a scratch case under `/tmp/opencode/gh579-repro2.test.ts` loading `packages/adapters/src/daemon/transport.ts`: a real unix connection accepted through `createLineConnection`, then a raw client `socket.destroy()` followed immediately by `accepted.write(...)`, fails with `error: write EPIPE at onerror (internal/readline/interface:63:14)` (2 of 3 variants failed; the variant waiting 30 ms before the write passed because the server connection already saw `end`/`close` and `closed=true` short-circuited the write). Bun 1.4.4; exit code 1.
- Base-green cited commands verified on this tree: `bun test --timeout 60000 tests/behaviour/daemon-crash-restart.test.ts tests/behaviour/daemon-foreground-lifetime.test.ts tests/behaviour/daemon-status.test.ts tests/behaviour/control-transport.test.ts tests/behaviour/control-connection.test.ts` → 31 pass, 0 fail, exit 0; `bun test --timeout 120000 tests/checks/doc-conformance.test.ts` → 212 pass, 0 fail, exit 0; `pnpm typecheck` recorded exit 0 in `.local/preflight-check-cache.json`; `jaiship plan validate GH-579` → `valid tier=full readyForDevelopment=true`.
- Facts verified by reading: `transport.ts` lines 24–46 (readline close + readable end/error listeners, no reader/writable error listener, unchecked `pair.writable.write`); `unix.ts` `fromSocket` and `stdio.ts` share `createLineConnection`; `daemon-compose.ts` `openServer` creates `createControlServer` over `composition.transport` with no log seam; `production.ts` lines 1710/4703/7389-7392 declare `waitLineSink` and use `writeNoticeLine` with `registeredSecrets`; `control-server.ts` line 154 `void connection.write(...)` and line 294 `onClose`; `daemon-mount.type-test.ts` line 31 `Extract<OptionalKeys<DaemonComposition>, "pid" | "signalHost" | "reentryEnvironment">`; `.jaiship/config.yaml` command allowlist and surface map; `.changeset/config.json` five-package fixed group; `feature-resident-daemon.md` line 215 and `commands/daemon.md`; `tests/checks/daemon-hermetic.test.ts` composition hermeticity; `tests/structure/content-inventory.test.ts` allowances.
- Could not check: live `systemd`/journal host behavior, the 87,000-record start-up reconciliation duration, and the ticket's assumption that the disconnecting client was `jaiship daemon status --live`; these are declared out of scope or `notProven` in the contract.

## Findings

1. [useful|minor] fact — `tests/types/daemon-mount.type-test.ts:31` / `VFACT-07` (RFIND-01)
   Gap: `VFACT-07` states the daemon-mount type pin "requires every additive `DaemonComposition` optional member to be listed" and would fail otherwise, but line 31 extracts only `pid | signalHost | reentryEnvironment` from `OptionalKeys<DaemonComposition>`; adding `logLine` would not fail typecheck. The planned pin update in PH-01-S02 remains harmless and useful.
   Suggested remediation target: contract
   Suggested fix: Correct VFACT-07's sentence to say the pin names those three members and is being extended for `logLine`, rather than that an unlisted optional member fails compile.

2. [useful|minor] contract — `chg-GH-579-contract.yaml` `work.impactAnswers` for `tests/types/daemon-mount.type-test.ts` (RFIND-02)
   Gap: The entry says GH-579 "leaves unchanged ... no export name, signature or behavior asserted by this test changes", while PH-01-S02 modifies that file to add the `logLine` pin assertions (copied boilerplate).
   Suggested remediation target: contract
   Suggested fix: Replace that path's boilerplate with the modification reason (the additive `logLine` type pin); keep the boilerplate only on genuinely untouched paths.

3. [useful|minor] contract — `doc/spec/features/feature-resident-daemon.md:215` vs AC-04/PROOF-06/PH-02 (RFIND-03)
   Gap: The ticket says to reconcile `feature-resident-daemon.md` "in this change only if it describes a disconnect"; VFACT-10 records that it describes no control-stream error or closed-connection behavior (line 215 only says version drift is "never an error or a disconnect"), yet the contract makes adding the spec sentence a mandatory deliverable.
   Suggested remediation target: contract
   Suggested fix: Either cite line 215 as the existing disconnect mention that satisfies the ticket condition, or soften/drop the mandatory spec edit so the contract does not exceed the ticket's conditional scope.

4. [useful|minor] contract — `packages/cli/src/production.ts:4703` vs AC-02/PROOF-02/PH-01-S02 (RFIND-04)
   Gap: `goal.scope.in` and PH-01-S02 require production wiring of `facts.waitLineSink` through `writeNoticeLine` with registered-secret redaction and an absent-sink no-op, but AC-02 and PROOF-02 only observe an injected `logLine` recorder; no criterion or proof fails if the production wiring, redaction or absent-sink no-op is omitted.
   Suggested remediation target: contract
   Suggested fix: Add a concrete assertion (or extend AC-02/PROOF-02/TC-01) that pins the production `waitLineSink` → `logLine` wiring and absent-sink behavior, or state explicitly that it is plan-only and typecheck-verified.

5. [useful|minor] contract — `tests/behaviour/daemon-crash-restart.test.ts` TC-01/PROOF-02 (RFIND-05)
   Gap: TC-01/PROOF-02 speak of "exactly one" closed-connection line, but TC-01 opens a second raw client and `daemon status` probes through another accepted unix connection, so the daemon logs additional closed-connection lines; the assertion must count one line for the first connection id (or run immediately after the first close), not one total line.
   Suggested remediation target: contract
   Suggested fix: Clarify PROOF-02/TC-01 to filter by the first connection id (or assert before opening the next connection and before the status probe).
