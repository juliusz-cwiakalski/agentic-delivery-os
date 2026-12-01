---
change:
  ref: GH-422
  type: feat
  status: Proposed
  slug: seat-model-binding
  title: "M4-S51: A lane runs each seat on the model its nominated profile binds"
  owners: ["Juliusz Ćwiąkalski"]
  service: "delivery-os dispatch lane, harness spawn environment, provider seat binding, and the recorded lane model facts"
  milestone: "M4: Jaiship-native delivery"
  labels:
    - provider
    - seats
    - harness
    - configuration
    - dispatch
    - state
    - m4
  version_impact: minor
  audience: internal
  security_impact: medium
  risk_level: medium
  dependencies:
    internal:
      - "delivered provider profiles and the seat table (GH-234, GH-294, GH-374, GH-377): `provider.profiles` tiers, profiles, seats, `agentOverrides`, `targetSeatName`, and pacing-applied `seatModels`"
      - "delivered `data-v1` model-environment record and its derived per-seat name grammar (GH-234)"
      - "delivered per-spawn seat binding, deny-by-default spawn environment, and the observed-store telemetry contract (GH-233, GH-275, GH-335; TDR-0040, TDR-0021)"
      - "delivered dispatch admission nomination and the durable `dispatch.lane` record (GH-239, GH-294, GH-347)"
      - "delivered state layer: additive record kinds, fenced appends, bounded evidence (GH-222, GH-223)"
      - "delivered harness configuration and the install surface that places agent definitions (`.opencode/opencode.jsonc`, `.opencode/agent/`)"
      - "delivered repository invariant check battery and the aggregate quality gate with the `ts-invariants` CI job"
    external:
      - "the installed opencode harness: its layered configuration and `{env:VAR}` substitution surface, and its observed session store (identity columns only)"
---

# CHANGE SPECIFICATION

> **PURPOSE**: Make a lane run every seat on the model the nominated provider profile binds, by binding each agent in the repository's committed harness configuration to the product's own per-seat model variable and making that variable reach the harness only from the product-computed environment record, so a seat is either bound or refused at admission by name, and the model the harness actually recorded for every seat is compared from the store and disclosed as a recorded fact instead of a silent default.

## 1. SUMMARY

A dispatch lane does not run its seats on the models the nominated profile binds. The composition spawns with a fixed argv carrying no agent and no model (`packages/cli/src/production.ts:1929`), and the delivered per-spawn seat binding resolves only the caller-supplied `pm` identity at the harness port (`packages/cli/src/production.ts:1825-1898`). Every other seat of the lane — `coder`, `runner`, `spec-writer`, `plan-writer`, `test-plan-writer`, `readiness-reviewer`, `reviewer`, `doc-syncer`, `pr-manager`, `fixer`, `committer`, `decision-advisor`, `editor` and the rest — is resolved by the harness itself from its own layered configuration, which in this repository declares no model for any agent (`.opencode/opencode.jsonc:25`: "rest (models etc) are customized in user-centric global configs") and therefore resolves from an older profile system that also switches profiles on its own. Nothing reports the result: `dispatch status` and `lanes` name the nominated profile but not the model any seat ran on.

This change delivers **one mechanism**, chosen against the surfaces the harness actually has: the repository's committed harness configuration binds **each agent identity** to **one product variable** — `OC_<PREFIX>_AGENT_<AGENT>_MODEL` — whose value the product computes per lane from the nominated profile and no other source. The per-spawn `--agent`/`--model` binding that the product already supplies stays exactly as delivered; it is not the mechanism of record, because a caller-supplied per-spawn binding reaches only the identity the product spawns and cannot reach a seat the harness spawns on that session's behalf.

Around that binding the change adds five guarantees the defect record asks for: the binding set is resolved once and recorded on the lane (each seat with its model and variable); a profile that binds no model for a roster seat is a classified refusal at admission naming the seat and the profile, with nothing spawned — reachable because the binding resolves an agent only to its own seat or to its declared override (DEC-14), so a multi-seat profile that omits an agent leaves that agent unbound instead of silently lending it another seat's model; the launching shell cannot decide any model because the declared model variables are record-only and a parent value for one is never read; `dispatch status` and `lanes` show each seat and its model; and one bounded read-only pivot over the harness's own store compares the model recorded for each session against the binding and records exactly one event per difference.

The change also states its costs. The declared spawn-environment allowlist grows from four names to four names plus the lane's binding names, which amends a hard constraint of TDR-0040; the successor record that carries the amendment is **TDR-0081** (§15 DEC-11). A machine-wide harness configuration can still outrank the repository's own, so the binding is *prevented* in the normal case and *detected* in every case by the store pivot — which is why the pivot is part of the requirement and not a diagnostic extra.

## 2. CONTEXT

### 2.1 Current State Snapshot

- **The profile already declares the truth the lane ignores.** `.jaiship/config.yaml` declares one `delivery` tier with two profiles (`delivery`, `paid`), each carrying a seat for every one of the 25 agents in `.opencode/agent/`, with `model`, `pacingClass` and `capability` per seat, and `preferenceChain: {base: delivery, fallbacks: [paid]}`. The `pm` seat is bound to `zai-coding-plan/glm-5.3-flash`.
- **The spawn carries no seat.** The opencode invocation args are `["--standalone", "run", "--format", "json"]` (`packages/cli/src/production.ts:1929`); a fresh spawn renders the caller's *single-seat* binding as one `--agent` and one `--model` only when the caller supplied an agent identity (`packages/cli/src/production.ts:1825-1898`), and the shipped dispatch supplies exactly one: `harnessAgent: () => "pm"` (`packages/cli/src/production.ts:5001`).
- **Seat resolution is per caller-supplied identity only.** `createHarnessProfilePort` binds a call that carries `agent`; a role-less call is a byte-identical passthrough, and a spawn the harness makes on the session's own behalf is by construction not a call at this port at all (`doc/spec/features/feature-harness-adapters.md` §"Version window, integration mode, and seat propagation").
- **The harness configuration binds no model in this repository.** `.opencode/opencode.jsonc` sets tools, MCP and `default_agent` and states that models "are customized in user-centric global configs" (line 25). The repository does contain a per-agent literal model map — `.opencode/opencode-github-copilot.jsonc` — but it is a provider-specific template, is not named `opencode.json(c)`, and is therefore not a discovered configuration.
- **The declared spawn environment carries no model variable.** The shipped `harness.environment` default declares `PATH`, `HOME`, an optional `TMPDIR` and `DELIVERY_WORK_PATH` (`packages/core/src/config/defaults.ts:70-75`), and the seam's contract is explicit: "It declares no model variable: model selection is the harness's own configuration concern, and no ambient provider-model environment variable is mapped, forwarded, or synthesized" (`doc/spec/features/feature-harness-adapters.md:458-465`). The env-record paragraph states the same from the other side: "The opencode harness exposes no per-seat model variable family" (`doc/spec/features/feature-provider-profiles.md:96`).
- **A declared variable may take its value from the parent environment.** `buildHarnessSpawnEnvironment` resolves each declared variable as `record?.[entry.name] ?? parentEnvironment[entry.name]` (`packages/core/src/domain/harness-spawn-env.ts:77`), so a declared name absent from the record is inherited from the launching shell. The record supplied on the dispatch path today is exactly `{DELIVERY_WORK_PATH, PATH, TMPDIR}` (`packages/cli/src/production.ts:3765-3774`).
- **The product already mints per-seat model variables.** `provider profile resolve --for-spawn` emits a validated `data-v1` record with one `set` entry per seat, named by the delivered grammar `OC_<PREFIX>_AGENT_<SEAT>_MODEL` (`packages/core/src/provider/profile-env-record.ts:258-269,292`), all 25 seats, valued by the pacing-applied `seatModels` (`packages/core/src/provider/profile.ts:553-600`). The prefix is the branding value `environmentPrefix` (`packages/core/src/branding/index.ts:126`), which this repository resolves from its product name. Nothing consumes those names for model selection.
- **The harness configuration surface does support environment substitution.** The harness substitutes `{env:VARIABLE_NAME}` inside JSON string values in its config files, and this repository already relies on it for an MCP credential (`.opencode/opencode.jsonc`: `"GITHUB_PERSONAL_ACCESS_TOKEN": "{env:GITHUB_API_TOKEN}"`). A variable that is unset is replaced with an empty string — the harness exposes no missing-variable error on that path.
- **The product's own configuration layer refuses interpolation.** `packages/core/src/config/resolver.ts:243-245` rejects `${...}` and `{env:...}` in any non-environment layer as `config.interpolation.rejected`. The repository's configuration and the harness's configuration are two different documents with two different rules; only the harness document may carry a variable reference.
- **An older variable family is still mapped.** The legacy compatibility surface maps `ADOS_`-prefixed variables onto the current prefix (`packages/adapters/src/legacy/index.ts:73,108`). A binding that named the legacy family would keep the older system authoritative.
- **The observed store holds what ran.** `session_v2` carries `agent` and a structured `model {id, providerID, variant}`, the observed agent values are the delivery's own role names, and a session can span several agent/model groups through switch events; the delivered telemetry capture reads that store read-only into one record per `(session, agent, model)` group (TDR-0040 Facts; `doc/spec/features/feature-harness-adapters.md` §"Telemetry extraction").
- **The lane record names the profile and nothing about seats.** `dispatch.lane` carries `providerProfile` additively (GH-294) beside the attempt, session, harness, owner, iteration, restart, state, token, worktree and base-ref fields (`doc/spec/features/feature-dispatch-engine.md` §"Durable per-ref lane record"). `dispatch status` answers `ref`, `repository`, `delivering`, `stale`, `marker`, `probe`, `pid`, `sessionId`, the lane facts, and the additive `worktreePath`, `park`, `lanePush` and `behind` members; `lanes` carries `peakEnforcement`, `leaseHolder`, `worktreePath`, `behind` and `until`. No surface states a seat's model.
- **Measured defect on the reference host** (the ticket, build `e5ff051`): the `coder` seat ran on a subscription small model for 1,150 calls and about 490M cache-read tokens while both the committed seat table and the worker's local overlay declare the pay-per-token small model; `pm`, `plan-writer`, `spec-writer` and `readiness-reviewer` ran on the same subscription small model; the `runner` seat split across two providers inside one lane (25 sessions on one, 15 on the other). A session keeps the model it was created with, so the split is durable for the lane's whole life. Live corroboration on this host today: the committed policy binds the `pm` seat to `zai-coding-plan/glm-5.3-flash` and this dispatched PM session runs `deepseek/deepseek-flash`.

### 2.2 Pain Points / Gaps

- **A per-spawn carrier cannot reach a seat the product does not spawn.** The delivered binding is truthful for the one identity it names and structurally silent about every other seat, so the four-fifths of a lane's work that happens in subagent seats is routed by whatever the harness resolves for itself.
- **The harness resolves from a surface the repository does not own.** With no model in the repository's harness configuration, each session inherits the machine's older profile configuration, which is neither reviewed, nor recorded, nor reproducible per lane.
- **There is no product variable for a seat to bind to.** The record's per-seat names exist and are validated, but no harness configuration consumes them, and the declared spawn environment does not carry them, so the names die at the record.
- **A missing binding is silent.** The harness substitutes an empty string for an unset variable and falls back to a default model, so an unbound seat produces spend rather than a refusal.
- **The launching shell can decide a model.** Because a declared variable falls back to the parent environment, a shell variable of the same name would win whenever the record does not carry it; and nothing in the composition distinguishes a product-computed value from an inherited one.
- **Nothing records which seat ran on which model.** `dispatch status` and `lanes` name the nominated profile; neither names a seat's model, and the divergence between the profile and the run is only visible to whoever reads the harness store by hand — which is how the defect was measured in the first place.
- **The divergence is not detected, so it cannot be supervised.** A lane can cost ten times its intended model for a whole delivery with no event, no finding and no alert.

## 3. PROBLEM STATEMENT

Because a lane's seats are spawned by the harness rather than by the product, and the only per-spawn carrier the product has describes one caller-named identity while the repository's harness configuration declares no model at all, a lane cannot run the seats the nominated profile binds: every seat but `pm` is routed by an older, machine-local profile system, an unbound seat silently takes a default model, the launching shell can decide a model, and no surface records which seat ran where — so delivery cost and quality are decided outside the profile that was nominated, reviewed and recorded.

## 4. GOALS

- **G-1**: A lane runs every seat on the model its nominated profile binds, whatever the launching shell carries.
- **G-2**: A seat with no binding for the nominated profile is a classified refusal at admission that names the seat and the profile, and nothing is spawned.
- **G-3**: The variables of the launching shell never decide a lane's model.
- **G-4**: The binding is recorded and visible: the lane's record lists each seat and its model, and `dispatch status` and `lanes` show them.
- **G-5**: The binding is verified from the store: after a spawn the model the harness recorded for each session is compared with the binding, and a difference is a recorded event naming the seat, the binding and the recorded model.
- **G-6**: The mechanism is a repository truth that cannot drift silently: a static invariant keeps the committed binding complete and derived, and an agent the binding does not cover is detected rather than defaulted.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|--------|--------|
| Roster agents bound in the committed harness configuration | 25 of 25 |
| Model literals or legacy-family variable names in the committed binding | 0 |
| Seats whose child-environment value can come from the launching shell | 0 |
| A profile that binds no model for a roster seat reaching a spawn | 0 (refused at admission) |
| Lanes whose recorded seats match the nominated profile, seat for seat, on the reference host | 1 of 1 checked (manual, §17.5) |
| Divergences detected by the store pivot that are otherwise unreported | 0 |
| Recorded divergence facts per difference (duplicates on re-verification) | 0 |
| Account figures (cost, tokens, balances, quota percentages) in the record, the two read surfaces, or the pull-request evidence | 0 |

### 4.2 Non-Goals

- **NG-1**: The seat table gains no role and no seat. The roster is the delivered 25; `#435` (T2) and `#437` (T4) add theirs.
- **NG-2**: The lifecycle core is not edited — the state fold and write transaction, the `contract`/`state`/`workflow`/`step`/`brief`/`blockers`/`decisions` families, the `pm`/`coder`/`reviewer`/contract-author prompts, and the change-lifecycle guide.
- **NG-3**: Moving seats between profiles, changing a seat's model, or retiring a profile is `#414`'s scope, not this change's.
- **NG-4**: Quota-driven admission and provider exhaustion are `#420`/`#421`; this change reads no quota, no balance and no price.
- **NG-5**: The vocabulary rename `#408` has landed; this change uses the current names and adds no alias.
- **NG-6**: The **per-spawn caller-supplied binding is not extended to carry more than one seat.** TDR-0040's cardinality rule (one spawn binds one seat; N seats are N spawns) stands, and the binding type gains no seat map.
- **NG-7**: No harness configuration document is authored **per spawn**, no harness store or configuration is written at delivery time, and no harness catalogue is read by the product at runtime (`opencode debug agents` and any second pre-session child process remain forbidden).
- **NG-8**: No new prompt-required command family, no new verb, no new flag, and no change to the prompt-required command inventory.
- **NG-9**: No event-taxonomy topic or kind is added. The divergence is a state-layer record fact; publishing it on the daemon's subscribe wire is deferred (§7.3) because a one-shot lane has no daemon and the fact must be durable for it too.
- **NG-10**: Cost and spend attribution, and any account figure, are out of scope; the pivot names models and identities only.
- **NG-11**: The per-agent literal model template (`.opencode/opencode-github-copilot.jsonc`) is not converted here; it is not a discovered configuration (§21, RSK-6).
- **NG-12**: Regenerating the binding block for an adopter repository (an `install`/`doctor` surface) is deferred; the product-level guarantees for an adopter are the admission refusal and the store pivot, which need no generated file.

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | One binding set per lane, resolved once from the nominated profile: for every roster agent its agent identity, seat, resolved model and variable name | Requirement 4's "the lane's record lists each seat and its model" needs one authoritative set; one resolution feeding every consumer prevents the record, the environment and the verification from disagreeing |
| F-2 | A committed harness configuration that binds each roster agent to its own product variable, with no literal model and no legacy variable | Requirement 1's second mechanism, and the only one that reaches seats the product never spawns |
| F-3 | Deny-by-default spawn environment whose model-variable entries are record-only, derived from the binding set | Requirement 3: the launching shell must not be able to decide a model, and the declared set must not be a second authored list that drifts |
| F-4 | Admission refusal for a profile that binds no model for a roster seat, naming the seat and the profile, before any lease or session | Requirement 2: a missing binding must be a refusal, never a default |
| F-5 | Store-pivot verification: the model recorded for each session of the lane compared with the binding, one recorded divergence fact per difference | Requirement 5, and the only detector that survives a surface the repository does not own |
| F-6 | Operator visibility: `dispatch status` lists each seat and its model and the verification; `lanes` shows the bound and diverged facts | Requirement 4's "`dispatch status` and `lanes` show them" |
| F-7 | A repository invariant check that pins the committed binding to the roster and the derived names | G-6: a static drift (a new agent, a renamed seat, a literal slipping in) must fail a gate, not a wallet |

### 5.1 Capability Details

**F-1 — The binding set.** A lane's binding set is computed once, at admission, from the nominated profile, and it is the single input of every downstream consumer. It carries one entry per **roster agent**, in **roster order** (DM-10): the agent identity (the harness agent name, the value the store records and the value `--agent` accepts), the seat the **binding seat resolution** yields for that agent — the agent's `agentOverrides` entry when the profile declares one, else the seat named exactly after the agent, else the profile's only seat when the profile declares exactly one seat, else **no seat at all** (DEC-14) — that seat's resolved model (the pacing-applied `seatModels` value when pacing applied, else the seat's declared `model`), and the variable name derived for the agent. The binding seat resolution is a narrowing of the delivered rule at `packages/core/src/provider/profile.ts:143-150`, whose unconditional fallback returns the first sorted seat for any agent without a seat of its own name; that delivered rule is retained verbatim for the delivered selection paths and is not what the binding uses, so an agent the profile does not name is **unbound** rather than lent another seat's model. The resulting set is total over the roster only for a profile that declares every roster agent a seat or an override, and partial otherwise — the state F-4 refuses. The **roster** is the set of agent identities the delivered seat table declares plus every key of every profile's `agentOverrides`; today both are exactly the 25 agents in `.opencode/agent/`, and the roster is read from the configuration, never hardcoded. The set is pure: identical profile configuration, roster and clock produce an identical set, with no ambient environment read, no store read, no network call and no harness invocation. On a lane whose nomination is absent the set is absent and nothing claims otherwise.

**F-2 — The committed binding.** The repository's harness configuration binds every roster agent's `model` to exactly one variable reference: `{env:<derived name>}`, where the derived name is the product's own per-seat family for **that agent identity**. The block is a repository truth: reviewed in a diff, equal for every checkout and every lane worktree of the branch, and identical across profiles because it names variables rather than models — which profile is nominated is decided per lane, and the value arrives through the variable. Three properties are contractual, not stylistic: the value is a variable reference and never a model literal; the variable is the current product family and never the legacy `ADOS_`-prefixed family; and the name is derived from the agent identity and never a per-seat `envName` override, because a static document cannot follow a per-profile override map. Nothing else in the document changes: no provider, tool, permission, MCP or default-agent setting is touched, and the harness configuration of a repository that nominates no profile is unaffected because no lane spawns without a nomination.

**F-3 — Record-only declared variables.** The spawn environment stays deny-by-default: the child environment is exactly the declared set and every undeclared parent variable is absent. The declared set gains one entry per binding entry, and that entry is marked **record-only**: its value comes from the validated environment record and from nowhere else. A record-only entry that the record does not carry fails the spawn closed with the delivered `harness.spawn.variable-missing` naming the variable; it is never filled from the parent environment, and a parent value for a record-only name is never read, never forwarded and never consulted for precedence. The declared binding entries are **derived from the binding set**, not from a second authored list, so the allowlist cannot drift from the profile; they are declared only for a harness that consumes variables (the opencode kind) and only on the **session-bearing** spawn and resume path, so the bounded version probe and every other pre-session read keep the delivered minimal environment byte-for-byte and the single-probe rule is untouched. A record-only entry is always required; declaring it optional as well is a configuration error. The other four declared names keep their delivered parent-sourced semantics, and none of them is a model.

**F-4 — The admission refusal.** Immediately after the profile nomination and before the credential preflight and the lease claim, admission validates that the nominated profile's binding set covers the whole roster. If any roster agent resolves no seat under the binding seat resolution of F-1 — no `agentOverrides` entry, no seat named after the agent, and either no seat at all or more than one seat, so that the single-seat fallback cannot serve it — the delivery refuses pre-session, reusing the delivered `provider.profile.invalid` identity (a misconfiguration, remediation unchanged: declare `agentOverrides` for the agent or run a profile that declares the seat). This state is reachable through a **validated** configuration: the delivered parser requires only that a profile's `seats` map be non-empty (`packages/core/src/provider/validate.ts:874-876`) and that an `agentOverrides` entry name a declared seat (`:883-885`); nothing requires a seat per roster agent, so a profile that declares two or more seats and omits one roster agent validates and is refused here. A seat whose resolved model cannot be expressed as `provider/model[#variant]` is **not** this gate's business: it keeps its delivered port-boundary refusal (`harness.profile.model-unrepresentable`, after the lease claim, appending no attempt record), and the binding set states the model as resolved so the record and the verification remain truthful about it. The bounded `error.summary` names the profile and the unbound seats in a pinned grammar — `profile <profile> does not bind seat <seat> (<bound>/<required> seats bound; unbound: <seat>[, <seat>…][ +<n> more])`, the seat list in **roster order** (ascending byte order of agent identity, DM-10), naming at most **3** seats and then the counted ` +<n> more` inside the same parenthesis, where `n` is the unbound count minus the named ones, with the profile value and each seat value bounded and single-lined by the delivered `boundedSummaryValue` rule (`PROFILE_SUMMARY_MAX_CHARS = 64`, `packages/cli/src/production.ts:1660-1673`) — so a reader and a fixture both find the seat and the profile in the one delivered disclosure channel, and the `+<n> more` arithmetic is exact. No error-table row, no `detail` member, no exit projection and no envelope shape is added, following the delivered precedent for the same defect class (TDR-0040 amendment A-2, generalised from one caller-named agent to the roster). The refusal appends no lease, worktree, attempt, divergence, handover, lane or queue record, publishes no event, and calls neither the harness nor the store; it is the same pre-session position the nomination refusal already occupies.

**F-5 — The store pivot.** The harness's own store is the only witness to what ran. Two paths read it, both bounded and both read-only. The **recorded pass** runs at the lane's own write moments — at a session acquisition that follows an earlier acquisition (a restart or a resume, when the store already holds groups for the ref) and at the terminal classification — and appends one `dispatch.seat-binding` record per pass that has something new to state. At most **one pass per qualifying moment** and at most **one record per pass**; a lane's qualifying moments are bounded by its configured `lane.restart-budget` plus the one terminal classification (4 passes with the shipped budget of 3, `packages/core/src/config/defaults.ts:79`), so the lane-level record count is a function of that configured bound rather than a constant of its own, and append-on-change keeps it at or below the pass count. The **live projection** computes the same comparison at read time on `dispatch status` and appends nothing. Both compare, for every `(session, agent, model)` group the delivered observed-store contract attributes to the lane's sessions, the recorded model with the binding of the seat that the recorded **agent** resolves to, after normalising the store's `{providerID, id, variant}` into the binding's `provider/model[#variant]` form; the comparison is exact and case-sensitive, and a variant is compared when the binding declares one. Four verdicts are closed and exhaustive: `matched`; `diverged` (both identities present and unequal); `unobserved` (the group carries no model identity, with the closed reason `no-model-identity`); and `unbound` (the recorded agent identity has no binding entry — an agent the configuration never bound, which is exactly the silent fallback the configuration cannot prevent). A recorded divergence fact is identified by `(attempt, session, agent)`; re-verifying the same identity appends nothing, so a difference produces exactly one recorded fact and a second pass that finds the same set is a no-op. A store read failure keeps the store's own classified `state.*` identity, appends no record, and is never projected as a match. The pass reads **identity columns only** — the agent and the model of each session group — and no cost, token, balance, quota or price value is read, named, stored or rendered on either path.

**F-6 — Visible seats.** The lane's record carries the binding set, so the operator read answers the question the operator actually has. `dispatch status` gains the additive `seats` member (the binding set: agent, seat, model, variable, in roster order, bounded at **32** entries — `SEATS_MAX_ENTRIES`, the roster's 25 plus headroom for the T2/T4 seat additions — with a counted `truncation`, so the arithmetic is `kept = 32` and `omitted = roster − 32`) and the additive `seatVerification` member (the comparison: the instant, the per-verdict counts, the bounded entries — at most **64**, reusing the EVT-1 entry bound — and the **basis**). The basis is disclosed because the two sources are not equally authoritative: `recorded` when the lane record carries the binding set, and `resolved-at-read` when a pre-change lane carries only its nomination and the set is resolved from the current configuration at read time — the disclosed, non-authoritative basis TDR-0040 requires, marked as such and never written back. `lanes` carries an additive bounded summary (bound count, diverged count, verified instant) and `lanes show <ref>` carries the per-seat list bounded by the same 32 entries, because a 25-row block per lane would break a bounded table while the single-lane read is exactly where the detail is wanted. The `seatBounds` summary is bounded by construction: two integers (`bound`, `diverged`) plus one optional instant (`verifiedAt`) and no array member, so it carries no truncation member and no entry bound. Every delivered member, line and golden stays byte-identical when the members are absent, and no member carries an account figure.

**F-7 — The invariant.** A repository invariant check computes the roster, the derived names and the values the configuration must carry, and asserts that the committed binding is exactly that: one entry per roster agent, each value the derived variable for that agent, no model literal, no legacy-prefixed name, no second discovered configuration that binds a roster agent's model. It fails with a typed finding naming the agent and the mismatch, and it joins the aggregate quality gate and the `ts-invariants` CI job under the repository's additions-only topology rule, with the check-inventory, topology and bindingness meta-tests updated. The check is static and offline: it reads the repository's committed documents and the configuration resolver, executes nothing, and calls no harness.

## 6. USER & SYSTEM FLOWS

```text
Flow 1 — A lane binds every seat
  dispatch <ref>
    → resolve the harness, validate input, run the preflight
    → nominate the provider profile (delivered)
    → resolve the binding set once from the nominated profile (F-1), each roster
      agent to its override seat, its own-name seat, or its single-seat
      profile's only seat; an agent with none of those is unbound (DEC-14)
    → refuse provider.profile.invalid, naming profile and unbound seats (F-4)   [no lease, no session]
    → claim the lease, provision the worktree (delivered)
    → build the session environment: record-only binding entries from the set (F-3)
    → spawn with the delivered --agent/--model pair for `pm` and the same record
    → the harness reads its committed configuration, resolves each agent's model
      from that agent's variable, and runs every downstream seat on it (F-2)
    → the lane record carries the binding set (F-1, F-6)
```

```text
Flow 2 — Verification from the store
  the lane reaches a verification write moment (a later acquisition, or the terminal classification)
    → one bounded read-only read of the observed store for the lane's sessions (identity columns only)
    → each (session, agent, model) group → seat via the recorded agent → binding
    → matched | diverged | unobserved | unbound
    → at least one new divergence → append one dispatch.seat-binding record (F-5)
    → no difference and no new identity → append nothing
```

```text
Flow 3 — Reading the seats
  dispatch status <ref>
    → the lane's recorded seats, or the set resolved at read time with basis resolved-at-read
    → the newest recorded verification, or a live comparison when the operator asks for it
    → one line per seat: seat, agent, model, variable, verdict
  lanes show <ref>  → the same per-seat list, bounded
  lanes list        → the bounded summary: bound, diverged, verified instant
```

```text
Flow 4 — An unbound or unbindable agent appears after the fact
  the harness records a session whose agent has no binding entry
    → the next verification pass records the group as `unbound`
    → the fact names the agent, the recorded model, and the absence of a binding
    → the operator sees it in dispatch status and lanes
```

```text
Flow 5 — Drift in the committed binding
  a contributor adds an agent, renames a seat, or pastes a literal model
    → the repository invariant check fails, naming the agent and the mismatch
    → the change is remediated before merge
```

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- The binding set as one resolved artifact per lane: agent identity, seat, resolved model and variable name for every roster agent, recorded on the `dispatch.lane` record.
- The committed harness configuration block binding each roster agent to its own product variable, and the statement that it carries no model literal and no legacy-family name.
- The derived per-seat variable name for an **agent identity**, with the delivered grammar, the delivered branding prefix, and a deterministic derivation that needs no per-profile input.
- The record-only declared spawn-environment entry: its contract, its required semantics, its mutual exclusivity with the optional marker, its derivation from the binding set, and its confinement to the session-bearing spawn and resume path.
- The admission gate that refuses a profile binding no model for a roster seat, its identity, its exit, and its pinned bounded summary.
- The store-pivot verification: the observed-store read scope, the comparison normalisation, the four closed verdicts, the divergence identity, the recorded pass's write moments, the live projection, and the no-account-figures rule.
- One additive state record kind for the verification result, with its payload schema, store-scoped key prefix, bounded evidence, fenced append, and post-append verified re-read.
- The additive operator members on `dispatch status`, `lanes`, `lanes show` and the `dispatch.lane` record.
- The repository invariant check and its binding into the aggregate gate and the `ts-invariants` job, with its meta-test updates and negative fixtures.
- The two declared pin updates the change owns: `tests/structure/inventory.json` (the structure inventory the check and the contract suites read) and `tests/fixtures/events/state-additivity-baseline.json` (the state additivity baseline the new record kind extends).
- Phase-7 reconciliation of the affected current-truth pages, and the successor decision record **TDR-0081** (authored, status Proposed) that partially supersedes TDR-0040's C-2 in scope.

### 7.2 Out of Scope

- [OUT] A seat, a role or a tier added to the seat table (`#435`, `#437`).
- [OUT] Any edit to the lifecycle core: the state fold and write transaction, the `contract`/`state`/`workflow`/`step`/`brief`/`blockers`/`decisions` families, the `pm`/`coder`/`reviewer`/contract-author prompts, and the change-lifecycle guide.
- [OUT] Moving a seat between profiles, changing a seat's model, or retiring a profile (`#414`).
- [OUT] Quota-driven admission, provider exhaustion, and any read of quota, balance or price (`#420`, `#421`).
- [OUT] Any alias or second spelling for a renamed concept (`#408` landed; the current names are used).
- [OUT] Widening the single-seat per-spawn binding to a seat map, or spawning N sessions for one dispatch attempt (TDR-0040 ALT-1 and ALT-4 remain rejected).
- [OUT] Authoring harness configuration per spawn, writing any harness store or configuration at delivery time, or reading a harness catalogue through a second pre-session child.
- [OUT] A new prompt-required command family, verb or flag; the prompt-required inventory is unchanged.
- [OUT] A new event-taxonomy topic or kind (NG-9).
- [OUT] Cost, token, spend or account-figure attribution, and any figure of that kind in the record, the read surfaces, or the evidence.
- [OUT] Converting the per-agent literal model template (`.opencode/opencode-github-copilot.jsonc`) to variables.
- [OUT] Generating the binding block for an adopter repository, and any new `install`/`doctor` surface.

### 7.3 Deferred / Maybe-Later

- Publishing the divergence on the daemon's event taxonomy as a `dispatch.attempt` kind, once a lane can be supervised by a daemon that owns the emission projection.
- A per-seat cost and token view over the recorded facts, deliberately deferred with NG-10 so this change cannot be read as a spend surface.
- An `install`/`doctor` action that generates the binding block for an adopter repository from its own roster and brand prefix (NG-12).
- Extending the same binding-and-verification pattern to a second harness kind, once one declares a model-variable surface.
- Converting the copilot literal template to the same variable family (NG-11), which is an adoption convenience rather than a guarantee.

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 REST / HTTP Endpoints

N/A. This change exposes no HTTP surface, calls no vendor API, and reads no endpoint. The only external reads are one local harness configuration document and one local harness store.

### 8.2 Events / Messages

One additive state-layer record kind carries the divergence fact. It is an append-only ledger record inside the existing state schema — the same plane the lane's other durable facts use — and it is not an event-taxonomy topic or kind (NG-9, DEC-6).

| ID | Kind / schema | Key | Payload |
|----|---------------|-----|---------|
| EVT-1 | Record kind `dispatch.seat-binding`, payload schema `delivery.dispatch.seat-binding.v1` | store-scoped, `dispatch.seat-binding:<ref>` | `ref`, `repository`, `attemptId`, `providerProfile`, `verifiedAt`, `basis` (`recorded` only — a written record always carries the recorded set), `entryCount`, `entries[]` (`sessionId`, `agent`, `seat` or `null`, `bindingModel` or `null`, `recordedModel` or `null`, `verdict` over the closed `matched`/`diverged`/`unobserved`/`unbound`, `reason` only for `unobserved`), `counts` (per verdict), and a counted `truncation` when the entry bound was reached |

Exactly one record is appended per pass that states something new: a pass whose entry set equals the newest record for the attempt appends nothing, and a pass that adds at least one new or changed entry identity appends one record whose fold supersedes the earlier one. Entries are ordered by the **roster order** of their recorded agent (DM-10) and then by session identity in ascending byte order, so two passes over the same facts serialise to the same byte sequence and the append-on-change comparison needs no set semantics. The fold over the family for a ref yields the latest verdict per `(attempt, session, agent)`; the number of `diverged` and `unbound` identities in the fold equals the number of differences. Each entry's strings are bounded (agent, seat, model and variable each at most 200 bytes), the entry list is bounded at 64 with a counted truncation, and the payload carries no prompt text, no transcript, no tool output, no credential and no account figure. Appends use the store's single-writer fence with a post-append verified re-read, as every other additive kind does; a wrong record kind, a malformed payload or a count mismatch is the store's classified `state.store.torn`, never a zeroed verification.

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | Committed binding block | The repository harness configuration's per-agent `model` map: one entry per **roster agent**, value exactly a reference to that agent's own product variable. Key: the agent identity. Value grammar: a variable reference only — a model literal, a legacy-prefixed name, or another agent's variable is a violation (AC-F2-1, AC-F7-1). The block names no model, so it is identical for every profile and every lane. |
| DM-2 | Derived binding variable name | For an **agent identity**: the product's delivered per-seat family shape, head `OC_`, the branding environment prefix, `AGENT`, the agent token (the identity uppercased, every run outside `[A-Z0-9]` collapsed to one `_`, edges stripped), and `MODEL`. Deterministic, one name per agent, computed from configuration values and never from a per-seat `envName` override, so a static document can name it and a per-profile override map cannot break it. |
| DM-3 | Binding set entry | `{agent, seat, model, variable}`: the roster agent identity, the seat the **binding seat resolution** yields for it (its `agentOverrides` entry, else the seat named exactly after it, else the profile's only seat when the profile declares exactly one seat, else none — DEC-14), that seat's resolved model (pacing-applied when pacing applied), and DM-2's name. Total over the roster only for a profile that declares every roster agent a seat or an override, and partial for a profile that omits one (the state F-4 refuses); entries are ordered by DM-10's roster order. The single input of DM-4, DM-5, DM-7 and DM-8. |
| DM-4 | `dispatch.lane` additive member | `seats[]` — the DM-3 entries recorded at every `active` acquisition and on the terminal record, in roster order and bounded at 32 entries with a counted truncation. Additive and optional: absent on a pre-change record, and a record without it reads normally. |
| DM-5 | Environment record additive entries | The `data-v1` record is built **per roster agent** rather than per seat: one `set` entry per DM-3 entry, named by DM-2 and valued by that agent's DM-3 model, plus each declared seat whose name is not a roster agent identity, which keeps its delivered seat-keyed entry (and its `envName` override) unchanged, and one name never appears twice (the delivered duplicate-name refusal stands). The delivered builder iterates the seat map one entry per **seat** in ascending seat-name order (`packages/core/src/provider/profile-env-record.ts:273-293`); the agent-keyed pass over the binding set is therefore part of this element, and it consumes a complete binding set — a profile that binds no seat for a roster agent produces no complete set, so no lane reaches the build (F-4), while the standalone `provider profile resolve --for-spawn` command keeps its delivered seat-keyed output and gains no agent-keyed entry for an agent the profile does not bind. For a profile with no `agentOverrides` the names and values are exactly the delivered ones, because the agent token and the seat name coincide. |
| DM-6 | Deny-by-default entry marker | The declared variable entry gains one additive optional marker, `valueFrom: "record"`: the value comes from the validated record only, the parent environment is never consulted, and absence is the delivered `harness.spawn.variable-missing` failure naming the variable. Required semantics; mutually exclusive with the `optional` marker, and the combination is a configuration error. Variable-only, exactly as the delivered optional marker is. |
| DM-7 | Verification record | The EVT-1 payload: the pass instant, the nomination, the bounded per-group entries with the closed verdict, the per-verdict counts, and the counted truncation. Identity of a divergence fact: `(attempt, session, agent)`. Entries are ordered by the roster order of their recorded agent, then by session identity in ascending byte order. |
| DM-8 | `dispatch status` additive members | `seats` (the DM-3 list in roster order, bounded at 32 entries with a counted truncation) and `seatVerification` (`{basis, verifiedAt?, counts, entries[], truncation?}`, entries bounded at 64), where `basis` is `recorded` when the lane record carries DM-4 and `resolved-at-read` when the set was resolved from the current configuration for a pre-change lane — disclosed, never written back, and never presented as the lane's record. |
| DM-9 | `lanes` additive members | `seatBounds` (`{bound, diverged, verifiedAt?}` — two integers plus an optional instant and no array member, so it carries no truncation) on every lane of `lanes list` and `lanes show`; the full DM-3 list (bounded at 32) and the bounded verification entries (at most 64) on `lanes show <ref>` only. Absent members render byte-identically. |
| DM-10 | Roster | The agent identities the delivered seat table declares, plus every key of every profile's `agentOverrides`, read from configuration and never hardcoded, ordered by **ascending byte order of the agent identity** (UTF-8 code-unit order, which is the order the delivered seat-map iteration yields: `Object.keys(seats).sort()`, `packages/core/src/provider/profile-env-record.ts:279`). That one order is the canonical order of DM-3, DM-4, DM-7, DM-8 and DM-9, and of the unbound seats named by F-4's summary. The set every other element quantifies over. |

### 8.4 External Integrations

- **The harness configuration surface.** The repository's committed harness configuration is read by the harness when a session starts. The contract this change relies on is the harness's documented substitution of `{env:VARIABLE}` inside a configuration string, plus its documented precedence, under which a project configuration outranks a user-global one. The repository already exercises the substitution in the same document. No harness configuration is written at delivery time and no catalogue is read.
- **The observed harness store.** The verification reads the harness's own session store, read-only and locally, restricted to the identity columns of each session group (agent, model). This is the same observed-store contract the delivered telemetry capture already reads; no new store reader, no schema coupling beyond the delivered contract, no network call, no write.
- **No vendor integration.** No model provider, quota endpoint, balance endpoint or tracker is contacted by any path this change adds.

### 8.5 Backward Compatibility

- **No delivered surface is removed or renamed.** The per-spawn `--agent`/`--model` binding, the `data-v1` record's header, grammar, limits and per-seat entries, the four delivered spawn-environment names, the lane record's fields, and every delivered `dispatch status` and `lanes` member keep their shape and meaning; every addition is optional and renders byte-identically when absent.
- **No schema-version bump and no migration.** The verification well is a new additive record kind inside the existing state schema; a pre-change store reads unchanged and a pre-change lane record simply carries no `seats[]`.
- **No behavioural regression for a role-less spawn.** A composition that supplies no caller agent identity still binds nothing at the port, sends no `--agent`/`--model`, and its seats are bound by the configuration exactly as any other lane's are — the per-spawn binding was never what bound them.
- **The version probe and pre-session reads are untouched.** The derived binding entries are declared only on the session-bearing path, so the one bounded probe keeps the delivered minimal environment and the single-probe rule.
- **One behaviour changes, and only at admission.** A profile that declares a seat for some roster agents but not all was accepted before and silently lent each unnamed agent the alphabetically first seat's model; it is now refused by name (DEC-14, RSK-10). Nothing about a complete profile's resolution, the env record's names or values, the delivered `targetSeatName`, the per-spawn binding or any read surface changes.
- **A repository with no profile declared behaves as delivered.** No lane spawns without a nomination, so the empty-by-default refusal is unchanged and no new failure appears earlier.

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Determinism and purity of the binding set | Identical profile configuration, roster, policy and clock produce a byte-identical set, environment record and declared entry list across repeated runs; 0 ambient environment reads, 0 store reads, 0 network calls, 0 harness invocations, 0 writes in the resolution |
| NFR-2 | Refusal completeness and pre-session position | 100% of unbound-seat refusals name the profile and at least the first unbound seat in the pinned summary grammar, the named seats in roster order, at most 3 named with an exact ` +<n> more` for the rest; 0 leases, worktrees, attempts, lane records, queue records or events appended; 0 spawn or resume calls |
| NFR-3 | Shell independence | 0 of the roster's model variables can take a value from the launching shell; the child environment's key set equals the declared set exactly, and 0 undeclared parent names reach the child |
| NFR-4 | Verification cost and idempotence | The guarantee is per moment, not per lane: at most 1 bounded read-only store read and at most 1 recorded pass per qualifying write moment, and at most 1 record per pass; append-on-change only, so a pass that repeats the newest entry set appends 0 records and a difference yields 0 duplicate facts per `(attempt, session, agent)`; recorded passes per lane are bounded by the configured `lane.restart-budget` plus 1 terminal classification (4 with the shipped budget of 3), which the configuration can move, so no constant is asserted here; 0 writes to the harness store; 0 network calls |
| NFR-5 | Evidence bounds and secrecy | Per verification record: entries ≤ 64 with counted truncation; each agent, seat, model or variable string ≤ 200 bytes; payload ≤ 16 KiB. `dispatch status` `seats` and the `lanes show` per-seat list ≤ 32 entries with counted truncation; `seatBounds` carries no array member; the refusal summary names ≤ 3 unbound seats with an exact counted remainder and bounds each profile and seat value by the delivered 64-character single-line rule. 0 account figures, 0 credential material, 0 prompt or transcript content on the record, on `dispatch status`, on `lanes`, or in the pull-request evidence |
| NFR-6 | Additivity | 0 delivered members removed, renamed or retyped; a pre-change record reads unchanged; an absent additive member renders byte-identically; no state schema-version bump and no migration |
| NFR-7 | Static bindingness | The invariant check is a member of the aggregate quality gate and a step of the `ts-invariants` CI job; 0 violations on the delivered tree; 4 of 4 planted drift classes (a literal, a legacy-prefixed name, a missing roster entry, a mistyped name) fail it |
| NFR-8 | Coverage | 25 of 25 roster agents bound in the committed configuration and in each of the two committed profiles' binding sets; 100% of a lane's recorded session groups receive exactly one verdict on a successful pass |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

- **The one new observable is the verification record** (EVT-1): per-verdict counts, the bounded entries, and the pass instant. It is the only write this change adds, and it is the durable trace of what ran where.
- **Two read projections change and no metric is invented.** `dispatch status` and `lanes` project the recorded facts; no counter, histogram, dashboard, alert rule or log line is added, and no telemetry schema changes. The divergence is observable through the delivered read surfaces and the ledger, which is where the operator already looks.
- **Absence is disclosed, never inferred.** A lane with no recorded verification reads as absent (not as `matched`); an `unobserved` group carries its closed reason; a store read failure keeps the classified identity and produces no record. No surface ever reports "all seats matched" from the absence of a divergence.
- **No account figures, at any point.** The verification reads identity columns only, and neither the record nor the two surfaces nor the pull-request evidence carries a cost, token, balance or quota value. This is a privacy boundary about the owner's spend as much as a scope boundary (NG-10, §20).

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | A machine-wide or managed harness configuration outranks the repository's own, so a lane still runs a foreign model | H | M | The repository configuration binds every agent (F-2); the store pivot records the divergence for the lane (F-5) and shows it on both surfaces (F-6); the invariant keeps the committed block complete (F-7). Detection is universal even where prevention is not | M |
| RSK-2 | The harness's substitution semantics differ from the documented ones (no substitution on a `model` field, or a different precedence) | H | L | The mechanism is verified by one controlled substitution probe as the delivery's first evidence and selects the carrier surface (DEC-10); the contract — agent → product variable, no literal, no legacy name — is carrier-independent, so a surface change does not reopen the decision | L |
| RSK-3 | An unset variable resolves to an empty model and the harness silently falls back to a default | H | L | Admission refuses an unbound seat before any spawn (F-4); the record is complete by construction and a record-only entry fails the spawn closed rather than inheriting (F-3); the pivot records `unbound`/`diverged` after the fact (F-5) | L |
| RSK-4 | The committed block drifts (a new agent, a renamed seat, a pasted literal) | M | H | The invariant check pins roster, derivation and values and fails the gate (F-7, NFR-7); admission refuses a roster seat the profile does not bind (F-4) | L |
| RSK-5 | The observed-store shape drifts and the pivot cannot read the recorded model | M | M | The pivot consumes the delivered observed-store contract and its classified failure model; a failure appends nothing and is never a match; the absence is visible on the read surfaces | M |
| RSK-6 | The per-agent literal model template is copied into a discovered configuration by an operator and outranks the block | M | L | It is not a discovered configuration (NG-11); the pivot would record the divergence; the page set states the precedence risk plainly; converting it is deferred with a named follow-up | L |
| RSK-7 | The mechanism contradicts TDR-0040 C-2 (no harness configuration document, allowlist neither widened nor mutated) and ships undecided | M | H | The successor record **TDR-0081** is authored and stands at `Proposed` before delivery (DEC-11), with its owner acceptance at the pull-request review; the cardinality rule, the no-per-spawn-document rule, the no-second-child rule and the no-store-write rule are all preserved, so the amendment is narrow and explicit | L |
| RSK-8 | The 1,150-call, ~490M-cache-read defect class is prevented but not re-measured live during delivery | H | M | The acceptance set requires a reference-host pivot recorded on the pull request (AC-F5-4); the delivery does not self-dispatch, so the evidence is either the delivered read over an existing lane or the first post-merge lane, both stated | M |
| RSK-9 | The pivot's write moments are too sparse to catch a mid-lane divergence before the terminal classification | M | M | The live projection on `dispatch status` computes the same comparison on demand with zero appends, so an operator can see a mid-lane divergence without waiting for a write moment | L |
| RSK-10 | A profile that legitimately serves a subset of the roster becomes inadmissible, and a configuration that today borrows the alphabetically first seat for an unnamed agent starts refusing | L | M | The behaviour change is deliberate and named: the delivered `targetSeatName` fallback (first sorted seat) lent an unnamed agent another seat's model silently, which is the defect this change closes; the binding narrows to the agent's own seat or its override, keeping the fallback only for a genuinely single-seat profile (DEC-14), and the delivered selection paths keep `targetSeatName` unchanged, so the regression surface is admission only — every refusal names the agent and the remediation (declare the seat or the `agentOverrides` entry). A partial profile cannot serve a lane that may use any seat, so the refusal is the honest outcome | L |

## 12. ASSUMPTIONS

- **A-1**: The harness substitutes `{env:VARIABLE}` inside a per-agent `model` configuration value under the supported window, and resolves an unset variable to an empty string. Labelled ASSUMPTION: the documented substitution surface and the repository's own use of it support it, but no probe on a `model` field has been run; DEC-10 owns the probe.
- **A-2**: A discovered project configuration outranks a user-global one, per the harness's documented precedence; a system-wide or managed configuration still outranks both (RSK-1).
- **A-3**: The lane's worktree carries the committed configuration, because the configuration is a tracked file of the branch the lane runs; a lane provisioned before the change carries the older document and is covered by the pivot rather than by prevention.
- **A-4**: The observed store records, for each session group, the agent identity and the model that ran, and reports the delivery's own role names as agent identities (TDR-0040 Facts, unchanged).
- **A-5**: The roster equals the 25 agents in `.opencode/agent/` today, and both committed profiles declare all 25; the roster is nevertheless read from configuration, never hardcoded.
- **A-6**: The branding environment prefix that the record's name grammar uses is resolvable at the composition edge from configuration, so the derived names are product values and not literals.
- **A-7**: The store's identity reads need no new reader: the delivered observed-store contract already exposes the session-group identity facts, and this change only narrows the columns it reads.
- **A-8**: The delivered `provider.profile.invalid` identity and its remediation text remain appropriate for a profile that binds no seat, because the remedy is exactly the profile edit the identity already prescribes.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|-----------|------|-------|
| Depends on | Delivered provider profiles, seats, `agentOverrides` and `targetSeatName` (GH-234, GH-374, GH-377) | The binding set is a pure function of the nominated profile; no schema change |
| Depends on | Delivered `data-v1` environment record and its name grammar (GH-234) | DM-5 extends the entry set; the header, allowlist pattern and limits are unchanged |
| Depends on | Delivered per-spawn binding and deny-by-default environment (GH-233, GH-335; TDR-0040, TDR-0021) | DM-6 adds one marker; the four delivered names and the precedence rule for them are unchanged |
| Depends on | Delivered dispatch admission, nomination and `dispatch.lane` record (GH-239, GH-294) | The gate sits beside the nomination; DM-4 is additive |
| Depends on | Delivered observed-store telemetry contract (TDR-0040) | The pivot reads its identity facts; no schema coupling is added |
| Depends on | Delivered state layer and its additive-kind discipline (GH-222, GH-223) | EVT-1 follows the delivered fenced-append and verified re-read pattern |
| Depends on | The aggregate quality gate, the `ts-invariants` CI job, and the inventory/topology/bindingness meta-tests | The invariant joins both, additions-only |
| Blocks | Any later seat-cost or seat-quality work that assumes a seat's model is the profile's model | Those stories can rely on the recorded set once it exists |
| Related | `#414` (moving seats), `#420`/`#421` (quota and exhaustion), `#435`/`#437` (T2/T4 seats) | Explicitly not this change (§7.2) |
| External | The installed opencode harness under the pinned supported window | Configuration substitution and the observed store, both local |
| Requests | **TDR-0081** — the successor record to TDR-0040 (DEC-11) | Authored 2026-12-01, status `Proposed`: it partially supersedes TDR-0040 C-2 by scoped supersession and keeps C-1/C-3/C-5/C-6 and TDR-0054 unchanged; the owner's acceptance is recorded at this change's pull-request review |

## 14. OPEN QUESTIONS

| ID | Question | Context | Status |
|----|----------|---------|--------|
| OQ-1 | Does the supported harness substitute `{env:VARIABLE}` inside a per-agent `model` configuration value, and does a project configuration outrank a user-global one? | A-1 and A-2 assert it from documentation and from this repository's own use of the substitution; no probe has been run on a `model` field. | **Not an owner question.** Resolved by the change's first controlled probe, recorded as evidence before the carrier is committed to (DEC-10). The contract is carrier-independent: if the configuration file's `model` field is not substituted, the same binding block moves to the agent definition's `model` field, which the same invariant pins, and no acceptance criterion or decision changes |
| OQ-2 | Should a profile that binds only a subset of the roster be admissible for a lane that will never use the unbound seats? | A lane can call any subagent, so no caller can bound the seats it will need. | **Resolved as a decision**, not an open question: refused (DEC-5, RSK-10). A per-lane required-seat subset would be a dispatch run-contract change and is out of scope |

No open question blocks delivery, and no question is raised for the human owner: the ticket leaves exactly one engineering choice open, and it is taken and justified in DEC-1.

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | **The mechanism of record is the committed harness configuration binding each agent to the product's seat variable.** The per-spawn `--agent`/`--model` binding is *not* extended into a seat map and is *not* the mechanism that binds a lane's seats. Justification: a lane's downstream seats are spawned by the harness on the PM session's behalf, so they are never calls at the product's harness port; a caller-supplied per-spawn binding can therefore only ever describe the one identity the product spawns (`packages/cli/src/production.ts:1825-1898`, `:5001`). The ticket's first mechanism is stated as an explicit non-goal for that reason (NG-6), together with the two shapes TDR-0040 already rejected: N seats in one spawn, and one dispatch spawning N sessions. | Choosing the first mechanism would satisfy the letter of the requirement for `pm` and none of it for the seats the defect measured; choosing the second closes the path the harness actually takes. The choice is made against observed surfaces, not preference. | 2026-12-01 |
| DEC-2 | **The delivered per-spawn binding is retained unchanged for the identity the product spawns**, and its value is the same one the configuration variable carries, because both derive from one resolution of the same seat. It is a belt, not the mechanism. | Removing it would regress a delivered, tested contract (TDR-0040 decision, TDR-0054) and would lose the argv-level statement of intent that the store pivot compares against for `pm`. Two carriers with one source cannot disagree by construction, and the pivot proves it. | 2026-12-01 |
| DEC-3 | **The binding variable is agent-keyed, not seat-keyed.** One name per **agent identity** (DM-2), valued by the seat the binding seat resolution yields for that agent (DEC-14). The record keeps its delivered seat-keyed entry for a seat that is not a roster agent, and one name never appears twice. A per-seat `envName` override never names a binding entry. | A committed document cannot follow a per-profile `agentOverrides` map, so a seat-keyed name would break the moment a profile redirects an agent. Agent-keying makes the static document correct for every profile, keeps the delivered name grammar (`OC_<PREFIX>_AGENT_<TOKEN>_MODEL`) and its exact allowlist, and leaves today's names and values identical because agent and seat names coincide. The `envName` exclusion keeps the static document derivable. | 2026-12-01 |
| DEC-4 | **The declared model variables are record-only** (DM-6): the parent environment is never consulted for them, absence fails the spawn closed, the marker is required and mutually exclusive with `optional`, and the declared entries are derived from the binding set rather than authored in configuration. There is no opt-out configuration key. | This is the whole of requirement 3. The delivered seam's fallback (`record?.[name] ?? parentEnvironment[name]`, `packages/core/src/domain/harness-spawn-env.ts:77`) would let a shell variable decide a model whenever the record missed the name, and a static list of names would drift from the roster. Deriving the declared set from the record's own names keeps the allowlist deny-by-default and exactly as wide as the product's own computation; an opt-out would make "never" false. | 2026-12-01 |
| DEC-5 | **A profile that binds no model for a roster seat refuses at admission with the delivered `provider.profile.invalid` identity**, exit `1`, remediation unchanged, facts in the bounded `error.summary` in a pinned grammar naming the profile and the unbound seats in roster order (ascending byte order of agent identity), at most 3 seats named with an exact counted `+<n> more` and each value bounded and single-lined by the delivered 64-character rule, with no error-table row, no `detail` member and no envelope change. The check runs immediately after the nomination and before the credential preflight and the lease claim. | Generalises the delivered precedent for the same defect class (TDR-0040 A-2: an agent the profile assigns no seat refuses through this identity with its facts in the bounded summary) from one caller-named agent to the roster the lane may actually use. Adding an identity would widen a closed vocabulary for a defect whose remedy the existing remediation text already states, and the pinned grammar with its exact bound gives the fixture and the operator a stable oracle. | 2026-12-01 |
| DEC-6 | **One new additive state record kind, `dispatch.seat-binding` (EVT-1, DM-7)**, with `delivery.dispatch.seat-binding.v1`, a store-scoped `dispatch.seat-binding:<ref>` key prefix, the four closed verdicts, a `(attempt, session, agent)` divergence identity, append-on-change only, and no derived projection. **No event-taxonomy topic or kind is added** (NG-9). | The fact must be durable for a one-shot lane, which has no daemon and no subscribe surface, and every other durable lane fact in this engine is a record kind; the taxonomy observes and cannot be the carrier. Append-on-change plus a per-identity grain makes "exactly one event per difference" a property of the ledger rather than of a caller's discipline. | 2026-12-01 |
| DEC-7 | **Surface shape:** `dispatch status` gains `seats` and `seatVerification` (DM-8); the `dispatch.lane` record gains `seats[]` (DM-4); `lanes list` and `lanes show` gain the bounded `seatBounds` summary (DM-9) and the full per-seat list appears on `lanes show <ref>` only. | The ticket requires both surfaces to show the seats; a 25-row block per lane would break the bounded table and its byte guard, while the single-lane read is exactly where the detail belongs, and the summary answers the fleet question ("is any lane diverged?") without it. Every addition follows the delivered additive-optional pattern of `worktreePath`, `behind`, `lanePush` and `leaseHolder`. | 2026-12-01 |
| DEC-8 | **The pivot has two paths with one comparison:** a recorded pass appended at the lane's own write moments (a later acquisition, the terminal classification), and a live read-time projection on `dispatch status` that appends nothing. Both read the delivered observed-store identity facts, compare exactly, and produce the four closed verdicts. The live projection discloses `basis` — `recorded`, or `resolved-at-read` for a pre-change lane whose binding set is resolved from the current configuration — and never writes the resolved-at-read set back. | One comparison rule prevents two oracles. The recorded pass gives durability and the "one event per difference" property; the live projection is what makes the requirement checkable on a lane that ran before the change (AC-F5-4) and is what lets an operator see a mid-lane divergence without waiting for a write moment (RSK-9). The disclosed basis is TDR-0040's own rule that a seat is never rebuilt at capture time and presented as the run's record. | 2026-12-01 |
| DEC-9 | **The committed binding block is pinned by a repository invariant check** that computes the roster, the derived names and the required values and asserts exactly them, forbidding a model literal, a legacy-prefixed name, a missing roster entry, a mistyped name and a second discovered configuration binding a roster agent's model. It joins the aggregate gate and the `ts-invariants` job with the inventory/topology/bindingness meta-tests updated, and it is static and offline. | The mechanism's truth is a committed document, so its correctness must be a gate rather than a reviewer's attention; the roster, the names and the values are all computable from configuration, so the check needs no fixtures of the world. This is also what stops the block from silently covering 24 of 25 agents after a roster change. | 2026-12-01 |
| DEC-10 | **The carrier surface is verified before it is depended on.** The change's first delivery evidence is one controlled substitution probe (a session-bearing invocation whose environment carries a known binding variable, observing the recorded model) establishing that the harness substitutes the variable in the configuration's `model` field and that a project configuration outranks a user-global one. Primary surface: the repository's committed harness configuration file. If the probe shows the field is not substituted, the same block moves to the agent definition's `model` field, which the same invariant pins. The probe is a delivery-time evidence step; the runtime gains no child process and reads no catalogue (NG-7). | A-1 is an assumption, and the whole mechanism rests on it; probing it once, in delivery, is cheaper than discovering it in a lane. Because the contract is stated as agent → product variable rather than as "a key in a file", the alternate surface is a plan change and not a specification change, and the acceptance criteria do not move. | 2026-12-01 |
| DEC-11 | **The successor decision record is TDR-0081, authored and standing** (`doc/decisions/TDR-0081-seat-model-binding-amends-tdr-0040-c-2.md`, status `Proposed`, owner acceptance at this change's pull-request review), because the mechanism contradicts two clauses of TDR-0040's constraint C-2 (`doc/decisions/TDR-0040-…:122,135`): "no harness configuration document is authored or read for model selection" and "the declared environment allowlist is neither widened nor mutated". TDR-0081 supersedes exactly those two clauses by **scoped supersession** and keeps C-1's cardinality, C-3's no-fabrication rule, C-5's delivered surfaces, C-6's pre-session closed-identity discipline and every prohibition on a per-spawn document, a second pre-session child and a harness store write. Its amendment is two-part: a **committed** (never per-spawn) harness configuration carrying variable references only, and a **record-only** widening of the declared allowlist derived from the product's own binding set. TDR-0054's `pm` identity and single-seat binding are recorded as unchanged, and TDR-0040 itself is not edited. | The constraint's purpose was to stop the per-spawn document carrier, the second source of model truth and the second pre-session child (its own ALT-1 rejection). A committed document that names only product variables is none of those: it authors nothing per spawn, holds no model, and needs no catalogue read. Because the clause is `negotiable: no`, the amendment is recorded as a successor record rather than assumed, and the scoped supersession keeps the untouched clauses readable in their original record. | 2026-12-01 |
| DEC-12 | **No account figure anywhere.** The pivot reads identity columns only, and neither the record, `dispatch status`, `lanes`, nor the pull-request evidence carries a cost, token, balance or quota value; the pull-request check records the seat-to-model mapping alone. | The requirement is a model-binding guarantee, not a spend surface, and the owner's account figures are not needed to prove it. Keeping them out also keeps the change clear of `#420`/`#421` and of the spend plane entirely (NG-10, §20). | 2026-12-01 |
| DEC-13 | **The per-agent literal model template is out of scope and stays inert.** `.opencode/opencode-github-copilot.jsonc` keeps its literal map; it is not a discovered configuration, the invariant inspects only discovered configurations, and the pivot would record any divergence if an operator were to copy it into one. | Converting it is an adoption convenience with no bearing on this repository's lanes, and touching it would widen the change into the adoption surface. The residual is named (RSK-6) rather than hidden. | 2026-12-01 |
| DEC-14 | **The binding uses a narrowed seat resolution; the delivered `targetSeatName` is not changed.** For a roster agent the binding resolves its `agentOverrides` entry, else the exactly-named seat, else the profile's only seat when the profile declares exactly one seat, and otherwise **no seat** — which is the refusal F-4/DEC-5 states. The delivered rule (`packages/core/src/provider/profile.ts:143-150`), whose fallback returns the first sorted seat unconditionally, keeps that behaviour on the delivered selection paths (the vision capability gate and the per-seat substitution re-check) and is pinned there as delivered. Chosen as the narrowing repair: the alternative was to restate the refusal on a construction that a validated profile can actually produce, and no such construction exists — the parser forbids an empty `seats` map (`packages/core/src/provider/validate.ts:874-876`) and an override naming an undeclared seat (`:883-885`), so with the unconditional fallback every non-empty profile binds every agent and the refusal, RSK-10 and F-4's justification would all rest on an unreachable state. | The narrowing is what makes the guarantee real: an agent the profile does not name must be refused, not silently lent the alphabetically first seat's model, which is the same class of silent substitution the change exists to remove. Keeping `targetSeatName` as delivered confines the change to the binding, so the delivered selection behaviour and the test that pins the agent-less `DENIED TRAP` arm (`tests/behaviour/provider-policy-adoption.test.ts:870-878`) are untouched; the regression surface is admission only and is named in RSK-10. A single-seat profile still serves a whole roster from its one seat, which is what such a profile means. | 2026-12-01 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|-----------|--------|
| Repository harness configuration (`.opencode/opencode.jsonc`) | Updated: one `model` binding per roster agent, each a reference to that agent's product variable |
| Provider profile resolution (`targetSeatName`, `seatModels`, `resolveProfileForSpawn`) | Consumed as delivered: `targetSeatName`, `seatModels` and the spawn-time resolution keep their delivered behaviour, and the binding set is a pure projection over them through the narrower binding seat resolution (DEC-14) |
| `data-v1` environment record | Updated: built per roster agent from the binding set rather than per seat (DM-5), so an agent whose name differs from its seat gets the agent-keyed entry; header, grammar and limits unchanged |
| Harness execution-environment descriptor and its deny-by-default builder | Updated: the record-only marker (DM-6) and the derived declared entries |
| Dispatch admission | Updated: the binding gate immediately after the nomination (F-4), with the narrowed binding seat resolution (DEC-14) |
| Dispatch lane record (`dispatch.lane`) | Updated: additive `seats[]` (DM-4), bounded at 32 entries |
| State layer | Updated: one additive record kind (EVT-1) |
| `dispatch status` | Updated: additive `seats` (bounded at 32) and `seatVerification` (entries bounded at 64) (DM-8) |
| `lanes list` / `lanes show` | Updated: additive `seatBounds`, and the per-seat list on the show form (DM-9) |
| Repository invariant check battery | Updated: one new check plus its negative fixtures and the inventory/topology/bindingness meta-tests (F-7) |
| `tests/structure/inventory.json`, `tests/fixtures/events/state-additivity-baseline.json` | Declared pin updates: the structure inventory gains the new files, and the state additivity baseline gains the new record kind |
| `doc/spec/features/feature-provider-profiles.md` | Updated in phase 7: the spawn-integration paragraph, the seat table's binding statement, and the per-seat variable family |
| `doc/spec/features/feature-harness-adapters.md` | Updated in phase 7: the record-only marker, the derived declared entries, and the replacement of the "declares no model variable" statement |
| `doc/spec/features/feature-dispatch-engine.md` | Updated in phase 7: the admission step, the lane record member, the verification record, and the two read surfaces |
| `doc/spec/features/feature-state-layer.md` | Updated in phase 7: the new additive record kind |
| `doc/spec/features/feature-config-layer.md` | Updated in phase 7: the record-only declared entry and its validation |
| `doc/spec/features/feature-scheduling-engine.md` | Updated in phase 7: the `lanes` additive members |
| Reference pages: `status`, `lanes`, `dispatch` | Updated: the new members and the refusal |
| `doc/overview/glossary.md`, `doc/00-index.md` | Updated: seat binding, binding set, roster, record-only entry, store pivot, verdicts |
| TDR-0040 (and TDR-0081) | TDR-0081 is authored (status `Proposed`) and named here: it partially supersedes TDR-0040 C-2 by scoped supersession and leaves C-1/C-3/C-5/C-6 and TDR-0054 unchanged; its owner acceptance is recorded at this change's pull-request review, and TDR-0040 is not edited in place (DEC-11) |
| An adopter repository | Not modified: the admission refusal and the pivot are its guarantees; generation is deferred (NG-12) |

## 17. ACCEPTANCE CRITERIA

### 17.1 The binding set (F-1)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F1-1 | **Given** a lane admitted under a named profile, **when** its binding is resolved, **then** one binding set exists carrying exactly one entry per roster agent, in roster order, with the agent identity, the seat the binding seat resolution yields (DEC-14), that seat's resolved model and the agent's variable name; the recorded `dispatch.lane` `seats[]`, the environment record's binding entries, the declared environment entries and the verification's reference all read that one set, and resolving it twice with identical configuration and clock yields a byte-identical result with no ambient environment read, no store read, no network call and no harness invocation. | F-1, DM-2, DM-3, DM-4, DM-5, DM-10, NFR-1, NFR-8 |
| AC-F1-2 | **Given** a profile that redirects an agent to a differently named seat through `agentOverrides`, **when** the binding set is resolved, **then** that agent's entry names the agent, carries the override seat's resolved model, and publishes it under the agent's own variable; the redirected seat's own name appears in no entry the agent consumes, and no name appears twice in the record. | F-1, DEC-3, DM-3, DM-5 |

### 17.2 The committed configuration (F-2)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F2-1 | **Given** the repository's committed harness configuration, **when** it is inspected, **then** every roster agent carries a `model` whose value is exactly a reference to that agent's own product variable, with zero model literals, zero legacy-prefixed variable names and zero references to another agent's variable; and no other setting in the document is changed. | F-2, DM-1, DM-2, DEC-3 |
| AC-F2-2 | **Given** a lane admitted under a profile and spawned from a hostile launching environment that exports model-shaped variables — the product's own binding names, the legacy-prefixed family, and generic harness model names — each with a wrong model, **when** the lane's child environment is built and every seat resolves its model, **then** each of the 25 seats resolves to its nominated profile's model, the child environment's key set equals the declared set exactly, and zero hostile names reach the child. | F-2, F-3, DM-6, NFR-3, NFR-8 |

### 17.3 The record-only declared entry (F-3)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F3-1 | **Given** a declared binding entry marked record-only and absent from the record, **when** the spawn environment is built, **then** the spawn fails closed with `harness.spawn.variable-missing` naming the variable, the parent environment's value for that name is never used, and no partial environment is produced. | F-3, DM-6, NFR-3 |
| AC-F3-2 | **Given** a host that declares a binding entry as both record-only and optional, **when** the configuration is validated, **then** it is refused with the delivered `config.value.invalid` naming the field, and no spawn is attempted. | F-3, DM-6 |
| AC-F3-3 | **Given** the bounded version probe and every pre-session read, **when** their environment is built, **then** it is the delivered minimal declaration with zero binding entries, and the single-probe rule and its byte-identical environment hold. | F-3, NFR-6 |

### 17.4 The admission refusal (F-4)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F4-1 | **Given** a validated profile that declares two or more seats and declares neither a seat named exactly after a roster agent nor an `agentOverrides` entry for that agent — a shape the parser accepts, because it requires only a non-empty `seats` map (`packages/core/src/provider/validate.ts:874-876`) and overrides that name declared seats (`:883-885`) — **when** the delivery reaches admission, **then** it refuses with `provider.profile.invalid` at exit `1`, the bounded `error.summary` names the profile, the bound/required counts and the unbound seats in the pinned grammar, with the seats in roster order (ascending byte order of agent identity), the first 3 named and an exact ` +<n> more` for any remainder, and no lease, worktree, attempt, divergence, handover, lane or queue record is appended, no event is published, and neither a spawn nor a resume call is made; **and given** a profile that declares exactly one seat, **when** admission runs, **then** every roster agent binds to that seat and no refusal occurs (the single-seat fallback of DEC-14). | F-4, DEC-5, DEC-14, DM-10, NFR-2, NFR-5 |
| AC-F4-2 | **Given** the unbound-seat refusal, **when** the delivered error vocabulary and envelopes are inspected, **then** it adds no error-table row, no `detail` envelope member, no exit projection and no failure-envelope shape change, and its remediation is the delivered `provider.profile.invalid` text. | F-4, DEC-5, NFR-6 |

### 17.5 Verification from the store (F-5)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F5-1 | **Given** a lane whose recorded session for a seat carries a model different from that seat's binding, **when** a verification pass runs, **then** exactly one recorded fact states the difference, naming the seat, the binding model and the recorded model, identified by `(attempt, session, agent)`, and a second pass over the same difference appends nothing. | F-5, EVT-1, DM-7, NFR-4 |
| AC-F5-2 | **Given** recorded groups that match, that carry no model identity, and that name an agent with no binding entry, **when** the pass runs, **then** they are recorded as `matched`, `unobserved` with the closed reason `no-model-identity`, and `unbound` respectively; and **given** an unreadable store, **when** the pass runs, **then** it appends nothing, keeps the store's classified `state.*` identity, and no surface reports a match. | F-5, DM-7, NFR-5 |
| AC-F5-3 | **Given** a lane with no observed group to compare at an acquisition, **when** that acquisition occurs, **then** no verification record is appended; and **given** a lane that reaches its terminal classification, **when** classification completes, **then** exactly one pass runs over the lane's recorded groups and at most one record is appended for that pass. | F-5, DEC-8, NFR-4 |
| AC-F5-4 | **Given** one lane on the reference host, **when** its recorded seats are read after the change lands, **then** the store pivot matches the nominated profile seat for seat, and the check is recorded on the pull request as the seat-to-model mapping only, with no account figure of any kind. | F-5, F-6, DEC-12, NFR-5 |

### 17.6 Operator visibility (F-6)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F6-1 | **Given** a lane whose record carries its binding, **when** `dispatch status <ref>` is read, **then** it lists each seat with its model, its agent and its variable, and carries the verification with its per-verdict counts and entries; a lane whose record carries none but whose nomination is recorded answers the same set with `basis: resolved-at-read`, and a lane with neither answers no seat member at all rather than an empty list. | F-6, DM-8, DEC-7, DEC-8 |
| AC-F6-2 | **Given** the same lane, **when** `lanes list` and `lanes show <ref>` are read, **then** the list carries the bounded `seatBounds` summary and the show form carries the per-seat list, and every delivered member, line and golden is byte-identical when those members are absent. | F-6, DM-9, NFR-6 |
| AC-F6-3 | **Given** any of the three surfaces and the verification record, **when** they are inspected for account data, **then** they carry zero cost, token, balance or quota values, and zero credential, prompt or transcript content. | F-6, NFR-5, DEC-12 |

### 17.7 The invariant (F-7)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F7-1 | **Given** the committed binding block, **when** the invariant check runs, **then** it exits zero on the delivered tree, and it exits non-zero naming the agent and the mismatch for each of four planted drifts — a model literal, a legacy-prefixed variable name, a missing roster entry, and a mistyped variable name — and for a second discovered configuration that binds a roster agent's model. | F-7, DM-1, DEC-9, NFR-7 |
| AC-F7-2 | **Given** the check battery, **when** it is inspected, **then** the check is a member of the aggregate quality gate and a step of the `ts-invariants` CI job, the inventory, topology and bindingness meta-tests include it, no existing check is removed or reordered, and it introduces zero bypass constructs. | F-7, NFR-7, NFR-6 |

### 17.8 Definition of Done (measurable)

The change is Done when, at the delivered commit, all of the following hold:

- every acceptance criterion in §17 passes, and the ticket's five required behaviours are each satisfied by the criteria the ticket names: behaviour 1 by AC-F1-1, AC-F2-1 and AC-F2-2; behaviour 2 by AC-F4-1 and AC-F4-2; behaviour 3 by AC-F2-2, AC-F3-1 and AC-F3-3; behaviour 4 by AC-F6-1 and AC-F6-2; behaviour 5 by AC-F5-1 and AC-F5-4;
- the metrics in §4.1 are at target: 25 of 25 roster agents bound, zero literals and zero legacy names, zero shell-decidable seat models, zero unbound profiles reaching a spawn, zero duplicate divergence facts, and zero account figures on any surface or in the pull-request evidence;
- the substitution probe of DEC-10 is recorded as evidence and the carrier surface it selected is the one that shipped;
- the reference-host pivot of AC-F5-4 is recorded on the pull request with its seat-to-model mapping and no figure;
- the invariant check is green on the delivered tree, red on each of the four planted drifts, present and binding in both the aggregate gate and the CI job, and the meta-tests are green;
- the successor decision record is **TDR-0081**: authored and standing at status `Proposed`, recording the two clauses of TDR-0040 C-2 it supersedes by scoped supersession, keeping C-1/C-3/C-5/C-6 and TDR-0054 unchanged, and leaving TDR-0040 unedited; the owner's acceptance is recorded at this change's pull-request review;
- the two declared pin updates — `tests/structure/inventory.json` and `tests/fixtures/events/state-additivity-baseline.json` — are updated and the structure and state-additivity suites are green;
- the binding's seat resolution is the narrowed one of DEC-14, with the delivered `targetSeatName` and its pinned agent-less arm unchanged;
- phase 7 has reconciled every page named in §16, and no page still states that the harness exposes no per-seat model variable family or that the spawn environment declares no model variable.

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- **One change, one pull request.** The binding block, the record-only seam, the admission gate, the verification, the two read surfaces, the invariant and the fixtures land together: the block without the seam binds nothing (the record never reaches the child), the seam without the block binds nothing (no agent consumes the variable), and either without the pivot cannot prove itself.
- **Order within the change.** The substitution probe and its evidence first (DEC-10), because it selects the carrier and settles OQ-1; then the binding block and the invariant; then the record-only seam and the derived entries; then the admission gate; then the verification and the read surfaces; the reference-host pivot last, because it needs a lane whose store groups exist.
- **The successor decision record precedes the carrier.** TDR-0081 stands at status `Proposed` with the two amended clauses recorded, so the delivery phase commits the carrier against a standing record rather than a request; the owner's acceptance is recorded at the pull-request review, and TDR-0040 is not edited.
- **Classification note.** The change edits a declared spawn-environment contract and an admission gate, so `security` fires and `data` fires (a new record kind); it does not edit the `environment-bound` CI battery beyond one additive check. `version_impact: minor` because package contracts gain additive members and a new record kind; `security_impact: medium` because the launching shell is now a named untrusted input on the model path, with no credential and no secret added.
- **Merge strategy.** A single squash merge to the integration branch, consistent with the repository's delivery model.
- **Rollback.** Reverting removes an additive block, an additive marker, an additive gate, an additive record kind and additive members; no store is migrated, no lane is invalidated, and no delivered surface changes shape. A reverted repository returns to the delivered behaviour exactly, including the delivered silence.
- **Adoption.** A lane dispatched after the change lands is bound by the committed configuration and verified by the pivot. A repository that installs the product receives the refusal and the pivot as product behaviour, and generates its own binding block when NG-12's follow-up lands; the page set states this plainly so an adopter is not surprised by the missing block.
- **Communication.** The operator-facing statement is one sentence per surface: a lane runs the seats its profile binds, an unbound seat is refused by name, and a divergence is recorded and shown — with the two honest limits stated: a machine-wide harness configuration can still outrank the repository's, and the pivot is what catches it.

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

- **Seeding, not migration.** The binding block is seeded once from the roster and the derived names; it is a committed document change with no runtime action.
- **No store migration.** The verification record is a new additive kind inside the existing state schema; a pre-change store reads unchanged, no record is rewritten, no index is rebuilt, and no backfill is performed.
- **No env-record migration.** The record's header, grammar, limits and delivered entry set are unchanged for the two committed profiles (the agent token and the seat name coincide, so the agent-keyed build of DM-5 reproduces today's names and values byte for byte), and a configuration that names an agent differently from its seat gains the agent-keyed entry rather than losing the seat-keyed one.
- **No lane backfill.** A pre-change lane carries no `seats[]` and no verification; the read surfaces disclose that absence and the live projection's `resolved-at-read` basis rather than inventing a recorded set.
- **Idempotent seeding.** Re-deriving the block from the same roster and prefix yields the same bytes; a roster change is a reviewed diff that the invariant makes mandatory.

## 20. PRIVACY / COMPLIANCE REVIEW

- **No personal data.** The record carries agent identities, seat names, model identifiers, variable names, session identities and instants — all product vocabulary, none of it personal.
- **No account figures.** Cost, tokens, balances, quota percentages and prices are never read, stored, rendered or cited; the pull-request evidence records a seat-to-model mapping and nothing else (DEC-12). This is a deliberate privacy boundary around the owner's spend, not only a scope restriction.
- **No content.** No prompt text, transcript, message body, tool output, diff or file content enters the record or the read surfaces; the pivot reads identity columns only.
- **No secret.** The record holds no credential material, and the variable names are names. The harness configuration's own credential reference (an `{env:...}` reference for an MCP token) is untouched and remains a reference.
- **Retention unchanged.** The record is append-only under the state layer's existing retention rule; no new retention, export or deletion surface appears.

## 21. SECURITY REVIEW HIGHLIGHTS

- **The launching shell is untrusted input on the model path.** This is the change's core threat: an environment variable that decides which model a lane pays for. It is closed structurally — the model variables are record-only (DM-6), so the parent is never consulted, absence fails closed, and the declared set is derived from the product's own computation rather than from ambient names. A parent value for a record-only name is not read, so no precedence rule can be exploited.
- **The child environment stays deny-by-default.** Key-set equality is asserted in the acceptance set (AC-F2-2, AC-F3-1) and is the delivered invariant; the change adds names to the declared set and adds no path by which an undeclared name can appear.
- **No second child process and no catalogue read.** The mechanism adds no runtime invocation: the harness resolves its own configuration inside the session it already starts. The one substitution probe is delivery-time evidence, not a runtime call, so the single-bounded-probe rule is intact.
- **No configuration is written at delivery time.** The binding block is a committed document; the product writes no harness configuration and no harness store. The only store write this change adds is its own state record, through the delivered fenced-append path.
- **The observed store is read, never written, and read narrowly.** Identity columns only, one bounded read per pass, classified failure, no fabrication (a failed read is never a match).
- **Fail closed.** An unbound seat refuses at admission; a missing record-only value fails the spawn; an unreadable store refuses the verification; an unrepresentable resolved model keeps its delivered port-boundary refusal. None of these degrades to a default.
- **Tamper visibility.** The binding block's every change is a reviewable diff that the invariant re-derives, and a divergence is a durable record; the two together make substitution visible rather than silent.
- **No credential, no auth, no network.** Nothing this change adds performs authentication, reads a credential, or opens a connection.
- **Security impact: medium**, and it is medium only because of the untrusted-shell vector, which is closed by construction and re-asserted by the hostile-environment fixture.

## 22. MAINTENANCE & OPERATIONS IMPACT

- **One more committed document to keep true.** Adding an agent, renaming a seat, or renaming the product changes the binding block; the invariant makes that a build failure rather than a silent 24-of-25 binding, and the derivation is documented so the edit is mechanical.
- **One more permanent invariant.** The check joins the standing battery at static cost, offline and executing nothing.
- **Two verification paths to keep consistent.** The recorded pass and the live projection must produce the same verdict for the same facts; they share one comparison, and a divergence between them is a defect the tests pin.
- **One more record family.** Retention is forever, per the state layer's rule; the record is small and bounded — at most one record per qualifying write moment, with the moments bounded by the configured `lane.restart-budget` plus the terminal classification (four with the shipped budget of three) and append-on-change keeping the record count below that.
- **Operational reading.** A `diverged` or `unbound` verdict is a real finding: either a machine-wide configuration outranks the repository's, or the roster and the profile disagree. Neither is fixed by widening the check or silencing the record; the remediation is the configuration.
- **Known residual, stated rather than papered over.** A managed or system-wide harness configuration remains outside the repository's control; the pivot is the control that remains, which is why it is a requirement and not a diagnostic.
- **Adopter surface.** An adopter repository must generate its own block (NG-12); until then it receives the refusal and the pivot, and its lanes refuse rather than silently defaulting — the safe half of the guarantee.

## 23. GLOSSARY

| Term | Definition |
|------|------------|
| Seat | One responsibility assignment in a provider profile: `model`, `pacingClass`, `capability` and an optional `envName`; the delivered table declares 25, one per agent. |
| Roster | The agent identities the delivered seat table declares plus every key of every profile's `agentOverrides`, read from configuration (DM-10). Today exactly the 25 agents in `.opencode/agent/`. |
| Binding set | The per-lane, per-roster-agent resolution of agent identity → seat → resolved model → variable name, computed once and the single input of the lane record, the environment record, the declared environment entries and the verification (DM-3), ordered by roster order. |
| Binding seat resolution | The rule that maps a roster agent to a seat for the binding: its `agentOverrides` entry, else the seat named exactly after it, else the profile's only seat when the profile declares exactly one seat, else none. It narrows the delivered `targetSeatName` fallback, which is retained unchanged on the delivered selection paths (DEC-14). |
| Binding variable | The product's per-agent model variable, named `OC_<PREFIX>_AGENT_<AGENT>_MODEL` from the branding prefix and the agent token; the only thing the committed configuration references (DM-2). |
| Record-only declared entry | A spawn-environment variable entry whose value comes from the validated environment record and never from the parent environment; required, and never optional (DM-6). |
| Committed binding block | The repository harness configuration's per-agent `model` map, holding one variable reference per roster agent and no model (DM-1). |
| Store pivot | The read-only comparison of the model the harness recorded for each session group against the binding of the seat that the recorded agent resolves to (F-5). |
| Recorded pass | The pivot executed at a lane write moment (a later acquisition, the terminal classification) that appends one verification record when it states something new. |
| Live projection | The pivot computed at read time on `dispatch status`, appending nothing, with its basis disclosed. |
| Basis | `recorded` when the lane record carries the binding set; `resolved-at-read` when a pre-change lane's set is resolved from the current configuration and is therefore disclosed and non-authoritative. |
| Verdict | One of the closed four: `matched`, `diverged`, `unobserved` (no model identity, closed reason `no-model-identity`), `unbound` (the recorded agent has no binding entry). |
| Divergence fact | One recorded event per `(attempt, session, agent)` identity whose verdict is `diverged` or `unbound`, carrying the binding model and the recorded model. |
| Unbound seat | A roster agent for which the nominated profile resolves no seat under the binding seat resolution (DEC-14); a pre-session refusal, never a default. A seat whose resolved model cannot be expressed as `provider/model[#variant]` keeps its delivered port-boundary refusal and is not an unbound seat. |
| Legacy variable family | The older installation-prefixed variable names the compatibility surface still maps onto the current prefix; a binding must never name one. |
| Carrier surface | The committed harness document that holds the binding block: the configuration file's per-agent `model` field primarily, or the agent definition's `model` field if the substitution probe selects it. |

## 24. APPENDICES

### A. Committed binding block (illustrative shape)

```jsonc
{
  "agent": {
    "coder":        { "model": "{env:OC_JAISHIP_AGENT_CODER_MODEL}" },
    "runner":       { "model": "{env:OC_JAISHIP_AGENT_RUNNER_MODEL}" },
    "spec-writer":  { "model": "{env:OC_JAISHIP_AGENT_SPEC_WRITER_MODEL}" },
    // …one entry per roster agent; the prefix is the resolved branding value,
    // the token is the agent identity, and no entry carries a model literal.
    "pm":           { "model": "{env:OC_JAISHIP_AGENT_PM_MODEL}" }
  }
}
```

The token form follows the delivered derivation (`OC_<PREFIX>_AGENT_<TOKEN>_MODEL`, `packages/core/src/provider/profile-env-record.ts:258-269`); a token with a separator collapses to `_`. The example prefix is illustrative — the shipped value is the branding prefix this repository resolves, and the invariant asserts the names against it.

### B. Verification record (illustrative shape)

```yaml
kind: dispatch.seat-binding
schema: delivery.dispatch.seat-binding.v1
key: "dispatch.seat-binding:GH-422"
payload:
  ref: GH-422
  repository: "github/owner/name"
  attemptId: "attempt-GH-422-<instant>-<token>"
  providerProfile: delivery
  verifiedAt: "2026-12-01T12:00:00Z"
  basis: recorded
  entryCount: 4
  counts: { matched: 22, diverged: 2, unobserved: 1, unbound: 0 }
  entries:
    # roster order (ascending byte order of agent identity, DM-10); the list is
    # bounded at 64 entries with a counted truncation.
    - { sessionId: "ses_…", agent: coder,             seat: coder,             bindingModel: "deepseek/deepseek-flash", recordedModel: "zai-coding-plan/glm-5.4", verdict: diverged }
    - { sessionId: "ses_…", agent: pm,                seat: pm,                bindingModel: "zai-coding-plan/glm-5.3-flash", recordedModel: "zai-coding-plan/glm-5.3-flash", verdict: matched }
    - { sessionId: "ses_…", agent: runner,            seat: runner,            bindingModel: "deepseek/deepseek-flash", recordedModel: "zai-coding-plan/glm-5.4", verdict: diverged }
    - { sessionId: "ses_…", agent: spec-writer,       seat: spec-writer,       bindingModel: "deepseek/deepseek-flash", recordedModel: null, verdict: unobserved, reason: no-model-identity }
```

### C. Hostile-environment fixture design (AC-F2-2)

| Aspect | Value |
|---|---|
| Launching environment (superset) | `PATH`, `HOME`, `TMPDIR`, `DELIVERY_WORK_PATH` (the delivered four) plus every hostile name below |
| Hostile names, product family | each roster agent's own binding name, set to a model that is not the profile's |
| Hostile names, legacy family | the legacy installation-prefixed equivalent of one or more of the same names |
| Hostile names, generic harness | at least one generic whole-run model name and one provider-specific model name |
| Expected child environment | the delivered four plus exactly the 25 binding names, each valued from the record |
| Assertions | one per hostile name that it is absent from the child; key-set equality on the whole child environment; one equality per seat that the value equals the profile's model and not the hostile one; a second run with the hostile names removed yields the same child environment |
| Negative control | with the record's entries removed, the spawn fails `harness.spawn.variable-missing` for the first declared binding name instead of inheriting a hostile value |

### D. Ticket traceability

| Ticket requirement | Where satisfied |
|---|---|
| 1. A lane runs each seat on the model its nominated profile binds, either by the spawn expressing the seat or by the repository's harness configuration binding each agent to the product's seat variable with no fallback to an older variable | DEC-1 (mechanism chosen and the other stated as NG-6), F-2, F-3, AC-F1-1, AC-F2-1, AC-F2-2, AC-F7-1 |
| 2. A missing binding is a classified refusal at admission; it names the seat and the profile; a seat never falls back to a default model in silence; nothing is spawned | F-4, DEC-5, AC-F4-1, AC-F4-2; after the fact, the `unbound` verdict (F-5, AC-F5-2) |
| 3. The variables of the launching shell never decide a lane's model | F-3, DEC-4, DM-6, AC-F2-2, AC-F3-1, AC-F3-3 |
| 4. The binding is recorded and visible: the lane's record lists each seat and its model, and `dispatch status` and `lanes` show them | F-1, F-6, DM-4, DM-8, DM-9, AC-F1-1, AC-F6-1, AC-F6-2 |
| 5. It is verified from the store: after a spawn, the model the harness recorded for the session is compared with the binding, and a difference is an event | F-5, EVT-1, DEC-6, DEC-8, AC-F5-1, AC-F5-2, AC-F5-3, AC-F5-4 |
| The one open engineering choice the ticket leaves open | DEC-1 (chosen and justified against the observed surfaces), NG-6 (the other mechanism, with its reason), DEC-11 (the successor record the choice requires) |

### E. Delivered behaviour this change relies on (verified anchors)

- The spawn argv with no agent and no model: `packages/cli/src/production.ts:1929`.
- The per-spawn binding for a caller-supplied identity only, and `pm` as the shipped one: `packages/cli/src/production.ts:1825-1898`, `:5001`.
- The record-over-parent resolution in the deny-by-default builder: `packages/core/src/domain/harness-spawn-env.ts:67-96`, precedence at `:77`.
- The shipped declared environment and the absence of any model variable: `packages/core/src/config/defaults.ts:70-75`; `doc/spec/features/feature-harness-adapters.md:458-465`.
- The record's per-seat name derivation and its one-entry-per-seat build: `packages/core/src/provider/profile-env-record.ts:258-269`, `:273-300`.
- Seat resolution and spawn-time resolution: `packages/core/src/provider/profile.ts:143`, `:553-600`.
- The declared variable entry's shape (`name` plus the additive `optional` marker only): `packages/core/src/contracts/harness.ts:131-140`.
- The branding environment prefix in the name grammar: `packages/core/src/branding/index.ts:126`.
- The repository's harness configuration declaring no model, and its existing use of `{env:...}`: `.opencode/opencode.jsonc` (lines 15 and 25).
- The product configuration layer refusing interpolation, which is why the variable may only live in the harness document: `packages/core/src/config/resolver.ts:243-245`.
- The legacy installation prefix and its mapping: `packages/adapters/src/legacy/index.ts:73,108`.
- The statements this change replaces in phase 7: `doc/spec/features/feature-provider-profiles.md:96`; `doc/spec/features/feature-harness-adapters.md:458-465`.
- The two TDR-0040 clauses the successor record amends: `doc/decisions/TDR-0040-harness-seat-spawn-cardinality-and-seat-resolution.md:122,135`; the cardinality rule and the binding decision it keeps: the same record, Decision and C-1. The successor record itself: `doc/decisions/TDR-0081-seat-model-binding-amends-tdr-0040-c-2.md` (status `Proposed`, scoped supersession of C-2).
- The delivered seat resolution the binding narrows: `packages/core/src/provider/profile.ts:143-150`; the pinned agent-less arm of its fallback: `tests/behaviour/provider-policy-adoption.test.ts:872-878`.
- The profile parser's two constraints that keep the refusal reachable: `packages/core/src/provider/validate.ts:874-876` (a non-empty `seats` map) and `:883-885` (an override must name a declared seat).
- The shipped lane restart budget: `packages/core/src/config/defaults.ts:79`.
- The delivered single-line 64-character bound reused by the refusal summary: `packages/cli/src/production.ts:1660-1673`.

### F. Quality-assurance strategy

The repository's delivered test layers are `tests/structure/**`, `tests/behaviour/**`, `tests/conformance/**`, `tests/checks/**`, `tests/golden/**`, `tests/boundaries/**`, `tests/types/**` and `tests/fixtures/**`, plus the repository invariant checks in `scripts/checks/*.ts` run with Bun. There is no `tests/contract/**` layer; a shape or contract assertion lives in `tests/structure/**`, and the check that enforces a repository invariant lives in `scripts/checks/*.ts`.

| Level | Suites / fixtures | Scope |
|---|---|---|
| Contract and structure | `tests/structure/**` over the harness, state, provider-profile and status contracts and the command payload inventories; `tests/fixtures/**` for their inputs | The new marker, the new record kind and payload schema, the additive members, the closed verdict set, the declared bounds (`SEATS_MAX_ENTRIES` 32, entries 64, summary 3 named seats), and the key-set additions only |
| Binding set | `tests/behaviour/**` over the pure resolution | Purity, determinism, roster-order totality for a complete profile, the narrowed seat resolution and the unbound case (DEC-14), the override arm (AC-F1-2), and the identical set across two runs |
| Committed configuration and invariant | the new check in `scripts/checks/*.ts` (Bun) plus its negative fixtures under `tests/fixtures/**`, its behaviour suite in `tests/checks/**`, and the inventory/topology/bindingness meta-tests in `tests/structure/**` | The four planted drifts and the second-discovered-configuration case, plus zero violations on the delivered tree, in the same CI run as the check; `tests/structure/inventory.json` is the declared pin |
| State additivity | `tests/structure/**` additivity suites against `tests/fixtures/events/state-additivity-baseline.json` (the declared pin) | The new record kind's additive registration, its payload schema, and no change to an existing kind |
| Spawn environment | `tests/behaviour/**` over the deny-by-default builder and the composition | The hostile-environment fixture of Appendix C both ways; record-only absence; the optional/record-only conflict; the probe path's minimal environment; key-set equality |
| Admission | `tests/behaviour/**` and `tests/conformance/**` over admission | The unbound-seat refusal: identity, exit, summary grammar, roster order, the exact `+<n> more` arithmetic, the single-seat arm, zero records, zero spawn/resume calls, zero events |
| Verification | `tests/behaviour/**` over the pivot with an injected observed-store reader | The four verdicts; the `providerID`/`id`/`variant` normalisation; the entry order; the divergence identity and idempotence; the failed read; one pass per qualifying moment; the live projection and its two bases |
| Read surfaces | `tests/golden/**` for `dispatch status` and `lanes` (list and show), beside the delivered `dispatch-*.test.ts` goldens | Member presence and absence, byte-identical delivered output, the 32-entry and 64-entry bounds, counted truncation, and the absence of account figures |
| Checks and boundaries | `tests/boundaries/**` and `tests/checks/**` | No new runtime-API location, no ambient environment read in the resolution, no network in the pivot, no second spawn invocation, no write to the harness store |
| Manual evidence | The reference-host pivot recorded on the pull request | Seat-for-seat equality with the nominated profile, mapping only, no account figures |
| Aggregate | The aggregate quality gate (`pnpm check`, including the Bun-run `scripts/checks/*.ts` battery) | Whole workspace, including the check inventory and topology meta-tests |

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-12-01 | @spec-writer | Initial specification: the mechanism choice (the committed harness configuration binding each agent to the product's seat variable, the per-spawn carrier retained but not of record), the agent-keyed binding variable, the record-only declared environment entry, the admission refusal on the delivered `provider.profile.invalid` identity with a pinned summary grammar, one additive verification record kind with two read paths and four closed verdicts, the additive operator members on `dispatch status`, `lanes`, `lanes show` and the lane record, the repository invariant check, the no-account-figures rule, eighteen acceptance criteria covering the ticket's five required behaviours, and the request for a successor record to TDR-0040 |
| 1.1 | 2026-12-01 | @spec-writer | Revision after the Definition-of-Ready test-planning pass. B1: the admission refusal was unreachable under a validated profile, because the delivered parser forbids an empty `seats` map and an override to an undeclared seat while the delivered `targetSeatName` fallback returns the first sorted seat unconditionally; resolved by DEC-14 — the binding uses a narrowed seat resolution (override, then own-name seat, then a single-seat profile's only seat, else unbound) while the delivered `targetSeatName` and its pinned agent-less arm stay unchanged — and F-1, F-4, DM-3, DM-5, RSK-10, AC-F4-1, §1, §6 Flow 1, §16, §17.8 and §23 were made to agree with it. M1: NFR-4 restated as the per-moment guarantee it is (one read and at most one pass per qualifying moment, at most one record per pass, append-on-change), with the lane-level figure derived from the configured `lane.restart-budget` plus one terminal classification instead of an asserted constant, and §22's "at most two per lane" corrected. M2: roster order defined as ascending byte order of agent identity, matching the delivered sorted seat-map iteration, and made a property AC-F4-1 asserts. M3: numeric bounds stated for the refusal summary (3 named seats with exact `+<n> more`, values bounded by the delivered 64-character rule), the `seats` member and the `lanes show` list (32 entries), the `seatVerification` entries (64, reusing EVT-1) and the `seatBounds` summary (no array member, so no truncation). M4: TDR-0081 named as the authored successor record (status `Proposed`, owner acceptance at the pull-request review) in §1, §7.1, §13, §15 DEC-11, §16, §17.8, §18 and Appendix E, replacing the "requested" state. M5: the QA strategy names the delivered test layers (`tests/structure/**`, `tests/behaviour/**`, `tests/conformance/**`, `tests/checks/**`, `tests/golden/**`, `tests/boundaries/**`, `tests/types/**`, `tests/fixtures/**`, and `scripts/checks/*.ts` run with Bun) instead of a non-existent contract layer. Also stated: the agent-keyed environment-record build path is part of DM-5 because the delivered builder emits one entry per seat, and `tests/structure/inventory.json` plus `tests/fixtures/events/state-additivity-baseline.json` are declared pin updates |

---

## AUTHORING GUIDELINES

- Authored by `@spec-writer` for GH-422 (M4-S51) from the ticket body, the PM's planning summary and current-truth cross-check (`chg-GH-422-pm-notes.yaml`), and the delivered contracts and pages named in Appendix E. Every claim about the harness, the spawn path, the record grammar, the seat resolution, the admission order and the observed store is read from the delivered specification pages and the delivered code named there; no engine behaviour is invented.
- The one engineering choice the ticket deliberately leaves open is taken in DEC-1 and justified against an observed fact rather than a preference: a lane's downstream seats are spawned by the harness on the PM session's behalf and are therefore never calls at the product's harness port, so a caller-supplied per-spawn binding cannot reach them. The other mechanism is stated as an explicit non-goal with its reason (NG-6), and the successor record the choice requires is authored as TDR-0081 (DEC-11) instead of the change quietly contradicting a `negotiable: no` constraint.
- The refusal's reachability is treated as part of the contract, not as an implementation detail: the delivered seat resolution can never leave an agent unbound, so the change states the narrower binding resolution it uses (DEC-14) and keeps the delivered rule untouched, which is what makes the refusal testable on a validated profile rather than on a state the parser forbids.
- Three deliverable details the ticket leaves to the specification are decided here, not deferred: the refusal identity and its closed evidence (DEC-5, with a pinned summary grammar so a fixture has an oracle); the additive state kind, its payload schema, key prefix, verdicts and divergence identity (DEC-6, DEC-8); and the additive operator members with the `lanes` summary/`lanes show` split justified against the bounded-table constraint (DEC-7).
- The store pivot is specified with two paths and one comparison because the requirement must be checkable on a lane that ran before the change, and because a read must not write. The `resolved-at-read` basis exists so the read can enable that check without ever presenting a rebuilt set as the lane's record, which TDR-0040 forbids.
- The mechanism is honest about its own limit: a machine-wide harness configuration can still outrank the repository's, so prevention is normal-case and detection is universal. That is why the pivot is a requirement (G-5, F-5) rather than a diagnostic, and why RSK-1's residual is stated as medium rather than eliminated.
- Scope discipline: no phase boundaries, no task list, no exact test cases and no implementation steps appear here. The roster, the name derivation and the payload shapes are stated as contracts because the acceptance criteria need them; the plan and the test plan derive their work and their cases from them.
- Where the ticket's wording could be read two ways, the reading is stated: "a difference is an event" is read as one durable recorded fact per differing `(attempt, session, agent)` identity in the state ledger — this repository's durable event plane — with the daemon event taxonomy deliberately out of scope (NG-9, DEC-6); and "`lanes` show them" is read as the bounded summary on the list and the per-seat list on the show form (DEC-7).

## VALIDATION CHECKLIST

- [x] `change.ref` matches the provided `workItemRef` (GH-422)
- [x] `owners` has at least one entry
- [x] `status` is "Proposed"
- [x] `change.milestone` equals the pm-notes milestone verbatim ("M4: Jaiship-native delivery")
- [x] All sections present in order (1–25 plus authoring guidelines and this checklist)
- [x] ID prefixes consistent and unique (`F-`, `AC-`, `DM-`, `EVT-`, `NFR-`, `RSK-`, `OQ-`, `DEC-`, `A-`, `G-`, `NG-`)
- [x] Every acceptance criterion references at least one `F-`/`DM-`/`EVT-`/`NFR-`/`DEC-` id and uses Given/When/Then
- [x] Every `F-` capability is exercised by at least one acceptance criterion; every `NFR-` is bound to at least one
- [x] NFRs are quantified (bounds, counts, percentages, byte and entry caps)
- [x] Risks include impact, probability, mitigation and residual risk
- [x] Open questions carry a status and none blocks delivery
- [x] The ticket's five required behaviours and five acceptance criteria are each traced (Appendix D)
- [x] No implementation task, file-content edit, commit instruction or merge-request template appears
- [x] The mechanism choice is justified against observed surfaces, the other mechanism is an explicit non-goal with its reason, and the successor decision record TDR-0081 is named as authored (DEC-1, NG-6, DEC-11)
- [x] The admission refusal is reachable through a validated profile, and the resolution it depends on is stated as a decision (DEC-14) with F-1, F-4, DM-3, DM-5, RSK-10 and AC-F4-1 in agreement
- [x] Numeric bounds are stated for every bounded surface the change adds (refusal summary, `seats`, `seatVerification`, `seatBounds`, record entries and payload)
- [x] The QA strategy names the repository's actual test layers and invariant-check location
- [x] The refusal identity, the state/event kind with payload schema and keys, the operator members and the no-account-figures comparison rule are all decided
- [x] No account figure appears in any proposed surface or in the evidence obligation (DEC-12)
