---
id: TDR-0103
decision_type: tdr
status: Proposed
created: 2026-12-30
decision_date: null
last_updated: 2026-12-30
summary: "GH-421 DEC-01 to DEC-08: a running lane does not park by default when a provider it uses enters a peak window, reaches quota exhaustion or is below its balance floor — the owner decision comment of 2026-11-27 on GH-421 supersedes the ticket body's park-by-default alternative. The dispatch-owned watch and the resident daemon watch share one pure switch-or-park decision layer (packages/core/src/domain/daemon-peak-pause.ts, decidePeakWatch) that moves each affected seat to the first later eligible profile's substitute through the admission profile engine's pure seat-substitution function (substituteSeat) injected as a seam from app-layer callers — the domain layer keeps ../provider/peak.js as its only domain-to-provider import — and parks the lane only when no profile supplies a substitute for an affected seat. A session already running on the affected provider receives exactly one bounded-grace stop request through the delivered terminate seam and restarts from preserved state on the substituted seat in the same branch and worktree with no second session and no re-dispatch; exactly one dispatch.attempt/switched frame per switch (seat, provider left, provider and model moved to, cause) is emitted under taxonomy v3 with every v2 kind and payload unchanged; dispatch and daemon lane records carry additive bounded seatSwitches (cap DISPATCH_MAX_SEAT_SWITCHES = 8); a seat returns to its bound provider between sessions when the condition clears — the open entry is closed with endedAt and no switch event is emitted — never mid-session. With no eligible profile the same layer parks with cause peak-window (until the effective window end), quota-exhausted (until the limit reset) or balance-below-floor (no expiry, no --until, no automatic resume, a classified stop naming the top-up); QUEUE_PARK_CAUSES grows from six to eight with condition pairs and queue release --park grammar in both the edge and the command layer; dispatch status, lanes and board show a lane with an open switch as switched with its current seats and the three park causes with cause and end of wait (board token BOARD_BALANCE_BELOW_FLOOR_NO_RESUME = balance-below-floor-no-resume); the PR report and merge preflight list substituted seats and duration (MESSAGE_SUBSTITUTED_SEAT_MAX = 8, substituted-seats name kind) only when substitutions exist, and whether a substituted seat needs a second review stays the coordinator's call. This record scoped-supersedes TDR-0077's park-on-open-window reading, its daemon-untouched clause, its single rule source and its peak-window-only occupancy, discharges TDR-0029's kind-addition trigger as taxonomy v3, and fires TDR-0086's seat-substitution trigger while leaving its DEC-3 eligibility rule standing; TDR-0077, TDR-0029 and TDR-0086 are not edited. It is Proposed and owner acceptance is reserved at the GH-421 pull-request review."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os dispatch engine, resident daemon supervision, provider profiles, event taxonomy, queue parks, operator surfaces and merge preflight"
decision_scope: repo
review_date: null
ados_distribution: internal
business_impact: "A lane keeps delivering through a provider's peak window or exhaustion whenever a later profile on the preference chain can supply its seat, so a condition that today idles the lane for the length of a window or until a reset costs one bounded-grace stop and a restart instead; parking becomes the exception confined to the no-eligible-seat case. The quality trade of a substituted model is reported, not hidden: the pull-request report and the merge preflight name every substituted seat and its duration, and the coordinator keeps the second-review decision. The cost is one shared decision layer with two injected seams, one taxonomy version, two park causes, additive switch history on two lane records and a one-observation-cadence residual per condition."
customer_impact: "An operator sees a lane as switched on dispatch status, lanes (including lanes show) and board with the seats it runs on now, sees a quota-exhausted park with its reset and a balance-below-floor park with no end of wait and the token balance-below-floor-no-resume, reads one switched event per switch on the subscribe surface under taxonomy v3, and finds the substituted seats and their durations in the PR report and the merge preflight. A session on an affected provider is stopped once inside the bounded grace and restarted on the substituted seat from preserved state in the same branch and worktree; no second session is started and nothing is re-dispatched."
classification:
  domains: [dispatch, delivery-lifecycle, provider-profiles, provider, scheduling, events, cost-control, operations, supervision]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: moderate
  stakes: medium
  urgency: medium
  uncertainty: medium
  blast_radius: team
  recurrence: recurring
governance:
  driver: "@decision-advisor (GH-421 contract DEC-01 and DEC-07 route the park-versus-move record to this agent at PH-05-S01)"
  decider: "Juliusz Ćwiąkalski: the park-versus-move rule is the owner's own decision (the GH-421 decision comment of 2026-11-27); the record's acceptance is human, at the GH-421 pull-request review. AI does not accept this R2 record and grants no authority until then."
  contributors:
    - "@pm (GH-421 ticket intake: the owner comment read bottom-up over the body, the scope cross-check against the provider-profiles, peak-pausing, dispatch-engine and resident-daemon pages)"
    - "@contract-author (GH-421 contract revision 18: DEC-01 to DEC-08, API-01 to API-08, AC-01 to AC-14, OQ-01 to OQ-05 and the implementation-decision-details note)"
    - "@readiness-reviewer (Definition-of-Ready rounds 1 to 3: RFIND-05 extended the switch to the resident daemon watch; RFIND-13 placed the seat-substitution seam behind the tier boundary)"
    - "@coder (GH-421 PH-01 to PH-04: the delivered layer, records, events, parks, surfaces and evidence this record reads)"
    - "@decision-advisor (repository analysis over the delivered source, the contract and the TDR-0077, TDR-0086 and TDR-0029 predecessor clauses; this record)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-421 pull-request review)"
  performers:
    - "GH-421 PH-01 to PH-04 (delivered: the shared layer and seams, taxonomy v3, park causes and resume, surfaces, substituted-seat evidence)"
    - "@doc-syncer (GH-421 PH-05-S02: the declared current-truth specs, guides and served command pages reconciled to this record; PH-05-S03 and PH-06: the doc-conformance pins)"
    - "@pm (orchestration, lifecycle state and owner acceptance at the pull request)"
  informed:
    - "Operators of lanes in this repository and in any checkout that runs the product: a lane switches before it parks, what the surfaces show, and what the PR report names"
    - "Coordinators, who keep the second-review decision for work that ran partly on a substituted model"
    - "Taxonomy consumers: the spoken version is v3; a v2-pinned consumer ignores the unknown switched kind and reads stamp drift as before"
    - "Authors of the resident daemon's production watch mount and of the condition-observation wiring: where the seams are and what is not mounted"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "A running lane is observed parking while a later profile on the chain supplies a valid available seat for the affected seat, or switching to a seat no later profile supplies: D-1 and D-2 are reopened with the observation."
  - "The resident daemon composition mounts its watch (the peakPause port) in production, or a composition injects the condition-observation seam: the delivered-mount limits in D-8 are restated then, and the first real quota-exhausted or balance-below-floor switch or park on a real session is recorded."
  - "A second-review policy for substituted work is decided: it is the coordinator's call today (D-7); a policy gate is a new decision and never a local addition to the squash-preflight."
  - "A lane exceeds eight seat switches in one record: whether a counted omission total is added is OQ-01's default, reopened by evidence."
  - "A below-floor park is proposed to resume automatically after a top-up: OQ-03's default (no automatic resume, operator-cleared) is re-decided then."
  - "Profile eligibility is proposed to be re-read as a bindability check: TDR-0086 DEC-3 stays standing until a successor decides it (D-8); this record fires the first half of that trigger and decides nothing about the rule."
  - "The operator stop (dispatch stop) is extended beyond peak-window, or a fourth park cause is framed by the watch: each is its own decision through the same decision layer."
  - "A v2 and v3 taxonomy are asked to be served concurrently, or a further kind is added: v4 is budgeted under TDR-0029's scheme, never an edit to a shipped kind set."
  - "The domain layer is proposed to import provider/profile.ts directly, or the seat-substitution seam is proposed to call a live quota or transport path: C-2 is reopened as a boundary decision."
links:
  related_changes: ["GH-421"]
  supersedes: ["TDR-0077"]
  superseded_by: []
  spec:
    - "doc/changes/2026-12/2026-12-30--GH-421--lane-survives-provider-exhaustion/chg-GH-421-contract.yaml"
    - "doc/spec/features/feature-peak-pausing.md"
    - "doc/spec/features/feature-dispatch-engine.md"
    - "doc/spec/features/feature-provider-profiles.md"
    - "doc/spec/features/feature-resident-daemon.md"
    - "doc/spec/features/feature-event-taxonomy.md"
    - "doc/spec/features/feature-scheduling-engine.md"
    - "doc/spec/features/feature-supervise.md"
    - "doc/spec/features/feature-board.md"
    - "doc/guides/provider-conditions-and-parks.md"
  contracts:
    - "packages/core/src/domain/daemon-peak-pause.ts"
    - "packages/core/src/provider/profile.ts"
    - "packages/core/src/app/dispatch-peak-pause.ts"
    - "packages/core/src/app/dispatch.ts"
    - "packages/core/src/app/daemon-supervision.ts"
    - "packages/cli/src/daemon-compose.ts"
    - "packages/cli/src/production.ts"
    - "packages/core/src/contracts/dispatch.ts"
    - "packages/core/src/contracts/daemon.ts"
    - "packages/core/src/contracts/taxonomy.ts"
    - "packages/core/src/contracts/queue.ts"
    - "packages/core/src/contracts/status.ts"
    - "packages/core/src/contracts/owner-gate-sla.ts"
    - "packages/core/src/contracts/verify-gates.ts"
    - "packages/core/src/messages/delivery-text.ts"
    - "packages/core/src/domain/event-projection.ts"
  diagrams: []
  decisions: ["TDR-0077", "TDR-0078", "TDR-0086", "TDR-0029", "TDR-0025", "TDR-0051", "TDR-0030", "TDR-0049", "TDR-0052", "TDR-0097", "TDR-0028", "TDR-0040", "TDR-0082", "ADR-0013", "TDR-0090", "TDR-0092", "TDR-0102"]
  experiments: []
  metrics: []
  roadmap_items: ["M4"]
---

# TDR-0103: A Running Lane Survives Provider Exhaustion and Peak Windows by Moving Affected Seats and Parking Only When No Profile Is Eligible

> **Traceability.** Change GH-421 (milestone M4: Jaiship-native delivery), decisions DEC-01 to DEC-08 and interface API-06: "When a provider a running lane uses enters its peak window, reaches its limit or is below its balance floor, does the lane park by default or move affected seats, and where is this recorded?" The answer is the owner's decision comment of 2026-11-27, which supersedes the ticket body's park-by-default alternative: a running lane moves affected seats and parks only when no profile is eligible. The record is authored at PH-05-S01, after PH-01 to PH-04 delivered the mechanisms and before PH-05-S02 reconciles the pages, so it states the delivered truth the pages must then describe. It is `Proposed`; `decision_date` stays null until the owner accepts it at the GH-421 pull-request review. The record decides; it delivers nothing.

## Context

Before GH-421 a lane's response to a provider condition was one verb. TDR-0077 made the one-shot dispatch run path watch the lane it started and park it whenever its nominated profile's `peakWindows` branch had an open window; the resident daemon's watch (`decidePeakStops`) parked every in-flight lane whose nominated profile window was open in the same way (`packages/core/src/domain/daemon-peak-pause.ts`; `doc/decisions/TDR-0077-dispatch-owned-window-watch.md` D1, D3). The stop was one bounded-grace terminate call, the park one complete episode under taxonomy v2 (`stop`, `parked`, `resumed`, `park-edge`; TDR-0029), the resume the preserved state on the same branch and worktree, and the occupancy rule any standing `peak-window` park (TDR-0077 D8). A quota limit reached or a pay-per-token balance below its floor while the lane ran had no lane-watch vocabulary at all: the queue park set had six causes (`provider-window`, `provider-quota`, `preempted-for-close-item`, `peak-window`, `owner-hold`, `liveness-stall`), the status and board park filters accepted `peak-window` and `owner-hold` only, and `queue release --park` permitted `--until` for `provider-window` and `peak-window` only (`packages/core/src/contracts/queue.ts`; `packages/cli/src/edge.ts`; GH-421 contract VFACT-02).

Admission already did what a running lane could not. `selectProfile` walks the preference chain over recorded availability and substitutes a seat whose provider is recorded unavailable from the first later profile that is eligible and capability-adequate, with no fetch and no write (`packages/core/src/provider/profile.ts`; VFACT-03). A lane nominated to a profile whose provider then entered its window kept the nomination stored on its durable lane record and parked, although a later profile on the chain could supply the seat. Lane records carried the nomination and seats but no switch history; the production composition cached one dispatch profile context per composition; the PR and landing text had no lane-switch source; the squash-preflight gate cited `squash-signals` only (VFACT-04, VFACT-07, VFACT-08).

**Why now.** The owner's decision comment of 2026-11-27 on GH-421 settles the direction: the lane does not park by default; its affected seats move to the next eligible profile, the running session receives the bounded-grace stop of #413 and is started again on the substituted seat from the preserved state in the same branch and worktree, one `switched` event names each switch, the surfaces show the lane as switched, the quality trade is reported in the PR report and merge preflight, and a seat returns to its bound provider between sessions. The lane parks only when no profile is eligible for a seat, and then the ticket body's exhaustion items apply: cause `quota-exhausted` with `until` equal to the limit reset, `balance-below-floor` with no automatic resume, resume from preserved state at the reset with no second session, an exhausted provider never retried, and a visible park, cause and end of wait. The ticket requires that decision recorded with its full specification, and the contract fixes where: this record (GH-421 DEC-01, API-06, PH-05-S01).

## Problem Framing (Clarified)

**The decision question.** When a provider a running lane uses enters a peak window, reaches quota exhaustion or is below its balance floor, under what rule does the lane move seats, stop and restart a running session, record and emit the switch, return to its bound provider, and park — and how is that done once, for both the dispatch-owned watch and the resident daemon watch, without a new state record kind, a migration, a second session, a live quota call inside the decision, or a policy the owner did not decide?

**What is happening now.** The shared switch-or-park decision layer (`decidePeakWatch` in `packages/core/src/domain/daemon-peak-pause.ts`) is delivered and used by both watches; the lane and daemon records carry bounded `seatSwitches`; taxonomy v3 declares `dispatch.attempt/switched`; the park vocabulary, the release grammar, the surfaces and the evidence sections carry the two new causes and the substituted seats; and the tests PH-01 to PH-04 extended are green (GH-421 pm-notes, PH-01 to PH-04). The record has not yet been written, so the owner rule and the design choices behind that delivery are not yet durable.

**Root cause versus symptom.** The symptom was a lane idling through a window or an exhaustion while a later profile could supply its seat. The cause is that the delivered watch had one verb — park — and no way to ask admission's own question, "which later profile supplies this seat?", for a lane already running. The fix is not a second watcher or a parallel substitution path: it is to give the one decision layer the one pure function admission already has, injected from the app layer that may import it, and to let the park path run only when the answer is "none".

**What is in scope.** The park-versus-move rule; the shared layer and its two injected seams; the running-session stop and preserved restart; the switch record, its cap and the return rule; the `switched` event under taxonomy v3; the three no-eligible-profile parks with their frames, resume and classified stop; the queue park vocabulary and release grammar; the switched and park facts on `dispatch status`, `lanes` and `board`; the substituted-seat evidence in the PR report and merge preflight; per-spawn profile-context resolution; the release and compatibility posture; and what is deliberately not decided.

**What this record does not reopen.** Admission's order and nomination rule (TDR-0028, TDR-0049, TDR-0050, TDR-0019); seat binding (TDR-0040, TDR-0082); the terminate operation (TDR-0051); the park-time preservation classification (TDR-0030); the restart budget (TDR-0052, TDR-0097); the lease through the park (TDR-0078, TDR-0080); the window rule data, its zone and day scope (ADR-0013, TDR-0086); the state record set, its routing and durability classes (TDR-0090, TDR-0092, TDR-0102); the review-round reviewer seat resolution (GH-599); and the second-review policy, which stays the coordinator's call.

## Constraints (Hard Requirements)

> **Table stakes:** no secret, credential or absolute host path in any record, surface or report; no new external dependency, workspace package or listener; no live quota or transport call inside a pure selection or watch decision beyond the injected clock and observation seams; no `.jaiship/config.yaml`, CI workflow, package version, lockfile or surface-map edit beyond the one five-package minor changeset. Every alternative below keeps them, so they are not listed per constraint.

### C-1: The owner rule — switch first, park only when no profile is eligible

- **Statement:** A running lane does not park by default. When a seat's bound provider enters an open peak window, reaches quota exhaustion or is below its balance floor while the lane runs and a later profile in the preference chain supplies a valid available seat, the affected seat moves to that substitute for every session spawned after the switch, for both dispatch-owned and daemon-supervised lanes. The lane parks only when no profile supplies a substitute for an affected seat. A composition that supplies no seat-substitution seam keeps the delivered park path.
- **Source:** AC (GH-421 DEC-01, AC-01, AC-06; the owner decision comment of 2026-11-27) + prior decision (TDR-0077 D1's replacement truth, scoped-superseded here)
- **Verification:** test (TC-01, TC-06, TC-35: an open window with a later eligible substitute switches the seat and appends no park; the same condition with no eligible substitute parks; a no-seam composition parks as delivered) + review (no park record is appended for a switch)
- **Negotiable:** no

### C-2: Reuse, never parallel — one shared decision layer, boundary-pure, with injected seams

- **Statement:** The dispatch-owned watch (`packages/core/src/app/dispatch-peak-pause.ts`, `dispatch.ts`) and the resident daemon watch (`packages/core/src/app/daemon-supervision.ts`, `packages/cli/src/daemon-compose.ts`) call one pure switch-or-park decision layer in `packages/core/src/domain/daemon-peak-pause.ts` over recorded availability, injected clock and injected observations. The domain layer keeps `../provider/peak.js` as its only domain-to-provider import and never imports `provider/profile.ts`: it receives the profile engine's pure seat-substitution function (`substituteSeat`) and the condition-observation lookup as seams injected by app-layer callers. The bounded-grace stop, the terminate seam, the preserved-state classification, the park record family, the resume path and the occupancy rule are the delivered ones; no parallel stop, park or substitution path is added.
- **Source:** AC (GH-421 DEC-06, API-01, AC-02; RFIND-05, RFIND-13) + prior decision (TDR-0077 C-2, D2; TDR-0051; TDR-0030) + delivered `packages/core/src/domain/daemon-peak-pause.ts:23-50` and `tests/boundaries/boundaries.test.ts` (`tier-domain-not-provider`)
- **Verification:** test (the boundary matrix and its firing negative fixture; the parity, determinism and hermetic peak suites: cmd-switch, cmd-park) + code review (the domain file's import list; the seams are function parameters, not module imports)
- **Negotiable:** no

### C-3: One bounded-grace stop and a preserved-state restart on the substituted seat, no second session, one event per switch

- **Statement:** A session already running on the affected provider receives exactly one bounded-grace stop request through the delivered terminate seam, with the composed grace, and restarts from preserved state on the substituted seat in the same branch and in the same worktree without a second session or a re-dispatch of the work item; an unconfirmed stop switches nothing. Exactly one `switched` event per switch is emitted, naming the seat, the provider left, the provider and model moved to, and the cause. Every later spawn in the lane uses the substituted binding until the return rule closes it.
- **Source:** AC (GH-421 DEC-01, DEC-02, AC-02, AC-01; the owner decision comment item 1 and item 2) + prior decision (TDR-0077 C-5; TDR-0051 DC-2 to DC-4; TDR-0030)
- **Verification:** test (TC-02, TC-33: one terminate request per switch episode, one preservation classification, one resume on the substituted seat, same branch and worktree, `reDispatched` false; one `switched` frame per new `switchId`) + review (no second spawn ordinal and no second nomination is created by a switch)
- **Negotiable:** no

### C-4: Record and taxonomy discipline — additive, bounded, versioned, no new kind

- **Statement:** `DispatchLaneRecord` and `DaemonLaneRecord` gain additive optional `seatSwitches` (at most `DISPATCH_MAX_SEAT_SWITCHES = 8` most recent entries, each `{switchId, seat, fromProvider, fromModel?, fromProfile?, toProvider, toModel, toProfile, cause, switchedAt, endedAt?}` with cause in the closed `DISPATCH_SEAT_SWITCH_CAUSES = [peak-window, quota-exhausted, balance-below-floor]`), carried on every active record the invocation appends and on the terminal record, absent on pre-change records. The `switched` kind is added as taxonomy v3; every v2 kind and payload field list is unchanged; one spoken version. No new state record kind, shard routing row, schema-version bump or migration appears; the routed kind counts stay 16 change-shard, 47 group and 65.
- **Source:** AC (GH-421 DEC-02, DEC-08, AC-07, AC-12, AC-14) + prior decision (TDR-0029's revisit trigger and C-4; TDR-0025; TDR-0090 C-6; TDR-0092 D-1) + delivered `packages/core/src/contracts/dispatch.ts:743-771`, `packages/core/src/contracts/taxonomy.ts:26,258-275`
- **Verification:** test (TC-07, TC-19, TC-20, TC-25, TC-26: the cap and declared keys on active and terminal records, pre-change records read unchanged, v3 declaration with v2 kinds byte-identical, routing counts unchanged, export inventories match) + review (no new record kind or migration in the diff)
- **Negotiable:** no

### C-5: A seat returns to its bound provider between sessions, never mid-session

- **Statement:** At a session boundary after the window ends or the limit resets, the effective binding returns to the bound provider and model, the open entry is closed with `endedAt`, and no `switched` event is emitted for the return. While a session is running the effective binding stays on the substituted seat even when the condition clears; no return ever happens mid-session.
- **Source:** AC (GH-421 DEC-06, AC-07; the owner decision comment item 5) + prior decision (TDR-0040 C-1: one spawn binds exactly one seat; TDR-0082: the committed binding stays the bound seat)
- **Verification:** test (TC-07: the running session keeps the substituted seat after the window ends; the next session boundary returns and closes `endedAt` with no new frame) + review (the return is evaluated only between sessions)
- **Negotiable:** no

### C-6: Parks are condition-specific, reuse the delivered condition types, and never call the affected provider

- **Statement:** When no profile is eligible for an affected seat the lane parks through the same bounded-grace stop and park machinery with cause `peak-window` (`until` equal to the effective window end), `quota-exhausted` (`until` equal to the limit reset; both on the expiry-carrying `provider-window` condition with complete episode fields, one `stop`, one `parked` and one `park-edge` frame, preserved resume at window end or reset on the same branch and worktree, `resumed` emitted) or `balance-below-floor` (the no-expiry `provider-quota` condition, `until` absent, only `park-edge`, a classified stop naming the top-up waited for, no automatic resume). Between park and resume the affected provider receives zero model calls and is never retried while the condition remains. `QUEUE_PARK_CAUSES` grows from six to eight by appending the two causes; `queue release --park` requires `--until` for `quota-exhausted` and refuses it for `balance-below-floor` in both the edge and the command layer. No new park record field and no provider condition or park vocabulary is added.
- **Source:** AC (GH-421 DEC-03, API-02, AC-03, AC-04, AC-05, AC-06, AC-14; the ticket body's exhaustion items) + prior decision (TDR-0077 C-5, C-6, D5; TDR-0077's revisit trigger on a further park cause) + delivered `packages/core/src/contracts/queue.ts:190-235`, `packages/cli/src/edge.ts:9944-9960`, `packages/cli/src/commands/queue.ts:389,869-880`
- **Verification:** test (TC-03, TC-04, TC-05, TC-06, TC-30, TC-31: one stop request, the cause, `until` and condition per branch, the frames per branch, resume timing, zero calls, the classified stop, the grammar in both layers) + review (no live quota or transport call in the decision or resume paths)
- **Negotiable:** no

### C-7: Surfaces are additive and byte-identical when nothing changed

- **Statement:** `dispatch status`, `lanes` (including `lanes show`) and `board` show a lane with an open switch as switched with its current effective seats (seat, provider, model, profile, substituted, bound provider), derived from open switch entries on the newest `dispatch.lane` or `daemon.lane` record; the fact is absent when no switch is open and pre-change output is byte-identical. `STATUS_LANE_PARK_REASONS` and `BOARD_PARKED_REASONS` grow from `[peak-window, owner-hold]` to `[peak-window, owner-hold, quota-exhausted, balance-below-floor]`; the board's parked row carries `until` for `quota-exhausted` and `until: null` with the additive token `BOARD_BALANCE_BELOW_FLOOR_NO_RESUME = balance-below-floor-no-resume` for `balance-below-floor`. `DISPATCH_LANE_STATES`, `QUEUE_LANE_STATES` and `BOARD_LANE_STATES` are unchanged: `switched` is an additive optional fact, not a state value.
- **Source:** AC (GH-421 DEC-04, API-04, AC-08, AC-09, NG-05) + delivered `packages/core/src/contracts/status.ts:760-765`, `packages/core/src/contracts/owner-gate-sla.ts:138-150`
- **Verification:** test (TC-08, TC-09, TC-11, TC-12, TC-13, TC-14: the switched fact and current seats on each surface, absence and byte-identity without a switch, the three park causes with end of wait, the token, unchanged closed state sets) + review (no new board or status section)
- **Negotiable:** no

### C-8: Evidence, not policy — substituted seats and duration within existing bounds, no second-review gate

- **Statement:** The PR report and the merge preflight list the seats that ran on a substituted model and for how long — `MessageDeliveryTextFacts.substitutedSeats` bounded at `MESSAGE_SUBSTITUTED_SEAT_MAX = 8`, each with `durationSeconds = max(0, floor(((endedAt ?? nowMs) - switchedAt) / 1000))`, rendered as bounded sections only when substitutions exist, no-substitution output byte-identical — and the squash-preflight citation carries a `substituted-seats` name list within `VERIFY_GATES_MAX_CITATION_NAMES = 8` and `VERIFY_GATES_MAX_NAME_CHARS = 120`. No second-review policy gate or reason is added: whether a round or PR whose work ran partly on a substituted model needs a second review remains the coordinator's call.
- **Source:** AC (GH-421 DEC-05, API-05, AC-10, AC-11, NG-01, NG-02; the owner decision comment item 4) + delivered `packages/core/src/messages/delivery-text.ts:24,112-114,192`, `packages/core/src/contracts/verify-gates.ts:122,152-153,754`
- **Verification:** test (TC-10, TC-15, TC-16, TC-17, TC-18: the bounded report and duration for ended and open switches, byte-identity without switches, the bounded citation names, `MergeContractMetadata` transmission, no new closed reason) + review (message commands stay read-only)
- **Negotiable:** no

### C-9: Admission, nomination and scope preserved; the operator stop and the record set untouched

- **Statement:** The admission order (nominate, seat binding coverage, preflight, owner-hold, lease claim) is unchanged, one nomination per dispatch stands and a resume never re-nominates; the already-delivered change-artifact preflight re-run is not duplicated or reimplemented. Production resolves profile context per spawn or seat switch rather than reusing one cached context across switches. `dispatch stop` stays `peak-window`-only; the review family and its records are untouched; the release posture is exactly one five-package minor changeset naming `@delivery-os/core`, `@delivery-os/adapters`, `@delivery-os/cli`, `@delivery-os/mcp` and `@delivery-os/opencode` with `@delivery-os/testkit` absent, and rollback is a normal revert including it.
- **Source:** AC (GH-421 DEC-06, DEC-08, NG-03, NG-06, AC-14, API-08) + prior decision (TDR-0028 D1; TDR-0019; TDR-0077 D7; TDR-0083) + delivered `packages/cli/src/commands/dispatch.ts:639-646`, `packages/cli/src/production.ts:12565-12585`
- **Verification:** test (TC-22, TC-23, TC-24, TC-28, TC-29: refusal before any session in the delivered order, no duplicate preflight call, exactly one changeset with the declared packages and a non-empty rollback body, pre-existing changesets byte-identical) + review (no config, CI, version or lockfile edit)
- **Negotiable:** no

## Decision Drivers

**Delivery drivers (ranked):**

1. **A lane keeps delivering when a later profile can supply its seat.** The window or the exhaustion is a provider condition, not a statement that the work must stop; a later profile on the chain is the already-declared remedy.
2. **The owner's rule, as stated.** The switch reuses what admission does (seat substitution from a later profile), applies to every session spawned after it, gives the running session the #413 stop and a preserved restart in the same branch and worktree, returns between sessions, and parks only when nothing supplies the seat.
3. **One answer from both watches.** The dispatch-owned watch and the resident daemon watch must never diverge on the same condition; one decision layer is the only way to keep that true without a parity test per branch.

**Engineering drivers:**

4. **Reuse, never parallel.** The stop, terminate, preservation, park, resume and occupancy machinery is delivered and proven; the switch is a new arm of the same layer, not a second layer.
5. **Boundary purity.** The domain layer's only domain-to-provider edge is the shared peak helpers; the profile engine's substitution is injected as a function, so the dependency matrix stays as pinned.
6. **Additive and byte-identical when nothing changed.** Optional fields, a bounded list, an additive fact and additive sections keep every pre-change record, event and output readable and unchanged.
7. **One spoken taxonomy version.** A new kind is a new version under the delivered scheme, never an edit to a shipped kind set.

**Operating drivers:**

8. **The cost gate stays closed.** No model call reaches a provider inside its window or while exhausted; an exhausted provider is never retried while exhausted.
9. **The quality trade is reported, not hidden.** Substituted seats and their durations are evidence the coordinator reads; the second-review decision is not smuggled in as a gate.
10. **Solo-maintainer cost.** No new record kind, no migration, no new dependency; bounded lists everywhere; the seams are function parameters a composition can leave out.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor`, per GH-421 contract DEC-01, DEC-07 and PH-05-S01.
- **Decider / Approver:** Juliusz Ćwiąkalski. The park-versus-move rule is the owner's own decision (the GH-421 decision comment of 2026-11-27); the record's acceptance is human, at the GH-421 pull-request review. The AI does not accept this record; `decision_date` stays null until that acceptance.
- **Contributors:** `@pm` (ticket intake and the owner comment read over the body); `@contract-author` (DEC-01 to DEC-08, API-01 to API-08, AC-01 to AC-14, OQ-01 to OQ-05); `@readiness-reviewer` (RFIND-05 extended the switch to the resident daemon watch; RFIND-13 placed the seat-substitution seam behind the tier boundary); `@coder` (PH-01 to PH-04); `@decision-advisor` (repository analysis over the delivered source and the predecessor clauses).
- **Required reviewers:** `@reviewer`; the human owner at the GH-421 pull-request review. No `@decision-critic` pass is commissioned: the rule is owner-decided, the load-bearing facts are delivered code read for this record and delivered predecessor records, the Definition-of-Ready gate already challenged the design across three rounds (RFIND-05, RFIND-06, RFIND-13), and the change's own switch, park, surface, message, taxonomy and compatibility suites read the delivery. The owner may commission one at the pull request.
- **Performers:** GH-421 PH-01 to PH-04 (delivered); `@doc-syncer` reconciles the declared pages in PH-05-S02 and the doc-conformance pins in PH-05-S03 and PH-06; `@pm` orchestrates and records owner acceptance at the pull request.
- **Informed:** operators and adopters (a lane switches before it parks; what the surfaces show); coordinators (the second-review call); taxonomy consumers (v3); the authors of the daemon's production watch mount and of the condition-observation wiring.

**Type and rigor note.** TDR. The question is how the delivered dispatch and daemon lane watches, the delivered park machinery and the delivered admission profile engine are composed into one switch-or-park behavior inside the already-decided architecture (TDR-0077, TDR-0028, TDR-0051), and what that behavior is. It is **R2, not R1**: it sets the rule every future provider condition is handled under, extends `negotiable: no` clauses of a delivered record by scoped supersession, versions the public event taxonomy, and every checkout inherits the behavior. It is **not R3**: the rule is the owner's explicit decision, every change is additive (a revert restores the delivered park-by-default reading, and a shipped v3 stamp becomes historical rather than harmful), and it introduces no new authority, store or migration. `reversibility` is `moderate` for that reason; `blast_radius` is `team` because the CLI and JSON surfaces change additively and the event surface changes version.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| The owner's decision comment of 2026-11-27 on GH-421 decides: no park by default; affected seats move through the admission seat substitution; the running session gets the #413 bounded-grace stop and restarts from preserved state on the substituted seat in the same branch and worktree; one `switched` event per switch; `dispatch status`, `lanes` and `board` show the lane as switched; the PR report and merge preflight name substituted seats and duration while the second review stays the coordinator's call; a seat returns between sessions. It supersedes the ticket body's park-by-default alternative. | FACT | GH-421 pm-notes intake (read 2026-12-30 by `@pm`); GH-421 contract DEC-01 (revision 18) | The rule D-1 records would not be the owner's. | High |
| `decidePeakWatch` in `packages/core/src/domain/daemon-peak-pause.ts` is the one decision layer both watches call; it evaluates each affected seat, asks the injected seat-substitution seam, records one switch per affected seat with a substitute, and parks the lane with the first unsubstituted seat's condition when any affected seat has none; a lane with no seam supplied parks as delivered. | FACT | `packages/core/src/domain/daemon-peak-pause.ts:365-627` (read 2026-12-30) | D-2's all-or-nothing and degradation statements would be wrong. | High |
| `daemon-peak-pause.ts` imports `#contracts`, `../provider/peak.js` and `./dispatch-resume.js` only; `substituteSeat` (`packages/core/src/provider/profile.ts:706`) is passed as a function parameter by `dispatch-peak-pause.ts` and `daemon-supervision.ts`. | FACT | `packages/core/src/domain/daemon-peak-pause.ts:23-50,165-167`; `packages/core/src/app/dispatch-peak-pause.ts:118-119`; `packages/core/src/app/daemon-supervision.ts:83-85,245-258` (read 2026-12-30) | C-2's boundary statement would rest on nothing. | High |
| The switch stop composes its grace as the smallest of the remaining profile grace, the kill grace and the time to the condition's end, makes exactly one terminate call, switches nothing on an unconfirmed stop, and treats an absent session as `session-state-not-preserved` while still switching. | FACT | `packages/core/src/app/dispatch-peak-pause.ts:110-187` (read 2026-12-30); TC-33 | C-3's exactly-once and preservation statements would be inaccurate. | High |
| `DISPATCH_MAX_SEAT_SWITCHES = 8`, `DISPATCH_SEAT_SWITCH_CAUSES = [peak-window, quota-exhausted, balance-below-floor]`, the `DispatchSeatSwitch` shape, `seatSwitches?` on `DispatchLaneRecord` and on `DaemonLaneRecord`, `appendBoundedSeatSwitch` (deduplicated by `switchId`, newest eight kept) and `reconcileSeatSwitches` (closes `endedAt` when the bound profile's window is not open and the provider is not declared unavailable) are delivered. | FACT | `packages/core/src/contracts/dispatch.ts:743-771,896`; `packages/core/src/contracts/daemon.ts:9,193`; `packages/core/src/domain/daemon-peak-pause.ts:211-249` (read 2026-12-30) | D-4's record statements would be wrong. | High |
| `TAXONOMY_VERSION` is `v3`; `dispatch.attempt` declares kind `switched` with payload fields `ref`, `seat`, `fromProvider`, `fromModel?`, `toProvider`, `toModel`, `toProfile`, `cause`, `switchedAt`, `episodeId?`; the projection emits one `switched` frame per new `switchId` from `dispatch.lane` and `daemon.lane` records. | FACT | `packages/core/src/contracts/taxonomy.ts:26,258-275`; `packages/core/src/domain/event-projection.ts` (read 2026-12-30); TC-19, TC-20 | D-4's event statement would be wrong. | High |
| `QUEUE_PARK_CAUSES` is eight (the delivered six in position, then `quota-exhausted`, `balance-below-floor`); `QUEUE_PARK_CAUSE_CONDITION_PAIRS` maps `quota-exhausted` to `provider-window` and `balance-below-floor` to `provider-quota`; the edge and command release grammars accept both, `--until` required for `quota-exhausted` and refused for `balance-below-floor`. | FACT | `packages/core/src/contracts/queue.ts:190-235`; `packages/cli/src/edge.ts:9944-9960`; `packages/cli/src/commands/queue.ts:389,869-880` (read 2026-12-30); TC-30 | D-5's vocabulary and grammar statements would be wrong. | High |
| `standingPeakPark` treats a standing `peak-window`, `quota-exhausted` or `balance-below-floor` park as occupancy; the resume half returns `none` for a `balance-below-floor` park (it never auto-resumes); the dispatch run ends a below-floor park as the failure token with `provider.quota.exceeded`, the message `balance-below-floor: the lane waits for the top-up (<top-up>)` and the evidence ref `park:balance-below-floor`. | FACT | `packages/core/src/app/dispatch-peak-pause.ts:36-55,323-325`; `packages/core/src/app/dispatch.ts:2634-2660` (read 2026-12-30); TC-05 | D-5's no-automatic-resume and classified-stop statements would be wrong. | High |
| `STATUS_LANE_PARK_REASONS` and `BOARD_PARKED_REASONS` are `[peak-window, owner-hold, quota-exhausted, balance-below-floor]`; `BOARD_BALANCE_BELOW_FLOOR_NO_RESUME = balance-below-floor-no-resume` beside the delivered `BOARD_OWNER_HOLD_NO_EXPIRY`. | FACT | `packages/core/src/contracts/status.ts:760-765`; `packages/core/src/contracts/owner-gate-sla.ts:138-150` (read 2026-12-30); TC-08, TC-12 | D-6's surface statements would be wrong. | High |
| `MESSAGE_SUBSTITUTED_SEAT_MAX = 8`, the `Substituted seats` PR section and landing block rendered only when entries exist, `substituted-seats` in the verify-gates name kinds and in the squash-preflight gate kinds, bounds `8` names of `120` characters. | FACT | `packages/core/src/messages/delivery-text.ts:24,112-114,192`; `packages/core/src/contracts/verify-gates.ts:122,152-153,754`; `packages/core/src/domain/verify-gates.ts:211,1037,1167` (read 2026-12-30); TC-10, TC-15 to TC-18 | D-7's evidence statements would be wrong. | High |
| TDR-0077 decides park-on-open-window for the dispatch-owned watch, states the daemon is untouched, fixes the nominated profile's `peakWindows` as the one rule source, and makes any standing `peak-window` park the occupancy; its revisit trigger on a further park cause says the delivered projection or resume decision framing one reopens that record and that `dispatch stop` extends to a cause only through its own decision. | FACT | `doc/decisions/TDR-0077-dispatch-owned-window-watch.md` C-3, C-5, C-6, D1, D3, D8, D9, `revisit_triggers` (read 2026-12-30) | The scoped supersession in D-8 would have no clause to name. | High |
| TDR-0029 fixes that a kind addition is a new declared version, never an edit to a shipped kind set, and one spoken version at a time; TDR-0086 pins profile eligibility as "every declared provider is available" and ties its revisit trigger to seat substitution consuming declared peak conditions. | FACT | `doc/decisions/TDR-0029-event-taxonomy-v2-peak-pause-kinds.md` `revisit_triggers`, C-4; `doc/decisions/TDR-0086-peak-window-day-scope-and-zone-civil-weekday.md` DEC-3, `revisit_triggers` (read 2026-12-30) | D-4's version statement and D-8's relationship to TDR-0086 would be unfounded. | High |
| No production composition injects the condition-observation seam or the daemon's `peakPause` port; production injects `seatSubstitute` (re-reading configuration per switch and marking the affected provider unavailable for the substitution) and no `availabilityFor`; the production `unexpiredStandingPark` closure reads `peak-window` parks only; `dispatch stop` admits `peak-window` only. | FACT | `packages/cli/src/production.ts:6529,14228-14250,14282-14352` (no `conditionsFor`, `availabilityFor` or `peakPause` identifier in the file); `packages/cli/src/commands/dispatch.ts:639-646` (read 2026-12-30) | The delivered-mount limits in D-8 would be misstated. | High |
| The committed preference chain (`delivery`, then `subscription`, `paid`) supplies a substitute for most seats of a profile whose provider is affected, because the three profiles share providers and declare 24 roster seats each. | ASSUMPTION | `.jaiship/config.yaml` as read at GH-420 (VFACT-12); the production substitution probe marks only the affected provider unavailable | If no later profile supplies a seat, the lane parks as before; the rule and the record stand, only the realized switch rate is lower. | Medium-High |
| The in-window or exhausted spend of a lane is bounded to one observation cadence plus the applied grace per condition, as the delivered peak watch's residual is. | ASSUMPTION | TDR-0077 C-4's cadence bound, carried over to the switch arm | A longer residual would be a cost finding, not a rule change; it reopens C-6's zero-calls verification with the measurement. | Medium |
| A lane rarely exceeds eight seat switches on one record; when it does, the nine-earliest entries are omitted and every switch still emitted its one frame. | ASSUMPTION | OQ-01's default; `appendBoundedSeatSwitch` keeps the newest eight | The PR report would under-report long-flapping lanes; a counted omission total would then be owed. | Medium |
| The first real switch, stop, preserved restart and return on a real harness session, and the resident daemon's production mount of the watch, are not yet observed on the reference host. | TO-CONFIRM | The change proves the layer over injected seams (PROOF-01, PROOF-02 `notProven`); TDR-0077's "daemon mount" question | Mechanisms proven by fixtures may differ on a live harness; the reference-host observation is the hand-off, not a merge gate. | - |
| Whether profile eligibility should be re-read as a bindability check now that seat substitution consumes a watch-observed declared peak condition. | TO-CONFIRM | TDR-0086 DEC-3 stands; this record decides nothing about the rule | An unsound relaxation would let a seat run inside a window; it stays a successor's decision. | - |

The facts that carry this decision are read in the delivered source, the contract and the three predecessor records on 2026-12-30. The chain coverage, the cadence residual and the switch volume are disclosed as assumptions; the live behaviour and the eligibility re-read are `TO-CONFIRM`, not waived.

## Mental Models & Techniques Used

- **First principles:** what must be true for a lane to survive a provider condition honestly? (i) a later profile can supply the seat through the same function admission uses; (ii) a running session is stopped once, inside the bounded grace, and restarted from preserved state on the same branch and worktree; (iii) the switch is recorded, emitted and visible; (iv) the seat comes home between sessions; (v) the lane parks only when nothing supplies it, with the cause and end of wait stated. D-1 to D-6 are these five properties.
- **Inversion:** what makes a switch dangerous? A second session or a re-dispatch (answered by the preserved-state restart and `reDispatched` false), a return mid-session (answered by C-5), a model call to the affected provider inside its window (answered by the grace bound and the zero-calls resume), a hidden quality trade (answered by the substituted-seat evidence), two watches disagreeing (answered by one layer), and a domain layer importing the provider engine (answered by the injected seam).
- **Second-order thinking:** switching only some seats of a lane while another parks would split the lane across two providers with one parked record — so the decision is all-or-nothing per lane per observation. A substitute whose own window is open is not detected at switch time because profile eligibility does not evaluate profile-level windows; the whole-life watch sees it at the next observation and switches again or parks, a one-cadence residual named in D-8. Taxonomy v3 retires v2 on the surface, so a v2-pinned consumer reads the stamp as drift exactly as it did at v2.
- **Systems thinking:** the record is one chain — the lane record's `seatSwitches` is the source for the `switched` frame, the switched facts on three surfaces and the substituted-seat evidence in two reports; one bounded list feeds every reader, so the readers cannot disagree.
- **Opportunity cost:** one injected seam and one new arm in the existing layer buy lane survival at the cost of a bounded stop and restart; the alternative, a provider-narrowed profile per rail and an operator re-dispatch, costs an operator action per condition and a second dispatch per work item.
- **Expected value:** a switch costs one bounded-grace stop and a preserved restart (seconds to the applied grace); a park costs the remaining window or the time to the reset with the lane idle. The owner's rule takes the switch whenever a substitute exists and keeps the park's zero-calls guarantee for the no-substitute case.
- **KISS and least mechanism:** one function (`substituteSeat`), one layer (`decidePeakWatch`), one bounded list (`seatSwitches`), one new kind (`switched`), two appended causes. No new record kind, migration, scheduler or policy gate.
- **Reversibility:** every change is additive; a revert restores park-by-default, and a successor record re-decides the rule without touching the data.

## Alternatives Considered

Three axes are in play: whether the lane parks by default or moves seats; whether the move is seat-level through the admission engine or profile-level by re-nomination; whether a running session is stopped and restarted or left to finish on the affected provider; and whether both watches or only the dispatch-owned one get the rule.

### Per-Alternative Constraint-Compliance Evaluation

Legend: ✅ passes · ❌ fails. Every constraint is `negotiable: no`, so no driver score rescues a failing option.

| | C-1 switch first | C-2 one layer, pure | C-3 stop, restart, one event | C-4 additive, v3 | C-5 return between sessions | C-6 parks, zero calls | C-7 surfaces additive | C-8 evidence, no policy | C-9 admission, stop, release |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 keep park-by-default (delivered TDR-0077 reading) | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| ALT-1 park by default, operator re-dispatches onto a narrowed profile | ❌ | ✅ | ❌ | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ |
| ALT-2 profile-level re-nomination: the whole lane moves to the next profile | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ | ✅ | ✅ | ❌ |
| ALT-3 substitute for later spawns only, never stop the running session | ✅ | ✅ | ❌ | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ |
| ALT-4 dispatch-owned watch switches; resident daemon watch keeps parking | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-5 selected: one shared switch-or-park layer with the injected seat-substitution seam | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

### Alternative 0: Keep Park-by-Default (the Delivered TDR-0077 Reading)

- **Eligibility:** Not eligible (fails C-1, C-3, C-4, C-5, C-6, C-7 and C-8).
- **Summary:** Leave both watches parking a lane whenever its nominated profile's window is open, with no switch, no switch record, no `switched` event and no quota or balance park vocabulary.
- **Constraint compliance:** Fails C-1 (the lane parks by default), C-3 (no switch, no event), C-4 (no `seatSwitches`, no v3), C-5 (no return rule), C-6 (the six-cause vocabulary cannot express exhaustion or below-floor), C-7 (no switched fact, two park reasons) and C-8 (no substituted-seat evidence); passes C-2 and C-9.
- **Driver fit:** Serves 4, 7 and 10; fails 1, 2, 3, 5, 6, 8 and 9.
- **Pros:** No change, no new version, no residual.
- **Cons:** A lane idles through every window or exhaustion although a later profile supplies its seat; an exhausted provider stops the lane with no cause, end of wait or zero-calls guarantee; the owner's decision is not delivered.
- **Residual risk:** The cost gate holds only for windows and only by idling the lane.
- **Why rejected:** It is the alternative the owner's 2026-11-27 decision supersedes.

### Alternative 1: Park by Default; the Operator Re-dispatches onto a Provider-Narrowed Profile

- **Eligibility:** Not eligible (fails C-1, C-3, C-6, C-8 and C-9).
- **Summary:** Keep park-by-default and make the remedy an operator act: declare a provider-narrowed profile on the chain (TDR-0086's operational remedy) and re-dispatch the lane onto it after the park.
- **Constraint compliance:** Fails C-1 (the lane still parks by default), C-3 (a re-dispatch is a second dispatch of the work item, and the running session is not restarted on a substituted seat), C-6 (exhaustion and below-floor still have no vocabulary or zero-calls guarantee), C-8 (no substituted-seat evidence exists because no switch is recorded) and C-9 (a re-dispatch re-runs admission and re-nominates); passes C-2, C-4, C-5 (vacuously), C-7 (the delivered surfaces).
- **Driver fit:** Serves 7 and 10; fails 1, 2, 3, 8 and 9.
- **Pros:** No watch change; the remedy is existing capability.
- **Cons:** Every condition costs an operator action and a second dispatch; the lane is idle until the operator acts; nothing reports the substitution.
- **Residual risk:** An unattended lane (Mode A) stalls on every window.
- **Why rejected:** It contradicts the owner rule and moves the cost of a provider condition onto the operator.

### Alternative 2: Profile-Level Re-nomination — the Whole Lane Moves to the Next Profile

- **Eligibility:** Not eligible (fails C-1, C-2 and C-9).
- **Summary:** On a condition, re-nominate the lane to the next eligible profile so every seat re-binds to that profile, instead of substituting only the affected seats.
- **Constraint compliance:** Fails C-1 (the owner rule moves affected seats through admission's seat substitution, not the lane's nomination), C-2 (it bypasses the profile engine's seat substitution for a runtime re-nomination path) and C-9 (one nomination per dispatch and resumes never re-nominating are delivered contract, TDR-0028 D1); passes C-3 to C-8 only by re-running the machinery the owner did not ask for.
- **Driver fit:** Serves 1 and 3; fails 2, 4, 5, 6 and 10.
- **Pros:** One decision per lane; no seat-level bookkeeping.
- **Cons:** Unaffected seats lose their bound provider and model for no reason; the nomination on the durable lane record becomes mutable mid-flight; the resume path's never-re-nominate rule breaks.
- **Residual risk:** A lane runs a whole profile it was not nominated to, with no record of which seats were actually affected.
- **Why rejected:** The owner's rule is seat-level and reuses admission; re-nomination reopens the nomination contract for nothing.

### Alternative 3: Substitute for Later Spawns Only — Never Stop the Running Session

- **Eligibility:** Not eligible (fails C-3 and C-6).
- **Summary:** Move the affected seat for every session spawned after the condition and let the session already running on the affected provider finish there; no stop, no restart.
- **Constraint compliance:** Fails C-3 (the running session is not stopped and restarted on the substituted seat) and C-6 (the running session keeps calling the provider inside its window or while exhausted, so the zero-calls guarantee does not hold); passes the rest.
- **Driver fit:** Serves 4, 6, 7 and 10; fails 1, 2 and 8.
- **Pros:** The cheapest option: no terminate, no preservation, no restart latency.
- **Cons:** A long session bills peak-rate or exhausted-provider tokens until it ends; the owner's item 1 is not delivered.
- **Residual risk:** The cost gate is open for the length of the running session.
- **Why rejected:** It hides the cost the rule exists to close, and the owner decided the bounded-grace stop.

### Alternative 4: The Dispatch-Owned Watch Switches; the Resident Daemon Watch Keeps Parking

- **Eligibility:** Not eligible (fails C-1 and C-2).
- **Summary:** Give the switch to the dispatch-owned watch only and leave the daemon's watch parking on an open window (the contract's OQ-04 before Definition-of-Ready round 1).
- **Constraint compliance:** Fails C-1 (daemon-supervised lanes park by default while a later profile supplies the seat) and C-2 (two behaviors over one condition from one layer, the drift the shared watcher exists to prevent); passes the rest.
- **Driver fit:** Serves 4 and 10; fails 1, 2 and 3.
- **Pros:** A smaller PH-01; the daemon record stays untouched.
- **Cons:** The same lane switches or parks depending on which composition owns it; the parity suites would pin the divergence.
- **Residual risk:** A daemon-supervised lane idles through a window the dispatch-owned lane survives.
- **Why rejected:** RFIND-05 found it contradicting the owner decision; the owner requires both watches on the same layer.

### Alternative 5: Selected — One Shared Switch-or-Park Layer With the Injected Seat-Substitution Seam

- **Eligibility:** Eligible (passes C-1 to C-9).
- **Summary:** Both watches call `decidePeakWatch`; the profile engine's pure `substituteSeat` and the condition-observation lookup are injected as seams from the app layer while the domain layer keeps `../provider/peak.js` as its only domain-to-provider import; affected seats switch to the first later eligible profile's substitute, the running session gets one bounded-grace stop and a preserved-state restart on the substituted seat in the same branch and worktree, each switch is recorded in a bounded `seatSwitches` list and emitted once under taxonomy v3, seats return between sessions, and the lane parks with a condition-specific cause only when no profile supplies a seat; surfaces and reports carry additive switched facts, the park causes and substituted-seat evidence.
- **Constraint compliance:** C-1 by the switch-first decision order and the no-substitute park; C-2 by one layer, two injected seams and the unchanged boundary; C-3 by the composed-grace single terminate call, the preserved restart with no second session and one frame per `switchId`; C-4 by the additive capped list, v3 and no new kind; C-5 by `reconcileSeatSwitches` at session boundaries only; C-6 by the three causes on the delivered condition types, the grammar in both layers and the zero-calls resume; C-7 by additive optional facts and reasons with byte-identity; C-8 by bounded evidence sections and no policy gate; C-9 by the unchanged admission, nomination, operator stop and release posture.
- **Driver fit:** Best on 1 to 6 and 8; strong on 7, 9 and 10.
- **Pros:** A lane keeps delivering whenever a later profile supplies its seat; parking keeps its delivered guarantees for the no-substitute case; one layer serves both watches; every reader of the switch reads the same bounded list; the quality trade is reported.
- **Cons:** A taxonomy version move; two new park causes every park-reading surface must accept; a one-cadence residual per condition; the delivered-mount limits in D-8 (the daemon's production `peakPause` mount and the condition-observation wiring are not in this change).
- **Why chosen:** It is the only alternative that delivers the owner's rule as stated, keeps the two watches on one answer, and adds nothing the delivered machinery cannot already frame, resume or show.

## Decision

- **Recommendation:** Adopt **ALT-5**. A running lane does not park by default: when a seat's bound provider enters a peak window, reaches quota exhaustion or is below its balance floor and a later profile on the preference chain supplies a valid available seat, the seat moves to that substitute through the admission profile engine's seat substitution injected into one shared switch-or-park decision layer used by both the dispatch-owned watch and the resident daemon watch; the running session receives exactly one bounded-grace stop request and restarts from preserved state on the substituted seat in the same branch and worktree with no second session; one `switched` event per switch is emitted under taxonomy v3; the switch is recorded in a bounded `seatSwitches` list on dispatch and daemon lane records; a seat returns to its bound provider between sessions, never mid-session; and the lane parks only when no profile supplies a substitute, with cause `peak-window`, `quota-exhausted` or `balance-below-floor`, each with its cause and end of wait on every surface.
- **Authorized Decision (pending human acceptance):** The park-versus-move rule is the owner's decision (the GH-421 decision comment of 2026-11-27). The owner accepts or rejects this record at the GH-421 pull-request review; `decision_date` stays null until then and the record stays `Proposed`. The record decides; the delivery implements and the pages restate.
- **Decider:** Juliusz Ćwiąkalski.
- **Conditions for revisit:** See `revisit_triggers`; the first post-implementation retrospective confirms that a lane with an eligible substitute switches and appends no park, that the running session is stopped once and restarted on the substituted seat from preserved state, that a seat returns at the next session boundary, that a no-substitute condition parks once with the declared cause and `until` and calls the affected provider zero times, and what the realized switch rate and the cadence residual are on the reference host.

### D-1: The owner rule — switch first, park only when no profile is eligible (DEC-01)

**The rule, stated once.** A running lane does not park by default when a provider it uses enters its peak window, reaches quota exhaustion or is below its balance floor. The dispatch-owned watch and the resident daemon watch share one switch-or-park decision layer. When a seat's bound provider carries such a condition while the lane runs and a later profile in the preference chain supplies a valid available seat, the affected seat moves to that substitute using the admission profile engine's seat substitution, for every session spawned after the switch, for both dispatch-owned and daemon-supervised lanes. The lane parks only when no profile is eligible for an affected seat. The owner decision comment of 2026-11-27 supersedes the ticket body's park-by-default alternative; this record is where that rule and its specification live (DEC-01).

**What the rule changes for the delivered watch.** TDR-0077's watch had one verb. Under this rule an open window, a quota limit reached and a below-floor balance are first a question — "which later profile supplies this seat?" — and only, when the answer is none, a park. The park's delivered guarantees (one bounded-grace stop, one complete episode, preserved resume, zero calls to the affected provider, occupancy) are kept exactly for the no-substitute case (D-5).

### D-2: One shared switch-or-park decision layer and its injected seams (DEC-06)

**The layer.** `decidePeakWatch` in `packages/core/src/domain/daemon-peak-pause.ts` is the one decision layer both watches call: the dispatch-owned watch through `packages/core/src/app/dispatch-peak-pause.ts` (`observeDispatchPeak`) and `packages/core/src/app/dispatch.ts`, the resident daemon watch through `packages/core/src/app/daemon-supervision.ts` (`runPeakWatch` inside the supervision cycle) and `packages/cli/src/daemon-compose.ts`. It is pure over its inputs: the recorded nomination and seat bindings, the open switch entries, the injected clock, the rule lookup and the two injected observation seams. No fetch, write or ambient clock occurs inside it.

**The boundary.** The domain layer keeps `../provider/peak.js` as its only domain-to-provider import, as the dependency matrix pins (`tier-domain-not-provider`). It never imports `provider/profile.ts`. Instead it declares the seam `PeakSeatSubstituteSeam` (one request: ref, seat, provider, model, profile, cause, nowMs; one result: the substitute's seat, provider, model and profile, or undefined) and the seam `PeakConditionLookup` (the observed non-window condition of a provider at an instant: `quota-exhausted` with its reset, or `balance-below-floor` with its top-up class). The app-layer callers bind them: `dispatch-peak-pause.ts` and `daemon-supervision.ts` receive the profile engine's pure `substituteSeat` (`packages/core/src/provider/profile.ts`, which walks the preference chain over recorded availability and the injected instant and returns the first later eligible profile's seat or undefined) and the condition lookup, wired through `packages/cli/src/production.ts` and `packages/cli/src/daemon-compose.ts`. A composition that supplies neither seam gets the delivered `decidePeakStops` park path unchanged.

**The decision order at one observation.** For each in-flight lane not already parked: derive the effective seats from the bound seats and the open switch entries; for each effective seat evaluate its condition — its current profile's open window (the nominated profile's, or after a switch the substituted profile's own), else the observed provider condition through the lookup; collect the affected seats. If a seat-substitution seam is supplied, ask it for every affected seat; a seat already switched to that substitute is left alone, every other affected seat gets one switch decision, and if any affected seat has no substitute the lane gets one stop decision for that seat's condition and no seat of the lane switches at that observation. Without a seam, the first affected seat's condition is the stop. The unit of decision is therefore the lane: it switches every affected seat or parks.

**Watch scope and degradation.** The watch covers the providers the lane's seats use — bound and substituted — for the lane's whole life, including after switches and returns. A composition that supplies no watch degrades to the delivered iteration-start gating (TDR-0077 D1); a composition that supplies the watch but no substitution seam degrades to park-by-default.

**Profile context per spawn or switch.** Production resolves the dispatch profile context per spawn or seat switch instead of reusing one cached context across switches: the watch's seat-switch callback sets the active substitution (seat, model, profile) for the run composition's resolution site and the return callback clears it, and the production `seatSubstitute` closure re-reads the project configuration per switch, resolves provider and profile configuration, builds the resolved probe over the store and the watch policy, marks the affected provider unavailable and evaluates `substituteSeat` over the injected instant and zone facts. No cached profile context outlives a switch.

### D-3: The running session — one bounded-grace stop, a preserved-state restart, one event per switch (DEC-01, DEC-02)

**The stop.** When the watch decides a switch for a lane whose session is running on the affected provider, the lane issues exactly one bounded-grace stop request through the delivered terminate seam (TDR-0051), with the grace composed as the smallest of the remaining profile grace, the kill grace and the time to the condition's end. An unconfirmed stop switches nothing and the watch keeps observing; a stop that reports the session already absent proceeds as `session-state-not-preserved`. The stop is not an episode: it appends no park record and emits no `stop` or `parked` frame.

**The restart.** The invocation stops its loop on the switch and restarts the session from the preserved state on the substituted seat, in the same branch and in the same worktree, through the delivered resume path: no second session for the work item, no re-dispatch, no new nomination, `reDispatched` false, no restart ordinal consumed and no `economics.restart` appended — the restart is a continuation of the lane, as the delivered peak-park resume is. Every later spawn in the lane uses the substituted binding until the return rule (D-4) closes it.

**The event.** Exactly one `dispatch.attempt/switched` frame per switch names the seat, the provider left, the provider and model moved to, and the cause. The frame is emitted by the projection from the durable lane record (D-4), not by the stop, so an unconfirmed stop emits nothing.

### D-4: The switch record, taxonomy v3 and the return rule (DEC-02)

**The record.** `DispatchLaneRecord` and `DaemonLaneRecord` gain additive optional `seatSwitches`: at most `DISPATCH_MAX_SEAT_SWITCHES = 8` most recent entries, each `DispatchSeatSwitch {switchId, seat, fromProvider, fromModel?, fromProfile?, toProvider, toModel, toProfile, cause, switchedAt, endedAt?}` with cause in the closed `DISPATCH_SEAT_SWITCH_CAUSES = [peak-window, quota-exhausted, balance-below-floor]`. The list is carried on every active record the invocation appends and on the terminal record, is absent on pre-change records, is deduplicated by `switchId`, and keeps the newest eight when more arrive (OQ-01: no counted omission total is added). An open switch has `endedAt` absent.

**The return.** Between sessions, never mid-session, the lane evaluates its open switches: when the bound profile's window is not open and the bound provider is not declared unavailable, the open entry is closed with `endedAt`, the effective binding returns to the bound provider and model, and no `switched` event is emitted for the return. While a session runs the effective binding stays on the substituted seat even when the condition clears.

**The version.** `TAXONOMY_VERSION` is `v3`. `dispatch.attempt` declares kind `switched` with payload fields `ref`, `seat`, `fromProvider`, `fromModel?`, `toProvider`, `toModel`, `toProfile`, `cause`, `switchedAt`, `episodeId?`, beside the v2 kinds `started`, `refused`, `completed`, `stop`, `parked`, `resumed` with every v2 kind and payload field list unchanged. One version is spoken at a time: v3 supersedes v2 on the subscribe surface and the `events` reference surface under TDR-0029's scheme, and concurrent serving of v2 and v3 is out of scope (OQ-05). The projection observes `dispatch.lane` and `daemon.lane` records and emits exactly one `switched` frame per new `switchId`, bounded by the cap, with the frame envelope, per-lane sequence and overflow unchanged. A v2-pinned consumer keeps decoding under the delivered compatibility statement: it ignores the unknown `switched` kind as a continuous sequence and treats the stamp `v3` as drift, answered by re-reading the reference surface. TDR-0029 is not edited: this record discharges its revisit trigger ("a future kind must be added: budget a v3") exactly as that record budgeted v2.

### D-5: Parks when no profile is eligible — three causes on the delivered condition types (DEC-03)

**The branch.** When no profile supplies a substitute for an affected seat, the same layer issues one bounded-grace stop request and parks the lane with the condition-specific cause, through the delivered park record family and episode fields:

- **`peak-window`** — a profile window is open and no later profile supplies the seat: cause `peak-window`, `until` equal to the effective window end, the expiry-carrying `provider-window` condition, one `stop`, one `parked` (reason `peak-window`, `until` the window end) and one `park-edge` frame; at the window end the preserved state resumes on the same branch and worktree and `resumed` is emitted. This is TDR-0077's park, now reached only when substitution fails.
- **`quota-exhausted`** — the limit is reached and no later profile supplies the seat: cause `quota-exhausted`, `until` equal to the limit reset, the `provider-window` condition with complete episode fields, one `stop`, one `parked` (reason `quota-exhausted`, `until` the reset) and one `park-edge` frame; at the reset the preserved state resumes on the same branch and worktree with no second session and `resumed` is emitted. Between park and resume the exhausted provider receives zero model calls and is never retried while exhausted.
- **`balance-below-floor`** — a pay-per-token balance is below its floor and no later profile supplies the seat: cause `balance-below-floor`, the no-expiry `provider-quota` condition, `until` absent, only the `park-edge` frame (no `stop` or `parked` frame, which require `until`), and the run ends as a classified stop naming the cause and the top-up waited for — the failure token with `provider.quota.exceeded`, the message `balance-below-floor: the lane waits for the top-up (<top-up>)` and the evidence ref `park:balance-below-floor`. There is no automatic resume: the resume half returns `none` for this cause, and an operator clears or resumes the lane after the top-up (OQ-03).

**The vocabulary and grammar.** `QUEUE_PARK_CAUSES` grows from six to eight by appending `quota-exhausted` and `balance-below-floor` after the delivered six, which keep their order. `QUEUE_PARK_CAUSE_CONDITION_PAIRS` maps `quota-exhausted` to `provider-window` (expiry required) and `balance-below-floor` to `provider-quota` (no expiry), so the delivered park-expiry invariant, recheck and release grammar cover both without a new field. `queue release --park` accepts both in `packages/cli/src/edge.ts` and `packages/cli/src/commands/queue.ts`: `quota-exhausted` requires `--until` (equal to the limit reset) and `balance-below-floor` refuses it. No new park record field, provider condition kind or provider park cause is added.

**Occupancy.** A standing park of any of the three causes, whatever its `until`, occupies the reference and suppresses a new stop (TDR-0077 DEC-23, extended from `peak-window` to the three watch causes); a lane is parked at most once per standing park.

### D-6: Surfaces — switched facts and park visibility, additive and byte-identical when nothing changed (DEC-04)

**Switched.** `DispatchStatusData`, `QueueLane` and `BoardLaneFact`/`BoardLaneRow` gain an additive optional switched fact: `switched: true` and the current effective seats (seat, provider, model, profile, substituted, bound provider, bound model when known), derived from the open switch entries on the newest `dispatch.lane` or `daemon.lane` record and the lane's bindings. `dispatch status`, `lanes` (including `lanes show`) and `board` render the switched marker and the seats the lane runs on now. The fact is absent when no switch is open, so a lane without a switch and every pre-change lane render byte-identically.

**Parks.** `STATUS_LANE_PARK_REASONS` and `BOARD_PARKED_REASONS` grow from `[peak-window, owner-hold]` to `[peak-window, owner-hold, quota-exhausted, balance-below-floor]`. Dispatch status reports the park cause and the end of wait (`until` for `quota-exhausted`, a classified no-expiry wait for `balance-below-floor`); `lanes` shows the parked reason and `until`; the board's parked row shows the cause and `until`, with `until: null` and the additive token `BOARD_BALANCE_BELOW_FLOOR_NO_RESUME = balance-below-floor-no-resume` for `balance-below-floor`, beside the delivered `BOARD_OWNER_HOLD_NO_EXPIRY`. Existing `peak-window` and `owner-hold` rows are unchanged.

**What does not move.** `DISPATCH_LANE_STATES`, `QUEUE_LANE_STATES` and `BOARD_LANE_STATES` are unchanged: `switched` is an additive optional fact and render marker, not a state value (NG-05). No new board or status section is added.

### D-7: Evidence, not policy — substituted seats and duration in the PR report and merge preflight (DEC-05)

**The facts.** `MessageDeliveryTextFacts` gains optional `substitutedSeats`, bounded at `MESSAGE_SUBSTITUTED_SEAT_MAX = 8`, each `{seat, fromProvider, fromModel?, toProvider, toModel, toProfile, cause, durationSeconds}` with `durationSeconds = max(0, floor(((endedAt ?? nowMs) - switchedAt) / 1000))` computed by production `readDeliveryFacts` from the lane's switch entries with an injected clock — an open switch counts to now, a closed one to its `endedAt`. `buildPullRequestText` adds a bounded one-line-per-entry `Substituted seats` section and `buildLandingText` a bounded `Substituted seats` block, each within `MESSAGE_GLOBAL_LIMITS.trailerLineMax`, and both only when entries exist; no-substitution output is byte-identical. `MergeContractMetadata` carries optional `substitutedSeats` from `mergeContractAtHead`.

**The preflight.** `VerifyGatesFacts` gains optional `substitutedSeats`; `substituted-seats` joins `VERIFY_GATES_NAME_KINDS` and the squash-preflight gate's name kinds; `squashGate` emits a bounded citation name list naming each seat, the provider and model moved from and to and the duration, within `VERIFY_GATES_MAX_CITATION_NAMES = 8` and `VERIFY_GATES_MAX_NAME_CHARS = 120`, only when substitutions exist. `verify gates` and `merge --dry-run` populate it from lane switch evidence with an injected clock.

**Not decided.** No second-review policy gate or closed reason is added. Whether a round or PR whose work ran partly on a substituted model needs a second review remains the coordinator's call (OQ-02, NG-01); the review family and its records are untouched (NG-02). A policy is a new decision through this record's revisit trigger, never a local addition to the squash-preflight.

### D-8: Relationship to predecessor records, compatibility, release, and the delivered mounts

**Scoped supersession of TDR-0077.** This record scoped-supersedes, and does not edit, four clauses of TDR-0077 and their restatements: D1's consequence that the daemon is untouched and D9's first bullet that the daemon keeps its watch, park and resume as delivered — the resident daemon's watch now shares the switch-or-park decision layer and moves affected seats; D1's replacement truth and D3's single rule source to the extent they read "an open window parks" and "the nominated profile's `peakWindows` is the only input" — the layer now evaluates the substituted profile's own windows after a switch, the observed quota and balance conditions through the injected lookup, and asks for a substitute before any park, while the nominated profile's `peakWindows` branch read from the durable lane record remains the window rule data, provider-entry `peak` windows stay admission-only, and a profile with no branch has no window enforcement; C-5's reading to the extent every stop parks — a stop now either switches (no park record, no episode frame) or parks exactly once; and C-6/D8's `peak-window`-only occupancy — any standing park of the three watch causes occupies the reference. TDR-0077's revisit trigger on a further park cause is discharged in its watch and projection half: the delivered projection and resume decision now frame `quota-exhausted` (stop, parked, resumed, park-edge) and `balance-below-floor` (park-edge only, no resume). Its `dispatch stop` half is not: the operator stop stays `peak-window`-only and extends to another cause only through its own decision. Every other clause of TDR-0077 stands — the composition-owned watch, the lease through the park (TDR-0078), the mode rule, the withheld classification, the confirmed-stop hand-off, the one-invocation one-result contract and the pre-session `dispatch.resume-parked` refusal for `peak-window`. TDR-0077 is not edited: it stays `Proposed` with `superseded_by: []`, in the register's scoped-supersession form (ODR-0004 DC-5, ODR-0007), and this record records the partial supersession in `links.supersedes`.

**TDR-0086.** Its revisit trigger — "seat substitution is extended to declared peak conditions" — fires: a seat bound to a provider whose profile window is open is now substitutable from a later profile for a running lane. Its DEC-3 is not superseded: profile eligibility stays "every declared provider is available", because the substitution asks the same engine with the affected provider recorded unavailable and a later profile eligible under the delivered rule; whether eligibility is re-read as a bindability check is a successor's decision this record does not take. The day scope, the zone-civil weekday test and the park evidence are consumed unchanged.

**TDR-0029 and TDR-0025.** v3 is budgeted under TDR-0029's scheme as that record budgeted v2; one version is spoken; TDR-0025's per-topic pinning and envelope are consumed unchanged.

**Consumed unchanged.** TDR-0028 (one nomination per dispatch; resumes never re-nominate), TDR-0049 and TDR-0097 (the lane record's write points — `seatSwitches` populates existing appends, adds none), TDR-0050, TDR-0019 (admission order and preflight; the change-artifact preflight re-run is not duplicated), TDR-0040 and TDR-0082 (one spawn binds exactly one seat through the committed binding; a switch substitutes a seat's provider, model and profile and never its identity), TDR-0051 (the terminate operation), TDR-0030 (preservation classification), TDR-0052 (no restart ordinal is consumed by a switch restart), TDR-0078 and TDR-0080 (the lease through the park), ADR-0013 (zone-aware windows), TDR-0090, TDR-0092 and TDR-0102 (no new record kind, routing row, durability class or migration; 16 change-shard, 47 group and 65 routed kinds).

**Compatibility and release (DEC-08).** Additive optional fields and records only; pre-change dispatch and daemon lane records without `seatSwitches` and pre-change events read unchanged with no migration; new executable exports join the existing `EXECUTABLE_ALLOWANCES` rows with no new source or test file; exactly one five-package minor changeset (`.changeset/gh-421-lane-survives-provider-exhaustion-minor.md`, `@delivery-os/testkit` absent, non-empty rollback body) is added; rollback is a normal revert of the change commits including it.

**The delivered mounts, stated plainly.** Three facts about what production composes today belong in this record because they bound what an operator can observe:

1. **The switch is live in production through the dispatch-owned watch's peak-window arm.** Production injects `seatSubstitute` into the dispatch run composition, so a lane nominated to a profile whose `peakWindows` window is open switches its active seat to a later eligible profile's substitute, or parks `peak-window` when none does.
2. **The quota-exhausted and balance-below-floor arms are delivered but not observed in production yet.** The condition-observation seam is pure and injected; no production composition injects it, so no production path observes a running lane's quota exhaustion or below-floor balance today. The park causes, condition pairs, release grammar, stop/park/resume and classified stop, projection, surfaces and tests are delivered; the seam is where an observation source — the `provider.observation` ledger of TDR-0102 is the natural one — is wired by a follow-up. The same holds for the resident daemon: its watch shares the layer through the `daemon-compose.ts` composition seam (`composition.supervision.peakPause` with the `seatSubstitute` and `conditionsFor` ports and an `applySwitch` that records `seatSwitches` on the daemon lane record), and no production composition mounts that `peakPause` port — the pinned statement that no production composition mounts a `peakPause` port today remains true, and TDR-0077's "daemon mount" question stays open.
3. **Two production closures read `peak-window` only.** The production `unexpiredStandingPark` closure (the pre-session `dispatch.resume-parked` refusal of TDR-0077 DEC-22) reads `peak-window` parks only, so a resume or re-dispatch during an un-expired standing `quota-exhausted` park is not refused before the session by that path and is instead re-parked by the watch at its first observation through the condition seam, occupancy still preventing a second park; and production injects no `availabilityFor`, so the between-sessions return closes an open switch on the bound profile's window state alone.

These are declared limits, not claims of completion; each has its owner in Unresolved Questions.

**Out of scope.** Review-round reviewer seat resolution and the second-review policy (GH-599; NG-01, NG-02); a new admission preflight or a duplicate change-artifact preflight re-run (NG-03); a new state record kind, shard routing row or migration, a new provider condition or provider park cause, a new announcement code, and any live quota or transport call inside the pure decisions (NG-04); closed lane state set changes (NG-05); config, CI, version, lockfile or surface-map changes beyond the changeset (NG-06); the operator stop beyond `peak-window`; concurrent v2/v3 serving; a counted omission total beyond eight switches. This record decides; it delivers nothing.

### Constraint Compliance Attestation

The chosen alternative (ALT-5) satisfies every constraint C-1 to C-9. No accepted-risk exception is taken and no constraint is knowingly violated.

| Constraint | Attestation |
|---|---|
| C-1 | `decidePeakWatch` asks the substitution seam before any stop; a seat with a substitute switches and no park is appended; a lane with an unsubstituted affected seat parks; a composition with no seam parks as delivered (TC-01, TC-06, TC-35). |
| C-2 | Both watches call the one layer; `daemon-peak-pause.ts` imports only `#contracts`, `../provider/peak.js` and `./dispatch-resume.js`; `substituteSeat` and the condition lookup arrive as function parameters from `dispatch-peak-pause.ts` and `daemon-supervision.ts`; the stop, terminate, preservation, park, resume and occupancy machinery is the delivered one. |
| C-3 | The switch stop is one terminate call with the composed grace; an unconfirmed stop switches nothing; the restart is the delivered resume on the substituted seat in the same branch and worktree with `reDispatched` false and no new nomination; one `switched` frame per `switchId` (TC-02, TC-19, TC-33). |
| C-4 | `seatSwitches` is additive, optional and capped at `DISPATCH_MAX_SEAT_SWITCHES = 8` on both lane records; `TAXONOMY_VERSION` is `v3` with every v2 kind and payload unchanged; no new record kind, routing row, schema bump or migration; counts 16/47/65 (TC-07, TC-19, TC-20, TC-25). |
| C-5 | `reconcileSeatSwitches` runs only between sessions, closes `endedAt` and emits no frame; a running session keeps the substituted seat (TC-07). |
| C-6 | The three causes map to the delivered `provider-window` and `provider-quota` conditions with the declared `until`, frames, resume and classified stop; zero calls between park and resume; the eight-cause vocabulary and the both-layer grammar; no new park field or provider vocabulary (TC-03 to TC-06, TC-30, TC-31). |
| C-7 | Switched facts and the two park reasons are additive optional; the board token is `balance-below-floor-no-resume`; no-switch and pre-change output is byte-identical; the closed lane state sets are unchanged (TC-08, TC-09, TC-11 to TC-14). |
| C-8 | `substitutedSeats` is bounded at 8 with the floored duration and rendered only when present; the citation names are bounded at 8 × 120; no second-review reason or gate is added (TC-10, TC-15 to TC-18). |
| C-9 | Admission order and the single nomination are unchanged; the change-artifact preflight re-run is not duplicated; profile context resolves per spawn or switch; `dispatch stop` stays `peak-window`-only; exactly one five-package minor changeset with a rollback body (TC-22 to TC-24, TC-28, TC-29). |

## Trade-offs & Consequences

### Positive Outcomes

- A lane keeps delivering through a provider's peak window or exhaustion whenever a later profile on the preference chain supplies its seat; parking becomes the exception confined to the no-eligible-seat case.
- The stop, terminate, preservation, park, resume and occupancy machinery is reused rather than duplicated, and the two watches can never disagree because they call one layer.
- The quality trade is reported: every substituted seat and its duration appear in the PR report and the merge preflight, and the coordinator keeps the second-review decision.
- A condition with no substitute now has a vocabulary, an end of wait, a visible cause and a zero-calls guarantee on every surface, where an exhausted provider before stopped the lane with no stated cause.
- Every change is additive: pre-change records, events and outputs read unchanged; no migration; one changeset; a revert is the rollback.

### Negative Outcomes

- The spoken taxonomy version moves to v3, so every taxonomy declaration, fixture, golden and v2-pinned consumer test moves with it, and a consumer still pinned to v2 reads drift until it re-reads the reference surface.
- The park vocabulary grows to eight causes and the status and board park reasons to four, so every park-reading surface and pin must accept the two new causes.
- A switch costs one bounded-grace stop and a preserved restart; a substitute whose own window is open is detected only at the next observation, so a lane can switch twice or park one cadence later than ideal; an observation inside a window still bills for one cadence plus the applied grace before the stop lands.
- The decision is all-or-nothing per lane: one unsubstituted seat parks the lane although its other seats could have switched.
- Three production limits are delivered with the change (D-8): the quota and balance arms are not observed in production until the condition-observation seam is wired; the resident daemon's watch is still not mounted in production; and two production closures read `peak-window` only.
- Eight switches are kept per record with no counted omission total, so a long-flapping lane under-reports in the PR report.

### Unresolved Questions

- [ ] When does production inject the condition-observation seam so a running lane's quota exhaustion or below-floor balance is observed, and is the `provider.observation` ledger (TDR-0102) the source? (owner: a follow-up change; the seam is delivered and the arms are proven over it)
- [ ] When does the resident daemon composition mount its `peakPause` port in production? (owner: `@pm`; TDR-0077's "daemon mount" question, now with the switch-or-park layer behind it)
- [ ] Should the production `unexpiredStandingPark` closure and the return's `availabilityFor` read the two new causes and the observed conditions, so the pre-session `dispatch.resume-parked` refusal covers `quota-exhausted` and the return waits for the condition to clear? (owner: GH-421 PH-06 confirmation or a follow-up; the decision layer's port is cause-general and only the production closure filters)
- [ ] Does a round or PR whose work ran partly on a substituted model require a second review? (owner: the coordinator; OQ-02 — no policy is decided here)
- [ ] Should the operator stop (`dispatch stop`) admit `quota-exhausted` or `balance-below-floor`? (owner: a successor decision through the same decision layer; TDR-0077 D7 stays as delivered)
- [ ] Should a lane record carry a counted omission total beyond eight switches? (owner: a later review with evidence; OQ-01's default is no)
- [ ] What are the realized switch rate, the double-switch frequency and the cadence residual on the reference host, and is the first real stop, preserved restart and return on a real harness session observed as the fixtures predict? (owner: the reference-host hand-off after the upgrade)
- [ ] Should profile eligibility be re-read as a bindability check now that seat substitution consumes a watch-observed declared peak condition? (owner: a successor to TDR-0086 DEC-3; not decided here)

## Implementation Plan

This record is GH-421's DEC-01 and API-06 decision; its implementation is that change's own delivery, with the record landed by PH-05-S01 and the pages reconciled in PH-05-S02.

1. **PH-01 (delivered): the layer, the record and the version.** The shared switch-or-park layer with the two injected seams, the bounded `seatSwitches` on dispatch and daemon lane records, the return rule, per-spawn profile-context resolution, taxonomy v3 with `dispatch.attempt/switched` and the one-frame-per-switch projection, and the five-package minor changeset. **Exit:** cmd-switch and cmd-taxonomy green; typecheck green.
2. **PH-02 (delivered): the parks.** `QUEUE_PARK_CAUSES` 6 → 8 with condition pairs and the both-layer release grammar; the three no-eligible branches through the shared layer with their frames, resume, zero-calls guarantee and the below-floor classified stop. **Exit:** cmd-park and cmd-taxonomy green.
3. **PH-03 (delivered): the surfaces.** Switched facts on `dispatch status`, `lanes` and `board`; the four park reasons; the board no-expiry token; byte-identity without a switch. **Exit:** cmd-surfaces green.
4. **PH-04 (delivered): the evidence.** `substitutedSeats` in the message facts, the PR section and landing block, `MergeContractMetadata`, the verify-gates name kind and bounded citation names, and the production read with an injected clock. **Exit:** cmd-message-merge and cmd-compat green.
5. **PH-05: this record and the pages.** PH-05-S01 lands this record with its index and register rows; PH-05-S02 reconciles the declared current-truth specs, guides and served command pages to D-1 to D-8, including the delivered-mount limits stated as limits; PH-05-S03 updates the doc-conformance rows. **Exit:** cmd-docs green; no page contradicts the record.
6. **PH-06: the pins and the gates.** The doc-conformance statements for v3, the causes, the token, the switched facts and TDR-0103; the compatibility, release and typecheck gates. **Exit:** cmd-compat, cmd-docs, ts-typecheck and ts-aggregate green.

**Rollout guardrails.** No migration runs: the fields and the kind are additive and inert when unused. A composition that injects no substitution seam behaves exactly as before. The operator stop and the admission order are untouched. A shipped v3 stamp is historical once released; rollback before release is a plain revert, after release it is a successor version under TDR-0029's scheme.

## Verification Criteria

- **Metric: switch first, park only without a substitute.** Measurement point: `decidePeakWatch` through both watches. Method: TC-01, TC-06 and TC-35 assert that an open window with a later eligible substitute switches the seat with zero calls to the open-window provider inside its window, that the same condition with no eligible substitute parks, that a resident-daemon-supervised lane behaves identically, and that a no-seam composition parks as delivered. Window: PH-01, PH-02 and the pull-request review. Owner: `@reviewer`.
- **Metric: one stop, one restart, one event per switch.** Measurement point: the dispatch watch loop, `observeDispatchPeak` and the projection. Method: TC-02, TC-19, TC-33 assert one terminate request per switch episode, one preservation classification, one resume on the substituted seat in the same branch and worktree with `reDispatched` false, an unconfirmed stop switching nothing, and one `switched` frame per `switchId` with the declared payload. Window: PH-01. Owner: GH-421.
- **Metric: the record, the cap and the return.** Measurement point: `DispatchLaneRecord`, `DaemonLaneRecord`, `appendBoundedSeatSwitch`, `reconcileSeatSwitches`. Method: TC-07, TC-25, TC-26 assert the declared keys on active and terminal records, at most eight entries, absence on pre-change records, `endedAt` closed only between sessions with no new frame, and the unchanged routing counts. Window: PH-01 and PH-06. Owner: `@reviewer`.
- **Metric: the parks and the zero-calls guarantee.** Measurement point: the shared layer's stop decisions, the park records, the projection and the resume half. Method: TC-03 to TC-06, TC-30, TC-31 assert the cause, `until` and condition per branch, the frames per branch, resume at window end or reset on the same branch and worktree with no second session, zero calls to the exhausted provider between park and resume, the below-floor classified stop with only `park-edge` and no automatic resume, and the grammar in both layers. Window: PH-02. Owner: GH-421.
- **Metric: surfaces additive and byte-identical.** Measurement point: `dispatch status`, `lanes`, `lanes show`, `board`. Method: TC-08, TC-09, TC-11 to TC-14 assert the switched fact with current seats for an open switch, its absence and byte-identity without one, the three park causes with end of wait, the token `balance-below-floor-no-resume`, and the unchanged closed state sets. Window: PH-03. Owner: `@reviewer`.
- **Metric: evidence within bounds, no policy.** Measurement point: `buildPullRequestText`, `buildLandingText`, `squashGate`, `readDeliveryFacts`. Method: TC-10, TC-15 to TC-18 assert at most eight entries with the floored duration for ended and open switches, byte-identity without switches, at most eight citation names of 120 characters, `MergeContractMetadata` transmission, and no new closed reason or gate. Window: PH-04. Owner: GH-421.
- **Metric: the record, the index and the register agree, and predecessors stay unedited.** Measurement point: this record, `00-index.md`, `00-register.md`, TDR-0077, TDR-0086 and TDR-0029. Method: the doc-conformance checks (TC-21) assert this record's id, `Proposed` status, null `decision_date`, its `links.supersedes` scoped form, its D-1 to D-8 sections, its index row and paragraph, its register row naming TDR-0077's scoped-superseded clauses, and that TDR-0077, TDR-0086 and TDR-0029 are unedited and remain `Proposed`. Window: PH-05 and PH-06. Owner: `@reviewer`.
- **Metric: compatibility and release.** Measurement point: the branch diff, the changeset directory, the export inventories. Method: TC-22 to TC-29 assert the admission order with no duplicate preflight call, the unchanged provider contract and evidence bounds, the routing counts, the executable allowances with no new source or test file, and exactly one five-package minor changeset with a rollback body and pre-existing changesets byte-identical. Window: PH-06. Owner: `@reviewer`.
- **Metric: the reference-host observation (hand-off, not a gate).** Measurement point: the first lane that meets a window, an exhaustion or a below-floor balance after the upgrade, once the condition seam is wired. Method: the realized switch rate, the double-switch frequency, the cadence residual and the first real stop, preserved restart and return are recorded in the retrospective. Window: the first retrospective. Owner: `@pm`.

## Confidence Rating

**High on the rule and the delivered-code facts; medium on the realized behaviour; plain about what is not mounted.** The rule is the owner's explicit decision, the decision layer, its seams, the record, the version, the vocabulary, the surfaces and the evidence sections are read in the delivered source on 2026-12-30 with their constants and line positions, and the three predecessor records state the clauses this record supersedes or discharges. What is not claimed here is an observation: no production composition injects the condition-observation seam or the daemon's `peakPause` port, two production closures read `peak-window` only, and the first real switch, stop, restart and return on a real harness session are not yet seen on the reference host. Those are recorded as limits in D-8 and as questions with owners, not as confidence. AI-generated confidence is not evidence; the code, the tests and the recorded observation are.

## References

- GitHub issue #421: a lane survives a provider that runs out while it runs, the owner decision comment of 2026-11-27 and the ticket body's exhaustion items.
- [Change contract](../changes/2026-12/2026-12-30--GH-421--lane-survives-provider-exhaustion/chg-GH-421-contract.yaml) (revision 18): DEC-01 to DEC-08, OQ-01 to OQ-05, API-01 to API-08, AC-01 to AC-14, PROOF-01 to PROOF-14, PH-05-S01 and the `implementation-decision-details` note.
- [TDR-0077](TDR-0077-dispatch-owned-window-watch.md): the composition-owned window watch, the park episode, the occupancy rule and the operator stop. This record scoped-supersedes its park-on-open-window reading, its daemon-untouched clause, its single rule source and its `peak-window`-only occupancy, and discharges the watch half of its further-park-cause revisit trigger; the record is not edited.
- [TDR-0078](TDR-0078-lease-heartbeat-amends-tdr-0050.md): the lease kept live through the run and the park. Consumed unchanged.
- [TDR-0086](TDR-0086-peak-window-day-scope-and-zone-civil-weekday.md): the day scope and zone-civil weekday test of a window, and the profile-eligibility rule its revisit trigger ties to seat substitution. The trigger fires; DEC-3 stands; the record is not edited.
- [TDR-0029](TDR-0029-event-taxonomy-v2-peak-pause-kinds.md): the scheme under which a kind addition is a new declared version. v3 is budgeted under it; the record is not edited.
- [TDR-0025](TDR-0025-public-event-taxonomy-v1-subscribe-surface.md): per-topic pinned kind sets and the envelope. Consumed unchanged.
- [TDR-0028](TDR-0028-no-nomination-classified-admission-refusal.md), [TDR-0019](TDR-0019-dispatch-admission-credential-preflight.md), [TDR-0049](TDR-0049-dispatch-owned-durable-lane-record.md), [TDR-0097](TDR-0097-environmental-gate-stop-readmission-amends-tdr-0052-c-1.md): the nomination rule, the admission order and the lane record's write points. Consumed unchanged.
- [TDR-0040](TDR-0040-harness-seat-spawn-cardinality-and-seat-resolution.md), [TDR-0082](TDR-0082-seat-model-binding-amends-tdr-0040-c-2.md): one spawn binds exactly one seat through the committed binding. Consumed unchanged; a switch substitutes a seat's provider, model and profile, never its identity.
- [TDR-0051](TDR-0051-harness-terminate-operation.md), [TDR-0030](TDR-0030-park-preservation-failure-classification.md), [TDR-0052](TDR-0052-in-process-bounded-restart-loop.md): the terminate operation, the preservation classification and the restart definition a switch restart does not consume. Consumed unchanged.
- [ADR-0013](ADR-0013-zone-aware-peak-windows-iana-zone-resolution.md): zone-aware window resolution. Consumed unchanged.
- [TDR-0090](TDR-0090-resident-state-service-architecture.md), [TDR-0092](TDR-0092-state-sharding-and-retention.md), [TDR-0102](TDR-0102-provider-observation-record-routing-and-durability.md): the record set, routing and durability classes this change does not extend, and the observation ledger that is the natural source for the condition seam's production wiring.
- [TDR-0083](TDR-0083-release-gate-docs-only-boundary-by-changed-paths.md): the changeset rule the one five-package minor changeset satisfies.
