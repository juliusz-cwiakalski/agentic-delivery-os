---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Add the MCP-first Jira backlog adapter: one fixed-argv, no-shell external MCP
stdio child transport (`uvx mcp-atlassian`) with a bounded composition probe,
closed refusal codes, `prefer-mcp`/`api-only` selection and a declared native
`fetch` API fallback; a startup-validated per-issue-key-prefix `jira.workflows`
configuration branch after `github` with the delivered `JIRA_WORKFLOW_MAP`
fallback; zero-I/O mechanism-scoped transition planning; a carrier-free
`writeComment` with the 4 supported / 6 `provider-unsupported` posture; and the
reconciled docs, TDR-0099 and offline conformance/parity boundary.
