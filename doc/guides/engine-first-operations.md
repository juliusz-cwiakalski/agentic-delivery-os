---
ados_distribution: redistributable
id: GUIDE-ENGINE-FIRST-OPERATIONS
status: Current
created: 2026-11-18
last_updated: 2026-12-29
owners: ["engineering"]
summary: "Operating guide for engine-first delivery: the daily routine, the per-reference inspection queries with the seat binding and its verdicts, raising the lane cap and reading a refused second lane, what the `behind` fact means, pausing delivery by cause (`dispatch stop` with its `peak-window`, `owner-hold` and `maintenance` causes and the product-wide `--all` report), parking and the operator stop, the change capsule pause record and the owner-hold operator-only resume, the lane's own evidence push and where a refused push is read, the session-activity fact and the operator routine for a resume that was not observed, how to read the handover gate and the fleet row, how a per-repository flip and its reversal are performed, the typed Mode A loop beside its shell fallback, the managed worktree hierarchy, the three local-state scopes and `jaiship context scopes <ref>`, the lane containment carve-outs and default-root limits, and the declared residuals."
links:
  related_changes: ["GH-293", "GH-348", "GH-354", "GH-388", "GH-386", "GH-404", "GH-412", "GH-413", "GH-416", "GH-468", "GH-422", "GH-426", "GH-427", "GH-528", "GH-529", "GH-541", "GH-576", "GH-585", "GH-611", "GH-565", "GH-573", "GH-586", "GH-666", "GH-659", "GH-567", "GH-686", "GH-420", "GH-417", "GH-557"]
  related_decisions: ["TDR-0031", "TDR-0056", "TDR-0057", "TDR-0058", "TDR-0077", "TDR-0078", "TDR-0079", "TDR-0080", "TDR-0082", "TDR-0088", "TDR-0089", "ADR-0015", "TDR-0105"]
---

# Engine-first delivery operations

This guide is the operator reference for running delivery through the typed
engine. The contract reference lives in the feature pages
([Dispatch Engine](../spec/features/feature-dispatch-engine.md),
[Repositories and the Host Overview](../spec/features/feature-projects.md),
[Merge and Verify Deploy](../spec/features/feature-merge-verify-deploy.md)); this
page is the daily routine.

## 1. Daily engine-first operation

The regular path is the engine:

```
dispatch <ref>                 # one attempt: admit, spawn or resume, classify, record
verify gates <ref>             # evaluate the battery and persist its verification record
merge <ref>                    # land one verified squash commit
```

Each command runs where its evidence lives. `dispatch <ref>` starts the work item
in its own worktree; `dispatch status <ref>` reports that worktree's path. `verify
gates <ref>` evaluates the **invoking working tree** — the pm-notes and the
checkout head it is given — so under a worktree lane it runs **inside the lane's
worktree**; run from the main checkout it evaluates the main checkout, fails the
lifecycle-finalization source, and records the base head. `merge <ref>` runs from
either checkout, because the landing is provider-side. `closeout <ref>` runs from
the **main checkout**: its checkout restore refuses an invocation made from the
lane's worktree. A remedy that runs the battery in the lane's worktree for you is
not part of this contract.

`verify gates <ref>` followed by `merge <ref>` is the native merge sequence: a
clean PR lands with no intermediate step, because the verification `verify gates`
prints is the record `merge` consumes. `merge --dry-run` is an evaluation-only
surface — it appends a verification record and lands nothing — and it is never a
required pre-step.

`jaiship sync --open` is the one typed post-landing re-sync. The CEO coordinated
iteration invokes it after each `jaiship merge`: it selects the open recorded
lanes and open delivery requests behind the new base tip, runs one bounded fetch,
behind test and append-only merge per lane per invocation in its own lane
worktree under the separate engine re-sync budget (records carry the additive
optional `trigger: "open-sync"` and no `iteration`), verifies each synced head at
the full tier with green gate reuse, and publishes every verified synced head
through the delivered lane push use case with one recorded `dispatch.lane-push`
fact, resolving each lane's branch declaration, change folder and gate-run capsule
in its lane worktree. The answer is data-bearing per entry (`sync`,
`verification`, `publication`) with exit `0` only when every entry is green and
exit `1` when any entry failed; on exit `1` the CEO names the failing entries and
continues without retrying or halting. `merge` stays byte-identical. A lane the
engine re-synced answers `up-to-date` with `consumed: false`, so the lane tail's
no-work arm legitimately runs no gate, push or CI read for the already
engine-published head, while a lane-owned merge records `iteration: 1` and keeps
the delivered three-act tail.

The multi-PR landing policy for ready pull requests under the integration branch's strict up-to-date squash landing is recorded in [ADR-0015 — Batch Landing Policy](../decisions/ADR-0015-batch-landing-policy.md) (`Proposed`, change GH-573). Its chosen option is **no batch**: keep the delivered one provider-side squash landing per CI run and one landing one verification, accepting about 22 landings in 17 hours, and reject batch landing by the tool, the platform merge queue and stacked landings. The record is decision-only: it implements no option and leaves the merge, sync and landing behaviour described here unchanged, and it stays `Proposed` until the owner accepts it at pull-request review.

`dispatch <ref>` appends exactly one real `pilot` attempt record per delivery with
its outcome and corroboration. The lifecycle merge and closeout run through those
engine primitives; `@pr-manager` never merges and the platform merge command is
not the primary path. Every command is daemon-free: no step needs a resident
daemon, a scheduler tick, or a background watcher.

Each dispatch runs the work item's whole lifecycle in its own linked worktree,
provisioned detached at the base tip after the lane lease is claimed and
before the first phase. The managed placement is `<worktree-root>/<cloneKey>/<ref>`:
`lane.worktree-root` declares the root when set, and the default root is
`<hostRoot>/worktrees` (so a default worktree lives under
`~/.jaiship-state/worktrees/<cloneKey>/<ref>`, outside the checkout parent
workspace). Parent directories are created before git creates the worktree, and a
recorded worktree path remains authoritative for resume, recovery, lanes, sync,
merge and closeout. No lane branch is created: the lane's own intake creates the
delivery branch `<type>/<ref>/<slug>` inside the worktree. Dependencies and the
workspace gate build are provisioned in the worktree before the first phase, so
the lane's gates run there and the main checkout stays on the base branch and
clean while you keep working. An active lane resumes in the worktree it recorded —
detached at the base branch's head or on its delivery branch — and never
provisions a second one; an existing recorded worktree off the current placement
path is reused on the other-lane ownership test alone, while the verified
owned-placement check belongs to the missing-worktree recovery arm.
`dispatch status <ref>` shows where it is. A failed
dispatch is ownership-guarded: cleanup removes only a fresh unowned pre-session
worktree this attempt created, whose only durable record is its own pre-session
`dispatch.lane-worktree` record, through the dirty-refusing seam, while a session
acquisition, an active lane record, another ref's or attempt's
`dispatch.lane-worktree` record, or uncertain ownership retains the worktree with
zero removal calls and discloses the path and a closed reason or refusal code
only. An environment
that cannot create worktrees sets `lane.disable-worktrees: true` and runs every
lane in the invoking checkout, byte-for-byte the behaviour of a composition
without worktrees. Closeout preserves the lane's runner logs
(`tmp/run-logs-runner/**`, newest-first under a declared byte cap with any
truncation disclosed) at `<state root>/closeout-lane-logs/<ref>`, discards the
`tmp/tmpdir` gate scratch, and removes the recorded worktree and its branch only
once the merge is confirmed — the merge step defers that branch deletion to
closeout while the branch is checked out in the lane's worktree — so a stalled
lane keeps its worktree until it is resumed or closed out. Lane sessions receive
the declared `github-read` credential as `GITHUB_TOKEN` plus an absolute `TMPDIR`
and `PATH`; the dispatch admission `opencode --version` probe resolves the same
credential and fails closed `config.credential.missing` before admission when the
token is absent. A `dispatch --resume-prompt` that prescribes a shell `source` or
`.` prefix for `env.sh` is refused `input.value.rejected` before any runtime call,
and the PM seat denies `source *`, `. *` and `git fetch*` with refused-prefix help
while letting lifecycle command arguments carrying `source ` or `resource `
through.

**Closeout of a merged dirty lane.** When a merged lane's worktree holds
uncommitted files — tracked-modified, staged or untracked entries — closeout
preserves every file byte-identically at its worktree-relative path under
`<state root>/closeout-lane-files/<ref>/`, verifies each copy, restores tracked
and staged entries to HEAD and removes the preserved untracked entries so the
worktree is clean, names every kept relative path in the applied
worktree-cleanup step detail and the human closeout summary, and then removes
the worktree. An unmerged change whose worktree holds uncommitted work stays
refused `closeout.branch.unsafe` with its outcome unchanged, the worktree
retained, no file copied, and every uncommitted file named by worktree-relative
path in the refusal. Before closing a capsule, closeout appends the missing pr
completion `phase.transition` (writer `phase`, payload `phaseId: pr`,
`operation: complete`, `outcome: landed`) ahead of `capsule.closed` when a
delivery request was observed and the capsule is open without that event; the
event is included in the close payload `eventCount` and `digest`, a re-run
appends no second event, and nothing is appended when the completion already
exists, the capsule is already closed, or no delivery request was observed;
other missing phase transitions are not backfilled.

**Where a lane's state lives.** The change folder under `doc/changes/**` carries
the typed stores (`chg-<workItemRef>-pm-notes.yaml`,
`chg-<workItemRef>-open-items.yaml`, `events.jsonl`, `candidates/`); the clone
state root is `~/.jaiship-state/**` and is opened only through the typed command
that owns it; memory lives under `.ai/memory/**`. Local state lives in three
scopes `jaiship context scopes <ref>` resolves as locations agents may read and
write: the workstation scope `~/.jaiship-state/**`, the repository-shared scope
`~/.jaiship-state/projects/<cloneKey>/local` (shared by linked worktrees and
surviving worktree removal, writable through the repository-shared local-scope
carve-out) and the per-change scope `<changeFolder>/.local` (git-ignored,
forbidden in `commit` staging, and removed idempotently by a merged applied
closeout without touching the repository-shared scope). `.ai/local/**` is
checkout-local scratch only. State is never searched for outside the change
folder's declared discovery path and these product roots. The committed
`.opencode/opencode.jsonc` permission block confines a lane's read, grep and edit
tools to the active worktree, its `tmp`, the repository-shared local scope and the
default state root; a denial carries the `external_directory` permission class
with the tool's failure header naming the target path, and the permission message
prints no literal directory string. Ordered carve-outs keep sibling managed
worktrees under `~/.jaiship-state/worktrees/**` external-denied for every seat,
allow external/read/edit access to `~/.jaiship-state/projects/*/local/**`,
restate `read *.env` ask, `read *.env.*` ask and `read *.env.example` allow after
the state-root read allow so managed-worktree env files keep the harness secret
ask, and allow edit on the worktrees and repository-shared local subtrees while
the rest of the state store stays edit-denied for coder/pm/contract-author (the
four edit-* seats keep their own `edit *` override). It allows the
default `~/.jaiship-state/**` only: a host root resolved through an absolute
`<PREFIX>_STATE_DIR` override, a repository-local default, or the prior identity's
root is denied to lane tools, and the remedy is to extend the committed block in a
later change or to run the lane without the override (section 6). An explicit
`lane.worktree-root` inside another state-root subtree outside `worktrees` stays
readable but edit-denied for coder/pm/contract-author, and an explicit root
outside the state root keeps the `external_directory` `*` sibling denial. Shell
and glob containment and the per-tool-call bound are carried by the committed
OpenCode Plugin API v2 plugin at `.opencode/plugin/lane-containment.ts`: its
`permission.evaluate` hook is a best-effort textual path guard, not a sandbox,
refusing an escaping `shell` command or `glob` pattern with session-visible named
boundary messages that append ` (token: <token>)` naming the first escaping
token of the winning form; a slash-only token is classified by its
command-segment neighbours as operator-like (left unchanged) or absolute rather
than read as a path, braced `${HOME}` and `~<user>` home-relative forms are
refused, and a token whose literal text looks like an absolute path is still
read as a path and refused outside the declared directories (the
token-read-as-a-path limit), and its `tool.transform` wrapper bounds each tool call at
2,700,000 ms by default (`0` disables, the factory is the only override) while
composing `execCtx.signal`, guaranteeing the session-visible error, not that the
underlying work stopped (section 6).

The bash entry points (`deliver-ticket.sh`, `batch-deliver.sh`, `ceo-loop.sh`,
`pm-liveness.sh`) stay executable throughout. In `dual-run` they behave exactly as
before; after an owner flip they keep their output and exits and print the bounded
authoritative-mode pointer (section 5). The Mode A outer loop is also a typed
command — `jaiship loop start|stop|status|log|reset` over the delivered supervision
engine — and `ceo-loop.sh` remains its documented fallback
([Loop Supervision](../spec/features/feature-loop-supervision.md)).

### Parallel lanes: raising the cap and reading a refused second lane

A dispatch lane holds its own `worktree`-scope lease under
`queue.leases:<repository>#<ref>`, so a repository admits several lanes up to
`lane.max-concurrent-lanes`. The shipped default is `1`, which is exactly the
single-lane behaviour; **raising the cap is an operator configuration act**, not a
delivery act:

```yaml
lane:
  max-concurrent-lanes: 2
```

Two lanes require worktree lanes: a cap above `1` with `lane.disable-worktrees:
true` is refused at configuration validation with `config.value.invalid` naming
`lane.max-concurrent-lanes`, because two lanes would share one checkout.

A refused second lane is one of four identities, and each names what to fix:

| Refusal | Meaning | Remedy |
|---|---|---|
| `queue.single-flight` (exit `1`) | The same work item already has a live lane, or a stale same-ref lease younger than two TTLs whose recorded session's run is in flight; the envelope-root `detail.holder` names the holder, and the stale same-ref lease/in-flight session refusal carries a bounded detail stating the stale lease and the in-flight session. | Wait for that lane to end, or resume it instead of dispatching again. For the stale same-ref lease/in-flight session refusal, wait for the session's run to end or end it, then retry; after two TTLs the refusal becomes a quarantined-capacity `queue.lease-conflict` when another holder holds the stale lease, never a timeout-only takeover. |
| `queue.lease-conflict` (exit `1`) | One of the claim's admission conditions refuses this lane: declared-path overlap, whose bounded detail names `overlap:<refs>; shared:<paths>` (a live lane's declared paths overlap the request); unreadable scope, whose detail names `scope:unreadable; ref:<ref>` for a live lane or `requesting-scope:unreadable` for the requesting ref's own scope (fresh dispatch; a recorded-lane resume tolerates another live lane's unreadable lease or declared-scope record, while a refusal for the requesting lane's own unreadable record names that lane ref and bounded relative record key); unresolved scope, whose detail names `scope:unresolved; ref:<ref>` with `cause:retry-exhausted` or `cause:snapshot-fixed`; repo-exclusive lease, whose detail names `scope:repo-exclusive; ref:<ref>`; or lane cap at every cap, whose detail names `lane-cap`, with `cap:<n>; live:<n>` only above cap `1` and the newest other-ref capacity lease, or the lane cap full without a live-scope reader (the cap counts every repository lease for other refs including stale/quarantined ones until evidence releases it); a stale same-ref lane lease under another holder refuses with the bounded suffix `; stale-lease; capacity-quarantined` and stays counted until an allowed evidence kind releases it; under the GH-686 provisioning arm a provisioning live lane is a live lease whose ref has no durable `dispatch.lane` record and no durable `dispatch.lane-worktree` record yet, or a newly claimed live lease whose `acquiredAt` is later than the newest durable record's `recordedAt` and whose recorded worktree path is absent on disk while re-provisioning runs, so live-scope resolution applies one precedence — the newest `dispatch.lane` record decides, a `worktreePath` reading that worktree and a pathless record reading the invoking checkout regardless of any `dispatch.lane-worktree` record, else the newest pre-session `dispatch.lane-worktree` record's `worktreePath` — and the provisioning lane is provisioning pending, re-resolved outside the fence through the bounded `claim-fence` wait within `queue.lease-ttl` (default 90 000 ms), admitted by resolved overlap once readable, and refused at the bound with detail `; scope:unresolved; ref:<ref>; cause:retry-exhausted` naming the ref with no lease appended, while a genuinely unreadable existing lane still fails closed with `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record) | declared-path overlap: wait for or sequence behind the named lane; unreadable scope: restore or inspect the named lane's or requesting ref's worktree contract or plan, then retry; unresolved scope: retry, then inspect the named ref's lane record; repo-exclusive lease: wait for the named holder to release the repository lease with confirmed-finish, kernel-identity-absent or service-manager-report evidence, or for the effect owner to record terminal applied or failed provider evidence for an external-operation lease (capacity stays quarantined until evidence); lane cap: wait for a lane to release with evidence, raise lane.max-concurrent-lanes, or close out a merged lane; stale-lease quarantine: obtain the allowed release evidence named by the error remediation. |
| `queue.budget-unmet` (exit `1`) | The declared budget cannot fund a further lane. The summary names the floor, the required total, and the declared balance or its absence. | Declare `lane.paid-balance` at least `lane.min-paid-balance-per-lane × (live + 1)`, or lower the floor. |
| `queue.sync-budget-exhausted` (exit `1`) | A fresh dispatch whose requesting ref already consumed its own sync iteration; the claim detail `lane:<ref>; iteration:<n>` projects into `error.summary`. | Resume the recorded lane with `--resume-prompt` (which skips only this refusal), or let the lane finish; there is no second merge per fresh lane claim. |

The lane cap counts every repository lease for other refs — live or
stale/quarantined — until confirmed-finish, kernel-identity-absent,
service-manager-report or external-operation provider evidence releases it; a
stale same-ref lane lease under another holder refuses `queue.lease-conflict`
with `; stale-lease; capacity-quarantined` and is never taken over on timeout.
At cap `1` the bounded detail still names `lane-cap`, with no `cap:` or `live:`
counts; above cap `1` it reads `lane-cap; cap:<n>; live:<n>` and names the newest
other-ref capacity lease. Every
refusal appends nothing, starts no session, and leaves no partial lease or
worktree. A live or quarantined `repo-exclusive` lease — the operator `queue
claim` and the daemon still acquire one — fills every slot, so a repository
under those paths stays single-lane regardless of the cap.

### What `behind` means

`dispatch status <ref>`, `lanes`, and `board` carry an additive `behind`
boolean. `true` means the lane's branch does not contain the base head the lane's
newest sync record fetched; when no sync record stands, the comparison base is the
local head of the lane record's `baseRef`. The fact is present only when it is
computable, and it costs at most one bounded lane-sync family read per answer plus
at most two bounded read-only local git invocations per lane — no network call, no
fence, no append. It is **advisory**: it carries no merge authority, and a lane
that falls behind after its sync is caught at merge time by
`merge.sync-required`, not by this fact. A lane's own `pr_creation` tail is what
syncs it (`sync <ref>`); a `true` reading on a running lane is expected while its
tail has not run yet. If a CI read at the tail reaches its bound, the answer is
`pending` or `unknown`; raise `lane.ci-wait` and re-run the tail — do not re-sync
the lane.

### Peak windows, parking, and the operator stop

A dispatch lane is watched for its whole life by the invocation that started it,
so a window that opens mid-lane is respected without a resident daemon. The watch
is composed only for a harness that declares the terminate operation, because the
stop it issues is that operation: a terminate-less harness, the Claude Code
adapter, composes no watch, so its lanes run through a window and `lanes` reports
`iteration-start-gating` for it even with pausing enabled. The nominated profile's
effective resolved peak policy (inherited from central `provider.peakDefaults`,
overridden by `peakPolicy.override` or legacy `peakWindows`, or disabled by
`peakPolicy.enabled: false`) is also the admission gate: an open enabled window
makes the profile ineligible with condition blocker `peak-window` and nomination
refuses `provider.profile.unavailable` at exit `2`, while a disabled profile skips
both gates and the watch for that profile alone. When the nominated profile's
effective policy declares an open window, the lane is
stopped with one bounded-grace stop, parked with cause `peak-window` and the
window's end, and resumed in the same invocation once the end is observed — the
same session, branch, and worktree, and exactly one `stop`, one `parked`, and, on
resume, one `resumed`. The invocation returns one result whose summary states that
the lane was paused and resumed. Between the park and the resume the invocation
keeps the lane's own lease live at `min(lane.liveness-interval,
queue.lease-ttl / 2)`, so a second dispatch of the same work item while the lane runs is refused
`queue.single-flight`; while an un-expired standing park holds the ref it is
refused `dispatch.resume-parked` at exit `2` at resume admission, not
`queue.single-flight`. `dispatch status <ref>` explains a pause: the lane reads
`stale=false` and `delivering=true` while its owner is alive, and the additive park
fact names the cause, the recorded end, the recorded stop instant, and the
preservation classification, carried from the park record; the fact carries those
four members and no refusal, and projects no `recoveryRefusal` member. The only
refusal on the not-preserved path of a dispatch-owned episode is budget exhaustion,
recorded as the delivered terminal exhaustion record and raised as the delivered
typed question, so neither the park record nor the park fact carries a refusal
([Provider Peak Pausing](../spec/features/feature-peak-pausing.md)).

Run it as follows:

- **Expect a long invocation and a delayed answer.** A lane parked inside a window
  stays in flight for the length of the window; that is the point. Read `dispatch
  status <ref>`, `lanes`, and `board` for progress rather than elapsed time. A
  dispatch that supplies the watch also withholds its terminal classification for
  at least the applied grace plus one observation cadence after the session ends —
  about 50 s at the defaults — so a session end is reported roughly that much
  later, with pausing enabled or disabled. The withhold steps at the renewal
  cadence `min(lane.liveness-interval, queue.lease-ttl / 2)` and renews the lease
  before each step, so the heartbeat stays below the TTL even when the liveness
  interval is at or above it; an invocation that loses the lease before or inside
  the withhold returns the classified `dispatch.state-unverified` result with the
  park standing, appends no terminal lane record, and derives nothing.
- **Relax activity-keyed stall detection.** A parked lane is silent by design.
  `pm-liveness.sh`, `deliver-ticket.sh`, `ceo-loop.sh`, and any operator probe with
  the same shape must be relaxed or must exclude a parked lane before a lane is
  dispatched into a window; otherwise the probe kills the waiting invocation and
  orphans the park.
- **A non-disabled profile with an effective window, on a harness that declares
  `terminate`, is pausable.** A profile with no explicit windows inherits the
  nominated providers' central `provider.peakDefaults` entries (DeepSeek ships
  Mon-Fri UTC 01:00-04:00 and 06:00-10:00); an explicit `peakPolicy.override` or
  legacy `peakWindows` replaces the inherited defaults, and
  `peakPolicy.enabled: false` disables both admission gating and lane pausing for
  that profile alone. The shipped `provider.profiles` branch is still empty, so a
  host that declares no profile runs no lane, while the shipped central defaults
  apply as soon as a profile nominates a provider that carries them. Declare
  windows on the profile your lanes are nominated to, or rely on the central
  defaults, and run on a harness that declares the terminate operation; a
  terminate-less harness never pauses.
- **Outside-lane sessions wait before spawn.** Coordinator and loop session spawn
  and resume resolve the configured base profile (`provider.profiles.preferenceChain.base`)
  and its effective peak rules directly from the repository configuration, evaluate the
  open effective window, and wait until its end through the injected
  `sessionPeakDelay` before starting; a disabled or rule-less profile, an absent
  chain or base, or a non-governing day proceeds immediately. This parking is
  pre-spawn only: an already-running non-lane session is not watched, parked, or
  recorded, attach and liveness are not gated, no queue park record is written,
  internal OpenCode subagent sessions are not intercepted individually, and the
  lane-only in-flight residual does not cover outside-lane sessions.
- **Request the pause yourself with `dispatch stop`.** `dispatch stop <ref>
  --cause <cause> [--until <iso>]` sends the same bounded-grace stop to a running
  lane and parks it under the closed cause set `peak-window | owner-hold |
  maintenance`. `peak-window` and `maintenance` require `--until` at the declared
  end, accepted in the canonical `Z` form (`2026-11-12T12:00:00Z`) or the exact
  millisecond form (`2026-11-12T12:00:00.000Z`); `owner-hold` has no end and
  refuses `--until`. An unknown cause, a missing end, a past end, or a
  non-canonical end is `input.value.rejected` before any lane is read, and `--all`
  is mutually exclusive with a `<ref>`. A lane that is terminal, absent, has no
  session, is already parked, or whose session cannot be confirmed stopped is
  refused `queue.precondition.unmet` and nothing is written. The park lands only
  after a confirmed terminate, and the owning invocation re-reads the park after
  its collection resolves and waits and resumes, so the stop's answer is not the
  resume. Because a fresh session's argv carries only the deterministic,
  non-repository-scoped `ticket-<REF>` title, run at most one lane per work-item
  ref per host: a separately invoked stop resolves the exact argv identity and
  could otherwise reach a same-titled session in another repository.
- **A parked lane whose invocation is gone is visible, not hidden.** `dispatch
  status` then answers `stale=true` with the park fact and its recorded end; the
  next invocation, or the delivered operator resume path, recovers the standing
  park before any new episode and before the invocation's first session, so an
  unrecoverable park is a refusal that starts no session and names the stuck
  references the repository-wide recovery pass reports. A resume or re-dispatch
  while the park has not expired is refused `dispatch.resume-parked` at exit `2`
  and writes nothing; a standing `owner-hold` park has no expiry and refuses a
  direct `dispatch <ref>` the same way until the operator's explicit resume.
- **One declared residual.** A lane admitted while its nominated profile's window
  is already open is parked at the first observation, so up to one observation
  cadence plus the applied grace of billing precedes the park. No billable call
  follows the park instant.
- **Turn pausing off deliberately.** `lane.disable-peak-pausing: true` restores
  admission-gating-only behaviour, composes no watch, and makes `lanes --json`
  report `peakEnforcement.mode: "iteration-start-gating"`; a harness that declares
  no terminate operation reads the same value with pausing enabled, because no
  watch is composed for a harness that cannot stop its session. A profile's
  `peakPolicy.enabled: false` independently disables both admission gating and
  lane pausing for that profile alone without changing sibling profiles.
  `dispatch stop` keeps working either way.

### Pausing delivery

Pausing a delivery is an operator act with a closed three-cause vocabulary, a
product-wide form, and a durable record on the change itself.

**The three causes and their end rules.** `dispatch stop <ref> --cause <cause>
[--until <iso>]` admits exactly three causes:

- `peak-window` — the peak-window pause; `--until` is required and must lie after
  the request instant, accepted in the canonical `Z` form
  (`2026-11-12T12:00:00Z`) or the exact millisecond form
  (`2026-11-12T12:00:00.000Z`).
- `owner-hold` — an indefinite operator hold with no end; `--until` is refused
  (`until-unsupported`), and the park carries no `until`.
- `maintenance` — a maintenance window with a declared end; `--until` is required
  at the declared end and the park resumes at that end.

An unknown cause, a missing required `--until`, an `--until` on `owner-hold`, a
past end, or a non-canonical end is the typed `input.value.rejected` refusal at
the grammar boundary before any lane is read, and nothing is written. Each
accepted cause drives one bounded-grace stop through the same stop engine: the
grace is the smallest of the profile's declared grace default,
`coordinator.kill-grace`, and the time to the declared end; the park record lands
only after a confirmed terminate with the closed preservation classification
(`preserved` or `session-state-not-preserved`).

**Product-wide pause with `--all`.** `dispatch stop --all --cause <cause>
[--until <iso>]` enumerates the product's live lanes and decides every one of them
before any signal is sent. A parkable lane is parked through the same stop
engine; a lane the engine leaves running is reported with its reason from the
closed left-running set — `commit-in-flight` when a commit is in flight for that
lane, and `harness-cannot-preserve` when the selected harness declares no
terminate capability or the session cannot be preserved. The report prints
exactly one line per live lane:

```
ref=<ref> parked cause=<cause> episode=<id> [until=<iso>]
ref=<ref> left running commit-in-flight
ref=<ref> left running harness-cannot-preserve
ref=<ref> refused <detail>
```

Nothing is signalled that the report says is running; per-lane decisions are
recorded before any signal, so the report and the acts cannot disagree. Every
lane validates the declared `--until` against the one shared decision instant,
while each lane's park record stamps `stoppedAt`, `evaluatedAt` and `graceDeadline`
from the instant immediately before that lane's own stop. A failed pause-frame
append on a parked lane discloses additively beside the unchanged park outcome —
a `capsule` disclosure member on that lane's report entry, and the human suffix
`capsuleAppend=failed code=<code>` only when the append failed. A lane
already parked, a terminal lane, and an unresolvable identity answer with their
delivered classifications, and `--all` with a `<ref>` positional is refused
`input.value.rejected` at the grammar boundary.

**The owner hold is released only by the operator.** An `owner-hold` park never
resumes automatically: a peak window that opens, a daemon restart, and every
automatic resume and recovery pass leave its park record byte-unchanged. A
standing `owner-hold` park is admission occupancy, so a direct `dispatch <ref>`
is refused `dispatch.resume-parked` at exit `2` naming the operator resume
(`queue release <ref> --holder <operator>`) instead of starting a session. Only
the operator's explicit resume closes the pause — `queue release <ref>` in the
operator composition appends the recovered record and closes the pause even when
no live lease remains, and a release naming another holder closes the standing
pause and then answers the delivered `queue.lease-conflict` rather than a `noop`;
a failed pause-frame append on a release discloses beside the unchanged release
outcome through the additive `capsule` member. `queue release --park owner-hold`
records the
no-expiry owner-hold park beside the `dispatch stop --cause owner-hold` writer.
The read-time owner hold (marker file or environment value) stays a separate
gate that writes no park record of its own.

**Where the pause is recorded.** Every lane park episode of the closed
lane-episode causes (`peak-window`, `quota-exhausted`, `balance-below-floor`,
`owner-hold` and `maintenance`) appends exactly one `delivery.paused` frame to
the parked ref's own change capsule `events.jsonl` in the parked ref's change
folder, under the additive envelope `delivery.capsule.event.v6` with the
`dispatch` writer. The payload carries `cause`, `startedAt` and `episodeId`, and
`until` only where the park carries a declared end. The resume appends exactly
one `delivery.resumed` frame under the same episode id with `episodeId`,
`endedAt`, `resumedBy` from the closed set `operator | window-end |
daemon-recovery`, and optional `preservation`. Capsule appends are non-gating: a
failed append discloses beside the unchanged stop or resume outcome — on a
single stop through the additive `capsule` member and the human suffix
`capsuleAppend=failed code=<code>` when it failed, on a release through the
additive `capsule` member, and for automatic park and recovery producers through
the owning dispatch run's warnings or the daemon log line — and a ref
with no change folder discloses the classified `capsule.folder-absent` absence
instead of writing elsewhere. A `liveness-stall` park and a queue-entry condition
park (`provider-window`, `provider-quota`, `preempted-for-close-item`) write no
capsule pause frame, and older capsules parse unchanged with no migration.

**End-of-window and daemon-start resume.** A `maintenance` park resumes at its
declared end through the delivered preservation-routed resume: the owning
invocation's wait (which loops on its renewal cadence until the resume answer is
no longer `waiting`) or read-time expiry closes it with `resumedBy: window-end`,
the automatic park-recovery pass closes with the same `resumedBy: window-end`, and a daemon that starts after the
declared end runs the daemon-start park recovery once after its reconciliation
and resumes the lanes it finds parked for that window with
`resumedBy: daemon-recovery`. A `preserved` park resumes the
session on the same branch and worktree with no restart ordinal; a
`session-state-not-preserved` park routes to the interrupted-lane recovery. Peak
window ends, quota resets and maintenance ends share the same window-end route;
an `owner-hold` lane is never resumed by any automatic path. `queue release --park
maintenance` is refused with `input.value.rejected` in both the command layer and
the mirrored edge runtime before any read or write.

## 2. Inspecting one delivery

Four read-only queries answer the per-reference inspection questions without
reading any of the shell's files:

```
dispatch status <ref>                  # lane view for one reference
dispatch log <ref> --tail 200          # bounded tail of the harness's own stdout
dispatch is-delivering [<ref>]         # 0 in progress, 1 not in progress
dispatch last-message <ref>            # the session's final assistant message
```

Each takes the global `--json`. A query that needs repository identity resolves it
with persistence disabled, so no checkout marker is created, repaired, or
re-persisted. All four read only typed state: no ledger append, no fence, no
process start, no deletion, no network call, and no read of
`tmp/deliver-ticket/**` or `.ai/local/delivery/**`. One `status` answer costs at
most one bounded lane read, one bounded park-record read, one bounded
lane-push-record read, one bounded lane-sync family read, one bounded identity-only
store projection read for the seats, one bounded read of the recorded session's own
run columns (taken only when the lane carries a session identity and the harness
declares `session-introspection`), and one bounded artifact or transcript read.

**Inspect a live delivery.** `dispatch status <ref>` reports `delivering`,
`marker` (`active`, `terminal`, or `absent`), `probe` (`live`, `dead`, `unknown`,
or `not-applicable`), the owner `pid`, the `sessionId`, the lane facts
(`attemptId`, `harness`, `iterationOrdinal`, `restartsConsumed`,
`ownerStartedAt`, `lastToken`, `lastOutcome`, `recordedAt`), and — for a worktree
lane — `worktreePath`, the directory the lane is working in. It also carries the
lane's own push as `lanePush`, `lanePushBranch`, `lanePushHead`,
`lanePushCause` (only on a refusal), and `lanePushRecordedAt`, rendered only when
the lane recorded a push. Read it as:

- `marker=active` with `probe=live` is a live delivery; `delivering=true`.
- `marker=terminal` is a finished lane; `lastToken` and `lastOutcome` carry the
  recorded outcome. A terminal lane is never stale.
- `marker=absent` is a successful answer at exit `0`: no lane exists for that
  reference in this repository.
- `stale=true` means an `active` record whose recorded owner is confirmed gone.
  The lane is inspectable but **not repaired**: the read never rewrites, clears,
  or resets it, because a stale lane is still the resumable artifact. A stale
  lane does not block a new delivery; the queue lease remains the exclusion
  mechanism for the lane itself.
- `probe=unknown` (an unreadable process table) never asserts staleness: the
  durable state stands, and the answer says so rather than guessing.

**Read the session activity.** The same answer carries `sessionActivity` —
`sessionActivity=<state>` and `sessionActivityAt=<instant|none>` — whenever the
fact is present. `working` is a run in flight on the recorded session's own row,
and `sessionActivityAt` is then that run's start instant; `idle` is a readable row
with no run in flight, and the instant is the published end; `unknown` is a harness
that declares no `session-introspection`, an unreadable store, an unknown session,
or a row without the run-lifecycle columns, and the instant is `none`. This is the
discriminator the owner probe cannot be: the probe reads the wrapper's process
facts, so a lane whose session keeps working after its wrapper returned can read
`probe=unknown` or `probe=dead` while `sessionActivity` reads `working`. The fact
costs one bounded read, taken only when the lane carries a session identity and the
harness declares the capability, and an absent fact leaves every delivered member
and line byte-identical (`unknown` adds only its two lines).

**When a resume is not observed.** A resume whose resumed run does not start within
`lane.resume-start-bound` (default `120 000` ms) — or whose run source cannot answer
at all — returns one classified outcome instead of the previous run's result:
`result=partial` with `dispatch.resume-not-started` at exit `1`, and one closed
reason, `not-started` or `activity-unobservable`, in `detail.reason`. That
invocation is over: one attempt record, no terminal lane record, no restart ordinal,
no signal to the session, and the lane stays `active`. Read `sessionActivity` before
re-issuing the resume: re-issue it once the fact reads `idle`, and raise
`lane.resume-start-bound` when the provider's start is genuinely slower than the
declared bound. A resume never forces a fresh spawn and never retries on its own.

**A lane whose worktree was removed while it stayed active.** A not-observed resume
leaves the lane `active`, so a later invocation must still be able to resume it. If
the recorded worktree is gone and the recorded session is proven idle (its run is
not in flight), the next resume restores a worktree only at the verified owned
recorded placement path, from the identified delivery branch (the newest lane-push
or lane-sync record's delivery-convention branch, or the unique convention-matching
local branch) and the recoverable recorded commit resolved only from durable
recorded heads (the unique head recorded for that branch by lane-push `head` or
lane-sync `headAfter`/`headBefore` records — a live local branch tip is never a
restore candidate, so with no recorded head the arm refuses
`recorded-commit-unavailable` without spawning, and one recorded head plus a later
local commit restores at the recorded head, not ambiguous), detached at that
commit; HEAD verified equal to the recorded commit before re-entry, and the
current or advanced base tip is never substituted. Typed non-destructive refusals
carry the path and a closed reason — `run-live` or `run-unobservable` while the
run is in flight or its state cannot be observed, `path-other-lane` when the path
belongs to another lane, and `recorded-commit-unavailable` or
`recorded-commit-ambiguous` when no recorded head resolves or facts disagree — as
the provisioning refusal (`lane-worktree-missing` or `worktree-provision-refused`)
on the provisioning refusal path and as the failure's additive
`error.provisioningRefusal { path, code, reason }` otherwise; a refusal removes no
existing path, starts no session, and never reconstructs uncommitted work, and
nothing is re-provisioned while the run is in flight or its state cannot be
observed, because resuming would attach a second client to a working session.
Recovery and reuse stay within the formula countable bound: with W the number of
worktrees registered in the clone (one `rev-parse --absolute-git-dir` read per
`git worktree list` entry) and b = 1 when a reuse resume is on a delivery branch
(else 0), a missing-worktree recovery resume issues at most 7 + W + 2 local git
invocations (including `addWorktree` and the restored HEAD verification) and an
existing-worktree reuse resume issues at most 6 + W + b + 2 local git invocations
(including the reuse verification), where the extra 2 are one merge-base read
and one show for the lock-class table used by the commit fence, counted through
the injected git child runner
(`gitChildRunner`), with no new poll loop, timer or spawned process outside that
injected git seam; cleanup issues only its dirty-refusing `removeWorktree` seam
invocation. An existing recorded worktree off the current placement path is reused
on the other-lane ownership test alone; the verified owned-placement check belongs
to the missing-worktree recovery arm. Provisioning appends no lane record; the
acquisition record stands, and only the run path writes `dispatch.lane`.

**A stall on a resumed run that ends no run.** The stall ladder is admitted on a
resumed iteration only once the run's start is observed, and it is evaluated at the
run's own persisted end. A run that ends on its own is classified by the ordinary
derivation and is never terminated or restarted; a terminate act may cause an end
but never publishes one, so an act that publishes no end leaves the lane `active`
with the typed failure answer and its stall evidence, `sessionActivity` still
reading `working` until the run ends by itself, and the same operator exit: wait for
`idle`, then re-issue the resume or use the delivered stop path.

**Read the seats.** The same answer carries the lane's seat binding and its
comparison against what the harness actually recorded. `seats` is one line per
roster agent — `seat agent=<agent> name=<seat> model=<model> variable=<variable>` —
in roster order, bounded at 32 entries with a counted `seatsTruncation`. The
comparison reads `seatVerificationBasis`, `seatVerificationAt`,
`seatVerificationCounts`, and one `seatVerification` line per recorded group
(`session`, `recorded`, `binding`, `verdict`), bounded at 64 entries; the counts
cover the whole pass, so they can exceed the groups the lines show. Read it as:

- `seatVerificationBasis=recorded` means the lane record itself carries the
  binding that was resolved at admission. `resolved-at-read` means a lane that ran
  before the binding existed: the set was resolved from the current configuration
  at read time, is disclosed as non-authoritative, and is never written back. A
  lane the record has no set and no nomination for answers no seat member at all —
  never an empty list and never an implied match. A store the read cannot open
  answers the seats alone, with no `seatVerification` member.
- `verdict=diverged` is a real finding: the recorded model differs from the
  binding. `unbound` names an agent that ran with no binding entry — an agent no
  profile binds, a harness built-in, or a definition installed only in the machine-
  global configuration. Neither is fixed by re-running the query or silencing the
  record; the remediation is the configuration (declare the seat, put the agent's
  definition in the checkout, or remove the definition), and a `diverged` verdict
  can also mean a machine-wide harness configuration outranks the repository's.
- A seat that ran two models appears as two `seatVerification` lines and **one**
  differing identity, because the fold counts a `(attempt, session, agent)`
  identity once. `lanes list` answers the fleet question with
  `seatBounds=bound:<n>,diverged:<n>,verifiedAt:<instant>[,entriesOmitted:<n>]`;
  `lanes show <ref>` carries the per-seat list, the stored verification entries,
  and the counted `seatWalkTruncation` line when the walk reached its declared
  1,024-session bound. When `entriesOmitted` is present the newest record's entry
  bound cut its entry set, so `diverged` counts only the kept entries and is a
  lower bound rather than the whole pass. No surface carries a cost or token
  figure.

**Gate on `is-delivering`.** Use the per-ref form when one delivery is in
question and the ref-less form to ask whether the repository is busy; the
ref-less form lists up to 20 delivering references and one truncation fact when
more exist. Both exit `0` for "in progress" and `1` for "not in progress", and
`--json` carries the boolean in `data` with no error object. Use the payload
fact, not the exit digit, in a scripted consumer: exit `1` is a negative answer,
not a failure. An active lane whose owner is confirmed gone answers "not in
progress", so a stale lane never makes a reference or the repository look busy.

**Diagnose from the bounded tail.** `dispatch log <ref> --tail 200` returns the
newest lines of the streaming harness's own stdout, oldest-to-newest; `--tail`
defaults to 50 and accepts `1..500`. The reader stitches the newest two retained
files in name order, drops an unterminated tail (a torn write), and returns a
snapshot of what was durable when it ran — an append or a segment switch in
flight may not be in the answer, so re-run the query. When a bound binds, the
answer carries exactly one truncation fact (`scope`, `bound`, `omittedLines`);
the retained window is two files, so the newest file is not the whole story.

What the tail does **not** contain:

- the opencode child's stderr — that is the shell's `tmp/deliver-ticket/<REF>.log`,
  which the shell's `--log` tails;
- the wrapper's own progress lines — those go to the wrapper's terminal.

For opencode the typed tail is the JSON event stream, not human log text. A
`no-log` answer (`available=false`, exit `0`) means **no artifact exists for that
reference**, with two causes: the lane's adapter is one-shot (Claude Code streams
nothing) or the lane predates the artifact family. It never means "nothing ran";
`status` still answers the lane. An unreadable file answers `unreadable` at exit
`1`.

**Read the PM's final message.** `dispatch last-message <ref>` returns the
session's final assistant message, flattened to one line and bounded to 512
characters with registered credential values replaced before the bound. `final`
is true exactly when the lane is terminal **and** the stored message's own recorded
instant is later than the acquisition instant of that terminal record's attempt: a
message older than that instant belongs to an earlier run, so the answer stays not
final and a resumed run that ends without writing assistant text never presents the
previous run's message as final. On a live lane the answer is the
latest message observed so far and may be partial, so treat it as provisional.
The query is capability-gated: opencode supports the read, while a Claude Code
lane declares the `session-introspection` gap and answers `capability-gap`. Every
negative answer is one closed reason — `no-lane`, `capability-gap`,
`session-unknown`, `no-message`, or `unreadable` — at exit `1`, with the fact in
the payload.

The per-ref queries never compose a sentence from a classifier or derivation: a
`last-message` answer is the transcript's own text, and an unavailable answer
names why. Contract detail is in [Dispatch Engine](../spec/features/feature-dispatch-engine.md).

## 3. Reading the gate

Eligibility for a repository is the conjunction of four conditions, in the
declared order:

| Condition | What it means |
|---|---|
| `truth` | No false-success incident in the window and no unresolved divergence |
| `coverage` | The counted dispatches cover the eleven result tokens (exposure only) |
| `floor` | At least 20 counted dispatches or 7 consecutive UTC dates, whichever comes first |
| `corroboration` | Every counted success claim has the evidence its outcome family requires |

Two reads report the same derivation, so they agree over one ledger:

```
dispatch dual-run summary --repo <host/owner/name> --json
```

reports `verdict`, the four `conditions`, `countedDeliveries`, `cleanDispatches`
(the corroborated counted attempts), `consecutiveCleanDispatches` (the trailing
clean streak), and `unmetConditions`. `unverifiable` is a window-level verdict
carried with `truncation`, never a fifth condition status.

```
clones list --json
```

reports, for every `ready` row, `reversible` and a `handoverGate` block with the
same `verdict`, the same four `conditions`, `countedDeliveries`, and
`cleanDispatches` (the `repos list` alias returns the same row data under the
delivered `repos.v1` payload). The row is evaluated at read time, over that row's
own repository identity, so a fleet read answers "which condition is open per
repository" without a new command. Read it as: the open conditions name what
blocks a flip, and a `cleanDispatches` that does not grow means the engine path is
not accruing corroborated deliveries.

A row whose ledger cannot be read is a classified failure (`repos.state-unavailable`)
rather than a fabricated row, and a first-use repository reports the empty-window
evaluation with `countedDeliveries: 0`.

## 4. Flipping a repository and reversing the flip

A flip is a separate owner act, never a side effect of a delivery:

```
dispatch handover <host/owner/name>            # flip once the gate reads eligible
dispatch handover <host/owner/name> --revert   # restore dual-run
```

- A met bar records the flip; its `data` reports `operation=authoritative`,
  `recorded=true`, `reversible=true`, and the four `met` conditions, and moves
  only that repository.
- A readable but unmet bar is a clean refusal at exit `1` naming every unmet
  condition; nothing is recorded.
- A repository already `authoritative` answers an idempotent noop: its `data`
  reports `recorded=false`, `reversible=true`, no second record.
- `--revert` records a reversal and its `data` reports `reversible=false`; history
  is preserved, never deleted. Repeating the revert on a `dual-run` repository
  answers an idempotent noop with no conditions, no verdict, and no truncation — it
  changes no authority, so a torn attempts ledger cannot refuse it.
- An unreadable or torn **handover** ledger is still a classified
  `dispatch.state-unverified` refusal at exit `2`, on every path.

`clones list` (and its `repos list` alias) reflects the same fact per row:
`reversible` reads `true` for a flipped repository and `false` after the reversal,
and other repositories are unaffected.

## 5. The shell fallback

The shell stack is the documented fallback, not a deprecated path:

- In `dual-run` the entry points behave as delivered: same arguments, same
  outputs, same exits, no pointer.
- After a flip, the same invocations exit `0`, keep the five-key delivery-summary
  tail (`result`, `pr_url`, `exit_code`, `closeout_unverified`, `last_message`),
  and print one bounded `[deprecation]` pointer on **stderr** naming
  `dispatch <ref>` and `dispatch handover <repo> --revert`. The scripts stay
  executable, and stdout is byte-identical across the two authority states.
- Reversibility is read from the engine surface (`dispatch handover` data or the
  fleet row), never from shell output.

**The shell fallback keeps its own resume behaviour (declared residual).** The
bash wrappers are not edited by the resumed-run rule: `deliver-ticket.sh` and its
siblings keep their own resume, so a shell resume still classifies at the client
process's close and its answer is outside the typed binding. Their summary, exits,
pointer, and retirement path are unchanged, and an operator who resumes through the
shell owns that difference; the typed `dispatch <ref> --resume-prompt` is the path
whose completion is bound to the resumed run's own persisted start and end.

**Parity enforcement is typed-lane behavior (GH-386).** The typed engine
evaluates the `pr-open` parity precondition at its derivation arm — it reads the
local branch head against the pull request's head, pushes the change branch
fast-forward exactly once to the push remote the seam resolves by one bounded
local configuration read when the heads are unequal, re-reads parity once, and
classifies an unresolvable push as a typed failure that retains the PR URL.

**The session-side push is a product surface, not a wrapper convention.** The
prompt-required `push <ref>` command runs at `pr_creation`, after the
phase-completion commit is landed, and it is reachable from typed and shell lanes
alike: any lane that runs the `pm` agent with the installed binary is instructed to
run it, because the `pm` definition's `pr_creation` step and the built
lifecycle prompt both state the rule. The evidence fold into the attempt record
(`lane-push:<verdict>`, plus `lane-push-cause:<cause>` on a refusal) and the
`dispatch status` `lanePush` fact are typed dispatch surfaces only — the bash
wrappers' own bookkeeping reads neither — and the wrappers' own push behaviour,
five-key tail, and exits are unchanged. A lane that runs no `pr_creation` step (a
custom prompt, or a harness running no `pm` agent) performs no session-side push;
for that lane the merge bar plus the engine's ensure-push remain the backstops. The
bash fallback gains **no** parity enforcement and no lane-push record: a fallback
`pr-open` summary makes no parity claim. An operator who chooses the fallback owns
the head check the typed lane performs by construction; the divergence is declared,
never silent, and the fallback's documented status and retirement path are
unchanged ([push reference page](../planning/oss-tooling/milestones/m4/commands/push.md)).

**Typed push outcome and recorded-timestamp timing.** After a `pushed` verdict the PR-tail `push <ref>` returns a typed additive `prOutcome` from one bounded open-request listing for the resolved repository and target: confirmed absence returns a `create-or-link` action carrying repository, target, delivery branch and head with zero waits and zero check-run polls, and racing-create reuse links that existing request identity when a concurrent matching PR appears instead of suggesting a second PR; a branch-matching request whose `sourceHeadSha` is absent or differs is `stale` with its request identity and head; a read-failed, page-saturated, ambiguous or unresolved-context listing is `unknown` with its reason — neither `stale` nor `unknown` suggests a second PR and push never creates a PR. A matching head yields one bounded `observed` snapshot (`pending`, `red`, `green` or `unknown`) from a single check-run page read (read failure or page saturation is `unknown`); push performs no bounded CI wait, no budget wait and no polling loop within `lane.ci-wait` or `merge.held-landing-budget`. On an observed matching head the head-specific held-landing evaluator runs once at the evaluated head, preserving the elapsed budget, the deduplicated wake (`q-held-<changeRef>-<headSha12>` appended once), the engine-owned ready path, and merge-time checks including red and pending refusals, with no supervisor or external timer. The additive `timing` projection measures `publicationToPrCreation` from the newest `dispatch.lane-push.recordedAt` at or before `prCreationRecordedAt` (the newest capsule `phase.transition` pr complete `occurredAt`; otherwise absent `missing-event`) to PR creation, `ciExecution` from PR creation to terminal CI, the newest `merge.gate-verification.verifiedAt` at the evaluated head, and `terminalCiToMerge` from terminal CI to the newest `merge.transaction.recordedAt`; a missing future event is absent with a reason and never zero, recorded timestamps only are used, existing records and wait defaults unchanged, and the additive fields carry refs, SHAs, check names and numbers only — no tokens or raw logs. The human renderer stays within 16 lines and 2 KiB.

### Where a refused push is read

A refused lane push has three surfaces with one vocabulary: the lane's final
message, the attempts digest (`lane-push:failed` beside `lane-push-cause:<cause>`),
and `dispatch status <ref>`. Diagnosis needs no head comparison and no git command.
The vocabulary is closed: `protected-ref`, `non-fast-forward`, `auth-rejected`,
`remote-unavailable`, `spawn-failed`, `timed-out`, `unsafe-branch` (never recorded;
refused before any child), and `unclassified`. A missing or ambiguous push
destination, or a remote path that no longer resolves to a repository, is
`remote-unavailable`; an HTTP 403 or a `Write access … not granted` rejection is
`auth-rejected`, never `remote-unavailable` or `unclassified`.
The remedy is unchanged in kind — fix the remote state (a protection, a permission,
a changed remote address) and re-run or resume the push, or re-dispatch; the
engine's ensure-push still reconciles a pushable branch by itself.

An absent `lanePush` fact is one answer covering three states it does not
distinguish: the push never ran, a pre-act resolution refusal appended no record by
design, and the act landed while its record did not. Read the lane's final message
for the pre-act arm, and treat the recorded instant as the fact's age: the recorded
head is the branch head at that instant, not a live remote-equality claim.

### Where a sync is read

The sync's record and answer carry one closed vocabulary: `up-to-date`,
`synced`, `conflicted`, `failed` (with `sync-cause:<cause>` from the delivered
`remote-unavailable`, `auth-rejected`, `spawn-failed`, `timed-out`, or
`unclassified` set), and the answer-only `sync-budget-exhausted`, which records
nothing. The lane's final message names the sync outcome, `sync <ref> --check`
re-reports the newest record plus `behind` without fetching, and the attempts
digest carries `sync:<outcome>` in the reserved evidence. A conflicted sync names
the paths and aborts the merge; an unmet merge precondition is the delivered
`merge.transaction-aborted`; neither creates a pull request and neither consumes
the lane's sync iteration.

The sync merge invokes git with fixed-argv
`-c rerere.enabled=false -c merge.conflictStyle=merge merge --no-ff --no-edit <baseHead>`
so local `rerere` cache and `diff3` conflict style cannot alter the markers. A
conflict whose every conflicted file is readable within 1048576 bytes, strict
UTF-8 (UTF-8 decode/re-encode reproduces the read bytes), and whose every
git-produced conflict hunk is parsed line-wise (equal-length sides paired by
index) resolves by rule: identical pair lines, including identical intervening
lines inside folded multi-line hunks, are preserved verbatim; every differing
pair must be a same-key front-matter line on `last_updated` (strict valid
`YYYY-MM-DD` calendar date, later date wins) or `related_changes` (single-line
inline flow list of work item keys matching `^[A-Z][A-Z0-9]*-[0-9]+$`,
deduplicated union preserving lane list order first then base-only entries in
base order, serialized as a double-quoted inline flow sequence preserving
indentation), with at least one recognized differing pair per conflicted file
and at most one differing pair per key. Single-line, adjacent-key multi-line and
folded multi-line hunks all resolve; only differing pair lines are replaced
(preserving every other byte including BOM, line endings, and trailing newline;
a resolvable hunk at EOF whose source lacked a trailing newline ends the file
with one newline), the resolved files are staged with `git add -- <paths>`, and
the two-parent merge commit completes with fixed-argv
`git -c commit.cleanup=strip commit --no-edit` carrying only git's generated
merge subject with no `# Conflicts:` or `#\t<path>` commentary. The outcome is
the existing `synced` with `iteration: 1`, `headAfter`, `consumed: true`, and
additive `resolved`/`resolvedTotal` fields present exactly when a resolution
occurred (absent on a clean merge and on every other outcome); `resolved` entries
`{path, lines}` are sorted by unique path with lines in `last_updated`,
`related_changes` order and cut to the largest whole-entry prefix fitting the
1024-byte record while `resolvedTotal` keeps the full count; the zero-fit form is
`resolved: []` with `resolvedTotal >= 1`. `--check` echoes both from the newest
record, the human answer renders `resolved=<path>:<line>+<line>;...` only when
`resolved` is non-empty and `resolvedTotal=<n>` whenever present (including the
zero-fit form) within the unchanged 16-line and 2048-byte bounds, and the outcome
vocabulary, grammar, and exit projection are unchanged. The parser fault set
fails closed as `conflicted` with the merge aborted and head and tree untouched
and no resolved fields: a markerless/modify-delete path or zero recognized
differing pairs; a marker-like line outside a hunk; a missing or unterminated
marker; a `diff3` `|||||||` section; a surplus marker line inside a hunk side;
unequal hunk sides or an empty side; a differing pair that is not a recognized
front-matter line, has different keys, or has a malformed date/list value; a
repeated differing pair for the same key (a second hunk or pair); a multiline
list or non-key differing line; and an unreadable, over-1048576-byte, or
non-UTF-8 file. Any other conflict — another hunk line, another conflicted file,
a markerless or modify/delete path, a `diff3` section or unrecognised marker
shape, an unreadable or over-1048576-byte conflicted file, a multiline list, or
a malformed date or non-work-item entry — stays `conflicted` with
`paths`/`pathsTotal`, the merge aborted and the head and tree untouched, with no
resolved fields. A resolved-file write failure, a non-zero `git add -- <paths>`,
or a non-zero `git -c commit.cleanup=strip commit --no-edit` after staging runs
`git merge --abort` once and reports the existing `failed` arm with code
`merge-failed`, never `conflicted`, restoring head and clean tree. The
`MERGE_GIT_OPERATIONS` union is unchanged; the conflict-path staging, commit,
and abort belong to the existing declared `append-only-merge` member.

A lane whose tail stopped downstream re-enters at
`sync <ref>`: a spent lane still fetches and answers `up-to-date` when its branch
contains the base, and is refused only when a merge would be needed. A
recorded-lane resume (`--resume-prompt` with a resolved recorded lane carrying a
session identity) is admitted past the consumed sync iteration; a fresh dispatch
keeps `queue.sync-budget-exhausted` with `lane:<ref>; iteration:<n>` in
`error.summary`. The admission order, the unreadable-family fail-closed refusal,
per-ref scope, and the error identity and table are unchanged, with no CLI help or
grammar change. The recorded-lane resume's skips-only scope is the sync-iteration
verdict alone: every other admission verdict (single flight, declared-path overlap,
unreadable scope, repository exclusivity, declared budget and the numeric-cap
fallback) still applies to a resuming lane. On the dispatch claim's recorded-lane
resume path, live-scope re-resolution runs outside the fence (a live lease observed
inside the fence whose ref is not in the pre-fence declared-scope list returns an
internal retryable non-refusal signal, never surfaced as a refusal), every
`state.store.torn` and `state.lock.busy` during lane resolution
(`existingLane`/`resolveDispatchLane`), pre-fence scope resolution
(`laneDeclaredScope`/`claimLease`) or the claim (`claimDispatchLease`) is retried
through the injected `claim-fence` delay until the queue lease TTL (90 000 ms
default) is spent, with a tear outliving the budget returning typed
`state.store.torn` (never no lane, a scope-less refusal or a fresh dispatch);
resolved overlap refuses `queue.lease-conflict` naming the overlap
(`holder`/`lease`/`heartbeatAgeMs`/`earliestTakeoverAt`/`overlap`/`shared`
detail), and another live lane's unreadable lease or declared-scope record is
tolerated while a refusal for the requesting lane's own unreadable record names
the requesting lane ref and bounded relative record key (`ref:<lane>; record:<bounded
key or source>`, no host path or secret); outside the GH-686 provisioning arm,
fresh-dispatch fail-closed admission, readable no-lane resolution and the park
stay unchanged. Under the GH-686 provisioning arm, a provisioning live lane is
a live lease whose ref has no durable `dispatch.lane` record and no durable
`dispatch.lane-worktree` record yet, or a newly claimed live lease whose
`acquiredAt` is later than the newest durable record's `recordedAt` and whose
recorded worktree path is absent on disk while re-provisioning runs; live-scope
resolution applies one precedence — a durable `dispatch.lane` record decides
from its newest record (a `worktreePath` reads that worktree and a pathless
record reads the invoking checkout regardless of any `dispatch.lane-worktree`
record), else the newest pre-session `dispatch.lane-worktree` record's
`worktreePath`; the provisioning live lane is provisioning pending, re-resolved
outside the fence through the injected `claim-fence` delay within
`queue.lease-ttl` (default 90 000 ms, existing 1 000 ms step), admitted by resolved overlap once
readable, and a still-live still-unreadable provisioning lane at the bound
refuses `queue.lease-conflict` detail `; scope:unresolved; ref:<ref>;
cause:retry-exhausted` naming the ref with no lease appended, while a genuinely
unreadable existing lane still fails closed with `scope:unreadable; ref:<ref>` (the absent-record arm requires a readable empty durable ledger: a failed or torn `dispatch.lane` ledger read, or a failed or torn `dispatch.lane-worktree` ledger read when no `dispatch.lane` record exists for the ref, is not an absent record and fails a fresh dispatch closed at once with `scope:unreadable; ref:<ref>` and zero `claim-fence` waits; a decisive `dispatch.lane` record is read alone so a failed or torn `dispatch.lane-worktree` ledger read never overrides it, and a resuming lane keeps its `queue.lease-conflict` overlap refusal on a readable decisive record while still tolerating another lane's genuinely unreadable or provisioning record).

`jaiship sync --open` is the post-landing form: it takes no positional and no
`--check` (a ref with `--open`, `--open` with `--check`, or a non-boolean `--open`
value is refused `input.value.rejected` before any runtime call), selects active
recorded lanes with a worktree path and open delivery requests mapped by branch
convention, skips a candidate with no recorded lane worktree (`skipped` reason
`no-lane-worktree`), caps one invocation at `OPEN_SYNC_MAX_CANDIDATES` (100), and
processes candidates sorted by ref. Each ref runs the bounded sync in its lane
worktree under the separate engine re-sync budget — every record carries
`trigger: "open-sync"` and no `iteration`, so repeated landings re-sync the same
open lane without spending its lane-owned iteration and `sync-budget-exhausted`
admission reads only records carrying `iteration`. Only a `synced` entry is
verified at the full tier with green gate reuse, and only a verified synced head
is published through the delivered lane push use case with one
`dispatch.lane-push` record; publication is `pushed` only when the pushed head
equals the verified head, `failed` with the delivered cause on refusal, and `none`
otherwise. The answer is data-bearing with per-entry `sync`, `verification` and
`publication` facts, summary counts, `saturated` and `truncated` flags, renders
at most 64 lines and 8 KiB as one
`ref=<ref> sync=<outcome> verification=<mode> publication=<pushed|failed|none>`
line per entry, and exits `0` only when every entry is `synced`, `up-to-date` or
`skipped` with verification passed and publication `pushed` or `none`; any failed,
conflicted, `sync-budget-exhausted`, verification-failed or publication-failed
entry exits `1` without stopping the other refs.

## 6. Declared residuals

Nine limits are stated so an operator does not plan around capability that does not
exist:

- **`verify deploy` target resolution** is a declared residual: the command's
  delivered behaviour is unchanged and deploy confidence is not engine-verified.
- **An effective peak policy has a summary read surface, not a window listing.**
  The engine exposes the park it causes (`dispatch status`'s park fact,
  `status.laneParks`, the board `PARKED` section, the `peak-window` park record),
  the admission refusal, and `jaiship status`'s bounded `peakPolicies[]` summary
  (`profile`, `mode`, `windowCount`, optional `graceSeconds`) with one
  `peak-policy <profile> <mode> windows=<n>` human line per rendered profile; the
  raw window intervals have no read surface and are never listed or polled.
- **The `lanes` read is profile-blind**: `QueueLane` carries no `providerProfile`
  and the lanes projection shows none, so a `lanes list` reader cannot attribute a
  running lane to a provider profile. The surfaces that do carry the nomination are
  the attempt history, the daemon and dispatch lane records, `dispatch status` (the
  lane's provider profile, the additive `providerObservation` summary, and the park
  fact), `status.laneParks`, the board's `LANES` and `PARKED` sections, the
  window-scoped spend evidence, and `provider explain`. The shared
  provider-observation refresh behind those surfaces uses validity-aware reuse
  (clear and floor failures to `maxAgeSeconds`, `provider-outage` below the 300s
  failure park TTL, credential failures below the 900s credential park TTL, and a
  parked quota token-limit only before its governing reset, with `reset_missing`
  stale) and history-derived projection samples from persisted
  `provider.observation` history with no production injection; `provider explain`
  derives the same samples and stays read-only.
- **A lane whose effective window opens after admission bills briefly before it
  parks.** Admission refuses when the profile's effective window is already open
  (`provider.profile.unavailable` with condition blocker `peak-window`), so an
  admitted lane enters outside effective windows; if a window governs a later
  instant, the watch stops it at the next observation: one observation cadence
  (`lane.liveness-interval`, 30 000 ms default) plus the applied grace
  (`coordinator.kill-grace`, 20 000 ms default) at most, and no billable call
  after the park instant. There is no pre-session park; an unexpected peak charge
  is read against that bound before anything else is suspected.
- **A machine-wide harness configuration can still outrank the repository's own.**
  The committed binding block binds every roster agent, and the store pivot is what
  catches a machine-wide or managed configuration that wins anyway: the divergence
  is recorded and shown, never prevented. Prevention covers what the repository
  owns; the pivot covers the rest.
- **An agent outside the roster is detected, not prevented.** A harness built-in, or
  a definition installed only in the machine's global configuration and declared in
  no checkout definition, cannot be bound by any committed configuration and cannot
  be refused at admission. It appears as the `unbound` verdict on the first
  verification pass. Putting its definition in the checkout and giving it a seat is
  the remediation.
- **A lane dispatched under another brand identity binds none of the block's 25
  names.** The committed block pins this repository's primary working name
  (`OC_JAISHIP_…`). The `delivery-os` compatibility alias, or a
  `<PREFIX>WORKING_NAME`-family variable in the launching shell, makes the lane
  compute its record's names under that identity: the block's names never reach the
  child, none of them supplies a model, and the pivot reports the 24 seats outside
  `pm`'s per-spawn `--model` belt as differing. It is detected, never prevented;
  admission compares the profile to the roster and never the block to a resolved
  prefix.
- **The lane containment allows the default state root with worktree and local-scope carve-outs.**
  The committed permission block allows `~/.jaiship-state/**` and denies every
  other external directory, with ordered carve-outs that keep sibling managed
  worktrees under `~/.jaiship-state/worktrees/**` external-denied, allow the
  repository-shared local scope `~/.jaiship-state/projects/*/local/**` for
  external/read/edit, restore the base `*.env` ask and `*.env.*` ask with
  `*.env.example` allow after the state-root read allow, and allow edit on the
  worktrees and repository-shared local subtrees while the rest of the state
  store stays edit-denied for coder/pm/contract-author (the four edit-* seats
  keep their override). A lane whose host root resolves through an absolute
  `<PREFIX>_STATE_DIR` override, a repository-local default, or the prior
  identity's root has that root denied to its read, grep and edit tools. The typed
  commands still open the resolved root; the confinement is the harness tool
  surface. Extend the committed `.opencode/opencode.jsonc` block with the resolved
  root in a later change, or run the lane without the override after migrating the
  prior root with `install migrate`. An explicit `lane.worktree-root` inside
  another state-root subtree outside `worktrees` stays readable but edit-denied
  for coder/pm/contract-author; an explicit root outside the state root keeps the
  `external_directory` `*` sibling denial.
- **Allowed locations and shared host shell-output.** The committed lane
  containment also admits reads of the shared host shell-output pattern
  `~/.local/share/opencode/shell/<shell-dir>/sh_*.out`. The shared tree is not
  session-partitioned across host sessions and sibling lanes and counts vary: non-`sh_*.out` files can exist and are read-denied for the five declaring
standard seats without an appended `read *` allow (`ceo-assistant`, `coder`,
`contract-author`, `pm`, `pr-manager`) and for list-less seats, and are readable
for the six seats appending `read *` allow (`readiness-reviewer`,
`review-feedback-applier`, `reviewer`, `toolsmith`, `external-researcher`,
`image-generator`) as a declared limitation; reads are limited to `sh_*.out`,
shell-tree edits are allowed only for the four edit-* seats appending `edit *`
allow (`readiness-reviewer`, `review-feedback-applier`, `reviewer`, `toolsmith`)
and denied for every other seat (including the two read-only seats
`external-researcher` and `image-generator`, which append `edit *` deny), and
grep reaches the shared tree through the base grep allow.
  Paths under `~/.local/share/opencode/` outside the shell tree stay
  external-denied. Under lane containment, proactive allowed-location naming
  keeps roles inside the allowed locations: every role's context bundle scopes
  name the three local-state scopes (`workstation`, `repositoryShared`,
  `changeLocal` `<changeFolder>/.local`), per-change scratch is
  `<changeFolder>/.local`, and `/tmp` and `/tmp/opencode` are external and
  refused, so roles use `<changeFolder>/.local` and the three local-state scopes
  instead. A harness refusal reads `Permission denied: external_directory`, its
  failure header names the target path, and the message prints no literal
  directory string. See the TDR-0089 GH-567 amendment.
- **Shell and glob containment and the per-tool-call bound.** The committed
  OpenCode Plugin API v2 plugin at `.opencode/plugin/lane-containment.ts` carries
  the shell command and glob pattern boundary and the per-tool-call bound. Its
  `permission.evaluate` hook is a best-effort textual path guard, not a sandbox,
  that refuses a `shell` command or `glob` pattern whose literal text names a path
  outside the declared directories with session-visible named messages that each
  append ` (token: <token>)` naming the first escaping token of the winning form,
  such as
  `LANE_BOUNDARY(GH-468): shell command references an absolute path outside the worktree boundary`
  and
  `LANE_BOUNDARY(GH-468): glob pattern targets an absolute path outside the worktree boundary`
  (beside the traversal forms); a slash-only token is classified by its
  command-segment neighbours as operator-like (left unchanged) or absolute rather
  than read as a path, braced `${HOME}` and `~<user>` home-relative forms are
  refused, and a token whose literal text looks like an absolute path is still
  read as a path and refused outside the declared directories (the
  token-read-as-a-path limit); a runtime-built path, a nested interpreter,
  obfuscation, a symlink and native code still reach the host, a relative
  escaping glob `path` is unprobed and stays with the built-in
  `external_directory` check, and `execute`, `skill`, `subagent`, `webfetch` and
  `websearch` are outside the guard arm though still wrapped by the bound. Its
  `tool.transform` wrapper bounds each tool call at 2,700,000 ms by default (`0`
  disables, the factory is the only override), composes `execCtx.signal`, and an
  over-bound call settles with the session-visible
  `LANE_TOOL_CALL_BOUND(GH-468): <tool> call exceeded the <bound> ms tool-call bound`;
  the bound guarantees the session-visible error, not that the underlying work
  stopped. The installed harness is `opencode v2.6.7` with the eleven tools
  `execute`, `edit`, `glob`, `grep`, `read`, `shell`, `skill`, `subagent`,
  `webfetch`, `websearch` and `write`: no list tool exists, and the shell tool is
  named `shell`. The shipped supported-window constant remains 2.3/2.2, and plugin
  load on 2.3/2.2 is unprobed. See TDR-0105.

The broader suites behind these contracts are specified in
[Test Specification: Dispatch Engine](../quality/test-specs/test-spec-dispatch-engine.md)
and [Test Specification: Merge and Verify Deploy](../quality/test-specs/test-spec-merge-verify-deploy.md);
those pages are reconciled at each change's `system_spec_update` lifecycle phase
(phase 7), while this guide stays the operator reference. The contract details are
in the feature pages linked above.

## 7. Engine-owned landing

The typed policy flag `landing.engine-owned` is a boolean with default false.
The operating posture is shadow then hand-over: while the flag is false every
change at `pr` receives one additive `merge.landing-decision` change-shard
record carrying the engine's classification and would-be action (`applied:
false`, `engineOwned: false`) and no landing or wake occurs; when the flag is
true the engine acts on that classification.

The pure bounded evaluator classifies a change at folded state `pr` into the
closed classes `ready`, `gate` and `held` with actions `land`, `wake` and
`hold`. Owner gate precedence comes first: an open owner gate classifies `gate`
unless a recorded authorized owner-gate waiver clears it. Otherwise an
unsettled finding yields `held` with `finding-open`, non-green CI yields `held`
with `ci-not-green`, a verdict refusal yields `held` with `verdict-not-ready`,
an unavailable fact yields `held` with `evidence-unavailable`, and only
all-green facts yield `ready`. A change not at `pr` records no class and
carries the skip reason `skip-not-pr`. Every decision is recorded once per
change and head under the schema `delivery.merge.landing-decision.v1` and key
prefix `merge.landing-decision:`.

With the flag true:

- **`ready`** lands through the delivered merge transaction and provider
  landing seam at the verified head under the unchanged gate set and freshness
  envelope, naming the consumed verdict and the resulting transaction key and
  squash SHA. An unfinished landing keeps the delivered `merge.transaction`
  state and is reported through the invoking command's refusal or result and
  warning channel with no retry loop.
- **`gate`** never lands. It wakes once through the durable owner-audience
  `decision-needed` question `q-landing-<changeRef>-<headSha12>` with the three
  ordered options `sign the owner gate`, `waive with recorded reason`, and
  `bounce with resume prompt`. The question surfaces on `jaiship status`
  typed-questions, the board ASKS section, the lane brief and `blockers list`,
  and Mode A `@ceo` observes it on its next `jaiship status` typed-questions
  iteration. No engine-started session wake is delivered (#562 is open; the
  divergence is OQ-05).
- **`held`** appends no landing wake and hands off to the delivered GH-568
  held-landing evaluator and its `merge.held-landing-budget`
  `q-held-<changeRef>-<headSha12>` wake.

The pass runs at the delivered write-capable command paths (`workflow next` on
`pr` completion, the PR-tail `push <ref>` single bounded observation, the `verify gates` battery
path, and `merge`) and from the injected daemon landing duty on the resident
daemon: the runtime calls the injected landing-pass duty at
`daemon.heartbeat-cycle` (default 60000 ms, beside `detectEffects`), the CLI
production daemon composition enumerates at most `STATUS_SOURCE_ITEM_LIMIT`
(100) open delivery requests through `listDeliveryRequests`, and the daemon
reports `mergeCodePath` present when the landing pass is composed while daemon
modules import no merge execution. A change whose CI turns green after the last
session command is therefore evaluated within one cycle with no session.

`retro report --level window` compares the shadow decisions with the CEO
outcome through the closed ceoDecision vocabulary (`ceoDecision`) and the closed
agreement table, capped at `RETRO_MAX_LANDING_SHADOWS` (100) newest records, with
`landingShadow`, `landingShadowOmitted`, `landingShadowCounts` and the
`landing-shadow:unreadable` evidence reference. Read the comparison before
handing the flag over: default false records shadow only, and hand-over means
flipping `landing.engine-owned` true per repository once shadow agreement
supports it. The immediate rollback lever is the same flag set back to false.
