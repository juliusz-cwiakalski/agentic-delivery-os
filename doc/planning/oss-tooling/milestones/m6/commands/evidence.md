---
ados_distribution: redistributable
---
# `evidence` — the host-level evidence vault family

`evidence` reads and stores verification evidence bodies in the host-level
vault under the configured project state root beside telemetry, never inside a
worktree. A record is keyed by stable repository identity, qualified change
identity, attempt/run identity and content hash, with branch and ref as metadata
only, so it survives a branch rename, a rebase and a deleted worktree. The
family exposes five verbs: `put` (tool-only), `show`, `get`, `list` and `keep`.

## Help and version

```text
jaiship evidence --help
jaiship --version
```

## Grammar

```text
jaiship evidence put <ref> --file <path> --kind <kind> [--trust <level>] [--role tool] [--summary <text>] [--json]
jaiship evidence show <ref> [<evidence-ref>] [--json]
jaiship evidence get <ref> <evidence-ref> [--ref <evidence-ref>] [--json]
jaiship evidence list <ref> [--json]
jaiship evidence keep <ref> <evidence-ref> --role pm|ceo [--pin] [--json]
```

The global `--json`, `--verbose` and `--pretty` flags are accepted. No verb
reads stdin and none prompts. `--role` admits only `tool` on `put` (the default)
and only `pm` or `ceo` on `keep`; any other role is refused.

## Verbs

- `put <ref> --file <path> --kind <kind> [--trust <level>]` — stores one body
  under its content hash with provenance (role, command, tool version), commit,
  tree, environment fingerprint, attempt id and a closed trust level of
  `claimed`, `tool-observed` or `independently-verified`. `--from-file` and a
  path positional are accepted aliases for `--file`; the default trust level is
  `claimed`, and a claimed record never upgrades by having a body.
- `show <ref> [<evidence-ref>]` — reads metadata and body availability for one
  reference, or lists every record for the change when no reference is given.
  A missing, expired, refused or integrity-failed body is reported as absent,
  never as green.
- `get <ref> <evidence-ref>` — reads the verified body; the stored bytes are
  checked against the recorded content hash and an integrity mismatch is a
  refusal, never a truth claim.
- `list <ref>` — lists every record for the change with its reference and body
  status.
- `keep <ref> <evidence-ref> --role pm|ceo` — pins a reference past its time to
  live. T5 ships no release or keep-expiry surface: `--expires` and a `release`
  verb are refused.

## Vault, retention and caps

The vault lives at `<configured project state root>/evidence/` beside the other
host-level stores and never inside a worktree. A body is kept for 90 days after
closeout by default (the closeout instant is read from the change capsule's
`capsule.closed` event), at most 10 485 760 bytes per body and 209 715 200 bytes
per change; a refusal names the size and the cap and writes no partial body.
`evidence keep` pins one reference with no expiry or release surface in T5.
Every record names its producer, commit, tree, environment fingerprint and trust
level; audit facts stay in the change's capsule `gate.run` events rather than
only in vault metadata.

## Refusals

A missing or non-change `<ref>`, a non-`tool` writer on `put`, a non-`pm`/`ceo`
keeper on `keep`, an unknown trust level, a body over either cap and a missing
or integrity-failed body are refused with the delivered identities
(`change.ref.unresolved`, `change.command.not-allowed`, `change.schema.invalid`,
`state.store.torn`). A refusal stores no partial body.
