---
ados_distribution: internal
id: SPEC-DISPATCH-ENGINE
status: Current
created: 2026-11-08
last_updated: 2026-12-29
owners: ["engineering"]
service: delivery-os
summary: "The typed per-ticket dispatch engine: the `dispatch` command family (`dispatch <ref>`, `dispatch attempts`, `dispatch dual-run summary|resolve`, `dispatch handover [--revert]`, and the four read-only per-ref operator queries `dispatch status`, `dispatch log`, `dispatch is-delivering`, and `dispatch last-message`, each with the global `--json`), the worktree-per-lane foundation (provisioning detached at the base tip after the lease claim and before the first phase at `<worktree-root>/<cloneKey>/<ref>` with the managed default root `<hostRoot>/worktrees` and explicit `lane.worktree-root` root, parent-directory creation before git creation, recorded paths authoritative, the worktree-scoped lane environment, resume verification of the recorded worktree, the additive lane-record worktree path, the append-only `dispatch.lane-worktree` record written before the first session with its reuse precedence and unrecorded-worktree adoption, the ownership-guarded failed-dispatch cleanup that removes only a fresh unowned pre-session worktree this attempt created (whose only durable record is its own pre-session lane-worktree record) through the dirty-refusing seam and discloses the removal or its refusal while a session acquisition, active lane record, other-ref or other-attempt record, or uncertain ownership retains the worktree with path and a closed reason, and the `lane.worktree-root`/`lane.disable-worktrees` worker settings), the operator lane view over the durable record with the tri-state advisory owner probe, the per-ref per-stream harness-stdout artifact family and its bounded stitched tail, the capability-gated transcript read seam behind `last-message`, harness resolution with the optional configured supported-version window (the shipped default with origin `shipped`, a declared `harness.versionWindow` with origin `configured`) and declared integration mode evaluated once before the lease, the effective window and its origin carried additively on the attempt record, the durable lane record, and `dispatch status`, the provider profile nomination recorded at admission on the attempt and lane records with the classified no-nomination pre-session refusal, the dispatch-owned durable per-ref `dispatch.lane` record appended at each session acquisition and at the terminal classification with latest-wins reads and recorded-attempt resume (a recorded `pr-open` attempt included), the lane lease (the `worktree` scope under the per-lane key `queue.leases:<repository>#<ref>`, folded one active lease per `(repository, work item)`) with the admission decided inside the claim in one declared order (single flight, declared-path overlap or the lane cap when no live-scope reader is composed, the declared budget, the requesting ref's own sync iteration (skipped only for a recorded-lane resume while a fresh dispatch keeps the refusal), then the claim) and its same-ref, capacity, budget, sync-iteration, and multi-repository refusals, and a bounded fence wait, spawn or resume through the harness session port with the caller agent identity `pm`, the single-seat binding, the deterministic `ticket-<REF>` title, and the ref-parameterized delivery-lifecycle prompt, handle acquisition before completion, the five-attempt tracker retry ladder, progress-based liveness with a bounded in-process restart loop that terminates a corroborated stall through the capability-gated `terminate` operation before any restart, the one total derivation ladder shared with the daemon path including the retired ledger no-work arm, the subsumed exit-0-no-artifact failure arm, the tracker-done `merged` arm, the artifact `partial` arm, the open-pull-request arm's parity precondition with its bounded fast-forward ensure-push act (the typed stack's first remote-write seam), and arm-aware corroboration, bash-continuity text and machine envelopes, the pinned failure-token mapping (including the identity-less lifecycle push failure row), the `push:<verdict>` evidence references and the additive machine-envelope push block, durable attempt/divergence/handover records including the locally resolvable delivered-evidence divergence, the derived per-repository authority view, evidence-class counting and the incident-exclusive four-condition handover gate, the production composition of the evidence gate, the rename-invariant identity resolver with its checkout-scoped first-use marker, the factory-proven daemon lane seam with the daemon-path attempt producer, the repository-scoped `dispatch attempts` read side over the durable attempt ledger, the published parity proof boundary, the CLI-independent bash fallback authority read, the offline parity battery that proves all eleven classes with no shell dependency, and the dispatch-owned switch-or-park watch (shared with the resident daemon watch through `decidePeakWatch` with the admission seat-substitution seam injected from the app layer) that moves an affected seat to the next eligible profile for later spawns, parks a one-shot lane; only when no profile supplies a substitute; with cause `peak-window` (until the effective window end), `quota-exhausted` (until the limit reset) or `balance-below-floor` (no expiry, no automatic resume), composed only for a harness that declares the terminate operation, keeps the lane's lease live through the pause at `min(lane.liveness-interval, queue.lease-ttl / 2)`, resumes preserved state in the same invocation, records additive bounded `seatSwitches` (cap `DISPATCH_MAX_SEAT_SWITCHES = 8`), and exposes the same bounded-grace stop as the `dispatch stop` operator command (widened by GH-557 to the closed `peak-window`, `owner-hold` and `maintenance` cause set and the product-wide `--all` report), the shipped production composition mounting that operator stop on the same `dispatch` runtime as the operator queries through one stop-composition factory, and the stop's repository resolved from the ref's own durable fact under the identity `dispatch status` reports (a lane record under that identity or a queued entry) with the unresolvable-identity refusal otherwise, plus the lane's own push as a durable fact: the append-only `dispatch.lane-push` record written by the prompt-required `push` command, its fold into the attempt's reserved `lane-push:<verdict>` and `lane-push-cause:<cause>` evidence references, and the additive `lanePush` member on `dispatch status`, and the lane's sync before the pull request: the prompt-required `sync <ref>` command (one bounded base fetch through the new fetch seam, one behind test, one append-only merge when the lane is behind and its one merge iteration is unspent), the append-only `dispatch.lane-sync` record, its fold into the attempt's reserved `sync:<outcome>` and `sync-cause:<cause>` evidence references, the `consumed` discriminator that keys the sync tail, the additive `behind` member on `dispatch status`, `lanes`, and `board`, and the per-lane seat binding: one binding set resolved at admission over the three-source roster, the `provider.profile.invalid` coverage refusal naming the profile and the unbound seats before any lease or session, the additive `seats` member on the durable lane record, the append-only `dispatch.seat-binding` verification record with its four closed verdicts and per-identity fold, and the additive `seats` and `seatVerification` members on `dispatch status`, and the resumed run's own persisted lifecycle binding a resume's completion: the reference instant captured before the resume call, the bounded start wait with its not-observed answer and closed `detail.reason`, the entry-anchored stall-ladder gate on a resumed iteration with its single post-act re-read routed by the end's own outcome, one terminal lane record only at an observed run end, the additive `observedRun` attempt member, the non-destructive recovery arm for an active lane whose recorded worktree is gone and whose run is not in flight, restoring only at the verified owned recorded path from the identified delivery branch and recoverable recorded commit resolved only from durable recorded heads (never a live local branch tip; with no recorded head it refuses `recorded-commit-unavailable` without spawning, and one recorded head plus a later local commit restores at the recorded head rather than reading ambiguous) with HEAD verified before re-entry and never the current or advanced base tip, returning typed non-destructive refusals on the provisioning refusal and failure provisioningRefusal otherwise, while an existing recorded worktree off the current placement is reused after only the other-lane ownership check, recovery and reuse staying within the formula countable bound — with W the number of worktrees registered in the clone (one `rev-parse --absolute-git-dir` read per `git worktree list` entry) and b = 1 when a reuse resume is on a delivery branch else 0, at most 7 + W + 2 local git invocations on a missing-worktree recovery resume and at most 6 + W + b + 2 on an existing-worktree reuse resume, counted through the injected git child runner `gitChildRunner`, where the extra 2 are one merge-base read and one show for the lock-class table used by the commit fence, with no new poll loop, timer or spawned process outside the injected git seam and cleanup issuing only its dirty-refusing `removeWorktree` seam invocation, the additive `sessionActivity` status fact, the GH-686 provisioning-lane admission arm (a provisioning live lane is a live lease whose ref has no durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet, or a newly claimed live lease whose `acquiredAt` is later than the newest durable record's `recordedAt` and whose recorded worktree path is absent on disk while re-provisioning runs; live-scope resolution applies one precedence — a durable `dispatch.lane` record decides from its newest record, a `worktreePath` reading that worktree and a pathless record reading the invoking checkout regardless of any `dispatch.lane-worktree` record — else the newest pre-session `dispatch.lane-worktree` record's `worktreePath`; the lane is provisioning pending, re-resolved outside the fence through the injected `claim-fence` delay within `queue.lease-ttl` 90 000 ms, admitted by resolved overlap once readable, and refuses `queue.lease-conflict` detail `; scope:unresolved; ref:<ref>; cause:retry-exhausted` at the bound with no lease appended while a genuinely unreadable existing lane still fails closed `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record)), the evidence-only capacity release rules (quarantined lane capacity stays counted past the lease TTL; process capacity releases only on confirmed finish, kernel-checked identity absence or the service-manager report, and external-operation capacity only on the effect owner's terminal applied or failed `CommandReceiptRecord` with non-empty provider `EffectEvidence` for the lease `effectId` through additive `QueueLeaseRecord` `capacityBasis`/`effectId`/`releaseEvidence`), file-backed lane output, and the reconciled `final` truth."
links:
  related_changes: ["GH-239", "GH-275", "GH-277", "GH-279", "GH-280", "GH-286", "GH-288", "GH-289", "GH-292", "GH-294", "GH-293", "GH-335", "GH-347", "GH-354", "GH-377", "GH-386", "GH-394", "GH-404", "GH-412", "GH-413", "GH-416", "GH-420", "GH-417", "GH-422", "GH-426", "GH-472", "GH-475", "GH-480", "GH-495", "GH-497", "GH-528", "GH-541", "GH-545", "GH-568", "GH-571", "GH-576", "GH-585", "GH-611", "GH-596", "GH-565", "GH-660", "GH-666", "GH-659", "GH-555", "GH-686", "GH-439", "GH-421", "GH-557"]
  related_decisions: ["TDR-0015", "TDR-0005", "TDR-0010", "ADR-0008", "ADR-0014", "TDR-0016", "TDR-0019", "TDR-0020", "TDR-0021", "TDR-0024", "TDR-0026", "TDR-0027", "TDR-0028", "TDR-0031", "TDR-0040", "TDR-0041", "TDR-0042", "TDR-0049", "TDR-0050", "TDR-0051", "TDR-0052", "TDR-0053", "TDR-0054", "TDR-0058", "TDR-0076", "TDR-0077", "TDR-0078", "TDR-0079", "TDR-0080", "TDR-0082", "TDR-0088", "TDR-0089", "TDR-0091", "TDR-0097", "TDR-0098", "TDR-0100", "TDR-0103"]
  contracts:
    - "packages/core/src/contracts/dispatch.ts"
    - "packages/core/src/contracts/dispatch-operator.ts"
    - "packages/core/src/contracts/harness.ts"
    - "packages/core/src/contracts/pm-notes.ts"
    - "packages/core/src/contracts/delivery-result.ts"
    - "packages/core/src/contracts/error-table.ts"
    - "packages/core/src/contracts/queue.ts"
    - "packages/core/src/contracts/result.ts"
    - "packages/core/src/app/dispatch.ts"
    - "packages/core/src/app/dispatch-peak-pause.ts"
    - "packages/core/src/app/dispatch-stop.ts"
    - "packages/core/src/app/dispatch-lane.ts"
    - "packages/core/src/app/dispatch-ledger.ts"
    - "packages/core/src/app/dispatch-gate.ts"
    - "packages/core/src/app/dispatch-lane-view.ts"
    - "packages/core/src/app/dispatch-lane-push.ts"
    - "packages/core/src/app/dispatch-lane-sync.ts"
    - "packages/core/src/app/dispatch-log-sink.ts"
    - "packages/core/src/app/dispatch-log-tail.ts"
    - "packages/core/src/app/dispatch-last-message.ts"
    - "packages/core/src/app/queue.ts"
    - "packages/core/src/app/daemon-dispatch-result.ts"
    - "packages/core/src/domain/dispatch-result.ts"
    - "packages/core/src/domain/dispatch-operator-view.ts"
    - "packages/core/src/domain/dispatch-lane-push.ts"
    - "packages/core/src/domain/dispatch-operator-behind.ts"
    - "packages/core/src/domain/dispatch-log.ts"
    - "packages/core/src/domain/dispatch-message.ts"
    - "packages/core/src/domain/dispatch-liveness.ts"
    - "packages/core/src/domain/dispatch-resume-observation.ts"
    - "packages/core/src/domain/dispatch-prompt.ts"
    - "packages/core/src/domain/dispatch-resume.ts"
    - "packages/core/src/domain/dispatch-tracker.ts"
    - "packages/core/src/domain/lane-launch-plan.ts"
    - "packages/adapters/src/harness/opencode.ts"
    - "packages/adapters/src/harness/opencode-transcript.ts"
    - "packages/adapters/src/harness/claude.ts"
    - "packages/adapters/src/file/dispatch-identity.ts"
    - "packages/adapters/src/file/dispatch-logs.ts"
    - "packages/adapters/src/file/pm-notes-parser.ts"
    - "packages/adapters/src/repo/index.ts"
    - "packages/adapters/src/git/push.ts"
    - "packages/adapters/src/git/fetch.ts"
    - "packages/cli/src/commands/dispatch.ts"
    - "packages/cli/src/commands/sync.ts"
    - "packages/cli/src/output/dispatch-text.ts"
    - "packages/cli/src/production.ts"
    - "scripts/checks/no-shell-dispatch.ts"
    - "scripts/lib/dispatch-authority.sh"
---

# Feature: Dispatch Engine

## Overview

The dispatch engine is the typed per-ticket delivery path. One invocation resolves a harness, validates its input, runs the multi-repository refusal, runs the admission preflight, claims the lane's queue lease atomically with the dispatch family's admission verdict — single flight, declared-path overlap (or the lane cap when the claim is composed without a live-scope reader), the declared budget, and the requesting ref's own sync iteration (skipped only for a recorded-lane resume while a fresh dispatch keeps the refusal), in that order — spawns or resumes the lifecycle session through the delivered harness session port, appends one active `dispatch.lane` record at each session acquisition, watches the session with progress-based liveness, terminates a corroborated stall through the capability-gated harness `terminate` operation, and runs a bounded in-process restart loop before classifying the terminal outcome through the shared harness classifier and deriving the final delivery token from artifact, ledger, tracker, and CI truth rather than from an exit code. Exactly one durable attempt record is appended at the terminal classification, so the engine accrues dual-run evidence beside the bash stack. A resume is bound to the run it starts: a resumed iteration captures a reference instant before its harness resume call, awaits the recorded session row's persisted run start within `lane.resume-start-bound`, and accepts a completion only at that run's own published end, carrying the closed run outcome, so a client-stream close is never a completion; a run that does not start within the bound, or a run source that cannot answer, ends the invocation with the not-observed outcome and leaves the lane `active`. `dispatch status` tells a lane still working without its wrapper apart from one that has stopped through the additive `sessionActivity` fact, and the attempt record names the run it observed through the additive `observedRun` member.

Each lane holds a `worktree`-scope lease of its own rather than a repository-exclusive one, so a repository admits every lane whose declared paths are disjoint from every live lane's declared paths — independent of the numeric `lane.max-concurrent-lanes` cap (shipped default `1`) — while two lanes whose declared paths overlap serialize and the operator `queue claim` and the daemon keep their repository-exclusive lease, which refuses every lane. The lane's whole life to the pull request is bounded by the declared budget and by at most one sync iteration of its own, and its `pr_creation` tail syncs the base through the prompt-required `sync <ref>` command before it creates the pull request ([Lane lease and admission](#lane-lease-and-admission), [Sync record](#sync-record)). A recorded-lane resume is admitted past a consumed sync iteration without adding a second merge, while a fresh dispatch of a spent ref stays refused.

Each dispatched work item runs its whole lifecycle in its own linked worktree: dispatch provisions it detached at the base tip after the lane lease is claimed and before the first phase, the lane's working directory and derived environment are the worktree's, an active lane resumes in the worktree it recorded, and the lane record carries its path and the base branch it was provisioned against. The main checkout stays parked on the base branch and clean for the whole lane ([Lane worktrees](#lane-worktrees)).

A repository is either `dual-run` (bash authoritative, dispatch evidence only) or `authoritative` (dispatch primary, bash fallback). Authority changes only through a recorded, reversible handover that evaluates the four-condition evidence gate. The derived per-repository authority view is a plain file the bash entry points read without invoking the typed CLI, so the fallback keeps working when the typed stack is unavailable.

`dispatch` is part of the prompt-required CLI composition and has root help, command help, and reference-page coverage. The same harness session port, classifier, truth derivation, attempt-record ledger, and lane resolver serve one-shot dispatches and daemon-driven lanes, and the dispatch flow invokes no shell and no script path.

The typed dispatch lane is parity-complete for the eleven result classes and the shell's supervision semantics: the durable lane, the atomic admission verdict, recorded-attempt resume, the tracker retry ladder, the stall termination, the in-process bounded restart loop, and the resolved spawn identity, title, and lifecycle prompt. It has no shell dependency, and the shell entry points remain the documented fallback until a separate handover.

A one-shot dispatch is also the composition that owns its lane's peak-window and provider-condition enforcement, through the same shared switch-or-park decision layer (`decidePeakWatch`) the resident daemon watch uses, with the admission profile engine's pure seat-substitution function injected from the app layer. When automatic pausing is enabled and the selected harness declares the terminate operation, the run path evaluates the watch at every observation for the lane's whole life over the profile nominated at admission and stored on the lane record and over the providers the lane's seats use: a window whose day set does not govern the instant's declared-zone civil weekday is skipped; when a seat's bound provider is affected and a later eligible profile supplies a substitute, the affected seat switches for every session spawned after the switch (one bounded-grace stop and a preserved-state restart on the substituted seat in the same branch and worktree, no second session, one `dispatch.attempt/switched` frame per switch under taxonomy v3, and additive bounded `seatSwitches` on the lane record); each affected seat binds its own substitute and the switch set is all-or-nothing per lane per observation, only the running session's own seat decides its stop (a switch decided for another seat leaves an unaffected healthy session running) and every decision reaches `onSeatSwitch`, so each later spawn carries each switched seat's own model; a seat returns to its bound provider between sessions, never mid-session. A carried open switch binds a new invocation before its first spawn or resume: the run derives the running seat's active binding from the newest lane record's open `seatSwitches` `toModel`, production seeds `activeSeatSubstitutions` from the newest dispatch lane's open `seatSwitches` and overlays `resolveProfileContext`, and the watch leaves the carried open entry un-rewitched, so the first spawn or resume uses the switched model with zero calls to the bound exhausted or open-window provider while the switch stays open, and the binding returns to the bound provider only between sessions after `availabilityFor` clears. When no profile is eligible the lane parks — the session is stopped with the composed bounded grace, parked with cause `peak-window` (effective window end), `quota-exhausted` (limit reset) or `balance-below-floor` (no expiry, no automatic resume, a classified stop naming the top-up), keeping the lease live through the pause, waiting, resuming preserved state at the window end or reset (zero calls to the affected provider between park and resume) in the same worktree and branch, and returning one result whose summary states the pause and the resume — or naming the terminal exhaustion when the window-end recovery exhausts its budget ([Provider Peak Pausing](feature-peak-pausing.md), [TDR-0103](../../decisions/TDR-0103-lane-survives-provider-exhaustion-park-or-move.md)). Production injects `seatSubstitute` (resolving profile context per spawn or seat switch, carrying the substituted seat model), `conditionsFor`, `availabilityFor` and `unexpiredStandingPark`, with `conditionsFor` bound over the recorded provider ledger — active `provider.park` views and the latest verified `provider.observation` record per provider: `quota-exhausted` with its reset expiry and `balance-below-floor` with no expiry, no live quota or transport call — so all three conditions are live in production, and the production `unexpiredStandingPark`, `parkedRefs` and resume `availabilityFor` closures cover all three causes. The watch is composed only for a harness that declares `terminate`, because its stop is that operation: a terminate-less harness such as the Claude Code adapter composes none, so its lanes run through a window and `lanes` reports `iteration-start-gating` for it even with pausing enabled. `dispatch stop <ref>` issues the same bounded-grace stop on operator request for a running lane.

It also owns the per-ref operator surface. Four read-only queries — `dispatch status <ref>`, `dispatch log <ref> [--tail <n>]`, `dispatch is-delivering [<ref>]`, and `dispatch last-message <ref>` — answer over the durable `dispatch.lane` record, a bounded per-ref harness-stdout artifact family, and a capability-gated transcript read, so an operator inspects a typed delivery without reading the shell's marker, PID, stdout, or last-message files. The queries append nothing, take no fence, start no process, delete nothing, and read no shell-owned path. `dispatch stop <ref>` is the family's one mutating operator command; it never writes outside a confirmed terminate ([Operator stop](#operator-stop)).

The engine is also the reader of the lane's own push. The prompt-required `push <ref>` command performs one fast-forward push of the change branch at `pr_creation` and appends one durable `dispatch.lane-push` record; the terminal classification reads that family once and folds `lane-push:<verdict>` and, on a refusal, `lane-push-cause:<cause>` into the attempt's reserved evidence references, and `dispatch status <ref>` carries the newest matching record as the additive `lanePush` fact. The fold adds evidence references only — no result token, error identity, comparison reason, corroboration source, or derivation arm — and the operator fact is a recorded snapshot read from the store with no network call and no head comparison. The command's grammar, resolution rules, and answer contract are published on its [reference page](../../planning/oss-tooling/milestones/m4/commands/push.md).

The shipped production composition wires the one-shot run path with its admission preflight, the durable lane resolver and writer, the atomic dispatch claim, the injected delay, the restart ledger append, the spawn identity and title, the lifecycle prompt, the attempt read side, the evidence-gate runtime (`dual-run summary`, `dual-run resolve`, and `handover [--revert]`), the repository identity resolver with its checkout-scoped first-use marker, and the four operator read surfaces over the same store with a persistence-disabled identity resolution, the advisory owner probe, the per-ref artifact-family filesystem, the capability-gated transcript read, and the `dispatch stop` mount over the stop-composition factory the inner run composition's `stop` member also uses. The daemon lane seam is composed at the CLI/daemon factory; the production composition mounts the daemon family without a lane composition, so supplying that seam remains resident-daemon production scope (GH-238).

## Command grammar

| Invocation | Purpose |
|---|---|
| `dispatch <ref> [--harness <name>] [--resume-prompt <text>]` | Run one dispatch — one or more session iterations in a bounded loop — or resume the recorded lane with operator guidance. |
| `dispatch attempts [--ref <ref>] [--limit <n>]` | Read one work item's recorded attempts, newest first, as a bounded digest or the `attempts.v1` machine envelope. |
| `dispatch dual-run summary --repo <repo>` | Report the evidence window, class coverage, divergences, corroboration, and the four-condition verdict. |
| `dispatch dual-run resolve <divergence-id> --note <text>` | Append a bounded resolution to an open divergence. |
| `dispatch handover <repo> [--revert]` | Flip one repository to engine-authoritative, or append a reversal back to dual-run. |
| `dispatch status <ref> [--json]` | Answer the operator lane view for one reference: delivering, stale, marker, probe verdict, owner pid, session, and the lane facts. |
| `dispatch log <ref> [--tail <n>] [--json]` | Answer a bounded tail of the reference's own harness-stdout artifact, or the classified `no-log` absence. |
| `dispatch is-delivering [<ref>] [--json]` | Answer whether one reference — or any reference in the resolved repository — has an active, non-stale lane. |
| `dispatch last-message <ref> [--json]` | Answer the persisted session's final assistant message, bounded and redacted, or one closed absence reason. |
| `dispatch stop <ref> --cause <cause> [--until <iso>] [--json]` | Request the bounded-grace stop of one running lane for an admitted cause (`peak-window`, `owner-hold` or `maintenance`), park it under that cause's end rule, and answer the episode facts. |
| `dispatch stop --all --cause <cause> [--until <iso>] [--json]` | Pause every live lane of the product through the same stop engine and answer one report line per live lane, parked or left running with its closed reason. |

Before any runtime call, a `dispatch --resume-prompt` value that contains a
shell-source invocation of an env script — at a command position the token
`source` or `.` followed by an optional quoted path whose basename is `env.sh` —
is refused `input.value.rejected` at exit `1` with a summary naming the shell
source prefix and stating that the lane environment already provides the
variables; a prompt without such an invocation is accepted unchanged. The
dispatch admission `opencode --version` probe builds its environment from the
same `harnessEnvironmentEntries(settings)` entries, resolves the declared
`github-read` credential as `GITHUB_TOKEN`, fails closed
`config.credential.missing` before admission when the token is absent, and passes
the token to `opencode --version`; `buildHarnessEnvironment` always supplies an
absolute `TMPDIR` (the active lane `gateTemporaryDirectory`, else the composition
`temporaryRoot` created mode `0700`) beside `PATH`.

A work-item reference matches `[A-Z]+-\d+`. The four operator queries join the family with the delivered grammar, refusal identities, and global `--json`; `--tail` is a `log`-only value flag. `dispatch stop` admits the closed cause set `peak-window | owner-hold | maintenance`: the delivered `dispatch stop <ref> --cause peak-window --until <iso>` form is accepted unchanged, and both `peak-window` and `maintenance` require a `--until` end, accepted in the canonical ISO instant form (`2026-11-12T12:00:00Z`) or the exact millisecond form (`2026-11-12T12:00:00.000Z`), with the missing end carrying the delivered `until-required` reason. `owner-hold` carries no end and refuses `--until` with the typed `until-unsupported` reason. Any other cause value is `input.value.rejected` at the grammar boundary before any lane read, naming the admitted causes; a past end or a non-canonical end is the same classified refusal. `--all` and a `<ref>` positional are mutually exclusive (refused `input.value.rejected` as `stop-all-ref`), and a `--all` form whose composition supplies no product-wide stop refuses as `stop-all-unwired`. The harness resolves from `--harness` when supplied and from the typed harness configuration otherwise; an unknown harness name is an input refusal. Grammar runs before any runtime call, and the handler returns data or a classified failure rather than choosing an exit digit.

Refusals before any session attempt exists are: an unknown harness, rejected input, a multi-repository work item (the plan declares two or more member repositories, refused by name after one bounded plan read), a provider profile nomination refusal (the delivery cannot nominate a profile), an admission preflight refusal (an unresolvable truth-read credential or a failing bounded admission read), a pre-session harness admission refusal (an out-of-window or indeterminate version, an unsupported integration mode such as `running-server-client` refused naming the requested and supported modes, or an unreadable harness resolution), an un-expired standing lane park (`peak-window`, `quota-exhausted` or `balance-below-floor`) or a standing `owner-hold` park on a resume or a re-dispatch (`dispatch.resume-parked` at exit `2`, the `owner-hold` summary naming the operator resume `queue release <ref> --holder <operator>`), an active owner hold, the declared-path overlap refusal (or the lane-cap refusal when the claim is composed without a live-scope reader), the declared-budget refusal, the requesting ref's own spent-sync-iteration refusal on a fresh dispatch (skipped only when the recorded-lane resume predicate holds), a live lease that already records the requested ref (the atomic per-ref admission refusal), and the port-boundary profile refusals (an unrepresentable seat model, a named agent the profile assigns no seat, and a present empty or invalid agent identity). Each emits the classified top-level error envelope with its mapped identity and exit and appends no lease, attempt, lane, or queue record; the nomination refusal, the admission preflight, and the standing-park refusal are the pre-session refusals whose exit can be `2` (the nomination when every candidate is ineligible or when the refusal is seat-level with the selected profile eligible and no profile supplying the seat — `provider.profile.unavailable` in both cases), and the per-ref refusal names the live holder in the envelope-root `detail`. The version and mode refusals run before the lease claim; the port-boundary profile refusals run at spawn or resume after the lease is claimed and released, and still append no attempt record. A lane-worktree provisioning refusal is also pre-session but runs after the lease claim: it releases the claimed lease and appends no attempt, lane, or event ([Lane worktrees](#lane-worktrees)), so it is the one post-claim dispatch failure that records no attempt. Every other failure after the lease claim is an attempt-stage failure and appends exactly one attempt record with its pinned token and outcome.

## One-shot dispatch

1. **Resolve the harness.** The flag wins over configuration; the selected adapter supplies spawn, resume, observe, collect, liveness, its declared `terminate` capability, and its declared gaps. For the opencode delivery harness the resolution also runs the single bounded version probe and evaluates the effective version window and the declared integration mode before the lease claim; the effective window is the shipped `2.3` and `2.2` with origin `shipped` unless a declared `harness.versionWindow` replaces it with origin `configured` ([Configuration Layer](feature-config-layer.md)); an outside or indeterminate version refuses `harness.version.unsupported` or `harness.version.unknown`, and a requested unsupported mode (`running-server-client`) refuses `harness.mode.unavailable` naming the requested and the supported modes; `managed-background-service` is the delivered default and `per-invocation-private-server` remains supported and selectable.
2. **Nominate the provider profile.** Immediately after input validation and before the credential preflight, the owner-hold gate, and the lease claim, the nomination resolves through the delivered profile seam and records `providerProfile` on the attempt record and on the daemon lane record ([Provider Peak Pausing](feature-peak-pausing.md)). Under GH-420 admission first runs the shared provider observation refresh over preference-chain profile providers: reuse is validity-aware, so a record is reusable only while `ageSeconds < maxAgeSeconds` AND its condition remains valid — clear and floor failures to `maxAgeSeconds`, `provider-outage` below the 300s outage failure park TTL, credential failures below the 900s credential park TTL, and a parked quota token-limit only before its governing reset (`reset_missing` is stale) — and a failure past its park TTL or parked observation at or after its governing reset is re-probed even while younger than `maxAgeSeconds`, so healthy recovery records `clear`, resolves the expired failure/park, and nominates base. When no reusable observation exists it fetches exactly one new observation through the injected clock and transport and persists it as a bounded `provider.observation` record before nominating from it; a reusable observation is reused with zero fetch and no duplicate record. Refresh and admission derive history-derived projection samples from persisted `provider.observation` history within `burnWindowSeconds` sharing the latest reset, excluding the evaluated observation, with the profile's effective projection rules (`effectiveProjectionRulesOf`), and no production composition injects `projectionSamples` (tests only). The refresh uses the same target endpoints, credential references and mappings as the watch path and the existing bounded transport timeout, and fails closed on outage, auth or malformed responses without nominating from stale data. The existing `ports.preflight` dispatch credential preflight (`packages/core/src/app/dispatch.ts`) then runs after nomination and before owner-hold and the lease claim and appends no record on refusal; the master-plan decision 54 change-artifact preflight re-run is already delivered in the workflow, CLI and review documentation and is not reimplemented here. GH-599 review role-launch and running-lane re-resolution are outside this change's scope. A delivery that cannot nominate is refused pre-session with the resolve identity for its shape (`provider.profile.absent`, `provider.profile.invalid`, `provider.profile.capability-denied` at exit `1`; `provider.profile.unavailable` at exit `2` with the eligibility list, whether every candidate is ineligible or the refusal is seat-level with the selected profile eligible and no profile supplying the seat) — no lease, spawn, resume, attempt, lane, or queue record, and no event. A composed daemon supervision claim nominates through the same predicate before the claim.
3. **Refuse a multi-repository work item, then run the admission preflight.** After the harness resolves, input validates, and the nomination records, one bounded local read of the plan artifact in the invoking checkout decides whether the work item declares two or more member repository keys: if it does, the dispatch refuses `dispatch.multi-repository-unsupported` at exit `1` naming the work item and the member keys, before the queue-entry lookup and before any claim, spawn, resume, worktree, or record, and the main checkout is not used. An absent or unreadable plan keeps `queue.entry.unobserved`, and an unparseable or member-less plan behaves as before. The preflight then resolves the declared truth-read credential and performs one bounded work-item read. A refusal here is pre-session: no lease, spawn, resume, or record.
4. **Admit and claim the lane lease atomically.** The composition resolves every live lane's declared scope before the fence: each live lease's `(repository, ref)` is resolved to that lane's recorded worktree and the ref's contract projection or plan artifact is read there, alongside the requesting ref's own declared paths; only the resolved paths cross into the fence. Inside the fence the claim decides every admission verdict from the live lease it observes atomically with its append, in one declared order: a live lease that records the requested ref — whichever holder — refuses `queue.single-flight` at exit `1` with the holder at the envelope root, and a stale same-ref lease younger than two TTLs whose recorded session's run is in flight refuses `queue.single-flight` under either holder (the recorded session's published run state read once outside the fence through the delivered session-introspection seam, bound to the fence entry it precedes, never from the lane record or the advisory owner probe; idle, unknown, a harness declaring no session-introspection, or a lease at least two TTLs old takes the same-holder renewed arm when the stale same-ref lease belongs to the requesting holder, while another holder's stale same-ref lease refuses `queue.lease-conflict` with `; stale-lease; capacity-quarantined` and stays counted as quarantined capacity — never taken over on timeout alone); a live lane whose declared paths overlap the request, a live lane whose contract or plan exists but cannot be read or does not validate (treated as potentially overlapping), or a live `repo-exclusive` lease refuses `queue.lease-conflict` naming the overlap; a disjoint scope is admitted independent of the numeric cap, and a claim composed without a live-scope reader keeps the numeric-cap refusal at or above `lane.max-concurrent-lanes`, where the cap counts every repository lease for other refs including stale/quarantined ones until evidence releases it, and the lane-cap refusal names `lane-cap` at every cap (with `cap:<n>; live:<n>` only above cap `1` and `requesting-scope:unreadable` when the requesting ref's own declared scope is unreadable); a declared budget that cannot fund a further lane refuses `queue.budget-unmet`; a requesting ref whose own lane-sync family carries a consumed iteration refuses `queue.sync-budget-exhausted` on a fresh dispatch (the claim detail `lane:<ref>; iteration:<n>` projects into the dispatch `error.summary`), while a claim carrying the recorded-lane resume fact skips only that refusal (that skips-only scope is the sync-iteration verdict alone: every other admission verdict still applies, and the resuming-lane concurrent admission rules below apply); otherwise the claim acquires the `worktree`-scope lease under the per-lane key; a same-holder stale same-ref lease renews its identity, and another holder's stale same-ref lease is refused quarantined capacity as above, never taken over on timeout. Inside the fence, an in-fence live lease absent from the pre-fence snapshot is re-resolved outside the fence after one `claim-fence` wait step and re-entered inside the same claim invocation: the claim asks the composition's resolver only for the leases the fenced read found live and the snapshot lacks, merges them, and re-enters the fence with no filesystem read under the fence, while entries resolved earlier in the same claim stand and a claim meeting no mismatch pays nothing; a mismatch that outlives the lease-TTL budget refuses `scope:unresolved` with `cause:retry-exhausted` (or `cause:snapshot-fixed` for a fixed snapshot with no resolver). Store-fence contention (`state.lock.busy`) is a transient signal: the claim waits it out through the injected delay with reason `claim-fence`, in bounded steps whose cumulative wait never exceeds the queue lease TTL, and re-decides from the observed lease. A fence that never frees returns its typed `state.*` row, never a queue relabelling and never an internal containment identity. The admission claim itself uses the fixed holder `dispatch` and never renews, so a live same-ref lease under any holder is a refusal rather than a renewal; once claimed, the lane keeps its own lease live through the delivered renewal path for the whole run and park (step 9, [TDR-0078](../../decisions/TDR-0078-lease-heartbeat-amends-tdr-0050.md)); under contention, a renewal refused `state.lock.busy` is retried one derived retry step (`queue.lease-ttl / 8`) after the refusal returns, at least one millisecond, as a new wake of the renewing loop with no new delay reason, while every other failure keeps next-cadence retry and a landed renewal returns to the derived cadence, with the default `queue.lease-ttl` unchanged at `90000` ms. An active owner hold refuses `queue.precondition.unmet` with reason `owner-hold` before the fence. Every refusal here is pre-session and opens no lease, spawn, resume, attempt, lane, or queue record and publishes no event, so a refused lane leaves no partial lease, worktree, or record ([Lane lease and admission](#lane-lease-and-admission)). Under the GH-686 provisioning arm, a provisioning live lane is a live lease whose ref has no durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet, or a newly claimed live lease whose `acquiredAt` is later than the newest durable record's `recordedAt` and whose recorded worktree path is absent on disk while re-provisioning runs; live-scope resolution applies one precedence — a durable `dispatch.lane` record decides from its newest record (a `worktreePath` reads that worktree and a pathless record reads the invoking checkout regardless of any `dispatch.lane-worktree` record), and only when no `dispatch.lane` record exists does the newest pre-session `dispatch.lane-worktree` record's `worktreePath` supply the worktree; a provisioning live lane resolves provisioning pending and is re-resolved outside the fence through the injected `claim-fence` delay (existing 1 000 ms step) within `queue.lease-ttl` (default 90 000 ms), admitted or refused by resolved overlap once readable, and a still-live still-unreadable provisioning lane at the bound refuses `queue.lease-conflict` detail `; scope:unresolved; ref:<ref>; cause:retry-exhausted` naming the ref with no lease appended, while a genuinely unreadable existing lane (a durable record whose recorded worktree is absent where the live lease does not postdate the newest durable record, or an unreadable, unparseable or invalid contract or plan) still fails closed with `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record); resuming-lane tolerance of another lane's unreadable or provisioning record and every other admission verdict stay unchanged.
5. **Provision the lane's worktree, then spawn or resume.** Before any spawn or resume — and after the lease claim — the lane's worktree is provisioned once, or the lane is answered in-checkout ([Lane worktrees](#lane-worktrees)); a provisioning refusal ends the dispatch with the lease released. A fresh spawn receives the caller agent identity `pm`, the resolved single-seat binding (the agent identity, the seat, and that seat's resolved model), the deterministic title `ticket-<REF>`, and the delivery-lifecycle prompt parameterized by the work-item reference and the resolved base branch. A provisioned lane's spawn and every restart resume carry the lane's worktree as the descriptor's working directory. The adapter renders exactly one `--agent pm`, one `--model <seat model>`, and one `--title ticket-<REF>` for a fresh spawn, and no title for a resume. A role-less composition supplies neither the agent nor the binding, binds nothing, renders no title, records no binding, and is disclosed as an unresolved seat. The prompt is built, never constant: two references produce different prompts, and every prompt carries the five stable lifecycle sections (`state-detection`, `resume-sync`, `actions-by-state`, `eleven-phase-lifecycle`, `merge-authority`) with the reference and base branch interpolated. An opencode spawn returns its handle as soon as the first identified stream line arrives, before the session completes; a resume acquires the same way while preserving the existing session identity; a Claude Code spawn returns its handle when the bounded one-shot invocation completes. On a resume iteration the invocation also captures one reference instant from its injected clock immediately before the harness resume call, then awaits that run's start: the recorded session row's persisted run start (`time_busy`) read through the delivered `session-introspection` seam, once per `lane.liveness-interval` cadence and bounded by `lane.resume-start-bound`, so the start wait takes at most `ceil(bound / cadence)` waits and `ceil(bound / cadence) + 1` reads (four and five at the defaults), with zero network calls and zero extra process starts. A bound that expires with no run start later than that instant, and a run source that cannot answer — no declared `session-introspection`, no session identity, an unreadable store, an unknown session, or a row without the run columns — both end the invocation with the not-observed outcome (`partial` / `premature-end` with `dispatch.resume-not-started` and one closed reason, `not-started` or `activity-unobservable`) and append exactly one attempt record and no terminal lane record; the lane stays `active` from its acquisition record. The not-observed outcome is terminal for that invocation: it takes no stall act, signals no client, consumes no restart ordinal, and records the reason on the failure envelope's additive `detail.reason` with `detail.kind: "dispatch"`. In addition to that ladder resume reference instant, a gate-stop reference instant is captured from the injected clock immediately before every harness call, spawn or resume, on every iteration including a fresh-spawn iteration; it is not the ladder's instant and `lane.resume-start-bound` is unchanged (GH-596, TDR-0097 D-1, D-5).
6. **Resolve a recorded attempt on `--resume-prompt`.** The lane resolver returns the newest recorded lane for the ref that carries a session identity — dispatch-owned (`dispatch.lanes:<ref>`) in any state, or a daemon lane in `delivering`, `detached`, or `preempted` — and the newest record wins, with the dispatch-owned record winning a timestamp tie. A recorded `pr-open` attempt is therefore resumable. A resolved lane is resumed, never replaced by a fresh spawn, and the recorded resume mode is `attach-continue`, or `resume-prompt-reentry` with its acknowledged prefill cost when the adapter lacks resume injection; completed phases are skipped idempotently. The operator resume is admitted regardless of the persisted restart bound, consumes no restart ordinal, and never re-nominates: a pre-change lane resumes on its recorded absence, classified, and is simply not window-pausable. An unknown session is a classified failure, never a silent fresh spawn. With no recorded lane, the operator text is an explicit fresh spawn, never a fabricated resume, so it is a fresh dispatch for the sync-iteration admission. A resumed run is then followed to its own end: a client-process close — a clean close, a non-zero exit, or the adapter's own terminal report — is never a completion, so while the recorded session's run is still in flight the invocation keeps observing the run columns at the cadence, and the completion is the recorded session row's persisted run end (`time_idle`) at or after that run's observed start, carrying the run's closed outcome (`idle_outcome`: `succeeded`, `failed`, or `interrupted`). The previous run's end is never mistaken for this one: the harness writes the end columns only at a run's end and does not clear them at a run's start, so a stored end older than the stored start is a previous run's end and is ignored. The rule covers every resume in the run path — an operator resume, an in-process restart, and a post-park resume — and each resumed iteration has its own reference instant and its own observed run.
7. **Append the durable lane record at acquisition.** Each successful acquisition — the first iteration and every restarted or resumed iteration — appends one `dispatch.lane` record with `state: "active"`, the session identity, the normalized repository, the attempt identity, the harness kind, the advisory owner facts (`processId` and `startedAt`), the 1-based iteration ordinal, the restarts consumed so far, the lane's worktree path when it runs in one, the nomination `providerProfile` when the lane was nominated, and the recorded time. Records are append-only and the latest record for the ref is the lane; a differing record for the same ref is a new append, never a rewrite. No prompt, transcript, diff, credential, or provider payload is carried. A failed lane append leaves the token unchanged and is disclosed as a bounded `lane:append-failed` evidence reference. The lane record names the lane, not the run: the run a resumed iteration observed is recorded on the attempt record as `observedRun` ([Attempt record](#attempt-record)), never on the lane record. A continuing environmental gate stop below the two-re-admission bound also appends one further `state: "active"` `dispatch.lane` stop record with no token and no outcome, carrying `stopCause` `environmental`, `parkReason` `environmental`, `eligibleAt` (`hostLoadBelow`, `coolDownUntil`) and `readmissionCount`; a non-environmental stop records `stopCause` `non-environmental` and `parkReason` `non-environmental` with `readmissionCount` and no `eligibleAt` on its one terminal record; a pre-change record without these additive optional fields reads as unknown/non-environmental with `readmissionCount` 0 and no migration (GH-596, TDR-0097 D-1, D-3).
8. **Watch with progress-based liveness.** Token delta, session traffic, worktree activity, or prefill advancement anywhere in the observed session tree counts as progress. A stall requires two consecutive sourced evaluations with no advance; a bare elapsed timer never stalls a lane. The two-observation no-advance rule is a stall input only: it is a declared non-signal for a resumed run's end, and no quiet-window or row-update substitute stands in for that end, which is the persisted run-lifecycle end of step 6. An absent reading stays absent or unknown and is never coerced to zero. The evaluation cadence is `lane.liveness-interval`. In the shipped composition the watch polls at that cadence while evidence collection is pending, records the observed verdict trail as bounded `liveness:<verdict>` evidence, and cancels its timer when collection finishes. A stall is a current-state verdict, not a latch: any later advancing observation clears it, so a transient mid-run stall stays recorded as liveness evidence and the collected evidence still classifies normally.
9. **Watch the nominated profile's window, park, and resume inside the invocation.** When automatic pausing is enabled (`lane.disable-peak-pausing` unset or `false`) and the selected harness declares the terminate operation, the run path composes the profile-window watch and evaluates it before observing the session for the next step; a terminate-less harness composes no watch, because the stop the watch issues is that operation. Before the invocation's first session, and before its first stop decision, it closes an expired standing `peak-window` park for the reference through the delivered mutating park pass — a parked park lands the clear-observed marker then the recovered record and the `park-auto-recovery` incident, while a clear-condition clear-observed marker completes directly with its recovered record and incident, preserving `clearObservedAt` and appending no second marker, and closes each recovered lane-episode pause with one `delivery.resumed` frame (`resumedBy: window-end`), non-gating and disclosed through the run's warnings — so a second dispatch does not fail `queue.park-condition-stuck` once the marker has recovered; a not-clear or refused park still refuses the run before any session exists with its classified `queue.park-condition-stuck` failure, no new episode, and no park written — a refusal that starts no session, calling neither spawn nor resume, with no terminate-after-session arm, and its bounded summary names the stuck references the repository-wide pass reports. A standing lane park (`peak-window`, `quota-exhausted`, `balance-below-floor` or `owner-hold`) is occupancy, so no second stop is decided and a direct `dispatch <ref>` is refused `dispatch.resume-parked` naming the operator resume for an `owner-hold` park. The shared switch-or-park layer (`decidePeakWatch`) is evaluated at each observation with the seat-substitution seam injected from the app layer: when a seat's bound provider is affected by an open window, `quota-exhausted` or `balance-below-floor` and a later eligible profile supplies a substitute, the affected seat switches for every session spawned after the switch (one bounded-grace stop and preserved-state restart on that seat's substitute model, one `dispatch.attempt/switched` frame, additive `seatSwitches` on the lane record, and a return to the bound provider between sessions); the switch set is all-or-nothing per lane per observation, each affected seat binds its own substitute, only the running session's own seat decides its stop — an unaffected healthy session keeps running — and every decision reaches `onSeatSwitch`, so each later spawn carries each switched seat's own model; a carried open switch on the newest lane record seeds the invocation-start binding and the production substitution overlay before the first spawn or resume, and the watch leaves the carried open entry un-rewitched until `availabilityFor` closes it between sessions; only when no substitute exists does the lane park. When the nominated profile's window governs the instant's declared-zone civil weekday and is open on its declared zone's clock (buffer included), the session receives exactly one bounded-grace stop through the delivered terminate seam — `graceMs` is the smallest of the remaining profile grace deadline, `coordinator.kill-grace`, and the time to the effective window end — and the lane lands parked with cause `peak-window`, the lane's nomination, `until` at the first open governing window's effective end, the recorded stop instant, the grace deadline, and the closed preservation classification, so exactly one `stop`, one `parked`, and one `park-edge` share one episode id. During the wait the invocation renews its lease at `min(lane.liveness-interval, queue.lease-ttl / 2)` as a no-op unless the live lease's latest heartbeat is its own last write; a `lease:not-owned` no-op performs no owner act, observes to its own session's end, and returns. A renewal refused `state.lock.busy` is retried one derived retry step (`queue.lease-ttl / 8`) after the refusal returns, at least one millisecond, as a new wake of each renewing loop with no new delay reason; a landed renewal returns to the derived cadence and every other failure keeps next-cadence retry, with each failed attempt covered by one bounded `lease:renewal-failed` evidence reference inside the unchanged evidence budget, and a renewal-only wake advances no run-start schedule wait, stall hold, withhold span, or budgeted count. At the recorded end, observed by read-time expiry, resume admission re-evaluates the same window rules and an active owner hold defers the resume; a `preserved` episode resumes the preserved session on the same branch and worktree with one `resumed` and no restart ordinal, a `session-state-not-preserved` episode routes to the delivered interrupted-lane recovery consuming one ordinal under the budget-only admission, and budget exhaustion is the only refusal on that path: it appends the delivered terminal exhaustion record, raises the delivered typed question, and returns one classified result with the exhaustion token, the lane parked, and the lease released. After a collection resolves, the invocation withholds classification for at least the applied grace plus one observation cadence and re-reads the park record, so a `dispatch stop <ref>` that lands just after session end sends it into the same wait-and-resume path instead of a terminal classification; the withhold steps at the renewal cadence `min(lane.liveness-interval, queue.lease-ttl / 2)` and renews before each step, so the heartbeat stays below the TTL even when the liveness interval is at or above it, and it is the run path's own post-collection rule in a composition that supplies the peak ports, so every session end is reported at the withheld span: 50 000 ms declared, stepped at the renewal cadence, which is two 30 000 ms steps and therefore 60 000 ms at the defaults. A lease lost before or inside the withhold returns the classified `dispatch.state-unverified` result with the park standing where one stands, before any derivation, and appends no terminal lane record over a successor's active record. One invocation returns one result; its summary states that the lane was paused and resumed, or names the terminal exhaustion and the park end, and the machine envelope carries the bounded episode fact (episode id, cause, park end, resume instant, preservation where no session resume happened, and the exhaustion where one was recorded). A dispatch admitted while its nominated profile's window already governs the instant and is open spawns and is parked at that first observation; one observation cadence plus the applied grace of billing precedes the park, and no billable call follows the park instant.
10. **Terminate a stall, then decide the next iteration.** A stall that is still current when collection resolves, or a harness-reported timeout, is restart-eligible; a clean session exit is always terminal except a recorded environmental gate stop, re-admitted at most twice under TDR-0097 (a re-admission is not a restart, appends no `economics.restart`, consumes no restart ordinal, and is not bound by `lane.restart-budget`). Before any restart decision the stalled session is terminated when the adapter declares the capability on its own port: the engine's gate reads the port's `capabilities` declaration, so a declaration that lacks `terminate` means the operation is unsupported rather than inferred from the composition, and an absent declaration keeps the fail-open default that treats the port as capable (reachable only by an explicitly undeclared double, since the composition fills every production port). The host process table is matched by exact identity, TERM reaches the matched session's process tree first, KILL only after the declared grace and only over a target still listed, an escaped runtime is chosen only by exact identity (this lane's session id or its `ticket-<REF>` title) and the result's `reaped` reports that match rather than an OS reap act, and the operation is idempotent — an unknown session is success, and a repeated call appends no signal and replays the facts the first call observed. A resume re-enters as a new live process tree and clears the recorded termination fact, so a restarted iteration is signalable rather than inheriting the prior iteration's result. The grace is the declared `coordinator.kill-grace` (default 20 000 ms), reused rather than duplicated, and the wait is the injected delay with reason `terminate-grace`. An adapter that declares no terminate capability is never asked, produces `harness.capability.gap` by name if it is, and never causes a second session. The stall ladder then runs in the order below. On a resumed iteration the ladder is entered only once that run's start has been observed, and only behind the delivered park hand-off withhold, which production always composes — 60 000 ms at the defaults, `ceil(50 000 / 30 000)` = 2 renewal steps of the derived renewal cadence `min(lane.liveness-interval, queue.lease-ttl / 2)` — so the withhold's single park re-read, which is the whole of the delivered stop window, runs before any ladder act: a `dispatch stop` issued while collection was resolving is honoured before the ladder decides, while one issued inside the ladder's own hold or the act window is not honoured by that invocation (a declared exposure, never a clean hand-off). A run whose end is already observed when the ladder's entry is reached takes the completed-session path of step 6 with no ladder verdict, no terminate act, and no restart ordinal.
11. **Classify and derive truth.** The shared classifier yields a harness outcome and token; the one total derivation decides the final token from tracker state, PR state and URL, branch commits, pm-notes completeness, ledger progress, and CI. A success claim is never accepted on an exit code alone.
12. **Record and render.** One attempt record is appended under the state fence at the terminal classification, the terminal `dispatch.lane` record carrying `state: "terminal"`, `lastToken`, and `lastOutcome` is appended when the dispatch held a session **and** the classification is an observed run end — on a resumed iteration the record follows only that run's own published end, so no not-observed answer, no stall-ladder answer without an observed end, and no answer after an act that published none appends one; the resumed collect-failed arm — the session existed, its evidence could not be read, and no run end was observed — appends none either and leaves the lane `active`, returning the delivered `state-unverified` classification — and the attempt record of a resume names the run it observed in the additive `observedRun` member (`sessionId`, `startedAt`, `endedAt`, `outcome`), present exactly when that attempt's terminal iteration observed its run from start to end and absent on every other arm. The command renders either the four-key bash-continuity text (which gains one bounded `detail:` prose line in verbose human mode) or the machine envelope.


### Environmental gate-stop readmission (GH-596, TDR-0097)

TDR-0097 amends TDR-0052 C-1 and DC-2 and TDR-0049 DC-2 by scoped supersession for a recorded environmental gate stop only: a clean session exit stays terminal except a gates-state stop whose truth read carries a failed recorded quality-gates outcome, recorded after that iteration's gate-stop reference instant captured from the injected clock before every harness call, spawn or resume (separate from the ladder's resume-only reference instant), that classifies environmental. The trigger is selected through the existing `RecordedGateOutcome` shape and `recordedGateOutcomeOf` reader: the latest recorded `gate.outcome` whose gate set is `QUALITY_GATES_GATE_SET` (`delivery.quality-gates.v1`) or colon-prefixed, whose head equals the lane head, and whose `occurredAt` is after the iteration's gate-stop reference instant; interleaved lint, preflight and merge gate sets, wrong-head outcomes and outcomes at or before that instant are ignored, and a composition supplying no gate-stop reference instant selects no outcome. Only a failed selected outcome surfaces the additive optional `gateStop` fact on `DispatchTruthReads` carrying its `RecordedGateOutcome`, `recordedAt` and gates workflow state; pass or absent yields none. Classification is environmental only for an `aggregate-check-timed-out` reason or a failed reason with case-insensitive word-bounded `timeout`, `timed-out` or `load` tokens; `aggregate-check-failed`, `payload` and `download` are non-environmental. The measured reach is stated: recorded quality-gates outcomes were 15 timed-out versus 7 failed on 2026-12-17 and 0 timed-out versus 8 failed on 2026-12-18, so a load-induced `aggregate-check-failed` waits for a prompt and is an accepted risk (DEC-02).

An environmental stop records the active stop record with `stopCause: "environmental"`, `parkReason: "environmental"` (no `parked:` prefix, separate from `QueueParkedReason`, the queue `parked:<cause>` grammar and `STATUS_LANE_PARK_REASONS`), `eligibleAt: { hostLoadBelow, coolDownUntil }` from the resolved `lane.environmental-load-threshold` and `lane.environmental-cool-down`, and the lane-scoped `readmissionCount`; a non-environmental stop records `stopCause: "non-environmental"` and `parkReason: "non-environmental"` with no `eligibleAt` and keeps its delivered terminal classification. The eligible-at condition is host load strictly below `hostLoadBelow` or `nowMs` at or after `coolDownUntil`; while it does not hold the invocation waits with the delivered lease renewal at `min(lane.liveness-interval, floor(queue.lease-ttl / 2))`, runs no gate battery, performs no resume and publishes no blocker. When it holds the invocation re-admits the recorded session with the lifecycle prompt at most twice (`DISPATCH_MAX_ENVIRONMENTAL_READMISSIONS` 2); after the second re-admission a further environmental stop publishes one typed blocker question instead of a third resume and ends with the delivered classification. A re-admission consumes no restart ordinal, appends no `economics.restart`, leaves `restartsConsumed` and envelope `restarts` unchanged, is not bound by `lane.restart-budget`, and is counted only by `readmissionCount`, which is lane-scoped and never reset. The production host-load reader reads `node:os.loadavg()[0]`, the absolute 1-minute load average (not per-core), injected through `DispatchPorts` beside the injected clock; tests inject the reader and clock. `dispatch status` exposes the additive optional `gateStop` fact `{cause, parkReason, eligibleAt?, readmissionCount}` from the newest lane record; a pre-change record reads unknown/non-environmental with zero readmissions and no `gateStop` fact. The peak-window park and resume path, lease rules, gate battery content and verdicts, and `verify-gates.ts` are unchanged.

### The prep wave

`dispatch wave <ref>...` is the contract-only prep wave (GH-497). It accepts one
to sixteen canonical refs and no form flag, resolves the configured
`lane.max-concurrent-lanes`, and starts at most that many prep runs
concurrently on the delivered run path. Each prep run selects the prep prompt
instead of the delivery-lifecycle prompt: the contract-only scope (clarify,
contract through the `contract` family, proofs, work, `lint change`,
`preflight`), the declared-path rule, and the stop at contract READY, with no
delivery phase, no source commit, no push and no pull request. The remainder of
a larger request is reported held with reason `lane-cap` and is never started by
that invocation. A failed prep run is reported with its classified identity in
the payload; the wave itself answers one `delivery.dispatch-wave.v1` report. A
missing, non-canonical or duplicate ref, an unknown flag, or an unreadable
harness resolution refuses `input.value.rejected` before any session starts. The
delivery lifecycle is unchanged: a prep lane stops before it, and the delivery
lane starts from the contract the prep lane wrote. The planning read that orders
the delivery is [Delivery Order and Prep Wave](feature-delivery-order.md).

### Stall ladder

The stall decision is a total, ordered ladder and it is not the artifact-first derivation ladder an ended session uses (TDR-0052):

1. **Terminal pre-restart verdict set.** Exactly three truths short-circuit a stall without a restart: `merged` from a tracker-done work item, `blocked` from a blocking tracker state, and `pr-open` from an open pull-request artifact. A decisive artifact outside the set — `finished`, `partial`, `noop-lane-nothing-to-do` — does not stop a stall.
2. **Undecidable truth.** Any required read unreadable with no decisive artifact — an unreadable artifact, or an unreadable tracker with no open or already-merged pull request and no branch commits — resolves `state-unverified` at exit `2`, consumes no ordinal, and starts no second session.
3. **Termination capability.** A stall on an adapter whose port declares no terminate capability, or whose termination is not confirmed (`terminated: false` or a rejected call), is the same terminal `state-unverified` at exit `2` with the stall evidence: no ordinal is consumed and no second session starts.
4. **Below the bound.** One ordinal is consumed, exactly one `economics.restart` record is appended with reason `watchdog.liveness-stalled`, and the recorded session is resumed for the next iteration. A fresh spawn happens only when no session was ever recorded.
5. **At or above the bound.** The attempt is `max-restarts` with the delivered terminal exhaustion record, the stall and termination evidence, and no second spawn.

An admitted iteration at or above a persisted count still runs once; only a stall in it produces `max-restarts`, and a clean exit keeps its own classification. A composition with no positive bound composes no restart policy, so the loop never restarts automatically: it classifies the stall `max-restarts` instead of spinning on a permanently stalled session.

**On a resumed iteration.** The ladder's order, inputs, verdict set, and below-bound restart arm are unchanged; what the resumed run adds is where the ladder is admitted, when it is evaluated, and what an act may stand for.

- **Admission and the hold.** The ladder is entered only after that run's start is observed, and it sits behind the park hand-off withhold described in step 10. When a stall is current at the entry and no end is observed, every arm is held for one `lane.liveness-interval`; a run that publishes its own end inside that hold is classified by the completed-session path and is never terminated or restarted.
- **The bound and its anchor.** Only the resumed run's evaluation is bounded, and the bound is anchored at the ladder's entry, never at collection resolution. From that entry the ladder's own wait is at most one `lane.liveness-interval` (the hold, 30 000 ms) plus one `coordinator.kill-grace` (the act, 20 000 ms) plus one `lane.liveness-interval` (the single post-act re-read, 30 000 ms) — 80 000 ms at the defaults on a terminate-capable composition that composes the act — and at most one `lane.liveness-interval` (30 000 ms) where no act is available or composed. The 60 000 ms withhold in front of the entry is shown separately and is not part of the ladder's own wait.
- **The evaluation instant.** At that instant the lease is re-evaluated and the truth read is re-taken, immediately before any act — the terminate act, the restart ordinal, and the terminal record alike — never carried from the ladder's entry. A lease lost by then takes the delivered lost-lease answer (`state-unverified` with `lease:not-owned` evidence) with no act, no ordinal, and no terminal record.
- **An act is not an end.** The terminate act may cause a run's end and never publishes one: the end column is written by the harness server on its own session event, and an interruption whose reason is `shutdown` writes neither end nor outcome. After **any** act, confirmed or unconfirmed, the invocation performs one bounded re-read of the run columns at the end of one full cadence and routes the arm by the end's own outcome, never by what the act reported: a published end at or after the run's start with the `interrupted` outcome is the ladder's and is answered there; a published end with `succeeded` or `failed` is a run that finished on its own inside the act's window and takes the completed-session path with no ladder verdict; and **no published end** leaves the lane `active` with the act's own answer, no restart ordinal, and no terminal lane record — the delivered `state-unverified` token for a confirmed act, and the delivered not-confirmed arm carrying `terminate:failed` for an unconfirmed one.
- **A capable composition with no act.** A composition that declares the terminate capability but composes no operation has no act to run: it takes the no-act arm at the bound — `state-unverified`, no restart ordinal, no terminal record — rather than restarting with no act.
- **The boundaries.** The park recovery path's own returns (`dispatch.ts`'s window-end refusal, absent standing park, and lost lease while parked) reach the terminal-record write point without an observed end and are outside this rule, keeping their delivered records and tokens; the parked-lease-lost return appends none, because the write point refuses a terminal record for an invocation that lost the lease. The post-park resumed iteration that path hands back is **not** outside it: it takes the resume arm and is observed under the rule like any other resume.
- **The delivered cells.** A fresh-spawn stall keeps every delivered cell unchanged; the gate applies to resumed iterations only, and a resumed iteration whose run end is never observed gets no ladder verdict, no short-circuit answer, and no terminal record.

### Spawn identity, title, and lifecycle prompt

The spawn facts are supplied by the production composition as data, and no new
CLI flag, argument, or output key exposes them (TDR-0054):

- **Agent identity.** The caller agent identity is `pm`, supplied through the
  delivered optional agent member; the single-seat binding is the delivered pure
  resolver's output for that identity. A role-less composition supplies neither.
- **Title.** A fresh spawn carries the deterministic `ticket-<REF>` title — the
  `ticket-` prefix plus the work-item reference grammar, one short single token.
  The title is deterministic across runs and references, and a resume carries
  none.
- **Prompt.** The fresh prompt is the delivery-lifecycle prompt built for the
  reference and the resolved base branch. It is a built document, never a
  constant sentence, and it carries the five stable sections named above. A resume
  with operator text uses that text verbatim; an automatic restart re-enters with
  the lifecycle prompt.

An unknown or malformed reference yields no title at all rather than a malformed
one: the prefix and the work-item reference grammar together produce the title
only when the result is a well-formed single token within its declared bound.

## Lane worktrees

A dispatched work item's whole lifecycle runs in its own linked **worktree**, so
the main checkout stays parked on the base branch and untouched while a lane
delivers, and a stopped lane leaves no delivery artifacts in the operator's
working tree.

The engine exposes one optional `provisionWorktree` port. The production
composition supplies it, and the engine invokes it exactly once — strictly after
the lane lease is claimed and before any phase, spawn, or session — so the
lease-first order is the engine's own sequence. A refusal is final: the lease is
released and the dispatch fails with `dispatch.session.spawn-failed` naming the
refused step, with zero retries, zero fallbacks, and zero overrides.

The port answers one of three modes:

| Mode | Shape | Meaning |
|---|---|---|
| `worktree` | `{ ok: true, mode: "worktree", worktreePath }` | The lane's linked worktree exists; the lane runs there, and the path is recorded additively on the lane record. |
| `in-checkout` | `{ ok: true, mode: "in-checkout" }` | The lane runs in the invoking checkout exactly as a composition that supplies no port: the `lane.disable-worktrees` exception and a lane record that carries no worktree path. Nothing is created, and no worktree path is resolved or referenced. |
| `refused` | `{ ok: false, code, detail }` | Final; the lease is released and the dispatch fails naming the code and its detail. |

Every refusal on this seam — an unresolvable physical root, a git worktree refusal, a failed provisioning child, or a resume verification failure — fails the dispatch under the existing `dispatch.session.spawn-failed` identity, whose summary names the refused step; no error identity, domain kind, exit projection, or error-table row is added.

**The durable lane-worktree record.** Immediately after a successful `mode: "worktree"` provisioning — a fresh create, a reuse, or an adoption — and before the first spawn, the engine appends one `dispatch.lane-worktree` record naming the attempt it minted before provisioning, the ref, the repository, the advisory owner facts, the harness kind, the worktree path, the base ref, the optional nomination, and the recorded instant ([Lane-worktree record](#lane-worktree-record)). The append is append-only (`immutable: false`, one record per successful provisioning, newest read), so a spawn-stage failure or a dead dispatch CLI leaves a durable fact the next dispatch reuses instead of refusing or re-creating. The record is written before any session exists, so a completed provisioning never leaves a worktree that nothing durable names, and a second provisioning appends a second record rather than failing the write.

**Reuse precedence and adoption.** Provisioning reads the newest `dispatch.lane` record's worktree path first, and the newest `dispatch.lane-worktree` record's path only when no lane record carries one, so the two facts cannot disagree. Live-scope resolution applies the GH-686 precedence: a durable `dispatch.lane` record decides from its newest record — a `worktreePath` reads that worktree and a pathless record reads the invoking checkout regardless of any `dispatch.lane-worktree` record — and only when no `dispatch.lane` record exists does the newest pre-session `dispatch.lane-worktree` record's `worktreePath` supply the worktree. When the recorded path exists it is reused after the delivered verification (detached at the base tip or on the ref's delivery branch; a genuinely foreign branch still refuses `lane-worktree-branch-mismatch`); the reuse arm keeps only the other-lane ownership test, so an existing recorded worktree off the current placement path is reused unchanged and is refused `path-other-lane` only when another lane or another ref's record or registered worktree owns the path, while the verified owned-placement check applies to the missing-worktree recovery arm alone. A recorded path whose worktree is missing keeps the delivered recovery — an active lane whose run is in flight or unobservable still refuses `lane-worktree-missing`, an active lane whose run is proven idle recovers only through the non-destructive recovery arm at its verified owned recorded path from the identified delivery branch and the recoverable recorded commit resolved only from durable recorded heads (lane-push `head` or lane-sync `headAfter`/`headBefore` for that branch; a live local branch tip is never a restore candidate, so with no recorded head the arm refuses `recorded-commit-unavailable` without spawning and one recorded head plus a later local commit restores at the recorded head, not ambiguous), detached at that commit with HEAD verified equal to the recorded commit before re-entry and never the current or advanced base tip, and a fresh dispatch re-creates the worktree at the recorded path. A registered worktree of this repository already at the ref's placement path that no record names, detached at the base tip and clean, is **adopted**, recorded and reused with no second worktree. Adoption is ownership-tracked: a failed install or build after adopting leaves the adopted worktree registered, byte-identical, unreset and unremoved, because the adopted worktree is never passed to the create-path rollback. A dirty, foreign-branch or unregistered path is refused with the delivered `worktree-add-refused` naming its path, and nothing is removed or repaired.

**Placement.** The path is `<worktree-root>/<cloneKey>/<ref>`. The
`worktree-root` is the `lane.worktree-root` setting when declared and otherwise
the managed default `<hostRoot>/worktrees`, derived from the resolved host state
root. `cloneKey` is the clone identity key, with the literal `unbound` project
key outside a project scope; parent directories are created before `git worktree
add`. Fresh lane worktrees therefore live under one managed external hierarchy
outside the checkout parent workspace rather than as siblings of the main
checkout. The worktree is provisioned **detached** at the tip of the base branch:
no lane branch is ever created by provisioning. The delivery branch
`<type>/<REF>/<slug>` is the lane's own intake act inside the worktree, per the
repository convention. Recorded worktree paths remain authoritative for resume,
recovery, lanes, sync, merge and closeout; only a fresh provision with no
recorded path uses the managed placement. Every path involved — the host root,
the root, and the new worktree's path — is resolved from the resolved scope and
clone location, never through a symlinked alias.

**Provisioning before the first phase.** Provisioning runs inside the new
worktree before the first phase. The gate temporary directory
`<worktree>/tmp/tmpdir` is created first, then two fixed-argv, shell-free
children run in order — the lockfile install
(`pnpm install --frozen-lockfile`) and the workspace gate build
(`pnpm run build`) — each bounded at the resolved `lane.provisioning-bound`
(integer milliseconds greater than `0`, default `120 000` ms; the shipped
default is `120000`). The one resolved bound is applied per child step: it is
the per-child-step bound for both install and build children rather than one
bound per attempt, so the default worst case is about 2 x bound plus worktree
add (~240 s default). Both run with the worktree's
`node_modules/.bin` leading `PATH` and `TMPDIR` set to the gate temporary
directory, so a gate's artifacts land inside the lane's worktree. The pm-notes
evidence literal `$PWD/tmp/tmpdir` is unchanged and anchors to the worktree,
because the lane's working directory is the worktree. A failure after the
worktree was **created** removes that worktree again before the refusal, so a
failed provisioning leaves no orphaned registration; an adopted worktree is
never removed by that rollback. The refusal names the worktree path, the failing
step, the timedOut/exit fact, the applied bound (`<timeoutMs> ms bound`), the
elapsed time (`elapsed <elapsedMs> ms`, measured on the injected composition
clock `nowMs()` from the start of the fresh provisioning attempt), and a bounded
child stderr tail, plus a retry path naming re-running
`jaiship dispatch <ref>`. The advice to raise `lane.provisioning-bound` is
timedOut-gated: it appears only when the child's `ran.timedOut` is true and is
omitted for a non-timeout exit failure. A git creation refusal names the path
plus its recovery.

**A failed run reclaims only what it created.** The provisioning answer carries
an additive `created` fact that distinguishes a worktree this attempt created
from a reused one; absent reads as not created, so a resumed lane's worktree is
never a cleanup candidate. A run that provisioned a lane worktree and then
returned a failure before completing carries the additional
`error.provisioning { path, created }` fact beside the additive ownership facts
`acquired`, `activeRecord`, and `attemptId`: `acquired` is true once a session
was acquired, including when persisting the active lane record failed,
`activeRecord` records `persisted`, `failed`, or `not-attempted`, and `attemptId`
is the attempt identity that provisioned and matches this attempt's own
pre-session `dispatch.lane-worktree` record. The CLI composition reads that fact
and decides from the durable `dispatch.lane` and `dispatch.lane-worktree` records
(the only records carrying a path; `DispatchAttemptRecord` carries no path): the
ownership-guarded cleanup removes only a fresh unowned pre-session worktree this
attempt created whose only durable record is its own pre-session
`dispatch.lane-worktree` record matching `attemptId`, with no active
`dispatch.lane` record naming the path and no `dispatch.lane-worktree` record for
another ref or another attempt naming it, and only through the existing
dirty-refusing seam (`removeWorktree`, the dirty-worktree-refusing git seam),
with recursive removal only after the seam returns ok for that fresh tree. A session acquisition, an active
lane record, a `dispatch.lane-worktree` record for another ref or attempt, or
uncertain ownership retains the worktree with zero removal calls and zero
recursive fallback; an adopted or reused worktree (`created` false) is left
untouched. The removal, the seam's refusal, or the retention decision is
appended to the failure's error summary, so a fresh worktree holding local
changes is retained and disclosed rather than deleted, a reused worktree is left
untouched, and every disclosure names the path and a closed reason or refusal
code only, never session content or credentials. A process killed before the
cleanup hook leaves the worktree behind, which is the declared residual risk; a
retry of the same reference provisions and runs again because provisioning
removed the fresh leftover.

**The lane runs there.** From `clarify_scope` to `pr_creation` the lane's working
directory is its worktree: the fresh spawn and every restart resume receive it as
the descriptor's working directory, and dependencies plus the gate build are in
place before the first phase. The main checkout stays on the base branch and
clean for the whole lane.

**Resume verifies the recorded worktree.** The newest `dispatch.lane` record's
worktree path wins when it carries one, and otherwise resume reads the newest
`dispatch.lane-worktree` record's path, so a dispatch that reached provisioning
but never a session is still resumable from the store alone. Resume decides from
that path:

| Recorded context | Resume outcome |
|---|---|
| no path (the disable-worktrees shape, or neither record names one) | The lane runs in the invoking checkout exactly as a composition without worktrees, and no worktree is ever provisioned retroactively. |
| a path whose worktree exists | Reused after verification: its HEAD is detached with no branch and equal to the base branch's head, or it is on a delivery-convention branch matching the work item ref (`^[a-z]+/<REF>/`, the lane's own intake). A genuinely foreign branch refuses `lane-worktree-branch-mismatch` naming the observed state; resume never moves or re-provisions the worktree. |
| a path on an **active** record whose worktree is missing, and whose recorded session's run is in flight or unobservable | Refused `lane-worktree-missing` naming the path; never re-provisioned, because a resume would attach a second client to a working session. |
| a path on an **active** record whose worktree is missing, and whose recorded session's run is not in flight (the stored end is at or after the stored start) | The one recovery arm, non-destructive: resume restores a worktree only at the verified owned recorded placement path, from the identified delivery branch (the newest lane-push or lane-sync record's delivery-convention branch, or the unique convention-matching local branch) and the recoverable recorded commit resolved only from durable recorded heads (the unique head recorded for that branch by lane-push `head` or lane-sync `headAfter`/`headBefore` records; a live local branch tip is never a restore candidate, so with no recorded head the arm refuses `recorded-commit-unavailable` without spawning and one recorded head plus a later local commit restores at the recorded head, not ambiguous), detached at that commit; HEAD is verified equal to the recorded commit before re-entry, and the current or advanced base tip is never substituted. Typed non-destructive refusals carry the path and a closed reason (`lane-worktree-missing` or `worktree-provision-refused`, with reasons `run-live`, `run-unobservable`, `path-other-lane`, `recorded-commit-unavailable`, `recorded-commit-ambiguous`) as the typed provisioning refusal on the provisioning refusal path and as the failure's additive `error.provisioningRefusal { path, code, reason }` otherwise; a refusal never removes an existing path, starts no session, and never reconstructs uncommitted work. The recorded path is read from the newest `dispatch.lane` record or else the newest `dispatch.lane-worktree` record, and provisioning appends the lane-worktree record while it appends no lane record — the acquisition record stands, and only the run path writes `dispatch.lane`. |
| a path on a **terminal** record whose worktree is missing | A fresh worktree is provisioned for the reference's new lane, because closeout removed the closed-out lane's worktree. |
| a `dispatch.lane-worktree` record with no `dispatch.lane` record | The durable worktree record is the reuse source: its path is reused after the delivered verification, or re-created at that path when it is missing, so a dispatch that failed before any session recovers the lane and its worktree from the store alone. |

A second worktree is never created for one active lane: across the attempts of one
lane the recorded worktree is reused. An existing recorded worktree off the
current placement path is reused on the other-lane ownership test alone; the
verified owned-placement check belongs to the missing-worktree recovery arm.
Every refusal on this seam fails the dispatch without appending an attempt record.

**Bounded worktree git invocations.** Recovery and reuse use only the existing
injected git seam. With W the number of worktrees registered in the clone (one
`rev-parse --absolute-git-dir` read per `git worktree list` entry) and b = 1
when a reuse resume is on a delivery branch (else 0), a missing-worktree
recovery resume issues at most 7 + W + 2 local git invocations (including
`addWorktree` and the restored HEAD verification) and an existing-worktree reuse
resume issues at most 6 + W + b + 2 local git invocations (including the reuse
verification), where the extra 2 are one merge-base read and one show for the
lock-class table used by the commit fence, counted through the injected git child runner
(`gitChildRunner`), with no new poll loop, timer or spawned process outside that
injected git seam; cleanup issues only its dirty-refusing `removeWorktree` seam
invocation.

**The exception.** `lane.disable-worktrees` set to `true` turns worktree lanes
off for the environment: the port answers in-checkout, no worktree is created or
referenced, and dispatch, resume, `dispatch status`, `lanes`, `board`, `merge`,
and closeout behave byte-for-byte as a composition without worktrees. The escape
hatch and the default bind at the same one seam, so the exception can never lag
the default.

**Admission configuration overlay (GH-660).** Every admitted worktree outcome — fresh create, recovery, adoption and reuse — receives the allowlisted repository-local admission projection of only the validated `verify.max-concurrent-gate-batteries` integer after the worktree exists and before the lane environment is bound or success is returned; an in-checkout lane (`lane.disable-worktrees` or a lane with no worktree path) returns before any projection and writes no overlay. The overlay allowlist is closed and exactly that key (`LANE_WORKTREE_CONFIG_OVERLAY_ALLOWLIST`); no other key is projected. The admission read uses the delivered repository-local eligibility order (`selected-config`, `ci-disabled`, `no-git-root`, `missing`) and current-then-prior repository-local candidate ordering: the current `<gitRoot>/<configurationDirectoryName>/config.local.yaml` wins silently, and the prior `<gitRoot>/<priorConfigurationDirectoryName>/config.local.yaml` is read only when the current file is absent and `priorConfigurationDirectoryName` is supplied. The prior candidate is strictly read-only — never a write target and only the validated scalar value is projected from it; an unreadable or unparseable eligible file refuses `source-config-invalid` without falling back to the prior candidate.

Production supplies the delivery composition's eligibility inputs on this lane-admission surface: platform `runtimePlatform()`, `homeDirectory`, `environment`, optional `gitRoot` from `gitRootForConfig()`, `enableSystemConfig true`, `enableUserConfig true`, `enableProjectLocalConfig true`, `configurationDirectoryName` from the brand, optional `priorConfigurationDirectoryName` from declared prior names, the local filesystem, and no `explicitProjectRoot` and no `selectedConfig`. On the lane-admission surface production under `CI=true` still reads an eligible repository-local override because `enableProjectLocalConfig` is true, matching the delivery composition's acquisition; the `config` inspection surface keeps its delivered CI default where `CI=true` skips repository-local as `ci-disabled` unless enabled, and `selected-config` and `ci-disabled` are adapter-injected inputs. Production validates the raw value with the existing pure `validateGateBatteryLimit`; a non-integer or `< 1` value refuses `invalid-cap` without writing anything. A missing override writes no overlay, carries overlay state `absent`, and leaves the shipped default `2`. Repository-local acquisition and validation stay strict and unchanged: there is no tolerant parsing and no global pruning of repository-local keys, so an unknown ordinary repository-local key still fails `config.key.unknown` on the config surface, and the admission overlay reads only the allowlisted `verify.max-concurrent-gate-batteries` scalar without altering in-checkout configuration behavior.

The projection writes the admitted worktree's own ignored `<configurationDirectoryName>/config.local.yaml` and preserves unrelated lane-local values; an identical existing cap returns `unchanged` with no rewrite. A conflicting cap, malformed or non-mapping existing YAML, symlink target or config directory, escaped target path, owner uid mismatch, tracked target, unignored target or write failure refuses with its typed reason (`conflicting-cap`, `malformed-existing`, `symlink-target`, `unowned-target`, `tracked-target`, `unignored-target`, `write-failed`) without overwriting the target, creating a partial overlay or leaving a temporary sibling. Ownership, tracked and ignored facts come from local reads only — the worktree git index, `.gitignore`, the configuration directory `.gitignore` and `info/exclude` — with no git child process, network call, overlay child subprocess or new git adapter file. The write creates a same-directory exclusive temporary file with mode `0600`, renames it over the target atomically, enforces final mode `0600`, and removes the temporary sibling on any failure; outcome and refusal text carry state, path and reason only, never the cap value, file contents, credential key or environment value.

Any refusal or write failure maps to the existing `worktree-provision-refused` seam code and dispatch failure `dispatch.session.spawn-failed`, naming only reason and target path; a worktree created by this attempt is rolled back, while a reused or adopted worktree stays registered and byte-identical with no partial overlay. The `DispatchWorktreeProvisioning` worktree success carries the additive `overlay` `LaneWorktreeConfigOverlayFact` (`state` `present`, `unchanged` or `absent`, and `path`) as the `DispatchWorktreeProvisioning` overlay admission fact; the core derives one bounded value-free dispatch warning naming only state and target path, and the dispatch command forwards it to the delivered warnings channel, never the cap value, file contents, credential key or environment value. In-checkout and `lane.disable-worktrees` lanes keep their delivered output and write no overlay. After admission the admitted worktree resolves the cap from its own repository-local overlay and no runtime read references the source checkout or another checkout's policy, even after the source checkout is unavailable; existing worktrees keep defaults until their next admission. The security acceptance carrier `tests/acceptance/gh-660-lane-worktree-gate-battery-cap.acceptance.test.ts` covers this admission behavior end to end, and the configuration-layer contracts and read/write rules are in [Configuration Layer](feature-config-layer.md#lane-worktree-configuration-overlay-admission-gh-660).

**Local-state scopes and per-change scratch.** Local state lives in three scopes
`jaiship context scopes <ref>` resolves as locations agents may read and write:
the workstation scope `<hostRoot>`, the repository-shared scope
`<projectStateRoot>/local` (`<hostRoot>/projects/<cloneKey>/local`, shared by
linked worktrees and surviving worktree removal) and the per-change scope
`<changeFolder>/.local`, resolved together as `{workstation, repositoryShared,
changeLocal}` under `data.arm: "context"`. The committed lane containment carves
out the active worktree and the repository-shared local scope for edit and keeps
sibling worktrees external-denied; the state store proper stays edit-denied for
coder/pm/contract-author with the four edit-* seats' override unchanged. The
per-change `.local` scratch is ignored at `doc/changes/**/.local/`, excluded
from `commit` staging as a forbidden path matching `doc/changes/.+/\.local/`,
and removed idempotently by closeout apply without touching the repository-shared
scope. Every seat prompt, the built lifecycle prompt and root `AGENTS.md` name
the three scopes and the `context scopes` command; `.ai/local/**` is
checkout-local scratch only.

## Binding coverage

A lane's seat binding is resolved **once**, at admission, as one **binding set**:
one entry per **roster agent**, in roster order, carrying the agent identity, the
seat the binding seat resolution yields, that seat's resolved model and the
agent's own variable name. The roster is the union of three sources — every seat
name the configuration declares, every key of every profile's `agentOverrides`,
and the **agent definitions present in the checkout** (the lane's own worktree
once it exists; at admission, the checkout the dispatch invocation runs from,
never an ambient main checkout and never the installed product's own checkout).
The checkout list is an injected, sorted, deterministic input, so the resolution
performs no filesystem read of its own.

The binding seat resolution is narrower than the delivered seat selection: a
roster agent resolves its `agentOverrides` entry, else the seat named exactly
after it, else the profile's only seat when the profile declares exactly one seat,
and otherwise **no seat at all**. The delivered first-sorted-seat fallback stays
exactly as delivered on the delivered selection paths and is not what the binding
uses.

Immediately after the profile nomination, and before the credential preflight and
the lease claim, admission validates that the binding set covers the whole roster.
Any roster agent with no seat — including an agent definition the checkout
declares that no profile binds — refuses pre-session through the delivered
`provider.profile.invalid` identity at exit `1`, with the delivered remediation
(declare the seat, declare the `agentOverrides` entry, or remove the definition)
and no error-table row, no `detail` member and no envelope change. The bounded
`error.summary` names the profile and the unbound seats in a pinned grammar —
`profile <profile> does not bind seat <seat> (<bound>/<required> seats bound;
unbound: <seat>[, <seat>…][ +<n> more])` — with the seats in roster order, at most
three named and then the exact counted remainder, each value single-lined and
bounded by the delivered 64-character rule. A refusal appends no lease, worktree,
attempt, divergence, handover, lane or queue record, publishes no event, and
starts no session or resume.

The gate is an injected port the composed dispatch path always supplies and
asserts. Its optionality in the ports type is an affordance for the delivered
unedited test doubles; nothing inside the supported path conditions whether the
check runs, and an out-of-contract composition that omits it is the declared
fail-open residual rather than a supported dispatch configuration.

The resolved set is the single input of every consumer: the lane record's `seats`
member, the environment record's binding entries, the declared environment
entries, and the verification's reference.

## Admission preflight

The engine exposes an optional `preflight` port, distinct from `ports.admission` (the delivered pre-spawn decision whose refusal still records an attempt pair). It runs after harness resolution and input validation and before `claimLease`, spawn, or resume, and it appends no attempt, divergence, handover, or authority record. Production composition always supplies it; a direct engine caller may omit it and keep the delivered run order.

The preflight resolves the declared truth-read reference (`github-read`, the declarable tracker credential reference whose shipped default is the environment literal `GITHUB_TOKEN` — `github.credential.sourceKey` may point it at any of the four closed source styles, GH-394) and performs one bounded work-item read. A credential refusal is name-only: one bounded single-line summary names the fully derived source identity and the reference name, never the value. When the projection is present the summary carries it — `credential source <identity> unavailable for reference <name> (reason <token>); <fixed remedy>` — where `<identity>` is the style-prefixed source identity (`literal:<NAME>`, `environment-prefixed:<SUFFIX>`, `command:<program>`, `harness-store:<harness>:<integrationID>`) and a shape-drift projection appends the offending classifier token as `field=<drift-field>`; the refusal carries `source`, `reason`, and `remedy` beside the marker as projection data. A projection-less read keeps the delivered literal-only prose byte-identical. When the credential is unresolvable the preflight issues no request at all; when it resolves, admission makes exactly one bounded read with no pagination, retry, or concurrent read. The preflight classifies the read itself from the failure's optional status instead of forwarding the adapter identity:

| Condition | Identity | Kind | Projection | Exit |
|---|---|---|---|---|
| Credential unresolvable | `config.credential.missing` | `config` | user-validation | 1 |
| Status 401 or 403 | `provider.auth.rejected` | `provider` | user-validation | 1 |
| Status 5xx or any other status-bearing non-2xx | `provider.outage` | `provider` | platform-provider | 2 |
| No status (transport throw or timeout) | `provider.outage` | `provider` | platform-provider | 2 |
| Malformed 2xx payload (status present) | `provider.payload.invalid` | `provider` | platform-provider | 2 |
| Status 404 | `input.value.rejected` | `input` | user-validation | 1 |

The 404 summary states that the provider reported the work item absent for this credential and names the reference; it does not assert that the reference is wrong, because an item the credential cannot see answers 404 exactly like an absent one. The engine result error-kind union admits the existing `provider` and `config` kinds additively; `DOMAIN_KINDS`, the error-table row count, the tokens, the projections, and the exits are unchanged. The credential refusal carries a narrow trusted-refusal marker that the CLI classifier honours only for `config.credential.missing` — the one config-summary suppression exemption — so the bounded identifier-only summary reaches both machine and human output without reopening the untrusted-config suppression, and the engine result carries the three forwarded projection fields beside the marker (GH-394). The preflight applies to a fresh dispatch and to a resume alike; daemon-driven lane launches do not run it. The supported operator provisioning paths are documented in [Tracker Credential Provisioning](../../guides/tracker-credential-provisioning.md).

## Lane lease and admission

A dispatch lane holds a **lane lease**: a queue lease with the `worktree` scope
under the per-lane key `queue.leases:<repository>#<ref>`. The scope set and the
implemented scope set both name `repo-exclusive` and `worktree`; the operator
`queue claim` and the daemon keep the `repo-exclusive` lease under the delivered
repository key `queue.leases:<repository>`, so those paths still admit at most one
lane per repository. The fold yields at most one active lease per
`(repository, work item)`; a duplicate acquisition for one lane is a corrupted
history that fails closed, while two valid lanes of one repository may share a
holder and an instant. Liveness and staleness are unchanged: a lease whose
heartbeat age is at or beyond `queue.lease-ttl` is stale and a live lease is
never taken over, but a stale same-ref lane lease held by another holder is
quarantined capacity, not a timeout-only takeover: it stays counted against
`lane.max-concurrent-lanes` until an allowed evidence kind releases it, and the
claim refuses `queue.lease-conflict` with the bounded suffix `; stale-lease;
capacity-quarantined`, while the requesting ref's own same-holder stale lease
renews its identity. Process capacity releases only on a confirmed finish,
kernel-checked process identity proving the process or group gone, or the
service manager's report; external-operation capacity
(`capacityBasis: "external-operation"` with `effectId`) is owned by the effect
owner and releases only when a terminal `CommandReceiptRecord` for that
`effectId` with status `applied` or `failed` carries non-empty provider
`EffectEvidence`, recorded as `releaseEvidence` kind `provider-evidence`;
reaching the TTL or a heartbeat timeout alone never frees a lane slot and never
permits a stale-timeout takeover to release it. The state root
is the clone's, so a lease written from one linked worktree is visible to a
dispatch from another and per-work-item single flight holds across worktrees
([TDR-0080](../../decisions/TDR-0080-lane-lease-amends-tdr-0050-tdr-0078.md)).

Every admission verdict is decided **inside** the claim, from live lease truth
observed atomically with the claim's own append, so a live same-ref lease can
never slip past a separate pre-claim read (TDR-0050). It is one predicate shared
by `dispatch <ref>` and a composed daemon supervision claim, because both
claim with a fixed holder and the admission claim itself never renews
mid-flight; once a one-shot lane holds the lease, its own renewal keeps the
lease live for the run and the park (step 9, [TDR-0078](../../decisions/TDR-0078-lease-heartbeat-amends-tdr-0050.md)).
The order is fixed, and each step is decided only when the earlier ones admit:

| Admission state, in order | Outcome | Session |
|---|---|---|
| a live lease records the requested ref, any holder | `queue.single-flight`, exit `1`, envelope-root `detail.holder` | none |
| a stale same-ref lease younger than two TTLs whose recorded session's run is in flight (confirmed outside the fence through the delivered session-introspection seam, bound to the fence entry it precedes) | `queue.single-flight`, exit `1`, envelope-root `detail.holder`, bounded detail stating the stale lease and the in-flight session | none |
| a live lane's declared scope overlaps the request, a live lane's scope exists but cannot be read or does not validate (fresh dispatch), or a live `repo-exclusive` lease is held | `queue.lease-conflict`, exit `1`; the bounded detail names the overlapping refs and the shared paths (`holder:<holder>; lease:<leaseId>; heartbeatAgeMs:<n>; earliestTakeoverAt:<iso>; overlap:<sorted refs>; shared:<sorted paths>`), or `scope:unreadable; ref:<ref>` / `scope:repo-exclusive; ref:<ref>` for the fail-closed and exclusivity arms; a recorded-lane resume tolerates another live lane's unreadable lease or declared-scope record (it contributes no scope) while a refusal concerning the requesting lane's own unreadable record names `ref:<lane>; record:<bounded key or source>`; under the GH-686 provisioning arm a provisioning live lane (a live lease whose ref has no durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet, or a newly claimed live lease whose `acquiredAt` is later than the newest durable record's `recordedAt` and whose recorded worktree path is absent on disk while re-provisioning runs) is provisioning pending, re-resolved outside the fence through the injected `claim-fence` delay within `queue.lease-ttl` (default 90 000 ms), admitted by resolved overlap once readable, and refuses `; scope:unresolved; ref:<ref>; cause:retry-exhausted` naming the ref with no lease appended at the bound, a genuinely unreadable existing lane still fails closed with `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record), and live-scope precedence lets the newest `dispatch.lane` record decide (a `worktreePath` reads that worktree and a pathless record reads the invoking checkout regardless of any `dispatch.lane-worktree` record) else the newest pre-session `dispatch.lane-worktree` record's `worktreePath` | none |
| an in-fence live lease absent from the pre-fence snapshot outlives the lease-TTL re-resolution budget or the snapshot is fixed with no resolver | `queue.lease-conflict`, exit `1`; the bounded detail reads `scope:unresolved; ref:<ref>; cause:retry-exhausted` (or `cause:snapshot-fixed` for a fixed snapshot with no resolver) | none |
| the declared budget cannot fund a further lane | `queue.budget-unmet`, exit `1` | none |
| a fresh dispatch whose requesting ref's own lane-sync family carries a consumed iteration (skipped only for a recorded-lane resume) | `queue.sync-budget-exhausted`, exit `1`, naming the requesting ref with detail `lane:<ref>; iteration:<n>` | none |
| a claim composed without a live-scope reader at or above `lane.max-concurrent-lanes` (counting every repository lease for other refs including stale/quarantined ones until evidence releases it), or a requesting ref whose own declared scope is unreadable | `queue.lease-conflict`, exit `1`; the bounded detail names `lane-cap` at every cap (with `cap:<n>; live:<n>` and the newest other-ref capacity lease only above cap `1`), and `requesting-scope:unreadable` for the unreadable requesting scope | none |
| nothing live, or a stale lease on the requested ref with no confirmed in-flight run | claimed under the per-lane key: one `acquired` record; a stale same-ref lease under the requesting ref's own holder is renewed with its identity, while another holder's stale same-ref lease is refused `queue.lease-conflict` with `; stale-lease; capacity-quarantined` and stays counted as quarantined capacity | the dispatch proceeds only on the own-holder renewal or fresh claim; the other-holder stale lease appends nothing |

Declared-path overlap is the lane's admission rule; repository exclusivity is
carried only by a live `repo-exclusive` operator or daemon lease. The overlap
comparison is pure and runs inside the fence over the live
lease read; the plan and contract reads that produce each live lane's paths run
in the composition before the fence, so the critical section holds no
filesystem read. Each live lane's declared scope is compiled with the merge-base `lockClasses` table and the lane's recorded repository identity: a path hard-locked by a same-repository live lane refuses `queue.lease-conflict` with the existing bounded overlap detail and zero appended lease, a soft or read-only overlap is admitted and reported non-gating on the claim outcome (`softOverlaps`), and a live lane recorded in another repository contributes no lock (an absent repository identity compares conservatively as the same repository). The pairwise overlap read adds additive `conflictVerdict`, `conflictClass`, `lockClass`, `conflictReason` and `order` fields to each matrix row and order entry for ready or queued changes in the same repository. A live lease the fenced read finds and the pre-fence snapshot
lacks — a lease stale at the snapshot and renewed before the fenced read, or a
lane acquired or taken over during the claimant's own bounded fence wait — is
resolved outside the fence between fence holds rather than refused: the claim
waits one `claim-fence` step, asks the composition's resolver only for the
leases the fenced read found live and the snapshot lacks, merges them, and
re-enters the same single claim invocation, with entries resolved earlier in the
claim standing and a claim meeting no mismatch paying nothing. A live lane's scope is read from that lane's recorded worktree
(an in-checkout lane reads the invoking checkout), because a sibling lane's
unmerged contract lives in its own worktree; a ref with no contract and no plan
file at all is a prep lane, contributes no paths and never blocks. A live lane
whose contract or plan exists but cannot be read or does not validate is treated
as potentially overlapping, so a delivery claimant is refused rather than
admitted on a scope nobody could read. Under the GH-686 provisioning arm, a provisioning live lane is a live lease whose ref has no durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet, or a newly claimed live lease whose `acquiredAt` is later than the newest durable record's `recordedAt` and whose recorded worktree path is absent on disk while re-provisioning runs; live-scope resolution applies one precedence — a durable `dispatch.lane` record decides from its newest record (a `worktreePath` reads that worktree and a pathless record reads the invoking checkout regardless of any `dispatch.lane-worktree` record), and only when no `dispatch.lane` record exists does the newest pre-session `dispatch.lane-worktree` record's `worktreePath` supply the worktree; a provisioning live lane resolves provisioning pending and is re-resolved outside the fence through the injected `claim-fence` delay (existing 1 000 ms step) within `queue.lease-ttl` (default 90 000 ms), admitted or refused by resolved overlap once readable, and a still-live still-unreadable provisioning lane at the bound refuses `queue.lease-conflict` detail `; scope:unresolved; ref:<ref>; cause:retry-exhausted` naming the ref with no lease appended, while a genuinely unreadable existing lane (a durable record whose recorded worktree is absent where the live lease does not postdate the newest durable record, or an unreadable, unparseable or invalid contract or plan) still fails closed with `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record). Disjoint lanes are admitted independent
of the numeric cap, so two prep lanes run in parallel at the shipped cap of `1`.
The `queue.lease-conflict` refusal keeps its delivered identity, exit, category,
summary, and remediation; its bounded detail names each arm's condition: the
overlap facts (`overlap:<refs>; shared:<paths>`, with the shared path list
bounded by `PLAN_MAX_OVERLAPPING_PATHS`) for declared-path overlap,
`scope:unreadable; ref:<ref>` for an unreadable live scope,
`scope:unresolved; ref:<ref>; cause:retry-exhausted` (or `cause:snapshot-fixed`
for a fixed snapshot with no resolver) for a residual unresolved scope,
`scope:repo-exclusive; ref:<ref>` for a live repo-exclusive lease, `lane-cap`
(with `cap:<n>; live:<n>` only above cap `1`) for the lane cap, and
`requesting-scope:unreadable` for an unreadable requesting scope. A live
`repo-exclusive` operator or daemon lease still fills every slot and refuses
every lane. A claim composed without a live-scope reader keeps the delivered
numeric-cap admission: the cap counts every repository lease for other refs —
live or stale/quarantined — until confirmed-finish, kernel-identity-absent,
service-manager-report or external-operation provider evidence releases it, and a
count at or above `lane.max-concurrent-lanes` refuses `queue.lease-conflict`, with
the lane-cap refusal naming `lane-cap` at every cap, and above cap `1` the bounded
detail appends `cap:<n>; live:<n>` naming the deterministic newest other-ref
capacity lease by latest `acquiredAt` and then `leaseId`; a requesting ref whose own declared
scope is unreadable appends `requesting-scope:unreadable`. The repository-semantics
claim path's other-ref live lease refusal appends `scope:repo-exclusive;
ref:<ref>` to the same delivered prefix.

**Resuming-lane concurrent admission.** Only a recorded-lane resume (the claim receives `lane.resume: true` from `--resume-prompt` plus a resolved recorded lane carrying a session identity) takes the tolerant path; outside the GH-686 provisioning arm, fresh-dispatch admission stays fail-closed for a genuinely unreadable existing lane. The live declared-scope read stays outside the fence: when a resuming claim observes inside the fence a live lease whose ref is absent from the pre-fence declared-scope list, it returns an internal retryable non-refusal signal (`resume.scope-refresh`) — never surfaced as a refusal or as `queue.lease-conflict scope:unresolved` — and the production `claimLease` composition re-resolves all live lane declared scopes outside the fence from each lane's recorded worktree and re-calls the claim; a repeated live-scope miss that exhausts the budget returns the typed `queue.lease-conflict scope:unresolved` refusal naming the offending live lane, never `fallback.internal`. Every `state.store.torn` or `state.lock.busy` observed while resolving lane facts, resolving scopes or claiming a resuming lane is retried through the injected delay with reason `claim-fence` within a cumulative wait never greater than the queue lease TTL (`ttlMs` default `QUEUE_DEFAULT_LEASE_TTL_MS` 90 000 ms): at `claimDispatchLease`, at pre-fence scope resolution in `laneDeclaredScope`/`claimLease`, and at lane resolution in `existingLane`/`resolveDispatchLane` before answering no lane. The lane resolution that decides `lane.resume` retries the `readDispatchLanes`/`readDaemonLanes` ledger reads the same way, so a transient tear resolves the recorded lane as resuming (never flips it to a fresh dispatch) and a readable no-lane ledger still resolves `undefined`; a tear outliving the budget returns typed `state.store.torn` state failure, never no lane, a scope-less refusal, a queue relabelling, `fallback.internal` or a fresh dispatch. The rule is decided by budget alone because the stable observation also returns a torn verdict at its fifth-observation attempt bound while the observation moved or a live fence is held.

For a resuming lane, another live lane's unreadable lease record (wrong kind or invalid payload under `queue.leases:<repository>#<ref>`) or unreadable declared-scope record (a failed or torn durable ledger read, absent recorded worktree, unreadable or unparseable contract or plan), or a provisioning record, is attributed to that lane and contributes no readable lease or scope instead of refusing or tearing the read; resolved disjoint scopes are admitted independent of the numeric cap; resolved overlapping scopes still refuse `queue.lease-conflict` naming the overlap in the bounded detail (`holder:<holder>; lease:<leaseId>; heartbeatAgeMs:<n>; earliestTakeoverAt:<iso>; overlap:<sorted refs>; shared:<sorted paths>`). A refusal concerning the requesting lane's own unreadable lease or declared-scope record names that lane ref and the bounded relative record key or source it could not read (`ref:<requesting ref>; record:<bounded key or source>`, no host path or secret) and appends no lease for the refused ref. Outside the GH-686 provisioning arm (the recorded-lane resume scope), a fresh dispatch (`lane.resume` absent or false) keeps the delivered fail-closed `scope:unreadable`/`scope:unresolved` refusal, the `state.store.torn` classification for an unreadable lease record, the repo-exclusive, single-flight and numeric-cap refusals, and a readable no-lane ledger still resolves `undefined`; a provisioning live lane is re-resolved outside the fence through the bounded `claim-fence` wait within `queue.lease-ttl` (default 90 000 ms) and refuses `queue.lease-conflict` detail `; scope:unresolved; ref:<ref>; cause:retry-exhausted` naming the ref with no lease appended at the bound, a genuinely unreadable existing lane still fails closed with `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record), and the park is unchanged.

The declared budget is the funding policy: `lane.min-paid-balance-per-lane` (the
floor, default `0`) and the operator-declared `lane.paid-balance` (absent by
default). A floor of `0` always funds; a positive floor admits a further lane only
when a declared balance is at least `floor × (live + 1)`, with the live count
starting at `0`, so the first lane of an empty repository still needs
`floor × 1`. Nothing on this path reads spend. The refusal names the floor, the
required total, and the declared balance or its absence.

The sync iteration is the lane's one **completed** append-only merge of the base.
The budget is scoped to the requesting ref: the claim reads only that ref's own
`dispatch.lane-sync` family with one bounded prefix-scoped verified read, and a
consumed iteration recorded for another live ref never refuses this claim. A
fresh dispatch of a ref that already consumed its own iteration is refused
`queue.sync-budget-exhausted` with the claim detail `lane:<ref>; iteration:<n>`
projected into the dispatch `error.summary`; a recorded-lane resume skips only
that refusal (that skips-only scope is the sync-iteration verdict alone: every other admission verdict still applies to a resuming lane). Any record in the family that carries `iteration` marks the
iteration spent — a later `up-to-date` record never hides an earlier consumed
iteration, because consumption is a whole-life fact while the lane's current sync
state is latest-wins. An unreadable family is not "no consumption": admission
fails closed with the delivered `state.*` identity and admits no lane.
Recorded-lane resume predicate: `--resume-prompt` plus a resolved recorded lane carrying a session identity skips only the consumed-iteration refusal; a fresh dispatch keeps `queue.sync-budget-exhausted` with `lane:<ref>; iteration:<n>` projected into `error.summary`, while the admission order, the unreadable-family fail-closed refusal, per-ref scope, and the unchanged error identity and table stay in place, with no CLI help or grammar change. The recorded-lane resume's skips-only scope is the sync-iteration verdict alone: every other admission verdict (single flight, declared-path overlap, unreadable scope, repository exclusivity, declared budget and the numeric-cap fallback) still applies to a resuming lane, and the resuming-lane concurrent admission rules above apply.

A lane cap above `1` requires worktree lanes: `lane.max-concurrent-lanes` greater
than `1` together with `lane.disable-worktrees: true` is refused at configuration
validation with the delivered `config.value.invalid` naming
`lane.max-concurrent-lanes`, because two lanes would otherwise share one checkout
(the worktree guard, [Configuration Layer](feature-config-layer.md)).

A same-ref lease is by definition a dispatch that is already running, so the
second dispatch is refused even when the live holder identity matches the
requester's. The dispatch claim never renews a lease whose recorded ref would have
to change, and it never renews its own live same-ref lease: it passes the
no-renewal flag, so any live same-ref lease is a refusal. On the stale same-ref
arm, under either holder, the claim reads the recorded session's published run
state once outside the fence through the delivered session-introspection seam,
bound to the fence entry it precedes, and never from the lane record or the
advisory owner probe: a stale same-ref lease younger than two TTLs whose recorded
session's run is in flight refuses `queue.single-flight` with the holder at the
envelope root and a bounded detail stating the stale lease and the in-flight
session, appending nothing; idle, unknown, a harness declaring no
session-introspection (Claude Code), or a lease at least two TTLs old takes the
same-holder renewed arm for the requesting holder's own lease, while a stale
same-ref lease held by another holder is
never taken over on timeout alone and refuses `queue.lease-conflict` with the
bounded suffix `; stale-lease; capacity-quarantined`, keeping its slot
quarantined and counted against the lane cap. The two-TTL cap is policy, not a
death test. A stale lease stays quarantined capacity until an allowed evidence
kind releases it — confirmed finish, kernel-checked process identity absence or
the service manager's report for process capacity, or the effect owner's
terminal applied or failed `CommandReceiptRecord` with non-empty provider
evidence for an external-operation lease's `effectId` — so a crashed session
never frees a slot on timeout alone. A one-shot lane that keeps
renewing its lease at `min(lane.liveness-interval, queue.lease-ttl / 2)` stays live
across every TTL boundary, so a second dispatch of the same work item while the
lane runs is refused `queue.single-flight` with the live holder. While an un-expired
standing peak park (`peak-window`, `quota-exhausted` or `balance-below-floor`;
the production `unexpiredStandingPark` closure covers all three causes)
holds the ref, a resume or re-dispatch is refused
`dispatch.resume-parked` at exit `2` at resume admission, before the lease claim.
After a renewal outage longer than the TTL a re-dispatch is admitted as the claim
allows but is still refused `dispatch.resume-parked` while the park stands, and the
earlier invocation's next renewal is the `lease:not-owned` no-op that takes no
owner act.

**Provisioning bound and lease TTL.** The lane lease is claimed before
provisioning and is not renewed between claim and the first post-spawn wake, so
a provisioning lasting up to the per-child-step worst case (about 2 x
`lane.provisioning-bound` plus worktree add, ~240 s default) exceeds the shipped
`queue.lease-ttl` default of `90000` ms. Operators should set `queue.lease-ttl`
above that provisioning worst case; a lease that ages at or beyond its TTL during
provisioning stays counted by `lane.max-concurrent-lanes` as quarantined
capacity, a same-holder re-claim renews its identity and another holder's
same-ref dispatch is refused `queue.lease-conflict` with `; stale-lease;
capacity-quarantined` rather than admitted as a timeout-only takeover, while an
orphan lease with no queue entry and no live lane is released with
`confirmed-finish` evidence by reconciliation unless it is external-operation
capacity. A lease renewal after fresh
provisioning is recorded as a proposed follow-up only, with no ticket created in
this change; core dispatch lease behaviour is unchanged and
`packages/core/src/app/dispatch.ts` stays unchanged.

Store-fence contention is transient, not an outcome. When the claim observes the
typed `state.lock.busy` row it waits through the injected delay with reason
`claim-fence` — the only time source is that injected fact — in bounded steps
whose cumulative wait is never greater than the queue lease TTL, and re-decides
from the lease it then observes. A fence that never frees returns its typed
`state.*` row at that row's projection, never a `queue` relabelling and never an
internal containment identity. The dispatch claim's outcome is always one of the
declared verdicts; `fallback.internal` is never surfaced for an admission
outcome. A refusal appends no lease, attempt, lane, or queue record, starts no
session, and publishes no event.

The single-flight refusal names the holder at the failure-envelope root: an additive optional,
command-declared `detail` object whose only member is `holder`, single line,
bounded to 128 characters, identifiers only, with no credential, session id, or
provider payload. `CommandResultError` keeps exactly its six delivered fields and
`error.detail` is not a placement; the success-shaped `data.error.detail` slot
described above is a separate, attempt-stage field (TDR-0027). The exit stays the
row's projection class (`user-validation` → `1`), and the row is retryable once
the holding lane ends. The `queue.lease-conflict` facts (the overlapping refs
and shared paths, the unreadable, unresolved-with-cause, repo-exclusive or
requesting-scope arm, or the `lane-cap` detail with `cap:<n>; live:<n>` only
above cap `1` when the claim is composed without a live-scope reader)
and the `queue.budget-unmet` and `queue.sync-budget-exhausted` facts (the floor,
the required total, the declared balance or its absence, and for the fresh-dispatch
sync refusal the requesting ref and iteration as `lane:<ref>; iteration:<n>`)
are carried in each refusal's bounded single-line summary, not in the envelope
`detail` object. Every one of the four
refusals appends nothing and starts nothing.

The sibling `queue claim` path keeps its holder-aware outcomes, because it claims
with the caller's own holder and is the only claim path whose claim-time renewal
exists: a live same-ref lease under the caller's holder returns `renewed` and
starts no session, another holder's same-ref lease refuses
`queue.single-flight`, and a lease on any other ref refuses the delivered
`queue.lease-conflict`. Its own-holder renewal, repository exclusivity, and its TTL
are unchanged, and the dispatch lane's post-claim renewal runs through the same
delivered renewal path. The scheduling engine's per-pass projection, its
`repo-free` readiness condition (now the repository's free lane slots), and its
precedence capacity are different controls, documented on the
[Scheduling Engine](feature-scheduling-engine.md).

## Durable per-ref lane record

`dispatch.lane` (`delivery.dispatch.lane.v1`, key `dispatch.lanes:<ref>`) is the
dispatch-owned durable lane record and the resumable artifact (TDR-0049). It
mirrors the daemon lane's shape without sharing its kind, its states, or its
ownership:

| Field | Meaning |
|---|---|
| `schema` | `delivery.dispatch.lane.v1`. |
| `ref`, `repository` | The work-item reference and the normalized `host/owner/name` repository identity. |
| `attemptId`, `sessionId`, `harnessKind` | The attempt the lane belongs to, the held session identity, and the harness the session runs on. |
| `owner` | The advisory `{ processId, startedAt }` facts of the writing composition; never an exclusion mechanism. |
| `iterationOrdinal` | The 1-based iteration within this dispatch; `1` for the first acquisition. |
| `restartsConsumed` | The restart ordinals this dispatch consumed before this record. |
| `state` | `active` at each session acquisition, `terminal` at the final classification. |
| `lastToken`, `lastOutcome` | Present only on a terminal record. |
| `worktreePath` | The lane's linked-worktree path, present exactly when the lane runs in its own worktree; absent on a lane that runs in the invoking checkout (the disable-worktrees shape). Additive and optional, so a record without it reads normally. |
| `baseRef` | The base branch the lane was provisioned against, written on every `active` record the invocation appends. Additive and optional: absent on a pre-change record, and a lane whose record carries none resolves its base from the composition's resolved base until its own first fetch records one. |
| `providerProfile` | The provider profile nominated at admission, present on every `active` record the invocation appends (the first acquisition and every restart or post-park resume), so a latest-wins read always finds it. Additive and optional: absent on a pre-change record and never fabricated, and a lane recorded without it is not window-pausable. |
| `seats` | The binding set admission resolved, in roster order, one entry per roster agent (`agent`, `seat` or `null`, `model` or `null`, `variable`) plus a counted `truncation` past the 32-entry bound. Written on every `active` record the invocation appends and on the terminal record. Additive and optional: absent on a pre-change record, which reads normally and whose read surfaces answer the `resolved-at-read` basis instead. |
| `versionWindow`, `versionWindowOrigin` | The effective version window the lane was admitted under, as the supported minors in order, and its origin (`shipped` for the shipped default, `configured` for a declared `harness.versionWindow`). Written on the records the invocation appends under a resolved window. Additive and optional: absent on a pre-change record and on a lane whose harness facts were not resolved, validated when present, and never fabricated. |
| `stopCause`, `parkReason` | Optional typed stop cause and stop reason from `DISPATCH_STOP_CAUSES` / `DISPATCH_STOP_PARK_REASONS` (`environmental` or `non-environmental`, never a `parked:` prefix). Present on a stop record and on terminal records at final classification (TDR-0097). |
| `eligibleAt` | Optional environmental eligible-at condition `{ hostLoadBelow, coolDownUntil }`; present only on an environmental stop and absent on a non-environmental stop. |
| `readmissionCount` | Optional lane-scoped count of environmental gate-stop re-admissions (`0` or absent on a pre-change record), carried on each later lane record and never reset. |
| `recordedAt` | The recorded instant. |

Exactly one active record is appended at each session acquisition — the first
iteration and every restarted iteration — and one terminal record at the
dispatch's final classification. One further `active` stop record is appended
when a lane stops at the gates state and the invocation continues, with no token
and no outcome, and a re-admitted stop appends no terminal lane record (TDR-0097).
A restarted stalled iteration appends no attempt
record and no terminal lane record. A record with no held session is never
appended, and a pre-session refusal appends none. The composition supplies the
advisory owner facts; a composition that supplies none writes no lane record, so
the shipped production composition always supplies its own process id and start
instant. The kind is append-only and
latest-wins per ref: a differing record for the same ref is a new append, never a
rewrite, and only an identical replay is a noop. The record carries no prompt,
transcript, diff, credential, or provider payload, and at most one owner object
and one session identity.

The record is dispatch-owned. The daemon family never reads or writes
`dispatch.lane`; `daemon.lane`, its state vocabulary, and daemon reconciliation
ownership are unchanged, and daemon reconciliation never adopts or rewrites a
dispatch lane ([Resident Dispatch Daemon](feature-resident-daemon.md)).

Resume resolves the newest recorded lane for the ref that carries a session
identity. A dispatch lane is a candidate in any state, so a recorded `pr-open`
attempt is resumable; a daemon lane is a candidate only in `delivering`,
`detached`, or `preempted`. An unreadable lane source contributes no candidate
rather than fabricating a session from a partial read, so a ref with no readable
candidate resolves the classified "no lane" outcome, and a pre-change state with
no `dispatch.lane` records simply resolves "no lane".

## Lane-worktree record

`dispatch.lane-worktree` (`delivery.dispatch.lane-worktree.v1`, key
`dispatch.lane-worktrees:<ref>`) is the append-only record of the durable
pre-session provisioning fact. The dispatch engine appends it immediately after a
successful `mode: "worktree"` provisioning — a fresh create, a reuse, or an
adoption — and before the first spawn, once per successful provisioning, and the
newest record for a ref is the provisioned lane worktree:

| Field | Meaning |
|---|---|
| `schema` | `delivery.dispatch.lane-worktree.v1`. |
| `ref`, `repository` | The work-item reference and the normalized `host/owner/name` repository identity. |
| `attemptId` | The attempt the engine minted before provisioning, so the record names the same attempt the session will carry; `dispatch.lane` keeps its acquisition-anchored identity. |
| `owner` | The advisory `{ processId, startedAt }` facts of the writing composition; never an exclusion mechanism. |
| `harnessKind` | The harness the lane runs on. |
| `worktreePath` | The lane's linked-worktree path, absolute; the reuse and adoption source when no lane record names a path. |
| `baseRef` | The base branch the worktree was provisioned against, when resolved. |
| `providerProfile` | The provider profile nominated at admission, when one exists. |
| `recordedAt` | The recorded instant. |

The family is append-only and differs from `dispatch.lane` on purpose: the lane
record is acquisition-anchored and requires a session identity, so a fact that
exists before any session cannot be a lane state. Records are immutable values but
the append is append-only (`immutable: false`, one record per successful
provisioning, newest read), mirroring the delivered lane-push and lane-sync
appends, so a second provisioning append is a new record rather than a failed
write. The record carries identifiers, one path, one base ref, one optional
profile, and one instant; no prompt, transcript, diff, credential, or provider
payload is carried, and the guard refuses a relative path, an empty identity, an
unknown harness kind, or a malformed instant. The record is dispatch-owned; it
never replaces `dispatch.lane`, and the lane record's own path still wins whenever
it carries one.

A refused `dispatch.lane-worktree` append never aborts a valid dispatch — the
adoption arm reuses the unrecorded worktree on the next attempt — but it is not
silent: the attempt carries the bounded disclosure `lane-worktree:append-failed`
beside `lane:append-failed` in the reserved evidence block, so the missing
durable fact is observable without changing the run's result.

## Lane-push record

`dispatch.lane-push` (`delivery.dispatch.lane-push.v1`, key
`dispatch.lane-pushes:<ref>`) is the append-only record of the lane's own push. The
prompt-required `push <ref>` command and the engine's `sync --open` publication path
each append it once per act through the delivered lane push use case, under the store
fence, after the act and never before it; the dispatch engine reads the family and
writes it only through that publication path. The record is the push command's contract
([reference page](../../planning/oss-tooling/milestones/m4/commands/push.md)); the
engine's use of it is stated here:

| Field | Meaning |
|---|---|
| `schema`, `ref`, `repository` | `delivery.dispatch.lane-push.v1`, the work-item reference, and the normalized `host/owner/name` repository identity. |
| `branch`, `head` | The change branch the command resolved, and the invocation checkout's `HEAD` at act time — full-hex, read from the checkout, never a value the transport reports. |
| `verdict`, `cause` | `pushed` or `failed`; the closed cause token present exactly when the verdict is `failed`. |
| `attemptId`, `sessionId` | The newest readable `dispatch.lane` record's identities at push time; absent on a manual run outside any dispatch, and a record without an identity never matches an attempt. |
| `recordedAt` | The recorded instant. |

The payload carries identifiers and full-hex SHAs only and is bounded at 512 UTF-8
bytes; no stderr, remote URL, diff, prompt, transcript, credential, or provider
payload enters it, and git's failure text is classified inside the push seam and
discarded. The read is one bounded verified read of the retained window (the newest
5,000 records), filtered to the resolved repository first and then to the newest
record whose `attemptId` equals the attempt being read: an unreadable store, no
record, a record for another attempt, and a record without an identity each
contribute nothing and never fabricate a push.

The cause set is the closed eight-token vocabulary (`protected-ref`,
`non-fast-forward`, `auth-rejected`, `remote-unavailable`, `spawn-failed`,
`timed-out`, `unsafe-branch`, `unclassified`), with `unsafe-branch` guard-only and
the other seven recordable; `protected-ref` is recordable only from a server-side
protection or hook decline, because a resolved convention branch can never equal a
protected name. The seam classifies git's own bounded failure text:
a missing or ambiguous push destination, and a remote path that no longer resolves
to a repository, are `remote-unavailable`; an HTTP 403 or a `Write access … not
granted` rejection is `auth-rejected`, matched before the unavailable row and
never reported as `remote-unavailable` or `unclassified`. The raw failure text
never leaves the seam.

The classification folds that record into the attempt's reserved evidence
references — `lane-push:pushed` on an accepted act, `lane-push:failed` with
`lane-push-cause:<cause>` on a refusal — once per terminal classification, and
`dispatch status <ref>` carries it as the additive `lanePush` fact. Both are
disclosures, not claims: a recorded refusal never turns a truthful `pr-open` into a
failure and never suppresses the delivered failure row, because the engine's own
ensure-push evaluates the branch it resolves independently.

Act first and append second: a fence or append that fails in one bounded attempt —
or a checkout head that could not be read — is disclosed as an answer with no
recorded instant, never as a record claiming a push that did not happen, and the
act is not retried.

At the PR-tail the push answer returns an additive typed `prOutcome` from one
bounded open-request listing for the resolved repository and target, and the
held-landing and engine-owned landing passes run in the same invocation. After
a `pushed` outcome (an already-up-to-date branch included): confirmed absence
returns a `create-or-link` action carrying `repository`, `target`,
`deliveryBranch` and `head` with zero waits and zero check-run polls, and
racing-create reuse links that existing request identity when a concurrent
matching PR appears instead of suggesting a second PR; a branch-matching request
whose `sourceHeadSha` is absent or differs from the pushed head returns `stale`
with its request identity and head; a read-failed, page-saturated (partial),
ambiguous or unresolved-context listing returns `unknown` with its reason;
neither `stale` nor `unknown` suggests a second PR and push never creates a PR.
A matching head produces one bounded `observed` snapshot with status `pending`,
`red`, `green` or `unknown` from a single check-run page read (a read failure
or page saturation is `unknown`, and failing checks carry at most eight names),
with no polling loop, no dispatch delay, no bounded CI wait and no budget wait
within `lane.ci-wait` or `merge.held-landing-budget`. On an observed matching
head the composition invokes the head-specific held-landing evaluator once at
the evaluated head (the pushed `dispatch.lane-push` head confirmed equal to
`sourceHeadSha`) and the engine-owned landing pass once, preserving the elapsed
budget check, the deterministic deduplicated wake appended once in the same
invocation, the engine-owned ready path, and merge-time checks including red
and pending refusals, with no supervisor, daemon, external timer or later
command required. Existing `dispatch.lane-push` records, exits and wait defaults
stay unchanged (`lane.ci-wait` default 1800000 ms, `merge.held-landing-budget`
default 1800 s, `HELD_EVIDENCE_REFRESH_MS` 300000 ms and
`VERIFY_GATES_CI_POLL_MS` 10000 ms).

`pushed` answers also carry the additive `timing` projection derived only from
recorded timestamps: `publicationToPrCreation` measures from the newest
`dispatch.lane-push.recordedAt` at or before `prCreationRecordedAt` (the newest
capsule `phase.transition` pr complete `occurredAt`) to PR creation, absent with
reason `missing-event` when no such publication exists; `ciExecution` measures
from PR creation to terminal CI, the newest `merge.gate-verification.verifiedAt`
at the evaluated head; and `terminalCiToMerge` measures from terminal CI to the
newest `merge.transaction.recordedAt`. Each arm is `measured` or `absent` with a
reason (`missing-event`, `missing-timestamp`, `invalid-timestamp`, `out-of-order`);
a missing future event is absent and never zero and no wall-clock now is
substituted. The additive answer fields keep existing records and wait defaults
unchanged, the human renderer stays within its 16-line and 2 KiB bounds, and the
privacy boundary carries refs, SHAs, check names and numbers only — no tokens
or raw logs.

## Sync record

`dispatch.lane-sync` (`delivery.dispatch.lane-sync.v1`, key
`dispatch.lane-syncs:<ref>`) is the append-only record of one sync invocation. The
prompt-required `sync <ref>` command writes it once per default-form invocation
that performed an act — fetched the base, or failed to resolve one — and produced
a record outcome, including `up-to-date`; the answer-only
`sync-budget-exhausted` refusal merges nothing and appends no record. The
prompt-required `sync --open` command runs the engine re-sync mode and writes one
record per ref it syncs through the same family, carrying the additive optional
`trigger: "open-sync"` member and no `iteration`; the lane-owned `sync <ref>`
path keeps its delivered records without `trigger` and with `iteration: 1` on a
completed merge. The dispatch engine reads the family and writes it never. The command's grammar, refusals, and
answer contract are published on its [reference page](../../planning/oss-tooling/milestones/m4/commands/sync.md);
the engine's use of it is stated here:

| Field | Meaning |
|---|---|
| `schema`, `ref`, `repository` | `delivery.dispatch.lane-sync.v1`, the work-item reference, and the normalized `host/owner/name` repository identity. |
| `branch`, `baseRef` | The change branch and the base branch; `baseRef` is present exactly when a base resolved. |
| `baseHead` | The full-hex base head the one bounded fetch recorded; absent exactly on a `failed` record. |
| `headBefore`, `headAfter` | The lane head before the act, and after a merge; `headBefore` is present exactly when the lane's HEAD could be read before the act (absent, never an empty string or a fabricated SHA, when it could not), and `headAfter` is present exactly when the outcome is `synced`. |
| `outcome` | `up-to-date`, `synced`, `conflicted`, or `failed`. |
| `paths`, `pathsTotal` | The conflicted paths, present exactly when the outcome is `conflicted`, sorted and truncated to the largest whole-path prefix that fits the 1024-byte record and to at most the delivered `MERGE_MAX_CONFLICT_PATHS` bound of 8 entries, so no partial path is ever carried; `pathsTotal` is the additive integer total of conflicted paths detected before truncation, present exactly when the outcome is `conflicted`, so a wide conflict keeps its total beside the cut prefix. The merge is aborted. |
| `resolved`, `resolvedTotal` | Additive fields present exactly when the outcome is `synced` and a front-matter conflict was resolved by rule, absent on a clean synced merge and on every other outcome. `resolved` lists `{path, lines}` entries sorted by unique path, each `lines` a non-empty subset of `last_updated` and `related_changes` in that order, truncated to the largest whole-entry prefix that fits the 1024-byte record; `resolvedTotal` is the additive integer total of resolved documents detected before truncation. The zero-fit form is `resolved: []` with `resolvedTotal >= 1`. `--check` echoes both fields from the newest record. |
| `cause` | One closed cause token, present exactly when the outcome is `failed`. |
| `iteration` | `1`, present exactly when the lane-owned invocation that wrote the record completed a merge; an engine open-sync record omits it. |
| `trigger` | The additive optional open-sync marker `"open-sync"`, present exactly on an engine open-sync record and never together with `iteration`; a lane-owned record carries no `trigger`. |
| `attemptId`, `sessionId` | The newest readable `dispatch.lane` record's identities; present exactly when a lane record was readable. |
| `recordedAt` | The recorded instant. |

### Front-matter conflict resolution

The append-only sync merge invokes git with fixed-argv
`-c rerere.enabled=false -c merge.conflictStyle=merge merge --no-ff --no-edit <baseHead>`,
so local `rerere` cache and `diff3` conflict style cannot alter the markers. When
the merge conflicts, each conflicted file is read once through a bounded read
(at most 1048576 bytes, matching `PLAN_MAX_DOCUMENT_BYTES`) and decoded as strict
UTF-8; a missing, unreadable, over-cap, or non-UTF-8 file (one whose UTF-8
decode/re-encode does not reproduce the read bytes) fails resolution. Every
standard two-sided merge-style conflict hunk (`<<<<<<<` / `=======` / `>>>>>>>`)
in every conflicted file is parsed line-wise as git emits it: both sides carry
equal line counts and at least one line, paired by index. Identical pair lines
(including identical intervening context lines inside a folded multi-line hunk,
such as `owners`/`summary`/`links`) are preserved verbatim; every differing pair
must be a recognized document front-matter line with the same key `last_updated`
(both values a strict valid `YYYY-MM-DD` calendar date, resolved to the later
date; an identical date edit produces no differing pair) or `related_changes`
(both values a single-line inline flow list whose entries match the work item
key grammar `^[A-Z][A-Z0-9]*-[0-9]+$`, resolved to the deduplicated union
preserving the lane (ours) list order first and then base-only (theirs) entries
in base order, serialized as a double-quoted inline flow sequence joined by
`, `), with leading indentation preserved. Single-line, adjacent-key multi-line
and folded multi-line hunks all resolve this way, with at most one differing
pair per key per file and at least one recognized differing pair per conflicted
file. Only each differing pair's line is replaced inside its hunk; identical
pair lines and every byte outside replaced lines (BOM, CRLF/LF line endings,
trailing newline) stay identical, except that a resolvable hunk at EOF whose
source lacked a trailing newline is written ending with one newline (a
documented normalization). The resolved files are staged with
`git add -- <paths>` and the two-parent merge commit is completed with fixed-argv
`git -c commit.cleanup=strip commit --no-edit`, keeping the lane head first and
the base head second and stripping git's `# Conflicts:` and `#\t<path>` comment
lines so the merge commit message carries only git's generated merge subject. A
resolved merge completes as the existing `synced` outcome with `iteration: 1`,
`headAfter`, `consumed: true`, and the additive `resolved`/`resolvedTotal`
fields; the human answer renders `resolved=<path>:<line>+<line>;...` only when
`resolved` is non-empty and `resolvedTotal=<n>` whenever present (including the
zero-fit form), within the unchanged 16-line and 2048-byte bounds.

The parser fault set fails closed as `conflicted` with the merge aborted and the
head and tree untouched, with no `resolved` or `resolvedTotal` fields, and a
`conflicted` outcome never records a resolution: a markerless or modify/delete
path or a file with zero recognized differing pairs; a marker-like line outside
a hunk; a missing or unterminated start, separator, or end marker; a `diff3`
`|||||||` section; a surplus marker line inside a hunk side; unequal hunk side
line counts or an empty side; any differing pair that is not a recognized
front-matter line, has different keys, or carries a malformed date or list
value; a repeated differing pair for the same key in one file (a second hunk or
pair); a multiline list or non-key differing line; a missing, unreadable,
over-1048576-byte, or non-UTF-8 conflicted file. Every other conflict — any
conflict on another line of the same document, in another conflicted file, a
markerless or modify/delete path, a `diff3` `|||||||` section or another
unrecognised marker shape, an unreadable or over-1048576-byte conflicted file, a
multiline list, or a malformed date or non-work-item `related_changes` entry —
fails resolution and stays `conflicted` with `paths`/`pathsTotal`, the merge
aborted, and the head and tree untouched, with no `resolved` or `resolvedTotal`
fields. A failure writing a resolved file, a non-zero `git add -- <paths>`, or a
non-zero `git -c commit.cleanup=strip commit --no-edit` after staging runs
`git merge --abort` once and reports the existing `failed` arm with code
`merge-failed` (never `conflicted`), restoring head and clean tree on the abort
path. The record outcome vocabulary, command grammar, exit projection, and
`MERGE_GIT_OPERATIONS` union stay unchanged; the conflict-path staging, commit,
and abort belong to the existing declared `append-only-merge` member, fixed-argv
with no shell and no network.

The payload carries identifiers, refs, and full-hex SHAs only and is bounded at
1024 UTF-8 bytes, a bound that keeps production-length `attemptId`/`sessionId`
values when a lane record is readable; no stderr, remote URL, diff, prompt,
transcript, credential, or provider payload enters it, and git's failure text is
classified inside the fetch and merge seams and discarded. A record-append failure
follows one declared split: a `synced` outcome and both `up-to-date` answers (the
command's and the merge port's) fail closed with the delivered
`state.write.failed` identity at exit `2`, while a `conflicted` or `failed` outcome
keeps its own data-bearing answer at exit `1` with `recorded: false`, so the
conflicted paths or the failure `cause` stay visible. The read is one bounded
verified read of the retained window, prefix-scoped to the ref; an unreadable family fails closed with
the delivered `state.*` identity and is never read as "no consumption".

Consumption and current state are distinct. The lane's **current sync state** is
the newest record (latest-wins per work item). Its **consumption** is decided by
any record in the family that carries `iteration`, so a later `up-to-date` record
never hides an earlier consumed iteration; the same one family read yields both.
The `sync` answer carries a `behind` boolean when computable and a `consumed`
boolean on every form — `true` exactly when any record in the family carries
`iteration`, distinct from `iteration`, which is present only when the invocation
itself completed a merge. `--check` reports the newest record's outcome plus
`behind` and invents no outcome.

The prompt-required `sync --open` command is the one typed post-landing re-sync.
It takes no positional reference and no `--check` (a ref with `--open`, `--open`
with `--check`, or a non-boolean `--open` value is refused `input.value.rejected`
before any runtime call), selects the active dispatch lanes with a recorded
worktree path and the open delivery requests whose source refs map through the
declared branch convention, dedupes and sorts candidates by ref, caps the
processed set at `OPEN_SYNC_MAX_CANDIDATES` (the delivered
`STATUS_SOURCE_ITEM_LIMIT`, 100), and reports `saturated` and `truncated`. A
candidate with no recorded lane worktree is `skipped` with reason
`no-lane-worktree` and is never synced in the main checkout. Each remaining ref
performs at most one bounded fetch, one behind test and one append-only merge per
invocation in its own lane worktree under the separate engine re-sync budget,
regardless of the lane-owned `consumed` flag; every record it appends carries
`trigger: "open-sync"` and omits `iteration`, so lane-owned consumption, the
`consumed` answer member and `queue.sync-budget-exhausted` admission read only
records carrying `iteration`, and repeated landings re-sync the same open lane
without spending or restoring its lane-owned iteration. The lane-owned
one-completed-merge lifetime bound is unchanged; the engine budget calls
TDR-0080's second-sync-merge revisit trigger and re-decides the interim spend
bound as two budgets. Each candidate lane's
branch declaration, change folder, plan/contract lookup and gate-run capsule
resolve from its recorded lane worktree rather than the invoking checkout,
including an unlanded lane absent from the invoking checkout. A `synced` entry is
verified at the full tier (`runGateRun` with green gate reuse), and only a
verified synced head is published by calling the delivered lane push use case
bound to the lane worktree, which pushes fast-forward and appends one
`delivery.dispatch.lane-push.v1` record after the act; publication is `pushed`
only when the pushed head equals the verified head, `failed` with the delivered
cause on refusal, and `none` for a non-synced entry. Per-ref refusals isolate;
the answer carries per-entry `sync`, `verification` and `publication` facts plus
summary, and exits `0` only when every entry is `synced`, `up-to-date` or
`skipped` with verification passed and publication `pushed` for a synced entry or
`none` otherwise, and exits `1` data-bearing when any entry is failed,
conflicted, `sync-budget-exhausted`, skipped-refused, verification-failed or
publication-failed.

The classification folds the record into the attempt's reserved evidence
references — `sync:<outcome>` over the record outcomes `up-to-date`, `synced`,
`conflicted`, and `failed`, plus `sync-cause:<cause>` on a `failed` record — once
per terminal classification. The answer-only `sync-budget-exhausted` refusal is
never folded, because no record exists for it. The evidence is a disclosure, not a
claim: it neither changes the result token nor suppresses a delivered failure row.

The sync tail's order is the `pr_creation` sequence: `sync <ref>`, then — when the
answer's `consumed` is `true` and no pull request exists — the post-sync
commit-range gate over the corrected range, the synced-head push, and one CI-only
head read on the pushed head, and only then the pull request. A conflict, an unmet
merge precondition, a `FAIL` or unresolved `ERROR` gate, a refused push, and a red,
pending, or unknown CI each stop the tail with no pull request; the lane is never
reported as a mergeable pull request. The one bounded fetch uses
`fetch --no-tags --refmap= <remote> <base>` so only `FETCH_HEAD` is written; the
merge is append-only and refuses before mutating unless `HEAD` is attached on the
change branch, the tree is clean (no tracked or staged modification and no merge or
rebase in progress; untracked files are permitted), and no merge is in progress
([Quality Gates and PR](feature-quality-gates-and-pr.md), [Delivery Lifecycle](feature-delivery-lifecycle.md)).
An open-sync record carries no `iteration`, so a lane the engine re-synced answers
`up-to-date` with `consumed: false` and the tail legitimately takes its no-work
arm — no post-sync gate, no synced-head push, no CI read — because the engine
already verified and published the head; a lane-owned merge records `iteration: 1`,
answers `consumed: true` and keeps the delivered three-act tail.

## Seat-binding verification record

`dispatch.seat-binding` (payload schema `delivery.dispatch.seat-binding.v1`,
store-scoped key `dispatch.seat-binding:<ref>`) is the append-only record of one
verification pass: the model the harness recorded for each session group compared
against the binding of the seat that the recorded agent resolves to. It is a
state-layer record kind and **not** an event-taxonomy topic or kind
([State Layer](feature-state-layer.md#scheduling-engine-record-kinds),
[Event Taxonomy](feature-event-taxonomy.md)).

| Field | Meaning |
|---|---|
| `ref`, `repository`, `attemptId`, `providerProfile` | The lane, the normalized repository identity, the attempt, and the nomination the pass compared against. |
| `verifiedAt` | The pass instant. |
| `basis` | `recorded`. A written record always carries the recorded set. |
| `entryCount`, `entries[]` | The recorded groups, one entry per `(session, agent, recorded model)`: `sessionId`, `agent`, `seat` or `null`, `bindingModel` or `null`, `recordedModel` or `null`, `verdict` over the closed `matched`/`diverged`/`unobserved`/`unbound`, and `reason` (`no-model-identity`) only for `unobserved`. Ordered by the roster order of the recorded agent, then by session identity and then by recorded model, each ascending byte order. |
| `counts` | The whole pass's per-verdict counts: the four figures sum to `entryCount`, and each is at least the kept entries' own tally, so an entry the bound cut stays visible in the record. |
| `truncation` | The counted disclosure `{cap, omitted}` of the entries the payload does not carry, present when either bound binds — the 64-entry bound or the payload's 16 KiB byte bound, whichever binds first — so the measured byte-bound pass keeps 24 of 64 entries with `omitted` 40. |
| `sessionCap` | The counted per-session group-cap disclosure `{cap, kept, omitted}`, present only when at least one session's group set was capped. It is three integers and adds no array member, so it cannot grow with the lane's session count, and it is independent of `truncation`: one record can carry both. |
| `walkTruncation` | The counted walk-bound disclosure `{bound, read, omitted}`, present only when the identity-only walk reached its declared `SEAT_BINDING_WALK_SESSION_BOUND` of 1024 sessions with nodes unread, and absent when the walk classified the whole tree. It is three integers and adds no array member, so it cannot grow with the lane's tree; `omitted` is counted exactly by an id-only continuation that reads no message row. |

**Verdicts and the fold.** `matched` means the recorded model equals the binding's;
`diverged` means both are present and unequal; `unobserved` means the group states
no model identity, with the closed reason `no-model-identity`; `unbound` means the
recorded agent has no binding entry. The fold over the family for a ref yields
exactly one verdict per `(attempt, session, agent)` **divergence identity**, which
is coarser than the group on purpose: a session that keeps one agent and switches
model holds two entries under one identity, both listed and both named by the
per-seat rollup's distinct recorded models, while the fold counts the identity
**once**. An identity's verdict is total: `diverged` when any of its groups is;
`unbound` when its recorded agent has no binding entry; otherwise `unobserved`
when any group is; otherwise `matched`.

**Write moments and append-on-change.** The recorded pass runs at the lane's own
write moments — at a session acquisition that follows an earlier one (a restart,
and a resume after a standing park, when the store already holds groups for the
ref) and at the terminal classification — one bounded read-only store read and one
pass per qualifying moment, at most one record per pass. A pass whose
append-on-change key — the kept entry set plus `entryCount` and `counts` — equals
the newest record for the attempt appends nothing, so two passes that share the
kept prefix but differ beyond the entry bound are unequal; a pass that adds a new
or changed entry identity appends one record. The residual is stated: two passes
that differ only beyond the 1,024-session walk bound compare equal, because
neither read the region their difference lies in. The lane's pass and record
totals are therefore a function of `lane.restart-budget` and the lane's observed
resumes plus the terminal classification, never a constant, and append-on-change
keeps the record count at or below the pass count. A read that fails appends
nothing and keeps the store's classified `state.*` identity; a wrong kind, a
malformed payload, or a count mismatch is `state.store.torn`, never a zeroed
verification.

**Bounds and secrecy.** At most 64 entries with the counted truncation, each agent,
seat, model and variable string at most 200 bytes, the payload at most 16 KiB, and
at most 1,024 sessions per identity-only walk with the counted `walkTruncation`
past that bound. The walk bounds the classification, not the count: a read that
reaches the bound still traverses the remainder id-only to count `omitted`, so the
count is not free, and it undercounts when more than 1,024 children hang under a
single parent, because the continuation is per root's breadth-first frontier. The
payload carries no prompt, transcript, message body, tool output, credential, and
no account figure. Appends use the store's single-writer fence with a post-append
verified re-read, as every other additive kind does.

## Operator surface

Four read-only queries answer per-reference operator questions over the durable lane
record, the additive record families behind the lane facts (the lane peak park record
(`peak-window`, `quota-exhausted`, `balance-below-floor`), the `dispatch.lane-push` record, and the `dispatch.lane-sync` record folded
by these queries, and the `dispatch.seat-binding` record read by the `lanes`
projection and by the verification's own append-on-change rule), and two
reference-scoped read sources; one mutating command family,
`dispatch stop <ref>` and its product-wide `dispatch stop --all` form, requests a lane's bounded-grace stop
or pauses every live lane of the product. Each answer carries
exactly one
`query` discriminator (`status`, `log`, `is-delivering`, `last-message`, and
`stop` for the command) and is
available as human key=value output — except `log`, whose human form is the raw
tail — and as the standard machine envelope through the global `--json`. A
malformed or missing reference, an unexpected extra positional, an invalid
`--tail` value, an unknown `stop` cause, an `--until` on `owner-hold`, a missing
required `stop` end, and `--all` combined with a `<ref>` are `input.value.rejected`,
decided before any runtime call; an
undeclared flag is `fallback.invocation`; a query surface the composition does not
supply refuses `input.value.rejected` rather than answering an empty success.

### Lane view

`status` and both `is-delivering` forms perform one bounded retained-window read of
`dispatch.lane` (the newest 5,000 records) and derive their answer from it:

1. **Filter to the resolved repository first.** The lane key carries no repository
   component, so the records are filtered on their own `repository` field before
   any fold. Folding first would let a newer record for the same reference under a
   foreign repository win and turn a local answer into `absent` or carry foreign
   facts into it.
2. **Fold to the newest record per reference.** The last matching record in ledger
   order is the lane. Daemon lanes contribute nothing; the surface is
   dispatch-lane-only.
3. **Join the advisory probe verdict.** The owner facts `{processId, startedAt}`
   are observed through an injected process-table read that returns `live`, `dead`,
   or `unknown`. A process id is `live` only when it exists, is not a zombie, and
   its observed start instant is within the declared 5,000 ms tolerance of the
   recorded instant — the shell's PID-reuse guard — so a reused process id is not
   reported live. An unreadable table is `unknown`. The probe is advisory: no
   admission, exclusion, or resumability decision reads it, and the queue lease
   remains the exclusion mechanism.

`status` answers `ref`, `repository`, `delivering`, `stale`, `marker`, `probe`,
`pid`, `sessionId`, and either the lane facts (`attemptId`, `harness`,
`iterationOrdinal`, `restartsConsumed`, `ownerStartedAt`, `lastToken`,
`lastOutcome`, `recordedAt`) or a null lane. It carries one additive optional
`worktreePath` — the lane record's own path — present exactly when the lane runs
in its worktree, so a lane whose record carries no worktree path answers
byte-identically to a status payload without the member. It carries one additive
optional `park` fact for an open lane park (`peak-window`, `quota-exhausted`,
`balance-below-floor`, `owner-hold` or `maintenance`) of the addressed lane — the
cause, the park end (the declared end for `peak-window` and `maintenance`, the
reset for `quota-exhausted`; the classified no-expiry wait for `balance-below-floor`
and `owner-hold`), the recorded stop instant, and the preservation classification,
carried verbatim from the park record — absent when no park stands, read through at
most one additional bounded park-record read. The park fact carries no refusal and
projects no `recoveryRefusal` member: on a dispatch-owned episode the only refusal on
the not-preserved path is budget exhaustion, recorded as the delivered terminal
exhaustion record and raised as the delivered typed question, so neither the park record
nor the park fact carries a refusal. It carries additive optional `switched` facts with the lane's current effective
seats (seat, provider, model, profile, substituted, bound provider) derived from
open `seatSwitches` entries on the newest lane record, absent when no switch is
open and byte-identical on pre-change records. It carries a second additive optional fact,
`lanePush`, for the lane's own push: the verdict, the branch, the head, the
recorded instant, and the cause when the verdict is `failed`, carried verbatim
from the newest `dispatch.lane-push` record whose attempt identity equals the
addressed lane's attempt identity, read through at most one additional bounded
lane-push-record read. The fact states a recorded snapshot — the lane's last push
was accepted for head H at instant T, or refused with cause C — never a live
remote-equality claim, and it reads no branch and no remote. Absence is one answer
covering three states the fact does not distinguish: the push never ran, a
pre-act resolution refusal appended no record, and a record that did not land
([reference page](../../planning/oss-tooling/milestones/m4/commands/push.md)).
It carries a third additive optional fact, `behind`, computed within the delivered
lane read plus the park and lane-push reads: at most one bounded lane-sync family
read per answer, taken only when at least one listed lane has a worktree path (none
when no listed lane has one), and at most two bounded read-only local git
invocations per lane — the ancestry read, plus the base-ref head resolution only
when no sync record stands. The comparison base is the base head the lane's newest
sync record fetched, and otherwise the local head of the lane record's `baseRef`;
with neither recordable the fact is absent rather than guessed. The read performs
zero network calls, takes no fence, appends and deletes nothing. `true` means the
lane's branch does not contain that base head; the fact is advisory and carries no
merge authority (the merge-time backstop is `merge.sync-required`). Every
delivered member and line stays byte-identical when the fact is absent, and a
pre-change store whose lanes carry no worktree path pays the delivered three reads
plus at most one.
It carries one further additive optional fact, `gateStop`, present from the newest lane record when both stop fields stand: `{cause, parkReason, eligibleAt?, readmissionCount}`, carrying the typed stop cause, stop reason, optional eligible-at condition and lane-scoped readmission count; it is absent on a pre-change record and on a lane with no stop fact, and a waiting lane still reads `active` and is distinguished by this fact (TDR-0097, DEC-01).

It carries the additive `seats` member and the additive `seatVerification` member,
which are the lane's seats and the live comparison. `seats` is the binding set the
lane record carries (or the set resolved at read time for a pre-change lane, with
the basis disclosed), one entry per roster agent in roster order, bounded at 32
entries with a counted truncation. `seatVerification` is the same comparison the
recorded pass makes, computed at read time and appended nowhere:
`{basis, verifiedAt?, counts, entries[], truncation?, walkTruncation?}`, with the
entries bounded at 64 and reusing the verification record's bound, `counts` the
record's whole-pass tally rather than the kept entries' own, and `walkTruncation`
(`bound`, `read`, `omitted`) present when the identity-only walk reached its
declared 1,024-session bound. `basis` is `recorded` when the
lane record carries its binding set; it is `resolved-at-read` when a pre-change
lane carries only its nomination and the set is resolved from the current
configuration — disclosed, non-authoritative, and never written back. A lane that
carries neither a recorded set nor a recorded nomination answers no seat member at
all, never an empty list and never a zero-count match. The seat read costs at most
one bounded identity-only store projection read for the lane's session, and an
unreadable store answers the seats alone rather than refusing the query. No member
carries an account figure.
It carries one further additive optional fact, `sessionActivity`, which is the
discriminator between a lane still working without its wrapper and one that has
stopped: `{state, lastActivityAt}`, with `state` one of `working`, `idle`, or
`unknown`. `working` is a run in flight on the recorded session row — a published
run start and an end absent or older than it — and `lastActivityAt` is then that
start instant; `idle` is a readable row with no run in flight, and
`lastActivityAt` is then the published end; `unknown` is an absent
`session-introspection` declaration, an unreadable store, an unknown session, or a
row without the run-lifecycle columns, and `lastActivityAt` is then `null`, as it
is when no run has started. The fact is absent for an absent reference. It is not
the owner probe, which reads the writing composition's process facts, so a lane
whose session keeps working after its wrapper returned reads `working` rather than
`stale`. It costs at most one additional bounded read of the delivered
`session-introspection` family, taken only when the addressed lane carries a
session identity and the harness declares the capability, with zero network calls,
zero process starts, no fence, no append, and no deletion; `unknown` is a present
fact that adds only its two human lines, and an absent fact leaves every delivered
member and line byte-identical.
It carries the additive `versionWindow` and `versionWindowOrigin` facts, carried
from the lane record: the effective supported minors in order and the origin the
admission resolved — `shipped` for the shipped default, `configured` for a
declared `harness.versionWindow`. Additive and optional: absent on a pre-change
lane record and on a lane whose harness facts were not resolved, never
fabricated, and validated when present, so an answer over a record without them
is byte-identical to the delivered payload.
The human form renders `worktreePath=<path>` as the last line only when the record
carries it, the park members only when the park fact is present, the
`lanePush` members only when the push fact is present, `behind=<true|false>` only
when the sync fact is present, one `seat` line per seat only when the seat member
is present, the `seatVerification*` lines only when the verification is
present, the two `sessionActivity` lines (`sessionActivity=<state>`,
`sessionActivityAt=<instant|none>`) only when the fact is present, and the
`versionWindow=<comma-joined minors>` and `versionWindowOrigin=<origin>` lines
only when the window fact is present. The
derived values follow four rules:

| Fact | Derivation |
|---|---|
| `marker` | Mirrors the durable record's state: `active` for an active record, `terminal` for a terminal record, `absent` when the reference has no lane in this repository. No marker file is read, written, or invented. |
| `probe` | `live`, `dead`, or `unknown` for a present lane; `not-applicable` for an absent reference. |
| `delivering` | True exactly when the newest record is `active` and the probe has not confirmed the owner gone. A terminal record is never delivering. |
| `stale` | True exactly when the newest record is `active` and the probe is `dead`. An `unknown` probe never asserts staleness: the durable state stands and the reader sees `probe=unknown`. A terminal record is never stale. |

A reference with no lane is a successful answer at exit `0`, not a failure. The
read never rewrites, clears, or repairs the lane: a stale-but-recorded lane is
still the resumable artifact, and the shell's PID-file self-healing is a
shell-file concern that does not transfer to a durable record. An unreadable lane
store keeps the store's own typed `state.*` identity with that row's projection;
the query never fabricates `absent` or `false`.

The derivation is unchanged for a parked lane, and the park fact explains the
pause rather than redefining the verdict: a healthy parked lane whose invocation is
alive answers `stale: false` and `delivering: true` (an `unknown` probe asserts no
staleness, so it answers the same), and only an orphaned park answers
`stale: true` with `delivering: false`, which is the truthful signal that nothing
will resume it; the park fact carries the recorded end in every case.

`is-delivering` keeps the shell's two admissible forms. The per-ref form answers
whether that reference's newest lane is active and not stale, with `ref` set and no
`refs` list. The ref-less form answers whether any reference in the resolved
repository has such a lane, lists up to 20 of them in deterministic reference
order, and adds one truncation fact (`bound`, `omitted`) when more exist. Both forms
exit `0` for "in progress" and `1` for "not in progress"; the machine answer carries
the boolean in `data` with no `error` object, so a JSON consumer never infers the
answer from the exit digit. An active lane whose owner is confirmed gone does not
make either form true.

### Operator stop

`dispatch stop <ref> --cause <cause> [--until <iso>]` sends a running lane the same bounded-grace stop request the watcher sends, for the closed cause set `peak-window | owner-hold | maintenance` ([Provider Peak Pausing](feature-peak-pausing.md), [TDR-0077](../../decisions/TDR-0077-dispatch-owned-window-watch.md)); `dispatch stop --all --cause <cause> [--until <iso>]` drives every live lane of the product through the same stop-composition engine.

The shipped production composition mounts `dispatch stop` on the same `dispatch` runtime as the four read-only operator queries. One stop-composition factory composes that runtime's `stop` member and the inner run composition's `stop` member, so the composed surface reaches the stop engine instead of answering a missing-surface refusal. The automatic in-lane peak watch composes its own stop closure inside the run path, separate from that factory and unchanged, so the operator stop is a second caller of the same engine, not a re-plumbing of the watch.

- **Grammar.** The cause is one of the closed three-cause set `peak-window | owner-hold | maintenance`. `peak-window` and `maintenance` require an end that must lie after the request instant, accepted in exactly two forms — the canonical ISO instant form (`2026-11-12T12:00:00Z`) and the exact millisecond form (`2026-11-12T12:00:00.000Z`); a missing end carries the delivered `until-required` reason. `owner-hold` carries no end and refuses `--until` with the typed `until-unsupported` reason. An unknown cause, a missing required end, a past end, or a non-canonical end is `input.value.rejected` at the grammar boundary before any lane read and writes nothing; `--all` combined with a `<ref>` is refused at the same boundary, and `--all` without a composed product-wide stop refuses `stop-all-unwired`. The command remains available whether or not automatic pausing is enabled.
- **Repository resolution.** The request resolves the repository from the ref's own durable fact, through the identity `dispatch status` reports: the checkout identity produced by the composition's identity resolver with persistence disabled, returned only when the ref names a durable fact of that identity — a lane record for the ref under the resolved identity, or a queued entry for the ref. A ref naming neither keeps the delivered `input.value.rejected` refusal whose summary is `the repository identity is unresolvable`, before any until, lane, or park read, and that refusal is never `queue.precondition.unmet` and never the taxonomy's generic summary. A queued ref with no lane record resolves through its entry and answers the delivered absent-lane refusal. The queue entry's scheduler key is never passed as the identity, and the checkout identity is never returned for a ref that names neither fact.
- **Harness configuration.** The stop resolves the typed harness settings per invocation. A rejected resolution is the stop's own `input.value.rejected` refusal whose summary is `harness configuration rejected (<code>)`, naming the resolution code, and nothing is written — no lane, park, queue, or episode record, and no signal.
- **Running predicate.** The request resolves the newest lane record for the work item in the resolved repository. A lane is running only when that record is `active`, carries a session identity, and has **no open park of any cause** standing for the ref — the delivered duplicate invariant counts every cause. A terminal record, an absent record, an active record with no session identity, an already-parked record, and a terminate that cannot be confirmed are all not running: the delivered `queue.precondition.unmet` refusal, its bounded summary naming the work item and the observed lane state, and nothing written — no park record, no episode event, no attempt, lane, or queue record, and no signal.
- **The one stop path.** The command sends no signal of its own. It resolves the session identity and the tree root from the durable lane record — the recorded worktree path when the record carries one, otherwise the resolved repository's main checkout — and issues exactly one call through the delivered terminate seam with `graceMs` equal to the smallest of the profile's declared grace default, `coordinator.kill-grace`, and the time to the declared end (the declared end is absent on `owner-hold`, which has no end), TERM before KILL, KILL only over a still-listed target. An unknown session's idempotence stays the terminate operation's own contract; it is not a licence to record an episode.
- **What it writes.** Only after a confirmed terminate it appends the complete watcher-shaped park record under the requested cause — the stored nomination, the recorded stop instant, the episode id, the grace deadline where the cause carries an end, the preservation classification, and the declared end where the cause carries one — so the delivered projections emit the episode frames by cause: `peak-window` and `maintenance` park on the expiry-carrying `provider-window` condition with `until` at the declared end, while `owner-hold` parks on the no-expiry `preemption` condition with no `until` and no `windowEnd`. It answers one human line naming the work item, the cause, the park end where one stands, and the episode id, and machine data carrying those plus the preservation classification at exit `0`. After the confirmed park of a lane-episode cause the shared pause-frame producer appends one `delivery.paused` frame to the parked ref's own capsule `events.jsonl` (envelope `delivery.capsule.event.v6`, writer `dispatch`, required `cause`, `startedAt`, `episodeId`, optional `until`); the append is non-gating, disclosing beside the unchanged stop outcome — the additive `capsule` disclosure member on the stop data (`appended`, `eventKey`, `code?`, `retryable?`, `detail?`) and the human suffix `capsuleAppend=failed code=<code>` only when the append failed, including the classified `capsule.folder-absent` absence when the ref has no change folder — and nothing is appended for `liveness-stall` or a queue-entry condition park.
- **Product-wide `--all`.** `dispatch stop --all --cause <cause> [--until <iso>]` enumerates the product's live lanes (the newest active lane record carrying a session identity under the checkout identity), decides every lane before any signal, and drives each parkable lane through the same stop engine with one shared decision instant: every lane validates the declared `--until` against that decision instant, while each lane's park record stamps `stoppedAt`, `evaluatedAt` and `graceDeadline` from the instant immediately before that lane's own stop. A lane holding a live change lock is left running and reported `commit-in-flight`; a lane on a harness that declares no terminate capability, or whose stop returns an unconfirmed terminate, is left running and reported `harness-cannot-preserve`; other refusals are reported `refused` with the delivered detail. The report prints exactly one line per live lane — `ref=<ref> parked cause=<cause> episode=<id> [until=<iso>]`, `ref=<ref> left running commit-in-flight`, `ref=<ref> left running harness-cannot-preserve`, or `ref=<ref> refused <detail>` — and signals nothing the report says is running: per-lane decisions are recorded before any signal, so the report and the acts cannot disagree. A lane's failed pause-frame append discloses additively on that lane's report entry as the `capsule` disclosure member with the human suffix `capsuleAppend=failed code=<code>` only when the append failed; every other line renders unchanged. The machine answer carries `query: "stop"`, `all: true`, `cause`, optional `until`, and one report entry per live lane with an outcome from the closed set `parked | commit-in-flight | harness-cannot-preserve | refused` and its optional `capsule` disclosure.
- **The hand-off.** The park record and the durable lane record are the channel to the owning invocation: it withholds classification for at least the applied grace plus one observation cadence after its collection resolves, re-reads the park record, and enters that episode's wait-and-resume path when its ref's open park is there. That withhold steps at the renewal cadence `min(lane.liveness-interval, queue.lease-ttl / 2)` and renews before each step, so a session end cannot let the lease reach its TTL; a lease lost inside the withhold returns the classified `dispatch.state-unverified` result before any derivation and appends no terminal lane record. A request that races a session end resolves exactly one classified outcome: the confirmed episode, or the not-running refusal — never both frames and never a partial episode.

### Per-ref harness-stdout artifact family

During a dispatch of a **streaming** adapter, the engine writes the harness's own
stdout for the reference into `dispatch-logs.<workspace>/<REF>/`:

- One directory per work-item reference, holding one append-only file per **stream**
  the reference opens. A stream is a spawn, a resume, or a deliver. Each sink is
  bound when its stream starts and before that stream's first yielded value, so the
  line on which the handle settles and everything before it are captured, and a
  restarted iteration's output lands in its own file.
- A **one-shot** adapter (Claude Code) yields no `stream.lines`, so it opens no
  stream, gets no sink, and produces no artifact directory.
- Every file is `0600`, receives only `O_APPEND` appends, is never modified after
  it is written, and needs no lock or coordination file because no two streams share
  a write target.
- **One writer rule:** every yielded value is written followed by exactly one LF,
  including the stream's final remnant. Nothing is appended verbatim, so the
  concatenation of one stream's files in name order reproduces that stream's value
  stream exactly, every value followed by one LF.
- **One tear rule:** an unterminated tail in a file is a torn write — bytes left by
  a process killed mid-write — and the reader drops it; it is never returned as
  content.
- **Per-file cap by segmentation.** A file is at most 1,048,576 bytes: the writer
  starts the stream's next segment rather than modifying bytes already written. A
  value whose bytes and LF fit in the current file is appended in one write; a
  shorter value that does not fit starts the next file whole; and a value longer
  than the cap is split at the cap and continued in the next file, so the single
  stated exception to the writer rule is that such a file ends mid-value. No value
  is dropped for being large.
- **Newest-two retention.** After a new file exists, the writer keeps the newest two
  file names in lexical order and removes older ones best-effort. Retention is the
  only deletion path in the family; a failed removal may leave more than two until
  the next append.
- **Family bound.** Two retained files of at most 1,048,576 bytes bound one
  reference's family at 2,097,152 bytes.
- **Lexical order is creation order.** File names derive from data the writer
  already holds — the stream's recorded time, the attempt identity, the iteration
  ordinal, the stream kind (`spawn`, `resume`, `deliver`), and the zero-padded
  segment ordinal — so a plain lexical sort equals creation order across restarts
  and concurrent streams, and no shared counter exists.
- **Non-gating.** A sink fault never changes the delivery token, exit, outcome,
  attempt record, lane record, or evidence, and adds no evidence identifier. An
  absent sink keeps the delivered stream behaviour exactly. The append runs on the
  delivered line iteration, so it can add latency to the drain; the claim is
  non-gating, not non-blocking.

The directory lives beside the ledger, outside the state store's record set; its
layout, mode, and retention are recorded in
[the state layer](feature-state-layer.md).

### The `log` read

The query lists only the addressed reference's own directory — the only listing it
performs — and reads only files inside it. It never lists, globs, or reads across
references and never touches another reference's directory. It stitches the
retained files in name order into one byte stream, drops an unterminated tail, and
splits on LF **after** the stitch, so a value continued across a segment boundary is
reconstructed rather than read as two fragments. It returns the newest requested
lines oldest-to-newest.

- **Tail range.** `--tail <n>` is a canonical decimal in `1..500` with a default of
  `50`. An out-of-range, signed, fractional, whitespace-bearing, or leading-zero
  value is refused as `input.value.rejected` rather than clamped.
- **Output bounds.** The machine `data` is bounded by the requested line count and
  by 65,536 UTF-8 bytes only; the human form is additionally bounded to 200 lines
  and 32,768 bytes. The bound that binds yields that form's single truncation fact,
  so a machine request above 200 lines over a window that holds those lines returns
  them all, while the human form answers at most 200 of them plus a `tail`-scope
  fact naming the human line bound.
- **Truncation precedence.** A bound that binds yields exactly one truncation fact
  `{scope, bound, omittedLines}` per answered form. The byte bound is applied after
  line selection, so a binding byte bound yields `scope=bytes`; otherwise a shorter
  line count — the requested tail, or a retained window holding fewer lines — yields
  `scope=tail`, whose `bound` names the line bound that bound. The human 200-line
  bound is a line bound and therefore a `tail`-scope fact, applied by the human
  renderer; the machine form never carries it.
- **Snapshot.** The read states what was durable when it ran: a segment switch or an
  append in flight may mean the newest bytes are not in the answer. There is no
  lock, flush, or coordination with the writer; re-running the query is the remedy.
- **Absences.** `available=false` with `reason=no-log` at exit `0` means **no
  artifact exists for this reference**. It has exactly two causes: the lane's
  adapter is one-shot and streams nothing, or the lane predates the artifact family.
  It never means "the session printed nothing". A file that exists but cannot be read
  is `available=false` with `reason=unreadable` at exit `1`. A retained file holding
  no complete line is `available=true` with an empty line list, so "no capture" and
  "no output" stay distinct. Human output renders `reason=<reason>` when nothing is
  available.
- **Human shape.** The human form is the raw tail followed by at most one
  `truncation=scope:<scope>,bound:<n>,omitted:<n>` line. A log rendered as key=value
  would not be a log, so this one query differs deliberately from the family's other
  human key sets.

### The transcript read and `last-message`

`last-message` resolves the newest lane for `(repository, ref)`, takes its
`sessionId` and `harnessKind`, and reads the harness's own persisted session
transcript through one injected, adapter-owned, read-only seam. The seam returns the
stored final assistant text under the adapter's own read cap (262,144 characters)
or one closed absence; it does not flatten, bound, redact, or mark the text, so no
message bound exists at the seam. The seam is the **content use of the existing
`session-introspection` lifecycle capability**:

- opencode declares `session-introspection` supported and implements the read.
- Claude Code declares it as a gap (`headless-mode-limitation`), so a Claude lane
  answers `capability-gap`; no Claude transcript read exists.
- No operation, capability-union member, or gap reason is added; the seam is a read,
  not a member of the closed session operation set. It takes no live handle, spawns
  nothing, resumes nothing, and writes nothing to the harness's storage.

The query composes the answer in a fixed order: **redact → flatten → bound → mark**.
The delivered serialization chokepoint first replaces registered credential values
with `[redacted]` in the derived text, then the text is flattened to a single line,
then bounded to 512 characters (the delivered `DISPATCH_MAX_LAST_MESSAGE_CHARS`),
and only then is `truncated` set from the post-redaction length, true exactly when
text was cut. A registered credential straddling the cut therefore cannot survive as
a disclosed prefix. The answer makes no general content-scrubbing claim: prose and
values the harness itself printed are returned within the bound.

The answer carries `available`, `final`, `message` (or explicit `null`),
`truncated`, `recordedAt` (or explicit `null`), and one closed `reason` when
unavailable. `final` is true exactly when the lane's newest record is `terminal`
**and** the stored message's own recorded instant is later than the acquisition
instant of that terminal record's attempt — the `active` record the same attempt
appended at acquisition — so a message older than that instant belongs to an
earlier run and the answer stays not final, and a resumed run that ends without
writing assistant text never presents the previous run's message as final. A
terminal record whose attempt carries no acquisition record (a seeded or
pre-change record) keeps the lane-derived rule. On an `active` lane the answer is
the latest assistant message observed so far, which
may be partial because a live transcript can be mid-write, and is declared not
final. The fallback ladder is closed and ordered:

| Reason | Condition |
|---|---|
| `no-lane` | The reference has no lane in the resolved repository. |
| `capability-gap` | The lane's harness declares `session-introspection` as a gap. |
| `session-unknown` | The harness's storage does not know the recorded session. |
| `no-message` | The transcript holds no assistant message. |
| `unreadable` | The stored transcript cannot be read. |

Every reason is a data fact at exit `1`, never a new error identity. An unreadable
lane store keeps the store's own typed `state.*` identity instead of a reason. The
query reads no attempt record, derivation payload, or envelope field — the
envelope's synthesized `lastMessage` is never a source — and performs zero session
operations. The human form is the declared key set `available`, `final`, `reason`
when present, and `last_message`.

### Exit projections and posture

| Query | Exit | Projection |
|---|---|---|
| `status` | `0` in every state, including an absent reference | `success` |
| `is-delivering` | `0` in progress, `1` not in progress | `success` / `user-validation` |
| `log` | `0` for a produced tail or `no-log`, `1` for `unreadable` | `success` / `user-validation` |
| `last-message` | `0` produced, `1` for every closed negative reason | `success` / `user-validation` |

Because `1` is also the `user-validation` exit, every negative answer carries its
fact in the payload and in `--json`; no query emits a delivery `result` token or
adds an error-table row. These exits go through the delivered data projection, so
the command definition never chooses an exit digit.

All four queries are read-only and shell-free. The repository-scoped queries resolve
identity with persistence disabled, so no checkout marker is created, repaired, or
re-persisted; each query takes at most one bounded lane read and at most one
bounded artifact read (a stitched join of at most the two retained files, after
listing only the addressed reference's directory) or one transcript read, acquires
no fence, appends nothing, deletes nothing inside the artifact family, starts no
process, and makes no network call. `dispatch status` takes one lane read, one
bounded park-record read, one bounded lane-push-record read, at most one bounded
lane-sync family read (taken only when a listed lane carries a worktree path), at
most one bounded identity-only store projection read for the seat comparison, and
at most one bounded read of the recorded session's run columns (taken only when the
addressed lane carries a session identity and the harness declares
`session-introspection`) — with the same zero posture: no network call, no process
start, no fence, no append, and no deletion. None reads a shell-lane artifact: the delivering
marker, PID files, `<REF>.pm.out`, `<REF>.log`, and `<REF>.last-message` are neither
read nor written, so the shell's files can never become a second answer for a typed
dispatch. The four query surfaces and the per-stream sink are in the declared
dispatch-flow surface list the `check:no-shell` invariant scans, so a script-path
literal or shell-capable child-process use in them fails the invariant by name.

### Stream divergence from the shell's `--log`

The typed tail is a **streaming harness's own stdout** — for opencode, its JSON
event stream. The shell's `--log` answers a different question: it tails
`tmp/deliver-ticket/<REF>.log`, which holds the **opencode child's stderr**. The
wrapper's own `log_info`/`log_warn` progress lines go to the wrapper's terminal, not
to either file. The two surfaces are therefore related but not interchangeable:
neither is a truth source for the other, the shell's files stay untouched, and an
operator who needs the child's stderr or the wrapper's progress lines uses the shell
lane or its terminal.

## Result derivation and exit projection

Derivation is one total order — the same derivation, with no second mode, is
called by the one-shot path and by the daemon path (TDR-0053). First match wins;
the pull-request and artifact arms apply to every ended, non-stall session, not
only to a clean completion:

1. A spawn failure before a session existed is `failed` with
   `dispatch.session.spawn-failed` and one attempt record.
2. A resume refused as uneconomical is `failed`; unreadable resume-admission
   facts are `state-unverified`.
3. The narrowed persisted-bound re-key: a harness-reported timeout at or above a
   positive bound is `max-restarts`. A clean exit, a premature end, a tool
   failure, or any other non-zero exit at the bound keeps its own classification
   and is never re-keyed by an already-reached bound.
4. An unreadable harness read is `state-unverified` at exit `2` with the
   classified state identity and one attempt record.
5. A spawn refusal before a session existed is a recorded attempt with token
   `noop-lane-permission` and outcome `refused`; from the harness path the token
   means spawn-refused, never a lane-permission policy verdict.
6. A readable tracker whose native state is done is `merged`, corroborated by the
   tracker fact alone and with no visible pull request required. This arm precedes
   the blocking arm, so a done work item that also carries a blocking label
   resolves `merged`.
7. A readable tracker that is blocking or in a delivery-blocked state is
   `blocked`.
8. An open pull request whose URL resolves is `pr-open` only under the parity
   precondition (GH-386): the composed ensure-push capability reads the local
   branch head against the pull request's head (the verify-gates `push-parity`
   definition, both full-hex), pushes the change branch fast-forward to the push
   remote resolved by the seam's one bounded configuration read exactly once
   when the heads are unequal, and re-reads parity once. `pr-open` derives only
   from a readable equality with a non-failed act verdict; a readable inequality
   and every non-successful act outcome — rejected, failed, timed out, or a
   spawn-level act failure, including the `remote-unavailable` refusal the seam
   returns before any child when the destination is missing or ambiguous —
   classify the lifecycle push failure row below. An unreadable parity read is
   the delivered undecidable-truth semantics (`state-unverified` at exit `2`),
   never the push-failure row. The act is post-session and pre-classification,
   binds every classification that reaches this arm fresh or resumed, is
   idempotent on an already-equal branch, and never spawns, resumes, or
   restarts a session. A composition that supplies no parity facts (the daemon
   lane) keeps the delivered classification of this arm. An open pull request
   whose URL cannot be resolved is `pr-open-unverified` with no precondition, no
   parity evidence, and no envelope block (DEC-5). The independent tracker
   comparison token for either is `pr-open`, and URL resolution is the
   comparison's `urlResolved` attribute (`false` for `pr-open-unverified`). URL
   resolution never changes the compared token and never creates a divergence.
   The lane's own push is a separate, earlier act: the session's `push <ref>` at
   `pr_creation` records `dispatch.lane-push`, and this arm's ensure-push is the
   reconciliation backstop that acts only when the heads differ. An already-equal
   branch costs zero engine push invocations and yields `push:clean`, so the two
   acts never conflict and a repeat push of an equal head is not an error at
   either.
9. An independently observed already-merged pull request is `merged` as
   already-merged detection only.
10. Branch commits above zero with complete pm-notes is `finished`; branch commits
    above zero with incomplete or absent pm-notes is `partial`, carrying its
    harness outcome.
11. No branch commits, no open or already-merged pull request, and a readable
    non-done non-blocked tracker is `noop-lane-nothing-to-do`, corroborated by the
    tracker fact alone. This is the only arm that produces the token: the retired
    phase-ledger no-work arm no longer derives it, so a complete ledger with
    commits resolves `finished` or `partial` and a complete ledger with no commits
    takes this arm only under the shell condition. It is the one arm read as a
    judgement about a clean completion, so it applies only when the classifier's
    token is `finished`.
12. Otherwise a non-clean end uses the shared classifier's token: a reported
    failure or non-zero exit is `failed`; a tool failure or premature end is
    `partial`. This arm is exhaustive over the session outcome and precedes the
    undecidable arm, so a non-clean end whose truth read is unreadable keeps its
    classifier token. A harness-reported timeout is a terminal stall: it takes no
    artifact arm, and this ladder yields its classifier token while the stall
    ladder decides the outcome.
13. Truth undecidable — a session whose classifier token is `finished` and whose
    required read is unreadable with no decisive artifact — is `state-unverified`
    at exit `2`.

The closed eleven-token vocabulary and projection are unchanged:

| Token | Projection class | Exit | Derivation class |
|---|---|---|---|
| `merged` | success | 0 | `tracker-pr` |
| `blocked` | success | 0 | `tracker-pr` |
| `pr-open` | success | 0 | `tracker-pr` |
| `pr-open-unverified` | success | 0 | `tracker-pr` |
| `failed` | user-validation | 1 | `verify` |
| `finished` | success | 0 | `verify` |
| `max-restarts` | user-validation | 1 | `dispatch-session` |
| `state-unverified` | platform-provider | 2 | `verify` |
| `partial` | user-validation | 1 | `verify` |
| `noop-lane-permission` | user-validation | 1 | `dispatch-session` |
| `noop-lane-nothing-to-do` | success | 0 | `dispatch-session` |

`partial` always carries its harness `outcome`; the machine envelope therefore always carries `outcome` beside `result`.

The artifact read carries a required `pmNotes` completeness fact — `complete`
when the change's pm-notes document exists and its delivery phase carries a
non-null completion, `absent` when there is no document, and `incomplete` when
the document is present but incomplete, unparseable, or otherwise not complete.
The fallible direction is never `complete`. The fact is projected from the
delivered pm-notes read and adds no external read, file-probe rule, or
configuration key.

### Arm-aware corroboration

Success corroboration is arm-aware for exactly two arms, and every other token
keeps its token-keyed requirement (TDR-0053): a `merged` reached from a
tracker-done work item, and `noop-lane-nothing-to-do`, each require the tracker
fact and nothing else. The closed requirement map is data — `merged` requires
`pm-notes`, `tracker`, and `ci`; `pr-open`, `pr-open-unverified`, and `blocked`
require `tracker`; `finished` and `noop-lane-nothing-to-do` require `pm-notes`;
`failed`, `partial`, `max-restarts`, `state-unverified`, and
`noop-lane-permission` require nothing and satisfy corroboration vacuously.

The one derivation decides the arm at its two arm-aware branches and passes it
unchanged to both evaluation sites (the one-shot path and the daemon-path attempt
producer); the corroboration record's tri-state shape is unchanged. The
evidence-window gate reads an attempt record, which carries no arm, so it stays
**token-level** by decision: adding an arm discriminator to the persisted attempt
record would be an attempt-schema change. A token-level window reading can
therefore be stricter than the dispatch-time arm-aware claim, and that difference
is declared rather than reconciled by changing the record.

The `"pm-notes"` corroboration source stays the phase ledger (`phasesComplete`)
and is deliberately not re-pointed at the `pmNotes` artifact fact. A `finished`
reached with a divergent ledger carries `corroboration.pmNotes ===
"unsatisfied"` and `falseSuccess === true`; the delivered-evidence divergence
record is not produced for a `finished` (that path is gated on
`state-unverified`); no new incident kind is added and `falseSuccess` is never
suppressed.

### Tracker retry ladder

A tracker read is retried through a bounded ladder: at most five attempts, with
the wait before attempt `n + 1` equal to `min(2 000 ms * 2^(n-1), 30 000 ms)` —
2 000, 4 000, 8 000, and 16 000 ms between the five attempts — for at most 30 000
ms of added latency. No configuration key is added. A read that succeeds within
the ladder is used; exhaustion yields the bounded `tracker:exhausted` evidence
reference and never a success-shaped fact from a failed read. Exhaustion resolves
`state-unverified` unless a decisive artifact resolves the outcome at arms 8–10.
The delay function is injected, so production uses a real timer and the offline
battery advances a virtual clock.

### Failure-token mapping

Every dispatch failure class pins one result token, one engine outcome, one exit, an attempt-record policy, and a comparison treatment. No row adds a token or changes a projection or derivation class. One identity carries two classes when the record policy differs: the spawn-failure identity is recorded when a spawn failed and unrecorded when worktree provisioning refused before any session.

| Failure class | Attempt record | Result token | Outcome | Exit | Comparison record |
|---|---|---|---|---|---|
| `dispatch.session.spawn-failed` from a spawn that failed before a session existed | exactly one | `failed` | `failed` | 1 | not applicable, token null, reason `comparison-source-unavailable` |
| `dispatch.session.spawn-failed` from a worktree provisioning refusal before any spawn (a placement, creation, provisioning-child, or resume-verification refusal) | none — the refusal ends the dispatch before a session, and the lease is released | `failed` | `failed` | 1 | not applicable, token null, reason `comparison-source-unavailable` |
| `dispatch.restart-budget-exceeded` | exactly one | `max-restarts` | `failed` | 1 | not applicable, token null, reason `dispatch-session-family` |
| `dispatch.resume-uneconomical` | exactly one | `failed` | `failed` | 1 | not applicable, token null, reason `comparison-source-unavailable` |
| `dispatch.resume-not-started` — a resumed iteration whose run start was not observed within `lane.resume-start-bound`, or whose run source cannot answer | exactly one | `partial` | `premature-end` | 1 | not applicable, token null, reason `dispatch-session-family`; corroboration `not-applicable` on all three sources; the closed reason (`not-started` or `activity-unobservable`) rides the envelope's `detail.reason` with `detail.kind: "dispatch"` |
| Lifecycle push failure — the bounded ensure-push act at the `pr-open` arm is rejected, fails, times out (a spawn-level act failure included), or parity remains unmet after it | exactly one | `failed` | `failed` | 1 | not applicable, token null, reason `push-parity-unmet` |
| Post-spawn `harness.collect` failure (a session existed but its evidence could not be read) | exactly one | `state-unverified` | `failed` | 2 | not applicable, token null, reason `comparison-source-unavailable` |
| Harness spawn refusal (no error identity) | exactly one | `noop-lane-permission` | `refused` | 1 | not applicable, token null, reason `dispatch-session-family` |
| Unknown harness, rejected input, a multi-repository work item, a nomination refusal, an active owner hold, a live same-ref lease, a declared-path overlap, lease-capacity, budget, or fresh-dispatch requesting-ref sync-iteration refusal before a spawn | none | none (a nomination refusal carries the profile resolve identity `provider.profile.absent`, `provider.profile.invalid`, `provider.profile.capability-denied`, or `provider.profile.unavailable`; an owner hold carries `queue.precondition.unmet` with blocking reason `owner-hold`; a live same-ref lease carries `queue.single-flight` with the holder at the envelope root; a declared-path overlap or a capacity refusal carries `queue.lease-conflict`; the budget and fresh-dispatch sync refusals carry `queue.budget-unmet` and `queue.sync-budget-exhausted` (a recorded-lane resume skips only the sync-iteration refusal); a multi-repository work item carries `dispatch.multi-repository-unsupported`) | none | 1, or 2 for `provider.profile.unavailable` | none |
| Credential or admission-read refusal before a spawn | none | none (the top-level error carries the mapped identity) | none | 1 or 2 per the admission table | none |

All seven recorded failure classes count for class coverage as exposure, make no success claim, create no divergence, and block nothing. The post-spawn collection failure is attempt-stage because a session existed; the engine records the unevaluable attempt at exit `2` instead of returning it unrecorded, and it is not one of the pre-session refusal kinds. A worktree provisioning refusal shares the spawn-failure identity but records no attempt, because it ends the dispatch before any session; it therefore contributes no exposure to class coverage. The lifecycle push failure is the one identity-less row: its envelope is the delivered data-bearing shape with no top-level error, and the PR URL is retained in both output modes.

One class here carries an error identity: `dispatch.resume-not-started`, the not-observed resume outcome, whose one closed reason (`not-started` or `activity-unobservable`) rides the failure envelope's additive `detail.reason` with `detail.kind: "dispatch"` — never an evidence reference, so no evidence-reference family is added. Every other class here adds no error identity. A missing `terminate` capability is not a failure identity: an adapter that declares no terminate capability is never asked, and one that is asked returns the delivered `harness.capability.gap` by name. The lane record, the durable lane-worktree record, the terminate result, the stall verdict, tracker exhaustion, the push-parity outcome, the lane's own push, and the lane's sync are recorded as bounded attempt evidence references — `lane:append-failed`, `lane-worktree:append-failed`, `lease:not-owned`, `lease:renewal-failed`, `park:recovery-append-failed` and `push:<verdict>` (the closed verdict set `clean`, `pushed`, `failed`) in the reserved block ahead of the slice, `lane-push:<verdict>` and `lane-push-cause:<cause>` beside them, `sync:<outcome>` and `sync-cause:<cause>` beside them too, and `terminate:terminated`/`terminate:escalated`/`terminate:reaped`/`terminate:failed`, `liveness:<verdict>`, `tracker:exhausted`, `economics:exhaustion`, and `economics:restart-failed` riding the sliced evidence — never as identities and never as a new error row or domain kind.

The reserved block ahead of the sixteen-reference slice holds the six delivered disclosures (`lane:append-failed`, `lane-worktree:append-failed`, `lease:not-owned`, `lease:renewal-failed`, `park:recovery-append-failed`, `push:<verdict>`) plus at most two lane-push references (`lane-push:pushed` on an accepted act, or `lane-push:failed` with `lane-push-cause:<cause>` on a refusal) plus at most two sync references (`sync:<outcome>`, with `sync-cause:<cause>` on a `failed` record), so its maximum is ten of sixteen and a disclosure is never truncated away. `tracker:exhausted` is sliced evidence, not reserved: a full slice may drop it, and its absence is the declared truncation rather than a lost disclosure. `lane-push:<verdict>` answers whether the lane's own act reached the remote; `push:<verdict>` answers what the engine's parity act observed; `sync:<outcome>` answers the lane's current sync result. They are distinct prefixes with distinct meanings and all stay readable in the digest.

Interpretive note for the closure formulas (NG-2/DM-3): the closure forbids new result tokens, error identities, error-table rows, derivation arms, and corroboration sources. The failure-classification table is the declaredly growing structure, and its one identity-less row is the lifecycle push failure, whose comparison treatment is the `push-parity-unmet` reason. The dispatch record kinds are the set this page inventories — `dispatch.lane`, `dispatch.attempt`, `dispatch.divergence`, `dispatch.handover`, `dispatch.lane-push`, and `dispatch.lane-sync` — and the lane-push and lane-sync kinds carry the lane's own acts without touching the attempt schema, the derivation, or the comparison vocabulary. The not-observed resume outcome is the one identity-carrying row added since that closure: `dispatch.resume-not-started`, token `partial`, outcome `premature-end`, exit `1`, exactly one attempt record and no terminal lane record, with its closed reason on the failure envelope's `detail.reason` and no evidence-reference family.

### Text and machine output

Text mode emits exactly four ordered keys:

```
result=<one of the eleven tokens>
pr_url=<url or empty>
exit_code=<0|1|2>
last_message=<bounded, redacted, single line>
```

The bash-internal `closeout_unverified=` key is not part of this contract; dispatch expresses unverified outcomes through `pr-open-unverified` and `state-unverified`.

Without `--verbose`, human text is exactly those four keys. With `--verbose`, the dispatch human-text selection renders the same four keys and, when the result carries the pre-session failure detail, appends one bounded `detail:` prose line naming the underlying harness failure `kind` and `code`, and the field when the failure carries one. The appended line is not a `key=value` line, so the non-verbose four-key contract is unchanged.

Machine mode renders the standard command envelope. Dispatch `data` carries `result`, `prUrl`, `phaseLedger` (`completed`, `total`, `variant`), `restarts`, `resumeAmplification`, `harness`, `handoverState`, `outcome`, and `lastMessage`, plus a bounded `truncation` marker when a field is cut. GH-386 adds one additive optional member: the `push` block, present exactly when the parity precondition evaluated — the `pr-open` success and the typed push failure — and absent on every other outcome. Present, it carries exactly four bounded single-line members (`verdict` over the closed set `clean`/`pushed`/`failed`, `localHead`, `remoteHead`, and the boolean `parity`), the whole block within the 256-character dispatch bound, appended after `lastMessage`; pre-change envelopes without it read unchanged, and text mode never carries it. An attempt-stage classified failure that carries an error identity is a data-bearing success envelope: the top-level envelope carries no `error`, while `data.error` carries the full error-table fields (`code`, `category`, `retryable`, `consequence`, `remediationHint`, and `summary`) beside `data.result` and `data.outcome`; consumers read `data.result` and `data.error` together. A recorded harness spawn refusal is a data-bearing success envelope with `data.result` and `data.outcome` and no error identity to nest. The lifecycle push failure is the same data-bearing shape with no error identity at all — `data.result` and `data.outcome` carry the verdict and `data.push` names both compared heads — and `prUrl` stays populated in machine mode and `pr_url` in text mode. A pre-session refusal uses the standard top-level error envelope instead. When that refusal is `queue.single-flight`, the top-level envelope also carries the additive optional `detail` object with the live `holder`. The four pre-session harness refusals (`harness.version.unsupported`, `harness.version.unknown`, `harness.mode.unavailable`, `harness.profile.model-unrepresentable`) additionally carry the declared `detail.harness` member with exactly its four closed facts — `kind`, the normalized `observedVersion` (or explicit `null`), `versionVerdict`, and `mode` only where mode resolution ran; the unassigned named agent's delivered `provider.profile.invalid` refusal carries its facts in the bounded `error.summary` and adds no envelope member. No other dispatch refusal populates the envelope-root `detail`.

The outside-version refusal is one bounded single line: the `harness.version.unsupported` summary names the observed version, every effective supported minor, the key `harness.versionWindow`, and an exact edit example as the nested block under `harness:` — `harness:` then `  versionWindow: ["2.5", "2.4", "2.3", "2.2"]` (the summary emits that inner `versionWindow: [...]` line; a flat dotted `harness.versionWindow:` key is refused `config.key.unknown`), with each caller-supplied value bounded by the delivered 64-character summary rule, which collapses control characters to spaces. The code, the domain kind, the exit, and the envelope `detail.harness` member set are fixed: `detail.harness` carries exactly its four closed facts and never a window member ([TDR-0041](../../decisions/TDR-0041-harness-dispatch-outcome-envelope-detail.md)). The error-table row's remediation hint states the admission path — declare `harness.versionWindow` in the repository-local configuration overlay, or install a harness line inside the effective window, then retry the dispatch. The indeterminate answer keeps `harness.version.unknown` with `observedVersion` null and no `harness.version.unsupported` summary.

The not-observed resume answer is the same data-bearing attempt-stage shape: `data.result` is `partial`, `data.outcome` is `premature-end`, and `data.error` carries `dispatch.resume-not-started` with its `detail.reason` (`not-started` or `activity-unobservable`) and `detail.kind: "dispatch"`. The four-key text keeps its shape and `last_message` names the outcome in one bounded single line — `resume not observed (<reason>)`, with the bound named on the `not-started` arm — and the verbose diagnostic line is unchanged.

A pre-session spawn failure types `data.error` as `DispatchEnvelopeError`: the delivered `CommandResultError` fields plus an additive `detail` carrying the underlying harness failure `kind` and `code`, with `field` present only when the failure carries one. The detail is always present on that path because the underlying `HarnessFailure` is always available there; it is identifiers only, single-line, bounded by `DISPATCH_MAX_ERROR_DETAIL_CHARS` (256), and never carries an environment value or secret. The `dispatch.session.spawn-failed` identity, category, retryability, consequence, remediation hint, result token, outcome, exit projection, and last message are unchanged, and the detail adds no new error code, delivery-result token, classifier row, or error-table row. It reaches machine JSON through the shared whole-envelope serializer and reaches verbose human output through the dispatch human-text selection.

Dispatch has no merge port and no merge code path. A merge-ready PR stays `pr-open` or `pr-open-unverified` for the coordinator's `merge`.

## Dual-run evidence

### Attempt record

Every dispatch that reaches classification, including an attempt-stage failure, appends exactly one `dispatch.attempt` record (`delivery.dispatch.attempt.v1`) under the state fence:

| Field group | Contents |
|---|---|
| Identity | Attempt id, normalized repository identity (`host/owner/name`), work-item reference, harness kind. |
| Timing | Start and finish timestamps, recorded time. |
| Evidence class | Exactly one of `pilot`, `controlled-proof`, `smoke`, `fixture`, attached at record creation from a declared composition or configuration input, never inferred from the outcome, immutable after append. |
| Result | Handover state at run, engine outcome, result token. |
| Provider profile | The nominated profile recorded at admission (`providerProfile`); additive field, absent on pre-change records where reads render a classified absence. |
| Provider observation | The additive bounded `providerObservation` summary recorded at admission (GH-420 API-09): `providerName`, `observedAtMs`/`observedAt`, `ageSeconds`, `maxAgeSeconds`, `condition`, `limits` with reset evidence, read from the ledger and carried on the attempt record and `dispatch status`; absent on pre-change records, whose source values render unchanged. |
| Held session identities | The session identities the attempt held, one per spawn or resume (`sessionIds`); additive and optional, absent on a pre-change record and on an attempt that held none. A pre-session refusal still records no attempt at all. |
| Observed run | The run this attempt's terminal iteration observed from its start to its end (`observedRun`: the recorded session identity, the run's persisted start instant, its persisted end instant, and the run's closed outcome `succeeded`/`failed`/`interrupted`); additive and optional, present exactly when the terminal evidence came from a resumed run whose start and end were both observed, absent on the not-observed arms, on a fresh-spawn terminal iteration, and on every pre-change record, never null, never an empty object, and never inferred from the previous lane record. |
| Recorded binding | The single-seat binding the composition resolved for the attempt's spawn (`binding`: the agent identity, the seat, and that seat's resolved model); additive and optional, absent on a pre-change record and on a role-less run, and the daemon lane records one only when it resolved one. |
| Recorded harness facts | The normalized observed harness version (`harnessVersion`), the window verdict (`versionVerdict`), the selected integration mode (`mode`), and its origin (`modeOrigin`), and the effective version window the attempt ran under with its origin (`versionWindow`, `versionWindowOrigin`); additive and optional, recorded only when the run holds them and validated when present, so a pre-change record stays readable and nothing is fabricated. |
| Comparison | Class (`verify-change`, `tracker-truth`, `not-applicable`), token or null, outcome (`match`, `mismatch`, `not-applicable`), optional reason, and `urlResolved` for tracker facts. |
| Classification | False-success flag, divergence reference when a comparison mismatches, tri-state corroboration per source (`pm-notes`, `tracker`, `ci`). |
| Resume | Resume mode and prefill-cost acknowledgement when the attempt resumed a lane. |
| Bounds | At most 16 bounded evidence references, with the six delivered disclosures (`lane:append-failed`, `lane-worktree:append-failed`, `lease:not-owned`, `lease:renewal-failed`, `park:recovery-append-failed`, `push:<verdict>`) and at most two lane-push references (`lane-push:<verdict>`, `lane-push-cause:<cause>`) and at most two sync references (`sync:<outcome>`, `sync-cause:<cause>`) reserved ahead of the slice, so a disclosure is never truncated away — ten of sixteen at most; `tracker:exhausted` rides the slice; no prompt, transcript, diff, credential, or raw provider payload. |

The attempt record's shape is unchanged by the lane: it gains no lane field, and
the durable lane record is the resumable artifact. The record is appended once at
the dispatch's terminal classification; a restarted stalled iteration appends
none, and a pre-session refusal appends none.

The composition mounts the profile wrapper on the opencode port, so a
caller-supplied agent identity is resolved by the pure resolver and supplied as the
invocation's one `--agent`/`--model` pair. The shipped production dispatch
supplies the caller agent identity `pm`: the binding is resolved from the selected
profile context, recorded on the attempt when it resolved, and rendered as
exactly one `--agent pm` and one `--model`. A composition that supplies no agent
identity is role-less, renders neither `--agent` nor `--title`, records no
binding, and is disclosed as an unresolved seat; a role-less run is never
evidence of profile propagation.

`token` is null if and only if the comparison class is `not-applicable`, and the comparison outcome is `not-applicable` if and only if the class is. A comparison divergence is appended when the outcome is `mismatch`; the delivered-evidence case below is the one additional, explicitly shaped divergence. Verify-family attempts compare against the verify-change ledger outcome; tracker-family attempts compare against the tracker fact; dispatch-session tokens and dispatch-derived failures carry a not-applicable comparison. A success claim contradicted by a readable artifact, tracker, or CI fact is recorded as a false-success incident with bounded evidence; a source whose read failed leaves the claim uncorroborated without creating an incident.

The watch contributes its observed verdict trail as `liveness:<verdict>` evidence references, so a transient stall remains visible even when the session later classifies normally. A post-spawn collection failure names `harness:collect-failed`; a restart-budget refusal names `economics:exhaustion` when the terminal record landed and `economics:exhaustion-unrecorded` when the append did not land, so an unrecorded exhaustion is never claimed as durable evidence.

### Attempt read side

`dispatch attempts [--ref <ref>] [--limit <n>]` is a subfamily of the dispatch
family: it does not change the root family listing or the prompt-required set.
It reads the durable attempt record and adds no record kind, schema version, key
prefix, fold, configuration key, or error identity. The static help inventory
carries nine `dispatch` entries — the family plus `attempts`,
`dual-run summary`, `dual-run resolve`, `handover`, `status`, `log`,
`is-delivering`, and `last-message` — and both reference-page parity pins assert
that count. The read side's rulings — the
closed-taxonomy reuse, the empty-history success, the record-bounded projection
cardinality, the unconditional evidence mode, the one exact divergence count, and
the twice-enforced repository scope — are recorded in
[TDR-0024](../../decisions/TDR-0024-dispatch-attempt-read-side-and-local-evidence-resolve.md).

- **Envelope.** The `attempts.v1` `data` carries eight always-present keys —
  `repository`, `ref`, `refSource` (`"flag"` or `"active-change"`), `limit`,
  `matched`, `hasMore`, `attempts[]`, and `excluded.foreignRepository` — plus a
  single `truncation` object only when a bound binds. The envelope is the
  standard five-field `CommandResult` (`schemaVersion`, `runId`, `exitCode`,
  `timing`, and `data`, plus `error` on a failure); it carries no `ok` and no
  `command` field, and the invocation is recorded in the command audit ledger
  under the family token `dispatch`.
- **Projection.** Each row carries exactly seventeen fields: `attemptId`,
  `repository`, `ref`, `harness`, `evidenceClass`, `outcome`, `token`,
  `startedAt`, `endedAt` (the consumer name for the recorded finish timestamp),
  `divergenceRef` (one identifier or explicit `null`), `corroboration`
  (`pmNotes`, `tracker`, `ci` tri-state), `falseSuccess`, `comparison` (`class`,
  `token` or `null`, `outcome`), `resumeMode` (or `null`), `providerProfile`
  (the admission nomination, or `null` as the classified absence on a
  pre-change record), `evidenceRefs` (at
  most 16 identifiers), and `recordedAt`. No prompt, transcript, diff,
  credential, or provider payload is projected. The projection does not carry
  `observedRun`: that field is read from the attempt record itself, and projecting
  it into the digest would be a declared growth the review must accept.
- **Order and page.** The order is total: `startedAt` descending, `recordedAt`
  descending, `attemptId` ascending. `matched` is the number of matching
  records in the retained ledger window, `hasMore` is true exactly when matching
  attempts exist beyond the returned array, and the page is bounded by `--limit`
  (canonical decimal 1..100, default 20, refused rather than clamped).
- **Bounds.** The ledger read retains the newest 5,000 records; the serialized
  `data` is bounded to 65,536 UTF-8 bytes; the human digest to 40 lines and 8,192
  bytes with at most 37 rows beside a truncation line. The single truncation
  object is `{ scope: "ledger" | "page", bound, omittedRecords }`, with
  `bound: 5000` for `ledger`, `bound: 65536` for `page`, and the ledger scope
  taking precedence.
- **Reference resolution.** A supplied `--ref` must match `[A-Z]+-\d+`. When it
  is omitted, `active_change.workItemRef` resolves from
  `.ai/local/pm-context.yaml` through the same seam the spend read side uses. An
  absent, unparsable, or active-change-less context refuses at exit `1` with
  `input.value.rejected` and a bounded summary naming the context file and the
  `--ref` remedy, before any store read.
- **Repository scope.** The read is scoped twice: physically by the clone
  state root and logically by filtering each record on its own `repository`.
  Records of another repository in the retained window are excluded from
  `attempts[]` and counted in `excluded.foreignRepository`, independent of
  `--ref`, and never named. An unresolvable identity refuses at exit `1` naming
  the checkout; an invocation outside any checkout never reports the host-scoped
  `unbound` store as a repository's history. Identity resolves with persistence
  disabled, so the dispatch repository binding marker is never created,
  repaired, or re-persisted.
- **Read-only posture.** Zero attempt, divergence, handover, or authority
  appends and zero fence acquisitions; the store's delivery-evidence bytes,
  modes, and mtimes are unchanged. The inherited store-opening effects are the
  host-index maintenance write (zero when unchanged) and the create-once clone
  identity marker.
- **Empty history.** A verified read that matches no record is success at exit
  `0` with `attempts: []`, `matched: 0`, and `hasMore: false`. A torn,
  unreadable, or permission-denied store keeps its delivered `state.*` identity
  with `kind: "state"` and that row's projection, and is never reported as an
  empty history; the exit follows the row (`state.permission.denied` projects
  `user-validation` at exit `1`, while the platform state rows map to exit
  `2`).
- **Digest.** The human digest prints one summary line, one row per attempt
  newest first, an optional `truncation=human:bound:<kept>,omitted:<dropped>`
  line, and the coverage/floor pointer
  `next: dispatch dual-run summary --repo <repository> (coverage and floor)`.
  The corroboration cell is the closed three-value derivation
  (`corroborated`, `uncorroborated`, `vacuous`).

### Divergence and handover records

- `dispatch.divergence` (`delivery.dispatch.divergence.v1`) opens on a comparison mismatch and folds latest-per-divergence. A resolution appends a second record with `state: resolved`, a bounded note, the recording principal, and the timestamp; the original open record remains. A delivered-evidence divergence is the one other shape: when the shared classifier outcome is `completed` (evaluated at record time; the persisted attempt outcome is never used), the phase ledger is readable and shows progress or a complete total, and truth is unreadable, at most one open record per `(repository, work-item reference)` carries `comparisonClass: not-applicable`, `engineToken: state-unverified`, `comparisonToken: null`, and evidence references `attempt:<id>` plus `truth:unreadable:<ledger|tracker|artifact|state>`. The divergence is appended before the attempt so the attempt can carry `divergenceRef`; a resume reuses the open record. If the divergence append fails, the attempt lands once with no `divergenceRef` and a bounded `divergence:append-failed` reference, and the underlying state identity is returned. If the attempt append fails after the divergence lands, the orphan stays open, counted, and resolvable, and a later attempt for the same pair reuses it.
- `dispatch.handover` (`delivery.dispatch.handover.v1`) records one authority operation (`authoritative` or `dual-run`) per repository, with the conditions snapshot at decision time, bounded evidence references, principal, and timestamp. History is append-only; a reversal is a new record, never a deletion.

`dispatch dual-run resolve` works from local evidence only: it resolves no credential, performs no network call, and reads no truth source outside the local state store and the divergence ledger. A genuine store fault keeps its own `state.*` identity under `kind: "state"` with that row's category, retryability, consequence, remediation, and exit, so a store fault is never reported as `dispatch.state-unverified`. An absent divergence identifier is an app-local `divergence-not-found` sentinel, distinct from a genuine `state.keys.missing`, surfaced as `input.value.rejected` with `kind: "input"` and appending nothing. A blank or whitespace-only note is refused with `input.value.rejected` and appends nothing; a note longer than its declared 240-character bound is clamped before the record is built and reported as stored, so an over-long note cannot become a write failure. A successful resolution appends one resolved record, leaves the original open record byte-identical, reports the resolved state and stored note, and is idempotent on replay.

The success data keeps the five delivered keys — `divergenceId`, `state`, `resolved`, `note`, `principal` — and adds three: `mode: "local-evidence"` unconditionally on every success including a replay, because no live-truth branch exists; `repository`, the repository recorded on the resolved divergence; and `divergences`, the shared repository-scoped block `{ reported, resolved, unresolved, unresolvedIds, idsTruncated }`. `unresolved` is the exact folded open count for that repository, `unresolvedIds` lists at most 20 of them, and `idsTruncated` is true exactly when identifiers were dropped. The same computation feeds `dispatch dual-run summary`, so both surfaces agree; the summary's counts are exact and repository-scoped, and its identifier list and human `unresolved_divergences=` line print the same at-most-20 list. The shared computation is `summarizeRepositoryDivergences` in the dispatch gate domain; every surface that reports divergence counts consumes it, and no surface or helper derives a count from an identifier list's length. Cross-repository resolution is disclosed by the reported repository rather than prevented.

### Authority view

`dispatch-authority.json` is the derived per-repository authority document (`delivery.dispatch.authority.v1`), rebuilt from the folded handover ledger and replaced atomically. It carries the repository identity, `authority` (`dual-run` or `authoritative`), the handover reference, the recorded time, and reversal availability. An absent, unreadable, or malformed view resolves to `dual-run`; it is never treated as authoritative.

### Evidence classes and counting

Production handover counts only `pilot` attempts. A controlled scope counts only `controlled-proof` attempts in its own controlled repository scope. `smoke` and `fixture` attempts count toward no handover. A record whose class does not match the scope is surfaced as excluded rather than silently accepted.

### Evidence window

The window lower bound is the most recent false-success incident's recorded timestamp, exclusive, when an incident exists; otherwise it is the first counted dispatch, inclusive. A dispatch recorded exactly at the incident timestamp is excluded. The summary reports `windowStart` and the closed `windowStartReason` (`first-counted-dispatch`, `false-success-incident-reset`, `no-counted-dispatch`). Resolved divergences do not reset the window; a false-success incident does.

A record-level unevaluable read degrades only that record: a non-success token still counts for class coverage and does not block, while an uncorroborated success claim fails corroboration as one named unmet condition without creating a comparison divergence or resetting the window. The delivered-evidence case is the explicit exception: a completed session with a readable progressed/completed ledger and an unreadable truth read owes one open, resolvable delivered-evidence divergence per work item, and that record counts as unresolved until resolved.

Corroboration distinguishes an unreadable source from a contradicted one. A source whose read failed is recorded uncorroborated (`unsatisfied` in the tri-state record) with the unreadable marker retained; it blocks the corroboration condition but is never a false-success incident. Only a readable contradiction of a success claim is a false-success incident that resets the evidence window. An unreadable, torn, or truncated evidence-stream read makes eligibility unverifiable and is never reported as eligible.

## Handover gate

Eligibility for a repository is the conjunction of four separated facts over the counted dispatches in the evidence window (TDR-0015):

1. **Truth.** Zero false-success incidents and zero unresolved divergences.
2. **Coverage (exposure only).** The set of result tokens across counted dispatches equals the eleven-token TDR-0005 set; every missing class is named. A non-success token counts for coverage, makes no success claim, creates no divergence, and does not by itself block.
3. **Floor (floor-only).** At least 20 counted dispatches or at least 7 consecutive UTC dates with at least one counted dispatch, whichever comes first. The floor never substitutes for truth, coverage, or corroboration.
4. **Corroboration (success claims only).** Every counted success-claimed token has the evidence its outcome family requires. A `merged` claim needs the pushed head, CI on that head, tracker state, and completed phases; a tracker-derived claim needs the tracker fact; `finished` needs the completed phase ledger; `noop-lane-nothing-to-do` needs the ledger or queue fact that no work remains. Non-success tokens satisfy corroboration vacuously.

`dispatch dual-run summary --repo <repo>` reports the window and reason, elapsed day count, counted deliveries, counted and excluded evidence classes, incidents, divergences (the shared repository-scoped block: exact `reported`, `resolved`, `unresolved`, at most 20 `unresolvedIds`, and `idsTruncated` when identifiers are omitted), coverage present and missing, corroboration satisfaction, the floor, the verdict (`eligible`, `ineligible`, `unverifiable`), and every unmet condition. After `floor` it appends `cleanDispatches` (the corroborated counted attempts, declared identical to `corroboration.satisfied` — one derivation, no second counting rule), `consecutiveCleanDispatches` (the trailing run of clean counted attempts ending at the window's last counted attempt in ledger append order; `0` when that attempt is not clean or the window is empty), and `conditions` (the four ordered statuses). The text form gains `clean_dispatches=`, `consecutive_clean_dispatches=`, and `conditions=truth:<status>,coverage:<status>,floor:<status>,corroboration:<status>` between `unmet_conditions=` and the optional truncation line. `truncation` stays last. A readable summary exits `0` even when ineligible.

The four conditions are one shape in one declared order (`DISPATCH_HANDOVER_CONDITIONS`: `truth`, `coverage`, `floor`, `corroboration`), each `{condition, status}` with `status` in `met | open` and no `detail` field, and one derivation produces them for the summary, the handover decision, and the fleet row. A condition is `open` exactly when the evaluation names it in `unmetConditions`, so the open set equals the unmet list in order by construction. `unverifiable` is a window-level verdict, never a third status: a truncated read reports `verdict: "unverifiable"` with `truncation` present and the statuses explicitly over the visible window.

The fleet evaluation host is `clones list` (with `repos list` as its permanent alias, and no other read): every row carries `reversible` and a `handoverGate` block — evaluated at read time for each `ready` row, and the declared empty-window evaluation for a `first-use` row — bound to the row's own repository identity and folded at the declared `production` scope. No other read evaluates the gate, and no new command, verb, flag, daemon tick, or scheduler exists. The row contract is documented in [Repositories and the Host Overview](feature-projects.md).

`dispatch handover <repo>` evaluates the same predicate. A readable but unmet bar is a clean refusal at exit `1` that names every unmet condition and appends no authority-changing record. An unreadable or torn evidence read refuses at exit `2` with the classified identity and appends no authority-changing record. A met bar appends one handover record, flips only the resolved repository identity to `authoritative`, refreshes the authority view atomically, and reports the flip as recorded and reversible. Other repositories stay in `dual-run`.

The handover data carries the four ordered `conditions` and `reversible` on every outcome that performs the gate evidence read — a recorded flip, an idempotent flip noop, a clean refusal, and a recorded revert. The recorded revert also carries `verdict`, so the data-level invariant `verdict == "unverifiable" ⟺ truncation present` is expressible on it. `unmetConditions` keeps its delivered refusal-only shape. `reversible` is `true` exactly when the repository's latest folded authority after the operation is `authoritative` (a recorded flip and an idempotent flip noop are `true`; a clean refusal, a recorded revert, and an idempotent revert noop are `false`).

**Declared exemption.** Exactly one outcome performs no gate evidence read: the idempotent revert noop, `--revert` on a repository whose folded authority is already `dual-run` (or which has no handover record). It is answered from the folded handover before any gate read, at exit `0`, with `recorded: false`, `noop: true`, `operation: "dual-run"`, and `reversible: false`, carrying no `conditions`, no `verdict`, and no `truncation`; a torn or unreadable attempts or divergences ledger cannot refuse it. The folded handover that establishes the noop is still read, so an unreadable or torn handover ledger still refuses `dispatch.state-unverified` at exit `2` with no data on this path. A *recorded* revert keeps its gate read and still refuses at exit `2` when the evidence ledger is unreadable, while the prior flip stands. `dispatch handover <repo> --revert` appends a reversal record and restores `dual-run` while preserving history; replaying the same handover or reversal record appends no duplicate record.

Provider windows, observed provider conditions and holds are inputs to admission; their effects are the delivered surfaces the mapping names — the dispatch admission refusal and queue blocking for an owner hold, the additive `switched` facts and one `dispatch.attempt/switched` event per switch for an open seat switch, and the `dispatch status` park fact, `status.laneParks`, the brief park fields, `lanes` `peakEnforcement`, the board `PARKED` section, the `stop`/`parked`/`resumed`/`park-edge` events, and the window-scoped spend evidence for a `peak-window`, `quota-exhausted` or `balance-below-floor` park. A declared window has no read surface of its own ([Provider Peak Pausing](feature-peak-pausing.md)).

**No-flip operating definition.** Authority stays `dual-run` until an owner act. The regular delivery path is the typed engine (`dispatch <ref>` and the engine merge/closeout primitives); the four bash entry points remain executable and keep their five-key summary tail, their exits, and the delivered pointer behaviour ([Bash fallback](#bash-fallback)). This change flips no repository and inserts no handover record.

Repository identity is rename-invariant and scoped to the checkout. The first successful resolution binds a first-use marker stored with the checkout inside its git common directory (`<git-common-dir>/dispatch-identity.json`); the marker is created once and never overwritten, so it travels with the checkout across a working-directory rename and is shared by every linked worktree of that repository. Creation writes a synced sibling file and links it into place, so an interrupted write cannot leave a torn marker, and a marker that nevertheless carries no binding is replaced by the next persisting dispatch instead of remaining permanently unreadable. Two repositories in one home therefore never share or overwrite each other's binding, and a rename, remote change, or scheduler re-key never re-keys history. Only a dispatch operating on the current checkout creates or repairs the marker: the read-only `dispatch attempts`, `dual-run summary`, `dual-run resolve`, and `handover` surfaces read the binding when present and never persist one from an arbitrary `--repo` argument. Without a marker, the scheduling engine's normalized `repository` key is tried first, then the checkout's configured VCS remote normalized to `host/owner/name`. A checkout-path digest is never presented as identity. An unresolvable identity is a clean refusal at exit `1`.

## Harness and daemon composition

The production composition supplies the real harness session port for the configured kind. It builds opencode over the host streaming spawn starter for spawn, resume, and deliver and the host one-shot runner for read-only session listing, with the deny-by-default environment builder and the shared classifier/liveness assembly; the Claude Code adapter supplies its declared spawn and collect capabilities over the one-shot runner. A healthy opencode spawn or resume returns its session handle as soon as the first identified stream line arrives, so the watch observes liveness and progress while the session is still running and collection resolves at process close. No default whole-session process cap applies to an opencode spawn or resume; the one-shot runner's bounded listing timeout is listing-only, and a handle-acquisition bound (60 s by default) refuses an opencode spawn or resume that never identifies its session. Dispatch spawns through the port and never branches on harness kind outside the adapter.

The production composition also resolves the `lane` policy branch and composes the run path end to end: the newest recorded lane carrying a session identity supplies the existing session handle on `--resume-prompt` (a dispatch lane in any state, or a resumable daemon lane), the folded phase ledger supplies the completed-phase position, the adapter's declared capability decides attach-and-continue versus re-entry, the verified economics records supply the persisted restart count, the atomic dispatch claim supplies the lease, the composition's lane owner facts and the store supply the durable lane record, the injected delay binds the real timer for the fence wait, the tracker ladder, and the terminate grace, the composition binds the terminate process-tree seam, the composition guarantees the adapter's own capability declaration reaches the engine — an absent declaration is filled from the adapter's exported constant and a present one is never overridden, so a resolved opencode override and the implementation that reads it cannot diverge — the composition supplies the `pm` agent identity, the resolved binding, the `ticket-<REF>` title, and the resolved base branch, and `coordinator.kill-grace` supplies the terminate grace. The evidence-gate runtime is composed once over the same store and identity resolver, so `dispatch attempts`, `dispatch dual-run summary`, `dispatch dual-run resolve`, and `dispatch handover [--revert]` run in the shipped CLI.

Every dispatch-flow process is started with a fixed argv and no shell, and no script path appears in the flow (API-7, NFR-5). The static invariant is the named package script `check:no-shell` (`bun run scripts/checks/no-shell-dispatch.ts`), which scans a declared dispatch-flow surface file list — the four operator query surfaces, the per-stream artifact sink, and the adapters-layer push seam included — with an empty allowlist and four named rules — a script-path literal, a `shell: true`, a shell-capable child-process import or call, and a child-process `spawn` without a literal `shell: false` — and is also discovered by `bun test` through its own suite.

The daemon lane seam supplies `createLaneLaunchPlanner`: a pure planner that returns the lifecycle prompt and only the declared environment variable names, resolving no secret value and reading no parent environment. It composes `createLaneExecutor` over the selected session port and execution-environment descriptor, so a daemon can claim, start, record, observe, collect, and resume lanes. An unavailable planner or declared capability gap leaves the daemon in honest `supervise-only` mode.

The lane seam is factory-proven: the daemon composition composes it when a lane composition is supplied, and the daemon-lane conformance suite drives the planner, executor, and daemon-path attempt record. The production composition mounts the daemon family without a lane composition, so supplying that seam remains resident-daemon production scope (GH-238); this feature proves the seam and the daemon-path attempt producer, not a production daemon that launches lanes.

The CLI production daemon composition additionally injects the resident-daemon
landing-pass duty: the injected landing-pass duty is called by the daemon
runtime on the existing `daemon.heartbeat-cycle` cadence (default `60000` ms,
guard identical to `detectEffects`). One bounded pass enumerates at most
`STATUS_SOURCE_ITEM_LIMIT` (100) open delivery requests through
`listDeliveryRequests` and runs the landing pass for each open request whose
source ref maps to a change at folded state `pr` at the request
`sourceHeadSha`. Under the typed `landing.engine-owned` flag (default false)
the pass writes a shadow `merge.landing-decision` record only; with the flag
true a ready change lands through the delivered merge transaction, a gate change
wakes once through the owner-audience question `q-landing-<changeRef>-<headSha12>`
with no loop-cycle publication, and a held change hands off to the held-landing
evaluator. The composition computes `mergeCodePath` `present` when the landing
pass is composed, while daemon modules import no merge execution: the runtime
injects the callback and adds no merge import edge. `lane.ci-wait` (default
`1800000` ms) bounds only the `verify gates --head` sync-tail CI read window;
push performs no bounded CI wait and no budget wait, so a pending CI at `pr` is
recorded `held` with `ci-not-green` and a later green is evaluated within one
60000 ms cycle with no session, operator, supervisor or external timer.

The daemon path hands the same lane observation and collection evidence to `recordDaemonDispatchResult`, which derives the outcome and token through the same shared classifier and truth derivation, builds the same comparison and corroboration records, and appends exactly one attempt record through the same ledger. `recordDaemonDispatchResult` consumes the derivation's own `corroborationArm`, so a daemon-driven attempt inherits arm-aware corroboration without re-deriving it, and the daemon path inherits the tracker-done `merged` arm, the artifact `partial` arm, and the retired ledger no-work arm. A daemon-driven attempt therefore agrees with a one-shot dispatch over the same evidence, and a replay or resume of the same attempt appends no second record.

A one-shot `dispatch <ref>` works from state alone with no daemon, no socket, and no resident process.

## Parity proof boundary

The offline parity battery replays all eleven result classes through the real command path and the real derivation, and it proves the admission interleaving, the recorded-attempt resume, the tracker ladder, the terminate contract, the in-process loop, the spawn identity, the no-shell invariant, and the `pr-open` parity precondition with its ensure-push act (the battery's `push-parity` registry group). It proves the contract, not the world outside it. The machine-checked source of the boundary is the permanent fixture constant `PARITY_PROOF_BOUNDARY` (`tests/fixtures/dispatch/parity/evidence.ts`); this page publishes the same list, and neither a change artifact nor the test plan is a source.

**Proven (nine, in declared order):** `claim`, `lane`, `spawn`, `ladder`, `terminate`, `loop`, `class-coverage`, `no-shell`, `push`.

**Not proven (six, in declared order):** `live-opencode`, `live-provider`, `os-termination`, `real-lifecycle-outcome`, `cross-process-race`, `long-run-outage`.

The not-proven list is deliberate. The battery does not prove live opencode behaviour (a real session's resume after a real process exit, real stdout framing, real prefill timing), live provider behaviour (real reads, throttling, authentication failure shapes), OS-level process-tree termination of a real child and a real escaped runtime — it proves the terminate contract and the exact-identity selection over the injected process-tree double, not kernel signal delivery — a real lifecycle-agent outcome or a real merge, cross-process race freedom beyond the state store's fence guarantee (the two-invocation interleaving is deterministic, not an arbitrary OS schedule), or long-run retry behaviour under a real 30-second outage (the injected delay advances a virtual clock). The `push` surface is proven over the injected runner: a real network push over the checkout's ambient credential chain and the provider's real head-read timing stay not-proven, which is why the parity live proof is the declared post-merge live verification — the first two consecutive natural dispatches after the change's merge must each end with the local head equal to the pull request's head at the `pr-open` classification, parity evidence present, recorded by the CEO/owner lane; a divergent classification surfaces as the typed push failure, never silently.

Whole-change parity means the eleven classes and the shell's supervision semantics are reproduced by the typed lane, which invokes no shell and no script path; the shell entry points stay on disk as the documented fallback and their retirement is a separate owner act.

## Bash fallback

`scripts/lib/dispatch-authority.sh` reads the derived authority document as a plain file with ordinary shell tooling. It performs no typed CLI invocation, PATH lookup, network, or model call. `deliver-ticket.sh`, `batch-deliver.sh`, `pm-liveness.sh`, and `ceo-loop.sh` source it at startup.

The resolver resolves the **clone state root** before locating the document: the host root comes from the environment override first, then the repository-local default, then the home default, and the repository root is `<host root>/projects/<clone key>` with the key read from the clone identity marker in the git common directory. The document therefore sits at `<clone state root>/documents.<workspace>/dispatch-authority.json` and the resolver's search bound stays `-maxdepth 2`; widening the search instead of resolving the root would make the fallback read the pre-migration host-root document and stay permanently `dual-run`. An absent marker, an absent repository root, or a document placed at the old host-root location resolves to `dual-run` exactly as before.

The typed side writes and reads the same derived view under the same repository root: the production dispatch state root is the policy-derived clone state root, so the engine and the fallback agree about where authority lives.

- In `dual-run` the scripts behave as before: same arguments, outputs, exit behavior, and no deprecation pointer.
- In `authoritative` they print a bounded deprecation pointer on stderr naming `dispatch <ref>` and `dispatch handover <repo> --revert`, and they remain executable as fallback.
- The fallback gains no parity enforcement: the `pr-open` parity precondition and the bounded ensure-push act are typed-lane behavior, a fallback `pr-open` summary makes no parity claim, and an operator choosing the fallback owns the head check the typed lane performs by construction ([Engine-first Delivery Operations](../../guides/engine-first-operations.md)).
- When the authority view is absent, unreadable, malformed, or torn, the resolver reports `dual-run`; a missing or broken typed installation never breaks the bash stack.

## Error identities

The `dispatch` error kind carries seven rows; five are non-retryable with consequence `not_landed`, and two are retryable — the transient `dispatch.resume-parked` pre-session refusal and the `dispatch.resume-not-started` not-observed answer:

| Code | Category | Projection | Exit | Meaning |
|---|---|---|---|---|
| `dispatch.session.spawn-failed` | user | user-validation | 1 | The dispatch failed before a session existed. A harness or process spawn failure keeps its recorded attempt and carries the underlying harness failure `kind` and `code` in `data.error.detail`, plus `field` when the failure carries one; a lane-worktree provisioning or resume-verification refusal names the worktree and the failing step and records no attempt. |
| `dispatch.restart-budget-exceeded` | user | user-validation | 1 | Restart admission was refused on an existing lane. |
| `dispatch.resume-uneconomical` | user | user-validation | 1 | Resume admission was refused on an existing lane. |
| `dispatch.state-unverified` | platform | platform-provider | 2 | Dispatch truth could not be read, so no verdict was derived. |
| `dispatch.resume-parked` | transient | platform-provider | 2 | A resume or a re-dispatch was refused because the lane's standing peak park (`peak-window`, `quota-exhausted` or `balance-below-floor`) has not expired. The bounded summary names the park's cause and `until` (absent as a classified wait for `balance-below-floor`); the remediation is to resume after the recorded `until` or the operator top-up. Nothing is written — no session, no park, no event — and `lanes` and `board` keep showing the lane parked. |
| `dispatch.multi-repository-unsupported` | user | user-validation | 1 | The work item's plan declares two or more member repository keys. The dispatch refuses by name after one bounded local plan read, before the claim; nothing is appended and the main checkout is not used. |
| `dispatch.resume-not-started` | user | user-validation | 1 | A resumed iteration was answered before the resumed run's start was observed — `lane.resume-start-bound` expired with no run start later than the reference instant, or the run source could not answer. The answer is `partial` / `premature-end` with exactly one attempt record and no terminal lane record, carrying one closed reason (`not-started` or `activity-unobservable`) in the envelope's `detail.reason` with `detail.kind: "dispatch"`. It never retries, forces no fresh spawn, consumes no restart ordinal, and leaves the lane `active` for a later resume. |

Every dispatch failure resolves by exact code; no kind-only dispatch discriminant is assumed to resolve to one row. Prose is never identity, and no dispatch path exits outside `{0, 1, 2}`.

The read side adds no row either: `dispatch attempts` maps its malformed request, unresolvable active reference, and unresolvable identity to `input.value.rejected` (`kind: "input"`, exit 1), keeps the failing `state.*` identity for an unreadable store (`kind: "state"`, that row's projection), and treats a verified empty history as success. The exit always follows the row: `state.permission.denied` projects `user-validation` at exit `1`, and the platform state rows map to exit `2`. No `attempts.*` identity is declared, emitted, or documented; a document that names one is stale.

The operator queries add no row either. `no-lane`, `no-log`, `capability-gap`,
`session-unknown`, `no-message`, and `unreadable` are data facts on the answer
payload, not error identities; a malformed or missing reference, an unexpected
extra positional, an invalid `--tail` value, an unknown `stop` cause, an
`--until` on `owner-hold`, a missing required `stop` end, and `--all` with a
`<ref>` are the delivered
`input.value.rejected` decided before any runtime call; a lane store that
cannot be read keeps the store's own typed `state.*` identity at that row's
projection, never a fabricated `absent`, `false`, or `no-log`; and `dispatch stop`
refuses a lane that is not running with the delivered
`queue.precondition.unmet` and adds no row of its own.

The admission refusals and resolve failures reuse delivered identities, with two registered exceptions. A standing park that has not expired is the registered `dispatch.resume-parked` row, and a multi-repository work item is the registered `dispatch.multi-repository-unsupported` row. An admission refusal otherwise carries an existing `provider`, `config`, `input`, or `queue` identity (the admission table above); the nomination refusal reuses the profile resolve identities (`provider.profile.absent`, `provider.profile.invalid`, `provider.profile.capability-denied`, `provider.profile.unavailable`) and adds no identity of its own; the unbound-seat coverage refusal reuses `provider.profile.invalid` with its facts in the bounded `error.summary` and no `detail` member, so its row, envelope, and remediation are the delivered ones; a resolve store failure carries the failing `state` identity with `kind: "state"`; and an absent divergence identifier is `input.value.rejected` with `kind: "input"`. The engine's local result error-kind union admits the existing `provider`, `config`, and `dispatch` kinds; `DOMAIN_KINDS` is unchanged.

The lane record, the terminate result, the restart loop, the tracker ladder, and the parity battery add no identity either. A missing terminate capability reuses the delivered `harness.capability.gap`, a durable `dispatch.lane` record is state, not an error identity, and no domain kind, error row, or projection moves.

## Bounds and configuration

| Bound | Value |
|---|---|
| Attempt records retained per verified read | 5,000 |
| Attempts page | 20 default, 1 minimum, 100 maximum (`--limit`, canonical decimal) |
| Attempt rows beside a human truncation line | 37 |
| Machine `data` | 65,536 UTF-8 bytes |
| Human output | 40 lines, 8,192 bytes |
| Log artifact file | 1,048,576 bytes, enforced by segmentation |
| Log artifact retained files per reference | 2, newest by name; older removed best-effort |
| Log artifact family per reference | 2 × 1,048,576 bytes |
| `log` tail | 50 default, 1..500 canonical decimal |
| `log` human selected lines | 200 |
| `log` human output | 32,768 bytes |
| `is-delivering` ref list | 20 |
| Transcript read cap | 262,144 characters |
| Owner start-instant tolerance | 5,000 ms |
| Lane records retained per verified read | 5,000 |
| Lane-push records retained per verified read | 5,000 |
| Lane-push record payload | 512 UTF-8 bytes, single-line members, identifiers and full-hex SHAs only |
| Lane-sync records retained per verified read | 5,000 |
| Lane-sync record payload | 1024 UTF-8 bytes, identifiers, refs, and full-hex SHAs only |
| Open-sync candidate bound | `OPEN_SYNC_MAX_CANDIDATES` = 100 (the delivered `STATUS_SOURCE_ITEM_LIMIT`), one bounded provider open-request page |
| Seat list on the lane record and the read surfaces | 32 entries, with a counted `truncation` (`kept`, `omitted`) past the bound |
| Seat-verification entries | 64 per record and per read answer, with a counted truncation |
| Seat-verification strings | 200 bytes each for agent, seat, model, and variable |
| Seat-verification payload | 16 KiB |
| Seat-verification per-session group cap | 16 groups in first-appearance order, disclosed as `sessionCap` `{cap, kept, omitted}` |
| Seat-verification store read | at most one bounded, read-only identity-only projection per qualifying write moment and per `dispatch status` answer; the 512-row message window |
| Seat-verification walk | at most 1,024 sessions, with a counted `walkTruncation` (`bound`, `read`, `omitted`) past the bound |
| Seat-binding records retained per verified read | 5,000 |
| Sync fetch child timeout | 60 000 ms default, one attempt, no retry |
| `behind` read | at most one bounded lane-sync family read per operator answer, taken only when a listed lane has a worktree path, and at most two bounded local read-only git invocations per lane |
| Worktree recovery and reuse git invocations | with W the number of worktrees registered in the clone (one `rev-parse --absolute-git-dir` read per `git worktree list` entry) and b = 1 when a reuse resume is on a delivery branch (else 0), at most 7 + W + 2 local git invocations on a missing-worktree recovery resume (including `addWorktree` and the restored HEAD verification) and at most 6 + W + b + 2 on an existing-worktree reuse resume (including the reuse verification), where the extra 2 are one merge-base read and one show for the lock-class table used by the commit fence, counted through the injected git child runner (`gitChildRunner`), with no new poll loop, timer or spawned process outside the injected git seam; cleanup issues only its dirty-refusing `removeWorktree` seam invocation |
| `last_message` | 512 characters, single line, redacted |
| `data.error.detail` | 256 characters, identifiers only, single line |
| Envelope-root `detail.holder` | 128 characters, identifiers only, single line |
| Evidence references per record | 16 |
| Evidence references reserved ahead of the slice | 10 at most (six delivered disclosures plus at most two lane-push references plus at most two sync references) |
| Divergence resolution note | 240 characters |
| Unresolved divergence ids in a summary | 20 |
| Evidence classes | `pilot`, `controlled-proof`, `smoke`, `fixture` |
| Exposure floor | 20 counted dispatches or 7 consecutive UTC dates |
| Tracker retry ladder | 5 attempts; waits `min(2 000 ms * 2^(n-1), 30 000 ms)`; ≤ 30 000 ms added |
| Fresh-spawn title | `ticket-<REF>`, at most 64 characters, one token |
| Admission fence wait | bounded steps of at most 1 000 ms, cumulative ≤ `queue.lease-ttl` (90 000 ms default) |
| Terminate grace | `coordinator.kill-grace`, 20 000 ms default |
| Peak-pause stop grace | the smallest of the remaining profile grace deadline, `coordinator.kill-grace`, and the time to the effective window end |
| Lease renewal cadence | `min(lane.liveness-interval, queue.lease-ttl / 2)` |
| Post-collection park re-read withhold | the applied grace plus one observation cadence (50 000 ms declared), stepped at the renewal cadence with one renewal before each step — two 30 000 ms steps, so 60 000 ms at the defaults |
| Peak wait observations | one delivered liveness cadence per observation, at most one lease renewal per renewal cadence |
| Ensure-push child timeout | 60 000 ms default, injectable through the seam options, no new configuration key |
| Restart bound | `lane.restart-budget`, 3 default |
| Environmental readmission bound | `DISPATCH_MAX_ENVIRONMENTAL_READMISSIONS`, 2 default; a re-admission consumes no restart ordinal, appends no `economics.restart` and is not bound by `lane.restart-budget` |
| Environmental load threshold | `lane.environmental-load-threshold`, finite number greater than `0`, `4` default; eligible when the absolute 1-minute host load average is strictly below it (or the cool-down elapsed) |
| Environmental cool-down | `lane.environmental-cool-down`, integer milliseconds greater than `0`, `300000` default; eligible when elapsed since the stop |
| Liveness cadence | `lane.liveness-interval`, 30 000 ms default |
| Resume start bound | `lane.resume-start-bound`, integer milliseconds greater than `0`, 120 000 ms default |
| Resume start wait | at most `ceil(bound / cadence)` waits and `ceil(bound / cadence) + 1` run-column reads at the observation cadence — four waits and five reads at the defaults |
| Resume observation | one bounded read of the recorded session row's run-lifecycle columns per `lane.liveness-interval` cadence until the run's observed end; zero network calls, zero extra process starts, zero new record kinds |
| Stall ladder on a resumed iteration | entered only after the run's start is observed and behind the park withhold; from that entry at most 80 000 ms on a terminate-capable composition that composes the act (hold 30 000 + grace 20 000 + one post-act re-read 30 000), and at most 30 000 ms where no act is available or composed; the 60 000 ms withhold is shown separately and is not part of this wait |
| Lane cap | `lane.max-concurrent-lanes`, positive integer, 1 default; refuses a disjoint lane only when the claim is composed without a live-scope reader, and stays the resource bound for overlapping admission |
| Declared budget | `lane.min-paid-balance-per-lane` (floor, non-negative integer, 0 default) and `lane.paid-balance` (non-negative integer in minor units, absent default) |
| Sync CI read window | `lane.ci-wait`, non-negative integer milliseconds, 1 800 000 ms default (`1800000` ms); it bounds the `verify gates --head` sync-tail CI read window, while push performs zero bounded CI wait and zero budget wait within `lane.ci-wait` or `merge.held-landing-budget` |
| Daemon landing duty cadence | `daemon.heartbeat-cycle`, integer milliseconds, `60000` ms default; the injected landing-pass duty runs on the same cadence guard as `detectEffects` |
| Daemon landing enumeration bound | `STATUS_SOURCE_ITEM_LIMIT` = 100 open delivery requests read through `listDeliveryRequests` |
| Daemon `mergeCodePath` | `present` when the CLI production daemon composition injects the landing pass, `absent` otherwise; daemon modules import no merge execution |
| Lane worktree path | `<worktree-root>/<cloneKey>/<ref>`; the default root is `<hostRoot>/worktrees` (explicit `lane.worktree-root` roots also nest `<root>/<cloneKey>/<ref>`), and a recorded path remains authoritative |
| Worktree provisioning steps | the gate temporary directory, then lockfile install, then workspace gate build |
| Worktree provisioning child timeout | `lane.provisioning-bound` (integer milliseconds greater than `0`, default `120000` ms / `120 000` ms), applied as the per-child-step bound for both install and build children; default worst case about 2 x bound plus worktree add (~240 s default) |
| Lane worktrees per work item | 1 per active lane — resume reuses the recorded worktree across the lane's attempts; a closed-out lane's worktree is removed, and the reference's next lane provisions a fresh one |

Configuration reuses the delivered harness branch and the `lane` policy keys:
`lane.liveness-interval` (default `30000` ms) is the liveness cadence,
`lane.restart-budget` (default `3`) is the restart bound,
`lane.max-concurrent-lanes` (positive integer, default `1`) is the per-repository
lane cap that decides admission only when no live-scope reader is composed,
`lane.min-paid-balance-per-lane` (non-negative integer in minor units,
default `0`) and `lane.paid-balance` (non-negative integer in minor units, absent by
default) are the declared budget, and `lane.ci-wait` (non-negative integer
milliseconds, default `1 800 000` ms) is the `verify gates --head` sync tail's
bounded CI read window;
`lane.resume-start-bound` (integer milliseconds greater than `0`, default
`120 000` ms) bounds a resumed iteration's wait for its run's start and never
alters the observation cadence;
`lane.provisioning-bound` (integer milliseconds greater than `0`, default
`120 000` ms, shipped default `120000`) bounds each of the install-dependencies
and build-gate-prerequisites child steps of a fresh provisioning attempt (the
bound is per child step, not per attempt, with a default worst case of about
2 x bound plus worktree add, ~240 s); a non-integer, zero, or negative value is
`config.value.invalid` naming `lane.provisioning-bound`, while a non-number value
is refused at the schema layer as `config.value.invalid` without a leaf key
(branch-named);
`lane.environmental-load-threshold` (finite number greater than `0`, default
`4`) and `lane.environmental-cool-down` (integer milliseconds greater than `0`,
default `300000`) govern the environmental gate stop's eligible-at condition
(GH-596, TDR-0097), with invalid values refused `config.value.invalid` naming
the key;
`lane.worktree-root`
(absent means the managed `<hostRoot>/worktrees` default, with every placement
nested `<worktree-root>/<cloneKey>/<ref>`) and `lane.disable-worktrees`
(absent or `false` keeps worktree lanes on) declare the worktree lane;
`lane.disable-peak-pausing` (absent or `false` keeps automatic pausing on, `true`
composes no in-flight watch) declares the pausing escape, and a non-boolean value
is the delivered configuration refusal naming the key
([Configuration Layer](feature-config-layer.md)). The watch is composed only for a
harness that declares the terminate operation, so a terminate-less harness
composes none even with pausing enabled. The machine read therefore keeps exactly
two mode values: `window-watch` when automatic pausing is enabled and the harness
declares the terminate operation, and `iteration-start-gating` otherwise. All are
resolved from the typed configuration branch and read as policy data, and all
stay unset by default: their effective defaults are derived at the consumption
seam, not declared as shipped values. The terminate grace borrows
`coordinator.kill-grace` (default `20000` ms) because it is a signalling grace
with identical semantics, the fence wait is bounded by `queue.lease-ttl`
(default `90000` ms), and the lease renewal cadence derives from
`lane.liveness-interval` and `queue.lease-ttl`. A lane cap above `1` with
`lane.disable-worktrees: true` is the delivered configuration refusal naming
`lane.max-concurrent-lanes`. Dispatch introduces no other
configuration key and reads no
ambient environment outside the injected harness descriptor, the credential seam,
and the provisioning child's inherited `PATH` — which the worktree's dependency
binaries lead. The in-process loop consumes the dispatch lane's own
`lane.restart-budget`; `coordinator.restart-budget` governs coordinator
supervision and is not consumed by dispatch.

The delivered state read verifies the JSONL ledger once. The attempt fold retains the newest 5,000 attempt records and declares the omitted count as `truncation: { bound, omittedRecords }`, so the bound is enforced on the returned evidence set rather than by a store-side scan limit. A truncated read is declared and makes eligibility unverifiable rather than eligible, and summary and handover evaluation make no model or provider call.

## Quality evidence

The enduring coverage map is the [dispatch engine test specification](../../quality/test-specs/test-spec-dispatch-engine.md). The principal suites are the dispatch truth-derivation, token-closure, liveness, watch, evidence, gate, handover, clean-accrual, conditions-projection, handover-conditions, resume, identity, admission-preflight, admission-read-mapping, admission-diagnostics, delivered-evidence-divergence, resolve-diagnostics, bash-fallback, help, daemon, production-composition, bounds, and controlled-proof suites; the GH-347 parity battery is covered by the parity admission, lane-resume, tracker, stall-loop, spawn, no-shell, and battery suites under `tests/conformance/dispatch/`, with the whole-battery registry in `tests/fixtures/dispatch/parity/cases.ts` and the permanent proof boundary in `tests/fixtures/dispatch/parity/evidence.ts`; the GH-386 parity precondition is covered by the parity-push suite under `tests/conformance/dispatch/` and the push-parity and push-evidence suites under `tests/behaviour/` and the push-envelope suite under `tests/structure/` (the act contract, the evidence reservation under an overflowing slice, the envelope block's presence rule and bound, and the no-shell sweep over the push seam); the GH-354 operator surface is covered by the operator grammar, status, is-delivering, log, message, artifact-persistence, posture, and answer-matrix suites under `tests/conformance/dispatch/`, the artifact-writer, log-bounds, message-composition, transcript, and latency suites under `tests/behaviour/`, the composition suite under `tests/structure/`, and the contract-invariance, seam-identity, proof-boundary, and test-isolation checks under `tests/checks/`; the no-shell invariant is the `no-shell-dispatch` check suite and the named `check:no-shell` package script; the fleet row's additive fields and read-time evaluation are covered by the repos handover-gate, repos-list-contract, projects-flat-alias, engine-first-cross-surface, and engine-first-no-flip suites; the attempt read side and the extended resolve result are covered by the attempt reference, contract, bounds, scope, refusals, and digest suites, the resolve-result and divergence-count suites, and the attempts taxonomy, count-rule, composition, additive-stability, and test-isolation suites; `pnpm check:help` and the aggregate `pnpm check` cover the registration and conformance surfaces. The worktree-per-lane foundation is covered by the default-mode production suite (`dispatch-production-worktree`: provisioning, detached placement, the lane's phases in the worktree, the resume and terminal-record arms, the post-landing deferral, the sweep closure and the end-to-end merge → closeout over real repositories), the lifecycle fixture suites (`dispatch-worktree-lifecycle`, `git-adapter-worktree-seam`, `git-adapter-worktree-enumeration`, `host-index-worktree-pin`, `dispatch-resume-economics`, `dispatch-gate-evidence`), the worktree-removal and deferral suites (`closeout-worktree`, `merge-production-composition`), the seam house-style invariant (`tests/checks/worktree-seam-house-style.test.ts`: no shell, no force, no network, one git call per refusal), and the paired `dispatch status` goldens (`status-worktree.txt` for a worktree lane and `status-context-less.txt` for the exception shape, whose delta is exactly the worktree line). The lane's own push is covered by the lane-push command, resolution, record, and cause suites, the ticket's AC-1 and AC-2 fixtures over a real temporary checkout and a keyed fake remote, the classification fold suite (its equal-heads arm asserting zero engine push invocations and `push:clean` beside `lane-push:pushed`), the `dispatch status` lane-push projection suite with its `status-lane-push.txt` golden, the answer-bounds structure suite, and the two-product-surface check (`lane-push-surfaces`), with the seam-level class table as additive cells in the push-parity suite. All run under `tests/behaviour/`, `tests/structure/`, `tests/checks/`, `tests/golden/`, `tests/conformance/dispatch/`, and `scripts/.tests/`.

The GH-420 admission refresh, `providerObservation` status summary, subscription-only profile admission (the committed preference chain `[delivery, subscription, paid]` nominating `subscription` at paid-only-window instants) and preserved preflight order are covered by the provider-observation, quota-headroom, projection, admission and status suites, with `tests/behaviour/dispatch-admission-preflight.test.ts` remaining green and no duplicate preflight added.

The dispatch-owned peak watch and the operator stop are covered by the behaviour suites `dispatch-peak-parity`, `dispatch-peak-watch`, `dispatch-peak-episode`, `dispatch-peak-stop-grace`, `dispatch-peak-preservation`, `dispatch-peak-recovery`, `dispatch-peak-resume`, `dispatch-peak-standing-park`, `dispatch-peak-nomination`, `dispatch-peak-isolation`, `dispatch-peak-owner-hold`, `dispatch-peak-result`, `dispatch-peak-surfaces`, `dispatch-peak-mode`, `dispatch-peak-setting`, `dispatch-peak-spend`, `dispatch-peak-byte-identical`, `dispatch-peak-determinism`, `dispatch-peak-production`, `dispatch-peak-lease-park`, `dispatch-lease-liveness`, `dispatch-stop`, `dispatch-stop-cause`, `dispatch-stop-refusal`, `dispatch-stop-safety`, `dispatch-stop-handoff`, and `dispatch-stop-race`, whose production-composition stop coverage runs in `dispatch-production-worktree.test.ts` (a live lane with no queue entry, both canonical `--until` forms, the bogus ref's identity refusal, a queued ref with no lane, a rejected harness configuration, and a standing operator park consumed with no second park), with the enduring coverage map in the [dispatch engine test specification](../../quality/test-specs/test-spec-dispatch-engine.md).

The lane lease, the declared-path overlap admission, the cap, the declared budget, the sync tail, the `behind` fact, the failed-run worktree cleanup, and the multi-repository refusal are covered by the behaviour suites `queue-lane-lease`, `queue-lane-lease-read-cost`, `dispatch-lane-cap`, `dispatch-lane-cap-atomicity`, `dispatch-lane-overlap-admission` (including the GH-585 concurrent offline resume, deterministic core-seam interleaving, resumed overlap refusal, lease-record and declared-scope unreadable, claim-level tear retry, production lane-resolution retry and pre-fence scope-resolution retry cases), `dispatch-lane-budget`, `dispatch-lane-sync-admission`, `dispatch-lane-sync-per-ref-acceptance`, `dispatch-lane-sync-record`, `dispatch-lane-sync-fold`, `dispatch-sync-command`, `dispatch-sync-bounds`, `dispatch-sync-tail`, `dispatch-sync-tail-refusals`, `dispatch-sync-gate-verdicts`, `dispatch-sync-reentry`, `dispatch-sync-real-git`, `dispatch-status-behind`, `dispatch-failure-worktree-cleanup`, `dispatch-multi-repository`, `git-fetch-seam`, `git-fetch-seam-real-git`, `config-lane`, and `board-repository-cap`, and by the conformance suite `dispatch-operator-behind-posture`, with the enduring coverage map in the [dispatch engine test specification](../../quality/test-specs/test-spec-dispatch-engine.md).

The seat binding and the store pivot are covered by the behaviour suites `seat-binding-set`, `seat-binding-admission`, `seat-binding-spawn-env`, `seat-binding-hostile-env`, `seat-binding-pivot`, and `seat-binding-status-basis`, the goldens `dispatch-status-seats` and `lanes-seat-bounds`, the structure suites `harness-seat-binding-config`, `harness-seat-binding-roster`, and `harness-environment-marker`, and the checks `harness-seat-binding-invariant`, `seat-binding-boundary`, `seat-binding-evidence-bounds`, `seat-binding-privacy`, and `seat-binding-vocabulary`, with the enduring coverage map in the [dispatch engine test specification](../../quality/test-specs/test-spec-dispatch-engine.md).

The resume binding, its bound, its attempt member, and its operator fact are covered by the behaviour suites `dispatch-resume-observation-rules` (the pure decision table), `dispatch-resume-observation-core` (the run path over the injected observation seam), `dispatch-resume-observation` (the composed program), `dispatch-resume-start-bound` (the bound, its wait and read budget, and the two not-observed arms), `dispatch-resume-recovery` (the one worktree recovery arm), `dispatch-attempt-observed-run` (the attempt member's presence and absence totality), `dispatch-status-session-activity` and `dispatch-operator-activity-opencode` (the status fact over the injected and the real reader), the golden suite `dispatch-status-session-activity` with its `status-session-activity-idle.txt` and `status-session-activity-working.txt` files, and the source-level no-wall-clock structure suite `dispatch-resume-clock`. The resumed-iteration ladder cells extend `dispatch-parity-stall-loop`, `dispatch-parity-lane-resume`, and `dispatch-peak-resume`, whose fresh-spawn control cells stay unchanged, and the transcript reader's run facts extend `dispatch-operator-transcript-opencode`, with the enduring coverage map in the [dispatch engine test specification](../../quality/test-specs/test-spec-dispatch-engine.md).

## Related

- [CLI Entrypoint and Self-Description](feature-cli-entrypoint.md) — the prompt-required composition that includes `dispatch`.
- [Result Contract and Error Table](feature-result-contract.md) — the envelope, the seven dispatch rows, and the exit projection.
- [Harness Adapters](feature-harness-adapters.md) — the session port with its optional `terminate`, both delivery adapters, the spawn title rendering, and the shared classifier.
- [Resident Dispatch Daemon](feature-resident-daemon.md) — lane supervision and the daemon-side attempt-record producer; a composed supervision claim belongs to this admission family.
- [Provider Peak Pausing](feature-peak-pausing.md) — the admission nomination the engine records, the dispatch-owned watch over the lane it started, and the window-end recovery the daemon routes through this engine's restart budget.
- [TDR-0077 — Dispatch-owned window watch](../../decisions/TDR-0077-dispatch-owned-window-watch.md) and [TDR-0078 — Lease heartbeat amends TDR-0050](../../decisions/TDR-0078-lease-heartbeat-amends-tdr-0050.md) — the watch contract, the `dispatch stop` rules, and the lease renewal that keeps a parked lane single-flight.
- [Scheduling Engine](feature-scheduling-engine.md) — the lane lease dispatch claims and releases, the per-lane fold, the free-slot readiness arithmetic and precedence capacity, and the holder-naming refusal.
- [Session Lifecycle Economics](feature-session-lifecycle-economics.md) — the restart-budget gate, resume-economics admission, the terminate contract, and the `economics.restart` record the loop appends.
- [Verify Change and Exit Taxonomy](feature-verify-change-and-exit-taxonomy.md) — the delivery-result vocabulary and the verify-change comparison baseline.
- [Dispatch reference page](../../planning/oss-tooling/milestones/m1/commands/dispatch.md)
- [Attempt read-side reference page](../../planning/oss-tooling/milestones/m2/commands/attempts.md)
- [Engine-first Delivery Operations](../../guides/engine-first-operations.md) — the operator routine over these surfaces: the daily loop, reading the gate and the fleet row, flip and reversal, and the shell fallback.
- [Repositories and the Host Overview](feature-projects.md) — the `clones list` row (with its `repos list` alias) that hosts the read-time gate evaluation, and the host-index registration pinned to the main checkout.
- [Closeout Transaction](feature-closeout.md) — the merge-confirmed, sweep-before-removal closeout of a lane's worktree.
- [TDR-0031 — Engine-first evaluation surfaces](../../decisions/TDR-0031-engine-first-evaluation-surfaces.md)
- [Tracker Credential Provisioning](../../guides/tracker-credential-provisioning.md) — the declared truth-read reference and its four source styles, the explicit `gh` export bridge, and rotation guidance.
- [TDR-0015 — Dispatch handover gate operational semantics](../../decisions/TDR-0015-dispatch-handover-gate-operational-semantics.md)
- [TDR-0019 — Dispatch admission credential preflight](../../decisions/TDR-0019-dispatch-admission-credential-preflight.md)
- [TDR-0020 — Dispatch divergence recording and resolution](../../decisions/TDR-0020-dispatch-divergence-recording-and-resolution.md)
- [TDR-0005 — Delivery result enum and CLI exit taxonomy](../../decisions/TDR-0005-delivery-result-enum-and-cli-exit-taxonomy.md)
- [TDR-0010 — Dispatch session classification token projection](../../decisions/TDR-0010-dispatch-session-classification-token-projection.md)
- [ADR-0008 — Harness adapter contract](../../decisions/ADR-0008-harness-adapter-contract.md)
- [TDR-0016 — Additive harness streaming spawn seam](../../decisions/TDR-0016-harness-streaming-spawn-seam.md)
- [TDR-0026 — Queue lifecycle removal and single-flight](../../decisions/TDR-0026-queue-lifecycle-removal-single-flight.md)
- [TDR-0027 — Command failure envelope detail slot](../../decisions/TDR-0027-command-failure-envelope-detail-slot.md)
- [TDR-0049 — Dispatch-owned durable lane record](../../decisions/TDR-0049-dispatch-owned-durable-lane-record.md) — the lane kind, its fields, its ownership boundary, and recorded-attempt resume.
- [TDR-0050 — Dispatch atomic admission verdicts](../../decisions/TDR-0050-dispatch-atomic-admission-verdicts.md) — the in-claim same-ref/other-ref verdict, the no-renewal rule, and the bounded fence wait.
- [TDR-0051 — Harness terminate operation](../../decisions/TDR-0051-harness-terminate-operation.md) — the capability-gated terminate contract, its grace, and the exact-identity reap.
- [TDR-0052 — In-process bounded restart loop](../../decisions/TDR-0052-in-process-bounded-restart-loop.md) — the one-invocation loop, the stall ladder, and one terminal attempt record.
- [TDR-0097 — Environmental gate-stop readmission amends TDR-0052 C-1/DC-2](../../decisions/TDR-0097-environmental-gate-stop-readmission-amends-tdr-0052-c-1.md) — the scoped exception, active stop record, eligible-at condition, two-re-admission bound, blocker publication, and non-restart accounting.
- [TDR-0088 — Stall ladder on a resumed iteration](../../decisions/TDR-0088-stall-ladder-resumed-iteration-amends-tdr-0051-tdr-0052.md) — the ladder's admission on a resumed iteration, its entry anchor, the act-is-not-an-end rule with the single post-act re-read, the completed-session routing, and the park-path boundary.
- [TDR-0053 — Total derivation ladder and corroboration](../../decisions/TDR-0053-total-derivation-ladder-and-corroboration.md) — the total order, the pm-notes artifact fact, and arm-aware corroboration.
- [TDR-0054 — Dispatch spawn identity, title, and prompt](../../decisions/TDR-0054-dispatch-spawn-identity-title-and-prompt.md) — the `pm` identity, the `ticket-<REF>` title, and the built lifecycle prompt.
- [TDR-0058 — Dispatch session-output artifacts and the transcript read seam](../../decisions/TDR-0058-dispatch-session-output-artifacts-and-transcript-read-seam.md) — the per-ref per-stream artifact family, its write and tear rules, the two-file family bound, and the capability-gated transcript read.
- [TDR-0076 — The engine-side ensure-push is the dispatch engine's first remote-write act](../../decisions/TDR-0076-engine-ensure-push-first-remote-write.md) — the parity precondition's bounded fast-forward push before `pr-open` derives, its bounds, and the typed push-failure row.
- [Lane-push reference page](../../planning/oss-tooling/milestones/m4/commands/push.md) — the prompt-required `push <ref>` command: grammar, branch resolution and its refusals, the act, the record payload, the answer, and the closed refusal-cause table.
- [TDR-0079 — The lane pushes its own last evidence commit](../../decisions/TDR-0079-lane-push-amends-tdr-0076.md) — the session-side act as a typed product surface, the one durable record kind, and the ensure-push as the declared backstop.
- [Sync reference page](../../planning/oss-tooling/milestones/m4/commands/sync.md) — the prompt-required `sync <ref>` and `sync --open` command: grammar, the fetch-and-merge act and engine re-sync budget, the record payload including the additive optional `trigger`, the answer, and the five lane answer values.
- [TDR-0080 — Lane lease amends TDR-0050 and TDR-0078](../../decisions/TDR-0080-lane-lease-amends-tdr-0050-tdr-0078.md) — the `worktree`-scope lane lease under the per-lane key, the per-`(repository, work item)` fold, the cap and budget admission, and the append-only sync merge on the merge seam.
- [State Layer](feature-state-layer.md) — the store the operator queries read and the `dispatch-logs.<workspace>/` artifact family's layout and posture.

**Change records:** `doc/changes/2026-11/2026-11-08--GH-239--dispatch-engine/` (the delivered engine), `doc/changes/2026-11/2026-11-10--GH-279--dispatch-credential-preflight/` (the admission preflight and delivered-evidence divergence), `doc/changes/2026-11/2026-11-11--GH-289--evidence-inspection/` (the attempt read side and the local-evidence resolve result), `doc/changes/2026-11/2026-11-12--GH-292--queue-lifecycle/` (the per-ref single-flight admission refusal and its envelope-root holder detail), `doc/changes/2026-11/2026-11-17--GH-293--engine-first-operations/` (clean accrual, condition projection, the handover outcome table, and the fleet read-time gate evaluation), and `doc/changes/2026-11/2026-11-18--GH-347--dispatch-core-parity/` (the durable lane, atomic admission, recorded-attempt resume, tracker ladder, terminate, the in-process loop, spawn identity, the total derivation, and the parity battery), and `doc/changes/2026-11/2026-11-19--GH-354--dispatch-operator-surface/` (the four operator queries, the lane view and advisory probe, the per-ref per-stream stdout artifact family, and the capability-gated transcript read), and `doc/changes/2026-11/2026-11-23--GH-386--push-pr-evidence-before-pr-open/` (the `pr-open` parity precondition with its bounded fast-forward ensure-push act, the identity-less lifecycle push failure row with the `push-parity-unmet` comparison reason, the `push:<verdict>` evidence references and the additive machine-envelope push block, and the `push` proof surface), and `doc/changes/2026-11/2026-11-23--GH-394--credential-owner-strategies/` (the declarable truth-read reference, the classified projection beside the trusted-refusal marker, and the preflight summary's source/reason/remedy rendering), and `doc/changes/2026-11/2026-11-25--GH-404--worktree-lane-foundation/` (the worktree-per-lane foundation: provisioning after the lease claim, the worktree-scoped lane environment, resume reuse, the lane record's worktree path, and the two `lane.*` worktree settings), and `doc/changes/2026-11/2026-11-27--GH-416--lane-pushes-own-evidence-commit/` (the lane's own typed push at `pr_creation`, the `dispatch.lane-push` record and its bounded read, the folded `lane-push:` evidence, the additive `lanePush` status fact, and the closed refusal-cause vocabulary), and `doc/changes/2026-11/2026-11-27--GH-412--parallel-lanes-lease-cap-sync/` (the `worktree`-scope lane lease and its per-lane fold, the lane cap and declared budget with the sync-iteration refusal, the worktree guard, the prompt-required `sync <ref>` command with the append-only merge and the `dispatch.lane-sync` record, the folded `sync:` evidence, the additive `behind` fact, the multi-repository refusal, and the per-lane closeout), and `doc/changes/2026-12/2026-12-12--GH-472--lane-admission-overlap-and-recoverable-fence/` (declared-path overlap admission with the pre-fence live-scope read and the fail-closed unreadable-scope rule, the per-requesting-ref sync budget, the bounded acquire-time state fence recovery with the fence verbs, and the failed-run worktree cleanup with the additive `created` and `error.provisioning` facts), and `doc/changes/2026-12/2026-12-15--GH-528--managed-worktree-root-and-scoped-local-state/` (managed `<root>/<cloneKey>/<ref>` placement under the default `<hostRoot>/worktrees` or an explicit `lane.worktree-root`, recorded-path authority, the committed lane-containment carve-outs and restated `.env` ask, the three local-state scopes exposed by `context scopes`, and per-change `.local` ignore, commit exclusion and closeout removal). The managed placement and containment are covered by the extended `state-scope`, `dispatch-worktree-lifecycle`, `dispatch-resume-recovery`, `dispatch-production-worktree`, `context-get-section`, `content-inventory` and `harness-lane-containment` suites, and the three-scope prompt convention by `seat-prompts-name-state`, and `doc/changes/2026-12/2026-12-16--GH-571--fresh-lane-provisioning-build-bound/` (the declared per-child-step `lane.provisioning-bound` provision bound, its elapsed time and timedOut-gated retry refusal summary, and the `queue.lease-ttl` above-worst-case guidance with the proposed post-provisioning renewal follow-up), each with the enduring coverage map in the [dispatch engine test specification](../../quality/test-specs/test-spec-dispatch-engine.md).
