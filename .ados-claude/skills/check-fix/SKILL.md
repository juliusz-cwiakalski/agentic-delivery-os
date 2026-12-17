---
# GENERATED FILE — DO NOT EDIT DIRECTLY.
# Source of truth: .opencode/commands/check-fix.md
# Regenerate with: scripts/build-claude-plugin.sh
# If behavior must change, edit the source file above and rebuild.
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
# source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/.opencode/commands/check-fix.md
name: check-fix
description: Execute quality gates, fix any issues found, and create a single high-quality Conventional Commit summarizing all changes made.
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

Run quality gates and make sure everything is fine.
If you find any issues then systematically fix them.
If the repository specifies fast quality gates check the first execute only those.
Once fast quality gates are passed then proceed to run the full quality gates and fix any issues found.
Finally, invoke the `commit` primitive using actual values for the specific fix `outcome`, supported failure `why`, and quality-gate `verification` actually observed. Include `workItemRef` only when structurally resolved from the branch's type/reference/slug segments; omit unknown fields and never pass placeholders.

If the changeset pre-check fails, add the delivery's changeset before the first gate run and re-run; do not investigate it as a test failure.

The quality-gates surface absorbs #93 test-execution evidence: a gate is not green when the runner executed zero tests or fewer than selected, the evidence body is missing or stale, or a required obligation status is not PASS (including WAIVED). Read recorded obligation statuses and evidence references from the tool's `obligation run` records, fix the cause and re-run, and report a missing or expired evidence body as absent, never green. Never edit or commit a declared acceptance test path; only `@acceptance-author` may touch one.
