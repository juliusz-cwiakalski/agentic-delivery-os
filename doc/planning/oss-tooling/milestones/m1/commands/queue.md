# queue(1)

Status: `queue ready` M0 shipped (M0-S7); full queue shipped by GH-237
(M1-S17); lifecycle completion shipped by GH-292 (M2-S15). Examples
reconcile the delivered surface; scenarios SC-M1-08..11, SC-M1-17.

## NAME

`queue` - the programmatic delivery queue: dependency graph, ready set,
scheduling with single-flight and weight classes.

## SYNOPSIS

```
<binary> queue ready <ref>... (1..8 refs)
<binary> queue list
<binary> queue plan [--next <n>]
<binary> queue plan --overlap [<ref>...]
<binary> queue add <ref> [--priority <n>] [--dep <ref>]
<binary> queue prioritize <ref> <n>
<binary> queue dep <ref> <on-ref>
<binary> queue dep add <ref> <on-ref>
<binary> queue dep remove <ref> <on-ref>
<binary> queue claim [<ref>] [--holder <id>]
<binary> queue release <ref> [--holder <id>] [--park <cause>] [--until <iso>]
<binary> queue remove <ref> --reason <landed|abandoned|superseded|reconciled>
<binary> queue reconcile [--ref <ref>]
<binary> queue reconcile --leases
```

## DESCRIPTION

`queue ready` is the read-only ready-set (deps satisfied, repo free,
tier known, no owner gate, CI healthy, provider available; every
unsatisfied condition named). The queue manages scheduling:
per-repo exclusive single-flight for the operator and daemon claim, with
dispatch lanes admitted by declared-path overlap, build-weight classes
as resource classes, producers before consumers, closing beats opening,
parks that resume exactly when their condition clears, and one-shot
operation without the daemon. Mutating subcommands append intent under
the state layer's fence and land durably; no resident daemon or control
socket is required, and every successful queue/lanes payload carries
`degraded: ["daemon-unreachable"]` at exit 0 when no daemon is reachable.
`--watch` is accepted: it streams bounded daemon frames when the daemon is
reachable and degrades to bounded state polling at `daemon.watch-poll-interval`
when it is not.

The lifecycle is complete (GH-292): entries leave the queue when their work
lands, is abandoned, or is superseded — by hand through `queue remove` with a
required reason, automatically through `closeout --apply` with reason `landed`,
or through `queue reconcile` against tracker truth with reason `reconciled`.
Dependency edges are edited one edge per invocation with the explicit
`queue dep add <ref> <on-ref>` / `queue dep remove <ref> <on-ref>` grammar;
the delivered two-positional `queue dep <ref> <on-ref>` add stays valid and
behaves identically to `dep add`. Removal is append-only: an entry is present
iff its latest `queue.entry` append is later than its latest `queue.removal`
append in ledger position, so a removed entry disappears from every read
without any record being deleted, and a later re-declaration restores it.
`queue release` is unchanged: it drops the lane's lease and never removes an
entry.

The surface's integrity is proven property by property — claim, park,
reconcile, CRUD, reason-bearing removal, single-flight, and append-position
presence — each by a named suite carrying a declared control (an independent
derived comparison, or a deliberately broken double that must fail naming the
property). The proofs add no verb, record kind, state key, flag, or vocabulary
value; behaviour changes only where a control demonstrated a breach, and a
repair restores the declared sentence rather than widening it. See the
[scheduling engine specification](../../../../../spec/features/feature-scheduling-engine.md).

## OUTPUT

Text: one bounded summary plus one line per entry or action; `queue
plan` prints the next N actions with reasons. Envelope `data` (schema
`delivery.queue.v1`): `entries[]` (ref, repository, state, rankClass,
priority, weightClass, weightClassSource, deps, blocking), `leases[]`,
`weights[]`, `parks[]`, `findings[]`, `degraded[]`, `truncated`, `counts`,
and, for `plan`, `nextActions[]` with `ref`, `repository`, `rankClass`,
`reason`, `priority`, `weightClass`, `weightClassSource`, `lease`,
`blocking[]`, optional `deploy`, and optional `preemption`.

Lifecycle payloads are additive per verb, each carrying the delivered
`degraded[]`:

- `remove` → `ref`, `result` (`removed`), `reason`, `readySet[]`, `event`
  (`{ topic: "queue.graph", kind: "remove" }`), `degraded[]`.
- `dep add` (either spelling) → the delivered `add | prioritize | dep` payload.
- `dep remove` → the delivered mutation keys plus `readySet[]` and `event`
  (`{ topic: "queue.graph", kind: "dependency-edge" }`); an absent edge is
  `result: "noop"` at exit 0 with zero appends and zero events.
- `reconcile` → `result` (`removed` | `noop`), `checked`, `removed[]`,
  `retained[]` (each retained ref with its observed `deliveryState`),
  `unobserved[]` (not-found items, retained), `readySet[]`, `truncated`,
  `remainder`, `degraded[]`. A run examines at most 100 entries with one
  bounded tracker read per examined entry and reports `truncated` with the
  exact `remainder` beyond the cap.

## EXIT STATUS

0 read, landed mutation, observed-empty queue, or report-only stuck-park
finding; 1 invocation rejection (such as an unknown park cause), dependency
cycle, lease conflict, unmet claim precondition, stuck-park claim refusal, or
unobserved entry; 2 platform or state read failure, including
`list`/`plan` over unreadable, torn, or unknown-kind history.

Exit matrix for the lifecycle mutations (no exit outside {0, 1, 2} is ever
produced):

| Outcome | Identity | Exit |
|---|---|---|
| Removal applied | — (success `data`) | 0 |
| `dep remove` / `reconcile` with no work | — (success `data`, result `noop`) | 0 |
| Removal without a reason | `queue.reason-missing` | 1 |
| Second dispatch against a ref with an active lane | `queue.single-flight` | 1 |
| Removal of a ref with no entry | `queue.entry.unobserved` | 1 |
| Removal or claim blocked by a precondition (`lease-held`, owner hold) | `queue.precondition.unmet` | 1 |
| Claim for another ref while a live lease is held in one repository | `queue.lease-conflict` | 1 |
| Claim when a live lane's declared paths overlap, its scope is unreadable, or the lane cap is full without a live-scope reader; the declared budget cannot fund it; or on a fresh dispatch the requesting ref consumed its own sync iteration (a recorded-lane resume skips only that refusal). That skips-only scope is the sync-iteration verdict alone: every other admission verdict still applies to a resuming lane; under the GH-686 provisioning arm a provisioning live lane is a live lease whose ref has no durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet, or a newly claimed live lease whose `acquiredAt` is later than the newest durable record's `recordedAt` and whose recorded worktree path is absent on disk while re-provisioning runs, re-resolved outside the fence through the bounded `claim-fence` wait within `queue.lease-ttl` (default 90 000 ms), admitted by resolved overlap once readable, and refused `; scope:unresolved; ref:<ref>; cause:retry-exhausted` naming the ref with no lease appended at the bound while a genuinely unreadable existing lane still fails closed with `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record) | `queue.lease-conflict` (the overlap detail names the refs and shared paths; without a scope reader, above cap `1`, `cap:<n>; live:<n>`; the provisioning bound detail is `; scope:unresolved; ref:<ref>; cause:retry-exhausted`; a genuinely unreadable existing lane keeps `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record)), `queue.budget-unmet`, `queue.sync-budget-exhausted` (fresh dispatch detail `lane:<ref>; iteration:<n>`) | 1 |
| Out-of-vocabulary reason, non-canonical ref, malformed grammar | `input.value.rejected` | 1 |
| Cycle-closing add | `queue.dependency-cycle` | 1 |
| Tracker credential rejected during reconcile | `provider.auth.rejected` | 1 |
| Tracker unreadable or quota-exhausted during reconcile | `provider.outage`, `provider.quota.exceeded` | 2 |
| Queue state unreadable or torn | delivered `state.*` row | 2 |

## EXAMPLES

```
$ <binary> queue plan --next 3 --json
{
  "schemaVersion": "delivery.result.v1",
  "runId": "run-queue-example",
  "exitCode": 0,
  "timing": { "totalMs": 10 },
  "data": {
    "schemaVersion": "delivery.queue.v1",
    "entries": [
      {
        "ref": "GH-310",
        "repository": "github.com/owner/repo-alpha",
        "state": "ready",
        "rankClass": "merge-ready",
        "priority": 100,
        "weightClass": "standard",
        "weightClassSource": "absent",
        "deps": [],
        "blocking": []
      }
    ],
    "leases": [],
    "weights": [],
    "parks": [],
    "findings": [],
    "degraded": ["daemon-unreachable"],
    "truncated": false,
    "counts": {
      "entries": 1, "ready": 1, "held": 0, "parked": 0, "leases": 0, "parks": 0
    },
    "nextActions": [
      {
        "ref": "GH-310",
        "repository": "github.com/owner/repo-alpha",
        "rankClass": "merge-ready",
        "reason": "close-first",
        "priority": 100,
        "weightClass": "standard",
        "weightClassSource": "absent",
        "lease": { "state": "free" },
        "blocking": []
      }
    ]
  }
}
```

Dependency cycle refused (nothing appended):

```
$ <binary> queue dep GH-306 GH-307 --json
{
  "schemaVersion": "delivery.result.v1",
  "runId": "run-queue-example",
  "exitCode": 1,
  "timing": { "totalMs": 10 },
  "error": {
    "code": "queue.dependency-cycle",
    "category": "user",
    "retryable": false,
    "consequence": "not_landed",
    "remediationHint": "Remove the named cycle-creating dependency edge (the existing path is named) and retry; nothing was appended.",
    "summary": "The dependency edge would close a directed cycle."
  }
}
```

Reason-bearing removal applied (exactly one `queue.graph/remove` event later
observable in the ref's lane):

```
$ <binary> queue remove GH-310 --reason abandoned --json
{
  "schemaVersion": "delivery.result.v1",
  "runId": "run-queue-example",
  "exitCode": 0,
  "timing": { "totalMs": 10 },
  "data": {
    "ref": "GH-310",
    "result": "removed",
    "reason": "abandoned",
    "readySet": [],
    "event": { "topic": "queue.graph", "kind": "remove" },
    "degraded": []
  }
}
```

Single-flight refusal naming the holder at the envelope root (zero records,
zero events):

```
$ <binary> queue claim GH-310 --holder lane-2 --json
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

## ERRORS

`queue.dependency-cycle`, `queue.lease-conflict`,
`queue.park-condition-stuck`, `queue.entry.unobserved`,
`queue.precondition.unmet`, `queue.reason-missing`,
`queue.single-flight`, `queue.budget-unmet`, `queue.sync-budget-exhausted`
(nine queue identities). The two admission rows are raised on `dispatch <ref>`
by the in-claim order below (the sync-iteration refusal applies to a fresh
dispatch; a recorded-lane resume skips only that refusal); the skips-only scope is the sync-iteration verdict alone and every other admission verdict still applies to a resuming lane; the declared-path overlap refusal keeps the
delivered `queue.lease-conflict` identity and carries the overlapping refs and
shared paths only in its bounded detail, and a claim composed without a live-scope
reader keeps the numeric-cap behavior with `cap:<n>; live:<n>` above cap `1`. An invocation rejection
such as an unknown park cause reuses `fallback.invocation` at exit 1; an
out-of-vocabulary `--reason` value, a non-canonical ref, or a malformed
grammar token is `input.value.rejected` at exit 1; a reconcile over an
unreadable or quota-exhausted tracker exits 2 with the provider's own
`provider.outage` / `provider.quota.exceeded` identity and a rejected
credential exits 1 with `provider.auth.rejected`; unreadable lease, park,
or entry history reuses the delivered `state.*` identities at exit 2.
A watch over unreadable state exits 2 with the delivered `state.*` identity.

## Declared-path overlap and delivery order (GH-497)

`queue plan --overlap [<ref>...]` is a read-only planning read. It takes refs
that hold contracts (with no refs it reads up to sixteen queued entries and
reports each without a declaration as missing) and
returns a `delivery.queue-overlap.v1` payload: the pairwise declared-path
matrix, the shared files with the refs that declare them, the conflict-prone
flags (`protected-path`, `config`, `shared-contract`), one deterministic
delivery order, the suggested waves, the findings and the next wave.

A pair is `parallel` only when both declarations are readable and the delivered
pairwise engine finds no shared path; a missing, empty or unreadable
declaration is reported (`declaration=missing|unreadable`) and serialized in a
wave of its own with a finding, never treated as no-overlap. The order follows the
ordering the engine records and breaks ties by canonical ref text (a contract
projection carries no interactions); a ref
joins the earliest wave that holds no conflicting ref and is below the configured
`lane.max-concurrent-lanes`. The payload echoes the cap it respected, and no wave
or `nextWave` exceeds it.

The conflict-prone flags come from the surface map at the merge base; an
unreadable map is disclosed as `surface-map=unreadable` rather than read as a
clean one. Declared paths are advisory. A path changed outside a contract's declaration is a
contract revision through the `contract` family, never a silent widening. The
read resolves the same declared scope GH-472 admission uses and compares with the
same pairwise engine, so a pair the read calls parallel is admitted and a pair it
serializes is refused `queue.lease-conflict`. See the
[delivery order specification](../../../../../spec/features/feature-delivery-order.md).

## Lock-class admission and conflict verdicts (GH-439)

Admission compares each live lane's compiled scope against the requesting
compiled scope with the merge-base `lockClasses` table (the typed
`delivery.lock-classes.v1` branch in `.jaiship/config.yaml`: thirty hard
lifecycle-core patterns and fifteen soft shared-file paths, a hard match winning
over a soft match, an unmatched path resolving hard) and each lane's recorded
repository identity. A same-repository hard-locked overlap refuses
`queue.lease-conflict` with the existing bounded `overlap:<refs>;
shared:<paths>` detail and zero lease appended; a soft overlap is admitted and
reported non-gating in the claim outcome's `softOverlaps`; and a live lane
recorded in another repository contributes no lock (an absent repository
identity compares conservatively as the same repository). A contract path may
escalate a soft path to hard only with `lock: hard` and a non-empty
`lockReason`; a declaration naming `soft` or omitting or blanking `lockReason`
is refused, so a hard path is never demoted.

`queue plan --overlap [<ref>...]` reports the pairwise verdict over
same-repository ready or queued changes with additive `conflictVerdict`,
`conflictClass`, `lockClass`, `conflictReason` and `order` fields on each matrix
row and order entry: a hard overlap is `serialize` with deterministic order
(earliest stored contract write first, lexicographic ref tie-break; argument
order never changes the result), a soft write overlap is `parallel` with
advisory order, a soft one-writer/one-reader overlap is
`parallel`/`read-only-overlap`, and two reads or no overlap is disjoint. Shared
writes under `tests/` classify as `test-overlap`, lockfiles and generated
inventories as `generated-or-lockfile`, and the rest as `write-overlap`; the
same relative path in unrelated repositories is not a conflict
(`different-repository`). The existing fail-closed unreadable-scope,
`repo-exclusive`, single-flight, numeric-cap, budget, sync-budget and GH-686
provisioning verdicts stay unchanged.

## SEE ALSO

[lanes.md](lanes.md), [status.md](status.md),
[scheduling engine specification](../../../../../spec/features/feature-scheduling-engine.md)

## Shipped contract (GH-237)

The full family ships as `ready`, `list`, `plan`, `add`, `prioritize`, `dep`,
`claim`, and `release`. `ready` is unchanged; GH-292 extends the family with
`remove`, the `dep add`/`dep remove` grammar, and `reconcile`
([Shipped contract (GH-292)](#shipped-contract-gh-292)).

```
<binary> queue list
<binary> queue plan [--next <n>]
<binary> queue add <ref> [--priority <n>] [--dep <ref>]
<binary> queue prioritize <ref> <n>
<binary> queue dep <ref> <on-ref>
<binary> queue claim [<ref>] [--holder <id>]
<binary> queue release <ref> [--holder <id>] [--park <cause>] [--until <iso>]
```

`--watch` is accepted on `queue` (GH-238) as an additive flag. With a reachable
daemon the invocation subscribes to the closed `queue` topic, prints one bounded
initial snapshot, then one deduplicated bounded event frame per line, and exits
0 on interruption. With no reachable daemon it enters declared degraded polling
at `daemon.watch-poll-interval`, names `daemon-unreachable`, prints only changed
snapshots, and exits 0; unreadable state exits 2 with the delivered `state.*`
identity.

Machine envelopes follow the contract-level shapes:

- `list` → `entries[]`, `leases[]`, `weights`, `parks[]`, `findings[]`,
  `degraded[]`, `truncated`, `counts`. The entry `repository` field is the
  normalized `host/owner/name` key; the recorded root is internal and never
  rendered.
- `plan [--next n]` → the same collections plus `nextActions[]` with `ref`,
  `repository`, `rankClass`, `reason`, `priority`, `weightClass`,
  `weightClassSource`, `lease`, `blocking[]`, optional `deploy`, optional
  `preemption`.
- `add | prioritize | dep` → `ref`, `entry`, `edges[]`, `result`
  (`added`/`updated`/`noop`), `degraded[]`.
- `claim` → `result` (`claimed`/`renewed`/`taken-over`), `selectedRef`, `lease`,
  `action`, `degraded[]`.
- `release` → `result` (`released`/`parked`/`noop`), `lease`, optional `park`,
  `degraded[]`.

Exit projection: `0` computed/read/landed/observed-empty/report-only stuck-park
finding; `1` invocation rejection, dependency cycle, lease conflict, unmet
precondition (including no eligible action), stuck-park refusal on a claim, or
unobserved entry; `2` platform/provider/unverified state read, including
`list|plan` when lease or park history is unreadable, torn, or of unknown kind.
A daemon-down successful mutation lands durably and carries
`degraded: ["daemon-unreachable"]` at exit 0; a refused mutation projects only
its exit-1 identity.

`release --park <cause>` accepts exactly `provider-window`, `provider-quota`,
and `preempted-for-close-item`. Causes and condition types are two distinct
closed sets paired one-to-one: cause `preempted-for-close-item` pairs with
condition type `preemption`. A condition-type or unknown token is an invocation
rejection at exit 1 and appends nothing. With `--park`, the park record is
appended first; if the lease-release append then fails, a compensating
`queue.park` record with `recoveryState: released` withdraws the park and the
command returns the classified state failure. `--until <iso>` supplies the
absolute window expiry for `--park provider-window`, where it is required; a
missing `--until` or an `--until` paired with another park cause is refused
through `fallback.invocation` at exit 1 and appends nothing.

The lane park vocabulary is nine causes (`QUEUE_PARK_CAUSES`, GH-421 and
GH-557): the delivered six plus `quota-exhausted`, `balance-below-floor`, and
the ninth cause `maintenance`. `quota-exhausted`
pairs with the expiry-carrying condition `provider-window` and requires
`--until` at its limit reset; `balance-below-floor` pairs with the no-expiry
condition `provider-quota` and refuses `--until` (its wait is classified and
has no automatic resume); `maintenance` rides the expiry-carrying condition
`provider-window` with `until` at the operator-declared end and is written by
`dispatch stop --cause maintenance --until <iso>` only, so
`queue release --park maintenance` is refused by name
(`park-maintenance-dispatch-stop-only`) before any read or write. The release
grammar is identical in the edge layer
and the command layer. On `queue list` / `queue ready`, an active or stuck park
keeps rendering its specific park reason (`peak-window`, `owner-hold`,
`quota-exhausted`, `balance-below-floor`, `maintenance`) and does not inherit
the masking
`owner-hold` reason.

## Shipped contract (GH-292)

The lifecycle completion ships `queue remove`, the explicit
`queue dep add` / `queue dep remove` grammar over the preserved
two-positional add, and `queue reconcile`:

```
<binary> queue remove <ref> --reason <landed|abandoned|superseded|reconciled>
<binary> queue dep add <ref> <on-ref>
<binary> queue dep remove <ref> <on-ref>
<binary> queue reconcile [--ref <ref>]
```

Removal reasons are a closed four-value vocabulary: `landed`, `abandoned`,
`superseded`, `reconciled`. `--reason` is required on `remove`: a missing
flag is `queue.reason-missing` at exit 1 and an out-of-vocabulary value is
`input.value.rejected`; both append nothing. An accepted removal appends the
delivered park-withdrawal record first when a park is active, then one
`queue.removal` record, inside one fenced transaction, and replaces the
derived document only after verification; no record is ever deleted, edited,
or re-keyed. Removing a ref with no entry is `queue.entry.unobserved`; a
removal blocked by a live lease is `queue.precondition.unmet` with blocking
reason `lease-held`, naming the holder, releasing nothing. Removal is
non-cascading: a dependent keeps its edge and is held
`dependency-unobserved`, with no record appended for it. Re-declaring a
removed ref restores the entry (the presence rule is ledger position, not
`recordedAt` text).

Automatic removal: after a squash merge and an observed merged delivery
request, `closeout --apply` appends the `landed` removal inside the fence
closeout already holds, after the closeout writes. It is a non-step data
block: `queueRemoval` reports `removed` / `would-remove` (plan mode) /
`satisfied` (re-run over a removed or never-entered ref, exit 0) /
`skipped` with the closed skip reasons `no-merge-truth`, `lease-held`,
`state-unavailable`, `ref-not-canonical`. The hook never changes a step
outcome or closeout's exit code.

Reconcile: `queue reconcile [--ref <ref>]` reads each examined entry's
tracked work item through the injected tracker read and removes exactly the
stale entries — normalized `deliveryState` `done` or `canceled` — with
reason `reconciled`, under the same F-1 invariants as a manual removal. Open
states (`backlog`, `ready`, `in-progress`, `in-review`) are retained with
their observed state; a not-found item is retained and reported
`unobserved`; an unreadable tracker appends nothing, removes nothing, and
exits on the provider's own identity. The read is one bounded call per
examined entry,
sequential, no retry, no pagination, capped at 100 entries with `truncated`
and an exact `remainder`; a repeat run over reconciled entries exits 0 and
reports the second observation truthfully.

Orphan leases: `queue reconcile --leases` sweeps the lease ledger under one
bounded fence and releases a lease only when its ref has no queue entry AND
either its heartbeat is at or beyond its own TTL or no live `dispatch.lane`
record names the ref. A lease whose ref still has an entry is retained, and so
is a fresh lease whose lane record is live — a removed entry on a running lane
is never an orphan. Each release appends the delivered `released` record; a
second run finds no candidate and appends nothing, and the sweep performs zero
tracker reads. `--ref` and `--leases` together are refused as
`input.value.rejected`.

Per-ref single-flight precedence (distinct from the scheduling engine's
per-pass capacity — at most the repository's remaining lane capacity per pass —
and from the lane lease and its cap, both described below). Every
requester/live-lease pair
has exactly one outcome:

| Path | Live lease state | Outcome |
|---|---|---|
| dispatch family (`dispatch run`, composed daemon supervision claim) | recorded ref = requested ref, any holder | refused `queue.single-flight` at exit 1, envelope-root `detail.holder` names the holder; zero records, zero events |
| dispatch family | a live lane's declared paths overlap the request, a genuinely unreadable existing live lane's contract or plan cannot be read, or a provisioning live lane under the GH-686 provisioning arm (a live lease whose ref has no durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet, or a newly claimed live lease whose `acquiredAt` is later than the newest durable record's `recordedAt` and whose recorded worktree path is absent on disk while re-provisioning runs, re-resolved outside the fence through the bounded `claim-fence` wait within `queue.lease-ttl` with live-scope precedence newest `dispatch.lane` record deciding — `worktreePath` reading that worktree, a pathless record reading the invoking checkout regardless of any `dispatch.lane-worktree` record — else newest pre-session `dispatch.lane-worktree` record's `worktreePath`) is still live and unreadable at the bound | refused `queue.lease-conflict` at exit 1, the bounded detail naming the overlapping refs and shared paths, or the unreadable or `repo-exclusive` scope, or `; scope:unresolved; ref:<ref>; cause:retry-exhausted` for the provisioning bound with no lease appended, while the genuinely unreadable existing lane keeps `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record) |
| dispatch family | live lane count ≥ `lane.max-concurrent-lanes` when the claim is composed without a live-scope reader | refused `queue.lease-conflict` at exit 1; above cap `1` the detail appends `cap:<n>; live:<n>` and names the newest other-ref live lease |
| dispatch family | a fresh dispatch whose requesting ref consumed its own sync iteration (a recorded-lane resume skips only this refusal). That skips-only scope is the sync-iteration verdict alone: every other admission verdict still applies to a resuming lane | refused `queue.sync-budget-exhausted` at exit 1, naming the requesting ref with detail `lane:<ref>; iteration:<n>` |
| dispatch family | the declared budget cannot fund a further lane | refused `queue.budget-unmet` at exit 1, naming the floor, the required total, and the declared balance or its absence |
| dispatch family | nothing live, or a stale lease on the requested ref | `claimed` (one `acquired` record), or `taken-over` + incident evidence for a stale lease |
| `queue claim` | same ref, caller's own holder | `renewed` (one record, no session, no `detail`) |
| `queue claim` | same ref, another holder | refused `queue.single-flight` at exit 1, envelope-root `detail.holder` |
| `queue claim` | other ref, any holder | refused `queue.lease-conflict` at exit 1, the lease's recorded ref unchanged |
| `queue claim` | no live lease | `claimed` (one `acquired` record) |
| `queue claim` | stale lease | `taken-over` + incident evidence |

A refusal appends nothing and publishes no event. For the dispatch family the
verdict is decided **inside** the claim, from the live lease observed atomically
with the claim's own append, so no second dispatch can slip between a check and
the claim; store-fence contention is waited out through the injected delay within
the lease TTL and then re-decided, and a fence that never frees returns its typed
`state.*` row. An admission outcome is always one of the declared verdicts and is
never surfaced as `fallback.internal`. The holder is named through the additive
optional command-declared `detail` object on the failure-envelope root
(`detail.holder`, single line, ≤ 128 characters, identifiers only);
`CommandResultError` keeps exactly its six fields, and `error.detail` is not a
placement (TDR-0027). Stale means heartbeat age at or over the lease TTL, so a
crashed session keeps the delivered stale takeover on every path instead of
refusing. Renewal is narrowed to one (repository, ref, holder): a same-holder
claim for a different ref refuses `queue.lease-conflict`, and the lease's
recorded ref is never rewritten. The direct `claimQueueLease` seam keeps its
delivered same-holder/same-ref renewal, and the dispatch caller never renews.

**The lane lease and its admission.** A dispatch lane acquires a `worktree`-scope
lease under the per-lane key `queue.leases:<repository>#<ref>`; the operator
`queue claim` and the daemon keep the `repo-exclusive` lease under the repository
key and stay at most one lane per repository. The fold yields at most one active
lease per `(repository, work item)`, and a live `repo-exclusive` lease fills every
lane slot. A composed dispatch claim resolves every live lane's declared paths
before the fence (each live lease's ref is read from that lane's recorded
worktree; the requesting ref reads the invoking checkout) and admits a disjoint
lane independent of the numeric cap; two lanes whose declared paths overlap
serialize, and a genuinely unreadable existing lane (a durable record whose
recorded worktree is absent where the live lease does not postdate the newest
durable record, or whose contract or plan exists but cannot be read) fails
closed, while a prep lane with no contract and no plan contributes no paths.
Under the GH-686 provisioning arm, a provisioning live lane is a live lease whose
ref has no durable `dispatch.lane` record and no durable `dispatch.lane-worktree`
record yet, or a newly claimed live lease whose `acquiredAt` is later than the
newest durable record's `recordedAt` and whose recorded worktree path is absent
on disk while re-provisioning runs; live-scope resolution applies one precedence
— a durable `dispatch.lane` record decides from its newest record (a
`worktreePath` reads that worktree and a pathless record reads the invoking
checkout regardless of any `dispatch.lane-worktree` record), else the newest
pre-session `dispatch.lane-worktree` record's `worktreePath`; a provisioning
live lane is provisioning pending, re-resolved outside the fence through the
injected `claim-fence` delay (existing 1 000 ms step) within `queue.lease-ttl`
(default 90 000 ms), admitted by resolved overlap once readable, and a still-live
still-unreadable provisioning lane at the bound refuses `queue.lease-conflict`
detail `; scope:unresolved; ref:<ref>; cause:retry-exhausted` naming the ref with
no lease appended, while a genuinely unreadable existing lane still fails closed
with `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record). The
cap is `lane.max-concurrent-lanes` (positive integer, shipped default `1`): it is
the resource bound for overlapping admission and the refusal bound for a claim
composed without a live-scope reader. The budget is
`lane.min-paid-balance-per-lane` (floor, default `0`) with the
operator-declared `lane.paid-balance` (absent by default): a positive floor
admits a further lane only when the declared balance is at least
`floor × (live + 1)`, with the live count starting at `0`. A ref's own sync
iteration is read from one bounded `dispatch.lane-sync` family read; any record
carrying `iteration` marks that ref's iteration spent, another live ref's
consumption never refuses this claim, and an unreadable family fails closed with
the delivered `state.*` identity. A recorded-lane resume predicate
(`--resume-prompt` plus a resolved recorded lane carrying a session identity)
skips only the consumed-iteration refusal; a fresh dispatch keeps
`queue.sync-budget-exhausted` with `lane:<ref>; iteration:<n>` in
`error.summary`, and the admission order, error identity and table are unchanged
with no CLI help or grammar change. The recorded-lane resume's skips-only scope is
the sync-iteration verdict alone: every other admission verdict (single flight,
declared-path overlap, unreadable scope, repository exclusivity, declared budget
and the numeric-cap fallback) still applies to a resuming lane.

For a recorded-lane resume (`lane.resume` true), the live declared-scope read stays
outside the fence: a live lease observed inside the fence whose ref is not in the
pre-fence declared-scope list returns an internal retryable non-refusal signal
(`resume.scope-refresh`) — never surfaced as a refusal or as `queue.lease-conflict
scope:unresolved` — and the production `claimLease` composition re-resolves all
live lane declared scopes outside the fence from each lane's recorded worktree and
re-calls the claim; a repeated live-scope miss that exhausts the budget returns the
typed `queue.lease-conflict scope:unresolved` refusal naming the offending live
lane, never `fallback.internal`. Every `state.store.torn` or `state.lock.busy`
during lane resolution (`existingLane`/`resolveDispatchLane`), pre-fence scope
resolution (`laneDeclaredScope`/`claimLease`) or the claim (`claimDispatchLease`)
is retried through the injected delay with reason `claim-fence` until the queue
lease TTL (90 000 ms default) is spent, budget-alone; a tear outliving the budget
returns typed `state.store.torn`, never no lane or a fresh dispatch, while a
readable no-lane ledger still resolves `undefined`. Another live lane's unreadable
lease record (wrong kind or invalid payload under `queue.leases:<repository>#<ref>`)
or unreadable declared-scope record contributes no scope to a resuming lane;
resolved overlapping scopes still refuse `queue.lease-conflict` naming the overlap
in the bounded detail (`holder:<holder>; lease:<leaseId>; heartbeatAgeMs:<n>;
earliestTakeoverAt:<iso>; overlap:<sorted refs>; shared:<sorted paths>`); a refusal
concerning the requesting lane's own unreadable record names the requesting lane
ref and bounded relative record key or source (`ref:<lane>; record:<bounded key or
source>`, no host path or secret). Outside the GH-686 provisioning arm,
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
`queue.lease-ttl` (default 90 000 ms), admitted by resolved overlap once
readable, and a still-live still-unreadable provisioning lane at the bound
refuses `queue.lease-conflict` detail `; scope:unresolved; ref:<ref>;
cause:retry-exhausted` naming the ref with no lease appended, while a genuinely
unreadable existing lane still fails closed with `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record). A cap above `1` with
`lane.disable-worktrees: true` is refused at configuration validation with
`config.value.invalid` naming `lane.max-concurrent-lanes` (the worktree guard). A
work item whose plan declares two or more member repositories is refused
`dispatch.multi-repository-unsupported` after one bounded local plan read, before
the claim.

## HELP

`<binary> queue --help` prints usage, options, at least one example, exit codes,
and a see-also pointer. Root `<binary> --help` and `<binary> --version` are
self-description only: zero state, network, git, or configuration reads and
zero writes. The executable is a non-installed Bun bin; see the
[man page](../man-page.md).


## Owner hold

While an owner hold is active, `queue list` and `queue plan` carry the additive
optional `ownerHold` member (`source`, optional `reason`) and no next action;
`owner-hold` is prepended to every gated entry's ordered blocking list,
including active and stuck park entries, whose state and park reason are
preserved. `lanes` renders exactly one reason from `blocking[0]`: a gated entry
that is not an active or stuck park shows `owner-hold` and masks its more
specific idle reason, while an active or stuck park lane keeps rendering its
park reason; `queue list` retains the full ordered `blocking[]`. `queue ready` is
unchanged and carries no hold.

`queue claim <ref>` and `queue claim` with no ref both refuse
`queue.precondition.unmet` with the blocking-reason token exactly `owner-hold`
before ref selection, so the no-ref form never returns `no-eligible-action`.
The bounded detail names the source and optional reason, for example
`owner hold active (marker): peak-hour cost pause`. The refusal exits `1`, appends
zero records, and is a classified user-validation refusal: callers that want
deferral semantics treat `owner-hold` as wait/do-not-abort. The fenced claim
refuses before acquiring the fence. `queue add`, `queue prioritize`, `queue dep`,
and `queue release` still work while held; the mutating park-recovery pass is
skipped.

The hold is resolved from `<PREFIX>_OWNER_HOLD` and the host-wide marker
`<host root>/owner-hold`, where the host root is an absolute `<PREFIX>_STATE_DIR`
when set and otherwise `<home>/<stateDirectoryName>`; there is no marker-path
override, and the hold never narrows to one product. The hold adds no new
command, no new flag, no new `--park` cause, and no new exit code.
