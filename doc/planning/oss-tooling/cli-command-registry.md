---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in/juliusz-cwiakalski/ | https://x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/planning/oss-tooling/cli-command-registry.md
---
# ados(1) command registry and man page v1

The command surface of the open-source tooling. Working name `ados` until
the naming freeze (see [ADR-0003](../../decisions/ADR-0003-oss-monorepo-structure.md));
[ODR-0003](../../decisions/ODR-0003-cli-command-naming-v1-lock.md) locks
the command names as the v1 surface. Story references point into
[backlog.md](backlog.md); usage flows live in
[user-journeys.md](user-journeys.md).

> **v1 lock (2026-10-31):** [ODR-0003](../../decisions/ODR-0003-cli-command-naming-v1-lock.md)
> freezes the command names and family names below as the v1 public
> surface. This promotion performs no rename; after M0 a rename requires a
> superseding decision record plus a code change.

---

## ados(1): man page v1 (locked)

### NAME

`ados` - the delivery command-line tool. One command-line surface over one
shared typed core; the same engines are exposed through the MCP server and
the opencode plugin.

### SYNOPSIS

```
ados <command> [options] [args]
ados <command> --help
ados --version
ados --help
```

### DESCRIPTION

`ados` turns a ticket into a reviewed, tested, merged delivery through a
deterministic 11-phase workflow, and manages the surrounding delivery
factory: state, configuration, queues, lanes, supervision, provider
routing, cost observability, and owner-facing briefs and boards.

Every command returns a CommandResult envelope: schemaVersion, runId,
exitCode, timing, and data or error. Errors come from a single internal
error table; exit codes are a projection of that table in the standalone
CLI only. Machine output (--json) is always valid, even on failure.
Output adapts by context: interactive terminals print the full pretty
envelope; scripted or piped invocations print one minified
`{"data":...}` or `{"error":...}` line (schemaVersion, runId, and
timing live in the command audit ledger, M1-S22, not the agent's
context; errors keep runId as the correlation key); `--verbose` forces
the full envelope; the trim activates when M1-S22 lands.

### TERMINOLOGY

Commands are named so each has exactly one meaning in the delivery domain;
near-synonym pairs are rejected at the naming lock.

- `verify`: check evidence against reality. Did the delivery actually
  happen, are the gates actually green, did the deploy actually run.
- `lint`: check documents and artifacts for schema and format conformance.
- `status`: what is happening now, as a bounded digest.
- `state`: the persisted stores, and their administration.

### COMMAND FAMILIES

`ados --help` groups commands into families so the daily loop reads in
order:

- Deliver: dispatch, plan, commit, verify change, verify gates, merge, verify deploy, closeout
- See: status, queue (ready-set, queue/lane engine), board, brief, blockers
- Operate: provider (AI model routing), config, state, lint, phase, db, watchdog, doctor, daemon, supervise, projects, repos
- Learn: retro, metrics, spend, policy
- Surfaces: mcp, harness (opencode, Claude Code)
- Maintain: update

### GLOBAL OPTIONS

- `--json` - machine envelope output (context-adaptive; see the
  envelope paragraph above).
- `--verbose` - full envelope in any mode.
- `--pretty[=auto|always|never]` - indentation for `--json` output;
  streams stay line-delimited in every mode.
- `--config <path>` - use an explicit config file instead of discovery.
- `--no-color` - plain output.
- `--help` - command help.
- `--version` - version and build info.

Configuration follows the layered chain (low to high): built-in defaults,
system, user-global, repository-committed (`.ados/config.yaml`), repository-local
(`.ados/config.local.yaml`, gitignored), environment (`ADOS_*`), CLI flags.
`ados config` prints the merged configuration for the current context as a
plain JSON object; `ados config debug` adds the source of every key (layer,
file, line) as extended JSON or annotated JSONC. Secrets are environment
only.

### ENVIRONMENT

- `ADOS_*` - typed overrides (for example `ADOS_SERVER__PORT`).
- `ADOS_CONFIG` - explicit config file path.
- `ADOS_STATE_DIR` - state directory override (defaults to the XDG state
  directory under the working name).

### FILES

- `.ados/config.yaml` - repository-committed configuration.
- `.ados/config.local.yaml` - repository-local configuration (gitignored).
- `$ADOS_STATE_DIR` - local state (JSONL event log plus SQLite indexes),
  retention starts at forever.

### EXIT STATUS

Projected from the error table: 0 success, 1 user or validation error,
2 platform or provider error. The error table is the source of truth; the
exit code is only the standalone CLI projection.

---

## Command registry (build order)

Primary users: `operator` (the human owner), `coordinator` (the CEO-style
coordinating agent), `lifecycle agents` (the PM-style session and its lane
agents: spec writer, test-plan writer, plan writer, readiness reviewer,
coder, doc syncer, reviewer, runner, fixer, committer, PR manager),
`sessions` (other AI agents via the MCP and opencode surfaces), and
`engines` (internal consumers).

Delivery: the story that first ships the command. Extended: stories that
grow it later.

### M0: Trust substrate

| Command | Purpose | Primary user | Delivery | Extended |
|---|---|---|---|---|
| `ados config` | Two modes. Basic: print the merged configuration evaluated for the current context as a plain JSON object. Debug (`config debug` or `--debug`): per-key provenance (which layer, file, line) as extended JSON, or annotated JSONC with the source as a per-key comment | all users | M0-S4 | - |
| `ados status` | One bounded, ranked digest of the delivery world: nine fixed sections (tracker, changes and PRs, CI, lanes or queue, providers, parked work, ready-to-merge, spend, typed-questions), each with an observed/degraded/unknown/unavailable/not-delivered state and bounded evidence. M1-S10 adds the attention-state expansion: a closed finding-code registry with grouped ranked findings, tri-state hygiene assertions, owner-gate ages, parked conditions, a merge-ready-first action list, and the declared lane attention-state vocabulary. The spend section is fed by the state-log spend fold; the typed-questions section renders the verified blocker ledger's open questions under the channel's shared ranking. The lanes-or-queue section remains a declared `not-delivered` gap of this collector after M1-S17 ships the queue/lane engine: the digest is not wired to it, it never presents an empty queue, and it never duplicates `ados queue ready` (M0-S7) | coordinator, operator | M0-S6 | M1-S10 (collector expansion; delivered), M1-S19 (spend section), M2-S4 (shared board state source) |
| `ados queue ready` | Read-only ready-set for one or more candidate refs (1..8): six fixed tri-state conditions (deps satisfied, repo free, tier known, no owner gate, CI healthy, provider available) with bounded evidence and every non-satisfied condition named; associates open pull requests by the repository branch convention and ranks close items (merge-ready, review-pending) above new starts. Reuses the status reads and never runs the provider engine or writes. Specified in [Queue Ready](../../spec/features/feature-queue-ready.md) | coordinator | M0-S7 | M1-S17 (full queue, lanes; delivered in GH-237) |
| `ados verify change` | Verify a delivered change against the 11-phase ledger and classify the delivery result tuple; malformed notes are classified, never a crash | coordinator | M0-S8 | M1-S9 (dual-run evidence consumer) |
| `ados verify gates` | One command evaluating all merge gates for a change, each gate cited in the result (delivered); the `--head <sha>` mode is the CI-only head read that needs no open pull request, skips the lifecycle and pull-request gates, and appends no verification record or capsule event; the non-head `--quality-gates` mode is the lifecycle recorder that resolves the effective bound (`verify.quality-gates-bound-ms`, positive integer up to the 2 147 483 647 ms timer ceiling, or the adaptive 2.5x median of the last five green verdict-pass non-timed-out host run durations with a 3 600 000 ms floor), runs the ordered declared `scripts.check` steps in order under that one shared bound with a single-spawn fallback when no flat chain is derivable or a segment carries shell syntax the shell-less spawner cannot reproduce, prints `boundMs`/`origin`/`elapsedMs` and the finished steps, and appends one `delivery.quality-gates.v1` outcome with one entry per declared local suite plus additive `elapsedMs` and `steps` on the `gate.outcome` payload (a repeated same-verdict run at an unchanged head appends no second event; a later different verdict at that head supersedes and appends), writing no merge record and reading no ledger or CI (GH-614); the lifecycle `--quality-gates` recorder caps concurrent batteries on a host root under `verify.max-concurrent-gate-batteries` (integer >= 1, shipped default 2), where a per-directory exclusive `.lock` file serializes stale reaping, claiming and release across recorder processes, recording the owner pid and a token, waiting up to 30 s to acquire, and stealing a lock whose owner pid is dead or an unparseable lock older than 5 s through a verified atomic-rename swap that compares the observed lock content and restores a fresher lock; it claims one numbered slot file `slot-01` to `slot-<limit>` under `<hostRoot>/gate-battery-slots/` under the resolved host root with an exclusive create that is itself the admission, so there is no count-then-claim race; an `EEXIST` moves to the next numbered slot; its holder `{ changeRef, pid, acquiredAt }` is published through a temporary file and atomic rename, so a written holder is complete and visible in the `heldBy` holder list and the waiting line; each acquisition first reaps stale dead-pid holder records while a live holder pid is never reaped, and reaps a corrupt or empty holder file only after a 30 s grace (30 000 ms); release removes the claimed slot file in a `finally` on every aggregate outcome, and a lock failure or slot-store read or write failure refuses `verify.gates.unavailable` before the aggregate runs and appends no `gate.outcome`; when the configured limit of live holders is reached it emits one waiting line naming the limit and the holder lane change refs within 1 s (`GATE_BATTERY_WAIT_LINE_BOUND_MS` 1000), polls no faster than 5000 ms (`GATE_BATTERY_POLL_INTERVAL_MS`), and records `waitSeconds` as the optional sixth wait-record key on its `gate.outcome` payload while the five provenance keys stay unchanged; the merge battery, the `--head` read, `verify gate-run` including `--tier full`, a direct `pnpm check` and green-outcome reuse are uncoordinated and unchanged, so the rule is a recorder limit and not a host-wide guarantee (GH-582); the aggregate test step through `pnpm test` reaches the battery wrapper default `--parallel=2` (`DEFAULT_TEST_PARALLEL_WORKERS = 2`, a caller `--parallel` or `--parallel=<n>` replacing the default once) while the final serial wall-clock child stays `bun test --max-concurrency=1` over the `WALL_CLOCK_BUDGET_SUITES` (`tests/conformance/dispatch/dispatch-parity-battery.test.ts`) with timing flags and no `--parallel`, the two transferred latency suites in `DEDICATED_CI_ONLY_SUITES` are excluded from every local child via repeated `--path-ignore-patterns`, filtered out of `run-affected` and run only in the dedicated required non-advisory `ubuntu-latest` CI job `ts-wall-clock-budgets` (display name `TS wall-clock latency budgets`; repository CI job set is twenty-six jobs: nineteen TypeScript jobs and seven bash jobs), so `ts-test`/`pnpm test` does not run them, the three contention-sensitive live-tree reader suites in `PARALLEL_ISOLATED_SUITES` (`tests/checks/forbidden-literals.test.ts`, `tests/checks/privacy-release.test.ts`, `tests/checks/namespace-gate-binding.test.ts`) run in a dedicated serial `--max-concurrency=1` child after the main child, excluded from the main child via repeated `--path-ignore-patterns` and existence-checked, never removed or skipped (explicit-target invocation runs only requested targets and only declared isolated suites among them, with no unrelated isolated suites injected), the wrapper refuses `--changed`, `--shard`, `--filter`, `--passWithNoTests`, `--bail` and wrapper-owned timing flags before spawn while full suite breadth, timing report, `--update-timings`, truncation, budget target and affected selection stay unchanged, duplicate test registration is removed by moving shared helpers from `*.test` modules into non-test `*-support.ts` modules without dropping tests (never `--no-isolate` or runtime filtering), no new typed verify configuration key is added, and the PH-03 measured default `--parallel=2` batteries in the change's `benchmark.md` finish in at most 1,440 s against the same-head serial reference (GH-639). GH-661: the final serial child spawns only `WALL_CLOCK_BUDGET_SUITES` and `ts-test`/`pnpm test` runs neither latency suite. GH-661 preserved coverage: every numeric latency budget, sample rule and harness timeout is unchanged (TC-DAEMON-121 cancellation 250 ms and stop 1 000 ms over five samples under a 60 000 ms timeout; TC-PROJ-037 p95 500 ms text/json, 4 000 ms 200-entry and 10 ms maintenance over ten samples under a 120 000 ms timeout), and dispatch parity (TC-PARITY-001..005 with their two 60 000 ms timeouts and 30 000 ms guards), TC-WATCHDOG-060 (30 000 ms guards) and deterministic daemon cancellation and durable release semantics remain in the local battery. Release and rollback (GH-661): released on the next `main-tools` build with no feature flag, migration, schema, state or published-content change; rolling back reverts the change commits (the `ci.yml` dedicated job, topology and pin edits, `WALL_CLOCK_BUDGET_SUITES`/`DEDICATED_CI_ONLY_SUITES` wiring and pins, docs and the changeset) restoring prior wiring while keeping local coverage. TDR-0098's role is unchanged (GH-661): its text stays as recorded, its timeout policy and two-phase serial-section mechanics remain authoritative for the kept local dispatch-parity suite and the per-test timeout policy, and the transferred membership of the two latency suites belongs to the dedicated `ts-wall-clock-budgets` CI job; amending or superseding TDR-0098 is a separate owner-accepted decision act outside this change | coordinator | M0-S9 | M2-S7 (suite-to-job mapping; delivered in GH-300) |
| `ados lint` | Schema and format conformance at write time for pm-notes, the delivery registry, the open-items store, the plan and the change contract; lands bundled with verify change (M0-S8). The plan target (`lint plan`) ships with the delivery plan schema (M1-S13, GH-226) and reports the shared `plan.*` identities plus `lint.document.unreadable`; the `--open-items` target ships with the typed store (GH-434) and the `lint change` target with the contract (GH-435), which runs nine ordered steps and appends one non-gating `gate.outcome` | lifecycle agents, coordinator | M0-S10 | M1-S13 (delivery plan schema; shipped in GH-226), M3-S4 (decision records, frontmatter, deploy checklist) |
| `ados workflow` | Lifecycle state for the change: `workflow status <ref>` reads the fold over the change's events, `workflow next <ref>` records one durable completion when the state's guard passes (over the recorded `change.preflight.v1` and `delivery.quality-gates.v1` outcomes, with `flagsConfirmed` and `ownerGatesCleared` among the facts) and prints the next allowed work, and `workflow reopen <ref> <state> --reason <RFIND-\|VFACT->` reopens a state with the finding or verified fact that authorised it; a flag confirmed after a completed preflight reopens it once with the confirmation's key in the landing commit body. Step progress is a `step done <ref> <PH-nn-Snn>` event, and the phase commit is derived by `commit --from-phase`. The state order follows the change shape — `light` omits `pre_code_read`, `flagged` and `phased` run it. The command surface carries no `phase` family; the superseding record is ODR-0008 ([Workflow Family](../../spec/features/feature-workflow-family.md)) | lifecycle agents | M6 (GH-436) | - |
| `ados step` | Step progress as an event: `step done <ref> <PH-nn-Snn> [--role] [--session] [--handover <file>]`, `step reopen <ref> <PH-nn-Snn> --reason <text>`, and `step handover <ref> --phase <PH-nn>` which drafts the bounded entry. The contract stays byte-identical; the change's `events.jsonl` is the progress record | lifecycle agents | M6 (GH-436) | - |
| `ados context` | The role bundle, section read and local-state scopes: `context bundle <ref> --for <role> [--phase <PH-nn>] [--ref <ref>]` serves the role's mandatory sections in declared order with a missing list, the revision and a sha256 bundle hash; `context get <ref> --section <id> --role <role> [--phase <PH-nn>] [--reason <text>] [--ref <ref>]` serves one section on demand; `context scopes <ref> [--ref <ref>]` returns the three resolved local-state scopes (`workstation`, `repositoryShared`, `changeLocal`) in machine and equivalent human output without writing a read record. All are read-only over the committed scope; bundle/get record one host-local read record ([Context Bundle](../../spec/features/feature-context-bundle.md)) | lifecycle agents, reviewer | M6 (GH-436; `scopes` GH-528) | - |
| `ados review` | The finding life cycle: `review finding add\|resolve\|accept\|withdraw\|list`, `review rounds allowed`, and `review verdict`. A finding is a `review.finding` event over `RFIND-<nn>` with five statuses, ten categories and a route by category; a round is earned only by a material finding in the round before and is requested with `review rounds allowed` before it starts; a material `design`, `contract`, `security` or `data` finding reports the flag it earns, that flag's add-ons and the `contract classify` command, and a material `code` finding on an unflagged surface reports the `process` finding ([Finding Life Cycle](../../spec/features/feature-finding-lifecycle.md)) | lifecycle agents, reviewer | M6 (GH-436) | - |
| `ados obligation` | The obligation run and mutation family: `obligation run <ref> --leg base\|candidate [--scope acceptance] [--id PROOF-<nn>]` runs the obligation set under the delivered command policy on the merge-base tree (by digest with the change's test files added for the acceptance base leg) or the merge candidate, recording status, counts, tree, command, duration, environment fingerprint, evidence reference and a `gate.run` capsule event; `obligation mutate <ref> --id PROOF-<nn> [--fault-set <name>] [--removal] --role reviewer` copies the working tree to a temporary directory, applies the declared fault set or reverts the change's source files with `--removal` inside the copy, runs the obligation's cited command through the delivered command policy, records leg mutant with an evidence reference and `gate.run` event, flags a survived mutation as a material coverage finding and appends one `delivery.obligation-mutation.v1` result to the host-local store under the project state root; the source tree and contract stay byte-identical ([obligation reference page](milestones/m6/commands/obligation.md)) | lifecycle agents, reviewer | M6 (GH-437; `run`/`--removal` GH-438) | - |
| `ados archive` | The archive tag recovery family: `archive retry <ref>` completes a failed archive tag create or read-back on the merged head without moving an existing tag, and `archive backfill --since <date or ref> [--apply]` plans historical landings in dry-run mode by default and creates only resolved, in-range tags with `--apply` over the bounded landed-request discovery read; a tag is `archive/<YYYY-MM-DD>/<changeRef>` with a `-2`/`-3` suffix only on an exact existing name; delivered by GH-546 with the M6 reference page `milestones/m6/commands/archive.md` | operator, coordinator | M6 (GH-546) | - |
| `ados evidence` | The host-level evidence vault family with eight verbs: `evidence put <ref> --file <path> --kind <kind>` (tool-only) stores a body under its content hash with producer, commit, tree, environment fingerprint, attempt id and a closed trust level (`claimed`, `tool-observed`, `independently-verified`) over the closed kinds `evidence`, `test-execution` and `video` (default `evidence`); `show`/`list` read metadata and availability, `get` reads the integrity-checked body and `get --out <path>` writes verified raw bytes exclusively outside the vault root refusing an existing destination (`state.write.failed`) and a destination inside the vault root (`change.schema.invalid`), and `keep --role pm\|ceo` pins a reference with no expiry or release surface in T5; `archive --out <path>` and `export --to <path-or-directory>` write the deterministic self-contained `delivery.evidence.package.v1` JSON+base64 package sorted by content hash while refusing existing and vault-root destinations, and `unpack --from <path>` validates the package completely before writing and restores every record metadata field and raw body byte-for-byte idempotently into the same-identity target vault. The vault lives under the configured project state root beside telemetry, never inside a worktree; retention is 90 days after closeout by default, 10 MB per body and 200 MB per change; a missing or expired body is reported absent and never green ([evidence reference page](milestones/m6/commands/evidence.md)) | lifecycle agents, reviewer | M6 (GH-438) | GH-443 (archive/unpack/export, `get --out`, `video` kind) |
| `ados db` | Session-database admin: size, list, prune, reboot helpers; dry-run by default | operator, coordinator | M0-S11 | - |
| `ados provider` | The AI provider family (model hosts only; tracker, VCS, and CI providers are adapters, not this family). Delivered subcommands: `resolve [--chain <name>] [--profile <name>]` (one chain decision; the only mutating path, persisting parks and announcements), `quota` (non-mutating condition evaluation for one provider or the default chain), `parks list` (read-only active parks, `--all` for expired and cleared, `--provider` filter), `profile resolve [--agent] [--for-spawn]`, `watch status [--provider]`, `simulate --fixture <path>` (offline replay with zero state, credential, network, and spend effect), and `migrate legacy [--profiles-dir <dir>] [--hook <path>] [--file <name>]... [--write]` (legacy policy as compatibility input with a per-source verdict: every mapped and every skipped source is named; a clean run exits 0, a partial run returns the proposal and report as data at exit 1, and a selected set with no mappable name refuses `provider.migrate.refused (no-mappable-source)`; nine closed refusal reasons — `no-source`, `unreadable-source`, `oversized-source`, `shell-construct`, `dynamic-value`, `target-exists`, `proposal-invalid`, `no-checkout`, `no-mappable-source` — and proposal-only unless `--write`). Subscription-first chain resolution with nine skip reasons, zone-aware peak windows, quota evaluation, budget gates, named self-expiring parks, and fail-loud announcements; `watch-stale` is the watch-only freshness condition. Mounted as the 29th prompt-required family (GH-350): the prompt-required inventory is exactly 40, with `products` 25th, `clones` 26th, `install` 27th, `loop` 28th, `provider` 29th, `push` 30th, `state` 31st, `decisions` 32nd, `contract` 33rd, `preflight` 34th, `sync` 35th, `context` 36th, `step` 37th, `workflow` 38th, `review` 39th and `obligation` 40th and last, and `supervise` 24th; `projects` and `repos` are the permanent byte-compatible aliases of the two live families | engines, coordinator | M0-S13 | M1-S21 (profiles, watching, auto-switch with revert, pacing); GH-350 (simulation, migration, watch freshness, and the mount) |
| `ados push` | The lane's own evidence push: one fast-forward push of the change branch through the delivered seam (fixed argv, non-shell, 60 000 ms injectable budget, one attempt, no force), structural branch resolution from the change record's `branch:` declaration cross-checked with the delivered convention read (a disagreement, no match, more than one match, or an unsafe name is a typed refusal with no act and no record), one durable `dispatch.lane-push` record, and the closed cause vocabulary on a refusal. Mounted as the 30th prompt-required family (GH-416); its evidence folds into the attempt as `lane-push:<verdict>` and `lane-push-cause:<cause>`, and `dispatch status` carries the additive `lanePush` fact; GH-439 adds the recomputed same-repository conflict verdicts to the push answer before pull-request creation with no state writes | lifecycle agents, coordinator | M4-S45 | GH-416 (lane-owned evidence push); GH-439 (recomputed same-repository conflict verdicts) |
| `ados sync` | The lane's sync before the pull request: one bounded base fetch through the fetch seam (`fetch --no-tags --refmap= <remote> <base>`, one attempt, 60 000 ms, only `FETCH_HEAD` written), one behind test, and one append-only merge when the lane is behind and its one merge iteration is unspent; one `dispatch.lane-sync` record per invocation that performed an act, the five-value answer (`up-to-date`, `synced`, `conflicted`, `failed`, and the answer-only `sync-budget-exhausted`) with the `consumed` and `behind` members, and `--check` reporting the newest record plus `behind` without fetching. Mounted as the 35th prompt-required family (GH-412) | lifecycle agents, coordinator | M4-S46 | GH-412 (lane sync before the pull request) |
| `ados closeout` | One idempotent post-merge transaction, dry-run by default and mutating only with `--apply`: ticket-to-done, lifecycle label sweep, unassign, owed-flip sweep, comment resolution, checkout restore, recorded worktree removal, squash-safe local branch cleanup, and on a merged applied closeout the idempotent removal of the per-change `<changeFolder>/.local` scratch without touching the repository-shared local scope. Harness session telemetry capture is explicitly deferred to M1-S11 and is not part of this command. | coordinator | M0-S14 | M1-S11 (harness telemetry capture), M1-S12 (capsule promotion, judgment residue, full mechanical sweep) |
**Required CI fan-in posture (GH-665, branch decision (b)).** The baseline twenty-six-job CI set (nineteen TypeScript jobs and seven bash jobs) is retained: no `ts-fan-in` job exists in `.github/workflows/ci.yml`, `TS aggregate check` remains the authoritative aggregate, the verify suite-map mirror stays `TS aggregate check`, and the `ci-bindingness` allowance is reverted so every `if: always()` on `ts-*` jobs is refused while the fan-in negative workflow fixtures remain test-only fixtures refused by `ci-bindingness`. The committed `CI_OPERATION_COVERAGE` matrix in `scripts/checks/ci-topology.ts` now maps seventy-three operations — all twenty-one local aggregate steps, every unique operation of the baseline CI jobs, and the seven mapped setup operations (`pnpm-install`, `git-fetch-main-tools`, `git-fetch-corpus-baseline`, `fresh-clone-checkout`, `plugin-chmod`, `install-jq` and `node-version-record`) with their declared duplicate occurrences — to exactly one authoritative execution with declared retained-baseline-duplicate occurrences; `coverageViolations` enumerates every live workflow run step so an operation absent from the matrix, including a duplicated setup operation, fails by name with a planted unmapped live-operation fixture, and the committed `BRANCH_A_REPLACEMENTS` declaration enumerates the exact branch (a) duplicate-line replacements without applying them. The shadow-versus-authoritative comparison is recorded from real public Actions runs at the evaluated SHA `a5a6f3dd8d2a3a0f7c2af4762aa99075a5dc35aa` (push 51647807170 and pull_request 51652380804) and the post-change retained-baseline run 51656419585 at `44693f2aeb07689a359023bccbbb29cd02b713d9` in `doc/changes/2026-12/2026-12-24--GH-665--required-ci-fan-in/ci-fan-in-evidence.md`: 24 of 26 jobs succeeded, `TS tests` and `TS aggregate check` failed only on the missing-changeset precondition, the aggregate aborted at `changeset-precheck` leaving the remaining local steps unreached, so per-operation equivalence was not demonstrated; the gap is the missing release changeset (added by this change) and the reason is that branch (a) is permitted only on demonstrated equivalent coverage. Timings are reported as two separate metrics: runner-minutes (sum of job durations, with queue and run minutes where available) and elapsed critical path (workflow start to finish including queue time), comparing the shadow 27-job revision as baseline with the post-change retained-baseline 26-job run and disclosing that the pair is not a like-for-like job-count baseline. The change makes no branch-protection edit, adds no advisory or skipped job, no new checker script under `scripts/checks/` and no second gate cache, and keeps the twenty-one-step local `pnpm check` chain byte-unchanged with every baseline job identity and unique check preserved. Rollback reverts the change commits restoring the workflow, topology pins, suite map, docs and changeset with no schema, state or data migration; the irreversible surface is confirmed active (owner commit fda81101e) with owner sign-off retained as an owner gate at blockers sync/DoD.

The adapters package is not a command. It implements the primitive ports
(concepts/agent-primitive-surface.md) with capability flags and embedded
metadata, verified by the conformance suite
(concepts/adapter-conformance.md). Primitive ports, the credential
port, and the embedded metadata envelope ship in M0-S12; client seeds
with trap catalogs (GitLab, Jira, plus a minimal GitHub read slice so
this repository dogfoods status and verify from M0) ship in M0-S19; the
conformance suite lands in M0-S20; adapter completion is M3-S3 (full
GitHub, Azure on demand).

### M1: Delivery engine and autonomous dispatch

| Command | Purpose | Primary user | Delivery | Extended |
|---|---|---|---|---|
| `ados watchdog` | Multi-signal liveness checks: pre-flight refuses non-base or dirty checkout; teardown restores on every exit (checks; it does not run) | coordinator, engines | M1-S1 | M1-S15 (progress-based liveness signals) |
| `ados state` | Validated state admin: schema checks at every read/write boundary (delivery registry, retro registry, action registry, ceremony artifacts), classification of unknown, repair guidance, `state repair <ref> --file <path>` for a lint-rejected tool-written file, and `state migrate <ref> [--dry-run]` for the one non-lossy conversion of an earlier-shape change folder (GH-435) | engines, coordinator | M1-S2 | M3-S6 (backup, restore, migration); GH-435 (`state repair`, `state migrate`) |
| `ados doctor` | Doctor-style checks for repo, tracker, provider, state, CI wiring, each with a fix hint (diagnoses and prescribes) | operator, coordinator | M1-S3 | - |
| `ados merge` | Merge transaction helper: verify gates fresh, squash, verify the merge landed; the gate set is config-declared, versioned data; a refusal names the failed gate with inline evidence; the freshness bound covers tracker state as well as CI; owner-gate classification is policy-as-data and every override is a recorded waiver | coordinator | M1-S4 | - |
| `ados verify deploy` | Deploy verification by job trace, never by job status | coordinator | M1-S4 | - |
| `ados plan` | Machine-readable delivery plans: validate (schema: per-phase files/packages/folders scope, done-artifacts, leases, weight class, declared interactions, ceremony tier as data), diff (declared scope versus actual branch diff), overlap (pairwise: run in sequence with overlapping paths named, or parallel); feeds the ready-for-development gate. Shipped in GH-226 (M1-S13); legacy `chg-<ref>-plan.md` remains readable with a classified transition verdict while `chg-<ref>-plan.yaml` is authoritative | lifecycle agents, coordinator | M1-S13 (shipped in GH-226) | - |
| `ados contract` | The change contract family (M6, GH-435; GH-526 adds `path-sync` and the write-time invariant gate; GH-544 adds `work.impactAnswers` and the set/revise impact refusal; GH-584 adds `path-sync --from-diff` and the step done path-only lint refusal): `set` (the author's one-pass write, or the printed form when given no file), `add` (one item or a list, with `--id` as an update), `revise` (a new revision, identifiers kept), `path-sync` (bounded single-phase declared-path reconciliation in the `--from-file <form> --role contract-author|coder` mode with one existing phase id with compact `add`/`remove` lists of at most 32 entries each, plus the mutually exclusive `--from-diff --role contract-author|coder` mode that reconciles declared paths from the diff after a current-HEAD path-only red `change.lint.v1` outcome (its only non-passing gate is `paths` with `change.paths.unmodified` or `change.paths.out-of-scope`, counting `skipped` as passing) with no live surface-map finding and no impact pin surviving reconciliation on the reconciled draft: removing each unmodified declared write path from every phase and exact step path that declares it regardless of phase completion while every phase retains at least one effective declared path (emptying is judged on the net reconciled phase result after additions attributed to the phase, so a replacement path added in the same diff prevents the refusal, and a removal that would still leave a phase with no effective declared path refuses whole `change.schema.invalid` at field `paths` naming the phase and the `--from-file` form and instructing the caller to include the replacement add path in the same form, so a phase never empties), adding each out-of-scope diff path outside the change folder (a deleted path stored with `edit: delete`) to the phase attributed by a bounded 20-commit newest-first per-path walk that reads each path through a literal pathspec (`:(literal)<path>`) so glob metacharacters match only that exact path and skips commits carrying a `Contract-Revision` trailer and trailerless commits (last declared phase fallback), refusing whole a declared write path the diff deleted or renamed naming the `--from-file` remove or revise action with replacement-add guidance (include the replacement add path in the same `--from-file` form when removing a phase's last path) (`jaiship contract path-sync <ref> --from-file --role coder`), refusing a modified `change.map.protected` path whole, leaving criteria, proofs and phases unchanged, and recording one revision and one `contract.written` event with reason naming every moved path and target phase and head-derived same-head replay; both modes write paths only with no flags, bump the revision with identifiers kept, land one commit, record `generatedBy: contract path-sync@0.1.0` recognized by lint provenance, and are replay-safe), `classify` (the flags section only, with a propose read that writes nothing and prints each proposed flag with the map, history or coverage fact that proposed it), `show` (the rendered contract and what changed since a revision) and `ids` (every identifier with kind, status, home and revision). An over-cap generated `path-sync --from-diff` event payload (over the 4 KiB capsule payload cap) refuses whole `change.budget.exceeded` at field `paths` naming the `--from-file` route (`jaiship contract path-sync <ref> --from-file --role coder`) to split the moved paths across bounded 32-entry forms with zero bytes, no event and no commit. One exported domain function `evaluatePathSyncFromDiff` is the single exported clearability evaluation: it covers net-result emptying, live map findings, impact pins on the reconciled draft and the 4 KiB payload budget cap, and both the write trigger and production admission consume it with no private predicate copy. Every write runs the delivered typed change-folder transaction, carries `--role`, and appends `contract.written` (or `change.classified` for `classify`). The shared write-time invariant gate refuses a `PH-00` phase id (`change.schema.invalid` at `work.phases[i].id` naming the `PH-01` convention), a bare directory path lacking a trailing slash (`change.schema.invalid` naming the trailing slash), a phase title failing the verb-phrase grammar or the derived 72-code-unit phase commit-subject bound (`change.phase.title.invalid`; maximum title length `68 - type.length - changeRef.length` UTF-16 code units, 57 for `chore` at ref `GH-526`, 59 for `fix`, 58 for `feat`, `commitTypeForPhase` `chore` for `PH-nn`), and a projected plan-validation error (`change.schema.invalid` at the named plan field), writing zero bytes, no event and no commit. For `set` and `revise` only, a second write-time hook runs the bounded offline reverse index over `tests/**` and `doc/**` excluding `doc/changes/**`, `doc/decisions/**`, `doc/inception/**` and `doc/planning/**` except `doc/planning/oss-tooling/**` over declared source paths under `packages/`, `scripts/`, `schemas/` or `.opencode/`, taking only locally declared exported symbols including generators and three-or-more-segment dotted contractual-code literals, suppressing identifiers matching more than three corpus files (three-file ubiquity cutoff, bounding false positives without live corpus-count or exact-pin-total claims), reading declared source paths without the 256 KiB cap while corpus files stay bounded at 5000 files and 256 KiB per file, tokenizing each corpus file once per composition, deriving diagnostics lazily and sharing `impactInputOf`/`impactPinDetail` with lint and preflight plus the shared `impactBoundsDetail` helper; refusing an undeclared, unanswered pin `change.impact.undeclared` (field the pinning path, detail naming the declared source path and linking identifier) with zero bytes, no event and no commit; a pin is declared in effective work paths, `proofs.tests` or `goal.docs` or answered in the closed `work.impactAnswers` `{ path, reason }` field with a trimmed non-empty one-line reason (no leading or trailing whitespace), while `add`, `add-batch`, `classify` and `path-sync` are unchanged; `ImpactScanDiagnostics` renders corpus truncation and sorted oversized skips through `impactBoundsDetail` as the non-gating `change.impact.bounded` lint warning and in the preflight impact check detail, and one answer type is aliased `ContractImpactAnswer`/`ImpactAnswer`. `conflicts <ref> <ref>` is the read-only same-repository conflict verdict over two stored current-repository contracts returning `delivery.contract-conflicts.v1` with the closed verdict `parallel|serialize|order`, conflict class, lock class, overlapping paths, reason and deterministic order, writing no file, event or commit; `contract conflicts` is delivered by GH-439 | lifecycle agents | M6 (shipped in GH-435; `conflicts` delivered in GH-439) | GH-526 (`path-sync`, write-time invariant gate); GH-544 (impact scan, `work.impactAnswers`); GH-584 (`path-sync --from-diff`); GH-439 (`contract conflicts`, lock classes and escalation) |
| `ados preflight` | The pre-reader check (M6, GH-435; GH-544 adds the eighth `impact` check): eight ordered checks over injected facts — cited paths and anchors, versions through an injected resolver, cited commands once under the command policy, the derived changed-literal set over repository/tests/CI/docs, the CI gate names, the proof join, the impact scan of declared source paths against the bounded offline reverse index over `tests/**` and `doc/**` excluding `doc/changes/**`, `doc/decisions/**`, `doc/inception/**` and `doc/planning/**` except `doc/planning/oss-tooling/**` over the narrowed derivation (locally declared exported symbols including generators and three-or-more-segment dotted contractual-code literals, three-file ubiquity cutoff, deterministic bounded scan), with declared source paths read without the 256 KiB cap and corpus files bounded at 5000 files and 256 KiB per file (category `impact`, code `change.impact.undeclared`, field and subject the pinning path with the source path and linking identifier in detail from `impactPinDetail`, cleared by a declaration in work paths, `proofs.tests` or `goal.docs` or a closed `work.impactAnswers` `{ path, reason }` entry with a trimmed non-empty one-line reason), with lazily derived `ImpactScanDiagnostics` truncation and sorted oversized skips rendered through `impactBoundsDetail` in the impact check detail and the same bounds emitted by `lint change` as the non-gating `change.impact.bounded` warning, and a ticket's typed block between `obligations` and `typed-block`. A miss exits 1 with a deterministic mechanical `RFIND-`; a pass writes no artifact byte and the run appends one non-gating `gate.outcome` | lifecycle agents | M6 (shipped in GH-435) | GH-544 (eighth `impact` check) |
| `ados commit` | Commit primitive: computes a conventional commit message from uncommitted files plus change context (ref, phase, plan phase), stages precisely (tracked work with drift disclosed; untracked only inside the declared scope; strays never), runs the deterministic safety pass before any transport, and performs record-plus-commit atomically on phase completion. One constrained model call behind an ordered transport seam (core-owned inference, harness one-shot, marked template fallback), commitlint-aware validation with one retry, and a `commit.telemetry` event per landed commit. Shipped in GH-227 (M1-S14); GH-439 adds the same-repository path fence (`commit.path.hard-locked` before staging or committing with zero landed work, non-gating `softOverlaps`, `change.paths.out-of-scope` scope findings and never-gating `change.paths.undeclared` warnings) | lifecycle agents | M1-S14 (shipped in GH-227) | GH-439 (path fence and commit.path.hard-locked) |
| `ados board` | Fleet board: active lanes, open owner gates, owner asks with drawn defaults, retro improvement actions with their aging state, and parked work on one screen, projected from the shared `delivery.status-facts.v1` bundle, the repository's action registry, and the delivered lane fold; repository-keyed with the default invoking checkout, `--project <repoKey>`, and `--all` bounded to 128 included repositories with counted overflow. The delivered 24 h / 72 h gate SLA, waiver recording, ranking, per-repository cap, and idempotent decision append are preserved. Mounted as the 21st prompt-required family (GH-297, M2-S4 delivered) | operator, coordinator | M1-S5 | M2-S4 (delivered); M2-S10 actions section (shipped in GH-287) |
| `ados brief` | Delivered in GH-228 (M1-S6): deterministic render-only owner brief from the same collector state as the status digest (one source of truth) with explicit placeholders; no LLM in the render path; decision-first layout; carries ready-to-merge, blocker questions, owner-gate ages as anchored actions. Collector unavailability renders at exit `0` as named surface evidence; only containment identities fail; GH-439 adds the additive same-repository `conflicts` list when at least one conflict concerns the change | operator | M1-S6 (delivered in GH-228) | GH-439 (additive same-repository conflict verdicts) |
| `ados mcp` | Minimal MCP mirroring the CLI scope over proven engines: status, verify-artifact, gate report | sessions | M1-S7 | M3-S2 (full MCP with batch semantics) |
| `ados retro` | Retrospective evidence pipeline: collection, registry hardening, shape-crash guards, export; home of the periodic memory audit; runs retro levels on demand per concepts/retrospectives.md. The additive `action` verb group (`file`, `close`, `list`) is the retro action registry: five-field filing with the verification artifact, derived aging, explicit two-plane closure, and the fixed improvement WIP limit; the board's `ACTIONS` section and the retro follow-through fold read it (GH-287, M2-S10). The additive `retro conflicts <ref> --base <base> [--json]` verb is the read-only conflict-prediction audit (GH-442): it recomputes each recorded verdict through the delivered engine against the actual landed diffs, reports `delivery.retro.conflict-audit.v1` with the drift, per-peer rows, coverage census and design-pack rate, and never gates a merge | coordinator | M1-S8 | M2-S10 (action registry; shipped in GH-287); GH-442 (conflicts audit) |
| `ados blockers` | Typed blocker and question channel: typed questions (decision-needed with options, spec-ambiguity, credential-missing with variable name only, external-wait) published to the state layer, ranked in digest and brief, answerable as data; answers resume lanes without re-entering delivery sessions; one mechanism, two audiences (owner gates and coordinator) | coordinator, operator | M1-S16 | - |
| `ados queue` | Programmatic delivery queue (accepts `--watch` with a resident daemon; degraded polling without one): dependency graph, ready-set, per-remote single-flight (the only structural lane cap), preemption with named park state, build-weight classes, closing-beats-opening ranking, and park/resume that re-checks an active park on the configured per-type interval; one-shot operation computes the next action without a daemon. Ships `ready`, `list`, `plan`, `add`, `prioritize`, `dep`, `claim`, and `release` (GH-237, M1-S17); GH-292 (M2-S15) adds the three lifecycle semantics: reason-bearing removal (`queue remove <ref> --reason` over the closed `landed`/`abandoned`/`superseded`/`reconciled` vocabulary with the append-position presence rule), the explicit dependency grammar (`queue dep add` / `queue dep remove` over the preserved two-positional add), and tracker-truth reconciliation (`queue reconcile [--ref]`, bounded at 100 examined entries, fail-closed on an unreadable tracker), with per-ref single-flight admission refusing a second dispatch for a ref with an active lane (`queue.single-flight` naming the holder at the envelope root) and automatic `landed` removal inside `closeout --apply`; GH-439 adds same-repository hard/soft lock admission (hard overlap refuses `queue.lease-conflict`, soft overlap admitted non-gating in `softOverlaps`, another repository contributes no lock) and additive pairwise conflict verdicts | coordinator | M1-S17 (shipped in GH-237) | GH-292 (M2-S15 lifecycle completion; shipped); GH-439 (same-repository lock admission and conflict verdicts) |
| `ados lanes` | Lane observation surface: `lanes list` and `lanes show <ref>` render lanes with state (delivering, idle-with-reason, parked, merge-ready, in-review, failed), lease holders and scopes, restart counters, and the resume-amplification signal. `--watch` is accepted (GH-238): it streams bounded daemon frames when the daemon is reachable and declares degraded bounded polling at exit 0 when it is not | coordinator | M1-S17 | - |
| `ados daemon` | Delivered (GH-238) resident dispatch daemon: start [--foreground], stop, status [--live], install, uninstall; single-instance enforcement with fence-token takeover, crash-safe state, dispatcher never a lane, prepares and queues merges but never fires them, startup reconciliation with lane classification and durable restart budgets, trust model: the filesystem same-user boundary with a reserved caller-principal seam; absence or failure degrades to the CLI one-shot path; communication contract: state-mediated truth with a local control socket as optimization (wake-now, live streams), every interaction carrying a state-only fallback | coordinator | M1-S18 | M2-S2 (supervision battery over its lanes) |
| `ados coordinator` | Delivered coordinator-session supervision (M1-S23, GH-241): `start --foreground [--fresh-budget]`, `stop`, `status [--live]`, and one bounded `tick`; an append-only instance lease with liveness-first atomic claim and one-record stale takeover, a recorded join-or-resume-or-spawn decision, artifact-evidence stuck detection with the `progress-bound` corroborator, identity-verified kill-with-grace over the delivered `DaemonProcessPort` (additive `SIGKILL` and optional `startTimeMs`), a distinct durable per-epoch restart budget, loud owner-brief exhaustion escalation through the delivered blocker channel with a reserved render-first slot, and wake-on-typed-question within one collection cycle; v1 is foreground-only and coordinator OS-unit hosting is the M1-S18 seam; the `delivery.coordinator.v1` payload and the six additive `coordinator.*` records carry the telemetry | coordinator, operator | M1-S23 (delivered in GH-241) | - |
| `ados spend` | Spend read side v0: per-ticket and per-phase tokens by class, calls, per agent and model from closeout-captured telemetry; resume-amplification metric and restart counts | operator, coordinator | M1-S19 | M2-S6 (burn-rate alarms, quota snapshots, ceremony share) |
| `ados dispatch` | The typed per-ticket dispatch loop (spawn, watch, classify, summarize with the key=value continuity contract) beside the bash stack: spawns sessions through the harness adapter over an execution-environment descriptor with a deny-by-default env allowlist; result `merged` means already-merged detection, never a merge fired by dispatch (constraint 9); dual-run with verify-change evidence, then per-repo handover (new stack authoritative, bash fallback with deprecation pointers) after two clean weeks per repo | coordinator | M1-S9 | M2-S12 (attempts read side, resolve `mode`/`repository`/divergence counts, shared summary divergence block) |

### M2: Ceremonies, measurement, and memory

| Command | Purpose | Primary user | Delivery | Extended |
|---|---|---|---|---|
| `ados supervise` | Delivered (GH-295): the operator-invoked supervision battery under `delivery.supervision.v1` — one run reads the invoking checkout's records once and classifies every lane and supervision claim as `progressing`/`stalled`/`unknown` from artifact evidence alone (delivered corroboration bound, prefill-safe rule, lying-liveness detection), carries heartbeat and live holder plus non-empty evidence, parks a corroborated stall with the `liveness-stall` cause and a non-null `until`, reports the safe-boundary intent over a held session, composes restart admission over the delivered economics (terminal exhaustion plus one typed question), and refuses a per-action double act with `supervise.duplicate-supervision` (per-ref claims reuse `queue.single-flight`). Mounted as the 25th prompt-required family (GH-295, M2-S2 delivered) | coordinator, operator | M2-S2 (shipped in GH-295) | a resident supervise cadence stays future work |
| `ados ceremony` | Delivered (GH-296): ceremony runner: artifact-verified, resumable, compact at boundaries, tiered intake; the ceremony tier engine (per-tier phase sets and escalation triggers as data, consuming M1-S13 plan tiers); the built-in set: morning brief, retro evidence pass, sprint rollover, night-watch, testing-session assessment, decision-record mirror sync; ceremonies are declared units, so projects can add their own; retro ceremonies follow concepts/retrospectives.md (levels, triggers, follow-through-first) | coordinator | M2-S3 (shipped in GH-296) | - |
| `ados steer` | Queued steering notes delivered at phase boundaries; owner asks batched with measured aging; the first message type of the typed message contract (origin, receipt, TTL), extensible to agent-to-agent messaging (concepts/inter-agent-communication.md) | operator, coordinator | M2-S5 | - |
| `ados metrics` | Delivered (GH-299): the read-side metrics family under `delivery.metrics.v1` — ceremony share, cycle time, CI failure rate, and escaped defects with basis, measurement kind, window, and sample; the per-dispatch tokens/cost/restarts block composed from the delivered `spend` fold; burn-rate alarms against the repository-committed `metrics.burn-rate` node with exactly one alarm per crossing; the live comparison view under the committed protocol (`insufficient-sample` below five, the proxy-vs-native caveat on cross-kind rows); classified absence per section and the one `metrics.baseline-unreadable` identity. Mounted as the 24th prompt-required family | coordinator, operator | M2-S6 (shipped in GH-299) | - |
| `ados repos` | Delivered (GH-309; permanent alias since GH-408): the delivered flat record set under `repos.v1` — `data.repos[]` with `repoKey`, root, state location, daemon reachability, handover state, `reversible`, and the read-time `handoverGate`, byte-identical on success and on failure. The live family name is `clones`; both surfaces render from one model | operator, coordinator | M2-S11 (shipped in GH-288) | GH-408 (live `clones`, alias `repos`) |
| `ados products` | Delivered (GH-408): the live product surface under `products.v1` — `data.products[]` with `productKey`, `name`, an optional `workspaceRoot`, and members with `cloneKey`, tracker kind, state, health, and daemon reachability, plus optional `partial`/`degradedMembers[]`; `products list --product <productKey>` scopes to one product, and the family has no `--flat`. `projects` is its permanent byte-compatible alias | operator, coordinator | M4-S40 | GH-408 (mechanical rename) |
| `ados clones` | Delivered (GH-408): the live flat record set under `clones.v1` — `data.clones[]` with `cloneKey`, root, state location, daemon reachability, handover state, `reversible`, and the read-time `handoverGate`, plus `hostIndexRevision`. `repos` is its permanent byte-compatible alias and `clones` classifies under the retained `repos.*` identities | operator, coordinator | M4-S40 | GH-408 (mechanical rename) |
| `ados projects` | Delivered (GH-309; permanent alias since GH-408): the products enumeration under `project-groups.v1` — configured products with `groupKey` and their member repositories (`repoKey`), their health, and their state; `projects list --project <productKey>` scopes it and `projects list --flat` keeps the delivered `projects.v1` payload reachable permanently. The live family name is `products`; the `projects.*` identities and their runtime text are retained | operator, coordinator | M2-S11 (shipped in GH-288 as the flat record set); M2-S18 (group surface, shipped in GH-309) | GH-408 (live `products`, alias `projects`) |
| `ados events` | Subscribe event-taxonomy reference: `list` / `describe <topic>` over the six declared topics (`queue` and `lanes` snapshot topics; `queue.graph`, `dispatch.attempt`, `phase.state`, `blockers.state` event topics) with their shapes, kinds, payload fields, lane rule, ordering guarantee, and overflow-to-repoll rule. Shipped in GH-290 (M2-S13) | sessions, coordinator | M2-S13 (shipped in GH-290) | - |
| `ados steer` | Delivered (GH-298): the owner steering family under `delivery.steer.v1` — `send` files one bounded note on the shared typed message record with drawn defaults (kind `request`, priority `normal`, ttl `24h`, ref `null`) and the derived origin block; `list` renders queued/landed/expired side by side with receipts and counted caps; `read` is the boundary read point (every due note lands in one batch with a receipt, `ttl-elapsed` is a classified non-applied outcome, a closed boundary declines, and the open owner asks batch with the delivered drawn-default join); `complete` closes a landed note against its proving artifact. Mounted as the 23rd prompt-required family (GH-298, M2-S5 delivered) | owner, delivery | M2-S5 (shipped in GH-298) | agent-to-agent messaging extends the same record later |

`attempts` is a `dispatch` subfamily — `dispatch attempts [--ref <ref>]
[--limit <n>]`, the per-ref evidence read side (M2-S12, shipped in GH-289) —
and not a root family; it adds no prompt-required entry and no root-listing row.
Boundary note: the naming boundary is `repos` = the flat record set of managed checkouts (and, later, its clone/branch/worktree hygiene subcommands) and `projects` = the group surface; the rename rule pins the transition and the two names never carry the same meaning.

### M3: Surfaces, adapters, validators

| Command | Purpose | Primary user | Delivery | Extended |
|---|---|---|---|---|
| `ados harness` | Harness integrations: list configured harnesses; install or update the ados plugin for a harness (opencode, Claude Code; pi.dev candidate), generated from the canonical source with sync verification (concepts/harness-adapters.md) | sessions, operator | M3-S1 | - |
| `ados policy` | Policy as code, two jobs: fleet policy check and apply (declared repository policy: branch protection, required checks, merge rules) with exception profiles and timestamped snapshots for rollback and forensics; and a rules register that flags prose rules without a mechanical check (concepts/policy-as-code.md) | operator, coordinator | M3-S5 | - |
| `ados memory` | Memory governance family: lint (schema, provenance, budgets, index coverage), candidates, promote, supersede, conflicts, stale, doctor (full audit), compile (render canonical memory into each harness's native formats) | all agents, coordinator | M3-S8, M3-S9 | `doctor` continues the health-check family; see concepts/memory-architecture.md |

### M4: Public release readiness

| Command | Purpose | Primary user | Delivery | Extended |
|---|---|---|---|---|
| `ados update` | Self-update to pinned tagged releases (the stable install source) | operator | M4-S2 | - |

---

## Foundation stories without a user command

These build the substrate every command consumes; they are delivered in M0
unless noted.

| Story | What it delivers |
|---|---|
| M0-S1 | Six-package monorepo, pnpm + Bun, CI fast loop, publish guard |
| M0-S2 | Branding seam (working name ados), forbidden-literal test with the legacy adapter allowlist, legacy env/config adapter, telemetry schema |
| M0-S3 | CommandResult envelope and the internal error table |
| M0-S5 | Local-first state layer behind an implementation-neutral abstraction |
| M0-S15 | Privacy and no-cloud guards in CI |
| M0-S16 | Interim mitigations (docs and config only) |
| M0-S17 | Decision records and the measurement baseline; command-name lock |
| M0-S18 | License registry under doc/legal/ plus the CI license gate |
| M4-S1 | Naming freeze and rename drill; the first slice (the executable name and local install posture) is delivered by GH-320 |
| M4-S4 | Merge the tooling branch to the default branch |
| M4-S5 | Bash stack retirement (compatibility wrappers during the window, then removal) |

---

## Plain-language notes (commands that need a second look)

- `brief`: the owner's one-screen summary, rendered from live collector
  data, never chat. Example: three decisions aging past SLA, two red
  pipelines, one parked lane, one line each.
- `board`: the whole fleet on one screen (lanes, gates, owner asks, parked
  work). Brief is the narrative digest; board is the state grid.
- `ceremony`: the scheduled factory rituals (morning brief render, retro
  pass, sprint rollover, night-watch) run deterministically, with catch-up
  when a scheduled run was missed. The ceremony set is declared, not
  hardcoded: the built-ins ship with the tool and projects declare their
  own.
- `steer`: a note that reaches a running delivery at its next phase
  boundary, with a receipt. How the owner changes course without killing
  the session ("hold the merge until I review").
- `spend`: cost truth from the event log: burn by agent, model, and
  ticket; quota snapshots; alarms that catch silent overnight churn.
- `watchdog` versus `daemon` versus `supervise`: watchdog checks
  (pre-flight, teardown, liveness probes); daemon runs (the resident
  scheduler that starts lanes and drives the queue, M1-S18); supervise
  watches (the supervision battery that detects stuck or lying deliveries
  and applies restart policies over the daemon's lanes, M2-S2). Watchdog
  checks, daemon runs the loop, supervise runs the watch.
- `blockers`: typed questions with answers as data. Blockers publish from
  lanes as typed records (decision-needed, spec-ambiguity,
  credential-missing, external-wait), rank in the digest and brief, and
  resolve with one answer command that resumes the lane without re-entering
  the delivery session. Owner-gate asks render through the same mechanism.
- `plan`: declared scope, not prose. The machine-readable plan says which
  files, packages, and folders each phase touches, what artifact proves
  the phase done, and which leases and weight class it needs. Overlap and
  parallelism are computed from it; nobody reads a diff to guess.
- `doctor`: diagnose and prescribe. One command checks repo, tracker,
  provider, state, and CI wiring, and prints a fix hint for each failing
  check.
- `phase`: the only way to mark a lifecycle phase complete or reopened (a
  reopen requires a reason). It writes the ledger every verification reads.
- `lint`: document conformance (are the pm-notes and decision records
  well-formed). Verify is evidence against reality; lint is schema and
  format.
- `provider`: the AI model routing engine. `resolve` returns one chain
  decision and persists parks and announcements; `quota` inspects conditions
  without writing state; `parks list` reads the park projection. None of
  them sleeps or spawns. Tracker, VCS, and CI providers are adapters, not
  this command.
- `status`: the read-only first-call digest. Nine sections in fixed order,
  each with an explicit evidence state; a failed, absent, or unattempted
  read is reported as degraded, unknown, unavailable, or not-delivered,
  never as clear or zero. The queue/lane section remains a declared
  `not-delivered` gap of this collector after M1-S17 ships the engine; the
  digest is not wired to it, so an empty queue is never implied, and
  `queue ready` (M0-S7) remains the separate ready-set command.
- `policy`: policy as code. Declare what repos should enforce (branch
  protection, required checks, merge rules); check reports drift across the
  fleet; apply fixes it with a rollback snapshot first. Also the rules
  register: a written rule without a mechanical check behind it is flagged,
  so prose rules are never mistaken for enforced ones.

---

## Strangler mapping (current stack to new commands)

The bash stack keeps running until each replacement passes parity. Parity is
per-collector or per-engine, never per-digest. Stays-bash rows are
deliberate: those scripts are deprecated during the window and removed at
M3-S7 or M4-S5 without a replacement.

| Current tool | New command | Parity point |
|---|---|---|
| deliver-ticket.sh | `ados dispatch` + `ados verify change` | Dual-run pilot (M1-S9); per-repo handover after two clean weeks of verify-change evidence (M1-S9) |
| per-repo status collector scripts | `ados status` | Parity per collector, tracker included (M0-S6); digest parity only when every collector is verified |
| pm-liveness.sh | `ados watchdog` + `ados daemon` liveness | Watchdog checks (M1-S1); progress-based liveness so prefilling never reads as stalled (M1-S15) |
| merge gate battery (manual) | `ados verify gates` + `ados merge` | Gate battery cited per merge (M0-S9, M1-S4) |
| provider resolver hooks (legacy bash) | `ados provider` | Ported provider test battery (M0-S13) |
| manual closeout ceremony | `ados closeout` | Idempotent dual-run (M0-S14); full mechanical sweep with judgment residue (M1-S12) |
| session-database admin prototype | `ados db` | Prune idempotent, no live lock deleted (M0-S11) |
| CI and runner health checks | `ados doctor` | Fix hints per failing check (M1-S3) |
| batch-deliver.sh | `ados queue` + `ados daemon` | Scheduling engine one-shot mode (M1-S17); continuous operation under the daemon (M1-S18) |
| ceo-loop.sh | `ados coordinator` (delivered, GH-241) + `ados daemon` (loop driving) | The delivered `coordinator` family is the typed replacement for the loop's actual function (context resume decision, stuck detection, kill with grace, restart budget, wake-on-question); daemon loop-driving hands over at M1-S18. Together they clear the M4-S5 bash retirement |
| ceremony scripts | `ados ceremony` | Delivered (M2-S3, GH-296): six built-ins and product declarations run through one artifact-verified runner; the six built-ins are parity-tested through one path |
| repo sync and branch utilities | `ados repos` | Delivered (GH-309; permanent alias since GH-408): the delivered flat record set under `repos.v1` — `data.repos[]` with `repoKey`, root, state location, daemon reachability, handover state, `reversible`, and the read-time `handoverGate`, byte-identical on success and on failure. The live family name is `clones`; both surfaces render from one model | operator, coordinator | M2-S11 (shipped in GH-288) | GH-408 (live `clones`, alias `repos`) |
| metrics collector | `ados metrics` | Thresholds and windows (M2-S6) |
| memory audit | `ados retro` | Folded into the retro pass (M1-S8) |
| workspace-specific scripts | stays bash | Deprecated during the window, then removed; no replacement |

---

## Deferred or out of scope

- `ados schedule` (cron/systemd plumbing): absorbed into `ados ceremony`
  (M2-S3) and `ados supervise` (M2-S2). No separate command.
- Minor utilities (spec-coverage, merge-stats report, session manager):
  candidates for a later `ados metrics` extension or post-M4; not in
  M0-M4.
- `ados ticket` (backlog creation and refinement as a command): the
  lifecycle agents and tracker cover it today; revisit after M2.
- Remote connection command: lands when a remote-service track defines its
  contract. Only the neutral extension hooks are in scope here (M4-S6).
- Hosted-only commands (inbox, relay admin, fleet supervision): proprietary,
  never committed in this repository.
- `ados queue` ships the full family — `ready`, `list`, `plan`, `add`,
  `prioritize`, `dep`, `claim`, and `release` — with `ready` delivered earlier
  as the M0-S7 ready-set; GH-292 (M2-S15) extends it with `remove`, the
  `dep add`/`dep remove` grammar, and `reconcile`. This registry note records
  the family so it does not read as a partial surface; the rendered per-family
  help surface is the CLI's own `--help`, and this registry adds none.
- Concept-parked surfaces (no commands in M0-M4; see
  [../concepts/README.md](../concepts/README.md)): an agent messaging
  family beyond steer (typed inbox surface; steer M2-S5 is the first
  message type), a containerized execution profile
  (containerized-delivery), a credential sidecar with CLI shims
  (credential-sidecar), and an isolated external-research runner
  (external-research-isolation). Each names its compatibility seams
  under "Compatibility with the current build"; commands are named when
  the concept is scheduled, not before.

## Naming audit (names reviewed and kept, with disambiguating help lines)

- `db` kept: help reads "session-database admin".
- `update` kept: help reads "update the ados binary to a pinned tagged
  release"; it never mutates tickets or branches.
- `provider` kept, scope clarified: this family manages AI model providers
  and routing only; tracker, VCS, and CI providers are adapters. The name
  is confirmed as v1 by ODR-0003.
- `state` kept, distinct from `status` per the TERMINOLOGY section: state
  manages the persisted stores; status reports what is happening now.

Names added by the M1 redefinition (`plan`, `commit`, `blockers`, `daemon`,
`queue`, `lanes`, `spend`) are provisional in this planning document: the
ODR-0003 v1 lock covers the locked surface, and each family's delivery
records the name through the lock's superseding-note path (one record
covering the M1 additions, or per-story notes). Renames of locked names
still require a superseding decision record. The `plan` family shipped in
GH-226 (M1-S13), the `commit` family in GH-227 (M1-S14), and the `queue` and
`lanes` families in GH-237 (M1-S17) while this note stands; recording their
names through that path remains pending.

Renames made by the original audit (before the M0-S17 lock): `change` to
`phase` (the command manages phases; "change" is the domain noun and
collided with `verify change`), `validate` to `lint` (near-synonym of
`verify`; lint is document conformance, verify is evidence against
reality), `workspace` to `repos` (workspace is the per-change artifact set
in ADOS vocabulary; the command does repository hygiene), `opencode` to
`harness` (the command manages harness integrations generally, not one
harness). The remote connection command was deferred rather than named.

## Scheduling engine registration (GH-237)

The `queue` family ships `ready`, `list`, `plan`, `add`, `prioritize`, `dep`,
`claim`, and `release` (with `--park <cause>` and, for `provider-window`, a
required `--until <iso>` window expiry); `queue ready` is unchanged from its
M0-S7 contract. The `lanes` family ships `list` and `show <ref>`; `--watch` is
refused in this release with a remediation hint naming the resident daemon
(M1-S18). No resident daemon, `dispatch`, or live stream ships with this
registration.

The `ados status` row records the lanes-or-queue section as a declared
`not-delivered` gap of the digest collector even though the engine ships; the
digest is not wired to it, and its expected-story literal remains the digest's
own reconciliation item. The registry rows change no digest behaviour. See
[feature-scheduling-engine.md](../../spec/features/feature-scheduling-engine.md).

---

## Structured change artifacts (epic #440)

Delivered by GH-434, GH-435, GH-436 and GH-437: the contract, decisions, state `repair`/`migrate`/`apply`, `spend change`, `workflow`, `step`, `brief change`, `review`, `context`, `lint change`, `preflight` and `obligation` families ship as this registry's rows above record; GH-438 adds `obligation run`, `obligation mutate --removal` and the `evidence` family; GH-443 grows the `evidence` family to eight verbs (`put`, `show`, `get`, `list`, `keep`, `archive`, `unpack`, `export`) with `get --out` raw-byte retrieval, the closed `video` kind and the deterministic `delivery.evidence.package.v1` package; GH-546 adds the `archive` family (`retry` and `backfill`) as the forty-fourth and last prompt-required family after `doctor`; GH-442 delivers the `retro conflicts <ref> --base <base>` conflict-prediction audit. Still planned: `blockers add`/`clear`; none of those exists yet and no row above changes for them. The [structured change artifacts](../concepts/structured-change-artifacts/04-cli.md) design pack names the whole set (decisions 59, 60 and 74 of its `14-review-decisions.md`; Q69 and Q70 answered on 2026-11-29 in its `09-open-points.md`).

| Family | Commands | State |
|---|---|---|
| `contract` | `set <ref> [--from-file <file>]`, `add`, `revise`, `conflicts <ref> <ref>`, `path-sync <ref> (--from-file <form> \| --from-diff) --role <contract-author\|coder>`, `classify`, `show <ref> [--since-revision <n>]`, `ids <ref>` | delivered by GH-435; GH-439 delivers `conflicts <ref> <ref>` (read-only same-repository conflict verdict, no file, event or commit), the `lockClasses` table and contract `lock`/`lockReason` escalation; GH-526 adds `path-sync` and the write-time invariant gate; GH-544 adds `work.impactAnswers` and the set/revise impact refusal, with trimmed non-empty reasons, the narrowed impact derivation (locally declared exported symbols including generators and three-or-more-segment dotted contractual-code literals, three-file ubiquity cutoff, deterministic bounded scan) with uncapped declared-source reads over the 5000-file/256 KiB bounded corpus and lazily derived `ImpactScanDiagnostics` (`change.impact.bounded` warning and preflight detail through `impactBoundsDetail`), the shared `impactInputOf`/`impactPinDetail` helpers and one answer type aliased `ContractImpactAnswer`/`ImpactAnswer` plus `impactBoundsDetail`, and the set/revise impact refusal; GH-584 adds the mutually exclusive `path-sync --from-diff` mode (current-HEAD path-only red `change.lint.v1` trigger counting `skipped` as passing, removal of unmodified declared write paths from every declaring phase while every phase retains at least one effective declared path and refusal whole naming the phase and the `--from-file` form instructing to include the replacement add path in the same form when a removal would still leave a phase with no effective declared path, emptying judged on the net reconciled phase result after additions so a phase never empties, 20-commit trailer attribution read through a literal pathspec (`:(literal)<path>`) so glob metacharacters match only that exact path and skipping commits carrying a `Contract-Revision` trailer and trailerless commits, refusal whole of a deleted or renamed declared write path naming the `--from-file` remove or revise action with replacement-add guidance (include the replacement add path in the same `--from-file` form when removing a phase's last path), `change.map.protected` block, unchanged criteria proofs and phases, one revision and one `contract.written` event with head-derived same-head replay) and the step done admission refusal naming `jaiship contract path-sync <ref> --from-diff --role coder` at the current HEAD only when `pathOnlyMissClearable` is not false and otherwise admitting under the preflight decision without a dead-end command, or naming `jaiship lint change <ref>` when stale |
| `state` | gains `repair <ref> --file`, `migrate <ref>`, `apply <ref> --from-file ops.yaml` | delivered by GH-434 and GH-436 |
| `spend` | gains `change <ref>` | delivered by GH-435 |
| `workflow` | `status <ref>`, `next`, `reopen <ref> <state> --reason <ref>` (a `RFIND-` or a `VFACT-` reference) | delivered by GH-436; supersedes the `phase` family under ODR-0008 |
| `step` | `done`, `reopen`, `handover <ref> --phase <PH->` | delivered by GH-436; GH-584 extends `step done` recorded admission: when preflight admits and the latest recorded `change.lint.v1` outcome is path-only red (only non-passing gate is `paths` with `change.paths.unmodified` or `change.paths.out-of-scope`, counting `skipped` as passing), it refuses `change.ref.unresolved` naming `jaiship contract path-sync <ref> --from-diff --role coder` at the current HEAD only when `pathOnlyMissClearable` is not false and otherwise admits under the preflight decision without a dead-end command, or names `jaiship lint change <ref>` when stale or a `contract.written` event follows it, executes no cited command inline, and leaves preflight red, absent or malformed and lint green, non-path-only or non-path-reason decisions unchanged; the stale check runs first, before clearability is evaluated, so one fresh lint run per step in the non-clearable state is intended |
| `brief` | gains `change <ref>` | delivered by GH-436; GH-439 adds the additive same-repository conflict verdicts |
| `blockers` | gains `add`, `clear`, `sync <ref>` | `add`/`clear` planned; `sync` delivered by GH-517 |
| `decisions` | `add`, `close` | delivered by GH-434 |
| `review` | `finding add`, `finding resolve`, `finding accept`, `finding withdraw`, `finding list`, `rounds allowed`, `verdict` | delivered by GH-436 |
| `obligation` | `run <ref>`, `mutate` | `mutate` delivered by GH-437; `run` and `mutate --removal` delivered by GH-438 |
| `evidence` | `put`, `show`, `get`, `list`, `keep`, `archive`, `unpack`, `export` | delivered by GH-438; GH-443 adds `archive`, `unpack`, `export`, `get --out` raw-byte output and the closed `video` kind |
| `archive` | `retry <ref>`, `backfill --since <date or ref> [--apply]` | delivered by GH-546; dry-run default, never moves an existing tag |
| `context` | `bundle --for <role> [--ref <ref>] [--phase <PH->]`, `get --section <id>`, `scopes <ref>` (three resolved local-state scopes) | delivered by GH-436; `scopes` by GH-528 |
| `lint` | gains `change <ref>` | delivered by GH-435 |
| `preflight` | `<ref>` | delivered by GH-435 as the thirty-fifth prompt-required family; GH-544 adds the eighth `impact` check with narrowed impact derivation including generators, three-file ubiquity cutoff, deterministic bounded scan, uncapped declared-source reads, 5000-file/256 KiB bounded corpus, lazily derived `ImpactScanDiagnostics` detail and shared `impactInputOf`/`impactPinDetail`/`impactBoundsDetail` helpers |
| `retro` | gains `conflicts <ref> --base <base> [--json]` | delivered by GH-442: the read-only conflict-prediction audit recomputing each landed change's recorded verdict through the delivered engine against the actual landed diffs, returning `delivery.retro.conflict-audit.v1` with the declared-path drift, per-peer rows, coverage census, design-pack rate (`null` on a zero denominator) and the report-only learning signal; never a gate, writes nothing, peer discovery bounded by the delivered page caps with counted truncation and diff reads bounded at 500 paths with counted omission |

Contract writes run one shared write-time invariant gate inside the write
transaction; `contract set` and `contract revise` additionally run the write-time
impact scan over the bounded offline reverse index over `tests/**` and `doc/**`
with the narrowed derivation (locally declared exported symbols including
generators and three-or-more-segment dotted contractual-code literals,
three-file ubiquity cutoff, deterministic bounded scan), reading declared
source paths without the
256 KiB cap while corpus files stay bounded at 5000 files and 256 KiB per file,
with lazily derived `ImpactScanDiagnostics` truncation and sorted oversized skips shown in the
preflight impact detail and as the non-gating `change.impact.bounded` lint
warning through `impactBoundsDetail`, and the shared `impactInputOf`/`impactPinDetail`/`impactBoundsDetail` helpers with one answer
type aliased `ContractImpactAnswer`/`ImpactAnswer`. A pin is refused
`change.impact.undeclared` when undeclared and unanswered, unless the path is declared in work
paths, `proofs.tests` or `goal.docs` or answered in the closed
`work.impactAnswers` `{ path, reason }` field with a trimmed non-empty one-line
reason (no leading or trailing whitespace). And `contract path-sync` writes
the same stored `work.phases[].paths`
source that declared-path overlap, `queue plan --overlap`, dispatch lane
admission, `lint change` and surface-map classification read without changing
flags. Its mutually exclusive `--from-diff` mode reconciles declared paths from
the diff only after a current-HEAD path-only red `change.lint.v1` outcome (only
non-passing gate `paths` with `change.paths.unmodified` or
`change.paths.out-of-scope`, counting `skipped` as passing, with no live
surface-map finding and no impact pin surviving reconciliation on the
reconciled draft), removes each unmodified declared write path from every phase
and exact step path that declares it regardless of phase completion while every
phase retains at least one effective declared path (emptying is judged on the
net reconciled phase result after additions attributed to the phase, so a
replacement path added in the same diff prevents the refusal, and a removal
that would still leave a phase with no effective declared path refuses whole
`change.schema.invalid` at field `paths` naming the phase and the `--from-file`
form and instructing the caller to include the replacement add path in the
same form, so a phase never empties), adds each
out-of-scope diff path outside the change folder (a deleted path stored with
`edit: delete`) to the phase attributed by a
bounded 20-commit newest-first per-path walk that reads each path through a
literal pathspec (`:(literal)<path>`) so glob metacharacters match only that
exact path and skips commits carrying a
`Contract-Revision` trailer and trailerless commits (last declared phase
fallback), refuses whole a declared write path the diff deleted or renamed
naming the `--from-file` remove or revise action with replacement-add guidance (include the replacement add path in the same `--from-file` form when removing a phase's last path)
(`jaiship contract path-sync <ref> --from-file --role coder`), refuses a
modified `change.map.protected` path whole without adding
it, leaves criteria proofs and phases unchanged, and records one revision and
one `contract.written` event with reason naming every moved path and target
phase and head-derived same-head replay; `--from-file` keeps its 32-entry bound,
roles and refusals. A change touching protected paths or protected/irreversible surfaces has
its owner gates materialized with `blockers sync <ref>` and signed by the owner
with `blockers answer <ref> <item-ref> --flag <flag>` before completion; the
`irreversible` sign-off includes the rollback plan add-on, and no owner signature is recorded for this change yet (GH-526). See the
[`contract` reference page](milestones/m6/commands/contract.md) and
[Change Contract](../../spec/features/feature-contract.md).

The naming audit (ODR-0003, C-1 to C-4) over these names:

| Constraint | Check |
|---|---|
| C-1 | One meaning per name: `handover` keeps `dispatch handover <repo>` and the handover of a phase is `step handover`; one brief family (`brief change`), one spend family (`spend change`), one blockers family. `workflow status` reports what is happening; `state` keeps its TERMINOLOGY meaning, the persisted stores and their administration |
| C-2 | Nine commands join six existing families (`state`, `spend`, `brief`, `blockers`, `lint`, `retro`), and `workflow` takes the lifecycle commands from `phase` (C-6 below). A new family stands only where none fits: `contract`, `decisions`, `step`, `review`, `obligation`, `evidence`, `context`, `preflight`, `workflow` |
| C-3 | `change` is not a command name: the word names the domain concept and stays in the error namespace (`change.revision.stale`). Each new family names the thing its commands administer |
| C-4 | `workflow` against `state` and `step`; `contract conflicts` against `retro conflicts`, a verdict before delivery against a learning signal after it; `obligation run` against `obligation mutate`; `lint change` against `verify change`, document conformance against evidence. Each help line states the one meaning of its family |

The `phase` family is absent from the command surface and ODR-0008 supersedes it: `workflow status`, `workflow next` and `workflow reopen <ref> <state> --reason RFIND-<nn>` are the lifecycle commands, and a completion is recorded by the tool, never typed. No alias exists.
