---
id: TDR-0089
decision_type: tdr
status: Proposed
created: 2026-12-06
decision_date: null
last_updated: 2026-12-06
summary: "GH-427 DEC-01 to DEC-04: a lane's containment is a top-level ordered `permissions` rule list in the committed `.opencode/opencode.jsonc`, loaded with the lane's worktree: `external_directory` denies `*` before any tool rule and then allows the default state root `~/.jaiship-state/**`, so an external read, glob, grep, list or edit is denied for every seat and a denial names the external directory; no agent-level list declares an `external_directory` or `list` action, and agent lists are appended after the global rules, so the boundary survives every seat. The state root stays readable; the state-root edit deny is stated truthfully as holding for seats whose own list does not allow `edit *` (four of eight lists do), and a state root resolved outside the default root (an absolute `<PREFIX>_STATE_DIR` override or the prior identity's root) is an accepted, disclosed limitation whose operator remedy is to extend the committed block in a later change or migrate to the default root, an override-aware mechanism being out of scope. The shell class is covered only where the scanner infers an external directory; an unanalyzable command is refused (the approval it needs cannot be granted against the blanket `external_directory *` deny) and is not the declared residual, while the residual is a shell command whose external path the scanner does not infer or a nested interpreter the scanner does not descend, with a narrow shell allowlist as its later mitigation. `lane.tool-call-bound` (milliseconds, default 2,700,000, 0 disables) bounds one running tool call, evaluated by the dispatch liveness watch from a bounded read of the session's persisted running part through the existing `session-introspection` capability because the noninteractive stream reports `tool_use` only at completion; an over-bound call is ended through the capability-gated terminate and classified `timed-out` with the `max-restarts` token and the bounded command line, adding no token, error identity, exit code or capability, on opencode only (Claude Code declares both capabilities as gaps), inside the 2.3/2.2 window, with the running-part shape assumed from the observed 2.3.2 store DDL and confirmed by the scheduled manual reference-host read, not verified behaviour on any generation until that read records it, with an answering store that cannot provide the part disclosed as `tool-call-bound:<reason>` and the bound absent rather than fabricated. Network egress, a generated per-lane sandbox document, a Claude Code bound and a shell allowlist are not decided here; the block is committed configuration, reversible by a later change, and applies to every checkout of this repository that loads it."
owners: ["Juliusz Ćwiąkalski"]
service: "delivery-os: the committed lane harness permission boundary and the dispatch tool-call bound"
decision_scope: repo
review_date: null
business_impact: "A lane can no longer read, search or write outside its worktree through the read, glob, grep or edit tools, so a home-directory search such as the incident that opened GH-427 is refused and named instead of performed; an ordinary lane step keeps working because the worktree, its tmp and the default state root stay inside the boundary. A single tool call that runs past 2,700,000 ms ends the lane as a classified timeout with its command line instead of working indefinitely, at a default more than twice the measured 1,187,336 ms full battery, so an ordinary gate run is not ended. The boundary is one committed rule list, not one document per lane, and it applies to every seat of every future lane at no per-lane cost; the price is a default-root-only state allowlist, an edit deny that four seats' own lists override, and a shell class whose coverage is best effort. A state root resolved outside the default is refused to lane tools until the block is extended or the root migrated, a declared limitation with a named remedy rather than a silent divergence."
customer_impact: "An operator whose lane attempts a path outside its worktree sees a refusal that names the external directory and the lane continues, instead of a read or a search that succeeds silently. An operator whose lane runs a tool call past the bound sees the lane end as `timed-out` with `max-restarts` and the command line in the machine envelope and the summary, so the cause is named without a new token to learn; a call under the bound and a long session with no running call leave the run continuing. An operator who runs lanes with an absolute `<PREFIX>_STATE_DIR` override, or on the prior identity's root, finds lane tools denied that state root and must extend the committed block in a later change or migrate to the default; the limitation is disclosed and its remedy is named. Adopters of the product receive both the committed block and the bound's default with the key documented, raise the bound for a host slower than roughly 2.3 times the reference, or set 0 to disable it."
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
  driver: "@decision-advisor (GH-427 Definition of Ready iteration 1, finding 10, which routes the precedent-setting containment boundary to a decision record, with findings 1, 2, 7 and 13 shaping the shell, state-root, per-seat and generation clauses)"
  decider: "Juliusz Ćwiąkalski: human acceptance at the GH-427 pull-request review; AI does not accept this R2 record"
  contributors:
    - "@readiness-reviewer (GH-427 Definition of Ready iteration 1, 2026-12-06: finding 10 routes the record; finding 1 is the shell coverage gap; finding 2 is the state-root override and prior-root resolution; finding 7 is the agent-level `edit *` allow that overrides the state-root edit deny; finding 13 is the unverified running-part generation; finding 11 is the under-anchored permission semantics)"
    - "@contract-author and @pm (GH-427 contract revision 10: DEC-01 to DEC-04, AC-01 to AC-05, PROOF-01 to PROOF-05, API-01 to API-05, RSK-01 to RSK-06, OQ-01 to OQ-03, and the containment-mechanism and tool-call-bound-mechanism notes that this record grounds and corrects)"
    - "@acceptance-author (the authored-red TC-01 `tests/checks/harness-lane-containment.test.ts` and TC-02 `tests/behaviour/dispatch-tool-call-bound.test.ts`, which pin the rule evaluation and the bound seam)"
    - "@decision-advisor (repository analysis, the harness documentation read of 2026-12-06, and this record)"
  reviewers:
    - "@reviewer"
    - "Human owner (GH-427 pull-request review)"
  performers:
    - "@coder (the committed rule list, the `lane.tool-call-bound` key and its default, the running-part read through the transcript seam, the terminate act and the terminal classification)"
    - "@doc-syncer (the harness-adapters, dispatch-engine, state-layer and config-layer current-truth pages and the operator note)"
    - "@committer (this record and its index row, through the commit primitive)"
  informed:
    - "Operators of lanes in this repository and in any checkout that loads its committed harness configuration: the external boundary applies to every seat; the default state root is allowed; a state root resolved elsewhere is denied to tools"
    - "Adopters of the product: `lane.tool-call-bound` ships with the default and the disable rule, and the containment block is this repository's committed configuration"
    - "Future authors of network egress, generated sandbox, or shell allowlist policy: all are outside this record"
ai_assistance:
  used: true
  roles: [repository-analyst, analyst, option-generator, record-writer]
  external_data_shared: false
  citations_verified: true
  human_decider: null
  reviewers: []
revisit_triggers:
  - "A network egress policy for `webfetch` or `websearch` is proposed. It keeps the base policy today and is a separate owner decision (the contract's NG-01), weighed against this record's external-directory boundary and the shell class."
  - "A generated per-lane sandbox document or a wider harness sandbox is proposed. That is the contract's NG-02 and the vector this record rejects for the carrier; a proposal reopens the carrier choice and C-8."
  - "A state root other than the default becomes the ordinary lane default, or a lane is regularly run with an absolute `<PREFIX>_STATE_DIR` override or on the prior identity's root. The static allow then refuses the product's own declared state, and the override-aware mechanism this record defers becomes necessary."
  - "A hard state-root edit deny for every seat is wanted, or a lane seat is observed editing the state root directly. This record's truthful contract leaves the four seats whose own list allows `edit *` able to edit it; adding a per-seat deny is then a new decision against C-3 and the store's single-writer rule."
  - "A narrow shell allowlist is proposed for the shell class. This record declares the class a residual and names that allowlist as its later mitigation; adopting it is a new decision."
  - "A harness generation inside the supported window persists no running tool part the bound can read, or the supported window moves. The bound's minimum claimed generation is 2.3.2, its 2.2 behaviour is an assumption, and the running-part shape is not verified on any generation until the manual reference-host read records it; the read's disclosure and the bound-absent rule are re-read against the new window."
  - "The manual reference-host check cannot refuse an external `glob` or `grep` search. The harness page documents `external_directory` before `read`/`edit` and for the shell working directory and inferred directories, but not for the `glob`/`grep` search path; the check is that arm's only confirmation, and a failure reopens C-1 for the search class."
  - "The default `lane.tool-call-bound` ends an ordinary gate run on a host slower than roughly 2.3 times the reference, or a legitimate call is repeatedly raised. The key is per repository and 0 disables it; a default change is a new decision against C-6."
  - "The Claude Code adapter gains `session-introspection` and `terminate`. The bound is then extended to it by a new decision, weighed against the adapter's one-shot invocation and its delivered timeout."
  - "A seat or agent definition declares an `external_directory` action. The global deny is then no longer the last matching rule for that seat unless its order is checked; a new seat that declares it reopens the boundary's survival for every seat."
links:
  # The id TDR-0089 was verified as the next free TDR id at authoring time on
  # 2026-12-06: doc/decisions/TDR-*.md ends at TDR-0088, doc/decisions/00-index.md
  # ends at TDR-0088, and the sibling local worktree for GH-436 carries no
  # TDR-0089. A sibling lane that lands its own TDR-0089 first renumbers the
  # record that lands second.
  related_changes: ["GH-427"]
  supersedes: []
  superseded_by: []
  spec:
    - "doc/changes/2026-12/2026-12-06--GH-427--lane-containment-and-tool-call-bound/chg-GH-427-contract.yaml"
    - "doc/changes/2026-12/2026-12-06--GH-427--lane-containment-and-tool-call-bound/readiness-review/readiness-iter-1.md"
    - "doc/spec/features/feature-harness-adapters.md"
    - "doc/spec/features/feature-dispatch-engine.md"
    - "doc/spec/features/feature-state-layer.md"
    - "doc/spec/features/feature-projects.md"
    - "doc/spec/features/feature-config-layer.md"
  contracts:
    - ".opencode/opencode.jsonc"
    - ".opencode/agents/"
    - "tests/checks/harness-lane-containment.test.ts"
    - "tests/behaviour/dispatch-tool-call-bound.test.ts"
    - "tests/fixtures/harness/opencode-store/current-generation.ts"
    - "tests/fixtures/harness/opencode-store/legacy-generation.ts"
    - "packages/core/src/app/dispatch.ts"
    - "packages/core/src/app/state-scope.ts"
    - "packages/core/src/config/catalog.ts"
    - "packages/core/src/contracts/harness.ts"
    - "packages/adapters/src/harness/opencode.ts"
    - "packages/adapters/src/harness/opencode-transcript.ts"
    - "packages/adapters/src/harness/claude.ts"
    - "packages/cli/src/production.ts"
  diagrams: []
  decisions: ["TDR-0051", "TDR-0052", "TDR-0058", "TDR-0040", "TDR-0043", "TDR-0082", "TDR-0088", "TDR-0022", "TDR-0005", "ADR-0008"]
  experiments: []
  metrics: []
  roadmap_items: ["M4-S55"]
---

# TDR-0089: A Lane's Containment Is a Committed Ordered Permission Rule List and Its Tool-Call Bound Is a Store-Read Age Test: External Reads, Searches and Writes Denied for Every Seat, the Default State Root a Static Allow, the Shell Class a Declared Best-Effort Residual, and `lane.tool-call-bound` a Capability-Gated Read of the Persisted Running Part

> **Traceability.** Change GH-427 (milestone story M4-S55), whose contract revision 10 states the containment in §decisions **DEC-01** (the carrier and the boundary), **DEC-02** (the tool-call bound), **DEC-03** (the classification and the command line) and **DEC-04** (the seat state stanza), with §criteria **AC-01** to **AC-05**, §proofs **PROOF-01** to **PROOF-05** and tests **TC-01** to **TC-04**, §flags `security` and `first-of-a-kind`, and §work PH-01 (the block), PH-03 (the bound) and PH-04 (the documentation). The Definition of Ready gate's iteration 1 returns NOT_READY with finding 10: the committed global permission block "is a durable system-wide security boundary: it applies to every seat, every future change and every project checkout loaded from this repository ... That is precedent-setting, not a change-local choice", and asks for a record. Findings 1, 2, 7, 11 and 13 shape the shell, state-root, per-seat and generation clauses below. The record is `Proposed`; the owner accepts it at the GH-427 pull-request review, and this record is the decision the change's DEC-01 to DEC-04 are the local statement of, not a second decision.

## Context

Code, configuration, records and the harness documentation were read on 2026-12-06.

- **FACT:** The committed lane harness configuration declares no permission block today. `.opencode/opencode.jsonc` carries `$schema`, `default_agent`, `mcp`, `tools` and the `agent` model-reference block, and no `permissions` key (GH-427 VFACT-01, re-read here; `grep -n permissions .opencode/opencode.jsonc` finds only a comment inside the GitHub MCP token note).
- **FACT:** Every agent starts with a base policy that allows every action on every resource, and no default rule asks for external access. The documented base policy is `{action: "*", resource: "*", effect: "allow"}` followed by three `read` rules for `*.env`, `*.env.*` and `*.env.example`; the page states that "because no default rule asks for `external_directory`, reads and edits outside the Location and worktree proceed without a prompt" ([Permissions](https://opencode.ai/docs/permissions), read 2026-12-06). The acceptance fixture encodes the same base policy (`tests/checks/harness-lane-containment.test.ts`, `BASE_POLICY`).
- **FACT:** Permission rules are ordered and the last matching rule wins; lower-priority configuration loads first, global rules are appended next, and agent rules are appended last, and agent rules "do not replace the global array" (the same page, "Matching" and "Agents"). A saved approval is a durable project-scoped `allow` rule and "never overrides a configured `deny`" (the same page, "Approvals").
- **FACT:** `external_directory` is the canonical external directory boundary, its resource normally ends in `/*`, and it is the resource that names the refused directory. The page states that a path outside the active Location and its non-root project worktree "is checked against `external_directory` before its `read` or `edit` rules", that this applies to "external paths used by `read`, `edit`, `write`, and `patch`", and that "shell checks its external working directory and directories inferred by its scanner before checking `shell` resources" (the same page, "Directories"). The page does **not** state the ordering for a `glob` or `grep` search path; the `grep` resource is documented as "requested regular expression, not the search path" (the same page, "Actions"). The acceptance fixture asserts the external check for an external search path (its header comment), so that arm is an **assumption** until the manual reference-host check confirms it (D3, Evidence row 5).
- **FACT:** Shell is not contained by those rules in the general case. The page warns that "`shell` runs with the host user's filesystem, process, and network authority" and that "directory inference from command text is best effort, so prefer a narrow shell allowlist instead of patterns intended to recognize every dangerous command" (the same page, "Directories"). For a command the scanner cannot analyze, such as malformed syntax or `eval`, the page states that it "needs approval for the whole command as one `shell` resource and for `external_directory` `*`", and that "only a rule allowing every directory, or the user, can grant the second approval" (the same page, "Scanner"). A configured `external_directory *` deny therefore refuses that approval; this record records the residual that remains rather than the one the contract's RSK-02 first named (D3).
- **FACT:** Eight agent definitions declare their own `permissions` lists: `ceo-assistant`, `external-researcher`, `image-generator`, `pr-manager`, `readiness-reviewer`, `review-feedback-applier`, `reviewer` and `toolsmith` (`.opencode/agents/*.md`, read 2026-12-06; the readiness gate's finding 15 corrects an earlier prose count of eleven to eight). None of the eight declares an `external_directory` action and none declares a bare `action: "*"` allow, so no agent-level rule can match the `external_directory` action later than the global rule. Four of the eight, `readiness-reviewer`, `review-feedback-applier`, `reviewer` and `toolsmith`, declare `{action: edit, resource: "*", effect: allow}` after the global rules would be, so for those four seats a later agent rule wins over a global state-root edit deny (the readiness gate's finding 7).
- **FACT:** The state layer resolves the host root in a fixed order: an absolute `<PREFIX>_STATE_DIR` override wins outright, otherwise the current default root `<home>/<brand.stateDirectoryName>` when it exists, otherwise the prior identity's default root when it exists, otherwise the current default root on first use (`packages/core/src/app/state-scope.ts:1-150`, the one home-plus-directory helper and the one override read; `doc/spec/features/feature-projects.md`, "Prior-identity host root"; `doc/spec/features/feature-state-layer.md`, "State root scope"). The clone state root is `<host root>/projects/<clone identity>`, a subdirectory of the host root, so the default allow covers it. The brand's `stateDirectoryName` is the dotted working name plus `-state`, which is `~/.jaiship-state` for this product (`packages/core/src/branding/index.ts:128`; GH-427 VFACT-03). The prior identity's root is a sibling of that directory, not a subdirectory of it.
- **FACT:** The installed harness is `opencode v2.3.2` (observed at authoring time), inside the declared supported window of `2.3` plus one previous minor `2.2` (`packages/core/src/contracts/harness.ts:689-695`, `HARNESS_SUPPORTED_VERSION_WINDOW`; GH-427 VFACT-02).
- **FACT:** The noninteractive JSONL stream reports a tool call only when it completes. The adapter's `tool_use` branch reads `part.state` and sets `toolFailure` only when `state.status === "error"`; it captures no start instant and no tool input (`packages/adapters/src/harness/opencode.ts:313-317`; GH-427 VFACT-04; the change's tool-call-bound mechanism note records the same against the pinned stream capture). The only harness-native source of a running call is the persisted session store.
- **FACT:** The observed current session store carries `session_v2`, `session_message` and `session_part`; `session_part` has `message_id`, `session_id`, `ordinal`, `type`, `call_id`, `time_created`, `time_updated` and a JSON `data` column (`tests/fixtures/harness/opencode-store/current-generation.ts:40-50`; GH-427 VFACT-05). The legacy generation carries `session`, `message` and `part`, and its `part` has `id`, `message_id`, `session_id`, the timestamp pair and `data`, with no `type`, `call_id` or `ordinal` (`tests/fixtures/harness/opencode-store/legacy-generation.ts:36-45`). The transcript reader already discriminates the two generations and reads each on a read-only connection with `PRAGMA query_only = ON` (`packages/adapters/src/harness/opencode-transcript.ts:122-205`; `packages/adapters/src/harness/sqlite-loader.ts:46-47`, `:120`).
- **FACT:** `session-introspection` is an existing lifecycle capability and the transcript read is its content use (`packages/core/src/contracts/harness.ts:44-50`; `doc/spec/features/feature-harness-adapters.md`, "Transcript read seam"). The opencode adapter declares every operation and every lifecycle capability (`packages/adapters/src/harness/opencode.ts:56-61`); the Claude Code adapter declares `terminate` and `session-introspection` as gaps, both `headless-mode-limitation` (`packages/adapters/src/harness/claude.ts:29-48`).
- **FACT:** The delivered `lane` configuration branch declares ten keys and no tool-call bound (`packages/core/src/config/catalog.ts`, `LANE_BRANCH`; GH-427 VFACT-08), and `doc/spec/features/feature-config-layer.md` is the current-truth page enumerating every lane key. The measured first full battery run was 1,618 files and 1,187,336 ms (`scripts/gate/affected-tests.yaml`, the header; GH-427 VFACT-09). The declared default of 2,700,000 ms is 2.27 times that duration.
- **FACT:** The delivered classifier already maps a timeout to `timed-out` and projects the `max-restarts` token (`doc/spec/features/feature-harness-adapters.md:286`; GH-427 VFACT-07), and the delivered terminate is capability-gated on the adapter's own declaration (TDR-0051; `doc/spec/features/feature-harness-adapters.md:146-207`). `DISPATCH_MAX_LAST_MESSAGE_CHARS` is 512 (`packages/core/src/contracts/dispatch.ts:677`).
- **FACT:** The ticket's incident is a lane that searched the home directory. The change's goal is that a lane "refuses a read, search or write outside its checkout, its worktree, the product's state root and its temporary directory with a refusal that names the directory", and its AC-03 is the manual reference-host check that a home search is refused and the lane continues (`chg-GH-427-contract.yaml`, goal, AC-03, PROOF-03).
- **Why now:** The containment is precedent-setting: it applies to every seat, every future lane and every checkout that loads this repository's configuration, and it is the first committed permission block in the tree. The readiness gate states that this is "not a change-local choice" and that the change's contract decisions are not its home. The bound changes dispatch behaviour for every adopter of the product and reuses a delivered classification, so it needs the same durable record. Both are delivered by one change; one record states them once.

## Problem Framing (Clarified)

**The decision question.** What carries a lane's containment, and how much may the product claim it contains? And by what fact, in what unit, and with what disclosure may a tool call be ended?

**What is happening now.** A lane inherits a base policy that allows every action on every resource and applies no external-directory rule, so a read, search or edit outside its worktree succeeds without a prompt. The lane's resolved harness configuration is the committed `.opencode/opencode.jsonc`, loaded from the worktree; no per-lane configuration document is generated. A tool call runs for as long as it runs: the stream is completion-scoped, so the dispatch watch cannot see a running call, and the only source of a running call is the harness's own persisted store. The two mechanisms answer two halves of one question, so they are decided together.

**Root cause versus symptom.** The symptom is a lane that read or searched the host, and a lane that can work forever inside one call. The cause of the first is that nothing in the committed configuration denied external access, and the cause of the second is that the only running-call fact is persisted rather than streamed. Neither is a defect in a delivered mechanism; both are absences at the seam between the product's lane and the harness's own policy surface.

**5 Whys** (on "a lane searched the home directory"): the search succeeded because no `external_directory` rule denied it, because the committed configuration carries no `permissions` block, because the base policy's default is to allow and the repository had never narrowed it, because no prior change had a lane containment requirement. The root cause is the absence of a committed boundary, not the absence of an instruction in a prompt.

**Three sub-questions follow:**

1. **Carrier.** Where does the rule live so that it applies to every seat and every lane, and cannot drift per lane?
2. **Scope of the claim.** Which external classes are actually denied, for which seats, and for which state-root resolutions; what is left out and named?
3. **The bound.** What is the unit, the source fact, the default, the classification and the disclosure when the source cannot answer?

**Unreachability is not authority.** The incident is observed, so ALT-0 is rejected on the goal, not on exposure. The bound's exposure is the product's own lanes and the adopter's lanes; a default with a disable is a policy, not an emergency.

**What this decision does not decide.** It does not set network egress (`webfetch`, `websearch` keep the base policy; the contract's NG-01), it does not build a generated per-lane sandbox or a wider harness sandbox (NG-02), it does not add a bound to the Claude Code adapter (NG-03), it does not add a shell allowlist, and it does not choose an override-aware state-root mechanism. It also does not reopen the delivered terminate contract (TDR-0051), the stall ladder (TDR-0052, TDR-0088), the transcript read seam (TDR-0058), or the harness adapter contract (ADR-0008, TDR-0043): it consumes them.

**Scope of the claim, stated before the alternatives.** The boundary is a tool-surface boundary: it constrains the permission checks of the harness's tools, not the process authority of the product's own CLI. A product write to its store is performed by the CLI's process, which the permission surface does not evaluate; the `edit` deny is therefore a tool-surface rule and not a store-ownership rule. That distinction is load-bearing for D2 and is the reason a universal edit-deny claim is false.

## Constraints (Hard Requirements)

### C-1: An external read, search or edit is denied for every seat, and the denial names the external directory

- **Statement:** A `read`, `glob`, `grep` or `edit` whose path is outside the lane's Location and its worktree is denied by the committed configuration, for every agent definition and every subagent, and the refusal resource names the canonical external directory boundary. The `glob` and `grep` arms are part of the statement: the incident class is a search.
- **Source:** AC (GH-427 AC-01, AC-03; PROOF-01, PROOF-03; DEC-01) + internal standard (the readiness gate's finding 10: the boundary is system-wide)
- **Verification:** test (TC-01 evaluates the committed rules for external read, glob, grep and edit, each denied with the directory named) + demonstration (PROOF-03's manual reference-host check exercises the observed search class) + code review (no agent list declares `external_directory` or a later blanket allow)
- **Negotiable:** no

### C-2: The lane's ordinary work stays inside the boundary and is not blocked

- **Statement:** A path inside the lane's worktree, its `tmp` directory, and the product's default state root `~/.jaiship-state/**` is allowed to read, and a search inside the worktree is allowed; no ordinary lane step is refused by the new rules. The product's write path through its CLI remains available.
- **Source:** AC (GH-427 AC-01; DEC-01; RSK-01) + internal standard (a containment that blocks ordinary work is a defect)
- **Verification:** test (TC-01's green cells: worktree read, state-root read, in-worktree glob and grep) + demonstration (the manual check's lane continues to its next action)
- **Negotiable:** no

### C-3: Every containment claim is truthful for every seat and every state-root resolution

- **Statement:** Each statement in this record and in the reconciled documentation matches what the committed rules actually do: no universal claim survives a counterexample in an agent list, in an external-directory ordering, in a state-root resolution, or in the shell class. Where a mechanism cannot contain a class, the class is named as a residual with its mitigation, not omitted.
- **Source:** internal standard (the readiness gate; the record's own discipline) + prior decision (TDR-0088's check-a-claim-against-its-producing-mechanism lesson)
- **Verification:** code review (each claim is read against the eight agent lists, the ordering rules and `state-scope.ts`) + test (the per-seat and per-resolution arms of TC-01 where modelled)
- **Negotiable:** no

### C-4: The bound measures one running tool call and carries its command line

- **Statement:** The bound is evaluated over a single running tool call, from a harness-native fact that identifies the call and its start instant; an over-bound call ends the lane's run and the classified evidence carries a bounded rendering of the call's command line.
- **Source:** AC (GH-427 AC-02; DEC-02, DEC-03; PROOF-02)
- **Verification:** test (TC-02: the over-bound case carries the fixture command in `detail.commandLine` and the summary; an under-bound call and a long session with no running call continue)
- **Negotiable:** no

### C-5: No new delivery token, error identity, exit code or capability

- **Statement:** An over-bound call reuses the delivered `timed-out` outcome and the `max-restarts` token, adds no restart ordinal, and adds no delivery-result token, error identity, exit code, closed-vocabulary member or capability declaration. Its extra machine detail is additive.
- **Source:** AC (GH-427 DEC-03; NG-05; API-03) + prior decision (TDR-0005; the delivered classification)
- **Verification:** test (the classification row and the token are the delivered ones; the set-equality inventory of the closed vocabularies is unchanged) + code review
- **Negotiable:** no

### C-6: The shipped default never ends an ordinary full gate run, and 0 disables the bound

- **Statement:** The declared default is above the measured full-battery duration with real headroom (the contract states at least a 2x margin), the key is per repository, and a value of `0` resolves to a disabled bound that never fires.
- **Source:** AC (GH-427 AC-05; PROOF-05; DEC-02) + operational standard (the reference host's gate duration)
- **Verification:** test (TC-04 reads the measured 1,187,336 ms, the declared default and a resolved `0`; the default is at least 2x the measurement and `0` is disabled) + demonstration (the first lanes after merge run their ordinary gates without the bound firing)
- **Negotiable:** no

### C-7: An answering store that cannot provide the running call never fabricates one

- **Statement:** When the persisted store cannot answer, the bound is absent for that evaluation rather than synthesized, and the absence is disclosed as an attempt evidence reference in the `tool-call-bound:` family. A containment claim is never made from a fact the mechanism did not observe.
- **Source:** AC (GH-427 API-4, API-5; OQ-02; RSK-04)
- **Verification:** test (TC-02's unanswered-read case: no terminate, no fabricated call, the `tool-call-bound:` evidence reference) + code review
- **Negotiable:** no

### C-8: Reversible, dependency-free, and scoped

- **Statement:** The containment is carried by configured data the lane already loads, or by a later change: it adds no runtime dependency, no plugin, no generated per-lane artifact and no new service; it leaves the Claude Code adapter and network egress untouched; and the whole decision is undone by editing the committed configuration or by a later change that supersedes this record.
- **Source:** internal standard (the contract's NG-02, NG-03; the repository's reversibility principle; ADR-0008's no-per-spawn-document rule as delivered by TDR-0040 and narrowed by TDR-0082) + the contract's NG-01
- **Verification:** code review (the delivered artefacts are the committed configuration, the key and the read seam; the Claude adapter's capability declaration is unchanged) + review of the change's changed paths
- **Negotiable:** no

> **Table stakes:** the delivered terminate contract (TDR-0051) and its capability gate, the stall ladder (TDR-0052, TDR-0088), the transcript read seam and its `session-introspection` capability (TDR-0058), the closed capability and outcome vocabularies (ADR-0008), the harness version window, the shared classifier, and the eleven delivery-result tokens (TDR-0005). Every alternative below keeps them, and none eliminates an alternative.

## Decision Drivers

**Security drivers (ranked):**

1. **Boundary before convenience.** A path outside the lane is refused, not merely discouraged, and the refusal names the directory so the operator can act.
2. **No seat left out.** The boundary is stated once where every seat inherits it, and no agent-level list can silently reopen it.
3. **Truth over a stronger-looking claim.** A scoped truth (external denied; state root readable; state-root edits overridable by four seats; shell best effort) beats a universal claim with a counterexample.

**Technical drivers:**

4. **One carrier, no drift.** The lane already loads one committed configuration; a second per-lane document would be a new artifact to generate, verify and keep in step.
5. **Measure the call, not the process.** The bound's unit is the thing the operator cares about and the thing the evidence can name: one tool call and its command line.
6. **Add nothing to the taxonomy.** Reuse the delivered timeout arm and token; an over-bound call is a new input to a delivered classification, not a new identity.
7. **Offline-provable.** The rules are evaluable as data; the bound is provable over injected seams (a clock, a running-call read, a terminate double).

**Operational drivers:**

8. **Operator legibility.** A refusal names the directory; an over-bound end names the command; an unreadable store names its absence.
9. **Reversibility and low ceremony.** Committed configuration is changed by a reviewable change; no data migration and no persistent state are involved.
10. **No new platform dependency.** No plugin, no sidecar, no harness fork.

## Decision Rights (DACI)

- **Driver:** `@decision-advisor`, on the GH-427 Definition of Ready finding 10 and PM's routing of the containment to a record.
- **Decider / Approver:** Juliusz Ćwiąkalski, human acceptance at the GH-427 pull-request review. The AI does not accept this record; `decision_date` stays null until that acceptance.
- **Contributors:** `@readiness-reviewer` (iteration 1, findings 1, 2, 7, 10, 11 and 13), `@contract-author` and `@pm` (contract revision 10 and the decision routing), `@acceptance-author` (TC-01 and TC-02 authored red), `@decision-advisor` (repository analysis, the harness documentation read and this record).
- **Required reviewers:** `@reviewer`; the human owner at the GH-427 pull-request review. No `@decision-critic` pass is commissioned: this is an R2 record whose load-bearing facts are the harness documentation, the committed configuration and the code read directly, and the change's own gate and review already read the delivered block and bound.
- **Performers:** `@coder` (the block, the key, the running-part read, the terminate and the classification), `@doc-syncer` (the four current-truth pages and the operator note), `@committer` (this record and its index row).
- **Informed:** operators of lanes in this repository and in any checkout that loads its configuration; adopters of the product; future authors of network, sandbox or shell policy.

**Type and rigor note.** TDR. The question is where a boundary is carried and how a call is bounded inside an established architecture: the harness permission surface (ADR-0008, TDR-0043), the dispatch liveness watch (TDR-0052, TDR-0088) and the transcript read seam (TDR-0058). It adds no architecture-level containment contract; network egress, a generated sandbox and a wider harness sandbox are explicitly outside it (the contract's NG-01, NG-02). It is R2, not R1: it is precedent-setting (the readiness finding), it changes behaviour for every lane and every adopter's default, and the readiness gate challenged two of its first claims. It is not R3: the change is reversible by committed configuration, has no data or state migration, the mechanism reuses delivered contracts, and the remaining uncertainty (the search-path ordering, the 2.2 part shape, the shell inference) is disclosed with a named verification or a declared residual rather than an irreversible commitment. The `blast_radius` is `team` because the committed block governs this repository's checkouts and lanes; the bound's default reaches adopters and is declared in the consequences, but it is a configuration key with a disable inside the delivered dispatch architecture, not a new architecture.

## Evidence, Assumptions & Unknowns

| Item | Label | Source | Impact if false | Confidence |
|------|-------|--------|-----------------|------------|
| The committed `.opencode/opencode.jsonc` declares no `permissions` block today | FACT | the file, read 2026-12-06; GH-427 VFACT-01 | The record would be describing delivered state, and the block would owe no authorization | High |
| The base policy allows every action on every resource and no default rule asks for `external_directory` | FACT | https://opencode.ai/docs/permissions (read 2026-12-06); the fixture's `BASE_POLICY` | ALT-0 would already contain, and the decision would be unnecessary | High |
| Rules are ordered, last match wins; global rules follow lower-priority configuration and agent rules are appended last without replacing the global array | FACT | the same page, "Matching" and "Agents" | A global deny could be replaced by an agent list, and C-1 would fail | High |
| `external_directory` is checked before `read`/`edit` for external paths and for a shell command's external working directory and scanner-inferred directories, and the denial names the boundary | FACT | the same page, "Directories" | The boundary would not precede the tool rule, and the denial would not name the directory | High |
| `external_directory` is checked before a `glob` or `grep` external search path | ASSUMPTION | the page's "Directories" section names `read`, `edit`, `write` and `patch` and does not name a search path; the acceptance fixture's header asserts it; no harness binary was run | The search class, which is the incident's class, is not contained; AC-01 and AC-03 would fail and C-1 would not be met. The manual reference-host check (PROOF-03) is this arm's only confirmation | Medium |
| Eight agent definitions declare lists; none declares `external_directory` or a bare `action: "*"` allow; four declare `edit * allow` | FACT | `.opencode/agents/*.md`, read 2026-12-06; readiness findings 7 and 15 | The global deny could be overridden by a later agent rule, and the edit truth would differ | High |
| A saved approval never overrides a configured `deny` | FACT | https://opencode.ai/docs/permissions, "Approvals" (read 2026-12-06) | An operator "allow always" could reopen the boundary; the deny would be advisory | High |
| The host root resolves as an absolute `<PREFIX>_STATE_DIR` override, then the current default, then the prior identity's default, then first use; the clone root is under the host root | FACT | `packages/core/src/app/state-scope.ts:1-150`; `doc/spec/features/feature-projects.md`, "Prior-identity host root"; `doc/spec/features/feature-state-layer.md`, "State root scope" | The state-root policy would name the wrong roots and the limitation would be undeclared | High |
| The prior identity's root is a sibling of `~/.jaiship-state`, not under it, so the static allow refuses it | FACT (derived) | `homeDefaultRoot` in `state-scope.ts:91-93`; the prior name is resolved from the invocation's `priorWorkingName` (`packages/cli/src/production.ts:2684-2704`) | The limitation would be smaller than declared, or overstated | High |
| The installed harness is 2.3.2 and the supported window is 2.3 plus 2.2 | FACT | `opencode --version` at authoring time; `packages/core/src/contracts/harness.ts:689-695` | The minimum claimed generation would be wrong | High |
| The noninteractive stream emits `tool_use` only at completion and the adapter reads only its error status | FACT | `packages/adapters/src/harness/opencode.ts:313-317`; GH-427 VFACT-04; the change's tool-call-bound note | The bound could read the stream and need no store read | High |
| The persisted current `session_part` carries `type`, `time_created`, `time_updated`, `call_id` and a JSON `data` column; the legacy `part` carries no `type`, `call_id` or `ordinal` | FACT | `tests/fixtures/harness/opencode-store/current-generation.ts:40-50`; `tests/fixtures/harness/opencode-store/legacy-generation.ts:36-45`; GH-427 VFACT-05 | The read's projection would be wrong, or the legacy arm would be impossible | High |
| A running call is identifiable in the current generation by the part's `type` and the JSON `data` `state.status` and `state.input`, with the age anchored at `time_created`, and the read is bounded and read-only | ASSUMPTION | the fixture's DDL and the change's mechanism note; no live store was read by this record; the acceptance fixture injects the read | A wrong projection would leave the bound absent on every evaluation, or mis-age a call; the manual check records the observed answer and the read discloses its absence | Medium |
| The same running-part shape answers on 2.2, whose store uses the legacy `part` table without `type` or `call_id` | ASSUMPTION | the supported window names 2.2; the legacy DDL is the only local evidence; no 2.2 store was observed | The bound is absent on 2.2 and disclosed; 2.3.2 is the minimum claimed generation, not a verified one until the manual read answers. Revisit trigger 6 re-reads it when the window moves | Low-Medium |
| `session-introspection` is an existing capability; opencode declares every lifecycle capability; Claude Code declares `session-introspection` and `terminate` as gaps | FACT | `packages/core/src/contracts/harness.ts:44-50`; `packages/adapters/src/harness/opencode.ts:56-61`; `packages/adapters/src/harness/claude.ts:29-48`; `doc/spec/features/feature-harness-adapters.md`, "Transcript read seam" | The bound would need a new capability, against C-5, or would be claimable on Claude | High |
| The measured full battery is 1,187,336 ms and the declared default is 2,700,000 ms | FACT | `scripts/gate/affected-tests.yaml` header; GH-427 VFACT-09; the contract's AC-05 | The default's headroom would be unsupported, and C-6 would fail | High |
| `lane.tool-call-bound` is not delivered yet; the contract declares it and TC-02 pins the seam (ports, envelope detail, evidence family) | FACT | `packages/core/src/config/catalog.ts`, `LANE_BRANCH`; `packages/core/src/domain/` (no tool-call module); `tests/behaviour/dispatch-tool-call-bound.test.ts` | This record would describe delivered code and could not be Proposed | High |
| The readiness gate found the boundary precedent-setting and not change-local | FACT | `readiness-review/readiness-iter-1.md`, finding 10 | The record would be optional ceremony, and the change could have decided it locally | High |
| The lane worktree is the Location and its `tmp` is inside it | FACT | the contract's DEC-01 consequence and containment note; the lane's spawn carries the worktree as its working directory (`doc/spec/features/feature-dispatch-engine.md`, spawn identity) | An extra rule would be needed for the lane's scratch path, or the ordinary work would be refused | High |

The running-part store shape above is an assumption taken from the observed 2.3.2 store DDL and confirmed by the scheduled manual reference-host read, not a verified behaviour on any generation until that read records it: 2.3.2 is the minimum claimed generation, the 2.2 arm stays an assumption until a 2.2 host is observed, and the contract states it in those terms.

## Mental Models & Techniques Used

- **First principles:** what must be true for a containment to be a containment? (i) a rule that denies exists where every consumer resolves it; (ii) it is evaluated before the tool's own allow; (iii) no later rule re-allows the denied class; (iv) the refusal names what was refused; (v) the mechanism's limits are stated. C-1 checks (i) to (iv), C-3 checks (v), and the alternatives are weighed against all five.
- **Inversion:** what makes a containment claim false? A seat with a later allow, a state root the static rule does not name, a tool class the check does not precede, a scanner that cannot see the path. Each is a counterexample the record names (D2, D3) rather than argues away.
- **Second-order thinking:** putting the boundary in an agent list instead of the global list makes it survive only for the seats that have a list and drift on the next seat; putting the state-root allow behind a generated document makes it correct only for lanes generated after the change and wrong for the lane already running; reading the running call from the store makes the bound a local, read-only observation, while a process-tree bound would act on the product's own process tree and could end a legitimate call with no call identity.
- **Systems thinking:** one committed rule list feeds four tool classes, the shell scanner and every seat; one read seam feeds the bound, and one classification consumes it; the state layer's four resolutions are the boundary's fourth dimension. A claim at any one point is checked against all the consumers it reaches.
- **Opportunity cost:** a generated per-lane document buys a per-lane tailored boundary at the cost of a new generation step, a drift surface and a lane that starts before generation; the committed list buys less tailoring and no drift.
- **KISS and least mechanism:** the carrier is a configuration list the lane already loads, and the bound is one read plus one delivered classification. A plugin, a sandbox generator or a second policy engine is more mechanism than the incident requires.
- **Checking a claim against its producing mechanism:** the readiness gate's finding 1 found that the contract's RSK-02 named the shell class as a risk while AC-03 named no search mechanism, and finding 7 found the edit-deny claim false for four seats. The same discipline found the `glob`/`grep` ordering undocumented on the harness page; this record marks it an assumption with its own confirming check rather than inheriting the contract's stronger wording.

## Alternatives Considered

The decision has three axes: the carrier of the containment, the source and unit of the bound, and the scope of the edit claim. Each alternative below is a coherent composition of one choice on each axis, so the matrix evaluates whole decisions rather than isolated axis values.

### Per-Alternative Constraint-Compliance Evaluation

| | C-1 external denied, every seat | C-2 ordinary work preserved | C-3 truthful claim | C-4 bound measures the call | C-5 no new identity | C-6 default headroom, 0 disables | C-7 no fabricated call | C-8 reversible, dependency-free, scoped |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| ALT-0 leave the base policy and no bound | ❌ | ✅ | ✅ (vacuously) | ❌ | ✅ | ✅ (vacuously) | ✅ | ✅ |
| ALT-1 generated per-lane sandbox document + process-tree bound | ✅ | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ | ❌ |
| ALT-2 harness plugin + whole-session cap | ✅ | ✅ | ✅ | ❌ | ✅ | ❌ | ✅ | ❌ |
| ALT-3 committed rule list + whole-session cap | ✅ | ✅ | ✅ | ❌ | ✅ | ❌ | ✅ | ✅ |
| ALT-4 committed rule list + process-tree bound | ✅ | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ |
| ALT-5 per-seat deny duplication (no global rule) + store-read bound | ❌ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ALT-6 selected: committed rule list + store-read bound + truthful scoped claim | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

Legend: ✅ passes, ❌ fails. Every constraint is `Negotiable: no`, so no accepted-risk exception exists and no driver score rescues a failing option.

### Alternative 0: Do Nothing, Keep the Base Policy and No Bound

- **Eligibility:** Not eligible (fails C-1 and C-4).
- **Summary:** Ship no `permissions` block and no `lane.tool-call-bound`; the base policy keeps external access open and the dispatch watch keeps no running-call fact.
- **Constraint compliance:** C-2, C-5, C-8 pass; C-3 and C-6 pass vacuously because nothing is claimed and no bound fires; C-1 and C-4 fail.
- **Driver fit:** Fails drivers 1, 2, 5 and 6; serves 9 only.
- **Pros:** Zero change; no control suite moves; no operator adjustment.
- **Cons:** Reproduces the incident; leaves the ticket's first required behaviour unmet; leaves a call unbounded.
- **Why rejected:** The incident is observed and the ticket asks for both behaviours. The record cannot prefer inaction over a requested control.

### Alternative 1: A Generated Per-Lane Sandbox Document and a Process-Tree Bound

- **Eligibility:** Not eligible (fails C-4 and C-8).
- **Summary:** Generate a per-lane harness configuration or sandbox document at provision time, tailored to the lane's worktree and state root, and bound a call from the process tree's elapsed time.
- **Constraint compliance:** C-1, C-2, C-3, C-5, C-6 and C-7 could pass on the generated document. It fails C-4: a process-tree bound measures process lifetime, not one tool call, and cannot name the call or its command line. It fails C-8: it adds a generated per-lane artifact, a generation step and a new drift surface, against the no-per-spawn-document rule the delivered architecture keeps.
- **Driver fit:** Serves 1 and 2; fails 4, 5, 7 and 9.
- **Pros:** A per-lane boundary could follow the lane's resolved state root, so the override limitation would disappear.
- **Cons:** The lane that starts before generation is uncontained; the document must be regenerated for every lane and kept in step; the bound still cannot name the call.
- **Why rejected:** It fails the bound's unit and adds the artifact the architecture forbids. The state-root limitation is real, but this record discloses it with a remedy rather than buying it with a per-lane document.

### Alternative 2: A Harness Plugin and a Whole-Session Cap

- **Eligibility:** Not eligible (fails C-4, C-6 and C-8).
- **Summary:** Implement the containment as an OpenCode plugin and bound the whole session with a cap.
- **Constraint compliance:** C-1, C-2, C-3, C-5 and C-7 could pass. It fails C-4 (a whole-session cap does not measure one call and carries no command line), C-6 (a legitimate full battery or long session runs near the measured 1,187,336 ms, so a cap near it misfires and a cap far above it does not bound a call), and C-8 (a runtime plugin is a new dependency, is not committed configuration, and must be distributed and versioned).
- **Driver fit:** Serves 1 and 2; fails 4, 5, 6, 7 and 10.
- **Pros:** A plugin could observe tool events directly and contain more than the permission surface.
- **Cons:** New dependency, new failure mode, a plugin's own contract to maintain, and a cap that cannot distinguish a slow legitimate run from a stuck call.
- **Why rejected:** It violates the least-mechanism and dependency constraints, and its bound is the wrong unit.

### Alternative 3: The Committed Rule List and a Whole-Session Cap

- **Eligibility:** Not eligible (fails C-4 and C-6).
- **Summary:** Keep the committed containment, and bound the run with a whole-session cap instead of a per-call read.
- **Constraint compliance:** C-1, C-2, C-3, C-5, C-7 and C-8 pass. It fails C-4 and C-6 for the reasons above.
- **Driver fit:** Serves 1, 2 and 4; fails 5 and 6.
- **Pros:** No store read; the delivered whole-session bound already exists as an optional composition member.
- **Cons:** The cap ends a legitimate long session and cannot say which call or command caused it; a cap high enough not to misfire does not bound a stuck call in useful time.
- **Why rejected:** The ticket asks for a call bound carrying the command line, and the delivered cap cannot produce one.

### Alternative 4: The Committed Rule List and a Process-Tree Bound

- **Eligibility:** Not eligible (fails C-4).
- **Summary:** Keep the committed containment, and end the lane when the lane's process tree has run past the bound.
- **Constraint compliance:** C-1, C-2, C-3, C-5, C-6, C-7 and C-8 pass. It fails C-4: the process tree's age is not a tool call's age, and the kernel's view carries no tool identity or command line.
- **Driver fit:** Serves 1, 2, 4 and 9; fails 5, 6 and 8.
- **Pros:** No store read and no new harness fact; works on any adapter with a process tree.
- **Cons:** A legitimate slow command is ended while a stuck quick call is not; the evidence cannot name what ran; the bound would fire on the product's own long-lived processes if the tree is not scoped exactly.
- **Why rejected:** Wrong unit and wrong evidence. A call bound that cannot name the call does not serve the ticket.

### Alternative 5: Per-Seat Deny Duplication and a Store-Read Bound

- **Eligibility:** Not eligible (fails C-1 and C-3).
- **Summary:** State the external deny inside each agent definition's own list instead of a global rule, keep the store-read bound, and claim the boundary for every seat.
- **Constraint compliance:** C-2, C-4, C-5, C-6, C-7 and C-8 pass. It fails C-1: only eight definitions have a list, so seats without one (including `pm`, `coder`, `ceo` and the other list-less seats) inherit the open base policy. It fails C-3: the claim "every seat" would be false.
- **Driver fit:** Serves 5 and 6; fails 1, 2 and 3.
- **Pros:** A seat's deny sits beside its own allows, so a reader sees the whole policy for that seat.
- **Cons:** Sixteen seats are uncontained; every new seat is uncontained until someone remembers; eight copies of the same rule drift; the claim still cannot be universal without the global rule.
- **Why rejected:** It is the false version of the boundary. The global rule is the only place where "every seat" is true.

### Alternative 6: Selected, the Committed Rule List, the Store-Read Bound and the Truthful Scoped Claim

- **Eligibility:** Eligible (passes C-1 to C-8).
- **Summary:** A top-level ordered `permissions` list in the committed configuration denies `external_directory *` first and allows the default state root; a global `read` allow keeps the state root readable; a global `edit` deny is authored but stated truthfully as overridden by four seats' own `edit *` allow; the state root's other resolutions are a disclosed limitation with a named remedy; the shell class is declared best effort with its residual and a later allowlist as mitigation; and `lane.tool-call-bound` reads the persisted running part through `session-introspection`, terminates through the capability-gated terminate and classifies `timed-out`/`max-restarts` with the bounded command line.
- **Constraint compliance:** C-1 by the global `external_directory` deny preceding every tool rule with no later external rule in any seat (the `glob`/`grep` arm confirmed by the manual check); C-2 by the worktree, `tmp` and default state root staying allowed; C-3 by D2's resolution-aware claims and D3's residual; C-4 by the part-level age and command line; C-5 by the delivered timeout arm; C-6 by the default above 2x and the `0` disable; C-7 by the disclosed unanswered read; C-8 by the committed carrier, no dependency and the unchanged Claude adapter.
- **Driver fit:** Best on all ten.
- **Pros:** One boundary for every seat; no per-lane artifact; the refusal names the directory; the state root is readable; the bound measures and names the call; no taxonomy growth; reversible by configuration; offline-provable.
- **Cons:** The state root is only allowed at its default resolution; four seats can still edit it through their tools; the shell class is best effort; the search-path ordering and the 2.2 part shape are assumptions until checked; the default can end a call on a host slower than roughly 2.3 times the reference unless the key is raised.
- **Why chosen:** It is the only alternative that satisfies every constraint while keeping the carrier the lane already loads and the classification the product already owns.

## Decision

- **Decision:** Adopt **ALT-6**. The containment is a top-level ordered `permissions` list in the committed `.opencode/opencode.jsonc`; the bound is `lane.tool-call-bound` evaluated by the dispatch liveness watch from a bounded read of the session's persisted running part.
- **Rationale (tied to drivers):** The boundary is stated once where every seat inherits it (driver 2) and precedes every tool rule (driver 1). The claim is scoped to what the rules do (driver 3), including the state-root resolutions and the shell class. The carrier is the configuration the lane already loads (driver 4), the bound measures the call and carries its command line (driver 5), the classification is the delivered one (driver 6), and the read is injected and offline-provable (driver 7). The refusal and the terminal evidence name what happened (driver 8), and the change is reversible configuration with no new platform dependency (drivers 9 and 10).
- **What the human decider accepts at the pull-request review:** (1) the committed top-level rule list as the containment carrier and its ordering; (2) the default-root-only state allow and the accepted, disclosed limitation for an override or prior-identity root, with the remedy; (3) the truthful edit contract (external denied for every seat; the state-root edit deny overridden for four seats) and the decision not to duplicate the deny per seat; (4) the shell class as a declared best-effort residual with a later allowlist as mitigation; (5) `lane.tool-call-bound`, its default, its store-read source, its classification and its opencode-only scope, with the 2.2 part shape and the glob/grep search ordering marked assumptions; and (6) the boundary of this record: network egress, a generated sandbox, a Claude Code bound and a shell allowlist are not decided here.

### D1: The carrier and the boundary, stated exactly

The containment is a top-level `permissions` array in the committed `.opencode/opencode.jsonc`, which the lane loads from its worktree. It is ordered so that the external boundary precedes every tool rule and the state root is then re-allowed:

1. `{action: "external_directory", resource: "*", effect: "deny"}`
2. `{action: "external_directory", resource: "~/.jaiship-state/*", effect: "allow"}` and the same for `"~/.jaiship-state/**"`
3. `{action: "read", resource: "~/.jaiship-state/*", effect: "allow"}` and the same for `"~/.jaiship-state/**"`
4. `{action: "edit", resource: "~/.jaiship-state/*", effect: "deny"}` and the same for `"~/.jaiship-state/**"`

The lane's Location is its worktree; the lane's `tmp` is inside it and needs no rule. The base policy is loaded first, the committed global rules next, and agent rules last (`https://opencode.ai/docs/permissions`, "Matching" and "Agents"). The boundary survives every seat because no agent list declares an `external_directory` action, no agent list declares a `list` action, and none declares a bare `action: "*"` allow; a seat that later declares any of them is a reopen condition (revisit trigger 10). A denial names the canonical external directory boundary (`<dir>/*`). A saved approval cannot reopen a configured deny (the same page, "Approvals").

What the boundary denies: a `read`, `glob`, `grep`, `list` or `edit` whose path is outside the Location and its worktree, and an external path used by `write` or `patch` (the delivered tools of those names are covered by the `edit` action). The `list` action is part of the class because a directory listing of an external directory is the ticket's search class; it is checked against `external_directory` before its own rule, and no agent-level `permissions` list declares a `list` action, so the base policy's allow is reached only after the external check. What it does not deny: an in-worktree path, the lane's `tmp`, the default state root, or the shell class in general (D3).

### D2: The state-root policy and the truthful edit contract

**What is allowed.** The static rule allows the default host root `~/.jaiship-state/**`, which covers the host-wide documents and the clone state root `<host root>/projects/<clone identity>`. The state root is readable by every seat, so a seat that must inspect the store under operator direction can read it; the product's ordinary reads and writes go through its CLI.

**What is not allowed, and why that is declared.** The state layer can resolve the host root as an absolute `<PREFIX>_STATE_DIR` override, or as the prior identity's default root (a sibling of `~/.jaiship-state`), or as the current default (first use). Only the last is inside the static allow. A lane whose product state root resolves to an override or to the prior root therefore has its own declared state denied to its tools: the external-directory deny refuses the path, and the operator sees a denial naming that root. This is an **accepted, disclosed limitation**, not an oversight. The remedies are the operator's: migrate the prior root to the default (the delivered `install migrate` moves it byte-preservingly, `doc/spec/features/feature-state-layer.md`), or run the lane without the override, or extend the committed block to the resolved root in a later change. Extending the block is a widening of the boundary and is deliberately **not** done here: an override-aware mechanism would have to read the resolved root at rule-authoring time, which committed configuration cannot do, and a generated per-lane document is the vector ALT-1 rejects. The limitation is a revisit trigger (3).

**The edit contract, stated as it is.** A global `edit` deny for the state root is authored, and it holds for a seat whose own list has no `edit` rule. It does **not** hold for the four seats that declare `{action: edit, resource: "*", effect: allow}` (`readiness-reviewer`, `review-feedback-applier`, `reviewer`, `toolsmith`), because agent rules are appended last and the last match wins. The truthful contract is:

- **External reads, searches and edits are denied for every seat**, because `external_directory` is checked before the tool rule and no agent list declares an `external_directory` allow.
- **The state root is readable for every seat**, because the global `read` allow is the last matching rule for it unless a seat denies reads (none does).
- **The state root is editable by the four seats that allow `edit *`**, and denied to the rest through the global rule. What matters for the store is that the product is its writer through the CLI; the tool-surface edit is a store-integrity risk bounded by the store's own fence and single-writer rules, not by this record.
- **The product's write path is outside this boundary.** The CLI's process writes are not evaluated by the harness permission surface; the `edit` deny is a tool-surface rule, not a store-ownership rule.

This record does **not** duplicate the deny into the four lists (ALT-5's rejected half, and the rejected per-seat duplication). Duplicating it would make the claim universal at the price of eight copies of a boundary that drifts and that still cannot cover a future seat. A hard state-root edit deny for every seat is a later decision (revisit trigger 4), weighed against the store's fence and the cost of a second rule set.

### D3: Shell coverage and the declared residual

The shell class is covered **where the scanner infers an external directory**: a command's external working directory and the directories its scanner infers are checked against `external_directory` before the `shell` rules (`https://opencode.ai/docs/permissions`, "Directories" and "Scanner"). A command that names an external path and is analyzable is denied.

An **unanalyzable command** (malformed syntax, `eval`-style dynamic evaluation) is **refused, not a residual**: the page states that such a command needs approval for the whole command as one `shell` resource **and** for `external_directory *`, that only a rule allowing every directory or the user can grant the second approval, and that a configured `external_directory *` deny refuses it; the approval the command needs cannot be granted against the deny, and saved approvals never override a deny. So the committed rule refuses the unanalyzable path rather than opening it. The contract's goal, AC-01, DEC-01, PROOF-01 and RSK-02, and TC-01's header, still call the unanalyzable case a "declared residual" in places; that wording is stale, and this record records one statement for every reader: the unanalyzable command is refused, and the declared residual is the narrower class below (a shell command whose external path the scanner does not infer, or a nested interpreter the scanner does not descend). The record states this corrected result because the readiness gate's finding 1 asked for the class to be declared or closed.

The **residual** is narrower and stays declared:

- **Best-effort inference, the declared residual.** The residual is not the unanalyzable command, which is refused above; it is a shell command whose external path the scanner does not infer, or a nested interpreter the scanner does not descend. The scanner's directory inference is not a guarantee, so such a command can reach the host. The harness page says as much: "directory inference from command text is best effort, so prefer a narrow shell allowlist".
- **Host authority.** Every permitted shell command still runs with the host user's filesystem, process and network authority. Network egress is outside this record (`webfetch` and `websearch` keep the base policy, the contract's NG-01).
- **Mitigation.** A narrow `shell` allowlist is the page's own recommendation and this record's named later mitigation; it is a new decision, not a change-local rule, and the manual reference-host check covers the observed search class. The change's RSK-02 and the ticket's incident class are stated against this residual, not against a claim that the shell class is contained.

### D4: The tool-call bound, stated exactly

**Key and default.** `lane.tool-call-bound` is a `lane` policy key in milliseconds, declared beside `lane.ci-wait` and `lane.resume-start-bound`: a non-negative integer, shipped default 2,700,000, an absent key resolving to the default, and `0` disabling the bound. The default is 2.27 times the measured 1,187,336 ms full battery, above the contract's 2x headroom requirement. A repository raises the key for a legitimate call that is longer, or sets `0`; the key is per repository, so a slower host is an operator adjustment, not a fork.

**Where and how it is evaluated.** The dispatch liveness watch evaluates the bound at its existing `lane.liveness-interval` cadence. It reads the session's persisted running tool part through the **existing** `session-introspection` capability and the delivered transcript read seam, one bounded, read-only, `PRAGMA query_only` read, because the noninteractive JSONL stream reports `tool_use` only at completion (`packages/adapters/src/harness/opencode.ts:313-317`). The read answers `{ok: true, value: {tool, startedAt, commandLine} | null}` or `{ok: false, reason}`, where `null` is no running call and `ok: false` leaves the bound absent (the contract's API-4; TC-02). The age is `now - startedAt`, anchored at the persisted part's `time_created` in the current generation. The read is a new projection of an existing capability, not a new capability, operation or provider surface (C-5).

**What happens on an over-bound call.** The run is ended through the delivered, capability-gated terminate with the delivered `coordinator.kill-grace`; the terminal attempt is classified `timed-out` with the `max-restarts` token, consumes no restart ordinal, and carries the bounded command line (the bash `input.command`, otherwise a rendered tool plus its input) in the additive `detail.commandLine` and in the human summary, both bounded to `DISPATCH_MAX_LAST_MESSAGE_CHARS`. No delivery-result token, error identity, exit code or comparison class is added. The operator re-dispatches after fixing the cause.

**What happens when the store cannot answer.** The bound is absent for that evaluation, never synthesized, and the absence is disclosed as an attempt evidence reference in the `tool-call-bound:` family (for example `tool-call-bound:unreadable`). A store that cannot answer does not become a fabricated call, an allowed call or a silent pass.

**Scope and generation.** The bound applies to **opencode only**: it is the adapter that declares both `session-introspection` and `terminate`; Claude Code declares both as gaps (`packages/adapters/src/harness/claude.ts:29-48`), so it composes no bound and keeps its delivered one-shot timeout (the contract's NG-03). The bound targets installed **2.3.2**, inside the supported window of 2.3 plus 2.2; the running-part shape is **assumed** from the observed 2.3.2 store DDL and confirmed by the scheduled manual reference-host read, so it is not verified behaviour on any generation until that read records it, and 2.3.2 is the minimum claimed generation rather than a verified one. On 2.2's legacy store (`part` without `type` or `call_id`), the running-part shape is **unverified** and stays an assumption; a 2.2 store that cannot answer discloses `tool-call-bound:<reason>` with the bound absent. A store outside the supported window is outside the delivered version contract, and the bound is not claimed there.

### D5: Outside this record

Network egress (`webfetch`, `websearch`) keeps the base policy and is a separate owner decision (the contract's NG-01; the readiness gate's OQ-01 default). No generated per-lane sandbox document and no wider harness sandbox is designed here (NG-02). The Claude Code adapter gains no bound (NG-03). No shell allowlist is added. No override-aware state-root mechanism is built. None of these is a gap this record leaves silently: each is a named boundary with its own owner or its own later decision.

### D6: Reversibility and blast radius

The block is committed configuration: it is reversed by a later change that edits the file, with no data migration, no persistent state and no external artefact to unwind. The bound is a configuration key with a default and a disable; removing the key's evaluation is a code change, and setting `0` disables it at runtime. The blast radius is **team**: the block governs every checkout of this repository that loads the committed configuration, every lane and every seat, including future lanes; the bound's default reaches adopters of the product through the released configuration catalog and changes dispatch behaviour for them, which is declared here and is not reversible for an adopter without a release. No customer data, no store content and no credential are moved or rewritten by either mechanism.

### Constraint Compliance Attestation

The chosen alternative satisfies all constraints C-1 to C-8, with the following honest qualification:

- **C-1** is met on the read, edit and shell-working-directory arms by the documented ordering and the committed rules, and on the `glob`/`grep` search arm by the committed rules **as the acceptance fixture models them**; the harness page does not document that arm, so the manual reference-host check (PROOF-03) is its confirming test. If that check cannot refuse an external search, C-1 is not met for the incident's own class, the change is not eligible, and this record is not accepted.
- **C-3** is met by scoping every claim: the record states the four seats' `edit *` override, the state-root resolutions, and the shell residual. It does not claim a universal edit deny or universal shell containment.
- **C-4** is met on opencode 2.3.2; the 2.2 part shape is an assumption, and its failure leaves the bound absent and disclosed, not fabricated (C-7 holds).
- No constraint is marked `negotiable: yes`, and the chosen alternative is not knowingly violating any. There is therefore no accepted-risk exception; the limitations are disclosed scope, not waived gates, and the load-bearing assumption has a required confirming check rather than a waiver.

## Trade-offs & Consequences

### Positive Outcomes

- One committed boundary covers every seat, every future lane and every checkout that loads the configuration, at no per-lane cost and with no drift surface.
- The incident class is refused with the directory named, and the lane continues.
- The lane's ordinary work is untouched: the worktree, its `tmp` and the default state root stay usable.
- The bound measures the call the operator cares about and names it in the evidence; the classification and the token are the ones already delivered.
- The read is one bounded, read-only projection of an existing capability; no new capability, token, error identity or exit code is introduced.
- The whole decision is reversible by configuration, with no migration and no persistent state.

### Negative Outcomes

- The state root is allowed only at its default resolution; a lane run with an override or on the prior identity's root has that root denied to its tools until the block is extended or the root migrated.
- The state-root edit deny is not universal: four seats can edit the state root through their tools. The record states this rather than papering over it; the store's fence and single-writer rules remain the integrity control.
- The shell class is best effort, and a command whose external path is not inferred can still reach the host; the class is a declared residual, not a controlled class.
- The `glob`/`grep` search ordering is not documented on the harness page and rests on the manual check until proven; a failure there reopens the decision.
- The running-part shape is assumed from the observed 2.3.2 store DDL and unproven until the scheduled manual read records it; the 2.2 shape is a further assumption, so the bound is not verified on any generation until the read answers.
- The default bound can end a legitimate call on a host slower than roughly 2.3 times the reference; the operator must raise the key or disable it.
- The bound adds one store read per liveness tick on the opencode path; it is bounded and read-only, but it is not free.

### Unresolved Questions

- [ ] Should the four seats whose own list allows `edit *` gain a later state-root edit deny, making the edit claim universal? The cost is a duplicate rule set that can drift; the alternative is the store's own fence. (owner: the decider, at a later decision; revisit trigger 4)
- [ ] Is the `external_directory` check really applied to a `glob`/`grep` search path on 2.3.2? The page does not say so; the manual reference-host check is the only confirmation, and its result must be recorded on the pull request. (owner: the coder and reviewer of GH-427)
- [ ] Does 2.2 persist a running part the read can identify, and if not, is the bound simply absent there and disclosed? The window supports 2.2; the read's disclosure is delivered, but no 2.2 observation exists. (owner: a later change when a 2.2 host is available; revisit trigger 6)
- [ ] Does the shell scanner's inference miss a class the incident actually exercised? The manual check covers a home-directory search; a broader observation set is future evidence. (owner: operators; revisit trigger 5)
- [ ] Should network egress be brought inside the containment? It is explicitly outside this record and remains the base policy. (owner: the decider; revisit trigger 1)

## Implementation Plan

1. **The committed block (PH-01).** Add the lockstep changeset first, then the ordered `permissions` array to `.opencode/opencode.jsonc`, making TC-01 green. The block is the exact shape in D1; the acceptance test is read-only to the coder.
2. **The bound (PH-03).** Declare `lane.tool-call-bound` with the 2,700,000 ms default and the `0` rule; add the pure over-bound decision; extend the transcript read seam with the bounded running-part projection; evaluate the bound in the liveness watch; terminate through the capability-gated terminate; carry the bounded command line in `detail.commandLine` and the summary; disclose an unanswered read in the `tool-call-bound:` family. TC-02 and TC-04 close here.
3. **The pages (PH-04).** State the block and its boundary on the harness-adapters page, the over-bound terminal arm on the dispatch-engine page, the state locations on the state-layer page, the key and its default/consumer on the config-layer page, and the operator remedy on the operator note; keep every `ados_distribution` marker current; run the one full `ts-aggregate` once TC-01 and TC-02 are green.
4. **The manual check (PROOF-03).** Run a lane session in a scratch worktree at the change branch tip, attempt a home-directory search, capture the refusal naming the directory, confirm the lane continues, and record the observation and the search mechanism (tool `grep`/`glob` or shell `find`/`grep`) on the pull request; this is the confirming evidence for the search arm and for the shell residual's observed class.
5. **The record.** This record and its index row land as `Proposed`; the owner accepts at the GH-427 pull-request review, and the status moves there rather than in a delivery commit.

## Verification Criteria

- **Metric: external denial, the tool arm.** TC-01 is green: an external read, glob, grep and edit each resolve `deny` with the directory named; a worktree read/glob/grep and a state-root read resolve `allow`. Window: at PH-01 and in the full aggregate.
- **Metric: external denial, the live arm.** The manual reference-host check refuses a home-directory search with the directory named and the lane continues; the observation names the search mechanism. Window: before the GH-427 merge; recorded on the pull request.
- **Metric: no seat can reopen the boundary.** A read of the eight agent lists shows no `external_directory` action and no bare `action: "*"` allow; the review records it. Window: at PH-01 review; re-checked when a seat is added.
- **Metric: the bound fires only on an over-bound call.** TC-02 is green: an over-bound call ends `timed-out`/`max-restarts` with the command line, exactly one terminate and no restart ordinal; an under-bound call and a long session with no running call continue. Window: PH-03 and the full aggregate.
- **Metric: the default does not end ordinary gates.** TC-04 shows the default at least 2x the measured 1,187,336 ms and `0` disabled; over the first ten lanes after merge, the bound fires zero times on an ordinary gate run, and a firing is investigated and the key raised or the default re-decided if it recurs. Window: the first ten lanes after the GH-427 merge.
- **Metric: an unreadable store is disclosed, never fabricated.** TC-02's unanswered-read case leaves no terminate and records `tool-call-bound:<reason>`; the manual check records the live store's answer. Window: PH-03 and the manual check.
- **Metric: a post-merge lane carries the block.** A lane started from `main-tools` after the merge loads the committed block and its first external attempt is refused. Window: the first lane after merge; the record's first retrospective.

## Confidence Rating

**Medium-High.** The base-policy, ordering, agent-append and external-directory facts are documented on the harness page and re-read in the committed configuration and the eight agent lists, so the carrier and the per-seat survival are high confidence. The state-root resolutions are read in `state-scope.ts` and the two current-truth pages, so the limitation and its remedy are high confidence. The bound's source fact (the persisted part) is read in the fixture and the adapter, and its stream limitation is read in the code; the 2.3.2 shape is high confidence, the 2.2 shape is low-to-medium. The weakest points are explicitly marked: the `glob`/`grep` search-path ordering (the page is silent, the fixture asserts it, the manual check confirms it) and the scanner's best-effort inference (documented as best effort). The bound's default is arithmetic over a measured run, not a guarantee for every host. AI-generated confidence is not evidence; the manual check and the delivered tests are.

## References

- [Permissions](https://opencode.ai/docs/permissions) and [Config](https://opencode.ai/docs/config), the harness's permission surface, read 2026-12-06: the ordered last-match rules, the base policy, the agent-append rule, the external-directory ordering for read/edit and for the shell working directory and inferred directories, the scanner's best-effort warning and its unanalyzable-command approval, and the deny-over-approval rule.
- [GH-427 change contract](../changes/2026-12/2026-12-06--GH-427--lane-containment-and-tool-call-bound/chg-GH-427-contract.yaml) revision 10: DEC-01 to DEC-04, AC-01 to AC-05, PROOF-01 to PROOF-05, TC-01 to TC-04, API-01 to API-05, RSK-01 to RSK-06, OQ-01 to OQ-03, and the containment-mechanism, tool-call-bound-mechanism and seat-state-locations notes.
- [GH-427 readiness review iteration 1](../changes/2026-12/2026-12-06--GH-427--lane-containment-and-tool-call-bound/readiness-review/readiness-iter-1.md): finding 10 (the record), finding 1 (the shell class), finding 2 (the state-root resolutions), finding 7 (the per-seat edit allow), finding 11 (the under-anchored permission semantics), finding 13 (the generation), finding 15 (the seat count).
- `tests/checks/harness-lane-containment.test.ts` (TC-01) and `tests/behaviour/dispatch-tool-call-bound.test.ts` (TC-02): the authored-red acceptance seams.
- `tests/fixtures/harness/opencode-store/current-generation.ts` and `legacy-generation.ts`: the observed part shapes.
- `packages/core/src/app/state-scope.ts`, `packages/core/src/branding/index.ts`, `packages/cli/src/production.ts`: the host-root resolution and the prior identity.
- `packages/core/src/contracts/harness.ts`, `packages/adapters/src/harness/opencode.ts`, `packages/adapters/src/harness/opencode-transcript.ts`, `packages/adapters/src/harness/claude.ts`, `packages/adapters/src/harness/sqlite-loader.ts`, `packages/core/src/app/dispatch.ts`: the capabilities, the stream and store read, the terminate, and the liveness watch.
- [Harness Adapters](../spec/features/feature-harness-adapters.md), [Dispatch Engine](../spec/features/feature-dispatch-engine.md), [State Layer](../spec/features/feature-state-layer.md), [Projects](../spec/features/feature-projects.md), [Config Layer](../spec/features/feature-config-layer.md): the current-truth pages this decision's documentation phase reconciles.
- [TDR-0051](TDR-0051-harness-terminate-operation.md), [TDR-0052](TDR-0052-in-process-bounded-restart-loop.md), [TDR-0058](TDR-0058-dispatch-session-output-artifacts-and-transcript-read-seam.md), [TDR-0040](TDR-0040-harness-seat-spawn-cardinality-and-seat-resolution.md), [TDR-0082](TDR-0082-seat-model-binding-amends-tdr-0040-c-2.md), [TDR-0022](TDR-0022-multi-repository-workstation-state-scope.md), [ADR-0008](ADR-0008-harness-adapter-contract.md): the delivered contracts this decision consumes.
