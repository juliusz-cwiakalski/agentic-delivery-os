---
change:
  ref: GH-382
  type: feat
  status: Proposed
  slug: peak-window-weekday-directive
  title: "M4-S21: Peak windows must express the weekday-only directive (M4)"
  version: "1.6"
  owners: ["engineering"]
  service: "delivery-os provider policy: peak-window day scope, the declared-zone civil-weekday test, peak park evidence, and the committed provider policy"
  milestone: "M4: Jaiship-native delivery"
  labels: ["change", "m4", "provider", "peak-window", "config", "directive"]
  version_impact: minor
  audience: internal
  security_impact: none
  risk_level: medium
  dependencies:
    internal:
      - "TDR-0086 (DEC-1..DEC-6) — the pinned day contract, the declared-zone civil weekday, both window shapes, the unchanged eligibility rule, the committed policy, and the park evidence"
      - "delivered provider contracts `ProviderPeakWindow` and `ProviderProfilePeakWindow` (`packages/core/src/contracts/provider.ts`, `packages/core/src/contracts/provider-profile.ts`)"
      - "delivered provider-window evaluation `evaluatePeakWindow` and the shared boundary helpers (`packages/core/src/provider/peak.ts`)"
      - "delivered profile-window lane-watch evaluation `peakWindowOpenAt` (`packages/core/src/domain/daemon-peak-pause.ts`)"
      - "delivered provider descriptor parser (`packages/core/src/provider/validate.ts`) and profile-window parser (`packages/core/src/provider/peak-rules.ts`)"
      - "delivered provider configuration catalog and shipped defaults (`packages/core/src/config/catalog.ts`, `packages/core/src/config/defaults.ts`)"
      - "delivered `peak-window` park evidence allowlist and projection (`packages/core/src/contracts/provider.ts`)"
      - "committed provider policy (`.jaiship/config.yaml`)"
      - "dependency boundary matrix and its firing negative fixture (`.dependency-cruiser.cjs`, `tests/boundaries`)"
      - "the delivered GH-374 documentation truth table (`tests/checks/doc-conformance.test.ts`): the closed eight-page set, the adopted-policy guide's required phrases, and the retired-claim scan — re-pinned to the new truth by this change"
      - "the adopted-policy guide (`doc/guides/provider-conditions-and-parks.md`): the admission-pause and declared-cost paragraphs that state the superseded daily policy"
      - "TDR-0077 rule-source split (provider-entry peaks gate admission; profile windows drive the lane watch) — unchanged"
      - "TDR-0083 release gate — a changeset is required for a change that edits `packages/**`"
    external: []
---

# CHANGE SPECIFICATION

> **PURPOSE**: Let a declared peak window state the days it governs, test that day scope on the declared zone's civil weekday, and put the governing days into the `peak-window` park evidence, so the committed policy can state the owner directive "no model delivery on weekdays 06:00–10:00Z; weekends are not restricted" and a weekend resolves and dispatches normally on every rail.

## 1. SUMMARY

This change adds one optional `days` list to both declared peak-window shapes — the provider-entry `peak` used by admission and chain resolution and the per-profile `peakWindows` used by lane pausing — over the closed tokens `mon`…`sun`, with absence meaning every day. It derives the day test from the declared zone's civil weekday as pure arithmetic over the injected zone offset, so a non-UTC window is governed by its own calendar date. It puts the effective governing day set into the `peak-window` park evidence, refuses an empty, malformed, unknown-token or repeated day list by field under the delivered configuration-invalid path (a non-list value is refused one layer earlier by the delivered configuration schema under the delivered configuration-invalid identity), and extends the profile duplicate-window identity to include the normalised day set. It corrects the committed `.jaiship/config.yaml` to the directive's weekday-only bounds while the shipped default stays day-less, and it records the profile-eligibility rule as pinned unchanged (TDR-0086 DEC-3) rather than relaxing it. It also brings the repository's documentation to the new truth: the adopted-policy guide, the configuration-layer page and the glossary gain the day dimension, and the delivered documentation truth table is re-pinned to the corrected policy without losing a page, a retired claim, or a guard control.

## 2. CONTEXT

### 2.1 Current State Snapshot

Every claim below is evidence, not recollection.

| # | Current-state claim | Evidence |
|---|---------------------|----------|
| E-1 | `ProviderPeakWindow` declares exactly `timezone`, `startSecondsOfDay`, `endSecondsOfDay`, and `bufferSeconds`; it has no day member. | `packages/core/src/contracts/provider.ts:199-204` |
| E-2 | `ProviderProfilePeakWindow` declares exactly `timezone`, `startSecondsOfDay`, `endSecondsOfDay`, `multiplier`, `bufferBeforeSeconds`, and `bufferAfterSeconds`; it has no day member. | `packages/core/src/contracts/provider-profile.ts:167-174` |
| E-3 | `evaluatePeakWindow` reads the declared zone's local second-of-day and parks when it lies in `[max(0, start − buffer), end)`; the day is implicitly every day, and the park evidence is `{ conditionKinds, waitSeconds, timezone }`. | `packages/core/src/provider/peak.ts:149-181` |
| E-4 | `peakWindowOpenAt` evaluates the per-profile `peakWindows` rail by reading the window's local second-of-day and the buffer-inclusive open and end bounds directly; it does not call `evaluatePeakWindow`, and it observes no day dimension. | `packages/core/src/domain/daemon-peak-pause.ts:102-140` |
| E-5 | `parsePeak` returns a field token such as `peak.days`; `parseEntry` prefixes it as `entries.<name>.peak.<field>`, and `parseProviderConfiguration` turns it into the delivered validation failure with detail naming the path. The catalog's `PROVIDER_PEAK` declares the same four fields. | `packages/core/src/provider/validate.ts:96-109,179-200,479-536`; `packages/core/src/config/catalog.ts:127-135` |
| E-6 | `parseProfilePeakWindow` returns `${field}.<field>` and `parseProfilePeakWindows` prefixes the window index. Its duplicate check uses only the `start:end` span (`seenSpans`), so two windows with the same span are refused as ambiguous. The catalog's `PROVIDER_PROFILE_PEAK_WINDOW` declares the same six fields. | `packages/core/src/provider/peak-rules.ts:84-137,146-187`; `packages/core/src/config/catalog.ts:191-202` |
| E-7 | The park evidence allowlist is the closed fourteen-field `PARK_EVIDENCE_FIELDS`; announcement evidence spreads it and adds three (seventeen), and both are bounded at 20 fields / 1024 bytes. | `packages/core/src/contracts/provider.ts:137-171,295-318` |
| E-8 | The shipped default declares one `zai-coding-plan` peak window at 06:00–10:00 UTC with a 7200-second buffer, with no day qualifier. | `packages/core/src/config/defaults.ts:11-33` |
| E-9 | The committed policy declares a daily `zai-coding-plan` window at 06:00–10:00Z, a daily `deepseek` window at 01:00–10:00Z, and two daily profile `peakWindows` (01:00–04:00Z multiplier 2; 06:00–10:00Z multiplier 3). | `.jaiship/config.yaml:38-60,114-118,148-152` |
| E-10 | The domain tier imports peak boundary helpers from `../provider/peak.js` under a declared exception: `.dependency-cruiser.cjs`'s `tier-domain-not-provider` rule allows the `peak.ts` file and its comment enumerates the helpers, with a firing negative fixture in `tests/boundaries`. | `.dependency-cruiser.cjs:132-141`; `tests/boundaries/fixture-registry.json:105`; `tests/boundaries/fixtures/cases.ts:267` |
| E-11 | TDR-0077 fixes the rule-source split: provider-entry `peak` windows are admission-only and a profile that declares `peakWindows` is pausable by the lane watch. | `doc/decisions/TDR-0077-dispatch-owned-window-watch.md`; `doc/spec/features/feature-peak-pausing.md:46-56` |
| E-12 | Profile selection marks a profile ineligible when any provider it declares is unavailable; the seat re-check consumes recorded unavailability only. | `packages/core/src/provider/profile.ts` (loop over `profile.providers`); `doc/spec/features/feature-provider-profiles.md:30,59` |
| E-13 | The parser's day-less window validates and parks daily; the shipped default and the committed policy are both day-less. | E-3, E-8, E-9 |
| E-14 | The GH-374 documentation truth table pins a closed eight-page set — the three guides, the provider-profiles page, `doc/00-index.md`, the provider-engine page, the peak-pausing page, and the configuration-layer page — requires the adopted-policy guide to state `closes admission **every day** from 01:00 to 10:00 UTC` and the buffered-plus-paid union window, and lists `weekday-only peak` and `weekdays only` among the retired claims that must not appear on any of the eight pages. | `tests/checks/doc-conformance.test.ts:2628-2874` |
| E-15 | The adopted-policy guide states the superseded daily policy: admission closes every day 01:00–10:00 UTC, the union window is `[04:00, 10:00)` plus `01:00–10:00`, and weekends and the Chinese public holidays are paused as well. | `doc/guides/provider-conditions-and-parks.md:241-244,255-259` |
| E-16 | The configuration-layer page states the optional `peak` window without a day member and the shipped default as a UTC 06:00–10:00 peak with a 7200-second buffer; the glossary's peak-window and peak-window-rules rows state no day dimension. | `doc/spec/features/feature-config-layer.md:100,126`; `doc/overview/glossary.md:205,219` |

### 2.2 Pain Points / Gaps

- **A window cannot state which days it governs.** The policy can express what time of day is expensive and in which zone but not on which days (E-1, E-2), so the owner directive "no model delivery on weekdays 06:00–10:00Z; weekends are not restricted" is unstatable.
- **Every window parks on weekends.** Both evaluation sites observe time-of-day only (E-3, E-4), so a Saturday or Sunday inside the declared bounds parks on the admission rail and pauses a running lane on the lane rail.
- **A committed bound is broader than the directive.** The `deepseek` window starts at 01:00Z (E-9), so Monday 01:00–06:00Z parks paid capacity the directive does not restrict; the observed Monday 01:18Z product-wide profile-eligibility refusal traces to this bound plus the missing day dimension.
- **A park does not explain its days.** The evidence carries the declared zone but not the governing days (E-3, E-7), so `provider parks list` cannot say why a given day is parked.
- **A malformed day declaration has no refusal path.** A day list is not a declared field (E-5, E-6), so an empty or malformed list would be either ignored or read as an empty window rather than refused by field.
- **The duplicate-window identity ignores days.** Two windows with the same span are refused as ambiguous (E-6) even when their day sets are disjoint, so the obvious weekday-window/weekend-window declaration cannot be expressed; conversely, a day dimension must not let a genuinely identical rule evade the refusal.
- **The lane rail is a second evaluation site.** A day test placed only in `evaluatePeakWindow` would leave weekend lanes paused by a daily profile window (E-4), so the day test must be shared, not reimplemented.
- **The documentation guards the superseded policy.** The adopted-policy guide states a daily 01:00–10:00Z admission pause with weekends paused too (E-15), the configuration-layer page and the glossary state a day-less window (E-16), and the delivered truth table *requires* the guide to say "every day" while listing "weekday-only peak" and "weekdays only" as retired claims (E-14). A corrected policy makes both halves of that guard false, so the change must state the new truth on every page that carries the old one and re-pin the guard to it.

## 3. PROBLEM STATEMENT

Because a declared peak window has no day dimension, the committed policy cannot state the owner directive, every window parks or pauses on weekends, a weekday-only correction is unstatable, and a park cannot explain its governing days; because the two declared window shapes are evaluated at two separate sites, a day test added in one place would still leave the other rail parking daily; because the duplicate-window check ignores days, a legitimate weekday/weekend split at the same hours is refused as ambiguous while a genuinely identical rule must remain refused; and because the repository's documentation guards the superseded daily policy, a corrected policy leaves the adopted-policy guide and the documentation truth table stating a truth the code no longer has.

## 4. GOALS

- **G-1**: Both declared window shapes accept an optional `days` list over the closed tokens `mon`…`sun`; absence means all seven days and preserves the delivered daily behaviour.
- **G-2**: The day test reads the declared zone's civil weekday, derived as pure arithmetic over the injected zone offset, with no `Intl`, ambient clock, host zone data, or environment read.
- **G-3**: Both evaluation consumers — provider-entry admission/chain resolution and the per-profile lane watch — apply the one shared day predicate, and the day test runs before the buffer-inclusive open test.
- **G-4**: A `peak-window` park carries its effective governing day set in evidence, in canonical `mon`…`sun` order, so `provider parks list` explains why a day is parked.
- **G-5**: An empty, non-string-element, unknown-token or repeated day list that reaches the parser is a field-named refusal under the delivered configuration-invalid path; a non-list `days` value is refused one layer earlier by the delivered configuration schema under the delivered configuration-invalid identity; the profile duplicate-window identity includes the normalised day set and still refuses a genuinely ambiguous duplicate.
- **G-6**: The committed policy states the directive exactly (weekday day sets; `deepseek` start corrected to 06:00Z) while the shipped default stays day-less, every existing configuration without a day qualifier keeps validating and parking daily — including one resolved through the layered configuration — and the profile-eligibility rule is recorded as pinned unchanged.
- **G-7**: Every page that states the peak-window policy states the new truth — the adopted-policy guide's policy paragraph is weekday-only 06:00–10:00Z with the day dimension, the configuration-layer page's `peak` shape rows and shipped-default statement carry the day scope, the glossary's peak-window terms gain the day dimension — and the delivered documentation truth table is re-pinned to that truth without losing a page, a retired claim, or a guard control.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|--------|--------|
| Weekday 07:00Z under the corrected committed policy | 100% of the two provider windows park `peak-window` |
| Saturday/Sunday 07:00Z under the corrected committed policy | 100% select the first eligible provider; the subscription rail is selected |
| Existing configurations without a day qualifier | 100% validate unchanged and keep parking on all seven days, including an adopter document resolved through the layered configuration that overrides only the shipped window's hours |
| Empty, non-string-element, unknown-token, or repeated day lists that reach the parser | 100% refused with the field named; 0 silently empty windows |
| A non-list `days` value | 100% refused at the configuration schema layer under the delivered configuration-invalid identity; 0 partial configurations escape |
| `peak-window` parks carrying the effective governing day set | 100% of parks produced by this change |
| Day test purity | 0 `Intl` calls, 0 ambient clock reads, 0 environment reads, 0 host timezone-database accesses in the day predicate |
| Park evidence bounds | Park evidence ≤ 20 fields and ≤ 1024 bytes; the day set adds at most 7 tokens |
| Committed-policy directive fidelity | Both committed provider windows declare 06:00–10:00 local in their own declared zone (both `UTC` today) and a weekday day set; both profile window lists declare weekday day sets |
| Shipped default day-less | The delivered `PRODUCTION_DEFAULTS` `zai-coding-plan` window declares no `days` member and keeps its 06:00–10:00Z bounds and 7200-second buffer; 100% of adopter overrides that touch only hours resolve day-lessly |
| Duplicate-window identity | 100% same-normalised-day-set-and-span duplicates refused; 100% disjoint-day-set same-span declarations accepted |

### 4.2 Non-Goals

- **NG-1**: Any change to profile-eligibility semantics, seat substitution, or the all-providers availability rule (TDR-0086 DEC-3).
- **NG-2**: Cross-midnight windows, month days, holiday calendars, date ranges, per-window exceptions, or any calendar beyond a weekly day set.
- **NG-3**: A new error identity, park cause, condition kind, skip reason, announcement code, exit code, or lifecycle state.
- **NG-4**: Any change to the lane-watch composition or its mode derivation (TDR-0077 stands); only the rule data and the shared day predicate change.
- **NG-5**: The removal of the operator-local `.jaiship/config.local.yaml` overlay as a committed-tree change; its retirement is an operator merge step.
- **NG-6**: Any edit to the lifecycle core (`packages/core/src/domain/change*`, the phase/commit/lint/verify command families) or any `.opencode/**` prompt; a sibling lane owns those surfaces.
- **NG-7**: A `weekdaysOnly` boolean key; the day encoding is the `days` list (TDR-0086 DEC-1).
- **NG-8**: Reworking the peak expiry derivation, the MAX combination rule, the `peak-window` cause, or any closed vocabulary.
- **NG-9**: A new configuration branch, settings type, or provider CLI surface.

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | Optional `days` day scope on both declared window shapes | The policy cannot state the directive without a day dimension; absence preserves every existing configuration's meaning |
| F-2 | Declared-zone civil-weekday test from injected zone facts, shared by both consumers and ordered before the open test | A UTC-day test silently mis-gates non-UTC windows; a second implementation would let the two rails drift |
| F-3 | `peak-window` park evidence carries the effective governing day set | A park an operator cannot explain is an incident; the evidence must name the days |
| F-4 | Field-named refusal of an empty, non-string-element, unknown-token, or repeated day list, after the schema layer refuses a non-list value | Fail-closed is the delivered stance; a silently empty window has no honest meaning |
| F-5 | Committed policy states the directive while the shipped default stays day-less; eligibility pinned unchanged | The directive must be declared, not maintained in an uncommitted overlay; a weekday set in the inherited defaults layer would silently narrow a day-less override; the cost gate stays sound |
| F-6 | Unchanged evaluation semantics and adopter compatibility for day-less configurations | The day dimension is additive; no existing configuration may change meaning |
| F-7 | Profile duplicate-window identity includes the normalised day set | A weekday/weekend split at the same hours is legitimate; an identical rule remains ambiguous |

### 5.1 Capability Details

**F-1 — Day scope on both window shapes.** `ProviderPeakWindow` and `ProviderProfilePeakWindow` each gain one optional member, `days`, a list of tokens from the closed set `mon`, `tue`, `wed`, `thu`, `fri`, `sat`, `sun`. The member is optional; absent means all seven days and is the delivered behaviour. A present list must be non-empty, contain only closed-set tokens, and contain no repetition. The canonical rendering of a day set is `mon`…`sun` order. The member adds no required key and retypes no existing key, so a configuration that declares no day qualifier validates and behaves exactly as it does today.

**F-2 — Declared-zone civil weekday, one shared predicate.** The day test is performed by one pure predicate in the provider peak module, consumed by both evaluation sites: `evaluatePeakWindow` for the provider-entry `peak` (admission and chain resolution) and `peakWindowOpenAt` for the per-profile `peakWindows` (the lane watch). The derivation is arithmetic over the injected `ProviderZoneFacts`:

- the local epoch second is `floor(evaluationInstantMs / 1000)` plus the declared zone's offset in effect at that instant, from `offsetSecondsAt`;
- the civil day number is `floor(localEpochSecond / 86400)`;
- the weekday index uses the closed token order `mon`…`sun` as indices 0…6, with 1970-01-01 (civil day number 0) anchored as a Thursday (index 3), so index = `((dayNumber + 3) mod 7 + 7) mod 7`;
- the window governs the instant when that index is a member of its governing day set (all seven when `days` is absent).

Both consumers evaluate the day test **before** the buffer-inclusive open test, and both are governed by it. `evaluatePeakWindow` evaluates one window: a window whose governing day set excludes the local civil weekday reads clear (`{ status: "clear" }`) and produces no park, no expiry, and no window-end value. `peakWindowOpenAt` scans a profile's declared windows in declared order: a window whose governing day set does not govern the evaluation day is **skipped** and the scan continues to the next declared window, so a non-governed window never ends the scan on its own; the result is `open: false` with no window end only when no declared window is open at the instant. A profile that declares a weekday window and then a weekend window at the same hours therefore pauses a weekday lane through the first and a weekend lane through the second — the pairing F-7 legitimises. No `Intl`, ambient clock, host timezone database, filesystem, network, or environment read enters the predicate; zone facts arrive only through the injected port.

**F-3 — Governing days in the park evidence.** A `peak-window` park carries the effective governing day set in its evidence beside the declared zone, rendered in canonical `mon`…`sun` order. A park produced from a window with no `days` member carries all seven days, because that window governs every day; a park produced from a window with a weekday set carries exactly that set. When several conditions contribute to one chain park, the `days` member carries the governing day set of the first contributing `peak-window` condition in the delivered condition order; the merge neither unions nor recomputes a set, and the value is deterministic for a given park. The day set rides the existing condition evidence and the existing evidence-merge and `provider parks list` projection; no new park projection, record kind, or render surface is added. The evidence field is optional on the type so a persisted park record that carries no day set remains valid and reads as no recorded day set rather than as a day verdict.

**F-4 — Fail-closed refusal, split by layer.** The catalog declares `days` as an optional array of strings with no default, so a `days` value that is not a list is refused by the delivered layered configuration schema before any parser runs, under the delivered configuration-invalid identity (`config.value.invalid`) with whatever layer identity that validation carries — no parser field path is required for this arm — and no partial configuration escapes. A value that is a list but semantically invalid — empty, carrying a non-string element, carrying an unknown token, or repeating a token — reaches the parser, which refuses it with the delivered configuration-invalid path and names the field: `entries.<name>.peak.days` for a provider-entry window and `peakWindows.windows[<index>].days` for a per-profile window. A non-string element is such a semantic defect at the parser; where the composed validated path applies the catalog's typed item schema first, that layer refuses it under the same delivered configuration-invalid identity rather than coercing it. The provider branch carries the delivered `provider.chain.invalid` validation identity and the profile branch carries `provider.profile.invalid`; no new error identity is added, and no partial configuration escapes from either layer. The closed-token, non-empty, and repetition-free rules are semantic and enforced by the parsers, matching the delivered split between catalog shape and parser semantics.

**F-5 — Committed policy states the directive; shipped default stays day-less.** `.jaiship/config.yaml` declares weekday day sets on both provider windows and both profile window lists, and corrects the `deepseek` provider window's start to 06:00Z so both committed provider windows match the directive's 06:00–10:00Z bounds. Both committed provider windows declare the `UTC` zone today, so the comparison with the directive's 06:00–10:00Z is exact; each window's bounds are read in that window's own declared zone, so a future non-UTC window is compared to 06:00–10:00 local rather than to a cross-zone numeric value, and no committed provider-entry window declares a start earlier than 06:00 in its own declared zone. The `zai-coding-plan` provider window keeps its 06:00–10:00Z bounds and 7200-second buffer; the `deepseek` provider window keeps its 10:00Z end and zero buffer; the two profile windows keep their declared bounds, multipliers, and buffers and gain weekday day sets. The shipped default in `packages/core/src/config/defaults.ts` stays day-less: its `zai-coding-plan` window declares no `days` member and keeps its 06:00–10:00Z bounds and 7200-second buffer, so a fresh installation behaves exactly as delivered. The directive is stated only in the committed `.jaiship/config.yaml`, because the defaults layer is the base of every resolution — a weekday set placed there would be inherited by any document that overrides only the hours, silently turning a day-less declaration into a weekday-only window, which TDR-0086 C-1 (`negotiable: no`), NFR-3, §8.5 and AC-F6-1 forbid. The profile-eligibility rule stays "a profile is eligible if and only if every provider it declares is available"; this change does not relax or replace it (see §5.2).

**F-6 — Unchanged evaluation semantics and adopter compatibility.** The following stay exactly as delivered: the same-day half-open effective window `[max(0, start − buffer), end)`; the named expiry derivation (`peakWindowEndInstantMs` with the declared end and the window's after-buffer); the `peak-window` cause and condition kind; the admission and chain-eligibility semantics, including that a peak park never substitutes paid capacity; the rule-source split (provider-entry peaks are admission-only, profile windows drive the lane watch); every closed vocabulary set (park causes, condition kinds, skip reasons, announcement codes, and error identities); and the daily behaviour of every window that declares no day qualifier. The one bounded evidence allowlist gains the additive optional `days` member described in DM-4; no vocabulary set changes. The day test is a gate on top of the existing time-of-day test: a window parks only when both the civil weekday is governed and the local second-of-day is inside the effective interval.

**F-7 — Duplicate-window identity includes the normalised day set.** The profile-window parser's duplicate rule compares the normalised day set together with the `startSecondsOfDay:endSecondsOfDay` span. The normalised day set is the declared set in canonical `mon`…`sun` order, with absent normalised to all seven. A declared list is canonicalised by the parser into that order, and an absent list is never materialised. Two windows are the same rule — and are refused with the existing ambiguity reason — exactly when their spans are equal and their normalised day sets are equal. Windows with equal spans and different normalised day sets are distinct declarations and validate; this includes disjoint day sets (a weekday window and a weekend window at the same hours) and overlapping-but-unequal sets. Windows are evaluated in declared order and the first open one governs the episode, so two windows that can be open at the same instant do not produce separate episodes; "separate episodes" applies only to windows that do not overlap in time — whose spans do not intersect, or whose day sets are disjoint so that at most one governs any instant. A window declaring `days` absent and one declaring all seven explicitly are the same rule and are refused as a duplicate.

### 5.2 Why the Profile-Eligibility Rule Is Unchanged

TDR-0086 DEC-3 pins the rule: a profile is eligible if and only if every provider it declares is available. That rule is the one gate that makes the directive sound for every seat, because seat resolution consumes recorded unavailability only and would otherwise let a seat bound to a peak-parked provider run inside that provider's window. The owner-named alternatives are unsound or empty: "at least one declared provider available" lets the paid seats run inside the declared window, and "fallback providers outside the eligibility list" either reproduces that unsoundness when a seat binds the fallback or changes nothing when none does. The operational remedy for a rail that must stay available inside a declared window is a provider-narrowed profile declared in the preference chain — existing capability, no schema change, no new key — and the revisit trigger is the extension of seat substitution to declared peak conditions. A refusal inside a declared window is the intended cost gate, not a defect, so this change corrects the over-broad bound and adds the day dimension rather than relaxing the rule.

## 6. USER & SYSTEM FLOWS

```
Flow 1: Admission / chain resolution (provider-entry `peak`)
  provider resolve at instant T
    -> bind the declared zone's facts
    -> shared day predicate: local epoch second, civil day number, weekday index
    -> weekday governed?  no  -> evaluatePeakWindow returns clear; no park, no expiry
                          yes -> local second-of-day inside [max(0,start-buffer), end)?
                                   no  -> clear
                                   yes -> park `peak-window` with the named expiry and
                                          evidence { conditionKinds, waitSeconds, timezone, days }

Flow 2: In-flight lane watch (per-profile `peakWindows`)
  one supervision or dispatch observation at instant T
    -> peakWindowOpenAt for the nominated profile
    -> for each declared window, in declared order:
         shared day predicate first: does this window govern T's civil weekday?
           no  -> skip this window and continue the scan (never an early `open: false`)
           yes -> local second-of-day inside [start-bufferBefore, end+bufferAfter)?
                    no  -> this window is not open; continue the scan
                    yes -> open: true with the named window end; the watch parks the lane
    -> every declared window skipped or closed -> open: false, no window end, no stop decision

Flow 3: Configuration validation
  resolve configuration
    -> day list absent            -> all seven days; validates
    -> day list present and valid -> the declared set; validates
    -> days value not a list      -> configuration-invalid at the configuration
                                     schema layer (`config.value.invalid`, with the
                                     layer identity; no parser field path)
    -> empty / non-string element / unknown token / repeated token reaching a parser
                                 -> configuration-invalid failure naming
                                    entries.<name>.peak.days or
                                    peakWindows.windows[i].days
    -> weekdaysOnly on a window   -> unknown-key refusal
    -> two profile windows, same span and same normalised day set
                                 -> existing ambiguity refusal naming the window

Flow 4: Park reading
  provider parks list
    -> fold the verified park records
    -> render the `peak-window` evidence: declared zone and the effective governing days
       in canonical mon..sun order
```

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- The optional `days` member on `ProviderPeakWindow` (`packages/core/src/contracts/provider.ts`) and `ProviderProfilePeakWindow` (`packages/core/src/contracts/provider-profile.ts`), with the closed day-token vocabulary.
- One shared pure day predicate in `packages/core/src/provider/peak.ts`, consumed by `evaluatePeakWindow` (same file) and by `peakWindowOpenAt` (`packages/core/src/domain/daemon-peak-pause.ts`), evaluated before the buffer-inclusive open test at both sites.
- The provider descriptor parser in `packages/core/src/provider/validate.ts` and the profile-window parser in `packages/core/src/provider/peak-rules.ts`, including the duplicate-window identity over the normalised day set.
- The catalog shapes in `packages/core/src/config/catalog.ts` and the shipped default in `packages/core/src/config/defaults.ts`, whose `zai-coding-plan` window must declare no `days` member and keep its 06:00–10:00Z bounds and 7200-second buffer (the directive is stated only in the committed policy; a weekday set in the inherited defaults layer would silently narrow a day-less adopter override — see F-5).
- The `peak-window` park evidence projection and allowlist in `packages/core/src/contracts/provider.ts`.
- The committed provider policy in `.jaiship/config.yaml`: weekday day sets on both provider windows and both profile window lists; the `deepseek` provider window's start corrected to 06:00Z.
- The dependency boundary matrix and its firing negative fixture: `.dependency-cruiser.cjs` and the `tests/boundaries` fixture/registry, so the new helper imported by the domain site is inside the declared `tier-domain-not-provider` exception and the negative test still proves the edge is closed except by name.
- Fixtures and tests for the weekday/weekend, empty-list, non-UTC-civil, duplicate-identity, and adopter-compatibility arms.
- A `.changeset/gh-382-peak-window-day-scope-minor.md` entry (the change edits `packages/**` and is release-affecting under TDR-0083).
- The delivery phase's documentation write, in one commit with the re-pinned documentation truth table, of the pages the table pins: `feature-provider-engine.md` (whose shipped-default sentence must state the day-less default), `feature-provider-profiles.md`, `feature-peak-pausing.md`, `doc/spec/features/feature-config-layer.md` (whose `peak` shape rows gain the optional `days` member and whose shipped-default statement states the day-less default), and `doc/guides/provider-conditions-and-parks.md` (whose admission-pause and declared-cost paragraphs are rewritten to weekday-only 06:00–10:00Z with the day dimension); conditionally, `doc/00-index.md`, a page of the closed eight-page set that lands in that same commit when a row summarising a reconciled page gains the day scope (the GH-350 phrase the parks-guide row must state stays verbatim, and the page states no retired claim).
- The lifecycle's documentation phase (`system_spec_update`, delivered by `@doc-syncer`), which reconciles only the pages the table does not pin — `feature-dispatch-engine.md`, `doc/spec/features/feature-resident-daemon.md` (whose peak-window watch paragraph's open-window rule gains the day gate and the skip-to-next-window rule), and `doc/overview/glossary.md`, whose peak-window terms gain the day dimension — and verifies the conformance suite and every pinning suite stay green without further edits; conditionally, `doc/spec/nonfunctional.md`, edited only if its Provider row gains the day-test probe-budget clause of NFR-7 (at most one added offset probe, zero added transition lookups).
- `tests/checks/doc-conformance.test.ts`: the GH-374 documentation truth table re-pinned by the delivery phase to the new truth in the same commit as the pages it pins — the adopted-policy guide's changed required phrases, `weekday-only peak` and `weekdays only` leaving the retired-claim set because they are now true statements, the retired-claim count assertion re-pinned to the new count (ten of twelve), and a delta marker added if the guide records the change as a delta line — with no page leaving the closed eight-page set, no other retired claim removed, and no stale-phrase or non-vacuity control deleted.

### 7.2 Out of Scope

- [OUT] Any change to profile-eligibility semantics, seat substitution, or the all-providers availability rule (TDR-0086 DEC-3).
- [OUT] Cross-midnight windows, month days, holiday calendars, date ranges, per-window exceptions, or any calendar beyond a weekly day set.
- [OUT] A new error identity, park cause, condition kind, skip reason, announcement code, exit code, or lifecycle state.
- [OUT] The lane-watch composition or its mode derivation (TDR-0077 stands); only the rule data and the shared day predicate change.
- [OUT] Removing the operator-local `.jaiship/config.local.yaml` overlay as a committed-tree change; its retirement is an operator merge step recorded in §18.
- [OUT] The lifecycle core (`packages/core/src/domain/change*`, the phase/commit/lint/verify command families and their contracts) and every `.opencode/**` prompt.
- [OUT] Any identifier coined with "project" (ODR-0006/ODR-0007); a product is one or more repositories.
- [OUT] A `weekdaysOnly` boolean key (TDR-0086 DEC-1).
- [OUT] Any change to the MAX combination rule, the `provider.peak.parked` announcement code, the park record schema, or the spend-ceiling gate.

### 7.3 Deferred / Maybe-Later

- A calendar-shaped rule beyond a weekly day set (month days, holiday calendars, date ranges); it re-decides the day contract as its own record and is never widened locally.
- A cross-midnight window; the delivered same-day half-open window and the one-civil-date day test are the delivered shape.
- A day dimension on any future third window shape; DEC-4's obligation is inherited when such a shape is declared.
- A distinct park-evidence rendering surface for days; the delivered `provider parks list` evidence projection carries the day set.

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 REST / HTTP Endpoints

None. No inbound endpoint, outbound request, or transport shape changes. Zone facts continue to arrive through the injected `ProviderZonePort`; no new network surface is introduced.

### 8.2 Events / Messages

No event, message, announcement code, or record kind is added. The existing `provider.peak.parked` announcement and the existing `peak-window` park record are reused; the park and announcement evidence gain the additive optional `days` member described in DM-4. Every closed vocabulary set — park causes, condition kinds, skip reasons, announcement codes, error identities, watch conditions, and schema identifiers — is unchanged.

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | `ProviderPeakWindow.days` | Additive optional list of tokens from the closed set `mon`, `tue`, `wed`, `thu`, `fri`, `sat`, `sun`. Absent means all seven days. A present list must be non-empty, closed-set-only, and repetition-free. No default is declared in the catalog; the parser interprets absence as all seven. |
| DM-2 | `ProviderProfilePeakWindow.days` | The same additive optional member and the same semantics on the per-profile window shape. Absent means all seven days. |
| DM-3 | Shared day predicate and civil-weekday derivation | One pure predicate over the injected `ProviderZoneFacts`: local epoch second = `floor(instantMs/1000) + offsetSecondsAt(floor(instantMs/1000)*1000)`; civil day number = `floor(localEpochSecond/86400)`; weekday index from the closed `mon`…`sun` order with 1970-01-01 anchored Thursday (index 3); membership in the governing set. Consumed by `evaluatePeakWindow` and `peakWindowOpenAt`, before the buffer-inclusive open test. No `Intl`, clock, host zone data, filesystem, network, or environment access. |
| DM-4 | `peak-window` park evidence `days` | Additive optional member on the park evidence carrying the effective governing day set in canonical `mon`…`sun` order. A window with no `days` member renders all seven. When several conditions contribute to a chain park, the member carries the governing day set of the first contributing `peak-window` condition in the delivered condition order; the merge neither unions nor recomputes a set, and the value is deterministic for a given park. The member rides the existing condition-evidence merge and `provider parks list` projection; it is optional so a persisted record without it remains valid. The park evidence allowlist grows from fourteen to fifteen fields and the announcement evidence from seventeen to eighteen, within the delivered 20-field / 1024-byte bound. |
| DM-5 | Catalog shapes | `PROVIDER_PEAK.days` and `PROVIDER_PROFILE_PEAK_WINDOW.days` are optional `array` of `string` fields with no default. Because the catalog types the member, a value that is not a list is refused by the delivered layered configuration schema before any parser runs, under the delivered configuration-invalid identity (`config.value.invalid`) with the layer identity that validation carries and without a parser field path. A list that is semantically invalid — empty, carrying a non-string element, an unknown token, or a repeated token — reaches the parser, which names the field; where the composed validated path applies the catalog's typed item schema first, a non-string element is refused by the schema under the same identity. The closed-token, non-empty, and repetition-free rules are semantic and enforced by the parsers; unknown keys stay refused. |
| DM-6 | Committed policy and shipped default | `.jaiship/config.yaml`: both provider windows declare the `UTC` zone and 06:00–10:00 local (`startSecondsOfDay` 21600, `endSecondsOfDay` 36000) and a weekday day set; both profile window lists declare weekday day sets on every window. No committed provider-entry window declares a start earlier than 06:00 in its own declared zone; because both declare `UTC` today, that is the directive's 06:00Z. `PRODUCTION_DEFAULTS` stays day-less: the `zai-coding-plan` window declares no `days` member and keeps its 06:00–10:00Z bounds and 7200-second buffer, so a partial override of that window resolves day-lessly, and the directive is stated only in the committed policy. Zone, buffers, multipliers, quotas, budgets, and seats are unchanged. |
| DM-7 | Validation failure paths | Provider-entry window: `entries.<name>.peak.days` under the delivered `provider.chain.invalid` configuration-invalid path. Per-profile window: `peakWindows.windows[<index>].days` under the delivered `provider.profile.invalid` path — the profile-window parser's field prefix defaults to `peakWindows`, and the composed profile validation passes that failure's field through unprefixed, so the path never carries the profile name. The composed profile failure carries only `code`, `detail`, and an optional `field`; on this path the `field` is the window path `peakWindows.windows[<index>].days`, and the profile name is not part of it — no profile-name segment exists anywhere in the failure. A test may assert that `field` path and must not assert a profile name the failure does not carry. These parser paths cover a day list that is semantically invalid. A `days` value that is not a list is refused one layer earlier by the configuration schema under the delivered `config.value.invalid` identity, with the layer identity that validation carries and no parser field path required. Duplicate profile windows: the existing ambiguity refusal naming the window. No new error identity. |
| DM-8 | Duplicate-window identity | The profile-window duplicate rule compares the normalised day set (canonical `mon`…`sun` order, absent normalised to all seven) together with the `start:end` span. Equal spans and equal normalised day sets are refused with the existing ambiguity reason; equal spans with different normalised day sets validate. |

### 8.4 External Integrations

None. No vendor, API, credential, or transport is added or changed. The day test uses only the injected zone facts; the change adds no live read, no environment dependency, and no host timezone data.

### 8.5 Backward Compatibility

- **Configuration:** `days` is optional on both shapes. A window without it validates unchanged and keeps parking on all seven days. No required key is added and no existing key changes type. The catalog declares no default for `days`, so an omitted declaration invents no defaults-layer origin.
- **Layered resolution:** the shipped default declares no `days`, so an adopter document that overrides only the shipped `zai-coding-plan` window's hours (or zone) resolves through the real layered configuration to a day-less window; a Saturday inside those hours is parked, because no layer in that chain declares `days`. The adopter promise is about the resolved configuration, not about parsing a standalone document: the defaults layer is the base of every resolution, so a weekday set placed there would be inherited by any partial override and would silently turn a day-less declaration into a weekday-only window — the behaviour TDR-0086 C-1 (`negotiable: no`), NFR-3 and AC-F6-1 forbid.
- **Contracts:** the change is additive and optional. `ProviderPeakWindow` and `ProviderProfilePeakWindow` gain an optional member; `ProviderParkEvidence` gains an optional member. No existing member is removed, renamed, or retyped. Consumers that ignore the new members continue to compile and behave as delivered.
- **Behaviour:** a day-less window keeps its delivered daily behaviour and its delivered expiry, cause, and evidence (plus the additive day set). A day-qualified window clears on a non-governed day without producing a park or a window end. A profile declaring two windows with the same span and disjoint day sets validates where the delivered rule refused it; a profile declaring two windows with the same span and the same normalised day set is still refused. These are the intended corrections, not regressions.
- **Persisted records:** an existing `provider.park` record with no `days` evidence remains valid; the field is optional and reads as no recorded day set. No schema-version bump, migration, or backfill occurs.
- **Operator overlay:** the operator-local `.jaiship/config.local.yaml` overlay that narrows the `deepseek` window is retired on merge as an operator act (§18); the committed policy is corrected in this change.

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Purity of the day predicate | 0 `Intl` calls, 0 ambient clock reads, 0 environment reads, 0 filesystem or network reads, and 0 host timezone-database accesses; the only zone input is the injected `ProviderZoneFacts` |
| NFR-2 | Determinism | 100% identical day verdict, park, expiry, and evidence for the same instant, zone facts, and declaration across repeated runs; no map-order dependence |
| NFR-3 | Additive compatibility | 0 required keys added; 0 existing keys retyped or removed; 100% of configurations with no day qualifier validate and keep their delivered daily behaviour |
| NFR-4 | Fail-closed validation | 100% of day lists that reach a parser and are empty, carry a non-string element, carry an unknown token, or repeat a token are refused naming the field; a non-list `days` value is refused at the configuration schema layer under the delivered configuration-invalid identity; 0 silently empty windows |
| NFR-5 | Evidence bounds | `peak-window` park evidence remains ≤ 20 fields and ≤ 1024 bytes; the `days` field contributes ≤ 7 canonical tokens |
| NFR-6 | No new vocabulary | 0 new error identities, park causes, condition kinds, skip reasons, announcement codes, exit codes, record kinds, or schema identifiers; no identifier contains "project" |
| NFR-7 | Probe budget | The day test adds at most one `offsetSecondsAt` probe and 0 `nextTransitionAtOrAfter` lookups **to the expiry derivation's budget**; a predicate that reuses the already-taken local-second-of-day offset reading is compliant (a delta of 0) and one that takes a second reading is also compliant (a delta of 1). The delivered "at most three `offsetSecondsAt` probes and at most three `nextTransitionAtOrAfter` lookups" budget belongs to `peakWindowEndInstantMs`, which runs only when the window is derived open, so a full evaluation's total is not capped at three — the local-second reading is taken separately from the expiry derivation |
| NFR-8 | Both-rail coverage | 100% of the two evaluation sites call the one shared predicate; 0 duplicate day-test implementations |
| NFR-9 | Hermetic evidence | 0 live network calls, 0 live credential reads, and 0 real sleeps in the automated suite; fixtures use an injected instant and injected zone facts |
| NFR-10 | Documentation-truth integrity | The GH-374 closed page set stays at exactly 8 pages; exactly 2 retired claims leave the set (`weekday-only peak`, `weekdays only`) and 0 others are removed; 0 stale-phrase controls, 0 required-phrase controls, and 0 non-vacuity arms are deleted, and the retired-claim count assertion is re-pinned to the new count (10 of the delivered 12) rather than relaxed to a bare bound or removed; 100% of the remaining retired claims still fail by name when injected into a closed-set page; 100% of the re-pinned required phrases match the delivered policy word for word; the documentation truth table and the pages it pins change in one commit |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

- No metric, log field, trace span, or state record is added. The observability surface is the existing `peak-window` park evidence, read through `provider parks list`.
- A `peak-window` park must let an operator answer, without a second read, which days the window governs: the evidence carries the effective governing day set in canonical order beside the declared zone.
- The evidence stays within the delivered bounded budget (≤ 20 fields, ≤ 1024 bytes) and carries no secret, raw vendor body, credential value, or free text.
- A day-qualified window that clears on a non-governed day produces no park record, no announcement, and no telemetry row; the clear is the honest observation, not a suppressed event.

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | The weekday anchor or the floor division is off by one, mis-gating an hour or a day at a boundary | M | M | Fixture matrix across the 1970-01-01 anchor, a known recent date, and a non-UTC civil-date boundary; test both sides of the boundary | Low |
| RSK-2 | The day test reads the UTC day instead of the declared zone's civil day | H | M | A non-UTC fixture whose window straddles midnight in the declared zone; assert the declared zone's weekday on both sides | Low |
| RSK-3 | An invalid day declaration (an empty list, a non-list value, a non-string element) is read as "no day" or "every day" instead of refused | M | M | Schema-layer refusal for a non-list value and field-named parser refusals for semantic defects on both shapes; assert no partial configuration escapes | Low |
| RSK-4 | The evidence field growth breaks the bounded-evidence allowlist, goldens, or announcement evidence | M | M | Add one optional field within the 20-field / 1024-byte bound; update goldens deliberately; assert the bound | Low |
| RSK-5 | The corrected `deepseek` bound makes paid capacity available on weekdays 01:00–06:00Z, which the directive does not restrict, and spend rises | M | M | The directive is owner-stated; the existing budget ceilings are unchanged; record the correction in the pull request; the `window`- and `ticket`-scope budgets still gate spend | Medium |
| RSK-6 | A profile lane is still paused on a weekend because the day test lands only in `evaluatePeakWindow` | H | M | Name both consumers; add a lane-rail fixture at a weekend instant; assert `peakWindowOpenAt` returns not-open | Low |
| RSK-7 | The domain→provider boundary exception is not updated or the negative fixture stops proving the edge | M | M | Update `.dependency-cruiser.cjs` and the `tests/boundaries` fixture/registry in the same change; run the boundary suite | Low |
| RSK-8 | The duplicate-window identity over-refuses a legitimate weekday/weekend split, or under-refuses an identical rule | M | M | Truth table in Appendix B; fixtures for disjoint sets accepted, identical sets refused, absent-vs-all-seven refused, order-insensitive | Low |
| RSK-9 | A sibling lane (GH-435) rewrites the lifecycle core or prompts in parallel and the change drifts into it | M | L | Keep the declared scope; touch no `packages/core/src/domain/change*` or `.opencode/**` file | Low |
| RSK-10 | An adopter reads an absent `days` as "no restriction" rather than "every day" | M | L | Document that absence means all seven and that a weekday-only window must declare the set; the evidence renders the effective set | Low |

## 12. ASSUMPTIONS

- 1970-01-01 is a Thursday, so civil day number 0 anchors weekday index 3 in the `mon`…`sun` order.
- The injected `offsetSecondsAt` is the authoritative offset for the evaluation instant; the day test needs no transition lookup beyond the offset in effect at that instant.
- The owner directive's weekdays are Monday through Friday in the declared zone (UTC in the committed policy); weekends are Saturday and Sunday.
- The committed `deepseek` start of 01:00Z is a stale bound rather than a deliberate re-authorization; the owner's recorded acceptance criterion corrects it to 06:00Z.
- The operator-local `.jaiship/config.local.yaml` overlay is retired by the operator on merge; the committed policy is the sole source of the directive after merge.
- A production composition does mount the lane watcher: the dispatch run path composes `observeDispatchPeak` (`packages/core/src/app/dispatch.ts`), as `doc/spec/features/feature-dispatch-engine.md` states. Its composed edge that consumes `peakWindowOpenAt` is unchanged by this change, and this change adds no composition and no mode derivation; the day predicate is proven at the domain function boundary and, where a composed arm is exercised, through that existing composition.
- The dependency matrix's `tier-domain-not-provider` exception covers the `provider/peak.ts` file; the new helper is exported from that file, and the negative fixture continues to prove the edge is closed except for that file.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|-----------|------|-------|
| Depends on | TDR-0086 DEC-1..DEC-6 | The day contract, the civil-weekday test, both shapes, the unchanged eligibility rule, the committed policy, and the evidence are pinned there |
| Depends on | Delivered provider contracts (`packages/core/src/contracts/provider.ts`, `packages/core/src/contracts/provider-profile.ts`) | Additive optional members only |
| Depends on | Delivered provider peak module (`packages/core/src/provider/peak.ts`) | Hosts the shared predicate and the named expiry derivation |
| Depends on | Delivered profile lane-watch evaluation (`packages/core/src/domain/daemon-peak-pause.ts`) | Second consumer of the shared predicate |
| Depends on | Delivered provider and profile parsers (`packages/core/src/provider/validate.ts`, `packages/core/src/provider/peak-rules.ts`) | Day-list validation and duplicate identity |
| Depends on | Delivered catalog and defaults (`packages/core/src/config/catalog.ts`, `packages/core/src/config/defaults.ts`) | Shape declarations and the shipped default |
| Depends on | Delivered park evidence allowlist (`packages/core/src/contracts/provider.ts`) | Additive `days` field within the bound |
| Depends on | Dependency boundary matrix and fixture (`.dependency-cruiser.cjs`, `tests/boundaries`) | The domain→provider edge stays closed except by the declared exception |
| Depends on | Committed provider policy (`.jaiship/config.yaml`) | Corrected to the directive |
| Depends on | TDR-0077 rule-source split | Unchanged; only the rule data gains a day dimension |
| Blocks | Any future calendar-shaped peak rule | A weekly day set is the delivered boundary; a wider calendar re-decides the contract |
| Blocks | A truthful weekend resolve/dispatch on every rail | The day dimension and the corrected bound are prerequisites |
| External | None | Zone facts are injected; no vendor or transport change |

## 14. OPEN QUESTIONS

None at specification time. The points the ticket and TDR-0086 leave open are settled in §15 as DEC-7 (evidence field name and absent rendering), DEC-8 (the `days` list is the sole encoding), DEC-9 (failure field paths), and DEC-10 (the evidence allowlist growth read against DEC-6's "no closed set changes"). The eligibility rule is not open: TDR-0086 DEC-3 pins it unchanged.

At revision 1.1 the four test-plan findings (F-1..F-4 in the test plan's §8.3) are closed by PM ruling and are not open questions: the refusal path is split by layer (F-4, DM-5, DM-7, NFR-4, AC-F4-4), NFR-7 is a delta over the delivered probe budget, AC-F5-1 compares each window in its own declared zone, and DM-4 fixes merged chain evidence to the first contributing `peak-window` condition.

At revision 1.2 the three plan-time findings that reopened the `specification` phase (S-1..S-3 in the plan's findings note) are closed by this revision and are not open questions. **S-1** (§22 named neither the configuration-layer page nor the glossary): both are named in §7.1, §16 and §22, with what changes in each — the `peak` shape rows and the shipped-default statement, and the four peak-window terms that gain the day dimension. **S-2** (§22 named neither the adopted-policy guide nor a route to the documentation truth table): the PM ruling is recorded as G-7, NFR-10 and DEC-11, carries the in-scope obligation in §7.1, the affected-component rows in §16, and the reconciliation obligation in §22, and is stated there as a current-truth update rather than a loosening of the guard. **S-3** (§18 placed the changeset and the boundary fixture after the tests): §18's delivery order now places the changeset with the first contracts step, as TDR-0083 requires, and the boundary matrix and fixture with the predicate step, as RSK-7 requires. No acceptance criterion was added or removed for any of the three; they are held by G-7, NFR-10, DEC-11, §7.1, §16, §22 and Appendix E.

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | Adopt TDR-0086 DEC-1: a window declares its days as an optional `days` list over the closed tokens `mon`…`sun`; absent means every day; a present list must be non-empty, closed-set, and repetition-free. | The list can express both a weekday-only and a weekend-only window; absence keeps every existing configuration's meaning | 2026-12-04 |
| DEC-2 | Adopt TDR-0086 DEC-2: the day test reads the declared zone's civil weekday, derived purely from the injected offset; no `Intl`, clock, or host zone data. | A UTC-day test silently mis-gates every non-UTC declaration; core purity is a tested invariant | 2026-12-04 |
| DEC-3 | Adopt TDR-0086 DEC-4: the day dimension applies to both declared window shapes, and both evaluations consume one shared predicate. | "Weekends are not restricted" is a statement about delivery; a daily profile window still pauses a weekend lane | 2026-12-04 |
| DEC-4 | Adopt TDR-0086 DEC-3: profile eligibility stays "every declared provider is available" and is pinned as correct; no code change to eligibility or seat substitution. | The rule is the one gate that makes the directive sound for every seat under the delivered seat re-check; the provider-narrowed profile is the operational remedy | 2026-12-04 |
| DEC-5 | Adopt TDR-0086 DEC-5: the committed policy declares weekday day sets on both shapes and corrects the `deepseek` start to 06:00Z; the shipped default stays day-less so a fresh installation behaves exactly as delivered. | The directive must be declared, not maintained in an uncommitted overlay; the defaults layer is inherited by partial overrides, so a weekday set there would silently narrow a day-less adopter declaration (TDR-0086 C-1, `negotiable: no`) | 2026-12-04 |
| DEC-6 | Adopt TDR-0086 DEC-6: a `peak-window` park carries its governing days in evidence beside the declared zone. | A park an operator cannot explain is an incident; the evidence must name the days | 2026-12-04 |
| DEC-7 | The evidence member is named `days`, renders the effective governing set in canonical `mon`…`sun` order, and renders all seven for a window with no `days` member; the member is optional on the type so a persisted record without it stays valid. | "Governing" is the effective set, not the declared literal; rendering all seven for a day-less window explains why every day parks; optionality preserves persisted records | 2026-12-04 |
| DEC-8 | The `days` list is the sole day encoding; `weekdaysOnly` is not a delivered key and is refused as an unknown key. The ticket's "either a `days` list or an explicit `weekdaysOnly` boolean" is settled in favour of `days` by TDR-0086 DEC-1 and its Alternative 1. | A boolean cannot express a weekend-only window, invites a complement boolean, and the `days: []` refusal arm needs the list anyway | 2026-12-04 |
| DEC-9 | The parser refusal field paths for a semantically invalid day list are `entries.<name>.peak.days` (provider branch, delivered `provider.chain.invalid` configuration-invalid path) and `peakWindows.windows[<index>].days` (profile branch, delivered `provider.profile.invalid` path); a non-list `days` value is refused one layer earlier by the configuration schema under `config.value.invalid` with no parser field path; no new error identity. | Matches the delivered parser prefixing — the profile-window parser's default field is `peakWindows` and the composed profile validation passes it through unprefixed — and the delivered config-invalid discipline; a field-named parser refusal is required for semantic defects and no new identity is permitted | 2026-12-04 |
| DEC-10 | The park evidence allowlist grows by one optional field (`days`), from fourteen to fifteen; announcement evidence grows from seventeen to eighteen, within the delivered 20-field bound. TDR-0086 DEC-6's "no closed set changes" is read as the park-cause, condition-kind, skip-reason, announcement-code, and error-identity vocabularies, not the bounded evidence allowlist. | DEC-6 requires the evidence to carry the days, so one bounded allowlist field must be added; the change is additive and within the published bound | 2026-12-04 |
| DEC-11 | The GH-374 documentation truth table in `tests/checks/doc-conformance.test.ts` is re-pinned to the new truth: the adopted-policy guide's policy paragraph is rewritten to weekday-only 06:00–10:00Z with the day dimension, its required phrases become the new truth, and `weekday-only peak` and `weekdays only` leave the retired-claim set because they are now true statements; no page leaves the eight-page closed set, no other retired claim is removed, the retired-claim count assertion follows the new count rather than being lowered to a bare bound or dropped, and the guard keeps firing on everything else, with a delta marker added if the guide records the change as a delta line. | A guard that pins the superseded daily policy would fail the delivered truth, and a change cannot land while its own documentation check is red. Removing pages or claims would weaken the guard, so the ruling is a current-truth update and not a loosening: the closed set, the both-directions arms and the non-vacuity assertions stay | 2026-12-04 |

**Reading of TDR-0086 C-4 (recorded so the record and this specification cannot be read as disagreeing).** TDR-0086 C-4 reads: a present list that is empty, carries an unknown token, or repeats a token is refused **naming the field** by the day-list layer, while a `days` value that is **not a list** is refused one layer earlier by the layered schema under the same configuration-invalid identity with **no promised field path**. AC-F4-4 is read against exactly that split: its non-list arm requires the refusal, the delivered configuration-invalid identity, and the absence of any partial configuration, and it does **not** require a field path, because the schema layer cannot carry one. The empty/unknown-token/repeated arms are held by AC-F4-1, AC-F4-2 and AC-F4-3, which do require the field name.

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|-----------|--------|
| Provider contracts (`packages/core/src/contracts/provider.ts`) | `ProviderPeakWindow.days`; the closed day vocabulary; the park evidence `days` member and allowlist |
| Profile contracts (`packages/core/src/contracts/provider-profile.ts`) | `ProviderProfilePeakWindow.days` |
| Provider peak module (`packages/core/src/provider/peak.ts`) | The shared pure day predicate; `evaluatePeakWindow` consumes it before the open test |
| Profile lane-watch evaluation (`packages/core/src/domain/daemon-peak-pause.ts`) | `peakWindowOpenAt` consumes the shared predicate before the open test; no composition or mode change |
| Provider descriptor parser (`packages/core/src/provider/validate.ts`) | Day-list validation and the `entries.<name>.peak.days` field path |
| Profile-window parser (`packages/core/src/provider/peak-rules.ts`) | Day-list validation, the `peakWindows.windows[i].days` path, and the day-set-aware duplicate identity |
| Configuration catalog (`packages/core/src/config/catalog.ts`) | `days` shape on `PROVIDER_PEAK` and `PROVIDER_PROFILE_PEAK_WINDOW` |
| Shipped defaults (`packages/core/src/config/defaults.ts`) | Stays day-less: no `days` member on the `zai-coding-plan` window (keeps 06:00–10:00Z and 7200-second buffer; the directive lives only in the committed policy) |
| Park evidence projection (`packages/core/src/contracts/provider.ts`; the existing merge/projection) | The additive `days` evidence member; no new projection surface |
| Committed policy (`.jaiship/config.yaml`) | Weekday day sets on both provider windows and both profile window lists; `deepseek` start corrected to 06:00Z |
| Dependency boundary matrix and fixture (`.dependency-cruiser.cjs`, `tests/boundaries`) | The declared domain→provider exception and its firing negative fixture stay correct by name |
| Fixtures and tests | Weekday/weekend, empty-list, non-UTC-civil, duplicate-identity, and adopter-compatibility arms; boundary suite |
| Changeset (`.changeset/gh-382-peak-window-day-scope-minor.md`) | Minor release entry under TDR-0083 |
| System spec pages the truth table pins (delivery phase) | `feature-provider-engine.md` (whose shipped-default sentence states the day-less default), `feature-provider-profiles.md`, `feature-peak-pausing.md`; and `doc/spec/features/feature-config-layer.md`, whose `peak` shape rows gain the optional `days` member (closed tokens, absent means all seven, no catalog default) and whose shipped-default statement states the day-less default (no `days` member on the shipped window); written in one commit with the re-pinned truth table |
| System spec pages the truth table does not pin (documentation phase, `@doc-syncer`) | `feature-dispatch-engine.md`, whose park descriptions that quote window facts gain the day dimension; `doc/spec/features/feature-resident-daemon.md`, whose peak-window watch paragraph's open-window rule gains the day gate and the skip-to-next-window rule |
| Glossary (`doc/overview/glossary.md`; documentation phase, `@doc-syncer`) | The peak-window rows gain the day dimension: day scope, governing day set, civil weekday of the declared zone, and normalised day set |
| Adopted-policy guide (`doc/guides/provider-conditions-and-parks.md`; delivery phase) | The admission-pause paragraph rewritten to weekday-only 06:00–10:00Z with the day dimension, the declared-cost paragraph restated, and the fourteen- and seventeen-field allowlist counts re-pinned to the delivered counts; written in one commit with the re-pinned truth table |
| Documentation truth table (`tests/checks/doc-conformance.test.ts`) | Re-pinned by the delivery phase to the new truth in one commit with the pages it pins: the GH-374 phrase rows re-pinned, the two now-true claims leaving the retired set, and the retired-claim count assertion re-pinned to the new count; the closed page set, the remaining retired claims, and every other control stay; the documentation phase verifies the conformance suite and every pinning suite stay green without further edits |

## 17. ACCEPTANCE CRITERIA

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F1-1 | **Given** a provider window whose `days` list names the evaluation day's civil weekday and whose local second-of-day lies inside the effective interval, **when** the window is evaluated, **then** it parks `peak-window` with the named expiry. | F-1, F-2 |
| AC-F1-2 | **Given** the same window and instant but a civil weekday outside the declared set, **when** the window is evaluated, **then** the result is clear and no park, expiry, or window end is produced. | F-1, F-2 |
| AC-F1-3 | **Given** a window with no `days` member, **when** it is evaluated on each of the seven civil weekdays inside its effective interval, **then** it parks on every day. | F-1, F-6 |
| AC-F1-4 | **Given** a `days` list declared in non-canonical order (for example `["fri","mon","wed"]`), **when** the window parks and its evidence is read, **then** the rendered day set is in canonical `mon`…`sun` order (`["mon","wed","fri"]`). | F-1, F-3 |
| AC-F2-1 | **Given** a window declared in a non-UTC zone and an instant whose local civil date differs from its UTC date, **when** the window is evaluated on both sides of the declared-zone midnight boundary, **then** the day verdict follows the declared zone's civil weekday, not the UTC weekday. | F-2 |
| AC-F2-2 | **Given** the same window declaration and instant, **when** `evaluatePeakWindow` and `peakWindowOpenAt` evaluate it, **then** both reach the same day verdict through the shared predicate. | F-2, F-3, NFR-8 |
| AC-F2-3 | **Given** a window whose day set excludes the local civil weekday but whose local second-of-day lies inside the effective interval, **when** `evaluatePeakWindow` runs, **then** it returns clear and produces no park or expiry; **and given** a profile whose only declared window has that day set and that local second-of-day, **when** `peakWindowOpenAt` runs, **then** it returns `open: false` with an empty window end because no declared window is open. | F-2 |
| AC-F2-4 | **Given** a fixed instant and injected zone facts, **when** the day test is evaluated twice in separate processes on hosts with different host zones and environments, **then** the verdict, park, and evidence are identical and the suite observes no ambient clock, environment, or host zone read. | F-2, NFR-1, NFR-2 |
| AC-F3-1 | **Given** a `peak-window` park produced by a weekday-qualified window, **when** the park is read through `provider parks list`, **then** the evidence carries the declared zone and the governing day set in canonical order. | F-3 |
| AC-F3-2 | **Given** a `peak-window` park produced by a window with no `days` member, **when** the evidence is read, **then** it renders all seven days in canonical order. | F-3, DEC-7 |
| AC-F3-3 | **Given** a chain park whose conditions include one or more `peak-window` conditions, **when** the merged park evidence is read, **then** its `days` member equals the governing day set of the first contributing `peak-window` condition in the delivered condition order, that set is one of the contributing day sets, the value is identical across repeated merges of the same park, and the evidence stays within the 20-field / 1024-byte bound. | F-3, NFR-2, NFR-5 |
| AC-F4-1 | **Given** a provider-entry window declaring `days: []`, **when** configuration validation runs, **then** it refuses with the delivered configuration-invalid path naming `entries.<name>.peak.days` and no partial configuration escapes. | F-4 |
| AC-F4-2 | **Given** a per-profile window declaring `days: []`, **when** configuration validation runs, **then** it refuses with the delivered configuration-invalid path naming `peakWindows.windows[<index>].days`. | F-4 |
| AC-F4-3 | **Given** a `days` list containing an unknown token (for example `"monday"`) or a repeated token (for example `["mon","mon"]`), **when** validation runs, **then** it refuses naming the field for the shape that declares it. | F-4 |
| AC-F4-4 | **Given** a `days` value that is not a list (for example a string), **when** validation runs, **then** it is refused with the delivered configuration-invalid identity and no partial configuration escapes; **and given** a `weekdaysOnly` key on a window, **when** validation runs, **then** it is refused as an unknown key. | F-4, DEC-8 |
| AC-F5-1 | **Given** the committed `.jaiship/config.yaml`, **when** each committed provider window is read in that window's own declared zone, **then** each window's bounds equal 06:00–10:00 local (`startSecondsOfDay` 21600, `endSecondsOfDay` 36000), each declares a weekday day set, and no committed provider-entry window declares a start earlier than 06:00 in its own declared zone. | F-5 |
| AC-F5-2 | **Given** the committed policy and a weekday 07:00Z instant, **when** `provider resolve` evaluates the default chain, **then** the chain parks `peak-window` (no provider is selected). | F-5 |
| AC-F5-3 | **Given** the committed policy and a Saturday 07:00Z or Sunday 07:00Z instant, **when** `provider resolve` evaluates the default chain, **then** it selects the first eligible provider, and the subscription rail `zai-coding-plan` is selected. | F-5, F-1 |
| AC-F5-4 | **Given** the committed `.jaiship/config.yaml`, **when** both profile `peakWindows` window lists are inspected, **then** every declared window carries a weekday day set. | F-5 |
| AC-F5-5 | **Given** a fresh installation using the shipped default with no committed policy override, **when** the default `zai-coding-plan` peak window is inspected, **then** it declares no `days` member and keeps its 06:00–10:00Z bounds and 7200-second buffer, so a fresh installation parks every day exactly as delivered. | F-5 |
| AC-F5-6 | **Given** a fixture that pins the two committed provider windows against the owner directive, **when** the fixture runs, **then** both windows' bounds equal 06:00–10:00 in their own declared zone and both day sets equal `mon`…`fri`, so the corrected `deepseek` start is the directive's start. | F-5 |
| AC-F5-7 | **Given** the change is merged and the operator-local `.jaiship/config.local.yaml` overlay is retired as the §18 merge step, **when** `provider resolve` runs on a Sunday, **then** it selects the subscription rail from the committed policy alone. | F-5 |
| AC-F6-1 | **Given** a configuration in which no window declares `days`, **when** it is validated and its windows are evaluated across all seven days, **then** it validates unchanged and every window parks on every governed day inside its bounds; **and given** an adopter document that overrides only the shipped `zai-coding-plan` window's hours, **when** it is resolved through the real layered configuration and evaluated on a Saturday inside those hours, **then** the resolved window is day-less and the Saturday is parked, because no layer in that chain declares `days`. | F-6, NFR-3 |
| AC-F6-2 | **Given** a day-qualified window that parks, **when** the park is compared with the delivered semantics, **then** the effective interval is `[max(0, start − buffer), end)`, the expiry is produced by the named expiry derivation, and the cause, condition kind, and announcement code are `peak-window`, `peak-window`, and `provider.peak.parked`. | F-6 |
| AC-F6-3 | **Given** a provider-entry `peak` window and a profile `peakWindows` window, **when** admission and the lane watch run, **then** the provider-entry window still gates only admission/chain resolution and the profile window still drives the lane watch; the rule-source split is unchanged. | F-6, NFR-6 |
| AC-F7-1 | **Given** two profile windows with the same `startSecondsOfDay:endSecondsOfDay` span and disjoint day sets, **when** the profile validates, **then** both windows are accepted and neither is refused as a duplicate. | F-7 |
| AC-F7-2 | **Given** two profile windows with the same span and the same normalised day set, **when** the profile validates, **then** the second is refused with the existing ambiguity reason naming the window. | F-7 |
| AC-F7-3 | **Given** one profile window with `days` absent and another with the same span and an explicit all-seven day set, **when** the profile validates, **then** they are treated as the same rule and the duplicate is refused; **and given** the same day set declared in a different token order, **then** the normalised comparison still refuses. | F-7, DEC-7 |

**Acceptance trace.**

| Ticket acceptance criterion | Spec acceptance criteria |
|---|---|
| Weekday 07:00Z with the corrected policy parks; Saturday/Sunday 07:00Z resolve to the first eligible provider | AC-F5-2, AC-F5-3, AC-F1-1, AC-F1-2 |
| `days: []` refuses with a field-named validation error | AC-F4-1, AC-F4-2 |
| A non-UTC zone tests the civil weekday at the boundary | AC-F2-1 |
| Existing configs without a day qualifier keep validating and keep parking daily | AC-F6-1, AC-F1-3 |
| The operator-local workaround is removed on merge, and `provider resolve` on a Sunday selects the subscription rail | AC-F5-7, AC-F5-3 |
| The committed peak windows match the directive exactly, and a fixture pins the two windows | AC-F5-1, AC-F5-6 |
| The profile-eligibility rule is decided and pinned | DEC-4, §5.2 (no code change) |

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- One pull request against `main-tools`, carrying the contract members, the shared predicate, both consumers, both parsers, the catalog and shipped default, the evidence field, the committed policy, the boundary fixture, the tests, the changeset, and the delivery-phase documentation write with its re-pinned documentation truth table. The lifecycle's documentation phase (`system_spec_update`, `@doc-syncer`) then reconciles only the pages the table does not pin and verifies the conformance suite and every pinning suite stay green without further edits.
- Delivery order: the contract members, the closed day vocabulary, the decision record and the changeset (TDR-0083 makes the changeset a precondition of the first gate run and of every `packages/**` edit), then the shared predicate with both consumers and, in the same step, the dependency boundary matrix with its firing negative fixture (RSK-7 ties the fixture to the step that imports the helper), then both parsers and the catalog shapes, then the park evidence projection and its allowlist, then the committed policy, the shipped default and the pins that state them, then the remaining cross-cutting tests, then the delivery-phase documentation write that re-pins the documentation truth table and changes the pages it pins in one commit; the lifecycle's documentation phase (`system_spec_update`, `@doc-syncer`) then reconciles only the pages the table does not pin and verifies the conformance suite and every pinning suite stay green without further edits.
- **Merge-step operator obligation:** the operator retires the local `.jaiship/config.local.yaml` overlay (its zero-length `deepseek` window) on merge, so the committed policy is the sole source of the directive. The testable part is AC-F5-3 (a Sunday resolves from the committed policy alone); the overlay retirement is an operator act, not a committed-tree change.
- The changeset `.changeset/gh-382-peak-window-day-scope-minor.md` declares the minor release under TDR-0083; no `package.json` version or lockfile is hand-edited.
- No feature flag, state migration, backfill, or operator action is required for a host with no day qualifier; such a host keeps its delivered daily behaviour.
- Quality-gate evidence is captured with the workspace's approved temporary root so build and test scratch never leaves the lane.

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

None. No persisted schema, park record, announcement record, or stored document requires migration. The `days` evidence member is optional, so an existing `provider.park` record without it remains valid and reads as no recorded day set. There is no seed data and no backfill; the committed policy and the shipped default are configuration values, not persisted state.

## 20. PRIVACY / COMPLIANCE REVIEW

- No personal data, account figure, credential value, raw vendor body, or endpoint body is introduced.
- The day set is derived routing data (a weekday index), carries no user data, and enters only the bounded park evidence.
- No telemetry leaves the host; no new third-party processor, consent, retention, or residency obligation is created.
- The evidence field is bounded and structural; it cannot carry free text or a secret.

## 21. SECURITY REVIEW HIGHLIGHTS

- **No new I/O edge.** The day predicate reads only the injected zone facts; it adds no network, filesystem, environment, or credential access. The secret boundary is unchanged.
- **No new identity.** The failure reuses the delivered configuration-invalid path with a field name at the parser, or the delivered configuration-invalid identity at the schema layer for a non-list value; no new error identity, exit code, or announcement code is added, so no consuming surface gains an unclassified value.
- **Fail-closed validation.** An unusable day declaration is refused: a value that is not a list at the configuration schema layer under the delivered configuration-invalid identity, and a semantically invalid list by field at the parser. No empty or unknown day set is coerced into a permissive window.
- **Bounded evidence.** The evidence field adds at most seven three-letter tokens and stays within the published 20-field / 1024-byte bound.
- **Vocabulary.** No identifier coined by this change contains "project" (ODR-0006/ODR-0007).
- **Boundary integrity.** The domain→provider exception stays enumerated in the dependency matrix with a firing negative fixture, so the edge remains closed except by name.

## 22. MAINTENANCE & OPERATIONS IMPACT

- An operator reading `provider parks list` now sees the governing days, so a weekend non-park and a weekday park are both explainable without reading configuration.
- The committed policy states the directive directly; the operator-local overlay is retired on merge, removing an uncommitted per-host correction.
- A future third window shape inherits the obligation to carry the day dimension and consume the shared predicate; the one-predicate rule keeps the rails from drifting.
- The recurring risk is calendar arithmetic: the boundary fixture and the anchor/non-UTC tests are the tripwire for an off-by-one in the weekday derivation.
- **Documentation write and reconciliation, page by page.** Every page listed in this item states the day-less window or the daily policy today and is stale by omission once the day dimension exists. The delivery phase writes the pages the truth table pins, in one commit with the re-pinned table:
  - `feature-provider-engine.md` — the `peak` config rows, the shipped-default sentence (day-less, no `days` member), the evaluation paragraph, and the day test and evidence.
  - `feature-provider-profiles.md` — the per-profile window rule data and the duplicate identity.
  - `feature-peak-pausing.md` — the window rule data and the duplicate/grace interaction.
  - `doc/spec/features/feature-config-layer.md` — the `peak` window shape rows gain the optional `days` member over the closed tokens with absence meaning all seven and no catalog default, and the shipped-default statement states the day-less default — the UTC 06:00–10:00 window with its 7200-second buffer and no `days` member — beside the new optional `days` member.
  - `doc/00-index.md` (conditional) — a page of the closed eight-page set, so it lands in the same commit as the re-pinned table when a row summarising a reconciled page gains the day scope; the GH-350 phrase the parks-guide row is required to state stays verbatim, and the page states no retired claim.
  The lifecycle's documentation phase (`system_spec_update`, `@doc-syncer`) reconciles only the pages the table does not pin, and verifies the conformance suite and every pinning suite stay green without further edits:
  - `feature-dispatch-engine.md` — the park descriptions that quote window facts.
  - `doc/spec/features/feature-resident-daemon.md` — the peak-window watch paragraph's open-window rule gains the day gate and the skip-to-next-window rule, so the page states the day dimension beside the declared zone and buffer.
  - `doc/overview/glossary.md` — the peak-window rows gain the day dimension and define the same four terms the specification's glossary uses: **day scope** (the optional `days` list, absent meaning all seven), **governing day set** (the effective set on which a window can park), **civil weekday** (the weekday of the declared zone's civil date, derived from the local epoch second), and **normalised day set** (the declared set in canonical `mon`…`sun` order, absent normalised to all seven, the duplicate-identity basis). The definitions are worded to match §23 and the terms the test plan's cases assert against; no term is defined twice with two meanings.
  - `doc/spec/nonfunctional.md` (conditional) — edited only if its Provider row gains the day-test probe-budget clause of NFR-7 (at most one added offset probe, zero added transition lookups).
- **Documentation truth (the material obligation).** `tests/checks/doc-conformance.test.ts` pins the GH-374 truth table, whose closed page set is the three guides, the provider-profiles page, `doc/00-index.md`, the provider-engine page, the peak-pausing page, and the configuration-layer page (E-14). For the adopted-policy guide it *requires* the phrases describing a daily 01:00–10:00Z admission pause and the buffered-plus-paid union window, and it lists `weekday-only peak` and `weekdays only` among the retired claims the eight pages must not state. This change makes both halves false (E-14, E-15), so the delivery phase re-pins that table to the new truth in the same commit as the pages it pins: the guide's policy paragraph is rewritten to weekday-only 06:00–10:00Z with the day dimension, the table's required phrases become the new truth, and `weekday-only peak` and `weekdays only` leave the retired set because they are now true statements. No page leaves the closed set, no other retired claim is removed, the stale-phrase and non-vacuity controls stay, and the guard keeps firing on everything else; if the guide records the change as a delta line, a delta marker is added so a line recording the change never trips the stale arm. The lifecycle's documentation phase (`system_spec_update`, `@doc-syncer`) then reconciles only the pages the table does not pin and verifies the conformance suite and every pinning suite stay green without further edits, so the table and the pages it pins still change in one commit (NFR-10). The delivered non-vacuity assertion on the retired-claim count (`toBeGreaterThanOrEqual(12)`) is re-pinned to the new count — ten of the delivered twelve claims remain — rather than lowered to a bare bound or dropped, so the assertion still proves the list is populated. **This is a current-truth update and not a loosening of the check**: the check keeps its closed set, its both-directions arms and its non-vacuity assertions, and those assertions still prove it fails when a retired claim is injected or a required phrase is removed (NFR-10, DEC-11).
- `doc/guides/provider-conditions-and-parks.md` is this repository's adopted-policy statement and must agree with the committed configuration: its admission-pause paragraph states weekdays-only 06:00–10:00Z with the day dimension instead of the daily 01:00–10:00Z pause and the paused weekends, and its declared-cost paragraph is restated against the corrected windows. The page stays `redistributable`.
- No runbook, alert, or on-call change is required; the surface is configuration evaluation, a read-only park listing, and the documentation the reconciliation touches.

## 23. GLOSSARY

| Term | Definition |
|------|------------|
| Day scope | The optional `days` list on a declared peak window, over the closed tokens `mon`…`sun`; absent means all seven days |
| Governing day set | The effective set of civil weekdays on which a window can park: the declared set, or all seven when `days` is absent |
| Civil weekday | The weekday of the declared zone's civil date for an instant, derived from the local epoch second |
| Local epoch second | `floor(instantMs/1000)` plus the declared zone's offset in effect at that instant |
| Civil day number | `floor(localEpochSecond/86400)`; 1970-01-01 is day number 0 and a Thursday |
| Shared day predicate | The one pure function both `evaluatePeakWindow` and `peakWindowOpenAt` consume |
| Provider-entry window | The `peak` member of a provider descriptor; gates admission and chain resolution |
| Profile window | A `ProviderProfilePeakWindow` inside a profile's `peakWindows`; drives the lane watch |
| Normalised day set | The declared day set in canonical `mon`…`sun` order, with absent normalised to all seven; the duplicate-identity comparison basis |
| Duplicate identity | Equal `start:end` span and equal normalised day set; refused with the existing ambiguity reason |
| Additive | A new optional member that removes, renames, or retypes nothing and leaves existing consumers valid |
| Effective interval | The delivered half-open `[max(0, start − buffer), end)` in local seconds of day |

## 24. APPENDICES

### Appendix A: Civil-weekday derivation truth table

Let `D` be the civil day number for the declared zone and the evaluation instant.

| `D mod 7` | Weekday (1970-01-01 anchor) |
|---|---|
| 0 | Thursday |
| 1 | Friday |
| 2 | Saturday |
| 3 | Sunday |
| 4 | Monday |
| 5 | Tuesday |
| 6 | Wednesday |

With the closed token order `mon`=0, `tue`=1, `wed`=2, `thu`=3, `fri`=4, `sat`=5, `sun`=6, the index is `((D + 3) mod 7 + 7) mod 7`; for `D = 0` the index is 3 (Thursday), as the table shows.

### Appendix B: Duplicate-window identity truth table

| Span | Normalised day set | Verdict |
|---|---|---|
| equal | equal (including absent versus explicit all-seven) | refused with the existing ambiguity reason |
| equal | disjoint | accepted; two distinct rules |
| equal | overlapping but not equal | accepted; two distinct rules |
| different | any | accepted; the delivered rule compares spans only when they are equal |

The comparison is order-insensitive: a day set declared as `["fri","mon"]` normalises to `["mon","fri"]`.

### Appendix C: Day-test decision order

For `evaluatePeakWindow`, which evaluates one window: (1) resolve the declared zone facts; (2) compute the local epoch second and the civil weekday; (3) if the weekday is outside the governing set, return clear with no park and no expiry; (4) otherwise apply the buffer-inclusive open test; (5) if open, derive the window end through the one named expiry derivation. A non-governed day never reaches step 4 or step 5.

For `peakWindowOpenAt`, which scans a profile's declared windows in declared order, steps 1–5 run per window and a non-governed window is **skipped, never returned**: (3′) if the weekday is outside *this* window's governing set, skip this window and continue with the next declared window; (4′) otherwise apply the buffer-inclusive open test, and continue the scan when the window is not open. The scan returns `open: false` with no window end only after every declared window has been skipped or found closed. A single non-governed window therefore never ends the scan on its own.

**Worked example — the pairing F-7 legitimises.** A profile declares window A `{mon..fri, 06:00–10:00Z, buffer 0}` first and window B `{sat,sun, 06:00–10:00Z, buffer 0}` second. At Saturday 07:00Z, window A is skipped because its day set does not govern Saturday and the scan continues; window B governs and is open, so `peakWindowOpenAt` returns `open: true` at B's window end and the watch parks the lane for the weekend window. At Monday 07:00Z, window A governs and is open and the scan stops at A. At Saturday 11:00Z, A is skipped and B governs but is closed by the clock, so the scan returns `open: false` with no window end.

### Appendix D: Documents read to author this specification

- The GH-382 ticket body (required behaviour and acceptance criteria) and the owner comments that extend the scope to the committed bounds and the eligibility rule, and amend the vocabulary.
- TDR-0086 (DEC-1..DEC-6) and TDR-0077 (rule-source split).
- The delivered contracts, provider peak module, domain lane-watch evaluation, both parsers, the catalog, the shipped defaults, the park evidence allowlist, the committed policy, the dependency matrix, and the boundary fixture.
- The provider-engine, provider-profiles, peak-pausing, dispatch-engine, and configuration-layer feature pages, the glossary, and the adopted-policy guide, including the delivered GH-374 documentation truth table that pins them.
- The change-spec template and the delivered GH-419 and GH-337 specifications for form.

### Appendix E: Definition of Done

The change is done when every bullet below is true and evidenced.

1. Both window shapes accept an optional `days` list over the closed tokens, with absence meaning all seven; a window with no day qualifier validates unchanged and keeps parking daily. [F-1, F-6, AC-F1-3, AC-F6-1]
2. The day test is one shared pure predicate consumed by `evaluatePeakWindow` and `peakWindowOpenAt`, evaluated before the open test, with the declared zone's civil weekday derived from the injected offset and no `Intl`, clock, or host zone read. [F-2, AC-F2-1..AC-F2-4, NFR-1, NFR-2, NFR-8]
3. A `peak-window` park carries the effective governing day set in canonical order, all seven when absent, within the evidence bound. [F-3, AC-F3-1..AC-F3-3, NFR-5]
4. A day list that is semantically invalid (empty, a non-string element, an unknown token, or a repeated token) is refused by field on both shapes under the delivered configuration-invalid path; a non-list `days` value is refused at the configuration schema layer under the delivered configuration-invalid identity; `weekdaysOnly` is refused as an unknown key. [F-4, AC-F4-1..AC-F4-4, NFR-4]
5. The committed policy declares 06:00–10:00 local in each provider window's own declared zone (both `UTC` today) with weekday day sets, corrects the `deepseek` start to 06:00, and declares weekday day sets on both profile window lists; the shipped default stays day-less (no `days` member, 06:00–10:00Z bounds, 7200-second buffer), so a fresh installation and any partial override of that window resolve day-lessly. [F-5, AC-F5-1, AC-F5-4..AC-F5-6, AC-F6-1]
6. Weekday 07:00Z parks and Saturday/Sunday 07:00Z resolve to the subscription rail; a Sunday resolves from the committed policy alone after the overlay is retired. [F-5, AC-F5-2, AC-F5-3, AC-F5-7]
7. The profile duplicate identity compares the normalised day set with the span: disjoint-day-set same-span windows are accepted, equal-set duplicates are refused, and absent versus explicit all-seven is refused. [F-7, AC-F7-1..AC-F7-3]
8. The evaluation semantics, cause, condition kind, announcement code, expiry derivation, admission gate, and rule-source split are unchanged. [F-6, AC-F6-2, AC-F6-3, NFR-6]
9. The dependency boundary exception names the `provider/peak.ts` file and the boundary negative fixture still proves the edge is closed except by name. [§7.1, RSK-7]
10. The profile-eligibility rule is recorded as pinned unchanged and no code changes it. [DEC-4, §5.2]
11. The changeset is present at `minor`; the delivery phase writes the pages the truth table pins (the provider-engine, provider-profiles, and peak-pausing pages, the configuration-layer page, and the adopted-policy guide) in one commit with the re-pinned table, and the lifecycle's documentation phase reconciles the pages it does not pin (the dispatch-engine page, the resident-daemon page and the glossary) and verifies the conformance suite and every pinning suite stay green without further edits. [§7.1, §22]
12. The documentation truth table is re-pinned by the delivery phase in the same commit as the pages it pins: the guide's required phrases state the new truth, `weekday-only peak` and `weekdays only` no longer appear as retired claims, the closed page set is still the same eight pages, no other retired claim or control is removed, the retired-claim count assertion follows the new count, and the check still fails by name when a remaining retired claim is injected or a required phrase is removed. [§7.1, §22, NFR-10, DEC-11]
13. `pnpm check` passes and the supplementary commit-range gate reports `PASS` or `SKIP`; an unresolved `ERROR` is never recorded as a pass.

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-12-04 | `@spec-writer` | Initial specification for GH-382; cites TDR-0086 DEC-1..DEC-6, settles the evidence field and absent rendering (DEC-7), the sole day encoding (DEC-8), the failure paths (DEC-9), and the evidence-allowlist growth (DEC-10); adds the two-consumer requirement and the day-set-aware duplicate identity |
| 1.1 | 2026-12-04 | `@spec-writer` | Revision after the `specification` phase reopened for the test-plan author's four findings. Split the refusal path by layer (F-4, DM-5, DM-7, NFR-4, AC-F4-4, Flow 3): a non-list `days` value is refused by the delivered configuration schema under the delivered configuration-invalid identity, while semantic defects in a list are named by the parser. Restated NFR-7 as a delta over the delivered probe budget. Rewrote AC-F5-1 (with F-5 and DM-6) to compare each committed window's bounds in its own declared zone, noting both declare `UTC` today. Fixed DM-4 (with F-3 and AC-F3-3) to the first-contributing `peak-window` condition for merged chain evidence. Closed the four findings in §14. No id was renumbered or added. |
| 1.2 | 2026-12-04 | `@spec-writer` | Revision after the `specification` phase reopened for the plan-time findings S-1..S-3. **S-1:** §22 now names the two omitted documentation surfaces with what changes in each — `doc/spec/features/feature-config-layer.md` (the `peak` shape rows and the shipped-default statement gain the day dimension) and `doc/overview/glossary.md` (day scope, governing day set, civil weekday and normalised day set, worded as §23 and the test plan's cases use them); both also enter §7.1 and §16. **S-2:** the PM ruling is recorded as G-7, DEC-11 and NFR-10 with the §22 obligation and the §7.1/§16 scope: the GH-374 truth table is re-pinned to the new truth (weekdays-only 06:00–10:00Z guide paragraph, new required phrases, `weekday-only peak` and `weekdays only` leaving the retired set, a delta marker if a delta line is recorded), with no page leaving the eight-page closed set, no other retired claim removed and the guard still firing, the retired-claim count assertion following the new count rather than being dropped — stated as a current-truth update, not a loosening. `tests/checks/doc-conformance.test.ts` and `doc/guides/provider-conditions-and-parks.md` added to §7.1, §16 and the §22 reconciliation list; §2.1 gains E-14..E-16 and §2.2 and §3 the documentation gap. **S-3:** §18's delivery order now places the changeset with the first contracts step (TDR-0083) and the boundary matrix and fixture with the predicate step (RSK-7). §14 records all three as closed; Appendix D and Appendix E item 11/12 follow. **No acceptance criterion was added or removed: the count stays 28** (documentation truth is held by G-7, NFR-10, DEC-11, §7.1, §16, §22 and Appendix E, matching how the previous documentation obligations were held). No existing id was renumbered. |
| 1.3 | 2026-12-05 | `@spec-writer` | Correction of the re-pin author. `@doc-syncer` cannot modify source code and its allowed write set is documentation-only, so it cannot author the re-pinned `tests/checks/doc-conformance.test.ts`. The **delivery phase** now re-pins the documentation truth table and the pages it pins in one commit; the lifecycle's documentation phase (`system_spec_update`, `@doc-syncer`) reconciles only the pages the table does not pin (`feature-dispatch-engine.md`, `doc/overview/glossary.md`) and verifies the conformance suite and every pinning suite stay green without further edits. §7.1, §16, §18, §22, Appendix E items 11–12 and the validation checklist follow this split. **NFR-10 is unchanged in meaning**: the table and the pages it pins still change in one commit — only the author changes. No acceptance criterion was added, removed, or renumbered: the count stays 28 and no id is renumbered. |
| 1.4 | 2026-12-05 | `@spec-writer` | Revision after the Definition-of-Ready gate's iteration 1 (`readiness-review/readiness-iter-1.md`). **RR1-01:** the per-profile refusal path is corrected to the delivered `peakWindows.windows[<index>].days` wherever it appears (F-4, Flow 3, DM-7, DEC-9, §16, AC-F4-2), with DM-7 carrying the one statement of how the profile is identified in that failure. **RR1-02:** a non-governed window is **skipped** rather than ending the scan, so the scan continues to the next declared window and only an exhausted scan reads not-open (F-2, Flow 2, Appendix C, with the weekday-then-weekend pair as a worked example); AC-F2-3 is scoped to a profile whose only declared window is non-governed, so its verdict stays accurate under the continue rule. **RR1-05:** §12's composition assumption is corrected — `packages/core/src/app/dispatch.ts` composes `observeDispatchPeak`, as `doc/spec/features/feature-dispatch-engine.md` states, and this change adds no composition. **RR1-06:** §15 records the reading of TDR-0086 C-4 that AC-F4-4 applies (the non-list arm requires the refusal and the delivered identity, not a promised field path). **RR1-08:** NFR-7 attributes the three-probe/three-lookup budget to `peakWindowEndInstantMs` and states that a full evaluation's total is not capped at three. **RR1-09:** F-7 states declared-order first-open evaluation and limits "separate episodes" to windows that do not overlap in time; `doc/00-index.md` and `doc/spec/nonfunctional.md` join the conditional documentation lists in §7.1 and §22. No acceptance criterion was added, removed, or renumbered: the count stays 28 and no id is renumbered. |
| 1.5 | 2026-12-05 | `@spec-writer` | Revision after the Definition-of-Ready gate's iteration 2 (`readiness-review/readiness-iter-2.md`). **RR2-04:** DM-7's false clause is corrected — the composed profile failure carries only `code`, `detail`, and an optional `field`; on the peak-window path the `field` is the window path `peakWindows.windows[<index>].days` and the profile name is not part of it, so a test may assert the path and must not assert a name the failure does not carry. **RR2-07:** `doc/spec/features/feature-resident-daemon.md` (the peak-window watch paragraph, which states the open-window rule with no day dimension) joins the documentation phase's residual (`@doc-syncer`) in §7.1, §16 and the §22 page-by-page list, with its open rule gaining the day gate and the skip-to-next-window rule; Appendix E item 11 follows. **RR2-12 (nit):** Appendix C's worked example now reads that window B governs Saturday and is closed by the clock, consistent with F-7. No acceptance criterion was added, removed, or renumbered: the count stays 28 and no id is renumbered. |
| 1.6 | 2026-12-05 | `@spec-writer` | Revision after the delivery review iteration 1 (`code-review/review-iter-1.yaml`, finding F-1) and the PM ruling. The shipped default in `packages/core/src/config/defaults.ts` stays **day-less**; the directive is stated only in the committed `.jaiship/config.yaml`. **F-5/DM-6/AC-F5-5** are inverted: they now require the shipped `zai-coding-plan` window to declare no `days` member and keep its 06:00–10:00Z bounds and 7200-second buffer, so a fresh installation behaves exactly as delivered — because the defaults layer is the base of every resolution and a weekday set there would be inherited by any partial override, silently turning a day-less declaration into a weekday-only window (TDR-0086 C-1, `negotiable: no`; NFR-3; §8.5; AC-F6-1). **§8.5 and AC-F6-1** gain the layered-resolution arm: an adopter document that overrides only the shipped window's hours, resolved through the real layered configuration, must evaluate day-lessly (a Saturday inside the hours is parked), because no layer in that chain declares `days`. **§7.1/§16/§22** now state the day-less default on `feature-provider-engine.md`'s shipped-default sentence and `feature-config-layer.md`'s shipped-default statement, both kept in the delivery-phase write list. DEC-5, G-6, §1, the KPI table, Appendix E item 5 and the validation checklist follow. No acceptance criterion was added, removed, or renumbered: the count stays 28 and no id is renumbered. |

---

## AUTHORING GUIDELINES

This specification was authored from the GH-382 ticket body and its owner comments, from the authoritative TDR-0086 (DEC-1..DEC-6), from the change record `chg-GH-382-pm-notes.yaml`, and from the delivered code and system spec named in the current-state evidence. The ticket's "either a `days` list or a `weekdaysOnly` boolean" is settled in favour of the `days` list by TDR-0086 DEC-1 and its Alternative 1; the specification records that settlement as DEC-8 rather than re-litigating it. The profile-eligibility rule is recorded as pinned unchanged (DEC-4 and §5.2) and is explicitly not a code change.

Three points the ticket and TDR-0086 do not settle are made visible as decisions rather than silent choices: the evidence field name and the absent rendering (DEC-7), the failure field paths (DEC-9), and the reading of DEC-6's "no closed set changes" against the bounded evidence allowlist (DEC-10). The two-evaluation-site requirement and the day-set-aware duplicate identity are stated as first-class requirements (F-2, F-7) because a single-site day test would leave the lane rail daily and a span-only duplicate rule would refuse a legitimate weekday/weekend split.

No implementation steps, commit instructions, or code-level tasks are included. The document states contracts, behaviour, evidence, and acceptance only, so the test plan and delivery plan can be derived deterministically.

The documentation obligations are stated as scope (§7.1), affected components (§16) and maintenance obligations (§22), with one measured requirement (NFR-10) and one ruling (DEC-11), rather than as acceptance criteria, because the documentation surface already has an automated guard of its own: the delivered documentation truth table fails the build when a page drifts. That keeps the acceptance-criteria set at the delivery behaviour it describes and keeps the documentation obligation where the repository already enforces it.

## VALIDATION CHECKLIST

- [x] `change.ref` matches the provided `workItemRef` (`GH-382`)
- [x] `owners` has at least one entry
- [x] `status` is "Proposed"
- [x] `change.milestone` is the tracker milestone title verbatim and equals the pm-notes value (`M4: Jaiship-native delivery`)
- [x] All sections present in order (1-25 plus guidelines and checklist)
- [x] ID prefixes consistent and unique (`F-`, `AC-`, `NFR-`, `RSK-`, `DEC-`, `DM-`)
- [x] 28 acceptance criteria; every one references at least one `F-` or `NFR-` ID and uses Given/When/Then
- [x] Every `F-1`..`F-7` is referenced by at least one acceptance criterion
- [x] NFRs include measurable values
- [x] Risks include Impact and Probability, a mitigation, and a residual risk
- [x] No implementation steps or commit instructions
- [x] The delivery-phase write and the documentation-phase reconciliation targets are named, split by the pages the truth table pins and the pages it does not pin
- [x] The profile-eligibility rule is cited to TDR-0086 DEC-3 and explicitly not a code change
- [x] Front matter validates per the front-matter rules, carries `version: "1.6"`, and §25 records the revision
- [x] The four test-plan findings are closed in §14 rather than left open
- [x] The three plan-time findings S-1..S-3 are closed in §14, and §22 names the configuration-layer page, the glossary, the adopted-policy guide and the documentation truth table with what changes in each
- [x] The GH-374 truth-table re-pin is stated as a current-truth update (G-7, DEC-11, NFR-10) that keeps the eight-page closed set, every other retired claim and every control, with the retired-claim count assertion re-pinned to the new count
- [x] §18's delivery order places the changeset before the first `packages/**` edit (TDR-0083) and the boundary fixture with the predicate step (RSK-7)
- [x] The spec type name `ProviderProfilePeakWindow` is used, and both evaluation consumers are named
