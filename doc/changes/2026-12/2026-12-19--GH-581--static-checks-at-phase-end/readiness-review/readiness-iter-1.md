# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-581
Date: 2026-12-19
Pause Required: yes

> Typed record status: this round is read and judged, but **not yet recorded in the capsule**. Three
> `review finding add-batch` attempts appended nothing (see "Typed record status" below); the
> findings file is validated and in place, and the verdict was deliberately not written before the
> findings land. The next commands are listed at the end.

## Facet Summary
- spec_completeness: PASS
- ac_quality: PASS
- plan_coverage: PASS
- test_traceability: FAIL
- cross_artifact_consistency: FAIL
- decision_capture: PASS
- system_spec_consistency: PASS
- plan_doc_update_coverage: PASS
- plan_code_area_coverage: PASS
- dod_defined: PASS

Counts: 9 findings: 2 material (1 critical, 1 major) and 7 useful; the cosmetic path-hygiene
observation rides in finding 7, clause (b). Findings are numbered 1-9 below in the order of
`readiness-iter-1-findings.yaml`; they allocate `RFIND-01`..`RFIND-09` in that order when the batch lands.

## Artifact set read
- `jaiship context bundle GH-581 --for pre-code-reader --ref GH-581`: shape `phased`, flags `contract, thin-coverage`, state `pre_code_read`, revision 1, sections `ticket, goal, facts, criteria, decisions, proofs, work, flags`. Bundle `sha256:8246b29d9dac756bc11e715ad26afa4b1125265b52e72db5d8bb22193d9fc675` (20 881 B, 64 lines) with the tracker token supplied; `sha256:4e2d89ef85a36dcdb3a95205f6fbff7544ee0ad123504415c1e9b77106d14adc` (20 792 B, 63 lines, `ticket` missing) without it. The command prints only the section index, so the eight sections were fetched with `context get` (finding 8).
- Source ticket `gh issue view 581`: OPEN, labels `change, priority:medium`, milestone `M6: Efficient change delivery`; four acceptance criteria, scope, non-functionals, known facts.
- `jaiship plan validate GH-581` -> `verdict=valid`, `artifact=yaml:chg-GH-581-contract.yaml`, `tier=full`, `readyForDevelopment=true`.
- `jaiship workflow status GH-581` -> `pre_code_read`, shape `phased`. `jaiship review finding list GH-581` -> 0. `jaiship review rounds allowed GH-581 --reader pre-code-reader --round 1` -> allowed, ceiling 3.
- No prior readiness record exists for GH-581.
- Specs and docs read: `feature-workflow-family.md` (3.4), `feature-command-policy.md` (1), `feature-quality-gates-and-pr.md`, `change-lifecycle.md` (5, 6), `commands/context.md`, `commands/workflow.md`, `AGENTS.md`, `.ai/agent/pm-instructions.md`.
- Source read only to verify facts and coverage: `.opencode/agents/coder.md:96,99`, `.opencode/agents/pm.md:157`, `packages/core/src/contracts/gate-tier.ts`, `contract.ts:424`, `queue.ts:1096`, `error-table.ts:755`, `packages/core/src/domain/contract-document.ts:1116-1120`, `lint-change.ts:1209`, `surface-map.ts:372-386`, `change-brief.ts:389-417`, `packages/core/src/app/gate-run.ts:41,381`, `packages/cli/src/commands/workflow.ts:427-640`, `production.ts:11567-11583,11708,12543`, `scripts/checks/surface-map.ts`, `schemas/contract.schema.json` (`$defs.work`), `.jaiship/config.yaml` (`commandPolicy`, `surfaceMap`), `package.json` (`check` chain).

## Ticket reproduction (what was established)
Policy-admitted commands only; `pnpm lint`, `pnpm format:check`, `pnpm check` and whole-repository `bun test` are off the merge-base allowlist and were not run.

- R1 "the coder's rule is the narrowest check and the step's declared verify command": `coder.md:96` carries exactly that rule and no static-check rule (VFACT-01).
- R2 "a change reaches its code review without lint, format, boundaries or naming having run": `workflow.ts:564-580` appends the completion as soon as `plan.append` is true, with nothing between the guard and the append (VFACT-04); `production.ts:12543` composes no static runner (VFACT-05); `nextHandler` is the only caller of `planWorkflowCompletion`/`buildWorkflowCompletionEvent`.
- R3 VFACT-02, 03, 06, 07, 08, 09, 10 reproduce at the quoted lines and values.
- Commands: `bun test tests/checks/agent-role-conformance.test.ts` 27 pass; `bun test tests/behaviour/verify-gates-lifecycle.test.ts` 15 pass; `bun test --timeout 60000 tests/behaviour/workflow-guard-completion.test.ts` 14 pass in 14.97 s (the contract's 60 s timeout holds); `pnpm check:boundaries` exit 0 in 6.04 s; `bun run scripts/checks/new-code-naming.ts` exit 0 in 1.00 s; host load 5.5-7.7 on 16 cores.
- Classification over the plan's 19 principal paths: `jaiship contract classify GH-581 --paths ...` -> "escalation inputs: 2 mapped path(s) the contract does not flag" (`protected-path` for `.opencode/agents/coder.md`, `irreversible` for the changeset).
- Scratch reproduction, per-change scope, `bun test ./doc/changes/2026-12/2026-12-19--GH-581--static-checks-at-phase-end/.local/dor-repro/surface-map.test.ts` (3 pass, 0 fail), driving the real `runSurfaceMapCheck`: today's branch diff -> `mapStatus: read, findings: []`; the 32 declared write paths -> two `change.map.protected` findings; the same paths with `protected-path` and `irreversible` -> `[]`.
- Blast radius: the production-composition suites that drive `workflow next` are `workflow-guard-completion`, `workflow-legacy-facts` (both declared) and `workflow-merge-sources` (never completes delivery: guard red or state `dod`); `tracker-credential.acceptance` and `projects-scope-isolation` complete only non-delivery states or degrade to unknown. Of 66 declared paths only the two `add` targets are absent on base.
- Could not check: the real duration of `pnpm lint` and `pnpm format:check` (unmeasured; no per-step durations in committed gate evidence), and "the existing suite stays green" (left to the gates state by PROOF-07). Not reproduced: the GH-438 thirteen findings and the 2.2 lane-hours figure (historical, outside this change).

## Facet evidence
- spec_completeness: ticket AC1 -> AC-01 (+AC-02), PROOF-01; AC2 -> AC-02, PROOF-02; AC3 -> AC-03, PROOF-03; AC4 -> AC-05, PROOF-07 (see finding 7); "Not to do" -> NG-01; compatibility line -> AC-04. Useful only: finding 5.
- ac_quality: every criterion is a given-when-then with named observables. Useful only: AC-05 compound (finding 7).
- plan_coverage: AC-01..05 each covered by three phases; `plan validate` valid; PH-04 executor `doc-syncer`; `@toolsmith` seat exists in the delivery profile.
- test_traceability: FAIL on finding 2. Each criterion has an obligation (AC-01/02/03/04/05 -> PROOF-01..07) and every TC path exists, but both behavioural proofs drive only an injected recording runner.
- cross_artifact_consistency: FAIL on finding 1 (flags do not match the plan's write paths).
- decision_capture: DEC-01..05 and OQ-01 sit in the contract, no record needs `doc/decisions/**`. Useful only: finding 5 (boundary interpretation unrecorded).
- system_spec_consistency: no contradiction with `doc/spec/**`; VFACT-01..10 hold. Useful only: finding 6 (reference page drift).
- plan_doc_update_coverage: `goal.docs` lists the lifecycle guide and five spec pages. Useful only: finding 6.
- plan_code_area_coverage: every phase lists paths; declared write set verified against base and against the suites that complete delivery.
- dod_defined: criteria and proofs give a testable DoD; its weakness is counted once under test_traceability.

## Findings
1. [material|critical] cross_artifact_consistency — contract#flags (line 334) against work paths
   Gap: `flags.active` is `[contract, thin-coverage]`, but PH-03-S01 edits `.opencode/agents/coder.md` (surface map `protected: .opencode/agents/**`) and AC-03 requires `.changeset/gh-581-static-checks-at-phase-end-minor.md` (`irreversible: .changeset/**`). Evidence: the classify read above; the scratch reproduction (two `change.map.protected` findings over the plan's write paths, none today, none with both flags); `scripts/checks/surface-map.ts:86,124,211-212` reads `flags.active` and `git diff --name-only <base>...HEAD` and is in the aggregate `pnpm check` chain; `lint-change.ts:1209` raises `change.map.protected`; `production.ts:11567-11583` applies the owner add-on only when the flag is active, so no guard sees the gap earlier. Precedent: GH-574 carried `contract, protected-path, irreversible, thin-coverage` for the same two surfaces.
   Consequence: once PH-03 lands, the quality-gates `ts-aggregate` gate and any `lint change` fail, so PROOF-07 and ticket AC4 fail after the review round. The remedy is owner-only.
   Suggested remediation target: contract (flags), with the owner.
   Suggested fix: the owner confirms `protected-path` and `irreversible` (`contract classify GH-581 --confirm <flag> --role owner`) and signs the protected-path gate (`blockers answer ... --flag protected-path`); the contract records the owed add-ons (deep review; rollback plan and sign-off) and notes that `protected-path` serializes the lane against other protected-path lanes (`queue.ts:1096`). If the owner declines, ticket AC3 cannot be delivered as planned and needs the owner's re-scoping.
2. [material|major] test_traceability — contract#proofs (PROOF-01, PROOF-02), DEC-05, PH-02-S01/S02
   Gap: both behavioural proofs run the static set through an injected recording runner, and PH-02-S01 runs it only "when ... a static-check runner seam is configured". Nothing exercises the production default runner (real spawn of the `GATE_STEP_TABLE` argv, cwd, remaining timeout, exit propagation, host-root redaction), the failing-file extraction from real check output, or the absent-seam case (fail-open). Ticket AC1 passes every gate even if the production runner spawns nothing or names the wrong file. Precedent: TC-COMPOSE-435, TC-HDA-012.
   Suggested remediation target: contract (proofs, work).
   Suggested fix: add a `requiredForMerge` proof whose test drives the production default runner with a real child (for example `process.execPath -e` printing a `path:line:col` token and exiting non-zero) asserting argv, cwd, remaining timeout, exit propagation, redaction and the extracted file; unit-test the extraction against recorded output of each default check; pin the absent-seam semantics (production always supplies the runner, or delivery completion fails closed).
3. [useful|minor] design — DEC-03 (budget and failure surface). The 120 000 ms total budget equals the ticket's "under two minutes on a loaded host" and is enforced as a non-retryable `verify.gates.failed`; nothing measures the set (here: 6.0 s and 1.0 s for the two admitted checks; lint and format unmeasured). The refusal reports one check and one file where `gate-run.ts:41,381` reports a 512-character redacted tail, and reuses `verify.gates.failed`, whose row reads "One or more merge gates did not pass ... re-run the gates"; two static findings means two refusals under one identity, and `pm.md:157` ends an attempt on the second "same identity" refusal. Fix: budget headroom or a retryable timeout; carry the redacted tail; route the refusal back to the coder in PH-04-S01.
4. [useful|minor] design — DEC-02, API-1 (`work.staticChecks`). The citation can weaken the ticket's four-check guarantee (PROOF-05's own example drops `lint` and naming; `typecheck` and `test-structure` are citable as "static"), and its relation to the command policy is unstated (VFACT-06; AC-04 validates against the table only). Fix: record whether a citation keeps or replaces the default four, and that citations resolve to tool-origin table vectors outside the cited-command policy.
5. [useful|minor] decision_capture — DEC-01. One boundary is gated while the ticket's title and scope say "every delivery phase" and "the end of a delivery step and phase"; plan-phase ends and the re-review after a `review_fix` remediation are unaddressed. Fix: record the interpretation as a decision or non-goal for the owner to confirm.
6. [useful|minor] plan_doc_update_coverage — goal.docs. `doc/planning/oss-tooling/milestones/m6/commands/workflow.md:65-67` says a passing guard makes `workflow next` "record exactly one completion"; the page is not listed. Fix: add it (and `commands/contract.md` if it documents `work` citations) to `goal.docs` and PH-04.
7. [useful|minor] ac_quality — AC-05. Compound and overlapping with AC-03; ticket AC4 maps only to PROOF-07 (`manual`, `requiredForMerge: false`, `expectedOnBase: unknown`), so the regression half is never an obligation, and the ticket-named pin suite `tests/behaviour/verify-gates-lifecycle.test.ts` is uncited. Also 36 PH-05 path entries pair `access: read` with `edit: modify`, and `tests/checks/contract-plugin-current.test.ts` is declared `write` though no step edits it. Fix: split AC-05, make the regression proof required, clean the path entries.
8. [useful|minor] process — tooling outside this change, recorded once, a ticket must be filed (none found open): `context bundle` returns only the section index (also recorded in GH-545's readiness review); its hash differs with tracker-token availability.
9. [useful|minor] process — tooling outside this change, recorded once, a ticket must be filed: `review finding add-batch` refused an 11-entry round with exit 2 `fallback.internal - the trailer line is 118 characters`; the `Findings:` trailer (`registry.ts:160`) is capped at 100 characters (`message.ts:141`), so one round commit carries at most 9 findings.

## Decision routing
- Finding 1: `needs_human_input` (owner-only flag confirmations and sign-off) and `change` (flags and add-ons in the contract). Pause Required: yes.
- Finding 5: owner confirmation of the boundary interpretation; default is the one boundary DEC-01 gates.
- Findings 2, 3, 4, 6, 7: `change` (contract revision by the author).
- Findings 8, 9: `process`; tickets must be filed.
- No decision needs a record under `doc/decisions/**`.

## Typed record status
- Attempt 1 (03:23:51Z), 11 entries: refused `fallback.internal - the trailer line is 118 characters`; nothing appended. The file was consolidated to 9 entries (trailer 98 characters).
- Attempts 2 and 3 (03:26:55Z, 03:27:10Z), 9 entries: refused `state.lock.busy; bound 8000; waited 8000 ms; attempts 21`. Retried once, as instructed; it repeated, so it is reported rather than bypassed.
- Read-only diagnostics through the typed surface: `jaiship state service status` -> `running=false` (offline file path, project root `/home/juliusz/.jaiship-state/projects/agentic-delivery-os-gh-288-2c548742`); `jaiship state fence status` -> live, holder `9e3cc3b4-...` at 03:28Z and `b4220112-...` at 03:29Z, so sibling lanes are cycling the fence (host contention).
- State left: `review finding list GH-581` -> 0 findings; `events.jsonl` unchanged (9 lines); no tracked working-tree change; HEAD `096281fc3`. Nothing of this round is committed.
- Next commands, in order, once the fence frees:
  1. `jaiship review finding add-batch GH-581 --round 1 --reader pre-code-reader --from-file doc/changes/2026-12/2026-12-19--GH-581--static-checks-at-phase-end/readiness-review/readiness-iter-1-findings.yaml`
  2. `jaiship review verdict GH-581 --reader pre-code-reader --round 1 --verdict fail`
  3. `jaiship workflow reopen GH-581 contract --reason RFIND-01`

## Gate result
NOT_READY. Two material findings block delivery: the contract's flags (owner input needed) and the unproven production path of the static set. Round 2 is earned by this round once it is recorded.

## Logs
`/tmp/opencode/gh-581-readiness/`: `full-log.md` (consolidated), `bundle2.json`, `section-*.txt`, `ticket.json`, `classify-plan-paths.txt`, `repro-commands.log`, `repro-surface-map.log`, `add-batch-{1,3,4}.txt`.
