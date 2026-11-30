---
ados_distribution: internal
id: SPEC-PROVIDER-PROFILES
status: Current
created: 2026-11-07
last_updated: 2026-11-29
owners: ["engineering"]
service: delivery-os
summary: "Model-profile selection and provider watching: the typed provider.profiles branch (tiers, profiles, seats with a typed pacingClass, preference chain, pacing rungs, watch targets, optional per-profile peak-window rules that drive both owning lane watches and ship empty), the pure selection engine (declarative heuristics, hard capability gate, lazy memoized eligibility probes over declaration, enablement, declared peak, recorded parks, and watch freshness, with seat-level substitution and a named refusal), profile park/switch/revert with a persisted target record, the coding-plan/DeepSeek/OpenAI watch mappings, the provider profile resolve and provider watch status CLI surfaces, and resolve-before-spawn with a hardened data-v1 env-record contract."
links:
  related_changes: ["GH-234", "GH-182", "GH-233", "GH-242", "GH-294", "GH-335", "GH-350", "GH-374", "GH-377", "GH-412", "GH-413", "GH-419"]
  related_decisions: ["ADR-0003", "ADR-0005", "ADR-0007", "ADR-0013", "TDR-0028", "TDR-0032", "TDR-0062", "TDR-0075"]
  contracts:
    - "packages/core/src/contracts/provider-profile.ts"
    - "packages/core/src/contracts/provider.ts"
    - "packages/adapters/src/provider-quota/index.ts"
---

# Feature: Provider Profiles and Watching

## Overview

Model profiles turn model routing from hand-maintained environment discipline into declared, validated, replayable machinery. A **tier** is a responsibility group; a **profile** is a named model-per-tier assignment with per-seat capability descriptors, an optional per-agent override, the providers it uses, and a typed `pacingClass` per seat. A **preference chain** declares the base profile and fallbacks; **pacing** declares ordered goal priorities, named rungs, and the subscription-window tail. All of it is layered configuration and ships **empty by default**: a fresh installation declares no profile and refuses a spawn with a classified error rather than inventing a model.

The declared lane budget is deliberately not a provider-profile value:
`lane.min-paid-balance-per-lane` and `lane.paid-balance` live in the typed `lane`
configuration branch, so funding a further lane never changes provider selection,
model routing, or profile eligibility ([Configuration Layer](feature-config-layer.md), [Dispatch Engine](feature-dispatch-engine.md)).

Selection is pure policy. The hard capability gate runs first (a text-only seat never receives a vision task, regardless of chain position or quota pressure), then the preference chain is walked in declared order. A profile is eligible if and only if every provider it uses is available, and availability is composed from the declared descriptor, its enablement, its declared peak window, the verified provider-park fold, and recorded watch freshness — all read from local state, with no live quota fetch, no watch transport call, no credential read, and no state write. Probes are lazy and memoized once per provider per pass, and a probe failure is never availability. The first fully eligible profile wins; every later profile is reported as shadowed-equivalent without a probe. Seat resolution then re-checks each seat's effective model against recorded unavailability — an active provider-attributable park or a stale watch observation — and either takes the seat from the first valid later profile or refuses `provider.profile.unavailable`, naming the seat and the provider. The decision is a structured envelope carrying the profile, tier, rung, per-agent overrides, the full eligibility list, and events.

Profile-level lifecycle semantics run on every production `provider profile resolve`: after selection the edge reads the persisted target, evaluates the switch/revert decision, and persists a changed target. Expensive windows park a provider with a closed cause and absolute expiry (read-time resume, no timer). An unavailable provider condition makes its profiles ineligible and **switches** the target to the next eligible profile instead of stalling the spawn, and the selected target persists in state as one additive record. When the preferred profile becomes eligible again, the target **reverts** automatically and exactly one revert event is recorded per episode.

Provider watching extends the provider family with three normalized snapshot mappings behind the existing quota transport seam: the Z.AI coding-plan envelope (`code === 200` and `success: true` plus `data.limits[]`, each limit carrying `type`, `unit`, `number`, `percentage`, and an optional `nextResetTime`, where a crossed `TOKENS_LIMIT` exhausts and a `TIME_LIMIT` is carried as evidence only), the DeepSeek balance (`is_available` plus a non-empty `balance_infos[]` whose entries carry `currency` and a decimal-string `total_balance` beside `granted_balance` and `topped_up_balance`, read against one optional declared `currency` or summed across every entry and compared to the configured floor), and OpenAI usage windows. Watch reads are read-only and write no state; every malformed, non-auth-HTTP, transport, or credential failure is an outage or credential condition, never clear.

Peak pausing in the daemon, the audit ledger, and spend reporting are outside this feature and specified in their own pages. The `provider profile resolve --for-spawn` seam and the `data-v1` env-record contract are the machinery the dispatch composition consumes before each spawn.

## Configuration Model

The `provider.profiles` branch is a typed record-map branch (GH-234 F-1, DM-1..DM-5):

- `tiers`: a dynamic-name map of named responsibility groups.
- `profiles`: a dynamic-name map; each profile declares `tier`, `providers`, `seats`, and optional `agentOverrides`. A seat declares `model`, `pacingClass` (`judgment` | `execution`), `capability` (`vision-capable` | `text-only`), and an optional explicit `envName`. A profile may also declare optional `peakWindows` rules: a window list (a declared `timezone`, `UTC` by default, plus start/end seconds-of-day, a multiplier per window, and non-negative buffers before and after each window) with a required `graceSeconds` default whose maximum is derived as the smallest declared buffer, versioned with the profile; with no branch declared, the profile has no peak enforcement. Profile `peakWindows` are daemon lane-watch rule data: they drive the in-flight lane watch and do not participate in profile eligibility or admission; admission is gated by each provider entry's declared peak ([Provider Peak Pausing](feature-peak-pausing.md)). The in-flight lane watch they drive is supplied by the composition that owns the lane: the resident daemon's supervision cycle for the lanes it supervises, and the one-shot `dispatch` run path for the lane it started, both reading the profile recorded at admission. Only a lane nominated to a profile that declares `peakWindows` is pausable, and the shipped defaults declare none, so a host that declares no window rule set gets no lane pausing until it declares one.
- `preferenceChain`: `base` plus ordered `fallbacks`; the effective order is base-first.
- `pacing`: an ordered `goalPriorities` list, a `tailThresholdPercent`, and a dynamic-name map of `rungs` (each with `thresholdPercent` and `executionModel`).
- `watch`: a dynamic-name map keyed by provider name; each target declares a mapping kind, an HTTPS endpoint, a credential reference, an optional `maxAgeSeconds` (a positive integer with the policy default `900`), optional floor and threshold, and an optional `currency` written as three uppercase letters that selects the one DeepSeek `balance_infos[]` entry it matches exactly and case-sensitively, while an absent `currency` sums every entry. Watch targets live only under `provider.profiles.watch`; `provider.entries` carries no watch data.
- `envRecord`: optional grammar overrides (header, name pattern, byte/line/record limits).

Record maps merge by child name, lists replace whole, and a reset removes inherited values, matching the catalog rules. Validation is fail-closed and classified: unknown tiers, profiles, providers, credentials, or seats; a profile, provider-reference, or seat name longer than 64 characters; duplicate chain entries; duplicate goal priorities; a closed-value violation; an `envRecord.header` containing LF, CR, or NUL; a malformed threshold; a watch-target `currency` outside three uppercase letters; or a malformed `peakWindows` branch — a zone designation is validated by the engine's declared grammar (`UTC` or a bounded IANA name), an exact-duplicate window on one profile refuses as ambiguous, distinct overlapping windows validate without arbitration, and a `graceSeconds` default above the derived buffer bound is a validation error — names the offending field and returns no partial decision. `config debug` and `config get --show-origin` expose the winning layer and source of every effective value.

The branch ships empty (`provider.profiles: {}`): no tier, profile, chain, rung, goal priority, or threshold is invented. This empty default is fail-closed: until a preference chain is declared, resolution refuses with the classified `provider.profile.absent` identity rather than inventing a model.

## Selection and Eligibility

- **Capability gate (F-3):** the target seat's declared capability is read before eligibility preference. A text-only seat is refused for a vision task and the refusal names the capability blocker. Names are never consulted. When every blocker on every losing candidate is a capability blocker, the refusal is the classified `provider.profile.capability-denied` identity.
- **Eligibility (F-4):** a profile is a candidate iff every provider it uses is available under the engine's existing condition vocabulary. Providers are probed only when a decision depends on them; a provider shared by N profiles is probed once per pass; a probe that throws or returns unavailable is a named blocker, never clear.
- **Production probe:** the composed CLI availability probe is synchronous and read-only. A provider is available when it is declared, enabled, outside its declared-zone peak window, carrying no active provider-attributable park, and not blocked by a stale watch observation. Park activity is the delivered read-time rule (`expiresAt > now`) over the verified park fold, which is read once per resolution and the same fold `provider parks list` reports; a fold read failure is a named unavailable verdict, never clear. The probe performs **no live quota fetch, no watch transport call, no credential read, and no state write**. Quota-condition probing and the asynchronous re-evaluation loop remain outside the synchronous probe and belong to the dispatch daemon that consumes the same profile seam.
- **Order (F-2):** the declared preference order is authoritative. The first fully eligible profile wins; every later profile still receives exactly one verdict (`shadowed`) without being probed, so the eligibility list reports selection-time verdicts only — a later profile stays `shadowed` whether or not it later supplies a substituted seat.
- **Seat re-check and substitution (F-3):** profile eligibility and seat resolution are checked separately, because an effective seat model — a plain declared seat model, a pacing rung's `executionModel`, or an `agentOverrides` mapping — can name a provider outside the profile's declared `providers` list. The re-check consumes recorded unavailability only: an active provider-attributable park or a stale watch observation. Declaration, enablement, and the declared peak window remain profile-level facts, so a seat on an undeclared, disabled, or peak-parked provider keeps its delivered behaviour, neither substituted nor refused. A recorded-unavailable seat is taken from the first valid supplier in chain order — eligible under the same memoized probe, declaring that seat, on a provider that is not recorded-unavailable, and capability-adequate when the task's hard requirement applies to that seat — and the substituted model becomes the value both the env record and the per-spawn binding emit. The search writes no candidate verdict into the eligibility list. When no later profile is a valid supplier, resolution refuses `provider.profile.unavailable` as the delivered `data` envelope at exit `2`, naming the seat and the provider in the bounded summary, with the eligibility list unchanged, no profile event, and no env record.
- **Fail-closed:** when no profile is eligible, selection emits a `profile.ineligible` event carrying the bounded blockers. The refusal is `provider.profile.capability-denied` (user-validation, exit 1) when every blocker on every losing candidate is a capability blocker; otherwise it is `provider.profile.unavailable`, projected as a refusal envelope with the full eligibility list at exit 2. The same identity covers a seat-level refusal in which the selected profile is eligible but no profile supplies the recorded-unavailable seat; `provider.profile.capability-denied` stays reserved for the selected profile's own seat failing the task's hard capability requirement.
- **Heuristics (F-2, DEC-7):** `scoreProfileTask` evaluates consequence × reasoning depth ÷ volume under a supplied policy, with amplification and family-diversity rules read from the policy data. No weight is embedded in the evaluated path.
- **Events (EVT-1..EVT-5):** selection, switch, revert, ineligible, and rung-change events join the guarded vocabulary with bounded evidence, deterministic identities, and dedupe.

## Park, Switch, and Revert

- **Production resolve path:** every `provider profile resolve` invocation, with or without `--for-spawn`, runs the lifecycle: select the profile, read the persisted target, evaluate the switch/revert decision, and persist the target when it changed. The `switched` and `reverted` outcomes, their events, and the target record are produced by the shipped CLI surface, not only by engine internals.
- **Expensive windows (F-6, DM-10):** a declared peak window parks with the engine's `peak-window` cause and an absolute expiry at the effective window end. Profiles using the provider are ineligible with the park named as a blocker; the next resolution after expiry observes clear with no timer. Profile-level `peakWindows` rules share the same declared-zone basis, buffer-inclusive boundaries, and `peak-window` cause, and additionally drive lane-level pausing of in-flight work in both owning compositions ([Provider Peak Pausing](feature-peak-pausing.md)); admission gating is unchanged by that enforcement layer.
- **Switch-not-park (EVT-1):** an unavailable provider condition makes every profile using it ineligible; the chain selects the next eligible profile and the target switches. The switch event carries the previous target, the new target, the unavailable provider, and the revert condition. The synchronous CLI probe reports a provider available only when it is declared, enabled, outside its declared-zone peak window, free of an active provider-attributable park, and not blocked by a stale watch observation. Recorded parks reach that seam synchronously through the verified park fold, so a provider parked for a quota, budget, outage, credential, or peak cause switches the target before any spawn, and no quota fetch, watch transport call, credential read, or state write occurs on the CLI probe.
- **Persisted target (EVT-4):** one additive state record kind `provider.profile-target` with payload schema `delivery.provider.profile-target.v1` and store-scoped key `provider.profile-target`. Appends are fenced, latest-wins, verified by a post-append read, and only occur on change. There is no schema-version bump or migration.
- **Revert-on-recovery (EVT-2):** when the preferred profile is selected again, the target reverts and exactly one revert event is recorded per episode. The event names the recovering provider and the recorded revert condition; an unchanged target appends nothing. Flapping is bounded by the memoized probes, the recorded revert condition, and identity dedupe.

## Pacing

Every seat assignment carries the typed `pacingClass`. A rung moves only `execution` seats; `judgment` seats are structurally immovable at every rung and never receive a rung model. **Pacing precedence:** `pacing.goalPriorities` is an ordered list whose declared order is the precedence — the first declared priority governs execution-seat movement, no hardcoded priority ordering exists, and a duplicate priority is a validation error. Under `utilize-subscription`, execution seats move at the active rung threshold; under `hold-judgment`, movement waits for the declared subscription-window tail threshold; under `minimize-paid`, movement starts as soon as utilization is above zero and a rung is active. Rung changes are recorded as `profile.rung-changed` events and deduplicated for an unchanged rung.

## Watching

The first-iteration watch set is declared as configuration on `provider.profiles.watch`, keyed by provider name, and bound to three normalized mappings inside `packages/adapters/src/provider-quota/`:

| Mapping kind | Normalized source |
|---|---|
| `coding-plan-windows` | the live Z.AI envelope: `code`, `success`, and `data.limits[]` of `{type, unit, number, percentage, nextResetTime?}`; a limit's `type`, `percentage`, and optional reset are normalized and carried as evidence, a crossed `TOKENS_LIMIT` exhausts at the threshold and parks at the earliest strictly future reset, and a `TIME_LIMIT` is count evidence that never parks ([Provider Engine](feature-provider-engine.md)) |
| `deepseek-balance` | the live DeepSeek envelope: `is_available` plus a non-empty `balance_infos[]` whose entries carry `currency` and a decimal-string `total_balance`; the declared `currency` selects one exact entry, no declaration sums every entry, and `is_available: false` and a resolved amount below the configured floor are both the top-up refusal, never an outage |
| `openai-usage-windows` | declared usage windows and percentages; the window end supplies the park expiry |

Both top-up refusals reuse the delivered vocabulary rather than adding a code. `is_available: false` (the account-unavailable refusal) and a resolved balance below the floor are `provider.quota.exceeded` with the `quota-exhausted` condition and an operator top-up recovery, announced as `provider.quota.reset_missing`, and classified by their own failure class (`account-unavailable:top-up` and `below-floor:top-up`); neither is `provider.outage`, and no announcement code is added.

Authorization resolves only through the credential port; material is handed once to the transport and never cached, logged, persisted, or returned. `provider watch status [--provider <name>]` reports `name`, `condition`, `source`, and `checkedAt` from the injected clock, plus the three additive view fields `observedAt`, `ageSeconds`, and `maxAgeSeconds`, and the two additive evidence members `limits` (`type`, `percentage`, and optional `resetEpochMs`, projected from a clear or parked reading and absent for a failed one) and `observedFields` (the documented field-path names a malformed object body met: sorted, de-duplicated, names only, and bounded to sixteen entries of at most 64 characters within 256 bytes). `source` carries the mapping summary — the limit count and composition for the coding plan, or the amount, its basis, and the floor for the balance — and a malformed read reports its class in `source` as `malformed: <class>` while the condition stays `provider-outage`. Human output keeps the head line `name: condition (source)` and prints one line per limit with its type, percentage, and reset rendered as UTC ISO-8601 or `none`, appending the observed field names for a malformed read. The read path accepts no state store and performs zero writes. A malformed, non-auth-HTTP, transport, or credential failure is an outage or credential condition, never clear; a missing fixture fails the mapping test naming it.

A watch reading carries exactly one condition from the closed six-value set `clear`, `quota-exhausted`, `watch-stale`, `provider-outage`, `credential-missing`, and `credential-rejected`. Freshness is the additive `watch-stale` condition and nothing else: the age is `floor((nowMs − observedAtMs) / 1000)`, a reading is stale exactly when `ageSeconds >= maxAgeSeconds`, and a park's expiry is clamped to `min(naturalExpiry, observedAtMs + maxAgeSeconds × 1000)`. When that clamp is not strictly in the future, no park is created and the observation reports `watch-stale`. A live composed read has an age of `0` by construction and therefore never reports `watch-stale`; staleness is demonstrated only by composition-supplied observations and by the clamp. The bound adds no park cause, no condition kind, no skip reason, no announcement code, no error identity, and no timer, cache, refresher, or state write.

Profile eligibility consumes the same freshness predicate per declared `provider.profiles.watch.<name>` target. A provider whose declared target is stale — `ageSeconds >= maxAgeSeconds` for that target, with the boundary value stale — is unavailable to profile selection and reports the delivered `watch-stale` condition value as its blocker, even though a stale observation creates no park. A provider with no declared watch target is never stale, and an absent observation contributes nothing. No production composition supplies a stale observation today: the delivered compositions observe at the read instant, so `watch-stale` is the fail-loud guard for a composition that holds an observation and for the park clamp. [TDR-0075](../../decisions/TDR-0075-watch-stale-as-profile-eligibility-blocker.md) records this narrowed boundary: it narrows TDR-0062 D2 for profile eligibility only, while TDR-0062's watch surface, predicate, clamp, and closed-set attestation stand and chain resolution remains untouched.

## Spawn Integration and Env Records

Profile resolution runs before any harness spawn. `provider profile resolve --for-spawn` emits the resolved model environment as a structured env record: `recordFormat: "data-v1"`, ordered `entries` of `set`/`unset` operations, and the rendered `serialized` text. The serialized form is the wrapper-consumed wire form: the header line, `set NAME=value` / `unset NAME` records, and a final line feed. The spawn wrapper injects the validated variables into the harness spawn-env seam's deny-by-default construction; undeclared parent variables remain absent, and a validated record value takes precedence over the parent value for a declared name. The opencode harness exposes no per-seat model variable family, so its propagation surface is the per-invocation `--agent`/`--model` selection; the dispatch composition mounts the per-spawn profile wrapper on the opencode port, which resolves a caller-supplied agent identity against the selected profile and supplies that one pair, and passes a role-less call through unchanged. The declared-variable seam remains the carrier for a harness that consumes variables.

The record contract enforces the legacy floor (exact header, only set/unset records, allowlist match, no duplicate names, final LF, CR/NUL rejection, byte/line/record limits) and the hardened ceiling (strict ASCII identifier, embedded equals rejected, homoglyph/non-ASCII rejected, metacharacters rejected, exact allowlist match). The configured header itself may not contain LF, CR, or NUL: such a value is a classified configuration error at parse time and is refused again when a record is serialized. The default header is `# model-env data-v1`, and the default allowlist pattern is `^OC_[A-Z][A-Z0-9]*_AGENT_[A-Z0-9_]+_MODEL$`: the concrete product prefix is a branding value, never hardcoded. The legacy surface selects its pre-freeze header and product-prefixed allowlist through the same injectable grammar options; production defaults stay brand-neutral. Values are data: no shell is invoked and no value is interpreted at any consumption point. A refusal is classified and never partially applied.

The legacy bash hook keeps its versioned data-record contract and its file-metadata classes (safe regular file, ownership, permissions) for the shell entry points that remain executable fallbacks. The typed dispatch composition resolves the profile before each spawn through the seam above, so no delivery depends on that legacy surface.

## CLI Surface

```
provider resolve [--chain <name>] [--profile <name>]
provider profile resolve [--agent <name>] [--for-spawn]
provider watch status [--provider <name>]
provider quota [--provider <name>]
provider parks list [--all] [--provider <name>]
```

Envelope `data`: (`profile resolve`) `outcome` (`selected` | `switched` | `reverted`, or `refused` on the `provider.profile.unavailable` refusal), `profile`, `eligibility[]` (profile, verdict, blockers), `rung`, `agentOverrides`, the structured `envRecord` with `--for-spawn`, `events`, and `summary`; a seat-level refusal carries the delivered refusal envelope with the eligibility list unchanged, an empty `events` list because no profile-level ineligibility occurred, and a bounded `summary` naming the seat and the provider; (`watch status`) `providers[]` (name, condition, source, checkedAt, plus the additive observedAt, ageSeconds, and maxAgeSeconds, the additive `limits` of `{type, percentage, resetEpochMs?}` projected from a clear or parked reading, and `observedFields` for a malformed object body, whose class stays in `source` as `malformed: <class>` under the `provider-outage` condition); (`resolve`) the provider-engine payload (`summary`, `chain`, `decision`, `skipped`, `parks`, `announcements`) with the named `profile` scope added when `--profile` is supplied.

`provider resolve --profile <name>` is enforced, not echoed. The named profile is validated against the configured `provider.profiles` branch; an unknown or invalid name is the classified `provider.profile.invalid` misconfiguration at exit 1. A known name restricts chain candidates to that profile's declared providers, and a profile that contributes no entry to the selected chain is `provider.chain.empty`. The envelope shape stays the provider-engine resolve payload.

Exit conventions: 0 resolved or read; 1 classified misconfiguration (including the empty-by-default refusal); 2 all candidates skipped or exhausted, announced with reasons, and the `provider.profile.unavailable` refusal whether every candidate is ineligible or the refusal is seat-level in which the selected profile is eligible but no profile supplies the seat. Invalid grammar is a classified invocation error with no resolution, probe, credential read, or state write.

## Guarded Vocabulary and Error Identities

The engine's closed, guarded sets carry these members:

- Events: `profile.selected`, `profile.switched`, `profile.reverted`, `profile.ineligible`, `profile.rung-changed`.
- State record kind: `provider.profile-target` (schema `delivery.provider.profile-target.v1`).
- Error identities: `provider.profile.absent`, `provider.profile.invalid`, `provider.profile.capability-denied`, `provider.profile.unavailable`, `provider.env-record.unauthorized`, `provider.env-record.duplicate`, `provider.env-record.malformed`, `provider.env-record.oversized`. The four profile resolve identities are also the classified dispatch-admission refusal identities when a delivery cannot nominate a profile ([Provider Peak Pausing](feature-peak-pausing.md)).
- Watch mapping kinds: `coding-plan-windows`, `deepseek-balance`, `openai-usage-windows`.

The provider-engine rows, condition kinds, parks, announcements, and schema identifiers documented in [Provider Engine](feature-provider-engine.md) remain part of the same closed sets. Error identities are synchronized in both directions with the documented table, and classification is exact-code with `fallback.internal` containment.

Park-derived eligibility and the seat-level refusal add no vocabulary. The blocker values a probe reports stay inside the delivered availability set: the declared-state values, the closed park-cause set, and the `watch-stale` condition; the refusal reuses the existing `provider.profile.unavailable` identity at its delivered `platform-provider` projection (exit 2). No event code, error identity, state record kind, schema identifier, or envelope key is added by park consumption, the substitution search, or the refusal.

## Quality Assurance Strategy

| Level | Location | Scope |
|---|---|---|
| Structure and contract inventory | `tests/structure/provider-profile-contract.test.ts`, `provider-contract.test.ts`, `error-table.test.ts`, `content-inventory.test.ts` | Contract inventory, closed vocabularies, schema identifiers, error rows, and content inventory. |
| Behaviour | `tests/behaviour/provider-profile-*.test.ts`, `provider-watch-*.test.ts` | Configuration validation, selection and lazy probes, park-derived and watch-freshness eligibility, seat-level substitution and its refusal, park/switch/revert, pacing, spawn and env records, CLI projection, watch mappings, and watch status. |
| Legacy decision table | `tests/behaviour/provider-profile-legacy-decision-table.test.ts` | Ported decision-table groups 1-5 and the no-silent-path matrix. |
| Golden output | `tests/golden/provider-profile-*.test.ts`, `provider-watch-status.test.ts` | Recorded machine and human output for profile selection, switch, watch status, and refusal. |
| Checks and security | `tests/checks/provider-profile-hermetic.test.ts`, `provider-profile-evidence-bounds.test.ts`, `tests/boundaries/**` | Hermetic policy, secret canaries, bounded evidence, runtime confinement, and the byte-identical legacy-hook guard. |
| Aggregate | `pnpm check` | Whole workspace. |

## Boundaries and Non-Functional Guarantees

Selection, lifecycle, pacing, and env-record policy are pure and runtime-neutral: they import only core contracts, use no ambient clock/randomness/environment/filesystem/network, and accept every seam as an injected parameter. Watch transports live only inside the declared `packages/adapters/src/provider-quota/` runtime-API edge; no other subpath, dependency, or secret-read allowlist entry exists for profile watching. Event evidence is structurally bounded over the closed allowlists (≤ 20 fields, ≤ 1024 bytes): profile, provider-reference, and seat names are capped at configuration validation, serialization truncates each evidence string and array to a fixed budget and shrinks evidence deterministically until the event skeleton fits, and the 1024-byte UTF-8 bound is re-asserted after message truncation. The suite is hermetic: zero live network, zero live credential reads, zero real sleeps. Identical configuration, provider facts, and injected clock produce identical decisions, eligibility lists, env records, and event identities across repeated runs.

All declared windows and expiries are evaluated on the provider engine's declared-zone basis: `UTC` by default, or an IANA zone name whose offsets and transitions are resolved at the composition edge. A grammar-valid zone the composition cannot resolve refuses `provider.peak.zone-unknown`; non-UTC windows are modeled and are no longer out of scope.

## Acceptance Trace

| AC | Where satisfied |
|---|---|
| AC-F8-1 | resolve-before-spawn seam, `data-v1` record, classified refusal, require tests |
| AC-F6-1 | peak-window park with cause/expiry and read-time resume |
| AC-F6-2 | switch-not-park, persisted target, exactly-once revert |
| AC-F3-3 | hard capability gate and named blockers |
| AC-F7-4 | declared-order pacing, typed execution-only movement |
| AC-F1-5 | configuration-only tuning, fail-closed validation, provenance |
| AC-F11-6 | ported decision-table groups 1-5 and no-silent-path matrix |
| AC-F9-7 | watch status envelope/filter, malformed-never-clear, zero writes |
| AC-F8-8 | machinery/seam delivered; milestone evidence via M1-S9/M1-S22 |
| GH-377 AC-F1-1 | recorded provider-attributable park is an eligibility input: a `quota-exhausted` park selects the paid profile and emits its seat |
| GH-377 AC-F2-1 | per-declared-target freshness boundary: `watch-stale` blocker at the bound, available one second below, never stale with no declared target |
| GH-377 AC-F3-1, AC-F3-2, AC-F3-3 | seat re-check on recorded unavailability, first valid later supplier, refusal naming seat and provider, and the unchanged delivered behaviour for declaration, enablement, and declared peak |
| GH-377 AC-F4-1 | env record and per-spawn binding agree per seat and name no recorded-unavailable provider |
| GH-419 AC-F1-1..AC-F9-3 | both live watch envelopes, the declared-currency basis with its sum fallback, bounded met-field evidence, the additive per-limit watch view, and the shared Z.AI endpoint rule |

## Related Documents

- [Provider Engine](feature-provider-engine.md) — the delivered availability engine this feature composes.
- [Provider Peak Pausing](feature-peak-pausing.md) — the lane-level enforcement the `peakWindows` rules and the resolve identities feed.
- [Configuration Layer and Inspection](feature-config-layer.md) — layered merge, reset, and provenance.
- [State Layer](feature-state-layer.md) — additive record kinds and fenced appends.
- [Result Contract and Error Table](feature-result-contract.md) — envelopes, exits, and error identities.
- [Provider Conditions and Parks](../../guides/provider-conditions-and-parks.md) — the operator-facing condition, park, and resume contract reused by profile selection.
- [Harness Adapters](feature-harness-adapters.md) — the deny-by-default spawn-environment seam.
