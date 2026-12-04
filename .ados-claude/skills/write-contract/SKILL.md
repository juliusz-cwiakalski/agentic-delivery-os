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

<purpose>
Write the change contract for `<workItemRef>` in one pass (goal, criteria, facts, decisions, proofs, work and notes) through the `contract` family, then run the lint and the preflight over it.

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
4. Branch: `<change.type>/<workItemRef>/<slug>`
</discovery_rules>

<process>
1. Parse `workItemRef` from $ARGUMENTS
2. Gather the planning context (the `<change_planning_summary>` of `/plan-change`) from the conversation
3. Locate the change folder per <discovery_rules>; fail when it or its pm-notes file is absent
4. Checkout/create branch
5. Delegate to `@contract-author` (it has the write path, the sections and the milestone rule)
6. After `@contract-author` returns: run `lint change <workItemRef>` and `preflight <workItemRef>`; both must exit 0 before the contract is called reader-ready, and a refusal is reported with its code and its `RFIND-`
7. Run no separate commit for the contract: each `contract` write landed its own commit through the write transaction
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
