---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/decisions/00-register.md
ados_distribution: project-generated
id: DECISION-REGISTER
status: Current
created: 2026-10-31
last_updated: 2026-12-12
owners: ["Juliusz Ćwiąkalski"]
service: delivery-os decision substrate
links:
  related_changes: ["GH-186", "GH-233", "GH-239", "GH-266", "GH-408", "GH-422", "GH-423", "GH-436", "GH-488", "GH-489"]
  decisions: ["ADR-0003", "ADR-0005", "ADR-0007", "ADR-0008", "ADR-0009", "ODR-0002", "ODR-0003", "ODR-0007", "ODR-0008", "TDR-0003", "TDR-0004", "TDR-0015", "TDR-0074", "TDR-0082", "TDR-0083", "TDR-0090"]
summary: "A binding projection that maps each foundational topic to the record(s) and anchor(s) that decide it. It carries no decision text."
---

# Foundational Decision Binding Register

> **Role of this document:** a projection, not a decision record. It tells a reader **which record decides a topic** and **where to read it**. It does not restate a decision, carry argument, or replace a record.

## Bindings

| Topic | Binding record(s) | Anchor(s) | Status | Binding note |
|---|---|---|---|---|
| Layout / monorepo structure | [ADR-0003](ADR-0003-oss-monorepo-structure.md) | `DEC-1`, `DEC-2`, `DEC-7` | Accepted | Root `packages/` six-package layout, tier/dependency rules, and coexistence with the legacy layout. |
| Config precedence | [ADR-0003](ADR-0003-oss-monorepo-structure.md) + [TDR-0003](TDR-0003-config-parser-schema-and-acquisition.md) | `DEC-4`; TDR-0003 §Decision | Accepted (ADR-0003); Proposed (TDR-0003) | Layered configuration levels and precedence; parser/schema/acquisition mechanics. |
| Provider adapter contract | [ADR-0003](ADR-0003-oss-monorepo-structure.md) + [ADR-0005](ADR-0005-runtime-confinement-provider-client-subpaths.md) + [ADR-0007](ADR-0007-provider-engine-v1-placement-fail-loud-parks-cost-policy.md) | `DEC-6`; ADR-0005 §Decision; ADR-0007 `DC-1`…`DC-5` | Accepted (ADR-0003); Proposed (ADR-0005, ADR-0007) | Provider-agnostic primitive ports; runtime-API confinement for provider client subpaths; provider-engine placement, fail-loud semantics, parks, and cost policy. |
| Harness adapter contract | [ADR-0008](ADR-0008-harness-adapter-contract.md) + [TDR-0042](TDR-0042-opencode-integration-mode.md) + [TDR-0043](TDR-0043-opencode-harness-adapter-contract.md) | §Decision (`DC-1`…`DC-5`); TDR-0042 §Decision; TDR-0043 §Decision | Accepted (ADR-0008); Proposed (TDR-0042, TDR-0043) | Harness provider domain, session lifecycle, generated plugin surface, closeout telemetry, configuration dispatch; the opencode integration mode and the version-window/mode/propagation-reference/observed-store adapter contract extend it additively. |
| State schema | [ADR-0003](ADR-0003-oss-monorepo-structure.md) + [TDR-0004](TDR-0004-state-storage-engine.md) + [TDR-0090](TDR-0090-resident-state-service-architecture.md) (scoped successor) | `DEC-5`; TDR-0004 §Decision; TDR-0090 `D3`, `D4`, `D13` | Accepted (ADR-0003); Proposed (TDR-0004, TDR-0090) | Local-first JSONL plus SQLite indexes; the state storage engine. TDR-0090 supersedes TDR-0004 §3's fence-per-append writer serialization by scoped supersession for the resident path: one resident writer per repository state root over a per-shard WAL with snapshots and in-memory views as rebuildable projections, the O(1) file path preserved as the complete offline writer, and every delivered record kind assigned one durability class. The delivered record body, checksum, disposable index policy, atomic replace and permissions stand; TDR-0004 is not fully superseded. The GH-489 implementation's two narrower shapes — the six-field WAL frame with the in-memory chain instead of a stored previous-frame link and WAL rotation, and the sidecar migration marker instead of a `state.migration` record — are recorded in the record's `Erratum (GH-489)` and amend no constraint or policy. |
| Release model | [ADR-0003](ADR-0003-oss-monorepo-structure.md) + [ADR-0009](ADR-0009-release-model-v1.md) | `DEC-3` (versioning and release bullets); ADR-0009 §Decision | Accepted (ADR-0003); Proposed (ADR-0009) | The lockstep release direction and its v1 lock; M4-S2 elaborates automation. |
| Documentation-only boundary (changeset requirement) | [TDR-0083](TDR-0083-release-gate-docs-only-boundary-by-changed-paths.md) | `C-1`, `C-2`; TDR-0083 §Decision `DC-1`…`DC-6` | Proposed | Which deliveries require a changeset: the exhaustive documentation-only allowlist with a default of changeset required, the one shared classification core and base anchor behind the release suite and the pre-check, the pre-check's three-way verdict in which `cannot-classify` is never a pass, and the changeset-before-the-first-gate-run rule. TDR-0081 (the gate battery) is a neighbour and is not superseded. |
| ID prefix scheme | [ODR-0002](ODR-0002-id-prefix-scheme-and-project-catalog.md) + [id-prefix-catalog.md](../planning/concepts/id-prefix-catalog.md) | ODR-0002 §Decision; catalog §ADOS base registry and §Customization model | Proposed | Adopted base registry and project catalog (per-type decision ranges, `MET-` + `INS-` allocator; DC-6 v1.3). |
| Command naming convention | [ODR-0007](ODR-0007-mechanical-rename-product-vocabulary.md) (successor for the renamed families) + [ODR-0008](ODR-0008-supersede-the-phase-family-with-workflow.md) (successor for the `phase` name) + [ODR-0003](ODR-0003-cli-command-naming-v1-lock.md) (rules and freeze retained for every other name) + [cli-command-registry.md](../planning/oss-tooling/cli-command-registry.md) | ODR-0007 `DC-1`…`DC-10` and §Scoped Supersession; ODR-0008 §Decision `DC-1`…`DC-5` and §Scoped Supersession; ODR-0003 §Decision (retained clauses); registry §Naming audit | Proposed | The v1 lock as renamed by GH-408 and as retired by GH-436: `products` and `clones` are the live family names, `projects` and `repos` are permanent byte-compatible aliases (error payloads included), and ODR-0003's one-meaning-per-name rule for live names and record-plus-code freeze remain in force. ODR-0007 supersedes ODR-0003's application to those two names and ODR-0004 DC-1, DC-2, DC-3 and DC-5 (with C-2 through C-5) by scoped supersession; it also supersedes TDR-0074 C-1's path/schema clause and **discharges ODR-0004 revisit triggers 1 and 4** (the `--flat` alias becomes permanent; the group surface is renamed `products`). ODR-0008 supersedes ODR-0003's application to the `phase` name only, by scoped supersession, for the `phase` to `workflow` retirement, while ODR-0003 retains its rules for every other name. None of the records is fully superseded: TDR-0074 is partially superseded on C-1 only, and ODR-0003 is partially superseded for the `projects`, `repos` and `phase` names. |
| Dispatch handover gate | [TDR-0015](TDR-0015-dispatch-handover-gate-operational-semantics.md) | §Decision `1`…`7` | Proposed | Class exposure versus clean success, evidence class, incident-exclusive window, UTC floor, family-wise comparison, repository identity, and reversible per-repository authority. |
| Seat binding | [TDR-0082](TDR-0082-seat-model-binding-amends-tdr-0040-c-2.md) + [TDR-0040](TDR-0040-harness-seat-spawn-cardinality-and-seat-resolution.md) (clauses retained) | TDR-0082 §Decision `DC-1`…`DC-11` and §Scoped Supersession; TDR-0040 §Decision (retained clauses) | Proposed | The committed per-agent binding block and the record-only declared entries, the three-source roster and narrowed binding seat resolution, the admission refusal, the store pivot and its record kind, and the invariant. TDR-0082 supersedes TDR-0040 C-2's two clauses by scoped supersession; TDR-0040 remains the authority for the one-seat-per-spawn cardinality, the no-fabrication rule, the delivered surfaces, the pre-session closed-identity discipline, and every prohibition on a per-spawn document, a second pre-session child, and a delivery-time harness write. |
| Credential provisioning and source vocabulary | [ADR-0014](ADR-0014-credential-strategies-store-ownership.md) | §Decision (`DC-1`…`DC-10`); `C-1`…`C-10` | Proposed | The closed four-style source vocabulary, the shipped closed command allowlist with its CI tripwire, store-ownership resolution over the four injected construction-input seams, the OAuth refusal, and the one-shot composition's synchronous memoized resolution. |

## Status and acceptance

- Record statuses mirror the linked records. [ADR-0003](ADR-0003-oss-monorepo-structure.md) and [ADR-0008](ADR-0008-harness-adapter-contract.md) are `Accepted`; [ADR-0005](ADR-0005-runtime-confinement-provider-client-subpaths.md), [ADR-0007](ADR-0007-provider-engine-v1-placement-fail-loud-parks-cost-policy.md), [TDR-0003](TDR-0003-config-parser-schema-and-acquisition.md), [TDR-0004](TDR-0004-state-storage-engine.md), [ADR-0009](ADR-0009-release-model-v1.md), [ODR-0002](ODR-0002-id-prefix-scheme-and-project-catalog.md), [ODR-0003](ODR-0003-cli-command-naming-v1-lock.md), [TDR-0015](TDR-0015-dispatch-handover-gate-operational-semantics.md), [ADR-0014](ADR-0014-credential-strategies-store-ownership.md), [TDR-0082](TDR-0082-seat-model-binding-amends-tdr-0040-c-2.md), [TDR-0083](TDR-0083-release-gate-docs-only-boundary-by-changed-paths.md), and [TDR-0090](TDR-0090-resident-state-service-architecture.md) are `Proposed`.
- [ADR-0008](ADR-0008-harness-adapter-contract.md) was ratified via the M0-S17 delivery: GH-186's PR #207 was merged to `main-tools` by the owner on 2026-10-31; the ratification evidence is recorded in the record's Acceptance section, and the status flip is routed from the GH-233 DoR gate. Owner acceptance of the other three GH-186 records (ADR-0009, ODR-0002, ODR-0003) is **pending**. Merge does not auto-accept a record.

## Update rule

When a binding record is superseded, replace its row entry with the successor record and anchor. The register never renumbers a record, never restates a decision, and never becomes a second decision store. A topic row is added only when a new foundational topic needs a binding.

## References

- [Decision Records Index](00-index.md) — the record inventory.
- [Decision Records](README.md) — directory overview.
- [Decision-Making Guide](../guides/decision-making.md) — process and rigor.
- [Decision Records Management Guide](../guides/decision-records-management.md) — record-artifact standard.
