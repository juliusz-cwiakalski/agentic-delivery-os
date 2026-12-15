---
"@delivery-os/core": minor
"@delivery-os/adapters": minor
"@delivery-os/cli": minor
"@delivery-os/mcp": minor
"@delivery-os/opencode": minor
---

Close the contract write-time lint blind spots and add bounded declared-path reconciliation:

- Refuse mechanical contract defects at write time through one shared invariant gate: `PH-00` phase ids, bare directory paths lacking a trailing slash, phase titles failing the verb-phrase grammar or the derived 72-code-unit phase commit-subject bound, and projected plan-validation errors, each with zero bytes, no event and no commit.
- Project numeric `PH-<nn>` ids to their parsed integer so `PH-00` projects as ordinal 0 and invalid ids are excluded from duplicate detection.
- Add `jaiship contract path-sync <ref> --from-file <form> --role <contract-author|coder>` to reconcile one existing phase's declared paths with bounded compact `add`/`remove` lists (at most 32 entries each), preserving identifiers, flags and replay-safe transaction semantics, with `contract path-sync@0.1.0` provenance recognized by production and harness lint.
- Preserve declared-path overlap, queue plan ordering, dispatch lane admission and surface-map/owner-gate classification after path-sync; path-sync writes no flags and protected or flagged paths still require the normal classify or owner gate.
