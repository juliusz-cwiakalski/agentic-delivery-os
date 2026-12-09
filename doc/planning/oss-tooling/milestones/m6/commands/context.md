---
ados_distribution: redistributable
---
# `context` — the role bundle and on-demand section read

`context` serves one role the sections it must read for its phase, and serves one
section on demand. Both verbs read the committed scope only: no event, no commit
and no dirty worktree is written. A bundle is a projection of the one change
contract, not a second copy of it.

## Help and version

```text
jaiship context --help
jaiship --version
```

## Grammar

```text
jaiship context bundle <ref> --for <role> [--phase <PH-nn>] [--ref <ref>]
jaiship context get <ref> --section <id> --role <role> [--phase <PH-nn>] [--reason <text>]
```

Two verbs. `bundle` builds the role's whole mandatory set; `get` returns one named
section. `--for` and `--role` are the same role selector; `--ref` reads a change
from outside a lane, which is how a reviewer receives its bundle. The global
`--json`, `--verbose` and `--pretty` flags are accepted.

## Inputs

- `<ref>` — the tracker work-item reference whose change folder holds the
  contract.
- `--for <role>` / `--role <role>` — one of the declared bundle roles.
- `--phase <PH-nn>` — the phase whose sections and handover the bundle carries.
- `--ref <ref>` — read the named change from outside a lane (reviewer path).
- `--section <id>` — the one section `get` serves.
- `--reason <text>` — why the section was fetched on demand.

## What a bundle carries

- The role's mandatory sections, in the declared order, with no fixed per-role
  budget: the removal test decides content, never a word count.
- A `missing` list naming every mandatory section the contract does not carry.
- The contract revision and the deterministic bundle hash over the served
  sections.
- The phase's confirmed handover, when one is recorded.

The envelope is stable for identical inputs, so an author and a reviewer compute
the same hash.

## Measures and the warning line

Three measures are computed from the rendered sections, in the order one warning
is chosen by:

| Measure | Meaning |
|---|---|
| `shape-line` | The bundle's line count against its shape's declared line. |
| `duplicate-line-share` | The share of a fact stated twice against its target. |
| `words-per-criterion` | The words a section spends per criterion. |

A bundle over its line is still served whole; it carries one warning naming the
measure and the sections that carry the excess. Nothing is truncated and the
machine payload stays authoritative.

## Recording

Each served bundle appends one host-local read record of kind `bundle`, carrying
the role, the revision and the bundle hash. An on-demand `get` appends one record
of kind `fetch`, carrying the section and the reason. The read telemetry is
host-local and joins no capsule event, no commit and no state record.

## Bounds and exit projection

Content comes from the committed contract, so a change whose contract is absent
or unreadable is a classified `change.*` refusal rather than an empty bundle. A
bundle is served whole even when it is over its line. A usage error exits 1 with
`fallback.invocation`; a missing or unreadable change exits 1 with its declared
`change.*` code.

## Related

- [Change lifecycle](../../../../../guides/change-lifecycle.md)
- [`contract`](contract.md), [`preflight`](preflight.md)
