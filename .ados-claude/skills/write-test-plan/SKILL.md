---
# GENERATED FILE — DO NOT EDIT DIRECTLY.
# Source of truth: .opencode/commands/write-test-plan.md
# Regenerate with: scripts/build-claude-plugin.sh
# If behavior must change, edit the source file above and rebuild.
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
# source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/.opencode/commands/write-test-plan.md
name: write-test-plan
description: Generate or update change test plan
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
Create or update a COMPLETE, requirements-driven TEST PLAN for a change.

User invocation: `/write-test-plan <workItemRef> [options]`

Options: `focus=backend`, `nfr-only`, `no-manual`, etc.

The TEST PLAN:

- Ensures full coverage of capabilities, interfaces, and acceptance criteria
- Aligns with implementation plan phases
- Maps scenarios to test types per `.ai/rules/testing-strategy.md`
  </purpose>

<inputs>
<arguments>$ARGUMENTS</arguments>
<parsing>
- `workItemRef` = first token matching pattern `<PREFIX>-<number>` (e.g., `PDEV-123`, `GH-456`)
- Remaining args = options (e.g., `focus=backend`)
- If no valid `workItemRef` found, output NEEDS_INPUT:
  ```
  NEEDS_INPUT: workItemRef required
  Usage: /write-test-plan <workItemRef> [options]
  Example: /write-test-plan PDEV-123 focus=backend
  ```
</parsing>
</inputs>

<discovery_rules>
Given `workItemRef`:

1. Search for folder: `doc/changes/**/*--<workItemRef>--*/`
2. Locate spec: `chg-<workItemRef>-spec.md` (required)
3. Locate plan: `chg-<workItemRef>-plan.yaml` (optional; YAML wins when both plan formats exist, legacy `chg-<workItemRef>-plan.md` remains readable during the transition)
4. Read: `.ai/rules/testing-strategy.md` (required)

Files:

- Spec: `chg-<workItemRef>-spec.md`
- Plan: `chg-<workItemRef>-plan.yaml` (legacy `chg-<workItemRef>-plan.md` readable during the transition)
- Test Plan: `chg-<workItemRef>-test-plan.md`
- Branch: `<change.type>/<workItemRef>/<slug>`
  </discovery_rules>

<process>
1. Parse `workItemRef` and options from $ARGUMENTS
2. Locate change folder, spec, plan per <discovery_rules>
3. Read `.ai/rules/testing-strategy.md`; FAIL if missing
4. Extract F-#, AC-#, API-#, NFR-# from spec
5. Checkout/create branch
6. Delegate to `@test-plan-writer` agent (it has full template and rules)
7. After @test-plan-writer returns: trigger `/commit` using actual values: the resolved `workItemRef`, the specific coverage `outcome`, supported risk/reason as `why`, and `verification` only when observed. Omit unknown fields; never pass template/placeholders. Skip when "no commit" is present.
8. Report: path to created test plan, next step: `/write-plan <workItemRef>`
</process>

<output>
After successful execution:
- Created/updated file path
- Branch name
- Coverage summary (how many AC-# covered, any TODOs)
- Recommendation: "Run `/run-plan <workItemRef>` to begin execution"
</output>

<constraints>
- Spec must exist; fail if not found
- Testing strategy must exist; fail if not found
- Only the test plan file may be written
- Derive all context from spec/plan; do not invent requirements
- Mark uncovered AC-# as TODO with open questions
</constraints>
