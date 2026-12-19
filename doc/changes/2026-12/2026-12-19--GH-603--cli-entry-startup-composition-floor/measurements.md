# GH-603 CLI entry start-up breakdown, command-needs census and composition floor

Discovery report for GH-603 (`chore(GH-603): measure CLI entry start-up and per-command composition floor`).
PH-01 records the four discovery outputs in this change-folder artifact; documentation reconciliation
against `doc/spec/features/feature-cli-entrypoint.md` is PH-02 (`doc-syncer`) and is not performed here.

## Scope and method statements

- **Artifacts and blast radius:** this discovery writes only the three declared change-folder
  artifacts `measurements.md`, `command-needs-census.ts` and `composition-floor-prototype.ts`. No
  `packages/`, `scripts/`, `tests/`, `schemas/`, `.opencode/`, `.github/`, `package.json`, `.changeset/`
  or read-only context file (`production.ts`, `entrypoint.ts`, `index.ts`,
  `help/prompt-required-commands.ts`, the two entrypoint behaviour tests, `prompt-conformance.test.ts`)
  is modified. No production composition-root change, command behaviour change, new command,
  runtime optimisation, or tracker ticket creation/update occurs. No changeset is added
  (documentation-only change-folder paths).
- **Lane size:** one lane, size **S**.
- **Local-only, credential-free:** every measurement ran locally on the named host in a scratch git
  repository with **no remote**, with a sanitized environment carrying only `PATH`, `HOME`, `TMPDIR`,
  `LANG` and `USER` (no token/key/credential variable), and with no network request and no credential
  resolution. The scratch state root lived under the scratch `HOME`; no user state was read or written.
- **Accessibility / compatibility / migration:** **N/A** for this discovery report.
- **Measurement convention (per contract `measurement-protocol`):** one repeatable wrapper on one host,
  21 runs per invocation in one batch, median (p50) plus observed min–max, peak RSS from
  `process.resourceUsage().maxRSS`, host OS/kernel/CPU/memory/Bun version named beside every table.
  A stage an invocation does not execute is marked **not-reached** with its reason and never reported
  as a fabricated zero. Numbers are host- and batch-specific (RSK-01); compare only within this batch.

### Host and environment

| Fact | Value |
|---|---|
| OS / kernel | Linux `7.0.0-48-generic` (`platform()` = `linux`, `arch()` = `x64`) |
| CPU | 11th Gen Intel(R) Core(TM) i7-11850H @ 2.50GHz, 16 logical CPUs |
| Memory | 65,788,297,216 bytes total (61.27 GiB) |
| Bun | 1.4.4 |
| Host contention | shared multi-lane host; one batch was run sequentially to reduce cross-lane noise (RSK-01) |
| Worktree | `/home/juliusz/.jaiship-state/worktrees/agentic-delivery-os-gh-288-2c548742/GH-603` |
| Scratch run cwd | `<worktree>/tmp/tmpdir/gh603-scratch/repo` (fresh `git init`, no remote), scratch `HOME`/`TMPDIR` |

### Measurement method

- **Breakdown runner (scratch, git-ignored `tmp/`):** `tmp/tmpdir/gh603-breakdown-runner.ts`, one fresh
  Bun process per sample, launched by `tmp/tmpdir/gh603-batch.ts` (21 samples per invocation, 84
  breakdown processes). The runner dynamically imports the real production
  `packages/cli/src/entrypoint.ts` then `packages/cli/src/production.ts` (no production source change),
  then calls the real `runEntrypoint(argv, options)` with the real `createProductionComposer` facts
  (including `resolveCompositionTransportSelection` as the bin launcher does). Stage boundaries:
  - **module load** — script start → dynamic import of `entrypoint.ts` + `production.ts` complete.
  - **command selection** — `runEntrypoint` entry → `composeProgram` call for real commands
    (entrypoint brand resolution, global-flag extraction, token scan, early `--version`/`--help` branch
    checks). For `--version`/`--help`, the early self-description branch returns here; `composeCalls=0`.
  - **composition** — inside `composeProgram`: `resolveCompositionTransportSelection` +
    `createProductionComposer(...)(brand, invocation)` return. **Not-reached** for `--version`/`--help`
    because the self-description branch returns before the composer is invoked (observed
    `composeCalls=0` for all 21 runs).
  - **argument parsing** — `composeProgram` return → selected command handler start
    (`selectPromptRequiredProgram` + dependency construction + `runCli`'s `parseInvocation`).
    **Not-reached** for `--version`/`--help` because no user command arguments are parsed; the early
    branch emits via a synthetic `self` definition (which is part of the rendering replay below).
  - **first state call** — handler start → first state-store method call observed through the
    composer's `stateStoreWrap` port. For `status --json` this is the first store read in the handler
    (observed 3 store calls). For `events list --json` **not-reached**: the events runtime is the
    compiled taxonomy declaration and performs no state-store read (observed `storeCalls=0`).
    **Not-reached** for `--version`/`--help`: no store is composed.
  - **rendering** — handler end → last CLI stream write (envelope build, serialization, stream write).
    For `--version`/`--help` the early branch has no command handler; rendering is measured by
    replaying the identical `emitSelfDescription` emission (`runCli(["self"])` with the exact captured
    text, same brand, same streams) in the same fresh process immediately after the run. Command
    selection for self-description is the run total minus that emission replay.
  - **wall** — parent `performance.now()` around the fresh process (includes Bun boot); **in-process
    total** — runner script start to `runEntrypoint` resolve; **peak RSS** — `process.resourceUsage().maxRSS`
    at process end. All 21 runs per invocation exited 0 (`exitCode=0`, `spawnExitCode=0`).

## 1. Start-up breakdown (AC-01)

21 runs per invocation on the host above, p50 in milliseconds with observed min–max in parentheses.
All values are real measurements from the batch; none are estimates.

### `status --json` (read verb) — 21 runs, all exit 0

| Stage | p50 ms (min–max) | Status / method note |
|---|---:|---|
| module load | 272.13 (238.14–433.60) | measured (entrypoint.ts + production.ts import) |
| command selection | 2.01 (1.41–4.45) | measured (entrypoint entry → `composeProgram`) |
| composition | 475.89 (389.11–762.31) | measured (transport selection + full composer) |
| argument parsing | 1.45 (0.98–1.77) | measured (`composeProgram` return → handler start) |
| first state call | 118.37 (88.75–175.23) | measured (handler start → first wrapped store call; 3 store calls) |
| rendering | 1.06 (0.77–2.04) | measured (handler end → last stream write) |
| **in-process total** | **918.97 (734.17–1312.02)** | script start → `runEntrypoint` resolve |
| **process wall (spawn→exit)** | **933.98 (748.09–1335.22)** | parent-measured, includes Bun boot |
| **peak RSS p50** | **153,149,440 B = 146.1 MiB** (150,618,112–158,437,376 B) | `maxRSS` |

### `events list --json` (light command) — 21 runs, all exit 0

| Stage | p50 ms (min–max) | Status / method note |
|---|---:|---|
| module load | 271.76 (233.35–349.06) | measured (entrypoint.ts + production.ts import) |
| command selection | 1.97 (1.31–4.22) | measured |
| composition | 445.65 (340.32–661.72) | measured (full production composer; all 43 runtimes composed even though events needs only taxonomy) |
| argument parsing | 1.46 (1.02–2.00) | measured |
| first state call | not-reached | reason: events runtime is the compiled taxonomy declaration (`commands/events.ts`, `events:{}`); observed `storeCalls=0`, no state read by the handler |
| rendering | 1.18 (0.75–1.63) | measured |
| **in-process total** | **727.03 (578.80–1016.75)** | script start → `runEntrypoint` resolve |
| **process wall (spawn→exit)** | **745.97 (595.51–1030.92)** | parent-measured, includes Bun boot |
| **peak RSS p50** | **146,722,816 B = 139.9 MiB** (142,741,504–150,323,200 B) | `maxRSS` |

Composition (445.65 ms) and module load (271.76 ms) dominate; the events state-call stage is
identified as not-reached because the family declares no store/config/network input.

### `--version` — 21 runs, all exit 0

| Stage | p50 ms (min–max) | Status / method note |
|---|---:|---|
| module load | 231.01 (208.03–272.51) | measured (production.ts is still evaluated by the bin's static import even though the early branch never composes) |
| command selection | 2.68 (1.91–4.11) | measured; early first-token `--version` self-description branch (brand/identity resolution + version text) — `composeCalls=0` |
| composition | not-reached | reason: the early self-description branch returns `emitSelfDescription(versionText)` before `composeProgram` is called (observed `composeCalls=0`, 21/21 runs) |
| argument parsing | not-reached | reason: no user command argv is parsed; the early return precedes `runCli` for a real command |
| first state call | not-reached | reason: no composer/store exists on the self-description path |
| rendering | 0.07 (0.05–0.12) | measured: replay of `emitSelfDescription` (`runCli(["self"])` with exact captured version text, serialization + stream write) |
| **in-process total** | **233.25 (210.21–276.15)** | script start → `runEntrypoint` resolve |
| **process wall (spawn→exit)** | **244.40 (220.65–287.63)** | parent-measured, includes Bun boot |
| **peak RSS p50** | **69,734,400 B = 66.5 MiB** (68,366,336–70,905,856 B) | `maxRSS` |

### `--help` — 21 runs, all exit 0

| Stage | p50 ms (min–max) | Status / method note |
|---|---:|---|
| module load | 240.82 (215.82–301.88) | measured |
| command selection | 3.64 (2.28–6.17) | measured; early root `--help` self-description branch + `renderRootHelp` — `composeCalls=0` |
| composition | not-reached | reason: early self-description branch returns `emitSelfDescription(renderRootHelp)` before `composeProgram` (observed `composeCalls=0`, 21/21 runs) |
| argument parsing | not-reached | reason: no user command argv is parsed; early return precedes real-command `runCli` |
| first state call | not-reached | reason: no composer/store exists on the self-description path |
| rendering | 0.08 (0.06–0.13) | measured: replay of `emitSelfDescription` (`runCli(["self"])` with exact captured help text, serialization + stream write) |
| **in-process total** | **244.16 (218.20–305.51)** | script start → `runEntrypoint` resolve |
| **process wall (spawn→exit)** | **255.89 (233.83–322.74)** | parent-measured, includes Bun boot |
| **peak RSS p50** | **69,533,696 B = 66.3 MiB** (67,751,936–71,008,256 B) | `maxRSS` |

## 2. Command-needs census (AC-02)

Script: `doc/changes/2026-12/2026-12-19--GH-603--cli-entry-startup-composition-floor/command-needs-census.ts`.
It imports the single registry `PROMPT_REQUIRED_COMMANDS` from
`packages/cli/src/help/prompt-required-commands.ts` (43 families), validates that every registry
command has a declared need set and that no classification key is stale, and prints one `ROW` per
command with categories and production composition evidence.

Need categories: `state-store`, `configuration`, `credentials`, `transport-network`,
`repository-git`, `filesystem-paths`, `clock-ids`, `process-supervisor`, `harness-session`,
`tracker`, plus `core-taxonomy` (compiled event taxonomy declaration). Classification comes from
reading `packages/cli/src/production.ts` (`createProductionComposer`) and each command runtime port;
the evidence column cites the wiring site.

Command run (exit 0): `bun run doc/changes/2026-12/2026-12-19--GH-603--cli-entry-startup-composition-floor/command-needs-census.ts`

```
GH-603 command-needs census — 43 prompt-required commands, 11 categories
...
GH-603 census OK: classified 43/43 registry commands; 0 unclassified; 0 stale classification keys
```

### Full 43-row census

| Command | Composition-root needs | Evidence (production composition root) |
|---|---|---|
| `status` | state-store,configuration,credentials,transport-network,repository-git,filesystem-paths,clock-ids,tracker | production.ts:4379 statusComposition(store,credentials,transport,repo io,localContext,clock,github); edge.ts:6906 resolveProviderConfig |
| `brief` | state-store,configuration,credentials,transport-network,repository-git,filesystem-paths,clock-ids,tracker | edge.ts:6912 brief over statusComposition; production.ts:11587 changeBriefRuntime(contract/state/telemetry files) |
| `queue` | state-store,configuration,credentials,transport-network,repository-git,filesystem-paths,clock-ids,tracker | production.ts:5338 queueComposition(store,settings config,readOverlap git/config,readyRuntime status,client tracker) |
| `lanes` | state-store,configuration,credentials,transport-network,repository-git,filesystem-paths,clock-ids,tracker | production.ts:5338 queueComposition shared by queue and lanes; edge.ts:6935 createLanesCommandRuntime |
| `blockers` | state-store,configuration,repository-git,filesystem-paths,clock-ids | production.ts:13519 blockers(store,clock,fence,changeArm); edge.ts:5226 blockers runtime + changeArm commit/grammar |
| `commit` | state-store,filesystem-paths,repository-git,clock-ids | production.ts:4561 commitOptions(store,changesDirectory,fs,git seam,clock; readPhaseMessageFacts/acceptance guard) |
| `lint` | state-store,configuration,credentials,transport-network,repository-git,filesystem-paths,tracker | production.ts:4641 lintRuntime(store registry,contract/plan files,git merge-base/allowlist,client milestone,literal walk) |
| `plan` | filesystem-paths | production.ts:4396 plan runtime{changesDirectory,fs:notesFs}; edge.ts:6872 createPlanCommandDefinition |
| `verify` | state-store,configuration,credentials,transport-network,repository-git,filesystem-paths,clock-ids,process-supervisor,tracker | production.ts:4549 verifyRuntime+gateRun ports(spawn policy runner,git),5500 gates(store,config map,github client,repo io) |
| `merge` | state-store,configuration,credentials,transport-network,repository-git,filesystem-paths,clock-ids,tracker | production.ts:6068 mergeRuntime(store,mergeGit,github client,config resolver,clock,fs workflow) |
| `closeout` | state-store,credentials,transport-network,repository-git,filesystem-paths,clock-ids,tracker | production.ts:6150 createCloseoutComposition(store,github provider,gitBranches,changeFolder/events fs,clock) |
| `spend` | state-store,filesystem-paths | production.ts:13350 spend(store,localContext fs,change contract/events fs,outbox store) |
| `retro` | state-store,filesystem-paths,clock-ids | production.ts:13402 retro(store,stateDirectory,changesDirectory,fs,clock,id factories) |
| `dispatch` | state-store,configuration,credentials,transport-network,repository-git,filesystem-paths,clock-ids,process-supervisor,harness-session,tracker | production.ts:8419 DispatchCommandRuntime(store,config,github client/git,harness spawn,session,daemon,clock,fs) |
| `coordinator` | state-store,configuration,filesystem-paths,clock-ids,process-supervisor,harness-session | production.ts:8559 coordinator(store,settings config,processPort,harnessFor session,state log path,clock) |
| `daemon` | state-store,configuration,filesystem-paths,clock-ids,process-supervisor,transport-network | production.ts:4035 daemonRuntime(store,config lock/settings,unix transport,stateServiceRuntime,supervisor/process) |
| `projects` | state-store,configuration,repository-git,filesystem-paths,clock-ids | production.ts:9985 projects(group config file,host index/state roots,git identity,per-member store,daemon probe) |
| `repos` | state-store,configuration,repository-git,filesystem-paths,clock-ids | production.ts:9545 repos(project rows,host index,git remote identity,member store handover gate,clock) |
| `events` | core-taxonomy | production.ts:13592 events:{} runtime is the compiled taxonomy declaration; commands/events.ts imports core contracts only |
| `board` | state-store,credentials,transport-network,repository-git,filesystem-paths,clock-ids,tracker | production.ts:13520 board(store,repository io,github credentials/transport,host index/state root,owner hold,clock) |
| `ceremony` | state-store,configuration,repository-git,filesystem-paths,clock-ids | production.ts:13418 ceremony(store,stateDirectory/changesDirectory fs,clock/ids,gitRoot,project groups config,decision fs) |
| `steer` | state-store,repository-git,filesystem-paths,clock-ids | production.ts:13426 steer(store,clock/ids,local context fs,repository facts origin,blocker ledger/phase fold store) |
| `metrics` | state-store,configuration,filesystem-paths,clock-ids | production.ts:13388 metrics(store,localContext fs,projectRoot/config dir,fs list,clock; edge.ts:7871 config node read) |
| `supervise` | state-store,configuration,repository-git,clock-ids | production.ts:13555 supervise(store supervision ports,restart bound config,clock; repository key from checkout facts) |
| `products` | state-store,configuration,repository-git,filesystem-paths,clock-ids | production.ts:9958 products = project groups read over config,host index,git identity,per-member stores |
| `clones` | state-store,configuration,repository-git,filesystem-paths,clock-ids | production.ts:9904 clones = readRepos over host index,git identity,member stores,clock |
| `install` | state-store,repository-git,filesystem-paths,clock-ids,process-supervisor,transport-network | production.ts:13610 installRuntime(state roots/fs paths,git readCheckout/runner,daemon port,state service socket,clock) |
| `loop` | state-store,configuration,filesystem-paths,clock-ids,process-supervisor,harness-session | production.ts:8795 loop(store ledger,settings config,state log path,processPort,harnessFor session,clock/ids) |
| `provider` | state-store,configuration,credentials,transport-network,repository-git,filesystem-paths,clock-ids | production.ts:1068/13010 provider composition(config,credential port,quota transport,stateStore,clock,localContext fs,migrate git root) |
| `push` | state-store,repository-git,filesystem-paths,clock-ids,transport-network | production.ts:10145 pushRuntime(store lane records,pm-notes fs,git branches/checkout,git push seam,repository remote,clock) |
| `state` | state-store,configuration,credentials,transport-network,repository-git,filesystem-paths,clock-ids,tracker | production.ts:13000 state runtime(store,split/restore/service transport,contract/commit git,lock fs,milestone tracker,clock) |
| `decisions` | state-store,configuration,repository-git,filesystem-paths,clock-ids | production.ts:13408 decisions{change:changeArm}(open-items fs,commit git/store,grammar config,clock) |
| `contract` | state-store,configuration,credentials,transport-network,repository-git,filesystem-paths,clock-ids,tracker | production.ts:11001 contractRuntime(contract store fs,commit git/store,allowlist config,milestone tracker,clock) |
| `preflight` | configuration,credentials,transport-network,repository-git,filesystem-paths,clock-ids,process-supervisor,tracker | production.ts:5105 preflightRuntime(capsule/contract fs,merge-base git,policy runner spawn,milestone tracker,clock) |
| `sync` | state-store,repository-git,filesystem-paths,clock-ids,transport-network | production.ts:10181 syncRuntime(store lane/sync records,fetch/merge git seams,worktree path,clock) |
| `context` | state-store,credentials,transport-network,repository-git,filesystem-paths,clock-ids,tracker | production.ts:12346 contextRuntime(contract/state fs,store fold,watchlist git diff,client ticket read,telemetry fs,clock) |
| `step` | state-store,configuration,repository-git,filesystem-paths,clock-ids | production.ts:12475 stepRuntime(events/contract fs,commit git/store,lock fs,compaction config/telemetry,clock) |
| `workflow` | state-store,configuration,credentials,transport-network,repository-git,filesystem-paths,clock-ids,tracker | production.ts:12543 workflowRuntime(guardFacts client tracker/git/files,stores,commit port,compaction config,clock) |
| `review` | state-store,configuration,repository-git,filesystem-paths,clock-ids | production.ts:12581 reviewRuntime(contract/events fs,git surface map/allowlist,commit port,stateApply,compaction config,clock) |
| `obligation` | state-store,configuration,repository-git,filesystem-paths,clock-ids,process-supervisor,harness-session | production.ts:12663 obligationRuntime(contract/fault fs,allowlist git,policy runner spawn,harness runner,mutation tree/vault store,clock) |
| `message` | state-store,configuration,repository-git,filesystem-paths | production.ts:13963 messageRuntime(readContextFile fs,readTemplates config/git,readDeliveryFacts fs,commit telemetry store/git read) |
| `evidence` | state-store,repository-git,filesystem-paths,clock-ids | production.ts:12877 evidenceRuntime(contract/events/body fs,git head/tree/branch,host evidence vault,clock) |
| `doctor` | state-store,configuration,credentials,transport-network,repository-git,filesystem-paths,clock-ids,tracker | production.ts:13450 doctor(store,credentials,transport,repository io/git status,clock,github client reads,state service,config) |

### Demonstrated unclassified-command and stale-key refusals

The script's `--simulate-unclassified <name>` and `--simulate-stale <key>` flags exercise the guard
without editing the registry or the classification map.

```
$ bun run .../command-needs-census.ts --simulate-unclassified frobnicate
GH-603 census ERROR: unclassified registry command "frobnicate"
GH-603 census REFUSED: 1 validation failure(s); registry=44 classified=43
exit=1

$ bun run .../command-needs-census.ts --simulate-stale retired-family
GH-603 census ERROR: stale classification key "retired-family" is not in PROMPT_REQUIRED_COMMANDS
GH-603 census REFUSED: 1 validation failure(s); registry=43 classified=44
exit=1
```

The default run over the real registry exits 0 with 43/43 classified and no unclassified or stale key.

## 3. Composition-floor prototype (AC-03)

Prototype: `doc/changes/2026-12/2026-12-19--GH-603--cli-entry-startup-composition-floor/composition-floor-prototype.ts`.
It imports `packages/cli/src/production.ts` **nowhere** (`createProductionComposer` is never imported);
it composes exactly one command runtime per run (`composedCommands` asserted to be `["status"]` or
`["events"]`), deriving its need set from `CLASSIFICATIONS` in `command-needs-census.ts`:

- `events list --json` — census needs `core-taxonomy`; included `core-taxonomy` (compiled taxonomy
  via `createEventsCommandDefinition`); excluded all ten runtime categories. Composed commands: `events` only.
- `status --json` — census needs `state-store, configuration, credentials, transport-network,
  repository-git, filesystem-paths, clock-ids, tracker`; **all 8 included** as minimal seams
  (`createStateStore` + node edge JSONL, file config acquisition + `resolveConfig` +
  `parseAndValidateProviderConfiguration`, environment credential port, native GitHub transport +
  `createGitHubClient` lazy for tracker reads, `readRepositoryFacts`/`parseGitHubRemote`,
  `readLocalPmContext`/state/local paths, real clock, `readProviderParkViews`/`readBlockerLedger`).
  Excluded categories: `process-supervisor`, `harness-session`, `core-taxonomy`. Composed commands: `status` only.

Execution method: same host and same batch as the breakdown; `tmp/tmpdir/gh603-batch.ts` launched 21
fresh Bun processes per command running `bun run <prototype> --measure <invocation>` in the same
scratch no-remote repository with the same sanitized credential-free environment. The prototype
captures the CLI output in memory and prints one JSON object with module load, compose, run, total
in-process time, peak RSS, need set and exit code; parent measured process wall. All 21 runs per
command exited 0.

| Invocation | Runs | Need set | Total in-process p50 ms (min–max) | Process wall p50 ms (min–max) | Module load p50 ms | Compose p50 ms | Run p50 ms | Peak RSS p50 (bytes / MiB) |
|---|---:|---|---:|---:|---:|---:|---:|---|
| `status --json` | 21 | state-store, configuration, credentials, transport-network, repository-git, filesystem-paths, clock-ids, tracker | **408.94** (340.85–673.70) | 430.61 (356.42–702.32) | 215.89 | 179.40 | 10.15 | 100,737,024 B / **96.1 MiB** |
| `events list --json` | 21 | core-taxonomy | **65.94** (53.78–87.26) | 80.24 (63.77–102.80) | 62.24 | 0.42 | 2.92 | 42,881,024 B / **40.9 MiB** |

Measured floor summary: **read verb `status --json` p50 408.94 ms in-process / 430.61 ms wall /
96.1 MiB peak RSS**; **light command `events list --json` p50 65.94 ms in-process / 80.24 ms wall /
40.9 MiB peak RSS**. These values were produced by executing the prototype, not estimated
(AC-03 vector 3 satisfied: no estimated value is presented as the reachable floor).

### Gap to the production composer

| Measure (p50, same batch/host) | Production composer | Prototype floor | Gap |
|---|---:|---:|---:|
| `status --json` in-process total | 918.97 ms | 408.94 ms | 510.03 ms |
| `status --json` process wall | 933.98 ms | 430.61 ms | 503.37 ms |
| `status --json` composition stage | 475.89 ms | 179.40 ms (compose) | 296.49 ms |
| `status --json` module load | 272.13 ms | 215.89 ms | 56.24 ms |
| `status --json` peak RSS | 146.1 MiB | 96.1 MiB | 50.0 MiB |
| `events list --json` in-process total | 727.03 ms | 65.94 ms | 661.09 ms |
| `events list --json` process wall | 745.97 ms | 80.24 ms | 665.73 ms |
| `events list --json` composition stage | 445.65 ms | 0.42 ms (compose) | 445.23 ms |
| `events list --json` module load | 271.76 ms | 62.24 ms | 209.52 ms |
| `events list --json` peak RSS | 139.9 MiB | 40.9 MiB | 99.0 MiB |

Gap qualifications (RSK-02 / PROOF-03): this prototype is a measurement artifact, not a proposed
production implementation. Its status composition intentionally minimizes behavior: it uses a
simplified prototype state directory instead of production clone/marker scope resolution and host-index
maintenance, an environment-only credential port instead of the lazy strategy resolver/harness store,
native-only GitHub transport (no `gh` selection probe), minimal provider config validation without
profile policies, and omits production's optional owner-hold, lane-park, spend-digest and
project-group readers and service/file-path fallback. It still imports the package root
`@delivery-os/core` for `resolveConfig` (the configuration module graph), which the production composer
also loads. The production composer additionally imports and eagerly builds all 43 command runtimes and
all adapters/harness/daemon/service/gitlab/provider-quota modules in one call. Adopting the floor in
production would need the restructuring work named in the risks below.

## 4. Composition risks (AC-04)

Assessed by reading the census classification and the production composition root wiring for every
command. No static import cycle among command modules was observed; the composition risks are runtime
composition cycles/order couplings, eager side effects, and test-seam assumptions exposed by trying to
compose one command at a time. Every named risk carries its category, affected command(s)/needs,
evidence, and the follow-up ticket it implies. No tracker ticket was created or modified (OQ-02); no
existing ticket identifier could be confirmed locally for these risks, so each row carries a proposed
title only.

### Per-command assessment matrix (all 43 census commands)

Legend: `R-01` cycle (status/queue project-group late-bound cycle), `R-02` hidden order dependency
(shared eager composition ordering + late-bound state store/service runtime), `R-03` test-seam risk
(entrypoint requires all 43 prompt-required commands; pinned tests/composer seams), `R-04` no-need
command still pays eager production composition (`events`, `plan`), `R-05` optional tracker/credential
seam coupled command-wide, `R-06` module-load coupling (production graph loaded for early/light
surfaces). Every command is assessed for all three required categories (cycles, hidden order
dependencies, test seam); "none" means no command-specific instance found beyond the named shared risk.

| Command | Cycles | Hidden order dependencies | Test-seam risk | Named risks |
|---|---|---|---|---|
| `status` | R-01 (status↔queue group-read cycle) | R-02 | R-03, R-05 | R-01,R-02,R-03,R-05,R-06 |
| `brief` | R-01 | R-02 | R-03, R-05 | R-01,R-02,R-03,R-05,R-06 |
| `queue` | R-01 (queue→status readyRuntime + per-member queue) | R-02 | R-03, R-05 | R-01,R-02,R-03,R-05,R-06 |
| `lanes` | R-01 | R-02 | R-03, R-05 | R-01,R-02,R-03,R-05,R-06 |
| `blockers` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `commit` | none observed | R-02 (store/git seam order) | R-03 | R-02,R-03,R-06 |
| `lint` | none observed | R-02 | R-03, R-05 | R-02,R-03,R-05,R-06 |
| `plan` | none observed | R-02, R-04 | R-03 | R-02,R-03,R-04,R-06 |
| `verify` | none observed | R-02 | R-03, R-05 | R-02,R-03,R-05,R-06 |
| `merge` | none observed | R-02 | R-03, R-05 | R-02,R-03,R-05,R-06 |
| `closeout` | none observed | R-02 | R-03, R-05 | R-02,R-03,R-05,R-06 |
| `spend` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `retro` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `dispatch` | none observed | R-02 (daemon/state-service order) | R-03, R-05 | R-02,R-03,R-05,R-06 |
| `coordinator` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `daemon` | none observed | R-02 (state service + lock/transport order) | R-03 | R-02,R-03,R-06 |
| `projects` | R-01 (member queue schedule) | R-02 | R-03 | R-01,R-02,R-03,R-06 |
| `repos` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `events` | none observed | R-02, R-04 (eager composition despite no runtime needs) | R-03 | R-02,R-03,R-04,R-06 |
| `board` | none observed | R-02 | R-03, R-05 | R-02,R-03,R-05,R-06 |
| `ceremony` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `steer` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `metrics` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `supervise` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `products` | R-01 (member queue schedule) | R-02 | R-03 | R-01,R-02,R-03,R-06 |
| `clones` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `install` | none observed | R-02 (daemon/state-service order) | R-03 | R-02,R-03,R-06 |
| `loop` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `provider` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `push` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `state` | none observed | R-02 (store/service/contract order) | R-03, R-05 | R-02,R-03,R-05,R-06 |
| `decisions` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `contract` | none observed | R-02 | R-03, R-05 | R-02,R-03,R-05,R-06 |
| `preflight` | none observed | R-02 | R-03, R-05 | R-02,R-03,R-05,R-06 |
| `sync` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `context` | none observed | R-02 | R-03, R-05 | R-02,R-03,R-05,R-06 |
| `step` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `workflow` | none observed | R-02 | R-03, R-05 | R-02,R-03,R-05,R-06 |
| `review` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `obligation` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `message` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `evidence` | none observed | R-02 | R-03 | R-02,R-03,R-06 |
| `doctor` | none observed | R-02 (state-service order) | R-03, R-05 | R-02,R-03,R-05,R-06 |

### Named composition risks and implied tickets

| Risk | Category | Affected command(s) / needs | Evidence from census and composition root | Implied follow-up ticket (proposed title; no confirmed existing id) |
|---|---|---|---|---|
| R-01 | composition cycle (latent runtime) | `status`, `brief`, `queue`, `lanes`, `projects`, `products`; needs `state-store`, `configuration`, `filesystem-paths`, `clock-ids` (queue/status group reads); credentials/transport/tracker on queue/status paths | `production.ts:4368` declares `let readProjectGroupWork` late-bound; `5338` `queueComposition` embeds `readyRuntime: createStatusCommandRuntime(statusComposition(), noChain)` and `readProjectGroup`; `9985` `readProjectGroupWorkFor` calls `createQueueCommandRuntime(...).readSchedule` per member; `edge.ts:6906` status runtime uses the same composition; `statusComposition` (`4379`) and `queueComposition` mutually reference each other, broken only by mutable late binding | *Break the status↔queue project-group composition cycle with an explicit one-way port* |
| R-02 | hidden order dependency | all state-using/dispatching commands (especially `daemon`, `state`, `doctor`, `install`, `dispatch`, `projects`, `repos`, `clones`, `products`); needs `state-store`, `filesystem-paths`, `configuration`, `transport-network`, `process-supervisor` | `createProductionComposer` (`production.ts:3473`) resolves checkout scope (with marker write port), host-index maintenance (`3690–3750`), configuration (`3990`), state store + late-bound wrapper (`3819–3850`), resident `stateServiceRuntime` (`3834`), daemon runtime (`4035`) before command runtimes; `daemonRuntime.rebindStateStore` mutates `lateBoundStore`; state/daemon/doctor/install share one `stateServiceRuntime` and `hostRoot`/`stateDirectory` computed in order; per-command composition must preserve or make explicit this ordering | *Make production composition ordering explicit per command (scope, host index, state store, service runtime)* |
| R-03 | test-seam risk | all 43 prompt-required commands; entrypoint seam; needs all | `entrypoint.ts` `selectPromptRequiredProgram` throws when any of the 43 `PROMPT_REQUIRED_COMMANDS` is absent; `production.ts:1916` `scopeRefusalProgram` deliberately composes all 43 names; `tests/behaviour/entrypoint-composition.test.ts` TC-ENTRY-009 asserts the exact 43-command set and uncomposed failure; `entrypoint-help-isolation.test.ts` asserts `composeProgram` never runs for self-description; production.ts tests rely on injected composer facts (`stateStoreWrap`, `credentials`, `gitChildRunner`, `githubTransport`, `clock`) and composition-time touch/notice counts (e.g. TC-BIN-012) | *Add a per-command composition seam and adapt entrypoint containment and pinned behaviour tests* |
| R-04 | hidden order dependency / eager side effect | `events`, `plan` (fewest census needs: `core-taxonomy`; `filesystem-paths` only); all no-state paths | Census classifies `events` as `core-taxonomy` only and `commands/events.ts` reads only the compiled taxonomy; `production.ts:13592` wires `events:{}`; yet one `createProductionComposer` call eagerly builds all 43 runtimes and composition costs p50 445.65 ms + module load 271.76 ms for `events list --json` (production total 727.03 ms / 139.9 MiB vs prototype floor 65.94 ms / 40.9 MiB). Scope resolution/marker write, transport selection probe and config acquisition run before any command need is known | *Gate production composition and its side effects per command need (start with events and plan)* |
| R-05 | hidden order dependency / test-seam coupling | `status`, `brief`, `queue`, `lanes`, `lint`, `verify`, `merge`, `closeout`, `board`, `state`, `contract`, `preflight`, `context`, `workflow`, `doctor`, `dispatch`; needs `tracker`, `credentials`, `transport-network` | Tracker/credential seams are wired per command though only some verbs read them: `edge.ts:4031` status `admitted` guard returns credential refusal without a call; `production.ts:5338` queue tracker read only on reconcile (`readTrackerDeliveryState`); `production.ts:4680/5115/11070` milestone tracker read only on some paths (`resolveMilestoneExpectation`); `production.ts:12316` context ticket read only when `includeTicket`; `production.ts:11780` workflow guard facts read the tracker when needed. Per-command keying over-composes; verb-level keying risks breaking the per-command seam and tests that inject credentials/transport to prove no ambient read | *Split optional tracker/credential seams from per-command composition for read-only and verb-gated paths* |
| R-06 | module-load coupling (additional evidence-backed risk) | `--version`, `--help` and every command; needs `core-taxonomy` / brand identity only on self-description | `packages/cli/bin/jaiship.ts` statically imports `bin-launcher.ts`, which statically imports `production.ts`; VFACT-02 early self-description return avoids the composer call but not module evaluation. Measured `--version` module load p50 231.01 ms, RSS 66.5 MiB; `--help` 240.82 ms, 66.3 MiB; events prototype (no production.ts import) module load 62.24 ms | *Lazy-load the production composition graph so self-description and light commands do not evaluate production.ts* |

## 5. Self-check against PROOF-01 to PROOF-04

- **PROOF-01 (AC-01): PASS.** Each of `status --json`, `events list --json`, `--version` and `--help`
  has all six stage rows in section 1 with a p50 over 21 local runs (or not-reached with its reason),
  method named, host named, and peak RSS where relevant; `status` measures first state call and
  rendering; `events` identifies composition and marks state call not-reached with its reason;
  `--version`/`--help` show the early self-description return (`composeCalls=0`) and mark unreached
  stages with reasons.
- **PROOF-02 (AC-02): PASS.** `command-needs-census.ts` enumerates the 43-family
  `PROMPT_REQUIRED_COMMANDS` registry, classifies every family, prints one row per command, exits 0 on
  the real registry (`classified 43/43`), and exits 1 naming the unclassified command (`frobnicate`)
  and stale classification key (`retired-family`) in the recorded demonstrations.
- **PROOF-03 (AC-03): PASS.** `composition-floor-prototype.ts` composes one command at a time from its
  census-declared needs, imports no production composer, composes only `["status"]` or `["events"]`,
  was executed 21 times per command, and its measured p50 floor, peak RSS, need set, included/excluded
  needs, method, host and run count are recorded in section 3; no estimate is presented as measured.
- **PROOF-04 (AC-04): PASS.** All 43 census commands are assessed in the matrix for cycles, hidden
  order dependencies and test-seam risk; every named risk R-01..R-06 states its category, affected
  command/needs, evidence from the census/composition root, and an implied follow-up ticket title;
  no tracker ticket was created.

## 6. Current-truth documentation reconciliation (PH-02)

- **No current-truth spec page changes:** reading `doc/spec/features/feature-cli-entrypoint.md`
  against the discovery findings confirms the spec already states the observed current truth — the
  43 prompt-required families, the `--version`/`--help` self-description return before composition
  (no state, network, git, or configuration read), the no-store `events` family (compiled taxonomy),
  and the production composer wiring. This discovery makes no production change, adds no command and
  changes no command behaviour, so no current-truth document needs an edit (contract `goal.docs` is
  `none`; VFACT-04 holds as written).
- **Follow-up documentation handoff (proposed ticket only):** if a future change adopts the
  per-command composition floor in production, that change reconciles
  `doc/spec/features/feature-cli-entrypoint.md` with the delivered composition and ordering; the
  proposed ticket titles are recorded in section 4 (R-02, R-03, R-06) and promotion of the census
  script or prototype beyond the change folder is proposed as a separate ticket (OQ-01). No tracker
  ticket was created or modified.
- **Branch-diff scope confirmation (AC-05 / PROOF-05):** `git diff --name-only
  origin/main-tools...HEAD` lists only the declared change-folder artifacts under
  `doc/changes/2026-12/2026-12-19--GH-603--cli-entry-startup-composition-floor/` (contract, pm-notes,
  `events.jsonl`, `measurements.md`, `command-needs-census.ts`, `composition-floor-prototype.ts`).
  No `packages/`, `scripts/`, `tests/`, `schemas/`, `.opencode/`, `.github/`, `package.json`,
  `.changeset/` or listed read-only context file is changed, and no changeset is added.
- **Stated constraints confirmed in this report:** runs are local-only and credential-free (section
  "Scope and method statements"), lane size is **S**, and accessibility, compatibility and migration
  are **N/A**.
