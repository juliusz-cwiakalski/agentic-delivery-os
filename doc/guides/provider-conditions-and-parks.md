---
ados_distribution: redistributable
id: GUIDE-PROVIDER-CONDITIONS-AND-PARKS
status: Draft
created: 2026-10-31
last_updated: 2026-12-31
owners: ["engineering"]
summary: "Provider condition and park contract: the declared-zone basis, causes, resume times, budget ceilings, watch freshness, profile eligibility over recorded parks and freshness, fail-loud announcements, the configuration pointer, and this repository's adopted policy."
links:
  related_changes: ["GH-182", "GH-350", "GH-374", "GH-365", "GH-377", "GH-419", "GH-476", "GH-529", "GH-420", "GH-421", "GH-557"]
---
# Provider Conditions and Parks

This guide is the operator-facing contract for the provider engine's pauses. It
describes what a provider condition is, why a park exists, when it resumes, and
why the engine never treats an indeterminate verdict as clear.

## Condition kinds

A provider entry is evaluated for these closed condition kinds:

- `peak-window` — the declared peak interval on its declared zone's clock,
  extended by its buffer. A window with no declared zone is evaluated in `UTC`;
  a declared IANA zone is evaluated in local seconds-of-day, so a policy never
  depends on the host's zone or on a shell profile.
- `quota-exhausted` — a subscription token limit is at or above its threshold.
- `quota-headroom` — a reusable provider observation projects usage to reach its
  declared `headroomPercent` before the limit reset; the provider parks until
  the latest strictly-future reset among the crossed limits.
- `budget-exhausted` — a declared spend ceiling is measured at or above its
  limit; a trailing-window ceiling parks, a ticket-scope ceiling fails.
- `provider-outage` — transport, HTTP, envelope, or parse failure.
- `credential-missing` — the declared credential reference cannot resolve.
- `credential-rejected` — the provider rejected the credential (HTTP 401/403).

Conditions are combined by the MAX rule: the later expiry wins, both kinds stay
visible, and the single park cause is the condition that determines the expiry.
The fixed tie order is `peak-window`, `quota-exhausted`, `quota-headroom`,
`budget-exhausted`, `provider-outage`, `credential-missing`,
`credential-rejected`.

Every peak park and its announcement carry the `timezone` evidence field with
the effective declared zone, including `UTC`.

## Park causes

Every park carries exactly one cause from the closed set:

- `peak-window`
- `quota-exhausted`
- `quota-headroom`
- `budget-exhausted`
- `provider-outage`
- `credential-missing`
- `credential-rejected`
- `chain-exhausted`
- `reevaluation-cap`

Provider parks are named `provider:<name>`; chain parks are named
`chain:<name>`. A park is never a blocked lane: it always describes provider
availability and always carries a resume time.

## Lane seat switching and lane parks (GH-421)

A running lane is not limited to a provider park. Its watch — the dispatch-owned
watch and the resident daemon watch share one pure switch-or-park decision layer
(`decidePeakWatch`) with the admission profile engine's seat-substitution
function injected as a seam from the app layer — first asks whether a later
eligible profile in the preference chain supplies a valid available seat for an
affected seat (TDR-0103):

- When a substitute exists, the affected seat **switches** for every session
  spawned after the switch. Each affected seat binds its own substitute and the
  switch set is all-or-nothing per lane per observation — every affected seat
  switches or none does. Only the running session's own seat decides its stop: a
  session already running on an affected seat receives exactly one bounded-grace
  stop and restarts from preserved state on that seat's substitute model in the
  same branch and worktree, with no second session and no re-dispatch, while a
  switch decided for another seat leaves an unaffected healthy session running
  and every decision reaches `onSeatSwitch`, so each later spawn carries each
  switched seat's own model. One `dispatch.attempt/switched` event per switch is
  emitted under taxonomy v3; dispatch and daemon lane records carry additive
  bounded `seatSwitches` entries (cap `DISPATCH_MAX_SEAT_SWITCHES = 8`); a seat
  returns to its bound provider between sessions when the condition clears,
  never mid-session. Between park and resume, and inside a window, the affected
  provider receives zero model calls and is never retried while the condition
  remains.
- When no profile supplies a substitute, the lane parks with one of three
  condition-specific **lane park causes**: `peak-window` (until the effective
  window end), `quota-exhausted` (until the limit reset) or `balance-below-floor`
  (no expiry, no `--until`, no automatic resume, a classified stop naming the
  top-up). `peak-window` and `quota-exhausted` map to the expiry-carrying
  `provider-window` condition, emit one `stop`, one `parked` and one `park-edge`
  frame and resume preserved state at window end or reset; `balance-below-floor`
  maps to the no-expiry `provider-quota` condition and emits only `park-edge`
  with `until` absent. The closed `QUEUE_PARK_CAUSES` vocabulary carries nine
  causes: the delivered six, the GH-421 `quota-exhausted` and `balance-below-floor`,
  and the GH-557 ninth cause `maintenance` (until the operator-declared end, the
  expiry-carrying `provider-window` condition, written only by
  `dispatch stop --cause maintenance --until <iso>` and refused by name on
  `queue release --park`); `queue release --park quota-exhausted` requires
  `--until` while `queue release --park balance-below-floor` refuses it, in both
  the edge and the command layer.
- `dispatch status`, `lanes` (including `lanes show`) and `board` show a lane
  with an open switch as switched with its current effective seats, and show the
  closed five lane park causes (`peak-window`, `owner-hold`, `quota-exhausted`,
  `balance-below-floor`, `maintenance`) with cause and end of wait; a
  `maintenance` park renders `parked:maintenance` with its declared `until` in
  `PARKED`, and a lane with an open pause carries the additive `openPause` fact
  and `parkedMs` parked time on `lanes show` while `brief change` prints the
  open pause; a `balance-below-floor` board row carries `until: null` with the
  additive token
  `BOARD_BALANCE_BELOW_FLOOR_NO_RESUME = balance-below-floor-no-resume`.

Beside the watch's three causes, the operator stop `dispatch stop` admits the
closed three-cause set `peak-window | owner-hold | maintenance` (and its
product-wide `--all` form): `peak-window` and `maintenance` require a canonical
`--until` end, `owner-hold` refuses `--until` and parks on the no-expiry
`preemption` condition, and only the operator's explicit resume closes an
`owner-hold` park. A standing `owner-hold` park is admission occupancy: a direct
`dispatch <ref>` is refused `dispatch.resume-parked` naming the operator resume
(`queue release <ref> --holder <operator>`). A `maintenance` park resumes at its
declared end through the delivered preservation-routed resume, and a daemon that
starts after the window has ended runs the daemon-start park recovery once after
its reconciliation and resumes the lanes parked for that window; that pass skips every ref whose owning invocation holds a live lease (leaving the park to its owner with no daemon write) and hands each orphan ref to one detached `dispatch <ref> --resume-prompt` child, with a `session-state-not-preserved` orphan recording one restart ordinal under the budget-only admission and the recovered record and sole `daemon-recovery` frame written only after the spawn succeeds. Every lane park
episode of the closed lane-episode causes (`peak-window`, `quota-exhausted`,
`balance-below-floor`, `owner-hold`, `maintenance`) writes exactly one
`delivery.paused` frame to the ref's own change capsule `events.jsonl` under the
additive envelope `delivery.capsule.event.v6` with the `dispatch` writer, and
its resume writes one `delivery.resumed` frame.

A carried open switch binds a new invocation before its first spawn or resume: the dispatch run derives the running seat's active binding from the newest lane record's open `seatSwitches` `toModel`, production seeds `activeSeatSubstitutions` from the newest dispatch lane's open `seatSwitches` and overlays `resolveProfileContext`, and the watch leaves the carried open entry un-rewitched. The first spawn or resume therefore uses the switched model with zero calls to the bound exhausted or open-window provider while the switch stays open, and the binding returns to the bound provider only between sessions after `availabilityFor` clears.

The production dispatch watch injects `seatSubstitute`, `conditionsFor`,
`availabilityFor` and `unexpiredStandingPark` and resolves profile context per
spawn or seat switch, carrying the substituted seat model, with one active
substitution per switched seat recorded through `onSeatSwitch`; `conditionsFor` is
bound over the recorded provider ledger (active `provider.park` views and the
latest verified `provider.observation` record per provider: `quota-exhausted`
with its reset expiry, `balance-below-floor` with no expiry), and the
`unexpiredStandingPark`, `parkedRefs` and resume `availabilityFor` closures
cover all three causes; `unexpiredStandingPark` also treats a standing
`owner-hold` park as admission occupancy. The resident daemon's production
composition mounts
`peakPause` through `daemon-compose` in supervise-only mode, carrying the watch
half of the port only: no `applySeatSwitch` restart callback and no window-end
resume half-ports (`expiredPeakParks`), so the restart on the substituted seat
and the resume at window end or reset remain the dispatch-owned run composition's
path; the daemon start also runs the daemon-start park recovery once after its
reconciliation with `resumedBy: daemon-recovery`, skipping refs whose owning invocation holds a live lease and handing each orphan ref to one detached `dispatch <ref> --resume-prompt` child. Production composes no
lane executor and creates no delivering `daemon.lane` record, so that mount
observes no in-flight `daemon.lane` lane in production today; its
unavailable-executor fallback, one-cycle watch run and `supervise-only` answer
are proven over `createDaemonCommandRuntime` (TC-40, TC-45) and the daemon half
of the switch, stop and park decisions on synthetic ports (TC-40, TC-43). See
[TDR-0103](../decisions/TDR-0103-lane-survives-provider-exhaustion-park-or-move.md).

## Budget conditions

A declared `provider.budgets` ceiling turns spend into a pre-spawn gate. One
verified spend read per evaluation serves every declared ceiling, whatever the
count, and the measured figure is the figure `spend --ref` reports for the same
selection and instant. A measurement below the ceiling is clear. At or above it,
the outcome depends on the declared scope:

- `window` — the entry parks with cause and kind `budget-exhausted` and an
  expiry of `newestAtMs + windowSeconds × 1000`, which is strictly future by
  construction. `provider.budget.parked` is raised at `info`, once per park
  generation, with the five budget evidence fields.
- `ticket` — the entry fails and is skipped with reason `budget-exhausted`,
  with no park and no expiry. `provider.budget.crossed` is raised at `warning`
  with the same five fields. When nothing else can supply an honest resume, the
  run refuses `provider.budget.exceeded` at exit `1`, and the remedy is to raise or clear the ceiling, or to start a new ticket. A ceiling cannot reopen by itself.

The five budget evidence fields state the crossing: `budgetName` names the
ceiling, `budgetScope` records `ticket` or `window`, `budgetBasis` records
`cost` or `tokens`, `budgetMeasured` carries the measured figure, and
`budgetCeiling` carries the declared limit. The work-item ref appears in the
announcement or refusal message and is never a sixth field.

A budget park blocks paid substitution exactly as a peak park does, so no chain
makes a paid entry selectable while a subscription entry is budget-parked. A
ticket-scope crossing fails that one entry and leaves a later paid entry
selectable when the chain allows paid fallback: the failure names the entry
instead of inventing a ceiling-wide pause.

The gate needs one work-item ref, resolved from an explicitly supplied
ref-bearing fact (today the `simulate` fixture's `workItemRef`), otherwise from
the local delivery context at `.ai/local/pm-context.yaml` through the same seam
an omitted `spend --ref` uses. When a required ref cannot resolve, the run
refuses once with `input.value.rejected` before resolution, naming the enabled
budgets, the context path, and the remedy; it never measures zero, never reports
a clear skip, and never downgrades to a window-only evaluation. The read-only
members (`quota`, `parks list`, `profile resolve`, and `watch status`) need no
ref, and `simulate` reads its ref only from the fixture.

The stated limit is the one-spawn-increment pre-spawn bound: at most one spawn increment may land above a ceiling before the next evaluation observes the new records. A ceiling is therefore a pre-spawn gate and never a real-time spend stop. It is also not an alarm: the `metrics` burn-rate alarm reports a crossing over its declared trailing window and blocks nothing.

## Watch conditions

A watch reading carries exactly one condition from the closed six-value set
`clear`, `quota-exhausted`, `watch-stale`, `provider-outage`,
`credential-missing`, and `credential-rejected`.

`watch-stale` is the watch-only freshness condition and adds no park cause,
error identity, command, timer, cache, or state write. Each target declares
`maxAgeSeconds`, a positive integer with the policy default `900`, plus the
GH-420 headroom/expiry/burn fields `headroomPercent` (`1..99`, default `80`),
`expirePercent` (`0..99`, at most `headroomPercent`, default `50`) and
`burnWindowSeconds` (positive integer, default `3600`); the age is
`floor((nowMs − observedAtMs) / 1000)` and a reading is stale exactly when
`ageSeconds >= maxAgeSeconds`. A park whose natural expiry is past the bound is
clamped to `observedAtMs + maxAgeSeconds × 1000`, and when that instant is not
strictly in the future no park is created and the observation reports
`watch-stale`. A live read observes at the read instant, so its age is `0` and
it never reports `watch-stale`; staleness is demonstrated only by
composition-supplied observations and by the clamp.

## Observation ledger, projection, and explain (GH-420)

A provider observation is stored as one additive group-store
`provider.observation` record (schema `delivery.provider.observation.v1`, key
prefix `provider.observations:`, durable as `sync-committed-before-ack` per
TDR-0102) with a bounded, secret-free snapshot (`providerName`, `observedAtMs`,
`source`, `condition`, `limits`, optional `balance`, `basis`, `floor`,
`failureClass`, `observedFields`). Age is `floor((nowMs − observedAtMs) / 1000)`
and freshness is stale at `ageSeconds >= maxAgeSeconds` (default `900`).
Observation reuse is validity-aware: reusable only while `ageSeconds < maxAgeSeconds`
AND condition valid — clear and floor failures to `maxAgeSeconds`, `provider-outage`
below the 300s outage failure park TTL, credential failures below the 900s
credential park TTL, and a parked quota token-limit only before its governing
reset (an absent or non-future reset, including `reset_missing`, is stale) — so a failure past its park TTL or a parked
observation at or after its governing reset is re-probed even while younger than
`maxAgeSeconds`, recovering `clear` and resolving the expired failure/park. The
shared refresh seam visits only providers of profiles on the preference chain,
skips only reusable observations with zero fetch, fetches exactly once through
the injected clock and transport when stale and persists the new observation,
and fails closed on outage, auth, malformed or credential responses. Admission
refreshes before nominating; the resident daemon invokes the same seam on its
existing heartbeat cadence; `provider watch status` remains read-only with its
six-value condition vocabulary unchanged.

Projection follows the target's `headroomPercent`, `expirePercent` and
`burnWindowSeconds`: `projected = used + burnRate × secondsToReset`
integrated over the declared effective peak multiplier schedule (the enabled
effective rules or a disabled policy's retained projection-only `override`,
multiplier `1` when none is declared), with `burnRate` the positive percentage
delta over samples within `burnWindowSeconds` sharing the latest reset (`0`
with fewer than two samples). Samples are history-derived from persisted
`provider.observation` history within `burnWindowSeconds` sharing the latest
reset, excluding the evaluated observation, via one shared helper; refresh and
admission resolve the profile's effective projection rules
(`effectiveProjectionRulesOf`), and no production composition injects
`projectionSamples` (tests only). The verdict is `will-exhaust` when projected
usage reaches `headroomPercent`, `will-expire` when projected usage is below
`expirePercent`, and `clear` otherwise. A `will-exhaust` provider is treated
exactly as a `quota-headroom` park and the next eligible profile is nominated;
a `will-expire` provider is not headroom-parked and its headroom rule is
relaxed up to the exhaustion threshold `100` with the reason stated, while no
seat moves against a capability, seat or profile binding.

`provider explain [--profile <name>] [--provider <name>]` is the read-only
surface over the ledger and projection: it prints for each profile and provider
the latest observation with age, maxAgeSeconds and freshness, each limit's
percentage, reset, burn rate and projected percentage at reset using the
effective projection schedule computed from the same history-derived samples
out of persisted `provider.observation` history (excluding the evaluated latest
observation), the verdict and reason, and the resulting nomination. It performs
zero state writes, zero live fetch, zero credential reads and zero park writes,
and rejects unknown filters as classified invalid input.

## Profile eligibility and parks

`provider profile resolve` treats recorded park state and recorded freshness as
eligibility inputs. A provider with an active provider-attributable park is
unavailable to profile selection and reports the park cause as its blocker. A
provider whose declared watch target is stale — the composition supplied an
observation for it and `ageSeconds >= maxAgeSeconds` — is unavailable and reports
`watch-stale` as its blocker even though a stale observation creates no park; a
provider with no declared watch target is never stale. Chain-level causes
(`chain-exhausted` and `reevaluation-cap`) never make an individual provider
unavailable.

Profile resolution reads the same verified park fold that `provider parks list`
reports, once per resolution, at one clock instant. A provider the parks listing
shows as actively parked is therefore the provider profile resolution treats as
unavailable at that instant, and the two surfaces cannot disagree. The fold is
read-only on this path: profile resolution creates, clears, and expires no park,
writes no announcement, and starts no timer. Recovery stays automatic — the
recorded expiry passes, the park becomes inactive at read time, and the next
resolution selects the preferred profile again with no timer, daemon, or
configuration edit.

The freshness rule for profile eligibility is recorded in
[TDR-0075](../../decisions/TDR-0075-watch-stale-as-profile-eligibility-blocker.md),
which narrows TDR-0062 D2 for profile eligibility only. TDR-0062's watch surface,
age predicate, park clamp, and closed-set attestation stand, and chain resolution
is unchanged.

Seat resolution applies the same recorded-unavailability test to each seat's
effective model, which may name a provider outside the selected profile's
declared provider list. A recorded-unavailable seat is taken from the next valid
profile in preference-chain order; when no profile supplies it, resolution
refuses `provider.profile.unavailable` at exit `2` and names the seat and the
provider in the refusal summary.

## Offline verification and migration

`provider simulate --fixture <path>` replays one bounded fixture through the
delivered engine: zero state writes, zero credential reads, zero network calls,
zero child spawns, and no local-context read. It takes its work-item ref from the
fixture only, so a declared budget can be exercised offline, and its resolve keys
match `provider resolve` for the same facts.

`provider migrate legacy` reads the legacy profile directory and the
pre-iteration hook as compatibility input under an assignment-only grammar,
prints a reviewable proposal, and discloses every name it could not map. Its
verdict is per source: every mapped source is named, and every source outside
the grammar or over a read bound is named `skipped` with its closed reason and,
where the grammar located the construct, its line, without aborting the other
sources. A clean run exits 0; a partial run returns the proposal and report as
data at exit 1; a run whose selected sources map no name refuses
`provider.migrate.refused (no-mappable-source)` and writes nothing. `--file`
names one profile file by bare `.sh` basename and is repeatable; `--write`
creates the repository-committed document only when it does not already exist.
It never executes, sources, or imports the hook.

When a profile is dynamic, carry its intent by hand into `provider.profiles` as
the **seats**, **chains**, **peak windows** and **budgets** it declares, and
prove the declared policy offline with `provider simulate --fixture <path>`
(zero state writes, zero credential reads, zero network calls). A source over a
declared cap is refused for size and is never truncated.

## Resume and expiry semantics

A park has an absolute expiry strictly in the future at creation. Expiry is
derived at read time: a park is active while `expiresAt > now` and inactive at
`expiresAt <= now`. No timer, daemon, delete, or expiry write exists. An early
clear — a park observed gone before its expiry — appends one `cleared` record; a
park observed after expiry stays `expired` in `--all` views with no `cleared`
record. The next mutating resolve emits one informational `provider.resumed`
announcement in either case. Re-evaluating an unchanged park generation appends
nothing; a changed cause or expiry appends one new record.

## Fail-loud rule

An indeterminate availability verdict is never treated as clear. Every
transport, HTTP, envelope, parse, auth, or credential failure produces a
structured announcement plus a park or a classified error. The re-evaluation
loop cap parks instead of proceeding. An exhausted quota entry with no honest
reset — a reset that is absent or `null` — is skipped as `quota-exhausted` and
keeps its `provider.quota.reset_missing` announcement while a later eligible
entry may serve; when no later entry is eligible and no honest park can supply
an expiry, the resolve fails loud as `provider.quota.exceeded` rather than
fabricating a resume time. A present `nextResetTime` that is not a number is
`provider.quota.malformed`, not `reset_missing`, on both the `provider quota`
path and the watch path: it is a malformed-response failure, never a skipped
exhausted entry and never a park. A skipped
entry's outage stays announced and parked so it remains visible when another
entry serves the chain.

## Announcement vocabulary

Announcements use a closed code set: `provider.peak.parked`,
`provider.quota.parked`, `provider.quota.reset_missing`,
`provider.quota.unreachable`, `provider.quota.http_error`,
`provider.quota.auth_rejected`, `provider.quota.malformed`,
`provider.credential.missing`, `provider.chain.exhausted`,
`provider.reevaluation.cap`, `provider.resumed`, `provider.budget.parked`, and
`provider.budget.crossed`. The first two, `provider.resumed`, and
`provider.budget.parked` are informational; the rest are warnings.
`provider.quota.reset_missing` is shared: an exhausted limit with no honest
reset (an absent or `null` reset) reports it, and both DeepSeek top-up refusals
— `is_available: false` and a balance below the floor — reuse it under
`provider.quota.exceeded` and the `quota-exhausted` condition with their own
top-up failure class, never as an outage and never as a new code. Evidence is
closed to the seventeen park fields (the delivered eight plus `timezone`, the
five budget fields, the governing `days`, and the GH-420 governing `limitType`
and `limitPercentage`) plus `parkName`, `parkExpiresAt`, and
`announcementCode`; announcement evidence is projected at runtime through that
closed twenty-field allowlist, so non-allowlisted keys are dropped. No raw
body, authorization header, credential value, or endpoint userinfo is retained.

## Configuration

Provider descriptors, credential references, and chains are declared under the
`provider` configuration branch; spend ceilings are declared under
`provider.budgets` and watch-target fields under
`provider.profiles.watch.<name>.maxAgeSeconds` (beside `headroomPercent`,
`expirePercent` and `burnWindowSeconds`). The field-level contract, shipped
defaults, and evaluation semantics are documented in the provider engine
specification (`doc/spec/features/feature-provider-engine.md`) and the provider
profiles specification (`doc/spec/features/feature-provider-profiles.md`); this
guide does not duplicate them. The shipped descriptor is overridable, and a
fresh installation ships no enabled chain, so a resolve fails closed until an
operator declares one.

### This repository's adopted policy

This repository declares its policy in the committed configuration document
(the repository-committed configuration slot), so provider selection, seating, and the ceilings
are visible in review and to CI:

- **Profiles.** A mixed base profile `delivery` serves both providers — the
  sunk-cost subscription and the pay-per-token rail — with one named seat per
  agent role; the paid fallback profile `paid` carries the same seats on the paid
  rail, so a profile switch never costs a role its seat; and the GH-420
  subscription-only profile `subscription` serves provider `zai-coding-plan`
  with the 24 roster seats resolved to Z.AI models and an explicit disabled
  `peakPolicy` whose retained override supplies a projection-only multiplier
  schedule (`UTC` weekday `01:00–04:00` multiplier 2 buffers `1800`/`300` and
  `06:00–10:00` multiplier 3 buffers `300`/`600`, grace 300 s).
- **Chains.** The default chain `subscription-first` walks the subscription entry
  first and allows the declared paid fallback; `subscription-only` is the
  never-pay chain — the subscription entry alone, with paid fallback disallowed.
  The committed `preferenceChain` has base `delivery` with fallbacks
  `[subscription, paid]`.
- **Effective peak policy.** A profile's effective resolved peak policy is the
  single rule source for both dispatch admission and in-flight lane watch.
  Precedence is closed: `peakPolicy.enabled: false` selects `disabled`;
  `peakPolicy.override` or legacy `peakWindows` select `overridden` as a full
  replacement (declaring both refuses `provider.profile.invalid`); otherwise
  `inherited` unions the nominated providers' central `provider.peakDefaults`
  entries in profile provider order, converting a legacy provider entry peak
  (multiplier `1`, `bufferBeforeSeconds` from the entry buffer,
  `bufferAfterSeconds` `0`, copied days) only when that provider has no central
  default. The shipped central catalog declares DeepSeek's Mon-Fri UTC
  `01:00–04:00` and `06:00–10:00` windows with buffers `1800`/`300` and
  `300`/`600`, multiplier `2` and `graceSeconds: 300`; other providers are
  centrally configurable through the configuration layers. A disabled profile
  skips admission gating and in-flight pausing while a sibling enabled profile
  still blocks at the same instant.
- **This repository's committed policy.** This repository's committed
  configuration document still declares legacy profile `peakWindows` on both
  `delivery` and `paid`, so both profiles resolve `overridden` (legacy explicit
  windows stay valid and fail closed validated). The committed windows are
  Mon-Fri UTC `01:00–04:00` with `1800`/`300` buffers (effective `00:30–04:05`)
  and `06:00–10:00` with `300`/`600` buffers (effective `05:55–10:10`) under a
  required `300`-second grace; the day is evaluated on the declared zone's civil
  weekday. Admission closes and in-flight lanes park on those effective weekday
  windows, while the weekday `04:05–05:55` UTC interval stays eligible and
  running. Weekends and the Chinese public holidays are **not** restricted: a
  Saturday or Sunday resolves and dispatches normally. The committed provider
  entries also keep their legacy entry peaks (`zai-coding-plan` 7200-second
  buffer, paid entry 0-second buffer) as provider-engine chain-resolution data
  and as converted fallback data only when no central default exists; they no
  longer separately gate profile admission.
- **Inspection.** `jaiship status` reports each profile's effective policy in the
  providers section `peakPolicies[]` (`profile`, `mode`, `windowCount`, optional
  `graceSeconds`) and human `peak-policy <profile> <mode> windows=<n>` lines;
  entries are sorted by profile name, capped at `STATUS_MAX_PROFILE_PEAK_POLICIES`
  (`8`) with omitted accounting, and omitted when the branch is absent or truly
  empty (no profiles entries, `preferenceChain`, `pacing`, `watch`, or
  `envRecord`). Whenever the branch declares any content the whole branch is
  validated, and a malformed or semantically invalid `provider.profiles` branch
  (for example an undeclared provider or tier, a `preferenceChain` base naming
  no declared profile, or a `watch` target referencing an undeclared credential)
  fails the provider configuration read closed with reason `config-invalid` and
  `failureCode: "config.value.invalid"`, even with an empty `profiles` map.
  Status derives the projection without effective-zone preflight and projects
  the declared mode; the `provider.peak.zone-unknown` refusal applies only at the
  provider profile resolve/selection edge.
- **No overlay required.** The committed configuration already carries the
  300-second grace and buffers, so no operator overlay is required to obtain the
  04:05-05:55 UTC gap; an overlay that sets the buffers to 300 agrees with the
  effective configuration.
- **Ceilings.** A trailing-day cost ceiling of 20 **parks** every governed entry
  with a computed resume instant; a per-ticket cost ceiling of 30 **stops** the
  delivery with a classified refusal and cannot reopen.
- **Watch targets.** The subscription quota windows and the DeepSeek balance floor
  (2 USD) are declared watch targets, read-only. Both targets declare
  `maxAgeSeconds: 900`, `headroomPercent: 80`, `expirePercent: 50` and
  `burnWindowSeconds: 3600`; the shared observation refresh seam persists latest
  observations into the `provider.observation` ledger and the blocked-by-headroom
  or below-floor provider switches/refuses through the profile seam. `provider profile resolve`
  consumes recorded park state synchronously, so a provider the parks listing
  already shows as parked is also ineligible for profile selection before any
  spawn. The synchronous probe reads **no live quota or balance**; live verification belongs to the daemon path.
  Recorded parks are facts, not fetches: resolution performs no quota call, no
  watch transport call, no credential read, and no state write.
- **Declared cost.** The paid entry's declared weekday window is 06:00–10:00 UTC.
  Under the committed effective profile policy the early 01:00–04:00 UTC window
  also closes admission and moves in-flight lanes to a later eligible profile's
  substitute (or parks them when no profile is eligible), and the late window's buffers
  extend it from 05:55 to 10:10 UTC, so the weekday 04:05–05:55 UTC gap is the
  only open interval; weekends and public holidays remain unrestricted. Giving
  paid capacity back outside the effective windows is the stated trade-off.
- **Retired dependency.** The shell profile directory and the pre-iteration hook
  are not on this repository's delivery path: this repository installs no
  pre-iteration hook and does not source a legacy shell profile, so the typed
  delivery path reads configuration only. If an operator's legacy hook or profile
  directory is present, it is left untouched and is reached only by the retained
  shell fallbacks (`deliver-ticket.sh`, `ceo-loop.sh`) as an opt-in input. The
  [hook guide](zai-peak-hours-hook.md) keeps the example for other adopters.
