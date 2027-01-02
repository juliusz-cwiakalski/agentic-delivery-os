# lanes(1)

Status: shipped by GH-237 (M1-S17); `--watch` is accepted by GH-238 (M1-S18);
the lane-scoped held state and bounded held block are delivered by GH-568;
the additive `switched` lane fact and the lane seat-switch/park causes are
delivered by GH-421 (TDR-0103); the `parked:maintenance` cause, the open-pause
fact and parked time are delivered by GH-557.

## NAME

`lanes` - the lane plan view: what is delivering, what is idle and why.

## SYNOPSIS

```
<binary> lanes list|show <ref> [--json]
```

`--watch` is accepted: with a reachable daemon the invocation subscribes to the
closed `lanes` topic, prints one bounded initial snapshot, then one deduplicated
bounded event frame per line, and exits 0 on interruption. With no reachable
daemon it enters declared degraded polling at `daemon.watch-poll-interval`,
names `daemon-unreachable`, prints only changed snapshots, and exits 0; unreadable
state exits 2 with the delivered `state.*` identity.

## DESCRIPTION

Read view over lanes: state (delivering, idle-with-reason, parked,
merge-ready, in-review, failed, and the lane-scoped closed state held for an
active held landing), lease scope and holder, restart counters,
resume-amplification signal. A held-landing lane carries an optional bounded
held block (`headSha`, `heldSince`, `ageMs`, `budgetSeconds`, `failingChecks`,
`failureClass`, and `wakeQuestionId` when the budget wake question was
appended); `lanes show <ref>` returns the lane's held detail. Lane state held is
distinct from queue entry state held (produced by unmet dependencies and scheduling holds)
and from the
`lease-held` idle reason, which are unchanged. `--watch` streams bounded daemon
frames when the daemon is reachable and declares degraded bounded polling
when it is not.

## OUTPUT

Text: one line per lane with state and reason. Envelope `data` (schema
`delivery.lanes.v1`): `lanes[]` (`id`, `ref`, `state`, `reason`, `lease`,
`leaseScope`, `restarts`, `amplification`, `amplificationWarning`,
`weightClass`, and the additive optional `leaseHolder`, `worktreePath`, `until`,
`behind`, `held`, `seatBounds`, `seats`, `seatVerification`, `switched`,
`openPause`, and `parkedMs`),
`findings[]`,
`degraded[]`, `truncated`, and `counts` (including `counts.held`, counting only
lanes in state held).

`held` is the additive bounded held block (GH-568) carried by a lane whose
newest `merge.held-landing` record at the evaluated head has status held; it
carries `headSha`, `heldSince`, `ageMs`, `budgetSeconds`, bounded
`failingChecks`, `failureClass`, and optional `wakeQuestionId`, and is present
only on a lane in state held. A cleared record removes both the state and the
block. The lanes projection reads the held records and never evaluates CI or
appends a record; queue entry state held and the `lease-held` idle reason stay
unchanged.

`switched` is the additive optional lane fact (GH-421): present when the
lane's newest record carries open `seatSwitches` entries, it names the lane's
current effective seats derived from those entries (seat, provider, model,
profile, substituted, bound provider). It is absent, byte-identically, when no
switch is open. A lane parked with cause `peak-window`, `quota-exhausted`, or
`balance-below-floor` renders `parked:<cause>`; `balance-below-floor` carries
no expiry (`until` absent), while `quota-exhausted` carries its limit reset as
`until`. The closed nine-cause park vocabulary also renders
`parked:owner-hold` (no expiry) and `parked:maintenance` (its operator-declared
end as `until`, written by `dispatch stop --cause maintenance --until <iso>`).
A lane with an open pause carries the additive optional `openPause` fact
(`cause`, `startedAt`, optional `until` where the park declares an end) and
`parkedMs` whole milliseconds from the pause start to the fold's clock for
every cause; the human line appends
`openPause=<cause>@<startedAt>[ until=<iso>]` and `parkedMs=<n>`, and both are
absent with no open pause.

`behind` is the additive advisory boolean (GH-412): `true` when the lane's branch
does not contain the base head its newest `dispatch.lane-sync` record fetched (and
otherwise the local head of the lane record's `baseRef`). It is present exactly
when computable, costs at most one bounded lane-sync family read per answer
(taken only when a listed lane has a worktree path) and at most two bounded
read-only local git invocations per lane, and carries no merge authority. A lane
whose fact is absent renders byte-identically to a lane without it.

`seatBounds` is the additive bounded summary (GH-422) of a lane's record-only seat
binding: `bound` (the seats the lane binds), `diverged` (its differing
`(attempt, session, agent)` identities in the stored fold, so a seat that ran two
models counts once), `verifiedAt` when a verification record exists, and
`entriesOmitted` when the newest record's own entry bound cut its entry set —
`diverged` is the fold over the KEPT entries, so beside `counts` it is a lower
bound and never the whole pass. It is two integers, one optional instant and that
optional counted cut, and it carries no array member, so it can never grow with the
lane's session count; it renders as a `seatBounds=bound:…,diverged:…,verifiedAt:…`
suffix on the lane's own line, with `,entriesOmitted:…` appended when the cut is
present. The summary is present for every lane that carries a recorded seat set
or a stored verification and absent, byte-identically, for a lane with neither.
The per-seat list (`seats`, bounded at 32 with the record's
own counted truncation) and the stored verification's entries (`seatVerification`,
at most 64) ride the `lanes show <ref>` lane only, together with that record's
counted `walkTruncation` (`bound`, `read`, `omitted`) when the identity-only walk
reached its declared 1,024-session bound; `lanes list` strips them, so the
list form stays a bounded table. The join costs at most one bounded
`dispatch.seat-binding` family read per answer, taken only when at least one listed
lane carries a recorded set or a nomination; a lane population with neither pays
none and renders byte-identically to the delivered output.

## EXIT STATUS

0 read, observed-empty, or an interrupted watch; 1 invocation refusal or an
unobserved ref from `show`; 2 collection impossible or unreadable state on a
watch.

## EXAMPLES

```
$ <binary> lanes list --json
{
  "schemaVersion": "delivery.result.v1",
  "runId": "run-lanes-example",
  "exitCode": 0,
  "timing": { "totalMs": 10 },
  "data": {
    "schemaVersion": "delivery.lanes.v1",
    "lanes": [
      {
        "id": "GH-320", "ref": "GH-320", "state": "delivering",
        "lease": "lease-GH-320", "leaseScope": "repo-exclusive",
        "restarts": 1, "amplification": 2, "weightClass": "standard"
      },
      {
        "id": "GH-321", "ref": "GH-321", "state": "parked",
        "reason": "parked:provider-quota",
        "restarts": null, "amplification": null,
        "amplificationWarning": "economics-underivable",
        "weightClass": "standard"
      }
    ],
    "findings": [],
    "degraded": ["daemon-unreachable"],
    "truncated": false,
    "counts": { "lanes": 2, "delivering": 1, "idle": 0, "parked": 1, "failed": 0 }
  }
}
```

`--watch` with no reachable daemon (declared degraded polling, exit 0):

```
$ <binary> lanes list --watch --json
{
  "schemaVersion": "delivery.result.v1",
  "runId": "run-lanes-example",
  "exitCode": 0,
  "timing": { "totalMs": 10 },
  "data": { "watch": true, "topic": "lanes" }
}
{"kind":"event","type":"frame","topic":"lanes","cursor":0,"degraded":["daemon-unreachable"],"data":{"lanes":1}}
{"kind":"event","type":"frame","topic":"lanes","cursor":1,"degraded":["daemon-unreachable"],"data":{"lanes":2}}
```

## ERRORS

`status.collector.lanes.unavailable` (declared, never a silent zero) and
`queue.entry.unobserved` for `lanes show <ref>`.

## SEE ALSO

[queue.md](queue.md), [spend.md](spend.md),
[scheduling engine specification](../../../../../spec/features/feature-scheduling-engine.md)

## Shipped contract (GH-237)

`lanes list` and `lanes show <ref>` fold queue entries, leases, parks, and the
economics view. Lane identity is the canonical work-item ref. The closed state
set is `delivering`, `idle-with-reason`, `parked`, `merge-ready`, `in-review`,
`failed`, `held`; an idle reason is a declared token (including `lease-held`),
and a parked reason is `parked:<cause>` over the closed nine-cause set,
including `parked:maintenance` (GH-557). The lane
state held is the lane-scoped held-landing state and never changes the queue
entry state held. Each lane carries its lease holder
and scope when held, `restarts` and `amplification` from the delivered economics
fold (`null` plus a warning when underivable), its weight class, and the additive
optional `leaseHolder`, `worktreePath`, `until`, `behind`, `held`, `seatBounds`,
`seats`, `seatVerification`, `switched`, `openPause`, and `parkedMs` facts
(GH-412, GH-422, GH-568, GH-421, GH-557).

Machine envelope: `lanes[]`, `findings[]`, `degraded[]`, `truncated`, `counts`.
An empty queue is an explicit observed-empty with counts. `show` returns one
lane or `queue.entry.unobserved` at exit 1. An unreadable queue store projects
`status.collector.lanes.unavailable` at exit 2, never a zero-lane view.

`--watch` is accepted as an additive flag (GH-238). With a reachable daemon the
invocation subscribes to the closed `lanes` topic and streams bounded event
frames; with none it enters declared degraded polling at
`daemon.watch-poll-interval`, names `daemon-unreachable`, prints only changed
snapshots, and exits 0 on interruption. Live streaming is the resident daemon's
surface, and an absent daemon is always declared, never hidden.

## HELP

`<binary> lanes --help` prints usage, options, at least one example, exit codes,
and a see-also pointer. Root `<binary> --help` and `<binary> --version` are
self-description only: zero state, network, git, or configuration reads and
zero writes. The executable is a non-installed Bun bin; see the
[man page](../man-page.md).
