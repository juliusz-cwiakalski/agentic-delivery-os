---
ados_distribution: redistributable
---
# `context` — the role bundle, on-demand section read and local-state scopes

`context` serves one role the sections it must read for its phase, serves one
section on demand, and resolves the three local-state scopes for a change. The
verbs read committed scope only: no event, no commit and no dirty worktree is
written. A bundle is a projection of the one change contract, not a second copy
of it.

## Help and version

```text
jaiship context --help
jaiship --version
```

## Grammar

```text
jaiship context bundle <ref> --for <role> [--phase <PH-nn>] [--ref <ref>]
jaiship context get <ref> --section <id> --role <role> [--phase <PH-nn>] [--reason <text>] [--ref <ref>]
jaiship context scopes <ref> [--ref <ref>]
```

Three verbs. `bundle` builds the role's whole mandatory set; `get` returns one named
section; `scopes` returns the three resolved local-state scopes for the change.
`--for` and `--role` are the same role selector; `--ref` reads a change from
outside a lane, which is how a reviewer receives its bundle or resolves scopes.
The global `--json`, `--verbose` and `--pretty` flags are accepted.

## Inputs

- `<ref>` — the tracker work-item reference whose change folder holds the
  contract.
- `--for <role>` / `--role <role>` — one of the declared bundle roles.
- `--phase <PH-nn>` — the phase whose sections and handover the bundle carries.
- `--ref <ref>` — read the named change from outside a lane (reviewer path).
- `--section <id>` — the one section `get` serves.
- `--reason <text>` — why the section was fetched on demand.

## Local-state scopes

`jaiship context scopes <ref>` resolves the three local-state scopes from the
resolved clone scope and the change folder (GH-528 DEC-02):

| Scope | Machine key | Resolved path |
|---|---|---|
| Workstation | `scopes.workstation` | `<hostRoot>` (`~/.jaiship-state/**` by default) |
| Repository-shared | `scopes.repositoryShared` | `<projectStateRoot>/local` (`~/.jaiship-state/projects/<cloneKey>/local`) |
| Per-change | `scopes.changeLocal` | `<changeFolder>/.local` |

The machine payload carries `data.arm: "context"`, `data.ref` and the `scopes`
object with those three keys. The human render prints the same paths with
`workstation:`, `repositoryShared:` and `changeLocal:` labels. The verb is
read-only and appends no read-telemetry record; an invalid or unresolved ref is
refused with the existing context/change identities.

The repository-shared scope is shared by every linked worktree of one clone and
survives worktree removal; its files are uncommitted local state. The per-change
scope is git-ignored at `doc/changes/**/.local/`, excluded from commit staging,
and removed by closeout apply when the change closes.

## Allowed locations and containment refusals

Under lane containment, proactive allowed-location naming is delivered through
every role's context bundle scopes (`workstation`, `repositoryShared`,
`changeLocal` `<changeFolder>/.local`),
`AGENTS.md` and the current-truth docs: per-change scratch is
`<changeFolder>/.local`, and the three local-state scopes are workstation,
repository-shared and per-change. `/tmp` and `/tmp/opencode` are external and
refused under lane containment, so roles use `<changeFolder>/.local` and the three
local-state scopes instead.

The committed lane containment also admits reads of the shared host shell-output
pattern `~/.local/share/opencode/shell/<shell-dir>/sh_*.out`. The shared tree is
not session-partitioned across host sessions and sibling lanes and counts vary: non-`sh_*.out` files can exist and are read-denied for the five declaring
standard seats without an appended `read *` allow (`ceo-assistant`, `coder`,
`contract-author`, `pm`, `pr-manager`) and for list-less seats, and are readable
for the six seats appending `read *` allow (`readiness-reviewer`,
`review-feedback-applier`, `reviewer`, `toolsmith`, `external-researcher`,
`image-generator`) as a declared limitation; reads are limited to `sh_*.out`,
shell-tree edits are allowed only for the four edit-* seats appending `edit *`
allow (`readiness-reviewer`, `review-feedback-applier`, `reviewer`, `toolsmith`)
and denied for every other seat (including the two read-only seats
`external-researcher` and `image-generator`, which append `edit *` deny), and
grep reaches the shared tree through the base grep allow. Paths
under `~/.local/share/opencode/` outside the shell tree stay external-denied. A
harness refusal reads `Permission denied: external_directory`, its failure header
names the target path, and the message prints no literal directory string. See the
TDR-0089 GH-567 amendment.

## What a bundle carries

- The role's mandatory sections, in the declared order, with no fixed per-role
  budget: the removal test decides content, never a word count.
- A `missing` list naming every mandatory section the contract does not carry.
- The resolved local-state scopes projected as `scopes` (`workstation`,
  `repositoryShared`, `changeLocal` with `changeLocal` `<changeFolder>/.local`)
  when the runtime supplies them, so every role's bundle names the allowed
  locations; the human render prints the three `scopes:` lines. The bundle hash
  covers `scopes` when supplied, so the hash becomes location-dependent once
  scopes with absolute host and worktree paths are supplied, and no in-repo
  consumer compares hashes across checkouts.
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
- [State Layer](../../../../../spec/features/feature-state-layer.md) — the three local-state scopes and their containment carve-outs
- [`contract`](contract.md), [`preflight`](preflight.md)
