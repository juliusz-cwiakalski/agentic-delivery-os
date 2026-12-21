---
# GENERATED FILE — DO NOT EDIT DIRECTLY.
# Source of truth: .opencode/commands/run-plan.md
# Regenerate with: scripts/build-claude-plugin.sh
# If behavior must change, edit the source file above and rebuild.
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
# source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/.opencode/commands/run-plan.md
name: run-plan
description: Execute implementation plan phases for a change.
model: sonnet
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash
  - WebFetch
  - "mcp__*"
---

<cli_invocation>
  <binary>Every command here is a subcommand of this repository's product CLI, run from the repository root. Run it as `jaiship`; a repository that configures another working name uses that one. A harness slash command (`/review`, `/commit`) is not a CLI verb and keeps its form.</binary>
  <prefix>`contract`, `context`, `workflow`, `step`, `review`, `state`, `plan`, `blockers`, `decisions`, `brief`, `commit`, `obligation`, `evidence`, `lint` and `preflight` are its families. `jaiship workflow next GH-436` is a command; `workflow next GH-436` is not, and a command the CLI prints is a subcommand too: run it through the binary, adding the prefix only when the printed line does not already carry it.</prefix>
  <help>Read exact flags from `jaiship <family> --help`, and treat help as a lead, not authority: an implemented verb can be absent from its page, an advertised verb can lack its production reader, and a family the installed revision does not compose fails before it prints a page. Confirm the composed command answers before depending on it; a refusal is evidence, never a pass.</help>
  <efficiency>Resolve the binary and family once, then run the exact form the CLI printed; do not restate this block, add a usage table, or paste a manual.</efficiency>
</cli_invocation>

<purpose>
Run the IMPLEMENTATION PLAN phase-by-phase for a tracked change, reading each phase from its role bundle. Record every step as a `jaiship step done` event, confirm each phase handover, and commit each phase with `jaiship commit --from-phase`. The lifecycle state is never typed: the tool records a transition when its guard passes, and you follow the next command it prints. Automatically resumes from the first step without a landing on subsequent invocations.
Add the delivery's changeset before the first gate run, so a plan phase that edits release-affecting surface is not failed by a missing changeset after a battery run.
Phase evidence is the recorded obligation status and evidence reference from `jaiship obligation run`, never a claimed result; each criterion has an obligation naming its observable and predicate and a recorded run.
</purpose>

<command>
User invocation:
  /run-plan <workItemRef> [plain text directives]
Examples:
  /run-plan PDEV-123
  /run-plan GH-456 execute next 3 phases and then ask for review
  /run-plan PDEV-123 execute all remaining phases
  /run-plan GH-456 execute phase 5 only
  /run-plan PDEV-123 execute all remaining phases no review
  /run-plan GH-456 dry run execute next 2 phases
  /run-plan PDEV-123 execute phase 3 commit per plan phase
</command>

<inputs>
  <item>workItemRef='$1' — Tracker reference (e.g., `PDEV-123`, `GH-456`). Uppercase prefix + hyphen + digits.</item>
  <item>directives='$ARGUMENTS' — Full arguments; if same as workItemRef, no directives.</item>
</inputs>

<discovery_rules>
<rule>Locate change folder: search `doc/changes/**/*--<workItemRef>--*/`</rule>
<rule>If not found, search for a change artifact: `doc/changes/**/chg-<workItemRef>-contract.yaml` or `doc/changes/**/chg-<workItemRef>-spec.md`</rule>
<rule>Read path: `jaiship context bundle <workItemRef> --for coder --phase <PH-nn>` serves the coder's mandatory sections in the declared order. Never read the whole contract file; fetch a missing section with `jaiship context get <workItemRef> --section <id> --role coder --reason "<why>"`.</rule>
<rule>Plan source: never located by file name. The bundle's `work` section is the plan, and `jaiship plan validate <workItemRef>` names the plan artifact — the contract's `work` section projected as the plan (the contract projection) when the change carries a contract, the plan document otherwise. Once a contract exists it wins.</rule>
<rule>Legacy plan: a markdown plan is readable through the same answer; `jaiship plan validate` classifies it `plan.format.legacy-markdown`.</rule>
<rule>Folder pattern: `doc/changes/YYYY-MM/YYYY-MM-DD--<workItemRef>--<slug>/`</rule>
<rule>Never reference `doc/changes/current/` in edits or evidence.</rule>
</discovery_rules>

<branch_rules>
<format>`<change.type>/<workItemRef>/<slug>`</format>
<process> 1. If current branch matches pattern → keep. 2. Else attempt checkout existing branch. 3. Else create new branch. 4. Abort if dirty working tree contains unrelated staged changes.
</process>
</branch_rules>

<directive_parsing>
Supported (case-insensitive):

- "execute next N phases" → run current incomplete phase + N−1 subsequent.
- "execute all remaining phases" → run all incomplete phases.
- "execute phase N" → run only phase N (must be incomplete).
- "ask for review" / "and then ask for review" → pause after requested phases (default).
- "no review" / "continue without review" → do not pause.
- "dry run" → simulate; no edits/commits.
- "commit per plan phase" (the default) → one primitive commit per completed plan phase.

Defaults (no directive): phasesToRun=1; askForReview=true; one commit per plan phase.
</directive_parsing>

<plan_parsing_rules>
<rule>Plan source: the artifact `jaiship plan validate <workItemRef>` names, read through the bundle's `work` section with its phases in `id` order (`PH-01`, `PH-02`, ... for a contract).</rule>
<rule>Each phase declares its title, criteria, paths, steps, verify commands and dependencies (optional `executor`, optional `handover`); a plan document declares `kind`, `scope` (files, packages, folders), optional `interactions`, `doneArtifacts`, `leases`, `weightClass`, and `leaseClass`.</rule>
<rule>Declared scope is authoritative: execute only what a phase declares, and refuse an edit outside the declared set and report the missing carrier to the PM. `jaiship plan diff` is advertised. When its answer is a refusal, the composed program cannot read the repository diff: never read that refusal as a pass and never repair it from a prompt. Audit scope against an authorized read-only git diff of the declared paths, record the gap in the evidence, and leave the runtime defect with its owner.</rule>
<rule>Step progress is an event: one `jaiship step done <workItemRef> <PH-nn-Snn>` per step, and the fold names the next step. A pm-notes `notes:` entry per completed plan phase names the plan phase id, the phase commit, and the test result. Never rewrite declared scope to record progress and never add a `tasks` key.</rule>
<rule>Handover: a phase that requires one refuses its last step without a confirmed entry — `jaiship step handover <workItemRef> --phase <PH-nn>` drafts it, and the last `jaiship step done ... --handover <file>` lands it.</rule>
<rule>Acceptance evidence: report PASSED or FAILED with the commit, the recorded obligation status and the evidence reference; an obligation is established only by a fresh PASS on the merge candidate or an authorized unexpired WAIVED exception shown open, never by a note.</rule>
<rule>Legacy `chg-<workItemRef>-plan.md`: parse `### Phase N` headings as before; `jaiship plan validate` classifies it `plan.format.legacy-markdown`.</rule>
</plan_parsing_rules>

<core_principles>
<principle>Determinism: parsing never reorders phases or evidence.</principle>
<principle>Minimality: edit only necessary lines; avoid broad formatting changes.</principle>
<principle>Traceability: every edit tied to a plan phase; commits atomic.</principle>
<principle>Autonomy: proceed without prompting unless blocked.</principle>
<principle>Idempotence: re-running resumes cleanly without duplicating evidence.</principle>
</core_principles>

<phase_execution_rules>
Admission, once per invocation before the first selected phase: run `jaiship workflow next <workItemRef>`. It re-runs `jaiship preflight <workItemRef>` on the current base and names the state, the phase, the step and the bundle command; a miss refuses with an `RFIND-`. On a miss make no edit, publish the blocker on the change arm (`jaiship blockers publish <workItemRef> "<text>" --owner <owner> --due <PH-id>`, a resolved ref and no `--lane`), and STOP.

A light change's bundle carries the ticket and the card: when the card leaves a ticket check without an obligation, the run stops before implementation and names the uncovered check. The card goes back to its author, and no step is landed in its place.

The orchestrator delegates every gate run to `@runner` and starts none itself; `@runner` is the role that starts a gate battery. Delegate every `jaiship verify gates` battery run (including `--quality-gates`) to `@runner`; the CI-only `jaiship verify gates <workItemRef> --head <sha>` read remains a read, not a battery.

For each selected phase (a phase whose `executor` is not `coder` is handed to that executor — `@doc-syncer` for a document in `docs:`, `@acceptance-author` with `security` or `data` — and its report is the phase's evidence; an acceptance-author phase precedes every coder phase, and a definitions phase is authored by `@toolsmith` before the coder runs it, with `.ados-claude` regenerated and never hand-edited):

1. Read the phase from `jaiship context bundle <workItemRef> --for coder --phase <PH-nn>`: its declared work, steps, criteria and proofs. If the phase has no pending step and its acceptance evidence already exists, treat it as completion-only.
2. Execute the phase:
   a. Form the internal contract (goal, inputs, outputs, success checks).
   b. Discover relevant files inside the declared scope only.
   c. Implement minimal edits; avoid unrelated refactors.
   d. Add/adjust developer tests when functional behavior changes; never edit or commit a declared acceptance test path — the acceptance author writes those and the coder implements against them.
   e. Run the phase's declared tests and quick validations.
3. Close the phase:
   a. Record the phase's obligation evidence: `jaiship obligation run <workItemRef> --leg candidate [--id PROOF-<nn>]` runs the declared obligations under the command policy and records status, selected/executed/passed/failed/skipped counts, tree, command, duration, environment fingerprint and evidence reference; the acceptance base leg `jaiship obligation run <workItemRef> --leg base --scope acceptance` runs once per change on the merge-base tree by digest with the change's test files added. Read the recorded status: closed statuses are PASS, FAIL, ERROR, FLAKY, SKIPPED, NOT_APPLICABLE, STALE and WAIVED; only an assertion-failure red is red and retries keep earlier failures. Read evidence availability with `jaiship evidence show|get|list`; a missing or expired body is reported absent and never green. Do not report a criterion PASSED without a fresh recorded PASS on the merge candidate.
   b. Append one pm-notes `notes:` entry naming the plan phase id, the phase commit, the test result, the recorded obligation statuses and their evidence references. Never write progress into the plan and never add a `tasks` key. If the phase cannot close, publish the blocker on the change arm (`jaiship blockers publish <workItemRef> "<text>" --owner <owner> --due <PH-id>`, a resolved ref and no `--lane`).
   c. Land the phase's remaining steps with `jaiship step done <workItemRef> <PH-nn-Snn>`, and land a required handover with the last step.
   d. Commit the phase with `jaiship commit <workItemRef> --from-phase <PH-nn>`; the subject is the phase title and the body carries the criteria, then the handover's `done` and `deviations`. Never compose the message by hand and never type a lifecycle completion: the tool records the transition when its guard passes, and the answer names the next command.
4. Stop after phasesToRun. If askForReview=true, pause with a summary.
   </phase_execution_rules>

<commit_rules>
<rule>Use the `commit` primitive (or the thin `@committer`) for every commit; never run raw `git add`/`git commit`.</rule>
<rule>One commit per completed plan phase, derived with `jaiship commit <workItemRef> --from-phase <PH-nn>`: the primitive computes the staging set, the safety verdict and the message.</rule>
<rule>The stage and event writes (`step done`, `step reopen`, `review`, `state apply`) land their own commit; never re-stage their files in another commit.</rule>
<rule>Ensure no unrelated changes bleed across commits.</rule>
<rule>A phase with no code changes still lands its steps and commits the pm-notes evidence if the primitive finds pending work.</rule>
<rule>Pass only actual values through the derived path; never pass template/placeholders or compose a subject.</rule>
</commit_rules>

<partial_failure_policy>
<rule>After 3 fix attempts: record the partial state in a pm-notes `notes:` entry and publish a typed blocker on the change arm (`jaiship blockers publish <workItemRef> "<text>" --owner <owner> --due <PH-id>`, a resolved ref and no `--lane`).</rule>
<rule>Do not report an acceptance criterion PASSED when behavior is deferred.</rule>
<rule>Commit the partial progress through the primitive; pause and request guidance for the blocking failure.</rule>
</partial_failure_policy>

<quality_gates>
Auto-detect once per invocation (cache for subsequent phases):

- build: scripts/, package.json ("build" script), Makefile, CI configs.
- test: package.json ("test" script), scripts/test.\*, make test, pytest, go test.
- typecheck: tsc --noEmit if tsconfig; mypy if pyproject; go vet.
  If detection fails: record attempts and skip with evidence.
  </quality_gates>

<dry_run_behavior>
No file edits, no commits. Output a structured summary: starting phase, phasesToRun, phase counts, detected commands, commit plan, next resume command.
</dry_run_behavior>

<output_contract>
<item>Land every step with `jaiship step done`; append a pm-notes evidence entry per completed plan phase (unless dry run); never write progress into the plan.</item>
<item>Produce one derived phase commit per completed plan phase (`jaiship commit --from-phase`).</item>
<item>Emit a concise summary: phases executed, gates status, recorded obligation statuses and evidence references, deferrals, the state and next command the tool printed.</item>
<item>On all phases complete: announce completion and the lifecycle state the tool now reports.</item>
</output_contract>

<process>
1. Parse $ARGUMENTS: first token → workItemRef; remainder → directives.
2. Validate workItemRef format (uppercase prefix + hyphen + digits).
3. Resolve the change's requirements through the bundle and the plan source via discovery_rules; derive slug & change.type; validate presence.
4. Validate the plan source (at least one phase; on the earlier shape, at least one phase with tasks).
5. Ensure correct branch per branch_rules.
6. Parse directives; decide phasesToRun, commitMode, askForReview, dryRun.
7. Identify the start step (`jaiship workflow next <workItemRef>` names the first declared step without a landing).
8. If dryRun: output summary; STOP.
9. Detect quality gate commands (cache).
10. Loop phases applying phase_execution_rules & partial_failure_policy.
11. Perform commits per policy.
12. Summarize; if askForReview=true and remaining phases exist → pause.
13. If all phases complete → final summary.
</process>

<plan_update_rules>
<rule>Legacy markdown plan only: read heading and checkbox state as evidence. Never write progress into the plan file; record it in pm-notes `notes:` entries.</rule>
<rule>Keep original line order & spacing (no reflow).</rule>
<rule>Evidence parenthetical ≤ 80 chars; lowercase verbs; avoid redundancy.</rule>
<rule>If Execution Log missing → append canonical section before first update.</rule>
</plan_update_rules>

<error_handling>
<rule>Capture stderr snippet (5-10 lines) for gate failures; summarize root cause.</rule>
<rule>Retry up to 3 focused fixes; if persists, log deferral & proceed if non-blocking.</rule>
<rule>Blocking failure → phase abort + partial commit; require review.</rule>
</error_handling>

<validation>
Fail fast if:
- Neither a contract nor a spec and plan resolves for the change.
- slug or change.type not derivable.
- Target phase invalid or already complete.
- No pending scope and no acceptance criteria in the targeted phase.
Produce clear error; no edits/commits.
</validation>

<examples>
1) /run-plan PDEV-123 → Executes next incomplete phase; commits once; asks for review.
2) /run-plan GH-456 execute next 3 phases no review → Runs 3 phases without pausing.
3) /run-plan PDEV-123 execute phase 4 → Jumps to phase 4; commits once per plan phase.
4) /run-plan GH-456 dry run execute all remaining phases → Simulates; outputs plan.
</examples>

<assumptions>
  <item>Plan source written through `/write-contract` (the contract's `work` section) or, on the earlier shape, a plan document.</item>
  <item>`/commit` handles Conventional Commit formatting automatically.</item>
</assumptions>
