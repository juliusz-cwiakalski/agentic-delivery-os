# Readiness Review Iteration 2

Verdict: READY
Work Item: GH-581
Date: 2026-12-19
Pause Required: no

> Typed record status: this round is read and judged, but **not yet recorded in the capsule**. Two
> `review finding add-batch` attempts were refused `state.lock.busy` (host contention; see "Typed
> record status"). The findings file is validated and in place, and the verdict was deliberately
> not written before the findings land. The next commands are listed at the end.

Scope: targeted re-review of the delta from contract revision 1 (bundle `sha256:8246b29d…`) to
revision 5 (bundle `sha256:df267e94…`), plus verification of RFIND-01..07. The delta changes an
interface (required fail-closed runner seam, restricted citation), the risk profile (two flags
confirmed) and the criteria (AC-06, AC-07), so every facet was re-evaluated.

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

Counts: 7 new findings: 0 material, 6 useful, 1 cosmetic. No facet carries a material finding.
Findings are numbered 10-16 below in the order of `readiness-iter-2-findings.yaml`; they allocate
`RFIND-10`..`RFIND-16` in that order when the batch lands.

## Artifact set read
- `jaiship context bundle GH-581 --for pre-code-reader --ref GH-581`: shape `phased`, flags
  `contract, thin-coverage, protected-path, irreversible`, state `pre_code_read`, revision 5,
  30 456 B, 75 lines; `ticket` not served (RFIND-08, accepted). The eight sections were fetched with
  `context get`; the `work` section is 45 994 B.
- The exact delta: `git show 6ce80d584:<contract>` against `git show HEAD:<contract>`, `diff -u`
  395 lines, 123 added and 102 removed (saved as `contract-rev1-rev5.diff`).
- Source ticket `gh issue view 581`: OPEN, labels `change, priority:medium`, milestone
  `M6: Efficient change delivery`; four acceptance criteria unchanged; two comments (ticket ready
  2026-12-17; CEO surface check 2026-12-19, "Dispatched under the owner's weekend full-speed
  instruction").
- `jaiship plan validate GH-581` -> `verdict=valid`, `artifact=yaml:chg-GH-581-contract.yaml`,
  `tier=full`. `jaiship lint change GH-581` -> `verdict=pass`, `shape.escalations: []`.
- `jaiship review rounds allowed GH-581 --reader pre-code-reader --round 2` -> allowed, ceiling 3.
- `jaiship brief change GH-581`: open items none; add-ons unmet by position only (`contract`: the
  pre-code reader, a consumer check; `thin-coverage`: characterization tests first;
  `protected-path`: a deep review; `irreversible`: a rollback plan).
- `events.jsonl` sequences 21-38: owner-gate answers (#21 `irreversible`, #30 `protected-path`),
  flag confirmation (#33), preflight reopen (#34) and pass at head `85edcbf59` (#35, #36).
- Source read only to verify facts and coverage: `gate-run.ts:41,140,144`, `core/src/index.ts:223-232`,
  `error-table.ts:755,766`, `gate-tier.ts:40,43,77-164`, `command-policy.ts:520-579`,
  `contract-document.ts:1116-1120`, `change-brief.ts:388-434,471-508`, `flag-proposal.ts:223`,
  `production.ts:1367-1369,4496-4547,12543`, `edge.ts:5472,7029-7030`, `cli/src/commands/review.ts:456-470`,
  `workflow-next-output.test.ts:118-181,258`, `workflow-legacy-facts.test.ts:636-661`,
  `content-inventory.test.ts:5342`, `verify-gates-lifecycle.test.ts` (15 tests),
  `dispatch-harness-default-spawn.test.ts:2-3,117`, `coder.md:99,213`, `pm.md:157,367`,
  `reviewer.md:325`, `ceo.md:36,54,71`, `doc/planning/oss-tooling/milestones/m6/commands/workflow.md:60-70`,
  `commands/contract.md:37,155-176`, `feature-command-policy.md:26,41`, `change-lifecycle.md:362-400`.

## Ticket reproduction (what was established)
Policy-admitted commands only; `pnpm lint`, `pnpm format:check`, `pnpm check` and whole-repository
`bun test` are off the merge-base allowlist and were not run. Host load 8.0-8.4 on 16 cores.

- Stale-token scan of revision 5: `120 000` and `120_000` survive only in VFACT-03
  (`FAST_TIER_STEP_CEILING_MS`); "seam is configured" only in the two fail-closed sentences
  (lines 25, 31). No sentence still calls the runner optional.
- VFACT-11 holds: `GATE_RUN_OUTPUT_TAIL_CHARS = 512` (`gate-run.ts:41`), `scrubGateRunOutputTail`
  (:140), `gateRunOutputTail` (:144), re-exported at `core/src/index.ts:223,230,232`;
  `verify.gates.failed` (`error-table.ts:755`, user, retryable false, not_landed) and
  `verify.gates.unavailable` (:766, platform, retryable false, not_landed) exist with no new row.
- VFACT-03, 06, 08, 12 hold at the quoted lines: the table's `typecheck`, `test-structure` and
  `test` vectors; `command-policy.ts` collecting `work.commands` (:526, :542), phase verify slots
  (:552), step verify slots (:562) and `proofs.obligations[].command` (:573-579) only; fifteen
  tests in the pin suite; `workflow.md:62-68` and `contract.md:171` (`work.impactAnswers`,
  `work.commands`).
- RFIND-01 with the real check: `bun test ./.local/dor-repro-r2/surface-map-r2.test.ts` -> 2 pass;
  stored flags are the four; `runSurfaceMapCheck` over the plan's 33 declared write paths returns
  `mapStatus: read`, `findings: []`. `jaiship contract classify GH-581 --paths <33 paths>` prints
  proposals only, no escalation input.
- Base-green at this revision: `workflow-next-output.test.ts` 7 pass (0.67 s);
  `verify-gates-lifecycle.test.ts` 15 pass (0.28 s); `workflow-legacy-facts.test.ts` 7 pass
  (7.23 s); `bun test --timeout 60000 tests/behaviour/workflow-guard-completion.test.ts` 14 pass
  (23.70 s); `agent-role-conformance.test.ts` 27 pass.
- RFIND-02 testability: `ProductionCompositionFacts.environment` is a required fact
  (`production.ts:1368`), so a PATH holding fake `pnpm`/`bun` is injectable; the gate-run spawn
  port calls the exec-file runner with `{ cwd, timeout }` (`production.ts:4537-4547`); TC-HDA-012
  already starts a synthetic executable on a controlled PATH. `WorkflowCommandRuntime` has one
  production construction site (`production.ts:12543-12579`; `edge.ts` only forwards
  `options.workflow`), so no second composer can meet the fail-closed refusal. That runtime
  carries `nowIso` only; `nowMs` (`production.ts:12535`) belongs to the step runtime, so the
  clock that PROOF-02 and PH-02-S02 assume is a seam PH-02-S01 does not name (finding 14e).
- Blast radius of the required seam: `grep -rl guardFacts tests` hits one file,
  `tests/behaviour/workflow-next-output.test.ts`, which no phase declares; the two declared
  suites reach the guard through the production composer.
- Could not check: the real duration of `pnpm lint` and `pnpm format:check` (unmeasured); the
  behaviour of the runner that is not written yet (PROOF-01, 02, 08 are base-red by design);
  whether PH-02 will export a helper (finding 10 clause c is conditional on that).

## Prior findings (RFIND-01..07), each verified against the ticket
1. RFIND-01 (material, flags): **addressed**. `flags.active` is `[contract, thin-coverage,
   protected-path, irreversible]` (contract line 356); the real surface-map check returns no
   finding over the plan's write paths; `lint change` reports `escalations: []`. The owner gates
   are signed: events #21 and #30 record the owner-role answers in the wording `ceo.md:54`
   prescribes ("CEO-agent approved under user-delegated autonomous authority"; `ceo.md:36,71`
   names the CEO the user's fully delegated executive), and `brief change` shows no open item and
   no unmet owner-signable add-on. The confirmation landed after contract complete, so preflight
   was reopened and re-passed at head `85edcbf59` (#34-#36). The ticket comment records the
   dispatch under the owner's standing instruction. Residual: the position add-ons are recorded
   nowhere (finding 12).
2. RFIND-02 (material, production path unproven): **addressed**. PROOF-01 and PROOF-02 now drive
   the production composer's default runner with real children (fake `pnpm`/`bun` first on the
   injected PATH, recording argv and cwd), asserting the stop at the first failing check, the exit,
   the `verify.gates.failed` refusal with check, file and redacted tail of at most 512 characters,
   the absent completion event and the fold staying in delivery; PROOF-02 adds the four ordered
   spawns, the remaining-budget arithmetic on an injected clock and exit/timeout propagation.
   PROOF-08 (new, TC-13, `requiredForMerge: true`) pins extraction over recorded real output of
   Biome lint, Biome format, depcruise and new-code-naming, the bounded redacted tail and the
   fail-closed absent seam (`verify.gates.unavailable`). The required seam and fail-closed
   semantics read the same in DEC-01, DEC-05, NG-03, API-2, AC-01, AC-02, AC-07, PH-02-S01,
   PH-02-S02 and the commands-and-release note. Every clause maps to an observable, and the
   `notProven` fields state the fake-child limit honestly. Note for the coder: PH-02-S01 does not
   name the clock seam that PROOF-02 and PH-02-S02 assume (finding 14e).
3. RFIND-03 (useful, budget and failure surface): **addressed as its fix asked**. The budget is
   180 000 ms with stated headroom (DEC-03, API-2, API-4, AC-02, PROOF-02, PH-01, PH-02); the
   refusal carries the 512-character redacted tail through the existing helpers (VFACT-11); the
   lifecycle guide routes the refusal back to the coder (DEC-03, DEC-04, PH-04-S01, PROOF-06).
   Residual, not re-raised: the identity is still reused and the set still stops at the first
   failure, so N failing checks mean N same-identity refusals; `pm.md:157` still binds a PM-driven
   flow after the second, while the coder, who runs `workflow next` after each phase commit
   (`coder.md:99`), has no such rule. The round-1 non-material reason stands.
4. RFIND-04 (useful, citation defined by shape): **addressed**. The citable set is the four cheap
   checks only; `typecheck`, `test-structure` and `test` are refused (DEC-02, API-1, AC-04,
   PROOF-04, PROOF-05, NG-02, PH-01). The replace semantics are recorded (DEC-02, NG-02). The
   policy relation is recorded and verified (DEC-02, API-1, VFACT-06; `command-policy.ts:520-579`),
   and PROOF-04 pins that a citing contract passes the authored-command policy. Residual: the
   command-policy spec page is not in the doc plan (finding 13).
5. RFIND-05 (useful, one boundary): **addressed**. DEC-01 records the exclusions, NG-06 states
   "one boundary only", OQ-02 puts the question to the owner with a default. Residual: the
   re-review sentence is inaccurate (finding 11).
6. RFIND-06 (useful, reference page): **addressed**. `goal.docs`, the PH-04 paths, PH-04-S02,
   PROOF-06, TC-06 and VFACT-12 carry `commands/workflow.md` and `commands/contract.md`.
7. RFIND-07 (useful, hygiene): **addressed**. AC-05 is docs-only; AC-06 carries ticket AC4;
   PROOF-07 is a required test proof over TC-12 (`tests/behaviour/verify-gates-lifecycle.test.ts`,
   reproduced green); PROOF-09 carries the aggregate gate; `cmd-verify-gates-lifecycle` is cited in
   PH-05-S01 and the phase verify. The 36 `access: read` entries and
   `tests/checks/contract-plugin-current.test.ts` are gone from PH-05; the pins are answered
   through the typed `work.impactAnswers` (33 entries; `contract.md:171`), and the impact hook
   passes in lint and preflight. Residues are cosmetic (finding 14).
8. RFIND-08, RFIND-09: accepted by the PM; not re-read.

## Facet evidence
- spec_completeness: ticket AC1 -> AC-01, AC-07 (PROOF-01, PROOF-08); AC2 -> AC-02 (PROOF-02); AC3
  -> AC-03 (PROOF-03); AC4 -> AC-06 (PROOF-07, PROOF-09); "Not to do" -> NG-01; compatibility
  line -> AC-04.
- ac_quality: seven given-when-then criteria with named observables; useful only: finding 14(a).
- plan_coverage: AC-01..07 each carried by at least one phase (PH-05 lists all seven); useful
  only: finding 10 (two suites the plan turns red are outside its paths or verify).
- test_traceability: AC-01 -> PROOF-01; AC-02 -> PROOF-02; AC-03 -> PROOF-03; AC-04 -> PROOF-04,
  PROOF-05; AC-05 -> PROOF-06; AC-06 -> PROOF-07, PROOF-09; AC-07 -> PROOF-08; all 13 TC paths
  exist.
- cross_artifact_consistency: goal, scope, API, NG, AC, VFACT, DEC, OQ, proofs, work and notes
  agree on the required seam, the 180 000 ms budget, the 512-character tail, the restricted
  citation and the fail-closed code; useful only: finding 11 (one sentence about re-review).
- decision_capture: DEC-01..05 and OQ-01, OQ-02 sit in the contract; useful only: finding 12 (the
  rollback the `irreversible` flag owes).
- system_spec_consistency: no contradiction with `doc/spec/**`; VFACT-01..12 hold; useful only:
  finding 13 (the command-policy page will not state the exemption).
- plan_doc_update_coverage: `goal.docs` lists the lifecycle guide, five spec pages and the two m6
  reference pages; useful only: finding 13.
- plan_code_area_coverage: every phase lists paths and step-level paths; useful only: finding 10.
- dod_defined: criteria and nine proofs give a testable DoD; eight are required, the aggregate
  gate proof rides the gates state.

## Findings
10. [useful|major] plan_code_area_coverage — contract#work PH-02 (line 173), PH-02-S02, `cmd-workflow`
    Gap: the required fail-closed seam widens the blast radius beyond what PH-02 declares and
    verifies. `tests/behaviour/workflow-next-output.test.ts` completes delivery through a
    hand-built runtime (`writingRuntimeOf`, line 144; test at line 258) and is declared by no
    phase; `tests/behaviour/workflow-legacy-facts.test.ts` is declared but run by no cited
    command (`cmd-workflow` runs `workflow-guard-completion` only); `content-inventory.test.ts`
    pins per-file executable exports (line 5342) and is outside PH-02's paths and verify. Evidence:
    the greps and the five base-green runs above. The break surfaces at the `ts-aggregate` gate
    after the review round, and the coder may not edit an undeclared path without
    `contract path-sync` (`coder.md:213`).
    Suggested remediation target: contract (work)
    Suggested fix: add `tests/behaviour/workflow-next-output.test.ts` to PH-02's paths and
    PH-02-S02's action, and cite verify commands that run both behaviour suites.
    Non-material because an in-lane route exists (`contract path-sync --role coder`; the fixer
    loop); the cost is late loops, not a stall.
11. [useful|minor] cross_artifact_consistency — contract#NG-06 (line 40), DEC-01 (line 76), OQ-02 (line 89)
    Gap: they state that the re-review after a `review_fix` remediation runs no static set. A code,
    coverage, security, data or environment finding returns the change to `delivery`
    (`reviewer.md:325`; `pm.md:367`), and the delivery completion that follows passes the new gate
    again. Evidence: the two lines read. The owner is asked in OQ-02 to confirm a boundary that is
    described inaccurately.
    Suggested remediation target: contract (decisions, non-goals)
    Suggested fix: narrow the sentence to fixes that never reopen `delivery`.
    Non-material because the inaccuracy errs toward more checking and nothing reads the sentence.
12. [useful|minor] decision_capture — contract#flags.active (line 356) against `change-brief.ts:404,415`
    Gap: the confirmed flags owe "a rollback plan" (due by delivery) and "a deep review" (due by
    review); `brief change` lists both unmet and the contract records neither. `work` is a closed
    object (`contract-document.ts:1120`; VFACT-07), so a revert strands every contract that cites
    `work.staticChecks`. Evidence: `brief change GH-581`; a token scan of the contract (no
    rollback, deep-review or sign-off statement).
    Suggested remediation target: contract (a decision or non-goal)
    Suggested fix: record the rollback as a code revert plus stripping the field from citing
    contracts (none exists at delivery), and name where the deep review runs.
    Non-material because no stored contract cites the field and both add-ons are met by position.
13. [useful|minor] plan_doc_update_coverage — contract#goal.docs and `work.impactAnswers`
    Gap: `doc/spec/features/feature-command-policy.md` is answered as a pin the change "leaves
    unchanged" and is absent from `goal.docs` and PH-04, while DEC-02, API-1 and NG-02 put
    `work.staticChecks` outside that policy; the spec opens with "The tool runs a command only when
    a change's contract, or a ticket, cites it and the policy allows it" (line 26) and carries the
    KPI "Cited commands run outside the policy: 0" (line 41). Evidence: the lines read.
    Suggested remediation target: contract (goal.docs, work)
    Suggested fix: add the page with one sentence stating the gate-table exemption.
    Non-material because `command-policy.ts:520-579` does not collect the field and PROOF-04 pins it.
14. [cosmetic|nit] ac_quality — contract#AC-07 (line 48), `deliveryRequest.description` (line 10), PH-05 (line 276)
    Gap: AC-07 is a new compound criterion of the class RFIND-07(a) split out; the PR description's
    Verification list omits the newly cited `tests/behaviour/verify-gates-lifecycle.test.ts`; PH-05
    and PH-05-S01 still declare four test files as writable though PH-05 edits nothing; `lint
    change` measures a criterion at 81 words (guide 40) and one note at 230 words (guide 120);
    PH-02-S01 lists the runner's seams without a clock while PROOF-02 and PH-02-S02 assume an
    injected clock and the workflow runtime carries `nowIso` only (`production.ts:12543-12579`).
    Suggested remediation target: contract
    Suggested fix: split AC-07, complete the Verification list, drop the writable entries, name
    the clock seam in PH-02-S01.
15. [useful|minor] process — tooling outside this change, recorded once, a ticket must be filed
    (none found open): `jaiship contract classify GH-581` without `--paths` proposes
    `first-of-a-kind --role pm` for the change's own contract file (`flag-proposal.ts:223`), a
    surface no delivered change can have declared.
16. [useful|minor] process — tooling outside this change, recorded once, a ticket must be filed
    (none found open): `review finding add-batch` is implemented (`review.ts:456-470`) and is the
    prompts' default for a round, but `jaiship review --help` prints no add-batch line and
    `doc/planning/oss-tooling/milestones/m6/commands/review.md` does not mention it.

## Decision routing
- Findings 10, 11, 12, 13, 14: `change` (a bounded contract revision by the author). None blocks;
  finding 10 is worth landing before delivery because it is the only one with a certain cost.
- Findings 15, 16: `process`; tickets must be filed.
- No `needs_human_input`: the owner gates are signed under the delegated authority `ceo.md`
  records, and OQ-02 keeps its default.
- No decision needs a record under `doc/decisions/**`.

## Typed record status
- Attempt 1 (04:48:59Z) and attempt 2 (04:49:18Z), 7 entries: refused `state.lock.busy; bound
  8000; waited 8000 ms; attempts 21` (8001 ms on the retry). Retried once, as instructed; it
  repeated, so it is reported rather than bypassed.
- Read-only diagnostics through the typed surface: `jaiship state service status` ->
  `running=false`; `jaiship state fence status` -> live, holder `b3c008df-120a-482f-831b-834f1b9faad7`
  at 04:49:48Z, so a sibling lane is cycling the fence (host contention).
- State left: `review finding list GH-581` -> 9 findings (RFIND-01..07 open, 08 and 09 accepted);
  HEAD `369b55f0d`; no commit of this round.
- Working tree: `events.jsonl` carries one uncommitted line, sequence 39, a `change.lint.v1`
  `gate.outcome` (pass) at head `369b55f0d` that the `verify` writer appended when this reader ran
  `jaiship lint change GH-581`; the command is a capsule write, not a pure read. It is truthful and
  rides the next typed commit. This folder and the findings file are untracked, as in round 1.
- Next commands, in order, once the fence frees:
  1. `jaiship review finding add-batch GH-581 --round 2 --reader pre-code-reader --from-file doc/changes/2026-12/2026-12-19--GH-581--static-checks-at-phase-end/readiness-review/readiness-iter-2-findings.yaml`
  2. `jaiship review verdict GH-581 --reader pre-code-reader --round 2 --verdict pass`
  3. `jaiship workflow next GH-581`

## Gate result
READY. Both material findings are addressed on evidence read or run, and no new finding is
material. The typed verdict is pending the two commands above; until they land the capsule still
shows RFIND-01..07 open.

## Logs
`/tmp/opencode/gh-581-readiness-r2/`: `full-log.md` (consolidated), `contract-rev1.yaml`,
`contract-rev5.yaml`, `contract-rev1-rev5.diff`, `section-*.txt`, `ticket.json`,
`classify-plan-paths.txt`, `lint-change.json`, `repro-surface-map-r2.log`,
`add-batch-{1,2}.txt`. Scratch reproduction (git-ignored):
`<changeFolder>/.local/dor-repro-r2/surface-map-r2.test.ts`.
