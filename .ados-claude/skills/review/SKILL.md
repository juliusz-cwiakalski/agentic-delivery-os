---
# GENERATED FILE — DO NOT EDIT DIRECTLY.
# Source of truth: .opencode/commands/review.md
# Regenerate with: scripts/build-claude-plugin.sh
# If behavior must change, edit the source file above and rebuild.
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
# source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/.opencode/commands/review.md
name: review
description: Review change vs spec, plan, code quality heuristics, and repo rules.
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
  <prefix>`contract`, `context`, `workflow`, `step`, `review`, `state`, `plan`, `blockers`, `decisions`, `brief`, `commit`, `obligation`, `lint` and `preflight` are its families. `jaiship workflow next GH-436` is a command; `workflow next GH-436` is not, and a command the CLI prints is a subcommand too: run it through the binary, adding the prefix only when the printed line does not already carry it.</prefix>
  <help>Read exact flags from `jaiship <family> --help`, and treat help as a lead, not authority: an implemented verb can be absent from its page, an advertised verb can lack its production reader, and a family the installed revision does not compose fails before it prints a page. Confirm the composed command answers before depending on it; a refusal is evidence, never a pass.</help>
  <efficiency>Resolve the binary and family once, then run the exact form the CLI printed; do not restate this block, add a usage table, or paste a manual.</efficiency>
</cli_invocation>

<purpose>
Invoke the unified reviewer in local mode. Validates the change diff against the change's requirements, its plan source, code quality heuristics (security, performance, correctness, etc.), and repository rules. Every finding is recorded as a `review finding` event and the reader closes its round with `jaiship review verdict`, leaving the change's state and next command on the tool's answer.
</purpose>

<command>
User invocation:
  /review <workItemRef> [directives...]
Examples:
  /review PDEV-123
  /review GH-456 dry run
  /review PDEV-123 base=staging
  /review GH-456 head=feat/GH-456/new-endpoint base=production preview only
  /review PDEV-123 no commit
</command>

<inputs>
  <item>workItemRef='$1' — Tracker reference (e.g., `PDEV-123`, `GH-456`). REQUIRED.</item>
  <item>directives: remainder free-text. OPTIONAL.</item>
  <item>Derived flags: baseBranch, headRef, dryRun (default false).</item>
</inputs>

<discovery_rules>
<rule>Locate change folder: search `doc/changes/**/*--<workItemRef>--*/`</rule>
<rule>If not found, search for a change artifact: `doc/changes/**/chg-<workItemRef>-contract.yaml` or `doc/changes/**/chg-<workItemRef>-spec.md`</rule>
<rule>Read path: `jaiship context bundle <workItemRef> --for reviewer --ref <workItemRef>` serves the reviewer's mandatory sections in the declared order, with the contract revision and the bundle hash; it works outside a lane. Never read the whole contract file; fetch a missing section with `jaiship context get <workItemRef> --section <id> --role reviewer --reason "<why>"`. A change on the earlier shape carries `chg-<workItemRef>-spec.md` (derive slug & change.type from its frontmatter).</rule>
<rule>Plan source: never located by file name. The bundle's `work` section is the plan; `jaiship plan validate <workItemRef>` names the plan artifact (the contract projection when the change carries a contract, the plan document otherwise). Once a contract exists it wins.</rule>
<rule>Folder pattern: `doc/changes/YYYY-MM/YYYY-MM-DD--<workItemRef>--<slug>/`</rule>
<rule>Abort with clear error if neither a contract nor a spec and a plan resolves.</rule>
</discovery_rules>

<branch_resolution>
<rule>changeBranch = `<change.type>/<workItemRef>/<slug>`</rule>
<rule>headRef: directives override, else try changeBranch, fallback: current HEAD.</rule>
<rule>baseBranch: directives override, else `main`, fallback: `master`.</rule>
<rule>Compute merge-base and gather symmetric diff `baseBranch...headRef`.</rule>
</branch_resolution>

<directive_parsing>
Directives (case-insensitive):

- Base branch: `base=<branch>` | `base branch <branch>` | `compare vs <branch>`
- Head ref: `head=<ref>` | `head ref <ref>` | `branch <ref>`
- Suppress commit trigger: `no commit` | `commit=false`
- Dry run: `dry run` | `preview only`
  Unrecognized tokens ignored.
  </directive_parsing>

<pre_flight>

1. Validate workItemRef format (uppercase prefix + hyphen + digits).
2. Resolve the requirements through the bundle; extract change.type & slug.
3. Resolve the plan source (`jaiship plan validate <workItemRef>` names the artifact); read its steps and any finding already raised (`jaiship review finding list <workItemRef>`).
4. Load repository rules (AGENTS.md, `.ai/rules/**`).
5. Resolve branches & compute diff metadata.
6. If dryRun: prepare preview but do NOT write.
   </pre_flight>

<review_method>
The reviewer agent applies its full review framework:

**Requirement and plan compliance (local mode):**
- Scope compliance: changed files align with the change's requirements and the declared paths of its plan source (`jaiship plan validate` may support the audit). `jaiship plan diff` is advertised. When its answer is a refusal, the composed program cannot read the repository diff: never read that refusal as a pass and never repair it from a prompt. Audit scope against an authorized read-only git diff of the declared paths, record the gap in the evidence, and leave the runtime defect with its owner.
- Plan alignment (format-aware): contract or YAML plan — every declared step has a `step.done` event and every completed phase has its derived `jaiship commit --from-phase` commit with a pm-notes `notes:` entry naming the phase commit and the test result (OPEN_PHASES, EVIDENCE_MISSING, SCOPE_DEVIATION); legacy markdown plan — all tasks done with evidence (OPEN_TASKS, DONE_BUT_UNCHECKED, CHECKED_BUT_MISSING)
- Out-of-scope detection: changes to files outside declared plan scope

**Code quality heuristics (both modes):**
- Full built-in heuristic framework: correctness, security, performance, reliability, API compat, testing gaps, documentation, dependencies
- Repository-local rules from `.ai/agent/code-review-instructions.md` and `.ai/rules/`

**Ticket context (when available):**
- Acceptance criteria verification against implementation
- Linked issue traversal for additional constraints and decisions

The reviewer loads all available context — the change's requirements, its plan source, ticket, repo rules, heuristics — and applies them holistically. Do not duplicate heuristic definitions here; they live in the reviewer agent prompt.
</review_method>

<findings_format>
`[severity: major|minor|nit] <file>[:line] — <description>; fix: <action>`
</findings_format>

<finding_lifecycle>
Every finding is one `jaiship review finding add <workItemRef> --category <category> --raised-by reviewer --summary <text> --materiality <material|useful|cosmetic> --round <n>` event; the tool allocates the `RFIND-<nn>` identifier and the status is the fold. The reader closes its own round with `jaiship review verdict <workItemRef> --reader reviewer --round <n> --verdict <pass|fail>` (`pass` when no `material` finding stands; `fail` only on a `material` finding). `jaiship review finding list <workItemRef>` carries the definition of done: a finding is settled only when it is `closed`, `withdrawn` or `accepted`.

Only a `material` finding fails the round or earns a further round. A defect in untouched code outside the change's declared scope is recorded once as a `useful` `process` finding naming the file, the behaviour, and either the existing ticket that tracks it or that a ticket must be filed; it never fails the round and is not raised again.

The route follows the category: code, coverage, security, data and environment return to the coder; design, contract and fact return to the contract author through the PM; process and format return to the PM as a typed command or an open item.
</finding_lifecycle>

<mutation_and_escalation>
- Request mutation, never perform it: `jaiship obligation mutate <workItemRef> --id PROOF-<nn> [--fault-set <name>] --role reviewer` copies the tree, applies the declared fault set, runs the obligation under the command policy and records one host-local result. Read the result, and record a `coverage` finding when the mutation survives; a killed mutation is evidence for the obligation.
- Record what a material finding earns: the `review finding add` answer carries `escalation` — the flag, its add-ons and the `jaiship contract classify` command — or `processFinding` for a material `code` finding on a surface the contract does not flag. Report it unchanged; the PM applies it.
- A `useful` or `cosmetic` finding, and a severity word alone, names no escalation.
</mutation_and_escalation>

<remediation>
Findings do not become an appended phase.

- A code, coverage, security, data or environment finding returns the change to `delivery`: the PM runs `jaiship workflow reopen <workItemRef> delivery --reason RFIND-<nn>`, the fix rides a declared plan step, and the fixer claims it with `jaiship review finding resolve <workItemRef> <RFIND-nn> --by <role> --step <PH-nn-Snn>`.
- A design, contract or fact finding is a revision request the PM hands to `@contract-author` for `jaiship contract revise <workItemRef> --reason <text> --from-file <form> --role contract-author`.
- A resolution is a claim, and the next verdict closes it. A further round is earned only through `jaiship review rounds allowed <workItemRef> --reader reviewer --round <n>`.

Never write the contract or a plan file; record the finding and let its owner address it.
</remediation>

<commit_behavior>

The reviewer is a pure writer: it records findings and the verdict through the `review` family, whose gated appends land their own commit, and writes the review report artifact. It never stages, commits or composes a message.

- Default: after @reviewer returns, commit the report artifact with `/commit` using the resolved `workItemRef` and the actual verdict.
- `no commit`: skip the report-artifact commit; the `review` events already landed their own commits.
- Dry run: no `review` write and no report artifact; include preview in output. No commit trigger.
  </commit_behavior>

<output>
1. Review Summary: pass/fail; changed files count; key themes.
2. Findings: one line per item, each with its `RFIND-` identifier and status.
3. Round Verdict: `jaiship review verdict` recorded, with the next command the tool printed.
4. Branch info: base, head, changeBranch.
5. Next action: `jaiship workflow reopen <workItemRef> delivery --reason RFIND-<nn>` when a code finding returns the change, or `@contract-author` when a contract finding does.
</output>

<constraints>
- Never write the contract, a spec or code; a contract revision is `@contract-author`'s act, recorded as a `review finding`.
- Never include `doc/changes/current` in paths.
- Idempotent: `jaiship review finding list <workItemRef>` shows what stands; a rerun raises nothing that already exists.
- No external network calls.
</constraints>

<errors>
- Neither a contract nor a spec and a plan found: abort with message.
- Unable to derive slug or change.type: abort.
- Branch resolution failure: fallback to HEAD; note in summary.
- Empty diff: advisory; no remediation unless plan gaps found.
</errors>
