---
change:
  ref: GH-435
  type: feat
  status: Proposed
  slug: one-contract-lint-and-preflight
  title: "One contract: the command family, the lint and the preflight (structured change artifacts, T2)"
  owners: [Juliusz Ćwiąkalski]
  service: delivery-os
  milestone: "M6: Efficient change delivery"
  labels: [structured-change-artifacts, contract, lint, preflight, command-policy, identifier-allocation, migration, M6]
  version_impact: minor
  audience: internal
  security_impact: high
  risk_level: high
  dependencies:
    internal:
      - "Structured change artifacts design pack (decisions 40, 44, 45, 46, 49, 51, 52, 55, 56, 59, 66, 74, 75, 76; Q53 to Q55, Q58, Q60, Q61, Q63, Q64, Q69 to Q72 as answered)"
      - "Delivered identifier register and lint (T0, #441): the VFACT/RFIND rows, the grammar, R12 and the empty `scan.contracts` seam this change populates"
      - "Delivered typed change-folder write transaction (T1, #434): lock, expected revision, state generation, idempotency, canonical emission, stage-only-written, commit primitive"
      - "Delivered capsule envelope `delivery.capsule.event.v2` with the `contract` writer, `change.classified`'s two declared producers and `contract.written`"
      - "Delivered typed open-items store, blockers/decisions change arm and `state repair`"
      - "Delivered `lint <ref>` whole-change gate, the pm-notes lint and phase transitions, and the delivered `phase` family"
      - "Delivered agent roster, seat-binding invariant and generated Claude plugin"
      - "Delivered `delivery.plan.v1` scheduler fields (`leases`, `weightClass`, `doneArtifacts`)"
      - "Delivered result contract and error table with the `change` domain kind"
      - "Delivered CLI entrypoint, MCP mirror, help-guide coverage gate and prompt-required inventory"
      - "#418 (agent and command definitions move to the harness's current file format) as delivered, so this change edits definitions already in the V2 format"
      - "#445 (restore a green main-tools base after #412 and normalise the merge landing subject) as delivered, so this change's base is green and its branch commits follow the normalised subject"
    external: []
---

# CHANGE SPECIFICATION

> **PURPOSE**: Replace a change's specification, test plan and plan with one tool-written contract of seven typed sections, one author and one command family, catching the mechanical half of readiness failures through a lint and a preflight before any reader sees the change.

## 1. SUMMARY

This change delivers T2 of the structured change artifacts: one contract per change, `chg-<ref>-contract.yaml` under `change.contract.v1`, holding the goal, criteria, verified facts, decisions, proofs, work and flags in seven typed sections, written only through the new `contract` command family. It adds `lint change <ref>` over the one file with an ordered step list and a closed error-code table, and `preflight <ref>`, which runs before any reader and again at admission to delivery and checks that every cited path, anchor, version, command and gate exists and that every criterion has an obligation. Contract writes run under T1's write transaction; identifiers are allocated by the tool against the T0 register; the command policy governs every cited command. The contract author is installed, the specification writer and the plan-writer retire, and the test-plan-writer becomes the acceptance author. A compatibility reader lets a change already in flight on the earlier files finish, and a migration refuses to drop content.

## 2. CONTEXT

### 2.1 Current State Snapshot

- **A change's artifacts are three long documents written by three agents.** The lifecycle writes a specification (`chg-<ref>-spec.md`, `@spec-writer`), a test plan (`chg-<ref>-test-plan.md`, `@test-plan-writer`) and a delivery plan (`chg-<ref>-plan.yaml`, `@plan-writer`), in sequence. The three restate each other and drift; the delivery study found the test plan and the plan to be the largest part of the artifact mass, while the material catches came from readers disagreeing with the author, not from the documents as documents.
- **The mechanical half of readiness is caught late.** The delivered `lint <ref>` (#113) is a whole-change, phase-11 gate; nothing before a reader checks that a cited path, anchor, version, command or gate exists, that a cited command is allowed, or that every criterion has an obligation. A reader is therefore the first to find a broken citation, and every such round costs a full reader session.
- **No contract family exists.** There is no `contract set`, `contract add`, `contract revise`, `contract classify`, `contract show`, `contract ids` or `contract conflicts`, and no `preflight` command. The `lint` family exists but has no `change` target.
- **No machine-readable contract schema exists in the product tree.** The design pack holds `schemas/contract.schema.json`, `schemas/contract.yaml`, `schemas/open-items.yaml` and `schemas/handover.yaml`; the product ships no schema and no CI example validation.
- **The prompt-required command set is 34 families with `sync` last.** `PROMPT_REQUIRED_COMMANDS` in `packages/cli/src/help/prompt-required-commands.ts` ends with `state` (32nd), `decisions` (33rd) and `sync` (34th); the count, the tail and the byte-compared alias baseline are pinned by named tests under `tests/` (for example `tests/checks/provider-alias-baseline.test.ts`, `tests/structure/provider-mounting.test.ts`, `tests/structure/install-conformance.test.ts`). The help gate maps each new M6 family to `M6_PAGE_ROOT` in `scripts/checks/help-guide-coverage.ts`, and the inventory lives in `tests/fixtures/help-guide/coverage.json`.
- **No `.gitattributes` exists anywhere in the tree.** A tool-written YAML file therefore appears in a pull-request diff in full; nothing marks it `-diff` or `linguist-generated`.
- **The agent roster and the seat table carry the three sequential writers.** `.opencode/agents/` ships `spec-writer.md`, `plan-writer.md` and `test-plan-writer.md`; `.opencode/README.md` and `AGENTS.md` list them as active; the prompt-conformance fixture inventory under `tests/fixtures/prompt-inventory/` names their lifecycle duties; and the generated `.ados-claude/` plugin mirrors them. `.jaiship/config.yaml` declares two provider profiles (`delivery`, `paid`) with exactly 25 per-agent seats each, including `spec-writer`, `plan-writer` and `test-plan-writer`; the seat count is pinned by `tests/structure/provider-policy-adoption-reference.test.ts` (`Object.keys(profile.seats)` length 25) and the roster by the agent-permissions, seat-binding-golden, dispatch-status-seats, seat-binding-set, harness-seat-binding-invariant, ci-checks and prompt-conformance pins named in §17.9. `.opencode/opencode.jsonc` binds each roster agent to a variable, never a model literal.
- **The identifier register accounts for every live prefix and has the contract seam.** `id-prefix-register.v1` carries the change-local rows including `VFACT` and `RFIND` and an empty `scan.contracts` entry that T2 populates; `scripts/checks/id-prefix/register-loader.ts` is the single loader and parse.
- **The write transaction is delivered.** The typed change-folder write runs resolve, per-change lock, idempotency receipt, committed-blob comparison, expected revision, expected state generation, role check, whole-file validation, canonical emission through a same-directory temporary and rename, the optional state event, stage-only-the-written-file, the delivered `commit` primitive and a report (GH-434). It exposes the `change` domain kind and its nine delivered rows.
- **The capsule is v2.** `delivery.capsule.event.v2` carries thirteen kinds and five writers; `contract` is the writer for `change.classified` and `contract.written`; `change.classified` has exactly two declared producers, the T1 owner-signature path and the T2 contract classification command. The contract writers are declared but not yet exercised.
- **The delivered plan schema has no `executor` field and no contract.** `delivery.plan.v1` carries phases, scope, leases, `weightClass`, `doneArtifacts`, interactions and tier; it has no optional executor and no typed criteria, proofs or flags.

### 2.2 Pain Points / Gaps

- **Three documents restate and drift.** One change spent its last readiness rounds on version-number churn among its own files; a fact is written twice and then disagrees with itself.
- **The artifact mass is the change.** The specification, test plan and plan together are most of what a change writes, and the material catches did not come from them as documents.
- **Mechanical readiness failures are a reader's first job.** A missing path, a missing anchor, a version that does not exist, a command outside the allowlist, an unpinned criterion and a changed literal that was never searched are found by a person or a reader, after the fact.
- **Nothing allocates identifiers.** Change-local identifiers are hand-minted, so a duplicate, a reused number or an off-grammar token reaches the lint; `VFACT-` and `RFIND-` have register rows but no allocator.
- **No command policy exists for cited commands.** A contract or a fact may cite any argument vector; nothing confines the working directory, strips credentials, denies egress, caps the payload or records the origin.
- **A tool-written file is fully visible in review.** With no `.gitattributes`, a generated contract is reviewed as prose rather than rendered through `contract show`.
- **Retiring two writers is an inventory change.** The agent files, the two prompt surfaces, the seat table, the roster pins, the prompt-conformance fixtures and the generated plugin all name the three sequential writers, so the retirement is a cross-cutting change with no partial state.

## 3. PROBLEM STATEMENT

Because a change's artifacts are three long, sequentially authored documents and no typed contract, lint or preflight precedes a reader, the mechanical half of readiness failure is found late by a reader, artifact drift and volume consume the delivery, and a change-local identifier is hand-minted; because no command policy exists for a cited command, an unconfined, credential-bearing, network-capable command can be run by the tool; and because the writers, the seat table and the generated surfaces name the sequential writers, one author cannot replace them without a coordinated inventory change and a compatibility path for changes in flight.

## 4. GOALS

- **G-1**: A change has one contract, `chg-<ref>-contract.yaml` under `change.contract.v1`, with seven typed sections, a machine-readable schema, a compact stored form and re-emitted examples validated in CI.
- **G-2**: The contract is written only through the `contract` family: `set` (form when given no file), `add` (`--from-file` takes one item or a list), `revise`, `classify`, `show` and `ids`; no command is interactive, and every write prints the state and the next allowed command.
- **G-3**: The tool allocates every change-local identifier against the T0 register: a creation carries no durable identifier and returns one mapping after the whole write validates atomically; an update names an existing identifier and is never renumbered; a change-local number has two digits; a step is `PH-01-S02`.
- **G-4**: `lint change <ref>` runs the ordered steps and the closed error-code table over the one file, and a failure writes nothing.
- **G-5**: `preflight <ref>` runs before any reader and again at admission to delivery; it checks every cited path, anchor, version, command and gate, searches every changed literal, and requires every criterion to have an obligation; it exits 1 on a miss and writes nothing on a pass.
- **G-6**: The command policy governs every cited command: per-repository allowlist read from the merge base, no shell, working directory confined to the worktree, a minimal environment without credentials, egress denied by default, no raw API, a payload cap, ticket hints limited to known gates and existing test paths, an origin on every command, and every command with its origin and result shown to the reviewer.
- **G-7**: Every contract write runs under T1's write transaction; a write that does not validate changes nothing, and a refused write leaves no bytes.
- **G-8**: The contract author is the one author; the specification writer and the plan-writer retire; the test-plan-writer becomes the acceptance author; the roster, the two profile seat maps, the memory map, the prompt inventory, the help inventory and the generated plugin agree.
- **G-9**: A new version reads every shape the previous one wrote and writes only the contract; a change in flight on the earlier files can finish; a migration refuses to drop content and names what has no home; the compatibility reader goes only when no open change uses the earlier files.
- **G-10**: The lifecycle is untouched: the eleven phase names and the delivered `phase` family stay exactly as they are, and the contract write is the artifact that satisfies the specification, test-planning and delivery-planning states.

### 4.1 Success Metrics / KPIs

| Metric | Target |
|--------|--------|
| In-change mechanics for the artifact-line reduction: one contract file, one author, two retired writers, one schema-validated compact-form example set, no separate test plan or plan | Present in this change |
| Stored small-card example (`examples/small-GH-389`) lines in the compact form | Measured before (222) and after; the decision's target is about 100 lines |
| Stored large example (`examples/large-GH-416`) lines in the compact form | Measured before (515) and after; no target beyond the reduction |
| Contract identifiers preserved through a re-emitted example | 100% (0 renumbered, 0 dropped) |
| Artifact lines per change (post-merge pilot observation, not an in-change assertion) | At least half the study's medians: 461 → ≤ 230 for a light change and 3,470 → ≤ 1,735 for a full-lifecycle change |
| Tool-written share of artifact changes (post-merge pilot observation) | ≥ 95% |
| Contract files over the 256 KiB cap that are truncated | 0 (refused, never truncated) |
| Contract writes that land without passing every validation step | 0 |
| Refused writes that leave bytes or append an event | 0 |
| Creations that carry a durable identifier before the write validates | 0 |
| Retried writes with the same idempotency key that allocate a second identifier | 0 |
| Cited commands run outside the command policy | 0 |
| Cited paths, anchors, versions, commands or gates that preflight misses and a later gate finds | 0 |
| Criteria without an obligation that reach a reader | 0 |
| Prompt-required families with a reference page, `--help` and `--version` | 100% (36 families) |
| Seat maps with an incomplete roster | 0 (both profiles at 24 of 24) |
| Model literals in agent definitions | 0 |
| Open changes broken by the retirement of the earlier writers | 0 |
| New identifier-lint findings after the `scan.contracts` population | 0 |

The artifact-line target is a post-merge observation over the pilot, not an in-change assertion; the in-change mechanics that make it reachable are AC-G1-1 through AC-G1-4 and the compact-form reconstruction is AC-G1-13.

### 4.2 Non-Goals

- **NG-1**: Bundles, the PM brief and `context bundle` (T3, #436).
- **NG-2**: `state apply`, the `step` and `workflow` families, and the lifecycle-command rename (T3; Q60 and Q70).
- **NG-3**: Classification by surface and earned rounds (T4, #437).
- **NG-4**: Recorded runs, the evidence vault, mutation and obligation statuses (T5, #438).
- **NG-5**: `contextFor` (decision 56, Q64) and the second reviewer seat beyond `security`.
- **NG-6**: Any rename, supersession or removal of the delivered `phase` family or of the eleven lifecycle phase names; that supersession is T3's, with its decision record and the code change ODR-0003 C-6 requires.
- **NG-7**: `contract conflicts` (T6, #439) and the conflict verdict.
- **NG-8**: Any model call, provider call or network read by the contract writes, the lint or the preflight.
- **NG-9**: A second identifier parser or a catalog rule, width, scope value or exemption held as a constant.
- **NG-10**: Token figures, cost records or spend reporting; T1 owns those.
- **NG-11**: Removing a retired definition from an already-installed host. The installer copies by name and deletes nothing, and the uninstaller's name lists also follow the shipped inventory, so a host that already installed `spec-writer`, `plan-writer` and `test-plan-writer` will not remove them on uninstall either. The shipped inventory is authoritative, and the removal is proposed to the owner as a follow-up work item covering both the installer and the uninstaller, rather than created autonomously.
- **NG-12**: The durable finding record and its `review.finding` event (T4, #437). This change returns a deterministic mechanical `RFIND-` in the command envelope and writes no finding store.

## 5. FUNCTIONAL CAPABILITIES

| ID | Capability | Rationale |
|----|------------|-----------|
| F-1 | One contract artifact and its machine-readable schema, with the compact stored form and re-emitted examples validated in CI. | Makes the seven facts have one home, a shape a tool can refuse, and a stored card that matches the intent rather than the schema's repetition. |
| F-2 | The `contract` command family: `set`, `add`, `revise`, `classify`, `show`, `ids`. | Gives the one author typed writes and gives every role a typed read. |
| F-3 | Tool allocation of every change-local identifier against the register, with `VFACT-` and `RFIND-`, two digits and scoped steps. | Removes hand-minting and the duplicate/reuse class. |
| F-4 | `lint change <ref>` over the one file, ordered steps and closed codes. | Catches the mechanical half of readiness before a reader. |
| F-5 | `preflight <ref>` before any reader and again at admission. | Verifies the citations a lint cannot and searches changed literals. |
| F-6 | The command policy for every cited command. | Confines what the tool runs to an allowlisted, credential-free, egress-denied vector. |
| F-7 | Contract writes under T1's write transaction. | Makes a malformed, stale or replayed write unrepresentable. |
| F-8 | `contract show` rendering and the `.gitattributes` marking of tool-written files. | Review reads the contract, not the YAML. |
| F-9 | One author and the coordinated agent inventory: contract author installed, two writers retired, acceptance author rewritten, roster and seats moved. | The file without its author is unusable; the inventory must agree in one change. |
| F-10 | Migration and the compatibility reader. | A change in flight can finish; no content is dropped. |
| F-11 | The interim light-card rule until T4. | The PM may write a card only under a declared condition. |
| F-12 | Documentation registration and current-truth reconciliation. | A new current-truth page is indexed and registered in the same commit. |

### 5.1 Capability Details

- **F-1, the artifact and the schema.** A contract is one YAML file in the change folder under `change.contract.v1`. Its header is `schemaVersion`, `changeRef`, `revision`, `generatedBy`, `title`, `kind` (`fix`, `feature`, `refactor`, `behavior-change`, `docs`, `infra`) and a `milestone` governed by the delivered rule: required when the ticket carries one, the tracker milestone title verbatim, equal to the pm-notes `milestone` value, and the literal `none` only under the existing exemption when the ticket carries none. Its seven sections are `goal` (statement, `docs: none` or a list, scope in, interface items, non-goals), `criteria` (few, each `example`, `property` or `table` with vectors), `facts` (`VFACT-`, each with how it was checked: a path and an anchor, a command, or a version), `decisions` (`DEC-` taken, `OQ-` with a default), `proofs` (`PROOF-` per criterion, each naming its observable and predicate), `work` (`PH-` phases and `PH-01-S02` steps with paths and verify commands) and `flags` (the eight enumerated names, the removed proposals with reasons, `RSK-` statements). Free text lives only in at most three `notes`, each naming its reader (`readBy`) or `archived`. The machine schema is JSON Schema draft 2020-12, every object closed, covering `change.contract.v1` only, with the two stored contract examples validated in CI. The contract's byte cap is 256 KiB; the delivered open-items cap stays 128 KiB; the handover cap is T3's. **The compact stored form is a schema rule (decision 43), and the lint enforces it:** (1) a path is one line; a bare path means write with `edit: modify`, and `access: read`, `edit: add` or `edit: delete` is written only when it differs; (2) a step takes the paths of its phase unless it declares its own, so a one-step phase lists its paths once; (3) a command is defined once — in the repository configuration by name where it is a standard gate, and in the contract otherwise — and every other use cites it by name or identifier; (4) a verified fact and a decision are written as two lines each, with the fact's check and the decision's choice as one inline mapping on the second line. Compaction changes how a path, a command and a fact are written, never which identifier an item has: a re-emitted example keeps every `AC-`, `PROOF-`, `VFACT-`, `PH-`, `RSK-`, `DEC-`, `OQ-` and `TC-` identifier it carried (decision 66 item 6). The stored examples are re-emitted in the compact form by this change and are the examples CI validates; the small card moves from 222 lines toward the decision's measured target of about 100 lines, and the large example from 515 lines, with both before-and-after counts recorded as measured figures, not as a promise.
- **F-2, the command family.** `contract set <ref> [--from-file <file>] [--section <id>]` is the author's first write when it has a file, or a whole section; with no file it prints the form, which is the schema as a template with the tool's proposals and carries no identifier. `contract add <ref> --section <id> --from-file <one item or a list>` appends one item or a list; a creation carries no `--id`, and `--id` names an existing item and is an update. `contract revise <ref> --reason <text> [--finding RFIND-<nn>] --from-file <form>` writes a new revision, keeps identifiers, and marks an item that stops applying as superseded. `contract classify <ref> [--confirm <flags>] [--remove <flag> --reason <text>]` writes only the `flags` section; it is a projection of `change.classified` events and raises no content revision. The PM removes `contract`, `environment-bound`, `first-of-a-kind` and `thin-coverage` only with a `VFACT-`; `security`, `data`, `irreversible` and `protected-path` are removed only after the owner's answer to a gate. `contract show <ref> [--since-revision <n>]` renders the contract and what changed since a revision. `contract ids <ref>` prints every identifier with its kind, status, home and minting revision; it is a projection, never a file. Only the author may write `proofs`; another role is refused `change.role.forbidden`, and the refusal returns a deterministic mechanical `RFIND-` in the envelope, storing no finding. Every contract write carries `--role`; the writer-role enum gains `contract-author` and `acceptance-author` alongside the delivered `pm`, `owner` and `coder`; an undeclared role is `change.schema.invalid`, and a declared role without rights over the section is `change.role.forbidden`. Every write prints the state and the next allowed command; no command is interactive.
- **F-3, identifiers.** The tool allocates every change-local identifier. A creation carries no durable identifier: the tool allocates one in the same atomic write and returns the mapping. Where two new items of one form or batch must reference each other before either exists, the author writes one temporary alias valid only inside that write; the tool returns the alias-to-identifier mapping after the whole write validates, and a failed write returns no mapping. An update names an existing identifier and the tool never renumbers it; an unknown or stale identifier fails with the identifiers that exist and the next allowed command; a retry with the same idempotency key returns the same allocation. The prefix and the catalog row derive the kind. A change-local number is two digits; a step is `PH-01-S02`, cited in full, with parent and group as fields and no code parsing it. `VFACT-` and `RFIND-` are register rows; the tool alone allocates `RFIND-`.
- **F-4, the lint.** `lint change <ref>` runs nine steps in order and stops at the first failure: parse and schema (YAML 1.2 core, duplicate keys, byte cap, pinned parser, the contract schema); identifiers (registered prefix, grammar, two digits, minted once, references resolve); the proof join (every criterion has an obligation; every obligation names its observable and predicate and resolves to a test or an allowed command; every phase title is a verb phrase with an object; at most three notes, each with a reader or archived); paths (every declared path exists or is declared `add`; against the declared paths and the diff, `change.paths.out-of-scope` and `change.paths.unmodified` are reachable and an undeclared diff path is `change.paths.undeclared`, a warning; the surface map is verified-empty until T4, so `change.map.protected` and `change.map.narrowed` are declared now and become reachable only when T4 delivers the map); commands (allowlist, working directory, origin, mirrored CI job, tracker hint); secrets (every persisted string); shape (flags and tripwire recomputed; a new flag is an escalation, not an error); provenance (the file re-emits byte for byte and the writing commit carries the trailer); measures (duplicate line share, free-text words per criterion, the shape warning line and a note over its guide, all warnings). The codes are the closed table in `03-schemas.md`. A failure exits 1 and writes no artifact byte; it returns a deterministic mechanical `RFIND-` in the command envelope, derived as DM-4 states (check id, subject path or command, and section), so the same miss yields the same identifier, and stores no finding. Every run appends one non-gating `gate.outcome` under the delivered `verify` writer and the delivered payload keys, and the delivered name governs where the design pack says `gate.run`.
- **F-5, the preflight.** `preflight <ref>` is a tool step that runs before any reader and again at admission to delivery, because the base may have moved while the change waited. It checks that every cited path and anchor exists, every cited version is resolved by the preflight's injected version resolver, every cited command runs once under the command policy and meets its expected exit and output, every literal in the preflight's injected changed-literal set — derived by the tool from the change's declared paths and the diff, never a contract field — is searched across the repository, its tests, its CI and its documentation, every named gate exists, and every criterion has a `proofs` entry. A miss exits 1 and returns a deterministic mechanical `RFIND-` in the command envelope, derived as DM-4 states, writing no finding store. A pass writes no artifact byte — no contract, open-items or finding file — while the gate runtime appends exactly one `gate.outcome` capsule event under the delivered `verify` writer and the delivered payload keys `gateSet`/`headSha`/`gates`; that append is non-gating under the delivered capsule rule — capsule appends are non-gating and the one exception is the typed change-folder write transaction, whose `change.classified` and `contract.written` appends are gating inside that transaction; the delivered producer append points are `phase` (`phase.transition`), `commit` (`commit.landed`) and `verify gates` (`gate.outcome`), beside that transaction's `change.classified`/`contract.written` (`feature-capsule.md`, "Append discipline and locking" and "Producers") — so a capsule refusal is disclosed beside the unchanged verdict and never turns a pass into an artifact write. This change adds no capsule kind and changes no envelope version; where the design pack calls the event `gate.run`, the delivered `gate.outcome` name governs. The preflight makes no model call. Its proposals for `docs:` name candidate current-truth documents; the author writes the `docs:` value.
- **F-6, the command policy.** A command the tool runs because a contract or a ticket cites it, and every command of the preflight and the future obligation and mutation commands, runs only under the policy: the argument vector matches a prefix on the repository's allowlist in `.jaiship/config.yaml`, read from the merge base so a change cannot widen its own allowlist; no shell; `cwd` resolves inside the worktree; a minimal environment without tracker tokens, git credentials or host secrets; egress denied by default with a per-contract allowlist; a subcommand that takes an arbitrary endpoint and verb is blocked; the payload is capped; a tracker-origin command names a known gate or an existing test path; every command carries its origin (`tracker`, `author`, `tool`); and every command the tool runs, with its origin and result, is in the reviewer's bundle. A refusal is `change.command.not-allowed`, nothing runs, and the denial is an event carrying the policy decision id.
- **F-7, the write.** Every contract write runs T1's ordered transaction unchanged: resolve the change and one lane; take the per-change lock with bounded retry; check the idempotency receipt; compare the stored bytes with the committed blob; check the expected revision and the expected state generation; check the role; transform and validate the whole file against the schema, references, the command policy and the secret scan; emit canonical bytes to a same-directory temporary and rename; append one `contract.written` event through the delivered capsule runtime (and, for `contract classify`, one `change.classified` event); stage only the written file and the event log; commit through the delivered `commit` primitive; release the lock; report the revision, the generation and the lint result. No second path exists. A write to a file a change in flight carries is refused `change.file.legacy`.
- **F-8, rendering and the diff.** `contract show <ref> [--since-revision <n>]` renders the contract for a person and for pull-request mode; the `--since-revision` form lists the sections written since that revision and the classifications recorded after it. The repository gains a `.gitattributes` that marks `-diff` and `linguist-generated` for the contract and the two re-emitted stored contract examples only — not the capsule event log, the open-items file or the memory candidates, because the event log and the open-items file are reviewed as they are — so the marked files are collapsed in a diff and the rendered contract is the review surface. The rendering makes the compact stored form's defaults explicit — it shows a path's default access, a step's inherited phase paths and a cited command's definition once — without changing the stored bytes.
- **F-9, one author and the inventory.** The contract author is a new agent built from the plan-writer's prompt (paths, steps, verify commands) and the specification writer's contract sections; its model comes only from the committed seat binding in `.opencode/opencode.jsonc` plus its profile seat. The specification writer and the plan-writer are removed, and the test-plan-writer file is renamed to `acceptance-author.md`, carrying the acceptance-author prompt and shipping no test-plan artifact; the acceptance author is invoked only by the `security` and `data` flags. The three commands `write-spec`, `write-test-plan` and `write-plan` are retired: each binds a retired agent by `agent:` and no check validates that target, so a thin command that binds a retired agent dangles with nothing to catch it. A `/write-contract` command replaces them and delegates to the contract author; no command definition binds a retired agent, and the command inventory in `AGENTS.md` and `.opencode/README.md` agrees with `.opencode/commands/`. The milestone rule changes carrier and does not weaken: the contract author writes `milestone` as the tracker milestone title verbatim when the ticket carries one, equal to the pm-notes value, and uses the existing `none` exemption only when the ticket carries none, never inventing one; the milestone prompt check reads `contract-author.md` instead of the retired `spec-writer.md`, and PDR-0005 is unchanged with no amendment routed. Both `.jaiship/config.yaml` profiles lose the `spec-writer`, `plan-writer` and `test-plan-writer` rows and gain `contract-author` and `acceptance-author`, keeping each map complete at 24 entries (25 − 3 + 2 = 24); `contract-author` inherits the plan-writer's seat binding and `acceptance-author` inherits the test-plan-writer's, so the change introduces no new model choice. Every roster-count pin moves from 25 to 24 in the same change. No model literal appears in any definition, and `scripts/checks/harness-seat-binding.ts` enforces the roster, the binding entries and the absence of a literal. The per-agent memory map gains the rows of the contract author and the acceptance author; the prompt and help inventories, `AGENTS.md`, `.opencode/README.md` and the generated `.ados-claude/` plugin are updated; the retired literals move to the stale/forbidden sets.
- **F-10, migration.** A new version reads every shape the previous version wrote and writes only the current one; the contract is the only new shape. A change in flight keeps its specification, test plan, plan and ledger until it lands; no command converts a change behind its lane; a write to an earlier file is `change.file.legacy`. `state migrate <ref> [--dry-run]` converts in one commit after a backup commit, refuses to drop content with `change.migrate.loss` naming the fact that has no home, and changes no value. Progress on either set of files is an event. The compatibility reader is a read-only projection of the earlier files into the same read model the contract exposes; it is removed when the tool reports that no open change uses the earlier files, with no fixed period. This change itself is delivered on today's three documents, because the contract it installs does not exist yet, so its own folder exercises the compatibility path.
- **F-11, the interim light card.** Until T4 lands, the PM writes a light card only when the ticket carries a typed block or a complete diagnosis and the change is expected to fit one phase; otherwise the PM invokes the contract author, whose recorded role on the first write is the commit primitive's `Role:` trailer with the value `contract-author` — not a `contract.written` payload key, because that payload is closed and carries no role. "The author" throughout this spec means that recorded role. When the ticket carries a typed block, the tool checks that every check in it has an obligation. The readiness gate keeps running on every shape until T4.
- **F-12, documentation.** The contract records whether the change reconciles current-truth documents (`goal.docs: none` or a list); the preflight proposes candidates; a `fix` carries no document unless the documents were also wrong, and a `behavior-change` always carries one. A new or changed current-truth page is registered in `forbidden-literals.registry.json` and gains its `doc/00-index.md` row in the same commit that carries the page, landing before `phase complete system_spec_update`; the registration step writes no page body.

## 6. USER & SYSTEM FLOWS

```mermaid
flowchart TD
    A["PM at intake: ticket and diagnosis"] --> B["contract classify: flags from paths"]
    B --> C["contract set --from-file: the author's sections in one pass"]
    C --> D["lint change: nine ordered steps"]
    D -- fail --> E["Typed refusal; zero bytes"]
    D -- pass --> F["preflight: citations, versions, gates, commands, literals, obligations"]
    F -- miss --> G["Exit 1; mechanical RFIND-; author revises"]
    F -- pass --> H["Readiness gate on the one contract"]
    H --> I["Admission: preflight again on the current base"]
    I --> J["Delivery per phase; contract.written per write"]
    J --> K["Review against the contract; contract show"]
    K --> L["Definition of done against criteria and proofs"]
```

**Flow 1: an author writes the contract.** The PM confirms the flags (`contract classify`), then the contract author writes the goal, criteria, facts, decisions, proofs, work and notes in one pass (`contract set --from-file`), or appends items (`contract add`) and revises (`contract revise`). Each creation returns its allocated identifier; an update names an existing one. Every write runs under the write transaction and appends `contract.written`.

**Flow 2: a creation with cross-references.** The author writes two new items that reference each other with one temporary alias; the tool validates the whole write atomically, allocates both identifiers and returns the alias mapping. A failed validation returns no mapping and writes nothing.

**Flow 3: a reader-ready contract.** The lint passes, then the preflight checks every citation and every criterion. On a miss it exits 1 and returns a mechanical `RFIND-` in the command envelope; on a pass it writes no artifact byte and records the run as a non-gating `gate.outcome`. The readiness gate runs on the one file. At admission the preflight runs again on the current base.

**Flow 4: a change in flight meets the new version.** The lane continues: reads work through the compatibility reader, progress is an event, and an earlier file is never rewritten (`change.file.legacy`). If the change needs a new revision, the PM runs `state migrate` at the state boundary; a fact with no home refuses the migration and is named; otherwise the change continues on the files it has until it lands.

## 7. SCOPE & BOUNDARIES

### 7.1 In Scope

- The `chg-<ref>-contract.yaml` artifact under `change.contract.v1` and its seven sections.
- The machine-readable contract schema, its compact-form rules, and the two re-emitted contract examples validated in CI.
- The `contract` family: `set`, `add`, `revise`, `classify`, `show`, `ids`.
- Tool allocation of `AC-`, `PROOF-`, `VFACT-`, `PH-`, `RSK-`, `RFIND-`, `DEC-`, `OQ-`, `NG-`, `ALT-`, `TC-`, `DM-` and scoped steps, against the register.
- `lint change <ref>` with its ordered steps and closed codes.
- `preflight <ref>` before any reader and at admission.
- The command policy and its per-repository allowlist.
- Contract writes under the delivered write transaction.
- `contract show` and the `.gitattributes` marking.
- The contract author, the retirement of the specification writer and the plan-writer, and the acceptance author.
- The two profile seat maps, the roster pins, the memory map and the generated plugin.
- The interim light-card rule.
- Migration, the compatibility reader and the `scan.contracts` population.
- Documentation registration and the current-truth pages this change reconciles.

### 7.2 Out of Scope

- [OUT] Bundles, `context bundle`, `context get` and the PM brief (T3, #436).
- [OUT] `state apply`, `step done`, `step reopen`, `step handover`, `workflow status`, `workflow next`, `workflow reopen` (T3; Q60, Q70).
- [OUT] Classification by surface and earned rounds (T4, #437).
- [OUT] Recorded runs, the evidence vault, mutation, `obligation run`, `obligation mutate` and obligation statuses (T5, #438).
- [OUT] `contract conflicts` and the conflict verdict (T6, #439).
- [OUT] `contextFor` and the second reviewer seat beyond `security` (decision 56).
- [OUT] Any rename or removal of the delivered `phase` family or the eleven lifecycle phase names.
- [OUT] Any model call, provider call or network read by `lint` or `preflight`.
- [OUT] Any second identifier parser, catalog constant or register copy.
- [OUT] Removing the retired definitions from an already-installed host: the installer copies by name and deletes nothing and the uninstaller's name lists follow the shipped inventory, so a host that already installed them will not remove them on uninstall either; the shipped inventory is authoritative, and the removal is proposed to the owner as a follow-up work item covering both the installer and the uninstaller.
- [OUT] The durable finding record and its `review.finding` event (T4, #437); this change returns the mechanical `RFIND-` in the command envelope and writes no finding store.

### 7.3 Deferred / Maybe-Later

- `contextFor` returns when the bundle fetch rate shows a need (decision 56).
- The second reviewer seat beyond `security` (T4).
- `contract conflicts` (T6) and its audit (T7).
- `state apply` as a batch transaction (T3).
- The compatibility reader's removal, as a later change, when the tool reports no open change on the earlier files.
- The preflight's `docs:` proposal becoming an applied write, if observation shows the author never disagrees with it.

## 8. INTERFACES & INTEGRATION CONTRACTS

### 8.1 REST / HTTP Endpoints

N/A — the surface is the CLI, mirrored to MCP as today. No HTTP endpoint is added or changed.

### 8.2 Events / Messages

| ID | Event / Message | Contract |
|----|-----------------|----------|
| EVT-CONTRACT-WRITTEN | `contract.written` | The delivered capsule kind, produced by every contract write (`set`, `add`, `revise`, and each operation of a future `state apply`). Payload: `revision`, `sections`, `reason`, `throughCommand`, under the delivered `contract` writer identity and the one declared payload key set. One event per write, appended through the delivered capsule runtime. |
| EVT-CHANGE-CLASSIFIED | `change.classified` | The delivered capsule kind. This change wires its second declared producer: `contract classify` emits the proposed/confirmed/removed flags, the reason with its `VFACT-`, the kind, the shape and the tripwire. The T1 owner-signature path remains the first producer; the kind, the writer identity and the payload key set stay one. |
| EVT-GATE-OUTCOME | `gate.outcome` | The delivered capsule kind records the `lint change` and `preflight` runs, under the delivered `verify` writer and the delivered payload keys `gateSet`/`headSha`/`gates`. This change adds no kind, bumps no envelope version and adds no alias; where the design pack calls the event `gate.run`, the delivered `gate.outcome` name governs. The append is non-gating under the delivered capsule rule: capsule appends are non-gating and the one exception is the typed change-folder write transaction, whose `change.classified` and `contract.written` appends are gating inside that transaction; the delivered producer append points are `phase` (`phase.transition`), `commit` (`commit.landed`) and `verify gates` (`gate.outcome`), beside that transaction's two kinds (`feature-capsule.md`, "Append discipline and locking" and "Producers"). A capsule refusal is disclosed beside the unchanged verdict and never turns a pass into an artifact write. |

The `contract.written` and `change.classified` appends are gating inside a contract write: a refusal refuses the whole write with the classified capsule code and zero bytes, repairing and truncating nothing. The state generation moves on a classification that raises no content revision.

### 8.3 Data Model Impact

| ID | Element | Description |
|----|---------|-------------|
| DM-1 | Contract document | `chg-<ref>-contract.yaml`, `change.contract.v1`: header `schemaVersion`, `changeRef`, `revision`, `generatedBy`, `title`, `kind`, and `milestone` — required when the ticket carries one, the tracker milestone title verbatim, equal to the pm-notes value, with the literal `none` only under the existing exemption when the ticket carries none; seven sections; at most three `notes`; stored in the compact form (default access and edit, inherited step paths, a command defined once, two-line facts and decisions). Tool-only writer; no status field. |
| DM-2 | Contract sections | `goal` (statement, `docs`, scope in, interface items, non-goals), `criteria` (`AC-`), `facts` (`VFACT-` with `check.kind`/`target`/`observed`), `decisions` (`DEC-`, `OQ-`, optional `ALT-`), `proofs` (`PROOF-` and tests), `work` (`PH-`, steps, paths, verify, dependsOn, optional `executor`, `leases`, `weightClass`, `doneArtifacts`, handover; the three scheduler fields pass through the DM-10 projection unchanged), `flags` (active, removed, `RSK-`). |
| DM-3 | Identifier allocation | The tool's allocation of every change-local identifier against the register, the temporary-alias mapping returned after an atomic write, and the idempotent replay result. No identifier is stored twice. |
| DM-4 | Finding record (T4-owned) | The durable finding record T4 will store in the event log: `RFIND-`, category, materiality, `raisedBy`, summary, status, `addressed`, `acceptance`, `checkableBy`. This change stores no finding: the lint and the preflight return a deterministic mechanical `RFIND-` in the command envelope only. The identifier is derived from the finding's identity — the check id plus its subject path or command and the section — so the derivation is deterministic per miss and the same miss yields the same identifier across re-runs; identifiers are issued in run order. A same-change collision between two different misses is possible and is not refused, because the identifier is a display identity rather than a stored one; the identifier is therefore deterministic per miss and issued in run order, and not guaranteed unique — not even within one report. |
| DM-5 | Preflight result | An ordered list of checks with their subject, status (`pass`, `miss`, `error`), the path or command checked, the observed result and the deterministic mechanical `RFIND-` returned in the command envelope when a miss; exit 1 on any miss; no artifact byte written on a pass, while exactly one non-gating `gate.outcome` event under the `verify` writer with the delivered `gateSet`/`headSha`/`gates` payload records the run. Its inputs are the injected changed-literal set (derived by the tool from the declared paths and the diff, never a contract field) and the injected version resolver. |
| DM-6 | Command policy declaration | `.jaiship/config.yaml` `commandPolicy.allow`: a list of argument-vector prefixes, read from the merge base. The policy facts (no shell, confined cwd, minimal environment, egress denied, no raw API, payload cap, ticket hints, origin) are declared once and are not per-change. |
| DM-7 | Compatibility read | A read-only projection of an earlier change's specification, test plan, plan and ledger into the same read model the contract exposes; it never writes and is removed only on evidence. |
| DM-8 | Schema and examples | The machine contract schema (JSON Schema draft 2020-12) covering `change.contract.v1`, its compact-form rules, and the two stored contract examples (`examples/small-GH-389`, `examples/large-GH-416`), re-emitted in the compact form and validated in CI. An open-items or handover schema is out of scope with T3. |
| DM-9 | Seat inheritance | The mapping `contract-author → plan-writer` and `acceptance-author → test-plan-writer` for the initial seat binding; afterwards a retune is the owner's. |
| DM-10 | Contract projection as the plan source | When no plan artifact exists (DEC-22), the delivered `plan-artifact` seam resolves the change's plan from the contract's `work` section plus the declared defaults in the DM-10 table below; it is the plan source, not a third source, and the delivered exactly-two-sources pin does not move. The table states every field, its contract source and the shape `validatePlan` and the ceremony tier require, alongside the per-lifecycle staging rule, the seam's provenance return, the disclosure's carrier per surface and per completion branch and its value, the contract-wins rule, and the withdrawn scheduler and queue consumers. |

**DM-10 field table: the synthesized plan.** The projection emits exactly these fields; every other plan field is omitted, never invented.

| Field | Source in the contract | Required shape for `validatePlan` and the ceremony tier |
|---|---|---|
| `schemaVersion` | constant | `delivery.plan.v1` — the only supported version |
| `workItemRef` | the change ref | string (optional) |
| `tier` | derived | object with `name` and `phases`; the projection always emits both, and `escalationTriggers` is omitted |
| `tier.name` | the change's own pm-notes `variant`; absent or invalid reads `full` | `full` or `lite`; it must equal the variant or the tier engine raises `tier-mismatch` and the variant governs |
| `tier.phases` | the canonical indices of the variant's phase set | integers 1..11 indexing `CANONICAL_PHASE_IDS`; never `PH-<nn>` work ordinals; an index outside 1..11 is `unresolved-phase`; an absent `tier.phases`, an empty resolved set or a set whose every index is outside 1..11 resolves to the variant's own phase set; a contract with more work phases than the canonical eleven keeps them in `work.phases` and never enlarges `tier.phases` |
| `phases` | `work.phases` | non-empty array, at most 64 |
| `phases[].id` | `PH-<nn>` numeric part | positive integer |
| `phases[].title` | `work.phases[].title` | non-empty string; the verb-phrase-with-an-object rule is the contract lint's |
| `phases[].kind` | constant | `delivery` |
| `phases[].leaseClass` | derived from the kind | `lease-taking` |
| `phases[].scope` | the phase's own `work.phases[].paths`, or — when the phase declares none — the union of its steps' paths (the effective set AC-F1-7 defines), classified by shape | at least one non-empty `files`/`packages`/`folders`: an exact file path in `files`, a folder prefix in `folders`, a glob in `packages`. Paths that live only on a phase's steps project onto that phase's `scope`, so no projected phase is path-less and `validatePlan` never refuses a projection for an empty scope |
| `phases[].leases` | `work.phases[].leases` | non-empty strings, at most 16; absent resolves `[]` |
| `phases[].weightClass` | `work.phases[].weightClass` | non-empty string; absent is omitted, and a validated plan's absent declaration resolves `standard` |
| `phases[].doneArtifacts` | `work.phases[].doneArtifacts` | any declared subset of the four typed slots (`mergeRequestUrl`, `pipelineId`, `deployedEnvironment`, `trackerTransition`), each present slot a non-empty string; an absent slot stays absent and an absent `doneArtifacts` stays absent |
| `phases[].summary`, `.interactions` | omitted | optional in the plan; the projection invents neither |
| `defaultLeases`, `defaultWeightClass`, `members`, `tier.escalationTriggers` | omitted | optional in the plan; the projection invents none |

**DM-10 lifecycle mapping and staging rule.** A lifecycle completion's staging set is the mapped plan-phase scope **union the change folder**, so the per-lifecycle mapping is: the projection adds no plan phase for `specification`, `test_planning` or `delivery_planning` — the projected plan emits only `kind: delivery` phases, and `delivery_planning`'s planning-kind lookup matches none of them — so those three stage the change folder, at minimum the pm-notes transition the completion itself writes; for `delivery` the projection adds the contract's `work` paths and the completion stages those paths union the change folder. An untracked path outside both the mapped scope and the change folder is the delivered stray: excluded as `stray`, disclosed in `untrackedNotStaged`, never staged; a standalone `commit` whose staging set is empty is refused `commit.staging-blocked-untracked`, whereas a lifecycle completion in phase mode returns `no-pending-work` and lands its transition alone as a record-only completion, because the pm-notes transition it writes is in the change folder and therefore in its staging set — so `commit.staging-blocked-untracked` is unreachable for a completion; a tracked path outside both is staged with `scopeDrift` disclosed. The change folder is always in a completion's staging set, so no completion stages the contract file alone.

**DM-10 provenance and the carrier per surface.** The seam's read returns the provenance, so both derivation sites can tell a contract projection from `plan-phase`/`plan-absent`: `PlanArtifactRead`'s `ok: true` variant gains `origin`, typed `PlanArtifactOrigin` — `"plan-artifact"` for a document read from disk, `"contract-projection"` for a plan synthesized from the contract — and a projected read returns `artifact: {kind: "yaml", path: "chg-<ref>-contract.yaml"}` with the canonical synthesized plan text, so the artifact path `plan validate` echoes names the contract the plan was synthesized from. `origin` is optional on the `ok: true` variant and an absent value reads `"plan-artifact"` — the origin of every read made before the projection and of the eight `ok: true` constructors the test suites already build — so no constructor or consumer changes meaning, while a projected read always names `"contract-projection"` and is never left absent. The `absent` and `unreadable` variants are unchanged: nothing was read, so no origin applies. `readPlanContext` (the commit primitive's context read) and `readPlanPhase` (the `phase complete` extension) carry `origin` beside `planPresent` and the phases. A projection reads `planPresent: true` with its projected phases, so `edge.ts`'s delivered default current phase applies exactly as it does to a plan artifact — a folder with a resolved plan and no completed transition defaults to `delivery` — while the `scopeSource`/`degradedScope` derivations in the commit primitive and `phase complete` read the projection from `origin` rather than inferring it from `planPresent` — an absent `origin` is `"plan-artifact"`, and a non-`ok` read is still `plan-absent` — so a projection discloses `"contract-projection"` and never `"plan-phase"` or `"plan-absent"`. The completion has two branches whose envelopes have different shapes, so the completion's carrier is named per branch: a **landed** completion flattens its commit evidence to the top level — `subject`, `stagedFiles`, `excluded` and `safety` — and has no `commit` block at all, so it carries `PhaseCommitData.scopeSource`, while a **recovered or aborted** completion keeps the `commit` block that branch already has and carries `PhaseCommitData.commit.scopeSource` on it; both are the same optional `CommitScopeSource`. The disclosure then rides exactly these carriers and no others:

| Surface | Field | Value for a contract projection |
|---|---|---|
| The computed staging set — `CommitStagingPlan` | `scopeSource`, typed `CommitScopeSource`, widened by adding `"contract-projection"` to `COMMIT_SCOPE_SOURCES` in `packages/core/src/contracts/commit.ts` | `"contract-projection"` |
| The computed staging set — `CommitStagingPlan` | `scopeDegraded` | `true` for `"plan-absent"` and `"contract-projection"`, `false` for `"plan-phase"` and `"plan-union"` |
| The `commit` envelope — `CommitEnvelopeData` | `degradedScope`, widened from `"plan-absent"` to `"plan-absent" \| "contract-projection"`; the envelope gains no `scopeSource` | `"contract-projection"` |
| The `phase complete` extension — `PhaseCommitData.scopeSource` on the **landed** branch | `scopeSource`, a new optional field of type `CommitScopeSource`, carrying the source the completion passed to the act; a landed completion flattens its commit evidence to the top level and has no `commit` block, so the disclosure sits beside `subject`, `stagedFiles`, `excluded` and `safety` | `"contract-projection"`, and the `plan-phase` and `plan-absent` landed completions disclose on the same field |
| The `phase complete` extension — `PhaseCommitData.commit.scopeSource` on the **recovered/aborted** branch | `scopeSource`, the same optional field of type `CommitScopeSource`, on the `commit` block that branch already carries | `"contract-projection"`, and the `plan-phase` and `plan-absent` recovered completions disclose on the same field |
| The seam read — `PlanArtifactRead` (`ok: true`) | `origin`, typed `PlanArtifactOrigin` | `"contract-projection"` |

Neither completion branch carries a second disclosure, and no other surface carries a staging disclosure. `lint plan` and the ceremony-tier verdict consume the projection through the same seam and report their own result — the lint its verdict, errors and per-phase scope echo, the tier its name and resolved phase set — and neither has a staging field; the five prompt surfaces read those verdicts and never a staging field either. The scheduler and the queue are **not** consumers in this change: the queue reads its injected `plans: {}` facts, so a contract-only change resolves as `plan-absent` (weight `heavy`, code `plan.artifact.missing`, source `plan-absent`) until a later ticket wires the plan seam, and the scheduler has no contract input; that limitation is stated, not solved here. Once a contract exists it wins: the plan artifact is read only when no contract exists, so a migrated change's leftover plan is never its scope source.

### 8.4 External Integrations

- **Tracker hints (read-only, through the delivered tracker primitive).** A ticket's typed block is read through the tracker primitive, never the raw carrier; a missing or malformed block degrades visibly and fails nothing. A command whose origin is the tracker must name a known gate or an existing test path.
- **No provider, network or credential integration is added.** The preflight's egress is denied by default; the write transaction and the lint resolve no credential.

### 8.5 Backward Compatibility

- **Earlier shapes stay readable.** The new version reads the specification, test plan, plan and ledger; the compatibility reader is a read-only projection. Earlier files stay until the change lands; a write to one is `change.file.legacy`.
- **The contract projection is the plan source when no plan exists (DEC-22).** The delivered `plan-artifact` seam synthesizes the plan from the contract's `work` section; the field-by-field model is the DM-10 table. In summary: `schemaVersion` is `delivery.plan.v1`; `tier.name` is the change's pm-notes variant (absent or invalid reads `full`) and `tier.phases` are canonical 1..11 indices, never `PH-<nn>` ordinals; each phase is `kind: delivery` with its contract `id`, title, classified scopes, `leases`, `weightClass` and `doneArtifacts`. The disclosure rides a named carrier per surface and no others: `COMMIT_SCOPE_SOURCES`/`CommitScopeSource` and `CommitStagingPlan.scopeSource` gain `"contract-projection"`, `CommitEnvelopeData.degradedScope` widens to `"plan-absent" | "contract-projection"`, `PhaseCommitData` gains the optional `scopeSource` of type `CommitScopeSource` on a landed completion — which flattens its commit evidence to the top level (`subject`, `stagedFiles`, `excluded`, `safety`) and has no `commit` block — while a recovered or aborted completion carries the same optional field on `PhaseCommitData.commit.scopeSource`, the `commit` block that branch already has, and `PlanArtifactRead` gains `origin` (`"plan-artifact" | "contract-projection"`), optional on the `ok: true` variant with an absent value reading `"plan-artifact"`, so the derivation can tell a projection from `plan-phase`/`plan-absent`; a projection reads `planPresent: true` with its projected phases while the `scopeSource`/`degradedScope` derivations read the projection from `origin` rather than inferring it from `planPresent`; `lint plan` and the ceremony tier consume the projection and report their own verdict, carrying no staging field. A lifecycle completion stages the mapped plan-phase scope union the change folder: the projection adds no plan phase for `specification`, `test_planning` or `delivery_planning`, which therefore stage the change folder including their own pm-notes transition, and it contributes the contract's `work` paths for `delivery`, which stages those paths union the change folder; an untracked path outside both is the delivered stray, never staged. It is the plan source, not a third source, so the delivered exactly-two-sources pin does not move. The scheduler and queue are not consumers in this change: a contract-only change queues as `plan-absent` until a later ticket wires the seam. Once a contract exists it wins: the plan artifact is read only when no contract exists, and a migrated change's leftover plan is never its scope source.
- **The delivered `phase` family and its eleven names are unchanged.** The contract write is the artifact that satisfies the specification, test-planning and delivery-planning states; no lifecycle rename ships here.
- **The prompt-required set grows additively.** `contract` and `preflight` join the set before `sync`, which stays last; the count pin, the tail pin, the alias baseline and the mutant controls move in the same change.
- **The error table grows additively.** The delivered `change` domain kind gains the contract/lint/preflight codes in Appendix F and reuses no other code's meaning; the documented and machine tables stay in sync in both directions.
- **The delivered `lint <ref>` whole-change gate is unchanged.** `lint change` is an additive target; phase 11 keeps its verdict.
- **The capsule adds no kind and changes no envelope version.** It already declares thirteen kinds, including `contract.written`, `change.classified` and `gate.outcome`; this change exercises them, records its lint and preflight runs as the delivered `gate.outcome` under the `verify` writer with the delivered `gateSet`/`headSha`/`gates` payload, and adds no alias and no second kind.
- **The open-items file, its cap and its commands are unchanged.** `state repair` and the delivered `change` refusal rows keep their meanings.

## 9. NON-FUNCTIONAL REQUIREMENTS (NFRs)

| ID | Requirement | Threshold |
|----|-------------|-----------|
| NFR-1 | Write atomicity | A refused contract write leaves every byte unchanged and appends no event; the rename is the only visibility step; 0 partial files. |
| NFR-2 | Idempotency | A replay with the same idempotency key returns the same allocation and result, appends no second revision or event, and is byte-identical; 0 duplicates. |
| NFR-3 | Determinism | Identical input, injected clock and injected run id produce byte-identical canonical files and byte-identical `lint`/`preflight` output; 20 identical runs differ in no byte. |
| NFR-4 | No model call | `lint change`, `preflight` and every contract write make 0 model, provider or network calls; commits are derived deterministically with the declared trailers. |
| NFR-5 | Offline | The lint, the preflight and the contract writes complete with no network; a command that needs egress is refused rather than attempted. |
| NFR-6 | Bounded output | `contract show` human output ≤ 200 lines and ≤ 32 768 UTF-8 bytes; machine output ≤ 65 536 UTF-8 bytes; `lint` and `preflight` reports have declared bounds and never change a verdict on truncation. |
| NFR-7 | Performance | `lint change` p95 ≤ 1 s and `preflight` p95 ≤ 60 s on the reference tree for a contract of 30 phases, excluding the cited commands' own runtime; a contract write p95 ≤ 500 ms. |
| NFR-8 | Byte caps | The contract cap is 256 KiB, refused and never truncated; the delivered open-items cap stays 128 KiB; the handover cap is T3's. |
| NFR-9 | Register seam | 100% of prefix rules, widths, scope values and exemptions are loaded through `scripts/checks/id-prefix/register-loader.ts`; 0 catalog constants in the contract lint; `scan.contracts` names every contract file; 0 identifier-lint findings. |
| NFR-10 | Command policy | 100% of cited commands run under the policy; 0 shells, 0 credential-bearing environments, 0 undeclared egress, 0 commands without an origin, 0 unseen by the reviewer. |
| NFR-11 | Security and privacy | 0 absolute host paths in committed content; the secret scan covers every persisted string and names the field, never the value; 0 secrets, tokens or credentials in a contract, a finding or an event. |
| NFR-12 | Stored identifier width and scope | 100% of stored change-local numbers are two digits; 100% of stored steps are cited as `PH-<nn>-S<nn>`; 0 duplicated or reused stored identifiers across revisions; 0 allocations before a write validates. These rules govern stored identifiers only. An envelope-only mechanical `RFIND-` is not a stored identifier; it is deterministic per miss and issued in run order, and it is not guaranteed unique across a change's history. |
| NFR-13 | Inventory agreement | Both profile seat maps hold exactly 24 complete seats; 0 model literals; the roster pins, the memory map, the prompt and help inventories and the generated plugin agree; CI reports the plugin current. |
| NFR-14 | Compatibility | 100% of earlier-shape change folders read; 0 earlier files rewritten; a change in flight on the earlier files finishes; a migration changes 0 values and refuses to drop content. |
| NFR-15 | Error-table sync | Every emitted `change.*` code has a documented row and every documented row a machine entry; every row this change adds names its producer or its declared T4 deferral; 0 drift in either direction. |
| NFR-16 | Help and prompt conformance | 100% of the 36 prompt-required families have a reference page with `--help` and `--version`; the prompt-conformance and help gates are green. |

## 10. TELEMETRY & OBSERVABILITY REQUIREMENTS

- A contract write reports the commit identity, the file, the revision before and after, the state generation before and after, the idempotency key, the allocated identifiers, and the lint verdict; on refusal it reports one typed code with its detail, the observed revision or generation, the identifiers that exist and the next allowed command.
- `lint change` reports the step reached, its verdict, the failing field and path, and the count of findings by code; a warning is reported without changing the exit.
- `preflight` reports each check, its subject, its status, the deterministic mechanical `RFIND-` returned on a miss, and the command origin and result for every command it ran; it appends exactly one non-gating `gate.outcome` event per run, and a capsule refusal is disclosed beside the unchanged verdict.
- `contract classify` reports the proposed, confirmed and removed flags and the reason with its `VFACT-`; the corresponding `change.classified` event is the durable record.
- No new telemetry exporter, metric emitter, background process or network call is added.

## 11. RISKS & MITIGATIONS

| ID | Risk | Impact | Probability | Mitigation | Residual Risk |
|----|------|--------|-------------|------------|---------------|
| RSK-1 | The contract author writes a weaker contract than three specialists did. | H | M | The preflight, the pre-code reader (flagged/phased) and the reviewer keep every check; the contract schema and lint refuse a vague criterion; the readiness gate keeps running on every shape until T4. | Medium |
| RSK-2 | Retiring two writers breaks a prompt, a help page, a seat or the generated plugin. | H | M | The roster, the two seat maps, the memory map, the prompt and help inventories and the plugin move in one change; each pin is an acceptance criterion; CI reports the plugin current. | Low |
| RSK-3 | A change in flight loses work at the upgrade. | H | M | Earlier files stay; the compatibility reader reads them; a write to one is `change.file.legacy`; the migration refuses to drop content and names what has no home; the backup is the conversion commit's parent, which already carries the earlier-shape files — the migration reads the working tree, and that parent is the backup when the tree is clean over the earlier files — and no additional empty backup commit is created because the tool never mutates those files. | Low |
| RSK-4 | The tool allocates an identifier that collides or is reused. | M | L | Allocation is against the register, monotonic, never renumbered, and returned after the whole write validates; a duplicate or reuse is `change.id.duplicate`; the retry returns the same allocation. | Low |
| RSK-5 | The command policy is too strict for a legitimate gate or too loose for a hostile one. | H | M | The allowlist is read from the merge base and cannot be widened by the change; a refusal is typed with the policy decision id; the reviewer sees every command; egress is denied by default. | Medium |
| RSK-6 | The preflight runs a cited command with a side effect. | H | L | The policy confines cwd, strips credentials, denies egress, blocks raw API, caps the payload and runs the vector once; a command from the tracker must name a known gate or an existing test path. | Low |
| RSK-7 | The compatibility reader is removed too early or stays forever. | M | L | It goes only when the tool reports no open change uses the earlier files; the removal is a later change with evidence; a documented change. | Low |
| RSK-8 | The prompt-required count and tail move and leave a stale pin. | M | M | Every count and tail pin named in §17.9 moves in the same change; the alias baseline is regenerated deliberately; the mutant controls are updated. | Low |
| RSK-9 | `contract classify` and the T1 owner-signature path disagree on the `change.classified` payload. | M | L | One kind, one writer identity, one declared payload key set; each producer fills it for its own action; a conformance test covers both. | Low |
| RSK-10 | The contract byte cap or a note guide blocks a legitimate contract. | M | L | 256 KiB is generous for one change; an over-cap file is refused with its size and cap, never truncated; a note over its guide warns and does not refuse. | Low |
| RSK-11 | A secret reaches a contract, a finding or an event. | H | L | Every persisted string is scanned; a hit refuses the write with `change.secret.detected`, names the field and never echoes the value; no absolute host path is written. | Low |
| RSK-12 | A contract write and a classification race on the same change. | M | L | Both run under T1's lock, expected revision and expected state generation; a concurrent or stale write is refused, never lost. | Low |

## 12. ASSUMPTIONS

- The delivered write transaction is reachable for a second artifact file with its schema, canonical emission and validation hooks; it is reused, not reimplemented.
- The delivered register loader can supply the row facts the contract lint and allocation need, and `scan.contracts` is populated without a second parse.
- The delivered capsule runtime completes an empty capsule with `capsule.opened` first and appends `contract.written`/`change.classified` under the `contract` writer.
- The delivered `commit` primitive carries an optional message body and the declared trailers, and refuses to stage a file it did not write.
- The contract author can be built from the delivered plan-writer and specification-writer prompts without a new model seat.
- The `contract-author` and `acceptance-author` seats inherit `plan-writer` and `test-plan-writer` respectively at this change's merge base; any later retune is the owner's.
- The CI has a JSON Schema validator available offline for the stored examples.
- The prompt-required and help inventories are static fixtures under `tests/`, so the count and the tail are data to move, not a code path.
- A change in flight on the earlier files can record progress as events and does not need a new contract revision to land.

## 13. DEPENDENCIES

| Direction | Item | Notes |
|-----------|------|-------|
| Depends on | Delivered identifier register and lint (T0, #441) | The grammar, widths, scope values and exemptions come through the loader; `VFACT`/`RFIND` are rows; `scan.contracts` is this change's. |
| Depends on | Delivered write transaction (T1, #434) | Lock, expected revision, state generation, idempotency, canonical emission, stage-only-written and the commit primitive are consumed unchanged. |
| Depends on | Delivered capsule v2 and its `contract` writer | `contract.written` and the second `change.classified` producer are declared; this change exercises them. |
| Depends on | Delivered typed open-items store and `state repair` | The separate store is unchanged; the migration reads it. |
| Depends on | Delivered `lint <ref>` and pm-notes lint | `lint change` is an additive target; phase 11 keeps its verdict. |
| Depends on | Delivered agent roster, seat binding, generated plugin | The roster and both seat maps move 25 → 24 in this change. |
| Depends on | Delivered plan schema scheduler fields | `leases`, `weightClass` and `doneArtifacts` move into the contract's work section unchanged in name and meaning (decision 72) and pass through the DM-10 projection unchanged. |
| Depends on | Delivered result contract and `change` error kind | The new codes join the `change` kind additively; the table stays in sync both ways. |
| Depends on | Delivered CLI entrypoint, MCP mirror, help gate and prompt inventory | The two new families join the prompt-required set and the M6 page root. |
| Depends on | #418 as delivered | The agent and command definitions are already in the harness's current file format; this change edits V2 definitions and adds no format migration. |
| Depends on | #445 as delivered | The base is green after #445 restores the merge tests and normalises the landing subject; this change's own branch commits follow that normalised subject. |
| Depends on | ODR-0003 C-6 | The `phase` family is a locked name; no document here claims it was renamed. |
| Blocks | T3 (#436) | Bundles read the contract; `step` and `workflow` read its work section. |
| Blocks | T4 (#437) and T5 (#438) | Classification and recorded runs build on the contract's criteria, proofs and flags. |

## 14. OPEN QUESTIONS

| ID | Question | Context | Status |
|----|----------|---------|--------|
| OQ-1 | Is `preflight` a separate prompt-required family with its own reference page, or a verb under `lint`? | Decision 59 names a top-level `preflight <ref>`; the command table has no `lint preflight`. | Closed 2026-12-03 by DEC-5: a separate prompt-required family, 35th, with `contract` 34th and `sync` last at 36. |
| OQ-2 | Does this repository declare any egress allowlist entry for a cited command? | The policy denies egress by default; the pack permits a per-contract allowlist. | Default: none in this change; egress stays denied; a later change adds an entry with evidence. |
| OQ-3 | Does the preflight apply its `docs:` proposals or only print them? | Decision 55 says the preflight proposes candidates for `docs:`. | Default: propose only; the author writes `goal.docs`; an applied write is deferred. |
| OQ-4 | When exactly is the compatibility reader removed? | Decision 40 and Q29: when no open change uses the earlier files, with no fixed period. | Default: a later change removes it only after the tool reports zero open changes on the earlier files, with the report attached. |
| OQ-5 | Are the retired agent files deleted or kept as deprecated stubs? | Decision 74 forbids a synonym alias; no alias command is added. | Default: deleted, with the retired literals moved to the stale/forbidden sets; a stub is not added. |
| OQ-6 | What if a profile seat binding changes between this change's base and its merge? | `contract-author` inherits `plan-writer` and `acceptance-author` inherits `test-plan-writer` at the base. | Default: inherit at this change's merge base; a later retune is the owner's and is recorded as a seat change, not in this change. |

## 15. DECISION LOG

| ID | Decision | Rationale | Date |
|----|----------|-----------|------|
| DEC-1 | The contract lives in the change folder as `chg-<ref>-contract.yaml` under `change.contract.v1`, beside the delivered open items, capsule and memory candidates. | One change, one folder; the design's three stored artifacts minus the handovers (T3). | 2026-12-03 |
| DEC-2 | The machine schema is a repository-level `schemas/contract.schema.json` (draft 2020-12) covering `change.contract.v1` only, with the two stored contract examples validated by a named CI check; an open-items or handover schema is out of scope with T3. | One schema for the tool and CI; examples are artifacts, not creation input (decision 66.6); handovers do not exist until T3 and open items have no JSON Schema in this change. | 2026-12-03 |
| DEC-3 | The contract family has exactly six verbs (`set`, `add`, `revise`, `classify`, `show`, `ids`); `set` with no file prints the form, and no separate form command exists. | Decision 56 folded `contract form` into `contract set`; one command fewer. | 2026-12-03 |
| DEC-4 | The `contract` family's writes use T1's transaction unchanged; there is no contract-specific write path. | One transaction, one audit trail, one commit primitive; a second path would drift. | 2026-12-03 |
| DEC-5 | `contract` and `preflight` are prompt-required families appended before `sync`, which stays last; the count moves 34 → 36. This applies OQ-1's default and closes it. | The prompts instruct the author and every reader to run both; the help gate's per-family page model requires membership. | 2026-12-03 |
| DEC-6 | A creation carries no durable identifier; the tool allocates and returns one mapping after the whole write validates atomically, and a temporary alias is valid only inside that write (decision 66). | Supersedes decision 44's author-proposed number; a failed write returns no mapping. | 2026-12-03 |
| DEC-7 | A change-local number has two digits and a step is `PH-01-S02`, cited in full with parent and group as fields (decisions 45, 46). | Sort order without code parsing; one rule for nested identifiers under R12. | 2026-12-03 |
| DEC-8 | The form is generated from the schema, prefilled with the tool's proposals and the base revision, and filled in `.ai/local/<agent>/`, never the change folder. | The change folder holds only tool-written artifacts; the form carries no identifier. | 2026-12-03 |
| DEC-9 | The preflight is a pure ordered check list over injected facts (path and anchor existence, the injected version resolver, a command runner, the injected changed-literal set derived from the declared paths and the diff, a literal search, CI gate names, the proof join); the CLI edge injects the worktree, the policy runner, the literal set and search, and the CI names; the change's declared paths and the diff are its source of changed literals, never a contract field; it makes no model call. | Deterministic, testable, offline; one place declares the checks and each input has a declared home. | 2026-12-03 |
| DEC-10 | The compatibility reader is a read-only projection of the earlier files into the same read model the contract exposes; it is composed at the read edge and never writes. | One read model; a change in flight reads one way; removal is a read-edge change with evidence. | 2026-12-03 |
| DEC-11 | The contract schema carries the compact stored form of decision 43 as four enforceable rules: (1) a path is one line with `access` and `edit` defaulted; (2) a step takes its phase's paths unless it declares its own; (3) a command is defined once in the repository configuration by name or once in the contract, and cited elsewhere by name or identifier; (4) a verified fact and a decision are two lines each. The stored examples are re-emitted in the compact form by this change, keep every identifier, and their line counts are recorded as measured figures (the small card from 222 toward about 100). | Decision 43 and 75.5 land the compact form with the T2 schema; the stored file should match the intent, and compaction changes how a fact is written, never which identifier it has (decision 66 item 6). | 2026-12-03 |
| DEC-12 | Both profile seat maps lose the three retired rows and gain `contract-author` and `acceptance-author`, keeping 24 complete seats; `contract-author` inherits the `plan-writer` binding and `acceptance-author` inherits the `test-plan-writer` binding. | No new model choice, no literal, no owner retune in this change. | 2026-12-03 |
| DEC-13 | The retired agent files are removed and the acceptance author takes the old file's place: `spec-writer.md` and `plan-writer.md` are deleted, and `test-plan-writer.md` is renamed to `acceptance-author.md`, carrying the acceptance-author prompt and shipping no test-plan artifact. The retired literals move to the prompt-conformance stale/forbidden sets; no alias agent or alias command is added. | Decision 74 forbids a synonym alias; a stub would keep teaching the retired writers; the rename keeps the roster arithmetic at 25 − 3 + 2 = 24. | 2026-12-03 |
| DEC-14 | The preflight's `docs:` candidates are proposals; the author writes `goal.docs`. | Decision 55 says "proposes"; the author owns the contract. | 2026-12-03 |
| DEC-15 | Until T4, the PM writes a light card only when the ticket carries a typed block or a complete diagnosis and the change is expected to fit one phase; otherwise the contract author writes. | Decision 35 and 15 §5's interim rule; T4 owns the final classification. | 2026-12-03 |
| DEC-16 | `state migrate` converts in one commit whose parent commit is the backup — the commit that already carries the earlier-shape files; the migration reads the working tree, and that parent is the backup when the tree is clean over the earlier files; no additional empty backup commit is created because the tool never mutates those files. It refuses to drop content with `change.migrate.loss`, names the fact with no home and changes no value. | Decision 40; the migration is a refusal, not a lossy transform. | 2026-12-03 |
| DEC-17 | The contract writes and `contract classify` append `contract.written` and `change.classified` through the delivered capsule runtime, with whole-write refusal on a capsule refusal. | The delivered capsule contract; the state event is gating inside the transaction. | 2026-12-03 |
| DEC-18 | `lint change` extends the delivered `lint` family additively; the phase-11 whole-change lint keeps its verdict and is not the first validation. | Two targets, one family; no second parser. | 2026-12-03 |
| DEC-19 | The error table's `change` kind grows additively with the rows in Appendix F; no delivered row is renamed or reworded. | The result contract's evolution discipline; the documented and machine tables stay in sync. | 2026-12-03 |
| DEC-20 | This change is delivered on today's specification, test plan and plan, and its own change folder exercises the compatibility read; the contract it installs governs the changes after it. | The contract does not exist until this change lands; a change cannot write its own new shape before the shape exists. | 2026-12-03 |
| DEC-21 | The contract `milestone` keeps the delivered rule and does not weaken: required when the ticket carries one, the tracker milestone title verbatim, equal to the pm-notes value, and the literal `none` only under the existing exemption when the ticket carries none; PDR-0005 is unchanged and no amendment is routed. | PM decision on DoR finding 7; the rule moves carrier with the contract author, not meaning. | 2026-12-03 |
| DEC-22 | When no plan artifact exists, the contract projection is the plan source at the delivered `plan-artifact` seam. It emits exactly the fields in the DM-10 table: `schemaVersion` `delivery.plan.v1`; `tier.name` the change's pm-notes variant (absent or invalid reads `full`); `tier.phases` canonical 1..11 indices, never `PH-<nn>` ordinals; each phase `kind: delivery` with its contract `id`, title, classified scopes, `leases`, `weightClass` and `doneArtifacts`; every omitted optional field left absent. The disclosure's carrier is named per surface, and only these: `COMMIT_SCOPE_SOURCES`/`CommitScopeSource` and `CommitStagingPlan.scopeSource` gain `"contract-projection"`; `CommitEnvelopeData.degradedScope` widens to `"plan-absent" | "contract-projection"` and the envelope gains no `scopeSource`; the completion's carrier is named per branch, both branches being the same optional `CommitScopeSource` — `PhaseCommitData.scopeSource` on a landed completion, which flattens its commit evidence to the top level and has no `commit` block, and `PhaseCommitData.commit.scopeSource` on a recovered or aborted completion, on the `commit` block that branch already carries; and `PlanArtifactRead`'s `ok: true` variant gains `origin` (`"plan-artifact" | "contract-projection"`) with the projected read naming `chg-<ref>-contract.yaml`, so the commit primitive and `phase complete` can tell a projection from `plan-phase`/`plan-absent`. `lint plan` and the ceremony tier read the projection and report their own result, not a staging field. A lifecycle completion's staging set is the mapped plan-phase scope union the change folder: the projection adds no plan phase for `specification`, `test_planning` or `delivery_planning`, which stage the change folder, and it contributes the contract's `work` paths for `delivery`, which stages those paths union the change folder. The scheduler and queue are not consumers: the queue reads its injected `plans: {}` and a contract-only change resolves as `plan-absent` (weight `heavy`, code `plan.artifact.missing`) until a later ticket wires the seam. Once a contract exists it wins; a migrated change's leftover plan is never its scope source. It is not a third source and the delivered exactly-two-sources pin does not move; no decision record is routed to `@decision-advisor`. | PM decision on DoR findings 3, 4, 5 and 11; the DM-10 table makes the model implementable against the delivered validator and tier. | 2026-12-03 |

## 16. AFFECTED COMPONENTS (HIGH-LEVEL)

| Component | Impact |
|-----------|--------|
| Contract projection as the plan source (the `plan-artifact` seam synthesizes the plan from the contract's `work` section for the commit primitive, `phase complete`, `lint plan` and the plan verdicts, the ceremony tier, and the five named prompt surfaces; the seam's `PlanArtifactRead` returns `origin` so every consumer can name the projection) | New. The scheduler and the queue are not consumers: the queue reads its injected `plans: {}`, so a contract-only change resolves `plan-absent`. |
| Core contracts (`change.contract.v1` types, schema shapes, identifier forms, the contract-family vocabulary, the preflight check vocabulary) | New |
| Core domain (contract validation, identifier allocation, proof join, preflight checks, compatibility projection) | New |
| Core domain (the delivered write transaction and generation) | Consumed |
| File adapter (contract file read/write, legacy read) | New / Updated |
| CLI command layer (`contract`, `preflight`, the `lint change` target) | New / Updated |
| CLI edge composition (`packages/cli/src/production.ts`) | Updated |
| Prompt-required inventory (`packages/cli/src/help/prompt-required-commands.ts`) and the help page-root mapping (`scripts/checks/help-guide-coverage.ts`) | Updated |
| Help inventory (`tests/fixtures/help-guide/coverage.json`) and the M6 reference pages | Updated |
| Error table and `change` domain kind | Updated |
| Commit primitive | Updated: `COMMIT_SCOPE_SOURCES`/`CommitScopeSource` and `CommitStagingPlan.scopeSource` gain `"contract-projection"`, `scopeDegraded` covers both non-plan sources, `CommitEnvelopeData.degradedScope` widens, the completion gains `scopeSource` — `PhaseCommitData.scopeSource` on the landed branch, which flattens its commit evidence and has no `commit` block, and `PhaseCommitData.commit.scopeSource` on the recovered/aborted branch, both the same optional `CommitScopeSource` — and `PlanArtifactRead` gains `origin` |
| Capsule producers | Consumed / exercised |
| Identifier register and lint (`scan.contracts` population) | Updated |
| Command policy declaration (`.jaiship/config.yaml`) | New / Updated |
| `.gitattributes` | New |
| Agent definitions (`.opencode/agents/`: contract author and acceptance author added, two removed, one rewritten) | Updated |
| Seat binding (`.opencode/opencode.jsonc`) and both profile seat maps (`.jaiship/config.yaml`) | Updated |
| Roster pins and fixtures (`tests/fixtures/agent-permissions/roster.json`, seat-binding golden, dispatch/status, seat-binding-set, harness-seat-binding-invariant, ci-checks, prompt-conformance) | Updated |
| Prompt surfaces (`AGENTS.md`, `.opencode/README.md`, the prompt-inventory fixtures) | Updated |
| Generated Claude plugin (`.ados-claude/`) | Regenerated |
| Current-truth feature pages (contract, identifier register, write transaction, capsule, plan schema, agents and commands, CLI entrypoint, MCP surface, result contract) | Updated |
| Aggregate quality gate and CI (`ts-invariants`, prompt conformance, plugin-current, schema examples) | Updated by the delivered checks; must stay green |

## 17. ACCEPTANCE CRITERIA

### 17.1 The contract artifact and its schema (F-1)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F1-1 | **Given** a resolved change, **when** the tool writes the contract, **then** it creates one `chg-<ref>-contract.yaml` under `change.contract.v1` with exactly the seven sections `goal`, `criteria`, `facts`, `decisions`, `proofs`, `work`, `flags`, the header `schemaVersion`/`changeRef`/`revision`/`generatedBy`/`title`/`kind`/`milestone`, at most three `notes` each with `readBy` or `archived`, and no status field; the `milestone` is required when the ticket carries one, is the tracker milestone title verbatim, equals the pm-notes `milestone` value, and is the literal `none` only under the existing exemption when the ticket carries none. | F-1, DM-1, DM-2 |
| AC-F1-2 | **Given** the machine schema, **when** it is inspected and the two stored contract examples are validated, **then** it is JSON Schema draft 2020-12 covering `change.contract.v1` only, with every object closed, the `examples/small-GH-389` and `examples/large-GH-416` contracts validate, and a CI check runs the validation; a contract example that violates a closed enumeration fails the check. An open-items or handover schema is out of scope with T3. | F-1, DM-8 |
| AC-F1-3 | **Given** a contract of 256 KiB or less, **when** a write runs, **then** it is accepted; **given** a file over 256 KiB, **then** the write and the lint refuse `change.budget.exceeded` with the size and the cap and truncate nothing; the delivered open-items cap stays 128 KiB. | F-1, NFR-8, DM-1 |
| AC-F1-4 | **Given** a contract, **when** it is parsed, **then** a duplicate key, an undeclared field, free text outside a declared note, a note over three, a note with neither `readBy` nor `archived`, and a one-line field carrying a newline are each refused with the named field. | F-1, DM-1, DM-2 |
| AC-F1-5 | **Given** a `kind` of `fix` or `behavior-change`, **when** the contract is linted, **then** `docs: none` is accepted for a `fix` only when the documents were not wrong, and a `behavior-change` with `docs: none` fails as a missing document. | F-1, F-12, DM-2 |
| AC-F1-6 | **Given** a work-section path, **then** it is written on one line; a bare path means `access: write` with `edit: modify`, and `access: read`, `edit: add` or `edit: delete` appears only when it differs; the lint accepts the short form and refuses a path split across lines or carrying a redundant default. | F-1, DEC-11, DM-1 |
| AC-F1-7 | **Given** a phase with one step, **then** the phase lists its paths once and the step inherits them; **given** a step that declares its own paths, **then** those override the phase's for that step; the lint resolves the effective path set and refuses a step whose inherited set is outside its phase. | F-1, DEC-11, DM-2 |
| AC-F1-8 | **Given** a standard gate command, **then** it is defined once by name in the repository configuration; **given** any other command, **then** it is defined once in the contract; every other mention cites it by name or identifier, and the lint refuses a second inline copy whose vector or expectation disagrees with the definition. | F-1, DEC-11, DM-2 |
| AC-F1-9 | **Given** a verified fact or a decision, **then** its identifier and its content are written on two lines, with a fact's check and a decision's choice as one inline mapping on the second line; a fact or decision that cannot be expressed in two lines fails the compact-form lint and its prose moves to a declared note. | F-1, DEC-11, DM-2 |
| AC-F1-10 | **Given** the two stored contract examples (`examples/small-GH-389` and `examples/large-GH-416`), **then** this change re-emits both in the compact form, every identifier they carried is preserved with 0 renumbered and 0 dropped, both validate against the schema in CI, and the before-and-after line counts are recorded as measured figures (small card 222 before, large example 515 before); the criterion asserts the recorded measured counts and the identifier preservation only and states no target bound; the about-100-line aim remains DEC-11's target. | F-1, DEC-11, DM-3, DM-8 |
| AC-F1-11 | **Given** a phase's optional `executor`, **then** it accepts `coder` (the effective default when absent), `doc-syncer` and `acceptance-author`; an unknown value is refused with `change.schema.invalid` naming the field; a phase without it runs the coder. | F-1, DM-2 |

### 17.2 The `contract` command family (F-2)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F2-1 | **Given** `contract set <ref> --from-file <form>`, **when** it runs, **then** it writes the author-owned sections in one pass; **given** `contract set <ref>` with no file, **then** it prints the form — the schema template with the tool's proposals and the base revision, carrying no identifier — and writes nothing. | F-2, DEC-3, DEC-8, DM-1 |
| AC-F2-2 | **Given** `contract add --section <id> --from-file <one item>`, **then** it appends one item and returns its allocated identifier; **given** a list, **then** it appends every item and returns the mapping; **given** `--id`, **then** it updates that existing item and never renumbers it. | F-2, F-3, DM-2, DM-3 |
| AC-F2-3 | **Given** `contract revise --reason <text> [--finding RFIND-<nn>] --from-file <form>`, **then** it writes a new revision, keeps every identifier, marks an item that stops applying superseded, and records the reason; the `--finding` form cites the finding. | F-2, DM-1, DM-3 |
| AC-F2-4 | **Given** `contract classify`, **then** it writes only the `flags` section and raises no content revision; `--confirm` writes the confirmed flags; `--remove` records the removal with its reason; the PM's four flags require a `VFACT-`, the owner's four require the owner's answer, and a classification appends one `change.classified` event. | F-2, EVT-CHANGE-CLASSIFIED, DEC-17 |
| AC-F2-5 | **Given** `contract show <ref> [--since-revision <n>]`, **then** it renders the contract, and the `--since-revision` form lists the sections written and the classifications recorded since that revision; **given** `contract ids <ref>`, **then** it prints every identifier with its kind, status, home and minting revision; neither command writes. | F-2, F-8, DM-3 |
| AC-F2-6 | **Given** a contract write, **then** it carries `--role`; the writer-role enum contains `pm`, `owner`, `coder`, `contract-author` and `acceptance-author`; an undeclared role is `change.schema.invalid`, a declared role without rights over the section is `change.role.forbidden`, and a `proofs` write by a role other than the contract author is refused `change.role.forbidden` and returns a deterministic mechanical `RFIND-` in the command envelope without writing a finding store; **given** an item whose identifier is unknown or stale, **then** the write fails with the existing identifiers and the next allowed command. | F-2, F-3, DM-4 |
| AC-F2-7 | **Given** any contract write, **when** it completes or refuses, **then** it prints the state and the next allowed command; no contract command is interactive; and a write under a stale revision or generation reports the observed value. | F-2, F-7, NFR-1 |

### 17.3 Identifier allocation (F-3)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F3-1 | **Given** a creation, **then** it carries no durable identifier; the tool allocates one in the same atomic write and returns it; **given** a write that fails any validation, **then** it returns no mapping and writes zero bytes. | F-3, DEC-6, DM-3, NFR-12 |
| AC-F3-2 | **Given** two new items in one batch that must reference each other, **when** the author writes one temporary alias, **then** the whole write validates atomically and the tool returns the alias-to-identifier mapping; no alias survives the write and no alias syntax appears in a stored file. | F-3, DM-3, NFR-12 |
| AC-F3-3 | **Given** a retried write with the same idempotency key, **then** it returns the same allocation and the same result and writes nothing; **given** a different key and a stale identifier, **then** it fails with the existing identifiers and the next allowed command. | F-3, NFR-2, DM-3 |
| AC-F3-4 | **Given** every change-local number, **then** it has two digits; **given** a step, **then** it is `PH-<nn>-S<nn>`, cited in full, with parent and group as fields and no code parsing the string; **given** the `VFACT-` and `RFIND-` spaces, **then** the tool allocates both against the register. | F-3, DEC-7, NFR-12 |
| AC-F3-5 | **Given** the contract lint and allocation, **when** they need a prefix's rules, **then** they load them through `scripts/checks/id-prefix/register-loader.ts` — prefix, width, scope, forms and exemptions — and hold no catalog constant; `scan.contracts` names every contract file and a missing one is a `scan` finding. | F-3, NFR-9, DM-3 |

### 17.4 `lint change` (F-4)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F4-1 | **Given** `lint change <ref>`, **then** it runs the nine steps in order and stops at the first failure: parse and schema, identifiers, the proof join, paths, commands, secrets, shape, provenance, and measures as warnings that never fail. | F-4, DM-2 |
| AC-F4-2 | **Given** a criterion with no obligation, **then** `change.coverage.missing`; **given** an obligation with no observable or no predicate, **then** `change.obligation.unpinned`; **given** a phase title that is not a verb phrase with an object, **then** `change.phase.title.invalid`; each names the field and the identifier. | F-4, DM-2 |
| AC-F4-3 | **Given** a cited command whose vector is not on the allowlist, whose `cwd` resolves outside the worktree, or which carries no origin, **then** `change.command.not-allowed`; **given** a verify command with no mirrored CI job, **then** the lint reports the missing `mirrors`. | F-4, F-6, DM-2 |
| AC-F4-4 | **Given** a persisted string containing a secret, **then** the lint refuses `change.secret.detected`, names the field, and never echoes the value. | F-4, NFR-11 |
| AC-F4-5 | **Given** a stored file that does not re-emit byte for byte, **then** `change.canonical.diverges`; **given** a file over its cap, **then** `change.budget.exceeded`; **given** a repeated or reused identifier, **then** `change.id.duplicate`; **given** an unresolved reference, **then** `change.ref.unresolved`; **given** a stored-file commit without the trailer or a `generatedBy` naming no shipped command, **then** `change.provenance.missing`. | F-4, DM-2, DM-3 |
| AC-F4-6 | **Given** a contract that fails any step, **then** the command exits 1 and writes no artifact byte while it appends one non-gating `gate.outcome` under the delivered `verify` writer with the delivered payload keys; **given** a pass, **then** it exits 0 and appends the same non-gating `gate.outcome`; a warning is reported without changing the exit. | F-4, EVT-GATE-OUTCOME, NFR-1 |

### 17.5 `preflight` (F-5)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F5-1 | **Given** a cited `VFACT-` with `check.kind: read` and a target `path#symbol`, **when** the preflight runs, **then** every cited path exists and every anchor resolves to the named symbol; a missing path or anchor is a miss and exits 1 with a deterministic mechanical `RFIND-` returned in the command envelope, no finding store written. | F-5, DM-5 |
| AC-F5-2 | **Given** a cited `check.kind: version`, **then** the preflight's injected version resolver resolves it and the check records the resolved version; **given** a version the resolver cannot resolve, **then** the preflight records a miss and exits 1; the preflight invents no registry. | F-5, DM-5 |
| AC-F5-3 | **Given** a cited command, **then** the preflight runs its argument vector once under the command policy and checks the expected exit and output; a command off the allowlist is `change.command.not-allowed`, nothing runs, and the preflight reports a miss. | F-5, F-6, DM-5 |
| AC-F5-4 | **Given** the preflight's injected changed-literal set — derived by the tool from the change's declared paths and the diff, never a contract field — **then** it searches each literal across the repository, its tests, its CI and its documentation and reports every occurrence with its path; a literal found in an unexpected surface is reported. | F-5, DM-5, DEC-9 |
| AC-F5-5 | **Given** a named gate in a proof or a verify command, **then** the preflight confirms the gate exists in the CI configuration; a gate that does not exist is a miss. | F-5, DM-5 |
| AC-F5-6 | **Given** a criterion, **then** the preflight requires at least one `proofs` entry; an unpinned criterion exits 1 with a deterministic mechanical `RFIND-` of category `coverage` returned in the command envelope, no finding store written. | F-5, DM-4, DM-5 |
| AC-F5-7 | **Given** a preflight pass, **then** it writes no artifact byte — no contract, open-items or finding file — and the gate runtime appends exactly one non-gating `gate.outcome` event under the delivered `verify` writer and the delivered payload keys, whose refusal is disclosed beside the unchanged verdict; **given** any miss, **then** it exits 1 and returns the deterministic mechanical `RFIND-` in the command envelope without writing a finding store; **given** any run, **then** it makes no model, provider or network call. | F-5, EVT-GATE-OUTCOME, NFR-4, NFR-5 |
| AC-F5-8 | **Given** admission to delivery, **then** the preflight runs again on the current base and the same checks apply; a base that moved since the contract was validated is re-checked, not assumed. | F-5, DEC-9 |

### 17.6 The command policy (F-6)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F6-1 | **Given** a cited command, **then** its argument vector matches a prefix on `.jaiship/config.yaml` `commandPolicy.allow` read from the merge base, runs without a shell, with `cwd` resolved inside the worktree, with a minimal environment carrying no tracker token, git credential or host secret, with egress denied by default, with no raw-API subcommand, under a payload cap, with an origin of `tracker`, `author` or `tool`, and, when the origin is `tracker`, naming a known gate or an existing test path. | F-6, DM-6, NFR-10 |
| AC-F6-2 | **Given** a command that fails the policy, **then** it is refused `change.command.not-allowed`, nothing runs, and the denial is an event carrying the policy decision id. | F-6, DM-6, NFR-10 |
| AC-F6-3 | **Given** every command the tool runs, **then** it appears in the reviewer's bundle with its origin and its result. | F-6, NFR-10 |

### 17.7 The write transaction (F-7)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F7-1 | **Given** a contract write, **then** it runs T1's ordered transaction — resolve, lock, idempotency receipt, committed-blob comparison, expected revision, expected generation, role, whole-file validation, canonical rename, the optional event, stage-only-the-written-file, commit through the delivered primitive, report — and no second write path exists. | F-7, DEC-4, NFR-1 |
| AC-F7-2 | **Given** a refused write, **then** zero bytes are written, no event is appended, and the committed tree is unchanged; **given** a stale revision or generation, **then** the refusal reports the observed value, the identifiers that exist and the next allowed command. | F-7, NFR-1, DM-3 |
| AC-F7-3 | **Given** a write applied with an idempotency key, **when** the same command and key run again, **then** it returns the recorded result, appends no second revision and no second event, and the file is byte-identical. | F-7, NFR-2, DM-3 |
| AC-F7-4 | **Given** a write to a file a change in flight carries, **then** it is refused `change.file.legacy`; **given** a contract write, **then** it appends one `contract.written` through the delivered capsule runtime and a capsule refusal refuses the whole write with zero bytes. | F-7, EVT-CONTRACT-WRITTEN, F-10 |
| AC-F7-5 | **Given** a change with a contract and no plan artifact, **when** the delivered plan-artifact seam resolves its plan, **then** it synthesizes the DM-10 model from the contract's `work` section and its `ok: true` read returns `origin: "contract-projection"` with `artifact: {kind: "yaml", path: "chg-<ref>-contract.yaml"}`, so the commit primitive and `phase complete` can name the projection; once a contract exists it wins — the plan artifact is read only when no contract exists, so a migrated change's leftover plan is never its scope source; the disclosure rides its named carriers and no others — `CommitStagingPlan.scopeSource` and `CommitEnvelopeData.degradedScope` read `"contract-projection"`, and the completion discloses the same value on its own branch — `PhaseCommitData.scopeSource` on a landed completion, which flattens its commit evidence to the top level and has no `commit` block, and `PhaseCommitData.commit.scopeSource` on a recovered or aborted completion, both being the same optional `CommitScopeSource` — while `lint plan` and the ceremony tier consume the same projection and report their own verdict with no staging field; a lifecycle completion's staging set is the mapped plan-phase scope union the change folder, so `specification`, `test_planning` and `delivery_planning`, for which the projection adds no plan phase, stage the change folder including the pm-notes transition that completion writes, and `delivery` stages the contract's `work` paths union the change folder, while an untracked path outside both is excluded as `stray` and disclosed in `untrackedNotStaged`; the five prompt surfaces `pm.md` (DoD step 9), `coder.md`, `run-plan.md`, `reviewer.md` and `doc-syncer.md` read the contract through the same projection and are edited in phase 11 through `@toolsmith`, with one test case per prompt rule; the bridge is proven end to end in a temporary repository by a synthetic contract-only change that adds a file. | F-7, F-10, DM-10, DEC-22 |

### 17.8 `contract show` and the diff (F-8)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F8-1 | **Given** `contract show <ref>`, **then** it renders the goal, criteria, facts, decisions, proofs, work and flags for a person; **given** `--since-revision <n>`, **then** it adds the sections and classifications recorded since that revision. | F-8, DM-1 |
| AC-F8-2 | **Given** the repository root, **then** `.gitattributes` marks `-diff` and `linguist-generated` for the contract and the two re-emitted stored contract examples only; it does not mark the capsule event log, the open-items file or the memory candidates, because the event log and the open-items file are reviewed as they are; a pull-request diff collapses the marked files and the rendered contract is the review surface. | F-8, DM-1, DM-8 |
| AC-F8-3 | **Given** a stored contract written in the compact form, **when** `contract show` renders it, **then** the rendering makes the defaults explicit — a path's effective access and edit, a step's inherited phase paths, and a cited command's definition once — and changes no stored byte. | F-8, F-1, DEC-11, DM-1 |

### 17.9 Agents, seats and inventory (F-9)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F9-1 | **Given** `.opencode/agents/`, **then** `contract-author.md` and `acceptance-author.md` are present, `spec-writer.md` and `plan-writer.md` are absent, and `test-plan-writer.md` is absent under its old name because it is renamed to `acceptance-author.md`, which carries the acceptance-author prompt and ships no test-plan artifact; the roster is 25 − 3 + 2 = 24, and the per-agent memory map gains the rows of both new roles. **Given** `.opencode/commands/` and the command inventory, **then** `write-spec`, `write-test-plan` and `write-plan` are retired because each binds a retired agent and no check validates that target, a `/write-contract` command delegates to the contract author, no command definition binds a retired agent, and `AGENTS.md` and `.opencode/README.md` agree with `.opencode/commands/`. | F-9, DEC-13 |
| AC-F9-2 | **Given** both `.jaiship/config.yaml` profiles, **then** the `spec-writer`, `plan-writer` and `test-plan-writer` seat rows are removed and `contract-author` and `acceptance-author` are present, so each map is complete at 24 entries; `contract-author` carries the `plan-writer` binding and `acceptance-author` the `test-plan-writer` binding. | F-9, DEC-12, DM-9 |
| AC-F9-3 | **Given** the roster pins — `tests/structure/provider-policy-adoption-reference.test.ts`, `tests/fixtures/agent-permissions/roster.json`, `tests/fixtures/seat-binding/golden/status-seats.json`, `tests/golden/dispatch-status-seats.test.ts`, `tests/behaviour/seat-binding-set.test.ts`, `tests/checks/harness-seat-binding-invariant.test.ts`, `tests/checks/ci-checks.test.ts` and `tests/checks/prompt-conformance.test.ts` — **then** each moves from 25 to 24 in the same change; no agent definition carries a model literal, and `.opencode/opencode.jsonc` plus the profile seat remains the only binding path. | F-9, NFR-13, DM-9 |
| AC-F9-4 | **Given** the prompt-required set, **then** `contract` (34th) and `preflight` (35th) join it in the phase that composes each of them, with `sync` 36th and last, so the count and tail pins move twice — 34 → 35 when `contract` is composed, then 35 → 36 when `preflight` is; the byte-compared alias baseline and the mutant controls move in the same change; each new family has a reference page under the M6 page root with `--help` and `--version`, and the inventory lists it. | F-9, NFR-16, DEC-5 |
| AC-F9-5 | **Given** the source agent change, **then** the generated `.ados-claude/` plugin is regenerated in the same change and CI reports it current; `AGENTS.md` and `.opencode/README.md` no longer list the retired writers and do list the contract author and the acceptance author. **Given** the milestone prompt check, **then** the milestone rule's carrier has moved to `contract-author.md` without weakening: the contract author writes `milestone` as the tracker milestone title verbatim when the ticket carries one, equal to the pm-notes value, uses the existing `none` exemption only when the ticket carries none, and never invents one; the milestone prompt check reads the new definition instead of the retired `spec-writer.md`, and PDR-0005 is unchanged with no amendment routed. | F-9, NFR-13 |
| AC-F9-6 | **Given** the prompt-conformance fixtures, **then** the retired writer literals move to the stale/forbidden sets, the allowed-commands and lifecycle lists name the `contract` family and `preflight`, and the scans are green. | F-9, NFR-16 |

### 17.10 Migration and compatibility (F-10)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F10-1 | **Given** a change folder on an earlier shape, **when** the new version reads it, **then** the specification, test plan, plan and ledger are read through the compatibility projection; **given** a write to an earlier file, **then** it is refused `change.file.legacy` and no command converts a change behind its lane. | F-10, DM-7, NFR-14 |
| AC-F10-2 | **Given** a change in flight on the earlier files, **then** it can finish: reads work, progress is an event over either set of files, and the earlier files are never rewritten by the tool. | F-10, NFR-14 |
| AC-F10-3 | **Given** `state migrate`, **then** it converts in one commit whose parent commit is the backup — the commit that already carries the earlier-shape files; the migration reads the working tree, and that parent is the backup when the tree is clean over the earlier files — and no additional empty backup commit is created, because the tool never mutates those files; it changes no value, refuses to drop content with `change.migrate.loss` naming the fact with no home, and is idempotent; `--dry-run` prints the mapping. | F-10, DEC-16, NFR-14 |
| AC-F10-4 | **Given** the compatibility reader, **then** it is removed only when the tool reports that no open change uses the earlier files; no fixed period applies, and the removal is a later change with that report attached. | F-10, NFR-14 |
| AC-F10-5 | **Given** this change's own delivery, **then** it is written on today's specification, test plan and plan, its change folder is readable through the compatibility projection, and the contract it installs governs later changes. | F-10, DEC-20, NFR-14 |

### 17.11 The interim light card and documentation (F-11, F-12)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-F11-1 | **Given** a light change before T4, **then** the PM writes the card only when the ticket carries a typed block or a complete diagnosis and the change is expected to fit one phase; otherwise the PM invokes the contract author, whose recorded role on the first write is the commit primitive's `Role:` trailer value `contract-author` (the `contract.written` payload is closed and carries no role), and "the author" in this spec means that recorded role. | F-11, DEC-15 |
| AC-F11-2 | **Given** a ticket with a typed block, **then** the tool checks that every check in the block has an obligation, and a missing one is a preflight miss. | F-11, F-5, DM-2 |
| AC-F12-1 | **Given** a change that reconciles current-truth documents, **then** `goal.docs` names them or is `none`; the preflight proposes candidates and the author writes the value; a `fix` carries none unless the documents were wrong and a `behavior-change` always carries one. | F-12, DEC-14, DM-2 |
| AC-F12-2 | **Given** a new or changed current-truth page under `doc/spec/**`, **then** it gains its `forbidden-literals.registry.json` entry and its `doc/00-index.md` row in the commit that carries it; **given** an M6 command reference page, **then** it gains its registry entry and its help-coverage inventory row in the commit that carries it and takes a `doc/00-index.md` row only when it is current truth; the registration step writes no page body. | F-12, NFR-16 |
| AC-F12-3 | **Given** the identifier register's `scan.contracts`, **then** this change populates it with the contract files, the lint reads them, a missing declared contract is a scan finding, and the identifier lint reports 0 findings. | F-12, F-3, NFR-9 |

### 17.12 Cross-cutting: the ticket's Done-when (AC-G1-3 through AC-G1-11 and AC-G1-13 are traceability roll-ups)

| ID | Criterion | Linked |
|----|-----------|--------|
| AC-G1-1 | **Given** the ticket's "three documents become one a fraction of the size", **when** the change lands, **then** the in-change mechanics are present: one contract file, one author, the two writers retired, the schema-validated compact-form examples, and no separate test plan or plan for a change after this one. | F-1, F-9, G-1 |
| AC-G1-2 | **Given** the ticket's artifact-line target, **then** it is measured after merge over the pilot: the study's 461 and 3,470 medians become ≤ 230 and ≤ 1,735; this is a post-merge observation and a DoD observation, not an in-change assertion. | F-1, F-9, G-1 |
| AC-G1-3 | **Given** the ticket's "the mechanical half of readiness failures is caught before any reader", **when** a contract with a missing path, an anchor that does not resolve, a version that does not exist, a command off the allowlist, a gate that does not exist or an unpinned criterion is checked, **then** AC-F4-2, AC-F5-1, AC-F5-2, AC-F5-3, AC-F5-5 and AC-F5-6 pass and the deterministic mechanical `RFIND-` is returned before a reader is invoked. | F-4, F-5, G-5 |
| AC-G1-4 | **Given** the ticket's "one author", **then** AC-F9-1, AC-F9-2 and AC-F9-3 pass: the contract author and the acceptance author exist, the specification writer and the plan-writer are retired, and the roster and seats agree. | F-9, G-8 |
| AC-G1-5 | **Given** the ticket's identifier rules, **then** AC-F3-1 through AC-F3-5 pass: creation carries no durable identifier, the tool returns one mapping, an update names an existing identifier, two digits apply, `PH-01-S02` is cited in full, and the register is the only parse seam. | F-3, G-3 |
| AC-G1-6 | **Given** the ticket's command family, **then** AC-F2-1 through AC-F2-7 pass: `set` prints the form with no file, `add` takes one item or a list, `revise`, `classify`, `show` and `ids` behave as declared, and no command is interactive. | F-2, G-2 |
| AC-G1-7 | **Given** the ticket's lint and preflight, **then** AC-F4-1, AC-F5-1 through AC-F5-8 and AC-F6-1 through AC-F6-3 pass, including the preflight re-run at admission. | F-4, F-5, F-6, G-4, G-5, G-6 |
| AC-G1-8 | **Given** the ticket's write transaction, **then** AC-F7-1 through AC-F7-5 pass: a refused write leaves no bytes, a stale identifier fails with the identifiers that exist and the next allowed command, an idempotent retry returns the same allocation, and a contract-only change reaches its scope through the projection. | F-7, G-7 |
| AC-G1-9 | **Given** the ticket's `contract show` and the tool-written file marking, **then** AC-F8-1 and AC-F8-2 pass. | F-8, G-2 |
| AC-G1-10 | **Given** the ticket's migration statement, **then** AC-F10-1 through AC-F10-5 pass: a change in flight on the earlier files finishes, a migration refuses to drop content and names what has no home, and the compatibility reader goes only on evidence. | F-10, G-9 |
| AC-G1-11 | **Given** the ticket's agent-inventory statement, **then** AC-F9-1 through AC-F9-6 pass: both profile seat maps are complete at 24 with the inherited bindings, every roster pin moves 25 → 24, the memory map, the prompt and help inventories and the regenerated plugin agree, and the retired literals are in the stale/forbidden sets. | F-9, G-8 |
| AC-G1-12 | **Given** the ticket's "no lifecycle rename", **then** the eleven phase names and the `phase` family are byte-identical to the delivered ones, and no document in this change claims a rename. | G-10, NG-6 |
| AC-G1-13 | **Given** decision 43's compact stored form, **then** AC-F1-6 through AC-F1-10 pass: each of the four rules is a schema rule the lint enforces, both stored examples are re-emitted with every identifier preserved, and their line counts are recorded as measured figures. | F-1, DEC-11, G-1 |
| AC-G1-14 | **Given** Appendix F, **then** the `change` kind holds the nine delivered rows unchanged plus the sixteen new rows this change adds, twenty-five in total; every new row names its producer — `lint change`, `preflight`, the contract write transaction or `state migrate` — or, for `change.map.protected` and `change.map.narrowed`, its declared T4 deferral with the map read verified-empty; `change.role.forbidden`, `change.file.legacy` and `change.migrate.loss` are new rows with a named producer. | F-2, F-4, F-7, F-10, NFR-15 |

**Definition of done and roll-ups.** The definition of done passes on the in-change criteria — 75 at v1.3, 77 after the two criteria added in v1.4 — and AC-G1-2 is excluded as a recorded post-merge observation closed by the pilot, recorded in the change's measurement row and the pilot retrospective, not at DoD. AC-G1-3 through AC-G1-11 and AC-G1-13 are traceability roll-ups: they restate criteria owned elsewhere and are not independently testable, so the ledger counts the underlying criteria once.

## 18. ROLLOUT & CHANGE MANAGEMENT (HIGH-LEVEL)

- **Delivery order.** (1) The contract types, the machine schema with its compact-form rules, and the re-emitted examples with their CI validation; (2) the identifier allocation and the compatibility projection; (3) the `contract` family and its write path under T1's transaction; (4) `lint change` and its codes; (5) the command policy and `preflight`; (6) `contract show`, the form and `.gitattributes`; (7) the agent change — contract author and acceptance author added, two writers retired, the two seat maps, the roster pins, the prompt surfaces, the memory map and the generated plugin; (8) the `scan.contracts` population and the current-truth reconciliation.
- **Versioning.** The change touches the workspace packages, so it carries a changeset under lockstep versioning; `version_impact: minor` because the additions are backward-compatible features.
- **Repository-invariant obligations.** A new TypeScript check under `scripts/checks/` is a named member of the aggregate `pnpm check` chain and a CI job, or it lives in a subdirectory, because the CI topology check rejects an unnamed `scripts/checks/*.ts`. The schema-example validation is a named check. Any new Markdown fixture is in the formatter's scope and is formatted in its own verify line.
- **Documentation registration ordering.** `@doc-syncer` authors the current-truth pages in the working tree during `system_spec_update` and does not commit them alone; the registration step adds the `forbidden-literals.registry.json` entry of every new or changed current-truth page under `doc/spec/**` and its `doc/00-index.md` row in the commit that carries the page, while an M6 command reference page gains its registry entry and its help-coverage inventory row in the commit that carries it and takes an index row only when it is current truth; the registration lands before `phase complete system_spec_update`. No committed tree exists with a page unregistered or a registry entry for an absent page; the registration step writes no page body.
- **Merge model.** One pull request to `main-tools`; one squash merge; the change branch commits through the typed lifecycle.
- **Adoption.** Changes after this one are written as a contract by the contract author; a change already in flight finishes on the earlier files through the compatibility reader. The readiness gate and the reviewer keep running on the one contract, so no check is lost while the process changes.
- **No silent scope change.** The bundles, the batch transaction, the evidence vault, the conflict verdict and the token budget stay out; the T3/T4/T5 producers are a declared dependency, not a claim of this change.

## 19. DATA MIGRATION / SEEDING (IF APPLICABLE)

- **Earlier change files.** No automatic conversion. A change in flight keeps its specification, test plan, plan and ledger until it lands; the compatibility projection reads them; the tool never writes them. `state migrate` is the only conversion and it refuses to drop content, names a fact with no home, changes no value and is idempotent. This change's own folder is on the earlier shape and exercises the read.
- **Contract.** No data migration for the contract: it is a new shape written only by the new commands.
- **Stored examples.** The small and large contract examples are re-emitted in the compact form by this change; every identifier is preserved (0 renumbered, 0 dropped), both validate in CI, and their before-and-after line counts are recorded as measured figures. The small card's 222 lines move toward the decision's target of about 100; the large example's 515 lines reduce with no target beyond the reduction. The open-items and handover schemas and examples are out of scope: handovers do not exist until T3 and open items have no JSON Schema in this change; T3 owns them.
- **Identifier register.** This change populates `scan.contracts` with the contract files; no prefix row moves, no identifier is renumbered, and the lint replays the change at 0 findings.
- **Agent seats.** The two profile seat maps are seeded by inheritance, not by a model choice: `contract-author` takes the `plan-writer` row's model, pacing class and capability, and `acceptance-author` takes the `test-plan-writer` row's. Both maps remain complete at 24. Retuning a seat afterwards is the owner's.
- **Retired agent files.** `spec-writer.md` and `plan-writer.md` are deleted; `test-plan-writer.md` is renamed to `acceptance-author.md`, carrying the acceptance-author prompt and shipping no test-plan artifact, so the roster arithmetic is 25 − 3 + 2 = 24. The generated plugin is regenerated from the new source; the prompt and help inventories move in the same commit.
- **`.gitattributes`.** Created at the repository root with the contract and the two re-emitted stored contract examples marked `-diff` and `linguist-generated`; the capsule event log, the open-items file and the memory candidates are not marked, because the event log and the open-items file are reviewed as they are. It adds no data and rewrites no artifact.
- **Current-truth documentation and its registration.** The updated pages are authored by `@doc-syncer` in the working tree and are not committed alone; the registration step adds the `forbidden-literals.registry.json` entry of every new or changed current-truth page under `doc/spec/**` and its `doc/00-index.md` row in the same commit, while an M6 command reference page gains its registry entry and its help-coverage inventory row and takes an index row only when it is current truth; the registration lands before `phase complete system_spec_update`, and it writes no page body. `feature-change-write-transaction.md` is reconciled for the expanded writer-role enum in this phase.
- **Legacy templates.** `doc/templates/change-spec-template.md`, `test-plan-template.md` and `implementation-plan-template.md` stay as the legacy-shape reference the compatibility reader documents; they are reconciled, not deleted, in the documentation phase.

## 20. PRIVACY / COMPLIANCE REVIEW

- **No non-public content.** The change is open-source product work: no non-public name, design, timing or data appears in committed content.
- **Host-local and untrusted input.** A ticket's typed block is read through the tracker primitive and degrades visibly; no raw carrier, host path or credential is persisted.
- **No absolute host paths.** The contract, a finding, a preflight result and an event carry refs, repository-relative paths, identifiers, counts and one-line summaries, never a host path.
- **Secret scan.** Every persisted string is scanned; a hit refuses the write with `change.secret.detected`, names the field and never echoes the value.
- **Training-data and transcript boundary.** No prompt, transcript, diff, tool output or evidence body enters a contract, a finding or an event.
- **Owner gates.** A secret, a deletion, or a CI workflow or test configuration on an obligation watchlist remains an owner gate with no default (decision 61).

## 21. SECURITY REVIEW HIGHLIGHTS

- **The one author cannot be bypassed silently.** The proof section is writable only by the author; another role is refused and the refusal is visible; a stored file that does not re-emit its committed bytes is `change.canonical.diverges`.
- **The command surface is confined.** The allowlist is read from the merge base and cannot be widened by the change; no shell, a `cwd` inside the worktree, a credential-free environment, egress denied by default, no raw API, a payload cap, a tracked origin and a mirrored CI job; the reviewer sees every command and its result.
- **The write is atomic and attributed.** The lock, expected revision, state generation, idempotency key, committed-blob comparison, canonical emission and stage-only-written rule make a hand edit, a concurrent write and a replay visible and refused; the commit trailer proves attribution by convention, not identity.
- **The register is the only grammar.** No catalog rule, width, scope value or exemption is a constant; a second parse is forbidden.
- **No model call.** The lint, the preflight and the contract writes call no model, resolve no provider and read no network; the artifact commit is derived deterministically.
- **Bounded input.** The ref grammar, the section vocabulary, the identifier forms, the byte caps and the note count are validated before any read or write.

## 22. MAINTENANCE & OPERATIONS IMPACT

- A new command family (`contract`) and a new command (`preflight`) join the command inventory, the help surface and the reference pages; the prompt-required set grows to 36 and must stay green.
- The contract schema, the identifier forms and the preflight checks are contract data; a change is a schema or data edit plus a test and a spec update, never a second parser.
- The command-policy allowlist is per-repository data in `.jaiship/config.yaml`; a new allowed vector is a reviewed configuration change, and a change can never widen its own allowlist.
- The compatibility projection is a read-edge seam; it is removed by a later change on the evidence the tool reports, with no date.
- The agent roster, the two seat maps and the generated plugin are one inventory; a future role change moves all three and the pins together.
- The lock file lives under the host-local state area; it is never committed and never a change artifact.

## 23. GLOSSARY

| Term | Definition |
|------|------------|
| Contract | `chg-<ref>-contract.yaml`, the tool-written artifact of one change with seven typed sections. |
| Section | One of `goal`, `criteria`, `facts`, `decisions`, `proofs`, `work`, `flags`. |
| Form | The schema-generated template `contract set` prints when given no file; it carries no identifier and is filled outside the change folder. |
| Creation / update | A creation carries no durable identifier and returns one mapping; an update names an existing identifier and is never renumbered. |
| Temporary alias | One local label, valid only inside one atomic write, that lets two new items reference each other before the tool allocates. |
| Proof / obligation | `PROOF-`, the link from a criterion to what proves it, naming an observable and a predicate. |
| Preflight | The tool check before any reader and at admission: citations, versions, gates, commands, literals and obligations. |
| Command policy | The allowlist, no-shell, confined-cwd, credential-free, egress-denied, payload-capped, origin-bearing rule for every cited command. |
| Compatibility reader | A read-only projection of a change in flight's specification, test plan, plan and ledger into the contract's read model. |
| Legacy file | An earlier-shape file a change in flight carries; the tool never writes it (`change.file.legacy`). |
| Contract author | The one agent that writes the contract; replaces the specification writer and the plan-writer. |
| Acceptance author | The former test-plan-writer, invoked only by the `security` and `data` flags to write acceptance tests first. |
| Seat inheritance | The initial binding of `contract-author` to the `plan-writer` seat and `acceptance-author` to the `test-plan-writer` seat. |
| Compact form | Decision 43's stored shape: one line per path, paths listed once, a command defined once, two lines per fact and decision. |

## 24. APPENDICES

### A. Command surface added or changed

| Command | Effect |
|---------|--------|
| `contract set <ref> [--from-file] [--section]` | The author's first write, or the form with no file. |
| `contract add <ref> --section <id> --from-file <item or list>` | Appends one item or a list; a creation returns its identifier; `--id` is an update. |
| `contract revise <ref> --reason <text> [--finding] --from-file` | A new revision, identifiers kept, superseded items marked. |
| `contract classify <ref> [--confirm] [--remove <flag> --reason]` | Writes only the flags section; raises no content revision. |
| `contract show <ref> [--since-revision <n>]` | Renders the contract and what changed since a revision. |
| `contract ids <ref>` | Prints every identifier with kind, status, home and minting revision. |
| `lint change <ref>` | The nine-step lint over the one file. |
| `preflight <ref>` | The citation, version, command, gate, literal and obligation checks; exit 1 on a miss. |
| `state migrate <ref> [--dry-run]` | Converts a change in flight; refuses to drop content. |

### B. The seven sections

| # | Section | Holds |
|---|---------|-------|
| 1 | `goal` | One statement; `docs: none` or a list; scope in; interface items; non-goals. |
| 2 | `criteria` | `AC-` examples, properties or tables, few. |
| 3 | `facts` | `VFACT-` with how each was checked: a path and anchor, a command, a version. |
| 4 | `decisions` | `DEC-` taken, `ALT-` rejected, `OQ-` with a default. |
| 5 | `proofs` | `PROOF-` per criterion, an observable and a predicate; tests by their own identifier. |
| 6 | `work` | `PH-` phases and `PH-01-S02` steps, paths, verify commands, dependency graph, optional `executor`, and the `leases`, `weightClass` and `doneArtifacts` scheduler fields, which the DM-10 projection passes through unchanged; handover. |
| 7 | `flags` | The eight enumerated flags, removed proposals with reasons, `RSK-`. |

### C. The lint's ordered steps and codes

| # | Step | Codes it can raise |
|---|------|--------------------|
| 1 | Parse and schema | `change.schema.invalid`, `change.budget.exceeded` |
| 2 | Identifiers | `change.id.duplicate`, `change.ref.unresolved`, grammar findings |
| 3 | The proof join | `change.coverage.missing`, `change.obligation.unpinned`, `change.phase.title.invalid` |
| 4 | Paths | `change.paths.out-of-scope` and `change.paths.unmodified` (declared paths plus the diff); `change.paths.undeclared` is a warning. `change.map.protected` and `change.map.narrowed` are declared now and become reachable only when T4's surface map exists; the map read reports verified-empty until then. |
| 5 | Commands | `change.command.not-allowed` |
| 6 | Secrets | `change.secret.detected` |
| 7 | Shape | An escalation recorded, not an error |
| 8 | Provenance | `change.provenance.missing`, `change.canonical.diverges` |
| 9 | Measures | Warnings only |

### D. The preflight checks

| Check | A miss is |
|-------|-----------|
| Every cited `VFACT-` path and anchor exists | a mechanical `RFIND-`, exit 1 |
| Every cited version exists | a mechanical `RFIND-`, exit 1 |
| Every cited command runs once under the policy and meets its expectation | a miss; an off-allowlist vector is `change.command.not-allowed` |
| Every literal in the injected changed-literal set is searched across repository, tests, CI and docs | a report with every occurrence |
| Every named gate exists in the CI configuration | a mechanical `RFIND-`, exit 1 |
| Every criterion has a `proofs` entry | a mechanical `RFIND-` of category `coverage`, exit 1 |
| Every check in a ticket's typed block has an obligation | a mechanical `RFIND-` |
| A pass writes no artifact byte; the run is one non-gating `gate.outcome` under the `verify` writer | — |

### E. The seat change

| Profile map | Before | After |
|-------------|--------|-------|
| `delivery.seats` | 25 seats including `spec-writer`, `plan-writer`, `test-plan-writer` | 24 seats; `contract-author` on the `plan-writer` binding, `acceptance-author` on the `test-plan-writer` binding |
| `paid.seats` | 25 seats including the three | 24 seats; the same inheritance |
| Roster pins | 25 | 24, each changed in this change |
| Model literals | 0 | 0; the binding stays `.opencode/opencode.jsonc` plus the profile seat |

### F. The sixteen `change` rows this change adds

This change adds sixteen rows to the `change` kind. The nine delivered rows — `change.file.diverges`, `change.canonical.diverges`, `change.schema.invalid`, `change.revision.stale`, `change.generation.stale`, `change.lock.busy`, `change.decision.unknown`, `change.repair.unsafe` and `change.repair.not-needed` — are unchanged and are not listed here, so the kind goes from nine rows to twenty-five. Each new row names its producer; the two surface-map rows name their declared T4 deferral and report verified-empty until then, so NFR-15 is satisfiable in this change rather than deferred.

| Code | Meaning | Producer in this change |
|------|---------|-------------------------|
| `change.ref.unresolved` | A reference resolves to nothing. | `lint change`, step 2 (AC-F4-5) |
| `change.id.duplicate` | An identifier is minted twice or a number reused. | `lint change`, step 2 (AC-F4-5) |
| `change.coverage.missing` | A criterion has no obligation, or a phase/step has no path or verify command. | `lint change`, step 3 (AC-F4-2) |
| `change.obligation.unpinned` | An obligation names no observable or no predicate. | `lint change`, step 3 (AC-F4-2) |
| `change.phase.title.invalid` | A phase title is not a verb phrase with an object. | `lint change`, step 3 (AC-F4-2) |
| `change.paths.out-of-scope` | The diff touches a path outside the change's declared scope. | `lint change`, step 4, against declared paths and the diff |
| `change.paths.unmodified` | A declared write path is unchanged. | `lint change`, step 4, against declared paths and the diff |
| `change.map.protected` | The diff touches the surface map or another protected path without the flag or sign-off. | Declared now; reachable only when T4's surface map exists; the map read is verified-empty until then |
| `change.map.narrowed` | The diff narrows a surface-map pattern. | Declared now; reachable only when T4's surface map exists; the map read is verified-empty until then |
| `change.command.not-allowed` | A cited command is off the allowlist or names no known gate / existing test path. | `lint change` step 5, `preflight`, and the command policy (AC-F4-3, AC-F5-3, AC-F6-2) |
| `change.secret.detected` | A persisted string holds a secret; the field is named. | `lint change` step 6 and every write (AC-F4-4) |
| `change.provenance.missing` | A commit touched a stored file without the trailer, or `generatedBy` is absent or unknown. | `lint change`, step 8 (AC-F4-5) |
| `change.budget.exceeded` | A file is over its byte cap, or a handover entry over 1 KB. | `lint change` step 1 and every write (AC-F1-3, AC-F4-5) |
| `change.role.forbidden` | The role may not run this command; T1's transaction lists the check, and this change ships the row and the first refusal that raises it. | The contract write transaction's role check (AC-F2-6) |
| `change.file.legacy` | A write to a file a change in flight carries. | The contract write transaction (AC-F7-4, AC-F10-1) |
| `change.migrate.loss` | The migration would drop content; it names what has no home. | `state migrate` (AC-F10-3) |

### G. Compatibility matrix

| Shape in a change folder | Read by | Written by | Until |
|---|---|---|---|
| The contract | Every version from T2 | Every version from T2 | Stays |
| The typed open items and handovers | Every version from T1/T3 | The same versions | Stays |
| A separate specification, test plan and plan | The compatibility reader from T2 | No version from T2 | The last open change on them lands |
| A hand-written ledger | The compatibility reader from T1 | No version from T1 | The last open change on it lands |

A folder holding both a contract and a leftover plan reads the contract: once a contract exists it wins, the plan artifact is read only when no contract exists, and a migrated change's leftover plan is never its scope source.

### H. The compact stored form (decision 43)

| # | Rule | How the lint enforces it |
|---|------|--------------------------|
| 1 | A path is one line; a bare path means write with `edit: modify`, and `access: read`, `edit: add` or `edit: delete` appears only when it differs. | Refuses a path split across lines and a redundant default. |
| 2 | A step takes its phase's paths unless it declares its own, so a one-step phase lists its paths once. | Resolves each step's effective path set and refuses a step outside its phase. |
| 3 | A command is defined once: by name in the repository configuration for a standard gate, otherwise once in the contract; every other mention cites it by name or identifier. | Resolves every citation and refuses a second inline copy whose vector or expectation disagrees. |
| 4 | A verified fact and a decision take two lines each, with the fact's check and the decision's choice as one inline mapping on the second line. | Refuses a fact or decision that needs more than two lines unless its prose moves to a declared note. |

Compaction changes how a path, a command and a fact are written, never which identifier an item has. The two stored examples are re-emitted in this form with every identifier preserved; their line-count movement is recorded as a measured figure (small card 222 lines before, target about 100 after; large example 515 lines before).

## 25. DOCUMENT HISTORY

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-12-03 | `@spec-writer` | Initial specification for GH-435 (structured change artifacts, T2). |
| 1.1 | 2026-12-03 | `@spec-writer` | PM validation corrections: #418 and #445 named accurately; the machine schema narrowed to `change.contract.v1` with the two stored contract examples validated in CI (open-items and handover schemas deferred to T3); OQ-1 closed by DEC-5 rather than left doubly stated; the surface-map codes declared unreachable until T4 with the map read verified-empty; Appendix F restated as the sixteen new `change` rows, 9 → 25 in total, each with a named producer or a declared T4 deferral; AC-G1-14 added. |
| 1.2 | 2026-12-03 | `@spec-writer` | PM resolution of three test-plan contradictions: `test-plan-writer.md` is renamed to `acceptance-author.md`, so the roster is 25 − 3 + 2 = 24; a preflight pass writes no artifact byte while the gate runtime appends exactly one non-gating `gate.outcome` whose refusal is disclosed beside the unchanged verdict; the changed-literal set is the preflight's injected input derived from the declared paths and the diff, never a contract field; the version check uses an injected version resolver. |
| 1.3 | 2026-12-03 | `@spec-writer` | Delivery-planning consequences: `write-spec`, `write-test-plan` and `write-plan` retire in favour of `/write-contract`, no command definition binds a retired agent, and the command inventory agrees; the milestone rule's carrier moves to `contract-author.md` and the milestone prompt check reads the new definition; an already-installed host keeps the retired definitions because the installer deletes nothing, with removal proposed to the owner as a follow-up; `AC-F9-4` states the prompt-required pins move twice, 34 → 35 → 36. |
| 1.4 | 2026-12-03 | `@spec-writer` | DoR iteration-1 remediation: the lint and preflight runs reuse the delivered `gate.outcome` under the `verify` writer (no new kind, no envelope change); a contract-as-scope bridge lets a contract-only change commit and run the four lifecycle phases (AC-F7-5, DM-10); an `executor` criterion (AC-F1-11); the writer-role channel gains `contract-author` and `acceptance-author`; the contract milestone keeps the delivered rule and PDR-0005 is unchanged; the lint and preflight return a deterministic mechanical `RFIND-` in the envelope and store no finding (durable findings are T4); the DoD count and roll-up labelling are stated; NG-11 covers the uninstaller; the light card's author is the recorded `contract-author` role; `AC-F8-2` enumerates the marked files; `AC-F1-10` asserts only the recorded counts; the legacy templates stay. |
| 1.5 | 2026-12-03 | `@spec-writer` | DoR iteration-2 remediation: the contract projection is the plan source at the delivered `plan-artifact` seam, with the complete synthesized read model and the contract-wins rule (DEC-22, DM-10, AC-F7-5, §8.5, Appendix G); the five prompt surfaces that read the plan by name read the contract through the projection and are edited through `@toolsmith`; the delivered capsule's gating rule and five producer kinds replace the sourced "six gating appends"; the recorded role is the commit `Role:` trailer, not the closed `contract.written` payload; the mechanical `RFIND-` derivation and collision rule are stated and NFR-12 scoped to stored identifiers; the current-truth and M6 reference page registration obligations are split (AC-F12-2); the checklist reaches AC-F7-5; Appendix D says "a miss"; AC-G1-13 is labelled a roll-up. |
| 1.6 | 2026-12-03 | `@spec-writer` | DoR iteration-3 remediation: DM-10 gains an implementable field table verified against `plan-validate`, `ceremony-tier`, `plan-artifact`, `ceremony-tier-context` and `commit`; `tier.name` derives from the pm-notes variant, `tier.phases` are canonical 1..11 indices, and `schemaVersion`, title, scope, `leases`, `weightClass` and `doneArtifacts` are defined; staging discloses `degradedScope: "contract-projection"` with the commit type widened; the four lifecycle phases' scope mapping is explicit; the scheduler and queue are withdrawn as consumers and a contract-only change queues as `plan-absent`; the typed transaction's `change.classified` and `contract.written` are the gating exception; §16's commit primitive is Updated; `dod_check` leaves the tool-reader list; the unsourced producer count is replaced by delivered names. |
| 1.7 | 2026-12-03 | `@spec-writer` | DoR iteration-3 follow-up: §16's plan-source row now names exactly the commit primitive, `phase complete`, `lint plan` and the plan verdicts, the ceremony tier and the five named prompt surfaces, and states that the scheduler and the queue are not consumers (the queue reads its injected `plans: {}`, so a contract-only change resolves `plan-absent`); the row no longer claims `dod_check`, the scheduler and the queue as consumers, which v1.6's DM-10, DEC-22 and §8.5 had already withdrawn. |
| 1.8 | 2026-12-03 | `@spec-writer` | DoR iteration-4 remediation: the disclosure gains a named carrier per surface and no other — `COMMIT_SCOPE_SOURCES`/`CommitScopeSource` and `CommitStagingPlan.scopeSource` gain `"contract-projection"`, `CommitEnvelopeData.degradedScope` widens to `"plan-absent" \| "contract-projection"` while the envelope gains no `scopeSource`, `PhaseCommitData.commit` gains the optional `scopeSource`, and `PlanArtifactRead` gains `origin` (`"plan-artifact" \| "contract-projection"`) with the projected read naming `chg-<ref>-contract.yaml`; `lint plan` and the ceremony tier are scoped to consuming the projection and reporting their own verdict, carrying no staging field; the completion staging rule is restated as the mapped plan-phase scope union the change folder (no plan phase for `specification`/`test_planning`/`delivery_planning`, the contract's `work` paths for `delivery`, an untracked path outside both as the delivered stray) across DM-10, §8.5, DEC-22, §16 and AC-F7-5; DM-10's `tier`, `tier.phases`, `phases[].scope` and `doneArtifacts` rows now match `plan-validate`; the v1.7 row is relabelled as the iteration-3 follow-up it was. |
| 1.9 | 2026-12-03 | `@spec-writer` | DoR iteration-5 remediation: DM-10's staging paragraph attributes `commit.staging-blocked-untracked` to the standalone `commit` only, and states that a lifecycle completion in phase mode returns `no-pending-work` and lands its transition alone as a record-only completion, because the pm-notes transition it writes is in the change folder and therefore in its staging set, so the code is unreachable for a completion; DM-10 and §8.5 pin the seam's shape — `origin` is optional on the `ok: true` variant with an absent value reading `"plan-artifact"`, the eight existing `ok: true` test constructors keep their meaning, a projection reads `planPresent: true` with its projected phases, and the `scopeSource`/`degradedScope` derivations read the projection from `origin` rather than inferring it from `planPresent`. No AC added or removed (78). |
| 1.10 | 2026-12-04 | `@spec-writer` | Delivery-discovered refinement, not a new requirement: the completion's staging carrier is stated per branch. A **landed** completion flattens its commit evidence to the top level (`subject`, `stagedFiles`, `excluded`, `safety`) and has no `commit` block, so it carries `PhaseCommitData.scopeSource` (`"contract-projection"`, `"plan-phase"` or `"plan-absent"`); a **recovered/aborted** completion keeps its `commit` block and carries `PhaseCommitData.commit.scopeSource`; both are the same optional `CommitScopeSource`. DM-10's carrier table and its prose, §8.5, DEC-22, AC-F7-5 and §16's commit-primitive row are restated accordingly, replacing the "one field on one branch" wording; the delivered behaviour is unchanged in substance and pinned by `tests/behaviour/contract-scope-bridge.test.ts`, only the carrier name in the artefact was wrong. Every other disclosure rule stands (`CommitStagingPlan.scopeSource`/`scopeDegraded`, the widened `CommitEnvelopeData.degradedScope` with no `scopeSource` on the commit envelope, and `lint plan` and the ceremony tier carrying none). The DoR gate's READY verdict stands on v1.9 with this carrier clarified. No AC added or removed (78). |
| 1.11 | 2026-12-05 | `@spec-writer` | Record reconciliation from review iteration 3 (F-34, F-38), not a new requirement. F-34: `AC-F10-3`, `DEC-16` and `RSK-3` now state the delivered backup rule — the conversion commit's parent is the backup, the commit that already carries the earlier-shape files; the migration reads the working tree, and that parent is the backup when the tree is clean over the earlier files; no additional empty backup commit is created because the tool never mutates those files; the "refuses to drop content", "changes no value", "idempotent" and "`--dry-run` prints the mapping" clauses are unchanged. F-38: `DM-4` now states the delivered derivation — the `RFIND-` is deterministic per miss and issued in run order, and not guaranteed unique, not even within one report, because a same-change collision between two different misses is possible and not refused (the identifier is a display identity rather than a stored one); `NFR-12` is scoped to stored identifiers only, and the concurrent-runs-only disclaimer for the envelope-only `RFIND-` is removed. `AC-F3-4`'s allocation wording for the stored identifiers is unchanged. No AC added or removed (78). |
| 1.12 | 2026-12-05 | `@spec-writer` | In-place amendment of `DM-4`, `AC-F10-3`, `DEC-16` and `RSK-3` wording — the Q-4/F-38 restatements — authored for change GH-435 review iteration 5 (S-8), with no other change: `AC-F10-3`, `DEC-16` and `RSK-3` read "the migration reads the working tree, and that parent is the backup when the tree is clean over the earlier files", and `DM-4` reads "deterministic per miss and issued in run order, and not guaranteed unique, not even within one report"; the v1.11 row is corrected to narrate those cells as they now stand instead of the withdrawn "whose tree the migration reads" and "unique within one command envelope" wording. No requirement, acceptance criterion, test case, decision, risk or non-functional requirement is changed, and no AC is added or removed (78). |

---

## AUTHORING GUIDELINES

- **Sources.** The GitHub issue `juliusz-cwiakalski/agentic-delivery-os#435` and the planning-session summary; the design pack — `17-roadmap.md` (T2 and "Why this order"), `15-classification-and-rounds.md` ("One contract, one author, two readers" and "Identifiers"), `08-migration.md` ("Compatibility and migration"), `04-cli.md` ("The contract family", "The write transaction", "The command policy", "Provenance", "The error model"), `02-artifact-model.md` (the seven sections and identifiers), `03-schemas.md` (the contract schema, canonical emission, lint steps and codes, event kinds, the finding record), `14-review-decisions.md` (decisions 40, 43, 44, 45, 46, 49, 51, 52, 55, 56, 59, 66, 74, 75, 76), `09-open-points.md` (Q53 to Q55, Q58, Q60, Q61, Q63, Q64, Q69 to Q72 as answered), and `16-testing-in-a-change.md`; and the delivered current-truth pages named in §13.
- **Reconciliation.** The spec reads the delivered identifier register (`VFACT`/`RFIND` rows, the empty `scan.contracts`), the delivered write transaction and its nine `change` rows, the delivered capsule v2 with its `contract` writer and two `change.classified` producers, the delivered plan schema's scheduler fields, the delivered `phase` family and the delivered agent roster and seat table. It records the differences as decisions rather than restating the design pack, and it carries decision 43's compact stored form as a schema rule with re-emitted examples.
- **Constraints honoured.** The eleven lifecycle phase names and the `phase` family are untouched; decision 43's compact stored form is four schema rules with re-emitted examples; the contract 256 KiB cap is declared here while the open-items cap stays 128 KiB and the handover cap is T3's; a new agent's model comes only from the committed seat binding plus the profile seat; the lint, the preflight and the contract writes call no model; the register loader is the only parse seam; no absolute host path is written and the secret scan names the field, never the value.
- **Seat facts verified.** `.jaiship/config.yaml` declares two profiles with 25 seats each including the three retired writers; the pins in `tests/structure/provider-policy-adoption-reference.test.ts` and the seven roster fixtures named in §17.9 are moved from 25 to 24 in this change, and the inheritance of `contract-author` from `plan-writer` and `acceptance-author` from `test-plan-writer` is DEC-12.
- **Open items.** The six open questions each carry a default, so delivery proceeds without an answer.
- **No implementation tasks or step-by-step instructions.** Paths appear only as the seam, contract and artifact identities this specification must reconcile.

## VALIDATION CHECKLIST

- [x] `change.ref` matches the provided `workItemRef` (GH-435)
- [x] `owners` has at least one entry
- [x] `status` is "Proposed"
- [x] All sections present in order (1-25 + authoring guidelines + checklist)
- [x] ID prefixes consistent and unique (F-, AC-, NFR-, RSK-, DEC-, DM-, OQ-, G-, NG-, EVT-)
- [x] Acceptance criteria reference at least one F-/DM-/NFR-/EVT- ID and use Given/When/Then
- [x] NFRs include measurable values
- [x] Risks include Impact & Probability
- [x] Every ticket Done-when statement maps to an AC by name (AC-G1-1 through AC-G1-14; AC-G1-3 through AC-G1-11 and AC-G1-13 are traceability roll-ups counted once)
- [x] The artifact-line target is labelled a post-merge observation, with the in-change mechanics named
- [x] Migration and compatibility criteria are present (AC-F10-1 through AC-F10-5)
- [x] Agent-inventory criteria are present, including both seat maps at 24 and the inheritance (AC-F9-1 through AC-F9-6)
- [x] Documentation-registration criteria are present (AC-F12-2, AC-F12-3)
- [x] Write-transaction criteria this change consumes are present (AC-F7-1 through AC-F7-5)
- [x] Preflight criteria are present check by check, including a missing path, an off-allowlist command and an unpinned criterion (AC-F5-1 through AC-F5-8)
- [x] Decision 43's compact stored form is four schema rules with an AC each, and the re-emitted examples preserve every identifier with measured line counts (AC-F1-6 through AC-F1-10)
- [x] The machine schema covers `change.contract.v1` only; open-items and handover schemas are out of scope with T3 (AC-F1-2, DEC-2, DM-8)
- [x] Appendix F lists the sixteen new `change` rows (the nine delivered rows stay unchanged, 25 in total), each with a producer or a declared T4 deferral (AC-G1-14, NFR-15)
- [x] No TODO, placeholder or invented requirement
- [x] No implementation tasks or step-by-step instructions; paths are seam and contract identities only
- [x] Front matter validates per the front-matter rules
