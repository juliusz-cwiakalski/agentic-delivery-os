---
# GENERATED FILE — DO NOT EDIT DIRECTLY.
# Source of truth: .opencode/commands/write-contract.md
# Regenerate with: scripts/build-claude-plugin.sh
# If behavior must change, edit the source file above and rebuild.
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
# source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/.opencode/commands/write-contract.md
name: write-contract
description: Write the change contract through the contract author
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
  <prefix>`contract`, `context`, `workflow`, `step`, `review`, `state`, `plan`, `blockers`, `decisions`, `brief`, `commit`, `lint` and `preflight` are its families. `jaiship workflow next GH-436` is a command; `workflow next GH-436` is not, and a command the CLI prints is a subcommand too: run it through the binary, adding the prefix only when the printed line does not already carry it.</prefix>
  <help>Read exact flags from `jaiship <family> --help`, and treat help as a lead, not authority: an implemented verb can be absent from its page, an advertised verb can lack its production reader, and a family the installed revision does not compose fails before it prints a page. Confirm the composed command answers before depending on it; a refusal is evidence, never a pass.</help>
  <efficiency>Resolve the binary and family once, then run the exact form the CLI printed; do not restate this block, add a usage table, or paste a manual.</efficiency>
</cli_invocation>

<purpose>
Write the change contract for `<workItemRef>` in one pass (goal, criteria, facts, decisions, proofs, work and notes) through the `contract` family. The authoring run owns the `jaiship lint change` and the `jaiship preflight`, and this command reports their verdicts rather than re-running them.

User invocation: `/write-contract <workItemRef>`

Inputs other than `workItemRef` MUST come from the active planning context, the ticket and the repository; NOTHING may be invented.
</purpose>

<inputs>
<arguments>$ARGUMENTS</arguments>
<parsing>
- `workItemRef` = first token matching pattern `<PREFIX>-<number>` (e.g., `PDEV-123`, `GH-456`)
- If no valid `workItemRef` found, output NEEDS_INPUT:
  ```
  NEEDS_INPUT: workItemRef required
  Usage: /write-contract <workItemRef>
  Example: /write-contract PDEV-123
  ```
</parsing>
</inputs>

<discovery_rules>
Given `workItemRef`:

1. Search for existing folder: `doc/changes/**/*--<workItemRef>--*/`
2. If absent, FAIL: `@pm` creates the folder and `chg-<workItemRef>-pm-notes.yaml` first
3. Contract: `chg-<workItemRef>-contract.yaml` inside the folder
4. Branch: `<change.type>/<workItemRef>/<slug>`; the PM creates and owns it
</discovery_rules>

<process>
1. Parse `workItemRef` from $ARGUMENTS
2. Gather the planning context (the `<change_planning_summary>` of `/plan-change`) from the conversation
3. Locate the change folder per <discovery_rules>; fail when it or its pm-notes file is absent
4. Confirm the PM's branch is checked out; the PM owns branch selection and creation, and this command never checks out or creates one
5. You run as `@contract-author`: perform the authoring directly through the `contract` family using that definition's reading rules, write path, sections, milestone rule, finding disposition, first-round-ready checks and process, and never open a second `@contract-author`
6. Report the `jaiship lint change` and `jaiship preflight` verdicts the authoring run produced; do not re-run either after the contract is written
7. Run no separate commit for the contract: each `jaiship contract` write landed its own commit through the write transaction
8. Report: contract path, revision, lint verdict, preflight verdict; next step: `/check-readiness <workItemRef>`
</process>

<output>
After successful execution:
- Contract path and revision
- Lint and preflight verdicts
- Open questions (`OQ-`) with their defaults
- Recommendation: "Run `/check-readiness <workItemRef>` to run the Definition of Ready gate"
</output>

<constraints>
- Only the `contract` family writes the contract; no file is written by hand
- No implementation detail beyond the paths, steps and verify commands of the work section
- The contract's `milestone` is the ticket's attached milestone; none is invented
- Await human approval before `/check-readiness`
</constraints>

<user_input>$ARGUMENTS</user_input>
