---
id: TDR-0100
decision_type: tdr
status: Proposed
created: 2026-12-26
decision_date: null
last_updated: 2026-12-26
summary: "GH-555: every lane ran `opencode --standalone run`, one private harness server per lane at about 320-340 MB RSS, and the shared background service was reached only through an external workspace-local shim that stripped `--standalone` outside the product's declared mode. This record selects `managed-background-service` as the delivered default `harness.mode`: lane sessions reuse the harness's own shared OpenCode background service while the product composes no service lifecycle operation and invokes only client `run`/`session` commands without `--standalone` (`PRODUCTION_OPENCODE_ARGS_BY_MODE`, with `PRODUCTION_OPENCODE_ARGS` kept as the managed alias). `per-invocation-private-server` stays supported and selectable with the delivered `--standalone` forms for rollback and pinning; `running-server-client` stays a declared member of the closed three-member `HARNESS_MODES` vocabulary but is declared-but-refused with `harness.mode.unavailable` naming the requested and the supported modes, before any lease, child or attempt, with no runtime fallback and no ambient inference. Sharing is safe for lane isolation because each lane keeps its own worktree, `ticket-<REF>` title, agent/model binding and lease, terminate signals only the exact client pid for the managed and running modes (the per-invocation mode keeps the group-content rule and server-shaped `service`/`api` argv is never a target, so the shared service survives a lane stop), and concurrent lanes stay bounded by the existing `lane.max-concurrent-lanes` cap, disjoint-scope admission and per-ref single-flight lease, with no new config key or cap constant. Telemetry keeps the delivered read-only direct-store posture: one bounded query-only read per capture with `PRAGMA query_only`, never a write, configuration mutation or service lifecycle operation. The workspace-local shim is obsolete; no shim file exists in this repository and none is edited. The concurrent-lane RSS/CPU effect is a committed manual measurement of 2-3 concurrent lanes, managed versus per-invocation, and not a CI threshold. The record is a scoped amendment of TDR-0042's default clause, which TDR-0042's own revisit trigger requires for a second default: TDR-0042 is not edited, its status stays `Proposed` and its `superseded_by` stays empty, and every other TDR-0042 clause stands. Rollback is pinning `harness.mode: per-invocation-private-server` or a plain revert with no migration. The record is Proposed and the owner accepts it at the GH-555 pull-request review."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os harness plane: the integration-mode default, the supported-mode set, the production per-mode session arguments, terminate targeting by mode, and the read-only telemetry posture under the shared OpenCode background service"
decision_scope: repo
review_date: null
business_impact: "Concurrent delivery lanes stop paying one private harness server each. On the owner's host three active lanes ran three private servers at about 320-340 MB RSS each on 2026-12-15; under this decision a clone that declares nothing reuses the harness's own shared background service, and the out-of-product shim that made that possible becomes unnecessary. The price is a shared fate: the harness's service is one process every lane depends on, and a lane stop must never signal it."
customer_impact: "An operator who declares nothing now runs lane sessions on the shared OpenCode background service: `jaiship dispatch` spawns `opencode run` without `--standalone`, a lane stop signals only that lane's client pid, and the recorded mode reads `managed-background-service` with origin `defaults`. An operator who needs the previous behaviour pins `harness.mode: per-invocation-private-server` in any configuration layer; a request for `running-server-client` refuses before any session with one line naming the requested mode and both supported modes. The product never starts, restarts or stops the harness service; if the service is unreachable the spawn fails with the normal classified outcome and no fallback."
classification:
  domains: [harness, contracts, tooling, operations]
  archetype: selection
  environment: complicated
  rigor: R2
  reversibility: easy
  stakes: medium
  urgency: medium
  uncertainty: medium
  blast_radius: team
  recurrence: one-off
governance:
  driver: "@decision-advisor (GH-555 contract revision 7 DEC-01 and DEC-05: the ticket delegates the mode choice to this change, and PH-01-S01 makes the record the deliverable)"
  decider: "Juliusz Ćwiąkalski — human acceptance at the GH-555 pull-request review; AI does not accept this R2 record"
  contributors:
    - "@pm (GH-555 intake: the ticket's delegated mode choice, the spec cross-check against the per-invocation default and the change brief)"
    - "@contract-author (contract revision 7: AC-01 to AC-09, VFACT-01 to VFACT-10, DEC-01 to DEC-11, OQ-01 to OQ-05, PROOF-01 to PROOF-24 and PH-01 to PH-03)"
    - "@readiness-reviewer (pre-code reads rounds 1 and 2; RFIND-01 closed the undefined-arguments gap for a configured running-server-client in the non-admission compositions)"
    - "@decision-advisor (repository analysis over the mode contract, the resolver, the adapter gate and stop rule, the production composition, the telemetry seam and the lane admission controls; this record)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-555 pull-request review: the new delivered default and the scoped amendment of TDR-0042's default clause are the owner's to accept)"
  performers:
    - "@coder (PH-02: `SUPPORTED_HARNESS_MODES`, the managed default, the availability evaluation, the per-mode production arguments, the refusal naming and the mode-based terminate targeting; PH-03: the measurement artifact and the changeset)"
    - "@doc-syncer (PH-03: the harness, configuration, dispatch, peak-pausing and conformance pages and the glossary)"
    - "@pm (orchestration, the owner gate and the lifecycle)"
  informed:
    - "Operators of dispatch lanes: the delivered default now reuses the shared OpenCode background service, a configured `per-invocation-private-server` pins the previous default, and the workspace-local shim is obsolete"
    - "Operators who inspect or start the harness service: the product composes no service lifecycle operation; the harness surface `service start|restart|status|stop` stays the operator's"
    - "The telemetry capture path: the read-only direct-store posture is unchanged under the shared service"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "The shared background service proves unsafe on an operator host: the committed measurement or an operator observation shows its memory growing with lane count beyond what the per-invocation mode would cost, or lanes interfering through the shared service. Pin `harness.mode: per-invocation-private-server`, then reopen this record with that evidence."
  - "`running-server-client` is proposed as a supported mode: it needs its own record and a server-ownership design, because its surface depends on an externally supplied server the product does not own (OQ-02)."
  - "A dispatch is asked to fall back between modes at run time, or to infer the mode from whether a service is reachable: each reverses the no-fallback and no-ambient-inference clause and needs its own decision."
  - "The product is asked to compose a service lifecycle operation (`service start`, `restart` or `stop`) or any server-shaped argv before a spawn: that reverses the no-composed-lifecycle constraint and needs its own record (OQ-05)."
  - "A stop under a shared mode is asked to group-signal: that would signal the shared server, and the exact-pid rule is reopened with that proposal."
  - "A mode's observed surface changes on a newly installed harness line: the member's declared surface is re-observed and re-recorded, because a mode is defined by the surface the harness honours, not by a label."
  - "Telemetry is asked to write to the harness store, mutate harness configuration or manage the harness service lifecycle: each would reverse the read-only constraint this record keeps."
  - "The concurrent-lane RSS/CPU measurement is proposed as an automated CI threshold: the measurement is host-dependent by design, and a threshold would be a new decision (OQ-03)."
links:
  related_changes: ["GH-555"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/spec/features/feature-harness-adapters.md"
    - "doc/spec/features/feature-config-layer.md"
    - "doc/spec/features/feature-dispatch-engine.md"
    - "doc/spec/features/feature-peak-pausing.md"
    - "doc/changes/2026-12/2026-12-26--GH-555--reuse-shared-opencode-background-service/chg-GH-555-contract.yaml"
  contracts:
    - "packages/core/src/contracts/harness.ts"
    - "packages/core/src/domain/harness-mode.ts"
    - "packages/core/src/config/defaults.ts"
    - "packages/core/src/contracts/error-table.ts"
    - "packages/adapters/src/harness/opencode.ts"
    - "packages/adapters/src/harness/sqlite-loader.ts"
    - "packages/cli/src/production.ts"
  diagrams: []
  decisions: ["TDR-0042", "TDR-0041", "TDR-0043", "TDR-0051", "TDR-0040", "ADR-0008"]
  experiments: []
  metrics: []
  roadmap_items: ["M6"]
---

# TDR-0100: opencode Shared Background Service Mode — `managed-background-service` Is the Delivered Default, `per-invocation-private-server` Stays Supported and Selectable, `running-server-client` Stays Declared-but-Refused; a Scoped Amendment of TDR-0042's Default Clause

> **Traceability.** Change GH-555 (milestone M6: Efficient change delivery), whose contract at revision 7 states the goal, **AC-01** to **AC-09**, the verified facts **VFACT-01** to **VFACT-10**, the decisions **DEC-01** to **DEC-11**, the open questions **OQ-01** to **OQ-05** and work **PH-01** (this record) to **PH-03**. The governing selection is TDR-0042; this record amends its default clause by scope and leaves every other TDR-0042 clause standing. The record is `Proposed`; the owner accepts it at the GH-555 pull-request review, and `decision_date` stays null until then. The record decides; PH-02 and PH-03 deliver.

## Context

- **FACT:** The closed integration-mode vocabulary is three ordered members — `per-invocation-private-server`, `managed-background-service`, `running-server-client` — each mapped by `HARNESS_MODE_SURFACES` onto its observed surface: `--standalone`; `service start|restart|status|stop`; and `--server / api`, the server the harness's `serve` starts. `DEFAULT_HARNESS_MODE` is `per-invocation-private-server`, the mode-origin vocabulary is `defaults` / `configured`, and no supported-mode constant exists (`packages/core/src/contracts/harness.ts:823-842`; read 2026-12-26).
- **FACT:** The mode resolver accepts any declared member — omitted resolves the default with origin `defaults`, a present member resolves `configured`, and an unknown or wrong-typed value refuses `config.value.invalid` naming `harness.mode` — while availability is "only the delivered default may run": `evaluateHarnessModeAvailability` admits `DEFAULT_HARNESS_MODE` and otherwise returns the requested mode plus the single `availableMode` (`packages/core/src/domain/harness-mode.ts:42-71`; read 2026-12-26).
- **FACT:** The shipped configuration default is `harness.mode: per-invocation-private-server`, and the `harness.mode.unavailable` row reads `The requested harness integration mode is not the available mode.` with the hint `Set the harness mode to the delivered default or unset it, then retry the dispatch; no runtime fallback is applied.` (`packages/core/src/config/defaults.ts:99`; `packages/core/src/contracts/error-table.ts:1294-1303`; read 2026-12-26).
- **FACT:** The production composition ships one argument family: `PRODUCTION_OPENCODE_ARGS` leads spawn, resume and list with `--standalone`, `harnessFor` passes only that family, `harnessFactsRefusal` names the single available mode, and the dispatch version gate falls back to the literal `per-invocation-private-server` when facts are absent (`packages/cli/src/production.ts:3362-3366`, `:11363-11365`, `:2844`, `:11297`; read 2026-12-26).
- **FACT:** The opencode adapter already carries the two mechanisms this decision reuses. Its pre-session gate refuses any resolved mode other than `DEFAULT_HARNESS_MODE` (`packages/adapters/src/harness/opencode.ts:553-557`). Its `terminate` already decides by mode: a non-default mode signals the exact client pid; the default applies the group-content rule (a target whose group holds no server-shaped process is group-signalled; a target whose group holds one is narrowed to the exact target pid and its non-server peers); and `service` with `start|restart|status|stop` or `api` argv is never a target (`opencode.ts:223-240`, `:896-904`; read 2026-12-26). Both mechanisms are keyed on default-ness, not on mode membership.
- **FACT:** The telemetry path opens the harness store read-only, issues `PRAGMA query_only = ON` before its first read, and only issues bounded, filtered queries (`packages/adapters/src/harness/sqlite-loader.ts:1-9`, `:120`; read 2026-12-26).
- **FACT:** Lane concurrency is bounded by the delivered admission: each lane holds a `worktree`-scope lease; a repository admits every lane whose declared paths are disjoint from every live lane's; the numeric `lane.max-concurrent-lanes` cap (shipped default `1`) bounds a claim composed without a live-scope reader; and a live lease recording the requested ref refuses `queue.single-flight` (`doc/spec/features/feature-dispatch-engine.md:71`, `:127`; `packages/core/src/config/catalog.ts:656-657`, `:671-672`; read 2026-12-26).
- **FACT:** The current-truth specs state the per-invocation default and refuse the other two members by name (`doc/spec/features/feature-config-layer.md:450`; `feature-harness-adapters.md:584-589`; `feature-dispatch-engine.md:124`; `doc/overview/glossary.md:37`), and their stop-targeting text already states that the two declared shared modes signal only the exact client pid (`feature-harness-adapters.md:246`; `feature-peak-pausing.md:78`; read 2026-12-26).
- **FACT:** TDR-0042 is `Proposed` with `superseded_by: []`; its chosen mode value is `per-invocation-private-server`; it records the read-only direct-store rationale with `PRAGMA query_only`; and its first revisit trigger reads: "A second mode becomes the delivered default: the default changes by a new record, and `DEFAULT_HARNESS_MODE` moves with it in one commit (the constant-equality assertion this record's delivery ships fails otherwise)." (`doc/decisions/TDR-0042-opencode-integration-mode.md:52`, `:187`, `:197`; read 2026-12-26).
- **FACT:** On 2026-12-15 the owner observed three active lanes (`GH-438`, `GH-467`, `GH-549`), each with an `opencode --standalone` client and its own private `serve --stdio` process at about 320-340 MB RSS, while the central OpenCode background service was already running; lanes launched through an external workspace-local shim that strips `--standalone` for the `run` and `session` surfaces started no new `serve --stdio` process (GitHub issue #555, evidence of 2026-12-15; one operator's observation on one host, not re-measured for this record).
- **FACT:** No shim file exists in this repository. A repository search on 2026-12-26 finds no tracked file implementing a `--standalone` wrapper: the only tracked `shim`-named files are the TypeScript namespace-shim registry, which is unrelated, and the only other mentions are checkout-local scratch and another change's benchmark notes.
- **Why now:** The ticket delegates the choice to this change — select and implement a supported mode that reuses the shared background service, or document why sharing is unsafe and how per-lane resources are bounded; measure the memory/CPU effect across concurrent lanes; and remove the need for the shim — and TDR-0042's revisit trigger forbids moving the default without a new record. This record is that record.

## Problem Framing (Clarified)

**The decision question.** Which declared mode surface becomes the delivered default so that lane sessions reuse one shared OpenCode background service instead of starting one private server per lane; is a shared service safe for lane isolation, and if so what bounds per-lane resources under it; and how are the other two declared members treated?

**What is happening now.** Every lane that declares nothing runs `opencode --standalone run`, which starts one private server for that invocation. Three concurrent lanes therefore run three private servers, each with its own client and MCP children. The product declares the two shared surfaces in its vocabulary but refuses both, so the only way to reach the shared background service today is a wrapper outside the product that rewrites the argv.

**Root cause versus symptom.** The symptom is memory and CPU: one server per lane. The cause is that TDR-0042 selected the per-invocation surface as the default because it was the behaviour already running on the observation host, and the product then refused every other member. The workspace-local shim is a second mode decision living outside the product: it changes the surface that actually runs without changing the declared mode, so a delivery's recorded mode would name a surface that did not run, and no test in the product covers the rewrite. The durable fix is a product-supported shared mode whose declared value, refusal, stop targeting and telemetry posture all follow the declared mode.

**Is sharing safe for lane isolation?** Yes, under four conditions that are all delivered or decided here. Each lane's identity is its own: its worktree and working directory, its `ticket-<REF>` session title, its agent and model binding, and its lease. A lane stop signals only that lane's exact client pid under a shared mode, never the shared server, so the shared background service survives a lane stop. Concurrent lanes are bounded by the admission controls the product already has, not by a new constant. And the mode that runs is the mode declared: a configured value resolves `configured`, an omitted one resolves `defaults`, and nothing is inferred from whether a service happens to answer.

**Facts and assumptions.** It is a fact that the vocabulary, the refusal identity, the exact-pid stop rule and the read-only telemetry seam already exist and are reused. It is an assumption, tested by the delivery's measurement, that one shared service costs less than one private server per lane under 2-3 concurrent lanes on the delivery host.

**Scope.** In scope: the delivered default; the supported-mode set and the declared-but-refused member; the production per-mode session arguments and the production compositions that consume them; terminate targeting by mode; the preserved read-only telemetry posture; the lane-isolation and resource-bounding rationale; the shim-obsolete note; the concurrent-lane measurement expectation; and the scoped amendment of TDR-0042. Out of scope: implementing or enabling `running-server-client`; runtime fallback or ambient inference; editing the external workspace-local shim; any change to telemetry extraction or store-path resolution; any change to the four-member `detail.harness` shape, the contract schema, stored data or state; seat binding, `--agent`/`--model`/`--title` rendering and prompt content; and any edit to TDR-0042 or to the protected `.opencode/**` and `.jaiship/config.yaml` paths (contract NG-01 to NG-08).

**What this decision does not decide.** It does not decide whether `running-server-client` may ever be supported, who owns an externally started server, or whether an automated resource threshold is wanted; each has an open-question default and a revisit trigger. It does not reconcile `doc/spec/**`; PH-03 does, in the pages it names.

## Constraints (Hard Requirements)

### C-1: The delivered default reuses one shared harness service, with no out-of-product wrapper

- **Statement:** The mode a clone runs when it declares nothing reaches one shared harness service across concurrent lanes instead of starting one private server per lane, and it does so through a declared product mode, not through a wrapper that rewrites the argv outside the product.
- **Source:** AC (AC-01, AC-03) + ticket GH-555 (owner request of 2026-12-15: reuse the shared background service and remove the need for the shim)
- **Verification:** test (a default spawn records zero `--standalone` and no server-shaped token; the coordinator composition spawns `run --format json`) + code review (no shim path is read)
- **Negotiable:** no

### C-2: Exactly one mode is the default, and the record and the constant are asserted equal

- **Statement:** Exactly one member of `HARNESS_MODES` is the delivered default, it equals this record's chosen mode value, and `DEFAULT_HARNESS_MODE` and the shipped `harness.mode` default carry it. The default moves by a new record, as TDR-0042's revisit trigger requires. The mode stays declared or defaulted, never inferred: omitted resolves with origin `defaults`, present resolves `configured`, and an unknown value refuses `config.value.invalid` naming `harness.mode`.
- **Source:** prior decision (TDR-0042 C-1, C-2, C-6 and revisit trigger 1) + AC (AC-01, AC-02, AC-07)
- **Verification:** test (the decision-record suite asserts the record's chosen mode equals `DEFAULT_HARNESS_MODE`; the config suite asserts the shipped default and origin)
- **Negotiable:** no

### C-3: `per-invocation-private-server` stays supported and selectable

- **Statement:** `per-invocation-private-server` is admitted when configured with origin `configured`, runs its delivered `--standalone` forms, and remains the rollback and pinning mode: declaring it restores the previous default behaviour with no revert.
- **Source:** AC (AC-02) + DEC-01 + DEC-10 (the rollback plan relies on the pin)
- **Verification:** test (an explicit per-invocation spawn records exactly one `--standalone`; the resolver returns `configured`)
- **Negotiable:** no

### C-4: `running-server-client` stays declared-but-refused, and there is no fallback and no ambient inference

- **Statement:** `running-server-client` remains a member of the closed `HARNESS_MODES` vocabulary and refuses `harness.mode.unavailable` naming the requested mode and the supported modes, before a lease is claimed, before a child process starts and before an attempt is appended. The sharing boundary of a supported mode is one the harness owns, never an externally supplied server or an endpoint the product does not own. A dispatch selects one mode and stays on it: a failure never switches mode, and no path reads ambient state to choose one.
- **Source:** prior decision (TDR-0042 C-1, C-2, C-3) + AC (AC-05) + contract NG-01 + OQ-02, OQ-05
- **Verification:** test (a `running-server-client` request refuses with zero invocations, no lease and no attempt; a transport failure makes exactly one invocation) + code review
- **Negotiable:** no

### C-5: The product composes no service lifecycle operation

- **Statement:** Production invokes only client `run` and `session` commands. In the managed mode those commands carry no `--standalone`, and in no mode do the production arguments contain `service`, `api`, `serve` or `--server`. The product never starts, restarts, checks or stops the harness service; if the shared service is unreachable, the spawn fails with the normal classified harness outcome and no fallback. Operators may inspect or start the service separately through the harness surface `service start|restart|status|stop`.
- **Source:** AC (AC-03) + DEC-03 + OQ-05 + TDR-0042's non-goal of background-service lifecycle management
- **Verification:** test (the managed argument family contains zero `--standalone` and none of `service`, `api`, `serve`, `--server`) + code review
- **Negotiable:** no

### C-6: Terminate targets by mode, and the shared service survives a lane stop

- **Statement:** `managed-background-service` and `running-server-client` stop targets the exact client pid only (exact-pid stop). `per-invocation-private-server` keeps the group-content rule: a clean group is group-signalled; a group holding a server is narrowed to the target and its non-server peers and is never group-signalled. Server-shaped `service`/`api` argv is never a target in any mode.
- **Source:** AC (AC-04) + DEC-04 + prior decision TDR-0051 (the terminate operation)
- **Verification:** test (the default terminator signals only the exact client pid with no group signal; the per-invocation terminator keeps both group-content arms; server-shaped argv is never an exact-identity target)
- **Negotiable:** no

### C-7: Lane isolation is preserved and concurrent lanes stay bounded, with no new key or cap constant

- **Statement:** Under the shared service each lane keeps its own worktree and working directory, session title `ticket-<REF>`, agent/model binding and lease. Concurrent lanes are bounded through the existing controls: the declared `lane.max-concurrent-lanes` numeric cap, disjoint-scope admission and the per-ref single-flight lease. No new configuration key and no new cap constant is introduced.
- **Source:** DEC-11 + contract NG-04, NG-05 + ticket (document how per-lane resources are bounded)
- **Verification:** code review (the harness-branch key set and the lane-branch key set are unchanged) + test (one `--agent`, one `--model` and one `--title ticket-<REF>` on spawn; the branch key-set pins stay green)
- **Negotiable:** no

### C-8: Telemetry keeps the delivered read-only direct-store posture

- **Statement:** The telemetry path performs one bounded query-only read per capture against the configured harness data directory, sets `PRAGMA query_only` before its first read, and performs no write, no configuration mutation and no service lifecycle operation. No extractor, sink or store-path source changes.
- **Source:** prior decision (TDR-0042 C-4) + DEC-06 + contract NG-03
- **Verification:** test (the store opens read-only with the pragma before the first read) + code review (no edit under the telemetry sources)
- **Negotiable:** no

### C-9: The amendment of TDR-0042 is scoped and TDR-0042 is not edited

- **Statement:** This record scopes an amendment of TDR-0042's default clause — which member is the default, and the "the others refuse" half of that clause — and claims nothing else. TDR-0042 is not edited, its status stays `Proposed`, and its `superseded_by` stays `[]`. This record is published in the decisions index and the register.
- **Source:** DEC-01, DEC-05 + contract NG-06 + TDR-0042 revisit trigger 1
- **Verification:** test (the decision-record suite asserts TDR-0042 stays `Proposed` with an empty `superseded_by`, and that this record has its index row and register entry) + review
- **Negotiable:** no

### C-10: The resource effect is a committed manual measurement, not a CI threshold

- **Statement:** The delivery commits a manual measurement artifact that compares 2-3 concurrent lane sessions in `managed-background-service` against `per-invocation-private-server` with its method, load and RSS and CPU observations, carries no absolute host path or secret, and is not asserted by any automated numeric threshold. Its obligation is `method: manual`, `requiredForMerge: false`, `expectedOnBase: unknown`.
- **Source:** AC (AC-09) + DEC-07 + contract NG-07 + ticket (measure the memory/CPU effect)
- **Verification:** audit (review of the committed artifact)
- **Negotiable:** no

> **Table stakes:** no new dependency, no new workspace package, no new error row, domain kind or exit code, no contract-schema or `detail.harness` change (it stays exactly four members), no state or data migration, and no edit to the protected `.opencode/**` or `.jaiship/config.yaml` paths. Every alternative below keeps them, so they are not scored per option.

## Decision Drivers

**Resource drivers (ranked):**

1. **Memory and CPU per concurrent lane.** The owner's stated purpose: a lane should not pay for a private server when a shared service can serve it.
2. **No out-of-product workaround.** Sharing must be a declared product mode, so the shim becomes unnecessary.

**Honesty drivers:**

3. **The declared mode names the surface that runs.** A delivery's recorded mode must describe what actually executed (TDR-0042 drivers 1 and 3).
4. **No silent degradation.** An unsupported mode refuses by identity; nothing falls back and nothing is inferred.
5. **A shared server survives a lane stop.** Stopping one lane must never take down every other lane's sessions.

**Isolation drivers:**

6. **Lane isolation by per-lane identity, bounded by existing admission.** Worktree, title, binding and lease per lane; the delivered cap, disjoint-scope admission and single-flight lease bound concurrency.

**Technical drivers:**

7. **The product owns no service lifecycle.** Supervision, restart and health belong to the harness.
8. **The read-only posture is unchanged.** The harness store stays an input, never an output.
9. **Reversibility.** One configuration line or a plain revert restores the previous default.
10. **The least surface.** Reuse the delivered vocabulary, refusal identity, stop rule and telemetry seam; add no key and no cap constant.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor` — GH-555 contract revision 7 DEC-01 and DEC-05 route the mode selection and its record to `@decision-advisor` before the code phase, and PH-01-S01 makes the record the deliverable.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-555 pull-request review. AI does not accept this R2 record; `decision_date` stays null until that acceptance.
- **Contributors:** `@pm` (the intake, the delegated mode choice and the spec cross-check); `@contract-author` (contract revision 7: the acceptance criteria, verified facts, decisions, open questions, proofs and work); `@readiness-reviewer` (the two pre-code reads); `@decision-advisor` (repository analysis and this record).
- **Required reviewers:** `@reviewer`; the human owner at the GH-555 pull-request review. No `@decision-critic` pass is commissioned: it is an R2 record whose load-bearing facts are delivered code and the contract's verified facts, and the change's own gate and review read the record. If the owner treats the change of a delivered default as R3, an independent challenge is owed and is not claimed here.
- **Performers:** `@coder` (PH-02: the supported-mode set, the default, the availability evaluation, the per-mode production arguments, the refusal naming and the terminate targeting; PH-03: the measurement artifact and the changeset); `@doc-syncer` (PH-03: the spec pages and the glossary); `@pm` (orchestration, the owner gate and the lifecycle).
- **Informed:** dispatch operators; operators who inspect or start the harness service; the telemetry capture path.

**Type and rigor note.** TDR: the type is given by the change (DEC-01, DEC-05) and is not ambiguous — the question selects among surfaces of a harness plane whose architecture ADR-0008 already fixes. It is R2, not R1, because it changes what every dispatch runs by default, amends the default clause of a governing record, and changes the stop semantics at the default; it renders the full R2 section set. It is not R3 because the change is reversible by one configuration line or a plain revert, every load-bearing fact is repo-local and read directly, and the residual (a shared service's memory and shared fate) is disclosed and trigger-bound rather than irreversible. `reversibility` is `easy`; `blast_radius` is `team`; `uncertainty` is `medium` because the resource claim rests on a manual single-host measurement.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| `HARNESS_MODES` is three ordered members with surfaces `--standalone`, `service start\|restart\|status\|stop` and `--server / api`; `DEFAULT_HARNESS_MODE` is `per-invocation-private-server`; no supported-mode constant exists. | FACT | `packages/core/src/contracts/harness.ts:823-842`; VFACT-03 | The vocabulary would need to be authored rather than reused, and the closed-set claim would change. | High |
| The resolver accepts any declared member and refuses unknown values `config.value.invalid` at `harness.mode`; availability admits only the default and otherwise returns the single `availableMode`. | FACT | `packages/core/src/domain/harness-mode.ts:42-71`; VFACT-03 | The refusal would need a new identity rather than a widened naming. | High |
| The shipped default is `per-invocation-private-server`; the `harness.mode.unavailable` row uses available-mode wording. | FACT | `packages/core/src/config/defaults.ts:99`; `packages/core/src/contracts/error-table.ts:1294-1303`; VFACT-03 | The row text and baselines would not move, and the refusal would keep naming one mode. | High |
| `PRODUCTION_OPENCODE_ARGS` leads every family with `--standalone`; `harnessFor` passes only that family; the version gate falls back to the per-invocation literal. | FACT | `packages/cli/src/production.ts:3362-3366`, `:11297`, `:11363-11365`; VFACT-05 | Defaulting the mode without per-mode arguments would invoke the wrong surface, or the gate would fall back to an unsupported mode. | High |
| The adapter's pre-session gate and its stop rule are both keyed on default-ness, and the exact-pid arm, the group-content rule and the server-shaped exclusion already exist. | FACT | `packages/adapters/src/harness/opencode.ts:553-557`, `:896-904`; VFACT-04 | Moving the constant alone would silently invert the stop rule: the managed mode would group-signal and per-invocation would not. | High |
| The telemetry seam opens read-only and issues `PRAGMA query_only = ON` before the first read. | FACT | `packages/adapters/src/harness/sqlite-loader.ts:1-9`, `:120` | The read-only posture would need a new seam rather than a preserved one. | High |
| Each lane holds a `worktree`-scope lease; disjoint scopes are admitted independent of the numeric cap; `lane.max-concurrent-lanes` ships at `1`; a same-ref live lease refuses `queue.single-flight`. | FACT | `doc/spec/features/feature-dispatch-engine.md:71`, `:127`; `packages/core/src/config/catalog.ts:656-657`, `:671-672` | Concurrency would be unbounded and C-7 would need a new cap. | High |
| TDR-0042 is `Proposed` with `superseded_by: []`, names the per-invocation default, and requires a new record plus a moved `DEFAULT_HARNESS_MODE` for a second default. | FACT | `doc/decisions/TDR-0042-opencode-integration-mode.md:52`, `:187`; VFACT-06 | There would be nothing to amend and no duty to move the constant in one commit. | High |
| No shim file exists in this repository; the shim is external host and workspace tooling. | FACT | repository search 2026-12-26; VFACT-09; contract NG-02 | The obsolete note would describe a tracked file, and its removal would be in scope. | High |
| Three active lanes ran three private servers at about 320-340 MB RSS each, while the shared service served shim-launched lanes with no new `serve --stdio` process. | FACT | GitHub issue #555, evidence of 2026-12-15 | The resource driver would rest on no observation. | Medium |
| The harness's client `run` without `--standalone` reaches the harness's own background service, which the harness starts and manages itself; the product needs no lifecycle command before a spawn. | ASSUMPTION | the ticket's rc=0 observation through the shim; OQ-05 default | If the harness does not manage the service itself, an operator must start it (the harness surface stays available) and the "no composed lifecycle" constraint would be tested by every cold host. | Medium |
| One shared service costs less memory and CPU than one private server per lane under 2-3 concurrent lanes on the delivery host. | ASSUMPTION | the ticket's observation; DEC-11 | If false, the resource driver is not served and revisit trigger 1 fires; the pin restores per-invocation. | Medium |
| A lane stop that signals only the exact client pid leaves nothing of that lane behind, because the lane's other processes either belong to the shared service or carry the lane's session identity or `ticket-<REF>` title and are matched as targets. | ASSUMPTION | `exactIdentityTargets` matching by session identity or title; `opencode.ts:877-885` | A lane child carrying no identity would outlive the stop; the escalated KILL on the same targets would not reach it. | Medium |
| The RSS and CPU numbers of the managed versus per-invocation comparison under 2-3 concurrent lanes. | TO-CONFIRM | `chg-GH-555-measurement.md`, committed in PH-03 (PROOF-22) | The record's resource claim stays an expectation; the decision itself does not depend on the exact numbers. | — |
| Whether the harness client starts its service itself when none is running, or fails until an operator starts one. | TO-CONFIRM | not observed for this record; OQ-05 | Either way the product composes no lifecycle operation and classifies the failure; only the operator guidance differs. | — |

### Technical-Selection Evidence Pack (archetype: selection)

No external research was commissioned and no data left the repository (`ai_assistance.external_data_shared: false`): the three candidates are surfaces of the one installed harness, so every decision-relevant signal is repo-local and was read directly on 2026-12-26. The template's library-maturity fields (license, age, release cadence, contributors, bus factor, advisories, adoption, SemVer discipline, lock-in) do not discriminate between candidates that are the same binary, and no dependency is introduced, so no license determination is owed.

| Signal | `per-invocation-private-server` | `managed-background-service` | `running-server-client` | Label | Canonical source | As-of |
|--------|----------------------------------|-------------------------------|-------------------------|-------|------------------|-------|
| Declared surface | `--standalone` | `service start\|restart\|status\|stop` | `--server`, `api` (`serve` starts the server) | FACT | `packages/core/src/contracts/harness.ts:832-836` | 2026-12-26 |
| Server per lane | one private server per invocation | none: one harness-owned service shared by every lane | none: one externally supplied server | FACT (surfaces); ASSUMPTION (process model) | GitHub issue #555; TDR-0042 context fact 1 | 2026-12-26 |
| Owner of the server lifecycle | the invocation (lives and dies with it) | the harness | whoever started it: an operator or another tool | ASSUMPTION | GitHub issue #555; OQ-05 | 2026-12-26 |
| Endpoint or argv the product would have to supply | none | none (`run`, `session` without `--standalone`) | a server address it does not own (`--server <url>`) or the `api` server subcommand | FACT | `packages/adapters/src/harness/opencode.ts:223-240`; contract API-03 | 2026-12-26 |
| Delivered status | default | refuses `harness.mode.unavailable` | refuses `harness.mode.unavailable` | FACT | `packages/core/src/domain/harness-mode.ts:68-71` | 2026-12-26 |
| Survives a lane stop under the stop rule | not shared | yes: exact client pid only | yes: exact client pid only | FACT | `packages/adapters/src/harness/opencode.ts:896-904` | 2026-12-26 |
| Observed per-lane cost | about 320-340 MB RSS per private server, plus client and MCP children | not measured for this record | not measured | FACT (per-invocation); TO-CONFIRM (others) | GitHub issue #555 | 2026-12-15 |
| Sharing boundary owned by the declared mode | no sharing | yes | no | ASSUMPTION | this record's analysis | 2026-12-26 |

## Mental Models & Techniques Used

- **First principles:** What must be true for a shared service to be safe for lane isolation? (i) each lane's identity is its own — worktree, title, binding, lease; (ii) a stop signals only that lane's client pid; (iii) concurrency is bounded by delivered admission; (iv) the mode that runs is the mode declared; (v) the telemetry path only reads. C-2, C-4, C-6, C-7 and C-8 are those properties.
- **Inversion:** What would make sharing unsafe? Group-signalling a group that holds the shared server (the exact-pid rule removes the question and the server-shaped exclusion is the second belt); unbounded lanes piling onto one service (the cap, disjoint-scope admission and single-flight lease); a lane reaching another lane's session (per-lane session identity and title; the store read is scoped by the held session identities); a silent fallback hiding an unreachable service (forbidden by C-4); a shim rewriting argv that no test covers (removed by C-1).
- **Second-order thinking:** The shim works today, but it makes the recorded mode misreport the surface and lives outside the product's tests. Moving `DEFAULT_HARNESS_MODE` alone would invert the stop rule, because both the gate and the stop rule are keyed on default-ness; the delivery therefore keys both on mode membership. A hard cutover would remove the rollback path; a fallback would double the tested surface and hide outages.
- **Systems thinking:** The chain is catalog → resolver → availability → production arguments → adapter pre-session gate → spawn → terminate. Each link must carry the mode: a default without per-mode arguments invokes the wrong surface; a mode the argument table does not key yields an undefined lookup in a non-admission composition (RFIND-01); a stop rule keyed on default-ness flips with the constant. PH-02 names each link.
- **Opportunity cost:** Owning the service lifecycle would cost supervision, restart and health code and a new failure surface; the harness already owns it. A new cap constant would cost a key and a pin; the delivered admission already bounds concurrency.
- **Reversibility-first:** The selected alternative is the one whose removal is one configuration line (`harness.mode: per-invocation-private-server`) or a plain revert, with no state to migrate.

## Alternatives Considered

The decision has three axes: which surface is the default (per-invocation, managed, or running), how wide the supported set is (managed only, or managed plus per-invocation), and how the product treats an unreachable shared service (fail classified, fall back, or own the lifecycle). The alternatives are screened against the constraints first, then ranked on the drivers.

### Per-Alternative Constraint-Compliance Evaluation

Legend: ✅ passes · ❌ fails. Every constraint is `negotiable: no`, so no driver score rescues a failing option.

| | C-1 shared by default | C-2 one default, asserted | C-3 per-invocation supported | C-4 running refused, no fallback | C-5 no lifecycle op | C-6 stop by mode | C-7 isolation, no new key | C-8 read-only telemetry | C-9 scoped amendment | C-10 manual measurement |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 keep the per-invocation default and the shim | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| ALT-1 selected: managed default, per-invocation supported | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-2 `running-server-client` as the default | ✅ | ✅ | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-3 managed only: per-invocation refused too | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-4 managed default with fallback to per-invocation | ✅ | ❌ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-5 managed default with a product-owned service lifecycle | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |

### Alternative 0 — Do Nothing: Keep the Per-Invocation Default and the Workspace-Local Shim

- **Eligibility:** Not eligible (fails C-1, C-10).
- **Summary:** Keep `per-invocation-private-server` as the delivered default, as TDR-0042 selected, and leave sharing to the external shim that strips `--standalone`. A variant makes the stripping a product option while keeping the per-invocation label.
- **Constraint compliance:** Passes C-2 to C-9 as delivered (C-2 and C-9 vacuously: nothing moves and nothing amends). Fails C-1: the product still starts one private server per lane, and the only sharing path is a wrapper outside the declared mode. The variant fails C-1 and C-2 as well, because a mode is defined by the surface the harness honours, not by a label. Fails C-10: no measurement is committed, so the ticket's resource question stays unanswered.
- **Driver fit:** Serves drivers 7, 8 and 10; fails 1, 2 and 3.
- **Pros:** No behaviour change; TDR-0042 stays the whole truth; no test expectation moves.
- **Cons:** Three lanes still cost three private servers; the recorded mode misreports the surface that runs; the shim is untested host tooling the product cannot refuse, configure or record.
- **Why rejected:** It leaves the owner's stated problem in place and keeps a mode decision outside the product.

### Alternative 1 — Selected: `managed-background-service` as the Default, `per-invocation-private-server` Supported

- **Eligibility:** Eligible (passes C-1 to C-10).
- **Summary:** Make `managed-background-service` the delivered default and the first member of `SUPPORTED_HARNESS_MODES`, keep `per-invocation-private-server` supported and selectable with its `--standalone` forms, and keep `running-server-client` declared-but-refused. The product invokes client commands without `--standalone`, signals only the exact client pid on a stop, and composes no service lifecycle operation.
- **Constraint compliance:** C-1 by a declared shared default with no wrapper; C-2 by one default asserted equal to the constant; C-3 by the supported per-invocation member; C-4 by the refused running member and the no-fallback rule; C-5 by the client-only argument family; C-6 by the mode-keyed stop rule; C-7 by per-lane identity and the existing admission; C-8 by the untouched telemetry seam; C-9 by this record's scoped amendment; C-10 by the committed manual measurement.
- **Driver fit:** Best on every driver.
- **Pros:** Concurrent lanes share one harness-owned service; the shim becomes unnecessary; the previous behaviour is one configuration line away; the refusal names the supported modes; telemetry, binding, title and the envelope shape are unchanged.
- **Cons:** The delivered behaviour changes for every clone that declares nothing; a stop at the default switches from the group-content rule to exact-pid; the shared service is a single point of failure for all lanes.
- **Residual:** The shared service's memory under many lanes and its shared fate are accepted risks (Trade-offs), bound by the measurement and revisit trigger 1.
- **Why chosen:** It is the only alternative that reuses the shared service through a declared mode while keeping the rollback path, the no-fallback rule and the product free of the service lifecycle.

### Alternative 2 — `running-server-client` as the Default

- **Eligibility:** Not eligible (fails C-4, C-5).
- **Summary:** Make the client-to-a-running-server surface the default: lanes connect with `--server <url>` or `api` to a server that an operator or another tool started.
- **Constraint compliance:** Fails C-4 because its sharing boundary is an externally supplied server the product does not own: the endpoint is ambient state the dispatch depends on, which is the ambient inference the constraint forbids, and selecting it would make the declared-but-refused member the default. Fails C-5 because the product would have to supply a server address it does not own or compose a server-shaped argv. It passes C-6, since the stop rule already signals the exact client pid for this member.
- **Driver fit:** Serves driver 1; fails 4, 7 and 10.
- **Pros:** The cheapest client process; no server cost on the delivery host when a server already exists elsewhere.
- **Cons:** A dispatch depends on ambient state the product does not establish; nothing in the product owns the server's lifecycle, capacity or version; a server restart is an unowned outage for every lane.
- **Residual:** Enabling it later needs its own record and a server-ownership design (OQ-02).
- **Why rejected:** The ticket's "reuse the shared background service" names the harness's own service; this surface reuses somebody else's server.

### Alternative 3 — Managed Only: Refuse `per-invocation-private-server` Too

- **Eligibility:** Not eligible (fails C-3).
- **Summary:** Select the managed default and narrow the supported set to it, refusing both other members.
- **Constraint compliance:** Fails C-3: per-invocation is no longer selectable, so there is no configuration path back to the previous behaviour and the rollback plan has nothing to pin. It passes every other constraint.
- **Driver fit:** Serves drivers 1, 2 and 10; fails 9.
- **Pros:** One supported surface to test and document; no per-mode argument table.
- **Cons:** A host where the shared service proves unsafe has no remedy short of a release revert; every existing per-invocation expectation flips with no escape hatch.
- **Residual:** None beyond the lost rollback path.
- **Why rejected:** Reversibility trumps the smaller surface: the per-invocation pin is the rollback.

### Alternative 4 — Managed Default With a Runtime Fallback to Per-Invocation

- **Eligibility:** Not eligible (fails C-2, C-4).
- **Summary:** Select the managed default, but when the shared service is unreachable, fall back to the per-invocation surface for that spawn.
- **Constraint compliance:** Fails C-4 because a failure switches mode, and because reachability is ambient state read to choose a mode. Fails C-2 because the mode that runs is no longer the mode declared, so the record and the constant no longer describe the delivery.
- **Driver fit:** Serves driver 1; fails 3, 4 and 10.
- **Pros:** A cold or broken service never stops a dispatch.
- **Cons:** The decision becomes unobservable (a delivery may run either surface under one recorded mode), the tested surface doubles, and an unreachable service is hidden instead of reported.
- **Residual:** TDR-0042's revisit trigger 3 already names this as a reversal needing its own decision.
- **Why rejected:** Honesty over convenience: a mode that cannot run refuses, it does not degrade.

### Alternative 5 — Managed Default With a Product-Owned Service Lifecycle

- **Eligibility:** Not eligible (fails C-5).
- **Summary:** Select the managed default and have the product run `service status` or `service start` before a spawn, and restart the service on failure.
- **Constraint compliance:** Fails C-5: the product would compose a service lifecycle operation and server-shaped argv. It passes every other constraint, including C-6.
- **Driver fit:** Serves driver 1; fails 7 and 10.
- **Pros:** A cold host needs no operator action; one owner for the service's health.
- **Cons:** The product takes on supervision, restart and health code it does not have, a new failure surface, and a lifecycle it would own for every lane at once — the concern that kept TDR-0042 from selecting the managed surface.
- **Residual:** Operators still have the harness surface `service start|restart|status|stop` for a cold host.
- **Why rejected:** The harness manages its own service; the product should not.

## Decision

- **Decision:** Adopt **ALT-1**. The delivered default mode is the managed background service; `per-invocation-private-server` stays supported and selectable; `running-server-client` stays declared-but-refused. This record is `Proposed`; the owner accepts it at the GH-555 pull-request review.
- **Chosen mode value:** `managed-background-service`.
- **Declared mode surfaces (closed vocabulary):**

  | Mode member | Declared surface | Supported | Delivered default |
  |---|---|---|---|
  | `per-invocation-private-server` | `--standalone` on `run` and `session` — one private server per invocation | Yes — selectable with origin `configured`; the rollback and pinning mode | No |
  | `managed-background-service` | `service start\|restart\|status\|stop` — the harness's own shared background service; the client `run` reaches it with no `--standalone` | Yes | **Yes** — `DEFAULT_HARNESS_MODE` |
  | `running-server-client` | `--server`, `api` (the harness's `serve` starts the server) | No — declared-but-refused `harness.mode.unavailable` | No |

- **Decision statement.** Exactly one mode is the default for dispatch, and it is `managed-background-service`. The mode stays a declared configuration value on the typed harness branch (`harness.mode`): omitted resolves the default with the `defaults` origin; present and recognised resolves `configured`; present and unrecognised refuses the delivered `config.value.invalid` naming the path, never a silent default. The supported set is the new contract constant `SUPPORTED_HARNESS_MODES = ["managed-background-service", "per-invocation-private-server"]`: a supported request is admitted; a request for the declared `running-server-client` refuses `harness.mode.unavailable`, naming the requested mode and the supported modes, before any lease, child process or attempt exists. No dispatch falls back between modes and no two modes run concurrently. The adapter summary reads `requested mode <requested> is unavailable; supported modes are <managed-background-service>, <per-invocation-private-server>`, and the error-table row's summary is `The requested harness integration mode is not a supported mode.` with the hint `Set the harness mode to a supported mode (managed-background-service or per-invocation-private-server) or unset it, then retry the dispatch; no runtime fallback is applied.` The failure envelope's `detail.harness` stays exactly four members — `kind`, `observedVersion`, `versionVerdict` and `mode` — with malformed members dropped.
- **Production composes no service lifecycle operation.** Production invokes only client `run` and `session` commands and never `service`, `api`, `serve` or `--server`. The managed family omits `--standalone`: spawn `["run","--format","json"]`, resume `["run","--format","json","--session"]`, list `["session","list","--format","json"]`. The per-invocation family keeps the delivered forms: spawn `["--standalone","run","--format","json"]`, resume `["--standalone","run","--format","json","--session"]`, list `["--standalone","session","list","--format","json"]`. These live in `PRODUCTION_OPENCODE_ARGS_BY_MODE`, keyed only by the supported modes, and `PRODUCTION_OPENCODE_ARGS` remains the managed/default alias. Operators may inspect or start the service separately through the harness surface `service start|restart|status|stop`; if the shared service is unreachable, the spawn fails with the normal classified harness outcome and no fallback. A configured `running-server-client` still yields a defined port in every composition — the dispatch gate, lane and run, operator stop, peak watch, failover and the coordinator and capability probe — with the mode passed and the argument families omitted, so its spawn, deliver, resume and list refuse with zero child or runner invocations while its terminate keeps exact client-pid targeting.
- **Terminate targeting by mode.** `managed-background-service` and `running-server-client` stop targets the exact client pid only (exact-pid stop). `per-invocation-private-server` keeps the group-content rule: a clean group is group-signalled; a group holding a server is narrowed to the target and its non-server peers and is never group-signalled. Server-shaped `service`/`api` argv is never a target in any mode. A shared background service must survive a lane stop. The rule is keyed on mode membership, not on default-ness, so moving the default does not move the rule.
- **Read-only direct-store rationale for telemetry.** The rows a capture lands must carry facts only the harness store holds — the session's own version, the observed agent and model, token classes, cost and timestamps — and a shared service does not change that: managed sessions write the same session rows and the same JSONL stream the delivered path consumes. The capture opens the store in the harness data directory read-only, sets `PRAGMA query_only` before its first read, issues one bounded query-only read scoped by the held session identities, and projects non-content fields only. It performs no write, no configuration mutation and no service lifecycle operation. No telemetry extractor, sink or store-path source changes (DEC-06).
- **Lane isolation and resource bounding under the shared service.** `managed-background-service` is safe for lane isolation because each lane keeps its own worktree and working directory, session title `ticket-<REF>`, agent/model binding and lease; a stop targets only that lane's exact client pid and never server-shaped argv; and concurrent lanes are bounded through the existing controls — the declared `lane.max-concurrent-lanes` numeric cap, disjoint-scope admission and the per-ref single-flight lease. No new config key or cap constant is added. If shared memory proves unsafe on an operator host, the operator rolls back to `per-invocation-private-server` (DEC-11).
- **The workspace-local shim is obsolete.** With `managed-background-service` supported as the default, the external workspace-local shim that prepends or strips `--standalone` is obsolete: the declared default runs the shared surface without it. No shim file exists in this repository, and this change deletes or edits none; operator cleanup of the host or workspace copy is out of scope (DEC-07, OQ-01, NG-02).
- **Concurrent-lane RSS/CPU measurement expectation.** The delivery commits `chg-GH-555-measurement.md`, a manual comparison of 2-3 concurrent lane sessions in `managed-background-service` against `per-invocation-private-server`, recording its method, load and RSS and CPU observations and the shim-obsolete note, with no absolute host paths or secrets. It is a host observation, not a CI threshold: its obligation is `method: manual`, `requiredForMerge: false`, `expectedOnBase: unknown`, and no automated test asserts a numeric value from it. This record states the expectation and the method, not the numbers.

### Scoped Amendment of TDR-0042's Default Clause

- **The clause this record amends.** TDR-0042 C-1 states that exactly one mode is the default and that the others refuse, and its Decision names `per-invocation-private-server` as that default with the managed service and the running-server client as refused members. This record amends that clause by scope: the default is now `managed-background-service`, one former refused member (`per-invocation-private-server`) is supported, and only `running-server-client` refuses — naming the requested and the supported modes rather than the single available mode. The "exactly one mode is the default" half of the clause is unchanged; which member it is, and who refuses, is what moves.
- **Why a new record, and not an edit.** TDR-0042's first revisit trigger requires exactly this: "A second mode becomes the delivered default: the default changes by a new record, and `DEFAULT_HARNESS_MODE` moves with it in one commit." This record is that new record; the delivering change moves `DEFAULT_HARNESS_MODE`, the shipped default and the constant-equality assertion together.
- **The form.** This is a scoped amendment — a scoped supersession of TDR-0042's default clause only — and not a full supersession. TDR-0042 is not edited, its status stays `Proposed`, and its `superseded_by` stays `[]`. TDR-0042 is not superseded as a record; its default clause is amended here, and the index and register rows published with this record point a reader of TDR-0042 here.
- **What stands in TDR-0042.** Every other clause stands unchanged and is carried forward, not restated as new: the mode is declared or defaulted and never inferred (C-2); no runtime fallback and no concurrent modes (C-3); telemetry reads the store read-only and only reads (C-4); the mode is additive within the delivered configuration and result contracts (C-5); the chosen mode's value is the single authored constant (C-6); the configuration expression and the two origins; and the read-only direct-store rationale. This record adds no configuration key, so TDR-0042 C-5 holds without amendment.
- **TDR-0041 is unchanged.** This record adds no failure-envelope member; `detail.harness` stays exactly four members, and TDR-0041 remains its single home.

### Constraint Compliance Attestation

ALT-1 satisfies C-1 to C-10. No accepted-risk exception is claimed; the two accepted risks recorded under Trade-offs (a shared service's memory and its shared fate) are residuals of the chosen design, not waived constraints.

| Constraint | Attestation |
|---|---|
| C-1 | The default spawn uses the managed family with zero `--standalone` and reaches the harness's own shared service; no shim path is read by the product. |
| C-2 | One default, `managed-background-service`, carried by `DEFAULT_HARNESS_MODE` and the shipped `harness.mode` default, asserted equal to this record's chosen mode value; omitted resolves `defaults`, present `configured`, unknown `config.value.invalid`. |
| C-3 | `per-invocation-private-server` is in `SUPPORTED_HARNESS_MODES`, resolves `configured`, runs its delivered `--standalone` forms, and is the rollback pin. |
| C-4 | `running-server-client` stays in `HARNESS_MODES` and refuses `harness.mode.unavailable` naming the requested and the supported modes with zero invocations, no lease and no attempt; no fallback and no ambient inference. |
| C-5 | The production argument families contain none of `service`, `api`, `serve`, `--server`; the product composes no lifecycle operation; an unreachable service is a classified spawn failure. |
| C-6 | The managed and running modes signal the exact client pid only; per-invocation keeps the group-content rule; server-shaped argv is never a target. |
| C-7 | Per-lane worktree, `ticket-<REF>` title, binding and lease; concurrency bounded by `lane.max-concurrent-lanes`, disjoint-scope admission and the single-flight lease; no new key or cap constant. |
| C-8 | One bounded query-only read per capture with `PRAGMA query_only` before the first read; no write, configuration mutation or lifecycle operation; no telemetry source changes. |
| C-9 | This record scopes the amendment to TDR-0042's default clause; TDR-0042 is not edited, stays `Proposed`, and keeps `superseded_by: []`; this record is indexed and registered. |
| C-10 | The measurement artifact is committed as a manual obligation (`method: manual`, `requiredForMerge: false`, `expectedOnBase: unknown`) with method, load and observations and no host paths; no automated threshold asserts it. |

## Trade-offs & Consequences

### Positive Outcomes

- Concurrent lanes share one harness-owned service instead of starting one private server each; the per-lane server cost is removed by default, and the delivery's measurement records the observed effect rather than asserting it.
- The workspace-local shim becomes unnecessary: the declared default runs the shared surface, so the recorded mode names the surface that actually ran and the product's tests cover the argv it sends.
- The previous behaviour stays one configuration line away: `harness.mode: per-invocation-private-server` restores the `--standalone` forms with origin `configured`, and no revert is needed to roll back.
- An unsupported request refuses with a line that names the requested mode and both supported modes, so an operator sees the decision instead of a surprise.
- Telemetry, seat binding, `--agent`/`--model`/`--title ticket-<REF>` rendering, prompt content and the four-member `detail.harness` are unchanged, so the change touches one concern.

### Negative Outcomes

- The delivered behaviour changes for every clone that declares nothing. A stop at the default now signals the exact client pid only, where it previously group-signalled a clean group; a lane child that carries neither the session identity nor the title would not be reached by the stop. Mitigated by the identity-matched reaping, by the escalated KILL on the same targets, and by revisit trigger 5.
- The shared service is a single point of failure: if it dies or is restarted, every lane's session fails at once, where private servers failed one lane at a time. Mitigated by the classified failure with no fallback, by the one-line pin, and by revisit trigger 1.
- The refusal wording moves from one available mode to the supported set, so the error-table row, both baselines, the result-contract row and many test expectations change together; a one-sided change leaves them out of sync. Mitigated by DEC-02 and DEC-09 landing the row, the baselines and the spec row in the same phase.
- TDR-0042's prose now understates the default: read alone, it still names the per-invocation member. The index and register rows published with this record point here, and TDR-0042 stays byte-identical by design.

### Accepted Risk

- **A shared service's memory and shared fate.** One service serves every lane, so its resident size is a function of lane count and its failure is everyone's failure. The guards are exactly three things: concurrency stays bounded by the delivered admission controls; the committed measurement records the observed cost under 2-3 concurrent lanes; and the per-invocation pin restores the isolated behaviour without a release. The accepted risk is recorded and bound by revisit trigger 1.

### Unresolved Questions

- [ ] Should the external workspace-local shim be deleted from the operator's host or workspace? Default: no — no shim file is tracked here, the shim is marked obsolete, and operator cleanup is out of scope (OQ-01; owner: the operator).
- [ ] Should `running-server-client` be implemented and enabled as supported? Default: no — it stays declared-but-refused and needs its own record and a server-ownership design (OQ-02; revisit trigger 2).
- [ ] Should automated tests assert numeric RSS/CPU thresholds for concurrent lanes? Default: no — the measurement is a committed manual artifact (OQ-03; revisit trigger 8).
- [ ] When is the owner-only `irreversible` flag for the new changeset confirmed? Default: by the owner at the owner gate before completion, with the rollback-plan add-on; PM and contract-author never confirm it (OQ-04).

## Implementation Plan

The delivery is the contract's three phases; this record is PH-01's deliverable and the code phase cites it.

1. **Record (PH-01).** This record lands with its index row and register entry, and the decision-record suite gains this record's pins — presence, frontmatter, the R2 body sections, the chosen mode, the three declared surfaces, the read-only rationale and the reference to TDR-0042 — while every TDR-0042 assertion stays. The drift assertion that compares the record's chosen mode to `DEFAULT_HARNESS_MODE` is repointed at this record in the same step that moves the constant.
2. **Contracts, domain and configuration (PH-02).** Add `SUPPORTED_HARNESS_MODES` beside the delivered vocabulary; set `DEFAULT_HARNESS_MODE` and the shipped `harness.mode` default to the managed member; make the availability evaluation admit the supported set and otherwise refuse carrying the requested mode and the supported modes; and move the `harness.mode.unavailable` row's summary and hint with both baselines and the result-contract row. The resolver keeps accepting the three declared members and refusing unknown values.
3. **Adapter and production composition (PH-02).** Make the pre-session gate accept the supported set and refuse only the unsupported member, naming the requested and the supported modes, evaluated by spawn, deliver, resume and list before any starter or runner invocation; key the stop rule on mode membership; add the per-mode production argument table with the managed alias; resolve the effective mode once per composition and pass the matching arguments, with a defined argument-less port for the declared unsupported member; and repoint the version gate's fallback at the resolved or default mode. Seat rendering and the telemetry reads stay untouched.
4. **Proofs (PH-02).** Extend the mode, refusal, side-effect, probe, verdict, conformance, mutation, peak-isolation, coordinator, operator-stop, envelope, error-table, contract, inventory and decision-record suites to the supported set, the managed default and the per-mode arguments, with every refusal asserted before any lease, child or attempt.
5. **Pages, measurement and release (PH-03).** Reconcile the harness, configuration, dispatch, peak-pausing and conformance pages and the glossary; commit the measurement artifact and the five-package minor changeset; and leave the owner-only `irreversible` flag to the owner gate with the rollback plan.

**Surfaces named in the plan.**

| Surface | What the plan does with it |
|---|---|
| `--standalone` | Removed from the default production arguments; kept, exactly once per family, for a configured `per-invocation-private-server`. |
| `service start` | Never invoked by the product; the harness surface `service start\|restart\|status\|stop` stays the operator's for inspecting or starting the shared service. |
| `--server` | Never emitted by the product; with `api` it remains the declared surface of the refused `running-server-client` member. |

**Rollout guardrails.** The default changes behaviour for every clone that declares nothing — that is the delivery, requested by the owner — and the per-invocation pin is the documented way back. Every refusal is asserted before any session, and no path reads a shim, an environment variable or a service's reachability to choose a mode.

## Rollback / Reversal

- **Pin the previous default.** Declaring `harness.mode: per-invocation-private-server` in any configuration layer restores the `--standalone` spawn, resume and list forms and the per-invocation stop rule for that clone, with origin `configured`. No revert, release or migration is needed.
- **Or revert.** A plain revert of the change — source, tests, fixtures, specs, pins, measurement artifact and changeset together — restores the delivered per-invocation default. There is no schema, stored-data, state or configuration migration to undo: the only configuration surface that moved is the value of an existing key.
- **Stop conditions that trigger rollback.** The measurement or an operator observation shows the shared service's memory growing with lane count beyond what per-invocation would cost, lanes interfering through the shared service, or a stop reaching the shared server. Pin per-invocation, then reopen this record with the evidence (revisit trigger 1).
- **What a revert does not undo.** This record stays as history, and an operator who already removed a host or workspace shim copy keeps that removal; under a reverted default, sharing would need the shim again, which is the delivered state the revert returns to. The owner-only `irreversible` flag on the changeset is the owner's gate and is not part of this record's reversal.

## Communication Plan

- **Operators (informed, and the primary readers).** The harness adapters and configuration pages state the managed default, the supported set, the one-line per-invocation pin, the refusal that names the supported modes, the exact-pid stop under the shared modes and the obsolete shim. An operator who never reads the pages still sees the decision in the refusal line and in the recorded mode on the attempt record.
- **Operators who manage the harness service (informed).** The dispatch and peak-pausing pages state that the product composes no service lifecycle operation, that the harness surface `service start|restart|status|stop` remains the operator's, and that an unreachable service is a classified spawn failure with no fallback.
- **Reviewers and future authors (informed).** This record states the scoped amendment, the rejected alternatives and their residuals, and the revisit triggers. The register row names TDR-0100 as the record amending TDR-0042's default clause, and the index row carries the record.
- **Release.** One five-package minor changeset names the managed default, the supported set, the per-mode arguments, the stop targeting and the rollback pin; the owner reads the change of default and the amendment at the pull-request review.

## Verification Criteria

- **AC-01 / C-2, C-9 — the record and its rows.** This record exists with `status: Proposed`, `decision_type: tdr`, `rigor: R2` and a non-empty R2 body; its chosen mode value `managed-background-service` equals `DEFAULT_HARNESS_MODE`, which is a member of the three-member `HARNESS_MODES`; the decisions index carries its link row and the register carries the harness adapter entry naming TDR-0100. TDR-0042 stays byte-identical: `status: Proposed` and `superseded_by: []`, with its own chosen-mode and R2 assertions still green (the decision-record suite).
- **AC-02 / C-2, C-3 — supported modes admitted.** An empty configuration resolves `harness.mode` to `managed-background-service` with origin `defaults` and matches the default fixture; an explicit `managed-background-service` or `per-invocation-private-server` resolves with origin `configured`; `unknown`, `daemon`, `42` and `""` refuse `config.value.invalid` naming `harness.mode`; the ambient canary cannot select a mode; `SUPPORTED_HARNESS_MODES` equals `["managed-background-service", "per-invocation-private-server"]`.
- **AC-05 / C-4 — `running-server-client` refusal.** A `running-server-client` request refuses `harness.mode.unavailable` before any lease, child or attempt, with a summary naming `running-server-client`, `managed-background-service` and `per-invocation-private-server`, zero starter and runner invocations, and a four-member `detail.harness` carrying the requested mode; supported requests spawn with one invocation; a transport failure makes exactly one invocation and never changes the recorded mode.
- **AC-03 / C-1, C-5 — production arguments.** The managed family contains zero `--standalone` and none of `service`, `api`, `serve`, `--server`, and equals `PRODUCTION_OPENCODE_ARGS`; the per-invocation family contains exactly one leading `--standalone`; `PRODUCTION_OPENCODE_ARGS_BY_MODE` has only the two supported keys; a default spawn renders one `--agent`, one `--model` and one `--title ticket-<REF>` and a resume renders no title; a configured `running-server-client` yields a defined port in the coordinator and the mounted operator stop, refusing with zero invocations and stopping by exact client pid with zero group signals.
- **AC-04 / C-6 — terminate targeting by mode.** The default (managed) terminator signals only the exact client pid with no group signal and leaves siblings and the shared server live; the per-invocation terminator group-signals a clean group and narrows a server-holding group to the target and its non-server peers; the `running-server-client` terminator signals the exact client pid only; `service`- and `api`-shaped argv is never a target.
- **AC-06 — the row and the envelope.** The `harness.mode.unavailable` row carries the supported-mode summary and hint, both baselines and the result-contract row agree, and `detail.harness` keeps exactly `kind`, `observedVersion`, `versionVerdict` and `mode` with malformed members dropped.
- **C-8 — read-only telemetry.** The store opens read-only with `PRAGMA query_only` recorded before the first read; no write, configuration mutation or service lifecycle call is issued; no telemetry source file changes.
- **AC-07 — constants and inventories.** `HARNESS_MODES` stays the three ordered members, `DEFAULT_HARNESS_MODE` is the managed member, the surfaces map covers all three, and the export allowances and the v1 contract inventory admit the new constants without dropping an existing entry.
- **AC-08 — pages.** The harness, configuration, dispatch, peak-pausing, conformance and glossary pages state the managed default, the supported per-invocation member, the refused running member naming the requested and supported modes, the mode-based stop targeting, the read-only telemetry and the obsolete workspace-local shim, with the prior doc-conformance pins preserved.
- **AC-09 / C-10 — measurement and release.** The committed `chg-GH-555-measurement.md` records the method, a load of 2-3 concurrent lanes, the RSS and CPU comparison of managed versus per-invocation, and the shim-obsolete note, with no absolute host path or secret and no CI threshold (manual, not a merge gate). The five-package minor changeset passes additivity with `@delivery-os/testkit` absent and a non-empty body.
- **Metrics.** Metric: resident memory per concurrent lane, managed versus per-invocation — Target: recorded in the measurement artifact; lower under the managed mode on the measured host — Window: the PH-03 manual measurement, re-read at the first retrospective. Metric: lane stops reaching the shared server — Target: zero — Window: every stop, asserted by the peak-isolation and operator-stop suites. Metric: dispatches refusing `harness.mode.unavailable` — Target: only explicit `running-server-client` requests — Window: observed at the first retrospective.

## Confidence Rating

**High on the mechanism and the delivered facts; medium on the resource claim.** Every load-bearing fact is repo-local and read directly: the closed vocabulary and its surfaces, the resolver and the default-only availability, the shipped default and the error-table row, the single `--standalone` argument family and the version gate's literal fallback, the adapter's pre-session gate and its already mode-aware stop rule, the read-only telemetry seam with its pragma, the lane admission controls and their shipped cap, TDR-0042's text and revisit trigger, and the absence of any tracked shim. The decision adds a supported set, a new default value and a per-mode argument table to mechanisms that already exist. The resource claim is not claimed away: it rests on one operator's observation of 2026-12-15 and on a manual single-host measurement committed by the delivery, and the shared service's memory under many lanes and its shared fate are disclosed as accepted risks with a one-line rollback and a revisit trigger. AI-generated confidence is not evidence; the contract's verified facts and the proofs are.

## References

- [TDR-0042](TDR-0042-opencode-integration-mode.md) — the governing integration-mode selection: its default clause (C-1 and the Decision's chosen mode) is the clause this record amends by scope, its revisit trigger 1 is the duty this record discharges, and its C-2 to C-6, configuration expression and read-only direct-store rationale stand unchanged. TDR-0042 is not edited.
- [TDR-0041](TDR-0041-harness-dispatch-outcome-envelope-detail.md) — the failure-envelope `detail.harness` slot and its closed four members, unchanged by this record.
- [TDR-0043](TDR-0043-opencode-harness-adapter-contract.md) — the opencode harness adapter contract this record's refusal and evidence stay within.
- [TDR-0051](TDR-0051-harness-terminate-operation.md) — the `terminate` operation whose mode-based targeting this record re-decides for the new default.
- [TDR-0040](TDR-0040-harness-seat-spawn-cardinality-and-seat-resolution.md) — the per-spawn seat binding (one `--agent`, one `--model`) each lane keeps under the shared service.
- [ADR-0008](ADR-0008-harness-adapter-contract.md) — the harness adapter contract this decision stays within.
- [GH-555 contract](../changes/2026-12/2026-12-26--GH-555--reuse-shared-opencode-background-service/chg-GH-555-contract.yaml) revision 7 — AC-01 to AC-09, VFACT-01 to VFACT-10, DEC-01 to DEC-11, OQ-01 to OQ-05, PROOF-01 to PROOF-24 and PH-01 to PH-03.
- GitHub issue #555 — the owner request of 2026-12-15, the observation of three private servers, and the delegated choice this record decides.
- [Harness Adapters](../spec/features/feature-harness-adapters.md), [Configuration Layer](../spec/features/feature-config-layer.md), [Dispatch Engine](../spec/features/feature-dispatch-engine.md), [Peak Pausing](../spec/features/feature-peak-pausing.md) — the current-truth pages PH-03 reconciles.
- `packages/core/src/contracts/harness.ts`, `packages/core/src/domain/harness-mode.ts`, `packages/core/src/config/defaults.ts`, `packages/core/src/contracts/error-table.ts`, `packages/adapters/src/harness/opencode.ts`, `packages/adapters/src/harness/sqlite-loader.ts`, `packages/cli/src/production.ts`, `packages/core/src/config/catalog.ts` — the delivered surfaces this record cites.
- `chg-GH-555-measurement.md` (committed by PH-03 in the GH-555 change folder) and `tests/checks/decision-record.test.ts` — the measurement artifact and the pin suite this delivery adds.
