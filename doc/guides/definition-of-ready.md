---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/guides/definition-of-ready.md
ados_distribution: redistributable
id: GUIDE-DEFINITION-OF-READY
status: Draft
created: 2026-06-28
owners: ["engineering"]
summary: "Human-readable mirror of the Definition of Ready gate (dor_check) that runs before delivery."
links:
  related_changes: ["GH-226", "GH-418", "GH-435", "GH-437", "GH-438"]
---

# Definition of Ready (DoR)

> **The authoritative Definition of Ready lives in the `@readiness-reviewer` agent prompt (`.opencode/agents/readiness-reviewer.md`). This guide is a human-readable mirror; where they differ, the prompt wins.** Enforcement detail (facet rubrics, verdict record schema, severity taxonomy) is not duplicated here — see the prompt.

The Definition of Ready is a **pre-delivery gate** (`dor_check`, phase 5 of the [change lifecycle](change-lifecycle.md)) for a `flagged` or `phased` change. Before any code is written, `@pm` delegates to `@readiness-reviewer`, which reproduces the ticket's reported behavior and facts, then adversarially critiques the change's **contract against the source ticket** — or, for a change on the earlier shape, its specification, test plan and plan together — and emits a `READY` or `NOT_READY` verdict. Its goal is to catch gaps, contradictions, and unstated assumptions early — when they are cheap to fix — rather than discovering them during delivery or review.

A `light` change — no active flag, fewer than three phases, no decision needing a record — runs no pre-code reading. Its coder is its first reader: `context bundle <ref> --for coder` carries the ticket and the card, and the bundle refuses a card that leaves a ticket check without an obligation, so the missing artifact is named at the cheapest moment it can be. `/check-readiness` is not invoked for a light change ([Change Shape](change-lifecycle.md#change-shape)).

## When it runs

| Aspect | Value |
|--------|-------|
| Phase | 5. `dor_check` |
| Applies to | A `flagged` or `phased` change; a `light` change has no pre-code reading |
| Owner | `@pm` delegates to `@readiness-reviewer` |
| Command | `/check-readiness <ref>` |
| Inputs | source ticket + `chg-<ref>-contract.yaml` (rendered with `contract show <ref>`) + `chg-<ref>-pm-notes.yaml` + **existing system spec (`doc/spec/**`) and system/quality docs** (source code may be read to verify code-area coverage). A change on the earlier shape supplies `chg-<ref>-spec.md`, `chg-<ref>-test-plan.md` and `chg-<ref>-plan.yaml` instead. |
| Precondition | `lint change <ref>` and `preflight <ref>` exit `0`: the mechanical half of readiness is the tool's verdict, and the gate spends its rounds on judgement. Preflight runs the shared obligation guard (observable, predicate, method, notProven, expectedOnBase, requiredForMerge and the method-matching test or command slot for every proof obligation) and, on a `security` or `data` change, refuses a late acceptance-author phase naming the offending coder phase. The reader reproduces the ticket's reported behavior and facts with the read-only commands the command policy admits, and records what it could not reproduce as a gap |
| Output | `READY` or `NOT_READY` + a persisted readiness-review record under `<change_folder>/readiness-review/` |

## DoR facets

`@readiness-reviewer` evaluates all facets together, prioritizing cross-artifact contradictions and missing AC coverage over style nits:

- **spec_completeness** — The contract's `goal` and `criteria` address every ticket requirement; no gaps. (On the earlier shape: the specification.)
- **ac_quality** — The `AC-` criteria are clear, testable, and non-overlapping.
- **plan_coverage** — The `work` section covers all requirements and criteria with phased steps and declared scope.
- **test_traceability** — Every `AC-` has a `PROOF-`, and every obligation passes the shared guard: it names its `observable`, `predicate`, `method` (`test`, `command` or `manual`), `notProven`, `expectedOnBase` and `requiredForMerge`, with a method-matching test or command slot and optional command `mirrors`. The stored proof carries the obligation only; recorded statuses, legs, watchlists, waivers and evidence stay outside the contract. When `security` or `data` is active, `work` declares an acceptance-author phase with `executor: acceptance-author` ahead of every coder phase in phase-array order, `PH-<nn>` id order and transitive `dependsOn` order, and declares its acceptance test path; the acceptance author writes the tests first there and any other identity writing or committing that declared path is refused. (On the earlier shape: the test plan's matrix.)
- **cross_artifact_consistency** — The ticket, `goal`, `criteria`, `proofs` and `work` agree; a change on the earlier shape is checked ticket → spec → test plan → plan. This is the highest-value facet.
- **decision_capture** — Decisions are captured in the right place: change-scoped in the contract's `decisions`, system-wide or precedent-setting in `doc/decisions/**`.
- **system_spec_consistency** — The contract is consistent with the **existing** system spec (`doc/spec/**`) and system/quality docs; no contradiction with current behaviour or contracts.
- **plan_doc_update_coverage** — `goal.docs` names the current-truth documents the change reconciles, or is `none` where the rule allows it.
- **plan_code_area_coverage** — The `work` section lists the affected paths per phase.
- **dod_defined** — The contract's criteria and proofs define a clear, testable Definition of Done; no delivery without it.

> A change cannot enter delivery without a clear, testable Definition of Done defined in its contract (`dod_defined`). The DoR gate verifies the DoD exists; see [Definition of Done](definition-of-done.md).

> **Feature spec coverage is advisory, not a DoR facet.** Spec coverage is tracked at intake (`@pm` clarify_scope records whether touched feature areas have a `doc/spec/features/feature-<slug>.md`) and **reported** post-delivery by `@doc-syncer` (`spec_coverage_gaps` in phase 7, `system_spec_update`). It is **deliberately not** a hard DoR facet here — making it a hard pre-delivery gate (`spec_coverage`) is a deferred option (see change spec GH-78 §7.3, OQ-1) that would require a `@decision-advisor` decision.

## Gate verdict

The verdict is `READY` when **no facet carries a `material` finding and no pause flag exists** (a facet with only `useful` or `cosmetic` findings reports `PASS`); otherwise `NOT_READY`. Each `NOT_READY` carries a facet summary (PASS/FAIL per facet) plus findings. Each finding records: materiality (`material|useful|cosmetic`), severity (`critical|major|minor|nit`), the artifact + section/location, the gap with establishing evidence, the **suggested remediation target phase** (one of `specification | test_planning | delivery_planning` — never `delivery`), and a concise fix. The full verdict-record schema lives in the `@readiness-reviewer` prompt.

## Override discipline (hard gate)

DoR is a **hard gate by default**: delivery is blocked unless the verdict is `READY`.

- The only bypass is an **explicit, recorded override** for a **genuinely trivial** change.
- Required override record (in `chg-<workItemRef>-pm-notes.yaml`): `workItemRef`, triviality rationale, human approver, date.
- **Genuinely trivial** means no behavioral/spec impact and no cross-artifact consistency risk — e.g. docs typo, comment-only edit, or dependency bump with no contract change.
- Override is **not** available for changes that add or alter behavior, touch contracts, or modify the delivery workflow itself.
- **No silent or unconditional skip path exists.** A missing override means the gate applies in full.

## Decision routing

Decisions surfaced at the gate are classified and routed:

- **change** — recorded in change docs (`pm-notes` and/or spec).
- **system / precedent-setting** — proposed as a decision record under `doc/decisions/**`; `@pm` delegates authoring to `@decision-advisor`.
- **needs_human_input** — `Pause Required: yes`; the workflow STOPs and waits for a human.

## Reopening

On `NOT_READY`, `@pm` reopens the relevant **artifact-creation** phase — `specification` (goal, criteria, facts, decisions), `test_planning` (proofs) or `delivery_planning` (work) — and re-delegates to `@contract-author`, which corrects the contract through `contract revise`, then re-runs the gate. DoR findings **never reopen `delivery`**.

A further reading round is earned: it runs only after a round that carried a material finding, and the reader requests the answer with `review rounds allowed <ref> --reader pre-code-reader --round <n>` before it starts. The ceilings are 2 rounds for the pre-code reader on an ordinary change and 3 on a large one, and a raise is recorded with `--allow --reason <text>`. When the tool refuses another round, escalate to the human rather than looping.

## DoR / DoD pairing

The lifecycle has two gated acceptance checks that mirror each other, bracketing delivery:

| Gate | Phase | Agent | Command | Authority |
|------|-------|-------|---------|-----------|
| **Definition of Ready** (before code) | `dor_check` | `@readiness-reviewer` | `/check-readiness` | this guide (mirror); `.opencode/agents/readiness-reviewer.md` is authoritative |
| **Definition of Done** (after code) | `dod_check` | `@reviewer` (review) → `@pm` (final check) | `/review` | [definition-of-done.md](definition-of-done.md) (mirror); `.ai/agent/code-review-instructions.md` extends it repository-locally |

DoR critiques **the contract vs the ticket** before implementation; DoD verifies **implementation vs the contract** after implementation. Together they make the workflow deterministic: gaps are caught at the cheapest moment.

## Related

- [Change Lifecycle](change-lifecycle.md) — full 11-phase workflow; `dor_check` is phase 5.
- [Definition of Done](definition-of-done.md) — the mirror gate that runs after implementation; `dod_defined` is one of the DoR facets.
- [Verify Gates](../spec/features/feature-verify-gates.md) — the guarded obligation proof model, the acceptance-author boundary and the recorded obligation evidence the definition of done reads.
- [Agents & Commands Guide](opencode-agents-and-commands-guide.md) — manual `/check-readiness` placement.
- `.opencode/agents/readiness-reviewer.md` — **authoritative** DoR prompt (facet rubrics, verdict schema, override rules, decision routing).
