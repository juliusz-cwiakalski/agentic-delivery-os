---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/guides/opencode-agents-and-commands-guide.md
ados_distribution: redistributable
id: GUIDE-OPENCODE-AGENTS
status: Accepted
created: 2026-01-09
owners: ["engineering"]
summary: "Comprehensive guide to Opencode AI agents and commands for manual and autopilot workflows."
links:
  related_changes: ["GH-185", "GH-226", "GH-242", "GH-415", "GH-416", "GH-436", "GH-437"]
  related_decisions: ["TDR-0084"]
---

# Opencode Agents & Commands Guide

This guide details how to use the Opencode AI ecosystem to plan, implement, and deliver software changes. It covers the
available tools (agents and commands) and describes two primary workflows: **Manual Orchestration** (for hands-on
control) and **Autopilot** (for high-level delegation).

<!-- TOC -->
* [Opencode Agents & Commands Guide](#opencode-agents--commands-guide)
  * [1. Overview](#1-overview)
  * [2. Reference: Agents & Commands](#2-reference-agents--commands)
    * [2.1 Commands (Automation Macros)](#21-commands-automation-macros)
    * [2.2 Agents (Autonomous Roles)](#22-agents-autonomous-roles)
    * [2.3 Installing and Updating the Definitions](#23-installing-and-updating-the-definitions)
  * [3. Workflow 1: Manual Change Orchestration](#3-workflow-1-manual-change-orchestration)
    * [Step 1: Plan the Change](#step-1-plan-the-change)
    * [Step 2: Generate the Spec](#step-2-generate-the-spec)
    * [Step 3: Generate Plans](#step-3-generate-plans)
    * [Step 4: Implement (Phased Loop)](#step-4-implement-phased-loop)
    * [Step 5: Review & Refine](#step-5-review--refine)
    * [Step 6: Reconcile Docs](#step-6-reconcile-docs)
    * [Step 7: Finalize](#step-7-finalize)
  * [4. Workflow 2: Autopilot (Product Manager Orchestration)](#4-workflow-2-autopilot-product-manager-orchestration)
    * [Step 1: High-Level Handoff](#step-1-high-level-handoff)
    * [Step 2: PM Orchestration (11 Phases)](#step-2-pm-orchestration-11-phases)
    * [Step 3: User Acceptance](#step-3-user-acceptance)
  * [5. Best Practices](#5-best-practices)
  * [6. Related Documentation](#6-related-documentation)
<!-- TOC -->

## 1. Overview

Opencode provides a **specification-driven** workflow where AI acts as a co-engineer. The core principle is **Traceability**:
`Business Intent → Change Spec → Implementation Plan → Test Plan → Code → System Spec`

- **Commands** (`/command`): Deterministic macros that perform specific tasks (e.g., generating a file from a template).
- **Agents** (`@agent`): Autonomous roles that can reason, plan, and orchestrate multiple steps or other agents.

---

## 2. Reference: Agents & Commands

### 2.1 Commands (Automation Macros)

Use these when you want to trigger a specific step in the process.

| Command                  | Description                                                   | When to use                                |
| :----------------------- | :------------------------------------------------------------ | :----------------------------------------- |
| `/plan-change`           | Interactive session to define a change (scope, goals, risks). | **Step 1**: To start a new feature or fix. |
| `/write-contract <ref>`  | Writes the change contract through `@contract-author`, then runs `lint change` and `preflight`. | **Step 2**: After planning is complete. |
| `/run-plan <ref>`        | Launches the **Coder** to code the active phase.              | **Step 5**: To write code.                 |
| `/review <ref>`          | Launches the **Reviewer** to critique work.                   | **Step 6**: After coding a phase.          |
| `/review-deep <ref>`     | Deep review with a stronger reasoning model.                  | When thorough analysis is needed.          |
| `/sync-docs <ref>`       | Reconciles `doc/spec` with the implemented change.            | **Step 7**: Before merging.                |
| `/commit`                | Creates one Conventional Commit.                              | When saving progress.                      |
| `/pr`                    | Creates/updates a PR/MR and syncs title + description.        | When preparing for review/merge.           |
| `/design`                | Generate/update visual identity and UX assets.                | When working on UI/brand assets.           |
| `/plan-decision`         | Interactive session for decisions (any type).                | When a complex trade-off needs a record.   |
| `/write-decision`        | Generates the formal decision record (ADR/PDR/TDR/BDR/ODR).  | After the decision session.                |
| `/review-decision`       | Independent decision challenge (via `@decision-critic`).     | When a decision needs a second look.       |
| `/bootstrap`             | AI-guided repository setup for ADOS adoption.                    | When onboarding a new repository to ADOS.     |
| `/check`                 | Runs quality gates and summarizes logs to files.              | When you need clean, shareable results.    |
| `/check-fix`             | Runs quality gates and auto-fixes failures.                   | When you want automatic remediation.       |

### 2.2 Agents (Autonomous Roles)

Use these when you need intelligent analysis or orchestration.

| Agent             | Role                                                                                       | Usage                                           |
| :---------------- | :----------------------------------------------------------------------------------------- | :---------------------------------------------- |
| `@pm`             | **Orchestrator**. Manages tickets (Jira/GitHub) and turns backlog into accepted artifacts. | Use for **Autopilot** (see Section 4).          |
| `@coder`          | **Implementer**. Writes code per implementation plan phases.                               | Invoked by PM or via `/run-plan`.               |
| `@decision-advisor` | **Decision Advisor**. Decisions of all types (architecture, product, business, technical, operating); decision record authoring. | Use for complex decisions or ADR/PDR/BDR/TDR/ODR. |
| `@contract-author` | **Contract Author**. Writes the change contract (goal, criteria, facts, decisions, proofs, work) through the `contract` family. | Invoked by PM or via `/write-contract`. |
| `@acceptance-author` | **Acceptance Author**. Writes the acceptance criteria and tests first, invoked only by the `security` and `data` flags. | Invoked by PM when the flags require it. |
| `@readiness-reviewer` | **Pre-code reader**. Reproduces the ticket's reported behavior and facts, then critiques the contract (or the earlier shape's specification, test plan and plan) against it; occupies `pre_code_read`. | Invoked by PM or via `/check-readiness`; a light change has none. |
| `@reviewer`       | **Reviewer**. Reviews code against spec/plan (read-only).                                  | Invoked by PM or via `/review`.                 |
| `@fixer`          | **Troubleshooter**. Fixes broken tests or quality gates.                                   | Use when tests fail or bugs arise.              |
| `@designer`       | **Designer**. Implements UI/UX per design system.                                          | Use for frontend work.                          |
| `@doc-syncer`     | **Doc Syncer**. Reconciles system docs with implemented change.                            | Invoked by PM or via `/sync-docs`.              |
| `@image-reviewer` | **Visual Reviewer**. Analyzes screenshots for visual bugs.                                 | Use to check UI artifacts or report glitches.   |
| `@runner`         | **Runner**. Executes commands and summarizes logs to artifacts.                            | Use for log-heavy builds/tests/gates.           |
| `@editor`         | **Writer**. Reviews, rewrites, and translates content per guidelines.                      | Use for docs/articles/i18n/UI copy.             |
| `@committer`      | **Scribe**. Thin executor of the `commit` primitive; reports its envelope.                   | Helper used by other agents/commands.           |
| `@image-generator` | **Image Generator**. Generates AI images via text-to-image CLI.                            | Use when agents need generated images.          |
| `@pr-manager`     | **PR/MR Manager**. Creates/updates PR/MR for current branch.                               | Use at the end of delivery; never merges.       |
| `@toolsmith`      | **Toolsmith**. Creates and tunes OpenCode agents/commands/skills.                          | Use to create or improve tooling.               |
| `@bootstrapper`   | **Bootstrapper**. Automates ADOS adoption for existing repositories.                           | Use when onboarding a new repository to ADOS.      |
| `@external-researcher` | **Researcher**. Researches external sources via MCP servers. | Use when you need external technical research.  |

### 2.3 Installing and Updating the Definitions

The agents and commands are installed to the harness's global `agents/` and `commands/` directories by the installed product's own `install`: one command installs the compiled artifact and the OpenCode definitions from the running build's revision. The definitions source is the running artifact's own checkout, accepted only when it is at the running commit and clean against it; a `source-dirty` source installs no definition, and a source at another commit reports `revision-mismatch`.

Use install to install or update both. Use install status to check the definitions revision: it reports `current`, `stale`, `modified`, `unknown`, or `absent`, names the recorded and running revisions, and names the command that repairs a mismatch (`install` from the build at the running revision). The shell installer's global mode seeds the definitions only before a product exists and names `install` as the update path afterwards. The destination is `OPENCODE_GLOBAL_DIR` when set, otherwise `<home>/.config/opencode`, with `agents/` and `commands/`; the copy rule is by name and deletes nothing, so a definition file Jaiship does not ship is never changed or removed, and a same-named symlink or directory is reported `blocked` rather than followed.

---

## 3. Workflow 1: Manual Change Orchestration

In this workflow, **you** act as the lead engineer, triggering each step explicitly. This offers maximum control.

### Step 1: Plan the Change

Start an interactive session to clarify requirements.

```bash
/plan-change [optional-idea-text]
```

_Output_: A structured planning summary in the chat.

### Step 2: Write the Contract

Turn the planning summary into the change contract.

```bash
/write-contract <ref>
```

_Output_: `doc/changes/.../chg-<ref>-contract.yaml` under `change.contract.v1`.

> **Recommendation**: Read the contract with `contract show <ref>` and review it carefully. The contract holds the goal, criteria, facts, decisions, proofs and work; the tool writes it, so correct a section through `contract revise` rather than editing the file. A change on the earlier shape carries `chg-<ref>-spec.md`, `chg-<ref>-test-plan.md` and `chg-<ref>-plan.yaml` instead, and the tool reads them through the compatibility projection.

> **Plan source**: the contract's `work` section is projected as the delivery plan. `plan validate <ref>` and `lint plan <ref>` take the artifact `plan validate` names, and for a contract-only change that is `chg-<ref>-contract.yaml`. A `chg-<ref>-plan.yaml` is the plan source only when no contract exists.

> **Sequence**: `specification` writes the goal, criteria, facts and decisions; `test_planning` writes the proofs; `delivery_planning` writes the work section and then runs `lint change <ref>` and `preflight <ref>`, which must both exit `0` before any reader is invoked.

> **Readiness gate**: Before implementing, run `/check-readiness <ref>` (`@readiness-reviewer`) on a `flagged` or `phased` change to reproduce the ticket and adversarially critique the contract against it. A `light` change runs no pre-code reading: its coder is its first reader in the next step. See [Definition of Ready](definition-of-ready.md) and [Change Shape](change-lifecycle.md#change-shape).

### Step 4: Implement (Phased Loop)

Execute the plan one phase at a time.

```bash
/run-plan <ref>
```

_Action_: The agent reads its bundle, implements the current step, records each step with `step done` (plan phase id, commit hash and test result also land as pm-notes `notes:` entries), commits each phase through the `commit --from-phase` derivation, and runs relevant validations (for log-heavy runs it may delegate to `@runner`). At the end of delivery it runs `workflow next <ref>` so the `delivery` state records its completion when its guard passes.

On a `light` change the coder is the change's first reader: `context bundle <ref> --for coder` carries the ticket and the card, and the bundle refuses a card that leaves a ticket check without an obligation — that refusal stops the run and returns the card to its author.

### Step 5: Review & Refine

Ask for a code review against the spec.

```bash
/review <ref>
```

_Action_: The reviewer reproduces the change locally and checks code vs. spec, recording each finding as a `review finding` event with a category and a materiality; where a proof needs it, it requests a mutation through `obligation mutate <ref> --id PROOF-<nn> --role reviewer` instead of editing a file. A material finding in `design`, `contract`, `security` or `data` names the flag it earns and the `contract classify` command that declares it, and a material `code` finding on an unflagged surface is reported as a `process` finding; the PM applies the escalation. A further review round is earned by a round that carried a material finding, and the reviewer requests it with `review rounds allowed` before it starts. If issues are found, the fix rides a declared delivery step and you run `/run-plan <ref>` again.

### Step 6: Reconcile Docs

Update the "current truth" documentation.

```bash
/sync-docs <ref>
```

_Action_: Updates `doc/spec/**` and `doc/contracts/**`.

### Step 7: Finalize

Commit and prepare for merge.

```bash
/commit
/pr
```

`/pr` will create or update the PR/MR for your current branch and write:

- `tmp/pr/<branch>/description.md`

For large branches it may also create `tmp/pr/<branch>/review-plan.md` + `tmp/pr/<branch>/review-log.md` and reuse them
incrementally on reruns. It will not merge; review and merge manually.

If there are uncommitted changes, `/pr` commits them through the `commit` primitive (or the thin `@committer`, which only invokes `commit`) and then pushes the branch.

---

## 4. Workflow 2: Autopilot (Product Manager Orchestration)

In this workflow, you act as the **Stakeholder**. You provide the "What" and "Why", and the **PM Agent**
orchestrates the "How" by coordinating other agents.

> **Repo configuration**: `@pm` reads `.ai/agent/pm-instructions.md` for tracker configuration, labels, and status mapping.
> **Lifecycle reference**: See `doc/guides/change-lifecycle.md` for detailed phase-by-phase guidance.

### Step 1: High-Level Handoff

Invoke the PM agent with your requirements or reference a backlog item.

**Direct ticket delivery (recommended):**

```
@pm deliver change GH-123
```

Or with a Jira ticket:

```
@pm deliver change PDEV-456
```

> **Note:** Requires MCP integration with your issue tracker (GitHub or Jira) configured in `.ai/agent/pm-instructions.md`. The PM agent will fetch ticket details, orchestrate all 11 phases, and create a PR.

**Free-form request (alternative):**

> **User**: "Agent, please act as @pm. I want to add a new 'Dark Mode' feature to the settings page. It
> should persist in the user profile."

### Step 2: PM Orchestration (11 Phases)

The `@pm` orchestrates these phases (see `doc/guides/change-lifecycle.md` for details):

1. **clarify_scope** — Ensure requirements are unambiguous; record in `chg-<ref>-pm-notes.yaml`
2. **specification** — Delegate to `@contract-author` to write the contract's goal, criteria, facts and decisions
3. **test_planning** — Delegate to `@contract-author` to write the contract's proofs (and `@acceptance-author` for the `security`/`data` flags)
4. **delivery_planning** — Delegate to `@contract-author` to write the work section, then run `lint change <ref>` and `preflight <ref>`
5. **dor_check** — Delegate to `@readiness-reviewer` on a `flagged` or `phased` change; hard DoR gate before delivery; reopen artifact phases on `NOT_READY`. A `light` change has no pre-code reading and its coder is its first reader
6. **delivery** — Invoke `@coder` for implementation (via `/run-plan`)
7. **system_spec_update** — Delegate to `@doc-syncer` to reconcile system docs
8. **review_fix** — Run `@reviewer`; findings carry a category and a materiality, a material finding names the flag it escalates, and a further round is earned by a round that carried one; if FAIL, fix and repeat until PASS
9. **quality_gates** — Run builds/tests via `@runner`; fix via `@fixer` if needed
10. **dod_check** — PM verifies all phases complete and all AC satisfied
11. **pr_creation** — Create PR/MR via `@pr-manager`, record its URL as a pm-notes `notes:` entry, run `workflow next <ref>` so the `pr` completion is recorded when its guard passes, run `push <ref>` so the lane's own last evidence commit reaches the remote, report the PR URL and the push outcome, assign to human, STOP

> **Note**: Phases can be reopened. If PM discovers incomplete work in a later phase, PM reopens the relevant phase.

### Step 3: User Acceptance

The `@pm` will report back when the change is ready for final verification and then STOP.

Before creating/updating the PR/MR, `@pm` runs the **dod_check** phase:

1. Verify the folded state reached `pr` (`workflow status <ref>`, cross-checked with `chg-<ref>-pm-notes.yaml` and `verify change <ref>`).
2. Verify all delivery plan phases complete (each has a `notes:` entry naming the plan phase id, commit hash, and test result).
3. Verify all acceptance criteria satisfied.
4. If any gap is found, reopen the appropriate state with `workflow reopen <ref> <state> --reason RFIND-<nn>|VFACT-<nn>`.

Then `@pm` creates/updates the PR/MR via `@pr-manager`, records its URL as a pm-notes note, runs `workflow next <ref>` so the `pr` completion is recorded, pushes the lane's own last commit with `push <ref>`, reports the PR URL and the push outcome, and stops for user approval and manual merge.
You review and merge manually.

---

## 5. Best Practices

- **Trust the Artifacts**: Don't try to "prompt" your way through complex coding. Write the contract first. The
  agents work much better when they have a document to follow.
- **One Change at a Time**: Keep changes scoped. If a change gets too big, split it.
- **Review the Contract**: The tool writes the contract, but **you** must read it. If the goal or a criterion is wrong, the code will be wrong.
- **Use the IDs**: Refer to requirements by ID (e.g., "AC-2", "PROOF-1") when discussing issues with agents.
- **Filesystem is Memory**: Agents rely on the files in `doc/changes/`. Do not delete them until the change is merged
  and settled.
- **Tracker is Source of Truth**: The external tracker (Jira/GitHub) owns workflow status. `@pm` syncs status via MCP;
  Git artifacts support implementation and auditability but do not replace tracker state.
- **PM Notes are Mandatory**: Every change must have a `chg-<ref>-pm-notes.yaml` file for tracking phases, decisions, and open questions. The canonical authoring rule (who/when/who-not/why) lives in [PM Notes Structure](change-lifecycle.md#pm-notes-structure-chg-workitemref-pm-notesyaml).

---

## 6. Related Documentation

- **Change Lifecycle**: `doc/guides/change-lifecycle.md` — Detailed phase-by-phase guide with agent responsibilities
- **Unified Change Convention**: `doc/guides/unified-change-convention-tracker-agnostic-specification.md` — Folder/file naming conventions
