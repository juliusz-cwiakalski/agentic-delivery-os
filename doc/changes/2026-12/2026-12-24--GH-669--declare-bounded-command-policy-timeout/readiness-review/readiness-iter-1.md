# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-669
Date: 2026-12-24
Pause Required: no

Reader: pre-code-reader (readiness-reviewer), round 1. Read at contract revision 1 (bundle `sha256:203bb855d747b6ee3a912d561c0e39b0a60b2aa27636f3578d5f85e2bf4b4ae8`, sections ticket/goal/facts/criteria/decisions/proofs/work/flags, bundle reported `ticket — the tracker read was not supplied`, so ticket GH-669 was re-read directly with `gh issue view 669 --json number,title,body,labels,milestone,state,comments`). Branch `feat/GH-669/declare-bounded-command-policy-timeout`, base `main-tools` at `7385a3c34`, change folder `doc/changes/2026-12/2026-12-24--GH-669--declare-bounded-command-policy-timeout/`. Shape `phased`, active flags `contract, thin-coverage, first-of-a-kind`.

## Scope and reproduction

- Ticket read: GH-669 is OPEN, milestone `M6: Efficient change delivery` (number 7), labels `change`, `priority:high`; body includes the typed block and four acceptance criteria (optional bounded positive-integer `timeoutMs`, 120,000 ms default absent, preflight/obligation-run propagation without allowlist/cwd/environment/egress widening, refusal before any command runs naming field and bound, docs/spec update). Scope in: additive contract command field and validation plus timeout propagation in preflight and obligation-run; out of scope: default change, allowlist widening, refusal-rule change, backgrounding/detaching, test-worker timeouts, GH-593 proof content.
- Ticket facts reproduced read-only:
  - `VFACT-01`: `packages/adapters/src/host/command-policy-runner.ts:31` exports `COMMAND_POLICY_RUN_TIMEOUT_MS = 120_000`; line 205 resolves `options.timeoutMs ?? COMMAND_POLICY_RUN_TIMEOUT_MS`; line 254 passes `timeout: invocation.timeoutMs ?? timeoutMs`; invocation type already has optional `timeoutMs` (line 99).
  - `VFACT-02`: `createObligationPolicyRunner` (`packages/adapters/src/host/obligation-runner.ts:229-257`) accepts optional `options.timeoutMs` and forwards it, but `ObligationPolicyInvocation` (`packages/core/src/contracts/obligation.ts:120-127`) has no `timeoutMs` and `obligation-run.ts:624-631` / `obligation-mutate.ts:355-362` call `policy.run` with five fields only.
  - `VFACT-03`: production preflight runtime (`packages/cli/src/production.ts:6439-6455`) creates `createCommandPolicyRunner` without `timeoutMs` and calls `runner.run` without it; obligation runtime (`production.ts:16749` region) creates `createObligationPolicyRunner` without `options.timeoutMs`.
  - `VFACT-04`: `ContractCommandSpec` (`contract.ts:260-268`) and `schemas/contract.schema.json` `commandSpec` (lines 211-230) close the spec to argv/cwd/origin/expect/mirrors; parser `commandSpec` (`contract-document.ts:339-386`) and emitter `flowCommandSpec` (`contract-document.ts:1398-1407`) handle only those fields.
  - `VFACT-05/06`: `commandSpec` is shared by `commandSlot` (`contract-document.ts:397`), `work.commands` (`:1151`), phase/step verify (`:1195,1233`) and obligation command (`:1031`); `CitedCommand` (`command-policy.ts:512-519`) carries argv/cwd/origin/field/identifier and `citedCommands` (`:526-590`) builds definitions, phase verify, step verify and obligation specs; preflight `commandCheck` passes each `CitedCommand` to `runtime.runCommand` (`preflight.ts:935-965`).
  - `VFACT-07`: current-truth docs state the fixed 120-second bound / closed command fields on the seven listed pages; GH-595 pins live at `tests/checks/doc-conformance.test.ts:7610-7844`.
  - `VFACT-08`: `.jaiship/config.yaml` `commandPolicy.allow` is the six prefixes `[bun,test]`, `[bun,run,scripts/checks]`, `[pnpm,typecheck]`, `[pnpm,test]`, `[pnpm,check:boundaries]`, `[git,diff]`, no egress key; `.jaiship/config.yaml` is in `surfaceMap.protected`; `.changeset/**` is `surfaceMap.flags.irreversible`.
  - `VFACT-09`: `packages/core/src/contracts/index.ts` re-exports from `./contract.js` (line ~932), and export inventories pin the contract module.
  - `VFACT-10`: all selected test files exist and are green on base: ran `bun test` over the 12 `cmd-contract-tests` files -> `117 pass, 0 fail` (2.54 s); `bun test tests/structure/contract-production-composition.test.ts -t "the first write|GH-669"` -> `1 pass, 47 filtered out, 0 fail`; `bun test tests/checks/doc-conformance.test.ts` -> `258 pass, 0 fail` (15.31 s).
  - `VFACT-11`: ticket body matches the quoted measurements (198.81 s direct, 241.69-353.07 s full file, 362 s characterization baseline) and acceptance criteria; the measurements themselves were not re-run (GH-593 lane evidence `tmp/tmpdir/ph06-tc17-only.log` not present in this worktree) and are treated as ticket claims, matching the contract's use of them.
  - `VFACT-12`: GH-595 doc-conformance pins the fixed 120-second phrases and the five-package minor changeset shape (`tests/checks/doc-conformance.test.ts:7610-7900`).
- Checks run: `jaiship plan validate GH-669` -> `verdict=valid artifact=yaml:chg-GH-669-contract.yaml tier=full readyForDevelopment=true`; `jaiship workflow status GH-669` -> `state: pre_code_read shape: phased flags: contract, thin-coverage, first-of-a-kind`; `jaiship review finding list GH-669` -> findings 0; `jaiship review rounds allowed GH-669 --reader pre-code-reader --round 1` -> `allowed=yes material_findings=0 large=yes ceiling=3 escalation=no`. `jaiship lint change GH-669` and `jaiship preflight GH-669` were run for reproduction: preflight returned `exit 0` with 8 checks and 0 misses (typed-block skipped: tracker unreadable in the tool's own read; confirmed directly via `gh`); their two uncommitted `gate.outcome` appends at head `00310bcc4` were not kept so the tree returned clean (note: the earlier PM-recorded preflight pass was at a different head and those appends are append-only evidence; re-running lint/preflight is not read-only).
- Cross-checked and found consistent: `schemas/contract.schema.json` uses `$ref commandSpec` for `work.commands[].spec` and `commandSlot` for `proofs.obligations[].command`, so extending `commandSpec` reaches definitions, inline verify specs and inline obligation specs (fact VFACT-05 holds at schema level too); `.jaiship/config.yaml` unchanged/allowlisted; changeset target `.changeset/gh-669-bounded-command-policy-timeout-minor.md` matches irreversible surface; owner-role proposals (`protected-path, irreversible, data, security` on `production.ts`) are unconfirmed and note `flag-disposition` records the acceptance-author condition if `security`/`data` is confirmed; no human-input decision is required for the two blocking artifact repairs.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: FAIL
- dod_defined: PASS

## Findings

1. [material|major] plan_code_area_coverage / cross_artifact_consistency — `chg-GH-669-contract.yaml` API-02 (line 33), PH-01/PH-02/PH-03 paths, PROOF-02 (line 91), TC-02 (line 98)
   Gap: API-02 declares `packages/core/src/domain/preflight.ts` a modified surface, but no phase or step lists it as a path; and the needed change there is not in the plan. `preflight.ts:1544-1555` `commandsProjection` keys the cached `commands` check on `citedCommands` fields (argv, cwd, origin, field, identifier, expectedExit) and omits `timeoutMs`; `preflight.ts:1839` uses that projection as the cache key together with the input fingerprint, and the fingerprint carves out the change folder lifecycle files (`feature-preflight.md:149`; `production.ts:6374-6391`). A stored contract revision that only changes `timeoutMs` therefore changes neither cache key, so a cached green `commands` result can be reused under the stale bound instead of running with the declared timeout — while the coder cannot legally edit `preflight.ts` without an undeclared-path repair because no phase path declares it.
   Suggested remediation target: contract
   Suggested fix: add `packages/core/src/domain/preflight.ts` to PH-02 (step PH-02-S02) paths and action, include `cited.timeoutMs` in `commandsProjection` with a cache-invalidation assertion, and extend PROOF-02/TC-02 to cover a changed `timeoutMs` invalidating a cached commands check; or if no `preflight.ts` change is intended, remove it from API-02 and record why the cache identity may omit `timeoutMs`.

2. [material|major] test_traceability / cross_artifact_consistency — `chg-GH-669-contract.yaml` API-01 (line 32), PH-01-S02 (line 131), PROOF-01 (line 90), TC-01 (line 97)
   Gap: API-01, PH-01-S02 and PROOF-01 require both including `timeoutMs` in `contract-compact-form.ts` `specKey` and `vectorKey` and refusing a duplicate vector with a differing `timeoutMs`. In the delivered registry (`contract-compact-form.ts:133-185`), `vectorKey` is the only duplicate-vector lookup (`define` returns the known name on a hit), so including `timeoutMs` in `vectorKey` makes two same-argv/cwd/origin specs with differing `timeoutMs` take different keys and become two definitions with no refusal; leaving `timeoutMs` out leaves the known-branch comparison checking only `expect.exit`, also with no refusal. A requiredForMerge PROOF-01 assertion therefore cannot pass under a straightforward implementation of the stated plan.
   Suggested remediation target: contract
   Suggested fix: choose one semantics and align API-01, PH-01-S02, PROOF-01 and TC-01: either allow the same argv/cwd/origin with differing `timeoutMs` as separate definitions (and update `expectedExitOf` at `preflight.ts:1036-1049`, which currently matches a definition by joined argv only), or keep `vectorKey` as the base vector and compare `timeoutMs` beside `expect.exit` to refuse differing bounds.

3. [useful|minor] decision_capture — `chg-GH-669-contract.yaml` OQ-02 (line 86), DEC-03 (line 80), AC-03 (line 44), API-03 (line 34), PH-02
   Gap: AC-03/API-03/PH-02 require `timeoutMs` propagation through `obligation mutate`, while ticket GH-669 Scope names timeout propagation in preflight and obligation-run only; OQ-02 leaves the mutation choice open with default yes. Non-material reason: becomes material if the ticket owner rejects obligation-mutate propagation as out of scope or a mutation proof depends on the open default.
   Suggested remediation target: contract
   Suggested fix: record the mutation behavior as a confirmed decision/consequence (or restrict AC-03/API-03/PH-02 to obligation run) and reconcile the ticket scope statement.

4. [useful|minor] cross_artifact_consistency — `chg-GH-669-contract.yaml` cmd-diff (line 233), PH-03-S02 (line 216), PROOF-06 (line 95), AC-06
   Gap: `cmd-diff` runs `git diff --name-only`, which lists only uncommitted working-tree changes, not the committed PH-03 branch diff, so the final diff audit verify cannot demonstrate the in-scope changed paths after PH-03 commits. Non-material reason: PROOF-06 is a manual branch-diff audit; material only if `cmd-diff` is relied on as the AC-06 changed-path evidence.
   Suggested remediation target: contract
   Suggested fix: change `cmd-diff` to an allowlisted base diff such as `git diff --name-only main-tools...HEAD` (the `[git, diff]` prefix is allowlisted).

5. [useful|minor] decision_capture — `chg-GH-669-pm-notes.yaml` contract-complete note (line 22); `chg-GH-669-contract.yaml` flags (line 275) and note `flag-disposition` (line 279)
   Gap: the pm-notes note says the contract carries RSK-01..04 and cites RSK-01's acceptance-author condition, but the stored contract has `flags.risks: []` and no RSK entry anywhere; the substantive condition lives only in note `flag-disposition`, which also misspells `packets/core`. Non-material reason: no delivery gate reads `flags.risks` and the owner condition is recorded in the note; correct the records for consistency.
   Suggested remediation target: contract
   Suggested fix: record the four risks in `flags.risks` (or correct the pm-notes completion note) and fix the path spelling.

## Prior findings
None (`jaiship review finding list GH-669` -> findings 0).
