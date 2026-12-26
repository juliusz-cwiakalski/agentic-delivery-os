# queue(1)

Status: Delivered (GH-292, M2-S15). The lifecycle verbs below are current
truth; the S18 additions keep their planned markers.

## NAME

`queue` - the M2 lifecycle completion: reason-bearing entry removal, explicit
dependency edges, and reconciliation, on top of the delivered lease release.

## SYNOPSIS

```
<binary> queue release <ref> [--holder <id>] [--park <provider-window|provider-quota|preempted-for-close-item>] [--until <iso>] [--json]
<binary> queue remove <ref> --reason <landed|abandoned|superseded|reconciled> [--json]
<binary> queue dep <ref> <on-ref> [--json]
<binary> queue dep add <ref> <on-ref> [--json]
<binary> queue dep remove <ref> <on-ref> [--json]
<binary> queue reconcile [--ref <ref>] [--json]
<binary> queue list [--product <productKey>] [--json]
```

## DESCRIPTION

The `queue` family is registered in the root listing: M1 delivered
`ready`, `list`, `plan`, `add`, `prioritize`, `dep`, `claim`, and `release`.
M2-S15 (GH-292) completed the lifecycle with three delivered additions -
reason-bearing entry removal, the explicit dependency-edge grammar, and
reconciliation - and keeps the delivered verbs and their meaning.

`release` is the delivered **lease** release. It drops the lane's lease on the
ref; the queue entry stays, and may be parked with `--park <cause>` and
`--until <iso>` (the delivered park causes are `provider-window`,
`provider-quota`, and `preempted-for-close-item`). Release never removes an
entry and takes no removal reason.

`remove` is the delivered verb that takes an entry **out** of the queue. It
requires `--reason` (`landed`, `abandoned`, `superseded`, or `reconciled`);
an unqualified removal is refused with `queue.reason-missing` at exit 1 and
nothing is appended. Removal is append-only: one `queue.removal` record
carries the ref, the reason, `recordedAt`, and the caller principal; the
entry is present iff its latest `queue.entry` append is later than its
latest `queue.removal` append in ledger position, so a removed entry leaves
every read without any record being deleted and a later re-declaration
restores it. After a squash merge and closeout the ref's entry is removed
automatically with reason `landed`, without manual action.

`queue dep <ref> <on-ref>` is the delivered two-positional add. M2-S15 made
it explicit as `dep add` and added `dep remove`; both forms edit one
dependency edge and recompute the ready set, and the two-positional spelling
stays valid with an identical payload. `reconcile` compares queue entries
with tracker truth and removes the stale ones (`deliveryState` `done` or
`canceled`) with the `reconciled` reason without editing state files by
hand. Every applied mutation publishes a `queue.graph` event; a refused
mutation and a `noop` publish nothing.

Single-flight is a per-ref admission policy across dispatch paths, not only
through the queue: the dispatch family (`dispatch run`, composed daemon
supervision claim) refuses any live same-ref lease - same or different
holder - with `queue.single-flight`, naming the holder at the envelope root
(`detail.holder`); `queue claim` renews the caller's own holder's same-ref
lease and refuses another holder's same-ref lease with the same identity; a
filled lane cap refuses the delivered `queue.lease-conflict` (above cap `1` with
`cap:<n>; live:<n>` in its bounded summary); an un-fundable declared budget and a
fresh dispatch's spent sync iteration refuse `queue.budget-unmet` and
`queue.sync-budget-exhausted` (a recorded-lane resume skips only the
consumed-iteration refusal; the admission order, unreadable-family fail-closed
refusal, per-ref scope, and error identity and table are unchanged, with no CLI
help or grammar change). The recorded-lane resume's skips-only scope is the
sync-iteration verdict alone: every other admission verdict (single flight,
declared-path overlap, unreadable scope, repository exclusivity, declared budget
and the numeric-cap fallback) still applies to a resuming lane. On the dispatch
claim's recorded-lane resume path, live-scope re-resolution runs outside the fence
(a live lease observed inside the fence whose ref is not in the pre-fence
declared-scope list returns an internal retryable non-refusal signal, never
surfaced as a refusal), every `state.store.torn` and `state.lock.busy` during lane
resolution (`existingLane`/`resolveDispatchLane`), pre-fence scope resolution
(`laneDeclaredScope`/`claimLease`) or the claim (`claimDispatchLease`) is retried
through the injected `claim-fence` delay until the queue lease TTL (90 000 ms
default) is spent, with a tear outliving the budget returning typed
`state.store.torn` (never no lane, a scope-less refusal or a fresh dispatch),
resolved overlap refuses `queue.lease-conflict` naming the overlap
(`holder`/`lease`/`heartbeatAgeMs`/`earliestTakeoverAt`/`overlap`/`shared`
detail), and another live lane's unreadable lease or declared-scope record is
tolerated while a refusal for the requesting lane's own unreadable record names
the requesting lane ref and bounded relative record key (`ref:<lane>; record:<bounded
key or source>`, no host path or secret); outside the GH-686 provisioning arm,
fresh-dispatch fail-closed admission, readable no-lane resolution and the park
stay unchanged. Under the GH-686 provisioning arm, a provisioning live lane is a
live lease whose ref has no durable `dispatch.lane` record and no durable
`dispatch.lane-worktree` record yet, or a newly claimed live lease whose
`acquiredAt` is later than the newest durable record's `recordedAt` and whose
recorded worktree path is absent on disk while re-provisioning runs; live-scope
resolution applies one precedence — a durable `dispatch.lane` record decides
from its newest record (a `worktreePath` reads that worktree and a pathless
record reads the invoking checkout regardless of any `dispatch.lane-worktree`
record), else the newest pre-session `dispatch.lane-worktree` record's
`worktreePath`; the provisioning live lane is provisioning pending, re-resolved
outside the fence through the injected `claim-fence` delay within
`queue.lease-ttl` (default 90 000 ms, existing 1 000 ms step), admitted by resolved overlap once
readable, and a still-live still-unreadable provisioning lane at the bound
refuses `queue.lease-conflict` detail `; scope:unresolved; ref:<ref>;
cause:retry-exhausted` naming the ref with no lease appended, while a genuinely
unreadable existing lane still fails closed with `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record). A
stale lease (heartbeat age at or over the TTL) is not active and keeps the
delivered takeover. This is distinct from the scheduling engine's per-pass
capacity (at most the repository's remaining lane capacity per pass).

The family is registered; the removal verb, the `dep add`/`dep remove`
spelling, and `reconcile` are delivered by GH-292 (M2-S15). See
[../entrypoint-delta.md](../entrypoint-delta.md) and the contract in
[../contracts.md](../contracts.md).

## OPTIONS

| Option | Meaning |
|---|---|
| `--holder <id>` | On `release`: the lane whose lease is released; omitted, the caller's lane is used. |
| `--park <cause>` | On `release`: park the entry with a delivered park cause (`provider-window`, `provider-quota`, `preempted-for-close-item`); S17 adds `peak-window` and `owner-hold` — see [../contracts.md](../contracts.md). |
| `--until <iso>` | On `release`: the timestamp at which the park condition is expected to clear. |
| `--reason <reason>` | Required on `remove`: `landed`, `abandoned`, `superseded`, or `reconciled`. |
| `--ref <ref>` | Scope `reconcile` to one ref. |
| `--product <productKey>` | Scope `list` to one declared product (live flag). |
| `--project <productKey>` | The permanent per-command legacy alias for `--product`; supplying both is refused through `input.value.rejected`. |
| `--json` | Emit the machine envelope. |

## OUTPUT

Text: one line per mutation with the ref, the verb, the reason or park cause,
and the resulting ready set.

Envelope `data` is per verb (additive payloads under the delivered
`delivery.result.v1` envelope; no new top-level keys):

| Verb | `data` keys |
|---|---|
| `remove` | `ref`, `result` (`removed`), `reason`, `readySet[]`, `event` (`queue.graph` topic, `remove` kind), `degraded[]` |
| `dep add` (either spelling) | the delivered mutation payload (`ref`, `entry`, `edges[]`, `result` `added`/`updated`/`noop`, `degraded[]`) |
| `dep remove` | the delivered mutation keys plus `readySet[]` and `event` (`dependency-edge` kind); an absent edge is `noop` at exit 0 |
| `reconcile` | `result` (`removed`/`noop`), `checked`, `removed[]`, `retained[]` (with observed `deliveryState`), `unobserved[]`, `readySet[]`, `truncated`, `remainder`, `degraded[]` |
| `release` | `result` (`released`/`parked`/`noop`), `lease`, optional `park`, `degraded[]` |

`event` names a topic and kind, never a sequence. The removal's event is
spelled `queue.graph/remove` — kind `remove`, never `removed` — with exactly
the payload fields `ref`, `reason`, and `recordedAt` in the removed entry's
lane. Reconcile examines at most 100 entries with one bounded tracker read
per examined entry and reports `truncated` with the exact `remainder` beyond
the cap; `--ref` examines exactly one entry.

## EXIT STATUS

| Code | Meaning |
|---|---|
| `0` | The mutation was applied, or reported no work (`noop` / `satisfied`) |
| `1` | The request was refused, including a missing removal reason or a single-flight conflict |
| `2` | A platform, state, or provider failure prevented the mutation |

## EXAMPLES

```
$ <binary> queue release GH-241 --park provider-window --until 2026-11-11T06:00:00Z
GH-241 lease released (holder lane-1); entry parked: provider-window until 2026-11-11T06:00:00Z
```

```
$ <binary> queue remove GH-241 --reason abandoned --json
{
  "schemaVersion": "delivery.result.v1",
  "runId": "run-queue-example",
  "exitCode": 0,
  "timing": { "totalMs": 10 },
  "data": {
    "ref": "GH-241",
    "result": "removed",
    "reason": "abandoned",
    "readySet": [],
    "event": { "topic": "queue.graph", "kind": "remove" },
    "degraded": []
  }
}
```

A removal without `--reason` is refused and appends nothing:

```
$ <binary> queue remove GH-241 --json
{
  "schemaVersion": "delivery.result.v1",
  "runId": "run-queue-example",
  "exitCode": 1,
  "timing": { "totalMs": 10 },
  "error": {
    "code": "queue.reason-missing",
    "category": "user",
    "retryable": false,
    "consequence": "not_landed",
    "remediationHint": "Supply `--reason` with one of the declared values (landed, abandoned, superseded, reconciled) and retry; nothing was appended.",
    "summary": "A queue removal requires a declared reason."
  }
}
```

A second dispatch against a ref with an active lane names the holder at the
envelope root and creates no session, lease record, attempt, or event:

```
$ <binary> queue claim GH-241 --holder lane-2 --json
{
  "schemaVersion": "delivery.result.v1",
  "runId": "run-queue-example",
  "exitCode": 1,
  "timing": { "totalMs": 10 },
  "detail": { "holder": "lane-1" },
  "error": {
    "code": "queue.single-flight",
    "category": "transient",
    "retryable": true,
    "consequence": "not_landed",
    "remediationHint": "Wait for the named holder's lane to end, then retry; no session, lease record, attempt, or event was created.",
    "summary": "The requested ref already has an active lane."
  }
}
```

A reconcile over tracker truth (bounded at 100 examined entries):

```
$ <binary> queue reconcile --json
{
  "schemaVersion": "delivery.result.v1",
  "runId": "run-queue-example",
  "exitCode": 0,
  "timing": { "totalMs": 10 },
  "data": {
    "result": "removed",
    "checked": 2,
    "removed": ["GH-241"],
    "retained": [{ "ref": "GH-242", "deliveryState": "in-progress" }],
    "unobserved": [],
    "readySet": [],
    "truncated": false,
    "remainder": 0,
    "degraded": []
  }
}
```

## ERRORS

| Error | Meaning | Exit |
|---|---|---|
| `queue.reason-missing` | `remove` was attempted without `--reason` | 1 |
| `queue.single-flight` | A second dispatch, or a claim under another holder, against a ref with an active lane; names the holder at the envelope root (`detail.holder`) | 1 |
| `queue.entry.unobserved` | The ref has no queue entry (absent, or already removed) | 1 |
| `queue.precondition.unmet` | A removal or claim blocked by a precondition (`lease-held`, owner hold); names the holder, appends nothing | 1 |
| `queue.lease-conflict` | A claim for another ref while a live lease is held in one repository, or a filled lane cap; above cap `1` the bounded summary reads `cap:<n>; live:<n>` and names the newest other-ref live lease; under the GH-686 provisioning arm a provisioning live lane (no durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet, or a newly claimed live lease whose `acquiredAt` is later than the newest durable record's `recordedAt` and whose recorded worktree path is absent on disk while re-provisioning runs) is provisioning pending, re-resolved outside the fence through the bounded `claim-fence` wait within `queue.lease-ttl` (default 90 000 ms), admitted by resolved overlap once readable, and refused `; scope:unresolved; ref:<ref>; cause:retry-exhausted` naming the ref with no lease appended at the bound, while a genuinely unreadable existing lane keeps `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record) | 1 |
| `queue.budget-unmet` | A `dispatch <ref>` admission the declared budget cannot fund; names the floor, the required total, and the declared balance or its absence | 1 |
| `queue.sync-budget-exhausted` | A fresh `dispatch <ref>` admission refused because the requesting ref already consumed its one sync iteration (a recorded-lane resume skips only this refusal); names the requesting ref with `lane:<ref>; iteration:<n>` in `error.summary`. That skips-only scope is the sync-iteration verdict alone: every other admission verdict still applies to a resuming lane | 1 |
| `input.value.rejected` | An out-of-vocabulary `--reason` value, a non-canonical ref, or a malformed grammar token | 1 |
| `provider.auth.rejected` | Reconcile: the tracker credential was rejected | 1 |
| `provider.outage`, `provider.quota.exceeded` | Reconcile: the tracker is unreadable or quota-exhausted; nothing is appended and nothing is removed | 2 |
| delivered `state.*` rows | The queue state cannot be read or written | 2 |

Automatic removal never fails closeout: the `queueRemoval` block reports
`removed`, `would-remove` (plan mode), `satisfied` (re-run or never-entered
ref, exit 0), or `skipped` with one of `no-merge-truth`, `lease-held`,
`state-unavailable`, `ref-not-canonical`, and the hook never changes a step
outcome or closeout's exit code.

## SEE ALSO

[queue lifecycle mutations](../contracts.md),
[auto-release flow](../architecture.md), [queue v1](../../m1/commands/queue.md)
