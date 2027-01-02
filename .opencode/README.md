---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main/.opencode/README.md
---
# OpenCode Tooling (Repo)

Repo-local OpenCode agents, commands, and skills.

## Layout (This Repo)

- Agents: `.opencode/agents/*.md`
- Commands: `.opencode/commands/*.md`
- Skills: `.opencode/skills/<skill-name>/SKILL.md`
- Plugins: `.opencode/plugin/lane-containment.ts` (the committed lane containment plugin)

## Lane Containment Plugin

`.opencode/plugin/lane-containment.ts` is a committed OpenCode Plugin API v2 module (default export `{ id, setup(ctx) }`, factory `createLaneContainmentPlugin(boundMs)`) that carries the lane's shell and glob boundary and per-tool-call bound (TDR-0105). Its `permission.evaluate` hook is a best-effort textual path guard, not a sandbox: it refuses a `shell` command or `glob` pattern whose literal text names a path outside the declared directories with session-visible named messages `LANE_BOUNDARY(GH-468): shell command references an absolute path outside the worktree boundary` and `LANE_BOUNDARY(GH-468): glob pattern targets an absolute path outside the worktree boundary` (beside the traversal forms), each appending the first escaping token as ` (token: <token>)`; a slash-only token is classified by its command-segment neighbours as operator-like (left unchanged) or absolute rather than read as a path, braced `${HOME}` and `~<user>` home-relative forms are refused, and a token whose literal text looks like an absolute path is still read as a path and refused outside the declared directories (the token-read-as-a-path limit); it leaves ordinary commands and patterns unchanged. Its `tool.transform` wrapper bounds each tool call at 2,700,000 ms by default (`0` disables, the factory is the only override), composes `execCtx.signal`, and settles an over-bound call with `LANE_TOOL_CALL_BOUND(GH-468): <tool> call exceeded the <bound> ms tool-call bound`; the bound guarantees the session-visible error, not that the underlying work stopped. The installed harness (`opencode v2.6.7`) exposes eleven tools with no list tool, and the shell tool is named `shell`; the guard leaves a runtime-built path, a nested interpreter, obfuscation, a symlink and native code open. The plugin is not installed by the installer; it loads for every OpenCode session in a checkout that carries it.

## Conventions

- Naming: kebab-case; agent/command name = filename; skill name = folder name.
- Descriptions: frontmatter `description` stays short (usually 3-10 words).
- Commands: accept args via `$ARGUMENTS` and optional `$1`, `$2`, ...
- Commands: prefer `subagent: true` for non-trivial work (avoid polluting main context).
- Context: keep `@path` includes narrow; keep `!` shell injections small and deterministic.
- Repo rules: if a tool runs repo workflows (build/test/docs), follow `AGENTS.md`.
- Consistency: if a new tool overlaps an existing workflow area (change lifecycle, quality gates, docs, UI), match the established patterns unless explicitly diverging.
- Prompt tuning: when updating existing tools, preserve intent and keep diffs minimal.
- CLI prefix: every lifecycle command is a subcommand of the repository's configured product CLI (in this repository `jaiship`), run from the repository root; a definition states the binary once in its `<cli_invocation>` block and writes `jaiship <family> <verb>` for every invocation. A harness slash command (`/review`, `/commit`, `/run-plan`) is not a CLI verb.
- Read path: a role reads `jaiship context bundle <ref> --for <role> [--phase <PH-nn>]` and fetches one missing section with `jaiship context get <ref> --section <id> --role <role>`; a definition never instructs a whole-contract read.
- Lifecycle: the state is the fold over the change's events. A transition is recorded by the tool when its guard passes, the only lifecycle write is `jaiship workflow reopen <ref> <state> --reason RFIND-<nn>|VFACT-<nn>`, and no definition instructs a typed completion.
- Findings: a reader records each finding with `jaiship review finding add`, closes its round with `jaiship review verdict`, and earns a further round only through `jaiship review rounds allowed`; the reviewer requests mutation with `jaiship obligation mutate <ref> --id PROOF-<nn> --role reviewer`, which runs the obligation in a copy and records a host-local result; the coder commits a phase with `jaiship commit <ref> --from-phase <PH-nn>`.
- Current-state prompts: describe only current required behavior, inputs, outputs, and constraints. Keep evolution/history, old names, change-specific ticket/PR references used to narrate prompt/tool evolution or rationale, and migration rationale outside prompts; runtime tracker/PR contracts and generic examples are allowed. Runtime migration, compatibility, historical-record, or prior/current-comparison tools may state only execution-essential source and target states; express accepted aliases as current input contracts where possible.
- Tool suites: when a workflow spans multiple tools, tune them together (contracts, arguments, outputs, delegation).
- Hygiene: update this file whenever you add/rename/remove a tool or materially change its intent.
- PM tracker config: `@pm` reads `.ai/agent/pm-instructions.md` (repo-specific Jira/GitHub workflow).
- PR/MR platform config: `@pr-manager`, `@reviewer`, `@review-feedback-applier` read `.ai/agent/pr-instructions.md` (repo-specific PR/MR platform and CLI commands).
- PM delegation: `@pm` delegates debugging to `@fixer`, commits to `@committer`, command execution to `@runner`, the change contract to `@contract-author`, the `security`/`data` acceptance tests to `@acceptance-author`, and an agent/command definition change to `@toolsmith`.
- CEO delegation: `@ceo` delegates bounded evidence, research, housekeeping and tracker work to `@ceo-assistant`; it never delegates a decision, a merge or a delivery. The `ceo-assistant` definition sets no model: its model comes from its profile seat through the committed per-agent variable binding in `.opencode/opencode.jsonc`, so do not write a model literal there.
- Pre-PR gate (autopilot): `@pm` runs `@reviewer` + `@doc-syncer` before `@pr-manager`.
- Model configuration: models are assigned outside agent/command definitions, which declare none. Every roster agent's model comes from its profile seat and reaches the harness through the committed per-agent variable binding in `.opencode/opencode.jsonc`; a model literal written in a discovered configuration (`.opencode/opencode.jsonc` or `.opencode/opencode.json`) fails `scripts/checks/harness-seat-binding.ts`. The bundled `.opencode/opencode-github-copilot.jsonc` template keeps its per-agent literal map and is outside the discovered set by design.

## Agents

- `decision-advisor`: decisions of all types (architecture, product, business, technical, operating); decision record authoring (ADR/PDR/TDR/BDR/ODR); delegates bounded evidence gathering to `@external-researcher` for selection decisions
- `decision-critic`: independent, read-only decision challenger; tri-state verdict (PASS / PASS_WITH_RISKS / REWORK)
- `acceptance-author`: write the acceptance tests before the coder starts, invoked only by the `security` and `data` flags
- `bootstrapper`: run ADOS inception for new or legacy repositories
- `ceo`: autonomous executive for ADOS delivery (Mode A) — manages the backlog, delivers tickets, verifies PM finalization, and merges approved PRs as the inner decision agent of `scripts/ceo-loop.sh`
- `ceo-assistant`: low-cost executor for `@ceo`: one briefed task per run (research, evidence, housekeeping, tracker work) that returns a short evidence report; the CEO's access and none of its decision authority
- `coder`: implement plan phases by writing code for a change; reads its bundle, lands every step with `step done`, confirms each phase handover, and commits each phase with `commit --from-phase`; on a light change it is the change's first reader, from a bundle that carries the ticket and the card
- `committer`: create one Conventional Commit by invoking `commit` once; a thin executor that runs no staging, branch-state, identity or commitlint preflight before the primitive, and that a calling agent may bypass by invoking `commit` directly where its seat permits
- `contract-author`: author the change contract (goal, criteria, facts, decisions, proofs, work) through the `contract` family
- `designer`: visual design and UI implementation
- `doc-syncer`: reconcile system docs with change
- `editor`: rewrite/translate content per repo guidelines
- `external-researcher`: research external sources via MCP; bounded decision-evidence pack for selection decisions (canonical-source, as-of date, data-minimization)
- `fixer`: reproduce and fix failures; after a fix in a lane it directs `@runner` to run the affected selection `pnpm test:affected:run --base <the last green commit of the lane>`, with the last green commit defined as the head SHA of the latest green `delivery.quality-gates.v1` `gate.outcome` in the change's `events.jsonl` and the `main-tools` merge-base fallback when the lane has no green record; a nothing-selected run is never reported green with the full battery before claiming green, an unplaced path still runs the whole battery, and after a red record the fixer does not add a whole-battery run of its own while the PM takes one fresh full record (`verify gates <workItemRef> --quality-gates` runs the full battery on every record and one green full record is required before the pull request; PM gates-state run and one-run cap are out-of-scope follow-ups)
- `image-generator`: generate AI images via text-to-image CLI
- `image-reviewer`: analyze images, screenshots, and visual artifacts
- `meeting-organizer`: prepare agendas and summarize meeting docs
- `pm`: orchestrate changes; manage tickets via MCP; confirms the flags the tool proposes and applies a review's escalation through `contract classify`; reads the lifecycle state with `workflow status`/`workflow next` and the definition-of-done view with `brief change` (reads `.ai/agent/pm-instructions.md`); the definition's `permissions` carry the PM seat's shell policy (lifecycle families, branch-state git reads and read-only git inspection allowed; authority verbs, the `source`/`.` env-file prefix (`source *`, `. *`), arbitrary build/gate execution, raw git writes including `git fetch*`, and `sleep` denied) and its body help names the refused prefixes — no broad `source`/`resource` substring deny, so lifecycle command arguments carrying `source ` or `resource ` stay allowed and the policy is a role boundary, not a sandbox — and its edit boundary (`packages`, `tests`, `scripts`, `.opencode` and `.ados-claude` denied in a worktree-relative and an absolute-carrying form, `doc/changes` and `tmp` allowed, no bare edit wildcard), with one seeded `./scripts/lint-commit-range.sh*` allow after the `./scripts/*` deny so the prompt's own pre-PR range gate runs from the seat; a busy lock, a tool refusal, a denied command or an unavailable tool is never a reason to implement source directly — source work goes to `@coder` and fixes to `@fixer`; the policy is a role boundary, not a sandbox
- `pr-manager`: create/update the PR/MR from the contract's `deliveryRequest` (title and body verbatim); a contract with no `deliveryRequest` takes the diff-derived compatibility path
- `readiness-reviewer`: the pre-code reader for a flagged or phased change — reproduces the ticket's reported behavior and facts, then adversarially critiques the artifacts (the contract, or spec/test-plan/plan) against the source ticket before delivery; occupies the `pre_code_read` state as its reader (Definition of Ready gate); a light change has no pre-code reading
- `review-feedback-applier`: classify and apply accepted review feedback from PR/MR
- `reviewer`: review changes against spec, plan, code quality heuristics, and repo rules; reproduces the change, requests mutation through `obligation mutate`, records the escalation a material finding earns, and adds a second seat only for `security` in round 1; records findings and the round verdict through the `review` family (local + remote modes)
- `runner`: run each command as one foreground blocking call and capture logs, with no background mode, `.pid` artifact, log tail or kill follow-up; reports a bounded summary whose status is `SUCCESS` or `FAILED`; is the role that starts a gate battery, while the orchestrator delegates every gate run to `@runner` and starts none itself; stays a neutral executor and carries no command-choice guidance except this gate-battery starter rule; for battery-form test runs only its `.meta.json` record carries `selection` (`affected` including a fail-open run, or `full`; omitted for narrow single-suite test commands and non-test commands), `base` when the affected selection ran, and `failOpenCondition` from the five `FAIL_OPEN_CONDITIONS` (`unplaced-path`, `absent-map`, `unparseable-map`, `unknown-version`, `unresolvable-base`)
- `toolsmith`: create and tune OpenCode tooling

## Commands

- `/apply-review-feedback`: classify and apply accepted PR/MR review feedback locally (via `@review-feedback-applier`)
- `/bootstrap`: run ADOS repository inception
- `/check`: run quality gates (no fixes)
- `/check-fix`: run quality gates and fix failures
- `/check-readiness`: run the Definition of Ready gate for a flagged or phased change (via `@readiness-reviewer`); a light change has no pre-code reading
- `/commit`: create one Conventional Commit
- `/design`: generate/update visual design assets
- `/plan-change`: plan a change (prep context)
- `/plan-decision`: interactive decision session (any type: architecture, product, business, technical, operating)
- `/pr`: create/update PR/MR and sync title/description (`tmp/pr/<branch>/description.md`, via `@pr-manager`); fetches ticket context from Jira/GitHub when `workItemRef` is detected
- `/review`: review a change vs spec/plan; requests mutation through `obligation mutate`, reports the escalation a material finding earns, and lands findings and the round verdict through the `review` family
- `/review-deep`: deeper review vs spec/plan; findings and the round verdict land through the `review` family
- `/review-decision`: independent decision challenge (delegates to `@decision-critic`)
- `/review-remote`: review open PR/MR diff and optionally publish findings (via `@reviewer` remote mode)
- `/run-plan`: execute an implementation plan phase by phase through the bundle, `step done` events and derived phase commits; a light change's bundle carries the ticket and the card
- `/sync-docs`: reconcile system specs from a change
- `/write-contract`: write the change contract as `@contract-author`; report the `lint change` and `preflight` verdicts
- `/write-decision`: write a decision record (ADR/PDR/TDR/BDR/ODR) from planning context

## Skills

- `consolidate-memory`: curate `.ai/memory` by validating evidence, deduplicating, superseding, pruning, promoting, enforcing caps, and rebuilding the index (`.opencode/skills/consolidate-memory/SKILL.md`).
