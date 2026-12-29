---
# Copyright (c) 2025-2026 Juliusz Ćwiąkalski (https://www.cwiakalski.com | https://www.linkedin.com/in-juliusz-cwiakalski/ | https://www.x.com/cwiakalski)
# Apache-2.0 License - see LICENSE file for full terms
source: https://github.com/juliusz-cwiakalski/agentic-delivery-os/blob/main-tools/doc/guides/delivery-modes.md
ados_distribution: redistributable
id: GUIDE-DELIVERY-MODES
status: Active
created: 2026-07-07
owners: ["engineering"]
summary: "How to run ADOS autonomous ticket delivery in the two unattended modes — the autonomous CEO loop (Mode A: the typed `jaiship loop` family, with `ceo-loop.sh` as the retained fallback) and the manual batch (Mode B) — the component responsibilities, the AI-vs-script split, and the behavioral invariants that keep unattended delivery converging instead of burning tokens."
references:
  - "ADOS epic #95 — Autonomous-loop reliability"
  - "ADOS epic #117 — Loop tooling productization & safe CEO upstream"
  - "Absorbs #97 (loop concurrency), #99 (CEO merge-not-yield), #96 (log-progress liveness)"
  - "Downstream consumer: #118 (upstream the @ceo agent + opt-in gating + threat model)"
  - "Delivery vehicle: #142"
  - "Related change: GH-146"
links:
  related_changes: ["GH-435", "GH-146", "GH-148", "GH-185", "PDEV-514", "PDEV-516", "GH-180", "GH-280", "GH-286", "GH-288", "GH-348", "GH-365", "GH-436", "GH-417", "GH-542", "GH-573"]
  decisions: ["TDR-0002", "TDR-0056", "TDR-0057", "TDR-0095", "ADR-0015"]
---

# Delivery Modes

ADOS can deliver tickets unattended in two modes. Both wrap the same per-ticket
engine (`deliver-ticket.sh`) and the same 11-phase ADOS lifecycle
([change-lifecycle.md](change-lifecycle.md)). They differ in **who picks the
next ticket** and **who authorizes the merge**.

| | Mode A — Autonomous CEO loop | Mode B — Manual batch |
|---|---|---|
| **Trigger** | `jaiship loop start --foreground` (typed supervisor; `scripts/ceo-loop.sh` stays the retained fallback) | Human: `scripts/batch-deliver.sh GH-A GH-B …` |
| **Who picks tickets** | The `@ceo` agent (respects deps, priority, blockers) | The human (an explicit list) |
| **Tickets per run** | One at a time, many per CEO session | The provided list, sequentially |
| **Merge authority** | **The `@ceo` agent** — it is the approver and the merger (authority granted once for autonomous mode, not per-PR) | **The human** — the human approves (via the `approved` label); the batch script then rebases, waits for green quality gates, and squash-merges |
| **Concurrency** | Exactly one ticket in flight **per repo working tree** | Exactly one ticket in flight at a time (sequential) |
| **Best for** | Unattended delivery (overnight, weekend) | Curated batch with human review; addressing review feedback |
| **Backstop if a delivery outlives a session** | The Mode A supervisor (`jaiship loop`, or `scripts/ceo-loop.sh` on the fallback path) detects the stuck CEO and kill+restarts it; the in-flight delivery (if healthy) is joined, not raced | Human re-runs the same command (idempotent skip) |

> **Batch autonomy is intentionally bounded.** In Mode B, `batch-deliver.sh`
> never merges on its own — it only acts on a PR the human has explicitly
> approved. If you want unattended merges, you are in Mode A, not Mode B.

## Background

This guide exists because sustained autonomous dogfooding of an earlier
experimental loop spawned **~20 CEO agent sessions to deliver a single ticket**
— pure token burn. The architecture was *inverted*: a short-lived, expensive AI
reasoning step (the CEO opencode session) was put in charge of *babysitting* a
long-running, cheap, deterministic script (`deliver-ticket.sh`) that had been
launched **detached** (`setsid … & disown`). Every CEO exit triggered a loop
respawn; every respawn re-discovered the detached delivery, wrote a large
reconciliation note, and exited.

The fix is structural: the expensive AI never babysits the cheap script. The
behavioral invariants below state the contract that makes the loop **converge**
instead of churn, and align with the upstream ADOS reliability plan (epic #95 —
#97, #99, #96).

## Component responsibilities

## Platform detection (GitHub + GitLab)

`deliver-ticket.sh` and `batch-deliver.sh` are **platform-aware** (GH-148): they
auto-detect whether the repository is hosted on GitHub or GitLab once at startup,
then route all issue and PR/MR operations through a dispatch seam
(`_tracker` / `_mr`) with a JSON normalization shim that presents a common
schema regardless of the divergent `gh --json` vs `glab --output json` field
shapes. This makes result classification, PR URL resolution, the PM prompt,
and Mode B merge work identically on both forges — a GitLab delivery reports an
accurate `result` and a populated MR web URL instead of degrading to an
unverifiable `finished`. When the branch-scoped MR lookup is empty, the
ticket-ref fallback is bounded: an MR is accepted only when the ticket ref
appears in its title or its source/head branch **as an exact token** (a maximal
`[A-Za-z0-9-]` run bounded by a non-token character or a string boundary), so a
prefix ref (`PDEV-5`) never matches a longer ref (`PDEV-514`, `PDEV-5-…`,
`XPDEV-5`) and an MR matched only on incidental full-text body is never returned
or used to classify `pr-open`.

**Detection resolution order:**

1. `ADOS_PLATFORM` env var (`github` \| `gitlab`) — explicit override/escape hatch.
2. The `origin` git remote URL (`gitlab.com` → gitlab, `github.com` → github).
3. `glab auth status` succeeds → gitlab.
4. Default: `github` (preserves existing behavior for ambiguous/unconfigured remotes).

After detection, only the matching CLI is required (`require_cmd gh` on GitHub,
`require_cmd glab` on GitLab) — a GitLab-only machine is no longer hard-blocked
on a missing `gh`. `ceo-loop.sh` is **not** platform-aware by design (OQ-3): it
does not call the tracker; it delegates delivery to `deliver-ticket.sh` and
merges to the `@ceo` agent, so it needs no platform detection.

Platform is logged at startup (`Detected platform: <github|gitlab>`) so an
operator can confirm the selection and whether an override took effect.

## Optional pre-iteration hooks

Before an OWN-path OpenCode spawn or resume, `ceo-loop.sh` and
`deliver-ticket.sh` optionally execute the user-owned executable at
`${ADOS_PRE_ITERATION_HOOK:-$HOME/.ados/hooks/pre-opencode-iteration}`. The hook
runs immediately before every actual spawn/resume, including watchdog retries.
A missing path is a silent no-op: after the required path check, the wrapper
creates no hook subprocess or return file, waits intentionally for nothing, and
emits no hook-related log. JOIN, probes, control commands, and dry runs do not
run the hook. In particular, `deliver-ticket.sh --dry-run` renders its normal PM
command without executing hook policy, creating hook artifacts, or applying
hook-returned environment data. A present but failing hook prevents the spawn; a scheduling
deferral waits and then exits `0`, rather than using a hook-specific result.
`deliver-ticket.sh` keeps its existing `failed`/exit-1 behavior; `ceo-loop.sh`
retries failures with a separate capped counter and a total retry interval that
polls its stop file in chunks no longer than one second. Hooks have no execution
timeout. On normal wrapper exit or direct HUP, INT, or TERM, their process group
is terminated; wrapper-only SIGKILL, host failure, and processes that escape the
group are outside this guarantee.

| Setting | `ceo-loop.sh` | `deliver-ticket.sh` | Default |
|---|---|---|---|
| `ADOS_PRE_ITERATION_HOOK` | yes | yes | `~/.ados/hooks/pre-opencode-iteration` |
| `ADOS_HOOK_SHUTDOWN_GRACE_SECONDS` | yes | yes | `2` |
| `ADOS_HOOK_ENV_ALLOWLIST` | yes | yes | empty |
| `ADOS_HOOK_RETRY_SECONDS` | CEO only | no | `60` total seconds |
| `ADOS_HOOK_MAX_FAILURES` | CEO only | no | `5` |

> **Hook-failure tuning guidance (GH-146 OQ-1).** The default values above are **initial
> defaults**, not production absolutes. In production:
> - A too-tight `ADOS_HOOK_MAX_FAILURES` can cause the CEO to exit the loop on a
>   temporarily flaky hook (e.g., network blip, transient auth issue), when a
>   retry would have succeeded.
> - A too-loose `ADOS_HOOK_MAX_FAILURES` can delay failure surfacing: a genuinely
>   broken hook will be retried many times before the CEO gives up, burning hook
>   quota and delaying the ticket.
> - `ADOS_HOOK_RETRY_SECONDS` is the **total** non-busy wait (accumulated across
>   retries, not per-attempt), checked in at-most-one-second chunks with stop-file
>   probes. A higher value trades responsiveness for resilience on intermittent
>   failures.
> - **Revisit these defaults against production telemetry.** If you observe
>   frequent CEO exits on hook failures, increase `ADOS_HOOK_MAX_FAILURES`. If
>   hook failures cause long delays, decrease it or reduce `ADOS_HOOK_RETRY_SECONDS`.
>
> **Platform notes:**
> - Linux is the primary target; macOS/BSD support is best-effort. The
>   `test_real_wrapper_lifecycle_matrix` test (GH-146) uses `/proc/${pid}/stat` for
>   precise zombie detection on Linux and falls back to `kill -0` on BSD/macOS
>   (less precise but functional). All other delivery modes work on both platforms.

The wrapper supplies `ADOS_HOOK_AGENT`, `ADOS_HOOK_SCRIPT`, a fresh absolute
`ADOS_HOOK_ENV_OUTPUT`, and `ADOS_HOOK_ENV_FORMAT=ADOS_HOOK_ENV_V1` for each
invocation. These are context, not user settings. The output is data only: an
empty file or LF-terminated header `ADOS_HOOK_ENV_V1` is a no-op; later records
are `set NAME=literal value` or `unset NAME`. The wrapper rejects CR, NUL,
missing final LF, unsafe or unauthorized files, duplicate names, and batches
over 65,536 bytes, 256 operations, or 8,192 bytes per line (all bounds are
inclusive and evaluated under `LC_ALL=C`). Valid batches apply atomically before
the imminent child. Built-in authorization is only `OC_ADOS_AGENT_*_MODEL`; an
exact additional name, including a credential, requires explicit operator-risk
delegation through `ADOS_HOOK_ENV_ALLOWLIST`. Values are never sourced or
evaluated and are never logged.

### Activation, lifecycle, and retry semantics

`install.sh --local` installs both inactive examples at
`scripts/hooks/pre-opencode-iteration-zai.sh` and
`scripts/hooks/pre-opencode-iteration-owner-hold.sh`. It does not activate
either. Copy one to the default path, or set the path override to use any
executable hook:

```bash
mkdir -p ~/.ados/hooks
cp scripts/hooks/pre-opencode-iteration-zai.sh ~/.ados/hooks/pre-opencode-iteration
chmod +x ~/.ados/hooks/pre-opencode-iteration

ADOS_PRE_ITERATION_HOOK="$PWD/scripts/hooks/pre-opencode-iteration-zai.sh" \
  scripts/ceo-loop.sh
```

`uninstall.sh --local` removes the installed examples and any empty
`scripts/hooks/` directory, but never removes an operator's hook at the default
or overridden path.

`deliver-ticket.sh` invokes a present hook inside each OWN-path PM retry
iteration. A hook failure prevents that PM spawn, returns existing `failed` with
exit `1`, and consumes no PM stuck-restart slot. `batch-deliver.sh` continues
using its existing non-zero-exit failure handling, and the CEO keeps its existing
failed-ticket branch. `ceo-loop.sh` uses `ADOS_HOOK_RETRY_SECONDS` as the total
non-busy wait between failed attempts, checks the durable stop file before and
after each at-most-one-second chunk, and prevents a further hook/OpenCode spawn
when stopped. It exits non-zero after `ADOS_HOOK_MAX_FAILURES` consecutive
failures; this counter is separate from stuck-session restarts. No
`vetoed`, `hook-error`, or other hook-specific result value exists.

Hook cleanup sends SIGTERM to the tracked process group and escalates after
`ADOS_HOOK_SHUTDOWN_GRACE_SECONDS` (default `2`). This is teardown only, not an
execution deadline. It covers normal exit and direct HUP/INT/TERM; it excludes
wrapper-only SIGKILL, host/power failure, and descendants outside the group.

### Owner hold versus provider-window deferral

Two different waits share the same hook contract:

- **Provider-window deferral is automatic and time-bounded.** A peak window
  ends at a UTC time and a quota pause ends at a provider reset time. The
  shipped `pre-opencode-iteration-zai.sh` example encodes those waits.
- **An owner hold is manual, indefinite, and outranks every window.** It exists
  because an operator said stop, not because a provider condition will clear.

The hold has two equivalent sources. The environment source is
`DELIVERY_OS_OWNER_HOLD` (the example hook's declared `prior-environment-prefix`
shim; the current name is the brand-derived `<PREFIX>_OWNER_HOLD`); a non-empty value is the operator reason,
and an empty value is inactive. The marker source is the regular file
`<host root>/owner-hold`, which is `$HOME/.delivery-os-state/owner-hold` at the
default host root; its first line is the reason and an empty file is an active
hold without a reason. The host root is the resolved state-directory scope: an
absolute `<PREFIX>_STATE_DIR` wins and relocates the store and the marker
together, and otherwise the home-based `<home>/<brand.stateDirectoryName>`
applies. The environment source wins when both are active. Presence is the hold
and content is only the reason: an unreadable, non-regular, or stat-failing
marker is active without a reason (fail closed). Removing the environment value
and the marker clears the hold; nothing else is repaired or migrated, and
existing state at the home default is never moved.

There is no marker-path override, and no per-repository marker narrows the hold:
the marker follows the store directory the typed engine resolves, and the host
root carries the one host-wide marker, so one hold stops every repository on the
host. The shipped shell example reads the fixed default path
`$HOME/.delivery-os-state/owner-hold` for this product until the M4-S8 wrapper
cutover (DEC-13) and accepts no marker-path setting, so a host that sets the override keeps the typed engine
reading the marker at the override and uses the environment source there (it is
relocation-safe); adopters who set a different working name edit the example's
two setting names and that marker default. A missing repository state root is
created with mode `0700` on first use; a repository state root created by hand must
be private, because the store rejects a non-private state directory with
`state.permission.denied` at exit `1` before the hold gate is consulted.

`install.sh --local` installs both inactive examples:
`scripts/hooks/pre-opencode-iteration-zai.sh` and
`scripts/hooks/pre-opencode-iteration-owner-hold.sh`. Activate the owner-hold
example like any hook: copy it to the default path or point
`ADOS_PRE_ITERATION_HOOK` at it. The owner-hold example
recognises exactly two settings: `DELIVERY_OS_OWNER_HOLD` and
`DELIVERY_OS_OWNER_HOLD_POLL_SECONDS` (the example hook's declared `prior-environment-prefix` shim; the current names
derive from the resolved `<PREFIX>_`; default `300`, accepted range `1`–`3600`; an unset, empty, or whitespace-only
value defaults silently, any other invalid value uses `300` with one bounded
warning). It applies to every agent and model
because an owner pause is provider-independent, and it has no fixed iteration
cap: while the hold exists the driver keeps sleeping and never proceeds on a
loop budget.

Conditions compose by **MAX**. When a peak condition asks for `3600` seconds
and the hold asks for `300`, the driver sleeps `3600`; after the window ends the
hold still asks for `300` and the driver keeps sleeping. A time-bounded
condition merged into the owner-hold example therefore inherits the unbounded
driver, because the hold is the floor that keeps the loop alive.

The typed engine enforces the same hold. A held scheduling pass emits no next
action and no preemption proposal; `owner-hold` is prepended to every gated
entry's ordered blocking list, so it is the first blocking reason; an active
park keeps its `parked` state and `parked:<cause>` reason, and a stuck park
keeps its `stuck` state and `park-condition-stuck` reason; a park whose window
passed while recovery was skipped becomes `held`. Claim and dispatch are refused
with the existing `queue.precondition.unmet` identity and the token exactly
`owner-hold`, before ref selection (so a no-ref `queue claim` never falls
through to `no-eligible-action`), with a separate bounded detail naming the
source and reason. The mutating park-recovery pass is not invoked, so a parked
lane does not resume at its provider window. `queue list` keeps the full ordered
blocking list. `lanes` renders one reason from `blocking[0]`: a gated entry that
is not an active or stuck park shows `owner-hold` and masks its more specific
idle reason, while an active or stuck park lane keeps rendering its park reason.
`queue ready` is unchanged and does not report the hold.

A held claim or dispatch is a **classified user-validation refusal at exit 1**,
not an internal wait. A caller that wants deferral semantics treats the
`owner-hold` token as wait/do-not-abort, never as a transient retry. The hold is
**not a kill switch**: a session that is already running continues until it ends
or its provider cuts it out, which can still leave a `partial` lane. Clearing the
hold resumes the next pass from preserved queue, lease, park, and lane state: no
record is rewritten, no work is redispatched from scratch, and no duplicate
session is created. Read-only
inspection (`status`, `queue list`, `queue plan`, `lanes`, and `queue watch`)
remains available and reports the hold; `status` carries it in its digest as
`providers.evidence.ownerHold`, while `queue list`, `queue plan`, `lanes`, and
`queue watch` report it on their own production surfaces. `doctor` is mounted
in production as the forty-third prompt-required family with the
complete `DoctorComposition`: its provider check stays `ok` while appending one
non-failing annotation reason and a bounded detail, and its state check reports
the host-scoped resident state service running fact and shard facts from one
bounded read-only full-depth verdict read (a live identified host service reports
running for every canonical root under the host root), naming `state service
start` (or starting the daemon) and `state service migrate` when either is not
ready. That
reported depth is two constant-time byte digests over bytes as read through one
core FNV-1a digest, and a reported read over an 8 MiB migrated store completes
within 1,000 ms (TDR-0095 D-2.2).

The **owner hold** is distinct from the **owner gate**: the hold is a global
operator pause that stops new delivery work, while the owner gate is a per-work
item approval condition (`no-owner-gate`). A hold does not replace, satisfy, or
waive an owner gate, and an owner gate does not pause unrelated work.

### Host verification of daemon and state-service upgrades

When a change upgrades the daemon unit or the resident state service lifecycle,
the install-to-daemon-restart chain is verified on the host by the answered
CEO-owned PR-gate host verification action under delegated autonomous authority
— a delegated CEO action at the PR gate, not a human wait. The artifact-changing
`install` paths and `install migrate` refuse a live daemon unless `--stop-daemon`
is given, stop it through the delivered stop path — which records delivering
lanes detached while leaving them running and stops the host-scoped resident
state service cleanly only when its lock holder is that host root's host service
(one pid-targeted `SIGTERM` to an identified holder; a holder that is not this
host root's host service, or an unknown holder, is left running and reported) —
and after a successful artifact-replacing swap that stopped a live daemon,
`install` starts the daemon only through its recorded supervisor: the supervisor
starts the unit, confirms active state through the installed service manager,
waits for a fresh daemon instance and reports `drained and started again` with
that instance id and pid; with no supervisor managing the stopped daemon,
`install` starts nothing and reports `stopped, not managed by a supervisor` with
the exact `jaiship daemon start` command. Both units render `KillMode=process`
with no unit dependency so repeated stop/start cycles neither kill healthy
children nor start a second owner. The fresh daemon start takes the daemon lock,
ensures the host-scoped state service on the new build, binds its store to it
and only then writes its first record, so the daemon's records cross the
service's socket and no process writes a root offline beside a live service of
that root (TDR-0095 C-10, D-1.9), with no manual start. The service lock's
liveness is one identity rule for every reader — a record is live only when its
pid is alive and the recorded process start time is the live process's own; any
other record is stale and is replaced at the next acquire, is read as no live
service on the file path and is never signalled — and where no start time can be
observed the record reads live and unidentified with the manual remedy (confirm
the holder with the host's process tools, stop it by its pid, or remove
`<host root>/state-service.lock` once it is gone) while `state service stop`
signals nothing and answers `noop`, and every composition and lifecycle refusal
names the holder's pid and build, whether it is this host root's host service,
and the remedy. At a quiet window after the PR is ready, the CEO installs the
PR-head candidate, confirms `state service status` reports `running=true` and
`shards=migrated` without manual start for every canonical repository and product
root under the host root (one host-scoped service, lock and socket over isolated
per-root ledgers, with lazy root admission, root-addressed clients and no
foreign-root file fallback while live), confirms the supervised `install
--stop-daemon` upgrade reports a drained-and-started-again fresh instance and an
unsupervised stopped daemon reports `stopped-not-supervised` with `jaiship daemon
start` while a dry-run reports `daemon: unchecked` with zero daemon reads or
writes, stops the daemon in `drain` and `immediate` modes with an in-flight lane
confirming the host state service stops cleanly while the lane keeps running
(lane stdout/stderr are lane-owned files inherited as descriptors with no parent
pipe, so the lane writes across the stop and restart; the cross-process stop
reports `detached_lanes=<count>` and each `detached_lane=<ref>`, and `daemon
status` lists `lane=<ref>:detached`), confirms repeated stop/restart cycles with
manager-confirmed single ownership, records the observed command output as
PR/change evidence, and restores the prior install on failure. The PM keeps the
action visible at the PR gate until the observed host evidence lands.

### `ADOS_HOOK_ENV_V1` protocol and scope

Before every present hook, the wrapper creates a fresh mode-`0700` directory and
mode-`0600` regular output file. The hook writes only to
`ADOS_HOOK_ENV_OUTPUT`; stdout/stderr remain diagnostics. A zero-byte file is
valid. Every non-empty file, including header-only, is LF-terminated and has the
exact format:

```text
ADOS_HOOK_ENV_V1
set NAME=literal value
unset NAME
```

The first line is the exact header. A `set` value is literal data after the first
`=` (an empty value differs from `unset`); it has no shell interpretation. Valid
UTF-8 bytes in a literal value are retained unchanged. Blank lines, comments,
extra header text, malformed or duplicate records, CR, NUL, and missing final LF
are invalid; CR/NUL rejection is byte-specific and does not reject a multi-byte
UTF-8 sequence merely because one printed hex token contains `0d` or `00`.
Under `LC_ALL=C`, the inclusive limits are 65,536
raw whole-file bytes including header/LFs, 256 records excluding the header, and
8,192 raw bytes per logical line excluding its LF. Exact limits pass; limit + 1
does not.

The wrapper requires its owned non-symlink regular output file with safe
permissions, validates and stages the entire batch before mutation, then applies
all authorized operations atomically before constructing OpenCode. Any invalid,
unsafe, or failed-apply batch changes nothing from that invocation and follows
the normal hook-failure path. Every retry receives a new file; artifacts are
removed on completion, failure, normal exit, and supported signal cleanup.
Diagnostics identify validation categories and operation names/counts, never
returned values.

The ownership and mode check supports both GNU `stat -c` and BSD/macOS `stat -f`
metadata formats. The validated protocol and its private-file requirements are
therefore the same on supported Linux and macOS hosts.

The default authorization is exactly `^OC_ADOS_AGENT_[A-Z0-9_]+_MODEL$`, not all
`OC_ADOS_*` values. `ADOS_HOOK_ENV_ALLOWLIST` is a comma-separated list of
additional exact valid identifiers, checked at wrapper startup; empty items,
duplicates, and invalid identifiers are errors. Operators may allowlist a
credential identifier at their own risk. ADOS supplies, discovers, queries, and
logs no credential values.

Valid updates affect only the applying wrapper, its imminent OpenCode child, and
later iterations of that wrapper. A PM hook cannot mutate its already-running
CEO parent. The contract guarantees safe environment state only, not a variable's
meaning, provider/model selection, actual selected model, `{env:...}` binding,
or wrapper `-m`/`CEO_LOOP_MODEL` behavior.

### Z.AI example and optional model configuration

The example reads `OC_ADOS_AGENT_CEO_MODEL` for CEO context and
`OC_ADOS_AGENT_PM_MODEL` for PM context. It returns immediately unless the
relevant configured value starts with `zai-coding-plan/`. For matching values it
waits during `04:30 <= UTC < 10:00`, logs the reason and UTC wake time, sleeps
until 10:00 UTC, then exits `0`. The UTC calculation is timezone/DST independent
and uses pure Bash epoch formatting for the wake timestamp rather than GNU
`date -d` or BSD `date -r`; it is an editable example policy, not a provider
integration.

`OC_ADOS_MODEL_PROFILE`, tier defaults, per-agent
`OC_ADOS_AGENT_*_MODEL` overrides, and `{env:...}` configuration are optional
owner choices. See [OpenCode model configuration](opencode-model-configuration.md)
for canonical configuration details. For example, an owner configuration may
contain `{ "agent": { "pm": { "model": "{env:OC_ADOS_AGENT_PM_MODEL}" } } }`.
This is neither a hook prerequisite nor a guarantee that OpenCode consumes or
selects that model.

```
                ┌─────────────────────────────────────────────────────────┐
                │  MODE A                                  MODE B          │
                │                                                           │
   human ─────► jaiship loop                human ─────► batch-deliver.sh   │
                │   │ (typed, outer)                        │ (bash,        │
                │   │  stuck-session watchdog              │  sequential)  │
                │   ▼ per CEO session                       ▼ per ticket   │
                │ @ceo (opencode, AI)                      deliver-ticket.sh
                │   │  pick ticket / merge approved PR        │ (foreground) │
                │   │  handle blocker / learn                ▼              │
                │   ▼ per ticket                           PM opencode      │
                │ deliver-ticket.sh                        (AI, 11 phases)  │
                │   │ (bash, FOREGROUND, blocking)                           │
                │   ▼                                                      │
                │ PM opencode (AI, 11-phase lifecycle)                      │
                │   │  → spec → plan → coder → review → … → PR              │
                │   ▼                                                      │
                │ merge through the merge primitive      │
                └─────────────────────────────────────────────────────────┘
```

| Component | Kind | Owns | Must NOT do |
|---|---|---|---|
| `ceo-loop.sh` | Script (outer fallback) | Spawn one `@ceo` session at a time; **detect a stuck CEO** (no session traffic, no healthy delivery in progress) and kill+restart it; resume the previous CEO session when its context is under the resume threshold; honor a durable stop signal | Spawn a second `@ceo` while one is alive; kill a CEO that is blocked on a healthy in-flight delivery; wipe the stop signal at startup |
| `jaiship loop` | Typed supervisor (outer) | The typed Mode A surface: five verbs; **detect a stuck CEO** by the two-signal verdict (sourced progress plus the delivered dispatch/daemon lane corroborator); restart with the declared backoff and the durable budget; **terminate through the delivered harness `terminate`**; hold the **durable `loop.stop`** record and a bounded operational log; refuse a second instance and re-find its recorded session | Spawn a second CEO beside a live recorded one; kill on an unreadable corroborator; run a shell probe; read or write the shell's stop marker |
| `@ceo` | AI agent (decision points) | Pick next ticket; **wait for `deliver-ticket.sh` to return** and consume its last-message + result; verify the PM finalized all phases before merging; merge ready (approved) PRs; handle blockers (optionally resume the PM with a `--resume-prompt`); retrospectives | Babysit a healthy delivery; detach `deliver-ticket.sh`; merge a PR the PM has not finalized; yield forever on a ready PR; halt merely because a peer exists |
| `@ceo-assistant` | AI agent (bounded execution) | Carry out one briefed task for `@ceo` (evidence with locators, web sources, tracker reads, tracker writes the CEO already decided, housekeeping) and return a short evidence report | Decide; merge, release or deploy; run the lifecycle's own commands; resume, watch or babysit a delivery; push anything the brief did not name exactly |
| `batch-deliver.sh` | Script | Sequential per-ticket delivery; pre-flight skip; **rebase-before-merge with green-gate wait** for human-approved PRs; **platform-aware** Mode B merge (GitHub/GitLab, configurable strategy) using the PR title/description as the commit message; summary | Pick tickets; approve a PR (Mode B); merge a PR the human has not approved |
| `deliver-ticket.sh` | Script (per-ticket) | Single-ticket lifecycle: **single-flight + join** per repo, spawn/resume PM, in-progress tracking (repo-local PID file), **writes the delivering marker on its OWN path** (race-free "CEO blocked on delivery" signal for ceo-loop.sh), **log-progress liveness watchdog**, kill-and-restart on stall, **signal propagation to the PM child**, **platform-aware** state classification & PR URL (dispatch seam + JSON normalization); expose subcommands (`--is-delivering`, `--last-message`, `--resume-prompt`); return a delivery summary (result + PR URL + PM last-message) on stdout | Run detached; spawn a duplicate PM for the same ticket/repo; **merge** (merge authority is the CEO in Mode A or `batch-deliver.sh` in Mode B); leave an orphaned opencode child when killed |
| PM opencode | AI agent (per-ticket) | The ADOS 11-phase lifecycle; delegate to subagents; address review comments; return a delivery summary (last message) to `deliver-ticket.sh` | Pick the next ticket; merge without an approval signal |
| `tools/clean-merged-branches` | Script | Branch hygiene: delete branches already squash-merged into the base | **Remove unmerged branches**; touch protected branches (`main`, `master`, `develop`) |

## The AI-vs-script split

The guiding principle: **the expensive, stateless, judgment-heavy work is AI;
the cheap, long-running, deterministic work is script.** The loop must never
put the expensive thing in charge of babysitting the cheap thing. Equally,
anything that *can* be scripted should be — don't make the AI rediscover
scriptable facts by burning tokens.

| Step | AI? | Owner |
|---|---|---|
| Pick next ticket (deps, priority, blockers) | **Yes** | `@ceo` — once per decision point |
| "Is a delivery in progress in this repo?" | No | `deliver-ticket.sh --is-delivering` (consumed by `ceo-loop.sh` and `@ceo`) |
| Detect closed / blocked / merged → skip | No | `deliver-ticket.sh` / `batch-deliver.sh` |
| Spawn & monitor PM opencode (liveness, restart) | No | `deliver-ticket.sh` |
| Run the ADOS 11-phase lifecycle | **Yes** | PM opencode + subagents |
| Review PR vs spec/plan | **Yes** | `@reviewer` (inside the PM lifecycle) |
| Approve + merge PR (Mode A) | **Yes** (authority + judgement) | `@ceo` verifies finalization with `verify change` and `workflow status`, then merges through the `merge` primitive. `deliver-ticket.sh` returns `pr-open`; it does **not** merge in Mode A. `deliver-ticket.sh` and `ceo-loop.sh` remain retained entry points, authoritative while a repository is in `dual-run` |
| Rebase before merge (Mode B batch) | No (happy path); **Yes** only on conflict | `deliver-ticket.sh` / `batch-deliver.sh`; AI resolves rebase conflicts, then gates re-run |
| Wait for PR quality gates to go green after rebase | No | `deliver-ticket.sh` / `batch-deliver.sh` |
| Branch hygiene (fetch / prune / delete merged) | No | `tools/clean-merged-branches` |
| Handle a technical blocker | **Yes** | `@ceo` judgement (may resume the PM with a `--resume-prompt`) |
| Retrospective / process learning | **Yes** | `@ceo` |

## Behavioral invariants

These are the non-negotiable rules. The tooling exists to enforce them.

### INV-DM-1: `deliver-ticket.sh` runs FOREGROUND, never detached

A caller invoking `deliver-ticket.sh` **blocks until the delivery returns one of
the documented results — merged, blocked, PR-open, pr-open-unverified, failed,
finished, max-restarts, state-unverified, partial, noop-lane-permission, or
noop-lane-nothing-to-do.** The CEO must never `setsid … & disown` it. This
single rule removes the "CEO exits, delivery orphans, loop respawns" failure
mode at its source.

The opencode bash-tool timeout does not violate this: if a CEO's blocking call
is cut short, the PM child keeps running and the *next* `deliver-ticket.sh REF`
call **joins** it (INV-DM-2). The system converges; no work is lost.

### INV-DM-2: `deliver-ticket.sh` is single-flight + join, per repo

`deliver-ticket.sh` is **safe to call concurrently or repeatedly** — it
converges to "exactly one PM session per ticket in this repo."

- It tracks its own PID (and the PM child's PID) in a **repo-local, git-ignored
  file** under `.ai/local/delivery/<REF>.pid`.
- On startup, it probes that file. **Live `deliver-ticket.sh` for the same
  ticket ⇒ JOIN:** wait for it (poll the PID), then classify the result from
  GitHub state and exit through the same code path as if it had run. Never
  spawn a duplicate PM; never kill a healthy one.
- **No live instance ⇒ OWN:** start/resume the PM session, monitor liveness,
  kill-and-restart on stall.
- **Signal propagation:** `deliver-ticket.sh` traps `SIGTERM`/`SIGINT` and
  forwards the signal to its PM opencode child (grace period, then `SIGKILL`),
  so killing the wrapper never leaves an orphaned opencode instance. The same
  propagation rule applies to `ceo-loop.sh` and every other delivery script.

### INV-DM-3: The Mode A supervisor detects a *stuck* CEO, not a healthy wait

The loop runner's **primary job is to detect a CEO session that is genuinely
stuck** — and recover it via kill+restart. It is *not* primarily about "parking
while a delivery is in progress"; that is handled by the CEO blocking on
`deliver-ticket.sh` (INV-DM-1/2).

A CEO session is **stuck** (kill+restart) when, for at least the stuck
threshold, **all** of these hold:

- no new **opencode session message traffic** (the stream of assistant/tool
  messages has gone idle), **and**
- **no healthy delivery in progress** in this repo. The shell path checks two
  complementary signals: the race-free **delivering marker file**
  (`.ai/local/delivery/delivering`, written by `deliver-ticket.sh` on its OWN
  path *before* the delivery starts, carrying a live pid), and — as
  defense-in-depth — `deliver-ticket.sh --is-delivering` (the PID probe), plus
  the in-flight delivery's own watchdog. The typed `jaiship loop` path decides the
  same two-signal definition from sourced session progress and the read-only
  delivery corroborator over the delivered `dispatch.lane` and `daemon.lane`
  records, testing owner liveness on the recorded process id only.

A CEO that is **blocked on a healthy, progressing delivery** is *not* stuck and
must not be killed — the delivery will return and the CEO will continue. The
delivering marker makes this race-free on the shell path: it exists before the
child PID is observable by the probe, closing the brief window where a
just-started delivery could look "not in progress." The typed path has the same
property structurally: an absent pid or an unreadable store reads `unknown`, and
`unknown` never licenses a kill.

The stop/park signal is **durable across loop restarts** (#97): `ceo-loop.sh`
does not wipe its stop file at startup, and a non-expired park condition is
honored until it clears. The typed loop's stop is the identity-scoped `loop.stop`
ledger record, folded before a start claims the lease and re-read at every cycle
boundary; only an explicit `jaiship loop reset` clears it
([Loop Supervision](../spec/features/feature-loop-supervision.md)).

### INV-DM-4: CEO merges approved, finalized PRs — does not yield (Mode A)

In Mode A the `@ceo` agent is the merge authority. Before merging it must:

1. confirm the PR is **approved** (the CEO's own authorization, recorded as
   such), **and**
2. confirm the **PM has finalized** the change — all 11 phases complete, per
   `chg-<ref>-pm-notes.yaml`. (This check is AI-driven today, because pm-notes
   are authored by the PM and not yet schema-strict enough to script reliably.)

When both hold, the CEO runs the final-check gate and merges through the
`merge` primitive. "Yield"
applies **only** when a PM is demonstrably alive and mid-delivery (process
exists, no finalized PR). A sleeping process is not "actively delivering."
This is the #99 "merge-not-yield" + "proceed-not-halt" backstop.

> **`deliver-ticket.sh` does not merge.** It returns `pr-open` (+ PR URL + PM
> last-message). The legacy auto-merge-on-`approved`-label path is retired: in
> Mode A the CEO merges directly after the INV-DM-4 verification; in Mode B
> `batch-deliver.sh` merges after the human approves and the rebase + green-gate
> checks pass. Keeping the merge out of the per-ticket engine is what lets the
> CEO verify PM finalization *before* the merge (comment #9).

### INV-DM-5: Liveness means multi-signal progress, not process-alive

"Liveness" is measured by **two complementary signals**; if EITHER shows recent
activity, the session is healthy:

1. **Session-tree message traffic** — new assistant/tool messages flowing in the
   session. The probe queries the current message store across the
   **recursive session tree** (it traverses `session.parent_id`), so traffic
   from child sessions counts too: when the PM delegates to `@coder` /
   `@contract-author` (and the parent goes quiet itself), that is NOT a false stall.
   On the reference opencode 1.19.3 schema messages live in `message` and parts
   in `part`; `session_message` is a legacy table that is empty on the reference
   store and is not the current source. The delivered `scripts/pm-liveness.sh`
   currently queries `session_message`, so on the reference store its
   session-tree signal observes no traffic and liveness is carried by the
   git/worktree signal until the script is reconciled; that script change is an
   owner follow-up.
2. **Git/worktree activity** — the most recent of git-commit epoch and worktree
   file mtimes. This runs ALONGSIDE the DB signal (not only as a degraded
   fallback), so a healthy delivery that the DB can't see is still recognized.

A hung LLM stream keeps the process alive (blocked on I/O) while making zero
progress on *both* signals; the ps-only heuristic must not call that "healthy."

A session with **no activity from either signal for ≥ `CEO_LOOP_STUCK_MINUTES`**
(default **10**; at-threshold == stalled, matching the `>=` comparison in
`pm-liveness.sh`/`ceo-loop.sh`) is **stalled**, not slow, and is killed-and-resumed.

Observed stuck root cases this guards against:

- opencode hangs **indefinitely on an LLM provider response** (an opencode
  internal bug) — the process is alive but both signals are silent.
- the agent **tries to access a folder it should not** (e.g. the user's home
  directory), which triggers a permission-acceptance prompt that **never gets
  answered** in autonomous mode — the session waits forever.

The earlier 30-minute, file-mtime-based detector is retired in favor of this
multi-signal approach, which is both more precise (it catches child-session
traffic the single-table query missed) and allows the tighter threshold.

### INV-DM-6: One ticket in flight per repo working tree

Each repo working tree runs **exactly one ticket delivery at a time.** This
preserves ADOS discipline ([change-lifecycle.md](change-lifecycle.md)) and
makes branch hygiene safe.

This invariant is **repo-local**: running parallel deliveries in **different
repos**, or in **independent clones** of the same repo, is explicitly allowed
and must not interfere. The PID/in-progress tracking is keyed on the working
tree (under `.ai/local/delivery/`), so two clones never see each other's
deliveries.

## How the pieces fit

### Script subcommands (script what can be scripted)

To keep the AI from burning tokens rediscovering scriptable facts,
`deliver-ticket.sh` exposes encapsulated subcommands/flags:

| Invocation | Returns | Used by |
|---|---|---|
| `deliver-ticket.sh REF` | Runs the full per-ticket lifecycle (foreground, blocking). On completion, prints a **delivery summary** on stdout: the result classification (`merged` / `blocked` / `pr-open` / `pr-open-unverified` / `failed` / `finished` / `max-restarts` / `state-unverified` / `partial` / `noop-lane-permission` / `noop-lane-nothing-to-do`) **plus the PM agent's last message** (so the caller sees open questions, blockers, and the PR link directly). | `@ceo` (Mode A), `batch-deliver.sh` (Mode B) |
| `deliver-ticket.sh REF --resume-prompt "<text>"` | Same as above, but resumes the PM session with the given prompt **instead of the default** — lets the CEO resolve a PM-raised blocker by injecting a custom instruction. | `@ceo` (Mode A) |
| `deliver-ticket.sh --is-delivering [REF]` | Exit `0` if a delivery is in progress in this repo (for `REF`, or any ticket if no `REF` given); non-zero otherwise. Prints nothing on stdout. | `ceo-loop.sh` (stuck-vs-healthy decision), `@ceo` |
| `deliver-ticket.sh --last-message REF` | Prints the last PM message for `REF` from the most recent delivery (without running a new one). | `@ceo` |

The in-progress tracking that backs `--is-delivering` lives entirely inside
`deliver-ticket.sh` (the repo-local PID file from INV-DM-2). Callers never
inspect the PID file directly.

### Close-out contract (artifact-first classification)

The delivery summary is a fixed, additive `key=value` contract, in this order:
`result`, `pr_url`, `exit_code`, `closeout_unverified`, `last_message`.
`closeout_unverified=yes` means the close-out verdict was produced by the
artifact ladder because the tracker state poll was exhausted; it is `no`
everywhere else (and the result token already says so for an unresolved
outage).

When the tracker poll is inconclusive, artifact evidence decides the outcome —
a tracker outage never overrides a positive artifact signal. Evidence is
checked in precedence order, first match wins:

| Artifact evidence | `result` | exit | next action |
|---|---|---|---|
| open MR on the delivery branch | `pr-open` | 0 | verify and merge |
| merged MR scoped to the delivery branch | `merged` | 0 | terminal success |
| commits ahead of base + complete pm-notes | `finished` | 0 | verify state before merge |
| commits ahead of base + missing/incomplete pm-notes | `partial` | 1 | resume the SAME branch |
| no commits + headless permission auto-reject in the lane log | `noop-lane-permission` | 1 | re-dispatch with a corrected prompt |
| no commits + tracker reachable | `noop-lane-nothing-to-do` | 0 | close or re-prioritize, no re-dispatch |
| no artifact evidence (or 0 commits under a failed poll) | `state-unverified` | 1 | investigate tracker access, then re-dispatch |

The principle mirrors the exit-0-no-artifact rule: a result that requires a
lane re-dispatch is never a clean exit 0.

When pm-notes completeness decides `finished` versus `partial`, the canonical
[pm-notes authoring rule](change-lifecycle.md#pm-notes-structure-chg-workitemref-pm-notesyaml)
states who maintains the ledger, when, and why.

### Interim mitigations: permission denial and the JOIN warning

Two bash-era rough edges have a documented recognition-and-recovery path here. The typed `dispatch` path classifies the same outcomes; the bash loop remains the installed fallback, so these recognitions stay its documented recovery path.

**Headless permission denial (`noop-lane-permission`).** When the PM exits cleanly with **zero branch commits** and the per-ticket lane log carries a **headless permission auto-reject signature** (a permission request raised in an unattended session and auto-rejected by the harness), the close-out classifies the delivery as `noop-lane-permission`, exits 1, and prints "re-dispatch with a corrected prompt". Recognize it from the delivery-summary result token, and confirm the signature in the per-ticket lane log. Recover by correcting the dispatch rather than repeating it unchanged: adjust the prompt/context so the work needs no interactive permission acceptance — re-scope the task, or grant the needed permission out-of-band per operator policy — then re-dispatch the same ticket.

This is a different mechanism from the mid-run permission-prompt stall. There the session stays live but goes silent waiting for an answer, multi-signal liveness declares it stuck (see [INV-DM-5](#inv-dm-5-liveness-means-multi-signal-progress-not-process-alive)), and the remedy is kill-and-restart. In the close-out path the session already exited and the remedy is a corrected re-dispatch.

**In-flight warning (`JOIN:`).** A second `deliver-ticket.sh` invocation for a ticket whose single-flight owner is live in this repo working tree joins the owner and logs:

```
JOIN: live delivery for <REF> (pid=…); waiting
```

Meaning: a live delivery already owns this ticket in this working tree (INV-DM-2). Action: wait for the owner; do not kill it, and never start a parallel delivery of the same ticket in the same repo working tree. Expected outcome: the joiner returns the same classified result as the owner. To check for a live delivery, use the `--is-delivering [REF]` probe; stale state self-heals rather than blocking a legitimate new owner. Do not inspect, edit, or delete the repo-local runtime state files by hand — the scripts own that lifecycle.

### Session resume optimization (`ceo-loop.sh`)

Starting every CEO iteration from a blank slate wastes tokens re-deriving
"where is this repository, what's in flight." `ceo-loop.sh` **remembers the last
CEO session id** and, before spawning a new one:

1. reads the previous session's context size, and
2. **resumes** it (`opencode run "<continue prompt>" --session <id>`) if the
   context is **under** `CEO_RESUME_TOKEN_LIMIT` (default **100000** tokens),
   otherwise starts a **fresh** session.

This is feasible today via documented, stable opencode CLI:

- list sessions + ids: `opencode session list --format json`
- read a session's token totals: `opencode db "SELECT (tokens_input + tokens_output + tokens_reasoning) AS total FROM session WHERE id = '<id>'" --format json`
- resume non-interactively: `opencode run "continue your interrupted work" --session <id>`

The threshold is configurable via the `CEO_RESUME_TOKEN_LIMIT` env var (see
[Configuration](#configuration)).

## Mode A — Autonomous CEO loop

```mermaid
flowchart TD
    START([ceo-loop.sh starts]) --> STUCKCHECK{"CEO session alive?"}
    STUCKCHECK -->|Yes — monitor| LIVE{"Stuck?<br/>(no session traffic AND<br/>no healthy delivery)"}
    LIVE -->|No — healthy| STUCKCHECK
    LIVE -->|Yes — INV-DM-5| KILL["Kill CEO tree<br/>(propagate signals)"]
    KILL --> RESUMEDECIDE
    STUCKCHECK -->|No| RESUMEDECIDE{"Prev session under<br/>CEO_RESUME_TOKEN_LIMIT?"}
    RESUMEDECIDE -->|Yes| RESUME["Resume prev session<br/>opencode run --session id"]
    RESUMEDECIDE -->|No / none| FRESH["Spawn fresh @ceo session"]
    RESUME --> CEO["@ceo iteration"]
    FRESH --> CEO
    CEO --> DECIDE{"@ceo decides"}
    DECIDE -->|Pick next ticket| DELIVER["deliver-ticket.sh REF<br/>FOREGROUND, blocking (INV-DM-1)<br/>+ returns PM last-message"]
    DELIVER --> JOIN{"Live delivery for REF?<br/>(INV-DM-2)"}
    JOIN -->|Yes| WAITPM["JOIN: wait for it"]
    JOIN -->|No| OWNPM["OWN: start/resume PM<br/>log-progress watchdog (INV-DM-5)"]
    WAITPM --> SUMMARY["Read delivery summary<br/>(result + PM last-message)"]
    OWNPM --> SUMMARY
    SUMMARY --> LOOP["@ceo loops to next decision<br/>(many tickets per session)"]
    LOOP --> DECIDE
    DECIDE -->|PM raised a blocker| RESUMPT["deliver-ticket.sh REF<br/>--resume-prompt \"<resolution>\""]
    RESUMPT --> SUMMARY
    DECIDE -->|Approved + PM-finalized PR| MERGE["Merge-not-yield (INV-DM-4)<br/>verify pm-notes finalised<br/>platform squash-merge"]
    MERGE --> LOOP
    DECIDE -->|Backlog exhausted / all blocked / technical blocker| EXIT(["@ceo exits<br/>ceo-loop.sh parks or stops"])
    EXIT --> STUCKCHECK

    style KILL fill:#f44336,color:#fff
    style MERGE fill:#4CAF50,color:#fff
    style DELIVER fill:#2196F3,color:#fff
    style RESUME fill:#2196F3,color:#fff
```

> **The JOIN/OWN decision is internal to `deliver-ticket.sh`.** The CEO simply
> calls `deliver-ticket.sh REF` in the foreground (blocking); the script itself
> probes for a live owner and decides JOIN (wait + classify) vs OWN
> (start/resume the PM). Either way it returns the same delivery summary, so the
> CEO never spawns or races a second PM (INV-DM-2).

**Key properties of the corrected loop:**

1. **No second CEO is spawned while one is alive.** The loop monitors the live
   session and only kills it when it is genuinely stuck (INV-DM-3/5).
2. **One CEO session delivers many tickets.** The CEO loops *inside* its
   session: pick → deliver (block) → read summary → pick → deliver → …
3. **The CEO waits for delivery** and reads the PM's last message, so it sees
   blockers, open questions, and PR links directly — and can resume the PM with
   a `--resume-prompt` to resolve a blocker.
4. **`deliver-ticket.sh` is always foreground** (INV-DM-1) and **join-safe**
   (INV-DM-2), so a crashed agent's orphaned delivery is adopted, not raced.
5. **A finalized, approved PR gets merged, not deferred** (INV-DM-4).
6. **Sessions are resumed** when their context is small enough, saving tokens.

### Running Mode A

```bash
# Typed supervisor (the Mode A operator surface; run in tmux/nohup for unattended use)
jaiship loop start --foreground

# Stop it durably (the ledger stop survives a restart until cleared)
jaiship loop stop                  # default --mode drain
jaiship loop stop --mode immediate # opt-in: terminate the held session

# Inspect and clear
jaiship loop status
jaiship loop log --lines 50
jaiship loop reset                 # clear a folded stop

# Retained shell fallback (unchanged; still executable)
scripts/ceo-loop.sh
scripts/ceo-loop.sh --stop
scripts/ceo-loop.sh --reset
```

The typed loop is the outer supervisor, not the merge authority: it spawns the
`@ceo` agent, which decides and merges. Its job is session lifecycle (spawn /
re-find / detect-stuck / kill+restart) and honouring the durable stop, exactly as
the shell loop's is. The two paths are independent: each has its own stop carrier
(a `loop.stop` ledger record versus the workspace marker), so a `jaiship loop stop`
does not stop a running `scripts/ceo-loop.sh` and vice versa. Use one path per
workspace and use that path's own stop and reset
([Loop Supervision](../spec/features/feature-loop-supervision.md)).

## Mode B — Manual batch (human review gate)

```mermaid
flowchart TD
    HUMAN([Human runs<br/>batch-deliver.sh GH-A GH-B GH-C]) --> LOOP{More tickets?}
    LOOP -->|Yes| PREFLIGHT{"Pre-flight<br/>(closed/blocked/merged?)"}
    PREFLIGHT -->|Skip| NEXTT[Next ticket]
    PREFLIGHT -->|Ready| APPROVED{"Already approved<br/>(`approved` label)?"}
    APPROVED -->|No — deliver / address feedback| DELIVER["deliver-ticket.sh REF<br/>foreground, blocking"]
    APPROVED -->|Yes| REBASE["Rebase onto latest main<br/>push (Mode B rebase-before-merge)"]
    DELIVER --> PR{"PR created / updated?"}
    PR -->|Yes, pending review| PENDING["Park THIS ticket<br/>batch continues"]
    PENDING --> NEXTT
    PR -->|Merged / blocked| NEXTT
    REBASE --> CONFLICT{"Rebase conflicts?"}
    CONFLICT -->|No| GATES["Wait for PR quality gates<br/>to go green"]
    CONFLICT -->|Yes| AIFIX["AI resolves conflicts<br/>push"]
    AIFIX --> GATES
    GATES -->|Green| SQUASH["Squash-merge<br/>commit msg = PR title + description"]
    GATES -->|Red — needs work| DELIVER
    SQUASH --> CLEAN["clean-merged-branches"]
    CLEAN --> NEXTT
    NEXTT --> LOOP
    LOOP -->|No| DONE([Batch summary])

    style PENDING fill:#FF9800,color:#fff
    style HUMAN fill:#4CAF50,color:#fff
    style DONE fill:#4CAF50,color:#fff
    style SQUASH fill:#4CAF50,color:#fff
```

**Mode B rules:**

- `batch-deliver.sh` **never approves a PR itself.** The human approves by
  adding the `approved` label (`gh issue edit GH-XXX --add-label approved`).
- A ticket **pending human review** parks *that ticket only* — the batch
  continues to the next ticket. Re-running the command is idempotent.
- **Rebase before merge:** because multiple PRs are open against `main`, an
  approved PR is rebased onto the latest `main`, pushed, and the script **waits
  for the PR quality gates to go green** before merging. If the PR is already on
  the latest `main`, the rebase is a no-op; the green-gate still runs but
  **returns immediately if the checks are already green** (the common case for
  an approved PR) — no redundant waiting. **Rebase conflicts** are resolved by
  an AI agent, after which the gates re-run.
- **Always squash-merge** (by default; configurable via `ADOS_MERGE_STRATEGY`),
  using the **PR title and description as the squash
  commit message** — so `@pr-manager` must always produce descriptions that are
  fit to become the final commit message. On GitLab this maps to
  `glab mr merge --squash --remove-source-branch`; the merge strategy
  (`squash` \| `merge` \| `rebase`) is platform-correct on both forges.

See [autonomous-batch-delivery.md](autonomous-batch-delivery.md) for the
operational details of Mode B (it remains canonical for `batch-deliver.sh`
usage, the approval workflow, and labels). This guide and that one are kept
consistent: where the two describe the same machinery (`deliver-ticket.sh`,
rebase-before-merge, liveness), they agree.

### Running Mode B

```bash
# Deliver a batch (PRs stop for human review)
scripts/batch-deliver.sh GH-A GH-B GH-C

# Explicit branches (colon syntax)
scripts/batch-deliver.sh GH-A:feat/GH-A/slug GH-B

# After reviewing each PR on GitHub, approve the ones you're happy with:
gh issue edit GH-A --add-label approved

# Re-run to address review feedback on the others AND merge the approved ones:
scripts/batch-deliver.sh GH-A GH-B GH-C
```

## Multi-PR landing policy (ADR-0015, Proposed)

[ADR-0015 — Multi-PR Landing Policy Under Strict Up-to-Date Squash Landings](../decisions/ADR-0015-batch-landing-policy.md) (`Proposed`, change GH-573) records the landing policy for several ready pull requests under the integration branch's strict up-to-date squash landing. Its chosen option is **no batch**: keep one provider-side squash landing per CI run, one pull request per ticket, and one landing one verification, accepting about 22 landings in 17 hours; the alternatives evaluated are batch landing by the tool, the platform merge queue, and stacked landings. The record is decision-only — it states a proposed policy, implements no option, and changes no merge authority, merge path or branch-protection setting described above — and it stays `Proposed` until the owner accepts it at pull-request review.

## Recovery semantics (why this converges)

The design is robust to the messy realities of long-running AI sessions:

| Failure | What happens | Why it converges |
|---|---|---|
| CEO session crashes mid-delivery | PM child keeps running (reparented to init). The Mode A supervisor (`jaiship loop`, or `ceo-loop.sh` on the fallback path) sees the delivery is still in progress and does **not** spawn a racing CEO; it waits, then spawns a fresh/resumed CEO once the delivery finishes. | No duplicate agent; delivery finishes; loop resumes. |
| CEO bash-tool timeout cuts a blocking `deliver-ticket.sh` call | PM child keeps running. Next CEO decision point calls `deliver-ticket.sh REF`, which **joins** (INV-DM-2). | No duplicate PM; same result returned. |
| PM LLM stream hangs (opencode bug) | Liveness watchdog (INV-DM-5) sees no session traffic for ≥threshold → kill-and-resume the PM via the session manager. | No infinite wait; session resumes from committed artifacts + pm-notes. |
| Agent hits a forbidden-folder permission prompt | Same as above — no session traffic → detected as stuck → kill+restart. | Autonomous mode is not blocked on an unseen prompt. |
| `deliver-ticket.sh` killed (SIGTERM/SIGKILL) | Trap forwards the signal to the PM child; PID file is cleared. | No orphaned opencode instance. |
| opencode internally detaches its own grandchildren | The trap kills the opencode child's process group; grandchildren that opencode itself `setsid`-detached (LLM transport, bash-tool subprocesses) can escape the group kill. | Known limitation (see Troubleshooting). A defense-in-depth sweep by session id (`pgrep -f "opencode.*<session>"`) can be added if orphans are observed; for now the limitation is accepted and documented. |
| Two `deliver-ticket.sh REF` invoked concurrently (same repo) | Second invocation joins the first (INV-DM-2); both return the same classified result. | No race on the working tree. |
| Parallel deliveries in two clones of the same repo | Each clone's PID file is repo-local; neither sees the other. | INV-DM-6 is per-working-tree, not per-remote. |
| GitHub/GitLab API rate-limit during classification | `classify_result` returns `state-unverified` (only after the artifact ladder finds no evidence); the iteration does not burn a restart slot. Since GH-148 the platform-aware dispatch uses the correct CLI, so this no longer misfires on a healthy GitLab project. | Transient outage retried without losing progress. |

## Configuration

All shell settings are environment variables (CLI flag overrides where noted).
The typed `jaiship loop` reads no environment knob: it consumes the delivered
`coordinator.*` configuration keys, onto which five of the shell loop's knobs map
value-for-value (`CEO_LOOP_STUCK_MINUTES` → `coordinator.stuck-window`,
`CEO_LOOP_POLL_SECONDS` → `coordinator.collection-interval`,
`CEO_LOOP_KILL_GRACE_SECONDS` → `coordinator.kill-grace`,
`CEO_LOOP_MAX_RESTARTS` → `coordinator.restart-budget`, `CEO_RESUME_TOKEN_LIMIT` →
`coordinator.resume-context-limit`); `CEO_LOOP_SLEEP_SECONDS` is replaced by the
declared backoff schedule plus the collection interval, and `MAX_ITERATIONS=0` is
replaced by an unbounded loop. No configuration key is added
([Loop Supervision](../spec/features/feature-loop-supervision.md)).

**Stuck thresholds.** `deliver-ticket.sh` reads `DELIVER_STUCK_MINUTES` (default `10`; override with the `--stuck-minutes <n>` flag) and `ceo-loop.sh` reads `CEO_LOOP_STUCK_MINUTES` (default `10`). Liveness is multi-signal — recursive session-message traffic is the primary signal and git/worktree activity the secondary; a session is stalled only when both are quiet for the threshold (see [INV-DM-5](#inv-dm-5-liveness-means-multi-signal-progress-not-process-alive)). Raise the threshold when a step is legitimately long: too-low values kill healthy sessions and cause restarts. The seconds-level overrides (`DELIVER_STUCK_SECONDS` and ceo-loop's internal seconds seam) are test-only accelerators, not operator knobs.

### `ceo-loop.sh`

| Variable | Default | Description |
|---|---|---|
| `CEO_LOOP_POLL_SECONDS` | `30` | Seconds between liveness/stuck checks of the live CEO session |
| `CEO_LOOP_STUCK_MINUTES` | `10` | Minutes with no session-message traffic AND no healthy delivery (delivering marker + `--is-delivering`) before a CEO is declared stuck and killed (INV-DM-5) |
| `CEO_RESUME_TOKEN_LIMIT` | `100000` | Resume the previous CEO session if its context (input+output+reasoning tokens) is under this limit; otherwise start fresh |
| `CEO_LOOP_MAX_RESTARTS` | `10` | Max CEO kill+restart iterations before giving up |

`CEO_LOOP_STALL_MINUTES` (default `10`) is the `pm-liveness.sh` probe threshold, not the loop knob: both wrappers export it aligned to their own stuck threshold when they invoke the probe.

### `deliver-ticket.sh`

| Variable | Default | Description |
|---|---|---|
| `DELIVER_STUCK_MINUTES` | `10` | Minutes with no PM session traffic AND no git/worktree activity before the PM is declared stalled and restarted (INV-DM-5; was 30/file-based, then 15/session-traffic, now 10/multi-signal) |
| `DELIVER_POLL_SECONDS` | `60` | Seconds between liveness checks |
| `DELIVER_KILL_GRACE_SECONDS` | `20` | Seconds between SIGTERM and SIGKILL when propagating to the PM child |
| `DELIVER_MAX_RESTARTS` | `10` | Maximum PM restart iterations before giving up |
| `DELIVER_STATE_FETCH_ATTEMPTS` | `5` | Tracker state-poll attempts in `classify_result` before the delivery is declared `state-unverified` |
| `DELIVER_STATE_FETCH_BACKOFF_S` | `2` | Base delay in seconds for the exponential state-poll backoff; `0` disables sleeping (offline tests) |
| `DELIVER_STATE_FETCH_BACKOFF_MAX_S` | `30` | Cap in seconds on the exponential state-poll backoff |
| `DELIVER_ALLOW_LGTM_COMMENT` | `false` | Opt-in: accept an exact `lgtm` comment by the PR author as a merge signal |
| `ADOS_PLATFORM` | *(auto-detect)* | Platform override: `github` \| `gitlab`. Empty = auto-detect (env → git remote → `glab auth` → default `github`) |
| `ADOS_BLOCKED_LABEL` | `human-input-needed` | Label `classify_result` treats as `blocked`, on either platform |

The state-poll backoff is exponential and capped: at the default base of 2 s the waits are 2/4/8/16 s across the five attempts (≤ 30 s added latency); a base of `0` disables sleeping.

### `batch-deliver.sh`

| Variable | Default | Description |
|---|---|---|
| `DRY_RUN` | `false` | Skip actual delivery, just log what would happen |
| `ADOS_PLATFORM` | *(auto-detect)* | Platform override: `github` \| `gitlab`. Empty = auto-detect (env → git remote → `glab auth` → default `github`) |
| `ADOS_BLOCKED_LABEL` | `human-input-needed` | Label treated as `blocked`, on either platform |
| `ADOS_MERGE_STRATEGY` | `squash` | Mode B merge strategy: `squash` \| `merge` \| `rebase` — mapped to platform-appropriate flags (`--squash --delete-branch` / `--squash --remove-source-branch`, etc.) |

### `tools/clean-merged-branches`

| Flag | Default | Description |
|---|---|---|
| `--base` | `main` | Base branch to compare against |
| `--dry-run` | off | List branches that would be deleted |
| `--protected` | `main,master,develop` | Comma-separated protected branches (never deleted) |

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| CEO keeps getting killed and restarted | Genuine stall (LLM hang) *or* `CEO_LOOP_STUCK_MINUTES` too low for a legitimately long reasoning step | Check the session traffic in the log; raise the threshold if the step is legitimately long |
| `ceo-loop.sh` kills a CEO that was waiting on a healthy delivery | `--is-delivering` not reflecting the in-flight delivery (PID file stale/cleared) | Ensure `deliver-ticket.sh` writes/clears the PID file correctly; do not delete `.ai/local/delivery/` manually |
| Orphaned `opencode` process after killing a delivery | Signal trap missing or not forwarded | All delivery scripts must propagate SIGTERM/SIGINT → SIGKILL to children (INV-DM-2) |
| Two PMs spawned for the same ticket | JOIN probe failed (PID file race or stale PID reused by the OS) | `deliver-ticket.sh` must validate the PID is still `deliver-ticket.sh` for this repo before treating it as live |
| Merge used a poor commit message | PR description not merge-ready | `@pr-manager` must always emit descriptions fit to be the squash commit message |
| `clean-merged-branches` deleted a branch I needed | Misconfigured `--base` / `--protected`, or a branch that looked merged | It must never delete unmerged or protected branches; if it did, that is a bug |
| On macOS, an owner/CEO is rejected as stale right after it starts | macOS `ps` lacks the Linux `-o etimes=` (elapsed **seconds**) column. The scripts fall back to parsing `-o etime=` (elapsed `[[dd-]hh:]mm:ss`) when `etimes=` is absent; this needs `ps` from a modern macOS build. If the fallback also fails the start-epoch guard degrades gracefully (treats the owner as live rather than wrongly killing it). | Ensure `ceo-loop.sh`/`deliver-ticket.sh` are current (they carry the `etime=` fallback); no action needed otherwise. |
| `jaiship loop start` exits 0 immediately with `state=stopped` | A durable `loop.stop` request is folded; a stopped loop starts nothing by design | `jaiship loop status` shows `stop_signal=yes` and `stop_mode`; run `jaiship loop reset`, then `jaiship loop start --foreground` |
| `jaiship loop start` exits 2 with `coordinator.already-running` | A live loop already holds the `loop-main` instance lease | Use the running loop, or `jaiship loop stop` it; the shell loop holds a different identity and does not collide |
| `jaiship loop` never kills a CEO that looks idle | The delivery corroborator reports a healthy delivery in progress (`in-progress`) or an unreadable input (`unknown`); neither is a stuck signal | Check `jaiship loop status` (`last_verdict`, `degraded`) and the `event=restart` / `event=stuck-verdict` log lines; read the paired `coordinator.stuck` evidence corpus before concluding the loop is wrong |
| A `jaiship loop stop` did not stop a running `scripts/ceo-loop.sh` (or the reverse) | The two paths use different durable stop carriers and neither reads the other | Stop the path that is actually running with that path's own command; use one path per workspace |
| `jaiship loop start` exits 1 with `coordinator.restart-budget-exhausted` | The per-epoch restart budget is spent; a crash-looping start must not launder its own history | Read the summary's history reference, then `jaiship loop start --foreground --fresh-budget` once the cause is fixed |

Both paths are supported and the troubleshooting above applies to each on its own
surface: the shell rows name `ceo-loop.sh` state, and the typed rows name
`jaiship loop` state.

> **Known rough edge:** `ceo-loop.sh --help` still prints the stale name `CEO_LOOP_STALL_MINUTES` for the loop threshold — a bash-era usage-text inaccuracy to be fixed in a future shell-allowed change; the knob the loop actually reads is `CEO_LOOP_STUCK_MINUTES`.

## Process management via script API

**Agents MUST use the script CLI subcommands to inspect and manage process
state. They MUST NOT directly use `ps`, `kill`, `pkill`, or read PID/state
files.** The scripts are the single source of truth for process lifecycle —
they encapsulate PID validation, staleness detection, and signal propagation.

> **The delivering marker is internal.** `.ai/local/delivery/delivering` is
> written and read by the scripts themselves (`deliver-ticket.sh` writes it;
> `ceo-loop.sh` consumes it). Agents never inspect or manipulate it directly —
> it surfaces through `deliver-ticket.sh --status [REF]` as
> `delivering_marker=yes|no`.

### `deliver-ticket.sh`

| Subcommand | What it does |
|---|---|
| `--status [REF]` | Print delivery state (delivering, pid, session_id, stale, delivering_marker) |
| `--is-delivering [REF]` | Exit 0 if a delivery is in progress (boolean check) |
| `--last-message REF` | Print the PM's last message for REF |
| `--log [REF]` | Print the last 50 lines of the delivery log for REF |
| `--help` | Full usage + options |

### `jaiship loop`

| Verb | What it does |
|---|---|
| `start --foreground [--fresh-budget]` | Run the typed Mode A supervisor in the foreground; `--fresh-budget` opens the next restart-budget epoch |
| `stop [--mode drain\|immediate]` | Append one durable stop request (`drain` waits for the session to end; `immediate` terminates it) |
| `status` | Print the bounded `key=value` block (the six shell keys plus the additive keys) |
| `log [--lines <n>]` | Print the bounded tail of the operational log (default 50, maximum 100) |
| `reset` | Append one durable stop clearance |

### `ceo-loop.sh`

| Subcommand | What it does |
|---|---|
| `--status` | Print loop + CEO state (loop_running, ceo_alive, stop_signal) |
| `--log [N]` | Print the last N lines of the CEO loop log (default 50) |
| `--stop` | Write durable stop signal |
| `--reset` | Clear stop signal |
| `--help` | Full usage + options |

### Principle

Reading script bodies to understand internals is unnecessary — the `--help`
output and subcommands are the API. Agents use these subcommands to check
state, detect staleness, and decide actions without burning tokens on manual
process inspection or risk misinterpreting PID files.

## Log locations

When debugging delivery-loop or per-ticket issues, these are the deterministic
locations to inspect. Log files are appended across iterations and each entry
carries a full date+timestamp so multi-day runs (overnight, weekend) are
unambiguous.

### `deliver-ticket.sh` — per-ticket

| Path | Content |
|---|---|
| `tmp/deliver-ticket/<ref>.log` | opencode stderr (verbose PM output) — appended across all iterations for this ticket |
| `tmp/deliver-ticket/<ref>.pm.out` | opencode stdout (PM final messages) — appended; `tail -n 1` is the latest PM last-message |
| `.ai/local/delivery/<ref>.pid` | single-flight PID file (live while a delivery runs; cleared on exit) |
| `.ai/local/delivery/<ref>.last-message` | persisted PM last-message (consumed by `--last-message`) |
| `.ai/local/delivery/<ref>.lock` | flock lock file for the atomic JOIN-or-OWN decision |
| `.ai/local/delivery/delivering` | delivering marker (INV-DM-3) — written on the OWN path, read by ceo-loop.sh as a race-free "CEO blocked on a delivery" signal; cleared on exit |

The `<ref>` is lowercased (e.g., `gh-15.log` for `GH-15`). The `delivering`
marker is repo-wide (one per working tree), not per-`<ref>`.

### `ceo-loop.sh` — CEO outer loop

| Path | Content |
|---|---|
| `tmp/ceo-loop/ceo.log` | opencode stderr (verbose CEO output) — appended across all iterations |
| `.ai/local/ceo/ceo.pid` | CEO child PID (live while CEO runs; cleared on exit) |
| `.ai/local/ceo/stop` | durable stop signal (written by `--stop`, cleared by `--reset`) |
| `.ai/local/ceo/last-session` | last CEO session ID (for the resume decision) |

### Quick debugging workflow

1. **CEO stuck / looping?** → `scripts/ceo-loop.sh --status` then `scripts/ceo-loop.sh --log`
2. **Delivery looping / misclassified?** → `scripts/deliver-ticket.sh --status <ref>` then `scripts/deliver-ticket.sh --log <ref>`
3. **What did the PM say last?** → `scripts/deliver-ticket.sh --last-message <ref>`
4. **Need to force-restart the CEO loop?** → `scripts/ceo-loop.sh --stop && scripts/ceo-loop.sh --reset && scripts/ceo-loop.sh`

## See also

- [autonomous-batch-delivery.md](autonomous-batch-delivery.md) — canonical guide
  for `batch-deliver.sh` / `deliver-ticket.sh` / `clean-merged-branches`
  (Mode B operations, approval workflow, labels). Kept consistent with this
  guide.
- [change-lifecycle.md](change-lifecycle.md) — the 11-phase ADOS lifecycle both
  modes wrap.
- [ados-processes.md](ados-processes.md) — the ADOS process map.
