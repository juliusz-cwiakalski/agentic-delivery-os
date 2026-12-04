---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main/doc/spec/features/feature-document-templates.md

id: SPEC-DOCUMENT-TEMPLATES
status: Current
created: 2026-03-10
last_updated: 2026-12-04
owners: [Juliusz Ćwiąkalski]
service: delivery-os
links:
  related_changes: ["GH-435", "GH-32", "GH-52", "GH-133", "GH-226", "GH-301", "GH-302", "GH-313"]
  guides:
    - "doc/documentation-handbook.md"
    - "doc/guides/onboarding-existing-project.md"
summary: "Core ADOS templates, memory bootstrap templates installed at bootstrap Phase 5, plus optional profile-aware business/product strategy templates and YAML register templates in doc/templates/, all readable by agents at runtime with graceful fallback to embedded defaults."
---

# Feature: Document Templates

## Overview

ADOS maintains templates in `doc/templates/` that serve as the structural source of truth for core delivery artifacts, the memory bootstrap templates installed at bootstrap Phase 5, and optional profile-aware business/product strategy artifacts. Agents read templates at runtime to guide document structure; if a template is absent, agents fall back gracefully to embedded defaults. Humans use the same templates for manual authoring.

## Business Context

### Problem Statement

- **Problem:** Agent prompts embed document structure inline, creating drift risk between what agents produce and what the Documentation Handbook prescribes. No canonical templates exist for humans to reference.
- **Affected Users:** AI agents (`@contract-author`, `@acceptance-author`, `@doc-syncer`) and human contributors authoring ADOS documents; a change on the earlier shape still reads the three legacy change templates.
- **Business Impact:** Without templates, structural inconsistency accumulates across documents, and the Documentation Handbook's template references (section 17) point to non-existent files.

### Goals & Success Metrics

- **Primary Goal:** Single source of structural truth for all core ADOS document types, readable by both agents and humans.
- **KPIs:** Core templates remain complete, required GH-52 business templates exist, YAML register templates parse as YAML, and inventories stay synchronized across handbook/README/spec.

## User Experience & Functionality

### Core ADOS Templates

| Template | Purpose | Agent Consumer |
|----------|---------|---------------|
| `change-spec-template.md` | Earlier-shape change specification structure, including the `change.milestone` front-matter field | A change on the earlier shape; the current contract is written through the `contract` family, not from a template |
| `implementation-plan-template.md` | Earlier-shape implementation plan structure | A change on the earlier shape |
| `test-plan-template.md` | Earlier-shape test plan structure | A change on the earlier shape |
| `feature-spec-template.md` | Feature specification for `doc/spec/features/` | `@doc-syncer` |
| `decision-record-template.md` | Decision record (all types: ADR/PDR/TDR/BDR/ODR) — type-selection helper, clean front matter, tiered-default section applicability, recommendation/decision split, evidence pack, worked R1/R2/R3 examples | `@decision-advisor` |
| `test-spec-template.md` | Test specification for `doc/quality/test-specs/` | `@doc-syncer` |
| `north-star-template.md` | Product north star document for `doc/overview/01-north-star.md` | `@bootstrapper` |

### The milestone field and its carriers

The contract header carries `milestone`: required when the tracker ticket carries one, the tracker milestone title verbatim (`M<n>: <outcome phrase>`), equal to the `milestone` value in `chg-<workItemRef>-pm-notes.yaml`, and the literal `none` only under the existing exemption when the ticket carries none ([Change Contract](feature-contract.md)). A change on the earlier shape carries the same value as the `change.milestone` front-matter field of its change specification, whose template still declares it. Its value is the tracker milestone title verbatim (`M<n>: <outcome phrase>`), equal to the `milestone` value in `chg-<workItemRef>-pm-notes.yaml`, so the spec, the pm-notes record, and the tracker can be compared without translation. The literal `none` is permitted only where the product's tracker instructions declare that the product's tracker has no milestone construct; it is never a per-change convenience.

Only the change specification (on the earlier shape) and the contract header carry the value; the earlier-shape plan and test-plan templates inherit the change's identity through `links.change_spec`; a feature specification spans milestones; the engineering roadmap is itself the milestone register, so a milestone field on it would be circular; and a decision record is not milestone-scoped. The operating rule behind the field is documented in [Milestone Governance](feature-milestone-governance.md).

### Meeting Notes Template

| Template | Purpose | Scope |
|----------|---------|-------|
| `meeting-notes-template.md` | Combined agenda + summary with research-informed sections (ideas, parked items, open questions, notes worth keeping) and transcript storage | Repo-scoped (`doc/meetings/`) or business (`doc/business/meetings/`) |

### Documentation Profile Contract Template

| Template | Purpose | Scope |
|----------|---------|-------|
| `documentation-profile-template.md` | Repository docs profile contract | Profile configuration |

Repositories may use this template to make the documentation profile explicit whether business docs are enabled or disabled.

### Memory Bootstrap Templates

| Template | Purpose | Consumer |
|----------|---------|----------|
| `memory-index-template.md` | Memory index entry point — instantiated as `.ai/memory/README.md` (≤200 lines) | `@bootstrapper` |
| `memory-agent-entrypoint-template.md` | Per-agent entry point — instantiated as `.ai/memory/agents/<agent>/README.md`, one generic template parameterized by role (≤150 lines) | `@bootstrapper` |
| `memory-area-template.md` | Shared-area README — instantiated as `.ai/memory/lessons/README.md` and `.ai/memory/tacit/README.md`, one template parameterized by area | `@bootstrapper` |
| `memory-kernel-section-template.md` | `AGENTS.md` memory kernel section: all twelve content classes, zero record-schema fields | `@bootstrapper` |
| `memory-coordinator-wiring-template.md` | Coordinator memory wiring rendered into `.ai/agent/pm-instructions.md`: capture bar, promotion path, curation mandate | `@bootstrapper` |
| `memory-instruction-expectations-template.md` | Companion per-role memory expectations rendered into the PR/MR, decision, and code-review instruction files | `@bootstrapper` |
| `memory-retro-notes-template.md` | Retro-note conventions: append-only notes with a generated index; documentation only, no ceremony | `@bootstrapper` |
| `memory-doctor-checklist-template.md` | Manual memory-health audit path: six audit areas, a prescribed cadence, and an automation boundary; performs nothing. The memory invariant is a repository check and is not installed by bootstrap | product owner / coordinator |
| `memory-adoption-checklist-template.md` | Manual adoption checklist for previously bootstrapped projects: adopt kernel section, instruction wiring, and tree scaffold by hand | product owner |

The bootstrap renders the scaffold, kernel-section, and wiring templates at Phase 5 ([Bootstrapper](feature-bootstrapper.md)); the memory tree is seeded empty — structure and conventions, not records — mirroring the memory conventions in `AGENTS.md`. The doctor and adoption checklists are consumed by humans on a manual cadence. The memory invariant that enforces the canonical record schema and lint areas is a check of the delivery repository itself; it is not part of the installed bootstrap output.

### Optional Business/Product Strategy Templates (enabled business docs only)

| Template | Purpose | Scope |
|----------|---------|-------|
| `business-north-star-template.md` | Business north star narrative | Strategy |
| `business-model-template.md` | Business model narrative | Strategy |
| `strategic-assumptions-template.md` | Assumptions + validation cadence | Strategy |
| `ideal-customer-profile-template.md` | ICP definition | Customers |
| `persona-template.md` | Persona definition | Customers |
| `jobs-to-be-done-template.md` | JTBD analysis | Customers |
| `customer-problem-template.md` | Problem framing with raw-evidence metadata | Discovery |
| `product-roadmap-template.md` | Narrative roadmap | Product strategy |
| `business-experiment-template.md` | Experiment plan/results | Discovery/Growth |
| `business-validation-plan-template.md` | Validation plan for strategy changes | Discovery |
| `north-star-metric-template.md` | NSM definition and guardrails | Metrics |
| `content-strategy-template.md` | Content strategy | Marketing |
| `sales-strategy-template.md` | Sales strategy | Sales |
| `customer-success-strategy-template.md` | Customer success strategy | Customer success |

### Optional YAML Register Templates

| Template | Purpose |
|----------|---------|
| `product-roadmap-register-template.yaml` | Structured roadmap register |
| `experiment-register-template.yaml` | Structured experiment register |
| `metric-catalog-template.yaml` | Structured metrics catalog |
| `content-calendar-template.yaml` | Structured content calendar |

### Capabilities

- **Structural guidance (F-1):** Templates include front matter or stable register schema and concise section guidance.
- **Agent runtime reading (F-2):** `@doc-syncer` reads `feature-spec-template.md` when authoring a feature specification, and `@decision-advisor` reads `decision-record-template.md` when authoring a record. The change contract is written through the `contract` family against the machine schema, not from a template; the three change templates are read only for a change on the earlier shape.
- **Graceful fallback (F-3):** If a template file does not exist, agents fall back to their embedded default structures with no errors. This ensures ADOS works in projects that haven't copied the templates directory.
- **Human authoring (F-4):** Templates include deterministic placeholders for manual and agent usage.
- **Profile-aware safety (F-6):** The profile contract template may be used to make disabled or enabled behavior explicit; business strategy templates are optional and should be used only when the repository profile enables business docs.
- **Structured registers (F-7):** `.yaml` register templates provide valid YAML skeletons with stable IDs and cross-link fields.
- **Consistency enforcement (F-5):** Templates define structure; agent prompts define quality rules and domain-specific logic. This separation prevents drift.

### Template Structure

Core ADOS templates follow a consistent pattern:

1. **License header** — Standard ADOS three-line header
2. **Front-matter skeleton** — YAML with placeholders and inline comments explaining each field
3. **Template instructions** — HTML comment block with copy/usage instructions
4. **Section headings** — All required sections for the document type
5. **Inline guidance** — HTML comments within each section explaining expected content

Business Markdown templates intentionally stay concise (front matter + headings + short section-level prompts) and YAML register templates prioritize parseable schema fields over narrative inline commentary.

### User Flow (Manual Authoring)

```
1. Navigate to doc/templates/
2. Copy the appropriate template to the target location
3. Replace all <...> placeholders with actual values
4. Remove template instruction comments
5. Fill in section content following available guidance (inline comments for core templates; concise section-level prompts/metadata for business templates)
```

### User Flow (Agent Authoring)

```
1. Agent receives task to create a document (e.g., change spec)
2. Agent attempts to read doc/templates/change-spec-template.md
3. If found: agent uses template as structural guide
4. If not found: agent uses embedded default structure
5. Agent applies quality rules from its prompt definition
6. Agent writes the document
```

## Technical Architecture & Codebase Map

### Core Components

| Path | Component | Responsibility |
|------|-----------|----------------|
| `doc/templates/` | Templates directory | Contains core templates plus optional business/profile/register templates |
| `doc/templates/README.md` | Directory overview | Purpose, template inventory, usage instructions |
| `doc/templates/change-spec-template.md` | Change spec template | 25-section structure matching the change spec standard; required `change.milestone` front-matter field with its resolution and `none` rules |
| `doc/templates/implementation-plan-template.md` | Plan template | `delivery.plan.v1` YAML plan shape: phases, declared scope, done-artifacts, leases, weight, interactions, and tier |
| `doc/templates/test-plan-template.md` | Test plan template | Test plan structure with scope, strategy, and traceability matrix |
| `doc/templates/feature-spec-template.md` | Feature spec template | 9-section feature specification structure |
| `doc/templates/decision-record-template.md` | Decision record template | Single source of truth for the record body: type-selection helper, clean front matter (no top-level `decision_area`/`reversibility` for new records), tiered-default applicability tags per section, 18 body sections (Context → References, incl. Decision Rights, Evidence/Assumptions/Unknowns + Technical-Selection Evidence Pack, recommendation-vs-authorized-decision split, eligibility-first alternatives, Rollback, Communication Plan, Structured Retrospective), and worked R1/R2/R3 examples in an authoring appendix |
| `doc/templates/test-spec-template.md` | Test spec template | Enduring test specification structure |
| `doc/templates/memory-*-template.md` | Memory bootstrap template set (nine templates) | Rendered at bootstrap Phase 5 into the bootstrapped repository's memory tree, `AGENTS.md` kernel section, and instruction wiring; doctor and adoption checklists are human-consumed |

### Agent Integration

Agents that produce documents are configured to read templates at runtime:

- **`@contract-author`** writes the change contract through `contract set`/`add`/`revise`; the machine schema and the form the tool prints are its structural guide, and it does not read a change template.
- **`@doc-syncer`** reads `feature-spec-template.md` when creating or updating a feature specification.
- **A change on the earlier shape** is read through the compatibility projection; its specification, plan and test plan keep whatever structure `change-spec-template.md`, `implementation-plan-template.md` and `test-plan-template.md` declare, and the templates stay as that legacy-shape reference.

The fallback-to-defaults pattern ensures agents work correctly even when templates are absent, which is expected for newly onboarded projects that haven't yet copied the templates directory.

## Non-Functional Requirements

| ID | Category | Requirement | Threshold |
|----|----------|-------------|-----------|
| NFR-1 | Completeness | Core templates and required GH-52 business/register templates exist | 100% required files present |
| NFR-2 | Validity | Each template renders as valid GitHub-flavored Markdown | All sections render |
| NFR-3 | Guidance | Core templates contain inline HTML-comment guidance; business Markdown skeleton templates and YAML registers may use concise heading/schema guidance | 100% required template types follow documented guidance style |
| NFR-4 | Fallback | Agents produce valid documents when templates are absent | No errors, default structure used |
| NFR-5 | Consistency | Template structure matches the Documentation Handbook requirements | Handbook section 17 fulfilled |

## Quality Assurance Strategy

### Testing Approach

| Level | Scope | Notes |
|-------|-------|-------|
| Manual | Template rendering | Open changed Markdown templates; verify structure and readability |
| Automated | YAML parsing | Parse changed `.yaml` templates with a YAML parser |
| Manual | Agent fallback | Remove `doc/templates/`; run `/sync-docs` on a change that creates a feature specification; verify the document is produced with embedded defaults |
| Manual | Agent template reading | With templates present; run `/sync-docs` on a change that creates a feature specification; verify the document follows the template structure |

## Operational & Support

### Maintenance

When agent prompt structure changes, the corresponding template should be updated. The fallback-to-defaults pattern provides a safety net during transition periods — if a template is outdated, the agent's embedded defaults take precedence for quality rules.

## Dependencies & Risks

- **Depends on:** Documentation Handbook (defines the template inventory in section 17)
- **Risk:** Template-prompt drift over time — mitigated by agents reading templates at runtime (single source) and prompts defining quality rules only

## Related Documentation

- **Documentation Handbook:** [doc/documentation-handbook.md](../../documentation-handbook.md) — section 17 defines core and optional template inventories
- **Templates directory:** [doc/templates/](../../templates/)
- **Milestone governance:** [feature-milestone-governance.md](feature-milestone-governance.md) — the required `change.milestone` field and the operating rule it records
- **Onboarding guide:** [doc/guides/onboarding-existing-project.md](../../guides/onboarding-existing-project.md) — recommends copying templates during adoption
