---
title: "sync"
ados_distribution: redistributable
---

# `sync`

Fetch the base branch once, test whether the lane's head contains the fetched
base, merge the base into the lane's change branch only when behind, record one
durable sync fact, and answer whether the lane is behind and whether it consumed
its one merge.

## Usage

```
<binary> sync <ref> [--check]
```

## Flags

- `--check` — report the newest sync record plus `behind` and `consumed`; fetch,
  merge, gate, push, read CI, and record nothing.

## Answer

The machine answer is `ref`, `repository`, and one `laneSync` object over the
five-value answer set `up-to-date | synced | conflicted | failed |
sync-budget-exhausted`, with `behind` present exactly when computable, `consumed`
present on every form (true exactly when any record in the lane's family carries
`iteration`), `baseRef` exactly when a base resolved, `baseHead` exactly when a
base head was fetched (never on a `failed` answer), `headAfter` exactly when
`synced`, `paths` exactly when `conflicted`, `cause` exactly when `failed`,
`iteration` exactly when this invocation completed a merge, and `recordedAt`
exactly when the record landed. Exit `0` for `up-to-date` and `synced`; exit `1`
for `conflicted`, `failed`, and `sync-budget-exhausted`.

## Bounds

One bounded fetch (60 000 ms, one attempt, no retry), at most one completed
merge, one `dispatch.lane-sync` record per invocation that performed an act, and
the human form within 16 lines and 2 KiB.

## The tail

After the sync the lane runs the post-sync commit-range gate, pushes the synced
head, and reads CI through `verify gates <ref> --head <sha>` whenever the answer
carries `consumed: true` and no pull request exists yet; the same sequence runs
again on a re-entry. A conflict, a failed or unverifiable gate, a refused push,
and a red, pending, or unknown CI each stop the tail with no pull request.

## Help

Every invocation accepts `--help`; the binary also answers `--version`.
