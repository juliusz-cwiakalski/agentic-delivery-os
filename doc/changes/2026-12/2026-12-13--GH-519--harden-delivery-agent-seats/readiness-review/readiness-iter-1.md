# Readiness Review Iteration 1

Verdict: NOT_READY
Work Item: GH-519
Date: 2026-12-13
Pause Required: no

## Reproduction

Base read at `5814453f6` (HEAD `80d9db731`; the branch diff vs base is the change folder only). The source ticket was read with `gh issue view 519` because the bundle served no `ticket` section (`context get --section ticket` refuses `change.schema.invalid`).

Established:

- `.opencode/agents/pm.md` carries the one `permissions` list and no `edit` action, so the harness default allows a PM edit on any path (VFACT-01).
- `pm.md:339`, `:428` and `:456` invoke `./scripts/lint-commit-range.sh --base <base>`, while `pm.md:82-83` deny `scripts/*` and `./scripts/*` wholesale (VFACT-02).
- `.opencode/agents/runner.md:46,62-63,81-99,114` still declare `run_mode` foreground|background, the `.pid` artifact, log-tail and kill follow-ups (VFACT-05).
- `.opencode/agents/committer.md` is already a thin `jaiship commit` executor and the role-conformance suite pins its phrases (VFACT-06).
- `bun test tests/checks/contract-plugin-current.test.ts` -> 11 pass, 0 fail on the base tree, and `git status --short` is unchanged after the run; TC-06 is green on base.
- `bun run scripts/checks/changeset-precheck.ts` -> `satisfied: documentation-only, 4 changed path(s); no changeset required`, exit 0 on the base tree.
- `bun test tests/checks/pm-seat-permissions.test.ts tests/checks/agent-declaration-surface.test.ts tests/checks/agent-role-conformance.test.ts` -> 43 pass, 0 fail.
- `jaiship plan validate GH-519` -> valid, `readyForDevelopment=true`; `jaiship review rounds allowed GH-519 --reader pre-code-reader --round 1` -> allowed (round 1).

Not established: a live harness session's resolved edit verdict on a creative path form (the repository model is the oracle; shell/path containment is the #468 residual), and the owner signature on the two owner flags (a merge-time owner gate, not a DoR input).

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

## Findings

1. [material|major] test_traceability - `chg-GH-519-contract.yaml`#proofs PROOF-05 / AC-05
   Gap: PROOF-05 declares `expectedOnBase: green` and cites only TC-06 (`tests/checks/contract-plugin-current.test.ts`). TC-06 passes on the base tree (ran: 11 pass; `git status` unchanged), and its predicate omits the criterion's "one minor changeset sits under `.changeset/`" and the prompt/V1/help/changeset scan clauses; the live precheck also passes on base ("documentation-only, 4 changed path(s)"). A criterion whose only proof cannot fail on the base leaves the regenerated-plugin and one-changeset requirement unproven.
   Suggested remediation target: contract
   Suggested fix: extend TC-06 (or add a proof) to assert the regenerated `.ados-claude/agents/{pm,runner,committer}.md` carry the hardened content (fails on base) and that the changeset file exists with its five fixed-package entries; cite the live scans.

2. [material|major] cross_artifact_consistency - `chg-GH-519-contract.yaml`#work PH-01-S01/PH-01-S02 vs DEC-06
   Gap: DEC-06 says "the coder's steps are the golden, tests, plugin, changeset and docs", but PH-01's steps are the definition authoring: S01 "Dispatch the definitions author @toolsmith to author pm.md, runner.md and committer.md" and S02 "Reword the pm definition's wait rule". The PM prompt (`pm.md:396`) says a phase whose goal is authoring definitions "is dispatched to `@toolsmith` before the coder is invoked for it; the coder then runs the phase's mechanical steps ... and no step of a phase edits a definition", and the coder's role rule (`coder.md:63,70`, `non_goals`) forbids authoring or editing a definition and does not list `@toolsmith` in its delegation set. The phase has no `executor` (the closed enum has no toolsmith), so the plan routes a role-forbidden action through the coder and delivery stalls or breaches a role rule.
   Suggested remediation target: contract
   Suggested fix: state the PM's pre-phase `@toolsmith` dispatch outside the phase steps and make PH-01's coder steps the mechanical ones (golden/tests/plugin/changeset), or restate the phase goal and steps so no step edits a definition.

3. [useful|minor] plan_code_area_coverage - `chg-GH-519-contract.yaml`#work PH-02-S01 / TC-03
   Gap: PH-02-S01 says to extend the "seat permission, containment and declaration assertions", and PROOF-01/TC-03 cite `tests/checks/agent-declaration-surface.test.ts`, but PH-02's `paths` omit that file. A coder extending it would write an undeclared path while the phase's declared scope is authoritative.
   Non-material reason: the existing generic recompute/validate assertions already satisfy TC-03 and the file need not change; it becomes material only if the phase actually extends the declaration suite.
   Suggested remediation target: contract
   Suggested fix: add `tests/checks/agent-declaration-surface.test.ts` to PH-02's paths, or drop the "declaration assertions" wording.

4. [useful|minor] ac_quality - `chg-GH-519-contract.yaml`#criteria AC-03 / PROOF-03
   Gap: AC-03 and PROOF-03 name the forbidden tokens (`run_mode`, "background mode", `.pid`, log-tail, kill) and "one foreground blocking call", but do not pin the scan's literal set or the repository's negated-sentence exemption (the mechanism `scripts/checks/prompt-conformance.ts` uses), and the runner's `Status: RUNNING` plus `null`-if-running fields sit outside the listed tokens.
   Non-material reason: the token list is testable and the coder can reuse the prompt-conformance negation scanner; it becomes material if the delivered runner keeps a running/background report path.
   Suggested remediation target: contract
   Suggested fix: pin the scan as a negated-sentence-aware literal set that includes the `RUNNING` status and the null-if-running fields.

5. [useful|nit] spec_completeness - bundle `ticket` section
   Gap: the bundle reports `ticket — the tracker read was not supplied` and `context get --section ticket` refuses `change.schema.invalid`, so the contract carries no ticket record; ticket coverage is auditable only against the live tracker (`gh issue view 519`).
   Suggested remediation target: contract
   Suggested fix: supply the tracker read at contract time so the ticket section is served and the coverage is auditable from the contract.

## Verdict

Two material findings stand (RFIND-01, RFIND-02); the DoR gate is not satisfied. Reopen `contract` with `jaiship workflow reopen GH-519 contract --reason RFIND-01` (and RFIND-02), revise the contract, and request the earned round through `jaiship review rounds allowed`.
