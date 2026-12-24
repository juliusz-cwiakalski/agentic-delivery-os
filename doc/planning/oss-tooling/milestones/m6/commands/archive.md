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
| `backfill` | Lists landed requests at or after `--since` (at most 40 pages of 25, 1000 items, with a truncation flag), skips requests whose ref is unparseable, whose merged head is unresolved, or whose landing is before the bound, and reports `planned` entries by default; `--apply` creates only the resolved in-range tags, reports an existing same-target tag as `already-present` without writing, and skips unresolved requests. |

Discovery reads closed merged requests with `per_page=25` (25 requests per
page), at most 40 pages (1000 items) and a truncation flag, so each
closed-pull page fits the GitHub
CLI transport response cap `GITHUB_CLI_MAX_OUTPUT_BYTES` = 1,048,576 (1 MiB):
the measured closed-pull page sizes at 100 items per page (1,691,282 to
2,688,964 bytes, about 1.7-2.7 MB) exceed the cap, while the worst measured
page scales to about 672,241 bytes at 25 per page. Discovery requests
`GET /repos/{owner}/{name}/pulls?state=closed&sort=updated&direction=desc&per_page=25&page=<n>`,
clamps any requested page size to 25, filters `merged_at >= since`, returns
`nextPage` while a full page is below page 40, and reports
`truncated=true` with no `nextPage` on a full 40th page. Archive retry and
backfill use this bounded discovery read to resolve landed requests and
create or confirm annotated tags. The archive
namespace is `archive/`; consumers exclude `archive/**`. Dry-run never calls
`archive-tag`; an existing tag at a different target is refused as
`tag-conflict` and never moved.

## Refusals

| Code | When |
|---|---|
| `input.value.rejected` | A verb is called without its required argument, `--since` is not a date or commit ref, or `retry` finds no landed request for the ref. |
| `provider.auth.rejected`, `provider.outage` | Provider discovery or `archive-tag` failed (including an HTTP 401/403 as `provider.auth.rejected`); the command fails closed and writes no tag. |
| `provider.payload.invalid` | Over-cap transport output or a malformed provider payload during discovery or `archive-tag` is classified `provider.payload.invalid` rather than generic `provider.outage`; a missing credential stays `config.credential.missing`, auth refusal reasons stay unchanged, the command fails closed and writes no tag. |
| `message.*` | The rendered archive tag message breaks a validator rule; no tag is created. |

## What stays unchanged

The family writes no branch, no commit and no change artifact; it creates or
confirms annotated tags only under `archive/`.

## Related

- [Feature archive](../../../../../spec/features/feature-archive.md) — archive tag naming, message layout, merge integration and recovery
