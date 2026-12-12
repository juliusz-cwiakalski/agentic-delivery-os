---
# GENERATED FILE — DO NOT EDIT DIRECTLY.
# Source of truth: .opencode/commands/check-readiness.md
# Regenerate with: scripts/build-claude-plugin.sh
# If behavior must change, edit the source file above and rebuild.
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
# source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/.opencode/commands/check-readiness.md
name: check-readiness
description: Run the Definition of Ready gate.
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
Run the Definition of Ready gate for change `<workItemRef>`: delegate to `@readiness-reviewer` to adversarially critique the change's artifacts — its contract, or its spec + test-plan + plan on the earlier shape — against the source ticket before delivery.
</purpose>

<scope>
A flagged or phased change runs the pre-code reader, and its reader reproduces the ticket's reported behavior and facts before it judges. A light change runs no pre-code reading: its coder is its first reader, and this command is not invoked for it.
</scope>

<inputs>
  <item>workItemRef='$1' — Tracker reference (e.g., `PDEV-123`, `GH-456`). REQUIRED.</item>
  <item>All arguments are available as `$ARGUMENTS`.</item>
</inputs>

<command>
User invocation: `/check-readiness <workItemRef>`
</command>

<output>
Emits `READY` (when no facet carries a `material` finding and no pause flag exists) or `NOT_READY` plus per-facet findings. A facet with only `useful` or `cosmetic` findings reports `PASS`. On `NOT_READY`, the PM reopens the `contract` state with `jaiship workflow reopen <workItemRef> contract --reason RFIND-<nn>`, never `delivery`.
</output>

<user_input>$ARGUMENTS</user_input>
