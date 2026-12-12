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
jaiship contract classify <ref> [--paths <path,...>] [--confirm <flags> | --remove <flag> --reason <text>] --role <role>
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
- `contract classify` writes only `flags` and raises no content revision. With
  neither `--confirm` nor `--remove` it is the propose read: it prints each
  proposed flag with the fact that proposed it and writes no event, byte or
  revision. The three sources are the surface map's per-flag and protected
  patterns (`path`), the declared paths of the repository's delivered change
  contracts (`history`, where a path no delivered change declared proposes
  `first-of-a-kind`) and per-file line coverage below the map's threshold
  (`coverage`). The paths are the ticket's `--paths` at intake, the change's
  diff at the merge base at review, and the stored contract's declared paths
  when neither is supplied; each proposal prints the `--confirm` command and the
  correction command that applies or removes it. A mapped path whose flag the
  stored contract does not carry is reported as an escalation input. The PM's
  four flags are removed only with a `VFACT-`; the owner's four only after the
  owner's answer to a gate, recorded by
  `blockers answer <ref> <item-ref> --flag <flag>`.
- `contract show` renders the seven sections; `--since-revision` adds the
  sections written and the classifications recorded after that revision. Its
  machine envelope carries `changeType`, `deliveryRequest` and `squash` in both
  the full arm and the truncated arm, each absent when the contract declares
  none.
- `contract ids` prints every identifier with its kind, status, home and
  revision. Neither reader writes a byte.

## Delivery metadata

The optional delivery-facing header keys are emitted after `kind`:

- `changeType` is one of the eleven conventional commit types (`feat`, `fix`,
  `docs`, `chore`, `test`, `refactor`, `perf`, `build`, `ci`, `style`,
  `revert`).
- `deliveryRequest { title, description }` is the pull-request title and body.
  `title` is one line of at most 100 UTF-16 code units; `description` is
  non-empty and at most 16 384.
- `squash { commitTitle, commitMessage }` is the landing title and message.
  `commitTitle` is one line of at most 100 UTF-16 code units; `commitMessage` is
  non-empty and at most 16 384.

`deliveryRequest` requires `changeType`, and `squash` requires `deliveryRequest`;
both dependencies bind in the schema and in the parser. When `changeType` and
`deliveryRequest` are both stored, `deliveryRequest.title` must parse as a
conventional header whose type equals `changeType`. A creation `contract set`
declares `changeType` and `deliveryRequest` and records
`deliveryMetadata: declared`; `add`, `revise` and `classify` never force
adoption, and a contract created before this change takes the derived defaults.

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
- [Surface map](../../../../../spec/features/feature-config-layer.md) — the patterns a proposal reads, at the merge base
- [`state`](state.md), [`decisions`](decisions.md)
