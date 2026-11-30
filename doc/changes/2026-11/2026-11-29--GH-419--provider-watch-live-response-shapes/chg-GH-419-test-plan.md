---
id: chg-GH-419-test-plan
status: Proposed
created: 2026-11-29
last_updated: 2026-11-29
owners: ["engineering"]
service: "provider watching: the `deepseek-balance` and `coding-plan-windows` watch mappings, the watch-target `currency` key, and the `provider watch status` view"
labels: [change, m4, provider, watch, quota, defect, config]
version_impact: minor
summary: "Verification map for GH-419: both live watch mappings normalize the response shapes their APIs actually return (DeepSeek `is_available` + `balance_infos[]` decimal strings; Z.AI `code`/`success` + `data.limits[]`), the crossed-token-limit rule parks only on a real future reset and never on a past one (Appendix B truth table, byte for byte), an unknown shape fails loudly with a sorted, allowlisted, bounded `observedFields` list and is never clear, `is_available: false` is the delivered exhaustion-class refusal rather than an outage, the watch coding-plan mapping and the delivered `provider quota` path agree on token verdict and park expiry over the same committed fixtures (cross-path parity, including the shared malformed-reset classification), `provider watch status` carries an additive `limits` array and per-limit human lines, and the whole battery stays hermetic and additive: committed neutral fixtures only, zero live network, zero live credential reads, zero real sleeps, unchanged closed sets, and one lockstep changeset. 45 cases; 27 of 28 ACs automated, AC-F9-2 a declared manual credentialed-host check with an explicit non-execution record."
links:
  change_spec: ./chg-GH-419-spec.md
  implementation_plan: ./chg-GH-419-plan.yaml   # phase-4 artifact; not present when this plan was written
  testing_strategy: ../../../../.ai/rules/testing-strategy.md
---

# Test Plan - M4-S48: The provider watches cannot read the live quota and balance APIs (M4)

## 1. Scope and Objectives

The behaviour under protection is the one the ticket names: on a healthy host, `provider watch status` must report what the provider actually returns instead of a false `provider-outage`. Today both live watch mappings read shapes the vendors do not send — DeepSeek requires a numeric top-level `balance`, Z.AI coding plan requires top-level `weekly`/`rolling` objects — so every live read is classified malformed, and the same Z.AI endpoint is already read correctly by a second normalizer on the `provider quota` path. This change makes the two watch mappings read the documented live shapes, settles the operator-visible consequences (an optional `currency`, fail-loud unknown-shape evidence, the `is_available: false` refusal, per-limit evidence), and reconciles the two normalizers of one endpoint at the contract level.

The integrity risks this plan pins are the ones where a plausible implementation is silently wrong: a park whose expiry is already past (the delivered watch mapping clamps `waitSeconds` to zero and still parks); an unknown shape that resolves to `clear`; an `observedFields` list that carries vendor values, arbitrary key names, or grows unbounded; a declared currency that silently falls back to a sum; `is_available: false` reported as a transport outage; a per-limit view built by parsing the summary string instead of projecting the snapshot; the two Z.AI normalizers drifting apart again; a golden or inventory pin moved to keep the battery green; and a re-pinned delivered suite that hid a real regression behind a fixture edit.

The plan is a verification map, not an execution claim: nothing here was run against a new implementation at authoring time, and phase ownership belongs to `chg-GH-419-plan.yaml`, authored in phase 4 after this plan. All 28 acceptance criteria are mapped in §3.1; 27 are covered by at least one executable case, and AC-F9-2 is the declared manual credentialed-host check with an evidence procedure and a non-execution record (§8.3). The ticket's five acceptance criteria are traced in §3.1, the eight design settlements (DEC-1..DEC-8) in the settlement table beside it, and the five spec-side findings this plan found are recorded in §8.3 and resolved by change spec v1.1.

### 1.1 In Scope

- **F-1, the DeepSeek live balance envelope**: `is_available` plus a non-empty `balance_infos[]`; per-entry `currency` and decimal-string `total_balance`; decimal parsing (comparison precision) versus two-decimal display rounding; the at-or-above-floor clear arm and the strictly-below-floor `provider.quota.exceeded` / `below-floor:top-up` refusal; `granted_balance` and `topped_up_balance` documented and pinned but never gating; invalid, negative, or missing `total_balance` and missing or non-string `currency` as malformed.
- **F-2, the coding-plan live envelope**: `code === 200` and `success === true`; `data.limits[]` as a required array with an empty array as a valid empty snapshot; per-entry string `type` and non-negative integer `percentage`; `nextResetTime` absent/`null` as "no reset" and a present non-null non-numeric value as malformed; every limit carried in the snapshot; `TIME_LIMIT` as count evidence that never parks; every `TOKENS_LIMIT` evaluated against the threshold.
- **F-3, parking and past resets**: the full Appendix B truth table (empty crossed set, one future reset, two future resets, all-past-and-valid, mixed past/absent, `reset == nowMs`, one past plus one future), `expiresAtMs > nowMs` and `waitSeconds = ceil((expiresAtMs - nowMs) / 1000)` at every park, and the boundary arithmetic at one millisecond on each side of a reset.
- **F-4 / DM-1 / DM-2, the currency basis**: the additive optional watch-target `currency`, exact case-sensitive selection, the currency-absent malformed failure that never sums, the no-declaration sum fallback with its "sum of N currencies" basis in the summary, duplicate declared-currency malformed, the 3-letter-uppercase grammar with a classified configuration refusal naming `watch.<name>.currency`, and the threading from configuration through the reader to the mapping port.
- **F-5 / DM-3 / DM-5, unknown-shape evidence**: `failed` with `provider.quota.malformed`, the stable unknown-shape class, the view source `malformed: unknown_shape`, the watch condition `provider-outage` (no new condition member), an additive optional `observedFields` of documented field-path names only — sorted, deduplicated, allowlisted, bounded (≤ 16 entries, ≤ 64 characters each, ≤ 256 bytes total) — present but empty for a parsed object with nothing documented, absent entirely for a non-JSON or non-object body; extra undocumented fields ignored.
- **F-6, the account-unavailable refusal**: `is_available: false` evaluated before any balance parsing, the delivered `provider.quota.exceeded` identity, `quota-exhausted` condition, `provider.quota.reset_missing` announcement, a distinct account-unavailable top-up failure class, and never `provider.outage`; absent or non-boolean `is_available` as the malformed unknown shape.
- **F-7 / DM-4, per-limit evidence**: the additive optional `limits` array on the watch condition view for clear and parked results (empty for DeepSeek), absent for failed results, and one indented human line per limit with type, percentage, and reset rendered as UTC ISO-8601 or `none`; the malformed human line naming the class and the met fields; deliberate golden updates.
- **F-8 / NFR-9, the shared endpoint rule**: the coding-plan watch mapping and the delivered `normalizeQuotaEnvelopeResult` + `evaluateQuotaSnapshot` agree on token verdict and park expiry over the same fixtures at the same threshold and `nowMs`, the watch snapshot additionally carries count limits, and the malformed-reset reconciliation holds on both paths.
- **F-9 / NFR-1..NFR-4, hermetic and additive evidence**: committed neutral fixtures as the only vendor bodies, zero live network, zero live credential reads, zero real sleeps, no secret or raw body in any snapshot/source/view/observed field/golden, byte-identical repeated runs, unchanged closed sets (three mapping kinds, six watch conditions, no new announcement or error identity, no new record kind), unchanged read-only posture, deliberate inventory pins, and the standing lockstep changeset.
- **Backward compatibility as a test**: a watch target without `currency` loads and behaves as the sum basis at the mapping level, existing consumers compile against additive optional members, and the `provider quota` output shape is untouched.

### 1.2 Out of Scope & Known Gaps

- **The live credentialed-host check (AC-F9-2)** is manual and cannot run on this lane: neither `ZAI_API_KEY` nor `DEEPSEEK_API_KEY` resolves per the change's pm-notes. It is a declared manual case with an evidence procedure and a recorded non-execution (§5.2 TC-WLIVE-001, §8.3). No case simulates a live clear.
- **Real vendor endpoints.** Never contacted. Every vendor body is a committed fixture or an inline body in the suite; the transport is injected and counted; no credential source is read.
- **The `openai-usage-windows` mapping, its fixtures, and its window-end park rule** (spec NG-1, §7.2). Its delivered suites stay authoritative and are re-run because the shared park vocabulary and the watch reader are touched; nothing in that mapping is re-pinned.
- **The `provider quota` output shape, CLI surface, and view vocabulary** (spec NG-2). Only the named malformed-reset classification is reconciled, and the two delivered assertions it invalidates are re-pinned deliberately (TC-WPARITY-003).
- **Peak-window, park, switch, pacing, budget, and re-evaluation policy** (spec NG-3): unchanged and not re-tested beyond the delivered suites that already cover them.
- **Persisted readings, parks, or announcements from the watch path** (spec NG-6): the watch path stays read-only; the plan asserts the absence rather than inventing a durable fact.
- **Phase-7 documentation reconciliation** across the delivered five pages: `feature-provider-profiles.md` (opening summary clauses, Configuration Model watch-target key enumeration, Watching table rows, source summaries, and the view member list with `limits` and `observedFields`), `feature-config-layer.md` (the `currency` key, its 3-letter uppercase grammar, the `watch.<name>.currency` refusal, and the sum-versus-declared trade-off), `feature-provider-engine.md` (whose malformed list gains the mistyped reset and whose `provider.quota.reset_missing` rule narrows to an absent or `null` reset), the `doc/guides/provider-conditions-and-parks.md` guide (the malformed-versus-reset-missing distinction), and the M1 `doc/planning/oss-tooling/milestones/m1/commands/provider.md` reference (the `watch status` page and its per-limit evidence). It is a delivery obligation under spec §22 and Appendix E bullet 11, not an acceptance criterion, so it carries no TC here; the aggregate `pnpm check` still runs `tests/checks/doc-conformance.test.ts` over whatever phase 7 edits, and a doc edit that breaks the phrase table is a gate failure, not a silent pass.
- **Code consolidation of the two Z.AI normalizers** (spec §7.3): explicitly deferred; this plan proves the contract, not a shared implementation.
- **`unit` and `number` rendering** (spec §7.3): documented and pinned by the fixtures and the contract test, never surfaced in the view.

### 1.3 Definition of Done (consolidated)

The change is Done when each of the following holds, judged from evidence rather than assertion. This complements §3's matrix; it does not replace it.

1. **Every AC proven by its mapped cases** (§3.1): all 27 automated ACs have at least one executable case whose assertions are named, and AC-F9-2's record exists on the pull request (executed or honestly non-executed with its reason).
2. **The past-reset table is exhaustive**: TC-WPARK-001 walks all four Appendix B rows plus `reset == nowMs`, and every park assertion in the plan checks `expiresAtMs > nowMs` and `waitSeconds = ceil((expiresAtMs - nowMs) / 1000)` (§5.2).
3. **Parity is executable, not asserted in prose**: TC-WPARITY-001..003 run both Z.AI paths over the same fixtures at the same threshold and `nowMs` and compare token verdicts, park expiries, and the malformed-reset class.
4. **Hermeticity**: zero live network, zero live credential reads, zero real sleeps, zero secret or raw-body bytes in surfaced data or goldens, and byte-identical repeated runs (TC-WHERM-001..004).
5. **Closed sets unchanged**: three mapping kinds, six watch conditions, no new announcement code, error identity, record kind, transport, or timer (TC-WSTRUCT-001), and the pre-existing suites that pin them run unmodified.
6. **Gates green with recorded evidence**: `TMPDIR=$PWD/tmp/tmpdir pnpm check` passes; the change's targeted suites pass while working; the phase-9 commit-range gate `./scripts/lint-commit-range.sh --base origin/main-tools` is PM-run and returns PASS or SKIP with a reason (§7.1). A check that did not run is never reported as passing.
7. **Release invariant**: exactly one new lockstep changeset naming the five fixed-group packages at `minor`, landed before the first gate run (TC-WGATE-001).
8. **Every plan phase complete with per-phase `notes:` evidence** in `chg-GH-419-pm-notes.yaml`, and no AC met only by a TODO row (there are none).

## 2. References

- Change specification v1.4: `./chg-GH-419-spec.md` — §4 goals G-1..G-7 and §4.1 success metrics; §5 capabilities F-1..F-9 and §5.1 capability details (F-1 decimal/rounding and currency reads, F-2 envelope and limit-entry rules, F-3 past-reset rule, F-4 currency basis, F-5 unknown-shape evidence, F-6 flag-before-parse ordering, F-7 view and human rendering, F-8 shared rule, F-9 fixture and hermetic evidence); §6 flows 1–4; §7 scope boundaries; §8.1 endpoint contracts and read/gating fields, §8.2 the reused announcement/error/condition members and the closed sets, §8.3 DM-1..DM-7, §8.5 backward compatibility; §9 NFR-1..NFR-12; §10 observability; §11 risks RSK-1..RSK-10; §12 assumptions; §17 acceptance criteria AC-F1-1..AC-F9-3 with the ticket trace, the settlement trace, and the design-settlement trace; §18 rollout (evidence convention `TMPDIR=$PWD/tmp/tmpdir`, one changeset, deliberate fixture replacement); §19 no migration; §20 privacy; §21 security; §22 maintenance; §24 Appendix A (the two documented-field allowlists, also the `observedFields` allowlists), Appendix B (the past-reset truth table), Appendix C (neutral fixture sketches), Appendix E (the Definition of Done).
- PM notes: `./chg-GH-419-pm-notes.yaml` — the intake scope reading (its four-item scope list), the delivered-code corroboration of the Z.AI live shape, the two design encodings settled as DEC-1/DEC-2, the recorded verification boundary (hermetic suite; AC-5 manual and conditional on both credentials), and the doc-reconciliation targets carried to phase 7.
- Testing strategy: `.ai/rules/testing-strategy.md` — `bun:test` under `tests/**/*.test.ts`; fixtures never named `*.test.ts`; permanent suites assert the current tree, never a branch diff; goldens updated only by deliberate regeneration; aggregate gate `pnpm check`; module→layer mapping (`packages/**` → `bun test tests/structure tests/behaviour` + boundaries + `pnpm typecheck`); record evidence in change artifacts.
- Ticket: `juliusz-cwiakalski/agentic-delivery-os` issue #419 (M4-S48, milestone "M4: Jaiship-native delivery") — the five required behaviours, five acceptance criteria, and the observed live response shapes.
- Delivered code the assertions rest on: `packages/core/src/provider/quota.ts` (`normalizeQuotaEnvelopeResult`, `evaluateQuotaSnapshot`, `evaluateQuotaResponse`, `createProviderWatchStatus`, `conditionForFailure`, `watchObservationAgeSeconds`, `isWatchObservationStale`, `clampWatchParkExpiry`); `packages/adapters/src/provider-quota/{index,coding-plan,deepseek,openai}.ts` (`createProviderWatchMappings`, the three pure normalizers); `packages/core/src/contracts/{provider,provider-profile}.ts` (`PROVIDER_WATCH_MAPPING_KINDS`, `PROVIDER_WATCH_CONDITIONS`, `ProviderWatchTarget`, `ProviderWatchSnapshot`, `ProviderWatchNormalization`, `ProviderWatchMappingPort`, `ProviderWatchConditionView`, `QuotaLimit`); `packages/core/src/config/catalog.ts` (`PROVIDER_WATCH_TARGET`); `packages/core/src/provider/validate.ts` (`parseWatchTarget`, the exact-key allowlist); `packages/cli/src/commands/provider.ts` (the `watch status` grammar and the human projection at the `isWatchStatusData` branch); `packages/core/src/provider/parks.ts` (`formatUtcIso`).
- Delivered test prior art this plan extends: `tests/behaviour/provider-watch-mappings.test.ts` (TC-PROFILE-016..019, the three mappings over the current fixtures), `tests/behaviour/provider-watch-status.test.ts` (TC-PROFILE-020/045, the read-only status view and its source summaries), `tests/behaviour/provider-watch-freshness.test.ts` (TC-WFRESH-001..009, the reader over `coding-plan/nominal.json`), `tests/behaviour/provider-profile-edge-wiring.test.ts` (TC-PROFILE-043..046/059/060/075/079, whose transport stub still returns the old DeepSeek shape), `tests/behaviour/provider-profile-legacy-decision-table.test.ts` (TC-PROFILE-051, the threshold crossing over `coding-plan/nominal.json`/`boundary.json`), `tests/behaviour/provider-quota-evaluation.test.ts` (the delivered core-path cells this change re-pins), `tests/golden/provider-watch-status.test.ts` with `tests/fixtures/provider/profile/golden/{run.ts,data.ts,watch-status.json,watch-status.txt}`, `tests/structure/provider-watch-contract.test.ts` (TC-WFRESH-004/008: the six-value set, the forbidden-token scan, the runtime block), `tests/structure/provider-profile-contract.test.ts` (the three mapping kinds), `tests/structure/content-inventory.test.ts` + `tests/structure/inventory.json` + `EXECUTABLE_ALLOWANCES`, `tests/structure/port-contract-inventory.test.ts` + `tests/fixtures/ports/v1-contract-inventory.json`, `tests/checks/provider-hermetic.test.ts` (the auto-scan of `tests/behaviour/provider-*.test.ts`), `tests/checks/provider-profile-evidence-bounds.test.ts` (TC-WFRESH-010, the exact seven-key stale view), `tests/checks/privacy-release.test.ts` (TC-RELEASE-001), `tests/structure/changeset-additivity.test.ts` (TC-SYNC-011).
- Related decisions: spec DEC-1..DEC-8 (§15); no separate decision record is required because no guarded set changes.

## 3. Coverage Overview

Every AC maps to at least one named case and every case traces to at least one AC or NFR; no AC is TODO. The `TC-WSHAPE`, `TC-WPARK`, `TC-WCURR`, `TC-WREFUSE`, `TC-WVIEW`, `TC-WPARITY`, `TC-WHERM`, `TC-WSTRUCT`, `TC-WLIVE`, and `TC-WGATE` prefixes were checked against the delivered tree immediately before authoring (grep over `tests/` and `doc/` returned no file for any of them). The delivered `TC-PROFILE-*` and `TC-WFRESH-*` series are **not** reused: those ids identify delivered cases over the old shapes, and this plan updates their fixtures and expectations rather than redefining their names.

### 3.1 Functional Coverage (F-#, AC-#)

| AC ID | Criterion (compressed) | TC ID(s) | Status |
|-------|------------------------|----------|--------|
| AC-F1-1 | The live DeepSeek fixture with `is_available: true` and a resolved `total_balance` at or above the floor is `clear` with mapping `deepseek-balance` and a summary naming amount, basis, and floor, with no secret and no raw body | TC-WSHAPE-001, TC-WSHAPE-006, TC-WSHAPE-008, TC-WHERM-003 | Covered |
| AC-F1-2 | A declared currency matching exactly one entry resolves that entry's `total_balance` | TC-WSHAPE-002, TC-WCURR-003 | Covered |
| AC-F1-3 | A declared currency matching no entry is `failed` with `provider.quota.malformed` and a currency-absent class — never clear, never a silent sum | TC-WSHAPE-003 | Covered |
| AC-F1-4 | With no declared currency and two or more entries the resolved balance is the decimal sum and the summary says it is a sum of the currencies | TC-WSHAPE-005 | Covered |
| AC-F1-5 | Two entries whose `currency` equals the declared currency is `failed` with `provider.quota.malformed` and a duplicate-currency class — never clear, never a first-match selection | TC-WSHAPE-004 | Covered |
| AC-F2-1 | The live Z.AI fixture with every token limit below the threshold is `clear`, every token and count limit is present with its integer percentage and optional reset, and the summary names the limit counts | TC-WSHAPE-010, TC-WSHAPE-012 | Covered |
| AC-F2-2 | A count limit at or above the threshold with every token limit below it is `clear`, creates no park, and is still evidenced | TC-WSHAPE-011, TC-WSHAPE-014 | Covered |
| AC-F3-1 | One crossed token limit with a reset strictly after `nowMs` is `parked` at `quota-exhausted` with `expiresAtMs` equal to that reset and `waitSeconds = ceil((reset - nowMs) / 1000)` | TC-WPARK-001, TC-WPARK-002 | Covered |
| AC-F3-2 | Two crossed token limits with future resets park at the earlier reset | TC-WPARK-001, TC-WPARK-002 | Covered |
| AC-F3-3 | A crossed limit whose reset is at or before `nowMs`, no crossed future reset, and a valid reset on every crossed limit is `clear`, with no park carrying a past expiry | TC-WPARK-001, TC-WPARK-002 | Covered |
| AC-F3-4 | Crossed limits where at least one has no valid reset and none has a future reset is `failed` with `provider.quota.exceeded` and `provider.quota.reset_missing` — never clear | TC-WPARK-001, TC-WPARITY-002 | Covered |
| AC-F3-5 | One past and one future reset across crossed limits parks at the future reset | TC-WPARK-001 | Covered |
| AC-F4-1 | A `currency` outside the 3-letter uppercase grammar is refused with a classified configuration error naming `watch.<name>.currency` and no partial target | TC-WCURR-001 | Covered |
| AC-F4-2 | A watch target without `currency` validates, loads unchanged, and the mapping receives no currency | TC-WCURR-002, TC-WCURR-003 | Covered |
| AC-F5-1 | A **JSON object** response containing none of the documented fields is `failed`, `provider.quota.malformed`, unknown-shape class, source naming `malformed`, empty bounded `observedFields`, watch condition `provider-outage`, never clear (TC-WSHAPE-019 keeps the non-object arm — non-JSON and non-object bodies, `observedFields` absent — governed by F-5/DM-3 and carrying no AC of its own) | TC-WSHAPE-015, TC-WSHAPE-019 | Covered |
| AC-F5-2 | A partial or mistyped shape is malformed and `observedFields` lists exactly the documented paths present, sorted, with no values | TC-WSHAPE-016, TC-WSHAPE-007, TC-WSHAPE-013, TC-WSHAPE-021 | Covered |
| AC-F5-3 | Extra undocumented fields are ignored and the documented verdict is unchanged | TC-WSHAPE-017 | Covered |
| AC-F5-4 | A renamed documented field is the malformed unknown-shape failure, never clear | TC-WSHAPE-018 | Covered |
| AC-F6-1 | `is_available: false` is `failed` with `provider.quota.exceeded`, condition `quota-exhausted` (not `provider-outage`), announcement `provider.quota.reset_missing`, and an account-unavailable top-up failure class | TC-WREFUSE-001, TC-WREFUSE-002 | Covered |
| AC-F6-2 | `is_available` absent or not boolean is the malformed unknown-shape failure — never the refusal, never clear | TC-WSHAPE-021, TC-WREFUSE-002 | Covered |
| AC-F7-1 | A successful coding-plan normalization renders every limit's type, percentage, and reset (or `none`) in human output and the same limits in the machine view | TC-WVIEW-001, TC-WVIEW-003, TC-WVIEW-004 | Covered |
| AC-F7-2 | A malformed unknown shape renders the malformed class and the met fields in human output and carries `observedFields` in the machine view | TC-WVIEW-002 | Covered |
| AC-F8-1 | Over the same fixture, threshold, and `nowMs`, both Z.AI paths agree on token verdict and park expiry, and the watch snapshot additionally carries the count limit as evidence | TC-WPARITY-001, TC-WSHAPE-014 | Covered |
| AC-F8-2 | Given the shared fixtures whose crossed token limits are all past on one and mixed past/absent on the other, when both the coding-plan watch mapping and the `provider quota` evaluation run, then both return `clear` for the all-past fixture and both return `reset_missing` for the mixed fixture | TC-WPARITY-002, TC-WPARITY-003 | Covered |
| AC-F8-3 | A present, non-null, non-finite `nextResetTime` is `provider.quota.malformed` on both paths, with neither parking nor reporting `provider.quota.reset_missing` | TC-WPARITY-003, TC-WSHAPE-013 | Covered |
| AC-F9-1 | One DeepSeek and one Z.AI fixture pin the exact documented keys and types of each live shape with neutral values | TC-WSHAPE-001, TC-WSHAPE-010, TC-WSTRUCT-003 | Covered |
| AC-F9-2 | Given the manual live check is recorded on the pull request, when the change is presented for review, then the record states either (a) both `ZAI_API_KEY` and `DEEPSEEK_API_KEY` resolved and both declared targets reported `clear` with evidence, with the command, exit code, and the two conditions and no account figures, or (b) the non-execution, the command, and the reason a credential did not resolve; a simulated `clear` never appears | TC-WLIVE-001 | **Manual** (declared, §8.3) |
| AC-F9-3 | The automated suite performs zero live network calls, zero live credential reads, and zero real sleeps, using only committed fixtures and injected `nowMs` | TC-WHERM-001, TC-WHERM-002, TC-WHERM-004 | Covered |

Functional capability roll-up:

| F-# | Capability | TC ID(s) |
|-----|------------|----------|
| F-1 | DeepSeek reads the live `is_available` + `balance_infos[]` envelope | TC-WSHAPE-001, TC-WSHAPE-006, TC-WSHAPE-007, TC-WSHAPE-008, TC-WSHAPE-009 |
| F-2 | Coding plan reads the live `data.limits[]` envelope with token and count limits | TC-WSHAPE-010, TC-WSHAPE-011, TC-WSHAPE-012, TC-WSHAPE-013, TC-WSHAPE-014 |
| F-3 | Crossed token limits park at the earliest crossed reset; past resets clear; mixed past/absent fails | TC-WPARK-001, TC-WPARK-002, TC-WPARITY-002 |
| F-4 | Declared currency exact match with a sum fallback | TC-WSHAPE-002, TC-WSHAPE-003, TC-WSHAPE-004, TC-WSHAPE-005, TC-WCURR-001..003 |
| F-5 | Unknown shapes fail loudly with bounded met-field evidence, never clear | TC-WSHAPE-015..021 |
| F-6 | `is_available: false` is a named exhaustion-class refusal, not an outage | TC-WREFUSE-001, TC-WREFUSE-002, TC-WSHAPE-009 |
| F-7 | `provider watch status` exposes per-limit percentage and reset | TC-WVIEW-001..005 |
| F-8 | One endpoint, one envelope contract, one token-exhaustion rule | TC-WPARITY-001, TC-WPARITY-002, TC-WPARITY-003 |
| F-9 | Committed fixtures pin each documented shape; the suite stays hermetic | TC-WSHAPE-001, TC-WSHAPE-010, TC-WHERM-001..004, TC-WSTRUCT-003, TC-WGATE-001 |

Ticket acceptance trace (spec §17):

| Ticket acceptance criterion | Spec criterion | TC ID(s) |
|---|---|---|
| **1.** A fixture per provider yields `clear` with evidence under the threshold | AC-F1-1, AC-F2-1 | **TC-WSHAPE-001**, **TC-WSHAPE-010**, TC-WHERM-003 |
| **2.** One crossed token limit parks until its reset; two park until the earlier | AC-F3-1, AC-F3-2 | **TC-WPARK-001**, TC-WPARK-002 |
| **3.** `is_available: false` yields the named refusal | AC-F6-1 | **TC-WREFUSE-001**, TC-WREFUSE-002 |
| **4.** A response with none of the documented fields is `malformed`, never `clear` | AC-F5-1, AC-F5-2 | **TC-WSHAPE-015**, TC-WSHAPE-016, TC-WSHAPE-019 |
| **5.** A credentialed host reports `clear` with evidence for both providers, recorded on the PR without account figures | AC-F9-2 | **TC-WLIVE-001** (manual, declared) |

Design-settlement trace (spec §17):

| Settlement | Decision | Acceptance | TC ID(s) |
|---|---|---|---|
| 1. Where the declared currency lives | DEC-1 | AC-F1-2, AC-F1-3, AC-F1-4, AC-F1-5, AC-F4-1, AC-F4-2 | TC-WSHAPE-002, TC-WSHAPE-003, TC-WSHAPE-004, TC-WSHAPE-005, TC-WCURR-001..003 |
| 2. Unknown-shape met-field evidence | DEC-2 | AC-F5-1..AC-F5-4, AC-F7-2 | TC-WSHAPE-015..020, TC-WVIEW-002 |
| 3. `is_available: false` named refusal | DEC-3 | AC-F6-1, AC-F6-2 | TC-WREFUSE-001/002, TC-WSHAPE-021 |
| 4. Two Z.AI normalizers | DEC-4 | AC-F8-1, AC-F8-2, AC-F8-3 | TC-WPARITY-001, TC-WPARITY-002, TC-WPARITY-003, TC-WSHAPE-013 |
| 5. Per-limit status visibility | DEC-5 | AC-F7-1 | TC-WVIEW-001, TC-WVIEW-003, TC-WVIEW-004 |
| 6. Past-reset semantics | DEC-6 | AC-F3-3, AC-F3-4, AC-F3-5, AC-F8-2 | TC-WPARK-001, TC-WPARITY-002 |
| 7. Fixtures pin the shape; extras tolerated | DEC-7 | AC-F9-1, AC-F5-3 | TC-WSHAPE-001, TC-WSHAPE-010, TC-WSHAPE-017, TC-WSTRUCT-003 |
| 8. Additive contracts and configuration | DEC-8 | AC-F4-2, NFR-7 | TC-WCURR-002, TC-WSTRUCT-001, TC-WVIEW-005 |

### 3.2 Interface Coverage (API-#, EVT-#, DM-#)

No HTTP endpoint, method, transport, credential style, mapping kind, or event-taxonomy member is added (spec §8.1, §8.2): the two endpoints keep their GET shape and every existing announcement/error/condition member is reused. The interface growth is seven additive elements:

| ID | Element | TC ID(s) / note |
|----|---------|-----------------|
| DM-1 | `ProviderWatchTarget.currency` — additive optional 3-letter uppercase code; absent means sum | TC-WCURR-001 (grammar refusal and acceptance), TC-WCURR-002 (absence), TC-WCURR-003 (threading) |
| DM-2 | `ProviderWatchMappingPort.normalize` input gains an optional `currency`; existing callers unchanged | TC-WCURR-003 (present and absent arms through `createProviderWatchMappings` and the reader) |
| DM-3 | `ProviderWatchNormalization.failed.observedFields` — additive optional bounded array of documented paths, names only; present (possibly empty) for a parsed object, absent for a non-JSON/non-object body | TC-WSHAPE-015, TC-WSHAPE-016, TC-WSHAPE-019, TC-WSHAPE-020 |
| DM-4 | `ProviderWatchConditionView.limits` — additive optional `QuotaLimit[]` for clear and parked results, `[]` for DeepSeek, absent for failed | TC-WVIEW-001, TC-WVIEW-005 |
| DM-5 | `ProviderWatchConditionView.observedFields` — additive optional bounded array projected from DM-3 | TC-WVIEW-002 |
| DM-6 | Configuration catalog and watch-target validator: optional `currency` plus the exact-key allowlist extension; unknown keys stay refused | TC-WCURR-001, TC-WCURR-002, TC-WSTRUCT-001 |
| DM-7 | `QuotaLimit` / `QuotaSnapshot` unchanged; the live coding-plan snapshot now populates them from `data.limits[]`, count limits included | TC-WSHAPE-010, TC-WSHAPE-014, TC-WPARITY-001 |

External integration (spec §8.4) is covered at the seam only: TC-WHERM-001 asserts the mapping modules reach no network, TC-WSTRUCT-002 asserts the reader issues exactly one transport call per declared target with zero retries, and no case opens a connection, reads a credential source, or asserts a wall-clock duration.

### 3.3 Non-Functional Coverage (NFR-#)

| NFR | Requirement | TC ID(s) / note |
|-----|-------------|-----------------|
| NFR-1 | Hermetic suite: 0 live network calls, 0 live credential reads, 0 real sleeps | TC-WHERM-001 (throwing `fetch` spy, credential-port counting, static scan of the mapping modules; `check:boundaries`' `secret-read-boundary` is the repository-level guard), TC-WHERM-002 (no timer scheduled) |
| NFR-2 | Pure mappings: 0 ambient clock/environment/filesystem/network reads; the only time input is `nowMs` | TC-WHERM-002 (two injected instants change the verdict; no `Date.now` in the mapping modules), TC-WPARK-001 (every row evaluated at an injected instant) |
| NFR-3 | Secret-free evidence: no credential value, header, or raw body in any snapshot/source/view/log/golden; the secret-canary scan passes | TC-WHERM-003 (canary in credential material, body value, and header shape; scanned across snapshot, view, observed fields, and goldens) |
| NFR-4 | Determinism: byte-identical normalization and view across repeated runs; no map-order dependence | TC-WHERM-004 (50 normalizations and 20 reader runs), TC-WVIEW-004 (the golden is the pinned byte form) |
| NFR-5 | Bounded unknown-shape evidence: defensive maxima of 16 entries, 64 characters per entry, and 256 bytes total, sorted, allowlist-only, names only; the production allowlists cannot bind them, so one pure bounding helper enforces them and a synthetic allowlist proves them, with the production maximum documented shape as the non-vacuous floor | TC-WSHAPE-020 (maximum documented shape plus a planted over-bound control) |
| NFR-6 | Read-only watch: 0 state reads and 0 state writes; no store accepted by the reader | TC-WSTRUCT-002 |
| NFR-7 | Additive contracts: no removed or renamed member; no new mapping kind, provider, record kind, transport, or timer; a config without `currency` validates and loads | TC-WSTRUCT-001, TC-WSTRUCT-003, TC-WCURR-002, TC-WVIEW-005 |
| NFR-8 | Park bounds: every park has `expiresAtMs > nowMs` and `waitSeconds = ceil((expiresAtMs - nowMs) / 1000)`; 0 parks with a past expiry | TC-WPARK-001 (asserted on every row and every park), TC-WPARK-002 (the arithmetic boundaries) |
| NFR-9 | Cross-path parity: 100% agreement on token verdict and park expiry; no case where one path clears and the other fails or parks | TC-WPARITY-001, TC-WPARITY-002, TC-WPARITY-003 |
| NFR-10 | Bounded I/O: at most one GET per declared target, 0 retries or redirects carrying credentials | TC-WSTRUCT-002 (counting transport per target; delivered redirect policy unchanged) |
| NFR-11 | Currency validation: a non-3-letter-uppercase `currency` is refused with a classified error naming `watch.<name>.currency`, no partial target | TC-WCURR-001 |
| NFR-12 | Manual evidence hygiene: 0 account figures, 0 credential values, 0 raw bodies in the PR record of the manual check | TC-WLIVE-001 (the evidence procedure enumerates what may and may not be recorded) |

## 4. Test Types and Layers

| Layer | Framework / location | Role in this plan |
|-------|----------------------|-------------------|
| Pure mapping behaviour | `bun:test`, `tests/behaviour/provider-watch-*.test.ts` | Shape normalization, currency selection and sum, decimal precision, envelope and limit-entry validation, unknown-shape evidence, the refusal, the past-reset table, and the park arithmetic — all over committed fixtures with an injected `nowMs` |
| Reader and view behaviour | `bun:test`, `tests/behaviour/provider-watch-view.test.ts` over `createProviderWatchStatus` | The additive `limits` and `observedFields` projection, the per-limit and malformed human lines, the read-only posture, and the one-call-per-target count, through the composed command path with injected seams |
| Cross-path parity | `bun:test`, `tests/behaviour/provider-watch-parity.test.ts` | The watch mapping against `normalizeQuotaEnvelopeResult` + `evaluateQuotaSnapshot` over the same fixtures at the same threshold and `nowMs` |
| Configuration | `bun:test`, `tests/behaviour/provider-watch-currency-config.test.ts` and the delivered `tests/behaviour/provider-profile-legacy-decision-table.test.ts` | The `currency` grammar, the exact-key allowlist, absence, and the threading to the port |
| Contract / structure pins | `bun:test`, `tests/structure/*.test.ts`, `tests/checks/*.test.ts` | The two documented-field allowlists, the closed sets (three mapping kinds, six conditions, no new identity), the delivered forbidden-token scan, the inventories, and the hermeticity scan |
| Golden | `bun:test`, `tests/golden/provider-watch-status.test.ts` over `tests/fixtures/provider/profile/golden/**` | The machine envelope with `limits` and the human output with per-limit lines, updated deliberately |
| Static invariants (scripts) | `pnpm check:boundaries` (`depcruise`, `ambient-globals`, `workspace-entrypoints`, `secret-read-boundary`) inside `pnpm check` | Layering and purity of the mapping modules, and the no-ambient-credential invariant (NFR-1, §21) |
| Manual | The change's pull request record | AC-F9-2's live credentialed-host check (or its honest non-execution) |
| Aggregate gate | `pnpm check` | Final verification; evidence recorded with `TMPDIR=$PWD/tmp/tmpdir` |

Fixture posture for every automated layer: the vendor body is a committed file under `tests/fixtures/provider/watch/**` (or an inline body for a one-field malformed variant), the clock is an injected instant, the transport is an injected function, the credential port is an injected function returning an obvious canary, and the mapping port is either the real `createProviderWatchMappings()` or a recording double. No act reads the filesystem beyond the fixture file, opens a socket, or sleeps. Fixtures are never named `*.test.ts`.

## 5. Test Scenarios

### 5.1 Scenario Index

| TC ID | Title | Type | Level | Priority | AC Coverage |
|-------|-------|------|-------|----------|-------------|
| TC-WSHAPE-001 | DeepSeek live clear shape: `is_available` + `balance_infos[]`, at/above and below the floor, summary names amount/basis/floor | Happy Path + Negative | behaviour | High | AC-F1-1, AC-F9-1, F-1, NFR-3 |
| TC-WSHAPE-002 | Declared currency selects the matching entry (not the sum) | Happy Path | behaviour | High | AC-F1-2, F-4 |
| TC-WSHAPE-003 | Declared currency absent from the response is the currency-absent malformed failure, never a sum | Negative | behaviour | High | AC-F1-3, F-4, F-5 |
| TC-WSHAPE-004 | Duplicate declared currency is `provider.quota.malformed` with a duplicate-currency class, never first-match; without a declaration the same body sums | Corner Case | behaviour | High | AC-F1-5, F-4, F-5 |
| TC-WSHAPE-005 | No declared currency sums every `total_balance` and the summary names the sum basis | Happy Path | behaviour | High | AC-F1-4, F-4 |
| TC-WSHAPE-006 | Decimal-string parsing: comparison uses the parsed value, display rounds to two digits | Corner Case | behaviour | High | AC-F1-1, F-1 |
| TC-WSHAPE-007 | Invalid balances and currencies are malformed with met-field evidence, never clear | Negative | behaviour | High | AC-F5-2, F-1 |
| TC-WSHAPE-008 | `granted_balance` and `topped_up_balance` are documented and tolerated but never gate | Edge Case | behaviour | Medium | AC-F1-1, F-1, DEC-7 |
| TC-WSHAPE-009 | `is_available: true` with an empty `balance_infos[]` is malformed | Negative | behaviour | High | F-1, F-6 |
| TC-WSHAPE-010 | Coding-plan live clear shape: every limit present with type/percentage/reset and limit counts in the summary | Happy Path | behaviour | High | AC-F2-1, AC-F9-1, F-2 |
| TC-WSHAPE-011 | A count limit at or above the threshold creates no park and is still evidenced | Edge Case | behaviour | High | AC-F2-2, F-2, F-3 |
| TC-WSHAPE-012 | The envelope gate and the empty snapshot: `code`/`success`/`data`/`limits` rules, empty limits clear with zero limits | Negative + Edge Case | behaviour | High | AC-F2-1, F-2, F-8 |
| TC-WSHAPE-013 | Limit-entry validation and reset typing: non-object, non-string type, non-integer/negative percentage, `null` = no reset, present non-numeric = `provider.quota.malformed` regardless of threshold | Negative + Corner Case | behaviour | Critical | AC-F5-2, AC-F8-3, F-2, F-8 |
| TC-WSHAPE-014 | Count limits survive into the snapshot as evidence and never influence exhaustion | Happy Path | behaviour + parity | High | AC-F2-2, AC-F8-1, DM-7 |
| TC-WSHAPE-015 | A response with none of the documented fields: empty `observedFields`, unknown-shape class, `provider-outage` condition, never clear | Negative | behaviour + structure | Critical | AC-F5-1, F-5, NFR-5 |
| TC-WSHAPE-016 | A partial or mistyped shape lists exactly the documented paths present, sorted, names only | Negative | behaviour | Critical | AC-F5-2, F-5, NFR-5 |
| TC-WSHAPE-017 | Extra undocumented fields are ignored: byte-identical snapshot to the documented fixture | Edge Case | behaviour | High | AC-F5-3, F-5 |
| TC-WSHAPE-018 | A renamed documented field is the unknown-shape failure, never clear | Negative | behaviour | Critical | AC-F5-4, F-5 |
| TC-WSHAPE-019 | Non-JSON and non-object bodies are malformed with no `observedFields` key at all | Negative | behaviour | High | AC-F5-1, F-5 |
| TC-WSHAPE-020 | The NFR-5 bounds hold at the maximum documented shape and clip a planted over-bound list | Corner Case | unit + behaviour | High | F-5, NFR-5, RSK-7 |
| TC-WSHAPE-021 | `is_available` absent or non-boolean is the malformed unknown shape, not the refusal | Negative | behaviour | High | AC-F6-2, F-6, F-5 |
| TC-WPARK-001 | The complete Appendix B truth table, including `reset == nowMs`, with park bounds asserted on every row | Corner Case | behaviour | Critical | AC-F3-1..AC-F3-5, F-3, NFR-8 |
| TC-WPARK-002 | Park arithmetic: `ceil` rounding and the one-millisecond boundaries on both sides of a reset | Corner Case | behaviour | High | AC-F3-1, AC-F3-2, NFR-8 |
| TC-WCURR-001 | An invalid `currency` is refused naming `watch.<name>.currency`, with no partial target | Negative | behaviour + structure | High | AC-F4-1, DM-1, DM-6, NFR-11 |
| TC-WCURR-002 | A target without `currency` validates and loads; the mapping receives no currency member | Regression | behaviour + structure | High | AC-F4-2, DM-1, NFR-7 |
| TC-WCURR-003 | The declared currency is threaded from configuration through the reader to the mapping port | Happy Path | behaviour | High | AC-F1-2, AC-F4-2, DM-2 |
| TC-WREFUSE-001 | `is_available: false` is the exhaustion-class refusal with a distinct account-unavailable class, never an outage | Negative | behaviour | Critical | AC-F6-1, F-6, DM-4 |
| TC-WREFUSE-002 | The flag is evaluated before balance parsing: refusal wins over a healthy frame, malformed balances, and a missing list | Corner Case | behaviour | High | AC-F6-1, AC-F6-2, F-6 |
| TC-WVIEW-001 | The machine view carries additive `limits` for clear and parked results and omits it for failed results | Happy Path | behaviour | High | AC-F7-1, DM-4 |
| TC-WVIEW-002 | A malformed unknown shape surfaces its class and met fields in human and machine form | Negative | behaviour | High | AC-F7-2, DM-5 |
| TC-WVIEW-003 | Human output prints one indented line per limit with type, percentage, and reset as UTC ISO-8601 or `none` | Happy Path | behaviour | High | AC-F7-1, F-7 |
| TC-WVIEW-004 | The watch-status goldens are updated deliberately: additive `limits` in the machine file, per-limit lines in the human file, no other churn | Regression | golden | High | AC-F7-1, F-7, NFR-4 |
| TC-WVIEW-005 | Delivered view members and states are unchanged: the stale view keeps exactly seven keys; failed results carry no `limits`; non-object bodies carry no `observedFields` | Regression | behaviour + checks | High | AC-F7-1, NFR-7 |
| TC-WPARITY-001 | Cross-path parity over the shared fixtures: identical token verdicts and park expiries at one threshold and `nowMs`, count limits watch-only | Happy Path | behaviour + parity | Critical | AC-F8-1, F-8, NFR-9 |
| TC-WPARITY-002 | The shared past-reset arms agree: all-past clears on both paths, mixed past/absent fails `reset_missing` on both | Corner Case | behaviour + parity | Critical | AC-F8-2, AC-F3-3, AC-F3-4, NFR-9 |
| TC-WPARITY-003 | A present non-numeric reset is `provider.quota.malformed` on BOTH paths (neither parks, neither reports `reset_missing`), and the two invalidated delivered core-path cells are re-pinned deliberately | Regression | behaviour + parity | Critical | AC-F8-1, AC-F8-2, AC-F8-3, F-8, DEC-4, RSK-10 |
| TC-WHERM-001 | Zero live network and zero live credential reads across every mapping and the reader (spy and scans in the checks file, fixture arms in behaviour) | Regression | checks + behaviour | Critical | AC-F9-3, NFR-1 |
| TC-WHERM-002 | Zero real sleeps and no ambient clock: the only time input is the injected `nowMs` (timer spy and clock scans in the checks file; the two-instant arm in the park table) | Regression | checks + behaviour (static) | High | AC-F9-3, NFR-2 |
| TC-WHERM-003 | Secret-free evidence: no credential, header, or raw body in snapshots, sources, views, observed fields, or goldens | Regression | checks | Critical | AC-F9-3, AC-F1-1, NFR-3 |
| TC-WHERM-004 | Determinism: byte-identical normalization and view across repeated runs, including sorted observed fields | Regression | behaviour | High | AC-F9-3, NFR-4 |
| TC-WSTRUCT-001 | Closed sets unchanged: three mapping kinds, six watch conditions, no new announcement code, error identity, record kind, transport, or timer | Regression | structure | Critical | NFR-7, DM-6, RSK-5 |
| TC-WSTRUCT-002 | Read-only and bounded: no store accepted, zero writes, one transport call per target, no forbidden capability in the reader module | Regression | structure + behaviour | High | NFR-6, NFR-10 |
| TC-WSTRUCT-003 | Inventory pins move only where required: source inventory per new file, contract inventory only on a new export name, no fixture-name pin | Regression | structure | Medium | AC-F9-1, NFR-7, RSK-1 |
| TC-WLIVE-001 | **Manual**: the credentialed-host live check, or an honest non-execution record with its reason | Manual | manual | High | AC-F9-2, NFR-12 |
| TC-WGATE-001 | The standing release invariant: exactly one new lockstep changeset, five fixed-group packages at `minor`, no version hand-edit | Regression | checks | High | §18, NFR-7 |

### 5.2 Scenario Details

#### TC-WSHAPE-001 - DeepSeek live clear shape: `is_available` + `balance_infos[]`, at/above and below the floor, summary names amount/basis/floor

**Scenario Type**: Happy Path + Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, AC-F1-1, AC-F9-1, DM-7, NFR-3, DEC-7, G-1
**Test Type(s)**: Contract, Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-deepseek-shape.test.ts` (new) over `tests/fixtures/provider/watch/deepseek/live-clear.json`, `live-at-floor.json`, `live-below-floor.json`; mapping in `packages/adapters/src/provider-quota/deepseek.ts`
**Tags**: @backend

**Preconditions**:

- The three committed live-shape fixtures: `12.50`, `5.00`, and `1.25` USD with `granted_balance`/`topped_up_balance` present.
- A declared currency `USD` for the basis arm and the floor `5`.

**Steps**:

1. Normalize `live-clear.json` with `floor: 5`, `currency: "USD"`, `status: 200`; assert `status === "clear"` and `snapshot.mapping === "deepseek-balance"`.
2. Assert the snapshot's own keys are exactly `mapping`, `limits`, `sourceSummary`, and that `limits` is an empty array (DeepSeek carries no quota limits).
3. Assert `sourceSummary` contains the resolved amount `12.50`, the floor `5.00`, and the declared basis `USD`.
4. Assert the serialized snapshot contains none of `is_available`, `balance_infos`, `granted_balance`, `topped_up_balance`, and no quoted decimal string — the snapshot carries normalized values only, never the vendor body.
5. Normalize `live-at-floor.json` (`5.00`, floor `5`); assert `clear` (at-or-above means clear).
6. Normalize `live-below-floor.json` (`1.25`, floor `5`); assert `status === "failed"`, `errorCode === "provider.quota.exceeded"`, `announcementCode === "provider.quota.reset_missing"`, `failureClass === "below-floor:top-up"` (the delivered class preserved), and no snapshot on the failure.
7. Assert the same three fixtures with the credential port returning a canary never place the canary in any returned field.

**Expected Outcome**:

- The live shape is read as documented, the verdict follows the floor with at-or-above meaning clear, and the failure keeps the delivered exhaustion identity and class.

#### TC-WSHAPE-002 - Declared currency selects the matching entry (not the sum)

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F1-2, DM-1, DEC-1
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-deepseek-shape.test.ts` over `tests/fixtures/provider/watch/deepseek/live-multi-currency.json` (USD `12.50`, EUR `3.00`)
**Tags**: @backend

**Preconditions**:

- One fixture with two currencies and a floor of `5`, so the two bases yield **different verdicts**: USD `12.50` clears, EUR `3.00` does not, and the sum `15.50` clears.

**Steps**:

1. Normalize with `currency: "EUR"`, `floor: 5`; assert `failed` with the below-floor class and a summary naming `3.00` and `EUR`.
2. Normalize with `currency: "USD"`, `floor: 5`; assert `clear` with a summary naming `12.50` and `USD`.
3. Assert neither arm reports `15.50`, so the selection is not a sum in disguise.
4. Assert the match is case-sensitive: `currency: "usd"` against a `USD` entry is the absent-case failure of TC-WSHAPE-003, not a match.

**Expected Outcome**:

- The declared currency is the basis, exactly and case-sensitively; the floor is applied to that entry only.

#### TC-WSHAPE-003 - Declared currency absent from the response is the currency-absent malformed failure, never a sum

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, F-5, AC-F1-3, DEC-1, RSK-4
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-deepseek-shape.test.ts` over `tests/fixtures/provider/watch/deepseek/live-currency-absent.json`
**Tags**: @backend

**Preconditions**:

- The multi-currency body with a declared currency (`JPY`/`GBP`) that no entry carries.

**Steps**:

1. Normalize with `currency: "JPY"`, `floor: 5`; assert `status === "failed"`, `announcementCode === "provider.quota.malformed"`, and a failure class matching `/currency[_-]absent/`.
2. Assert the failure names the declared code and the codes that were met (`USD`, `EUR`), and that no resolved amount is reported (in particular not `15.50`).
3. Assert the result is never `clear` and never `parked`.
4. Repeat with an empty-string currency and with a currency carrying different case; assert both are the same absent-class failure (not a silent sum and not a clear).

**Expected Outcome**:

- A declared currency that is absent fails loudly and names both sides of the mismatch.

#### TC-WSHAPE-004 - Duplicate declared currency is `provider.quota.malformed` with a duplicate-currency class, never first-match; without a declaration the same body sums

**Scenario Type**: Corner Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-4, F-5, AC-F1-5, §8.2 (duplicate declared currency is a malformed cause)
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-deepseek-shape.test.ts` over `tests/fixtures/provider/watch/deepseek/live-duplicate-currency.json` (two `USD` entries: `12.50`, `1.00`)
**Tags**: @backend

**Preconditions**:

- Two entries carrying the same currency code — an ambiguous basis only when the operator asks for that currency.

**Steps**:

1. Normalize with `currency: "USD"`; assert `failed` with `announcementCode === "provider.quota.malformed"` and a failure class matching `/duplicate[_-]currency/`.
2. Assert the duplicate-currency arm is never `clear` and never `parked`, and that the resolved amount is **neither** entry's `total_balance` and not their sum — no first-match, last-match, or summed selection is reported.
3. Assert the failure is distinguishable from the currency-absent class of TC-WSHAPE-003 by its class token, both naming the declared currency.
4. Normalize with no currency declared and `floor: 5`; assert `clear` with the sum basis `13.50` and a summary naming two currencies — duplicate is only illegal for a declared selection.
5. Assert the two arms differ precisely in the declared-selection rule (no other field changes).

**Expected Outcome**:

- Ambiguity under a declared currency fails as `provider.quota.malformed` with a duplicate-currency class, and the fallback sum remains well defined.

**Notes / Clarifications**:

- AC-F1-5 (spec v1.1) names this rule; spec §8.2 also lists duplicate declared currency among the malformed causes. The case is the sole coverage for AC-F1-5 and also exercises the falling-back-to-sum direction of AC-F1-4.

#### TC-WSHAPE-005 - No declared currency sums every `total_balance` and the summary names the sum basis

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-4, AC-F1-4, DEC-1, RSK-9
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-deepseek-shape.test.ts` over `live-multi-currency.json`
**Tags**: @backend

**Steps**:

1. Normalize with no currency and `floor: 5`; assert `clear` and a summary containing `15.50` (the decimal sum of `12.50` + `3.00`).
2. Assert the summary states the sum basis in the form `sum of 2 currencies` (spec RSK-9), so basis and amount are both operator-visible.
3. Raise the floor above the sum and assert the below-floor refusal, so the sum is genuinely compared rather than displayed.
4. Assert that summing is exact for decimal strings: a body of `0.10` and `0.20` resolves `0.30`, not a float artefact such as `0.30000000000000004`.

**Expected Outcome**:

- The sum is the declared fallback, disclosed as such, and decimal-exact.

#### TC-WSHAPE-006 - Decimal-string parsing: comparison uses the parsed value, display rounds to two digits

**Scenario Type**: Corner Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-1, AC-F1-1
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-deepseek-shape.test.ts` over `live-rounding-boundary.json` (`2.004`) and `live-rounds-up-below-floor.json` (`1.999`)
**Tags**: @backend

**Steps**:

1. Normalize `2.004` with floor `2`; assert `clear` and a summary displaying `2.00` (two fractional digits).
2. Normalize `1.999` with floor `2`; assert the below-floor refusal even though the display would render `2.00` — the comparison uses the parsed decimal, not the display rounding.
3. Assert the reverse direction too: `1.994` with floor `1.995` refuses while its display rounds to `1.99` and the floor's to `2.00`; the assertion is on the parsed values.
4. Assert a value with more than two fractional digits never leaks its full precision into the summary (two-digit display) while the verdict still follows the parsed value.

**Expected Outcome**:

- Display and comparison are separated exactly as F-1 requires; a boundary balance cannot be misclassified by rounding.

#### TC-WSHAPE-007 - Invalid balances and currencies are malformed with met-field evidence, never clear

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-1, F-5, AC-F5-2, §8.2 (invalid or negative balance string is a malformed cause)
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-deepseek-shape.test.ts` + `malformed/deepseek-partial-shape.json` (`total_balance` numeric); inline bodies for the remaining variants
**Tags**: @backend

**Preconditions**:

- Inline bodies derived from `live-clear.json`: `total_balance: "abc"`, `"12,50"`, `"-1.00"`, absent, numeric `12.5`, `null`; `currency` absent, numeric, `null`.

**Steps**:

1. For each body assert `status === "failed"`, `errorCode === "provider.outage"`, `announcementCode === "provider.quota.malformed"`, and never `clear`/`parked`.
2. For the numeric-`total_balance` file assert `observedFields` equals `["balance_infos","balance_infos[].currency","balance_infos[].total_balance","is_available"]` — a mistyped-but-present field is still a met field.
3. For the missing-`currency` body assert `observedFields` includes `balance_infos` and `balance_infos[].total_balance` but not `balance_infos[].currency`.
4. Assert no failure carries a parsed amount and no `observedFields` entry carries any part of the offending value.

**Expected Outcome**:

- Every documented-required field that is absent or mistyped produces the malformed class with honest met-field evidence.

#### TC-WSHAPE-008 - `granted_balance` and `topped_up_balance` are documented and tolerated but never gate

**Scenario Type**: Edge Case
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: F-1, AC-F1-1, DEC-7, §8.1 (read fields versus pinned fields)
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-deepseek-shape.test.ts` over `live-missing-optional-balances.json` (only `currency` + `total_balance`) and an inline body with `granted_balance: 5` (non-string)
**Tags**: @backend

**Steps**:

1. Normalize the entry with neither optional balance present, floor `5`, currency `USD`; assert `clear` with the same verdict and amount as `live-clear.json`.
2. Normalize the body whose `granted_balance` is a number and whose `topped_up_balance` is absent; assert the verdict is unchanged and no malformed failure appears.
3. Assert the contract test (TC-WSTRUCT-003's allowlist pin) still lists both names as documented, so tolerance is not omission.

**Expected Outcome**:

- A vendor field that does not gate cannot break a healthy read, and the pins still record it.

#### TC-WSHAPE-009 - `is_available: true` with an empty `balance_infos[]` is malformed

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: High
**Related IDs**: F-1, F-6, §8.2 (an empty DeepSeek balance list when `is_available` is true is a malformed cause)
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-deepseek-shape.test.ts` (inline body `{is_available: true, balance_infos: []}`)
**Tags**: @backend

**Steps**:

1. Normalize with floor `5`; assert `failed` with `provider.quota.malformed` and never `clear` (an empty list cannot satisfy a floor).
2. Assert `observedFields` is `["balance_infos","is_available"]` — both documented paths are present, so this is a shape failure, not an unknown shape, and the class is not the unknown-shape class.
3. Assert `balance_infos: null` and `balance_infos: {}` behave the same way with their own met-field lists.

**Expected Outcome**:

- A present-but-unusable list is malformed and distinguishable from a missing shape.

#### TC-WSHAPE-010 - Coding-plan live clear shape: every limit present with type/percentage/reset and limit counts in the summary

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, AC-F2-1, AC-F9-1, DM-7, DEC-7
**Test Type(s)**: Contract, Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-coding-plan-shape.test.ts` (new) over `tests/fixtures/provider/watch/coding-plan/live-clear.json` (one `TIME_LIMIT` at `0`, two `TOKENS_LIMIT` at `61` and `12`, all with resets)
**Tags**: @backend

**Preconditions**:

- `nowMs = 1_700_000_000_000`; resets `1_700_003_600_000` and `1_700_000_600_000`; threshold `100`.

**Steps**:

1. Normalize with `thresholdPercent: 100`; assert `status === "clear"` and `snapshot.mapping === "coding-plan-windows"`.
2. Assert `snapshot.limits` equals, in declared order, `[{type:"TIME_LIMIT",percentage:0,resetEpochMs:1700003600000},{type:"TOKENS_LIMIT",percentage:61,resetEpochMs:1700003600000},{type:"TOKENS_LIMIT",percentage:12,resetEpochMs:1700000600000}]` — every limit with its integer percentage and optional reset.
3. Assert `sourceSummary` names both limit counts (the count limit and the token limits) — assert both digits and the word `limit` are present; the exact wording is pinned by TC-WVIEW-004's golden.
4. Assert the serialized snapshot contains none of `data.limits`, `nextResetTime`, `usedPercent`, `success`, or `msg` — normalized values only.
5. Assert the fixture pins every documented path named in Appendix A (the contract arm lives in TC-WSTRUCT-003).

**Expected Outcome**:

- The live envelope normalizes to the delivered snapshot vocabulary with all limits evidenced and no vendor keys surviving.

#### TC-WSHAPE-011 - A count limit at or above the threshold creates no park and is still evidenced

**Scenario Type**: Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-3, AC-F2-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-coding-plan-shape.test.ts` over `coding-plan/live-crossed-single.json` (a `TIME_LIMIT` at `100` with a future reset beside a crossed token limit) and `live-clear.json` with a raised count percentage body
**Tags**: @backend

**Steps**:

1. Normalize a body whose `TIME_LIMIT` is `100` with a future reset and whose token limits are `61`/`12`; assert `clear`, no `expiresAtMs`, and both count entries present with their percentage and reset.
2. Normalize a body whose only limit is a `TIME_LIMIT` at `100` with a future reset; assert `clear`, `limits` non-empty, and no park.
3. Assert `TOKENS_LIMIT` at `99` with threshold `100` is clear (below threshold), and at `100` with a future reset is parked — the inclusive boundary on the token kind only.

**Expected Outcome**:

- Count limits are evidence, never exhaustion; the token threshold is inclusive at the configured value.

#### TC-WSHAPE-012 - The envelope gate and the empty snapshot: `code`/`success`/`data`/`limits` rules, empty limits clear with zero limits

**Scenario Type**: Negative + Edge Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: F-2, F-8, AC-F2-1, §8.2 (envelope and limit-list malformed causes)
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-coding-plan-shape.test.ts` over `live-empty-limits.json`, `malformed/coding-plan-partial.json`, `malformed/coding-plan-limits-nonarray.json`, plus inline bodies
**Tags**: @backend

**Preconditions**:

- Inline bodies: `code: 500`, `code: "200"`, `success: false`, `success` absent, `data` absent, `data: []`, `limits` absent, `limits: {}`, and an empty `limits: []`.

**Steps**:

1. For each malformed body assert `failed` with `provider.quota.malformed`, never `clear`, and assert `observedFields` lists exactly the documented paths that are present (for `{code:200,success:true,data:{}}` the sorted list is `["code","data","success"]`).
2. Normalize `live-empty-limits.json`; assert `clear` with `limits: []`, a summary that names zero limits, and no park — matching the delivered `provider quota` empty snapshot.
3. Assert the status gate is unchanged: `401`/`403` remain the credential class and a `5xx`/`3xx` remains the outage HTTP class, never malformed.
4. Assert a `data.limits` that is an array containing a non-object is malformed (covered in TC-WSHAPE-013's entry matrix, cross-referenced here).

**Expected Outcome**:

- The envelope contract is exactly the delivered `provider quota` gate, and an empty plan is a valid clear snapshot.

#### TC-WSHAPE-013 - Limit-entry validation and reset typing: non-object, non-string type, non-integer/negative percentage, `null` = no reset, present non-numeric = `provider.quota.malformed` regardless of threshold

**Scenario Type**: Negative + Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-2, F-8, AC-F5-2, AC-F8-3, DEC-4
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-coding-plan-shape.test.ts` over `malformed/coding-plan-reset-non-numeric.json` plus inline bodies; the core-path half is TC-WPARITY-003
**Tags**: @backend

**Preconditions**:

- Inline limit entries: `"TOKENS_LIMIT"` as a string element, `type: 200`, `type` absent, `percentage: "61"`, `percentage: 61.5`, `percentage: -1`, `percentage` absent, `nextResetTime: null`, `nextResetTime: "soon"`, `nextResetTime: true`.

**Steps**:

1. Assert each of the non-object, non-string-type, and invalid-percentage variants is `failed` with `provider.quota.malformed`, never clear and never parked.
2. Assert `nextResetTime: null` is **not** a malformed shape: with a crossed limit it yields `failed` with `provider.quota.exceeded` / `provider.quota.reset_missing` (Appendix B row 4), and with a below-threshold limit it yields `clear` with no reset on that limit.
3. Assert `nextResetTime: "soon"` is malformed **regardless of threshold** — for a crossed limit and for a below-threshold limit — because the shape is wrong before exhaustion is considered. Assert the announcement code is `provider.quota.malformed`, that the result is not `parked` and does not carry the `provider.quota.reset_missing` announcement, and that the met fields include `data.limits[].nextResetTime`. The identical assertion on the `provider quota` path is TC-WPARITY-003 (AC-F8-3).
4. Assert the same body normalizes identically twice (no dependence on evaluation order), and that the failure carries no snapshot.

**Expected Outcome**:

- "No reset" and "wrongly typed reset" are different facts: one follows the truth table, the other fails the shape.

#### TC-WSHAPE-014 - Count limits survive into the snapshot as evidence and never influence exhaustion

**Scenario Type**: Happy Path
**Impact Level**: Important
**Priority**: High
**Related IDs**: AC-F2-2, AC-F8-1, DM-7, F-8
**Test Type(s)**: Unit + parity
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-coding-plan-shape.test.ts`; cross-referenced from `tests/behaviour/provider-watch-parity.test.ts`
**Tags**: @backend

**Steps**:

1. Normalize `live-clear.json`; assert the snapshot's `limits` contains the `TIME_LIMIT` entry with its percentage and reset, beside the token entries.
2. Assert removing every count limit from the body (an inline two-token-limit body) produces the same token verdict and park expiry — the count limit changes evidence only.
3. Assert the count limit's percentage above `100` (e.g. `150`) is accepted as an integer percentage (non-negative integer, no upper bound in the documented contract) and still never parks.
4. Assert the parity case (TC-WPARITY-001) observes the same count-limit difference between the two snapshots.

**Expected Outcome**:

- Count evidence is carried, bounded and inert, exactly as F-2 and F-8 state.

#### TC-WSHAPE-015 - A response with none of the documented fields: empty `observedFields`, unknown-shape class, `provider-outage` condition, never clear

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F5-1, F-5, NFR-5, DEC-2
**Test Type(s)**: Integration + Structure
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-unknown-shape.test.ts` (new) over `malformed/deepseek-unknown-shape.json` (`{}`) and `malformed/coding-plan-unknown-shape.json` (`{}`); the view half through `createProviderWatchStatus`
**Tags**: @backend, @api

**Steps**:

1. Normalize `{}` for both mappings; assert `status === "failed"`, `announcementCode === "provider.quota.malformed"`, `errorCode === "provider.outage"`, and a stable unknown-shape failure class.
2. Assert `observedFields` is present and equals `[]` (an object parsed, nothing documented was met) — not absent.
3. Run the reader over a `coding-plan-windows` target with that body; assert the view's `condition === "provider-outage"`, the `source` contains `malformed: unknown_shape`, and the view is never `clear`.
4. Assert `PROVIDER_WATCH_CONDITIONS` gained no `malformed` member (the closed-set half is TC-WSTRUCT-001) and that the result never carries a snapshot.
5. Assert a body of `{"error": "invalid_token", "message": "unauthorized"}` — a plausible vendor error envelope — is also the unknown shape with `observedFields: []`, never a credential class guessed from the text.

**Expected Outcome**:

- The defect this change closes: no response can be classified clear merely because nothing matched.

#### TC-WSHAPE-016 - A partial or mistyped shape lists exactly the documented paths present, sorted, names only

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F5-2, F-5, NFR-5, DM-3
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-unknown-shape.test.ts` over `malformed/deepseek-partial-shape.json` and `malformed/coding-plan-partial.json`, plus inline bodies
**Tags**: @backend

**Steps**:

1. Normalize the DeepSeek partial file (`is_available: true` and one entry with a numeric `total_balance`); assert `observedFields` equals `["balance_infos","balance_infos[].currency","balance_infos[].total_balance","is_available"]` — sorted, deduplicated, no values, no arbitrary keys.
2. Normalize the coding-plan partial file (`code`, `success`, `data: {}`); assert `observedFields` equals `["code","data","success"]` — the intermediate `data` path is documented and therefore listed when present.
3. Normalize the maximum documented shape (TC-WSHAPE-020's fixtures); assert the list equals the full allowlist and is sorted (`[…"nextResetTime","number","percentage","type","unit",…]` order for coding plan).
4. Assert a body carrying a non-allowlisted key that looks documented (`isAvailable`, `limitsTotal`) never appears in `observedFields`.
5. Assert no value appears: a body with a canary as a value produces an `observedFields` array whose serialization contains no canary and no digit of any amount.

**Expected Outcome**:

- The evidence names exactly what was met, in a stable order, and never what was not documented.

**Notes / Clarifications**:

- Reading fixed by this plan: an array-element path counts once if any element carries it, because Appendix A lists path names without indices; the intermediate `data` path counts when the object is present. Recorded in §8.2.

#### TC-WSHAPE-017 - Extra undocumented fields are ignored: byte-identical snapshot to the documented fixture

**Scenario Type**: Edge Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: AC-F5-3, F-5, DEC-7
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-unknown-shape.test.ts` over `deepseek/live-extra-fields.json` and `coding-plan/live-extra-fields.json`
**Tags**: @backend

**Steps**:

1. Normalize each extra-field fixture and its documented counterpart at the same threshold/floor/`nowMs`.
2. Assert `JSON.stringify(snapshot)` is identical between the pair — extras change nothing, not even ordering.
3. Assert the extra top-level (`updated_at`, `traceId`) and per-entry (`credit_limit`, `id`, `remaining`) keys appear nowhere in the snapshot, the source summary, or the view.
4. Assert an extra field whose name is allowlist-shaped but mis-nested (`data.nextResetTime`) does not enter `observedFields`.

**Expected Outcome**:

- Vendor additions are tolerated without altering a documented verdict.

#### TC-WSHAPE-018 - A renamed documented field is the unknown-shape failure, never clear

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F5-4, F-5, RSK-6
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-unknown-shape.test.ts` over `malformed/deepseek-renamed-field.json` (`is_available` kept, `balance_infos` renamed to `balanceDetails`) and `malformed/coding-plan-renamed-field.json` (`code`/`msg`/`success` kept, `data.limits` renamed to `data.windows`)
**Tags**: @backend

**Steps**:

1. Normalize the DeepSeek rename; assert `failed` with the unknown-shape class and `observedFields === ["is_available"]` — the rename is visible as exactly one met field.
2. Normalize the coding-plan rename; assert `failed` with the unknown-shape class and `observedFields === ["code","data","msg","success"]`.
3. Assert neither result is `clear` and neither reports a resolved amount or a limit.
4. Assert the failure class is the same stable token as the empty-shape case, so an operator sees one class and distinguishes by fields.

**Expected Outcome**:

- A vendor rename fails loudly with the surviving fields named, which is the maintenance tripwire.

#### TC-WSHAPE-019 - Non-JSON and non-object bodies are malformed with no `observedFields` key at all

**Scenario Type**: Negative
**Impact Level**: Important
**Priority**: High
**Related IDs**: AC-F5-1, F-5, DM-3
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-unknown-shape.test.ts` over `malformed/non-json.txt` (`not json at all`) and `malformed/non-object.json` (`["is_available", true]`)
**Tags**: @backend

**Steps**:

1. Normalize the non-JSON text and the array body for both mappings; assert `failed` with `provider.quota.malformed` and never clear.
2. Assert `"observedFields" in result === false` for both — the member is absent, not `[]`, because no object parsed (DM-3's distinction).
3. Assert the same for `null`, `42`, and `"ok"` bodies.
4. Assert the view for such a failure carries no `observedFields` member and renders `observed: none`.

**Expected Outcome**:

- The absence of a parsed object is expressed by the absence of the member, and the human surface still says `observed: none`.

#### TC-WSHAPE-020 - The NFR-5 bounds hold at the maximum documented shape and clip a planted over-bound list

**Scenario Type**: Corner Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: NFR-5, F-5, RSK-7
**Test Type(s)**: Unit + Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-unknown-shape.test.ts` (maximum-shape arm) and `tests/structure/provider-watch-shape-contract.test.ts` (new; planted over-bound arm over the bounding helper)
**Tags**: @backend

**Preconditions**:

- The maximum documented shapes: DeepSeek with all six allowlisted paths, coding plan with all ten.
- The implementation exposes the observed-field bounding as one pure helper (e.g. `collectObservedFields(body, allowlist)`) so the same code path can be exercised with a synthetic allowlist. If it is inlined and unexported, only the maximum-shape arm is possible and the gap is declared (§8.3, G-3).

**Steps**:

1. Assert the DeepSeek maximum list has 6 entries and the coding-plan maximum 10, both sorted, each ≤ 64 characters, total serialized ≤ 256 bytes, and every name drawn from Appendix A.
2. Assert the serialized `observedFields` of a body padded with long undocumented keys is unchanged and within the same bounds.
3. Call the bounding helper with a planted 20-name allowlist including a 100-character name; assert at most 16 entries survive, each at most 64 characters, the serialized total at most 256 bytes, and the order still lexicographic.
4. Assert the helper's output is names only: a planted allowlist paired with a body whose values are canaries yields no canary byte.
5. Assert a planted allowlist of exactly 16 short names is returned whole (the bound is a cap, not a truncation of legal evidence).

**Expected Outcome**:

- The evidence cannot grow, cannot be reordered by input order, and cannot carry a value.

#### TC-WSHAPE-021 - `is_available` absent or non-boolean is the malformed unknown shape, not the refusal

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F6-2, F-6, F-5, DEC-3
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-unknown-shape.test.ts` over inline bodies derived from `live-clear.json`
**Tags**: @backend

**Preconditions**:

- Bodies: no `is_available`; `is_available: "true"`; `is_available: 1`; `is_available: null`.

**Steps**:

1. For each body assert `failed` with `provider.quota.malformed` and the unknown-shape class — never `provider.quota.exceeded`, never the account-unavailable class, never clear.
2. Assert `observedFields` lists `balance_infos` and its present children but not `is_available` when it is absent, and lists `is_available` when it is present but mistyped (case 2 and 3).
3. Assert the view condition is `provider-outage` and the source names the malformed class.
4. Assert the distinction from TC-WREFUSE-001 is observable in the failure class and the identity, so a string `"false"` cannot be misread as a refusal.

**Expected Outcome**:

- A mistyped flag is a shape failure; only a boolean `false` is the refusal.

#### TC-WPARK-001 - The complete Appendix B truth table, including `reset == nowMs`, with park bounds asserted on every row

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: F-3, AC-F3-1, AC-F3-2, AC-F3-3, AC-F3-4, AC-F3-5, NFR-8, DEC-6
**Test Type(s)**: Behaviour (table-driven)
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-park-table.test.ts` (new) over `coding-plan/live-crossed-single.json`, `live-two-crossed.json`, `live-all-past.json`, `live-mixed-past-absent.json`, `live-past-and-future.json`, `live-reset-equals-now.json`
**Tags**: @backend

**Preconditions**:

- `nowMs = 1_700_000_000_000`; future resets `1_700_000_600_000` and `1_700_003_600_000`; past resets `1_699_999_999_000` and `1_699_996_400_000`; threshold `100`.

**Steps**:

1. Walk the four Appendix B rows as one table: (a) empty crossed set → `clear`; (b) one crossed with one future reset → `parked` at that reset; (c) two crossed with two future resets → `parked` at the earlier; (d) crossed with all resets at or before `nowMs` and every crossed limit carrying a valid reset → `clear`; (e) crossed with at least one reset absent and none future → `failed` with `provider.quota.exceeded` and `provider.quota.reset_missing`.
2. Add the two named cells: a reset exactly equal to `nowMs` is treated as past (a single crossed limit at `now` clears); one past plus one future parks at the future reset.
3. On **every** `parked` row assert `expiresAtMs > nowMs` and `waitSeconds === Math.ceil((expiresAtMs - nowMs) / 1000)`, and assert no `failed` row carries `expiresAtMs` and no `clear` row carries one either.
4. Assert the table is non-vacuous: at least one row of each verdict class, and every row names the fixture or body it used.
5. Re-run the same table through `evaluateQuotaSnapshot` (the parity arm, TC-WPARITY-002) and assert the verdict/expiry pair matches row by row.

**Expected Outcome**:

- Every past-reset case in the specification is executed, including the equality boundary, and no park can exist with a past expiry.

#### TC-WPARK-002 - Park arithmetic: `ceil` rounding and the one-millisecond boundaries on both sides of a reset

**Scenario Type**: Corner Case
**Impact Level**: Important
**Priority**: High
**Related IDs**: AC-F3-1, AC-F3-2, NFR-8, RSK-2
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-park-table.test.ts`
**Tags**: @backend

**Steps**:

1. For a crossed single token limit, vary the reset: `nowMs + 1` → `waitSeconds === 1`; `nowMs + 1000` → `1`; `nowMs + 1001` → `2`; `nowMs + 600000` → `600`.
2. Assert `nowMs` itself → past → `clear`; `nowMs + 1` → the smallest possible park, with `expiresAtMs > nowMs`.
3. Assert that a reset one millisecond in the future is a park and one millisecond in the past is not, so no host-zone offset can shift the boundary silently.
4. Assert the same four numbers hold on `evaluateQuotaSnapshot` for the identical body and instant (parity by construction).

**Expected Outcome**:

- The wait is the ceiling of the millisecond difference and the boundary is exactly `nowMs`.

#### TC-WCURR-001 - An invalid `currency` is refused naming `watch.<name>.currency`, with no partial target

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F4-1, DM-1, DM-6, NFR-11, DEC-1
**Test Type(s)**: Behaviour + Structure
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-currency-config.test.ts` (new); validator `parseWatchTarget` in `packages/core/src/provider/validate.ts` and the catalog's `PROVIDER_WATCH_TARGET`
**Tags**: @backend

**Preconditions**:

- A valid provider-profile configuration with one watch target under `provider.profiles.watch.<name>`.

**Steps**:

1. Set `currency` to each of `"usd"`, `"US"`, `"USDD"`, `"US$"`, `""`, `42`, `null`; assert each returns `ok: false` with a classified configuration code and a detail containing `watch.<name>.currency` with the target's real name.
2. Assert no partial target is produced: the failure result has no parsed watch map, and no downstream mapping call can be made from it.
3. Assert a valid `"USD"` value is accepted and preserved verbatim, and that an unknown key beside it (e.g. `currencies`) is still refused by the exact-key allowlist — the allowlist grew by exactly one key.
4. Assert the catalog declares `currency` on the watch-target record and not elsewhere (no second `currency`-shaped key).

**Expected Outcome**:

- The grammar is enforced by name, the allowlist extension is exactly one key, and a refusal never leaves a half-built target.

#### TC-WCURR-002 - A target without `currency` validates and loads; the mapping receives no currency member

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F4-2, DM-1, NFR-7, §8.5
**Test Type(s)**: Behaviour + Structure
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-currency-config.test.ts`; the delivered `tests/behaviour/provider-profile-edge-wiring.test.ts` configuration shape
**Tags**: @backend

**Steps**:

1. Validate and load a configuration whose watch targets declare `mapping`, `endpoint`, `credentialRef`, `floor`, `thresholdPercent`, `maxAgeSeconds` and no `currency`; assert success and that the parsed target has no `currency` key at all (`"currency" in target === false`), not `undefined` written in.
2. Assert the committed repository configuration validates unchanged and that its declared targets gain no currency.
3. Through a recording mapping port, assert the reader passes no `currency` member for such a target (distinct from `currency: undefined` written explicitly), and that the mapping therefore sums.
4. Assert a consumer compiled before the change still type-checks against the extended port input (an assignability assertion in `tests/types` or a compile-level fixture).

**Expected Outcome**:

- The additive key leaves every existing configuration and caller exactly as it was.

#### TC-WCURR-003 - The declared currency is threaded from configuration through the reader to the mapping port

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F1-2, AC-F4-2, DM-2, F-4
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-currency-config.test.ts` through `createProviderWatchStatus` and `createProviderWatchMappings`
**Tags**: @backend, @api

**Preconditions**:

- A configuration with `watch.p0 = {mapping: "deepseek-balance", endpoint, credentialRef, floor: 5, currency: "EUR"}`.
- A transport returning `live-multi-currency.json`; a recording mapping port double and the real `createProviderWatchMappings()`.

**Steps**:

1. Run the reader; assert the recording port received `currency: "EUR"` for that target and no currency for a second target that declares none.
2. Run the reader with the real mappings and assert the view's `source` names `EUR` and `3.00`, so the wiring reaches the mapping rather than only the port signature.
3. Assert `createProviderWatchMappings().normalize({mapping:"deepseek-balance", currency:"EUR", …})` forwards the value to `normalizeDeepseekBalance` and that omitting it preserves the sum basis.
4. Assert the threading adds no read: the credential port and transport call counts are unchanged (one each) compared with the no-currency arm.

**Expected Outcome**:

- The operator-declared basis is actually used, and adding it costs no extra I/O.

#### TC-WREFUSE-001 - `is_available: false` is the exhaustion-class refusal with a distinct account-unavailable class, never an outage

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F6-1, F-6, DEC-3, DM-4, RSK-8
**Test Type(s)**: Unit + Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-refusal.test.ts` (new) over `deepseek/live-unavailable.json` (a healthy `12.50` balance beside the flag) and through the reader
**Tags**: @backend, @api

**Steps**:

1. Normalize with floor `5`; assert `status === "failed"`, `errorCode === "provider.quota.exceeded"`, `announcementCode === "provider.quota.reset_missing"`, and a failure class matching `/account[_-]unavailable/` that is distinct from `below-floor:top-up`.
2. Assert the identity is **not** `provider.outage` and the class is not the unknown-shape class.
3. Run the reader over the same body; assert `condition === "quota-exhausted"` and that it is not `provider-outage`.
4. Assert the healthy balance in the body changed nothing: the same body with `is_available: true` and floor `5` clears (the flag, not the amount, decided).
5. Assert no new error identity was introduced: the identity is a member of the delivered error-table vocabulary, and the new class is a free-text failure class only.

**Expected Outcome**:

- An unavailable account is an honest top-up refusal, visibly different from a transport failure and from a below-floor balance.

#### TC-WREFUSE-002 - The flag is evaluated before balance parsing: refusal wins over a healthy frame, malformed balances, and a missing list

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F6-1, AC-F6-2, F-6
**Test Type(s)**: Unit
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-refusal.test.ts`
**Tags**: @backend

**Steps**:

1. Body `is_available: false` + a valid `balance_infos` → refusal (same assertion set as TC-WREFUSE-001 step 1); prove the balance was not consulted by choosing a balance far above the floor.
2. Body `is_available: false` + `balance_infos: []` → still the refusal, not the empty-list malformed failure (ordering discriminator).
3. Body `is_available: false` + an invalid `total_balance` → still the refusal, not malformed.
4. Body `is_available: true` + `balance_infos` absent → malformed (not a refusal); body with the flag absent → malformed (TC-WSHAPE-021).
5. Assert the oracle is the flag alone: the four arms differ only in the flag and the list, and the verdict changes only with the flag.

**Expected Outcome**:

- Precedence is explicit and testable: the flag decides before any balance is parsed.

#### TC-WVIEW-001 - The machine view carries additive `limits` for clear and parked results and omits it for failed results

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F7-1, F-7, DM-4, DEC-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-view.test.ts` (new) through `createProviderWatchStatus` and `provider watch status --json`
**Tags**: @backend, @api

**Preconditions**:

- Three targets over one reader: `deepseek` (clear), `coding-plan` (parked at the crossed reset), `broken` (unknown shape).
- A counting transport and a credential port returning a canary.

**Steps**:

1. Assert the `coding-plan` view's `limits` equals the snapshot's limits in declared order, each with `type`, `percentage`, and `resetEpochMs` when present.
2. Assert the `deepseek` view carries `limits: []` (present and empty, per F-7's DeepSeek clause).
3. Assert the `broken` view has no `limits` key at all (`"limits" in view === false`) — a failed result carries no snapshot by contract.
4. Assert the parked view's condition is `quota-exhausted` and its `source` is the snapshot summary (not a re-derived string), and that the failed view's `source` names the malformed class.
5. Assert the delivered members (`name`, `condition`, `checkedAt`, `observedAt`, `ageSeconds`, `maxAgeSeconds`) are unchanged and unchanged in meaning.

**Expected Outcome**:

- Per-limit evidence is projected from the snapshot, additively, without touching the delivered view contract.

#### TC-WVIEW-002 - A malformed unknown shape surfaces its class and met fields in human and machine form

**Scenario Type**: Negative
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F7-2, F-5, F-7, DM-5, DEC-2
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-view.test.ts`; human projection in `packages/cli/src/commands/provider.ts`
**Tags**: @backend, @ui

**Steps**:

1. Run `provider watch status --json` over an unknown-shape target; assert the machine view carries `observedFields` equal to the normalization's list.
2. Run the human form; assert the head line reads `NAME: provider-outage (malformed: unknown_shape)` and an indented observed line names every met field.
3. Assert the human output for an empty list renders `observed: none` rather than an empty line or nothing.
4. Assert the human output for a non-object body (no `observedFields`) also renders `observed: none`, so the two cases are visually identical where they are semantically identical.
5. Assert the malformed line is visually distinct from a transport outage: a `5xx` target renders `provider-outage (transport/HTTP)`-shaped source text without `unknown_shape`.

**Expected Outcome**:

- An operator can tell a changed vendor shape from a transport failure without reading a raw body.

#### TC-WVIEW-003 - Human output prints one indented line per limit with type, percentage, and reset as UTC ISO-8601 or `none`

**Scenario Type**: Happy Path
**Impact Level**: Important
**Priority**: High
**Related IDs**: AC-F7-1, F-7, DM-4, DEC-5
**Test Type(s)**: Integration
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-view.test.ts`; `formatUtcIso` from `packages/core/src/provider/parks.ts`
**Tags**: @backend, @ui

**Preconditions**:

- `nowMs = 1_700_000_000_000`; resets `1_700_000_600_000` (`2023-11-14T22:23:20.000Z`) and `1_700_003_600_000` (`2023-11-14T23:13:20.000Z`).

**Steps**:

1. Assert the head line keeps the delivered form `NAME: CONDITION (SOURCE)`.
2. Assert one indented line per limit, in snapshot order, each containing the type token (`TOKENS_LIMIT`/`TIME_LIMIT`), the integer percentage, and the reset rendered as UTC ISO-8601 with milliseconds and a `Z` suffix.
3. Assert a limit with no reset renders `none` (not `null`, not an empty segment, not `0`).
4. Assert no epoch millisecond value appears in the human output for a rendered limit, and no local-zone offset string appears.
5. Assert the machine view keeps `resetEpochMs` as milliseconds while the human form renders ISO — one value, two representations, no recomputation.

**Expected Outcome**:

- Per-limit evidence is readable, timezone-stable, and consistent with the machine form.

#### TC-WVIEW-004 - The watch-status goldens are updated deliberately: additive `limits` in the machine file, per-limit lines in the human file, no other churn

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: High
**Related IDs**: AC-F7-1, F-7, NFR-4, RSK-1
**Test Type(s)**: Golden
**Automation Level**: Automated
**Target Layer / Location**: `tests/golden/provider-watch-status.test.ts` (Existing – Update); `tests/fixtures/provider/profile/golden/watch-status.json`, `watch-status.txt`, and the hand-authored `watchProviders` in `tests/fixtures/provider/profile/golden/data.ts`
**Tags**: @backend, @golden

**Steps**:

1. Update the golden data fixture deliberately: the coding-plan entry carries its three limits (count + two token), the deepseek entry carries `limits: []`, the openai entry keeps its parked shape with its own limits; no other member changes.
2. Regenerate the machine golden by running the delivered runner and reviewing the diff: exactly the additive `limits` member appears on each provider entry and nothing else moves.
3. Regenerate the human golden: the three head lines are byte-identical and the new indented per-limit lines appear beneath them; the deepseek entry gains no per-limit line (its list is empty).
4. Assert the machine golden equals the produced `data` exactly (delivered `toEqual`) and the human golden is contained in stdout (delivered `toContain`), with the golden text now holding the per-limit lines.
5. Assert no other golden file in `tests/golden/` or `tests/fixtures/provider/profile/golden/` changed (a `git diff --name-only` review recorded in the pm-notes evidence), so churn is bounded to the two intended files plus the data fixture.

**Expected Outcome**:

- The pinned output moves only where the view grew, and the diff is reviewable line by line.

#### TC-WVIEW-005 - Delivered view members and states are unchanged: the stale view keeps exactly seven keys; failed results carry no `limits`; non-object bodies carry no `observedFields`

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F7-1, NFR-7, DM-4, DM-5, RSK-1
**Test Type(s)**: Behaviour + Checks
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/provider-profile-evidence-bounds.test.ts` (TC-WFRESH-010, Existing – No Change) plus assertions in `tests/behaviour/provider-watch-view.test.ts`
**Tags**: @backend

**Steps**:

1. Re-run TC-WFRESH-010: a `watch-stale` view still has exactly `["name","condition","source","checkedAt","observedAt","ageSeconds","maxAgeSeconds"]` and stays ≤ 1024 bytes — the additive members are absent on a stale read.
2. Re-run TC-WFRESH-004/008: the watch producer still adds no cache, timer, refresher, scheduler, or store.
3. Assert a failed view has neither `limits` nor a snapshot-derived member, and a non-object-body failure has no `observedFields`.
4. Assert the credential-missing and credential-rejected views are unchanged (no limit evidence, no observed fields).

**Expected Outcome**:

- The additive members appear only where the change says they do, and every delivered view state is byte-stable.

#### TC-WPARITY-001 - Cross-path parity over the shared fixtures: identical token verdicts and park expiries at one threshold and `nowMs`, count limits watch-only

**Scenario Type**: Happy Path
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F8-1, F-8, NFR-9, DEC-4, RSK-5
**Test Type(s)**: Behaviour + Parity
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-parity.test.ts` (new); `normalizeCodingPlanWindows` versus `normalizeQuotaEnvelopeResult` + `evaluateQuotaSnapshot` from `packages/core/src/provider/quota.ts`
**Tags**: @backend

**Preconditions**:

- The shared fixtures: `coding-plan/live-clear.json`, `live-crossed-single.json`, `live-two-crossed.json`, `live-past-and-future.json`; `thresholdPercent = 100`; `nowMs = 1_700_000_000_000`.

**Steps**:

1. For each fixture run both paths; map each result to a comparable tuple `(class, expiresAtMs, waitSeconds, errorCode, announcementCode, failureClass)` where a class is `clear`/`parked`/`failed`.
2. Assert the tuples are equal for every fixture — token verdict and park expiry included — and record which fixtures were compared (non-vacuity: at least one clear, one parked).
3. Assert the watch snapshot's limit set is the core snapshot's limit set plus exactly the count limits (set difference equals the `TIME_LIMIT` entries), so the watch path's extra evidence is the only difference.
4. Assert no fixture yields the forbidden asymmetry: one path `clear` and the other `failed` or `parked`.
5. Assert the comparison runs the same threshold on both sides (the core call is given the watch target's threshold, not a hard-coded default).

**Expected Outcome**:

- Two normalizers of one endpoint cannot disagree again without failing a named test.

#### TC-WPARITY-002 - The shared past-reset arms agree: all-past clears on both paths, mixed past/absent fails `reset_missing` on both

**Scenario Type**: Corner Case
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F8-2, AC-F3-3, AC-F3-4, F-3, F-8, NFR-9
**Test Type(s)**: Behaviour + Parity
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-parity.test.ts` over `coding-plan/live-all-past.json` and `live-mixed-past-absent.json`
**Tags**: @backend

**Steps**:

1. Run both paths over the all-past fixture; assert both return `clear` and neither carries `expiresAtMs`.
2. Run both paths over the mixed past/absent fixture; assert both return `failed` with `errorCode === "provider.quota.exceeded"`, `announcementCode === "provider.quota.reset_missing"`, and `failureClass === "reset_missing"`.
3. Run both paths over the `reset == nowMs` body; assert both clear (equality is past on both).
4. Re-run the whole truth table of TC-WPARK-001 through `evaluateQuotaSnapshot` and assert row-by-row equality, so the watch table cannot drift from the core rule.

**Expected Outcome**:

- The past-reset rule is one rule, proven twice, on the same inputs.

#### TC-WPARITY-003 - A present non-numeric reset is `provider.quota.malformed` on BOTH paths (neither parks, neither reports `reset_missing`), and the two invalidated delivered core-path cells are re-pinned deliberately

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F8-1, AC-F8-2, AC-F8-3, F-8, DEC-4, §2.1 (the delivered core path treats a non-numeric reset as absent), RSK-10
**Test Type(s)**: Behaviour + Parity
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-parity.test.ts` and `tests/behaviour/provider-quota-evaluation.test.ts` (Existing – Update)
**Tags**: @backend

**Preconditions**:

- `coding-plan/malformed/coding-plan-reset-non-numeric.json` (a crossed token limit with `nextResetTime: "soon"`) and a below-threshold variant; the delivered core fixture `tests/fixtures/provider/quota/reset-malformed.json` and `tests/fixtures/provider/quota/mixed-reset.json`.

**Steps**:

1. Run both paths over the non-numeric crossed body; assert **both** return `failed` with `announcementCode === "provider.quota.malformed"` — the core path's new classification and the watch path's delivered malformed code — and assert each path's own failure-class token (the watch path's limit-shape class, the core path's `invalid_envelope`/limit-shape class), so one shape rule is expressed with two class tokens.
2. Assert neither path `parked`: no `expiresAtMs`, no `waitSeconds`, no snapshot, on either side (AC-F8-3's "neither parks").
3. Assert neither path reports `provider.quota.reset_missing` and neither returns `provider.quota.exceeded` — the malformed classification replaces the reset-missing verdict on both paths (AC-F8-3's "nor reports `reset_missing`").
4. Run both paths over the below-threshold non-numeric body; assert both are malformed, proving the shape check precedes threshold evaluation on both paths.
5. Re-pin the delivered core-path cells deliberately: `reset-malformed.json` now asserts `provider.outage` + `provider.quota.malformed` (previously `provider.quota.exceeded` + `provider.quota.reset_missing`), and the "mixed valid/invalid resets use the valid one" cell now asserts malformed instead of `parked` on `mixed-reset.json`; assert no assertion was deleted or loosened in either cell.
6. Assert `mixed-past-future-reset.json` and `reset-absent.json` keep their delivered verdicts (parked and reset_missing respectively), so the change is scoped to the malformed-typing rule and not to the past-reset rule.
7. Record in the pm-notes evidence that the two re-pins are intentional and cite DEC-4 and RSK-10, so the diff is not read as a regression.

**Expected Outcome**:

- The reconciliation is complete on both paths: a present non-null non-finite reset is `provider.quota.malformed` everywhere, nothing parks, nothing reports `reset_missing`, and the delivered `provider quota` path's one visible behaviour change is deliberate, named, and proven.

#### TC-WHERM-001 - Zero live network and zero live credential reads across every mapping and the reader (spy and scans in the checks file, fixture arms in behaviour)

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F9-3, NFR-1, §21, DM-2
**Test Type(s)**: Behaviour + Checks
**Automation Level**: Automated
**Target Layer / Location**: Every fetch-spy, static-scan, and `process.env` assertion lives in `tests/checks/provider-hermetic.test.ts` (Existing – Update); the behaviour suites (`tests/behaviour/provider-watch-*.test.ts`) carry only fixture-driven arms. This split is forced: `providerTestFiles()` in `tests/checks/provider-hermetic.test.ts` asserts that every `tests/behaviour/provider-*.test.ts` contains neither `globalThis.fetch` nor the literal `fetch(`, so a textual spy or scan written in a behaviour file would fail the invariant it is meant to prove.
**Tags**: @backend

**Steps**:

1. In `tests/checks/provider-hermetic.test.ts`, replace `globalThis.fetch` with a throwing spy for one test; run every mapping over every committed fixture and the reader over three targets; assert the spy was never called. The spy arm must live in the checks file, not in a behaviour file: `providerTestFiles()` rejects the literal `fetch(` and `globalThis.fetch` in every `tests/behaviour/provider-*.test.ts`, so a textual spy there would fail the scan it proves.
2. Assert the credential port is the only credential access: a counting port is called exactly once per target, and no mapping call touches it (a fixture-driven arm, so it may also appear in a behaviour suite).
3. Keep the static-scan arm in the checks file: `providerTestFiles()` matches `tests/behaviour/provider-watch-*.test.ts`, and each new behaviour file contains no `fetch(`, no `globalThis.fetch`, no `child_process`, and no live endpoint literal — asserted by reading the behaviour files from the checks file, never by writing those literals into them.
4. Assert in the checks file that the mapping modules and the reader module contain no `process.env` and no credential-source read (a source read of `packages/adapters/src/provider-quota/**` and `packages/core/src/provider/quota.ts`); run `pnpm check:boundaries` (whose `secret-read-boundary` is the repository guard) as the gate half.
5. Assert no test file under `tests/` references `ZAI_API_KEY` or `DEEPSEEK_API_KEY` as a value source.

**Expected Outcome**:

- The suite is provably offline and credential-free, by execution and by scan.

#### TC-WHERM-002 - Zero real sleeps and no ambient clock: the only time input is the injected `nowMs` (timer spy and clock scans in the checks file; the two-instant arm in the park table)

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-F9-3, NFR-2
**Test Type(s)**: Behaviour + Static
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/provider-hermetic.test.ts` (Existing – Update) for the timer spy and the static clock scans (steps 1, 2 and 4) — they are textual and must not sit in a `tests/behaviour/provider-*.test.ts` file; `tests/behaviour/provider-watch-park-table.test.ts` for step 3 only, the fixture-driven arm with no timer, clock, or forbidden literal.
**Tags**: @backend

**Steps**:

1. In the checks file, spy `setTimeout`/`setInterval`; run a full reader read with a synchronously resolving transport; assert no timer was scheduled by the reader or the mappings.
2. In the checks file, assert the mapping modules contain no `Date.now`, no `new Date(`, no `performance.now` (a static scan beside the delivered forbidden-token scan).
3. In `tests/behaviour/provider-watch-park-table.test.ts`, normalize the same fixture at two injected instants; assert the verdict changes exactly where the truth table says (a reset between the two instants flips parked to past) and that no wall-clock value appears in any output.
4. In the checks file, assert no `await`-based sleep seam is reachable from the watch path (no store, no sleep port on `ProviderWatchStatusRuntime`).

**Expected Outcome**:

- Time enters only through the injected instant, and no case waits.

#### TC-WHERM-003 - Secret-free evidence: no credential, header, or raw body in snapshots, sources, views, observed fields, or goldens

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: AC-F9-3, AC-F1-1, NFR-3, §20, §21
**Test Type(s)**: Checks
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/provider-watch-evidence-privacy.test.ts` (new) beside the delivered `tests/checks/provider-profile-evidence-bounds.test.ts`
**Tags**: @backend

**Preconditions**:

- A canary `CANARY-WATCH-451-SECRET` placed simultaneously in the credential material, in a vendor body value, and in an authorization-shaped body field.

**Steps**:

1. Run every mapping and the reader over the canary-bearing bodies; serialize the normalization, the snapshot, the view, and the observed fields; assert no canary byte, no `authorization`, no `bearer`, and no raw-body substring appears.
2. Assert the goldens (`watch-status.json`, `watch-status.txt`) and the new fixture files contain no canary and no `Bearer`-shaped literal.
3. Assert `observedFields` entries are names from the allowlist only, so a malicious vendor key name cannot enter (the allowlist is the filter, not a sanitiser of arbitrary keys).
4. Assert the failure class and the source text are fixed tokens plus the declared counts/currencies — no vendor text is interpolated (a body whose `msg` is a canary must not surface it).

**Expected Outcome**:

- A malformed read cannot leak the body it failed to parse.

#### TC-WHERM-004 - Determinism: byte-identical normalization and view across repeated runs, including sorted observed fields

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: AC-F9-3, NFR-4
**Test Type(s)**: Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/behaviour/provider-watch-unknown-shape.test.ts` and `tests/behaviour/provider-watch-view.test.ts`
**Tags**: @backend

**Steps**:

1. Normalize each fixture 50 times; assert `JSON.stringify` is identical on every run, for clear, parked, failed, and unknown-shape results.
2. Run the reader 20 times over the three-target set; assert the serialized `providers` array is byte-identical (sorted target names, stable member order).
3. Assert `observedFields` order is independent of the body's key order: two bodies with the same documented fields in different orders produce identical arrays.
4. Assert a run with the properties in reverse insertion order still matches the committed expectation (no `Object.keys` order leakage).

**Expected Outcome**:

- Repeated runs are byte-identical, so a golden diff can only mean a real change.

#### TC-WSTRUCT-001 - Closed sets unchanged: three mapping kinds, six watch conditions, no new announcement code, error identity, record kind, transport, or timer

**Scenario Type**: Regression
**Impact Level**: Critical
**Priority**: Critical
**Related IDs**: NFR-7, DM-6, §8.2, RSK-5
**Test Type(s)**: Structure
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-watch-shape-contract.test.ts` (new) plus the delivered `tests/structure/provider-profile-contract.test.ts`, `tests/structure/provider-watch-contract.test.ts`, `tests/structure/provider-contract.test.ts`, `tests/checks/error-table-sync.test.ts`, `tests/checks/error-table.test.ts`
**Tags**: @backend

**Steps**:

1. Assert `PROVIDER_WATCH_MAPPING_KINDS` is exactly the three delivered values and `PROVIDER_WATCH_CONDITIONS` exactly the six delivered values, in order — no `malformed` member, no fourth kind.
2. Assert the announcement-code set and the provider error identities are exactly the delivered sets (the delivered `error-table` suites run unmodified), so the new failure classes are free-text only and `provider.quota.malformed`/`provider.quota.reset_missing`/`provider.quota.exceeded` are reused rather than re-added.
3. Assert `PROVIDER_RECORD_KINDS`, park causes, and skip reasons are unchanged, and that the reader still imports no transport, timer, or store.
4. Assert the new failure-class tokens are not members of any closed vocabulary (a class is not an identity).
5. Assert the two documented-field allowlists are exactly Appendix A's names, in one declared home per mapping, so the contract test and the mapping cannot disagree.

**Expected Outcome**:

- The change is additive in vocabulary: nothing was widened to make the new behaviour expressible.

#### TC-WSTRUCT-002 - Read-only and bounded: no store accepted, zero writes, one transport call per target, no forbidden capability in the reader module

**Scenario Type**: Regression
**Impact Level**: High
**Priority**: High
**Related IDs**: NFR-6, NFR-10, §21
**Test Type(s)**: Structure + Behaviour
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/provider-watch-shape-contract.test.ts` and assertions in `tests/behaviour/provider-watch-view.test.ts`
**Tags**: @backend

**Steps**:

1. Re-run the delivered TC-WFRESH-008 source assertions: the `ProviderWatchStatusRuntime` block names `clock`, `credentialPort`, `transport`, `mappings` and no store; `forbiddenWatchTokens` over `packages/core/src/provider/quota.ts` is empty (note: no `new Map(`, no `fetch(`, no `node:` — a `Set` is permitted).
2. Assert the reader performs one `send` per declared target and zero retries, and that the request carries `redirect: "manual"` semantics from the delivered transport (no credential-bearing redirect).
3. Assert zero state writes: run a read with a store double that throws on any access — the reader must not touch it, because it receives none.
4. Assert a target with an invalid `maxAgeSeconds` still yields the delivered `config.value.invalid` refusal before any transport call (count zero), preserving the delivered refusal order.

**Expected Outcome**:

- The watch read stays a bounded, stateless, read-only projection.

#### TC-WSTRUCT-003 - Inventory pins move only where required: source inventory per new file, contract inventory only on a new export name, no fixture-name pin

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: Medium
**Related IDs**: AC-F9-1, NFR-7, RSK-1, DEC-7, §8.5
**Test Type(s)**: Structure
**Automation Level**: Automated
**Target Layer / Location**: `tests/structure/content-inventory.test.ts` + `tests/structure/inventory.json` + `EXECUTABLE_ALLOWANCES`, `tests/structure/port-contract-inventory.test.ts` + `tests/fixtures/ports/v1-contract-inventory.json`
**Tags**: @backend

**Steps**:

1. Assert the source inventory equals the actual `packages/*/src` file set: if the change adds a source file (for example a split observed-field helper), that file is registered and, if it declares executable exports, allowlisted by name in `EXECUTABLE_ALLOWANCES`; if no file is added, the inventory is unchanged.
2. Assert the contract inventory is unchanged unless a **new exported name** appears in `packages/core/src/contracts/**`; additive optional members of existing exported types do not change an export name and must not move the pin.
3. Assert deliberately that neither inventory contains fixture paths: the replaced `tests/fixtures/provider/watch/**` files are not pinned by either inventory, which is the measured correction of spec §8.5's "replaced fixture names" wording (§8.3, C-2).
4. Assert a planted mutation of either inventory fails by name (the delivered suites already carry their mutation controls; the assertion is that they still run unmodified).
5. Assert the fixture set itself is pinned by the contract case (TC-WSHAPE-001/010) rather than by an inventory, so a replaced fixture that loses a documented field fails a named shape assertion.

**Expected Outcome**:

- A pin moves only when a new file or a new export name appears, and each move is justified in the diff.

#### TC-WLIVE-001 - **Manual**: the credentialed-host live check, or an honest non-execution record with its reason

**Scenario Type**: Happy Path (conditional)
**Impact Level**: Critical
**Priority**: High
**Related IDs**: AC-F9-2, F-9, NFR-12, RSK-3, §18
**Test Type(s)**: Manual
**Automation Level**: Manual
**Target Layer / Location**: A host where `ZAI_API_KEY` and `DEEPSEEK_API_KEY` both resolve; the record lives in the change's pull request description (and is referenced from the pm-notes `notes:` evidence)
**Tags**: @manual, @live

**Preconditions**:

- A credentialed host with both literal credentials resolving through the delivered credential port, and both accounts in a clear state.
- The change's build available on that host.

**Steps (execution)**:

1. Confirm both credential **names** resolve without printing their values (for example, assert that the variable names are set; never echo a value).
2. Run `<binary> provider watch status --json` with `TMPDIR=$PWD/tmp/tmpdir`; capture the command, the exit code, and only the two `condition` values.
3. Assert both declared targets report `clear`, and assert each carries evidence (`limits` where applicable, a non-empty `source`) — recorded as presence only, never as amounts or percentages.
4. Record on the pull request: the command, the exit code, the two condition values, the date, and the host class. Record **no** balance, no percentage, no reset instant, no account identifier, no raw body, no credential value.
5. Record the evidence reference in the pm-notes `notes:` trail.

**Steps (non-execution, this lane's expected outcome)**:

1. Assert that at least one of the two credential names does not resolve on the delivery host.
2. Record on the pull request: the exact command that would run, the non-execution, the **name** of the missing variable (not a value), the date, and the credentialed-host follow-up as the named next action.
3. Assert no simulated `clear`, no synthetic JSON, and no copied fixture output appears in the record.
4. Record the same in the pm-notes `notes:` trail, so the DoD reads the absence as a declared outcome.

**Expected Outcome**:

- Either a truthful live clear for both targets with evidence, or an explicit, reasoned non-execution — never a fabricated pass.

**Notes / Clarifications**:

- This is the only case in the plan that may touch a network or a real credential, and it runs outside `bun test`. Its evidence hygiene is NFR-12, and its honesty requirement is the case's own assertion set.

#### TC-WGATE-001 - The standing release invariant: exactly one new lockstep changeset, five fixed-group packages at `minor`, no version hand-edit

**Scenario Type**: Regression
**Impact Level**: Important
**Priority**: High
**Related IDs**: §18, NFR-7, spec §18 (a changeset because the change touches the typed workspace)
**Test Type(s)**: Checks
**Automation Level**: Automated
**Target Layer / Location**: `tests/checks/privacy-release.test.ts` (TC-RELEASE-001, Existing – No Change) and `tests/structure/changeset-additivity.test.ts` (TC-SYNC-011, Existing – No Change); one new `.changeset/*.md`
**Tags**: @release

**Preconditions**:

- The change edits `packages/**` (both mappings, the contracts, the reader, the validator, the CLI projection), so it must ship a changeset.
- The changeset exists before the first `pnpm check` run.

**Steps**:

1. Run `bun test tests/checks/privacy-release.test.ts`; assert exactly one added changeset over the merge base, the five fixed-group packages at `minor`, a non-empty body, and no pre-existing changeset modified.
2. Run `bun test tests/structure/changeset-additivity.test.ts`; assert the pinned baseline digests hold, at least one addition exists, and no package `version` was hand-edited.
3. Assert `@delivery-os/testkit` is absent from the front matter.
4. Record both verdicts in the pm-notes evidence before the aggregate gate.

**Expected Outcome**:

- The release metadata is part of the change, not an afterthought; a `packages/**` delivery without a changeset fails by name.

## 6. Environments and Test Data

- **Environment**: local dev only. Runner `bun test` for `tests/**/*.test.ts`; `pnpm typecheck` for types and the `tests/types` project; `pnpm check` for the aggregate gate. Gate evidence commands run with `TMPDIR=$PWD/tmp/tmpdir` (the spec's declared evidence convention, §18). No CI topology change is introduced; every new suite is discovered by the existing `bun test` glob, and every new `tests/behaviour/provider-watch-*.test.ts` file is picked up by the delivered `providerTestFiles()` scan because it keeps the `provider-` prefix.
- **Offline posture**: zero live network calls, zero live credential reads, zero real sleeps, zero wall-clock assertions, and zero dependence on a host credential chain. The transport is an injected async function returning `{status, bodyText}`; the credential port is an injected function returning a canary; the clock is the literal `1_700_000_000_000` (matching the delivered suites); the store is absent by contract. The only exception is TC-WLIVE-001, which is manual and runs outside the suite.
- **Test data**: all vendor bodies are synthetic and neutral. Amounts are `12.50`, `5.00`, `1.25`, `3.00`, `0.10`, `0.20`, `2.004`, `1.999`; percentages are `0`, `12`, `61`, `99`, `100`, `105`, `150`, `61.5` (invalid), `-1` (invalid); resets are `1_700_000_600_000`, `1_700_003_600_000`, `1_699_999_999_000`, `1_699_996_400_000`, and `1_700_000_000_000` (the equality boundary); currency codes are `USD` and `EUR` with `JPY`/`GBP` as the absent-declaration probes. Fixture `msg`/`unit`/`number` values are `"ok"`, `"requests"`, `"tokens"`, `100`, `100000`, `1000000`. No figure corresponds to any real account.
- **Test-data hygiene (statement)**: fixtures and inline bodies contain **no account figures, no real balances, no real percentages, and no credentials**. No fixture value is copied from a live response; the shapes come from the specification's documented contracts and Appendix C's neutral sketches. Credential-shaped values are obvious canaries (`CANARY-WATCH-…`) used only to prove their absence. No fixture carries an authorization header. No fixture is named after a real account, project, or tenant. The replaced fixtures lose the old `balance`/`weekly`/`rolling` shapes entirely, so no stale vendor body survives to be copied into a future record.
- **Fixture locations**: `tests/fixtures/provider/watch/**` (the inventory table below). Malformed variants that differ from a documented shape by one field are inline bodies in the suite, because a file per invalid integer would be fixture noise; the shapes the specification names in an AC (unknown shape, partial shape, renamed field, non-JSON, non-object, the live clear shapes) are files. Fixtures are never named `*.test.ts`.
- **Isolation**: every case is pure or uses injected seams; no temp directory, no state root, no network, no process. The only filesystem reads are the fixture files (read-only). Golden comparisons read committed files read-only.
- **Goldens**: the delivered `tests/golden/provider-watch-status.test.ts` host with `tests/fixtures/provider/profile/golden/{watch-status.json,watch-status.txt,data.ts}` is the only golden surface this change touches, and it is updated deliberately (TC-WVIEW-004). Every other golden in `tests/golden/**` must be byte-unchanged.

### 6.1 Fixture inventory (`tests/fixtures/provider/watch/**`)

Every entry is synthetic and neutral. "Pins" names the documented paths the file exercises (Appendix A); "Used by" names this plan's cases.

| File | Status | Neutral content | Pins | Used by |
|------|--------|-----------------|------|---------|
| `deepseek/live-clear.json` | Replaces `deepseek/above.json` | `is_available: true`; one entry `USD` / `12.50` / `0.00` / `12.50` | `is_available`, `balance_infos`, `balance_infos[].currency`, `balance_infos[].total_balance`, `balance_infos[].granted_balance`, `balance_infos[].topped_up_balance` | TC-WSHAPE-001, TC-WSHAPE-008, TC-WHERM-003 |
| `deepseek/live-at-floor.json` | Replaces `deepseek/at.json` | One entry `USD` / `5.00` / `0.00` / `5.00` | The six above, at the floor boundary | TC-WSHAPE-001 |
| `deepseek/live-below-floor.json` | Replaces `deepseek/below.json` | One entry `USD` / `1.25` / `0.00` / `1.25` | The six above, below the floor | TC-WSHAPE-001 |
| `deepseek/live-multi-currency.json` | New | `USD` / `12.50` and `EUR` / `3.00` (all four entry fields each) | Per-entry currency and decimal balance, two entries | TC-WSHAPE-002, TC-WSHAPE-005, TC-WCURR-003 |
| `deepseek/live-currency-absent.json` | New | Same two entries; the declared probe is `JPY` | Currency matching across entries | TC-WSHAPE-003 |
| `deepseek/live-duplicate-currency.json` | New | Two `USD` entries: `12.50` and `1.00` | Duplicate declared-currency ambiguity; sum fallback | TC-WSHAPE-004 |
| `deepseek/live-unavailable.json` | New | `is_available: false` beside `USD` / `12.50` | Flag precedence over a healthy balance | TC-WREFUSE-001, TC-WREFUSE-002 |
| `deepseek/live-missing-optional-balances.json` | New | One entry with `currency` and `total_balance` only | Tolerance of `granted_balance`/`topped_up_balance` | TC-WSHAPE-008 |
| `deepseek/live-rounding-boundary.json` | New | One entry `USD` / `2.004` | Decimal precision versus two-digit display | TC-WSHAPE-006 |
| `deepseek/live-rounds-up-below-floor.json` | New | One entry `USD` / `1.999` | Comparison below a `2.00` floor despite the display | TC-WSHAPE-006 |
| `deepseek/live-extra-fields.json` | New | `live-clear` plus `updated_at` and per-entry `credit_limit` | Extra-field tolerance | TC-WSHAPE-017 |
| `coding-plan/live-clear.json` | Replaces `coding-plan/nominal.json` | `code: 200`, `msg: "ok"`, `success: true`; limits: `TIME_LIMIT` `requests` `100` `0` @ `1_700_003_600_000`; `TOKENS_LIMIT` `tokens` `100000` `61` @ `1_700_003_600_000`; `TOKENS_LIMIT` `tokens` `1000000` `12` @ `1_700_000_600_000` | All ten documented coding-plan paths | TC-WSHAPE-010, TC-WSHAPE-014, TC-WPARITY-001, TC-WVIEW-003 |
| `coding-plan/live-crossed-single.json` | Replaces `coding-plan/boundary.json` | `TIME_LIMIT` `100` @ far; `TOKENS_LIMIT` `100` @ `1_700_000_600_000` | Crossed token limit with a future reset; count limit at the threshold | TC-WSHAPE-011, TC-WPARK-001, TC-WPARITY-001 |
| `coding-plan/live-two-crossed.json` | New | Two `TOKENS_LIMIT` at `100`, resets `1_700_003_600_000` and `1_700_000_600_000` | Earliest-future-reset selection | TC-WPARK-001, TC-WPARITY-001 |
| `coding-plan/live-all-past.json` | New | Two `TOKENS_LIMIT` at `100`, resets `1_699_999_999_000` and `1_699_996_400_000` | All-past-and-valid clear row | TC-WPARK-001, TC-WPARITY-002 |
| `coding-plan/live-reset-equals-now.json` | New | One `TOKENS_LIMIT` at `100`, `nextResetTime` `1_700_000_000_000` | `reset == nowMs` is past | TC-WPARK-001, TC-WPARITY-002 |
| `coding-plan/live-mixed-past-absent.json` | New | One `TOKENS_LIMIT` at `100` @ past, one at `100` with no reset | Mixed past/absent `reset_missing` row | TC-WPARK-001, TC-WPARITY-002 |
| `coding-plan/live-past-and-future.json` | New | One `TOKENS_LIMIT` at `100` @ past, one @ `1_700_000_600_000` | Future wins over past | TC-WPARK-001, TC-WPARITY-001 |
| `coding-plan/live-empty-limits.json` | New | `data.limits: []` | Empty snapshot is clear with zero limits | TC-WSHAPE-012 |
| `coding-plan/live-extra-fields.json` | New | `live-clear` plus `traceId` and per-limit `id` / `remaining` | Extra-field tolerance | TC-WSHAPE-017 |
| `malformed/deepseek-unknown-shape.json` | New | `{}` | Empty `observedFields`; unknown-shape class | TC-WSHAPE-015, TC-WSHAPE-020 |
| `malformed/coding-plan-unknown-shape.json` | New | `{}` | Same, coding-plan mapping | TC-WSHAPE-015 |
| `malformed/deepseek-partial-shape.json` | New | `is_available: true`; entry `USD` / numeric `12.5` | Met-field list with a mistyped present field | TC-WSHAPE-016, TC-WSHAPE-007 |
| `malformed/coding-plan-partial.json` | Replaces `coding-plan/malformed.json` | `code: 200`, `success: true`, `data: {}` | Met-field list including the `data` path | TC-WSHAPE-016, TC-WSHAPE-012 |
| `malformed/deepseek-renamed-field.json` | New | `is_available: true`; `balanceDetails[]` (renamed parent) with `USD` / `"12.50"` | Rename tripwire; met list `["is_available"]` | TC-WSHAPE-018 |
| `malformed/coding-plan-renamed-field.json` | New | `code`, `msg`, `success` kept; `data.windows[]` | Rename tripwire; met list without `data.limits` | TC-WSHAPE-018 |
| `malformed/coding-plan-limits-nonarray.json` | New | `data.limits: {}` | Non-array limit list | TC-WSHAPE-012 |
| `malformed/coding-plan-reset-non-numeric.json` | New | One `TOKENS_LIMIT` at `100`, `nextResetTime: "soon"` | Present non-numeric reset is malformed | TC-WSHAPE-013, TC-WPARITY-003 |
| `malformed/non-json.txt` | Replaces `malformed/malformed-json.txt` | `not json at all` | Non-JSON body; no `observedFields` member | TC-WSHAPE-019 |
| `malformed/non-object.json` | New | `["is_available", true]` | Non-object body; no `observedFields` member | TC-WSHAPE-019 |
| `malformed/wrong-types.json` | Replaces content | `{"code":"200","success":true,"data":{"limits":[]}}` | A mistyped envelope, kept so the delivered "never clear" cases still exercise a mistyped body | TC-WSHAPE-012, `TC-PROFILE-019`, `TC-PROFILE-051` |
| `openai/*.json` | Unchanged | The three delivered OpenAI fixtures | The untouched mapping (spec NG-1) | Delivered `TC-PROFILE-018` re-run only |

Notes on the table:

- The six provider files that encoded the old shapes (`deepseek/above|at|below.json`, `coding-plan/nominal|boundary|malformed.json`) are **replaced or superseded**, never kept as a parallel set: a stale vendor body in the tree is exactly what a future reader would copy (spec §2.2).
- `deepseek/live-clear.json` and `coding-plan/live-clear.json` are also the **maximum documented shapes** (6 and 10 allowlisted paths), so they double as the NFR-5 bound proof in TC-WSHAPE-020.
- No fixture carries a credential, an authorization header, a real account figure, or a live-derived value; every number is synthetic and every string is a fixed token.

## 7. Automation Plan and Implementation Mapping

| TC ID | Test file to create or update | Execution command | Mocking / injection requirements | Status |
|-------|-------------------------------|-------------------|----------------------------------|--------|
| TC-WSHAPE-001, TC-WSHAPE-002, TC-WSHAPE-003, TC-WSHAPE-004, TC-WSHAPE-005, TC-WSHAPE-006, TC-WSHAPE-007, TC-WSHAPE-008, TC-WSHAPE-009, TC-WSHAPE-021 | `tests/behaviour/provider-watch-deepseek-shape.test.ts` (new); `tests/behaviour/provider-watch-mappings.test.ts` (Existing – Update: `TC-PROFILE-017` re-pinned to the live fixtures) | `bun test tests/behaviour/provider-watch-deepseek-shape.test.ts tests/behaviour/provider-watch-mappings.test.ts` | Committed fixtures + inline bodies; literal `nowMs`; `floor`/`currency` as arguments; no transport, no clock, no credential port (the mapping is pure) | To Implement |
| TC-WSHAPE-010, TC-WSHAPE-011, TC-WSHAPE-012, TC-WSHAPE-013, TC-WSHAPE-014, TC-WPARK-001, TC-WPARK-002 | `tests/behaviour/provider-watch-coding-plan-shape.test.ts` (new), `tests/behaviour/provider-watch-park-table.test.ts` (new); `tests/behaviour/provider-watch-mappings.test.ts` (Existing – Update: `TC-PROFILE-016`), `tests/behaviour/provider-profile-legacy-decision-table.test.ts` (Existing – Update: `TC-PROFILE-051` fixtures re-pointed) | `bun test tests/behaviour/provider-watch-coding-plan-shape.test.ts tests/behaviour/provider-watch-park-table.test.ts tests/behaviour/provider-watch-mappings.test.ts tests/behaviour/provider-profile-legacy-decision-table.test.ts` | Committed fixtures + inline bodies; injected `nowMs` and `thresholdPercent`; no transport | To Implement |
| TC-WSHAPE-015, TC-WSHAPE-016, TC-WSHAPE-017, TC-WSHAPE-018, TC-WSHAPE-019, TC-WSHAPE-020 | `tests/behaviour/provider-watch-unknown-shape.test.ts` (new); `tests/structure/provider-watch-shape-contract.test.ts` (new, the allowlist and planted-bound arms) | `bun test tests/behaviour/provider-watch-unknown-shape.test.ts tests/structure/provider-watch-shape-contract.test.ts` | Committed malformed fixtures + inline bodies; a recording reader for the view condition; a synthetic allowlist for the planted bound | To Implement |
| TC-WCURR-001, TC-WCURR-002, TC-WCURR-003 | `tests/behaviour/provider-watch-currency-config.test.ts` (new); `tests/behaviour/provider-profile-edge-wiring.test.ts` (Existing – Update: the DeepSeek transport body) | `bun test tests/behaviour/provider-watch-currency-config.test.ts tests/behaviour/provider-profile-edge-wiring.test.ts` | `parseProviderConfiguration` + `parseAndValidateProfileConfiguration` over inline YAML-shaped values; a recording mapping port; a counting transport and credential port | To Implement |
| TC-WREFUSE-001, TC-WREFUSE-002 | `tests/behaviour/provider-watch-refusal.test.ts` (new) | `bun test tests/behaviour/provider-watch-refusal.test.ts` | The unavailable fixture + inline precedence bodies; the real reader for the condition arm | To Implement |
| TC-WVIEW-001, TC-WVIEW-002, TC-WVIEW-003, TC-WVIEW-005 | `tests/behaviour/provider-watch-view.test.ts` (new); `tests/behaviour/provider-watch-status.test.ts` (Existing – Update: `TC-PROFILE-020/045` source summaries and view members); `tests/behaviour/provider-watch-freshness.test.ts` (Existing – Update: its `nominal` fixture path) | `bun test tests/behaviour/provider-watch-view.test.ts tests/behaviour/provider-watch-status.test.ts tests/behaviour/provider-watch-freshness.test.ts` | A counting transport, a canary credential port, the real mappings; the human projection through the composed command path | To Implement |
| TC-WVIEW-004 | `tests/golden/provider-watch-status.test.ts` (Existing – Update); `tests/fixtures/provider/profile/golden/watch-status.json` + `watch-status.txt` (regenerated) + `data.ts` (updated) | `bun test tests/golden/provider-watch-status.test.ts` | The delivered golden runner (`runGolden`); no new seam | Existing – Update |
| TC-WPARITY-001, TC-WPARITY-002, TC-WPARITY-003 | `tests/behaviour/provider-watch-parity.test.ts` (new); `tests/behaviour/provider-quota-evaluation.test.ts` (Existing – Update: the two invalidated cells) | `bun test tests/behaviour/provider-watch-parity.test.ts tests/behaviour/provider-quota-evaluation.test.ts` | The shared fixtures over both paths; `thresholdPercent` and `nowMs` passed to both; no transport | To Implement |
| TC-WHERM-001, TC-WHERM-002, TC-WHERM-004 | `tests/checks/provider-hermetic.test.ts` (Existing – Update: the new suites join the scan, and every `fetch`/timer spy and static `process.env`/clock scan lives here) for TC-WHERM-001/002; `tests/behaviour/provider-watch-park-table.test.ts` (the fixture-driven two-instant arm of TC-WHERM-002), `tests/behaviour/provider-watch-unknown-shape.test.ts`, and `tests/behaviour/provider-watch-view.test.ts` for TC-WHERM-004's determinism arms | `bun test tests/checks/provider-hermetic.test.ts tests/behaviour/provider-watch-park-table.test.ts tests/behaviour/provider-watch-unknown-shape.test.ts tests/behaviour/provider-watch-view.test.ts` | A throwing `fetch` spy, timer spies, a counting credential port, static reads of the mapping sources — all in the checks file, because `providerTestFiles()` forbids the literal `fetch(` in a behaviour suite; the determinism arms are fixture-driven | Existing – Update |
| TC-WHERM-003 | `tests/checks/provider-watch-evidence-privacy.test.ts` (new) | `bun test tests/checks/provider-watch-evidence-privacy.test.ts` | Canary-bearing bodies and credential material; no transport | To Implement |
| TC-WSTRUCT-001, TC-WSTRUCT-002, TC-WSTRUCT-003 | `tests/structure/provider-watch-shape-contract.test.ts` (new); `tests/structure/provider-profile-contract.test.ts`, `tests/structure/provider-watch-contract.test.ts`, `tests/structure/content-inventory.test.ts`, `tests/structure/port-contract-inventory.test.ts` (Existing – No Change unless a new file or export name appears) | `bun test tests/structure/provider-watch-shape-contract.test.ts tests/structure/provider-profile-contract.test.ts tests/structure/provider-watch-contract.test.ts tests/structure/content-inventory.test.ts tests/structure/port-contract-inventory.test.ts` | Source reads and contract imports only; the delivered mutation controls stay authoritative | Existing – Update |
| TC-WLIVE-001 | The change's pull request record (+ the pm-notes `notes:` evidence) | `<binary> provider watch status --json` with `TMPDIR=$PWD/tmp/tmpdir` on a credentialed host | Real credential port and network: this case only, outside `bun test` | Manual Only |
| TC-WGATE-001 | `tests/checks/privacy-release.test.ts`, `tests/structure/changeset-additivity.test.ts` (both Existing – No Change) + one new `.changeset/*.md` | `bun test tests/checks/privacy-release.test.ts tests/structure/changeset-additivity.test.ts` | None | Existing – No Change |

Broad Existing – Update note: the expected diff outside the new suites is mechanical and bounded to four places. (1) `tests/behaviour/provider-watch-mappings.test.ts` (`TC-PROFILE-016..019`) is re-pinned to the live fixtures: its `weekly`/`rolling` limit types, its `balance`-numeric DeepSeek arms, and its `missing-window` case change meaning, while its "never clear" contract and its network-seam case stand. (2) `tests/behaviour/provider-watch-status.test.ts` (`TC-PROFILE-020/045`) re-pins the two source summaries to the new formats (the coding-plan limit-count summary and the DeepSeek amount/basis/floor summary) and gains the additive `limits` member in its view assertions. (3) `tests/behaviour/provider-profile-edge-wiring.test.ts` transport stub returns `{currency:"USD", balance:12.5}` today and **must** return the live DeepSeek shape, otherwise its `TC-PROFILE-045` clear assertion would now correctly fail — this is the one delivered suite whose fixture encodes the defect. (4) `tests/behaviour/provider-quota-evaluation.test.ts` re-pins the two cells that DEC-4 invalidates (TC-WPARITY-003). Every other delivered suite that reads a replaced fixture (`tests/behaviour/provider-watch-freshness.test.ts` over `coding-plan/nominal.json`, `tests/behaviour/provider-profile-legacy-decision-table.test.ts` `TC-PROFILE-051` over `nominal`/`boundary`/`malformed`) is re-run and expected to pass after the fixture replacement with `Existing – Update` only where it names a fixture path; a change to any assertion beyond these four files is a defect in the change, not a planned re-pin.

Suite placement (joining the enduring coverage): DeepSeek shape cases → `tests/behaviour/provider-watch-deepseek-shape.test.ts`; coding-plan shape and the truth table → `tests/behaviour/provider-watch-coding-plan-shape.test.ts` and `provider-watch-park-table.test.ts`; evidence → `provider-watch-unknown-shape.test.ts`; configuration → `provider-watch-currency-config.test.ts`; refusal → `provider-watch-refusal.test.ts`; view and human → `provider-watch-view.test.ts`; parity → `provider-watch-parity.test.ts`; contract and bounds → `tests/structure/provider-watch-shape-contract.test.ts`; privacy canary → `tests/checks/provider-watch-evidence-privacy.test.ts`.

### 7.1 Quality gate execution

Targeted runs while working (narrow first, per the testing strategy), with evidence captured under `TMPDIR=$PWD/tmp/tmpdir`:

```bash
# 1. Types for the touched packages and the type-test project
TMPDIR=$PWD/tmp/tmpdir pnpm typecheck

# 2. The change's own new and re-pinned suites, one command per seam
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-watch-deepseek-shape.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-watch-coding-plan-shape.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-watch-park-table.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-watch-unknown-shape.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-watch-currency-config.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-watch-refusal.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-watch-view.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-watch-parity.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/provider-watch-shape-contract.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/provider-watch-evidence-privacy.test.ts

# 3. The delivered suites this change touches or must not disturb
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-watch-mappings.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-watch-status.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-watch-freshness.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-profile-edge-wiring.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-profile-legacy-decision-table.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/behaviour/provider-quota-evaluation.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/provider-hermetic.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/provider-profile-evidence-bounds.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/provider-watch-contract.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/provider-profile-contract.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/content-inventory.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/structure/port-contract-inventory.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/error-table-sync.test.ts tests/checks/error-table.test.ts

# 4. The golden host, after the deliberate regeneration
TMPDIR=$PWD/tmp/tmpdir bun test tests/golden/provider-watch-status.test.ts

# 5. Whitespace / conflict-marker guard
git diff --check
```

The full battery, once, after the change is complete and before the phase gate is claimed:

```bash
# The changeset must exist first: a packages/** change without one fails TC-RELEASE-001
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/privacy-release.test.ts tests/structure/changeset-additivity.test.ts
TMPDIR=$PWD/tmp/tmpdir bun test tests/checks/provider-hermetic.test.ts tests/checks/provider-watch-evidence-privacy.test.ts
# The aggregate gate: lint, format, typecheck, test, boundaries (incl. secret-read-boundary),
# allowlist tripwire, memory, forbidden literals, new-code naming, namespace tree,
# prompt conformance, help coverage, exports parity
TMPDIR=$PWD/tmp/tmpdir pnpm check
```

The phase-9 commit-range gate is **PM-run and is not part of `pnpm check`**:

```bash
# Supplementary pre-PR commit-message gate, run at the quality-gates boundary by @pm
./scripts/lint-commit-range.sh --base origin/main-tools
```

It reports `PASS`, `FAIL`, `SKIP` (no commitlint configuration to mirror), or `ERROR`; a `FAIL` is remediated in the mode the gate names and re-run, and an unresolved `ERROR` is never recorded as a pass. Its verdict is a pm-notes `notes:` entry, separate from the `pnpm check` evidence.

Evidence convention: each command's exit status and a one-line summary go into `chg-GH-419-pm-notes.yaml` as a `notes:` entry (the testing strategy's "record evidence in change artifacts"). A command that did not run is never reported as passing; a knowingly waived gate is recorded with its follow-up. Do not run `tsc` directly; `pnpm typecheck` is the declared entry point. TC-WLIVE-001's evidence lives in the pull request record and is referenced from the same `notes:` trail.

### 7.2 Risk-based prioritisation

Ranked by (a) damage if wrong and (b) likelihood of a plausible-but-wrong implementation. The order is also the recommended implementation order of the test files, so the highest-risk claim is provable earliest.

| Rank | Cases | Why first |
|------|-------|-----------|
| 1 | TC-WPARK-001, TC-WPARK-002 | An indefinite or past-expiry park is the defect the ticket names, and the delivered watch mapping gets it wrong today by clamping `waitSeconds` at zero and parking anyway. The truth table plus the millisecond boundaries are cheap and decisive. |
| 2 | TC-WPARITY-001..003, TC-WSHAPE-013 | Two normalizers of one endpoint is the defect class; the malformed-reset reconciliation changes a delivered classification, so it must be proven on both paths in the same suite before anything is re-pinned. |
| 3 | TC-WSHAPE-015, TC-WSHAPE-016, TC-WSHAPE-017, TC-WSHAPE-018, TC-WSHAPE-019, TC-WSHAPE-020 | A silent clear on a changed shape is the second defect the change closes; the evidence must be bounded, sorted, allowlisted, and never a value. The planted over-bound control is the one that catches an unbounded array. |
| 4 | TC-WSHAPE-001..006 | The live DeepSeek shape plus currency basis: a sum-instead-of-selection or a display-rounded comparison is silently plausible and wrong on real money. |
| 5 | TC-WREFUSE-001/002, TC-WSHAPE-009, TC-WSHAPE-021 | Precedence errors turn an unavailable account into an outage or a malformed body into a refusal; the four-arm discriminator settles it. |
| 6 | TC-WSHAPE-010..012, TC-WSHAPE-014 | The coding-plan envelope gate and the count-limit rule: broad but simple once the parity rule exists. |
| 7 | TC-WVIEW-001, TC-WVIEW-002, TC-WVIEW-003, TC-WVIEW-005 | Projection errors are visible but cheap to fix; the stale/failed key-set non-regression is the part that protects delivered consumers. |
| 8 | TC-WSTRUCT-001, TC-WSTRUCT-002 | Closed sets and read posture: the change fails loudly here if it widened anything, and the delivered suites already carry the scans. |
| 9 | TC-WHERM-001..004 | Hermeticity and determinism: mechanical, but a single live call or an unsorted list undermines every other proof. |
| 10 | TC-WVIEW-004, TC-WSTRUCT-003, TC-WGATE-001 | Golden and inventory pins plus the release invariant: deliberate, reviewable, and cheap once the behaviour is right. |
| 11 | TC-WLIVE-001 | Manual and host-conditional; it cannot be prioritised above executable evidence, and its honesty is the point. |

## 8. Risks, Assumptions, and Open Questions

### 8.1 Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| A park is created with `expiresAtMs <= nowMs` because the watch mapping keeps the delivered clamp-to-zero arithmetic, so an operator waits on an expiry that already passed | H | TC-WPARK-001 asserts `expiresAtMs > nowMs` and the ceiling `waitSeconds` on **every** row and every park; TC-WPARK-002 pins the `nowMs ± 1 ms` boundary, where a clamped-zero implementation fails visibly. |
| An unknown shape resolves to `clear` (an empty `data.limits` after a mis-nested body, a renamed parent, a non-object body) | H | TC-WSHAPE-015/018/019 assert the unknown-shape class and never clear for the empty, renamed, and non-object arms; TC-WSHAPE-012 pins the empty-list clear to the **valid** envelope only; TC-WPARITY-001 forbids the clear-versus-failed asymmetry. |
| `observedFields` grows unbounded, carries a value, or admits a vendor key, so the evidence becomes a leak channel | H | TC-WSHAPE-020's planted over-bound control (16 / 64 / 256) plus names-only and allowlist-only assertions; TC-WHERM-003's canary is placed in values and must not appear. |
| A declared currency silently falls back to the sum, or a duplicate currency silently picks one entry | M | TC-WSHAPE-003 asserts the currency-absent failure naming both sides and that `15.50` is never reported; TC-WSHAPE-004 asserts duplicate is malformed only under a declaration and that the sum arm stays well defined. |
| `is_available: false` is reported as `provider-outage`, or a mistyped flag is read as `false` | H | TC-WREFUSE-001 asserts the identity, condition, announcement, and the distinct class; TC-WREFUSE-002 proves precedence; TC-WSHAPE-021 asserts `"true"`/`1`/`null`/absent are shape failures. |
| The two Z.AI normalizers drift again, or the malformed-reset reconciliation is implemented on one path only | H | TC-WPARITY-001..003 compare both paths over the same fixtures at the same threshold and instant, and TC-WPARITY-003 re-pins the two delivered core-path cells explicitly. |
| A golden or inventory pin is moved to keep the battery green, hiding a real regression | M | TC-WVIEW-004 bounds the golden diff to the additive member, the per-limit lines, and the data fixture; TC-WSTRUCT-003 asserts no fixture-name pin exists and that an inventory moves only for a new file or export name; the pm-notes records the `git diff --name-only` review. |
| A delivered suite is re-pinned with a weakened assertion instead of a corrected fixture — most likely `provider-profile-edge-wiring.test.ts`, whose transport body still returns the old DeepSeek shape | M | The broad note in §7 names all four intended files by name and states that any further assertion change is a defect; TC-WCURR-003 and TC-WVIEW-001 keep the behavioural proof in the new suites rather than in the re-pinned ones. |
| The `nextResetTime: null` and `nextResetTime: "soon"` rules are conflated, so a `null` reset is treated as malformed (breaking valid traffic) or a string reset is treated as absent (preserving the defect) | H | TC-WSHAPE-013 separates them in one case: `null` follows the truth table, a present non-numeric value is malformed regardless of threshold, on both paths. |
| The NFR-5 bounds cannot be exercised from the real allowlists (6 and 10 entries, longest name 33 characters, totals far under 256 bytes); the spec v1.1 requirement that one pure bounding helper enforces the defensive maxima is what makes the control possible | L | NFR-5 (v1.1) requires the helper and a synthetic-allowlist proof; TC-WSHAPE-020 exercises the planted 20-name list and asserts the production maximum documented shape as the non-vacuous floor. If an implementation inlines the helper unexported, only the floor arm is possible and the reason is recorded (§8.3, G-3, resolved). |
| The manual live check cannot run on this lane (both credentials unset), and a fabricated `clear` would be worse than no evidence | M | TC-WLIVE-001 defines the non-execution record and asserts the absence of simulated output; RSK-3 is carried into the pull request description. |
| Vendor drift after merge breaks a healthy read again | M | The committed per-provider contract fixtures (TC-WSHAPE-001/010) plus the rename tripwire (TC-WSHAPE-018) are the maintenance signal; a shape change fails a named test rather than a live call. |

### 8.2 Assumptions

- **The fixtures are the only vendor bodies.** Every assertion runs over a committed file or an inline body; the specification's Appendix C sketches and §8.1 field lists are the source of the shapes, so no test depends on a live read.
- **`nowMs` is the only time seam.** The delivered mappings already take `nowMs` (the DeepSeek normalizer does not, because it reads no reset), and the reader takes an injected clock; the plan adds no clock parameter to a mapping that has none.
- **The reader accepts the `currency` pass-through.** DM-2 extends the port input, and the reader already passes `floor` and `thresholdPercent` conditionally; the plan assumes `currency` follows the same conditional-spread shape so an absent key stays absent.
- **The documented-field allowlists are one declared home per mapping** (Appendix A's names), so the contract test and the mapping read the same table. The plan asserts equality between the two rather than duplicating the list.
- **`observedFields` counting is stated by the spec** (F-5, DM-3, Appendix A, spec v1.1): one entry per documented path name; an array-element path counts **once** if any element carries it, regardless of element count; the intermediate `data` path counts when the object is present. TC-WSHAPE-016 asserts all three clauses so an implementation cannot choose a different reading silently.
- **Failure classes are free-text tokens, not identities.** The spec introduces `account-unavailable:top-up` and `unknown_shape`, and neither becomes an error-table row; TC-WSTRUCT-001 asserts the delivered identity sets are unchanged.
- **The `watch` module's forbidden-token scan is a real constraint** (no `new Map(`, no `fetch(`, no `node:`, no `readFile`/`writeFile`, no timers): the observed-field collection must sort without a `Map` and bound without I/O. TC-WSTRUCT-002 asserts the scan stays empty.
- **The golden host is the delivered one.** `tests/golden/provider-watch-status.test.ts` with the hand-authored `watchProviders` data fixture is the only golden surface; the mapping truth is proven in behaviour tests, not in the golden, so a hand-typed golden cannot over-claim.
- **The changeset lands first.** The delivery sequence puts the changeset before the first `pnpm check`, so TC-RELEASE-001 does not fail on a transient state.

### 8.3 Resolved by Spec, Declared Gaps, Contradictions, and the Accepted Coverage Boundary

**Declared contradictions / gaps found while writing this plan** (each **resolved in spec v1.1**; the history of each finding is kept, and the resolution column states exactly what changed):

| # | Finding | Where the spec says it | Code truth | Status and resolution (spec v1.1) |
|---|---------|------------------------|-----------|-----------------------------|
| **C-1** | **The spec did not record that DEC-4 changes the delivered `provider quota` classification.** Spec §2.1 said the core path "currently treats a present non-numeric `nextResetTime` as an absent reset; this change aligns both paths on the malformed classification for that case while leaving the output shape unchanged", and DEC-4/F-8 repeated the reconciliation. But §8.5's backward-compatibility table listed only configuration, contracts, watch behaviour, and pins — it did not state that a present non-numeric reset moves from `reset_missing`/`parked` to `provider.quota.malformed` on the **delivered** path, and no AC named it. Two delivered assertions therefore became wrong: `tests/behaviour/provider-quota-evaluation.test.ts` asserts `reset-malformed.json` yields `provider.quota.exceeded` + `provider.quota.reset_missing`, and asserts `mixed-reset.json` (one valid reset + one `"soon"`) **parks** at the valid reset; after the change both are malformed. | §2.1, F-8, DEC-4, then AC-F8-1, AC-F8-2 | `packages/core/src/provider/quota.ts` lines classifying `nextResetTime` (`typeof reset === "number" && Number.isFinite(reset) ? reset : undefined`) and the two tests above | **Resolved in spec v1.1.** Spec v1.1 added **AC-F8-3** (a present, non-null, non-finite `nextResetTime` is `provider.quota.malformed` on **both** paths, and neither parks nor reports `provider.quota.reset_missing`), a **§8.5 "Behavior (core `provider quota` path)"** bullet that names the classification change and both re-pinned delivered assertions (`reset-malformed.json` and the mixed-reset cell, with "no assertion deleted or loosened"), and **RSK-10** for the re-pin risk. Proven by **TC-WPARITY-003**, strengthened to assert both paths return `provider.quota.malformed`, neither parks, and neither returns `reset_missing`, and by **TC-WSHAPE-013** on the watch side. |
| **C-2** | **Spec §8.5 over-stated the content-inventory pin.** It said "Content-inventory and contract-inventory pins change only where the additive contract members and the replaced fixture names require it". Code truth: `tests/structure/inventory.json` inventories `packages/*/src` only (it contains no fixture entry), and the contract inventory (`tests/fixtures/ports/v1-contract-inventory.json` via `tests/structure/port-contract-inventory.test.ts`) pins **export names per contracts module**. Replacing a fixture changes no export name, so neither pin moves for the two replaced provider fixtures. | §8.5 | `tests/structure/inventory.json` (no `fixtures` entries), `tests/structure/content-inventory.test.ts` (`EXECUTABLE_ALLOWANCES`, `packages/*/src`), `tests/structure/port-contract-inventory.test.ts` | **Resolved in spec v1.1.** §8.5's inventory statement is corrected: the structure inventory covers `packages/*/src` only and contains no fixture entry, the contract inventory pins export names, therefore replacing the two provider fixtures moves no inventory pin; **an inventory pin moves only if the implementation adds a source file or a new exported name**, and any such move is deliberate. **TC-WSTRUCT-003** asserts exactly that measured rule and asserts that no fixture path is pinned by either inventory. |
| **G-2** | **Duplicate declared currency had no acceptance criterion.** F-4 and §8.2's malformed-cause list named it; AC-F1-2/AC-F1-3/AC-F1-4 covered exact match, absent match, and sum only. | F-4, §8.2 | The mapping does not read `balance_infos` at all today, so the rule is new | **Resolved in spec v1.1.** **AC-F1-5** now names the rule. **TC-WSHAPE-004** is strengthened to be its sole coverage: `failed` with `provider.quota.malformed` and a duplicate-currency class, never clear, never a first-match/last-match/sum resolution, and distinguishable from the currency-absent class; its no-declaration arm still proves the sum fallback. |
| **G-3** | **The NFR-5 bounds were not reachable from the documented allowlists.** With 6 and 10 allowlisted names (longest 33 characters), the 16/64/256 caps could never bind on real input, so a bound test would be vacuous without a synthetic list. | NFR-5, RSK-7 | Not implemented yet (the mappings have no `observedFields`) | **Resolved in spec v1.1.** NFR-5 now states the caps are **defensive maxima** that the production allowlists cannot bind, enforced by **one pure bounding helper** and proven with a **synthetic allowlist**, with the production maximum documented shape as the non-vacuous floor. **TC-WSHAPE-020** asserts the helper requirement (the planted 20-name list) plus that floor. |
| **G-4** | **`observedFields` had no stated array or intermediate-path rule.** Appendix A listed `data` and `data.limits[]` as paths; AC-F5-2 said "exactly the documented field paths that were present". | Appendix A, AC-F5-2 | Not implemented yet | **Resolved in spec v1.1.** The counting rule is now stated in **F-5, DM-3 and Appendix A**: one entry per documented path name; an array-element path counts **once** if any element carries it, regardless of element count; an intermediate path such as `data` counts when the object is present. **TC-WSHAPE-016** asserts all three clauses, and §8.2 records them as a spec-stated rule rather than a plan reading. |

**Declared untestable or manual items**:

| # | Item | Why it cannot be automated | How this plan covers what is coverable |
|---|------|---------------------------|----------------------------------------|
| **M-1** | AC-F9-2: the live check that both targets report `clear` with evidence on a credentialed host | Requires live network, live credentials, and two accounts that are actually clear; this lane has neither credential (pm-notes). Automating it would break NFR-1 and NFR-5 of the spec's own hermetic contract. | TC-WLIVE-001 is a declared manual case with an execution procedure and a non-execution procedure; NFR-12's hygiene rules are enumerated; the honest absence is recorded, never simulated. |
| **M-2** | The exhaustion of every future measurement of "no account figures" in a human-written PR description | A PR description is prose; no delivered seam reads it. | TC-WLIVE-001 enumerates exactly what may be recorded; the reviewer checks the enumeration against the record. |
| **M-3** | Phase-7 documentation reconciliation across the delivered five pages: `feature-provider-profiles.md` (opening summary clauses, Configuration Model watch-target key enumeration, Watching table rows, source summaries, the view member list with `limits` and `observedFields`), `feature-config-layer.md` (the `currency` key, its 3-letter uppercase grammar, the `watch.<name>.currency` refusal, and the sum-versus-declared trade-off), `feature-provider-engine.md` (add a present non-null non-numeric `nextResetTime` to the malformed-response list and narrow `provider.quota.reset_missing` to an absent or `null` reset; a present non-numeric reset is `provider.quota.malformed` on both paths), the `doc/guides/provider-conditions-and-parks.md` guide (the malformed-versus-`reset_missing` distinction and the unchanged condition/park vocabulary), and the M1 `doc/planning/oss-tooling/milestones/m1/commands/provider.md` reference (the `watch status` page, its per-limit evidence, and the unchanged condition list) | Documentation content is a delivery obligation with no acceptance criterion (spec Appendix E bullet 11, §22); the change's phase 7 owns it. | Out of scope in §1.2; `pnpm check` still runs `tests/checks/doc-conformance.test.ts` over the edited pages, so a phrase-table break is a gate failure rather than a silent pass. |

**Accepted coverage boundary** (one):

| # | Boundary | Why it stands | What is covered |
|---|----------|---------------|-----------------|
| CB-1 | A vendor shape that changes **and** keeps a documented field name with a different meaning (for example `percentage` reused as a fraction) cannot be detected by a shape test; the fixture pins the type, not the semantics. | A contract test pins keys and types (AC-F9-1); meaning drift with an identical type is not observable without a live oracle, which NFR-1 forbids. | The fixture pins type and the parity/verdict tests pin the arithmetic; a semantic drift that changes a verdict fails a named case. The residual is declared rather than hidden behind a stronger claim. |

**Resolved by spec** (no action, recorded for review): the empty `data.limits[]` clear-with-zero-limits rule (F-2, matching the delivered core path), the `TIME_LIMIT`-never-parks rule (F-2, F-3), the `provider-outage` condition for a malformed read (F-5, DEC-2, matching the delivered `conditionForFailure`), the reused identity/announcement trio for the refusal (F-6, DEC-3), and the absence of any new closed-set member (DEC-8, §8.2).

No open question remains that blocks the Definition of Ready. C-1, C-2 and G-2..G-4 are **resolved by change spec v1.1** — each row above states exactly what changed and which case proves it — and they are no longer recommendations to the spec owner. M-1..M-3 and CB-1 are declared boundaries, not gaps.

## 9. Plan Revision Log

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-11-29 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Initial test plan: 45 cases (`TC-WSHAPE-001..021`, `TC-WPARK-001..002`, `TC-WCURR-001..003`, `TC-WREFUSE-001..002`, `TC-WVIEW-001..005`, `TC-WPARITY-001..003`, `TC-WHERM-001..004`, `TC-WSTRUCT-001..003`, `TC-WLIVE-001`, `TC-WGATE-001`) covering all 26 acceptance criteria (AC-F9-2 manual by declaration, 25 automated), all 12 NFRs, DM-1..DM-7, the ticket's five acceptance criteria, and the eight design settlements; the complete Appendix B truth table with park bounds on every row; the NFR-5 bound with a planted over-bound control; a fixture inventory of 31 provider-watch files (23 new, 8 replaced) plus the unchanged OpenAI group, each with neutral values and the documented paths it pins; the gate battery with `TMPDIR=$PWD/tmp/tmpdir`, `pnpm check`, and the PM-run commit-range gate; the test-data hygiene statement; four spec findings (C-1 the unrecorded `provider quota` classification change and its two invalidated delivered cells, C-2 the overstated content-inventory claim, G-2 duplicate currency without an AC, G-3 unreachable NFR-5 bounds, G-4 the `observedFields` array/intermediate reading) and three declared manual items plus one accepted boundary. |
| 1.1 | 2026-11-29 | @test-plan-writer (DeepSeek V4.1 Flash 1017) | Absorbed change spec v1.1 (specification reopened after this plan's findings); **no case added, no case removed** (45 cases intact) and **no other case's substance changed**. **28 acceptance criteria** now (27 automated, AC-F9-2 manual). New coverage rows: **AC-F1-5** (duplicate declared currency) → **TC-WSHAPE-004**, and **AC-F8-3** (present non-null non-finite `nextResetTime` malformed on both paths) → **TC-WPARITY-003**, **TC-WSHAPE-013**; AC-F1-3's row drops TC-WSHAPE-004 now that AC-F1-5 owns the duplicate rule; the design-settlement cells for settlements 1 and 4 gained the two ACs. Two cases strengthened: **TC-WSHAPE-004** now asserts `provider.quota.malformed` with a duplicate-currency class and that no first-match, last-match, or summed amount is reported (and its Related IDs moved from AC-F1-3 to AC-F1-5); **TC-WPARITY-003** now asserts **both** paths return `provider.quota.malformed`, **neither** parks, and **neither** reports `provider.quota.reset_missing` (Related IDs gained AC-F8-3 and RSK-10; step 5 adds "no assertion deleted or loosened"). Counts updated in the front-matter summary, §1, and §1.3 (28/27/1). §3.3's NFR-5 row now states the defensive maxima with one pure bounding helper. §8.2 records the `observedFields` counting rule as spec-stated (F-5/DM-3/Appendix A) instead of a plan reading. §8.3's five findings (C-1, C-2, G-2, G-3, G-4) are marked **Resolved in spec v1.1** with exactly what changed (AC-F8-3 + the §8.5 core-path bullet + RSK-10; the corrected inventory statement; AC-F1-5; the tightened NFR-5 helper requirement; the counting rule), the spec-owner follow-up sentence is removed, and the closing paragraph now records the findings as resolved rather than recommended. Declared manual items M-1..M-3 and boundary CB-1 are unchanged. |
| 1.2 | 2026-11-29 | @test-plan-writer | DoR iteration 1 remediation: correct the ticket behaviour count and RSK range in §2, move every fetch/timer/process.env assertion to tests/checks/provider-hermetic.test.ts (providerTestFiles forbids the literal `fetch(` in behaviour suites), absorb spec v1.3 (AC-F5-1 object qualification, AC-F8-2/AC-F9-2 recast, the engine page added to the phase-7 set); no case added or removed, still 45 cases and 28 ACs. |
| 1.3 | 2026-11-29 | @test-plan-writer | Review iteration 1 alignment: spec v1.4 names the delivered five-page phase-7 documentation set; the references and M-3 follow. No case added, removed, or re-mapped; 45 cases and 28 ACs unchanged. |

## 10. Test Execution Log

| TC ID | Run Date | Result | Notes |
|-------|----------|--------|-------|
| — | — | — | Populated during the delivery phase and the quality-gates phase; gate evidence recorded with `TMPDIR=$PWD/tmp/tmpdir`. TC-WLIVE-001 is manual and its record is the change's pull request description plus a pm-notes `notes:` entry. The four intended re-pin files are named in §7's broad note; any further delivered-suite change is recorded here with its reason. |
