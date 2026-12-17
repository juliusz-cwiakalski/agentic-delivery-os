---
title: "sync"
ados_distribution: redistributable
---

# `sync`

Fetch the base branch once, test whether the lane's head contains the fetched
base, merge the base into the lane's change branch only when behind, record one
durable sync fact, and answer whether the lane is behind and whether it consumed
its one merge. The `--open` form is the post-landing re-sync: it re-syncs every
open recorded lane and open delivery request behind the new base tip through the
same bounded sync under a separate engine re-sync budget, verifies each synced
head at the full tier with green gate reuse, and publishes each verified synced
head through the delivered lane push use case.

## Usage

```
<binary> sync <ref> [--check]
<binary> sync --open
```

## Flags

- `--check` — report the newest sync record plus `behind` and `consumed`; fetch,
  merge, gate, push, read CI, and record nothing, so it echoes no `iteration`
  member. Not accepted with `--open`.
- `--open` — run the post-landing re-sync over open recorded lanes and open
  delivery requests; takes no positional reference and no value. A ref with
  `--open`, `--open` with `--check`, or a non-boolean `--open` value is refused
  `input.value.rejected` before any runtime call.

## Answer

The `sync <ref>` machine answer is `ref`, `repository`, and one `laneSync` object
over the five-value answer set `up-to-date | synced | conflicted | failed |
sync-budget-exhausted`, with `behind` present exactly when computable, `consumed`
present on every form (true exactly when any record in the lane's family carries
`iteration`), `baseRef` exactly when a base resolved, `baseHead` exactly when a
base head was fetched (never on a `failed` answer), `headBefore` exactly when the
lane's HEAD could be read before the act (absent, never an empty string or a
fabricated SHA, otherwise), `headAfter` exactly when `synced`, `paths` exactly
when `conflicted`, `pathsTotal` exactly when `conflicted`, `cause` exactly when
`failed`, `iteration` exactly when this lane-owned invocation completed a merge,
`recorded` on every form, and `recordedAt` exactly when `recorded`.

The `sync --open` machine answer is data-bearing with `entries`, `summary`,
`saturated` and `truncated`. It selects the active dispatch lanes that have a
recorded worktree path and the open delivery requests whose source refs map
through the declared branch convention, dedupes and sorts candidates by ref, caps
the processed set at `OPEN_SYNC_MAX_CANDIDATES` (100, the delivered
`STATUS_SOURCE_ITEM_LIMIT`), and reports a provider page at
`TRUTH_PROVIDER_LIMIT` as `saturated`. A candidate with no recorded lane worktree
is `skipped` with reason `no-lane-worktree` and is never synced in the invoking
checkout. Each other entry carries `sync` (the bounded sync fact), `verification`
(`mode` `reuse` | `run` | `none` and `passed`) and `publication` (`outcome`
`pushed` | `failed` | `none`, with the delivered lane-push cause on failure).
Each candidate lane's branch declaration, change folder, plan/contract lookup and
gate-run capsule resolve in its recorded lane worktree, not the invoking checkout,
so an unlanded lane behind the base syncs, verifies and publishes from the main
checkout. Each entry renders as one
`ref=<ref> sync=<outcome> verification=<mode> publication=<pushed|failed|none>`
line within 64 lines and 8 KiB.

`paths` is the sorted conflicted path list, truncated to the largest whole-path
prefix that fits the 1024-byte record and to at most the delivered
`MERGE_MAX_CONFLICT_PATHS` bound of 8 entries, so it never carries a partial path.
`pathsTotal` is the record's additive integer total of conflicted paths detected
before truncation, echoed by the answer and by any `--check` echo, so the answer
names how many paths `paths` does not list without inventing a field.
`sync-budget-exhausted` is an answer-only refusal: it appends no record and
answers `recorded: false` with no `recordedAt`.

## Exits

For `sync <ref>`, exit `0` for `up-to-date` and `synced`; exit `1` for
`conflicted`, `failed`, and `sync-budget-exhausted`. For `sync --open`, exit `0`
only when every entry is `synced`, `up-to-date` or `skipped`, verification passed,
and publication is `pushed` for a synced entry or `none` for any other entry; it
exits `1` user-validation data-bearing when any entry is failed, conflicted,
`sync-budget-exhausted`, skipped-refused, verification-failed or
publication-failed, and a per-ref refusal never stops later refs. A record-append
failure follows one declared split:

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
closed `cause` (exactly when `failed`), the consumed `iteration` when a
lane-owned invocation consumed one, the attempt and session identities when a lane
record was readable, and the recorded instant. A `failed` record carries `baseRef`
only when a base resolved and never carries `baseHead`; an absent `headBefore` is
a valid record. The whole payload is at most 1024 UTF-8 bytes, keeping
production-length `attemptId`/`sessionId` values; identifiers, refs, and full-hex
SHAs only, and git's failure text never enters it. A record-append failure follows
the exit split above. The record is append-only and never rewritten; replayed
reads are the same reads. Consumption is decided by any record in the family that
carries `iteration`, so a later `up-to-date` record never hides an earlier
consumed iteration.

An engine open-sync act appends to the same family with the additive optional
`trigger: "open-sync"` member and no `iteration`; a lane-owned record carries no
`trigger`. The two budgets never share consumption: `sync --open` performs at most
one bounded fetch, one behind test and one append-only merge per lane per
invocation regardless of the lane-owned `consumed` flag, so repeated landings
re-sync the same open lane without exhausting its lane-owned iteration or
admission, while `sync <ref>` on a spent lane keeps the delivered
`sync-budget-exhausted` answer with no merge and no record. Only a `synced` entry
is verified at the full tier with green gate reuse, and only a verified synced
head is published through the delivered lane push use case: one fast-forward push
plus one `delivery.dispatch.lane-push.v1` record appended after the act, reported
`pushed` only when the pushed head equals the verified head.

## Bounds

One bounded fetch (60 000 ms, one attempt, no retry), at most one completed merge,
one `dispatch.lane-sync` record per invocation that performed an act, a
record payload of at most 1024 UTF-8 bytes with at most 8 conflicted paths in the
cut prefix, and the human form within 16 lines and 2 KiB. `sync --open` processes
at most 100 candidates sorted by ref after one dedupe and one bounded provider
open-request page, with one bounded fetch, behind test and append-only merge per
candidate per invocation, one full-tier verification and one publication call per
verified synced head, and a human form within 64 lines and 8 KiB.

## The tail

After the lane-owned sync the lane runs the post-sync commit-range gate, pushes
the synced head, and reads CI through `verify gates <ref> --head <sha>` whenever
the answer carries `consumed: true` and no pull request exists yet; the same
sequence runs again on a re-entry. A conflict, a failed or unverifiable gate, a
refused push, and a red, pending, or unknown CI each stop the tail with no pull
request. A lane the engine re-synced through `sync --open` answers `up-to-date`
with `consumed: false`, so the tail takes its no-work arm — no gate, push or CI
read — because the engine already verified and published that head; a lane-owned
merge records `iteration: 1`, answers `consumed: true` and keeps the delivered
three-act tail.

## Help

Every invocation accepts `--help`; the binary also answers `--version`.
