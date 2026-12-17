---
# GENERATED FILE — DO NOT EDIT DIRECTLY.
# Source of truth: .opencode/commands/check.md
# Regenerate with: scripts/build-claude-plugin.sh
# If behavior must change, edit the source file above and rebuild.
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
# source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/.opencode/commands/check.md
name: check
description: Run this repo's quality gates script and summarize results via the run-logs-runner.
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
Run the repository's configured quality gates command and return a concise, high-signal summary with log pointers.

This command is intended for humans to invoke directly.
Agents should preferentially call `@runner` directly for execution/log-heavy tasks.
</purpose>

<command>
User invocation:
  /check [fast|slow|all|<gate>...] [--skip-autofix] [--dry-run]

Examples:
/check # default (usually all)
/check fast
/check slow
/check lint test
</command>

<resolution>
Determine which quality gates command to run:

1. Read `AGENTS.md` and look for an explicit quality gates runner instruction.
   - If `AGENTS.md` includes a command like `./scripts/quality-gates.sh` (preferred) or any referenced path/command for quality gates, use that.
   - If multiple are present, prefer the most explicit "Run all quality gates" instruction.

2. Default fallback if no instruction found:
   - `./scripts/quality-gates.sh`

3. Pass through user-provided arguments (fast/slow/all/<gate>...) as-is to the resolved command.

4. Always run from repository root.
   </resolution>

<behavior>
- Delegate actual execution to `@runner` (this command uses it as its agent).
- Ensure logs are saved under `tmp/run-logs-runner/<YYYY-MM-DD>/` and that output stays within `@runner`'s 1,500-character budget, including:
  - exact command
  - exit code
  - duration
  - log path(s)
  - on failure only: first error (with log line number and at most 10 lines of context) and failed gate/test names (at most 15); never a passing test list or a log tail
- If quality gates fail, prominently surface:
  - which gate(s) failed
  - pointers mentioned by `quality-gates.sh` (e.g., `tmp/playwright-report`, `tmp/playwright-report/ai-failures.jsonl`)
- If the changeset pre-check fails, add the delivery's changeset before the first gate run and re-run; do not investigate it as a test failure.
- The quality-gates surface absorbs #93 test-execution evidence: a green result requires a test-execution record with a nonzero executed count equal to the selected count, a current evidence body, and every required obligation status PASS. Zero executed, fewer executed than selected, a missing or stale evidence body, or a non-PASS obligation (including WAIVED) is not green and cites the evidence reference; read recorded obligation statuses and evidence references from the tool's `obligation run` records, and report a missing or expired body as absent, never green.
</behavior>

<notes>
- Do not attempt fixes; this command is run-only.
- For fixing failures, use `/check-fix` (@fixer) or invoke `@fixer` directly.
</notes>
