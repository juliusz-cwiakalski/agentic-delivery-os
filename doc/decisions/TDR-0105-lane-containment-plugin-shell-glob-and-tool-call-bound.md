---
id: TDR-0105
decision_type: tdr
status: Proposed
created: 2027-01-01
decision_date: null
last_updated: 2027-01-01
summary: "GH-468, the new decision TDR-0089 revisit trigger 5 requires: a lane's shell and glob containment and its per-tool-call bound are carried by one committed OpenCode v2 harness plugin at `.opencode/plugin/lane-containment.ts`, loaded from the `.opencode/plugin/` directory of a project checkout that carries it, with a default export of `{ id, setup(ctx) }`, while the committed `.opencode/opencode.jsonc` read/grep/edit `permissions` block stays unchanged. Through `ctx.permission.hook('evaluate')` the plugin denies a `shell` command or a `glob` pattern whose literal text references a path outside the lane's declared directories — the active worktree, and the default state root `~/.jaiship-state` without the sibling managed worktrees — with a session-visible named boundary message, admits a closed list of benign device paths such as `/dev/null`, returns no verdict when it finds no escaping reference so the committed rules and the harness's built-in `external_directory` check decide (that check keeps refusing the glob `path` option), and never turns a deny into an allow. Through `ctx.tool.transform(registry)` it enforces the per-tool-call bound inside the harness, racing each tool execute against an `AbortSignal` and returning a session-visible named tool-call-bound error: default 2,700,000 ms, `0` disables, no configuration key, environment variable or flag reads or changes it, and the module's exported factory is the only override, so a real long-call fixture exercises a short bound. This replaces the withdrawn GH-427 `lane.tool-call-bound` store-read design for this delivery with no product package or API change. The installed harness exposes no list tool, so no list action is modelled. The guard is stated as a best-effort check of command and pattern text, not a sandbox: nested interpreters, obfuscation, variables, symlinks and native code execution still reach host authority, and the bound guarantees the session-visible error, not that the underlying work stopped. TDR-0089 is not edited and nothing is superseded. The record is `Proposed`; the owner accepts it at the GH-468 pull-request review."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os: the lane containment boundary for shell and glob and the per-tool-call bound, carried by one committed harness plugin"
decision_scope: repo
review_date: null
ados_distribution: internal
business_impact: "A lane's shell command or glob pattern that names a path outside its worktree and state root is refused with a named boundary the session can read, so the incident class that opened GH-427, a shell search of the host, is answered for every command whose text shows the path, and one tool call can no longer hold a lane open indefinitely: past the bound the call returns a named error and the session continues. The price is one committed plugin file that loads for every OpenCode session in a checkout that carries it, a guard that is a best-effort text check and not a sandbox, and a 45-minute default bound whose calibration is unmeasured."
customer_impact: "An operator sees a lane refuse `find /`, `cat /etc/hostname` or an absolute external glob with a named message instead of reading the host or returning nothing silently, and sees a call that outlives the bound end with a named error while the lane continues. An operator must not read this as a sandbox: a command that builds its path at run time, a nested interpreter, obfuscation or a compiled binary still reaches the host with the user's authority. An operator whose lane legitimately runs one tool call longer than 45 minutes sees it cut; the cut is reversed by editing the committed file. Adopters of the product receive nothing through the installer: the plugin loads from a checkout that carries `.opencode/plugin/`."
classification:
  domains: [security, harness, containment, dispatch, delivery-lifecycle, operations]
  archetype: design
  environment: complicated
  rigor: R2
  reversibility: easy
  stakes: high
  urgency: medium
  uncertainty: medium
  blast_radius: team
  recurrence: recurring
governance:
  driver: "@decision-advisor (the GH-468 pre-contract live probe of 2027-01-01 routes the record to this agent before contract authoring, as the new decision TDR-0089 revisit trigger 5 requires)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-468 pull-request review; AI does not accept this R2 record and grants no authority until then"
  contributors:
    - "@pm (the GH-468 pre-contract live probe of 2027-01-01 on the installed harness, recorded in the change's pm-notes: the tool surface, the committed block's refusals, the unguarded glob and shell results, the live store shape, the plugin API v2 surface, the named-boundary guard and the tool-call bound cut)"
    - "@decision-advisor (repository analysis over the predecessor record, the committed permission block, the configuration catalog, the version-window constant, the release-affecting area, the installer's copy set and the current-truth pages; this record)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-468 pull-request review)"
  performers:
    - "GH-468's delivery phase (the committed plugin carrying the guard and the bound, and the real long-call fixture)"
    - "@contract-author (the GH-468 contract, whose decisions are the local statement of this record and cite it)"
    - "@doc-syncer (the harness-adapters, agents-and-commands, config-layer and state-layer current-truth pages)"
    - "@committer (this record and its index row, through the commit primitive)"
  informed:
    - "Operators of lanes and of any OpenCode session in a checkout that carries `.opencode/plugin/`: an escaping shell command or glob pattern is refused with a named boundary, a tool call is bounded, and the guard is not a sandbox"
    - "Adopters of the product: the plugin is loaded from a checkout and is not installed by the installer"
    - "Authors of network egress, sandbox, command allowlist, Claude Code bound or bound-configuration policy: each is outside this record"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "A harness generation changes the plugin API shape, the resources the `permission.evaluate` hook receives for `shell` or `glob`, or the `tool.transform` wrapper semantics, or the supported window moves: the plugin's load and both arms are re-read against the new generation."
  - "A shell command or glob pattern that references a path outside the declared directories is observed to pass the guard, through a variable, a nested interpreter, obfuscation, a symlink or a relative `path` option, and the class is wanted closed: an operating-system sandbox or a command allowlist is then a new decision against this record."
  - "The bound is observed to cut a legitimate call, a model is observed to loop on the bound error, or the bound is shown not to stop the underlying work and that is judged insufficient: the default and the firing behaviour are reopened."
  - "A `list` tool appears in the installed harness's tool surface: the no-list statement of this record is reopened."
  - "A configuration key, environment variable or command-line flag for the bound is proposed: the no-configuration statement (D-5) is reopened as a decision, never added as an implementation detail."
  - "A tool not named here, `execute` included, is shown to run a shell command or a glob without passing the permission evaluation or the transform wrapper: the boundary's reach is reopened."
  - "A seat is blocked from ordinary work by the guard, by the shared host shell-output tree, a device path or a token read as a path: the declared directory set is reopened."
  - "The plugin directory is proposed to join the installer's copy set so adopter projects receive it: the blast radius changes from this repository's checkouts to every install."
  - "Network egress for `webfetch` or `websearch`, or a Claude Code bound, is proposed: each stays the separate owner decision TDR-0089 names."
links:
  # The id TDR-0105 was verified as the next free TDR id at authoring time on
  # 2027-01-01: doc/decisions/TDR-*.md ends at TDR-0104, doc/decisions/00-index.md
  # ends at TDR-0104, and the local main-tools and origin/main-tools refs carry no
  # TDR-0105 (no fetch was made). A sibling lane that lands its own TDR-0105 first
  # renumbers the record that lands second.
  related_changes: ["GH-468"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/changes/2027-01/2027-01-01--GH-468--lane-containment-shell-glob-and-tool-call-bound/chg-GH-468-pm-notes.yaml"
    - "doc/spec/features/feature-harness-adapters.md"
    - "doc/spec/features/feature-agents-and-commands.md"
    - "doc/spec/features/feature-config-layer.md"
    - "doc/spec/features/feature-state-layer.md"
  contracts:
    - ".opencode/opencode.jsonc"
    - "packages/core/src/contracts/harness.ts"
    - "packages/core/src/config/catalog.ts"
    - "scripts/checks/changeset/classification.ts"
    - "scripts/install.sh"
    - "tests/checks/harness-lane-containment.test.ts"
  diagrams: []
  decisions: ["TDR-0089", "TDR-0051", "TDR-0052", "TDR-0088", "TDR-0083", "TDR-0091", "TDR-0043", "TDR-0040", "TDR-0082", "ADR-0008"]
  experiments: []
  metrics: []
  roadmap_items: ["M4"]
---

# TDR-0105: A Lane's Shell and Glob Containment and Its Per-Tool-Call Bound Are Carried by One Committed Harness Plugin — Named Boundary Refusals for Path References Outside the Lane's Declared Directories, an In-Harness Bound That Replaces the Withdrawn Store-Read Design, No List Tool to Contain, and the Guard Stated as Best Effort, Not a Sandbox

> **Traceability.** This is the new decision TDR-0089's revisit trigger 5 requires: "A delivered mechanism for shell, glob, list or the tool-call bound is proposed. Each is an explicit residual tracked by #468 and is not delivered by GH-427; a proposal is a new decision against this record and does not reopen the read, grep and edit boundary." Change GH-468 delivers that mechanism. Its pre-contract live probe of 2027-01-01, recorded in the change's pm-notes, named the smallest candidate mechanism and routed the record to `@decision-advisor` before contract authoring, so the GH-468 contract is written after this record and cites it; the contract's decisions are the local statement of this record, not a second decision. The record is `Proposed`; the owner accepts it at the GH-468 pull-request review.

## Context

The predecessor record, the committed configuration, the ticket, the current-truth pages and the code were read on 2027-01-01; the live facts are the GH-468 pre-contract probe of the same day on the installed harness.

- **FACT:** TDR-0089 (GH-427, amended by GH-528 and GH-567) carries a lane's read, grep and edit containment in the committed `.opencode/opencode.jsonc` and declares shell, glob, list and the tool-call bound's live source as residuals tracked by #468. Its D4 recorded the bound's store-read design as "a recorded option for #468", explicitly "not a decision of this record". TDR-0089 is `Proposed` with an empty `superseded_by`.
- **FACT:** The committed `permissions` block is an ordered list of 25 rules that begins with `external_directory *` deny, re-allows the default state root `~/.jaiship-state`, denies and then carves out the managed-worktree, repository-shared local and shared host shell-output subtrees. It carries no `shell`, `glob` or bound rule, and its comment names glob, list, the withdrawn tool-call bound and shell containment as "#468 residuals, not claims of this block" (the file, read 2027-01-01).
- **FACT:** Ticket GH-468 asks for the rest with named options: shell contained by "a narrow command allowlist, harness plugin, or a sandbox" so that "the refusal must be visible to the session, not silent suppression"; glob made to "refuse outside the declared directories with a named boundary (or disable/rewrap it)"; the bound re-sourced "from the live store (`session_message`) or a plugin hook, with a real long-call fixture"; and the contract re-expressed to the installed harness's real tool set, because the harness must not be modelled with "a tool the harness does not expose".
- **FACT (live):** The installed harness is `opencode v2.6.7`, not the 2.3.2 of TDR-0089's checks. The shipped supported-window constant still names the minors `2.3` and `2.2` (`HARNESS_SUPPORTED_VERSION_WINDOW`, `packages/core/src/contracts/harness.ts`), so a 2.6.7 host lies inside the window only through TDR-0091's operator `harness.versionWindow` key.
- **FACT (live):** The tool surface seen by the coder seat is `execute`, `edit`, `glob`, `grep`, `read`, `shell`, `skill`, `subagent`, `webfetch`, `websearch` and `write`. No `list` tool exists, and the shell tool is named `shell`.
- **FACT (live):** The committed block holds on 2.6.7: a `read`, `grep`, `edit` or `write` outside the worktree is refused `Permission denied: external_directory`, and each of them inside the worktree succeeds.
- **FACT (live, refuting the block as the carrier for the remaining classes):** Without a guard, `glob` with the pattern `/etc/*.conf` returned "No files found" with no refusal, while `**/*.txt` in the worktree matched; `glob` with the pattern `*.conf` and `path` `/etc` was refused `Permission denied: external_directory`; and the shell commands `find / -maxdepth 2 -name passwd` and `cat /etc/hostname` succeeded.
- **FACT (live):** The host store `~/.local/share/opencode/opencode.db` has `session_part` populated on 2.6.7. During a real 8 s busy-wait shell call the running tool part was observable there as `type='tool'` with `data.name='shell'`, `data.state.status='running'`, `data.state.input.command` and `data.time.created`/`time.ran` and no completed field, while the `session_message` assistant row carries time, agent and model only. On 2.6.7 the live running-call source is `session_part`, not the `session_message` the ticket names; on 2.3.2 `session_part` held zero rows (TDR-0089 D4).
- **FACT (live):** Plugin API v2 discovers and loads `.opencode/plugin/*.ts`. The default export must be an object with `id` and `setup(ctx)`; the v1 async-function shape fails `PluginModule.LoadError`. The context exposes `ctx.location.directory` as the active project or worktree directory, while `process.cwd()` is the host home; `ctx.permission.hook("evaluate")`; `ctx.tool.transform(registry)`; and `ctx.tool.hook("execute.before")` and `"execute.after"`.
- **FACT (live):** `permission.evaluate` receives action `shell` with resources `[command]` and action `glob` with resources `[pattern]`. Setting `effect='deny'` with a message yields a session-visible `permission.rejected` carrying that message. A path-token guard refused `find / -maxdepth 2 -name passwd`, `grep -r root /etc/hosts` and `cat /etc/hostname`, allowed `echo hello`, refused `glob /etc/*.conf` and allowed `glob **/*.txt`; `glob` with `path` `/etc` stayed refused `Permission denied: external_directory`.
- **FACT (live):** A `tool.transform` wrapper that raced the shell execute against a 2,000 ms `Promise.race` and an `AbortSignal` turned an 8 s busy-wait call into a tool error at about 2,001 ms with the session-visible message `LANE_TOOL_CALL_BOUND(GH-468): shell call exceeded the 2000 ms tool-call bound`. The wrapped execute receives an execution context carrying `sessionID`, `agent`, `messageID`, `id`, `progress`, `tool` and `signal`.
- **FACT:** No `.opencode/plugin/` directory exists in the tree. A changed path outside the five documentation-only classes (`doc`, three root files, `.ai/memory`, `.changeset`, `packages/testkit`) is release-affecting by the safe default (`scripts/checks/changeset/classification.ts`, TDR-0083), so the plugin path owes the delivery one changeset. `.opencode/` is an input path of several gate tiers (`packages/core/src/contracts/gate-tier.ts`) and the root of the forbidden-literal prompt-surface scan (`scripts/checks/forbidden-literals.ts`). `scripts/install.sh` copies `.opencode/agents` and `.opencode/commands` and has no plugin copy step; `scripts/build-claude-plugin.sh` transforms agent and command definitions only.
- **FACT:** The delivered `lane` configuration branch declares thirteen keys and no tool-call bound (`packages/core/src/config/catalog.ts`, `LANE_BRANCH`).
- **FACT:** Four current-truth pages state the residuals with their 2.3.2 evidence: the harness-adapters page ("Declared residuals (#468)"), the agents-and-commands page, the config-layer page and the state-layer page.
- **Why now:** The delivery of GH-468 would make three things precedent: the first executable plugin committed under `.opencode/`, a shell and glob refusal that loads for every OpenCode session in a checkout that carries it, and a bound that can end a tool call. TDR-0089 trigger 5 routes exactly this to a new record, and the probe has replaced the ticket's premises with observed facts (the harness generation, the tool names, the live store table, the plugin surface), so the record can state what the mechanism does and where it stops.

## Problem Framing (Clarified)

**The decision question.** What carries a lane's shell and glob containment and its per-tool-call bound, so that an escaping command or pattern is refused with a boundary the session can read, one tool call cannot run unbounded, and every claim matches what the mechanism does on the installed harness, without reopening the read, grep and edit boundary?

**What is happening now.** A lane's read, grep and edit are bounded by the committed rule list. Its shell is not: a command runs with the host user's filesystem, process and network authority, and the harness's own directory check did not refuse `find /` on 2.3.2 or on 2.6.7, where `cat /etc/hostname` ran as well. An external glob neither searches nor refuses: it returns nothing, silently. And nothing ends a tool call that does not return.

**Root cause versus symptom.** The symptoms are a lane that reads the host through shell, a glob that says nothing, and a call that can hold a lane open (the thirty-minute home-directory search that opened GH-427). The causes are three absences, one per surface. On the permission surface, the ordered rule list has no way to see a path inside a command string or a pattern, so it cannot express these classes. On the execution surface, a call's lifetime lives inside the harness process, and nothing in the product can reach it. On the store surface, a persisted running part is a record written after the fact, so a design that reads the store can only observe a long call and terminate its session, never cut the call. A mechanism for each class therefore has to live on the surface where the fact lives.

**5 Whys** (on "a lane's shell command read the host"): the command ran because nothing refused it, because the committed rule list cannot match a path inside a command, because the rule list evaluates tool actions and resources and a shell command is one opaque string, because the harness offers no rule form that parses it, because no change had put a check where the command is evaluated. The root cause is the absence of a check at the permission evaluation, not the absence of an instruction in a prompt.

**Three sub-questions follow:**

1. **Carrier.** Where does the check live so that every seat in a session inherits it, cannot drift per lane, and is undone by one reviewable change?
2. **Scope of the claim.** Which commands and patterns are refused, against which directories, with what message, and what passes the check?
3. **The bound and the residual.** What exactly is the bound's statement (default, disable, override), what does firing guarantee, and what becomes of `list`?

**Unreachability is not authority.** The shell result and the silent glob are observed on the installed harness, so ALT-0 is rejected on the evidence, not on exposure.

**What this decision does not decide.** It does not contain network egress (`webfetch` and `websearch` keep the base policy; TDR-0089 trigger 1). It does not build an operating-system sandbox or a command allowlist (ALT-1 and ALT-2, each a revisit trigger). It does not deliver a Claude Code bound or plugin, a `lane.tool-call-bound` key, a `list` action, or a bound classification or evidence family. It does not reopen TDR-0089 C-1 to C-4: the read, grep and edit boundary, its state-root policy and the state-location stanza stand unedited.

**Scope of the claim, stated before the alternatives.** The guard is a boundary of path reference in text. It sees what a command or pattern says, not what it does: a command may read or write anything its text does not name, build a path at run time, or start an interpreter, and the guard will not know. The decision is therefore about a refusal that is real for the class it sees and truthful about the class it does not, not about isolation. TDR-0089's distinction stands: this is a tool-surface rule, and a permitted shell command keeps the host user's process authority.

## Constraints (Hard Requirements)

### C-1: An escaping shell command and an escaping glob pattern are refused with a boundary the session can read, for every seat

- **Statement:** A `shell` command or a `glob` pattern whose literal text references a path outside the lane's declared directories (D-1) is refused for every agent definition and every subagent in a session that loads the plugin. The refusal is session-visible and carries a stable named identity that names the class (shell or glob); it is never silent suppression and never a silent empty result.
- **Source:** AC (GH-468 scope: "refused with a named boundary; the refusal must be visible to the session, not silent suppression") + prior decision (TDR-0089 revisit trigger 5, C-5 and C-6)
- **Verification:** test (the guard evaluated as a pure function over a corpus of refused and allowed commands and patterns) + demonstration (the live probe on the installed harness records each refusal with its message)
- **Negotiable:** no

### C-2: The lane's ordinary work is not blocked

- **Statement:** A shell command with no path reference, and a command or pattern whose path references stay inside the declared directories, run unchanged. A relative pattern that does not escape the worktree matches as before. No ordinary lane step is refused by the guard.
- **Source:** AC (GH-468) + internal standard (a containment that blocks ordinary work is a defect; TDR-0089 C-2)
- **Verification:** test (the allowed side of the corpus, including tokens that are not paths) + demonstration (the probe's allowed commands and pattern)
- **Negotiable:** no

### C-3: The read, grep and edit boundary is not reopened, and the new mechanism adds denials only

- **Statement:** Every refusal the committed `permissions` block and the harness's built-in `external_directory` check deliver for read, grep, edit and write is preserved. The new mechanism never turns a deny into an allow: when its check finds no escaping reference it returns no verdict and leaves the decision to the committed rules and the built-in check, including the built-in refusal of an external glob `path` option.
- **Source:** prior decision (TDR-0089 C-1, C-3 and revisit trigger 5: the proposal "does not reopen the read, grep and edit boundary")
- **Verification:** test (the existing read, grep and edit rule evaluation passes with no rule edited) + code review (the mechanism denies or stays silent)
- **Negotiable:** no

### C-4: Every containment claim is truthful about what the mechanism does and does not do

- **Statement:** Each statement in this record and in the reconciled documentation matches the mechanism: the guard is a best-effort check of command and pattern text and not a sandbox, and the classes that pass it are named (a path built at run time, a nested interpreter, obfuscation, a symlink, native code execution). The bound's guarantee is the session-visible error, and nothing stronger is claimed for it than the fixture observes. No page or prompt says shell or glob is "contained" without that qualification.
- **Source:** internal standard (the record's own discipline) + prior decision (TDR-0089 C-3)
- **Verification:** code review (each claim read against the plugin and the fixture's observation) + demonstration (the probe records what passed and what was refused)
- **Negotiable:** no

### C-5: No tool is fabricated

- **Statement:** No `list` action is modelled, guarded or claimed, because the installed harness exposes no `list` tool. The record states that truth rather than a boundary for a tool that does not exist.
- **Source:** AC (GH-468 scope: "do not model a tool the harness does not expose") + the live tool surface
- **Verification:** code review (no `list` rule, test arm, guard branch or page claim)
- **Negotiable:** no

### C-6: A single tool call cannot run unbounded, and the bound is demonstrated on the installed harness

- **Statement:** A tool call that outlives the bound ends with a session-visible named error while the session continues. The bound is demonstrated by a real long-call fixture on the installed harness, and the record states its live source truthfully: the call's execution inside the harness, not a persisted store read.
- **Source:** AC (GH-468 scope: "with a real long-call fixture") + prior decision (TDR-0089 C-7 and D4)
- **Verification:** demonstration (the fixture's long call is cut near a short bound) + test (the bound's construction: the default, the disable value and the refusal of an invalid value)
- **Negotiable:** no

### C-7: The mechanism is carried by the harness's own committed surface, in one reversible file

- **Statement:** The guard and the bound are carried by one committed plugin file that the harness loads on its own. The delivery adds no product package, port, API, configuration key, state record kind or evidence family; no runtime dependency; no generated per-lane artifact; no new service; and no Claude Code change. The whole decision is undone by editing or removing the file through a reviewable change.
- **Source:** internal standard (the repository's lean-process and reversibility principles) + prior decision (ADR-0008's no-per-spawn-document rule as delivered by TDR-0040 and narrowed by TDR-0082; TDR-0089 C-8)
- **Verification:** code review (the changed paths are the plugin file, its tests, the owed changeset, the pages and the contract) + review of the change's changed paths
- **Negotiable:** no

> **Table stakes:** the delivered terminate contract (TDR-0051), the stall ladder (TDR-0052, TDR-0088), the harness version window and its operator admission (TDR-0043, TDR-0091), the state-location stanza and the closed capability and outcome vocabularies (ADR-0008). Every alternative below keeps them, and none eliminates an alternative.

## Decision Drivers

**Security drivers (ranked):**

1. **A named refusal over silent suppression.** The session and the operator see what was refused and why, for the classes the mechanism can see.
2. **No seat left out.** The check is stated once where every seat in the session inherits it, and no agent-level rule can silently reopen it.
3. **Truth over a stronger-looking claim.** A guard that is stated as a guard beats a containment claim with a counterexample.

**Technical drivers:**

4. **Enforce where the fact lives.** A bound can cut a call only from inside the harness; a store read observes after the fact and can only end the session.
5. **Least mechanism.** One file the harness already loads; no product code, no key, no service, no per-lane document.
6. **Offline-provable and live-confirmed.** The check is a pure function over text, and each delivered arm has a live observation.
7. **Reversible by one committed file.**

**Operational drivers:**

8. **Operator legibility.** A stable named message for each refusal, and a named error when a call is cut.
9. **Low ceremony.** A committed file changed by a reviewable change.
10. **No new platform dependency.** No sandbox runtime, no sidecar, no harness fork.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor`, on the GH-468 pre-contract probe's routing note and TDR-0089 revisit trigger 5.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-468 pull-request review. The AI does not accept this record; `decision_date` stays null until that acceptance.
- **Contributors:** `@pm` (the pre-contract live probe of 2027-01-01 and its routing note), `@decision-advisor` (repository analysis and this record).
- **Required reviewers:** `@reviewer`; the human owner at the GH-468 pull-request review. No `@decision-critic` pass is commissioned at authoring: this is an R2 record whose load-bearing facts are the live probe, the committed configuration and the code read directly, and the change's own readiness gate and review read the delivered plugin. A reviewer who wants an independent challenge requests it before the record is accepted.
- **Performers:** GH-468's delivery phase (the plugin and the fixture), `@contract-author` (the contract), `@doc-syncer` (the pages), `@committer` (this record and its index row).
- **Informed:** operators of lanes and of any OpenCode session in a checkout that carries `.opencode/plugin/`; adopters of the product; authors of network, sandbox, allowlist, Claude Code or bound-configuration policy.

**Type and rigor note.** TDR. The ticket routes this as a new decision against TDR-0089, itself a TDR, and the question is a mechanism inside an established architecture: it runs on the harness's own plugin surface, adds no product contract, port or API, and is reversed by editing one file. The blast radius is `team`, which the ADR/TDR tie-breaker would read toward ADR if the decision were hard to reverse or introduced an architecture-level contract; it does neither, and the type is the caller's. It is R2, not R1: it is precedent-setting (the first committed plugin, a refusal and a bound that load for every session in a checkout), it changes the security posture, and several first claims of the ticket were refuted by the probe. It is not R3: the decision is reversible by one file, has no data or state migration, and its unknowns are disclosed with a named check or a declared limit rather than an irreversible commitment.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| The installed harness is `opencode v2.6.7`; its tool surface for the coder seat is eleven tools with no `list` and a tool named `shell` | FACT (live) | GH-468 pm-notes, probe of 2027-01-01 | C-5 and the shell arm would name the wrong surface | High |
| `read`, `grep`, `edit` and `write` outside the worktree are refused `Permission denied: external_directory` on 2.6.7 and succeed inside it | FACT (live) | the same probe | TDR-0089 C-1 would reopen instead of this record being additive | High |
| Without a guard, `glob /etc/*.conf` returns "No files found" with no refusal, while the same pattern with `path` `/etc` is refused `external_directory` | FACT (live, refuting) | the same probe | The glob arm would be unnecessary, or the `path` option would need a guard | High |
| Without a guard, `find / -maxdepth 2 -name passwd` and `cat /etc/hostname` succeed on 2.6.7 | FACT (live, refuting) | the same probe | The shell arm would be unnecessary | High |
| On 2.6.7 `session_part` is populated and holds the running tool part during a real call; `session_message` carries no tool content | FACT (live) | the same probe, `~/.local/share/opencode/opencode.db` | A store-read bound would read the wrong table; the ticket's premise would hold | High |
| Plugin API v2 loads `.opencode/plugin/*.ts`; the default export is `{ id, setup(ctx) }`; the v1 shape fails `PluginModule.LoadError`; `ctx.location.directory` is the project directory while `process.cwd()` is the host home | FACT (live) | the same probe | The carrier would not load, or would root the boundary at the wrong directory | High |
| `permission.evaluate` receives `shell` with `[command]` and `glob` with `[pattern]`; a deny with a message is session-visible; a path-token guard refused three escaping commands and one absolute pattern and allowed `echo hello` and `**/*.txt` | FACT (live) | the same probe | The guard could not see the text it checks, or its refusal would be silent | High |
| A `tool.transform` wrapper with a 2,000 ms race cut an 8 s call at about 2,001 ms with a session-visible named message | FACT (live) | the same probe | The bound could not be enforced inside the harness | High |
| The committed block has 25 ordered rules and no `shell`, `glob` or bound rule | FACT | `.opencode/opencode.jsonc`, read 2027-01-01 | A rule could express the remaining classes and a plugin would be excess mechanism | High |
| The `lane` configuration branch declares thirteen keys and no bound | FACT | `packages/core/src/config/catalog.ts`, `LANE_BRANCH` | The record would describe a key that exists | High |
| `.opencode/plugin/` does not exist; a path outside the five documentation-only classes is release-affecting; `.opencode/` is a gate-tier input; the installer copies agents and commands and has no plugin step | FACT | `scripts/checks/changeset/classification.ts`; `packages/core/src/contracts/gate-tier.ts`; `scripts/install.sh`; `scripts/build-claude-plugin.sh` | The blast radius or the owed changeset would be misstated | High |
| The shipped supported window names the minors `2.3` and `2.2`, so a 2.6.7 host lies inside it only through the operator key | FACT | `packages/core/src/contracts/harness.ts`, `HARNESS_SUPPORTED_VERSION_WINDOW`; TDR-0091 | The probe would describe a host the product admits by default | High |
| TDR-0089 trigger 5 routes a delivered mechanism to a new decision, and its D4 recorded an option and not a decision | FACT | TDR-0089, revisit trigger 5 and D4 | This record would supersede rather than sit beside its predecessor | High |
| The 2,700,000 ms default exceeds the longest legitimate tool call in a lane | ASSUMPTION | the withdrawn design's stated default (TDR-0089 D4); unmeasured | A legitimate build, gate run or subagent call is cut with a named error the model may retry | Low |
| A subagent's tool calls pass through the same permission evaluation and the same transform wrapper as its parent session's | ASSUMPTION | not probed; the plugin is loaded per project | "Every seat" would not include subagents, and their shell and glob calls would be unguarded and unbounded | Medium |
| The plugin's verdict is applied after the committed rules, so its deny is final and its silence leaves the committed verdict | ASSUMPTION | the probe shows a plugin deny overriding an otherwise allowed command; it does not show a plugin allow overriding a committed deny, and the design does not rely on one | C-3's ordering would need a different proof | Medium |
| Whether a tool honours the abort and stops its underlying work when the bound fires, or only has its result abandoned | TO-CONFIRM | the probe shows the error at about 2,001 ms and not what became of the 8 s process | The bound guarantees less than "the call stopped"; the record claims only the error until the fixture observes it | Low |
| Whether the built-in `external_directory` check refuses a relative `path` option on `glob` that escapes the worktree | TO-CONFIRM | only an absolute external `path` (`/etc`) was probed and refused; the hook receives the pattern only | A glob escape would exist that the plugin cannot see | Low |
| What `execute` runs, and whether tool calls it scripts pass the permission evaluation and the transform wrapper | TO-CONFIRM | not probed | A tool could reach shell or glob outside both arms | Low |
| Whether the harness starts a session whose plugin fails to load, and whether the v2 plugin shape loads on a minor inside the shipped window | TO-CONFIRM | not probed; proven on 2.6.7 only | On some hosts the plugin would not load, and the guard and the bound would be absent there | Low |

## Mental Models & Techniques Used

- **First principles:** what must be true for a refusal to be a boundary? (i) a check exists where every call passes; (ii) it runs before the call executes; (iii) its verdict reaches the session; (iv) no later step re-allows the class; (v) the mechanism's limits are stated. For shell and glob, (ii) and (iii) hold through the permission evaluation, and (i) holds only for a command or pattern whose text shows the path, which is exactly why the result is a guard and not a sandbox. For the bound, (i) to (iii) hold at the execute promise.
- **Inversion:** what makes the claim false? `python3 -c` reading a file, `X=/etc; cat $X/hostname`, a base64-decoded command, a compiled binary, a symlink inside the worktree, a relative `path` option on glob, a call scripted through `execute`. Each is named in D-6 as a class that passes, not argued away.
- **Second-order thinking:** a bound in the harness cuts one call and leaves the session alive, where a store-read bound ends the session and consumes a restart; a cut call returns an error the model can act on at once, but it can also retry at once, so the bound is per call and not a budget; putting the instruction in a prompt would change what the model is told and not what the harness permits.
- **Systems thinking:** three surfaces carry three different facts. The permission surface holds the decision before a call, the execution surface holds the call itself, and the store surface holds a record written after it. Each class is enforced on the surface where its fact lives, and a claim is checked at every consumer it reaches: every seat, every subagent, every checkout that carries the file.
- **Opportunity cost and least mechanism:** an operating-system sandbox buys real isolation at the cost of a per-host runtime dependency, a per-lane confinement document and a wider allowlist for the toolchain; the plugin buys a named refusal for the incident's class and a bounded call for the price of one file.
- **Checking a claim against its producing mechanism:** the probe's "the call was cut" is a claim about the session, and it is not extended to the underlying process; the probe's "the guard refused" is a claim about four commands, and it is not extended to shell as a class.

## Alternatives Considered

The decision has one axis, the carrier of all three mechanisms, because the probe showed that one plugin surface can carry both the guard and the bound and that the committed rule list cannot carry either.

### Per-Alternative Constraint-Compliance Evaluation

| | C-1 named refusal, every seat | C-2 ordinary work preserved | C-3 denials only, boundary not reopened | C-4 truthful claim | C-5 no fabricated tool | C-6 bound demonstrated, live source truthful | C-7 one committed file, no product change |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 keep the block and the residuals | ❌ | ✅ | ✅ | ✅ (claims nothing) | ✅ | ❌ | ✅ (ships nothing) |
| ALT-1 command allowlist and glob rules in the committed block | ❌ | ❌ | ✅ | ✅ | ✅ | ❌ | ✅ |
| ALT-2 operating-system sandbox per lane | ❌ | ❌ | ✅ | ✅ | ✅ | ❌ | ❌ |
| ALT-3 store-read bound, with the plugin as guard only | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| ALT-4 selected: one committed plugin, guard and bound | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

Legend: ✅ passes, ❌ fails. Every constraint is `Negotiable: no`, so no accepted-risk exception exists and no driver score rescues a failing option.

### Alternative 0: Do Nothing, Keep the Committed Block and the Residuals

- **Eligibility:** Not eligible (fails C-1 and C-6).
- **Summary:** Ship no mechanism; shell and glob stay declared residuals tracked by #468 and a tool call stays unbounded.
- **Constraint compliance:** C-2, C-3, C-4, C-5 and C-7 pass because nothing is claimed or shipped; C-1 and C-6 fail.
- **Driver fit:** Serves 9 and 10 only.
- **Pros:** Zero change; no new file under `.opencode/`.
- **Cons:** Reproduces the shell result and the silent glob on the installed harness; leaves a call unbounded; leaves the ticket unanswered.
- **Why rejected:** The results are observed, and the ticket asks for the mechanism.

### Alternative 1: A Narrow Command Allowlist and Glob Rules in the Committed Rule List

- **Eligibility:** Not eligible (fails C-1 and C-2).
- **Summary:** Add `shell` and `glob` rules to the committed block: deny shell, then allow a listed set of command prefixes; constrain `glob` by a rule over its pattern text.
- **Constraint compliance:** C-3, C-4, C-5 and C-7 pass. It fails C-1 because a prefix cannot tell `find . -name x` from `find / -name passwd`: the ordinary form and the escaping one share a prefix, so the list either passes the escape or blocks the work, and no probe shows a `glob` rule refusing an absolute pattern. It fails C-2 because a composed command (a pipe, `&&`, an environment prefix) matches no listed prefix. It carries no bound.
- **Driver fit:** Serves 5, 7, 9 and 10; fails 1, 4 and 6.
- **Pros:** No plugin; the carrier stays the block the lane already loads.
- **Cons:** Over-blocks ordinary composed commands and under-contains allowed prefixes; the refusal is a rule match and does not name the path; no bound.
- **Why rejected:** It is both too wide and too narrow at once, and it cannot carry the bound. It remains a revisit trigger if an allowlist is wanted beside the guard.

### Alternative 2: An Operating-System Sandbox per Lane

- **Eligibility:** Not eligible (fails C-1, C-2, C-6 and C-7).
- **Summary:** Run each lane session, or each shell call, under an operating-system confinement whose filesystem allowlist equals the declared directories.
- **Constraint compliance:** C-3, C-4 and C-5 pass. It fails C-1 because the kernel's denial of each file is an operating-system error and not a named boundary the session can read. It fails C-2 because a confinement as strict as the declared directories refuses the toolchain, caches and credentials an ordinary build reads, and one widened to admit them is no longer that boundary. It carries no bound (C-6). It adds a per-host runtime dependency and a per-lane confinement document (C-7).
- **Driver fit:** Serves 3; fails 1, 2, 4, 5, 6, 9 and 10.
- **Pros:** Real isolation, including for nested interpreters and native code; would also contain network egress.
- **Cons:** A new platform dependency per host; the generated per-lane document ADR-0008 forbids; no named refusal; no bound.
- **Why rejected:** It is the stronger isolation and the larger commitment, and it answers neither of this ticket's two named requirements. It is the revisit path if the classes that pass the guard must be closed.

### Alternative 3: The Store-Read Bound Re-Sourced From the Live Store, With the Plugin as Guard Only

- **Eligibility:** Not eligible (fails C-7).
- **Summary:** Deliver the plugin for shell and glob, and re-source the withdrawn design from the populated `session_part`: the dispatch liveness watch reads the persisted running part and terminates the session over the bound, with the `lane.tool-call-bound` key, the `timed-out`/`max-restarts` classification with `detail.commandLine` and the `tool-call-bound:` evidence family.
- **Constraint compliance:** C-1 to C-6 pass: the guard arm is ALT-4's, and on 2.6.7 the store does hold a running part, so a fixture could demonstrate it. It fails C-7: it adds a configuration key, a terminate arm, a classification and an evidence family to the product, and a change to the bound then needs a product release.
- **Driver fit:** Serves 1, 2, 3, 6 and 10; fails 4, 5, 7 and 9.
- **Pros:** The over-bound call is classified in the product's own evidence, and the session is ended rather than left to retry.
- **Cons:** The remedy's blast radius is the whole session, and it consumes a restart from the delivered budget for one long call; the watch observes at its cadence, so the cut is late; and the store's shape is a harness internal that moved between 2.3.2 and 2.6.7, so the design ties the product to a table it does not own.
- **Why rejected:** It is the only other eligible-on-the-bound option, and it fails the least-mechanism constraint while answering a weaker question (end the session) than the ticket asks (bound the call).

### Alternative 4: Selected, One Committed Plugin Carrying the Guard and the Bound

- **Eligibility:** Eligible (passes C-1 to C-7).
- **Summary:** A single committed plugin at `.opencode/plugin/lane-containment.ts`, loaded by the harness from the checkout, denies escaping shell commands and glob patterns through `permission.evaluate` and bounds each tool call through a `tool.transform` wrapper. The committed block is unchanged; no product code, key or evidence changes.
- **Constraint compliance:** C-1 by the named refusals, live-confirmed for the probed corpus; C-2 by the allowed corpus and the probe's allowed commands; C-3 by the deny-or-silent rule and the untouched block; C-4 by D-6's stated limits; C-5 by modelling no `list` action; C-6 by the real long-call fixture and the in-harness source; C-7 by the single file and the unchanged product surface.
- **Driver fit:** Best on all ten.
- **Pros:** One file answers both of the ticket's named requirements for every seat; the refusal and the cut are named and session-visible; the committed block is untouched; reversible by editing one file.
- **Cons:** The guard is a best-effort text check; the bound's default is uncalibrated; the plugin is proven on one harness generation; the first executable code under `.opencode/` sits inside scanned surface.
- **Why chosen:** It is the only alternative that satisfies every constraint, and it enforces each class on the surface where that class's fact lives.

**Two siblings of the selected alternative, rejected inside it.** A `glob` rewrap through `tool.transform` would see the `path` option as well as the pattern, but it would replace the harness's own `external_directory` check with a second implementation of it, and its denial would be a tool error rather than a permission rejection; it becomes necessary only if the relative-`path` check is shown not to refuse an escape (revisit trigger 2). The `execute.before` and `execute.after` hooks bracket a call and cannot cut one; only the transform wrapper holds the execute promise, so the bound lives there. One file carries both mechanisms rather than one file each, because they share the load, the directory set and the reversal.

## Decision

- **Decision:** Adopt **ALT-4**. A lane's shell and glob containment and its per-tool-call bound are carried by one committed harness plugin at `.opencode/plugin/lane-containment.ts`. The committed read, grep and edit block is unchanged. No `list` action is modelled. The withdrawn store-read bound is not delivered.
- **Rationale (tied to drivers):** The check is stated once where every seat inherits it (driver 2) and runs at the permission evaluation and at the execute promise, the two places where the facts live (driver 4). The claim is scoped to what the mechanism sees, with the classes that pass it named (drivers 3 and 6). The carrier is one file the harness loads on its own, with no product change (drivers 5, 7 and 10), and the refusal and the cut are named for the operator (driver 8).
- **Decider:** Juliusz Ćwiąkalski. This record remains `Proposed`; the owner accepts it at the GH-468 pull-request review, and `decision_date` stays null until then.
- **What the human decider accepts at the pull-request review:** (1) the carrier: the first committed plugin, loading for every OpenCode session in a checkout that carries `.opencode/plugin/`; (2) the shell guard as a best-effort check of command text, with its declared directory set and its named refusal; (3) the glob arm over the pattern, with the `path` option left to the harness's own check; (4) the statement that no `list` tool exists to contain; (5) the bound's exact statement, its default, its disable value, its single override and what firing does not guarantee; and (6) the boundary of this record: network egress, an operating-system sandbox, a command allowlist, a Claude Code bound and any bound configuration are not decided here.
- **Conditions for revisit:** the `revisit_triggers` of the front matter; the first retrospective follows the first lane started from `main-tools` after the merge and sets `review_date` at acceptance.

### D-1: The carrier and the declared directories, stated exactly

The carrier is one file, `.opencode/plugin/lane-containment.ts`, a Plugin API v2 module whose default export is an object with `id` and `setup(ctx)`. The harness discovers and loads it from the `.opencode/plugin/` directory of the project checkout it is started in, so it applies to that checkout's lanes, seats and interactive sessions alike, and to no checkout that does not carry the directory; the installer does not copy it, so adopter projects receive nothing from this decision until a later change adds the directory to the copy set.

The plugin's **declared directories** mirror the committed block's ordered truth, and the plugin reads no product configuration to find them:

1. **The active project or worktree directory**, taken from `ctx.location.directory` and never from `process.cwd()`, which is the host home in a dispatched lane. It contains the lane's worktree and the per-change scratch `<changeFolder>/.local`.
2. **The default state root `~/.jaiship-state`**, which is the workstation scope and contains the repository-shared local scope `~/.jaiship-state/projects/<cloneKey>/local`,
3. **minus the sibling managed worktrees** under the state root's `worktrees` subtree that are not the active directory, which the committed block keeps external-denied for every seat and the guard therefore keeps denied.

A closed literal list of benign device paths, `/dev/null` as its motivating member, is admitted so that a redirection to the null device is not refused; the contract enumerates the list, and no regular directory is admitted through it. `/tmp` is outside the set, as it is outside the committed boundary. A state root resolved away from the default is outside the set exactly as it is outside the committed allow, and TDR-0089 D2's disclosed limitation and its remedies carry over unchanged.

### D-2: The shell guard

**What is examined.** The literal text of the `shell` command, as the resource the `permission.evaluate` hook receives. The guard reads path references in that text: an absolute path, a home-relative path beginning with `~`, and a relative path that escapes the active directory through a parent segment.

**What is refused.** A command with a path reference that resolves outside the declared directories is refused with a session-visible message whose stable identity names the shell class; the probe's read `LANE_BOUNDARY(GH-468): shell command references an absolute path outside the worktree boundary`. The contract fixes the identity; it is the same for every seat.

**What is allowed.** A command with no path reference, and a command whose path references stay inside the declared directories, receives no verdict from the plugin, and the committed rules decide. The probe allowed `echo hello`.

**What the boundary is not.** It is a boundary of path reference, not of reading against writing: a command that references an allowed directory may read or write it, the state store included, as any shell command could before this decision, and the store's fence and single-writer rules remain its integrity control (TDR-0089 D2). The shared host shell-output tree that GH-567 admits to `read` is not in the declared set: its files are read with the `read` tool, and a shell command that names them is refused.

### D-3: The glob arm

The guard reads the `glob` **pattern** as the resource the hook receives. An absolute pattern and a pattern that escapes the active directory through a parent segment are refused with a session-visible message whose stable identity names the glob class; the probe refused `/etc/*.conf` with `LANE_BOUNDARY(GH-468): glob pattern targets an absolute path outside the worktree boundary`. A relative pattern that does not escape receives no verdict; the probe allowed `**/*.txt`.

The **`path` option** is not a resource the hook receives, so the plugin does not guard it. It stays with the harness's built-in `external_directory` check, which refused `path` `/etc` before and after the guard was loaded. Whether that check also refuses a relative `path` that escapes the worktree was not probed; if it does not, the rewrap is the remedy and a revisit trigger fires.

### D-4: List

The installed harness exposes no `list` tool on 2.6.7, as on 2.3.2. No `list` action is modelled, guarded or claimed, and no test or page asserts one. The residual is closed by a fact rather than by a mechanism; a later generation that exposes a `list` tool reopens it.

### D-5: The tool-call bound, stated exactly

1. **Scope.** One bound per tool call, for every tool the registry exposes to a session that loads the plugin and for every seat. It is not a session budget and not a cumulative budget: a model that receives the bound error may issue another call, and each call is bounded anew.
2. **Default.** 2,700,000 ms (forty-five minutes), carried over from the withdrawn design's stated default. Its calibration against real lane calls is unmeasured (the evidence table's assumption).
3. **Disable value.** `0` disables the bound: a plugin built with `0` installs no race and cuts no call. A bound that is neither a positive integer nor `0` is a construction error and never a silent disable.
4. **No configuration surface.** No configuration key, environment variable or command-line flag reads or changes the bound. The `lane` branch is unchanged and `lane.tool-call-bound` is not delivered. The bound is a property of the committed plugin module.
5. **The only override is the factory.** The module's default export is the plugin built with the default bound. The module also exports a factory that takes the bound in milliseconds and returns a plugin of the same shape. The fixture builds the plugin from the factory with a short bound in a scratch project and runs a real long call there. An operator who wants another bound changes the committed file through a reviewable change, as the committed permission block is changed.
6. **What firing produces.** When a call outlives the bound, the wrapper settles the call with a session-visible named error that names the tool and the bound, and aborts its own signal; the session continues. The probe's read was `LANE_TOOL_CALL_BOUND(GH-468): shell call exceeded the 2000 ms tool-call bound`. The contract fixes the identity.
7. **What firing guarantees, and does not.** It guarantees the session-visible error at the bound. It does not by itself establish that the tool's underlying work stopped, which the fixture owes an observation of; it does not terminate the session; it consumes no restart, and the stall ladder is untouched; and it writes no product evidence and produces no classification token.
8. **What it replaces.** TDR-0089 D4's retained option. No liveness watch reads a persisted running part, there is no over-bound terminate (TDR-0051), no `timed-out`/`max-restarts` classification with `detail.commandLine`, and no `tool-call-bound:` evidence family. D4 asked #468 to re-establish three things. The live source is the call's execution inside the harness, and no store. The generation is the installed 2.6.7, operator-admitted under TDR-0091, with the plugin surface proven there only. The classification is none, because no terminate happens: the error is the session's to handle.

### D-6: The limits, stated as the claim

- **The shell guard is not a sandbox.** It examines what a command says. A command that builds its path at run time from a variable or a command substitution, decodes an obfuscated path, passes a path through a nested interpreter such as `python3 -c` or `node -e`, follows a symlink out of the worktree, or compiles and runs native code reaches the host with the user's authority. Network egress is untouched. The guard refuses the incident's class, a command whose text names an external path, and nothing more is claimed.
- **The glob arm sees the pattern only.** A relative `path` option that escapes is unprobed (D-3), and brace or character-class patterns are read as text.
- **The bound guarantees the error, not the stop** (D-5, item 7), and it is per call.
- **Tools not named here are unguarded.** `execute`, `skill`, `subagent`, `webfetch` and `websearch` are outside both arms; whether `execute` scripts tool calls through the same evaluation and wrapper is unprobed.
- **The plugin is proven on one generation.** A plugin that fails to load may leave a session unguarded and unbounded, and the v2 shape is not established on the minors inside the shipped window.

### D-7: Relationship to TDR-0089

This record is the new decision TDR-0089 revisit trigger 5 calls for. It amends and supersedes nothing: TDR-0089 is not edited, stays `Proposed` and keeps an empty `superseded_by`. Its C-1 to C-4 (the read, grep and edit boundary, the state-root policy and the state-location stanza) stand as the plugin's foundation, and its D2 limitation, D5 boundary and D7 and D8 amendments are consumed unchanged. Its C-5, C-6 and C-7 stated three classes as residuals and one design as a withdrawn option; this record delivers a mechanism for shell and glob, closes `list` by a fact, and replaces the withdrawn option with the in-harness bound. The four current-truth pages that state the residuals are reconciled by the change, not by this record.

### D-8: Reversibility and blast radius

The decision is undone by removing the plugin file or by editing it, through a reviewable change, with no data migration, no persistent state and no product artifact to unwind. The blast radius is **team**: every OpenCode session in every checkout that carries `.opencode/plugin/`, lanes and interactive sessions alike, every seat and every future change, at no per-lane cost. No store content, no credential and no customer data is moved or rewritten by the mechanism. Because a path outside the five documentation-only classes is release-affecting, the delivery owes one changeset for the plugin path.

### Constraint Compliance Attestation

The chosen alternative satisfies all constraints C-1 to C-7, with the following honest qualification:

- **C-1** is met for the probed corpus by live refusals carrying a named message; a command or pattern outside the corpus is covered by the check's rule and by the unit corpus, not by the probe. Its subagent arm rests on the assumption that a subagent's calls pass the same evaluation, and is owed a live check by the change.
- **C-2** is met by the allowed corpus and the probe's allowed command and pattern.
- **C-3** is met by the deny-or-silent rule and by the committed block's being byte-unchanged; the existing read, grep and edit evaluation must pass with no rule edited.
- **C-4** is met by D-6: the guard, the glob arm, the bound and the unnamed tools are each stated with what passes them. No page or prompt may shorten "best-effort guard" to "contained".
- **C-5** is met by modelling no `list` action.
- **C-6** is met by the fixture once it runs; until then it is a stated obligation of the change, and the live source is stated as the call itself.
- **C-7** is met by the single committed file and the unchanged product surface.
- No constraint is marked `negotiable: yes`, and the chosen alternative is not knowingly violating any. The limits in D-6 are disclosed scope, not waived gates.

## Trade-offs & Consequences

### Positive Outcomes

- One committed file gives every seat in every session that loads it a named refusal for an escaping shell command or glob pattern, and a bounded tool call, at no per-lane cost.
- The incident class that opened GH-427, a shell search of the host, is refused with a message the session can read, and an external glob stops returning nothing silently.
- A call that does not return ends with a named error while the lane continues, so one call can no longer hold a lane open indefinitely.
- The committed read, grep and edit block is untouched, and no product code, key, record kind or evidence family changes.
- The guard's limits and the bound's guarantee are stated in the record, so no reader takes the mechanism for a sandbox.
- The whole decision is reversible by editing one file.

### Negative Outcomes

- The shell guard is a best-effort text check: a determined or merely indirect command still reaches the host, and an operator who reads the refusal as containment is over-reading it.
- The bound's 2,700,000 ms default is uncalibrated, and a legitimate call longer than forty-five minutes is cut with an error the model may retry.
- The bound does not establish that the underlying work stopped, and it is per call, so a model can spend unbounded time across calls.
- The first executable code under `.opencode/` sits inside scanned surface (the forbidden-literal prompt-surface scan and the gate tiers), so the plugin is written to pass them or the change teaches them the new subdirectory.
- The plugin is proven on 2.6.7 only; a host on another minor may load it differently or not at all.
- A shell command that names the shared host shell-output tree is refused although `read` may read it.

### Unresolved Questions

- [ ] What becomes of the underlying process when the bound fires, and does the tool honour the abort signal? (owner: GH-468's real long-call fixture)
- [ ] Does the built-in `external_directory` check refuse a relative `path` option on `glob` that escapes the worktree? (owner: GH-468's live check; a negative answer fires revisit trigger 2)
- [ ] Do a subagent's tool calls pass the same evaluation and wrapper? (owner: GH-468's live check)
- [ ] What can `execute` run, and do its scripted tool calls pass the evaluation and the wrapper? (owner: a later probe; outside this record)
- [ ] Does the harness start a session whose plugin fails to load, and does the v2 plugin shape load on a minor inside the shipped window? (owner: the first retrospective, or a host on such a minor)
- [ ] Should the installer ship the plugin directory so adopter projects receive the guard and the bound? (owner: a later change; revisit trigger 8)
- [ ] Should network egress be brought inside the containment? (owner: the decider; TDR-0089 revisit trigger 1)

## Implementation Plan

1. **The plugin.** One committed module carries the guard, the bound and the factory. Its directory set is read from the plugin context and the committed block's literal roots, with no product configuration read and no key added. The changeset the release gate owes for the plugin path is committed before the first gate run.
2. **The proofs.** The guard is proven offline as a pure function over a refused and allowed corpus, and the committed block's existing read, grep and edit evaluation passes with no rule edited. The bound is proven by a real long-call fixture that builds the plugin from the factory with a short bound, runs a real call in a scratch project, observes the named error near the bound and records what became of the underlying work.
3. **The pages.** The harness-adapters, agents-and-commands, config-layer and state-layer current-truth pages replace their residual statements with the delivered mechanism and its limits, and state that the guard is best effort and the bound guarantees the error. The configuration comment that names the classes as residuals stays true to the block and points to the plugin.
4. **The contract.** The GH-468 contract cites this record in its decisions and fixes what the record leaves to it: the message identities, the device-path list, the tokenizer's rule and the corpus.
5. **Risk mitigation during implementation.** The live check runs in a session rooted at a checkout that carries the plugin and records both the refused and the allowed results. The plugin is kept free of the prior namespace literals so the prompt-surface scan passes. If the relative-`path` check is found not to refuse an escape, the glob rewrap is added in the same change and the record is amended at the pull request.

## Verification Criteria

- **Metric: guard refusal, the offline arm.** The corpus unit test is green: each of the probe's refused commands and patterns is refused and each allowed one is allowed, with tokens that are not paths among the allowed. Window: at delivery and in the full aggregate.
- **Metric: guard refusal, the live arm.** A session rooted at a checkout that carries the plugin refuses the probed escaping commands and the absolute pattern with the named message, allows the probed allowed command and pattern, and keeps refusing `glob` with an external `path`; recorded on the GH-468 pull request. Window: before merge.
- **Metric: the committed block is unchanged.** The existing read, grep and edit evaluation passes with no rule edited, and the change's diff touches no line of the `permissions` array. Window: at delivery and the review.
- **Metric: the bound, the live arm.** The real long-call fixture returns the named error within a stated tolerance of its short bound, and records what became of the underlying process. Window: at delivery and the full aggregate.
- **Metric: the bound's construction.** The default resolves to 2,700,000 ms, `0` installs no race, and an invalid value is refused. Window: at delivery.
- **Metric: no fabricated tool and no withdrawn design.** No `list` rule, test arm or page claim exists, and the delivered change carries no `lane.tool-call-bound` key, store read, terminate arm, classification or `tool-call-bound:` evidence family. Window: the review.
- **Metric: a post-merge lane carries the plugin.** A lane started from `main-tools` after the merge refuses its first escaping shell command with the named message, allows an in-worktree command, and is bounded. Window: the first lane after merge; the record's first retrospective.

## Confidence Rating

**High on the carrier and on the probed arms; medium on the unobserved limits.** The plugin surface, the resources the evaluation hook receives, the named refusals and the bound cut are live observations on the installed 2.6.7. The committed block, the configuration branch, the version-window constant, the release-affecting area and the installer's copy set are read directly. The bound's default is an unmeasured assumption, and what the bound does to the underlying work, the relative `path` option, `execute`, subagents and a failed plugin load are unobserved and labelled so. AI-generated confidence is not evidence; the probe and the change's fixture are.

## References

- [TDR-0089](TDR-0089-lane-containment-committed-permission-and-tool-call-bound.md): revisit trigger 5, C-5 to C-8, D2 (the state-root policy and the tool-surface distinction), D3 (the residuals with their 2.3.2 evidence), D4 (the withdrawn store-read option and its default), and D7 and D8 (the worktree and local-scope amendments).
- GH-468 change pm-notes ([chg-GH-468-pm-notes.yaml](../changes/2027-01/2027-01-01--GH-468--lane-containment-shell-glob-and-tool-call-bound/chg-GH-468-pm-notes.yaml)): the pre-contract live probe of 2027-01-01 on `opencode v2.6.7`, the tool surface, the store shape, the plugin API v2 surface, the named-boundary guard and the tool-call bound cut.
- GitHub issue #468: the scope, its named options and the required real long-call fixture.
- The GH-427 change folder (`doc/changes/2026-12/2026-12-06--GH-427--lane-containment-and-tool-call-bound/`) that TDR-0089 cites: the committed block's origin and the 2.3.2 reference-host checks TDR-0089 records.
- `.opencode/opencode.jsonc`: the committed ordered `permissions` block this decision leaves unchanged.
- `tests/checks/harness-lane-containment.test.ts`: the delivered read, grep and edit rule evaluation that must pass with no rule edited.
- `packages/core/src/contracts/harness.ts` (`HARNESS_SUPPORTED_VERSION_WINDOW`), `packages/core/src/config/catalog.ts` (`LANE_BRANCH`), `scripts/checks/changeset/classification.ts`, `packages/core/src/contracts/gate-tier.ts`, `scripts/checks/forbidden-literals.ts`, `scripts/install.sh`: the version window, the key-free `lane` branch, the release-affecting default, the gate-tier inputs, the prompt-surface scan and the installer's copy set.
- [Harness Adapters](../spec/features/feature-harness-adapters.md) ("Lane containment permissions"), [Agents and Commands](../spec/features/feature-agents-and-commands.md), [Config Layer](../spec/features/feature-config-layer.md), [State Layer](../spec/features/feature-state-layer.md): the current-truth pages this decision's documentation phase reconciles.
- [TDR-0051](TDR-0051-harness-terminate-operation.md), [TDR-0052](TDR-0052-in-process-bounded-restart-loop.md), [TDR-0088](TDR-0088-stall-ladder-resumed-iteration-amends-tdr-0051-tdr-0052.md): the terminate contract and the stall ladder this decision consumes and leaves untouched.
- [TDR-0083](TDR-0083-release-gate-docs-only-boundary-by-changed-paths.md), [TDR-0091](TDR-0091-harness-version-window-operator-admission.md), [TDR-0043](TDR-0043-opencode-harness-adapter-contract.md), [TDR-0040](TDR-0040-harness-seat-spawn-cardinality-and-seat-resolution.md), [TDR-0082](TDR-0082-seat-model-binding-amends-tdr-0040-c-2.md), [ADR-0008](ADR-0008-harness-adapter-contract.md): the changeset boundary, the operator-admitted window, the adapter contract and the no-per-spawn-document rule.
