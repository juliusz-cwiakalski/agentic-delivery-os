---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/.opencode/commands/check-readiness.md
#
description: Run the Definition of Ready gate.
agent: readiness-reviewer
subagent: true
claude:
  model: sonnet
---

<purpose>
Run the Definition of Ready gate for change `<workItemRef>`: delegate to `@readiness-reviewer` to adversarially critique the change's artifacts — its contract, or its spec + test-plan + plan on the earlier shape — against the source ticket before delivery.
</purpose>

<inputs>
  <item>workItemRef='$1' — Tracker reference (e.g., `PDEV-123`, `GH-456`). REQUIRED.</item>
  <item>All arguments are available as `$ARGUMENTS`.</item>
</inputs>

<command>
User invocation: `/check-readiness <workItemRef>`
</command>

<output>
Emits `READY` or `NOT_READY` plus per-facet findings. On `NOT_READY`, the PM reopens the `contract` state with `workflow reopen <workItemRef> contract --reason RFIND-<nn>`, never `delivery`.
</output>

<user_input>$ARGUMENTS</user_input>
