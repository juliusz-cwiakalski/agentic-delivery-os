---
ados_distribution: internal
id: SPEC-COMMIT-PRIMITIVE
status: Current
created: 2026-11-06
last_updated: 2026-12-13
owners: ["engineering"]
service: delivery-os
summary: "The delivered commit primitive: a `commit` command that computes a conventional commit from the working tree plus change context (deterministic skeleton, precise staging, deterministic safety, one constrained message call behind an ordered transport seam with a marked template fallback), the plan-phase staging scope behind `commit --phase <phase>` that scopes a commit to a plan phase and records no lifecycle completion, the guarded `workflow next` producer as the only writer of a lifecycle completion, the retained internal `phase` seam that the composed surface does not mount, the `commit.telemetry` state-layer record kind, the non-gating capsule `commit.landed` append with a bounded disclosure, the typed `commit.phaseCommit` configuration key, the five `commit.*` error identities, the commitlint probe's repository-local binary resolution with the named execution failure it reports instead of a rejection, the caller-rendered draft admission with the `Repaired-By`/`Repaired-File` trailer lines, and the `commit --from-phase` message derived from the phase title, its criteria and its handover with no model call."
links:
  related_changes: ["GH-227", "GH-240", "GH-238", "GH-242", "GH-410", "GH-434", "GH-435", "GH-436", "GH-474", "GH-458"]
  related_decisions: ["ADR-0003", "ADR-0005", "TDR-0005", "TDR-0013", "TDR-0014"]
  contracts:
    - "packages/core/src/contracts/commit.ts"
    - "packages/core/src/contracts/error-table.ts"
    - "packages/core/src/state/commit-telemetry.ts"
---

# Feature: Commit Primitive

## Overview

The commit primitive turns the commit act into one tool capability. `commit [<ref>] [--phase <phase>] [--from-phase <id>] [--dry-run]` computes a conventional commit from the working tree plus change context: the ref, type candidate, scope, staging set, exclusions, and safety verdicts are computed facts; only the language part of the message comes from exactly one constrained model call, and even that call degrades to a deterministic, visibly marked template when no inference transport is available. `commit --phase <phase>` scopes a commit to one plan phase's staging set and records no lifecycle completion, and `commit --from-phase <id>` derives the phase message from the stored phase and its handover with no model call at all. A lifecycle completion is recorded only by `workflow next` when its guard passes.

Four properties define the surface. Staging is precise: tracked pending work is staged with scope drift disclosed, untracked work is staged only inside a declared scope, and untracked material outside every declared scope is a stray that is never staged. A phase-scoped commit's declared scope is the mapped plan-phase scope union the change folder for the change ref; a plan-absent standalone commit may stage the change folder. Safety is deterministic and never AI: the security scan, forbidden-path exclusions, and the binary size guard run over the candidate staging set before any transport is selected and before anything is staged, and a scan that cannot run refuses the operation. Completion is external: no `commit` invocation writes a `phase.transition`; the guarded `workflow next` producer is the only completion writer, and the retained `phase` seam is not mounted by the composed surface. Telemetry is durable and non-gating: one `commit.telemetry` record per landed commit carries the commit identity, message provenance, transport, and token spend.

The primitive is a CLI surface. It performs local staging and local commit-object creation only, never pushes, and runs inside a delivery session. It consumes the [result contract](feature-result-contract.md) envelope, error table, and `{0, 1, 2}` projection; the [workflow family](feature-workflow-family.md) and the retained registry transition form with its nine-row idempotency matrix; the plan source — the [contract projection](feature-contract.md) when a contract exists, otherwise the [machine-readable delivery plan](feature-plan-schema.md) — for declared phase scope and phase summaries; the [state layer](feature-state-layer.md) for the verified ledger and the additive telemetry record kind; the [configuration layer](feature-config-layer.md) for the typed disable key; and the [provider engine](feature-provider-engine.md) availability facts behind the core-owned inference transport.

## Business Context

### Problem Statement

- **Problem:** The commit act is agent-managed. A subagent loop performs many git round-trips with diff output echoed through context every turn, so the mechanical majority of a commit — ref resolution, type, scope, staging, safety, the commit itself — is paid for in tokens and latency. Commit discipline (message shape, ref fidelity, staging precision) depends on the agent's care, and a phase transition and its commit are separate acts performed by different roles, so a transition can land without its commit and a stray untracked file can reach history.
- **Affected users:** Lifecycle agents and humans landing phase work, the delivery engine that reads the phase ledger, and later spend reporting that needs per-commit evidence.
- **Value:** Commits become deterministic, cheap, conventional, safety-scanned, and auditable. A phase-scoped commit stays precise to its plan phase, and message quality, transport failover, and per-commit spend become durable, reportable facts.

### Goals & Success Metrics

- **Primary goal:** Let a caller land a precise conventional commit, scoped to a plan phase when needed, without agent authorship of the message or the staging set.
- **KPIs:** exactly one model call per commit attempt (zero when the staging set is empty, fully excluded, or the template is taken); 100% of landed subjects at or under 72 characters; zero untracked strays staged; zero empty commits; zero duplicate ledger records from re-runs; every landed commit carries one telemetry event.

## User Experience & Functionality

### Command surface

`commit` is a top-level command. `commit --phase <phase>` scopes the commit to one plan phase and records no lifecycle completion; `commit --from-phase <id>` derives the phase message and lands a phase-scoped commit.

| Invocation | Outcome | Exit |
|---|---|---|
| `commit [<ref>]` | Lands one computed conventional commit for the stageable pending work of the working tree. The ref comes from the argument when given, otherwise from the embedded ref resolver (the production composition derives it from the branch name). | `0` committed; `1` staging blocked, commitlint failure, safety STOP; `2` platform fault |
| `commit [<ref>] --phase <phase>` | A phase-scoped commit for that phase's pending work: the staging set is the mapped plan-phase scope union the change folder; a plan-absent standalone commit may stage the change folder; unrelated strays are never staged (`delivery` covers every delivery-kind plan phase, `delivery_planning` the planning-kind phases; other lifecycle phases contribute the change folder and degrade with `plan-absent`). It writes no `phase.transition` and records no lifecycle completion. | `0` landed; `1` as above; `2` `commit.atomic-abort` when staging or the commit object fails and the checkout resets |
| `commit [<ref>] --from-phase <id>` | The derived phase message: the subject is `<type>(<ref>): <phase title with its first character lowercased>`, the stored title stays capitalized, the body carries its criteria then the handover done and deviations lines, `messageSource` is `template`, no transport is selected and no model call is made. A title that is not a verb phrase is refused `change.phase.title.invalid`. | `0` landed; `1` as above; `2` platform fault |
| `commit [<ref>] --dry-run` | Prints the computed message, staging set, and exclusion disclosures; stages nothing, commits nothing, appends no ledger record, emits no telemetry. | `0` |

Grammar resolves through `input.value.rejected` (exit `1`) before any runtime call: an unknown phase id, a ref that does not match the work-item shape, a surplus positional argument, or a combination of `--phase` and `--from-phase`. `--phase` and `--from-phase` compose with `--dry-run`; `--dry-run` belongs to the `commit` surface only. A `--from-phase` identifier is a plan phase identifier or a `PH-<nn>` contract phase identifier.

The `commit` success envelope carries `changeRef`, `subject`, an optional `body` (present only when one was produced), `stagedFiles`, `excluded` (`forbiddenPaths`, `oversizedBinaries`, `untrackedNotStaged`, `noiseStripped`, `scopeDrift`), an optional `commitSha`, `messageSource` (`model` or `template`), `transport` (`core-inference`, `harness-one-shot`, or `none`), `atomic` (true in phase mode), `safety` (`completed` plus the finding classes), `telemetry` (`emitted` plus an optional `detail`), an optional `ledgerTransition`, an optional `dryRun`, an optional `commitSkipped: "skipped-no-pending-work"` (a phase-mode dry run previewing a no-pending-work outcome), and an optional `degradedScope: "plan-absent" | "contract-projection"`. In phase mode the envelope carries `ledgerTransition: { phase, noOp: true }` because no ledger transition is written; `atomic` marks the phase mode, not a recorded completion.

Human output renders the same facts deterministically: the dry-run banner, the subject and body, the staged paths, one group per exclusion class, the scope-drift group, the message source, the transport, the commit identity when present, the atomic marker, and a telemetry note when the event was not recorded. Path ordering uses an explicit `en` collation; no path, ordering, or byte depends on a clock, the environment, or the process locale.

A phase-mode dry run over a tree with no stageable work is a success that discloses `commitSkipped: "skipped-no-pending-work"`, the empty staging set, and `ledgerTransition: { phase, noOp: true }`. A phase-mode invocation without `--dry-run` in the same situation refuses with `commit.staging-blocked-untracked`; it never creates an empty commit.

### Deterministic context and skeleton

The tool resolves the ref and reads the change context: the current phase folded from the verified ledger (the `delivery` lifecycle phase when a plan artifact exists and no completion is recorded yet), the plan's per-phase declaration (title, summary, declared scope paths), the working-tree status (`porcelain=v1 -z` with all untracked files expanded), budget-capped diff hunks, and the last five commit subjects for tone. Tree reads stay bounded: binary detection inspects only the first 8000 bytes of each file, and tracked pending diffs are retrieved in one batched `git diff` split per path instead of one child process per file. Generated noise (lockfiles, minified files, `dist/`, `vendor/`, `node_modules/`) is stripped from the model bundle deterministically; a file over the per-file diff cap contributes name-status metadata only, up to eight stageable files are diffed in full while the input budget lasts, and the total bundle stays inside the shipped input budget. The commit primitive reads no tracker and resolves no tracker credential; a change's ref comes from the argument, the branch, or the change folder, and its context from the plan and the state, so a missing tracker credential never affects a commit.

The skeleton is computed, never generated: the resolved ref, the ref source (`argument`, `branch`, or `change-folder`), the type candidate from the phase/type table, the scope (always the ref), the breaking default (`false`), and the phase id when phase-centric. The phase/type table ships as core data across the canonical lifecycle vocabulary — delivery → `feat`, review_fix → `fix`, system_spec_update → `docs`, dor_check/quality_gates/dod_check/pr_creation → `chore`, and `docs` for the planning phases — with `chore` as the documented default for a phase outside the table. An empty or fully excluded staging set makes no model call at all.

### Message generation and validation

Exactly one constrained model call carries the bundle. Its output is schema-constrained to `{subject, body, breaking}` with temperature `0.1`, an output cap of 512 tokens, subject cap 72 characters, and body cap 1200 characters. The model may omit the body; a body is required when the staging set spans more than one top-level area (more than one distinct first path segment), because a multi-area change is auditor-relevant.

Validation is deterministic plus the repository's own rules. It checks that the subject parses as a conventional header, that the type is in the allowlist and equals the computed candidate, that the scope equals the resolved ref, that the breaking marker matches the message flag, that the subject and body stay inside their caps, and that no tracker reference other than the resolved ref survives — fabricated references are stripped mechanically before validation. When the repository configures commitlint, its verdict is consulted and its errors count as validation errors; absent configuration degrades to the deterministic checks only. A failed attempt is retried exactly once with the validation errors fed back into the next call. A second failure falls back to the deterministic template `<type>(<ref>): <plan-phase summary, first staged path, or "update the change workspace">`, capped at the subject limit. A template that still violates the repository's commitlint configuration aborts the commit with `commit.commitlint-failed`; nothing is staged or committed.

### The commitlint probe

The repository verdict comes from one bounded `--edit` probe over a temporary message file, and the probe answers with exactly three outcomes — `valid`, `invalid` or `absent` — and adds no error-table code and no row. A failed attempt's `invalid` verdict is classified by the primitive as `commit.commitlint-failed` exactly like any other validation error.

- **Discovery.** The probe reports `absent` when the repository root configures no commitlint, so the commit degrades to the deterministic checks. A root `.commitlintrc`, `.commitlintrc.json|yaml|yml|js|cjs|mjs`, `commitlint.config.js|cjs|mjs|ts`, or a root `package.json` carrying a `commitlint` key makes it configured.
- **Binary resolution.** The probe spawns `<cwd>/node_modules/.bin/commitlint` when that file exists and the bare `commitlint` name otherwise, so a repository lints through its own pinned CLI even when that directory is not on `PATH`. The production child mapping is exported as `commitlintExecFileRunner`; the injected runner seam it satisfies takes the file, the argument list and the bounded `{cwd, timeout}` options, so a probe case drives either the resolved path or a synthetic failure.
- **Execution failure.** A child that never executes — an absent binary, a non-executable file, a permission fault — is not a rejection. The mapping reports status `1`, empty stdout and stderr, and the spawn's own string code, and the probe returns `invalid` with the cause `commitlint could not be executed: <detail>`. A child that ran and refused stays `invalid` with the lines it reported, and an `invalid` outcome with nothing to report carries the generic rejection sentence. The two causes are therefore distinguishable: no message claims a rejection the binary never produced.

### Caller-rendered messages and repair trailers

The act also admits a caller-rendered **draft** — a subject and an optional body supplied as data instead of generated. A typed change-folder write and a canonical repair hand the primitive the message they computed: the primitive sanitizes and validates the draft exactly as it validates a generated one (conventional header, the declared type, the scope equal to the resolved ref, the caps, the body criterion, and the repository's commitlint verdict when configured), selects no transport, makes no model call and spends no tokens, and reports `messageSource: template` with `transport: none`. A draft that fails validation aborts with `commit.commitlint-failed`, and nothing is staged or committed.

The declared trailer keys are `Repaired-By` and `Repaired-File`. They ride as `Key: value` lines in the message **body** — the part the message contract already provides beside `subject` — appended after the prose, each line intact and LF-framed, and the caller that repaired the file supplies both values; neither is invented and an empty value is a contract failure rather than a fabricated trailer. The rendered lines are checked for presence with a non-empty value before the message is used. No second commit path, no hook, and no amend exists.

### Inference transports and the template fallback

The single model call runs behind a transport port, tried in order. Core-owned inference is tried first: it sends the bundle through the shared provider HTTP edge with credentials resolved through the credential port, consuming injected availability facts, and a quota-parked route falls through without waiting. The harness one-shot is tried second: a CLI-level headless invocation in a freshly created empty repository directory whose only input is the prompt file, with a sanitized environment and no delivery-session facts, removed after the attempt including on failure. When neither transport is available or every available transport fails, the deterministic template is used and the outcome records `messageSource: template` with `transport: none` and zero token spend. Every failover is classified with a reason and carried in the telemetry event. The CLI composition injects the transport ports and availability facts; the shipped default composition declares no available route, so an installation without a configured transport still lands a marked template commit instead of stalling.

A template commit is a success (`exit 0`) whose data and event carry `messageSource: template`. It is never a failure identity.

### Precise staging and deterministic safety

The staging set is computed from the working-tree facts, never guessed:

- Tracked pending work is staged, including work outside the declared scope; scope drift is disclosed in `excluded.scopeDrift` so it stays observable rather than silently dropped or silently committed.
- Untracked files are staged only when they fall inside the declared scope. In phase-centric mode the staging set is the mapped plan-phase scope union the change folder for the change ref; in standalone mode with a plan it is the union of every declared plan-phase scope; in standalone mode without a plan it is the change folder for the change ref. `delivery` maps to every delivery-kind plan phase and `delivery_planning` to the planning-kind phases; a lifecycle phase with no declared plan-phase correspondence still contributes the change folder instead of borrowing another phase's scope. Untracked material outside every declared scope is a stray: excluded as `stray` and disclosed in `excluded.untrackedNotStaged`.
- Forbidden paths (`tmp/`, `.ai/local/`, `.env` files, private key filenames) and oversized binaries (over 1 MiB) are excluded and disclosed as `forbiddenPaths` and `oversizedBinaries`.
- The staging set names its plan source on `CommitStagingPlan.scopeSource`: `plan-phase` and `plan-union` are the two document-derived sources, and the two degraded sources are `plan-absent` and `contract-projection`. A change folder holding a contract resolves the contract projection as its plan source even when it holds no plan artifact, because once a contract exists it wins; a folder holding neither is `plan-absent`. The composed `commit` envelope discloses the degraded source as `degradedScope: "plan-absent" | "contract-projection"`, and `scopeDegraded` is `true` for both while it is `false` for `plan-phase` and `plan-union`; the composed envelope carries no `scopeSource`, and the retained `phase` command envelope carries `scopeSource` on its `commit` block. Without a plan artifact or a contract, a standalone commit stages the change folder for the resolved ref, while a phase-scoped commit stages the change folder beside its (absent) plan-phase scope; with a contract, a phase-scoped `delivery` commit stages the contract's `work` paths union the change folder. Tracked work is staged with drift disclosed, and unrelated untracked work is never staged.

The deterministic safety pass runs over the candidate staging set before any transport is selected and before anything is staged. It scans content and filenames for secret-shaped material and checks the forbidden-path and binary guards. A suspected secret — confirmed or not — STOPs the operation with `commit.safety.secret-suspected` (exit `1`), reporting finding classes and paths but never the material, and the identity is not retryable so no caller can blind-retry it. A safety pass that cannot execute fails closed with `commit.safety.scan-unavailable` (exit `2`). Forbidden-path and oversized-binary findings are staging exclusions, not STOP classes. Only content that passed the scan enters the bundle, so secret-suspected material never reaches a provider or the headless one-shot.

A standalone invocation whose staging set is empty, everything pending is stray, forbidden, or excluded, refuses with `commit.staging-blocked-untracked` (exit `1`) without selecting a transport. A `commit --phase` invocation in the same situation refuses the same way and never creates an empty commit.

### Phase-scoped commit

`commit --phase <phase>` scopes the conventional commit to one plan phase and records no lifecycle completion. It computes the staging set (the mapped plan-phase scope union the change folder), runs the safety pass, builds the bundle from scanned content, selects a transport, generates and validates the message, stages precisely, and creates the commit object. It writes no `phase.transition`, appends no ledger record, and replaces no projection; the composition supplies no transition append to the act. The envelope marks `atomic: true` as the phase-mode marker and carries `ledgerTransition: { phase, noOp: true }`; `atomic` does not mean a completion was recorded.

A failed staging or a failed commit object returns `commit.atomic-abort` (exit `2`) and resets the checkout to the pre-act head, so no commit object lands and there is no record to diverge from. A non-dry-run invocation with no stageable pending work refuses with `commit.staging-blocked-untracked`; only the dry run returns the `commitSkipped: "skipped-no-pending-work"` preview. This surface writes no completion, so it has no completion opt-out and no record-only mode.

### Retained phase seam

`packages/cli/src/commands/phase.ts` is retained as an internal seam that the composed surface does not mount. Its contract is phase completion: the pm-notes transition is written before the commit act and the pre-write bytes are restored if the act fails, the transition is then appended with the landing's durable commit intent, the projection is replaced last, and a re-run classifies the four-state delta for convergence. No command registration mounts it, so the composed `commit` and `workflow` surfaces never invoke it. The delivered completion path is the guarded `workflow next` producer.

The lifecycle completion a change records is therefore separate from the commit surface. `workflow next` evaluates the folded state's guard and, when it passes, appends exactly one `phase.transition`, then commits the event log through the typed write in its own commit. The state is the fold over those events, and no agent and no `commit` invocation types a transition ([Workflow Family](feature-workflow-family.md)).

### The derived phase commit

`commit --from-phase <id>` reads one stored phase through the plan source and derives the whole message. The subject is `<type>(<ref>): <phase title with its first character lowercased>`, with the type the skeleton declares; the stored title stays capitalized. The body carries the phase's criteria, then one `Done:` line per handover done item, then one `Deviations:` line per handover deviation, bounded to ten lines at 72 columns. The envelope reports `messageSource: template`, `transport: none`, and `atomic: true` as the phase-mode marker; it writes no `phase.transition` and records no lifecycle completion.

The derivation is total and pure. It selects no transport, makes no model call, and cannot drift from the phase it names. The subject's post-colon text starts lowercase because a phase title starts with a capitalized verb while the repository's conventional-commit `subject-case` rule rejects a sentence-case subject; only that first character differs, so the artifact title reads unchanged. A phase title that is not a verb phrase with an object is refused `change.phase.title.invalid` before anything is staged, and a phase identifier that resolves to no stored phase is refused rather than given an invented body. The body is a summary: a longer list is truncated at its declared bound and the phase commit cites the phase, not an essay.

### Retained convergence seam

The retained `phase` seam, not mounted by the composed surface, classifies a re-run over durable evidence. Every completion record it writes carries the landing's durable commit intent as fields of its own ledger append: `commitIntent` (`atomic` or `record-only`) and, for record-only landings, `commitIntentBasis` (`opt-out-flag`, `config-disabled`, or `skipped-no-pending-work`). An atomic completion record also carries `commitSha` — the landed commit's identity known at append time because the commit object precedes the record — so the record is the authoritative evidence carrier, not merely the intent carrier. The telemetry event's emission is non-gating, so it corroborates commit presence; it is never the sole evidence. A re-run reads durable evidence only — the persisted transition record for the phase (after any reopen, with its commit SHA) and the persisted telemetry event for that phase whose transition identity matches the record (or, for a commit-only state, whose landing is after the last reopen). A record-bound SHA counts as commit-present when the commit object exists; a failed or torn telemetry read with no record-bound SHA classifies as a platform fault, never as commit-absent. Commit presence is never inferred from the current HEAD: a later phase's commit moving HEAD leaves an earlier phase's landed evidence intact. The delta is total over the four (record × commit) states:

| Record | Commit | Outcome |
|---|---|---|
| absent | absent | Normal path: atomic completion, or the record-only opt-out when configured or flagged |
| present, intent `atomic` | absent | Complete the missing commit from the phase's pending work; no new record; `reconciliation.completed: commit` disclosed. With no pending work left, converge as a no-op disclosing `commitSkipped: interrupted-atomic-no-pending-work`. |
| present, intent `record-only` | absent | Intentional record-only: no-op convergence citing the stored basis (`reconciliation.completed: intentional-no-op`); no commit and no new record |
| absent | present | Append the missing transition through the existing write path, carrying the known commit SHA in that record; no re-commit (`reconciliation.completed: transition`) |
| present | present | No-op citing the existing completion (`commitSkipped: no-op`, `reconciliation.completed: existing-completion`); no record and no commit |

A both-landed phase re-run is the row-2 no-op no matter how many later commits have moved HEAD. The stale derived projection is never consulted for idempotency, and no-op completions never manufacture a commit.

### Commit telemetry

Every landed commit, whether standalone or phase-scoped, emits one telemetry event: an additive `commit.telemetry` record kind inside the existing state schema with payload schema `delivery.commit.telemetry.v1`, appended through the state port under the store-scoped key `commit.telemetry:<REF>` with one freshly acquired fence. The payload carries the change ref, the phase id when phase-centric, the commit identity, message source, transport, token spend (zero for the template), the landing timestamp, a transition identity when the act is supplied one (the composed surface supplies none), and any recorded failovers. Payloads are metadata only: never message bodies, diff content, or secret material. Emission is non-gating, so a failed append is disclosed in `data.telemetry` and never fails the landed commit. Verified reads return one change's history with the state layer's evidence; the events corroborate a landed commit, and no derived projection document exists.

### Capsule commit append

When a capsule producer port is injected, every landed commit also appends one `commit.landed` capsule event beside the `commit.telemetry` state record. The event carries the commit SHA, the parent SHA when known, the message source, and the change ref; it never carries a message body, diff content, or credential material. The event key is the commit SHA, so a re-run of the same landed commit is a no-op append. The append is non-gating: a missing SHA is disclosed as `capsule.commit-sha-absent`, a failed append or a thrown append becomes a bounded `capsule` disclosure in the command data, and the landed commit, its telemetry record, and the command outcome are unchanged. No cross-change capsule write exists. The capsule contract is in [Change Capsule](feature-capsule.md).

### Configuration

The configuration catalog declares one typed `commit` branch: `commit.phaseCommit` (boolean, default `true`). The retained internal `phase` seam reads it to decide whether a completion lands its commit; the composed `commit` surface records no completion and does not consult it. `commit.phaseCommit` resolved from any layer participates through ordinary origin reporting.

### Error identities

Five rows sit under the `commit` domain kind in both the machine error table and the documented table, sync-bound by the same invariant as every other kind:

| Code | Category | Retryable | Exit | Fires when |
|---|---|---|---|---|
| `commit.staging-blocked-untracked` | user | false | `1` | Nothing stageable remains for the requested commit (all pending material is stray, forbidden, or excluded) |
| `commit.commitlint-failed` | user | false | `1` | Neither the retried model message nor the deterministic template satisfies commitlint |
| `commit.safety.secret-suspected` | user | false | `1` | The secret scan flagged candidate content or a filename on suspicion; human review required |
| `commit.safety.scan-unavailable` | platform | true | `2` | The deterministic safety pass could not run; nothing is staged or committed |
| `commit.atomic-abort` | platform | true | `2` | The staging or commit object failed; the checkout was reset to the pre-act head |

### Session context

The commit surface runs inside a delivery session: `commit`, `commit --dry-run`, `commit --phase` and `commit --from-phase` proceed under the primitive's normal grammar, safety, and staging rules, and the phase forms record no lifecycle completion. The production commit composition supplies no active delivery-session fact and reads no session environment key, and the retired session-refusal identity is not returned. The harness one-shot still runs in its own sanitized, temporary empty repository context with no delivery-session facts, and that context is removed after the attempt.

## Technical Architecture & Codebase Map

| Path | Responsibility |
|---|---|
| `packages/core/src/contracts/commit.ts` | The runtime-neutral vocabulary: commit intents and bases, message sources, transports, the telemetry kind and schema id, the five error codes, conventional types, the phase/type table, constrained-output caps, diff-budget and noise/forbidden data, exclusion and safety classes, the two repair trailer keys and their facts, skeleton/bundle/staging/message/safety/transport/envelope/telemetry types, and the git, safety, commitlint, transport, and session-fact ports. Types and `as const` data only. |
| `packages/core/src/domain/commit-skeleton.ts` | Pure skeleton computation: phase→type candidate, scope = ref, breaking default, documented default type. |
| `packages/core/src/domain/commit-staging.ts` | Pure staging-set computation and disclosures: tracked-with-drift, declared-scope untracked, strays, forbidden paths, oversized binaries, scope source. |
| `packages/core/src/domain/commit-bundle.ts` | Deterministic model bundle: noise stripping, per-file cap, top-N full diffs, total input budget, normalized and sorted paths. |
| `packages/core/src/domain/commit-safety.ts` | Safety verdict classification: secret suspicion STOPs; a scanner failure is fail-closed; finding classes never carry material. |
| `packages/core/src/domain/commit-message.ts` | Sanitization, invented-ref stripping, deterministic validation (header, type, scope, caps, body criterion, commitlint), message rendering, the deterministic template, and the repair-trailer rendering and presence check. |
| `packages/core/src/domain/commit-transport.ts` | Ordered selection and classified failover over injected availability facts and transport ports; zero calls when the template is selected. |
| `packages/core/src/domain/commit-converge.ts` | Total four-state delta classification over durable evidence, consumed by the retained `phase` seam. |
| `packages/core/src/domain/commit-act.ts` | The single shared act: staging, safety, bundle, the draft or generated message, transport selection, validation, staging execution, commit object, an optional transition append when a caller supplies one (the composed surface supplies none), abort reset, and telemetry emission over injected ports. |
| `packages/core/src/state/commit-telemetry.ts` | The `commit.telemetry` ledger: store-scoped key, fenced append, verified history read, payload validation; no runtime API and no projection. |
| `packages/core/src/state/registry.ts` | The delivery registry: intent-carrying `phase.transition` append (one append), presence-tolerant verified reads, pure fold, atomic projection replace. |
| `packages/adapters/src/git/commit.ts` | The git commit seam: fixed-argv, no-shell, local-only child processes with bounded timeouts; tree facts with an 8000-byte binary probe, batched tracked-file diffs, budget-capped hunks, pathspec staging, commit-object creation, head read, and mixed reset for abort. |
| `packages/adapters/src/file/secret-scan.ts` | The deterministic scanner over committed content and filename patterns and the forbidden/binary guards; a read failure reports unavailable. |
| `packages/adapters/src/file/commitlint.ts` | Repository commitlint discovery and the bounded `--edit` probe: the binary resolves to `<cwd>/node_modules/.bin/commitlint` when present and the bare `commitlint` name otherwise, an absent configuration reports `absent`, an execution failure reports `invalid` with the `commitlint could not be executed:` cause, and the production child mapping is exported as `commitlintExecFileRunner`. |
| `packages/adapters/src/session/commit-one-shot.ts` | The harness one-shot transport: temporary empty repository directory, prompt file only, sanitized environment, bounded invocation, temp removal including on failure. |
| `packages/adapters/src/session/delivery-session-facts.ts` | Edge-injected delivery-session facts over declared environment keys; the commit, workflow and step commands do not consume them. |
| `packages/adapters/src/inference/index.ts` | The core-owned inference transport: provider HTTP edge plus credential port, schema-constrained response parsing, classified failures, token-spend extraction. |
| `packages/cli/src/commands/commit.ts` | The `commit` command: grammar, ref resolution, context read, skeleton and scope selection, the shared act, and the success envelope. |
| `packages/cli/src/commands/phase.ts` | An internal seam the composed surface does not mount: grammar-first validation, staged lint, durable evidence read, convergence, pre-write snapshot, transition write before the act, restore on failure, the completion act, projection replace, and the completion envelope. |
| `packages/cli/src/output/commit-text.ts` | Deterministic human rendering of a commit outcome from the same data. |
| `packages/cli/src/edge.ts` | Composition root: git seam, scanner, commitlint probe, transports and availability, session facts, the retained `phase` command runtime, telemetry append/read, the commit-effect wrapper with its pre-commit intent and DM-18 redrive-evidence reader, and the `commit` command registration. |
| `packages/testkit/src/commit/**` | Dev-only harness: temporary real git repositories, transport fakes, and an in-process runner. |

### Invariants

- Tier: contracts are data-only; the domain tier is runtime-neutral and imports contracts only; the state tier imports contracts and its own modules. Runtime and I/O access live only at the declared edges — the git seam, the file scanner and commitlint probe, the session adapter, the inference subpath, the CLI build, and the dev-only testkit harness — each as an exact, reason-bearing entry.
- Ordering: the staging set, the safety pass, and the bundle are computed before any transport is selected, and nothing is staged before the safety pass completes.
- Safety is never AI and is fail-closed: a suspicion STOPs, an unavailable scan refuses, and no model output can approve, suppress, or perform a safety decision.
- Every verifiable message part is computed and validated; generated text cannot change the type, the scope, or the ref, and fabricated tracker references are removed.
- Staging precision: no untracked stray is staged, no forbidden path is staged, no oversized binary is staged, and no empty commit is created.
- Completion is external: no `commit` invocation writes a `phase.transition`; the guarded `workflow next` producer is the only completion writer, and the retained convergence classifier belongs to the unmounted `phase` seam. A failed commit object resets to the pre-act head so no partial commit lands.
- Telemetry is additive, metadata-only, and non-gating; emission failure never fails a landed commit.
- Exit projection: success → `0`, user validation and STOP → `1`, platform faults and aborts → `2`. Handlers never choose exits or write streams; the CLI edge owns rendering and projection.
- Brands arrive through the injected identity; no product or binary name literal exists in the delivered modules or docs.

## Non-Functional Requirements

| Concern | Current guarantee |
|---|---|
| Model-call economy | Exactly one constrained call per generation attempt (a failed attempt is retried once with the validation errors); zero calls when the staging set is empty or fully excluded, zero when the template is selected, and zero when the caller supplies a draft. |
| Constrained output | Subject ≤ 72 characters, body ≤ 1200 characters, breaking flag required; decoding at temperature `0.1` with a 512-token output cap. |
| Latency | Dry-run p95 under 2 s and template-fallback p95 under 5 s on the reference environment; a model-transport commit is bounded by the provider call. |
| Determinism | Identical tree state, context, and injected dependencies yield identical dry-run output; paths are normalized and sorted, and rendering reads no clock, environment, or locale. |
| Privacy | Only safety-scanned content enters a model bundle; generated noise is stripped before any model sees it; the one-shot loads no repository context; telemetry carries metadata only. |
| Bounds | Diff bundles stay inside the shipped input budget; git children are bounded and killed on timeout; the commitlint probe caps reported errors and names a child it could not execute instead of reporting a rejection. |

## Related

- [PM-Notes Lint and Phase Transitions](feature-pm-notes-lint-and-phase-transitions.md) — the retained registry transition form, the nine-row idempotency matrix, and the `phase.transition` record that `workflow next` appends.
- [Change Write Transaction](feature-change-write-transaction.md) — the typed write and the canonical repair that hand the primitive a rendered draft with the repair trailers.
- [Result Contract and Error Table](feature-result-contract.md) — the envelope, the five `commit` rows, the classification chain, and the binding sync check.
- [Machine-Readable Delivery Plan Schema](feature-plan-schema.md) — per-phase declared scope and summaries, the skeleton and staging scope input.
- [State Layer](feature-state-layer.md) — the ledger substrate, verified reads, fences, and the additive record-kind contract behind `commit.telemetry`.
- [Change Capsule](feature-capsule.md) — the non-gating `commit.landed` append point and its bounded disclosure.
- [Configuration Layer and Inspection](feature-config-layer.md) — the typed `commit.phaseCommit` branch and origin reporting.
- [Provider Engine](feature-provider-engine.md) — the availability facts and provider HTTP edge behind core-owned inference.
- [Adapter Ports, Credential Resolution, and Embedded Metadata](feature-adapter-ports.md) and [Monorepo Scaffold and Toolchain](feature-monorepo-scaffold-toolchain.md) — the runtime-edge allowances for the commit seam and the inference transport.
- [Branding Seam and Working Name](feature-branding-seam.md) — the injected identity behind the CLI surface.
- [Glossary](../../overview/glossary.md) — commit primitive, skeleton, transport seam, message source, staging set, stray, atomic completion, and convergence terms.

## GH-238 additive crash-safety surface

`CommitGitPort` gains one bounded `logSince(baselineHead)` read returning each commit SHA and normalized changed-path set (deterministic rename representation: delete plus add). The production `commit` and completion paths read HEAD once, compute the sorted normalized staged path set with the same pure staging computation the act uses, and append the `outbox.effect` intent and its `in-flight` transition before the commit primitive runs; when an effect was started, they finish it with a per-attempt receipt and a terminal state after the act returns. They supply the DM-18 redrive-evidence reader, which yields a SHA only from an `attempt: 0` receipt whose effect and recorded baseline belong to the change ref and phase. The pre-commit intent carries the message-independent identity; the daemon records only a DM-18 redrive request, and the owning lane/one-shot restores the binding through the delivered `commit-without-record` row so the phase reads `both`. Recovery resolves `already-applied` only for exactly one new commit whose changed-path set matches; a mismatch records `not-found` and multiple commits record `unreadable`, and neither carries a SHA. Message composition, commit format, and landing order are unchanged.
