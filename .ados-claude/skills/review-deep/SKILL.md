---
# GENERATED FILE — DO NOT EDIT DIRECTLY.
# Source of truth: .opencode/commands/review-deep.md
# Regenerate with: scripts/build-claude-plugin.sh
# If behavior must change, edit the source file above and rebuild.
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
# source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/.opencode/commands/review-deep.md
name: review-deep
description: Review change vs spec, plan, code quality heuristics, and repo rules; append remediation phase if needed.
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

<purpose>
Invoke the unified reviewer in local mode with a stronger reasoning model for deeper analysis. Same comprehensive review framework as /review — validates against specification, implementation plan, code quality heuristics, and repository rules.
</purpose>

<command>
User invocation:
  /review-deep <workItemRef> [directives...]
Examples:
  /review-deep PDEV-123
  /review-deep GH-456 dry run
  /review-deep PDEV-123 base=staging
  /review-deep GH-456 head=feat/GH-456/new-endpoint base=production preview only
  /review-deep PDEV-123 no commit
</command>

<inputs>
  <item>workItemRef='$1' — Tracker reference (e.g., `PDEV-123`, `GH-456`). REQUIRED.</item>
  <item>directives: remainder free-text. OPTIONAL.</item>
  <item>Derived flags: baseBranch, headRef, dryRun (default false).</item>
</inputs>

<discovery_rules>
<rule>Locate change folder: search `doc/changes/**/*--<workItemRef>--*/`</rule>
<rule>If not found, search: `doc/changes/**/chg-<workItemRef>-spec.md`</rule>
<rule>Spec file: `chg-<workItemRef>-spec.md`; derive slug & change.type from frontmatter.</rule>
<rule>Plan file: `chg-<workItemRef>-plan.yaml` inside the change folder (YAML wins when both plan formats exist); legacy `chg-<workItemRef>-plan.md` remains readable during the transition.</rule>
<rule>Folder pattern: `doc/changes/YYYY-MM/YYYY-MM-DD--<workItemRef>--<slug>/`</rule>
<rule>Abort with clear error if spec OR plan missing.</rule>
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
2. Resolve spec; extract change.type & slug.
3. Resolve plan; parse phases & existing remediation.
4. Load repository rules (AGENTS.md, `.ai/rules/**`).
5. Resolve branches & compute diff metadata.
6. If dryRun: prepare preview but do NOT write.
   </pre_flight>

<review_method>
The reviewer agent applies its full review framework:

**Spec/plan compliance (local mode):**
- Scope compliance: changed files align with spec capabilities and declared plan phase scope (`plan validate` / `plan diff` may support the audit)
- Plan alignment (format-aware): YAML plan — every declared phase complete with a pm-notes `notes:` entry naming the plan phase id, commit hash, and test result (OPEN_PHASES, EVIDENCE_MISSING, SCOPE_DEVIATION); legacy markdown plan — all tasks done with evidence (OPEN_TASKS, DONE_BUT_UNCHECKED, CHECKED_BUT_MISSING)
- Out-of-scope detection: changes to files outside declared plan scope

**Code quality heuristics (both modes):**
- Full built-in heuristic framework: correctness, security, performance, reliability, API compat, testing gaps, documentation, dependencies
- Repository-local rules from `.ai/agent/code-review-instructions.md` and `.ai/rules/`

**Ticket context (when available):**
- Acceptance criteria verification against implementation
- Linked issue traversal for additional constraints and decisions

The reviewer loads all available context — spec, plan, ticket, repo rules, heuristics — and applies them holistically. Do not duplicate heuristic definitions here; they live in the reviewer agent prompt.
</review_method>

<findings_format>
`[severity: major|minor|nit] <file>[:line] — <description>; fix: <action>`
</findings_format>

<remediation_phase>
If findings exist, append new phase to plan:

```
### Phase X: Code Review Remediation

- Goal: Address code review findings.
- Remediation items:
  - [ ] <precise fix per finding>
- Acceptance criteria:
  - Must: All fixes implemented and validated.
  - Must: Updated tests pass.
- Files and modules: <paths>
- Completion signal: docs(plan): remediate review findings for <workItemRef>
```

Rules:

- X = max existing phase + 1.
- Append in the plan's own format: YAML plan — new `phases[]` entry with the next id and declared scope; legacy markdown plan — the markdown template above.
- Do NOT modify earlier phases.
- Append revision log entry (legacy markdown plan).
  </remediation_phase>

<commit_behavior>

The reviewer is a pure writer: it writes the review artifact and any remediation phase and returns with zero git operations (no staging, no commit). The command owns the commit trigger; the `commit` primitive handles staging, safety, message selection, and committing.

- Default: after @reviewer returns, trigger `/commit` using actual values: the resolved `workItemRef`, the specific verdict/remediation `outcome`, supported finding reason as `why`, and `verification` only when observed. Omit unknown fields; never pass template/placeholders or phase metadata.
- `no commit`: skip the `/commit` trigger; show summary only.
- Dry run: no file writes (neither review artifact nor plan changes); include preview in output. No commit trigger.
  </commit_behavior>

<output>
1. Review Summary: pass/fail; changed files count; key themes.
2. Findings: one line per item.
3. Plan Update: "Added Phase X" OR "No plan changes required." OR dry-run preview.
4. Branch info: base, head, changeBranch.
5. Next action: suggest `/run-plan <workItemRef>` if remediation added.
</output>

<constraints>
- Only modify plan file; never touch spec or code.
- Never include `doc/changes/current` in paths.
- Idempotent: re-running yields no duplicate tasks.
- No external network calls.
</constraints>

<errors>
- Missing spec or plan: abort with message.
- Unable to derive slug or change.type: abort.
- Branch resolution failure: fallback to HEAD; note in summary.
- Empty diff: advisory; no remediation unless plan gaps found.
</errors>
