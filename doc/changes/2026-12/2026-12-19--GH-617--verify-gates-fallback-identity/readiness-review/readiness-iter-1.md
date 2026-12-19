# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-617
Date: 2026-12-19
Pause Required: no

Reader: pre-code-reader, round 1 (`jaiship review rounds allowed GH-617 --reader pre-code-reader --round 1` → allowed=yes). Bundle read at `shape=phased flags=thin-coverage state=pre_code_read revision=1 bundle=sha256:76c60b62860f52edefd60973d0867582e006f3adc75b0859fe9e435f0e07ce5b`; sections fetched with `jaiship context get` (goal, facts, criteria, decisions, proofs, work, flags). The bundle's `ticket` section was missing ("the tracker read was not supplied"), so the ticket was read with `gh issue view 617 -R juliusz-cwiakalski/agentic-delivery-os` (OPEN, bug/change/priority:high, milestone `M6: Efficient change delivery`, no comments). Branch `fix/GH-617/verify-gates-fallback-identity` at `28bfa5f7a`, base `3d6be51dd` (4 commits after the ticket's `51506dea5`; the only change on the reproduction chain is a 21-line non-gating `afterBatteryEvaluation` hook in the battery handler `createVerifyGatesHandler`, `packages/cli/src/commands/verify-gates.ts:213-222,711-726` — `index.ts`, `entrypoint.ts`, `commands/verify.ts`, `core/src/domain/verify-gates.ts` and the result contract are untouched, and the `production.ts` delta does not touch telemetry, `qualityGates`, `humanText` or the two warning wrappers). `jaiship plan validate GH-617` → `verdict=valid artifact=yaml:chg-GH-617-contract.yaml tier=full readyForDevelopment=true`. No prior readiness record; `jaiship review finding list GH-617` was empty before this round.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: FAIL
- plan_code_area_coverage: FAIL
- dod_defined: PASS

Round-1 findings: 9 raised in one `review.findings.raised` commit (`f11d68082`) — 3 material (RFIND-01, RFIND-02, RFIND-03), 6 useful (RFIND-04 … RFIND-09).

## Reproduction

Established (command run or line read):

- **Ticket defect, in process.** Scratch `bun test` outside the tree (`/tmp/opencode/gh617-dor/repro.test.ts`, importing the worktree sources, writing nothing): a green `verify gates GH-603 --quality-gates` through `createVerifyCommandDefinition` with a recording capsule and a green aggregate stub exits 0 with `--json` (control), and in human mode — interactive and scripted — exits 2 with an empty stdout and stderr `example-product: fallback.internal` while the capsule already holds one `gate.outcome` request. That is the ticket's shape (record written, process exit 2, log holding only the fallback identity).
- **Ticket step 2.** `doc/changes/2026-12/2026-12-19--GH-603--cli-entry-startup-composition-floor/events.jsonl` sequence 42 (2026-12-19T08:14:58Z, head `0dce0810…`): `delivery.quality-gates.v1` `gate.outcome`, eight gates `pass`, "selected 16861, executed 16861, passed 16861".
- **VFACT-01** (`packages/cli/src/commands/verify-gates.ts:896-926` returns `target: "gates"`, `mode: "quality-gates"`, gates `{id, verdict, reason}`; `packages/cli/src/commands/verify.ts:232-233` routes it to `renderVerifyGatesHuman`; `packages/core/src/domain/verify-gates.ts:1304-1307` dereferences `entry.citation`; `packages/cli/src/index.ts:785-809` calls `humanText` inside the handler catch). **VFACT-03** (`result.ts:53,88-102`; `result-conformance.ts:82,355-375`; `envelope-key-set.json`; `result-contract.test.ts:374-375`; `verify-gates-suite-map.type-test.ts:46-50`). **VFACT-04** (`index.ts:408-446,537-560,744-750,900-931`; `serialize.ts:89-117`). **VFACT-05** (`entrypoint.ts:413-428,439-451,544-571,671-680`; `production.ts:1877-1913,3834`). **VFACT-06** (the GH-517 cases run `--json`, `verify-gates-persistence.test.ts:459-460`; the harness default is `--json`). **VFACT-07** (`.jaiship/config.yaml`). **VFACT-08** (`changeset-additivity.test.ts`). **VFACT-10** (`feature-state-layer.md:196-199`).
- **VFACT-09** re-run: the nine-suite `bun test` command → 354 pass, 0 fail, 2629 expects (37.78 s); `changeset-additivity` → 12 pass, 0 fail.
- **Control for RFIND-01:** `bun test tests/behaviour/entrypoint-two-bins.test.ts tests/checks/provider-alias-baseline.test.ts tests/behaviour/identity-override.test.ts` on base in the worktree → 33 pass, 0 fail (8.60 s).
- **RFIND-02 read:** `jaiship contract classify GH-617 --paths <the contract's 18 declared work paths>` (writes nothing) → `escalation inputs: 2 mapped path(s) the contract does not flag` (`contract`, `irreversible`).
- **Differential experiment for RFIND-01** (`/tmp/opencode/gh617-dor/exp-setup.sh`, `exp-run.sh`; two out-of-tree copies, never the worktree): treatment = the DEC-02/PH-02-S01 envelope projection simulated in `packages/cli/src/index.ts` (`detail.underlying` on every `fallback.internal` outcome) and `entrypoint.ts` (`uncomposed-command`, `no-working-identity`); control = pristine copy. 171 test files (every test file naming `fallback.internal`, all golden suites, all `*envelope*` suites, the whole-envelope and detail-absence pin files), one `bun test` process per file, plus the two alias-baseline consumers. Result: control green 168, treatment green 166; regressions (green → red) `tests/behaviour/identity-override.test.ts` (TC-BIN-012) and `tests/golden/envelope-failure.test.ts` (TC-RESULT-003, the planned fixture); the two consumers add TC-BIN-002 `alias-baseline: the invalid-override containment projection is unchanged` and TC-MOUNT-008 `the rendered alias help and version cells match the working-tree fixture`; three files were red in both arms with identical failing tests (`verify-corpus`, `error-table-sync`, `contract-production-composition` — the copies carry no `.git`) and cancel.

Not reproduced: the real 2,060 s recorder run and its process log (ticket step 1 — not read-only, appends a capsule record); the 16-call window counts (ticket step 3 — the telemetry source is not in the repository); `pnpm typecheck` (it runs `pnpm build` through `pretypecheck`; the preflight record at revision 1 stands for it); the whole battery outside the 171-file candidate set. The experiment approximates the token values and simulates the envelope shape only — no post-success block, no telemetry sink, no production change.

## Findings

1. [material|major] plan_code_area_coverage, plan_doc_update_coverage, cross_artifact_consistency — RFIND-01, `tests/fixtures/entrypoint/alias-baseline.json`#invalidOverrideStatusJson (line 19)
   Gap: PH-02-S01 adds `detail.underlying` to the uncomposed-command and no-identity containment errors, but the alias pre-change byte baseline pins exactly that envelope without `detail`, and three suites pin the cell — `tests/behaviour/entrypoint-two-bins.test.ts:179-187`, `tests/behaviour/identity-override.test.ts:239-241`, `tests/checks/provider-alias-baseline.test.ts:190-212` (the last also against the pre-change baseline materialised from git `d1fff222`). None of the four paths appears in work paths, `proofs.tests`, `goal.docs` or `impactAnswers`, no cited command runs them, and `doc/spec/features/feature-cli-entrypoint.md:36` describes the same projection without being in `goal.docs`. The differential run above turns exactly those tests red. So PROOF-03's `ts-aggregate` cannot exit 0 as planned and DEC-04's "all other goldens keep their bytes" is false.
   Suggested remediation target: contract
   Suggested fix: either declare the fixture, the three suites and `feature-cli-entrypoint.md`, with a step that regenerates only that cell, appends its provenance clause, reconciles the TC-MOUNT-008 comparison and cites those suites, and add them to PROOF-03's list; or keep the two entrypoint containment envelopes byte-stable by removing `uncomposed-command` and `no-working-identity` from DEC-02 and the clause from PH-02-S01, and scope the goal and AC-02 to runCli-contained reports.

2. [material|minor] cross_artifact_consistency — RFIND-02, `chg-GH-617-contract.yaml`#DEC-05 why (line 75) and `flags.active` (line 268)
   Gap: DEC-05 says PM confirms the `contract`, `thin-coverage` and `irreversible` flags; the stored flags are `[thin-coverage]` (event sequence 6), the intake classify ran on the ticket paths, and the classify over the declared paths names two unflagged mapped paths: `contract` (`packages/core/src/contracts/result.ts`) and `irreversible` (`.changeset/gh-617-verify-gates-fallback-identity-minor.md`). The irreversible sign-off is an owner gate owed before completion (`feature-contract.md:69`), `risks` is empty, and the six sampled precedent changes that added a changeset (GH-568, GH-569, GH-571, GH-574, GH-576, GH-591) all carried `irreversible` with a recorded signature.
   Suggested remediation target: contract
   Suggested fix: `jaiship contract classify GH-617 --confirm contract --role pm`; the owner, or the CEO under delegated authority, `jaiship contract classify GH-617 --confirm irreversible --role owner` (or `--remove irreversible --reason <owner answer> --role owner`); correct DEC-05's why to the recorded state.

3. [material|major] test_traceability — RFIND-03, `tests/behaviour/error-classification.test.ts`#TC-02 / `chg-GH-617-contract.yaml`#PROOF-02 (line 84)
   Gap: AC-02's telemetry half and API-4 are proven only on an injected `failureTelemetry` sink; PROOF-02's `notProven` concedes production delivery is unproven, and PH-02-S02 (the `production.ts` sink and the field's survival through three wrappers) is verified by `cmd-verify-gates` and `cmd-typecheck` only. A composition that never attaches the sink passes every proof while the ticket's "telemetry carries the underlying identity" is unmet.
   Suggested remediation target: contract
   Suggested fix: add a proof case that composes through `createProductionComposer` or `runEntrypoint` with a temporary state directory and a failing command and asserts the JSONL line (schemaId, runId equal to the envelope's, identity, underlying, exitCode, recordedAt), mode 0600, no canary, unchanged exit and payload on an unwritable sink, and survival across a program with extra commands; declare the test path.

4. [useful|minor] design — RFIND-04, `packages/cli/src/commands/verify.ts`#humanText (line 232)
   Gap: DEC-01 places the bounded summary in a `production.ts` wrap while the defect's site is the definition's own `humanText` dispatch; the bare definition keeps throwing after delivery and PROOF-01's observable (the GH-517 runtime driven by `runCli`) cannot reach the wrap without a new executable export (closed content-inventory allowances) or the composer's `harnessSpawnRunner` seam.
   Suggested remediation target: contract
   Suggested fix: a local quality-gates branch in the definition's `humanText` (declare `packages/cli/src/commands/verify.ts`), or name the production composition and that seam in PROOF-01.

5. [useful|minor] design — RFIND-05, `chg-GH-617-contract.yaml`#DEC-02 (line 68)
   Gap: a plain thrown `Error` maps to the constant token `Error`, so the ticket's motivating `contract revise` reports are not shown to become distinguishable by cause.
   Suggested remediation target: contract
   Suggested fix: record the limit in AC-02/DEC-02 or propose a follow-up ticket for handler-declared safe codes at the `contract revise` throw sites.

6. [useful|minor] cross_artifact_consistency — RFIND-06, `chg-GH-617-contract.yaml`#AC-02 (line 41)
   Gap: the goal and AC-02 claim every `fallback.internal` containment is telemetered; DEC-03 gives composition and no-identity failures no sink, so they carry `detail.underlying` and no telemetry record.
   Suggested remediation target: contract
   Suggested fix: scope AC-02 and the goal to runCli-contained reports or state the two exclusions.

7. [useful|nit] plan_coverage — RFIND-07, `tests/checks/error-table-sync.test.ts`#TC-03 / PH-04-S02 (line 194)
   Gap: "expose and validate the same member list" is false on base (seven declared members, three admitted), as VFACT-03 itself states.
   Suggested remediation target: contract
   Suggested fix: word the assertion as "both declare and validate `underlying` under the 128-character single-line rule".

8. [useful|minor] process (outside the change's declared scope) — RFIND-08, `packages/testkit/src/result-conformance.ts`:82
   The testkit admits three of the seven declared `CommandResultDetail` members and reports `field`, `finding`, `report`, `gateOutcome` as unexpected while the CLI projects them; noted in GH-335's review, no ticket found — a ticket must be filed.

9. [useful|nit] process (outside the change's declared scope) — RFIND-09, `packages/core/src/domain/flag-proposal.ts`:223
   The diff-mode classify proposes `first-of-a-kind` from history for the change's own contract document; no ticket found — a ticket must be filed.

## Decision routing

No decision needs a record and none needs human input: OQ-01 and OQ-02 carry defaults, TDR-0027's revisit trigger (a new declared detail member with its own bound and test) is honored by DEC-02, and the two contract-level choices RFIND-01 opens (re-baseline the alias cell, or keep the entrypoint containment envelopes byte-stable) are `change` decisions for the contract author and the PM. RFIND-02's `irreversible` sign-off is the owner's gate and is recorded through `contract classify … --role owner`, not a pause.

## Gate result

NOT_READY — three material findings stand (RFIND-01, RFIND-02, RFIND-03). A further round is earned; request it with `jaiship review rounds allowed GH-617 --reader pre-code-reader --round 2` after the contract is revised. The `readiness-review/` files are untracked (the review family's commits stage `events.jsonl` only) and land with the change's later commits.

Full log: `.ai/local/readiness-reviewer/GH-617.log`.
