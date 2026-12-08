---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main/doc/decisions/00-index.md
ados_distribution: project-generated
---
# Decision Records Index

All decision records for this repository, ordered by type and number.

| ID | Type | Title | Status | Date | Owners |
|----|------|-------|--------|------|--------|
| ADR-0001 | ADR | Decision-Making Framework Refactor | Proposed | 2026-06-24 | Juliusz Ćwiąkalski |
| ADR-0002 | ADR | Readiness Gate (Definition of Ready) for Pre-Delivery Artifact Critique | Accepted | 2026-06-28 | Juliusz Ćwiąkalski |
| ADR-0003 | ADR | OSS Tooling Monorepo Structure | Accepted | 2026-10-24 | Juliusz Ćwiąkalski |
| ADR-0004 | ADR | WorkItem Activity Timestamp (`updatedAt`) as an Additive v1 Contract Extension | Proposed | 2026-10-31 | Juliusz Ćwiąkalski |
| ADR-0005 | ADR | Runtime-API Confinement for Provider Client Subpaths | Proposed | 2026-10-31 | Juliusz Ćwiąkalski |
| ADR-0006 | ADR | WorkItem Custom-Field Mapping and Comment-Omission Representation (v1) | Proposed | 2026-10-31 | Juliusz Ćwiąkalski |
| [ADR-0007](ADR-0007-provider-engine-v1-placement-fail-loud-parks-cost-policy.md) | ADR | Provider Engine v1: Placement, Fail-Loud Availability, Parks, and Cost Policy | Proposed | 2026-10-31 | Juliusz Ćwiąkalski |
| [ADR-0008](ADR-0008-harness-adapter-contract.md) | ADR | Harness Adapter Contract | Accepted | 2026-10-31 | Juliusz Ćwiąkalski |
| [ADR-0009](ADR-0009-release-model-v1.md) | ADR | Release Model v1 | Proposed | 2026-10-31 | Juliusz Ćwiąkalski |
| [ADR-0010](ADR-0010-session-admin-port-mutating-contract.md) | ADR | Separate Mutating `SessionAdminPort` from the Read-Only `SessionStore` (ADR-0003 Reconciliation) | Proposed | 2026-10-31 | Juliusz Ćwiąkalski |
| [ADR-0011](ADR-0011-canonical-memory-record-schema.md) | ADR | One Canonical Agent-Memory Record Schema — Required Spine, Closed Optional Set, Dispositions, and a One-Way Reconciliation Direction | Proposed | 2026-11-15 | Juliusz Ćwiąkalski |
| [ADR-0012](ADR-0012-provider-side-merge-landing-path.md) | ADR | Provider-Side Landing Is the Lifecycle Merge Path — One Mechanism, Exact-Head Guards, and Typed Sync-Required Outcomes | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [ADR-0013](ADR-0013-zone-aware-peak-windows-iana-zone-resolution.md) | ADR | Zone-Aware Peak Windows — IANA Zone Names Resolved at the Composition Edge | Proposed | 2026-11-19 | Juliusz Ćwiąkalski |
| [ADR-0014](ADR-0014-credential-strategies-store-ownership.md) | ADR | Credential Strategies — Store-Ownership Resolution Behind an Unchanged Port, Without Harness-Owned OAuth | Proposed | 2026-11-23 | Juliusz Ćwiąkalski |
| ODR-0001 | ODR | Classify doc/templates/*.yaml register templates as redistributable | Accepted | 2026-06-25 | Juliusz Ćwiąkalski |
| [ODR-0004](ODR-0004-flat-record-set-rename-projects-to-repos.md) | ODR | Flat Record Set Command Rename (`projects` → `repos`) — Scoped ODR-0003 Supersession | Proposed | 2026-11-14 | Juliusz Ćwiąkalski |
| [ODR-0005](ODR-0005-closeout-milestone-synchronization.md) | ODR | Milestone Synchronization in `closeout --apply` — Attachment Verification and Exit-Review-Gated Closure | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [ODR-0006](ODR-0006-delivery-vocabulary.md) | ODR | Delivery Vocabulary — Product, Repository, Main Checkout, Worktree, Lane, Work Item, Clone Identity, Product Key | Proposed | 2026-11-24 | Juliusz Ćwiąkalski |
| [ODR-0007](ODR-0007-mechanical-rename-product-vocabulary.md) | ODR | Mechanical Rename to the Product Vocabulary — `products`, `clones`, `cloneKey`, and Permanent Legacy Aliases | Proposed | 2026-11-30 | Juliusz Ćwiąkalski |
| [ODR-0008](ODR-0008-supersede-the-phase-family-with-workflow.md) | ODR | Supersede the `phase` Family with `workflow` | Proposed | 2026-12-07 | Juliusz Ćwiąkalski |
| PDR-0001 | PDR | Tribal Knowledge Extraction Taxonomy | Accepted | 2026-06-27 | Juliusz Ćwiąkalski |
| PDR-0002 | PDR | Mode-Aware Spec-Coverage Resolution for Autonomous Delivery | Proposed | 2026-07-02 | Juliusz Ćwiąkalski |
| [PDR-0003](PDR-0003-owner-gate-sla-default-map.md) | PDR | Owner-Gate SLA Initial Default Map | Proposed | 2026-11-06 | Juliusz Ćwiąkalski |
| [PDR-0004](PDR-0004-memory-practices-concept-repo-internal.md) | PDR | Meta-Learning Reference Stays Repo-Internal — Not Part of the Bootstrap Install Surface | Proposed | 2026-11-14 | Juliusz Ćwiąkalski |
| [PDR-0005](PDR-0005-milestone-first-planning-and-delivery.md) | PDR | Milestone-First Planning and Delivery — Tracker-Attached Scope Before Work Starts | Proposed | 2026-11-14 | Juliusz Ćwiąkalski |
| [PDR-0006](PDR-0006-per-project-provider-policy-repository-config-layers.md) | PDR | Per-Project Provider Overrides — The Repository-Owned Configuration Layers Are the Mechanism | Proposed | 2026-11-19 | Juliusz Ćwiąkalski |
| TDR-0001 | TDR | @bootstrapper Inception Sub-Mode Prompt Structure | Proposed | 2026-06-27 | Juliusz Ćwiąkalski |
| TDR-0002 | TDR | Pre-Iteration Hook Contract — Lifecycle, Failure Semantics, Distribution, and Testability | Accepted | 2026-07-16 | Juliusz Ćwiąkalski |
| [TDR-0003](TDR-0003-config-parser-schema-and-acquisition.md) | TDR | Config Parser, Schema, and Acquisition | Proposed | 2026-10-30 | Juliusz Ćwiąkalski |
| [TDR-0004](TDR-0004-state-storage-engine.md) | TDR | State Storage Engine | Proposed | 2026-10-30 | Juliusz Ćwiąkalski |
| [TDR-0006](TDR-0006-privacy-and-no-cloud-guard-mechanics.md) | TDR | Privacy and No-Cloud Guard Mechanics | Proposed | 2026-10-31 | Juliusz Ćwiąkalski |
| [TDR-0005](TDR-0005-delivery-result-enum-and-cli-exit-taxonomy.md) | TDR | Delivery Result Enum and CLI Exit Taxonomy | Proposed | 2026-10-31 | Juliusz Ćwiąkalski |
| [TDR-0007](TDR-0007-license-gate-compound-spdx-expression-evaluation.md) | TDR | License Gate Compound SPDX Expression Evaluation | Proposed | 2026-10-31 | Juliusz Ćwiąkalski |
| [TDR-0008](TDR-0008-additive-adapter-contract-extensions-closeout-v1.md) | TDR | Additive Adapter-Contract Extensions for Closeout v1 (`DeliveryRequest.headSha` and `resolve-delivery-thread`) | Proposed | 2026-11-01 | Juliusz Ćwiąkalski |
| [TDR-0009](TDR-0009-retro-evidence-sidecar-keyed-chain-construction.md) | TDR | Retro Evidence Sidecar — Keyed-Chain Construction, Distinct Chaining Key, and Claimed Collector Identity | Proposed | 2026-11-06 | Juliusz Ćwiąkalski |
| [TDR-0010](TDR-0010-dispatch-session-classification-token-projection.md) | TDR | Dispatch-Session Classification Token Projection (TDR-0005 Addendum) | Proposed | 2026-11-07 | Juliusz Ćwiąkalski |
| [TDR-0011](TDR-0011-spend-resume-amplification-v0-formula.md) | TDR | Spend v0 Resume Amplification — Run-Identity Ratio, Latest-Run Progress, and Named Re-Pay Events | Proposed | 2026-11-07 | Juliusz Ćwiąkalski |
| [TDR-0012](TDR-0012-blockers-credential-guard-pattern-deferral.md) | TDR | Blockers Credential Guard Boundary — Registered Values and Name-Shape Only; Pattern Layer Deferred | Proposed | 2026-11-06 | Juliusz Ćwiąkalski |
| [TDR-0013](TDR-0013-agent-session-commit-guard-reversal.md) | TDR | Agent-Session Commit Guard Reversal — Remove the Delivery-Session Refusal and Retire `commit.session.context-refused` | Proposed | 2026-11-07 | Juliusz Ćwiąkalski |
| [TDR-0014](TDR-0014-commit-effect-crash-safety-message-independent-identity.md) | TDR | Commit External-Effect Crash Safety — Message-Independent Identity, Effect Owner, and Check-Before-Reapply | Proposed | 2026-11-07 | Juliusz Ćwiąkalski |
| [TDR-0015](TDR-0015-dispatch-handover-gate-operational-semantics.md) | TDR | Dispatch Handover Gate — Durable Operational Semantics | Proposed | 2026-11-08 | Juliusz Ćwiąkalski |
| [TDR-0016](TDR-0016-harness-streaming-spawn-seam.md) | TDR | Additive Harness Streaming Spawn Seam (`HarnessSpawnStarter`) | Proposed | 2026-11-09 | Juliusz Ćwiąkalski |
| [TDR-0017](TDR-0017-coordinator-supervision-architecture.md) | TDR | Coordinator Supervision Architecture — Separate Supervised Process, Shared Supervisor Regime, Injected Process-Lifecycle Port, Recorded Lifecycle Decisions, Predicate-Bound Wakes | Proposed | 2026-11-07 | Juliusz Ćwiąkalski |
| [TDR-0018](TDR-0018-coordinator-artifact-evidence-and-brief-escalation.md) | TDR | Coordinator Artifact-Evidence Stuck Detection and Owner-Brief Exhaustion Escalation | Proposed | 2026-11-07 | Juliusz Ćwiąkalski |
| [TDR-0019](TDR-0019-dispatch-admission-credential-preflight.md) | TDR | Dispatch Admission Credential Preflight — Pre-Session Refusal, Named Source, Documentation-Only Bridge | Proposed | 2026-11-10 | Juliusz Ćwiąkalski |
| [TDR-0020](TDR-0020-dispatch-divergence-recording-and-resolution.md) | TDR | Dispatch Divergence Recording and Resolution — Delivered-Evidence Divergence (TDR-0015 Amendment) and Local-Evidence-Only Resolve | Proposed | 2026-11-10 | Juliusz Ćwiąkalski |
| [TDR-0021](TDR-0021-additive-optional-harness-environment-marker.md) | TDR | Additive Optional Marker on Declared Harness Environment Variables | Proposed | 2026-11-09 | Juliusz Ćwiąkalski |
| [TDR-0022](TDR-0022-multi-repository-workstation-state-scope.md) | TDR | Multi-Repository Workstation State Scope — Host Root and Project Root Layout, Marker-Minted Project Identity, One App-Tier Policy, and Per-Command Reference-Page Roots | Proposed | 2026-11-11 | Juliusz Ćwiąkalski |
| [TDR-0023](TDR-0023-daemon-lifecycle-mount-and-degradation-composition.md) | TDR | Daemon Lifecycle Mount and Degradation Composition — Entry-Path Re-entry, Signal-Owned Foreground Lifetime, Real Instance Pid, Brand-Derived Install Identity, Durable-State Degradation | Proposed | 2026-11-11 | Juliusz Ćwiąkalski |
| [TDR-0024](TDR-0024-dispatch-attempt-read-side-and-local-evidence-resolve.md) | TDR | Dispatch Attempt Read Side and Local-Evidence Resolve — Closed-Taxonomy Reuse, Empty-History Success, Record-Bounded Projection Cardinality, Unconditional Evidence Mode, One Exact Divergence Count, and Twice-Enforced Repository Scope | Proposed | 2026-11-11 | Juliusz Ćwiąkalski |
| [TDR-0025](TDR-0025-public-event-taxonomy-v1-subscribe-surface.md) | TDR | Public Event Taxonomy v1 for the Daemon Subscribe Surface — Contract-Governed Kind Sets, Per-Lane Sequence Ordering, Preserved Overflow-to-Repoll, Version Pinned by Per-Topic Tests | Proposed | 2026-11-11 | Juliusz Ćwiąkalski |
| [TDR-0026](TDR-0026-queue-lifecycle-removal-single-flight.md) | TDR | Queue Lifecycle Completion — Append-Only Removal Kind with Latest-Record Presence, Admission-Time Per-Ref Single-Flight over Repository-Exclusive Lease Truth, Narrowed Same-Holder Renewal, Non-Cascading Removal, and Tracker-Delivery-State Staleness | Proposed | 2026-11-12 | Juliusz Ćwiąkalski |
| [TDR-0027](TDR-0027-command-failure-envelope-detail-slot.md) | TDR | Command Failure Envelope Detail Slot — One Additive Optional Command-Declared `detail` Object at the Failure-Envelope Root (`detail.holder`), the Shared Six-Field `CommandResultError` Unchanged, `error.detail` Rejected | Proposed | 2026-11-12 | Juliusz Ćwiąkalski |
| [TDR-0028](TDR-0028-no-nomination-classified-admission-refusal.md) | TDR | No-Nomination Dispatch Admission — Classified Refusal Reusing the Provider-Profile Resolve Identities | Proposed | 2026-11-13 | Juliusz Ćwiąkalski |
| [TDR-0029](TDR-0029-event-taxonomy-v2-peak-pause-kinds.md) | TDR | Event Taxonomy v2 — Peak-Pause Kinds Under a New Declared Version with Additive v1 Compatibility | Proposed | 2026-11-13 | Juliusz Ćwiąkalski |
| [TDR-0030](TDR-0030-park-preservation-failure-classification.md) | TDR | Park-Time Session-State Preservation Failure — Park Proceeds with a Named Classification and Budget-Governed Recovery | Proposed | 2026-11-13 | Juliusz Ćwiąkalski |
| [TDR-0031](TDR-0031-engine-first-evaluation-surfaces.md) | TDR | Engine-First Delivery Operations — Evaluation Surfaces, Accrual, and Reversibility | Proposed | 2026-11-17 | Juliusz Ćwiąkalski |
| [TDR-0032](TDR-0032-github-adapter-cli-first-provider-transport.md) | TDR | GitHub Adapter CLI-First Transport — One `ProviderTransport` over `gh api` with a Probe-Gated API Fallback | Proposed | 2026-11-17 | Juliusz Ćwiąkalski |
| [TDR-0033](TDR-0033-github-adapter-completion-contract-extensions.md) | TDR | GitHub Adapter Completion Contract Extensions — `merge-delivery-request`, Pipeline-Job Timings, and a Bounded Log-Excerpt Read | Proposed | 2026-11-17 | Juliusz Ćwiąkalski |
| [TDR-0034](TDR-0034-review-thread-discussion-bodies-bounded-adapter-read.md) | TDR | Review-Thread Discussion Bodies — A Bounded Adapter-Local Read with the Core Contract Left Body-Free | Proposed | 2026-11-17 | Juliusz Ćwiąkalski |
| [TDR-0035](TDR-0035-github-issues-transition-mapping-injected-workflow-map.md) | TDR | GitHub Issues Transition Mapping — The Core `WorkflowMap` as Injected, Seeded Construction Data | Proposed | 2026-11-17 | Juliusz Ćwiąkalski |
| [TDR-0036](TDR-0036-cross-adapter-parity-matrix-declared-difference-register.md) | TDR | Cross-Adapter Parity Matrix, Declared-Difference Register, and the Parity Gate | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0037](TDR-0037-tracker-error-taxonomy-delivered-identities.md) | TDR | Tracker Error Taxonomy — Parity Assertion over Delivered Identities, Not a New Closed Identity Set | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0038](TDR-0038-simulated-stateful-tracker-double-declared-effects.md) | TDR | Simulated Stateful Tracker Double — A Runtime-Neutral In-Memory Tenant with Declared Effects | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0039](TDR-0039-registration-only-adapter-extensibility-proof.md) | TDR | Registration-Only Adapter Extensibility — Five Supplied Items, a Provider-Name-Free Core, and a Synthetic Registration Proof | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0040](TDR-0040-harness-seat-spawn-cardinality-and-seat-resolution.md) | TDR | Harness Seat–Spawn Cardinality and Seat Resolution — One Spawn Binds Exactly One Seat (Agent Identity → `--agent`, Resolved Model → `--model`, N Seats ⇒ N Spawns), No Configuration-Document Carrier, and Seat/Resolved-Model Telemetry Identity Beside the Harness-Reported Agent and Model | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0041](TDR-0041-harness-dispatch-outcome-envelope-detail.md) | TDR | Harness Dispatch-Outcome Disclosure on the Failure-Envelope `detail` Slot — One Declared `harness` Member (`kind`, `observedVersion`, `versionVerdict`, `mode`) on the Four Pre-Session Harness Refusals, Additive Within `delivery.result.v1` | Proposed | 2026-11-17 | Juliusz Ćwiąkalski |
| [TDR-0042](TDR-0042-opencode-integration-mode.md) | TDR | opencode Integration Mode — One Declared Default Selected Never Inferred | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0043](TDR-0043-opencode-harness-adapter-contract.md) | TDR | opencode Harness Adapter Contract — Version Window, Mode, Propagation Reference, and Observed-Store Telemetry | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0044](TDR-0044-install-lifecycle-composed-command-family.md) | TDR | Install Lifecycle Surface — One Composed `install` Family Inside the Prompt-Required Composition | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0045](TDR-0045-self-contained-binary-build-identity.md) | TDR | Self-Contained Artifact and Build Identity — `bun --compile` with `--define`-Injected Identity, Commit in the Delivered Build Slot | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0046](TDR-0046-install-target-stability-and-dev-build-exclusion.md) | TDR | Install-Target Stability Rule and Dev-Build Exclusion | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0047](TDR-0047-installed-binary-state-format-compatibility-check.md) | TDR | Installed-Binary ↔ State-Format Compatibility Check — One Delivered Identifier, Read-Only, Never Blocking | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0048](TDR-0048-upgrade-rollback-uninstall-purge-boundaries.md) | TDR | Upgrade, Rollback, Uninstall and Purge Boundaries | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0049](TDR-0049-dispatch-owned-durable-lane-record.md) | TDR | Dispatch-Owned Durable Lane Record — A Distinct `dispatch.lane` Kind, Acquisition-Time and Terminal Appends, and a Latest-Wins Per-Ref Resume Read | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0050](TDR-0050-dispatch-atomic-admission-verdicts.md) | TDR | Atomic Dispatch Admission — The Verdict Decided Inside the Claim, Declared Queue Verdicts, No Dispatch Renewal, and Repository Exclusivity Untouched | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0051](TDR-0051-harness-terminate-operation.md) | TDR | Harness `terminate` Operation — Capability-Gated Process-Tree Termination with TERM→KILL Inside the Declared Grace and an Exact-Identity Reap | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0052](TDR-0052-in-process-bounded-restart-loop.md) | TDR | In-Process Bounded Restart Loop — Clean Exit Terminal, Stall-Only Restart, One Attempt Record per Terminal Dispatch, and the Delivered `lane.restart-budget` Bound | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0053](TDR-0053-total-derivation-ladder-and-corroboration.md) | TDR | Total Derivation Ladder and Arm-Aware Corroboration — Tracker-Done `merged` First, Artifact `partial`, and the Subsumed Exit-0-No-Artifact `failed` Arm | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0054](TDR-0054-dispatch-spawn-identity-title-and-prompt.md) | TDR | Dispatch Spawn Identity — the `pm` Agent Through the Binding Seam, a Deterministic `ticket-<REF>` Title, and the Lifecycle Prompt as Data | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0055](TDR-0055-phase-truth-registry-fold-mirror.md) | TDR | One Phase Truth Source — Ledger Fold Authority, Fold-Written Mirror, and Detected Divergence | Proposed | 2026-11-18 | Juliusz Ćwiąkalski |
| [TDR-0056](TDR-0056-loop-supervision-as-a-profile-of-the-coordinator-engine.md) | TDR | Loop Supervision as a Profile over the Coordinator Supervision Engine | Proposed | 2026-11-19 | Juliusz Ćwiąkalski |
| [TDR-0057](TDR-0057-durable-loop-stop-as-a-state-ledger-record.md) | TDR | The Durable Loop Stop Is a State-Ledger Record, Not a File | Proposed | 2026-11-19 | Juliusz Ćwiąkalski |
| [TDR-0058](TDR-0058-dispatch-session-output-artifacts-and-transcript-read-seam.md) | TDR | Dispatch Session-Output Artifacts and the Transcript Read Seam — A Bounded Per-Ref Sidecar Family and an Adapter-Owned Read Kept Outside the Closed Operation Set | Proposed | 2026-11-19 | Juliusz Ćwiąkalski |
| [TDR-0059](TDR-0059-budget-ceilings-park-before-spend-injected-spend-totals.md) | TDR | Budget Ceilings — A Pure Evaluator over an Injected Spend-Totals Port, Park on the Sliding Window, Terminal Refusal on the Ticket | Proposed | 2026-11-19 | Juliusz Ćwiąkalski |
| [TDR-0060](TDR-0060-provider-simulate-fixture-and-zero-write-simulation.md) | TDR | `provider simulate` — One Strict Fixture, the Real Pure Engine, and a Zero-Write Guarantee | Proposed | 2026-11-19 | Juliusz Ćwiąkalski |
| [TDR-0061](TDR-0061-legacy-provider-profile-and-hook-migration.md) | TDR | Legacy Provider Migration — A Bounded Declarative Reader, a Validated Proposal, and Typed Refusals | Proposed | 2026-11-19 | Juliusz Ćwiąkalski |
| [TDR-0062](TDR-0062-watch-observation-freshness-and-stale-condition.md) | TDR | Watch Observation Freshness — A Per-Target Bound, a Watch-Only `watch-stale` Condition, and Evidence-Bounded Parks | Proposed | 2026-11-19 | Juliusz Ćwiąkalski |
| [TDR-0063](TDR-0063-provider-family-mounting-27th-prompt-required.md) | TDR | Provider Family Mounting — The Twenty-Eighth and Last Prompt-Required Family, Appended After `loop` | Proposed | 2026-11-19 | Juliusz Ćwiąkalski |
| [TDR-0064](TDR-0064-provider-budget-work-item-ref-source.md) | TDR | Provider Budget Work-Item Ref — A Fact From the Local Delivery Context, Never a Flag, Never a Silent Clear | Proposed | 2026-11-19 | Juliusz Ćwiąkalski |
| [TDR-0071](TDR-0071-merge-change-branch-and-resolved-head-authority.md) | TDR | Change-Branch Resolution from the Change Record and the Delivery Request's Head as the Verified Head | Proposed | 2026-11-20 | Juliusz Ćwiąkalski |
| [TDR-0072](TDR-0072-required-check-authority-and-gate-membership.md) | TDR | Required-Check Authority and Gate Membership — The Shipped Default Enforces the Repository-Declared Expected Job Set on the Resolved Head | Proposed | 2026-11-20 | Juliusz Ćwiąkalski |
| [TDR-0073](TDR-0073-refusal-diagnostics-and-emitted-identity-totality.md) | TDR | Refusal Diagnostics and Emitted-Identity Totality — Named Causes, Three Additive Rows, Row-Level `retryable`, and a Runtime Family Declaration | Proposed | 2026-11-20 | Juliusz Ćwiąkalski |
| [TDR-0074](TDR-0074-project-groups-document-operator-local-overlay.md) | TDR | The Project-Groups Document Is an Operator-Local Overlay — The Ceremony Mirror's Cross-Checkout Target Set Is Declaration-Only | Proposed | 2026-11-21 | Juliusz Ćwiąkalski |
| [TDR-0075](TDR-0075-watch-stale-as-profile-eligibility-blocker.md) | TDR | A Stale Watch Observation Is a Profile-Eligibility Blocker — A Narrowed `watch-stale` Boundary at Zero Acquisition Cost | Proposed | 2026-11-22 | Juliusz Ćwiąkalski |
| [TDR-0076](TDR-0076-engine-ensure-push-first-remote-write.md) | TDR | The Engine-Side Ensure-Push Is the Dispatch Engine's First Remote-Write Act — One Bounded Fast-Forward Push of the Change Branch Before `pr-open` Derives | Proposed | 2026-11-23 | Juliusz Ćwiąkalski |
| [TDR-0077](TDR-0077-dispatch-owned-window-watch.md) | TDR | A Lane Is Watched by the Composition That Owns It: The Dispatch Run Path Supplies the Profile-Window Watch for the Lanes It Starts | Proposed | 2026-11-26 | Juliusz Ćwiąkalski |
| [TDR-0078](TDR-0078-lease-heartbeat-amends-tdr-0050.md) | TDR | A Dispatch Lane Keeps Its Repository Lease Live Through the Run and the Park: The Holding Invocation Renews at a Derived Cadence (TDR-0050 DC-3 Amended) | Proposed | 2026-11-26 | Juliusz Ćwiąkalski |
| [TDR-0079](TDR-0079-lane-push-amends-tdr-0076.md) | TDR | The Lane Pushes Its Own Last Evidence Commit: A Typed `push <ref>` at `pr_creation`, One Durable `dispatch.lane-push` Record, and the Engine's Ensure-Push as the Backstop (TDR-0076 Push Ownership Amended) | Proposed | 2026-11-27 | Juliusz Ćwiąkalski |
| [TDR-0080](TDR-0080-lane-lease-amends-tdr-0050-tdr-0078.md) | TDR | A Lease per Lane and a Sync Before the Pull Request: The `worktree` Scope Under `queue.leases:<repository>#<work item>`, a Per-Repository Cap and a Declared Budget Decided Inside the Claim, One Durable `dispatch.lane-sync` Record Bounding One Append-Only Merge, and a Separate Fetch Seam (TDR-0050 DC-1 to DC-3 and TDR-0078 Renewal Amended) | Proposed | 2026-11-28 | Juliusz Ćwiąkalski |
| [TDR-0081](TDR-0081-gate-battery-duration-and-affected-selection.md) | TDR | A Per-File Duration Report, a Declared Affected-File Selection, and a Report-Only Target: Repository Tooling, Bun's Timing File, Git Diff Plus a Declared Map With `--changed` Discovery, and No Duration Gate | Proposed | 2026-11-30 | Juliusz Ćwiąkalski |
| [TDR-0082](TDR-0082-seat-model-binding-amends-tdr-0040-c-2.md) | TDR | A Lane Binds Every Seat Through the Committed Harness Configuration: One Product Variable per Agent, a Record-Only Declared Spawn Environment, and the Store Pivot (TDR-0040 C-2 Superseded in Scope; TDR-0054 Unchanged) | Proposed | 2026-12-01 | Juliusz Ćwiąkalski |
| [TDR-0083](TDR-0083-release-gate-docs-only-boundary-by-changed-paths.md) | TDR | The Release Gate Classifies a Delivery by Its Changed Paths: An Exhaustive Documentation-Only Allowlist of Five Classes With Every Unlisted Path Requiring a Changeset, One Shared Classification Core, a Three-Way Pre-Check Whose `cannot-classify` Is Never a Pass, and the Changeset-Before-the-First-Gate-Run Rule | Proposed | 2026-12-02 | Juliusz Ćwiąkalski |
| [TDR-0084](TDR-0084-definitions-ownership-and-build-boundary.md) | TDR | The Lifecycle Owns the Installed Agent and Command Definitions and the Build Carries None: One Command Installs the Artifact and the OpenCode Definitions From the Running Build's Verified, Clean Checkout, the Shell Installer Seeds Only Before a Product Exists, and a Definitions Condition Is Reported Data (TDR-0048 C-8 and Its Agreement-Run Write Statements Amended; OQ-1 and OQ-4 Resolved) | Proposed | 2026-12-03 | Juliusz Ćwiąkalski |
| [TDR-0085](TDR-0085-gitlab-adapter-cli-first-provider-transport.md) | TDR | GitLab Adapter CLI-First Transport — One `ProviderTransport` over `glab api` with a Probe-Gated API Fallback | Proposed | 2026-12-04 | Juliusz Ćwiąkalski |
| [TDR-0086](TDR-0086-peak-window-day-scope-and-zone-civil-weekday.md) | TDR | Peak Windows Carry the Days They Govern, Tested on the Declared Zone's Civil Weekday; the All-Providers Eligibility Rule Is Pinned as Correct | Proposed | 2026-12-04 | Juliusz Ćwiąkalski |
| [TDR-0087](TDR-0087-legacy-provider-migration-amends-tdr-0061-c-3.md) | TDR | Legacy Provider Migration Isolates Each Source and Returns a Disclosed Partial Verdict: `--file` Selection, a 256 KiB Byte Cap, a Whole-Run Refusal When No Name Maps, and a Partial `--write` That Names Every Skip in Its Header (TDR-0061 C-3 Amended) | Proposed | 2026-12-05 | Juliusz Ćwiąkalski |
| [TDR-0088](TDR-0088-stall-ladder-resumed-iteration-amends-tdr-0051-tdr-0052.md) | TDR | A Resumed Iteration Enters the Stall Ladder Only After Its Run's Start Is Observed: The Short-Circuit Answers Only at the Observed Run End, the `state-unverified` and `max-restarts` Answers Append a Terminal Lane Record Only There, and the Order and the Restart Arm Are Unchanged (TDR-0051 and TDR-0052 Stall-Ladder Admission Amended) | Proposed | 2026-12-06 | Juliusz Ćwiąkalski |

Decisions TDR-0044 … TDR-0048 are the binding design of change GH-346; their owner
acceptance is that change's pull-request review, and their status moves from
`Proposed` there rather than in the delivery commits.

Decisions TDR-0049 … TDR-0054 are the binding design of change GH-347; their owner
acceptance is that change's pull-request review, and their status moves from
`Proposed` there rather than in the delivery commits.

Decisions ADR-0012, TDR-0055, and ODR-0005 are the binding design of change GH-349;
their owner acceptance is that change's pull-request review, and their status moves
from `Proposed` there rather than in the delivery commits.

Decision TDR-0058 (the dispatch session-output record) is the binding design of
change GH-354; its owner acceptance is that change's pull-request review, and its
status moves from `Proposed` there rather than in the delivery commits.

Decisions TDR-0056 and TDR-0057 are the binding design of change GH-348; their owner
acceptance is that change's pull-request review, and their status moves from
`Proposed` there rather than in the delivery commits.

Decisions ADR-0013, PDR-0006, and TDR-0059 … TDR-0064 are the binding design of
change GH-350; their owner acceptance is that change's pull-request review, and
their status moves from `Proposed` there rather than in the delivery commits.
ADR-0013 is the zone-aware peak-window record (renumbered from ADR-0012 when the
GH-349 merge brought upstream's provider-side landing ADR-0012). TDR-0057 … TDR-0064
were renumbered two places: 0057 … 0062 → 0058 … 0063 when the GH-348 merge brought
its own TDR-0057, then 0058 … 0063 → 0059 … 0064 when the GH-354 merge brought
TDR-0058; TDR-0063 mounts the provider family as the twenty-eighth and last
prompt-required member after GH-348's `loop` (twenty-seventh), and TDR-0064 fixes the
work-item ref the budget gate measures, so the GH-350 specification must carry all of
them before readiness re-review.

Decision TDR-0074 is the binding design of change GH-365's OQ-1; its owner acceptance
is that change's pull-request review, and its status moves from `Proposed` there
rather than in the delivery commits. The project-groups document
(`<repo>/<configDirectoryName>/projects.yaml`, `delivery.projects.groups.v1`) is an
operator-local, git-ignored overlay at its unchanged path and schema, and the ceremony
mirror's cross-checkout target set is declaration-only: it composes from the invoking
checkout's own document, an absent document is the declared empty target set, no
checkout reads another checkout's document, and no tracked template lands in this
change. The three current-truth pages that call the document project-committed are
reconciled in the documentation phase.

Decision TDR-0075 is the binding design of change GH-377's watch-staleness boundary;
its owner acceptance is that change's pull-request review, and its status moves from
`Proposed` there rather than in the delivery commits. It narrows TDR-0062 D2 for
profile selection only: a provider with a declared watch target whose supplied
observation is at or beyond `maxAgeSeconds` is unavailable to profile selection with
the existing watch-only `watch-stale` condition as the blocker, while chain
resolution, the watch read path, the park invariant, and every closed set stay as
delivered, and no fetch, credential read, retained snapshot, cache, timer, or state
write is added.

Decision TDR-0076 is the binding design of change GH-386's DEC-1 (the engine-side
ensure-push); its owner acceptance is that change's pull-request review, and its
status moves from `Proposed` there rather than in the delivery commits. It authorizes
the typed stack's first remote-write operation: at the `pr-open` derivation arm the
engine evaluates the verify-gates parity definition (local checkout head SHA vs the
open delivery request's head SHA, full-hex equality) and, when the local head is
ahead, performs one bounded fast-forward-only push of the change branch to the
push remote one bounded local configuration read resolves (the argv corrected and
the resolution added by GH-416; [TDR-0079](TDR-0079-lane-push-amends-tdr-0076.md)
amends this record's push ownership) — fixed argv, literal non-shell child,
60 000 ms injectable timeout, single attempt, no force variant — before the token
derives; a rejected,
failing, or still-unmet push is a typed non-`pr-open` failure through one new
failure-token-mapping row that retains the PR URL, parity evidence rides the bounded
`push:<verdict>` references and an additive optional envelope block, text mode stays
byte-identical, and session-side conventions, the closed vocabularies, and the shell
fallback's behavior are unchanged.

Decisions TDR-0077 and TDR-0078 are the binding design of change GH-413 (peak
pausing for a lane started by dispatch); their owner acceptance is that change's
pull-request review, and their status moves from `Proposed` there rather than in
the delivery commits. TDR-0077 supersedes, for lanes started by `dispatch`, the
statement that without a resident daemon there is no window watcher and no
mid-flight park: a lane is watched by the composition that owns it, the dispatch
run path watches the lane it started at every observation from its first session
to its terminal classification, and a composition that supplies no watch degrades
to the delivered iteration-start gating. It fixes the rule source (the nominated
profile's `peakWindows` branch, read from the nomination stored on the durable
lane record; provider-entry `peak` windows stay admission-only; only a profile
declaring `peakWindows` is pausable and the shipped defaults declare none), the
park end (the effective end of the first open window the delivered decision
returns; overlapping windows yield consecutive exactly-once episodes, never one
merged park), the single park per reference (DEC-23, occupancy with recovery:
the watch's already-parked rule is occupancy, any standing `peak-window` park
whatever its `until`; DEC-22: a resume or re-dispatch of a lane whose standing
park has not expired is a pre-session refusal under the new
`dispatch.resume-parked` row at exit 2 (`platform-provider`, transient,
retryable), naming the cause and `until` and writing nothing; that one row is
the owner-authorised exception to NG-6 and NFR-8, because the delivered window
refusal `provider.profile.unavailable` shares the exit but says that no profile
is eligible; an expired standing park is recovered through the delivered
mutating park pass, `recoverQueueParks`, before the first stop decision and
before the first session of a resume, so the pass only ever meets an expired
park or none; an unrecoverable park refuses the run before any session starts,
naming the stuck references, because a double park fails every park-reading
surface for good), the `lanes`
composition-fact read
(`peakEnforcement.mode` derives from the reading composition's own effective
configuration and the selected harness's terminate capability: `window-watch`
when automatic pausing is enabled and the harness declares `terminate`,
`iteration-start-gating` when pausing is disabled or the harness declares none,
so no watch is composed; the one intended change to a no-park payload;
`parkClaimed` stays record-derived), and the operator stop
(`dispatch stop <ref>` admits the `peak-window` cause only; another cause or a
missing `--until` is `input.value.rejected` at the grammar boundary, the missing
end carrying the delivered `until-required` reason; a lane is running only when
its newest record is `active`, carries a session identity, and has no open park
of any cause, so an already-parked lane is refused and never parked twice; the
command resolves the session identity and the tree root from the lane record,
sends no signal of its own, writes the park only after a confirmed terminate, and
reaches the owning invocation through the durable lane and park records; the
invocation withholds terminal classification for at least the applied grace plus
one observation cadence, because the terminate call awaits the whole grace, then
re-reads the park, a result-latency cost of about 50 s at the defaults on every
session end). A park before the first session is not part of either record: the
specification's DEC-14 is withdrawn, and a dispatch admitted inside an
already-open window is parked at its first observation, a declared residual of
one observation cadence plus the applied grace. TDR-0078 amends TDR-0050 DC-3
and its restatement in C-4 for the dispatch run path only: the admission claim
still never renews and its stale same-holder `renewed` arm is unchanged, and the
invocation that holds the lease renews it at most once per renewal cadence,
`min(lane.liveness-interval, queue.lease-ttl / 2)`, through the delivered
`renewed` operation, as a no-op unless the live lease's latest heartbeat is the
invocation's own last write and without passing the owner-hold gate. A no-op
renewal surfaces the bounded evidence `lease:not-owned` and extends nothing, and
an invocation that no longer holds the lease returns one classified result
instead of resuming as owner, so a second dispatch of a running lane is refused
`queue.single-flight` on every legal configuration of the two keys and the lease
is still live when a park ends, while a second dispatch during an un-expired
standing park is refused `dispatch.resume-parked` at exit 2 at resume admission,
not by the lease.

Decision TDR-0082 (renumbered from TDR-0081 when this change's merge of main-tools brought GH-424's TDR-0081, the gate-battery record, as ADR-0013 was renumbered at the GH-349 merge) is the binding design of change GH-422's DEC-11 (the successor record the specification requests before the delivery phase commits to the carrier); its owner acceptance is that change's pull-request review, and its status moves from Proposed there rather than in the delivery commits. It supersedes, by scoped supersession, two clauses of TDR-0040 C-2 and their restatements: No harness configuration document is authored and the declared environment allowlist is neither widened nor mutated. In their place it permits exactly one committed harness configuration, never one per spawn, carrying variable references only (no model literal, no legacy-prefixed name, no per-seat envName override naming a binding entry), and a record-only widening of the declared allowlist derived from the product's own binding set, never read from the parent environment, failing the spawn closed on absence. Every other clause of TDR-0040 stands: the one-seat-per-spawn cardinality (C-1), the no-fabrication rule (C-3), the delivered surfaces (C-5), the pre-session closed-identity discipline (C-6), and every prohibition on a per-spawn document, a second pre-session child process, and a harness store or configuration write at delivery time. TDR-0040's row title above predates this supersession and is not edited. TDR-0054 is unchanged and is recorded as unchanged. TDR-0040 itself is not edited: it stays Proposed with an empty superseded_by, in the register's scoped-supersession form (ODR-0004 DC-5, ODR-0007). The record states its durable residual plainly: a machine-wide or managed harness configuration can still outrank the repository's, so the binding is prevented in the normal case and detected in every case by the store pivot, which is why the pivot is a requirement of the decision and not a diagnostic.

Decision TDR-0083 is the binding design of change GH-423's DEC-1 (the documentation-only boundary) and DEC-6 (the record); its owner acceptance is that change's pull-request review, and its status moves from `Proposed` there rather than in the delivery commits. It records the durable release-policy contract the change delivers: the release gate classifies a delivery by its changed paths and never by the presence of a changeset; an exhaustive allowlist of five documentation-only classes (`doc/**`; the top-level `README.md`, `AGENTS.md` and `CLAUDE.md`; `.ai/memory/**`; `.changeset/**`; `packages/testkit/**`) exempts a path from a changeset, every unlisted path requires one, an unknown path is release-affecting, a deletion is classified at its deleted path and a rename contributes both endpoints; and the line is describes versus directs, with the default of changeset required as the safe direction because a false documentation-only pass ships unnoticed while a false requirement is one visible, reviewable correction. One shared classification core and one base anchor (the merge base of the configured base and `HEAD`) feed both the release suite and the fast changeset pre-check, whose three-way contract is 0 `satisfied`, 1 `missing-changeset` and 2 `cannot-classify`, in which `cannot-classify` is never a pass and the message is bounded and names the remedy; the pre-check validates presence only and leaves the changeset's shape to the suite. The pre-check runs ahead of the battery on two surfaces, the battery runner's pre-spawn seam and a step in the aggregate `check` chain, so a missing changeset spawns no test process and the battery's own verdict is unchanged; and the lifecycle surfaces a lane reads state that a delivery adds its changeset before its first gate run, the neutral runner agent not being a guidance home. The class table is a maintained contract: every new top-level repository area is placed on one side of the boundary, a forgotten placement requires a changeset rather than exempting silently, and `LICENSE`, `SECURITY.md`, `CONTRIBUTING.md` and `.gitignore` require one by default. The release suite keeps its moving-base, gate-time role under the testing rule's recorded tension (spec A-5), a lane that runs the test step outside both wired surfaces still reaches the slow failure, and a host with no reachable base cannot start the battery until it fetches. TDR-0081, the gate-battery record, is this record's neighbour and is not superseded; ADR-0009's release unit is not reopened; and the specification's DEC-1 stays the resolution the change is judged against, this record carrying the durable policy and its consequences.

Decision TDR-0084 is the binding design of change GH-415's DEC-11 (the ownership move), with DEC-12 (this record), DEC-1 (the verified, clean source), DEC-13 (the two-rung destination), DEC-8 (the removal and rollback boundary), DEC-9 (the shell installer's seed rule) and DEC-4 (reported data), and it resolves that specification's OQ-1 and OQ-4; its owner acceptance is that change's pull-request review, and its status moves from `Proposed` there rather than in the delivery commits. It records that the installed OpenCode agent and command definitions belong to the `install` family: `install` and its artifact-agreement run install the artifact and the definitions from one revision, the definitions source being the running artifact's checkout only when its current commit equals the running commit and both source directories are clean against `HEAD` (the recorded source checkout is tried only when the artifact's checkout does not resolve to a stable checkout; a resolved candidate that fails either condition is reported — `revision-mismatch` or `source-dirty`, the last naming the offending paths — and no later candidate is tried; when neither resolves, `unavailable`; nothing is written in any failing case, each of the two reads is issued at most once per run, and a build from a tree with uncommitted definition edits cannot install its definitions), the installed set recorded in the existing install record under one optional group that is advanced only on a complete set from a clean accepted source, and `install status` reporting one of five conditions with a named remedy as data and never as a new error identity or an exit-code change; that the build carries no definitions (no embedded asset, no build-time sidecar, no download), a boundary reopened only when a release channel exists and whose declared cost is an artifact that is checkout-independent for the binary and not for its prompts; and that `scripts/install.sh` declares `main-tools` as its single default branch, delegates only to an artifact whose build token's commit part is a prefix of the checkout's full commit, and seeds the definitions only where no managed install is detected by what is at the brand install path, seeding as delivered and reporting when the probe cannot resolve and seeding nothing behind foreign content, a seed kept for this change and revisited after one release. The destination takes exactly the shell scripts' two rungs on the lifecycle, the shell installer's seed and the shell uninstaller's removal, and `XDG_CONFIG_HOME` is not read. Definitions stay outside `install uninstall`'s removal matrix and the rollback slot; the shell uninstaller's by-name removal remains the only removal and is not durable on a managed host, because the next `install` re-creates the set. TDR-0048 is not edited and is not superseded: its C-8 definitions clause, its section 9 ownership row and the three statements that make the agreement run's writes exhaustive are amended for the definitions only, its record field table and dry-run plan are extended additively, and every other clause stands as the record's disposition table states it, its shell-installer retirement trigger not fired; TDR-0044 C-6 is reused as the seed gate's predicate and TDR-0045 C-1 is retained with its declared limit. The record's four 2026-12-03 revisions close an independent challenge's REWORK findings (three blocking, two declared consequences), its PASS_WITH_RISKS corrections, and the Definition-of-Ready gate's iteration-1 findings on the `source-dirty` remedy and the source order; the specification's remaining residue against the record is enumerated in the record for the spec writer.

Decision TDR-0085 is the binding design of change GH-337's DEC-2 (exactly one record for the CLI-first transport); its owner acceptance is that change's pull-request review, and its status moves from `Proposed` there rather than in the delivery commits. It records the GitLab code-host adapter as CLI-first through one bounded `ProviderTransport` over `glab api`, selected once at composition by a probe with the delivered three adapter-local refusal codes and the native-`fetch` transport as the declared fallback, with no per-request failover, an isolated child environment built from injected data (`GLAB_CONFIG_DIR`, `GITLAB_HOST`, `GITLAB_TOKEN`, and the binary's usage-event hook disabled with `GLAB_SEND_TELEMETRY=false`; `HOME` never forwarded), status recovery from the first `--include` status block, and the three GitLab-specific mapping rules the vendor's own surface forces (an API-root-relative endpoint, a declared host with a placeholder-free path, and the token variable carried together with its host). It adds no confinement entry and no secret-read entry, and it states the one outstanding obligation it does not discharge: ADR-0005's editorial pointer for `packages/adapters/src/gitlab/` is owed by a later act because this change's record set is one new record and its index row.

Decision TDR-0086 is the binding design of change GH-382's DEC-1 to DEC-6, which pin the day scope of a declared peak window, the calendar its day test reads, and the profile-eligibility rule the owner ordered decided on the ticket; its owner acceptance is that change's pull-request review, and its status moves from `Proposed` there rather than in the delivery commits. It records that a window declares its days as an optional `days` list over the closed tokens `mon..sun`, absent meaning every day, so every existing configuration keeps its delivered daily behaviour while the committed policy can state the owner directive "no model delivery on weekdays 06:00–10:00Z, weekends not restricted"; that a present list must be non-empty and repetition-free, with every violation a field-named refusal under the delivered config-invalid identity rather than a silently empty window; that the day test reads the declared zone's civil weekday, derived as arithmetic over the injected zone offset with no `Intl`, clock or host zone data; that the governing day set rides the `peak-window` park's evidence beside the declared zone so a park read explains itself; and that the day dimension lands on both declared window shapes — the provider-entry `peak` that gates admission and chain resolution, and the per-profile `peakWindows` that drives lane pausing under TDR-0077 — because a daily profile window would still pause a weekend lane and contradict the directive on the more expensive surface. It also pins the eligibility rule unchanged: a profile is eligible if and only if every provider it declares is available, because the delivered seat re-check consumes recorded unavailability only, so the owner's named relaxations would let a seat bound to a peak-parked provider run inside that provider's window; the operational remedy for a rail that must stay available inside a declared window is the already-delivered provider-narrowed profile in the preference chain, and the revisit trigger is the extension of seat substitution to declared peak conditions. It adds no error identity, no park cause, no event code, no exit-code change and no identifier coined with "project", and it corrects the committed deepseek start to the directive's 06:00Z bound in the same change.

Decision TDR-0087 is the record change GH-375 (milestone story M4-S17) requires before its specification cites a narrowing of a delivered record; its owner acceptance is that change's pull-request review, and its status moves from `Proposed` there rather than in the delivery commits. It supersedes, by scoped supersession, TDR-0061 C-3 and its restatements: a legacy source outside the assignment-only grammar is skipped with a closed reason and its location instead of ending the run. The verdict is three-way: a clean run (at least one source admitted, none skipped, at least one name mapped) exits 0; a partial run (at least one admitted and at least one skipped) returns the validated proposal and a report naming every mapped and every skipped source as data at exit 1 through the delivered data-dependent exit projection; and a run with a non-empty selected set and no mappable name, whether no source is admitted, every admitted source's names are all `unmapped`, or every named `--file` target is absent, refuses the whole run as `provider.migrate.refused` with the one new closed reason `no-mappable-source`, naming every skipped source and, when sources were admitted, every admitted source and every unmapped name (names only, never a value, none truncated), and writing nothing, so TDR-0061 D3's by-name disclosure is preserved and not narrowed; `no-source` fires whole-run only for an empty selected set. `--file` selects profile files by bare `.sh` basename, sorted and deduplicated, under the declared or the derived profiles directory, while the hook stays governed by `--hook`; the declared byte cap rises from 65536 to 262144 so the installed reference-host hook (75,217 bytes, 1,672 lines) is refused for its construct and not for size; the line and source caps, the static grammar, the name-first credential firewall and create-only `--write` stand. Every other clause of TDR-0061 stands. TDR-0061 itself is not edited: it stays `Proposed` with an empty `superseded_by`, in the register's scoped-supersession form (ODR-0004 DC-5, ODR-0007), and it has no row in the binding register. The record states its accepted risks plainly: a run whose admitted names are all `unmapped` was a delivered exit 0 and is now that total refusal; a partial `--write` writes the mapped proposal with a header naming every skipped source and its reason at exit 1, an accepted relaxation of the predecessor's fail-closed posture whose only guards are that header, exit 1, create-only and the operator guide; and a name declared statically in an admitted source and dynamically in a skipped one is mapped from the admitted one, the skip disclosure being the only guard. It weighs retiring or freezing the command in favour of the conversion guide alone and rejects it, together with the boundary of no grammar extension, as part of the decision the human accepts at the pull-request review and not as a question the PM closes. An independent decision-critic challenge of its first draft returned REWORK with four findings, and the record's 2026-12-05 revision addresses them. Its durable limit is stated plainly: measured with the delivered parser, every profile file and the hook in the reference host's legacy directory is outside the grammar at file granularity, so the verdict there is the total refusal naming nine skipped sources; the record makes that refusal complete, per source and honest about each reason, and it does not make a dynamic profile mappable.

Decision ODR-0008 is the binding design of change GH-436's DEC-11, DEC-19 and DEC-20; its owner acceptance is that change's pull-request review, and its status moves from `Proposed` there rather than in the delivery commits. It retires the `phase` command family (`phase list`, `phase complete` and `phase reopen`) rather than aliasing it: `workflow status` replaces `phase list`, `workflow reopen` replaces `phase reopen` and accepts an `RFIND-<nn>` or a `VFACT-<nn>` reason, a completion is recorded by the tool when its guard passes rather than by an agent-typed `phase complete`, and neither a `workflow complete` verb nor a `phase` alias is added. The prompt-required set becomes thirty-nine names with `review` last. The record supersedes ODR-0003's v1 lock for the `phase` name only, by scoped supersession (the ODR-0004 DC-5 and ODR-0007 pattern), and leaves ODR-0003's one-meaning-per-name, near-synonym, family grouping, domain-noun, guessability and prospective-freeze rules in force for every other name; ODR-0003 is not edited and its status does not flip. History is frozen and never rewritten (a historical change folder, a superseded changeset, a delivered decision record and a milestone snapshot pack, which includes the M1 `phase` page and man page), while a definition, a live guide, a current-truth page, a reference page, a registry row, a pending changeset and code are live and are updated in GH-436, with the M6 `workflow` page as the live reference page.
Decision TDR-0088 is the record change GH-426 (milestone story M4-S54) requires before its specification narrows the stall ladder's admission on a resumed iteration; its owner acceptance is that change's pull-request review, and its status moves from `Proposed` there rather than in the delivery commits. It amends, by scoped supersession, TDR-0051 DC-4's short-circuit rule and TDR-0052 DC-4's ladder statement and their restatements: on a resumed iteration the ladder is admitted only once the resumed run's start is observed and while its end is not yet observed, a run already ended at the ladder's entry taking the completed-session path, and its three short-circuit answers are returned only at an observed end, with the order, the verdict set and the below-bound restart arm unchanged. The end is a published one: a terminate act may cause a run's end and never publishes one, so after any act the invocation re-reads the run columns once and routes by the end's own outcome — an `interrupted` end to the ladder, a `succeeded` or `failed` end to the completed-session path, and no end to the act's own `state-unverified` answer with no terminal record — while the lease condition and the truth read are re-taken at the evaluation instant and the bound is anchored at the ladder's entry behind the delivered park hand-off withhold, 80 000 ms on a capable composition and 30 000 ms where no act is available, with that withhold's own 60 000 ms excluded. Every other clause of both records stands, neither is edited, and both stay `Proposed`; the park recovery path's own returns are outside the amendment and are declared with their consequence.
