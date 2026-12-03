---
# GENERATED FILE — DO NOT EDIT DIRECTLY.
# Source of truth: .opencode/commands/review-remote.md
# Regenerate with: scripts/build-claude-plugin.sh
# If behavior must change, edit the source file above and rebuild.
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
# source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/.opencode/commands/review-remote.md
name: review-remote
description: Review open PR/MR and publish findings.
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
Run the reviewer agent in remote mode on the current branch's open PR/MR.
Analyzes the diff against repository-local checklists, instructions, and built-in heuristics.
Generates a consolidated review iteration YAML (`review-iter-<N>.yaml`) locally; optionally publishes findings and records publish URLs in that same YAML.
</purpose>

<command>
User invocation:
  /review-remote [options]
Examples:
  /review-remote
  /review-remote --publish
  /review-remote --pr 42
  /review-remote --gitlab --publish
  /review-remote --mr 15 --dry-run
  /review-remote --github --pr 100 --publish
</command>

<inputs>
  <arguments>$ARGUMENTS</arguments>
  <item>--github | --gitlab: Force platform detection. OPTIONAL.</item>
  <item>--pr <N> | --mr <N>: Explicit PR/MR number. OPTIONAL (auto-detected from branch).</item>
  <item>--publish: Publish findings to remote (default: dry-run). OPTIONAL.</item>
  <item>--dry-run: Explicit dry-run mode (this is also the default). OPTIONAL.</item>
</inputs>

<instructions>
  <step>Parse $ARGUMENTS and delegate to the `reviewer` agent (remote mode) with the parsed options.</step>
  <step>The agent handles all platform detection, pre-flight checks, review, and optional publishing.</step>
  <constraints>
    <rule>This command is a thin entry point — all logic lives in the `reviewer` agent.</rule>
    <rule>Non-interactive: do not depend on follow-up questions; use $ARGUMENTS, safe defaults, or NEEDS_INPUT.</rule>
    <rule>Idempotent: reruns are safe; prior `review-iter-*.yaml` files and external comments prevent duplicate findings/comments.</rule>
  </constraints>
</instructions>

<output_format>
<what_to_return>Review findings summary (count, severity breakdown), the `review-iter-<N>.yaml` path under `tmp/code-review/<branchPath>/`, publish state (`draft` or `published`), and next action suggestion.</what_to_return>
</output_format>

<user_input>$ARGUMENTS</user_input>
