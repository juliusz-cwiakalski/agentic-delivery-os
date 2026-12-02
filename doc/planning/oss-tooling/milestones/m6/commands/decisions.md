---
ados_distribution: redistributable
---
# `decisions` — the change-folder decision family

`decisions` records and closes a decision to take in a change's typed
open-items store. A decision to act is a decision or a blocker, never a
next-actions line.

## Help and version

```text
jaiship decisions --help
jaiship --version
```

## Grammar

```text
jaiship decisions add <ref> "<text>" --owner <owner> --due <PH-id> [--cites a,b]
jaiship decisions close <ref> <item-ref>
```

`add` requires the text, the owner and the due phase reference; `--cites` is a
comma-separated list of identifiers. `close` removes one open decision by its
within-file `ref`, and the commit that removes it is the record. A missing or
malformed reference, a missing owner or due value, or an undeclared flag is the
delivered `fallback.invocation` refusal. The global `--json`, `--verbose` and
`--pretty` flags are accepted.

## Behaviour

- `add` appends one decision, increments the content revision and writes through
  the one typed write transaction: the per-change lock, the committed-blob
  comparison, the expected revision and generation, the full validation and the
  canonical emission all run before the commit.
- `close` removes the decision. Nothing is appended to a next-actions list.
- The output identifies the change arm, the decision's within-file `ref`, the new
  revision and the state generation.

## Failure identities

A malformed write refuses `change.schema.invalid` with zero bytes; a hand edit
refuses `change.file.diverges`; a stale writer refuses `change.revision.stale`
or `change.generation.stale`; a held lock refuses `change.lock.busy`.

## Related

- [Blockers](../../m1/commands/blockers.md), [`state`](state.md)
- [Change lifecycle](../../../../../guides/change-lifecycle.md)
