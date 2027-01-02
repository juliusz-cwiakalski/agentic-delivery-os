# dispatch(1)

Status: M1 delivered (M1-S9; harness adapters M1-S11). Implemented contract;
see [../contracts.md](../contracts.md) and [../test-scenarios.md](../test-scenarios.md).

## NAME

`dispatch` - deliver one change through the lifecycle, beside then in place of
the bash stack.

## SYNOPSIS

```
<binary> dispatch <ref> [--harness <name>] [--resume-prompt <text>]
<binary> dispatch wave <ref>... (1..16 refs)
<binary> dispatch dual-run summary --repo <repo>
<binary> dispatch dual-run resolve <divergence-id> --note <text>
<binary> dispatch handover <repo> [--revert]
<binary> dispatch status <ref> [--json]
<binary> dispatch log <ref> [--tail <n>] [--json]
<binary> dispatch is-delivering [<ref>] [--json]
<binary> dispatch last-message <ref> [--json]
<binary> dispatch stop <ref> --cause <cause> [--until <iso>]
<binary> dispatch stop --all --cause <cause> [--until <iso>]
<binary> dispatch --help
<binary> dispatch --version
```

## DESCRIPTION

Admission (GH-420) refreshes provider observations through the shared refresh
seam over preference-chain profile providers before nominating, reusing only
observations valid under the validity-aware rule (age < maxAgeSeconds AND
condition valid: clear and floor failures to maxAgeSeconds, provider-outage below
the 300s failure park TTL, credential failures below the 900s credential park
TTL, parked quota token-limit only before its governing reset, with reset_missing
stale) so a failure past its park TTL or parked observation at or after its
governing reset is re-probed even while younger; it derives history-derived
projection samples from persisted `provider.observation` history with the
profile's effective projection rules and no production injection, reuses a
reusable observation with zero fetch and fails closed on outage, auth or malformed
responses; `dispatch status` renders the nominated `providerProfile` beside an
additive `providerObservation` summary (`providerName`, `observedAtMs`/`observedAt`,
`ageSeconds`, `maxAgeSeconds`, `condition`, `limits` with reset evidence) joined
from the lane record and `provider.observation` observation ledger, while
pre-change records render source values unchanged. The existing credential preflight stays after nomination
and before owner-hold and the lease claim, appending no record on refusal; the
master-plan decision 54 change-artifact preflight re-run is already delivered in
the workflow, CLI and review docs and is not reimplemented here. The committed
three-profile policy includes the subscription-only profile and preference chain
`[delivery, subscription, paid]`; `quota-headroom` parks, projection verdicts and
the observation ledger are described in the provider and peak-pausing specs.
GH-599 review role-launch seat resolution and running-lane re-resolution are out
of scope.

Lane survival (GH-421, TDR-0103): the dispatch-owned watch is the shared
switch-or-park decision layer (`decidePeakWatch`) with the admission profile
engine's seat-substitution seam injected from the app caller. When a seat's
bound provider is affected by a peak window, `quota-exhausted` or
`balance-below-floor`, the watch first moves the affected seat to the next
eligible profile for every session spawned after the switch (one bounded-grace
stop and preserved-state restart on that seat's substitute model in the same
branch and worktree, one `dispatch.attempt/switched` event under taxonomy v3,
additive bounded `seatSwitches` on the lane record with cap
`DISPATCH_MAX_SEAT_SWITCHES = 8`, and a return to the bound provider between
sessions when the condition clears — never mid-session). Each affected seat
binds its own substitute and the switch set is all-or-nothing per lane per
observation; only the running session's own seat decides its stop, an
unaffected healthy session keeps running, and every decision reaches
`onSeatSwitch` so each later spawn carries each switched seat's own model. Only
when no profile supplies a substitute does the lane park:
`peak-window` with `until` at the effective window end, `quota-exhausted` with
`until` at the limit reset, or `balance-below-floor` with no expiry and no
automatic resume. Production injects `seatSubstitute`, `conditionsFor`,
`availabilityFor` and `unexpiredStandingPark` and resolves profile context per
spawn or seat switch, carrying the substituted seat model, with one active
substitution per switched seat recorded through `onSeatSwitch`; `conditionsFor` is
bound over the recorded provider ledger (`provider.park` active views and the
latest verified `provider.observation` record per provider: `quota-exhausted`
with its reset expiry, `balance-below-floor` with no expiry) and its
standing-park (`unexpiredStandingPark`, `parkedRefs`) and resume
`availabilityFor` closures cover all three causes. The resident daemon's
production composition mounts `peakPause` through `daemon-compose` in
supervise-only mode carrying the watch half of the port only (no restart
callback or window-end resume half-ports); production composes no lane executor
and creates no delivering `daemon.lane` record, so that mount observes no
in-flight `daemon.lane` lane in production today. `dispatch status` carries additive `switched` facts
derived from open `seatSwitches` and the park fact over the closed five lane
park causes (`peak-window`, `quota-exhausted`, `balance-below-floor`,
`owner-hold`, `maintenance`).

Spawns or resumes the lifecycle session for one change through the configured
harness adapter, watches it with progress-based liveness, classifies the outcome
through the shared classifier, and derives the result from artifact, tracker,
ledger, and CI truth rather than from an exit code. One invocation owns a bounded
loop of session iterations. The derivation is one total order: a spawn failure is
`failed`, a resume refused as uneconomical is `failed`, a tracker-done work item
is `merged` (corroborated by the tracker fact alone), a blocking tracker state is
`blocked`, an open pull request is `pr-open` or `pr-open-unverified`, an
already-merged pull request is `merged`, commits with complete pm-notes are
`finished`, commits with incomplete or absent pm-notes are `partial`, and no
commits with no pull request and a readable non-done non-blocked tracker is
`noop-lane-nothing-to-do`. Unreadable truth is `state-unverified`; an exit-0
session with no decisive artifact and an unreadable tracker is never a success.

A fresh spawn runs as the `pm` agent with the deterministic `ticket-<REF>` title
and the delivery-lifecycle prompt built for the reference and the base branch.
Those three facts are internal composition facts: they add no flag, argument, or
output key, and a resume carries no title.

The watch polls the harness liveness source at the `lane.liveness-interval`
cadence while collection is pending and carries the previous observation, so a
stall needs two consecutive sourced evaluations with no advance. A stall is a
current-state verdict, not a latch: a later `progressing` observation clears it.
A stall that is still current when evidence collection resolves, or a
harness-reported timeout, is restart-eligible; a clean session exit is always
terminal and is never re-keyed to `max-restarts` by an already-reached bound.
Before any restart decision the termination capability is evaluated from the
declaration carried on the port itself, and the stalled session is terminated
through the capability-gated harness `terminate` operation when it is supported:
TERM reaches the session's own process tree, KILL follows only after the declared
grace (`coordinator.kill-grace`), `reaped` reports that an escaped runtime's exact
identity was matched (a match, not an OS reap), and a resume clears the recorded
termination fact because it re-enters as a new live process tree. An adapter that
declares no terminate capability is never asked. With the terminal pre-restart
verdicts excluded, a stall on such an adapter, or a stall whose termination is not
confirmed (`terminated: false` or a rejected call), starts no second session and
resolves terminal `state-unverified` at exit `2` with the stall evidence and no
ordinal. Only a confirmed termination reaches the restart decision: below
`lane.restart-budget` it consumes one restart ordinal, appends one
`economics.restart` with reason `watchdog.liveness-stalled`, and resumes the
recorded session in-process for the next iteration; at or above the bound it
records the restart-budget refusal (`max-restarts`) with the terminal exhaustion
record. One invocation owns the whole loop and appends exactly one attempt
record, so the one-shot command never leaves a stalled session running beside a
second one.

A resume reports the run it started. Each resumed iteration captures a reference
instant from the injected clock immediately before the harness resume call, waits
within `lane.resume-start-bound` (integer milliseconds greater than `0`, default
`120 000` ms) for the recorded session row to publish a run start later than that
instant, and accepts a completion only at that run's own persisted end, carrying its
closed outcome (`succeeded`, `failed`, or `interrupted`). A client-process close is
never a completion, so a client that exits while the session works does not end the
observation, and the previous run's end (older than this run's start) is never this
run's end. A run that does not start within the bound, and a run source that cannot
answer (no declared `session-introspection`, no session identity, an unreadable
store, an unknown session, or a row without the run-lifecycle columns), are one
classified outcome: `partial` with the typed failure `dispatch.resume-not-started`,
one closed reason (`not-started` or `activity-unobservable`) in `detail.reason`,
exactly one attempt record, no terminal lane record, no restart ordinal, and no
signal to the session — the lane stays `active`. Re-issue the resume once `dispatch
status` reads `sessionActivity=idle`, and raise `lane.resume-start-bound` when the
provider's start is genuinely slower than the declared bound. A later resume of
that active lane re-creates a missing recorded worktree at its recorded path from
the lane's recorded base, but only when the recorded session shows no run in
flight; while the run is in flight or its state cannot be observed, the delivered
`lane-worktree-missing` refusal stands. On a resumed iteration the stall ladder is
admitted only once the run's start is observed, is entered behind the delivered
park hand-off withhold, and is evaluated at the run's observed end: a run already
ended at that entry, or ended inside the hold, is classified by the ordinary
derivation with no ladder verdict, no terminate act, and no restart ordinal, and a
terminate act is an act and not an end — one bounded re-read follows it, and only a
published `interrupted` end is the ladder's.

Every session acquisition appends one active `dispatch.lane` record, and the final
classification appends one terminal record carrying the token and outcome — on a
resumed iteration only at that run's own published end, so a not-observed answer, a
stall-ladder answer without an observed end, and an answer after an act that
published none append no terminal record and leave the lane `active`. The record is
append-only and the latest record for the ref is the lane, so a
recorded attempt — including a `pr-open` attempt — is the resumable artifact
rather than a fresh spawn. A resume's attempt record also names the run it observed
in the additive `observedRun` member (the session identity, the run's start and end
instants, and the closed outcome), present exactly when its terminal iteration
observed that run from start to end. A pre-session refusal appends no lease, lane,
attempt, or queue record.

The dispatch claim decides the admission verdict inside the claim, in one fixed
order: a live lease
that already records the requested ref refuses `queue.single-flight` with the
holder at the failure-envelope root; a live lane whose declared paths overlap
the request, or whose contract or plan exists but cannot be read or does not
validate, refuses `queue.lease-conflict` naming the overlapping refs and shared
paths (a live `repo-exclusive` lease refuses every lane), while a disjoint scope
is admitted independent of the numeric cap; a claim composed without a live-scope
reader keeps the numeric-cap refusal at or above `lane.max-concurrent-lanes`
(above cap `1` the bounded detail appends `cap:<n>; live:<n>` and names the
newest other-ref live lease); a declared budget that cannot fund the lane refuses
`queue.budget-unmet`; the requesting ref's own consumed sync iteration refuses
`queue.sync-budget-exhausted` on a fresh dispatch, never another live ref's (a
recorded-lane resume skips only that refusal); that skips-only scope is the sync-iteration verdict alone and every other admission verdict still applies to a resuming lane; otherwise the claim
acquires the `worktree`-scope lane lease under `queue.leases:<repository>#<ref>`,
or takes over a stale one with incident evidence. Under the GH-686 provisioning arm a provisioning live lane is not a genuinely unreadable existing lane: a provisioning live lane is a live lease whose ref has no durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet, or a newly claimed live lease whose `acquiredAt` is later than the newest durable record's `recordedAt` and whose recorded worktree path is absent on disk while re-provisioning runs, is provisioning pending, re-resolved outside the fence through the injected `claim-fence` delay within `queue.lease-ttl` (default 90 000 ms), admitted by resolved overlap once readable, and refuses `queue.lease-conflict` detail `; scope:unresolved; ref:<ref>; cause:retry-exhausted` naming the ref with no lease appended at the bound, while a genuinely unreadable existing lane still fails closed with `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record). Recorded-lane resume predicate: `--resume-prompt` plus a resolved recorded lane carrying a session identity skips only the consumed-iteration refusal; a fresh dispatch keeps `queue.sync-budget-exhausted` with `lane:<ref>; iteration:<n>` projected into `error.summary`, while the admission order, the unreadable-family fail-closed refusal, per-ref scope, and the unchanged error identity and table stay in place, with no CLI help or grammar change. The recorded-lane resume's skips-only scope is the sync-iteration verdict alone: every other admission verdict (single flight, declared-path overlap, unreadable scope, repository exclusivity, declared budget and the numeric-cap fallback) still applies to a resuming lane.

Under the GH-686 provisioning arm, live-scope resolution applies one precedence: a durable `dispatch.lane` record decides from its newest record — a `worktreePath` reads that worktree and a pathless record reads the invoking checkout regardless of any `dispatch.lane-worktree` record — and only when no `dispatch.lane` record exists does the newest pre-session `dispatch.lane-worktree` record's `worktreePath` supply the worktree; a provisioning live lane resolves provisioning pending, is re-resolved outside the fence through the injected `claim-fence` delay (existing 1 000 ms step) within `queue.lease-ttl` (default 90 000 ms), is admitted or refused by resolved overlap once readable, and a still-live still-unreadable provisioning lane at the bound refuses `queue.lease-conflict` detail `; scope:unresolved; ref:<ref>; cause:retry-exhausted` naming the ref with no lease appended, while a genuinely unreadable existing lane (a durable record whose recorded worktree is absent where the live lease does not postdate the newest durable record, or an unreadable, unparseable or invalid contract or plan) still fails closed with `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record).

The live lanes' declared scopes are resolved before the fence from each lane's recorded worktree, so the fence holds no filesystem read; a prep lane with no contract and no plan contributes no paths. For a recorded-lane resume (`lane.resume` true), the live declared-scope read stays outside the fence: a live lease observed inside the fence whose ref is not in the pre-fence declared-scope list returns an internal retryable non-refusal signal (`resume.scope-refresh`) — never surfaced as a refusal or as `queue.lease-conflict scope:unresolved` — and the production `claimLease` composition re-resolves all live lane declared scopes outside the fence from each lane's recorded worktree and re-calls the claim; a repeated live-scope miss that exhausts the budget returns the typed `queue.lease-conflict scope:unresolved` refusal naming the offending live lane, never `fallback.internal`. Every `state.store.torn` or `state.lock.busy` observed while resolving lane facts, resolving scopes or claiming a resuming lane is retried through the injected delay with reason `claim-fence` within a cumulative wait never greater than the queue lease TTL (`ttlMs` default `QUEUE_DEFAULT_LEASE_TTL_MS` 90 000 ms), at `claimDispatchLease`, pre-fence scope resolution in `laneDeclaredScope`/`claimLease`, and lane resolution in `existingLane`/`resolveDispatchLane` before answering no lane; a tear outliving the budget returns typed `state.store.torn` state failure, never no lane or a fresh dispatch, while a readable no-lane ledger still resolves `undefined`. Another live lane's unreadable lease record (wrong kind or invalid payload under `queue.leases:<repository>#<ref>`) or unreadable declared-scope record (a failed or torn durable ledger read, absent recorded worktree, unreadable or unparseable contract or plan), or a provisioning record, is attributed to that lane and contributes no readable lease or scope without refusing or tearing the resuming read; resolved disjoint scopes are admitted independent of the numeric cap; resolved overlapping scopes still refuse `queue.lease-conflict` naming the overlap in the bounded detail (`holder:<holder>; lease:<leaseId>; heartbeatAgeMs:<n>; earliestTakeoverAt:<iso>; overlap:<sorted refs>; shared:<sorted paths>`); a refusal concerning the requesting lane's own unreadable lease or declared-scope record names that lane ref and the bounded relative record key or source it could not read (`ref:<requesting ref>; record:<bounded key or source>`, no host path or secret). Outside the GH-686 provisioning arm (the recorded-lane resume scope), fresh-dispatch admission keeps the fail-closed `scope:unreadable`/`scope:unresolved` refusal, the `state.store.torn` classification for an unreadable lease record, repo-exclusive, single-flight and numeric-cap fallback unchanged, and the park is unchanged. Store-fence contention is waited out within the lease TTL and then re-decided. The dispatch caller never renews; the sibling `queue claim`
keeps its own-holder renewal and its `repo-exclusive` repository exclusivity
unchanged. A work item whose plan declares two or more member repositories is
refused `dispatch.multi-repository-unsupported` after one bounded local plan read,
before the claim.

A dispatch that provisioned a fresh lane worktree and then failed before
completing reclaims only what it created: the failure result carries
`error.provisioning { path, created }`, the CLI composition removes a
`created` worktree best-effort through the dirty-worktree-refusing git seam, and
the error summary states the removal or the refusal. A reused worktree is never
removed, and a fresh worktree holding local changes is retained and disclosed
rather than deleted.

Dual-run keeps the bash stack authoritative. A repository moves to
engine-authoritative only when the evidence-based handover bar is met. The bar is
one conjunction of four separated conditions over the evaluated evidence window:

1. **Truth**: zero false-success incidents and zero unresolved divergences inside
   the window.
2. **Coverage (exposure only)**: all eleven delivery-result classes have been
   produced at least once among counted dispatches. A `state-unverified` attempt
   counts for coverage, makes no success claim, and creates no divergence.
3. **Floor (floor-only)**: at least 20 counted dispatches, or at least 7
   consecutive UTC dates with at least one counted dispatch, whichever comes
   first. The floor never substitutes for truth, coverage, or corroboration.
4. **Corroboration (success claims only)**: every counted success claim is
   corroborated by completed pm-notes phases, tracker state, and CI on the pushed
   head as its outcome family requires.

Counted dispatches are scoped by evidence class: a production repository counts
only `pilot` deliveries; the controlled proof counts only `controlled-proof` in
its own scope; `smoke` and `fixture` deliveries count toward no handover. The
window lower bound is the most recent false-success incident's recorded
timestamp, exclusive, when an incident exists; otherwise it is the first counted
dispatch, inclusive. The summary always reports the window start and its reason.

Handover flips one repository, is recorded, and is reversible with
`dispatch handover <repo> --revert`; a reversal appends a record rather than
deleting history and an already-dual-run repository is an idempotent noop. The
handover data carries the four ordered `conditions` and `reversible` on every
outcome that performs the gate evidence read — a recorded flip, an idempotent
flip noop, a clean refusal, and a recorded revert — and the recorded revert also
carries `verdict`, so `verdict == "unverifiable"` holds exactly when `truncation`
is present. `reversible` is `true` exactly when the repository's latest folded
authority after the operation is `authoritative`. The single exemption is the
idempotent revert noop: it is answered before any gate evidence read (the folded
handover is still read to establish it) and carries no `conditions`, no
`verdict`, and no `truncation`, so an unreadable or torn attempts or divergences
ledger cannot refuse an operation that changes no authority; an unreadable or
torn handover ledger still refuses `dispatch.state-unverified` at exit `2` with
no data on this path too. The four bash entry points read the derived authority
view as a plain file, so an absent or malformed view means dual-run and the
typed CLI is never required to decide fallback.

`dispatch` never fires a merge. `result=merged` is already-merged detection only;
a merge-ready PR stays `pr-open` or `pr-open-unverified` for the coordinator's
merge decision.

## ADMISSION PREFLIGHT

A lane's seat binding is resolved once, immediately after the provider profile
nomination and before the credential preflight and the lease claim. The binding set
carries one entry per **roster agent** — every seat name the configuration
declares, every `agentOverrides` key, and the agent definitions present in the
checkout the dispatch runs from — with the agent identity, the seat the binding
seat resolution yields, that seat's resolved model, and the agent's own variable
name. Any roster agent the nominated profile binds no seat for, including an agent
definition in the checkout that no profile binds, refuses pre-session through the
delivered `provider.profile.invalid` at exit `1`: no lease, worktree, attempt,
divergence, handover, lane, or queue record, no event, no spawn and no resume. The
bounded `error.summary` reads `profile <profile> does not bind seat <seat>
(<bound>/<required> seats bound; unbound: <seat>[, <seat>…][ +<n> more])`, with the
seats in roster order, at most three named, and each value single-lined and bounded
to 64 characters. The remediation is the delivered row's: correct the profile. An
agent that exists only in a machine-global installation and in no checkout
definition is not in the roster, cannot be refused, and appears only as the
`unbound` verdict on the read surfaces.

Before `claimLease` and before any spawn or resume, and after harness resolution
and input validation, dispatch resolves the declared truth-read credential
reference `github-read` (the exact environment key `GITHUB_TOKEN`) and performs
one bounded work-item read. A refusal here is a pre-session refusal: it opens no
session, branch, worktree, lease, attempt, divergence, handover, or authority
change.

The preflight classifies that read itself from the received status, never by
forwarding the adapter identity:

| Read outcome | Identity | Kind | Exit |
|---|---|---|---|
| credential unresolvable | `config.credential.missing` | `config` | 1 |
| status 401 or 403 | `provider.auth.rejected` | `provider` | 1 |
| status 5xx or any other status-bearing non-2xx | `provider.outage` | `provider` | 2 |
| no status (transport throw or timeout) | `provider.outage` | `provider` | 2 |
| malformed 2xx payload (status present) | `provider.payload.invalid` | `provider` | 2 |
| status 404 | `input.value.rejected` | `input` | 1 |

A 404 means the provider reported the work item absent for this credential. A
private item the credential is not scoped to see answers 404 exactly like an
absent one, so verify the reference **and** the token's repository scope before
changing the reference. Non-interactive consumers that previously treated every
failed dispatch as exit `2` with one attempt record must treat these pre-session
refusals as precondition failures: there is no attempt record to read.

A dispatch whose session completed and whose phase ledger shows progress or a
complete total, but whose truth read is unreadable, records at most one open
delivered-evidence divergence per `(repository, work-item reference)` pair. A
resume reuses and references the existing open record instead of appending a
second one. Resolve it locally with `dispatch dual-run resolve <id> --note
<text>`; a later unverifiable attempt may open a new record only after the
previous one is resolved. `doctor` remains unshipped in this release; its
existing `tracker.credential-unavailable` check keeps parity through tests.

## OPTIONS

- `<ref>` - work item reference.
- `wave <ref>...` - the contract-only prep wave (GH-497): one to sixteen
  canonical refs and no form flag. At most `lane.max-concurrent-lanes` prep runs
  start concurrently, each on the delivered run path with the contract-only
  prompt, and the remainder is reported held with reason `lane-cap`. A missing,
  non-canonical or duplicate ref, an unknown flag, or an unreadable harness
  resolution refuses before any session starts.
- `--harness <name>` - harness adapter (opencode, claude-code); default from
  configuration.
- `--resume-prompt <text>` - resume the recorded attempt with guidance instead of
  spawning fresh. The resolver returns the newest recorded lane for the ref that
  carries a session identity (a dispatch-owned lane in any state, including a
  recorded `pr-open` attempt, or a resumable daemon lane), and the attempted
  resume records the resume mode and prefill cost. An unknown session is a
  classified failure, never a silent fresh spawn; with no recorded lane the text
  is an explicit fresh spawn. An operator resume is admitted regardless of the
  persisted restart bound and consumes no restart ordinal, and its completion is
  the resumed run's own persisted start and end (see DESCRIPTION). There is no new
  flag: the agent identity (`pm`), the deterministic `ticket-<REF>` title, and the
  lifecycle prompt are internal composition facts, and the grammar is unchanged;
  `lane.resume-start-bound` is a configuration value, not a flag.
- `--repo <repo>` - repository identity for `dual-run summary` and `handover`.
- `--note <text>` - bounded resolution note for `dual-run resolve`.
- `--revert` - revert a recorded handover to dual-run.
- `--tail <n>` - `dispatch log` only: the number of newest lines to return, a
  canonical decimal in `1..500` with a default of `50`. An out-of-range,
  negative, fractional, leading-zero, or non-numeric value is refused
  (`input.value.rejected`) rather than clamped. A missing value is the shared
  parser's refusal (`fallback.invocation`).
- `--all` - `dispatch stop` only: the product-wide form, mutually exclusive with
  a `<ref>` positional (refused `input.value.rejected` as `stop-all-ref` at the
  grammar boundary before any lane read); a composition supplying no
  product-wide stop refuses `input.value.rejected` as `stop-all-unwired`.
- `--cause <cause>` - `dispatch stop` only: the closed three-cause set
  `peak-window | owner-hold | maintenance`. `peak-window` keeps the delivered
  expiry-carrying park; `owner-hold` is an indefinite operator hold with no end,
  released only by the operator's resume; `maintenance` is a maintenance window
  with a declared end. Another cause value is refused `input.value.rejected` at
  the grammar boundary before any lane read, naming the admitted causes.
- `--until <iso>` - `dispatch stop` only: the declared park end. It is required
  for `peak-window` and `maintenance`; a missing end is refused
  `input.value.rejected` with the delivered `until-required` reason before any
  read, and `owner-hold` refuses `--until` with the typed `until-unsupported`
  reason. Both canonical UTC forms are accepted: `2026-11-12T12:00:00Z` (the
  example below) and the exact millisecond form `2026-11-12T12:00:00.000Z`. An
  end at or before the request instant and a non-canonical instant are refused
  `input.value.rejected`.
- `--help` - pure self-description; reads no state, git, network, or model.
- `--version` - pure version identity.

## OUTPUT

Text: the bash-continuity summary keys in order (`result=`, `pr_url=`,
`exit_code=`, `last_message=`) and no fifth key. Envelope `data`: `result`,
`prUrl`, `phaseLedger`, `restarts`, `resumeAmplification`, `harness`,
`handoverState`, `outcome`. The summary reports the window start and reason, day
count, counted deliveries, counted evidence class and cross-class exclusions,
incidents, divergences (reported, resolved, unresolved, identifiers), class
coverage as exposure, corroboration of success claims, the floor-only marker, the
eligibility verdict, and every unmet condition. After `floor` it appends
`cleanDispatches` (the corroborated counted attempts, declared identical to
`corroboration.satisfied`), `consecutiveCleanDispatches` (the trailing run of
clean counted attempts in ledger append order; `0` when the window's last counted
attempt is not clean or the window is empty), and `conditions` (four
`{condition, status}` entries in the declared order `truth`, `coverage`, `floor`,
`corroboration`, each `met` or `open`); `truncation` stays last. The summary text
appends `clean_dispatches=`, `consecutive_clean_dispatches=`, and
`conditions=truth:<status>,coverage:<status>,floor:<status>,corroboration:<status>`
after `unmet_conditions=` and before the optional truncation line.

### The four per-ref operator queries

`dispatch status <ref>`, `dispatch log <ref> [--tail <n>]`,
`dispatch is-delivering [<ref>]`, and `dispatch last-message <ref>` read the
durable `dispatch.lane` record and two reference-scoped read sources. Every answer
carries exactly one `query` discriminator (`status`, `log`, `is-delivering`,
`last-message`).

- `status` answers `delivering`, `stale`, `marker` (`active` | `terminal` |
  `absent`), `probe` (`live` | `dead` | `unknown` | `not-applicable`), `pid`,
  `sessionId`, `repository`, `ref`, and the lane facts (`attemptId`, `harness`,
  `iterationOrdinal`, `restartsConsumed`, `ownerStartedAt`, `lastToken`,
  `lastOutcome`, `recordedAt`) or a null lane. `marker` is derived from the lane
  record's state; no marker file exists on the typed path. `stale` is true only
  for an `active` lane whose recorded owner is confirmed gone; an `unknown`
  probe never asserts staleness, and a stale lane is never rewritten, cleared, or
  repaired. The answer also carries the additive optional lane-push fact —
  `lanePush`, `lanePushBranch`, `lanePushHead`, `lanePushCause` (only on a
  refusal), and `lanePushRecordedAt` — carried verbatim from the newest
  `dispatch.lane-push` record whose attempt identity equals the addressed lane's,
  rendered as additive human lines only when present, and read through one
  additional bounded record read
  ([push reference page](../../m4/commands/push.md)). It carries the additive
  optional `worktreePath` and the additive optional `behind` fact: `true` when the
  lane's branch does not contain the base head its newest sync record fetched (and
  otherwise the local head of the lane record's `baseRef`), present only when
  computable, computed with at most one bounded lane-sync family read per answer
  and at most two bounded read-only local git invocations per lane, with no network
  call and no append, and carrying no merge authority ([sync reference page](../../m4/commands/sync.md)).
  It carries the additive seat members: `seats` — the lane's binding set, one entry
  per roster agent in roster order (`agent`, `seat` or `null`, `model` or `null`,
  `variable`), bounded at 32 entries with a counted truncation, rendered as one
  `seat agent=… name=… model=… variable=…` line per seat — and `seatVerification` —
  the live comparison, `seatVerificationBasis` (`recorded` or `resolved-at-read`),
  `seatVerificationAt`, `seatVerificationCounts`, the per-entry
  `seatVerification agent=… session=… recorded=… binding=… verdict=…` lines, a
  counted entry truncation (`seatVerificationTruncation=cap:…,omitted:…`), and the
  counted walk-bound disclosure
  `seatVerificationWalkTruncation=bound:…,read:…,omitted:…` when the identity-only
  walk reached its declared `SEAT_BINDING_WALK_SESSION_BOUND = 1024` sessions
  instead of classifying the lane's whole tree. `resolved-at-read` marks a
  pre-change lane whose set was resolved from the current configuration and is
  disclosed rather than recorded. A lane with neither a recorded set nor a
  nomination answers no seat member at all.
  It carries the additive `sessionActivity` fact — `{state, lastActivityAt}` with
  `state` `working`, `idle`, or `unknown`, rendered as `sessionActivity=<state>`
  and `sessionActivityAt=<instant|none>` only when present. `working` is a run in
  flight on the recorded session's own row (a published start with the end absent
  or older) and the instant is that start; `idle` is a readable row with no run in
  flight and the instant is the published end; `unknown` is an absent
  `session-introspection` declaration, an unreadable store, an unknown session, or
  a row without the run-lifecycle columns, with the instant `none`. The fact is
  absent for an absent reference, and it is the discriminator the owner probe
  cannot be: the probe reads the wrapper, so a session still working after its
  wrapper returned reads `working`. Its read is taken only when the lane carries a
  session identity and the harness declares the capability.
  The read costs at most one bounded identity-only store projection and no
  account figure is carried ([dispatch engine](../../../../../spec/features/feature-dispatch-engine.md#lane-view)).
- `is-delivering` answers a boolean: `ref` set for the per-ref form (no `refs`
  list), `ref=null` with up to 20 `refs` and one truncation fact for the
  repository-wide form. Exit `0` when in progress and `1` when not; the JSON
  answer carries the boolean with no error object.
- `log` answers `available`, `tail`, the newest `lines` oldest-to-newest, and at
  most one `truncation` fact (`scope` `tail` | `bytes`, `bound`, `omittedLines`).
  The machine `data` is bounded by the requested line count and by 65 536 UTF-8
  bytes only, so a request above 200 lines is not cut at 200: when the retained
  window holds at least the requested tail there is no truncation and no fact, and
  when the window holds fewer lines than requested the answer carries one
  `tail`-scope fact naming that window. The human form is additionally bounded to
  200 lines and 32 768 bytes, and a bound that binds yields that form's single
  truncation fact, the binding byte bound taking precedence. Human output is the raw
  tail followed by at most one `truncation=` line, or `reason=<reason>` when nothing
  is available.
  The content
  is a **streaming harness's own stdout** (for opencode, its JSON event stream),
  not the shell's child-stderr log: the shell's `--log` tails
  `tmp/deliver-ticket/<REF>.log`, which holds the opencode child's stderr, while
  the wrapper's own progress lines reach the terminal. The typed reader lists only
  `dispatch-logs.<workspace>/<REF>/`, stitches the newest two files in name order,
  drops an unterminated tail, and returns a snapshot of what was durable. A lane
  that streams nothing — a one-shot adapter such as Claude Code — and a
  pre-change lane with no artifact both answer `available=false`,
  `reason=no-log`, exit `0`; `no-log` never means "the session printed nothing".
  A retained file with no complete line is `available=true` with an empty line
  list. An unreadable file is `available=false`, `reason=unreadable`, exit `1`.
- `last-message` answers `available`, `final`, `message` (or explicit `null`),
  `truncated` (true exactly when the composed text was cut),
  `recordedAt` (or explicit `null`), and one closed `reason` when it cannot
  answer: `no-lane`, `capability-gap`, `session-unknown`, `no-message`,
  `unreadable`. The message is the session's final assistant text, composed
  `redact -> flatten -> bound(512) -> mark` (registered credential values are
  replaced first, so a credential straddling the cut cannot survive as a
  prefix), and `final` is true exactly for a terminal lane whose stored message is
  itself later than the acquisition instant of that record's attempt — an older
  message belongs to an earlier run, so a resumed run that ends without writing
  assistant text answers not final. `capability-gap`
  means the lane's harness declares the existing `session-introspection`
  capability as a gap (Claude Code, `headless-mode-limitation`); it is never
  produced for opencode. Human output is the key set `available`, `final`,
  `reason` when present, and `last_message`. The query reads no attempt record,
  derivation payload, or envelope field, and performs no session operation.

All four queries are read-only and shell-free: zero ledger appends, zero fence
acquisitions, zero lane rewrites, zero identity-marker writes, zero process
starts, zero network reads, and zero deletions inside the artifact family; a
`status` answer takes one bounded lane read, one bounded park-record read, one
bounded lane-push-record read, and — only when the lane carries a session identity
and the harness declares `session-introspection` — one bounded read of the recorded
session's run columns. They
read no shell-owned path, so the shell's marker, PID, stdout, and last-message
files can never steer a typed answer.

## OPERATOR STOP

`dispatch stop <ref> --cause <cause> [--until <iso>]` requests the same
bounded-grace stop the dispatch-owned watch sends for the closed three-cause set
`peak-window | owner-hold | maintenance`: `peak-window` keeps the delivered
expiry-carrying park, `owner-hold` is an indefinite operator hold with no end
released only by the operator's resume, and `maintenance` is an expiry-carrying
window with a declared end. The lane watch also parks at `quota-exhausted` and
`balance-below-floor`, but neither is an operator stop cause. A `peak-window` or
`maintenance` stop parks on the expiry-carrying `provider-window` condition with
`until` at the declared end; an `owner-hold` stop parks on the delivered
no-expiry `preemption` condition with no `until`. A lane is running only
when its newest durable lane record is `active`, carries a session identity, and
has no open park of any cause; a terminal, absent, session-less, already-parked,
or unconfirmed-terminate lane is refused `queue.precondition.unmet` with the
observed state in the bounded summary and nothing is written. The command
resolves the session identity and the tree root (the recorded worktree path,
otherwise the main checkout) from the lane record, sends no signal of its own,
and issues exactly one terminate call through the delivered terminate path. The
complete watcher-shaped park record is appended only after a confirmed terminate,
and the human line is `stopped <ref> cause=<cause> until=<iso|none> episode=<id>
preservation=<preserved|session-state-not-preserved>`.

`dispatch stop --all --cause <cause> [--until <iso>]` pauses the product's live
lanes. It enumerates the product's live lanes (the newest active lane record
with a session identity), decides every lane before any signal is sent, and
drives each parkable lane through the same bounded-grace stop engine the
single-ref stop uses. Every live lane gets exactly one report line — parked, or
left running with its closed reason: `commit-in-flight` when a live change lock
stands for the ref, or `harness-cannot-preserve` when the selected harness
declares no terminate capability or the stop stays unconfirmed — or refused with
its delivered detail:

```
ref=<ref> parked cause=<cause> episode=<id> [until=<iso>]
ref=<ref> left running commit-in-flight
ref=<ref> left running harness-cannot-preserve
ref=<ref> refused <detail>
```

Nothing is signalled that the report says is running; per-lane decisions are
recorded before any signal, so the report and the acts cannot disagree. A lane
already parked, a terminal lane, and an unresolvable identity answer with their
delivered classifications.

**The pause on the change.** Every lane park episode of the closed lane-episode
causes (`peak-window`, `quota-exhausted`, `balance-below-floor`, `owner-hold` and
`maintenance`) appends exactly one `delivery.paused` frame (`cause`, `startedAt`,
`episodeId`, optional `until` for the declared end) to the parked ref's own change
capsule `events.jsonl` under the additive envelope `delivery.capsule.event.v6`
with the ninth `dispatch` writer, and the resume appends exactly one
`delivery.resumed` frame (`episodeId`, `endedAt`, `resumedBy` from `operator |
window-end | daemon-recovery`, optional `preservation`) under the same episode
id. A capsule append failure discloses beside the unchanged command outcome, and
a ref whose change folder is absent discloses the classified
`capsule.folder-absent` absence instead of writing elsewhere; `liveness-stall`
and queue-entry condition parks write no capsule pause frame.

A `maintenance` park resumes at its declared end through the delivered
preservation-routed resume: the owning invocation withholds terminal
classification for at least the applied grace plus one observation cadence after
collection resolves, re-reads the park, keeps renewing the lease, and waits and
resumes at the declared end (`resumedBy: window-end`); a daemon that starts after
the declared end resumes the lanes it finds parked for that window
(`resumedBy: daemon-recovery`); a `preserved` park resumes the session and a
`session-state-not-preserved` park routes to the delivered interrupted-lane
recovery with the preservation verdict recorded. An `owner-hold` park is never
resumed automatically: no peak window opening, daemon restart or automatic
recovery pass closes it, and only the operator's explicit resume
(`queue release <ref>`) closes the pause with `resumedBy: operator`. A resume
or re-dispatch of a lane whose standing peak park (`peak-window`,
`quota-exhausted` or `balance-below-floor`) has not yet expired is
refused before any session starts with the dispatch-family
`dispatch.resume-parked` row at exit 2 (category `transient`, retryable,
`not_landed`, `platform-provider`); it names the park's cause and `until` in the
bounded summary and writes nothing, while an expired standing park is recovered
through the delivered mutating park pass at the first observation and the run
proceeds.

## EXIT STATUS

- `0` for `merged`, `blocked`, `pr-open`, `pr-open-unverified`, `finished`, and
  `noop-lane-nothing-to-do`; also for a summary (even ineligible), a noop
  reversal, and a `dispatch wave` report (a failed prep lane is reported in the
  payload, not as the wave's exit).
- `1` for `failed`, `max-restarts`, `partial`, `noop-lane-permission`, a
  restart-budget or resume-economics refusal, and a readable-but-unmet handover.
- `2` for `state-unverified` and an unreadable or torn evidence read.
- `1` for a pre-session missing or rejected credential, and for a work item the
  provider reports absent (`input.value.rejected`); `2` for a pre-session
  provider outage or a malformed 2xx payload. None of these appends an attempt
  record, so a consumer must read the refusal identity, not an attempt.
- The operator queries declare their own convention: `status` is `0` in every
  state, including an absent ref. `is-delivering` is `0` when in progress and `1`
  when not. `log` is `0` for a produced tail and for `no-log`, `1` for
  `unreadable`. `last-message` is `0` when produced and `1` for every closed
  negative reason. Because `1` is also the `user-validation` exit, every negative
  answer carries its fact in the payload and in `--json`. A lane store that
  cannot be read keeps the store's own typed `state.*` identity at that row's
  projection (`state.store.torn` is `2`, `state.permission.denied` is `1`),
  never a fabricated `absent` or `false`.

## EXAMPLES

Happy path:

```
$ <binary> dispatch GH-301
result=pr-open
pr_url=https://example/PR/341
exit_code=0
last_message=the pull request is open and awaits the coordinator's merge decision
```

Summary and handover:

```
$ <binary> dispatch dual-run summary --repo github.com/owner/repo --json
$ <binary> dispatch handover github.com/owner/repo
$ <binary> dispatch handover github.com/owner/repo --revert
$ <binary> dispatch stop GH-354 --cause peak-window --until 2026-11-12T10:00:00Z
$ <binary> dispatch stop GH-354 --cause owner-hold
$ <binary> dispatch stop GH-354 --cause maintenance --until 2026-11-12T10:00:00Z
$ <binary> dispatch stop --all --cause maintenance --until 2026-11-12T10:00:00Z
ref=GH-354 parked cause=maintenance episode=pause-maintenance-GH-354-... until=2026-11-12T10:00:00.000Z
ref=GH-355 left running commit-in-flight
ref=GH-356 left running harness-cannot-preserve
```

## ERRORS

`config.credential.missing`, `provider.auth.rejected`, `provider.outage`,
`provider.payload.invalid`, `input.value.rejected`,
`dispatch.session.spawn-failed`, `dispatch.restart-budget-exceeded`,
`dispatch.resume-uneconomical`, `dispatch.state-unverified`,
`dispatch.resume-parked`, `dispatch.multi-repository-unsupported`,
`dispatch.resume-not-started`. The `dispatch.multi-repository-unsupported` row refuses a work item
whose plan declares two or more member repository keys, at exit `1`, projection
`user-validation`, category `user`, non-retryable, consequence `not_landed`,
after one bounded local plan read. The `dispatch.resume-parked` row is the pre-session
refusal of a resume or re-dispatch whose lane's standing peak park
(`peak-window`, `quota-exhausted` or `balance-below-floor`) has not expired:
exit `2`, projection `platform-provider`, category `transient`,
retryable, consequence `not_landed`, with a remediation to resume after the
park's recorded `until` (the park stands and nothing was written); the summary
names the park's cause and `until`. The `dispatch.resume-not-started` row is the
not-observed resume outcome: `partial` / `premature-end`, exit `1`, projection
`user-validation`, category `user`, retryable, consequence `not_landed`, carrying
one closed reason (`not-started` or `activity-unobservable`) in `detail.reason`
with `detail.kind: "dispatch"`. It records exactly one attempt and no terminal lane
record, takes no ladder act, consumes no restart ordinal, and leaves the lane
`active`; the remediation is to re-issue the resume once `dispatch status` reads
`sessionActivity=idle`, raising `lane.resume-start-bound` when the provider's start
is genuinely slower than the declared bound. The operator
queries add no error-table row: `no-lane`, `no-log`, `capability-gap`,
`session-unknown`, `no-message`, and `unreadable` are DATA facts on the payload,
not error identities — `capability-gap` applies exactly when the lane's harness
declares `session-introspection` as a gap — and a malformed or missing reference,
an unexpected extra positional, or an invalid `--tail` value is the delivered
`input.value.rejected`, decided before any runtime call. A pre-session
refusal (unknown harness, rejected input, an unresolvable credential, a failing
admission read, an active owner hold reporting `queue.precondition.unmet` with
reason `owner-hold`, or a conflicting lease before a spawn) emits the classified
envelope and appends no attempt record; every attempt-stage failure is recorded
with its pinned token and outcome. A local store fault during
`dispatch dual-run resolve` keeps its own `kind: "state"` code; an absent
divergence identifier is `input.value.rejected` with `kind: "input"`.

## SEE ALSO

[merge.md](merge.md), [blockers.md](blockers.md), [daemon.md](daemon.md)
