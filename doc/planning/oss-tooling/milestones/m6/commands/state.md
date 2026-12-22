---
ados_distribution: redistributable
---
# `state` — the typed working-state family

`state` is the command family for a change's typed working state: the
tool-written open-items store in the change folder. `state repair <ref>
--file <path>` is the only repair path from a lint rejection to a valid file,
and it restores the canonical emission without changing a parsed value.
`state migrate <ref> [--dry-run]` converts a change in flight from the earlier
specification, test plan, plan and ledger to one contract, in one commit after
a backup commit, and refuses to drop content. `state apply <ref> --from-file
<ops.yaml>` applies an ordered operations list as one transaction, one commit
and one event per operation. `state verify [--shard
all|group|<canonicalRef>] [--json]` performs the explicit verification of the
selected shards of the invoking root — active and sealed segments, their
continuity and manifests — and refuses a torn ledger with the record position,
mutating nothing. `state split [--rollback]` is the one-time, verified,
idempotent, resumable cutover from a single ledger to the shard container, with
an in-window rollback, and `state restore --shard <canonicalRef> [--to <dir>]`
builds and verifies a temporary shard from the sealed segments. `state salvage
[--dry-run]` classifies the invoking store through one base-aware composed
verdict and, on apply, truncates a genuine terminal torn tail with quarantine
and one `state.salvage` record, while its dry run writes nothing and answers on
a service-backed store too. `state fence status` reads the invoking store's
write fence and writes nothing, and `state fence recover` clears exactly a stale
fence and reports the token it displaced.

`state service` is the resident service arm. `state service start
--foreground` runs one resident service for the invoking host state root,
`stop` releases it cleanly, `status` reports liveness, the served shard
sequences and the fixing command for each not-running or not-migrated state,
`stats` reports the named telemetry, `migrate` verifies the sealed archive and
the active ledger through the one composition `state verify` uses, writes the
verified snapshot and records the migration marker with its extent-named
verified backup, and `ensure [--dry-run]` composes that idempotent activation
without ever starting the service. Under TDR-0095 D-1 the dispatch daemon owns
the service lifecycle at daemon start and stop over one opaque port, and the
marker-consistency verdict is one rule read at two depths: the bounded marker
gate at the first-start trigger and the full depth at `status`, `ensure`,
`install status` and the production-mounted `doctor`.

## Help and version

```text
jaiship state --help
jaiship state service --help
jaiship --version
```

## Grammar

```text
jaiship state repair <ref> --file <path>
jaiship state migrate <ref> [--dry-run]
jaiship state apply <ref> --from-file <ops.yaml>
jaiship state verify [--shard all|group|<canonicalRef>] [--json]
jaiship state salvage [--dry-run]
jaiship state split [--rollback]
jaiship state restore --shard <canonicalRef> [--to <dir>]
jaiship state fence status
jaiship state fence recover
jaiship state service start --foreground
jaiship state service stop
jaiship state service status
jaiship state service stats
jaiship state service migrate [--dry-run]
jaiship state service ensure [--dry-run]
```

One work-item reference per write verb. `repair` takes one `--file` value,
`migrate` the additive boolean `--dry-run`, and `apply` one `--from-file` value
and no other flag. `verify` takes no reference: it verifies the selected shards
of the root the invoking composition resolves for the working directory.
`salvage` takes no reference either — it classifies the invoking store — and
accepts only the additive `--dry-run` boolean.
`fence status` and `fence recover` take no reference: they act on the invoking
store's fence. `restore` takes one `--shard` value — a canonical change ref —
and the additive `--to` destination; `split` takes only the additive
`--rollback` boolean. A missing or malformed reference, a missing required flag,
an undeclared flag, or a reference supplied to `verify` is the delivered
`fallback.invocation` refusal. The `state service` verbs take no reference;
`start` requires `--foreground`, and `service migrate` and `service ensure`
accept the additive `--dry-run`. The global `--json`, `--verbose`, `--pretty`, `--wait-ms <n>`,
`--no-wait` and `--no-service` flags are accepted; the two fence-wait overrides
and `--no-service` apply to the invoking store.

## Inputs

- `<ref>` — the tracker work-item reference whose change folder holds the file
  or the earlier-shape artifacts.
- `--file <path>` — the open-items file the `lint --open-items` target rejects
  (`repair` only).
- `--dry-run` — print the mapping and write nothing (`migrate` only), report
  the migration verdict without writing a snapshot or marker (`state service
  migrate` and `state service ensure`), or report the salvage classification
  and the exact bytes a salvage would remove without writing any (`salvage`
  only).
- `--from-file <ops.yaml>` — the ordered operations list (`apply` only).
- `--shard <selector>` — `all`, `group` or one canonical change ref for
  `verify`; one canonical change ref for `restore`.
- `--to <dir>` — the target directory for `restore`; the default is
  `<root>/restore-<ref>`.
- `--rollback` — restore the verified pre-split source inside the cutover
  window (`split` only).
- `--wait-ms <n>` — bound the in-process fence wait to `n` milliseconds (the
  invoking store only; without it the bound is `JAISHIP_STATE_FENCE_WAIT_MS`,
  then the invocation default: `STEP_DONE_FENCE_WAIT_MS` 2500 ms for an unasked
  `step done` and 8000 ms for other commands; an explicit `--wait-ms` or valid
  `JAISHIP_STATE_FENCE_WAIT_MS` ask is honored up to `STATE_FENCE_WAIT_CAP_MS`
  30000 ms with the flag winning over the environment, and `0`/`--no-wait`
  makes one attempt).
- `--no-wait` — make one fence attempt instead of waiting (the invoking store
  only).
- `--no-service` — force the offline file path instead of the resident state
  service (the invoking store only).
- `--foreground` — run the resident service in the invoking process (`state
  service start` only).

## Behaviour

Every writing `state` verb opens the invoking store with a bounded, jittered,
configurable fence wait (the other-command default is 8,000 ms and the cap is
30,000 ms). The bound is `--wait-ms <n>` when given, else the
environment value `JAISHIP_STATE_FENCE_WAIT_MS`, else the invocation default (`STEP_DONE_FENCE_WAIT_MS` 2500 ms for an unasked `step done` and 8000 ms for other commands), clamped to a `STATE_FENCE_WAIT_CAP_MS` 30000 ms cap that equals the 30 s staleness window; `0` and `--no-wait` are one attempt, and the flag wins over the environment, so an explicit `--wait-ms` or valid `JAISHIP_STATE_FENCE_WAIT_MS` ask is honored up to 30000 ms. Pacing is
25 ms doubling to a 500 ms per-delay cap plus 0-10 ms jitter, and every delay
is clipped to the remaining bound, so the elapsed wait cannot exceed the
resolved bound by more than one final attempt and a released fence is noticed
within 500 ms. A busy refusal comes only after the bound and the central
state-store `acquireFence` `state.lock.busy` refusal carries `attempts`, the
elapsed wait, the effective `bound` and `maxWaitMs` 30000 in its location; the
CLI JSON error envelope, the human printed refusal detail and `error.summary`
name the effective bound and `maxWaitMs` 30000 (for example `state.lock.busy;
bound 2500; waited <ms> ms; attempts <n>; maxWaitMs 30000`), while path-only
`state.lock.busy` refusals stay unchanged. `step done` has no retry loop, and
`.opencode/agents/coder.md` carries the one-time wait-ask guidance to ask once
for a longer wait with `--wait-ms` up to 30000 ms or
`JAISHIP_STATE_FENCE_WAIT_MS`, rerun, and treat a second refusal as a typed
blocker. A writing command leaves one
host-local append-only telemetry entry beside the ledger — the fence wait, fence
hold and append durations — written best-effort, and the entry never changes the
command's exit code or payload.

`state repair` reads the working file and its committed blob, parses both, and
decides one of four outcomes:

- `canonical` — the file already re-emits its canonical bytes and the committed
  blob agrees; the command refuses `change.repair.not-needed` and writes nothing.
- `formatting-only` — the parsed values are identical and only the bytes differ
  (key order, quoting, whitespace or line endings); the command writes the
  canonical bytes, preserving every parsed value and every opaque key, and
  commits through the delivered `commit` primitive with `Repaired-By` and
  `Repaired-File` as trailer lines in the message body, staging only the
  repaired file.
- `value-change` — the parsed values differ from the committed blob; the command
  refuses `change.repair.unsafe` and leaves the file unchanged. The only path is
  a typed command that rewrites the item.
- `unparseable` — a document that does not parse refuses `change.repair.unsafe`
  and is never repaired.

`state migrate` projects the earlier-shape files onto one contract:

- The read set is declared: the specification's `## 1. SUMMARY` line and its
  `| AC-... |` rows, the test plan's `TC-` blocks that carry both a test file and
  a case, each `delivery` plan phase (title, summary as its goal, classified
  paths, cited criteria, verify vectors, `dependsOn`), the ledger's `milestone`,
  and — when absent — the canonical empty open-items file.
- Every carried value is `verbatim`, a declared `renamed` form of the same
  reference (`1` becomes `PH-01`; a verify string becomes its argument vector) or
  a declared `default` the contract requires. No value changes.
- A fact with no home refuses the whole conversion with `change.migrate.loss`,
  naming the source and the fact, with zero bytes and no commit: an
  `interactions`, `leases`, `weightClass` or `doneArtifacts` plan field, a shell
  string a vector cannot carry, a phase citing no declared criterion, or a
  milestone the delivered rule cannot place. The earlier files stay where they
  are; the lane either gives the fact a place or lands on the files it has.
- A conversion is one commit after the recorded backup SHA, carries the one
  `contract.written` event with `throughCommand: "state migrate"`, and a second
  run is idempotent: the same mapping, zero bytes and no second commit.
- `--dry-run` prints the mapping and writes nothing.

`state apply` reads one operations file and applies it as one transaction:

- The document is a mapping with a non-empty `operations` list. Each entry names one delivered command, `review finding add` or `contract add`, the role that owns it, and that command's fields.
- The whole list is validated before anything is written. A schema, citation, revision or role failure refuses the whole batch with its `change.*` identity and applies none of it.
- Finding identifiers are allocated from the next free `RFIND-<nn>` in operation order. The contract operation then runs through the delivered write transaction, every event is appended, and one commit lands with the derived subject `docs(<ref>): apply <n> operations`.
- A failure after a write restores the capsule and the contract bytes, so ten findings never land as six. The report carries the operation count, the appended event count, the commit SHA, the contract revision and the allocated identifiers.

### Read shape, shard memo and state read telemetry

On the sharded composition the empty-key probe reads no record and opens no
archive segment, and its record-read opens and returned bytes are unchanged
when sealed records or shard count double. `verifiedEmpty` is true only when
every participating shard is absent or verified-empty (an absent or zero-byte
active ledger and no sealed segment) and false whenever any participating shard
holds records or a sealed segment, so every probe site keeps its
`evidence.verifiedEmpty` branch unchanged. When non-empty, `recordCount` is a
positive metadata-derived count (per shard the highest sealed segment `toSeq`
plus one for a non-zero active ledger, summed across shards, or the fresh-index
metadata count when present) and `atSeq` maps each participating shard to the
same per-shard count; `verification` carries only the classes actually
performed (`[]` on a metadata-only probe, `["index"]` from fresh-index
metadata), and `rebuild`, `repair`, `recovery` and `unreadable` are omitted.

Keyed and prefix reads select only the addressed shard(s), match the verified
scan driver record for record, and materialise each addressed shard at most
once per call. A stat-revalidated per-process shard memo keyed by root,
workspace and shard caches each shard's verified records, is revalidated by
stat on every reuse, and is dropped on the process's own append, so an append
through another handle or a linked worktree is visible on the next read. A
stat change forces a fresh verified read rather than a stale reuse.

State read telemetry is an optional injected `readTelemetry` sink on
`StateStoreOptions` that receives one `StateReadTelemetryEntry` per read path
call naming the shard `materialisationCount` and each shard's source `memo` or
`read`: an empty-key probe emits `materialisationCount` 0 with no shard reads,
a first keyed shard read emits 1 with source `read`, an unchanged-stat reuse
emits 0 with source `memo`, and the process's own append followed by a read
emits 1 with source `read`. The sink is absent by default, a throw is
swallowed, and `StateReadEvidence` fields and existing write `telemetry` stay
unchanged. The probe creates no file and no ledger record, a keyed read on a
fresh unsealed index creates no file, and a keyed read on a stale or sealed
shard may write only the disposable index through the retained TDR-0004
rebuild or update and appends no ledger record or other artifact.

The retained TDR-0004 verify-then-rebuild boundary holds: a torn active tail is
refused on hot read as `state.store.torn` naming path and record position only,
never payload or checksum bytes, and serves no unread record. A sealed-shard
hot keyed read may rebuild and verify sealed segments and write the disposable
index under retained TDR-0004, and a tear deeper in a sealed segment is caught
by `state verify` and by that retained rebuild. `state verify`, closeout and
upgrade keep whole-store verification. Bounded-tail-only hot verification on
sealed shards is deferred with GH-572/M7 and is not claimed; no freshness key
or whole-store verification is added to the hot read path beyond the retained
index rebuild, so the index-freshness zero-write and reference-store
performance criteria are not measurable on this tree.

`state verify` verifies the selected shards of the invoking composition's root:

- The selector is `--shard all` (the default), `--shard group` for the
  repository group store, or `--shard <canonicalRef>` for one change shard,
  including a closed one. A path, glob, lowercase or leading-zero selector is
  refused before any shard is read.
- For each selected shard, every frame is checked for framing, terminal
  completeness, contiguous sequence from the segment's derived base and
  checksum; every sealed segment is verified in sequence order with the
  segment-to-segment continuity and its `delivery.state.archive.v1` manifest
  digest. A change shard reports its closure from the folded closeout record.
  A torn or schema-mismatched ledger refuses with `state.store.torn` or
  `state.schema.mismatch` and, for a torn ledger, names the record position;
  nothing is written or repaired.
- A healthy selection reports each shard's base, record and segment counts, the
  total record count and the verification classes it applied. The no-selector
  form widens from the invoking store to every shard of the root.
- `state verify`, closeout and upgrade keep whole-store verification; an append
  reads only a bounded tail and a size-fresh indexed read serves without a
  whole-ledger verification (GH-486). A sealed-shard hot keyed read may rebuild
  and verify sealed segments and write the disposable index under retained
  TDR-0004, while bounded-tail-only hot verification on sealed shards is
  deferred with GH-572/M7, and a torn active tail is refused on hot read as
  `state.store.torn` naming path and record position only.

`state salvage [--dry-run]` recovers a genuine terminal tear of the invoking
store, and is the only verb that truncates a ledger:

- The dry run and the apply classify through one base-aware composed verdict:
  the active ledger is verified at the base its sealed segments derive, exactly
  as `state verify` composes the store, so a compacted (archived) store is a
  reported no-op in both modes instead of a false `sequence-gap`.
- `--dry-run` acquires no fence and writes zero bytes; it reports the tear's
  composed record position and the exact byte extent a salvage would truncate
  and quarantine, and a repeat run prints the same envelope. On a service-backed
  store the dry run answers through the read-only `salvagePreview` operation, so
  a live resident service never refuses it and no fence is taken.
- The apply acquires the invoking store's delivered bounded fence, truncates
  exactly to the last valid frame, writes the removed bytes to
  `quarantine.<workspace>/tail-<position>-<prefixBytes>-<tailBytes>.bytes` at
  `0600`, appends exactly one `state.salvage` record carrying positions, counts
  and the quarantine reference — never payload content or checksum bytes — and
  releases the fence. One deterministic envelope reports `arm`, `verb`,
  `dryRun`, `salvaged`, `records`, `removedBytes`, `removedRecords`,
  `quarantine` and `position`.
- A verified or empty ledger is a reported no-op in both modes, and a repeat
  apply appends nothing further. A mid-record break — a tear with a parseable
  frame after it — refuses `state.store.torn` at the first break's position with
  every ledger byte identical: there is no truncation, no quarantine artifact
  and no record. A sealed segment's tear is refused for the same reason: sealed
  truth is never truncated through the active ledger.
- Nothing triggers a salvage implicitly: no read path repairs, truncates, writes
  a quarantine artifact or appends a salvage record.

`state split` performs the one-time cutover from a single ledger to the shard
container:

- It verifies the source once and writes the pre-split bytes to
  `archive/pre-split.<sha256>.jsonl` before any replace; each change shard is
  written create-once and verified, with only the store-scoped sequence
  re-derived; the group ledger is replaced atomically with the group-scoped
  records; the dual-run gate compares every written store with the pre-split
  attribution by `(kind, key, payload, checksum)` and only a zero-divergence run
  writes the `split.default.json` marker last.
- A re-run reports `already-split` and writes nothing; an interrupted run leaves
  the source and the group ledger byte-unchanged until the replace and resumes
  at shard granularity without duplicating a record. `--rollback` restores the
  verified pre-split archive over the group ledger by copy-and-verify and
  removes `changes/` and the marker, only inside the cutover window before the
  first post-split write; after that the window is closed and the refusal names
  the store the post-split write landed in.

`state restore --shard <canonicalRef> [--to <dir>]` builds a temporary shard
directory from the sealed segments in sequence order, verifies it and reports
its record and segment counts, path and digest; the live shard is never
rewritten in place and no record is renumbered. An unsealed shard reports
`state.store.unknown`.

`state fence status` and `state fence recover` are the operator surface of the
invoking store's write fence:

- `fence status` reports `held`, `stale` and, when the fence names one, the
  holder's token. It writes nothing: no ledger record, no index, no fence byte
  moves.
- `fence recover` clears a fence that is held and stale, reports the previous
  token in `staleToken`, and leaves the next acquire free. A live fence — held
  and inside the staleness window — refuses the delivered `state.lock.busy` and
  leaves the fence file byte-identical.
- A ledger writer recovers a holderless stale fence itself: every acquire
  re-reads the fence immediately before removing it and recovers it once inside
  its own bounded wait, so `--no-wait` performs one recovery and one acquire
  attempt. An empty or half-written fence is not removed by that acquire-time
  recovery, and a fence younger than the 30 s staleness window is never removed.
  The verb serves an operator who finds a fence no command is waiting on.

### The resident state service

`state service` owns the resident service, one per host state root. `start
--foreground` acquires the liveness-first `state-service.lock` in the verified
0700 host root (writing the served project root's `scope` digest into the lock
record), reads the bounded marker gate after acquiring the lock and before
loading or listening — marker presence, schema, required members and `byteCount`
not greater than the composed source's file-size sum read from the sealed
segments' and active ledger's file sizes alone, with no store bytes, snapshot or
backup — and on a gate not-migrated store migrates once: verifying
the sealed archive and active ledger through `verifyStoreDirectory`, the same
composition `state verify` uses, writing the verified snapshot, the
`migration.<workspace>.json` sidecar marker and the extent-named relative
`<stateDirectory>/migration-backup.<encoded workspace>.<sourceDigest>.jsonl`
backup atomically (same-directory temp, flush, `0600`, rename) and read back to
verify byte count and digest before the snapshot, marker and first sharded read.
On a gate-migrated store it loads `loadStateServiceShard`, evaluates the extent
depth only when the load reads the whole source (`usedSnapshot === false`) and
migrates once when that answers not-migrated; the backup check never runs
inside `runForeground`. Then it builds the root-to-shard map — the group store
keyed `group` and every change shard keyed by its canonical ref, each loaded
lazily from its snapshot plus its active-segment tail — binds the `0600`
local-only `state-service.sock` and serves until a stop signal, then writes a
snapshot per shard and releases the lock. The hello advertises one `{root,
shard, seq}` descriptor per served shard, and group commit is per shard. A
second `start` while the recorded holder is alive is refused `state.lock.busy`
with the holder's pid; a lock record is live only when its pid is alive and the
recorded process start time is the live process's own, and any other record — dead,
or a reused pid under a different start time — is stale, is not a holder, is
replaced at the next acquire, is read as no live service on the file path and is
never signalled.
The process stays foreground: the unit runs it with `ExecStart=<binary> state
service start --foreground`, `KillMode=process` and no
`PartOf`/`BindsTo`/`Requires`, and the daemon start triggers it.

The dispatch daemon owns this lifecycle at its own start and stop through one
optional opaque port, not on every tick. A daemon start takes the daemon lock,
ensures the service, binds its late-bound store to it and only then writes its
first record, so the daemon's records cross the service's socket and no process
writes a root offline beside a live service of that root (TDR-0095 C-10, D-1.9);
the start order is lock decision, lock acquisition, ensure, bind, instance record,
reconciliation, control server, first heartbeat and loop, no holder keeps a
pre-ensure store, and an ensure failure releases the daemon lock and writes
nothing — no instance record, no reconciliation, no control server and no
acquired-then-released pair. One lock-liveness rule applies to every reader of
`state-service.lock`: a record is live only when its pid is alive and the recorded
process start time is the live process's own, so any other record — dead, or a
reused pid under a different start time — is stale, is replaced at the next
acquire, is read as no live service on the file path and is signalled never. The
lock record carries an optional `scope` digest of the served project root;
classification against the daemon project root's digest is own (scope equal),
foreign (different scope) or unknown (no scope, or an unobservable start time
with no root answer); where no process start time can be observed, the record
reads live and unidentified: `state service stop` signals nothing and answers
`noop` naming the pid and the manual remedy — confirm the holder with the host's
process tools, stop it by its pid, or remove `<host root>/state-service.lock`
once it is gone — and the composition and lifecycle refuse naming the same
manual remedy, never naming `state service stop` where it cannot verify.
At daemon start it leaves a live own same-build service alone; an absent or dead
lock spawns `start --foreground` with the daemon's `<PREFIX>_STATE_DIR` binding
and working directory; a live own different-build service receives one
pid-targeted `SIGTERM` and must release its lock within 5,000 ms polling every
50 ms before the daemon build starts; a foreign or unknown holder is never
signalled, adopted or replaced and fails the daemon start with `state.lock.busy`
naming the holder's pid and build and the remedy stop that project's daemon or
run `state service stop` then retry, with the daemon lock released. A lock
alone is not readiness: readiness reads only the lock record and the socket
status probe and means an own-root live lock (scope equal, alive pid with
matching `processStartMs`, build id equal) AND a status answer over the socket
on that build whose root equals the daemon project root; no migration verdict or
backup is read. Each readiness poll reads only the lock record and the socket
status probe, not a full composed verdict or backup hash. A spawned service
alive and holding the lock is waited without `SERVICE_START_TIMEOUT_MS` until
ready, process exit or lock release (a first migration or whole-source load
waits unbounded); the 5,000 ms bound applies only to a pre-existing same-build
own-root holder that never answers, failing ensure and daemon start with the
remedy `state service stop` then retry, without signalling or replacing that
service; a reused pid is stale, not a holder — replaced at the next acquire, read
as no live service on the file path and never signalled, so a daemon start under
it succeeds and writes through the ensured service. The
detached daemon start child readiness window is derived from the child lifecycle
and settled on expiry. An ensure that cannot make the service ready fails
daemon start, which releases its instance lock and returns the service's
refusal with the remedy (`state service migrate`, moving a corrupt or foreign
backup aside first then `state service migrate`, or `state verify` and
`state salvage` for an unverifiable store). Every composition and lifecycle
refusal under a live holder names the holder's pid and build, whether it serves
this root, and the remedy, so no daemon verb meets the lock as a bare
`daemon.state-recovery-failed`. On `drain` (after marking delivering
lanes detached) and on immediate stop, the daemon appends its terminal record
and stops its control server, then sends one pid-targeted `SIGTERM` only to an
own-root service lock holder (alive by pid and `processStartMs`, scope equal)
and waits up to 5,000 ms polling every 50 ms for lock release; a foreign or
unknown holder is left running and reported, a bounded stop failure is reported
without escalation, and it never signals a lane, a process group or an
escalation. The artifact-changing `install` paths and `install migrate` with
`--stop-daemon` stop the daemon through this delivered stop path (stopping the
own-root service cleanly) and restart nothing; the daemon unit restart is outside
the product, and host verification of that install-to-daemon-restart chain is
the answered CEO-owned PR-gate host verification action under delegated
autonomous authority, kept visible at the PR gate until observed host evidence
lands, and records the cross-project vectors: with a daemon and its service live
for one project, a read-only command in a second project answers on the file
path behind the one warning line and not `state.service.unavailable`, the served
project's command answers over the socket with no warning, the second project's
`state service status` and `install status` report the service not running and
its doctor reports `state.service-not-running` with its existing fix hint, and
the second project's daemon start is refused with the named conflict while the
first service is untouched.

The migration verdict is one rule read at two depths, never by snapshot presence
or freshness: the sidecar `migration.<workspace>.json` marker (schema
`delivery.state.migration.v1`, source digest, byte count, record count,
per-root counts keyed by a workspace identifier and never an absolute host path,
completion instant, optional relative `backupPath` and `backupDigest`; marker
text contains neither hostRoot nor stateRoot) and the composed source. The
bounded marker gate requires the marker to parse with its required members and
its `byteCount` not greater than the composed source's byte size read from the
sealed segments' and active ledger's file sizes alone (no store bytes, snapshot
or backup); the full consistency verdict additionally requires the leading byte
count of the composed source (sealed segments in order then active ledger) to
yield its record count and source digest — a byte digest and record count rather
than two verified chain loads — and when backup facts are present the relative
backup file to exist and hash to the recorded digest; `status`, `ensure`,
`install status` and the doctor read the full depth and the first-start trigger
reads the marker gate. An
append past the recorded extent leaves the store `migrated` and rewrites neither
backup nor marker. Snapshot freshness governs snapshot rebuild only: a stale
snapshot rebuild reports `snapshotsWritten` with `result=already-current`, never
`result=migrated`. A pre-GH-542 marker without backup facts is consistent on
presence and extent alone, reads `migrated` and writes no backup. A start the
gate or a whole-source load reads `not-migrated` migrates once: an absent backup
is written atomically and readback-verified; an identical
existing byte file is verified and reused with no write; a differing corrupt or
foreign file is refused untouched under the delivered non-retryable platform
identity `state.schema.mismatch`, with detail naming the file, expected byte
count and digest and the remedy move it aside then `state service migrate`. A
write or verify failure removes the partial temp or new target and leaves no
snapshot, marker or listener, refusing the start. The product never overwrites
or deletes a backup and leaves orphan backups in place; post-split re-migration,
an interrupted backup-then-offline-append and a store restored beneath its
marker each take their own extent-named backup, so `state service migrate`
repairs every reachable not-migrated state. The one-time `state split` is the
separate cutover, with its own `split.default.json` sidecar.

`ensure [--dry-run]` is the idempotent activation: it composes that migration
over the composed verification, writes nothing on a migrated store, reports
`result=migrated` only when it newly wrote the marker, `result=already-current`
on a migrated store regardless of snapshot freshness, and `result=dry-run` with
no backup/marker write, and it never starts the resident service.

`stop` applies the one lock-liveness rule scope-independently, so an operator may
stop any identified live service: it signals the recorded holder with `SIGTERM`
and reports `result=stopped` with its pid only when the pid is alive and the
recorded process start time is the live process's own, and signals only the
process named by the pid and start time; an absent, dead or stale lock and the
service's own process report `result=noop`, and a capability-gap record where no
start time can be observed signals nothing and reports `result=noop` naming the
pid and the manual remedy — confirm the holder with the host's process tools,
stop it by its pid, or remove `<host root>/state-service.lock` once it is gone. `status` reports one service line (`running=true`, or
`running=false next=<binary> state service start`), the root, the socket, the
holder's pid and one shard line (`shards=migrated`, or `shards=not-migrated
next=<binary> state service migrate`), decided by the full-depth
marker-consistency verdict, never snapshot freshness; the running fact is per
project root, so under a live holder serving another project root it reports
`running=false` for this root; it never starts a service. `stats` reports `source=live` and the five telemetry
facts (queue depth, fsync latency, append rate, client wait, snapshot cadence)
from the running service, the last recorded sample with `source=artifact` when
no service is live, and zeroes with `source=unavailable` when neither exists.
`migrate` verifies the group store's sealed archive and active ledger through the
one composition `state verify` uses — the active ledger at the base its sealed
segments derive — and reports `result=migrated` with one snapshot written only
when the marker was newly written, `result=already-current` on a migrated store
regardless of snapshot freshness (with `snapshotsWritten` only when a stale
snapshot is rebuilt), or `result=dry-run` without writing a snapshot, marker or
backup. The migration's identity is the sidecar marker; no ledger record kind is
added, a second run over a migrated store writes neither marker nor backup, and
an interrupted run leaves the ledger untouched for the next run. `install status`
and the production-mounted `doctor` read one shared read-only full-depth verdict
read (one leading-extent byte digest and record count plus at most one backup
byte count and digest, not two verified chain loads, no state write) and report
the per-root service and shard facts from it. The reported depth is two
constant-time byte digests over bytes as read — the leading extent and the
backup through one core FNV-1a digest, never a `readText` of the extent — and a
reported read over an 8 MiB migrated store completes within 1,000 ms
(TDR-0095 D-2.2).

### Service or file path: the fallback and refusal policy

The invoking composition decides once per invocation (the resident daemon's
late-bound store rebinds once inside a successful ensure and writes through the
ensured service's socket with no offline append beside the live service, TDR-0095
C-10, D-1.9), and every `state` verb follows the decision:

- **No live service** — no lock, a lock whose holder is dead, or a stale record
  whose recorded process start time is not the live process's own — uses the O(1)
  file path and a write prints one warning line naming the fallback.
- **`--no-service`** forces the file path and prints its own one warning line.
- **A live lock of this root with a reachable socket** routes the read and the
  write through the service; no live-service composition writes a ledger file or
  takes the file fence.
- **A live lock whose service answers for another project root** leaves this
  root on the O(1) file path behind the same warning line, because such a
  service writes nothing to this root (TDR-0095 D-1.8; TDR-0090 D6 amended for
  that case); a live lock whose holder's root cannot be established is read as
  unreachable.
- **A live lock of this root with an unreachable socket, or a live lock whose
  holder's root cannot be established** refuses a gating write and an unreadable
  read with `state.service.unavailable` and never falls back,
  because two writers must never share one shard.

A read pinned below the retained sequence base is refused
`state.service.at-seq`. CI and single-shot invocations therefore never require
the service, and a missing service degrades latency and fold freshness only.

## Supersession

`doc/planning/oss-tooling/milestones/m1/commands/state.md` states "the `state`
family is not composed at the production entrypoint". That sentence describes
the M1 state-layer contract page and is superseded: the `state` family is
prompt-required and composed from GH-434 on, and this page is its command
reference.

## Exit projection

A landed repair is success data (the file, the outcome, the preserved-values
marker and the commit SHA). A migration is success data (the mapping, one commit
after the backup SHA, the written files and the byte count; `--dry-run` returns
the mapping with zero bytes). The migrate envelope is `arm: "change"`,
`verb: "migrate"`, `dryRun`, and either the mapping it would write (dry run) or
the landed report. An apply is success data (the operation count, the
event count, the commit SHA, the revision and the allocated identifiers). A
verify is success data (the selector, each shard's base, record and segment
counts, the total record count and the verification classes), and a torn ledger
is the `state.store.torn` refusal with the record position. A split is success
data (the status, the pre-split archive path, the per-shard counts, the source
record count and the dual-run report) or `already-split`; a rollback is success
data with the restored record count. A restore is success data (the target path,
record and segment counts and digest). A `state service` verb is success data —
the start or stop verdict with the pid, the status with its shard sequences, the
five stats facts with their source, or the migration verdict with its sequence,
record count and snapshot count — and a second start is the `state.lock.busy`
refusal naming the holder.
A fence status is success data (`held`, `stale`, its token); a fence
recovery is success data (the previous token, the recovering token, the time
and the path); a live fence is the `state.lock.busy` refusal at exit 2.
`state.service.unavailable` (an own-root live lock whose socket is unreachable, or a live holder whose served root cannot be established) and
`state.service.at-seq` (a read pinned below the retained base) are `state.*`
refusals. The `change.*` refusals project as the delivered user-validation class
at exit 1; the `state.*` refusals project as the platform-provider class at
exit 2.

## `state outbox`

The async outbox family (GH-490 API-6). Intents are the delivered
`outbox.effect` kind under the `outbox.async:<REF>:<effectId>` key; the fold's
latest transition per effect id is the state.

| Verb | Writes | Reports |
|---|---|---|
| `state outbox status [--shard all\|group\|<ref>]` | nothing, no fence | the five counts: queued, in-flight, applied, dead-lettered, dropped |
| `state outbox list` | nothing, no fence | class, ref, target, state, attempts and the last failure per effect |
| `state outbox show <effectId>` | nothing, no fence | one effect, including a dropped record addressed by its effect id |
| `state outbox replay <effectId>` | one queued transition under the shard fence | re-queues a dead-lettered effect with a fresh attempt epoch; an applied or dropped id is a no-op and an unknown id refuses `state.keys.missing` |

The reads never take the writer's fence. A replay is one operator write under
the shard's own fence, and when it is served by the resident service it leaves
the one identity audit record the service writes for every gating write.

An intent is one of five async classes — `telemetry`, `spend-row`,
`read-telemetry`, `doc-evidence` and `notification` — and every gating record
stays sync: the phase and step transitions, the `queue.entry`,
`queue.dependency` and `queue.lease` claim and lease, `queue.park`, the dispatch
attempt and lane records, `owner-gate.decision`, the three merge records,
`closeout.operation`, the audit reservation and invocation records and
`state.salvage`. The pending bound is 10,000 intents per shard; at the bound a
sync producer still lands its record and each omitted effect becomes one terminal
`dropped` record with `reason: outbox-full` and no content, while an async-only
producer is refused `state.outbox.full` before any write. The resident drain runs
one loop per loaded shard with at most four effects in flight, five durable
attempts at 1,000 ms doubling to a 30,000 ms cap, one terminal `dead-lettered`
transition on the fifth, and a restart that re-drives every non-terminal intent
in a loaded shard.

`state service stats [--shard all|group|<ref>]` reports the same fold per served
shard beside the delivered five facts — pending, oldest age, applied,
dead-lettered and dropped — appends the same snapshot to
`service-telemetry.<workspace>.jsonl`, and names an unloaded or unreadable shard
`unknown` rather than a zero.

`state outbox replay` of an applied or dropped id is a no-op; an unknown id refuses
`state.keys.missing`. A dropped record is addressed by its effect id like any
intent and is not replayable.

## Related

- [Change lifecycle](../../../../../guides/change-lifecycle.md)
- [State Layer](../../../../../spec/features/feature-state-layer.md#the-resident-state-service)
- [TDR-0090 resident state service architecture](../../../../../decisions/TDR-0090-resident-state-service-architecture.md)
- [TDR-0095 daemon-owned state service lifecycle and migrated verdict](../../../../../decisions/TDR-0095-daemon-owned-state-service-lifecycle-migrated-verdict.md)
- [TDR-0093 async outbox routing scope](../../../../../decisions/TDR-0093-async-outbox-routing-scope.md)
- [TDR-0092 state sharding and retention](../../../../../decisions/TDR-0092-state-sharding-and-retention.md)
- [Blockers](../../m1/commands/blockers.md), [`decisions`](decisions.md)
