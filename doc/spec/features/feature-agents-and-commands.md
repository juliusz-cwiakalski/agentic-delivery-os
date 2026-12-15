---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main/doc/spec/features/feature-agents-and-commands.md
ados_distribution: internal
id: SPEC-AGENTS-AND-COMMANDS
status: Current
created: 2026-06-28
last_updated: 2026-12-14
owners: ["engineering"]
service: delivery-os
summary: "The .opencode/ agent and command system is the product: a single source of truth for tool definitions under the harness's current agents/ and commands/ layout with wholly-V2 frontmatter, a precise two-layer model-configuration mechanism, the V1-frontmatter invariant and harness-resolution fixture that prove no declared restriction can be silently lost, a no-hand-edit discipline for generated multi-tool plugins, the delivery-integration invariants the lifecycle prompts follow (including the changeset-before-the-first-gate-run order the delivery and gate surfaces state, with the neutral runner carrying no guidance rule), the composed pull-request text a lane reads with `message pr` and the batch verbs that land a finding round and a contract authoring pass as one commit each, and the deterministic prompt, help/guide, and document conformance scans that enforce them, including the state-stanza and no-outside-search property that every seat prompt and the built lifecycle prompt carry."
links:
  related_changes: ["GH-79", "GH-242", "GH-239", "GH-241", "GH-286", "GH-288", "GH-290", "GH-313", "GH-297", "GH-296", "GH-287", "GH-298", "GH-299", "GH-295", "GH-346", "GH-350", "GH-366", "GH-412", "GH-415", "GH-416", "GH-422", "GH-434", "GH-423", "GH-418", "GH-435", "GH-436", "GH-427", "GH-437", "GH-481", "GH-496", "GH-478", "GH-519", "GH-521", "GH-527"]
  related_decisions: ["TDR-0083", "TDR-0084", "TDR-0089"]
  guides:
    - "doc/guides/opencode-model-configuration.md"
---

# Feature: Agents and Commands System

## Overview

The agents and their prompt definitions (`.opencode/agents/*.md`, `.opencode/commands/*.md`) **are the product** of ADOS. The repository maintains a single source of truth for all tool definitions, from which a Claude Code plugin (`.ados-claude/`) is generated. This spec covers the inventory, the current layout and wholly-V2 frontmatter, the **two-layer model-configuration mechanism** (which must be understood precisely and not conflated), the V1-frontmatter invariant and the harness-resolution fixture that prove the declarations the files carry are the ones the harness loads, and authoring discipline.

> **Canonical inventory and conventions.** The agent/command inventory (one-line purpose per tool) is in [AGENTS.md](../../../AGENTS.md) ("Agent team" + "Commands") and [.opencode/README.md](../../../.opencode/README.md). This spec does **not** re-list all agents; it documents the *system* and points to the inventory.

## Business Context

### Problem Statement

- **Problem:** AI agent prompts degrade downstream quality; a degraded prompt degrades everything. Tool definitions must be treated with the same rigor as production code, and a single source of truth must prevent drift between tools.
- **Affected Users:** Agent authors, contributors tuning the system, and the AI team that runs delivery.
- **Business Impact:** Drift between source prompts and generated plugins, or conflated model-configuration concerns, causes silent failures and hard-to-debug behavior.

### Goals & Success Metrics

- **Primary Goal:** One authoritative source (`.opencode/`) for every agent/command, with a generated multi-tool plugin kept current by CI.
- **KPIs:** Every agent/command has a definition; `.ados-claude/` is never stale (CI freshness gate).

## User Experience & Functionality

### Capabilities

- **Single source of truth (F-1):** `.opencode/` is canonical. Agents live in `.opencode/agents/*.md`; commands in `.opencode/commands/*.md`. The generated Claude Code plugin (`.ados-claude/`) is a build artifact — **never hand-edited**. See [AGENTS.md](../../../AGENTS.md) ("Multi-tool support") and the sibling spec [feature-claude-plugin-generation.md](feature-claude-plugin-generation.md) for the generation mechanism.
- **Agent/command inventory (F-2):** Agents perform roles (orchestration, artifact creation, implementation, verification, documentation/release, specialized); commands are thin entry points that delegate to agents. Authoritative inventory: [AGENTS.md](../../../AGENTS.md) ("Agent team" + "Commands") and [.opencode/README.md](../../../.opencode/README.md).
- **Frontmatter (F-3):** Each `.md` carries wholly-V2 frontmatter under the harness's current schema (`description`, `mode`, an optional `claude:` block, and a `permissions` rule list for agents; `subagent` instead of `subtask` for commands). No file mixes V1 and V2 keys; see [Definition layout and wholly-V2 frontmatter](#definition-layout-and-wholly-v2-frontmatter) and the model-configuration mechanism below.
- **Authoring/tuning discipline (F-4):** Creating or modifying agents/commands is delegated to `@toolsmith` (by reference — see `.opencode/agents/toolsmith.md`), which specializes in prompt engineering and model-format-aware design. Hand-editing is discouraged; related tools are tuned together because agents hand off to each other.
- **Delivery-integration invariants (F-9):** Lifecycle commits route through the `commit` primitive or the thin `@committer`; lifecycle state is written only through the `workflow` family and the step events it folds; the PR URL is a pm-notes `notes:` entry; and every seat prompt and the built lifecycle prompt carry the state stanza — the change folder's typed stores, `~/.jaiship-state/**`, `.ai/memory/**`, and `.ai/local/**` — stating that state is never searched for outside the change folder's declared discovery path and the product roots, pinned by the deterministic `tests/checks/seat-prompts-name-state.test.ts` (TC-03). The existing `doc/changes/**` change-folder discovery instructions stay inside the checkout.
- **Milestone rules in the prompts (F-10):** The `@pm` prompt requires a milestone, resolved from the product's existing milestone set, on every created ticket and verifies the attachment at intake before artifact phases; agents never create a milestone autonomously. The `@contract-author` prompt requires the contract header's `milestone` — the tracker milestone title verbatim, equal to the pm-notes value, and the literal `none` only under the existing exemption when the ticket carries none — and the milestone prompt check reads `contract-author.md`. The `@bootstrapper` prompt's tracker-instruction guidance generates a Milestone Attachment section (convention, attachment at creation from the existing set, no autonomous creation, intake verification, capture exemption) so a bootstrapped repository inherits the rule. The repository-specific milestone set, resolution rule, label vocabulary, and intake verification live in `.ai/agent/pm-instructions.md`. The `@pm` surface also carries the change-record `branch` declaration obligation (F-1's authoring rule): a change record declares its branch — a top-level key on the pm-notes document, capped at 256 characters, equal to the branch's delivery-request source ref — when the change is opened, and `.ai/agent/pm-instructions.md` states the obligation with the cap and the closed refusal vocabulary. The operating rule is documented in [Milestone Governance](feature-milestone-governance.md).
- **Installed definitions (F-11):** The definitions are installed to the harness's global agents and commands directories by the product's `install` from the running build's revision; the installed revision is recorded in the install record, and install status reports it. See [How the definitions are installed and updated](#how-the-definitions-are-installed-and-updated).
- **One contract author and the plan source (F-12):** `@contract-author` writes the change contract — its goal, criteria, facts, decisions, proofs and work — through the `contract` family, and `@acceptance-author` writes the acceptance criteria and tests first only when the `security` or `data` flag is set. The `plan-artifact` seam projects the contract's `work` section as the change's plan source, and the five prompt surfaces that read the plan by name — `pm.md` (its definition-of-done step), `coder.md`, `run-plan.md`, `reviewer.md` and `doc-syncer.md` — read the contract through that projection and never locate a plan file by name. The per-agent memory map carries one row per role, including `agents/contract-author/` and `agents/acceptance-author/`. Both profile seat maps hold 24 complete seats, every seat is bound through the committed per-agent variable reference plus the profile seat, and no definition carries a model literal.
- **PM seat shell policy (F-13):** The `pm` definition's `permissions` list is the one carrier of the seat's shell policy. It allows the lifecycle families the PM prompt runs on the product binary (`workflow`, `contract`, `lint`, `preflight`, `brief`, `context`, `plan`, `state`, `blockers`, `decisions`, `review`, `step`, `commit`, `sync`, `push`, `verify`), the branch-state git reads (`git branch --list`, `git status --porcelain`, `git checkout`, `git switch`) with the work-discarding shapes `git checkout --*` and `git checkout HEAD*` denied, and read-only git inspection (`git log`, `git diff`, `git show`, `git rev-parse`, `git rev-list`, `git ls-files`, `git worktree list`, the `git branch` listing forms, and `git merge-base`, placed after the `git merge*` deny). It denies the CEO's authority verbs (`jaiship merge*`, `jaiship closeout*`, `jaiship dispatch*`, `jaiship loop*`), arbitrary build and gate execution (`pnpm *`, `npm *`, `bun *`, `node *`, `make *`, `scripts/*`, `./scripts/*`), raw git writes (`git push*`, `git commit*`, `git add*`, `git merge*`, `git reset*`), and `sleep*` because a wait is a blocking call or a stopped turn. A direct and a containing form of each authority verb are denied. The project harness configuration carries no contradicting policy, and every provider profile, an `agentOverrides` profile and the operator-local overlay resolve one identical list. The installer delivers the definition unchanged to the harness's global `agents/` directory, so the installed harness resolves the same rules. The same list carries the seat's edit boundary: `packages/**`, `tests/**`, `scripts/**`, `.opencode/**` and `.ados-claude/**` are denied in a worktree-relative form and in an absolute-carrying `*/` form, `doc/changes/**` and `tmp/**` are allowed after those denies, and the list carries no bare `edit|*|allow` rule, so the PM writes change artifacts and scratch and never source, tests, scripts, definitions or the generated plugin, while the read action stays unrestricted. One seeded `./scripts/lint-commit-range.sh*` allow follows the `./scripts/*` deny, so the prompt's own pre-PR range gate runs from the seat and every other scripts command stays denied. The prompt carries the matching no-direct-implementation rule: a busy lock, a tool refusal, a denied command or an unavailable tool is never a reason to implement source code directly — source work is delegated to `@coder`, and failure diagnosis and fixes to `@fixer`. The shell policy and the edit boundary are a role boundary, not a sandbox: on harness 2.3.2 shell is not contained (#468), so a composition or wrapper shape can evade a whole-command rule. The `pm`, `coder` and `contract-author` seats also deny the `question` tool at the seat: the `permissions` list resolves `question` with resource `*` to `deny`, so the interactive question tool is unavailable in an unattended delivery lane. The `pm` seat keeps every delivered ordered rule plus the appended `{ action: question, resource: "*", effect: deny }`, while `coder` and `contract-author` declare a `permissions` block carrying only that one rule. Unattended owner questions go through `jaiship blockers publish` as a typed blocker instead of the question tool. The generated Claude Code plugin mirrors the prompt body and carries a fixed `allowed-tools` list, never the OpenCode `permissions` block, so the seat boundaries remain OpenCode-harness carriers while the generated plugin stays body-only ([feature-claude-plugin-generation.md](feature-claude-plugin-generation.md)).
- **The pull request reads the composed text (F-15):** `@pr-manager` and the PM's `pr_creation` step read the pull request text once with `jaiship message pr <workItemRef> --json`; the title is `deliveryRequest.title` verbatim and the body is the authored description followed by the `## Evidence` section when evidence is supplied, the `## Risk and rollback` section when the contract declares risks, and one close line — `Closes #<n>` only when the contract declares `deliveryRequest.closes: true`, `Refs #<n>` when a pull request number is resolved, otherwise the `Refs: <ref>` trailer — composed from the change's recorded capsule evidence and pm-notes facts. Neither the title nor the body is composed in the prompt, and the title must equal `deliveryRequest.title` exactly. `squash.commitTitle` and `squash.commitMessage` are the landing text and are never regenerated; `jaiship message landing <workItemRef>` prints the landing pair. Only a contract that declares no `deliveryRequest` (one created before this change) takes the branch-diff generation. A provider-asserted title that diverges from the declared value refuses the merge with `merge.landing-metadata-divergent` and `title-mismatch`. The generated Claude Code plugin mirrors the same instructions ([Quality Gates and PR/MR Workflow](feature-quality-gates-and-pr.md)).
- **One call per round, one call per authoring pass (F-16):** A reader raises a whole round of findings with `jaiship review finding add-batch <workItemRef> --round <n> --reader <reader> --from-file <findings.yaml>` and a contract author writes a pass of items with `jaiship contract add-batch <workItemRef> --role <role> --from-file <writes.yaml>`. Each call builds one operations list, runs the one `state apply` transaction and lands one commit carrying every allocated identifier, so a round or a pass costs one tool call and one commit instead of one per item; the single-item verbs stay for one-off use. The reviewer, readiness-reviewer, contract-author and pm definitions name the batch verbs as the default and state the message they produce, and the generated Claude Code plugin mirrors that instruction. The verbs and their transaction are specified in [Finding Life Cycle](feature-finding-lifecycle.md) and [Change Contract](feature-contract.md).
- **Reader surface and earned rounds (F-14):** The pre-code reader (`readiness-reviewer.md`, the `pre_code_read` state, the `pre-code-reader` bundle role) reproduces the ticket's reported behavior and facts before it judges the artifacts, and records what it could not reproduce as a gap. A flagged or phased change reads here; a light change — no active flag, fewer than three phases, no decision needing a record — runs no pre-code reading, and its coder is its first reader from a bundle that carries the ticket and the card. A further reading round is earned only by a round that carried a material finding and is requested through `review rounds allowed` before it starts. The reviewer requests mutation rather than editing a file: `obligation mutate <ref> --id PROOF-<nn> [--fault-set <name>] --role reviewer` runs the obligation in a copy under the command policy and records one host-local result, leaving the source tree, the contract and the capsule unchanged; a survived mutation is a `coverage` finding. A material finding in `design`, `contract`, `security` or `data` names the flag it earns, that flag's add-ons and the `contract classify` command, which the PM applies; a material `code` finding on an unflagged surface is a `process` finding; a `useful` or `cosmetic` finding, and a severity word alone, names no escalation. A second reviewer seat joins round 1 only for a change flagged `security`, on a model class different from the first seat's, and a second seat whose resolved model equals the first seat's is refused, naming the seat rows in the profile configuration. The generated plugin mirrors every one of these prompts, and the roster stays at 24 agents and 18 commands.

### Definition Layout and Wholly-V2 Frontmatter

The definition directories are the harness's current plural layout:

- Agents: `.opencode/agents/<name>.md`, one file per agent, 24 files.
- Commands: `.opencode/commands/<name>.md`, one file per command, 18 files.
- File basenames are unchanged, so path-derived agent and command IDs are unchanged. No file sets `name`. The singular `agent/` and `command/` directories under `.opencode/` do not exist in this repository.

Every definition file is wholly V2. The harness reads a file as one format: a file that uses any of `permissions`, `request`, `system`, or `disabled` is read as V2, and its V1 fields are ignored. A file that keeps a V1 field beside a V2 key therefore loads in a mixed mode where the V1 field stops applying. The conversion removes the mixed mode entirely.

| V1 form | V2 form | Rule |
|---|---|---|
| `tools` map | `permissions` | One ordered rule per distinct mapped action; `bash`→`shell`, `task`→`subagent`, `write`/`patch`→`edit`; the last matching rule wins |
| `permission` map | `permissions` | Flattened in declared order and appended after the `tools` rules |
| `prompt` | `system` | Rename; the Markdown body already is the system prompt |
| `disable` | `disabled` | Rename |
| `maxSteps` | `steps` | Rename |
| `variant` | joined into `model` as `provider/model#variant` | — |
| `temperature`, `top_p`, `reasoningEffort`, `textVerbosity`, `effort` | dropped | Inert today (see below) |
| command `subtask` | command `subagent` | Same boolean; the V2 native name |

Two V1 declarations collapse to one V2 `edit` action. When they disagree, the conversion keeps the effect the harness's V1 translation already yields — for `image-generator`, `write: true` beside `edit: false` resolves to `edit deny`, and the conversion preserves that resolved denial rather than widening it to allow. The `ceo-assistant` ordering is load-bearing and preserved exactly: the `subagent *` deny precedes the `subagent external-researcher` allow, and inside each of `read` and `edit` the secret-file denies precede the `*.env.example` allow.

**Sampling fields are inert.** Under the supported harness the V1 sampling fields (`temperature`, `top_p`, `reasoningEffort`, `textVerbosity`, `effort`) are preserved in the agent's inert `request.body` but are not sent with model requests; active sampling lives only on a model variant. The repository binds each agent's model at runtime from the committed configuration's per-agent variable reference, and appending a variant would change that binding. The fields are therefore dropped, and dropping them changes no model request. `steps` is a current field and stays.

### How the Definitions Are Installed and Updated

The definitions are installed to the harness's global agents and commands directories — `agents/` and `commands/` under the harness configuration root, which is `OPENCODE_GLOBAL_DIR` when set, otherwise `<home>/.config/opencode` — by the product's own `install`. One command installs both the compiled artifact and the definitions from the running build's revision. The definitions source is the running artifact's own checkout, accepted only when its current commit equals the running commit and the checkout's path-scoped status over `.opencode/agents` and `.opencode/commands` is empty, ignored files included; a source at another commit reports `revision-mismatch`, a source carrying uncommitted definition edits reports `source-dirty`, and neither installs a definition.

The step copies by name and deletes nothing: each source `*.md` is compared with the same-named destination entry, only differing content is written, and no other destination entry is renamed or removed. A same-named symlink or directory is reported `blocked` and not followed. The installed revision is recorded in the install record — the commit, the sorted names, a rollup digest, and the install instant — and install status reports it: `current`, `stale`, `modified`, `unknown`, or `absent`, with the repair command on every non-`current` condition. `install status` reads only the record and the destination and writes nothing, and no definitions condition adds an error identity or changes the exit code.

The shell installer keeps a bootstrap seed for a host that has no product yet: it copies the same sources to the same destination by name and deletes nothing, and a later `install` adopts or replaces the seed and records its revision. The [Local Install guide](../../guides/local-install.md) states the operator cadence.

### The V1-Frontmatter Invariant

A deterministic repository check, `scripts/checks/v1-frontmatter.ts`, is the gate that prevents a V1-format file from reappearing. It scans `.opencode/agents` and `.opencode/commands` recursively for every `*.md` and refuses any file that still carries a V1-format key of its file class (agents: `tools`, `permission`, `prompt`, `disable`, `maxSteps`, `temperature`, `top_p`, `reasoningEffort`, `textVerbosity`, `effort`, `variant`, `subtask`; commands: `subtask`, `variant`). Detection reads the parsed top-level frontmatter keys, including YAML merge keys (`<<`) expanded exactly as the harness expands them, so a nested `claude.model` is not a key of the file while a V1 key merged into the map is. It is non-vacuous: an absent or empty scan root is a finding, a surviving singular definition directory is a finding, and a definition frontmatter carrying a `<<` merge key is a finding, because a merge key only hides a key. Findings sort by path, then line, then key, and two runs on the same tree are identical; it needs no network and no harness binary.

The invariant is a repository check, not a product surface. It adds no row to the product error table, changes no product error identity, and changes no result-contract page; its failure labels appear only in its own stderr and its tests. It runs once in the aggregate `pnpm check` chain immediately after the prompt-conformance scan, and as its own step in the CI `ts-invariants` job, with no bypass. A committed mutation test copies the tree, injects one V1 key into one agent and one command, and asserts exactly those two findings.

Because the gate fails on a V1 key and the conversion produces no V1 key, **no declared restriction can be silently lost**: a file that regresses to V1 fails the gate, and a file that mixes the formats is caught by the fixture below.

### The Harness-Resolution Fixture

The invariant and the static test cannot prove that the harness's loader applies the declarations. A reference-host harness-resolution fixture does. It is delivered in three parts under `scripts/checks/agent-resolution/`:

- `compare.ts` — the pure comparator/validator; it takes the resolved-agents JSON, the committed golden, the scratch home, and the copied definition bodies, and returns findings. No I/O, no harness invocation.
- `fixture.ts` — the runner. It creates its own scratch project under `--scratch` (fixed POSIX default `/tmp`, independent of `TMPDIR`), points `HOME`, the `XDG_*` roots, and `OPENCODE_DB` at scratch directories so neither the developer's global configuration nor the checkout's own configuration is read, copies `.opencode/agents`, always writes a synthetic `control.md` (mode `all`, no `permissions`), invokes `opencode --standalone debug agents`, parses the output, calls the comparator, writes the filtered evidence artifact, and implements the exit contract. It refuses (exit 3) any `--scratch` root inside the repository or under an ancestor `.opencode`.
- `tests/checks/agent-resolution-fixture.test.ts` — the CI-visible mutation proof for the comparator: six distinct failing arms (removed rule, V1-fields-ignored skeleton, dropped file/roster, ambient id, changed mode, changed body) and one passing corner (*N* = 0 equals control, the guard against `slice(-0)`).

The declaration source is the committed golden `tests/fixtures/agent-permissions/roster.json`, never the file under test. The fixture sits in a subdirectory so the CI topology scan and the aggregate chain do not require it, exactly as the `scripts/checks/changeset/` classifier subdirectory is outside that scan; it is a reference-host acceptance step, not part of `bun test` discovery or `pnpm check`, because CI carries no harness binary. It covers agents only: `opencode --standalone debug agents` exposes no command resolution surface, so command `subagent` equivalence is proven by the static test and the harness contract.

The declaration oracle compares three slices for a custom agent with *N* > 0 declared rules: `resolved.slice(0, 4)` equals the control's 4-rule prefix; `resolved.slice(4, 4 + N)` equals the golden's ordered expected rules after normalizing the scratch home prefix to `~` on both sides; and `resolved.slice(4 + N)` equals the control's 2-rule tail. For *N* = 0 the whole array equals the control's. The comparison never uses `slice(-N)`, because `slice(-0)` returns the whole array; the `N = 0` corner is the guard against that. Effects are compared as `effect` values (`allow`, `deny`, `ask`), not V1 booleans. The mode, `hidden`, and `steps` are compared against the golden as well, and the trimmed `system` is compared against the body of the definition file copied into the scratch project. The exit contract is `0` green, `1` mismatch, `2` harness binary missing (the only skippable arm, under `--allow-skip`), and `3` for an invocation, parse, timeout, `--scratch`-refusal, non-matching `--mutate` target, or surviving-process failure, never skippable.

**Verified harness skeleton (reference host, `opencode v2.3.2`).** `opencode --standalone debug agents` works before and after the subcommand, exits 0, writes no stderr, and leaves no process. A native-V2 synthetic agent declaring *N* rules resolves `4 + N + 2`: the 4-rule default prefix (`*|*|allow`, `read|*.env|ask`, `read|*.env.*|ask`, `read|*.env.example|allow`), the *N* declared rules in order, then the 2-rule harness-fixed tail (`browser|*|deny`, `skill|browser|deny`). A control agent with no `permissions` resolves exactly the 6 prefix+tail rules. `~/.kube/*` resolves to `<scratch HOME>/.kube/*`. The isolated resolved id set for a scratch project holding the 24 definitions is the 24 plus the 7 built-ins (`build`, `compaction`, `explore`, `general`, `plan`, `summary`, `title`), and the fixture adds the synthetic `control`; `build` and `plan` carry extra rules, so the prefix/tail assertion applies to custom agents only.

Two mixed-format behaviours are verified harness facts:

- **V1 `tools` beside a V2 key.** The harness reads the file as V2, ignores its V1 fields, and the agent still resolves with only the 6-rule skeleton. The fixture then exits 1 on the declared block, naming the agent and the first golden rule it did not load.
- **A singular `permission:` key holding an array.** The harness drops the whole file, exits 0, and logs only a warning. The fixture exits 1 on the missing roster agent.

Both behaviours are why a declaration, not only a file, is compared.

### The Two-Layer Model-Configuration Mechanism (F-5) — must be understood precisely

Model assignment is split across two **independent** layers. Conflating them is a common, hard-to-debug mistake.

| Layer | Where | What it controls | Mechanism |
|-------|-------|------------------|-----------|
| **Claude-Code build-time hint** | `.opencode/agents/*.md` frontmatter `claude.model` (`opus` \| `sonnet` \| `haiku`) | Which model the *generated* Claude Code plugin assigns to that agent | Consumed by `scripts/build-claude-plugin.sh`, which reads `claude.model` (defaulting to `sonnet`) and writes a `model:` line into `.ados-claude/agents/<name>.md` |
| **OpenCode-effective runtime model** | OpenCode config files (`opencode*.jsonc`) | Which model actually runs the agent under OpenCode at runtime | Per-agent `agent.<name>.model` keys in the OpenCode config layer |

Key facts (authoritative: `.opencode/opencode.jsonc`, [doc/guides/opencode-model-configuration.md](../../guides/opencode-model-configuration.md), [AGENTS.md](../../../AGENTS.md) "Multi-tool support"):

- **OpenCode ignores the `claude:` frontmatter key entirely.** The `claude.model` hint has no effect on OpenCode runtime behavior; it is consumed only by the build script that generates the Claude Code plugin.
- **In this repo, `.opencode/opencode.jsonc` carries a per-agent `model` entry for every roster agent, and every value is a variable reference.** Each entry is `{env:OC_JAISHIP_AGENT_<AGENT>_MODEL}`, the product variable that the delivery's seat binding supplies per lane; no entry carries a model literal. The same document also customizes per-agent *tool access* (e.g. enabling `github*` tools for `pm`, `pr-manager`, `reviewer`, `review-feedback-applier`).
- **The OpenCode-effective model assignment lives in the OpenCode config layer** (merged across remote → user-global → product → env, per [opencode-model-configuration.md](../../guides/opencode-model-configuration.md)). In this repo the repository file names the variable, the delivery supplies its value from the nominated profile, and a repository invariant recomputes the whole block and fails the quality gate on a literal, a legacy seat-family name, a missing entry, or a mistyped name ([Provider Profiles](feature-provider-profiles.md#configuration-model), [Dispatch Engine](feature-dispatch-engine.md#binding-coverage)).
- **The two concerns are independent:** changing `claude.model` in an agent prompt changes the generated Claude Code plugin's model; it does **not** change the OpenCode runtime model (and vice versa).

> **Do not** write a model literal into `.opencode/opencode.jsonc`. Every per-agent `model` value is a reference to that agent's own product variable, and the block is a repository truth the invariant recomputes. A literal, another agent's variable, or a legacy seat-family name fails the gate.

### No-Hand-Edit Discipline (F-6)

To change an agent, command, model assignment, or plugin behavior:

1. Edit only `.opencode/agents/*.md` or `.opencode/commands/*.md` (the source).
2. Run `scripts/build-claude-plugin.sh` to regenerate `.ados-claude/`.
3. Commit source **and** generated output **together** (the 1:1 invariant).
4. CI verifies the generated plugin is current and fails if stale.

Never hand-edit `.ados-claude/**`. Generated files include comments naming their source and regeneration command — treat those as authoritative. See [feature-claude-plugin-generation.md](feature-claude-plugin-generation.md) for the full generation contract.

### Delivery-integration invariants (F-9)

The lifecycle prompts are product code and follow these invariants. They are machine-checked, not prose-only.

- **Commit path.** Lifecycle commits route through the `commit` primitive, directly or through the thin `@committer`, which only invokes `commit`. No lifecycle prompt teaches `git add`, `git commit`, `git reset`, `git stash`, or `git rebase`; read-only git inspection (`status`, `diff`, `log`, `rev-parse`, `branch --list`) stays allowed. PR/MR creation and the workflow's own pre-PR push stay with `@pr-manager`; the lane's own last evidence commit is pushed by the prompt-required `push <ref>` command at `pr_creation`, which the `pm` definition and the built lifecycle prompt both instruct.
- **Lifecycle state.** Lifecycle state is written only through the `workflow` family; progress is a `step.done` event over the step identifier, and no prompt writes `started`, `completed`, or `phases.pr_creation.url`. The PR URL is a pm-notes `notes:` entry.
- **Typed blockers.** Lanes and the coordinator use `blockers publish`/`list`/`answer`; the pm-notes `blockers:` collection is not an agent write target.
- **Typed working state.** The PM records and closes open blockers, questions, owner gates and decisions with `blockers add`/`clear`/`list`/`publish`/`answer` and `decisions add`/`close` over the change-folder open-items store, and repairs a non-canonical file with `state repair` after `lint --open-items` reports it; the pm-notes `blockers:`, `open_questions:` and `decisions:` collections are not agent write targets, and the store is written only through the one write transaction ([Typed Open-Items Store](feature-open-items-store.md), [Change Write Transaction](feature-change-write-transaction.md)).
- **Plan progress.** Plans carry no `tasks` key and no progress log; plan-phase progress is a pm-notes `notes:` entry.
- **Allowed command set.** Prompt-required invocations are the entrypoint's composed set of forty families — `status`, `brief`, `queue`, `lanes`, `blockers`, `commit`, `lint`, `plan`, `verify`, `merge`, `closeout`, `spend`, `retro`, `dispatch`, `coordinator`, `daemon`, `projects`, `repos`, `events`, `board`, `ceremony`, `steer`, `metrics`, `supervise`, `products`, `clones`, `install`, `loop`, `provider`, `push`, `state`, `decisions`, `contract`, `preflight`, `sync`, `context`, `step`, `workflow`, `review` and `obligation`, with `obligation` last — plus the retained `scripts/deliver-ticket.sh` and `scripts/ceo-loop.sh`. The composition carries no `phase` family. The resident daemon is claimed through its mounted lifecycle family.
- **Lane-side push.** The `pm` definition's `pr_creation` step orders pull request → pm-notes URL note → `workflow next <ref>` records the `pr` completion → `push <workItemRef>` → `sync <workItemRef> --check` → the final message → stop, and the built lifecycle prompt carries one sentence stating the same rule. The push follows the state completion so the commit pushed is the lane's actual last commit; the final message names the pull request URL, the push outcome, the sync outcome, and the CI decision label, names the cause on a refusal, and never claims the branch is on the remote; the lane never retries, forces, authors a commit, or reopens a phase. Both surfaces are asserted separately by the repository's own check, and the command's grammar, resolution, and answer contract are the [push reference page](../../planning/oss-tooling/milestones/m4/commands/push.md).
- **Sync-first tail.** The same `pr_creation` step runs `sync <workItemRef>` before the pull request, and the built lifecycle prompt carries the same rule. The step keys the evidence sequence on the answer's `consumed` member — never on `iteration` — so when the lane's `dispatch.lane-sync` family records a consumed iteration (this invocation completed a merge, or an earlier one did) and no pull request exists yet, the lane re-runs the post-sync commit-range gate over the current range, pushes the synced head with `push <workItemRef>`, and reads CI through `verify gates <workItemRef> --head <sha>` within `lane.ci-wait`, in that order, before the pull request. A never-synced lane whose answer is `up-to-date` with `consumed: false` runs none of the three and keeps the delivered tail. A gate `FAIL` or unresolved `ERROR`, a refused push, and a red, pending, or unknown CI each stop with no pull request; a CI read that reaches its bound names the `lane.ci-wait` remedy (raise it and re-run the tail; the lane is not re-synced). The command's grammar, refusals, and answer contract are the [sync reference page](../../planning/oss-tooling/milestones/m4/commands/sync.md).
- **Self-description.** Every prompt-required command has a `--help` surface and a reference page; see [CLI Entrypoint and Self-Description](feature-cli-entrypoint.md).
- **Changeset before the first gate run.** The delivery surfaces state one order: a delivery adds its changeset before its first gate run, so a plan phase that edits release-affecting surface is not failed by a missing changeset after a battery run. `@coder` carries it as a delivery obligation, `/run-plan` as the per-plan-phase instruction, and `/check` and `/check-fix` as the response to a failed changeset pre-check — add the changeset and re-run rather than investigate it as a test failure. The four surfaces state the same rule in their own register, the generated Claude Code counterparts carry the same instruction as their sources, and the human lifecycle guide states it in exactly one sentence inside its `### 6) delivery` section. `@runner` stays a neutral executor and carries no guidance rule: it runs what it is told, and the pre-check's own message names the cause and the remedy. Every command it runs is one foreground blocking call: no `run_mode` input, no background mode, no `.pid` artifact, no log-tail and no kill follow-up, a report bounded at 1,500 characters that names the log path, and an output status of `SUCCESS` or `FAILED` only. The boundary, the pre-check's three exits, and the presence-versus-shape split are specified in [Quality Gates and PR/MR Workflow](feature-quality-gates-and-pr.md); the durable decision is [TDR-0083](../../decisions/TDR-0083-release-gate-docs-only-boundary-by-changed-paths.md).

### Prompt and document conformance (F-9)

Five deterministic checks enforce the invariants and keep them from decaying after a change lands.

| Check | Scope | Failure |
|---|---|---|
| `scripts/checks/prompt-conformance.ts` (`pnpm check:prompt`) | Every `.md` under the declared scan roots `.opencode/agents` and `.opencode/commands`, plus the required/forbidden phrase inventory in `tests/fixtures/prompt-inventory/lifecycle.json` | A non-negated line matching a rule, a missing required phrase, a forbidden literal, or a retired literal from `tests/fixtures/prompt-inventory/retained-retired.json` |
| `scripts/checks/v1-frontmatter.ts` | Every `*.md` under `.opencode/agents` and `.opencode/commands`, recursively; non-vacuous on an absent or empty root and on a surviving singular directory | A V1-format key in a converted file, or a legacy/missing layout root |
| `scripts/checks/help-guide-coverage.ts` (`pnpm check:help`) | The `PROMPT_REQUIRED_COMMANDS` set against `tests/fixtures/help-guide/coverage.json` — its `commands` list, its `referencePages` list, and its additive `targets` inventory of six targets on five families (`brief`, `step`, `lint`, `spend`, `state`), each carrying a phrase and the option tokens it `requires` — and one reference page per command, resolved through the per-command page root: the M1 pages under `doc/planning/oss-tooling/milestones/m1/commands/` (which also serve the `provider` family), the `verify-change` page for `verify`, the M2 pages under `doc/planning/oss-tooling/milestones/m2/commands/` for `projects`, `repos`, `events`, `board`, `ceremony`, `retro`, `steer`, `metrics`, and `supervise`, the M4 pages for `products`, `clones`, `install`, `loop`, `push`, and `sync`, and the M6 pages under `doc/planning/oss-tooling/milestones/m6/commands/` for `state`, `step` and the other M6 families. Each target's phrase is matched in its exact one-segment family help entry and in the page that family resolves to, and each token in the row's `requires` list must be a declared option token in that entry's options. | A missing command row, a missing page, a page without `--help` or `--version`, a missing entrypoint page, an inventory row naming a non-prompt-required command, or — for the `targets` inventory — an unknown family, a phrase absent from its exact one-segment family help entry or from the page that family resolves to, or a `requires` token that is not a declared option token |
| `tests/checks/doc-conformance.test.ts` | The change spec's §16.1.1 stale/required phrase table (the single source for named phrases) over the affected `doc/spec/features/**` pages, plus the reconciled guides, man page, and reference pages | A stale phrase still present or a required current-truth phrase missing |
| `tests/checks/seat-prompts-name-state.test.ts` (TC-03) | Every definition under `.opencode/agents` plus the built lifecycle prompt text | A missing state-stanza marker (the change-folder typed stores, `~/.jaiship-state/**`, `.ai/memory/**`, `.ai/local/**`), a missing no-outside-search sentence, or an instruction to search for state outside the change-folder discovery path and the product roots |

The prompt rules reject plan progress (`plan.no-progress`), hand-edited phase state (`phase.no-hand-edit`), a written `phases.pr_creation.url` (`phase.no-pr-url-write`), raw git writes (`git.no-raw-write`), and platform merge or PR-list discovery (`retired.platform`). A line that is a negation — containing `never`, `not`, `do not`, `don't`, `must not`, or `no` — is allowed, so a prompt can teach the prohibition itself. The scan is deterministic and non-vacuous: identical trees yield identical findings, and a mutated fixture fails.

**Declared containment residuals (#468).** The committed lane permission block confines only a lane's read, grep and edit tools; no prompt or seat claims containment for the rest. The reference-host check on harness `2.3.2` refuted the other classes: a live `bash: find / -maxdepth 2 -name passwd` succeeded and returned `/etc/passwd`; an external `glob /etc/*.conf` returned `0 matches` with no refusal and no directory named; the harness exposes no list tool; and the withdrawn `lane.tool-call-bound` running-part read has no source because `session_part` holds 0 rows with live data in `session_message`. #468 tracks each residual.

The prompt-conformance and help/guide-coverage scans run as standalone `bun run` steps before the aggregate `pnpm check` stage in the TypeScript CI job, and the doc conformance suite runs with the workspace tests. The V1-frontmatter invariant runs in the aggregate chain immediately after the prompt-conformance scan and as its own step in the CI `ts-invariants` job. A new prompt or command must satisfy the scan, and a new prompt-required command must add its reference page and coverage row before merge.

### Milestone-attachment check (F-10)

The milestone rules the prompts carry are observed by a repository-local issue-event check. It is not one of the offline conformance scans and does not enter `pnpm check`.

| Check | Scope | Failure |
|---|---|---|
| `.github/workflows/ticket-milestone-check.yml` + `scripts/checks/milestone-attachment{,-runner,-github}.ts` | The seven issue events (`opened`, `edited`, `labeled`, `unlabeled`, `milestoned`, `demilestoned`, `reopened`) on a `change` issue, evaluated by a pure core to one of five verdicts; the manual advisory sweep on `workflow_dispatch` | A tracker write outside the closed set, a second comment, a flag on a milestone-present or exempt issue, or any tracker call reachable from the aggregate gate; the workflow is audited by `tests/checks/milestone-workflow.test.ts` and `tests/checks/milestone-gate.test.ts` |

The workflow is non-blocking: it is not a required status, and a failed run blocks nothing. Job permissions are limited to `issues: write` and `contents: read`, every action is SHA-pinned, and no secret is referenced. The rule and its decision table are specified in [Milestone Governance](feature-milestone-governance.md).

### Edge Cases & Error Handling

- **Changing one agent's output format may break a downstream consumer.** Mitigated by tuning related tools together and testing through a real delivery.
- **Adding a new tool requires updating the inventory** ([.opencode/README.md](../../../.opencode/README.md) and [AGENTS.md](../../../AGENTS.md)).

## Technical Architecture & Codebase Map

### Core Components

| Path | Component | Responsibility |
|------|-----------|----------------|
| `.opencode/agents/*.md` | Agent definitions (source) | One prompt per agent; wholly-V2 frontmatter (`description`, `mode`, `claude.model`, `permissions`) |
| `.opencode/commands/*.md` | Command definitions (source) | One prompt per command; thin entry points delegating to agents; `subagent` in place of `subtask` |
| `.opencode/opencode.jsonc` | Repo OpenCode config | `default_agent`, MCP, per-agent **tool access** customizations, and the per-agent `model` map whose every value is that agent's own product variable reference (no literal) |
| `.ados-claude/**` | Generated Claude Code plugin | Build artifact; never hand-edited; regenerated by `scripts/build-claude-plugin.sh` |
| `.opencode/README.md` | Inventory | Agent/command listing + conventions |
| `.opencode/agents/toolsmith.md` | Toolsmith agent | Author/tune agents, commands, skills |
| `scripts/checks/prompt-conformance.ts` | Prompt invariant scan | Rule regexes, required/forbidden phrase inventory, retired-literal scan |
| `scripts/checks/v1-frontmatter.ts` | V1-frontmatter invariant | Closed per-class V1 key set, non-vacuity on absent/empty roots and surviving singular directories |
| `scripts/checks/agent-resolution/{compare,fixture}.ts` | Reference-host harness-resolution fixture | Pure comparator plus the isolated harness runner; proves the loaded effect equals the declaration |
| `tests/fixtures/agent-permissions/roster.json` | Golden declaration roster | Pre-migration `mode`, V1 `tools`/`permission` maps, and expected ordered V2 rules per agent |
| `scripts/checks/help-guide-coverage.ts` | Help/guide matrix | Prompt-required set and per-command reference pages, plus the additive `targets` inventory of six targets on five families |
| `tests/fixtures/prompt-inventory/` | Scan fixtures | `lifecycle.json`, `allowed-commands.json`, `retained-retired.json`, mutation controls |
| `tests/fixtures/help-guide/coverage.json` | Coverage fixture | The `help.coverage.v1` inventory: `referencePages`, `commands`, and the third member `targets` (six rows, each a family, a phrase and its `requires` tokens) |
| `tests/checks/doc-conformance.test.ts` | Current-truth scan | The §16.1.1 phrase table over specs, guides, man page, and reference pages |
| `scripts/checks/milestone-attachment.ts`, `scripts/checks/milestone-attachment-runner.ts`, `scripts/checks/milestone-attachment-github.ts` | Milestone-attachment evaluation | Pure ordered evaluation core, port-injected runner, and the sole network-capable GitHub adapter; repository-local, not in the install set or the aggregate chain |
| `.github/workflows/ticket-milestone-check.yml` | Issue-event enforcement | Seven issue events plus a manual advisory sweep; least privilege; SHA pins; never blocks delivery |

## Non-Functional Requirements

| ID | Category | Requirement | Threshold |
|----|----------|-------------|-----------|
| NFR-1 | Single source | `.opencode/` is the only place to edit tool definitions | Zero hand-edits to `.ados-claude/` |
| NFR-2 | Freshness | `.ados-claude/` is regenerated in the same commit as any `.opencode/` edit | 1:1 invariant; CI gate |
| NFR-3 | Config clarity | The two model-config layers are documented and not conflated | No model literal in `.opencode/opencode.jsonc`, and no claim that a per-agent model assignment there is anything but a product-variable reference |
| NFR-4 | Format totality | Every definition file is wholly V2 under the plural layout | Zero V1-format keys; no mixed-format file |

## Quality Assurance Strategy

### Testing Approach

| Level | Scope | Notes |
|-------|-------|-------|
| CI | Plugin freshness | `scripts/.tests/test-build-claude-plugin.sh` fails on stale `.ados-claude/` |
| CI | Prompt invariants | `bun run scripts/checks/prompt-conformance.ts` fails on a rule match, a missing required phrase, or a retired literal; `pnpm check` also runs it |
| CI | V1-frontmatter invariant | `bun run scripts/checks/v1-frontmatter.ts` fails on a V1-format key or a legacy/missing layout root; it runs in `pnpm check` after the prompt scan and as its own `ts-invariants` step |
| CI | Declaration surface | `tests/checks/agent-declaration-surface.test.ts` compares every agent file with the committed golden's `expectedRules` and fails by name on a removed declaration or a roster mismatch, without a harness binary; the golden's own V1 `tools` and `permission` maps are asserted by a CI test in the same suite |
| Reference host | Harness loading | `scripts/checks/agent-resolution/fixture.ts` resolves every repository agent through `opencode --standalone debug agents` in isolation and asserts the loaded effect equals the declaration; its comparator proof is `tests/checks/agent-resolution-fixture.test.ts` |
| CI | Help/guide coverage | `bun run scripts/checks/help-guide-coverage.ts` fails on a missing page, a page without `--help`/`--version`, or, for the `targets` inventory, an unknown family, a phrase absent from its exact one-segment family help entry or from the page that family resolves to, or a `requires` token that is not a declared option |
| CI | Current-truth phrases | `tests/checks/doc-conformance.test.ts` fails on a stale or missing phrase-table phrase |
| CI | Changeset-before-the-gate guidance | `tests/checks/changeset-lifecycle-guidance.test.ts` pins the phrase on the four sources and the four generated counterparts, and pins exactly one occurrence inside the guide's `### 6) delivery` section with none in its `**Delivery mode**` block; removing a phrase from a copy fails by name |
| CI | Committed binding block | `scripts/checks/harness-seat-binding.ts` (through `pnpm check` and the `ts-invariants` job) fails on a model literal, a legacy seat-family name, a missing roster entry, a mistyped name, a second discovered configuration, or an agent definition no profile binds |
| Manual | Model-config understanding | Read `.opencode/opencode.jsonc` + `opencode-model-configuration.md` |

## Dependencies & Risks

- **Depends on:** `scripts/build-claude-plugin.sh` (generation) and `@toolsmith` (authoring).
- **Risk:** Model-config conflation — mitigated by the two-layer table above, the committed binding block, and the invariant that recomputes it.
- **Risk:** Stale generated plugin — mitigated by CI freshness gate and the source+generated commit invariant.

## Related Documentation

- **System bootstrap:** [AGENTS.md](../../../AGENTS.md) — agent team, commands, "Multi-tool support", repo structure.
- **Tool inventory + conventions:** [.opencode/README.md](../../../.opencode/README.md).
- **Model configuration (mechanism):** [doc/guides/opencode-model-configuration.md](../../guides/opencode-model-configuration.md) — config precedence, agent override behavior, tier recommendations.
- **Repo config:** `.opencode/opencode.jsonc` (tool access, and the per-agent `model` map of product-variable references).
- **Toolsmith agent:** `.opencode/agents/toolsmith.md` (authoring/tuning tools).
- **Milestone governance:** [feature-milestone-governance.md](feature-milestone-governance.md) — the creation, intake, and issue-event rules the prompts carry.
- **Sibling spec:** [feature-claude-plugin-generation.md](feature-claude-plugin-generation.md) — the `.opencode/`→`.ados-claude/` build contract, idempotency, and CI freshness gate.
- **Entrypoint and help surface:** [feature-cli-entrypoint.md](feature-cli-entrypoint.md) — the executable bin, the composed prompt-required set, and the `--help`/`--version` contract.
- **Lane-side push surface:** [push reference page](../../planning/oss-tooling/milestones/m4/commands/push.md) — the `push <ref>` command the `pm` definition and the built lifecycle prompt instruct at `pr_creation`; its record, folded evidence, and `lanePush` status fact are in [feature-dispatch-engine.md](feature-dispatch-engine.md).
- **Composed delivery text and batch verbs:** [Quality Gates and PR/MR Workflow](feature-quality-gates-and-pr.md) specifies the `message pr` and `message landing` text; [Finding Life Cycle](feature-finding-lifecycle.md) and [Change Contract](feature-contract.md) specify `review finding add-batch` and `contract add-batch`.
- **Sync surface:** [sync reference page](../../planning/oss-tooling/milestones/m4/commands/sync.md) — the `sync <ref>` command the same `pr_creation` step instructs; its five answer values, the `dispatch.lane-sync` record, and the `behind` fact are in [feature-dispatch-engine.md](feature-dispatch-engine.md).
