---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Add bounded failure diagnostics to lifecycle quality-gates runs:

- Name the failing declared step and observed Bun failing test cases with repository-relative files in human and JSON failure output, capped at 20 entries, 120 characters per field and 2048 UTF-8 bytes per redacted output tail with disclosed omissions and truncations.
- Preserve redacted diagnostics in an atomic host-local `quality-gates-diagnostics.json` checkpoint after each completed declared step and on timeout or interruption, without letting a partial result count as green.
- List evidence-only proof IDs and statuses, report the known step and parsing limitation for unparseable runner output, and keep existing verdicts, reason tokens and report shapes unchanged.
