---
id: TDR-0086
decision_type: tdr
status: Proposed
created: 2026-12-04
decision_date: null
last_updated: 2026-12-05
summary: "GH-382 DEC-1 to DEC-6: a declared peak window gains a day dimension as an optional `days` list over the closed tokens `mon..sun`, absent meaning every day, so the committed policy can state the owner directive 'no model delivery on weekdays 06:00-10:00Z, weekends not restricted' without changing any existing configuration's behaviour. The day test reads the declared zone's civil weekday, derived as pure arithmetic over the injected zone offset (no `Intl`, no ambient clock), so a non-UTC window is governed by its own calendar date; a present day list that is empty, unknown-tokened or repeated is a field-named validation failure in the delivered config-invalid identity, while a `days` value that is not a list is refused by the layered schema under the same identity with no promised field path, so no window is ever silently empty; the governing day set rides the park evidence beside the declared zone so `provider parks list` explains why a day is parked. The day dimension applies to both window shapes the policy declares: the provider-entry `peak` used by admission and chain resolution, and the per-profile `peakWindows` used by lane pausing (TDR-0077's rule source), because 'weekends are not restricted' is a statement about delivery and a weekend lane paused by a daily window would contradict it; a window whose day set does not govern today is skipped and the scan continues to the next declared window. The profile-eligibility rule is unchanged and is pinned as correct: a profile is eligible if and only if every provider it declares is available, because the delivered seat re-check consumes recorded unavailability only and would otherwise let a seat bound to a peak-parked provider run inside that provider's window; the owner's two named options are recorded as unsound under that pairing, and the operational remedy for a rail that must stay available inside a window is the already-delivered provider-narrowed profile in the preference chain, with the revisit trigger tied to extending seat substitution to declared peak conditions."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os provider policy: peak-window day scope, the zone-civil weekday test, peak park evidence, and profile eligibility"
decision_scope: repo
review_date: null
business_impact: "The committed provider policy can state the owner's cost directive exactly, so the expensive weekday window is enforced on the days it was declared for and weekend capacity is usable again. The cost is one optional contract element, one shared day predicate, one evidence field, and a corrected committed policy; no new error identity, no schema replacement, and no change to any existing configuration's meaning."
customer_impact: "An operator sees a weekend resolve or dispatch instead of a park, and reads on `provider parks list` which days a park's window governs. An operator who must keep a rail available inside a declared window declares a provider-narrowed profile in the preference chain; the eligibility refusal inside the declared window remains the intended gate rather than a defect."
classification:
  domains: [provider-profiles, configuration, cost-control, delivery-lifecycle, operations]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: easy
  stakes: medium
  urgency: medium
  uncertainty: low
  blast_radius: team
  recurrence: recurring
governance:
  driver: "@pm (GH-382 intake: the owner's standing instruction on the ticket, comment 2026-11-23T01:19Z, orders the eligibility rule decided and pinned in this change; the day-scope, zone-civil and evidence questions are pinned here because the specification must not invent them)"
  decider: "Juliusz Ćwiąkalski — human acceptance at the GH-382 pull-request review; AI does not accept this R2 record"
  contributors:
    - "@pm (GH-382 clarify-scope: the specification cross-check, the scope ruling that the day dimension covers both window shapes, and this record, authored directly because the @decision-advisor seat was unavailable for the lane's whole window)"
    - "@spec-writer (GH-382 specification: F-, DEC-, NFR-, RSK- and AC- identities that cite DEC-1 to DEC-6)"
    - "@test-plan-writer (GH-382 test plan: the weekday/weekend, empty-list, non-UTC-civil and adopter-compatibility arms)"
  reviewers:
    - "@readiness-reviewer"
    - "@reviewer"
    - "Human owner (GH-382 pull-request review — this record pins a rule the owner asked to be decided here)"
  performers:
    - "@coder (GH-382: the contract member, the closed day-token constant, the shared predicate and day-list validator, both consumers, both parsers, the evidence member, the committed policy with the shipped default left day-less, the pinned pages and the re-pinned documentation truth table, fixtures and tests)"
    - "@doc-syncer (GH-382 documentation phase: the pages the documentation truth table does not pin — the glossary, the dispatch-engine park descriptions and the resident-daemon window wording — and verification that every pinning suite stays green)"
  informed:
    - "Operators of dispatched lanes, who may now dispatch on a weekend without a park"
    - "Adopters whose configurations declare no day qualifier, who keep the delivered daily behaviour"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "Seat substitution is extended to declared peak conditions — a seat bound to a peak-parked provider becomes substitutable from a later profile. Profile eligibility can then be re-read as a bindability check, because the gate that makes the directive sound for every seat would move into seat resolution. Until then the all-providers rule is not negotiable."
  - "A calendar-shaped rule beyond a weekly day set is proposed (month days, holiday calendars, date ranges, per-window exceptions). The day contract is re-decided as its own record; it is never widened locally."
  - "A window that crosses midnight is proposed. The half-open same-day window is the delivered shape and the day test reads one civil date; crossing midnight reintroduces the day-attribution question this record settles."
  - "The zone port loses `offsetSecondsAt` or gains a civil-date operation. The derived weekday and this record's purity clause are re-read against the delivered port."
  - "A profile declares a provider that no seat binds and an operator relies on that provider gating the profile. The declared-list-versus-bindability question is re-opened, with the seat map as evidence."
links:
  related_changes: ["GH-382", "GH-413", "GH-377"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/spec/features/feature-provider-engine.md"
    - "doc/spec/features/feature-provider-profiles.md"
    - "doc/spec/features/feature-peak-pausing.md"
  contracts:
    - "packages/core/src/contracts/provider.ts"
    - "packages/core/src/contracts/provider-profile.ts"
    - "packages/core/src/provider/peak.ts"
    - "packages/core/src/provider/validate.ts"
    - "packages/core/src/provider/peak-rules.ts"
    - "packages/core/src/config/catalog.ts"
    - "packages/core/src/config/defaults.ts"
    - "packages/core/src/provider/profile.ts"
---

# TDR-0086: Peak Windows Carry the Days They Govern, Tested on the Declared Zone's Civil Weekday; the All-Providers Eligibility Rule Is Pinned as Correct

## Context

The owner directive recorded in the M4 flip plan and the delivery-mode contract is: **no model delivery on weekdays 06:00–10:00Z; weekends are not restricted.** The delivered policy cannot state it.

- `ProviderPeakWindow` (`packages/core/src/contracts/provider.ts`) is `timezone`, `startSecondsOfDay`, `endSecondsOfDay`, `bufferSeconds`. There is no day dimension.
- `evaluatePeakWindow` (`packages/core/src/provider/peak.ts`) tests the declared zone's local second-of-day and parks a `peak-window` condition with `waitSeconds`, an absolute expiry, and evidence carrying the declared `timezone`. The day is implicitly every day.
- The per-profile `peakWindows` shape (`packages/core/src/config/catalog.ts`, parsed by `packages/core/src/provider/peak-rules.ts`, contract in `packages/core/src/contracts/provider-profile.ts`) has the same gap; it is the rule source of the lane watches (TDR-0077), so a daily profile window pauses weekend lanes.
- The committed `.jaiship/config.yaml` therefore declares a daily `zai-coding-plan` window at the directive's bounds, a daily `deepseek` window that starts at 01:00Z (broader than the directive), and two daily profile windows.

The observed failure (Sunday 2026-11-22T07:35Z, build `5ace5e9`) is a full-chain park with `conditions: ["peak-window"]` on a weekend. The same gap produced a second observed failure: at 01:18Z on a Monday, `provider profile resolve --agent pm --for-spawn` refused `no provider profile is eligible under the current conditions` while z.ai was healthy, because the over-broad deepseek window parked the fallback and `selectProfile` requires every provider of a profile to be available. The owner recorded that second observation on the ticket with an explicit order to decide the eligibility rule here.

## Problem Framing (Clarified)

A peak window is a recurring weekly commitment about when a provider is expensive. The policy can express *what time of day* it is expensive and *in which zone*, but not *on which days*. The decision question splits into four:

- **DEC-1** How does a declared window state its days, and what does absence mean?
- **DEC-2** Against which calendar is the day test performed, and does that test stay pure?
- **DEC-3** Is the profile-eligibility rule (every declared provider available) correct, relaxed, or replaced?
- **DEC-4** Which of the two declared window shapes carry the day dimension?

The desired outcome is a committed policy that states the owner directive exactly, weekends that resolve and dispatch normally on every surface, unchanged behaviour for every configuration that declares no day qualifier, and a park whose evidence explains *why* a given day is parked.

## Constraints (Hard Requirements)

### C-1: Existing configurations keep validating, with unchanged meaning

A configuration that declares no day qualifier keeps parking every day. The day dimension is optional and additive; no required key is added, no existing key changes type. `negotiable: no` — the ticket's AC states it, and the committed policy is read by every installation.

### C-2: Pure, injected evaluation

Window evaluation stays pure arithmetic over the injected `ProviderZoneFacts` (`offsetSecondsAt`, `nextTransitionAtOrAfter`). No `Intl`, no ambient clock, no environment read, no host timezone database. `negotiable: no` — ADR-0013 placed zone resolution at the composition edge, and core purity is a tested invariant.

### C-3: The day test uses the declared zone's civil date

A window declared in a zone other than UTC must be governed by that zone's calendar, not the UTC day. A UTC-instant that falls on a different civil date in the declared zone must evaluate against the declared zone's weekday. `negotiable: no` — the ticket's AC requires it, and the alternative silently mis-gates every non-UTC declaration.

### C-4: A malformed day list is a validation failure, named by field where the layer can name it

An empty, unknown-token or repeated day list fails validation naming the field, because a present list reaches the day-list layer. A `days` value that is not a list at all is refused by the delivered layered configuration schema before that layer, under the same configuration-invalid identity and without a promised field path — the requirement is the refusal and the absence of any partial configuration, not a path the schema layer cannot carry. No window is ever silently empty (which would mean "no day", i.e. a window that never parks, or "every day", depending on a reading nobody wrote down). `negotiable: no` — fail-closed is the delivered validation stance.

### C-5: The eligibility gate must remain sound for every seat

No configuration may allow a seat bound to a peak-parked provider to run inside that provider's declared window. `negotiable: no` — it is the owner directive, and the ticket's purpose is to encode that directive, not to weaken it.

### C-6: No new error identity, and no identifier coined with "project"

The day defect reuses the delivered config-invalid identity with a field path, as every other provider validation defect does. Vocabulary follows ODR-0006/ODR-0007: a product is one or more repositories. `negotiable: yes` on the error's identity only if the delivered identity cannot carry a field path; `negotiable: no` on the vocabulary.

## Decision Drivers

1. **Directive fidelity.** The committed policy must state the owner directive without a workaround overlay.
2. **Adopter safety.** Silent behaviour change for existing configurations would be a cost with no benefit.
3. **One boundary truth.** The zone, day and expiry rules should have one home used by both window shapes, so the two never drift.
4. **Explainable parks.** A park an operator cannot explain is an incident; the evidence must name the governing days.
5. **Least widening.** The smallest contract change that satisfies the directive, in the surface the owner declared for this change.
6. **Soundness of the cost gate.** The peak gate is a cost control; a relaxation that lets bounded capacity run at peak rates defeats it.

## Decision Rights (DACI)

| Role | Party |
|------|-------|
| Driver | `@pm` — the owner's standing instruction on the ticket requires this decision in this change |
| Approver | Juliusz Ćwiąkalski (human), at the GH-382 pull-request review |
| Contributors | `@spec-writer`, `@test-plan-writer`, `@coder` |
| Informed | Operators of dispatched lanes; adopters with day-less configurations |

## Evidence, Assumptions & Unknowns

- **FACT** — `ProviderPeakWindow` has four members and no day member (`packages/core/src/contracts/provider.ts`). `evaluatePeakWindow` reads the declared zone's second-of-day only (`packages/core/src/provider/peak.ts`), and its park evidence carries `conditionKinds`, `waitSeconds` and `timezone` (same file).
- **FACT** — the descriptor parser rejects a missing, out-of-range or inverted window and returns a field path (`packages/core/src/provider/validate.ts`, `parsePeak`), which `parseDescriptor` prefixes as `entries.<name>.peak.<field>`; the catalog declares the same four fields (`packages/core/src/config/catalog.ts`).
- **FACT** — the shipped default describes a `zai-coding-plan` window at 06:00–10:00 UTC with a 7200-second buffer (`packages/core/src/config/defaults.ts`), i.e. the directive's bounds already, daily.
- **FACT** — the per-profile window shape carries `timezone`, `startSecondsOfDay`, `endSecondsOfDay`, `multiplier`, `bufferBeforeSeconds`, `bufferAfterSeconds` (`packages/core/src/config/catalog.ts`), and its parser refuses an inverted window with a field path (`packages/core/src/provider/peak-rules.ts`).
- **FACT** — profile selection marks a profile ineligible when any declared provider is unavailable (`packages/core/src/provider/profile.ts`, the loop over `profile.providers`), and the spec states the seat re-check consumes recorded unavailability only, so a seat on a peak-parked provider is neither substituted nor refused (`doc/spec/features/feature-provider-profiles.md`).
- **FACT** — the preference chain is a declared list of profiles (`preferenceChain: { base, fallbacks }` in the committed policy), so a provider-narrowed profile is expressible with no code change.
- **FACT** — TDR-0077's revisit triggers name this change: "A calendar-shaped or weekday-only window policy lands (GH-382). The rule data changes shape and this record's rule-source clause is re-read against it", and they state that provider-entry `peak` windows stay admission-only while a profile declaring `peakWindows` is pausable.
- **ASSUMPTION** — the committed deepseek start of 01:00Z is a stale bound rather than a deliberate re-authorization; the ticket's AC states the correction to 06:00Z and no re-authorization exists on the record.
- **ASSUMPTION** — no delivered seat binds a provider outside the profile's declared `providers` list in this repository's committed policy, so the pinned eligibility rule changes nothing here.
- **TO-CONFIRM** — whether any external adopter declares a profile whose `providers` list contains a provider no seat binds. The chosen option makes their behaviour unchanged either way.

## Mental Models & Techniques Used

- **Fail-closed validation** — the delivered stance: an unusable declaration is refused by field, never coerced into an empty meaning.
- **One boundary truth** — the day predicate is derived once and consumed by both window shapes and by the evidence projection, rather than re-implemented per surface.
- **Least widening / reversible** — an optional element that defaults to the delivered behaviour is reversible per configuration and needs no migration.
- **Soundness before convenience** — the eligibility rule is a cost gate; a relaxation that improves an error message but lets seats run at peak rates is rejected on soundness, not on ergonomics.
- **Inventory of the actual failure** — the two observed failures are traced to their causes (missing day dimension, over-broad committed bound) rather than to the rule that surfaced them.

## Alternatives Considered

### Alternative 0 — Do nothing

Keep a daily window and the operator-local overlay that narrows deepseek. Rejected: the committed policy cannot state the directive, the overlay is an uncommitted per-host correction the owner must maintain, and a weekend park recurs on every rail.

### Alternative 1 — An explicit `weekdaysOnly` boolean

Rejected as the general form: it cannot express a weekend-only maintenance window, it invites a second boolean for the complement, and the ticket's own AC pins a `days: []` fixture, so the boolean form would need the list anyway for the refusal arm. Recorded as the narrower variant of DEC-1 that was not chosen.

### Alternative 2 — A separate `days` list on the descriptor only, leaving profile windows daily

Rejected: "weekends are not restricted" is a statement about delivery, and profile windows are what pause a running delivery. A daily profile window still pauses a weekend lane, so the directive would hold for admission and fail for the lane — the more expensive surface of the two.

### Alternative 3 — Emit the day test from a calendar table or `Intl`

Rejected on C-2: it breaks core purity, introduces a host-data dependency, and duplicates the zone port that ADR-0013 already places at the composition edge.

### Alternative 4 (owner's option A) — Relax the all-providers rule to a bindability check

Two readings exist, and both are recorded because they differ in soundness.

- **A1 — "at least one declared provider is available"**: unsound. With `delivery.providers = [zai-coding-plan, deepseek]`, a parked deepseek makes the profile eligible while 14 of 24 seats still bind deepseek models, and the seat re-check does not substitute a declared peak condition. The lane would run inside the declared window: C-5 fails.
- **A2 — "every provider the profile's effective seat models name"**: sound, and narrower than the declared list. It changes nothing in this repository (every seat provider is declared) and would not have prevented the observed 01:18Z refusal either, because the deepseek seats were genuinely parked. It therefore buys no directive fidelity, and it silently stops an unused declared provider from gating a profile — a semantic change with no beneficiary on this record's evidence.

### Alternative 5 (owner's option B) — Declare fallback providers outside the eligibility list

Rejected: a provider can be a *fallback* only if a seat may bind it. If a seat binds it, excluding it from the gate produces exactly A1's unsoundness; if no seat binds it, excluding it changes nothing a profile can use. The option either duplicates the preference chain's purpose or weakens the gate.

### Alternative 6 — Selected: the day list on both shapes, the zone-civil weekday test, park evidence carrying the day set, and the eligibility rule pinned unchanged

Satisfies C-1 to C-6, states the directive in the committed policy, and keeps the cost gate sound.

## Decision

### DEC-1: A window declares its days as an optional `days` list over `mon..sun`; absent means every day

`ProviderPeakWindow` and the per-profile window shape each gain one optional member, `days`, a list of tokens from the closed set `mon`, `tue`, `wed`, `thu`, `fri`, `sat`, `sun`. Absent means all seven days and is the delivered behaviour (C-1). A present list must be non-empty, contain only closed-set tokens, and contain no repetition; a violation of those list rules is a field-named validation failure under the delivered config-invalid identity, and a value that is not a list at all is refused one layer earlier by the layered schema under the same identity (C-4, C-6). The canonical rendering of the day set in evidence is `mon..sun` order. A window whose day set does not govern the evaluation day is skipped, and the scan continues to the next declared window of the same profile.

### DEC-2: The day test reads the declared zone's civil weekday, derived purely

The zone port's injected `offsetSecondsAt` yields the local epoch second; the local civil day number is that second divided by 86 400, and the weekday index is the day number offset from Thursday 1970-01-01. The test is membership of that weekday in the declared day set (all seven when absent). The derivation is arithmetic over injected facts: no `Intl`, no clock, no host zone data (C-2), and the declared zone's civil date governs, not the UTC day (C-3).

### DEC-3: Profile eligibility stays "every declared provider is available" and is pinned as correct

The rule is the one gate that makes the directive sound for every seat, because seat resolution consumes recorded unavailability only. The owner's two named options are recorded as unsound (A1, B) or as buying nothing (A2) under that pairing. The operational remedy for a rail that must stay available inside a declared window is a provider-narrowed profile declared in the preference chain — existing capability, no schema change, no new key. A refusal inside a declared window is the intended cost gate. The revisit trigger is the extension of seat substitution to declared peak conditions (C-5, DEC-3).

### DEC-4: The day dimension applies to both declared window shapes

The provider-entry `peak` (admission and chain resolution) and the per-profile `peakWindows` (lane pausing, TDR-0077's rule source) each carry `days`, and both evaluations consume one shared day predicate. TDR-0077's rule-source clause is read against this: its statement that provider-entry peaks stay admission-only and profile windows drive the lane watch is unchanged; only the rule data gains a day dimension, which its revisit trigger anticipated (C-5, DEC-4).

### DEC-5: The committed policy states the directive

`.jaiship/config.yaml` declares weekday day sets on both shapes, corrects the deepseek window's start to 06:00Z so both committed provider windows match the directive's bounds, and keeps the existing zone, buffer, quota, budget and seat declarations. The **shipped default stays day-less**: the defaults layer is the base of every resolution, so a weekday set there would inherit into any document that overrides only the hours and would silently turn an adopter's day-less declaration into a weekday-only window — the one behaviour C-1 forbids outright. The directive is stated where this repository's policy lives, in the committed document, and a fresh installation keeps the delivered daily window until its operator declares days. The operator-local overlay's standalone correction is then retired by the operator on merge.

### DEC-6: The park evidence carries the governing days

A `peak-window` park's evidence carries the declared day set beside the declared zone, so a park read explains why the day is parked. The bounded park-evidence allowlist gains exactly one member for it, within its declared field bound; no park cause, condition kind, error identity, event code, exit code or other closed vocabulary changes.

## Constraint Compliance Attestation

| Constraint | Attestation |
|------------|-------------|
| C-1 adopter compatibility | `days` is optional with an all-seven default; no required key, no type change, no re-interpretation of an existing configuration. |
| C-2 purity | The predicate is arithmetic over `offsetSecondsAt`; no `Intl`, ambient clock or environment read enters core. |
| C-3 declared-zone civil date | The weekday is derived from the local epoch second, so the declared zone's calendar date governs. |
| C-4 fail-closed validation | Empty, malformed, unknown-token and repeated lists are field-named refusals under the delivered config-invalid identity. |
| C-5 cost-gate soundness | The eligibility rule is unchanged; both owner-named relaxations are recorded as unsound under the delivered seat re-check. |
| C-6 identity and vocabulary | No new error identity, no closed-set value, no identifier coined with "project". |

## Trade-offs & Consequences

- **Positive.** The committed policy states the directive; weekend capacity is usable on admission and on in-flight lanes; every day-less configuration keeps its delivered meaning; parks explain their days.
- **Positive.** One shared predicate keeps the two window shapes from drifting, and the evidence field makes a park auditable.
- **Negative.** Two window shapes gain a member, so two parsers, two schema entries and two spec sections change together; a future third shape inherits the obligation through DEC-4.
- **Negative.** The eligibility rule stays a blunt gate: a profile that declares a provider it cannot use is refused when that provider parks. Recorded as accepted, with the provider-narrowed profile as the remedy and the revisit trigger as the exit.
- **Neutral.** No park cause, error identity, event code, exit code or closed set changes, so every consuming surface is untouched except the evidence it already renders.

## Execution

1. `@spec-writer` authors the change specification citing DEC-1 to DEC-6, with the owner-facing AC set from the ticket expressed as traceable functional requirements.
2. `@coder` delivers the contract element, the shared day predicate, both parsers and catalog entries, the evidence field and the committed policy — leaving the shipped default day-less — with fixtures and tests for the weekday/weekend, empty-list, non-UTC-civil and adopter-compatibility arms, plus the changeset the release gate requires for `packages/**`.
3. The delivery role writes the pages the documentation truth table pins and re-pins that table in one commit; `@doc-syncer` reconciles only the pages the table does not pin and verifies the pinned suites stay green without further edits.
4. The human owner accepts or rejects this record at the GH-382 pull-request review; the record is not self-accepting.

## Verification & Revisit

Verification is the change's own evidence: the weekday fixture parks at 07:00Z and the Saturday/Sunday fixtures resolve; `days: []` refuses naming the field; the non-UTC fixture tests a window boundary that falls on a different civil date in the declared zone; an existing day-less configuration validates and still parks daily; the committed policy's two windows and both profile windows resolve on a weekend; and the park evidence rendered by `provider parks list` names the governed days.

The revisit triggers in the front matter are the invalidation set. The decisive one is the first: if seat substitution learns to consume declared peak conditions, the eligibility rule can be re-read as a bindability check and this record's DEC-3 is superseded by a successor rather than amended in place.
