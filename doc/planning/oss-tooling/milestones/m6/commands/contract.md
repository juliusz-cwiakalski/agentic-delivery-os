---
ados_distribution: redistributable
---
# `contract` — the change-contract family

`contract` is the command family for the one change artifact: the tool-written
`chg-<ref>-contract.yaml` under `change.contract.v1`. The family gives the
contract author a typed write path, gives every role a typed read, and gives the
PM a classification that writes only the `flags` section.

Every write runs the delivered typed-write transaction: resolve, the per-change
lock, the idempotency receipt, the committed-blob comparison, the expected
revision and generation, the role, whole-file validation, the canonical rename,
one declared event, stage-only-the-written-file and the delivered `commit`
primitive. A refusal writes zero bytes and appends no event.

## Help and version

```text
jaiship contract --help
jaiship --version
```

## Grammar

```text
jaiship contract set <ref> [--from-file <form>] --role <role>
jaiship contract add <ref> --section <id> --from-file <item> --role <role> [--id <id>]
jaiship contract revise <ref> --reason <text> --from-file <form> --role <role> [--finding RFIND-<nn>]
jaiship contract classify <ref> (--confirm <flags> | --remove <flag> --reason <text>) --role <role>
jaiship contract show <ref> [--since-revision <n>]
jaiship contract ids <ref>
```

Six verbs, one work-item reference and one declared `--role` on every write. No
verb reads stdin and none prompts. The global `--json`, `--verbose` and
`--pretty` flags are accepted.

## Inputs

- `<ref>` — the tracker work-item reference whose change folder holds the contract.
- `--from-file <path>` — the form, item or list a write reads. It is a file
  path, never stdin.
- `--role <role>` — `contract-author`, `acceptance-author`, `pm`, `owner` or
  `coder`. An undeclared value is `change.schema.invalid` naming the field.
- `--expect-revision <n>`, `--expect-generation <g>` — the value the writer read.
  A mismatch is `change.revision.stale` or `change.generation.stale` and reports
  the observed value.

## Behaviour

- `contract set <ref>` with no file prints the schema-derived form with the
  tool's proposals and the base revision, carrying no allocated identifier, and
  writes it under the local scratch root. With `--from-file` it writes the
  author-owned sections in one pass.
- `contract add` appends one item or a list and returns the allocated
  identifiers. `--id` names an existing item and updates it without renumbering.
- `contract revise` writes a new revision, keeps every identifier, records the
  reason and cites `--finding` when given. A revise without `--reason` is
  refused before any write.
- `contract classify` writes only `flags` and raises no content revision. The
  PM's four flags are removed only with a `VFACT-`; the owner's four only after
  the owner's answer to a gate.
- `contract show` renders the seven sections; `--since-revision` adds the
  sections written and the classifications recorded after that revision.
- `contract ids` prints every identifier with its kind, status, home and
  revision. Neither reader writes a byte.

Only the contract author writes `proofs`. Any other role is refused
`change.role.forbidden` with a deterministic mechanical `RFIND-` in the command
envelope, and no finding store is written.

## Exit projection

A landed write is success data (the revision, the generation, the commit, the
allocated identifiers and the next allowed command). A refusal exits 1 with its
declared code, the observed revision or generation, the existing identifiers and
the next allowed command.

## Related

- [Change lifecycle](../../../../../guides/change-lifecycle.md)
- [`state`](state.md), [`decisions`](decisions.md)
