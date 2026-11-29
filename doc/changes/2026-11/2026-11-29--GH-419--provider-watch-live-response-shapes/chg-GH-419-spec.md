---
change:
  ref: GH-419
  type: fix
  status: Proposed
  slug: provider-watch-live-response-shapes
  title: "M4-S48: The provider watches cannot read the live quota and balance APIs (M4)"
  owners: ["engineering"]
  service: "provider watching: quota and balance watch mappings, and the `provider watch status` surface"
  milestone: "M4: Jaiship-native delivery"
  labels:
    - change
    - m4
    - provider
    - watch
    - quota
    - defect
    - config
  version_impact: minor
  audience: internal
  security_impact: low
  risk_level: medium
  dependencies:
    internal:
      - "delivered watch mapping port and secret-free snapshot vocabulary (`mapping`, `limits`, `sourceSummary`)"
      - "delivered closed watch condition set (`clear`, `quota-exhausted`, `watch-stale`, `provider-outage`, `credential-missing`, `credential-rejected`)"
      - "delivered watch-status reader and freshness bound (`observedAt`, `ageSeconds`, `maxAgeSeconds`)"
      - "delivered `provider quota` normalization and evaluation over the same z.ai endpoint (`TOKENS_LIMIT` exhaustion, past-reset rule, `reset_missing`)"
      - "delivered provider-engine announcement vocabulary and error identities (`provider.quota.exceeded`, `provider.outage`, `provider.quota.malformed`, `provider.quota.reset_missing`)"
      - "delivered provider-profile configuration branch (`provider.profiles.watch.<name>`), catalog, and validator"
      - "delivered credential port and quota transport (unchanged)"
    external:
      - "DeepSeek balance API: `https://api.deepseek.com/user/balance`"
      - "Z.AI quota API: `https://api.z.ai/api/monitor/usage/quota/limit`"
---

# CHANGE SPECIFICATION

> **PURPOSE**: Make both provider watches read the response shapes their live APIs actually return, so `provider watch status` stops reporting a false outage and can gate provider availability on real quota and balance evidence.

## 1. SUMMARY

The two live watch targets, DeepSeek balance and the Z.AI coding-plan quota, currently fail on every read because each normalizer reads a shape the vendor does not return. This change makes the DeepSeek mapping read `is_available` plus `balance_infos[]` decimal strings, and the coding-plan mapping read the live `data.limits[]` envelope with `TOKENS_LIMIT` and `TIME_LIMIT` entries. It also settles the operator-visible consequences: an additive optional watch-target `currency`, fail-loud unknown-shape evidence, a named refusal for `is_available: false`, per-limit percentage and reset in `provider watch status`, and one shared `TOKENS_LIMIT` evaluation rule with the delivered `provider quota` path over the same endpoint.

## 2. CONTEXT

### 2.1 Current State Snapshot

The watch feature declares three mapping kinds (`coding-plan-windows`, `deepseek-balance`, `openai-usage-windows`). Each `provider.profiles.watch.<name>` target names an HTTPS endpoint, a credential reference, and optional floor, threshold, and freshness bound. A watch read resolves the credential only through the credential port, performs one GET through the quota transport, and hands the body text to a pure mapping. The mapping returns a secret-free snapshot (`mapping`, `limits`, `sourceSummary`) with a `clear`, `parked`, or `failed` verdict; the reader projects one of the six closed watch conditions.

Both live targets are declared in the repository configuration: `deepseek` uses `deepseek-balance` against `https://api.deepseek.com/user/balance` with floor `2` and a `900`-second bound; `zai-coding-plan` uses `coding-plan-windows` against `https://api.z.ai/api/monitor/usage/quota/limit` with threshold `100`. Both targets resolve literal-style source keys (`ZAI_API_KEY` and `DEEPSEEK_API_KEY`) through the credential port.

The delivered normalizers read these shapes:

- DeepSeek requires a finite, non-negative numeric top-level `balance`, compares it to the floor, and emits an empty limit list. The live API returns a top-level boolean `is_available` and a `balance_infos[]` array whose per-currency entries carry `total_balance`, `granted_balance`, and `topped_up_balance` as decimal strings. No code reads `is_available` or `balance_infos` today.
- Coding plan requires top-level `weekly` and `rolling` objects with integer `usedPercent` and optional numeric `resetsAtMs`. The live API returns `code`, `msg`, `success`, and `data.limits[]`, where each limit carries `type` (`TIME_LIMIT` or `TOKENS_LIMIT`), `unit`, `number`, integer `percentage`, and optional `nextResetTime` in epoch milliseconds.

A second, delivered normalizer reads the same Z.AI endpoint correctly on the separate `provider quota` path. It requires `code === 200 && success === true`, normalizes `data.limits[]` into `type`, integer `percentage`, and optional `nextResetTime`, and evaluates only `TOKENS_LIMIT`. It parks at the earliest future reset among exhausted token limits, returns clear when every exhausted token limit carries a valid past reset, and fails `provider.quota.reset_missing` for a mixed past/absent case. It currently treats a present non-numeric `nextResetTime` as an absent reset; this change aligns both paths on the malformed classification for that case while leaving the output shape unchanged.

The provider-profiles feature page documents the three mapping kinds and the secret-free snapshot vocabulary but no vendor response shapes. Its Watching table says the DeepSeek mapping reads a "numeric balance compared to the configured floor" and that coding plan reads "weekly and rolling window percentages with reset instants". The first statement is contradicted by the live API and by this change. The second describes a normalized form, not the vendor shape, and does not name the live envelope. The provider-engine feature page already documents the live Z.AI shape for `provider quota`; the profiles page must reference that shape rather than restate a different one.

### 2.2 Pain Points / Gaps

- **Every live read is a false outage.** Both watches fetch HTTP 200 and then classify the body as malformed, so `provider watch status` reports `provider-outage` for both providers on a healthy host.
- **The watch cannot gate anything.** A provider that is actually clear (or actually exhausted) is indistinguishable from a broken endpoint, so freshness and quota evidence cannot inform profile eligibility or operator action.
- **The internal contract is contradicted by the vendor.** The committed DeepSeek fixture even carries a top-level `currency` key the normalizer ignores, and the coding-plan fixture is a normalized projection, not the live body.
- **One endpoint has two disagreeing normalizers.** The `provider quota` path reads the live Z.AI shape correctly while the watch path does not. A reader cannot tell whether a watch failure is a vendor change or an internal disagreement.
- **A changed shape can be silent.** The delivered mappings collapse several distinct failures into a malformed class without naming which documented fields were present, so an operator cannot distinguish a renamed field from an empty body.
- **A past reset can park indefinitely.** The watch mapping computes `waitSeconds` clamped at zero but still returns a park whose expiry is already past, while the delivered `provider quota` rule correctly clears or fails.
- **`is_available: false` has no honest class.** The current mapping would call it a malformed balance or an outage; it is neither. It is an account-level refusal that requires a top-up or re-enable, not a transport failure.
- **The evidence is not per limit.** `provider watch status` prints one summary string, so the percentage and reset of each token and count limit are not visible.

## 3. PROBLEM STATEMENT

Because both watch normalizers read shapes the live APIs do not return, a `provider watch status` read cannot report real quota or balance, so every live read is a false `provider-outage` and neither watch can gate provider availability; because the same Z.AI endpoint already has a second normalizer that reads the live shape, the repository also cannot distinguish a vendor change from its own internal disagreement, and the operator has no per-limit evidence to act on.

## 4. GOALS

- **G-1**: Both live watch mappings normalize the documented live response shapes for their providers.
- **G-2**: Coding-plan evaluation applies the shared `TOKENS_LIMIT` threshold rule to every token limit, parks until the earliest crossed limit's own reset, and never parks on a past reset.
- **G-3**: DeepSeek balance resolves from per-currency decimal strings with an operator-declared currency or a sum fallback, and treats `is_available: false` as a named exhaustion-class refusal.
- **G-4**: A changed or unknown shape fails loudly with bounded evidence naming the documented fields that were met, and is never reported as clear.
- **G-5**: `provider watch status` exposes each limit's percentage and reset, in machine and human form, without adding a new mapping kind, provider, state record, transport, or timer.
- **G-6**: The watch coding-plan mapping and the `provider quota` path share one envelope contract and one exhaustion rule, proven by a cross-path parity test.
- **G-7**: The whole change stays hermetic and additive: committed fixtures are the evidence, zero live network and zero live credential reads run in the suite, and existing configuration without a currency remains valid.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|---|---|
| Live watch targets that normalize without a false outage on a credentialed host | 2 of 2 (`deepseek`, `zai-coding-plan`), manual, AC-F9-2 |
| Documented fields pinned by a contract fixture per provider | 100% of the documented read and pinned fields listed in Appendix A |
| Unknown-shape responses classified `clear` | 0 |
| Live network calls and live credential reads in the automated suite | 0 and 0 |
| Cross-path agreement on token verdict and park expiry over the shared fixtures | 100% |
| Parked results whose `expiresAtMs` is not in the future | 0 |
| New mapping kinds, providers, state record kinds, transports, or timers | 0 |
| Golden and content-inventory pins changed without a corresponding deliberate update | 0 |

### 4.2 Non-Goals

- **NG-1**: Changing the OpenAI usage mapping (`openai-usage-windows`) or its fixtures.
- **NG-2**: Changing the `provider quota` output shape, its CLI surface, or its view vocabulary beyond the named shared-parse reconciliation.
- **NG-3**: Changing peak-window, park, switch, pacing, or re-evaluation policy.
- **NG-4**: Adding a new watch mapping kind, provider, state record kind, transport, timer, cache, refresher, scheduler, or state write.
- **NG-5**: Any live network call or live credential read in the automated test suite.
- **NG-6**: Persisting watch readings, parks, or announcements from the watch path; the watch read stays read-only.

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | DeepSeek balance reads the live `is_available` + `balance_infos[]` envelope | The delivered numeric top-level read fails every live response |
| F-2 | Coding plan reads the live `data.limits[]` envelope with token and count limits | The delivered weekly/rolling read fails every live response |
| F-3 | Crossed token limits park until the earliest crossed reset; past resets clear; mixed past/absent fails | A park must expire at a real reset and never become indefinite |
| F-4 | Declared currency selection with an exact match and a sum fallback | One balance per currency needs an explicit, fail-closed basis |
| F-5 | Unknown shapes fail loudly with bounded met-field evidence, never clear | A silent clear on a changed shape is the defect this change closes |
| F-6 | `is_available: false` is a named exhaustion-class refusal, not an outage | An unavailable account is not a transport or payload failure |
| F-7 | `provider watch status` exposes per-limit percentage and reset | The operator must see the evidence, not a collapsed summary |
| F-8 | One endpoint, one envelope contract, one token-exhaustion rule | Two normalizers of one endpoint disagreeing is the defect class |
| F-9 | Committed fixtures pin each documented shape; the suite stays hermetic | Shape proof must not depend on live credentials or network |

### 5.1 Capability Details

**F-1 DeepSeek live balance envelope.** The mapping reads a top-level boolean `is_available` and a non-empty `balance_infos[]` array. Each entry carries a currency code and decimal-string balances; the mapping reads `currency` and `total_balance`. It never requires a top-level numeric `balance` and never reads a top-level `currency` from the response. A missing or non-string currency, a missing or non-string `total_balance`, a non-numeric decimal string, or a negative `total_balance` is a malformed failure. The resolved amount is compared to the configured floor with at-or-above meaning clear and strictly-below meaning the delivered `provider.quota.exceeded` top-up refusal. Display rounds to two fractional digits; the comparison uses the parsed decimal value, not the display rounding.

**F-2 Coding-plan live envelope.** The mapping reads `code`, `success`, and `data.limits[]`. It requires `code === 200` and `success === true`; an absent or non-array `data.limits` is malformed. Each limit entry requires a string `type` and a non-negative integer `percentage`. `nextResetTime` is optional in epoch milliseconds: absence or `null` means no reset, and a present non-null value that is not a finite number is malformed. Every limit is carried in the snapshot with its type, percentage, and optional reset. Only `TOKENS_LIMIT` participates in exhaustion; `TIME_LIMIT` is carried as count evidence and never parks. An empty `data.limits[]` is a valid empty snapshot and is clear with zero limits, matching the delivered `provider quota` path.

**F-3 Parking and past resets.** The crossed set is every `TOKENS_LIMIT` whose percentage is at or above the configured threshold (default `100`). If the crossed set is empty, the result is clear. If any crossed limit has a reset strictly after `nowMs`, the park expires at the earliest such reset and `waitSeconds` is `ceil((expiresAtMs - nowMs) / 1000)`. If no crossed limit has a future reset, the result is clear only when every crossed limit carries a valid reset (every reset is at or before `nowMs`); otherwise it fails `provider.quota.exceeded` with `provider.quota.reset_missing`, never clear and never a park with a past expiry. A reset exactly equal to `nowMs` counts as past.

**F-4 Currency basis.** The declared currency is an additive optional `currency` on the watch target. When declared, the mapping selects the single `balance_infos[]` entry whose `currency` matches exactly (case-sensitive) and uses that entry's `total_balance`. When no entry matches, the mapping fails malformed with a currency-absent class; it never falls back to a sum. When no currency is declared, the mapping sums `total_balance` across every `balance_infos[]` entry. Duplicate entries for the declared currency are malformed. The declaration is configuration only; the live response carries no authoritative currency field.

**F-5 Unknown-shape evidence.** A response that does not satisfy the documented envelope or does not provide a required read field is a failure, never clear. The failure carries the delivered `provider.quota.malformed` announcement code, a stable short `failureClass`, and an additive optional `observedFields` array listing the documented field paths that were present, sorted lexicographically, bounded, and containing names only. Counting is one entry per documented path name: an array-element path such as `balance_infos[].currency` counts once if any element carries it, regardless of element count; an intermediate path such as `data` counts when the object is present; names only, never values, allowlist-only. The view source for this class is `malformed: unknown_shape`, so the operator-visible report says malformed while the watch condition remains the delivered `provider-outage`; the six-value condition set has no `malformed` member and the system spec already classifies a malformed response as an outage condition. `observedFields` is present only when the body parses to an object; a non-JSON or non-object body is malformed with no observed-field array. Extra undocumented fields are ignored and do not change a documented verdict.

**F-6 `is_available: false`.** The flag is evaluated before balance parsing. When it is present and `false`, the mapping returns the delivered `provider.quota.exceeded` identity with the `quota-exhausted` condition, the `provider.quota.reset_missing` announcement, and a distinct account-unavailable top-up failure class. It never returns `provider.outage` and never parses a balance to decide. When `is_available` is absent or not boolean, the result is the malformed failure of F-5. When it is `true`, `balance_infos[]` must be a non-empty valid array.

**F-7 Per-limit evidence.** The normalized snapshot already carries `QuotaLimit` entries with `type`, `percentage`, and optional `resetEpochMs`. The watch condition view gains an additive optional `limits` array projected from that snapshot, present for clear and parked results (an empty array for DeepSeek) and absent for failed results, because a failed result carries no snapshot by contract and its failure class is its evidence. Human output keeps the head line `name: condition (source)` and appends one indented line per limit with type, percentage, and reset rendered as UTC ISO-8601 or `none`. A malformed view appends the `observedFields` list (or `observed: none` when empty).

**F-8 Shared endpoint rule.** The coding-plan watch mapping adopts the `provider quota` envelope contract and token-exhaustion rule: same `code`/`success` gate, same limit normalization, same `TOKENS_LIMIT` filter, same future-reset precedence, same past-reset clear rule, and same mixed past/absent failure. The watch mapping additionally carries `TIME_LIMIT` entries as evidence and adds the F-5 observed-field evidence. A parity test runs both paths over the same live-shape fixtures at the same threshold and `nowMs` and requires identical token verdicts and park expiries.

**F-9 Fixture and hermetic evidence.** One committed fixture per live provider shape carries neutral values and all documented fields. A contract test pins the exact documented keys and their types per shape. The automated suite exercises the mappings only through committed fixtures and injected `nowMs`; it performs no live network call and reads no live credential. The one live check is manual, credentialed-host only, and recorded on the pull request without account figures.

## 6. USER & SYSTEM FLOWS

**Flow 1: operator status read (happy path).**
```
operator -> provider watch status
  -> resolve provider.profiles.watch targets
  -> for each target: resolve credential through the credential port
  -> one GET through the quota transport
  -> pure mapping: live shape -> secret-free snapshot (limits, sourceSummary)
  -> clear/parked/failed -> one of the six closed conditions
  -> view: name, condition, source, checkedAt, observedAt, ageSeconds, maxAgeSeconds,
           additive limits[], additive observedFields[]
  -> human lines or one JSON envelope
```

**Flow 2: coding-plan crossing.**
```
live body -> code === 200 && success === true -> data.limits[]
  -> normalize every limit (type, percentage, nextResetTime)
  -> crossed = TOKENS_LIMIT where percentage >= threshold
  -> crossed empty           -> clear, every limit evidenced
  -> any future reset        -> parked at min(future resets), waitSeconds from now
  -> all resets past/equal
       and every crossed has a valid reset -> clear, no park
  -> otherwise               -> failed reset_missing, never clear
```

**Flow 3: DeepSeek balance.**
```
live body -> is_available boolean
  -> false                   -> quota-exhausted refusal (top-up), never outage
  -> true -> balance_infos[] non-empty
       -> currency declared?
            yes -> exact entry -> total_balance
                   no entry   -> malformed currency_absent, never sum
            no  -> sum of total_balance across entries
       -> balance >= floor   -> clear with basis and floor evidence
       -> balance <  floor   -> quota-exhausted refusal (top-up)
```

**Flow 4: unknown shape.**
```
response missing a required documented field or the documented envelope
  -> collect present documented field paths (allowlist only, sorted, bounded)
  -> failed: provider.outage / provider.quota.malformed / unknown_shape
  -> view condition provider-outage, observedFields surfaced
  -> never clear
```

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- Live-shape normalization for `deepseek-balance`: `is_available`, `balance_infos[]`, decimal strings, currency matching, and sum fallback.
- Live-shape normalization for `coding-plan-windows`: `code`/`success`, `data.limits[]`, `TOKENS_LIMIT`, `TIME_LIMIT`, numeric `nextResetTime`.
- Crossed-token-limit parking, earliest-reset selection, past-reset clearing, and mixed past/absent failure.
- The additive optional `currency` watch-target key, its configuration validation, and its pass-through to the mapping port.
- The additive optional `observedFields` evidence on a malformed failure and its projection to the watch view.
- The additive optional per-limit array on the watch view and the human per-limit rendering.
- Reconciliation of the coding-plan watch mapping with the delivered `provider quota` parse and token rule, plus a cross-path parity test.
- Replacement of the two provider fixtures with live-shape fixtures, and deliberate updates to affected golden, structure, and legacy-decision-table expectations.
- Phase-7 documentation reconciliation across five pages: `doc/spec/features/feature-provider-profiles.md`, `doc/spec/features/feature-config-layer.md`, `doc/spec/features/feature-provider-engine.md`, `doc/guides/provider-conditions-and-parks.md`, and `doc/planning/oss-tooling/milestones/m1/commands/provider.md`.

### 7.2 Out of Scope

- [OUT] The OpenAI usage mapping, its fixtures, its window-end park rule, and its threshold behavior.
- [OUT] Any change to the `provider quota` output shape, CLI surface, or view members beyond the named shared-parse and malformed-reset reconciliation.
- [OUT] Peak-window, park, switch, pacing, budget, re-evaluation-loop, or spend policy.
- [OUT] A new watch mapping kind, provider, credential style, state record kind, transport, timer, cache, refresher, or scheduler.
- [OUT] Persisting a watch reading as a park or announcement; the watch path remains read-only.
- [OUT] Any live network call, live credential read, or real sleep in the automated suite.
- [OUT] Changing the repository's own shipped watch-target declarations; operators may add `currency`, and absence sums.
- [OUT] Reformatting or reinterpreting `unit` and `number`; they are documented and pinned but do not gate a verdict.

### 7.3 Deferred / Maybe-Later

- A distinct `malformed` watch condition member. Deferred because it widens a guarded closed set and the system spec already classifies malformed responses as outages; the failure class and `observedFields` carry the distinction without widening the set.
- A distinct `account-unavailable` error identity. Deferred because the existing `provider.quota.exceeded` exhaustion class is reachable and honest with a distinct failure class; a new identity would require a decision record and error-table synchronization.
- Rendering `unit` and `number` per limit. Deferred until an operator need names them; the percentage and reset are the required evidence.
- Sharing code rather than only the contract between the two Z.AI normalizers. The parity test is the required guard; a later refactor may consolidate the implementation.

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 REST / HTTP Endpoints

No new endpoint and no new transport are introduced. The two declared watch targets keep their existing GET shape and credential binding.

| Endpoint | Method | Documented response contract | Notes |
|---|---|---|---|
| `https://api.deepseek.com/user/balance` | GET | `{ is_available: boolean, balance_infos: [{ currency, total_balance, granted_balance, topped_up_balance }] }` | `total_balance`, `granted_balance`, `topped_up_balance` are decimal strings; `currency` is an ISO-4217-style code; extra fields are ignored |
| `https://api.z.ai/api/monitor/usage/quota/limit` | GET | `{ code: 200, msg, success: true, data: { limits: [{ type: "TIME_LIMIT" \| "TOKENS_LIMIT", unit, number, percentage, nextResetTime? }] } }` | `percentage` is a non-negative integer; `nextResetTime` is epoch milliseconds, or absent/`null` for no reset; extra fields are ignored |

Read fields: DeepSeek reads `is_available`, `balance_infos`, `balance_infos[].currency`, and `balance_infos[].total_balance`; `granted_balance` and `topped_up_balance` are documented and pinned but do not gate. Z.AI reads `code`, `success`, `data.limits`, `data.limits[].type`, `data.limits[].percentage`, and `data.limits[].nextResetTime`; `msg`, `unit`, and `number` are documented and pinned but do not gate.

### 8.2 Events / Messages

No new announcement code, error identity, watch condition, or mapping kind is added. Existing members are reused:

| Member | Use in this change |
|---|---|
| `provider.quota.malformed` (announcement) | Malformed JSON, invalid envelope, absent or non-array limits, a non-object limit, a non-string type, a non-integer percentage, a present non-null non-numeric reset, an unknown shape, an empty DeepSeek balance list when `is_available` is true, a declared currency that is absent, duplicate declared currency, and an invalid or negative balance string |
| `provider.quota.reset_missing` (announcement) | Crossed token limit with no honest future reset and a mixed past/absent crossed set; `is_available: false` top-up refusal; below-floor top-up refusal |
| `provider.quota.exceeded` (error identity) | The exhaustion-class refusal for below-floor balance and `is_available: false` |
| `provider.outage` (error identity) | The condition class for a malformed or unknown shape; the view condition is `provider-outage` |
| `clear`, `quota-exhausted`, `provider-outage` (watch conditions) | The unchanged six-value condition set; no `malformed` member is added |

The closed sets that stay closed: watch mapping kinds (exactly three), watch conditions (exactly six), announcement codes (no additions), provider error identities (no additions), state record kinds (no additions), park causes, skip reasons, and schema identifiers.

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | `ProviderWatchTarget.currency` | Additive optional non-empty uppercase ISO-4217-style code; absent means sum. No default and no new branch. |
| DM-2 | `ProviderWatchMappingPort.normalize` input | Additive optional `currency`; existing callers compile and behave unchanged when absent. |
| DM-3 | `ProviderWatchNormalization.failed.observedFields` | Additive optional bounded array of documented field-path names present in an unknown-shape response; one entry per documented path name; an array-element path counts once if any element carries it, regardless of element count; an intermediate path such as `data` counts when the object is present; names only, never values; present when a parsed object fails the documented shape (possibly empty), absent for a non-JSON or non-object body. |
| DM-4 | `ProviderWatchConditionView.limits` | Additive optional array of `QuotaLimit` (`type`, `percentage`, `resetEpochMs?`), projected from a clear or parked snapshot; absent for failed results. |
| DM-5 | `ProviderWatchConditionView.observedFields` | Additive optional bounded array, projected from DM-3. |
| DM-6 | Configuration catalog and watch-target validator | Additive optional `currency` key with a 3-letter uppercase grammar and an exact-key allowlist update; unknown keys stay refused. |
| DM-7 | `QuotaLimit` and `QuotaSnapshot` | Shapes unchanged; the live coding-plan snapshot now populates them from `data.limits[]`, including `TIME_LIMIT` entries as evidence. |

No state record, schema identifier, park record, announcement record, or persisted document changes. The watch path accepts no state store and performs zero writes.

### 8.4 External Integrations

- DeepSeek balance API: the live shape is a top-level availability flag plus per-currency decimal balances. The existing HTTPS GET, credential port, and one-request transport are unchanged.
- Z.AI quota API: the live shape is a `code`/`success` envelope with `data.limits[]`. The same endpoint is already read by the `provider quota` path; this change aligns the watch mapping to that contract.
- No new vendor, scope, OAuth scope, or credential source is introduced.

### 8.5 Backward Compatibility

- **Configuration:** `currency` is optional. A target without it loads and behaves as before this change at the configuration level, with the new sum semantic at the mapping level. Unknown keys remain refused, so the validator's exact-key allowlist is extended explicitly.
- **Contracts:** every change is additive and optional. No existing member is removed, renamed, or retyped. Consumers that ignore the new members continue to compile and run.
- **Behavior:** the old fixtures encode shapes the live APIs do not return and are replaced deliberately. A live read that previously reported `provider-outage` now reports `clear`, `quota-exhausted`, or a truthful malformed/refusal class. This is the intended correction, not a regression.
- **Behavior (core `provider quota` path):** a present non-null non-numeric `nextResetTime` was treated as an absent reset by the delivered core path, yielding `provider.quota.reset_missing` (or a park at another limit's valid reset in the mixed case); it is now `provider.quota.malformed` in both paths. This intentionally re-pins two delivered assertions in `tests/behaviour/provider-quota-evaluation.test.ts`: the `reset-malformed.json` case and the mixed-reset cell (`mixed-reset.json` / the swapped inline body). No output shape, CLI surface, vocabulary member, or schema changes; only the classification of that malformed input changes, and it is re-pinned deliberately in the same change.
- **Golden and inventory pins:** machine and human golden output for watch status changes because the view gains `limits` and the human output gains per-limit lines, and is updated in the same change. The structure inventory (`tests/structure/inventory.json`) covers `packages/*/src` only and contains no fixture entry; the contract inventory pins export names per contracts module. Therefore replacing the two provider fixtures moves no inventory pin. An inventory pin moves only if the implementation adds a source file or a new exported name, and any such move is updated deliberately in the same change.
- **No migration:** there is no schema-version bump, no state migration, and no persisted-data change.

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Hermetic suite | 0 live network calls, 0 live credential reads, 0 real sleeps; every vendor body comes from a committed fixture |
| NFR-2 | Pure mappings | 0 ambient clock, environment, filesystem, or network reads; the only time input is the injected `nowMs` |
| NFR-3 | Secret-free evidence | 0 credential values, authorization headers, or raw response bodies in any snapshot, source, view, log, or golden; the secret-canary scan passes |
| NFR-4 | Determinism | 100% byte-identical normalization and view across repeated runs with the same fixture, `nowMs`, threshold, and currency; no map-order dependence |
| NFR-5 | Bounded unknown-shape evidence | Defensive maxima of 16 `observedFields` entries, 64 characters per entry, and 256 bytes total, sorted, drawn only from the documented field allowlist, names only. The production allowlists (6 and 10 names, longest 33 characters) cannot bind these caps, so one pure bounding helper enforces them and a test proves them with a synthetic allowlist; the production maximum documented shape is the non-vacuous floor assertion |
| NFR-6 | Read-only watch | 0 state reads and 0 state writes on `provider watch status`; no store is accepted by the reader |
| NFR-7 | Additive contracts | 0 removed or renamed members; 0 new mapping kinds, providers, state record kinds, transports, or timers; a config without `currency` validates and loads |
| NFR-8 | Park bounds | Every parked result has `expiresAtMs > nowMs` and `waitSeconds = ceil((expiresAtMs - nowMs) / 1000)`; 0 parks with a past expiry |
| NFR-9 | Cross-path parity | 100% agreement between the watch coding-plan mapping and `provider quota` on token verdict and park expiry over the shared fixtures; 0 cases where one path is clear and the other failed or parked |
| NFR-10 | Bounded I/O | `provider watch status` issues at most one GET per declared target and performs 0 retries or redirects with credentials |
| NFR-11 | Currency validation | A non-3-letter-uppercase `currency` is refused with a classified configuration error naming `watch.<name>.currency`, with no partial target |
| NFR-12 | Manual evidence hygiene | The pull-request record of the manual check contains 0 account figures, 0 credential values, and 0 raw response bodies |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

- No new metric, log field, trace span, or state record is added. The observability surface is `provider watch status` itself, which stays read-only.
- The per-provider view must let an operator answer three questions without reading a raw body: what condition, what evidence, and how fresh. `condition` answers the first; `source`, `limits`, and `observedFields` answer the second; `observedAt`, `ageSeconds`, and `maxAgeSeconds` answer the third.
- A malformed shape must be visually distinct from a transport outage in human output: the head line names the condition and the failure class, and the observed-field line names the documented fields that were present.
- No secret, credential reference value, authorization header, or raw body appears in any surfaced field.
- The manual live check records conditions and the presence of evidence only, with no account figures.

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | Additive view and snapshot growth breaks golden and content-inventory pins | M | H | Update every pinned output deliberately in the same change; assert the new shape in behaviour and structure tests; review the diff for unexplained churn | Low |
| RSK-2 | Reset instants are epoch milliseconds and a host-zone mistake shifts a park | M | M | Keep `nowMs` as the only time seam; render resets as UTC ISO-8601; test the boundary at `reset == nowMs` and one millisecond on each side | Low |
| RSK-3 | The manual live check cannot run on this host because both credentials are unset | M | H | Record the honest non-execution and the reason on the pull request; never simulate a clear; name the credentialed-host follow-up; keep AC-F9-2 explicitly manual | Medium |
| RSK-4 | A declared currency does not match the account's currency and forces a loud failure | M | M | Exact-match rule with a currency-absent failure naming the declared code and the met codes; absence of the key sums; document the key in the configuration page | Low |
| RSK-5 | The two Z.AI normalizers drift again | H | L | Require the cross-path parity test over the same fixtures, threshold, and `nowMs`; reconcile the malformed-reset rule in the same pass; document the shared contract on both feature pages | Low |
| RSK-6 | A vendor changes the live shape again | M | M | Per-provider contract fixtures pin the documented keys; an unknown shape fails loudly with observed-field evidence; no silent clear path | Medium |
| RSK-7 | The observed-field evidence grows beyond its bound or leaks arbitrary vendor keys | L | M | Allowlist-only names, sorted, capped at 16 entries and 64 characters each; names only, never values; a planted over-bound test | Low |
| RSK-8 | `is_available: false` mapped to `quota-exhausted` is misread as balance exhaustion | L | M | Distinct `account-unavailable:top-up` failure class; the refusal message names top-up/re-enable; both feature pages state the class; a fixture asserts it | Low |
| RSK-9 | Summing across currencies hides a mixed-currency account | M | L | The sum is only the fallback when no currency is declared; the source summary says `sum of N currencies`; operators can declare `currency`; the configuration page documents the trade-off | Low |
| RSK-10 | The core `provider quota` classification change re-pins two delivered expectations (`reset-malformed.json` and the mixed-reset cell) and a rushed update could weaken them | M | M | Re-pin the two delivered assertions deliberately in the same change; assert `provider.quota.malformed` on both paths and that neither parks nor reports `provider.quota.reset_missing`; delete or loosen no assertion | Low |

## 12. ASSUMPTIONS

- The two live shapes in the ticket are current and stable enough to pin: DeepSeek returns `is_available` plus `balance_infos[]`; Z.AI returns `code`, `msg`, `success`, and `data.limits[]`.
- `balance_infos[].currency` is the currency-code key and uses an uppercase ISO-4217-style code.
- `total_balance`, `granted_balance`, and `topped_up_balance` are decimal strings; `total_balance` is non-negative.
- `nextResetTime` is epoch milliseconds, or absent/`null` for no reset. A present non-null non-numeric reset is a shape change in both paths and fails malformed.
- The Z.AI envelope's `code === 200` and `success === true` are the success contract, matching the delivered `provider quota` path.
- The repository's own watch targets keep their current declarations; no `currency` is added to the shipped `.jaiship/config.yaml` by this change.
- A live host with both literal credentials is the only place the manual check can run; this delivery lane has neither credential set.
- The OpenAI mapping is untouched; its window-end park rule is the shared park precedent but not part of this change.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|-----------|------|-------|
| Depends on | Delivered watch mapping port, snapshot, and condition view contracts | Additive optional members only |
| Depends on | Delivered `provider quota` normalization and token-exhaustion rule | Shared contract and parity oracle |
| Depends on | Delivered provider-profile catalog and validator | Extend the watch-target exact-key allowlist with `currency` |
| Depends on | Delivered credential port and quota transport | Unchanged; one GET per target |
| Depends on | Delivered watch-status reader and freshness projection | Additive `limits` and `observedFields` projection |
| Blocks | Any future watch-derived park or eligibility use of live readings | A live reading must first be truthful |
| Blocks | Operator trust in `provider watch status` | The surface must stop reporting false outages |
| External | DeepSeek balance API and Z.AI quota API | Vendor shape drift is the maintenance risk |

## 14. OPEN QUESTIONS

None at specification time. The two encodings the intake left open are settled in this specification as DEC-1 (currency declaration) and DEC-2 (unknown-shape evidence), so no owner decision is required. The manual live check's credential gap is a recorded delivery constraint, not an open question.

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | Declare the DeepSeek currency as an additive optional `provider.profiles.watch.<name>.currency`, threaded to the mapping input; exact case-sensitive match; absence sums `balance_infos[].total_balance`; a declared currency that is absent fails malformed and never falls back to the sum | No currency key exists today, and the live response carries no authoritative currency; the sum is the only honest default, and a declared currency must not silently change basis | 2026-11-29 |
| DEC-2 | Report an unknown shape as a `failed` normalization with `provider.quota.malformed`, a stable `unknown_shape` failure class, a view source of `malformed: unknown_shape`, and an additive optional allowlisted `observedFields` array; keep the watch condition `provider-outage`; add no `malformed` condition member | Names the fields without weakening the `failed` contract or widening a guarded set; the source says malformed to the operator while the system spec keeps malformed responses in the outage condition | 2026-11-29 |
| DEC-3 | Map `is_available: false` to the delivered `provider.quota.exceeded` identity, `quota-exhausted` condition, `provider.quota.reset_missing` announcement, and a distinct `account-unavailable:top-up` failure class; add no new error identity | Reachable with existing closed vocabulary; an unavailable account is an exhaustion-class refusal, not an outage; a new identity would require a decision record and error-table synchronization | 2026-11-29 |
| DEC-4 | Reconcile the coding-plan watch mapping with the `provider quota` path: same envelope gate, same limit normalization, same `TOKENS_LIMIT` exhaustion, same past-reset rule, same malformed-reset classification; the `provider quota` output shape is unchanged; a cross-path parity test is mandatory | Two normalizers of one endpoint disagreeing is the defect class; parity is executable proof, not a comment | 2026-11-29 |
| DEC-5 | Expose per-limit evidence as an additive optional `limits` array on the watch condition view, projected from the snapshot, plus one indented human line per limit; keep `source` as the delivered summary string | The snapshot already carries percentage and reset; a structured additive field avoids parsing free text and keeps the envelope additive | 2026-11-29 |
| DEC-6 | Mirror the delivered core past-reset rule: a future reset wins; all-past resets with every crossed limit valid are clear; a mixed past/absent crossed set fails `reset_missing`; `reset == nowMs` is past | A crossed limit with a past reset must not park indefinitely, and an indeterminate case must never be clear | 2026-11-29 |
| DEC-7 | Pin one committed fixture per live provider shape; require the fields the mapping reads and the envelope; tolerate extra undocumented fields; treat a missing or renamed read field as malformed; treat `unit`, `number`, `msg`, `granted_balance`, and `topped_up_balance` as documented and pinned but not gating | Pins the shape without making unrelated vendor fields break a healthy read; the read fields are the ones whose absence changes a verdict | 2026-11-29 |
| DEC-8 | Keep the change additive in contracts and configuration: no new mapping kind, provider, state record kind, transport, timer, cache, or state write; do not change the OpenAI mapping or the `provider quota` output shape | The ticket closes a normalization defect, not a surface expansion | 2026-11-29 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|-----------|--------|
| DeepSeek balance watch mapping | Updated to the live `is_available` + `balance_infos[]` shape, currency basis, sum fallback, and named refusal |
| Coding-plan watch mapping | Updated to the live `data.limits[]` shape, every-token evaluation, count evidence, past-reset rule, and shared malformed rule |
| Core provider quota normalization and evaluation | Reconciled at the contract and malformed-reset level; output shape unchanged |
| Core provider-profile watch contracts | Additive optional `currency` input, `observedFields`, and view `limits` |
| Provider-profile configuration catalog and validator | Additive optional `currency` key with grammar and exact-key allowlist |
| CLI `provider watch status` projection | Additive view members and per-limit human rendering |
| Provider-watch fixtures | Two live-shape provider fixtures replace the normalized projections; new malformed and past-reset fixtures |
| Behaviour, golden, structure, and legacy-decision-table tests | Deliberate expectation updates plus new live-shape, past-reset, unknown-shape, currency, and parity tests |
| Provider-profiles and configuration-layer feature pages | Phase-7 reconciliation of the Watching table, source summaries, and the new `currency` key |

## 17. ACCEPTANCE CRITERIA

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F1-1 | **Given** a committed DeepSeek fixture in the live shape with `is_available: true` and a resolved `total_balance` at or above the floor, **when** the `deepseek-balance` mapping normalizes it, **then** the status is `clear`, the snapshot mapping is `deepseek-balance`, and the source summary names the resolved amount, basis, and floor without a secret or raw body. | F-1, NFR-3 |
| AC-F1-2 | **Given** the live-shape fixture with a declared currency that matches exactly one `balance_infos[]` entry, **when** normalized, **then** the resolved balance is that entry's `total_balance`. | F-1, F-4 |
| AC-F1-3 | **Given** a declared currency that no `balance_infos[]` entry matches, **when** normalized, **then** the status is `failed` with `provider.quota.malformed` and a currency-absent failure class, never `clear` and never a silent sum. | F-4, F-5 |
| AC-F1-4 | **Given** no declared currency and two or more `balance_infos[]` entries, **when** normalized, **then** the resolved balance is the decimal sum of every `total_balance` and the source summary says it is a sum of the currencies. | F-4 |
| AC-F1-5 | **Given** two `balance_infos[]` entries whose `currency` equals the declared currency, **when** normalized, **then** the status is `failed` with `provider.quota.malformed` and a duplicate-currency class, never `clear` and never a first-match selection. | F-4, F-5 |
| AC-F2-1 | **Given** a committed Z.AI fixture in the live envelope with every token limit below the threshold, **when** the `coding-plan-windows` mapping normalizes it, **then** the status is `clear`, every limit (token and count) is present with its integer percentage and optional reset, and the source summary names the limit counts. | F-2 |
| AC-F2-2 | **Given** a live-shape response with a count limit at or above the threshold and every token limit below it, **when** normalized, **then** the status is `clear`, the count limit creates no park, and its percentage and reset are still evidenced. | F-2, F-3 |
| AC-F3-1 | **Given** one token limit at or above the threshold with `nextResetTime` strictly after `nowMs`, **when** normalized, **then** the status is `parked`, the condition is `quota-exhausted`, `expiresAtMs` equals that limit's reset, and `waitSeconds` equals `ceil((reset - nowMs) / 1000)`. | F-3, NFR-8 |
| AC-F3-2 | **Given** two token limits at or above the threshold with future resets, **when** normalized, **then** `expiresAtMs` equals the earlier of the two resets. | F-3 |
| AC-F3-3 | **Given** a crossed token limit whose reset is at or before `nowMs`, no crossed token limit with a future reset, and a valid reset on every crossed token limit, **when** normalized, **then** the status is `clear` and no park with a past expiry is produced. | F-3, NFR-8 |
| AC-F3-4 | **Given** crossed token limits where at least one has no valid reset and none has a future reset, **when** normalized, **then** the status is `failed` with `provider.quota.exceeded` and `provider.quota.reset_missing`, never `clear`. | F-3 |
| AC-F3-5 | **Given** crossed token limits where one reset is past and one is future, **when** normalized, **then** the park expiry is the future reset. | F-3 |
| AC-F4-1 | **Given** a watch target declaring `currency` as a value outside the 3-letter uppercase grammar, **when** configuration validation runs, **then** it refuses with a classified configuration error naming `watch.<name>.currency` and produces no partial target. | F-4, NFR-11 |
| AC-F4-2 | **Given** a watch target without `currency`, **when** configuration is validated and loaded, **then** it loads unchanged and the mapping receives no currency. | F-4, NFR-7 |
| AC-F5-1 | **Given** a JSON object response containing none of the documented fields for its mapping, **when** normalized, **then** the status is `failed`, the announcement code is `provider.quota.malformed`, the failure class is the unknown-shape class, the view source names `malformed`, `observedFields` is the empty bounded list, the watch condition is `provider-outage`, and the result is never `clear`. | F-5, NFR-5 |
| AC-F5-2 | **Given** a partial or mistyped shape where some documented fields are present and a required read field is missing or has the wrong type, **when** normalized, **then** the failure is malformed and `observedFields` lists exactly the documented field paths that were present, sorted, with no values. | F-5, NFR-5 |
| AC-F5-3 | **Given** a documented shape with extra undocumented fields, **when** normalized, **then** the extra fields are ignored and the documented verdict is unchanged. | F-5 |
| AC-F5-4 | **Given** a documented field renamed (the documented name absent, a new name present), **when** normalized, **then** the result is the malformed unknown-shape failure, never `clear`. | F-5 |
| AC-F6-1 | **Given** a DeepSeek response with `is_available: false`, **when** normalized, **then** the status is `failed`, the identity is `provider.quota.exceeded`, the condition is `quota-exhausted` and not `provider-outage`, the announcement is `provider.quota.reset_missing`, and the failure class names the account-unavailable top-up refusal. | F-6 |
| AC-F6-2 | **Given** `is_available` absent or not boolean, **when** normalized, **then** the result is the malformed unknown-shape failure, never the refusal and never `clear`. | F-6, F-5 |
| AC-F7-1 | **Given** a successful coding-plan normalization, **when** `provider watch status` renders the view, **then** the human output prints every limit's type, percentage, and reset (or `none`), and the machine view carries the same limits. | F-7 |
| AC-F7-2 | **Given** a malformed unknown shape, **when** `provider watch status` renders the view, **then** the human output names the malformed class and the met fields, and the machine view carries `observedFields`. | F-5, F-7 |
| AC-F8-1 | **Given** the same live Z.AI fixture, threshold, and `nowMs`, **when** both the coding-plan watch mapping and the `provider quota` evaluation run, **then** both agree on the token verdict and the park expiry, and the watch snapshot additionally carries the count limit as evidence. | F-8 |
| AC-F8-2 | **Given** the shared fixtures whose crossed token limits are all past on one and mixed past/absent on the other, **when** both the coding-plan watch mapping and the `provider quota` evaluation run, **then** both return `clear` for the all-past fixture and both return `reset_missing` for the mixed fixture. | F-8, F-3 |
| AC-F8-3 | **Given** a Z.AI envelope limit whose `nextResetTime` is present, non-null, and not a finite number, **when** either the coding-plan watch mapping or the `provider quota` normalization evaluates it, **then** both return `provider.quota.malformed` and neither parks nor reports `provider.quota.reset_missing`. | F-8, DEC-4 |
| AC-F9-1 | **Given** the change's committed fixtures, **when** the contract tests run, **then** one DeepSeek fixture and one Z.AI fixture pin the exact documented keys and types of each live shape, with neutral values. | F-9 |
| AC-F9-2 | **Given** the manual live check is recorded on the pull request, **when** the change is presented for review, **then** the record states either (a) both `ZAI_API_KEY` and `DEEPSEEK_API_KEY` resolved and both declared targets reported `clear` with evidence, with the command, exit code, and the two conditions and no account figures, or (b) the non-execution, the command, and the reason a credential did not resolve; a simulated `clear` never appears. | F-9, NFR-12 |
| AC-F9-3 | **Given** the automated suite, **when** it exercises the mappings, **then** it performs zero live network calls, zero live credential reads, and zero real sleeps, using only committed fixtures and injected `nowMs`. | F-9, NFR-1, NFR-2 |

**Ticket acceptance trace:**

| Ticket acceptance criterion | Spec acceptance criteria |
|---|---|
| 1. A fixture per provider yields `clear` with evidence under the threshold | AC-F1-1, AC-F2-1 |
| 2. One crossed token limit parks until its reset; two park until the earlier | AC-F3-1, AC-F3-2 |
| 3. `is_available: false` yields the named refusal | AC-F6-1 |
| 4. A response with none of the documented fields is `malformed`, never `clear` | AC-F5-1, AC-F5-2 |
| 5. A credentialed host reports `clear` with evidence for both providers, recorded on the PR without account figures | AC-F9-2 |

**Design settlement trace:**

| Settlement | Decision | Acceptance |
|---|---|---|
| 1. Where the declared currency lives | DEC-1 | AC-F1-2, AC-F1-3, AC-F1-4, AC-F1-5, AC-F4-1, AC-F4-2 |
| 2. Unknown-shape met-field evidence | DEC-2 | AC-F5-1 to AC-F5-4, AC-F7-2 |
| 3. `is_available: false` named refusal | DEC-3 | AC-F6-1, AC-F6-2 |
| 4. Two Z.AI normalizers | DEC-4 | AC-F8-1, AC-F8-2, AC-F8-3 |
| 5. Per-limit status visibility | DEC-5 | AC-F7-1 |
| 6. Past-reset semantics | DEC-6 | AC-F3-3, AC-F3-4, AC-F3-5, AC-F8-2 |

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- One pull request against `main-tools`, carrying the additive contracts, the two mappings, the configuration key, the view projection, the replaced fixtures, the updated golden/structure expectations, and a changeset because the change touches the typed workspace.
- Delivery order: contracts and configuration key first, then the two pure mappings and the shared malformed rule, then the view projection and human rendering, then fixtures and deliberate golden/inventory updates, then the cross-path parity test, then the phase-7 documentation reconciliation.
- The manual live check (AC-F9-2) is recorded on the pull request before merge when a host with both credentials is available. On this delivery host both credentials are unset, so the pull request records the exact command, the non-execution, and the reason; it must not claim a pass and must not paste synthetic output.
- No feature flag, no state migration, no backfill, and no operator action are required for a host that declares no `currency`. An operator who wants a per-currency basis may add `currency` to a watch target after the change lands.
- The changeset declares the additive surface. The pull request description names the two replaced fixture shapes and the intentional behavior change from `provider-outage` to truthful conditions.
- Quality-gate evidence is captured with `TMPDIR=$PWD/tmp/tmpdir`, the workspace's approved temporary root, so build and test scratch never leaves the lane.

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

None. No persisted record, schema identifier, or stored document changes. The old provider fixtures and golden outputs are development artifacts and are replaced or updated deliberately in the same change; they are not migrated at runtime. There is no seed data and no backfill.

## 20. PRIVACY / COMPLIANCE REVIEW

- Balance amounts and quota percentages are account data. They stay in process memory for the duration of a read and are surfaced only to the local operator through `provider watch status`; the watch path persists nothing.
- The manual live check records conditions and the presence of evidence only. It records no balance, no percentage, no quota figure, no account identifier, no endpoint response body, and no credential value.
- `observedFields` contains documented field-path names only, never vendor values; a malicious key name cannot enter because the allowlist filters the names.
- No personal data is introduced. No telemetry leaves the host. No new third-party processor, consent, or retention obligation is created.

## 21. SECURITY REVIEW HIGHLIGHTS

- **Secret boundary unchanged.** Authorization still resolves only through the credential port; material is handed once to the quota transport and is never cached, logged, persisted, or returned. No new secret-read allowlist entry or ambient environment read is added.
- **Evidence is structural, not raw.** Snapshots, sources, views, observed fields, and goldens carry only normalized values and documented field names. No raw body, header, or credential value is retained.
- **Unknown-shape evidence is allowlisted and bounded.** Only documented field-path names from the mapping's own allowlist can appear; arbitrary vendor keys and every value are excluded, and the array is capped.
- **Endpoint policy unchanged.** Both endpoints remain HTTPS without userinfo under the delivered validation; redirects are not followed with credentials; one bounded GET per target.
- **No new attack surface.** No new mapping kind, provider, transport, command, state record, or file write is introduced.
- **Failure classes are fixed tokens.** A vendor cannot inject text into the condition; free text is limited to the bounded allowlisted observed-field names.

## 22. MAINTENANCE & OPERATIONS IMPACT

- The recurring maintenance risk is vendor shape drift. Per-provider fixtures are the tripwire: a contract test fails when the pinned documented keys or types change, forcing a deliberate fixture and normalizer update instead of a silent live failure.
- An operator who sees `provider-outage` with the unknown-shape class now has the observed fields to distinguish a vendor rename from an empty or unauthorized body.
- The cross-path parity test keeps the two Z.AI readers from drifting again. A future consolidation of their implementation is allowed but not required.
- The `currency` key is optional and documented. An operator with a mixed-currency account should declare the currency they fund the floor against; otherwise the sum basis is shown in the source summary.
- **Phase 7 five-page reconciliation:** `doc/spec/features/feature-provider-profiles.md` must update its opening summary sentence (the "coding-plan subscription windows (weekly and rolling)" and "the DeepSeek balance (compared to a configured floor)" clauses), the Configuration Model watch-target key enumeration (which gains the optional `currency`), the Watching table (both the DeepSeek "numeric balance" row and the coding-plan row), the source-summary description, and the `provider watch status` view member list (the additive `limits` and `observedFields` members). `doc/spec/features/feature-config-layer.md` must update the watch-target key list with the additive `currency` key, its 3-letter uppercase grammar, the `watch.<name>.currency` refusal, and the sum-versus-declared trade-off. `doc/spec/features/feature-provider-engine.md` must add a present non-null non-numeric `nextResetTime` to its malformed-response list and state in its quota-evaluation rule that `provider.quota.reset_missing` applies to an absent or `null` reset only, while a present non-numeric reset is `provider.quota.malformed` on both paths; its live Z.AI shape remains the canonical description and is linked, not duplicated. `doc/guides/provider-conditions-and-parks.md` must narrow `provider.quota.reset_missing` to an absent or `null` reset and state that a present non-numeric reset is `provider.quota.malformed` on both paths, and record that both DeepSeek top-up refusals (`is_available: false` and below-floor) reuse `provider.quota.reset_missing` under `provider.quota.exceeded`/`quota-exhausted`, never an outage and never a new code. `doc/planning/oss-tooling/milestones/m1/commands/provider.md` must carry the additive `limits` and `observedFields` in the `provider watch status` view enumeration, the malformed source, the per-limit human line, and examples reflecting the delivered source summaries.
- No runbook, alert, or on-call change is required because the surface is a read-only local status command.

## 23. GLOSSARY

| Term | Definition |
|------|------------|
| Watch target | A declared `provider.profiles.watch.<name>` entry binding a provider name to a mapping kind, HTTPS endpoint, credential reference, and optional floor, threshold, currency, and freshness bound |
| Mapping | A pure function from one vendor body to a secret-free snapshot and a clear, parked, or failed verdict |
| Snapshot | The normalized `{ mapping, limits, sourceSummary }` value; no raw body and no secret |
| Limit | A normalized `{ type, percentage, resetEpochMs? }` entry |
| Token limit | A `TOKENS_LIMIT` entry; the only limit kind that participates in exhaustion |
| Count limit | A `TIME_LIMIT` entry; carried as evidence and never parks |
| Reset | The limit's `nextResetTime` in epoch milliseconds, when present |
| Park | A non-clear verdict with an absolute future expiry and a wait in seconds |
| Past reset | A reset at or before `nowMs`; it cannot create a park |
| Declared currency | The optional watch-target `currency` used to select one `balance_infos[]` entry |
| Sum basis | The fallback when no currency is declared: the decimal sum of every `total_balance` |
| Malformed | A failed normalization with the `provider.quota.malformed` announcement; the watch condition is `provider-outage` |
| Unknown shape | A malformed response whose documented read fields or envelope are absent or mistyped; reported with `observedFields` |
| Account-unavailable refusal | The `provider.quota.exceeded` / `quota-exhausted` refusal used when DeepSeek reports `is_available: false` |
| Hermetic | Zero live network, zero live credential read, zero real sleep; fixtures and injected seams only |
| Additive | A new optional member or key that removes, renames, or retypes nothing and leaves existing consumers valid |

## 24. APPENDICES

### Appendix A: Documented field allowlists

| Mapping | Documented field paths (also the `observedFields` allowlist) | Read (gating) fields |
|---|---|---|
| `deepseek-balance` | `is_available`, `balance_infos`, `balance_infos[].currency`, `balance_infos[].total_balance`, `balance_infos[].granted_balance`, `balance_infos[].topped_up_balance` | `is_available`, `balance_infos`, `balance_infos[].currency`, `balance_infos[].total_balance` |
| `coding-plan-windows` | `code`, `msg`, `success`, `data`, `data.limits`, `data.limits[].type`, `data.limits[].unit`, `data.limits[].number`, `data.limits[].percentage`, `data.limits[].nextResetTime` | `code`, `success`, `data.limits`, `data.limits[].type`, `data.limits[].percentage`, `data.limits[].nextResetTime` |

`observedFields` names only documented paths that were present. It never includes an arbitrary vendor key and never includes a value. It is present on the unknown-shape class and may be empty. Counting is one entry per documented path name: an array-element path counts once if any element carries it, regardless of element count, and an intermediate path such as `data` counts when the object is present.

### Appendix B: Past-reset truth table

Let `nowMs` be the injected instant, `crossed` the set of `TOKENS_LIMIT` entries at or above threshold, and `future` the subset of `crossed` with a reset strictly after `nowMs`.

| Crossed set | Future resets | Every crossed limit has a valid reset | Verdict | Expiry |
|---|---|---|---|---|
| empty | n/a | n/a | clear | none |
| non-empty | at least one | n/a | parked at the earliest future reset | that reset |
| non-empty | none | yes (all resets at or before `nowMs`) | clear | none |
| non-empty | none | no (at least one absent or non-finite) | failed `provider.quota.exceeded` / `provider.quota.reset_missing` | none |

A reset exactly equal to `nowMs` is treated as past, not future.

### Appendix C: Neutral fixture sketches

These sketches are illustrative of the documented shape, not account data.

```
DeepSeek:
{ "is_available": true,
  "balance_infos": [
    { "currency": "USD", "total_balance": "12.50", "granted_balance": "0.00", "topped_up_balance": "12.50" }
  ] }

Z.AI:
{ "code": 200, "msg": "ok", "success": true,
  "data": { "limits": [
    { "type": "TIME_LIMIT", "unit": "requests", "number": 100, "percentage": 0, "nextResetTime": 1700003600000 },
    { "type": "TOKENS_LIMIT", "unit": "tokens", "number": 100000, "percentage": 61, "nextResetTime": 1700003600000 },
    { "type": "TOKENS_LIMIT", "unit": "tokens", "number": 1000000, "percentage": 12, "nextResetTime": 1700000600000 }
  ] } }
```

### Appendix D: Documents read to author this specification

- The change specification template and the provider-profiles, provider-engine, and configuration-layer feature pages.
- The delivered watch mapping family, the delivered core quota normalization and evaluation, the provider-profile watch contracts, the watch-status reader and CLI projection, the watch-target catalog and validator, and the affected tests and fixtures named in the ticket.
- The GH-419 intake notes, including the milestone, the observed live shapes, and the verification boundary.

### Appendix E — Definition of Done

The change is done when every bullet below is true and evidenced; each bullet names the acceptance criteria, NFRs, or test cases that prove it.

1. Both live watch mappings normalize their documented responses: DeepSeek `is_available` + `balance_infos[]` (declared-currency exact match or sum fallback; `is_available: false` is the account-unavailable top-up refusal, never an outage), and Z.AI `code === 200` / `success: true` + `data.limits[]` (every `TOKENS_LIMIT` evaluated at the threshold; `TIME_LIMIT` carried as evidence and never parking). [AC-F1-1..AC-F1-5, AC-F2-1, AC-F2-2, AC-F6-1, AC-F6-2]
2. No parked result carries `expiresAtMs <= nowMs`; a reset equal to `nowMs` is past; an all-past crossed set with valid resets clears; a mixed past/absent crossed set fails `provider.quota.exceeded` with `provider.quota.reset_missing`. [AC-F3-1..AC-F3-5, NFR-8, Appendix B]
3. An unknown or renamed shape is always `failed` with `provider.quota.malformed` and a sorted, allowlisted, bounded `observedFields` list (names only), never `clear`; both documented shapes are pinned by contract fixtures. [AC-F5-1..AC-F5-4, AC-F9-1, NFR-5]
4. The watch coding-plan mapping and the `provider quota` path agree on token verdict and park expiry over the same fixtures at the same threshold and instant; a present non-null non-numeric `nextResetTime` is `provider.quota.malformed` on both paths, with the two delivered re-pinned expectations corrected deliberately and no assertion weakened. [AC-F8-1..AC-F8-3, RSK-10]
5. `provider watch status` carries the additive `limits` and `observedFields` machine members; human output prints per limit the type, percentage, and reset (or `none`) and, for a malformed read, the malformed class and the met fields; the goldens are updated deliberately and only for the declared additive members. [AC-F7-1, AC-F7-2, TC-WVIEW-004]
6. A watch-target `currency` outside the 3-letter uppercase grammar is refused naming `watch.<name>.currency` with no partial target; a configuration without `currency` validates and loads unchanged and sums across currencies. [AC-F4-1, AC-F4-2, NFR-11]
7. The closed sets are unchanged: three mapping kinds, six watch conditions, no new announcement code, provider error identity, state record kind, transport, timer, cache, or state write; the `provider quota` output shape and CLI surface are unchanged; the watch read accepts no store and issues at most one GET per target. [NFR-6, NFR-7, NFR-10, DEC-8]
8. The suite is hermetic: zero live network calls, zero live credential reads, zero real sleeps, injected `nowMs` only, and no credential value, raw body, or account figure in any snapshot, source, view, observed field, or golden. [AC-F9-3, NFR-1..NFR-4]
9. The lockstep changeset naming the five fixed-group packages at `minor` landed before the first gate run; no `package.json` version and no lockfile is hand-edited. [TC-WGATE-001]
10. `TMPDIR=$PWD/tmp/tmpdir pnpm check` passes with every suite executed, and the supplementary PM-run commit-range gate reports `PASS` or `SKIP`; an unresolved `ERROR` is never recorded as a pass. [§18, quality gates]
11. Phase 7 reconciles five pages: `feature-provider-profiles.md` (opening summary clauses, Configuration Model watch-target key enumeration, Watching table rows, source summaries, and the view member list with `limits` and `observedFields`), `feature-config-layer.md` (the `currency` key, its 3-letter uppercase grammar, the `watch.<name>.currency` refusal, and the sum-versus-declared trade-off), `feature-provider-engine.md` (add a present non-null non-numeric `nextResetTime` to the malformed-response list and narrow `provider.quota.reset_missing` to an absent or `null` reset; a present non-numeric reset is `provider.quota.malformed` on both paths), `doc/guides/provider-conditions-and-parks.md` (narrow `provider.quota.reset_missing` to an absent or `null` reset; a present non-numeric reset is `provider.quota.malformed` on both paths; both DeepSeek top-up refusals reuse `provider.quota.reset_missing` under `provider.quota.exceeded`/`quota-exhausted`, never an outage and never a new code), and `doc/planning/oss-tooling/milestones/m1/commands/provider.md` (the additive `limits` and `observedFields` view members, the malformed source, the per-limit human line, and examples reflecting the delivered source summaries), with the live Z.AI shape linked, not duplicated. [§22]
12. The pull request records the manual live check honestly: on a host where both credentials resolve and both accounts are clear, `provider watch status` reports both targets `clear` with evidence and no account figures; on this lane (both keys unset) it records the non-execution, the command, and the reason, and never a simulated `clear`. [AC-F9-2, NFR-12, RSK-3]
13. Every ticket acceptance criterion is satisfied: a fixture per provider yields `clear` with evidence under threshold; one crossed token limit parks until its reset and two until the earlier; `is_available: false` yields the named refusal; a response with none of the documented fields is `malformed`, never `clear`; and ticket AC-5 is met or honestly recorded as the conditional manual check of bullet 12. [Ticket ACs 1-5]

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-11-29 | `@spec-writer` | Initial specification for GH-419; settles the currency declaration, unknown-shape evidence, account-unavailable refusal, shared-endpoint reconciliation, per-limit status evidence, and past-reset rule |
| 1.1 | 2026-11-29 | `@spec-writer` | Corrections after the test-plan review reopened the specification: add AC-F1-5 (duplicate declared currency) and AC-F8-3 (core `provider quota` malformed-reset classification), record the re-pinned delivered expectations and RSK-10, correct the inventory-pin statement, tighten NFR-5 to defensive maxima enforced by one pure bounding helper, state the `observedFields` counting rule, and carry 28 acceptance criteria |
| 1.2 | 2026-11-29 | `@spec-writer` | Add Appendix E — Definition of Done (the DoR `dod_defined` facet); no scope, acceptance criterion, decision, or ticket-mapping change |
| 1.3 | 2026-11-29 | `@spec-writer` | DoR iteration 1 remediation: add `feature-provider-engine.md` to the phase-7 reconciliation set for the mistyped-reset malformed classification and the narrowed `reset_missing` rule; name the profiles page's opening summary and watch-target key list; qualify AC-F5-1 to a JSON object response; recast AC-F8-2 and AC-F9-2 as single Given/When/Then predicates; no scope, decision, or AC-count change |
| 1.4 | 2026-11-29 | `@spec-writer` | Review iteration 1 alignment (F-1, F-3): the phase-7 documentation set is the delivered five pages, adding the conditions-and-parks guide and the M1 provider command reference; §7.1, §22 and Appendix E bullet 11 aligned. No scope, acceptance criterion, decision, or ticket-mapping change |

---

## AUTHORING GUIDELINES

This specification was authored from the GH-419 ticket body, which states the observed live shapes, five required behaviours, five acceptance criteria, and the verification boundary; from the GH-419 intake notes, which fix the milestone `M4: Jaiship-native delivery`, name the two design encodings left open, and record that no owner question is required; and from the delivered code and tests named in the ticket, which corroborate the live Z.AI shape on the `provider quota` path and confirm that no code reads `balance_infos` or `is_available`.

The two encodings the intake left to the specification are settled here rather than deferred: the DeepSeek currency is declared as an additive optional watch-target key (DEC-1), and an unknown shape reports documented met-field names through an additive optional array while the condition stays inside the closed six-value set (DEC-2). The account-unavailable refusal reuses the delivered exhaustion identity with a distinct failure class (DEC-3), so no guarded set changes and no decision record is required by this specification. If a reviewer later prefers a distinct `malformed` watch condition or a distinct `account-unavailable` error identity, that is a guarded-set change and requires a decision record and error-table synchronization before implementation.

No implementation steps, file paths, commit instructions, or code-level tasks are included. The document states contracts, behavior, evidence, and acceptance only, so the test plan and delivery plan can be derived deterministically.

## VALIDATION CHECKLIST

- [x] `change.ref` matches the provided `workItemRef` (`GH-419`)
- [x] `owners` has at least one entry
- [x] `status` is "Proposed"
- [x] `change.milestone` is the tracker milestone title verbatim and equals the pm-notes value (`M4: Jaiship-native delivery`)
- [x] All sections present in order (1-25 plus guidelines and checklist)
- [x] ID prefixes consistent and unique (`F-`, `AC-`, `NFR-`, `RSK-`, `DEC-`, `DM-`)
- [x] Acceptance criteria reference at least one `F-` or `NFR-` ID and use Given/When/Then
- [x] 28 acceptance criteria total; every one except the manual live check (AC-F9-2) is executable against committed fixtures
- [x] NFRs include measurable values
- [x] Risks include Impact and Probability, a mitigation, and a residual risk
- [x] No implementation details (no file-level code paths, no step-by-step tasks, no commit instructions)
- [x] No content duplicated from linked docs; the phase-7 reconciliation targets are named
- [x] Front matter validates per the front-matter rules
- [x] The manual live-check evidence requirement is defined, including the honest outcome when credentials are absent
