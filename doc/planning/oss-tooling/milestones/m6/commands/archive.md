---
ados_distribution: redistributable
---
# `archive` — the archive tag recovery family

`archive` is the recovery family for annotated archive tags on landed changes.
It uses the bounded provider discovery read and the `archive-tag` capability to
complete a failed tag create or read-back and to backfill historical landings,
without moving an existing tag.

## Help and version

```text
jaiship archive --help
jaiship --version
```

## Grammar

```text
jaiship archive retry <ref> [--json]
jaiship archive backfill --since <date or ref> [--apply] [--json]
```

Two verbs. `--since` requires a UTC date (`YYYY-MM-DD`) or a commit ref;
`--apply` switches backfill from its default dry-run to tag creation. Global
`--json`, `--verbose` and `--pretty` are accepted; an undeclared flag is
refused.

## Inputs

- `<ref>` — the tracker work-item reference `retry` completes on its merged
  head.
- `--since <date or ref>` — required by `backfill`; the discovery lower bound.
- `--apply` — optional for `backfill`; absent plans only and writes no tag.

## Behaviour

| Verb | What it does |
|---|---|
| `retry` | Finds the landed request for the ref through bounded provider discovery, resolves its merged head and branch commits locally, renders the tag message through `archive.tag.v1` and creates/read-backs `archive/<YYYY-MM-DD>/<ref>`; an existing tag is never moved. |
| `backfill` | Lists landed requests at or after `--since` (at most ten pages of 100), skips requests whose ref is unparseable, whose merged head is unresolved, or whose landing is before the bound, and reports `planned` entries by default; `--apply` creates only the resolved in-range tags, reports an existing same-target tag as `already-present` without writing, and skips unresolved requests. |

Discovery reads closed merged requests with `per_page=100`. The archive
namespace is `archive/`; consumers exclude `archive/**`. Dry-run never calls
`archive-tag`; an existing tag at a different target is refused as
`tag-conflict` and never moved.

## Refusals

| Code | When |
|---|---|
| `input.value.rejected` | A verb is called without its required argument, `--since` is not a date or commit ref, or `retry` finds no landed request for the ref. |
| `provider.auth.rejected`, `provider.outage` | Provider discovery or `archive-tag` failed; the command fails closed and writes no tag. |
| `message.*` | The rendered archive tag message breaks a validator rule; no tag is created. |

## What stays unchanged

The family writes no branch, no commit and no change artifact; it creates or
confirms annotated tags only under `archive/`.

## Related

- [Feature archive](../../../../../spec/features/feature-archive.md) — archive tag naming, message layout, merge integration and recovery
