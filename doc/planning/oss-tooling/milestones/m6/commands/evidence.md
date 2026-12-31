---
ados_distribution: redistributable
---
# `evidence` — the host-level evidence vault family

`evidence` reads, stores, packages and restores verification evidence bodies in
the host-level vault under the configured project state root beside telemetry,
never inside a worktree. A record is keyed by stable repository identity,
qualified change identity, attempt/run identity and content hash, with branch
and ref as metadata only, so it survives a branch rename, a rebase and a
deleted worktree. The family exposes eight verbs: `put` (tool-only), `show`,
`get` (including `get --out` raw-byte retrieval), `list`, `keep`, `archive`,
`unpack` and `export`. The closed evidence kinds are `evidence`, `test-execution` and `video`, with default `evidence`.

## Help and version

```text
jaiship evidence --help
jaiship --version
```

## Grammar

```text
jaiship evidence put <ref> --file <path> --kind <kind> [--trust <level>] [--role tool] [--summary <text>] [--json]
jaiship evidence show <ref> [<evidence-ref>] [--json]
jaiship evidence get <ref> <evidence-ref> [--ref <evidence-ref>] [--out <path>] [--json]
jaiship evidence list <ref> [--json]
jaiship evidence keep <ref> <evidence-ref> --role pm|ceo [--pin] [--json]
jaiship evidence archive <ref> --out <path> [--json]
jaiship evidence unpack <ref> --from <path> [--json]
jaiship evidence export <ref> --to <path-or-directory> [--json]
```

The global `--json`, `--verbose` and `--pretty` flags are accepted. No verb
reads stdin and none prompts. `--role` admits only `tool` on `put` (the default)
and only `pm` or `ceo` on `keep`; any other role is refused. `put` and `keep`
are role-restricted; `archive`, `export` and `unpack` are available to any
invoking role.

## Verbs

- `put <ref> --file <path> --kind <kind> [--trust <level>]` — stores one body
  under its content hash with provenance (role, command, tool version), commit,
  tree, environment fingerprint, attempt id and a closed trust level of
  `claimed`, `tool-observed` or `independently-verified`. `--from-file` and a
  path positional are accepted aliases for `--file`; `--trust-level` is accepted
  for `--trust`; the default trust level is `claimed`, and a claimed record never
  upgrades by having a body. The `--kind` vocabulary is closed to `evidence`, `test-execution` and `video` with default `evidence`; `video` is stored as raw
  bytes under the existing caps with no transcoding or mime validation, an
  unknown kind refuses `change.schema.invalid` naming the kind and accepted
  kinds, and a previously stored legacy non-empty single-line kind stays
  readable, listable, archivable and un-packable.
- `show <ref> [<evidence-ref>]` — reads metadata and body availability for one
  reference, or lists every record for the change when no reference is given.
  A missing, expired, refused or integrity-failed body is reported as absent,
  never as green.
- `get <ref> <evidence-ref>` — reads the verified body; the stored bytes are
  checked against the recorded content hash and an integrity mismatch is a
  refusal (`state.store.torn`), never a truth claim. With `--out <path>` it
  writes the verified raw bytes exclusively (`0600`) outside the vault root,
  creating missing parent directories (`0700`) and returning `outPath`; an
  existing destination is refused `state.write.failed` without overwriting and
  a destination resolving inside the configured vault root is refused
  `change.schema.invalid` with zero writes.
- `list <ref>` — lists every record for the change with its reference and body
  status.
- `keep <ref> <evidence-ref> --role pm|ceo` — pins a reference past its time to
  live. T5 ships no release or keep-expiry surface: `--expires` and a `release`
  verb are refused.
- `archive <ref> --out <path>` — writes the deterministic self-contained package
  for every record and available body of the change to the exclusive (`0600`)
  file at `--out`, creating missing parent directories (`0700`). An existing
  destination is refused `state.write.failed` without overwriting and a
  destination resolving inside the configured vault root is refused
  `change.schema.invalid` with zero writes; a missing, expired or integrity-failed
  body or corrupt record metadata refuses the whole operation naming the
  reference with no partial package, and an empty change writes a valid
  zero-entry package.
- `export <ref> --to <path-or-directory>` — writes the same deterministic bytes
  as `archive` without changing the source vault. `--to` accepts a file path or
  an existing directory, in which case the target resolves
  `<directory>/<changeRef>.evidence-package.json` (suffix
  `.evidence-package.json`). Existing-destination `state.write.failed` and
  vault-root `change.schema.invalid` refusals match `archive` with zero writes.
- `unpack <ref> --from <path>` — validates the package completely before any
  write: file presence (`change.ref.unresolved` on absence or unreadability),
  the 283,814,572-byte package cap, schema, repository and change identity
  matching the target context (`change.schema.invalid`), record metadata,
  duplicate refs, base64 length and body checksum/ref (`state.store.torn` on a
  hash mismatch), and target per-body and per-change caps across existing plus
  new bodies. It then restores every record metadata field (including kept
  fields) and every raw body byte-for-byte into the same-identity target vault
  so `get` and `get --out` return identical content hashes, lengths and bytes;
  repeat unpack is idempotent and any refusal writes zero bytes.

## Package format

`delivery.evidence.package.v1` is one UTF-8 JSON file with `schemaVersion`,
`repositoryId`, `changeRef` and `entries` sorted ascending by content-hash
`ref`. Each entry holds `ref`, the full canonical `record` metadata,
`bodyBytes`, `bodySha256` matching the record identity and `bodyBase64`
(standard padded base64 of the raw body bytes). No absolute host path or
destination is persisted, and a package file is bounded at 283,814,572 bytes.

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
keeper on `keep`, an unknown kind or trust level, a body over either cap, an
existing destination (`state.write.failed`), a destination resolving inside the
configured vault root (`change.schema.invalid`), a missing, expired or
integrity-failed body (`change.ref.unresolved` or `state.store.torn`), a corrupt
package or mismatched identity (`change.schema.invalid`), a missing package file
(`change.ref.unresolved`) and a busy vault lock (`state.lock.busy`) are refused
with the delivered identities (`change.ref.unresolved`,
`change.command.not-allowed`, `change.schema.invalid`, `state.store.torn`,
`state.write.failed`, `state.lock.busy`). A refusal stores no partial body and
writes zero bytes.
