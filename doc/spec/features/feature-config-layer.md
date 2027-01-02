---
ados_distribution: internal
id: SPEC-CONFIG-LAYER
status: Current
created: 2026-10-30
last_updated: 2026-12-30
owners: ["engineering"]
service: delivery-os
summary: "The implemented seven-layer configuration system: ordered defaults, platform and repository sources, environment and CLI facts, a trusted draft-07 partial/final schema, the typed provider catalog branch with dynamic-name record maps (including the central `provider.peakDefaults` catalog and the spend-ceiling budgets branch), profile `peakPolicy` effective resolution and shipped overridable defaults, declarable credential source keys over the closed four-style vocabulary (literal, environment-prefixed, command, harness-store) with load-time slot-grammar validation and the declarable tracker credential reference (github.credential, shipped default literal GITHUB_TOKEN), the 169-key ordinary catalog with the typed jira branch after `github` (`jira.credential.sourceKey` shipped default literal `JIRA_TOKEN` and the startup-validated per-issue-key-prefix `jira.workflows` workflow-mapping record), per-repository provider policy over the five layers that can declare a provider value, the typed commit branch with the phase-commit disable key, the typed merge branch (freshness bound, held-landing budget, declared gate set, deploy expectations), the typed verify branch (the declared suite-to-job map, the two declared gate tiers, the evidence-path list, the preflight concurrency cap and the quality-gates millisecond bound), the typed metrics branch (the burn-rate threshold declaration), the typed surface-map branch (the per-flag pattern lists, the protected list, and the coverage threshold), the typed message branch (the message-template override document and the tracker prefix set the single-change-ref rule reads), the typed harness branch (selected kind, declared integration mode with its origin, the optional declared supported-version window with its shipped default and origin, execution kind, store locations reconciled with the harness data directory and its store override, deny-by-default environment allowlist with the variable-only optional and record-only markers and their mutual-exclusion refusal), the typed lane branch (liveness interval, restart budget, the lane worktree root, the disable-worktrees and disable-peak-pausing exceptions, the per-repository lane cap that decides admission only for a claim composed without a live-scope reader, the declared budget floor and paid balance, the sync CI bound, the resume-start bound, and the fresh-lane provisioning bound), the typed queue branch (lease TTL and per-condition-type park recheck), the typed daemon branch (eleven cadence, transport, and socket keys), the typed coordinator branch (six supervision policy keys), and the typed poll branch (per-platform base, maximum, and minimum spacing), the typed archive branch (archive.enabled and archive.sign booleans with defaults true and false), the typed compaction branch (enabled, number soft-limit-tokens, boundary flags, and role/profile/model override maps with a scope-selecting fail-closed resolver), the typed resources branch (opt-in resource accounting `enabled`, `sampleIntervalMs`, `retentionDays`, `maxBytes`), the additive host-only credential branches (`credentials`, `bindings` and `integrations` with the additive union `audience` field, every-layer placement refusal by dotted field with a host-layer message, four-style profile validation with audience, target and origin rules, and host-binding to product-request to default selection), the typed `lockClasses` branch (`delivery.lock-classes.v1`) carrying the per-repository path lock-class table, source restrictions, reset and warning semantics, real origin evidence, the config inspection command in human and machine modes, the per-layer prior-identity read fallback for the two repository-owned layers, and nine classified config errors; the optional per-product data-only `integrations` block in the product declaration document (distinct from the unchanged 169-key catalog `integrations.<kind>` branch, credential role only, strict unknown-key refusal) and the host-layer pinned membership revision `delivery.products.memberships.v1`."
links:
  related_changes: ["GH-173", "GH-181", "GH-182", "GH-175", "GH-176", "GH-227", "GH-224", "GH-225", "GH-251", "GH-233", "GH-234", "GH-235", "GH-237", "GH-238", "GH-241", "GH-277", "GH-280", "GH-286", "GH-288", "GH-300", "GH-320", "GH-299", "GH-335", "GH-347", "GH-348", "GH-350", "GH-365", "GH-394", "GH-404", "GH-412", "GH-413", "GH-419", "GH-422", "GH-426", "GH-464", "GH-436", "GH-427", "GH-437", "GH-472", "GH-480", "GH-482", "GH-520", "GH-521", "GH-528", "GH-529", "GH-532", "GH-541", "GH-568", "GH-571", "GH-614", "GH-582", "GH-596", "GH-565", "GH-336", "GH-593", "GH-669", "GH-660", "GH-567", "GH-555", "GH-566", "GH-664", "GH-420", "GH-396", "GH-417", "GH-439", "GH-721", "GH-340", "GH-421", "GH-468"]
  related_decisions: ["ADR-0003", "ADR-0008", "TDR-0003", "TDR-0021", "TDR-0042", "TDR-0050", "TDR-0051", "PDR-0006", "TDR-0056", "TDR-0057", "TDR-0059", "TDR-0082", "TDR-0089", "TDR-0091", "TDR-0094", "TDR-0097", "TDR-0099", "TDR-0098", "TDR-0100", "TDR-0101", "TDR-0103", "TDR-0105"]
---

# Feature: Configuration Layer and Inspection

## Overview

Configuration resolves from seven ordered layers into one validated, traceable tree. Resolution is pure in `@delivery-os/core`; acquisition of files, platform locations, repository roots, environment facts and legacy names lives behind the existing adapters and the runtime-aware CLI edge. The production ordinary catalog declares the typed `provider`, `commit`, `merge`, `landing`, `harness`, `github`, `jira`, `verify`, `commandPolicy`, `metrics`, `message`, `surfaceMap`, `lockClasses`, `lane`, `queue`, `daemon`, `coordinator`, `poll`, `archive`, and `compaction` branches, plus the typed `resources` branch after `compaction` and the additive `credentials`, `bindings` and `integrations` branches after `resources`; `jira` sits immediately after `github`, `lockClasses` sits after `surfaceMap` carrying the per-repository path lock-class table (`delivery.lock-classes.v1`), and unrelated configuration resolves to `{}` until a consumer declares typed settings.

Every source is validated before it is merged, every effective value can report where it came from, and inspection through the `config` command uses the same serialization and redaction boundary as every other command. Configuration cannot rename the frozen brand identity, supply a credential from a repository file, or silently interpolate environment values into files.

The authoritative selection is [ADR-0003](../../decisions/ADR-0003-oss-monorepo-structure.md) DEC-4. [TDR-0003](../../decisions/TDR-0003-config-parser-schema-and-acquisition.md) records the YAML, schema, bootstrap and acquisition mechanics as a Proposed decision pending owner review; its machine approval flags are not human compatibility acceptance.

## Business Context

### Problem Statement

- **Problem:** Without one ordered and validated configuration model, operators and agents cannot explain which value wins, repository files can silently supply secrets, CI can read workstation settings, and configuration failures become unclassified crashes.
- **Affected Users:** Operators configuring a local installation, CI maintainers, command authors, and later consumers that need typed settings.
- **Business Impact:** Configuration is the input boundary for later credentials, providers and state. A weak boundary propagates unsafe defaults; a checked boundary keeps later consumers small and predictable.

### Goals

- Provide deterministic precedence across defaults, machine files, repository files, environment and explicit CLI flags.
- Validate every supplied layer and the final tree against one trusted schema before returning a snapshot.
- Preserve real source positions and ordered loaded/skipped evidence.
- Keep repository files from supplying secrets or machine paths and keep CI from reading ambient workstation configuration.
- Expose basic, debug and key lookup in human and machine modes through one redacted output path.
- Keep credential resolution, sidecar transport and remote mediation outside this feature.

## User Experience & Functionality

### Seven layers

| Priority | Layer | Source |
|---:|---|---|
| 1 | Defaults | Typed catalog declarations and the shipped defaults-position manifest |
| 2 | System | Linux ordered `XDG_CONFIG_DIRS` (default `/etc/xdg`), macOS `/Library/Application Support`, Windows `%PROGRAMDATA%` |
| 3 | User-global | Linux `XDG_CONFIG_HOME` or `~/.config`, macOS `~/Library/Application Support`, Windows `%APPDATA%` |
| 4 | Repository-committed | `<repo>/<configDirectoryName>/config.yaml`, or the selected file |
| 5 | Repository-local | `<repo>/<configDirectoryName>/config.local.yaml` |
| 6 | Environment | Catalog-declared names built from `<environmentPrefix>` and dotted paths |
| 7 | CLI | Catalog-declared flag mappings |

`<configDirectoryName>` and `<environmentPrefix>` are brand-derived parameters supplied by the frozen `BrandIdentity`; no product name is committed in this document. A selected file (`--config <path>`, then `<environmentPrefix>CONFIG`, then a recognized legacy selector) occupies the repository-committed slot. It is not an eighth layer. The selected file's actual path and positions are reported.

### Host credential layer

A separate host file `<hostStateRoot>/credentials/config.yaml` carries `credentials.<integration>.profiles.<role>` and `bindings.<productKey>.<integration>`. It is not an eighth config layer, and there is no project-local credential layer. Layer placement is enforced for every configuration layer by the pure placement validator and the adapters config source: the host file accepts only `credentials` and `bindings`; the repository-committed manifest (or the selected file) accepts `integrations.<kind>.host`, `integrations.<kind>.credential` and the legacy `provider.credentials`, `github.credential` and `jira.credential` references; system, user-global, repository-local, environment and CLI layers refuse every supported or legacy credential branch with `config.value.invalid` naming the dotted field and carrying a message that names `<hostStateRoot>/credentials/config.yaml`. Under `CI=true` repository-local is reported `ci-disabled` and is never read.

The product declaration document (`<configDirectoryName>/products.local.yaml` live, legacy `projects.yaml` read) carries two things that are not members of this seven-layer stack: the optional per-product `integrations` block and the operator-local membership declaration. The per-product `integrations` block declares tracker composition per product — `jira` (`site`, `projects[]`, optional `credential`), `github` and `gitlab` (`host`, `owner`, `repos[]`, optional `credential`) — and is data only: `credential` is a host credential-profile role string (omitted selects the worker `default` role), never a source key or secret material, and no host trust or approval field is accepted. Unknown integration kinds and unknown fields are refused by dotted field as `projects.config-invalid`; composition is per product, never per member, and leaves legacy member `trackerKind`, absent blocks and the `products` list wire fields unchanged. A differing duplicate coordinate or role between a product's `integrations` block and the legacy repository-committed `integrations.<kind>` branch is refused as typed `tracker.ambiguous` ambiguity naming the conflicting field. The catalog `integrations.<kind>` branch (`host` required, optional `credential` role) stays accepted unchanged and adds no catalog key: the ordinary production catalog stays at 169 configuration keys.

The host-layer pinned membership revision lives in a separate host document `<hostStateRoot>/product-memberships.yaml` (schema `delivery.products.memberships.v1`), not in any configuration layer and outside the state store. It is never read from the repository-committed manifest, the host credentials file still accepts only `credentials` and `bindings` and refuses `integrations`, and a committed manifest can never approve a host; resolution uses only a pinned authorized snapshot whose revision digest matches the product declaration. See [Project Groups](feature-project-groups.md) and [Repositories and the Host Overview](feature-projects.md).

Profiles use the shared four-style source-key vocabulary (`literal`, `environment-prefixed`, `command`, `harness-store`) and its validator. `audience` is `"*"` or a non-empty list of declared product keys; it defaults implicitly to `"*"` only for role `default` and every non-default role requires an explicit audience. `targets` is an optional non-empty host list defaulting to `github.com` for `github`, `gitlab.com` for `gitlab` and none for Jira, so a Jira environment-family profile requires an explicit target host; environment-family resolution checks the integration coordinate host on every use and refuses a changed host. A command profile may not declare `--hostname` or `--hostname=...`; its host slot is binding-supplied from `integrations.<kind>.host`.

Selection checks the host binding `bindings.<productKey>.<integration>`, then the product request `integrations.<kind>.credential`, then role `default`, audience-checking every candidate and reporting provenance `binding=host|request|default`. A host binding is the audience for that profile and product pair, wins over the request and never widens the profile for other products; the product request remains audience-checked. An unset default profile or a binding naming an absent role refuses `profile-missing` naming the role or `default` and never falls back; duplicate `(productKey, integration)` bindings refuse ambiguous by key; a clone with no declared product resolves no binding and may use only the default profile. Declared product keys used as binding or audience keys are validated at first use with `DECLARED_PRODUCT_KEY_PATTERN` and `isDeclaredProductKey`; duplicate keys across products refuse naming the key and both products and the clone identity is never a credential key. Origins render `layer=host file=<path> line=<n>`, `layer=repository-committed file=<path> line=<n>`, or `layer=defaults` with no file or line.

### Prior-identity fallback

When the invoking identity declares a prior identity (the `jaiship` bin declares the pre-freeze working name; the compatibility alias declares none), the two repository-owned layers consider the prior identity's file as a second candidate:

| Layer | Candidate order | Both present | Explicit selection |
|---|---|---|---|
| Repository-committed | current `<repo>/<configDirectoryName>/config.yaml` → prior `<repo>/<priorConfigDirectoryName>/config.yaml` → delivered `missing` skip | current file read; the prior file is not read and emits no notice | the selected file occupies the slot; no layer falls back |
| Repository-local | current `<repo>/<configDirectoryName>/config.local.yaml` → prior `<repo>/<priorConfigDirectoryName>/config.local.yaml` → delivered `missing` skip | current file read; the prior file is not read and emits no notice | `selected-config` skip, no fallback |

The current file wins whenever it exists and the prior file is then not read — never opened and never reported, because a presence-only skip is silent. The prior file is read (as that same layer, with its real path recorded as the loaded file **and as the origin of every value it supplies**) only when the current file is absent. Machine-global layers never fall back, because the transitional claim is about artifacts the tool created in a workspace. The fallback is strictly read-only — no write, copy, move, or deletion ever targets the prior directory — and is **not** a configuration warning, so `--strict` is unchanged and a prior read cannot become `config.warning.strict`. Skips, error codes, and warning kinds are unchanged.

The fallback is exercised by the delivered **composition-time acquisition**: the production composition resolves the daemon and lane settings over one read-only repository-configuration acquisition before any handler runs, so every composed invocation performs it and `status --json` exercises the prior read without the change adding an acquisition to any command. A prior read reports itself once per source kind per composed program through the prior-identity fallback notice (`prior-identity-fallback`, the read reason `config-read`) on stderr in every mode including `--json`, never in a payload and with no exit-code change; a current-wins selection emits no configuration line. The notice register is exactly `config-read`, `state-read` and `override-read`, and a presence-only skip is silent. The notice survives a composition that then fails: the composition hands each notice line it already produced to the entrypoint's containment outcome, so an invalid working-name override that still reads the prior file emits its `config-read` line before `fallback.internal` answers at exit `2`, with the delivered summary and a clean payload. The operator-facing description is the [Local Install and Prior-Identity Transition](../../guides/local-install.md) guide.

### Discovery and CI controls

- Discovery starts at the current directory and stops at the first git root; linked-worktree `.git` files are supported. It never searches above that root.
- `--project-root <directory>` supplies an explicit bounded root even outside git. It does not enable a CI-disabled source.
- Only the root files are read, never intermediate or parent decoys.
- With `CI=true`, system, user-global and repository-local sources are skipped as `ci-disabled` unless enabled independently by `--enable-system-config`, `--enable-user-config`, and `--enable-repository-local-config` (the permanent alias `--enable-project-local-config` enables the same layer).
- A selected file makes repository-local `selected-config` regardless of CI, root or local enablement, with no local read.
- Skip evidence is first-match and ordered: system and user-global (`ci-disabled`, then `missing`), repository-committed (`no-git-root`, then `missing`, never when selected), repository-local (`selected-config`, `ci-disabled`, `no-git-root`, `missing`). A skipped source is never read.
- A missing or unreadable selected file fails `config.value.invalid`; it is not reported as an optional skip.

### Schema and catalog

One trusted draft-07 schema is generated from the typed catalog. A recursively relaxed partial view validates each supplied layer; the final view enforces required fields after merge. The validator performs no coercion, does not remove unknown properties, and does not insert defaults.

- `$schema` and `reset` are recognized wrappers, validated and excluded from the effective tree. `$schema` never loads another schema.
- Top-level `x-` keys are allowed in files as vendor data but do not create environment or CLI mappings.
- Unknown ordinary keys fail `config.key.unknown`; invalid types, directive shapes and disallowed null fail `config.value.invalid`.
- Explicit null requires catalog permission.
- The ordinary production catalog declares 169 configuration keys across the typed `provider`, `commit`, `merge`, `landing`, `harness`, `github`, `jira`, `verify`, `commandPolicy`, `metrics`, `message`, `surfaceMap`, `lockClasses`, `lane`, `queue`, `daemon`, `coordinator`, `poll`, `archive`, `compaction`, `resources`, `credentials`, `bindings` and `integrations` branches, with `jira` after `github`, `archive` before `compaction`, `resources` after `compaction`, the three additive credential branches after `resources`, and `lockClasses` after `surfaceMap`. The provider branch's dynamic-name maps (`provider.credentials`, `provider.entries`, `provider.chains`, `provider.profiles.profiles`, `provider.profiles.watch`, `provider.peakDefaults`, `provider.budgets`) use the additive `record` field kind: every child name is arbitrary and every child value is validated against the declared shape, while fixed branches keep exact unknown-key discipline. The typed `lockClasses` branch (`delivery.lock-classes.v1`, closed keys `schemaVersion`, `hard` and `soft`) declares the per-repository path lock-class table; its parser validates every pattern with the shared surface-map pattern grammar. The catalog field vocabulary adds a `union` field kind so a field may match any one of the declared variants; the credential `audience` field is a union of string and string list.
- `workingName` is the separate required bootstrap descriptor, supplied before discovery and never a mutable config key.
- Typed extension catalogs exercise the same production resolver for required, nullable, defaulted, deprecated, nested, list, secret and machine-path fields. They are not production settings.

### Provider catalog branch

The provider branch is the first ordinary production setting. It declares:

- `provider.defaultChain`: the chain used when `--chain` is omitted; absent by default.
- `provider.credentials.<name>.sourceKey`: a declarable credential source over the closed four-style vocabulary, keyed per style — `literal` names an environment variable verbatim, `environment-prefixed` names a suffix on the branded environment prefix, `command` names an allowlisted absolute program path plus its declared argv (`program`, `args`, optional `timeoutMs` within the 30 000 ms hard bound), and `harness-store` names a harness identity plus an `integrationId` — a credential reference, never secret material. The load-time validator (`parseCredentialSourceKey`) refuses an unknown style, a missing required field, or a slot-grammar violation by path and field, and refuses by name a known source-key field the declared style does not admit — a wrong-style key is never parsed and never silently dropped, with the one exemption the DM-5 default merge requires (`name`, the default declaration's synthesized member, rides every restyled sourceKey). Keys outside the source-key vocabulary stay the raw layer's ignore and the catalog's exact unknown-key refusal (`config.key.unknown`): a `<host>` slot matches `[A-Za-z0-9.-]+` with no leading dash and at most 253 characters; an `integrationId` slot matches `[a-z0-9][a-z0-9_-]*` with no leading dash and at most 64 characters. The `command` program path must be absolute; the declaration must still match the shipped closed allowlist at the composition edge (GH-394). At composition, `harnessEnvironmentEntries(settings)` appends credential entries for declared literal and environment-prefixed `provider.credentials` whose reference resolves through the credential port, deduped against the existing declared names and skipping unresolvable declarations and the command and harness-store source styles, so the admission probe and lane session child environments carry the resolved key value under the declared variable name while the shipped five-entry `harness.environment` default stays unchanged. No reference admits a chain and no style has a fallback.
- `github.credential.sourceKey`: the declarable tracker credential reference (GH-394), validated by the same shared source-key validator. The shipped default is exactly the environment literal it replaces — `{ style: "literal", name: "GITHUB_TOKEN" }` — so an undeclared `github` branch resolves byte-identically to the pre-declaration behaviour; the redaction registration follows the declared value. The shipped `harness.environment` default also appends `{ name: "GITHUB_TOKEN", credentialRef: "github-read" }`; at composition the declared `github-read` reference maps to the composed tracker reference (its `referenceName` and `sourceKey`, honouring a declared `github.credential.sourceKey`), any other credentialRef keeps its literal mapping, and every session receives an absolute `TMPDIR` beside `PATH`; the repository's `.opencode/opencode.jsonc` GitHub MCP server token env reads `{env:GITHUB_TOKEN}`.
- `jira.credential.sourceKey` and `jira.workflows`: the `jira` branch sits immediately after `github` for the MCP-first Jira backlog adapter (GH-336, [TDR-0099](../../decisions/TDR-0099-jira-mcp-transport-and-workflow-mapping.md)). `jira.credential.sourceKey` mirrors `github.credential.sourceKey`: it accepts the same four source styles through the same shared source-key validator, refuses invalid shapes by path as `config.value.invalid` naming `jira.credential.sourceKey...` with origin layer/file/line when present, and ships the default `{ style: "literal", name: "JIRA_TOKEN" }`. `jira.workflows` is a record keyed by non-empty issue-key prefix, each entry carrying a non-empty `states` list of `{ nativeStatus, deliveryState, transitionMechanism }` validated fail-closed at startup as `config.value.invalid` naming `jira.workflows.<prefix>...` with origin layer/file/line when present: unique non-empty `nativeStatus`, unique `deliveryState` in the closed six delivery aliases, `transitionMechanism` in the closed four mechanisms, and a `done` row are required. An issue key whose prefix is absent from `jira.workflows` falls back to the delivered six-row `JIRA_WORKFLOW_MAP` and is never an error. The branch ships `jira.workflows: {}`; with the `jira` branch after `github`, the additive credential branches after `resources`, and the `lockClasses` branch after `surfaceMap`, the ordinary production catalog declares 169 configuration keys (169 `catalogPaths`).
- `provider.entries.<name>`: a required `class` (`subscription` or `pay-per-token`), an `enabled` flag defaulting to `true`, an optional `peak` window in a declared IANA zone (its `timezone` value defaults to `UTC`) over an optional `days` day set of closed `mon`..`sun` tokens (absent meaning every day, with no catalog default), and an optional `quota` policy. The entry peak remains the provider-engine chain-resolution condition and is converted into an inherited profile window only when that provider has no central `provider.peakDefaults` entry.
- `provider.chains.<name>`: a required non-empty `entries` list and an `allowPaidFallback` boolean defaulting to `false`.
- `provider.peakDefaults.<name>`: the central per-provider peak defaults catalog, a dynamic-name record keyed by provider name. Each entry declares required positive integer `graceSeconds` and a non-empty `windows[]` list using the profile window grammar (declared `timezone` defaulting to `UTC`, start/end seconds-of-day, multiplier, non-negative buffers, optional closed `mon`..`sun` days); it is validated fail-closed at parse time and overridable per configuration layer. Profiles inherit these defaults in provider order unless they disable or override peak policy.
- `provider.profiles`: the model-profile branch (GH-234). It declares dynamic-name `tiers` and `profiles` maps, a `preferenceChain`, a `pacing` block (ordered `goalPriorities`, `rungs`, tail threshold), a `watch` map keyed by provider name whose targets declare a per-target `maxAgeSeconds` observation bound, `headroomPercent` (GH-420, `1..99`, default `80`), `expirePercent` (`0..99`, at most `headroomPercent`, default `50`), `burnWindowSeconds` (positive integer, default `3600`) and an optional per-target `currency` balance basis, and optional `envRecord` grammar overrides. Profiles reference declared providers and credentials; the branch ships empty (`provider.profiles: {}`), so no profile, chain, rung, or threshold is invented. Each profile resolves one effective peak policy from its optional `peakPolicy` (`enabled`, `override`), legacy `peakWindows`, or the nominated providers' central `provider.peakDefaults` entries; the model is specified in [Provider Profiles and Watching](feature-provider-profiles.md).
- `provider.profiles.watch.<name>.maxAgeSeconds`: each watch target's observation-freshness bound (GH-350 F-7). The shape is:

| Key | Type | Effective default | Semantics |
|---|---|---|---|
| `provider.profiles.watch.<name>.maxAgeSeconds` | positive integer | `900`, applied by the policy that honours the bound | The bound is the first stale age: `ageSeconds = floor((now − observedAt) / 1000)`, floored at zero, and a reading is stale exactly when `ageSeconds >= maxAgeSeconds`. A stale reading is reported `watch-stale` beside the delivered `name`, `source` and `checkedAt` plus the additive `observedAt`, `ageSeconds` and `maxAgeSeconds`, and is never coerced to `clear` or reported as `provider-outage`. A park derived from a reading expires no later than `observedAt + maxAgeSeconds × 1000`; when that instant is not strictly in the future, no park is created and the reading is reported `watch-stale`. |
| `provider.profiles.watch.<name>.currency` | three uppercase letters | absent, meaning the sum across every `balance_infos[]` entry | The declared balance basis for a `deepseek-balance` target. A declared value selects the one entry whose `currency` matches exactly and case-sensitively; an absent value sums `total_balance` across every entry. A declared currency that no entry carries fails `provider.quota.malformed` with a class naming the declared currency and the currencies present, and duplicate entries for the declared currency fail with a duplicate-currency class, so a mismatched basis is never a silent sum. A value outside the grammar is refused at configuration load naming `watch.<name>.currency`, with no partial target. |
| `provider.profiles.watch.<name>.headroomPercent` | integer `1..99` | `80`, applied policy-side | The projection/observation headroom threshold: a reusable observation whose projected usage at reset reaches this percentage parks the provider with cause `quota-headroom` (`will-exhaust`), while a percentage at or above `thresholdPercent` `100` stays `quota-exhausted`. A value outside the range is refused `config.value.invalid` naming the field. |
| `provider.profiles.watch.<name>.expirePercent` | integer `0..99` | `50`, at most `headroomPercent`, applied policy-side | The projection expiry threshold: a projected usage below this percentage is `will-expire`, not quota-headroom parked, and relaxes the provider's headroom rule up to the exhaustion threshold `100` with the stated reason. A value above `headroomPercent` or outside `0..99` is refused naming the field. |
| `provider.profiles.watch.<name>.burnWindowSeconds` | positive integer | `3600`, applied policy-side | The trailing window over which the positive percentage burn rate is computed from observation samples sharing the latest limit reset (`0` with fewer than two samples). A non-positive or non-integer value is refused naming the field. |

The `currency` key is shape metadata only: the catalog declares a string with no default and no enum, the watch-target validator owns the three-uppercase-letter grammar and its `watch.<name>.currency` refusal, and an omitted key gives a record child no defaults-layer origin. It takes effect only on a `deepseek-balance` target. An operator with a mixed-currency account declares the currency the floor is funded against; with no declaration the source summary reports the sum basis.

`watch-stale` is watch-only: it is a member of the watch condition domain and of no park cause, condition kind, skip reason, or announcement code, and the watch path adds no cache, timer, refresher, scheduler, command, or state write. The catalog declaration carries no `default` field, so an omitted bound gives a record child no defaults-layer origin; the effective `900` is applied policy-side. The live composition supplies the read instant as the observation instant, so a live reading's age is `0` and it is never stale; staleness is exercised by a composition-supplied observation and by the park clamp, and no page claims everyday staleness detection.

The GH-420 watch-target fields (`headroomPercent`, `expirePercent`, `burnWindowSeconds`) are likewise policy-side defaults with no catalog default; validation is fail-closed and names the field path. The separate shared observation refresh seam (`provider.observation` ledger, schema `delivery.provider.observation.v1`, key prefix `provider.observations:`, durable `sync-committed-before-ack` per TDR-0102) persists observations for providers of profiles on the preference chain and is invoked on demand at dispatch admission, at production review round-start before its synchronous recorded-unavailability probe and pure selection, and on the resident daemon's heartbeat cadence; it introduces no new cadence configuration key beyond `maxAgeSeconds`, and the read-only `provider watch status` path stays write-free as stated above. The reviewer-seat refusal summary reports each recorded-unavailable provider's condition and detail, so a stale recorded observation reads `watch-stale` with `ageSeconds` and `maxAgeSeconds` distinct from `credential-missing`. Observation reuse is validity-aware: reusable only while `ageSeconds < maxAgeSeconds` AND condition valid — clear and floor failures to `maxAgeSeconds`, `provider-outage` below the 300s outage failure park TTL, credential failures below the 900s credential park TTL, and a parked quota token-limit only before its governing reset (an absent or non-future reset, including `reset_missing`, is stale) — so a failure past its park TTL or a parked observation at or after its governing reset is re-probed even while younger than `maxAgeSeconds`. Refresh and admission derive history-derived projection samples from persisted `provider.observation` history within `burnWindowSeconds` sharing the latest reset, excluding the evaluated observation, using the profile's effective projection rules (`effectiveProjectionRulesOf`); no production composition injects `projectionSamples` (tests only).
- `provider.budgets`: the spend-ceiling branch (GH-350). It is a dynamic-name record map whose children are declared budgets, and it ships empty, so no ceiling is invented. The shape is:

| Key | Type | Default | Semantics |
|---|---|---|---|
| `provider.budgets.<name>.enabled` | boolean | `true` | A disabled budget is inert: no spend read, no condition, no announcement. |
| `provider.budgets.<name>.scope` | `ticket` or `window` | required | `ticket` measures the whole work-item ref; `window` measures the trailing span ending at the evaluation instant. |
| `provider.budgets.<name>.basis` | `cost` or `tokens` | required | The measured figure, from the delivered spend fold; `cost` is harness-reported units and is never re-priced. |
| `provider.budgets.<name>.ceiling` | positive number | required | A measurement at or above the ceiling is a crossing. |
| `provider.budgets.<name>.windowSeconds` | positive integer | required iff `scope` is `window`; refused on `ticket` | The trailing span in seconds. |
| `provider.budgets.<name>.entries` | non-empty list of declared descriptor names | absent means every declared entry | Restricts which entries the budget governs. |

Budget validation is fail-closed and names the offending field: an unknown `scope` or `basis`, a non-positive or non-integer `ceiling` or `windowSeconds`, a `windowSeconds` on a `ticket` scope (or its absence on a `window` scope), an entry naming no declared descriptor, an empty `entries` list, or an unknown child key fails with `provider.chain.invalid`, and no partial evaluation, park, announcement or spend read escapes. A wrong-typed child is the configuration layer's own `config.value.invalid` before the provider rules run. The evaluation semantics, the park/refusal split and the one-read injected totals port are specified in [Provider Engine](feature-provider-engine.md).

The shipped defaults declare one concrete subscription descriptor, `provider.entries.zai-coding-plan`, with an enabled UTC peak window of `06:00–10:00`, a `7200`-second buffer, and no `days` member, so the shipped default is day-less and a fresh installation keeps the delivered daily window; the weekday-only directive is declared only in the committed configuration document. It carries an enabled quota policy against the public Z.AI quota endpoint with credential reference `zai`. The shipped defaults also declare `provider.peakDefaults.deepseek` with `graceSeconds: 300` and two Mon-Fri UTC windows — `01:00–04:00` with buffers `1800`/`300` and `06:00–10:00` with buffers `300`/`600`, multiplier `2` — so a profile that nominates DeepSeek with no explicit peak override inherits those central windows unless it disables peak policy; other providers are centrally configurable through the configuration layers. The matching `provider.credentials.zai` entry declares a `literal` source key named `ZAI_API_KEY`, and the `github` branch declares the tracker credential default `{ style: "literal", name: "GITHUB_TOKEN" }`; both are references only and never secret values. `provider.chains` ships empty and `provider.defaultChain` is absent, so a fresh installation fails closed until an operator declares a chain. Every shipped value is overridable per layer and reports its origin through `config debug`.

A profile's effective peak policy is resolved at parse time with closed modes `inherited`, `overridden` and `disabled`: `peakPolicy.enabled: false` selects `disabled`; `peakPolicy.override` or legacy `peakWindows` (declaring both is refused) selects `overridden` as a full replacement; otherwise inheritance unions the nominated providers' central `provider.peakDefaults` entries in profile provider order, converting a legacy `provider.entries.<name>.peak` only when that provider has no central default. A disabled profile's retained `override` supplies the projection-only multiplier schedule (`effectiveProjectionRulesOf`) even though `effectivePeakRulesOf` returns no gating rules. This repository's committed configuration declares three profiles — mixed base `delivery`, paid fallback `paid` and subscription-only `subscription` (`zai-coding-plan`, 24 roster seats) — with `subscription` declaring `peakPolicy {enabled: false, override: {graceSeconds: 300, windows: [UTC weekday 01:00–04:00 multiplier 2 buffers 1800/300, 06:00–10:00 multiplier 3 buffers 300/600]}}`, a preference chain `{base: delivery, fallbacks: [subscription, paid]}`, and watch targets `zai-coding-plan` and `deepseek` each with `maxAgeSeconds: 900`, `headroomPercent: 80`, `expirePercent: 50` and `burnWindowSeconds: 3600`. The resolved rules carry windows, `graceSecondsDefault` (the smallest central `graceSeconds` when any central entry contributes, otherwise `0`) and derived `graceSecondsMax` (the smallest buffer among central-contributed windows when any central entry contributes, otherwise `0`); converted legacy windows never lower the bound, so a mixed central-plus-legacy profile validates under the central-derived grace bound while a legacy-only inherited policy has grace `0`. Duplicate `start:end` span plus normalised `days` conflicts (on one profile or across contributing providers during inheritance) and a grace above the derived maximum fail closed. This one effective policy drives both profile admission/eligibility and the in-flight daemon and dispatch lane watch, while legacy `peakWindows` remains accepted fail-closed validated as overridden mode. The status digest projects each declared profile's effective mode, window count and optional grace as the bounded sorted `peakPolicies[]` array with one human `peak-policy <profile> <mode> windows=<n>` line per rendered profile, without effective-zone preflight, and whenever `provider.profiles` declares any content (profiles entries, `preferenceChain`, `pacing`, `watch`, or `envRecord`) a malformed or semantically invalid profile branch fails the provider configuration read closed with reason `config-invalid` and `failureCode: "config.value.invalid"`, even with an empty `profiles` map.

The full field contract, evaluation semantics, and defaults are documented in [Provider Engine](feature-provider-engine.md), [Provider Profiles and Watching](feature-provider-profiles.md) and [Provider Peak Pausing](feature-peak-pausing.md); provider semantic-validation failures surface as `provider.chain.invalid` or `provider.chain.empty` from the provider engine, while schema-level configuration failures remain the configuration layer's classified errors.

### Credential and integration catalog branches (GH-396)

Three additive top-level branches follow `resources` and, together with the additive `lockClasses` branch after `surfaceMap`, bring the ordinary production catalog to 169 configuration keys:

- `credentials.<integration>.profiles.<role>`: a record keyed by integration whose value declares a `profiles` record keyed by role; each profile declares `sourceKey` plus optional `audience` and optional `targets`. The catalog extends the field vocabulary additively with a `union` field kind so `audience` validates either the wildcard string or a string list. The branches are generically declared in the catalog and schema while the pure placement validator and config source enforce layer placement.
- `bindings.<productKey>.<integration>`: a record keyed by declared product key to a record keyed by integration to a profile role string, accepted only from the host file.
- `integrations.<kind>`: a record keyed by integration kind to a required `host` string and an optional `credential` role request, accepted only from the repository-committed manifest. The per-product `integrations` block in `products.local.yaml` (GH-340) is a separate declaration-document block, not this catalog branch, and adds no catalog key; the catalog remains at 169 keys.

`PRODUCTION_DEFAULTS` adds no entry for the three branches and the shipped defaults, `provider.credentials`, `github.credential` and `jira.credential` stay unchanged; a default-only configuration resolves byte-identically. The full profile, validation, selection and origin rules are stated under [Host credential layer](#host-credential-layer) and in the [Credentials guide](../../guides/credentials.md).

### Per-repository provider policy

"Per-repository provider overrides" is answered by the repository-owned layers, not by a repository-keyed branch. A provider policy element — a descriptor, a chain, a profile, a watch target, a peak default, or a budget — resolves through the same layered resolver as every other setting. Five layers can declare a provider value; the environment and CLI layers remain resolver layers but carry no declared provider node:

| Priority | Layer | Source |
|---:|---|---|
| 1 | Defaults | Typed catalog declarations and the shipped defaults manifest |
| 2 | System | Platform configuration directories |
| 3 | User-global | Operator configuration directory |
| 4 | Repository-committed | `<repo>/<configDirectoryName>/config.yaml`, or the selected file |
| 5 | Repository-local | `<repo>/<configDirectoryName>/config.local.yaml` |

The highest declaring layer wins for each value; repository-local beats repository-committed; record maps merge by child name, so a lower layer's sibling values survive; lists replace whole, including a chain's `entries` and a budget's `entries`; `reset` removes inherited descendants; and every effective value reports its exact winning origin. Origin grammar is unchanged: a file value reports `layer=<layer> file=<path> line=<n>`, and `config debug` / `config get <key> --show-origin` expose the same truth for the provider subtree as for any other key.

A repository-layer provider document is validated before it is merged, like every other layer, so a wrong-typed or unknown provider element refuses with the delivered `config.*` identity, and a semantically invalid element refuses the provider's `provider.chain.invalid` naming the offending field. Either way the run fails and never falls back to a machine-global value. Because the environment and CLI layers declare no provider node, a provider-shaped environment name refuses `config.environment.unmapped`, a provider-shaped flag refuses `config.key.unknown`, and this feature introduces no environment variable and no flag.

Under `CI=true` the repository-committed document is the CI-visible provider policy: it is read, and repository-local is reported `ci-disabled` with no read of it, unless `--enable-repository-local-config` enables that layer independently; `--enable-project-local-config` is the permanent alias for the same layer. A selected configuration file (`--config <path>`, then the brand's selector variable, then a recognised legacy selector) occupies the repository-committed slot and makes repository-local `selected-config` with no local read; it is not an eighth layer.

One policy spanning several checkouts of one product is not expressible through these layers: each checkout resolves its own documents, and no key reads another checkout's policy. That is a declared boundary owned by the future product registry, and no `provider.projects.*` branch, key, state kind, command, or error identity exists in this feature. The product decision is recorded in [PDR-0006](../../decisions/PDR-0006-per-project-provider-policy-repository-config-layers.md) and the budget branch in [TDR-0059](../../decisions/TDR-0059-budget-ceilings-park-before-spend-injected-spend-totals.md).

The status digest consumes the resolved provider branch through the ordinary configuration resolver: `provider.defaultChain`, `provider.chains`, and `provider.entries`. It adds no configuration key, no tracker, VCS, CI, or repository-addressing branch, and no status-specific cap or threshold setting. Status reads the branch and never writes configuration; repository addressing comes from the checkout's `origin` remote. The consumer contract is in [Status Digest](feature-status-digest.md).

### Commit catalog branch

The commit branch is the second ordinary production setting. It declares one key:

- `commit.phaseCommit`: a boolean, defaulting to `true`, that decides whether the atomic `commit --phase` form lands the ledger transition and the conventional commit atomically per product. Setting it to `false` records the transition alone with the durable basis `config-disabled`.

The consumer contract, including the per-call opt-out and the convergence evidence, is in [Commit Primitive](feature-commit-primitive.md).

### Merge, reset, warnings and origins

Scalars and new collections replace lower values. Nested maps merge recursively when both sides are maps; lists replace as a whole, including element origins. `reset` paths are validated before setting and remove inherited descendant values and origins. Unaffected sibling origins survive. The provider branch follows the same rules: its record maps merge by child name, chain entry lists replace as a whole, and a reset removes inherited provider values.

Deprecated and shadowed inputs produce safe warnings that name the kind, layer and key, never the value. `--strict` converts any warning into `config.warning.strict` and returns no partial tree. Recognized legacy environment and selector names map to current names; the legacy adapter emits at most one safe compatibility notice per process, and that notice goes to the error stream.

Origin grammar is exact:

- File layers: `layer=<layer> file=<path> line=<n>`.
- Built-in defaults: `layer=defaults file=core/src/config/defaults.ts line=<n>`, with the line verified against the typed source by the shipped manifest.
- Environment: `layer=environment env=<KEY>`.
- CLI: `layer=cli flag=<--flag>`.

File lines are the winning value node's real 1-based start line. Array elements retain their own positions; empty collections use their collection position; supported aliases use the referenced value position. Environment and CLI origins have no file or line. A source-less missing-required failure invents no line.

### Inspection command

`config`, `config debug`, `config --debug`, `config get <key>` and `config get <key> --show-origin` accept the global `--json`, selector/root flags and the strict/enable flags above.

Without `--json`:

- Basic success prints the effective tree as one JSON value.
- Debug success prints `{ "config": <tree>, "origins": { "<dottedKey>": "<origin>" }, "loadedFiles": ["<path>"], "skippedLayers": [{ "layer": "<layer>", "reason": "<reason>" }] }`.
- Get success prints the JSON value; with `--show-origin` it prints `{ "key": "<dottedKey>", "value": <value>, "origin": "<origin>" }`.
- An unknown `get` key fails `config.key.unknown`; it never prints an empty success payload.
- Warnings and human failure diagnostics go to the error stream through the same redaction boundary.

With `--json`, the identical selected success payload is placed under `CommandResult.data`; one envelope is written, never a second bare document. Failures use `CommandResult.error` with no partial `data`. Secret values registered by the runtime edge are redacted from every mode before any byte is written. Catalog-designated secrets supplied by files are rejected before merge rather than relying on redaction.

### Errors

Config failures carry `kind=config`, one exact code, and optional safe location metadata (`layer`, `key`, `file`, `line`); source text, values and exceptions never enter a failure. All are `category=user`, `retryable=false`, `consequence=not_landed`, and map to `user-validation`/exit 1:

`config.file.malformed`, `config.key.unknown`, `config.environment.unmapped`, `config.value.invalid`, `config.interpolation.rejected`, `config.secret.forbidden`, `config.path.forbidden`, `config.reset.invalid`, and `config.warning.strict`. The credential port adds its own `config.credential.missing` row under the same domain kind; it is a credential-resolution failure, not a configuration-layer failure (see [Adapter Ports, Credential Resolution, and Embedded Metadata](feature-adapter-ports.md)).

A misplaced credential declaration uses the existing `config.value.invalid` identity naming the dotted field in `key`; `ConfigFailure` carries an additive optional `message` with the fixed host-layer pointer naming `<hostStateRoot>/credentials/config.yaml`, adding no error code. The machine table in [Result Contract and Error Table](feature-result-contract.md) is the single identity source; the documented rows and machine rows are synchronized in both directions. Missing, unknown or wrong-kind config codes are safely contained as `fallback.internal`, never mapped to the first config row.

## Technical Architecture & Codebase Map

| Path | Responsibility |
|---|---|
| `packages/core/src/contracts/config.ts` | Plain JSON-compatible facts, layers, origins, skips, warnings and failure identity |
| `packages/core/src/config/catalog.ts` | Typed catalog, bootstrap descriptor, the production `provider`, `commit`, `merge`, `verify`, `harness`, `github`, `jira`, `lane`, `queue`, `daemon`, `coordinator`, `poll`, `archive`, `compaction`, `resources`, `credentials`, `bindings`, and `integrations` branches, the `record` field kind for dynamic-name maps and the additive `union` field kind, and the lane- and coordinator-branch projections into typed settings |
| `packages/core/src/config/harness.ts` | Pure validation and projection of the resolved `harness` branch into typed settings (kind, execution kind, store paths, environment allowlist) with configuration-path origin evidence |
| `packages/core/src/config/schema.ts` | Trusted schema generation, partial/final compilation and safe invalid-key detection |
| `packages/core/src/config/defaults.ts` | Typed default extraction and the shipped overridable defaults, including the `harness`, `lane`, `queue`, `daemon`, `coordinator`, and `archive` branches |
| `packages/core/src/config/resolver.ts` | Pure seven-layer validation, merge, reset, restrictions, warnings and origins |
| `packages/core/src/config/provenance.ts` | Origin replacement, descendant removal and display grammar |
| `packages/adapters/src/file/yaml-parser.ts` | YAML 1.2 one-document parsing, bounds, positions and safe diagnostics, through two entry points: `parseConfigYaml` for the 2,048-node configuration budget and `parseContractYaml` for the contract's 256 KiB-derived budget |
| `packages/adapters/src/file/config-source.ts` | Platform paths, DM-2 eligibility, per-layer prior-identity candidate ordering, selected/root handling, every-layer credential placement refusal by dotted field with the fixed host-layer message, and loaded/skipped/prior facts |
| `packages/adapters/src/file/host-credentials-config.ts` | The host-layer reader for `<hostStateRoot>/credentials/config.yaml`: accepts only `credentials` and `bindings`, validates profiles and bindings through the shared credential-layer model and renders host-layer origins |
| `packages/adapters/src/repo/index.ts` | Bounded git/worktree root discovery |
| `packages/adapters/src/legacy/index.ts` | Pre-freeze environment/selector mapping with current names winning |
| `packages/cli/src/edge.ts` | Frozen bootstrap, source/legacy composition, secret registration and manifest injection |
| `packages/cli/src/commands/config.ts` | Basic/debug/get payload shaping and unknown-key failure |
| `packages/cli/src/output/serialize.ts` | Sole redacted output chokepoint |

Core configuration imports only its contracts and the trusted validator; it does not import branding, adapters, YAML or Node runtime helpers. YAML parsing and platform discovery stay in the file adapter. Adapters receive plain facts; no YAML document or validator type crosses the `ConfigSource` port. The CLI edge resolves `BrandIdentity` once, before discovery, and a file can never rename it or cause rediscovery.

## Security and Boundaries

- Environment values are compared by exact catalog mapping; unrelated prefixed names fail `config.environment.unmapped` rather than being ignored.
- In-file `{env:...}` and `${VAR:-default}` interpolation is rejected as `config.interpolation.rejected`.
- Catalog-designated secrets are environment-only; both repository layers and other non-environment sources fail `config.secret.forbidden` before merge. Defaults and CLI are checked as well.
- Catalog-designated machine paths are system/user-global only; other layers fail `config.path.forbidden`.
- The actual host `LOG_TOKENS` or `LOG_STREAM` switch causes a safe `config.value.invalid` before the YAML parser is constructed. The parser never forwards source text, snippets, stacks or raw summaries.
- The YAML parser rejects a source whose UTF-8 byte length exceeds 1048576 (`MAX_SOURCE_BYTES`) as `config.file.malformed`, and bounds nodes/depth/aliases at 2048/64/100 for configuration documents. The source-size limit is measured in bytes, not UTF-16 code units. The 2048-node bound is the configuration-document budget and is never widened: a contract document is parsed by the separate `parseContractYaml` seam under 262144 value-node visits, derived from the contract's 256 KiB cap, and `parseConfigYaml` always applies the configuration budget so no label or file name selects a budget.
- The edge registers non-empty catalog-designated environment secrets before inspection. Redaction runs at the single serialization chokepoint.
- Disabled or selection-skipped sources are never read, including poisoned files present on disk.
- No credential resolution, keyring, sidecar, transport or remote-mediated operation is implemented in this feature. The layer declares credential source keys (including the `github.credential` and `jira.credential` tracker references), validates credential-layer placement, profiles, bindings and integration coordinates at load through the shared credential-layer model and the host-layer reader, and never stores secret material; resolution is the separate credential-resolution port in [Adapter Ports, Credential Resolution, and Embedded Metadata](feature-adapter-ports.md): one strategy-resolver implementation over the closed four-style source vocabulary at the adapters `./credentials` subpath, with a later sidecar able to supply another implementation. Later direct and mediated adapters implement the same unchanged primitive ports, with mediated operations forwarded locally rather than receiving local credentials; that adoption path is documentation-only in this feature.

## Operational & Support

### Configuration and artifacts

The core build emits `config.schema.json`, `defaults-positions.json` and `schema-sources.json` into `dist/config`. The existing exports-parity check validates that the shipped schema, defaults-position manifest and schema-source hashes stay synchronized with the typed source. Packed consumers import the built core `.` entry and core `./contracts`, plus the existing adapters `./file`, `./repo` and `./legacy` entries; configuration adds no `./config` core subpath and no adapter subpath of its own. The provider engine consumes the same resolver and declares its own core `./provider` and adapters `./provider-quota` entrypoints, documented in [Provider Engine](feature-provider-engine.md). Credential resolution ships separately as the adapters `./credentials` entry documented in [Adapter Ports, Credential Resolution, and Embedded Metadata](feature-adapter-ports.md).

### Inspection workflow

1. Resolve once with the frozen brand and injected runtime facts.
2. Use `config debug` to see loaded and skipped evidence plus every effective origin.
3. Use `config get <key> --show-origin` to compare a value with its winning origin.
4. Use `--strict` in CI or automation when deprecated or shadowed input must stop the run.
5. Use `--json` only when a machine envelope is required; human mode prints the same selected payload as plain JSON.

### Cost and limitations

Configuration adds the proposed Ajv and YAML runtime dependencies recorded in the dependency registry; owner license/TDR review gates merge/adoption. The `provider`, `commit`, `merge`, `landing`, `verify`, `harness`, `github`, `jira`, `commandPolicy`, `lockClasses`, `lane`, `queue`, `daemon`, `coordinator`, `poll`, `archive`, `compaction`, `resources`, `credentials`, `bindings`, and `integrations` branches are the ordinary production catalogs currently declared (169 keys, `jira` after `github`, `archive` before `compaction`, `resources` after `compaction`, the three credential branches after `resources`, and `lockClasses` after `surfaceMap`); the ordinary catalog remains 169 keys with the GH-420 watch fields because the new watch fields live inside the existing dynamic-name watch record shape and add no top-level catalog key; the provider branch's Z.AI descriptor and credential reference ship as overridable defaults with no chain enabled, the `github` branch ships the tracker credential default `{ style: "literal", name: "GITHUB_TOKEN" }`, the `jira` branch ships the tracker credential default `{ style: "literal", name: "JIRA_TOKEN" }` and an empty `jira.workflows` record, the commit branch ships `commit.phaseCommit` defaulting to `true`, the lane branch ships the `30000` ms cadence and `3` restart bound, and the coordinator branch ships the six supervision policy values. File interpolation and sidecar behavior are not available here; credential resolution is the separate port documented in [Adapter Ports, Credential Resolution, and Embedded Metadata](feature-adapter-ports.md) — the layer declares and validates source keys, it never resolves one.

## Quality Assurance Strategy

| Level | Scope | Evidence |
|---|---|---|
| Behaviour | Seven winners, merge/reset, schema, restrictions, provenance, parser, sources, legacy, lane defaults and validation, the per-layer prior-identity fallback, and the classified fallback notice | `tests/behaviour/config-*.test.ts`, `tests/behaviour/legacy-adapter.test.ts`, `tests/behaviour/economics-budget-config.test.ts`, `tests/behaviour/prior-identity-config-fallback.test.ts`, `tests/behaviour/prior-identity-notice.test.ts` |
| CLI/golden | Basic/debug/get, human and machine payloads, redaction and canaries | `tests/behaviour/config-cli.test.ts`, `tests/golden/config-output.test.ts` |
| Structure | Inventory, root API, no public config subpath, import confinement | `tests/structure/config-contract.test.ts`, `tests/structure/content-inventory.test.ts`, `tests/boundaries/**` |
| Checks | Default/schema artifact parity, error rows, license closure, and the fallback's hermeticity (no read or write of the operator's real home or state root) | `tests/checks/config-default-positions.test.ts`, `tests/checks/error-table-sync.test.ts`, `tests/checks/license-audit.test.ts`, `tests/checks/prior-identity-hermetic.test.ts` |
| Packed | Node/Bun packed consumers and artifact presence | `tests/checks/packed-config.test.ts` |

## Dependencies & Risks

- **Depends on** the branding seam for `BrandIdentity` values and the frozen working-name edge.
- **Depends on** the result contract for envelope, error identity, exit projection and the sole redaction boundary.
- **Depends on** the monorepo scaffold for package tiers, boundary rules, runtime-API confinement and the aggregate check.
- **Risk — unsafe repository input:** mitigated by per-layer restrictions before merge, environment-only secrets and no interpolation.
- **Risk — CI reads workstation configuration:** mitigated by `CI=true` defaults, independent enable flags and zero skipped reads.
- **Risk — untraceable values:** mitigated by per-node origins, the shipped defaults manifest and origin replacement rules.
- **Risk — parser diagnostics:** mitigated by safe constructed failures, host-switch guard and no parser text crossing the port.
- **Risk — dependency compatibility:** Proposed TDR-0003 and the truthful runtime-closure license registry require owner acceptance before merge/adoption.
- **Consumed by** the provider engine ([Provider Engine](feature-provider-engine.md)) for descriptors, credential references, chains, and shipped defaults.
- **Consumed by** the status digest ([Status Digest](feature-status-digest.md)) for the resolved provider branch only; status adds no keys.
- **Consumed by** the queue-ready ready-set ([Queue Ready](feature-queue-ready.md)) for the resolved provider branch only; it adds no keys and no queue-readiness settings.
- **Consumed by** the commit primitive ([Commit Primitive](feature-commit-primitive.md)) for the resolved `commit.phaseCommit` key that decides whether the atomic `commit --phase` form lands its commit.
- **Consumed by** the doctor diagnostic ([Doctor](feature-doctor.md)) for the resolved provider branch only, read tolerantly so a resolution failure becomes provider-check evidence; doctor adds no keys and no doctor configuration branch.
- **Consumed by** coordinator supervision ([Coordinator Supervision](feature-coordinator-supervision.md)) for the resolved `coordinator` branch; the six values are policy data and the branch reuses the existing configuration identities.
- **Consumed by** verify gates ([Verify Gates](feature-verify-gates.md)) for the one `verify.suite-map` node, read from the repository-committed document alone rather than from a resolved merged tree.
- **Consumed by** the metrics report ([Metrics Report and Burn-Rate Alarms](feature-metrics.md)) for the one `metrics.burn-rate` node, read from the repository-committed document alone rather than from a resolved merged tree. The node declares the threshold, basis, and window of the burn-rate alarm; absent means undeclared and no default threshold exists.
- **Consumed by** the archive landing step ([Archive Landed Changes](feature-archive.md)) for `archive.enabled` (default `true`) and `archive.sign` (default `false`); the resolver origins name the winning layer, including the layer that disabled archiving.
- **Consumed by** the lifecycle compaction boundaries ([Workflow Family](feature-workflow-family.md), [Finding Life Cycle](feature-finding-lifecycle.md), [Telemetry v2](feature-telemetry-v2.md)) for the resolved `compaction.*` policy through `resolveCompactionSettings(values, origins, scope)`; the resolver selects per-scope overrides without adding a command or state key.
- **Separate capability:** credential resolution is the port documented in [Adapter Ports, Credential Resolution, and Embedded Metadata](feature-adapter-ports.md); keyring sources and sidecar transport remain later capabilities, and state storage is the separate [State Layer](feature-state-layer.md).

## Glossary & References

| Term | Definition |
|---|---|
| ConfigSource | Plain-JSON acquisition port for ordered source facts; not a credential resolver. |
| Layer | One named precedence level in the seven-level chain. |
| DM-2 | The first-match skip-reason matrix: `selected-config`, `ci-disabled`, `no-git-root`, `missing`. |
| Effective tree | The validated tree after all layers and resets, excluding bootstrap and directives. |
| Origin | The winning source label for an effective leaf or collection. |
| Selected file | The `--config`/environment/legacy file occupying repository-committed priority. |

A `config debug` consumer that reads the former layer labels reads `repository-committed` and `repository-local`; the labels are a diagnostic spelling, not a resolvable name, and the files, precedence chain, and keys are unchanged.
| Lane branch | The typed `lane.liveness-interval`, `lane.restart-budget`, `lane.worktree-root`, `lane.disable-worktrees`, `lane.disable-peak-pausing`, `lane.max-concurrent-lanes`, `lane.min-paid-balance-per-lane`, `lane.paid-balance`, `lane.ci-wait`, `lane.resume-start-bound`, and `lane.provisioning-bound` policy data: shipped defaults for the cadence, restart bound, cap, floor, CI bound, resume-start bound, and provisioning bound, an absent default for the worktree root, the pausing exception, and the paid balance, and the worktree guard that refuses a cap above `1` while worktree lanes are disabled. |
| Queue branch | The typed `queue.lease-ttl` and `queue.park-recheck.<condition-type>` policy data with shipped defaults and existing configuration identities. |
| Coordinator branch | The typed `coordinator.stuck-window`, `coordinator.kill-grace`, `coordinator.restart-budget`, `coordinator.resume-context-limit`, `coordinator.collection-interval`, and `coordinator.progress-bound` policy data with shipped defaults and existing configuration identities. |
| Loop supervision profile | The `loop` family's consumption of the six coordinator keys unchanged — zero keys added, no default changed — with the shell loop's environment knobs mapping onto them. |
| Metrics branch | The typed `metrics.burn-rate` threshold declaration (positive `threshold`, `cost` or `tokens` `basis`, 1..90-day `window`) with no default; absent means undeclared and every defect is refused `config.value.invalid` before any read. |
| Archive branch | The typed `archive` branch declaring `archive.enabled` (boolean, default `true`) and `archive.sign` (boolean, default `false`) as booleans with wrong types and unknown `archive` keys refused `config.value.invalid`; both keys resolve over the file, environment and CLI layers with origins naming the winning layer. |
| Compaction branch | The typed `compaction` branch carrying `enabled`, number `soft-limit-tokens`, the `phase`/`workflow`/`review` boundary flags, and `roles`/`profiles`/`models` override maps; `resolveConfig` owns schema code-only refusals, while `resolveCompactionSettings` validates the positive-integer domain and resolves model over profile over role over base. |

See also: [Local Install and Prior-Identity Transition](../../guides/local-install.md), [Provider Engine](feature-provider-engine.md), [Result Contract and Error Table](feature-result-contract.md), [Adapter Ports, Credential Resolution, and Embedded Metadata](feature-adapter-ports.md), [Branding Seam and Working Name](feature-branding-seam.md), [Monorepo Scaffold and Toolchain](feature-monorepo-scaffold-toolchain.md), [Session Lifecycle Economics](feature-session-lifecycle-economics.md), [Scheduling Engine](feature-scheduling-engine.md), [ADR-0003](../../decisions/ADR-0003-oss-monorepo-structure.md), [TDR-0003](../../decisions/TDR-0003-config-parser-schema-and-acquisition.md), and the [repository glossary](../../overview/glossary.md).

## The surface-map configuration branch

The production catalog declares a typed `surfaceMap` branch: the repository's
surface map, with one repository-relative pattern list per risk flag, the
protected list, and the thin-coverage threshold. The map classifies a change by
the paths it names and the paths its diff touches; consumers read the
declaration at the merge base, never from the change's own tree, so a change
cannot widen the map that classifies it. A change that touches the map takes
`protected-path` and needs the owner's signature; a pattern may be widened and
never narrowed.

| Key | Shape | Default | Semantics |
|---|---|---|---|
| `surfaceMap.schemaVersion` | string | absent reads `delivery.surface-map.v1` | The map identity. A declared value other than `delivery.surface-map.v1` is refused by the parser. |
| `surfaceMap.flags.<flag>` | non-empty list of patterns | absent | One pattern list per risk flag: `contract`, `environment-bound`, `first-of-a-kind`, `thin-coverage`, `security`, `data` and `irreversible`. `protected-path` is not declared here; the protected list is its source. An empty list and a pattern outside the grammar are refused by the parser. |
| `surfaceMap.protected` | non-empty list of patterns | required | The paths that supply `protected-path` and open the owner gate when touched; the map itself and the delivery definitions are members. |
| `surfaceMap.thinCoverageBelow` | number in `[0, 1]` | `0.6` | The coverage share below which a touched surface reads thin; a non-finite or out-of-range value is refused. |

A pattern is a repository-relative POSIX path: one or more `/`-separated
segments with no leading or trailing `/`, no empty, `.` or `..` segment and no
backslash. A whole `**` segment matches zero or more segments; `*` matches a run
of characters inside one segment.

The catalog branch constrains whole-document validity and types: an unknown
top-level key, an unknown flag name, or a wrong-typed node is the configuration
layer's own refusal. The pure `parseSurfaceMap` parser owns the pattern grammar,
the non-empty lists, the closed flag set and the threshold bound, and applies the
`0.6` default to a map read outside the resolver. Like `commandPolicy.allow`,
the map is read from the merge base; the catalog is not that reader.

## The merge configuration branch

The production catalog declares a typed `merge` branch:

| Key | Shape | Default | Semantics |
|---|---|---|---|
| `merge.gate-freshness` | number (seconds) | `1800` | The declared verification-age bound; at-bound is stale (`>=`). A declared value that is not a finite non-negative number is refused `config.value.invalid`; the default applies only when the key is absent. |
| `merge.held-landing-budget` | number (seconds) | `1800` | The declared time budget for a held landing; at or beyond the budget (`>=`) the evaluator appends the one wake question. A declared value that is not a finite non-negative number is refused `config.value.invalid`; the `1800` default applies only when the key is absent. |
| `merge.gates` | `{ schemaVersion, entries[] }` | absent | A schema-versioned declared gate set. An entry declares `id`, `recipe`, `surface`, optional `class`, and optional `job`. Declared sets replace the default wholesale and are validated semantically: unsupported versions, omitted built-ins, reserved-id redefinitions, duplicates, malformed entries, and extra fields are refused as `config.value.invalid`. |
| `merge.deploy-expectations` | `{ steps?, artifacts? }` | absent | The declared deploy expectation set for `verify deploy`; absent means the verdict can never be `verified`. A shape that is not an object, or whose present `steps` and `artifacts` are not string lists, is refused `config.value.invalid`. |

Every merge key reports its own per-value origin evidence, and a declared list replaces the earlier list. See
[Merge and Verify Deploy](feature-merge-verify-deploy.md).

## The landing configuration branch

The production catalog declares a typed landing branch with one boolean leaf:
`landing.engine-owned`, with default false: absent resolves false (shadow
decisions only, no landing or wake), true enables engine-owned landing and the
gate wake, and a non-boolean value is refused `config.value.invalid` at
`landing.engine-owned`. The landing branch contributes exactly one operator key
so the landing branch adds no further configuration key or branch; with the
typed `jira` and `resources` branches the operator configuration key count is
159. See [Merge and Verify Deploy](feature-merge-verify-deploy.md).

## The verify configuration branch

The production catalog declares a typed `verify` branch with six keys:

| Key | Shape | Default | Semantics |
|---|---|---|---|
| `verify.suite-map` | `{ schemaVersion, jobs[], local }` | absent | The declared suite-to-job map (schema `delivery.verify.suite-map.v1`). `jobs[]` entries carry exactly `job` (a single-line printable expected-check-run name, 1..120 characters: no C0 control, no DEL or C1 control, no U+2028 or U+2029 line or paragraph separator, no Unicode `Cf` format control, and no leading or trailing whitespace, matched exactly; each `job` value is unique) and `suites` (1..32 suite identifiers); `local` is 1..32 suite identifiers. A suite identifier matches `^[a-z][a-z0-9-]*$` at 1..64 characters and is unique within one list; at most 64 `jobs[]` entries are allowed. Absent means undeclared and no default map is invented. Every defect is refused `config.value.invalid` before any read. |
| `verify.tiers` | `{ fast, full }`, each an ordered list of step identifiers | absent | The ordered membership of each declared gate tier. Every entry is a step identifier of the closed step table in core. An unknown identifier, a duplicate, a step outside its tier's declared membership, a full tier that is not the exact twenty-one-step chain order, and a fast tier that differs from the declared fast membership or whose refinement is not a chain step are refused `config.value.invalid`; no default tier is invented. Absent keeps the delivered behaviour with no reuse and no declared plan. The declaration is projected once and consumed by both `pnpm check:fast` and `verify gate-run`, so the two surfaces cannot drift ([Verify Gates](feature-verify-gates.md#gate-tiers-and-outcome-reuse)). |
| `verify.evidence-paths` | `string[]` | absent | Repository-relative POSIX directory prefixes excluded from the product tree identity, over and above the built-in `.changeset/` and change-evidence exclusions. Every entry is a prefix of at least two segments terminated by `/`, with no empty, `.` or `..` segment, no leading `/`, no backslash, wildcard or control character, and is a directory in the committed tree that no declared fast- or full-tier step reads in a way that can change that step's verdict. An empty, absolute, single-segment, unterminated, whole-tree, duplicate or non-directory entry, a prefix a declared step reads, and any other grammar violation are refused `config.value.invalid` before any reuse is computed. Absent means only the built-in exclusions apply. |
| `verify.preflight-max-concurrent-commands` | integer >= 1 (catalog type `number`) | `2` | The maximum number of cited commands in flight when the preflight `commands` check runs. The shipped default is 2 and applies under an absent `verify` branch or a partial `verify` declaration; a declared integer >= 1 is honored. A declared value that is not an integer >= 1 (zero, negative or fractional) is refused `config.value.invalid` at `verify.preflight-max-concurrent-commands` before any check runs, and a non-number is refused at the configuration schema layer as `config.value.invalid`. At the preflight command envelope an invalid declared cap is refused `config.value.invalid` with its registered config kind (never `fallback.internal`), runs zero checks, and records a non-admitting `gate.outcome` whose gates each carry verdict `error` and reason `config.value.invalid` while the payload keys stay `gateSet`, `headSha` and `gates`, so step-done admission and the workflow `preflightPassed` guard do not read it as passing. Each child keeps its declared `timeoutMs` bound or the 120000 ms default bound per cited command (the cited command's optional `timeoutMs` positive integer in 1..600000 ms, on a contract command definition or inline spec; absent keeps the 120000 ms default), and `.jaiship/config.yaml` is unchanged. |
| `verify.quality-gates-bound-ms` | integer > 0 (catalog type `number`) | absent (adaptive; floor `3600000`) | The millisecond bound for the lifecycle quality-gates aggregate run. A configured positive integer wins as-is up to the 2 147 483 647 ms timer ceiling; an absent key resolves the adaptive bound `max(3600000, ceil(2.5 * median(last five green verdict-pass non-timed-out recorded durations)))` from the host-local run-duration store, clamped to the timer ceiling, and with no green verdict-pass durations falls back to the 3 600 000 ms `QUALITY_GATES_TIMEOUT_MS` floor. A declared value that is not a positive integer (zero, negative, fractional or non-number) or exceeds the 2 147 483 647 ms timer maximum is refused `config.value.invalid` naming `verify.quality-gates-bound-ms` before any aggregate step runs, and a non-number is refused at the configuration schema layer as `config.value.invalid`. The key carries no static default in `PRODUCTION_DEFAULTS`, so no fixed default overrides the host measurement, and `.jaiship/config.yaml` is unchanged. |
| `verify.max-concurrent-gate-batteries` | integer >= 1 (catalog type `number`) | `2` | The maximum number of lifecycle quality-gates recorder batteries (`verify gates <ref> --quality-gates`) running at once on one host root. The shipped default 2 applies under an absent `verify` branch or a partial `verify` declaration; a declared integer >= 1 is honored and governs slot admission, and the waiting line names the limit (the resolved configured value). A declared value that is not an integer >= 1 (zero, negative or fractional) is refused `config.value.invalid` at `verify.max-concurrent-gate-batteries` before any slot acquisition or aggregate start, and a non-number is refused at the configuration schema layer as `config.value.invalid`. The resolved limit governs only the lifecycle recorder: the merge battery, the `--head` read, `verify gate-run` including `--tier full`, a direct `pnpm check` and green-outcome reuse are uncoordinated and unchanged. `.jaiship/config.yaml` is unchanged. |

A per-directory exclusive `.lock` file serializes stale reaping, claiming and
release across recorder processes: the lock records the owner pid and a token,
its acquisition waits up to 30 s, and a lock whose owner pid is dead or an
unparseable lock older than 5 s is stolen through a verified atomic-rename swap
that compares the observed lock content and restores a fresher lock. The
lifecycle recorder admits a run by claiming one numbered slot file `slot-01` to
`slot-<limit>` under `<hostRoot>/gate-battery-slots/` under the resolved host
root with an exclusive create (`wx`, mode 0600) that is itself the admission,
so there is no count-then-claim race; an `EEXIST` moves to the next numbered
slot. Its holder `{ changeRef, pid, acquiredAt }` is published through a
temporary file and atomic rename, so a written holder is complete and visible
in the `heldBy` holder list and the waiting line. Each acquisition first reaps
stale dead-pid holder records whose recorded pid is dead through the injected
process-liveness check, while a live holder pid is never reaped, and reaps a
corrupt or empty holder file only after a 30 s grace (30 000 ms); release
removes the claimed holder file in a `finally` around the aggregate on pass,
fail, timeout and throw. A lock failure or slot-store read or write failure
refuses `verify.gates.unavailable` before the aggregate runs and appends no
`gate.outcome`. When the configured limit of live holders is reached, the
recorder emits exactly one waiting line naming the limit and the holder lane
change refs within 1 s (`GATE_BATTERY_WAIT_LINE_BOUND_MS` 1000 ms), polls no
faster than 5000 ms (`GATE_BATTERY_POLL_INTERVAL_MS`), and records the wait on
its lifecycle `gate.outcome` payload as `waitSeconds`, the optional sixth
wait-record key while the five provenance keys `tier`, `productTreeHash`,
`baseTreeHash`, `toolchainHash` and `reusedFromSha` stay unchanged. The merge
battery, the `--head` read, `verify gate-run` including `--tier full`, a direct
`pnpm check` and green-outcome reuse are uncoordinated and unchanged, so the
rule is a recorder limit and not a host-wide guarantee; different host roots do
not coordinate with each other.

The branch constrains whole-document validity only for consumers that resolve the
merged tree; it is not a validator for this node, because it cannot express the
identifier grammar, the length and cap bounds, or list uniqueness, and the gates
surface never consumes its whole-document outcome for the map. The gates surface
reads exactly that node from the repository-committed document alone — never from
the merged layer tree and never from a system, user-global, repository-local,
environment, or CLI source — by one bounded resolution attempt: at most one
stat-class existence probe plus at most one bounded content read, and zero
content reads when neither a selected nor a committed path exists. A selection
naming a missing or unreadable path is the unusable-selector `config.value.invalid`
refusal, never the undeclared parity path; an unreadable, unparseable, or
defective-node document refuses before any gates source read; a parsed document
without the node is undeclared; and a schema or semantic defect outside the node
is not interpreted. The declaration is consumed by [Verify Gates](feature-verify-gates.md).

`verify.tiers` and `verify.evidence-paths` are validated by the pure domain reads in `packages/core/src/domain/gate-tier.ts`, which own their refusals: the catalog constrains only their shapes, while the step vocabulary, the chain order, the tier membership and the evidence-path grammar are the domain read's own closed rules. `verify.preflight-max-concurrent-commands` is validated by the preflight run's own integer >= 1 domain check, which refuses `config.value.invalid` at that key before any check runs, while the catalog shape already refuses a non-number. `verify.quality-gates-bound-ms` is validated by the pure domain resolver `resolveQualityGatesBoundMs`, which refuses `config.value.invalid` naming the key before any aggregate step runs when the declared value is not a positive integer or exceeds the 2 147 483 647 ms timer ceiling, while the catalog shape already refuses a non-number; an absent key resolves the adaptive bound over green verdict-pass non-timed-out durations with the 3 600 000 ms floor, clamped to the timer ceiling. `verify.max-concurrent-gate-batteries` is validated by the pure domain check `validateGateBatteryLimit` in `packages/core/src/domain/gate-battery.ts`, which refuses `config.value.invalid` at that key before any slot acquisition or aggregate start, while the catalog shape already refuses a non-number, and the shipped default 2 reaches the runtime `maxConcurrentGateBatteries`. At the preflight command envelope an invalid declared cap is refused `config.value.invalid` with its registered config kind (never `fallback.internal`), runs no check, and records a non-admitting `gate.outcome` whose gates each carry verdict `error` and reason `config.value.invalid` while the payload keys stay `gateSet`, `headSha` and `gates`; step-done admission and the workflow `preflightPassed` guard do not read it as passing, and a declared non-default valid cap reaches the runtime `maxConcurrentCommands`. A declare-once projection turns a validated declaration into the ordered plan both `pnpm check:fast` and `verify gate-run` consume.

## The metrics configuration branch

The production catalog declares a typed `metrics` branch with one key:

| Key | Shape | Default | Semantics |
|---|---|---|---|
| `metrics.burn-rate` | `{ threshold, basis, window }` | absent | The burn-rate threshold declaration (schema `delivery.metrics.burn-rate.v1`). `threshold` is a positive number, `basis` is `cost` or `tokens`, and `window` is `<positive-integer>d` at 1..90 days. Absent means undeclared and no default threshold is invented. Every defect — a non-mapping node, a missing or non-positive threshold, an unknown basis, or a non-conforming or out-of-range window — is refused `config.value.invalid` before any telemetry, log, ceremony, transition, or corpus read. |

Like the `verify` branch, the catalog branch constrains whole-document validity for
consumers that resolve the merged tree; it is not the validator for this node,
because it cannot express the positive-threshold rule or the window grammar. The
metrics report reads exactly that node from the repository-committed document alone —
never from the merged layer tree and never from a system, user-global,
repository-local, environment, or CLI source — by one bounded acquisition. An absent
node is the undeclared parity path, a present but unreadable or unparseable
document refuses before any read, and a defect outside the node is not
interpreted. The declaration is consumed by
[Metrics Report and Burn-Rate Alarms](feature-metrics.md).

## The harness configuration branch

The production catalog declares a typed `harness` branch. It carries harness
selection, execution environment, store locations, and the declared
deny-by-default environment allowlist.

| Key | Shape | Default | Semantics |
|---|---|---|---|
| `harness.kind` | string | `opencode` | Selected harness; the closed set is `opencode` and `claude-code`. An unknown value is `config.value.invalid` naming `harness.kind`; no adapter is constructed and no kind is silently defaulted. |
| `harness.execution.kind` | string | `host` | Execution-environment kind; the closed set is `host`. An unknown value is `config.value.invalid` naming `harness.execution.kind`. |
| `harness.mode` | string | `managed-background-service` | The declared integration mode; the closed set is `per-invocation-private-server` (`--standalone`), `managed-background-service` (client `run`/`session` without `--standalone`, reusing the harness-owned shared background service), and `running-server-client` (`--server`/`api`). Omitted resolves the default with the `defaults` origin and a declared value resolves `configured`; an unknown or wrong-typed value is `config.value.invalid` naming `harness.mode` and is never silently defaulted. `managed-background-service` (the delivered default) and `per-invocation-private-server` (selectable with `--standalone`) are supported; `running-server-client` is declared but refused `harness.mode.unavailable` naming the requested and the supported modes, with no runtime fallback and no ambient inference. |
| `harness.versionWindow` | array of minor-line strings | absent, resolving the shipped `2.3` and `2.2` with origin `shipped` | The declared supported-version window. Absent keeps `HARNESS_SUPPORTED_VERSION_WINDOW.minors` in order with origin `shipped`; a declared list replaces the window with origin `configured`. The list is validated non-empty, at most 16 entries, each matching `^[0-9]{1,3}\.[0-9]{1,3}$`, with no duplicates; any violation is `config.value.invalid` naming `harness.versionWindow`, and an empty list is a refusal rather than an implicit deny-all or accept-all. |
| `harness.stores.opencode.databasePath` | string | `~/.local/share/opencode/opencode.db` | Read-only opencode session-store location, reconciled with the harness's own data directory. A leading `~/` is expanded at the runtime-aware edge against the injected home directory, and the harness's observed `OPENCODE_DB` override wins when the injected environment record carries it (core reads no ambient environment). A non-string or empty path is `config.value.invalid`; an absent resolved path is a classified capture outcome, never an empty capture. |
| `harness.stores.claude-code.sessionDirectory` | string | `.local/state/claude-code` | Read-only Claude Code session-file directory. A non-string or empty path is `config.value.invalid`. |
| `harness.environment` | array of `{ name, optional? }`, `{ name, valueFrom: "record" }`, or `{ name, credentialRef }` | `PATH`, `HOME`, and `DELIVERY_WORK_PATH` required; `TMPDIR` optional | The complete child-environment allowlist. A variable entry carries a name plus the additive `optional` boolean or the additive `valueFrom: "record"` marker; a credential entry carries a name plus a credential reference. Absent or `false` `optional` means required, so an absent value fails the spawn closed with `harness.spawn.variable-missing` naming the variable in `field`; `true` means an absent value is omitted and a present value is forwarded. `valueFrom: "record"` means the value comes from the validated environment record only: the parent environment is never read or consulted for precedence for that name, and absence fails the spawn closed with the same identity. The two markers are mutually exclusive — a record-only entry that is also `optional` is `config.value.invalid` naming the field, never a silent precedence. Both markers are variable-only: a credential entry carrying either, a non-boolean `optional`, a `valueFrom` other than `record`, an extra key, or an unknown key is `config.value.invalid`, and a literal `value` field is `config.secret.forbidden`. The shipped default declares `PATH`, `HOME`, and the injected `DELIVERY_WORK_PATH` as required, `TMPDIR` as optional, and appends the credential entry `{ name: "GITHUB_TOKEN", credentialRef: "github-read" }`, and carries no model variable; the binding entries a lane declares are derived from its binding set and never authored here, so they cannot drift from the profile. No ambient provider-model environment variable is mapped or forwarded. |

An absent branch resolves to the shipped defaults with `defaults` origins. A
declared branch validates against the closed kinds and store-path rules; an
unknown branch key fails exact-key discipline. Credential references resolve
through the credential port at use time and never carry secret material in
configuration. The optional marker is the supported way to declare a variable
that may legitimately be absent, the record-only marker the supported way to
declare a variable whose value must come from the validated record, and neither
applies to a credential entry. The configured-kind registry separately validates that exactly
the two shipped harness kinds are registered, so a vocabulary drift fails
instead of defaulting. See [Harness Adapters](feature-harness-adapters.md).

The lane's read, grep and edit containment adds no configuration key: it is the
top-level `permissions` block in the committed `.opencode/opencode.jsonc`, loaded
by the harness from the lane's worktree, not a product configuration key in this
catalog (TDR-0089 C-1, amended by GH-528 DEC-06). The ordered block keeps the
`external_directory` deny on `*` and the default state-root allows, denies
external access to `~/.jaiship-state/worktrees/*` and `~/.jaiship-state/worktrees/**`
so sibling managed worktrees are external-denied for every seat, allows
external, read and edit access to the repository-shared local scope
`~/.jaiship-state/projects/*/local/*` and `~/.jaiship-state/projects/*/local/**`,
restates `read *.env` ask, `read *.env.*` ask and `read *.env.example` allow
after the state-root read allow so managed worktrees keep the harness secret
ask, and allows edit on the worktree and repository-shared local subtrees after
the state-root edit deny while the rest of the state store stays edit-denied for
coder/pm/contract-author and truthfully overridable by the four edit-* seats
(`readiness-reviewer`, `review-feedback-applier`, `reviewer`, `toolsmith`). The
three local-state scopes — workstation `<hostRoot>`, repository-shared
`<projectStateRoot>/local` and per-change `<changeFolder>/.local` — are derived
from the resolved clone scope and change folder and add no configuration key;
`jaiship context scopes <ref>` exposes them. The shell command and glob pattern
boundary and the per-tool-call bound are carried by the committed OpenCode Plugin
API v2 plugin at `.opencode/plugin/lane-containment.ts`, not by configuration: it
adds no configuration key, no environment variable and no flag, and it imports
no product package. Its `permission.evaluate` hook is a best-effort textual path
guard, not a sandbox, that refuses an escaping `shell` command or `glob` pattern
with session-visible named boundary messages that append ` (token: <token>)`
naming the first escaping token of the winning form (a slash-only token is
classified by its command-segment neighbours as operator-like and left unchanged
or absolute rather than read as a path, braced `${HOME}` and `~<user>`
home-relative forms are refused, and a token whose literal text looks like an
absolute path is still read as a path and refused outside the declared
directories — the token-read-as-a-path limit), and its `tool.transform` wrapper
bounds each tool call at 2,700,000 ms by default (`0` disables, the factory is
the only override) while composing `execCtx.signal`; the bound guarantees the
session-visible error, not that the underlying work stopped; no
`lane.tool-call-bound` key is declared, defaulted or read, and no list tool is
modelled because the harness exposes none. See
[Harness Adapters](feature-harness-adapters.md#lane-containment-permissions) and
TDR-0105.

The committed lane containment also admits reads of the shared host shell-output
pattern `~/.local/share/opencode/shell/<shell-dir>/sh_*.out`. The shared tree is
not session-partitioned across host sessions and sibling lanes and counts vary: non-`sh_*.out` files can exist and are read-denied for the five declaring
standard seats without an appended `read *` allow (`ceo-assistant`, `coder`,
`contract-author`, `pm`, `pr-manager`) and for list-less seats, and are readable
for the six seats appending `read *` allow (`readiness-reviewer`,
`review-feedback-applier`, `reviewer`, `toolsmith`, `external-researcher`,
`image-generator`) as a declared limitation; reads are limited to `sh_*.out`,
shell-tree edits are allowed only for the four edit-* seats appending `edit *`
allow (`readiness-reviewer`, `review-feedback-applier`, `reviewer`, `toolsmith`)
and denied for every other seat (including the two read-only seats
`external-researcher` and `image-generator`, which append `edit *` deny), and
grep reaches the shared tree through the base grep allow. Paths
under `~/.local/share/opencode/` outside the shell tree stay external-denied.

Under lane containment, proactive allowed-location naming keeps roles inside the
allowed locations: every role's context bundle scopes name the three local-state
scopes (`workstation`, `repositoryShared`, `changeLocal` `<changeFolder>/.local`),
per-change scratch is `<changeFolder>/.local`, and `/tmp` and `/tmp/opencode` are
external and refused, so roles use `<changeFolder>/.local` and the three
local-state scopes instead. A harness refusal reads
`Permission denied: external_directory`, its failure header names the target
path, and the message prints no literal directory string. See the TDR-0089
GH-567 amendment.

#### The declared version window and the operator overlay

`harness.versionWindow` is an ordinary typed key: any declarable layer may carry
it, it follows the ordinary merge rule (a list replaces whole), and its effective
value reports its exact winning origin like every other key. The documented
operator path for a workstation-specific harness update is the repository-local
overlay — layer 5, `<repo>/.jaiship/config.local.yaml`, which is git-ignored and
never committed:

```yaml
harness:
  versionWindow: ["2.5", "2.4", "2.3", "2.2"]
```

Editing that file admits a newer harness minor with no product rebuild and no
reinstall. Under `CI=true` the repository-local layer is skipped as
`ci-disabled`, so the shipped default resolves there unless a read layer (the
defaults, a platform file, an operator file, or the repository-committed
document) declares the key; a committed declaration is ordinary configuration and
is read in CI. A rejected value refuses `config.value.invalid` naming
`harness.versionWindow`. The effective window and its origin are consumed by the
harness admission ([Harness Adapters](feature-harness-adapters.md)) and recorded
as evidence by the dispatch records ([Dispatch Engine](feature-dispatch-engine.md)).

## The lane configuration branch

The production catalog declares a typed `lane` branch. It carries the lane
liveness cadence, the per-delivery restart bound, the worktree-lane settings, the
per-repository lane cap, the declared budget, the sync tail's CI bound, the
resume-start bound, and the fresh-lane provisioning bound as policy data. All
eleven keys are policy-as-data. GH-596 adds two environmental gate-stop keys, `lane.environmental-load-threshold` and `lane.environmental-cool-down`, so the branch carries thirteen typed keys; the existing eleven keys, defaults and origins are unchanged (TDR-0097).

| Key | Shape | Default | Semantics |
|---|---|---|---|
| `lane.liveness-interval` | integer milliseconds | `30000` | The lane liveness evaluation cadence. The value must be an integer greater than `0`; a non-integer, zero, or negative value is `config.value.invalid` naming the key. |
| `lane.restart-budget` | integer restarts per delivery | `3` | The per-delivery restart bound. The value must be an integer greater than or equal to `0`; `0` is the valid admit-no-restarts policy. A non-integer or negative value is `config.value.invalid` naming the key. |
| `lane.worktree-root` | path string | unset | The root under which managed lane worktrees are created as `<worktree-root>/<cloneKey>/<ref>`. Unset means the managed default `<hostRoot>/worktrees`, derived at dispatch time from the resolved host state root; an explicit absolute value also nests under `<root>/<cloneKey>/<ref>` where `cloneKey` is the clone identity key (literal `unbound` outside project scope). An empty, blank, or non-string value is `config.value.invalid` naming the key. |
| `lane.disable-worktrees` | boolean | unset | The worktree-lane exception. Unset or `false` keeps worktree lanes on; `true` runs every lane in the invoking checkout byte-for-byte as a composition without worktrees. A non-boolean value is `config.value.invalid` naming the key. A cap above `1` with this key `true` is the worktree guard below. |
| `lane.disable-peak-pausing` | boolean | unset | The automatic-pausing exception. Unset or `false` keeps peak pausing on; `true` composes no in-flight profile-window watch, so behavior is admission gating only, with no stop, park, or episode, and the `lanes` `peakEnforcement.mode` reads `iteration-start-gating`. The watch is composed only for a harness that declares the terminate operation, so a terminate-less harness reads `iteration-start-gating` even with the key unset or `false`. Its effective value is resolved per admitted change; it never rewrites a lane already parked and never disables `dispatch stop`. A non-boolean value is `config.value.invalid` naming the key. |
| `lane.max-concurrent-lanes` | positive integer | `1` | The per-repository lane cap: the resource bound for overlapping admission and the refusal bound for a claim composed without a live-scope reader. A declared-path overlap decision admits a disjoint lane independent of this cap, so the cap alone never serializes disjoint lanes; a live `repo-exclusive` lease still fills every slot. A non-integer, zero, or negative value is `config.value.invalid` naming the key. Raising it remains an operator act. |
| `lane.min-paid-balance-per-lane` | non-negative integer (minor units) | `0` | The declared budget floor. `0` always funds; a positive floor admits a further lane only when a declared balance is at least `floor × (live + 1)`. A non-integer or negative value is `config.value.invalid` naming the key. |
| `lane.paid-balance` | non-negative integer (minor units) | absent | The operator-declared paid balance the floor is checked against. Absent means no declared balance, so a positive floor refuses every further lane. A non-integer or negative value is `config.value.invalid` naming the key. |
| `lane.ci-wait` | integer milliseconds | `1800000` | The sync tail's bounded CI read window. The value must be an integer greater than or equal to `0`; the default of 1 800 000 ms is above the owner's measured ~28-minute gate battery for this repository. A non-integer or negative value is `config.value.invalid` naming the key. |
| `lane.resume-start-bound` | integer milliseconds | `120000` | How long a resumed iteration awaits the resumed run's start before it answers the not-observed outcome. The value must be an integer greater than `0`: four observation cadences at the shipped `lane.liveness-interval` default. It bounds the start wait only and never alters the cadence; a non-integer, zero, or negative value is `config.value.invalid` naming the key. |
| `lane.provisioning-bound` | integer milliseconds | `120000` | The per-child-step bound applied to each fresh lane worktree provisioning child — the lockfile install and the workspace gate build — so the bound is per child step, not per attempt, with a default worst case of about 2 x bound plus worktree add (~240 s). The value must be an integer greater than `0`; an integer-domain violation (zero, negative, or non-integer) is `config.value.invalid` naming `lane.provisioning-bound`, while a non-number value such as the string `'120000'` is refused at the configuration schema layer as `config.value.invalid` without a leaf key (branch-named). |
| `lane.environmental-load-threshold` | finite number greater than `0` | `4` | The absolute 1-minute host-load threshold for an environmental gate stop's eligible-at condition; host load strictly below it (or the cool-down elapsed) makes re-admission eligible. A zero, negative, non-finite or non-number value is `config.value.invalid` naming the key. |
| `lane.environmental-cool-down` | integer milliseconds greater than `0` | `300000` | The cool-down elapsed after an environmental gate stop before re-admission is eligible. A zero, negative or non-integer value is `config.value.invalid` naming the key. |

An absent `lane` branch resolves the shipped defaults with `defaults`
origins. The three exception keys declare no shipped default: their effective
defaults — the managed worktree root `<hostRoot>/worktrees`, worktree lanes on, and peak pausing on — are derived
at the consumption seam, so `lane.worktree-root`, `lane.disable-worktrees`, and
`lane.disable-peak-pausing` stay absent until an operator declares them. The cap
and the CI bound ship as declared defaults (`1` and `1800000`), as do the
resume-start bound (`120000`) and the provisioning bound (`120000`); the floor ships as
`0` and the declared balance stays absent. A cap of `1` bounds a claim composed
without a live-scope reader and the overlapping-admission resource bound; it does
not bound concurrent disjoint lanes, because declared-path overlap decides those. An
unknown key under `lane` fails
`config.key.unknown`; invalid input never silently falls back to the default.
Each default is declared once in the defaults layer. The values are policy data:
resolving the branch starts no scheduler, and the restart gate reads the bound at
evaluation time rather than capturing it at construction.

**Environmental gate-stop keys and the host-load reader (GH-596, TDR-0097).** `lane.environmental-load-threshold` (finite number greater than `0`, default `4`) and `lane.environmental-cool-down` (integer milliseconds greater than `0`, default `300000`) ship as declared defaults in the defaults layer and resolve into `LaneSettings.environmentalLoadThreshold` and `LaneSettings.environmentalCoolDownMs`; invalid values are refused `config.value.invalid` naming the key, `.jaiship/config.yaml` is untouched, and `packages/**` had no host observation before this change. The production composition adds a new host-load reader that reads `node:os.loadavg()[0]`, the absolute 1-minute load average (not normalized per core), injected through `DispatchPorts` beside the injected clock; tests inject the reader and clock and never read ambient load. The eligible-at condition is `hostLoad < hostLoadBelow OR nowMs >= coolDownUntil`. The keys govern the environmental gate stop whose typed `stopCause` and `parkReason` values `environmental` and `non-environmental` carry no `parked:` prefix and stay separate from `QueueParkedReason`, the queue `parked:<cause>` grammar and `STATUS_LANE_PARK_REASONS`; a clean session exit stays terminal except a recorded environmental gate stop selected through the existing `RecordedGateOutcome` shape and `recordedGateOutcomeOf` reader at the lane head after the gate-stop reference instant captured from the injected clock before every harness call, spawn or resume (a composition supplying no instant selects none), with one active stop record carrying `eligibleAt` and lane-scoped `readmissionCount`, the two-re-admission bound (at most two re-admissions), one typed blocker question on the third stop, the additive `gateStop` fact on `dispatch status`, and no `economics.restart` or restart ordinal (the re-admission is not a restart; TDR-0097 amends TDR-0052 C-1/DC-2 and TDR-0049 DC-2 by scoped supersession). The measured reach is 15 timed-out versus 7 failed on 2026-12-17 and 0 versus 8 on 2026-12-18, so a load-induced `aggregate-check-failed` waits for a prompt. The peak-window park and resume path and the gate battery remain unchanged.

**The worktree guard.** `lane.max-concurrent-lanes` greater than `1` together with
`lane.disable-worktrees: true` is refused at configuration validation with the
delivered `config.value.invalid` naming `lane.max-concurrent-lanes`: two lanes
would otherwise share one checkout. The failure is the delivered `ConfigFailure`
shape (location, kind, code; no detail member), the same identity any other
invalid `lane` value raises, and no lane is admitted under the refused
configuration. The declared budget lands in this `lane` rail family rather than in
the provider-profile configuration, so provider selection and model routing are
unaffected ([Provider Profiles](feature-provider-profiles.md)).
See
[Session Lifecycle Economics](feature-session-lifecycle-economics.md),
[Dispatch Engine](feature-dispatch-engine.md#lane-lease-and-admission), and
[Provider Peak Pausing](feature-peak-pausing.md).

## Lane worktree configuration overlay admission (GH-660)

Lane worktree admission applies the allowlisted repository-local admission projection of only the validated `verify.max-concurrent-gate-batteries` integer from the invoking checkout's eligible repository-local override into the admitted worktree's own ignored `<configDirectoryName>/config.local.yaml`. The overlay allowlist is closed and exactly that key (`LANE_WORKTREE_CONFIG_OVERLAY_ALLOWLIST`); no other key is projected. The admission read uses the delivered repository-local eligibility order (`selected-config`, `ci-disabled`, `no-git-root`, `missing`) and current-then-prior repository-local candidate ordering: the current `<gitRoot>/<configurationDirectoryName>/config.local.yaml` wins silently, and the prior `<gitRoot>/<priorConfigurationDirectoryName>/config.local.yaml` is read only when the current file is absent and `priorConfigurationDirectoryName` is supplied. The prior candidate is strictly read-only — never a write target and only the validated scalar value is projected from it. An unreadable or unparseable eligible repository-local file refuses `source-config-invalid` without falling back to the prior candidate, and only the allowlisted value and its real source path cross the read boundary.

Production supplies the delivery composition's eligibility inputs on this lane-admission surface: platform `runtimePlatform()`, `homeDirectory`, `environment`, optional `gitRoot` from `gitRootForConfig()`, `enableSystemConfig true`, `enableUserConfig true`, `enableProjectLocalConfig true`, `configurationDirectoryName` from the brand, optional `priorConfigurationDirectoryName` from declared prior names, the local filesystem, and no `explicitProjectRoot` and no `selectedConfig`. On the lane-admission surface production under `CI=true` still reads an eligible repository-local override because `enableProjectLocalConfig` is true, matching the delivery composition's acquisition; the `config` inspection surface keeps its delivered CI default where `CI=true` skips repository-local as `ci-disabled` unless enabled, and `selected-config` and `ci-disabled` are adapter-injected inputs. Repository-local acquisition and validation stay strict and unchanged: there is no tolerant parsing and no global pruning of repository-local keys, so an unknown ordinary repository-local key still fails `config.key.unknown` on the config surface. The lane admission overlay reads only the allowlisted `verify.max-concurrent-gate-batteries` scalar from the eligible current-or-prior repository-local override through the config adapter, without altering in-checkout configuration behavior.

The raw value is validated by the existing pure `validateGateBatteryLimit`; a non-integer or `< 1` value refuses `invalid-cap` without writing anything. A missing override writes no overlay and leaves the shipped default `2`. The write target resolves strictly inside the admitted worktree. Existing unrelated lane-local values are preserved, an identical existing cap returns `unchanged` with no rewrite, and a conflicting cap, malformed or non-mapping existing YAML, symlink target or config directory, escaped target path, owner uid mismatch, tracked target, unignored target or write failure refuses with its typed reason (`conflicting-cap`, `malformed-existing`, `symlink-target`, `unowned-target`, `tracked-target`, `unignored-target`, `write-failed`) without overwriting the target, creating a partial overlay or leaving a temporary sibling. Ownership, tracked and ignored facts come from local reads only — the worktree git index, `.gitignore`, the configuration directory `.gitignore` and `info/exclude` — with no git child process, network call or new subprocess. The write creates a same-directory exclusive temporary file with mode `0600`, renames it over the target atomically, enforces final mode `0600`, and removes the temporary sibling on any failure. Outcome and refusal text carry state, path and reason only, never the cap value, file contents, credential key or environment value.

The admission outcome is the `LaneWorktreeConfigOverlayFact` (`state` `present`, `unchanged` or `absent`, and `path`) carried on the `DispatchWorktreeProvisioning` worktree success as the `DispatchWorktreeProvisioning` overlay admission fact; the dispatch derives one bounded value-free warning naming only state and target path. The provision, refusal mapping, created-only rollback and warning channel are specified in [Dispatch Engine](feature-dispatch-engine.md#lane-worktrees): a worktree created by this attempt is rolled back, while a reused or adopted worktree stays registered and byte-identical. An in-checkout lane (`lane.disable-worktrees` or a lane with no worktree path) writes no overlay and keeps delivered semantics. After admission the admitted worktree resolves the cap from its own repository-local overlay and no runtime read references the source checkout or another checkout's policy, even after the source checkout is unavailable; existing worktrees keep defaults until their next admission. The security acceptance carrier `tests/acceptance/gh-660-lane-worktree-gate-battery-cap.acceptance.test.ts` covers this projection end to end.

## Related

- [Harness Adapters](feature-harness-adapters.md) adds the typed `harness` branch (selected kind, execution kind, store locations, deny-by-default environment allowlist); a literal value in an allowlist entry is rejected by `config.secret.forbidden`.
- [Session Lifecycle Economics](feature-session-lifecycle-economics.md) documents the `lane` branch (liveness interval and restart budget) and consumes the resolved values as policy data.

## The queue configuration branch

The production catalog declares a typed `queue` branch. It carries the lease
staleness bound and the per-condition-type park recheck cadence as policy data.

| Key | Shape | Default | Semantics |
|---|---|---|---|
| `queue.lease-ttl` | integer milliseconds | `90000` | The lease staleness bound: a lease whose heartbeat age is at or beyond it is stale and its lane capacity stays quarantined and counted against the lane cap until confirmed-finish, kernel-identity-absent, service-manager-report or external-operation provider evidence releases it; a stale same-ref lane lease held by another holder is never taken over on timeout alone (the operator/daemon repo-exclusive claim keeps its evidenced stale takeover). Renewal cadence is derived as `max(1000 ms, floor(ttl / 3))` and is not a key. The value must be an integer greater than `0`; a non-integer, zero, or negative value is `config.value.invalid` naming `queue.lease-ttl`. |
| `queue.park-recheck` | record of integer milliseconds | `provider-window: 60000`, `provider-quota: 300000`, `preemption: 60000` | A dynamic-name record whose valid child names are the closed park condition-type set `{provider-window, provider-quota, preemption}`, never the cause set. A child outside the set is `config.key.unknown`; a non-integer, zero, or negative value is `config.value.invalid`, both naming the full key (`queue.park-recheck.<type>`). An omitted child keeps its shipped default. |

An absent `queue` branch resolves to the shipped defaults with `defaults`
origins, and an unknown key under `queue` fails `config.key.unknown`. The values
are policy data: resolving the branch starts no scheduler and no background
process, the claim reads the TTL at claim time, and the release path resolves
`queue.park-recheck.<condition-type>` when it creates a park. The park pass
re-evaluates an active park only after the interval recorded on that park has
elapsed, so tuning the key changes resume timing for parks created afterwards
with no code change. Deploy expectations are not a `queue` key;
they are the delivered `merge.deploy-expectations`. No capacity, bandwidth, concurrency, or CI-slot key is declared or reserved in the queue branch. See
[Scheduling Engine](feature-scheduling-engine.md).

## Related

- [Harness Adapters](feature-harness-adapters.md) adds the typed `harness` branch (selected kind, execution kind, store locations, deny-by-default environment allowlist); a literal value in an allowlist entry is rejected by `config.secret.forbidden`.
- [Session Lifecycle Economics](feature-session-lifecycle-economics.md) documents the `lane` branch (liveness interval and restart budget) and consumes the resolved values as policy data.
- [Scheduling Engine](feature-scheduling-engine.md) documents the `queue` branch (lease TTL and per-condition-type park recheck) and consumes the resolved values as policy data.

## The daemon configuration branch

The typed `daemon` branch carries eleven keys with shipped defaults. An absent
branch resolves to the defaults with `defaults` origins. An unknown key is
`config.key.unknown`; a non-integer, zero, or negative interval or bound is
`config.value.invalid` naming the key. No invalid input silently falls back.

| Key | Shape | Default | Semantics |
|---|---|---|---|
| `daemon.heartbeat-interval` | integer milliseconds | `5000` | Heartbeat write cadence. |
| `daemon.heartbeat-cycle` | integer milliseconds | `60000` | Collection cycle used for the typed-question surfacing bound and dashboard staleness. |
| `daemon.lock-staleness` | integer milliseconds | `30000` | A lock whose heartbeat age is at or beyond this bound is stale and takeover-eligible. Distinct from the state fence staleness window. |
| `daemon.poll-interval` | integer milliseconds | `60000` | Bounded fallback wake interval when poke and event-log tail are unavailable. |
| `daemon.watch-poll-interval` | integer milliseconds | `5000` | State polling cadence for a watch in declared degraded mode. |
| `daemon.response-timeout` | integer milliseconds | `2000` | Bounded response timeout before a CLI falls back to state. |
| `daemon.subscription-buffer` | integer frames | `256` | Per-subscription bounded frame buffer and the per-connection subscription-count capacity bound; overflow or over-cap refuses/degrades that subscriber. |
| `daemon.frame-max-bytes` | integer bytes | `65536` | Maximum accepted control frame size. |
| `daemon.reconcile-max-lanes` | integer lanes | `200` | Reconciliation bound; excess lanes are reported truncated, never silently dropped. |
| `daemon.transport` | enum | `unix` | `unix` and `stdio` are implemented; `tcp`, `tls`, `ssh`, and `container-pipe` are declared but not delivered and are refused with `config.value.invalid` naming the implemented set. |
| `daemon.socket-path` | string path | `<state-dir>/daemon.sock` | Must resolve inside the state directory; an outside path is `config.value.invalid`. The literal value appears in envelopes and only as the normalized `<state-dir>/daemon.sock` placeholder in goldens. |

## The coordinator configuration branch

The production catalog declares a typed `coordinator` branch. It carries six
integer keys with shipped defaults. An absent branch resolves to the defaults
with `defaults` origins; an unknown key is `config.key.unknown`; a wrong type or
an out-of-domain value is `config.value.invalid` naming the key. The values are
policy data: resolving the branch starts no supervisor.

| Key | Shape | Default | Semantics |
|---|---|---|---|
| `coordinator.stuck-window` | integer milliseconds | `600000` | Time after an expectation before a no-progress coordinator is stuck. Must be greater than `0`. |
| `coordinator.kill-grace` | integer milliseconds | `20000` | TERM-to-SIGKILL grace for the coordinator process tree. Must be greater than `0`. |
| `coordinator.restart-budget` | integer restarts per epoch | `10` | Restart bound for one budget epoch; `0` is the valid admit-no-restart policy. Must be greater than or equal to `0`. |
| `coordinator.resume-context-limit` | integer tokens | `100000` | Context size at or above which a fresh spawn is preferred. Must be greater than `0`. |
| `coordinator.collection-interval` | integer milliseconds | `30000` | One supervision collection cycle and the base of the 2x lease-age fallback. Must be greater than `0`. |
| `coordinator.progress-bound` | integer milliseconds | `300000` | Liveness window in which positive sourced progress vetoes a stuck verdict. Must be greater than `0`. |

The lane keys `lane.liveness-interval` and `lane.restart-budget` are neither
reused nor aliased. See [Coordinator Supervision](feature-coordinator-supervision.md).

The `loop` supervision profile adds **zero** configuration keys and changes no
default. It consumes these same six keys unchanged: `coordinator.stuck-window`
and `coordinator.progress-bound` drive its two-signal verdict,
`coordinator.collection-interval` is its cycle cadence and the base of the
lease-age fallback, `coordinator.kill-grace` is its termination grace,
`coordinator.restart-budget` is its per-epoch restart bound, and
`coordinator.resume-context-limit` is read only if a total-context source exists
(unreachable today). The shell loop's `CEO_LOOP_*` and `CEO_RESUME_TOKEN_LIMIT`
environment knobs are not read by the typed path; five of them map onto these
keys value-for-value, `CEO_LOOP_SLEEP_SECONDS` is replaced by the declared
backoff schedule plus the collection interval, and `MAX_ITERATIONS=0` is replaced
by an unbounded loop. See [Loop Supervision](feature-loop-supervision.md).

The typed dispatch lane reads the `lane` branch policy keys: `lane.worktree-root`, `lane.disable-worktrees`, and
`lane.disable-peak-pausing` are read as policy data and all three stay unset by
default; `lane.max-concurrent-lanes` (default `1`), `lane.min-paid-balance-per-lane` (default `0`), `lane.paid-balance` (absent by default), and `lane.ci-wait` (default `1800000` ms) are read once at composition for the lane cap, the declared budget, and the sync CI bound. The composed dispatch claim supplies the live-scope reader, so the cap is the overlapping-admission resource bound there; a claim composed without that reader keeps the cap as its admission refusal. It consumes the delivered values as policy data:
`lane.restart-budget` (default `3`) as the in-process restart bound,
`lane.liveness-interval` (default `30000` ms) as the liveness cadence and one
half of the lease renewal cadence, `lane.provisioning-bound` (default `120000` ms)
as the per-child-step bound applied to each fresh lane provisioning child (the
install and the build), `lane.resume-start-bound` (default `120000` ms) as the
resumed iteration's start wait, `coordinator.kill-grace` (default `20000` ms)
as the terminate grace and one bound of the peak-pause stop grace, and
`queue.lease-ttl` (default `90000` ms) as the lease staleness bound (stale lane capacity stays quarantined and counted until allowed evidence releases it), the ceiling
on the admission fence wait, and the other half of the renewal cadence
`min(lane.liveness-interval, queue.lease-ttl / 2)`. Its own
`lane.disable-peak-pausing` key decides whether the dispatch composition supplies
the profile-window watch. The terminate grace borrows the
coordinator's signalling constant rather than adding a lane-specific duplicate,
and `coordinator.restart-budget` stays a coordinator value that dispatch does not
read. See [Dispatch Engine](feature-dispatch-engine.md)
and [Scheduling Engine](feature-scheduling-engine.md).

## The poll configuration branch

The typed `poll` branch is a dynamic-name record over the closed platform set
`{github, gitlab, jira}`. Each platform object carries `base-interval`,
`max-interval`, and `min-spacing` as integer milliseconds, defaulting to
`5000`, `60000`, and `1000`. An unknown platform or key is `config.key.unknown`;
a non-integer, zero, or negative value, or a `base-interval` above
`max-interval`, is `config.value.invalid`. A one-shot read is not subject to the
resident backoff state and reads once.

The state-directory scope is the process-environment variable
`<PREFIX>_STATE_DIR`, formed from the brand `environmentPrefix` — whose single
trailing `_` is the prefix separator — plus `STATE_DIR`. The name carries exactly
one underscore between prefix and suffix, so a double-separator spelling is not
honoured and leaves the default in effect. An explicitly set absolute value wins
outright and is never merged with the default; a non-absolute value is
`config.value.invalid`. The default when the variable is unset is
`<home>/<brand.stateDirectoryName>`. No `--state-dir` flag and no
state-directory configuration key exist.

The rule is implemented once, in the app-tier state-scope policy
(`packages/core/src/app/state-scope.ts`), and every surface consumes it. The
resolved directory is the **host root**: the delivery store and every other
clone-owned artifact lives under `<host root>/projects/<clone identity>`, and
the owner-hold marker and the host index stay at the host root. The store honours
the override. The daemon composition consumes the same policy: its store, lock,
settings, socket, and supervisor scope are the clone state root, and an
unresolvable host root — no override and no home — is the classified scope
refusal, so the mounted family answers `config.value.invalid` instead of deriving
a root-level path. The supervisor unit writes
its `Environment=` binding under the same name, so the installed unit and the
policy agree on the scope. See [Resident Dispatch
Daemon](feature-resident-daemon.md) and [Repositories and the Host
Overview](feature-projects.md). The owner-hold marker is resolved at the host
root; its contract is in [Scheduling Engine](feature-scheduling-engine.md).

### The authoritative namespace (GH-365)

This repository's committed repository layer is `<repo>/.jaiship/config.yaml` (the brand-derived `<configDirectoryName>/config.yaml`); the prior configuration path is read only through the declared compatibility input. The loaded-path guarantee: whenever the current file exists it is the loaded file, the prior file is not read (never opened) and emits no notice, and every value's origin names the current path; a prior-only world reads the prior file as that same layer and emits exactly one `config-read` notice naming both paths. A legacy input is reported only when it is read, and a presence-only skip is silent. The prior-identity notice carries exactly three read reasons — `config-read`, `state-read`, and `override-read` — at most one line per reason per composed program, on stderr in every mode, never in a payload, and never changing an exit code; a migrated checkout and host emit none.

The pre-freeze compatibility mapping is bounded: a legacy-prefixed name maps only when its mapped current name is a declared catalog key; every other legacy name is left untouched — not an error, not a value, not a notice. The one declared exception is the pre-freeze working-name override (the variable named by the shim registry), read at the entrypoint/edge raw-environment seam before brand and prefix derivation and applied to the current `<environmentPrefix>WORKING_NAME` channel; it is excluded from the configuration layer's unknown-name strictness and adds no configuration key.

## The compaction configuration branch

The production catalog declares a typed `compaction` branch after `poll`. It
carries the lifecycle soft context-compaction policy as data; resolving the
branch starts no observer, adapter or port, and the three qualifying lifecycle
boundaries consume it through their boundary seams
([Workflow Family](feature-workflow-family.md), [Finding Life Cycle](feature-finding-lifecycle.md)).

| Key | Shape | Default | Semantics |
|---|---|---|---|
| `compaction.enabled` | boolean | `true` | The branch-level enable switch. A resolved `false` is opt-out for that scope. |
| `compaction.soft-limit-tokens` | number (schema-typed) | `120000` | The context-usage soft limit in tokens. The schema accepts any number; `resolveCompactionSettings` requires a positive finite integer. |
| `compaction.boundaries.phase` | boolean | `true` | Enables the `phase-boundary` evaluation (final-step `step done`). |
| `compaction.boundaries.workflow` | boolean | `true` | Enables the `workflow-boundary` evaluation (successful `workflow next`). |
| `compaction.boundaries.review` | boolean | `true` | Enables the `review-boundary` evaluation (successful `review verdict`). |
| `compaction.roles.<role>` | record of optional `enabled` (boolean) and `soft-limit-tokens` (number) | empty | Per-role scope override; each declared field overrides only that field. |
| `compaction.profiles.<profile>` | record of optional `enabled` (boolean) and `soft-limit-tokens` (number) | empty | Per-profile scope override; each declared field overrides only that field. |
| `compaction.models.<model>` | record of optional `enabled` (boolean) and `soft-limit-tokens` (number) | empty | Per-model scope override; each declared field overrides only that field. |

An absent branch or absent key resolves the shipped defaults (`enabled: true`,
`soft-limit-tokens: 120000`, all three boundaries `true`, and empty `roles`,
`profiles` and `models` maps) with `defaults` origins.

**Schema split versus branch resolver.** `resolveConfig` and the generated
schema own shape and type validation only: a wrong-typed compaction field
(`compaction.soft-limit-tokens` declared as a string, a non-boolean flag, a
non-object map) fails `config.value.invalid`, and an unknown key under
`compaction`, `compaction.boundaries` or a `roles`/`profiles`/`models` entry
fails `config.key.unknown`; both refusals are by code with no key name and carry
the source layer. The schema accepts numeric zero, negative and fractional soft
limits. `resolveCompactionSettings(values, origins, scope)` then validates the
whole branch fail closed, naming the dotted path (and the origin layer, file and
line when present): an unknown key is `config.key.unknown` naming the dotted
path, and a non-boolean `enabled`/boundary flag or a non-positive, fractional,
non-finite or non-number `soft-limit-tokens` on the base or a scope entry is
`config.value.invalid` naming `compaction.soft-limit-tokens` or the dotted
`compaction.roles.<role>...`, `compaction.profiles.<profile>...` or
`compaction.models.<model>...` key.

**Scope selector.** `resolveCompactionSettings(values, origins, scope)` takes
an optional selector `{ role?, profile?, model? }` and applies matching map
entries field by field in **model over profile over role over base** order:
each matching entry overrides only the fields it declares (`enabled` and/or
`soft-limit-tokens`), an absent selector field or an unmatched map entry is
skipped, and a resolved `enabled: false` opts that scope out. The resolver
returns the resolved `{ enabled, softLimitTokens, boundaries, roles, profiles,
models }` shape; it performs no I/O and reads no ambient state.

**Declared repository policy (GH-566, TDR-0101).** This repository's committed
`.jaiship/config.yaml` declares the delivery seats' lifecycle compaction policy:
`enabled: true`, all three boundaries `true`, base
`compaction.soft-limit-tokens: 200000`, roles `coder`, `contract-author`,
`doc-syncer`, `acceptance-author`, `pre-code-reader` and `reviewer` at
`220000`, and `roles.pm` at `200000` as explicit parity. The shipped defaults
in `packages/core/src/config/defaults.ts` stay unchanged at `120000` with
empty override maps. `resolveCompactionSettings` applies base then
role/profile/model: the role-less workflow boundary resolves the base `200000`
(`compaction.roles.pm` can never match a workflow boundary), the review
boundary passes the reader role `pre-code-reader` or `reviewer` so
`readiness-reviewer` maps to `pre-code-reader` and resolves `220000` with no
`readiness-reviewer` key declared, and `step done` reaches `coder`,
`doc-syncer` and `acceptance-author` at `220000` while `roles.contract-author`
is declared config parity only (`step done --role contract-author` is refused
and no phase executor can be `contract-author`).

**Artifacts and regeneration.** The `compaction` branch joins the catalog's
generated artifacts: a source change requires regenerating
`packages/core/dist/config/config.schema.json`,
`packages/core/dist/config/defaults-positions.json` and
`packages/core/dist/config/schema-sources.json` through the core build
(`pnpm build`, also run by `pnpm typecheck`'s `pretypecheck`) before the
`exports-parity` and `config-default-positions` checks run; no artifact is
hand-edited. Under a validated invocation — a root `pnpm check` run whose root
marker is lazily opened by the first package build hook through the helper's
open-root logic under the nearest ancestor pnpm `check` process (there is no
root `precheck`, because pnpm suppresses it under the committed `check` body
containing `changeset-precheck.ts`, and `postcheck` closes the marker), or a
recorder split-step run carrying its recorder-owned invocation marker and
`JAISHIP_BUILD_INVOCATION_TOKEN` — the core build runs through the
invocation-scoped validated package build helper `scripts/gate/build-once.ts`:
digests are computed only inside a validated invocation; it skips only when
core's recorded input digest (core sources, `pnpm-lock.yaml`, manifests,
tsconfigs and generated config inputs) and `dist/` output digest match exactly
with all outputs present, and it regenerates `config.schema.json`,
`defaults-positions.json` and `schema-sources.json` with the same original
command whenever any input changes, an output is missing or corrupt, or a
build fails; fingerprints are recorded only after a successful build.
Standalone `pnpm build` and `pnpm typecheck` invocations with no validated
parent marker always run the core build without digest work, and unrelated,
stale or foreign markers never authorize reuse. The marker scratch base
resolves from the target workspace repository root
(`<targetRepoRoot>/tmp/tmpdir/build-once-invocations/` when git-ignored and
`<resolved git-dir>/jaiship-build-once-invocations/` in an adopter repository
whose `tmp/` is not git-ignored), never a subdirectory cwd or the host state
root, and no persistent cross-invocation cache, daemon or network exists. Marker
and owner discovery reads Linux `/proc`; where `/proc` is unavailable no marker
opens, one bounded fallback log line states marker discovery is unavailable,
and every package build runs directly with no silent behavior. The keep outcome
is backed by paired measurement on the real committed non-stubbed twenty-one-step
`pnpm check` entry point (lazy root marker open and postcheck close) and the
production `runAggregate` split-step recorder entry point with production-minted
markers against the diff-pinned direct-build candidate, with the disclosed
driver and recorded outcome `keep` in the change's committed measurement.md.

## The resources configuration branch

The production catalog declares a typed `resources` branch after `compaction`,
holding the opt-in resource-accounting policy as data. Resolving the branch
starts no sampler, timer or store; the single core declaration — the pure
reader `resolveResourcesSettings` with its `RESOURCE_DEFAULTS` export — and the
composition guard `resolveResourceConfig` validate the domain and refuse
invalid input before any work begins, and adapters compose that one resolver
and one shared sampler rather than restating validation, defaults or loops. The
production tier runner, battery entries and CLI gate commands (`verify gates`,
`verify gate-run` and the `--quality-gates` recorder) resolve the branch before
work and, when enabled, wire the host-local resource store, an epoch
`Date.now()` clock and an active-only worker-thread sampler that ticks under
blocking `spawnSync` steps; the default host-facts reader is host-wide and
process-tree inclusive (CPU-time total and memory-used bytes behind the
injected seam) and the reader and sampling loop are one shared host-facts
reader and sampling loop implementation across main and worker threads. The
sampler boundary-clips and flushes intervals at every active span start/end
transition including the closing flush at span end so sequential sibling steps
receive unique per-step facts; nested parent/child gate/step spans aggregate
gate facts without double counting while genuinely concurrent non-ancestor
overlaps are shared with pre-cap overlap detection and unclosed spans bounded
to the observed horizon; production worker spans flush unclosed on exit and
signal. Sink appends serialize per sink through a short bounded lock wait with
early refusal on a fresh foreign lock and stale-lock reclamation; at the real
default `maxBytes` bound a full sink retires a batch of oldest records in one
atomic replace so appends stay amortized and batched, with rejected writes
counted and lost writes tracked as zero under serialization, and persisted
rejected, lost, retired and truncated counters surface in the metrics
`resources` omissions.

| Key | Shape | Default | Semantics |
|---|---|---|---|
| `resources.enabled` | boolean | `false` | The opt-in switch. Default off: worker and gate paths start no sampler, append or create nothing, and stay byte-identical; `metrics` gains only the additive tenth `resources` key and digest block. |
| `resources.sampleIntervalMs` | positive safe integer | `1000` | The host sample interval in milliseconds. Sampling starts only while at least one resource span is active. |
| `resources.retentionDays` | positive safe integer | `7` | Records whose instant is older than this many days are retired when the sink appends. |
| `resources.maxBytes` | positive safe integer | `16777216` | The sink byte bound. At the bound an append retires a batch of oldest records (about one sixteenth of the bound, capped at 1 MiB) in one atomic replace with a counted truncation, restoring append-only headroom so appends stay amortized and batched. |

An absent branch or absent key resolves the shipped defaults with `defaults`
origins. A non-boolean `enabled`, a non-positive, fractional, non-finite or
non-number interval, retention or byte bound is refused `config.value.invalid`
naming `resources.<field>` (the schema layer owning the non-number type split),
and an unknown child key is refused `config.key.unknown` naming
`resources.<key>`. The invalid-branch refusal runs before a sampler, sink or
span is created. The branch contributes five configuration keys — its branch
node plus the four leaves — for 169 ordinary production catalog keys (including the additive `credentials`, `bindings` and `integrations` branches after `resources` and the `lockClasses` branch after `surfaceMap`); this
repository's `.jaiship/config.yaml` declares no `resources` branch, so the
repository configuration stays unchanged. The sink, sampler,
span records, retention and privacy boundary are specified in
[Harness Telemetry v2](feature-telemetry-v2.md) and [State Layer](feature-state-layer.md);
the additive `metrics` section is specified in
[Metrics Report and Burn-Rate Alarms](feature-metrics.md).

## The archive configuration branch

The production catalog declares a typed `archive` branch after `poll`. It
carries the two keys that gate the post-landing archive tag:

| Key | Shape | Default | Semantics |
|---|---|---|---|
| `archive.enabled` | boolean | `true` | Gates the post-landing archive tag; a resolved `false` suppresses the tag and names the disabling layer in the merge report. |
| `archive.sign` | boolean | `false` | Requests a signed annotated tag; an absent signer fails closed without creating a tag. |

Both keys are booleans with `env: true` and CLI flags (`--archive-enabled` and
`--archive-sign`), so they resolve across the file, environment and cli layers.
A wrong type or an unknown key under `archive` is refused `config.value.invalid`
by the schema before merge. `ConfigNodeOrigins` records the winning layer for
each key and names the layer that disabled archiving.

## The message configuration branch

The typed `message` branch declares the two settings the message service reads.

| Key | Shape | Default | Semantics |
|---|---|---|---|
| `message.templates.version` | number | `1` | The override document's version, carried so a reader can tell one override generation from another. |
| `message.templates.templates` | record of template overrides | empty | A dynamic-name record whose child names are the shipped template ids (`step.done.v1`, `contract.written.v1`, `landing.squash.v1`, and so on) and whose values override one template each. |
| `message.trackerPrefixes` | array of strings | empty (the shipped `GH` set applies) | The tracker prefix set the single-change-ref rule reads; a prefix that is not an uppercase key is refused by `message lint`. |

A template override is a closed object: an optional `operation`, an optional `channel`, an optional `subject` (a type source, an area source and an ordered summary list whose items may carry `from`, `const`, `transforms`, `parts` and `separator`), an optional `body` of ordered sections, an optional `trailers` list of `{key, from, when, join}` mappings, and optional `limits`. The catalog declares only that shape; the pure resolver owns the semantics.

The override resolves over five layers, lowest to highest: the shipped defaults, user-global, product, repository-committed and repository-local. A `message.templates` document is read from the user-global, repository-committed and repository-local configuration layers; the system, environment and CLI layers are not read for it. The product layer sits between user-global and repository-committed and is supplied only when the repository belongs to a product registry, so a repository with no product skips it silently. Per template and per channel, `subject` and `limits` deep-merge over the next layer while `body` and `trailers` replace it whole, so a layer can reorder or drop a section without a merge surprise. An override that names an id no shipped template carries is reported by `message lint`, never applied. `jaiship message show <operation>` prints the effective template and the winning layer, and `--layers` prints every declaring layer with the templates it contributes and each template's contributed override diff; `--effective` names the default effective resolution explicitly.

The service the branch feeds is specified with the commit primitive in [Commit Primitive](feature-commit-primitive.md): the typed context, the shipped registry, the pure renderer, the validator and its limits.

## The lock-class configuration branch

The production catalog declares a typed `lockClasses` branch under the schema identity `delivery.lock-classes.v1`. Its closed key set is `schemaVersion`, `hard` and `soft`: `hard` and `soft` are lists of repository-relative POSIX path patterns validated by the shared surface-map pattern grammar (no leading or trailing slash, no backslash, and `**` only as a whole segment), and any unknown key or wrong schema identity is refused `config.value.invalid` naming the field.

The shipped `.jaiship/config.yaml` table declares the frozen hard lifecycle-core pattern set (thirty patterns) and the fifteen soft shared-file paths. The table is read at the merge base, never from the working tree; resolution is hard match over soft match over default hard, a declared glob or folder is conservatively hard unless only soft can match it, and an absent or unreadable merge-base table falls back to all-hard with a non-gating warning. A contract path can only escalate a soft configured path to hard through `lock: hard` with a required non-empty `lockReason`; a contract can never demote a hard path to soft. The consumer contract is in [Change Contract](feature-contract.md).

## Related

- [Commit Primitive](feature-commit-primitive.md) documents the typed `commit.phaseCommit` branch and the message service the `message` branch configures.
- [Workflow Family](feature-workflow-family.md) and [Finding Life Cycle](feature-finding-lifecycle.md) render their writes through that service.
