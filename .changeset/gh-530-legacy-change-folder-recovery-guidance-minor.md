---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Add concise recovery guidance to change-folder read refusals: `contract show`, `workflow status`, `lint change`, `preflight` and `brief change` report `change.file.legacy` for legacy folders and `change.schema.invalid` for schema-incompatible or corrupt contract YAML, carrying the inspected repository-relative folder path in the shared one-line guidance in both human stderr and the `--json` error envelope, with no migration logic, error-table change or prompt edit.
