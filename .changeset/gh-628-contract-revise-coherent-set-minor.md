---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Land one finding's coherent contract revise set in one call with named form refusals:

- Accept the multi-section `sections` revise form in `contract revise`: ordered `{section, list?, item?, items?, supersedes?}` edits applied in order inside one write transaction, landing exactly one revision, one `contract.written` event and one commit while preserving every existing identifier and allocating new ones above history, with the write-time invariant gate and impact scan over the whole resulting set; the single-section revise forms stay unchanged.
- Refuse an undeclared revise form or entry key, a missing or unknown section and an undeclared item field `change.schema.invalid` at the failing field or key, naming the accepted revise form keys, accepted section edit keys or accepted section keys in both the human stderr summary and the `--json` error envelope summary, with zero bytes, no event and no commit.
- Reconcile the `@contract-author` definition and its generated Claude plugin, and `doc/spec/features/feature-contract.md`, with the multi-section form and named refusal shape, pinned by the contract behaviour and doc-conformance tests.
