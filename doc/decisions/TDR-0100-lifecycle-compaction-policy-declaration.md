---
id: TDR-0100
decision_type: tdr
status: Proposed
created: 2026-12-26
decision_date: null
last_updated: 2026-12-26
summary: "GH-566: the repository declares its lifecycle soft context-compaction policy in committed `.jaiship/config.yaml` (enabled true; all three boundaries true; base `soft-limit-tokens: 200000`; roles `coder`, `contract-author`, `doc-syncer`, `acceptance-author`, `pre-code-reader` and `reviewer` at 220000; `roles.pm` 200000 as explicit parity; `packages/core/src/config/defaults.ts` unchanged at 120000 with empty override maps). Workflow boundaries are role-less and resolve the 200000 base, so `compaction.roles.pm` never matches them; review boundaries pass the reader role (`pre-code-reader` or `reviewer`), so `readiness-reviewer` maps to `pre-code-reader` at 220000 and no `readiness-reviewer` key is declared; `step done` reaches `coder`, `doc-syncer` and `acceptance-author` at 220000 and `roles.contract-author` is config parity only. A read-only opencode usage observer (`createCompactionUsageObserver`, `packages/adapters/src/harness/compaction-usage-observer.ts`) opens the observed store query-only, scans at most 32 newest candidate message rows of trimmed `OPENCODE_SESSION_ID` (current `session_v2`/`session_message` WHERE session_id = ? AND type = 'assistant' ORDER BY seq DESC LIMIT 32, else legacy `session`/`message` WHERE session_id = ? ORDER BY time_created DESC, id DESC LIMIT 32), parses only the data JSON tokens object, skips non-assistant rows (legacy parsed data.role present and not 'assistant'), in-progress rows (for example time.streamed without time.completed or tokens, including a trailing token-less row) and incomplete or invalid five-class token rows, selects the newest completed assistant usage row whose input, output, reasoning, cache.read and cache.write are all finite non-negative integers, sums those five classes, returns unavailable only when no candidate in the bounded window qualifies, never fabricates a count or projects content, and is wired through `createProductionCompactionSeam` with no `CompactionPort`, so above-limit boundary writes return `data.compaction` directives and append trigger-only host-local telemetry. Doctor appends the additive closed reason `compaction-policy-absent` immediately after `owner-hold` (24 reasons), derives `declared` from any `compaction`/`compaction.*` origin whose layer is not `defaults`, emits the four-reason precedence `observed`, `park-active`, `compaction-policy-absent`, `owner-hold`, `announcement-recorded` when `compaction-policy-absent` is emitted (with `announcement-recorded` yielding when all five co-occur), keeps the base otherwise-ok order `observed`, `park-active`, `announcement-recorded`, `owner-hold` and identical machine and human bytes when `compactionPolicy` is declared true or absent, and keeps the whole-segment detail clamp order with the segment `; compaction policy not declared (compaction)`. Retro appends `compaction-telemetry` as the ninth evidence source after `context-trace`, with present and classified-absence payload schemas, trigger-only per-boundary counts in declared order and never inferred below-threshold evaluations. The in-force defaults of OQ-01, OQ-02 and OQ-03 are recorded; the status stays Proposed and owner acceptance is reserved at the GH-566 pull-request review."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os lifecycle compaction policy declaration (committed `.jaiship/config.yaml`), harness adapter usage observer, production compaction seam, doctor missing-policy annotation and retro compaction-telemetry evidence source"
decision_scope: repo
review_date: null
ados_distribution: internal
business_impact: "Delivery-seat sessions declare explicit context soft limits instead of relying on the shipped adopter default, so above-limit lifecycle boundaries can recommend compaction and emit auditable host-local telemetry, doctor names an undeclared policy without failing a healthy environment, and retro evidence can count triggered boundaries. Shipped product defaults for every adopter stay unchanged."
customer_impact: "An operator running this repository gets boundary directives at the declared per-seat soft limits and a doctor annotation when the compaction policy is absent from the committed configuration; other adopters keep the unchanged 120000 shipped default and see no doctor annotation when they declare their own policy or leave the shipped defaults absent."
classification:
  domains: [architecture, config, tooling, observability]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: easy
  stakes: medium
  urgency: medium
  uncertainty: medium
  blast_radius: team
  recurrence: recurring
governance:
  driver: "@decision-advisor (GH-566 contract DEC-01 to DEC-07 and OQ-01 to OQ-03 route the declared policy numbers, scope mapping, read-only usage observer, doctor declaration predicate/bounds and retro source here; this record)"
  decider: "Juliusz Ćwiąkalski — human acceptance at the GH-566 pull-request review; AI does not accept this R2 record"
  contributors:
    - "@pm (GH-566 ticket intake, M6 scope, the three published questions and their in-force defaults)"
    - "@contract-author (GH-566 contract revisions 4 and 7: DEC-01 to DEC-07, OQ-01 to OQ-03, AC-01 to AC-08, VFACT-01 to VFACT-14, PROOF-01 to PROOF-16, TC-01 to TC-15, PH-01 to PH-03)"
    - "@readiness-reviewer (Definition-of-Ready rounds 1 and 2: RFIND-01 non-defaults declaration predicate, RFIND-02 reason precedence/cap and detail clamp order, RFIND-03 contract-author parity-only wording, RFIND-04 risk entries, RFIND-05 doctor command reference page)"
    - "@decision-advisor (repository analysis of the compaction branch resolver, boundary scopes, production seam, doctor vocabulary and retro sources; this record)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-566 pull-request review)"
  performers:
    - "@coder (GH-566 PH-01 declared policy and read-only observer; PH-02 doctor annotation and retro source)"
    - "@doc-syncer (GH-566 PH-03 TDR-0100, reconciled specs, doctor command reference page, change-lifecycle guide, doc-conformance pins and changeset)"
    - "@pm (orchestration, lifecycle state and owner acceptance at the pull request)"
  informed:
    - "Delivery seats (coder, contract-author, doc-syncer, acceptance-author, pre-code-reader, reviewer, pm) reading the repository compaction policy"
    - "Operators reading the doctor provider check and retro compactions telemetry evidence"
    - "Future changes of the harness hard limit or session resume after compaction (GH-558)"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, critic, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "The delivered `STEP_ROLES`, `CONTRACT_EXECUTORS` or `REVIEW_READERS` sets change: re-read the scope mapping and declared role keys rather than assuming a role matches a boundary."
  - "The workflow boundary starts supplying a role: `compaction.roles.pm` or another role-key policy may become effective, and the role-less base-limit rule is re-decided."
  - "The review boundary supplies a role other than the reader (`pre-code-reader`/`reviewer`), or `readiness-reviewer` becomes a review reader: the `readiness-reviewer` mapping to `pre-code-reader` is re-read and the role keys re-declared."
  - "The read-only usage observer source, token formula or store generation changes (for example a new opencode message table, a new token class or a session column), or fabrication/read-only discipline is questioned: this record's observer rule is re-decided before the change."
  - "The doctor reason precedence, the four-reason cap, the `DOCTOR_MAX_DETAIL_CHARS` bound or the detail clamp order changes, or another additive annotation co-occurs: the precedence/cap and clamp rules are re-decided together and the doc pins updated."
  - "The production configuration read stops seeding `PRODUCTION_DEFAULTS.compaction` with `defaults` origins, or `compaction` origins change shape: the non-defaults declaration predicate is re-verified."
  - "The retro evidence source list, compaction payload schemas or absence reasons change, or a store is made to record below-threshold evaluations: the ninth-source rule and trigger-only counting are re-decided."
  - "The shipped defaults in `packages/core/src/config/defaults.ts` are proposed to change for every adopter: that is a separate policy decision, not a repository declaration change."
  - "A `CompactionPort` is attached in production or a harness compaction operation is proposed: that reopens NG-01 and the harness hard-limit/session-resume scope (GH-558)."
  - "The owner answers OQ-01, OQ-02 or OQ-03 differently before acceptance: the in-force default and its consequences are re-decided."
links:
  related_changes: ["GH-566", "GH-532", "GH-556", "GH-558"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/changes/2026-12/2026-12-26--GH-566--declare-lifecycle-compaction-policy/chg-GH-566-contract.yaml"
    - "doc/changes/2026-12/2026-12-26--GH-566--declare-lifecycle-compaction-policy/chg-GH-566-open-items.yaml"
    - "doc/changes/2026-12/2026-12-26--GH-566--declare-lifecycle-compaction-policy/chg-GH-566-pm-notes.yaml"
    - "doc/spec/features/feature-config-layer.md"
    - "doc/spec/features/feature-harness-adapters.md"
    - "doc/spec/features/feature-workflow-family.md"
    - "doc/spec/features/feature-finding-lifecycle.md"
    - "doc/spec/features/feature-telemetry-v2.md"
    - "doc/spec/features/feature-retro-pipeline.md"
    - "doc/spec/features/feature-doctor.md"
    - "doc/guides/change-lifecycle.md"
    - "doc/planning/oss-tooling/milestones/m1/commands/doctor.md"
  contracts:
    - ".jaiship/config.yaml"
    - "packages/core/src/config/defaults.ts"
    - "packages/core/src/contracts/compaction.ts"
    - "packages/core/src/domain/compaction.ts"
    - "packages/adapters/src/harness/compaction-usage-observer.ts"
    - "packages/adapters/src/harness/index.ts"
    - "packages/adapters/src/host/compaction-telemetry-store.ts"
    - "packages/core/src/contracts/doctor.ts"
    - "packages/core/src/domain/doctor.ts"
    - "packages/core/src/contracts/retro.ts"
    - "packages/core/src/domain/retro.ts"
    - "packages/cli/src/production.ts"
    - "packages/cli/src/commands/doctor.ts"
    - "packages/cli/src/edge.ts"
    - ".changeset/gh-566-declare-lifecycle-compaction-policy-minor.md"
  diagrams: []
  decisions: ["TDR-0094", "TDR-0083"]
  experiments: []
  metrics: []
  roadmap_items: ["M6"]
---

# TDR-0100: Declare the Lifecycle Compaction Policy for the Delivery Seats — Repository Configuration, a Read-Only Usage Observer With No Port, a Doctor Missing-Policy Annotation, and a Ninth Retro Evidence Source

> **Traceability.** Change GH-566 (milestone M6: Efficient change delivery), a `feat`. The ticket names the policy numbers as the change's decision record and the contract routes the declaration, scope mapping, observer, doctor annotation and retro source here (DEC-06, AC-07). This is the record's first reading, written on 2026-12-26 from contract revision 7. It is `Proposed`; `decision_date` stays null and the status flip is reserved to owner acceptance at the GH-566 pull-request review, not to delivery commits. No existing record is superseded or edited. The record decides; the delivery carries the policy, observer, annotation and retro source as its declared work.

## Context

**The delivered seam.** Lifecycle-aware soft context compaction was delivered by GH-532 as a typed `compaction` configuration branch with a pure fail-closed resolver and three qualifying lifecycle boundaries (`phase-boundary` on final-step `step done`, `workflow-boundary` on successful `workflow next`, `review-boundary` on successful `review verdict`). Observation and invocation are two separate injected seams: an observation-only `CompactionUsageObserver` and an invocation-only `CompactionPort` in `packages/core/src/contracts/compaction.ts`, with the policy evaluator in `packages/core/src/domain/compaction.ts` (GH-532; VFACT-03, VFACT-05). The shipped defaults in `packages/core/src/config/defaults.ts` are `enabled: true`, `soft-limit-tokens: 120000`, all three boundaries `true`, and empty `roles`/`profiles`/`models` override maps (VFACT-03).

**No declared repository policy and no production observer.** Committed `.jaiship/config.yaml` declared no `compaction` branch, so the repository evaluated the shipped defaults only. The production compaction seam resolved policy and wired the host-local telemetry sink but attached no live usage observer and no compaction port, so production observed no usage and fabricated no token count; no boundary could return a `data.compaction` directive or emit a telemetry record (VFACT-02, VFACT-05). The host-local telemetry store at `<state root>/compaction-telemetry/<REF>/compaction-telemetry.jsonl` under `delivery.compaction.telemetry.v1` existed with trigger-only emission and modes `0700`/`0600` (VFACT-05).

**Boundary scopes are concrete.** `step done` resolves role from explicit `--role`, else the phase executor, else `coder`; the reachable step roles are `STEP_ROLES`/`CONTRACT_EXECUTORS` (`coder`, `doc-syncer`, `acceptance-author`), and `step done --role contract-author` is refused. `workflow next` supplies only seam `profile`/`model` and no role. `review verdict` supplies role = reader from `REVIEW_READERS` = `['pre-code-reader', 'reviewer']`; `readiness-reviewer` is not a review reader (VFACT-04). `resolveCompactionSettings(values, origins, scope)` applies matching role/profile/model entries in model-over-profile-over-role-over-base order (VFACT-03).

**Doctor vocabulary and bounds.** Doctor has five checks, eleven evidence sources, four outcomes and 23 closed reasons; `owner-hold` sits immediately after `park-credential-cause` and annotates an otherwise-ok provider check with no evidence source, fix hint, condition-catalog entry, verdict, summary or exit change. `DOCTOR_MAX_EVIDENCE_REASONS` is 4, `DOCTOR_MAX_DETAIL_CHARS` is 200 and `OWNER_HOLD_MAX_REASON_CHARS` is 160 (VFACT-08, VFACT-14). `resolveConfig` always seeds `PRODUCTION_DEFAULTS.compaction` into values with origin layer `defaults`, so a declared branch in a file source replaces those origins with its file layer while a defaults-only configuration leaves only `defaults` origins (VFACT-13).

**Retro evidence.** The retro pipeline had eight delivered evidence sources ending `spend-telemetry` then `context-trace` eighth, with optional `readContext` joining the default source list only when defined; report keys were `{level, findings[], followThrough[], evidenceRefs[]}` plus optional `spend` and `context` sections (VFACT-09).

**Questions and in-force defaults.** Three scope questions were published as typed questions and are in force with their defaults until the owner answers: Q1/OQ-01 usage observer scope, Q2/OQ-02 deterministic in-change criteria versus post-merge trend, Q3/OQ-03 repository configuration versus shipped defaults (VFACT-01, OQ-01..OQ-03).

## Problem Framing (Clarified)

The ticket asks for boundary compaction to take effect for this repository's delivery seats, doctor to name an absent compaction policy, and compaction telemetry to reach retro evidence. Three facts split that ask into decidable questions:

1. **Where does the policy live, and what do the numbers mean at each boundary?** Putting the numbers in committed `.jaiship/config.yaml` leaves every adopter's shipped default unchanged, but the actual boundary scopes are not the ticket's role names: `workflow next` has no role, the review reader is not `readiness-reviewer`, and `contract-author` is not a reachable `step done --role`. The mapping must be recorded rather than papered over with keys that can never match.
2. **How does production observe usage without adding a port or fabricating counts?** Policy declaration alone cannot make a boundary return a directive or write telemetry while production attaches no observer. The observer must be read-only, scan a bounded window of the invoking session's newest candidate message rows and select the newest completed assistant usage row carrying a complete five-class token set, serve only closed absence reasons and never fabricate.
3. **How are the doctor annotation and retro source added without changing healthy output or inventing evaluations?** Doctor already fills its four-reason cap and has a whole-segment detail clamp; retro already has eight sources and explicit classified-absence patterns. Each addition must have explicit precedence, clamp order, bounds and absence rules that leave existing cases byte-identical.

## Constraints (Hard Requirements)

### C-1: The declared repository policy uses the exact numbers while shipped defaults stay unchanged

- **Statement:** Committed `.jaiship/config.yaml` declares the `compaction` branch with `enabled: true`, `boundaries.phase`, `boundaries.workflow` and `boundaries.review` all `true`, base `soft-limit-tokens: 200000`, roles `coder`, `contract-author`, `doc-syncer`, `acceptance-author`, `pre-code-reader` and `reviewer` at `soft-limit-tokens: 220000`, and `roles.pm` at `soft-limit-tokens: 200000`; `packages/core/src/config/defaults.ts` stays unchanged (`120000`, empty override maps) and no configuration key, catalog entry, schema migration or error row is added.
- **Source:** GH-566 DEC-01, OQ-03, API-1, AC-01; VFACT-02, VFACT-03.
- **Verification:** Test — `tests/behaviour/config-resolver.test.ts` TC-01 resolves the committed file and the unchanged defaults.
- **Negotiable:** no.

### C-2: The scope mapping is recorded honestly and matches the real boundaries

- **Statement:** Workflow boundaries are role-less and resolve the base 200000, so `compaction.roles.pm` never matches a workflow boundary; `roles.pm` is explicit parity only. Review boundaries pass the reader role from `REVIEW_READERS` = `['pre-code-reader', 'reviewer']`, so `readiness-reviewer` maps to `pre-code-reader` and resolves 220000, and no `readiness-reviewer` role key is declared. `step done` reaches `coder`, `doc-syncer` and `acceptance-author` at 220000; `roles.contract-author` is declared config parity only, `step done --role contract-author` is refused and no phase executor can be `contract-author`.
- **Source:** GH-566 DEC-02, AC-01, AC-07; VFACT-04; notes `policy-mapping-observer`.
- **Verification:** Test plus review — TC-01 asserts the resolved scopes and absent `readiness-reviewer` key; this record and the reconciled specs state the mapping.
- **Negotiable:** no.

### C-3: The production usage observer is read-only, bounded to a candidate window and never fabricates

- **Statement:** `packages/adapters/src/harness/compaction-usage-observer.ts` exports `createCompactionUsageObserver` through `packages/adapters/src/harness/index.ts` over injected environment, harness kind, store path and store opener. It uses the trimmed non-empty `OPENCODE_SESSION_ID` as the session identity, opens the opencode SQLite store read-only through `openHarnessStoreReadOnly` (`PRAGMA query_only`) and closes the handle, recognizes the current `session_v2`/`session_message` generation first and scans at most 32 newest candidate message rows newest-first (`WHERE session_id = ? AND type = 'assistant' ORDER BY seq DESC LIMIT 32`), else the legacy `session`/`message` generation scans at most 32 newest candidate message rows newest-first (`WHERE session_id = ? ORDER BY time_created DESC, id DESC LIMIT 32`), parses only the message `data` JSON tokens object, skips non-assistant rows (legacy parsed `data.role` present and not `'assistant'`), in-progress rows (for example `time.streamed` without `time.completed` or tokens, including a trailing token-less row) and incomplete or invalid five-class token rows, selects the newest completed assistant usage row whose `input`, `output`, `reasoning`, `cache.read` and `cache.write` are all finite non-negative integers, and computes `currentTokens = input + output + reasoning + cache.read + cache.write` for that row. Missing/blank identity, missing store/session/generation, unrecognised generation or no qualifying completed assistant usage row within the bounded window yields `{ observed: false, reason: "unavailable" }`; a non-opencode harness kind yields `unsupported`; a thrown open/query error yields `failed`. It never fabricates a count, never projects content, and exposes no compaction operation.
- **Source:** GH-566 DEC-03, API-2, AC-02, OQ-01; VFACT-06, VFACT-07; notes `policy-mapping-observer`.
- **Verification:** Test — `tests/behaviour/harness-telemetry-opencode.test.ts` TC-02 over real current and legacy store fixtures, with captured query-only statements and no content projection.
- **Negotiable:** no.

### C-4: The production seam attaches the observer and no compaction port

- **Statement:** `packages/cli/src/production.ts` exports `createProductionCompactionSeam(options)` returning the `CompactionBoundarySeam` attached to the step, workflow and review runtimes: `resolvePolicy` resolves the compaction branch through `resolveCompactionSettings`; `observeUsage` lazily resolves the reconciled harness settings and builds the read-only observer over the reconciled opencode store path; `telemetry` appends through `createNodeCompactionTelemetryStore(stateDirectory, changeRef)`; no `CompactionPort` member is attached. Above the resolved soft limit with observed usage, a boundary returns `data.compaction` `{ recommended: true, reason, currentTokens, softLimit }` and appends one trigger-only telemetry record naming the scoped role where present, boundary reason, usage, soft limit and outcome `directive`; below the limit or unobserved usage returns no directive and writes no telemetry; a store or read failure is non-gating. The harness hard limit and resuming a session with a compaction (GH-558) stay out of scope.
- **Source:** GH-566 DEC-03, API-3, AC-03, NG-01, NG-02; VFACT-05, VFACT-07.
- **Verification:** Test — `tests/acceptance/compaction-boundary.acceptance.test.ts` TC-03 for final-step `step done` (coder), role-less `workflow next` and `review verdict` (`pre-code-reader`), below-limit, unobserved and write-failure cases, and absence of a port member.
- **Negotiable:** no.

### C-5: Doctor names an absent policy from non-defaults origins, with explicit precedence and clamp order

- **Statement:** `DOCTOR_EVIDENCE_REASONS` appends `compaction-policy-absent` immediately after `owner-hold` (24 reasons; `owner-hold` stays immediately after `park-credential-cause`), `DOCTOR_EVIDENCE_SOURCES` stays 11, `DOCTOR_MAX_EVIDENCE_REASONS` stays 4, `DOCTOR_MAX_DETAIL_CHARS` stays 200 and `OWNER_HOLD_MAX_REASON_CHARS` stays 160, with no condition-catalog entry. `DoctorCompactionPolicyFact { declared: boolean }` joins `DoctorProviderFacts` as optional `compactionPolicy`, and optional `readCompactionPolicy` joins `DoctorComposition` and `DoctorCommandRuntime`; production supplies `declared = Object.entries(resolved.value.origins).some(([path, origin]) => (path === "compaction" || path.startsWith("compaction.")) && origin.layer !== "defaults")`, so `PRODUCTION_DEFAULTS.compaction` seeded with `defaults` origins yields `declared: false` and a declared compaction branch in `.jaiship/config.yaml` yields `declared: true`. Otherwise-ok provider reason precedence when `compaction-policy-absent` is emitted is `observed`, `park-active`, `compaction-policy-absent`, `owner-hold`, `announcement-recorded`, and the four-reason cap keeps the first four so `announcement-recorded` yields only when all five co-occur and both annotations stay visible. When `compactionPolicy` is `declared: true` or absent (no `compaction-policy-absent` emitted), the base otherwise-ok reason order `observed`, `park-active`, `announcement-recorded`, `owner-hold` and the machine and human bytes stay identical to base. Detail appends the owner-hold segment then the whole segment `; compaction policy not declared (compaction)`; the clamp order under 200 is base detail yields first (to zero when needed), the compaction segment stays whole, the owner-hold prefix stays whole and only the owner-hold reason is clamped by code points to keep both segments within 200. Only an otherwise-ok provider check with `declared: false` annotates; it stays verdict `ok` with no evidence source, fix hint, condition-catalog entry, verdict, summary or exit change; `declared: true` or an absent fact leaves machine and human bytes identical; provider defects keep their own verdict and omit the reason.
- **Source:** GH-566 DEC-04, API-4, AC-04, RFIND-01, RFIND-02; VFACT-08, VFACT-13, VFACT-14; notes `doctor-retro-wiring`.
- **Verification:** Tests — `tests/behaviour/doctor-provider.test.ts` TC-04, `tests/behaviour/doctor-state.test.ts` TC-05, `tests/structure/doctor-contract.test.ts` TC-10 and `tests/checks/owner-hold-doc.test.ts` TC-15.
- **Negotiable:** no.

### C-6: Retro carries compaction telemetry as a ninth trigger-only source with classified absence

- **Statement:** `RETRO_EVIDENCE_SOURCES` appends `compaction-telemetry` as the ninth entry after `context-trace` (which remains eighth). `RETRO_PAYLOAD_SCHEMAS` adds `delivery.retro.compaction-telemetry.v1` and `delivery.retro.compaction-telemetry-absent.v1`; the summary schema is `compaction-telemetry.v1`, the absence code is `compaction.telemetry-absent` and the closed absence reasons are `state-root-missing`, `no-records` and `unreadable`. Optional `RetroCollectorRead.readCompactionTelemetry(changeRef)` accepts `RetroCompactionTelemetryRead` present (`records`) or absent (`reason`); `RetroCompositionOptions.readCompactionTelemetry` threads it into collectors; production exports `readProductionCompactionTelemetry(stateDirectory, changeRef)` mapping store read `ok` with records to present, `ok` empty to absent `no-records`, `state.root.missing` to absent `state-root-missing`, and any other failure or throw to absent `unreadable`. The source joins the effective default source list only when `readCompactionTelemetry` is defined; an uncomposed seam appends no compaction record and leaves existing fixtures unchanged. A present read appends one evidence record with refs `compaction:schema:compaction-telemetry.v1`, `compaction:records:<n>`, `compaction:total:evaluated:<n>:directives:<n>:invocations:<n>` and one `compaction:boundary:<reason>:evaluated:<n>:directives:<n>:invocations:<n>` per `COMPACTION_BOUNDARY_REASONS` order (`phase-boundary`, `workflow-boundary`, `review-boundary`), counting only recorded trigger-only outcomes and never inferring below-threshold evaluations; an absent read appends one classified absence record with refs `compaction:state:absent`, `compaction:code:compaction.telemetry-absent` and `compaction:reason:<reason>`. Report keys stay unchanged and `evidenceRefs` cite the record's trace id.
- **Source:** GH-566 DEC-05, API-5, AC-05, AC-06; VFACT-09; notes `doctor-retro-wiring`.
- **Verification:** Tests — `tests/behaviour/retro-telemetry-evidence.test.ts` TC-06 and TC-07, and `tests/structure/retro-contract.test.ts` TC-11.
- **Negotiable:** no.

### C-7: Documents, pins, inventories and release artifacts stay reconciled and additive

- **Statement:** The seven current-truth specs, the doctor command reference page and the change-lifecycle guide state the declared policy, observer, doctor annotation and retro source with `last_updated: 2026-12-26` and GH-566/TDR-0100 front matter preserving prior entries; doc-conformance pins are updated from superseded no-observer/eight-source wording and add GH-566 pins; `tests/checks/owner-hold-doc.test.ts` pins the compaction annotation, precedence and clamp while preserving its owner-hold and doctor-page pins; new exports join the v1 contract, source and content inventories; and `.changeset/gh-566-declare-lifecycle-compaction-policy-minor.md` declares `core`, `adapters`, `cli`, `mcp` and `opencode` at minor with `testkit` absent and a rollback body.
- **Source:** GH-566 DEC-06, DEC-07, AC-07, AC-08; VFACT-10, VFACT-11, VFACT-12.
- **Verification:** Tests — `tests/checks/doc-conformance.test.ts` TC-08/TC-09, `tests/checks/owner-hold-doc.test.ts` TC-15, `tests/structure/content-inventory.test.ts` TC-13, `tests/structure/port-contract-inventory.test.ts` TC-12, `tests/structure/changeset-additivity.test.ts` TC-14 and the `ts-aggregate` gate.
- **Negotiable:** no.

## Decision Drivers

- **Repository policy without shifting adopter defaults.** Q3's default keeps this repository's declared limits local to `.jaiship/config.yaml`; shipping other values in `defaults.ts` would change every adopter's behavior without their consent.
- **Auditable boundary semantics.** The ticket's 220k/200k limits must be traceable to the actual boundary scopes, including the role-less workflow boundary and the reader-role review boundary, rather than to keys that can never match.
- **Observation without authority.** A read-only observer with no compaction port keeps usage observation separate from a future harness compaction operation and never fabricates a token count.
- **Additive disclosure with unchanged healthy output.** Doctor reports an absent policy only on an otherwise-ok provider check and leaves declared or absent outputs byte-identical; retro appends one more evidence source without changing report keys.
- **Trigger-only truth.** Compaction telemetry is emitted only on triggered boundaries; retro counts those records and classifies absence instead of inventing zero counts or below-threshold evaluations.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor` (this record's author).
- **Approver:** Juliusz Ćwiąkalski, human owner, at the GH-566 pull-request review; AI does not accept an R2 record.
- **Consulted:** `@contract-author` (DEC-01..DEC-07), `@readiness-reviewer` (RFIND-01..RFIND-05), `@pm` (ticket scope and published questions), `@reviewer`.
- **Informed:** delivery seats, doctor and retro operators, future harness compaction/session-resume change (GH-558).

## Evidence, Assumptions & Unknowns

- **Fact:** `.jaiship/config.yaml` is on the surface map's protected list and had no `compaction` branch before this change; its command policy lists the allowed verify vectors (VFACT-02).
- **Fact:** `defaults.ts` shipped defaults are `enabled: true`, `120000`, all boundaries `true`, empty override maps; the resolver applies model over profile over role over base; an invalid policy refuses fail-closed (VFACT-03).
- **Fact:** `workflow next` supplies a role-less scope; `review verdict` supplies the reader role from `REVIEW_READERS`; `step done` reaches `coder`, `doc-syncer` and `acceptance-author` and refuses `--role contract-author` (VFACT-04).
- **Fact:** the opencode store generations expose `session_v2`/`session_message` and legacy `session`/`message`; assistant message `data` carries the five token classes; the read-only opener is `openHarnessStoreReadOnly` (VFACT-06).
- **Fact:** `OPENCODE_SESSION_ID` is the invoking harness session identity and production reconciles the opencode store path from configured path, environment and home directory (VFACT-07).
- **Fact:** doctor's closed vocabulary and bounds before this change were 23 reasons, 11 sources, 4 outcomes, cap 4 and detail 200; `resolveConfig` seeds `PRODUCTION_DEFAULTS.compaction` with `defaults` origins (VFACT-08, VFACT-13, VFACT-14).
- **Fact:** retro's eight sources ended `spend-telemetry` then `context-trace` eighth, with optional read seams joining only when defined (VFACT-09).
- **Assumption:** the five-lane empirical trend metrics (share of coder turns above 250k below 10%, no delivery-seat session reaching 300k more than once, edit misses/re-reads/review rounds not rising) are measured on lanes after the change merges; they are not in-change proofs (OQ-02, NG-04).
- **Unknown:** the owner's answers to OQ-01..OQ-03 may differ from their defaults; the defaults are in force until answered and are recorded as such.

## Mental Models & Techniques Used

- **Separate seams.** Ownership of observation (`CompactionUsageObserver`) and invocation (`CompactionPort`) stays separate; production attaches the observer and no port.
- **Closed vocabularies and bounds.** New doctor reason, detail segment and retro schema join closed sets additively, with explicit precedence, caps and clamp order.
- **Origins as truth.** A configuration value's presence cannot distinguish a declared policy from a seeded default; origin layers can.
- **Trigger-only telemetry.** The telemetry store records only triggered boundaries, so retro evidence counts records and never infers absent events.

## Alternatives Considered

### Alternative 0 — Leave the repository on shipped defaults and no observer

- **Outcome:** no declared policy, no directive or telemetry in production, and doctor cannot distinguish defaults from a declaration. Rejected: the ticket's core ask is that boundary compaction take effect for this repository's delivery seats, and the production seam would never produce an above-limit directive.

### Alternative 1 — Change shipped defaults in `packages/core/src/config/defaults.ts`

- **Outcome:** every adopter would inherit this repository's 220k/200k limits. Rejected by DEC-01/OQ-03's default: the policy belongs in committed `.jaiship/config.yaml`, and adopter defaults stay unchanged.

### Alternative 2 — Declare `readiness-reviewer` and role-matched workflow keys without changing boundary scopes

- **Outcome:** `compaction.roles.readiness-reviewer` and `compaction.roles.pm` would be declared but could never match, because the review boundary supplies `pre-code-reader`/`reviewer` and the workflow boundary has no role. Rejected by DEC-02: declare only matching keys and record the role-less base limit and reader-role mapping.

### Alternative 3 — Make production observe usage inline or through a compaction port

- **Outcome:** conflates observation and invocation and risks writing or fabricating state. Rejected by DEC-03/NG-01: a separate read-only observer over the existing store through `createProductionCompactionSeam` with no port.

### Alternative 4 — Make doctor fail, or derive policy from `values.compaction`

- **Outcome:** a `fail` verdict changes healthy doctor output and exit; `values.compaction !== undefined` is always true because `resolveConfig` seeds defaults. Rejected by DEC-04: an additive `ok` annotation and a non-defaults origin predicate.

### Alternative 5 — Report retro compaction as zero counts when absent or infer all boundary evaluations

- **Outcome:** fabricated zeros and inferred below-threshold evaluations. Rejected by DEC-05: classified absence records and trigger-only counting in declared boundary order.

### Alternative 6 — Selected: the declared policy, read-only observer, additive doctor annotation and ninth retro source

- **Outcome:** chosen by DEC-01..DEC-07; satisfies C-1..C-7 with shipped defaults unchanged and no compaction port.

### Per-Alternative Constraint-Compliance Evaluation

| Alternative | C-1 | C-2 | C-3 | C-4 | C-5 | C-6 | C-7 |
|---|---|---|---|---|---|---|---|
| 0 — none | fail | fail | fail | fail | fail | fail | pass |
| 1 — change defaults | fail | pass | fail | fail | fail | fail | fail |
| 2 — non-matching keys | pass | fail | fail | fail | fail | fail | pass |
| 3 — inline/port observer | pass | pass | fail | fail | pass | pass | pass |
| 4 — failing/non-origin doctor | pass | pass | pass | pass | fail | pass | pass |
| 5 — zeros/inferred retro | pass | pass | pass | pass | pass | fail | pass |
| 6 — selected | pass | pass | pass | pass | pass | pass | pass |

## Decision

### D-1: The declared repository compaction policy (contract DEC-01, DEC-02)

Committed `.jaiship/config.yaml` declares the `compaction` branch exactly:

```yaml
compaction:
  enabled: true
  soft-limit-tokens: 200000
  boundaries:
    phase: true
    workflow: true
    review: true
  roles:
    coder:
      soft-limit-tokens: 220000
    contract-author:
      soft-limit-tokens: 220000
    doc-syncer:
      soft-limit-tokens: 220000
    acceptance-author:
      soft-limit-tokens: 220000
    pre-code-reader:
      soft-limit-tokens: 220000
    reviewer:
      soft-limit-tokens: 220000
    pm:
      soft-limit-tokens: 200000
```

The shipped defaults in `packages/core/src/config/defaults.ts` stay unchanged (`enabled: true`, `soft-limit-tokens: 120000`, all three boundaries `true`, empty `roles`/`profiles`/`models` maps), and no configuration key, catalog entry, schema migration or error row is added.

**Role and scope mapping.** `resolveCompactionSettings(values, origins, scope)` applies base then role/profile/model overrides. The effective limits are:

- **Phase boundary (`step done`, final declared step of a phase):** 220000 for `coder`, `doc-syncer` and `acceptance-author` (the reachable `STEP_ROLES`/`CONTRACT_EXECUTORS` step-done roles); `roles.contract-author` is declared config parity only at 220000, `step done --role contract-author` is refused and no phase executor can be `contract-author`.
- **Workflow boundary (`workflow next`):** the scope is role-less and resolves the base 200000. `compaction.roles.pm` can never match a workflow boundary; the 200k pm limit is explicit parity only and the base carries the effective workflow limit.
- **Review boundary (`review verdict`):** the scope role is the reader from `REVIEW_READERS` = `['pre-code-reader', 'reviewer']`, resolving 220000 for both; `readiness-reviewer` acts through the `pre-code-reader` reader role and resolves 220000, and no `readiness-reviewer` role key is declared.

### D-2: The read-only opencode usage observer (contract DEC-03, API-2)

`packages/adapters/src/harness/compaction-usage-observer.ts` exports `createCompactionUsageObserver` through `packages/adapters/src/harness/index.ts`, taking injected `environment`, `harnessKind`, `storePath`, `opener` and optional `onStatement`. The session identity is the trimmed non-empty `OPENCODE_SESSION_ID`. It opens the opencode SQLite store read-only through `openHarnessStoreReadOnly` (`PRAGMA query_only`) and closes the handle. It recognizes `session_v2`/`session_message` first and scans at most 32 newest candidate message rows newest-first (`WHERE session_id = ? AND type = 'assistant' ORDER BY seq DESC LIMIT 32`); if that generation is absent it tolerates legacy `session`/`message` and scans at most 32 newest candidate message rows newest-first (`WHERE session_id = ? ORDER BY time_created DESC, id DESC LIMIT 32`). Only the message `data` JSON `tokens` object is parsed, and it skips non-assistant rows (legacy parsed `data.role` present and not `'assistant'`), in-progress rows (for example `time.streamed` without `time.completed` or tokens, including a trailing token-less row) and incomplete or invalid five-class token rows, selecting the newest completed assistant usage row whose `input`, `output`, `reasoning`, `cache.read` and `cache.write` are all finite non-negative integers, with:

`currentTokens = input + output + reasoning + cache.read + cache.write`

Missing or blank session identity, missing store/session/generation, unrecognised generation or no qualifying completed assistant usage row within the bounded window yields `{ observed: false, reason: "unavailable" }`; a non-opencode harness kind yields `{ observed: false, reason: "unsupported" }`; a thrown open or query error yields `{ observed: false, reason: "failed" }`. It never fabricates a count, never projects content and exposes no compaction operation. Production exports `createProductionCompactionSeam(options)` in `packages/cli/src/production.ts`: `resolvePolicy` resolves the compaction branch, `observeUsage` lazily resolves reconciled harness settings and builds the observer over the reconciled opencode store path, and `telemetry` appends through `createNodeCompactionTelemetryStore(stateDirectory, changeRef)`; no `CompactionPort` is attached. Above the limit with observed usage a boundary returns `data.compaction` and appends one telemetry record; below limit or unobserved usage returns no directive and writes no telemetry; missing observation or failed stores are non-gating.

### D-3: The doctor missing-policy annotation (contract DEC-04, API-4)

`DOCTOR_EVIDENCE_REASONS` appends `compaction-policy-absent` immediately after `owner-hold` (24 reasons; `owner-hold` stays immediately after `park-credential-cause`). `DOCTOR_EVIDENCE_SOURCES` stays 11, `DOCTOR_MAX_EVIDENCE_REASONS` stays 4, `DOCTOR_MAX_DETAIL_CHARS` stays 200 and `OWNER_HOLD_MAX_REASON_CHARS` stays 160; no condition-catalog entry, fix hint, verdict, summary count or exit change is added.

`DoctorCompactionPolicyFact { declared: boolean }` joins `DoctorProviderFacts` as optional `compactionPolicy`; optional `readCompactionPolicy` joins `DoctorComposition` and `DoctorCommandRuntime`. Production supplies the fact from the existing `acquireProjectConfiguration` + `resolveConfig` read with:

`declared = Object.entries(resolved.value.origins).some(([path, origin]) => (path === "compaction" || path.startsWith("compaction.")) && origin.layer !== "defaults")`

So defaults-only `PRODUCTION_DEFAULTS.compaction` (all `defaults` origins) yields `declared: false`, and a compaction branch declared in `.jaiship/config.yaml` (a non-defaults origin layer) yields `declared: true`.

Otherwise-ok provider reason precedence when `compaction-policy-absent` is emitted is `observed`, `park-active`, `compaction-policy-absent`, `owner-hold`, `announcement-recorded`; the `DOCTOR_MAX_EVIDENCE_REASONS = 4` cap keeps the first four, so `announcement-recorded` yields only when all five co-occur and both annotation reasons stay visible. When `compactionPolicy` is `declared: true` or absent, the base otherwise-ok reason order `observed`, `park-active`, `announcement-recorded`, `owner-hold` and the machine and human output remain identical to base. Detail appends the owner-hold segment then the whole segment `; compaction policy not declared (compaction)`. The detail clamp order under 200 is: base detail yields first (to zero when needed), the compaction segment stays whole, the owner-hold prefix stays whole and its reason (at most `OWNER_HOLD_MAX_REASON_CHARS = 160` code points) is clamped by code points only to keep both segments within 200. Only an otherwise-ok provider check with `declared: false` annotates; it stays verdict `ok` with no evidence source (sources stay 11), fix hint, condition-catalog entry, verdict, summary or exit change. `declared: true` or an absent fact leaves machine and human output byte-identical, and a provider defect keeps its own verdict and omits the reason.

### D-4: The ninth retro evidence source (contract DEC-05, API-5)

`RETRO_EVIDENCE_SOURCES` appends `compaction-telemetry` as the ninth entry after `context-trace` (which remains eighth). `RETRO_PAYLOAD_SCHEMAS` adds `delivery.retro.compaction-telemetry.v1` and `delivery.retro.compaction-telemetry-absent.v1`; the summary schema is `compaction-telemetry.v1`, the absence code is `compaction.telemetry-absent` and the closed absence reasons are `state-root-missing`, `no-records` and `unreadable`. Optional `RetroCollectorRead.readCompactionTelemetry(changeRef)` accepts `RetroCompactionTelemetryRead` (`present` records or `absent` reason); `RetroCompositionOptions.readCompactionTelemetry` threads it into the collectors; production exports `readProductionCompactionTelemetry(stateDirectory, changeRef)` mapping `createNodeCompactionTelemetryStore(...).read()`: `ok` with records to `present`; `ok` empty to `absent` `no-records`; `state.root.missing` to `absent` `state-root-missing`; any other failure or thrown error to `absent` `unreadable`.

The source joins the effective default source list only when `readCompactionTelemetry` is defined; an uncomposed seam appends no compaction record and leaves existing fixtures unchanged. A present read appends one evidence record with payload schema `delivery.retro.compaction-telemetry.v1` and refs `compaction:schema:compaction-telemetry.v1`, `compaction:records:<n>`, `compaction:total:evaluated:<n>:directives:<n>:invocations:<n>` and one `compaction:boundary:<reason>:evaluated:<n>:directives:<n>:invocations:<n>` per `COMPACTION_BOUNDARY_REASONS` order (`phase-boundary`, `workflow-boundary`, `review-boundary`). Counts derive only from recorded trigger-only telemetry outcomes (`directive` or `port-invoked`); below-threshold evaluations are never inferred and absent stores never report zeros. An absent read appends one classified absence record with schema `delivery.retro.compaction-telemetry-absent.v1` and refs `compaction:state:absent`, `compaction:code:compaction.telemetry-absent`, `compaction:reason:<reason>`. Retro report keys stay unchanged and `evidenceRefs` cite the record's trace id.

### D-5: In-force defaults of OQ-01, OQ-02 and OQ-03 (contract OQ-01..OQ-03)

- **OQ-01 default (in force):** include a read-only production usage observer through the delivered compaction seam (no compaction port; harness compaction remains out of scope); above-soft-limit boundary writes return `data.compaction` directives and emit host-local telemetry.
- **OQ-02 default (in force):** in-change criteria prove the deterministic deliverables (declared per-role policy, boundary directive and telemetry emission, doctor missing-policy report, retro telemetry source, decision record); the five-lane empirical trend metrics (share of coder turns above 250k below 10%, no delivery-seat session reaching 300k more than once, edit misses/re-reads/review rounds not rising) are a post-merge observation recorded on the ticket, not an in-change proof.
- **OQ-03 default (in force):** declare the policy in this repository's committed `.jaiship/config.yaml` (enabled true, per-role soft limits, all three boundaries on) and keep shipped product defaults in `packages/core/src/config/defaults.ts` unchanged.

### D-6: Documentation, pins, inventories and release (contract DEC-06, DEC-07)

TDR-0100 is `Proposed` with owner Juliusz Ćwiąkalski, has one row in `doc/decisions/00-index.md` and one binding row in `doc/decisions/00-register.md`, and is referenced by the reconciled specs. The seven specs (`feature-config-layer.md`, `feature-harness-adapters.md`, `feature-workflow-family.md`, `feature-finding-lifecycle.md`, `feature-telemetry-v2.md`, `feature-retro-pipeline.md`, `feature-doctor.md`), the doctor command reference page and `doc/guides/change-lifecycle.md` state the declared policy, observer, doctor annotation and retro source with `last_updated: 2026-12-26` and GH-566/TDR-0100 front matter preserving prior entries. Doc-conformance pins are updated from the superseded no-observer/eight-source wording and pin GH-566; `tests/checks/owner-hold-doc.test.ts` pins the compaction annotation, precedence and clamp while preserving its owner-hold and doctor-page pins; new contract, adapter and production exports are registered in the v1 contract, source and content inventories; and `.changeset/gh-566-declare-lifecycle-compaction-policy-minor.md` declares `@delivery-os/core`, `@delivery-os/adapters`, `@delivery-os/cli`, `@delivery-os/mcp` and `@delivery-os/opencode` at minor with `@delivery-os/testkit` absent and a rollback body naming the declared policy, observer, doctor annotation, retro source and normal revert rollback.

### Explicit Non-Decisions (Binding on the Delivery)

- No harness compaction operation, no `CompactionPort` in production, and no change to the harness hard limit or session resume after compaction (GH-558).
- No change to shipped defaults in `packages/core/src/config/defaults.ts`, no new configuration key or catalog entry, no schema migration, no error-table row and no state or capsule record kind for compaction telemetry.
- No security or data acceptance phase for this change: extend only existing base-green suites and add only the observer module, TDR-0100 and the changeset as new files.
- No `readiness-reviewer` role key, and no role key for any scope the boundary commands cannot supply.

### Constraint Compliance Attestation

| Constraint | Satisfied by | Evidence |
|---|---|---|
| C-1 | Declared branch and unchanged defaults | TC-01; `.jaiship/config.yaml`; `defaults.ts` |
| C-2 | Recorded role/scope mapping | TC-01; this record; reconciled specs |
| C-3 | Read-only bounded candidate-window usage observer | TC-02; `compaction-usage-observer.ts` |
| C-4 | Production seam, observer, no port | TC-03; `createProductionCompactionSeam` |
| C-5 | Doctor reason, predicate, precedence, clamp | TC-04, TC-05, TC-10, TC-15 |
| C-6 | Ninth retro source and classified absence | TC-06, TC-07, TC-11 |
| C-7 | Docs, pins, inventories, changeset | TC-08, TC-09, TC-12, TC-13, TC-14; `ts-aggregate` |

## Trade-offs & Consequences

### Positive Outcomes

- This repository's delivery seats get declared soft limits (220000 for phase and review seats, 200000 base/role-less workflow) without changing any adopter's shipped default.
- Above-limit boundary writes in production return `data.compaction` directives and append trigger-only host-local telemetry; below-limit, unobserved and failed cases stay silent and non-gating.
- Doctor names an absent compaction policy on an otherwise-ok provider check without changing healthy output when declared or absent, and retro counts triggered boundaries or classifies absence instead of fabricating zeros.

### Negative Outcomes

- Committed `.jaiship/config.yaml` is on the protected surface map, and the `.changeset/**` addition is irreversible, so both carry owner sign-off and a coordinated rollback.
- The workflow boundary cannot use `roles.pm`: its 200k limit is carried by the base limit, and a future workflow role addition would change the effective limit.
- The observer scans at most 32 newest candidate message rows of the invoking session and selects the newest completed assistant usage row carrying a complete five-class token set from the opencode store; a non-opencode harness, unavailable store or bounded window with no qualifying row yields a closed absence, and no token count is fabricated.
- Doctor's four-reason cap means `announcement-recorded` yields when all five otherwise-ok reasons co-occur, keeping both annotation reasons visible.
- Retro compaction evidence reflects only recorded triggers; a zero boundary count means no recorded trigger, not an observed below-threshold evaluation.
- The five-lane trend metrics are not proved in this change and remain a post-merge observation on the ticket.

### Unresolved Questions

- Whether the owner answers OQ-01, OQ-02 or OQ-03 differently before acceptance (for example, requesting a different soft-limit number or a future harness compaction port); the defaults in D-5 remain in force until then.
- Whether a later change widens the review reader vocabulary or supplies a workflow-boundary role; either would require re-reading D-1's mapping.

## Implementation Plan

- **PH-01 (declared policy and observer):** add the `compaction` branch to committed `.jaiship/config.yaml`; add `packages/adapters/src/harness/compaction-usage-observer.ts`, export it through the harness index, register it in the source and content inventories; export `createProductionCompactionSeam` in `packages/cli/src/production.ts` and wire the observer with no port; extend `config-resolver`, `harness-telemetry-opencode` and `compaction-boundary.acceptance` suites.
- **PH-02 (doctor annotation and retro source):** modify doctor contracts/domain/commands/edge/production for `compaction-policy-absent`, the fact, precedence/cap and detail clamp; modify retro contracts/domain/edge/production for the ninth source, schemas, absence and reader; register exports and extend `doctor-provider`, `doctor-state`, `doctor-contract`, `retro-telemetry-evidence` and `retro-contract` suites.
- **PH-03 (documentation and release):** author TDR-0100 with index and register rows; reconcile the seven specs, doctor command reference page and change-lifecycle guide; update doc-conformance pins and `owner-hold-doc` pins; add the five-package minor changeset; run the full verification battery including `ts-aggregate`.

## Communication Plan

- TDR-0100's index and register rows link this record as `Proposed`; the status flips only at owner acceptance on the GH-566 pull request.
- The reconciled specs, doctor page and change-lifecycle guide carry GH-566 and TDR-0100 in front matter so future readers can trace the declared policy, observer, annotation and retro source.
- Closeout and the ticket's post-merge observation record the five-lane trend metrics separately from this record's deterministic deliverables.

## Verification Criteria

- **Metric: declared policy and mapping.** Measurement point: resolved committed configuration over the repository. Method: `config-resolver` TC-01. Target: `enabled: true`, all three boundaries true, base and role-less workflow 200000, coder/contract-author/doc-syncer/acceptance-author/pre-code-reader/reviewer 220000, pm 200000, no `readiness-reviewer` key, unchanged shipped defaults 120000. Window: PH-01.
- **Metric: read-only observer.** Measurement point: `createCompactionUsageObserver` over real current and legacy opencode store fixtures. Method: `harness-telemetry-opencode` TC-02. Target: newest completed assistant usage row five-token-class sums within the 32-row candidate window, closed absence mapping, query-only capture, no content projection, handle close. Window: PH-01.
- **Metric: production boundary directive and telemetry.** Measurement point: `runFinalStep`, `runWorkflow` and `runReview` over the production seam, a real opencode store and a real telemetry store. Method: `compaction-boundary.acceptance` TC-03. Target: directive and one telemetry record above limit for coder phase, role-less workflow and `pre-code-reader` review with no port; silent below limit/unobserved or write failure. Window: PH-01.
- **Metric: doctor missing-policy annotation.** Measurement point: doctor provider check output over fixtures and temp checkouts. Method: `doctor-provider` TC-04, `doctor-state` TC-05, `doctor-contract` TC-10. Target: `compaction-policy-absent` after `owner-hold` on a healthy check with `declared: false`, precedence/cap and clamp order, byte-identical declared/absent output, 24 reasons and unchanged bounds. Window: PH-02.
- **Metric: retro ninth source.** Measurement point: retro evidence collection with the production telemetry reader. Method: `retro-telemetry-evidence` TC-06/TC-07 and `retro-contract` TC-11. Target: `compaction-telemetry` ninth after `context-trace`, present counts in boundary order, classified absence, report keys unchanged and trace ids cited. Window: PH-02.
- **Metric: TDR-0100 and reconciled docs.** Measurement point: TDR-0100, index/register rows, seven specs, doctor page, guide, pins, inventories and changeset. Method: `doc-conformance` TC-08/TC-09, `owner-hold-doc` TC-15, inventories TC-12/TC-13, `changeset-additivity` TC-14. Target: all green with `last_updated: 2026-12-26` and GH-566/TDR-0100 front matter preserving prior entries. Window: PH-03.
- **Metric: aggregate gate.** Measurement point: `ts-aggregate`. Method: `pnpm check`. Target: exit 0 with shipped defaults unchanged, no `CompactionPort`, no harness compaction operation and no security/data path touched. Window: PH-03.

## Confidence Rating

**High for the deterministic deliverables.** The declared policy numbers, scope mapping, observer formula, doctor precedence/clamp and retro source are fixed by the contract's decisions and proved by deterministic tests over real stores and production composition. The uncertainty is empirical and post-merge: whether declaring the policy and wiring the observer actually reduces above-250k coder turns and prevents repeated 300k delivery-seat sessions is the ticket's five-lane trend observation, not something this change can demonstrate. The owner's answers to OQ-01..OQ-03 could also change scope before acceptance; the defaults recorded here are those in force. AI-generated confidence is not evidence; the tests and the contract are.

## References

- [GH-566 contract](../changes/2026-12/2026-12-26--GH-566--declare-lifecycle-compaction-policy/chg-GH-566-contract.yaml) at revision 7: DEC-01..DEC-07, OQ-01..OQ-03, AC-01..AC-08, VFACT-01..VFACT-14, PROOF-01..PROOF-16, TC-01..TC-15, PH-01..PH-03.
- [GH-566 open items](../changes/2026-12/2026-12-26--GH-566--declare-lifecycle-compaction-policy/chg-GH-566-open-items.yaml): published questions 1..3 with defaults and expiries.
- [GH-566 pm-notes](../changes/2026-12/2026-12-26--GH-566--declare-lifecycle-compaction-policy/chg-GH-566-pm-notes.yaml): intake, contract authoring and delivery notes.
- [feature-config-layer.md](../spec/features/feature-config-layer.md): the typed `compaction` branch and `resolveCompactionSettings`; the declared repository policy numbers and scope mapping.
- [feature-harness-adapters.md](../spec/features/feature-harness-adapters.md): the lifecycle compaction seam, the read-only opencode usage observer and the production seam with no port.
- [feature-workflow-family.md](../spec/features/feature-workflow-family.md): the phase and workflow compaction boundaries, including the role-less workflow scope and the declared policy.
- [feature-finding-lifecycle.md](../spec/features/feature-finding-lifecycle.md): the review-boundary reader scope and the production observer with no port.
- [feature-telemetry-v2.md](../spec/features/feature-telemetry-v2.md): trigger-only host-local compaction telemetry and its retro consumption.
- [feature-retro-pipeline.md](../spec/features/feature-retro-pipeline.md): the ninth `compaction-telemetry` source, payload schemas, absence and counts.
- [feature-doctor.md](../spec/features/feature-doctor.md): the 24 reasons, `compaction-policy-absent`, non-defaults predicate, precedence/cap and detail clamp order.
- [doctor.md](../planning/oss-tooling/milestones/m1/commands/doctor.md): the command reference page with the parallel compaction annotation section.
- [change-lifecycle.md](../guides/change-lifecycle.md): the current-truth boundary compaction statement and GH-566 related change.
- [TDR-0094](TDR-0094-gate-outcome-reuse-and-ci-run-dedupe.md): gate outcome reuse and the full-tier aggregate chain.
- [TDR-0083](TDR-0083-release-gate-docs-only-boundary-by-changed-paths.md): the changeset requirement and its documentation-only boundary.
- Code: `packages/core/src/config/defaults.ts`, `packages/core/src/config/catalog.ts`, `packages/core/src/domain/compaction.ts`, `packages/adapters/src/harness/compaction-usage-observer.ts`, `packages/adapters/src/host/compaction-telemetry-store.ts`, `packages/cli/src/production.ts`, `packages/core/src/contracts/doctor.ts`, `packages/core/src/domain/doctor.ts`, `packages/core/src/contracts/retro.ts`, `packages/core/src/domain/retro.ts`.
