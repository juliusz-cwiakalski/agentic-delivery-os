---
id: TDR-0089
decision_type: tdr
status: Proposed
created: 2026-12-06
decision_date: null
last_updated: 2026-12-27
summary: "GH-427 DEC-01, DEC-02, DEC-04 and DEC-05, narrowed by the owner's answer CEO-D-197 (2026-12-08) and amended by GH-528 DEC-06/DEC-07 (2026-12-15): a lane's containment is a top-level ordered `permissions` rule list in the committed `.opencode/opencode.jsonc`, loaded with the lane's worktree: `external_directory` denies `*` before any tool rule and then allows the default state root `~/.jaiship-state/**`, so an external read, grep or edit is denied for every seat, and the refusal carries the `external_directory` permission class while the tool's failure header names the target path; no agent-level list declares an `external_directory` action, and agent lists are appended after the global rules, so the boundary survives every seat. The state root stays readable; the state-root edit deny is stated truthfully as holding for seats whose own list does not allow `edit *` (four of eight lists do), and a state root resolved outside the default root (an absolute `<PREFIX>_STATE_DIR` override or the prior identity's root) is an accepted, disclosed limitation whose operator remedy is to extend the committed block in a later change or migrate to the default root, an override-aware mechanism being out of scope. GH-528 amends the block with ordered carve-outs for managed worktrees and the three local-state scopes: `external_directory` denies `~/.jaiship-state/worktrees/*` and `/**` so sibling worktrees stay external-denied for every seat, `external_directory`/`read`/`edit` allow `~/.jaiship-state/projects/*/local/*` and `/**` for the repository-shared local scope, `read *.env` ask, `read *.env.*` ask and `read *.env.example` allow are restated after the state-root read allow so managed-worktree env files keep the harness secret ask, and `edit` allows the worktrees and repository-shared local subtrees after the state-root edit deny so the active worktree and shared local scope are editable while the rest of the state store stays edit-denied for coder/pm/contract-author (the four edit-* seats keep their override); an explicit `lane.worktree-root` inside another state-root subtree outside `worktrees` stays readable but edit-denied for coder/pm/contract-author, a declared limit, and an explicit root outside the state root keeps the `*` sibling denial. The three local-state scopes — workstation `<hostRoot>`, repository-shared `<projectStateRoot>/local` and per-change `<changeFolder>/.local` — are resolved and exposed by `jaiship context scopes <ref>` and named in every seat prompt, the built lifecycle prompt and root `AGENTS.md`, with `.ai/local/**` as checkout-local scratch only. Four mechanisms are explicit residuals tracked by #468 and are not delivered by GH-427: shell containment (a live `find /` succeeded and returned an external password file), glob (a live `glob` external search returned zero matches with no refusal and no directory named), list (the installed 2.3.2 exposes no `list` tool) and the tool-call bound (the installed 2.3.2 `session_part` holds zero rows and its live data is in `session_message`, so the persisted-running-part design needs a redesign). The state-location prompt stanza (the ticket's required behaviour 2) is not a containment mechanism, was not refuted, and stays in the delivered scope. The record is `Proposed`; the owner accepts it at the GH-427 pull-request review. GH-567 amends the record on 2026-12-27 (DEC-01/DEC-03: status remains `Proposed`; shared host shell-output read admission on `~/.local/share/opencode/shell/<shell-dir>/sh_*.out` that is not session-partitioned across host sessions and sibling lanes and counts vary: non-`sh_*.out` files can exist and are read-denied for the five declaring standard seats without an appended `read *` allow (`ceo-assistant`, `coder`, `contract-author`, `pm`, `pr-manager`) and for list-less seats, readable for the six seats appending `read *` allow (`readiness-reviewer`, `review-feedback-applier`, `reviewer`, `toolsmith`, `external-researcher`, `image-generator`), and shell-tree edits are allowed only for the four edit-* seats appending `edit *` allow (`readiness-reviewer`, `review-feedback-applier`, `reviewer`, `toolsmith`) and denied for every other seat (including the two read-only seats `external-researcher` and `image-generator`, which append `edit *` deny); decided 2026-12-27 under delegated autonomous delivery authority (typed question #1) by this lane under user/operator-delegated autonomous delivery authority recorded in pm-notes, not a separate human owner signature, with human owner review at the GH-567 pull request, not accepted now)."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os: the committed lane harness permission boundary, narrowed to external read, grep and edit"
decision_scope: repo
review_date: null
business_impact: "A lane can no longer read, search or write outside its worktree through the read, grep or edit tools, so a home-directory read or grep such as the incident that opened GH-427 is refused instead of performed, with the refusal carrying the `external_directory` permission class, the tool's failure header naming the target path, and no literal directory string printed in the permission message; an ordinary lane step keeps working because the worktree, its tmp and the default state root stay inside the boundary. The boundary is one committed rule list, not one document per lane, and it applies to every seat of every future lane at no per-lane cost; the price is a default-root-only state allowlist and an edit deny that four seats' own lists override. A state root resolved outside the default is refused to lane tools until the block is extended or the root migrated, a declared limitation with a named remedy rather than a silent divergence. Shell, glob, list and the tool-call bound are not contained and not delivered by this change; they are explicit residuals tracked by #468, so an operator must not read this record as a claim that they are closed."
customer_impact: "An operator whose lane attempts a read, grep or edit outside its worktree sees a refusal carrying the `external_directory` permission class, with the tool's failure header naming the target path and no literal directory string printed in the permission message, and the lane continues, instead of a read or a search that succeeds silently. An operator whose lane runs a shell command, a glob search or a list still sees the base policy: a shell `find /` can reach the host, a glob external search returns no refusal, and the installed 2.3.2 exposes no list tool; these are declared residuals tracked by #468, not contained by this change. An operator who runs lanes with an absolute `<PREFIX>_STATE_DIR` override, or on the prior identity's root, finds lane tools denied that state root and must extend the committed block in a later change or migrate to the default; the limitation is disclosed and its remedy is named. The state-location stanza is delivered to every seat, and it names where state lives without claiming containment. Adopters of the product receive the committed read, grep and edit boundary; the residuals and the deferred tool-call bound are documented with #468."
classification:
  domains: [security, harness, configuration, containment, dispatch, delivery-lifecycle, operations]
  archetype: policy
  environment: complicated
  rigor: R2
  reversibility: easy
  stakes: high
  urgency: medium
  uncertainty: medium
  blast_radius: team
  recurrence: recurring
governance:
  driver: "@decision-advisor (GH-427 Definition of Ready iteration 1, finding 10, which routes the precedent-setting containment boundary to a decision record, narrowed by the owner's answer CEO-D-197)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-427 pull-request review; AI does not accept this R2 record"
  contributors:
    - "@readiness-reviewer (GH-427 Definition of Ready iteration 1, 2026-12-06: finding 10 routes the record; finding 1 is the shell coverage gap; finding 2 is the state-root override and prior-root resolution; finding 7 is the agent-level `edit *` allow that overrides the state-root edit deny; finding 11 is the under-anchored permission semantics)"
    - "@contract-author and @pm (GH-427 contract revision 47: DEC-01, DEC-02, DEC-04 and DEC-05, AC-01 to AC-04, PROOF-01 to PROOF-04, API-01, API-02, API-03, API-04 and API-05, RSK-01 to RSK-07, OQ-01 to OQ-03, and the containment-mechanism, residual-evidence and seat-state-locations notes that this record grounds and corrects)"
    - "@acceptance-author (the authored-red TC-01 `tests/checks/harness-lane-containment.test.ts`, which pins the read, grep and edit rule evaluation; the bound tests are withdrawn to #468)"
    - "@decision-advisor (repository analysis, the harness documentation read of 2026-12-06, the reference-host check of 2026-12-07 and this record)"
    - "Owner (CEO-D-197, 2026-12-08: narrowed the delivery to read, grep and edit containment; shell, glob, list and the tool-call bound's live source are explicit residuals tracked by #468; the state-location stanza stays in scope)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-427 pull-request review)"
  performers:
    - "@coder (the committed rule list for external read, grep and edit, and the state-location stanza in every agent definition)"
    - "@doc-syncer (the harness-adapters, state-layer and config-layer current-truth pages and the operator note)"
    - "@committer (this record and its index row, through the commit primitive)"
  informed:
    - "Operators of lanes in this repository and in any checkout that loads its committed harness configuration: the external read, grep and edit boundary applies to every seat; the default state root is allowed; a state root resolved elsewhere is denied to tools; shell, glob and list are residuals"
    - "Adopters of the product: the containment block is this repository's committed configuration and the residuals are documented with #468"
    - "Future authors of network egress, generated sandbox, shell, glob, list or tool-call-bound policy: all are outside this record"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "A network egress policy for `webfetch` or `websearch` is proposed. It keeps the base policy today and is a separate owner decision (the contract's NG-01), weighed against this record's external-directory boundary."
  - "A generated per-lane sandbox document or a wider harness sandbox is proposed. That is the contract's NG-02 and the vector this record rejects for the carrier; a proposal reopens the carrier choice and C-8."
  - "A state root other than the default becomes the ordinary lane default, or a lane is regularly run with an absolute `<PREFIX>_STATE_DIR` override or on the prior identity's root. The static allow then refuses the product's own declared state, and the override-aware mechanism this record defers becomes necessary."
  - "A hard state-root edit deny for every seat is wanted, or a lane seat is observed editing the state root directly. This record's truthful contract leaves the four seats whose own list allows `edit *` able to edit it; adding a per-seat deny is then a new decision against C-3 and the store's single-writer rule."
  - "A delivered mechanism for shell, glob, list or the tool-call bound is proposed. Each is an explicit residual tracked by #468 and is not delivered by GH-427; a proposal is a new decision against this record and does not reopen the read, grep and edit boundary."
  - "A harness generation inside the supported window changes the external-directory ordering for read, grep or edit, or the supported window moves. The read, grep and edit boundary and the residual observations are re-read against the new window; a generation that no longer refuses an external grep reopens C-1."
  - "A later reference-host check cannot refuse an external read, grep or edit. All four external attempts (read, grep, edit and write) were refused at tip `33c5fe894`; a regression reopens C-1."
  - "A seat or agent definition declares an `external_directory` action. The global deny is then no longer the last matching rule for that seat unless its order is checked; a new seat that declares it reopens the boundary's survival for every seat."
  - "The state-location stanza is removed from an agent definition or a seat's prompt no longer carries it. It is delivered required behaviour 2 and is not a containment mechanism; removing it is a new decision against C-4."
links:
  # The id TDR-0089 was verified as the next free TDR id at authoring time on
  # 2026-12-06: doc/decisions/TDR-*.md ends at TDR-0088, doc/decisions/00-index.md
  # ends at TDR-0088, and the sibling local worktree for GH-436 carries no
  # TDR-0089. A sibling lane that lands its own TDR-0089 first renumbers the
  # record that lands second.
  related_changes: ["GH-427", "GH-528", "GH-567", "GH-468"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/changes/2026-12/2026-12-06--GH-427--lane-containment-and-tool-call-bound/chg-GH-427-contract.yaml"
    - "doc/changes/2026-12/2026-12-06--GH-427--lane-containment-and-tool-call-bound/chg-GH-427-pm-notes.yaml"
    - "doc/changes/2026-12/2026-12-06--GH-427--lane-containment-and-tool-call-bound/readiness-review/readiness-iter-1.md"
    - "doc/changes/2026-12/2026-12-15--GH-528--managed-worktree-root-and-scoped-local-state/chg-GH-528-contract.yaml"
    - "doc/spec/features/feature-harness-adapters.md"
    - "doc/spec/features/feature-dispatch-engine.md"
    - "doc/spec/features/feature-state-layer.md"
    - "doc/spec/features/feature-projects.md"
    - "doc/spec/features/feature-config-layer.md"
  contracts:
    - ".opencode/opencode.jsonc"
    - ".opencode/agents/"
    - "tests/checks/harness-lane-containment.test.ts"
    - "packages/core/src/app/state-scope.ts"
    - "packages/core/src/config/catalog.ts"
    - "packages/core/src/contracts/harness.ts"
    - "packages/adapters/src/harness/opencode.ts"
    - "packages/adapters/src/harness/claude.ts"
    - "packages/cli/src/production.ts"
  diagrams: []
  decisions: ["TDR-0051", "TDR-0052", "TDR-0058", "TDR-0040", "TDR-0043", "TDR-0082", "TDR-0088", "TDR-0022", "TDR-0005", "ADR-0008"]
  experiments: []
  metrics: []
  roadmap_items: ["M4-S55"]
---

# TDR-0089: A Lane's Containment Is a Committed Ordered Permission Rule List Scoped to Read, Grep and Edit: External Reads, Searches and Edits Denied for Every Seat, the Default State Root a Static Allow, and Shell, Glob, List and the Tool-Call Bound Declared Residuals Tracked by #468

> **Traceability.** Change GH-427 (milestone story M4-S55), whose contract, at revision 47, states the containment in §decisions **DEC-01** (the carrier and the boundary), **DEC-02** (the bound withdrawn), **DEC-04** (the seat state stanza) and **DEC-05** (the governing record), with §criteria **AC-01** to **AC-04**, §proofs **PROOF-01** to **PROOF-04** and tests **TC-01** and **TC-03**, §flags `security` and `first-of-a-kind`, and §work PH-01 (the block), PH-02 (the seat state stanza), PH-03 (the bound removal) and PH-04 (the pages and the manual check). The Definition of Ready gate's iteration 1 returns NOT_READY with finding 10: the committed global permission block "is a durable system-wide security boundary: it applies to every seat, every future change and every project checkout loaded from this repository ... That is precedent-setting, not a change-local choice", and asks for a record. The reference-host check of 2026-12-07 then refuted four of the assumed arms, and the owner's answer **CEO-D-197** (2026-12-08) narrowed this delivery to read, grep and edit containment; shell, glob, list and the tool-call bound's live source are explicit residuals tracked by #468. The state-location stanza (required behaviour 2) was not refuted and stays. The record is `Proposed`; the owner accepts it at the GH-427 pull-request review, and this record is the decision the change's DEC-01, DEC-02, DEC-04 and DEC-05 are the local statement of, not a second decision.

**GH-468 amendment.** Change GH-468 delivers the shell, glob and tool-call-bound mechanism this record declares as residuals, through the committed OpenCode Plugin API v2 plugin at `.opencode/plugin/lane-containment.ts` recorded in TDR-0105. The record's decision text and `Proposed` status stand, and its links extend the earlier `related_changes: ["GH-427", "GH-528", "GH-567"]` list with GH-468.

## Context

Code, configuration, records and the harness documentation were read on 2026-12-06, and a reference-host probe was run on 2026-12-07.

- **FACT:** The committed lane harness configuration declares no permission block today. `.opencode/opencode.jsonc` carries `$schema`, `default_agent`, `mcp`, `tools` and the `agent` model-reference block, and no `permissions` key (GH-427 VFACT-01, re-read here; `grep -n permissions .opencode/opencode.jsonc` finds only a comment inside the GitHub MCP token note).
- **FACT:** Every agent starts with a base policy that allows every action on every resource, and no default rule asks for external access. The documented base policy is `{action: "*", resource: "*", effect: "allow"}` followed by three `read` rules for `*.env`, `*.env.*` and `*.env.example`; the page states that "because no default rule asks for `external_directory`, reads and edits outside the Location and worktree proceed without a prompt" ([Permissions](https://opencode.ai/docs/permissions), read 2026-12-06). The acceptance fixture encodes the same base policy (`tests/checks/harness-lane-containment.test.ts`, `BASE_POLICY`).
- **FACT:** Permission rules are ordered and the last matching rule wins; lower-priority configuration loads first, global rules are appended next, and agent rules are appended last, and agent rules "do not replace the global array" (the same page, "Matching" and "Agents"). A saved approval is a durable project-scoped `allow` rule and "never overrides a configured `deny`" (the same page, "Approvals").
- **FACT:** `external_directory` is the canonical external directory boundary, its resource normally ends in `/*`, and it is the resource that names the refused directory. The page states that a path outside the active Location and its non-root project worktree "is checked against `external_directory` before its `read` or `edit` rules", that this applies to "external paths used by `read`, `edit`, `write`, and `patch`", and that "shell checks its external working directory and directories inferred by its scanner before checking `shell` resources" (the same page, "Directories"). The page does **not** state the ordering for a `glob`, `grep` or `list` search path; the `grep` resource is documented as "requested regular expression, not the search path" (the same page, "Actions").
- **FACT (live, refuting):** The earlier reference-host check on 2026-12-07, harness 2.3.2, detached scratch worktree at the branch tip, nested session agent `coder`, observed the delivered arms: `grep /etc` was refused with `Error: Permission denied: external_directory`, the tool's failure header named the target path, and the permission message printed no literal directory string; `glob /etc/*.conf` returned `0 matches` with no refusal and no directory named although `/etc` held 38 matches; no `list` tool exists in 2.3.2; and `bash: find / -maxdepth 2 -name passwd` succeeded and returned `/etc/passwd`. The `grep` arm was delivered there; the 2026-12-08 check below adds `read` and `edit`; `glob`, `list` and shell are residuals (D3).
- **FACT (live, delivered):** The PH-04-S02 reference-host check on 2026-12-08 at tip `33c5fe894`, harness 2.3.2, ran a nested session rooted at the lane worktree itself: the harness attaches to the project root, so a detached scratch worktree could not be used, and the lane's own checkout at the branch tip carried the delivered configuration. A read of an external system file, a `grep` of an external directory, an edit of an existing external home file and a write of an absolute external path were each refused with `Error: Permission denied: external_directory`, the tool's failure header named the target path, and the permission message printed no literal directory string; the external file stayed unchanged and no external file was created. An in-worktree read, `grep` and edit succeeded and the session continued. The read, grep and edit arms are delivered and live-confirmed, not documented pre-checks.
- **FACT (live, refuting):** On the same 2.3.2 host the harness store is readable but `session_part` holds 0 rows; the live data is in `session_message`. The persisted-running-part source the tool-call bound assumed therefore does not exist on the installed generation, and the bound is not delivered (D4).
- **FACT:** Eight agent definitions declare their own `permissions` lists: `ceo-assistant`, `external-researcher`, `image-generator`, `pr-manager`, `readiness-reviewer`, `review-feedback-applier`, `reviewer` and `toolsmith` (`.opencode/agents/*.md`, read 2026-12-06; the readiness gate's finding 15 corrects an earlier prose count of eleven to eight). None of the eight declares an `external_directory` action and none declares a bare `action: "*"` allow, so no agent-level rule can match the `external_directory` action later than the global rule. Four of the eight, `readiness-reviewer`, `review-feedback-applier`, `reviewer` and `toolsmith`, declare `{action: edit, resource: "*", effect: allow}` after the global rules would be, so for those four seats a later agent rule wins over a global state-root edit deny (the readiness gate's finding 7).
- **FACT:** The state layer resolves the host root in a fixed order: an absolute `<PREFIX>_STATE_DIR` override wins outright, otherwise the current default root `<home>/<brand.stateDirectoryName>` when it exists, otherwise the prior identity's default root when it exists, otherwise the current default root on first use (`packages/core/src/app/state-scope.ts:1-150`, the one home-plus-directory helper and the one override read; `doc/spec/features/feature-projects.md`, "Prior-identity host root"; `doc/spec/features/feature-state-layer.md`, "State root scope"). The clone state root is `<host root>/projects/<clone identity>`, a subdirectory of the host root, so the default allow covers it. The brand's `stateDirectoryName` is the dotted working name plus `-state`, which is `~/.jaiship-state` for this product (`packages/core/src/branding/index.ts:128`; GH-427 VFACT-03). The prior identity's root is a sibling of that directory, not a subdirectory of it.
- **FACT:** The installed harness is `opencode v2.3.2` (observed at authoring time and by the reference-host check), inside the declared supported window of `2.3` plus one previous minor `2.2` (`packages/core/src/contracts/harness.ts:689-695`, `HARNESS_SUPPORTED_VERSION_WINDOW`; GH-427 VFACT-02).
- **FACT:** The noninteractive JSONL stream reports a tool call only when it completes. The adapter's `tool_use` branch reads `part.state` and sets `toolFailure` only when `state.status === "error"`; it captures no start instant and no tool input (`packages/adapters/src/harness/opencode.ts:313-317`; GH-427 VFACT-04). This fact is retained because it explains why the bound's design read the store; the store itself did not answer on 2.3.2 (D4).
- **FACT:** The observed current session store schema carries `session_v2`, `session_message` and `session_part`; `session_part` has `message_id`, `session_id`, `ordinal`, `type`, `call_id`, `time_created`, `time_updated` and a JSON `data` column (`tests/fixtures/harness/opencode-store/current-generation.ts:40-50`; GH-427 VFACT-05). On the installed 2.3.2 host, however, `session_part` holds 0 rows and the live data is in `session_message`; the schema existing is not the same fact as a running part being persisted there.
- **FACT:** `session-introspection` is an existing lifecycle capability and the transcript read is its content use (`packages/core/src/contracts/harness.ts:44-50`; `doc/spec/features/feature-harness-adapters.md`, "Transcript read seam"). The opencode adapter declares every operation and every lifecycle capability (`packages/adapters/src/harness/opencode.ts:56-61`); the Claude Code adapter declares `terminate` and `session-introspection` as gaps, both `headless-mode-limitation` (`packages/adapters/src/harness/claude.ts:29-48`). These remain the building blocks of the deferred bound option (D4), not a delivered bound.
- **FACT:** The delivered `lane` configuration branch declares ten keys and no tool-call bound (`packages/core/src/config/catalog.ts`, `LANE_BRANCH`; GH-427 VFACT-08), and `doc/spec/features/feature-config-layer.md` is the current-truth page enumerating every lane key.
- **FACT:** The delivered classifier already maps a timeout to `timed-out` and projects the `max-restarts` token (`doc/spec/features/feature-harness-adapters.md:286`; GH-427 VFACT-07), and the delivered terminate is capability-gated on the adapter's own declaration (TDR-0051; `doc/spec/features/feature-harness-adapters.md:146-207`). These are relevant to the deferred bound option (D4), not to a delivered bound.
- **FACT:** The ticket's incident is a lane that searched the home directory. The change's goal is that a lane's committed harness configuration "refuses a read, grep or edit outside its checkout, worktree and default state root with the message `Permission denied: external_directory`, whose failure header names the target path, while the checkout, its `tmp` and the default state root stay readable and searchable" (`chg-GH-427-contract.yaml`, goal). Its AC-02 is the manual reference-host check that a home search is refused and the lane continues (`chg-GH-427-contract.yaml`, AC-02, PROOF-02). The owner narrowed the delivered search class to `grep` after the check showed `glob` and shell were not refused, and the 2026-12-08 check confirmed the read and edit arms as well.
- **FACT:** The state-location stanza (required behaviour 2, DEC-04) instructs every agent definition to name where the state it may need lives and not to search for it. The reference-host check did not refute it, it is not a containment mechanism, and the owner kept it in scope (CEO-D-197).
- **Why now:** The containment is precedent-setting: it applies to every seat, every future lane and every checkout that loads this repository's configuration, and it is the first committed permission block in the tree. The readiness gate states that this is "not a change-local choice" and that the change's contract decisions are not its home. The live check then showed that only part of the intended boundary is real on 2.3.2, so the record must state the delivered class and name the residuals rather than describe an unproven whole. Both the delivered boundary and the residuals are decided now; the residuals are tracked by #468.

## Problem Framing (Clarified)

**The decision question.** What carries a lane's containment, which tool classes does it actually close on the installed generation, and what is named as a residual rather than claimed?

**What is happening now.** A lane inherits a base policy that allows every action on every resource and applies no external-directory rule, so a read, search or edit outside its worktree succeeds without a prompt. The lane's resolved harness configuration is the committed `.opencode/opencode.jsonc`, loaded from the worktree; no per-lane configuration document is generated. The live check shows that a committed `external_directory` deny does refuse an external `grep`, but does not refuse an external `glob`, exposes no `list` tool, and does not contain shell; the bound's assumed store table is empty. The mechanism is real but partial, so the decision is about the carrier, the delivered class and the named residuals.

**Root cause versus symptom.** The symptom is a lane that read or searched the host, and a lane that can work forever inside one call. The cause of the first is that nothing in the committed configuration denied external access, and the cause of the second is that the only running-call fact is persisted rather than streamed. Neither is a defect in a delivered mechanism; both are absences at the seam between the product's lane and the harness's own policy surface. The live check adds a third fact: the harness applies the external boundary to some tool classes and not others, and its installed store does not carry the running part the bound would read.

**5 Whys** (on "a lane searched the home directory"): the search succeeded because no `external_directory` rule denied it, because the committed configuration carries no `permissions` block, because the base policy's default is to allow and the repository had never narrowed it, because no prior change had a lane containment requirement. The root cause is the absence of a committed boundary, not the absence of an instruction in a prompt.

**Three sub-questions follow:**

1. **Carrier.** Where does the rule live so that it applies to every seat and every lane, and cannot drift per lane?
2. **Scope of the claim.** Which external classes are actually denied, for which seats, and for which state-root resolutions; what is left out and named as a residual under #468?
3. **The stanza and the residuals.** What does the state-location stanza deliver, and which mechanisms (shell, glob, list, the bound's live source) are explicitly not delivered?

**Unreachability is not authority.** The incident is observed, so ALT-0 is rejected on the goal, not on exposure. The delivered boundary's exposure is this repository's own lanes and every checkout that loads its configuration; the residuals are declared, not waived.

**What this decision does not decide.** It does not set network egress (`webfetch`, `websearch` keep the base policy; the contract's NG-01), it does not build a generated per-lane sandbox or a wider harness sandbox (NG-02), it does not contain shell, glob or list, it does not deliver the tool-call bound, it does not add a bound to the Claude Code adapter (NG-03), and it does not choose an override-aware state-root mechanism. Shell, glob, list and the bound's live source are explicit residuals tracked by #468. It also does not reopen the delivered terminate contract (TDR-0051), the stall ladder (TDR-0052, TDR-0088), the transcript read seam (TDR-0058), or the harness adapter contract (ADR-0008, TDR-0043): it consumes them only as references for the deferred bound.

**Scope of the claim, stated before the alternatives.** The boundary is a tool-surface boundary: it constrains the permission checks of the harness's tools, not the process authority of the product's own CLI or of shell. A product write to its store is performed by the CLI's process, which the permission surface does not evaluate; the `edit` deny is therefore a tool-surface rule and not a store-ownership rule. That distinction is load-bearing for D2 and is the reason a universal edit-deny claim is false. The same distinction is why shell is a residual: a permitted shell command keeps the host user's process authority.

## Constraints (Hard Requirements)

### C-1: An external read, grep or edit is denied for every seat, and the refusal carries the `external_directory` permission class with the tool naming the target path

- **Statement:** A `read`, `grep` or `edit` whose path is outside the lane's Location and its worktree is denied by the committed configuration, for every agent definition and every subagent. The committed denial carries the canonical `external_directory` resource (the directory boundary the rule evaluation names), and on 2.3.2 the delivered refusal carries the `external_directory` permission class while the tool's failure header names the target path; the delivered message is `Permission denied: external_directory`, and no literal directory string is printed in that permission message. The `read`, `grep` and `edit` arms are live-confirmed on 2.3.2 at tip `33c5fe894`: a read of an external system file, a grep of an external directory and an edit of an existing external home file were each refused with the same `Permission denied: external_directory` wording, and an external write was refused the same way. `glob` and `list` are not part of this class and are residuals (C-5).
- **Source:** AC (GH-427 AC-01, AC-02; PROOF-01, PROOF-02; DEC-01) + owner decision (CEO-D-197) + internal standard (the readiness gate's finding 10: the boundary is system-wide)
- **Verification:** test (TC-01 evaluates the committed rules for external read, grep and edit, each denied with the `external_directory` action and the directory boundary as the resource) + demonstration (PROOF-02's reference-host check at tip `33c5fe894` observes each external read, grep, edit and write refusal as `Permission denied: external_directory`, the tool's failure header naming the target path, and no literal directory string printed in the permission message, in a session rooted at the lane worktree, and records the glob, list, shell and bound outcomes) + code review (no agent list declares `external_directory` or a later blanket allow)
- **Negotiable:** no

### C-2: The lane's ordinary work stays inside the boundary and is not blocked

- **Statement:** A path inside the lane's worktree, its `tmp` directory, and the product's default state root `~/.jaiship-state/**` is allowed to read, and a `grep` inside the worktree is allowed; no ordinary lane step is refused by the new rules. The product's write path through its CLI remains available.
- **Source:** AC (GH-427 AC-01; DEC-01; RSK-01) + internal standard (a containment that blocks ordinary work is a defect)
- **Verification:** test (TC-01's green cells: worktree read, state-root read, in-worktree grep) + demonstration (the manual check's lane continues to its next action)
- **Negotiable:** no

### C-3: Every containment claim is truthful for every seat and every state-root resolution

- **Statement:** Each statement in this record and in the reconciled documentation matches what the committed rules actually do: no universal claim survives a counterexample in an agent list, in an external-directory ordering, in a state-root resolution, in the shell class, in `glob`, in `list`, or in the bound's live source. Where a mechanism cannot contain a class, the class is named as a residual tracked by #468 with its status, not omitted.
- **Source:** internal standard (the readiness gate; the record's own discipline) + prior decision (TDR-0088's check-a-claim-against-its-producing-mechanism lesson) + the reference-host check of 2026-12-07
- **Verification:** code review (each claim is read against the eight agent lists, the ordering rules and `state-scope.ts`) + test (the per-seat and per-resolution arms of TC-01 where modelled) + demonstration (the manual check records the refuted arms)
- **Negotiable:** no

### C-4: The state-location prompt stanza is delivered and is not a containment mechanism

- **Statement:** The ticket's required behaviour 2, the additive state-location stanza in every agent definition, is delivered; it names where the state a seat may need lives and instructs no search for state. It is not a containment mechanism, was not refuted by the reference-host check, and stays in scope. It does not claim to contain any tool class.
- **Source:** ticket required behaviour 2 (GH-427 DEC-04) + owner decision (CEO-D-197) + internal standard (a prompt instruction is not a permission boundary)
- **Verification:** test (a deterministic property test pins the stanza and the narrower no-search instruction) + code review (all agent definitions and the regenerated `.ados-claude/` definitions)
- **Negotiable:** no

### C-5: Glob and list are explicit residuals tracked by #468 and are not delivered

- **Statement:** `glob` and `list` are outside this delivery. On 2.3.2 an external `glob` search returned `0 matches` with no refusal and no directory named although the external directory held 38 matches, and the installed generation exposes no `list` tool. No containment claim is made for either class; #468 tracks both.
- **Source:** the reference-host check of 2026-12-07 + owner decision (CEO-D-197)
- **Verification:** demonstration (the manual check records the glob and list observations) + code review (no rule or test claims glob or list containment)
- **Negotiable:** no

### C-6: Shell is an explicit residual tracked by #468 and is not delivered

- **Statement:** Shell containment is outside this delivery. On 2.3.2 `bash: find / -maxdepth 2 -name passwd` succeeded and returned `/etc/passwd`; shell runs with the host user's filesystem, process and network authority, and the harness's directory inference is documented as best effort. No claim is made that shell is contained. #468 tracks the shell residual and any later narrow allowlist.
- **Source:** the reference-host check of 2026-12-07 + the harness documentation + owner decision (CEO-D-197)
- **Verification:** demonstration (the manual check records the shell command and its external result) + code review (no shell containment claim survives in the record or the reconciled pages)
- **Negotiable:** no

### C-7: The tool-call bound is withdrawn from this delivery and recorded as an option for #468

- **Statement:** `lane.tool-call-bound` is not delivered by GH-427. On the installed 2.3.2 the harness store is readable but `session_part` holds 0 rows and the live data is in `session_message`, so the persisted-running-part source the design assumed does not exist on this generation; a redesign over `session_message` is a #468 task. The design (key, default, store read, terminate, classification) is retained in D4 as a recorded option, not as delivered behaviour. No bound key, no `tool-call-bound:` evidence family and no terminate wiring is claimed here.
- **Source:** the reference-host check of 2026-12-07 + owner decision (CEO-D-197) + the contract's DEC-02 (the bound withdrawn)
- **Verification:** code review (no bound key, module, test or evidence family is delivered) + demonstration (the manual check records the empty `session_part` and the `session_message` location)
- **Negotiable:** no

### C-8: Reversible, dependency-free, and scoped

- **Statement:** The containment is carried by configured data the lane already loads, or by a later change: it adds no runtime dependency, no plugin, no generated per-lane artifact and no new service; it leaves the Claude Code adapter and network egress untouched; the residuals add nothing to this delivery; and the whole decision is undone by editing the committed configuration or by a later change that supersedes this record.
- **Source:** internal standard (the contract's NG-02, NG-03; the repository's reversibility principle; ADR-0008's no-per-spawn-document rule as delivered by TDR-0040 and narrowed by TDR-0082) + the contract's NG-01 + owner decision (CEO-D-197)
- **Verification:** code review (the delivered artefacts are the committed configuration and the state-location stanza; the Claude adapter's capability declaration is unchanged) + review of the change's changed paths
- **Negotiable:** no

> **Table stakes:** the delivered terminate contract (TDR-0051) and its capability gate, the stall ladder (TDR-0052, TDR-0088), the transcript read seam and its `session-introspection` capability (TDR-0058), the closed capability and outcome vocabularies (ADR-0008), the harness version window, and the shared classifier. Every alternative below keeps them, and none eliminates an alternative. The deferred bound would consume them in #468; this delivery does not.

## Decision Drivers

**Security drivers (ranked):**

1. **Boundary before convenience.** A read, grep or edit outside the lane is refused, not merely discouraged, and the refusal carries the `external_directory` permission class while the tool names the target path so the operator can act.
2. **No seat left out.** The boundary is stated once where every seat inherits it, and no agent-level list can silently reopen it.
3. **Truth over a stronger-looking claim.** A scoped truth (read, grep and edit denied; state root readable; state-root edits overridable by four seats; shell, glob, list and the bound declared residuals) beats a universal claim with a counterexample.

**Technical drivers:**

4. **One carrier, no drift.** The lane already loads one committed configuration; a second per-lane document would be a new artifact to generate, verify and keep in step.
5. **Name the residual, never fake coverage.** A tool class the harness does not close is declared and tracked by #468, not modelled as contained by a rule the harness does not apply.
6. **Offline-provable and live-confirmed.** The rules are evaluable as data, and each delivered class has a live observation on the reference host; a claim without one is a residual.
7. **Reversible by configuration.** The boundary is edited or superseded by a reviewable change; no data migration and no persistent state are involved.

**Operational drivers:**

8. **Operator legibility.** A refusal carries the `external_directory` permission class and the tool names the target path; a residual names #468; the state-location stanza names where state lives without pretending to contain a tool.
9. **Low ceremony.** Committed configuration and a prompt stanza, changed by a reviewable change.
10. **No new platform dependency.** No plugin, no sidecar, no harness fork.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor`, on the GH-427 Definition of Ready finding 10, PM's routing of the containment to a record, and the owner's narrowing CEO-D-197.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-427 pull-request review. The AI does not accept this record; `decision_date` stays null until that acceptance.
- **Contributors:** `@readiness-reviewer` (iteration 1, findings 1, 2, 7, 10 and 11), `@contract-author` and `@pm` (contract revision 47 and the decision routing), `@acceptance-author` (TC-01 authored red; the bound tests withdrawn to #468), `@decision-advisor` (repository analysis, the harness documentation read, the reference-host check and this record), and the owner (CEO-D-197: the narrowed scope).
- **Required reviewers:** `@reviewer`; the human owner at the GH-427 pull-request review. No `@decision-critic` pass is commissioned: this is an R2 record whose load-bearing facts are the harness documentation, the committed configuration, the code read directly and the reference-host probe, and the change's own gate and review already read the delivered block and stanza.
- **Performers:** `@coder` (the committed rule list for external read, grep and edit, and the state-location stanza), `@doc-syncer` (the current-truth pages and the operator note), `@committer` (this record and its index row).
- **Informed:** operators of lanes in this repository and in any checkout that loads its configuration; adopters of the product; future authors of network, sandbox, shell, glob, list or bound policy (#468).

**Type and rigor note.** TDR. The question is where a boundary is carried and which classes it actually closes inside an established architecture: the harness permission surface (ADR-0008, TDR-0043) and the state-location prompt convention. It adds no architecture-level containment contract; network egress, a generated sandbox, a wider harness sandbox, shell, glob, list and the bound are explicitly outside it (the contract's NG-01, NG-02; CEO-D-197). It is R2, not R1: it is precedent-setting (the readiness finding), it changes behaviour for every lane and every checkout that loads the configuration, and the live check refuted several first claims. It is not R3: the change is reversible by committed configuration, has no data or state migration, and the remaining uncertainty (the residuals' future mechanisms) is disclosed with a named check or a declared residual rather than an irreversible commitment. The `blast_radius` is `team` because the committed block governs this repository's checkouts and lanes; the residuals have no delivered effect and are tracked by #468.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| The committed `.opencode/opencode.jsonc` declares no `permissions` block today | FACT | the file, read 2026-12-06; GH-427 VFACT-01 | The record would be describing delivered state, and the block would owe no authorization | High |
| The base policy allows every action on every resource and no default rule asks for `external_directory` | FACT | https://opencode.ai/docs/permissions (read 2026-12-06); the fixture's `BASE_POLICY` | ALT-0 would already contain, and the decision would be unnecessary | High |
| Rules are ordered, last match wins; global rules follow lower-priority configuration and agent rules are appended last without replacing the global array | FACT | the same page, "Matching" and "Agents" | A global deny could be replaced by an agent list, and C-1 would fail | High |
| `external_directory` is checked before `read`/`edit` for external paths, and the denial's resource is the directory boundary | FACT | the same page, "Directories" | The boundary would not precede the tool rule, and the denial would not carry the directory boundary | High |
| An external `grep` is refused by the committed `external_directory` deny on 2.3.2, the refusal carries the `external_directory` permission class, and the tool names the target path | FACT (live) | reference-host check, 2026-12-07: `Error: Permission denied: external_directory`, with the tool's failure header naming the target path and no literal directory string printed | The delivered arm would be unproven and C-1 would fail | High |
| An external `glob` search is not refused on 2.3.2: it returns `0 matches` with no directory named although the directory held 38 matches | FACT (live, refuting) | reference-host check, 2026-12-07 | A glob containment claim would be false; the class is a residual (C-5) | High |
| The installed 2.3.2 exposes no `list` tool | FACT (live, refuting) | reference-host check, 2026-12-07 | A list containment claim would name a fabricated tool; the class is a residual (C-5) | High |
| Shell is not contained: `bash: find / -maxdepth 2 -name passwd` succeeds and returns `/etc/passwd` | FACT (live, refuting) | reference-host check, 2026-12-07 | A shell containment claim would be false; the class is a residual (C-6) | High |
| The 2.3.2 harness store is readable but `session_part` holds 0 rows; live data is in `session_message` | FACT (live, refuting) | reference-host check, 2026-12-07 | The bound's persisted-running-part source does not exist; the bound is deferred (C-7) | High |
| Eight agent definitions declare lists; none declares `external_directory` or a bare `action: "*"` allow; four declare `edit * allow` | FACT | `.opencode/agents/*.md`, read 2026-12-06; readiness findings 7 and 15 | The global deny could be overridden by a later agent rule, and the edit truth would differ | High |
| A saved approval never overrides a configured `deny` | FACT | https://opencode.ai/docs/permissions, "Approvals" (read 2026-12-06) | An operator "allow always" could reopen the boundary; the deny would be advisory | High |
| The host root resolves as an absolute `<PREFIX>_STATE_DIR` override, then the current default, then the prior identity's default, then first use; the clone root is under the host root | FACT | `packages/core/src/app/state-scope.ts:1-150`; `doc/spec/features/feature-projects.md`, "Prior-identity host root"; `doc/spec/features/feature-state-layer.md`, "State root scope" | The state-root policy would name the wrong roots and the limitation would be undeclared | High |
| The prior identity's root is a sibling of `~/.jaiship-state`, not under it, so the static allow refuses it | FACT (derived) | `homeDefaultRoot` in `state-scope.ts:91-93`; the prior name is resolved from the invocation's `priorWorkingName` (`packages/cli/src/production.ts:2684-2704`) | The limitation would be smaller than declared, or overstated | High |
| The installed harness is 2.3.2 and the supported window is 2.3 plus 2.2 | FACT | `opencode --version` at authoring time and the reference-host check; `packages/core/src/contracts/harness.ts:689-695` | The minimum claimed generation would be wrong | High |
| The noninteractive stream emits `tool_use` only at completion and the adapter reads only its error status | FACT | `packages/adapters/src/harness/opencode.ts:313-317`; GH-427 VFACT-04 | The deferred bound would need a stream fact it does not have; this is why its design read the store | High |
| The current session store schema carries `session_part` with `type`, `time_created`, `time_updated`, `call_id` and a JSON `data` column, but the installed 2.3.2 persists 0 rows there | FACT | `tests/fixtures/harness/opencode-store/current-generation.ts:40-50`; the reference-host check | The deferred bound's projection would be wrong; the live source is `session_message` and needs a redesign | High |
| `session-introspection` is an existing capability; opencode declares every lifecycle capability; Claude Code declares `session-introspection` and `terminate` as gaps | FACT | `packages/core/src/contracts/harness.ts:44-50`; `packages/adapters/src/harness/opencode.ts:56-61`; `packages/adapters/src/harness/claude.ts:29-48`; `doc/spec/features/feature-harness-adapters.md`, "Transcript read seam" | The deferred bound would need a new capability, or would be claimable on Claude; neither is delivered here | High |
| `lane.tool-call-bound` is not delivered and its design is retained only as a #468 option | FACT | `packages/core/src/config/catalog.ts`, `LANE_BRANCH`; the reference-host check; CEO-D-197 | This record would describe delivered code and could not stay Proposed | High |
| The state-location stanza is required behaviour 2 and was not refuted | FACT | `chg-GH-427-contract.yaml` DEC-04; `chg-GH-427-pm-notes.yaml` (CEO-D-197) | The stanza would be out of scope, against the owner's narrowing | High |
| The readiness gate found the boundary precedent-setting and not change-local | FACT | `readiness-review/readiness-iter-1.md`, finding 10 | The record would be optional ceremony, and the change could have decided it locally | High |
| The lane worktree is the Location and its `tmp` is inside it | FACT | the contract's DEC-01 consequence and containment note; the lane's spawn carries the worktree as its working directory (`doc/spec/features/feature-dispatch-engine.md`, spawn identity) | An extra rule would be needed for the lane's scratch path, or the ordinary work would be refused | High |
| An external `read` and an external `edit` are refused by the same committed `external_directory` deny on 2.3.2, each refusal carries the `external_directory` permission class, and the tool names the target path | FACT (live) | reference-host check at tip `33c5fe894`, 2026-12-08: a read of an external system file and an edit of an existing external home file each answered `Error: Permission denied: external_directory` with the tool's failure header naming the target path and no literal directory string printed; the external file stayed unchanged and no external file was created; an external write was refused the same way | The delivered class would be narrower than claimed for two arms | High |

All four external attempts (read, grep, edit and write) were observed refused on the reference host at tip `33c5fe894`, so no delivered arm rests on documentation alone. The read, grep and edit arms are each a `FACT (live)`. The refuted arms (glob, list, shell, the bound's store source) are facts, not assumptions, and are residuals tracked by #468.

## Mental Models & Techniques Used

- **First principles:** what must be true for a containment to be a containment? (i) a rule that denies exists where every consumer resolves it; (ii) it is evaluated before the tool's own allow; (iii) no later rule re-allows the denied class; (iv) the refusal names what was refused; (v) the mechanism's limits are stated; (vi) a class the mechanism does not close is named a residual, not modelled. C-1 checks (i) to (iv) for read, grep and edit, C-3 and C-5 to C-7 check (v) and (vi), and the alternatives are weighed against all six.
- **Inversion:** what makes a containment claim false? A seat with a later allow, a state root the static rule does not name, a tool class the check does not precede, a scanner that cannot see the path, a tool the installed generation does not expose, a store table that is empty. Each is a counterexample the record names (D2, D3, D4, C-5 to C-7) rather than argues away.
- **Second-order thinking:** putting the boundary in an agent list instead of the global list makes it survive only for the seats that have a list and drift on the next seat; putting the state-root allow behind a generated document makes it correct only for lanes generated after the change and wrong for the lane already running; claiming glob, list, shell or the bound as delivered makes the record false on the installed generation, while naming them as #468 residuals keeps the delivered claim true.
- **Systems thinking:** one committed rule list feeds the read, grep and edit checks and every seat; the shell, glob and list tools and the persisted store are separate surfaces the list does not reach; the state layer's four resolutions are the boundary's fourth dimension. A claim at any one point is checked against all the consumers it reaches.
- **Opportunity cost:** a generated per-lane document buys a per-lane tailored boundary at the cost of a new generation step, a drift surface and a lane that starts before generation; the committed list buys less tailoring and no drift.
- **KISS and least mechanism:** the carrier is a configuration list the lane already loads, and the state stanza is prompt text; a plugin, a sandbox generator or a second policy engine is more mechanism than the incident requires.
- **Checking a claim against its producing mechanism:** the readiness gate's finding 1 found the shell class named as a risk while AC-01 named no search mechanism, and finding 7 found the edit-deny claim false for four seats. The reference-host check then found that `glob`, `list`, shell and the bound's store source did not behave as the documents promised. The record states the delivered class and moves the rest to #468 rather than inheriting the stronger wording.

## Alternatives Considered

The decision has two axes after the narrowing: the carrier of the containment, and the scope of the claim (read, grep and edit delivered versus a broader claim that the live check refutes). The bound alternatives are not evaluated here because the bound is a #468 residual; D4 records its design as an option.

### Per-Alternative Constraint-Compliance Evaluation

| | C-1 read/grep/edit external denied, every seat | C-2 ordinary work preserved | C-3 truthful claim | C-4 state stanza delivered | C-5 glob/list residual | C-6 shell residual | C-7 bound withdrawn | C-8 reversible, dependency-free, scoped |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 leave the base policy and ship no stanza | ❌ | ✅ | ✅ (vacuously) | ❌ | ✅ (vacuous) | ✅ (vacuous) | ✅ (vacuous) | ✅ |
| ALT-1 generated per-lane sandbox document and a broad containment claim | ✅ | ✅ | ❌ (claims glob/list/shell) | ✅ | ❌ | ❌ | ❌ (claims bound) | ❌ |
| ALT-2 per-seat deny duplication (no global rule) | ❌ | ✅ | ❌ | ✅ | ✅ (vacuous) | ✅ (vacuous) | ✅ (vacuous) | ✅ |
| ALT-3 selected: committed rule list scoped to read/grep/edit + state stanza + named #468 residuals | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

Legend: ✅ passes, ❌ fails. Every constraint is `Negotiable: no`, so no accepted-risk exception exists and no driver score rescues a failing option. `C-5` to `C-7` pass when the class is truthfully declared a residual and not claimed or fabricated; they fail when an alternative claims the class as delivered.

### Alternative 0: Do Nothing, Keep the Base Policy and Ship No Stanza

- **Eligibility:** Not eligible (fails C-1 and C-4).
- **Summary:** Ship no `permissions` block and no state-location stanza; the base policy keeps external access open and the prompts keep no state instruction.
- **Constraint compliance:** C-2, C-3 and C-8 pass; C-5 to C-7 pass vacuously because nothing is claimed; C-1 and C-4 fail.
- **Driver fit:** Fails drivers 1, 2, 3 and 8; serves 7 and 9 only.
- **Pros:** Zero change; no control suite moves; no operator adjustment.
- **Cons:** Reproduces the incident; leaves the ticket's first required behaviour unanswered; leaves the state-location instruction undelivered.
- **Why rejected:** The incident is observed and the ticket asks for the boundary and the stanza. The record cannot prefer inaction over a requested control.

### Alternative 1: A Generated Per-Lane Sandbox Document and a Broad Containment Claim

- **Eligibility:** Not eligible (fails C-3, C-5, C-6, C-7 and C-8).
- **Summary:** Generate a per-lane harness configuration or sandbox document at provision time, tailored to the lane's worktree and state root, and claim the whole tool surface as contained.
- **Constraint compliance:** C-1, C-2 and C-4 could pass on the generated document. It fails C-3 because the live check shows glob, list and shell are not closed, so a broad claim is false; C-5 and C-6 because it would claim those classes; C-7 because it would claim the bound; and C-8 because it adds a generated per-lane artifact, a generation step and a new drift surface.
- **Driver fit:** Serves 1 and 2; fails 3, 4, 5 and 9.
- **Pros:** A per-lane boundary could follow the lane's resolved state root, so the default-root limitation would disappear.
- **Cons:** The lane that starts before generation is uncontained; the document must be regenerated for every lane and kept in step; it still cannot close the classes the harness does not apply the rule to.
- **Why rejected:** It fails the truth constraint and adds the artifact the architecture forbids. The state-root limitation is real, but this record discloses it with a remedy rather than buying it with a per-lane document.

### Alternative 2: Per-Seat Deny Duplication and No Global Rule

- **Eligibility:** Not eligible (fails C-1 and C-3).
- **Summary:** State the external deny inside each agent definition's own list instead of a global rule, and claim the boundary for every seat.
- **Constraint compliance:** C-2, C-4, C-5, C-6, C-7 and C-8 pass. It fails C-1: only eight definitions have a list, so seats without one (including `pm`, `coder`, `ceo` and the other list-less seats) inherit the open base policy. It fails C-3: the claim "every seat" would be false.
- **Driver fit:** Serves 8 and 9; fails 1, 2 and 3.
- **Pros:** A seat's deny sits beside its own allows, so a reader sees the whole policy for that seat.
- **Cons:** Seats without a list are uncontained; every new seat is uncontained until someone remembers; eight copies of the same rule drift; the claim still cannot be universal without the global rule.
- **Why rejected:** It is the false version of the boundary. The global rule is the only place where "every seat" is true.

### Alternative 3: Selected, the Committed Rule List Scoped to Read, Grep and Edit With the State Stanza and Named Residuals

- **Eligibility:** Eligible (passes C-1 to C-8).
- **Summary:** A top-level ordered `permissions` list in the committed configuration denies `external_directory *` first and allows the default state root; a global `read` allow keeps the state root readable; a global `edit` deny is authored but stated truthfully as overridden by four seats' own `edit *` allow; the state root's other resolutions are a disclosed limitation with a named remedy. The delivered external class is read, grep and edit. Shell, glob, list and the tool-call bound are explicit residuals tracked by #468. The state-location stanza is delivered to every agent definition.
- **Constraint compliance:** C-1 by the global `external_directory` deny preceding the read, grep and edit rules with no later external rule in any seat (read, grep and edit live-confirmed at tip `33c5fe894`); C-2 by the worktree, `tmp` and default state root staying allowed; C-3 by the residual-aware claims; C-4 by the delivered stanza; C-5 to C-7 by declaring glob, list, shell and the bound as #468 residuals rather than claiming them; C-8 by the committed carrier, no dependency and the unchanged Claude adapter.
- **Driver fit:** Best on all ten.
- **Pros:** One boundary for read, grep and edit across every seat; no per-lane artifact; the refusal carries the `external_directory` permission class with the tool naming the target path; the state root is readable; the residuals are named and tracked; reversible by configuration; offline-provable and live-confirmed on every delivered arm (read, grep and edit).
- **Cons:** The state root is only allowed at its default resolution; four seats can still edit it through their tools; shell, glob and list remain open; the bound is deferred.
- **Why chosen:** It is the only alternative that satisfies every constraint while keeping the carrier the lane already loads, telling the truth about the installed generation, and recording the rest against #468.

## Decision

- **Decision:** Adopt **ALT-3**. The containment is a top-level ordered `permissions` list in the committed `.opencode/opencode.jsonc`, scoped to external `read`, `grep` and `edit`. The state-location stanza is delivered to every agent definition. Shell, glob, list and the tool-call bound are explicit residuals tracked by #468 and are not delivered by GH-427.
- **Rationale (tied to drivers):** The boundary is stated once where every seat inherits it (driver 2) and precedes the read, grep and edit rules (driver 1). The claim is scoped to what the rules do, with the residuals named (drivers 3 and 5). The carrier is the configuration the lane already loads (driver 4), the delivered arms are live-confirmed (driver 6), and the change is reversible configuration with no new platform dependency (drivers 7 to 10). The state stanza names where state lives without pretending to be a permission boundary (driver 8).
- **Status, narrowed by CEO-D-197 (2026-12-08):** This record remains `Proposed`; the owner accepts it at the GH-427 pull-request review, and `decision_date` stays null until then. The owner's answer to the GH-427 owner gate narrowed this delivery to read, grep and edit containment. Shell, glob, list and the tool-call bound's live source are explicit residuals tracked by #468. The narrowing is decided; it does not accept the record.
- **What the human decider accepts at the pull-request review:** (1) the committed top-level rule list as the containment carrier and its ordering; (2) the default-root-only state allow and the accepted, disclosed limitation for an override or prior-identity root, with the remedy; (3) the truthful edit contract (external denied for every seat; the state-root edit deny overridden for four seats) and the decision not to duplicate the deny per seat; (4) read, grep and edit as the delivered external class, with shell, glob, list and the tool-call bound declared residuals tracked by #468; (5) the state-location stanza as delivered required behaviour 2 that is not a containment mechanism; and (6) the boundary of this record: network egress, a generated sandbox, a Claude Code bound, a shell allowlist and the bound's redesign are not decided here.

### D1: The carrier and the boundary, stated exactly

The containment is a top-level `permissions` array in the committed `.opencode/opencode.jsonc`, which the lane loads from its worktree. It is ordered so that the external boundary precedes every tool rule and the state root is then re-allowed:

1. `{action: "external_directory", resource: "*", effect: "deny"}`
2. `{action: "external_directory", resource: "~/.jaiship-state/*", effect: "allow"}` and the same for `"~/.jaiship-state/**"`
3. `{action: "read", resource: "~/.jaiship-state/*", effect: "allow"}` and the same for `"~/.jaiship-state/**"`
4. `{action: "edit", resource: "~/.jaiship-state/*", effect: "deny"}` and the same for `"~/.jaiship-state/**"`

The lane's Location is its worktree; the lane's `tmp` is inside it and needs no rule. The base policy is loaded first, the committed global rules next, and agent rules last (`https://opencode.ai/docs/permissions`, "Matching" and "Agents"). The boundary survives every seat because no agent list declares an `external_directory` action and none declares a bare `action: "*"` allow; a seat that later declares one is a reopen condition (revisit trigger 8). The committed denial carries the canonical `external_directory` resource `<dir>/*`, and on 2.3.2 the delivered refusal carries the `external_directory` permission class while the tool's failure header names the target path; the delivered message is `Permission denied: external_directory`, and no literal directory string is printed in that permission message. A saved approval cannot reopen a configured deny (the same page, "Approvals").

What the boundary denies: a `read`, `grep` or `edit` whose path is outside the Location and its worktree, and an external path used by `write` or `patch` (the delivered tools of those names are covered by the `edit` action). All three arms are live-confirmed on 2.3.2 at tip `33c5fe894`: `grep /etc`, a read of an external system file and an edit of an existing external home file were each refused with `Error: Permission denied: external_directory`, the tool's failure header named the target path, and the permission message printed no literal directory string; an external write was refused the same way, the external file stayed unchanged, and no external file was created. An in-worktree read, `grep` and edit succeeded and the session continued. What it does not deny: an in-worktree path, the lane's `tmp`, the default state root, `glob`, `list`, or shell. `glob` and `list` are residuals (C-5); shell is a residual (C-6). No `list` tool exists on 2.3.2, and an external `glob` returned no refusal, so neither is part of the delivered class.

### D2: The state-root policy and the truthful edit contract

**What is allowed.** The static rule allows the default host root `~/.jaiship-state/**`, which covers the host-wide documents and the clone state root `<host root>/projects/<clone identity>`. The state root is readable by every seat, so a seat that must inspect the store under operator direction can read it; the product's ordinary reads and writes go through its CLI.

**What is not allowed, and why that is declared.** The state layer can resolve the host root as an absolute `<PREFIX>_STATE_DIR` override, or as the prior identity's default root (a sibling of `~/.jaiship-state`), or as the current default (first use). Only the last is inside the static allow. A lane whose product state root resolves to an override or to the prior root therefore has its own declared state denied to its tools: the external-directory deny refuses the path, and the operator sees a denial carrying the `external_directory` permission class with the tool naming that root. This is an **accepted, disclosed limitation**, not an oversight. The remedies are the operator's: migrate the prior root to the default (the delivered `install migrate` moves it byte-preservingly, `doc/spec/features/feature-state-layer.md`), or run the lane without the override, or extend the committed block to the resolved root in a later change. Extending the block is a widening of the boundary and is deliberately **not** done here: an override-aware mechanism would have to read the resolved root at rule-authoring time, which committed configuration cannot do, and a generated per-lane document is the vector ALT-1 rejects. The limitation is a revisit trigger (3).

**The edit contract, stated as it is.** A global `edit` deny for the state root is authored, and it holds for a seat whose own list has no `edit` rule. It does **not** hold for the four seats that declare `{action: edit, resource: "*", effect: allow}` (`readiness-reviewer`, `review-feedback-applier`, `reviewer`, `toolsmith`), because agent rules are appended last and the last match wins. The truthful contract is:

- **External reads, greps and edits are denied for every seat**, because `external_directory` is checked before the tool rule and no agent list declares an `external_directory` allow.
- **The state root is readable for every seat**, because the global `read` allow is the last matching rule for it unless a seat denies reads (none does).
- **The state root is editable by the four seats that allow `edit *`**, and denied to the rest through the global rule. What matters for the store is that the product is its writer through the CLI; the tool-surface edit is a store-integrity risk bounded by the store's own fence and single-writer rules, not by this record.
- **The product's write path is outside this boundary.** The CLI's process writes are not evaluated by the harness permission surface; the `edit` deny is a tool-surface rule, not a store-ownership rule.

This record does **not** duplicate the deny into the four lists (ALT-2's rejected half, and the rejected per-seat duplication). Duplicating it would make the claim universal at the price of eight copies of a boundary that drifts and that still cannot cover a future seat. A hard state-root edit deny for every seat is a later decision (revisit trigger 4), weighed against the store's fence and the cost of a second rule set.

### D3: Shell, glob and list are refuted and declared residuals tracked by #468

**Shell is not contained by this delivery.** The reference-host check of 2026-12-07 on 2.3.2 ran `bash: find / -maxdepth 2 -name passwd`; it succeeded and returned `/etc/passwd`. The harness page warns that "`shell` runs with the host user's filesystem, process, and network authority" and that "directory inference from command text is best effort" (`https://opencode.ai/docs/permissions`, "Directories"). A command whose external path the scanner does not infer, or a nested interpreter it does not descend, reaches the host. The page's unanalyzable-command behavior does not amount to shell containment, and this record does not claim it does. **The shell class is an explicit residual tracked by #468**; any later narrow `shell` allowlist is a #468 decision, not a change-local rule. Network egress remains outside this record (`webfetch` and `websearch` keep the base policy, the contract's NG-01).

**Glob is not contained by this delivery.** On the same check, `glob /etc/*.conf` returned `0 matches` with no refusal and no directory named, although `/etc` held 38 matches. The harness page documents `external_directory` for `read`, `edit`, `write`, `patch` and the shell working directory, but not for a `glob` search path. **Glob is an explicit residual tracked by #468**; no containment claim is made for it.

**List is not contained by this delivery.** No `list` tool exists in 2.3.2. **List is an explicit residual tracked by #468**; the record does not model a tool the installed generation does not expose.

The change's RSK-02 and the ticket's incident class are stated against these residuals, not against a claim that the shell, glob or list class is contained. The manual reference-host check records what each class did so the residual is evidence, not an assumption.

### D4: The tool-call bound is withdrawn and recorded as an option for #468

**Not delivered by GH-427.** The design was `lane.tool-call-bound` in milliseconds, shipped default 2,700,000, with `0` disabling it, evaluated by the dispatch liveness watch from a bounded, read-only read of the session's persisted running tool part through the existing `session-introspection` capability. The reference-host check of 2026-12-07 refuted its source: on the installed 2.3.2 the harness store is readable but `session_part` holds 0 rows, and the live data is in `session_message`. The persisted-running-part source the design assumed does not exist on this generation. A redesign over `session_message` is a #468 task.

**What is not delivered.** The `lane.tool-call-bound` key, its default, the running-part projection, the over-bound terminate, the `timed-out`/`max-restarts` classification with `detail.commandLine`, and the `tool-call-bound:` evidence family are all absent from GH-427. No behaviour of this record depends on them, and no test or current-truth page may claim them.

**What is retained.** The design is kept as a recorded option for #468 so the next attempt starts from the reasoning rather than from scratch: the key and its disable rule, the store-read shape, the delivered terminate and the delivered classification are the option's building blocks. The option is not a decision of this record. #468 must re-establish the live source (`session_message` on 2.3.2), the generation window and the classification before a bound is proposed again.

### D5: Outside this record

Network egress (`webfetch`, `websearch`) keeps the base policy and is a separate owner decision (the contract's NG-01; the readiness gate's OQ-01 default). No generated per-lane sandbox document and no wider harness sandbox is designed here (NG-02). The Claude Code adapter gains no bound (NG-03). No shell allowlist is added. Shell, glob and list are not contained and are residuals tracked by #468. The tool-call bound is not delivered and is an option for #468. No override-aware state-root mechanism is built. None of these is a gap this record leaves silently: each is a named boundary with its own owner or its own later decision.

### D6: Reversibility and blast radius

The block is committed configuration: it is reversed by a later change that edits the file, with no data migration, no persistent state and no external artefact to unwind. The state-location stanza is prompt text and is reversed the same way. The blast radius is **team**: the block governs every checkout of this repository that loads the committed configuration, every lane and every seat, including future lanes. The residuals add no delivered behaviour and no adopter-facing default; they are tracked by #468. No customer data, no store content and no credential are moved or rewritten by this mechanism.

### D7: Managed-worktree and local-scope amendment (GH-528, 2026-12-15)

GH-528 DEC-06 amends the ordered rule list without changing the carrier or the
read/grep/edit external deny. The committed `.opencode/opencode.jsonc` keeps the
`external_directory *` deny and the state-root allows, then adds:

- `external_directory` denies on `~/.jaiship-state/worktrees/*` and
  `~/.jaiship-state/worktrees/**`, so sibling managed worktrees under the default
  `<hostRoot>/worktrees/<cloneKey>/<ref>` hierarchy stay external-denied for
  every seat, including the four edit-* seats;
- `external_directory` allows on `~/.jaiship-state/projects/*/local/*` and
  `~/.jaiship-state/projects/*/local/**` for the repository-shared local scope;
- after the state-root read allows, `read *.env` ask, `read *.env.*` ask and
  `read *.env.example` allow, restating the base secret rules so a managed
  worktree under the state root does not inherit an unconditional env read
  allow;
- after the state-root edit denies, `edit` allows on
  `~/.jaiship-state/worktrees/*`, `~/.jaiship-state/worktrees/**`,
  `~/.jaiship-state/projects/*/local/*` and
  `~/.jaiship-state/projects/*/local/**`, so the active worktree and the
  repository-shared local scope are editable while the rest of the state store
  remains edit-denied for coder/pm/contract-author.

The state-store read allow and the four edit-* seats' own `edit *` override stay
unchanged. An explicit `lane.worktree-root` outside the state root keeps the
`external_directory *` sibling denial; an explicit root inside another state-root
subtree outside `worktrees` stays readable but edit-denied for
coder/pm/contract-author and is a declared limit. GH-528 DEC-07 updates every
seat prompt, the generated `.ados-claude/agents/*.md` mirror, the built
lifecycle prompt and root `AGENTS.md` to name the three local-state scopes
(workstation `<hostRoot>`, repository-shared `<projectStateRoot>/local` and
per-change `<changeFolder>/.local`) and `jaiship context scopes <ref>` as
locations agents may read and write, preserving the existing markers, the
no-outside-search sentence and `.ai/local/**` as checkout-local scratch only.
The record stays `Proposed` and is amended in place; the owner reviews the
amendment at the GH-528 pull request.

### D8: Shared host shell-output read admission amendment (GH-567, 2026-12-27)

GH-567 DEC-01 and DEC-03 amend the ordered rule list in place without changing
the carrier or the read/grep/edit external deny. The committed
`.opencode/opencode.jsonc` adds, after the existing state-root, worktree and
repository-shared local rules: `external_directory` allows on
`~/.local/share/opencode/shell/*` and `~/.local/share/opencode/shell/**`; `read`
denies on `~/.local/share/opencode/shell/*` and `/**` followed by `read` allow on
`~/.local/share/opencode/shell/*/sh_*.out`; and `edit` denies on
`~/.local/share/opencode/shell/*` and `/**`. The observed shared host
shell-output tree `~/.local/share/opencode/shell/<shell-dir>/` is not
session-partitioned across host sessions and sibling lanes and counts vary:
non-`sh_*.out` files can exist and are read-denied for the five declaring
standard seats without an appended `read *` allow (`ceo-assistant`, `coder`,
`contract-author`, `pm`, `pr-manager`) and for list-less seats, readable for the
six seats appending `read *` allow (`readiness-reviewer`,
`review-feedback-applier`, `reviewer`, `toolsmith`, `external-researcher`,
`image-generator`), and shell-tree edits are allowed only for the four edit-*
seats appending `edit *` allow (`readiness-reviewer`, `review-feedback-applier`,
`reviewer`, `toolsmith`) and denied for every other seat (including the two
read-only seats `external-researcher` and `image-generator`, which append
`edit *` deny); reads are limited to `sh_*.out`, grep reaches the shared tree
through the base grep allow, and this seat matrix is a declared limitation. Paths
under `~/.local/share/opencode/` outside the shell tree stay external-denied, and
sibling worktrees, main-checkout paths and state-store edits stay as delivered.

The static shared host shell-output widening was decided 2026-12-27 under
delegated autonomous delivery authority (typed question #1) by this lane under
user/operator-delegated autonomous delivery authority recorded in pm-notes, not a
separate human owner signature; the human owner reviews the amendment and the
widening at the GH-567 pull request, and the amendment is not accepted now. Under
DEC-03 the refused-read allowed-location requirement is de-scoped in favour of
proactive allowed-location naming: every role's context bundle scopes name the
three local-state scopes (`workstation`, `repositoryShared`, `changeLocal`
`<changeFolder>/.local`), per-change scratch is `<changeFolder>/.local`, and
`/tmp` and `/tmp/opencode` are external and refused, while the harness refusal
`Permission denied: external_directory` prints no literal directory string. The
record stays `Proposed` with last_updated 2026-12-27 and its 00-index row
preserves Amended by GH-528 with this GH-567 amendment status recorded for human
owner review at the GH-567 pull request (not accepted now).

### Constraint Compliance Attestation

The chosen alternative satisfies all constraints C-1 to C-8, with the following honest qualification:

- **C-1** is met on the read, grep and edit arms by the live refusals carrying the `external_directory` permission class with the tool naming the target path, observed at tip `33c5fe894`; the external write was refused the same way. A later check that cannot refuse one of them reopens C-1 (revisit trigger 7). `glob` and `list` are not part of C-1 and are residuals (C-5).
- **C-2** is met by the worktree, `tmp` and default state root staying allowed.
- **C-3** is met by scoping every claim: the record states the four seats' `edit *` override, the state-root resolutions, and the shell, glob, list and bound residuals. It does not claim a universal edit deny or universal tool containment.
- **C-4** is met by the delivered state-location stanza, which the record states is not a containment mechanism.
- **C-5, C-6 and C-7** are met because the record declares glob, list, shell and the bound as residuals tracked by #468, delivers none of them, and claims none of them. No fabricated tool, key or evidence family appears.
- **C-8** is met by the committed carrier, no dependency and the unchanged Claude adapter.
- No constraint is marked `negotiable: yes`, and the chosen alternative is not knowingly violating any. There is therefore no accepted-risk exception; the limitations are disclosed scope and named residuals, not waived gates.

## Trade-offs & Consequences

### Positive Outcomes

- One committed boundary covers external read, grep and edit for every seat, every future lane and every checkout that loads the configuration, at no per-lane cost and with no drift surface.
- The grep incident class is refused with the `external_directory` permission class and the target path named by the tool, and the lane continues.
- The lane's ordinary work is untouched: the worktree, its `tmp` and the default state root stay usable.
- The state-location stanza is delivered to every seat without adding a mechanism or claiming containment.
- Shell, glob, list and the bound are named as #468 residuals, so the record does not overclaim and the next attempt starts from the evidence.
- The whole decision is reversible by configuration, with no migration and no persistent state.

### Negative Outcomes

- The state root is allowed only at its default resolution; a lane run with an override or on the prior identity's root has that root denied to its tools until the block is extended or the root migrated.
- The state-root edit deny is not universal: four seats can edit the state root through their tools. The record states this rather than papering over it; the store's fence and single-writer rules remain the integrity control.
- Shell is not contained: a permitted shell command, including `find /`, still reaches the host. This is a declared #468 residual, not a controlled class.
- Glob is not contained: an external glob search returns no refusal and names no directory, even when matches exist. This is a declared #468 residual.
- List is not contained: 2.3.2 exposes no list tool, so no list boundary is possible there. This is a declared #468 residual.
- The tool-call bound is not delivered; a single call can still run unbounded until #468 redesigns the bound over `session_message`.

### Unresolved Questions

- [ ] Should the four seats whose own list allows `edit *` gain a later state-root edit deny, making the edit claim universal? The cost is a duplicate rule set that can drift; the alternative is the store's own fence. (owner: the decider, at a later decision; revisit trigger 4)
- [ ] What mechanism closes shell, glob and list? Each is a #468 residual and a new decision; no design is chosen here. (owner: #468)
- [ ] How should the tool-call bound be redesigned over `session_message` on the installed generation? The prior persisted-running-part design does not answer, and #468 owns the redesign. (owner: #468; revisit trigger 5)
- [ ] Should network egress be brought inside the containment? It is explicitly outside this record and remains the base policy. (owner: the decider; revisit trigger 1)

## Implementation Plan

1. **The committed block (PH-01).** Add the lockstep changeset first, then the ordered `permissions` array to `.opencode/opencode.jsonc`, making the read, grep and edit arms of TC-01 green. The block is the exact shape in D1; the acceptance test is read-only to the coder. The test's glob and list arms are removed from the delivered class and recorded as #468 residuals.
2. **The state-location stanza (PH-02).** Add the additive state-location stanza to every agent definition, regenerate `.ados-claude/` in the same phase, and pin the stanza and its narrower no-search instruction with a deterministic property test. The stanza is not a containment mechanism.
3. **The pages (PH-04).** State the read, grep and edit boundary on the harness-adapters page, the state locations on the state-layer page, the key-free containment on the config-layer page, and the operator remedy on the operator note. Record shell, glob, list and the bound as #468 residuals with the reference-host observations; do not describe a dispatch-engine bound arm as delivered. Keep every `ados_distribution` marker current; run the one full `ts-aggregate` once TC-01 is green.
4. **The manual check (PROOF-02).** The reference-host check ran at tip `33c5fe894` in a lane session rooted at the lane worktree itself (the harness attaches to the project root, so a detached scratch worktree could not be used): a read of an external system file, a `grep` of an external directory, an edit of an existing external home file and a write of an absolute external path were each refused with `Permission denied: external_directory` and a failure header naming the target path, the external file stayed unchanged and no external file was created, and an in-worktree read, `grep` and edit succeeded with the session continuing. The same check recorded what `glob`, `list`, shell `find` and the store's `session_part`/`session_message` do. It is the confirming live evidence for every delivered arm (read, grep, edit) and the evidence for the #468 residuals.
5. **The record.** This record and its index row land as `Proposed`; the owner accepts at the GH-427 pull-request review, and the status moves there rather than in a delivery commit.

## Verification Criteria

- **Metric: external denial, the tool arm.** TC-01 is green for the delivered class: an external read, grep and edit each resolve `deny` with the `external_directory` action and the directory boundary as the resource; a worktree read/grep and a state-root read resolve `allow`. The glob and list arms are not asserted as contained and are recorded as #468 residuals. Window: at PH-01 and in the full aggregate.
- **Metric: external denial, the live arm.** The reference-host check at tip `33c5fe894` refuses an external read, grep, edit and write with `Permission denied: external_directory`, the tool's failure header naming the target path and no literal directory string printed in the permission message, and the lane continues; the observation records each attempted tool and the session root. Window: before the GH-427 merge; recorded on the pull request.
- **Metric: no seat can reopen the boundary.** A read of the eight agent lists shows no `external_directory` action and no bare `action: "*"` allow; the review records it. Window: at PH-01 review; re-checked when a seat is added.
- **Metric: the state-location stanza is delivered.** The deterministic property test is green, every agent definition carries the stanza, and `.ados-claude/` is regenerated. Window: PH-02 and the full aggregate.
- **Metric: the residuals are tracked, not claimed.** The manual check records what glob, list, shell and the bound's store source did, the record names each as a #468 residual, and the review finds no containment claim for them and no `lane.tool-call-bound` key, module, test or `tool-call-bound:` evidence family in the delivered change. Window: PH-01 to PH-04 and the review.
- **Metric: a post-merge lane carries the block.** A lane started from `main-tools` after the merge loads the committed block and its first external read, grep or edit is refused. Window: the first lane after merge; the record's first retrospective.

## Confidence Rating

**High on the delivered class and the residuals.** The base-policy, ordering, agent-append and external-directory facts are documented on the harness page and re-read in the committed configuration and the eight agent lists. The `read`, `grep` and `edit` refusals, the `glob` non-refusal, the absent `list` tool, the successful shell `find /` and the empty `session_part` are live observations on the reference host, so every delivered arm and each residual are grounded in evidence rather than documentation alone. The state-root resolutions are read in `state-scope.ts` and the two current-truth pages, so the limitation and its remedy are high confidence. The reference-host check at tip `33c5fe894` exercised every delivered arm: a read of an external system file, a grep of an external directory, an edit of an existing external home file and an absolute external write were each refused with `Permission denied: external_directory` and a failure header naming the target path, the external file stayed unchanged and no external file was created, and an in-worktree read, grep and edit succeeded. The session ran rooted at the lane worktree itself, not a detached scratch worktree, because the harness attaches to the project root. AI-generated confidence is not evidence; the live check and the delivered tests are.

## References

- [Permissions](https://opencode.ai/docs/permissions) and [Config](https://opencode.ai/docs/config), the harness's permission surface, read 2026-12-06: the ordered last-match rules, the base policy, the agent-append rule, the external-directory ordering for read/edit and for the shell working directory and inferred directories, the scanner's best-effort warning and its unanalyzable-command approval, and the deny-over-approval rule.
- [GH-427 change contract](../changes/2026-12/2026-12-06--GH-427--lane-containment-and-tool-call-bound/chg-GH-427-contract.yaml) revision 47 (current; revision 10 was the pre-narrowing state that CEO-D-197 superseded): DEC-01, DEC-02, DEC-04 and DEC-05, AC-01 to AC-04, PROOF-01 to PROOF-04, TC-01 and TC-03, API-01, API-02, API-03, API-04 and API-05, RSK-01 to RSK-07, OQ-01 to OQ-03, and the containment-mechanism, residual-evidence and seat-state-locations notes. #468 carries the shell, glob, list and bound residuals the narrowing left out.
- [GH-427 pm-notes](../changes/2026-12/2026-12-06--GH-427--lane-containment-and-tool-call-bound/chg-GH-427-pm-notes.yaml): the owner's narrowing (CEO-D-197, 2026-12-08), the refuting reference-host check of 2026-12-07, and the delivered-arm check of 2026-12-08 at tip `33c5fe894`.
- [GH-427 readiness review iteration 1](../changes/2026-12/2026-12-06--GH-427--lane-containment-and-tool-call-bound/readiness-review/readiness-iter-1.md): finding 10 (the record), finding 1 (the shell class), finding 2 (the state-root resolutions), finding 7 (the per-seat edit allow), finding 11 (the under-anchored permission semantics) and finding 15 (the seat count).
- GitHub issue #468: the explicit residual tracker for shell, glob, list and the tool-call bound's live source.
- `tests/checks/harness-lane-containment.test.ts` (TC-01): the delivered read, grep and edit rule evaluation. `tests/behaviour/dispatch-tool-call-bound.test.ts` and the harness store fixtures are #468 references, not delivered tests.
- `packages/core/src/app/state-scope.ts`, `packages/core/src/branding/index.ts`, `packages/cli/src/production.ts`: the host-root resolution and the prior identity.
- `packages/core/src/contracts/harness.ts`, `packages/adapters/src/harness/opencode.ts`, `packages/adapters/src/harness/opencode-transcript.ts`, `packages/adapters/src/harness/claude.ts`, `packages/core/src/app/dispatch.ts`: the capabilities, the stream and store read, the terminate and the liveness watch, retained as the deferred bound option's references.
- [Harness Adapters](../spec/features/feature-harness-adapters.md), [Dispatch Engine](../spec/features/feature-dispatch-engine.md), [State Layer](../spec/features/feature-state-layer.md), [Projects](../spec/features/feature-projects.md), [Config Layer](../spec/features/feature-config-layer.md): the current-truth pages this decision's documentation phase reconciles.
- [TDR-0051](TDR-0051-harness-terminate-operation.md), [TDR-0052](TDR-0052-in-process-bounded-restart-loop.md), [TDR-0058](TDR-0058-dispatch-session-output-artifacts-and-transcript-read-seam.md), [TDR-0040](TDR-0040-harness-seat-spawn-cardinality-and-seat-resolution.md), [TDR-0082](TDR-0082-seat-model-binding-amends-tdr-0040-c-2.md), [TDR-0022](TDR-0022-multi-repository-workstation-state-scope.md), [ADR-0008](ADR-0008-harness-adapter-contract.md): the delivered contracts this decision consumes or references for the deferred bound.
