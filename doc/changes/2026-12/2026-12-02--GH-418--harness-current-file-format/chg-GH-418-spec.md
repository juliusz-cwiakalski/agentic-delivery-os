---
change:
  ref: GH-418
  type: refactor
  status: Proposed
  slug: harness-current-file-format
  title: "M4-S47: Agent and command definitions move to the harness's current file format"
  owners: ["Juliusz Ćwiąkalski"]
  service: "delivery-os agent and command definitions, harness loading, generated Claude Code plugin, and the shell installer"
  milestone: "M4: Jaiship-native delivery"
  labels:
    - harness
    - agents
    - commands
    - refactor
    - installer
    - m4
  version_impact: minor
  audience: internal
  security_impact: low
  risk_level: medium
  dependencies:
    internal:
      - "the delivered two-layer model-configuration mechanism and the per-agent `{env:OC_JAISHIP_AGENT_<AGENT>_MODEL}` references (GH-422, TDR-0082)"
      - "the delivered agent and command inventory (25 agents, 20 commands) and the single-source-of-truth discipline"
      - "the delivered generated Claude Code plugin and its CI freshness gate"
      - "the delivered shell installer (`scripts/install.sh --global`) and the license-header script"
      - "the delivered repository invariant battery, the aggregate `check` chain, and the CI `ts-invariants` job"
      - "the delivered prompt, vocabulary, and seat-binding conformance checks and their pinned chain expectations"
    external:
      - "the supported opencode harness v2.3.2 inside the pinned 2.3/2.2 window; its file discovery, `debug agents` surface, and V2 frontmatter schema"
      - "the harness migration guidance for agent files, command files, permissions, and sampling fields"
---

# CHANGE SPECIFICATION

> **PURPOSE**: Move every repository agent and command definition to the harness's current directory layout and wholly-V2 frontmatter, and make the migration prove that no declared permission can be silently lost, by a CI-visible invariant, a CI-visible declaration test, and a reference-host harness-resolution fixture.

## 1. SUMMARY

The product ships 25 agents under `.opencode/agent/` and 20 commands under `.opencode/command/`, with V1 frontmatter that the supported harness (`opencode v2.3.2`) reads only through a translation it calls deprecated. A later edit that adds one V2-only field makes the harness read that whole file as V2 and silently ignore its V1 fields, including an allowlist that then stops restricting, with only a log line. No gate compares an agent's loaded permissions with what its file declares.

This change moves the definitions to `.opencode/agents/` and `.opencode/commands/`, converts each file wholly to V2 frontmatter, converts the shell installer and every in-repository path consumer, regenerates the Claude Code plugin, and reconciles current-truth docs. It adds one repository invariant that fails on any V1 frontmatter key under the new roots, one static CI-visible test that recomputes every declaration from a committed pre-migration roster, and one reference-host fixture that resolves every agent through the harness's own loader in isolation and asserts the loaded effect equals the declaration. Ruling C1 splits the installer criterion: this change delivers the shell installer's layout, detection, and help; the `install status` definitions-revision report is #415's and is recorded outstanding. Ruling C2 drops the inert sampling fields. Ruling C3 restates the ticket's literal "deny edit and shell" to the intent it serves and puts the permission proof in a fixture plus a static test.

## 2. CONTEXT

### 2.1 Current State Snapshot

Read-only inventory and harness probes were taken on 2026-12-02 against the checkout at `ece89cdad` and the installed `opencode v2.3.2`. They are evidence, not assumptions.

| Observation | Value |
|---|---|
| Agent definitions | 25 files under `.opencode/agent/`; all carry `description`, `mode`, and a `claude:` block |
| Agent modes | 22 `mode: all`; 3 `mode: subagent` (`ceo-assistant`, `committer`, `runner`); no `hidden` |
| `claude.model` hints | 11 `opus`, 12 `sonnet`, 2 `haiku` |
| V1 `tools` maps | 8 agents: `reviewer`, `readiness-reviewer`, `review-feedback-applier`, `pr-manager`, `toolsmith`, `external-researcher`, `image-generator`, `ceo-assistant` |
| V1 `permission` map | `ceo-assistant` only |
| V1 sampling fields | `temperature`, `reasoningEffort`, `textVerbosity` in 4 agents (`reviewer`, `readiness-reviewer`, `review-feedback-applier`, `toolsmith`); `effort` in `toolsmith`; commented `#variant: max` in `toolsmith` |
| Other V1 fields | none uses `top_p`, `maxSteps`, `prompt`, `disable`, `variant`, or `name`; `ceo-assistant` uses `steps: 150` (a current field) |
| Command definitions | 20 files under `.opencode/command/`; 19 carry `agent:` (`plan-change` has none); 13 carry `subtask` (12 `true`, `bootstrap` `false`) |
| Repository harness configuration | `.opencode/opencode.jsonc` is in supported V1 shape: top-level `agent` with 25 entries, top-level `tools` (`github*: false`), and per-agent `tools` for `pm`, `pr-manager`, `review-feedback-applier`, `reviewer` |
| Harness resolution | `opencode debug agents` resolves all 25 repository agents and exposes `permissions`, `request.body`, `mode`, `hidden`, `steps`, and `system`; V1 `tools`/`permission` are translated to permission rules and V1 sampling is preserved in the inert `request.body` |
| Ambient probe | the same probe listed 64 agents (25 repository, 7 built-in, 32 ambient) and every repository rule appeared twice, because the global and project definition copies both load; `opencode debug config` lists the global, workspace, and checkout configuration documents |
| Installed layout | the global install lands in `~/.config/opencode/agent/` and `~/.config/opencode/command/`; the plural `agents/`/`commands/` directories do not exist there |
| Path-reference sweep | 31 test files / 87 references, 16 script files / 63 references, 1 package file (`packages/cli/src/production.ts`) / 4 literals, 46 generated plugin files / 99 references, 14 spec pages / 90 references, 8 guides / 17 direct references plus the onboarding guide named by the doc register, plus root and handbook references (see §16.1) |

Cross-check against the delivered current truth:

| Delivered page | What it states today | Effect of this change |
|---|---|---|
| `feature-agents-and-commands.md` | `.opencode/agent/*.md` and `.opencode/command/*.md` are the single source; frontmatter is `description`, `mode`, optional `claude`; the two-layer model mechanism is pinned | The layout, frontmatter, and gate surfaces move to `agents/`/`commands/` and V2; the model mechanism is untouched |
| `feature-claude-plugin-generation.md` | The build reads `.opencode/agent/*.md` and `.opencode/command/*.md` and writes `.ados-claude/` | Source paths and generated source headers move; the generation contract is unchanged |
| `feature-install-lifecycle.md` §3.13 | The shell installers own repository artifacts; the lifecycle family owns the binary and `install status` | The shell installer's definitions destinations, detection, and help follow the new layout; the revision report stays #415's |
| `feature-local-code-review.md`, `feature-remote-code-review.md` | Reviewer and feedback-applier paths | Path references only |
| `feature-decision-making.md`, `feature-delivery-lifecycle.md`, `feature-external-researcher.md` | Path references to definitions | Path references only (`feature-cli-entrypoint.md` states no definition path and needs no change) |
| `AGENTS.md`, `CLAUDE.md`, `.opencode/README.md`, `README.md` | State the singular layout; `.opencode/README.md` says the repository deliberately uses singular folders; `CLAUDE.md` is a tracked symlink to `AGENTS.md` | All move to the plural layout; the "deliberately singular" statement is removed; the symlink follows `AGENTS.md` with no separate edit |

### 2.2 Pain Points / Gaps

- **Deprecated translation is the carrier.** The supported harness reads V1 frontmatter through a compatibility path. The repository's own definitions depend on that path for every permission and every preserved sampling value, so the product's security posture rides on deprecated behaviour.
- **A whole-file format switch with a silent allowlist loss.** The harness reads a file as one format. A file that uses any of `permissions`, `request`, `system`, or `disabled` is read as V2, and its V1 `tools`, `permission`, and `temperature` are ignored with only a warning in the log. Adding one V2 field to an agent that declares `webfetch: false` therefore stops enforcing that denial without a failing gate.
- **No declaration-versus-load comparison.** No check reads what a file declares and compares it with what the harness loaded. The only evidence today is a manual `opencode debug agents` run.
- **Path consumers are spread across five surfaces.** Scripts, the CLI's checkout roster read, tests and fixtures, the generated plugin, and docs all name the singular roots. A partial move silently disables a gate: an empty scan root passes, an absent definitions directory yields an empty roster, and a stale plugin header points at a file that no longer exists.
- **The installer is the adopter-facing edge.** It currently creates `~/.config/opencode/agent` and `command`. After the move it must create `agents` and `commands`, while deleting nothing, so an adopter's existing files and the prior directories survive.

## 3. PROBLEM STATEMENT

Because the repository's agent and command definitions are written in a deprecated V1 frontmatter that the harness translates silently, and no gate compares the declarations in a file with the permissions the harness loads, a single later edit that introduces one V2-only field can turn an allowlist off without failing any check, so the delivery system cannot prove that a review agent, the CEO's low-cost executor, or the external researcher still carries the restrictions its file declares.

## 4. GOALS

- **G-1**: Every agent and command definition lives under the harness's current layout and is wholly V2; no file mixes the two formats.
- **G-2**: The conversion preserves behaviour: the same 25 agent identities and modes, the same system bodies, the same 20 command names, agents, and templates, the same effective permission set for every declaration, and no model-binding change.
- **G-3**: A deterministic repository invariant fails the aggregate `check` and the CI `ts-invariants` job on any V1 frontmatter key under the new roots, and cannot pass vacuously.
- **G-4**: A reference-host fixture resolves every repository agent through the harness's own loader in isolation and proves the loaded permission effect equals the file's declaration; a CI-visible static test proves the same declaration surface without a harness binary.
- **G-5**: The shell installer, the generated plugin, every in-repository path consumer, and current-truth documentation follow the new layout in the same change.
- **G-6**: The migration is honest about what it does not deliver: the `install status` definitions-revision report is #415's, the repository harness configuration stays in its supported V1 shape, and CI cannot prove harness loading without the binary.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|---|---|
| Definition files in the current layout | 25/25 agents and 20/20 commands; zero files under the singular roots |
| Files with a V1 frontmatter key under the new roots | 0 |
| Declared permission rules preserved | 100% of the pre-migration declaration surface, recomputed rule-for-rule |
| Harness-loaded effects equal to declarations | 25/25 agents resolve; the declared block between the verified prefix and tail equals the golden |
| Path consumers still reading a singular root | 0 across scripts, package sources, tests, fixtures, and docs named in §16 |
| Generated plugin freshness | Rebuild is byte-identical; CI freshness gate green |
| Gate determinism | Two runs over the same tree produce identical findings |
| Behaviour change | 0 permission broadenings; 0 model-binding changes; 0 command-name changes |

### 4.2 Non-Goals

- **NG-1**: No new agent, command, capability, or authority; no change to any agent's instructions beyond the `toolsmith` authoring examples and path references.
- **NG-2**: No change to permission semantics; the migration changes representation only.
- **NG-3**: No model-variant or sampling restoration (ruling C2).
- **NG-4**: No `install status` definitions-revision work and no binary-install work (ruling C1; #415).
- **NG-5**: No conversion of `.opencode/opencode.jsonc` to the native V2 `agents`/`providers` shape.
- **NG-6**: No change to the two-layer model mechanism, the per-agent `{env:...}` references, the `claude.model` hints, or the supported harness window.
- **NG-7**: No deletion of files from an adopter's global configuration directory by the installer, including the prior singular directories; the explicit uninstaller may remove only the product's known files (DEC-12).
- **NG-8**: No rewrite of historical decision records or old change folders.
- **NG-9**: No change to the generated plugin's transformation contract beyond source paths and regenerated content.
- **NG-10**: No new network dependency in any gate.

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | Current directory layout for definitions | The harness's preferred V2 location; path-derived IDs are preserved by keeping basenames |
| F-2 | Wholly-V2 agent frontmatter | A file must never be read in a mixed mode where V1 fields are ignored |
| F-3 | Wholly-V2 command frontmatter | Commands carry `subtask`, a V1 name with a native V2 equivalent |
| F-4 | Permission mapping that preserves the declared effect | The security-relevant core; ordered V2 rules must reproduce every V1 declaration |
| F-5 | Sampling fields dropped with a stated equivalence | The fields are inert today; keeping them would require a model variant and change the binding |
| F-6 | V1-frontmatter invariant in the aggregate and CI gates | Prevents the next author from reintroducing V1 keys |
| F-7 | Reference-host harness-resolution fixture (`scripts/checks/agent-resolution/`) | Proves the loader actually applies the declarations |
| F-8 | CI-visible static declaration test | Proves the declaration surface without a harness binary |
| F-9 | Installer and uninstaller current layout; installer copies by name and deletes nothing, uninstaller removes only product files | Adopter-facing edge; the #415 split is explicit |
| F-10 | Generated plugin regenerated and fresh | The 1:1 invariant |
| F-11 | Path-reference sweep and non-vacuity guards | A stale path must fail a gate, not silently disable one |
| F-12 | Current-truth documentation reconciliation | The docs are the next author's source |
| F-13 | Repository harness configuration and model binding unchanged | Two independent layers that must not be "fixed" during the move |
| F-14 | Toolsmith authoring examples converted | Otherwise the next authored tool is V1 again |

### 5.1 Capability Details

#### 5.1.1 Target layout (F-1)

- Agents: `.opencode/agents/<name>.md`, one file per agent, 25 files.
- Commands: `.opencode/commands/<name>.md`, one file per command, 20 files.
- File basenames are unchanged, so path-derived agent and command IDs are unchanged. No file sets `name`.
- The singular `.opencode/agent/` and `.opencode/command/` directories do not exist in the checkout after the move. The move is a move, not a copy.
- The harness still discovers the singular directories for adopters; this change removes them only from this repository.

#### 5.1.2 Agent frontmatter conversion (F-2)

Each agent file is converted as one unit. The table is the complete conversion surface for the delivered fields.

| Field | V2 form | Rule |
|---|---|---|
| `description` | `description` | Unchanged |
| `mode` | `mode` | Unchanged; `all` and `subagent` are valid V2 modes |
| `hidden` | `hidden` | Unchanged; no file uses it |
| `steps` | `steps` | Unchanged; `ceo-assistant` keeps `steps: 150` |
| `claude` | `claude` | Retained as a non-harness build-time hint consumed only by the plugin generator |
| `tools` | `permissions` | One ordered rule per distinct mapped action; see §5.1.4 |
| `permission` | `permissions` | Flattened in declared order and appended after the `tools` rules; see §5.1.4 |
| `temperature`, `top_p`, `reasoningEffort`, `textVerbosity`, `effort` | dropped | Inert today; see §5.1.5 |
| `maxSteps` | `steps` | Rename; no file uses it |
| `prompt` | `system` | Rename; file bodies already are the system prompt; no file uses the field |
| `disable` | `disabled` | Rename; no file uses it |
| `variant` | joined into `model` as `provider/model#variant` | No file uses it |
| `subtask` | `subagent` | Not an agent field; rejected by the invariant if it appears |
| `permissions`, `request`, `system`, `disabled` | current V2 fields | Only `permissions` is introduced; `request`, `system`, and `disabled` are not |

#### 5.1.3 Command frontmatter conversion (F-3)

| Field | V2 form | Rule |
|---|---|---|
| `description` | `description` | Unchanged |
| `agent` | `agent` | Unchanged; 19 files carry it, `plan-change` does not |
| body | `template` | The Markdown body is the template; unchanged except `bootstrap`'s one `subtask` sentence (see below) |
| `claude` | `claude` | Retained for the plugin generator |
| `subtask` | `subagent` | Same boolean: 12 files `true`; `bootstrap` `false` |
| `model` + `variant` | `model#variant` | No file uses a separate variant |

Under the supported harness, a V1 `subtask: true` is already translated to background delegation, and the V2 native name is `subagent`. Renaming therefore changes no runtime behaviour. `bootstrap` stays explicit `subagent: false`, so it keeps running in the invoking session.

Body-level references are part of the conversion surface, not only frontmatter. `bootstrap.md`'s sentence “This command uses `subtask: false` because inception is multi-session and needs main conversation context.” becomes `subagent: false`; converting only the frontmatter would leave the body teaching the V1 field name.

#### 5.1.4 Permission mapping (F-4)

The mapping is ordered because V2 applies the **last matching rule**. The file order of the V1 map is preserved; the `permission` map, when present, is appended after the `tools` rules in its own declared order.

| V1 declaration | V2 rule | Note |
|---|---|---|
| `tools.<name>: true` | `{ action: <mapped name>, resource: "*", effect: allow }` | |
| `tools.<name>: false` | `{ action: <mapped name>, resource: "*", effect: deny }` | |
| `bash` | `shell` | V2 action rename |
| `task` | `subagent` | V2 action rename |
| `write`, `patch` | `edit` | V2 collapses edit, write, and patch into one action |
| `permission.bash.<resource>` | `{ action: "shell", resource: <resource>, effect: <effect> }` | |
| `permission.task.<resource>` | `{ action: "subagent", resource: <resource>, effect: <effect> }` | |
| `permission.edit.<resource>` | `{ action: "edit", resource: <resource>, effect: <effect> }` | Covers edit, write, and patch in V2 |
| Other `permission.<action>.<resource>` | `{ action: <action>, resource: <resource>, effect: <effect> }` | Action name unchanged |
| Two V1 keys collapsing to one action with the same effect | one rule | Emitted at the action's first declared position |
| Two V1 keys collapsing to one action with different effects | one rule carrying the **last declared** effect | Matches the harness's observed V1 translation; see the `image-generator` case below |

Delivered cases:

| Agent | V1 declaration | Converted rule sequence (after the harness base policy, and in the live repository after the repository configuration rules) |
|---|---|---|
| `reviewer`, `readiness-reviewer`, `review-feedback-applier` | `read/glob/grep/write/edit/bash: true`, `webfetch/skill: false` | `read allow`, `glob allow`, `grep allow`, `edit allow`, `shell allow`, `webfetch deny`, `skill deny` |
| `external-researcher` | `bash: false`, `read: true`, `write: false`, `edit: false`, `glob/grep: true`, `context7*/perplexity*/web-search*/deepwiki*: true` | `shell deny`, `read allow`, `edit deny`, `glob allow`, `grep allow`, the four allow rules |
| `image-generator` | `read/glob/grep: true`, `write: true`, `edit: false`, `bash: true`, `webfetch: false`, `skill: false` | `read allow`, `glob allow`, `grep allow`, `edit deny`, `shell allow`, `webfetch deny`, `skill deny` |
| `pr-manager` | `"github*": true` | `github* allow` |
| `toolsmith` | `read/glob/grep/write/edit/bash: true`, `webfetch: false`, `skill: true` | `read allow`, `glob allow`, `grep allow`, `edit allow`, `shell allow`, `webfetch deny`, `skill allow` |
| `ceo-assistant` | `tools`: `webfetch`, `websearch`, `web-search*`, `web_search*`, `question` false; `permission`: `bash` four denies, `task` deny-all + `external-researcher` allow, `read` deny list + `*.env.example` allow, `edit` deny list + `*.env.example` allow | `webfetch deny`, `websearch deny`, `web-search* deny`, `web_search* deny`, `question deny`, `shell sudo */doas */su */pkexec * deny`, `subagent * deny`, `subagent external-researcher allow`, the ordered `read` rules, the ordered `edit` rules |

The `ceo-assistant` order is load-bearing: `subagent *` deny precedes `subagent external-researcher` allow, and inside each of `read` and `edit` the secret-file denies precede the `*.env.example` allow. The conversion preserves that order exactly.

`image-generator` is the one case where the V1 declaration is internally inconsistent under V2: `write: true` and `edit: false` collapse to one `edit` action. The harness's V1 translation resolves it as `edit deny` (observed 2026-12-02). The conversion preserves that resolved effect; it does **not** widen `edit` to allow, which would grant a capability the loaded agent does not have today.

#### 5.1.5 Sampling fields dropped (F-5)

Under `opencode v2.3.2`, V1 sampling fields are translated into the agent's `request.body`. The harness preserves `request.body` but does not send it with model requests. Active sampling lives only on a model variant. The repository binds each agent's model at runtime from the committed configuration's per-agent variable reference; appending a variant would change the binding mechanism and risk unknown-variant resolution on an adopter's model.

Therefore `temperature`, `reasoningEffort`, `textVerbosity`, `effort`, their commented siblings, and `top_p` are dropped. The equivalence is stated in the spec and in the reconciled system page: **they are inert today, so dropping them changes no model request**. `steps` is a current field and stays. Restoring sampling as a model variant is out of scope (C2).

#### 5.1.6 The V1-frontmatter invariant (F-6)

A new deterministic repository check, `scripts/checks/v1-frontmatter.ts`, is the gate that prevents a V1 file from reappearing.

| Property | Contract |
|---|---|
| Scan roots | `.opencode/agents` and `.opencode/commands`, recursively, every `*.md` |
| V1 key set (agents) | `tools`, `permission`, `prompt`, `disable`, `maxSteps`, `temperature`, `top_p`, `reasoningEffort`, `textVerbosity`, `effort`, `variant`, `subtask` |
| V1 key set (commands) | `subtask`, `variant` |
| Detection | Top-level frontmatter keys as the harness reads them: parsed with YAML merge keys (`<<`) expanded, so a bare, quoted, flow-mapping or merged key is a key of the file while `claude.model` and similar nested keys are not |
| Non-vacuity | An absent or empty scan root is a finding; a singular `.opencode/agent/` or `.opencode/command/` directory is a finding; a definition frontmatter that carries a `<<` merge key is a finding, because it only hides a key |
| Determinism | Findings sorted by path, then line, then key; two runs on the same tree are identical; no network, no harness binary |
| Failure label (repo-internal) | `definition.frontmatter.v1-key` for a V1 key; `definition.layout` for a legacy directory, a missing/empty root, an unreadable frontmatter block, or a `<<` merge key |
| Message shape | `definition.frontmatter.v1-key: <path>:<line>: <key> is a V1 frontmatter key; convert the file wholly to V2` and a final `v1-frontmatter: <n> violation(s)`; exit 1 |
| Gate position | Once in the aggregate `pnpm check` chain adjacent to the prompt-conformance check, and as its own step in the CI `ts-invariants` job, with no bypass |
| Mutation proof | A committed test copies the tree, injects one V1 key into one agent and one command, and asserts exactly those two findings by path and key; the delivered tree is green |

The labels `definition.frontmatter.v1-key` and `definition.layout` are **repository-check labels only**. The invariant is a `scripts/checks` repository check: it adds no row to `packages/core/src/contracts/error-table.ts`, changes no product error identity, and changes no result-contract page or declared identity count. The labels appear only in the check's stderr output and in its tests; they are never emitted by the product CLI and are not part of the closed product error register.

The check complements, and does not replace, the existing prompt-conformance and vocabulary scans. Their roots move in the same change and gain an explicit non-vacuity assertion so an empty root fails rather than passing.

#### 5.1.7 The reference-host harness-resolution fixture (F-7)

The fixture proves what the invariant and the static test cannot: that the harness's own loader applies the declarations. It is delivered in three parts:

- `scripts/checks/agent-resolution/compare.ts` — the pure comparator/validator. It takes four inputs — the resolved-agents JSON, the committed golden, the scratch home, and the definition bodies copied into the scratch project — and returns findings. No I/O, no harness invocation.
- `scripts/checks/agent-resolution/fixture.ts` — the runner. It creates its own scratch project under the `--scratch` root (fixed POSIX default `/tmp`, independent of `TMPDIR`), points `HOME`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_STATE_HOME`, `XDG_CACHE_HOME`, and `OPENCODE_DB` at scratch directories, copies `.opencode/agents`, always writes a synthetic `control.md` (mode `all`, no `permissions`) into the selected `--project` (and into its own scratch project), invokes `opencode --standalone debug agents`, parses the output, calls the comparator, writes the filtered evidence artifact, and implements the exit contract. It rejects with exit 3, naming the offending ancestor, any `--scratch` root inside the repository or under an ancestor `.opencode`, and never uses `os.tmpdir()` unchecked. The post-run process check excludes the runner's own process tree, so a `--project` or `--scratch` path on the runner's command line cannot make it report itself. Arguments: `--scratch <dir>`, `--golden <path>` (default the repository golden `tests/fixtures/agent-permissions/roster.json`), `--project <dir>`, `--allow-skip`, and `--mutate <agent> <action> [resource] [effect]`. Invocation: `bun run scripts/checks/agent-resolution/fixture.ts [--scratch <dir>] [--golden <path>] [--project <dir>] [--allow-skip] [--mutate <agent> <action> [resource] [effect]]`.
- `tests/checks/agent-resolution-fixture.test.ts` — the CI-visible mutation proof for the comparator. It proves six distinct failing arms (removed rule, V1-fields-ignored skeleton, dropped file/roster, ambient id, changed mode, changed body) and one passing corner (*N* = 0 equals control, the behavioural guard against `slice(-0)`); a clean fixture passes. No harness binary, no network.

The runner sits in a subdirectory so `scripts/checks/ci-topology.ts`'s top-level scan and the aggregate chain do not require it, exactly as the `scripts/checks/changeset/` classifier subdirectory is outside that scan. It is still a repository check, and its comparator test runs under `bun test` in CI.

**Verified harness skeleton (2026-12-03).** On the reference host (`opencode v2.3.2`), `opencode --standalone debug agents` works both before and after the subcommand, exits 0, writes no stderr, and leaves no process. A native-V2 synthetic agent declaring 3 rules resolved 9: the 4-rule default prefix (`*|*|allow`, `read|*.env|ask`, `read|*.env.*|ask`, `read|*.env.example|allow`), the 3 declared rules in order, then the 2-rule harness-fixed tail (`browser|*|deny`, `skill|browser|deny`). A control agent with no permissions resolved exactly the 6 prefix+tail rules. `~/.kube/*` resolved to `<scratch HOME>/.kube/*`. The isolated resolved id set for a scratch project holding the 25 definitions is the 25 plus the 7 built-ins (`build`, `compaction`, `explore`, `general`, `plan`, `summary`, `title`); the fixture adds the synthetic `control` to that set. `build` and `plan` carry extra rules, so the prefix/tail assertion applies only to custom agents. A file that keeps V1 `tools` beside a V2 key is read as V2, its V1 fields are ignored, and the agent still resolves with only the 6-rule skeleton; a singular `permission:` key holding an array drops the whole file with exit 0 and only a log WARN. This skeleton is a verified harness fact and is re-evaluated whenever the harness changes.

| Property | Contract |
|---|---|
| Invocation | `opencode --standalone debug agents`, parsed as a JSON array; read-only; it makes no model request. `--standalone` is the port mechanism, so the CLI starts and stops its own service and no stray process survives |
| Isolation | The scratch root comes from `--scratch <dir>`, with fixed POSIX default `/tmp`, independent of `TMPDIR` and never `os.tmpdir()` unchecked. The runner rejects with exit 3, naming the offending ancestor, any root inside the repository or under an ancestor `.opencode`; the scratch project has no ancestor `.opencode`. `HOME`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_STATE_HOME`, `XDG_CACHE_HOME`, and `OPENCODE_DB` point at scratch directories; the fixture must not read the developer's global configuration or the checkout's own configuration |
| Declaration source | The committed golden `tests/fixtures/agent-permissions/roster.json`, never the file under test. `--golden` defaults to the repository golden; `--project` selects the scratch project, and the acceptance run creates its own |
| Parsed fields | `id`, `mode`, `hidden`, `steps`, `system`, `permissions`, and `description` for roster identity. Model resolution is ignored |
| Roster oracle | The resolved id set is a subset of the 25 golden ids, the 7 named built-ins, and the synthetic `control`; any other id is an ambient leak and fails. The control is excluded from the roster comparison. Presence is asserted first, so a dropped file can never pass as a silent *N* = 0 |
| Control oracle | The synthetic `control.md` (mode `all`, no `permissions`) resolves exactly the 4-rule default prefix plus the 2-rule fixed tail; the tail names `browser` and `skill browser` |
| Declaration oracle | For a custom agent with *N* > 0 declared rules: `resolved.slice(0, 4)` equals `control.slice(0, 4)`; `resolved.slice(4 + N)` equals `control.slice(4)`; and `resolved.slice(4, 4 + N)` equals the golden's `expectedRules` after normalizing the scratch home prefix to `~` on both sides. For *N* = 0, `resolved.permissions` equals `control.permissions`. Never `slice(-N)`, because `slice(-0)` returns the whole array. Effects are compared as `effect` values (`allow`, `deny`, `ask`), not V1 booleans |
| Body oracle | The resolved `system` equals the body of the definition file copied into the scratch project, after trimming |
| Steps oracle | The resolved `steps` equals the golden value when the golden declares it (`ceo-assistant` resolves `150`); when the golden does not declare it, the resolved value is `null` or undefined, and both are accepted |
| Mode oracle | The resolved `mode` equals the golden `mode`; `hidden` equals the golden value or `false`, and an absent resolved `hidden` counts as `false` |
| Mutation mode | `--mutate <agent> <action> [resource] [effect]` copies the repository definitions to a scratch project, removes exactly that rule from the named file, runs, and must exit 1 naming the agent and the rule; the golden is unchanged. A `--mutate` target that matches no declared rule is exit 3. Two mixed-format arms split: (a) V1 `tools` beside a V2 key — the harness reads the file as V2, ignores the V1 fields, the agent resolves, and the fixture exits 1 on the declared block naming the agent and the first golden rule it did not load; (b) a singular `permission:` array — the file is dropped, the agent is missing, and the fixture exits 1 on the missing roster agent |
| Exit contract | 0 green; 1 mismatch; 2 harness binary missing (the only skippable arm: `--allow-skip` prints a skip reason and exits 0); 3 harness invocation, parse, timeout, `--scratch` refusal, a `--mutate` target that matches no declared rule, or a surviving process under a scratch root, never skippable |
| Evidence | A filtered artifact for the 25 repository agents (id, mode, hidden, steps, prefix/tail skeleton, declared block) is recorded in the change folder with the harness version, date, and command |
| Not in the aggregate gate | The fixture is a reference-host acceptance step, not part of `bun test` discovery or `pnpm check`, because CI carries no harness binary |

The fixture covers agents only. `opencode --standalone debug agents` exposes no command resolution surface, so command `subagent` equivalence is proven by the static test and the harness migration contract, not by this fixture.

#### 5.1.8 The static declaration test (F-8)

CI cannot run the harness. A committed Bun test therefore proves the declaration surface from the files themselves.

| Property | Contract |
|---|---|
| Golden roster | A committed fixture records, per agent, the pre-migration `mode`, the V1 `tools` map, the V1 `permission` map, and the expected ordered V2 rules |
| Recompute | The test recomputes the expected rules from the golden's V1 maps using the §5.1.4 mapping (order preserved, `bash`→`shell`, `task`→`subagent`, `write`/`patch`→`edit`, collapse by last declared effect) |
| Compare | The test asserts the file's `permissions` array equals the recomputed array, and the file's `mode` equals the golden mode |
| Roster completeness | Every agent file has a golden entry and every golden entry has a file; a missing or extra entry fails by name |
| Non-vacuity | The golden contains at least 8 declaration-bearing agents and at least one sentinel rule per collapsed action (`edit allow` for the reviewers, `edit deny` for `image-generator` and `external-researcher`, `subagent external-researcher allow` for `ceo-assistant`, `github* allow` for `pr-manager`, `skill allow` for `toolsmith`) |
| Offline | No network, no harness binary; runs under `bun test` and in `pnpm check` |

The golden is the record of the delivered V1 declaration. Removing a declaration from a converted file, or deleting a golden entry, fails CI by name. This is the CI-visible half of ruling C3; the live fixture is the reference-host half.

#### 5.1.9 Installer (F-9)

The documented install path today is `scripts/install.sh --global`.

- The agent source is `.opencode/agents`; the command source is `.opencode/commands`.
- The global destinations are `~/.config/opencode/agents/` and `~/.config/opencode/commands/`.
- Repository detection probes the plural source directories, both for the script's own repository and for the installed repository.
- Help text names the plural global destinations and claims no local definition destination. `--local` installs repository docs and scripts only; it installs no OpenCode definition.
- Files are copied by name over the same-named destination. No other destination entry is removed, no stale definition is pruned, and the prior singular directories are left untouched.
- A second run over unchanged sources reports no updates and changes no bytes.
- `scripts/uninstall.sh` removes the product's known 25 agent and 20 command files by name from `~/.config/opencode/agents/` and `commands/`, and also from the prior singular `agent/` and `command/` directories when present. Its two by-name lists are completed to the delivered 25 agent and 20 command names. This is an explicit uninstall, not the installer's no-delete rule. It never removes a non-product file, and it removes nothing from a directory it cannot identify as the product's destination. `scripts/.tests/test-uninstall.sh` proves both layouts, a non-product file left untouched, and the bash suite green.

The `install status` definitions-revision clause is **not delivered**. It belongs to #415, which is open. The same split is recorded in §18 and in the phase-7 doc reconciliation.

#### 5.1.10 Generated plugin (F-10)

- The generator reads `.opencode/agents/*.md` and `.opencode/commands/*.md`.
- It regenerates 25 agent files under `.ados-claude/agents/`, 20 skill directories under `.ados-claude/skills/`, and the static manifest.
- Generated source headers name the new source path and the regeneration command.
- Every changed source file has its generated counterpart in the same commit (the 1:1 invariant); a second build is byte-identical; the CI freshness gate is green.
- The transformation contract is unchanged: `claude.model` still selects the generated model, defaults to `sonnet`, and the fixed `allowed-tools` list is unchanged.

#### 5.1.11 Path-reference sweep and non-vacuity (F-11)

Every in-repository consumer of the singular roots moves, except the uninstaller carve-out below. The sweep covers the five surfaces in §16.1 and adds four non-vacuity guards:

- Prompt conformance: its inventory roots and prompt paths point at the plural directories, and a declared root that is absent or empty is a finding, not a silent pass; its non-vacuity/coverage test asserts that all 45 definition files under the plural roots are visited, while the check's own success line stays as delivered.
- Vocabulary conformance: its governed markdown roots point at the plural directories, with the same absent-root protection.
- Seat binding: the checkout roster reads `.opencode/agents` and reports 25 identities; an absent or empty definitions directory is a finding, not an empty roster.
- CLI checkout roster: the dispatch admission read points at `.opencode/agents`; the existing behaviour that a missing directory is an empty source stays, but the composition path is the new directory, and a structure test asserts the 25 identities are seen.
- The sweep pattern is widened to `opencode/(agent|command)([^a-zA-Z]|$)` as well as `.opencode/agent/`, so the global-directory form in the installer, uninstaller, and their suites is visible rather than silently clean.
- Uninstaller and fixture carve-out: the only permitted carriers of a singular destination are (a) the invariant and its own test as detectors, (b) `scripts/uninstall.sh` and `scripts/.tests/test-uninstall.sh` as by-name removal targets, and (c) test fixtures of a singular layout — so far `scripts/.tests/test-install.sh`, whose singular-only mock source layout is the detection negative control and whose prior singular destination entry is the NG-7/NFR-9 survival fixture. Every singular reference in (c) is a fixture/assertion, never a source read. A source read of a singular definition root remains a violation.
- Body and prose references: `bootstrap.md`'s `subtask: false` sentence, `.opencode/README.md`'s “prefer `subtask: true`”, `doc/guides/adding-tool-support.md`'s `subtask: true` example, `feature-remote-code-review.md` and `feature-bootstrapper.md`'s statements, and `toolsmith`'s rule, step phrase, and two examples all move to `subagent`; `ceo.md`'s two protected-path literals move to the plural layout; a generic “subagents/subtasks” mention that names no field may stay.

#### 5.1.12 Documentation reconciliation (F-12)

Phase 7 reconciles the current-truth pages listed in §16.1 and the §16.1.1 phrase table: the layout, the frontmatter fields, the migration and the inert-sampling rule, the new invariant, the fixture, the installer destinations and the #415 split, and the plugin source paths. `AGENTS.md` (with its tracked `CLAUDE.md` symlink), `README.md`, and `.opencode/README.md` are repository-level layout statements and are reconciled in the same change. Historical decision records and old change folders are not rewritten.

#### 5.1.13 Configuration and binding unchanged (F-13)

`.opencode/opencode.jsonc` stays byte-identical. Its top-level `agent` map of 25 `{env:OC_JAISHIP_AGENT_<AGENT>_MODEL}` references, its top-level `tools` (`github*: false`), and its per-agent `tools` entries for `pm`, `pr-manager`, `review-feedback-applier`, and `reviewer` are not touched. The 25 `claude.model` hints are not touched. No variant is appended. The supported harness window (`2.3` plus `2.2`) is unchanged.

The configuration remains a supported V1-shape document that the harness normalizes without a warning. The new invariant checks definition files only. If a later change moves the configuration carrier, it must move the invariant and this system-spec statement with it.

#### 5.1.14 Toolsmith authoring examples (F-14)

`toolsmith.md`'s body currently teaches `tools:`, `temperature`, `reasoningEffort`, `textVerbosity`, `maxSteps`, and `subtask` in its examples. The migration updates those examples to `permissions`, `subagent`, no sampling fields, and the new paths. Its `subtask` mentions move as follows: the “Prefer `subtask: true`” rule, the “subtask usage” phrase in the normalization step, and both frontmatter examples become `subagent`; the generic “subagents/subtasks” context rule may stay because it names no field. This is a required conversion surface: a correct frontmatter conversion with a V1-teaching body would make the next authored tool V1 again.

## 6. USER & SYSTEM FLOWS

```
Author edits a definition
  → writes wholly-V2 frontmatter under .opencode/agents|commands
  → v1-frontmatter invariant: no V1 key, roots present and non-empty
  → static declaration test: file rules == recomputed golden rules
  → plugin build: regenerate .ados-claude/ (1:1)
  → CI: invariant, static test, freshness gate green
```

```
Reference-host verification (acceptance step, not CI)
  → create a scratch project via --scratch (default /tmp; no ancestor .opencode)
  → copy .opencode/agents and always write control.md into the selected project
  → point HOME, XDG_CONFIG_HOME, XDG_DATA_HOME, XDG_STATE_HOME, XDG_CACHE_HOME, OPENCODE_DB at scratch dirs
  → opencode --standalone debug agents
  → for every repository agent: id/mode/hidden/steps/system/permissions
  → control = 4 prefix + 2 tail; declared block sits between them and equals the golden
  → record the filtered artifact in the change folder
```

```
Installer
  → resolve the ADOS repository through the plural source directories
  → create ~/.config/opencode/agents and commands
  → copy each file by name over the same-named destination
  → leave every other entry and the prior singular directories untouched
```

```
Failure the change exists to prevent
  → author adds one V2-only field (`request`) to an agent that still has `tools: { webfetch: false }`
  → harness reads the file as V2 and ignores `tools`
  → v1-frontmatter invariant fails on `tools` before merge
  → if the invariant were bypassed, the static test fails on the missing `webfetch deny`
  → if both were bypassed, the reference-host fixture fails on the declared block naming the first unloaded rule (V1 `tools` + V2 key) or on the missing roster entry (singular `permission:` array)
```

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- 25 agent definition files moved to `.opencode/agents/` and wholly converted to V2.
- 20 command definition files moved to `.opencode/commands/` and wholly converted to V2.
- `toolsmith` body examples converted to the current authoring format and paths.
- The new V1-frontmatter invariant and its aggregate-chain and CI wiring, with the pinned-string updates it requires.
- The reference-host fixture under `scripts/checks/agent-resolution/` (pure comparator and isolated runner), its CI-visible comparator mutation test, the CI-visible static declaration test, and the committed pre-migration declaration golden.
- The shell installer's sources, destinations, repository detection, and help text; no deletion.
- The uninstaller's product-only removal by name from the plural and prior singular destinations, and its bash suite.
- The plugin generator's source paths and source-of-truth headers; the regenerated plugin.
- The CLI checkout roster path, the prompt/vocabulary/seat-binding scan roots and their non-vacuity guards, and all test and fixture path updates.
- `.opencode/README.md`, `AGENTS.md` (with its `CLAUDE.md` symlink), `README.md`, the spec pages, the guides, the handbook, the index, and the glossary named in §16.1.
- One changeset for the five fixed packages.
- The change-folder evidence artifact for the reference-host resolution.

### 7.2 Out of Scope

- [OUT] Converting `.opencode/opencode.jsonc` to the native V2 `agents`/`providers` shape (NG-5).
- [OUT] Restoring sampling as a model variant (NG-3).
- [OUT] `install status` definitions-revision reporting, binary install, rollback, and the #415 surface (NG-4).
- [OUT] Deleting or migrating files in an adopter's global configuration directory by the installer, including the prior singular directories (NG-7); the explicit uninstaller's product-only removal is in scope (AC-24).
- [OUT] Changing any agent's authority, instructions, tool grant, model binding, or permission semantics (NG-1, NG-2, NG-6).
- [OUT] Adding or removing an agent or command.
- [OUT] Rewriting historical decision records or old change folders (NG-8).
- [OUT] Changing the generated plugin's transformation contract (NG-9).

### 7.3 Deferred / Maybe-Later

- Running the live harness fixture in CI, if a pinned harness binary is ever vendored into the CI image.
- A one-time report or cleanup of stale singular global directories after an adopter reinstalls; it needs an owner decision because deletion is a non-goal here and #415 owns `install status`.
- A native-V2 conversion of `.opencode/opencode.jsonc`, which belongs with the carrier change that also moves its invariant and spec pin.

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 REST / HTTP Endpoints

N/A. This change adds no HTTP surface.

### 8.2 Events / Messages

N/A. This change adds no event or message.

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | Agent definition file | Markdown under `.opencode/agents/<name>.md`; V2 frontmatter (`description`, `mode`, optional `steps`, `hidden`, `permissions`, `claude`) and the system body |
| DM-2 | Command definition file | Markdown under `.opencode/commands/<name>.md`; V2 frontmatter (`description`, `agent`, `subagent`, `claude`) and the template body |
| DM-3 | Pre-migration declaration golden | Committed per-agent record of the delivered V1 `mode`, `tools`, `permission`, and the expected ordered V2 rules; the static test's oracle |
| DM-4 | V1-key set | The closed list in §5.1.6; the invariant's input |
| DM-5 | Reference-host resolution evidence | Filtered 25-agent record of id, mode, hidden, steps, prefix/tail skeleton, and declared block, with harness version, date, and command; a change artifact, not current truth |

### 8.4 External Integrations

| Integration | Contract |
|---|---|
| Harness file discovery | The harness discovers `.opencode/agents/` and `.opencode/commands/` and derives IDs from basenames; it also still discovers the singular directories for adopters |
| Harness `debug agents` | A read-only JSON listing of resolved agents exposing `id`, `mode`, `hidden`, `steps`, `system`, `permissions`, and `request.body`; used only by the reference-host fixture |
| Harness frontmatter schema | V2 agent and command fields as published in the migration guide; V1 fields are deprecated and ignored per file when a V2 field is present |

### 8.5 Backward Compatibility

- The harness continues to discover the singular directories, so an adopter's existing installation keeps working.
- The repository itself stops shipping the singular directories; any external script that hardcodes a raw GitHub URL into this repository's `.opencode/agent/` or `.opencode/command/` will need the plural path. This is a repository-layout change, not a product API change.
- The installer creates the plural directories and leaves the singular ones in place, so an adopter who reinstalls has both copies until they remove the old one. The observed ambient run concatenates the global and project blocks for the same agent id; the deny effect survives only while the two copies are identical. Once the stale singular copy diverges, its rules are appended after the new file's rules and the last match can change the effect. The fixture isolates this condition rather than depending on it (§11 RSK-1), and the reference-host cleanup after merge is a §18 obligation.
- Agent and command IDs, modes, descriptions, and bodies are unchanged, so dispatch, seat binding, and command invocation see the same identities.
- The generated plugin's consumer-facing shape (agent files, skill directories, manifest) is unchanged.

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Invariant determinism | Two runs over an identical tree produce identical findings, byte-for-byte, in sorted order |
| NFR-2 | Invariant cost | Completes in ≤ 5 s on the delivered tree; no network and no harness binary |
| NFR-3 | Invariant coverage | 25/25 agent files and 20/20 command files scanned; zero V1 keys; an absent or empty root fails |
| NFR-4 | Behaviour preservation | 25/25 agent IDs and modes, 20/20 command names/agents, and every system body and template body unchanged except the `toolsmith` example edit and path references |
| NFR-5 | Permission preservation | The recomputed rule sequence equals the delivered V1 declaration for every declaration-bearing agent; zero broadenings |
| NFR-6 | Fixture bound | The reference-host fixture completes in ≤ 120 s; exit 0 green, 1 mismatch, 2 missing binary (the only skippable arm), 3 invocation/parse/timeout, `--scratch` refusal, a non-matching `--mutate` target, or a surviving process under a scratch root |
| NFR-7 | Static-test cost | The CI-visible declaration test and the comparator mutation test complete in ≤ 5 s under `bun test`, offline |
| NFR-8 | Plugin freshness | A rebuild from unchanged sources is byte-identical; the freshness gate is green |
| NFR-9 | Installer idempotence | A second `--global` run over unchanged sources reports zero updates and changes zero bytes; zero destination entries outside the copied names are removed |
| NFR-10 | Harness window | `HARNESS_SUPPORTED_VERSION_WINDOW` remains `2.3` plus `2.2`; no new minimum or maximum is introduced |
| NFR-11 | Uninstaller safety | Removes exactly the product's 25 agent and 20 command files by name from both layouts, removes no non-product entry, and `scripts/.tests/test-uninstall.sh` is green |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

This change adds no production telemetry, metric, or trace. The observable surfaces are the gates and the evidence artifact:

- The invariant writes one line per finding to stderr and a final count, and exits 1 on any finding; it writes nothing on success except a one-line clean count naming the scanned files.
- The static test fails with the agent id and the missing or extra rule.
- The reference-host fixture writes its filtered resolution artifact into the change folder, together with a short note naming the harness version (`v2.3.2`), the run date, the invocation, the isolated roots, and the verified 4-prefix/2-tail skeleton. The artifact is evidence for this change, not current truth, and is not read by any gate.

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | An adopter's global configuration keeps the singular `agent/` and `command/` directories alongside the new ones, so the harness loads both copies and duplicates every rule | M | H | The installer creates the plural directories, copies by name, and deletes nothing (an explicit non-goal); docs name the condition; the fixture isolates it so it cannot mask a lost declaration | The duplicate directories remain until the adopter removes them; `install status` reporting is #415's |
| RSK-2 | An ambient global configuration or checkout configuration shadows the fixture and makes it read the wrong definitions | H | M | `--scratch` root independent of `TMPDIR` (default `/tmp`), rejection of any root inside the repository or under an ancestor `.opencode`, scratch `HOME`/XDG/`OPENCODE_DB`, and the roster oracle that the resolved id set is a subset of the 25 golden ids, the 7 built-ins, and the control | A developer's non-standard harness configuration could still influence an unisolated manual run; the recorded invocation is the reproducible evidence |
| RSK-3 | Appending a model variant for sampling changes the binding and hits an unknown variant on an adopter's model | H | M | Ruling C2: drop the inert fields; keep the `{env:...}` references and the `claude.model` hints unchanged | Sampling remains absent, as it is effectively absent today |
| RSK-4 | The move touches `ceo.md` and `ceo-assistant.md`, which the repository merge bar protects | H | M | The owner authorized a format-only migration after a hand review of the exact diff (CEO-D-171); the PR states the authorization and leaves merge authority with the owner | Merge still requires the owner's hand review |
| RSK-5 | The native `subagent` name changes command background behaviour relative to V1 | M | L | The supported harness already translates `subtask: true` to background delegation; the rename keeps the same boolean; `bootstrap` keeps `subagent: false` | A harness regression outside the pinned window is out of contract |
| RSK-6 | Adding an invariant to the aggregate chain and the CI job breaks pinned topology, chain, and count strings | M | H | The change updates the named pinned tests (`license-ci-binding`, `privacy-ci-wiring`, `changeset-precheck-wiring`, `gate-wiring-invariants`, `milestone-gate`, `harness-seat-binding-config`, `ci-wiring`), records `id-prefix-register-binding` as declared-but-nil, and leaves the `workflow-topology` `checkNames` pin unchanged | A missed pin fails CI visibly, not silently |
| RSK-7 | A reader "fixes" `image-generator`'s `edit deny` to `allow` because the V1 file said `write: true` | H | M | The declaration golden records the observed resolved effect and the static test pins it; the spec states the collapse rule and the evidence | A deliberate broadening would still pass if the golden is edited with it; review must treat the golden as a security surface |
| RSK-8 | A stale singular path survives in a less obvious consumer, silently disabling a gate | H | M | The §16.1 sweep, the four non-vacuity guards, and the current-truth phrase table | Some prose mention may remain; the phrase table's stale scan is scoped to the named pages |
| RSK-9 | The harness skeleton (4 prefix + N + 2 tail) changes in a later harness release, making the fixture's slice boundaries wrong | H | M | The skeleton is a recorded, verified fact in §5.1.7 and Appendix C, dated 2026-12-03, and is re-evaluated whenever the harness changes; the control agent makes the skeleton observable in every run | A harness change inside the pinned window could still break the fixture; the failure is a named mismatch, not a silent pass |
| RSK-10 | The uninstaller's by-name list drifts from the product's actual 45 files, or a non-product file is removed | M | M | The list is generated from the delivered 25 agent and 20 command names; the bash suite covers both layouts and a non-product entry; the installer remains delete-free | A future agent or command rename must update the list; the suite pins the current 45 |

## 12. ASSUMPTIONS

- **A-1**: The supported harness is `opencode v2.3.2` on the reference host and the pinned window stays `2.3` plus `2.2`; `debug agents` is a stable read-only surface across that window.
- **A-2**: The observed V1 translation on 2026-12-02 (permission rules, `request.body`, duplicate rules from the ambient global copy) is the delivered behaviour this change preserves.
- **A-3**: The global install on the reference host contains only the singular directories; the plural directories are absent there.
- **A-4**: The owner authorization CEO-D-171 covers a format-only move of `ceo.md` and `ceo-assistant.md`, and merge authority stays with the owner.
- **A-5**: #408 is merged; #415 is open; #430 delivered `ceo-assistant.md`; #422 owns the configuration carrier and its invariant; #423 is the base this change runs after; #435 waits for this change.
- **A-6**: The changeset fixed group requires all five packages at the same bump level.
- **A-7**: No other in-flight change edits the same definition files.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|---|---|---|
| Depends on | GH-408 (merged) | Vocab/provider delivery this change's checks build on |
| Depends on | GH-422 | The committed harness configuration carrier, its per-agent `{env:...}` references, and its invariant; this change leaves them untouched |
| Depends on | GH-430 | Delivered `ceo-assistant.md`; included in the migration |
| Depends on | GH-423 | Base change this delivery lands after |
| Blocks | GH-435 (A5) | Must start only after the prompts are in the current format |
| Related | GH-415 (open) | Owns `install status` definitions revision; recorded outstanding, not claimed |
| External | opencode v2.3.2 and its migration guide | The schema and loader the conversion targets |

## 14. OPEN QUESTIONS

| ID | Question | Context | Status |
|----|----------|---------|--------|
| OQ-1 | Should the live harness fixture ever run in CI, and if so with which pinned binary? | CI carries no harness binary; the static test is the CI authority. Default: keep the fixture reference-host only and revisit if a pinned binary is vendored | Deferred; not blocking. Decision needed only if a future change proposes a CI harness binary: consult `@decision-advisor` |
| OQ-2 | After an adopter reinstalls, should the stale singular global directories be reported or cleaned? | Deletion is a non-goal here; #415 owns `install status`. Default: report nothing in this change, leave the directories, and document the duplicate-copy condition | Deferred; owner decision at #415 |

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | Split the installer criterion: this change delivers the shell installer's plural sources, destinations, detection, and help, copying by name and deleting nothing; `install status` definitions revision is outstanding and belongs to #415 | #415 is open; the ticket's clause mixes a shell surface with a binary surface (ruling C1) | 2026-12-02 |
| DEC-2 | Drop `temperature`, `reasoningEffort`, `textVerbosity`, `effort`, and commented siblings; keep `steps`; state the inert equivalence | Under v2.3.2 the fields land in `request.body`, which is preserved but not sent; active sampling needs a model variant and would change the binding (ruling C2) | 2026-12-02 |
| DEC-3 | Restate the ticket's "deny edit and shell" to "no declared restriction is silently lost", proven by a reference-host fixture and a CI-visible static test | The delivered reviewer, readiness-reviewer, and review-feedback-applier declare `write/edit/bash: true` and need them; the harness resolves edit/shell allow (ruling C3) | 2026-12-02 |
| DEC-4 | Conversion preserves the **harness-resolved** effect, not the literal V1 map: `image-generator`'s `write: true` + `edit: false` becomes `edit deny`; two keys collapsing to one action with different effects take the last declared effect | The V1 translation already resolves `image-generator` as `edit deny` (observed 2026-12-02); widening to allow would grant a capability the loaded agent does not have | 2026-12-02 |
| DEC-5 | Use a committed pre-migration declaration golden as both the CI-visible and the reference-host oracle; the live fixture compares the harness resolution with the unchanged golden | The static test can recompute every declaration without a harness binary; the live fixture proves the loader applies the committed declaration, and removing a rule from the file under test cannot move both sides of the comparison | 2026-12-02 |
| DEC-6 | The invariant's V1 key set is closed and file-class specific; its scan roots are the plural directories; an absent/empty root and a legacy directory are findings | A gate that scans nothing must fail, not pass | 2026-12-02 |
| DEC-7 | `.opencode/opencode.jsonc` stays in its supported V1 shape and is out of scope | The ticket scopes definition files; #422's carrier, invariant, and spec pin that document's `agent.<name>.model` shape | 2026-12-02 |
| DEC-8 | The checkout moves the directories (no duplicate singular/plural copies); the installer copies by name and deletes nothing at the destination | A duplicate checkout would double-load; the adopter directory is not ours to prune | 2026-12-02 |
| DEC-9 | Keep the `claude:` block in every file | It is ignored by the harness and consumed only by the plugin generator; removing it would change the generated plugin's model hints | 2026-12-02 |
| DEC-10 | Convert `toolsmith`'s body examples as part of the migration | Otherwise the next authored tool is V1 again, which the invariant would then reject | 2026-12-02 |
| DEC-11 | The fixture's declaration source is the committed golden, never the file under test; mutation removes a rule from a scratch copy and compares the harness resolution with the unchanged golden | A file-anchored oracle cannot fail when the same rule is removed from both sides, and a file that keeps V1 `tools` beside a V2 key has no `permissions` key and would pass as a silent N=0; a singular `permission:` array drops the file instead. Golden anchoring makes the proof "harness-resolved equals the committed declaration" and keeps the file-to-golden binding in CI | 2026-12-03 |
| DEC-12 | The uninstaller removes the product's known 25 agent and 20 command files by name from the plural destinations and from the prior singular `agent/`/`command/` when present, and never removes a non-product file; the installer still deletes nothing. The uninstaller pair and the singular-layout install fixtures carry the singular destinations under the §5.1.11 carve-out | An explicit uninstall is the one place deletion is intended; leaving the prior singular copies would leave a reinstall's stale duplicate behind. This is the narrow exception to NG-7 and does not grant the installer a delete path; every singular reference in the pair is a by-name removal target or a fixture/assertion, never a source read | 2026-12-03 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|---|---|
| Agent definitions (25) | Moved to `.opencode/agents/`, converted to V2; `toolsmith` body examples edited |
| Command definitions (20) | Moved to `.opencode/commands/`, `subtask`→`subagent` |
| `.opencode/README.md` | Inventory statement changed from singular to plural; the "deliberately singular" note removed |
| Harness configuration `.opencode/opencode.jsonc` | Unchanged (DEC-7) |
| Shell installer | Plural sources, destinations, detection, help; no deletion |
| Uninstaller | Removes the product's 25 agent and 20 command files by name from the plural and prior singular destinations; removes no non-product file |
| License-header script | Default paths and examples use the plural directories |
| Plugin generator | Source paths and generated source headers use the plural directories |
| New V1-frontmatter invariant | New `scripts/checks/v1-frontmatter.ts`; aggregate chain and CI job wiring |
| Prompt, vocabulary, seat-binding checks | Scan roots and roster path updated; non-vacuity guards added |
| Changeset classifier boundary probes | Probe paths updated to the plural directories |
| CLI checkout roster read | Path updated to `.opencode/agents` |
| Tests and fixtures | Path references and the new invariant/declaration tests |
| Generated Claude Code plugin | Regenerated in the same change (25 agents, 20 skills, manifest) |
| Current-truth docs | Layout, frontmatter, invariant, fixture, installer split, sampling rule, plugin paths |
| Root layout statements | `AGENTS.md` (with its tracked `CLAUDE.md` symlink) and `README.md` |
| Release metadata | One changeset for the five fixed packages |

### 16.1 File and Path Impact Inventory

One line per path or glob. Counts are the read-only sweep of 2026-12-02.

| Path or glob | Impact |
|---|---|
| `.opencode/agents/*.md` | 25 files added by move + V2 conversion; `source` link updated; `toolsmith` body examples and its `subtask` mentions converted; `ceo.md`'s two protected-path literals updated to the plural layout |
| `.opencode/commands/*.md` | 20 files added by move + V2 conversion; `source` link updated; `subtask`→`subagent` frontmatter, plus `bootstrap.md`'s one body sentence |
| `.opencode/agent/**`, `.opencode/command/**` | Removed by the move; the invariant fails if either remains |
| `.opencode/README.md` | Delivery (definitions phase, via `@toolsmith`): layout statement and convention updated; “prefer `subtask: true`” becomes `subagent: true` |
| `AGENTS.md` | Delivery (consumer phase): 11 references: repo structure, header paths, agent/command paths, no-hand-edit steps |
| `CLAUDE.md` | Tracked symlink to `AGENTS.md`; its 14 reference surfaces are the same file, so no separate edit (delivery, consumer phase) |
| `README.md` | Delivery (consumer phase): 21 links to `.opencode/agent/*` and `.opencode/command/*`; public landing page |
| `scripts/install.sh` | 5 sites: global sources/destinations, two repository detections, help text |
| `scripts/uninstall.sh` | Global removal by name from plural and prior singular directories; only product files; every singular reference is a removal target under the §5.1.11 carve-out |
| `scripts/.tests/test-uninstall.sh` | Both layouts, non-product entry untouched, suite green; singular fixtures are removal targets |
| `scripts/add-header-location.sh` | Default path list and examples |
| `scripts/build-claude-plugin.sh` | Source globs, source-of-truth headers, git-ignore probes |
| `scripts/ceo-loop.sh` | CEO prompt path |
| `scripts/spec-coverage-snapshot.sh` | Doc-sync prompt path in its comment |
| `scripts/checks/v1-frontmatter.ts` | New invariant |
| `scripts/checks/agent-resolution/compare.ts` | New pure comparator/validator; no I/O, no harness; owns the three control slices (`slice(0,4)`, `slice(4,4+N)`, `slice(4+N)`) and the N=0-equals-control rule, never `slice(-N)` |
| `scripts/checks/agent-resolution/fixture.ts` | New reference-host runner; isolation, invocation, evidence artifact, exit contract |
| `scripts/checks/agent-resolution/` (subdirectory) | Outside `ci-topology.ts`'s top-level scan and the aggregate chain, on the `scripts/checks/changeset/` precedent |
| `tests/checks/agent-resolution-fixture.test.ts` | New CI-visible comparator mutation proof: six distinct arms plus the N=0 corner, offline |
| `scripts/checks/prompt-conformance.ts` | Roots come from the inventory; add the absent/empty-root guard |
| `scripts/checks/vocabulary-prose.ts` | Governed markdown roots |
| `scripts/checks/harness-seat-binding.ts` | Checkout agent directory and non-vacuity |
| `scripts/checks/changeset/classification.ts` | Boundary probe paths `.opencode/agents/coder.md`, `.opencode/commands/check.md` |
| `scripts/.tests/test-install.sh` | Fixture trees and expected destination paths; its singular-only mock source (detection negative control) and prior singular destination entry (NG-7/NFR-9 survival fixture) are §5.1.11 class (c) fixtures, never source reads |
| `scripts/.tests/test-add-header-location.sh` | Default-path assertion and help text |
| `scripts/.tests/test-build-claude-plugin.sh` | Temp source trees and source-header assertions |
| `scripts/.tests/test-{ceo-loop,deliver-ticket-result-tuples,deliver-ticket-result-tuples-modes,inception-doc-consistency,hook-regression}.sh` | Prompt and definition path assertions |
| `packages/cli/src/production.ts` | 4 literals: the checkout roster read path and its composition/comment sites |
| `tests/**` | 31 files / 87 references; path updates plus the new invariant and declaration tests |
| `tests/fixtures/prompt-inventory/lifecycle.json` | `scanRoots` and each prompt's `path` |
| `tests/fixtures/agent-permissions/roster.json` | New golden declaration fixture; the CI static test's and the reference-host fixture's declaration source |
| `tests/checks/v1-frontmatter.test.ts` | New mutation and non-vacuity test |
| `tests/checks/agent-declaration-surface.test.ts` | New static declaration test |
| `tests/checks/ci-checks.test.ts` | Literal-only: its describe/test names are the `workflow-topology` `checkNames` pin; the invariant's wiring block goes to `ci-wiring.test.ts`; the `without` pin is at line 417 |
| `tests/checks/license-ci-binding.test.ts` | Full aggregate-chain string |
| `tests/checks/privacy-ci-wiring.test.ts` | Full aggregate-chain string |
| `tests/checks/changeset-classification.test.ts` | Boundary probe paths and expected classifications |
| `tests/checks/changeset-lifecycle-guidance.test.ts` | Prompt paths read for the guidance phrases |
| `tests/gate/changeset-precheck-wiring.test.ts` | Aggregate-chain string, two step-count deltas (17→18), and live-chain-minus-seat-binding length 16→17 |
| `tests/checks/id-prefix-register-binding.test.ts` | Declared-but-nil delta: it constrains only its own member relative to `namespace-tree`/`prompt-conformance`; no edit |
| `tests/checks/ci-wiring.test.ts` | Gains the invariant's own wiring block |
| `tests/gate/gate-wiring-invariants.test.ts` | Aggregate step count 17→18 and first-five slice move by exactly the new step |
| `tests/checks/milestone-gate.test.ts` | `parts.length` formula and `memoryIndex`/allowlist indices move by exactly the new step |
| `tests/structure/harness-seat-binding-config.test.ts` | `checkoutAgents` helper reads `.opencode/agent`; path update required |
| `tests/fixtures/pins/workflow-topology.json` | No edit: the job set and `checkNames` are unchanged |
| `.github/workflows/ci.yml` | `ts-invariants` step for the new invariant |
| `package.json` | Aggregate `check` chain member and any named script alias |
| `.ai/agent/code-review-instructions.md` | Delivery (consumer phase): two-stack path statement |
| `.ai/agent/decision-instructions.md` | Delivery (consumer phase): product definition path statement |
| `.ai/agent/pm-instructions.md` | Delivery (consumer phase): doc-syncer prompt reference |
| `doc/spec/features/feature-agents-and-commands.md` | Required phase-7 page: layout, frontmatter, migration, inert sampling, invariant, fixture |
| `doc/spec/features/feature-claude-plugin-generation.md` | Required phase-7 page: source paths and regenerated headers |
| `doc/spec/features/feature-install-lifecycle.md` | Required phase-7 page §3.13: installer destinations, copy-by-name, uninstaller by-name removal, duplicate-directory condition, #415 split |
| `doc/spec/features/feature-local-code-review.md` | Required phase-7 page: reviewer/command paths |
| `doc/spec/features/feature-remote-code-review.md` | Required phase-7 page: reviewer/feedback-applier/command paths; `subtask: true` → `subagent: true` |
| `doc/spec/features/feature-bootstrapper.md` | Required phase-7 page: `bootstrap` path and `subtask: false` → `subagent: false` |
| `doc/spec/features/feature-decision-making.md` | Required phase-7 page: path references |
| `doc/spec/features/feature-delivery-lifecycle.md` | Required phase-7 page: path references |
| `doc/spec/features/feature-external-researcher.md` | Required phase-7 page: path references |
| `doc/spec/features/feature-cli-entrypoint.md` | Not a required page: it states no definition path at the base, so it is removed from the §16.1.1 phrase table |
| `doc/spec/features/feature-quality-gates-and-pr.md` | Required phase-7 page: aggregate seventeen→eighteen steps, the inserted invariant, and the assertion-group/suite count |
| `doc/spec/features/feature-monorepo-scaffold-toolchain.md` | Required phase-7 page: aggregate seventeen→eighteen steps and the inserted invariant |
| `doc/spec/features/feature-milestone-governance.md` | Path references only; reconcile if still stale |
| `doc/spec/features/feature-vocabulary-conformance.md` | Governed-root statement; reconcile |
| `doc/spec/features/feature-decision-records.md` | Path references only; reconcile if still stale |
| `doc/spec/features/feature-autonomous-delivery.md` | Path references only; reconcile if still stale |
| `doc/spec/features/feature-documentation-profiles.md` | Path references only; reconcile if still stale |
| `doc/guides/adding-tool-support.md` | Plural source paths and header examples; `subtask: true` → `subagent: true`; check the frontmatter examples for `tools:`/sampling V1 fields |
| `doc/guides/opencode-model-configuration.md` | Definition paths and the two-layer statement |
| `doc/guides/onboarding-existing-project.md` | Named by the doc register; reconcile if it states the definition layout |
| `doc/guides/definition-of-ready.md` | Prompt paths in the checklist |
| `doc/guides/definition-of-done.md` | Prompt paths in the checklist |
| `doc/guides/change-lifecycle.md` | Prompt paths and delivery references |
| `doc/guides/decision-records-management.md` | Definition paths |
| `doc/guides/copywriting.md` | Governed-surface path statement |
| `doc/guides/external-researcher-setup.md` | Research-agent path |
| `doc/documentation-handbook.md` | Delivery (consumer phase, not a phase-7 write root): 8 references: layout and distribution examples |
| `doc/00-index.md` | 2 references |
| `doc/overview/glossary.md` | 3 references; the “Aggregate check” entry moves seventeen→eighteen steps |
| `doc/quality/test-specs/test-spec-autonomous-delivery.md` | Required phase-7 page: `.opencode/agent/ceo.md` → `.opencode/agents/ceo.md` |
| `doc/planning/oss-tooling/milestones/{m1,m4}/commands/*.md` | Only where a definition path is stated |
| `.ados-claude/**` | 46 generated files (25 agents + 20 skills + the manifest) / 99 source-path references; regenerated only, never hand-edited. The phase-2 commit leaves it stale; the 2→3 transient names checks, suites, and the plugin, and phase 5 regenerates it |
| `.changeset/<new>.md` | New changeset for the five fixed packages |
| `doc/changes/2026-12/2026-12-02--GH-418--harness-current-file-format/reference-host-resolution.{json,md}` | New evidence artifacts |
| `doc/decisions/**`, older `doc/changes/**` | Not rewritten; historical records keep their wording and date |

Pinned-string convention: `tests/checks/license-ci-binding.test.ts` and `tests/checks/privacy-ci-wiring.test.ts` pin the aggregate chain string against `origin/main-tools...HEAD`. This change updates only the exact-string delta and leaves that anchor unchanged.

Phase-7 write-root split: `@doc-syncer`'s safety rule admits only `doc/00-index.md` and `doc/{guides,overview,spec,contracts,domain,quality,ops,diagrams,decisions}/**`. `AGENTS.md`, `README.md`, `.opencode/README.md`, `doc/documentation-handbook.md`, and `.ai/agent/*.md` therefore cannot land in phase 7. Delivery lands them: `.opencode/README.md` in the definitions phase through `@toolsmith`, and the rest in the consumer phase. The rows above and in §16.1.1 mark those pages `delivery`, not phase 7; phase 7 covers only the pages its write roots admit.

Doc-sync label rule: `@doc-syncer` keeps the invariant's failure labels `definition.frontmatter.v1-key` and `definition.layout` off every `doc/spec/**` page. The phase-7 pages name the invariant, never the label strings; TC-016 forbids either string under `doc/spec`.

Reported, not declared: `doc/inception/analysis/phase-5-framework-verification.md` and `doc/planning/concepts/structured-change-artifacts/**` carry singular definition paths but are historical or planning material, outside `@doc-syncer`'s write roots and this change's current-truth scope. They are reported in the plan and are not edited.

#### 16.1.1 Current-Truth Phrase Table (phase 7)

The single source for the phase-7 scan over the pages below. Historical decision records and old change folders are out of scope.

| Page | Stale phrase(s) | Required phrase(s) | Owner |
|---|---|---|---|
| `feature-agents-and-commands.md` | `".opencode/agent/"`, `".opencode/command/"`, `"V1 frontmatter"`, `"deprecated translation"` | `".opencode/agents/"`, `".opencode/commands/"`, `"V2 frontmatter"`, `"V1-frontmatter invariant"`, `"harness-resolution fixture"`, `"no declared restriction can be silently lost"` | engineering |
| `feature-claude-plugin-generation.md` | `".opencode/agent/"`, `".opencode/command/"` | `".opencode/agents/"`, `".opencode/commands/"`, `"regenerated in the same change"` | engineering |
| `feature-install-lifecycle.md` | `"~/.config/opencode/agent/"` (installer destination sentence only), `"~/.config/opencode/command/"` (installer destination sentence only) | `"~/.config/opencode/agents"`, `"~/.config/opencode/commands"`, `"copies by name and deletes nothing"`, `"by-name removal from the prior singular destinations"`, `"duplicate-directory condition"`, `"#415"` | engineering |
| `feature-local-code-review.md` | `".opencode/agent/"`, `".opencode/command/"` | `".opencode/agents/"`, `".opencode/commands/"` | engineering |
| `feature-remote-code-review.md` | `".opencode/agent/"`, `".opencode/command/"`, `"subtask: true"` | `".opencode/agents/"`, `".opencode/commands/"`, `"subagent: true"` | engineering |
| `feature-bootstrapper.md` | `".opencode/command/"`, `"subtask: false"` | `".opencode/commands/"`, `"subagent: false"` | engineering |
| `feature-decision-making.md` | `".opencode/agent/"` | `".opencode/agents/"` | engineering |
| `feature-delivery-lifecycle.md` | `".opencode/agent/"` | `".opencode/agents/"` | engineering |
| `feature-external-researcher.md` | `".opencode/agent/"` | `".opencode/agents/"` | engineering |
| `AGENTS.md` | `".opencode/agent/"`, `".opencode/command/"` | `".opencode/agents/"`, `".opencode/commands/"`, `"V1-frontmatter invariant"` | delivery |
| `README.md` | `".opencode/agent/"`, `".opencode/command/"` | `".opencode/agents/"`, `".opencode/commands/"` | delivery |
| `.opencode/README.md` | `".opencode/agent/"`, `".opencode/command/"`, `"uses singular folders"`, `"subtask: true"` | `".opencode/agents/"`, `".opencode/commands/"`, `"subagent: true"` | delivery |
| `doc/guides/adding-tool-support.md` | `".opencode/agent/"`, `".opencode/command/"`, `"subtask: true"` | `".opencode/agents/"`, `".opencode/commands/"`, `"subagent: true"` | engineering |
| `doc/guides/*.md` (the eight guides with direct path references) | `".opencode/agent/"`, `".opencode/command/"` | `".opencode/agents/"`, `".opencode/commands/"` | engineering |
| `feature-quality-gates-and-pr.md` | `"seventeen steps"` | `"eighteen steps"`, `"v1-frontmatter"` | engineering |
| `feature-monorepo-scaffold-toolchain.md` | `"seventeen steps"` | `"eighteen steps"`, `"v1-frontmatter"` | engineering |
| `doc/overview/glossary.md` | `"seventeen steps"` | `"eighteen steps"` | engineering |
| `doc/documentation-handbook.md` | `".opencode/agent/"`, `".opencode/command/"` | `".opencode/agents/"`, `".opencode/commands/"` | delivery |
| `doc/00-index.md` | `".opencode/agent/"`, `".opencode/command/"` | `".opencode/agents/"`, `".opencode/commands/"` | engineering |
| `doc/quality/test-specs/test-spec-autonomous-delivery.md` | `".opencode/agent/ceo.md"` | `".opencode/agents/ceo.md"` | engineering |

`CLAUDE.md` is a tracked symlink to `AGENTS.md`, so the `AGENTS.md` row covers it. Rows marked `delivery` land in the delivery phases, not phase 7 (see the write-root split above). A required phrase applies to a page that states that surface; a page that does not state the surface is removed from the row during phase 7 with the reason recorded on the change. Historical decision records and old change folders are excluded from the scan.

### 16.2 Release and Changeset Note

The change edits release-affecting surfaces, so it adds one changeset before the first gate run. The five packages in the fixed group (`@delivery-os/core`, `@delivery-os/adapters`, `@delivery-os/cli`, `@delivery-os/mcp`, `@delivery-os/opencode`) carry the same `minor` bump, as the delivered additivity invariant requires of every added changeset. The change is behaviour-preserving: no public command grammar, record shape, or error identity moves. Release notes state the definition layout change, the installer's plural global destinations, the duplicate-directory condition for an adopter who reinstalls without removing the prior directories, and that the `install status` definitions-revision report is not part of this release (#415).

## 17. ACCEPTANCE CRITERIA

Every criterion is mechanically checkable by the named test, fixture, command, or inspection. AC-13, AC-14 and AC-24 cover the installer and uninstaller split; AC-4, AC-5, AC-6, and AC-10 through AC-12 carry the restated permission criterion under ruling C3.

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-1 | **Given** the delivered tree, **when** the definition directories are inspected, **then** 25 agent files are under `.opencode/agents/`, 20 commands under `.opencode/commands/`, the singular directories do not exist, and every basename is unchanged | F-1, NFR-3 |
| AC-2 | **Given** any definition file under the new roots, **when** its frontmatter is parsed, **then** it contains no V1 key from §5.1.6 and no mixed-format marker; agents retain `description`, `mode`, the `claude` block, and `steps: 150` where delivered | F-2, F-3, NFR-3 |
| AC-3 | **Given** the 13 commands that declared `subtask`, **when** converted, **then** `subagent` carries the same boolean (12 `true`, `bootstrap` `false`), and `agent` and `description` are unchanged and the template body is unchanged except `bootstrap`'s one `subtask` sentence (AC-21) | F-3, NFR-4 |
| AC-4 | **Given** the 8 agents that declared `tools` or `permission`, **when** the converted rules are recomputed from the committed V1 declaration golden, **then** every declaration maps per §5.1.4 and the recomputed sequence equals the file's `permissions` sequence | F-4, NFR-5 |
| AC-5 | **Given** `ceo-assistant`, **when** its `permissions` are read, **then** the `tools` rules precede the flattened `permission` rules; `subagent *` deny precedes `subagent external-researcher` allow; the secret-file denies precede the `*.env.example` allow in both `read` and `edit`; `webfetch`, `websearch`, `web-search*`, `web_search*`, and `question` are denied | F-4, DM-3 |
| AC-6 | **Given** `image-generator`, **when** its converted `permissions` are read, **then** the collapsed `edit` effect is `deny` (the harness-resolved V1 effect), and the spec/decision record states why it is not widened to allow | F-4, DEC-4 |
| AC-7 | **Given** the four sampling agents, **when** the converted files are read, **then** `temperature`, `reasoningEffort`, `textVerbosity`, `effort`, and their commented siblings are absent, `request` is not introduced, and `steps` is retained; the inert equivalence is stated in the spec and the reconciled page | F-5, NFR-5 |
| AC-8 | **Given** a V1 key injected into any file under the new roots, **when** the invariant runs, **then** it exits 1 naming the file, line, and key; the delivered tree exits 0; two runs are identical; an absent/empty root or a singular directory fails; the mutation test asserts exactly the injected findings | F-6, NFR-1, NFR-3 |
| AC-9 | **Given** the aggregate `check` chain and the CI `ts-invariants` job, **when** they are read, **then** the invariant is invoked by name exactly once in the chain, as its own step in the job, with no bypass; the pinned chain and count tests (`license-ci-binding`, `privacy-ci-wiring`, `changeset-precheck-wiring`, `gate-wiring-invariants`, `milestone-gate`) are updated by the exact step delta and green; `id-prefix-register-binding` is declared-but-nil; `ci-checks` stays literal-only and the `workflow-topology` `checkNames` pin is unchanged; `harness-seat-binding-config` moves its `.opencode/agent` read; `ci-wiring` gains the invariant's wiring block | F-6, NFR-2 |
| AC-10 | **Given** the reference host with `opencode v2.3.2` and the isolated scratch project, **when** the fixture runs, **then** the synthetic control resolves exactly the 4-rule default prefix plus the 2-rule fixed tail (`browser`, `skill browser`); all 25 golden ids resolve; the resolved id set is a subset of the 25 golden ids, the 7 named built-ins, and the control, with the control excluded from the roster; for each agent with N > 0 declared rules, `resolved.slice(0,4)` equals `control.slice(0,4)`, `resolved.slice(4,4+N)` equals the golden's `expectedRules` after `~` normalization, and `resolved.slice(4+N)` equals `control.slice(4)`; for N = 0, `resolved.permissions` equals `control.permissions`; `mode`/`hidden` match (absent resolved `hidden` counts as `false`); `steps` equals the golden value when declared, else `null`/undefined; `system` matches the definition body copied into the scratch project after trimming | F-7, NFR-6 |
| AC-11 | **Given** `--mutate <agent> <action> [resource] [effect]` removing exactly one golden rule, **when** the fixture runs, **then** it exits 1 naming the agent and the rule with the golden unchanged; a `--mutate` target matching no declared rule exits 3; the two mixed-format arms split: (a) V1 `tools` beside a V2 key is read as V2, the V1 fields are ignored, the agent resolves, and the fixture exits 1 on the declared block naming the agent and the first golden rule it did not load; (b) a singular `permission:` array is dropped, the agent is missing, and the fixture exits 1 on the missing roster agent; exit 2 is only for a missing binary and is the only skippable arm; exit 3 is invocation/parse/timeout, `--scratch` refusal, a non-matching `--mutate` target, or a surviving process under a scratch root, never skippable | F-7, NFR-6 |
| AC-12 | **Given** CI without a harness binary, **when** the static declaration test runs, **then** it recomputes every declaration from the golden, compares it with every agent file, fails by name on a removed rule or a removed/extra golden entry, and proves the golden is non-vacuous with the sentinel rules | F-8, NFR-7 |
| AC-13 | **Given** `scripts/install.sh --global`, **when** it runs, **then** the agent source is `.opencode/agents`, the command source is `.opencode/commands`, the destinations are `~/.config/opencode/agents/` and `.../commands/`, files are copied by name, the detection probes the plural roots, the help text names the plural global destinations only (`--local` installs no OpenCode definition), and no destination entry outside the copied names is removed | F-9, NFR-9 |
| AC-14 | **Given** the completed change, **when** the installer criterion is read, **then** no `install status` definitions-revision behaviour is claimed, and the outstanding clause is recorded with #415 in the spec, the plan, and the phase-7 docs | F-9, DEC-1 |
| AC-15 | **Given** the moved sources, **when** the plugin is built, **then** `.ados-claude/` regenerates 25 agents, 20 skills, and the manifest with the new source headers; a second build is byte-identical; the CI freshness gate is green; the 1:1 invariant holds | F-10, NFR-8 |
| AC-16 | **Given** the path sweep, **when** the named scripts, package sources, checks, tests, and fixtures are inspected, **then** no consumer reads a singular definition root except the §5.1.11 carve-out (the detector pair, the uninstaller pair, and the singular-layout test fixtures); the prompt-conformance non-vacuity/coverage test asserts that every one of the 45 definition files under the plural roots is visited (a counted walk or a planted file in each root), while the check's own success line stays as delivered; vocabulary governs the plural roots; seat binding sees 25 checkout agents; the CLI checkout roster reads `.opencode/agents` and keeps its documented empty-source behaviour, while an absent/empty scan root fails rather than passes | F-11, NFR-3 |
| AC-17 | **Given** phase 7, **when** the current-truth pages are reconciled, **then** every page in §16.1.1 contains no stale phrase and contains its required phrases, and the layout, invariant, fixture, sampling rule, installer and uninstaller split, duplicate-directory condition, and #415 status are stated | F-12 |
| AC-18 | **Given** the migration, **when** the configuration and bindings are compared, **then** `.opencode/opencode.jsonc` is byte-identical, the 25 `{env:...}` references and 25 `claude.model` hints are unchanged, no variant is appended, and `HARNESS_SUPPORTED_VERSION_WINDOW` is unchanged | F-13, NFR-10 |
| AC-19 | **Given** `toolsmith`'s body, **when** read, **then** its authoring examples use `permissions`, `subagent`, the plural paths, and no sampling field or `maxSteps`; the rule, the “subtask usage” step phrase, and both examples name `subagent`, and no body text names the `subtask` field (the generic “subagents/subtasks” context rule may stay because it names no field) | F-14 |
| AC-20 | **Given** the delivery, **when** the gates run, **then** one `minor` changeset for the five fixed packages is added before the first gate run, the changeset pre-check passes, and `pnpm check` plus CI (including the new invariant and declaration test) are green | F-6, F-8, §16.2 |
| AC-21 | **Given** the 45 delivered bodies, **when** they are diffed against the pre-migration bodies, **then** 42/45 are byte-identical and exactly three exceptions exist: `toolsmith`'s authoring examples, `bootstrap.md`'s one `subtask: false` → `subagent: false` sentence, and `ceo.md`'s exact two protected-path literals (`.opencode/agents/ceo.md` and `.opencode/agents/ceo-assistant.md` in the `autonomous_merge_policy`); no other instruction, role, or template sentence is changed | F-2, F-3, NFR-4 |
| AC-22 | **Given** the fixture code, **when** the tree is inspected and the comparator test runs, **then** `scripts/checks/agent-resolution/compare.ts` is a pure comparator with no I/O or harness call taking the resolved JSON, golden, scratch home, and definition bodies, `scripts/checks/agent-resolution/fixture.ts` implements the documented `--scratch`/`--golden`/`--project`/`--mutate`/`--allow-skip` invocation and the 0/1/2/3 exit contract, and `tests/checks/agent-resolution-fixture.test.ts` proves six distinct failing arms (removed rule, V1-fields-ignored skeleton, dropped file/roster, ambient id, changed mode, changed body) and one passing corner (*N* = 0 equals control, the behavioural guard against `slice(-0)`), all in `effect` vocabulary; the subdirectory is not required by `ci-topology.ts` or the aggregate chain; all of it is offline | F-7, NFR-6, NFR-7 |
| AC-23 | **Given** the invariant's labels, **when** the product error table and result-contract pages are inspected, **then** `definition.frontmatter.v1-key` and `definition.layout` exist only as repository-check labels, no `definition.*` row or identity is added to `packages/core/src/contracts/error-table.ts`, and no result-contract page or declared identity count changes | F-6 |
| AC-24 | **Given** `scripts/uninstall.sh --global` after a global install, **when** it runs, **then** it removes the product's 25 agent and 20 command files by name from `~/.config/opencode/agents/` and `commands/` and also from the prior singular `agent/`/`command/` directories when present, leaves a non-product entry untouched, and `scripts/.tests/test-uninstall.sh` is green; it claims no `install status` or lifecycle behaviour | F-9, NFR-11, DEC-12 |

### 17.1 Definition of Done

The change's Definition of Done is the union of the 24 acceptance criteria in this section and the NFR thresholds with their named test cases. `dod_check` reads that union. The `install status` definitions-revision report is explicitly outside the DoD: it belongs to #415 and is recorded as outstanding by AC-14, not delivered here.

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- One delivery on `feat/GH-418/harness-current-file-format`, based on `main-tools` at `ece89cdad`, following the 11-phase lifecycle.
- Land before #435 (A5) and after #423; no other in-flight change edits the same definitions.
- The move touches `ceo.md` and `ceo-assistant.md`, which the merge bar protects. The PR records the owner's authorization CEO-D-171 for a format-only migration after a hand review of the exact diff. The PR is left open for review; merge authority stays with the human owner.
- Adopters re-run the documented shell install after the release; the new directories are created and the old ones are left in place. Release notes state the layout change and the duplicate-directory condition.
- The reference host upgrades from `main-tools` immediately after merge, so its live harness double-loads the global singular and plural copies until `~/.config/opencode/agent` and `command` are removed by hand. The PR body records that post-merge cleanup as an obligation.
- The phase-2 commit leaves `.ados-claude/` stale; the 2→3 transient names checks, suites, and the plugin, and phase 5 regenerates the plugin.
- The `install status` definitions-revision report is not part of this release; it is #415's. Nothing in the release notes may claim it.
- If a gate pin fails after the invariant is added, the fix is the documented pin update, not a bypass.

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

N/A. There is no persisted data, state record, or database row to migrate. The "migration" is a repository file move plus a frontmatter conversion; no adopter file is moved or deleted by the installer. The uninstaller is the one removal surface: it deletes product-owned files by name from the plural and prior singular destinations, and the installer still deletes nothing.

## 20. PRIVACY / COMPLIANCE REVIEW

N/A for personal data. The fixture copies definition files into a temporary scratch project and writes a filtered resolution artifact; neither contains secrets, customer data, or credentials. The `ceo-assistant` deny list names secret-file patterns (for example private keys, `.env` files, cloud credential paths); the migration preserves those patterns verbatim and adds no new path.

## 21. SECURITY REVIEW HIGHLIGHTS

- The change is security-relevant because it moves permission declarations. The primary control is the three-way proof: the invariant prevents a V1 file, the static test proves the declaration surface, and the reference-host fixture proves the loaded effect.
- No permission is broadened. The one ambiguous collapse (`image-generator` `write: true` + `edit: false`) resolves to the delivered `edit deny`.
- `ceo-assistant`'s deny-list semantics (web tools and `question` denied; subagent limited to `external-researcher`; secret-file reads and edits denied) are preserved in order.
- The residual is explicit: CI cannot prove harness loading without the binary; the live fixture is reference-host evidence. A future harness change inside the supported window could alter resolution without CI noticing, which is why the fixture is re-run on the reference host and its artifact is recorded.
- The installer deletes nothing, so a failed or partial install cannot remove an adopter's definitions.
- The uninstaller is the one removal surface: it deletes product-owned files by name from the plural and prior singular destinations, and the installer still deletes nothing.

## 22. MAINTENANCE & OPERATIONS IMPACT

- The next author edits definition files under the plural roots and is rejected by the invariant if a V1 key is introduced; `toolsmith` now teaches the same rule.
- Adding an agent or command requires updating the declaration golden if it declares permissions; that is the intended review point.
- A future native-V2 configuration migration must move the configuration carrier, `harness-seat-binding`, its spec pin, and this spec's statement together (DEC-7).
- A future harness minor advance re-evaluates the pinned window and the fixture's reference-host evidence; the fixture must be re-run, not assumed.
- The four non-vacuity guards make a future directory move fail visibly instead of disabling a gate.

## 23. GLOSSARY

| Term | Definition |
|---|---|
| V1 frontmatter | The deprecated agent/command frontmatter the supported harness translates; for agents it includes `tools`, `permission`, sampling fields, `prompt`, `disable`, `maxSteps`, `variant`, and `subtask` |
| V2 frontmatter | The current frontmatter: `permissions`, `request`, `system`, `disabled`, `steps`, `model#variant`, `subagent` |
| Declaration surface | The ordered permission rules a file states; the thing that must not be lost |
| Resolved effect | The effect the harness reports for an action/resource after the base policy, global rules, configuration rules, and agent rules are merged and the last match wins |
| Collapsed action | A V2 action that covers several V1 tools: `edit` covers edit, write, and patch; `shell` replaces `bash`; `subagent` replaces `task` |
| Declaration golden | The committed per-agent record of the delivered V1 maps and the expected ordered V2 rules |
| Repository-check label | A stable identifier printed by a `scripts/checks` invariant (for example `definition.frontmatter.v1-key`); it is not a product error identity and is never added to the product error table or a result-contract page |
| Declared-permission length (*N*) | The number of rules in a custom agent's declared block; *N* = 0 means the resolved permissions are compared with control, and *N* > 0 compares `slice(4, 4+N)` with the golden rules between the verified prefix and tail |
| Reference-host fixture | The runnable verification that resolves agents through `opencode --standalone debug agents` in an isolated project |
| Scratch global configuration | An empty home/configuration root used by the fixture so ambient agents and rules cannot contribute |
| Inert sampling | V1 sampling values placed in `request.body`, which the harness preserves but does not send |
| Fixed group | The five workspace packages that `.changeset/config.json` bumps together |

## 24. APPENDICES

### A. V1 frontmatter inventory (delivered, 2026-12-02)

| File class | Fields present | Count |
|---|---|---|
| Agents | `tools` | 8 |
| Agents | `permission` | 1 (`ceo-assistant`) |
| Agents | `temperature` + `reasoningEffort` + `textVerbosity` | 4 |
| Agents | `effort` | 1 (`toolsmith`) |
| Commands | `subtask` | 13 (12 `true`, 1 `false`) |
| Agents | `mode` | 25 (22 `all`, 3 `subagent`) |
| Agents | `claude` | 25 (11 `opus`, 12 `sonnet`, 2 `haiku`) |
| Commands | `agent` | 19 (`plan-change` none) |
| Agents | `steps` | 1 (`ceo-assistant`, 150) |
| Any | `top_p`, `maxSteps`, `prompt`, `disable`, `variant`, `name` | 0 |

### B. Closed V1 key set for the invariant

- Agent files: `tools`, `permission`, `prompt`, `disable`, `maxSteps`, `temperature`, `top_p`, `reasoningEffort`, `textVerbosity`, `effort`, `variant`, `subtask`.
- Command files: `subtask`, `variant`.

The set is closed and file-class specific. A future V1 field with no V2 equivalent is added here only with a decision.

### C. Fixture contract summary

- Command: `opencode --standalone debug agents`, JSON array on stdout; `--standalone` is the port mechanism and leaves no stray process.
- Code: `scripts/checks/agent-resolution/compare.ts` (pure comparator/validator; inputs: resolved JSON, golden, scratch home, definition bodies) and `scripts/checks/agent-resolution/fixture.ts` (isolated runner; `--scratch` default `/tmp`); `tests/checks/agent-resolution-fixture.test.ts` is the offline mutation proof. The subdirectory is outside `ci-topology.ts`'s top-level scan and the aggregate chain, on the `scripts/checks/changeset/` precedent.
- Isolation: scratch root from `--scratch` or the fixed `/tmp` default, independent of `TMPDIR`; rejects exit 3 any root inside the repository or under an ancestor `.opencode`, naming the ancestor; scratch project has no ancestor `.opencode`; `HOME`, the four `XDG_*` variables, and `OPENCODE_DB` point at scratch directories.
- Declaration source: `tests/fixtures/agent-permissions/roster.json` by default, via `--golden`; `--project` selects the scratch project and the runner always writes `control.md` into it; the acceptance run creates its own.
- Parsed: `id`, `mode`, `hidden`, `steps`, `system`, `permissions`.
- Verified skeleton: 4 default prefix rules, the N declared rules, then 2 fixed tail rules (`browser * deny`, `skill browser deny`). Control with no permissions = 6 rules; native-V2 synthetic with 3 rules = 9.
- Oracles: roster subset of the 25 golden ids, the 7 built-ins (`build`, `compaction`, `explore`, `general`, `plan`, `summary`, `title`), and the control, with `control` excluded from the roster comparison; for N > 0, `slice(0,4)` equals control's prefix, `slice(4,4+N)` equals the golden's `expectedRules` after `~` normalization, and `slice(4+N)` equals control's tail; for N = 0, `resolved.permissions` equals `control.permissions`; `mode`/`hidden` equality (absent resolved `hidden` counts as `false`); `steps` equals the golden when declared, else `null`/undefined; `system` equals the definition body copied into the scratch project after trimming; effects in `effect` vocabulary.
- Comparator arms: six distinct failures — removed rule, V1-fields-ignored skeleton, dropped file/roster, ambient id, changed mode, changed body — plus the *N* = 0 pass against control (the behavioural `slice(-0)` guard).
- Mutation: `--mutate <agent> <action> [resource] [effect]` copies the repository definitions, removes exactly that rule from the named file, runs, exits 1 naming the agent and rule, and leaves the golden unchanged; a target matching no declared rule is exit 3. The mixed-format arms split: (a) V1 `tools` beside a V2 key is read as V2, the V1 fields are ignored, the agent resolves, and the fixture exits 1 on the declared block naming the agent and the first golden rule it did not load; (b) a singular `permission:` array is dropped and the fixture exits 1 on the missing roster agent.
- Exit: 0 green; 1 mismatch; 2 missing binary (skippable only with `--allow-skip`); 3 invocation/parse/timeout, `--scratch` refusal, a non-matching `--mutate` target, or a surviving process under a scratch root, never skippable.
- Evidence: `reference-host-resolution.json` plus `reference-host-resolution.md` in the change folder.

### D. Ticket traceability

| Ticket criterion | Delivered as | Split or restatement |
|---|---|---|
| Definitions in the current layout and format | AC-1, AC-2, AC-3, AC-15, AC-21 | None |
| No agent loses its intended restriction | AC-4, AC-5, AC-6, AC-8, AC-10, AC-11, AC-12, AC-22 | Restated under C3 to "no declared restriction is silently lost"; the literal "deny edit and shell" contradicts the delivered reviewers |
| Check labels stay out of the product error register | AC-23 | None |
| Installer and uninstaller follow the current layout; the revision report is #415's | AC-13 (install), AC-24 (uninstaller), AC-14 (outstanding) | C1 split; the revision clause is #415's |
| The harness applies the declared permission block | AC-10, AC-11, AC-12, AC-22 | Golden-anchored fixture; control skeleton 4 prefix + N + 2 tail; six distinct arms and one passing corner |
| Plugin regenerated and docs reconciled | AC-15, AC-16, AC-17, AC-18, AC-19, AC-20 | None |

### E. Probe evidence (2026-12-02 and 2026-12-03)

- `opencode --version` → `v2.3.2`.
- `opencode debug agents` in the checkout → 64 entries (25 repository, 7 built-in, 32 ambient); repository rules duplicated by the global and project copies.
- `opencode debug config` → global, workspace, and checkout documents listed.
- Resolved V1 effects: `reviewer`/`readiness-reviewer`/`review-feedback-applier` edit/shell allow; `image-generator` edit deny; `external-researcher` shell and edit deny; `toolsmith` skill allow; `ceo-assistant` web/question deny and subagent limited to `external-researcher`; sampling in `request.body`.
- A later probe on 2026-12-03 confirmed `debug agents` exposes `steps`: `ceo-assistant` resolves `150`; an agent that declares none resolves with the `steps` key absent (`null`/absent).
- Isolated probe (2026-12-03) with `HOME`, the four `XDG_*` variables, and `OPENCODE_DB` redirected and a scratch project under `/tmp` (not the lane's `TMPDIR`): `opencode --standalone debug agents` exits 0, writes no stderr, and leaves no process. A native-V2 agent declaring 3 rules resolved 9 (4 prefix, 3 declared, 2 tail); a control with no permissions resolved 6; the isolated id set is the 25 definitions plus the 7 built-ins; `~/.kube/*` resolves to `<scratch HOME>/.kube/*`. A file that keeps V1 `tools` beside a V2 key resolves with only the 6-rule skeleton (V1 fields ignored); a singular `permission:` array drops the file with exit 0 and a log WARN.
- `~/.config/opencode/agent` and `command` exist; `agents` and `commands` do not.
- Path sweep: 31 test files / 87 references; 16 script files / 63; 1 package file (`packages/cli/src/production.ts`) / 4 references; 46 generated plugin files / 99; 14 spec pages / 90; 8 guides / 17; root docs and handbook as listed.

### F. Quality-assurance strategy

| Level | Scope | Oracle |
|---|---|---|
| CI | V1-frontmatter invariant | Green on the delivered tree; mutation test injects one agent key and one command key and asserts exactly those findings |
| CI | Static declaration test | Recomputed golden rules equal each file's rules; sentinels present; no golden entry removed |
| CI | Comparator mutation test | Six distinct failures (removed rule, V1-fields-ignored skeleton, dropped file/roster, ambient id, changed mode, changed body) and one passing corner (*N* = 0 equals control); offline |
| CI | Prompt, vocabulary, seat-binding scans | Plural roots, non-empty, 25 checkout identities |
| CI | Plugin freshness | Rebuild byte-identical |
| CI | Changeset pre-check | One changeset present before the first gate |
| Reference host | Live harness fixture | Control = 4 prefix + 2 tail; every custom agent matches prefix/declared/tail; roster subset of 25 + 7 built-ins + control; artifact recorded |
| Inspection | Layout, docs, installer/uninstaller | Singular roots absent; help/detection plural; uninstaller removes only product files; phrase table clean |

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---|---|---|---|
| 1.0 | 2026-12-02 | spec-writer | Initial specification |
| 1.1 | 2026-12-03 | spec-writer | Test-planning corrections: the changeset level is `minor` (the delivered additivity invariant); the aggregate pin surface names `gate-wiring-invariants` and `milestone-gate`; AC-16's 45-file scan is proven by a coverage test; 46 generated plugin files; the duplicate `feature-bootstrapper` row and the mistaken `workflow-topology` `checkNames` claim are removed; the pre-existing `origin/main-tools...HEAD` pin anchor is stated. |
| 1.2 | 2026-12-03 | spec-writer | Plan-writer corrections: `ceo.md`'s two protected-path literals are the third body exception (42/45 bodies unchanged); the doc-sync write-root split marks `AGENTS.md`, `README.md`, `.opencode/README.md`, the handbook, and `.ai/agent/**` as delivery; the 18-step current-truth pages are added; the pin surface records `harness-seat-binding-config`, the nil `id-prefix-register-binding` delta, and the unchanged `workflow-topology` pin; historical/planning singular paths are reported, not edited. |
| 1.3 | 2026-12-03 | spec-writer | Readiness iteration-1 corrections: the fixture is golden-anchored with a control agent (4-prefix/2-tail skeleton), N>0 slices, N=0 equals control, and exit 0/1/2/3; `--golden`/`--project`/`--mutate` and the mixed-format arm; the uninstaller policy (DEC-12, AC-24); the exact isolation environment, roster subset of 25 plus 7 built-ins, and no stray process; six failing comparator arms plus one passing corner; the Definition-of-Done section; the duplicate-directory condition and reference-host cleanup; the pin, sweep, and count corrections. |
| 1.4 | 2026-12-03 | spec-writer | Readiness iteration-2 corrections: the uninstaller carve-out (AC-16, §5.1.11) and the installer-scoped install-lifecycle stale phrase; the mixed-format split (V1 `tools` + V2 key resolves and fails on the declared block; singular `permission:` array drops the agent); the independent `--scratch` root with the ancestor rejection; the body oracle restored to the copied definition body; six distinct comparator arms plus the N=0 corner; exit 3 for a non-matching `--mutate` target, absent `hidden` as false, and `control.md` always written into the selected project. |
| 1.5 | 2026-12-03 | spec-writer | Readiness iteration-3 corrections: the third carve-out class for singular-layout test fixtures (`scripts/.tests/test-install.sh`); the surviving-process exit-3 cause and the runner's own-process exclusion; the doc-sync label rule keeping the invariant labels off `doc/spec/**`; the comparator's three control slices and never `slice(-N)`; the absent-`steps` wording. |
| 1.6 | 2026-12-03 | pm | Code-review iteration-1 rulings: AC-13 and §5.1.9 state the plural global destinations only and that `--local` installs no OpenCode definition; the release note states global destinations only with "prior singular agent/ and command/ directories"; the §16.1.1 `feature-delivery-lifecycle.md` row drops its `.opencode/command/` phrase and the `feature-cli-entrypoint.md` row is removed (the page states no definition path and is not a required page); both dispositions are recorded in the pm-notes. |
| 1.7 | 2026-12-03 | pm | Code-review iteration-2 corrections: §5.1.6 states detection of top-level keys as the harness reads them (merge keys expanded) and adds a `<<` merge key to the `definition.layout` class; the §16.1.1 `feature-delivery-lifecycle.md` row drops its `.opencode/commands/` phrase, because the page has never stated the command surface; the reason is recorded in the pm-notes. |

---

## AUTHORING GUIDELINES

This spec was authored from the GH-418 pm-notes and rulings C1-C3, a read-only inventory of the 25 agent and 20 command files, a read-only probe of `opencode v2.3.2` (`debug agents`, `debug config`, `--version`), the harness migration, agent, and permission guides, and a repository path sweep on 2026-12-02, with a 2026-12-03 probe confirming the `steps` exposure. It follows `doc/templates/change-spec-template.md`. It deliberately records what is not delivered (the #415 revision report, CI harness loading) and what contradicts the ticket's literal wording (ruling C3, the `image-generator` collapse) instead of smoothing them over. No implementation steps, no commit instructions, and no code-level tasks are included; the delivery plan owns those.

## VALIDATION CHECKLIST

- [x] `change.ref` matches GH-418
- [x] `owners` has at least one entry
- [x] `status` is "Proposed"
- [x] All sections present in order (1-25 + guidelines + checklist)
- [x] ID prefixes consistent and unique (F-, AC-, NFR-, RSK-, DEC-, DM-, OQ-)
- [x] Acceptance criteria reference at least one F-/NFR- ID and use Given/When/Then
- [x] NFRs include measurable values
- [x] Risks include Impact & Probability
- [x] No implementation details (no file-level code paths outside the mandated impact inventory, no step-by-step tasks)
- [x] No content duplicated from linked docs
- [x] Front matter validates per the template rules
