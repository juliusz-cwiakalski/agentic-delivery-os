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
  merge, gate, push, read CI, and record nothing, so it echoes no `iteration`
  member.

## Answer

The machine answer is `ref`, `repository`, and one `laneSync` object over the
five-value answer set `up-to-date | synced | conflicted | failed |
sync-budget-exhausted`, with `behind` present exactly when computable, `consumed`
present on every form (true exactly when any record in the lane's family carries
`iteration`), `baseRef` exactly when a base resolved, `baseHead` exactly when a
base head was fetched (never on a `failed` answer), `headBefore` exactly when the
lane's HEAD could be read before the act (absent, never an empty string or a
fabricated SHA, otherwise), `headAfter` exactly when `synced`, `paths` exactly
when `conflicted`, `pathsTotal` exactly when `conflicted`, `cause` exactly when
`failed`, `iteration` exactly when this invocation completed a merge, `recorded`
on every form, and `recordedAt` exactly when `recorded`.

`paths` is the sorted conflicted path list, truncated to the largest whole-path
prefix that fits the 1024-byte record and to at most the delivered
`MERGE_MAX_CONFLICT_PATHS` bound of 8 entries, so it never carries a partial path.
`pathsTotal` is the record's additive integer total of conflicted paths detected
before truncation, echoed by the answer and by any `--check` echo, so the answer
names how many paths `paths` does not list without inventing a field.
`sync-budget-exhausted` is an answer-only refusal: it appends no record and
answers `recorded: false` with no `recordedAt`.

## Exits

Exit `0` for `up-to-date` and `synced`; exit `1` for `conflicted`, `failed`, and
`sync-budget-exhausted`. A record-append failure follows one declared split:

- a `synced` outcome and both `up-to-date` answers (the command's and the merge
  port's) are a named failure carrying the delivered `state.write.failed` identity
  at exit `2`, with no successful answer and never a silent `recorded: false`,
  because their answer would otherwise claim an act whose durability the record is;
- a `conflicted` or `failed` outcome keeps its own data-bearing answer with
  `recorded: false` and no `recordedAt` at exit `1`, so the conflicted paths or the
  failure `cause` stay visible and are never masked behind `state.write.failed`.

## The record

One append-only `dispatch.lane-sync` record (`delivery.dispatch.lane-sync.v1`,
keyed per work item as `dispatch.lane-syncs:<ref>`, latest-wins) is written once
per default-form invocation that performed an act — fetched the base, or failed to
resolve one — and produced a record outcome, including `up-to-date`. The record
outcome set is exactly `up-to-date | synced | conflicted | failed`; the
answer-only `sync-budget-exhausted` refusal appends no record. The record carries
the schema, reference, normalized repository, branch, base ref and fetched base
head, the head before and (on a merge) after, the outcome, the conflicted `paths`
and their additive `pathsTotal` (both present exactly when `conflicted`), the
closed `cause` (exactly when `failed`), the consumed `iteration` when one was
consumed, the attempt and session identities when a lane record was readable, and
the recorded instant. A `failed` record carries `baseRef` only when a base
resolved and never carries `baseHead`; an absent `headBefore` is a valid record.
The whole payload is at most 1024 UTF-8 bytes, keeping production-length
`attemptId`/`sessionId` values; identifiers, refs, and full-hex SHAs only, and
git's failure text never enters it. A record-append failure follows the exit split
above. The record is append-only and never rewritten; replayed reads are the same
reads. Consumption is decided by any record in the family that carries `iteration`,
so a later `up-to-date` record never hides an earlier consumed iteration.

## Bounds

One bounded fetch (60 000 ms, one attempt, no retry), at most one completed
merge, one `dispatch.lane-sync` record per invocation that performed an act, a
record payload of at most 1024 UTF-8 bytes with at most 8 conflicted paths in the
cut prefix, and the human form within 16 lines and 2 KiB.

## The tail

After the sync the lane runs the post-sync commit-range gate, pushes the synced
head, and reads CI through `verify gates <ref> --head <sha>` whenever the answer
carries `consumed: true` and no pull request exists yet; the same sequence runs
again on a re-entry. A conflict, a failed or unverifiable gate, a refused push,
and a red, pending, or unknown CI each stop the tail with no pull request.

## Help

Every invocation accepts `--help`; the binary also answers `--version`.
