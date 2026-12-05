---
id: chg-GH-382-test-plan
version: "1.5"
status: Proposed
created: "2026-12-04T22:10:00Z"
last_updated: "2026-12-05T20:10:00Z"
owners: ["engineering"]
service: "delivery-os provider policy: peak-window day scope, the declared-zone civil-weekday test, peak park evidence, and the committed provider policy"
labels: [change, m4, provider, peak-window, config, directive, test-plan]
version_impact: minor
summary: >-
  Verification map for GH-382: the optional `days` day scope on both declared
  peak-window shapes with absence meaning all seven days; one shared pure day
  predicate over the injected zone offset that derives the declared zone's
  civil weekday by arithmetic (no `Intl`, no ambient clock, no host zone data)
  and is consumed by `evaluatePeakWindow` and by `peakWindowOpenAt` before the
  buffer-inclusive open test; the effective
  governing day set in `peak-window` park evidence rendered in canonical
  `mon`..`sun` order, all seven for a day-less window, and fixed to the first
  contributing `peak-window` condition in the delivered condition order for a
  merged chain park, inside the delivered 20-field / 1024-byte bound; the
  lane watch skipping a window whose day set does not govern and continuing to
  the next, so a same-hours weekday/weekend pair still pauses a weekend lane;
  exactly three sanctioned exports (`PROVIDER_PEAK_DAYS`, `peakDayGoverns`,
  `parsePeakDays`) with no fourth and no private copy of the day-list rule; the
  fail-closed refusal split by layer (a non-list `days` refused by the layered
  configuration schema under the delivered configuration-invalid identity
  without a promised field path; a semantically invalid list refused by the
  parser naming the field) on both shapes under the delivered
  configuration-invalid identities, with the profile duplicate-window identity
  extended to span plus normalised day set; the committed policy corrected to the
  owner directive (each provider window 06:00-10:00 in its own declared zone,
  both `UTC` today, with a weekday set) while the shipped default stays day-less,
  so a fresh installation keeps the delivered daily window and no adopter's
  day-less declaration inherits a weekday restriction; the re-pinned GH-374
  documentation truth table, so the
  guide pages stop requiring the daily admission window and the now-true
  weekday-only claims leave the retired-claim set without weakening the guard;
  and the
  profile-eligibility rule proven unchanged. All 28 acceptance criteria are
  covered by at least one named case, and every case names the criterion or
  requirement it proves. Everything is hermetic: injected instant, injected
  zone facts, no live network, no credential read, no real sleep, no host `TZ`
  dependence in the verdict, and the plan's one child process is a literal-environment
  `Bun.spawnSync` of a committed probe.
links:
  change_spec: ./chg-GH-382-spec.md          # authoritative: revision 1.5 on disk, with revision 1.6 in revision for the F-1 ruling (the shipped default stays day-less). Read at the delivered commit: F-1..F-7, DEC-1..DEC-11, NFR-1..NFR-10, DM-1..DM-8, RSK-1..RSK-10, G-1..G-7, 28 ACs (AC-F1-1..AC-F7-3), §10 observability, §14 (the findings closed at 1.1, 1.2 and 1.4), §17 acceptance trace and trace table, §18 merge-step operator obligation, §22 documentation truth (G-7, DEC-11, NFR-10; the delivery re-pin and the documentation-phase residual), Appendix A weekday truth table, Appendix B duplicate truth table, Appendix C decision order (the continue rule), §25 document history
  implementation_plan: ./chg-GH-382-plan.yaml   # phase-4 artifact; read at the revision current at the delivered commit. No plan version is hardcoded here, and this plan asserts no phase boundary
  testing_strategy: ../../../../.ai/rules/testing-strategy.md
  typescript_rules: ../../../../.ai/rules/typescript.md
  decision_record: ../../../../doc/decisions/TDR-0086-peak-window-day-scope-and-zone-civil-weekday.md
  rule_source_record: ../../../../doc/decisions/TDR-0077-dispatch-owned-window-watch.md
  release_gate_record: ../../../../doc/decisions/TDR-0083-release-gate-docs-only-boundary-by-changed-paths.md
---

# Test Plan - M4-S21: Peak windows must express the weekday-only directive (M4)

## 1. Scope and Objectives

This plan protects one behaviour and six guarantees around it. The behaviour is that **a declared peak window states the days it governs, and is evaluated on the declared zone's civil weekday** — so the owner directive "no model delivery on weekdays 06:00-10:00Z; weekends are not restricted" is statable in the committed policy and a weekend resolves and dispatches normally on every rail (spec §1, F-1, F-2). The guarantees are:

1. **The two rails cannot drift.** One pure predicate in `packages/core/src/provider/peak.ts` is consumed by `evaluatePeakWindow` (admission and chain resolution) and by `peakWindowOpenAt` (the lane watch), and it runs **before** the buffer-inclusive open test at both sites (F-2, DEC-3, NFR-8, spec Appendix C). A day test in one site only would leave weekend lanes paused, which is the more expensive of the two failures (RSK-6).
2. **The calendar is the declared zone's, not UTC's.** The weekday is arithmetic over the injected `ProviderZoneFacts` offset: local epoch second, civil day number, weekday index from the `mon`..`sun` closed order with 1970-01-01 anchored Thursday (F-2, DEC-2, spec Appendix A, RSK-2). A UTC-day test silently mis-gates every non-UTC declaration.
3. **Absence preserves every adopter's meaning.** `days` is optional, absent means all seven, no required key is added, nothing is retyped, and a day-less window keeps its delivered daily behaviour and expiry (F-1, F-6, NFR-3, RSK-10).
4. **An unusable day list is refused, split by layer.** A `days` value that is not a list is refused by the delivered layered configuration schema under the delivered configuration-invalid identity, with no field path required or promised for that arm; a value that *is* a list but is semantically invalid (empty, non-string element, unknown token, repeated token) reaches the parser, which refuses it naming the field. No silently empty window escapes from either layer (F-4, DM-5, DM-7, NFR-4, RSK-3).
5. **A park explains its days.** `peak-window` evidence carries the effective governing day set beside the declared zone, in canonical order, all seven for a day-less window, inside the 20-field / 1024-byte bound; a merged chain park carries the governing set of the first contributing `peak-window` condition in the delivered condition order, with no union and no recomputation (F-3, DM-4, NFR-2, NFR-5, RSK-4).
6. **The declaration matches the directive, and the cost gate stays sound.** The **committed policy** states 06:00-10:00 local on weekdays, read in each window's own declared zone (both `UTC` today, so 06:00-10:00Z exactly); the **shipped default stays day-less** so a fresh installation keeps the delivered daily window and no adopter's day-less declaration inherits a weekday restriction (PM ruling at review iteration 1, spec v1.6). The `deepseek` start is corrected, the profile-eligibility rule is proven unchanged, and the profile duplicate identity distinguishes a legitimate weekday/weekend split from a genuine duplicate (F-5, F-6, F-7, DEC-4, DEC-5, RSK-5, RSK-8, NFR-3, spec §5.2).

The highest-integrity risks this plan is built to falsify are: an off-by-one weekday anchor or floor division (RSK-1); a UTC weekday read (RSK-2); an empty list coerced into a permissive or empty window (RSK-3); an evidence field that breaks the bounded allowlist or the announcement goldens (RSK-4); a lane rail left daily because the day test landed in one site only (RSK-6); a boundary exception that stops proving the edge (RSK-7); and a duplicate identity that over- or under-refuses (RSK-8).

**Coverage statement.** All **28** acceptance criteria (`AC-F1-1`..`AC-F7-3`) are covered by at least one named case and **no AC is uncovered** (§3.1). The plan carries **39** cases in six blocks, every one naming at least one AC, NFR or explicitly declared derived requirement (§3.1, §5.1). No case is a TODO. `NFR-10` (documentation-truth integrity, added by spec revision 1.2 without an acceptance criterion) is carried by `TC-WDAY-039`, which is the plan's only case with no AC link. **One boundary is declared rather than tested:** `AC-F5-7`'s operator-local `.jaiship/config.local.yaml` overlay retirement is an operator merge act (spec §18, NG-5), not a committed-tree change and not automatable; the testable half is `AC-F5-3`'s committed-policy-alone reading, and `TC-WDAY-030` proves a Sunday resolve with no overlay present in the checkout (`§1.2`, `§8.2`). That operator-act boundary is unaffected by the revision-1.1 closure of the wording findings (§8.3).

### 1.1 In Scope

- The optional `days` member on `ProviderPeakWindow` and `ProviderProfilePeakWindow`, its closed token set, its canonical rendering, and its absence semantics (`TC-WDAY-001`..`TC-WDAY-004`, `TC-WDAY-031`, `TC-WDAY-033`; AC-F1-1..AC-F1-4, AC-F6-1; DM-1, DM-2, DM-5).
- The shared pure day predicate, the civil-weekday derivation, its ordering before the open test, its both-site consumption, and its purity (`TC-WDAY-005`..`TC-WDAY-010`, `TC-WDAY-035`, `TC-WDAY-036`; AC-F2-1..AC-F2-4; DM-3; NFR-1, NFR-2, NFR-7, NFR-8).
- The `peak-window` evidence `days` member: canonical order, all-seven rendering, the first-contributing-condition rule and determinism in merged chain-park evidence, the optionality that keeps a persisted record valid, and the bounds (`TC-WDAY-011`..`TC-WDAY-013`; AC-F3-1..AC-F3-3; DM-4; NFR-2, NFR-5).
- Fail-closed refusal of `days: []`, unknown token, repeated token and a non-string element, split by layer: a non-list `days` refused at the configuration schema layer with no field path, a semantically invalid list refused by the parser naming the field, and the `weekdaysOnly` unknown-key arm, on both shapes (`TC-WDAY-014`..`TC-WDAY-020`; AC-F4-1..AC-F4-4; DM-5, DM-7; NFR-4).
- The committed policy corrected to the directive, the shipped default deliberately left day-less, and the directive fixture pinning the two committed provider windows' bounds in their own declared zones (`TC-WDAY-017`, `TC-WDAY-025`..`TC-WDAY-029`; AC-F5-1, AC-F5-2, AC-F5-4..AC-F5-6; DM-6; F-1 ruling).
- A weekend/weekday resolve under the committed policy from the committed policy alone (`TC-WDAY-028`..`TC-WDAY-030`; AC-F5-2, AC-F5-3, AC-F5-7).
- The duplicate-window identity over span plus normalised day set, including absent-versus-explicit-all-seven and order-insensitivity (`TC-WDAY-021`..`TC-WDAY-023`; AC-F7-1..AC-F7-3; DM-8).
- Unchanged semantics on a day-qualified park (interval, named expiry, cause, condition kind, announcement code) and the unchanged rule-source split (`TC-WDAY-024`, `TC-WDAY-032`; AC-F6-2, AC-F6-3).
- The dependency boundary exception and its firing negative fixture, kept correct by name after the new helper is imported by the domain site (`TC-WDAY-036`; spec §7.1, §21; RSK-7).
- The release-gate obligation this change owes under TDR-0083: the changeset present and classified (`TC-WDAY-038`).
- Hermeticity, determinism, additive compatibility, and evidence bounds as first-class checks rather than incidental properties (`TC-WDAY-008`, `TC-WDAY-031`, `TC-WDAY-033`..`TC-WDAY-035`).

### 1.2 Out of Scope & Known Gaps

- [OUT] **Any live network, credential, provider, or host read.** No case resolves a real credential, calls a provider endpoint, or reads an operator home directory. Every quota transport, credential port, clock and zone source is injected (`§6`, `§8.2`).
- [OUT] **Any real clock, real sleep, or host `TZ` dependence in a verdict.** Time arrives as an instant; zone facts arrive through the injected port. The one place `TZ` appears is the two child processes of `TC-WDAY-008`, where differing `TZ`/`LANG`/`LC_ALL` must produce *identical* output, which is the opposite of a dependence (`§6`, `§8.2`).
- [OUT] **The operator-local overlay retirement.** NG-5 and spec §18 make `.jaiship/config.local.yaml` retirement an operator merge act. No case writes, deletes, or asserts that file. `TC-WDAY-030` proves the committed-policy-alone resolve that makes the retirement safe (`§8.2`).
- [OUT] **A cross-zone numeric comparison for the committed bounds.** AC-F5-1 at revision 1.1 compares each window's bounds in that window's own declared zone, which is the field's own local-second-of-day semantics, so no cross-zone comparison is made or asserted (`TC-WDAY-025`). Both committed windows declare `UTC`, and the case asserts that, so 06:00-10:00 local is also 06:00-10:00Z today.
- [OUT] **Cross-midnight windows, month days, holiday calendars, date ranges, per-window exceptions, or any calendar wider than a weekly day set** (NG-2, spec §7.3). The day test reads one civil date; a crossing window is a distinct future decision.
- [OUT] **A `weekdaysOnly` boolean as a delivered alternative.** It is asserted only as a *refused* unknown key (`TC-WDAY-016`, `TC-WDAY-020`; DEC-8, NG-7).
- [OUT] **Any change to profile eligibility, seat substitution, or the all-providers rule.** `TC-WDAY-037` asserts the rule is unchanged as a negative control; no case asserts a relaxation (DEC-4, spec §5.2, NG-1).
- [OUT] **Any new error identity, park cause, condition kind, skip reason, announcement code, exit code, record kind, or schema identifier.** `TC-WDAY-034` asserts the closed sets unchanged instead (NG-3, NFR-6).
- [OUT] **The lifecycle core and every `.opencode/**` prompt** (NG-6, RSK-9). No case touches `packages/core/src/domain/change*` or the phase/commit/lint/verify families.
- [OUT] **A distinct park-evidence rendering surface for days.** The delivered `provider parks list` projection carries the set; no new render surface is asserted (spec §7.3, DM-4).
- [OUT] **Diff-shaped assertions in permanent suites.** No case asserts "only these files changed" or compares against a moving base; those belong to review and the pre-PR gate (`.ai/rules/testing-strategy.md` §"Invariant-test authoring").
- [GAP-T1 — phase ownership belongs to the plan] `chg-GH-382-plan.yaml` owns phase boundaries, per-phase test obligations and commit granularity. This plan declares **what** must be proven, not **when**. Three ordering constraints from the spec are cross-referenced where they bite: the changeset precedes the first gate run (`TC-WDAY-038`); the truth-table re-pin and the pages it pins land in the **delivery** commit, while the pages the table does not pin (the dispatch-engine page, the resident-daemon page, and the glossary, plus the conditional nonfunctional row) are the `system_spec_update` residual owned by `@doc-syncer` at plan phase 8, which also verifies every pinning suite stays green without further edits (`TC-WDAY-039`, spec §22, NFR-10); and the phase-7/8 documentation reconciliation follows the settled declarations.
- [GAP-T2 — no `tests/unit` or `tests/contract` layer exists] The layers present are `tests/{behaviour,boundaries,checks,conformance,fixtures,gate,golden,structure,types}`. Pure-function cases are hosted in `tests/behaviour/**`, which is where the delivered provider suites already place direct calls to `evaluatePeakWindow` and `peakWindowEndInstantMs` (`tests/behaviour/provider-peak-window.test.ts`, `provider-peak-zone.test.ts`). No case names a directory this checkout does not have.
- [GAP-T3 — delivery-bound names] Module paths and seam names beyond the entry points named in §2 and §4 are delivery-bound. Behaviours, identities, the closed token set, the canonical order, the two field paths, the 20-field / 1024-byte bound and the 06:00-10:00 local bounds (06:00-10:00Z today) are **not**. A case whose seam cannot be resolved **fails naming the missing seam**; it never skips and never falls back to an ambient read.
- [GAP-T4 — the spec's own wording gaps are routed, not silently absorbed] Four places where the specification as written could not be tested literally were recorded as `F-1`..`F-4` in §8.3 at plan revision 1.0; all four were closed by specification revision 1.1, and §8.3 keeps the record with the ruling that closed each one. No case widens the scope to make a gap disappear.

## 2. References

| Reference | Role in this plan |
|---|---|
| [`chg-GH-382-spec.md`](./chg-GH-382-spec.md) (revision 1.5 on disk; revision 1.6 in revision for the F-1 ruling) | Binding source: **F-1..F-7**, **G-1..G-7**, **28 ACs** (`AC-F1-1`..`AC-F7-3`), **DEC-1..DEC-11**, **NFR-1..NFR-10**, **DM-1..DM-8**, **RSK-1..RSK-10**, §6 flows (Flow 3 carries the layer-split refusal), §10 observability, §14 (the test-plan findings closed at 1.1, the plan-time findings at 1.2, and the DoR-iteration-1 findings at 1.4), §17 acceptance trace and trace table, §18 merge-step operator obligation, §22 (the documentation truth: the **delivery** re-pin of the table and the pages it pins, and the `system_spec_update` residual for the pages it does not pin), Appendix A (weekday truth table), Appendix B (duplicate identity truth table), Appendix C (decision order, including the continue rule for a non-governed window), §25 document history. |
| [`chg-GH-382-plan.yaml`](./chg-GH-382-plan.yaml) | Phase ownership and per-phase test obligations; owned there, not asserted here (`GAP-T1`). This plan owns *what* must be proven, not *when*. |
| [`.ai/rules/testing-strategy.md`](../../../../.ai/rules/testing-strategy.md) | Layer and module mapping, `bun:test` under `tests/<layer>/**/*.test.ts`, fixtures never named `*.test.ts`, permanent suites assert the current tree or HEAD, the aggregate `pnpm check` battery, and "a rule without a failing fixture is a gap". |
| [`.ai/rules/typescript.md`](../../../../.ai/rules/typescript.md) | Injected clock/environment, pure domain, data-only contracts, injected fakes over `mock.module`, deterministic tests, boundary violations fixed rather than loosened (§4, §5, §9). |
| [`TDR-0086`](../../../decisions/TDR-0086-peak-window-day-scope-and-zone-civil-weekday.md) | The pinned day contract (**DEC-1**: `days` list, absent = every day, closed tokens, fail-closed), the pure declared-zone civil weekday (**DEC-2**), unchanged eligibility (**DEC-3**), both shapes (**DEC-4**), the committed policy and shipped default (**DEC-5**), and the park evidence (**DEC-6**). `C-1`..`C-6` are the acceptance basis the cases assert against. |
| [`TDR-0077`](../../../decisions/TDR-0077-dispatch-owned-window-watch.md) | The rule-source split this change must not disturb: provider-entry `peak` windows gate admission only; profile `peakWindows` drive the lane watch (`TC-WDAY-024`, `TC-WDAY-028`, `TC-WDAY-032`). |
| [`TDR-0083`](../../../decisions/TDR-0083-release-gate-docs-only-boundary-by-changed-paths.md) | The release gate: a change that edits `packages/**` owes a changeset (`TC-WDAY-038`). |
| [`peak.ts`](../../../../packages/core/src/provider/peak.ts) | The delivered module the day predicate joins: `evaluatePeakWindow` (149-181), `peakWindowEndInstantMs` (122-147), `peakWindowOpenSeconds`/`peakWindowEndSeconds`, `localSecondsOfDay`, `utcSecondsOfDay`, `bindZoneFacts`, `UTC_ZONE_FACTS`. Held pure by the boundary and ambient gates. |
| [`daemon-peak-pause.ts`](../../../../packages/core/src/domain/daemon-peak-pause.ts) | The second consumer: `peakWindowOpenAt` (102-140) reads the declared zone's local second-of-day and the buffer-inclusive bounds directly; `decidePeakStops` (151-) is the composed lane-watch decision `TC-WDAY-024` exercises. The declared domain->provider import (34-40) is the one the boundary case guards. |
| [`validate.ts`](../../../../packages/core/src/provider/validate.ts) (`parsePeak`) and [`peak-rules.ts`](../../../../packages/core/src/provider/peak-rules.ts) (`parseProfilePeakWindow`, `parseProfilePeakWindows`) | The two parsers that gain the day-list semantics and the field paths (`entries.<name>.peak.days` on the provider branch; `peakWindows.windows[<i>].days` on the profile branch, because `parseProfilePeakWindows` defaults its field prefix to `peakWindows`; the failure does not name the profile, a pre-existing diagnostic gap this change does not touch), and the `seenSpans` duplicate set that becomes span-plus-normalised-day-set (peak-rules 146-187). |
| [`catalog.ts`](../../../../packages/core/src/config/catalog.ts) (`PROVIDER_PEAK`, `PROVIDER_PROFILE_PEAK_WINDOW`) and [`schema.ts`](../../../../packages/core/src/config/schema.ts) | The catalog shapes that gain an optional `days` array-of-string with no default, and the trusted schema's `additionalProperties: false`, typed items and `invalidKey` classifier: the delivered unknown-key discipline and the layer that refuses a non-list `days` under `config.value.invalid` before any parser runs (`TC-WDAY-016`, `TC-WDAY-020`, `TC-WDAY-033`; DM-5, DM-7, NFR-4). |
| [`defaults.ts`](../../../../packages/core/src/config/defaults.ts) and [`.jaiship/config.yaml`](../../../../.jaiship/config.yaml) | The committed policy corrected to the directive; the shipped default deliberately **unchanged and day-less**, because the defaults layer is the base of every resolution (`TC-WDAY-017`, `TC-WDAY-031` arms 5-6, `TC-WDAY-025`..`TC-WDAY-029`; DM-6; F-1). |
| [`provider.ts` contracts](../../../../packages/core/src/contracts/provider.ts) | `ProviderPeakWindow` (199-204), `ProviderParkEvidence` (296-311), `PARK_EVIDENCE_FIELDS` (14) and `ANNOUNCEMENT_EVIDENCE_FIELDS` (17), `PROVIDER_EVIDENCE_MAX_FIELDS = 20`, `PROVIDER_EVIDENCE_MAX_BYTES = 1024` (`TC-WDAY-011`..`TC-WDAY-013`, `TC-WDAY-033`). |
| [`.dependency-cruiser.cjs`](../../../../.dependency-cruiser.cjs) `tier-domain-not-provider`, [`tests/boundaries/fixture-registry.json`](../../../../tests/boundaries/fixture-registry.json), [`tests/boundaries/fixtures/cases.ts`](../../../../tests/boundaries/fixtures/cases.ts), [`tests/boundaries/boundaries.test.ts`](../../../../tests/boundaries/boundaries.test.ts) | The file-level `pathNot` exception that admits only `provider/peak.ts` and `provider/peak.js`, its firing negative fixture (`tier-domain-provider`), its clean control (`tier-domain-provider-peak-boundary`), and the rule-shape and real-import assertions homed in `boundaries.test.ts`; `TC-WDAY-036` keeps all four honest. |
| Delivered suites this plan **extends**, never duplicates | `tests/behaviour/provider-peak-window.test.ts` (boundary matrix, MAX combination), `tests/behaviour/provider-peak-zone.test.ts` (zone-aware windows, the counting zone port), `tests/behaviour/provider-parks.test.ts` (park shape and the 14-field allowlist), `tests/behaviour/provider-chain-resolution.test.ts` (shipped defaults and peak validation), `tests/behaviour/provider-profile-config.test.ts` (typed profile model), `tests/behaviour/provider-profile-selection.test.ts` (eligibility), `tests/behaviour/provider-policy-adoption.test.ts` (composed policy replay over a scratch checkout), `tests/behaviour/daemon-peak-window-park.test.ts` (lane-watch parking), `tests/structure/provider-peak-rules-schema.test.ts` (rules schema and duplicate refusal), `tests/structure/provider-policy-adoption-reference.test.ts` (the committed policy pin), `tests/structure/provider-contract.test.ts`, `tests/checks/peak-pause-hermetic.test.ts`, `tests/checks/provider-hermetic.test.ts`, `tests/checks/provider-evidence-bounds.test.ts`, `tests/boundaries/**`, `tests/structure/changeset-additivity.test.ts`. |
| Fixtures reused | [`tests/fixtures/provider/zone-port.ts`](../../../../tests/fixtures/provider/zone-port.ts) (`createCountingZonePort`, `UTC_FACTS`, `BERLIN_STEPS`, `SYDNEY_STEPS`, `TOKYO_STEPS`), `tests/fixtures/provider/evidence/park-allowlist.json`, `tests/fixtures/provider/config/*`, `tests/fixtures/provider/profile/selection/fixtures.ts`, `tests/fixtures/state/harness.ts`. |
| Format precedents | [`chg-GH-337-test-plan.md`](../2026-12-04--GH-337--gitlab-code-host-adapter/chg-GH-337-test-plan.md) (verification-map framing, AC-to-case and case-to-AC matrices, declared gaps) and [`chg-GH-413-test-plan.md`](../../2026-11/2026-11-26--GH-413--peak-pausing-dispatch-lane/chg-GH-413-test-plan.md) (the peak-pausing suite, hermetic fixture vocabulary, derived-scenario declaration). |

## 3. Coverage Overview

### 3.1 Functional Coverage (F-#, AC-#)

All **28** acceptance criteria map to at least one named case. **No AC is uncovered.**

| AC | Criterion (condensed) | TC(s) | Status |
|---|---|---|---|
| AC-F1-1 | A window whose `days` names the evaluation day's civil weekday and whose local second-of-day is inside the effective interval parks `peak-window` with the named expiry | TC-WDAY-001 | Covered |
| AC-F1-2 | The same window and instant on a non-governed civil weekday is clear, with no park, expiry, or window end | TC-WDAY-002 | Covered |
| AC-F1-3 | A window with no `days` member parks on each of the seven civil weekdays inside its interval | TC-WDAY-003, TC-WDAY-031 | Covered |
| AC-F1-4 | A `days` list declared out of order (`["fri","mon","wed"]`) renders as `["mon","wed","fri"]` in the evidence | TC-WDAY-004, TC-WDAY-011 | Covered |
| AC-F2-1 | A non-UTC window at an instant whose local civil date differs from its UTC date follows the declared zone's civil weekday on both sides of the declared-zone midnight | TC-WDAY-005 | Covered |
| AC-F2-2 | The same declaration and instant reach the same day verdict through `evaluatePeakWindow` and `peakWindowOpenAt` via the shared predicate | TC-WDAY-006 | Covered |
| AC-F2-3 | A window whose day set excludes the civil weekday but whose local second-of-day is inside the interval: `evaluatePeakWindow` clear with no park/expiry, and `peakWindowOpenAt` `open: false` with an empty window end **for a profile whose only declared window is non-governed** (spec 1.4 scoping; a later declared window is skipped-and-continued instead) | TC-WDAY-007, TC-WDAY-024 | Covered |
| AC-F2-4 | A fixed instant and injected zone facts evaluated twice in separate processes under different host zones and environments give identical verdict, park and evidence, with no ambient clock, environment, or host zone read | TC-WDAY-008, TC-WDAY-035 | Covered |
| AC-F3-1 | A weekday-qualified `peak-window` park, **persisted and read back**, and read through the rendered `parks list --json`, carries the declared zone and the governing day set in canonical order | TC-WDAY-011, TC-WDAY-004 | Covered |
| AC-F3-2 | A day-less window's park evidence renders all seven days in canonical order | TC-WDAY-012 | Covered |
| AC-F3-3 | A chain park whose conditions include one or more `peak-window` conditions carries the governing day set of the **first contributing `peak-window` condition in the delivered condition order**, that set is one of the contributing day sets, the value is identical across repeated merges, and the evidence stays inside the 20-field / 1024-byte bound | TC-WDAY-013 | Covered |
| AC-F4-1 | A provider-entry `days: []` is refused under the configuration-invalid path naming `entries.<name>.peak.days`, with no partial configuration escaping | TC-WDAY-014 | Covered |
| AC-F4-2 | A per-profile `days: []` is refused naming `peakWindows.windows[<index>].days` (the delivered prefix; the profile name is not in the field path) | TC-WDAY-018 | Covered |
| AC-F4-3 | An unknown token (`"monday"`) and a repeated token (`["mon","mon"]`) are refused naming the field for the shape that declares it | TC-WDAY-015, TC-WDAY-019 | Covered |
| AC-F4-4 | A `days` value that is not a list is refused with the delivered configuration-invalid identity and no partial configuration escapes (no field path required for this arm); a `weekdaysOnly` key is refused as an unknown key | TC-WDAY-016, TC-WDAY-020 | Covered |
| AC-F5-1 | Read in each committed provider window's own declared zone: every window's bounds equal 06:00-10:00 local (`21600`/`36000`), every window declares a weekday day set, and no committed provider-entry window declares a start earlier than 06:00 in its own declared zone | TC-WDAY-025, TC-WDAY-028 | Covered |
| AC-F5-2 | Committed policy at a weekday 07:00Z instant: the default chain parks `peak-window`, no provider is selected, and the nomination refuses with the delivered multi-blocker eligibility string | TC-WDAY-028 | Covered |
| AC-F5-3 | Committed policy at a Saturday or Sunday 07:00Z instant: the first eligible provider is selected, and the subscription rail `zai-coding-plan` is selected | TC-WDAY-029, TC-WDAY-030 | Covered |
| AC-F5-4 | Every window in both committed profile `peakWindows` lists carries a weekday day set | TC-WDAY-027 | Covered |
| AC-F5-5 | A fresh installation's default `zai-coding-plan` window carries the 06:00-10:00Z bounds and the 7200-second buffer and **no `days` member**: the shipped default stays day-less and the directive lives only in the committed document (PM ruling at review iteration 1; spec v1.6 re-pins this AC) | TC-WDAY-017 | Covered |
| AC-F5-6 | A fixture pinning the two committed provider windows against the directive: both windows' bounds equal 06:00-10:00 **in their own declared zone** and both day sets equal `mon`..`fri` | TC-WDAY-026 | Covered |
| AC-F5-7 | After merge, with the operator overlay retired, a Sunday resolve selects the subscription rail from the committed policy alone | TC-WDAY-030 | Covered in part (operator act declared; `§1.2`, `§8.2`; wording finding F-3 closed at spec 1.1) |
| AC-F6-1 | A configuration in which no window declares `days` validates unchanged and every window parks on every day inside its bounds, **including through real layered resolution over the shipped defaults** (an adopter document that overrides only the shipped window's hours stays day-less) | TC-WDAY-031, TC-WDAY-003 | Covered |
| AC-F6-2 | A day-qualified park's interval is `[max(0, start - buffer), end)`, its expiry is the named derivation, and cause/kind/code are `peak-window`/`peak-window`/`provider.peak.parked` | TC-WDAY-032 | Covered |
| AC-F6-3 | The provider-entry window still gates only admission/chain resolution and the profile window still drives the lane watch; the rule-source split is unchanged | TC-WDAY-024, TC-WDAY-028 | Covered |
| AC-F7-1 | Two profile windows with the same span and disjoint day sets are both accepted, neither refused as a duplicate | TC-WDAY-021 | Covered |
| AC-F7-2 | Two profile windows with the same span and the same normalised day set: the second is refused with the existing ambiguity reason naming the window | TC-WDAY-022 | Covered |
| AC-F7-3 | Absent `days` versus an explicit all-seven set at the same span is the same rule and is refused; a different token order still normalises and refuses | TC-WDAY-023 | Covered |

**Capability traceability.** F-1 -> TC-WDAY-001/002/003/004/031; F-2 -> TC-WDAY-005/006/007/008/009; F-3 -> TC-WDAY-011/012/013; F-4 -> TC-WDAY-014..020; F-5 -> TC-WDAY-025/026/027/028/029/030; F-6 -> TC-WDAY-003/024/031/032/037; F-7 -> TC-WDAY-021/022/023.

**Derived scenarios (not acceptance criteria).** These prove requirements that carry no AC id, and are declared here so no case is mistaken for AC coverage:

- `TC-WDAY-009` — the day gate runs before the open test, from F-2 ("Both consumers evaluate the day test **before** the buffer-inclusive open test"), Appendix C ("A non-governed day never reaches step 4 or step 5"), and NFR-7 (probe budget).
- `TC-WDAY-010` — the 1970-01-01 Thursday anchor and the `((D + 3) mod 7 + 7) mod 7` index, from Appendix A and RSK-1.
- `TC-WDAY-012` (second arm) — a persisted park record without `days` remains valid and is not back-filled, from F-3, §8.5 "Persisted records", and DM-4's optionality.
- `TC-WDAY-021` (third and fourth arms) — overlapping-but-unequal day sets and different spans validate, from F-7 and Appendix B rows 3 and 4.
- `TC-WDAY-033`, `TC-WDAY-034` — the additive contract shape, the catalog declaration with no default, the one-member allowlist growth, the 20/1024 bound, the unchanged closed vocabularies, and the exactly-three-symbol export growth (`PROVIDER_PEAK_DAYS` in the contracts tier and both JSON inventories; `peakDayGoverns` and `parsePeakDays` in `provider/peak.ts`, its allowance row and the provider barrel) with each pin asserted on the module it actually scans, from DM-1..DM-5 and NFR-5/NFR-6 (RR1-03, RR2-03).
- `TC-WDAY-035` — purity and hermeticity, from NFR-1, NFR-2 and NFR-9.
- `TC-WDAY-036` — the boundary exception stays enumerated with a firing fixture, from spec §7.1, §21 and RSK-7.
- `TC-WDAY-037` — profile eligibility is unchanged, from DEC-4, spec §5.2 and NG-1. A negative control, not a delivery.
- `TC-WDAY-038` — the changeset this change owes, from spec §7.1, §18 and TDR-0083.
- `TC-WDAY-039` — the GH-374 documentation truth table is re-pinned to the corrected policy without weakening its guard, from spec **G-7**, **DEC-11**, **NFR-10** and §22. The spec holds the documentation truth through those three normative items and adds no acceptance criterion for it, so the case is declared here as a requirement-backed obligation with no AC id (added at revision 1.2 because it had no home; §5.2).

**Re-pinned delivered arms (intended behaviour change, not deletions).**

- `TC-POL-CFG-009` (in `tests/structure/provider-policy-adoption-reference.test.ts`) is re-pinned by `TC-WDAY-025` step 7: the daily nine-instant table becomes weekday-only with weekend-open instants, and the `01:00–10:00` union arms become retired assertions.
- `TC-POL-NOM-002` (in `tests/behaviour/provider-policy-adoption.test.ts`) is re-pinned by `TC-WDAY-028` step 5: weekday 02:00Z now resolves, weekday 05:00Z refuses the mixed profile while the paid profile is eligible.

**Case-to-AC direction.** Every case names at least one id in its **Related IDs** line. No case is an orphan, and no case asserts a requirement the spec does not carry.

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

No REST/HTTP endpoint, event, message, announcement code, record kind, or schema identifier is added (spec §8.1, §8.2; NG-3). Coverage below is the data model plus the two surfaces through which the change is observed.

| Interface element | TC ID(s) | Notes |
|---|---|---|
| DM-1 `ProviderPeakWindow.days` | TC-WDAY-001, TC-WDAY-014, TC-WDAY-015, TC-WDAY-016, TC-WDAY-033 | Additive optional list over the closed seven tokens; absent means all seven; non-empty, closed-set-only, repetition-free; no catalog default. |
| DM-2 `ProviderProfilePeakWindow.days` | TC-WDAY-018, TC-WDAY-019, TC-WDAY-020, TC-WDAY-033 | The same member and semantics on the per-profile shape. |
| DM-3 shared predicate and civil-weekday derivation | TC-WDAY-005, TC-WDAY-006, TC-WDAY-007, TC-WDAY-009, TC-WDAY-010, TC-WDAY-036 | One pure function: local epoch second, civil day number, weekday index, set membership; consumed before the open test at both sites; no `Intl`, clock, host zone, filesystem, network or environment access. |
| DM-4 `peak-window` park evidence `days` | TC-WDAY-011, TC-WDAY-012, TC-WDAY-013, TC-WDAY-033 | Optional member, canonical order, all seven for a day-less window; in a merged chain park it is the governing set of the first contributing `peak-window` condition in the delivered condition order, never a union or a recomputation; rides the existing condition-evidence merge and the `provider parks list` projection; allowlist 14 -> 15 and announcement 17 -> 18 within 20/1024. |
| DM-5 catalog shapes | TC-WDAY-016, TC-WDAY-020, TC-WDAY-033 | `PROVIDER_PEAK.days` and `PROVIDER_PROFILE_PEAK_WINDOW.days` are optional `array` of `string` with no default; because the catalog types the member, a non-list value is refused by the layered schema under `config.value.invalid` before any parser runs and without a parser field path; a list with a non-string element is refused by the schema on the composed typed path and named by the parser where the standalone parser is the entry; unknown keys stay refused. |
| DM-6 committed policy and shipped default | TC-WDAY-017, TC-WDAY-025, TC-WDAY-026, TC-WDAY-027, TC-WDAY-029, TC-WDAY-031 | Each committed provider window 06:00-10:00 local in its own declared zone (both `UTC` today), with a weekday set; both profile window lists weekday-qualified; the **shipped default stays day-less** with its bounds and buffer, so the directive is stated only in the committed document; zone, buffers, multipliers, quotas, budgets and seats unchanged. |
| DM-7 validation failure paths | TC-WDAY-014, TC-WDAY-015, TC-WDAY-016, TC-WDAY-018, TC-WDAY-019, TC-WDAY-020 | Semantic defects in a day list: `entries.<name>.peak.days` under `provider.chain.invalid`; `peakWindows.windows[<i>].days` under `provider.profile.invalid` (the delivered prefix; the failure does not name the profile, a pre-existing diagnostic gap this change does not touch). A non-list `days` value is refused one layer earlier by the configuration schema under `config.value.invalid` with the layer identity and no parser field path. Duplicate windows keep the existing ambiguity reason; no new identity. |
| DM-8 duplicate-window identity | TC-WDAY-021, TC-WDAY-022, TC-WDAY-023 | Equal span + equal normalised set refused; equal span + different set accepted; order-insensitive; absent normalised to all seven. |
| `provider parks list` projection (existing surface) | TC-WDAY-011, TC-WDAY-012, TC-WDAY-013 | Read through `readProviderParkViews` / `providerParksProjection` and the delivered `parks list --json` arm; no new projection or render surface. |
| `provider resolve` decision facts (existing surface) | TC-WDAY-028, TC-WDAY-029, TC-WDAY-030 | Parked chain park, skipped entry reason `peak-window`, and the selected provider; unchanged identities. |
| `peakWindowOpenAt` decision fact (existing surface) | TC-WDAY-006, TC-WDAY-007, TC-WDAY-024 | `open`, `windowEnd`, `unknownZone` unchanged in shape; the day gate only adds a path to `open: false, windowEnd: ""`. |

### 3.3 Non-Functional Coverage (NFR-#)

| NFR | Requirement (short) | TC ID(s) | Coverage mode |
|---|---|---|---|
| NFR-1 | Purity of the day predicate: 0 `Intl`, ambient clock, environment, filesystem, network, or host timezone-database accesses; the only zone input is the injected `ProviderZoneFacts` | TC-WDAY-008, TC-WDAY-035 | Child-process `TZ`/`LANG`/`LC_ALL` matrix plus a source scan over `peak.ts` and a targeted ban on `new Date(ms).getUTCDay()`-class reads that the ambient-globals gate does not itself cover. |
| NFR-2 | Determinism: identical verdict, park, expiry and evidence for the same instant, zone facts and declaration across repeated runs; no map-order dependence; a merged chain park's `days` equals the first contributing `peak-window` condition deterministically | TC-WDAY-008, TC-WDAY-009, TC-WDAY-013 | Paired runs with identically seeded fakes; canonical day-set ordering asserted as a value, not a set; merged evidence compared byte for byte between runs and across a swapped chain order. |
| NFR-3 | Additive compatibility: 0 required keys added, 0 keys retyped or removed, 100% of day-less configurations validate and keep their delivered behaviour — **including through the layered defaults merge**, so a day-less declaration of the shipped entry stays daily | TC-WDAY-031, TC-WDAY-033, TC-WDAY-017 | Adopter-shaped configuration validated and evaluated on all seven days, once standalone and once through `resolveConfig` over `PRODUCTION_DEFAULTS` with an hours-only overlay; the default pin proves the shipped window carries no `days`; the contract member-set assertion proves only optional members were added. |
| NFR-4 | Fail-closed validation: 100% of day lists that reach a parser and are empty, carry a non-string element, carry an unknown token, or repeat a token are refused naming the field; a non-list `days` value is refused at the configuration schema layer under the delivered configuration-invalid identity; 0 silently empty windows | TC-WDAY-014, TC-WDAY-015, TC-WDAY-016, TC-WDAY-018, TC-WDAY-019, TC-WDAY-020 | One refusal fixture per arm per shape; the parser arms assert the field path, the schema arm asserts the delivered identity without requiring a path, and every arm asserts no partial configuration escapes. |
| NFR-5 | Evidence bounds: `peak-window` evidence ≤ 20 fields and ≤ 1024 bytes; `days` contributes ≤ 7 canonical tokens | TC-WDAY-011, TC-WDAY-013, TC-WDAY-033 | Serialized evidence measured against `PROVIDER_EVIDENCE_MAX_FIELDS` and `PROVIDER_EVIDENCE_MAX_BYTES`; allowlist lengths pinned at 15 and 18 across both fixtures, both contract inventories, the `8 + 1 + 5 + 1` arithmetic and the `slice(0, 8)` / `[8]` / `slice(9)` positional pins in the eight reading suites (`§5.2` `TC-WDAY-011`). |
| NFR-6 | No new vocabulary: 0 new error identities, park causes, condition kinds, skip reasons, announcement codes, exit codes, record kinds, schema identifiers; no identifier coined with "project"; exactly three sanctioned exports and no fourth | TC-WDAY-034, TC-WDAY-024 | Closed-set snapshots over `PARK_CAUSES`, condition kinds, skip reasons, announcement codes, record kinds and schema ids; a naming scan over the change's **newly coined** identifiers; a per-module export diff (`PROVIDER_PEAK_DAYS` in contracts and both JSON inventories, `peakDayGoverns` and `parsePeakDays` in `provider/peak.ts`, its allowance row and the provider barrel) and no fourth. |
| NFR-7 | Probe budget: the day test adds **at most one** `offsetSecondsAt` probe per evaluation and 0 `nextTransitionAtOrAfter` lookups; a delta of 0 (reusing the already-taken local-second-of-day reading) and a delta of 1 are both compliant. The delivered 3/3 budget belongs to `peakWindowEndInstantMs` **per call**, not to a whole evaluation | TC-WDAY-009 | Counting zone port over a governed and a non-governed instant; the day test's delta is measured against the delivered baseline, and the 3/3 budget is asserted on the one named expiry derivation, with the non-governed day asserting zero transition lookups (see F-2, §8.3, closed at spec 1.1; RR1-08). |
| NFR-8 | Both-rail coverage: 100% of the two evaluation sites call the one shared predicate; 0 duplicate day-test implementations | TC-WDAY-006, TC-WDAY-009, TC-WDAY-035, TC-WDAY-036 | Parity matrix plus a single-home source scan (weekday arithmetic exists only in `provider/peak.ts`) and the boundary case keeping the one declared import. |
| NFR-9 | Hermetic evidence: 0 live network calls, 0 live credential reads, 0 real sleeps; fixtures use an injected instant and injected zone facts | TC-WDAY-008, TC-WDAY-035 | Armed fetch/credential/sleep canaries that must record zero calls; the new suites added to the watched-file list so the scan cannot pass vacuously. |
| NFR-10 | Documentation-truth integrity: the closed page set stays at exactly 8 pages; exactly 2 retired claims leave and 0 others; **the four superseded policy phrases become `stale` as well as un-required**; 0 stale-phrase, required-phrase or non-vacuity controls deleted; the count assertion re-pinned to the new count (10 of 12) rather than relaxed; 100% of remaining retired claims still fail by name when injected; required phrases match the pages word for word; table and pages change in one commit | TC-WDAY-039 | Direct assertions on the three arrays, the exact count, the closed set, the four added stale phrases with an injected-superseded-sentence arm, the retained controls and the both-directions firing arms, plus a verbatim substring check of the re-pinned required phrases against the reconciled page; the union of "guard still fires", "nothing removed beyond the two true claims" and "the old policy is stale, not merely un-required" is the coverage. |

## 4. Test Types and Layers

Per `.ai/rules/testing-strategy.md`, every automated suite is a `bun:test` file under `tests/**`, run with `bun test`, folded into `pnpm check`. This repository has no `tests/unit` or `tests/contract` layer; pure-function assertions live in `tests/behaviour/**`, which is where the delivered provider suites already place them. The level names below are assertion levels; the directory is the placement.

**Layer 1 — Unit (pure).** Direct calls to the delivered functions with every input injected: `evaluatePeakWindow`, the new shared day predicate, `peakWindowEndInstantMs`, `combineProviderConditions`, `projectParkEvidence`, `parkView`. Harness: plain values and the counting zone port (`tests/fixtures/provider/zone-port.ts`); no clock, port, store or process. Files: `tests/behaviour/provider-peak-days.test.ts` (new), `tests/behaviour/provider-parks.test.ts` (extended). Hermeticity basis: the functions are pure by contract and by the ambient/boundary gates; a case that needs a real clock or disk has the wrong seam and fails.

**Layer 2 — Behaviour (parser and projection).** The delivered configuration parsers (`parseProviderConfiguration`, `parseAndValidateProviderConfiguration`, `parseProfilePeakWindows`), the trusted-schema resolver path, and the park projection, over authored values and one committed fixture. The schema path is where the non-list `days` refusal is observed (delivered identity, no field path required), and the parser path is where a semantically invalid list is observed naming the field. Harness: the parser entry points as delivered, `tests/fixtures/state/harness.ts` for a temporary store where a park is round-tripped, and the `parks list --json` CLI arm through the injected runtime. Files: `tests/behaviour/provider-chain-resolution.test.ts`, `tests/behaviour/provider-peak-days.test.ts`, `tests/behaviour/provider-parks.test.ts`, `tests/behaviour/daemon-peak-window-park.test.ts`, `tests/behaviour/provider-profile-selection.test.ts` (all extended).

**Layer 3 — Structure.** `tests/structure/**`: the contract member sets read through the TypeScript AST, the catalog field declarations, the closed-token set, the allowlist lengths, the two window shapes' schema, the **day-less** shipped default (pinned by the default arm in `provider-chain-resolution`), and the committed-policy pin. Harness: source text through `ts` (the delivered precedent is `provider-peak-rules-schema.test.ts`) plus the delivered validators; the committed YAML is read as data and never written (mutants go to `tmp/tmpdir/mutants/**`). Files: `tests/structure/provider-peak-rules-schema.test.ts`, `tests/structure/provider-peak-days-contract.test.ts` (new), `tests/structure/provider-policy-adoption-reference.test.ts`, `tests/structure/provider-contract.test.ts` (all extended except the new one).

**Layer 4 — Check.** `tests/checks/**`: source scans (purity, single-home weekday arithmetic, closed-vocabulary home, no "project" identifier), armed canaries (network, credential, sleep), evidence-bound arithmetic, and the documentation truth table. Harness: file reads plus spies on `globalThis.fetch` and the module exports; no child process except the `bun` children of `TC-WDAY-008`, which are the case's subject and are launched with `Bun.spawnSync` under a literal environment. Files: `tests/checks/peak-pause-hermetic.test.ts`, `tests/checks/provider-hermetic.test.ts`, `tests/checks/provider-evidence-bounds.test.ts`, `tests/checks/provider-simulate-cli.test.ts` and `tests/checks/doc-conformance.test.ts` (all extended).

**Layer 5 — Boundary.** `tests/boundaries/**`: every negative fixture runs in a temporary workspace against the production `.dependency-cruiser.cjs`, and the fixture-coverage meta-check fails any rule without a failing fixture. Files: `tests/boundaries/fixtures/cases.ts` and `tests/boundaries/fixture-registry.json` (extended) for the fixture arms, and `tests/boundaries/boundaries.test.ts` (extended) for the rule-shape and real-import assertions, since it already loads the production config; `fixture-coverage.test.ts` runs unchanged.

**Layer 6 — Composed edge.** The CLI/engine composition over a scratch checkout with a byte copy of the real `.jaiship/config.yaml`, an injected clock, an injected clear-quota transport, an injected credential port, and a temporary state root under `tmp/tmpdir`. Harness: the delivered `provider-policy-adoption.test.ts` scratch-checkout harness (`createProductionComposer`, `runCli`, `runEntrypoint`). Files: `tests/behaviour/provider-policy-adoption.test.ts` (extended). Hermeticity basis: no child process, no network, no real credential, no operator home; the committed document is copied, never mutated.

**Aggregate gate.** `TMPDIR=$PWD/tmp/tmpdir pnpm check` is the final verification (§7.3). The affected declaration and selective run are used while iterating; the full battery runs once at the gate.

Test type vocabulary in §5 follows the template (Unit, Integration, Contract, E2E, Manual, Performance) with the repository layer as the location qualifier.

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Type | Level | Suite (file) | Status | Priority | AC Coverage |
|---|---|---|---|---|---|---|---|
| TC-WDAY-001 | A governed weekday inside the interval parks `peak-window` with the named expiry | Happy Path | Unit | `tests/behaviour/provider-peak-days.test.ts` | New | Critical | AC-F1-1 |
| TC-WDAY-002 | A non-governed weekday at the same instant is clear with no park, expiry or window end | Negative | Unit | same | New | Critical | AC-F1-2 |
| TC-WDAY-003 | A day-less window parks on all seven civil weekdays | Happy Path | Unit | same | New | Critical | AC-F1-3 |
| TC-WDAY-004 | A non-canonical declared day order renders in canonical `mon`..`sun` order | Edge Case | Unit | same | New | High | AC-F1-4, AC-F3-1 |
| TC-WDAY-005 | A non-UTC zone's civil weekday governs both sides of its midnight | Corner Case | Unit | same | New | Critical | AC-F2-1 |
| TC-WDAY-006 | Both evaluation sites reach the same day verdict against an external oracle | Contract | Unit | same | New | Critical | AC-F2-2 |
| TC-WDAY-007 | Both sites read clear on a non-governed day, and a weekday/weekend pair at the same hours still opens | Negative | Unit | same | New | Critical | AC-F2-3 |
| TC-WDAY-008 | Identical verdicts in separate processes under different host zones and environments | Regression | Check | same (spawns the committed probe fixture) | New | Critical | AC-F2-4 |
| TC-WDAY-009 | The day gate precedes the open test: at most one added offset probe, zero added transition lookups, no expiry derivation | Contract | Unit | same | New | High | NFR-7, NFR-2, F-2 (derived) |
| TC-WDAY-010 | The 1970-01-01 Thursday anchor and the weekday index match the Appendix A truth table | Contract | Unit | same | New | High | Appendix A (derived), RSK-1 |
| TC-WDAY-011 | A weekday park's evidence carries the zone and the canonical day set through the parks projection, with every allowlist reader agreeing | Happy Path | Behaviour | `tests/behaviour/provider-parks.test.ts` (+ `provider-credentials`, `provider-evidence-bounds`, `provider-simulate-cli`, `provider-budgets-contract`, `provider-contract`, `provider-budget-ref`, `provider-announcements`) | Extended | Critical | AC-F3-1, AC-F1-4 |
| TC-WDAY-012 | A day-less park renders all seven days, and a persisted record without the member stays valid | Happy Path | Behaviour | same | Extended | Critical | AC-F3-2 |
| TC-WDAY-013 | A chain park's merged evidence carries the first contributing `peak-window` condition's day set and stays inside 20 fields / 1024 bytes | Corner Case | Behaviour | same | Extended | Critical | AC-F3-3, NFR-2, NFR-5 |
| TC-WDAY-014 | Provider-entry `days: []` is refused naming `entries.<name>.peak.days` | Negative | Behaviour | `tests/behaviour/provider-chain-resolution.test.ts` | Extended | Critical | AC-F4-1 |
| TC-WDAY-015 | Provider-entry unknown and repeated tokens are refused naming the field | Negative | Behaviour | same | Extended | Critical | AC-F4-3 |
| TC-WDAY-016 | A non-list provider `days` is refused at the schema layer without a field path; a non-string element is named by the parser; `weekdaysOnly` is refused as an unknown key | Negative | Behaviour | same | Extended | Critical | AC-F4-4, DEC-8 |
| TC-WDAY-017 | The shipped default stays day-less, with its bounds and buffer unchanged | Happy Path | Structure | same | Extended | Critical | AC-F5-5, NFR-3 |
| TC-WDAY-018 | Per-profile `days: []` is refused naming `peakWindows.windows[<i>].days` (the delivered prefix) | Negative | Structure | `tests/structure/provider-peak-rules-schema.test.ts` | Extended | Critical | AC-F4-2 |
| TC-WDAY-019 | Per-profile unknown and repeated tokens are refused naming the field | Negative | Structure | same | Extended | Critical | AC-F4-3 |
| TC-WDAY-020 | A non-list profile `days` is refused at the schema layer without a field path; a non-string element is named by the parser; `weekdaysOnly` is refused as an unknown key | Negative | Structure | same | Extended | Critical | AC-F4-4 |
| TC-WDAY-021 | Same span with different day sets validates: disjoint, overlapping-unequal, and different-span arms | Happy Path | Structure | same | Extended | Critical | AC-F7-1, F-7 (derived arms) |
| TC-WDAY-022 | Same span with the same normalised day set is refused with the existing ambiguity reason | Negative | Structure | same | Extended | Critical | AC-F7-2 |
| TC-WDAY-023 | Absent versus explicit all-seven at the same span is refused, and the comparison is order-insensitive | Corner Case | Structure | same | Extended | Critical | AC-F7-3 |
| TC-WDAY-024 | A weekend instant creates no lane stop decision for a single window; a governed weekday instant does; and a same-hours weekday/weekend pair still pauses a weekend lane | Happy Path | Behaviour | `tests/behaviour/daemon-peak-window-park.test.ts` | Extended | Critical | AC-F2-3, AC-F6-3 |
| TC-WDAY-025 | Each committed provider window declares 06:00-10:00 local in its own declared zone and a weekday set, none starts earlier, and the GH-374 `TC-POL-CFG-009` daily arm is re-pinned | Happy Path | Structure | `tests/structure/provider-policy-adoption-reference.test.ts` | Extended | Critical | AC-F5-1 |
| TC-WDAY-026 | The directive fixture pins both committed provider windows' bounds in their own declared zone and their day sets | Contract | Structure | same | Extended | Critical | AC-F5-6 |
| TC-WDAY-027 | Every committed profile window carries a weekday day set | Happy Path | Structure | same | Extended | Critical | AC-F5-4 |
| TC-WDAY-028 | A weekday 07:00Z resolve parks the chain, a weekday 02:00Z resolve does not, and the GH-374 `TC-POL-NOM-002` nomination arm is re-pinned | Happy Path | Composed edge | `tests/behaviour/provider-policy-adoption.test.ts` | Extended | Critical | AC-F5-2, AC-F5-1, AC-F6-3 |
| TC-WDAY-029 | Saturday and Sunday 07:00Z resolve to the first eligible provider, the subscription rail | Happy Path | Composed edge | same | Extended | Critical | AC-F5-3 |
| TC-WDAY-030 | A Sunday resolve from the committed policy alone, with no operator overlay present | Happy Path | Composed edge | same | Extended | Critical | AC-F5-7, AC-F5-3 |
| TC-WDAY-031 | A day-less adopter configuration validates unchanged and parks on all seven days | Regression | Behaviour | `tests/behaviour/provider-peak-days.test.ts` | New | Critical | AC-F6-1, NFR-3 |
| TC-WDAY-032 | A day-qualified park keeps the delivered interval, named expiry, cause, kind and announcement code | Regression | Unit | same | New | Critical | AC-F6-2 |
| TC-WDAY-033 | The additive contract, catalog, allowlist and export shape, with no required key, no default and exactly three sanctioned exports | Contract | Structure | `tests/structure/provider-peak-days-contract.test.ts` (+ both contract inventories, `content-inventory`, the two barrels) | New | High | DM-1..DM-5, NFR-3, NFR-5 |
| TC-WDAY-034 | No new closed-set value, no identifier coined with "project", and exactly three sanctioned exported symbols | Contract | Structure | `tests/structure/provider-peak-rules-schema.test.ts` | Extended | High | NFR-6, NG-3 |
| TC-WDAY-035 | Purity and hermeticity: no `Intl`, ambient clock, environment, filesystem or network read; canaries zero | Check | Check | `tests/checks/peak-pause-hermetic.test.ts` (plus `provider-hermetic.test.ts`) | Extended | Critical | NFR-1, NFR-2, NFR-8, NFR-9 |
| TC-WDAY-036 | The domain->provider exception still enumerates only `provider/peak.ts`, with a firing negative fixture and rule-shape assertions in `boundaries.test.ts` | Contract | Boundary | `tests/boundaries/fixtures/cases.ts`, `fixture-registry.json`, `boundaries.test.ts` | Extended | Critical | Spec §7.1, §21, RSK-7 (derived) |
| TC-WDAY-037 | A peak-parked declared provider still makes its profile ineligible; no day branch entered eligibility | Negative | Behaviour | `tests/behaviour/provider-profile-selection.test.ts` | Extended | High | DEC-4, §5.2 (derived) |
| TC-WDAY-038 | The change's changeset is present and classified as release-affecting | Check | Gate | `tests/structure/changeset-additivity.test.ts` (plus `changeset-precheck.ts`) | No change | High | TDR-0083 (derived) |
| TC-WDAY-039 | The GH-374 documentation truth table is re-pinned without weakening its guard | Corner Case | Check | `tests/checks/doc-conformance.test.ts` | Extended | Critical | G-7, DEC-11, NFR-10, §22 (documentation truth); AC-F5-1 |

**Case count by level.** Unit 10 (`001`..`007`, `009`, `010`, `032`), Behaviour 6 (`011`, `012`, `013`, `024`, `031`, `037`), Composed edge 3 (`028`, `029`, `030`), Structure 15 (`014`..`023`, `025`..`027`, `033`, `034`), Check 4 (`008`, `035`, `038`, `039`), Boundary 1 (`036`). Total **39**.

### 5.2 Scenario Details

#### TC-WDAY-001 - A governed weekday inside the interval parks `peak-window` with the named expiry

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-2, AC-F1-1, DM-1, DM-3
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-peak-days.test.ts` (new), beside the delivered `provider-peak-window.test.ts` rather than inside it
**Tags**: @backend, @provider, @peak-window

**Preconditions**:

- One provider-entry window `{ timezone: "UTC", startSecondsOfDay: 21600, endSecondsOfDay: 36000, bufferSeconds: 0, days: ["mon","tue","wed","thu","fri"] }`.
- The injected instant is a weekday at 07:00Z, taken from a committed date table (for example 2026-06-01T07:00:00Z, a Monday).
- `UTC_ZONE_FACTS`, so no port is bound.

**Steps**:

1. Call `evaluatePeakWindow(window, instant)`.
2. Read `status`, `kind`, `waitSeconds`, `expiresAtMs`, `announcementCode`, and `evidence`.
3. Cross-check `expiresAtMs` against `peakWindowEndInstantMs(instant, UTC_ZONE_FACTS, { endSecondsOfDay: 36000, bufferAfterSeconds: 0 })`.
4. Re-run the same call and compare the serialized result.

**Expected Outcome**:

- `status: "parked"`, `kind: "peak-window"`, `announcementCode: "provider.peak.parked"`, `expiresAtMs` equal to the named derivation (10:00Z), and `evidence.days` equal to the weekday set.
- The second run is byte-identical: the result is a function of the two arguments alone.

**Notes / Clarifications**:

- Falsified by dropping the day gate only when combined with `TC-WDAY-002`; this case alone fails if the day gate refuses a governed day (inverted membership) or if the expiry derivation changes (§7.2 M-1, M-11).

#### TC-WDAY-002 - A non-governed weekday at the same instant is clear with no park, expiry or window end

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-2, AC-F1-2, DM-3
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-peak-days.test.ts`
**Tags**: @backend, @provider, @peak-window, @negative-control

**Preconditions**:

- The same window and instant as `TC-WDAY-001`, with `days: ["sat","sun"]`.

**Steps**:

1. Call `evaluatePeakWindow` on the weekday instant.
2. Read the whole result object, not only `status`.
3. Repeat for a second weekday and for a weekday set that omits exactly one day (`["tue","wed","thu","fri"]` at a Monday).

**Expected Outcome**:

- `{ status: "clear" }` exactly: no `kind`, no `waitSeconds`, no `expiresAtMs`, no `announcementCode`, no `evidence`.
- The omission of a single day is honoured, so the membership test is a real set test and not an "is it a weekend" shortcut.

**Notes / Clarifications**:

- The primary falsifier of the whole day gate: a build without the gate parks here (§7.2 M-1).

#### TC-WDAY-003 - A day-less window parks on all seven civil weekdays

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-6, AC-F1-3, DM-1
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-peak-days.test.ts`
**Tags**: @backend, @provider, @peak-window

**Preconditions**:

- A window with no `days` member at all (the property is absent, not `undefined`), 06:00-10:00Z, zero buffer.
- Seven committed instants, one per UTC weekday, each at 07:00Z, all inside the interval in UTC.

**Steps**:

1. For each of the seven instants, call `evaluatePeakWindow`.
2. Assert `status: "parked"` and `evidence.days` equal to all seven tokens in canonical order.
3. Assert `Object.hasOwn(window, "days")` is false, so the case would notice an implementation that repaired absence into a declared value on the input object.

**Expected Outcome**:

- Seven parks, seven all-seven evidence sets, no day-conditional branch taken.
- The input window object is not mutated.

**Notes / Clarifications**:

- Falsified by normalising absence to "none" or to an empty set (§7.2 M-3). The all-seven evidence assertion belongs to `TC-WDAY-012`; here it is a corollary of "absence means every day".

#### TC-WDAY-004 - A non-canonical declared day order renders in canonical `mon`..`sun` order

**Scenario Type**: Edge Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-1, F-3, AC-F1-4, AC-F3-1, DM-4
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-peak-days.test.ts`
**Tags**: @backend, @provider, @peak-window

**Preconditions**:

- `days: ["fri","mon","wed"]` declared literally in that order.
- A Monday 07:00Z instant inside the interval.

**Steps**:

1. Call `evaluatePeakWindow` and read `evidence.days`.
2. Assert the rendered value is exactly `["mon","wed","fri"]` (array equality, order included).
3. Repeat with a single-token set and with a set that is already canonical, asserting idempotence.
4. Re-run twice and compare the serialized evidence for map-order independence.

**Expected Outcome**:

- Canonical `mon`..`sun` order regardless of declaration order, identical across repeated runs.
- A single-token set renders as that token only.

**Notes / Clarifications**:

- Falsified by emitting the declared array unchanged or by sorting alphabetically (`["fri","mon","wed"]` sorted alphabetically is `["fri","mon","wed"]`, which the assertion rejects) (§7.2 M-10). Set semantics with a canonical projection, not a sort.

#### TC-WDAY-005 - A non-UTC zone's civil weekday governs both sides of its midnight

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, DM-3, RSK-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-peak-days.test.ts`, reusing `createCountingZonePort` and `TOKYO_STEPS` from `tests/fixtures/provider/zone-port.ts`
**Tags**: @backend, @provider, @timezone, @boundary

**Preconditions**:

- Zone **`Asia/Tokyo`** (`+09:00`, no daylight saving in 2026: a single `TOKYO_STEPS` entry is the whole truth for the instants used, so no DST ambiguity can enter the fixture).
- Civil-date pairs where the local date differs from the UTC date: **2026-06-01T14:59:58Z = 2026-06-01 23:59:58 JST (Monday locally, Monday in UTC)** and **2026-06-01T15:00:00Z = 2026-06-02 00:00:00 JST (Tuesday locally, still Monday in UTC)**. 2026-06-01 is a Monday, so the two instants straddle the declared-zone midnight two seconds apart while the UTC weekday is unchanged on both sides. **23:59:58 local, not 23:59:59:** the latter is second-of-day 86399, which no declarable window contains (both parsers cap `endSecondsOfDay` at 86399 and the interval is half-open), so it reads clear regardless of the day verdict and would make this Critical case red on a correct build.
- A westward complement with the same property, also DST-free: **`Pacific/Honolulu`** (`-10:00`), where 2026-06-02T09:59:58Z = 2026-06-01 23:59:58 HST (Monday locally, Tuesday in UTC) and 2026-06-02T10:00:00Z = 2026-06-02 00:00:00 HST (Tuesday locally, Tuesday in UTC).
- A window whose local interval covers the whole day (`startSecondsOfDay: 0`, `endSecondsOfDay: 86399`, `bufferSeconds: 0`) so only the day verdict can decide. Every instant used sits at second-of-day **≤ 86398** (23:59:58 or 00:00:00), so the half-open `[0, 86399)` interval contains it; second 86399 is unreachable by design and is asserted as such in `TC-WDAY-010`'s negative arm.
- Zone facts **injected** through `bindZoneFacts(zone, createCountingZonePort(...))`; nothing reads the host zone database.

**Steps**:

1. For `days: ["mon"]`, evaluate at the Tokyo `23:59:58` local instant (second-of-day 86398, inside the window) and at the `00:00:00` local instant (second 0, inside the window); assert parked then clear.
2. For `days: ["tue"]`, evaluate the same two instants; assert clear then parked.
3. Repeat both directions for `Pacific/Honolulu`.
4. Assert the UTC-fact evaluation of the same instants gives the opposite verdict for at least one arm, so a UTC weekday read is observably wrong.

**Expected Outcome**:

- The verdict tracks the declared zone's civil weekday on both sides of its midnight, and the UTC weekday is demonstrably not the basis.
- Only the injected facts are consulted: the counting port's `offsetSecondsAt` count is non-zero and no other source is reachable.

**Notes / Clarifications**:

- The primary falsifier of a UTC weekday read (§7.2 M-2). The instants are chosen because they are DST-free and the local/UTC date difference is exact, not approximate.
- A `new Date(ms).getUTCDay()` implementation passes the ambient-globals gate (which bans `Date.now` and `Intl` but not `getUTCDay`); this case plus `TC-WDAY-035`'s targeted source ban is what catches it.

#### TC-WDAY-006 - Both evaluation sites reach the same day verdict against an external oracle

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-2, NFR-8, DM-3
**Test Type(s)**: Contract, Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-peak-days.test.ts`
**Tags**: @backend, @parity, @peak-window

**Preconditions**:

- One authored matrix in the fixture: rows of `{ label, instant, zone, expectedWeekday, span }`, where `expectedWeekday` is the **hand-declared civil weekday label** for that row (the oracle), derived by the author from the zone offset and the calendar, not from the code under test.
- Two declarations built from the same row: a `ProviderPeakWindow` (`bufferSeconds` = the row's before-buffer, zero after-buffer) and a `ProviderProfilePeakRules` value with one window (`bufferBeforeSeconds` = the same before-buffer, `bufferAfterSeconds: 0`, `multiplier: 1`, `graceSeconds` supplied). The mapping is declared in the fixture so neither shape is re-derived from the other.
- Rows covering: covered Monday, uncovered Saturday, covered Sunday, the Tokyo pre-midnight/midnight pair from `TC-WDAY-005` (`23:59:58` and `00:00:00` local, both at second-of-day ≤ 86398 and therefore inside a `0:86399` row span), and one row where the two shapes' *time-of-day* verdicts deliberately differ (a profile after-buffer that extends the open interval) while their *day* verdicts must still agree.

**Steps**:

1. For each row, call `evaluatePeakWindow` with `days` set to `[expectedWeekday]` and to a set excluding it, and record the day verdict.
2. For the same row, call `peakWindowOpenAt` with the profile-shaped declaration and record the day verdict (`open: false` with empty `windowEnd` counts as "day-excluded" only when the local second-of-day is inside the interval).
3. Assert each site's verdict equals the fixture's **declared expectation**, not merely the other site's.
4. Assert the two sites agree on every row.
5. Run the single-home source scan (`TC-WDAY-035`) as the structural half of NFR-8.

**Expected Outcome**:

- Both sites match the external oracle on every row and therefore agree with each other.
- The row where the intervals differ (after-buffer) still agrees on the day verdict, so agreement cannot come from both sites returning "clear for a timing reason".

**Notes / Clarifications**:

- **How this stays honest rather than tautological:** the assertion compares each site against a fixture-declared weekday label, so a shared bug (for example a wrong anchor applied once and imported by both sites) fails against the oracle; and the divergent-interval row removes the degenerate explanation that both sites are clear for the same unrelated reason. Equality between the two sites is the *third* assertion, never the only one. §7.2 M-12 names the mutation that turns it red (a second implementation that differs by one index).

#### TC-WDAY-007 - Both sites read clear on a non-governed day, and a weekday/weekend pair at the same hours still opens

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-3, DM-3
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-peak-days.test.ts`
**Tags**: @backend, @provider, @negative-control

**Preconditions**:

- A Saturday instant whose local second-of-day is strictly inside both shapes' buffer-inclusive intervals.
- `days` naming only weekdays, on a single-window declaration.
- A second profile rule set with **two windows at the same span**: window 0 weekday-only, window 1 weekend-only (the pair `AC-F7-1` legitimises), in that order.
- A third rule set with the same two windows in the reversed order.

**Steps**:

1. `evaluatePeakWindow`: assert exactly `{ status: "clear" }`, with no `expiresAtMs` and no `waitSeconds`.
2. `peakWindowOpenAt` on the single-window declaration: assert `{ open: false, windowEnd: "" }` and no `unknownZone`.
3. `peakWindowOpenAt` on the weekday-then-weekend pair at the Saturday instant: assert `open: true` with the window end derived from **window 1**, proving the loop **continues past** a non-governed window instead of returning early.
4. `peakWindowOpenAt` on the reversed pair at the same instant: assert `open: true` from window 0, so the rule is "skip the non-governed window and continue", not "look at the second entry".
5. `peakWindowOpenAt` on the pair at a governed weekday instant: assert `open: true` from window 0, showing the same pair also opens on the weekday window.
6. Assert that the same declaration on a governed weekday parks / opens, so the case is not passing because the interval is empty.

**Expected Outcome**:

- Clear on the provider rail, not-open with an empty end on the lane rail for a single window whose day set excludes the day, and no expiry or window-end value produced by either.
- The weekday/weekend pair opens on **both** kinds of day, each from its governing window, so the legitimate split `AC-F7-1` accepts can actually pause a weekend lane.
- The positive control on the adjacent weekday keeps the negative arm from passing vacuously.

**Notes / Clarifications**:

- Covers both halves of AC-F2-3 in one case so the two sites cannot be fixed independently. The composed lane-watch consequence is `TC-WDAY-024`.
- **RR1-02 (DoR iteration 1, material).** Steps 3-5 add the multi-window rule: a non-governed window is **skipped** and the loop continues; it is not an early `open: false`. Without this arm, a faithful-but-wrong reading of F-2 would make the weekday/weekend pair this change legitimises unable to pause a weekend lane — a silent behaviour loss that no other case reddens. The rule is stated in F-2, Flow 2 and Appendix C at spec 1.4 (RR1-02), with AC-F2-3 scoped to a profile whose only declared window is non-governed; M-27 is its mutation control and §8.3 keeps the record. `TC-WDAY-024` (arm 5) repeats it through the composed lane watch.

#### TC-WDAY-008 - Identical verdicts in separate processes under different host zones and environments

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-4, NFR-1, NFR-2, NFR-9
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-peak-days.test.ts`, executing the committed probe fixture `tests/fixtures/provider/peak-days/host-zone-probe.ts` (a fixture, never `*.test.ts`)
**Tags**: @backend, @determinism, @hermetic

**Preconditions**:

- A committed probe fixture that imports `evaluatePeakWindow` and `peakWindowOpenAt`, evaluates one fixed instant with one fixed declaration and fixed injected zone facts, prints canonical JSON of both verdicts plus the evidence, and reads nothing ambient (no environment, no clock, no zone database).
- Two **literal** child environment objects built in the test source, never read from the parent: run A `{ PATH: "/usr/local/bin:/usr/bin:/bin", TZ: "UTC", LANG: "C", LC_ALL: "C" }`, run B `{ PATH: "/usr/local/bin:/usr/bin:/bin", TZ: "Pacific/Kiritimati", LANG: "de_DE.UTF-8", LC_ALL: "tr_TR.UTF-8" }`. (`Pacific/Kiritimati` is `+14:00`, the widest offset available, and `tr_TR` is the classic casing-rule trap.)
- The child is launched with `Bun.spawnSync({ cmd: [process.execPath, probePath], env, cwd: ROOT, stdout: "pipe", stderr: "pipe", timeout })`. `Bun.spawnSync` is the only child mechanism: `tests/behaviour/provider-*.test.ts` is scanned for the literal `child_process` and for `globalThis.fetch`/`fetch(`, so `node:child_process` is forbidden here.
- No environment read: `process.execPath` is the only `process` access, and `process.env` must not appear, because `tests/checks/peak-pause-hermetic.test.ts` bans that literal across its `WATCHED_FILES` (and this suite and its probe are added to that list by `TC-WDAY-035`).
- No network, credential, state root or sleep participates. The child is bounded by the spawn timeout.

**Steps**:

1. Spawn the probe twice, once per literal environment object, capturing stdout, stderr and the exit status.
2. Assert both exit `0` and their stdout is byte-identical.
3. Assert the printed verdict matches the in-process evaluation of the same inputs in the test process.
4. Assert the parent's armed guards recorded zero network calls and zero credential reads.

**Expected Outcome**:

- Two separate processes, different host zones and environments, identical verdict, park and evidence.
- The equality is observed output equality, not an assertion about internal state, and the case stays inside the delivered hermetic regime by construction rather than by asserting its own source text.

**Notes / Clarifications**:

- `AC-F2-4` says "separate processes on hosts with different host zones and environments". A single CI runner cannot supply two hosts; separate processes with differing `TZ`/`LANG`/`LC_ALL` are the falsifiable substitution, and `TC-WDAY-035`'s source ban covers the "never reads it at all" half. This is the plan's declared reading of AC-F2-4; it is not one of the four findings closed at spec 1.1 (§8.3).
- The spawn shape is constrained by the delivered guards, not chosen freely: `provider-hermetic` forbids `child_process` and `globalThis.fetch` in `tests/behaviour/provider-*.test.ts`, and the `WATCHED_FILES` scan forbids `process.env`. That is why the environment is a literal object and the launcher is `Bun.spawnSync`.
- **RR1-08 (DoR iteration 1, minor).** An earlier revision had a fifth step asserting, over its own source text, that the case contains none of those forbidden literals. That step would itself have to spell the literals, so it would trip the very scans it claimed to satisfy. It is dropped; the case is kept inside the scans **by construction** (literal `env` objects, `Bun.spawnSync`, `process.execPath`, no `process.env`), and `TC-WDAY-035` remains the scan that proves the regime.

#### TC-WDAY-009 - The day gate precedes the open test: at most one added offset probe, zero added transition lookups, no expiry derivation

**Scenario Type**: Contract
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-2, NFR-7, NFR-2, Appendix C (derived)
**Test Type(s)**: Contract, Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-peak-days.test.ts`, over `createCountingZonePort`
**Tags**: @backend, @provider, @probe-budget

**Preconditions**:

- A counting zone port with a two-step table so a transition is available and a mistaken expiry derivation would be observable.
- One governed instant (inside the interval, on a governed day) and one non-governed instant (inside the interval, on a non-governed day) in the same zone.
- The delivered baseline for each arm, measured with the day member absent (the pre-change behaviour), and each arm's own baseline: for the **non-governed** instant the baseline is the **clear reading** — one `offsetSecondsAt`, zero `nextTransitionAtOrAfter` — because a park baseline already spends transition lookups and a zero delta taken against it would be unreadable (RR2-06). For the **governed** instant the baseline is the park (one reading probe plus the expiry derivation's own probes), and the assertion is on the derivation's per-call budget, not on a delta against a park.
- **Budget attribution (RR1-08).** The "at most three `offsetSecondsAt` and at most three `nextTransitionAtOrAfter`" figure is `peakWindowEndInstantMs`'s documented **per-call** budget, not a budget for a whole evaluation. A full park evaluation is the day/local reading (one offset probe) **plus** up to one expiry derivation call; a clear or day-excluded evaluation is the reading alone. The case therefore asserts the derivation's own budget on a governed park and the derivation's **absence** on a non-governed day, never a single combined total.

**Steps**:

1. Reset the counters; evaluate the non-governed instant; record `offsetSecondsAt` and `nextTransitionAtOrAfter`.
2. Assert **absolute** counts against the clear-reading baseline: total `offsetSecondsAt` is exactly `1` or `2` (the reading alone, or the reading plus one day-test probe — both compliant) and `nextTransitionAtOrAfter` is exactly `0`. Reading the delta against a **park** baseline is what RR2-06 forbids.
3. Reset the counters; evaluate the governed instant; then reset again immediately before a direct `peakWindowEndInstantMs` call with the same facts, and assert **that call alone** stays within its documented budget of at most three offset probes and at most three transition lookups (absolute counts on the derivation, not a delta against the evaluation).
4. Assert the governed evaluation's transition count equals the standalone derivation's count (one derivation call, not two), so the day gate did not add an expiry pass.
5. Reset the counters; call `peakWindowOpenAt` on a non-governed instant and assert the same delta shape (offset `0` or `1`, transitions `0`).

**Expected Outcome**:

- A non-governed day performs no transition lookup, so the open test and the expiry derivation were not reached; the offset cost is at most one more than the delivered reading.
- Both compliant predicate shapes (delta 0 and delta 1) pass, and the expiry derivation stays inside its own documented 3/3 per-call budget without the case inventing an evaluation-wide cap.

**Notes / Clarifications**:

- The ordering requirement (Appendix C) is observable through the transition delta, not through the offset count: a build that computes the expiry first and then checks the day produces a non-zero `nextTransitionAtOrAfter` on a non-governed day while still returning the right verdict. This case is what makes the order falsifiable.
- Deliberately **not** falsified: a delta of 1 versus a delta of 0. NFR-7 makes both compliant, so asserting an exact offset count would fail a compliant implementation. The earlier wording ambiguity is finding F-2, closed at spec 1.1 (§8.3).
- **RR1-08 (DoR iteration 1, minor).** The 3/3 figure belongs to the one named expiry derivation, not to a whole evaluation; an earlier revision asserted it as an evaluation-wide cap, which a delivered park (reading + derivation) can exceed without any defect. Steps 3-4 now attribute it to the derivation and assert a single derivation call.

#### TC-WDAY-010 - The 1970-01-01 Thursday anchor and the weekday index match the Appendix A truth table

**Scenario Type**: Contract
**Impact Level**: Important
**Priority**: High
**Related IDs**: Appendix A (derived), F-2, RSK-1, DM-3
**Test Type(s)**: Contract, Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-peak-days.test.ts`
**Tags**: @backend, @provider, @calendar

**Preconditions**:

- Instants whose civil day number `D` is known for `D mod 7` equal to each of `0`..`6`: for example 1970-01-01T12:00:00Z (`D = 0`), 1970-01-02 (`D = 1`), 1970-01-03 (`D = 2`), 1970-01-04 (`D = 3`), 1970-01-05 (`D = 4`), 1970-01-06 (`D = 5`), 1970-01-07 (`D = 6`).
- A whole-day window per row (`startSecondsOfDay: 0`, `endSecondsOfDay: 86399`, `bufferSeconds: 0`) with `days` naming exactly the expected weekday from the Appendix A table. Every row instant is **12:00:00Z / 12:00 local** (second-of-day 43200), comfortably inside the half-open interval, so no row can be decided by the clock instead of the day.

**Steps**:

1. For each row, evaluate with `days: [expected token]` and assert parked.
2. Evaluate with a set that excludes the expected token and assert clear.
3. Add one recent-date row (for example 2026-06-01T12:00:00Z, Monday) and one pre-epoch row (`1969-12-29T12:00:00Z`, `D = -3`, which must read as a Monday) to cover the negative-day-number branch of `((D + 3) mod 7 + 7) mod 7`.
4. Add the half-open-cap negative arm (RR2-01): with the same whole-day window and a **governed** day, evaluate at `23:59:59` local (second-of-day 86399) and assert `{ status: "clear" }`; then at `23:59:58` (86398) and assert parked. This pins that second 86399 is outside every declarable window, so no case may use it as a day-verdict instant, and it turns the trap into an assertion rather than a comment.

**Expected Outcome**:

- The anchor table holds for all seven residues, for a recent date, and for a negative day number.
- No row is satisfied by treating the index as `D mod 7`.

**Notes / Clarifications**:

- The off-by-one tripwire for RSK-1: an implementation that anchors 1970-01-01 as Wednesday fails rows 0 and 4 while passing most of the others, which is exactly the failure mode a single "today is a Monday" fixture would miss (§7.2 M-4).
- **RR2-01 (DoR iteration 2, blocking).** The 23:59:59 arm is a deliberate *negative* assertion: that second is outside the deliverable window, so an earlier revision's use of it as a "parked" instant was red on a correct build. The noon rows are the day-verdict rows; the `:59` row exists only to pin the half-open cap.

#### TC-WDAY-011 - A weekday park's evidence carries the zone and the canonical day set through the parks projection

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-1, AC-F1-4, DM-4, NFR-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-parks.test.ts` (extended, next to the delivered TC-PROV-028/TC-ZONE-009 arms), with the count/position pins it feeds updated in `tests/behaviour/provider-credentials.test.ts`, `tests/behaviour/provider-announcements.test.ts`, `tests/behaviour/provider-budget-ref.test.ts`, `tests/checks/provider-evidence-bounds.test.ts`, `tests/checks/provider-simulate-cli.test.ts`, `tests/structure/provider-budgets-contract.test.ts` and `tests/structure/provider-contract.test.ts`
**Tags**: @backend, @provider, @evidence

**Preconditions**:

- One weekday park produced from a window with `days: ["wed","mon","fri"]` and `timezone: "UTC"`.
- The delivered `createParkRecord`, `projectParkEvidence`, `readProviderParkViews` and `providerParksProjection`, plus the `parks list --json` arm through the injected runtime (`tests/behaviour/provider-cli.test.ts` pattern) over a temporary store.
- A fresh `park-allowlist.json` fixture including the new `days` field, and a fresh `announcement-allowlist.json` fixture including it too (the announcement list spreads the park list).
- The delivered convention that the allowlist fixture is the shared expectation of every reading suite, so the fixture is edited once and every reader agrees.

**Steps**:

1. **Persisted round-trip (AC-F3-1, plan step 1).** Produce the park through the production path — `createProviderEngine` with an injected clock and an injected parked transport, over a **real temporary state root** under `tmp/tmpdir` — so the record is written by the engine, not hand-built. Read it back with `readProviderParkViews(store, nowMs)`, and assert the persisted **provider** park and the **chain** park both carry `timezone: "UTC"` and the canonical `days` (`["mon","wed","fri"]`) on the record and on the view. An in-memory `createParkRecord` alone does not satisfy this arm: the review's F-4 was that nothing persisted a record and read it back.
2. Assert `evidence.days` is `["mon","wed","fri"]` in canonical order at the record, the view and the projection, and that the announcement evidence carries the same set.
3. **Rendered read (AC-F3-1, plan step 3).** Run `parks list --json` through the production config program (`createConfigProgram`) against that temporary store — not a test double — and assert the rendered envelope's `data.parks` contains the provider park and the chain park, each with `evidence.days` equal to the same canonical array. This is the arm that makes a committed test observe `days` on a **rendered** park; the delivered `parks list` goldens hold only budget evidence, so without it the rendering is verified by probe alone.
4. Assert every evidence key is a member of the allowlist and the serialized evidence is within the 20-field / 1024-byte bound.
5. Assert the two fixtures and the reading suites agree on the same 15-field park list and 18-field announcement list: `PARK_EVIDENCE_FIELDS` and `ANNOUNCEMENT_EVIDENCE_FIELDS` lengths, the `park-allowlist.json` / `announcement-allowlist.json` contents, the `contract-inventory.json` `evidence.park` / `evidence.announcement` arrays, **both** length pins in `provider-evidence-bounds` (the positive `toHaveLength(14)` and the negative `not.toHaveLength(15)`, re-pinned to `15` / `not.toHaveLength(16)`), and the `slice(0, 8)` / `[8]` / `slice(9)` positional pins in `provider-budgets-contract`.
6. Assert `days` is appended last (index 14 of the park list) so the delivered positional pins for the base eight, `timezone` and the five budget fields keep their delivered meaning; a different placement must be an explicit, commented pin edit.

**Expected Outcome**:

- The operator reading `provider parks list` sees the declared zone and the governing days in canonical order, without a second read.
- No new evidence key exists beyond the allowlisted `days`; the bound holds.
- Every delivered count and position pin agrees after the one fixture edit, so the growth is not "fixed" in one suite and left red in the others.

**Notes / Clarifications**:

- **Affected allowlist surface (T-1).** The growth from 14 to 15 (and 17 to 18) is asserted by more suites than the three fixture readers this plan first named. The complete set the coder must update is: `tests/behaviour/provider-parks.test.ts` (fixture + 14/17 counts), `tests/behaviour/provider-credentials.test.ts` (park fixture), `tests/checks/provider-evidence-bounds.test.ts` (both fixtures, the `max-evidence.json` field counts, the `8 + 1 + 5` / `8 + 1 + 5 + 3` arithmetic, **and both length pins at lines 286-287: `toHaveLength(14)` and `not.toHaveLength(15)`, re-pinned to `15` and `not.toHaveLength(16)`**), `tests/checks/provider-simulate-cli.test.ts` (`PARK_EVIDENCE_FIELDS` length 14), `tests/structure/provider-budgets-contract.test.ts` (14/17 counts, the positional slices, the arithmetic), `tests/structure/provider-contract.test.ts` (14/17 counts against `contract-inventory.json`), `tests/behaviour/provider-budget-ref.test.ts` (14), and `tests/behaviour/provider-announcements.test.ts` (`announcement-allowlist.json` + the "seventeen-field" arm). A mismatch is a fixture drift, not a per-suite exception. The paired positive/negative length pins are the trap: re-pinning only one leaves the other asserting the old truth (M-29).
- The append-at-end placement is a **plan choice**, not a spec requirement (DM-4 fixes no position); it is recorded here so the positional pins are deterministic and the diff is one trailing entry rather than a re-index of every budget field. If the coder places `days` elsewhere, the positional assertions are edited deliberately with a comment and this note is updated.
- The announcement list grows by the same one member because it spreads the park list, so the 18 is not an independent decision: `8 + 1 + 5 + 1` park fields plus the three announcement-only fields.
- **F-4 (review iteration 1, minor).** Plan steps 1 and 3 were delivered as in-memory arms only: nothing was persisted and read back, and no test ran `parks list --json`. Steps 1 and 3 now name the production engine, a real temporary store and the production config program, so the committed test reads a rendered park with `days`; M-35 names the in-memory-only shortcut.

#### TC-WDAY-012 - A day-less park renders all seven days, and a persisted record without the member stays valid

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-2, DEC-7, DM-4, §8.5 (derived)
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-parks.test.ts`
**Tags**: @backend, @provider, @evidence, @compatibility

**Preconditions**:

- One park from a window with no `days` member.
- One hand-built persisted record carrying **no** `days` in its evidence representing a record written before this change.

**Steps**:

1. Produce the day-less park and read its evidence: assert `days` is exactly the seven tokens in canonical order.
2. Read the pre-change record through `parkView`, the fold and the projection: assert it remains valid, carries no `days` key, and gains no synthesised value.
3. Assert the projection does not fabricate `days` for the old record and does not drop the field for the new one.

**Expected Outcome**:

- A day-less window explains why every day parks (all seven rendered), and an existing persisted record stays valid and reads as "no recorded day set".
- No migration, backfill, or schema-version change is observed.

**Notes / Clarifications**:

- The optionality half comes from F-3 and §8.5 "Persisted records", not from an AC; declared as a derived arm in §3.1. Falsified by making `days` required on the evidence type, which reddens the old-record arm.

#### TC-WDAY-013 - A chain park's merged evidence carries the first contributing `peak-window` condition's day set and stays inside 20 fields / 1024 bytes

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-3, AC-F3-3, NFR-2, NFR-5, DM-4
**Test Type(s)**: Unit, Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-parks.test.ts` (the `combineProviderConditions` and `resolveProviderChain` arms already present) plus the bound helper and the count pins in `tests/checks/provider-evidence-bounds.test.ts`
**Tags**: @backend, @provider, @evidence, @bounds

**Preconditions**:

- One provider entry parked for `peak-window` on a weekday set, combined with a `quota-exhausted` park that carries no `days` (the `TC-PROV-013` shape).
- A two-entry chain in which **both** entries park a `peak-window` condition at the **same instant**, with **overlapping but unequal** day sets that both govern that day: entry A `["mon","tue","wed"]`, entry B `["wed","thu","fri"]`, both spans `21600:36000`, evaluated on a **Wednesday** at 07:00Z. Disjoint sets cannot work here: only one entry contributes at any instant, and with a single contributor first-writer, last-writer, union and intersection are indistinguishable. On a Wednesday, A's set, B's set, their union (`mon`..`fri`) and their intersection (`wed`) are all different, so the assertion has four distinguishable answers.
- A third fixture in which the same two entries are declared in the reversed order (B first), and a fourth in which entry A's peak park is joined by a `quota-exhausted` condition on the same entry.
- The bound constants `PROVIDER_EVIDENCE_MAX_FIELDS = 20` and `PROVIDER_EVIDENCE_MAX_BYTES = 1024`.

**Steps**:

1. Combine the peak and quota conditions of one entry and assert `evidence.days` survives the merge (the quota condition carries no `days`, so it cannot displace it) and `conditions` is the delivered ordered pair.
2. Resolve the two-entry chain at the Wednesday 07:00Z instant and assert **both** entries report a `peak-window` skip reason (so both genuinely contribute); a fixture where only one contributes cannot prove the rule and is rejected.
3. Read the chain park's `evidence.days` and assert it **equals entry A's declared set** (`["mon","tue","wed"]`) exactly — the first contributing `peak-window` condition in the delivered condition order. Assert it is **not** B's set, **not** the union (`mon`..`fri`) and **not** the intersection (`wed`), which are the three wrong answers this fixture can distinguish.
4. Resolve the chain twice and assert the serialized evidence is byte-identical.
5. Resolve the reversed-order fixture at the same Wednesday instant and assert the winner becomes B's set, so the assertion is about "first contributing entry" and not about one hard-named provider.
6. Serialize the evidence and assert field count ≤ 20 and byte length ≤ 1024; assert the day set contributes at most seven three-letter tokens, and that the one-field growth (`days`) keeps the field count far below the 20-field bound so the merged object is not near the cap.

**Expected Outcome**:

- The merged chain evidence carries the first contributing `peak-window` condition's governing set, exactly and deterministically, with no union and no recomputation.
- The bound holds, and the winner follows the declared chain order rather than a fixed provider.

**Notes / Clarifications**:

- The delivered chain merge (`mergedContributingEvidence` in `provider/chain.ts`) is already first-writer-wins over the contributing entries in chain order, and a single entry carries at most one `peak` window, so the rule is expressible without a new merge surface; this case pins that behaviour so a later switch to last-writer or to a union reddens (see §7.2 M-21).
- **RR2-02 (DoR iteration 2, blocking).** The contributor sets must be overlapping-unequal, not disjoint: with a weekday/weekend split only one entry is parked at any instant, so no assertion could distinguish first-writer from last-writer, union or intersection, and the case would pass while proving nothing about "first contributing". Overlapping sets resolved on a day both govern are the only construction that makes the four answers differ.
- The per-entry `mergeEvidence` is last-writer for shared keys, which is safe here only because at most one `peak-window` condition exists per entry; arm 1 pins the case where a later condition lacks the key.
- The earlier open question about divergent day sets in merged evidence is finding F-4, closed by DM-4 at spec 1.1 (§8.3).

#### TC-WDAY-014 - Provider-entry `days: []` is refused naming `entries.<name>.peak.days`

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-1, DM-7, NFR-4
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-chain-resolution.test.ts` (extended, beside the delivered peak-range refusal arms)
**Tags**: @backend, @provider, @validation

**Preconditions**:

- A provider configuration with one entry `provider-a` whose `peak` declares `days: []`.
- Both delivered entry paths: `parseProviderConfiguration` (the standalone parser) and `parseAndValidateProviderConfiguration` (the validated path the committed document uses).

**Steps**:

1. Parse the configuration and assert `ok: false`.
2. Assert the failure's field path is `entries.provider-a.peak.days` and the identity is the delivered `provider.chain.invalid` configuration-invalid path.
3. Assert no partial configuration escapes: no parsed entry, chain or default chain is returned with the malformed window.
4. Repeat through the validated path and assert the same field and identity.

**Expected Outcome**:

- Refused, field-named `entries.provider-a.peak.days`, delivered identity, nothing partial.
- The empty list is never read as "no day" or as "every day".

**Notes / Clarifications**:

- Falsified by reading `[]` as all seven (the tempting "absence-like" reading) (§7.2 M-5).

#### TC-WDAY-015 - Provider-entry unknown and repeated tokens are refused naming the field

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-3, NFR-4, DM-7
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-chain-resolution.test.ts`
**Tags**: @backend, @provider, @validation

**Preconditions**:

- Declarations `days: ["monday"]`, `days: ["MON"]`, `days: ["mon","mon"]`, and `days: [""]`.
- Each value is a **list**, so it reaches the parser on both the standalone and the composed path (the schema type check does not pre-empt it).

**Steps**:

1. For each declaration, parse through the standalone parser and assert `ok: false`.
2. Assert the field path is `entries.provider-a.peak.days` for each arm.
3. Assert the positive control `days: ["mon","tue"]` parses successfully, so the refusals are not caused by a broken fixture.
4. Assert `"MON"` is refused, not case-normalised: the closed set is lowercase tokens.
5. Repeat the unknown-token and repeated-token arms through the composed validated path and assert the same field path and the delivered `provider.chain.invalid` identity.

**Expected Outcome**:

- Every arm refused by field, with a positive control that proves the parser accepts a valid list.
- No token is silently dropped or case-folded.

**Notes / Clarifications**:

- Two mutations are in play: accepting an unknown token as ignored, and deduplicating instead of refusing a repetition (§7.2 M-6, M-7). The repeated-token arm must refuse, not normalise.
- A non-string element is **not** in this case: it is a semantic defect on a list whose refusal depends on the entry path (parser names it; the composed typed path refuses it at the schema). That arm is `TC-WDAY-016` per F-4 and DM-5.

#### TC-WDAY-016 - A non-list provider `days` is refused at the schema layer without a field path; a non-string element is named by the parser; `weekdaysOnly` is refused as an unknown key

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-4, DEC-8, DM-5, DM-7, NFR-4
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-chain-resolution.test.ts`, with the trusted-schema path exercised through `resolveConfig` and `invalidKey`
**Tags**: @backend, @provider, @validation, @schema

**Preconditions**:

- `days: "mon"` (a string, not a list) in one document; `days: { mon: true }` in another.
- `days: ["mon", 7]` (a list carrying a non-string element) in a third document, exercised through the standalone parser.
- A `peak` object carrying `weekdaysOnly: true` and no `days`.
- The catalog declares `days` as an optional array of strings with no default (DM-5), so the layered schema refuses a non-list value before any parser runs.

**Steps**:

1. Through `resolveConfig` — the only seam that applies the trusted schema (`resolver.ts:265,428`) — parse the non-list documents and assert refusal with the delivered configuration-invalid identity (`config.value.invalid`) and the layer identity the failure carries. `parseAndValidateProviderConfiguration` applies no schema on this branch, so it cannot observe this arm (iteration-2 nit on the schema seam).
2. Assert **no field path is required** for this arm: the case passes whether or not a path accompanies the failure, and it does not assert one.
3. Assert no partial configuration escapes: no parsed entry, chain or default chain is returned.
4. Through the standalone parser (`parseProviderConfiguration`) with the non-string-element list `["mon", 7]`, assert refusal and that the field path is `entries.provider-a.peak.days` (the parser owns the field-named class for a semantic defect in a list).
5. Assert `weekdaysOnly` is refused with the delivered `config.key.unknown` identity on the schema path, and that no `days` value is inferred from it.

**Expected Outcome**:

- A non-list `days` is refused under the delivered configuration-invalid identity with no partial configuration and no promised field path; it is never coerced to a one-element list or treated as absent.
- A non-string element on a list is refused by the parser naming the field.
- `weekdaysOnly` is refused as an unknown key with the delivered identity; it is never honoured as an alias.

**Notes / Clarifications**:

- The finding F-1 that this case used to carry is **closed** by spec revision 1.1: the refusal path is split by layer, and AC-F4-4 no longer requires a field path for the non-list arm. The case therefore asserts refusal + delivered identity + no partial configuration for the schema arm and **does not fail loudly on a missing field path**, so it cannot fail a compliant implementation; the field-path assertion is kept only on the parser arm, where the spec still requires it (§8.3).
- On the composed typed path, a non-string element is refused by the schema under the same identity rather than coerced (DM-5); the case asserts the parser-named arm, which is the stricter reading and the one the parser owns.

#### TC-WDAY-017 - The shipped default stays day-less, with its bounds and buffer unchanged

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, F-6, AC-F5-5, NFR-3, DM-6
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-chain-resolution.test.ts` (the delivered `TC-PROV-003 shipped defaults` arm that pins the four-field window today)
**Tags**: @backend, @config, @defaults

**Preconditions**:

- `resolveConfig()` with no repository sources, so the shipped `PRODUCTION_DEFAULTS` are the only values.
- The PM ruling at review iteration 1: **the shipped default stays day-less; the directive lives only in the committed document** (`F-1`, spec v1.6 is re-pinning AC-F5-5 and DM-6 to this truth). A fresh installation therefore keeps the delivered daily window.

**Steps**:

1. Parse the resolved values with `parseProviderConfiguration`.
2. Assert the `zai-coding-plan` `peak` equals exactly `{ timezone: "UTC", startSecondsOfDay: 21600, endSecondsOfDay: 36000, bufferSeconds: 7200 }` and that `Object.hasOwn(peak, "days")` is **false**: the shipped default carries no `days` member.
3. Assert the default entry set and credential set are unchanged (`["zai-coding-plan"]`, `["zai"]`), and that no other provider window exists in the shipped default.
4. Evaluate the default window on each of the seven civil weekdays with `UTC_ZONE_FACTS`, at an instant inside its bounds, and assert a park on every day: the fresh installation keeps the delivered daily behaviour.
5. Assert the resolved values carry no `days` path at all (no materialised member and no defaults-layer origin for one), so a day-less declaration is never rewritten by the defaults layer.

**Expected Outcome**:

- A fresh installation keeps the delivered **daily** 06:00-10:00Z window with its 7200-second buffer; the shipped default declares no day scope.
- The directive is stated only in `.jaiship/config.yaml` (`TC-WDAY-025`), so no adopter's day-less declaration inherits a weekday restriction from the defaults layer.

**Notes / Clarifications**:

- **F-1 flip (review iteration 1, major).** An earlier revision required the weekday set on the shipped default. Because the defaults layer is the base of every layered resolution, that made an existing day-less declaration of the shipped entry silently weekday-only — a less-restrictive-direction change that contradicted TDR-0086 C-1, NFR-3, spec §8.5 and AC-F6-1 for that entry. The PM ruled route (a): the default stays day-less. The delivered assertion is an exact `toEqual` on the four-field object, so it fails until `PRODUCTION_DEFAULTS` is corrected — the intended tripwire (M-32 names the inverse mutation).
- A `days`-bearing default cannot be detected by a standalone parse of an adopter document; the arm that catches it is `TC-WDAY-031`'s layered resolution.

#### TC-WDAY-018 - Per-profile `days: []` is refused naming `peakWindows.windows[<i>].days`

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-2, DM-7, NFR-4
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-peak-rules-schema.test.ts` (the delivered `expectRefusal` helper and its fifteen unprefixed refusal-field assertions, lines 222-410)
**Tags**: @backend, @provider, @validation

**Preconditions**:

- A profile document whose `peakWindows.windows[1]` declares `days: []` while window 0 is valid, so the index is non-zero and must appear in the path.
- A `graceSeconds` value within the derived maximum so the refusal cannot be attributed to the grace bound first.
- The delivered prefixing: `parseProfilePeakWindows` defaults its field argument to `peakWindows`, and `validate.ts` passes `peakWindows.failure.field` through unchanged to `profileInvalid(detail, field)`; the composed failure carries exactly `code`, `detail` and `field`, so the profile name appears in none of them — a pre-existing diagnostic gap this change does not touch (RR2-04).

**Steps**:

1. Parse with `parseProfilePeakWindows` and assert `ok: false`.
2. Assert the failure field is exactly `peakWindows.windows[1].days` at the parser boundary, and the same unprefixed path through the composed `parseAndValidateProfileConfiguration` (observed as `{"code":"provider.profile.invalid","field":"peakWindows.windows[1].days"}`); the profile name appears in neither member.
3. Assert the delivered `provider.profile.invalid` identity and that no partial rule set is returned.
4. Repeat with `days: []` on window 0 and assert the index tracks.
5. Assert the case reuses the suite's delivered `expectRefusal` helper rather than a fresh path literal, so the fifteen existing peak-window refusal assertions stay the single source of the prefix.

**Expected Outcome**:

- Refused with the index-bearing, **unprefixed** field path, delivered identity, nothing partial.
- The same rule is enforced on the per-profile shape as on the provider shape, through the one shared `parsePeakDays` validator rather than duplicated wording.

**Notes / Clarifications**:

- Falsified by refusing without the window index, or by treating an empty list as "unqualified" (§7.2 M-5).
- **RR1-01 (DoR iteration 1, blocking).** An earlier revision named `profiles.<name>.peakWindows.windows[<i>].days`. That path is not what the delivered parser produces: `validate.ts:895-899` forwards `peakWindows.failure.field` unchanged, so the field is `peakWindows.windows[<i>].<field>` and the profile name is not in it. This case follows the delivered contract, which is the only form that can be red/green today; spec AC-F4-2, F-4, DM-7, DEC-9, Flow 3 and §16 were re-pinned to the same form at spec 1.4 (RR1-01), and DM-7 records how the profile is identified in that failure. If the team instead chooses to *add* the profile prefix, that is a declared behaviour change with fifteen existing assertions re-pinned, and this case is updated with it — not silently.
- The delivered path does not name the profile, which is a pre-existing diagnostic gap for all peak-window refusals, not something this change introduces.

#### TC-WDAY-019 - Per-profile unknown and repeated tokens are refused naming the field

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-3, NFR-4
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-peak-rules-schema.test.ts`
**Tags**: @backend, @provider, @validation

**Preconditions**:

- `days: ["monday"]`, `days: ["sun","sun"]`, `days: ["mon","mon","tue"]` on a profile window.

**Steps**:

1. For each, parse and assert refusal at the declaring field.
2. Assert the positive control `days: ["sat","sun"]` validates, so a weekend-only window is expressible.
3. Assert a single-element list validates.

**Expected Outcome**:

- Unknown and repeated tokens refused by field; a weekend-only set accepted.
- The closed set is the same seven tokens on both shapes.

**Notes / Clarifications**:

- The weekend-only positive control is what stops a "weekday-tokens-only" implementation from passing this case; F-1 requires both shapes to express a weekend window.

#### TC-WDAY-020 - A non-list profile `days` is refused at the schema layer without a field path; a non-string element is named by the parser; `weekdaysOnly` is refused as an unknown key

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F4-4, DEC-8, DM-5, DM-7, NFR-4
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-peak-rules-schema.test.ts`, with the catalog/schema assertion in `tests/structure/provider-peak-days-contract.test.ts`
**Tags**: @backend, @provider, @validation, @schema

**Preconditions**:

- `days: { mon: true }` and `days: "mon"` on a profile window (non-list values).
- `days: ["mon", 7]` on a profile window (a list carrying a non-string element), exercised through `parseProfilePeakWindows`.
- A profile window carrying `weekdaysOnly: true`.

**Steps**:

1. Through the profile schema / composed validated path, assert the non-list documents are refused with the delivered configuration-invalid identity and that **no field path is required** for this arm; assert no partial profile or rule set escapes.
2. Assert the non-list value is never coerced to a one-element list and never read as an absent (all-seven) declaration.
3. Through `parseProfilePeakWindows` with `["mon", 7]`, assert refusal and that the field is the enclosing window's `days` (`peakWindows.windows[<i>].days`).
4. Assert the profile branch refuses `weekdaysOnly` as an unknown key with the delivered unknown-key identity.
5. Assert no window is produced with an inferred day set on any arm.

**Expected Outcome**:

- Non-list refused at the schema layer under the delivered identity, without a required field path and with nothing partial.
- A non-string element on a list refused by the parser naming the field.
- `weekdaysOnly` refused as unknown; no inference anywhere.

**Notes / Clarifications**:

- Mirrors `TC-WDAY-016` so the profile branch cannot drift from the provider branch on the layer split or on the unknown-key answer. Finding F-1 is closed at spec 1.1; the schema arm deliberately does not assert a field path (§8.3).

#### TC-WDAY-021 - Same span with different day sets validates: disjoint, overlapping-unequal, and different-span arms

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-1, DM-8, Appendix B (derived arms)
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-peak-rules-schema.test.ts`
**Tags**: @backend, @provider, @duplicate-identity

**Preconditions**:

- A profile with two windows at the same span `21600:36000`, one `days: ["mon","tue","wed","thu","fri"]`, the other `days: ["sat","sun"]`.
- Two further fixtures: the same span with `["mon","wed","fri"]` and `["mon","tue"]` (overlapping but unequal), and two windows with *different* spans and the same day set.
- A `graceSeconds` value inside the derived maximum in every fixture.

**Steps**:

1. Parse the disjoint fixture: assert `ok: true`, two windows, day sets preserved, and the derived grace maximum unchanged by the day dimension.
2. Parse the overlapping-unequal fixture: assert `ok: true` and both windows present.
3. Parse the different-span/same-set fixture: assert `ok: true`.
4. Assert the overlapping-unequal pair remains **two distinct rules** while, where both can be open at the same instant, the **first open window in declared order governs** the decision and episode (spec 1.4 F-7 limits "separate episodes" to windows that do not overlap in time). Assert the accepted pair is not merged into one rule and not refused as a duplicate.

**Expected Outcome**:

- Disjoint, overlapping-unequal and different-span declarations all validate; no ambiguity refusal fires.
- Each accepted pair remains two distinct rules; where both can be open at one instant the **first open window in declared order** governs, and separate episodes arise only for windows that do not overlap in time (spec 1.4 F-7).

**Notes / Clarifications**:

- The primary falsifier of a span-only duplicate identity: today's `seenSpans` refuses the first fixture (§7.2 M-8). The overlapping and different-span arms come from F-7 and Appendix B, not from an AC; declared in §3.1.
- **RR2-08 (DoR iteration 2, minor).** An earlier revision described the overlapping pair as producing "separate episodes" and "evaluated independently". F-7 at 1.4 reserves "separate episodes" for windows that do not overlap in time and makes the first open window govern when they do; step 4 and the expected outcome now say that.

#### TC-WDAY-022 - Same span with the same normalised day set is refused with the existing ambiguity reason

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-2, DM-8, NFR-4
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-peak-rules-schema.test.ts` (the delivered exact-duplicate refusal arm)
**Tags**: @backend, @provider, @duplicate-identity

**Preconditions**:

- Two windows, identical span `21600:36000`, both `days: ["mon","tue","wed","thu","fri"]`, differing only in `multiplier` or buffer so the objects are not literally identical.
- A second fixture with identical span and identical sets declared in a different order.

**Steps**:

1. Parse and assert refusal.
2. Assert the refusal names the offending window index and keeps the delivered ambiguity wording ("duplicates an already-declared window span" family), with no new error identity.
3. Assert the differing-buffers arm is still refused: the identity compares span plus day set, not whole-object equality.

**Expected Outcome**:

- Refused with the existing ambiguity reason naming the window.
- A genuinely identical rule cannot evade the refusal by changing its buffers or its token order.

**Notes / Clarifications**:

- Falsified by comparing whole objects (the differing-buffers arm would then validate) or by comparing day sets only without the span (§7.2 M-9).

#### TC-WDAY-023 - Absent versus explicit all-seven at the same span is refused, and the comparison is order-insensitive

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-7, AC-F7-3, DEC-7, DM-8, Appendix B
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-peak-rules-schema.test.ts`
**Tags**: @backend, @provider, @duplicate-identity

**Preconditions**:

- Window 0 with no `days`; window 1 at the same span with `days: ["mon","tue","wed","thu","fri","sat","sun"]`.
- A second fixture: window 0 `days: ["mon","fri"]`, window 1 `days: ["fri","mon"]`.
- A third fixture: window 0 absent, window 1 `days: ["mon","tue","wed","thu","fri","sat"]` (six of seven), which must be *accepted*.

**Steps**:

1. Parse the absent-versus-all-seven fixture and assert refusal with the ambiguity reason.
2. Parse the reordered fixture and assert refusal.
3. Parse the absent-versus-six fixture and assert acceptance, so the normalisation is "absent = all seven" and not "absent matches anything".
4. Assert the accepted six-of-seven pair carries **different effective day sets**: every declared list is canonicalised into its normalised form in the parsed value, while the window that declared no `days` still carries **no** `days` member — absence is never materialised into a declared all-seven, and the all-seven reading exists only as the predicate's effective set and as the evidence render. `TC-WDAY-031` step 2 asserts the same two facts from the adopter side, so the two cases cannot disagree.

**Expected Outcome**:

- Absent and explicit all-seven are the same rule and are refused; a reordering is the same rule and is refused; six-of-seven is a different rule and validates.
- Normalisation happens before comparison and is observable in the parsed value for a **declared** list; an **absent** member stays absent in the parsed value and is never rewritten to a default.

**Notes / Clarifications**:

- Falsified by comparing the declared literal (absent versus explicit all-seven would validate) and by order-sensitive comparison (§7.2 M-9). The six-of-seven arm is the anti-vacuity control: without it, "absent matches everything" would pass.

#### TC-WDAY-024 - A weekend instant creates no lane stop decision; a governed weekday instant does, with the unchanged window end

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-6, AC-F2-3, AC-F6-3, TDR-0077, DM-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/daemon-peak-window-park.test.ts` (extended), over `decidePeakStops` and the delivered rule data
**Tags**: @backend, @lane-watch, @peak-window

**Preconditions**:

- One parsed profile rule set with one window `21600:36000` and `days` naming weekdays, `graceSeconds` inside the derived maximum.
- A second rule set with the two-window weekday/weekend pair at the same span (`AC-F7-1`), window 0 weekdays, window 1 weekends.
- One lane whose recorded nomination names that profile, and no active park (`parkedRefs: []`).
- A Saturday 07:00Z instant and the adjacent Monday 07:00Z instant, both inside the interval.

**Steps**:

1. `decidePeakStops` at the Saturday instant on the **single-window** rule set: assert zero decisions, so no stop, no grace deadline and no window end are produced.
2. `decidePeakStops` at the Monday instant: assert one decision with the declared grace, the episode id from the injected factory, and `windowEnd` equal to `peakWindowEndInstantMs` for the profile's end and after-buffer.
3. Assert the provider-entry `peak` window is not consulted by the lane watch (the rule sources stay split), by giving the profile no `peakWindows` and asserting no decision even inside a provider-entry window.
4. Assert a lane nominated to a *different* profile with a day-less window still parks on Saturday, so the day dimension is per-declaration.
5. **Multi-window arm (RR1-02):** `decidePeakStops` at the Saturday instant on the **pair** rule set: assert one decision whose `windowEnd` is derived from window 1, so a weekend lane is paused by the weekend window of a legitimate same-hours pair. At the Monday instant on the same pair, assert one decision derived from window 0.

**Expected Outcome**:

- A weekend lane is not stopped by a single weekday-qualified profile window; a governed weekday lane is, with the delivered window end.
- A profile that declares the weekday window **and** the weekend window at the same hours pauses a weekend lane through the second window, because the watch skips a non-governed window and continues.
- The rule-source split is unchanged: profile windows drive the lane watch, provider-entry peaks do not.

**Notes / Clarifications**:

- The RSK-6 falsifier: a day test landed only in `evaluatePeakWindow` leaves this suite red on the Saturday arm (§7.2 M-1). Arm 4 keeps the case from passing by disabling the lane watch altogether.
- **RR1-02 (DoR iteration 1, material).** Arm 5 is the composed half of the multi-window rule that `TC-WDAY-007` steps 3-5 prove at the function boundary: an early `open: false` on the first non-governed window would leave this arm with zero decisions and redden (M-27). Without it, the weekday/weekend pair `AC-F7-1` legitimises would be representable but unable to pause a weekend lane. The rule is spec F-2 at 1.4 (RR1-02); §8.3 keeps the record.

#### TC-WDAY-025 - Each committed provider window declares 06:00-10:00 local in its own declared zone and a weekday set, and none starts earlier

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-1, DM-6
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-policy-adoption-reference.test.ts` (the delivered `EXPECTED_ENTRIES` pin, lines 155-270 and the `peak:deepseek` drift check)
**Tags**: @backend, @config, @committed-policy

**Preconditions**:

- The real `.jaiship/config.yaml`, read as text and parsed; never written.
- A helper that lists every declared provider window with its own declared zone, `startSecondsOfDay`, `endSecondsOfDay`, buffer and normalised day set.
- The declared comparison basis from AC-F5-1 at revision 1.1: each window's bounds are read **in that window's own declared zone**, which is the field's own local-second-of-day semantics, so the comparison is defined for any zone.

**Steps**:

1. Assert exactly two provider windows exist and both declare `startSecondsOfDay: 21600` (06:00 local) and `endSecondsOfDay: 36000` (10:00 local) in their own declared zone.
2. Assert every committed provider window declares a weekday day set (`mon`..`fri`).
3. Assert no committed provider-entry window declares `startSecondsOfDay < 21600`, i.e. no window starts earlier than 06:00 in its own declared zone.
4. Assert both windows declare `timezone: "UTC"`, which additionally makes 06:00-10:00 local read as 06:00-10:00Z today; a future non-UTC window stays comparable on step 1 and only this UTC assertion changes.
5. Assert `zai-coding-plan` keeps `bufferSeconds: 7200` and `deepseek` keeps `bufferSeconds: 0`.
6. Assert quotas, budgets, chains and seat declarations are unchanged from the delivered pin.
7. **Re-pin the delivered `TC-POL-CFG-009` arm in the same file** (it encodes the old daily policy and goes red at the corrected one): replace its "evaluated daily" nine-instant table so that weekday instants keep their expected open/closed answers under the corrected bounds, **Saturday and Sunday instants now read open on both entries**, and the "only newly closed interval is 04:00-06:00 UTC daily" arm becomes "the weekday 04:00-06:00 interval only, and the weekend adds no closure". Re-pin its two union-window arms (the `[3600, 14400]` legacy paid window and the `01:00–10:00` union phrase) as **retired**, and assert `deepseek`'s window is exactly `21600:36000` with a weekday set. This is an intended behaviour change, recorded as such in the arm's own comment; no arm is deleted.
8. **Make the arm's local `isClosed` helper forward `days`** (`provider-policy-adoption-reference.test.ts:1022-1034`, which rebuilds a literal from `timezone`/`startSecondsOfDay`/`endSecondsOfDay`/`bufferSeconds` only and would therefore evaluate the corrected windows day-less). Assert the helper passes `days` through to `evaluatePeakWindow` and that the Saturday/Sunday expectation is green **because of** the day set, not in spite of it; add one arm that fails loudly if the helper drops `days` again (the weekend expectation flips, which is the assertion). A helper that omits `days` makes step 7's weekend arms pass for the wrong reason, so this is part of the re-pin, not an incidental cleanup.

**Expected Outcome**:

- Both provider windows are the directive's bounds on a weekday set, read in their own zone, and the corrected `deepseek` start is 06:00 local (06:00Z today).
- No earlier-starting window survives, and the comparison needs no cross-zone conversion.
- `TC-POL-CFG-009` now states the corrected admission truth (weekday-only, Saturday open) instead of the daily truth, the retired union window is asserted as retired rather than dropped, and its local helper carries `days` so the weekend result is attributable to the day gate.

**Notes / Clarifications**:

- F-3 (the "no earlier start" comparison basis) is closed at spec revision 1.1: the basis is each window's own declared zone, so the assertion is on `startSecondsOfDay`, not on a converted UTC value. The case no longer fails on a non-UTC window; it asserts the UTC fact separately in step 4 (§8.3).
- Falsified by leaving `deepseek` at `3600` (§7.2 M-13), or by re-pinning the weekend arms while the helper still drops `days` (M-28).
- **T-2:** two delivered GH-374 arms encode the old daily policy as *expected* and turn red at the corrected policy. `TC-POL-CFG-009` is re-pinned here (it lives in this file); `TC-POL-NOM-002` is re-pinned in `TC-WDAY-028` (it lives in `provider-policy-adoption.test.ts`). Both are re-pinned as intended behaviour change, never deleted; deleting either would let the corrected policy ship with no statement of what used to be true.
- **RR1-07 arm (step 8):** the helper's literal rebuild is a hand-copied shape outside the contract, first flagged by the readiness reviewer at iteration 1; forwarding `days` is required, and declaring the helper's field list as a copy of `ProviderPeakWindow`'s is the alternative if the team prefers a typed spread.

#### TC-WDAY-026 - The directive fixture pins both committed provider windows' bounds in their own declared zone and their day sets

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-6, DM-6
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-policy-adoption-reference.test.ts`, reading the new committed fixture `tests/fixtures/provider/directive/gh-382-directive.json`
**Tags**: @backend, @config, @directive

**Preconditions**:

- A committed directive fixture recording the owner directive as data, in the same local-second-of-day basis the window field uses: `{ "providerWindows": { "startSecondsOfDay": 21600, "endSecondsOfDay": 36000, "days": ["mon","tue","wed","thu","fri"], "boundsBasis": "local seconds of day in each window's own declared zone" }, "source": "GH-382 owner directive, weekday 06:00-10:00 local" }`.
- The fixture is authored once and is the comparison basis; it is not derived from the committed policy.

**Steps**:

1. Read the fixture and the committed document.
2. For each of the two committed provider windows, assert `startSecondsOfDay` and `endSecondsOfDay` equal the fixture's bounds, compared in that window's own declared zone (no UTC conversion).
3. Assert each window's normalised day set equals the fixture's day set exactly (all five, no extras, canonical order).
4. Assert the fixture records its `boundsBasis` and provenance string, so a reader can tell it is the directive, expressed in the field's own basis, and not a snapshot of the current file.

**Expected Outcome**:

- Both windows' bounds are the directive's 06:00-10:00 in their own declared zone, so the corrected `deepseek` start is the directive's start, and both day sets are the directive's set.
- The fixture is a statement of intent; a change to the committed bounds reddens the case even if both sides were edited together, because the fixture is not regenerated from the file.

**Notes / Clarifications**:

- AC-F5-6 at revision 1.1 states the per-zone basis explicitly, which removes the cross-zone ambiguity this pin would otherwise carry (F-3, closed; §8.3).
- Two-sided edits (policy and fixture in one commit) are the residual risk of any pin; the fixture's provenance string and the review of the fixture diff are the mitigation. This is the case the AC means by "a fixture that pins the two windows".

#### TC-WDAY-027 - Every committed profile window carries a weekday day set

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-4, DM-6
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-policy-adoption-reference.test.ts` (the delivered `peakWindows` pin per profile)
**Tags**: @backend, @config, @committed-policy

**Preconditions**:

- The real committed document; both profiles (`delivery`, `paid`).

**Steps**:

1. For every profile that declares `peakWindows`, assert every window declares `days` and that the normalised set is the weekday set.
2. Assert both profiles still declare exactly two windows each, and that `graceSeconds: 300` and the derived maximum are unchanged.
3. Assert the declared bounds, multipliers and buffers are unchanged from the delivered pin (01:00-04:00Z multiplier 2; 06:00-10:00Z multiplier 3 on `delivery`, multiplier 2 on `paid`).
4. Assert both windows parse through `parseProfilePeakWindows` with no duplicate refusal, which also proves the two committed windows are not the same rule.

**Expected Outcome**:

- Every declared profile window is weekday-qualified; nothing else about the lists moved.
- The parsed rule sets load, so the committed declaration is not merely textually right.

**Notes / Clarifications**:

- Falsified by leaving one of the two windows in either list day-less (§7.2 M-14). The 01:00-04:00Z window is kept by PM ruling and is stricter than the directive; the case pins it as declared rather than judging it.

#### TC-WDAY-028 - A weekday 07:00Z resolve under the committed policy parks the chain; a weekday 02:00Z resolve does not

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, F-6, AC-F5-2, AC-F5-1, AC-F6-3, DM-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-policy-adoption.test.ts` (the delivered scratch-checkout harness: byte copy of `.jaiship/config.yaml`, injected clock, injected clear-quota transport, injected credential port, temporary state root), including the delivered `TC-POL-NOM-002` arm in the same file
**Tags**: @backend, @composed-edge, @committed-policy, @eligibility

**Preconditions**:

- A scratch checkout under `tmp/tmpdir` holding a byte copy of the real `.jaiship/config.yaml`; the real file is never written.
- A clear quota transport for `zai-coding-plan` and a clear deepseek watch, so no quota park interferes.
- A weekday instant at 07:00Z and a weekday instant at 02:00Z, plus a weekday 05:00Z instant for the nomination arm.

**Steps**:

1. Run `provider resolve` at 07:00Z and assert the decision is a `peak-window` chain park with no provider selected, with the two windows' conditions both parked.
2. Read the parks, skipped facts and announcement codes: assert `peak-window` conditions and `provider.peak.parked`, and no paid substitution.
3. Run `provider resolve` at 02:00Z on a weekday: assert no `peak-window` condition on either provider and a provider selected, which is the corrected `deepseek` start observable end to end.
4. Run the 07:00Z case twice and assert identical decisions, parks and evidence.
5. **Re-pin the delivered `TC-POL-NOM-002` arm** (it asserts every profile refuses at weekday 02:00Z and 05:00Z — precisely the defect this change fixes): at **02:00Z on a weekday** assert `nominateProviderProfile` succeeds and `provider profile resolve --json` selects a profile instead of refusing `provider.profile.unavailable`; at **05:00Z on a weekday** assert `delivery` is ineligible from the parked subscription window while `paid` (deepseek only) is **eligible** and selected, with the blocker still naming `kind: "condition"`, `value: "peak-window"`. Keep the noon-success control. The arm's comment records the change of expected truth; no assertion is deleted without a replacement.
6. **Restore the inside-the-window refusal arm (F-2).** At a **weekday 07:00Z** instant — inside the directive's own window, where *every* declared provider is parked — assert `provider profile resolve --json` exits `2` with `provider.profile.unavailable`, and assert the eligibility rendering **verbatim**: `["delivery:ineligible:condition+condition", "paid:ineligible:condition"]`, with two `condition` blockers on `delivery` and one on `paid`, each naming `value: "peak-window"`. The `+` is the delivered multi-blocker join (`engine.ts:199`); this arm is the tree's only assertion of it, and losing it lets the join change to `|` without a red suite. The corrected 02:00Z/05:00Z behaviour from step 5 stays: this arm is *added*, not a revert.

**Expected Outcome**:

- A weekday 07:00Z parks the chain; a weekday 02:00Z does not.
- The 02:00Z arm is the end-to-end falsifier of the stale `deepseek` bound: a 01:00Z start parks there.
- The nomination truth table states the corrected behaviour: no weekday 02:00Z refusal, a 05:00Z mixed-profile refusal with a paid profile available, a weekday 07:00Z full-chain refusal with the delivered `+`-joined multi-blocker string, and eligibility still consuming recorded unavailability only.

**Notes / Clarifications**:

- Falsified by a daily committed window (the weekend arm `TC-WDAY-029` catches that) and by the uncorrected `deepseek` start (this arm catches it). Both are needed; see §7.2 M-13, M-15.
- Both committed windows declare `UTC`, so the 02:00Z instant is 02:00 local in each window's own declared zone and the arm needs no conversion; the AC-F5-1 own-zone basis (`TC-WDAY-025`) is what keeps this arm meaningful if a window later declares another zone.
- **T-2:** `TC-POL-NOM-002`'s 02:00Z and 05:00Z expectations invert at the corrected policy. Step 5 re-pins them as the intended change (02:00Z now resolves; 05:00Z refuses only the mixed profile and offers `paid`), and the `TC-WDAY-037` negative control still holds the all-providers rule fixed, so the re-pin cannot be read as a relaxation.
- **F-2 (review iteration 1, minor).** Step 5's re-pin replaced the base arm wholesale, which also dropped the tree's only assertion of the `+`-joined multi-blocker eligibility string. Step 6 restores it at weekday 07:00Z — the one instant where every declared provider parks — without reverting the corrected arms; M-33 names the join change it now catches.

#### TC-WDAY-029 - Saturday and Sunday 07:00Z resolve to the first eligible provider, the subscription rail

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, F-1, AC-F5-3, DM-6
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-policy-adoption.test.ts`, same harness
**Tags**: @backend, @composed-edge, @weekend

**Preconditions**:

- The committed policy's default chain (`subscription-first`: `zai-coding-plan`, then `deepseek`) in the scratch checkout.
- A Saturday 07:00Z instant and a Sunday 07:00Z instant.
- The `zai-coding-plan` quota watch answering clear (an injected transport, not a live call).

**Steps**:

1. Run `provider resolve` at the Saturday instant and assert the selected provider is `zai-coding-plan`, with an empty `skipped` list.
2. Repeat at the Sunday instant with the same expectation.
3. Assert no park record is produced for either instant, so the weekend resolve is not a park-then-fallthrough.
4. Assert the selection is the *first* chain entry and not a paid fallback: `allowPaidFallback` is unchanged and the paid entry is not selected.

**Expected Outcome**:

- Both weekend instants resolve to the subscription rail with no park.
- The selection is the chain's first eligible entry, which is what "first eligible provider" means under the committed policy.

**Notes / Clarifications**:

- The primary ticket-acceptance arm. Falsified by a daily committed window (parks on Saturday) and by a chain order change (§7.2 M-13, M-15).

#### TC-WDAY-030 - A Sunday resolve from the committed policy alone, with no operator overlay present

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-5, AC-F5-7, AC-F5-3, spec §18, NG-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-policy-adoption.test.ts`, scratch checkout with `enableProjectLocalConfig` semantics that find no overlay
**Tags**: @backend, @composed-edge, @operator-handoff

**Preconditions**:

- A scratch checkout containing the committed `.jaiship/config.yaml` and **no** `.jaiship/config.local.yaml`.
- The Sunday 07:00Z instant.
- A documented precondition in the case header stating that the overlay's retirement on the operator host is a merge act (spec §18), so this case proves the *committed-policy-alone* half of AC-F5-7.

**Steps**:

1. Assert the acquisition reports no local overlay (the same way the delivered `provider-policy-adoption-reference` case asserts "no prior read").
2. Run `provider resolve` at the Sunday instant and assert the subscription rail is selected with no park.
3. Assert the effective values come from the committed layer only, by reading the configuration provenance for the two peak windows and asserting the committed layer is their origin.
4. Assert the same run with a synthetic narrowed overlay present would differ, so the case is not passing because overlays are ignored outright. (The synthetic overlay is written to the scratch checkout only.)

**Expected Outcome**:

- On a Sunday, the committed policy alone selects the subscription rail, so retiring the operator overlay cannot change the answer.
- Provenance shows the committed layer as the origin, not an overlay or a default.

**Notes / Clarifications**:

- **Declared boundary.** The overlay's physical retirement is an operator act (spec §18, NG-5) and is not a committed-tree change; no case asserts the operator's file system. This is the compensating check named in §1.2 and §8.2; the AC-F5-7 wording half was finding F-3, closed at spec 1.1 (§8.3), and the boundary itself is unchanged by that closure.

#### TC-WDAY-031 - A day-less adopter configuration validates unchanged and parks on all seven days

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, F-1, AC-F6-1, AC-F1-3, NFR-3
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-peak-days.test.ts`, using the adopter-shaped fixture `tests/fixtures/provider/config/adopter-dayless.yaml` (a provider entry plus a profile with `peakWindows`) that declares no `days` anywhere, **and** `resolveConfig` over a real layered document for the layered-resolution arm
**Tags**: @backend, @compatibility, @adopter, @layered-config

**Preconditions**:

- The committed fixture `tests/fixtures/provider/config/adopter-dayless.yaml`, in which no window, on either shape, declares `days` — a copy of the delivered pre-change shape, so the fixture is the adopter's declaration and not a paraphrase.
- Seven instants, one per civil weekday, inside the declared intervals, with `UTC` zone facts.
- For the layered arm, an adopter document that **overrides only the shipped window's hours**: `provider.entries.zai-coding-plan.peak = { timezone: "UTC", startSecondsOfDay: 0, endSecondsOfDay: 86399, bufferSeconds: 0 }`, with no `days` anywhere, resolved through `resolveConfig({ sources: [...] })` so the shipped `PRODUCTION_DEFAULTS` are the base layer and the adopter document is the overlay. This is the shape the reviewer's probe used and the shape every pre-change declaration of the shipped entry has.

**Steps**:

1. Validate the configuration through `parseAndValidateProviderConfiguration` and `parseAndValidateProfileConfiguration`; assert `ok: true`.
2. Assert the parsed windows carry no `days` member: absence is preserved, never materialised into a declared all-seven at the document or parse layer (the all-seven reading belongs to the predicate and the evidence render, which `TC-WDAY-003` and `TC-WDAY-012` assert). `TC-WDAY-023` step 4 asserts the complementary half — a declared list *is* canonicalised in the parsed value.
3. Evaluate each window on each of the seven days and assert a park on every day inside its bounds.
4. Assert the derived grace maximum and the duplicate identity produce the same answers as the delivered pre-change behaviour for this configuration.
5. **Layered-resolution arm (F-1).** Resolve the hours-only adopter document through `resolveConfig` with `PRODUCTION_DEFAULTS` as the base, then parse the resolved values. Assert the resolved `zai-coding-plan.peak` equals the adopter's four fields and carries **no `days` member** — the defaults layer does not inject one. Assert `origins` contains no defaults-layer origin for any `days` path. Evaluate the resolved window at **Saturday 02:00Z** (inside the adopter's hours, second-of-day 7200) and assert `{ status: "parked" }`; this is the assertion that fails when the shipped default carries a weekday set.
6. **Positive control for the layered arm:** resolve a second adopter document that *does* declare `days: ["mon","tue","wed","thu","fri"]` on the same hours, and assert the resolved window is weekday-only (Saturday clear). This keeps arm 5 from passing because the overlay was ignored altogether.

**Expected Outcome**:

- The configuration validates unchanged and every window still parks every day.
- Absence is preserved as absence end to end (contract, parse, evaluation), so no defaults-layer origin appears.
- A day-less declaration that merely overrides the shipped window's hours resolves day-less and parks on a Saturday: the defaults layer contributes no day scope, which is exactly what `F-1` proved missing.

**Notes / Clarifications**:

- The adopter-compatibility guarantee (C-1, NFR-3). Falsified by materialising a default day set at parse time or in the catalog (`default:` on `days`), which arm 2 and the catalog case `TC-WDAY-033` catch (§7.2 M-3).
- **F-1 (review iteration 1, major).** A standalone parse of an adopter document cannot observe the defaults merge, so the earlier revision could not catch a `days`-bearing shipped default: the silent weekday-only inheritance was invisible. Arms 5-6 resolve through the real layered configuration and are the arm the review asked for; M-32 names the mutation. The layered arm is why `TC-WDAY-017`'s flip and this case are a pair — the default pin proves the declaration, this arm proves its effect through resolution.

#### TC-WDAY-032 - A day-qualified park keeps the delivered interval, named expiry, cause, kind and announcement code

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-6, AC-F6-2, DM-3, NG-8
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-peak-days.test.ts`, mirroring the delivered `TC-PROV-011` boundary matrix with a weekday day set added
**Tags**: @backend, @regression, @peak-window

**Preconditions**:

- A weekday-qualified window with `startSecondsOfDay: 21600`, `endSecondsOfDay: 36000`, `bufferSeconds: 7200`, so the effective start clamps and is non-trivial.
- Instants at 03:59:59Z, 04:00:00Z, 09:59:59Z and 10:00:00Z on a governed weekday.

**Steps**:

1. Evaluate the four instants and assert clear, parked with `waitSeconds` 21600, parked with `waitSeconds` 1, and clear, matching the delivered half-open `[max(0, start - buffer), end)`.
2. Assert `cause`/`kind` is `peak-window`, `announcementCode` is `provider.peak.parked`, and `expiresAtMs` is 10:00Z.
3. Add a buffer-crossing-midnight window with a weekday set and assert the clamp to the day boundary is unchanged.
4. Assert the single cause is `peak-window` when combined with a shorter quota park, so the MAX/tie rule is untouched.

**Expected Outcome**:

- Adding days changes only *whether* the day is governed; everything about an open governed window is delivered behaviour.
- No new cause, kind, code or expiry rule appears.

**Notes / Clarifications**:

- Falsified by changing the interval, the expiry derivation, or the identity while adding the day gate (§7.2 M-11). The day gate must be additive, not a re-implementation.

#### TC-WDAY-033 - The additive contract, catalog and allowlist growth, with no required key and no default

**Scenario Type**: Contract
**Impact Level**: Important
**Priority**: High
**Related IDs**: DM-1..DM-5, NFR-3, NFR-5, NFR-6
**Test Type(s)**: Contract, Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-peak-days-contract.test.ts` (new), reading the three contract modules and the catalog with the TypeScript AST, following the `provider-peak-rules-schema.test.ts` precedent, plus the export-surface pins in `tests/structure/port-contract-inventory.test.ts`, `tests/structure/provider-contract.test.ts`, `tests/structure/content-inventory.test.ts` and the two barrels (`contracts/index.ts`, `provider/index.ts`)
**Tags**: @backend, @contract, @schema, @exports

**Preconditions**:

- The source of `packages/core/src/contracts/provider.ts`, `contracts/provider-profile.ts`, `contracts/index.ts`, `provider/index.ts`, `config/catalog.ts`, and the generated `packages/core/dist/config/config.schema.json`.
- **An explicit `TMPDIR=$PWD/tmp/tmpdir pnpm build` before the case runs.** A targeted `bun test` runs no `pretest`, so without the build the case would read a stale or absent `dist` artifact and pass or fail for the wrong reason. The build is part of the case's command (§7.3), not an assumption.

**Steps**:

1. Assert `ProviderPeakWindow`'s member set is exactly `{ timezone, startSecondsOfDay, endSecondsOfDay, bufferSeconds, days? }` and `days` is optional; assert `ProviderProfilePeakWindow` likewise gains only `days?`.
2. Assert `PARK_EVIDENCE_FIELDS` has 15 entries including `days`, `ANNOUNCEMENT_EVIDENCE_FIELDS` has 18, and the bound constants are still 20 and 1024.
3. Assert `ProviderParkEvidence.days` is optional and typed as a readonly list of the closed token union.
4. Assert the catalog declares `days` as an optional `array` of `string` with **no** `default`, on both `PROVIDER_PEAK` and `PROVIDER_PROFILE_PEAK_WINDOW`, and that the **freshly built** generated JSON schema carries the same, including a typed item schema and no `required` entry for `days` — the shape that makes the delivered schema layer, not the parser, the refuser of a non-list value (DM-5, DM-7).
5. Assert the closed day-token vocabulary is exactly seven tokens and is declared once as one exported tuple in `packages/core/src/contracts/provider.ts` (the contracts module is where a closed vocabulary lives, spec §16), imported by both parsers and by the predicate, with no second literal list anywhere.
6. Assert the additive export shape **module by module**, because each pin inventories one directory: `tests/fixtures/ports/v1-contract-inventory.json` and `tests/fixtures/provider/contract-inventory.json` both pin `packages/core/src/contracts/*.ts` only, so each gains **exactly one** name — `PROVIDER_PEAK_DAYS` — and nothing else; `packages/core/src/contracts/index.ts` re-exports that constant; `packages/core/src/provider/index.ts` re-exports `peakDayGoverns` and `parsePeakDays`; and the `EXECUTABLE_ALLOWANCES` row for `core/src/provider/peak.ts` in `content-inventory.test.ts` lists those two names, while the `core/src/contracts/provider.ts` row lists the constant. Assert that neither JSON inventory names a `provider/peak.ts` symbol (they do not scan that directory) and that neither allowance row names a symbol its file does not declare.

**Expected Outcome**:

- Only optional members were added; no key was made required, retyped or removed; no default was invented; the allowlist grew by exactly one.
- The freshly built schema artifact agrees with the catalog source, and each export pin agrees with the live surface of the module it inventories, in both directions: the JSON inventories see exactly the one contracts symbol, the `peak.ts` allowance row and the provider barrel see exactly the two `provider/peak.ts` symbols.

**Notes / Clarifications**:

- Falsified by a required `days`, a `default`, a second hand-written token list, an allowlist that grew by two, or an export added without updating the inventories and the executable allowance (§7.2 M-5, M-16, M-24).
- The two contract inventories are independent expectations, not generated files: updating one and not the other is the most likely slip, which is why the case reads both. The executable allowance is the third pin: a new exported runtime symbol in an allowed file must be added to that file's allowance list or `content-inventory` fails, so the case asserts the allowance explicitly rather than relying on the failure.

#### TC-WDAY-034 - No new closed-set value, no identifier coined with "project", and exactly three sanctioned exported symbols

**Scenario Type**: Contract
**Impact Level**: Important
**Priority**: High
**Related IDs**: NFR-6, NG-3, ODR-0006/ODR-0007
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-peak-rules-schema.test.ts` (extended), reusing the delivered `tests/checks/forbidden-literals.test.ts` and `new-code-naming` conventions
**Tags**: @backend, @vocabulary, @governance

**Preconditions**:

- The delivered closed sets: park causes, condition kinds, skip reasons, announcement codes, error identities, record kinds, schema identifiers, exit codes.
- The list of files this change touches (from the plan, not from a diff): contracts, `peak.ts`, `daemon-peak-pause.ts`, both parsers, catalog, defaults, the committed policy, the fixtures and the tests.

**Steps**:

1. Assert the closed-set snapshots are unchanged (no added or removed value), with `days` absent from every vocabulary set (it is a data field, not a kind).
2. Assert no new error identity appears in the error table and no new announcement code appears.
3. Scan the **newly coined identifiers** of this change (the three new exports and any new private helper this change introduces) for the token "project", case-insensitive as a word, asserting zero occurrences. Pre-existing occurrences in touched files are not the change's and are not in scope (RR1-08); a touched file that already contains the word is reported to review rather than silently accepted as a pass.
4. Assert the change adds **exactly three** exported runtime symbols and no fourth, as sanctioned by the PM at DoR iteration 1: (a) `PROVIDER_PEAK_DAYS`, the closed token tuple in `packages/core/src/contracts/provider.ts`, re-exported through the contracts barrel; (b) `peakDayGoverns`, the pure predicate in `packages/core/src/provider/peak.ts`; and (c) `parsePeakDays`, the shared day-list validator, also in `provider/peak.ts`. `days` is a member on two window types and one evidence type, **not** an export, and must not be counted as one. The shared validator is explicitly **allowed**: two private copies (one per parser) are rejected, because a duplicated day-list rule is exactly the drift the one-predicate rule exists to prevent. The selected names are those three. The case computes the export diff **per module**: `contracts/provider.ts` gains exactly `PROVIDER_PEAK_DAYS` (the one contracts-tier addition, pinned by both JSON inventories and the contracts barrel), and `provider/peak.ts` gains exactly `peakDayGoverns` and `parsePeakDays` (pinned by that file's executable-allowance row and the provider barrel, not by the JSON inventories, which never scan `provider/`). A contracts symbol in the `peak.ts` allowance row, or a `peak.ts` symbol in a JSON inventory, is a failure (`TC-WDAY-033`).

**Expected Outcome**:

- Vocabulary economy: nothing added to any closed set, and no "project" identifier.
- Exactly three new public names (one constant, one predicate, one shared validator), all registered in the export surface the structure suite already pins, and no fourth helper exported for convenience.

**Notes / Clarifications**:

- Falsified by adding a `peak-window-day` condition kind, a new error identity for the day refusal, a new public subpath, duplicating the day-list rule privately in the two parsers, or exporting a fourth helper alongside the three (§7.2 M-20, M-24).
- **RR1-03 (DoR iteration 1, material; PM ruling).** An earlier revision said "exactly two" and thereby forbade the shared validator, while plan phase 3 expected one parser helper to be reused. The ruling sanctions three: `PROVIDER_PEAK_DAYS`, `peakDayGoverns`, `parsePeakDays`. A fourth export still fails the case and must be justified in review rather than absorbed.

#### TC-WDAY-035 - Purity and hermeticity: no `Intl`, ambient clock, environment, filesystem or network read; canaries zero

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: NFR-1, NFR-2, NFR-8, NFR-9
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/peak-pause-hermetic.test.ts` (the watched-file list gains the new suite and any new fixture) plus `tests/checks/provider-hermetic.test.ts` (its `provider-*.test.ts` glob picks the new behaviour suite up automatically)
**Tags**: @backend, @hermetic, @purity

**Preconditions**:

- The delivered ambient-globals AST guard already bans `process`, `Bun`, `Deno`, `setTimeout`, `setInterval`, `fetch`, `Intl`, `Date.now` and `Math.random` over `packages/core/src/{contracts,domain,app,config,branding,provider}`. It does **not** ban `new Date(ms).getUTCDay()`-class calendar reads.
- Armed canaries: a `spyOn(globalThis, "fetch")` spy (the compliant form; the literal string `globalThis.fetch` trips the provider-hermetic source scan), a credential port whose `resolve` throws, and a sleep port that records calls (iteration-2 nit on the canary seam).

**Steps**:

1. Source-scan `peak.ts` and `daemon-peak-pause.ts`: assert no `getUTCDay`, `getUTCDate`, `getDay`, `getTimezoneOffset`, `toLocale`, `toDateString`, `Intl`, `process`, `Bun`, `Date.now`, `new Date(` in a day-verdict position; assert the only `new Date(...)` uses are the delivered `toISOString()` renders on an already-derived instant.
2. Assert the weekday **arithmetic** (the `% 7` normalisation, the `86 400` day division, the `(D + 3) mod 7` offset) appears in exactly one module, `provider/peak.ts`, and that `daemon-peak-pause.ts` imports `peakDayGoverns` rather than computing the weekday itself. The **closed token vocabulary is not in `peak.ts`**: per spec §16 a closed vocabulary lives in `packages/core/src/contracts/provider.ts`, so the scan asserts one exported tuple (`PROVIDER_PEAK_DAYS`) there, imported by `peak.ts` and by both parsers, and asserts that no second literal list of the seven tokens exists in the tree. The shared day-list validation lives once in `parsePeakDays` (`provider/peak.ts`) and is called by both parsers; the scan asserts no second copy of the empty/unknown/repeated-token rule.
3. Add the new suite and the probe fixture to the watched-file list and assert the list covers every file the new suites drive; the probe fixture must therefore also stay free of `process.env` and of the banned network/child-process literals, which `TC-WDAY-008` already requires.
4. Run a park and a lane-watch pass with the canaries armed; assert zero fetch calls, zero credential resolutions and zero sleeps.
5. Assert the scan has a mutation control (a planted `getUTCDay` in a scratch copy of the module is reported), so the scan cannot pass vacuously.

**Expected Outcome**:

- The day predicate reads only the injected facts; the ambient guard plus these bans cover the calendar-read classes the AST guard misses.
- One home for the weekday arithmetic, one home for the closed token vocabulary (contracts), and the canaries record nothing.

**Notes / Clarifications**:

- The purity half of `AC-F2-4`. The mutation control follows the delivered `tests/checks/**` convention: a guard that cannot fail is not evidence.

#### TC-WDAY-036 - The domain->provider exception still enumerates only `provider/peak.ts`, with a firing negative fixture

**Scenario Type**: Contract
**Impact Level**: Critical
**Priority**: High
**Related IDs**: spec §7.1, §21, RSK-7, NFR-8, DM-3
**Test Type(s)**: Contract, Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/boundaries/fixtures/cases.ts` and `tests/boundaries/fixture-registry.json` (extended) for the fixture arms, **plus `tests/boundaries/boundaries.test.ts` (extended) for the rule-shape and real-import assertions** (steps 1 and 5); executed with the fixture-coverage meta-check
**Tags**: @backend, @boundaries, @dependency-matrix

**Preconditions**:

- `.dependency-cruiser.cjs`'s `tier-domain-not-provider` rule with its file-level `pathNot: ^packages/core/src/provider/peak\.(ts|js)$` exception and its comment enumerating the helpers.
- The delivered fixtures: `tier-domain-provider` (imports `../provider/index.js`, must violate) and `tier-domain-provider-peak-boundary` (imports `../provider/peak.js`, must be clean).
- `tests/boundaries/boundaries.test.ts` already loads the production config through `createRequire` into a `config.forbidden` array, so steps 1 and 5 execute there rather than in the fixture list. Its local `ForbiddenRule` type covers `from.pathNot` only and must gain `to?: { path?: string | RegExp; pathNot?: string | RegExp }` for step 1; the shape is read from the same object the fixtures cruise against, so the assertion is not a second copy.

**Steps**:

1. **In `tests/boundaries/boundaries.test.ts`:** assert the rule still exists, has severity `error`, and its `to.pathNot` is exactly `["^packages/core/src/provider/peak\\.(ts|js)$"]`, i.e. it still names only `peak.(ts|js)` and enumerates no other provider module.
2. Assert the firing negative fixture still violates and the clean control still passes (`cases.ts` + `boundaries.test.ts` runner).
3. Add a second firing fixture that imports a *different* provider module (`../provider/peak-rules.js`) from a domain probe and assert it violates under the same rule, so "closed except by name" is proven for a second module and not only for the barrel.
4. Assert the fixture-coverage meta-check reports a failing fixture for the rule.
5. **In `tests/boundaries/boundaries.test.ts`:** read the real import specifier in `packages/core/src/domain/daemon-peak-pause.ts` and assert it is exactly `../provider/peak.js` (and that the names it takes from that module include the shared predicate), so a predicate moved to a new provider module fails here rather than silently escaping the exception.

**Expected Outcome**:

- The exception stays enumerated by file name with a firing negative fixture; the new helper is covered because it lives in `peak.ts`.
- A new provider module imported by the domain tier is a boundary violation, not an implicit extension, and the rule-shaped and real-import assertions have an executing home rather than living only in this plan.

**Notes / Clarifications**:

- RSK-7's tripwire. The spec requires the matrix and fixture to stay correct by name; moving the predicate into `provider/peak-days.ts` would be the single easiest way to break the edge, and arm 5 fails on it.
- Steps 1 and 5 were assertions without an executing home in revision 1.1 (T-4); they are homed in `boundaries.test.ts`, which already owns the production-config read. The fixture list stays the home for arms 2-4.

#### TC-WDAY-037 - A peak-parked declared provider still makes its profile ineligible; no day branch entered eligibility

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: High
**Related IDs**: DEC-4, spec §5.2, NG-1 (derived negative control)
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-profile-selection.test.ts` (extended, reusing `mixedChain`, `available`, `exhausted`)
**Tags**: @backend, @eligibility, @cost-gate

**Preconditions**:

- A profile declaring two providers; one is parked with `peak-window` (a weekday park), the other available.
- A second profile declaring only the available provider.

**Steps**:

1. Call `selectProfile` and assert the two-provider profile is ineligible and the narrow profile is selected.
2. Assert the refusal is the delivered identity and wording, with no day or peak special case.
3. Assert that a *weekend* clear of the same provider makes the profile eligible, so the eligibility gate follows recorded unavailability and nothing else.
4. Source-assert, on **code identifiers only** (prose and comments excluded), that `packages/core/src/provider/profile.ts` contains no `days` or `weekday` token and imports nothing from `./peak.js`. Do not assert an absolute absence of the word `peak`: the file already mentions it in comments at lines 127 and 433, and a "gained no" diff assertion is excluded by §1.2 (RR2-05).

**Expected Outcome**:

- The all-providers rule is unchanged and a weekday park still gates the profile that declares the parked provider.
- Eligibility has no day dimension: it consumes recorded unavailability only.

**Notes / Clarifications**:

- A negative control, not a delivery: it exists so that a future relaxation motivated by this change fails here. Falsified by any "at least one provider available" or "ignore peak parks for eligibility" change.

#### TC-WDAY-038 - The change's changeset is present and classified as release-affecting

**Scenario Type**: Happy Path
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: spec §7.1, §18, TDR-0083
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/changeset-additivity.test.ts` (existing validator, no code change) plus `scripts/checks/changeset-precheck.ts` inside `pnpm check`
**Tags**: @backend, @release-gate

**Preconditions**:

- `.changeset/gh-382-peak-window-day-scope-minor.md` committed before the first gate run.
- The pinned baseline `tests/fixtures/pins/changeset-baseline.json` unchanged.

**Steps**:

1. Run the additivity suite: assert the pinned digests are unchanged, at least one addition exists over the pin, and the addition declares the five fixed packages at `minor` with `@delivery-os/testkit` absent and a non-empty body.
2. Run `bun run scripts/checks/changeset-precheck.ts` with the change present: assert it does not refuse for a missing changeset.
3. Assert no `package.json` version and no lockfile entry was hand-edited (the additivity suite's version-equality clause).

**Expected Outcome**:

- The changeset exists, is classified release-affecting, and the pre-check passes; the bump belongs to the changeset, not to a hand edit.
- No second changeset and no pinned-digest rewrite.

**Notes / Clarifications**:

- The gate's exit codes are meaningful: exit 1 for a missing changeset means no test ran on that arm, so a green battery in that state would be misread. This case exists so the precondition is checked rather than assumed.

#### TC-WDAY-039 - The GH-374 documentation truth table is re-pinned without weakening its guard

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: spec G-7, DEC-11, NFR-10, spec §22, AC-F5-1 (the committed policy the pages must state)
**Test Type(s)**: Contract
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/doc-conformance.test.ts` (extended — the `GH374_TRUTH_ROWS`, `GH374_CLOSED_PAGE_SET` and `GH374_RETIRED_CLAIMS` block and its "four pages state the required sentences" case)
**Tags**: @backend, @docs, @truth-table

**Preconditions**:

- The delivered GH-374 block in `tests/checks/doc-conformance.test.ts`: four `GH374_TRUTH_ROWS` (the parks guide among them), the eight-page `GH374_CLOSED_PAGE_SET`, the twelve-entry `GH374_RETIRED_CLAIMS`, the `GH374_DELTA_MARKERS` carve-out, the retired-claim count assertion (`toBeGreaterThanOrEqual(12)`), and `gh374Violations(pageText)`.
- The corrected committed policy: both provider windows 06:00-10:00 local on weekdays, both profile window lists weekday-qualified, `deepseek` corrected. At that policy "weekday-only peak"/"weekdays only" are **true**, and "closes admission **every day** from 01:00 to 10:00 UTC" and the paid rail's `01:00–10:00` **union window** are **false** (spec E-14, E-15).
- The reconciled documentation surfaces for this obligation, split by author (spec §22, NFR-10): the **delivery commit** re-pins the table together with the pages it pins — `doc/guides/provider-conditions-and-parks.md`, `feature-provider-engine.md`, `feature-provider-profiles.md`, `feature-peak-pausing.md` and `doc/spec/features/feature-config-layer.md` — and checks `doc/00-index.md`, which is inside the closed page set (so a retired claim there fails the scan) even though no `required` row addresses it. The `system_spec_update` residual (`@doc-syncer`, plan phase 8) then reconciles the pages the table does **not** pin — `feature-dispatch-engine.md`, `doc/spec/features/feature-resident-daemon.md` and `doc/overview/glossary.md` — plus the conditional `doc/spec/nonfunctional.md` entry spec 1.5 adds to the documentation lists (RR1-09, RR2-07), and verifies every pinning suite stays green without further edits.
- The truth table's **checked set** is all eight closed pages: the three guides (`provider-conditions-and-parks`, `opencode-model-configuration`, `zai-peak-hours-hook`), `feature-provider-profiles.md`, `doc/00-index.md`, `feature-provider-engine.md`, `feature-peak-pausing.md` and `feature-config-layer.md`. Only the parks guide carries `required` phrases; the other seven are scanned for retired claims.

**Steps**:

1. Assert the parks-guide row's `required` no longer contains `"closes admission **every day** from 01:00 to 10:00 UTC"` and no longer contains the `"01:00–10:00"` union-window phrase, and that its `required` set is non-empty and still names the corrected weekday-only admission statement and the committed-policy sentence (the row still checks the page's substance).
2. Assert the parks-guide row's `stale` no longer lists `"weekday-only peak"` (it is now true), while its other stale phrases remain.
3. Assert `GH374_RETIRED_CLAIMS` no longer contains `"weekday-only peak"` or `"weekdays only"`, and that **every other previously retired claim is still present** — the removed set is exactly those two, so the guard was narrowed by the truth change and not by convenience.
4. Assert `GH374_CLOSED_PAGE_SET` is unchanged: exactly the same eight page ids, so no page left the closed set and the retired-claim scan still covers every page it covered before.
5. Assert the guard still **fires** on the remaining claims in both directions: an injected remaining retired claim (for example `"provider policy is undeclared"` on `doc/00-index.md`) yields `retired claim present: …`; an injected remaining stale phrase on the profiles page yields `stale phrase present: …`; a removed corrected sentence yields `missing required phrase: …`. Assert the stale-phrase, required-phrase and non-vacuity controls are all still present — none is deleted (NFR-10).
6. Assert the delta carve-out does not swallow the newly true claims: no `GH374_DELTA_MARKERS` entry contains `weekdays only` or `weekday-only`, so a page cannot state them under a delta marker and be treated as history. If the guide records the change as a delta line, assert the added marker is registered and that it masks no retired claim.
7. Assert the non-vacuity count is **re-pinned to the new count, not relaxed** (NFR-10): `GH374_RETIRED_CLAIMS` has exactly **10** entries — the delivered 12 minus exactly the two now-true claims — asserted as an exact value, and the load-bearing claims (`provider policy is undeclared`, `profile peakWindows drive the admission gating`, `the hook decides when delivery waits`) are still enforced. A bare `>= 1` bound, a lowered `>= 10`, a dropped assertion or a removed control fails.
8. Assert the re-pinned `required` phrases match the delivered policy word for word (NFR-10): every phrase the parks-guide row requires is a verbatim substring of the reconciled page after whitespace flattening, so the table cannot require a sentence the page does not state.
9. **Superseded statements become `stale`, not merely un-required (F-3).** The four guide phrases this change supersedes must appear in the parks-guide row's `stale` list **and** be gone from `required`: (a) `"closes admission **every day** from 01:00 to 10:00 UTC"`; (b) the buffered-plus-paid union-window phrase `"the subscription's buffered peak `[04:00, 10:00)` plus the paid rail's `01:00–10:00` union window"`; (c) `"only newly closed **time-of-day interval** is exactly 04:00–06:00 UTC"`; (d) the `"weekends and the Chinese public holidays"` pause sentence. Assert a page that states the weekday-only truth **and then one of them** fails by name with `stale phrase present: …` (the reviewer's own mutation: two injected sentences passed every guide-reading suite). `GH-350`'s block in the same file is the precedent: its retired counts became stale phrases rather than being dropped. This is a coder edit to `tests/checks/doc-conformance.test.ts`; a re-pin that only deletes from `required` is incomplete.

**Expected Outcome**:

- The truth table states the corrected policy: no daily admission requirement, no union window, and the weekday-only claims are no longer retired.
- The four superseded statements are **stale** as well as un-required, so a page that mixes the new truth with the old policy fails by name in both directions.
- The guard keeps its coverage and its firing behaviour: the same eight pages, exactly two claims removed, the count assertion re-pinned to exactly ten, both-directions failures by name, every control retained, no delta-marker escape, and required phrases that match the pages verbatim.

**Notes / Clarifications**:

- **Why a new case.** The table re-pin is a distinct obligation with its own observable (the three arrays, the count assertion and the guard's firing behaviour) and its own file; no existing case owns `doc-conformance.test.ts` or documentation truth, and folding it into `TC-WDAY-034` (code vocabulary) would conflate two different closed sets. `TC-WDAY-039` is therefore added rather than appended to a case whose subject is elsewhere. The spec holds the obligation with **G-7**, **DEC-11** and **NFR-10** rather than an acceptance criterion, so this case is the delivered coverage of NFR-10 and the AC count stays at 28.
- **Sequencing (honest dependency, spec 1.3 author split).** `gh374Violations` checks the table against the *pages*. Editing the table to require the corrected sentences while the pages it pins still state the daily policy fails with `missing required phrase` and possibly `stale phrase present`, so the table edit and those pages land in the **delivery** commit together (spec §22, NFR-10). The dispatch-engine page and the glossary are **not** in the table's checked set and belong to the `system_spec_update` residual (`@doc-syncer`, plan phase 8), whose job is to verify the suites stay green without further edits. This case is owned by the delivery phase for the table and the pinned pages; the plan owns the phase boundary (`GAP-T1`).
- **Not a loosening.** NFR-10 is explicit that the update keeps the closed set, the both-directions arms and the non-vacuity assertion, and that the count assertion is re-pinned to the new count rather than lowered to a bare bound. Steps 4-8 are written to fail on any of those weakenings, which is what separates a current-truth update from a guard removal.
- Falsified by deleting the daily requirement without adding the corrected one, by dropping a page from the closed set, by removing a still-retired claim, by relaxing the count to a bare bound, or by adding a `weekday-only` delta marker that masks the claim (§7.2 M-23).
- **F-3 (review iteration 1, minor).** The first re-pin replaced four `required` phrases and added none to `stale`, so the superseded policy became neither required nor retired: a guide stating the new truth and then "closes admission **every day** from 01:00 to 10:00 UTC" passed every guide-reading suite. Step 9 makes the re-pin two-directional, following the `GH-350` precedent, and M-23 now names the one-directional re-pin.

## 6. Environments and Test Data

**Environment.** Local development and CI run the same commands. `TMPDIR=$PWD/tmp/tmpdir` is the workspace's approved temporary root (spec §18): every temporary store, scratch checkout, mutant copy and child-process working directory lives under it, so build and test scratch never leaves the lane. No staging, cluster, provider account, or network egress participates.

**Test data and hermeticity basis.**

| Data | Construction | Why it is stable |
|---|---|---|
| Committed date table (weekday and weekend instants) | Fixed ISO instants in the test file, for example `2026-06-01T07:00:00Z` (Monday local and UTC), `2026-06-06T07:00:00Z` (Saturday), `2026-06-07T07:00:00Z` (Sunday), `2026-06-01T02:00:00Z` (weekday, before the corrected bound) | No real clock is read; the table is the only time source. |
| Weekday truth-table rows (Appendix A) | `1970-01-01`..`1970-01-07` at 12:00Z, plus `2026-06-01` and `1969-12-29` | Civil day numbers are arithmetic facts; the negative-day row covers the modulo branch. |
| Non-UTC civil-weekday boundary | `Asia/Tokyo` (`+09:00`, no DST): `2026-06-01T14:59:58Z` (local Monday 23:59:58) and `2026-06-01T15:00:00Z` (local Tuesday 00:00:00); complement `Pacific/Honolulu` (`-10:00`, no DST): `2026-06-02T09:59:58Z` and `2026-06-02T10:00:00Z` | Both zones have a single 2026 offset in `TOKYO_STEPS` / a single step table, so no DST transition can fall inside the fixture. The instants straddle local midnight two seconds apart, and the UTC weekday is unchanged across it. The pre-midnight second is **86398**, not 86399: 86399 lies outside every declarable half-open window, so it would read clear whatever the day verdict (RR2-01). |
| Zone facts | `bindZoneFacts(zone, createCountingZonePort({...}))` from `tests/fixtures/provider/zone-port.ts` | Injected, never read from the host; the port also counts probes for `TC-WDAY-009`. |
| Directive fixture | `tests/fixtures/provider/directive/gh-382-directive.json` (new): bounds `21600`/`36000` expressed in local seconds of day in each window's own declared zone, day set `mon`..`fri`, `boundsBasis` and provenance strings | Authored from the owner directive, not generated from the policy, so a policy edit cannot carry it along; the per-zone basis is recorded in the fixture so the comparison needs no conversion. |
| Committed policy | The real `.jaiship/config.yaml`, read as text; copied byte for byte into a scratch checkout; mutants written only under `tmp/tmpdir/mutants/**` | The committed document is never written, so a red case cannot be caused by a previous case's mutation. |
| Day-less adopter configuration | The committed fixture `tests/fixtures/provider/config/adopter-dayless.yaml`, reproducing the delivered pre-change shape (no `days` on either shape) | Represents an existing adopter; absence is the property under test. It lives with the other provider configuration fixtures, so it is loaded by the same path helper the delivered suites use. |
| Park allowlist fixture | `tests/fixtures/provider/evidence/park-allowlist.json`, updated once to 15 fields including `days` (appended last) | Eight suites read or count it; one edit, every reader agreeing (`§5.2` `TC-WDAY-011`). |
| Announcement allowlist fixture | `tests/fixtures/provider/evidence/announcement-allowlist.json`, updated once to 18 fields because the list spreads the park list | Read by `provider-announcements` and `provider-evidence-bounds`, and counted in `provider-parks`, `provider-contract` and `provider-budgets-contract`; the growth is not an independent decision. |
| Provider contract inventory | `tests/fixtures/provider/contract-inventory.json` (exports, closed sets, `evidence.park`, `evidence.announcement`) plus `tests/fixtures/ports/v1-contract-inventory.json` | Two independent expectations of the **contracts** export surface only: both scan `packages/core/src/contracts/*.ts`, so each gains `PROVIDER_PEAK_DAYS` and no `provider/peak.ts` symbol. The `peak.ts` names are pinned by the executable-allowance row and the provider barrel (RR2-03). |
| Quota transport / credential port | Injected fakes: a clear coding-plan body and a clear deepseek body; a canary credential that throws when reached unexpectedly | No live call, no credential read; a reached canary is a failure, not a skip. |
| Child-process probe | `tests/fixtures/provider/peak-days/host-zone-probe.ts`, launched by `Bun.spawnSync` with two **literal** environments (`TZ`/`LANG`/`LC_ALL` variants, fixed literal `PATH`) | The only child process in the plan; it is the subject of `TC-WDAY-008`, is offline, is bounded by the spawn timeout, and reads no ambient environment, which keeps it inside the `WATCHED_FILES` regime. |
| State | `tests/fixtures/state/harness.ts` temporary root under `tmp/tmpdir`, removed in `finally` | No operator home, no shared store, no order dependence. |

**Determinism rules applied.** Every case injects its instant and its zone facts; none reads `Date.now`, `process.env`, `$HOME`, a host timezone, or a random value. Where a value is a set, the assertion is on the canonical list, not on set membership alone. Where two runs are compared (`TC-WDAY-008`, `TC-WDAY-013`), the comparison is on serialized output with identically seeded fakes and deterministic episode-id factories.

## 7. Automation Plan and Implementation Mapping

### 7.1 Case-to-file mapping and commands

| Suite (file) | Status | TC IDs | Layer | Command |
|---|---|---|---|---|
| `tests/behaviour/provider-peak-days.test.ts` | New (031 gains the `resolveConfig` layered arm; `F-1`) | 001-010, 031, 032 | Unit / Check | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-peak-days.test.ts` |
| `tests/fixtures/provider/peak-days/host-zone-probe.ts` | New (fixture) | 008 | Check fixture | executed by 008; never discovered as a suite |
| `tests/fixtures/provider/directive/gh-382-directive.json` | New (fixture) | 026 | Structure fixture | read by 026 |
| `tests/behaviour/provider-parks.test.ts` | Extended (011 gains the persisted round-trip and the rendered `parks list --json` read) | 011, 012, 013 | Behaviour / Unit | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-parks.test.ts` |
| `tests/behaviour/provider-credentials.test.ts` | Extended (park allowlist reader) | 011 | Behaviour | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-credentials.test.ts` |
| `tests/behaviour/provider-announcements.test.ts` | Extended (announcement allowlist fixture, 17 -> 18 arm) | 011 | Behaviour | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-announcements.test.ts` |
| `tests/behaviour/provider-budget-ref.test.ts` | Extended (14-field count pin) | 011 | Behaviour | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-budget-ref.test.ts` |
| `tests/checks/provider-simulate-cli.test.ts` | Extended (14-field count pin) | 011 | Check | `TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/provider-simulate-cli.test.ts` |
| `tests/structure/provider-budgets-contract.test.ts` | Extended (14/17 counts, `8 + 1 + 5 + 1` arithmetic, positional slices) | 011 | Structure | `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/provider-budgets-contract.test.ts` |
| `tests/behaviour/provider-chain-resolution.test.ts` | Extended (default pin flips to day-less; `F-1`) | 014, 015, 016, 017 | Behaviour | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-chain-resolution.test.ts` |
| `tests/behaviour/daemon-peak-window-park.test.ts` | Extended | 024 | Behaviour | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/daemon-peak-window-park.test.ts` |
| `tests/behaviour/provider-policy-adoption.test.ts` | Extended (composed arms + `TC-POL-NOM-002` re-pin + the restored 07:00Z multi-blocker arm) | 028, 029, 030 | Composed edge | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-policy-adoption.test.ts` |
| `tests/behaviour/provider-profile-selection.test.ts` | Extended | 037 | Behaviour | `TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-profile-selection.test.ts` |
| `tests/structure/provider-peak-rules-schema.test.ts` | Extended | 018-023, 034 | Structure | `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/provider-peak-rules-schema.test.ts` |
| `tests/structure/provider-peak-days-contract.test.ts` | New (needs `pnpm build` first) | 033 | Structure | `TMPDIR=$PWD/tmp/tmpdir pnpm build && TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/provider-peak-days-contract.test.ts` |
| `tests/structure/port-contract-inventory.test.ts` + `tests/fixtures/ports/v1-contract-inventory.json` | Extended (contract inventory) | 033 | Structure | `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/port-contract-inventory.test.ts` |
| `tests/structure/provider-contract.test.ts` + `tests/fixtures/provider/contract-inventory.json` | Extended (export inventory + 14/17 counts) | 011, 033, 034 | Structure | `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/provider-contract.test.ts` |
| `tests/structure/content-inventory.test.ts` | Extended (`EXECUTABLE_ALLOWANCES` for `contracts/provider.ts` and `provider/peak.ts`) | 033 | Structure | `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/content-inventory.test.ts` |
| `tests/structure/provider-policy-adoption-reference.test.ts` | Extended (committed pin + `TC-POL-CFG-009` re-pin + `isClosed` forwards `days`) | 025, 026, 027 | Structure | `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/provider-policy-adoption-reference.test.ts` |
| `tests/checks/peak-pause-hermetic.test.ts` and `tests/checks/provider-hermetic.test.ts` | Extended | 035 | Check | `TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/peak-pause-hermetic.test.ts tests/checks/provider-hermetic.test.ts` |
| `tests/checks/provider-evidence-bounds.test.ts` | Extended (both allowlist fixtures, field counts, the `8 + 1 + 5 + 1` arithmetic, **both** length pins at 286-287) | 011, 013 | Check | `TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/provider-evidence-bounds.test.ts` |
| `tests/checks/doc-conformance.test.ts` | Extended (GH-374 truth table re-pin in **both** directions: required replaced and stale added) | 039 | Check | `TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/doc-conformance.test.ts` |
| `tests/boundaries/fixtures/cases.ts` + `fixture-registry.json` | Extended | 036 | Boundary | `TMPDIR=$PWD/tmp/tmpdir bun test tests/boundaries` |
| `tests/boundaries/boundaries.test.ts` | Extended (rule shape + real domain import) | 036 | Boundary | `TMPDIR=$PWD/tmp/tmpdir bun test tests/boundaries` |
| `tests/structure/changeset-additivity.test.ts` | No code change | 038 | Gate | `TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/changeset-additivity.test.ts` |

**Mocking requirements.** No `mock.module()`. Fakes are injected values: the counting zone port, a clear/clear-or-parked quota transport, a canary credential port, a recording sleep port, a fixed clock, and a deterministic episode-id factory. Spies are used only for the armed canaries (`spyOn(globalThis, "fetch")`) and are restored per test. The one child process is `TC-WDAY-008`'s `Bun.spawnSync` of the committed probe, launched with a literal environment.

**Implementation status.** All 39 cases are **To Implement** at this revision. `TC-WDAY-038` requires no new code: the delivered additivity suite already validates any addition over the pinned baseline. `TC-WDAY-039` edits the delivered truth table but adds no new mechanism, and it must land with the phase-7 page reconciliation (§5.2).

**Build prerequisite.** `TC-WDAY-033` reads `packages/core/dist/config/config.schema.json`, and a targeted `bun test` runs no `pretest`. The case's command therefore runs `pnpm build` first; `pnpm check` already builds through `pretest`/`pretypecheck`.

### 7.2 Negative controls (mutation -> red case)

Each row names the mutation a future edit could make and the case that must turn red. A row whose mutation cannot redden any case is a coverage gap, not a control.

| # | Mutation | Reddens |
|---|---|---|
| M-1 | Drop the day gate in `evaluatePeakWindow` (or land it only there and not in `peakWindowOpenAt`) | TC-WDAY-002 (provider rail), TC-WDAY-024 (Saturday lane arm) |
| M-2 | Use the UTC weekday instead of the declared zone's civil weekday (`new Date(ms).getUTCDay()` or equivalent) | TC-WDAY-005, TC-WDAY-006 (oracle rows), TC-WDAY-035 (ban) |
| M-3 | Normalise absent `days` to "none"/empty instead of all seven, or materialise a catalog default | TC-WDAY-003, TC-WDAY-012 (all-seven), TC-WDAY-031 (absence preserved), TC-WDAY-033 (no default) |
| M-4 | Anchor 1970-01-01 as Wednesday, or index by `D mod 7` | TC-WDAY-010 (all seven residues plus negative day), TC-WDAY-001 |
| M-5 | Treat `days: []` as "every day" or as "unqualified" | TC-WDAY-014, TC-WDAY-018 |
| M-6 | Accept an unknown token by ignoring it | TC-WDAY-015, TC-WDAY-019 |
| M-7 | Deduplicate a repeated token instead of refusing it | TC-WDAY-015, TC-WDAY-019 |
| M-8 | Keep the span-only duplicate identity | TC-WDAY-021 (disjoint arm refused today) |
| M-9 | Compare declared literals or whole objects instead of the normalised day set (or drop the span from the identity) | TC-WDAY-023 (absent vs all-seven, reordering), TC-WDAY-022 (differing buffers) |
| M-10 | Emit the declared day order, or sort alphabetically, in evidence | TC-WDAY-004, TC-WDAY-011 |
| M-11 | Change the interval, expiry derivation, cause, kind or announcement code while adding the day gate | TC-WDAY-032 |
| M-12 | Implement the day predicate a second time in `daemon-peak-pause.ts` with a one-index difference | TC-WDAY-006 (oracle), TC-WDAY-035 (single home) |
| M-13 | Leave `deepseek` at 01:00Z, or leave either committed provider window day-less | TC-WDAY-025, TC-WDAY-026, TC-WDAY-028 (02:00Z arm) |
| M-14 | Leave a committed profile window day-less | TC-WDAY-027 |
| M-15 | Leave the committed policy daily (no day sets anywhere) | TC-WDAY-029 (Saturday/Sunday park), TC-WDAY-028 |
| M-16 | Grow the park allowlist by two fields, or make `days` required on the evidence type | TC-WDAY-033 (15/18, optional), TC-WDAY-012 (old record) |
| M-17 | Move the predicate into a new provider module and import it from the domain tier | TC-WDAY-036 (arm 5 and the new firing fixture) |
| M-18 | Move the day test after the open test (compute the expiry first) | TC-WDAY-009 (a non-zero transition delta on a non-governed day) |
| M-19 | Relax profile eligibility, or exempt peak parks from it | TC-WDAY-037 |
| M-20 | Add a new error identity, condition kind, or "project"-coined name | TC-WDAY-034 |
| M-21 | Make merged chain evidence take the **last** contributing `peak-window` set, or union/intersect the contributing sets | TC-WDAY-013 (equality with the first contributor, and the reversed-order arm) |
| M-22 | Coerce a non-list `days` to a one-element list or to absent, or require a field path for the non-list arm | TC-WDAY-016 (schema arm: refused, no path required, no coercion), TC-WDAY-020 |
| M-23 | Weaken the GH-374 truth table: delete the daily admission requirement without stating the corrected one, drop a page from the closed set, remove a still-retired claim, lower the count assertion to a bare bound, delete a both-directions control, or add a `weekday-only` delta marker that masks the now-true claim | TC-WDAY-039 (required set non-empty and corrected, closed set unchanged, exactly two claims removed, count exactly 10, controls retained, guard still fires, no delta escape) |
| M-24 | Add a public export without updating the pin that owns its module — the contracts symbol in both JSON inventories and the contracts barrel, the `provider/peak.ts` symbols in that file's allowance row and the provider barrel — or write a `provider/` symbol into a JSON inventory, or export a **fourth** symbol, or duplicate the day-list rule privately in both parsers | TC-WDAY-033 (each pin in both directions on its own module), TC-WDAY-034 (per-module export diff: one in contracts, two in `peak.ts`, no fourth, no private copy) |
| M-25 | Update `TC-POL-CFG-009` or `TC-POL-NOM-002` by deleting the red arms instead of re-pinning them | TC-WDAY-025 step 7 (weekend-open instants and retired union arms), TC-WDAY-028 step 5 (02:00Z resolves, 05:00Z refusal with a paid fallback) |
| M-26 | Fix the allowlist growth in one suite and leave the other count/position pins red | TC-WDAY-011 step 5 (eight readers, two fixtures, both inventories, the arithmetic and the positional slices) |
| M-27 | Return `open: false` on the first window whose day set does not govern, instead of skipping it and continuing to the next window | TC-WDAY-007 steps 3-5 (weekday-then-weekend pair opens on Saturday; reversed pair opens from window 0), TC-WDAY-024 arm 5 (composed weekend decision) |
| M-28 | Rebuild a committed peak window from its raw fields without forwarding `days` (the delivered `isClosed` helper's shape), so the weekend arms flip for the wrong reason | TC-WDAY-025 step 8 (the helper forwards `days`; a drop reddens the Saturday/Sunday expectation) |
| M-29 | Pin only one of the two allowlist-length assertions in `provider-evidence-bounds`, leaving `not.toHaveLength(15)` asserting the old truth | TC-WDAY-011 step 5 (both the `toHaveLength` and the `not.toHaveLength` pins are re-pinned to 15/16) |
| M-30 | Use 23:59:59 local as a day-verdict instant, or declare a window wider than `endSecondsOfDay: 86399` to reach it | TC-WDAY-005 (23:59:58 parks, 23:59:59 is not used as a verdict), TC-WDAY-010 step 4 (the half-open cap is asserted as clear) |
| M-31 | Build the merged-evidence fixture from **disjoint** contributor sets, so only one entry ever parks and first-writer, last-writer, union and intersection are indistinguishable | TC-WDAY-013 step 2 (both entries must report a `peak-window` skip reason) and step 3 (A's set, not B's, not the union, not the intersection) |
| M-32 | Keep `days: [mon..fri]` on the shipped `PRODUCTION_DEFAULTS` (the inverse of the PM ruling), which the defaults layer then injects into every day-less declaration of the shipped entry | TC-WDAY-017 step 2 (`toEqual` on the four-field object and no `days` member), TC-WDAY-031 step 5 (the hours-only overlay resolves day-less and parks on Saturday) |
| M-33 | Change the multi-blocker join in `engine.ts` from `+` to another separator, or drop the inside-the-window nomination refusal | TC-WDAY-028 step 6 (the verbatim `delivery:ineligible:condition+condition` string at weekday 07:00Z) |
| M-34 | Re-pin the four superseded guide phrases out of `required` without adding them to the guide row's `stale` list | TC-WDAY-039 step 9 (a page stating the new truth plus one superseded sentence must fail `stale phrase present`) |
| M-35 | Verify the park evidence from the in-memory condition only, without persisting through a store or reading the rendered `parks list --json` | TC-WDAY-011 steps 1 and 3 (persisted record/view round-trip and the rendered envelope's `data.parks[*].evidence.days`) |

**Deliberately compliant variations (must not redden any case).** Two shapes are allowed by NFR-7 at revision 1.1 and the cases are written so neither fails: a day predicate that reuses the already-taken local-second-of-day offset reading (offset delta `0`) and one that takes its own reading (delta `1`). `TC-WDAY-009` asserts the delta is one of `{0, 1}` and the transition delta is `0`. Likewise, a non-list `days` may or may not carry a field path; `TC-WDAY-016`/`TC-WDAY-020` assert refusal, the delivered identity and no partial configuration, and never a path on that arm.

### 7.3 Gate commands

The coder runs the narrow suites while iterating, declares the affected set before the gate, and runs the aggregate once. All commands use the approved temporary root.

```bash
# Build first: TC-WDAY-033 reads packages/core/dist/config/config.schema.json and a
# targeted `bun test` runs no pretest, so a stale dist would decide the case.
TMPDIR=$PWD/tmp/tmpdir pnpm build

# Iteration: the behaviour and structure suites this change edits
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-peak-days.test.ts \
  tests/behaviour/provider-parks.test.ts tests/behaviour/provider-chain-resolution.test.ts \
  tests/behaviour/daemon-peak-window-park.test.ts \
  tests/behaviour/provider-profile-selection.test.ts \
  tests/behaviour/provider-policy-adoption.test.ts \
  tests/behaviour/provider-credentials.test.ts tests/behaviour/provider-announcements.test.ts \
  tests/behaviour/provider-budget-ref.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/provider-peak-rules-schema.test.ts \
  tests/structure/provider-peak-days-contract.test.ts \
  tests/structure/provider-policy-adoption-reference.test.ts \
  tests/structure/provider-contract.test.ts tests/structure/provider-budgets-contract.test.ts \
  tests/structure/port-contract-inventory.test.ts tests/structure/content-inventory.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/peak-pause-hermetic.test.ts \
  tests/checks/provider-hermetic.test.ts tests/checks/provider-evidence-bounds.test.ts \
  tests/checks/provider-simulate-cli.test.ts tests/checks/doc-conformance.test.ts

# Boundary arm: the rule, its fixtures, and the AST/schema guards
TMPDIR=$PWD/tmp/tmpdir bun test tests/boundaries
TMPDIR=$PWD/tmp/tmpdir bun run check:boundaries

# Release-gate obligation: the changeset must exist before the battery
TMPDIR=$PWD/tmp/tmpdir bun run scripts/checks/changeset-precheck.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/changeset-additivity.test.ts

# Types (the tests/types tree is separate from the runtime suites)
TMPDIR=$PWD/tmp/tmpdir pnpm typecheck

# Declare the affected set, then run it (fails open to the whole battery)
TMPDIR=$PWD/tmp/tmpdir bun run scripts/gate/battery-durations.ts affected --base origin/main-tools
TMPDIR=$PWD/tmp/tmpdir pnpm test:affected:run --base origin/main-tools

# The gate: lint, format, typecheck, changeset pre-check, full test battery,
# boundaries, allowlist tripwire, memory, forbidden literals, naming, vocabulary,
# namespace, id-prefix, seat binding, prompts, frontmatter, help, exports
TMPDIR=$PWD/tmp/tmpdir pnpm check
```

**Expected results.** Every targeted command exits `0` with the named cases reported as passing; `tests/boundaries` reports the new firing fixture, the unchanged clean control and the two rule-shape assertions; the changeset pre-check exits `0`; `pnpm check` exits `0`. A run that executes nothing (`nothing selected`) is **not** reported as a pass (`.ai/rules/testing-strategy.md` §"Battery reporting and affected selection"). Evidence is recorded in the change folder and the pull request, per the repository's convention.

**Ordering note for the documentation arm (spec 1.3).** `TC-WDAY-039`'s table edit and the pages it pins land **in one delivery commit** (spec §22, NFR-10): the table's `required` phrases are checked against `doc/guides/provider-conditions-and-parks.md`, so editing the table first fails `gh374Violations` with `missing required phrase`. That commit also rewrites `feature-provider-engine.md`, `feature-provider-profiles.md`, `feature-peak-pausing.md` and `doc/spec/features/feature-config-layer.md`, and checks `doc/00-index.md` (in the closed set). The `system_spec_update` residual (`@doc-syncer`, plan phase 8) then reconciles `feature-dispatch-engine.md`, `doc/spec/features/feature-resident-daemon.md` and `doc/overview/glossary.md`, updates the conditional `doc/spec/nonfunctional.md` entry (RR1-09, RR2-07), and verifies `tests/checks/doc-conformance.test.ts` and every pinning suite stay green with no further edits. Run the suite after the delivery commit and again after the residual.

**Release-gate obligation (TDR-0083).** This change edits `packages/**` (contracts, provider, config), so it is release-affecting: `.changeset/gh-382-peak-window-day-scope-minor.md` declares the minor release for the five fixed packages, `@delivery-os/testkit` stays absent, no `package.json` version and no lockfile entry is hand-edited, and the changeset is committed **before** the first gate run so a missing-changeset exit (`1`) cannot be mistaken for a green battery.

## 8. Risks, Assumptions, and Open Questions

### 8.1 Testing risks

| Risk | Impact | Mitigation in this plan |
|---|---|---|
| A shared bug in the day predicate passes the parity case because both sites are compared only to each other | H | `TC-WDAY-006` compares each site to a fixture-declared external oracle and includes a row where the two shapes' intervals differ but the day verdicts must agree. |
| The calendar arithmetic is right for "today" and wrong at the anchor or at a negative day number | M | `TC-WDAY-010` covers all seven residues, a recent date, and a pre-epoch day number. |
| The purity scan passes vacuously because the watched-file list omits the new suite | M | `TC-WDAY-035` adds the new files to the list and asserts a mutation control that plants a banned read and expects it reported. |
| The committed-policy pin is satisfied by editing both sides | M | `TC-WDAY-026`'s fixture is authored from the directive with a provenance string and is not regenerated from the file; the review sees the fixture diff. |
| The composed weekend arm passes because the quota transport happened to answer clear | L | The transport is an explicit injected fake asserting a clear body; any other answer would be a fixture defect, and `TC-WDAY-029` also asserts no park record is written. |
| The evidence bound is checked on a hand-built object that is smaller than a real merged one | M | `TC-WDAY-013` measures the *merged* chain evidence, and `TC-WDAY-011` measures the persisted and projected record, not a literal. |
| The unknown-key arm drifts between the provider and profile branches | M | `TC-WDAY-016` and `TC-WDAY-020` are written as a pair and assert the same class of answer. |
| A sibling lane (GH-435) rewrites the lifecycle core in parallel | L | No case touches `packages/core/src/domain/change*` or `.opencode/**`; NG-6 and RSK-9 are restated in §1.2. |
| The allowlist growth is fixed in one suite and the other count/position pins are left red, or the change ships with a half-edited inventory | M | `TC-WDAY-011` step 5 enumerates the whole surface (two fixtures, six count pins, two inventories, the arithmetic and the positional slices) and mutation control M-26 names the failure. |
| The documentation truth table is weakened rather than re-pinned: a page dropped from the closed set, a still-retired claim removed, the count assertion lowered to a bare bound, a control deleted, or a delta marker that hides the now-true claim | H | `TC-WDAY-039` asserts the exact removed set (two claims), the unchanged eight-page closed set, the count re-pinned to exactly ten, every retained control, the guard firing on the remaining claims in both directions, verbatim required phrases, and no `weekday-only` delta marker (M-23). |
| The truth-table edit lands before the page reconciliation and the gate reads a red doc-conformance suite | M | The ordering note in §7.3 makes the table edit and the page reconciliation one step; `TC-WDAY-039` records the dependency rather than asserting a phase. |
| The two re-pinned GH-374 arms are "fixed" by deleting the red assertions | H | `TC-WDAY-025` step 7 and `TC-WDAY-028` step 5 require the arms to state the corrected truth (weekend open, 02:00Z resolving, 05:00Z mixed-profile refusal with a paid fallback); M-25 names the deletion failure. |
| An early `open: false` on the first non-governed window leaves a same-hours weekday/weekend pair unable to pause a weekend lane | H | `TC-WDAY-007` steps 3-5 (pure) and `TC-WDAY-024` arm 5 (composed) assert the loop continues; M-27 names the failure. |
| A local helper rebuilds a committed window from raw fields and drops `days`, so the policy pin's weekend arms turn green (or red) for the wrong reason | M | `TC-WDAY-025` step 8 requires the `isClosed` helper to forward `days` and asserts one arm that flips if it does not; M-28 names the failure. |
| The paired allowlist length pins are half re-pinned (`toHaveLength` moved, `not.toHaveLength` left) | M | `TC-WDAY-011` step 5 names both pins and their new values; M-29 names the half-pin. |
| A day-verdict fixture sits at second-of-day 86399 (outside every declarable window), or a merged-evidence fixture uses disjoint contributors so only one entry parks | H | `TC-WDAY-005` uses 23:59:58 and `TC-WDAY-010` step 4 asserts 23:59:59 is clear (M-30); `TC-WDAY-013` step 2 rejects a single-contributor fixture and step 3 distinguishes A's set from B's, the union and the intersection (M-31). |

### 8.2 Assumptions

- 1970-01-01 is a Thursday, so civil day number 0 has weekday index 3 in the `mon`..`sun` order (spec §12, Appendix A).
- `Asia/Tokyo` and `Pacific/Honolulu` have a single offset across the instants used, so no DST transition can make the civil-weekday fixture ambiguous.
- `2026-06-01` is a Monday in the proleptic Gregorian calendar; this is stated in the fixture so a reader can verify it without trusting the code under test.
- The committed policy declares both provider windows in `UTC`, so the AC-F5-1 own-zone comparison (`startSecondsOfDay` read locally) and the 06:00-10:00Z reading are the same numbers today (see F-3, closed).
- The allowlist fixture is the single shared expectation: editing `park-allowlist.json` and `announcement-allowlist.json` once updates every reader, and the count/position pins are then brought into line deliberately rather than per suite.
- `pnpm check` builds before the test battery (`pretest`/`pretypecheck`), so the generated config schema the contract case reads is current at the gate; a targeted run must call `pnpm build` explicitly (§7.1).
- The GH-374 truth table and the pages it checks belong to the same change, so the table re-pin and the phase-7 page reconciliation land together.
- The operator-local `.jaiship/config.local.yaml` overlay is retired by the operator on merge (spec §18); the testable half is the committed-policy-alone resolve.
- A production composition **does** mount the lane watcher: `packages/core/src/app/dispatch.ts:1711` composes `observeDispatchPeak`, as `doc/spec/features/feature-dispatch-engine.md:80` states (spec 1.4, RR1-05, corrected). The day predicate is therefore proven at the domain decision boundary (`decidePeakStops`, `peakWindowOpenAt`) and, for the multi-window rule, through the composed lane watch (`TC-WDAY-024` arm 5); no case asserts a mount this change does not touch.
- The delivered suites named in §2 stay the homes they are; this plan extends them rather than creating a parallel provider-peak family.
- The `parks list --json` arm and the scratch-checkout harness remain available as delivered; if a seam is renamed, the affected case fails naming the seam rather than skipping (`GAP-T3`).

### 8.3 Findings routed to the specification

Four findings were raised at plan revision 1.0, where the specification as written could not be tested literally. **All four are closed by specification revision 1.1** (spec §14, §25; the `specification` phase was reopened for them). The record of each finding is kept below with the ruling that closed it, so the delivery has the history and the current reading in one place. No case now fails on any of them.- **F-1 — AC-F4-4's non-list arm named a field the delivered path may not carry (raised at 1.0, CLOSED at spec 1.1).** *Finding:* AC-F4-4 required a non-list `days` to be refused "naming the field", while DM-5/F-4 typed `days` in the catalog, where the trusted schema refuses first under `config.value.invalid` without a field path. *Ruling (spec F-4, DM-5, DM-7, NFR-4, AC-F4-4, spec Flow 3):* the refusal path is split by layer — a non-list value is refused by the delivered layered configuration schema under the delivered configuration-invalid identity with no field path required or promised; a list that is semantically invalid (empty, non-string element, unknown token, repeated token) reaches the parser and names the field; on the composed typed path a non-string element is refused by the schema under the same identity. *Effect:* `TC-WDAY-016`/`TC-WDAY-020` no longer assert a field path on the schema arm and cannot fail a compliant implementation; the field-path assertion stays on the parser arm.
- **F-2 — NFR-7's first clause was not achievable as written (raised at 1.0, CLOSED at spec 1.1).** *Finding:* "at most one `offsetSecondsAt` probe per evaluation" read as an absolute cap that the delivered pair (`evaluatePeakWindow` + `peakWindowEndInstantMs`) already exceeds on a park. *Ruling (NFR-7):* restated as a delta — at most one added `offsetSecondsAt` probe and 0 `nextTransitionAtOrAfter` lookups, with a delta of 0 (reusing the existing reading) and 1 both compliant, inside the delivered 3/3 per-call budget. *Effect:* `TC-WDAY-009` asserts the delta is `{0,1}`, the transition delta is `0`, and the totals are within 3/3; the ordering claim is carried by the transition delta alone.
- **F-3 — AC-F5-1's "no earlier start" had no cross-zone comparison basis, and AC-F5-7's Given contains an operator act (raised at 1.0, CLOSED at spec 1.1).** *Finding:* "earlier" was unambiguous only while every committed window shared a zone. *Ruling (AC-F5-1, AC-F5-6, spec F-5, DM-6):* the basis is each window's **own declared zone** — every committed provider window equals 06:00-10:00 local (`21600`/`36000`), declares a weekday set, and no committed provider-entry window starts earlier than 06:00 in its own zone; both windows declare `UTC` today, so 06:00-10:00 local is 06:00-10:00Z exactly. *Effect:* `TC-WDAY-025`/`TC-WDAY-026` compare in the field's own local-second-of-day basis (no conversion) and assert the UTC fact separately, so neither fails on a future non-UTC window. The operator-act half of AC-F5-7 is unaffected by this ruling and remains a declared boundary (`§1.2`, `§8.2`): no case writes or asserts the operator's `.jaiship/config.local.yaml`.
- **F-4 — DM-4's merged chain evidence did not say which day set wins when contributors disagree (raised at 1.0, CLOSED at spec 1.1).** *Finding:* a single-valued `days` under the delivered merge had no stated precedence when two contributing conditions carried different sets. *Ruling (AC-F3-3, spec F-3, DM-4):* the member carries the governing set of the **first contributing `peak-window` condition in the delivered condition order**, with no union and no recomputation, deterministic for a given park; AC-F3-3 now requires equality with that first contributor, membership in the contributing sets, determinism, and the 20-field / 1024-byte bound. *Effect:* `TC-WDAY-013` asserts exact equality with the first contributor plus a swapped-chain-order arm that proves "first" rather than a fixed provider, and adds mutation control M-21.

No other gap was found. No acceptance criterion is untestable in this layer beyond AC-F5-7's declared operator-act half (`§1.2`), and no AC is left as a TODO.

**DoR iteration 1 findings (RR1-01, RR1-02) — raised at iteration 1, CLOSED at spec 1.4.** Both were cross-artifact contradictions; the record is kept because each changed what this plan asserts.

- **RR1-01 — the delivered profile refusal path (CLOSED at spec 1.4).** *Finding:* this plan, the spec and the plan named `profiles.<name>.peakWindows.windows[<i>].days`, which no delivered assertion can satisfy: `parseProfilePeakWindows` defaults its field prefix to `peakWindows` and `validate.ts:895-899` forwards `peakWindows.failure.field` unchanged, so the failure carries `code`, `detail` and `field` and does not name the profile (a pre-existing diagnostic gap). *Ruling (spec 1.4, RR1-01):* the path is `peakWindows.windows[<index>].days` in F-4, Flow 3, DM-7, DEC-9, §16 and AC-F4-2, and DM-7 carries the one statement of how the profile is identified in that failure. *Effect:* `TC-WDAY-018` and every row quoting it use the delivered path (§2 parser row, §3.1 `AC-F4-2`, §3.2 `DM-7`, §5.1, the case heading and body), so the case is red/green against the real parser.
- **RR1-02 — the multi-window continuation rule (CLOSED at spec 1.4).** *Finding:* F-2, Flow 2 and Appendix C described only a single window's early `open: false`, so a faithful implementation would end the scan at the first non-governed window and the same-hours weekday/weekend pair `AC-F7-1` legitimises could never pause a weekend lane. *Ruling (spec 1.4, RR1-02):* `peakWindowOpenAt` **skips** a non-governed window and continues in declared order, returning `open: false` only when the scan is exhausted; F-2 carries the weekday-then-weekend worked example, and AC-F2-3 is scoped to a profile whose only declared window is non-governed. *Effect:* `TC-WDAY-007` steps 3-5 assert the continue rule at the function boundary (pair opens on Saturday from window 1, reversed pair from window 0, weekday instant from window 0), `TC-WDAY-024` arm 5 asserts it through the composed lane watch, and M-27 names the early-return mutation.

**DoR iteration 2 findings (RR2-01..RR2-08) — remediated in this plan; one spec mirror carried.** All eight were plan-side defects found by attacking the fixtures against the delivered code; none needed a decision.

- **RR2-01 (blocking, fixed here):** 23:59:59 local is second-of-day 86399, outside every declarable half-open window, so a "parked" assertion on that instant is red on a correct build. The pre-midnight instants are now 23:59:58 (`Asia/Tokyo` `2026-06-01T14:59:58Z`, `Pacific/Honolulu` `2026-06-02T09:59:58Z`), the straddle is two seconds wide, and `TC-WDAY-010` step 4 asserts the cap as a negative arm.
- **RR2-02 (blocking, fixed here):** disjoint contributor sets can never park together, so the "first contributing condition" half of AC-F3-3 was unproven. `TC-WDAY-013` now uses overlapping-unequal sets (A `["mon","tue","wed"]`, B `["wed","thu","fri"]`) at a Wednesday instant.
- **RR2-03 (material, fixed here):** the two JSON contract inventories scan `packages/core/src/contracts/*.ts` only, so they carry one name, not three; `TC-WDAY-033`/`034`, §3.1, §3.3, §6 and M-24 now pin each name on the module that owns it.
- **RR2-04 (minor, spec lane; mirrors fixed here):** the test plan repeated the spec's false clause that the profile name is carried separately by the failure. The clause is replaced in §2, §3.2, `TC-WDAY-018` and the RR1-01 record with "the failure does not name the profile, a pre-existing diagnostic gap this change does not touch"; the DM-7 sentence itself is the specification's edit.
- **RR2-05/06/08 (minor, fixed here):** `TC-WDAY-037` step 4 asserts on code identifiers only; `TC-WDAY-009` uses the clear-reading baseline and absolute counts; `TC-WDAY-021` states declared-order first-open and limits separate episodes to non-overlapping windows.
- **Nits (fixed here):** the missing 1.2 revision row is restored, `TC-WDAY-035`'s canary is named in the `spyOn` form, and `TC-WDAY-016` step 1 names `resolveConfig` as the only schema-applying seam.

**Code-review iteration 1 findings (F-1..F-4) — remediated in this plan; one spec re-pin carried.** The review returned FAIL on one major and four minor findings. Three are test-plan defects; F-5 belongs to the plan's phase-8 evidence and is not this artifact's.

- **F-1 (major, blocking; PM ruled route (a)).** The shipped `PRODUCTION_DEFAULTS` carried the weekday set, and the defaults layer is the base of every layered resolution, so an existing day-less declaration of the shipped `zai-coding-plan` entry — including one that overrides only its hours or zone — silently became weekday-only. That contradicted TDR-0086 C-1, NFR-3, spec §8.5 and AC-F6-1 for that entry, and the adopter arm could not see it because it parsed a standalone document. *Ruling:* **the shipped default stays day-less; the directive lives only in the committed document.** Spec v1.6 is re-pinning F-5, DM-6 and AC-F5-5 to that truth. *Effect here:* `TC-WDAY-017` flipped to assert the four-field window with **no `days` member** and a saturday-parking daily window; `TC-WDAY-031` gained the **layered-resolution arm** (an hours-only adopter overlay resolved through `resolveConfig` over `PRODUCTION_DEFAULTS`, asserting the resolved window is day-less and a Saturday 02:00Z parks) plus a declared-days positive control; M-32 names the mutation. That arm is the one that would have caught the defect.
- **F-2 (minor).** The `TC-POL-NOM-002` re-pin replaced the base arm wholesale and with it the tree's only assertion of the `+`-joined multi-blocker eligibility string. `TC-WDAY-028` step 6 restores the weekday 07:00Z full-chain refusal (`provider.profile.unavailable`, exit 2, `["delivery:ineligible:condition+condition", "paid:ineligible:condition"]`, two and one `peak-window` blockers) **beside** the corrected 02:00Z/05:00Z arms; M-33 names the join change it now catches.
- **F-3 (minor, part).** The re-pin replaced four guide `required` phrases and added none to `stale`, so the superseded policy was neither required nor retired and a guide could state the new truth and the old policy together and pass. `TC-WDAY-039` step 9 requires the four phrases to become **stale as well** and an injected superseded sentence to fail by name, following the `GH-350` precedent; M-34 names the one-directional re-pin. The coder edit to `tests/checks/doc-conformance.test.ts` is stated in the case.
- **F-4 (minor).** Plan steps 1 and 3 were delivered in-memory only: nothing persisted a record and read it back, and no test ran `parks list --json`, so AC-F3-1's rendered evidence was verified by probe alone. `TC-WDAY-011` steps 1 and 3 now name the production engine, a real temporary store, `readProviderParkViews` and `createConfigProgram` with the rendered `data.parks[*].evidence.days`; M-35 names the in-memory shortcut.
- **F-5 (out of this artifact).** The missing commit hash on plan phase 8's pm-notes completion entry is a delivery-planning evidence gap, not a test-plan item; recorded here so the closure list is complete.


### 8.4 Open questions

None. All four findings raised at plan revision 1.0 are closed by specification revision 1.1, and the two DoR-iteration-1 findings (RR1-01's profile refusal path, RR1-02's multi-window continuation rule) are closed by specification revision 1.4 (§8.3, spec §14). No delivery decision is left to the coder by this plan at revision 1.3: every rule this plan asserts has a spec sentence behind it.

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---|---|---|---|
| 1.0 | 2026-12-04T22:10:00Z | @test-plan-writer (GH-382, phase 3) | Initial plan: 38 cases (`TC-WDAY-001`..`TC-WDAY-038`) across six levels, all 28 ACs covered, the weekday/weekend, empty-list, non-UTC-civil, duplicate-identity, adopter-compatibility, evidence-bound, boundary and parity arms, and four findings routed to the specification. |
| 1.1 | 2026-12-04T23:20:00Z | @test-plan-writer (GH-382, phase 3, after the `specification` phase reopened) | Aligned to specification revision 1.1, which closed all four findings. AC-F4-4/NFR-4/DM-5/DM-7: the refusal is split by layer, so `TC-WDAY-016` and `TC-WDAY-020` assert the schema refusal under the delivered identity with **no field path required** (the loud-failure-on-missing-path assertion is dropped from the schema arm and kept only on the parser arm), and the non-string-element arm moves from `TC-WDAY-015` into `TC-WDAY-016`/`TC-WDAY-020` (`TC-WDAY-019` never carried it and is unchanged). NFR-7: `TC-WDAY-009` now asserts an offset delta of `{0,1}` and a transition delta of `0` inside the 3/3 per-call budget, so both compliant predicate shapes pass. AC-F5-1/AC-F5-6/DM-6: `TC-WDAY-025` and `TC-WDAY-026` compare each window's bounds in its own declared zone and assert the UTC fact separately. AC-F3-3/DM-4: `TC-WDAY-013` asserts equality with the **first contributing** `peak-window` condition plus a swapped-order arm, and mutation control M-21 is added. Also updated the front matter, §1, §2, §3.1-§3.3, §4, §5.1 titles, §6 fixture row, §7.2, §8.3 (findings kept as closed records), §8.4, and this log. Case ids unchanged; **no case added or removed**; 28/28 AC coverage still holds. |
| 1.2 | 2026-12-05T00:20:00Z | @test-plan-writer (GH-382, phase 3, after the `test_planning` phase reopened for plan-time findings T-1..T-11) | Amended in place for eleven plan-time findings and one PM-ruled obligation. T-1: the allowlist surface widened to every reader and counter (`provider-credentials`, `provider-announcements` and `announcement-allowlist.json`, `provider-budget-ref`, `provider-simulate-cli`, `provider-budgets-contract`, `provider-contract`) in `TC-WDAY-011` step 5, its targets, the fixture map and §7.1. T-2: the two delivered GH-374 arms that encode the old daily policy re-pinned as intended change in `TC-WDAY-025` step 7 (`TC-POL-CFG-009`) and `TC-WDAY-028` step 5 (`TC-POL-NOM-002`), never deleted. T-3: both contract inventories, the executable allowance and both barrels joined `TC-WDAY-033` step 6. T-4: `TC-WDAY-036` steps 1 and 5 homed in `tests/boundaries/boundaries.test.ts`. T-5: `TC-WDAY-035` step 2 moved the token vocabulary to contracts. T-6: `TC-WDAY-034` step 4 corrected its export count. T-7: `TC-WDAY-023` step 4 and `TC-WDAY-031` step 2 reconciled (a declared list is canonicalised; an absent member is never materialised). T-8/T-11: `TC-WDAY-008` builds a literal child environment and launches with `Bun.spawnSync` via `process.execPath`. T-9: `TC-WDAY-033` requires an explicit `pnpm build`. T-10: the adopter fixture is `tests/fixtures/provider/config/adopter-dayless.yaml`. New obligation: **`TC-WDAY-039`** added for the GH-374 truth-table re-pin, asserting the exact removed claims, the unchanged eight-page closed set, the count re-pinned to exactly ten, every control retained, the guard still firing, no delta-marker escape, and verbatim required phrases — the coverage of **NFR-10** (spec G-7, DEC-11, §22). Also updated §3.1, §3.3 (NFR-5 and the new NFR-10 row), §4, §5.1, §6, §7.1, §7.2 (M-23..M-26), §7.3, §8.1, §8.2 and the front matter. **39 cases**; 28/28 AC coverage. |
| 1.3 | 2026-12-05T09:15:00Z | @test-plan-writer (GH-382, phase 3, after DoR iteration 1) | Remediated for the readiness gate's findings RR1-01..RR1-04 and RR1-08. **RR1-01 (blocking):** the profile-branch refusal path is the delivered `peakWindows.windows[<i>].days` in every row that quoted it (§2 parser row, §3.1 `AC-F4-2`, §3.2 `DM-7`, §5.1 `TC-WDAY-018`, the case heading) and in the case body, with the empty-list arm kept and the profile-name omission declared; the spec-side re-pin landed at spec 1.4 and §8.3 keeps the record. **RR1-02 (material):** the multi-window continuation rule is added as `TC-WDAY-007` steps 3-5 (pure: weekday-then-weekend pair opens on Saturday, reversed pair opens from window 0, weekday instant opens from window 0) and `TC-WDAY-024` arm 5 (composed), with mutation row M-27; the rule is spec F-2/Flow 2/Appendix C at 1.4 and §8.3 keeps the record. **RR1-03 (material, PM ruling):** the export cardinality is **three** — `PROVIDER_PEAK_DAYS`, `peakDayGoverns`, `parsePeakDays` — in `TC-WDAY-034` step 4, `TC-WDAY-033` steps 5-6, `TC-WDAY-035` step 2, the index, the derived list and M-24; the shared validator is explicitly allowed and two private copies are rejected. **RR1-04 (minor):** re-aligned to spec 1.3 — front matter, §2, GAP-T1, `TC-WDAY-039` preconditions, §7.3 — so the delivery commit re-pins the table and the pages it pins, `doc/00-index.md` is inside the checked eight-page set, and the dispatch-engine page and glossary move to the `system_spec_update` residual. **RR1-08 (minor):** `TC-WDAY-008` step 5 is dropped (it would self-trip the scans) and the case stays hermetic by construction; `TC-WDAY-034` step 3 scans **newly coined identifiers** only; the 3/3 probe budget is attributed to `peakWindowEndInstantMs` per call in `TC-WDAY-009` and the NFR-7 row. Also added on the reviewer's tree verification: `TC-WDAY-025` step 8 requires the local `isClosed` helper to forward `days` (M-28), and `TC-WDAY-011` step 5 re-pins **both** `provider-evidence-bounds` length pins, positive and negative (M-29). §8.1 gains three risks. **39 cases** (no case added); **28/28 AC coverage holds**. |

| 1.4 | 2026-12-05T13:40:00Z | @test-plan-writer (GH-382, phase 3, after DoR iteration 2) | Remediated for the readiness gate's findings RR2-01..RR2-03 and RR2-05..RR2-08, with the RR2-04 mirrors in this file. **RR2-01 (blocking):** the pre-midnight instants move from 23:59:59 (second-of-day 86399, outside every declarable half-open window) to **23:59:58** — Tokyo `2026-06-01T14:59:58Z`, Honolulu `2026-06-02T09:59:58Z` — keeping the `15:00:00Z` / `10:00:00Z` midnight instants; `TC-WDAY-005`, its §6 row and `TC-WDAY-006` describe a two-second straddle, `TC-WDAY-006`'s Tokyo rows declare a `0:86399` span, and `TC-WDAY-010` gains the half-open-cap negative arm (23:59:59 clear, 23:59:58 parked) with all its day rows pinned at noon. **RR2-02 (blocking):** `TC-WDAY-013`'s contributors become overlapping-unequal — A `["mon","tue","wed"]`, B `["wed","thu","fri"]`, both `21600:36000`, resolved on a Wednesday 07:00Z — so both entries park and A's set is distinguishable from B's, the union and the intersection; the reversed-order arm keeps B first and M-31 names the disjoint-fixture failure. **RR2-03 (material):** the export pins are restated module by module — one name (`PROVIDER_PEAK_DAYS`) in both JSON contract inventories and the contracts barrel, two names (`peakDayGoverns`, `parsePeakDays`) in the `provider/peak.ts` executable-allowance row and the provider barrel — in `TC-WDAY-033` step 6, `TC-WDAY-034` step 4, §3.1, §3.3 `NFR-6`, §6 and M-24. **RR2-05:** `TC-WDAY-037` step 4 asserts on code identifiers only (no `days`/`weekday` token, no `./peak.js` import), not an absolute absence of the word `peak`. **RR2-06:** `TC-WDAY-009` takes the non-governed arm against the **clear-reading** baseline and states absolute counts. **RR2-08:** `TC-WDAY-021` step 4 states declared-order first-open for overlapping windows and limits "separate episodes" to non-overlapping ones. **Nits:** the missing **1.2** row is restored; `TC-WDAY-035`'s canary is named as the `spyOn(globalThis, "fetch")` form; `TC-WDAY-016` step 1 names `resolveConfig` as the only schema-applying seam. **RR2-04 mirrors:** the false "profile name carried separately" clause is replaced by "the failure does not name the profile, a pre-existing diagnostic gap this change does not touch" in §2, §3.2, `TC-WDAY-018` and §8.3. §8.1 gains one risk row; §10 records 1.4. **39 cases** (no case added); **28/28 AC coverage holds**. |

| 1.5 | 2026-12-05T20:10:00Z | @test-plan-writer (GH-382, phase 3, after code review iteration 1) | Remediated for the review's findings. **F-1 (major, PM ruled):** the shipped default stays **day-less**; `TC-WDAY-017` flips to assert the exact four-field window with no `days` member and a daily seven-day park, and `TC-WDAY-031` gains the **layered-resolution arm** (hours-only adopter overlay through `resolveConfig` over `PRODUCTION_DEFAULTS`, resolved window day-less, Saturday 02:00Z parks) plus a declared-days positive control, with M-32. **F-2:** `TC-WDAY-028` step 6 restores the weekday 07:00Z inside-the-window refusal asserting the verbatim `["delivery:ineligible:condition+condition", "paid:ineligible:condition"]` and the two/one `peak-window` blockers, beside the corrected 02:00Z/05:00Z arms, with M-33. **F-3 (part):** `TC-WDAY-039` step 9 requires the four superseded guide phrases to become **stale** as well as un-required and an injected superseded sentence to fail by name; M-34. **F-4:** `TC-WDAY-011` steps 1 and 3 now name the production engine, a real temporary store, `readProviderParkViews` and `createConfigProgram`'s rendered `parks list --json`, with M-35. Updated §1 (guarantee 6), §1.1, §2 (spec 1.5 on disk / 1.6 in revision; defaults row), §3.1 (`AC-F3-1`, `AC-F5-2`, `AC-F5-5`, `AC-F6-1`), §3.2 `DM-6`, §3.3 (`NFR-3`, `NFR-10`), §5.1 `TC-WDAY-017`, §7.1 map, §7.2 M-32..M-35, §8.3 (review findings and closure) and §10. **39 cases** (no case added); **28/28 AC coverage holds**. |

## 10. Test Execution Log

Populated during delivery. A case is only recorded as run when its suite executed and reported; a selective run that executed nothing is recorded as `nothing selected`, never as a pass (`.ai/rules/testing-strategy.md`).

| TC ID | Run Date | Result | Evidence (command, suite, note) |
|---|---|---|---|
| TC-WDAY-001..TC-WDAY-039 | — | Not run | Plan authored at phase 3, revised to 1.1 against specification revision 1.1, to 1.2 for plan-time findings T-1..T-11, to 1.3/1.4 for DoR iterations 1 and 2, and to 1.5 for code-review iteration 1 (F-1..F-4); no delivery yet. |

**Gate evidence to capture at the delivered commit.** The full `TMPDIR=$PWD/tmp/tmpdir pnpm check` output summary, the affected declaration (`bun run scripts/gate/battery-durations.ts affected --base origin/main-tools`), the `tests/boundaries` result, the changeset pre-check exit code, the `doc-conformance` result after the delivery commit and again after the `system_spec_update` residual, the re-pinned `TC-POL-CFG-009` / `TC-POL-NOM-002` arms (including the `isClosed` `days` forwarding and the restored 07:00Z multi-blocker string), both `provider-evidence-bounds` length pins, the day-less shipped default with the layered-resolution arm, the persisted-and-rendered `parks list` evidence, and the per-suite pass counts for the suites named in §7.1.
