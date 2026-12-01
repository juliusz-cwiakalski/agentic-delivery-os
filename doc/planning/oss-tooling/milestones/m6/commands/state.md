---
ados_distribution: redistributable
---
# `state` — the typed working-state family

`state` is the command family for a change's typed working state: the
tool-written open-items store in the change folder. `state repair <ref>
--file <path>` is the only repair path from a lint rejection to a valid file,
and it restores the canonical emission without changing a parsed value.

## Help and version

```text
jaiship state --help
jaiship --version
```

## Grammar

```text
jaiship state repair <ref> --file <path>
```

Exactly one verb, one work-item reference and one `--file` value. A missing or
malformed reference, a missing `--file`, or an undeclared flag is the delivered
`fallback.invocation` refusal. The global `--json`, `--verbose` and `--pretty`
flags are accepted.

## Inputs

- `<ref>` — the tracker work-item reference whose change folder holds the file.
- `--file <path>` — the open-items file the `lint --open-items` target rejects.

## Behaviour

`state repair` reads the working file and its committed blob, parses both, and
decides one of four outcomes:

- `canonical` — the file already re-emits its canonical bytes and the committed
  blob agrees; the command refuses `change.repair.not-needed` and writes nothing.
- `formatting-only` — the parsed values are identical and only the bytes differ
  (key order, quoting, whitespace or line endings); the command writes the
  canonical bytes, preserving every parsed value and every opaque key, and
  commits through the delivered `commit` primitive with `Repaired-By` and
  `Repaired-File` as trailer lines in the message body, staging only the
  repaired file.
- `value-change` — the parsed values differ from the committed blob; the command
  refuses `change.repair.unsafe` and leaves the file unchanged. The only path is
  a typed command that rewrites the item.
- `unparseable` — a document that does not parse refuses `change.repair.unsafe`
  and is never repaired.

## Supersession

`doc/planning/oss-tooling/milestones/m1/commands/state.md` states "the `state`
family is not composed at the production entrypoint". That sentence describes
the M1 state-layer contract page and is superseded: the `state` family is
prompt-required and composed from GH-434 on, and this page is its command
reference.

## Exit projection

A landed repair is success data (the file, the outcome, the preserved-values
marker and the commit SHA). `change.repair.unsafe` and
`change.repair.not-needed` project as the delivered user-validation class at
exit 1.

## Related

- [Change lifecycle](../../../../../guides/change-lifecycle.md)
- [Blockers](../../m1/commands/blockers.md), [`decisions`](decisions.md)
