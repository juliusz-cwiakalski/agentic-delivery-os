# Readiness Review Iteration 2

Verdict: NOT_READY
Work Item: GH-617
Date: 2026-12-19
Pause Required: no

Reader: pre-code-reader, round 2 (`jaiship review rounds allowed GH-617 --reader pre-code-reader --round 2` → `allowed=yes material_findings=3 large=yes ceiling=3`). Scope: the contract delta revision 1 → revision 2 (`146426ff7`; base read in round 1 at `28bfa5f7a`), the seven resolved findings' claims, and the facts the revision touches. Bundle read at `shape=phased flags=thin-coverage,contract,irreversible state=pre_code_read revision=2 bundle=sha256:89e2d3803bb8f279a243cd964bf35894d68c42000bb5332a22fffdb404fa81e3`; `ticket` again missing from the bundle ("the tracker read was not supplied") and read with `gh issue view 617` (unchanged: OPEN, 0 comments; `areas` = production.ts, index.ts, entrypoint.ts, feature-verify-gates.md). Source is unchanged since the round-1 read (`git diff --stat 28bfa5f7a HEAD -- . ':(exclude)doc/changes'` is empty), so round-1 control results are reused at the same source revision. `jaiship plan validate GH-617` → `verdict=valid artifact=yaml:chg-GH-617-contract.yaml tier=full readyForDevelopment=true`. The delta changes scope (adds `packages/cli/src/commands/verify.ts`), interfaces (API-1/2/3/4) and the core assumption of round 1's option 2, so every facet was re-evaluated.

Delta read in full: 124 changed lines of the contract (word diff), 274 → 302 lines.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: FAIL
- test_traceability: PASS
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Round 1 failed `plan_doc_update_coverage`, `plan_code_area_coverage` and `test_traceability` on material findings; all three pass at revision 2. `plan_coverage` and `cross_artifact_consistency` fail on one material finding.

Round-2 findings: 3 raised in one `review.findings.raised` commit (`3bd6a2606`) — 1 material (RFIND-10), 1 useful (RFIND-11), 1 cosmetic (RFIND-12). A first batch attempt was refused whole (`the payload exceeds 4096 bytes`; nothing appended) and was re-filed under the bound.

## Settled findings (revision 2 claims verified)

- **RFIND-02 — settled.** Stored flags are `[thin-coverage, contract, irreversible]` (bundle header, `workflow status`, contract `flags.active`; `change.classified` events 22 and 24). `jaiship contract classify GH-617 --paths <the 21 revision-2 phase paths>` (writes nothing) names path-matched `contract`, `thin-coverage` (path and coverage: `commands/verify.ts` 60 %) and `irreversible`, all stored, and no unflagged path-matched proposal; the history-only proposals (data, security, first-of-a-kind, environment-bound, protected-path) are exactly those the release note says need no confirmation. DEC-05's why and the release note now match. The irreversible sign-off is a documented pre-completion owner gate (`feature-contract.md:69`, `change-lifecycle.md:250-251,452`), so "pending before completion, recorded through the owner gate" is the documented flow.
- **RFIND-03 — settled as material.** PROOF-04 (AC-02, `method: test`, `test: TC-04`, `expectedOnBase: red`, `requiredForMerge: true`), TC-04 at `tests/behaviour/state-telemetry.test.ts`, `cmd-state-telemetry`, and PH-02-S02/S03 and PH-04-S03 citations exist. VFACT-12 is accurate on read. Re-run: `bun test tests/behaviour/state-telemetry.test.ts` → 6 pass, 0 fail, 59 expects (605 ms). A scratch probe confirms the proof is reachable (below). Residual precision gap: RFIND-11 (useful).
- **RFIND-04 — settled.** The bounded summary moved to the verify definition's own `humanText` branch; the path is declared in PH-02, PH-02-S02, PH-04 read paths and the rollback list; the widening is recorded in `goal.scope` and DEC-01's why; PROOF-01 reaches it through `createVerifyCommandDefinition`. Arm `verifybranch` (that branch only): 59 files that import or exercise the verify definition, 59 green in both arms.
- **RFIND-05 — settled.** The constant-token limit is recorded in AC-02, DEC-02 (choice and why) and the implementation-design note, with the follow-up outside NG-02.
- **RFIND-06 — settled.** Goal, AC-02, API-1/2/4 and DEC-02/03 are scoped to runCli-contained reports and name the entrypoint exclusions. One stale clause of the same edit is carried by RFIND-10.
- **RFIND-07 — settled.** TC-03, PROOF-02 and PH-04-S02 now read "both declare and validate `underlying` under the 128-character single-line rule".
- **RFIND-08, RFIND-09** — accepted by the PM as out-of-scope process; not raised again.
- **RFIND-01 — not settled.** Revision 2 states the intent but keeps the mechanism that breaks the pin. The verdict command closes RFIND-01 mechanically with the other resolved findings; its root cause is tracked by RFIND-10 (material, open).

## Reproduction

Established (command run or line read):

- **RFIND-10 mechanism.** `packages/cli/src/entrypoint.ts:544-571` (`emitNoIdentityContainment` calls `runCli` with a synthetic handler that returns `{kind: "fallback", code: "fallback.internal"}`), `:678-686` (the uncomposed program is passed to `runCli`), `packages/cli/src/index.ts:593` (`failureOutcome(classifyThrown(failure), failure)` for every returned refusal). `classify.ts:216-222` resolves a handler-returned `(fallback, fallback.internal)` on purpose; three real handlers return that shape (`commands/phase.ts:474-479`, `commands/coordinator-loop.ts:178`, `commands/install.ts:122-123`).
- **Differential experiment** (`/tmp/opencode/gh617-r2/exp-setup.sh`, `exp-run.sh`, `exp-run-subsets.sh`; out-of-tree copies, the worktree untouched — `git status --short` empty afterwards):

| arm | change | files | green | red |
|---|---|---|---|---|
| control (round 1, same source) | none | 173 | 170 | 3 (no-`.git` copy noise) |
| r2literal | `index.ts` projection only; `entrypoint.ts`, `production.ts`, `commands/verify.ts` byte-identical | 173 | 166 | 7 |
| control / verifybranch | none / `commands/verify.ts` quality-gates `humanText` branch | 59 / 59 | 59 / 59 | 0 / 0 |
| controlpins / r2carveout | none / r2literal + "a returned `(fallback, fallback.internal)` refusal derives nothing" | 12 / 12 | 10 / 9 | 2 / 3 |

  r2literal against control: the only green-to-red files are `tests/behaviour/identity-override.test.ts` (TC-BIN-012) and `tests/golden/envelope-failure.test.ts` (TC-RESULT-003, the planned fixture); the two consumers move 18 pass/1 fail → 17/2 (`entrypoint-two-bins`, TC-BIN-002 "the invalid-override containment projection is unchanged") and 1/4 → 0/5 (`provider-alias-baseline`, TC-MOUNT-008 "the rendered alias help and version cells match the working-tree fixture"). r2carveout returns the three suites to the pristine result (identity-override 9/0; the two consumers with only the no-`.git` failures a pristine copy also shows), with error-classification, run-cli, envelope-content-policy, result-contract, dispatch-envelope-detail, scripted-projection, envelope-scripted and entrypoint-composition green; its one extra red is the planned unknown-failure golden.
- **VFACT-11 control.** `bun test` of the three alias-baseline suites in the worktree → 33 pass, 0 fail (8.86 s).
- **PROOF-04 reachability probe** (`/tmp/opencode/gh617-r2/probe/probe.test.ts`, outside the tree, reading the worktree sources). Overriding the prompt-required command `status` with a throwing handler beside an extra command, through `createProductionComposer` + `runEntrypoint(["status", "--json"])`: exit 2, `error.code` `fallback.internal`, no `detail` on base, canary absent from stdout and stderr, composed program keys on base `["commands"]`. A failing *extra* command `zzboom` yields the entrypoint containment envelope (`command "zzboom" is not part of the composed prompt-required set`). After either failing run the fresh temporary root holds no directory, and DEC-03's sink mirrors `existsSync(stateDirectory)` (`production.ts:3837`).
- **Preflight and lint at revision 2.** `gate.outcome` sequence 28 (`change.preflight.v1`, head `146426ff7`): every gate pass. `change.lint.v1` at heads `146426ff7` and `2f2b89b93`: pass, with the same `paths`/`commands`/`measures` warnings as every earlier head.
- **DEC-01 data fields.** `packages/cli/src/commands/verify-gates.ts:896-926`: no top-level `verdict` in the success data (RFIND-12).

Not reproduced: the real recorder run and its log (not read-only), the window counts (telemetry source not in the repository), `pnpm typecheck` and the whole battery outside the candidate set (the revision-2 preflight record stands for them), the lint warning text (`lint change` appends a capsule record), and the PROOF-01/02/04 cases themselves (not yet written; only reachability was probed).

## Findings

1. [material|major] cross_artifact_consistency, plan_coverage — RFIND-10 (persistent root cause of RFIND-01), `chg-GH-617-contract.yaml`#PH-02-S01 (line 135), with DEC-02 consequence (73), DEC-04 (77), PROOF-03 predicate (90), PH-04-S03 (213), API-4 (33), AC-02 (42)
   Gap: the contract requires the entrypoint containment envelopes to keep their bytes and the alias cell with its three suites to stay byte-unchanged, but both envelopes are rendered by `runCli` and reach the single projection point PH-02-S01 changes; the contract names no discriminator, and the obvious one is invalid because three real handlers return the same self-declared refusal. With `entrypoint.ts` untouched, the runCli projection alone turns TC-BIN-002, TC-BIN-012 and TC-MOUNT-008 red (arm r2literal), so PROOF-03's `ts-aggregate` cannot exit 0 as planned. PH-02-S01 also still asks to preserve `failureTelemetry` "and the uncomposed path" while API-4 and AC-02 say those envelopes emit no record.
   Suggested remediation target: contract
   Suggested fix: name the discriminator in DEC-02, AC-02, API-1, API-4 and PH-02-S01 — (a) derive `detail.underlying` and the record only for outcomes `runCli` itself derives, leaving a returned `(fallback, fallback.internal)` refusal byte-stable (arm r2carveout); or (b) mark the two entrypoint containment programs so `runCli` exempts them structurally; or (c) RFIND-01's re-baseline option. Reconcile the stale telemetry clause with API-4, and cite the three suites as a named command in PH-02 and PH-04.

2. [useful|minor] test_traceability — RFIND-11, `chg-GH-617-contract.yaml`#PROOF-04 / TC-04 (lines 91, 96)
   Gap: the observable does not say that the failing command must be an overridden prompt-required handler (an extra command is answered by the uncomposed containment, which has no sink) nor that the state root must be seeded (the `existsSync` guard skips a fresh root).
   Suggested remediation target: contract
   Suggested fix: state both arrangement facts in PROOF-04, TC-04 and PH-02-S03.

3. [cosmetic|nit] design — RFIND-12, `chg-GH-617-contract.yaml`#DEC-01 (line 71), PH-02-S02 (141)
   Gap: the header formula reads a top-level `verdict` the quality-gates success data does not carry.
   Suggested remediation target: contract
   Suggested fix: derive it from the green data path or name `evidence.verdict`.

## Decision routing

No decision needs a record and none needs human input. RFIND-10's discriminator is a `change` decision for the contract author and the PM (three options; (a) is evidenced by arm r2carveout). The widening to `packages/cli/src/commands/verify.ts` is recorded at change level (`goal.scope`, DEC-01 why), so it routes as `change`; syncing the ticket's `areas`/scope is a PM convenience, not a finding.

## Gate result

NOT_READY — one material finding stands (RFIND-10). `jaiship review verdict GH-617 --reader pre-code-reader --round 2 --verdict fail` → `verdict fail round_earned=yes`, and it closed RFIND-01..07 (`review finding list`: RFIND-10 raised/material/open, RFIND-11 raised/useful/open, RFIND-12 raised/cosmetic/open; `definition of done not met`). Reopen with `jaiship workflow reopen GH-617 contract --reason RFIND-10`. Round 3 sits at the ceiling and is refused right now: `jaiship review rounds allowed GH-617 --reader pre-code-reader --round 3` → `allowed=no material_findings=1 large=yes ceiling=3 escalation=yes`, "the third round of a large change needs the goal or a decision to have changed in between". The revision that names the discriminator changes DEC-02 (a decision), which is what the rule asks for; after it the PM requests the round with `jaiship review rounds allowed GH-617 --reader pre-code-reader --round 3 --allow --reason <text> --goal-changed`. If the same blocking gap persists past that round, escalate to the human rather than looping.

Open items for the PM (none is a finding against the change): file the follow-up ticket for handler-declared safe codes at the `contract revise` throw sites that AC-02/DEC-02 promise; file the RFIND-08 and RFIND-09 follow-up tickets; run `blockers sync GH-617` and collect the owner's `irreversible` signature (rollback add-on) before completion; optionally sync the ticket's `areas`/scope with `packages/cli/src/commands/verify.ts`.

Landed commits this round: `3bd6a2606` (`fix(review): raise review findings`, RFIND-10..12) and `80664bde0` (`fix(review): record fail review verdict`). The `readiness-review/` files are untracked (the review family stages `events.jsonl` only) and land with the change's later commits.

Full log: `.ai/local/readiness-reviewer/GH-617-r2.log`.
