---
ados_distribution: internal
id: SPEC-COMMAND-POLICY
status: Current
created: 2026-12-04
last_updated: 2026-12-24
owners: ["engineering"]
service: delivery-os
summary: "The command policy every cited command runs under: the per-repository argument-vector allowlist read from the merge base, no shell, a `cwd` confined to the worktree, a minimal credential-free environment, egress denied by default, no raw-API subcommand, a payload cap, the tracker hint that binds a tracker-origin command to a known gate or an existing test path, an origin on every command, the reviewer's bundle of every command with its origin and result, and the obligation run and mutation citations that run inside a materialized base tree or an isolated copy under the same decision; the `change.command.not-allowed` refusal with its deterministic policy decision id, the checks that consume it, the tool-origin `GATE_STEP_TABLE` exemption for `verify gates` and a contract's `work.staticChecks` citation, the confined runner that executes an allowed vector once, the additive `durationMs` on the reviewer record, the optional `timeoutMs` (positive integer 1..600000 ms, absent keeps the 120000 ms default) applied per cited command in preflight, obligation run and obligation mutation, bounded concurrent execution under `verify.preflight-max-concurrent-commands`, and the recorded-outcome `step done` admission boundary that executes no cited command inline."
links:
  related_changes: ["GH-435", "GH-437", "GH-438", "GH-543", "GH-584", "GH-581", "GH-595", "GH-616", "GH-669", "GH-705"]
  decisions: ["ODR-0003"]
  contracts:
    - "packages/core/src/domain/command-policy.ts"
    - "packages/adapters/src/host/command-policy-runner.ts"
    - "packages/core/src/contracts/contract.ts"
    - ".jaiship/config.yaml"
---

# Feature Specification: Command Policy

> **Role of this Document:** Source of truth for the command policy: what a cited command is, the ten facts the decision enforces, the one refusal identity, where the policy is consumed, and the reviewer evidence it produces. The commands a [change contract](feature-contract.md) cites are checked against it by the `lint change` target and by [Preflight](feature-preflight.md).

## 1. Overview

The tool runs a command only when a change's contract, or a ticket, cites it and the policy allows it. A cited command is an argument vector, a declared working directory and an origin. The policy decides one thing — may this vector run — and it decides it purely: the allowlist, the worktree root and the command's declared facts arrive as injected values, and the module reads no configuration, no merge base, no filesystem, no environment and no process of its own.

Ten facts are enforced: the argument vector must match a prefix on the repository's allowlist, which is read from the merge base so a change cannot widen its own allowlist; no shell; the `cwd` resolves inside the worktree; the environment carries no tracker token, git credential or host secret; egress is denied by default; a subcommand that takes an arbitrary endpoint and verb is blocked; the payload is capped; a tracker-origin command must name a known gate or an existing test path; every command carries an origin; and every command the tool runs appears in the reviewer's bundle with its origin and result. A refusal is `change.command.not-allowed`, nothing runs, and the denial carries a deterministic policy decision id.

## 2. Business Context

### 2.1 Problem Statement

- **Problem:** A contract that cites an arbitrary argument vector gives the tool an unconfined execution surface: a shell string, a working directory outside the worktree, an environment carrying a tracker token, an undeclared network egress, a raw provider API call, an unbounded payload or a command with no recorded origin. Without one policy, each consumer of a cited command would decide for itself, and none would leave reviewable evidence.
- **Affected Users:** `@contract-author` (who cites commands), `@pm` and `@coder` (who run the checks), `@readiness-reviewer` and `@reviewer` (who read the command bundle), and the operator who must know exactly what ran.
- **Business Impact:** Confining every cited command to an allowlisted, credential-free, egress-denied vector turns "the tool ran something a contract said" into a reviewable, deterministic decision with one refusal identity and one evidence bundle. A change cannot widen its own allowlist, so the surface is a repository fact rather than a per-change one.

### 2.2 Goals & Success Metrics

- **Primary Goal:** One pure decision that confines every cited command and one reviewer bundle that shows every command with its origin and result.
- **KPIs:** Cited commands run outside the policy: **0**. Shells, credential-bearing environments, undeclared egress, raw-API vectors, over-cap payloads and commands without an origin that reach execution: **0** each. Commands the tool ran that the reviewer does not see: **0**. Declarations that widen their own allowlist: **0**.

## 3. User Experience & Functionality

### 3.1 Capabilities

- **A cited command is a declared vector.** A citation carries an `argv` (a program and its arguments, never a command string), a `cwd`, and an origin of `tracker`, `author` or `tool`. A closed contract schema admits no other shape; the contract command spec may also declare an optional `timeoutMs` positive integer in 1..600000 ms.
- **A bounded optional timeout, per cited command.** A contract command spec — a `work.commands` definition, an inline phase or step verify spec, or an inline obligation command spec — may declare an optional `timeoutMs` positive integer in 1..600000 ms, and an absent declaration keeps the 120000 ms default. The schema and the shared parser accept it, the emitter round-trips it when present and omits it when absent, and zero, negative, fractional, non-integer or above-600000 values are refused `change.schema.invalid` at the exact `.timeoutMs` field naming the positive integer and 1..600000 bound before any command runs. The bound applies per cited command: preflight passes a citation's `timeoutMs` into the delivered command-policy runner for that citation only and includes it in the cached commands projection so a timeoutMs-only contract revision re-runs the commands check; `obligation run` and `obligation mutate` pass the resolved obligation command's `timeoutMs` through the shared obligation policy runner for that obligation only. A timeout is a bound, not a policy fact: `COMMAND_POLICY_RUN_TIMEOUT_MS` stays 120000, and the allowlist, `cwd`, environment, egress and every refusal reason and result stay unchanged.
- **The allowlist is repository data read at the merge base.** `.jaiship/config.yaml` declares `commandPolicy.allow` as a list of argument-vector prefixes. It is read from the merge base once per composition, never from the working tree, so a change cannot add its own vector to the list that judges it. An unresolvable base, an absent declaration or an undeclared key leaves the allowlist empty, so nothing is silently permitted. The repository's declaration admits `bun test`, `bun run scripts/checks`, `pnpm typecheck`, `pnpm test`, `pnpm check:boundaries` and `git diff`.
- **The coverage read is a policy-run command.** `contract classify`'s proposal runs the touched test files under `bun test --coverage` through the confined runner, so the run is admitted only by the merge-base allowlist, carries the minimal credential-free environment and writes its coverage report to a host temporary directory outside the worktree. A refused or failed run proposes no coverage fact; the proposal itself still writes no change byte.
- **Obligation run and mutation run under the same decision in a tree copy.** `obligation run --leg base` materializes the merge-base tree in a temporary directory by digest with the change's test files added once per change for acceptance obligations, and `--leg candidate` runs on the merge candidate; `obligation mutate` copies the worktree and either applies the declared fault set or, with `--removal`, reverts the change's changed source files in the copy to the merge base. `obligation mutate` resolves the stored obligation's command exactly as `obligation run` does — an explicit inline command spec or cited `work.commands` entry, or a command-less method `test` proof resolved from its declared `proofs.tests` path or id to `[bun, test, <testFile>]` with `cwd` `.` and origin `tool` — and runs that resolved vector under the delivered command policy; a proof obligation genuinely without a runnable command is refused `change.ref.unresolved` with a detail naming the accepted proof shapes (a method test obligation citing a declared `proofs.tests` path or id, or a method command obligation citing an inline command spec or named work command), while a repository `gate` citation stays refused as not a policy vector. Each obligation's cited vector runs through the delivered confined runner with that tree as the worktree root. The merge-base allowlist still decides the vector, the environment stays credential-free, egress stays denied, and the source tree is never a command's cwd. Each run records its policy decision id and bounded result in the capsule `gate.run` event beside its evidence reference and leaves the source tree unchanged; an off-allowlist vector is refused with nothing run.
- **A prefix match, not a substring.** An allowlist entry matches when it is a non-empty exact token prefix of the vector; any longer vector that begins with an entry is admitted only up to that entry's length. A hostile vector a change tried to allowlist for itself is still refused by its own reason, because the allowlist decides only what nothing else refuses.
- **No shell.** A vector whose program is a shell (`sh`, `bash`, `dash`, `zsh`, `ksh`, `fish`, `csh`, `tcsh`, `cmd`, `cmd.exe`, `powershell`, `powershell.exe`, `pwsh`) and which carries a command-string flag (`-c`, `-lc`, `-ec`, `-ic`, `-xc`, `-command`, `/c`, `/k`) is refused `shell-vector`. The tool hands no command string to a shell.
- **A confined `cwd`.** The declared working directory is relative to the worktree, with `.` as the root. An absolute path, a Windows drive path, a backslash segment or a `..` that would leave the worktree is refused; `.` and inner `..` normalise in place.
- **A minimal environment.** The command environment may carry only `PATH`, `HOME`, `TMPDIR`, `TZ`, `LC_ALL`, `LANG`, `GIT_CONFIG_GLOBAL`, `GIT_CONFIG_SYSTEM` and `GIT_TERMINAL_PROMPT`. A declared environment that carries a named credential variable, a credential-bearing name family (`AWS_`, `GITHUB_`, `GH_`) or a credential suffix (`_TOKEN`, `_SECRET`, `_PASSWORD`, `_PASSWD`, `_CREDENTIAL`, `_CREDENTIALS`, `_API_KEY`, `_APIKEY`, `_PRIVATE_KEY`) is refused. The same rule names the tracker tokens (`GITHUB_TOKEN`, `GH_TOKEN`, `GITLAB_TOKEN`, `GL_TOKEN`, `JIRA_TOKEN`, `JIRA_API_TOKEN`, `ATLASSIAN_TOKEN`) and the git and host credential names.
- **Egress denied by default.** A vector whose program is an egress program (`curl`, `wget`, `nc`, `ncat`, `netcat`, `telnet`, `ssh`, `scp`, `sftp`, `rsync`, `ftp`, `http`, `https`, `aria2c`) is refused unless the contract declares that exact vector on its own egress allowlist. The repository declares no egress entry, so egress stays denied.
- **No raw API.** A vector whose program is `gh`, `glab`, `hub` or `tea` and whose first argument is `api`, or any vector carrying an `http://` or `https://` token, is refused `raw-api`: it would take an arbitrary endpoint and verb.
- **A payload cap.** A declared send size over the cap is refused, never truncated. The default cap is 1 048 576 bytes.
- **The tracker hint.** A command whose origin is `tracker` must name a known gate or an existing test path; otherwise it is refused `tracker-hint`. A command from `author` or `tool` is not bound by this rule.
- **An origin on every command.** A command that declares no origin is refused `origin-absent`.
- **The tool-origin `GATE_STEP_TABLE` exemption.** `verify gates` and a contract's `work.staticChecks` citation resolve tool-origin `GATE_STEP_TABLE` argument-vector entries outside the authored-command policy, so `lint` and `format:check` cited in `work.staticChecks` never raise `change.command.not-allowed` and are not collected as authored commands.
- **One refusal identity and one deterministic decision id.** Every refusal is `change.command.not-allowed` with a named reason. The decision id is `cpol-` plus twelve hex characters derived from the verdict (or the refusal reason), the origin and the vector, so the same request yields the same id across runs and two distinct decisions never collide in one envelope.
- **The reviewer's bundle.** Every command the tool runs or refuses is a record with its vector, its `cwd`, its origin, its outcome (`ran`, `failed` or `refused`), its exit code when it ran, a bounded one-line result (at most 200 characters), its decision id and an additive optional `durationMs` — a non-negative integer measured around the command, absent on a caller-supplied record, rendered in the preflight human report and preserved with `durationMs` 0 on a record replayed from a reused preflight `commands` check. The bundle carries the ran, failed and refused counts, and the preflight report carries the same records. The policy facts, allowlist and refusal identities are unchanged; the preflight consumer may run cited commands concurrently in a bounded worker pool under `verify.preflight-max-concurrent-commands` (integer >= 1, shipped default 2), preserving citation order in the bundle while each command keeps its declared `timeoutMs` bound or the 120000 ms default bound. A rejected `runCommand` stops workers pulling further citations and propagates the rejection unchanged, so later citations stay uninvoked.

### 3.2 User Flows

```mermaid
flowchart TD
    A["Contract cites a command"] --> B["decideCommandPolicy: the ordered facts"]
    B -- allowed --> C["Confined runner executes the vector once"]
    C --> D["Reviewer record: origin, outcome, exit, result, decision id"]
    B -- refused --> E["change.command.not-allowed + reason + decision id"]
    E --> F["Nothing runs; the lint or preflight reports the miss"]
```

**Flow 1: a standard gate.** The contract cites `bun test`, which is on the merge-base allowlist, with `cwd: .` and origin `tool`. The decision admits it, the confined runner starts one child with the minimal environment and the capped payload, and the reviewer sees one record with the observed exit and result.

**Flow 2: a vector no entry admits.** The contract cites a program on no allowlist entry. The decision refuses `not-on-allowlist`, runs nothing, and both the envelope and the preflight's reviewer bundle carry the decision id and the refused vector.

**Flow 3: a tracker-origin command.** A ticket-derived command runs only when it names a known CI gate or an existing test path; otherwise the `tracker-hint` reason refuses it before anything starts.

### 3.3 UI States & References

No UI. The surface is the decision's data: an admitted vector carries its normalised `cwd`, its origin and its decision id, and a refusal carries its code, its reason, its detail, the echoed vector and, when declared, the origin. The reviewer reads the bundle in the preflight report and in the command envelope ([Preflight](feature-preflight.md), [Result Contract](feature-result-contract.md)).

### 3.4 Edge Cases & Error Handling

- **An empty vector or an empty token.** Refused `argv-empty`; a command with no argument vector cannot run.
- **An undeclared worktree root.** Refused `cwd-outside-worktree`, because no `cwd` can be shown to be inside an undeclared root.
- **A `cwd` that normalises to nothing.** `.` and an all-dot path normalise to the worktree root and are admitted.
- **A vector that is both an egress program and on the allowlist.** Egress is evaluated before the allowlist, so it is refused `egress-denied` unless the contract's own egress allowlist names the exact vector.
- **A vector that both uses a shell and matches an allowlist entry.** The shell check precedes the allowlist, so it is refused `shell-vector`.
- **An absent tracker hint.** A caller that supplies no gate names and no path-existence read applies no hint rule; the composing preflight always supplies both.
- **A refusal during the preflight.** The refusal is a miss: no command ran, the check reports `change.command.not-allowed` with the decision id, and the run exits `1`.
- **A refusal during an obligation run or mutation.** The vector is refused `change.command.not-allowed` with its reason and decision id; nothing runs, no gate.run event lands for the refused vector, and the source tree and contract stay byte-identical.
- **A refusal during a contract write.** A malformed cited command is the write's first refusal; the write lands zero bytes and appends no event.

## 4. Technical Architecture & Codebase Map

### 4.1 High-Level Design

The policy is a pure function in the contracts-and-domain tier. It is consumed by the `lint change` step five, the preflight's command check, the whole-file validation of a contract write, and the obligation run and mutation paths; the delivered confined runner is also the executor `obligation run` and `obligation mutate` use, so an obligation's cited vector runs only after the same decision admits it. The confined runner in the adapters' host tier executes an already-allowed vector through the delivered spawn seam; it decides nothing itself and imports `node:child_process` nowhere. The delivery-completion static-check runner is the host tier's process-group `createHostSpawnTreeRunner` in `packages/adapters/src/host/index.ts` beside `createHostSpawnRunner`, so the CLI composition imports no `node:child_process`. The CLI composition reads the merge-base declaration, resolves the worktree root and supplies the tracker hint.

Because one module decides and one runner executes, the policy has one home, the decision is testable without a process, and the executing adapter cannot drift from the decision it consumes.

### Step done admission executes no cited command

`step done` admission does not run the command-policy runner or any cited command inline. For an open step it reads the latest recorded `change.preflight.v1` `gate.outcome` from the capsule events: an outcome whose gates are all `pass` or `skipped` admits unless the latest recorded `change.lint.v1` outcome is path-only red below; a recorded non-passing gate refuses with the recorded gate id, its recorded reason, a deterministic mechanical `RFIND-` derived from the recorded gate and the next command `jaiship preflight <ref>`; an absent outcome refuses `change.ref.unresolved` naming `jaiship preflight <ref>`; a malformed outcome (including a `gates` array mixing gate records and non-record entries) refuses naming `gate.outcome` and `jaiship preflight <ref>`. An invalid declared preflight concurrency cap `verify.preflight-max-concurrent-commands` is refused `config.value.invalid` at the preflight command envelope with its registered config kind, runs no check, and records a non-admitting `gate.outcome` whose eight gates each carry verdict `error` and reason `config.value.invalid`; `recordedAdmissionDecision` and the workflow `preflightPassed` guard do not read it as passing. A later same-head preflight verdict is recorded as a new event because the gate event key chains the latest preflight event key and payload, while an identical re-run dedupes, so admission reads the latest outcome (a later red fails closed and a later green after the cause is removed admits without a head move). Admission reads the latest recorded `change.lint.v1` outcome beside the preflight: when preflight admits and that lint outcome is path-only red — its only non-passing gate (a verdict outside `pass` and `skipped`, so `skipped` counts as passing) is `paths` with reason `change.paths.unmodified` or `change.paths.out-of-scope` — `step done` refuses `change.ref.unresolved` with a deterministic mechanical `RFIND-` (`change.lint.v1:admission`) and appends no `step.done` event and lands no commit: when the recorded `headSha` equals the current HEAD it names `jaiship contract path-sync <ref> --from-diff --role coder` only when `pathOnlyMissClearable` is not false, and when `pathOnlyMissClearable` is false (the diff reconciliation would refuse whole, including removing a phase's last declared write path) `step done` admits under the preflight decision without naming a dead-end command, and when the recorded `headSha` differs from the current HEAD or a `contract.written` event follows the lint outcome (stale) it names `jaiship lint change <ref>`; absent, green, non-path-only or non-path-reason lint outcomes leave the preflight decision unchanged, and no cited command executes inline. The stale check runs first, before clearability is evaluated, so one fresh lint run per step in the non-clearable state is intended. `jaiship contract path-sync <ref> --from-diff --role contract-author|coder` reconciles declared paths from the diff only after that current-HEAD path-only red `change.lint.v1` outcome with no live surface-map finding and no impact pin surviving reconciliation on the reconciled draft: it removes unmodified declared write paths from every phase and exact step path that declares them while every phase retains at least one effective declared path (emptying is judged on the net reconciled phase result after additions attributed to the phase, so a replacement path added in the same diff prevents the refusal, and a removal that would still leave a phase with no effective declared path refuses whole `change.schema.invalid` at field `paths` naming the phase and the `--from-file` form and instructing the caller to include the replacement add path in the same form, so a phase never empties), adds each out-of-scope diff path outside the change folder (a deleted path stored with `edit: delete`) to the phase attributed by a bounded 20-commit newest-first per-path walk that reads each path through a literal pathspec (`:(literal)<path>`) so glob metacharacters match only that exact path and skips commits carrying a `Contract-Revision` trailer and trailerless commits, refuses whole a declared write path the diff deleted or renamed naming the `--from-file` remove or revise action with replacement-add guidance (include the replacement add path in the same `--from-file` form when removing a phase's last path) (`jaiship contract path-sync <ref> --from-file --role coder`), refuses a modified `change.map.protected` path whole without adding it, leaves criteria, proofs and phases unchanged, and records one revision and one `contract.written` event with head-derived same-head replay; `--from-file` keeps its 32-entry bound, roles and refusals. An over-cap generated `path-sync --from-diff` event payload (over the 4 KiB capsule payload cap) refuses whole `change.budget.exceeded` at field `paths` naming the `--from-file` route (`jaiship contract path-sync <ref> --from-file --role coder`) to split the moved paths across bounded 32-entry forms with zero bytes, no event and no commit. One exported domain function `evaluatePathSyncFromDiff` is the single exported clearability evaluation: it covers net-result emptying, live map findings, impact pins on the reconciled draft and the 4 KiB payload budget cap, and both the write trigger and production admission consume it with no private predicate copy. `alreadyDone` is checked before admission, so a rerun of a done step returns `alreadyDone: true` with `appended: false` and performs no admission, commitlint, hook, signing or commit work, and no cited suite runs. The cited commands of the contract run only when the caller invokes `preflight` or another declared consumer such as `obligation mutate`; the delivery-completion static checks run only at the `workflow next` delivery boundary and never in `step done`. The rendered step verify verdicts are executor-attested: verification is backed by the recorded preflight outcome, coder and step evidence including inline acceptance and verify runs recorded in step evidence and handovers, `verify gates` re-verification on a moved base, the merge transaction freshness rule, CI `ts-aggregate` and post-merge checks, and the workflow completion guards.

That same `step done` call returns an additive `data.telemetry` record under `delivery.command.telemetry.v1` with the eight-part split `admissionMs` 2000, `stepRecordMs` 2000, `stateWriteMs` 6000, `commitHooksMs` 0, `commitLintMs` 15000, `signingMs` 0, `remainderMs` 3000 and `telemetryRecordMs` 1000, `totalMs` bounded at 29000 ms below the 30000 ms median budget and the 90000 ms p90 target, `bounds` and `breaches` naming any part or `totalMs` over its bound. The commitlint probe default timeout is 15000 ms with the timeout detail `commitlint could not be executed: timeout after 15000 ms` and no retry loop. An unasked `step done` with no `--wait-ms` flag and no valid `JAISHIP_STATE_FENCE_WAIT_MS` keeps the `STEP_DONE_FENCE_WAIT_MS` 2500 ms default within `stateWriteMs` 6000 ms, while an explicit `--wait-ms` or valid `JAISHIP_STATE_FENCE_WAIT_MS` ask lifts the wait up to `STATE_FENCE_WAIT_CAP_MS` 30000 ms with the flag winning over the environment, `0` and `--no-wait` making one attempt, and other commands keeping the 8000 ms default; contention beyond the bound refuses `state.lock.busy` without retry loop or partial write. A `state.lock.busy` refusal envelope carries the effective bound, `maxWaitMs` 30000, `attempts` and `elapsedMs`, and the central state-store `acquireFence` refusal location, CLI JSON error envelope, human printed refusal detail and `error.summary` name the effective bound and `maxWaitMs` 30000 (for example `state.lock.busy; bound 2500; waited <ms> ms; attempts <n>; maxWaitMs 30000`), with path-only `state.lock.busy` refusals unchanged. `.opencode/agents/coder.md` carries the one-time wait-ask guidance to ask for a longer wait once with `--wait-ms` up to 30000 ms or `JAISHIP_STATE_FENCE_WAIT_MS`, rerun, and treat a second refusal as a typed blocker, with no retry loop in `step done`. Hooks and signing are bypassed with `--no-verify` and `--no-gpg-sign` and report zero duration; commit telemetry is deferred to one async outbox intent drained idempotently; and the commit effect closes in at most two fenced `appendBatch` state writes with one tree read. The commit-effect identity and pending async-intent reads use the bounded recent-record read, whose 256 KiB tail window doubles until it frames the last two complete records so its extent is bounded by the tail frames rather than ledger history; the pending intent read is scoped to `outbox.async:<REF>:` in the change shard, the close reuses the start batch's effect record, and production forwards the change ref to `acquireFence` and preserves `readRecentRecords`. The bounded recent read is implemented by the single and sharded file stores; the service-backed store and protocol have no `readRecentRecords` and fall back to paged prefix `readRecords` on live-service lanes. Dedupe and idempotency of the step done closure hold within the bounded tail window rather than as a ledger-wide invariant (a prior effect record outside the window yields a second accepted and in-flight pair with the latest state applied, and the pending count covers this ref's recent intents only). A change-scoped `acquireFence` takes the root fence on a never-split legacy root with no `changes/<REF>/` shard side effect and the change shard's fence on a fresh or begun-sharded root. A pre-commit fence refusal leaves no partial state or commit; a post-commit fence refusal leaves the already-landed commit with the state closure atomic and recoverable. The record is appended best-effort to `<projectStateRoot>/command-telemetry/<changeRef>/command-telemetry.jsonl`; an append or validation failure is non-gating with `recorded: false` and a disclosure.

**Step done boundary.** Recorded-outcome admission executes no inline cited command execution; `alreadyDone` is checked before admission; rendered step verify verdicts are executor-attested with preflight, coder/step evidence, verify gates and the merge transaction backing verification; the eight-part `delivery.command.telemetry.v1` split reports bounds and breaches; commitlint keeps its 15000 ms default timeout; the 2500 ms per-batch fence wait bound (`STEP_DONE_FENCE_WAIT_MS`) sits within `stateWriteMs` 6000 ms; hooks and signing are bypassed with zero hook and signing bypass durations; commit telemetry is async; and two-batch state closure lands in at most two fenced `appendBatch` state writes with one tree read. The 2500 ms per-batch fence wait bound applies to a caller asking nothing, while an explicit or environment ask raises it up to 30000 ms.

### 4.2 Core Components & Directory Structure

| Path | Component | Responsibility |
|---|---|---|
| `packages/core/src/domain/obligation-run.ts` | Obligation run consumer | Leg selection (`base`/`candidate`), merge-base tree materialization, command resolution for a test or command obligation including the resolved command's optional `timeoutMs` passed through the obligation policy invocation for that obligation only, and the recorded gate.run facts. |
| `packages/core/src/domain/obligation-mutate.ts` | Mutation consumer | Fault-set and `--removal` mutation planning and execution over a copied tree under the same policy port with the resolved command's optional `timeoutMs` passed per mutation only. |
| `packages/core/src/domain/command-policy.ts` | Decision | `decideCommandPolicy`, the refusal reasons and decision-id derivation, the environment, shell, egress and raw-API vocabularies, `citedCommands`, `refusedCitedCommand`, `commandReviewerBundle` and the additive optional `durationMs` on `CommandReviewerRecord`; `CitedCommand` carries the citation's optional `timeoutMs`. |
| `packages/adapters/src/host/command-policy-runner.ts` | Confined runner | Executes one allowed vector with a confined `cwd`, the minimal environment, a payload cap and a timeout bound (the citation's declared `timeoutMs` or the 120000 ms default); reads `commandPolicy.allow` at a given ref. |
| `packages/core/src/contracts/contract.ts` | Citation vocabulary | `ContractCommandOrigin`, `ContractCommandSpec`, `ContractCommandSlot` and the definition-once rule's types. |
| `packages/core/src/domain/lint-change.ts` | Lint consumer | Step five checks every cited command against the decision and never executes one. |
| `packages/core/src/domain/preflight.ts` | Preflight consumer | Runs each cited command once through the injected runner on a cold or re-run `commands` check, concurrently in a bounded worker pool under `verify.preflight-max-concurrent-commands` while preserving citation order, reports the bundle with per-command `durationMs`, and executes none on a reused `commands` check. It includes each cited command's `timeoutMs` in the cached commands projection so a timeoutMs-only revision re-runs it. A rejected `runCommand` stops workers pulling further citations and propagates the rejection unchanged. |
| `packages/core/src/domain/contract-write.ts` | Write consumer | Refuses a write whose whole document cites a refused command. |
| `.jaiship/config.yaml` | Declaration | `commandPolicy.allow`: the repository's argument-vector prefixes. |
| `packages/cli/src/production.ts` | Composition | The merge-base allowlist read, the CI gate names and the path-existence read for the tracker hint; the preflight runtime passes a cited command's declared `timeoutMs` into the delivered runner for that citation only; the obligation run and mutation policy ports bind the same decision and spawn seam to the materialized or copied tree. |

### 4.3 Key Classes & Functions

```ts
decideCommandPolicy(request: CommandPolicyRequest): CommandPolicyDecision
commandPolicyDecisionId(input: { argv; origin; verdict }): string
commandPolicyEnvironmentViolation(environment): string | undefined

citedCommands(document: ContractDocument): readonly CitedCommand[]
refusedCitedCommand(document: ContractDocument, facts: ContractCommandPolicyFacts): CitedCommand | undefined
commandReviewerBundle(records: readonly CommandReviewerRecord[]): CommandReviewerBundle

createCommandPolicyRunner(deps: { decide; spawn; environment }): CommandPolicyRunner
readCommandPolicyDeclaration(input: { ref; readBlob; parse }): CommandPolicyDeclaration
```

`CommandPolicyRequest` carries the vector, the `cwd`, the origin, the allowlist, the worktree root and the optional declared environment, payload size and cap, egress allowlist and tracker hint. A cited command's optional `timeoutMs` is not a policy fact: it travels on `CitedCommand` and `ObligationPolicyInvocation` into the confined runner invocation for that citation only, and `decideCommandPolicy` never reads it. `CommandPolicyDecision` is `{ allowed: true, argv, cwd, origin, decisionId }` or `{ allowed: false, code, reason, detail, decisionId, argv, origin? }`. `CommandPolicyDenial` is the record a refusal yields, and `CommandReviewerRecord` is the record a run yields; it carries an additive optional `durationMs` measured in milliseconds, absent on a caller-supplied record and set to 0 on a record replayed from a reused preflight `commands` check.

### 4.4 Data Architecture

The one persisted input is the repository declaration `.jaiship/config.yaml`:

```yaml
commandPolicy:
  allow:
    - [bun, test]
    - [bun, run, scripts/checks]
    - [pnpm, typecheck]
    - [pnpm, test]
    - [pnpm, check:boundaries]
    - [git, diff]
```

The declaration is read as a committed blob at a resolved ref, bounded at 256 KiB. A document that declares an egress allowlist is refused rather than honoured, because egress stays denied by default. No decision, refusal or bundle is persisted: the denial is the command envelope's record and the preflight's reviewer bundle, and the capsule adds no kind for it. The preflight's one `gate.outcome` is the delivered event the run writes.

The refusal reason set is closed: `origin-absent`, `argv-empty`, `shell-vector`, `cwd-absolute`, `cwd-outside-worktree`, `environment-credential`, `payload-over-cap`, `egress-denied`, `raw-api`, `tracker-hint`, `not-on-allowlist`.

### 4.5 API & Interface Contracts

- **`decideCommandPolicy`** — total and pure; every branch returns a decision, and the checks run in the declared order (origin, vector, shell, worktree root, `cwd`, environment, payload cap, egress, raw API, tracker hint, allowlist).
- **`decideCommandPolicy` consumers** — `lint change` step five (which never executes), the preflight's `runCommand` (which executes once through the runner), the contract write's whole-file validation (which refuses the write on the first refused citation), and `obligation run` / `obligation mutate` (which execute inside the materialized or copied tree).
- **The runner** — one child per allowed vector through the delivered spawn seam, the minimal environment, a 120000 ms default bound (a citation's declared `timeoutMs` positive integer in 1..600000 ms replaces it for that citation only) and the default 1 048 576-byte payload cap; it captures a bounded stdout, stderr and exit code and returns one reviewer record (with its additive `durationMs` when measured by the consumer) plus, on a refusal, the denial. The preflight commands check bounds concurrent children by `verify.preflight-max-concurrent-commands` (integer >= 1, shipped default 2, refused `config.value.invalid` at that key otherwise) while keeping each command's declared `timeoutMs` bound or the 120000 ms default bound and citation order; a reused commands check executes none. A rejected `runCommand` stops workers pulling further citations and propagates the rejection unchanged; an invalid declared cap is refused `config.value.invalid` at the preflight command envelope with its registered config kind, runs no check, and records a non-admitting `gate.outcome` that step-done admission and the workflow `preflightPassed` guard do not read as passing.
- **The refusal identity** — `change.command.not-allowed`, category `user`, non-retryable, consequence `not_landed`, `user-validation`, exit `1` ([Result Contract](feature-result-contract.md)).
- **No new surface** — the policy adds no command, no HTTP endpoint, no MCP tool and no capsule kind.

## 5. Non-Functional Requirements

### 5.1 Security & Privacy

- **No shell and no ambient environment.** The vector is never a command string and the child receives only the declared, credential-free names.
- **Step done admission never starts a process.** It reads only the capsule events and the stored contract, so no cited suite or commitlint child runs unless the commit itself invokes the bounded commitlint probe; hooks and signing are bypassed with `--no-verify` and `--no-gpg-sign` with zero reported duration.
- **The allowlist cannot be widened by the change under test.** It is read from the merge base, and an unresolvable base or absent declaration yields an empty list.
- **Egress is denied by default.** A per-contract egress allowlist exists as a declared seam, and the repository declares none.
- **No raw API and a capped payload.** An arbitrary endpoint/verb subcommand and a bare URL token are refused; the send size is capped rather than truncated.
- **Bound evidence.** A reviewer record's result is at most 200 characters; the record carries no stdout body beyond that bound.
- **One deterministic identity.** The decision id is derived from the verdict, the origin and the vector, so two runs of the same request name the same decision.

### 5.2 Performance & Scalability

A decision is a constant-time evaluation over the vector and the allowlist. The allowlist is read once per composition and cached; the gate names and the version list are read once. The runner starts one bounded child per command and never retries a refusal. At preflight, cited commands run concurrently in a bounded worker pool under `verify.preflight-max-concurrent-commands` (integer >= 1, default 2), so at most that many children are in flight while each child keeps its declared `timeoutMs` bound or the 120000 ms default bound; a reused commands check starts none. A rejected `runCommand` stops workers pulling further citations and propagates the rejection unchanged.

### 5.3 Localization & Accessibility

No localization or accessibility surface is added. Reasons, codes, origins and the decision-id shape are stable ASCII contract data.

## 6. Quality Assurance Strategy

### 6.1 Testing Approach

| Level | Location | Scope |
|---|---|---|
| Behaviour — facts | `tests/behaviour/command-policy.test.ts`, `command-policy-refusals.test.ts` | One case per fact: allowlist prefix, shell, absolute and escaping `cwd`, credential environment, payload cap, egress, raw API, tracker hint, missing origin, the empty vector and the deterministic decision id. |
| Behaviour — evidence | `tests/behaviour/command-policy-reviewer.test.ts` | The reviewer record and bundle, the bounded result and the ran/failed/refused counts. |
| Behaviour — consumption | `tests/behaviour/contract-lint-path-map.test.ts`, `preflight-commands.test.ts`, `obligation-command-policy.test.ts` | The lint refuses without executing; the preflight executes once and reports the bundle; a cited command's declared `timeoutMs` applies per cited command (preflight passes it for that citation only, obligation run and mutation pass the resolved obligation's bound) while absent keeps the 120000 ms default; an obligation run or mutation executes only an admitted vector in its tree copy and refuses an off-allowlist vector with nothing run. |
| Structure | `tests/structure/port-contract-inventory.test.ts`, `tests/checks/contract-error-table.test.ts` | The runner and its ports are declared once, the adapter imports no `node:child_process`, and the one refusal identity is a table row. |

### 6.2 Test Data & Scenarios

Cases are pure requests with an injected allowlist, worktree and tracker hint; the runner cases use a recording spawn seam and never start a real process. The corpus includes one admitted vector per allowlist entry, one refusal per reason, a vector that is refused despite an allowlist entry it tried to declare, and a tracker-origin vector with and without a known gate or an existing path.

## 7. Operational & Support

### 7.1 Configuration

The only configuration is `.jaiship/config.yaml` `commandPolicy.allow`. A new allowed vector is a reviewed repository change read from the merge base; a change never widens its own allowlist. An egress declaration is refused, and the per-contract egress seam stays closed by default.

### 7.2 Observability

The observable surface is the decision — its verdict, reason, detail and decision id — and the reviewer bundle of every command with its origin, outcome, exit and bounded result. Nothing is persisted beyond the command envelope and the preflight's report; the capsule adds no kind.

### 7.3 Cost & Infrastructure

The policy adds no service, dependency or scheduled job. Its only cost is the cited commands it allows, each executed once per check under a bounded timeout.

## 8. Dependencies & Risks

- **Depends on** the change contract's citation vocabulary ([Change Contract](feature-contract.md)) for what a cited command is.
- **Depends on** the delivered spawn seam and the git read at a ref for the confined runner and the merge-base declaration.
- **Consumed by** the `lint change` target, the [preflight](feature-preflight.md) and the contract write's whole-file validation.
- **Risk — the policy is too strict for a legitimate gate:** a needed vector is a reviewed allowlist change, read from the merge base; the default list already carries the repository's gates.
- **Risk — the policy is too loose for a hostile vector:** the allowlist is evaluated last, so a shell, a credential environment, an absolute `cwd`, egress or a raw-API vector is refused by its own reason even if an entry matched it.
- **Risk — the executing adapter drifts from the decision:** the runner consumes the decision through an injected port and decides nothing itself.
- **Risk — a refusal is invisible to the reviewer:** every refusal is a record in the bundle and in the envelope with its decision id.

## 9. Glossary & References

| Term | Definition |
|---|---|
| Cited command | A vector, a `cwd` and an origin declared by a contract or a ticket, with an optional `timeoutMs` positive integer in 1..600000 ms (absent keeps the 120000 ms default). |
| Command timeout | The optional `timeoutMs` positive integer on a contract command spec in 1..600000 ms, applied per cited command in preflight, obligation run and obligation mutation; absent keeps the 120000 ms default. |
| Allowlist | The list of argument-vector prefixes `.jaiship/config.yaml` declares, read at the merge base. |
| Prefix match | An entry matches when every one of its tokens equals the vector's tokens at the same positions. |
| Confined `cwd` | A working directory relative to the worktree that cannot resolve outside it. |
| Minimal environment | The fixed set of credential-free names a confined command receives. |
| Egress | A command that would reach the network; denied unless the contract declares that exact vector. |
| Raw API | A provider CLI's `api` subcommand or a bare URL token, which take an arbitrary endpoint and verb. |
| Payload cap | The maximum declared send size; an over-cap send is refused, never truncated. |
| Tracker hint | The rule that a tracker-origin command must name a known gate or an existing test path. |
| Decision id | The deterministic `cpol-<hex>` identity of one policy decision, disclosed on a refusal. |
| Reviewer bundle | The set of records of every command the tool ran or refused, with origin and result. |
| Obligation run policy | The same decision and confined runner applied to the materialized base or candidate tree for a proof obligation. |
| Mutation policy | The same decision and confined runner applied to a copied tree for a fault-set or removal mutation. |
| `GATE_STEP_TABLE` exemption | The closed tool-origin argv table resolved by `verify gates` and a contract's `work.staticChecks` citation outside the authored-command policy. |

See also: [Change Contract](feature-contract.md), [Preflight](feature-preflight.md), [Result Contract and Error Table](feature-result-contract.md), [pm-notes Lint and Phase Transitions](feature-pm-notes-lint-and-phase-transitions.md) and the [contract reference page](../../planning/oss-tooling/milestones/m6/commands/contract.md).

**Change record:** `doc/changes/2026-12/2026-12-03--GH-435--one-contract-lint-and-preflight/`.
